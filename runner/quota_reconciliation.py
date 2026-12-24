"""Single-flight key locking and fail-closed Floodgate quota-ledger reconciliation.

Addresses Stage 1 real-smoke operational findings:
1. Prevents concurrent requests using the same dedicated Floodgate API key across both
   in-process threads and separate OS processes (`SingleFlightKeyLock`).
2. Captures verified pre-request and settled post-request snapshots from Floodgate's
   official read-only `/api/usage/token/` endpoint.
3. Explicitly handles temporary upstream in-flight quota holds (e.g., Stage 1 Call 2's
   `102 -> 264 -> 257` transient hold release) by requiring consecutive stable readings.
4. Preserves strict G3 safeguards: NEVER automatically releases or overwrites
   `UNRESOLVED_LIABILITY` on timed-out or failed runs without explicit auditable review.
"""

from __future__ import annotations

import hashlib
import os
import tempfile
import threading
import time
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import requests

from models import RunRecord
from runner.guard import SafetyBoundaryViolationError
from storage.db import (
    BenchmarkDB,
    ConcurrentDispatchException,
    micro_usd_to_usd,
    usd_to_micro_usd_ceiling,
)
from backend.platform_support.locks import lock_fd, unlock_fd
from backend.platform_support.local_ipc import current_user_id

OFFICIAL_FLOODGATE_USAGE_TOKEN_URL = "https://floodgate.dev/api/usage/token/"
FALLBACK_FLOODGATE_USAGE_TOKEN_URL = "https://api.floodgate.dev/api/usage/token/"


class ConcurrentBenchmarkKeyError(ConcurrentDispatchException, SafetyBoundaryViolationError):
    """Raised when a second request attempts to use the dedicated benchmark key concurrently."""


@dataclass(frozen=True)
class QuotaSnapshot:
    """Immutable read-only snapshot from Floodgate `/api/usage/token/`."""
    fetched_at_epoch: int
    total_granted: int
    total_used: int
    total_available: int
    unlimited_quota: bool
    raw_sha256: str


@dataclass(frozen=True)
class QuotaSettlementResult:
    """Outcome of polling `/api/usage/token/` until in-flight quota holds settle."""
    status: str  # "SETTLED" | "IN_FLIGHT_UNSETTLED" | "ERROR"
    pre_snapshot: QuotaSnapshot
    polls: Tuple[QuotaSnapshot, ...]
    settled_snapshot: Optional[QuotaSnapshot]
    observed_inflight_hold_release: bool
    peak_used_delta: Optional[int]
    settled_used_delta: Optional[int]
    settled_avail_delta: Optional[int]
    notes: str


class SingleFlightKeyLock:
    """
    Non-blocking single-flight lock scoped to the SHA-256 fingerprint of an API key.
    Guarantees at most one in-flight request uses the dedicated benchmark key at any instant,
    across both in-process threads and separate OS processes. Never logs or writes the raw key.
    """

    _thread_guard = threading.Lock()
    _active_fingerprints: set[str] = set()

    def __init__(self, api_key: str, lock_dir: Optional[Path] = None):
        if not api_key or not isinstance(api_key, str):
            raise SafetyBoundaryViolationError("SingleFlightKeyLock requires a non-empty API key.")
        self._fingerprint = hashlib.sha256(api_key.encode("utf-8")).hexdigest()[:16]
        if lock_dir is not None:
            self._lock_dir = Path(lock_dir)
        elif os.getenv("BENCHMARK_LOCK_DIR"):
            self._lock_dir = Path(os.environ["BENCHMARK_LOCK_DIR"])
        elif os.getenv("BENCHMARK_ISOLATED_TEST"):
            self._lock_dir = Path(tempfile.gettempdir()) / f"ai_model_benchmark_locks_{current_user_id()}"
        else:
            self._lock_dir = Path.home() / ".local" / "state" / "ai_model_benchmark" / "locks"
        self._lock_path = self._lock_dir / f"floodgate_key_{self._fingerprint}.lock"
        self._fd: Optional[int] = None
        self._in_process_acquired: bool = False

    @property
    def lock_path(self) -> Path:
        return self._lock_path

    def acquire(self) -> None:
        with self._thread_guard:
            if self._fingerprint in self._active_fingerprints:
                raise ConcurrentBenchmarkKeyError(
                    f"Single-flight violation: another in-process request is already active "
                    f"for benchmark key fingerprint '{self._fingerprint}'."
                )
            self._active_fingerprints.add(self._fingerprint)
            self._in_process_acquired = True

        try:
            self._lock_dir.mkdir(parents=True, exist_ok=True)
            try:
                os.chmod(str(self._lock_dir), 0o700)
            except Exception:
                pass
            fd = os.open(str(self._lock_path), os.O_CREAT | os.O_RDWR, 0o600)
            try:
                lock_fd(fd, exclusive=True, blocking=False)
            except (BlockingIOError, OSError) as exc:
                os.close(fd)
                raise ConcurrentBenchmarkKeyError(
                    f"Single-flight violation: another process currently holds the benchmark key lock "
                    f"('{self._fingerprint}'). Concurrent requests on the dedicated benchmark key are forbidden."
                ) from exc
            self._fd = fd
        except Exception:
            self._release_in_process()
            raise

    def _release_in_process(self) -> None:
        if self._in_process_acquired:
            with self._thread_guard:
                self._active_fingerprints.discard(self._fingerprint)
                self._in_process_acquired = False

    def release(self) -> None:
        try:
            if self._fd is not None:
                try:
                    unlock_fd(self._fd)
                finally:
                    os.close(self._fd)
                    self._fd = None
        finally:
            self._release_in_process()

    def __enter__(self) -> "SingleFlightKeyLock":
        self.acquire()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        self.release()


def fetch_token_quota_snapshot(
    api_key: str,
    session: Optional[Any] = None,
    timeout: float = 30.0,
    url: str = OFFICIAL_FLOODGATE_USAGE_TOKEN_URL,
    max_attempts: int = 7,
    retry_backoff_seconds: float = 1.5,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> QuotaSnapshot:
    """
    Executes a read-only GET against Floodgate `/api/usage/token/` and validates
    internal ledger consistency (`total_used + total_available == total_granted` when capped).

    Bounded retries apply strictly to transient network/TLS transport errors on this
    idempotent read-only GET endpoint (never used for paid POST dispatch).
    """
    if not api_key:
        raise ValueError("API key is required to fetch token quota snapshot.")
    attempts = max(1, int(max_attempts))
    last_exc: Optional[Exception] = None
    resp = None

    for attempt in range(attempts):
        target_url = url
        if session is None and url == OFFICIAL_FLOODGATE_USAGE_TOKEN_URL and (attempt % 2 == 1):
            target_url = FALLBACK_FLOODGATE_USAGE_TOKEN_URL
        ephemeral_sess = requests.Session() if session is None else None
        sess = session if session is not None else ephemeral_sess
        try:
            resp = sess.get(
                target_url,
                headers={"Authorization": f"Bearer {api_key}", "Accept": "application/json"},
                timeout=timeout,
                allow_redirects=False,
            )
            try:
                if getattr(resp, "status_code", None) != 200:
                    raise RuntimeError(
                        f"Quota snapshot GET failed with HTTP {getattr(resp, 'status_code', None)}."
                    )

                raw_bytes = getattr(resp, "content", b"")
                if not isinstance(raw_bytes, (bytes, bytearray)):
                    raw_bytes = str(getattr(resp, "text", "") or "").encode("utf-8")
                raw_sha = hashlib.sha256(bytes(raw_bytes)).hexdigest()

                payload = resp.json()
            finally:
                close_resp = getattr(resp, "close", None)
                if callable(close_resp):
                    try:
                        close_resp()
                    except Exception:
                        pass
            break
        except requests.exceptions.RequestException as exc:
            last_exc = exc
            if attempt + 1 < attempts:
                if retry_backoff_seconds > 0:
                    sleep_fn(min(retry_backoff_seconds * (2 ** attempt), 20.0))
                continue
            raise
        finally:
            if ephemeral_sess is not None:
                try:
                    ephemeral_sess.close()
                except Exception:
                    pass
    else:
        assert last_exc is not None
        raise last_exc

    if not isinstance(payload, dict):
        raise ValueError("Malformed quota snapshot JSON payload.")
    data = payload.get("data", payload)
    if not isinstance(data, dict):
        raise ValueError("Malformed quota snapshot 'data' object.")

    for field in ("total_granted", "total_used", "total_available"):
        v = data.get(field)
        if isinstance(v, bool) or not isinstance(v, int) or v < 0:
            raise ValueError(f"Invalid non-negative integer '{field}' in quota snapshot: {v!r}")

    total_granted = int(data["total_granted"])
    total_used = int(data["total_used"])
    total_available = int(data["total_available"])
    unlimited_quota = bool(data.get("unlimited_quota", False))

    if not unlimited_quota and (total_used + total_available != total_granted):
        raise ValueError(
            f"Inconsistent quota snapshot ledger: total_used ({total_used}) + "
            f"total_available ({total_available}) != total_granted ({total_granted})."
        )

    return QuotaSnapshot(
        fetched_at_epoch=int(time.time()),
        total_granted=total_granted,
        total_used=total_used,
        total_available=total_available,
        unlimited_quota=unlimited_quota,
        raw_sha256=raw_sha,
    )


def poll_settled_quota_snapshot(
    api_key: str,
    pre_snapshot: QuotaSnapshot,
    session: Optional[Any] = None,
    max_polls: int = 5,
    poll_interval_seconds: float = 2.0,
    min_stable_readings: int = 2,
    sleep_fn: Callable[[float], None] = time.sleep,
    timeout: float = 30.0,
    url: str = OFFICIAL_FLOODGATE_USAGE_TOKEN_URL,
) -> QuotaSettlementResult:
    """
    Polls `/api/usage/token/` post-request until `min_stable_readings` consecutive identical
    snapshots confirm that any temporary upstream in-flight quota hold has settled.
    """
    if max_polls < 1:
        raise ValueError("max_polls must be >= 1.")
    if min_stable_readings < 1 or min_stable_readings > max_polls:
        raise ValueError("min_stable_readings must be between 1 and max_polls.")

    polls: List[QuotaSnapshot] = []
    observed_hold_release = False
    consecutive_same = 0
    peak_used_delta: Optional[int] = None

    for idx in range(max_polls):
        if idx > 0 and poll_interval_seconds > 0:
            sleep_fn(poll_interval_seconds)
        try:
            snap = fetch_token_quota_snapshot(
                api_key=api_key,
                session=session,
                timeout=timeout,
                url=url,
                sleep_fn=sleep_fn,
            )
        except Exception as exc:
            return QuotaSettlementResult(
                status="ERROR",
                pre_snapshot=pre_snapshot,
                polls=tuple(polls),
                settled_snapshot=None,
                observed_inflight_hold_release=observed_hold_release,
                peak_used_delta=peak_used_delta,
                settled_used_delta=None,
                settled_avail_delta=None,
                notes=f"Quota poll {idx + 1} failed: {exc}",
            )

        delta_used = snap.total_used - pre_snapshot.total_used
        if peak_used_delta is None or delta_used > peak_used_delta:
            peak_used_delta = delta_used

        if polls:
            prev = polls[-1]
            if snap.total_used < prev.total_used:
                observed_hold_release = True
            if snap.total_used == prev.total_used and snap.total_available == prev.total_available:
                consecutive_same += 1
            else:
                consecutive_same = 1
        else:
            consecutive_same = 1

        polls.append(snap)

        if consecutive_same >= min_stable_readings:
            settled_used_delta = snap.total_used - pre_snapshot.total_used
            settled_avail_delta = pre_snapshot.total_available - snap.total_available
            note = (
                f"Settled after {len(polls)} poll(s) with {consecutive_same} consecutive identical readings "
                f"(used_delta={settled_used_delta}, peak_delta={peak_used_delta}, "
                f"inflight_hold_release={observed_hold_release})."
            )
            return QuotaSettlementResult(
                status="SETTLED",
                pre_snapshot=pre_snapshot,
                polls=tuple(polls),
                settled_snapshot=snap,
                observed_inflight_hold_release=observed_hold_release,
                peak_used_delta=peak_used_delta,
                settled_used_delta=settled_used_delta,
                settled_avail_delta=settled_avail_delta,
                notes=note,
            )

    return QuotaSettlementResult(
        status="IN_FLIGHT_UNSETTLED",
        pre_snapshot=pre_snapshot,
        polls=tuple(polls),
        settled_snapshot=None,
        observed_inflight_hold_release=observed_hold_release,
        peak_used_delta=peak_used_delta,
        settled_used_delta=None,
        settled_avail_delta=None,
        notes=(
            f"Quota ledger did not stabilize within {max_polls} poll(s) "
            f"(peak_delta={peak_used_delta}, inflight_hold_release={observed_hold_release})."
        ),
    )


def reconcile_run_with_quota_ledger(
    db: BenchmarkDB,
    run_record: RunRecord,
    reservation_id: str,
    settlement: QuotaSettlementResult,
    quota_units_per_usd: float = 500_000.0,
    single_flight_verified: bool = True,
) -> Dict[str, Any]:
    """
    Fail-closed reconciliation between a persisted RunRecord/reservation and settled
    `/api/usage/token/` quota deltas.

    Strict G3 invariants:
    - NEVER automatically releases or clears `UNRESOLVED_LIABILITY` on failed / timed-out runs.
      Observed provider quota deltas on `failed_unresolved` runs are returned as diagnostic
      evidence only; explicit operator review is required to call `db.reconcile_unresolved_reservation`.
    - NEVER reconciles when single-flight isolation is unverified or when the quota ledger
      is still fluctuating (`IN_FLIGHT_UNSETTLED`).
    - NEVER treats a zero or negative quota delta on a completed paid run as confirmed `$0.00`.
    """
    if run_record.status != "completed":
        return {
            "reconciled": False,
            "action": "PRESERVED_UNRESOLVED" if run_record.status == "failed_unresolved" else "NO_OP_NON_COMPLETED",
            "reservation_id": reservation_id,
            "run_id": run_record.run_id,
            "observed_settlement_status": settlement.status,
            "observed_inflight_hold_release": settlement.observed_inflight_hold_release,
            "observed_peak_used_delta": settlement.peak_used_delta,
            "observed_settled_used_delta": settlement.settled_used_delta,
            "reason": (
                "Non-completed or ambiguous transport outcome; preserving database liability status "
                "without automatic release. Explicit auditable operator review is required."
            ),
        }

    if not single_flight_verified:
        return {
            "reconciled": False,
            "action": "DEFERRED_NOT_SINGLE_FLIGHT",
            "reservation_id": reservation_id,
            "run_id": run_record.run_id,
            "reason": "Cannot attribute quota ledger delta without single-flight key isolation.",
        }

    if settlement.status != "SETTLED" or settlement.settled_snapshot is None:
        return {
            "reconciled": False,
            "action": "DEFERRED_IN_FLIGHT_UNSETTLED",
            "reservation_id": reservation_id,
            "run_id": run_record.run_id,
            "observed_inflight_hold_release": settlement.observed_inflight_hold_release,
            "observed_peak_used_delta": settlement.peak_used_delta,
            "reason": f"Quota ledger not settled ({settlement.status}): {settlement.notes}",
        }

    delta_used = settlement.settled_used_delta
    delta_avail = settlement.settled_avail_delta
    if delta_used is None or delta_avail is None or delta_used <= 0 or delta_used != delta_avail:
        return {
            "reconciled": False,
            "action": "DEFERRED_INCONSISTENT_OR_ZERO_DELTA",
            "reservation_id": reservation_id,
            "run_id": run_record.run_id,
            "observed_settled_used_delta": delta_used,
            "observed_settled_avail_delta": delta_avail,
            "reason": (
                f"Cannot confirm completed paid billing from non-positive or mismatched quota delta "
                f"(used_delta={delta_used}, avail_delta={delta_avail}). Never silently assuming $0.00."
            ),
        }

    settled_usd_dec = Decimal(delta_used) / Decimal(str(quota_units_per_usd))
    settled_usd = float(settled_usd_dec)
    settled_micro = usd_to_micro_usd_ceiling(settled_usd_dec)

    # Cross-check if inline response headers already claimed a confirmed charge
    if run_record.cost.is_actual_billed and run_record.cost.actual_billed_cost_usd is not None:
        inline_micro = usd_to_micro_usd_ceiling(Decimal(str(run_record.cost.actual_billed_cost_usd)))
        if abs(inline_micro - settled_micro) > 2:
            return {
                "reconciled": False,
                "action": "DISCREPANCY_DETECTED",
                "reservation_id": reservation_id,
                "run_id": run_record.run_id,
                "inline_micro_usd": inline_micro,
                "ledger_micro_usd": settled_micro,
                "reason": (
                    f"Inline billed amount ({inline_micro} micro-USD) diverges from settled quota ledger "
                    f"({settled_micro} micro-USD, {delta_used} quota units)."
                ),
            }
        return {
            "reconciled": True,
            "action": "VERIFIED_MATCHES_INLINE",
            "reservation_id": reservation_id,
            "run_id": run_record.run_id,
            "billed_quota_units": float(delta_used),
            "confirmed_cost_usd": settled_usd,
            "confirmed_micro_usd": settled_micro,
        }

    # Atomically persist confirmed billing on the completed run and reservation.
    # Supports:
    # 1. COMMITTED reservations (normal completed run with inline/token usage estimate).
    # 2. UNRESOLVED_LIABILITY reservations ONLY when the persisted DB run is strictly
    #    `status='completed'` with non-empty `response_text` (e.g., a complete valid SSE stream
    #    that omitted `usage` and conservatively held full worst-case liability pending
    #    verified single-flight quota-ledger settlement). Never promotes failed/interrupted runs.
    conn = db._get_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        cursor = conn.cursor()
        cursor.execute(
            "SELECT status, run_id, reserved_micro_usd FROM spending_reservations WHERE reservation_id = ?",
            (reservation_id,),
        )
        res_row = cursor.fetchone()
        if not res_row:
            conn.rollback()
            return {
                "reconciled": False,
                "action": "DEFERRED_RESERVATION_NOT_COMMITTED",
                "reservation_id": reservation_id,
                "run_id": run_record.run_id,
                "reason": f"Reservation '{reservation_id[:8]}' is MISSING.",
            }

        res_status = res_row["status"]
        if res_status == "COMMITTED":
            cursor.execute(
                "UPDATE costs SET actual_billed_cost_usd = ?, billed_quota_units = ?, is_actual_billed = 1 "
                "WHERE run_id = ?",
                (settled_usd, float(delta_used), run_record.run_id),
            )
            cursor.execute(
                "UPDATE spending_reservations SET actual_billed_micro_usd = ?, updated_at = ? "
                "WHERE reservation_id = ? AND status = 'COMMITTED'",
                (settled_micro, datetime.utcnow().isoformat(), reservation_id),
            )
            conn.commit()
            reconcile_action = "RECONCILED_COMMITTED"
        elif res_status == "UNRESOLVED_LIABILITY":
            # Double-verify persisted DB run state so failed/partial/empty runs can NEVER be promoted.
            cursor.execute(
                "SELECT status, response_text FROM runs WHERE run_id = ?",
                (run_record.run_id,),
            )
            db_run_row = cursor.fetchone()
            linked_res_run_id = res_row["run_id"]
            if (
                not run_record.response_text
                or not db_run_row
                or db_run_row["status"] != "completed"
                or not db_run_row["response_text"]
                or (linked_res_run_id is not None and linked_res_run_id != run_record.run_id)
            ):
                conn.rollback()
                return {
                    "reconciled": False,
                    "action": "PRESERVED_UNRESOLVED",
                    "reservation_id": reservation_id,
                    "run_id": run_record.run_id,
                    "reason": (
                        "Refusing automatic promotion of UNRESOLVED_LIABILITY reservation: "
                        "persisted DB run is missing, non-completed, empty, or mismatched."
                    ),
                }
            now = datetime.utcnow().isoformat()
            cursor.execute(
                "UPDATE spending_reservations "
                "SET status = 'COMMITTED', actual_billed_micro_usd = ?, run_id = ?, updated_at = ? "
                "WHERE reservation_id = ? AND status = 'UNRESOLVED_LIABILITY'",
                (settled_micro, run_record.run_id, now, reservation_id),
            )
            cursor.execute(
                "UPDATE costs SET actual_billed_cost_usd = ?, billed_quota_units = ?, is_actual_billed = 1 "
                "WHERE run_id = ?",
                (settled_usd, float(delta_used), run_record.run_id),
            )
            conn.commit()
            reconcile_action = "RECONCILED_UNRESOLVED_COMPLETED_STREAM"
        else:
            conn.rollback()
            return {
                "reconciled": False,
                "action": "DEFERRED_RESERVATION_NOT_COMMITTED",
                "reservation_id": reservation_id,
                "run_id": run_record.run_id,
                "reason": (
                    f"Reservation '{reservation_id[:8]}' is in status '{res_status}', "
                    "not COMMITTED or completed-stream UNRESOLVED_LIABILITY."
                ),
            }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    return {
        "reconciled": True,
        "action": reconcile_action,
        "reservation_id": reservation_id,
        "run_id": run_record.run_id,
        "billed_quota_units": float(delta_used),
        "confirmed_cost_usd": settled_usd,
        "confirmed_micro_usd": settled_micro,
        "observed_inflight_hold_release": settlement.observed_inflight_hold_release,
        "observed_peak_used_delta": settlement.peak_used_delta,
    }

