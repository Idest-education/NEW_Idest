import asyncio
import json
import logging
import random
import aio_pika
from config import (
    MAX_RETRIES,
    RABBITMQ_URL,
    RETRY_BASE_SECONDS,
    RETRY_MAX_SECONDS,
    ROTATION_COOLDOWN_SECONDS,
)
from grader import GRADER
from providers.rotating import PIN_KEY, _is_our_bug
from retry import BAD_REPLY, next_delay, retry_after_seconds
from scorer import build_scorer
from schemas import ScoringJobPayload

logger = logging.getLogger(__name__)

class HandOff(Exception):
    """This worker's grader cannot take the essay now; another worker should."""

    def __init__(self, reason, pause: float):
        super().__init__(str(reason))
        self.pause = pause


class ScoringWorker:
    def __init__(self, rabbitmq_url: str = RABBITMQ_URL, scorer=None, peers: int = 0):
        self.rabbitmq_url = rabbitmq_url
        # One provider per process, chosen at startup. Injectable for tests.
        self.scorer = scorer if scorer is not None else build_scorer()
        # With peers > 0 this is one of several one-grader workers on the queue:
        # an essay its grader cannot score goes back for another grader, up to
        # `peers` times, instead of failing here.
        self.peers = peers
        self.queue_name = "ai_scoring_queue"
        self.result_queue_name = "ai_scoring_results_queue"
        # Injected so tests do not spend the backoff in real time.
        self.sleep = asyncio.sleep
        self.jitter = random.random

    async def start(self):
        try:
            connection = await aio_pika.connect_robust(self.rabbitmq_url)
            channel = await connection.channel()
            await channel.set_qos(prefetch_count=1)

            queue = await channel.declare_queue(self.queue_name, durable=True)
            result_queue = await channel.declare_queue(self.result_queue_name, durable=True)

            logger.info(f"AI Worker listening on queue {self.queue_name}...")

            async with queue.iterator() as queue_iter:
                async for message in queue_iter:
                    async with message.process():
                        payload_data = json.loads(message.body.decode())
                        handoffs = int((message.headers or {}).get("x-handoffs", 0))
                        pause = await self.process_job(channel, payload_data, handoffs)
                    if pause:
                        # Acked first, so the essay is not held while this grader rests.
                        logger.info(f"Scoring worker resting {pause:.0f}s before its next essay")
                        await self.sleep(pause)
        except Exception as e:
            logger.warning(f"RabbitMQ consumer connection error: {e}. Retrying in 5 seconds...")
            await asyncio.sleep(5)

    async def score_with_retries(
        self,
        submission_id,
        task_prompt: str,
        task_type: str,
        essay_text: str,
        task_image_url: str | None = None,
        may_hand_off: bool = False,
    ) -> dict:
        """Scores one essay, retrying only the failures another call can fix.

        A retry that would not help, or that the provider wants delayed longer
        than we hold a message, is not made at all — the submission fails and
        stays retryable. Rate limiting is not done here: the scorer built by
        build_scorer already holds metered calls apart, below its cache.
        """
        attempt = 0
        while True:
            attempt += 1
            try:
                return await self.scorer.score_essay(task_prompt, task_type, essay_text, task_image_url)
            except Exception as exc:
                logger.error(f"Scoring attempt {attempt} failed for {submission_id}: {exc}")

                if may_hand_off and isinstance(exc, BAD_REPLY):
                    # A temperature-0 grader repeats the same broken reply; another
                    # model may not. The grader itself is fine, so no rest.
                    raise HandOff(exc, 0.0)

                delay = None
                if attempt < MAX_RETRIES:
                    delay = next_delay(
                        attempt,
                        exc,
                        base=RETRY_BASE_SECONDS,
                        cap=RETRY_MAX_SECONDS,
                        jitter=self.jitter(),
                    )
                if delay is None:
                    # Another grader would fail on our own bug too, so only the
                    # provider's trouble is handed on.
                    if may_hand_off and not _is_our_bug(exc):
                        raise HandOff(exc, retry_after_seconds(exc) or ROTATION_COOLDOWN_SECONDS)
                    if attempt >= MAX_RETRIES:
                        return self._failed_result(f"Maximum retries ({MAX_RETRIES}) exceeded: {exc}")
                    return self._failed_result(f"Not retryable: {exc}")

                logger.info(
                    f"Retrying {submission_id} in {delay:.2f}s "
                    f"(attempt {attempt + 1} of {MAX_RETRIES})"
                )
                await self.sleep(delay)

    @staticmethod
    def _failed_result(reason: str) -> dict:
        return {
            "status": "failed",
            "scores": {},
            "feedback": {"error": reason},
        }

    async def _hand_off(self, channel, data: dict, handoffs: int, pause: float, reason) -> float:
        """Puts the job back on the queue for another grader; returns how long to rest."""
        await channel.default_exchange.publish(
            aio_pika.Message(
                body=json.dumps(data).encode(),
                headers={"x-handoffs": handoffs + 1},
                delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
            ),
            routing_key=self.queue_name,
        )
        logger.warning(f"Handed {data.get('submissionId')} to another grader ({handoffs + 1}/{self.peers}): {reason}")
        return pause

    async def process_job(self, channel, data: dict, handoffs: int = 0) -> float | None:
        """Scores one job and publishes its result. Returns seconds to rest when
        the job was handed to another worker instead."""
        submission_id = data.get("submissionId")
        task_prompt = data.get("taskPrompt", "")
        task_type = data.get("taskType", "task_2")
        essay_text = data.get("essayText", "")
        task_image_url = data.get("taskImageUrl")
        may_hand_off = handoffs < self.peers

        if may_hand_off and task_image_url and not getattr(self.scorer, "supports_vision", False):
            # The wrong shape for a chart, not unavailable: no rest needed.
            return await self._hand_off(channel, data, handoffs, 0.0, "grader cannot read images")

        logger.info(f"Processing AI scoring for submission {submission_id}")

        pin = PIN_KEY.set(data.get("batchId"))
        grader = GRADER.set(data.get("grader"))
        try:
            result = await self.score_with_retries(
                submission_id, task_prompt, task_type, essay_text, task_image_url, may_hand_off
            )
            descriptor = result.get("model_descriptor") or self.scorer.descriptor()
        except HandOff as h:
            return await self._hand_off(channel, data, handoffs, h.pause, h)
        finally:
            GRADER.reset(grader)
            PIN_KEY.reset(pin)
        if data.get("grader"):
            # ai_model_versions is unique on (name, version): each grader version needs its own row (rule 3).
            descriptor = {**descriptor, "modelVersion": f"{descriptor['modelVersion']}+grader.{data['grader']['versionId']}"}

        result_payload = {
            "submissionId": submission_id,
            "scorerType": "ai",
            "status": result["status"],
            "scores": result.get("scores", {}),
            "feedback": result.get("feedback", {}),
            "rawOutput": result.get("raw_output", {}),
            "processingMetadata": result.get("processing_metadata", {}),
            # Rule 3: the result names its own grader. When several graders share
            # one worker, asking the scorer afterwards can name the wrong one, so
            # the descriptor the provider attached wins. Failures carry none, and
            # fall back to whichever grader the scorer says ran last.
            "modelDescriptor": descriptor,
        }

        # Publish result to result queue
        await channel.default_exchange.publish(
            aio_pika.Message(
                body=json.dumps(result_payload).encode(),
                delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
            ),
            routing_key=self.result_queue_name,
        )
        logger.info(f"Published scoring result for {submission_id} (status: {result['status']})")
