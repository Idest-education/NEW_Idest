from __future__ import annotations

from typing import List
from fastapi import APIRouter, HTTPException

from schemas.training import TrainingConfig, TrainingJobStatus
from training.job_store import job_store
from training.runner import launch_training_job

router = APIRouter(prefix="/train", tags=["training"])


@router.post("", response_model=dict)
def start_training(config: TrainingConfig):
    # Check if a job is already actively running
    running_jobs = [j for j in job_store.list_jobs() if j.status == "running"]
    if running_jobs:
        raise HTTPException(
            status_code=409,
            detail=f"Job {running_jobs[0].job_id} is already in progress. Only one training job can run at a time.",
        )

    job_id = launch_training_job(config)
    return {
        "message": "Training job started asynchronously",
        "job_id": job_id,
        "config": config.model_dump(),
    }


@router.get("/{job_id}", response_model=TrainingJobStatus)
def get_job_status(job_id: str):
    job = job_store.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Job {job_id} not found")
    return job


@router.get("", response_model=List[TrainingJobStatus])
def list_training_jobs():
    return job_store.list_jobs()
