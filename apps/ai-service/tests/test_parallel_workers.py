"""One scoring worker per grader: building them, and handing essays between them."""
import json

import pytest

import scorer as factory
from providers import GeminiScorer, OllamaScorer
from worker import ScoringWorker

OK_RESULT = {
    "status": "completed",
    "scores": {"overall": 6.5},
    "feedback": {"summary": "fine"},
    "raw_output": {},
    "processing_metadata": {},
}
JOB = {"submissionId": "sub-1", "taskPrompt": "p", "taskType": "task_2", "essayText": "essay"}


class ApiError(Exception):
    def __init__(self, code):
        super().__init__(f"{code} error")
        self.code = code


class FakeScorer:
    def __init__(self, outcomes, supports_vision=True):
        self.outcomes = list(outcomes)
        self.supports_vision = supports_vision
        self.calls = 0

    async def score_essay(self, task_prompt, task_type, essay_text, task_image_url=None):
        self.calls += 1
        outcome = self.outcomes.pop(0) if self.outcomes else OK_RESULT
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    def descriptor(self):
        return {"modelName": "fake", "modelVersion": "test"}


class FakeChannel:
    def __init__(self):
        self.published = []
        self.default_exchange = self

    async def publish(self, message, routing_key):
        self.published.append((json.loads(message.body.decode()), routing_key, message.headers))


def make_worker(outcomes, peers=3, supports_vision=True):
    w = ScoringWorker(rabbitmq_url="amqp://unused", scorer=FakeScorer(outcomes, supports_vision), peers=peers)

    async def no_sleep(seconds):
        pass

    w.sleep = no_sleep
    w.jitter = lambda: 1.0
    return w


def _force(monkeypatch, cls, available: bool):
    monkeypatch.setattr(cls, "available", property(lambda self: available))


def test_unusable_graders_are_skipped_never_stubbed(monkeypatch):
    _force(monkeypatch, GeminiScorer, True)
    _force(monkeypatch, OllamaScorer, False)
    monkeypatch.setattr(factory, "GEMINI_API_KEY", "test-key")

    built = factory.build_worker_scorers(["gemini", "ollama", "stub", "nonsense", "gemini"], cache_enabled=False)

    assert [name for name, _ in built] == ["gemini"]


async def test_a_quota_error_hands_the_essay_to_another_grader():
    worker = make_worker([ApiError(402)])
    channel = FakeChannel()

    pause = await worker.process_job(channel, JOB, handoffs=0)

    [(body, routing_key, headers)] = channel.published
    assert routing_key == "ai_scoring_queue"
    assert body == JOB
    assert headers == {"x-handoffs": 1}
    assert pause == factory.ROTATION_COOLDOWN_SECONDS


async def test_after_every_grader_had_a_turn_the_essay_fails_as_before():
    worker = make_worker([ApiError(402)])
    channel = FakeChannel()

    pause = await worker.process_job(channel, JOB, handoffs=3)

    [(body, routing_key, _)] = channel.published
    assert routing_key == "ai_scoring_results_queue"
    assert body["status"] == "failed"
    assert pause is None


async def test_our_own_bug_fails_here_instead_of_bouncing():
    worker = make_worker([TypeError("bad argument")])
    channel = FakeChannel()

    await worker.process_job(channel, JOB, handoffs=0)

    [(body, routing_key, _)] = channel.published
    assert routing_key == "ai_scoring_results_queue"
    assert body["status"] == "failed"


async def test_a_chart_goes_to_a_grader_that_can_read_it_without_resting():
    worker = make_worker([], supports_vision=False)
    channel = FakeChannel()

    pause = await worker.process_job(channel, {**JOB, "taskImageUrl": "https://x/chart.png"}, handoffs=0)

    [(_, routing_key, headers)] = channel.published
    assert routing_key == "ai_scoring_queue" and headers == {"x-handoffs": 1}
    assert pause == 0.0
    assert worker.scorer.calls == 0


async def test_a_broken_reply_goes_straight_to_another_grader():
    worker = make_worker([json.JSONDecodeError("Unterminated string", "{", 1)])
    channel = FakeChannel()

    pause = await worker.process_job(channel, JOB, handoffs=0)

    [(_, routing_key, headers)] = channel.published
    assert routing_key == "ai_scoring_queue" and headers == {"x-handoffs": 1}
    assert pause == 0.0
    assert worker.scorer.calls == 1


async def test_a_single_worker_never_hands_off():
    worker = make_worker([ApiError(402)], peers=0)
    channel = FakeChannel()

    await worker.process_job(channel, JOB, handoffs=0)

    [(body, routing_key, _)] = channel.published
    assert routing_key == "ai_scoring_results_queue" and body["status"] == "failed"
