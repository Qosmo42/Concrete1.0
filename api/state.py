"""
Shared server state: the loaded model and the background training job.

Training runs in a background thread so the API stays responsive; the UI
polls GET /training-status. When training finishes, the new checkpoint is
loaded automatically and used for /chat.
"""

from __future__ import annotations

import os
import threading
import time
import traceback
from typing import Any, Callable

from minillm.config import load_config
from minillm.inference import InferenceEngine
from minillm.tools.agent import ChatAgent


class ModelHolder:
    def __init__(self) -> None:
        self.engine: InferenceEngine | None = None
        self.agent: ChatAgent | None = None
        self.load_error: str | None = None
        # one generation at a time: keeps the demo simple and memory predictable
        self.generation_lock = threading.Lock()

    def load(self) -> bool:
        try:
            ckpt_dir = load_config().paths.resolve("checkpoint_dir")
            engine = InferenceEngine.from_checkpoint(ckpt_dir / "best.pt", device=os.environ.get("MINILLM_INFERENCE_DEVICE", "cpu"))
            with self.generation_lock:
                self.engine, self.agent = engine, ChatAgent(engine)
            self.load_error = None
            return True
        except Exception as exc:
            self.load_error = str(exc)
            return False


class TrainingManager:
    MAX_HISTORY = 2000

    def __init__(self, on_complete: Callable[[], Any]) -> None:
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()
        self.on_complete = on_complete
        self.status: dict[str, Any] = self._fresh("idle")

    @staticmethod
    def _fresh(state: str) -> dict[str, Any]:
        return {"state": state, "stage": None, "step": 0, "max_steps": 0, "train_loss": None,
                "val_loss": None, "best_val_loss": None, "lr": None, "tokens_per_sec": None,
                "num_parameters": None, "device": None, "initial_loss": None, "expected_initial_loss": None,
                "history": [], "eval_history": [], "started_at": None, "finished_at": None,
                "elapsed": 0.0, "error": None, "config": None}

    @property
    def running(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            s = dict(self.status)
            s["history"] = list(s["history"])
            s["eval_history"] = list(s["eval_history"])
            if s["started_at"] and s["state"] in ("preparing", "training"):
                s["elapsed"] = time.time() - s["started_at"]
            return s

    def _callback(self, info: dict) -> None:
        with self._lock:
            s = self.status
            ev = info.get("event")
            if ev == "stage":
                s["stage"] = info["stage"]
                s["state"] = "training" if info["stage"] == "training model" else "preparing"
            elif ev == "start":
                s.update(num_parameters=info["num_parameters"], device=info["device"],
                         initial_loss=info["initial_loss"]["val"], expected_initial_loss=info["expected_initial_loss"])
                s["eval_history"].append({"step": 0, "train_loss": info["initial_loss"]["train"],
                                          "val_loss": info["initial_loss"]["val"]})
            elif ev == "step":
                s.update(step=info["step"], max_steps=info["max_steps"], train_loss=info["train_loss"],
                         lr=info["lr"], tokens_per_sec=info["tokens_per_sec"])
                s["history"].append({"step": info["step"], "train_loss": info["train_loss"], "lr": info["lr"]})
                s["history"] = s["history"][-self.MAX_HISTORY:]
            elif ev == "eval":
                s.update(val_loss=info["val_loss"], best_val_loss=info["best_val_loss"])
                s["eval_history"].append({k: info[k] for k in ("step", "train_loss", "val_loss")})

    def start(self, overrides: dict[str, Any], regenerate_data: bool, retrain_tokenizer: bool) -> dict[str, Any]:
        from minillm.training import run_pipeline  # imported lazily: heavy

        with self._lock:
            if self.running:
                raise RuntimeError("A training run is already in progress")
            cfg = load_config(overrides=overrides)  # raises on invalid config
            self._stop.clear()
            self.status = self._fresh("preparing")
            self.status.update(started_at=time.time(), max_steps=cfg.train.max_steps,
                               config={"model": vars(cfg.model).copy(), "train": vars(cfg.train).copy()})

        def worker() -> None:
            try:
                summary = run_pipeline(cfg, regenerate_data, retrain_tokenizer, self._callback, self._stop)
                with self._lock:
                    self.status.update(state=summary["status"], stage="finished", finished_at=time.time(),
                                       best_val_loss=summary["best_val_loss"])
                self.on_complete()
            except Exception as exc:
                traceback.print_exc()
                with self._lock:
                    self.status.update(state="failed", error=str(exc), finished_at=time.time())

        self._thread = threading.Thread(target=worker, name="minillm-training", daemon=True)
        self._thread.start()
        return self.snapshot()

    def stop(self) -> bool:
        if not self.running:
            return False
        self._stop.set()
        return True
