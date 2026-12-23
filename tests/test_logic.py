"""The cleaning rules."""

from dataclasses import replace
from datetime import date
import json
from pathlib import Path
import random
import shutil
import subprocess

import pytest

from custom_components.dustbunny import logic as rules

ROOT = Path(__file__).parent.parent
MON = rules.day_of(date(2026, 12, 21))  # a Monday

needs_node = pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")


def person(number, capacity=(3,) * 7, adult=True):
    return rules.Cleaner(number, adult, tuple(capacity))


def task(number, **changes):
    values = {
        "effort": 1,
        "every": 7,
        "last": MON - 7,
        "last_by": None,
        "rotate": False,
        "eligible": (1,),
        **changes,
    }
    return rules.Chore(id=number, **values)


def test_days():
    assert rules.weekday(MON) == 0
    assert rules.weekday(rules.day_of(date(2026, 12, 20))) == 6
    assert rules.date_of(MON) == date(2026, 12, 21)


def test_cleanliness_fades():
    assert rules.task_status(10, 7, 10).clean == 1
    assert rules.task_status(10, 7, 17).clean == 0.5
    assert rules.task_status(10, 7, 17).due_in == 0
    assert rules.task_status(10, 7, 60).clean == 0
    assert rules.room_clean([(1, 1.0), (3, 0.0)]) == 0.25
    assert rules.room_clean([]) is None


def test_vacation_days_do_not_count():
    away = rules.Vacation(12, 17)
    assert rules.task_status(10, 7, 20, [away]).elapsed == 5
    assert rules.paused_days([away, rules.Vacation(14, 19)], 10, 20) == 7
    assert rules.paused_days([rules.Vacation(12, None)], 10, 20) == 9
    assert rules.paused_days([rules.Vacation(1, 5)], 10, 20) == 0


def test_eligibility_never_leaks_to_a_child():
    members = [person(1), person(2), person(3, adult=False)]
    assert list(rules.eligible_for(None, [], members)) == [1, 2, 3]
    assert list(rules.eligible_for(None, [3], members)) == [3]
    assert list(rules.eligible_for([2], [3], members)) == [2]
    assert list(rules.eligible_for([99], [3], members)) == [1, 2]


def test_plan_stays_within_what_people_have():
    capacity = (4, 0, 2, 3, 0, 5, 1)
    tasks = [task(i + 1, effort=i % 3 + 1) for i in range(12)]
    rows = rules.build_schedule(tasks, [person(1, capacity)], MON, days=14)
    assert rows
    for day in range(MON, MON + 14):
        load = sum(tasks[r.task_id - 1].effort for r in rows if r.day == day)
        assert load <= capacity[rules.weekday(day)]


def test_plan_priorities():
    one = [person(1, (1,) * 7)]
    tasks = [task(1), task(2, last=MON - 20), task(3, every=30, last=MON - 31)]
    assert [r.task_id for r in rules.build_schedule(tasks, one, MON)] == [2]
    # A chore bigger than any day is planned alone.
    tasks = [task(1, effort=3, last=MON - 10), task(2)]
    assert [r.task_id for r in rules.build_schedule(tasks, one, MON)] == [1]
    # Nearly due chores fill a quiet day, others wait.
    tasks = [task(1, last=MON - 6), task(2, last=MON - 3)]
    assert [r.task_id for r in rules.build_schedule(tasks, [person(1)], MON)] == [1]
    assert (
        len(rules.build_schedule([task(1), task(2)], [person(1)], MON, used={1: 2}))
        == 1
    )


def test_vacation_moves_the_plan():
    rows = rules.build_schedule(
        [task(1)], [person(1)], MON, days=7, vacations=[rules.Vacation(MON, MON + 3)]
    )
    assert rows[0].day == MON + 3
    assert not rules.build_schedule([task(1)], [person(1, (0,) * 7)], MON, days=7)


def test_turns():
    chore = task(1, every=2, last=MON - 2, rotate=True, eligible=(1, 2), last_by=1)
    rows = rules.build_schedule([chore], [person(1), person(2)], MON, days=8)
    assert [r.person_id for r in rows] == [2, 1, 2, 1]
    members = [person(1), person(2, (0,) * 7), person(3)]
    assert rules.next_in_turn((1, 2, 3), 1, members) == 3


def test_hand_picked_day():
    rows = rules.build_schedule(
        [task(1)], [person(1)], MON, days=6, pins=[rules.Pin(MON + 4, 1, 1)]
    )
    assert [(r.day - MON, r.pinned) for r in rows] == [(4, True)]


def d(year, month, day):
    return rules.day_of(date(year, month, day))


SAT = 5


def test_fixed_days_fall_where_the_calendar_says():
    january = [d(2027, 1, n) for n in range(1, 32)]

    def in_january(nth):
        fixed = rules.Fixed(SAT, nth)
        return [rules.date_of(x).day for x in january if fixed.falls_on(x)]

    assert in_january(None) == [2, 9, 16, 23, 30]
    assert [in_january(n) for n in range(1, 6)] == [[2], [9], [16], [23], [30]]
    # The last one isn't always the fifth.
    assert rules.Fixed(SAT, 5).falls_on(d(2027, 2, 27))
    assert rules.Fixed(SAT, 4).falls_on(d(2027, 2, 27))


@pytest.mark.parametrize("months", [1, 2, 3, 6, 12, 24])
@pytest.mark.parametrize("nth", [1, 2, 3, 4, 5])
@pytest.mark.parametrize("weekday", [0, SAT, 6])
def test_the_rhythm_never_shifts(months, nth, weekday):
    """Done on time, it is always exactly that many months later."""
    fixed = rules.Fixed(weekday, nth)
    day = rules.next_fixed(fixed, d(2027, 1, 1), 1)
    for _ in range(40):
        before = rules.date_of(day)
        day = rules.next_fixed(fixed, day, months * 365 // 12)
        after = rules.date_of(day)
        assert fixed.falls_on(day)
        passed = (after.year - before.year) * 12 + after.month - before.month
        assert passed == months


def test_early_or_late_keeps_the_rhythm():
    first = rules.Fixed(SAT, 1)
    for done in (d(2027, 1, 2), d(2026, 12, 28), d(2027, 1, 12)):
        assert rules.next_fixed(first, done, 30) == d(2027, 2, 6)
    weekly = rules.Fixed(SAT)
    for done in (d(2027, 1, 9), d(2027, 1, 7), d(2027, 1, 12)):
        assert rules.next_fixed(weekly, done, 7) == d(2027, 1, 16)
    assert rules.next_fixed(weekly, d(2027, 1, 9), 14) == d(2027, 1, 23)


def test_next_time_by_hand():
    fixed = rules.Fixed(SAT, 4, start=d(2027, 3, 27))
    assert rules.next_fixed(fixed, d(2026, 12, 20), 182) == d(2027, 3, 27)
    assert rules.next_fixed(fixed, d(2027, 3, 27), 182) == d(2027, 9, 25)
    # A little early counts for that day too.
    assert rules.next_fixed(fixed, d(2027, 3, 20), 182) == d(2027, 9, 25)


def test_fixed_day_status():
    fixed = rules.Fixed(SAT)
    done = d(2027, 1, 2)

    def status(day, away=()):
        return rules.task_status(done, 7, day, away, fixed)

    assert (status(done).clean, status(done).due_in) == (1, 7)
    assert (status(done + 7).clean, status(done + 7).due_in) == (0.5, 0)
    assert status(done + 9).due_in == -2
    assert status(done + 30).clean == 0
    # Away on that day: the same weekday after it.
    away = [rules.Vacation(done + 5, done + 10)]
    assert status(done + 10, away).due_in == 4
    assert status(done + 14, away).due_in == 0
    assert status(done + 14, away).clean == 0.5
    # Away later on: the days away don't make it later.
    away = [rules.Vacation(done + 9, done + 20)]
    assert status(done + 20, away).due_in == -2
    assert status(done + 60, [rules.Vacation(done + 3, None)]).clean > 0.7


def test_fixed_day_goes_first_but_not_on_a_day_off():
    sat = MON + 5
    chores = [task(n, effort=3, last=MON - 60) for n in range(1, 5)]
    fixed = task(9, effort=2, every=7, last=sat - 7, when=rules.Fixed(SAT))
    plan = rules.build_schedule([*chores, fixed], [person(1)], MON, days=6)
    assert [s.day for s in plan if s.task_id == 9] == [sat]
    full = rules.build_schedule([fixed], [person(1)], sat, used={1: 3})
    assert [s.task_id for s in full] == [9]
    off = person(1, (3, 3, 3, 3, 3, 0, 3))
    plan = rules.build_schedule([fixed], [off], MON, days=7)
    assert [s.day for s in plan] == [sat + 1]
    plan = rules.build_schedule(
        [replace(fixed, eligible=(1, 2))], [off, person(2)], MON, days=6
    )
    assert [(s.day, s.person_id) for s in plan] == [(sat, 2)]


def test_once():
    sat = MON + 5
    free = person(1, (0, 0, 0, 0, 0, 3, 0))

    def plan(chores, people=(free,), **options):
        slots = rules.build_schedule(chores, people, MON, days=14, **options)
        return [(s.day, s.task_id, s.person_id) for s in slots]

    # Whenever it fits: the first day with room, and never again.
    anytime = task(1, effort=2, last=MON, when=rules.Once())
    assert plan([anytime]) == [(sat, 1, 1)]
    full = [task(n, effort=3, last=MON - 60, every=90) for n in (2, 3)]
    assert [day for day, n, _ in plan([anytime, *full]) if n == 1] == [sat]
    assert plan([replace(anytime, effort=3)], (person(1),))[0][0] == MON
    # On a day: that day, even on a day off or a full one.
    picked = task(1, effort=3, last=MON, when=rules.Once(MON + 2))
    assert plan([picked]) == [(MON + 2, 1, 1)]
    other = person(2)
    both = replace(picked, eligible=(1, 2))
    assert plan([both], (free, other)) == [(MON + 2, 1, 2)]
    today = replace(picked, when=rules.Once(MON))
    assert plan([today], (person(1),), used={1: 3}) == [(MON, 1, 1)]
    # Missed, or away: the next day with room.
    assert plan([replace(picked, when=rules.Once(MON - 1))]) == [(sat, 1, 1)]
    away = [rules.Vacation(MON + 1, MON + 8)]
    assert plan([picked], vacations=away) == [(MON + 12, 1, 1)]
    assert plan([picked], pins=[rules.Pin(MON + 4, 1, 1)]) == [(MON + 4, 1, 1)]


def test_once_status():
    def status(when, day):
        return rules.task_status(MON, 7, day, (), when)

    assert status(rules.Once(), MON).due_in == 0
    assert status(rules.Once(MON + 9), MON).due_in == 9
    assert status(rules.Once(MON + 9), MON).clean == 1
    assert status(rules.Once(MON + 9), MON + 9).clean == 0.5
    assert status(rules.Once(MON + 9), MON + 11).due_in == -2


@needs_node
def test_the_app_proposes_the_same_fixed_days():
    rng = random.Random(3)
    cases = []
    for _ in range(300):
        nth = rng.choice([None, 1, 2, 3, 4, 5])
        n = rng.randint(1, 8)
        cases.append(
            {
                "weekday": rng.randint(0, 6),
                "nth": nth,
                "every": n * 7 if nth is None else n * 365 // 12,
                "done": MON - rng.randint(0, 5),
            }
        )
    theirs = node(
        f"""
        import {{ readFileSync }} from 'node:fs';
        import {{ nextDays, usualDay }} from './custom_components/dustbunny/frontend/fixed.js';
        const cases = JSON.parse(readFileSync(0, 'utf8'));
        console.log(JSON.stringify(cases.map((c) => [usualDay(c, {MON}, c.done), nextDays(c, {MON}, c.done)])));""",
        cases,
    )
    for case, (usual, days) in zip(cases, theirs, strict=True):
        fixed = rules.Fixed(case["weekday"], case["nth"])
        due = rules.next_fixed(fixed, case["done"], case["every"])
        # One that is late already is proposed for the first day still to come.
        assert usual == (due if due >= MON else days[0])
        assert usual in days
        for day in days:
            chosen = replace(fixed, start=day)
            assert rules.next_fixed(chosen, case["done"], case["every"]) == day


def test_streak():
    assert rules.streak([1, 2, 3], [], 3).current == 3
    saved = rules.streak([1, 2, 4], [3], 4)
    assert (saved.current, saved.wildcards) == (3, 0)
    assert rules.streak([1, 2, 5], [3, 4], 5).current == 1
    assert rules.streak([1, 2, 9], [], 9).current == 3  # days off don't break it
    assert rules.streak([1, 2], [3], 3).current == 2  # today isn't over yet
    ten = rules.streak(range(1, 11), [], 10)
    assert (ten.wildcards, ten.next_wildcard) == (2, 10)


def node(script, data):
    """Run a script with the JavaScript version, and return what it prints."""
    result = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        input=json.dumps(data),
        capture_output=True,
        cwd=ROOT,
        check=True,
        text=True,
    )
    return json.loads(result.stdout)


def test_a_missed_fixed_day_is_made_up_on_the_next_one():
    """It used to lose its place to the chores of that day, week after week."""
    saturday = MON + 5
    fixed = rules.Fixed(5)
    # The day is full with the chores that belong on it.
    chores = [
        task(1, effort=3, last=saturday - 7, when=fixed),
        task(2, effort=3, last=saturday - 7, when=fixed),
        task(3, effort=2, last=saturday - 14, when=fixed),
        task(4, effort=2, last=MON - 60, every=30, when=rules.Fixed(5, nth=1)),
        task(5, effort=2, last=MON - 9, when=rules.Once(saturday - 7)),
    ]
    anna = person(1, (1, 1, 1, 1, 1, 6, 1))
    plan = rules.build_schedule(chores, [anna], MON, days=6)
    assert {slot.task_id for slot in plan if slot.day == saturday} == {1, 2, 3, 4, 5}
    assert not [slot for slot in plan if slot.day < saturday], "no room for them there"

    # With room it doesn't wait for that, and a day off stays a day off.
    plan = rules.build_schedule(chores[2:], [person(1, (6,) * 7)], MON)
    assert {slot.task_id for slot in plan} == {3, 4, 5}
    off = person(1, (1, 1, 1, 1, 1, 0, 1))
    assert not rules.build_schedule(chores, [off], saturday)
