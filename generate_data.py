"""Builds learnloop.db with SYNTHETIC data. Behaviour patterns are deliberately planted."""
import sqlite3, random
from datetime import date, timedelta
random.seed(42)
db = sqlite3.connect("learnloop.db")
db.executescript("""
DROP TABLE IF EXISTS users; DROP TABLE IF EXISTS events; DROP TABLE IF EXISTS payments;
CREATE TABLE users(user_id INTEGER PRIMARY KEY, signup_date TEXT, channel TEXT, variant TEXT);
CREATE TABLE events(user_id INTEGER, event_date TEXT, event_name TEXT);
CREATE TABLE payments(user_id INTEGER, instalment_no INTEGER, due_date TEXT, status TEXT);
""")
for uid in range(1, 4001):
    signup = date(2026, 1, 1) + timedelta(days=random.randrange(180))
    channel = random.choices(["organic", "paid", "referral"], [45, 40, 15])[0]
    variant = random.choice(["control", "nudge"])
    db.execute("INSERT INTO users VALUES(?,?,?,?)", (uid, str(signup), channel, variant))
    p = {"organic": .55, "paid": .42, "referral": .68}[channel] + (.07 if variant == "nudge" else 0)
    active = random.random() < p
    ev = [(0, "signup")]
    if active:
        ev += [(random.randrange(7), "lesson_complete") for _ in range(3)]
        if random.random() < .5: ev.append((random.randrange(7), "live_class"))
    elif random.random() < .6:
        ev.append((random.randrange(7), "lesson_complete"))
    alive = True
    for week in range(1, 13):
        alive = alive and random.random() < (.93 if active else .75)
        if alive:
            ev += [(week*7 + random.randrange(7), "lesson_complete") for _ in range(random.randint(1, 3))]
    db.executemany("INSERT INTO events VALUES(?,?,?)",
                   [(uid, str(signup + timedelta(days=d)), n) for d, n in ev])
    paying = True
    for i in (1, 2, 3):
        due = signup + timedelta(days=30*(i-1))
        paying = paying and (i == 1 or random.random() < (.91 if active else .66))
        db.execute("INSERT INTO payments VALUES(?,?,?,?)", (uid, i, str(due), "paid" if paying else "missed"))
db.execute("CREATE INDEX ix_events ON events(user_id, event_date)")
db.commit()
