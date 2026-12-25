from __future__ import annotations

import logging
import threading
from typing import Any, Dict, Optional, Tuple
import mlx_lm
from mlx_lm.sample_utils import make_sampler

from config import DEFAULT_ADAPTER, DEFAULT_MODEL

logger = logging.getLogger(__name__)


class ModelManager:
    """Singleton model lifecycle and inference manager."""

    _instance: Optional[ModelManager] = None
    _lock = threading.Lock()

    def __new__(cls) -> ModelManager:
        with cls._lock:
            if cls._instance is None:
                cls._instance = super().__new__(cls)
                cls._instance._initialized = False
            return cls._instance

    def __init__(self) -> None:
        if self._initialized:
            return
        self._model = None
        self._tokenizer = None
        self._model_name = DEFAULT_MODEL
        self._adapter_path: Optional[str] = DEFAULT_ADAPTER or None
        self._model_lock = threading.Lock()
        self._initialized = True

    def load(self, model_name: Optional[str] = None, adapter_path: Optional[str] = None) -> None:
        target_model = model_name or self._model_name
        with self._model_lock:
            logger.info(f"Loading model: {target_model} (adapter: {adapter_path})")
            self._model, self._tokenizer = mlx_lm.load(
                target_model,
                adapter_path=adapter_path,
            )
            self._model_name = target_model
            self._adapter_path = adapter_path
            logger.info("Model loaded successfully into MLX unified memory.")

    def ensure_loaded(self) -> None:
        if self._model is None or self._tokenizer is None:
            self.load(adapter_path=self._adapter_path)

    def generate(self, prompt: str, max_tokens: int = 1500, temperature: float = 0.2) -> str:
        self.ensure_loaded()
        sampler = make_sampler(temp=temperature) if temperature > 0 else None
        with self._model_lock:
            return mlx_lm.generate(
                self._model,
                self._tokenizer,
                prompt=prompt,
                max_tokens=max_tokens,
                sampler=sampler,
                verbose=False,
            )

    def get_info(self) -> Dict[str, Any]:
        return {
            "model_name": self._model_name,
            "adapter_path": self._adapter_path,
            "is_loaded": self._model is not None,
        }


model_manager = ModelManager()
