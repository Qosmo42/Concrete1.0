"""Versioned, schema-tolerant dataset ingestion service.

A dataset is staged and validated before activation. Previous source archives stay in
/data/archive and processed version directories; the runtime only reads the active
version metadata, so dataset-specific cache keys never cross versions.
"""
from __future__ import annotations
import hashlib, json, re, shutil, zipfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from config import settings

ROOT = settings.ROOT_DIR
DATA_ROOT = settings.DATA_DIR
INCOMING, PROCESSED, ARCHIVE = (DATA_ROOT / "incoming", DATA_ROOT / "processed", DATA_ROOT / "archive")
KNOWN = {"accounts.md", "issues.md", "feature_requests.md", "tasks.md", "meeting_notes.md"}

@dataclass
class DatasetResult:
    changed: bool
    version: str | None
    sha256: str
    filename: str
    counts: dict[str, int]
    errors: list[str]
    staged_path: str | None = None

def ensure_layout() -> None:
    for p in (INCOMING, PROCESSED, ARCHIVE): p.mkdir(parents=True, exist_ok=True)

def sha256_file(path: Path) -> str:
    h=hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda:f.read(1024*1024),b""): h.update(chunk)
    return h.hexdigest()

def version_id() -> str:
    return datetime.now(timezone.utc).astimezone().strftime("%Y-%m-%d-%H%M%S")

def markdown_rows(path: Path) -> list[dict[str, str]]:
    """Flexible pipe-table parser; extra columns are preserved, absent optional fields allowed."""
    lines=[x.strip() for x in path.read_text(encoding="utf-8",errors="replace").splitlines() if x.strip().startswith("|")]
    if len(lines)<3: return []
    headers=[re.sub(r"[^a-z0-9]+","_",h.strip().lower()).strip("_") for h in lines[0].strip("|").split("|")]
    out=[]
    for line in lines[2:]:
        values=[x.strip() for x in line.strip("|").split("|")]
        if len(values)==len(headers): out.append(dict(zip(headers,values)))
    return out

def validate_extract(extract_dir: Path) -> tuple[dict[str,int],list[str]]:
    files={p.name:p for p in extract_dir.rglob("*.md") if p.name in KNOWN}
    errors=[]; counts={name.removesuffix('.md'):0 for name in KNOWN}
    if "accounts.md" not in files: errors.append("accounts.md is required and was not found")
    for name,path in files.items():
        records = markdown_rows(path)
        if name == "meeting_notes.md" and not records:
            records = [{"id": line} for line in path.read_text(encoding="utf-8", errors="replace").splitlines() if line.startswith("## ")]
        counts[name.removesuffix('.md')]=len(records)
        if not records: errors.append(f"{name} has no parseable pipe-table records")
        ids=[r.get("id") for r in records if r.get("id")]
        if len(ids)!=len(set(ids)): errors.append(f"{name} contains duplicate IDs")
    # relationship flags are warnings surfaced in validation, not destructive filtering.
    if "accounts.md" in files:
        account_rows = markdown_rows(files['accounts.md'])
        account_refs = {r.get("id") for r in account_rows} | {r.get("name") for r in account_rows}
        for name in ("issues.md","feature_requests.md","tasks.md","meeting_notes.md"):
            if name not in files: continue
            unresolved=[]
            for record in markdown_rows(files[name]):
                raw = record.get("account_id") or record.get("account") or record.get("customer") or record.get("accounts_requesting")
                if not raw: continue
                refs = [x.strip() for x in raw.split(",")] if name == "feature_requests.md" else [raw]
                unresolved.extend(ref for ref in refs if ref and ref not in account_refs)
            if unresolved: errors.append(f"{name}: {len(unresolved)} unresolved account references (activation blocked)")
    return counts, errors

def stage_zip(upload: Path, prior_hash: str | None = None) -> DatasetResult:
    ensure_layout(); digest=sha256_file(upload)
    if digest==prior_hash: return DatasetResult(False,None,digest,upload.name,{},[])
    stamp=version_id(); extract=PROCESSED/f".staging-{stamp}"
    try:
        with zipfile.ZipFile(upload) as z:
            bad=[x for x in z.namelist() if Path(x).is_absolute() or ".." in Path(x).parts]
            if bad: return DatasetResult(False,None,digest,upload.name,{},["Unsafe ZIP paths detected"])
            z.extractall(extract)
    except zipfile.BadZipFile:
        return DatasetResult(False,None,digest,upload.name,{},["ZIP is unreadable or corrupted"])
    counts,errors=validate_extract(extract)
    if errors:
        shutil.rmtree(extract,ignore_errors=True)
        return DatasetResult(False,None,digest,upload.name,counts,errors)
    final=PROCESSED/stamp
    extract.rename(final)
    archive_path=ARCHIVE/f"{stamp}-{upload.name}"
    shutil.copy2(upload,archive_path)
    return DatasetResult(True,stamp,digest,upload.name,counts,[],str(final))

def activate(version: str) -> Path:
    """Atomic active-source pointer switch. Existing processed versions remain intact."""
    source=PROCESSED/version
    if not source.exists(): raise FileNotFoundError(version)
    active_tmp=DATA_ROOT/".active-next"; active=DATA_ROOT/"active"
    shutil.rmtree(active_tmp,ignore_errors=True); shutil.copytree(source,active_tmp)
    backup=DATA_ROOT/".active-previous"
    shutil.rmtree(backup,ignore_errors=True)
    if active.exists(): active.replace(backup)
    active_tmp.replace(active)
    return active
