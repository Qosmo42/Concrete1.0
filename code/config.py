"""Runtime configuration and paths for the marketing campaign budget agent."""

from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

CODE_DIR = Path(__file__).resolve().parent
REPO_ROOT = CODE_DIR.parent

# Load optional .env from code/ or repo root without overriding explicit env vars
load_dotenv(CODE_DIR / ".env", override=False)
load_dotenv(REPO_ROOT / ".env", override=False)

DATASET_DIR = Path(os.environ.get("DATASET_DIR", str(REPO_ROOT / "dataset")))
DEFAULT_INPUT_CSV = DATASET_DIR / "marketing_requests.csv"
SAMPLE_INPUT_CSV = DATASET_DIR / "sample_marketing_requests.csv"
SAMPLE_OUTPUT_CSV = DATASET_DIR / "sample_output.csv"
DEFAULT_OUTPUT_CSV = REPO_ROOT / "output.csv"

EVALUATION_DIR = CODE_DIR / "evaluation"
TRACES_DIR = EVALUATION_DIR / "traces"
MEDIA_CACHE_PATH = EVALUATION_DIR / "media_cache.json"
USAGE_LOG_PATH = EVALUATION_DIR / "usage_log.jsonl"
USAGE_REPORT_PATH = EVALUATION_DIR / "usage_report.md"
EVALUATION_REPORT_PATH = EVALUATION_DIR / "evaluation.md"

AGENT_MODEL = os.environ.get("AGENT_MODEL", "gpt-4.1-mini")
VISION_MODEL = os.environ.get("VISION_MODEL", "gpt-4.1-mini")
EVALUATOR_MODEL = os.environ.get("EVALUATOR_MODEL", "gpt-4.1-mini")
OLLAMA_BASE_URL = os.environ.get("OLLAMA_BASE_URL", "http://localhost:11434")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "qwen2.5-coder:3b")
LLM_BACKEND = os.environ.get("LLM_BACKEND", "auto")  # "auto", "openai", "ollama"

MAX_WORKERS = int(os.environ.get("MAX_WORKERS", "12"))
AGENT_MAX_TURNS = int(os.environ.get("AGENT_MAX_TURNS", "8"))

# Published USD pricing per 1M tokens (input, cached_input, output)
MODEL_PRICING_PER_1M: dict[str, tuple[float, float, float]] = {
    "gpt-4.1-mini": (0.40, 0.10, 1.60),
    "gpt-4.1-mini-2025-04-14": (0.40, 0.10, 1.60),
    "gpt-4.1": (2.00, 0.50, 8.00),
    "gpt-4.1-2025-04-14": (2.00, 0.50, 8.00),
    "gpt-4.1-nano": (0.10, 0.025, 0.40),
    "gpt-4o-mini": (0.15, 0.075, 0.60),
    "gpt-4o": (2.50, 1.25, 10.00),
    "gpt-5.4-mini": (0.75, 0.075, 4.50),
    "gpt-5.4": (2.50, 0.25, 15.00),
}
