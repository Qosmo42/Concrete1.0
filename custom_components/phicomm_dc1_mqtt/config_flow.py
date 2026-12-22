"""Configuration flows for Phicomm DC1."""

import probatio as vol
from homeassistant.config_entries import ConfigFlow, OptionsFlowWithReload
from homeassistant.const import CONF_MAC, CONF_NAME
from homeassistant.core import callback
from homeassistant.helpers.service_info.mqtt import MqttServiceInfo
from homeassistant.util import slugify

from .const import (
    CONF_MIGRATE_YAML,
    CONF_TOPIC_PREFIX,
    CONF_UID,
    DEFAULT_OPTIONS,
    DEFAULT_PREFIX,
    DOMAIN,
    PREFIX_PATTERN,
    UID_PATTERN,
    parse_mac,
)
from .runtime import mac_owned_by_other_dc1


def _valid_uid(uid: str) -> bool:
    return UID_PATTERN.fullmatch(uid) is not None and slugify(uid) == uid.lower()


class DC1ConfigFlow(ConfigFlow, domain=DOMAIN):
    """Configure one DC1 per entry."""

    VERSION = 1

    @staticmethod
    @callback
    def async_get_options_flow(config_entry):
        return DC1OptionsFlow()

    async def async_step_mqtt(self, discovery_info: MqttServiceInfo):
        parts = discovery_info.topic.split("/")
        if (
            len(parts) != 4
            or parts[0] != DEFAULT_PREFIX
            or parts[2] != "tele"
            or parts[3] not in {"availability", "HEARTBEAT", "energy"}
            or not _valid_uid(parts[1])
        ):
            return self.async_abort(reason="invalid_discovery")
        self._topic_uid = parts[1]
        await self.async_set_unique_id(self._topic_uid.lower())
        self._abort_if_unique_id_configured()
        self.context["title_placeholders"] = {CONF_UID: self._topic_uid}
        return await self.async_step_confirm()

    async def async_step_confirm(self, user_input=None):
        return await self._async_settings("confirm", user_input, self._topic_uid)

    async def async_step_user(self, user_input=None):
        uid = user_input[CONF_UID].strip() if user_input is not None else ""
        return await self._async_settings("user", user_input, uid)

    async def async_step_reconfigure(self, user_input=None):
        entry = self._get_reconfigure_entry()
        return await self._async_settings(
            "reconfigure", user_input, entry.data[CONF_UID]
        )

    async def _async_settings(self, step, user_input, uid):
        entry = self._get_reconfigure_entry() if step == "reconfigure" else None
        defaults = entry.data if entry else {}
        errors = {}
        if user_input is not None:
            name = user_input.get(CONF_NAME, "").strip() or uid
            prefix = user_input.get(CONF_TOPIC_PREFIX, DEFAULT_PREFIX).strip()
            mac_input = user_input.get(CONF_MAC, "").strip()
            mac = parse_mac(mac_input)
            if not _valid_uid(uid):
                errors[CONF_UID] = "invalid_uid"
            if not PREFIX_PATTERN.fullmatch(prefix) or len(prefix) > 200:
                errors[CONF_TOPIC_PREFIX] = "invalid_prefix"
            if mac_input and not mac:
                errors[CONF_MAC] = "invalid_mac"
            if mac and mac_owned_by_other_dc1(
                self.hass, mac, entry.entry_id if entry else None
            ):
                errors[CONF_MAC] = "mac_in_use"
            if not errors:
                data = {
                    CONF_UID: uid,
                    CONF_NAME: name,
                    CONF_TOPIC_PREFIX: prefix,
                    CONF_MAC: mac or "",
                    CONF_MIGRATE_YAML: user_input.get(CONF_MIGRATE_YAML, False),
                }
                if entry is not None:
                    return self.async_update_reload_and_abort(
                        entry, data=data, title=name
                    )
                await self.async_set_unique_id(uid.lower())
                self._abort_if_unique_id_configured()
                return self.async_create_entry(title=name, data=data)

        fields = {}
        if step == "user":
            fields[vol.Required(CONF_UID, description={"suggested_value": uid})] = str
        fields.update(
            {
                vol.Optional(
                    CONF_NAME,
                    description={"suggested_value": defaults.get(CONF_NAME, uid)},
                ): str,
                vol.Optional(
                    CONF_TOPIC_PREFIX,
                    default=defaults.get(CONF_TOPIC_PREFIX, DEFAULT_PREFIX),
                ): str,
                vol.Optional(
                    CONF_MAC,
                    description={"suggested_value": defaults.get(CONF_MAC, "")},
                ): str,
                vol.Optional(
                    CONF_MIGRATE_YAML, default=defaults.get(CONF_MIGRATE_YAML, False)
                ): bool,
            }
        )
        return self.async_show_form(
            step_id=step, data_schema=vol.Schema(fields), errors=errors
        )


class DC1OptionsFlow(OptionsFlowWithReload):
    """Adjust report cadence and validation guards."""

    async def async_step_init(self, user_input=None):
        if user_input is not None:
            return self.async_create_entry(title="", data=user_input)
        validators = {
            "poll_interval": vol.All(vol.Coerce(int), vol.Range(min=0, max=86400)),
            "max_voltage_guard": vol.All(vol.Coerce(float), vol.Range(min=1, max=1000)),
            "max_power_guard": vol.All(vol.Coerce(float), vol.Range(min=1, max=100000)),
            "max_energy_jump_kwh": vol.All(
                vol.Coerce(float), vol.Range(min=0.001, max=1000000)
            ),
        }
        return self.async_show_form(
            step_id="init",
            data_schema=vol.Schema(
                {
                    vol.Required(
                        key, default=self.config_entry.options.get(key, value)
                    ): validators[key]
                    for key, value in DEFAULT_OPTIONS.items()
                }
            ),
        )
