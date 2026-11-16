from __future__ import annotations

from datetime import datetime
from typing import List, Optional, Literal
from pydantic import BaseModel, Field


class TrainingConfig(BaseModel):
    model_name: str = Field(
        default="mlx-community/Qwen2.5-3B-Instruct-4bit",
        description="Base HuggingFace/MLX model identifier"
    )
    dataset_dir: str = Field(
        default="data_store/processed",
        description="Directory containing train.jsonl and valid.jsonl"
    )
    output_dir: str = Field(
        default="models_store/checkpoints",
        description="Directory where trained LoRA adapters will be saved"
    )
    iters: int = Field(default=800, ge=50, le=5000, description="Training iterations")
    batch_size: int = Field(default=4, ge=1, le=16, description="Batch size per step")
    learning_rate: float = Field(default=2e-4, ge=1e-6, le=1e-2)
    lora_layers: int = Field(default=16, ge=4, le=36, description="Number of top layers with LoRA")
    lora_rank: int = Field(default=16, ge=4, le=64, description="LoRA rank dimension")
    lora_alpha: float = Field(default=32.0, description="LoRA scaling factor")
    max_seq_length: int = Field(default=2048, ge=512, le=4096)
    seed: int = Field(default=42, description="Random seed for reproducibility")
    save_every: int = Field(default=100, description="Save checkpoint step frequency")


class TrainingJobStatus(BaseModel):
    job_id: str
    status: Literal["pending", "running", "completed", "failed"]
    config: TrainingConfig
    current_iter: int = 0
    total_iters: int = 0
    train_loss: Optional[float] = None
    val_loss: Optional[float] = None
    log_tail: List[str] = Field(default_factory=list)
    created_at: datetime
    started_at: Optional[datetime] = None
    finished_at: Optional[datetime] = None
    error: Optional[str] = None
    adapter_path: Optional[str] = None
