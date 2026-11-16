from __future__ import annotations

from fastapi import APIRouter
from inference.grader import grade_essay
from schemas.grading import GradeEssayRequest, GradeEssayResponse

router = APIRouter(tags=["inference"])


@router.post("/grade", response_model=GradeEssayResponse)
def grade_ielts_essay(request: GradeEssayRequest):
    """Evaluates an IELTS essay and returns criterion band scores and qualitative diagnostic feedback."""
    return grade_essay(request)
