import pytest
from schemas.grading import compute_overall_band, CriterionAssessment, IELTSScoringResult


def test_compute_overall_band():
    # Mean = 6.25 -> rounds up to 6.5
    assert compute_overall_band([6.0, 6.0, 6.5, 6.5]) == 6.5

    # Mean = 6.125 -> rounds down to 6.0
    assert compute_overall_band([6.0, 6.0, 6.0, 6.5]) == 6.0

    # Mean = 6.75 -> rounds up to 7.0
    assert compute_overall_band([6.5, 7.0, 6.5, 7.0]) == 7.0

    # Mean = 7.5 -> exactly 7.5
    assert compute_overall_band([7.5, 7.5, 7.5, 7.5]) == 7.5


def test_criterion_assessment_validation():
    # Valid 0.5 band
    crit = CriterionAssessment(
        band=6.5,
        evidence=["quote"],
        reasoning="good reasoning",
        comment="work on vocabulary",
    )
    assert crit.band == 6.5

    # Invalid non-half band
    with pytest.raises(ValueError):
        CriterionAssessment(
            band=6.3,
            evidence=[],
            reasoning="reasoning",
            comment="comment",
        )
