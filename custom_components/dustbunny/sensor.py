"""Sensors: how clean it is, what is left to do and how everyone is doing."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from homeassistant.components.sensor import (
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import PERCENTAGE
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import DustbunnyConfigEntry, DustbunnyCoordinator
from .entity import (
    HomeEntity,
    PersonEntity,
    RoomEntity,
    async_add_for_each,
    each_home,
)
from .household import HomeView, PersonView, RoomView

# Nothing is fetched: everything comes from memory.
PARALLEL_UPDATES = 0


@dataclass(frozen=True, kw_only=True)
class ViewSensorDescription[ViewT](SensorEntityDescription):
    """A sensor that shows part of a view."""

    state_class: SensorStateClass | None = SensorStateClass.MEASUREMENT
    value: Callable[[ViewT], int | None]


def _percent(clean: float | None) -> int | None:
    return None if clean is None else round(clean * 100)


HOME_SENSORS: tuple[ViewSensorDescription[HomeView], ...] = (
    ViewSensorDescription(
        key="cleanliness",
        native_unit_of_measurement=PERCENTAGE,
        value=lambda home: _percent(home.clean),
    ),
    ViewSensorDescription(
        key="chores_left",
        value=lambda home: len(home.open_today),
    ),
    ViewSensorDescription(
        key="chores_due",
        value=lambda home: sum(room.due for room in home.rooms.values()),
    ),
    ViewSensorDescription(
        key="to_approve",
        value=lambda home: home.pending,
    ),
)
ROOM_SENSORS: tuple[ViewSensorDescription[RoomView], ...] = (
    ViewSensorDescription(
        key="cleanliness",
        native_unit_of_measurement=PERCENTAGE,
        value=lambda room: _percent(room.clean),
    ),
    ViewSensorDescription(
        key="chores_due",
        value=lambda room: room.due,
    ),
)
PERSON_SENSORS: tuple[ViewSensorDescription[PersonView], ...] = (
    ViewSensorDescription(
        key="points_this_week",
        value=lambda person: person.week_points,
    ),
    ViewSensorDescription(
        key="streak",
        value=lambda person: person.streak.current,
    ),
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: DustbunnyConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the sensors."""
    coordinator = entry.runtime_data
    async_add_for_each(
        entry,
        async_add_entities,
        each_home,
        lambda home, _: [HomeSensor(coordinator, home, d) for d in HOME_SENSORS],
    )
    async_add_for_each(
        entry,
        async_add_entities,
        lambda view: view.rooms,
        lambda home, room: [
            RoomSensor(coordinator, home, room, d) for d in ROOM_SENSORS
        ],
    )
    async_add_for_each(
        entry,
        async_add_entities,
        lambda view: view.people,
        lambda home, person: [
            PersonSensor(coordinator, home, person, d) for d in PERSON_SENSORS
        ],
    )


class HomeSensor(HomeEntity, SensorEntity):
    """A sensor of a home."""

    entity_description: ViewSensorDescription[HomeView]

    def __init__(
        self,
        coordinator: DustbunnyCoordinator,
        home_id: int,
        description: ViewSensorDescription[HomeView],
    ) -> None:
        """Initialize the sensor."""
        super().__init__(coordinator, home_id, description.key)
        self.entity_description = description

    @property
    def native_value(self) -> int | None:
        """Return the value."""
        return self.entity_description.value(self.home)


class RoomSensor(RoomEntity, SensorEntity):
    """A sensor of a room."""

    entity_description: ViewSensorDescription[RoomView]

    def __init__(
        self,
        coordinator: DustbunnyCoordinator,
        home_id: int,
        room_id: int,
        description: ViewSensorDescription[RoomView],
    ) -> None:
        """Initialize the sensor."""
        super().__init__(coordinator, home_id, room_id, description.key)
        self.entity_description = description

    @property
    def native_value(self) -> int | None:
        """Return the value."""
        return self.entity_description.value(self.room)


class PersonSensor(PersonEntity, SensorEntity):
    """A sensor of a person."""

    entity_description: ViewSensorDescription[PersonView]

    def __init__(
        self,
        coordinator: DustbunnyCoordinator,
        home_id: int,
        person_id: int,
        description: ViewSensorDescription[PersonView],
    ) -> None:
        """Initialize the sensor."""
        super().__init__(coordinator, home_id, person_id, description.key)
        self.entity_description = description

    @property
    def native_value(self) -> int | None:
        """Return the value."""
        return self.entity_description.value(self.person)
