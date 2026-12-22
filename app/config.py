"""Runtime settings. Everything comes from the environment (IA_* vars) or tests."""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
from dataclasses import dataclass
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


@dataclass(frozen=True)
class Settings:
    data_dir: Path
    config_dir: Path
    port: int = 8095
    model: str = "claude-opus-5-5"
    agent_name: str = "Clara"
    ntfy_topic: str = ""
    ntfy_base_url: str = "https://ntfy.sh"
    public_base_url: str = "https://homeserver.local:8095"
    passcode_hash: str = ""
    cookie_secret: str = ""
    allowed_cidrs: tuple[str, ...] = ("192.0.2.0/24", "100.64.0.0/10", "127.0.0.0/8")
    max_tool_calls: int = 40
    max_resumes: int = 3
    stale_running_minutes: int = 10
    debug: bool = False

    @property
    def db_path(self) -> Path:
        return self.data_dir / "app.db"

    @property
    def uploads_dir(self) -> Path:
        return self.data_dir / "uploads"

    @property
    def playbooks_dir(self) -> Path:
        return REPO_ROOT / "app" / "playbooks"

    @staticmethod
    def hash_passcode(passcode: str, salt: str | None = None) -> str:
        salt = salt or secrets.token_hex(8)
        digest = hashlib.sha256((salt + passcode).encode()).hexdigest()
        return f"{salt}${digest}"

    @staticmethod
    def verify_passcode(passcode: str, stored: str) -> bool:
        if "$" not in stored:
            return False
        salt, _ = stored.split("$", 1)
        return hmac.compare_digest(Settings.hash_passcode(passcode, salt), stored)

    @classmethod
    def from_env(cls, env=os.environ) -> "Settings":
        cidrs = env.get("ALLOWED_CIDRS")
        return cls(
            data_dir=Path(env.get("IA_DATA", REPO_ROOT / "data")),
            config_dir=Path(env.get("IA_CONFIG", Path.home() / ".config" / "insuranceAgent")),
            port=int(env.get("IA_PORT", cls.port)),
            model=env.get("IA_MODEL", cls.model),
            agent_name=env.get("AGENT_NAME", cls.agent_name),
            ntfy_topic=env.get("NTFY_TOPIC", ""),
            ntfy_base_url=env.get("NTFY_BASE_URL", cls.ntfy_base_url),
            public_base_url=env.get("PUBLIC_BASE_URL", cls.public_base_url),
            passcode_hash=env.get("PASSCODE_HASH", ""),
            cookie_secret=env.get("COOKIE_SECRET", ""),
            allowed_cidrs=tuple(c.strip() for c in cidrs.split(",") if c.strip()) if cidrs else cls.allowed_cidrs,
            debug=env.get("DEBUG", "") in ("1", "true", "yes"),
        )
