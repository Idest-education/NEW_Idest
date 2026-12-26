import pytest

from chat import build_chat_prompt
from skills import SkillsWorker, invented_quotes


class FakeLLM:
    name = "fake"
    model = "m1"

    def __init__(self, *replies):
        self.replies = list(replies)

    async def complete_json(self, system, user, schema):
        return self.replies.pop(0)


def worker(*replies):
    w = SkillsWorker(llm=FakeLLM(*replies))

    async def no_sleep(_):
        pass

    w.sleep = no_sleep
    return w


@pytest.mark.asyncio
async def test_analysis_carries_its_model_identity():
    reply = {"ratings": [{"part": "on_topic", "score": 4}], "errors": []}
    out = await worker(reply).run({"kind": "analyse", "parts": [{"key": "on_topic", "question": "q"}]})
    assert out["status"] == "completed"
    assert out["ratings"][0]["score"] == 4
    assert out["modelDescriptor"]["modelName"] == "skills/m1"


@pytest.mark.asyncio
async def test_one_broken_entry_does_not_lose_the_reply():
    reply = {"ratings": [{"part": "on_topic", "score": 4}, {"part": "x"}], "errors": [{"skill": "tense"}, None]}
    out = await worker(reply).run({"kind": "analyse"})
    assert [r["part"] for r in out["ratings"]] == ["on_topic"]
    assert out["errors"] == []


@pytest.mark.asyncio
async def test_a_description_with_an_invented_quote_is_retried():
    bad = {"en": 'You write "never said".', "vi": "x"}
    good = {"en": 'You write "He go".', "vi": "x"}
    out = await worker(bad, good).run({"kind": "describe", "quotes": ["He go to school"]})
    assert out["description"]["en"] == good["en"]


@pytest.mark.asyncio
async def test_an_untranslated_description_is_retried():
    bad = {"en": "Good.", "vi": "Good."}
    good = {"en": "Good.", "vi": "Tốt."}
    out = await worker(bad, good).run({"kind": "describe", "quotes": []})
    assert out["description"]["vi"] == good["vi"]


def test_invented_quotes():
    assert invented_quotes("as in “he go”.", ["He go to school"]) == []
    assert invented_quotes('as in "made up"', ["He go"]) == ["made up"]


def test_chat_prompt_mentions_focus_only_when_given():
    assert "often makes" not in build_chat_prompt({})
    assert "articles" in build_chat_prompt({"focus": ["articles"]})
