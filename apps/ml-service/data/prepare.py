from __future__ import annotations

import hashlib
import json
import logging
from pathlib import Path
from typing import Any, Dict, List, Tuple
import numpy as np

from schemas.grading import CRITERIA, compute_overall_band

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are a certified senior IELTS Writing examiner. Grade the candidate's essay strictly according to the official IELTS band descriptors for the four assessment criteria:
1. Task Achievement (for Task 1) / Task Response (for Task 2)
2. Coherence and Cohesion
3. Lexical Resource
4. Grammatical Range and Accuracy

For each criterion, provide:
- band: A numerical score from 0.0 to 9.0 in steps of 0.5.
- evidence: 1-3 short verbatim quotes from the essay supporting the score.
- reasoning: A clear explanation matching the rubric band descriptor.
- comment: Constructive diagnostic advice for the candidate.

Also provide:
- overall: The official IELTS composite band score (rounded according to IELTS rules).
- sentence_feedback: An array of specific sentence rewrites or grammatical fixes.
- comment: An overall evaluation summary of strengths and areas for improvement.

Output must be a single valid JSON object following the required schema."""


def build_user_prompt(task_type: str, task_prompt: str, essay_text: str, word_count: int) -> str:
    paragraphs = len([p for p in essay_text.split("\n") if p.strip()])
    min_words = 150 if task_type == "task_1" else 250
    return (
        f"Task Type: {task_type}\n"
        f"Prompt: {task_prompt}\n"
        f"Word count: {word_count} (minimum {min_words})\n"
        f"Paragraphs: {paragraphs}\n"
        f"Student Essay:\n<<<STUDENT_ESSAY>>>\n{essay_text}\n<<<END_STUDENT_ESSAY>>>"
    )


def build_assistant_json(scores: Dict[str, Any], feedback: Dict[str, Any]) -> str:
    """Format standardized output JSON matching IELTSScoringResult."""
    # Ensure all criteria bands are on 0.5 step
    criteria_payload = {}
    for crit in CRITERIA:
        raw_band = float(scores.get(crit, 6.0))
        band = round(raw_band * 2) / 2
        
        # Check if criterion feedback exists
        crit_fb = feedback.get("criteria", {}).get(crit, {}) if isinstance(feedback.get("criteria"), dict) else {}
        evidence = crit_fb.get("evidence", []) if isinstance(crit_fb, dict) else []
        reasoning = crit_fb.get("reasoning", f"Demonstrates performance consistent with IELTS band {band}.") if isinstance(crit_fb, dict) else f"Band {band} performance."
        comment = crit_fb.get("comment", f"Work towards expanding precision to achieve the next band.") if isinstance(crit_fb, dict) else f"Work on {crit}."

        criteria_payload[crit] = {
            "band": band,
            "evidence": evidence if isinstance(evidence, list) else [],
            "reasoning": str(reasoning),
            "comment": str(comment),
        }

    bands = [criteria_payload[c]["band"] for c in CRITERIA]
    overall = scores.get("overall")
    if overall is not None:
        overall_band = round(float(overall) * 2) / 2
    else:
        overall_band = compute_overall_band(bands)

    summary_comment = feedback.get("summary") or feedback.get("comment") or "The essay presents a clear effort addressing the prompt with varied language."
    sentence_fb = feedback.get("sentence_feedback", [])
    if not isinstance(sentence_fb, list):
        sentence_fb = []

    clean_sentence_fb = []
    for item in sentence_fb:
        if isinstance(item, dict) and "original" in item and "suggestion" in item:
            clean_sentence_fb.append({
                "original": str(item.get("original", "")),
                "explanation": str(item.get("explanation", "Grammatical or lexical refinement")),
                "suggestion": str(item.get("suggestion", "")),
                "category": str(item.get("category", "grammatical_range_accuracy")),
            })

    output_dict = {
        "overall": overall_band,
        **criteria_payload,
        "sentence_feedback": clean_sentence_fb,
        "comment": str(summary_comment),
    }

    return json.dumps(output_dict, ensure_ascii=False)


def prepare_dataset_splits(
    raw_records: List[Dict[str, Any]],
    output_dir: Path,
    seed: int = 42,
    val_ratio: float = 0.2,
) -> Dict[str, Any]:
    """Processes, deduplicates, and splits dataset by prompt to prevent leakage.
    Teacher-reviewed/published essays form the gold test benchmark.
    Remaining essays are split 80% train / 20% validation.
    """
    output_dir.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(seed)

    # 1. Deduplication
    seen_hashes = set()
    deduped: List[Dict[str, Any]] = []
    for r in raw_records:
        text = r.get("essay_text", "").strip()
        if len(text.split()) < 30:  # Skip degenerate/test submissions (<30 words)
            continue
        text_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()
        if text_hash in seen_hashes:
            continue
        seen_hashes.add(text_hash)
        deduped.append(r)

    logger.info(f"Deduplicated {len(raw_records)} -> {len(deduped)} unique essays.")

    # 2. Separate Gold (teacher-reviewed or published) from Training pool
    gold_records: List[Dict[str, Any]] = []
    general_records: List[Dict[str, Any]] = []

    for r in deduped:
        has_teacher = r.get("teacher_final_scores") is not None or r.get("is_published")
        if has_teacher:
            # Use teacher scores as ground truth
            r["target_scores"] = r.get("teacher_final_scores") or r.get("ai_scores")
            r["target_feedback"] = r.get("teacher_final_feedback") or r.get("ai_feedback") or {}
            r["is_gold"] = True
            gold_records.append(r)
        else:
            r["target_scores"] = r.get("ai_scores")
            r["target_feedback"] = r.get("ai_feedback") or {}
            r["is_gold"] = False
            general_records.append(r)

    # 3. Prompt-grouped train/val split for general records
    prompt_groups: Dict[str, List[Dict[str, Any]]] = {}
    for r in general_records:
        p_hash = hashlib.sha256(r.get("task_prompt", "").strip().encode("utf-8")).hexdigest()
        prompt_groups.setdefault(p_hash, []).append(r)

    unique_prompts = list(prompt_groups.keys())
    rng.shuffle(unique_prompts)

    num_val_prompts = max(1, int(len(unique_prompts) * val_ratio))
    val_prompts = set(unique_prompts[:num_val_prompts])
    train_prompts = set(unique_prompts[num_val_prompts:])

    train_records: List[Dict[str, Any]] = []
    val_records: List[Dict[str, Any]] = []

    for p_hash, group in prompt_groups.items():
        if p_hash in val_prompts:
            val_records.extend(group)
        else:
            train_records.extend(group)

    logger.info(
        f"Split complete: Train={len(train_records)} essays ({len(train_prompts)} prompts), "
        f"Valid={len(val_records)} essays ({len(val_prompts)} prompts), "
        f"Test (Gold)={len(gold_records)} essays."
    )

    def write_jsonl(records: List[Dict[str, Any]], filepath: Path) -> None:
        with open(filepath, "w", encoding="utf-8") as f:
            for r in records:
                user_content = build_user_prompt(
                    task_type=r.get("task_type", "task_2"),
                    task_prompt=r.get("task_prompt", ""),
                    essay_text=r.get("essay_text", ""),
                    word_count=r.get("word_count", len(r.get("essay_text", "").split())),
                )
                assistant_content = build_assistant_json(
                    scores=r["target_scores"],
                    feedback=r["target_feedback"],
                )
                sample = {
                    "messages": [
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": user_content},
                        {"role": "assistant", "content": assistant_content},
                    ],
                    "_meta": {
                        "submission_id": str(r.get("submission_id")),
                        "task_type": r.get("task_type"),
                        "is_gold": r.get("is_gold", False),
                        "overall": r["target_scores"].get("overall"),
                    }
                }
                f.write(json.dumps(sample, ensure_ascii=False) + "\n")

    train_path = output_dir / "train.jsonl"
    val_path = output_dir / "valid.jsonl"
    test_path = output_dir / "test.jsonl"

    write_jsonl(train_records, train_path)
    write_jsonl(val_records, val_path)
    write_jsonl(gold_records, test_path)

    stats = {
        "total_extracted": len(raw_records),
        "total_deduped": len(deduped),
        "train_count": len(train_records),
        "valid_count": len(val_records),
        "test_count": len(gold_records),
        "train_prompts": len(train_prompts),
        "valid_prompts": len(val_prompts),
        "train_path": str(train_path),
        "valid_path": str(val_path),
        "test_path": str(test_path),
    }

    with open(output_dir / "dataset_metadata.json", "w", encoding="utf-8") as f:
        json.dump(stats, f, indent=2)

    return stats
