"""Keeps the household, its storage and Home Assistant in step."""

from __future__ import annotations

from collections.abc import Mapping
from datetime import datetime
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Context, HomeAssistant, callback
from homeassistant.helpers import area_registry as ar, device_registry as dr
from homeassistant.helpers.device_registry import DeviceEntryType
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_track_time_change
from homeassistant.helpers.storage import Store
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator
from homeassistant.util import dt as dt_util

from .const import (
    DOMAIN,
    LOGGER,
    SIGNAL_ACTIVITY,
    SIGNAL_CHANGED,
    SIGNAL_NOTICE,
    STORAGE_KEY,
    STORAGE_VERSION,
)
from .household import Activity, Actor, HomeView, Household, Notice
from .models import Data, Room
from .notifications import async_send, words

SAVE_DELAY = 2

type DustbunnyConfigEntry = ConfigEntry[DustbunnyCoordinator]


def get_store(hass: HomeAssistant) -> Store[dict[str, Any]]:
    """Return the storage of the household."""
    return Store(hass, STORAGE_VERSION, STORAGE_KEY, private=True, atomic_writes=True)


def home_identifier(home_id: int) -> tuple[str, str]:
    """Return the device identifier of a home."""
    return DOMAIN, f"home_{home_id}"


def room_identifier(room_id: int) -> tuple[str, str]:
    """Return the device identifier of a room."""
    return DOMAIN, f"room_{room_id}"


def person_identifier(home_id: int, person_id: int) -> tuple[str, str]:
    """Return the device identifier of someone in a home."""
    return DOMAIN, f"person_{home_id}_{person_id}"


class DustbunnyCoordinator(DataUpdateCoordinator[dict[int, HomeView]]):
    """Owns the household. Nothing is polled: every change is pushed."""

    config_entry: DustbunnyConfigEntry
    household: Household

    def __init__(self, hass: HomeAssistant, entry: DustbunnyConfigEntry) -> None:
        """Initialize the coordinator."""
        super().__init__(hass, LOGGER, config_entry=entry, name=DOMAIN)
        self._store = get_store(hass)
        # Failed PIN tries per device: how many, and until when they count.
        self.pin_tries: dict[str, tuple[int, float]] = {}

    async def _async_setup(self) -> None:
        raw = await self._store.async_load()
        data = Data.load(raw) if raw else Data()
        self.household = Household(data, dt_util.now, self._notify, self._announce)
        if not data.homes:
            # The storage went missing, for example after a partial restore.
            self.household.add_home(self.config_entry.title)

    async def _async_update_data(self) -> dict[int, HomeView]:
        return self._views()

    def _views(self) -> dict[int, HomeView]:
        return {
            home.id: self.household.view(home)
            for home in self.household.data.homes.values()
        }

    @callback
    def async_start(self) -> None:
        """Create the devices, start the clock and tell open apps we are here."""
        self._sync_devices(self.data)
        async_dispatcher_send(self.hass, SIGNAL_CHANGED)
        self.config_entry.async_on_unload(
            async_track_time_change(self.hass, self._tick, second=0)
        )

    @callback
    def _tick(self, now: datetime) -> None:
        """Send reminders, and start the new day after midnight."""
        if self.household.remind():
            self.async_changed()

    @callback
    def async_changed(self) -> None:
        """Save, and tell everyone about the change."""
        views = self._views()
        self._store.async_delay_save(self.household.data.dump, SAVE_DELAY)
        self._sync_devices(views)
        self.async_set_updated_data(views)
        async_dispatcher_send(self.hass, SIGNAL_CHANGED)

    @callback
    def async_act(
        self, actor: Actor, action: str, args: Mapping[str, Any] | None = None
    ) -> dict[str, Any]:
        """Carry out an action."""
        result = self.household.act(actor, action, args)
        self.async_changed()
        return result

    async def async_save(self) -> None:
        """Save without waiting."""
        await self._store.async_save(self.household.data.dump())

    def actor_for(
        self, context: Context | None, home_id: int, owner: int | None = None
    ) -> Actor:
        """Return who uses an entity or action.

        That is the person whose account it is. A shared account, such as that of
        a wall tablet, and automations act as the owner of the list they use.
        """
        household = self.household
        home = household.data.homes[home_id]
        if context and context.user_id:
            actor = household.actor_for_user(context.user_id, home_id)
            if actor and actor.home is home:
                return actor
        person = None if owner is None else household.data.people.get(owner)
        if person and (actor := household.actor_for_person(person, home_id)):
            return actor
        return Actor(home, None, True)

    @callback
    def _notify(self, person_id: int, notice: Notice) -> None:
        async_dispatcher_send(self.hass, SIGNAL_NOTICE, person_id, notice)
        person = self.household.data.people[person_id]
        async_send(self.hass, self.config_entry, person, notice)

    @callback
    def _announce(self, activity: Activity) -> None:
        async_dispatcher_send(self.hass, SIGNAL_ACTIVITY, activity)

    @callback
    def _sync_devices(self, views: dict[int, HomeView]) -> None:
        """Create, rename and remove devices to match the homes, rooms and people."""
        registry = dr.async_get(self.hass)
        areas = ar.async_get(self.hass)
        entry_id = self.config_entry.entry_id
        wanted = set()
        for view in views.values():
            identifier = home_identifier(view.home.id)
            wanted.add(identifier)
            home = registry.async_get_or_create(
                config_entry_id=entry_id,
                identifiers={identifier},
                name=view.home.name,
                manufacturer="Dustbunny",
                model=words(self.hass, "model_home"),
                entry_type=DeviceEntryType.SERVICE,
            )
            model_room = words(self.hass, "model_room")
            model_person = words(self.hass, "model_person")
            parts: list[tuple[tuple[str, str], str, str, Room | None]] = [
                (room_identifier(v.room.id), v.room.name, model_room, v.room)
                for v in view.rooms.values()
            ]
            parts += [
                (
                    person_identifier(view.home.id, v.person.id),
                    v.person.name,
                    model_person,
                    None,
                )
                for v in view.people.values()
            ]
            for identifier, name, model, room in parts:
                wanted.add(identifier)
                known = registry.async_get_device_by_identifier(identifier, entry_id)
                device = registry.async_get_or_create(
                    config_entry_id=entry_id,
                    identifiers={identifier},
                    name=name,
                    manufacturer="Dustbunny",
                    model=model,
                    entry_type=DeviceEntryType.SERVICE,
                    via_device_id=home.id,
                )
                # A new room goes to the area it was made from, or else to the one
                # with the same name. After that, it is up to the user.
                if known is None and room:
                    area = areas.async_get_area(
                        room.area_id or ""
                    ) or areas.async_get_area_by_name(name)
                    if area:
                        registry.async_update_device(device.id, area_id=area.id)
        for device in dr.async_entries_for_config_entry(registry, entry_id):
            if not device.identifiers & wanted:
                registry.async_remove_device(device.id)
