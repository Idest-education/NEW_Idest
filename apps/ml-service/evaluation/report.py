from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Dict, List, Any

from schemas.evaluation import EvaluationReport, MetricGroup
from schemas.grading import CRITERIA
from evaluation.metrics import calculate_metric_group


def build_evaluation_report(
    model_name: str,
    predictions: List[Dict[str, Any]],
    ground_truth: List[Dict[str, Any]],
) -> EvaluationReport:
    """Builds an EvaluationReport from matched list of prediction dicts and ground truth dicts."""
    sample_count = len(ground_truth)
    now = datetime.now(timezone.utc)

    # Extract score series
    true_overall = [gt["overall"] for gt in ground_truth]
    pred_overall = [pr["overall"] for pr in predictions]

    overall_metrics = calculate_metric_group(true_overall, pred_overall)

    criteria_metrics: Dict[str, MetricGroup] = {}
    for crit in CRITERIA:
        t_crit = [gt.get(crit, gt.get("task_response", 6.0)) for gt in ground_truth]
        p_crit = [pr.get(crit, pr.get("task_response", 6.0)) for pr in predictions]
        criteria_metrics[crit] = calculate_metric_group(t_crit, p_crit)

    # Task breakdown
    t1_true, t1_pred = [], []
    t2_true, t2_pred = [], []
    for gt, pr in zip(ground_truth, predictions):
        ttype = gt.get("task_type", "task_2")
        if ttype == "task_1":
            t1_true.append(gt["overall"])
            t1_pred.append(pr["overall"])
        else:
            t2_true.append(gt["overall"])
            t2_pred.append(pr["overall"])

    task_1_metrics = calculate_metric_group(t1_true, t1_pred) if t1_true else None
    task_2_metrics = calculate_metric_group(t2_true, t2_pred) if t2_true else None

    # Format Markdown summary table
    md_lines = [
        f"# Evaluation Report: {model_name}",
        f"**Evaluated At:** {now.isoformat()}  ",
        f"**Sample Count (Gold Teacher Labels):** {sample_count}\n",
        "## Overall & Per-Criterion Metrics\n",
        "| Metric Dimension | QWK | MAE | Exact Match (%) | Adjacent (±0.5 Band) (%) | Samples |",
        "|---|---|---|---|---|---|",
        f"| **Overall Band** | **{overall_metrics.qwk}** | **{overall_metrics.mae}** | **{overall_metrics.exact_agreement}%** | **{overall_metrics.adjacent_agreement}%** | {overall_metrics.sample_count} |",
    ]

    for crit in CRITERIA:
        m = criteria_metrics[crit]
        label = crit.replace("_", " ").title()
        md_lines.append(f"| {label} | {m.qwk} | {m.mae} | {m.exact_agreement}% | {m.adjacent_agreement}% | {m.sample_count} |")

    if task_1_metrics or task_2_metrics:
        md_lines.append("\n## Task Breakdown\n")
        md_lines.append("| Task Type | QWK | MAE | Exact Match (%) | Adjacent (±0.5 Band) (%) | Samples |")
        md_lines.append("|---|---|---|---|---|---|")
        if task_1_metrics:
            md_lines.append(f"| Task 1 | {task_1_metrics.qwk} | {task_1_metrics.mae} | {task_1_metrics.exact_agreement}% | {task_1_metrics.adjacent_agreement}% | {task_1_metrics.sample_count} |")
        if task_2_metrics:
            md_lines.append(f"| Task 2 | {task_2_metrics.qwk} | {task_2_metrics.mae} | {task_2_metrics.exact_agreement}% | {task_2_metrics.adjacent_agreement}% | {task_2_metrics.sample_count} |")

    report_md = "\n".join(md_lines)

    return EvaluationReport(
        model_name=model_name,
        evaluated_at=now,
        test_set_size=sample_count,
        overall_metrics=overall_metrics,
        criteria_metrics=criteria_metrics,
        task_1_metrics=task_1_metrics,
        task_2_metrics=task_2_metrics,
        summary_markdown=report_md,
    )
