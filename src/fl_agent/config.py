import json
import os
import sys
from pathlib import Path
from .errors import AgentError

def state_root():
    return Path(os.environ.get("FL_AGENT_HOME", str(Path(os.environ.get("LOCALAPPDATA", Path.home())) / "fl-agent")))

def resource_root():
    if getattr(sys,"frozen",False):
        persistent=Path(sys.executable).resolve().parent.parent/"resources"
        if (persistent/"operations.json").is_file():return persistent
    return Path(__file__).parent / "resources"

def atomic_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + "." + __import__("uuid").uuid4().hex + ".tmp")
    try:
        tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf-8")
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)

def load_config():
    path = state_root() / "config.json"
    if not path.exists(): return {"asset_roots": [], "fl_path": None}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict): raise ValueError("object expected")
        return data
    except (OSError, ValueError) as e: raise AgentError("CONFIG_ERROR", str(e)) from e
