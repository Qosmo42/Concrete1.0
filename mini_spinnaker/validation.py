"""Pure input validation helpers for the Mini Spinnaker domain."""

from __future__ import annotations

import ipaddress
import re
from typing import Any

from .errors import ValidationError

SLUG_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
PROTOCOLS = ("HTTP", "HTTPS", "TCP")
FIREWALL_PROTOCOLS = ("tcp", "udp", "icmp", "any")


def validate_slug(value: Any, field: str = "name") -> str:
    if not isinstance(value, str) or not SLUG_RE.fullmatch(value):
        raise ValidationError(
            f"'{field}' must be a lowercase slug (a-z, 0-9, '-') of 1-63 characters",
            details={"field": field},
        )
    return value


def validate_text(
    value: Any,
    field: str,
    *,
    max_len: int = 512,
    allow_empty: bool = False,
) -> str:
    if not isinstance(value, str):
        raise ValidationError(f"'{field}' must be a string", details={"field": field})
    text = value.strip()
    if not allow_empty and not text:
        raise ValidationError(f"'{field}' must not be empty", details={"field": field})
    if len(text) > max_len:
        raise ValidationError(
            f"'{field}' must be at most {max_len} characters",
            details={"field": field},
        )
    return text


def validate_int(
    value: Any,
    field: str,
    *,
    minimum: int | None = None,
    maximum: int | None = None,
) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValidationError(f"'{field}' must be an integer", details={"field": field})
    if minimum is not None and value < minimum:
        raise ValidationError(
            f"'{field}' must be >= {minimum}", details={"field": field}
        )
    if maximum is not None and value > maximum:
        raise ValidationError(
            f"'{field}' must be <= {maximum}", details={"field": field}
        )
    return value


def validate_bool(value: Any, field: str) -> bool:
    if not isinstance(value, bool):
        raise ValidationError(f"'{field}' must be a boolean", details={"field": field})
    return value


def validate_capacity(capacity: Any) -> dict[str, int]:
    if not isinstance(capacity, dict):
        raise ValidationError(
            "'capacity' must be an object with min, max, and desired",
            details={"field": "capacity"},
        )
    allowed = {"min", "max", "desired"}
    unknown = set(capacity) - allowed
    if unknown:
        raise ValidationError(
            f"unknown capacity field(s): {', '.join(sorted(unknown))}",
            details={"field": "capacity"},
        )
    for key in ("min", "desired", "max"):
        if key not in capacity:
            raise ValidationError(
                f"capacity.{key} is required", details={"field": f"capacity.{key}"}
            )
    minimum = validate_int(capacity["min"], "capacity.min", minimum=0)
    maximum = validate_int(capacity["max"], "capacity.max", minimum=1)
    desired = validate_int(capacity["desired"], "capacity.desired", minimum=1)
    if minimum > maximum:
        raise ValidationError(
            "capacity.min must be <= capacity.max", details={"field": "capacity"}
        )
    if not (minimum <= desired <= maximum):
        raise ValidationError(
            "capacity.desired must be between capacity.min and capacity.max",
            details={"field": "capacity.desired"},
        )
    return {"min": minimum, "max": maximum, "desired": desired}


def validate_load_balancer_spec(data: Any) -> dict[str, Any]:
    if not isinstance(data, dict):
        raise ValidationError("load balancer body must be a JSON object")
    unknown = set(data) - {"name", "protocol", "port", "healthCheckPath"}
    if unknown:
        raise ValidationError(
            f"unknown load balancer field(s): {', '.join(sorted(unknown))}"
        )
    name = validate_slug(data.get("name"), "name")
    protocol = data.get("protocol", "HTTP")
    if protocol not in PROTOCOLS:
        raise ValidationError(
            f"'protocol' must be one of {', '.join(PROTOCOLS)}",
            details={"field": "protocol"},
        )
    port = validate_int(data.get("port"), "port", minimum=1, maximum=65535)
    path = data.get("healthCheckPath", "/")
    if not isinstance(path, str) or not path.startswith("/") or len(path) > 256:
        raise ValidationError(
            "'healthCheckPath' must be a string starting with '/' (max 256 chars)",
            details={"field": "healthCheckPath"},
        )
    return {
        "name": name,
        "protocol": protocol,
        "port": port,
        "healthCheckPath": path,
    }


def _normalize_port_range(value: Any) -> str:
    if value is None or value == "*" or value == "any":
        return "*"
    if not isinstance(value, str):
        raise ValidationError("firewall rule portRange must be a string or '*'")
    value = value.strip().lower()
    if value in ("*", "any"):
        return "*"
    if "-" in value:
        parts = value.split("-", 1)
        low = validate_int(_parse_digits(parts[0]), "portRange", minimum=0, maximum=65535)
        high = validate_int(_parse_digits(parts[1]), "portRange", minimum=0, maximum=65535)
        if low > high:
            raise ValidationError("firewall rule port range start must be <= end")
        return f"{low}-{high}"
    port = validate_int(_parse_digits(value), "portRange", minimum=0, maximum=65535)
    return str(port)


def _parse_digits(raw: str) -> int:
    raw = raw.strip()
    if not raw.isdigit():
        raise ValidationError("firewall rule portRange must contain digits, '-' or '*'")
    return int(raw)


def validate_firewall_spec(data: Any) -> dict[str, Any]:
    if not isinstance(data, dict):
        raise ValidationError("firewall body must be a JSON object")
    unknown = set(data) - {"name", "rules"}
    if unknown:
        raise ValidationError(f"unknown firewall field(s): {', '.join(sorted(unknown))}")
    name = validate_slug(data.get("name"), "name")
    rules = data.get("rules")
    if not isinstance(rules, list) or not rules:
        raise ValidationError(
            "'rules' must be a non-empty list", details={"field": "rules"}
        )
    if len(rules) > 50:
        raise ValidationError("'rules' may contain at most 50 entries")
    normalized: list[dict[str, str]] = []
    for idx, rule in enumerate(rules):
        if not isinstance(rule, dict):
            raise ValidationError(f"rules[{idx}] must be an object")
        unknown_rule = set(rule) - {"cidr", "protocol", "portRange"}
        if unknown_rule:
            raise ValidationError(
                f"rules[{idx}] has unknown field(s): {', '.join(sorted(unknown_rule))}"
            )
        cidr = rule.get("cidr")
        if not isinstance(cidr, str) or not cidr.strip():
            raise ValidationError(f"rules[{idx}].cidr is required")
        try:
            network = ipaddress.ip_network(cidr.strip(), strict=False)
        except ValueError as exc:
            raise ValidationError(f"rules[{idx}].cidr is invalid: {exc}") from exc
        protocol = str(rule.get("protocol", "tcp")).lower()
        if protocol not in FIREWALL_PROTOCOLS:
            raise ValidationError(
                f"rules[{idx}].protocol must be one of {', '.join(FIREWALL_PROTOCOLS)}"
            )
        port_range = _normalize_port_range(rule.get("portRange", "*"))
        normalized.append(
            {"cidr": str(network), "protocol": protocol, "portRange": port_range}
        )
    return {"name": name, "rules": normalized}
