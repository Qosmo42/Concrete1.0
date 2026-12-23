"""What happens to chores, as an event for each home."""

from __future__ import annotations

from homeassistant.components.event import EventEntity
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import SIGNAL_ACTIVITY
from .coordinator import DustbunnyConfigEntry
from .entity import HomeEntity, async_add_for_each, each_home
from .household import Activity

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: DustbunnyConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the events."""
    coordinator = entry.runtime_data
    async_add_for_each(
        entry,
        async_add_entities,
        each_home,
        lambda home, _: [ChoreEvent(coordinator, home, "chore")],
    )


class ChoreEvent(HomeEntity, EventEntity):
    """Fires when a chore is done, approved or undone."""

    _attr_event_types = ["completed", "needs_approval", "approved", "undone"]

    async def async_added_to_hass(self) -> None:
        """Start listening."""
        await super().async_added_to_hass()
        self.async_on_remove(
            async_dispatcher_connect(self.hass, SIGNAL_ACTIVITY, self._handle)
        )

    @callback
    def _handle(self, activity: Activity) -> None:
        if activity.home_id != self.home_id:
            return
        done = activity.completion
        person = self.coordinator.household.data.people.get(done.person_id or 0)
        self._trigger_event(
            activity.kind,
            {
                "task": done.task_name,
                "room": done.room_name,
                "person": person.name if person else None,
                "points": done.points,
            },
        )
        self.async_write_ha_state()
