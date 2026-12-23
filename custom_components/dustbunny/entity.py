"""Base entities for Dustbunny."""

from __future__ import annotations

from collections.abc import Callable, Iterable

from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .coordinator import (
    DustbunnyConfigEntry,
    DustbunnyCoordinator,
    home_identifier,
    person_identifier,
    room_identifier,
)
from .household import HomeView, PersonView, RoomView


class DustbunnyEntity(CoordinatorEntity[DustbunnyCoordinator]):
    """An entity on the device of a home, a room or a person."""

    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: DustbunnyCoordinator,
        home_id: int,
        key: str,
        identifier: tuple[str, str],
    ) -> None:
        """Initialize the entity."""
        super().__init__(coordinator)
        self.home_id = home_id
        self._attr_translation_key = key
        self._attr_unique_id = f"{identifier[1]}_{key}"
        self._attr_device_info = DeviceInfo(identifiers={identifier})

    @property
    def available(self) -> bool:
        """Return if the home still exists."""
        return super().available and self.home_id in self.coordinator.data

    @property
    def home(self) -> HomeView:
        """Return the home."""
        return self.coordinator.data[self.home_id]


class HomeEntity(DustbunnyEntity):
    """Something about a home."""

    def __init__(
        self, coordinator: DustbunnyCoordinator, home_id: int, key: str
    ) -> None:
        """Initialize the entity."""
        super().__init__(coordinator, home_id, key, home_identifier(home_id))


class RoomEntity(DustbunnyEntity):
    """Something about a room."""

    def __init__(
        self, coordinator: DustbunnyCoordinator, home_id: int, room_id: int, key: str
    ) -> None:
        """Initialize the entity."""
        super().__init__(coordinator, home_id, key, room_identifier(room_id))
        self.room_id = room_id

    @property
    def available(self) -> bool:
        """Return if the room still exists."""
        return super().available and self.room_id in self.home.rooms

    @property
    def room(self) -> RoomView:
        """Return the room."""
        return self.home.rooms[self.room_id]


class PersonEntity(DustbunnyEntity):
    """Something about someone in a home."""

    def __init__(
        self, coordinator: DustbunnyCoordinator, home_id: int, person_id: int, key: str
    ) -> None:
        """Initialize the entity."""
        identifier = person_identifier(home_id, person_id)
        super().__init__(coordinator, home_id, key, identifier)
        self.person_id = person_id

    @property
    def available(self) -> bool:
        """Return if they still live here."""
        return super().available and self.person_id in self.home.people

    @property
    def person(self) -> PersonView:
        """Return how they are doing."""
        return self.home.people[self.person_id]


@callback
def async_add_for_each(
    entry: DustbunnyConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
    keys: Callable[[HomeView], Iterable[int]],
    create: Callable[[int, int], Iterable[Entity]],
) -> None:
    """Add entities for every home, room or person, now and when one is added."""
    coordinator = entry.runtime_data
    known: set[tuple[int, int]] = set()

    @callback
    def check() -> None:
        current = {
            (home_id, key)
            for home_id, view in coordinator.data.items()
            for key in keys(view)
        }
        new = sorted(current - known)
        known.clear()
        known.update(current)
        if new:
            async_add_entities(
                entity for home_id, key in new for entity in create(home_id, key)
            )

    check()
    entry.async_on_unload(coordinator.async_add_listener(check))


def each_home(view: HomeView) -> Iterable[int]:
    """Return one key per home, for use with async_add_for_each."""
    return (view.home.id,)
