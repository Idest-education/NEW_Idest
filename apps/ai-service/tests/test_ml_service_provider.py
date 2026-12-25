"""Exercises the ml-service request and response shape without a running model."""

import httpx
import pytest
import scorer as factory
from grader import GRADER
from providers.ml_service import MLServiceScorer
from providers.stub import StubScorer

RAW = {
    "task_response": {"evidence": [], "reasoning": "Fits 6.0.", "band": 6.0, "comment": "Keep going."},
    "coherence_cohesion": {"evidence": [], "reasoning": "Fits 6.5.", "band": 6.5, "comment": "Keep going."},
    "lexical_resource": {"evidence": [], "reasoning": "Fits 6.0.", "band": 6.0, "comment": "Keep going."},
    "grammatical_range_accuracy": {"evidence": [], "reasoning": "Fits 5.5.", "band": 5.5, "comment": "Keep going."},
    "sentence_feedback": [],
    "comment": "Addresses the task.",
}


def mock_grade(monkeypatch, raw_output):
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["body"] = request.read()
        return httpx.Response(
            200,
            json={
                # ml-service's own scores are padded with defaults; only raw_output counts.
                "scores": {"overall": 6.0},
                "raw_output": raw_output,
                "model_version": "/Users/x/ml-service/models_store/checkpoints/qwen2.5-3b-stage1",
                "prompt_sha256": "abc123",
            },
        )

    original = httpx.AsyncClient

    def patched(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(handler)
        return original(*args, **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", patched)
    return seen


async def test_a_score_comes_back_in_the_shared_shape_named_by_its_checkpoint(monkeypatch):
    seen = mock_grade(monkeypatch, RAW)

    result = await MLServiceScorer().score_essay("Some task", "task_2", "essay body")

    assert b'"task_type":"task_2"' in seen["body"]
    assert result["scores"]["overall"] == 6.0
    assert result["processing_metadata"]["provider"] == "ml-service"
    assert result["model_descriptor"]["modelName"] == "qwen2.5-3b-stage1"
    assert result["model_descriptor"]["configuration"]["system_prompt_sha256"] == "abc123"


async def test_unparseable_model_output_fails_instead_of_storing_default_bands(monkeypatch):
    mock_grade(monkeypatch, {})

    with pytest.raises(Exception):
        await MLServiceScorer().score_essay("Some task", "task_2", "essay body")


async def test_a_custom_grader_is_refused(monkeypatch):
    mock_grade(monkeypatch, RAW)
    token = GRADER.set({"versionId": "v1", "name": "A2", "scaleMax": 10, "systemPrompt": "x", "criteria": []})
    try:
        with pytest.raises(ValueError):
            await MLServiceScorer().score_essay("Some task", "task_2", "essay body")
    finally:
        GRADER.reset(token)


def test_ml_is_selected_by_name_and_falls_back_to_stub_when_down(monkeypatch):
    monkeypatch.setattr(MLServiceScorer, "available", property(lambda self: True))
    assert isinstance(factory.build_provider("ml")[0], MLServiceScorer)

    monkeypatch.setattr(MLServiceScorer, "available", property(lambda self: False))
    assert isinstance(factory.build_provider("ml")[0], StubScorer)
