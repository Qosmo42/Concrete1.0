"""State-Root-Wide Public-Key-Only Trusted Device Registry (Phase 4B — Trusted Device V2).

Security invariants:
  - Stored strictly at `<state_root>/trusted_devices.db` (mode 0600 inside 0700 state_root),
    rejecting protected pilot/historical directories and symlink escapes.
  - Stores PUBLIC verification keys ONLY (`Ed25519` device public key + `ECDSA P-256` SPKI
    browser-profile public key). ZERO private keys and ZERO authentication-equivalent HMAC
    verifiers are ever persisted in SQLite.
  - Models pairing explicitly as a recoverable multi-store workflow (`PENDING_BROWSER_BIND`
    -> `ACTIVE` | `CANCELLED` | `EXPIRED` -> `REVOKED`) with idempotent reconciliation so
    crashes before/after SQLite commit or lost acknowledgments never delete credentials of
    committed pairings or concurrent active enrollments.
  - Uses SQLite `BEGIN IMMEDIATE` + monotonic `revocation_epoch` so device revocation and
    global lock fences are authoritative across processes even if IPC notification fails.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import hmac
import json
import os
from pathlib import Path
import sqlite3
import time
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

from backend.platform_support.local_db import keep_log_between_connections
from integration.project_store import PROTECTED_HISTORICAL_DB_NAMES, assert_human_actor
from backend.platform_support.file_security import ensure_private_dir


DEFAULT_DEVICE_TTL_DAYS = 90
MIN_DEVICE_TTL_DAYS = 1
MAX_DEVICE_TTL_DAYS = 365
DEFAULT_ENROLLMENT_TTL_SECONDS = 120.0

DEVICE_STATUS_PENDING = "PENDING_BROWSER_BIND"
DEVICE_STATUS_ACTIVE = "ACTIVE"
DEVICE_STATUS_REVOKED = "REVOKED"
DEVICE_STATUS_CANCELLED = "CANCELLED"
DEVICE_STATUS_EXPIRED = "EXPIRED"


def utc_iso_from_epoch(epoch: float) -> str:
    return datetime.fromtimestamp(float(epoch), tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def state_root_sha256(state_root: Path) -> str:
    return hashlib.sha256(str(state_root.resolve()).encode("utf-8")).hexdigest()


def _assert_safe_device_db_path(state_root: Path, db_path: Path) -> None:
    resolved_root = state_root.expanduser().resolve()
    parts_lower = [p.lower() for p in resolved_root.parts]
    if "luna_sol_pilots" in parts_lower:
        raise PermissionError(
            f"PROTECTED_PILOT_STATE_FORBIDDEN: trusted_devices.db cannot reside inside pilot directory ({resolved_root})."
        )
    if db_path.name in PROTECTED_HISTORICAL_DB_NAMES:
        raise PermissionError(f"PROTECTED_HISTORICAL_DB_FORBIDDEN: {db_path.name}")
    # Ensure no symlink escape on db_path or parent
    if db_path.is_symlink():
        raise PermissionError(f"SYMLINK_ESCAPE_FORBIDDEN: {db_path} cannot be a symlink.")
    resolved_db = db_path.resolve(strict=False)
    try:
        resolved_db.relative_to(resolved_root)
    except ValueError as exc:
        raise PermissionError(
            f"STATE_ROOT_CONTAINMENT_VIOLATION: {resolved_db} escapes state_root {resolved_root}."
        ) from exc


@dataclass(frozen=True)
class TrustedDeviceRecord:
    device_id: str
    device_label: str
    owner_actor: str
    linux_uid: int
    state_root_sha256: str
    device_public_key_ed25519_b64: str
    browser_key_id: Optional[str]
    browser_public_key_p256_spki_b64: Optional[str]
    expected_origin: Optional[str]
    status: str
    enrollment_code_sha256: Optional[str]
    enrollment_expires_at_epoch: Optional[float]
    bound_session_id: Optional[str]
    created_at_epoch: float
    created_at_utc: str
    activated_at_epoch: Optional[float]
    activated_at_utc: Optional[str]
    last_used_at_epoch: Optional[float]
    last_used_at_utc: Optional[str]
    expires_at_epoch: float
    expires_at_utc: str
    revoked_at_epoch: Optional[float]
    revoked_at_utc: Optional[str]
    revoke_reason: Optional[str]

    def is_active_at(self, now: float) -> bool:
        return (
            self.status == DEVICE_STATUS_ACTIVE
            and self.revoked_at_epoch is None
            and float(now) <= float(self.expires_at_epoch)
            and bool(self.browser_key_id)
            and bool(self.browser_public_key_p256_spki_b64)
            and bool(self.expected_origin)
        )

    def to_public_summary(self, *, now: Optional[float] = None) -> Dict[str, Any]:
        check_now = float(now) if now is not None else time.time()
        effective_status = self.status
        if effective_status == DEVICE_STATUS_ACTIVE and check_now > self.expires_at_epoch:
            effective_status = DEVICE_STATUS_EXPIRED
        elif (
            effective_status == DEVICE_STATUS_PENDING
            and self.enrollment_expires_at_epoch is not None
            and check_now > self.enrollment_expires_at_epoch
        ):
            effective_status = DEVICE_STATUS_EXPIRED
        return {
            "device_id": self.device_id,
            "device_label": self.device_label,
            "owner_actor": self.owner_actor,
            "linux_uid": self.linux_uid,
            "browser_key_id": self.browser_key_id,
            "expected_origin": self.expected_origin,
            "status": effective_status,
            "created_at_utc": self.created_at_utc,
            "activated_at_utc": self.activated_at_utc,
            "last_used_at_utc": self.last_used_at_utc,
            "expires_at_utc": self.expires_at_utc,
            "expires_at_epoch": self.expires_at_epoch,
            "revoked_at_utc": self.revoked_at_utc,
            "revoke_reason": self.revoke_reason,
            "key_material_stored": "PUBLIC_KEYS_ONLY",
        }


class TrustedDeviceStore:
    """SQLite public-key-only trusted device registry anchored strictly inside `--state-root`."""

    def __init__(
        self,
        state_root: str | Path,
        *,
        clock_fn: Callable[[], float] = time.time,
    ) -> None:
        raw_root = Path(state_root).expanduser()
        self.state_root = raw_root.resolve()
        self.db_path = self.state_root / "trusted_devices.db"
        _assert_safe_device_db_path(self.state_root, self.db_path)
        ensure_private_dir(self.state_root)
        self.root_hash = state_root_sha256(self.state_root)
        self.clock_fn = clock_fn
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        _assert_safe_device_db_path(self.state_root, self.db_path)
        conn = sqlite3.connect(
            str(self.db_path),
            timeout=10.0,
            isolation_level=None,  # explicit BEGIN IMMEDIATE transactions
        )
        keep_log_between_connections(conn)  # durability unchanged: WAL + synchronous=FULL below
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=FULL;")
        conn.execute("PRAGMA busy_timeout=5000;")
        conn.execute("PRAGMA foreign_keys=ON;")
        return conn

    def _chmod_db_files(self) -> None:
        for suffix in ("", "-wal", "-shm"):
            p = Path(f"{self.db_path}{suffix}")
            if p.exists():
                try:
                    os.chmod(p, 0o600)
                except OSError:
                    pass

    def _init_schema(self) -> None:
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS device_registry_meta (
                    meta_key TEXT PRIMARY KEY,
                    meta_value TEXT NOT NULL
                );
                """
            )
            conn.execute(
                """
                INSERT OR IGNORE INTO device_registry_meta (meta_key, meta_value)
                VALUES ('revocation_epoch', '0'),
                       ('lock_epoch', '0'),
                       ('schema_version', '2');
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS trusted_devices (
                    device_id TEXT PRIMARY KEY,
                    device_label TEXT NOT NULL,
                    owner_actor TEXT NOT NULL,
                    linux_uid INTEGER NOT NULL,
                    state_root_sha256 TEXT NOT NULL,
                    device_public_key_ed25519_b64 TEXT NOT NULL,
                    browser_key_id TEXT,
                    browser_public_key_p256_spki_b64 TEXT,
                    expected_origin TEXT,
                    status TEXT NOT NULL,
                    enrollment_code_sha256 TEXT,
                    enrollment_expires_at_epoch REAL,
                    bound_session_id TEXT,
                    created_at_epoch REAL NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    activated_at_epoch REAL,
                    activated_at_utc TEXT,
                    last_used_at_epoch REAL,
                    last_used_at_utc TEXT,
                    expires_at_epoch REAL NOT NULL,
                    expires_at_utc TEXT NOT NULL,
                    revoked_at_epoch REAL,
                    revoked_at_utc TEXT,
                    revoke_reason TEXT
                );
                """
            )
            conn.execute(
                """
                CREATE UNIQUE INDEX IF NOT EXISTS idx_trusted_devices_active_bkey
                ON trusted_devices (browser_key_id)
                WHERE status = 'ACTIVE' AND browser_key_id IS NOT NULL;
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_trusted_devices_status
                ON trusted_devices (status, expires_at_epoch);
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS device_audit_events (
                    audit_seq INTEGER PRIMARY KEY AUTOINCREMENT,
                    event_type TEXT NOT NULL,
                    device_id TEXT,
                    actor_id TEXT,
                    details_json TEXT NOT NULL,
                    created_at_epoch REAL NOT NULL,
                    created_at_utc TEXT NOT NULL
                );
                """
            )
            conn.execute("COMMIT;")
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()
        self._chmod_db_files()

    @staticmethod
    def _row_to_record(row: sqlite3.Row) -> TrustedDeviceRecord:
        return TrustedDeviceRecord(
            device_id=str(row["device_id"]),
            device_label=str(row["device_label"]),
            owner_actor=str(row["owner_actor"]),
            linux_uid=int(row["linux_uid"]),
            state_root_sha256=str(row["state_root_sha256"]),
            device_public_key_ed25519_b64=str(row["device_public_key_ed25519_b64"]),
            browser_key_id=str(row["browser_key_id"]) if row["browser_key_id"] is not None else None,
            browser_public_key_p256_spki_b64=(
                str(row["browser_public_key_p256_spki_b64"])
                if row["browser_public_key_p256_spki_b64"] is not None
                else None
            ),
            expected_origin=str(row["expected_origin"]) if row["expected_origin"] is not None else None,
            status=str(row["status"]),
            enrollment_code_sha256=(
                str(row["enrollment_code_sha256"]) if row["enrollment_code_sha256"] is not None else None
            ),
            enrollment_expires_at_epoch=(
                float(row["enrollment_expires_at_epoch"])
                if row["enrollment_expires_at_epoch"] is not None
                else None
            ),
            bound_session_id=str(row["bound_session_id"]) if row["bound_session_id"] is not None else None,
            created_at_epoch=float(row["created_at_epoch"]),
            created_at_utc=str(row["created_at_utc"]),
            activated_at_epoch=(
                float(row["activated_at_epoch"]) if row["activated_at_epoch"] is not None else None
            ),
            activated_at_utc=str(row["activated_at_utc"]) if row["activated_at_utc"] is not None else None,
            last_used_at_epoch=(
                float(row["last_used_at_epoch"]) if row["last_used_at_epoch"] is not None else None
            ),
            last_used_at_utc=str(row["last_used_at_utc"]) if row["last_used_at_utc"] is not None else None,
            expires_at_epoch=float(row["expires_at_epoch"]),
            expires_at_utc=str(row["expires_at_utc"]),
            revoked_at_epoch=float(row["revoked_at_epoch"]) if row["revoked_at_epoch"] is not None else None,
            revoked_at_utc=str(row["revoked_at_utc"]) if row["revoked_at_utc"] is not None else None,
            revoke_reason=str(row["revoke_reason"]) if row["revoke_reason"] is not None else None,
        )

    def _append_audit_in_tx(
        self,
        conn: sqlite3.Connection,
        *,
        event_type: str,
        device_id: Optional[str],
        actor_id: Optional[str],
        details: Dict[str, Any],
        now: float,
    ) -> None:
        conn.execute(
            """
            INSERT INTO device_audit_events (
                event_type, device_id, actor_id, details_json, created_at_epoch, created_at_utc
            ) VALUES (?, ?, ?, ?, ?, ?);
            """,
            (
                str(event_type),
                device_id,
                actor_id,
                json.dumps(details, sort_keys=True),
                float(now),
                utc_iso_from_epoch(now),
            ),
        )

    def _bump_meta_counter_in_tx(self, conn: sqlite3.Connection, key: str) -> int:
        row = conn.execute(
            "SELECT meta_value FROM device_registry_meta WHERE meta_key = ?;",
            (key,),
        ).fetchone()
        next_val = (int(row["meta_value"]) if row is not None else 0) + 1
        conn.execute(
            """
            INSERT INTO device_registry_meta (meta_key, meta_value)
            VALUES (?, ?)
            ON CONFLICT(meta_key) DO UPDATE SET meta_value = excluded.meta_value;
            """,
            (key, str(next_val)),
        )
        return next_val

    def get_epochs(self) -> Tuple[int, int]:
        """Returns `(revocation_epoch, lock_epoch)` directly from SQLite (IPC-independent)."""
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT meta_key, meta_value FROM device_registry_meta WHERE meta_key IN ('revocation_epoch', 'lock_epoch');"
            ).fetchall()
            vals = {str(r["meta_key"]): int(r["meta_value"]) for r in rows}
            return vals.get("revocation_epoch", 0), vals.get("lock_epoch", 0)
        finally:
            conn.close()

    def bump_lock_epoch(self, *, actor_id: str, reason: str = "explicit_owner_lock") -> int:
        now = float(self.clock_fn())
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            new_epoch = self._bump_meta_counter_in_tx(conn, "lock_epoch")
            self._append_audit_in_tx(
                conn,
                event_type="EXPLICIT_LOCK_EPOCH_BUMPED",
                device_id=None,
                actor_id=actor_id,
                details={"lock_epoch": new_epoch, "reason": reason},
                now=now,
            )
            conn.execute("COMMIT;")
            return new_epoch
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    # ---------------- Recoverable Enrollment State Machine ----------------

    def create_pending_enrollment(
        self,
        *,
        device_id: str,
        device_label: str,
        owner_actor: str,
        linux_uid: int,
        device_public_key_ed25519_b64: str,
        enrollment_code_sha256: str,
        ttl_days: int = DEFAULT_DEVICE_TTL_DAYS,
        enrollment_ttl_seconds: float = DEFAULT_ENROLLMENT_TTL_SECONDS,
    ) -> TrustedDeviceRecord:
        """Persists a recoverable `PENDING_BROWSER_BIND` enrollment record (public key ONLY)."""
        actor = assert_human_actor(owner_actor, "create_pending_enrollment")
        clean_label = str(device_label or "").strip()[:120] or "Local Workstation"
        days = int(ttl_days)
        if days < MIN_DEVICE_TTL_DAYS or days > MAX_DEVICE_TTL_DAYS:
            raise ValueError(f"ttl_days must be between {MIN_DEVICE_TTL_DAYS} and {MAX_DEVICE_TTL_DAYS}.")
        enr_ttl = float(enrollment_ttl_seconds)
        if enr_ttl <= 0 or enr_ttl > 600.0:
            raise ValueError("enrollment_ttl_seconds must be within (0, 600].")

        now = float(self.clock_fn())
        expires_at = now + (days * 86400.0)
        enr_expires_at = now + enr_ttl

        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._expire_stale_pending_in_tx(conn, now)
            conn.execute(
                """
                INSERT INTO trusted_devices (
                    device_id, device_label, owner_actor, linux_uid, state_root_sha256,
                    device_public_key_ed25519_b64, browser_key_id, browser_public_key_p256_spki_b64,
                    expected_origin, status, enrollment_code_sha256, enrollment_expires_at_epoch,
                    bound_session_id, created_at_epoch, created_at_utc,
                    activated_at_epoch, activated_at_utc, last_used_at_epoch, last_used_at_utc,
                    expires_at_epoch, expires_at_utc, revoked_at_epoch, revoked_at_utc, revoke_reason
                ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?, NULL, ?, ?, NULL, NULL, NULL, NULL, ?, ?, NULL, NULL, NULL);
                """,
                (
                    device_id,
                    clean_label,
                    actor,
                    int(linux_uid),
                    self.root_hash,
                    device_public_key_ed25519_b64,
                    DEVICE_STATUS_PENDING,
                    enrollment_code_sha256,
                    enr_expires_at,
                    now,
                    utc_iso_from_epoch(now),
                    expires_at,
                    utc_iso_from_epoch(expires_at),
                ),
            )
            self._append_audit_in_tx(
                conn,
                event_type="TRUSTED_DEVICE_ENROLLMENT_STARTED",
                device_id=device_id,
                actor_id=actor,
                details={
                    "device_label": clean_label,
                    "linux_uid": int(linux_uid),
                    "ttl_days": days,
                    "enrollment_ttl_seconds": enr_ttl,
                },
                now=now,
            )
            row = conn.execute(
                "SELECT * FROM trusted_devices WHERE device_id = ?;",
                (device_id,),
            ).fetchone()
            conn.execute("COMMIT;")
            return self._row_to_record(row)
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()
            self._chmod_db_files()

    def _expire_stale_pending_in_tx(self, conn: sqlite3.Connection, now: float) -> List[str]:
        rows = conn.execute(
            """
            SELECT device_id, owner_actor FROM trusted_devices
            WHERE status = ? AND enrollment_expires_at_epoch IS NOT NULL AND enrollment_expires_at_epoch < ?;
            """,
            (DEVICE_STATUS_PENDING, float(now)),
        ).fetchall()
        expired_ids: List[str] = []
        for r in rows:
            did = str(r["device_id"])
            expired_ids.append(did)
            conn.execute(
                """
                UPDATE trusted_devices
                SET status = ?, enrollment_code_sha256 = NULL, bound_session_id = NULL
                WHERE device_id = ? AND status = ?;
                """,
                (DEVICE_STATUS_EXPIRED, did, DEVICE_STATUS_PENDING),
            )
            self._append_audit_in_tx(
                conn,
                event_type="TRUSTED_DEVICE_ENROLLMENT_EXPIRED",
                device_id=did,
                actor_id=str(r["owner_actor"]),
                details={"reason": "enrollment_ttl_elapsed"},
                now=now,
            )
        return expired_ids

    def bind_pending_enrollment_to_session(
        self,
        *,
        enrollment_code_sha256: str,
        session_id: str,
        owner_actor: str,
    ) -> Optional[TrustedDeviceRecord]:
        """Finds an unexpired PENDING_BROWSER_BIND record matching code hash and binds it to `session_id`.

        Binding prevents another authenticated session from completing a challenge started by this session.
        """
        now = float(self.clock_fn())
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._expire_stale_pending_in_tx(conn, now)
            rows = conn.execute(
                "SELECT * FROM trusted_devices WHERE status = ?;",
                (DEVICE_STATUS_PENDING,),
            ).fetchall()
            matched_row: Optional[sqlite3.Row] = None
            for r in rows:
                stored_hash = str(r["enrollment_code_sha256"] or "")
                if stored_hash and hmac.compare_digest(stored_hash, enrollment_code_sha256):
                    matched_row = r
                    break
            if matched_row is None:
                conn.execute("COMMIT;")
                return None
            rec = self._row_to_record(matched_row)
            if rec.owner_actor != owner_actor:
                conn.execute("COMMIT;")
                return None
            if rec.enrollment_expires_at_epoch is None or now > rec.enrollment_expires_at_epoch:
                conn.execute("COMMIT;")
                return None
            # Reject if already bound to a DIFFERENT authenticated session
            if rec.bound_session_id is not None and rec.bound_session_id != session_id:
                conn.execute("COMMIT;")
                raise PermissionError(
                    "ENROLLMENT_BOUND_TO_OTHER_SESSION: enrollment challenge is already bound to another session."
                )
            conn.execute(
                "UPDATE trusted_devices SET bound_session_id = ? WHERE device_id = ? AND status = ?;",
                (session_id, rec.device_id, DEVICE_STATUS_PENDING),
            )
            updated = conn.execute(
                "SELECT * FROM trusted_devices WHERE device_id = ?;",
                (rec.device_id,),
            ).fetchone()
            conn.execute("COMMIT;")
            return self._row_to_record(updated)
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def activate_enrollment(
        self,
        *,
        device_id: str,
        session_id: str,
        owner_actor: str,
        browser_key_id: str,
        browser_public_key_p256_spki_b64: str,
        expected_origin: str,
    ) -> TrustedDeviceRecord:
        """Atomically transitions `PENDING_BROWSER_BIND` -> `ACTIVE` inside SQLite `BEGIN IMMEDIATE`.

        Idempotent if this exact `(device_id, browser_key_id, browser_public_key_p256_spki_b64)`
        was already committed (lost completion acknowledgment recovery).
        """
        now = float(self.clock_fn())
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._expire_stale_pending_in_tx(conn, now)
            row = conn.execute(
                "SELECT * FROM trusted_devices WHERE device_id = ?;",
                (device_id,),
            ).fetchone()
            if row is None:
                conn.execute("COMMIT;")
                raise KeyError(f"ENROLLMENT_NOT_FOUND: device {device_id!r} does not exist.")
            rec = self._row_to_record(row)
            # Idempotent retry support if completion ACK was lost after commit
            if (
                rec.status == DEVICE_STATUS_ACTIVE
                and rec.owner_actor == owner_actor
                and rec.browser_key_id == browser_key_id
                and rec.browser_public_key_p256_spki_b64 == browser_public_key_p256_spki_b64
                and rec.expected_origin == expected_origin
            ):
                conn.execute("COMMIT;")
                return rec
            if rec.status != DEVICE_STATUS_PENDING:
                conn.execute("COMMIT;")
                raise PermissionError(
                    f"ENROLLMENT_NOT_PENDING: device {device_id!r} is in state {rec.status!r}."
                )
            if rec.owner_actor != owner_actor:
                conn.execute("COMMIT;")
                raise PermissionError("ENROLLMENT_ACTOR_MISMATCH: actor does not match pending enrollment.")
            if rec.bound_session_id != session_id:
                conn.execute("COMMIT;")
                raise PermissionError(
                    "ENROLLMENT_SESSION_MISMATCH: enrollment completion must come from the session that initiated the challenge."
                )
            if rec.enrollment_expires_at_epoch is None or now > rec.enrollment_expires_at_epoch:
                conn.execute("COMMIT;")
                raise PermissionError("ENROLLMENT_EXPIRED: enrollment window elapsed before activation.")

            # Prevent duplicate active browser_key_id bound to a different device
            conflict = conn.execute(
                """
                SELECT device_id FROM trusted_devices
                WHERE status = ? AND browser_key_id = ? AND device_id != ?;
                """,
                (DEVICE_STATUS_ACTIVE, browser_key_id, device_id),
            ).fetchone()
            if conflict is not None:
                conn.execute("COMMIT;")
                raise ValueError(
                    "BROWSER_KEY_ALREADY_BOUND: this browser profile key is already bound to another active device."
                )

            conn.execute(
                """
                UPDATE trusted_devices
                SET browser_key_id = ?,
                    browser_public_key_p256_spki_b64 = ?,
                    expected_origin = ?,
                    status = ?,
                    enrollment_code_sha256 = NULL,
                    bound_session_id = NULL,
                    activated_at_epoch = ?,
                    activated_at_utc = ?
                WHERE device_id = ? AND status = ?;
                """,
                (
                    browser_key_id,
                    browser_public_key_p256_spki_b64,
                    expected_origin,
                    DEVICE_STATUS_ACTIVE,
                    now,
                    utc_iso_from_epoch(now),
                    device_id,
                    DEVICE_STATUS_PENDING,
                ),
            )
            self._append_audit_in_tx(
                conn,
                event_type="TRUSTED_DEVICE_PAIRED",
                device_id=device_id,
                actor_id=owner_actor,
                details={
                    "device_label": rec.device_label,
                    "browser_key_id": browser_key_id,
                    "expected_origin": expected_origin,
                    "expires_at_utc": rec.expires_at_utc,
                },
                now=now,
            )
            updated = conn.execute(
                "SELECT * FROM trusted_devices WHERE device_id = ?;",
                (device_id,),
            ).fetchone()
            conn.execute("COMMIT;")
            return self._row_to_record(updated)
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()
            self._chmod_db_files()

    def cancel_pending_enrollment(
        self,
        device_id: str,
        *,
        reason: str = "owner_cancelled",
    ) -> Tuple[bool, Optional[TrustedDeviceRecord]]:
        """Cancels ONLY if the record is still `PENDING_BROWSER_BIND`.

        NEVER modifies an already-`ACTIVE` committed pairing (returns `(False, active_record)` so
        callers know the pairing succeeded and MUST NOT delete the KDE Wallet key!).
        """
        now = float(self.clock_fn())
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM trusted_devices WHERE device_id = ?;",
                (device_id,),
            ).fetchone()
            if row is None:
                conn.execute("COMMIT;")
                return False, None
            rec = self._row_to_record(row)
            if rec.status == DEVICE_STATUS_ACTIVE:
                conn.execute("COMMIT;")
                return False, rec
            if rec.status != DEVICE_STATUS_PENDING:
                conn.execute("COMMIT;")
                return True, rec
            conn.execute(
                """
                UPDATE trusted_devices
                SET status = ?, enrollment_code_sha256 = NULL, bound_session_id = NULL, revoke_reason = ?
                WHERE device_id = ? AND status = ?;
                """,
                (DEVICE_STATUS_CANCELLED, str(reason)[:240], device_id, DEVICE_STATUS_PENDING),
            )
            self._append_audit_in_tx(
                conn,
                event_type="TRUSTED_DEVICE_ENROLLMENT_CANCELLED",
                device_id=device_id,
                actor_id=rec.owner_actor,
                details={"reason": str(reason)[:240]},
                now=now,
            )
            updated = conn.execute(
                "SELECT * FROM trusted_devices WHERE device_id = ?;",
                (device_id,),
            ).fetchone()
            conn.execute("COMMIT;")
            return True, self._row_to_record(updated)
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    # ---------------- Queries, Last-Used & Revocation ----------------

    def get_device(self, device_id: str) -> Optional[TrustedDeviceRecord]:
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT * FROM trusted_devices WHERE device_id = ?;",
                (str(device_id),),
            ).fetchone()
            return self._row_to_record(row) if row is not None else None
        finally:
            conn.close()

    def get_active_device_by_id(self, device_id: str, *, now: Optional[float] = None) -> Optional[TrustedDeviceRecord]:
        check_now = float(now) if now is not None else float(self.clock_fn())
        rec = self.get_device(device_id)
        if rec is None or not rec.is_active_at(check_now):
            return None
        return rec

    def get_active_device_by_browser_key_id(
        self,
        browser_key_id: str,
        *,
        now: Optional[float] = None,
    ) -> Optional[TrustedDeviceRecord]:
        check_now = float(now) if now is not None else float(self.clock_fn())
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT * FROM trusted_devices WHERE browser_key_id = ? AND status = ?;",
                (str(browser_key_id), DEVICE_STATUS_ACTIVE),
            ).fetchone()
            if row is None:
                return None
            rec = self._row_to_record(row)
            return rec if rec.is_active_at(check_now) else None
        finally:
            conn.close()

    def list_devices(self, *, include_inactive: bool = True) -> List[TrustedDeviceRecord]:
        now = float(self.clock_fn())
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._expire_stale_pending_in_tx(conn, now)
            if include_inactive:
                rows = conn.execute(
                    "SELECT * FROM trusted_devices ORDER BY created_at_epoch DESC;"
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM trusted_devices WHERE status = ? ORDER BY created_at_epoch DESC;",
                    (DEVICE_STATUS_ACTIVE,),
                ).fetchall()
            conn.execute("COMMIT;")
            return [self._row_to_record(r) for r in rows]
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def record_device_use(
        self,
        device_id: str,
        *,
        event_type: str = "TRUSTED_DEVICE_HANDOFF_ARMED",
        details: Optional[Dict[str, Any]] = None,
    ) -> Tuple[Optional[TrustedDeviceRecord], int]:
        """Atomically verifies device is still active, updates `last_used_at`, and returns `(record, revocation_epoch)`."""
        now = float(self.clock_fn())
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM trusted_devices WHERE device_id = ?;",
                (device_id,),
            ).fetchone()
            ep_row = conn.execute(
                "SELECT meta_value FROM device_registry_meta WHERE meta_key = 'revocation_epoch';"
            ).fetchone()
            rev_epoch = int(ep_row["meta_value"]) if ep_row is not None else 0
            if row is None:
                conn.execute("COMMIT;")
                return None, rev_epoch
            rec = self._row_to_record(row)
            if not rec.is_active_at(now):
                conn.execute("COMMIT;")
                return None, rev_epoch
            conn.execute(
                "UPDATE trusted_devices SET last_used_at_epoch = ?, last_used_at_utc = ? WHERE device_id = ?;",
                (now, utc_iso_from_epoch(now), device_id),
            )
            self._append_audit_in_tx(
                conn,
                event_type=event_type,
                device_id=device_id,
                actor_id=rec.owner_actor,
                details=details or {},
                now=now,
            )
            updated = conn.execute(
                "SELECT * FROM trusted_devices WHERE device_id = ?;",
                (device_id,),
            ).fetchone()
            conn.execute("COMMIT;")
            return self._row_to_record(updated), rev_epoch
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def revoke_device(
        self,
        device_id: str,
        *,
        reason: str = "owner_revoked",
        actor_id: Optional[str] = None,
    ) -> Tuple[Optional[TrustedDeviceRecord], int]:
        """Authoritatively revokes a device in SQLite and bumps `revocation_epoch` (IPC-independent)."""
        now = float(self.clock_fn())
        clean_reason = str(reason or "owner_revoked").strip()[:240]
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM trusted_devices WHERE device_id = ?;",
                (device_id,),
            ).fetchone()
            if row is None:
                ep_row = conn.execute(
                    "SELECT meta_value FROM device_registry_meta WHERE meta_key = 'revocation_epoch';"
                ).fetchone()
                conn.execute("COMMIT;")
                return None, int(ep_row["meta_value"]) if ep_row else 0
            rec = self._row_to_record(row)
            conn.execute(
                """
                UPDATE trusted_devices
                SET status = ?,
                    enrollment_code_sha256 = NULL,
                    bound_session_id = NULL,
                    revoked_at_epoch = COALESCE(revoked_at_epoch, ?),
                    revoked_at_utc = COALESCE(revoked_at_utc, ?),
                    revoke_reason = ?
                WHERE device_id = ?;
                """,
                (
                    DEVICE_STATUS_REVOKED,
                    now,
                    utc_iso_from_epoch(now),
                    clean_reason,
                    device_id,
                ),
            )
            new_epoch = self._bump_meta_counter_in_tx(conn, "revocation_epoch")
            self._append_audit_in_tx(
                conn,
                event_type="TRUSTED_DEVICE_REVOKED",
                device_id=device_id,
                actor_id=actor_id or rec.owner_actor,
                details={"reason": clean_reason, "revocation_epoch": new_epoch},
                now=now,
            )
            updated = conn.execute(
                "SELECT * FROM trusted_devices WHERE device_id = ?;",
                (device_id,),
            ).fetchone()
            conn.execute("COMMIT;")
            return self._row_to_record(updated), new_epoch
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def revoke_all_devices(
        self,
        *,
        reason: str = "owner_revoked_all",
        actor_id: str = "local_owner",
    ) -> Tuple[List[str], int]:
        """Authoritatively revokes all ACTIVE and PENDING devices and bumps `revocation_epoch`."""
        now = float(self.clock_fn())
        clean_reason = str(reason or "owner_revoked_all").strip()[:240]
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            rows = conn.execute(
                "SELECT device_id FROM trusted_devices WHERE status IN (?, ?);",
                (DEVICE_STATUS_ACTIVE, DEVICE_STATUS_PENDING),
            ).fetchall()
            revoked_ids = [str(r["device_id"]) for r in rows]
            conn.execute(
                """
                UPDATE trusted_devices
                SET status = ?,
                    enrollment_code_sha256 = NULL,
                    bound_session_id = NULL,
                    revoked_at_epoch = COALESCE(revoked_at_epoch, ?),
                    revoked_at_utc = COALESCE(revoked_at_utc, ?),
                    revoke_reason = ?
                WHERE status IN (?, ?);
                """,
                (
                    DEVICE_STATUS_REVOKED,
                    now,
                    utc_iso_from_epoch(now),
                    clean_reason,
                    DEVICE_STATUS_ACTIVE,
                    DEVICE_STATUS_PENDING,
                ),
            )
            new_epoch = self._bump_meta_counter_in_tx(conn, "revocation_epoch")
            self._append_audit_in_tx(
                conn,
                event_type="TRUSTED_DEVICE_REVOKE_ALL",
                device_id=None,
                actor_id=actor_id,
                details={
                    "revoked_device_ids": revoked_ids,
                    "count": len(revoked_ids),
                    "reason": clean_reason,
                    "revocation_epoch": new_epoch,
                },
                now=now,
            )
            conn.execute("COMMIT;")
            return revoked_ids, new_epoch
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def reconcile_expired_enrollments(self) -> List[str]:
        """Idempotently marks expired `PENDING_BROWSER_BIND` records as `EXPIRED` without touching `ACTIVE` records."""
        now = float(self.clock_fn())
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            expired = self._expire_stale_pending_in_tx(conn, now)
            conn.execute("COMMIT;")
            return expired
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def list_audit_events(self, *, limit: int = 100) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT * FROM device_audit_events ORDER BY audit_seq DESC LIMIT ?;",
                (max(1, min(int(limit), 1000)),),
            ).fetchall()
            out: List[Dict[str, Any]] = []
            for r in rows:
                out.append(
                    {
                        "audit_seq": int(r["audit_seq"]),
                        "event_type": str(r["event_type"]),
                        "device_id": r["device_id"],
                        "actor_id": r["actor_id"],
                        "details": json.loads(str(r["details_json"])),
                        "created_at_epoch": float(r["created_at_epoch"]),
                        "created_at_utc": str(r["created_at_utc"]),
                    }
                )
            return out
        finally:
            conn.close()
