import csv
import json
import os
import urllib.parse
import urllib.request
from datetime import datetime, timezone

API_KEY = os.environ["BS_API_KEY"]
BASE_URL = os.environ.get("BASE_URL", "https://bsproxy.royaleapi.dev/v1")
TAG = os.environ.get("PLAYER_TAG", "#8CCGJVQGJ")

BATTLES_CSV = "data/battles.csv"
TROPHIES_CSV = "data/trophies.csv"

BATTLE_FIELDS = ["battle_time", "mode", "map", "type", "result", "rank",
                 "trophy_change", "brawler", "power", "brawler_trophies_before",
                 "duration_s", "star_player"]


def get(path):
    url = f"{BASE_URL}/players/{urllib.parse.quote(TAG)}{path}"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {API_KEY}"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def find_me(battle):
    """Return the player's own entry (with brawler info) from a battle."""
    groups = battle.get("teams") or [battle.get("players") or []]
    for group in groups:
        for p in group:
            if p.get("tag") == TAG:
                return p
    return {}


def to_row(item):
    b = item.get("battle", {})
    ev = item.get("event", {})
    me = find_me(b)
    brawler = me.get("brawler") or (me.get("brawlers") or [{}])[0]
    star = b.get("starPlayer") or {}
    return {
        "battle_time": item["battleTime"],
        "mode": b.get("mode") or ev.get("mode", ""),
        "map": ev.get("map", ""),
        "type": b.get("type", ""),
        "result": b.get("result", ""),
        "rank": b.get("rank", ""),
        "trophy_change": b.get("trophyChange", 0),
        "brawler": brawler.get("name", ""),
        "power": brawler.get("power", ""),
        "brawler_trophies_before": brawler.get("trophies", ""),
        "duration_s": b.get("duration", ""),
        "star_player": star.get("tag") == TAG if star else "",
    }


def read_times(path):
    if not os.path.exists(path):
        return set()
    with open(path, newline="", encoding="utf-8") as f:
        return {r["battle_time"] for r in csv.DictReader(f)}


def append(path, fields, rows):
    new_file = not os.path.exists(path)
    with open(path, "a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        if new_file:
            w.writeheader()
        w.writerows(rows)


def last_trophies():
    if not os.path.exists(TROPHIES_CSV):
        return None
    with open(TROPHIES_CSV, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    return int(rows[-1]["trophies"]) if rows else None


def main():
    os.makedirs("data", exist_ok=True)

    log = get("/battlelog").get("items", [])
    seen = read_times(BATTLES_CSV)
    new = [to_row(i) for i in log if i["battleTime"] not in seen]
    new.sort(key=lambda r: r["battle_time"])

    if seen and log and len(new) == len(log):
        print("WARNING: all 25 games in the log are new - some older games may have been missed.")

    if new:
        append(BATTLES_CSV, BATTLE_FIELDS, new)

    player = get("")
    if player["trophies"] != last_trophies():
        append(TROPHIES_CSV, ["time", "trophies", "highest_trophies"], [{
            "time": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
            "trophies": player["trophies"],
            "highest_trophies": player["highestTrophies"],
        }])

    print(f"{len(new)} new games, total trophies {player['trophies']}")


if __name__ == "__main__":
    main()
