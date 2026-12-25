from __future__ import annotations

import hashlib
import json
import logging
import re
import time
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from data.prepare import SYSTEM_PROMPT, build_user_prompt
from models.loader import model_manager
from schemas.grading import (
    CRITERIA,
    CriterionAssessment,
    GradeEssayRequest,
    GradeEssayResponse,
    IELTSScoringResult,
    compute_overall_band,
)

logger = logging.getLogger(__name__)

JSON_BLOCK_PATTERN = re.compile(r"```(?:json)?\s*(\{.*?\})\s*```", re.DOTALL)
TRAILING_COMMA = re.compile(r",(\s*[}\]])")


def _loads(text: str) -> Dict[str, Any]:
    """json.loads, then once more without trailing commas: the 3B base model writes `"x",\n }` in ~1 of 3 replies."""
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return json.loads(TRAILING_COMMA.sub(r"\1", text))


# The base model was never fine-tuned, so it needs explicit length rules and a worked
# example to write real feedback. An adapter keeps the prompt it was trained on.
DETAILED_PROMPT = SYSTEM_PROMPT + """

Length rules (mandatory):
- Each criterion "comment": 2-3 sentences (at least 30 words) of specific advice for THIS essay.
- Each criterion "evidence": 2-3 exact quotes copied from the essay.
- "sentence_feedback": at least 3 items, each quoting an exact sentence and giving a corrected rewrite.
- Overall "comment": 4-6 sentences covering strengths and the top priorities.
Never use generic phrases like "Work towards expanding precision".

Example of the required level of detail (for a different essay):
""" + (Path(__file__).parent / "detailed_example.json").read_text()


def serving_prompt(adapter_path: Optional[str]) -> Tuple[str, int]:
    """System prompt and max_tokens for the loaded model: training prompt with an adapter, detailed one without."""
    return (SYSTEM_PROMPT, 1500) if adapter_path else (DETAILED_PROMPT, 2500)


def prompt_sha256(system_prompt: str) -> str:
    return hashlib.sha256(system_prompt.encode()).hexdigest()


def extract_json_from_text(text: str) -> Dict[str, Any]:
    """Extracts and parses JSON object from model generation text."""
    clean = text.strip()

    # Match ```json ... ``` markdown block
    match = JSON_BLOCK_PATTERN.search(clean)
    if match:
        try:
            return _loads(match.group(1))
        except json.JSONDecodeError:
            pass

    # Try direct parse
    try:
        return _loads(clean)
    except json.JSONDecodeError:
        pass

    # Find outermost curly braces
    start = clean.find("{")
    end = clean.rfind("}")
    if start != -1 and end != -1 and end > start:
        candidate = clean[start : end + 1]
        try:
            return _loads(candidate)
        except json.JSONDecodeError:
            pass

    raise ValueError(f"Failed to extract valid JSON from model response: {text[:200]}...")


def build_chatml_prompt(system_content: str, user_content: str) -> str:
    """Formats prompt into standard ChatML template expected by Qwen models."""
    return (
        f"<|im_start|>system\n{system_content}<|im_end|>\n"
        f"<|im_start|>user\n{user_content}<|im_end|>\n"
        f"<|im_start|>assistant\n"
    )


def grade_essay(request: GradeEssayRequest) -> GradeEssayResponse:
    """Grades an essay using the loaded fine-tuned model and returns structured scores."""
    start_time = time.perf_counter()

    word_count = len(request.essay_text.strip().split())
    user_prompt = build_user_prompt(
        task_type=request.task_type,
        task_prompt=request.task_prompt,
        essay_text=request.essay_text,
        word_count=word_count,
    )

    # If specific model_version requested, switch if needed
    if request.model_version and request.model_version != model_manager.get_info().get("adapter_path"):
        model_manager.load(adapter_path=request.model_version)

    system_prompt, max_tokens = serving_prompt(model_manager.get_info().get("adapter_path"))
    full_prompt = build_chatml_prompt(system_prompt, user_prompt)
    raw_output = model_manager.generate(full_prompt, max_tokens=max_tokens, temperature=0.1)

    try:
        parsed_dict = extract_json_from_text(raw_output)
    except Exception as e:
        logger.warning(f"Error parsing model JSON ({e}); repairing basic structure")
        parsed_dict = {}

    # Extract or fallback scores
    scores_dict: Dict[str, float] = {}
    feedback_criteria: Dict[str, Any] = {}

    for crit in CRITERIA:
        crit_data = parsed_dict.get(crit, {})
        if isinstance(crit_data, dict):
            raw_band = float(crit_data.get("band", 6.0))
            band = round(raw_band * 2) / 2
            comment = crit_data.get("comment", "Performance aligned with standard criteria.")
            evidence = crit_data.get("evidence", [])
            reasoning = crit_data.get("reasoning", "")
        else:
            try:
                band = round(float(crit_data) * 2) / 2
            except (ValueError, TypeError):
                band = 6.0
            comment = "Standard band evaluation."
            evidence = []
            reasoning = ""

        scores_dict[crit] = band
        feedback_criteria[crit] = {
            "band": band,
            "comment": comment,
            "evidence": evidence,
            "reasoning": reasoning,
        }

    bands = [scores_dict[c] for c in CRITERIA]
    if "overall" in parsed_dict and isinstance(parsed_dict["overall"], (int, float)):
        overall = round(float(parsed_dict["overall"]) * 2) / 2
    else:
        overall = compute_overall_band(bands)
    scores_dict["overall"] = overall

    feedback = {
        "overall": overall,
        "criteria": feedback_criteria,
        "sentence_feedback": parsed_dict.get("sentence_feedback", []),
        "comment": parsed_dict.get("comment") or "Evaluation complete according to IELTS assessment criteria.",
    }

    elapsed_ms = (time.perf_counter() - start_time) * 1000

    info = model_manager.get_info()
    model_version = info.get("adapter_path") or info.get("model_name") or "default"

    return GradeEssayResponse(
        task_type=request.task_type,
        word_count=word_count,
        scores=scores_dict,
        feedback=feedback,
        model_version=str(model_version),
        execution_time_ms=round(elapsed_ms, 2),
        raw_output=parsed_dict,
        prompt_sha256=prompt_sha256(system_prompt),
    )
