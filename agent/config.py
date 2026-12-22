"""Portable configuration; paths are derived from this file, not the shell cwd."""
from dataclasses import dataclass
import os
from pathlib import Path
from dotenv import load_dotenv

CODE_DIR = Path(__file__).resolve().parents[1]
# Use .env as a local fallback; explicitly exported environment values win.
load_dotenv(CODE_DIR / ".env",override=False)
REPO_ROOT = CODE_DIR.parent
DATA_DIR = REPO_ROOT / "dataset"
TRACE_DIR = CODE_DIR / "traces"
CACHE_DIR = CODE_DIR / ".cache"
OUTPUT_PATH = REPO_ROOT / "output.csv"
REQUESTS_PATH = DATA_DIR / "marketing_requests.csv"
MIN_OUTCOMES = 8  # documented fallback derived from the tuning-set allocation evidence; explicit text overrides it
MIN_IMPRESSIONS = 100
MAX_STEPS = 5
MAX_LLM_CALLS_PER_CASE = 6
GLOBAL_COST_CAP_USD = 3.00
MAX_RUN_COST_USD = 1.50
PLANNER_MODEL = "gpt-4o-mini-2024-07-18"
PROMPT_VERSION = "campaign-planner-v4-candidate-tools"

for _name in ("OPENAI_MODEL", "OPENAI_STRONG_MODEL"):
    _configured = os.getenv(_name, PLANNER_MODEL)
    if _configured != PLANNER_MODEL:
        raise RuntimeError(f"{_name} must be {PLANNER_MODEL}; other models are disabled by the spending policy.")

@dataclass(frozen=True)
class Settings:
    model: str = PLANNER_MODEL
    strong_model: str = PLANNER_MODEL
    vision_model: str = PLANNER_MODEL
    concurrency: int = 1
    max_steps: int = MAX_STEPS
    timeout_seconds: float = 60.0

SETTINGS = Settings()
