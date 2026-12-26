import asyncio
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from config import SCORING_WORKERS
from scorer import build_worker_scorers
from worker import ScoringWorker
from extraction.worker import ExtractionWorker
from chat import ChatWorker
from grader_builder import GraderWorker
from skills import SkillsWorker

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("ai-service")


def scoring_workers() -> list[ScoringWorker]:
    """One worker per SCORING_WORKERS grader, in parallel on one queue; else the single default."""
    scorers = build_worker_scorers(SCORING_WORKERS) if SCORING_WORKERS else []
    if not scorers:
        if SCORING_WORKERS:
            logger.warning("No SCORING_WORKERS grader is usable; using the single LLM_PROVIDER worker")
        return [ScoringWorker()]
    return [ScoringWorker(scorer=s, peers=len(scorers)) for _, s in scorers]


@asynccontextmanager
async def lifespan(app: FastAPI):
    tasks = [
        *(asyncio.create_task(w.start()) for w in scoring_workers()),
        asyncio.create_task(ExtractionWorker().start()),
        asyncio.create_task(ChatWorker().start()),
        asyncio.create_task(GraderWorker().start()),
        asyncio.create_task(SkillsWorker().start()),
    ]
    logger.info("Started scoring, extraction and chat workers in background.")
    yield
    for task in tasks:
        task.cancel()
    logger.info("Cancelled background workers.")

app = FastAPI(
    title="Idest AI Scoring Service",
    description="Microservice for automated IELTS Writing scoring via Gemini LLM and RabbitMQ",
    version="1.0.0",
    lifespan=lifespan,
)

@app.get("/health")
def health_check():
    return {"status": "ok", "service": "ai-service"}
