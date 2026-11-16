from __future__ import annotations

from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.health import router as health_router
from api.training import router as training_router
from api.evaluation import router as evaluation_router
from api.inference import router as inference_router
from api.models import router as models_router
from config import MODELS_DIR, DATA_DIR, RUNS_DIR
from models.loader import model_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("ml_service")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure storage paths exist
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    logger.info("Storage directories initialized.")
    yield
    logger.info("Shutting down ML service.")


app = FastAPI(
    title="IELTS Writing ML Service",
    description="Dedicated microservice for IELTS Essay Fine-Tuning, Evaluation, and Automated Scoring on Apple Silicon (MLX).",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(training_router)
app.include_router(evaluation_router)
app.include_router(inference_router)
app.include_router(models_router)

if __name__ == "__main__":
    import uvicorn
    from config import SERVICE_HOST, SERVICE_PORT
    uvicorn.run("main:app", host=SERVICE_HOST, port=SERVICE_PORT, reload=False)
