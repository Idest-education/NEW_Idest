from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List
from fastapi import APIRouter, HTTPException

from evaluation.report import build_evaluation_report
from inference.grader import extract_json_from_text, grade_essay
from models.loader import model_manager
from schemas.evaluation import EvaluationReport, EvaluationRequest
from schemas.grading import GradeEssayRequest

router = APIRouter(prefix="/evaluate", tags=["evaluation"])


@router.post("", response_model=EvaluationReport)
def evaluate_checkpoint(request: EvaluationRequest):
    test_file = Path(request.test_split_path)
    if not test_file.exists():
        raise HTTPException(
            status_code=404,
            detail=f"Test split dataset file not found at {request.test_split_path}",
        )

    # Switch adapter if requested
    if request.adapter_path:
        model_manager.load(adapter_path=request.adapter_path)

    # Read test split samples
    test_samples: List[Dict[str, Any]] = []
    with open(test_file, "r", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                test_samples.append(json.loads(line))

    if not test_samples:
        raise HTTPException(status_code=400, detail="Test set is empty")

    predictions: List[Dict[str, Any]] = []
    ground_truths: List[Dict[str, Any]] = []

    for sample in test_samples:
        meta = sample.get("_meta", {})
        task_type = meta.get("task_type", "task_2")

        # Parse ground truth from assistant content in JSONL
        assistant_msg = next((m for m in sample["messages"] if m["role"] == "assistant"), None)
        user_msg = next((m for m in sample["messages"] if m["role"] == "user"), None)

        if not assistant_msg or not user_msg:
            continue

        gt_json = extract_json_from_text(assistant_msg["content"])
        ground_truths.append({
            "overall": gt_json.get("overall", 6.0),
            "task_response": gt_json.get("task_response", {}).get("band", 6.0),
            "coherence_cohesion": gt_json.get("coherence_cohesion", {}).get("band", 6.0),
            "lexical_resource": gt_json.get("lexical_resource", {}).get("band", 6.0),
            "grammatical_range_accuracy": gt_json.get("grammatical_range_accuracy", {}).get("band", 6.0),
            "task_type": task_type,
        })

        # Extract prompt and essay from user message
        user_text = user_msg["content"]
        prompt_line = ""
        for line in user_text.split("\n"):
            if line.startswith("Prompt:"):
                prompt_line = line.replace("Prompt:", "").strip()
                break

        essay_start = user_text.find("<<<STUDENT_ESSAY>>>")
        essay_end = user_text.find("<<<END_STUDENT_ESSAY>>>")
        if essay_start != -1 and essay_end != -1:
            essay_text = user_text[essay_start + len("<<<STUDENT_ESSAY>>>") : essay_end].strip()
        else:
            essay_text = user_text

        # Run inference
        grade_req = GradeEssayRequest(
            task_type=task_type,
            task_prompt=prompt_line or "IELTS Writing Prompt",
            essay_text=essay_text,
        )
        res = grade_essay(grade_req)
        predictions.append({
            "overall": res.scores.get("overall", 6.0),
            "task_response": res.scores.get("task_response", 6.0),
            "coherence_cohesion": res.scores.get("coherence_cohesion", 6.0),
            "lexical_resource": res.scores.get("lexical_resource", 6.0),
            "grammatical_range_accuracy": res.scores.get("grammatical_range_accuracy", 6.0),
            "task_type": task_type,
        })

    model_info = model_manager.get_info()
    display_name = request.adapter_path or model_info.get("model_name") or "default_model"

    report = build_evaluation_report(
        model_name=display_name,
        predictions=predictions,
        ground_truth=ground_truths,
    )

    return report
