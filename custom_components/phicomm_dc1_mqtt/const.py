"""Shared DC1 identity and configuration."""

import math
import re

from homeassistant.const import Platform
from homeassistant.helpers.device_registry import format_mac

DOMAIN = "phicomm_dc1_mqtt"
PLATFORMS = (Platform.SENSOR, Platform.SWITCH)
CONF_UID = "uid"
CONF_TOPIC_PREFIX = "topic_prefix"
CONF_MIGRATE_YAML = "migrate_yaml"
DEFAULT_PREFIX = "dc1"
DEFAULT_OPTIONS = {
    "poll_interval": 300,
    "max_voltage_guard": 300,
    "max_power_guard": 4000,
    "max_energy_jump_kwh": 50,
}
CHANNELS = (1, 2, 3, 4)

UID_PATTERN = re.compile(r"[a-zA-Z0-9_]{1,64}")
PREFIX_PATTERN = re.compile(r"[a-zA-Z0-9_.-]+(?:/[a-zA-Z0-9_.-]+)*")
MAC_PATTERN = re.compile(
    r"(?:[a-fA-F0-9]{12}|[a-fA-F0-9]{2}(?P<sep>[:-])(?:[a-fA-F0-9]{2}(?P=sep)){4}[a-fA-F0-9]{2})"
)


def parse_mac(value: object) -> str | None:
    """Return a normalized unicast hardware address."""
    if not isinstance(value, str) or not MAC_PATTERN.fullmatch(value.strip()):
        return None
    mac = format_mac(value.strip())
    if mac == "00:00:00:00:00:00" or int(mac[:2], 16) & 1:
        return None
    return mac


def finite_float(value: object) -> float | None:
    """Parse a finite non-boolean number from telemetry or restore data."""
    if not isinstance(value, (str, int, float)) or isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (ValueError, OverflowError):
        return None
    return number if math.isfinite(number) else None
