"""Entry-scoped MQTT subscriptions, telemetry validation and device metadata."""

import json
import logging
import re
from collections.abc import Callable
from dataclasses import replace
from datetime import datetime, timedelta
from ipaddress import IPv4Address
from time import monotonic

from homeassistant.components import mqtt
from homeassistant.const import CONF_MAC
from homeassistant.core import callback
from homeassistant.exceptions import ConfigEntryError, HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.event import async_track_time_interval

from .const import (
    CHANNELS,
    CONF_TOPIC_PREFIX,
    CONF_UID,
    DEFAULT_OPTIONS,
    DOMAIN,
    finite_float,
    parse_mac,
)

_LOGGER = logging.getLogger(__name__)
_VERSION = re.compile(r"[A-Za-z0-9][A-Za-z0-9._+-]{0,63}")
_ENERGY_FIELDS = (
    "starttime",
    "total",
    "yesterday",
    "today",
    "voltage",
    "current",
    "power",
    "apparent_power",
    "reactive_power",
    "factor",
)


class DC1Runtime:
    """Own the MQTT lifecycle for one strip."""

    def __init__(self, hass, entry, device_info, device_id):
        self.hass = hass
        self.entry = entry
        self.uid = entry.data[CONF_UID].lower()
        self.base = f"{entry.data[CONF_TOPIC_PREFIX]}/{entry.data[CONF_UID]}"
        self.device_info = device_info
        self.device_id = device_id
        self.values: dict[str, str | int | float] = {}
        self.relays: dict[int, bool] = {}
        self.options = DEFAULT_OPTIONS | entry.options
        self._online = False
        self._ready = False
        self._closed = False
        self._stale_energy_reported = False
        self._birth_at = float("-inf")
        self._live: set[str] = set()
        self._listeners: set[Callable[[], None]] = set()
        self._unsubscribes: list[Callable[[], None]] = []
        self._report_task = None

    @property
    def available(self):
        return self._online and not self._closed

    @callback
    def add_listener(self, listener):
        self._listeners.add(listener)
        return lambda: self._listeners.discard(listener)

    @callback
    def _notify(self):
        for listener in tuple(self._listeners):
            listener()

    async def async_start(self):
        """Wait for broker subscriptions before publishing the first report."""
        handlers = {
            f"{self.base}/tele/availability": self._availability,
            f"{self.base}/tele/energy": self._energy,
            f"{self.base}/tele/HEARTBEAT": self._heartbeat,
            "homeassistant/status": self._birth,
        }
        handlers.update(
            {f"{self.base}/stat/power{channel}": self._relay for channel in CHANNELS}
        )
        pending = set(handlers)

        @callback
        def subscribed(topic):
            if self._closed or not mqtt.is_connected(self.hass):
                return
            pending.discard(topic)
            if not pending and not self._ready:
                self._ready = True
                self._request_report()

        @callback
        def connection_changed(connected):
            if not connected:
                pending.update(handlers)
                self._ready = self._online = False
                self._live.discard("availability")
                self._birth_at = float("-inf")
                self._notify()

        self._unsubscribes.append(
            mqtt.async_subscribe_connection_status(self.hass, connection_changed)
        )
        for topic, handler in handlers.items():
            self._unsubscribes.append(
                await mqtt.async_subscribe(self.hass, topic, handler, qos=0)
            )
            # Native MQTT uses the highest requested QoS for a shared subscription.
            for qos in (0, 1, 2):
                self._unsubscribes.append(
                    mqtt.async_on_subscribe_done(
                        self.hass, topic, qos, lambda topic=topic: subscribed(topic)
                    )
                )
        if (interval := self.options["poll_interval"]) > 0:
            self._unsubscribes.append(
                async_track_time_interval(
                    self.hass, self._periodic, timedelta(seconds=interval)
                )
            )

    @callback
    def stop(self):
        """Cancel reports and detach every listener."""
        self._closed = True
        if self._report_task is not None:
            self._report_task.cancel()
        for unsubscribe in reversed(self._unsubscribes):
            unsubscribe()
        self._unsubscribes.clear()

    @callback
    def _periodic(self, now):
        self._request_report()

    @callback
    def _request_report(self):
        # Collapse triggers already queued for the same report.
        if (
            not self._ready
            or self._closed
            or (self._report_task is not None and not self._report_task.done())
        ):
            return
        self._report_task = self.entry.async_create_task(
            self.hass, self._async_report(), f"Report DC1 {self.uid}"
        )

    async def _async_report(self):
        if self._ready and not self._closed and mqtt.is_connected(self.hass):
            try:
                await mqtt.async_publish(
                    self.hass, f"{self.base}/cmnd/report", "", qos=0, retain=False
                )
            except HomeAssistantError as err:
                _LOGGER.warning("Could not request report from %s: %s", self.uid, err)

    async def async_set_relay(self, channel: int, on: bool):
        """Send only the two firmware commands that cannot toggle a relay."""
        if not self.available or not self._ready or not mqtt.is_connected(self.hass):
            raise HomeAssistantError(f"DC1 {self.uid} is unavailable")
        await mqtt.async_publish(
            self.hass,
            f"{self.base}/cmnd/power{channel}",
            "on" if on else "off",
            qos=0,
            retain=False,
        )

    @callback
    def _availability(self, msg):
        state = msg.payload.strip().lower()
        if self._closed or state not in {"online", "offline"}:
            return
        if msg.retain and "availability" in self._live:
            return
        if not msg.retain:
            self._live.add("availability")
        online = state == "online"
        if online == self._online:
            return
        self._online = online
        self._notify()
        if online and not msg.retain:
            self._request_report()

    @callback
    def _birth(self, msg):
        if (
            not msg.retain
            and msg.payload.strip().lower() == "online"
            and self._ready
            and (now := monotonic()) - self._birth_at >= 1
        ):
            self._birth_at = now
            self._request_report()

    @callback
    def _relay(self, msg):
        state = msg.payload.strip().lower()
        if (
            self._closed
            or state not in {"on", "off"}
            or (msg.retain and msg.topic in self._live)
        ):
            return
        if not msg.retain:
            self._live.add(msg.topic)
        self.relays[int(msg.topic[-1])] = state == "on"
        self._notify()

    @callback
    def _energy(self, msg):
        if self._closed or (frame := self._object(msg.payload)) is None:
            return

        total = finite_float(frame.get("total"))
        baseline = self.values.get("total")
        if (
            msg.retain
            and total is not None
            and 0 <= total
            and baseline is not None
            and total < baseline
        ):
            if not self._stale_energy_reported:
                self._stale_energy_reported = True
                self._request_report()
            return

        limits = {
            "voltage": self.options["max_voltage_guard"],
            "power": self.options["max_power_guard"],
            "current": 25,
            "factor": 1,
        }
        updated = False
        for key in _ENERGY_FIELDS:
            if key not in frame or (msg.retain and key in self._live):
                continue
            if msg.retain and (
                key in {"today", "yesterday"} or (key == "total" and baseline is None)
            ):
                # An undated broker cache cannot establish a cumulative baseline.
                continue
            value = frame[key] if key == "starttime" else finite_float(frame[key])
            if key == "starttime":
                if not self._valid_start_time(value):
                    continue
            elif value is None or not 0 <= value <= limits.get(key, float("inf")):
                _LOGGER.warning(
                    "Ignoring invalid DC1 %s energy field %s", self.uid, key
                )
                continue
            if key == "total" and baseline is not None:
                delta = value - baseline
                if (
                    delta < -0.00100000001
                    or delta > self.options["max_energy_jump_kwh"]
                ):
                    _LOGGER.warning(
                        "Ignoring DC1 %s total energy change of %.6g kWh",
                        self.uid,
                        delta,
                    )
                    continue
                value = max(baseline, value)
            if not msg.retain:
                self._live.add(key)
            self.values[key] = value
            updated = True
        if updated:
            self._notify()

    @staticmethod
    def _valid_start_time(value):
        if not isinstance(value, str) or len(value) != 19:
            return False
        try:
            datetime.strptime(value, "%Y-%m-%d %H:%M:%S")
        except ValueError:
            return False
        return True

    @callback
    def _heartbeat(self, msg):
        if self._closed or (msg.retain and "heartbeat" in self._live):
            return
        frame = self._object(msg.payload)
        if (
            frame is None
            or not isinstance(uid := frame.get("UID"), str)
            or uid.lower() != self.uid
        ):
            return

        registry = dr.async_get(self.hass)
        device = registry.async_get(self.device_id)
        changed = {}
        if mac := parse_mac(frame.get("mac")):
            connection = (dr.CONNECTION_NETWORK_MAC, mac)
            existing_macs = {
                value
                for kind, value in device.connections
                if kind == dr.CONNECTION_NETWORK_MAC
            }
            if (existing_macs and mac not in existing_macs) or mac_owned_by_other_dc1(
                self.hass, mac, self.entry.entry_id
            ):
                if "mac_conflict" not in self._live:
                    self._live.add("mac_conflict")
                    _LOGGER.warning(
                        "Ignoring heartbeat with a conflicting MAC for DC1 %s", self.uid
                    )
                return
            if connection not in device.connections:
                changed["new_connections"] = set(device.connections) | {connection}

        if isinstance(version := frame.get("Version"), str) and _VERSION.fullmatch(
            version
        ):
            changed["sw_version"] = version

        if isinstance(ip := frame.get("ip"), str):
            try:
                address = IPv4Address(ip)
            except ValueError:
                pass
            else:
                if not (
                    address.is_unspecified
                    or address.is_loopback
                    or address.is_multicast
                    or address.is_reserved
                ):
                    self.values["ip"] = str(address)
                    changed["configuration_url"] = f"http://{address}/"
        for field, target, minimum, maximum in (
            ("RSSI", "rssi", -127, 0),
            ("uptime", "uptime", 0, 2**53 - 1),
            ("freeMem", "freeMem", 0, 2**32 - 1),
        ):
            value = finite_float(frame.get(field))
            if value is not None and value.is_integer() and minimum <= value <= maximum:
                self.values[target] = int(value)
        if changed:
            registry.async_update_device(device.id, **changed)
        if not msg.retain:
            self._live.add("heartbeat")
        self._notify()

    @staticmethod
    def _object(payload):
        try:
            result = json.loads(payload)
        except (ValueError, TypeError, RecursionError):
            return None
        return result if isinstance(result, dict) else None


def mac_owned_by_other_dc1(hass, mac, entry_id):
    """Reject a MAC already assigned to another DC1 entry."""
    return any(
        other.entry_id != entry_id and other.data.get(CONF_MAC) == mac
        for other in hass.config_entries.async_entries(DOMAIN)
    ) or any(
        device.config_entry_id != entry_id
        and any(domain == DOMAIN for domain, _ in device.identifiers)
        for device in dr.async_get(hass).async_get_devices(
            connections={(dr.CONNECTION_NETWORK_MAC, mac)}
        )
    )


def register_device(hass, entry, uid):
    """Create the device owned by this config entry and record its MAC."""
    registry = dr.async_get(hass)
    identifier = (DOMAIN, uid)
    info = dr.DeviceInfo(
        identifiers={identifier},
        manufacturer="Phicomm (qlwz/esp_dc1)",
        model="DC1 Smart Power Strip",
        name=entry.title,
    )
    mac = entry.data.get(CONF_MAC)
    if mac and mac_owned_by_other_dc1(hass, mac, entry.entry_id):
        raise ConfigEntryError(
            f"The configured MAC already belongs to another DC1 entry ({uid})"
        )
    current = registry.async_get_device_by_identifier(identifier, entry.entry_id)
    initial_info = (
        replace(info, connections={(dr.CONNECTION_NETWORK_MAC, mac)})
        if mac and current is None
        else info
    )
    device = registry.async_get_or_create_from_info(
        config_entry_id=entry.entry_id, device_info=initial_info
    )
    if mac:
        connections = {
            pair for pair in device.connections if pair[0] != dr.CONNECTION_NETWORK_MAC
        }
        connections.add((dr.CONNECTION_NETWORK_MAC, mac))
        if connections != device.connections:
            device = registry.async_update_device(
                device.id, new_connections=connections
            )
    return info, device.id
