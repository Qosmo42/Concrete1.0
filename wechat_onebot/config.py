import argparse
import math
import os
from dataclasses import dataclass, field, fields
from pathlib import Path


@dataclass(frozen=True)
class Config:
    self_id: int = 3800000001
    api_base: str = "http://127.0.0.1:6174/v1"
    token: str = field(default="", repr=False)
    account_id: str = ""
    ws_url: str = "ws://127.0.0.1:6199/ws"
    ws_token: str = field(default="", repr=False)
    db_path: Path = Path("data/bridge.db")
    media_cache_dir: Path = Path("data/media")
    heartbeat_interval: float = 5.0
    reconnect_initial: float = 1.0
    reconnect_max: float = 30.0
    request_timeout: float = 30.0
    retries: int = 3
    allowed_threads: str = ""
    allow_filehelper_self: bool = True

    @property
    def allowed_thread_set(self) -> set[str]:
        return {thread.strip() for thread in self.allowed_threads.split(",") if thread.strip()}

    def __post_init__(self):
        if self.self_id <= 0 or self.retries < 0:
            raise ValueError("self_id must be positive and retries non-negative")
        for value in (self.heartbeat_interval, self.reconnect_initial,
                      self.reconnect_max, self.request_timeout):
            if not math.isfinite(value) or value <= 0:
                raise ValueError("intervals and timeouts must be positive")
        if self.reconnect_initial > self.reconnect_max:
            raise ValueError("reconnect_initial exceeds reconnect_max")


def _parse_bool(value):
    value = value.strip().lower()
    if value in ("1", "true", "yes", "on"):
        return True
    if value in ("0", "false", "no", "off"):
        return False
    raise argparse.ArgumentTypeError("expected a boolean")


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description="agent-wechat ↔ OneBot v11")
    for item in fields(Config):
        env = "WECHAT_ONEBOT_" + item.name.upper()
        parser.add_argument("--" + item.name.replace("_", "-"),
                            type=_parse_bool if item.type is bool else item.type,
                            default=os.getenv(env, item.default), help=env)
    try:
        return Config(**vars(parser.parse_args(argv)))
    except ValueError as exc:
        parser.error(str(exc))
