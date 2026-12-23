"""The app in the sidebar."""

from __future__ import annotations

import hashlib
from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant, callback
from homeassistant.util.hass_dict import HassKey

from .const import DOMAIN, PANEL_ELEMENT, PANEL_URL, STATIC_URL

FRONTEND = Path(__file__).parent / "frontend"
BASE_URL: HassKey[str] = HassKey(f"{DOMAIN}_base_url")


def _fingerprint() -> str:
    """Return something that changes when any of the app's files does."""
    digest = hashlib.sha256()
    for path in sorted(FRONTEND.rglob("*")):
        if path.is_file():
            digest.update(path.read_bytes())
    return digest.hexdigest()[:12]


async def async_serve_panel(hass: HomeAssistant) -> None:
    """Serve the app's files.

    Their address has a fingerprint, so browsers can keep them for long and still
    get a complete new set after an update.
    """
    url = f"{STATIC_URL}/{await hass.async_add_executor_job(_fingerprint)}"
    await hass.http.async_register_static_paths(
        [StaticPathConfig(url, str(FRONTEND), cache_headers=True)]
    )
    hass.data[BASE_URL] = url


async def async_add_panel(hass: HomeAssistant) -> None:
    """Add the app to the sidebar."""
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name=PANEL_ELEMENT,
        sidebar_title="Dustbunny",
        sidebar_icon="mdi:broom",
        module_url=f"{hass.data[BASE_URL]}/panel.js",
    )


@callback
def async_remove_panel(hass: HomeAssistant) -> None:
    """Remove the app from the sidebar."""
    frontend.async_remove_panel(hass, PANEL_URL)
