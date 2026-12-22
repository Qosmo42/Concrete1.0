"""Configuration loader for the Local AI Assistant."""

from __future__ import annotations

import os
from pathlib import Path
from typing import List

import yaml
from dotenv import load_dotenv
from pydantic import BaseModel, Field


BASE_DIR = Path(__file__).resolve().parent.parent


class OllamaConfig(BaseModel):
    host: str = "http://localhost:11434"
    model: str = "qwen2.5:7b"
    temperature: float = 0.2
    max_steps: int = 12


class WebDashboardConfig(BaseModel):
    host: str = "127.0.0.1"
    port: int = 8765


class SafetyConfig(BaseModel):
    confirm_sensitive_actions: bool = True
    allowed_directories: List[str] = Field(default_factory=list)
    blocked_command_patterns: List[str] = Field(
        default_factory=lambda: [
            "format ",
            "diskpart",
            "rm -rf /",
            "del /s /q c:\\",
            "rd /s /q c:\\",
            "reg delete hklm",
            "shutdown /s",
        ]
    )


class BrowserConfig(BaseModel):
    headless: bool = False
    timeout_ms: int = 30000


class EmailConfig(BaseModel):
    imap_host: str = ""
    imap_port: int = 993
    smtp_host: str = ""
    smtp_port: int = 587
    email_user: str = ""
    email_password: str = ""
    webhook_url: str = ""


class AppConfig(BaseModel):
    ollama: OllamaConfig = Field(default_factory=OllamaConfig)
    web_dashboard: WebDashboardConfig = Field(default_factory=WebDashboardConfig)
    safety: SafetyConfig = Field(default_factory=SafetyConfig)
    browser: BrowserConfig = Field(default_factory=BrowserConfig)
    email: EmailConfig = Field(default_factory=EmailConfig)


def load_config(config_path: Path | str | None = None) -> AppConfig:
    """Load configuration from config.yaml and .env."""
    env_path = BASE_DIR / ".env"
    if env_path.exists():
        load_dotenv(env_path)
    else:
        load_dotenv()

    path = Path(config_path) if config_path else BASE_DIR / "config.yaml"
    raw_data = {}
    if path.exists():
        with open(path, "r", encoding="utf-8") as f:
            raw_data = yaml.safe_load(f) or {}

    email_cfg = EmailConfig(
        imap_host=os.getenv("IMAP_HOST", "imap.gmail.com"),
        imap_port=int(os.getenv("IMAP_PORT", "993")),
        smtp_host=os.getenv("SMTP_HOST", "smtp.gmail.com"),
        smtp_port=int(os.getenv("SMTP_PORT", "587")),
        email_user=os.getenv("EMAIL_USER", ""),
        email_password=os.getenv("EMAIL_PASSWORD", ""),
        webhook_url=os.getenv("MESSAGING_WEBHOOK_URL", ""),
    )

    cfg = AppConfig(**raw_data)
    cfg.email = email_cfg
    return cfg
