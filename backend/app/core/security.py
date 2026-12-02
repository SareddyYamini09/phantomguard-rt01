"""
Security, Password Hashing, and Role Definitions for PhantomGuard
-----------------------------------------------------------------
Uses PBKDF2-HMAC-SHA256 (310,000 iterations + per-user random salt) and
cryptographic bearer tokens stored hashed in SQLite.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets


ROLE_STORE_MANAGER = "store_manager"
ROLE_REGIONAL_MANAGER = "regional_manager"
ROLE_ADMIN = "admin"

VALID_ROLES = {ROLE_STORE_MANAGER, ROLE_REGIONAL_MANAGER, ROLE_ADMIN}

ROLE_LABELS = {
    ROLE_STORE_MANAGER: "Store Manager",
    ROLE_REGIONAL_MANAGER: "Regional Manager",
    ROLE_ADMIN: "Admin / Data Analyst",
}

ROLE_PERMISSIONS = {
    ROLE_STORE_MANAGER: [
        "view_assigned_store_overview",
        "view_assigned_store_queue",
        "investigate_assigned_store_sku",
        "export_assigned_store_queue",
    ],
    ROLE_REGIONAL_MANAGER: [
        "view_assigned_stores_overview",
        "compare_assigned_stores",
        "view_assigned_stores_queue",
        "investigate_assigned_stores_sku",
        "export_assigned_stores_queue",
        "view_model_performance",
    ],
    ROLE_ADMIN: [
        "manage_users",
        "upload_datasets",
        "process_datasets",
        "run_detection",
        "run_evaluation",
        "view_model_performance",
        "configure_settings",
        "view_all_stores",
    ],
}

PBKDF2_ITERATIONS = 310_000


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iters_str, salt_hex, digest_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iters_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(digest_hex)
    except Exception:
        return False

    computed = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(computed, expected)


def validate_password_strength(password: str) -> str | None:
    if len(password) < 8:
        return "Password must be at least 8 characters long."
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        return "Password must include at least one letter and one number."
    return None


def generate_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_invite_code() -> str:
    # Human-friendly 12-char alphanumeric code grouped as XXXX-XXXX-XXXX
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    raw = "".join(secrets.choice(alphabet) for _ in range(12))
    return f"{raw[:4]}-{raw[4:8]}-{raw[8:12]}"
