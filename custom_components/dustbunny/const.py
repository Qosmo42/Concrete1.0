"""Constants for Dustbunny."""

from __future__ import annotations

import logging
from typing import Final

DOMAIN: Final = "dustbunny"
LOGGER = logging.getLogger(__package__)

STORAGE_KEY: Final = DOMAIN
STORAGE_VERSION: Final = 1

PANEL_URL: Final = DOMAIN
PANEL_ELEMENT: Final = "dustbunny-panel"
STATIC_URL: Final = "/dustbunny_static"

CONF_PEOPLE: Final = "people"

# The buttons in notifications: one of these, the home and the task or entry.
NOTIFY_DONE: Final = "DUSTBUNNY_DONE"
NOTIFY_APPROVE: Final = "DUSTBUNNY_APPROVE"

# Dispatcher signals: something changed, a message for a person, and something done in a home.
SIGNAL_CHANGED: Final = f"{DOMAIN}_changed"
SIGNAL_NOTICE: Final = f"{DOMAIN}_notice"
SIGNAL_ACTIVITY: Final = f"{DOMAIN}_activity"
