from __future__ import annotations

import math
from typing import List, Literal, Optional
from pydantic import BaseModel, Field, field_validator

Criterion = Literal[
    "task_response",
    "coherence_cohesion",
    "lexical_resource",
    "grammatical_range_accuracy",
]

CRITERIA: tuple[Criterion, ...] = (
    "task_response",
    "coherence_cohesion",
    "lexical_resource",
    "grammatical_range_accuracy",
)


def compute_overall_band(bands: List[float]) -> float:
    """Official IELTS rounding rule:
    Mean of the four criteria; .25 rounds up to .5 and .75 rounds up to the next band.
    """
    if not bands:
        return 0.0
    return math.floor(sum(bands) / len(bands) * 2 + 0.5) / 2


class CriterionAssessment(BaseModel):
    evidence: List[str] = Field(default_factory=list, description="Verbatim quotes from essay justifying the band")
    reasoning: str = Field(..., description="Rubric descriptor match explanation")
    band: float = Field(ge=0, le=9.0, description="IELTS band score (0 to 9 in steps of 0.5)")
    comment: str = Field(..., description="Actionable feedback for candidate")

    @field_validator("band")
    @classmethod
    def validate_half_band(cls, v: float) -> float:
        if v * 2 != int(v * 2):
            raise ValueError(f"Band {v} is not on a 0.5 step increment")
        return v


class SentenceFeedback(BaseModel):
    original: str = Field(..., description="Exact quoted phrase/sentence from candidate")
    explanation: str = Field(..., description="Why this phrase is weak or erroneous")
    suggestion: str = Field(..., description="Concrete rewrite at target band level")
    category: Criterion = Field(..., description="Affected assessment criterion")


class IELTSScoringResult(BaseModel):
    task_response: CriterionAssessment
    coherence_cohesion: CriterionAssessment
    lexical_resource: CriterionAssessment
    grammatical_range_accuracy: CriterionAssessment
    overall: Optional[float] = Field(default=None, description="Calculated overall band score")
    sentence_feedback: List[SentenceFeedback] = Field(default_factory=list)
    comment: str = Field(..., description="Comprehensive overall assessment summary")

    def model_post_init(self, __context) -> None:
        if self.overall is None:
            bands = [
                self.task_response.band,
                self.coherence_cohesion.band,
                self.lexical_resource.band,
                self.grammatical_range_accuracy.band,
            ]
            self.overall = compute_overall_band(bands)


class GradeEssayRequest(BaseModel):
    task_type: Literal["task_1", "task_2"] = Field(..., description="IELTS task type")
    task_prompt: str = Field(..., description="The IELTS exam question/prompt")
    essay_text: str = Field(..., description="Full candidate essay text")
    model_version: Optional[str] = Field(default=None, description="Specific checkpoint/adapter to run")


class GradeEssayResponse(BaseModel):
    task_type: str
    word_count: int
    scores: dict[str, float]
    feedback: dict
    model_version: str
    execution_time_ms: float
    # The model's own JSON before defaults fill gaps ({} when unparseable), so callers can reject bad output.
    raw_output: dict = Field(default_factory=dict)
    # Which system prompt produced this result; the base model and an adapter use different ones.
    prompt_sha256: str = ""
