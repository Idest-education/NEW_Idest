"""The fine-tuned Qwen2.5-3B (QLoRA, MLX) served by apps/ml-service.

The model was trained on our own graded essays to answer in the same
IELTSScoringResult JSON the other providers return, so its reply goes through
the same to_result validation. ml-service fills missing bands with 6.0 for its
own evaluation runs; this provider validates the model's raw JSON instead, so a
malformed reply fails and stays retryable rather than being stored as a score.
"""

import logging
import time
from pathlib import PurePath

import httpx

from config import MAX_RETRIES, ML_SERVICE_TIMEOUT_SECONDS, ML_SERVICE_URL, SCORER_REVISION
from grader import GRADER
from providers.base import NO_TOKEN_COUNTS, completed_result, ensure_vision_capable
from schemas import to_result

logger = logging.getLogger(__name__)

PROVIDER = "ml-service"


def model_label(model_version: str) -> str:
    """The adapter's checkpoint name (or the base model's), the same on every machine."""
    return PurePath(model_version).name


class MLServiceScorer:
    supports_vision = False

    def __init__(self, base_url: str = ML_SERVICE_URL, timeout: float = ML_SERVICE_TIMEOUT_SECONDS):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.model_name = "unknown"
        self.prompt_sha256 = ""

    @property
    def available(self) -> bool:
        """Whether ml-service answers; also learns which checkpoint it serves."""
        try:
            response = httpx.get(f"{self.base_url}/models", timeout=5.0)
            response.raise_for_status()
            active = response.json()["active_model"]
        except Exception as e:
            logger.warning(f"ml-service not reachable at {self.base_url}: {e}")
            return False
        self.model_name = model_label(active.get("adapter_path") or active["model_name"])
        self.prompt_sha256 = active.get("prompt_sha256", "")
        return True

    async def score_essay(
        self, task_prompt: str, task_type: str, essay_text: str, task_image_url: str | None = None
    ) -> dict:
        ensure_vision_capable(PROVIDER, self.supports_vision, task_image_url)
        if GRADER.get():
            # Non-retryable, like a missing vision model: the weights only know IELTS.
            raise ValueError(f"{PROVIDER} is trained on IELTS only; cannot apply a custom grader")

        started = time.perf_counter()
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            response = await client.post(
                f"{self.base_url}/grade",
                json={"task_type": task_type, "task_prompt": task_prompt, "essay_text": essay_text},
            )
            response.raise_for_status()
            payload = response.json()
        elapsed_ms = int((time.perf_counter() - started) * 1000)

        raw_output = payload["raw_output"]
        scores, feedback = to_result(raw_output, essay_text)
        # The checkpoint that actually ran, not the one seen at boot: /models/activate can swap it.
        self.model_name = model_label(payload["model_version"])
        self.prompt_sha256 = payload.get("prompt_sha256", "")
        return completed_result(
            scores=scores,
            feedback=feedback,
            raw_output=raw_output,
            model_name=self.model_name,
            provider=PROVIDER,
            elapsed_ms=elapsed_ms,
            token_counts=NO_TOKEN_COUNTS,
            descriptor=self.descriptor(),
        )

    def descriptor(self) -> dict:
        return {
            "modelName": self.model_name,
            "modelVersion": SCORER_REVISION,
            "provider": PROVIDER,
            "taskType": "both",
            "configuration": {
                # ml-service's own prompt (training prompt with an adapter, detailed one
                # without), so prompt.py's hashes do not apply.
                "system_prompt_sha256": self.prompt_sha256,
                "max_retries": MAX_RETRIES,
                "temperature": 0.1,
            },
        }
