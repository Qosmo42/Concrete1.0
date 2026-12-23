"""Today's chores, as a to-do list for each person."""

from __future__ import annotations

from datetime import date, datetime, time

from homeassistant.components.todo import (
    TodoItem,
    TodoItemStatus,
    TodoListEntity,
    TodoListEntityFeature,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.util import dt as dt_util

from . import logic
from .coordinator import DustbunnyConfigEntry
from .entity import PersonEntity, async_add_for_each
from .errors import ChoreError
from .household import PlanRow

PARALLEL_UPDATES = 0


def due_at(row: PlanRow) -> date | datetime:
    """Return when a planned chore is due: a day, or a time on that day."""
    day = logic.date_of(row.day)
    if row.time is None:
        return day
    return datetime.combine(
        day, time.fromisoformat(row.time), dt_util.get_default_time_zone()
    )


async def async_setup_entry(
    hass: HomeAssistant,
    entry: DustbunnyConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the lists."""
    coordinator = entry.runtime_data
    async_add_for_each(
        entry,
        async_add_entities,
        lambda view: view.people,
        lambda home, person: [ChoreList(coordinator, home, person, "chores_today")],
    )


class ChoreList(PersonEntity, TodoListEntity):
    """Someone's chores for today. Ticking one off finishes it."""

    _attr_supported_features = TodoListEntityFeature.UPDATE_TODO_ITEM

    @property
    def todo_items(self) -> list[TodoItem]:
        """Return the chores."""
        home = self.home
        items = []
        for row in home.schedule:
            if row.day != home.today or row.person_id != self.person_id:
                continue
            view = home.tasks[row.task_id]
            item = TodoItem(
                uid=str(row.task_id),
                summary=view.task.name,
                description=view.room.name,
                due=due_at(row),
                status=TodoItemStatus.NEEDS_ACTION,
            )
            if done := home.done_today.get(row.task_id):
                item.status = TodoItemStatus.COMPLETED
                item.completed = dt_util.utc_from_timestamp(done.at / 1000)
            items.append(item)
        return items

    async def async_update_todo_item(self, item: TodoItem) -> None:
        """Finish a chore, or undo that."""
        home = self.home
        task_id = int(item.uid or 0)
        if item.summary != home.tasks[task_id].task.name:
            raise ChoreError("todo_fixed")
        actor = self.coordinator.actor_for(self._context, self.home_id, self.person_id)
        done = home.done_today.get(task_id)
        if item.status == TodoItemStatus.COMPLETED and done is None:
            self.coordinator.async_act(
                actor, "task.done", {"id": task_id, "personId": self.person_id}
            )
        elif item.status == TodoItemStatus.NEEDS_ACTION and done is not None:
            self.coordinator.async_act(actor, "completion.remove", {"id": done.id})
