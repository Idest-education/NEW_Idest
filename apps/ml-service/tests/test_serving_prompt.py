from data.prepare import SYSTEM_PROMPT
from inference.grader import DETAILED_PROMPT, serving_prompt


def test_an_adapter_keeps_the_prompt_it_was_trained_on():
    assert serving_prompt("models_store/checkpoints/qwen2.5-3b-stage1") == (SYSTEM_PROMPT, 1500)


def test_the_base_model_gets_the_detailed_prompt_with_room_for_it():
    prompt, max_tokens = serving_prompt(None)
    assert prompt == DETAILED_PROMPT and max_tokens == 2500
    assert '"sentence_feedback"' in prompt  # the worked example is embedded


def test_a_trailing_comma_from_the_base_model_is_repaired():
    from inference.grader import extract_json_from_text

    reply = '```json\n{"comment": "a, b",\n "items": [1, 2,],\n}\n```'
    assert extract_json_from_text(reply) == {"comment": "a, b", "items": [1, 2]}
