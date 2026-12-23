"""Constants for Vento v1."""
from __future__ import annotations

from datetime import timedelta

DOMAIN = "vento_v1"

DEFAULT_NAME = "Vento"
DEFAULT_PORT = 4000

SCAN_INTERVAL = timedelta(seconds=30)

# Polls that may fail in a row before entities go unavailable.
# One unit answered intermittently in testing, so a single lost reply
# must not flip the state.
MAX_FAILED_POLLS = 3

# Index = the value sent with the airflow command.
PRESET_MODES = ["ventilation", "heat_recovery", "air_supply"]

# Parameter 0x09, as listed in the Blauberg v1 documentation.
OPERATION_MODES = {0: "normal", 1: "night", 2: "party"}
