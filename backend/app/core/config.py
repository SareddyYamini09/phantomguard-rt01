from __future__ import annotations

import os
from pathlib import Path
from pydantic import BaseModel


PROJECT_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_DATASETS_DIR = PROJECT_ROOT / "datasets"
DEFAULT_EVALUATION_DIR = PROJECT_ROOT / "evaluation"
DEFAULT_RUNTIME_DIR = PROJECT_ROOT / "backend" / "app" / "data" / "runtime"
DEFAULT_DB_PATH = DEFAULT_RUNTIME_DIR / "phantomguard.db"

DAILY_INSPECTION_BUDGET = 20  # Fixed RT-01 requirement


class AppSettings(BaseModel):
    app_name: str = "PhantomGuard — The Phantom Stock-Out Detector"
    version: str = "1.0.0"
    problem_id: str = "RT-01"
    inspection_budget: int = DAILY_INSPECTION_BUDGET
    demo_username: str = os.getenv("PHANTOMGUARD_DEMO_USER", "manager@phantomguard.demo")
    demo_password: str = os.getenv("PHANTOMGUARD_DEMO_PASS", "Phantom@2026")
    db_path: Path = DEFAULT_DB_PATH
    datasets_dir: Path = DEFAULT_DATASETS_DIR
    evaluation_dir: Path = DEFAULT_EVALUATION_DIR
    runtime_dir: Path = DEFAULT_RUNTIME_DIR


settings = AppSettings()
