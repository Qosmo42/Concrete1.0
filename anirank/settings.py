"""Read the project defaults once, independent of the working directory."""

import os
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "Codebase Configuration"
with (CONFIG / "settings.toml").open("rb") as file:
    settings = tomllib.load(file)

paths = settings["paths"]
DATASET = ROOT / paths["dataset"]
DATA = Path(os.getenv("ANIRANK_DATA", ROOT / paths["data"])).resolve()
RESULTS = DATA / "results.json"
DOCUMENTS = ROOT / paths["documents"]
WEB = ROOT / paths["web"]
SPARK = settings["spark"]
EXPERIMENT = settings["experiment"]
ALS_OPTIONS = settings["als"]
DASHBOARD = settings["dashboard"]
PAIR = ["user_id", "anime_id"]
