"""The schedule for the coming year, as a calendar for each home."""

from __future__ import annotations

from datetime import datetime, timedelta

from homeassistant.components.calendar import CalendarEntity, CalendarEvent
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import DustbunnyConfigEntry
from .entity import HomeEntity, async_add_for_each, each_home
from .household import PlanRow
from .todo import due_at

PARALLEL_UPDATES = 0

# A chore with a time is shown as a short block, one without as a whole day.
BLOCK = timedelta(minutes=30)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: DustbunnyConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the calendars."""
    coordinator = entry.runtime_data
    async_add_for_each(
        entry,
        async_add_entities,
        each_home,
        lambda home, _: [ChoreCalendar(coordinator, home, "schedule")],
    )


class ChoreCalendar(HomeEntity, CalendarEntity):
    """Planned chores. Days after today are a forecast."""

    def _event(self, row: PlanRow) -> CalendarEvent:
        view = self.home.tasks[row.task_id]
        person = self.home.people[row.person_id].person
        start = due_at(row)
        return CalendarEvent(
            uid=f"{row.task_id}-{row.day}",
            summary=f"{view.task.name} ({person.name})",
            description=view.task.notes or None,
            location=view.room.name,
            start=start,
            end=start + (timedelta(days=1) if row.time is None else BLOCK),
        )

    @property
    def event(self) -> CalendarEvent | None:
        """Return the first chore that is still open."""
        home = self.home
        row = next(
            (
                row
                for row in home.schedule
                if row.day > home.today or row.task_id not in home.done_today
            ),
            None,
        )
        return self._event(row) if row else None

    async def async_get_events(
        self, hass: HomeAssistant, start_date: datetime, end_date: datetime
    ) -> list[CalendarEvent]:
        """Return the chores planned in a period."""
        events = [self._event(row) for row in self.home.schedule]
        return [
            event
            for event in events
            if event.start_datetime_local < end_date
            and event.end_datetime_local > start_date
        ]
