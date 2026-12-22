import hashlib
import json
import os
import sqlite3
import time
from pathlib import Path
from .config import atomic_json, load_config, state_root
from .errors import AgentError

AUDIO_EXT = {".wav", ".flac", ".aif", ".aiff", ".ogg", ".mp3"}
KNOWN = AUDIO_EXT | {".fst", ".fsc", ".mid", ".midi", ".flp", ".dwp", ".sf2", ".sfz", ".flexpack"}

def resource_id(path):
    return hashlib.sha256(os.path.normcase(str(Path(path).resolve())).encode("utf-8")).hexdigest()[:32]

def classify(path):
    suffix = path.suffix.lower(); parts = {x.lower() for x in path.parts}
    if suffix in AUDIO_EXT: return "audio"
    if suffix in {".mid", ".midi", ".fsc"}: return "score"
    if suffix == ".flp": return "project"
    if suffix in {".dwp", ".sf2", ".sfz", ".flexpack"}: return "instrument-bank"
    if "mixer presets" in parts: return "mixer-preset"
    if "channel presets" in parts: return "channel-preset"
    if "plugin database" in parts and "generators" in parts: return "generator"
    if "plugin database" in parts and "effects" in parts: return "effect"
    return "plugin-preset"

def default_roots(fl_path=None):
    if not fl_path:
        from . import win32
        candidates = win32.sessions() if os.name == "nt" else []
        fl_path = next((x.get("executable") for x in candidates if x.get("executable")), None)
    fl_path = fl_path or r"C:\Program Files\Image-Line\FL Studio 2026\FL64.exe"
    user = Path.home() / "Documents" / "Image-Line" / "FL Studio"
    return [Path(fl_path).parent / "Data" / "Patches", user / "Presets", user / "Audio"]

def database():
    path = state_root() / "assets.sqlite3"; path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=30)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, path TEXT NOT NULL UNIQUE, root TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL, ext TEXT NOT NULL, bytes INTEGER NOT NULL, mtime_ns INTEGER NOT NULL, generation TEXT NOT NULL)")
    db.execute("CREATE INDEX IF NOT EXISTS assets_kind ON assets(kind)")
    return db

def add_root(path):
    path = Path(path).resolve()
    if not path.is_dir(): raise AgentError("ASSET_ROOT_MISSING", "Asset root is not a directory", {"path": str(path)})
    config = load_config(); roots = config.setdefault("asset_roots", [])
    if str(path) not in roots: roots.append(str(path))
    atomic_json(state_root() / "config.json", config)
    return {"asset_roots": roots}

def index(roots=None):
    config = load_config()
    roots = roots if roots is not None else default_roots(config.get("fl_path")) + [Path(x) for x in config.get("asset_roots", [])]
    roots = sorted(set(str(Path(x).resolve()) for x in roots), key=lambda x:(len(x),x))
    selected = []
    for root in roots:
        if not any(Path(root).is_relative_to(Path(parent)) for parent in selected): selected.append(root)
    warnings, scanned, counts = [], 0, {}
    generation = str(time.time_ns())
    with database() as db:
        for root in selected:
            if not Path(root).is_dir(): warnings.append({"path":root,"code":"ROOT_MISSING"}); continue
            errors = []
            for directory, dirs, names in os.walk(root, followlinks=False, onerror=lambda e:errors.append(str(e))):
                dirs[:] = [d for d in dirs if not Path(directory,d).is_symlink() and not getattr(os.path,"isjunction",lambda _:False)(Path(directory,d))]
                for name in names:
                    path = Path(directory,name)
                    if path.suffix.lower() not in KNOWN or path.is_symlink(): continue
                    try:
                        stat=path.stat(); resolved=path.resolve()
                        if not resolved.is_relative_to(Path(root)): raise ValueError("Escaped asset root")
                        kind=classify(path); scanned+=1; counts[kind]=counts.get(kind,0)+1
                        db.execute("INSERT INTO assets VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET root=excluded.root,name=excluded.name,kind=excluded.kind,ext=excluded.ext,bytes=excluded.bytes,mtime_ns=excluded.mtime_ns,generation=excluded.generation",
                                   (resource_id(path),str(resolved),root,path.stem,kind,path.suffix.lower(),stat.st_size,stat.st_mtime_ns,generation))
                    except (OSError,ValueError) as e: errors.append(str(e))
            if errors: warnings.append({"path":root,"code":"PARTIAL_SCAN","errors":errors[:20]})
            else: db.execute("DELETE FROM assets WHERE root=? AND generation<>?",(root,generation))
        db.commit()
    return {"scanned":scanned,"counts":counts,"roots":selected,"warnings":warnings,"generation":generation}

def search(query="", kind=None, limit=30, offset=0):
    if not isinstance(limit,int) or isinstance(limit,bool) or not 1<=limit<=1000 or not isinstance(offset,int) or offset<0:
        raise AgentError("INVALID_ARGUMENT","limit must be 1..1000 and offset nonnegative")
    clauses, params = [], []
    for word in query.split():
        escaped=word.replace("\\","\\\\").replace("%","\\%").replace("_","\\_")
        clauses.append("(name LIKE ? ESCAPE '\\' OR path LIKE ? ESCAPE '\\')");params.extend(["%"+escaped+"%"]*2)
    if kind:clauses.append("kind=?");params.append(kind)
    where=" WHERE "+" AND ".join(clauses) if clauses else ""
    with database() as db:
        total=db.execute("SELECT COUNT(*) FROM assets"+where,params).fetchone()[0]
        rows=db.execute("SELECT * FROM assets"+where+" ORDER BY name COLLATE NOCASE,path LIMIT ? OFFSET ?",params+[limit,offset]).fetchall()
    return {"total":total,"offset":offset,"resources":[dict(r) for r in rows]}

def get(resource):
    with database() as db: row=db.execute("SELECT * FROM assets WHERE id=?",(resource,)).fetchone()
    if row is None: raise AgentError("ASSET_NOT_FOUND","Unknown asset ID; index and search first")
    result=dict(row);path=Path(result["path"])
    if not path.is_file(): raise AgentError("ASSET_MISSING","Indexed resource no longer exists",result)
    stat=path.stat();result["changed_since_index"]=stat.st_mtime_ns!=result["mtime_ns"] or stat.st_size!=result["bytes"]
    return result
