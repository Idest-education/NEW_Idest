from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres@localhost:54329/idest_demo")
SERVICE_HOST = os.getenv("ML_SERVICE_HOST", "0.0.0.0")
SERVICE_PORT = int(os.getenv("ML_SERVICE_PORT", "8001"))

# Base and checkpoint directories
DEFAULT_MODEL = os.getenv("DEFAULT_MODEL", "mlx-community/Qwen2.5-3B-Instruct-4bit")
MODELS_DIR = Path(os.getenv("MODELS_DIR", str(BASE_DIR / "models_store")))
DATA_DIR = Path(os.getenv("DATA_DIR", str(BASE_DIR / "data_store")))
RUNS_DIR = Path(os.getenv("RUNS_DIR", str(BASE_DIR / "runs")))
# LoRA adapter loaded with DEFAULT_MODEL on first use; empty means the bare base model.
_adapter = os.getenv("DEFAULT_ADAPTER", "")
DEFAULT_ADAPTER = str(BASE_DIR / _adapter) if _adapter else ""

ACTIVE_MODEL_KEY = "active_model"
