"""Where Sorne keeps things.
RES  = read-only resources (ui.html, agents/*.json, validator) — the source dir, or the PyInstaller bundle.
DATA = writable user data (db, tokens, ids) — the source dir for a source install (as before), or a per-user app-data dir for packaged apps."""
import os, pathlib, sys
FROZEN = bool(getattr(sys, "frozen", False))
RES = pathlib.Path(getattr(sys, "_MEIPASS", pathlib.Path(__file__).resolve().parent))
def _data():
    if os.environ.get("SORNE_HOME"): return pathlib.Path(os.environ["SORNE_HOME"])
    if not FROZEN: return RES
    home = pathlib.Path.home()
    if sys.platform == "win32": return pathlib.Path(os.environ.get("APPDATA") or home / "AppData" / "Roaming") / "Sorne"
    if sys.platform == "darwin": return home / "Library" / "Application Support" / "Sorne"
    return pathlib.Path(os.environ.get("XDG_DATA_HOME") or home / ".local" / "share") / "sorne"
DATA = _data(); DATA.mkdir(parents=True, exist_ok=True)
