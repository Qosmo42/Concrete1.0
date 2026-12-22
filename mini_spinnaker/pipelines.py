"""Pipeline schema validation, normalization, parameter resolution, and DAG helpers."""

from __future__ import annotations

import math
import re
import secrets
from typing import Any
from urllib.parse import urlsplit

from .cron import parse_cron
from .errors import ValidationError
from .expr import validate_condition, validate_template
from .validation import (
    validate_bool,
    validate_capacity,
    validate_slug,
    validate_text,
)

PARAMETER_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
STAGE_ID_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
HEADER_NAME_RE = re.compile(r"^[A-Za-z0-9-]{1,64}$")
TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{16,128}$")

PARAMETER_TYPES = ("string", "number", "boolean", "json")
STAGE_TYPES = (
    "deploy",
    "manualJudgment",
    "wait",
    "webhook",
    "resizeServerGroup",
    "disableServerGroup",
    "enableServerGroup",
    "destroyServerGroup",
    "rollback",
)
STRATEGIES = ("highlander", "redblack", "none")
SELECTORS = ("newest", "oldest", "previous", "current")
WEBHOOK_METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE")
PIPELINE_KEYS = {
    "name",
    "description",
    "enabled",
    "allowConcurrentExecutions",
    "parameters",
    "triggers",
    "stages",
}
STAGE_KEYS = {"id", "type", "name", "dependsOn", "when", "config"}
TERMINAL_STAGE_STATUSES = frozenset({"SUCCEEDED", "SKIPPED", "FAILED", "TERMINATED"})


def _reject_unknown(mapping: dict[str, Any], allowed: set[str], what: str) -> None:
    unknown = set(mapping) - allowed
    if unknown:
        raise ValidationError(f"unknown {what} field(s): {', '.join(sorted(unknown))}")


def _has_template(text: str) -> bool:
    return "${" in text


def _templated_text(
    value: Any, field: str, *, max_len: int = 512, allow_empty: bool = False
) -> str:
    text = validate_text(value, field, max_len=max_len, allow_empty=allow_empty)
    validate_template(text)
    return text


def _templated_identifier(value: Any, field: str) -> str:
    text = _templated_text(value, field, max_len=63)
    if not _has_template(text):
        validate_slug(text, field)
    return text


def _number_in_range(value: Any, field: str, lo: float, hi: float) -> int | float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValidationError(f"'{field}' must be a number", details={"field": field})
    if not math.isfinite(float(value)) or value < lo or value > hi:
        raise ValidationError(
            f"'{field}' must be between {lo:g} and {hi:g}",
            details={"field": field},
        )
    return value


# --------------------------------------------------------------------- parameters


def coerce_parameter_value(name: str, param_type: str, value: Any) -> Any:
    if param_type == "string":
        if not isinstance(value, str):
            raise ValidationError(
                f"parameter '{name}' must be a string", details={"parameter": name}
            )
        if len(value) > 4096:
            raise ValidationError(f"parameter '{name}' is too long", details={"parameter": name})
        return value
    if param_type == "number":
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValidationError(
                f"parameter '{name}' must be a number", details={"parameter": name}
            )
        if not math.isfinite(float(value)):
            raise ValidationError(
                f"parameter '{name}' must be finite", details={"parameter": name}
            )
        return value
    if param_type == "boolean":
        if not isinstance(value, bool):
            raise ValidationError(
                f"parameter '{name}' must be a boolean", details={"parameter": name}
            )
        return value
    if param_type == "json":
        return value
    raise ValidationError(f"unsupported parameter type '{param_type}'")


def _normalize_parameters(raw: Any) -> list[dict[str, Any]]:
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise ValidationError("'parameters' must be a list")
    if len(raw) > 50:
        raise ValidationError("'parameters' may contain at most 50 entries")
    seen: set[str] = set()
    out: list[dict[str, Any]] = []
    for idx, item in enumerate(raw):
        if not isinstance(item, dict):
            raise ValidationError(f"parameters[{idx}] must be an object")
        _reject_unknown(item, {"name", "type", "required", "default"}, f"parameters[{idx}]")
        name = item.get("name")
        if not isinstance(name, str) or not PARAMETER_NAME_RE.fullmatch(name):
            raise ValidationError(
                f"parameters[{idx}].name must match [A-Za-z_][A-Za-z0-9_]* (max 64 chars)"
            )
        if name in seen:
            raise ValidationError(f"duplicate parameter name '{name}'")
        seen.add(name)
        param_type = item.get("type", "string")
        if param_type not in PARAMETER_TYPES:
            raise ValidationError(
                f"parameter '{name}' type must be one of {', '.join(PARAMETER_TYPES)}"
            )
        required = validate_bool(item.get("required", False), f"parameter '{name}' required")
        default: Any = None
        if "default" in item and item["default"] is not None:
            default = coerce_parameter_value(name, param_type, item["default"])
        out.append(
            {"name": name, "type": param_type, "required": required, "default": default}
        )
    return out


def resolve_parameters(
    parameters: list[dict[str, Any]], provided: Any = None
) -> dict[str, Any]:
    if provided is None:
        provided = {}
    if not isinstance(provided, dict):
        raise ValidationError("parameters must be provided as a JSON object")
    defined = {p["name"]: p for p in parameters}
    unknown = set(provided) - set(defined)
    if unknown:
        raise ValidationError(
            f"unknown parameter(s): {', '.join(sorted(unknown))}"
        )
    resolved: dict[str, Any] = {}
    for p in parameters:
        name = p["name"]
        if name in provided and provided[name] is not None:
            resolved[name] = coerce_parameter_value(name, p["type"], provided[name])
        elif p["default"] is not None:
            resolved[name] = p["default"]
        elif p["required"]:
            raise ValidationError(
                f"parameter '{name}' is required", details={"parameter": name}
            )
        else:
            resolved[name] = None
    return resolved


# ----------------------------------------------------------------------- triggers


def _normalize_triggers(raw: Any, generate_tokens: bool) -> list[dict[str, Any]]:
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise ValidationError("'triggers' must be a list")
    if len(raw) > 20:
        raise ValidationError("'triggers' may contain at most 20 entries")
    out: list[dict[str, Any]] = []
    for idx, item in enumerate(raw):
        if not isinstance(item, dict):
            raise ValidationError(f"triggers[{idx}] must be an object")
        trigger_type = item.get("type")
        if trigger_type == "webhook":
            _reject_unknown(item, {"type", "enabled", "token"}, f"triggers[{idx}]")
            enabled = validate_bool(item.get("enabled", True), f"triggers[{idx}].enabled")
            token = item.get("token")
            if token is None or token == "":
                if not generate_tokens:
                    raise ValidationError(f"triggers[{idx}].token is required")
                token = secrets.token_urlsafe(24)
            if not isinstance(token, str) or not TOKEN_RE.fullmatch(token):
                raise ValidationError(
                    f"triggers[{idx}].token must be 16-128 URL-safe characters"
                )
            out.append({"type": "webhook", "enabled": enabled, "token": token})
        elif trigger_type == "cron":
            _reject_unknown(item, {"type", "enabled", "schedule"}, f"triggers[{idx}]")
            enabled = validate_bool(item.get("enabled", True), f"triggers[{idx}].enabled")
            schedule_raw = item.get("schedule")
            if not isinstance(schedule_raw, str) or not schedule_raw.strip():
                raise ValidationError(
                    f"triggers[{idx}].schedule is required",
                    details={"field": f"triggers[{idx}].schedule"},
                )
            try:
                schedule = parse_cron(schedule_raw)
            except ValidationError as exc:
                raise ValidationError(
                    f"triggers[{idx}].schedule is invalid: {exc.message}",
                    details={"field": f"triggers[{idx}].schedule"},
                ) from exc
            out.append({"type": "cron", "enabled": enabled, "schedule": schedule.expression})
        else:
            raise ValidationError(
                f"triggers[{idx}].type must be 'webhook' or 'cron'"
            )
    return out


def webhook_triggers(definition: dict[str, Any]) -> list[tuple[int, dict[str, Any]]]:
    return [
        (idx, trigger)
        for idx, trigger in enumerate(definition.get("triggers", []))
        if trigger.get("type") == "webhook"
    ]


# ------------------------------------------------------------------------- stages


def _normalize_deploy(config: dict[str, Any]) -> dict[str, Any]:
    _reject_unknown(
        config,
        {
            "cluster",
            "image",
            "capacity",
            "loadBalancer",
            "firewall",
            "strategy",
            "healthTimeoutSeconds",
            "zone",
        },
        "deploy config",
    )
    for key in ("cluster", "image", "capacity"):
        if key not in config:
            raise ValidationError(f"deploy config requires '{key}'")
    cluster = _templated_identifier(config["cluster"], "cluster")
    image = _templated_text(config["image"], "image", max_len=512)
    capacity = validate_capacity(config["capacity"])
    lb = config.get("loadBalancer")
    if lb is not None:
        lb = _templated_identifier(lb, "loadBalancer")
    fw = config.get("firewall")
    if fw is not None:
        fw = _templated_identifier(fw, "firewall")
    strategy = config.get("strategy", "none")
    if strategy not in STRATEGIES:
        raise ValidationError(
            f"deploy strategy must be one of {', '.join(STRATEGIES)}",
            details={"field": "strategy"},
        )
    timeout = _number_in_range(
        config.get("healthTimeoutSeconds", 10), "healthTimeoutSeconds", 0, 3600
    )
    zone = _templated_text(config.get("zone", "local-1"), "zone", max_len=64)
    return {
        "cluster": cluster,
        "image": image,
        "capacity": capacity,
        "loadBalancer": lb,
        "firewall": fw,
        "strategy": strategy,
        "healthTimeoutSeconds": timeout,
        "zone": zone,
    }


def _normalize_manual_judgment(config: dict[str, Any]) -> dict[str, Any]:
    _reject_unknown(config, {"instructions", "inputOptions"}, "manualJudgment config")
    instructions = validate_text(
        config.get("instructions", ""), "instructions", max_len=1024, allow_empty=True
    )
    raw_options = config.get("inputOptions", [])
    if not isinstance(raw_options, list):
        raise ValidationError("manualJudgment inputOptions must be a list")
    if len(raw_options) > 20:
        raise ValidationError("manualJudgment inputOptions may have at most 20 entries")
    options: list[str] = []
    for idx, option in enumerate(raw_options):
        text = validate_text(option, f"inputOptions[{idx}]", max_len=100)
        if text in options:
            raise ValidationError(f"duplicate manualJudgment input option '{text}'")
        options.append(text)
    return {"instructions": instructions, "inputOptions": options}


def _normalize_wait(config: dict[str, Any]) -> dict[str, Any]:
    _reject_unknown(config, {"seconds"}, "wait config")
    if "seconds" not in config:
        raise ValidationError("wait config requires 'seconds'")
    seconds = _number_in_range(config["seconds"], "seconds", 0, 3600)
    return {"seconds": seconds}


def _normalize_webhook_stage(config: dict[str, Any]) -> dict[str, Any]:
    _reject_unknown(
        config,
        {
            "url",
            "method",
            "headers",
            "body",
            "retries",
            "retryDelaySeconds",
            "timeoutSeconds",
        },
        "webhook config",
    )
    if "url" not in config:
        raise ValidationError("webhook config requires 'url'")
    url = _templated_text(config["url"], "url", max_len=2048)
    if not _has_template(url):
        parsed = urlsplit(url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValidationError("webhook url must be an http(s) URL")
    method = config.get("method", "POST")
    if not isinstance(method, str) or method.upper() not in WEBHOOK_METHODS:
        raise ValidationError(
            f"webhook method must be one of {', '.join(WEBHOOK_METHODS)}"
        )
    method = method.upper()
    raw_headers = config.get("headers", {})
    if not isinstance(raw_headers, dict):
        raise ValidationError("webhook headers must be an object")
    if len(raw_headers) > 50:
        raise ValidationError("webhook headers may contain at most 50 entries")
    headers: dict[str, str] = {}
    for key, value in raw_headers.items():
        if not isinstance(key, str) or not HEADER_NAME_RE.fullmatch(key):
            raise ValidationError(f"invalid webhook header name '{key}'")
        if not isinstance(value, str):
            raise ValidationError(f"webhook header '{key}' must be a string")
        validate_template(value)
        if len(value) > 2048:
            raise ValidationError(f"webhook header '{key}' is too long")
        headers[key] = value
    body = config.get("body")
    validate_template(body)
    retries = config.get("retries", 0)
    if isinstance(retries, bool) or not isinstance(retries, int) or not (0 <= retries <= 5):
        raise ValidationError("webhook retries must be an integer between 0 and 5")
    delay = _number_in_range(config.get("retryDelaySeconds", 0), "retryDelaySeconds", 0, 60)
    timeout = _number_in_range(config.get("timeoutSeconds", 10), "timeoutSeconds", 0, 120)
    return {
        "url": url,
        "method": method,
        "headers": headers,
        "body": body,
        "retries": retries,
        "retryDelaySeconds": delay,
        "timeoutSeconds": timeout,
    }


def _normalize_server_group_selector_config(
    config: dict[str, Any], stage_type: str, *, allow_capacity: bool = False
) -> dict[str, Any]:
    allowed = {"cluster", "selector", "serverGroupId"}
    if allow_capacity:
        allowed.add("capacity")
    _reject_unknown(config, allowed, f"{stage_type} config")
    if "cluster" not in config:
        raise ValidationError(f"{stage_type} config requires 'cluster'")
    cluster = _templated_identifier(config["cluster"], "cluster")
    selector = config.get("selector", "newest")
    if selector not in SELECTORS:
        raise ValidationError(
            f"selector must be one of {', '.join(SELECTORS)}",
            details={"field": "selector"},
        )
    server_group_id = config.get("serverGroupId")
    if server_group_id is not None:
        server_group_id = _templated_text(server_group_id, "serverGroupId", max_len=128)
    out: dict[str, Any] = {
        "cluster": cluster,
        "selector": selector,
        "serverGroupId": server_group_id,
    }
    if allow_capacity:
        if "capacity" not in config:
            raise ValidationError(f"{stage_type} config requires 'capacity'")
        out["capacity"] = validate_capacity(config["capacity"])
    return out


def _normalize_rollback(config: dict[str, Any]) -> dict[str, Any]:
    _reject_unknown(config, {"cluster", "targetServerGroupId", "timeoutSeconds"}, "rollback config")
    if "cluster" not in config:
        raise ValidationError("rollback config requires 'cluster'")
    cluster = _templated_identifier(config["cluster"], "cluster")
    target = config.get("targetServerGroupId")
    if target is not None:
        target = _templated_text(target, "targetServerGroupId", max_len=128)
    timeout = config.get("timeoutSeconds")
    if timeout is not None:
        timeout = _number_in_range(timeout, "timeoutSeconds", 0, 3600)
    return {"cluster": cluster, "targetServerGroupId": target, "timeoutSeconds": timeout}


def _normalize_stage_config(stage_type: str, config: Any) -> dict[str, Any]:
    if not isinstance(config, dict):
        raise ValidationError("stage 'config' must be an object")
    if stage_type == "deploy":
        return _normalize_deploy(config)
    if stage_type == "manualJudgment":
        return _normalize_manual_judgment(config)
    if stage_type == "wait":
        return _normalize_wait(config)
    if stage_type == "webhook":
        return _normalize_webhook_stage(config)
    if stage_type == "resizeServerGroup":
        return _normalize_server_group_selector_config(
            config, stage_type, allow_capacity=True
        )
    if stage_type in ("disableServerGroup", "enableServerGroup", "destroyServerGroup"):
        return _normalize_server_group_selector_config(config, stage_type)
    if stage_type == "rollback":
        return _normalize_rollback(config)
    raise ValidationError(f"unsupported stage type '{stage_type}'")


def _normalize_stage(raw: Any, idx: int) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValidationError(f"stages[{idx}] must be an object")
    _reject_unknown(raw, STAGE_KEYS, f"stages[{idx}]")
    stage_id = raw.get("id")
    if not isinstance(stage_id, str) or not STAGE_ID_RE.fullmatch(stage_id):
        raise ValidationError(
            f"stages[{idx}].id must match [A-Za-z_][A-Za-z0-9_]* (max 64 chars)"
        )
    stage_type = raw.get("type")
    if stage_type not in STAGE_TYPES:
        raise ValidationError(
            f"stages[{idx}].type must be one of {', '.join(STAGE_TYPES)}"
        )
    name = validate_text(raw.get("name", stage_id), "name", max_len=128)
    depends_raw = raw.get("dependsOn", [])
    if not isinstance(depends_raw, list):
        raise ValidationError(f"stages[{idx}].dependsOn must be a list")
    depends_on: list[str] = []
    for dep in depends_raw:
        if not isinstance(dep, str) or not STAGE_ID_RE.fullmatch(dep):
            raise ValidationError(f"stages[{idx}].dependsOn contains an invalid stage id")
        if dep == stage_id:
            raise ValidationError(f"stage '{stage_id}' cannot depend on itself")
        if dep in depends_on:
            raise ValidationError(f"stage '{stage_id}' has duplicate dependency '{dep}'")
        depends_on.append(dep)
    when = raw.get("when")
    if when is not None:
        if not isinstance(when, str) or not when.strip():
            raise ValidationError(f"stages[{idx}].when must be a non-empty string")
        validate_condition(when)
        when = when.strip()
    config = _normalize_stage_config(stage_type, raw.get("config", {}))
    return {
        "id": stage_id,
        "type": stage_type,
        "name": name,
        "dependsOn": depends_on,
        "when": when,
        "config": config,
    }


def _normalize_stages(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list) or not raw:
        raise ValidationError("'stages' must be a non-empty list")
    if len(raw) > 100:
        raise ValidationError("'stages' may contain at most 100 entries")
    stages: list[dict[str, Any]] = []
    seen: set[str] = set()
    for idx, item in enumerate(raw):
        stage = _normalize_stage(item, idx)
        if stage["id"] in seen:
            raise ValidationError(f"duplicate stage id '{stage['id']}'")
        seen.add(stage["id"])
        stages.append(stage)
    for stage in stages:
        for dep in stage["dependsOn"]:
            if dep not in seen:
                raise ValidationError(
                    f"stage '{stage['id']}' depends on unknown stage '{dep}'"
                )
    topological_order(stages)  # raises on cycles
    return stages


def topological_order(stages: list[dict[str, Any]]) -> list[str]:
    by_id = {stage["id"]: stage for stage in stages}
    indegree = {stage["id"]: len(stage["dependsOn"]) for stage in stages}
    dependents: dict[str, list[str]] = {stage["id"]: [] for stage in stages}
    for stage in stages:
        for dep in stage["dependsOn"]:
            if dep in dependents:
                dependents[dep].append(stage["id"])
    order_input = [stage["id"] for stage in stages]
    ready = [sid for sid in order_input if indegree[sid] == 0]
    order: list[str] = []
    while ready:
        sid = ready.pop(0)
        order.append(sid)
        for child in dependents[sid]:
            indegree[child] -= 1
            if indegree[child] == 0:
                ready.append(child)
                ready.sort(key=order_input.index)
    if len(order) != len(by_id):
        cycle = sorted(sid for sid, deg in indegree.items() if deg > 0)
        raise ValidationError(
            f"pipeline stages contain a dependency cycle involving: {', '.join(cycle)}"
        )
    return order


# ----------------------------------------------------------------------- pipeline


def normalize_pipeline(
    data: Any,
    *,
    existing: dict[str, Any] | None = None,
    generate_tokens: bool = True,
) -> dict[str, Any]:
    """Validate a pipeline body and return ``{name, enabled, definition}``."""
    if not isinstance(data, dict):
        raise ValidationError("pipeline body must be a JSON object")
    _reject_unknown(data, PIPELINE_KEYS, "pipeline")
    base = existing or {}
    name_raw = data.get("name", base.get("name"))
    if name_raw is None:
        raise ValidationError("'name' is required", details={"field": "name"})
    name = validate_slug(name_raw, "name")
    enabled = validate_bool(
        data.get("enabled", base.get("enabled", True)), "enabled"
    )
    description = validate_text(
        data.get("description", base.get("description", "")),
        "description",
        max_len=1024,
        allow_empty=True,
    )
    allow_concurrent = validate_bool(
        data.get(
            "allowConcurrentExecutions", base.get("allowConcurrentExecutions", True)
        ),
        "allowConcurrentExecutions",
    )
    parameters = _normalize_parameters(
        data.get("parameters", base.get("parameters", []))
    )
    triggers = _normalize_triggers(
        data.get("triggers", base.get("triggers", [])), generate_tokens
    )
    stages_raw = data.get("stages", base.get("stages"))
    if stages_raw is None:
        raise ValidationError("'stages' is required", details={"field": "stages"})
    stages = _normalize_stages(stages_raw)
    definition = {
        "description": description,
        "allowConcurrentExecutions": allow_concurrent,
        "parameters": parameters,
        "triggers": triggers,
        "stages": stages,
    }
    return {"name": name, "enabled": enabled, "definition": definition}
