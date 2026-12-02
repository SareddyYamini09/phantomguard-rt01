"""
SQLite Persistence Layer for PhantomGuard
-----------------------------------------
Stores dataset upload status, active configuration settings, detection run
metadata, and chronological evaluation results cleanly in SQLite.
"""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator

from backend.app.core.config import settings
from backend.app.core.security import (
    ROLE_ADMIN,
    ROLE_REGIONAL_MANAGER,
    ROLE_STORE_MANAGER,
    hash_password,
)


def init_db(db_path: Path | None = None) -> None:
    target = db_path or settings.db_path
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(target)
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS dataset_registry (
                dataset_type TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                row_count INTEGER NOT NULL,
                is_sample INTEGER NOT NULL DEFAULT 0,
                validation_json TEXT NOT NULL,
                uploaded_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS evaluation_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                is_sample INTEGER NOT NULL,
                best_method TEXT NOT NULL,
                result_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS detection_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                method TEXT NOT NULL,
                min_streak_days INTEGER NOT NULL,
                total_rows_analyzed INTEGER NOT NULL,
                total_flagged_rows INTEGER NOT NULL,
                is_sample INTEGER NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS priority_queue_results (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date TEXT NOT NULL,
                store_id TEXT NOT NULL,
                sku_id TEXT NOT NULL,
                rank INTEGER NOT NULL,
                recorded_stock REAL NOT NULL,
                consecutive_zero_days INTEGER NOT NULL,
                expected_demand REAL NOT NULL,
                suspicion_score REAL NOT NULL,
                priority_level TEXT NOT NULL,
                explanation TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL UNIQUE,
                display_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL,
                assigned_stores_json TEXT NOT NULL,
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                expires_at TEXT NOT NULL,
                revoked INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_invitations (
                invite_code TEXT PRIMARY KEY,
                email TEXT NOT NULL,
                display_name TEXT NOT NULL,
                role TEXT NOT NULL,
                assigned_stores_json TEXT NOT NULL,
                created_by_user_id INTEGER,
                expires_at TEXT NOT NULL,
                accepted_at TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        _seed_default_users(conn)
        conn.commit()
    finally:
        conn.close()


def _seed_default_users(conn: sqlite3.Connection) -> None:
    count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    if count > 0:
        return
    now = datetime.now(timezone.utc).isoformat()
    defaults = [
        ("admin@phantomguard.demo", "System Admin & Analyst", "Admin@2026", ROLE_ADMIN, ["*"]),
        (
            "regional@phantomguard.demo",
            "Regional Operations Lead",
            "Regional@2026",
            ROLE_REGIONAL_MANAGER,
            ["STR-001", "STR-002", "STR-003"],
        ),
        (
            "manager@phantomguard.demo",
            "Koramangala Store Manager",
            "Phantom@2026",
            ROLE_STORE_MANAGER,
            ["STR-001"],
        ),
    ]
    for email, name, pw, role, stores in defaults:
        conn.execute(
            """
            INSERT INTO users (email, display_name, password_hash, role, assigned_stores_json, is_active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (email, name, hash_password(pw), role, json.dumps(stores), now, now),
        )


@contextmanager
def get_conn(db_path: Path | None = None) -> Iterator[sqlite3.Connection]:
    target = db_path or settings.db_path
    init_db(target)
    conn = sqlite3.connect(target)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def save_setting(key: str, value: Any, db_path: Path | None = None) -> None:
    with get_conn(db_path) as conn:
        conn.execute(
            """
            INSERT INTO app_settings (key, value_json, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET
                value_json = excluded.value_json,
                updated_at = excluded.updated_at
            """,
            (key, json.dumps(value), _utc_now()),
        )
        conn.commit()


def load_setting(key: str, default: Any = None, db_path: Path | None = None) -> Any:
    with get_conn(db_path) as conn:
        row = conn.execute("SELECT value_json FROM app_settings WHERE key = ?", (key,)).fetchone()
        if not row:
            return default
        return json.loads(row["value_json"])


def upsert_dataset_record(
    dataset_type: str,
    filename: str,
    row_count: int,
    is_sample: bool,
    validation: dict[str, Any],
    db_path: Path | None = None,
) -> None:
    with get_conn(db_path) as conn:
        conn.execute(
            """
            INSERT INTO dataset_registry (dataset_type, filename, row_count, is_sample, validation_json, uploaded_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(dataset_type) DO UPDATE SET
                filename = excluded.filename,
                row_count = excluded.row_count,
                is_sample = excluded.is_sample,
                validation_json = excluded.validation_json,
                uploaded_at = excluded.uploaded_at
            """,
            (dataset_type, filename, row_count, int(is_sample), json.dumps(validation), _utc_now()),
        )
        conn.commit()


def get_dataset_registry(db_path: Path | None = None) -> list[dict[str, Any]]:
    with get_conn(db_path) as conn:
        rows = conn.execute("SELECT * FROM dataset_registry ORDER BY dataset_type").fetchall()
        return [
            {
                "dataset_type": r["dataset_type"],
                "filename": r["filename"],
                "row_count": r["row_count"],
                "is_sample": bool(r["is_sample"]),
                "validation": json.loads(r["validation_json"]),
                "uploaded_at": r["uploaded_at"],
            }
            for r in rows
        ]


def clear_dataset_registry(db_path: Path | None = None) -> None:
    with get_conn(db_path) as conn:
        conn.execute("DELETE FROM dataset_registry")
        conn.commit()


def save_evaluation_run(
    is_sample: bool,
    best_method: str,
    result: dict[str, Any],
    db_path: Path | None = None,
) -> None:
    with get_conn(db_path) as conn:
        conn.execute(
            """
            INSERT INTO evaluation_runs (is_sample, best_method, result_json, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (int(is_sample), best_method, json.dumps(result), _utc_now()),
        )
        conn.commit()


def get_latest_evaluation_run(db_path: Path | None = None) -> dict[str, Any] | None:
    with get_conn(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM evaluation_runs ORDER BY id DESC LIMIT 1"
        ).fetchone()
        if not row:
            return None
        return {
            "id": row["id"],
            "is_sample": bool(row["is_sample"]),
            "best_method": row["best_method"],
            "result": json.loads(row["result_json"]),
            "created_at": row["created_at"],
        }


def save_detection_run(
    method: str,
    min_streak_days: int,
    total_rows_analyzed: int,
    total_flagged_rows: int,
    is_sample: bool,
    db_path: Path | None = None,
) -> None:
    with get_conn(db_path) as conn:
        conn.execute(
            """
            INSERT INTO detection_runs (method, min_streak_days, total_rows_analyzed, total_flagged_rows, is_sample, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (method, min_streak_days, total_rows_analyzed, total_flagged_rows, int(is_sample), _utc_now()),
        )
        conn.commit()


def save_priority_queue_results(rows: list[dict[str, Any]], db_path: Path | None = None) -> None:
    """Persist the latest-date Top-20 ranked results per store in SQLite."""
    with get_conn(db_path) as conn:
        conn.execute("DELETE FROM priority_queue_results")
        now = _utc_now()
        conn.executemany(
            """
            INSERT INTO priority_queue_results (
                date, store_id, sku_id, rank, recorded_stock,
                consecutive_zero_days, expected_demand, suspicion_score,
                priority_level, explanation, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    str(r["date"]),
                    str(r["store_id"]),
                    str(r["sku_id"]),
                    int(r["rank"]),
                    float(r["recorded_stock"]),
                    int(r["consecutive_zero_days"]),
                    float(r["expected_demand"]),
                    float(r["suspicion_score"]),
                    str(r["priority_level"]),
                    str(r["explanation"]),
                    now,
                )
                for r in rows
            ],
        )
        conn.commit()


def _row_to_user(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "email": row["email"],
        "display_name": row["display_name"],
        "password_hash": row["password_hash"],
        "role": row["role"],
        "assigned_stores": json.loads(row["assigned_stores_json"]),
        "is_active": bool(row["is_active"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def get_user_by_email(email: str, db_path: Path | None = None) -> dict[str, Any] | None:
    with get_conn(db_path) as conn:
        row = conn.execute("SELECT * FROM users WHERE lower(email) = lower(?)", (email.strip(),)).fetchone()
        return _row_to_user(row) if row else None


def get_user_by_id(user_id: int, db_path: Path | None = None) -> dict[str, Any] | None:
    with get_conn(db_path) as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _row_to_user(row) if row else None


def list_users(db_path: Path | None = None) -> list[dict[str, Any]]:
    with get_conn(db_path) as conn:
        rows = conn.execute("SELECT * FROM users ORDER BY id ASC").fetchall()
        out = []
        for r in rows:
            u = _row_to_user(r)
            u.pop("password_hash", None)
            out.append(u)
        return out


def create_user(
    email: str,
    display_name: str,
    password_hash: str,
    role: str,
    assigned_stores: list[str],
    db_path: Path | None = None,
) -> dict[str, Any]:
    now = _utc_now()
    with get_conn(db_path) as conn:
        cur = conn.execute(
            """
            INSERT INTO users (email, display_name, password_hash, role, assigned_stores_json, is_active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (email.strip().lower(), display_name.strip(), password_hash, role, json.dumps(assigned_stores), now, now),
        )
        conn.commit()
        uid = cur.lastrowid
    user = get_user_by_id(int(uid), db_path)
    assert user is not None
    user.pop("password_hash", None)
    return user


def update_user_access(
    user_id: int,
    role: str | None = None,
    assigned_stores: list[str] | None = None,
    is_active: bool | None = None,
    display_name: str | None = None,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    existing = get_user_by_id(user_id, db_path)
    if not existing:
        return None
    new_role = role if role is not None else existing["role"]
    new_stores = assigned_stores if assigned_stores is not None else existing["assigned_stores"]
    new_active = int(is_active) if is_active is not None else int(existing["is_active"])
    new_name = display_name.strip() if display_name is not None else existing["display_name"]
    with get_conn(db_path) as conn:
        conn.execute(
            """
            UPDATE users
            SET role = ?, assigned_stores_json = ?, is_active = ?, display_name = ?, updated_at = ?
            WHERE id = ?
            """,
            (new_role, json.dumps(new_stores), new_active, new_name, _utc_now(), user_id),
        )
        conn.commit()
    updated = get_user_by_id(user_id, db_path)
    if updated:
        updated.pop("password_hash", None)
    return updated


def create_session(token_hash: str, user_id: int, ttl_hours: int = 24, db_path: Path | None = None) -> str:
    now = datetime.now(timezone.utc)
    expires_at = (now + timedelta(hours=ttl_hours)).isoformat()
    with get_conn(db_path) as conn:
        conn.execute(
            """
            INSERT INTO user_sessions (token_hash, user_id, expires_at, revoked, created_at)
            VALUES (?, ?, ?, 0, ?)
            """,
            (token_hash, user_id, expires_at, now.isoformat()),
        )
        conn.commit()
    return expires_at


def get_session_user(token_hash: str, db_path: Path | None = None) -> dict[str, Any] | None:
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn(db_path) as conn:
        row = conn.execute(
            """
            SELECT u.*, s.expires_at, s.revoked
            FROM user_sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = ?
            """,
            (token_hash,),
        ).fetchone()
        if not row:
            return None
        if int(row["revoked"]) == 1 or str(row["expires_at"]) <= now_iso or int(row["is_active"]) == 0:
            return None
        user = _row_to_user(row)
        user.pop("password_hash", None)
        return user


def revoke_session(token_hash: str, db_path: Path | None = None) -> None:
    with get_conn(db_path) as conn:
        conn.execute("UPDATE user_sessions SET revoked = 1 WHERE token_hash = ?", (token_hash,))
        conn.commit()


def create_invitation(
    invite_code: str,
    email: str,
    display_name: str,
    role: str,
    assigned_stores: list[str],
    created_by_user_id: int,
    ttl_days: int = 7,
    db_path: Path | None = None,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    expires_at = (now + timedelta(days=ttl_days)).isoformat()
    with get_conn(db_path) as conn:
        conn.execute(
            """
            INSERT INTO user_invitations (
                invite_code, email, display_name, role, assigned_stores_json,
                created_by_user_id, expires_at, accepted_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)
            """,
            (
                invite_code,
                email.strip().lower(),
                display_name.strip(),
                role,
                json.dumps(assigned_stores),
                created_by_user_id,
                expires_at,
                now.isoformat(),
            ),
        )
        conn.commit()
    return {
        "invite_code": invite_code,
        "email": email.strip().lower(),
        "display_name": display_name.strip(),
        "role": role,
        "assigned_stores": assigned_stores,
        "expires_at": expires_at,
        "accepted_at": None,
        "created_at": now.isoformat(),
    }


def list_invitations(db_path: Path | None = None) -> list[dict[str, Any]]:
    with get_conn(db_path) as conn:
        rows = conn.execute("SELECT * FROM user_invitations ORDER BY created_at DESC").fetchall()
        return [
            {
                "invite_code": r["invite_code"],
                "email": r["email"],
                "display_name": r["display_name"],
                "role": r["role"],
                "assigned_stores": json.loads(r["assigned_stores_json"]),
                "expires_at": r["expires_at"],
                "accepted_at": r["accepted_at"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]


def get_invitation(invite_code: str, db_path: Path | None = None) -> dict[str, Any] | None:
    with get_conn(db_path) as conn:
        r = conn.execute(
            "SELECT * FROM user_invitations WHERE upper(invite_code) = upper(?)",
            (invite_code.strip(),),
        ).fetchone()
        if not r:
            return None
        return {
            "invite_code": r["invite_code"],
            "email": r["email"],
            "display_name": r["display_name"],
            "role": r["role"],
            "assigned_stores": json.loads(r["assigned_stores_json"]),
            "expires_at": r["expires_at"],
            "accepted_at": r["accepted_at"],
            "created_at": r["created_at"],
        }


def mark_invitation_accepted(invite_code: str, db_path: Path | None = None) -> None:
    with get_conn(db_path) as conn:
        conn.execute(
            "UPDATE user_invitations SET accepted_at = ? WHERE invite_code = ?",
            (_utc_now(), invite_code),
        )
        conn.commit()
