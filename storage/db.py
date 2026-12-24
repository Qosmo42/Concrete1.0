"""SQLite database persistence for benchmark runs, metrics, costs, and evaluations.

Guarantees run deduplication, atomic transactions, recovery of interrupted runs,
and cumulative spending calculations for budget enforcement.
"""

import os
import math
import time
import sqlite3
import json
import uuid
from pathlib import Path
from typing import Optional, List, Dict, Any, Tuple
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP, ROUND_CEILING

from models import (
    RunRecord, UsageMetrics, CostBreakdown,
    EvaluationResult, CacheExperimentRecord
)
from config import setup_logger
from backend.platform_support.processes import boot_time_epoch
from backend.platform_support.processes import pid_alive
logger = setup_logger("storage.db")

MICRO_USD_PER_USD = 1_000_000


class BudgetExceededException(Exception):
    """Raised when an operation would exceed configured spending ceiling."""
    pass


class DuplicateDispatchException(Exception):
    """Raised when an attempt is made to dispatch an already active or completed run."""
    pass


class UnauthorizedExecutionException(Exception):
    """Raised when an unauthorized entity attempts paid benchmark execution or ticket replay."""
    pass


class ConcurrentDispatchException(Exception):
    """Raised when a concurrent real paid dispatch violates single-flight execution."""
    pass


def usd_to_micro_usd(usd: Optional[float | Decimal]) -> int:
    """Converts a USD amount to integer micro-USD with safe HALF_UP rounding."""
    if usd is None:
        return 0
    d = Decimal(str(usd)) if not isinstance(usd, Decimal) else usd
    return int((d * Decimal(str(MICRO_USD_PER_USD))).to_integral_value(rounding=ROUND_HALF_UP))


def usd_to_micro_usd_ceiling(usd: Optional[float | Decimal]) -> int:
    """
    Converts a USD amount to integer micro-USD using ROUND_CEILING.
    Guarantees that positive financial liability reservations never underestimate
    calculated worst-case bounds by rounding toward positive infinity.
    """
    if usd is None:
        return 0
    d = Decimal(str(usd)) if not isinstance(usd, Decimal) else usd
    if d <= 0:
        return 0
    return int((d * Decimal(str(MICRO_USD_PER_USD))).to_integral_value(rounding=ROUND_CEILING))


def micro_usd_to_usd(micro_usd: Optional[int]) -> float:
    """Converts integer micro-USD to float USD."""
    if micro_usd is None:
        return 0.0
    return float(Decimal(micro_usd) / Decimal(str(MICRO_USD_PER_USD)))


def get_system_boot_time() -> float:
    """Returns the system boot time (Linux: /proc/stat), or 0.0 if unavailable."""
    try:
        return boot_time_epoch()
    except Exception:
        return 0.0


def is_pid_alive(pid: int, expected_boot_time: float = 0.0) -> bool:
    """Checks whether a process PID is currently alive on the host."""
    if pid <= 0:
        return False
    current_boot = get_system_boot_time()
    if expected_boot_time > 0 and current_boot > 0 and abs(current_boot - expected_boot_time) > 2.0:
        # System has rebooted since reservation was created
        return False
    return pid_alive(pid)  # never os.kill(pid, 0): on Windows that ends the process



class _ClosingConnection(sqlite3.Connection):
    """`with conn:` commits or rolls back as usual, then also closes the connection. sqlite3's own `with` leaves it
    open until garbage collection, and on Windows an open database file cannot be replaced or deleted."""

    def __exit__(self, *exc):
        try:
            return super().__exit__(*exc)
        finally:
            self.close()

class BenchmarkDB:
    """SQLite storage engine for the benchmark system."""

    def __init__(self, db_path: str = "benchmark.db"):
        resolved = Path(db_path)
        # If test isolation is active, prevent opening default benchmark.db
        if os.environ.get("BENCHMARK_ISOLATED_TEST"):
            if resolved.name == "benchmark.db" and not os.environ.get("BENCHMARK_ALLOW_DEFAULT_DB"):
                raise RuntimeError(
                    f"Test execution attempted to use production database '{db_path}'. "
                    "Tests must provide an isolated temporary database path."
                )
        self.db_path = resolved
        self.is_readonly = self.db_path.exists() and not os.access(self.db_path, os.W_OK)
        if not self.is_readonly:
            self.db_path.parent.mkdir(parents=True, exist_ok=True)
            self._init_schema()

    def _get_connection(self) -> sqlite3.Connection:
        if getattr(self, "is_readonly", False):
            conn = sqlite3.connect(f"file:{self.db_path.resolve()}?mode=ro", uri=True, timeout=10.0,
                                   factory=_ClosingConnection)
        else:
            conn = sqlite3.connect(str(self.db_path), timeout=10.0, factory=_ClosingConnection)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA busy_timeout = 5000;")
        return conn

    def _init_schema(self) -> None:
        """Initializes normalized database tables."""
        with self._get_connection() as conn:
            conn.executescript("""
                CREATE TABLE IF NOT EXISTS runs (
                    run_id TEXT PRIMARY KEY,
                    group_name TEXT NOT NULL,
                    model_name TEXT NOT NULL,
                    model_id TEXT NOT NULL,
                    scenario_id TEXT NOT NULL,
                    repetition_index INTEGER NOT NULL,
                    status TEXT NOT NULL,
                    is_mock INTEGER NOT NULL DEFAULT 1,
                    is_cache_experiment INTEGER NOT NULL DEFAULT 0,
                    cache_mode TEXT,
                    response_text TEXT,
                    error_message TEXT,
                    created_at TEXT NOT NULL,
                    completed_at TEXT
                );

                CREATE TABLE IF NOT EXISTS metrics (
                    run_id TEXT PRIMARY KEY,
                    input_tokens INTEGER,
                    output_tokens INTEGER,
                    reasoning_tokens INTEGER,
                    cache_read_tokens INTEGER,
                    cache_write_tokens INTEGER,
                    total_tokens INTEGER,
                    execution_latency_ms REAL NOT NULL,
                    request_errors INTEGER NOT NULL DEFAULT 0,
                    retry_count INTEGER NOT NULL DEFAULT 0,
                    FOREIGN KEY(run_id) REFERENCES runs(run_id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS costs (
                    run_id TEXT PRIMARY KEY,
                    list_price_input_rate REAL,
                    list_price_output_rate REAL,
                    estimated_cost_usd REAL,
                    actual_billed_cost_usd REAL,
                    billed_quota_units REAL,
                    is_actual_billed INTEGER NOT NULL DEFAULT 0,
                    FOREIGN KEY(run_id) REFERENCES runs(run_id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS evaluations (
                    run_id TEXT PRIMARY KEY,
                    model_name TEXT NOT NULL,
                    group_name TEXT NOT NULL,
                    scenario_id TEXT NOT NULL,
                    repetition_index INTEGER NOT NULL,
                    objective_passed INTEGER NOT NULL,
                    objective_score REAL NOT NULL,
                    rubric_score REAL NOT NULL,
                    composite_score REAL NOT NULL,
                    is_disqualified INTEGER NOT NULL DEFAULT 0,
                    disqualification_reason TEXT,
                    requires_human_review INTEGER NOT NULL DEFAULT 0,
                    human_review_reasons_json TEXT,
                    criteria_scores_json TEXT NOT NULL,
                    assertion_results_json TEXT NOT NULL,
                    evaluated_at TEXT NOT NULL,
                    FOREIGN KEY(run_id) REFERENCES runs(run_id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS cache_experiments (
                    experiment_id TEXT PRIMARY KEY,
                    model_name TEXT NOT NULL,
                    scenario_id TEXT NOT NULL,
                    cold_run_id TEXT NOT NULL,
                    warm_run_id TEXT NOT NULL,
                    cold_latency_ms REAL NOT NULL,
                    warm_latency_ms REAL NOT NULL,
                    latency_savings_pct REAL NOT NULL,
                    cold_cache_read_tokens INTEGER,
                    warm_cache_read_tokens INTEGER,
                    cold_billed_cost_usd REAL,
                    warm_billed_cost_usd REAL,
                    cost_savings_pct REAL,
                    caching_supported INTEGER NOT NULL,
                    notes TEXT,
                    is_mock INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS spending_reservations (
                    reservation_id TEXT PRIMARY KEY,
                    ticket_id TEXT NOT NULL,
                    session_id TEXT NOT NULL,
                    owner_pid INTEGER NOT NULL,
                    owner_boot_time REAL NOT NULL,
                    model_id TEXT NOT NULL,
                    scenario_id TEXT NOT NULL,
                    repetition_index INTEGER NOT NULL,
                    is_cache_experiment INTEGER NOT NULL DEFAULT 0,
                    reserved_micro_usd INTEGER NOT NULL,
                    status TEXT NOT NULL CHECK(status IN ('PENDING', 'COMMITTED', 'RELEASED', 'UNRESOLVED_LIABILITY')),
                    actual_billed_micro_usd INTEGER,
                    dispatched_to_network INTEGER NOT NULL DEFAULT 0,
                    run_id TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY(run_id) REFERENCES runs(run_id) ON DELETE SET NULL
                );

                CREATE TABLE IF NOT EXISTS execution_tickets (
                    ticket_id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    group_name TEXT NOT NULL,
                    budget_micro_usd INTEGER NOT NULL,
                    max_request_micro_usd INTEGER,
                    scope_hash TEXT NOT NULL,
                    request_scope_json TEXT,
                    status TEXT NOT NULL CHECK(status IN ('ACTIVE', 'COMPLETED', 'REVOKED')),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_runs_lookup 
                ON runs(model_name, scenario_id, repetition_index, is_mock, is_cache_experiment, cache_mode);
                
                CREATE INDEX IF NOT EXISTS idx_runs_group ON runs(group_name);
                CREATE INDEX IF NOT EXISTS idx_res_status ON spending_reservations(status);
                CREATE INDEX IF NOT EXISTS idx_res_lookup ON spending_reservations(model_id, scenario_id, repetition_index, is_cache_experiment);
                CREATE UNIQUE INDEX IF NOT EXISTS idx_res_active_unique
                ON spending_reservations(model_id, scenario_id, repetition_index, is_cache_experiment)
                WHERE status IN ('PENDING', 'COMMITTED', 'UNRESOLVED_LIABILITY');
                CREATE INDEX IF NOT EXISTS idx_res_ticket ON spending_reservations(ticket_id);
            """)

            # Schema migration check: ensure is_mock exists in cache_experiments
            cursor = conn.cursor()
            cursor.execute("PRAGMA table_info(cache_experiments);")
            columns = [row["name"] for row in cursor.fetchall()]
            if "is_mock" not in columns:
                cursor.execute("ALTER TABLE cache_experiments ADD COLUMN is_mock INTEGER NOT NULL DEFAULT 0;")

            # Schema migration check: ensure is_cache_experiment exists in spending_reservations
            cursor.execute("PRAGMA table_info(spending_reservations);")
            res_cols = [row["name"] for row in cursor.fetchall()]
            if "is_cache_experiment" not in res_cols:
                cursor.execute("ALTER TABLE spending_reservations ADD COLUMN is_cache_experiment INTEGER NOT NULL DEFAULT 0;")

            # Schema migration check: ensure human review columns exist in evaluations
            cursor.execute("PRAGMA table_info(evaluations);")
            eval_cols = [row["name"] for row in cursor.fetchall()]
            if "requires_human_review" not in eval_cols:
                cursor.execute("ALTER TABLE evaluations ADD COLUMN requires_human_review INTEGER NOT NULL DEFAULT 0;")
            if "human_review_reasons_json" not in eval_cols:
                cursor.execute("ALTER TABLE evaluations ADD COLUMN human_review_reasons_json TEXT;")

            # Schema migration check: ensure max_request_micro_usd and request_scope_json exist in execution_tickets
            cursor.execute("PRAGMA table_info(execution_tickets);")
            ticket_cols = [row["name"] for row in cursor.fetchall()]
            if "max_request_micro_usd" not in ticket_cols:
                cursor.execute("ALTER TABLE execution_tickets ADD COLUMN max_request_micro_usd INTEGER;")
            if "request_scope_json" not in ticket_cols:
                cursor.execute("ALTER TABLE execution_tickets ADD COLUMN request_scope_json TEXT;")

    def save_run(self, run: RunRecord, reservation_id: Optional[str] = None) -> None:
        """Saves a run record, metrics, and cost breakdown in a single transaction."""
        with self._get_connection() as conn:
            conn.execute("""
                INSERT OR REPLACE INTO runs (
                    run_id, group_name, model_name, model_id, scenario_id,
                    repetition_index, status, is_mock, is_cache_experiment,
                    cache_mode, response_text, error_message, created_at, completed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                run.run_id, run.group, run.model_name, run.model_id, run.scenario_id,
                run.repetition_index, run.status, 1 if run.is_mock else 0,
                1 if run.is_cache_experiment else 0, run.cache_mode,
                run.response_text, run.error_message, run.created_at, run.completed_at
            ))

            conn.execute("""
                INSERT OR REPLACE INTO metrics (
                    run_id, input_tokens, output_tokens, reasoning_tokens,
                    cache_read_tokens, cache_write_tokens, total_tokens,
                    execution_latency_ms, request_errors, retry_count
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                run.run_id, run.metrics.input_tokens, run.metrics.output_tokens,
                run.metrics.reasoning_tokens, run.metrics.cache_read_tokens,
                run.metrics.cache_write_tokens, run.metrics.total_tokens,
                run.metrics.execution_latency_ms, run.metrics.request_errors,
                run.metrics.retry_count
            ))

            conn.execute("""
                INSERT OR REPLACE INTO costs (
                    run_id, list_price_input_rate, list_price_output_rate,
                    estimated_cost_usd, actual_billed_cost_usd,
                    billed_quota_units, is_actual_billed
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (
                run.run_id, run.cost.list_price_input_rate, run.cost.list_price_output_rate,
                run.cost.estimated_cost_usd, run.cost.actual_billed_cost_usd,
                run.cost.billed_quota_units, 1 if run.cost.is_actual_billed else 0
            ))

            if reservation_id:
                conn.execute(
                    "UPDATE spending_reservations SET run_id = ? WHERE reservation_id = ?",
                    (run.run_id, reservation_id)
                )
            elif not run.is_mock:
                conn.execute("""
                    UPDATE spending_reservations SET run_id = ?
                    WHERE (model_id = ? OR model_id = ?) AND scenario_id = ? AND repetition_index = ?
                      AND is_cache_experiment = ?
                      AND run_id IS NULL AND status IN ('COMMITTED', 'UNRESOLVED_LIABILITY')
                """, (
                    run.run_id,
                    run.model_id,
                    run.model_name,
                    run.scenario_id,
                    run.repetition_index,
                    1 if run.is_cache_experiment else 0
                ))

    def save_evaluation(self, eval_res: EvaluationResult) -> None:
        """Saves evaluation scores for a run."""
        with self._get_connection() as conn:
            conn.execute("""
                INSERT OR REPLACE INTO evaluations (
                    run_id, model_name, group_name, scenario_id, repetition_index,
                    objective_passed, objective_score, rubric_score, composite_score,
                    is_disqualified, disqualification_reason, requires_human_review,
                    human_review_reasons_json, criteria_scores_json,
                    assertion_results_json, evaluated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                eval_res.run_id, eval_res.model_name, eval_res.group, eval_res.scenario_id,
                eval_res.repetition_index, 1 if eval_res.objective_passed else 0,
                eval_res.objective_score, eval_res.rubric_score, eval_res.composite_score,
                1 if eval_res.is_disqualified else 0, eval_res.disqualification_reason,
                1 if eval_res.requires_human_review else 0,
                json.dumps(eval_res.human_review_reasons),
                json.dumps(eval_res.criteria_scores),
                json.dumps(eval_res.assertion_results),
                eval_res.evaluated_at
            ))

    def save_cache_experiment(self, exp: CacheExperimentRecord) -> None:
        """Saves a cache experiment record."""
        with self._get_connection() as conn:
            conn.execute("""
                INSERT OR REPLACE INTO cache_experiments (
                    experiment_id, model_name, scenario_id, cold_run_id, warm_run_id,
                    cold_latency_ms, warm_latency_ms, latency_savings_pct,
                    cold_cache_read_tokens, warm_cache_read_tokens,
                    cold_billed_cost_usd, warm_billed_cost_usd, cost_savings_pct,
                    caching_supported, notes, is_mock, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                exp.experiment_id, exp.model_name, exp.scenario_id, exp.cold_run_id,
                exp.warm_run_id, exp.cold_latency_ms, exp.warm_latency_ms,
                exp.latency_savings_pct, exp.cold_cache_read_tokens, exp.warm_cache_read_tokens,
                exp.cold_billed_cost_usd, exp.warm_billed_cost_usd, exp.cost_savings_pct,
                1 if exp.caching_supported else 0, exp.notes, 1 if exp.is_mock else 0, exp.created_at
            ))

    def has_completed_run(
        self,
        model_name: str,
        scenario_id: str,
        repetition_index: int,
        is_cache_experiment: bool = False,
        cache_mode: Optional[str] = None,
        is_mock: Optional[bool] = None
    ) -> bool:
        """Checks if a specific run has already completed successfully (for resume support)."""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            query = """
                SELECT 1 FROM runs
                WHERE (model_name = ? OR model_id = ?)
                  AND scenario_id = ?
                  AND repetition_index = ?
                  AND is_cache_experiment = ?
                  AND status = 'completed'
            """
            params: List[Any] = [
                model_name,
                model_name,
                scenario_id,
                repetition_index,
                1 if is_cache_experiment else 0
            ]
            if cache_mode is not None:
                query += " AND cache_mode = ?"
                params.append(cache_mode)
            if is_mock is not None:
                query += " AND is_mock = ?"
                params.append(1 if is_mock else 0)
            query += " LIMIT 1"
            cursor.execute(query, params)
            return cursor.fetchone() is not None

    def get_effective_liability_micro_usd(self, conn: Optional[sqlite3.Connection] = None) -> int:
        """
        Calculates total real liability in integer micro-USD.
        Triple-partitioned:
        1. Legacy completed real runs in costs (r.is_mock = 0) not linked to a committed/unresolved reservation.
        2. Committed reservations in spending_reservations.
        3. Pending active reservations.
        4. Unresolved liabilities held at conservative worst-case cost.
        Guarantees ZERO double-counting and strictly preserves all r.is_mock = 0 charges
        (untrusted response text or unknown provenance can NEVER turn real charges into $0.00).
        """
        query = """
            SELECT 
                (
                    SELECT COALESCE(SUM(CAST(ROUND(COALESCE(c.actual_billed_cost_usd, c.estimated_cost_usd, 0.0) * 1000000) AS INTEGER)), 0)
                    FROM costs c
                    JOIN runs r ON c.run_id = r.run_id
                    WHERE r.is_mock = 0
                      AND c.run_id NOT IN (
                          SELECT run_id FROM spending_reservations 
                          WHERE run_id IS NOT NULL AND status IN ('COMMITTED', 'UNRESOLVED_LIABILITY')
                      )
                ) +
                (
                    SELECT COALESCE(SUM(actual_billed_micro_usd), 0)
                    FROM spending_reservations
                    WHERE status = 'COMMITTED'
                ) +
                (
                    SELECT COALESCE(SUM(reserved_micro_usd), 0)
                    FROM spending_reservations
                    WHERE status = 'PENDING'
                ) +
                (
                    SELECT COALESCE(SUM(COALESCE(actual_billed_micro_usd, reserved_micro_usd)), 0)
                    FROM spending_reservations
                    WHERE status = 'UNRESOLVED_LIABILITY'
                ) AS total_liability_micro_usd
        """
        if conn is not None:
            cursor = conn.cursor()
            cursor.execute(query)
            row = cursor.fetchone()
            return int(row["total_liability_micro_usd"]) if row and row["total_liability_micro_usd"] else 0
        else:
            with self._get_connection() as c:
                cursor = c.cursor()
                cursor.execute(query)
                row = cursor.fetchone()
                return int(row["total_liability_micro_usd"]) if row and row["total_liability_micro_usd"] else 0

    def get_real_spent_usd(self) -> float:
        """Calculates cumulative actual billed cost and liabilities for REAL paid API runs only in USD."""
        return micro_usd_to_usd(self.get_effective_liability_micro_usd())

    def get_mock_simulated_spent_usd(self) -> float:
        """Calculates cumulative simulated cost for MOCK runs only (r.is_mock = 1; no real charges)."""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT 
                    COALESCE(SUM(COALESCE(c.actual_billed_cost_usd, c.estimated_cost_usd, 0.0)), 0.0) as mock_spent
                FROM costs c
                JOIN runs r ON c.run_id = r.run_id
                WHERE r.is_mock = 1
            """)
            row = cursor.fetchone()
            return float(row["mock_spent"]) if row else 0.0

    def get_total_spent_usd(self, include_mock: bool = False) -> float:
        """
        Calculates cumulative spend across runs in USD.
        Defaults to REAL spent and liabilities (include_mock=False).
        """
        if include_mock:
            return self.get_real_spent_usd() + self.get_mock_simulated_spent_usd()
        return self.get_real_spent_usd()

    def _reconcile_orphaned_locked(self, conn: sqlite3.Connection) -> int:
        """
        Reconciles orphaned PENDING reservations within an existing open transaction.
        Checks owner_pid and owner_boot_time.
        If owner process is DEAD:
          - dispatched_to_network == 0 -> RELEASED ($0 liability, unsent)
          - dispatched_to_network == 1 -> UNRESOLVED_LIABILITY (retains worst-case liability)
        Never modifies reservations belonging to living processes.
        """
        cursor = conn.cursor()
        cursor.execute("""
            SELECT reservation_id, owner_pid, owner_boot_time, dispatched_to_network
            FROM spending_reservations
            WHERE status = 'PENDING'
        """)
        rows = cursor.fetchall()
        reconciled = 0
        now = datetime.utcnow().isoformat()
        for row in rows:
            pid = row["owner_pid"]
            boot_time = row["owner_boot_time"]
            dispatched = row["dispatched_to_network"]
            res_id = row["reservation_id"]
            if not is_pid_alive(pid, boot_time):
                new_status = "UNRESOLVED_LIABILITY" if dispatched else "RELEASED"
                cursor.execute("""
                    UPDATE spending_reservations
                    SET status = ?, updated_at = ?
                    WHERE reservation_id = ? AND status = 'PENDING'
                """, (new_status, now, res_id))
                reconciled += 1
                logger.warning(
                    "Reconciled orphaned reservation %s from dead PID %d: status -> %s (dispatched=%d)",
                    res_id[:8], pid, new_status, dispatched
                )
        return reconciled

    def reconcile_orphaned_reservations(self) -> int:
        """Public method to reconcile dead-process reservations."""
        conn = self._get_connection()
        try:
            conn.execute("BEGIN IMMEDIATE")
            reconciled = self._reconcile_orphaned_locked(conn)
            conn.commit()
            return reconciled
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def acquire_reservation(
        self,
        ticket_id: str,
        session_id: str,
        model_id: str,
        scenario_id: str,
        repetition_index: int,
        worst_case_micro_usd: int,
        budget_ceiling_micro_usd: int,
        is_cache_experiment: bool = False,
        require_active_ticket: bool = False,
        max_request_micro_usd: Optional[int] = None,
        single_flight: bool = False,
        enforce_budget_ceiling: bool = True,
    ) -> str:
        """
        Atomically acquires an in-flight spending reservation using BEGIN IMMEDIATE to serialize
        concurrent processes on SQLite. Enforces ticket state, session binding, duplicate protection,
        single-flight isolation, and (when `enforce_budget_ceiling=True`) budget ceiling invariants.
        """
        if worst_case_micro_usd <= 0:
            raise ValueError(f"Invalid worst_case_micro_usd ({worst_case_micro_usd}): must be > 0.")
        if enforce_budget_ceiling:
            if budget_ceiling_micro_usd <= 0:
                raise BudgetExceededException(
                    f"Invalid budget_ceiling_micro_usd ({budget_ceiling_micro_usd}): must be > 0."
                )
            if max_request_micro_usd is not None and max_request_micro_usd <= 0:
                raise BudgetExceededException(
                    f"Invalid max_request_micro_usd ({max_request_micro_usd}): must be > 0."
                )

        is_signed_ticket = bool(ticket_id and ":" in ticket_id)
        if is_signed_ticket:
            t_parts = ticket_id.strip().split(":")
            if len(t_parts) != 7:
                raise UnauthorizedExecutionException("Reservation rejected: malformed signed execution ticket.")
            if t_parts[1].lower() != "real":
                raise UnauthorizedExecutionException(
                    f"Reservation rejected: ticket mode '{t_parts[1]}' is not authorized for real paid reservation."
                )
            try:
                t_expires = int(t_parts[5])
            except ValueError:
                raise UnauthorizedExecutionException("Reservation rejected: invalid expiration timestamp in ticket.")
            if int(time.time()) > t_expires:
                raise UnauthorizedExecutionException("Reservation rejected: execution ticket has expired.")

        normalized_ticket_id = ticket_id.split(":")[0] if is_signed_ticket else ticket_id
        if not normalized_ticket_id:
            raise UnauthorizedExecutionException("Reservation rejected: missing execution ticket_id.")

        is_cache_int = 1 if is_cache_experiment else 0
        conn = self._get_connection()
        try:
            conn.execute("BEGIN IMMEDIATE")
            cursor = conn.cursor()

            # 0. Verify execution ticket state & binding if ticket is registered in execution_tickets
            cursor.execute(
                "SELECT ticket_id, session_id, mode, group_name, budget_micro_usd, max_request_micro_usd, status "
                "FROM execution_tickets WHERE ticket_id = ?",
                (normalized_ticket_id,)
            )
            ticket_row = cursor.fetchone()
            if (require_active_ticket or is_signed_ticket) and not ticket_row:
                raise UnauthorizedExecutionException(
                    f"Reservation rejected: execution ticket '{normalized_ticket_id[:8]}' has not been claimed in execution_tickets."
                )
            ticket_max_req_micro: Optional[int] = None
            if ticket_row:
                if ticket_row["status"] != "ACTIVE":
                    raise UnauthorizedExecutionException(
                        f"Reservation rejected: execution ticket '{normalized_ticket_id[:8]}' is in status '{ticket_row['status']}', not ACTIVE."
                    )
                if str(ticket_row["mode"] or "real").lower() != "real":
                    raise UnauthorizedExecutionException(
                        f"Reservation rejected: execution ticket '{normalized_ticket_id[:8]}' has mode '{ticket_row['mode']}', expected 'real'."
                    )
                if ticket_row["session_id"] and (not session_id or ticket_row["session_id"] != session_id):
                    raise UnauthorizedExecutionException(
                        f"Reservation rejected: session_id '{session_id}' does not match ticket session '{ticket_row['session_id']}'."
                    )
                t_group = str(ticket_row["group_name"] or "all").upper()
                if t_group not in ("ALL", "*"):
                    from registry import APPROVED_CANDIDATES
                    cand_obj = APPROVED_CANDIDATES.get(model_id)
                    item_group = cand_obj.group if cand_obj else (
                        "A" if str(scenario_id).startswith("scenario_a")
                        else "B" if str(scenario_id).startswith("scenario_b")
                        else None
                    )
                    if item_group and item_group.upper() != t_group:
                        raise UnauthorizedExecutionException(
                            f"Reservation rejected: item group '{item_group}' does not match ticket group '{ticket_row['group_name']}'."
                        )
                if enforce_budget_ceiling:
                    ticket_budget_micro = int(ticket_row["budget_micro_usd"])
                    if budget_ceiling_micro_usd > ticket_budget_micro:
                        raise UnauthorizedExecutionException(
                            f"Reservation rejected: requested cumulative budget ceiling ({budget_ceiling_micro_usd} micro-USD) "
                            f"exceeds ticket cumulative budget ceiling ({ticket_budget_micro} micro-USD)."
                        )
                    if ticket_row["max_request_micro_usd"] is not None:
                        ticket_max_req_micro = int(ticket_row["max_request_micro_usd"])
                        if max_request_micro_usd is not None and max_request_micro_usd > ticket_max_req_micro:
                            raise UnauthorizedExecutionException(
                                f"Reservation rejected: requested per-request ceiling ({max_request_micro_usd} micro-USD) "
                                f"exceeds ticket per-request ceiling ({ticket_max_req_micro} micro-USD)."
                            )

            # 1. Reconcile dead-process orphaned reservations
            self._reconcile_orphaned_locked(conn)

            # 1b. Enforce sequential single-flight isolation when enabled
            if single_flight:
                cursor.execute(
                    "SELECT reservation_id, model_id, scenario_id, owner_pid FROM spending_reservations "
                    "WHERE status = 'PENDING' LIMIT 1"
                )
                active_pending = cursor.fetchone()
                if active_pending:
                    raise ConcurrentDispatchException(
                        f"Single-flight violation: active PENDING reservation '{active_pending['reservation_id'][:8]}' "
                        f"({active_pending['model_id']} / {active_pending['scenario_id']}, PID {active_pending['owner_pid']}) "
                        "is already in flight. Concurrent real requests are strictly prohibited."
                    )

            # 2. Check for duplicate dispatch within the same execution namespace (baseline vs cache)
            cursor.execute("""
                SELECT status FROM spending_reservations
                WHERE model_id = ? AND scenario_id = ? AND repetition_index = ?
                  AND is_cache_experiment = ?
                  AND status IN ('PENDING', 'COMMITTED', 'UNRESOLVED_LIABILITY')
                LIMIT 1
            """, (model_id, scenario_id, repetition_index, is_cache_int))
            existing_res = cursor.fetchone()
            if existing_res:
                raise DuplicateDispatchException(
                    f"Item ({model_id}, {scenario_id}, rep {repetition_index}, cache={is_cache_experiment}) "
                    f"already has active reservation with status '{existing_res['status']}'."
                )

            cursor.execute("""
                SELECT 1 FROM runs
                WHERE (model_id = ? OR model_name = ?)
                  AND scenario_id = ?
                  AND repetition_index = ?
                  AND is_mock = 0
                  AND is_cache_experiment = ?
                  AND status = 'completed'
                LIMIT 1
            """, (model_id, model_id, scenario_id, repetition_index, is_cache_int))
            if cursor.fetchone():
                raise DuplicateDispatchException(
                    f"Item ({model_id}, {scenario_id}, rep {repetition_index}, cache={is_cache_experiment}) "
                    "already completed in real runs table."
                )

            if enforce_budget_ceiling:
                # 3a. Enforce independent per-request ceiling (prior committed spend can NEVER inflate this ceiling)
                req_caps = [c for c in (ticket_max_req_micro, max_request_micro_usd) if c is not None]
                if req_caps:
                    effective_req_cap = min(req_caps)
                    if worst_case_micro_usd > effective_req_cap:
                        raise BudgetExceededException(
                            f"PER-REQUEST BUDGET CEILING BREACH: Worst-case request cost {worst_case_micro_usd} micro-USD "
                            f"(${micro_usd_to_usd(worst_case_micro_usd):.6f}) exceeds per-request limit "
                            f"{effective_req_cap} micro-USD (${micro_usd_to_usd(effective_req_cap):.6f})."
                        )

                # 3b. Enforce shared cumulative budget ceiling across all real liabilities
                current_liability = self.get_effective_liability_micro_usd(conn)
                if current_liability + worst_case_micro_usd > budget_ceiling_micro_usd:
                    raise BudgetExceededException(
                        f"BUDGET CEILING BREACH: Current liability is {current_liability} micro-USD (${micro_usd_to_usd(current_liability):.4f}), "
                        f"plus worst-case cost {worst_case_micro_usd} micro-USD (${micro_usd_to_usd(worst_case_micro_usd):.4f}) "
                        f"exceeds authorized limit {budget_ceiling_micro_usd} micro-USD (${micro_usd_to_usd(budget_ceiling_micro_usd):.4f})."
                    )

            # 4. Insert PENDING reservation
            reservation_id = str(uuid.uuid4())
            now = datetime.utcnow().isoformat()
            cursor.execute("""
                INSERT INTO spending_reservations (
                    reservation_id, ticket_id, session_id, owner_pid, owner_boot_time,
                    model_id, scenario_id, repetition_index, is_cache_experiment, reserved_micro_usd,
                    status, actual_billed_micro_usd, dispatched_to_network,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', NULL, 0, ?, ?)
            """, (
                reservation_id, normalized_ticket_id, session_id, os.getpid(), get_system_boot_time(),
                model_id, scenario_id, repetition_index, is_cache_int, worst_case_micro_usd,
                now, now
            ))
            conn.commit()
            return reservation_id
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def mark_reservation_dispatched(self, reservation_id: str) -> None:
        """Transactionally sets dispatched_to_network = 1 immediately before network request."""
        with self._get_connection() as conn:
            now = datetime.utcnow().isoformat()
            conn.execute("""
                UPDATE spending_reservations
                SET dispatched_to_network = 1, updated_at = ?
                WHERE reservation_id = ?
            """, (now, reservation_id))
            conn.commit()

    def settle_reservation(
        self,
        reservation_id: str,
        status: str,
        actual_billed_micro_usd: Optional[int] = None,
        run_id: Optional[str] = None
    ) -> bool:
        """
        Idempotently settles a reservation. Only updates if status is currently PENDING.
        Returns True if updated, False if already settled (no-op).
        """
        with self._get_connection() as conn:
            cursor = conn.cursor()
            now = datetime.utcnow().isoformat()
            cursor.execute("""
                UPDATE spending_reservations
                SET status = ?, actual_billed_micro_usd = ?, run_id = ?, updated_at = ?
                WHERE reservation_id = ? AND status = 'PENDING'
            """, (status, actual_billed_micro_usd, run_id, now, reservation_id))
            conn.commit()
            return cursor.rowcount > 0

    def reconcile_unresolved_reservation(
        self,
        reservation_id: str,
        confirmed_cost_usd: float,
        billed_quota_units: Optional[float] = None,
        run_status: str = "failed"
    ) -> bool:
        """
        Reconciles an UNRESOLVED_LIABILITY reservation (G3) once authoritative provider billing
        evidence establishes either $0.00 cost (RELEASED) or confirmed partial/full cost (COMMITTED).
        Raises ValueError if confirmed_cost_usd is invalid/non-finite/negative.
        """
        if isinstance(confirmed_cost_usd, bool) or not isinstance(confirmed_cost_usd, (int, float)):
            raise ValueError("Reconciliation requires numeric confirmed_cost_usd.")
        cost_f = float(confirmed_cost_usd)
        if not math.isfinite(cost_f) or cost_f < 0.0:
            raise ValueError(f"Invalid confirmed_cost_usd for reconciliation: {confirmed_cost_usd!r}")
        if billed_quota_units is not None:
            if isinstance(billed_quota_units, bool) or not isinstance(billed_quota_units, (int, float)):
                raise ValueError("Invalid billed_quota_units for reconciliation.")
            if not math.isfinite(float(billed_quota_units)) or float(billed_quota_units) < 0.0:
                raise ValueError("Negative or non-finite billed_quota_units rejected.")

        if cost_f == 0.0:
            new_res_status = "RELEASED"
            billed_micro = 0
        else:
            new_res_status = "COMMITTED"
            billed_micro = usd_to_micro_usd_ceiling(cost_f)

        conn = self._get_connection()
        try:
            conn.execute("BEGIN IMMEDIATE")
            cursor = conn.cursor()
            cursor.execute(
                "SELECT status, run_id FROM spending_reservations WHERE reservation_id = ?",
                (reservation_id,)
            )
            row = cursor.fetchone()
            if not row or row["status"] != "UNRESOLVED_LIABILITY":
                conn.rollback()
                return False

            now = datetime.utcnow().isoformat()
            cursor.execute("""
                UPDATE spending_reservations
                SET status = ?, actual_billed_micro_usd = ?, updated_at = ?
                WHERE reservation_id = ? AND status = 'UNRESOLVED_LIABILITY'
            """, (new_res_status, billed_micro, now, reservation_id))
            updated = cursor.rowcount > 0

            linked_run_id = row["run_id"]
            if updated and linked_run_id:
                cursor.execute(
                    "UPDATE runs SET status = ? WHERE run_id = ? AND status = 'failed_unresolved'",
                    (run_status, linked_run_id)
                )
                cursor.execute("""
                    UPDATE costs
                    SET actual_billed_cost_usd = ?, billed_quota_units = ?, is_actual_billed = 1
                    WHERE run_id = ?
                """, (cost_f, billed_quota_units, linked_run_id))

            conn.commit()
            return updated
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def claim_execution_ticket(
        self,
        ticket: str,
        session_id: str,
        max_request_micro_usd: Optional[int] = None,
        endpoint_path: Optional[str] = None,
        request_params_scope: Optional[Dict[str, Any]] = None,
    ) -> None:
        """
        Atomically records ticket claim for single-use session execution.
        Raises UnauthorizedExecutionException if ticket has already been consumed (replay protection).
        Optionally binds endpoint_path and request_params_scope for dispatch-time verification.
        """
        parts = ticket.strip().split(":")
        if len(parts) != 7:
            raise ValueError("Malformed execution ticket structure.")
        ticket_id, mode, group, budget_str, scope_hash, expires_str, signature = parts
        try:
            budget_micro = int(budget_str)
        except ValueError:
            raise ValueError("Invalid budget in ticket.")
        if max_request_micro_usd is not None:
            if isinstance(max_request_micro_usd, bool) or not isinstance(max_request_micro_usd, int) or max_request_micro_usd <= 0:
                raise ValueError("Invalid max_request_micro_usd in ticket claim.")
            if max_request_micro_usd > budget_micro:
                raise UnauthorizedExecutionException(
                    f"Ticket claim rejected: per-request ceiling ({max_request_micro_usd} micro-USD) "
                    f"exceeds cumulative ticket budget ({budget_micro} micro-USD)."
                )
        request_scope_json: Optional[str] = None
        if endpoint_path is not None or request_params_scope is not None:
            if endpoint_path is not None and (
                not isinstance(endpoint_path, str) or not endpoint_path.strip().startswith("/")
            ):
                raise ValueError(f"Invalid endpoint_path '{endpoint_path}' in ticket claim.")
            if request_params_scope is not None and not isinstance(request_params_scope, dict):
                raise ValueError("Invalid request_params_scope in ticket claim: must be a dict.")
            request_scope_json = json.dumps(
                {
                    "endpoint_path": endpoint_path.strip() if isinstance(endpoint_path, str) else None,
                    "request_params_scope": request_params_scope,
                },
                sort_keys=True,
                separators=(",", ":"),
            )

        conn = self._get_connection()
        try:
            conn.execute("BEGIN IMMEDIATE")
            cursor = conn.cursor()
            cursor.execute(
                "SELECT ticket_id, session_id, status FROM execution_tickets WHERE ticket_id = ?",
                (ticket_id,)
            )
            existing = cursor.fetchone()
            if existing:
                raise UnauthorizedExecutionException(
                    f"Execution ticket {ticket_id[:8]} has already been consumed (Session: {existing['session_id']}, Status: {existing['status']}). "
                    "Replay or reuse is strictly prohibited."
                )
            now = datetime.utcnow().isoformat()
            cursor.execute("""
                INSERT INTO execution_tickets (
                    ticket_id, session_id, mode, group_name, budget_micro_usd, max_request_micro_usd,
                    scope_hash, request_scope_json, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
            """, (
                ticket_id, session_id, mode, group, budget_micro, max_request_micro_usd,
                scope_hash, request_scope_json, now, now
            ))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def complete_execution_ticket(self, ticket_id: str) -> None:
        """Marks a ticket session as COMPLETED."""
        with self._get_connection() as conn:
            now = datetime.utcnow().isoformat()
            conn.execute("""
                UPDATE execution_tickets
                SET status = 'COMPLETED', updated_at = ?
                WHERE ticket_id = ? AND status = 'ACTIVE'
            """, (now, ticket_id))
            conn.commit()

    def get_ticket(self, ticket_id: str) -> Optional[Dict[str, Any]]:
        """Retrieves ticket claim details by ticket_id."""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM execution_tickets WHERE ticket_id = ?", (ticket_id,))
            row = cursor.fetchone()
            return dict(row) if row else None

    def has_completed_or_pending_run(
        self,
        model_name: str,
        scenario_id: str,
        repetition_index: int,
        candidate_id: Optional[str] = None,
        is_mock: bool = False,
        is_cache_experiment: bool = False
    ) -> Tuple[bool, str]:
        """
        Checks if a run has already completed in the matching mock/real and baseline/cache
        namespace, or (for real runs) has an active/unresolved reservation.
        Returns (exists, reason).
        """
        is_mock_int = 1 if is_mock else 0
        is_cache_int = 1 if is_cache_experiment else 0
        with self._get_connection() as conn:
            cursor = conn.cursor()
            # Check runs table isolated by is_mock and is_cache_experiment
            cursor.execute("""
                SELECT status FROM runs
                WHERE (model_name = ? OR model_id = ?)
                  AND scenario_id = ?
                  AND repetition_index = ?
                  AND is_mock = ?
                  AND is_cache_experiment = ?
                  AND status = 'completed'
                LIMIT 1
            """, (model_name, candidate_id or model_name, scenario_id, repetition_index, is_mock_int, is_cache_int))
            if cursor.fetchone():
                return True, "completed_run"

            # Check spending_reservations for real runs isolated by is_cache_experiment
            if not is_mock:
                cursor.execute("""
                    SELECT status FROM spending_reservations
                    WHERE (model_id = ? OR model_id = ?)
                      AND scenario_id = ?
                      AND repetition_index = ?
                      AND is_cache_experiment = ?
                      AND status IN ('PENDING', 'COMMITTED', 'UNRESOLVED_LIABILITY')
                    LIMIT 1
                """, (candidate_id or model_name, model_name, scenario_id, repetition_index, is_cache_int))
                row = cursor.fetchone()
                if row:
                    return True, f"reservation_{row['status'].lower()}"

            return False, "none"

    @staticmethod
    def _is_record_effectively_mock(row: Dict[str, Any]) -> bool:
        """
        Determines whether a persisted run record is mock/synthetic (F-10).
        Relies strictly on the authoritative schema flag `is_mock`.
        NEVER inspects untrusted model output (`response_text`) or error strings,
        so real billed runs whose model responses contain '[mock simulation]' or
        similar text are never misclassified as mock or zeroed out of real spend.
        """
        return int(row.get("is_mock") or 0) == 1

    def get_all_run_data(
        self,
        group: Optional[str] = None,
        is_mock: Optional[bool] = None
    ) -> List[Dict[str, Any]]:
        """
        Returns joined records of runs, metrics, costs, and evaluations.
        Supports filtering by group ('A', 'B') and is_mock (True, False, or None for all).
        Enforces strict mock vs real separation, preventing mislabeled mock records from
        appearing in real benchmark results (F-10).
        """
        with self._get_connection() as conn:
            query = """
                SELECT 
                    r.run_id, r.group_name, r.model_name, r.model_id, r.scenario_id,
                    r.repetition_index, r.status, r.is_mock, r.is_cache_experiment,
                    r.cache_mode, r.response_text, r.created_at, r.completed_at, r.error_message,
                    m.input_tokens, m.output_tokens, m.reasoning_tokens,
                    m.cache_read_tokens, m.cache_write_tokens, m.total_tokens,
                    m.execution_latency_ms, m.request_errors, m.retry_count,
                    c.list_price_input_rate, c.list_price_output_rate,
                    c.estimated_cost_usd, c.actual_billed_cost_usd,
                    c.billed_quota_units, c.is_actual_billed,
                    e.objective_passed, e.objective_score, e.rubric_score,
                    e.composite_score, e.is_disqualified, e.disqualification_reason,
                    e.requires_human_review, e.human_review_reasons_json,
                    e.criteria_scores_json
                FROM runs r
                LEFT JOIN metrics m ON r.run_id = m.run_id
                LEFT JOIN costs c ON r.run_id = c.run_id
                LEFT JOIN evaluations e ON r.run_id = e.run_id
            """
            where_clauses: List[str] = []
            params: List[Any] = []

            if group and group.upper() in ("A", "B"):
                where_clauses.append("r.group_name = ?")
                params.append(group.upper())

            if where_clauses:
                query += " WHERE " + " AND ".join(where_clauses)

            query += " ORDER BY r.group_name, r.model_name, r.scenario_id, r.repetition_index"
            
            cursor = conn.execute(query, params)
            results: List[Dict[str, Any]] = []
            for raw_row in cursor.fetchall():
                d = dict(raw_row)
                eff_mock = self._is_record_effectively_mock(d)
                d["is_mock"] = 1 if eff_mock else 0
                d["data_source"] = "mock" if eff_mock else "real"
                if is_mock is not None and eff_mock != bool(is_mock):
                    continue
                results.append(d)
            return results

    def get_cache_experiments(self, is_mock: Optional[bool] = None) -> List[Dict[str, Any]]:
        """
        Returns cache experiment records, optionally filtered by is_mock.
        Cross-checks backing cold/warm runs in `runs` so historical or mislabeled mock
        cache experiments (where ce.is_mock=0 but backing runs have is_mock=1) are never
        classified as real cache experiments (F-10).
        """
        with self._get_connection() as conn:
            query = """
                SELECT
                    ce.*,
                    r_cold.run_id AS _cold_exists,
                    r_cold.is_mock AS _cold_is_mock,
                    r_cold.response_text AS _cold_resp,
                    r_cold.error_message AS _cold_err,
                    r_warm.run_id AS _warm_exists,
                    r_warm.is_mock AS _warm_is_mock,
                    r_warm.response_text AS _warm_resp,
                    r_warm.error_message AS _warm_err
                FROM cache_experiments ce
                LEFT JOIN runs r_cold ON ce.cold_run_id = r_cold.run_id
                LEFT JOIN runs r_warm ON ce.warm_run_id = r_warm.run_id
                ORDER BY ce.model_name, ce.scenario_id
            """
            cursor = conn.execute(query)
            results: List[Dict[str, Any]] = []
            for raw_row in cursor.fetchall():
                d = dict(raw_row)
                cold_exists = d.pop("_cold_exists", None)
                cold_is_mock = d.pop("_cold_is_mock", None)
                cold_resp = d.pop("_cold_resp", None)
                cold_err = d.pop("_cold_err", None)
                warm_exists = d.pop("_warm_exists", None)
                warm_is_mock = d.pop("_warm_is_mock", None)
                warm_resp = d.pop("_warm_resp", None)
                warm_err = d.pop("_warm_err", None)

                cold_eff_mock = (
                    cold_exists is not None and int(cold_is_mock or 0) == 1
                )
                warm_eff_mock = (
                    warm_exists is not None and int(warm_is_mock or 0) == 1
                )
                warm_run_id_val = str(d.get("warm_run_id") or "").strip()
                missing_backing_runs = (
                    cold_exists is None
                    or (warm_run_id_val not in ("", "none") and warm_exists is None)
                )
                eff_mock = (
                    int(d.get("is_mock") or 0) == 1
                    or missing_backing_runs
                    or cold_eff_mock
                    or warm_eff_mock
                )
                d["is_mock"] = 1 if eff_mock else 0
                d["data_source"] = "mock" if eff_mock else "real"
                if eff_mock:
                    d["caching_supported"] = 0
                if is_mock is not None and eff_mock != bool(is_mock):
                    continue
                results.append(d)
            return results

    def get_spending_reservations(
        self,
        is_cache_experiment: Optional[bool] = False,
        reconcile_orphans: bool = True,
    ) -> List[Dict[str, Any]]:
        """
        Returns spending_reservations rows with effective_status resolved for dead-process PENDING holds.
        Reconciles orphaned PENDING reservations in writable databases when reconcile_orphans=True.
        """
        if reconcile_orphans and not getattr(self, "is_readonly", False):
            self.reconcile_orphaned_reservations()

        with self._get_connection() as conn:
            query = "SELECT * FROM spending_reservations"
            params: List[Any] = []
            if is_cache_experiment is not None:
                query += " WHERE is_cache_experiment = ?"
                params.append(1 if is_cache_experiment else 0)
            query += " ORDER BY created_at, reservation_id"
            cursor = conn.execute(query, params)
            rows: List[Dict[str, Any]] = []
            for row in cursor.fetchall():
                d = dict(row)
                eff_status = d.get("status")
                if eff_status == "PENDING" and not is_pid_alive(
                    int(d.get("owner_pid") or 0),
                    float(d.get("owner_boot_time") or 0.0),
                ):
                    eff_status = "UNRESOLVED_LIABILITY" if d.get("dispatched_to_network") else "RELEASED"
                d["effective_status"] = eff_status
                rows.append(d)
            return rows

    @staticmethod
    def compute_financial_metrics(
        runs: List[Dict[str, Any]],
        reservations: Optional[List[Dict[str, Any]]] = None,
        is_mock: Optional[bool] = False,
    ) -> Dict[str, Any]:
        """
        Strictly separates financial accounting into:
        - confirmed_billed_cost_usd: confirmed billed charges on completed & failed runs (is_actual_billed=1)
        - estimated_unconfirmed_cost_usd: unconfirmed token estimates on completed runs only
        - unresolved_liability_usd: holds on failed_unresolved runs and active/unresolved reservations
          without double-counting linked reservations (RELEASED contributes 0.0)
        """
        confirmed_billed_micro = 0
        estimated_unconfirmed_micro = 0
        unresolved_liability_micro = 0

        confirmed_billed_runs = 0
        confirmed_billed_completed_runs = 0
        confirmed_billed_failed_runs = 0
        unconfirmed_completed_runs = 0
        unresolved_failed_runs = 0
        unresolved_reservation_count = 0
        completed_runs_count = 0

        confirmed_run_ids = set()
        for r in runs:
            is_actual = bool(r.get("is_actual_billed")) and r.get("actual_billed_cost_usd") is not None
            if r.get("status") == "completed":
                completed_runs_count += 1
            if is_actual:
                confirmed_billed_micro += usd_to_micro_usd(float(r["actual_billed_cost_usd"]))
                confirmed_billed_runs += 1
                if r.get("run_id"):
                    confirmed_run_ids.add(r["run_id"])
                if r.get("status") == "completed":
                    confirmed_billed_completed_runs += 1
                else:
                    confirmed_billed_failed_runs += 1
            elif r.get("status") == "completed":
                unconfirmed_completed_runs += 1
                if r.get("estimated_cost_usd") is not None:
                    estimated_unconfirmed_micro += usd_to_micro_usd(float(r["estimated_cost_usd"]))

        covered_run_ids = set(confirmed_run_ids)
        covered_slots = set()

        if not is_mock and reservations:
            for res in reservations:
                eff_status = res.get("effective_status") or res.get("status")
                if eff_status in ("RELEASED", "COMMITTED"):
                    continue
                if eff_status in ("PENDING", "UNRESOLVED_LIABILITY"):
                    res_run_id = res.get("run_id")
                    if res_run_id and res_run_id in confirmed_run_ids:
                        continue
                    hold_micro = (
                        res.get("actual_billed_micro_usd")
                        if res.get("actual_billed_micro_usd") is not None
                        else res.get("reserved_micro_usd")
                    )
                    unresolved_liability_micro += int(hold_micro or 0)
                    unresolved_reservation_count += 1
                    if res_run_id:
                        covered_run_ids.add(res_run_id)
                    covered_slots.add((
                        res.get("scenario_id"),
                        res.get("repetition_index"),
                        1 if res.get("is_cache_experiment") else 0,
                    ))

        for r in runs:
            if r.get("status") != "failed_unresolved":
                continue
            is_actual = bool(r.get("is_actual_billed")) and r.get("actual_billed_cost_usd") is not None
            if is_actual:
                continue
            unresolved_failed_runs += 1
            r_id = r.get("run_id")
            slot = (
                r.get("scenario_id"),
                r.get("repetition_index"),
                1 if r.get("is_cache_experiment") else 0,
            )
            if (r_id and r_id in covered_run_ids) or (slot in covered_slots):
                continue
            if r.get("estimated_cost_usd") is not None:
                unresolved_liability_micro += usd_to_micro_usd(float(r["estimated_cost_usd"]))

        confirmed_billed_cost_usd = round(micro_usd_to_usd(confirmed_billed_micro), 6)
        estimated_unconfirmed_cost_usd = round(micro_usd_to_usd(estimated_unconfirmed_micro), 6)
        unresolved_liability_usd = round(micro_usd_to_usd(unresolved_liability_micro), 6)

        cost_verified = (
            completed_runs_count > 0
            and unconfirmed_completed_runs == 0
            and unresolved_failed_runs == 0
            and unresolved_reservation_count == 0
            and unresolved_liability_micro == 0
        )

        return {
            "confirmed_billed_cost_usd": confirmed_billed_cost_usd,
            "estimated_unconfirmed_cost_usd": estimated_unconfirmed_cost_usd,
            "unresolved_liability_usd": unresolved_liability_usd,
            "confirmed_billed_runs": confirmed_billed_runs,
            "confirmed_billed_completed_runs": confirmed_billed_completed_runs,
            "confirmed_billed_failed_runs": confirmed_billed_failed_runs,
            "unconfirmed_completed_runs": unconfirmed_completed_runs,
            "unresolved_failed_runs": unresolved_failed_runs,
            "unresolved_reservation_count": unresolved_reservation_count,
            "cost_verification_status": "VERIFIED" if cost_verified else "UNVERIFIED",
        }

    def get_financial_summary(
        self,
        group: Optional[str] = None,
        is_mock: bool = False,
        include_cache_experiments: bool = False,
    ) -> Dict[str, Any]:
        """Returns aggregate and reservation-aware strict financial accounting summary."""
        runs = self.get_all_run_data(group=group, is_mock=is_mock)
        if not include_cache_experiments:
            runs = [r for r in runs if not r.get("is_cache_experiment")]
        reservations: List[Dict[str, Any]] = []
        if not is_mock:
            cache_filter = None if include_cache_experiments else False
            all_res = self.get_spending_reservations(is_cache_experiment=cache_filter)
            if group and group.upper() in ("A", "B"):
                from registry import ModelRegistry
                reg = ModelRegistry()
                known_ids = {
                    (r.get("model_id") or r.get("model_name")): r.get("group_name")
                    for r in runs
                }
                filtered = []
                for res in all_res:
                    mid = res.get("model_id")
                    m = (reg.get(mid) or reg.get_by_name(mid)) if mid else None
                    sc_id = str(res.get("scenario_id") or "")
                    res_group = (
                        m.group if m
                        else known_ids.get(mid)
                        or ("A" if sc_id.startswith("scenario_a") else "B" if sc_id.startswith("scenario_b") else None)
                    )
                    if res_group == group.upper():
                        filtered.append(res)
                reservations = filtered
            else:
                reservations = all_res
        return self.compute_financial_metrics(runs=runs, reservations=reservations, is_mock=is_mock)

