"""The backup agent: scan -> chunk -> fingerprint -> deduplicate -> compress -> encrypt -> upload.

Workflow (3.3.2): the scheduler starts a run per policy; the agent scans the source and
compares file metadata with the last snapshot in the catalogue; if nothing changed the run
is logged and ends; otherwise changed files go through the pipeline and are uploaded over
TLS (multipart for large objects); the S3 checksum is compared with the local one; on a
mismatch the upload is retried up to three times and then an alert is raised; on success
the catalogue is updated, a copy is written to S3 and a notification is sent.

Backup kinds: ``full`` (read everything), ``incremental`` (changed since the previous
run) and ``differential`` (changed since the last full). Every manifest describes the
complete state of the source (a synthetic full), so a restore needs just one manifest.
"""

from __future__ import annotations

import base64
import hashlib
import logging
import shutil
import tempfile
import threading
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import timedelta
from pathlib import Path

from ..chunking import Chunker
from ..clock import iso, parse_iso
from ..constants import (
    ARCHIVE_PREFIX,
    CATALOG_PREFIX,
    CHUNK_PREFIX,
    MANIFEST_PREFIX,
    MULTIPART_PART_SIZE,
    MULTIPART_THRESHOLD,
    UPLOAD_RETRIES,
)
from ..crypto.envelope import fingerprint, protect_chunk
from ..errors import IntegrityError, ServiceUnavailable, SnapthyrError, UploadFailed
from ..runtime import Runtime
from ..storage.base import ObjectInfo, ObjectStore, b64_sha256, multipart_checksum
from . import manifest as mf
from .dbdump import dump_database
from .scanner import FileMeta, scan

log = logging.getLogger("snapthyr.backup")
TRANSIENT = (UploadFailed, ServiceUnavailable, IntegrityError, ConnectionError, TimeoutError)


@dataclass
class JobResult:
    job_id: int
    source: str
    kind: str
    status: str
    files_total: int = 0
    files_changed: int = 0
    bytes_source: int = 0  # logical size of the whole source
    bytes_read: int = 0  # bytes actually read (changed files)
    bytes_uploaded: int = 0  # sealed bytes sent to S3
    chunks_total: int = 0
    chunks_new: int = 0
    chunks_dedup: int = 0
    seconds: float = 0.0
    manifest_key: str | None = None
    message: str = ""
    classes: dict = field(default_factory=dict)

    @property
    def ok(self) -> bool:
        return self.status == "success"


class BackupAgent:
    def __init__(self, rt: Runtime, workers: int = 4, chunker: Chunker | None = None):
        self.rt, self.workers = rt, workers
        cfg = rt.cfg
        self.chunker = chunker or Chunker(cfg.chunk_min, cfg.chunk_avg, cfg.chunk_max)
        self.cat = rt.catalog

    # ----------------------------------------------------------------- upload
    def upload_verified(
        self, store: ObjectStore, key: str, sealed: bytes, metadata: dict | None = None
    ) -> ObjectInfo:
        """Upload, compare S3's checksum with ours, retry up to three times, then raise."""
        multipart = len(sealed) > MULTIPART_THRESHOLD
        local = multipart_checksum(sealed, MULTIPART_PART_SIZE) if multipart else b64_sha256(sealed)
        last: Exception | None = None
        for attempt in range(UPLOAD_RETRIES + 1):
            try:
                info = (
                    store.put_multipart(key, sealed, part_size=MULTIPART_PART_SIZE, metadata=metadata)
                    if multipart
                    else store.put_object(key, sealed, metadata=metadata)
                )
                if info.checksum_sha256 != local:
                    raise IntegrityError(f"checksum mismatch uploading {key}")
                return info
            except TRANSIENT as e:
                last = e
                log.warning(
                    "upload %s attempt %d/%d failed: %s", key, attempt + 1, UPLOAD_RETRIES + 1, e
                )
                self.rt.clock.sleep(min(2**attempt, 8) * 0.01 if self.rt.local else min(2**attempt, 30))
        raise UploadFailed(f"upload of {key} failed after {UPLOAD_RETRIES} retries: {last}")

    # -------------------------------------------------------------------- run
    def decide_kind(self, source, policy) -> str:
        last_full = self.cat.last_job(source["id"], "full")
        if not last_full:
            return "full"
        full_every = policy["full_every_days"] if policy else 7
        if full_every and (self.rt.clock.now() - parse_iso(last_full["finished_at"])) >= timedelta(
            days=full_every
        ):
            return "full"
        return "incremental"

    def run(self, source_name: str, kind: str | None = None, raise_on_error: bool = False) -> JobResult:
        cat, rt = self.cat, self.rt
        src = cat.source(source_name)
        if not src:
            raise SnapthyrError(f"unknown source: {source_name}")
        policy = cat.policy(src["policy_id"]) if src["policy_id"] else None
        explicit_full = kind == "full"
        kind = kind or self.decide_kind(src, policy)
        if kind not in ("full", "incremental", "differential"):
            raise ValueError(f"bad backup kind {kind}")
        t0 = rt.clock.now()
        job_id = cat.start_job(src["id"], kind)
        res = JobResult(job_id, src["name"], kind, "running")
        tmp = Path(tempfile.mkdtemp(prefix="snapthyr-"))
        try:
            self._run(src, policy, kind, job_id, res, tmp, explicit_full)
            # A failed catalogue copy must not hide a previous usable point.
            self.apply_retention(src, policy)
            try:
                self.write_catalog_copy(rt.primary("backup"), job_id)
                cat.save_setting("catalog_copy_error", "")
            except Exception as exc:
                # The data and manifest have already committed. Keep this point usable.
                cat.save_setting("catalog_copy_error", str(job_id))
                res.message = "Restore point retained. Catalogue copy failed. Run another backup."
                rt.notifier.alert(
                    "critical", "catalog_copy", f"Job {job_id}: {res.message} ({type(exc).__name__})"
                )
            outcome = (
                res.message
                or f"{res.files_changed}/{res.files_total} files changed, {res.bytes_uploaded} bytes uploaded"
            )
            cat.audit(
                "agent",
                "backup.ok" if res.manifest_key else "backup.nochange",
                f"job={job_id} source={src['name']} kind={kind} {outcome}",
            )
            rt.notifier.alert(
                "info", "job_ok", f"Backup #{job_id} of {src['name']} completed. {outcome}"
            )
            if rt.cfg.database_url:
                from ..sqlsync import sync_to_sql

                try:
                    sync_to_sql(cat, rt.cfg.database_url)
                except Exception as exc:
                    rt.notifier.alert(
                        "warning", "catalog_sync", f"SQL mirror unavailable ({type(exc).__name__})"
                    )
        except Exception as e:
            res.status, res.message = "failed", f"{type(e).__name__}: {e}"
            cat.finish_job(job_id, "failed", error=res.message)
            sev = "critical"
            rt.notifier.alert(
                sev, "job_failed", f"Backup job {job_id} of '{src['name']}' failed: {res.message}"
            )
            cat.audit("agent", "backup.failed", f"job={job_id} {res.message}")
            if raise_on_error:
                raise
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        res.seconds = (rt.clock.now() - t0).total_seconds()
        return res

    def _run(self, src, policy, kind, job_id, res: JobResult, tmp: Path, explicit_full: bool) -> None:
        import json

        cat, rt = self.cat, self.rt
        store = rt.primary("backup")
        # 1) scan the source
        excludes = json.loads(src["excludes"]) + rt.cfg.exclude_patterns
        files: list[FileMeta] = []
        if src["kind"] == "files" and not json.loads(src["paths"]):
            raise ValueError("One-time upload. Submit the files again as a new upload.")
        if src["kind"] == "files":
            files = list(
                scan(
                    json.loads(src["paths"]),
                    [] if src["hostname"] == "Browser upload" else excludes,
                )
            )
        else:
            files = list(scan(json.loads(src["paths"]), excludes)) if json.loads(src["paths"]) else []
            files.append(dump_database(src["name"], src["kind"], json.loads(src["db_config"]), tmp))
        res.files_total = len(files)
        res.bytes_source = sum(f.size for f in files)

        # 2) compare with the last snapshot stored in the catalogue
        base = None
        if kind == "incremental":
            base = cat.last_job(src["id"])
        elif kind == "differential":
            base = cat.last_job(src["id"], "full")
        prefix = ARCHIVE_PREFIX if policy and policy["tier"] == 3 else ""
        # Keep newly protected data hot. Each 60-day generation has its own
        # object keys, so earlier manifests keep pointing to the right bytes.
        generation = str(int(rt.clock.now().timestamp() // (60 * 86400)))
        domain = ("a" if prefix else "h") + generation
        if base and (
            base["manifest_key"].startswith(ARCHIVE_PREFIX) != bool(prefix)
            or int(parse_iso(base["started_at"]).timestamp() // (60 * 86400)) != int(generation)
        ):
            base = None
        prev = {r["path"]: r for r in cat.job_files(base["id"])} if base else {}
        last_ok = cat.last_job(src["id"])
        if not files:
            raise SnapthyrError(
                "Source is empty. Check the mount and exclusions. Previous restore points remain available."
            )
        if last_ok and last_ok["files_total"] >= 10 and not explicit_full:
            old_names = {row["path"] for row in cat.job_files(last_ok["id"])}
            missing = old_names.difference(f.path for f in files)
            if len(missing) * 2 >= len(old_names):
                raise SnapthyrError(
                    f"{len(missing)} of {len(old_names)} paths disappeared. Check the source. Run a manual full backup only if intended."
                )
        compared = 0
        changed, unchanged = [], []
        for f in files:
            p = prev.get(f.path)
            if (
                kind != "full"
                and p is not None
                and p["size"] == f.size
                and p["mtime_ns"] == f.mtime_ns
                and p["mode"] == f.mode
            ):
                # A sync client can preserve size and timestamps across an edit.
                from ..util import sha256_file

                compared += f.size
                if p["sha256"] == sha256_file(f.abspath):
                    for fp in json.loads(p["chunks"]):
                        row = cat.chunk(fp)
                        if row is None or row["suspect"]:
                            raise IntegrityError(
                                "Missing or suspect chunk. Verify and repair the previous point."
                            )
                    unchanged.append((f, p))
                    continue
            changed.append(f)
        res.files_changed = len(changed)
        res.bytes_read = compared

        def check_stable():
            if src["kind"] != "files":
                return
            current = list(
                scan(json.loads(src["paths"]), [] if src["hostname"] == "Browser upload" else excludes)
            )
            if current != files:
                raise SnapthyrError("Source changed during backup. Retry when stable.")

        if (
            not changed
            and kind != "full"
            and last_ok
            and base
            and last_ok["id"] == base["id"]
            and len(prev) == len(files)
        ):
            check_stable()
            res.status, res.message = "success", "no changes since last snapshot"
            cat.finish_job(
                job_id,
                "success",
                files_total=res.files_total,
                files_changed=0,
                bytes_source=res.bytes_source,
                bytes_read=compared,
                error="no changes",
            )
            return

        # 3) per-job data key (envelope encryption)
        ctx = {"job": job_id, "source": src["id"]}
        dk = rt.kms.generate_data_key("backup", ctx)
        cat.update_job(job_id, key_id=dk.key_id, wrapped_key=dk.wrapped)
        prefix = ARCHIVE_PREFIX if (policy and policy["tier"] == 3) else ""

        # 4) pipeline
        lock = threading.Lock()
        inflight: dict[str, int] = {}
        late_bumps: list[str] = []
        futures: list[Future] = []
        sem = threading.BoundedSemaphore(self.workers * 2)
        stats = {"new": 0, "dedup": 0, "total": 0, "uploaded": 0, "read": compared}

        def do_upload(digest: str, sealed: bytes, raw: int, key: str) -> None:
            try:
                self.upload_verified(store, key, sealed, {"fp": digest})
                cat.add_chunk(digest, key, len(sealed), raw, job_id)
                with lock:
                    stats["uploaded"] += len(sealed)
            finally:
                sem.release()

        pool = ThreadPoolExecutor(max_workers=self.workers)
        entries: list[dict] = []
        chunk_info: dict[str, dict] = {}
        try:
            for f in changed:
                h = hashlib.sha256()
                fps: list[str] = []
                with open(f.abspath, "rb") as fh:
                    for chunk in self.chunker.stream(fh):
                        h.update(chunk)
                        digest = fingerprint(chunk) + "." + domain
                        fps.append(digest)
                        stats["total"] += 1
                        stats["read"] += len(chunk)
                        existing = cat.chunk(digest)
                        if existing is not None and existing["suspect"]:
                            raise IntegrityError(
                                "Suspect chunk. Verify and repair from the replica first."
                            )
                        if existing is not None:
                            cat.bump_chunk(digest)
                            stats["dedup"] += 1
                            chunk_info[digest] = {
                                "k": existing["key_job_id"],
                                "s": existing["storage_key"],
                                "n": existing["raw_size"],
                            }
                            continue
                        if digest in inflight:
                            late_bumps.append(digest)
                            stats["dedup"] += 1
                            continue
                        _, sealed = protect_chunk(chunk, dk.plaintext, digest)
                        key = f"{prefix}{CHUNK_PREFIX}{digest[:2]}/{digest}"
                        inflight[digest] = len(chunk)
                        chunk_info[digest] = {"k": job_id, "s": key, "n": len(chunk)}
                        stats["new"] += 1
                        sem.acquire()
                        futures.append(pool.submit(do_upload, digest, sealed, len(chunk), key))
                        for fu in [x for x in futures if x.done()]:
                            fu.result()
                            futures.remove(fu)
                if not f.path.startswith("__db__/"):
                    st = Path(f.abspath).stat()
                    if st.st_size != f.size or st.st_mtime_ns != f.mtime_ns:
                        raise SnapthyrError(f"File changed during backup: {f.path}. Retry when stable.")
                entries.append(
                    {
                        "path": f.path,
                        "size": f.size,
                        "mtime_ns": f.mtime_ns,
                        "mode": f.mode,
                        "sha256": h.hexdigest(),
                        "chunks": fps,
                        "changed": 1,
                    }
                )
            for fu in futures:
                fu.result()  # propagate upload failures
        finally:
            pool.shutdown(wait=True)
        for d in late_bumps:
            cat.bump_chunk(d)
        # 5) unchanged files keep the chunk lists of the previous snapshot
        wrapped_keys: dict[str, str] = {str(job_id): base64.b64encode(dk.wrapped).decode()}
        for f, p in unchanged:
            fps = json.loads(p["chunks"])
            entries.append(
                {
                    "path": f.path,
                    "size": f.size,
                    "mtime_ns": f.mtime_ns,
                    "mode": f.mode,
                    "sha256": p["sha256"],
                    "chunks": fps,
                    "changed": 0,
                }
            )
        for e in entries:
            for fp in e["chunks"]:
                if fp not in chunk_info:
                    row = cat.chunk(fp)
                    chunk_info[fp] = {
                        "k": row["key_job_id"],
                        "s": row["storage_key"],
                        "n": row["raw_size"],
                    }
        for ci in chunk_info.values():
            kj = str(ci["k"])
            ci["owner"] = cat.job(int(kj))["source_id"]
            if kj not in wrapped_keys:
                wrapped_keys[kj] = base64.b64encode(cat.job(int(kj))["wrapped_key"]).decode()
        if kind == "differential" or kind == "incremental":
            # carried-over chunks also gain a reference from this snapshot
            for e in entries:
                if not e["changed"]:
                    for fp in e["chunks"]:
                        cat.bump_chunk(fp)
        entries.sort(key=lambda e: e["path"])
        for e in entries:
            if "sha256" not in e:
                e["sha256"] = None

        check_stable()
        # 6) manifest (encrypted) and catalogue entries
        meta = {
            "id": job_id,
            "source": src["name"],
            "source_id": src["id"],
            "kind": kind,
            "base_job": base["id"] if base else None,
            "created": cat.now(),
        }
        blob = mf.pack(
            mf.MAGIC_MANIFEST,
            mf.build_manifest(meta, entries, chunk_info, wrapped_keys, dk.key_id),
            dk,
            ctx,
        )
        mkey = f"{ARCHIVE_PREFIX if prefix else ''}{MANIFEST_PREFIX}{src['id']}/{job_id:08d}.cbm"
        info = self.upload_verified(store, mkey, blob, {"job": str(job_id)})
        cat.add_job_files(job_id, entries)
        cat.finish_job(
            job_id,
            "success",
            files_total=res.files_total,
            files_changed=res.files_changed,
            bytes_source=res.bytes_source,
            bytes_read=stats["read"],
            bytes_uploaded=stats["uploaded"] + len(blob),
            chunks_total=stats["total"],
            chunks_new=stats["new"],
            chunks_dedup=stats["dedup"],
            manifest_key=mkey,
            manifest_version=info.version_id,
        )
        res.status, res.manifest_key = "success", mkey
        res.bytes_read, res.bytes_uploaded = stats["read"], stats["uploaded"] + len(blob)
        res.chunks_total, res.chunks_new, res.chunks_dedup = (
            stats["total"],
            stats["new"],
            stats["dedup"],
        )

    # ---------------------------------------------------------- catalogue copy
    def write_catalog_copy(self, store: ObjectStore, job_id: int) -> str:
        dk = self.rt.kms.generate_data_key("backup", {"catalog": job_id})
        key = f"{CATALOG_PREFIX}latest.cbc"
        blob = mf.pack(mf.MAGIC_CATALOG, self.cat.snapshot_bytes(), dk, {"catalog": job_id})
        self.upload_verified(store, key, blob, {"job": str(job_id)})
        return key

    # --------------------------------------------------------------- retention
    def apply_retention(self, src, policy) -> int:
        """Expire restore points older than the policy retention; release their chunk references."""
        if not policy:
            return 0
        import json

        cutoff = iso(self.rt.clock.now() - timedelta(days=policy["retention_days"]))
        n = 0
        newest = self.cat.last_job(src["id"])
        for j in self.cat.q(
            "SELECT id FROM backup_jobs WHERE source_id=? AND status='success' AND expired=0 "
            "AND manifest_key IS NOT NULL AND finished_at<?",
            (src["id"], cutoff),
        ):
            if newest and j["id"] == newest["id"]:
                continue  # always keep the newest restore point
            for r in self.cat.job_files(j["id"]):
                for fp in json.loads(r["chunks"]):
                    self.cat.x(
                        "UPDATE chunks SET ref_count=MAX(ref_count-1,0) WHERE fingerprint=?", (fp,)
                    )
            self.cat.x("UPDATE backup_jobs SET expired=1 WHERE id=?", (j["id"],))
            n += 1
        return n
