"""Full-site backups: export, import (restore) and automatic backups (v9.3).

A backup is ONE .zip file:
    manifest.json   app version, schema version, date, row counts, SHA-256 of every file
    svt_ai.db       consistent, verified copy of the SQLite database (online-backup API)
    uploads/...     course PDFs, videos, photos, message files... (optional)

Restoring is the only destructive operation of the admin, so it is guarded:
* the archive is fully checked BEFORE anything is touched (zip structure, no "../" paths,
  manifest, SHA-256 of every file, SQLite integrity_check, schema not newer than this app);
* a complete safety backup of the CURRENT site is taken first (kind "avant-restauration");
* the database content is replaced through SQLite's online-backup API (no file swapping while
  the server holds connections), then pending migrations run (an older backup is upgraded);
* uploaded files are restored on top of the existing ones (nothing else is deleted).
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import shutil
import sqlite3
import tempfile
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from flask import current_app

from ..config import BASE_DIR
from ..extensions import db
from ..models import Setting

log = logging.getLogger(__name__)

APP_VERSION = "13.0"   # v13 (was left at 9.3 since v9.3)
NAME_RE = re.compile(r"^svt-ai-(?P<kind>manuel|auto|avant-restauration|importe)-(?P<ts>\d{8}-\d{6})(?:-[a-z0-9]{4})?\.zip$")
LEGACY_RE = re.compile(r"^[\w.-]+\.db$")
MAX_RESTORE_BYTES = 4 * 1024 ** 3          # 4 GB uncompressed, protects against zip bombs
SETTINGS_KEY = "backup:settings"
LAST_AUTO_KEY = "backup:last_auto"
DEFAULTS = {"auto": True, "every_hours": 24, "keep": 7, "include_files": True}


class BackupError(ValueError):
    pass


# --------------------------------------------------------------------------- paths
def folder() -> Path:
    path = Path(current_app.config.get("BACKUP_DIR") or (BASE_DIR / "database" / "backups"))
    path.mkdir(parents=True, exist_ok=True)
    return path


def db_path() -> str:
    url = current_app.config["SQLALCHEMY_DATABASE_URI"]
    if not url.startswith("sqlite:///") or ":memory:" in url:
        raise BackupError("Les sauvegardes intégrées fonctionnent avec SQLite uniquement.")
    return url[len("sqlite:///"):]


def available() -> bool:
    try:
        db_path()
        return True
    except BackupError:
        return False


def settings() -> dict:
    try:
        stored = json.loads(Setting.get(SETTINGS_KEY, "{}") or "{}")
    except ValueError:
        stored = {}
    return {**DEFAULTS, **{k: v for k, v in stored.items() if k in DEFAULTS}}


def save_settings(data: dict) -> dict:
    cur = settings()
    if "auto" in data:
        cur["auto"] = bool(data["auto"])
    if "include_files" in data:
        cur["include_files"] = bool(data["include_files"])
    if "every_hours" in data:
        cur["every_hours"] = min(max(int(data["every_hours"]), 1), 24 * 30)
    if "keep" in data:
        cur["keep"] = min(max(int(data["keep"]), 1), 60)
    Setting.put(SETTINGS_KEY, json.dumps(cur))
    return cur


def _safe(name: str) -> Path:
    """A backup file name coming from the browser -> path inside the backup folder, or error."""
    if not (NAME_RE.match(name) or LEGACY_RE.match(name)) or "/" in name or "\\" in name:
        raise BackupError("Nom de sauvegarde invalide.")
    path = folder() / name
    if not path.is_file():
        raise BackupError("Sauvegarde introuvable.")
    return path


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def _dir_size(path: Path) -> int:
    return sum(p.stat().st_size for p in path.rglob("*") if p.is_file()) if path.is_dir() else 0


# --------------------------------------------------------------------------- list
def _describe(path: Path) -> dict:
    st = path.stat()
    m = NAME_RE.match(path.name)
    info = {"name": path.name, "size": st.st_size, "created_at": datetime.fromtimestamp(st.st_mtime, timezone.utc).isoformat(),
            "kind": m.group("kind") if m else "migration", "format": "zip" if path.suffix == ".zip" else "db",
            "files": None, "label": "", "schema": None, "app_version": None, "restorable": path.suffix == ".zip"}
    if path.suffix == ".zip":
        try:
            with zipfile.ZipFile(path) as z:
                manifest = json.loads(z.read("manifest.json"))
            info.update(files=manifest.get("file_count"), label=manifest.get("label", ""), schema=manifest.get("schema"),
                        app_version=manifest.get("app_version"), created_at=manifest.get("created_at", info["created_at"]),
                        rows=manifest.get("rows", {}))
        except (zipfile.BadZipFile, KeyError, ValueError):
            info.update(restorable=False, label="Archive illisible")
    return info


def list_backups() -> list[dict]:
    items = [_describe(p) for p in folder().iterdir() if p.is_file() and (p.suffix in (".zip", ".db"))]
    return sorted(items, key=lambda x: x["created_at"], reverse=True)


# --------------------------------------------------------------------------- create
def create(kind: str = "manuel", include_files: bool = True, label: str = "", user=None) -> dict:
    from .. import migrations
    src = db_path()
    stamp = datetime.now()
    name = f"svt-ai-{kind}-{stamp:%Y%m%d-%H%M%S}.zip"
    target = folder() / name
    if target.exists():
        name = f"svt-ai-{kind}-{stamp:%Y%m%d-%H%M%S}-{os.urandom(2).hex()}.zip"
        target = folder() / name
    uploads = Path(current_app.config["UPLOAD_DIR"])
    db.session.commit()                       # nothing pending in this request's transaction
    with tempfile.TemporaryDirectory() as tmp:
        copy = Path(tmp) / "svt_ai.db"
        migrations.make_verified_backup(src, copy)        # consistent + integrity-checked
        con = sqlite3.connect(copy)
        try:
            rows = migrations._row_counts(con)
            schema = con.execute("SELECT value FROM schema_meta WHERE key='version'").fetchone()
        except sqlite3.Error:
            rows, schema = {}, None
        finally:
            con.close()
        files, hashes = [], {"svt_ai.db": _sha256(copy)}
        if include_files and uploads.is_dir():
            for p in sorted(uploads.rglob("*")):
                if p.is_file() and not p.is_symlink():
                    rel = p.relative_to(uploads).as_posix()
                    files.append((p, f"uploads/{rel}"))
        manifest = {"format": "svt-ai-backup", "version": 1, "app_version": APP_VERSION,
                    "schema": int(schema[0]) if schema else None, "created_at": datetime.now(timezone.utc).isoformat(),
                    "kind": kind, "label": str(label or "")[:120], "include_files": bool(include_files),
                    "file_count": len(files), "rows": rows,
                    "created_by": getattr(user, "username", None)}
        partial = target.with_suffix(".part")
        try:
            with zipfile.ZipFile(partial, "w", zipfile.ZIP_DEFLATED, allowZip64=True) as z:
                z.write(copy, "svt_ai.db")
                for p, arc in files:
                    # already-compressed media are stored as is (faster, same size)
                    ctype = zipfile.ZIP_STORED if p.suffix.lower() in (".mp4", ".webm", ".jpg", ".jpeg", ".png", ".webp", ".pdf", ".zip") else zipfile.ZIP_DEFLATED
                    z.write(p, arc, compress_type=ctype)
                    hashes[arc] = _sha256(p)
                manifest["sha256"] = hashes
                z.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=1))
            os.replace(partial, target)
        finally:
            if partial.exists():
                partial.unlink()
    log.info("Backup created: %s (%d files)", target, len(files))
    return _describe(target)


def prune(keep: int, kind: str = "auto") -> int:
    olds = [b for b in list_backups() if b["kind"] == kind][keep:]
    for b in olds:
        (folder() / b["name"]).unlink(missing_ok=True)
    return len(olds)


def delete(name: str) -> None:
    _safe(name).unlink()


def path_for_download(name: str) -> Path:
    return _safe(name)


# --------------------------------------------------------------------------- verify + restore
def verify(archive: Path) -> dict:
    """Check everything without touching the site. Returns the manifest."""
    from .. import migrations
    try:
        z = zipfile.ZipFile(archive)
    except zipfile.BadZipFile:
        raise BackupError("Ce fichier n’est pas une archive .zip valide.")
    with z:
        names = z.namelist()
        if "manifest.json" not in names or "svt_ai.db" not in names:
            raise BackupError("Ce n’est pas une sauvegarde Ilmova (ou SVT AI) (manifest.json ou svt_ai.db manquant).")
        try:
            manifest = json.loads(z.read("manifest.json"))
        except ValueError:
            raise BackupError("manifest.json illisible.")
        if manifest.get("format") != "svt-ai-backup":
            raise BackupError("Format de sauvegarde inconnu.")
        total = 0
        for info in z.infolist():
            n = info.filename
            if n.startswith("/") or ".." in Path(n).parts or "\\" in n or (n not in ("manifest.json", "svt_ai.db") and not n.startswith("uploads/")):
                raise BackupError(f"Chemin interdit dans l’archive : {n}")
            total += info.file_size
        if total > MAX_RESTORE_BYTES:
            raise BackupError("Archive trop volumineuse une fois décompressée.")
        hashes = manifest.get("sha256") or {}
        with tempfile.TemporaryDirectory() as tmp:
            dbfile = Path(tmp) / "check.db"
            with z.open("svt_ai.db") as src, open(dbfile, "wb") as dst:
                shutil.copyfileobj(src, dst)
            if hashes.get("svt_ai.db") and _sha256(dbfile) != hashes["svt_ai.db"]:
                raise BackupError("La base de données de l’archive est corrompue (empreinte SHA-256 différente).")
            con = sqlite3.connect(f"file:{dbfile}?mode=ro", uri=True)
            try:
                if con.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                    raise BackupError("La base de données de l’archive est endommagée (integrity_check).")
                if not con.execute("SELECT 1 FROM sqlite_master WHERE name='user'").fetchone():
                    raise BackupError("La base de l’archive ne contient pas de comptes : sauvegarde invalide.")
                row = con.execute("SELECT value FROM schema_meta WHERE key='version'").fetchone() if \
                    con.execute("SELECT 1 FROM sqlite_master WHERE name='schema_meta'").fetchone() else None
                schema = int(row[0]) if row else 0
                admins = con.execute("SELECT COUNT(*) FROM user WHERE role='super_admin' AND is_active=1").fetchone()[0]
            except sqlite3.DatabaseError as exc:
                raise BackupError(f"Base de données illisible : {exc}")
            finally:
                con.close()
        if schema > migrations.LATEST:
            raise BackupError(f"Sauvegarde faite par une version plus récente (schéma v{schema} > v{migrations.LATEST}). "
                              "Mettez d’abord Ilmova à jour.")
        for n, digest in hashes.items():
            if n.startswith("uploads/") and n in names:
                h = hashlib.sha256()
                with z.open(n) as fh:
                    for block in iter(lambda: fh.read(1 << 20), b""):
                        h.update(block)
                if h.hexdigest() != digest:
                    raise BackupError(f"Fichier corrompu dans l’archive : {n}")
    manifest["schema"] = schema
    manifest["super_admins"] = admins
    return manifest


def restore(archive: Path, user=None) -> dict:
    from .. import migrations
    manifest = verify(archive)
    safety = create("avant-restauration", include_files=True, label="Automatique avant restauration", user=user)
    target_db = db_path()
    uploads = Path(current_app.config["UPLOAD_DIR"])
    restored_files = 0
    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(archive) as z:
        dbfile = Path(tmp) / "restore.db"
        with z.open("svt_ai.db") as src, open(dbfile, "wb") as dst:
            shutil.copyfileobj(src, dst)
        db.session.remove()
        db.engine.dispose()
        src = sqlite3.connect(dbfile)
        dst = sqlite3.connect(target_db)
        try:
            src.backup(dst)                     # atomic page copy into the live database file
        finally:
            dst.close()
            src.close()
        for info in z.infolist():
            if not info.filename.startswith("uploads/") or info.is_dir():
                continue
            rel = Path(info.filename).relative_to("uploads")
            dest = (uploads / rel).resolve()
            if uploads.resolve() not in dest.parents:
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            with z.open(info) as s, open(dest, "wb") as d:
                shutil.copyfileobj(s, d)
            restored_files += 1
    applied = migrations.run()                  # an older backup is upgraded to this version
    from .retrieval import ensure_fts
    ensure_fts()
    from . import runtime_settings
    runtime_settings.apply(current_app._get_current_object())
    log.warning("Site restored from %s (migrations %s, %d files)", archive.name, applied, restored_files)
    return {"restored_files": restored_files, "migrations": applied, "safety_backup": safety["name"],
            "schema": manifest.get("schema"), "created_at": manifest.get("created_at")}


def store_upload(file_storage) -> Path:
    """Save an uploaded backup into the backup folder (as « importe »), after verification."""
    stamp = datetime.now()
    target = folder() / f"svt-ai-importe-{stamp:%Y%m%d-%H%M%S}.zip"
    partial = target.with_suffix(".part")
    file_storage.save(partial)
    try:
        verify(partial)
    except BackupError:
        partial.unlink(missing_ok=True)
        raise
    os.replace(partial, target)
    return target


# --------------------------------------------------------------------------- automatic
def run_auto(now: datetime | None = None) -> str | None:
    """Called by the scheduler. Creates a backup when the interval has passed, then prunes."""
    if not available():
        return None
    cfg = settings()
    if not cfg["auto"]:
        return None
    now = now or datetime.now(timezone.utc)
    last = Setting.get(LAST_AUTO_KEY, "")
    try:
        if last and (now - datetime.fromisoformat(last)).total_seconds() < cfg["every_hours"] * 3600:
            return None
    except ValueError:
        pass
    Setting.put(LAST_AUTO_KEY, now.isoformat())
    db.session.commit()
    info = create("auto", include_files=cfg["include_files"], label="Sauvegarde automatique")
    prune(cfg["keep"], "auto")
    return info["name"]


def status() -> dict:
    items = list_backups() if available() else []
    return {"available": available(), "settings": settings(), "last_auto": Setting.get(LAST_AUTO_KEY, "") or None,
            "backups": items, "total_size": sum(b["size"] for b in items),
            "db_size": os.path.getsize(db_path()) if available() and os.path.exists(db_path()) else 0,
            "uploads_size": _dir_size(Path(current_app.config["UPLOAD_DIR"])),
            "folder": str(folder()) if available() else None}
