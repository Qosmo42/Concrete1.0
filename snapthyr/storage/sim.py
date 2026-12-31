"""Simulated two-region Amazon S3 (primary + DR) running entirely on local disk.

It reproduces the S3 behaviour that Snapthyr depends on, so that the whole system -
including ransomware tests, lifecycle tiering, replication and regional outage -
can be exercised without an AWS account:

* versioning (delete creates a delete marker, version ids are preserved by CRR)
* Object Lock: governance 30 d on every object, compliance on ``archive/``
* IAM identity policies + bucket policy evaluated with the real JSON documents
* SSE-KMS enforcement, TLS-only access, MFA for version deletion
* storage classes, lifecycle transitions / expiration, Glacier thaw (restore)
* asynchronous cross-region replication with replication-time tracking
* checksum on upload (single and multipart), failure / corruption injection
* region outage switch
"""

from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
import uuid
from datetime import timedelta
from pathlib import Path

from .. import iam
from ..clock import Clock, iso, parse_iso
from ..constants import (
    ARCHIVAL_CLASSES,
    ARCHIVE_PREFIX,
    DR_BUCKET,
    DR_REGION,
    EXPIRATION_DAYS,
    GLACIER,
    GLACIER_EXPEDITED_SECONDS,
    GOVERNANCE_RETENTION_DAYS,
    LIFECYCLE_TRANSITIONS,
    MULTIPART_PART_SIZE,
    NONCURRENT_EXPIRATION_DAYS,
    PRIMARY_BUCKET,
    PRIMARY_REGION,
    REPLICATION_RTC_MINUTES,
    RETRIEVAL_DELAY_SECONDS,
    STANDARD,
    STORAGE_CLASSES,
)
from ..errors import (
    AccessDenied,
    ArchivedObject,
    MFARequired,
    NoSuchKey,
    RetentionActive,
    ServiceUnavailable,
    UploadFailed,
)
from ..security import Principal, bucket_policy, policy_for
from ..util import atomic_write
from .base import ObjectInfo, ObjectStore, b64_sha256, multipart_checksum

_DDL = """
CREATE TABLE IF NOT EXISTS objects (
  key TEXT NOT NULL, version_id TEXT PRIMARY KEY, size INTEGER, etag TEXT, sha256 TEXT,
  storage_class TEXT, created TEXT, is_latest INTEGER, is_dm INTEGER DEFAULT 0,
  lock_mode TEXT, retain_until TEXT, kms_key TEXT, repl_status TEXT,
  restore_ready_at TEXT, restore_expiry TEXT, noncurrent_since TEXT, metadata TEXT DEFAULT '{}');
CREATE INDEX IF NOT EXISTS ix_key ON objects(key, is_latest);
CREATE TABLE IF NOT EXISTS cloudtrail (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, principal TEXT, role TEXT, action TEXT,
  resource TEXT, allowed INTEGER, reason TEXT, mfa INTEGER, tls INTEGER);
CREATE TABLE IF NOT EXISTS repl_queue (
  version_id TEXT PRIMARY KEY, key TEXT, enqueued TEXT, ready_at TEXT, done TEXT, latency_s REAL);
"""


class SimBucket:
    """One regional bucket: sqlite index + data files. No authorization here."""

    def __init__(self, root: Path, region: str, name: str, kms_key_arn: str, clock: Clock):
        self.region, self.name, self.kms_key_arn, self.clock = region, name, kms_key_arn, clock
        self.dir = Path(root) / region
        (self.dir / "data").mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(self.dir / "index.db", check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(_DDL)
        self.db.commit()
        self.lock = threading.RLock()
        self.policy = bucket_policy(name, kms_key_arn)

    # ---------------------------------------------------------------- helpers
    def _q(self, sql, args=()):
        with self.lock:
            return self.db.execute(sql, tuple(args)).fetchall()

    def _x(self, sql, args=()):
        with self.lock:
            cur = self.db.execute(sql, tuple(args))
            self.db.commit()
            return cur

    def data_path(self, vid: str) -> Path:
        return self.dir / "data" / vid

    def _info(self, r: sqlite3.Row) -> ObjectInfo:
        now = self.clock.now()
        ready = bool(
            r["restore_ready_at"]
            and parse_iso(r["restore_ready_at"]) <= now < parse_iso(r["restore_expiry"])
        )
        return ObjectInfo(
            key=r["key"],
            version_id=r["version_id"],
            size=r["size"] or 0,
            etag=r["etag"] or "",
            checksum_sha256=r["sha256"] or "",
            storage_class=r["storage_class"] or STANDARD,
            last_modified=r["created"],
            is_latest=bool(r["is_latest"]),
            is_delete_marker=bool(r["is_dm"]),
            retain_until=r["retain_until"],
            lock_mode=r["lock_mode"],
            restore_ready=ready,
            replication_status=r["repl_status"],
            kms_key_id=r["kms_key"],
            metadata=json.loads(r["metadata"] or "{}"),
        )

    # ----------------------------------------------------------------- writes
    def put(
        self,
        key: str,
        body: bytes,
        *,
        storage_class: str = STANDARD,
        metadata: dict | None = None,
        retention_days: int | None = None,
        version_id: str | None = None,
        sha256: str | None = None,
        etag: str | None = None,
        lock_mode: str | None = None,
        retain_until: str | None = None,
        repl_status: str | None = None,
        replicate_after: float | None = None,
    ) -> sqlite3.Row:
        now = self.clock.now()
        vid = version_id or uuid.uuid4().hex
        if lock_mode is None:
            if key.startswith(ARCHIVE_PREFIX):
                lock_mode, days = "COMPLIANCE", EXPIRATION_DAYS
            else:
                lock_mode, days = "GOVERNANCE", retention_days or GOVERNANCE_RETENTION_DAYS
            retain_until = iso(now + timedelta(days=days))
        p = self.data_path(vid)
        atomic_write(p, body)
        if replicate_after is not None:
            repl_status = "PENDING"
        with self.lock, self.db:
            prev = self.db.execute(
                "SELECT version_id FROM objects WHERE key=? AND is_latest=1", (key,)
            ).fetchone()
            if prev:
                self.db.execute(
                    "UPDATE objects SET is_latest=0, noncurrent_since=? WHERE version_id=?",
                    (iso(now), prev["version_id"]),
                )
            self.db.execute(
                "INSERT INTO objects(key,version_id,size,etag,sha256,storage_class,created,is_latest,lock_mode,"
                "retain_until,kms_key,repl_status,metadata) VALUES (?,?,?,?,?,?,?,1,?,?,?,?,?)",
                (
                    key,
                    vid,
                    len(body),
                    etag or hashlib.md5(body).hexdigest(),
                    sha256 or b64_sha256(body),
                    storage_class,
                    iso(now),
                    lock_mode,
                    retain_until,
                    self.kms_key_arn,
                    repl_status,
                    json.dumps(metadata or {}),
                ),
            )
            if replicate_after is not None:
                self.db.execute(
                    "INSERT INTO repl_queue(version_id,key,enqueued,ready_at) VALUES (?,?,?,?)",
                    (vid, key, iso(now), iso(now + timedelta(seconds=replicate_after))),
                )
        return self._q("SELECT * FROM objects WHERE version_id=?", (vid,))[0]

    def add_delete_marker(self, key: str) -> str:
        now = self.clock.now()
        vid = uuid.uuid4().hex
        with self.lock:
            prev = self.db.execute(
                "SELECT version_id FROM objects WHERE key=? AND is_latest=1", (key,)
            ).fetchone()
            if prev:
                self.db.execute(
                    "UPDATE objects SET is_latest=0, noncurrent_since=? WHERE version_id=?",
                    (iso(now), prev["version_id"]),
                )
            self.db.execute(
                "INSERT INTO objects(key,version_id,size,created,is_latest,is_dm) VALUES (?,?,0,?,1,1)",
                (key, vid, iso(now)),
            )
            self.db.commit()
        return vid

    def remove_version(self, version_id: str) -> None:
        rows = self._q("SELECT key,is_latest FROM objects WHERE version_id=?", (version_id,))
        if not rows:
            raise NoSuchKey(version_id)
        key, was_latest = rows[0]["key"], rows[0]["is_latest"]
        self._x("DELETE FROM objects WHERE version_id=?", (version_id,))
        self._x("DELETE FROM repl_queue WHERE version_id=?", (version_id,))
        self.data_path(version_id).unlink(missing_ok=True)
        if was_latest:  # promote the newest remaining version
            nxt = self._q(
                "SELECT version_id FROM objects WHERE key=? ORDER BY created DESC, rowid DESC LIMIT 1",
                (key,),
            )
            if nxt:
                self._x(
                    "UPDATE objects SET is_latest=1, noncurrent_since=NULL WHERE version_id=?",
                    (nxt[0]["version_id"],),
                )

    # ------------------------------------------------------------------ reads
    def row(self, key: str, version_id: str | None = None) -> sqlite3.Row:
        if version_id:
            r = self._q("SELECT * FROM objects WHERE key=? AND version_id=?", (key, version_id))
        else:
            r = self._q("SELECT * FROM objects WHERE key=? AND is_latest=1", (key,))
        if not r or (r[0]["is_dm"] and not version_id):
            raise NoSuchKey(key)
        return r[0]

    def listing(self, prefix: str, versions: bool) -> list[ObjectInfo]:
        sql = "SELECT * FROM objects WHERE key LIKE ? ESCAPE '\\'"
        if not versions:
            sql += " AND is_latest=1 AND is_dm=0"
        pat = prefix.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        return [self._info(r) for r in self._q(sql + " ORDER BY key, created DESC", (pat,))]

    # -------------------------------------------------------------- lifecycle
    def run_lifecycle(self, rules: dict | None = None) -> dict:
        rules = rules or default_lifecycle()
        now = self.clock.now()
        out = {
            "transitioned": 0,
            "expired_markers": 0,
            "noncurrent_deleted": 0,
            "skipped_locked": 0,
        }
        rank = {c: i for i, c in enumerate(STORAGE_CLASSES)}
        for rule in rules["Rules"]:
            if rule.get("Status") != "Enabled":
                continue
            prefix = rule.get("Filter", {}).get("Prefix", "")
            trans = sorted(rule.get("Transitions", []), key=lambda t: t["Days"])
            exp = rule.get("Expiration", {}).get("Days")
            nce = rule.get("NoncurrentVersionExpiration", {}).get("NoncurrentDays")
            for r in self._q(
                "SELECT * FROM objects WHERE key LIKE ? AND is_dm=0",
                (prefix.replace("%", "\\%") + "%",),
            ):
                age = (now - parse_iso(r["created"])).days
                if r["is_latest"]:
                    target = r["storage_class"]
                    for t in trans:
                        if age >= t["Days"] and rank[t["StorageClass"]] > rank[target]:
                            target = t["StorageClass"]
                    if target != r["storage_class"]:
                        self._x(
                            "UPDATE objects SET storage_class=? WHERE version_id=?",
                            (target, r["version_id"]),
                        )
                        out["transitioned"] += 1
                    if exp is not None and age >= exp:
                        self.add_delete_marker(r["key"])
                        out["expired_markers"] += 1
                elif nce is not None and r["noncurrent_since"]:
                    if (now - parse_iso(r["noncurrent_since"])).days >= nce:
                        if r["retain_until"] and parse_iso(r["retain_until"]) > now:
                            out["skipped_locked"] += 1  # S3 never deletes locked versions
                        else:
                            self.remove_version(r["version_id"])
                            out["noncurrent_deleted"] += 1
        return out

    def usage_by_class(self) -> dict[str, dict]:
        out = {c: {"objects": 0, "bytes": 0} for c in STORAGE_CLASSES}
        for r in self._q(
            "SELECT storage_class, COUNT(*) n, SUM(size) b FROM objects WHERE is_dm=0 GROUP BY 1"
        ):
            out[r["storage_class"]] = {"objects": r["n"], "bytes": r["b"] or 0}
        return out


def default_lifecycle() -> dict:
    """The lifecycle configuration shown in 3.3.4."""
    rule = {
        "ID": "tiering-backups",
        "Status": "Enabled",
        "Filter": {"Prefix": "chunks/"},
        "Transitions": [{"Days": d, "StorageClass": c} for d, c in LIFECYCLE_TRANSITIONS],
        "Expiration": {"Days": EXPIRATION_DAYS + 60},
        "NoncurrentVersionExpiration": {"NoncurrentDays": NONCURRENT_EXPIRATION_DAYS},
    }
    return {
        "Rules": [
            rule,
            dict(rule, ID="tiering-archive", Filter={"Prefix": "archive/chunks/"}),
            {
                "ID": "old-catalogues",
                "Status": "Enabled",
                "Filter": {"Prefix": "catalog/"},
                "NoncurrentVersionExpiration": {"NoncurrentDays": NONCURRENT_EXPIRATION_DAYS},
            },
        ]
    }


class SimCloud:
    """The two regions plus the replication service and outage switches."""

    def __init__(
        self,
        root: str | Path,
        clock: Clock | None = None,
        kms_key_arn: str = "",
        primary_region: str = PRIMARY_REGION,
        dr_region: str = DR_REGION,
        primary_bucket: str = PRIMARY_BUCKET,
        dr_bucket: str = DR_BUCKET,
        replication_latency_s: float = 120.0,
    ):
        self.root = Path(root)
        self.clock = clock or Clock()
        self.kms_key_arn = kms_key_arn or "arn:aws:kms:local:000000000000:key/snapthyr-cmk-1"
        self.primary_region, self.dr_region = primary_region, dr_region
        self.buckets = {
            primary_region: SimBucket(
                self.root, primary_region, primary_bucket, self.kms_key_arn, self.clock
            ),
            dr_region: SimBucket(self.root, dr_region, dr_bucket, self.kms_key_arn, self.clock),
        }
        self.replication_latency_s = replication_latency_s
        self.replication_enabled = True
        self._state_path = self.root / "cloud_state.json"
        self.fail_next_puts = 0
        self.corrupt_next_put = False

    # outage state is persisted so CLI invocations see it
    def _state(self) -> dict:
        try:
            return json.loads(self._state_path.read_text())
        except Exception:
            return {"down": []}

    def set_region_available(self, region: str, up: bool) -> None:
        st = self._state()
        down = set(st["down"])
        (down.discard if up else down.add)(region)
        self.root.mkdir(parents=True, exist_ok=True)
        self._state_path.write_text(json.dumps({"down": sorted(down)}))

    def is_available(self, region: str) -> bool:
        return region not in self._state()["down"]

    def bucket_name(self, region: str) -> str:
        return self.buckets[region].name

    def store(self, region: str, principal: Principal) -> SimS3Store:
        return SimS3Store(self, region, principal)

    # ------------------------------------------------------------ replication
    def process_replication(self) -> dict:
        """Copy due objects primary -> DR. Returns counts and the worst latency (s)."""
        src, dst = self.buckets[self.primary_region], self.buckets[self.dr_region]
        now = self.clock.now()
        done = failed = 0
        worst = 0.0
        if not self.replication_enabled:
            return {
                "replicated": 0,
                "pending": len(src._q("SELECT 1 FROM repl_queue WHERE done IS NULL")),
                "worst_latency_s": 0,
            }
        for q in src._q("SELECT * FROM repl_queue WHERE done IS NULL ORDER BY rowid"):
            if parse_iso(q["ready_at"]) > now:
                continue
            if not self.is_available(self.dr_region) or not self.is_available(self.primary_region):
                failed += 1
                continue
            try:
                r = src.row(q["key"], q["version_id"])
            except NoSuchKey:
                src._x("UPDATE repl_queue SET done=? WHERE version_id=?", (iso(now), q["version_id"]))
                continue
            if not dst._q("SELECT 1 FROM objects WHERE version_id=?", (r["version_id"],)):  # idempotent
                try:
                    body = src.data_path(r["version_id"]).read_bytes()
                except OSError:
                    failed += 1
                    continue
                digest = (
                    multipart_checksum(body, MULTIPART_PART_SIZE)
                    if "-" in r["sha256"]
                    else b64_sha256(body)
                )
                if digest != r["sha256"]:
                    failed += 1
                    continue
                dst.put(
                    r["key"],
                    body,
                    storage_class=r["storage_class"],
                    metadata=json.loads(r["metadata"]),
                    version_id=r["version_id"],
                    sha256=r["sha256"],
                    etag=r["etag"],
                    lock_mode=r["lock_mode"],
                    retain_until=r["retain_until"],
                    repl_status="REPLICA",
                )
                # CRR keeps the source creation time on the replica
                dst._x(
                    "UPDATE objects SET created=? WHERE version_id=?",
                    (r["created"], r["version_id"]),
                )
            lat = (now - parse_iso(q["enqueued"])).total_seconds()
            worst = max(worst, lat)
            src._x(
                "UPDATE repl_queue SET done=?, latency_s=? WHERE version_id=?",
                (iso(now), lat, q["version_id"]),
            )
            src._x("UPDATE objects SET repl_status='COMPLETED' WHERE version_id=?", (r["version_id"],))
            done += 1
        pending = len(src._q("SELECT 1 FROM repl_queue WHERE done IS NULL"))
        return {"replicated": done, "pending": pending, "worst_latency_s": worst, "blocked": failed}

    def replication_status(self, rtc_minutes: int = REPLICATION_RTC_MINUTES) -> dict:
        src = self.buckets[self.primary_region]
        now = self.clock.now()
        pend = src._q("SELECT enqueued FROM repl_queue WHERE done IS NULL ORDER BY enqueued")
        oldest = (now - parse_iso(pend[0]["enqueued"])).total_seconds() if pend else 0.0
        lat = [r["latency_s"] for r in src._q("SELECT latency_s FROM repl_queue WHERE done IS NOT NULL")]
        return {
            "pending": len(pend),
            "oldest_pending_s": oldest,
            "completed": len(lat),
            "max_latency_s": max(lat) if lat else 0.0,
            "avg_latency_s": sum(lat) / len(lat) if lat else 0.0,
            "rtc_limit_s": rtc_minutes * 60,
            "rtc_breached": oldest > rtc_minutes * 60,
        }

    def run_lifecycle(self) -> dict:
        return {r: b.run_lifecycle() for r, b in self.buckets.items()}

    def cloudtrail(
        self, region: str | None = None, limit: int = 200, action_like: str = "%"
    ) -> list[dict]:
        """CloudTrail-style record of every API call (allowed and denied) - ST9."""
        b = self.buckets[region or self.primary_region]
        return [
            dict(r)
            for r in b._q(
                "SELECT * FROM cloudtrail WHERE action LIKE ? ORDER BY id DESC LIMIT ?",
                (action_like, limit),
            )
        ]


class SimS3Store(ObjectStore):
    """An authorised, region-bound view of a SimBucket for one principal."""

    def __init__(self, cloud: SimCloud, region: str, principal: Principal):
        self.cloud, self.region, self.principal = cloud, region, principal
        self.b = cloud.buckets[region]
        self.bucket = self.b.name
        self.sse = "aws:kms"
        self.sse_key = cloud.kms_key_arn
        self._ident = policy_for(principal.role, self.bucket, cloud.kms_key_arn)

    def bind(self, principal: Principal) -> SimS3Store:
        return SimS3Store(self.cloud, self.region, principal)

    # ------------------------------------------------------------------ authz
    def _ctx(self, extra: dict | None = None) -> dict:
        ctx = {"aws:SecureTransport": str(self.principal.secure_transport).lower()}
        if self.principal.mfa:
            ctx["aws:MultiFactorAuthPresent"] = "true"
        ctx.update(extra or {})
        return ctx

    def _auth(self, action: str, key: str | None, extra: dict | None = None) -> None:
        if not self.cloud.is_available(self.region):
            raise ServiceUnavailable(f"region {self.region} is unavailable")
        res = f"arn:aws:s3:::{self.bucket}" + (f"/{key}" if key is not None else "")
        ok, why = iam.evaluate([self._ident], [self.b.policy], action, res, self._ctx(extra))
        self.b._x(
            "INSERT INTO cloudtrail(ts,principal,role,action,resource,allowed,reason,mfa,tls) "
            "VALUES (?,?,?,?,?,?,?,?,?)",
            (
                iso(self.cloud.clock.now()),
                self.principal.name,
                self.principal.role,
                action,
                res,
                int(ok),
                why,
                int(self.principal.mfa),
                int(self.principal.secure_transport),
            ),
        )
        if not ok:
            if "MFA" in why:
                raise MFARequired(f"{action} on {res}: {why}")
            raise AccessDenied(f"{action} on {res}: {why}")

    # ----------------------------------------------------------------- writes
    def _inject(self) -> bool:
        c = self.cloud
        if c.fail_next_puts > 0:
            c.fail_next_puts -= 1
            raise UploadFailed("injected transient upload failure")
        if c.corrupt_next_put:
            c.corrupt_next_put = False
            return True
        return False

    def put_object(
        self,
        key,
        body,
        *,
        storage_class=STANDARD,
        metadata=None,
        retention_days=None,
        sse="__default__",
        sse_key_id="__default__",
    ) -> ObjectInfo:
        sse = self.sse if sse == "__default__" else sse
        sse_key_id = self.sse_key if sse_key_id == "__default__" else sse_key_id
        extra = {}
        if sse is not None:
            extra["s3:x-amz-server-side-encryption"] = sse
        if sse_key_id is not None:
            extra["s3:x-amz-server-side-encryption-aws-kms-key-id"] = sse_key_id
        self._auth("s3:PutObject", key, extra)
        corrupt = self._inject()
        r = self.b.put(
            key,
            body,
            storage_class=storage_class,
            metadata=metadata,
            retention_days=retention_days,
            replicate_after=self._replication_delay(),
        )
        info = self.b._info(r)
        if corrupt:  # S3 returns a checksum that does not match what we sent
            info.checksum_sha256 = b64_sha256(body + b"x")
        return info

    def put_multipart(
        self, key, body, *, part_size=MULTIPART_PART_SIZE, storage_class=STANDARD, metadata=None
    ) -> ObjectInfo:
        extra = {
            "s3:x-amz-server-side-encryption": self.sse,
            "s3:x-amz-server-side-encryption-aws-kms-key-id": self.sse_key,
        }
        self._auth("s3:PutObject", key, extra)
        corrupt = self._inject()
        comp = multipart_checksum(body, part_size)
        r = self.b.put(
            key,
            body,
            storage_class=storage_class,
            metadata=metadata,
            sha256=comp,
            replicate_after=self._replication_delay(),
            etag=hashlib.md5(body).hexdigest() + f"-{comp.rsplit('-', 1)[1]}",
        )
        info = self.b._info(r)
        if corrupt:
            info.checksum_sha256 = multipart_checksum(body + b"x", part_size)
        return info

    def _replication_delay(self):
        if self.region == self.cloud.primary_region:
            return self.cloud.replication_latency_s
        return None

    def delete_object(self, key, version_id=None, bypass_governance: bool = False) -> None:
        if version_id is None:
            self._auth("s3:DeleteObject", key)
            self.b.add_delete_marker(key)
            return
        self._auth("s3:DeleteObjectVersion", key)
        row = self.b.row(key, version_id)
        if row["retain_until"] and parse_iso(row["retain_until"]) > self.cloud.clock.now():
            if row["lock_mode"] == "GOVERNANCE" and bypass_governance:
                self._auth("s3:BypassGovernanceRetention", key)
            else:
                raise RetentionActive(
                    f"{key}@{version_id[:8]} locked ({row['lock_mode']}) until {row['retain_until']}"
                )
        self.b.remove_version(version_id)

    # ------------------------------------------------------------------ reads
    def get_object(self, key, version_id=None) -> bytes:
        self._auth("s3:GetObjectVersion" if version_id else "s3:GetObject", key)
        r = self.b.row(key, version_id)
        info = self.b._info(r)
        if info.storage_class in ARCHIVAL_CLASSES and not info.restore_ready:
            raise ArchivedObject(f"{key} is in {info.storage_class}; request a restore first")
        try:
            return self.b.data_path(r["version_id"]).read_bytes()
        except FileNotFoundError as exc:
            raise NoSuchKey(key) from exc

    def head_object(self, key, version_id=None) -> ObjectInfo:
        self._auth("s3:GetObject", key)
        return self.b._info(self.b.row(key, version_id))

    def list_objects(self, prefix="") -> list[ObjectInfo]:
        self._auth("s3:ListBucket", None)
        return self.b.listing(prefix, versions=False)

    def list_versions(self, prefix="") -> list[ObjectInfo]:
        self._auth("s3:ListBucketVersions" if self.principal.role != "backup" else "s3:ListBucket", None)
        return self.b.listing(prefix, versions=True)

    def restore_object(self, key, days=7, tier="Standard") -> None:
        self._auth("s3:RestoreObject", key)
        r = self.b.row(key)
        if r["restore_expiry"] and parse_iso(r["restore_expiry"]) > self.cloud.clock.now():
            return
        cls = r["storage_class"]
        if cls not in ARCHIVAL_CLASSES:
            return
        if tier == "Expedited" and cls == GLACIER:
            delay = GLACIER_EXPEDITED_SECONDS
        elif tier == "Bulk":
            delay = RETRIEVAL_DELAY_SECONDS[cls] * (2 if cls == GLACIER else 4)
        else:
            delay = RETRIEVAL_DELAY_SECONDS[cls]
        now = self.cloud.clock.now()
        self.b._x(
            "UPDATE objects SET restore_ready_at=?, restore_expiry=? WHERE version_id=?",
            (
                iso(now + timedelta(seconds=delay)),
                iso(now + timedelta(seconds=delay, days=days)),
                r["version_id"],
            ),
        )

    # ---------------------------------------------------------------- admin
    def usage_by_class(self) -> dict:
        return self.b.usage_by_class()
