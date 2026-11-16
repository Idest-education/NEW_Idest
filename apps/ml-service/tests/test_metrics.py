from evaluation.metrics import calculate_metric_group, snap_to_half_band


def test_snap_to_half_band():
    preds = [6.24, 6.26, 6.74, 6.76, 9.4, -0.2]
    snapped = snap_to_half_band(preds)
    assert list(snapped) == [6.0, 6.5, 6.5, 7.0, 9.0, 0.0]


def test_calculate_metric_group():
    y_true = [6.0, 6.5, 7.0, 7.5]
    y_pred = [6.0, 6.5, 7.0, 7.5]

    res = calculate_metric_group(y_true, y_pred)
    assert res.mae == 0.0
    assert res.exact_agreement == 100.0
    assert res.adjacent_agreement == 100.0
    assert res.qwk == 1.0


def test_calculate_metric_group_adjacent():
    y_true = [6.0, 6.5, 7.0, 7.5]
    y_pred = [6.5, 6.0, 7.5, 7.0]

    res = calculate_metric_group(y_true, y_pred)
    assert res.mae == 0.5
    assert res.exact_agreement == 0.0
    assert res.adjacent_agreement == 100.0
