from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


RoleType = Literal["store_manager", "regional_manager", "admin"]


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=1)
    remember_me: bool = False


class LoginResponse(BaseModel):
    authenticated: bool
    user_id: int
    email: str
    display_name: str
    role: RoleType
    role_label: str
    assigned_stores: list[str]
    permissions: list[str]
    redirect_route: str
    token: str
    expires_at: str


class InviteRegisterRequest(BaseModel):
    email: str = Field(..., min_length=3)
    invite_code: str = Field(..., min_length=4)
    password: str = Field(..., min_length=8)
    display_name: str | None = None


class AdminCreateUserRequest(BaseModel):
    email: str = Field(..., min_length=3)
    display_name: str = Field(..., min_length=2)
    password: str = Field(..., min_length=8)
    role: RoleType
    assigned_stores: list[str] = Field(default_factory=list)


class AdminUpdateUserRequest(BaseModel):
    role: RoleType | None = None
    assigned_stores: list[str] | None = None
    is_active: bool | None = None
    display_name: str | None = None


class AdminCreateInviteRequest(BaseModel):
    email: str = Field(..., min_length=3)
    display_name: str = Field(..., min_length=2)
    role: RoleType
    assigned_stores: list[str] = Field(default_factory=list)


class SettingsUpdateRequest(BaseModel):
    default_store_id: str | None = None
    default_date: str | None = None
    detection_method: Literal["baseline_streak", "statistical_demand", "hybrid_isoforest"] | None = None
    min_streak_days: int | None = Field(default=None, ge=1, le=14)
    promo_lift: float | None = Field(default=None, ge=1.0, le=3.5)
    slow_mover_penalty: float | None = Field(default=None, ge=0.05, le=1.0)


class ProcessRequest(BaseModel):
    method: Literal["baseline_streak", "statistical_demand", "hybrid_isoforest"] = "statistical_demand"
    min_streak_days: int = Field(default=3, ge=1, le=14)
    promo_lift: float = Field(default=1.65, ge=1.0, le=3.5)
    slow_mover_penalty: float = Field(default=0.35, ge=0.05, le=1.0)


class EvaluationRequest(BaseModel):
    min_streak_days: int = Field(default=3, ge=1, le=14)
    train_fraction: float = Field(default=0.65, ge=0.4, le=0.85)


class GenericMessage(BaseModel):
    status: str
    message: str
    details: dict[str, Any] | None = None
