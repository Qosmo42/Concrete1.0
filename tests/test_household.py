"""What people can do, and what the app then shows them."""

import contextlib
from datetime import date, datetime, timedelta
import json
from pathlib import Path
import re

import pytest

from custom_components.dustbunny import logic
from custom_components.dustbunny.errors import ChoreError, Reason
from custom_components.dustbunny.household import Household
from custom_components.dustbunny.models import Data

CHORES = [
    {"name": "Hoover", "effort": 2, "every": 7},
    {"name": "Dust", "effort": 1, "every": 7},
    {"name": "Oven", "effort": 3, "every": 30},
    {"name": "Dishes", "effort": 1, "every": 1},
]


class World:
    """A household with a clock that can be moved."""

    def __init__(self):
        self.now = datetime(2026, 12, 21, 9, 0)  # a Monday
        self.notices = []
        self.events = []
        self.data = Data()
        self.household = Household(
            self.data,
            lambda: self.now,
            lambda person, notice: self.notices.append((person, notice)),
            self.events.append,
        )
        self.home = self.household.add_home("Our place")

    def advance(self, days):
        self.now = (self.now + timedelta(days=days)).replace(hour=9, minute=0)
        self.household.remind()

    def add(self, name, **options):
        person = self.household.add_person(self.home, name, user_id=name, **options)
        return Device(self, name, person)


def points(state):
    """Return what the person asking earned so far."""
    return state["board"]["all"].get(state["me"]["id"], 0)


class Device:
    """Someone using the app."""

    def __init__(self, world, user, person):
        self.world = world
        self.user = user
        self.person = person
        self.home = None

    @property
    def actor(self):
        return self.world.household.actor_for_user(self.user, self.home, self.user)

    @property
    def s(self):
        household = self.world.household
        actor = self.actor
        return household.state(actor, household.view(actor.home))

    def ok(self, action, **args):
        return self.world.household.act(self.actor, action, args)

    def denied(self, key, action, **args):
        before = self.world.data.dump()
        with pytest.raises(ChoreError) as err:
            self.world.household.act(self.actor, action, args)
        assert err.value.translation_key == key
        assert self.world.data.dump() == before, "a refused request changed something"
        return err.value

    def task(self, name):
        return next(t for t in self.s["tasks"] if t["name"] == name)

    def member(self, name):
        return next(m for m in self.s["members"] if m["name"] == name)

    def today(self):
        state = self.s
        return [r for r in state["schedule"] if r["day"] == state["today"]]

    def planned(self, name):
        task_id = self.task(name)["id"]
        return next((r for r in self.today() if r["taskId"] == task_id), None)


def check(data):
    """Everything points to something that exists, and ids are never used twice."""
    homes, people, rooms, tasks = data.homes, data.people, data.rooms, data.tasks
    assert {m.home_id for m in data.members} <= homes.keys()
    assert {m.person_id for m in data.members} <= people.keys()
    assert {r.home_id for r in rooms.values()} <= homes.keys()
    assert {t.room_id for t in tasks.values()} <= rooms.keys()
    assert {c.home_id for c in data.completions.values()} <= homes.keys()
    assert {p.home_id for p in data.plan} <= homes.keys()
    assert {p.task_id for p in data.plan} <= tasks.keys()
    assert {p.person_id for p in data.plan} <= people.keys()
    assert data.next_id > max([*homes, *people, *rooms, *tasks, *data.completions])


@pytest.fixture
def world():
    return World()


@pytest.fixture
def mum(world):
    mum = world.add("Ann")
    mum.ok("rooms.add", name="Kitchen", condition="dirty", tasks=CHORES)
    return mum


def test_finishing_and_undoing(world, mum):
    before = mum.task("Hoover")
    assert before["clean"] < 0.6
    done = mum.ok("task.done", id=before["id"])
    state = mum.s
    assert mum.task("Hoover")["clean"] == 1
    assert points(state) == 2
    assert state["board"]["week"][mum.person.id] == 2
    assert state["me"]["streak"]["current"] == 1
    assert mum.denied("already_done", "task.done", id=before["id"]).reason == (
        Reason.CONFLICT
    )
    mum.ok("completion.remove", id=done["completionId"])
    assert mum.task("Hoover")["clean"] == before["clean"]
    assert points(mum.s) == 0
    assert [e.kind for e in world.events] == ["completed", "undone"]


def test_todays_list_stays_put(mum):
    first = sorted(r["taskId"] for r in mum.today())
    assert first
    for task_id in first:
        mum.ok("task.done", id=task_id)
        assert sorted(r["taskId"] for r in mum.today()) == first


def test_children_wait_for_approval(world, mum):
    kid = world.add("Sam", role="child", needs_approval=True)
    dust = kid.task("Dust")
    assert kid.ok("task.done", id=dust["id"])["pending"] is True
    assert points(kid.s) == 0
    assert kid.task("Dust")["clean"] == dust["clean"]
    entry = kid.s["history"][0]
    assert entry["status"] == "pending"
    assert world.notices[-1][0] == mum.person.id
    assert world.notices[-1][1].approve == entry["id"]

    kid.denied("adult_only", "completion.approve", id=entry["id"])
    hoover = kid.task("Hoover")["id"]
    kid.denied("adult_only", "task.done", id=hoover, personId=mum.person.id)
    kid.denied("adult_only", "tasks.save", roomId=dust["roomId"], name="Nap")
    kid.denied("adult_only", "member.add", name="Friend", role="adult")
    kid.denied("adult_only", "member.update", personId=mum.person.id, name="Haha")
    kid.ok("member.update", name="Sammy", needsApproval=False, role="adult")
    sammy = kid.member("Sammy")
    assert (sammy["role"], sammy["needsApproval"]) == ("child", True)
    assert all(m["userId"] is None for m in kid.s["members"])

    mum.ok("completion.approve", id=entry["id"])
    assert points(kid.s) == 1
    assert kid.task("Dust")["clean"] == 1
    assert [e.kind for e in world.events] == ["needs_approval", "approved"]


def test_child_cannot_take_over_an_account(world, mum):
    """The link with an account decides who you are, so a child can't change it."""
    kid = world.add("Sam", role="child")
    with contextlib.suppress(ChoreError):
        kid.ok("member.update", name="Sam", userId="Ann")
    assert kid.person.user_id == "Sam"
    assert world.household.person_of_user("Ann") is mum.person


def test_chores_kept_from_a_child(world, mum):
    kid = world.add("Sam", role="child")
    oven = mum.task("Oven")
    mum.ok("tasks.save", **{**oven, "allowed": [mum.person.id]})
    rows = [r for r in mum.s["schedule"] if r["taskId"] == oven["id"]]
    assert all(r["personId"] == mum.person.id for r in rows)
    kid.denied("not_your_chore", "task.done", id=oven["id"])
    kid.denied("not_your_chore", "plan.set", id=oven["id"], day=kid.s["today"])


def test_room_owner_gets_its_chores(world, mum):
    kid = world.add("Sam", role="child")
    mum.ok(
        "rooms.add",
        name="Sam's room",
        owners=[kid.person.id],
        condition="dirty",
        tasks=[{"name": "Tidy toys", "effort": 1, "every": 2}],
    )
    assert list(mum.task("Tidy toys")["eligible"]) == [kid.person.id]
    assert mum.planned("Tidy toys")["personId"] == kid.person.id


def test_everyone_starts_with_most_time_on_saturday(world, mum):
    world.add("Bob")
    world.add("Sam", role="child")
    assert [list(m["capacity"]) for m in mum.s["members"]] == [
        [1, 1, 1, 1, 1, 6, 1]
    ] * 3


def test_rooms_can_start_with_chores_on_fixed_days(mum):
    """The minimal set at first start sends these, for several rooms at once."""
    today = mum.s["today"]
    start = next(
        day for day in range(today + 20, today + 60) if logic.Fixed(5, 3).falls_on(day)
    )
    oven = {"name": "Deep clean the oven", "effort": 2, "every": 91, "notes": "Hot"}
    fixed = {"weekday": 5, "nth": 3, "start": start}
    mum.ok(
        "rooms.add",
        rooms=[
            {"name": "Galley", "condition": "dirty", "tasks": [{**oven, **fixed}]},
            {"name": "Whole house", "condition": "dirty", "tasks": []},
        ],
    )
    task = mum.task("Deep clean the oven")
    assert {key: task[key] for key in fixed} == fixed
    assert task["notes"] == "Hot"
    assert task["dueIn"] == start - today, "the first time is the day that was sent"


def test_taking_turns(world, mum):
    dad = world.add("Bob")
    mum.ok("tasks.save", **{**mum.task("Dishes"), "rotate": True})
    mum.ok("task.done", id=mum.task("Dishes")["id"])
    assert mum.task("Dishes")["next"] == dad.person.id
    dad.ok("task.done", id=dad.task("Hoover")["id"])
    world.advance(1)
    assert dad.planned("Dishes")["personId"] == dad.person.id


def test_moving_a_chore_with_a_reminder(world, mum):
    row = mum.today()[0]
    today = mum.s["today"]
    task = row["taskId"]
    mum.ok("plan.set", id=task, day=today + 2, time="09:30", **{"from": today})
    rows = [r for r in mum.s["schedule"] if r["taskId"] == task][:1]
    assert [(r["day"], r["manual"], r["time"]) for r in rows] == [
        (today + 2, True, "09:30")
    ]
    world.advance(2)
    world.household.remind()
    assert world.notices == []
    world.now = world.now.replace(hour=9, minute=31)
    assert world.household.remind() is True
    world.household.remind()
    assert len(world.notices) == 1
    assert world.notices[0][1].done_task == task


def test_daily_nudge_comes_once(world, mum):
    mum.ok("member.update", remindAt="08:30")
    world.household.remind()
    world.household.remind()
    assert len(world.notices) == 1
    world.now = (world.now + timedelta(days=1)).replace(hour=15)
    world.household.remind()  # hours late: Home Assistant was off
    assert len(world.notices) == 1


def test_vacation_freezes_dirt_and_streaks(world, mum):
    mum.ok("task.done", id=mum.task("Hoover")["id"])
    mum.ok("vacation.start", end=mum.s["today"] + 10)
    frozen = [t["clean"] for t in mum.s["tasks"]]
    assert mum.s["home"]["paused"] is True
    world.advance(9)
    assert [t["clean"] for t in mum.s["tasks"]] == frozen
    assert mum.today() == []
    world.advance(1)
    streak = mum.s["me"]["streak"]
    assert mum.s["home"]["paused"] is False
    assert (streak["current"], streak["wildcards"]) == (1, 1)
    assert mum.today()

    mum.ok("vacation.start")
    world.advance(3)
    mum.ok("vacation.stop")
    assert mum.s["home"]["vacation"] is None
    assert mum.today()


def test_missed_days_end_a_streak(world, mum):
    dishes = mum.task("Dishes")["id"]
    mum.ok("task.done", id=dishes)
    world.advance(1)
    world.advance(1)
    mum.ok("task.done", id=dishes)
    streak = mum.s["me"]["streak"]
    assert (streak["current"], streak["wildcards"]) == (2, 0)
    world.advance(1)
    world.advance(1)
    assert mum.s["me"]["streak"]["current"] == 0


def test_homes_are_separate(world, mum):
    dad = world.add("Bob")
    first, room = mum.s["home"]["id"], mum.s["rooms"][0]["id"]
    mum.home = mum.ok("home.create", name="Cottage")["homeId"]
    assert mum.s["rooms"] == []
    assert len(mum.s["homes"]) == 2
    assert mum.denied("room_gone", "room.delete", id=room).reason == Reason.NOT_FOUND
    dad.home = mum.home  # he doesn't belong there, so he gets his own home
    assert dad.s["home"]["id"] == first

    mum.ok("member.add", userId="Bob", role="adult")
    assert dad.s["home"]["name"] == "Cottage"
    assert len(world.data.people) == 2
    mum.denied("already_member", "member.add", userId="Bob", role="adult")
    mum.ok("home.delete")
    assert mum.s["home"]["id"] == first
    mum.denied("only_home", "home.delete")


def test_a_child_on_a_parents_device(world, mum):
    dad = world.add("Bob")
    mum.denied("child_profiles_only", "profile.switch", personId=dad.person.id)
    mum.ok("member.add", name="Theo", role="child", needsApproval=True)
    theo = mum.member("Theo")["id"]
    mum.ok("profile.switch", personId=theo)
    assert mum.s["me"]["id"] == theo
    assert mum.s["me"]["realId"] == mum.person.id
    mum.denied("adult_only", "tasks.save", roomId=1, name="x", effort=1, every=1)
    with pytest.raises(ChoreError) as err:
        world.household.set_pin(mum.actor, None)
    assert err.value.translation_key == "switch_back_first"
    dad.ok("member.remove", personId=theo)
    assert mum.s["me"]["id"] == mum.person.id  # the device goes back to its owner


def test_a_home_keeps_an_adult(world, mum):
    mum.denied("needs_adult", "member.remove", personId=mum.person.id)
    mum.denied("needs_adult", "member.update", role="child")
    dad = world.add("Bob")
    dad.ok("task.done", id=dad.task("Dust")["id"])
    mum.ok("member.remove", personId=dad.person.id)
    assert dad.actor is None
    state = mum.s
    assert state["people"][state["history"][0]["personId"]]["name"] == "Bob"
    assert all(r["personId"] != dad.person.id for r in state["schedule"])


def test_accounts(world, mum):
    mum.ok("member.add", name="Bob", role="adult")
    bob = mum.member("Bob")["id"]
    assert [p.name for p in world.household.unclaimed()] == ["Bob"]
    mum.denied("account_taken", "member.update", personId=bob, userId="Ann")
    world.household.claim("bob-user", None, bob)
    assert world.household.person_of_user("bob-user").id == bob
    world.household.claim("new-user", "Cas")
    assert mum.member("Cas")["role"] == "adult"
    with pytest.raises(ChoreError):  # somebody else's person can't be claimed
        world.household.claim("thief", None, mum.person.id)
    assert world.household.person_of_user("thief") is None


@pytest.mark.parametrize(
    ("change", "key"),
    [
        ({"name": ""}, "task_name_empty"),
        ({"name": "x" * 61}, "task_name_too_long"),
        ({"effort": 4}, "effort_range"),
        ({"effort": "2"}, "effort_range"),
        ({"effort": True}, "effort_range"),
        ({"every": 0}, "every_range"),
        ({"every": 1.5}, "every_range"),
        ({"weekday": 7}, "weekday_range"),
        ({"weekday": 5, "nth": 6}, "nth_range"),
        ({"weekday": 5, "start": -1}, "start_range"),
        ({"once": True, "start": 99999}, "start_range"),
    ],
)
def test_bad_tasks(mum, change, key):
    room = mum.s["rooms"][0]["id"]
    values = {"roomId": room, "name": "Ok", "effort": 1, "every": 7, **change}
    assert mum.denied(key, "tasks.save", **values).reason == Reason.INVALID


def test_bad_input(mum):
    mum.denied("unknown_action", "__init__")
    mum.denied("capacity_invalid", "member.update", capacity=[1, 2])
    dust = mum.task("Dust")["id"]
    mum.denied("day_range", "task.done", id=dust, day=mum.s["today"] + 1)
    mum.denied("time_invalid", "plan.set", id=dust, day=mum.s["today"], time="25:00")
    mum.denied("task_gone", "task.done", id=[1])


def test_fixed_day(world, mum):
    """The first Saturday of the month, from a new task to the one after."""
    room = mum.s["rooms"][0]["id"]
    today = mum.s["today"]  # Monday 21 December
    values = {"roomId": room, "name": "Bathroom", "effort": 2, "every": 30}
    mum.ok("tasks.save", **values, weekday=5, nth=1)
    assert mum.task("Bathroom")["dueIn"] == 12
    world.advance(12)
    assert mum.planned("Bathroom")
    mum.ok("task.done", id=mum.task("Bathroom")["id"])
    assert mum.task("Bathroom")["dueIn"] == 35  # 6 February
    # Another day, and a first time picked by hand.
    task = mum.task("Bathroom")["id"]
    mum.ok("tasks.save", **values, id=task, weekday=5, nth=5, start=today + 68)
    assert mum.task("Bathroom")["dueIn"] == 56
    dumped = Data.load(json.loads(json.dumps(world.data.dump())))
    assert dumped.dump() == world.data.dump()
    # And back to counting days.
    mum.ok("tasks.save", **values, id=task)
    assert mum.task("Bathroom")["dueIn"] == 30
    assert mum.task("Bathroom")["weekday"] is None


def test_new_fixed_task_starts_soon(mum):
    """A made-up starting point doesn't skip the first time, however close."""
    room = mum.s["rooms"][0]["id"]
    for n, weekday in enumerate(range(7)):
        values = {"roomId": room, "name": f"T{n}", "effort": 1, "every": 182}
        mum.ok("tasks.save", **values, weekday=weekday, nth=4)
        due = mum.s["today"] + mum.task(f"T{n}")["dueIn"]
        assert due == mum.s["today"] + weekday + (0 if weekday else 7)


def once(mum, name="Shelf", **options):
    room = mum.s["rooms"][0]["id"]
    mum.ok("tasks.save", roomId=room, name=name, effort=1, once=True, **options)
    return mum.task(name)["id"]


def names(mum):
    return [t["name"] for t in mum.s["tasks"]]


def test_once_on_a_day(world, mum):
    clean = mum.s["home"]["clean"]
    today = mum.s["today"]
    task = once(mum, start=today + 2)
    assert mum.task("Shelf")["dueIn"] == 2
    assert mum.s["home"]["clean"] == clean, "it says nothing about how clean it is"
    assert [r["day"] for r in mum.s["schedule"] if r["taskId"] == task] == [today + 2]
    world.advance(2)
    assert mum.planned("Shelf")
    done = mum.ok("task.done", id=task)["completionId"]
    # Today it stays, ticked off. Nothing more is planned.
    days = [r["day"] for r in mum.s["schedule"] if r["taskId"] == task]
    assert days == [today + 2]
    mum.denied("already_done", "task.done", id=task, day=today + 1)
    world.advance(1)
    assert "Shelf" not in names(mum)
    assert mum.s["history"][0]["task"] == "Shelf"
    mum.denied("already_done", "task.done", id=task)
    # Undone later on, it is back, and planned again.
    mum.ok("completion.remove", id=done)
    assert any(r["taskId"] == task for r in mum.s["schedule"])
    mum.ok("task.done", id=task)
    world.advance(91)
    assert task not in world.data.tasks
    check(world.data)


def test_once_whenever_it_fits(world, mum):
    mum.ok("member.update", capacity=[0, 0, 0, 0, 0, 6, 0])
    task = once(mum)
    today = mum.s["today"]
    due = [r["day"] for r in mum.s["schedule"] if r["taskId"] == task]
    assert due == [today + 5]
    # Done earlier than planned, on a day in the past.
    world.advance(5)
    assert mum.planned("Shelf")
    mum.ok("task.done", id=task, day=today + 1)
    assert "Shelf" not in names(mum)
    assert all(r["taskId"] != task for r in mum.s["schedule"])
    # A new one with the same name is no problem for automations.
    again = once(mum)
    assert world.household.find_task([world.home.id], "shelf")[0].id == again


def test_once_needs_approval(world, mum):
    kid = world.add("Sam", role="child", needs_approval=True)
    task = once(mum, allowed=[kid.person.id], start=mum.s["today"])
    kid.ok("task.done", id=task)
    world.advance(1)
    assert mum.task("Shelf")["pendingDay"] is not None
    assert not mum.planned("Shelf")
    entry = next(h["id"] for h in mum.s["history"] if h["status"] == "pending")
    mum.ok("completion.approve", ids=[entry])
    assert "Shelf" not in names(mum)


def test_from_repeating_to_once_and_back(world, mum):
    dust = mum.task("Dust")
    mum.ok("task.done", id=dust["id"])
    world.advance(3)
    values = {"id": dust["id"], "roomId": dust["roomId"], "name": "Dust", "effort": 1}
    mum.ok("tasks.save", **values, once=True)
    assert mum.task("Dust")["lastDone"] is None
    assert mum.task("Dust")["dueIn"] == 0
    assert any(h["task"] == "Dust" for h in mum.s["history"])
    mum.ok("tasks.save", **values, every=14)
    assert mum.task("Dust")["dueIn"] == 14
    check(world.data)


def test_only_once_tasks_in_a_room(mum):
    mum.ok("rooms.add", name="Attic", tasks=[])
    attic = next(r for r in mum.s["rooms"] if r["name"] == "Attic")["id"]
    mum.ok("tasks.save", roomId=attic, name="Clear out", effort=3, once=True)
    assert next(r for r in mum.s["rooms"] if r["id"] == attic)["clean"] is None


def test_a_year_ahead(mum):
    today = mum.s["today"]
    assert mum.s["lastDay"] == today + 365
    room = mum.s["rooms"][0]["id"]
    # 2 October 2027 is the first Saturday of the month.
    first = logic.day_of(date(2027, 10, 2))
    monthly = {"every": 365, "weekday": 5, "nth": 1, "start": first}
    mum.ok("tasks.save", roomId=room, name="Windows", effort=3, **monthly)
    windows = mum.task("Windows")["id"]
    days = [r["day"] for r in mum.s["schedule"] if r["taskId"] == windows]
    assert days == [first]
    # The last day a chore can be put on by hand is on the schedule too.
    dust = mum.task("Dust")["id"]
    mum.ok("plan.set", id=dust, day=today + 365)
    by_hand = [r["day"] for r in mum.s["schedule"] if r["manual"]]
    assert by_hand == [today + 365]
    assert max(r["day"] for r in mum.s["schedule"]) == today + 365


def test_everything_survives_storage(world, mum):
    kid = world.add("Sam", role="child", needs_approval=True)
    kid.ok("task.done", id=kid.task("Dust")["id"])
    mum.ok("vacation.start", start=mum.s["today"] + 5)
    mum.ok("plan.set", id=mum.task("Oven")["id"], day=mum.s["today"] + 3, time="10:00")
    before = mum.s
    copy = Household(Data.load(world.data.dump()), lambda: world.now)
    actor = copy.actor_for_user("Ann")
    assert copy.state(actor, copy.view(actor.home)) == before


def test_removing_a_room_keeps_history(mum):
    mum.ok("task.done", id=mum.task("Dust")["id"])
    mum.ok("room.delete", id=mum.s["rooms"][0]["id"])
    state = mum.s
    assert state["tasks"] == []
    assert state["schedule"] == []
    assert points(state) == 1
    assert state["history"][0]["task"] == "Dust"


def test_every_message_is_translated():
    """Each refusal in the code has a text in both languages."""
    base = Path(__file__).parent.parent / "custom_components" / "dustbunny"
    texts = {
        name: json.loads((base / "translations" / name).read_text(encoding="utf-8"))
        for name in ("en.json", "nl.json")
    }
    source = "".join(p.read_text(encoding="utf-8") for p in base.glob("*.py"))
    keys = set(re.findall(r'ChoreError\(\s*"(\w+)"', source))
    for kind in re.findall(r'_text\([^,]*, \d+, "(\w+)"\)', source):
        keys |= {f"{kind}_empty", f"{kind}_too_long"}
    for kind in re.findall(r'_whole\([^,]*, [^"]*"(\w+)"\)', source):
        keys.add(f"{kind}_range")
    assert keys == set(texts["en.json"]["exceptions"])

    def shape(value):
        if isinstance(value, dict):
            return {key: shape(item) for key, item in value.items()}
        return sorted(re.findall(r"\{\w+\}", value))

    assert shape(texts["en.json"]) == shape(texts["nl.json"])


def test_planning_by_hand(world, mum):
    kid = world.add("Sam", role="child")
    today = mum.s["today"]
    oven, dishes = mum.task("Oven")["id"], mum.task("Dishes")["id"]
    mum.ok("plan.set", id=oven, day=today)
    kid.denied("adult_only", "plan.remove", id=oven, day=today)
    kid.denied("not_your_chore", "plan.set", id=oven, day=today + 1, **{"from": today})
    kid.denied("adult_only", "plan.set", id=oven, day=today, personId=mum.person.id)
    mum.ok("plan.remove", id=oven, day=today)
    mum.ok("plan.remove", id=oven, day=today)  # already gone, which is fine
    assert mum.planned("Oven") is None

    mum.ok("task.delete", id=dishes)
    mum.denied("task_gone", "task.delete", id=dishes)
    mum.ok("plan.refresh")
    assert mum.today()


def test_changing_homes_people_and_tasks(world, mum):
    mum.ok("home.update", name="The shed", emoji="🛖")
    assert mum.s["home"]["name"] == "The shed"
    mum.denied("home_name_empty", "home.update", name="")
    mum.denied("role_invalid", "member.update", role="boss")
    mum.denied("room_name_empty", "rooms.add", rooms=["x"])
    mum.denied("task_name_empty", "rooms.add", name="Hall", tasks=["x"])
    mum.ok("member.update", capacity=[0] * 7)
    assert mum.today() == []

    room = mum.s["rooms"][0]["id"]
    tasks = [
        {**mum.task("Dust"), "effort": 3},
        {"name": "Mop", "effort": 1, "every": 3},
    ]
    mum.ok("tasks.save", roomId=room, tasks=tasks)
    assert mum.task("Dust")["effort"] == 3
    assert mum.task("Mop")["every"] == 3

    mum.home = mum.ok("home.create", name="Cottage")["homeId"]
    mum.ok("member.add", name="Neighbour", role="adult")
    mum.denied("home_has_people", "home.delete")


def test_work_sent_back(world, mum):
    kid = world.add("Sam", role="child", needs_approval=True)
    ids = [
        kid.ok("task.done", id=kid.task(name)["id"])["completionId"]
        for name in ("Dust", "Dishes")
    ]
    world.notices.clear()
    mum.ok("completion.remove", id=ids[0])
    assert [person for person, _ in world.notices] == [kid.person.id]
    mum.ok("completion.approve", ids=ids)  # the first one is gone
    assert points(kid.s) == 1
    world.advance(1)
    kid.denied("adult_only", "completion.remove", id=ids[1])
    mum.denied("entry_gone", "completion.remove", id=ids[0])


def test_people_are_easy_to_tell_apart():
    world = World()
    people = [world.add(name).person for name in "abcdef"]
    assert len({p.emoji for p in people}) == 6
    assert len({p.color for p in people}) == 6
    chosen = world.add("g", emoji="🦉", color="#123456").person
    assert (chosen.emoji, chosen.color) == ("🦉", "#123456")


def test_unknown_data_is_ignored(world, mum):
    item = {"id": 72, "person_id": mum.person.id, "item": "cactus", "paid": 4}
    data = Data.load({**world.data.dump(), "items": [item]})
    check(data)
    assert "items" not in data.dump()
    assert data == world.data


def test_saying_later_that_it_was_done_before(world, mum):
    """The chore leaves today's list, and the days in between are not missed."""
    mum.ok("member.update", capacity=[15] * 7)
    tasks = [
        {"name": "Sink", "effort": 1, "every": 5},
        {"name": "Cat", "effort": 1, "every": 1},
    ]
    mum.ok("rooms.add", name="Scullery", condition="dirty", tasks=tasks)
    world.advance(10)
    world.advance(1)
    world.advance(1)
    sink, cat = mum.task("Sink")["id"], mum.task("Cat")["id"]
    today = mum.s["today"]
    assert mum.planned("Sink")
    assert mum.planned("Cat")

    def sink_days():
        plans = world.household._plans(world.home.id)
        return {p.day for p in plans if p.task_id == sink}

    before = sink_days()
    assert {today - 2, today - 1, today} <= before
    done = mum.ok("task.done", id=sink, day=today - 2)["completionId"]
    assert mum.planned("Sink") is None
    assert not {today - 1, today} & sink_days()
    # Undo puts everything back as it was.
    mum.ok("completion.remove", id=done)
    assert mum.planned("Sink")
    assert sink_days() == before

    # What is due again by now stays on the list.
    mum.ok("task.done", id=cat, day=today - 1)
    assert mum.planned("Cat")
    done = mum.ok("task.done", id=sink, day=today - 9)["completionId"]
    assert mum.planned("Sink")
    mum.ok("completion.remove", id=done)
    check(world.data)


def test_done_before_costs_no_wildcard(world, mum):
    mum.ok("room.delete", id=mum.s["rooms"][0]["id"])
    mum.ok("member.update", capacity=[15] * 7)
    tasks = [{"name": "Sink", "effort": 1, "every": 5}]
    mum.ok("rooms.add", name="Scullery", condition="dirty", tasks=tasks)
    world.advance(1)
    sink = mum.task("Sink")["id"]
    assert mum.planned("Sink")
    mum.ok("task.done", id=sink, day=mum.s["today"] - 1)
    world.advance(1)
    streak = mum.s["me"]["streak"]
    assert (streak["current"], streak["wildcards"]) == (1, 1)


def test_skipping_today_lasts_all_day(world, mum):
    mum.ok("member.update", capacity=[15] * 7)
    tasks = [{"name": n, "effort": 1, "every": 7} for n in ("Sink", "Hob")]
    mum.ok("rooms.add", name="Scullery", condition="dirty", tasks=tasks)
    sink = mum.task("Sink")
    today = mum.s["today"]

    def skip():
        mum.ok("plan.remove", id=sink["id"], day=today)
        assert mum.planned("Sink") is None

    def change_something():
        room = sink["roomId"]
        mum.ok("tasks.save", roomId=room, name="Shelf", effort=1, every=90)
        mum.ok("member.update", capacity=[14] * 7)
        mum.ok("member.update", capacity=[15] * 7)

    skip()
    change_something()
    assert mum.planned("Sink") is None
    assert mum.planned("Hob")
    # It survives a restart, and it is for today only.
    assert (
        Data.load(json.loads(json.dumps(world.data.dump()))).tasks[sink["id"]].skipped
        == today
    )
    assert any(
        r["taskId"] == sink["id"] and r["day"] == today + 1 for r in mum.s["schedule"]
    )

    # There are ways back: asking for a new list, planning it, or changing when.
    mum.ok("plan.refresh")
    assert mum.planned("Sink")
    skip()
    mum.ok("plan.set", id=sink["id"], day=today)
    change_something()
    assert mum.planned("Sink")
    skip()
    edited = {"id": sink["id"], "roomId": sink["roomId"], "effort": 1}
    mum.ok("tasks.save", **edited, name="Big sink", every=7)
    assert mum.planned("Big sink") is None
    mum.ok("tasks.save", **edited, name="Sink", every=3)
    assert mum.planned("Sink")
    skip()
    world.advance(1)
    assert mum.planned("Sink")


def test_not_yet_puts_the_chore_back_on_the_list(world, mum):
    kid = world.add("Kid", role="child", needs_approval=True)
    mum.ok("member.update", capacity=[0] * 7)
    mum.ok("member.update", personId=kid.person.id, capacity=[15] * 7)
    tasks = [
        {"name": "Toys", "effort": 1, "every": 7},
        {"name": "Books", "effort": 1, "every": 90},
    ]
    mum.ok("rooms.add", name="Den", condition="dirty", tasks=tasks)
    toys = kid.task("Toys")["id"]
    assert kid.planned("Toys")
    done = kid.ok("task.done", id=toys)["completionId"]
    world.advance(1)
    assert kid.planned("Toys") is None
    mum.ok("completion.remove", id=done)
    assert world.notices[-1][1].key == "again"
    assert kid.planned("Toys")["personId"] == kid.person.id
    mum.ok("plan.refresh")
    assert kid.planned("Toys")["personId"] == kid.person.id

    # Not when somebody else did it in the meantime, or on vacation.
    done = kid.ok("task.done", id=toys)["completionId"]
    world.advance(1)
    mum.ok("task.done", id=toys)
    mum.ok("completion.remove", id=done)
    assert kid.planned("Toys") is None
    world.advance(7)
    done = kid.ok("task.done", id=toys)["completionId"]
    world.advance(1)
    mum.ok("vacation.start")
    mum.ok("completion.remove", id=done)
    assert kid.planned("Toys") is None
    check(world.data)


def test_setting_an_end_date_while_away(world, mum):
    """The days away so far stay days away."""
    world.advance(1)
    before = mum.task("Oven")["dueIn"]
    mum.ok("vacation.start")
    world.advance(10)
    today = mum.s["today"]
    mum.ok("vacation.start", end=today + 3)
    assert mum.s["home"]["vacation"]["end"] == today + 3
    assert mum.task("Oven")["dueIn"] == before + 1  # the day it started counts too
    world.advance(3)
    assert not mum.s["home"]["paused"]
    assert mum.task("Oven")["dueIn"] == before

    # A trip that hadn't started yet is replaced.
    mum.ok("vacation.start", start=today + 10, end=today + 12)
    mum.ok("vacation.start", start=today + 20, end=today + 22)
    planned = [v for v in world.home.vacations if v[1] > mum.s["today"]]
    assert planned == [[today + 20, today + 22]]


def test_a_child_with_an_old_screen(world, mum):
    kid = world.add("Kid", role="child")
    room = mum.s["rooms"][0]["id"]
    mum.ok("tasks.save", roomId=room, name="Shed", effort=1, once=True)
    shed = mum.task("Shed")["id"]
    kid.ok("task.done", id=shed)
    world.advance(1)
    kid.denied("already_done", "task.done", id=shed)
    today = kid.s["today"]
    kid.denied("not_your_chore", "plan.set", id=shed, day=today)
