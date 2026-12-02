"""FastAPI authentication and role-based authorization dependencies."""

from __future__ import annotations

from typing import Any, Callable
from fastapi import Depends, Header, HTTPException, status

from backend.app.services.auth_service import verify_session_token


def extract_bearer_token(authorization: str | None = Header(default=None)) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Provide a valid Bearer token.",
        )
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token is empty.",
        )
    return token


def get_current_user(token: str = Depends(extract_bearer_token)) -> dict[str, Any]:
    return verify_session_token(token)


def require_roles(*allowed_roles: str) -> Callable[[dict[str, Any]], dict[str, Any]]:
    def _dependency(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        if user["role"] not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{user['role']}' is not authorized to perform this action.",
            )
        return user

    return _dependency
