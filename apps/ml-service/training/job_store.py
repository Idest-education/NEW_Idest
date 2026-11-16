from __future__ import annotations

import threading
from typing import Any, Dict, List, Optional
from schemas.training import TrainingJobStatus, TrainingConfig


class JobStore:
    """Thread-safe in-memory store for training jobs."""

    def __init__(self) -> None:
        self._jobs: Dict[str, TrainingJobStatus] = {}
        self._lock = threading.Lock()

    def register_job(self, status: TrainingJobStatus) -> None:
        with self._lock:
            self._jobs[status.job_id] = status

    def get_job(self, job_id: str) -> Optional[TrainingJobStatus]:
        with self._lock:
            return self._jobs.get(job_id)

    def list_jobs(self) -> List[TrainingJobStatus]:
        with self._lock:
            return list(self._jobs.values())

    def update_job(
        self,
        job_id: str,
        status: Optional[str] = None,
        current_iter: Optional[int] = None,
        train_loss: Optional[float] = None,
        val_loss: Optional[float] = None,
        new_log_line: Optional[str] = None,
        error: Optional[str] = None,
        finished_at: Optional[Any] = None,
        adapter_path: Optional[str] = None,
    ) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return

            if status is not None:
                job.status = status
            if current_iter is not None:
                job.current_iter = current_iter
            if train_loss is not None:
                job.train_loss = train_loss
            if val_loss is not None:
                job.val_loss = val_loss
            if error is not None:
                job.error = error
            if finished_at is not None:
                job.finished_at = finished_at
            if adapter_path is not None:
                job.adapter_path = adapter_path

            if new_log_line:
                job.log_tail.append(new_log_line.strip())
                if len(job.log_tail) > 200:
                    job.log_tail.pop(0)


# Global singleton instance
job_store = JobStore()
