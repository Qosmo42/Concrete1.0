"""JSON HTTP API for Mini Spinnaker.

The API layer is intentionally thin: it parses/validates request shapes and
delegates domain behavior to ``Cloud`` (and later the pipeline executor).
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Callable
from urllib.parse import parse_qs, unquote, urlsplit

from . import __version__
from .config import MAX_REQUEST_BYTES
from .errors import (
    BadRequestError,
    MiniSpinnakerError,
    PayloadTooLargeError,
    ValidationError,
)
from .executor import execution_view
from .validation import validate_capacity

logger = logging.getLogger(__name__)

_PATTERNS: list[tuple[str, str, str]] = [
    ("GET", r"/api/v1/health", "_health"),
    ("GET", r"/api/v1/applications", "_list_applications"),
    ("POST", r"/api/v1/applications", "_create_application"),
    ("GET", r"/api/v1/applications/(?P<app>[^/]+)", "_get_application"),
    ("DELETE", r"/api/v1/applications/(?P<app>[^/]+)", "_delete_application"),
    ("GET", r"/api/v1/applications/(?P<app>[^/]+)/clusters", "_list_clusters"),
    (
        "GET",
        r"/api/v1/applications/(?P<app>[^/]+)/server-groups",
        "_list_server_groups",
    ),
    (
        "GET",
        r"/api/v1/applications/(?P<app>[^/]+)/server-groups/(?P<sg_id>[^/]+)",
        "_get_server_group",
    ),
    (
        "POST",
        r"/api/v1/applications/(?P<app>[^/]+)/server-groups/(?P<sg_id>[^/]+)/resize",
        "_resize_server_group",
    ),
    (
        "POST",
        r"/api/v1/applications/(?P<app>[^/]+)/server-groups/(?P<sg_id>[^/]+)/enable",
        "_enable_server_group",
    ),
    (
        "POST",
        r"/api/v1/applications/(?P<app>[^/]+)/server-groups/(?P<sg_id>[^/]+)/disable",
        "_disable_server_group",
    ),
    (
        "POST",
        r"/api/v1/applications/(?P<app>[^/]+)/server-groups/(?P<sg_id>[^/]+)/destroy",
        "_destroy_server_group",
    ),
    (
        "PUT",
        r"/api/v1/applications/(?P<app>[^/]+)/server-groups/(?P<sg_id>[^/]+)/health",
        "_set_server_group_health",
    ),
    (
        "POST",
        r"/api/v1/applications/(?P<app>[^/]+)/clusters/(?P<cluster>[^/]+)/rollback",
        "_rollback_cluster",
    ),
    (
        "GET",
        r"/api/v1/applications/(?P<app>[^/]+)/load-balancers",
        "_list_load_balancers",
    ),
    (
        "POST",
        r"/api/v1/applications/(?P<app>[^/]+)/load-balancers",
        "_create_load_balancer",
    ),
    (
        "GET",
        r"/api/v1/applications/(?P<app>[^/]+)/load-balancers/(?P<name>[^/]+)/route",
        "_get_lb_route",
    ),
    (
        "GET",
        r"/api/v1/applications/(?P<app>[^/]+)/load-balancers/(?P<name>[^/]+)",
        "_get_load_balancer",
    ),
    (
        "DELETE",
        r"/api/v1/applications/(?P<app>[^/]+)/load-balancers/(?P<name>[^/]+)",
        "_delete_load_balancer",
    ),
    ("GET", r"/api/v1/applications/(?P<app>[^/]+)/firewalls", "_list_firewalls"),
    ("POST", r"/api/v1/applications/(?P<app>[^/]+)/firewalls", "_create_firewall"),
    (
        "GET",
        r"/api/v1/applications/(?P<app>[^/]+)/firewalls/(?P<name>[^/]+)",
        "_get_firewall",
    ),
    (
        "DELETE",
        r"/api/v1/applications/(?P<app>[^/]+)/firewalls/(?P<name>[^/]+)",
        "_delete_firewall",
    ),
    ("GET", r"/api/v1/applications/(?P<app>[^/]+)/pipelines", "_list_pipelines"),
    ("POST", r"/api/v1/applications/(?P<app>[^/]+)/pipelines", "_create_pipeline"),
    (
        "POST",
        r"/api/v1/applications/(?P<app>[^/]+)/pipelines/validate",
        "_validate_pipeline",
    ),
    (
        "GET",
        r"/api/v1/applications/(?P<app>[^/]+)/pipelines/(?P<pipeline_id>[^/]+)",
        "_get_pipeline",
    ),
    (
        "PUT",
        r"/api/v1/applications/(?P<app>[^/]+)/pipelines/(?P<pipeline_id>[^/]+)",
        "_update_pipeline",
    ),
    (
        "DELETE",
        r"/api/v1/applications/(?P<app>[^/]+)/pipelines/(?P<pipeline_id>[^/]+)",
        "_delete_pipeline",
    ),
    (
        "POST",
        r"/api/v1/applications/(?P<app>[^/]+)/pipelines/(?P<pipeline_id>[^/]+)/enable",
        "_enable_pipeline",
    ),
    (
        "POST",
        r"/api/v1/applications/(?P<app>[^/]+)/pipelines/(?P<pipeline_id>[^/]+)/disable",
        "_disable_pipeline",
    ),
    (
        "POST",
        r"/api/v1/applications/(?P<app>[^/]+)/pipelines/(?P<pipeline_id>[^/]+)/runs",
        "_run_pipeline",
    ),
    (
        "GET",
        r"/api/v1/applications/(?P<app>[^/]+)/executions",
        "_list_application_executions",
    ),
    ("GET", r"/api/v1/executions", "_list_all_executions"),
    ("GET", r"/api/v1/executions/(?P<exec_id>[^/]+)", "_get_execution"),
    ("POST", r"/api/v1/executions/(?P<exec_id>[^/]+)/cancel", "_cancel_execution"),
    (
        "POST",
        r"/api/v1/executions/(?P<exec_id>[^/]+)/stages/(?P<stage_id>[^/]+)/continue",
        "_continue_stage",
    ),
    (
        "POST",
        r"/api/v1/executions/(?P<exec_id>[^/]+)/stages/(?P<stage_id>[^/]+)/stop",
        "_stop_stage",
    ),
    ("POST", r"/api/v1/webhooks/(?P<token>[^/]+)", "_webhook_trigger"),
    ("GET", r"/api/v1/applications/(?P<app>[^/]+)/audit", "_list_application_audit"),
    ("GET", r"/api/v1/audit", "_list_audit"),
]


def _parse_limit(query: dict[str, list[str]]) -> int:
    raw = query.get("limit", ["200"])[0]
    try:
        value = int(raw)
    except (TypeError, ValueError) as exc:
        raise ValidationError("'limit' must be an integer", details={"field": "limit"}) from exc
    if value < 1 or value > 1000:
        raise ValidationError("'limit' must be between 1 and 1000", details={"field": "limit"})
    return value


class API:
    """Routes API requests and returns ``(status, json_payload)`` pairs."""

    def __init__(self, store, cloud, executor=None) -> None:
        self.store = store
        self.cloud = cloud
        self.executor = executor
        self._routes: list[tuple[str, re.Pattern[str], Callable]] = [
            (method, re.compile(pattern), getattr(self, handler))
            for method, pattern, handler in _PATTERNS
        ]

    # ------------------------------------------------------------------ dispatch

    def _json_body(self, body: bytes) -> dict[str, Any]:
        if len(body) > MAX_REQUEST_BYTES:
            raise PayloadTooLargeError(
                f"request body exceeds {MAX_REQUEST_BYTES} bytes"
            )
        if not body or not body.strip():
            return {}
        try:
            value = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise BadRequestError(f"request body must be valid JSON: {exc}") from exc
        if not isinstance(value, dict):
            raise ValidationError("request body must be a JSON object")
        return value

    def handle(
        self, method: str, raw_path: str, body: bytes = b""
    ) -> tuple[int, dict[str, Any]]:
        parsed = urlsplit(raw_path)
        path = parsed.path
        query = parse_qs(parsed.query, keep_blank_values=True)
        allowed: set[str] = set()
        for route_method, regex, handler in self._routes:
            match = regex.fullmatch(path)
            if match is None:
                continue
            if route_method != method:
                allowed.add(route_method)
                continue
            params = {key: unquote(value) for key, value in match.groupdict().items()}
            try:
                data = self._json_body(body) if method in ("POST", "PUT", "PATCH") else {}
                result = handler(params, query, data)
                if (
                    isinstance(result, tuple)
                    and len(result) == 2
                    and isinstance(result[0], int)
                ):
                    return result
                return 200, result
            except MiniSpinnakerError as exc:
                return exc.status, exc.to_dict()
            except Exception:
                logger.exception("unhandled API error for %s %s", method, path)
                return 500, {
                    "error": {
                        "code": "INTERNAL_ERROR",
                        "message": "internal server error",
                        "details": None,
                    }
                }
        if allowed:
            return 405, {
                "error": {
                    "code": "METHOD_NOT_ALLOWED",
                    "message": f"method {method} is not allowed for {path}",
                    "details": {"allowed": sorted(allowed)},
                }
            }
        return 404, {
            "error": {
                "code": "NOT_FOUND",
                "message": f"no API route for {path}",
                "details": None,
            }
        }

    # ------------------------------------------------------------------- handlers

    def _health(self, params, query, body):
        return 200, {"status": "ok", "service": "mini-spinnaker", "version": __version__}

    def _list_applications(self, params, query, body):
        return 200, {"applications": self.cloud.list_applications()}

    def _create_application(self, params, query, body):
        return 201, self.cloud.create_application(body)

    def _get_application(self, params, query, body):
        return 200, self.cloud.get_application(params["app"])

    def _delete_application(self, params, query, body):
        return 200, self.cloud.delete_application(params["app"])

    def _list_clusters(self, params, query, body):
        return 200, {"clusters": self.cloud.list_clusters(params["app"])}

    def _list_server_groups(self, params, query, body):
        cluster = query.get("cluster", [None])[0]
        return 200, {
            "serverGroups": self.cloud.list_server_groups(
                params["app"], cluster=cluster
            )
        }

    def _get_server_group(self, params, query, body):
        return 200, self.cloud.get_server_group(params["app"], params["sg_id"])

    def _resize_server_group(self, params, query, body):
        allowed = {"capacity", "desired", "min", "max"}
        unknown = set(body) - allowed
        if unknown:
            raise ValidationError(
                f"unknown resize field(s): {', '.join(sorted(unknown))}"
            )
        if "capacity" in body:
            if set(body) != {"capacity"}:
                raise ValidationError(
                    "'capacity' cannot be combined with desired/min/max"
                )
            capacity = validate_capacity(body["capacity"])
            desired = capacity["desired"]
            min_capacity = capacity["min"]
            max_capacity = capacity["max"]
        else:
            if "desired" not in body:
                raise ValidationError("'desired' or 'capacity' is required")
            desired = body["desired"]
            min_capacity = body.get("min")
            max_capacity = body.get("max")
        return 200, self.cloud.resize_server_group(
            params["app"],
            params["sg_id"],
            desired,
            min_capacity=min_capacity,
            max_capacity=max_capacity,
        )

    def _enable_server_group(self, params, query, body):
        return 200, self.cloud.enable_server_group(params["app"], params["sg_id"])

    def _disable_server_group(self, params, query, body):
        return 200, self.cloud.disable_server_group(params["app"], params["sg_id"])

    def _destroy_server_group(self, params, query, body):
        return 200, self.cloud.destroy_server_group(params["app"], params["sg_id"])

    def _set_server_group_health(self, params, query, body):
        unknown = set(body) - {"healthy"}
        if unknown:
            raise ValidationError(
                f"unknown health field(s): {', '.join(sorted(unknown))}"
            )
        if "healthy" not in body:
            raise ValidationError("'healthy' is required (true, false, or null)")
        return 200, self.cloud.set_server_group_health(
            params["app"], params["sg_id"], body["healthy"]
        )

    def _rollback_cluster(self, params, query, body):
        unknown = set(body) - {"targetServerGroupId"}
        if unknown:
            raise ValidationError(
                f"unknown rollback field(s): {', '.join(sorted(unknown))}"
            )
        target = body.get("targetServerGroupId")
        if target is not None and (not isinstance(target, str) or not target.strip()):
            raise ValidationError("'targetServerGroupId' must be a non-empty string")
        return 200, self.cloud.rollback_cluster(
            params["app"], params["cluster"], target_server_group_id=target
        )

    def _list_load_balancers(self, params, query, body):
        return 200, {"loadBalancers": self.cloud.list_load_balancers(params["app"])}

    def _create_load_balancer(self, params, query, body):
        return 201, self.cloud.create_load_balancer(params["app"], body)

    def _get_load_balancer(self, params, query, body):
        return 200, self.cloud.get_load_balancer(params["app"], params["name"])

    def _delete_load_balancer(self, params, query, body):
        return 200, self.cloud.delete_load_balancer(params["app"], params["name"])

    def _get_lb_route(self, params, query, body):
        return 200, self.cloud.get_lb_route(params["app"], params["name"])

    def _list_firewalls(self, params, query, body):
        return 200, {"firewalls": self.cloud.list_firewalls(params["app"])}

    def _create_firewall(self, params, query, body):
        return 201, self.cloud.create_firewall(params["app"], body)

    def _get_firewall(self, params, query, body):
        return 200, self.cloud.get_firewall(params["app"], params["name"])

    def _delete_firewall(self, params, query, body):
        return 200, self.cloud.delete_firewall(params["app"], params["name"])

    def _require_executor(self):
        if self.executor is None:
            raise MiniSpinnakerError(
                "pipeline executor is not available", code="UNAVAILABLE", status=503
            )
        return self.executor

    def _list_pipelines(self, params, query, body):
        executor = self._require_executor()
        return 200, {"pipelines": executor.list_pipelines(params["app"])}

    def _create_pipeline(self, params, query, body):
        executor = self._require_executor()
        return 201, executor.create_pipeline(params["app"], body)

    def _validate_pipeline(self, params, query, body):
        executor = self._require_executor()
        pipeline_id = query.get("pipelineId", [None])[0]
        return 200, executor.validate_pipeline(
            params["app"], body, pipeline_id=pipeline_id
        )

    def _get_pipeline(self, params, query, body):
        executor = self._require_executor()
        return 200, executor.get_pipeline(params["app"], params["pipeline_id"])

    def _update_pipeline(self, params, query, body):
        executor = self._require_executor()
        return 200, executor.update_pipeline(
            params["app"], params["pipeline_id"], body
        )

    def _delete_pipeline(self, params, query, body):
        executor = self._require_executor()
        return 200, executor.delete_pipeline(params["app"], params["pipeline_id"])

    def _enable_pipeline(self, params, query, body):
        executor = self._require_executor()
        return 200, executor.set_pipeline_enabled(
            params["app"], params["pipeline_id"], True
        )

    def _disable_pipeline(self, params, query, body):
        executor = self._require_executor()
        return 200, executor.set_pipeline_enabled(
            params["app"], params["pipeline_id"], False
        )

    def _run_pipeline(self, params, query, body):
        executor = self._require_executor()
        unknown = set(body) - {"parameters"}
        if unknown:
            raise ValidationError(
                f"unknown run field(s): {', '.join(sorted(unknown))}"
            )
        provided = body.get("parameters", {})
        if provided is None:
            provided = {}
        if not isinstance(provided, dict):
            raise ValidationError("'parameters' must be a JSON object")
        record = executor.trigger_pipeline(
            params["pipeline_id"],
            provided,
            app=params["app"],
            trigger_info={"type": "manual"},
            actor="api",
        )
        return 202, execution_view(record)

    def _execution_query(self, query):
        status = query.get("status", [None])[0]
        pipeline_id = query.get("pipelineId", [None])[0]
        return pipeline_id, status, _parse_limit(query)

    def _list_application_executions(self, params, query, body):
        executor = self._require_executor()
        pipeline_id, status, limit = self._execution_query(query)
        records = executor.list_executions(
            application=params["app"],
            pipeline_id=pipeline_id,
            status=status,
            limit=limit,
        )
        return 200, {"executions": [execution_view(r) for r in records]}

    def _list_all_executions(self, params, query, body):
        executor = self._require_executor()
        pipeline_id, status, limit = self._execution_query(query)
        application = query.get("application", [None])[0]
        records = executor.list_executions(
            application=application,
            pipeline_id=pipeline_id,
            status=status,
            limit=limit,
        )
        return 200, {"executions": [execution_view(r) for r in records]}

    def _get_execution(self, params, query, body):
        executor = self._require_executor()
        return 200, execution_view(executor.get_execution(params["exec_id"]))

    def _cancel_execution(self, params, query, body):
        executor = self._require_executor()
        return 200, execution_view(executor.cancel_execution(params["exec_id"]))

    def _stage_judgment_inputs(self, body):
        unknown = set(body) - {"inputs"}
        if unknown:
            raise ValidationError(
                f"unknown judgment field(s): {', '.join(sorted(unknown))}"
            )
        return body.get("inputs", {})

    def _continue_stage(self, params, query, body):
        executor = self._require_executor()
        record = executor.continue_manual_judgment(
            params["exec_id"],
            params["stage_id"],
            self._stage_judgment_inputs(body),
        )
        return 200, execution_view(record)

    def _stop_stage(self, params, query, body):
        executor = self._require_executor()
        record = executor.stop_manual_judgment(
            params["exec_id"],
            params["stage_id"],
            self._stage_judgment_inputs(body),
        )
        return 200, execution_view(record)

    def _webhook_trigger(self, params, query, body):
        executor = self._require_executor()
        record = executor.trigger_webhook(params["token"], body)
        return 202, execution_view(record)

    def _list_application_audit(self, params, query, body):
        return 200, {
            "events": self.cloud.list_audit(
                params["app"], limit=_parse_limit(query)
            )
        }

    def _list_audit(self, params, query, body):
        return 200, {"events": self.cloud.list_audit(None, limit=_parse_limit(query))}
