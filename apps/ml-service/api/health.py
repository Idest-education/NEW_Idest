from __future__ import annotations

import mlx.core as mx
from fastapi import APIRouter
from models.loader import model_manager

router = APIRouter(tags=["health"])


@router.get("/health")
def health_check():
    model_info = model_manager.get_info()
    return {
        "status": "healthy",
        "device": str(mx.default_device()),
        "model": model_info,
    }
