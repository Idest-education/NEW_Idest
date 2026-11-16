from __future__ import annotations

from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path
import re
import subprocess
import sys
import threading
import time
from typing import Optional

from config import BASE_DIR, MODELS_DIR
from schemas.training import TrainingConfig, TrainingJobStatus
from training.job_store import job_store

logger = logging.getLogger(__name__)

ITER_PATTERN = re.compile(r"Iter(?:ation)?\s+(\d+):\s+Train loss\s+([\d.]+)", re.IGNORECASE)
VAL_PATTERN = re.compile(r"Val loss\s+([\d.]+)", re.IGNORECASE)


def start_training_detached(job_id: str, config: TrainingConfig) -> Path:
    """Launches mlx_lm.lora as a detached system process writing to train.log."""
    python_bin = sys.executable
    adapter_out = MODELS_DIR / "checkpoints" / job_id
    adapter_out.mkdir(parents=True, exist_ok=True)

    log_path = adapter_out / "train.log"
    meta_path = adapter_out / "job_meta.json"

    cmd = [
        python_bin,
        "-m",
        "mlx_lm.lora",
        "--model",
        config.model_name,
        "--train",
        "--data",
        str(Path(config.dataset_dir).resolve()),
        "--adapter-path",
        str(adapter_out.resolve()),
        "--iters",
        str(config.iters),
        "--batch-size",
        str(config.batch_size),
        "--learning-rate",
        str(config.learning_rate),
        "--num-layers",
        str(config.lora_layers),
        "--max-seq-length",
        str(config.max_seq_length),
        "--save-every",
        str(config.save_every),
        "--seed",
        str(config.seed),
        "--mask-prompt",
        "--grad-checkpoint",
    ]

    initial_meta = {
        "job_id": job_id,
        "status": "running",
        "started_at": datetime.now(timezone.utc).isoformat(),
        "adapter_path": str(adapter_out),
        "config": config.model_dump(),
    }
    with open(meta_path, "w", encoding="utf-8") as mf:
        json.dump(initial_meta, mf, indent=2)

    log_file = open(log_path, "w", encoding="utf-8")
    proc = subprocess.Popen(
        cmd,
        stdout=log_file,
        stderr=subprocess.STDOUT,
        text=True,
        cwd=str(BASE_DIR),
        start_new_session=True,  # Detach process so it persists across CLI session
    )

    logger.info(f"Launched detached training process PID={proc.pid} for job {job_id}")
    return log_path


def launch_training_job(config: TrainingConfig) -> str:
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    model_tag = config.model_name.split("/")[-1].lower()
    job_id = f"{model_tag}_{timestamp}"

    status = TrainingJobStatus(
        job_id=job_id,
        status="running",
        config=config,
        total_iters=config.iters,
        created_at=datetime.now(timezone.utc),
        started_at=datetime.now(timezone.utc),
    )
    job_store.register_job(status)

    start_training_detached(job_id, config)
    return job_id
