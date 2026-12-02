"""Convenience launcher when running from inside the backend/ directory."""

from __future__ import annotations

import os
import sys
from pathlib import Path
import uvicorn

PROJECT_ROOT = str(Path(__file__).resolve().parents[1])
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)
os.environ["PYTHONPATH"] = PROJECT_ROOT + (
    os.pathsep + os.environ["PYTHONPATH"] if os.environ.get("PYTHONPATH") else ""
)

if __name__ == "__main__":
    port = int(os.getenv("PORT", "8001"))
    uvicorn.run("backend.app.main:app", host="127.0.0.1", port=port, reload=True)
