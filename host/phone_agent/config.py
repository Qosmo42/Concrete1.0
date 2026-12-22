"""Settings are loaded explicitly, never at module import."""

import os
import re
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

_REPO = Path(__file__).resolve().parents[2]


def _dotenv(path: Path) -> dict[str, str]:
    values = {}
    if not path.exists():
        return values
    for line_no, line in enumerate(
        path.read_text(encoding="utf-8-sig").splitlines(), 1
    ):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        key, sep, value = line.removeprefix("export ").partition("=")
        key, value = key.strip(), value.strip()
        if not sep or not re.fullmatch(r"[A-Za-z_]\w*", key):
            raise ValueError(f"{path}:{line_no} expected NAME=value")
        if value.startswith(("'", '"')):
            quoted = re.fullmatch(r"""(['"])(.*?)\1\s*(?:#.*)?""", value)
            if not quoted:
                raise ValueError(f"{path}:{line_no} invalid quoted value")
            value = quoted[2]
        else:
            value = re.split(r"\s+#", value, maxsplit=1)[0]
        values[key] = value
    return values


class Settings(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", hide_input_in_errors=True)
    deepseek_api_key: str | None = Field(default=None, repr=False, exclude=True)
    deepseek_base_url: str = Field(default="https://api.deepseek.com", min_length=1)
    deepseek_model: str = Field(default="deepseek-flash", min_length=1)
    deepseek_reasoning_effort: Literal["none", "low", "high", "max"] = "max"
    data_dir: Path = Path.home() / ".phone-agent"
    daemon_host: str = Field(default="127.0.0.1", min_length=1)
    daemon_port: int = Field(default=18780, ge=1, le=65535)
    portal_port: int = Field(default=18765, ge=1, le=65535)
    device_serial: str | None = None
    watch_debounce_s: float = Field(default=4.0, gt=0, allow_inf_nan=False)
    watch_max_hold_s: float = Field(default=15.0, gt=0, allow_inf_nan=False)
    max_agent_steps: int = Field(default=25, ge=1)
    visual_history_window: int = Field(default=3, ge=1)

    @classmethod
    def from_env(cls) -> "Settings":
        env = {}
        for folder in dict.fromkeys((_REPO, Path.cwd())):
            env.update(_dotenv(folder / ".env"))
        env.update(os.environ)
        names = {
            "daemon_host": "PHONE_AGENT_HOST",
            "daemon_port": "PHONE_AGENT_PORT",
            "device_serial": "PHONE_AGENT_SERIAL",
        }
        values = {}
        for field, info in cls.model_fields.items():
            prefix = "" if field.startswith("deepseek_") else "PHONE_AGENT_"
            name = names.get(field, prefix + field.upper())
            if name not in env:
                continue
            raw = env[name]
            if info.annotation is Path:
                if not raw.strip():
                    raise ValueError(f"{name} cannot be empty")
                values[field] = Path(raw).expanduser()
            elif info.annotation in (float, int):
                values[field] = info.annotation(raw)
            else:
                values[field] = raw
        return cls.model_validate(values)
