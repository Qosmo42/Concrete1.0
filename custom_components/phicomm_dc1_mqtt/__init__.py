"""Home Assistant integration for the Phicomm DC1 MQTT firmware."""

from homeassistant.components import mqtt
from homeassistant.exceptions import ConfigEntryNotReady

from .const import CONF_UID, PLATFORMS
from .migration import apply_registry_plan, async_preflight
from .runtime import DC1Runtime, register_device


async def async_setup_entry(hass, entry):
    """Check and migrate the registry before establishing any subscriptions."""
    if not await mqtt.async_wait_for_mqtt_client(hass):
        raise ConfigEntryNotReady("The Home Assistant MQTT client is unavailable")

    uid = entry.data[CONF_UID].lower()
    transfers, new_entities = await async_preflight(hass, entry, uid)
    device_info, device_id = register_device(hass, entry, uid)
    apply_registry_plan(hass, entry, device_id, transfers, new_entities)
    runtime = entry.runtime_data = DC1Runtime(hass, entry, device_info, device_id)
    entry.async_on_unload(runtime.stop)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await runtime.async_start()
    return True


async def async_unload_entry(hass, entry):
    """Unload platforms and run registered MQTT and timer cleanup."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
