from __future__ import annotations

from typing import Dict, List, Tuple, Any
import numpy as np
from sklearn.metrics import cohen_kappa_score, mean_absolute_error
from schemas.evaluation import MetricGroup

# IELTS 0.5 band discrete class labels (0 to 18, representing 0.0 to 9.0 in steps of 0.5)
DISCRETE_CLASS_LABELS = list(range(19))


def snap_to_half_band(values: np.ndarray | List[float]) -> np.ndarray:
    """Snaps continuous predictions to the nearest 0.5 band bounded [0, 9]."""
    arr = np.array(values, dtype=float)
    snapped = np.round(arr * 2) / 2
    return np.clip(snapped, 0.0, 9.0)


def calculate_metric_group(y_true: List[float], y_pred: List[float]) -> MetricGroup:
    """Computes QWK, MAE, Exact Agreement (%), and Adjacent Agreement (%) (within 0.5 band)."""
    if len(y_true) == 0:
        return MetricGroup(qwk=0.0, mae=0.0, exact_agreement=0.0, adjacent_agreement=0.0, sample_count=0)

    true_arr = snap_to_half_band(y_true)
    pred_arr = snap_to_half_band(y_pred)

    mae = float(mean_absolute_error(true_arr, pred_arr))

    # Exact agreement
    exact = float(np.mean(true_arr == pred_arr) * 100.0)

    # Adjacent agreement (+/- 0.5 band)
    adjacent = float(np.mean(np.abs(true_arr - pred_arr) <= 0.5) * 100.0)

    # Convert half-band floats to integer categories (e.g. 6.5 -> 13) for Cohen's Kappa
    true_classes = np.round(true_arr * 2).astype(int)
    pred_classes = np.round(pred_arr * 2).astype(int)

    try:
        qwk = float(cohen_kappa_score(
            true_classes,
            pred_classes,
            weights="quadratic",
            labels=DISCRETE_CLASS_LABELS,
        ))
        if np.isnan(qwk):
            qwk = 0.0
    except Exception:
        qwk = 0.0

    return MetricGroup(
        qwk=round(qwk, 4),
        mae=round(mae, 4),
        exact_agreement=round(exact, 2),
        adjacent_agreement=round(adjacent, 2),
        sample_count=len(true_arr),
    )
