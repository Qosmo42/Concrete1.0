"""SQLite repositories for Mini Spinnaker."""

from __future__ import annotations

import json
import secrets
import sqlite3
import time
from collections import defaultdict
from typing import Any

from .config import iso_from_epoch
from .db import Database
from .errors import ConflictError

_UNSET = object()


def _new_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(6)}"


def _dumps(value: Any) -> str:
    return json.dumps(value, separators=(",", ":"), sort_keys=True)


def _loads(text: str | None, default: Any = None) -> Any:
    if text is None:
        return default
    return json.loads(text)


class Store:
    """Data access layer. Every write runs inside a SQLite transaction."""

    def __init__(self, db: Database, clock=time.time) -> None:
        self.db = db
        self.clock = clock

    def transaction(self):
        return self.db.transaction()

    def now_iso(self) -> str:
        return iso_from_epoch(self.clock())

    # ------------------------------------------------------------------ applications

    @staticmethod
    def _app_dict(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "name": row["name"],
            "displayName": row["display_name"],
            "description": row["description"],
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"],
        }

    def insert_application(
        self, name: str, display_name: str, description: str
    ) -> dict[str, Any]:
        with self.db.transaction():
            now = self.now_iso()
            try:
                self.db.execute(
                    "INSERT INTO applications(name, display_name, description, created_at, updated_at)"
                    " VALUES (?, ?, ?, ?, ?)",
                    (name, display_name, description, now, now),
                )
            except sqlite3.IntegrityError as exc:
                raise ConflictError(f"application '{name}' already exists") from exc
            return self.get_application(name)  # type: ignore[return-value]

    def get_application(self, name: str) -> dict[str, Any] | None:
        row = self.db.query_one("SELECT * FROM applications WHERE name = ?", (name,))
        return self._app_dict(row) if row else None

    def list_applications(self) -> list[dict[str, Any]]:
        rows = self.db.query("SELECT * FROM applications ORDER BY name ASC")
        return [self._app_dict(row) for row in rows]

    def delete_application_cascade(self, name: str) -> bool:
        with self.db.transaction():
            pipeline_ids = [
                row["id"]
                for row in self.db.query(
                    "SELECT id FROM pipelines WHERE application = ?", (name,)
                )
            ]
            for pipeline_id in pipeline_ids:
                self.db.execute(
                    "DELETE FROM cron_state WHERE pipeline_id = ?", (pipeline_id,)
                )
            self.db.execute("DELETE FROM executions WHERE application = ?", (name,))
            self.db.execute("DELETE FROM idempotency WHERE application = ?", (name,))
            self.db.execute("DELETE FROM audit_events WHERE application = ?", (name,))
            cur = self.db.execute("DELETE FROM applications WHERE name = ?", (name,))
            return cur.rowcount > 0

    # ------------------------------------------------------------- load balancers

    @staticmethod
    def _lb_dict(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["id"],
            "application": row["application"],
            "name": row["name"],
            "protocol": row["protocol"],
            "port": row["port"],
            "healthCheckPath": row["health_check_path"],
            "createdAt": row["created_at"],
        }

    def insert_load_balancer(
        self, application: str, spec: dict[str, Any]
    ) -> dict[str, Any]:
        with self.db.transaction():
            lb_id = _new_id("lb")
            try:
                self.db.execute(
                    "INSERT INTO load_balancers(id, application, name, protocol, port,"
                    " health_check_path, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (
                        lb_id,
                        application,
                        spec["name"],
                        spec["protocol"],
                        spec["port"],
                        spec["healthCheckPath"],
                        self.now_iso(),
                    ),
                )
            except sqlite3.IntegrityError as exc:
                raise ConflictError(
                    f"load balancer '{spec['name']}' already exists in application '{application}'"
                ) from exc
            return self.get_load_balancer(application, spec["name"])  # type: ignore[return-value]

    def get_load_balancer(self, application: str, name: str) -> dict[str, Any] | None:
        row = self.db.query_one(
            "SELECT * FROM load_balancers WHERE application = ? AND name = ?",
            (application, name),
        )
        return self._lb_dict(row) if row else None

    def list_load_balancers(self, application: str) -> list[dict[str, Any]]:
        rows = self.db.query(
            "SELECT * FROM load_balancers WHERE application = ? ORDER BY name ASC",
            (application,),
        )
        return [self._lb_dict(row) for row in rows]

    def delete_load_balancer(self, application: str, name: str) -> bool:
        with self.db.transaction():
            cur = self.db.execute(
                "DELETE FROM load_balancers WHERE application = ? AND name = ?",
                (application, name),
            )
            return cur.rowcount > 0

    def count_load_balancer_references(self, application: str, name: str) -> int:
        row = self.db.query_one(
            "SELECT COUNT(*) AS c FROM server_groups"
            " WHERE application = ? AND load_balancer = ? AND destroyed = 0",
            (application, name),
        )
        return int(row["c"]) if row else 0

    # ------------------------------------------------------------------- firewalls

    @staticmethod
    def _firewall_dict(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["id"],
            "application": row["application"],
            "name": row["name"],
            "rules": _loads(row["rules_json"], []),
            "createdAt": row["created_at"],
        }

    def insert_firewall(
        self, application: str, spec: dict[str, Any]
    ) -> dict[str, Any]:
        with self.db.transaction():
            firewall_id = _new_id("fw")
            try:
                self.db.execute(
                    "INSERT INTO firewalls(id, application, name, rules_json, created_at)"
                    " VALUES (?, ?, ?, ?, ?)",
                    (
                        firewall_id,
                        application,
                        spec["name"],
                        _dumps(spec["rules"]),
                        self.now_iso(),
                    ),
                )
            except sqlite3.IntegrityError as exc:
                raise ConflictError(
                    f"firewall '{spec['name']}' already exists in application '{application}'"
                ) from exc
            return self.get_firewall(application, spec["name"])  # type: ignore[return-value]

    def get_firewall(self, application: str, name: str) -> dict[str, Any] | None:
        row = self.db.query_one(
            "SELECT * FROM firewalls WHERE application = ? AND name = ?",
            (application, name),
        )
        return self._firewall_dict(row) if row else None

    def list_firewalls(self, application: str) -> list[dict[str, Any]]:
        rows = self.db.query(
            "SELECT * FROM firewalls WHERE application = ? ORDER BY name ASC",
            (application,),
        )
        return [self._firewall_dict(row) for row in rows]

    def delete_firewall(self, application: str, name: str) -> bool:
        with self.db.transaction():
            cur = self.db.execute(
                "DELETE FROM firewalls WHERE application = ? AND name = ?",
                (application, name),
            )
            return cur.rowcount > 0

    def count_firewall_references(self, application: str, name: str) -> int:
        row = self.db.query_one(
            "SELECT COUNT(*) AS c FROM server_groups"
            " WHERE application = ? AND firewall = ? AND destroyed = 0",
            (application, name),
        )
        return int(row["c"]) if row else 0

    # --------------------------------------------------------------- server groups

    def next_server_group_version(self, application: str, cluster: str) -> int:
        row = self.db.query_one(
            "SELECT COALESCE(MAX(version), 0) AS v FROM server_groups"
            " WHERE application = ? AND cluster = ?",
            (application, cluster),
        )
        return int(row["v"]) + 1

    def deploy_server_group_record(
        self,
        *,
        sg_id: str,
        application: str,
        cluster: str,
        name: str,
        version: int,
        image: str,
        capacity: dict[str, int],
        zone: str,
        load_balancer: str | None,
        firewall: str | None,
        ready_at: float,
        created_at: str,
        operation_key: str | None,
    ) -> str:
        with self.db.transaction():
            desired = capacity["desired"]
            self.db.execute(
                "INSERT INTO server_groups(id, application, cluster, name, version, image,"
                " capacity_min, capacity_max, capacity_desired, zone, load_balancer, firewall,"
                " enabled, destroyed, created_at, updated_at, operation_key, instance_seq)"
                " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)",
                (
                    sg_id,
                    application,
                    cluster,
                    name,
                    version,
                    image,
                    capacity["min"],
                    capacity["max"],
                    desired,
                    zone,
                    load_balancer,
                    firewall,
                    created_at,
                    created_at,
                    operation_key,
                    desired,
                ),
            )
            for seq in range(1, desired + 1):
                self.db.execute(
                    "INSERT INTO instances(id, server_group_id, seq, zone, health, ready_at,"
                    " health_override, created_at) VALUES (?, ?, ?, ?, 'STARTING', ?, NULL, ?)",
                    (
                        f"{sg_id}-i{seq:04d}",
                        sg_id,
                        seq,
                        zone,
                        ready_at,
                        created_at,
                    ),
                )
            return sg_id

    @staticmethod
    def _instance_dict(row: sqlite3.Row, now: float) -> dict[str, Any]:
        base = row["health"]
        override = row["health_override"]
        if override:
            effective = override
        elif base == "STARTING":
            effective = "HEALTHY" if now >= float(row["ready_at"]) else "STARTING"
        else:
            effective = base
        return {
            "id": row["id"],
            "serverGroupId": row["server_group_id"],
            "zone": row["zone"],
            "health": effective,
            "healthOverride": override,
            "readyAt": iso_from_epoch(float(row["ready_at"])),
            "createdAt": row["created_at"],
        }

    @staticmethod
    def _server_group_dict(
        row: sqlite3.Row, instances: list[dict[str, Any]]
    ) -> dict[str, Any]:
        if not instances:
            health = "EMPTY"
        elif any(i["health"] == "UNHEALTHY" for i in instances):
            health = "UNHEALTHY"
        elif any(i["health"] == "STARTING" for i in instances):
            health = "DEPLOYING"
        else:
            health = "HEALTHY"
        destroyed = bool(row["destroyed"])
        return {
            "id": row["id"],
            "application": row["application"],
            "cluster": row["cluster"],
            "name": row["name"],
            "version": row["version"],
            "image": row["image"],
            "capacity": {
                "min": row["capacity_min"],
                "max": row["capacity_max"],
                "desired": row["capacity_desired"],
            },
            "zone": row["zone"],
            "loadBalancer": row["load_balancer"],
            "firewall": row["firewall"],
            "enabled": bool(row["enabled"]),
            "destroyed": destroyed,
            "health": health,
            "status": "DESTROYED" if destroyed else health,
            "instances": instances,
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"],
            "destroyedAt": row["destroyed_at"],
            "operationKey": row["operation_key"],
        }

    def get_server_group_record(self, sg_id: str) -> dict[str, Any] | None:
        row = self.db.query_one("SELECT * FROM server_groups WHERE id = ?", (sg_id,))
        if row is None:
            return None
        now = self.clock()
        instance_rows = self.db.query(
            "SELECT * FROM instances WHERE server_group_id = ? ORDER BY seq ASC",
            (sg_id,),
        )
        instances = [self._instance_dict(inst, now) for inst in instance_rows]
        return self._server_group_dict(row, instances)

    def list_server_groups(
        self,
        application: str,
        cluster: str | None = None,
        *,
        include_destroyed: bool = False,
    ) -> list[dict[str, Any]]:
        sql = "SELECT * FROM server_groups WHERE application = ?"
        params: list[Any] = [application]
        if cluster is not None:
            sql += " AND cluster = ?"
            params.append(cluster)
        if not include_destroyed:
            sql += " AND destroyed = 0"
        sql += " ORDER BY cluster ASC, version DESC"
        rows = self.db.query(sql, tuple(params))
        if not rows:
            return []
        ids = [row["id"] for row in rows]
        placeholders = ",".join("?" for _ in ids)
        instance_rows = self.db.query(
            f"SELECT * FROM instances WHERE server_group_id IN ({placeholders})"
            " ORDER BY server_group_id ASC, seq ASC",
            tuple(ids),
        )
        now = self.clock()
        grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for inst in instance_rows:
            grouped[inst["server_group_id"]].append(self._instance_dict(inst, now))
        return [self._server_group_dict(row, grouped[row["id"]]) for row in rows]

    def set_server_group_enabled(
        self, sg_id: str, enabled: bool, updated_at: str
    ) -> None:
        with self.db.transaction():
            self.db.execute(
                "UPDATE server_groups SET enabled = ?, updated_at = ? WHERE id = ?",
                (1 if enabled else 0, updated_at, sg_id),
            )

    def set_server_group_destroyed(self, sg_id: str, updated_at: str) -> None:
        with self.db.transaction():
            self.db.execute(
                "UPDATE server_groups SET destroyed = 1, enabled = 0, destroyed_at = ?,"
                " updated_at = ? WHERE id = ?",
                (updated_at, updated_at, sg_id),
            )
            self.db.execute("DELETE FROM instances WHERE server_group_id = ?", (sg_id,))

    def set_server_group_health_override(self, sg_id: str, override: str | None) -> None:
        with self.db.transaction():
            self.db.execute(
                "UPDATE instances SET health_override = ? WHERE server_group_id = ?",
                (override, sg_id),
            )

    def resize_server_group_record(
        self,
        sg_id: str,
        capacity: dict[str, int],
        *,
        zone: str,
        ready_at: float,
        created_at: str,
        updated_at: str,
    ) -> None:
        with self.db.transaction():
            row = self.db.query_one(
                "SELECT instance_seq FROM server_groups WHERE id = ?", (sg_id,)
            )
            if row is None:
                return
            count_row = self.db.query_one(
                "SELECT COUNT(*) AS c FROM instances WHERE server_group_id = ?", (sg_id,)
            )
            count = int(count_row["c"]) if count_row else 0
            desired = capacity["desired"]
            next_seq = int(row["instance_seq"])
            if desired > count:
                for _ in range(desired - count):
                    next_seq += 1
                    self.db.execute(
                        "INSERT INTO instances(id, server_group_id, seq, zone, health, ready_at,"
                        " health_override, created_at) VALUES (?, ?, ?, ?, 'STARTING', ?, NULL, ?)",
                        (
                            f"{sg_id}-i{next_seq:04d}",
                            sg_id,
                            next_seq,
                            zone,
                            ready_at,
                            created_at,
                        ),
                    )
            elif desired < count:
                remove_n = count - desired
                self.db.execute(
                    "DELETE FROM instances WHERE server_group_id = ? AND seq IN"
                    " (SELECT seq FROM instances WHERE server_group_id = ?"
                    " ORDER BY seq DESC LIMIT ?)",
                    (sg_id, sg_id, remove_n),
                )
            self.db.execute(
                "UPDATE server_groups SET capacity_min = ?, capacity_max = ?,"
                " capacity_desired = ?, instance_seq = ?, updated_at = ? WHERE id = ?",
                (
                    capacity["min"],
                    capacity["max"],
                    desired,
                    next_seq,
                    updated_at,
                    sg_id,
                ),
            )

    # ------------------------------------------------------------------- pipelines

    @staticmethod
    def _pipeline_dict(row: sqlite3.Row) -> dict[str, Any]:
        definition = _loads(row["definition_json"], {})
        return {
            "id": row["id"],
            "application": row["application"],
            "name": row["name"],
            "enabled": bool(row["enabled"]),
            "description": definition.get("description", ""),
            "allowConcurrentExecutions": definition.get(
                "allowConcurrentExecutions", True
            ),
            "parameters": definition.get("parameters", []),
            "triggers": definition.get("triggers", []),
            "stages": definition.get("stages", []),
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"],
        }

    def get_pipeline_by_name(
        self, application: str, name: str
    ) -> dict[str, Any] | None:
        row = self.db.query_one(
            "SELECT * FROM pipelines WHERE application = ? AND name = ?",
            (application, name),
        )
        return self._pipeline_dict(row) if row else None

    def get_pipeline_record(self, pipeline_id: str) -> dict[str, Any] | None:
        row = self.db.query_one("SELECT * FROM pipelines WHERE id = ?", (pipeline_id,))
        return self._pipeline_dict(row) if row else None

    def list_pipeline_records(self, application: str) -> list[dict[str, Any]]:
        rows = self.db.query(
            "SELECT * FROM pipelines WHERE application = ? ORDER BY name ASC",
            (application,),
        )
        return [self._pipeline_dict(row) for row in rows]

    def list_all_pipeline_records(self) -> list[dict[str, Any]]:
        rows = self.db.query("SELECT * FROM pipelines ORDER BY application, name")
        return [self._pipeline_dict(row) for row in rows]

    def insert_pipeline_record(
        self,
        application: str,
        name: str,
        enabled: bool,
        definition: dict[str, Any],
        *,
        pipeline_id: str | None = None,
    ) -> dict[str, Any]:
        with self.db.transaction():
            if self.get_pipeline_by_name(application, name) is not None:
                raise ConflictError(
                    f"pipeline '{name}' already exists in application '{application}'"
                )
            pid = pipeline_id or _new_id("pl")
            now = self.now_iso()
            try:
                self.db.execute(
                    "INSERT INTO pipelines(id, application, name, enabled, definition_json,"
                    " created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (
                        pid,
                        application,
                        name,
                        1 if enabled else 0,
                        _dumps(definition),
                        now,
                        now,
                    ),
                )
            except sqlite3.IntegrityError as exc:
                raise ConflictError(
                    f"pipeline '{name}' already exists in application '{application}'"
                ) from exc
            return self.get_pipeline_record(pid)  # type: ignore[return-value]

    def update_pipeline_record(
        self,
        pipeline_id: str,
        *,
        name: str | None = None,
        enabled: bool | None = None,
        definition: dict[str, Any] | None = None,
    ) -> dict[str, Any] | None:
        with self.db.transaction():
            existing = self.get_pipeline_record(pipeline_id)
            if existing is None:
                return None
            new_name = existing["name"] if name is None else name
            if new_name != existing["name"]:
                duplicate = self.get_pipeline_by_name(existing["application"], new_name)
                if duplicate is not None and duplicate["id"] != pipeline_id:
                    raise ConflictError(
                        f"pipeline '{new_name}' already exists in application"
                        f" '{existing['application']}'"
                    )
            new_enabled = existing["enabled"] if enabled is None else enabled
            if definition is None:
                definition = {
                    "description": existing["description"],
                    "allowConcurrentExecutions": existing["allowConcurrentExecutions"],
                    "parameters": existing["parameters"],
                    "triggers": existing["triggers"],
                    "stages": existing["stages"],
                }
            self.db.execute(
                "UPDATE pipelines SET name = ?, enabled = ?, definition_json = ?,"
                " updated_at = ? WHERE id = ?",
                (
                    new_name,
                    1 if new_enabled else 0,
                    _dumps(definition),
                    self.now_iso(),
                    pipeline_id,
                ),
            )
            return self.get_pipeline_record(pipeline_id)

    def set_pipeline_enabled(self, pipeline_id: str, enabled: bool) -> bool:
        with self.db.transaction():
            cur = self.db.execute(
                "UPDATE pipelines SET enabled = ?, updated_at = ? WHERE id = ?",
                (1 if enabled else 0, self.now_iso(), pipeline_id),
            )
            return cur.rowcount > 0

    def delete_pipeline_record(self, pipeline_id: str) -> bool:
        with self.db.transaction():
            self.db.execute(
                "DELETE FROM cron_state WHERE pipeline_id = ?", (pipeline_id,)
            )
            cur = self.db.execute("DELETE FROM pipelines WHERE id = ?", (pipeline_id,))
            return cur.rowcount > 0

    # ------------------------------------------------------------------ executions

    @staticmethod
    def _execution_dict(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["id"],
            "application": row["application"],
            "pipelineId": row["pipeline_id"],
            "pipelineName": row["pipeline_name"],
            "status": row["status"],
            "trigger": _loads(row["trigger_json"], {}),
            "parameters": _loads(row["parameters_json"], {}),
            "state": _loads(row["state_json"], {}),
            "createdAt": row["created_at"],
            "startedAt": row["started_at"],
            "finishedAt": row["finished_at"],
            "updatedAt": row["updated_at"],
            "error": row["error"],
        }

    def insert_execution_record(
        self,
        *,
        execution_id: str,
        application: str,
        pipeline_id: str,
        pipeline_name: str,
        status: str,
        trigger: dict[str, Any],
        parameters: dict[str, Any],
        state: dict[str, Any],
        created_at: str | None = None,
        started_at: str | None = None,
    ) -> dict[str, Any]:
        with self.db.transaction():
            now = created_at or self.now_iso()
            self.db.execute(
                "INSERT INTO executions(id, application, pipeline_id, pipeline_name, status,"
                " trigger_json, parameters_json, state_json, created_at, started_at,"
                " finished_at, updated_at, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL)",
                (
                    execution_id,
                    application,
                    pipeline_id,
                    pipeline_name,
                    status,
                    _dumps(trigger),
                    _dumps(parameters),
                    _dumps(state),
                    now,
                    started_at,
                    now,
                ),
            )
            return self.get_execution_record(execution_id)  # type: ignore[return-value]

    def get_execution_record(self, execution_id: str) -> dict[str, Any] | None:
        row = self.db.query_one("SELECT * FROM executions WHERE id = ?", (execution_id,))
        return self._execution_dict(row) if row else None

    def list_execution_records(
        self,
        *,
        application: str | None = None,
        pipeline_id: str | None = None,
        status: str | None = None,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if application is not None:
            clauses.append("application = ?")
            params.append(application)
        if pipeline_id is not None:
            clauses.append("pipeline_id = ?")
            params.append(pipeline_id)
        if status is not None:
            clauses.append("status = ?")
            params.append(status)
        sql = "SELECT * FROM executions"
        if clauses:
            sql += " WHERE " + " AND ".join(clauses)
        sql += " ORDER BY created_at DESC, id DESC LIMIT ?"
        params.append(max(1, min(int(limit), 1000)))
        rows = self.db.query(sql, tuple(params))
        return [self._execution_dict(row) for row in rows]

    def update_execution_record(
        self,
        execution_id: str,
        *,
        status: str | None = None,
        state: dict[str, Any] | None = None,
        started_at: Any = _UNSET,
        finished_at: Any = _UNSET,
        error: Any = _UNSET,
        updated_at: str | None = None,
    ) -> dict[str, Any] | None:
        with self.db.transaction():
            sets: list[str] = []
            params: list[Any] = []
            if status is not None:
                sets.append("status = ?")
                params.append(status)
            if state is not None:
                sets.append("state_json = ?")
                params.append(_dumps(state))
            if started_at is not _UNSET:
                sets.append("started_at = ?")
                params.append(started_at)
            if finished_at is not _UNSET:
                sets.append("finished_at = ?")
                params.append(finished_at)
            if error is not _UNSET:
                sets.append("error = ?")
                params.append(error)
            sets.append("updated_at = ?")
            params.append(updated_at or self.now_iso())
            params.append(execution_id)
            self.db.execute(
                f"UPDATE executions SET {', '.join(sets)} WHERE id = ?", tuple(params)
            )
            return self.get_execution_record(execution_id)

    def count_executions(
        self,
        *,
        application: str | None = None,
        pipeline_id: str | None = None,
        status: str | None = None,
    ) -> int:
        clauses: list[str] = []
        params: list[Any] = []
        if application is not None:
            clauses.append("application = ?")
            params.append(application)
        if pipeline_id is not None:
            clauses.append("pipeline_id = ?")
            params.append(pipeline_id)
        if status is not None:
            clauses.append("status = ?")
            params.append(status)
        sql = "SELECT COUNT(*) AS c FROM executions"
        if clauses:
            sql += " WHERE " + " AND ".join(clauses)
        row = self.db.query_one(sql, tuple(params))
        return int(row["c"]) if row else 0

    # ---------------------------------------------------------------- idempotency

    def get_idempotent(self, operation_key: str) -> dict[str, Any] | None:
        row = self.db.query_one(
            "SELECT * FROM idempotency WHERE operation_key = ?", (operation_key,)
        )
        if row is None:
            return None
        return {
            "operationKey": row["operation_key"],
            "application": row["application"],
            "kind": row["kind"],
            "result": _loads(row["result_json"], {}),
            "createdAt": row["created_at"],
        }

    def put_idempotent(
        self, operation_key: str, application: str, kind: str, result: dict[str, Any]
    ) -> dict[str, Any]:
        with self.db.transaction():
            existing = self.get_idempotent(operation_key)
            if existing is not None:
                return existing["result"]
            self.db.execute(
                "INSERT INTO idempotency(operation_key, application, kind, result_json,"
                " created_at) VALUES (?, ?, ?, ?, ?)",
                (operation_key, application, kind, _dumps(result), self.now_iso()),
            )
            return result

    # ---------------------------------------------------------------------- audit

    def add_audit(
        self,
        application: str,
        actor: str,
        operation: str,
        target: str,
        details: dict[str, Any] | None = None,
    ) -> int:
        with self.db.transaction():
            cur = self.db.execute(
                "INSERT INTO audit_events(application, actor, operation, target,"
                " details_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (
                    application,
                    actor,
                    operation,
                    target,
                    _dumps(details or {}),
                    self.now_iso(),
                ),
            )
            return int(cur.lastrowid)

    def list_audit(
        self, application: str | None = None, limit: int = 200
    ) -> list[dict[str, Any]]:
        limit = max(1, min(int(limit), 2000))
        if application is None:
            rows = self.db.query(
                "SELECT * FROM audit_events ORDER BY seq DESC LIMIT ?", (limit,)
            )
        else:
            rows = self.db.query(
                "SELECT * FROM audit_events WHERE application = ? ORDER BY seq DESC LIMIT ?",
                (application, limit),
            )
        rows = list(reversed(rows))
        return [
            {
                "seq": row["seq"],
                "application": row["application"],
                "actor": row["actor"],
                "operation": row["operation"],
                "target": row["target"],
                "details": _loads(row["details_json"], {}),
                "createdAt": row["created_at"],
            }
            for row in rows
        ]

    # ------------------------------------------------------------------ cron state

    def get_cron_last_fired(self, pipeline_id: str, trigger_index: int) -> str | None:
        row = self.db.query_one(
            "SELECT last_fired_minute FROM cron_state WHERE pipeline_id = ? AND trigger_index = ?",
            (pipeline_id, trigger_index),
        )
        return row["last_fired_minute"] if row else None

    def set_cron_last_fired(
        self, pipeline_id: str, trigger_index: int, minute_key: str
    ) -> None:
        with self.db.transaction():
            self.db.execute(
                "INSERT INTO cron_state(pipeline_id, trigger_index, last_fired_minute)"
                " VALUES (?, ?, ?) ON CONFLICT(pipeline_id, trigger_index)"
                " DO UPDATE SET last_fired_minute = excluded.last_fired_minute",
                (pipeline_id, trigger_index, minute_key),
            )
