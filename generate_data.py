"""Write a synthetic event log that behaves like a small SaaS product.

The numbers are invented, not measured: this file exists so the SQL and the
report can be re-run by anyone and produce the same rows. Same seed, same CSV.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import random
from pathlib import Path

CHANNELS = {"organic": 0.40, "paid_search": 0.30, "referral": 0.15, "social": 0.15}

# Step probability given the user got that far, by acquisition channel.
STEPS = {
    "workspace_created": {"organic": 0.72, "paid_search": 0.65, "referral": 0.85, "social": 0.55},
    "report_run":        {"organic": 0.55, "paid_search": 0.36, "referral": 0.74, "social": 0.42},
    "subscribed":        {"organic": 0.30, "paid_search": 0.21, "referral": 0.45, "social": 0.17},
}

# Probability of being active in week N after signup, by channel.
WEEKLY_ACTIVITY = {
    "organic":     [0.0, 0.52, 0.42, 0.35, 0.31, 0.28, 0.26, 0.24],
    "paid_search": [0.0, 0.44, 0.31, 0.24, 0.19, 0.16, 0.14, 0.12],
    "referral":    [0.0, 0.68, 0.60, 0.54, 0.50, 0.47, 0.45, 0.43],
    "social":      [0.0, 0.38, 0.26, 0.19, 0.15, 0.12, 0.10, 0.09],
}

START = dt.date(2026, 10, 5)   # Monday, week 0
WEEKS = 8


def pick_channel(rng: random.Random) -> str:
    roll, cumulative = rng.random(), 0.0
    for name, weight in CHANNELS.items():
        cumulative += weight
        if roll <= cumulative:
            return name
    return "organic"


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate the demo event log")
    parser.add_argument("--users", type=int, default=3000)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", default="data/events.csv")
    args = parser.parse_args()

    rng = random.Random(args.seed)
    rows = []

    for i in range(args.users):
        week = min(int(rng.triangular(0, WEEKS - 1, WEEKS - 1)), WEEKS - 1)
        day = START + dt.timedelta(days=week * 7 + rng.randrange(7))
        signup = dt.datetime.combine(day, dt.time(hour=rng.randrange(7, 22),
                                                  minute=rng.randrange(60),
                                                  second=rng.randrange(60)))
        channel = pick_channel(rng)
        user = f"u{i + 1:05d}"
        rows.append((user, "signed_up", signup.isoformat(), channel))

        moment = signup
        reached = {"workspace_created": False, "report_run": False, "subscribed": False}
        for step, probabilities in STEPS.items():
            if rng.random() > probabilities[channel]:
                break
            moment += dt.timedelta(minutes=rng.randrange(10, 60 * 36))
            rows.append((user, step, moment.isoformat(), channel))
            reached[step] = True

        if not reached["report_run"]:
            continue  # not activated, so no weekly activity to model

        for offset in range(1, WEEKS - week):
            probability = WEEKLY_ACTIVITY[channel][offset]
            if reached["subscribed"]:
                probability = min(0.95, probability + 0.18)
            if rng.random() <= probability:
                when = dt.datetime.combine(
                    START + dt.timedelta(days=(week + offset) * 7 + rng.randrange(7)),
                    dt.time(hour=rng.randrange(8, 21), minute=rng.randrange(60)))
                rows.append((user, "active", when.isoformat(), channel))

    rows.sort(key=lambda row: (row[2], row[0]))
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["user_id", "event", "ts", "channel"])
        writer.writerows(rows)
    print(f"{len(rows)} events for {args.users} users -> {out}")


if __name__ == "__main__":
    main()
