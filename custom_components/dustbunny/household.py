"""Everything a household can do.

The data lives in memory. Each action checks who is asking, validates all input
and only then changes anything, so a refused request never leaves half a change.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta
import math
import re
from typing import Any

from . import logic
from .errors import ChoreError, Reason
from .models import Completion, Data, Home, Member, Person, Plan, Role, Room, Task

# Monday to Sunday: a little every day, and the real cleaning on Saturday.
DEFAULT_CAPACITY = [1, 1, 1, 1, 1, 6, 1]
# Today and a year after it, which is also how far ahead a chore can be planned.
HORIZON = 366
HISTORY_DAYS = 90
MAX_ROOMS = 100
MAX_TASKS = 60

_TIME = re.compile(r"([01]\d|2[0-3]):[0-5]\d")
_COLOR = re.compile(r"#[0-9a-fA-F]{6}")
# The first few of the choices in the app.
_FACES = ("🙂", "😎", "🤓", "🥳", "🦊", "🐻", "🐼", "🐸")
_COLORS = ("#2f9e8f", "#e2725b", "#e0a526", "#6a7fdb", "#c061a8", "#5fa04e")
# How long ago tasks in a new room were last done, as a share of their interval.
_CONDITIONS = {"clean": (0.0, 0.35), "ok": (0.35, 0.95), "dirty": (0.9, 1.6)}

type Args = Mapping[str, Any]


@dataclass(frozen=True, slots=True)
class Actor:
    """Who is asking, and in which home.

    `person` is None for Home Assistant itself, such as an automation, which may
    do what an adult may. `real` is the person whose account it is; it differs
    from `person` while a parent's device shows a child's profile.
    """

    home: Home
    person: Person | None
    adult: bool
    real: Person | None = None
    device: str | None = None

    @property
    def person_id(self) -> int | None:
        """Return the id of the person."""
        return self.person.id if self.person else None

    @property
    def borrowed(self) -> bool:
        """Return if a parent's device is showing a child's profile."""
        return self.real is not None and self.real is not self.person


@dataclass(frozen=True, slots=True)
class Notice:
    """A message for one person. Its words are in the translations, under the key."""

    key: str
    placeholders: dict[str, str]
    path: str
    tag: str
    home_id: int
    done_task: int | None = None
    approve: int | None = None


@dataclass(frozen=True, slots=True)
class Activity:
    """Something that happened to a chore."""

    home_id: int
    kind: str
    completion: Completion


@dataclass(frozen=True, slots=True)
class TaskView:
    """A task with everything worked out."""

    task: Task
    room: Room
    eligible: tuple[int, ...]
    last: int
    last_done: int | None
    last_by: int | None
    pending_day: int | None
    next: int | None
    status: logic.Status


@dataclass(frozen=True, slots=True)
class RoomView:
    """A room and how clean it is."""

    room: Room
    clean: float | None
    due: int


@dataclass(frozen=True, slots=True)
class PlanRow:
    """A chore on the schedule."""

    day: int
    task_id: int
    person_id: int
    manual: bool
    time: str | None


@dataclass(frozen=True, slots=True)
class PersonView:
    """How someone is doing in a home."""

    member: Member
    person: Person
    week_points: int
    streak: logic.Streak


@dataclass(frozen=True, slots=True)
class HomeView:
    """Everything about a home, worked out for one moment."""

    home: Home
    today: int
    paused: bool
    vacation: logic.Vacation | None
    clean: float | None
    people: dict[int, PersonView]
    tasks: dict[int, TaskView]
    rooms: dict[int, RoomView]
    schedule: tuple[PlanRow, ...]
    done_today: dict[int, Completion]
    pending: int

    @property
    def open_today(self) -> list[PlanRow]:
        """Return today's chores that nobody finished yet."""
        return [
            row
            for row in self.schedule
            if row.day == self.today and row.task_id not in self.done_today
        ]


def _days_by_key() -> defaultdict[tuple[int, int], set[int]]:
    return defaultdict(set)


def _points_by_day() -> defaultdict[int, defaultdict[int, Counter[int]]]:
    return defaultdict(lambda: defaultdict(Counter))


@dataclass(slots=True)
class _Log:
    """Facts drawn from the completions, gathered in one pass after each change."""

    done_day: dict[int, int] = field(default_factory=dict)
    pending_day: dict[int, int] = field(default_factory=dict)
    # Task: (day, completion, person) of the last time somebody did it.
    last: dict[int, tuple[int, int, int]] = field(default_factory=dict)
    # (task, day): the completion.
    on: dict[tuple[int, int], Completion] = field(default_factory=dict)
    # (home, person): their active days.
    active: defaultdict[tuple[int, int], set[int]] = field(default_factory=_days_by_key)
    # Home, day, person: points.
    points: defaultdict[int, defaultdict[int, Counter[int]]] = field(
        default_factory=_points_by_day
    )


# ---------- input checks ----------
def _id(value: Any) -> int:
    """Return an id from the app, or 0, which nothing has."""
    return value if isinstance(value, int) else 0


def _text(value: Any, longest: int, label: str) -> str:
    text = value.strip() if isinstance(value, str) else ""
    if not text:
        raise ChoreError(f"{label}_empty")
    if len(text) > longest:
        raise ChoreError(f"{label}_too_long", max=longest)
    return text


def _whole(value: Any, low: int, high: int, label: str) -> int:
    if (
        not isinstance(value, int)
        or isinstance(value, bool)
        or not low <= value <= high
    ):
        raise ChoreError(f"{label}_range", min=low, max=high)
    return value


def _clock(value: Any) -> str | None:
    if value is None or value == "":
        return None
    if not isinstance(value, str) or not _TIME.fullmatch(value):
        raise ChoreError("time_invalid")
    return value


def _emoji(value: Any, fallback: str) -> str:
    return value.strip()[:8] if isinstance(value, str) and value.strip() else fallback


def _text_or_none(value: Any, limit: int) -> str | None:
    return value[:limit] if isinstance(value, str) and value else None


def _color(value: Any, fallback: str) -> str:
    return value if isinstance(value, str) and _COLOR.fullmatch(value) else fallback


def _unused(options: tuple[str, ...], taken: list[str]) -> str:
    """Return the first option nobody has, so people are easy to tell apart."""
    return next((o for o in options if o not in taken), options[0])


def _capacity(value: Any) -> list[int]:
    if not isinstance(value, list) or len(value) != 7:
        raise ChoreError("capacity_invalid")
    return [_whole(v, 0, 15, "capacity") for v in value]


def _list(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []


def _later(first: int, second: int | None) -> int:
    return first if second is None else max(first, second)


class Household:
    """All homes, their people and their chores."""

    def __init__(
        self,
        data: Data,
        now: Callable[[], datetime],
        notify: Callable[[int, Notice], None] = lambda person, notice: None,
        announce: Callable[[Activity], None] = lambda activity: None,
    ) -> None:
        """Initialize the household."""
        self.data = data
        self._now = now
        self._notify = notify
        self._announce = announce
        self._cached_log: _Log | None = None

    @property
    def today(self) -> int:
        """Return today's day number."""
        return logic.day_of(self._now())

    # ---------- reading ----------
    @property
    def _log(self) -> _Log:
        if self._cached_log is not None:
            return self._cached_log
        log = _Log()
        for c in self.data.completions.values():
            if c.task_id is not None:
                log.on[c.task_id, c.day] = c
                days = log.pending_day if c.pending else log.done_day
                days[c.task_id] = max(days.get(c.task_id, c.day), c.day)
                if c.person_id is not None:
                    latest = (c.day, c.id, c.person_id)
                    log.last[c.task_id] = max(log.last.get(c.task_id, latest), latest)
            if c.person_id is not None and not c.pending:
                log.active[c.home_id, c.person_id].add(c.day)
                log.points[c.home_id][c.day][c.person_id] += c.points
        self._cached_log = log
        return log

    def members_of(self, home_id: int) -> list[Member]:
        """Return the members of a home, in the order they joined."""
        return [m for m in self.data.members if m.home_id == home_id]

    def member(self, home_id: int, person_id: int | None) -> Member | None:
        """Return someone's membership of a home."""
        return next(
            (m for m in self.members_of(home_id) if m.person_id == person_id), None
        )

    def homes_of(self, person_id: int) -> list[Home]:
        """Return the homes someone belongs to."""
        ids = {m.home_id for m in self.data.members if m.person_id == person_id}
        return [home for home in self.data.homes.values() if home.id in ids]

    def person_of_user(self, user_id: str) -> Person | None:
        """Return the person linked to a Home Assistant user, if they have a home."""
        return next(
            (
                person
                for person in self.data.people.values()
                if person.user_id == user_id and self.homes_of(person.id)
            ),
            None,
        )

    @staticmethod
    def _vacations(home: Home) -> list[logic.Vacation]:
        return [logic.Vacation(start or 0, end) for start, end in home.vacations]

    def _cleaners(self, home_id: int) -> list[logic.Cleaner]:
        return [
            logic.Cleaner(m.person_id, m.adult, tuple(m.capacity))
            for m in self.members_of(home_id)
        ]

    def _tasks_in(self, home_id: int) -> list[tuple[Task, Room]]:
        rooms = {r.id: r for r in self.data.rooms.values() if r.home_id == home_id}
        return [
            (task, rooms[task.room_id])
            for task in self.data.tasks.values()
            if task.room_id in rooms and not self._finished(task)
        ]

    def _finished(self, task: Task, days: int = 0) -> bool:
        """Return if a task for once was done before today, or longer ago.

        It stays in storage for a while, so that it comes back when that is undone.
        """
        done = self._log.done_day.get(task.id)
        return task.once and done is not None and done < self.today - days

    def _task_views(self, home: Home) -> dict[int, TaskView]:
        log = self._log
        today = self.today
        cleaners = self._cleaners(home.id)
        vacations = self._vacations(home)
        views = {}
        for task, room in self._tasks_in(home.id):
            done = log.done_day.get(task.id)
            last = task.base_day if task.once else _later(task.base_day, done)
            last_by = log.last[task.id][2] if task.id in log.last else None
            eligible = logic.eligible_for(task.allowed, room.owners, cleaners)
            turn = (
                logic.next_in_turn(eligible, last_by, cleaners) if task.rotate else None
            )
            views[task.id] = TaskView(
                task=task,
                room=room,
                eligible=eligible,
                last=last,
                last_done=done,
                last_by=last_by,
                pending_day=log.pending_day.get(task.id),
                next=turn,
                status=logic.task_status(
                    last, task.every, today, vacations, self._when(task)
                ),
            )
        return views

    @staticmethod
    def _when(task: Task) -> logic.Fixed | logic.Once | None:
        if task.once:
            return logic.Once(task.start)
        if task.weekday is None:
            return None
        return logic.Fixed(task.weekday, task.nth, task.start)

    def _chore(self, view: TaskView) -> logic.Chore:
        return logic.Chore(
            id=view.task.id,
            effort=view.task.effort,
            every=view.task.every,
            # Work waiting for a parent counts as done, so it isn't handed out again.
            last=_later(view.last, view.pending_day),
            last_by=view.last_by,
            rotate=view.task.rotate,
            eligible=view.eligible,
            when=self._when(view.task),
        )

    def _chores(self, views: Iterable[TaskView]) -> list[logic.Chore]:
        """Return what can be planned: not what was for once and is done."""
        return [
            self._chore(view)
            for view in views
            if not view.task.once
            or (view.last_done is None and view.pending_day is None)
        ]

    def _plans(self, home_id: int) -> list[Plan]:
        return [
            p for p in self.data.plan if p.home_id == home_id and p.covered_by is None
        ]

    def _planned(self, task_id: int, day: int) -> Plan | None:
        return next(
            (
                p
                for p in self.data.plan
                if p.task_id == task_id and p.day == day and p.covered_by is None
            ),
            None,
        )

    def _cover(self, home: Home, task: Task, completion: Completion) -> None:
        """Set aside what wasn't needed, now that it turns out to be done before."""
        vacations = self._vacations(home)
        when = self._when(task)
        for p in self._plans(home.id):
            if (
                p.task_id == task.id
                and completion.day < p.day <= self.today
                and (task.id, p.day) not in self._log.on
                and (
                    task.once
                    or logic.task_status(
                        completion.day, task.every, p.day, vacations, when
                    ).due_in
                    > 0
                )
            ):
                p.covered_by = completion.id

    def _uncover(self, completion: Completion) -> None:
        """Bring back what this completion had made unnecessary."""
        covered = [p for p in self.data.plan if p.covered_by == completion.id]
        for p in covered:
            if self._planned(p.task_id, p.day):
                self.data.plan.remove(p)
            else:
                p.covered_by = None

    def _put_back(self, home: Home, completion: Completion) -> bool:
        """Put work that wasn't good enough on today's list of who did it.

        Returns if it is on the list. It isn't if somebody did it in the meantime,
        on vacation, or if it is no longer a chore for this person.
        """
        self.plan_today(home)
        today = self.today
        task_id, person_id = completion.task_id or 0, completion.person_id
        view = self._task_views(home).get(task_id)
        if (
            view is None
            or person_id not in view.eligible
            or logic.is_paused(self._vacations(home), today)
            or max(view.last_done or 0, view.pending_day or 0) >= completion.day
        ):
            return False
        if not self._planned(task_id, today):
            # As if by hand, so that a new list for today doesn't drop it.
            self.data.plan.append(Plan(home.id, today, task_id, person_id, manual=True))
            view.task.skipped = None
        return True

    def plan_today(self, home: Home, *, fresh: bool = False) -> bool:
        """Fix today's list, so it stays put while people tick things off.

        `fresh` rebuilds the automatic part, after a change to chores, people or
        availability. Returns if anything was planned.
        """
        today = self.today
        if home.planned_day == today and not fresh:
            return False
        if home.planned_day != today:
            for task in list(self.data.tasks.values()):
                if self._finished(task, HISTORY_DAYS):
                    self._drop_task(task.id)
        done = {task_id for task_id, day in self._log.on if day == today}
        before = {p.task_id: p for p in self._plans(home.id) if p.day == today}
        self.data.plan = [
            p
            for p in self.data.plan
            if p.home_id != home.id
            or p.day != today
            or p.manual
            or p.task_id in done
            or p.covered_by is not None
        ]
        used: Counter[int] = Counter()
        for c in self.data.completions.values():
            if c.home_id == home.id and c.day == today and c.person_id is not None:
                used[c.person_id] += c.points
        plans = self._plans(home.id)
        slots = logic.build_schedule(
            self._chores(
                view
                for view in self._task_views(home).values()
                if view.task.skipped != today
            ),
            self._cleaners(home.id),
            today,
            vacations=self._vacations(home),
            used=used,
            pins=[
                logic.Pin(p.day, p.task_id, p.person_id)
                for p in plans
                if p.manual
                and p.day >= today
                and not (p.day == today and p.task_id in done)
            ],
        )
        kept = {p.task_id for p in plans if p.day == today}
        for slot in slots:
            if slot.pinned or slot.task_id in kept:
                continue
            row = Plan(home.id, today, slot.task_id, slot.person_id)
            old = before.get(slot.task_id)
            if old and old.person_id == slot.person_id:
                row.time, row.reminded = old.time, old.reminded
            self.data.plan.append(row)
        home.planned_day = today
        return True

    def _forecast(self, home: Home, tasks: dict[int, TaskView]) -> tuple[PlanRow, ...]:
        """Return today's list and the days after, assuming today's list gets done."""
        today = self.today
        plans = [
            p for p in self._plans(home.id) if p.day >= today and p.task_id in tasks
        ]
        current = [p for p in plans if p.day == today]
        pins = {(p.task_id, p.day): p for p in plans if p.manual and p.day > today}
        planned = {p.task_id: p.person_id for p in current}
        chores = []
        for chore in self._chores(tasks.values()):
            if chore.id in planned:
                if isinstance(chore.when, logic.Once):
                    continue
                chores.append(replace(chore, last=today, last_by=planned[chore.id]))
            else:
                chores.append(chore)
        ahead = logic.build_schedule(
            chores,
            self._cleaners(home.id),
            today + 1,
            days=HORIZON - 1,
            vacations=self._vacations(home),
            pins=[logic.Pin(p.day, p.task_id, p.person_id) for p in pins.values()],
        )
        rows = [
            PlanRow(p.day, p.task_id, p.person_id, p.manual, p.time) for p in current
        ]
        for slot in ahead:
            pin = pins.get((slot.task_id, slot.day))
            time = pin.time if pin else None
            rows.append(
                PlanRow(slot.day, slot.task_id, slot.person_id, slot.pinned, time)
            )
        return tuple(rows)

    @staticmethod
    def _clean(views: Iterable[TaskView]) -> float | None:
        """Return how clean it is. A task for once says nothing about that."""
        return logic.room_clean(
            (v.task.effort, v.status.clean) for v in views if not v.task.once
        )

    def _streak(self, home_id: int, person_id: int) -> logic.Streak:
        log = self._log
        today = self.today
        # A planned chore that somebody else did in the meantime is not a missed day.
        missed = {
            p.day
            for p in self._plans(home_id)
            if p.person_id == person_id
            and p.day < today
            and (p.task_id, p.day) not in log.on
        }
        return logic.streak(log.active[home_id, person_id], missed, today)

    def _points(self, home_id: int, first: int, last: int) -> dict[int, int]:
        total: Counter[int] = Counter()
        for day, points in self._log.points[home_id].items():
            if first <= day <= last:
                total.update(points)
        return dict(total)

    def view(self, home: Home) -> HomeView:
        """Work out everything about a home."""
        self.plan_today(home)
        today = self.today
        tasks = self._task_views(home)
        vacations = self._vacations(home)
        week = self._points(home.id, today - logic.weekday(today), today)
        rooms = {}
        for room in self.data.rooms.values():
            if room.home_id != home.id:
                continue
            own = [v for v in tasks.values() if v.task.room_id == room.id]
            rooms[room.id] = RoomView(
                room=room,
                clean=self._clean(own),
                due=sum(
                    v.status.due_in <= 0
                    and v.pending_day is None
                    and not (v.task.once and v.last_done is not None)
                    for v in own
                ),
            )
        return HomeView(
            home=home,
            today=today,
            paused=logic.is_paused(vacations, today),
            vacation=next(
                (v for v in vacations if v.end is None or v.end > today), None
            ),
            clean=self._clean(tasks.values()),
            people={
                m.person_id: PersonView(
                    member=m,
                    person=self.data.people[m.person_id],
                    week_points=week.get(m.person_id, 0),
                    streak=self._streak(home.id, m.person_id),
                )
                for m in self.members_of(home.id)
            },
            tasks=tasks,
            rooms=rooms,
            schedule=self._forecast(home, tasks),
            done_today={
                task_id: completion
                for (task_id, day), completion in self._log.on.items()
                if day == today and task_id in tasks
            },
            pending=sum(
                c.pending and c.home_id == home.id
                for c in self.data.completions.values()
            ),
        )

    def state(self, actor: Actor, view: HomeView) -> dict[str, Any]:
        """Return everything the app shows, for the person asking."""
        assert actor.person
        assert actor.real
        home = view.home
        today = view.today
        me = view.people[actor.person.id]
        week = today - logic.weekday(today)
        month = today - self._now().day + 1
        log = [c for c in self.data.completions.values() if c.home_id == home.id]
        history = [c for c in log if c.day >= today - HISTORY_DAYS or c.pending]
        history.sort(key=lambda c: (c.day, c.at, c.id), reverse=True)
        # People who left still appear by name in the history.
        known = {*view.people, *(c.person_id for c in log)}
        return {
            "today": today,
            "lastDay": today + HORIZON - 1,
            "me": {
                "id": me.person.id,
                "realId": actor.real.id,
                "role": me.member.role,
                "hasPin": actor.real.pin_hash is not None,
                "streak": {
                    "current": me.streak.current,
                    "best": me.streak.best,
                    "wildcards": me.streak.wildcards,
                    "nextWildcard": me.streak.next_wildcard,
                    "doneToday": me.streak.done_today,
                },
            },
            "homes": [
                {"id": h.id, "name": h.name, "emoji": h.emoji}
                for h in self.homes_of(me.person.id)
            ],
            "home": {
                "id": home.id,
                "name": home.name,
                "emoji": home.emoji,
                "vacation": view.vacation
                and {"start": view.vacation.start, "end": view.vacation.end},
                "paused": view.paused,
                "clean": view.clean,
            },
            "people": {
                p.id: {"id": p.id, "name": p.name, "emoji": p.emoji, "color": p.color}
                for p in self.data.people.values()
                if p.id in known
            },
            "members": [
                {
                    "id": v.person.id,
                    "name": v.person.name,
                    "emoji": v.person.emoji,
                    "color": v.person.color,
                    "role": v.member.role,
                    "needsApproval": v.member.needs_approval,
                    "capacity": v.member.capacity,
                    "remindAt": v.member.remind_at,
                    "userId": v.person.user_id if actor.adult else None,
                }
                for v in view.people.values()
            ],
            "tasks": [
                {
                    "id": v.task.id,
                    "roomId": v.task.room_id,
                    "name": v.task.name,
                    "effort": v.task.effort,
                    "every": v.task.every,
                    "weekday": v.task.weekday,
                    "nth": v.task.nth,
                    "start": v.task.start,
                    "once": v.task.once,
                    "notes": v.task.notes,
                    "allowed": v.task.allowed or None,
                    "rotate": v.task.rotate,
                    "eligible": v.eligible,
                    "last": v.last,
                    "lastDone": v.last_done,
                    "lastBy": v.last_by,
                    "pendingDay": v.pending_day,
                    "next": v.next,
                    "elapsed": v.status.elapsed,
                    "ratio": v.status.ratio,
                    "dueIn": v.status.due_in,
                    "clean": v.status.clean,
                }
                for v in view.tasks.values()
            ],
            "rooms": [
                {
                    "id": v.room.id,
                    "name": v.room.name,
                    "emoji": v.room.emoji,
                    "owners": v.room.owners,
                    "areaId": v.room.area_id,
                    "clean": v.clean,
                }
                for v in view.rooms.values()
            ],
            "schedule": [
                {
                    "day": r.day,
                    "taskId": r.task_id,
                    "personId": r.person_id,
                    "manual": r.manual,
                    "time": r.time,
                }
                for r in view.schedule
            ],
            "history": [
                {
                    "id": c.id,
                    "taskId": c.task_id,
                    "task": c.task_name,
                    "room": c.room_name,
                    "personId": c.person_id,
                    "day": c.day,
                    "at": c.at,
                    "points": c.points,
                    "status": "pending" if c.pending else "approved",
                }
                for c in history
            ],
            "board": {
                "week": self._points(home.id, week, today),
                "lastWeek": self._points(home.id, week - 7, week - 1),
                "month": self._points(home.id, month, today),
                "all": self._points(home.id, 0, today),
            },
        }

    # ---------- who is asking ----------
    def actor_for_user(
        self, user_id: str, home_id: int | None = None, device: str | None = None
    ) -> Actor | None:
        """Return who a Home Assistant user is here. None if they have no home."""
        real = self.person_of_user(user_id)
        if real is None:
            return None
        shown = self.data.people.get(self.data.profiles.get(device or "", 0))
        return self.actor_for_person(shown or real, home_id, real=real, device=device)

    def actor_for_person(
        self,
        person: Person,
        home_id: int | None = None,
        *,
        real: Person | None = None,
        device: str | None = None,
    ) -> Actor | None:
        """Return the person acting in the home, or in their first home."""
        homes = self.homes_of(person.id)
        if not homes:
            return None
        home = next((h for h in homes if h.id == home_id), homes[0])
        member = self.member(home.id, person.id)
        return Actor(
            home, person, bool(member and member.adult), real or person, device
        )

    # ---------- helpers for actions ----------
    @staticmethod
    def _adult_only(actor: Actor) -> None:
        if not actor.adult:
            raise ChoreError("adult_only", Reason.FORBIDDEN)

    @staticmethod
    def _own_profile(actor: Actor) -> None:
        if actor.borrowed:
            raise ChoreError("switch_back_first", Reason.FORBIDDEN)

    def _room(self, actor: Actor, room_id: Any) -> Room:
        room = self.data.rooms.get(_id(room_id))
        if room is None or room.home_id != actor.home.id:
            raise ChoreError("room_gone", Reason.NOT_FOUND)
        return room

    def _task(self, actor: Actor, task_id: Any) -> tuple[Task, Room]:
        task = self.data.tasks.get(_id(task_id))
        if task is None or self.data.rooms[task.room_id].home_id != actor.home.id:
            raise ChoreError("task_gone", Reason.NOT_FOUND)
        return task, self.data.rooms[task.room_id]

    def _member(self, actor: Actor, person_id: Any) -> Member:
        member = self.member(actor.home.id, _id(person_id))
        if member is None:
            raise ChoreError("person_gone", Reason.NOT_FOUND)
        return member

    def _member_ids(self, actor: Actor, ids: Any) -> list[int]:
        wanted = _list(ids)
        return [
            m.person_id for m in self.members_of(actor.home.id) if m.person_id in wanted
        ]

    def _adults(self, home_id: int) -> list[Member]:
        return [m for m in self.members_of(home_id) if m.adult]

    def _keep_an_adult(self, member: Member) -> None:
        if member.adult and len(self._adults(member.home_id)) < 2:
            raise ChoreError("needs_adult")

    def _add_member(
        self, home_id: int, person_id: int, role: Role, needs_approval: bool
    ) -> None:
        self.data.members.append(
            Member(
                home_id,
                person_id,
                role,
                list(DEFAULT_CAPACITY),
                needs_approval=needs_approval,
            )
        )

    def add_home(self, name: Any, emoji: Any = None) -> Home:
        """Add a home without people."""
        name = _text(name, 40, "home_name")
        home = Home(self.data.new_id(), name, _emoji(emoji, "🏠"))
        self.data.homes[home.id] = home
        return home

    def add_person(
        self,
        home: Home,
        name: Any,
        *,
        role: Role = Role.ADULT,
        needs_approval: bool = False,
        emoji: Any = None,
        color: Any = None,
        user_id: str | None = None,
    ) -> Person:
        """Add a new person to a home."""
        name = _text(name, 30, "name")
        others = [self.data.people[m.person_id] for m in self.members_of(home.id)]
        free_emoji = _unused(_FACES, [p.emoji for p in others])
        free_color = _unused(_COLORS, [p.color for p in others])
        person = Person(
            id=self.data.new_id(),
            name=name,
            emoji=_emoji(emoji, free_emoji),
            color=_color(color, free_color),
            user_id=user_id,
        )
        self.data.people[person.id] = person
        self._add_member(home.id, person.id, role, needs_approval)
        return person

    def _parse_task(self, actor: Actor, args: Any) -> dict[str, Any]:
        if not isinstance(args, Mapping):
            raise ChoreError("task_name_empty")
        weekday, nth, start = args.get("weekday"), args.get("nth"), args.get("start")
        once = bool(args.get("once"))
        if once:
            weekday = nth = None
        elif weekday is None:
            nth = start = None
        else:
            _whole(weekday, 0, 6, "weekday")
            if nth is not None:
                _whole(nth, 1, logic.LAST, "nth")
        if start is not None:
            _whole(start, 0, self.today + 730, "start")
        return {
            "name": _text(args.get("name"), 60, "task_name"),
            "effort": _whole(args.get("effort"), 1, 3, "effort"),
            "every": 7 if once else _whole(args.get("every"), 1, 730, "every"),
            "allowed": self._member_ids(actor, args.get("allowed")),
            "rotate": bool(args.get("rotate")) and not once,
            "notes": str(args.get("notes") or "")[:500],
            "weekday": weekday,
            "nth": nth,
            "start": start,
            "once": once,
        }

    def _new_task(
        self, room: Room, values: dict[str, Any], index: int, condition: str
    ) -> None:
        """Add a task, spreading starting points so not all are due the same day."""
        low, high = _CONDITIONS.get(condition, _CONDITIONS["ok"])
        share = low + (high - low) * ((0.5 + index * 0.618) % 1)
        base_day = self.today - math.floor(share * values["every"] + 0.5)
        if values["weekday"] is not None:
            # Its first time is the first such day from now on, not an earlier one.
            values = {**values, "start": max(values["start"] or 0, self.today)}
        if values["once"]:
            base_day = self.today
        task = Task(id=self.data.new_id(), room_id=room.id, base_day=base_day, **values)
        self._make_room_for_start(task)
        self.data.tasks[task.id] = task

    def _make_room_for_start(self, task: Task) -> None:
        """Keep a made-up starting point from counting as the first time."""
        when = self._when(task)
        if isinstance(when, logic.Fixed) and when.start is not None:
            task.base_day = min(task.base_day, when.start - when.slack - 1)

    def _drop_task(self, task_id: int) -> None:
        del self.data.tasks[task_id]
        self._let_go(task_id)

    def _let_go(self, task_id: int) -> None:
        """Cut a task loose from its plans and its history, which stays."""
        self.data.plan = [p for p in self.data.plan if p.task_id != task_id]
        for completion in self.data.completions.values():
            if completion.task_id == task_id:
                completion.task_id = None
        self._cached_log = None

    def _drop_room(self, room_id: int) -> None:
        for task in list(self.data.tasks.values()):
            if task.room_id == room_id:
                self._drop_task(task.id)
        del self.data.rooms[room_id]

    # ---------- actions ----------
    def act(self, actor: Actor, name: str, args: Args | None = None) -> dict[str, Any]:
        """Carry out an action from the app."""
        action = _ACTIONS.get(name)
        if action is None:
            raise ChoreError("unknown_action", Reason.NOT_FOUND)
        try:
            return action(self, actor, args or {}) or {}
        finally:
            self._cached_log = None

    def _home_create(self, actor: Actor, args: Args) -> dict[str, Any]:
        self._own_profile(actor)
        self._adult_only(actor)
        assert actor.person
        home = self.add_home(args.get("name"), args.get("emoji") or "🏡")
        self._add_member(home.id, actor.person.id, Role.ADULT, False)
        return {"homeId": home.id}

    def _home_update(self, actor: Actor, args: Args) -> None:
        self._adult_only(actor)
        home = actor.home
        home.name = _text(args.get("name"), 40, "home_name")
        home.emoji = _emoji(args.get("emoji"), home.emoji)

    def _home_delete(self, actor: Actor, args: Args) -> None:
        self._adult_only(actor)
        home_id = actor.home.id
        if len(self.homes_of(actor.person_id or 0)) < 2:
            raise ChoreError("only_home")
        if any(len(self.homes_of(m.person_id)) < 2 for m in self.members_of(home_id)):
            raise ChoreError("home_has_people")
        for room in list(self.data.rooms.values()):
            if room.home_id == home_id:
                self._drop_room(room.id)
        data = self.data
        data.members = [m for m in data.members if m.home_id != home_id]
        data.plan = [p for p in data.plan if p.home_id != home_id]
        data.completions = {
            key: c for key, c in data.completions.items() if c.home_id != home_id
        }
        del data.homes[home_id]

    def _vacation_start(self, actor: Actor, args: Args) -> None:
        self._adult_only(actor)
        today = self.today
        start, end = args.get("start"), args.get("end")
        start = today if start is None else _whole(start, today, today + 730, "start")
        if end is not None:
            end = _whole(end, start + 1, today + 1460, "end")
        home = actor.home
        self._end_vacation(home)
        home.vacations.append([start, end])
        self.plan_today(home, fresh=True)

    def _vacation_stop(self, actor: Actor, args: Args) -> None:
        self._adult_only(actor)
        self._end_vacation(actor.home)
        self.plan_today(actor.home, fresh=True)

    def _end_vacation(self, home: Home) -> None:
        """End vacation today. The days away so far keep counting as such."""
        today = self.today
        home.vacations = [
            [start, today if end is None or end > today else end]
            for start, end in home.vacations
            if start is not None and start < today
        ]

    def _rooms_add(self, actor: Actor, args: Args) -> dict[str, Any]:
        self._adult_only(actor)
        parsed = []
        for row in (_list(args.get("rooms")) or [args])[:MAX_ROOMS]:
            if not isinstance(row, Mapping):
                raise ChoreError("room_name_empty")
            name = _text(row.get("name"), 40, "room_name")
            tasks = [
                self._parse_task(actor, task)
                for task in _list(row.get("tasks"))[:MAX_TASKS]
            ]
            parsed.append((row, name, tasks))
        ids = []
        for row, name, tasks in parsed:
            room = Room(
                id=self.data.new_id(),
                home_id=actor.home.id,
                name=name,
                emoji=_emoji(row.get("emoji"), "🚪"),
                owners=self._member_ids(actor, row.get("owners")),
                area_id=_text_or_none(row.get("areaId"), 255),
            )
            self.data.rooms[room.id] = room
            ids.append(room.id)
            for index, values in enumerate(tasks):
                self._new_task(room, values, index, str(row.get("condition")))
        self.plan_today(actor.home, fresh=True)
        return {"roomId": ids[0]}

    def _room_update(self, actor: Actor, args: Args) -> None:
        self._adult_only(actor)
        room = self._room(actor, args.get("id"))
        room.name = _text(args.get("name"), 40, "room_name")
        room.emoji = _emoji(args.get("emoji"), room.emoji)
        room.owners = self._member_ids(actor, args.get("owners"))
        self.plan_today(actor.home, fresh=True)

    def _room_delete(self, actor: Actor, args: Args) -> None:
        self._adult_only(actor)
        self._drop_room(self._room(actor, args.get("id")).id)
        self.plan_today(actor.home, fresh=True)

    def _tasks_save(self, actor: Actor, args: Args) -> None:
        self._adult_only(actor)
        room = self._room(actor, args.get("roomId"))
        parsed = []
        for row in (_list(args.get("tasks")) or [args])[:MAX_TASKS]:
            values = self._parse_task(actor, row)
            task_id = row.get("id")
            task = None if task_id is None else self._task(actor, task_id)[0]
            parsed.append((task, values))
        for index, (task, values) in enumerate(parsed):
            if task is None:
                self._new_task(room, values, index, "ok")
                continue
            task.room_id = room.id
            before = (task.every, self._when(task))
            if values["once"] and not task.once:
                # What was done before doesn't count for the one time left to do.
                self._let_go(task.id)
                task.base_day = self.today
            for key, value in values.items():
                setattr(task, key, value)
            if (task.every, self._when(task)) != before:
                task.skipped = None
            self._make_room_for_start(task)
        self.plan_today(actor.home, fresh=True)

    def _task_delete(self, actor: Actor, args: Args) -> None:
        self._adult_only(actor)
        self._drop_task(self._task(actor, args.get("id"))[0].id)
        self.plan_today(actor.home, fresh=True)

    def _may_do(self, actor: Actor, task: Task, person_id: int) -> bool:
        view = self._task_views(actor.home).get(task.id)
        return view is not None and person_id in view.eligible

    def _task_done(self, actor: Actor, args: Args) -> dict[str, Any]:
        task, room = self._task(actor, args.get("id"))
        person_id = args.get("personId", actor.person_id)
        who = None if person_id is None else self._member(actor, person_id)
        if person_id != actor.person_id:
            self._adult_only(actor)
        if self._finished(task):
            raise ChoreError("already_done", Reason.CONFLICT)
        if not actor.adult and who and not self._may_do(actor, task, who.person_id):
            raise ChoreError("not_your_chore", Reason.FORBIDDEN)
        today = self.today
        day = args.get("day")
        if day is None:
            day = today
        _whole(day, today - (60 if actor.adult else 0), today, "day")
        log = self._log
        if (task.id, day) in log.on or (
            task.once and (task.id in log.done_day or task.id in log.pending_day)
        ):
            raise ChoreError("already_done", Reason.CONFLICT)
        # An adult ticking a chore off for a child has seen the result, so it
        # needs no second look. An automation has not.
        seen = actor.adult and actor.person is not None
        pending = bool(who and who.needs_approval and not seen)
        completion = Completion(
            id=self.data.new_id(),
            home_id=actor.home.id,
            task_id=task.id,
            task_name=task.name,
            room_name=room.name,
            person_id=who.person_id if who else None,
            day=day,
            at=int(self._now().timestamp() * 1000),
            points=task.effort,
            pending=pending,
        )
        self.data.completions[completion.id] = completion
        self._cached_log = None
        if day < today:
            self._cover(actor.home, task, completion)
        if day == today or task.once:
            self.data.plan = [
                p
                for p in self.data.plan
                if p.task_id != task.id or p.day <= day or p.day < today
            ]
        if pending and who:
            name = self.data.people[who.person_id].name
            for adult in self._adults(actor.home.id):
                self._notify(
                    adult.person_id,
                    Notice(
                        key="approve",
                        placeholders={
                            "person": name,
                            "task": task.name,
                            "room": room.name,
                        },
                        path="household",
                        tag=f"approve-{completion.id}",
                        home_id=actor.home.id,
                        approve=completion.id,
                    ),
                )
        kind = "needs_approval" if pending else "completed"
        self._announce(Activity(actor.home.id, kind, completion))
        return {
            "completionId": completion.id,
            "pending": pending,
            "points": task.effort,
        }

    def _completion_approve(self, actor: Actor, args: Args) -> None:
        self._adult_only(actor)
        for completion_id in _list(args.get("ids")) or [args.get("id")]:
            row = self.data.completions.get(_id(completion_id))
            if row is None or row.home_id != actor.home.id or not row.pending:
                continue
            row.pending = False
            if row.person_id is not None:
                self._notify(
                    row.person_id,
                    Notice(
                        key="approved",
                        placeholders={
                            "task": row.task_name,
                            "points": str(row.points),
                        },
                        path="today",
                        tag=f"approved-{row.id}",
                        home_id=actor.home.id,
                    ),
                )
            self._announce(Activity(actor.home.id, "approved", row))

    def _completion_remove(self, actor: Actor, args: Args) -> None:
        row = self.data.completions.get(_id(args.get("id")))
        if row is None or row.home_id != actor.home.id:
            raise ChoreError("entry_gone", Reason.NOT_FOUND)
        if not actor.adult and (
            row.person_id != actor.person_id or row.day != self.today
        ):
            raise ChoreError("adult_only", Reason.FORBIDDEN)
        del self.data.completions[row.id]
        self._cached_log = None
        self._uncover(row)
        task = self.data.tasks.get(row.task_id or 0)
        if task and task.once and not self._planned(task.id, self.today):
            self.plan_today(actor.home, fresh=True)
        if row.pending and row.person_id not in (None, actor.person_id):
            assert row.person_id is not None
            if self._put_back(actor.home, row):
                self._notify(
                    row.person_id,
                    Notice(
                        key="again",
                        placeholders={"task": row.task_name},
                        path="today",
                        tag=f"again-{row.id}",
                        home_id=actor.home.id,
                    ),
                )
        self._announce(Activity(actor.home.id, "undone", row))

    def _plan_set(self, actor: Actor, args: Args) -> None:
        """Put a chore on a day by hand, optionally moving it from another day."""
        task, _ = self._task(actor, args.get("id"))
        today = self.today
        day = _whole(args.get("day"), today, today + 365, "day")
        origin = args.get("from")
        origin = day if origin is None else _whole(origin, today, today + 365, "day")
        who = self._member(actor, args.get("personId", actor.person_id))
        time = _clock(args.get("time"))
        if not actor.adult:
            if who.person_id != actor.person_id:
                self._adult_only(actor)
            taken = self._planned(task.id, origin)
            if not self._may_do(actor, task, who.person_id) or (
                taken and taken.person_id != actor.person_id
            ):
                raise ChoreError("not_your_chore", Reason.FORBIDDEN)
        self.data.plan = [
            p
            for p in self.data.plan
            if p.task_id != task.id or p.day not in (day, origin)
        ]
        self.data.plan.append(
            Plan(actor.home.id, day, task.id, who.person_id, manual=True, time=time)
        )
        task.skipped = None

    def _plan_remove(self, actor: Actor, args: Args) -> None:
        task, _ = self._task(actor, args.get("id"))
        row = self._planned(task.id, _id(args.get("day")))
        if row is None:
            return
        if row.person_id != actor.person_id:
            self._adult_only(actor)
        self.data.plan.remove(row)
        if row.day == self.today:
            task.skipped = row.day

    def _plan_refresh(self, actor: Actor, args: Args) -> None:
        """Make a new list for today, also with what was taken off it."""
        self._adult_only(actor)
        for task, _ in self._tasks_in(actor.home.id):
            task.skipped = None
        self.plan_today(actor.home, fresh=True)

    def _person_with_account(self, user_id: Any) -> Person | None:
        if not user_id:
            return None
        return next(
            (p for p in self.data.people.values() if p.user_id == user_id), None
        )

    def _member_add(self, actor: Actor, args: Args) -> None:
        self._adult_only(actor)
        role = Role.CHILD if args.get("role") == Role.CHILD else Role.ADULT
        needs_approval = role is Role.CHILD and bool(args.get("needsApproval"))
        user_id = args.get("userId")
        if known := self._person_with_account(user_id):
            # Someone from another home joins this one as themselves.
            if self.member(actor.home.id, known.id):
                raise ChoreError("already_member", Reason.CONFLICT)
            self._add_member(actor.home.id, known.id, role, needs_approval)
        else:
            self.add_person(
                actor.home,
                args.get("name"),
                role=role,
                needs_approval=needs_approval,
                emoji=args.get("emoji"),
                color=args.get("color"),
                user_id=str(user_id) if user_id else None,
            )
        self.plan_today(actor.home, fresh=True)

    def _member_update(self, actor: Actor, args: Args) -> None:
        member = self._member(actor, args.get("personId", actor.person_id))
        person = self.data.people[member.person_id]
        if person.id != actor.person_id:
            self._adult_only(actor)
        name = _text(args.get("name", person.name), 30, "name")
        remind_at = _clock(args.get("remindAt"))
        role, capacity = member.role, member.capacity
        user_id = person.user_id
        if actor.adult:
            role = args.get("role", role)
            if role not in list(Role):
                raise ChoreError("role_invalid")
            if role == Role.CHILD:
                self._keep_an_adult(member)
            if args.get("capacity") is not None:
                capacity = _capacity(args["capacity"])
            if "userId" in args:
                user_id = str(args["userId"]) if args["userId"] else None
                if self._person_with_account(user_id) not in (None, person):
                    raise ChoreError("account_taken", Reason.CONFLICT)

        person.name = name
        person.emoji = _emoji(args.get("emoji"), person.emoji)
        person.color = _color(args.get("color"), person.color)
        person.user_id = user_id
        if "remindAt" in args:
            member.remind_at = remind_at
            member.reminded_day = None
        if not actor.adult:
            return
        replan = role != member.role or capacity != member.capacity
        member.role = role
        member.capacity = capacity
        member.needs_approval = role == Role.CHILD and bool(
            args.get("needsApproval", member.needs_approval)
        )
        if role == Role.ADULT:
            self._forget_profile(person.id)
        if replan:
            self.plan_today(actor.home, fresh=True)

    def _member_remove(self, actor: Actor, args: Args) -> None:
        self._adult_only(actor)
        member = self._member(actor, args.get("personId"))
        self._keep_an_adult(member)
        person_id = member.person_id
        today = self.today
        self.data.members.remove(member)
        self.data.plan = [
            p
            for p in self.data.plan
            if p.home_id != actor.home.id or p.person_id != person_id or p.day < today
        ]
        self._forget_profile(person_id)
        if not self.homes_of(person_id):
            self.data.people[person_id].user_id = None
        self.plan_today(actor.home, fresh=True)

    def _forget_profile(self, person_id: int) -> None:
        """Give a parent's device that was showing this child back to the parent."""
        self.data.profiles = {
            device: shown
            for device, shown in self.data.profiles.items()
            if shown != person_id
        }

    def _profile_switch(self, actor: Actor, args: Args) -> None:
        """Hand a parent's device to a child, or take it back."""
        if actor.real is None or actor.device is None:
            raise ChoreError("switch_back_first", Reason.FORBIDDEN)
        target = args.get("personId")
        if target == actor.real.id:
            self.data.profiles.pop(actor.device, None)
            return
        self._own_profile(actor)
        self._adult_only(actor)
        child = self._member(actor, target)
        if child.adult:
            raise ChoreError("child_profiles_only", Reason.FORBIDDEN)
        self.data.profiles[actor.device] = child.person_id

    def _notify_test(self, actor: Actor, args: Args) -> None:
        if actor.real:
            self._notify(
                actor.real.id,
                Notice(
                    key="test",
                    placeholders={},
                    path="today",
                    tag="test",
                    home_id=actor.home.id,
                ),
            )

    # ---------- accounts ----------
    def set_pin(self, actor: Actor, pin_hash: str | None) -> None:
        """Set or remove the PIN that guards the way back from a child's profile."""
        self._own_profile(actor)
        self._adult_only(actor)
        if actor.real:
            actor.real.pin_hash = pin_hash

    def claim(self, user_id: str, name: Any, person_id: int | None = None) -> None:
        """Let an administrator without a profile in as themselves, or as new."""
        if self.person_of_user(user_id):
            raise ChoreError("already_member", Reason.CONFLICT)
        if person_id is None:
            home = next(iter(self.data.homes.values()))
            self.add_person(home, name, user_id=user_id)
            self.plan_today(home, fresh=True)
            return
        person = self.data.people.get(person_id)
        if person not in self.unclaimed():
            raise ChoreError("person_gone", Reason.NOT_FOUND)
        assert person
        person.user_id = user_id

    def unclaimed(self) -> list[Person]:
        """Return the people without a Home Assistant account."""
        return [
            person
            for person in self.data.people.values()
            if not person.user_id and self.homes_of(person.id)
        ]

    # ---------- reminders ----------
    def remind(self) -> bool:
        """Send reminders for single chores and the daily nudge. Runs every minute.

        Returns if anything changed.
        """
        now = self._now()
        hour_ago = now - timedelta(hours=1)
        time = f"{now:%H:%M}"
        # After downtime, skip reminders that are more than an hour old.
        since = f"{hour_ago:%H:%M}" if hour_ago.date() == now.date() else "00:00"
        today = self.today
        changed = False
        for home in self.data.homes.values():
            changed |= self.plan_today(home)
            rows = [
                p
                for p in self._plans(home.id)
                if p.day == today and (p.task_id, today) not in self._log.on
            ]
            for row in rows:
                if row.reminded or row.time is None or not since <= row.time <= time:
                    continue
                row.reminded = changed = True
                task = self.data.tasks[row.task_id]
                room = self.data.rooms[task.room_id]
                self._notify(
                    row.person_id,
                    Notice(
                        key="task",
                        placeholders={"task": task.name, "room": room.name},
                        path="today",
                        tag=f"task-{task.id}",
                        home_id=home.id,
                        done_task=task.id,
                    ),
                )
            for member in self.members_of(home.id):
                if member.remind_at is None or not since <= member.remind_at <= time:
                    continue
                if (member.reminded_day or 0) >= today:
                    continue
                member.reminded_day = today
                changed = True
                count = sum(row.person_id == member.person_id for row in rows)
                if not count:
                    continue
                self._notify(
                    member.person_id,
                    Notice(
                        key="today_one" if count == 1 else "today",
                        placeholders={"count": str(count)},
                        path="today",
                        tag=f"daily-{home.id}",
                        home_id=home.id,
                    ),
                )
        return changed

    def find_task(
        self, home_ids: Iterable[int], name: str, room: str | None = None
    ) -> tuple[Task, Room]:
        """Find a task by name, for use in automations."""

        def same(left: str, right: str) -> bool:
            return left.strip().casefold() == right.strip().casefold()

        found = [
            (task, where)
            for home_id in home_ids
            for task, where in self._tasks_in(home_id)
            if same(task.name, name) and (room is None or same(where.name, room))
        ]
        # One that was for once and is done makes way for a new one with its name.
        log = self._log
        still_open = [f for f in found if not f[0].once or f[0].id not in log.done_day]
        found = still_open or found
        if not found:
            raise ChoreError("task_not_found", Reason.NOT_FOUND, task=name)
        if len(found) > 1:
            raise ChoreError("task_ambiguous", Reason.CONFLICT, task=name)
        return found[0]


_ACTIONS: dict[str, Callable[[Household, Actor, Args], dict[str, Any] | None]] = {
    "home.create": Household._home_create,
    "home.update": Household._home_update,
    "home.delete": Household._home_delete,
    "vacation.start": Household._vacation_start,
    "vacation.stop": Household._vacation_stop,
    "rooms.add": Household._rooms_add,
    "room.update": Household._room_update,
    "room.delete": Household._room_delete,
    "tasks.save": Household._tasks_save,
    "task.delete": Household._task_delete,
    "task.done": Household._task_done,
    "completion.approve": Household._completion_approve,
    "completion.remove": Household._completion_remove,
    "plan.set": Household._plan_set,
    "plan.remove": Household._plan_remove,
    "plan.refresh": Household._plan_refresh,
    "member.add": Household._member_add,
    "member.update": Household._member_update,
    "member.remove": Household._member_remove,
    "profile.switch": Household._profile_switch,
    "notify.test": Household._notify_test,
}
