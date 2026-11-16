from api.health import router as health_router
from api.training import router as training_router
from api.evaluation import router as evaluation_router
from api.inference import router as inference_router
from api.models import router as models_router

__all__ = [
    "health_router",
    "training_router",
    "evaluation_router",
    "inference_router",
    "models_router",
]
