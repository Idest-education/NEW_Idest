from __future__ import annotations

from datetime import datetime
from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class MetricGroup(BaseModel):
    qwk: float = Field(..., description="Quadratic Weighted Kappa")
    mae: float = Field(..., description="Mean Absolute Error")
    exact_agreement: float = Field(..., description="Percentage with exact score agreement (0-100)")
    adjacent_agreement: float = Field(..., description="Percentage within +/- 0.5 band (0-100)")
    sample_count: int


class EvaluationReport(BaseModel):
    model_name: str
    evaluated_at: datetime
    test_set_size: int
    overall_metrics: MetricGroup
    criteria_metrics: Dict[str, MetricGroup] = Field(
        ...,
        description="Per-criterion metrics (task_response, coherence_cohesion, lexical_resource, grammatical_range_accuracy)"
    )
    task_1_metrics: Optional[MetricGroup] = None
    task_2_metrics: Optional[MetricGroup] = None
    summary_markdown: Optional[str] = None


class EvaluationRequest(BaseModel):
    adapter_path: Optional[str] = Field(
        default=None,
        description="Path to LoRA adapter weights (None for base pretrained model)"
    )
    test_split_path: str = Field(
        default="data_store/processed/test.jsonl",
        description="Path to held-out gold test JSONL"
    )
    batch_size: int = Field(default=4, ge=1, le=16)
