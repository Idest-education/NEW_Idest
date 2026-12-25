from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from config import DEFAULT_MODEL, MODELS_DIR
from inference.grader import prompt_sha256, serving_prompt
from models.loader import model_manager

router = APIRouter(prefix="/models", tags=["models"])


class ActivateModelRequest(BaseModel):
    model_name: str = DEFAULT_MODEL
    adapter_path: str | None = None


@router.get("", response_model=Dict[str, Any])
def list_available_models():
    checkpoints_dir = MODELS_DIR / "checkpoints"
    checkpoints = []
    if checkpoints_dir.exists():
        for item in checkpoints_dir.iterdir():
            if item.is_dir():
                adapters = list(item.glob("*.safetensors")) + list(item.glob("*.npz"))
                checkpoints.append({
                    "id": item.name,
                    "path": str(item.resolve()),
                    "has_adapter": len(adapters) > 0,
                })

    active = model_manager.get_info()
    active["prompt_sha256"] = prompt_sha256(serving_prompt(active.get("adapter_path"))[0])
    return {
        "active_model": active,
        "base_model_default": DEFAULT_MODEL,
        "available_checkpoints": checkpoints,
    }


@router.post("/activate")
def activate_model(req: ActivateModelRequest):
    try:
        model_manager.load(model_name=req.model_name, adapter_path=req.adapter_path)
        return {
            "message": "Model activated successfully",
            "active_model": model_manager.get_info(),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to activate model: {e}")
