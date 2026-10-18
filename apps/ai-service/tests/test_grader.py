"""Custom graders: the scoring prompt, the scale, grader identity, and writing one from plain words."""

import asyncio
import copy
import json

import pytest

from grader import GRADER
from grader_builder import GraderWorker, check_compiled
from prompt import IELTS_SYSTEM_PROMPT, prompts_for
from providers.base import base_configuration
from providers.revising import RevisingScorer
from providers.stub import STUB_REPLY
from schemas import CRITERIA, to_result
from worker import ScoringWorker

CRITERIA_OUT = [{"key": k, "name": f"Name {k}", "description": f"Checks {k}."} for k in CRITERIA]
GRADER_A2 = {
    "versionId": "v-1",
    "name": "Grade 6",
    "scaleMax": 10,
    "systemPrompt": "You grade short paragraphs by learners aged 11-12 at A2. Be kind.",
    "criteria": CRITERIA_OUT,
}


@pytest.fixture
def custom():
    token = GRADER.set(GRADER_A2)
    yield GRADER_A2
    GRADER.reset(token)


def test_a_custom_grader_replaces_the_ielts_prompt(custom):
    system, user = prompts_for("Write about your weekend.", "task_2", "I go park.")
    assert system != IELTS_SYSTEM_PROMPT
    assert "learners aged 11-12" in system and "Name task_response" in system and "0-10" in system
    assert "minimum" not in user and "I go park." in user


def test_ielts_stays_the_default():
    assert prompts_for("Discuss.", "task_2", "Essay.")[0] == IELTS_SYSTEM_PROMPT


def test_the_scale_tops_at_9_for_ielts_and_10_for_a_0_10_grader(custom):
    reply = copy.deepcopy(STUB_REPLY)
    for key in CRITERIA:
        reply[key]["band"] = 10
    scores, _ = to_result(reply, "essay")
    assert scores["overall"] == 10

    GRADER.set(None)
    with pytest.raises(json.JSONDecodeError):
        to_result(reply, "essay")


def test_each_grader_version_is_a_different_grader_for_the_cache_and_model_versions(custom):
    with_grader = base_configuration()
    GRADER.set({**GRADER_A2, "versionId": "v-2"})
    assert base_configuration()["grader_version_id"] == "v-2"
    GRADER.set(None)
    assert "grader_version_id" not in base_configuration()
    assert with_grader["grader_version_id"] == "v-1"


async def test_custom_graders_skip_the_ielts_boundary_check(custom):
    class Inner:
        calls = 0

        async def score_essay(self, *args, **kwargs):
            Inner.calls += 1
            return {"scores": {"overall": 9.5}, "processing_metadata": {}}

    await RevisingScorer(Inner()).score_essay("p", "task_2", "e")
    assert Inner.calls == 1


async def test_the_worker_files_each_grader_version_under_its_own_model_version():
    class Scorer:
        async def score_essay(self, *args):
            return {"status": "completed", "scores": {}, "feedback": {}}

        def descriptor(self):
            return {"modelName": "m", "modelVersion": "r1", "configuration": base_configuration()}

    class Channel:
        published = []
        default_exchange = None

        async def publish(self, message, routing_key):
            Channel.published.append(json.loads(message.body.decode()))

    channel = Channel()
    channel.default_exchange = channel
    worker = ScoringWorker(rabbitmq_url="amqp://unused", scorer=Scorer())
    await worker.process_job(channel, {"submissionId": "s", "grader": GRADER_A2})
    await worker.process_job(channel, {"submissionId": "s2"})

    custom, ielts = (m["modelDescriptor"] for m in Channel.published)
    assert custom["modelVersion"] == "r1+grader.v-1"
    assert custom["configuration"]["grader_version_id"] == "v-1"
    assert ielts["modelVersion"] == "r1" and "grader_version_id" not in ielts["configuration"]
    assert GRADER.get() is None


# --- writing a grader ---------------------------------------------------------------------------------

READY = {"status": "ready", "system_prompt": "You grade A2 writing.", "criteria": CRITERIA_OUT}


def test_first_round_may_ask_up_to_four_questions():
    assert check_compiled({"status": "questions", "questions": ["What is 'right'?"]}, final=False) == {
        "status": "questions",
        "questions": ["What is 'right'?"],
    }
    with pytest.raises(ValueError):
        check_compiled({"status": "questions", "questions": ["q"] * 5}, final=False)


def test_the_answered_round_may_not_ask_again():
    with pytest.raises(ValueError):
        check_compiled({"status": "questions", "questions": ["more?"]}, final=True)


def test_a_ready_grader_needs_all_four_criteria_in_slot_order():
    out = check_compiled({**READY, "criteria": list(reversed(CRITERIA_OUT))}, final=True)
    assert [c["key"] for c in out["grader"]["criteria"]] == list(CRITERIA)
    with pytest.raises(ValueError):
        check_compiled({**READY, "criteria": CRITERIA_OUT[:3]}, final=False)


class FakeLLM:
    def __init__(self, replies):
        self.replies = list(replies)
        self.systems = []

    async def complete_json(self, system, user, schema):
        self.systems.append(system)
        return self.replies.pop(0)


async def test_a_reply_that_breaks_the_rules_is_retried():
    llm = FakeLLM([{"status": "questions", "questions": ["again?"]}, READY])
    worker = GraderWorker(rabbitmq_url="amqp://unused", llm=llm)
    worker.sleep = lambda _s: asyncio.sleep(0)

    out = await worker.compile({"draftId": "d", "brief": "Be kind.", "scaleMax": 10, "final": True})
    assert out["status"] == "ready"
    assert "may not ask more" in llm.systems[0] and "0-10" in llm.systems[0]
