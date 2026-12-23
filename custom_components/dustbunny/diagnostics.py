"""Diagnostics, without anything personal."""

from __future__ import annotations

from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.core import HomeAssistant

from .coordinator import DustbunnyConfigEntry

TO_REDACT = {
    "name",
    "notes",
    "pin_hash",
    "profiles",
    "room_name",
    "task_name",
    "user_id",
}


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: DustbunnyConfigEntry
) -> dict[str, Any]:
    """Return diagnostics for the household."""
    coordinator = entry.runtime_data
    stored = coordinator.household.data.dump()
    completions = stored.pop("completions")
    return {
        "storage": async_redact_data(stored, TO_REDACT),
        "completions": {
            "count": len(completions),
            "latest": async_redact_data(completions[-20:], TO_REDACT),
        },
        "homes": {
            home_id: {
                "today": view.today,
                "paused": view.paused,
                "clean": view.clean,
                "planned": len(view.schedule),
                "open_today": len(view.open_today),
            }
            for home_id, view in coordinator.data.items()
        },
    }
