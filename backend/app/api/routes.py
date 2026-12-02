from __future__ import annotations

from typing import Any
from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status

from backend.app.api.deps import extract_bearer_token, get_current_user, require_roles
from backend.app.core.config import DAILY_INSPECTION_BUDGET, settings
from backend.app.core.database import list_invitations, list_users
from backend.app.core.security import (
    ROLE_ADMIN,
    ROLE_LABELS,
    ROLE_PERMISSIONS,
    ROLE_REGIONAL_MANAGER,
    ROLE_STORE_MANAGER,
)
from backend.app.schemas.api_schemas import (
    AdminCreateInviteRequest,
    AdminCreateUserRequest,
    AdminUpdateUserRequest,
    EvaluationRequest,
    InviteRegisterRequest,
    LoginRequest,
    LoginResponse,
    ProcessRequest,
    SettingsUpdateRequest,
)
from backend.app.services.auth_service import (
    admin_create_invitation,
    admin_create_user,
    admin_update_user,
    authenticate_user,
    get_allowed_store_ids,
    logout_token,
    register_via_invite,
    resolve_authorized_store_scope,
)
from backend.app.services.detection import DetectionConfig
from backend.app.services.validation import DATASET_SPECS
from backend.app.services.workspace import workspace


router = APIRouter(prefix="/api", tags=["PhantomGuard API"])


@router.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "PhantomGuard RT-01", "version": settings.version}


# ---------------------------------------------------------------------------
# Authentication & Invitation Onboarding
# ---------------------------------------------------------------------------


@router.post("/auth/login", response_model=LoginResponse)
def login(payload: LoginRequest) -> dict[str, Any]:
    workspace.ensure_initialized()
    return authenticate_user(payload.email, payload.password, remember_me=payload.remember_me)


@router.post("/auth/register-invite", response_model=LoginResponse)
def register_invited_employee(payload: InviteRegisterRequest) -> dict[str, Any]:
    """
    Invitation-based employee onboarding. Role and assigned stores come strictly
    from the admin-issued invitation record, never from client input.
    """
    workspace.ensure_initialized()
    return register_via_invite(
        email=payload.email,
        invite_code=payload.invite_code,
        password=payload.password,
        display_name=payload.display_name,
    )


@router.post("/auth/logout")
def logout(token: str = Depends(extract_bearer_token)) -> dict[str, str]:
    logout_token(token)
    return {"status": "logged_out"}


@router.get("/auth/me")
def get_me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    role = user["role"]
    return {
        "user_id": user["id"],
        "email": user["email"],
        "display_name": user["display_name"],
        "role": role,
        "role_label": ROLE_LABELS.get(role, role),
        "assigned_stores": user["assigned_stores"],
        "permissions": ROLE_PERMISSIONS.get(role, []),
        "redirect_route": "/queue" if role == ROLE_STORE_MANAGER else "/",
    }


# ---------------------------------------------------------------------------
# Admin User & Invitation Management (Admin / Data Analyst Only)
# ---------------------------------------------------------------------------


@router.get("/users")
def get_all_users(_admin: dict[str, Any] = Depends(require_roles(ROLE_ADMIN))) -> dict[str, Any]:
    workspace.ensure_initialized()
    return {"users": list_users()}


@router.post("/users", status_code=status.HTTP_201_CREATED)
def create_employee_account(
    payload: AdminCreateUserRequest,
    _admin: dict[str, Any] = Depends(require_roles(ROLE_ADMIN)),
) -> dict[str, Any]:
    workspace.ensure_initialized()
    created = admin_create_user(
        email=payload.email,
        display_name=payload.display_name,
        password=payload.password,
        role=payload.role,
        assigned_stores=payload.assigned_stores,
    )
    return {"user": created}


@router.patch("/users/{user_id}")
def update_employee_access(
    user_id: int,
    payload: AdminUpdateUserRequest,
    admin: dict[str, Any] = Depends(require_roles(ROLE_ADMIN)),
) -> dict[str, Any]:
    updated = admin_update_user(
        user_id=user_id,
        role=payload.role,
        assigned_stores=payload.assigned_stores,
        is_active=payload.is_active,
        display_name=payload.display_name,
        acting_admin_id=admin["id"],
    )
    return {"user": updated}


@router.get("/users/invitations")
def get_invitations(_admin: dict[str, Any] = Depends(require_roles(ROLE_ADMIN))) -> dict[str, Any]:
    return {"invitations": list_invitations()}


@router.post("/users/invitations", status_code=status.HTTP_201_CREATED)
def issue_invitation(
    payload: AdminCreateInviteRequest,
    admin: dict[str, Any] = Depends(require_roles(ROLE_ADMIN)),
) -> dict[str, Any]:
    invite = admin_create_invitation(
        email=payload.email,
        display_name=payload.display_name,
        role=payload.role,
        assigned_stores=payload.assigned_stores,
        created_by_user_id=admin["id"],
    )
    return {"invitation": invite}


# ---------------------------------------------------------------------------
# Dataset Ingestion & Processing (Admin / Data Analyst Only)
# ---------------------------------------------------------------------------


@router.get("/datasets/status")
def datasets_status(_admin: dict[str, Any] = Depends(require_roles(ROLE_ADMIN))) -> dict:
    workspace.ensure_initialized()
    return workspace.get_dataset_status()


@router.post("/datasets/load-sample")
def load_sample_data(_admin: dict[str, Any] = Depends(require_roles(ROLE_ADMIN))) -> dict:
    try:
        status_obj = workspace.load_sample_dataset()
        return {"status": "loaded", "dataset_status": status_obj}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc)) from exc


@router.post("/datasets/upload/{dataset_type}")
async def upload_dataset(
    dataset_type: str,
    file: UploadFile = File(...),
    _admin: dict[str, Any] = Depends(require_roles(ROLE_ADMIN)),
) -> dict:
    if dataset_type not in DATASET_SPECS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported dataset type '{dataset_type}'. Allowed: {', '.join(DATASET_SPECS.keys())}",
        )
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only .csv files are accepted.",
        )

    raw_bytes = await file.read()
    try:
        res = workspace.upload_csv(dataset_type, file.filename, raw_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if not res["accepted"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": "Dataset failed validation checks.",
                "report": res["report"],
            },
        )
    return res


@router.post("/process")
def process_datasets(
    payload: ProcessRequest | None = None,
    _admin: dict[str, Any] = Depends(require_roles(ROLE_ADMIN)),
) -> dict:
    cfg = None
    if payload is not None:
        cfg = DetectionConfig(
            method=payload.method,
            min_streak_days=payload.min_streak_days,
            promo_lift=payload.promo_lift,
            slow_mover_penalty=payload.slow_mover_penalty,
            budget=DAILY_INSPECTION_BUDGET,
        )
        workspace.update_settings(
            {
                "detection_method": payload.method,
                "min_streak_days": payload.min_streak_days,
                "promo_lift": payload.promo_lift,
                "slow_mover_penalty": payload.slow_mover_penalty,
            }
        )
    try:
        return workspace.run_pipeline(override_cfg=cfg)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


# ---------------------------------------------------------------------------
# Role & Store-Scoped Retail Surveillance Endpoints
# ---------------------------------------------------------------------------


@router.get("/stores")
def list_stores(user: dict[str, Any] = Depends(get_current_user)) -> dict:
    workspace.ensure_initialized()
    all_stores = workspace.get_available_stores()
    allowed_ids = get_allowed_store_ids(user, [s["store_id"] for s in all_stores])
    return {"stores": [s for s in all_stores if s["store_id"] in allowed_ids]}


@router.get("/dates")
def list_dates(_user: dict[str, Any] = Depends(get_current_user)) -> dict:
    workspace.ensure_initialized()
    return {"dates": workspace.get_available_dates()}


@router.get("/overview")
def get_overview(
    store_id: str | None = Query(default=None),
    date: str | None = Query(default=None),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict:
    workspace.ensure_initialized()
    all_store_ids = [s["store_id"] for s in workspace.get_available_stores()]
    allowed_ids = get_allowed_store_ids(user, all_store_ids)

    if user["role"] == ROLE_STORE_MANAGER and store_id == "ALL":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Store Managers cannot access multi-store ('ALL') views.",
        )

    scope = resolve_authorized_store_scope(user, store_id, all_store_ids, allow_multi=True)
    effective_store_arg = (
        "ALL" if (scope is None or len(scope) > 1) else (scope[0] if scope else "ALL")
    )
    return workspace.get_overview(
        store_id=effective_store_arg,
        date_str=date,
        allowed_stores=None if user["role"] == ROLE_ADMIN else allowed_ids,
    )


@router.get("/queue")
def get_daily_queue(
    store_id: str | None = Query(default=None),
    date: str | None = Query(default=None),
    search: str | None = Query(default=None),
    priority: str | None = Query(default="ALL"),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict:
    workspace.ensure_initialized()
    all_store_ids = [s["store_id"] for s in workspace.get_available_stores()]
    scope = resolve_authorized_store_scope(user, store_id, all_store_ids, allow_multi=False)
    target_store = scope[0] if scope else None
    return workspace.get_priority_queue(
        store_id=target_store,
        date_str=date,
        search=search,
        priority_filter=priority,
    )


@router.get("/queue/export")
def export_daily_queue(
    store_id: str | None = Query(default=None),
    date: str | None = Query(default=None),
    user: dict[str, Any] = Depends(get_current_user),
) -> Response:
    workspace.ensure_initialized()
    all_store_ids = [s["store_id"] for s in workspace.get_available_stores()]
    scope = resolve_authorized_store_scope(user, store_id, all_store_ids, allow_multi=False)
    target_store = scope[0] if scope else None
    filename, csv_content = workspace.export_priority_queue_csv(store_id=target_store, date_str=date)
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/sku/{store_id}/{sku_id}")
def get_sku_investigation(
    store_id: str,
    sku_id: str,
    date: str | None = Query(default=None),
    lookback_days: int = Query(default=45, ge=7, le=180),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict:
    workspace.ensure_initialized()
    all_store_ids = [s["store_id"] for s in workspace.get_available_stores()]
    resolve_authorized_store_scope(user, store_id, all_store_ids, allow_multi=False)
    try:
        return workspace.get_sku_investigation(
            store_id=store_id,
            sku_id=sku_id,
            date_str=date,
            lookback_days=lookback_days,
        )
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


# ---------------------------------------------------------------------------
# Model Performance & Settings
# ---------------------------------------------------------------------------


@router.get("/evaluation")
def get_evaluation(
    _user: dict[str, Any] = Depends(require_roles(ROLE_REGIONAL_MANAGER, ROLE_ADMIN)),
) -> dict:
    workspace.ensure_initialized()
    return workspace.get_evaluation_status()


@router.post("/evaluation/run")
def run_evaluation(
    payload: EvaluationRequest | None = None,
    _admin: dict[str, Any] = Depends(require_roles(ROLE_ADMIN)),
) -> dict:
    req = payload or EvaluationRequest()
    try:
        return workspace.run_evaluation(
            min_streak_days=req.min_streak_days,
            train_fraction=req.train_fraction,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/settings")
def get_settings(_admin: dict[str, Any] = Depends(require_roles(ROLE_ADMIN))) -> dict:
    workspace.ensure_initialized()
    return workspace.get_ui_settings()


@router.put("/settings")
def update_settings(
    payload: SettingsUpdateRequest,
    _admin: dict[str, Any] = Depends(require_roles(ROLE_ADMIN)),
) -> dict:
    workspace.ensure_initialized()
    return workspace.update_settings(payload.model_dump())
