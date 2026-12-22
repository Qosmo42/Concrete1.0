"""Simulated cloud provider for Mini Spinnaker.

Models applications, load balancers, firewalls, server groups, instances, health,
and traffic routing. Every mutation is transactional and recorded in the audit log.
"""

from __future__ import annotations

import secrets
import threading
import time
from typing import Any, Callable

from .config import (
    DEFAULT_HEALTH_DELAY,
    DEFAULT_HEALTH_TIMEOUT,
    DEFAULT_POLL_INTERVAL,
    iso_from_epoch,
)
from .errors import (
    ConflictError,
    HealthTimeoutError,
    NotFoundError,
    OperationError,
    ValidationError,
)
from .store import Store
from .validation import (
    validate_bool,
    validate_capacity,
    validate_firewall_spec,
    validate_int,
    validate_load_balancer_spec,
    validate_slug,
    validate_text,
)


def _new_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(6)}"


class Cloud:
    """Deterministic simulated cloud backed by the SQLite store."""

    def __init__(
        self,
        store: Store,
        *,
        health_delay: float = DEFAULT_HEALTH_DELAY,
        poll_interval: float = DEFAULT_POLL_INTERVAL,
        default_health_timeout: float = DEFAULT_HEALTH_TIMEOUT,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self.store = store
        self.health_delay = float(health_delay)
        self.poll_interval = max(0.001, float(poll_interval))
        self.default_health_timeout = float(default_health_timeout)
        self._sleep = sleep

    @property
    def clock(self) -> Callable[[], float]:
        return self.store.clock

    def _now(self) -> float:
        return float(self.clock())

    def _now_iso(self) -> str:
        return iso_from_epoch(self._now())

    def _require_application(self, app: str) -> dict[str, Any]:
        validate_slug(app, "application")
        application = self.store.get_application(app)
        if application is None:
            raise NotFoundError(f"application '{app}' not found")
        return application

    def _require_server_group(self, app: str, sg_id: str) -> dict[str, Any]:
        validate_slug(app, "application")
        sg = self.store.get_server_group_record(sg_id)
        if sg is None or sg["application"] != app:
            raise NotFoundError(
                f"server group '{sg_id}' not found in application '{app}'"
            )
        return sg

    def _timeout_value(self, timeout: Any, field: str = "healthTimeoutSeconds") -> float:
        if isinstance(timeout, bool) or not isinstance(timeout, (int, float)):
            raise ValidationError(f"'{field}' must be a number", details={"field": field})
        value = float(timeout)
        if value < 0 or value > 3600:
            raise ValidationError(
                f"'{field}' must be between 0 and 3600 seconds",
                details={"field": field},
            )
        return value

    # ------------------------------------------------------------------ applications

    def create_application(self, data: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(data, dict):
            raise ValidationError("application body must be a JSON object")
        unknown = set(data) - {"name", "displayName", "description"}
        if unknown:
            raise ValidationError(
                f"unknown application field(s): {', '.join(sorted(unknown))}"
            )
        name = validate_slug(data.get("name"), "name")
        display_name = validate_text(
            data.get("displayName", name), "displayName", max_len=128
        )
        description = validate_text(
            data.get("description", ""), "description", max_len=1024, allow_empty=True
        )
        with self.store.transaction():
            if self.store.get_application(name) is not None:
                raise ConflictError(f"application '{name}' already exists")
            app = self.store.insert_application(name, display_name, description)
            self.store.add_audit(
                name,
                "api",
                "application.created",
                name,
                {"displayName": display_name},
            )
            return app

    def list_applications(self) -> list[dict[str, Any]]:
        return self.store.list_applications()

    def get_application(self, app: str) -> dict[str, Any]:
        return self._require_application(app)

    def delete_application(self, app: str) -> dict[str, Any]:
        with self.store.transaction():
            self._require_application(app)
            active = self.store.count_executions(application=app, status="RUNNING")
            if active:
                raise ConflictError(
                    f"cannot delete application '{app}' while {active} execution(s) are running"
                )
            self.store.delete_application_cascade(app)
            return {"deleted": app}

    # ---------------------------------------------------------------- load balancers

    def create_load_balancer(self, app: str, data: dict[str, Any]) -> dict[str, Any]:
        spec = validate_load_balancer_spec(data)
        with self.store.transaction():
            self._require_application(app)
            if self.store.get_load_balancer(app, spec["name"]) is not None:
                raise ConflictError(
                    f"load balancer '{spec['name']}' already exists in application '{app}'"
                )
            lb = self.store.insert_load_balancer(app, spec)
            self.store.add_audit(
                app,
                "api",
                "load_balancer.created",
                spec["name"],
                {"id": lb["id"], "protocol": lb["protocol"], "port": lb["port"]},
            )
            return lb

    def list_load_balancers(self, app: str) -> list[dict[str, Any]]:
        self._require_application(app)
        return self.store.list_load_balancers(app)

    def get_load_balancer(self, app: str, name: str) -> dict[str, Any]:
        self._require_application(app)
        lb = self.store.get_load_balancer(app, name)
        if lb is None:
            raise NotFoundError(
                f"load balancer '{name}' not found in application '{app}'"
            )
        return lb

    def delete_load_balancer(self, app: str, name: str) -> dict[str, Any]:
        with self.store.transaction():
            self._require_application(app)
            if self.store.get_load_balancer(app, name) is None:
                raise NotFoundError(
                    f"load balancer '{name}' not found in application '{app}'"
                )
            refs = self.store.count_load_balancer_references(app, name)
            if refs:
                raise ConflictError(
                    f"load balancer '{name}' is still referenced by {refs} live server group(s)"
                )
            self.store.delete_load_balancer(app, name)
            self.store.add_audit(app, "api", "load_balancer.deleted", name, {})
            return {"deleted": name}

    # --------------------------------------------------------------------- firewalls

    def create_firewall(self, app: str, data: dict[str, Any]) -> dict[str, Any]:
        spec = validate_firewall_spec(data)
        with self.store.transaction():
            self._require_application(app)
            if self.store.get_firewall(app, spec["name"]) is not None:
                raise ConflictError(
                    f"firewall '{spec['name']}' already exists in application '{app}'"
                )
            firewall = self.store.insert_firewall(app, spec)
            self.store.add_audit(
                app,
                "api",
                "firewall.created",
                spec["name"],
                {"id": firewall["id"], "ruleCount": len(firewall["rules"])},
            )
            return firewall

    def list_firewalls(self, app: str) -> list[dict[str, Any]]:
        self._require_application(app)
        return self.store.list_firewalls(app)

    def get_firewall(self, app: str, name: str) -> dict[str, Any]:
        self._require_application(app)
        firewall = self.store.get_firewall(app, name)
        if firewall is None:
            raise NotFoundError(f"firewall '{name}' not found in application '{app}'")
        return firewall

    def delete_firewall(self, app: str, name: str) -> dict[str, Any]:
        with self.store.transaction():
            self._require_application(app)
            if self.store.get_firewall(app, name) is None:
                raise NotFoundError(f"firewall '{name}' not found in application '{app}'")
            refs = self.store.count_firewall_references(app, name)
            if refs:
                raise ConflictError(
                    f"firewall '{name}' is still referenced by {refs} live server group(s)"
                )
            self.store.delete_firewall(app, name)
            self.store.add_audit(app, "api", "firewall.deleted", name, {})
            return {"deleted": name}

    # ---------------------------------------------------------------- server groups

    def create_server_group(
        self,
        app: str,
        cluster: str,
        image: str,
        capacity: dict[str, int],
        *,
        zone: str = "local-1",
        load_balancer: str | None = None,
        firewall: str | None = None,
        operation_key: str | None = None,
        actor: str = "api",
    ) -> dict[str, Any]:
        validate_slug(app, "application")
        cluster = validate_slug(cluster, "cluster")
        image = validate_text(image, "image", max_len=512)
        zone = validate_text(zone, "zone", max_len=64)
        cap = validate_capacity(capacity)
        if load_balancer is not None:
            load_balancer = validate_slug(load_balancer, "loadBalancer")
        if firewall is not None:
            firewall = validate_slug(firewall, "firewall")
        with self.store.transaction():
            self._require_application(app)
            if operation_key:
                existing = self.store.get_idempotent(operation_key)
                if existing is not None:
                    return existing["result"]
            if load_balancer is not None and self.store.get_load_balancer(
                app, load_balancer
            ) is None:
                raise ValidationError(
                    f"load balancer '{load_balancer}' not found in application '{app}'",
                    details={"field": "loadBalancer"},
                )
            if firewall is not None and self.store.get_firewall(app, firewall) is None:
                raise ValidationError(
                    f"firewall '{firewall}' not found in application '{app}'",
                    details={"field": "firewall"},
                )
            version = self.store.next_server_group_version(app, cluster)
            sg_id = _new_id("sg")
            name = f"{app}-{cluster}-v{version:03d}"
            now = self._now()
            now_iso = iso_from_epoch(now)
            ready_at = now + self.health_delay
            self.store.deploy_server_group_record(
                sg_id=sg_id,
                application=app,
                cluster=cluster,
                name=name,
                version=version,
                image=image,
                capacity=cap,
                zone=zone,
                load_balancer=load_balancer,
                firewall=firewall,
                ready_at=ready_at,
                created_at=now_iso,
                operation_key=operation_key,
            )
            self.store.add_audit(
                app,
                actor,
                "server_group.deployed",
                name,
                {
                    "serverGroupId": sg_id,
                    "cluster": cluster,
                    "version": version,
                    "image": image,
                    "capacity": cap,
                    "loadBalancer": load_balancer,
                    "firewall": firewall,
                    "enabled": False,
                    "operationKey": operation_key,
                },
            )
            result = self.store.get_server_group_record(sg_id)
            assert result is not None
            if operation_key:
                self.store.put_idempotent(
                    operation_key, app, "create_server_group", result
                )
            return result

    def get_server_group(self, app: str, sg_id: str) -> dict[str, Any]:
        return self._require_server_group(app, sg_id)

    def list_server_groups(
        self, app: str, cluster: str | None = None
    ) -> list[dict[str, Any]]:
        self._require_application(app)
        if cluster is not None:
            validate_slug(cluster, "cluster")
        return self.store.list_server_groups(app, cluster=cluster)

    def list_clusters(self, app: str) -> list[dict[str, Any]]:
        self._require_application(app)
        groups = self.store.list_server_groups(app)
        by_cluster: dict[str, list[dict[str, Any]]] = {}
        for sg in groups:
            by_cluster.setdefault(sg["cluster"], []).append(sg)
        return [
            {
                "cluster": cluster,
                "serverGroups": sorted(
                    by_cluster[cluster], key=lambda g: g["version"], reverse=True
                ),
            }
            for cluster in sorted(by_cluster)
        ]

    def wait_for_server_group_health(
        self,
        app: str,
        sg_id: str,
        timeout: float,
        *,
        stop_event: threading.Event | None = None,
    ) -> dict[str, Any]:
        timeout = self._timeout_value(timeout)
        deadline = self._now() + timeout
        while True:
            if stop_event is not None and stop_event.is_set():
                raise OperationError(
                    f"canceled while waiting for server group '{sg_id}' health"
                )
            sg = self.get_server_group(app, sg_id)
            if sg["destroyed"]:
                raise OperationError(f"server group '{sg['name']}' was destroyed")
            if sg["health"] == "HEALTHY":
                return sg
            if sg["health"] == "UNHEALTHY":
                raise OperationError(f"server group '{sg['name']}' is UNHEALTHY")
            now = self._now()
            if now >= deadline:
                raise HealthTimeoutError(
                    f"server group '{sg['name']}' did not become healthy within"
                    f" {timeout:g}s (status {sg['health']})"
                )
            sleep_for = min(self.poll_interval, max(0.0, deadline - now))
            if sleep_for <= 0:
                sleep_for = self.poll_interval
            self._sleep(sleep_for)

    def _set_server_group_enabled(
        self,
        app: str,
        sg_id: str,
        enabled: bool,
        *,
        actor: str,
        operation_key: str | None,
    ) -> dict[str, Any]:
        with self.store.transaction():
            self._require_application(app)
            if operation_key:
                existing = self.store.get_idempotent(operation_key)
                if existing is not None:
                    return existing["result"]
            sg = self._require_server_group(app, sg_id)
            if sg["destroyed"]:
                raise ConflictError(f"server group '{sg['name']}' is destroyed")
            if sg["enabled"] == enabled:
                if operation_key:
                    self.store.put_idempotent(
                        operation_key,
                        app,
                        "server_group.enabled" if enabled else "server_group.disabled",
                        sg,
                    )
                return sg
            now_iso = self._now_iso()
            self.store.set_server_group_enabled(sg_id, enabled, now_iso)
            updated = self.store.get_server_group_record(sg_id)
            assert updated is not None
            traffic = None
            if updated["loadBalancer"]:
                traffic = self._compute_lb_route(app, updated["loadBalancer"])["routes"]
            self.store.add_audit(
                app,
                actor,
                "server_group.enabled" if enabled else "server_group.disabled",
                updated["name"],
                {
                    "serverGroupId": sg_id,
                    "cluster": updated["cluster"],
                    "enabled": enabled,
                    "loadBalancer": updated["loadBalancer"],
                    "traffic": traffic,
                },
            )
            if operation_key:
                self.store.put_idempotent(
                    operation_key,
                    app,
                    "server_group.enabled" if enabled else "server_group.disabled",
                    updated,
                )
            return updated

    def enable_server_group(
        self,
        app: str,
        sg_id: str,
        *,
        actor: str = "api",
        operation_key: str | None = None,
    ) -> dict[str, Any]:
        return self._set_server_group_enabled(
            app, sg_id, True, actor=actor, operation_key=operation_key
        )

    def disable_server_group(
        self,
        app: str,
        sg_id: str,
        *,
        actor: str = "api",
        operation_key: str | None = None,
    ) -> dict[str, Any]:
        return self._set_server_group_enabled(
            app, sg_id, False, actor=actor, operation_key=operation_key
        )

    def resize_server_group(
        self,
        app: str,
        sg_id: str,
        desired: int,
        *,
        min_capacity: int | None = None,
        max_capacity: int | None = None,
        actor: str = "api",
        operation_key: str | None = None,
    ) -> dict[str, Any]:
        validate_slug(app, "application")
        desired = validate_int(desired, "desired", minimum=1)
        with self.store.transaction():
            self._require_application(app)
            if operation_key:
                existing = self.store.get_idempotent(operation_key)
                if existing is not None:
                    return existing["result"]
            sg = self._require_server_group(app, sg_id)
            if sg["destroyed"]:
                raise ConflictError(f"server group '{sg['name']}' is destroyed")
            old = sg["capacity"]
            new_min = old["min"] if min_capacity is None else min_capacity
            new_max = old["max"] if max_capacity is None else max_capacity
            if isinstance(new_min, bool) or not isinstance(new_min, int):
                raise ValidationError("'min' must be an integer", details={"field": "min"})
            if isinstance(new_max, bool) or not isinstance(new_max, int):
                raise ValidationError("'max' must be an integer", details={"field": "max"})
            cap = validate_capacity(
                {"min": new_min, "max": new_max, "desired": desired}
            )
            if cap == old:
                if operation_key:
                    self.store.put_idempotent(
                        operation_key, app, "server_group.resized", sg
                    )
                return sg
            now = self._now()
            now_iso = iso_from_epoch(now)
            self.store.resize_server_group_record(
                sg_id,
                cap,
                zone=sg["zone"],
                ready_at=now + self.health_delay,
                created_at=now_iso,
                updated_at=now_iso,
            )
            self.store.add_audit(
                app,
                actor,
                "server_group.resized",
                sg["name"],
                {
                    "serverGroupId": sg_id,
                    "cluster": sg["cluster"],
                    "oldCapacity": old,
                    "newCapacity": cap,
                },
            )
            updated = self.store.get_server_group_record(sg_id)
            assert updated is not None
            if operation_key:
                self.store.put_idempotent(
                    operation_key, app, "server_group.resized", updated
                )
            return updated

    def destroy_server_group(
        self,
        app: str,
        sg_id: str,
        *,
        actor: str = "api",
        operation_key: str | None = None,
    ) -> dict[str, Any]:
        with self.store.transaction():
            self._require_application(app)
            if operation_key:
                existing = self.store.get_idempotent(operation_key)
                if existing is not None:
                    return existing["result"]
            sg = self._require_server_group(app, sg_id)
            if sg["destroyed"]:
                if operation_key:
                    self.store.put_idempotent(
                        operation_key, app, "server_group.destroyed", sg
                    )
                return sg
            self.store.set_server_group_destroyed(sg_id, self._now_iso())
            self.store.add_audit(
                app,
                actor,
                "server_group.destroyed",
                sg["name"],
                {
                    "serverGroupId": sg_id,
                    "cluster": sg["cluster"],
                    "wasEnabled": sg["enabled"],
                },
            )
            updated = self.store.get_server_group_record(sg_id)
            assert updated is not None
            if operation_key:
                self.store.put_idempotent(
                    operation_key, app, "server_group.destroyed", updated
                )
            return updated

    def set_server_group_health(
        self, app: str, sg_id: str, healthy: bool | None, *, actor: str = "api"
    ) -> dict[str, Any]:
        if healthy is not None:
            validate_bool(healthy, "healthy")
        override = None if healthy is None else ("HEALTHY" if healthy else "UNHEALTHY")
        with self.store.transaction():
            self._require_application(app)
            sg = self._require_server_group(app, sg_id)
            if sg["destroyed"]:
                raise ConflictError(f"server group '{sg['name']}' is destroyed")
            self.store.set_server_group_health_override(sg_id, override)
            self.store.add_audit(
                app,
                actor,
                "server_group.health_override",
                sg["name"],
                {"serverGroupId": sg_id, "healthy": healthy, "override": override},
            )
            updated = self.store.get_server_group_record(sg_id)
            assert updated is not None
            return updated

    # --------------------------------------------------------------------- traffic

    def _compute_lb_route(self, app: str, lb_name: str) -> dict[str, Any]:
        lb = self.store.get_load_balancer(app, lb_name)
        if lb is None:
            raise NotFoundError(
                f"load balancer '{lb_name}' not found in application '{app}'"
            )
        groups = self.store.list_server_groups(app)
        eligible: list[tuple[dict[str, Any], int]] = []
        total = 0
        for sg in groups:
            if (
                sg["loadBalancer"] != lb_name
                or not sg["enabled"]
                or sg["destroyed"]
            ):
                continue
            healthy = sum(1 for inst in sg["instances"] if inst["health"] == "HEALTHY")
            if healthy <= 0:
                continue
            eligible.append((sg, healthy))
            total += healthy
        routes = []
        for sg, healthy in eligible:
            routes.append(
                {
                    "serverGroupId": sg["id"],
                    "name": sg["name"],
                    "cluster": sg["cluster"],
                    "image": sg["image"],
                    "healthyInstances": healthy,
                    "totalInstances": len(sg["instances"]),
                    "trafficPercent": round(healthy * 100.0 / total, 2) if total else 0.0,
                }
            )
        return {"loadBalancer": lb, "routes": routes, "totalHealthyInstances": total}

    def get_lb_route(self, app: str, lb_name: str) -> dict[str, Any]:
        with self.store.transaction():
            self._require_application(app)
            return self._compute_lb_route(app, lb_name)

    # ---------------------------------------------------------------- selectors / rollback

    def select_server_group(
        self,
        app: str,
        cluster: str,
        selector: str,
        *,
        server_group_id: str | None = None,
    ) -> dict[str, Any]:
        with self.store.transaction():
            self._require_application(app)
            cluster = validate_slug(cluster, "cluster")
            if server_group_id:
                sg = self.store.get_server_group_record(server_group_id)
                if sg is None or sg["application"] != app:
                    raise NotFoundError(
                        f"server group '{server_group_id}' not found in application '{app}'"
                    )
                if sg["cluster"] != cluster:
                    raise ValidationError(
                        f"server group '{sg['name']}' is in cluster '{sg['cluster']}', not '{cluster}'"
                    )
                if sg["destroyed"]:
                    raise ConflictError(f"server group '{sg['name']}' is destroyed")
                return sg
            groups = sorted(
                self.store.list_server_groups(app, cluster=cluster),
                key=lambda g: g["version"],
            )
            if not groups:
                raise NotFoundError(f"no live server groups in cluster '{cluster}'")
            if selector == "newest":
                return groups[-1]
            if selector == "oldest":
                return groups[0]
            if selector == "previous":
                if len(groups) < 2:
                    raise OperationError(
                        f"cluster '{cluster}' has no previous server group"
                    )
                return groups[-2]
            if selector == "current":
                enabled = [g for g in groups if g["enabled"]]
                if not enabled:
                    raise OperationError(
                        f"cluster '{cluster}' has no enabled server group"
                    )
                return max(enabled, key=lambda g: g["version"])
            raise ValidationError(
                "'selector' must be one of newest, oldest, previous, current",
                details={"field": "selector"},
            )

    def rollback_cluster(
        self,
        app: str,
        cluster: str,
        target_server_group_id: str | None = None,
        *,
        actor: str = "api",
        operation_key: str | None = None,
        timeout: float | None = None,
    ) -> dict[str, Any]:
        cluster = validate_slug(cluster, "cluster")
        timeout_value = (
            self.default_health_timeout
            if timeout is None
            else self._timeout_value(timeout, "timeout")
        )
        with self.store.transaction():
            self._require_application(app)
            if operation_key:
                existing = self.store.get_idempotent(operation_key)
                if existing is not None:
                    return existing["result"]
            groups = sorted(
                self.store.list_server_groups(app, cluster=cluster),
                key=lambda g: g["version"],
            )
            if not groups:
                raise NotFoundError(f"no live server groups in cluster '{cluster}'")
            enabled = [g for g in groups if g["enabled"]]
            current = enabled[-1] if enabled else None
            if current is None:
                raise OperationError(
                    f"cluster '{cluster}' has no enabled server group to roll back from"
                )
            if target_server_group_id is not None:
                target = next(
                    (g for g in groups if g["id"] == target_server_group_id), None
                )
                if target is None:
                    existing_sg = self.store.get_server_group_record(
                        target_server_group_id
                    )
                    if existing_sg is None or existing_sg["application"] != app:
                        raise NotFoundError(
                            f"server group '{target_server_group_id}' not found in application '{app}'"
                        )
                    raise ConflictError(
                        f"server group '{target_server_group_id}' is not available for rollback"
                    )
            else:
                candidates = [g for g in groups if g["id"] != current["id"]]
                if not candidates:
                    raise OperationError(
                        f"cluster '{cluster}' has no previous server group for rollback"
                    )
                target = max(candidates, key=lambda g: g["version"])
            if target["id"] == current["id"]:
                raise ValidationError(
                    "rollback target is already the current server group"
                )
            target_was_enabled = bool(target["enabled"])
            self.store.add_audit(
                app,
                actor,
                "rollback.started",
                cluster,
                {
                    "targetServerGroupId": target["id"],
                    "targetName": target["name"],
                    "currentServerGroupId": current["id"],
                    "currentName": current["name"],
                },
            )
            if not target_was_enabled:
                self.store.set_server_group_enabled(
                    target["id"], True, self.store.now_iso()
                )
                self.store.add_audit(
                    app,
                    actor,
                    "rollback.target_enabled",
                    target["name"],
                    {"serverGroupId": target["id"], "cluster": cluster},
                )

        # Wait for health and verify traffic outside the write transaction.
        try:
            self.wait_for_server_group_health(app, target["id"], timeout_value)
            target_now = self.get_server_group(app, target["id"])
            if target_now["loadBalancer"]:
                route_check = self.get_lb_route(app, target_now["loadBalancer"])
                routed = any(
                    r["serverGroupId"] == target["id"] and r["trafficPercent"] > 0
                    for r in route_check["routes"]
                )
                if not routed:
                    raise OperationError(
                        f"rollback target '{target_now['name']}' is not receiving traffic"
                    )
                traffic_info = {
                    "loadBalancer": target_now["loadBalancer"],
                    "routes": route_check["routes"],
                }
            else:
                traffic_info = {
                    "loadBalancer": None,
                    "routes": [],
                    "note": "server group has no load balancer; health confirmed",
                }
        except Exception as exc:
            with self.store.transaction():
                if not target_was_enabled:
                    sg_after = self.store.get_server_group_record(target["id"])
                    if (
                        sg_after is not None
                        and not sg_after["destroyed"]
                        and sg_after["enabled"]
                    ):
                        self.store.set_server_group_enabled(
                            target["id"], False, self.store.now_iso()
                        )
                        self.store.add_audit(
                            app,
                            actor,
                            "rollback.target_reverted",
                            target["name"],
                            {"serverGroupId": target["id"], "cluster": cluster},
                        )
                self.store.add_audit(
                    app,
                    actor,
                    "rollback.failed",
                    cluster,
                    {
                        "targetServerGroupId": target["id"],
                        "error": str(exc),
                    },
                )
            raise

        with self.store.transaction():
            if operation_key:
                existing = self.store.get_idempotent(operation_key)
                if existing is not None:
                    return existing["result"]
            self.store.add_audit(
                app,
                actor,
                "rollback.target_routed",
                target["name"],
                {
                    "serverGroupId": target["id"],
                    "cluster": cluster,
                    **traffic_info,
                },
            )
            live = sorted(
                self.store.list_server_groups(app, cluster=cluster),
                key=lambda g: g["version"],
            )
            disabled_ids: list[str] = []
            for sg in live:
                if sg["id"] != target["id"] and sg["enabled"]:
                    self.store.set_server_group_enabled(
                        sg["id"], False, self.store.now_iso()
                    )
                    self.store.add_audit(
                        app,
                        actor,
                        "server_group.disabled",
                        sg["name"],
                        {
                            "serverGroupId": sg["id"],
                            "cluster": cluster,
                            "reason": "rollback",
                        },
                    )
                    disabled_ids.append(sg["id"])
            target_final = self.store.get_server_group_record(target["id"])
            route_after = None
            if target_final and target_final["loadBalancer"]:
                route_after = self._compute_lb_route(
                    app, target_final["loadBalancer"]
                )
            result = {
                "cluster": cluster,
                "targetServerGroup": target_final,
                "disabledServerGroupIds": disabled_ids,
                "traffic": route_after,
                "rollbackFromServerGroupId": current["id"],
                "targetWasEnabled": target_was_enabled,
            }
            self.store.add_audit(
                app,
                actor,
                "rollback.completed",
                cluster,
                {
                    "targetServerGroupId": target["id"],
                    "disabledServerGroupIds": disabled_ids,
                    "traffic": route_after["routes"] if route_after else [],
                },
            )
            if operation_key:
                self.store.put_idempotent(operation_key, app, "rollback", result)
            return result

    # ------------------------------------------------------------------------ audit

    def list_audit(
        self, app: str | None = None, limit: int = 200
    ) -> list[dict[str, Any]]:
        if app is not None:
            self._require_application(app)
        return self.store.list_audit(app, limit)
