"""Configuration from environment variables (.env supported)."""
from __future__ import annotations

import os
from dataclasses import dataclass


def _flag(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    return default if raw is None else raw.strip().lower() in {"1", "true", "yes", "on"}


def _default_db() -> str:
    if os.getenv("DB_PATH"):
        return os.environ["DB_PATH"]
    if os.getenv("RAILWAY_VOLUME_MOUNT_PATH"):
        return os.path.join(os.environ["RAILWAY_VOLUME_MOUNT_PATH"], "flames.db")
    return os.path.join("data", "flames.db")


@dataclass(frozen=True)
class Config:
    token: str
    db_path: str
    log_level: str = "INFO"
    loading_step: float = 0.8          # seconds per loading-animation frame (8 frames)
    ephemeral_disk_risk: bool = False

    @classmethod
    def from_env(cls) -> "Config":
        token = os.getenv("BOT_TOKEN", "").strip()
        if not token:
            raise RuntimeError("BOT_TOKEN environment variable is required (get one from @BotFather).")
        on_host = bool(os.getenv("RENDER") or os.getenv("RAILWAY_ENVIRONMENT") or os.getenv("RAILWAY_PROJECT_ID"))
        has_disk = bool(os.getenv("RAILWAY_VOLUME_MOUNT_PATH") or os.getenv("DB_PATH"))
        try:
            step = max(0.0, float(os.getenv("LOADING_STEP", "0.8")))
        except ValueError:
            step = 0.8
        return cls(token=token, db_path=_default_db(), log_level=os.getenv("LOG_LEVEL", "INFO").upper(),
                   loading_step=step, ephemeral_disk_risk=on_host and not has_disk)
