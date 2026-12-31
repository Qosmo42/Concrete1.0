"""Restore engine (FR6, FR7).

Reverses the pipeline (3.3.3): read the manifest, fetch the chunks, unwrap the data
key through KMS, verify the GCM tag, decompress, compare SHA-256 with the manifest,
reassemble the file and compare the whole-file hash. Any mismatch aborts that file
and is reported, so silent corruption cannot pass.

Features: whole job / folder / single file, any retained point in time, fall-back to
the DR-region replica, Glacier / Deep Archive thaw requests, database restore.
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath

from ..constants import (
    ARCHIVAL_CLASSES,
    GLACIER,
    GLACIER_EXPEDITED_SECONDS,
    RETRIEVAL_DELAY_SECONDS,
)
from ..crypto.envelope import open_chunk
from ..errors import (
    AccessDenied,
    ArchivedObject,
    IntegrityError,
    KeyDisabled,
    NoSuchKey,
    ServiceUnavailable,
    SnapthyrError,
)
from ..runtime import Runtime
from ..storage.base import ObjectStore
from . import manifest as mf
from .dbdump import load_database

log = logging.getLogger("snapthyr.restore")


@dataclass
class RestoreResult:
    event_id: int
    job_id: int
    status: str = "running"  # success | partial | failed | pending_thaw
    files_restored: int = 0
    files_failed: int = 0
    bytes_restored: int = 0
    verified: bool = False
    seconds: float = 0.0
    used_replica: bool = False
    needs_thaw: list = field(default_factory=list)
    thaw_eta_seconds: int = 0
    failures: list = field(default_factory=list)
    restored: list = field(default_factory=list)
    message: str = ""

    @property
    def ok(self) -> bool:
        return self.status == "success"


def _target_path(root: Path, logical: str) -> Path:
    """Map a logical manifest path onto the restore target, refusing path traversal."""
    p = PurePosixPath(logical.replace("\\", "/"))
    if (
        not p.parts
        or p.is_absolute()
        or ".." in p.parts
        or any(":" in x for x in p.parts)
        or "\\" in logical
    ):
        raise ValueError("Unsafe manifest path")
    if os.name == "nt" and any(
        x.endswith((".", " ")) or getattr(os.path, "isreserved", lambda _x: False)(x) for x in p.parts
    ):
        raise ValueError("Unsafe manifest path")
    parts = [x for x in p.parts if x not in ("/", "\\") and not x.endswith(":") and x not in ("..", ".")]
    out = root.joinpath(*parts)
    if root.resolve() not in out.resolve().parents:
        raise ValueError(f"unsafe path in manifest: {logical}")
    return out


class RestoreEngine:
    def __init__(self, rt: Runtime, role: str = "restore"):
        self.rt, self.role = rt, role
        self.cat = rt.catalog

    # --------------------------------------------------------- restore points
    def resolve_job(self, source: str | int, job_id: int | None = None, at: str | None = None):
        src = self.cat.source(source)
        if not src:
            raise SnapthyrError(f"unknown source {source}")
        if job_id:
            job = self.cat.job(job_id)
        elif at:
            job = self.cat.job_at(src["id"], at)
        else:
            job = self.cat.last_job(src["id"])
        if (
            not job
            or job["manifest_key"] is None
            or job["expired"]
            or job["status"] != "success"
            or src["id"] != job["source_id"]
        ):
            raise SnapthyrError("no matching restore point")
        return src, job

    # ------------------------------------------------------------------ reads
    def _stores(self, prefer_replica: bool) -> list[ObjectStore]:
        p, r = self.rt.primary(self.role), self.rt.replica(self.role)
        return [r, p] if prefer_replica else [p, r]

    def _get(self, key: str, stores: list[ObjectStore], res: RestoreResult) -> bytes:
        last: Exception | None = None
        for s in stores:
            try:
                data = s.get_object(key)
                if s.region == self.rt.cfg.dr_region:
                    res.used_replica = True
                return data
            except ArchivedObject:
                raise
            except (ServiceUnavailable, NoSuchKey, AccessDenied) as e:
                last = e
                log.warning("read %s from %s failed: %s", key, s.region, e)
        raise last or NoSuchKey(key)

    def load_manifest(
        self, key: str, stores: list[ObjectStore] | None = None, res: RestoreResult | None = None
    ) -> dict:
        """Read and decrypt a manifest from S3 alone (no catalogue needed)."""
        res = res or RestoreResult(0, 0)
        blob = self._get(key, stores or self._stores(False), res)
        payload, _ = mf.unpack(mf.MAGIC_MANIFEST, blob, self.rt.kms, self.role)
        return json.loads(payload)

    # -------------------------------------------------------------- thawing
    def thaw(
        self,
        source: str | int,
        job_id: int | None = None,
        tier: str = "Standard",
        days: int = 7,
        paths: list[str] | None = None,
        replica_only: bool = False,
    ) -> dict:
        """Request retrieval of archived chunks in advance of a planned restore."""
        src, job = self.resolve_job(source, job_id)
        keys = self._chunk_keys(job, paths)
        store = self.rt.replica(self.role) if replica_only else self.rt.primary(self.role)
        requested, eta = 0, 0
        for k in sorted(keys):
            info = store.head_object(k)
            if info.storage_class in ARCHIVAL_CLASSES and not info.restore_ready:
                store.restore_object(k, days, tier)
                requested += 1
                d = (
                    GLACIER_EXPEDITED_SECONDS
                    if tier == "Expedited" and info.storage_class == GLACIER
                    else RETRIEVAL_DELAY_SECONDS[info.storage_class]
                )
                eta = max(eta, d)
        self.cat.audit(self.role, "restore.thaw", f"job={job['id']} requested={requested} tier={tier}")
        return {"job_id": job["id"], "objects_requested": requested, "eta_seconds": eta}

    def _chunk_keys(self, job, paths=None) -> set[str]:
        keys: set[str] = set()
        for r in self._select_files(job["id"], paths):
            for fp in json.loads(r["chunks"]):
                keys.add(self.cat.chunk(fp)["storage_key"])
        return keys

    def _select_files(self, job_id: int, paths: list[str] | None):
        if not paths:
            return self.cat.job_files(job_id)
        seen, out = set(), []
        for p in paths:
            for r in self.cat.job_files(job_id, p.replace("\\", "/")):
                if r["path"] not in seen:
                    seen.add(r["path"])
                    out.append(r)
        return out

    # ---------------------------------------------------------------- restore
    def restore(
        self,
        source: str | int,
        target: str | Path,
        job_id: int | None = None,
        at: str | None = None,
        paths: list[str] | None = None,
        requested_by: str = "cli",
        prefer_replica: bool = False,
        wait_thaw: bool = False,
        use_manifest: bool = True,
        replica_only: bool = False,
    ) -> RestoreResult:
        rt, cat = self.rt, self.cat
        src, job = self.resolve_job(source, job_id, at)
        root = Path(target)
        root.mkdir(parents=True, exist_ok=True, mode=0o700)
        if root.is_symlink() or getattr(root, "is_junction", lambda: False)() or any(root.iterdir()):
            raise ValueError("Restore requires an empty, unlinked directory")
        t0 = rt.clock.now()
        ev = cat.add_restore_event(
            job_id=job["id"],
            source_id=src["id"],
            requested_by=requested_by,
            scope=json.dumps(paths or ["*"]),
            target=str(root),
            status="running",
        )
        res = RestoreResult(ev, job["id"])
        stores = [rt.replica(self.role)] if replica_only else self._stores(prefer_replica)
        try:
            files, chunk_meta, wrapped = self._plan(job, paths, stores, res, use_manifest)
            if not files:
                raise SnapthyrError("No files matched this selection")
            if paths:
                for query in paths:
                    name = query.replace("\\", "/").rstrip("/")
                    if not any(f["path"] == name or f["path"].startswith(name + "/") for f in files):
                        raise SnapthyrError("One or more requested paths are missing")
            targets = {_target_path(root, f["path"]) for f in files}
            if len(targets) != len(files):
                raise IntegrityError("Duplicate destination names in this restore point")
            owners = {v["k"]: v.get("owner", src["id"]) for v in chunk_meta.values()}
            deks: dict[int, bytes] = {}

            def dek_for(job_key: int) -> bytes:
                if job_key not in deks:
                    ctx = {"job": job_key, "source": owners[job_key]}
                    deks[job_key] = rt.kms.decrypt(self.role, wrapped[job_key], ctx)
                return deks[job_key]

            for f in files:
                self._restore_file(f, root, chunk_meta, dek_for, stores, res, wait_thaw)
        except KeyDisabled as e:
            res.status, res.message = "failed", f"KeyDisabled: {e}"
            rt.notifier.alert("critical", "security_event", f"Restore blocked: {e}")
        except Exception as e:
            res.status, res.message = "failed", f"{type(e).__name__}: {e}"
        res.seconds = (rt.clock.now() - t0).total_seconds()
        if res.status == "running":
            if res.needs_thaw and res.files_failed == 0 and not res.restored:
                res.status = "pending_thaw"
                # Leave an empty destination so a thaw can retry in place.
                for sub in sorted(root.rglob("*"), reverse=True):
                    if sub.is_dir() and not sub.is_symlink():
                        sub.rmdir()
            elif res.files_failed or res.needs_thaw:
                res.status = "partial"
            else:
                res.status = "success"
        res.verified = res.status == "success" and res.files_failed == 0
        cat.finish_restore_event(
            ev,
            files_restored=res.files_restored,
            files_failed=res.files_failed,
            bytes_restored=res.bytes_restored,
            verified=int(res.verified),
            status=res.status,
            detail=res.message or json.dumps(res.failures[:5]),
        )
        cat.audit(
            requested_by,
            "restore",
            f"job={job['id']} status={res.status} files={res.files_restored}",
        )
        if res.status in ("failed", "partial") and not res.needs_thaw:
            rt.notifier.alert(
                "warning",
                "restore_failed",
                f"Restore event {ev}: {res.message or str(len(res.failures)) + ' files failed verification'}",
            )
        return res

    def _plan(self, job, paths, stores, res, use_manifest):
        """Return (file rows, chunk metadata, wrapped keys) from the catalogue or the manifest."""
        if use_manifest or not self.cat.job_files(job["id"]):
            m = self.load_manifest(job["manifest_key"], stores, res)
            if m["job"]["id"] != job["id"] or m["job"]["source_id"] != job["source_id"]:
                raise IntegrityError("This manifest belongs to a different restore point")
            rows = m["files"]
            if paths:
                pp = [p.replace("\\", "/").rstrip("/") for p in paths]
                rows = [
                    r for r in rows if any(r["path"] == p or r["path"].startswith(p + "/") for p in pp)
                ]
            files = [dict(r) for r in rows]
            chunk_meta = {
                fp: {
                    "k": int(c["k"]),
                    "s": c["s"],
                    "n": c["n"],
                    "owner": c.get("owner", job["source_id"]),
                }
                for fp, c in m["chunks"].items()
            }
            wrapped = {int(k): base64.b64decode(v) for k, v in m["wrapped_keys"].items()}
            return files, chunk_meta, wrapped
        files = [
            {
                "path": r["path"],
                "size": r["size"],
                "mtime_ns": r["mtime_ns"],
                "mode": r["mode"],
                "sha256": r["sha256"],
                "chunks": json.loads(r["chunks"]),
            }
            for r in self._select_files(job["id"], paths)
        ]
        chunk_meta, wrapped = {}, {}
        for f in files:
            for fp in f["chunks"]:
                if fp not in chunk_meta:
                    c = self.cat.chunk(fp)
                    chunk_meta[fp] = {
                        "k": c["key_job_id"],
                        "s": c["storage_key"],
                        "n": c["raw_size"],
                        "owner": self.cat.job(c["key_job_id"])["source_id"],
                    }
                    if c["key_job_id"] not in wrapped:
                        wrapped[c["key_job_id"]] = bytes(self.cat.job(c["key_job_id"])["wrapped_key"])
        return files, chunk_meta, wrapped

    def _restore_file(self, f, root, chunk_meta, dek_for, stores, res: RestoreResult, wait_thaw: bool):
        dest = _target_path(root, f["path"])
        dest.parent.mkdir(parents=True, exist_ok=True)
        import uuid

        tmp = dest.with_name(".snapthyr-" + uuid.uuid4().hex)
        h = hashlib.sha256()
        try:
            with open(tmp, "xb") as out:
                for fp in f["chunks"]:
                    cm = chunk_meta[fp]
                    sealed = self._fetch(cm["s"], stores, res, wait_thaw)
                    data = open_chunk(sealed, dek_for(cm["k"]), fp)
                    h.update(data)
                    out.write(data)
                out.flush()
                os.fsync(out.fileno())
            if tmp.stat().st_size != f["size"]:
                raise IntegrityError("File size mismatch")
            if f.get("sha256") and h.hexdigest() != f["sha256"]:
                raise IntegrityError(f"whole-file SHA-256 mismatch for {f['path']}")
            if dest.exists() or dest.is_symlink():
                raise FileExistsError("Restore destination already exists")
            os.replace(tmp, dest)
            try:
                os.utime(dest, ns=(f["mtime_ns"], f["mtime_ns"]))
                os.chmod(dest, f.get("mode", 0o644) or 0o644)
            except OSError:
                pass
            res.files_restored += 1
            res.bytes_restored += f["size"]
            res.restored.append(str(dest))
        except ArchivedObject as e:
            tmp.unlink(missing_ok=True)
            res.needs_thaw.append(f["path"])
            self._request_thaw(f, chunk_meta, stores[0], res)
            log.info("deferred %s: %s", f["path"], e)
        except KeyDisabled:
            tmp.unlink(missing_ok=True)
            raise
        except Exception as e:
            tmp.unlink(missing_ok=True)
            res.files_failed += 1
            res.failures.append({"path": f["path"], "error": f"{type(e).__name__}: {e}"})

    def _fetch(self, key: str, stores, res, wait_thaw: bool) -> bytes:
        try:
            return self._get(key, stores, res)
        except ArchivedObject:
            if not wait_thaw:
                raise
            store = stores[0]
            store.restore_object(key)
            for _ in range(48 * 12):  # poll up to 48 h
                self.rt.clock.sleep(300)
                try:
                    return self._get(key, stores, res)
                except ArchivedObject:
                    continue
            raise

    def _request_thaw(self, f, chunk_meta, store, res):
        for fp in f["chunks"]:
            k = chunk_meta[fp]["s"]
            try:
                info = store.head_object(k)
                if info.storage_class in ARCHIVAL_CLASSES and not info.restore_ready:
                    store.restore_object(k)
                    res.thaw_eta_seconds = max(
                        res.thaw_eta_seconds, RETRIEVAL_DELAY_SECONDS[info.storage_class]
                    )
            except SnapthyrError:
                pass

    # --------------------------------------------------------------- database
    def restore_database(
        self,
        source: str | int,
        target_dir: str | Path,
        job_id: int | None = None,
        at: str | None = None,
        apply: bool = False,
        requested_by: str = "cli",
    ) -> RestoreResult:
        """Restore the database dump of a database source; optionally load it into the server."""
        src, job = self.resolve_job(source, job_id, at)
        if src["kind"] == "files":
            raise SnapthyrError(f"source '{src['name']}' is not a database source")
        res = self.restore(
            src["name"],
            target_dir,
            job_id=job["id"],
            paths=[f"__db__/{src['name']}"],
            requested_by=requested_by,
        )
        if apply and res.ok:
            dump = Path(res.restored[0])
            res.message = load_database(src["kind"], dump, json.loads(src["db_config"]))
        return res
