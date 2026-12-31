"""Integrity verification (FR7) in the spirit of Provable Data Possession (Ateniese et al.).

* ``verify_sample``  - the weekly Lambda: re-read a random sample of chunks, check the
  GCM tag and SHA-256; flag and alert on failure; try to repair from the DR replica.
* ``verify_job``     - deep verification of every chunk of one backup.
Archived (Glacier / Deep Archive) objects cannot be read without a thaw, so they are
checked by HEAD (existence + size) only.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field

from ..constants import ARCHIVAL_CLASSES
from ..crypto.envelope import open_chunk
from ..errors import (
    ArchivedObject,
    IntegrityError,
    KeyDisabled,
    NoSuchKey,
    ServiceUnavailable,
    SnapthyrError,
)
from ..runtime import Runtime

log = logging.getLogger("snapthyr.verify")


@dataclass
class VerifyReport:
    checked: int = 0
    ok: int = 0
    skipped_archived: int = 0
    failed: list = field(default_factory=list)
    repaired: list = field(default_factory=list)

    @property
    def healthy(self) -> bool:
        return not self.failed and not self.skipped_archived


def _verify_rows(rt: Runtime, rows, role: str, repair: bool, replica_only: bool = False) -> VerifyReport:
    rep = VerifyReport()
    replica = rt.replica(role)
    store = replica if replica_only else rt.primary(role)
    deks: dict[int, bytes] = {}

    def dek(jid: int) -> bytes:
        if jid not in deks:
            j = rt.catalog.job(jid)
            deks[jid] = rt.kms.decrypt(
                role, bytes(j["wrapped_key"]), {"job": jid, "source": j["source_id"]}
            )
        return deks[jid]

    for c in rows:
        rep.checked += 1
        fp, key = c["fingerprint"], c["storage_key"]
        try:
            info = store.head_object(key)
            if info.size != c["size"]:
                raise IntegrityError("Object length mismatch")
            if info.storage_class in ARCHIVAL_CLASSES and not info.restore_ready:
                rep.skipped_archived += 1
                continue
            sealed = store.get_object(key)
            open_chunk(sealed, dek(c["key_job_id"]), fp)
            rep.ok += 1
        except ArchivedObject:
            rep.skipped_archived += 1
        except (IntegrityError, NoSuchKey) as e:
            rep.failed.append({"fingerprint": fp, "key": key, "error": f"{type(e).__name__}: {e}"})
            if not replica_only:
                rt.catalog.mark_suspect(fp)
            rt.notifier.alert(
                "critical",
                "integrity_failure",
                f"Chunk {fp[:12]} at {key} failed verification: {e}",
            )
            if repair and not replica_only and _repair(rt, c, replica, store, dek(c["key_job_id"])):
                rep.repaired.append(fp)
        except KeyDisabled as e:
            rep.failed.append({"fingerprint": fp, "key": key, "error": f"KeyDisabled: {e}"})
            break
        except ServiceUnavailable as e:
            rep.failed.append({"fingerprint": fp, "key": key, "error": f"ServiceUnavailable: {e}"})
    return rep


def _repair(rt, c, replica, store, dek) -> bool:
    """Replace a corrupted primary object with the verified replica copy (new object version)."""
    try:
        good = replica.get_object(c["storage_key"])
        open_chunk(good, dek, c["fingerprint"])
        rb = rt.primary("backup")
        from .backup import BackupAgent

        BackupAgent(rt).upload_verified(rb, c["storage_key"], good)
        rt.catalog.x("UPDATE chunks SET suspect=0 WHERE fingerprint=?", (c["fingerprint"],))
        rt.notifier.alert(
            "warning",
            "integrity_failure",
            f"Chunk {c['fingerprint'][:12]} repaired from DR replica",
        )
        return True
    except SnapthyrError:
        return False


def verify_sample(rt: Runtime, n: int = 25, role: str = "restore", repair: bool = True) -> VerifyReport:
    rep = _verify_rows(rt, rt.catalog.random_chunks(n), role, repair)
    rt.catalog.audit(
        role, "verify.sample", f"checked={rep.checked} ok={rep.ok} failed={len(rep.failed)}"
    )
    return rep


def _check_job(
    rt: Runtime, job_id: int, role: str = "restore", repair: bool = True, replica_only: bool = False
) -> VerifyReport:
    from .restore import RestoreEngine

    row = rt.catalog.job(job_id)
    if not row or row["expired"] or not row["manifest_key"] or row["status"] != "success":
        raise ValueError("Not a retained restore point")
    store = rt.replica(role) if replica_only else rt.primary(role)
    m = RestoreEngine(rt).load_manifest(row["manifest_key"], [store])
    if m["job"]["id"] != job_id or m["job"]["source_id"] != row["source_id"]:
        raise IntegrityError("Unexpected backup manifest")
    rows = []
    for fp, entry in m["chunks"].items():
        chunk = rt.catalog.chunk(fp)
        if not chunk or chunk["storage_key"] != entry["s"] or chunk["key_job_id"] != entry["k"]:
            raise IntegrityError("Catalogue and authenticated manifest disagree")
        rows.append(chunk)
    rep = _verify_rows(rt, rows, role, repair, replica_only)
    rt.catalog.audit(role, "verify.job", f"job={job_id} checked={rep.checked} failed={len(rep.failed)}")
    return rep


def verify_job(
    rt: Runtime, job_id: int, role: str = "restore", repair: bool = True, replica_only: bool = False
) -> VerifyReport:
    """Only a full read of the specific version and store earns a current receipt."""
    store = "replica" if replica_only else "primary"
    report = None
    try:
        report = _check_job(rt, job_id, role, repair, replica_only)
        return report
    finally:
        if rt.catalog.job(job_id):
            rt.catalog.x(
                "INSERT OR REPLACE INTO receipts VALUES (?,?,?,?,?,?)",
                (
                    job_id,
                    store,
                    rt.catalog.now(),
                    report.ok if report else 0,
                    report.skipped_archived if report else 0,
                    len(report.failed) if report else 1,
                ),
            )
