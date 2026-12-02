"""
Authentication, Authorization & User Management Service
-------------------------------------------------------
Handles email/password login, invitation-based employee onboarding,
session lifecycle, and strict store-scope / role enforcement.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status

from backend.app.core.database import (
    create_invitation,
    create_session,
    create_user,
    get_invitation,
    get_session_user,
    get_user_by_email,
    list_invitations,
    list_users,
    mark_invitation_accepted,
    revoke_session,
    update_user_access,
)
from backend.app.core.security import (
    ROLE_ADMIN,
    ROLE_LABELS,
    ROLE_PERMISSIONS,
    ROLE_REGIONAL_MANAGER,
    ROLE_STORE_MANAGER,
    VALID_ROLES,
    generate_invite_code,
    generate_session_token,
    hash_password,
    hash_token,
    validate_password_strength,
    verify_password,
)


def _normalize_store_assignment(role: str, assigned_stores: list[str]) -> list[str]:
    if role == ROLE_ADMIN:
        return ["*"]
    cleaned = [s.strip() for s in assigned_stores if s and s.strip() and s.strip() != "*"]
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Store Manager and Regional Manager accounts must have at least one assigned store.",
        )
    if role == ROLE_STORE_MANAGER and len(cleaned) != 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Store Manager accounts must be assigned to exactly one store.",
        )
    return list(dict.fromkeys(cleaned))


def _format_auth_response(user: dict[str, Any], token: str, expires_at: str) -> dict[str, Any]:
    role = user["role"]
    redirect_route = "/queue" if role == ROLE_STORE_MANAGER else "/"
    return {
        "authenticated": True,
        "user_id": user["id"],
        "email": user["email"],
        "display_name": user["display_name"],
        "role": role,
        "role_label": ROLE_LABELS.get(role, role),
        "assigned_stores": user["assigned_stores"],
        "permissions": ROLE_PERMISSIONS.get(role, []),
        "redirect_route": redirect_route,
        "token": token,
        "expires_at": expires_at,
    }


def authenticate_user(email: str, password: str, remember_me: bool = False) -> dict[str, Any]:
    user = get_user_by_email(email)
    if not user or not verify_password(password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user["is_active"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated. Contact an administrator.",
        )

    token = generate_session_token()
    ttl_hours = 24 * 7 if remember_me else 24
    expires_at = create_session(hash_token(token), user["id"], ttl_hours=ttl_hours)
    return _format_auth_response(user, token, expires_at)


def verify_session_token(token: str) -> dict[str, Any]:
    user = get_session_user(hash_token(token))
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session is missing, expired, or has been logged out.",
        )
    return user


def logout_token(token: str) -> None:
    revoke_session(hash_token(token))


def register_via_invite(email: str, invite_code: str, password: str, display_name: str | None = None) -> dict[str, Any]:
    invite = get_invitation(invite_code)
    if not invite:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitation code not found.",
        )
    if invite["accepted_at"] is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This invitation has already been used.",
        )
    if invite["expires_at"] <= datetime.now(timezone.utc).isoformat():
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="This invitation has expired. Ask an administrator for a new invite.",
        )
    if invite["email"].lower() != email.strip().lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invitation code does not match the provided email address.",
        )
    if get_user_by_email(email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    pw_err = validate_password_strength(password)
    if pw_err:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=pw_err)

    final_name = display_name.strip() if display_name and display_name.strip() else invite["display_name"]
    # Role and assigned_stores come STRICTLY from the admin-issued invitation
    user = create_user(
        email=invite["email"],
        display_name=final_name,
        password_hash=hash_password(password),
        role=invite["role"],
        assigned_stores=invite["assigned_stores"],
    )
    mark_invitation_accepted(invite["invite_code"])

    token = generate_session_token()
    expires_at = create_session(hash_token(token), user["id"], ttl_hours=24)
    return _format_auth_response(user, token, expires_at)


def admin_create_user(
    email: str,
    display_name: str,
    password: str,
    role: str,
    assigned_stores: list[str],
) -> dict[str, Any]:
    if role not in VALID_ROLES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid role: {role}")
    if get_user_by_email(email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"User with email '{email}' already exists.",
        )
    pw_err = validate_password_strength(password)
    if pw_err:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=pw_err)

    stores = _normalize_store_assignment(role, assigned_stores)
    return create_user(
        email=email,
        display_name=display_name,
        password_hash=hash_password(password),
        role=role,
        assigned_stores=stores,
    )


def admin_update_user(
    user_id: int,
    role: str | None = None,
    assigned_stores: list[str] | None = None,
    is_active: bool | None = None,
    display_name: str | None = None,
    acting_admin_id: int | None = None,
) -> dict[str, Any]:
    if acting_admin_id is not None and user_id == acting_admin_id:
        if is_active is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Administrators cannot deactivate their own active account.",
            )
        if role is not None and role != ROLE_ADMIN:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Administrators cannot downgrade their own role.",
            )

    if role is not None and role not in VALID_ROLES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid role: {role}")

    norm_stores = None
    if assigned_stores is not None or role is not None:
        all_users = {u["id"]: u for u in list_users()}
        existing = all_users.get(user_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
        eff_role = role if role is not None else existing["role"]
        eff_stores = assigned_stores if assigned_stores is not None else existing["assigned_stores"]
        norm_stores = _normalize_store_assignment(eff_role, eff_stores)

    updated = update_user_access(
        user_id=user_id,
        role=role,
        assigned_stores=norm_stores,
        is_active=is_active,
        display_name=display_name,
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    return updated


def admin_create_invitation(
    email: str,
    display_name: str,
    role: str,
    assigned_stores: list[str],
    created_by_user_id: int,
) -> dict[str, Any]:
    if role not in VALID_ROLES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid role: {role}")
    if get_user_by_email(email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"An active user already exists for '{email}'.",
        )
    stores = _normalize_store_assignment(role, assigned_stores)
    code = generate_invite_code()
    return create_invitation(
        invite_code=code,
        email=email,
        display_name=display_name,
        role=role,
        assigned_stores=stores,
        created_by_user_id=created_by_user_id,
    )


def get_allowed_store_ids(user: dict[str, Any], all_store_ids: list[str]) -> list[str]:
    if user["role"] == ROLE_ADMIN or "*" in user["assigned_stores"]:
        return all_store_ids
    allowed = set(user["assigned_stores"])
    return [sid for sid in all_store_ids if sid in allowed]


def resolve_authorized_store_scope(
    user: dict[str, Any],
    requested_store_id: str | None,
    all_store_ids: list[str],
    allow_multi: bool = True,
) -> list[str] | None:
    """
    Returns:
      - None if Admin requests "ALL" (unrestricted)
      - list[str] of allowed store_ids if Regional/Store Manager requests "ALL" or specific store
    Raises 403 Forbidden if user requests an unassigned store or Store Manager requests "ALL" on multi-store view.
    """
    role = user["role"]
    assigned = user["assigned_stores"]

    if role == ROLE_ADMIN or "*" in assigned:
        if not requested_store_id or requested_store_id == "ALL":
            return None if allow_multi else ([all_store_ids[0]] if all_store_ids else [])
        return [requested_store_id]

    if not requested_store_id or requested_store_id == "ALL":
        if not allow_multi:
            return [assigned[0]]
        return list(assigned)

    if requested_store_id not in assigned:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access denied: your account is not authorized for store '{requested_store_id}'.",
        )
    return [requested_store_id]
