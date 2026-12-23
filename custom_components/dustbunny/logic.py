"""Pure functions: dates, cleanliness, the smart schedule and streaks.

Days are whole numbers (days since 1970-01-01, in Home Assistant's time zone),
which keeps daylight saving changes out of every calculation.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date, timedelta

EPOCH = date(1970, 1, 1)

LAST = 5

WILDCARD_EVERY = 10
WILDCARD_MAX = 5


def day_of(value: date) -> int:
    """Return the day number of a date."""
    return (date(value.year, value.month, value.day) - EPOCH).days


def date_of(day: int) -> date:
    """Return the date of a day number."""
    return EPOCH + timedelta(days=day)


def weekday(day: int) -> int:
    """Return the weekday, where Monday is 0 and Sunday is 6."""
    return (day + 3) % 7


@dataclass(frozen=True, slots=True)
class Vacation:
    """Time away, from start up to but not including end. Open when end is None."""

    start: int
    end: int | None


@dataclass(frozen=True, slots=True)
class Cleaner:
    """Someone who cleans, with an effort budget per weekday, Monday first."""

    id: int
    adult: bool
    capacity: tuple[int, ...]

    @property
    def largest(self) -> int:
        """Return the budget of their biggest day."""
        return max(self.capacity)


@dataclass(frozen=True, slots=True)
class Fixed:
    """A task's fixed day: a weekday, every week or only the nth of a month.

    `nth` runs from 1 to 4, and 5 is the last one. `start` is a day picked by hand
    for the next time.
    """

    weekday: int
    nth: int | None = None
    start: int | None = None

    @property
    def slack(self) -> int:
        """Return how many days early still counts for a fixed day."""
        return 3 if self.nth is None else 14

    def falls_on(self, day: int) -> bool:
        """Return if this is such a day."""
        if weekday(day) != self.weekday:
            return False
        if self.nth is None:
            return True
        if self.nth == LAST:
            return date_of(day + 7).month != date_of(day).month
        return (date_of(day).day + 6) // 7 == self.nth


@dataclass(frozen=True, slots=True)
class Once:
    """A task that is done only once: on a day, or as soon as there is room."""

    day: int | None = None


@dataclass(frozen=True, slots=True)
class Chore:
    """What the schedule needs to know about a task."""

    id: int
    effort: int
    every: int
    last: int
    last_by: int | None
    rotate: bool
    eligible: tuple[int, ...]
    when: Fixed | Once | None = None

    def belongs_on(self, day: int, status: Status) -> bool:
        """Return if this is the day somebody picked for it.

        Once that is missed, the same weekday in the weeks after it counts too.
        """
        if self.when is None or status.due_in > 0:
            return False
        if isinstance(self.when, Fixed):
            return status.due_in == 0 or weekday(day) == self.when.weekday
        if self.when.day is None:
            return False
        return status.due_in == 0 or weekday(day) == weekday(self.when.day)


@dataclass(frozen=True, slots=True)
class Pin:
    """A task put on a day by hand."""

    day: int
    task_id: int
    person_id: int


@dataclass(frozen=True, slots=True)
class Slot:
    """A task planned for someone on a day."""

    day: int
    task_id: int
    person_id: int
    pinned: bool


@dataclass(frozen=True, slots=True)
class Status:
    """How a task is doing on a given day."""

    elapsed: int
    ratio: float
    due_in: int
    clean: float


@dataclass(frozen=True, slots=True)
class Streak:
    """Someone's run of active days."""

    current: int
    best: int
    wildcards: int
    next_wildcard: int
    done_today: bool


def is_paused(vacations: Iterable[Vacation], day: int) -> bool:
    """Return if the day falls in a vacation."""
    return any(day >= v.start and (v.end is None or day < v.end) for v in vacations)


def paused_days(vacations: Iterable[Vacation], start: int, end: int) -> int:
    """Count vacation days in (start, end]. Overlaps are counted once."""
    cursor = start
    total = 0
    for vacation in sorted(vacations, key=lambda v: v.start):
        first = max(vacation.start, cursor + 1)
        last = end if vacation.end is None else min(vacation.end - 1, end)
        if last >= first:
            total += last - first + 1
            cursor = last
    return total


def next_fixed(
    fixed: Fixed, last: int, every: int, vacations: Iterable[Vacation] = ()
) -> int:
    """Return when a task with a fixed day is due after it was last done.

    Doing it a little early or late doesn't shift the rhythm: it counts for the
    nearest fixed day. A day in a vacation moves to the same weekday after it.
    """
    if fixed.start is not None and last < fixed.start - fixed.slack:
        day = fixed.start
    else:
        day = last + max(1, every - fixed.slack)
    day += (fixed.weekday - weekday(day)) % 7
    while not fixed.falls_on(day):
        day += 7
    ending = [v for v in vacations if v.end is not None]
    while is_paused(ending, day):
        day += 7
    return day


def task_status(
    last: int,
    every: int,
    day: int,
    vacations: Sequence[Vacation] = (),
    when: Fixed | Once | None = None,
) -> Status:
    """Work out how clean a task is.

    It is fully clean when just done, half clean on the day it is due, and at
    zero once it is a whole interval late. A task for once has no interval, so a
    week counts as one, and `last` is the day it was added.
    """
    if isinstance(when, Once):
        due = last if when.day is None else when.day
        late = day - due - paused_days(vacations, due, day)
        ratio = max(0.0, 1 + late / 7)
        return Status(max(0, day - last), ratio, -late, max(0.0, 1 - ratio / 2))
    if when:
        due = next_fixed(when, last, every, vacations)
        elapsed = max(0, day - last - paused_days(vacations, last, day))
        # Without a known end, the vacation can't have moved the day yet.
        ending = [v for v in vacations if v.end is not None]
        ratio = elapsed / max(1, due - last - paused_days(ending, last, due))
        late = day - due - paused_days(vacations, due, day)
        due_in = due - day if day < due else -late
        return Status(elapsed, ratio, due_in, max(0.0, 1 - ratio / 2))
    elapsed = max(0, day - last - paused_days(vacations, last, day))
    ratio = elapsed / every
    return Status(elapsed, ratio, every - elapsed, max(0.0, 1 - ratio / 2))


def room_clean(tasks: Iterable[tuple[int, float]]) -> float | None:
    """Average (effort, clean) pairs, where bigger chores weigh more."""
    pairs = list(tasks)
    weight = sum(effort for effort, _ in pairs)
    if not weight:
        return None
    return sum(effort * clean for effort, clean in pairs) / weight


def eligible_for(
    allowed: Sequence[int] | None, owners: Sequence[int], members: Sequence[Cleaner]
) -> tuple[int, ...]:
    """Return who may be given a task, in household order.

    A task's own list wins over the room's owners. If nobody on the task's list
    lives here any more it falls back to the adults, so that a chore kept away
    from a child never silently lands on that child.
    """
    if allowed:
        picked = tuple(m.id for m in members if m.id in allowed)
        return picked or tuple(m.id for m in members if m.adult)
    return tuple(m.id for m in members if m.id in owners) or tuple(
        m.id for m in members
    )


def next_in_turn(
    eligible: Sequence[int], last_by: int | None, members: Sequence[Cleaner]
) -> int | None:
    """Return whose turn it is, skipping people who never clean."""
    able = {m.id for m in members if m.id in eligible and m.largest > 0}
    if not able:
        return None
    # Find the turn in the full order, so someone who can't now doesn't reset it.
    at = eligible.index(last_by) if last_by in eligible else -1
    order = (eligible[(at + i) % len(eligible)] for i in range(1, len(eligible) + 1))
    return next(person for person in order if person in able)


def early_days(every: int) -> int:
    """Return how early a task may fill a quiet day: weekly 1, monthly 4, at most 7."""
    return min(7, every * 15 // 100)


def build_schedule(
    tasks: Sequence[Chore],
    members: Sequence[Cleaner],
    start: int,
    *,
    days: int = 1,
    vacations: Sequence[Vacation] = (),
    used: Mapping[int, int] | None = None,
    pins: Sequence[Pin] = (),
) -> list[Slot]:
    """Plan chores for a run of days.

    `used` is the effort already done on the first day. Each day takes due tasks
    first, most overdue (relative to their interval) first, and then fills
    leftover room with tasks that are nearly due. Within a day, a task goes to
    whoever has the most effort left.

    A task with a fixed day goes before all others on that day, even if the day
    is full, but never to someone whose day off it is. It is never early. The same
    goes for a task for once on its day, except that it is given to someone with a
    day off if nobody else can do it. It is planned only once. When such a day was
    missed, the task gets the same place on that weekday in the weeks after it.
    """
    used = used or {}
    slots: list[Slot] = []
    sim = {task.id: task for task in tasks}
    load = {m.id: 0 for m in members}
    largest = {m.id: m.largest for m in members}

    def cost(task: Chore, person: int) -> int:
        # A chore bigger than someone's biggest day would never fit, so it
        # fills that day instead.
        return min(task.effort, largest[person] or task.effort)

    for day in range(start, start + days):
        left = {
            m.id: m.capacity[weekday(day)] - (used.get(m.id, 0) if day == start else 0)
            for m in members
        }
        working = {m.id for m in members if m.capacity[weekday(day)] > 0}

        def give(
            task: Chore,
            person: int,
            pinned: bool,
            day: int = day,
            left: dict[int, int] = left,
        ) -> None:
            slots.append(Slot(day, task.id, person, pinned))
            if person in left:
                left[person] -= cost(task, person)
                load[person] += task.effort
            if isinstance(task.when, Once):
                del sim[task.id]
            else:
                sim[task.id] = replace(task, last=day, last_by=person)

        for pin in pins:
            if pin.day == day and pin.task_id in sim:
                give(sim[pin.task_id], pin.person_id, True)
        if is_paused(vacations, day):
            continue

        waiting = {pin.task_id for pin in pins if pin.day > day}
        statuses = [
            (task, task_status(task.last, task.every, day, vacations, task.when))
            for task in sim.values()
            if task.id not in waiting
        ]
        candidates = [
            (task, status, task.belongs_on(day, status))
            for task, status in statuses
            if (status.elapsed > 0 or isinstance(task.when, Once))
            and status.due_in <= (0 if task.when else early_days(task.every))
        ]
        candidates.sort(
            key=lambda c: (
                not c[2],
                c[1].due_in > 0,
                -c[1].ratio,
                -c[0].effort,
                c[0].id,
            )
        )
        for task, status, belongs in candidates:
            people: Sequence[int] = task.eligible
            if task.rotate:
                turn = next_in_turn(task.eligible, task.last_by, members)
                people = () if turn is None else (turn,)
            # Who may get it, however full their day is.
            anyway = working.intersection(people) if belongs else set()
            if not anyway and isinstance(task.when, Once) and belongs:
                # Not to make up for a day that was missed, though.
                anyway = set(people) if status.due_in == 0 else set()
            able = [
                person
                for person in people
                if person in anyway
                or (left.get(person, 0) > 0 and left[person] >= cost(task, person))
            ]
            if able:
                give(task, min(able, key=lambda p: (-left[p], load[p])), False)
    return slots


def streak(active: Iterable[int], missed: Iterable[int], today: int) -> Streak:
    """Replay a person's history.

    Any day with a finished chore adds to the streak. A day with planned chores
    where nothing got done uses up a wildcard, or else ends the streak. Days
    off, vacations and days with nothing planned don't count either way.
    Everyone starts with one wildcard and earns another every ten active days.
    """
    done = set(active)
    current = best = progress = 0
    wildcards = 1
    for day in sorted(done | set(missed)):
        if day > today:
            break
        if day in done:
            current += 1
            best = max(best, current)
            progress += 1
            if progress == WILDCARD_EVERY:
                progress = 0
                wildcards = min(WILDCARD_MAX, wildcards + 1)
        elif day < today and current:
            if wildcards:
                wildcards -= 1
            else:
                current = 0
    return Streak(current, best, wildcards, WILDCARD_EVERY - progress, today in done)
