"""What Dustbunny keeps in storage."""

from __future__ import annotations

from dataclasses import dataclass, field, fields
from enum import StrEnum
from typing import Any, Self


class Role(StrEnum):
    """What someone may do in a home."""

    ADULT = "adult"
    CHILD = "child"


class Record:
    """A stored row that converts to and from plain JSON."""

    __slots__ = ()

    @classmethod
    def load(cls, row: dict[str, Any]) -> Self:
        """Create the record, ignoring keys this version doesn't know."""
        known = {f.name for f in fields(cls)}  # type: ignore[arg-type]
        return cls(**{key: value for key, value in row.items() if key in known})

    def dump(self) -> dict[str, Any]:
        """Return the record as JSON data."""
        return {f.name: getattr(self, f.name) for f in fields(self)}  # type: ignore[arg-type]


@dataclass(slots=True)
class Person(Record):
    """Someone who cleans, in one or more homes."""

    id: int
    name: str
    emoji: str
    color: str
    user_id: str | None = None
    pin_hash: str | None = None


@dataclass(slots=True)
class Home(Record):
    """A home with its own rooms and people."""

    id: int
    name: str
    emoji: str
    vacations: list[list[int | None]] = field(default_factory=list)
    planned_day: int | None = None


@dataclass(slots=True)
class Member(Record):
    """A person's place in a home."""

    home_id: int
    person_id: int
    role: str
    capacity: list[int]
    needs_approval: bool = False
    remind_at: str | None = None
    reminded_day: int | None = None

    @property
    def adult(self) -> bool:
        """Return if they may manage the home."""
        return self.role == Role.ADULT


@dataclass(slots=True)
class Room(Record):
    """A room in a home."""

    id: int
    home_id: int
    name: str
    emoji: str
    owners: list[int] = field(default_factory=list)
    area_id: str | None = None


@dataclass(slots=True)
class Task(Record):
    """A chore in a room, recurring unless it is for once."""

    id: int
    room_id: int
    name: str
    effort: int
    every: int
    base_day: int
    allowed: list[int] = field(default_factory=list)
    rotate: bool = False
    notes: str = ""
    # A fixed day: see logic.Fixed. Without a weekday, the days since it was last
    # done count.
    weekday: int | None = None
    nth: int | None = None
    start: int | None = None
    # For once: on the day in start, or as soon as there is room.
    once: bool = False
    # The day it was taken off the list of that day, which then stays that way.
    skipped: int | None = None


@dataclass(slots=True)
class Completion(Record):
    """A finished chore. Keeps the names, so history survives a deleted task."""

    id: int
    home_id: int
    task_id: int | None
    task_name: str
    room_name: str
    person_id: int | None
    day: int
    at: int
    points: int
    pending: bool = False


@dataclass(slots=True)
class Plan(Record):
    """A chore on someone's list for a day."""

    home_id: int
    day: int
    task_id: int
    person_id: int
    manual: bool = False
    time: str | None = None
    reminded: bool = False
    # The completion, entered later, that made this unnecessary. It is kept so that
    # it comes back when that is undone.
    covered_by: int | None = None


@dataclass(slots=True)
class Data:
    """Everything in storage."""

    next_id: int = 1
    people: dict[int, Person] = field(default_factory=dict)
    homes: dict[int, Home] = field(default_factory=dict)
    members: list[Member] = field(default_factory=list)
    rooms: dict[int, Room] = field(default_factory=dict)
    tasks: dict[int, Task] = field(default_factory=dict)
    completions: dict[int, Completion] = field(default_factory=dict)
    plan: list[Plan] = field(default_factory=list)
    # Devices on which a parent is showing a child's profile.
    profiles: dict[str, int] = field(default_factory=dict)

    @classmethod
    def load(cls, raw: dict[str, Any]) -> Self:
        """Create from JSON data."""

        def by_id[T: Record](kind: type[T], key: str) -> dict[int, T]:
            return {row["id"]: kind.load(row) for row in raw.get(key, [])}

        return cls(
            next_id=raw["next_id"],
            people=by_id(Person, "people"),
            homes=by_id(Home, "homes"),
            members=[Member.load(row) for row in raw.get("members", [])],
            rooms=by_id(Room, "rooms"),
            tasks=by_id(Task, "tasks"),
            completions=by_id(Completion, "completions"),
            plan=[Plan.load(row) for row in raw.get("plan", [])],
            profiles=dict(raw.get("profiles", {})),
        )

    def dump(self) -> dict[str, Any]:
        """Return as JSON data."""
        return {
            "next_id": self.next_id,
            "people": [row.dump() for row in self.people.values()],
            "homes": [row.dump() for row in self.homes.values()],
            "members": [row.dump() for row in self.members],
            "rooms": [row.dump() for row in self.rooms.values()],
            "tasks": [row.dump() for row in self.tasks.values()],
            "completions": [row.dump() for row in self.completions.values()],
            "plan": [row.dump() for row in self.plan],
            "profiles": dict(self.profiles),
        }

    def new_id(self) -> int:
        """Return an id that was never used before."""
        self.next_id += 1
        return self.next_id - 1
