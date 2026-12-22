"""Pipeline storage operations, DAG execution engine, triggers, and recovery."""

from __future__ import annotations

import copy
import http.client
import json
import logging
import secrets
import ssl
import threading
import time
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlsplit

from .cloud import Cloud
from .config import DEFAULT_WORKERS, iso_from_epoch
from .cron import CronSchedule, parse_cron
from .errors import (
    ConflictError,
    ExpressionError,
    MiniSpinnakerError,
    NotFoundError,
    OperationError,
    ValidationError,
)
from .expr import evaluate_condition, interpolate
from .pipelines import (
    normalize_pipeline,
    resolve_parameters,
    webhook_triggers,
)
from .store import Store
from .validation import validate_slug

logger = logging.getLogger(__name__)

TERMINAL_STAGE_STATUSES = frozenset({"SUCCEEDED", "SKIPPED", "FAILED", "TERMINATED"})
EXECUTION_STATUSES = frozenset({"RUNNING", "SUCCEEDED", "FAILED", "TERMINATED"})


def _new_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(6)}"


class _ExecutorStopping(Exception):
    """Raised internally when the executor is shutting down (not a stage failure)."""


class _StageHttpError(Exception):
    def __init__(self, message: str, *, retryable: bool, status: int | None = None) -> None:
        super().__init__(message)
        self.retryable = retryable
        self.status = status


def execution_view(record: dict[str, Any]) -> dict[str, Any]:
    """Return an API-friendly execution view with stages as an ordered list."""
    state = record.get("state") or {}
    order = list(state.get("stageOrder", []))
    stages_by_id = state.get("stages", {})
    stages = []
    for sid in order:
        stage = stages_by_id.get(sid)
        if stage is not None:
            stages.append(copy.deepcopy(stage))
    view = {key: copy.deepcopy(value) for key, value in record.items() if key != "state"}
    view["stageOrder"] = order
    view["stages"] = stages
    view["cancelRequested"] = bool(state.get("cancelRequested", False))
    view["failure"] = copy.deepcopy(state.get("failure"))
    return view


class Executor:
    """Persisted pipeline executor and trigger manager."""

    def __init__(
        self,
        store: Store,
        cloud: Cloud,
        *,
        clock=time.time,
        workers: int = DEFAULT_WORKERS,
        tick_interval: float = 0.05,
        sleep=time.sleep,
    ) -> None:
        self.store = store
        self.cloud = cloud
        self.clock = clock
        self._sleep = sleep
        self.tick_interval = float(tick_interval)
        self._pool = ThreadPoolExecutor(
            max_workers=max(1, int(workers)), thread_name_prefix="mini-spinnaker-stage"
        )
        self._stop_event = threading.Event()
        self._wake = threading.Event()
        self._active_lock = threading.Lock()
        self._active: dict[tuple[str, str], Future] = {}
        self._stop_events_lock = threading.Lock()
        self._stop_events: dict[str, threading.Event] = {}
        self._thread: threading.Thread | None = None
        self._started = False
        self._stopped = False
        self._recover_done = False

    # ----------------------------------------------------------------- lifecycle

    def start(self) -> None:
        if self._started:
            return
        self._recover_executions()
        self._started = True
        self._thread = threading.Thread(
            target=self._run_loop, daemon=True, name="mini-spinnaker-executor"
        )
        self._thread.start()

    def stop(self) -> None:
        if self._stopped:
            return
        self._stopped = True
        self._stop_event.set()
        with self._stop_events_lock:
            events = list(self._stop_events.values())
        for event in events:
            event.set()
        self._wake.set()
        if self._thread is not None:
            self._thread.join(timeout=3.0)
            self._thread = None
        self._pool.shutdown(wait=True, cancel_futures=True)

    def __enter__(self) -> "Executor":
        self.start()
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        self.stop()

    def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                self.tick()
            except Exception:
                logger.exception("executor tick failed")
            self._wake.wait(self.tick_interval)
            self._wake.clear()

    def tick(self) -> None:
        if self._stop_event.is_set():
            return
        try:
            self.tick_cron()
        except Exception:
            logger.exception("cron tick failed")
        running = self.store.list_execution_records(status="RUNNING", limit=1000)
        for rec in running:
            if self._stop_event.is_set():
                return
            self._schedule_execution(rec["id"])
        running = self.store.list_execution_records(status="RUNNING", limit=1000)
        for rec in running:
            if self._stop_event.is_set():
                return
            self._finalize_execution(rec["id"])

    def _wake_scheduler(self) -> None:
        self._wake.set()

    def _exec_event(self, exec_id: str) -> threading.Event:
        with self._stop_events_lock:
            event = self._stop_events.get(exec_id)
            if event is None:
                event = threading.Event()
                self._stop_events[exec_id] = event
            return event

    def _signal_execution_stop(self, exec_id: str) -> None:
        self._exec_event(exec_id).set()
        self._wake_scheduler()

    def _has_active(self, exec_id: str) -> bool:
        with self._active_lock:
            return any(key[0] == exec_id for key in self._active)

    # ------------------------------------------------------------- pipeline CRUD

    def _require_app(self, app: str) -> dict[str, Any]:
        validate_slug(app, "application")
        application = self.store.get_application(app)
        if application is None:
            raise NotFoundError(f"application '{app}' not found")
        return application

    def _check_tokens(self, definition: dict[str, Any], exclude_id: str | None = None) -> None:
        used: set[str] = set()
        for record in self.store.list_all_pipeline_records():
            if record["id"] == exclude_id:
                continue
            for _, trigger in webhook_triggers(record):
                used.add(trigger["token"])
        for _, trigger in webhook_triggers(definition):
            if trigger["token"] in used:
                raise ValidationError("webhook token is already in use by another pipeline")

    def _require_pipeline(self, app: str, pipeline_id: str) -> dict[str, Any]:
        self._require_app(app)
        record = self.store.get_pipeline_record(pipeline_id)
        if record is None or record["application"] != app:
            raise NotFoundError(
                f"pipeline '{pipeline_id}' not found in application '{app}'"
            )
        return record

    def validate_pipeline(
        self,
        app: str,
        data: dict[str, Any],
        *,
        pipeline_id: str | None = None,
    ) -> dict[str, Any]:
        self._require_app(app)
        existing = None
        if pipeline_id is not None:
            existing = self._require_pipeline(app, pipeline_id)
        normalized = normalize_pipeline(data, existing=existing, generate_tokens=True)
        self._check_tokens(normalized["definition"], exclude_id=pipeline_id)
        return {"valid": True, **normalized}

    def create_pipeline(self, app: str, data: dict[str, Any]) -> dict[str, Any]:
        self._require_app(app)
        normalized = normalize_pipeline(data, existing=None, generate_tokens=True)
        self._check_tokens(normalized["definition"])
        with self.store.transaction():
            record = self.store.insert_pipeline_record(
                app,
                normalized["name"],
                normalized["enabled"],
                normalized["definition"],
            )
            self.store.add_audit(
                app,
                "api",
                "pipeline.created",
                normalized["name"],
                {"pipelineId": record["id"], "enabled": record["enabled"]},
            )
            return record

    def list_pipelines(self, app: str) -> list[dict[str, Any]]:
        self._require_app(app)
        return self.store.list_pipeline_records(app)

    def get_pipeline(self, app: str, pipeline_id: str) -> dict[str, Any]:
        return self._require_pipeline(app, pipeline_id)

    def update_pipeline(
        self, app: str, pipeline_id: str, data: dict[str, Any]
    ) -> dict[str, Any]:
        existing = self._require_pipeline(app, pipeline_id)
        normalized = normalize_pipeline(data, existing=existing, generate_tokens=True)
        self._check_tokens(normalized["definition"], exclude_id=pipeline_id)
        with self.store.transaction():
            updated = self.store.update_pipeline_record(
                pipeline_id,
                name=normalized["name"],
                enabled=normalized["enabled"],
                definition=normalized["definition"],
            )
            self.store.add_audit(
                app,
                "api",
                "pipeline.updated",
                normalized["name"],
                {"pipelineId": pipeline_id},
            )
            assert updated is not None
            return updated

    def delete_pipeline(self, app: str, pipeline_id: str) -> dict[str, Any]:
        record = self._require_pipeline(app, pipeline_id)
        with self.store.transaction():
            active = self.store.count_executions(
                pipeline_id=pipeline_id, status="RUNNING"
            )
            if active:
                raise ConflictError(
                    f"cannot delete pipeline '{record['name']}' while {active} execution(s) are running"
                )
            self.store.delete_pipeline_record(pipeline_id)
            self.store.add_audit(
                app, "api", "pipeline.deleted", record["name"], {"pipelineId": pipeline_id}
            )
            return {"deleted": pipeline_id}

    def set_pipeline_enabled(
        self, app: str, pipeline_id: str, enabled: bool
    ) -> dict[str, Any]:
        record = self._require_pipeline(app, pipeline_id)
        with self.store.transaction():
            self.store.set_pipeline_enabled(pipeline_id, enabled)
            self.store.add_audit(
                app,
                "api",
                "pipeline.enabled" if enabled else "pipeline.disabled",
                record["name"],
                {"pipelineId": pipeline_id, "enabled": enabled},
            )
            updated = self.store.get_pipeline_record(pipeline_id)
            assert updated is not None
            return updated

    # ------------------------------------------------------------------ triggers

    def _build_state(self, pipeline: dict[str, Any]) -> dict[str, Any]:
        stages: dict[str, Any] = {}
        order: list[str] = []
        for stage in pipeline["stages"]:
            sid = stage["id"]
            order.append(sid)
            stages[sid] = {
                "id": sid,
                "type": stage["type"],
                "name": stage["name"],
                "dependsOn": list(stage["dependsOn"]),
                "when": stage["when"],
                "config": copy.deepcopy(stage["config"]),
                "status": "NOT_STARTED",
                "attempts": 0,
                "startedAt": None,
                "finishedAt": None,
                "outputs": {},
                "error": None,
                "resolvedConfig": None,
                "waitDeadlineAt": None,
            }
        return {
            "pipelineSnapshot": {
                "id": pipeline["id"],
                "application": pipeline["application"],
                "name": pipeline["name"],
                "allowConcurrentExecutions": pipeline["allowConcurrentExecutions"],
                "parameters": copy.deepcopy(pipeline["parameters"]),
                "stages": copy.deepcopy(pipeline["stages"]),
            },
            "stageOrder": order,
            "stages": stages,
            "cancelRequested": False,
            "failure": None,
        }

    def trigger_pipeline(
        self,
        pipeline_id: str,
        provided_parameters: dict[str, Any] | None = None,
        *,
        app: str | None = None,
        trigger_info: dict[str, Any] | None = None,
        actor: str = "api",
    ) -> dict[str, Any]:
        with self.store.transaction():
            pipeline = self.store.get_pipeline_record(pipeline_id)
            if pipeline is None or (app is not None and pipeline["application"] != app):
                raise NotFoundError(f"pipeline '{pipeline_id}' not found")
            if not pipeline["enabled"]:
                raise ConflictError(f"pipeline '{pipeline['name']}' is disabled")
            if not pipeline["allowConcurrentExecutions"]:
                count = self.store.count_executions(
                    pipeline_id=pipeline_id, status="RUNNING"
                )
                if count:
                    raise ConflictError(
                        f"pipeline '{pipeline['name']}' already has a running execution"
                    )
            resolved = resolve_parameters(pipeline["parameters"], provided_parameters)
            state = self._build_state(pipeline)
            now_iso = iso_from_epoch(self.clock())
            execution_id = _new_id("ex")
            trigger = dict(trigger_info or {"type": "manual"})
            trigger.setdefault("type", "manual")
            trigger["at"] = now_iso
            record = self.store.insert_execution_record(
                execution_id=execution_id,
                application=pipeline["application"],
                pipeline_id=pipeline["id"],
                pipeline_name=pipeline["name"],
                status="RUNNING",
                trigger=trigger,
                parameters=resolved,
                state=state,
                created_at=now_iso,
                started_at=now_iso,
            )
            self.store.add_audit(
                pipeline["application"],
                actor,
                "execution.started",
                execution_id,
                {
                    "executionId": execution_id,
                    "pipelineId": pipeline["id"],
                    "pipelineName": pipeline["name"],
                    "triggerType": trigger.get("type"),
                },
            )
        self._wake_scheduler()
        return record

    def trigger_webhook(
        self, token: str, provided_parameters: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        match: tuple[dict[str, Any], int, dict[str, Any]] | None = None
        for record in self.store.list_all_pipeline_records():
            for idx, trigger in webhook_triggers(record):
                if trigger["token"] == token:
                    match = (record, idx, trigger)
                    break
            if match is not None:
                break
        if match is None:
            raise NotFoundError("unknown webhook token")
        record, idx, trigger = match
        if not trigger.get("enabled", True):
            raise NotFoundError("webhook trigger is disabled")
        if provided_parameters is None:
            provided_parameters = {}
        if not isinstance(provided_parameters, dict):
            raise ValidationError("parameter overrides must be a JSON object")
        return self.trigger_pipeline(
            record["id"],
            provided_parameters,
            trigger_info={
                "type": "webhook",
                "triggerIndex": idx,
            },
            actor="webhook",
        )

    def tick_cron(self, now: datetime | None = None) -> list[str]:
        if now is None:
            now_dt = datetime.fromtimestamp(self.clock(), tz=timezone.utc)
        elif now.tzinfo is None:
            now_dt = now.replace(tzinfo=timezone.utc)
        else:
            now_dt = now.astimezone(timezone.utc)
        minute_key = CronSchedule.minute_key(now_dt)
        triggered: list[str] = []
        for record in self.store.list_all_pipeline_records():
            if not record["enabled"]:
                continue
            for idx, trigger in enumerate(record.get("triggers", [])):
                if trigger.get("type") != "cron" or not trigger.get("enabled", True):
                    continue
                try:
                    schedule = parse_cron(trigger["schedule"])
                except ValidationError:
                    continue
                if not schedule.matches(now_dt):
                    continue
                last = self.store.get_cron_last_fired(record["id"], idx)
                if last == minute_key:
                    continue
                self.store.set_cron_last_fired(record["id"], idx, minute_key)
                try:
                    execution = self.trigger_pipeline(
                        record["id"],
                        {},
                        trigger_info={
                            "type": "cron",
                            "triggerIndex": idx,
                            "schedule": trigger["schedule"],
                            "scheduledMinute": minute_key,
                        },
                        actor="cron",
                    )
                    triggered.append(execution["id"])
                except MiniSpinnakerError as exc:
                    self.store.add_audit(
                        record["application"],
                        "cron",
                        "cron.skipped",
                        record["name"],
                        {
                            "pipelineId": record["id"],
                            "triggerIndex": idx,
                            "scheduledMinute": minute_key,
                            "error": exc.message,
                        },
                    )
        return triggered

    # --------------------------------------------------------------- executions

    def get_execution(self, exec_id: str) -> dict[str, Any]:
        record = self.store.get_execution_record(exec_id)
        if record is None:
            raise NotFoundError(f"execution '{exec_id}' not found")
        return record

    def list_executions(
        self,
        *,
        application: str | None = None,
        pipeline_id: str | None = None,
        status: str | None = None,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        if application is not None:
            self._require_app(application)
        if status is not None and status not in EXECUTION_STATUSES:
            raise ValidationError(
                f"status must be one of {', '.join(sorted(EXECUTION_STATUSES))}"
            )
        return self.store.list_execution_records(
            application=application,
            pipeline_id=pipeline_id,
            status=status,
            limit=limit,
        )

    def _validate_judgment_inputs(
        self, stage: dict[str, Any], inputs: Any
    ) -> dict[str, Any]:
        if inputs is None:
            inputs = {}
        if not isinstance(inputs, dict):
            raise ValidationError("'inputs' must be a JSON object")
        options = stage.get("config", {}).get("inputOptions", []) or []
        normalized: dict[str, Any] = {}
        for key, value in inputs.items():
            if not isinstance(key, str) or not key.strip() or len(key) > 64:
                raise ValidationError("input keys must be non-empty strings (max 64 chars)")
            if options:
                if not isinstance(value, str) or value not in options:
                    raise ValidationError(
                        f"input '{key}' must be one of the configured options: {', '.join(options)}"
                    )
            normalized[key] = value
        return normalized

    def continue_manual_judgment(
        self, exec_id: str, stage_id: str, inputs: Any = None
    ) -> dict[str, Any]:
        with self.store.transaction():
            record = self.store.get_execution_record(exec_id)
            if record is None:
                raise NotFoundError(f"execution '{exec_id}' not found")
            if record["status"] != "RUNNING":
                raise ConflictError(f"execution '{exec_id}' is not running")
            state = record["state"]
            stage = state.get("stages", {}).get(stage_id)
            if stage is None:
                raise NotFoundError(f"stage '{stage_id}' not found in execution '{exec_id}'")
            if stage["type"] != "manualJudgment":
                raise ValidationError(f"stage '{stage_id}' is not a manualJudgment stage")
            if stage["status"] != "WAITING":
                raise ConflictError(
                    f"stage '{stage_id}' is not waiting for judgment (status {stage['status']})"
                )
            clean_inputs = self._validate_judgment_inputs(stage, inputs)
            now_iso = iso_from_epoch(self.clock())
            stage["status"] = "SUCCEEDED"
            stage["outputs"] = {"decision": "continue", "inputs": clean_inputs}
            stage["error"] = None
            stage["finishedAt"] = now_iso
            self.store.update_execution_record(exec_id, state=state)
            self.store.add_audit(
                record["application"],
                "api",
                "manual_judgment.continued",
                exec_id,
                {"executionId": exec_id, "stageId": stage_id},
            )
            updated = self.store.get_execution_record(exec_id)
        self._wake_scheduler()
        assert updated is not None
        return updated

    def stop_manual_judgment(
        self, exec_id: str, stage_id: str, inputs: Any = None
    ) -> dict[str, Any]:
        with self.store.transaction():
            record = self.store.get_execution_record(exec_id)
            if record is None:
                raise NotFoundError(f"execution '{exec_id}' not found")
            if record["status"] != "RUNNING":
                raise ConflictError(f"execution '{exec_id}' is not running")
            state = record["state"]
            stage = state.get("stages", {}).get(stage_id)
            if stage is None:
                raise NotFoundError(f"stage '{stage_id}' not found in execution '{exec_id}'")
            if stage["type"] != "manualJudgment":
                raise ValidationError(f"stage '{stage_id}' is not a manualJudgment stage")
            if stage["status"] != "WAITING":
                raise ConflictError(
                    f"stage '{stage_id}' is not waiting for judgment (status {stage['status']})"
                )
            clean_inputs = self._validate_judgment_inputs(stage, inputs)
            now_iso = iso_from_epoch(self.clock())
            reason = f"manual judgment stopped at stage '{stage_id}'"
            stage["status"] = "TERMINATED"
            stage["outputs"] = {"decision": "stop", "inputs": clean_inputs}
            stage["error"] = reason
            stage["finishedAt"] = now_iso
            self._terminate_state_stages(state, now_iso, reason, skip_stage_id=stage_id)
            state["cancelRequested"] = True
            state["failure"] = None
            self.store.update_execution_record(
                exec_id,
                status="TERMINATED",
                state=state,
                finished_at=now_iso,
                error=reason,
            )
            self.store.add_audit(
                record["application"],
                "api",
                "manual_judgment.stopped",
                exec_id,
                {"executionId": exec_id, "stageId": stage_id},
            )
            updated = self.store.get_execution_record(exec_id)
        self._signal_execution_stop(exec_id)
        assert updated is not None
        return updated

    @staticmethod
    def _terminate_state_stages(
        state: dict[str, Any],
        now_iso: str,
        reason: str,
        *,
        skip_stage_id: str | None = None,
    ) -> None:
        for sid, stage in state.get("stages", {}).items():
            if sid == skip_stage_id:
                continue
            if stage["status"] in ("NOT_STARTED", "WAITING", "RUNNING"):
                stage["status"] = "TERMINATED"
                stage["finishedAt"] = now_iso
                stage["error"] = reason

    def cancel_execution(self, exec_id: str, reason: str = "canceled by user") -> dict[str, Any]:
        with self.store.transaction():
            record = self.store.get_execution_record(exec_id)
            if record is None:
                raise NotFoundError(f"execution '{exec_id}' not found")
            if record["status"] != "RUNNING":
                raise ConflictError(f"execution '{exec_id}' is not running")
            state = record["state"]
            now_iso = iso_from_epoch(self.clock())
            self._terminate_state_stages(state, now_iso, reason)
            state["cancelRequested"] = True
            state["failure"] = None
            self.store.update_execution_record(
                exec_id,
                status="TERMINATED",
                state=state,
                finished_at=now_iso,
                error=reason,
            )
            self.store.add_audit(
                record["application"],
                "api",
                "execution.canceled",
                exec_id,
                {"executionId": exec_id, "reason": reason},
            )
            updated = self.store.get_execution_record(exec_id)
        self._signal_execution_stop(exec_id)
        assert updated is not None
        return updated

    # ----------------------------------------------------------- execution engine

    def _recover_executions(self) -> None:
        if self._recover_done:
            return
        self._recover_done = True
        running = self.store.list_execution_records(status="RUNNING", limit=1000)
        for record in running:
            with self.store.transaction():
                fresh = self.store.get_execution_record(record["id"])
                if fresh is None or fresh["status"] != "RUNNING":
                    continue
                state = fresh["state"]
                now_iso = iso_from_epoch(self.clock())
                if state.get("failure"):
                    for stage in state["stages"].values():
                        if stage["status"] == "RUNNING":
                            stage["status"] = "TERMINATED"
                            stage["finishedAt"] = now_iso
                            stage["error"] = "terminated during recovery after execution failure"
                else:
                    for stage in state["stages"].values():
                        if stage["status"] == "RUNNING":
                            stage["status"] = "NOT_STARTED"
                            stage["startedAt"] = None
                            stage["finishedAt"] = None
                            stage["error"] = None
                            stage["resolvedConfig"] = None
                self.store.update_execution_record(record["id"], state=state)

    def _build_context(self, record: dict[str, Any], state: dict[str, Any]) -> dict[str, Any]:
        stages_ctx = {
            sid: {
                "status": stage.get("status"),
                "outputs": copy.deepcopy(stage.get("outputs", {})),
                "name": stage.get("name"),
                "type": stage.get("type"),
            }
            for sid, stage in state.get("stages", {}).items()
        }
        return {
            "parameters": copy.deepcopy(record.get("parameters", {})),
            "execution": {
                "id": record["id"],
                "application": record["application"],
                "pipelineName": record["pipelineName"],
            },
            "stages": stages_ctx,
        }

    def _schedule_execution(self, exec_id: str) -> None:
        while not self._stop_event.is_set():
            record = self.store.get_execution_record(exec_id)
            if record is None or record["status"] != "RUNNING":
                return
            state = record["state"]
            if state.get("cancelRequested") or state.get("failure"):
                return
            started_any = False
            for sid in state.get("stageOrder", []):
                stage = state["stages"].get(sid)
                if stage is None or stage["status"] != "NOT_STARTED":
                    continue
                deps = stage.get("dependsOn", [])
                if any(dep not in state["stages"] for dep in deps):
                    continue
                dep_statuses = [state["stages"][dep]["status"] for dep in deps]
                if any(status in ("FAILED", "TERMINATED") for status in dep_statuses):
                    continue
                if not all(status in ("SUCCEEDED", "SKIPPED") for status in dep_statuses):
                    continue
                self._start_stage(exec_id, sid)
                started_any = True
                break
            if not started_any:
                return

    def _start_stage(self, exec_id: str, stage_id: str) -> None:
        submit = False
        stage_error: str | None = None
        with self.store.transaction():
            record = self.store.get_execution_record(exec_id)
            if record is None or record["status"] != "RUNNING":
                return
            state = copy.deepcopy(record["state"])
            if state.get("cancelRequested") or state.get("failure"):
                return
            stage = state["stages"].get(stage_id)
            if stage is None or stage["status"] != "NOT_STARTED":
                return
            deps = stage.get("dependsOn", [])
            if not all(
                state["stages"][dep]["status"] in ("SUCCEEDED", "SKIPPED") for dep in deps
            ):
                return
            now_iso = iso_from_epoch(self.clock())
            context = self._build_context(record, state)
            try:
                if stage.get("when") is not None:
                    if not evaluate_condition(stage["when"], context):
                        stage["status"] = "SKIPPED"
                        stage["startedAt"] = now_iso
                        stage["finishedAt"] = now_iso
                        stage["outputs"] = {"skipped": True}
                        stage["error"] = None
                        self.store.update_execution_record(exec_id, state=state)
                        self._wake_scheduler()
                        return
                resolved = interpolate(stage.get("config", {}), context)
            except ExpressionError as exc:
                stage_error = f"expression error in stage '{stage_id}': {exc.message}"
            if stage_error is None:
                stage["resolvedConfig"] = resolved
                if stage["type"] == "manualJudgment":
                    stage["status"] = "WAITING"
                    stage["startedAt"] = now_iso
                    stage["finishedAt"] = None
                    self.store.update_execution_record(exec_id, state=state)
                    self._wake_scheduler()
                    return
                stage["status"] = "RUNNING"
                stage["attempts"] = int(stage.get("attempts", 0)) + 1
                stage["startedAt"] = now_iso
                stage["finishedAt"] = None
                stage["error"] = None
                self.store.update_execution_record(exec_id, state=state)
                submit = True
        if stage_error is not None:
            self._fail_stage(exec_id, stage_id, stage_error)
            return
        if submit:
            key = (exec_id, stage_id)
            future = self._pool.submit(self._run_stage_worker, exec_id, stage_id)
            with self._active_lock:
                self._active[key] = future
            future.add_done_callback(
                lambda fut, k=key: self._stage_future_done(k, fut)
            )

    def _stage_future_done(self, key: tuple[str, str], future: Future) -> None:
        with self._active_lock:
            self._active.pop(key, None)
        self._wake_scheduler()

    def _run_stage_worker(self, exec_id: str, stage_id: str) -> None:
        try:
            record = self.store.get_execution_record(exec_id)
            if record is None or record["status"] != "RUNNING":
                return
            state = record["state"]
            stage = state.get("stages", {}).get(stage_id)
            if stage is None or stage["status"] != "RUNNING":
                return
            stop_event = self._exec_event(exec_id)
            if stop_event.is_set():
                self._check_stop(exec_id, stop_event)
            outputs = self._execute_stage(exec_id, record, state, stage, stop_event)
            self._complete_stage(exec_id, stage_id, outputs)
        except _ExecutorStopping:
            logger.debug("stage %s/%s interrupted by executor shutdown", exec_id, stage_id)
        except Exception as exc:
            if self._stop_event.is_set():
                logger.debug("stage %s/%s interrupted by shutdown", exec_id, stage_id)
                return
            message = (
                exc.message
                if isinstance(exc, MiniSpinnakerError)
                else f"{type(exc).__name__}: {exc}"
            )
            self._fail_stage(exec_id, stage_id, message)

    def _check_stop(self, exec_id: str, event: threading.Event) -> None:
        if self._stop_event.is_set():
            raise _ExecutorStopping()
        if event.is_set():
            record = self.store.get_execution_record(exec_id)
            if (
                record is None
                or record["status"] != "RUNNING"
                or record["state"].get("cancelRequested")
            ):
                raise OperationError("execution stopped")

    def _complete_stage(self, exec_id: str, stage_id: str, outputs: dict[str, Any]) -> None:
        with self.store.transaction():
            record = self.store.get_execution_record(exec_id)
            if record is None:
                return
            state = record["state"]
            stage = state.get("stages", {}).get(stage_id)
            if stage is None:
                return
            if (
                record["status"] != "RUNNING"
                or state.get("cancelRequested")
                or stage["status"] != "RUNNING"
            ):
                return
            stage["status"] = "SUCCEEDED"
            stage["outputs"] = outputs or {}
            stage["error"] = None
            stage["finishedAt"] = iso_from_epoch(self.clock())
            self.store.update_execution_record(exec_id, state=state)
        self._wake_scheduler()

    def _fail_stage(self, exec_id: str, stage_id: str, message: str) -> None:
        changed = False
        with self.store.transaction():
            record = self.store.get_execution_record(exec_id)
            if record is None or record["status"] != "RUNNING":
                return
            state = record["state"]
            if state.get("cancelRequested"):
                return
            stage = state.get("stages", {}).get(stage_id)
            if stage is None or stage["status"] in TERMINAL_STAGE_STATUSES:
                return
            now_iso = iso_from_epoch(self.clock())
            stage["status"] = "FAILED"
            stage["error"] = message
            stage["finishedAt"] = now_iso
            if not stage.get("startedAt"):
                stage["startedAt"] = now_iso
            state["failure"] = {"stageId": stage_id, "message": message}
            for sid, other in state["stages"].items():
                if sid != stage_id and other["status"] == "WAITING":
                    other["status"] = "TERMINATED"
                    other["finishedAt"] = now_iso
                    other["error"] = f"terminated because stage '{stage_id}' failed"
            self.store.update_execution_record(exec_id, state=state, error=message)
            changed = True
        if changed:
            self._wake_scheduler()

    def _finalize_execution(self, exec_id: str) -> None:
        if self._has_active(exec_id):
            return
        with self.store.transaction():
            record = self.store.get_execution_record(exec_id)
            if record is None or record["status"] != "RUNNING":
                return
            state = record["state"]
            if state.get("cancelRequested"):
                return
            now_iso = iso_from_epoch(self.clock())
            if state.get("failure"):
                if self._has_active(exec_id):
                    return
                self.store.update_execution_record(
                    exec_id,
                    status="FAILED",
                    state=state,
                    finished_at=now_iso,
                    error=state["failure"].get("message") or "stage failed",
                )
                return
            statuses = [stage["status"] for stage in state["stages"].values()]
            if statuses and all(status in ("SUCCEEDED", "SKIPPED") for status in statuses):
                self.store.update_execution_record(
                    exec_id,
                    status="SUCCEEDED",
                    state=state,
                    finished_at=now_iso,
                    error=None,
                )

    # ------------------------------------------------------------ stage execution

    @staticmethod
    def _summarize_server_group(sg: dict[str, Any]) -> dict[str, Any]:
        return {
            "serverGroupId": sg["id"],
            "serverGroupName": sg["name"],
            "cluster": sg["cluster"],
            "image": sg["image"],
            "capacity": copy.deepcopy(sg.get("capacity")),
            "enabled": sg.get("enabled"),
            "health": sg.get("health"),
            "status": sg.get("status"),
        }

    def _existing_idempotent(self, key: str) -> dict[str, Any] | None:
        record = self.store.get_idempotent(key)
        return record["result"] if record is not None else None

    def _select_target(self, app: str, config: dict[str, Any]) -> dict[str, Any]:
        return self.cloud.select_server_group(
            app,
            config["cluster"],
            config.get("selector", "newest"),
            server_group_id=config.get("serverGroupId"),
        )

    def _execute_stage(
        self,
        exec_id: str,
        record: dict[str, Any],
        state: dict[str, Any],
        stage: dict[str, Any],
        stop_event: threading.Event,
    ) -> dict[str, Any]:
        stage_type = stage["type"]
        stage_id = stage["id"]
        app = record["application"]
        config = stage.get("resolvedConfig") or {}
        key = f"{exec_id}:{stage_id}"
        actor = "pipeline"
        self._check_stop(exec_id, stop_event)

        if stage_type == "wait":
            deadline = stage.get("waitDeadlineAt")
            if deadline is None:
                deadline = self.clock() + float(config["seconds"])
                self._set_wait_deadline(exec_id, stage_id, deadline)
            while True:
                self._check_stop(exec_id, stop_event)
                remaining = float(deadline) - self.clock()
                if remaining <= 0:
                    break
                stop_event.wait(min(remaining, 0.05))
            return {
                "waitedSeconds": config["seconds"],
                "deadlineAt": iso_from_epoch(float(deadline)),
            }

        if stage_type == "deploy":
            strategy = config["strategy"]
            cluster = config["cluster"]
            image = config["image"]
            capacity = config["capacity"]
            create_key = f"{key}:deploy"
            sg = self.cloud.create_server_group(
                app,
                cluster,
                image,
                capacity,
                zone=config.get("zone", "local-1"),
                load_balancer=config.get("loadBalancer"),
                firewall=config.get("firewall"),
                operation_key=create_key,
                actor=actor,
            )
            sg_id = sg["id"]
            self._check_stop(exec_id, stop_event)
            self.cloud.wait_for_server_group_health(
                app,
                sg_id,
                float(config["healthTimeoutSeconds"]),
                stop_event=stop_event,
            )
            self._check_stop(exec_id, stop_event)
            if strategy == "none":
                final = self.cloud.get_server_group(app, sg_id)
                return {
                    **self._summarize_server_group(final),
                    "strategy": strategy,
                    "action": "created and healthy; traffic unchanged",
                }
            self.cloud.enable_server_group(
                app, sg_id, actor=actor, operation_key=f"{key}:enable-new"
            )
            self._check_stop(exec_id, stop_event)
            if strategy == "highlander":
                others = sorted(
                    (
                        g
                        for g in self.cloud.list_server_groups(app, cluster=cluster)
                        if g["id"] != sg_id
                    ),
                    key=lambda g: g["version"],
                )
                for old in others:
                    self.cloud.disable_server_group(
                        app,
                        old["id"],
                        actor=actor,
                        operation_key=f"{key}:disable-old:{old['id']}",
                    )
                    self.cloud.destroy_server_group(
                        app,
                        old["id"],
                        actor=actor,
                        operation_key=f"{key}:destroy-old:{old['id']}",
                    )
                final = self.cloud.get_server_group(app, sg_id)
                return {
                    **self._summarize_server_group(final),
                    "strategy": strategy,
                    "replacedServerGroupIds": [g["id"] for g in others],
                    "action": "enabled new; disabled and destroyed old server groups",
                }
            # redblack / blue-green
            others = sorted(
                (
                    g
                    for g in self.cloud.list_server_groups(app, cluster=cluster)
                    if g["id"] != sg_id and g["enabled"]
                ),
                key=lambda g: g["version"],
            )
            for old in others:
                self.cloud.disable_server_group(
                    app,
                    old["id"],
                    actor=actor,
                    operation_key=f"{key}:disable-old:{old['id']}",
                )
            final = self.cloud.get_server_group(app, sg_id)
            return {
                **self._summarize_server_group(final),
                "strategy": strategy,
                "disabledServerGroupIds": [g["id"] for g in others],
                "action": "enabled new; disabled old server groups and kept them for rollback",
            }

        if stage_type == "webhook":
            return self._execute_webhook(exec_id, stage_id, config, stop_event, key)

        if stage_type == "resizeServerGroup":
            existing = self._existing_idempotent(key)
            if existing is not None:
                return self._summarize_server_group(existing)
            target = self._select_target(app, config)
            capacity = config["capacity"]
            updated = self.cloud.resize_server_group(
                app,
                target["id"],
                capacity["desired"],
                min_capacity=capacity["min"],
                max_capacity=capacity["max"],
                actor=actor,
                operation_key=key,
            )
            return self._summarize_server_group(updated)

        if stage_type in ("enableServerGroup", "disableServerGroup", "destroyServerGroup"):
            existing = self._existing_idempotent(key)
            if existing is not None:
                return self._summarize_server_group(existing)
            target = self._select_target(app, config)
            if stage_type == "enableServerGroup":
                updated = self.cloud.enable_server_group(
                    app, target["id"], actor=actor, operation_key=key
                )
            elif stage_type == "disableServerGroup":
                updated = self.cloud.disable_server_group(
                    app, target["id"], actor=actor, operation_key=key
                )
            else:
                updated = self.cloud.destroy_server_group(
                    app, target["id"], actor=actor, operation_key=key
                )
            return self._summarize_server_group(updated)

        if stage_type == "rollback":
            existing = self._existing_idempotent(key)
            result = existing
            if result is None:
                result = self.cloud.rollback_cluster(
                    app,
                    config["cluster"],
                    target_server_group_id=config.get("targetServerGroupId"),
                    actor=actor,
                    operation_key=key,
                    timeout=config.get("timeoutSeconds"),
                )
            assert result is not None
            target_sg = result.get("targetServerGroup") or {}
            return {
                "cluster": result["cluster"],
                "targetServerGroupId": target_sg.get("id"),
                "targetServerGroupName": target_sg.get("name"),
                "disabledServerGroupIds": result.get("disabledServerGroupIds", []),
                "traffic": result.get("traffic"),
                "rollbackFromServerGroupId": result.get("rollbackFromServerGroupId"),
            }

        raise OperationError(f"unsupported stage type '{stage_type}'")

    def _set_wait_deadline(self, exec_id: str, stage_id: str, deadline: float) -> None:
        with self.store.transaction():
            record = self.store.get_execution_record(exec_id)
            if record is None or record["status"] != "RUNNING":
                return
            state = record["state"]
            stage = state.get("stages", {}).get(stage_id)
            if stage is None or stage["status"] != "RUNNING":
                return
            stage["waitDeadlineAt"] = deadline
            self.store.update_execution_record(exec_id, state=state)

    def _http_call(
        self,
        method: str,
        url: str,
        headers: dict[str, str],
        body_bytes: bytes | None,
        timeout: float,
    ) -> tuple[int, dict[str, str], str]:
        parsed = urlsplit(url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            raise _StageHttpError("webhook URL must be http(s) with a host", retryable=False)
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        path = parsed.path or "/"
        if parsed.query:
            path += "?" + parsed.query
        timeout_value = timeout if timeout > 0 else 0.05
        connection_cls = (
            http.client.HTTPSConnection if parsed.scheme == "https" else http.client.HTTPConnection
        )
        connection = connection_cls(parsed.hostname, port, timeout=timeout_value)
        try:
            connection.request(method, path, body=body_bytes, headers=headers)
            response = connection.getresponse()
            raw = response.read(65536)
            text = raw.decode("utf-8", "replace")
            response_headers = {key: value for key, value in response.getheaders()}
            return response.status, response_headers, text
        except (OSError, http.client.HTTPException, ssl.SSLError) as exc:
            raise _StageHttpError(
                f"webhook request failed: {type(exc).__name__}: {exc}", retryable=True
            ) from exc
        finally:
            connection.close()

    def _execute_webhook(
        self,
        exec_id: str,
        stage_id: str,
        config: dict[str, Any],
        stop_event: threading.Event,
        key: str,
    ) -> dict[str, Any]:
        url = config["url"]
        method = config["method"]
        headers = dict(config.get("headers", {}))
        if not any(name.lower() == "idempotency-key" for name in headers):
            headers["Idempotency-Key"] = key
        body = config.get("body")
        data: bytes | None = None
        if body is not None:
            data = json.dumps(body, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
            if not any(name.lower() == "content-type" for name in headers):
                headers["Content-Type"] = "application/json"
        retries = int(config.get("retries", 0))
        delay = float(config.get("retryDelaySeconds", 0))
        timeout = float(config.get("timeoutSeconds", 10))
        total_attempts = retries + 1
        last_error = ""
        for attempt in range(1, total_attempts + 1):
            self._check_stop(exec_id, stop_event)
            status: int | None = None
            response_headers: dict[str, str] = {}
            response_text = ""
            try:
                status, response_headers, response_text = self._http_call(
                    method, url, headers, data, timeout
                )
            except _StageHttpError as exc:
                last_error = str(exc)
                if not exc.retryable or attempt >= total_attempts:
                    raise OperationError(
                        f"webhook failed after {attempt} attempt(s): {last_error}"
                    ) from exc
            else:
                if 200 <= status < 400:
                    return {
                        "status": status,
                        "body": response_text,
                        "headers": response_headers,
                        "attempts": attempt,
                    }
                if 400 <= status < 500:
                    snippet = response_text[:200]
                    raise OperationError(
                        f"webhook returned HTTP {status}: {snippet}"
                    )
                last_error = f"webhook returned HTTP {status}"
                if attempt >= total_attempts:
                    raise OperationError(
                        f"webhook failed after {attempt} attempt(s): {last_error}"
                    )
            if delay > 0:
                stop_event.wait(delay)
            self._check_stop(exec_id, stop_event)
        raise OperationError(f"webhook failed: {last_error or 'unknown error'}")
