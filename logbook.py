#!/usr/bin/env python3
"""
PathToFluent Logbook - keep a log of the time you spend with a language.

Add a show, a course or a book with its episodes, lessons or chapters, and tick
them off one at a time with the minutes you spent. Time can also be logged
against a lesson you have not finished yet. A single video, podcast episode or
conversation is logged on its own. Each language has its own log, saved as a
plain file in a folder you choose.

Requirements: Python 3.9+. Nothing to install.
Run:          python3 logbook.py
The interface opens in your browser. Nothing leaves your computer.
"""
import argparse, datetime, html, json, os, re, secrets, shutil, string, sys, threading, uuid, webbrowser
import ssl, urllib.error, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import urllib.parse
from urllib.parse import urlparse, parse_qs, urlencode

APP, VERSION = "PathToFluent Logbook", "0.5.0"
FORMAT = 2
TOKEN = secrets.token_urlsafe(16)
TYPES = ["show", "course", "book", "podcast", "reading", "conversation", "other"]
WORDS = {"show": "Episode", "course": "Lesson", "book": "Chapter", "podcast": "Episode", "reading": "Chapter",
         "conversation": "Session", "other": "Part"}     # what a part is called, until you say otherwise
MAX_MINUTES = 1440
MAX_PARTS = 500
KEEP_BACKUPS = 10
DEFAULT_LANGUAGES = [{"code": "es", "name": "Spanish"}]
DEFAULT_SETTINGS = {"folder": "", "languages": DEFAULT_LANGUAGES, "current": "", "week_start": 0,
                    "lookups": True, "tmdb_key": "", "stats_folder": ""}
STATS_FILE = "waypoint_stats.json"      # written by PathToFluent Waypoint; Logbook only reads it
LOCK = threading.Lock()


class LogError(Exception):
    """The log file exists but can't be used. Nothing may be saved over it."""


# ───────────────────────────── settings ─────────────────────────────
def settings_path():
    return os.environ.get("LOGBOOK_SETTINGS") or os.path.join(
        os.path.expanduser("~"), ".pathtofluent", "logbook-settings.json")


def load_settings():
    s = dict(DEFAULT_SETTINGS)
    try:
        with open(settings_path(), encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict):
            s.update({k: data[k] for k in DEFAULT_SETTINGS if k in data})
    except (OSError, ValueError):
        pass
    return s


def save_settings(s):
    p = settings_path()
    os.makedirs(os.path.dirname(p), exist_ok=True)
    write_json(p, {k: s[k] for k in DEFAULT_SETTINGS if k in s})


# ───────────────────────────── the log file ─────────────────────────────
def write_json(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write("\n")
    os.replace(tmp, path)


def new_id():
    return uuid.uuid4().hex[:12]


def now_stamp():
    return datetime.datetime.now().isoformat(timespec="seconds")


def empty_log(lang):
    return {"app": APP, "format": FORMAT, "language": lang, "items": [], "oneoffs": [], "milestones": []}


def new_part(name):
    return {"id": new_id(), "name": name, "done": "", "sessions": []}


def new_session(date, minutes, note="", sid=None, added=None):
    """One stretch of time logged against a part, on one day."""
    return {"id": sid or new_id(), "date": date, "minutes": minutes, "note": note,
            "added": now_stamp() if added is None else added}


def part_minutes(p):
    return sum(s["minutes"] for s in p["sessions"])


def log_path(folder, lang):
    return os.path.join(folder, "logbook-%s.json" % lang)


def backups(folder, lang):
    d = os.path.join(folder, "backups")
    name = re.compile(r"logbook-%s-\d{8}-\d{6}-\d+\.json$" % re.escape(lang))
    try:
        names = sorted(n for n in os.listdir(d) if name.match(n))
    except OSError:
        names = []
    return [os.path.join(d, n) for n in names]


def kept_copy(folder, lang):
    """Where a log written before 0.5.0 is kept, exactly as it was, when it is brought forward. Never tidied away."""
    return os.path.join(folder, "backups", "logbook-%s-before-0.5.0.json" % lang)


def is_minutes(m):
    return isinstance(m, int) and not isinstance(m, bool)


def check_log(data, lang):
    """The log, checked. A log written before 0.5.0 (a plain list of entries) is turned into this shape."""
    if not isinstance(data, dict):
        raise ValueError("not a Logbook file")
    upgraded = False
    if isinstance(data.get("entries"), list) and "items" not in data:
        data, upgraded = from_entries(data, lang), True
    for k in ("items", "oneoffs"):
        if not isinstance(data.get(k), list):
            raise ValueError("not a Logbook file")
    for i in data["items"]:
        if not isinstance(i, dict) or not i.get("id") or not i.get("title") or not isinstance(i.get("parts"), list):
            raise ValueError("an item is incomplete")
        if i.get("finished"):
            datetime.date.fromisoformat(i["finished"])
        for p in i["parts"]:
            if not isinstance(p, dict) or not p.get("id") or not p.get("name") or not isinstance(p.get("sessions"), list):
                raise ValueError("a part of \"%s\" is incomplete" % i["title"])
            if p.get("done"):
                datetime.date.fromisoformat(p["done"])
            for s in p["sessions"]:
                if not isinstance(s, dict) or not s.get("id") or not is_minutes(s.get("minutes")) or "date" not in s:
                    raise ValueError("time logged against \"%s\" is incomplete" % i["title"])
                datetime.date.fromisoformat(s["date"])
    for o in data["oneoffs"]:
        if not isinstance(o, dict) or not o.get("id") or not is_minutes(o.get("minutes")) or "date" not in o:
            raise ValueError("an entry is incomplete")
        datetime.date.fromisoformat(o["date"])
    if not isinstance(data.setdefault("milestones", []), list):
        raise ValueError("not a Logbook file")
    data.setdefault("language", lang)
    if upgraded:
        data["_upgraded"] = True
    return data


def load_log(folder, lang):
    """The log as a dict. A missing file is an empty log; a damaged one raises LogError."""
    p = log_path(folder, lang)
    if not os.path.exists(p):
        return empty_log(lang)
    try:
        with open(p, encoding="utf-8") as f:
            return check_log(json.load(f), lang)
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as err:
        old = backups(folder, lang)
        hint = ("The newest backup is %s." % os.path.basename(old[-1])) if old else "There is no backup yet."
        raise LogError("The log file %s can't be read (%s). Nothing will be saved until it is fixed or "
                       "restored. %s" % (os.path.basename(p), err, hint))


def save_log(folder, lang, data, now=None):
    """Keep the previous version as a backup (the last 10), then write the log."""
    upgraded = data.pop("_upgraded", None)
    p = log_path(folder, lang)
    if os.path.exists(p):
        d = os.path.join(folder, "backups")
        os.makedirs(d, exist_ok=True)
        if upgraded and not os.path.exists(kept_copy(folder, lang)):
            shutil.copy2(p, kept_copy(folder, lang))
        stamp = (now or datetime.datetime.now()).strftime("%Y%m%d-%H%M%S-%f")
        shutil.copy2(p, os.path.join(d, "logbook-%s-%s.json" % (lang, stamp)))
        for old in backups(folder, lang)[:-KEEP_BACKUPS]:
            os.remove(old)
    write_json(p, data)


# ───────────────────────────── a log written before 0.5.0 ─────────────────────────────
NUM_TAIL = re.compile(r"^(.*?)(\d+)$")
EPISODE = re.compile(r"^(.+?)[\s._\-–]*\b(?:S(\d{1,2})\s*E(\d{1,3})|(\d{1,2})x(\d{1,3}))$", re.I)
PART_WORDS = {"lesson", "episode", "ep", "part", "chapter", "unit", "module", "section", "day", "week",
              "lección", "leccion", "capítulo", "capitulo", "episodio", "unidad",
              "leçon", "lecon", "chapitre", "épisode", "partie", "unité"}
SERIES_TYPES = ("show", "course", "book", "podcast", "reading")      # things that come in numbered parts


def split_title(title, kind="course"):
    """'Pimsleur Level 1 Lesson 4' -> ('Pimsleur Level 1', 'Lesson 4'); 'Salvador S01E01' -> ('Salvador', 'S01E01').
    A title that names no part gives (title, ''). A show needs an episode number or a word such as 'Episode':
    a bare number at the end of a show's title is usually part of its name."""
    t = " ".join(str(title).split())
    m = EPISODE.match(t)
    if m:
        name = m.group(1).strip(" .:#-–")
        if name:
            return name, "S%02dE%02d" % (int(m.group(2) or m.group(4)), int(m.group(3) or m.group(5)))
    m = NUM_TAIL.match(t)
    if not m or not m.group(1).strip():
        return t, ""
    words, part = m.group(1).rstrip(" .:#-–").split(), m.group(2)
    worded = len(words) > 1 and words[-1].lower() in PART_WORDS
    if worded:
        part = words[-1] + " " + part
        words = words[:-1]
    elif kind == "show":
        return t, ""
    name = " ".join(words).strip(" .:#-–")
    return (name, part) if name else (t, "")


def from_entries(old, lang):
    """A log that recorded each session under a title of its own -> shows, courses and books with their parts.

    'Pimsleur Level 1 Lesson 4' becomes the ticked part 'Lesson 4' of the course 'Pimsleur Level 1'. An entry
    that names no part, or that has a link, stays a single entry. Minutes, dates, notes and links are kept."""
    log, by = empty_log(lang), {}
    for e in old["entries"]:
        if not isinstance(e, dict) or not is_minutes(e.get("minutes")) or "date" not in e:
            raise ValueError("an entry is incomplete")
        datetime.date.fromisoformat(e["date"])
    for e in sorted(old["entries"], key=lambda e: (e["date"], str(e.get("added", "")))):
        kind = e.get("type") if e.get("type") in TYPES else "other"
        title = " ".join(str(e.get("title") or "Untitled").split())[:200]
        name, part = (title, "") if e.get("link") or kind not in SERIES_TYPES else split_title(title, kind)
        if not part:
            log["oneoffs"].append({"id": e.get("id") or new_id(), "title": title, "type": kind, "date": e["date"],
                                   "minutes": e["minutes"], "note": str(e.get("note") or ""),
                                   "link": str(e.get("link") or ""), "added": str(e.get("added") or "")})
            continue
        it = by.get((name.lower(), kind))
        if not it:
            it = by[(name.lower(), kind)] = {"id": new_id(), "title": name, "type": kind, "link": "", "note": "",
                                             "added": str(e.get("added") or ""), "finished": "", "parts": []}
            log["items"].append(it)
        p = next((x for x in it["parts"] if x["name"].lower() == part.lower()), None)
        if not p:
            p = new_part(part)
            it["parts"].append(p)
        p["sessions"].append(new_session(e["date"], e["minutes"], str(e.get("note") or ""), e.get("id"),
                                         str(e.get("added") or "")))
        p["done"] = max(p["done"], e["date"])
    for m in old.get("milestones") or []:
        if not isinstance(m, dict):
            continue
        title = " ".join(str(m.get("title") or "").split()).lower()
        its = [i for i in log["items"] if i["title"].lower() == title] if m.get("kind") == "finished" else []
        it = next((i for i in its if i["type"] == m.get("type")), its[0] if its else None)
        if it and not it["finished"]:
            try:
                it["finished"] = datetime.date.fromisoformat(str(m.get("date"))).isoformat()
            except ValueError:
                it = None
        if it:
            m = dict(m, id="finished-" + it["id"], item=it["id"], type=it["type"])
        log["milestones"].append(m)
    return log


# ───────────────────────────── rules: what was typed ─────────────────────────────
def find(rows, rid, what):
    for r in rows:
        if r.get("id") == rid:
            return r
    raise ValueError("That %s no longer exists." % what)


def clean_link(raw):
    link = str(raw or "").strip()[:500]
    if link and not re.match(r"https?://", link):
        raise ValueError("A link must start with http:// or https://")
    return link


def clean_day(raw, today):
    """A checked date, today if none was given. Never in the future."""
    try:
        day = datetime.date.fromisoformat(str(raw or today.isoformat()))
    except ValueError:
        raise ValueError("That date isn't valid.")
    if day > today:
        raise ValueError("The date can't be in the future.")
    return day.isoformat()


def clean_time(raw, today):
    """Checked minutes, date and note, or ValueError with a plain message."""
    m = raw.get("minutes")
    if isinstance(m, str) and m.strip().isdigit():
        m = int(m.strip())
    if not is_minutes(m):
        raise ValueError("Enter the minutes you spent.")
    if not 1 <= m <= MAX_MINUTES:
        raise ValueError("The minutes must be between 1 and %d." % MAX_MINUTES)
    return {"date": clean_day(raw.get("date"), today), "minutes": m, "note": str(raw.get("note") or "").strip()[:500]}


def clean_title(raw):
    title = " ".join(str(raw or "").split())
    if not title:
        raise ValueError("Say what it is: give it a title.")
    if len(title) > 200:
        raise ValueError("That title is too long (200 characters at most).")
    return title


def clean_type(raw):
    if raw not in TYPES:
        raise ValueError("Choose a type.")
    return raw


def clean_names(raw):
    """Part names from a list, or from text with one name on each line. Blank lines are skipped."""
    if isinstance(raw, str):
        raw = raw.splitlines()
    names, seen = [], set()
    for n in raw or []:
        n = " ".join(str(n).split())[:100]
        if not n:
            continue
        if n.lower() in seen:
            raise ValueError("Two parts are both called \"%s\". Give each its own name." % n)
        seen.add(n.lower())
        names.append(n)
    if len(names) > MAX_PARTS:
        raise ValueError("That is too many parts (%d at most)." % MAX_PARTS)
    return names


LENGTH = re.compile(r"\((?:(\d{1,2})\s*h(?:rs?|ours?)?)?\s*(?:(\d{1,4})\s*m(?:ins?|inutes?)?)?\)\s*$", re.I)


def name_minutes(name):
    """The length written at the end of a part's name, as in "3. Natanz (37 min)" or "(1 h 10 min)". 0 if none."""
    m = LENGTH.search(str(name or ""))
    if not m or not (m.group(1) or m.group(2)):
        return 0
    total = int(m.group(1) or 0) * 60 + int(m.group(2) or 0)
    return total if 1 <= total <= MAX_MINUTES else 0


def make_names(count, word, start=1):
    """'Chapter 1' to 'Chapter 15' from a count and what a part is called."""
    if isinstance(count, str) and count.strip().isdigit():
        count = int(count.strip())
    if not is_minutes(count) or not 1 <= count <= MAX_PARTS:
        raise ValueError("Say how many parts it has (1 to %d), or type their names." % MAX_PARTS)
    word = " ".join(str(word or "").split())[:40] or "Part"
    return ["%s %d" % (word, n) for n in range(start, start + count)]


# ───────────────────────────── rules: shows, courses and books ─────────────────────────────
def clean_item(log, raw, skip_id=None):
    title, kind = clean_title(raw.get("title")), clean_type(raw.get("type"))
    for i in log["items"]:
        if i["id"] != skip_id and i["title"].lower() == title.lower() and i["type"] == kind:
            raise ValueError("You already have a %s called \"%s\"%s." % (
                kind, i["title"], ". It is finished: tick \"Show finished\" to see it" if i.get("finished") else ""))
    return {"title": title, "type": kind, "link": clean_link(raw.get("link")),
            "note": str(raw.get("note") or "").strip()[:500]}


def item_add(log, raw):
    """Add something with parts to tick off: either their names, or how many there are and what one is called."""
    it = clean_item(log, raw)
    names = clean_names(raw.get("parts")) or make_names(raw.get("count"), raw.get("word") or WORDS[it["type"]])
    it.update(id=new_id(), added=now_stamp(), finished="", parts=[new_part(n) for n in names])
    log["items"].append(it)
    return {"ok": True, "id": it["id"]}


def item_edit(log, iid, raw):
    """Change an item. 'todo', when given, is the list of parts still to do: ticked parts are always kept."""
    it = find(log["items"], iid, "item")
    fields = clean_item(log, raw, skip_id=iid)
    done_now = False
    if "todo" in raw:
        names = clean_names(raw["todo"])
        ticked = [p for p in it["parts"] if p["done"]]
        waiting = [p for p in it["parts"] if not p["done"]]
        clash = {p["name"].lower() for p in ticked} & {n.lower() for n in names}
        if clash:
            raise ValueError("\"%s\" is already ticked. Give the new part another name."
                             % next(p["name"] for p in ticked if p["name"].lower() in clash))
        if not ticked and not names:
            raise ValueError("Keep at least one part.")
        if len(ticked) + len(names) > MAX_PARTS:
            raise ValueError("That is too many parts (%d at most)." % MAX_PARTS)
        if len(names) == len(waiting):                   # same number of lines: each keeps its place, maybe renamed
            for p, n in zip(waiting, names):
                p["name"] = n
        else:
            wanted = {n.lower() for n in names}
            lost = [p for p in waiting if p["name"].lower() not in wanted and p["sessions"]]
            if lost:
                raise ValueError("\"%s\" has time logged against it. Keep it on the list, or remove that time first."
                                 % lost[0]["name"])
            have = {p["name"].lower() for p in waiting}
            it["parts"] = ([p for p in it["parts"] if p["done"] or p["name"].lower() in wanted]
                           + [new_part(n) for n in names if n.lower() not in have])
        if it["finished"] and not waiting and names:
            reopen(log, it)                              # more to do now, so it is no longer finished
        done_now = bool(waiting) and not names           # the last parts still to do were taken off the list
    it.update(fields)
    if done_now:
        settle(log, it)
    for m in log["milestones"]:
        if m.get("id") == "finished-" + iid:
            m.update(title=it["title"], type=it["type"], label="Finished %s" % it["title"])
    return {"ok": True}


def item_delete(log, iid, sure=False):
    """Delete an item. If time is logged against it, that time goes with it, which has to be asked for."""
    it = find(log["items"], iid, "item")
    if any(p["sessions"] for p in it["parts"]) and not sure:
        raise ValueError("That has time logged against it. Deleting it takes that time off your totals.")
    log["items"].remove(it)
    log["milestones"] = [m for m in log["milestones"] if m.get("id") != "finished-" + iid]
    return {"ok": True}


def finish(log, it, day):
    it["finished"] = day
    log["milestones"] = [m for m in log["milestones"] if m.get("id") != "finished-" + it["id"]]
    log["milestones"].append({"id": "finished-" + it["id"], "kind": "finished", "item": it["id"], "type": it["type"],
                              "title": it["title"], "date": day, "label": "Finished %s" % it["title"],
                              "recorded": utc_stamp()})


def reopen(log, it):
    it["finished"] = ""
    log["milestones"] = [m for m in log["milestones"] if m.get("id") != "finished-" + it["id"]]


def settle(log, it):
    """With every part ticked the item is finished, dated the day of its latest part."""
    if not it["finished"] and it["parts"] and all(p["done"] for p in it["parts"]):
        finish(log, it, max(p["done"] for p in it["parts"]))


def item_finish(log, iid, today):
    """Mark an item finished by hand, whatever is still unticked."""
    it = find(log["items"], iid, "item")
    if not it["finished"]:
        finish(log, it, today.isoformat())
    return {"ok": True}


def item_reopen(log, iid):
    reopen(log, find(log["items"], iid, "item"))
    return {"ok": True}


def part_log(log, iid, pid, raw, today, tick=False):
    """Log time against a part. With `tick` the part is ticked as well; the minutes may then be left
    out if time is already logged against it."""
    it = find(log["items"], iid, "item")
    p = find(it["parts"], pid, "part")
    m = raw.get("minutes")
    blank = m is None or (isinstance(m, str) and not m.strip())
    if tick and blank and p["sessions"]:
        day = clean_day(raw.get("date"), today)
    else:
        c = clean_time(raw, today)
        day = c["date"]
        p["sessions"].append(new_session(day, c["minutes"], c["note"]))
    if tick:
        p["done"] = day
        if it["finished"] and all(x["done"] for x in it["parts"]):
            finish(log, it, max(x["done"] for x in it["parts"]))        # a changed date moves the finish with it
        settle(log, it)
    return {"ok": True, "finished": bool(it["finished"])}


def part_undo(log, iid, pid):
    """Untick a part. The time logged against it stays. A finished item is open again."""
    it = find(log["items"], iid, "item")
    find(it["parts"], pid, "part")["done"] = ""
    if it["finished"]:
        reopen(log, it)
    return {"ok": True}


def session_edit(log, iid, pid, sid, raw, today):
    """Change the minutes or the day of one stretch of time logged against a part."""
    p = find(find(log["items"], iid, "item")["parts"], pid, "part")
    c = clean_time(dict(raw, note=raw.get("note") or ""), today)
    find(p["sessions"], sid, "entry").update(date=c["date"], minutes=c["minutes"], note=c["note"])
    return {"ok": True}


def session_delete(log, iid, pid, sid):
    """Take one stretch of time off a part. The part stays ticked or open, as it was."""
    p = find(find(log["items"], iid, "item")["parts"], pid, "part")
    p["sessions"].remove(find(p["sessions"], sid, "entry"))
    return {"ok": True}


# ───────────────────────────── rules: one-offs ─────────────────────────────
def clean_oneoff(raw, today):
    c = clean_time(raw, today)
    return dict(c, title=clean_title(raw.get("title")), type=clean_type(raw.get("type")), link=clean_link(raw.get("link")))


def oneoff_add(log, raw, today, again=False):
    """Log a single video, article or session on its own. The same title can be logged as often as you like."""
    o = clean_oneoff(raw, today)
    same = any(x["date"] == o["date"] and x["minutes"] == o["minutes"] and x["title"].lower() == o["title"].lower()
               for x in log["oneoffs"])
    if same and not again:
        return {"duplicate": True}
    o.update(id=new_id(), added=now_stamp())
    log["oneoffs"].append(o)
    return {"ok": True, "id": o["id"]}


def oneoff_edit(log, oid, raw, today):
    find(log["oneoffs"], oid, "entry").update(clean_oneoff(raw, today))
    return {"ok": True}


def oneoff_delete(log, oid):
    log["oneoffs"].remove(find(log["oneoffs"], oid, "entry"))
    return {"ok": True}


# ───────────────────────────── rules: totals ─────────────────────────────
def rows(log):
    """Everything that took time, as one list: each stretch logged against a part, and each single entry."""
    out = [{"kind": "session", "id": s["id"], "item": i["id"], "part_id": p["id"], "date": s["date"],
            "minutes": s["minutes"], "type": i["type"], "title": i["title"], "part": p["name"],
            "note": s.get("note", ""), "link": "", "added": s.get("added", "")}
           for i in log["items"] for p in i["parts"] for s in p["sessions"]]
    out += [{"kind": "oneoff", "id": o["id"], "item": "", "part_id": "", "date": o["date"], "minutes": o["minutes"],
             "type": o.get("type", "other"), "title": o.get("title", ""), "part": "", "note": o.get("note", ""),
             "link": o.get("link", ""), "added": o.get("added", "")} for o in log["oneoffs"]]
    return out


def ordered(entries):
    """Newest day first; within a day, the most recently added first."""
    out = sorted(enumerate(entries), key=lambda p: (p[1]["date"], p[1].get("added", ""), p[0]), reverse=True)
    return [x for _, x in out]


def streak(entries, today):
    """Days in a row with something logged, ending today or yesterday."""
    days = {x["date"] for x in entries}
    d = today if today.isoformat() in days else today - datetime.timedelta(days=1)
    n = 0
    while d.isoformat() in days:
        n += 1
        d -= datetime.timedelta(days=1)
    return n


def totals(entries, today, week_start=0):
    """Minutes for this week, this month and all time, each in total and by type."""
    week0 = today - datetime.timedelta(days=(today.weekday() - week_start) % 7)
    spans = {"week": lambda d: week0 <= d <= today,
             "month": lambda d: (d.year, d.month) == (today.year, today.month),
             "all": lambda d: True}
    out = {k: {"minutes": 0, "by_type": {}} for k in spans}
    for x in entries:
        d = datetime.date.fromisoformat(x["date"])
        for k, inside in spans.items():
            if inside(d):
                out[k]["minutes"] += x["minutes"]
                out[k]["by_type"][x.get("type", "other")] = out[k]["by_type"].get(x.get("type", "other"), 0) + x["minutes"]
    out["streak"] = streak(entries, today)
    out["entries"] = len(entries)
    out["week_from"] = week0.isoformat()
    return out


def item_view(it):
    """An item with its progress worked out: parts ticked, time so far, the next part, the usual minutes.
    Each part carries 'minutes' (everything logged against it) and 'length' (the minutes written in its name, or 0)."""
    parts = [dict(p, minutes=part_minutes(p), length=name_minutes(p["name"])) for p in it["parts"]]
    ticked = [(p["done"], n, p) for n, p in enumerate(parts) if p["done"]]
    latest = max(ticked, default=None, key=lambda t: t[:2])
    days = [s["date"] for p in parts for s in p["sessions"]] + [t[0] for t in ticked]
    nxt = next((p for p in parts if not p["done"]), None)
    return dict(it, parts=parts, done=len(ticked), total=len(parts), minutes=sum(p["minutes"] for p in parts),
                started=bool(days), last=max(days) if days else "", usual=latest[2]["minutes"] if latest else 0,
                next=nxt["id"] if nxt else "", next_name=nxt["name"] if nxt else "")


# ───────────────────────────── time stamps and steps ─────────────────────────────
def utc_stamp(now=None):
    """The moment something was recorded, in UTC, so stamps written on different machines compare correctly."""
    return (now or datetime.datetime.now(datetime.timezone.utc)).strftime("%Y-%m-%dT%H:%M:%S")


HOUR_STEPS, WORD_STEPS = ([10, 25, 50, 100], 100), ([100, 250, 500, 1000], 500)


def steps_upto(value, steps):
    """Every milestone step at or below `value`: the listed ones, then one every `then`."""
    firsts, then = steps
    out = [x for x in firsts if x <= value]
    x = firsts[-1] + then
    while x <= value:
        out.append(x)
        x += then
    return out


def next_step(value, steps):
    firsts, then = steps
    for x in firsts:
        if x > value:
            return x
    return (int(value - firsts[-1]) // then + 1) * then + firsts[-1]


# ───────────────────────────── card numbers ─────────────────────────────
def stats_path(settings):
    return os.path.join(settings.get("stats_folder") or settings.get("folder") or "", STATS_FILE)


def read_days(path, lang):
    """This language's lines from the Waypoint numbers file, oldest first. Missing file -> None."""
    if not os.path.isfile(path):
        return None
    try:
        with open(path, encoding="utf-8") as f:
            days = json.load(f)["days"]
        out = []
        for d in days:
            if d.get("language", lang) == lang:
                datetime.date.fromisoformat(d["date"])
                out.append(d)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        raise ValueError("The card numbers file can't be read. Logbook is showing time only.")
    return sorted(out, key=lambda d: d["date"])


def card_numbers(days, today):
    """The newest line, and how known words changed over the last 7 and 30 days where those days exist."""
    days = [d for d in days or [] if d["date"] <= today.isoformat()]
    if not days:
        return None
    num = lambda d, k: d[k] if is_minutes(d.get(k)) else None
    now = days[-1]

    def change(n):
        cut = (today - datetime.timedelta(days=n)).isoformat()
        then = [d for d in days if d["date"] <= cut]
        a, b = num(now, "known_words"), num(then[-1], "known_words") if then else None
        return a - b if a is not None and b is not None else None

    return {"date": now["date"], "known_words": num(now, "known_words"), "learning_words": num(now, "learning_words"),
            "cards_studied": num(now, "cards_studied"), "cards_waiting": num(now, "cards_waiting"),
            "change7": change(7), "change30": change(30)}


# ───────────────────────────── milestones ─────────────────────────────
def new_milestones(log, days, lang_name, today, now=None):
    """Hours and known-words milestones passed but not yet recorded. Each is dated the day it was first passed."""
    have = {m.get("id") for m in log.get("milestones", [])}
    stamp = utc_stamp(now)
    out, total = [], 0
    crossed = {}
    for x in sorted(rows(log), key=lambda x: x["date"]):
        before, total = total, total + x["minutes"]
        for h in steps_upto(total / 60, HOUR_STEPS):
            if h * 60 > before:
                crossed[h] = x["date"]
    for h in sorted(crossed):
        if "hours-%d" % h not in have:
            out.append({"id": "hours-%d" % h, "kind": "hours", "value": h, "date": min(crossed[h], today.isoformat()),
                        "label": "%s hours of %s" % (format(h, ","), lang_name), "recorded": stamp})
    reached = {}
    for d in days or []:
        k = d.get("known_words")
        if is_minutes(k) and d["date"] <= today.isoformat():
            for w in steps_upto(k, WORD_STEPS):
                reached.setdefault(w, d["date"])
    for w in sorted(reached):
        if "words-%d" % w not in have:
            out.append({"id": "words-%d" % w, "kind": "words", "value": w, "date": reached[w],
                        "label": "%s known words" % format(w, ","), "recorded": stamp})
    return out


def milestone_remove(log, mid):
    """Take a milestone off the list: a finished one by reopening its item, an hours one only if no longer earned."""
    m = find(log["milestones"], mid, "milestone")
    if m.get("kind") == "words":
        raise ValueError("A known-words milestone can't be removed.")
    if m.get("kind") == "finished" and any(i["id"] == m.get("item") for i in log["items"]):
        return item_reopen(log, m["item"])
    if m.get("kind") == "hours":
        minutes = sum(x["minutes"] for x in rows(log))
        if minutes >= m.get("value", 0) * 60:
            raise ValueError("You have %s logged, so that milestone stands. Take the time off first."
                             % ("%d h %d min" % divmod(minutes, 60)))
    log["milestones"].remove(m)
    return {"ok": True}


def progress(log, cards):
    """How far to the next hours and known-words milestones."""
    minutes = sum(x["minutes"] for x in rows(log))
    nh = next_step(minutes / 60, HOUR_STEPS)
    out = {"hours_next": nh, "minutes_to_go": nh * 60 - minutes, "words_next": None, "words_to_go": None}
    k = (cards or {}).get("known_words")
    if is_minutes(k):
        out["words_next"] = next_step(k, WORD_STEPS)
        out["words_to_go"] = out["words_next"] - k
    return out


# ───────────────────────────── the summary file ─────────────────────────────
def summary_path(folder, lang):
    return os.path.join(folder, "logbook_summary-%s.json" % lang)


def used_path(folder, lang):
    return os.path.join(folder, "logbook_summary_used-%s.json" % lang)


def last_used(folder, lang):
    """When the summary was last used for a post ('' if never). Written by mark_used, read here."""
    try:
        with open(used_path(folder, lang), encoding="utf-8") as f:
            v = json.load(f).get("used")
        datetime.datetime.fromisoformat(v)
        return v
    except (OSError, ValueError, TypeError, AttributeError):
        return ""


def mark_used(folder, lang, now=None):
    stamp = utc_stamp(now)
    write_json(used_path(folder, lang), {"used": stamp, "note": "UTC. Milestones recorded after this moment count as new."})
    return stamp


def span(entries, first, last):
    got = [x for x in ordered(entries) if first.isoformat() <= x["date"] <= last.isoformat()]
    by = {}
    for x in got:
        by[x["type"]] = by.get(x["type"], 0) + x["minutes"]
    minutes = sum(by.values())
    return {"from": first.isoformat(), "to": last.isoformat(), "minutes": minutes, "hours": round(minutes / 60, 1),
            "by_type": by, "entries": [{"date": x["date"], "type": x["type"], "title": x["title"], "part": x["part"],
                                        "minutes": x["minutes"], "note": x["note"]} for x in reversed(got)]}


def build_summary(log, lang, lang_name, cards, used, today, week_start=0):
    """What a post could be written from: only what was typed, and the numbers. No paths, no accounts, no links."""
    week0 = today - datetime.timedelta(days=(today.weekday() - week_start) % 7)
    es = rows(log)
    t = totals(es, today, week_start)
    dates = [x["date"] for x in es]
    views = [item_view(i) for i in log["items"]]
    recent = (today - datetime.timedelta(days=30)).isoformat()
    public = lambda m: {k: m.get(k) for k in ("date", "kind", "label", "value", "type") if m.get(k) is not None}
    ms = sorted(log.get("milestones", []), key=lambda m: (m.get("date", ""), m.get("recorded", "")))
    return {"app": APP, "format": 1, "language": lang, "language_name": lang_name, "date": today.isoformat(),
            "this_week": span(es, week0, week0 + datetime.timedelta(days=6)),
            "last_week": span(es, week0 - datetime.timedelta(days=7), week0 - datetime.timedelta(days=1)),
            "this_month": {"minutes": t["month"]["minutes"], "hours": round(t["month"]["minutes"] / 60, 1),
                           "by_type": t["month"]["by_type"]},
            "all_time": {"minutes": t["all"]["minutes"], "hours": round(t["all"]["minutes"] / 60, 1),
                         "by_type": t["all"]["by_type"], "entries": len(dates), "first_day": min(dates) if dates else None},
            "streak_days": t["streak"], "cards": cards,
            "in_progress": [{"title": v["title"], "type": v["type"], "parts_done": v["done"], "parts": v["total"],
                             "minutes": v["minutes"], "next": v["next_name"], "last_day": v["last"]}
                            for v in sorted(views, key=lambda v: v["last"], reverse=True)
                            if v["started"] and not v["finished"]],
            "not_started": [{"title": v["title"], "type": v["type"], "parts": v["total"]}
                            for v in views if not v["started"] and not v["finished"]],
            "finished_last_30_days": [{"title": v["title"], "type": v["type"], "date": v["finished"], "minutes": v["minutes"]}
                                      for v in sorted(views, key=lambda v: v["finished"]) if v["finished"] >= recent
                                      and v["finished"]],
            "next": progress(log, cards),
            "milestones_new": [public(m) for m in ms if m.get("recorded", "") > used],
            "milestones_all": [public(m) for m in ms], "summary_last_used": used or None}


def sync(settings, lang, today, log=None, save=False):
    """Record any new milestones and bring the summary file up to date. Returns (log, card numbers)."""
    folder = need_folder(settings)
    if log is None:
        log = load_log(folder, lang)
    try:
        days, note = read_days(stats_path(settings), lang), ""
    except ValueError as e:
        days, note = None, str(e)
    fresh = new_milestones(log, days, language_name(settings, lang), today)
    if fresh:
        log.setdefault("milestones", []).extend(fresh)
    if fresh or save or log.get("_upgraded"):
        save_log(folder, lang, log)
    numbers = card_numbers(days, today)
    summary = build_summary(log, lang, language_name(settings, lang), numbers, last_used(folder, lang), today,
                            settings.get("week_start", 0))
    try:
        with open(summary_path(folder, lang), encoding="utf-8") as f:
            same = json.load(f) == summary
    except (OSError, ValueError):
        same = False
    if not same:
        write_json(summary_path(folder, lang), summary)
    return log, {"numbers": numbers, "note": note}


# ───────────────────────────── lookups ─────────────────────────────
YT_ID = re.compile(r"^[\w-]{11}$")
LOOKUP_FAILED = "The lookup didn't work (%s). You can type the duration yourself."


def youtube_id(text):
    """The video id from a YouTube link, or None. Nothing else is ever fetched."""
    try:
        u = urlparse(str(text).strip())
        host = (u.hostname or "").lower()
    except ValueError:
        return None
    if u.scheme not in ("http", "https"):
        return None
    parts = [x for x in u.path.split("/") if x]
    if host == "youtu.be":
        vid = parts[0] if parts else ""
    elif host == "youtube.com" or host.endswith(".youtube.com"):
        if parts == ["watch"]:
            vid = (parse_qs(u.query).get("v") or [""])[0]
        elif len(parts) == 2 and parts[0] in ("shorts", "live", "embed"):
            vid = parts[1]
        else:
            return None
    else:
        return None
    return vid if YT_ID.match(vid) else None


def parse_youtube(page):
    """(title, seconds) from a YouTube watch page. Either may be None."""
    secs = None
    m = re.search(r'"lengthSeconds"\s*:\s*"?(\d+)', page)
    if m:
        secs = int(m.group(1))
    else:
        m = re.search(r'itemprop="duration"\s+content="PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?"', page)
        if m and any(m.groups()):
            h, mi, se = (int(g or 0) for g in m.groups())
            secs = h * 3600 + mi * 60 + se
    t = (re.search(r'<meta\s+property="og:title"\s+content="([^"]*)"', page)
         or re.search(r'<meta\s+name="title"\s+content="([^"]*)"', page))
    title = " ".join(html.unescape(t.group(1)).split()) if t else None
    return title or None, secs or None


CA_FILES = ["/etc/ssl/cert.pem", "/opt/homebrew/etc/ca-certificates/cert.pem", "/opt/homebrew/etc/openssl@3/cert.pem",
            "/usr/local/etc/openssl@3/cert.pem", "/etc/ssl/certs/ca-certificates.crt"]
GOOD_CONTEXT = []                 # the certificate set that worked last time
NO_CERTS = ("this Python can't check secure sites. On a Mac, open Applications > Python and run "
            "\"Install Certificates.command\", then try again")


def ssl_contexts():
    """Certificate sets to try, in order. Some Python installs on macOS ship with none of their own."""
    if GOOD_CONTEXT:
        yield GOOD_CONTEXT[0]
    yield ssl.create_default_context()
    files = []
    try:
        import certifi                # used only if it happens to be installed
        files.append(certifi.where())
    except Exception:
        pass
    for f in files + CA_FILES:
        if os.path.isfile(f):
            try:
                yield ssl.create_default_context(cafile=f)
            except (ssl.SSLError, OSError):
                pass


def http_get(url, headers=None, opener=urllib.request.urlopen):
    """Text of a page. Only ever called with YouTube, TMDB, Audible and Apple addresses built here."""
    req = urllib.request.Request(url, headers=dict({"User-Agent": "Mozilla/5.0 (PathToFluent Logbook)",
                                                    "Accept-Language": "en"}, **(headers or {})))
    for ctx in ssl_contexts():
        try:
            with opener(req, timeout=8, context=ctx) as r:
                text = r.read(4000000).decode("utf-8", "replace")
            GOOD_CONTEXT[:] = [ctx]
            return text
        except urllib.error.HTTPError as e:
            if e.code in (401, 403) and "themoviedb" in url:
                raise ValueError("TMDB rejected the key. Check it in Settings.")
            raise ValueError(LOOKUP_FAILED % ("the site answered %d" % e.code))
        except urllib.error.URLError as e:
            if isinstance(e.reason, ssl.SSLCertVerificationError):
                continue                               # try the next certificate set
            raise ValueError(LOOKUP_FAILED % ("no connection: %s" % (e.reason,)))
        except ssl.SSLCertVerificationError:
            continue
        except OSError as e:
            raise ValueError(LOOKUP_FAILED % ("no connection: %s" % (e,)))
    raise ValueError(LOOKUP_FAILED % NO_CERTS)


def minutes_of(seconds):
    return max(1, min(MAX_MINUTES, int(seconds / 60 + 0.5)))


def lookup_youtube(vid, get=http_get):
    link = "https://www.youtube.com/watch?v=" + vid
    title, secs = parse_youtube(get(link))
    if not secs:
        raise ValueError(LOOKUP_FAILED % "YouTube didn't give a length for that video")
    return {"source": "YouTube", "title": title or "", "minutes": minutes_of(secs), "link": link}


PODCAST_FAILED = "The lookup didn't work (%s). You can type the title and minutes yourself."
PODCAST_ID = re.compile(r"^[0-9]{1,20}$")
TITLE_MAX = 200


def podcast_ids(text):
    """(country, show, episode) from an Apple Podcasts link, or None. The episode is "" for a link to a show's own page."""
    try:
        u = urlparse(str(text).strip())
        host = (u.hostname or "").lower()
    except ValueError:
        return None
    if u.scheme not in ("http", "https") or host != "podcasts.apple.com":
        return None
    parts = [x for x in u.path.split("/") if x]
    country = parts.pop(0).lower() if parts and re.match(r"^[A-Za-z]{2}$", parts[0]) else "us"
    if not parts or parts[0] != "podcast" or not parts[-1].startswith("id") or not PODCAST_ID.match(parts[-1][2:]):
        return None
    episode = (parse_qs(u.query).get("i") or [""])[0]
    if episode and not PODCAST_ID.match(episode):
        return None
    return country, parts[-1][2:], episode


def podcast_title(show, episode):
    """The show's name, then the episode's, cut to fit a title."""
    show, episode = " ".join(str(show or "").split()), " ".join(str(episode or "").split())
    title = " - ".join(x for x in (show, episode) if x)
    return title if len(title) <= TITLE_MAX else title[:TITLE_MAX - 1].rstrip() + "…"


def lookup_podcast(country, show, episode, get=http_get):
    """An episode's title and length from Apple's public catalogue. No sign-in, no key. Only a show's latest episodes are listed."""
    if not episode:
        raise ValueError("That link is to a show, not to one episode. Open the episode in Apple Podcasts and paste its link.")
    try:
        text = get("https://itunes.apple.com/lookup?id=%s&entity=podcastEpisode&limit=200&country=%s" % (show, country))
    except ValueError as e:
        m = re.match(r"The lookup didn't work \((.*)\)\. You can", str(e), re.S)
        raise ValueError(PODCAST_FAILED % m.group(1)) if m else e
    try:
        found = json.loads(text).get("results") or []
    except (ValueError, AttributeError):
        raise ValueError(PODCAST_FAILED % "Apple's answer could not be read")
    found = [r for r in found if isinstance(r, dict)]
    ep = next((r for r in found if str(r.get("trackId")) == episode and r.get("kind") == "podcast-episode"), None)
    if not ep:
        raise ValueError(PODCAST_FAILED % ("Apple didn't list that episode; only a show's latest hundred or so are reached"
                                           if found else "Apple has no podcast at that link"))
    ms = ep.get("trackTimeMillis")
    if not isinstance(ms, (int, float)) or isinstance(ms, bool) or ms <= 0:
        raise ValueError(PODCAST_FAILED % "Apple didn't give a length for that episode")
    return {"source": "Apple Podcasts", "title": podcast_title(ep.get("collectionName"), ep.get("trackName")),
            "minutes": minutes_of(ms / 1000), "type": "podcast",
            "link": "https://podcasts.apple.com/%s/podcast/id%s?i=%s" % (country, show, episode)}


BOOK_FAILED = "The lookup didn't work (%s). You can type the chapters yourself."
AUDIBLE_SHOPS = ("com", "co.uk", "ca", "com.au", "de", "fr", "it", "es", "in", "co.jp", "com.br")
AUDIBLE_CODE = re.compile(r"^[A-Z0-9]{10}$")
CREDITS_UNDER = 60000             # chapters shorter than a minute are opening and end credits


def audible_code(text):
    """(shop, code) from a link to a book on an Audible site, or None. The shop is "com", "co.uk" and so on."""
    try:
        u = urlparse(str(text).strip())
        host = (u.hostname or "").lower()
    except ValueError:
        return None
    if u.scheme not in ("http", "https"):
        return None
    host = host[4:] if host.startswith("www.") else host
    if not host.startswith("audible.") or host[8:] not in AUDIBLE_SHOPS:
        return None
    parts = [x for x in u.path.split("/") if x]
    if len(parts) < 2 or parts[0] not in ("pd", "ac", "podcast"):
        return None
    return (host[8:], parts[-1]) if AUDIBLE_CODE.match(parts[-1]) else None


def audible_get(shop, path, query, get):
    if shop not in AUDIBLE_SHOPS:
        raise ValueError(BOOK_FAILED % "that is not an Audible site Logbook knows")
    try:
        text = get("https://api.audible.%s/1.0/%s?%s" % (shop, path, query))
    except ValueError as e:                              # the same reason, with advice that fits a book
        m = re.match(r"The lookup didn't work \((.*)\)\. You can", str(e), re.S)
        raise ValueError(BOOK_FAILED % (m.group(1) if m else e))
    try:
        data = json.loads(text)
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ValueError(BOOK_FAILED % "Audible's answer could not be read")
    return data


def people(rows):
    return ", ".join(str(r.get("name") or "").strip() for r in rows or [] if isinstance(r, dict) and r.get("name"))


def audible_book(p):
    title = " ".join(str(p.get("title") or "").split())
    m = p.get("runtime_length_min")
    return {"code": str(p.get("asin") or ""), "title": title, "by": people(p.get("authors")),
            "read_by": people(p.get("narrators")), "minutes": m if is_minutes(m) else 0}


def audible_search(title, shop="com", get=http_get):
    """Books on Audible matching a title, best first. At most five."""
    q = "title=%s&num_results=10&response_groups=contributors,media,product_attrs,product_desc" % urllib.parse.quote(title)
    found = [audible_book(p) for p in audible_get(shop, "catalog/products", q, get).get("products") or [] if isinstance(p, dict)]
    return [b for b in found if AUDIBLE_CODE.match(b["code"]) and b["title"] and b["minutes"]][:5]


def chapter_names(chapters):
    """Part names from Audible's chapters, each ending with its length. Credits are left out, sections are opened up."""
    flat = []

    def walk(rows, above):
        for c in rows or []:
            if not isinstance(c, dict):
                continue
            title = " ".join(str(c.get("title") or "").split())
            if c.get("chapters"):
                walk(c["chapters"], title)
            elif is_minutes(c.get("length_ms")) and c["length_ms"] >= CREDITS_UNDER:
                flat.append((above, title or "Chapter %d" % (len(flat) + 1), c["length_ms"]))
    walk(chapters, "")
    plain = [t.lower() for _, t, _ in flat]
    names, seen = [], set()
    for above, title, ms in flat[:MAX_PARTS]:
        if above and plain.count(title.lower()) > 1:
            title = "%s: %s" % (above, title)             # "Chapter 1" in two sections: say which
        tail, base, n = " (%d min)" % minutes_of(ms / 1000), title, 1
        while True:
            name = (base if n == 1 else "%s #%d" % (base, n))[:100 - len(tail)].rstrip() + tail
            if name.lower() not in seen:
                break
            n += 1
        seen.add(name.lower())
        names.append(name)
    return names


def lookup_audible(shop, code, get=http_get):
    """A book's title, author, length and chapters from Audible's public catalogue. No sign-in, no key."""
    if not AUDIBLE_CODE.match(str(code or "")):
        raise ValueError(BOOK_FAILED % "that is not an Audible book")
    p = audible_get(shop, "catalog/products/" + code,
                    "response_groups=contributors,media,product_attrs,product_desc", get).get("product")
    if not isinstance(p, dict) or not p.get("title"):
        raise ValueError(BOOK_FAILED % "Audible has no book at that link")
    info = (audible_get(shop, "content/%s/metadata" % code, "response_groups=chapter_info", get)
            .get("content_metadata") or {}).get("chapter_info") or {}
    parts = chapter_names(info.get("chapters"))
    if not parts:
        raise ValueError(BOOK_FAILED % "Audible gave no chapters for that book")
    return dict(audible_book(p), source="Audible", type="book", parts=parts,
                link="https://www.audible.%s/pd/%s" % (shop, code))


def lookup_book(text, settings, get=http_get, shop="com", code=""):
    """An Audible link, or a book chosen from a search, gives the book with its chapters. A title gives books to choose from."""
    if not settings.get("lookups", True):
        raise ValueError("Lookups are turned off in Settings.")
    text = " ".join(str(text or "").split())[:300]
    if code:
        return lookup_audible(shop, code, get)
    found = audible_code(text)
    if found:
        return lookup_audible(found[0], found[1], get)
    if re.match(r"^https?://", text, re.I):
        raise ValueError("Logbook can look up a book from its Audible link. For anything else, type the chapters yourself.")
    if len(text) < 2:
        raise ValueError("Type the book's title, or paste its Audible link.")
    books = audible_search(text, shop, get)
    if not books:
        raise ValueError("Audible has no book called \"%s\". Check the spelling, or type the chapters yourself." % text)
    return {"source": "Audible", "choices": books}


TMDB = "https://api.themoviedb.org/3"
SHOW_FAILED = "The lookup didn't work (%s). You can type the episodes yourself."
PLAIN_EPISODE = re.compile(r"^(episode|épisode|episodio|folge|aflevering)\s*#?\d+$", re.I)


def tmdb_get(path, params, key, get=http_get):
    headers = {}
    if len(key) > 40:                               # long token = v4 "read access token"
        headers["Authorization"] = "Bearer " + key
    else:                                           # short key = v3 API key
        params = dict(params, api_key=key)
    try:
        data = json.loads(get(TMDB + path + ("?" + urlencode(params) if params else ""), headers))
    except json.JSONDecodeError:
        data = None
    if not isinstance(data, dict):
        raise ValueError(LOOKUP_FAILED % "TMDB sent something unexpected")
    return data


def lookup_episode(title, key, get=http_get):
    m = EPISODE.match(" ".join(title.split()))
    if not m:
        raise ValueError("Write the episode like this: Show name S01E02")
    show, season, episode = m.group(1).strip(), int(m.group(2) or m.group(4)), int(m.group(3) or m.group(5))
    found = tmdb_get("/search/tv", {"query": show}, key, get).get("results") or []
    if not found:
        raise ValueError("TMDB doesn't know a show called \"%s\"." % show)
    try:
        ep = tmdb_get("/tv/%d/season/%d/episode/%d" % (int(found[0]["id"]), season, episode), {}, key, get)
    except ValueError as e:
        if "404" in str(e):
            raise ValueError("TMDB has no S%02dE%02d for %s." % (season, episode, found[0].get("name") or show))
        raise
    runtime = ep.get("runtime")
    if not is_minutes(runtime) or runtime < 1:
        raise ValueError("TMDB has no running time for that episode. You can type it yourself.")
    return {"source": "TMDB", "minutes": min(MAX_MINUTES, runtime), "show": found[0].get("name") or show}


def episode_names(seasons):
    """Part names for a show from TMDB's seasons: 'S01E02 Its title (52 min)'. Specials (season 0) are left out."""
    names, seen, minutes = [], set(), 0
    for s in seasons:
        n = s.get("season_number") if isinstance(s, dict) else None
        if not is_minutes(n) or n < 1:
            continue
        for ep in s.get("episodes") or []:
            e = ep.get("episode_number") if isinstance(ep, dict) else None
            head = "S%02dE%02d" % (n, e) if is_minutes(e) and e >= 0 else ""
            if not head or head in seen or len(names) >= MAX_PARTS:
                continue
            seen.add(head)
            title = " ".join(str(ep.get("name") or "").split())
            if PLAIN_EPISODE.match(title):
                title = ""
            rt = ep.get("runtime")
            rt = min(MAX_MINUTES, rt) if is_minutes(rt) and rt > 0 else 0
            tail = " (%d min)" % rt if rt else ""
            minutes += rt
            names.append((head + (" " + title if title else ""))[:100 - len(tail)].rstrip() + tail)
    return names, minutes


def lookup_show(text, settings, get=http_get, code=""):
    """A show's name gives shows to choose from. A chosen show gives its episodes, season by season, with their lengths."""
    if not settings.get("lookups", True):
        raise ValueError("Lookups are turned off in Settings.")
    key = settings.get("tmdb_key")
    if not key:
        raise ValueError("Add a TMDB key in Settings to look up a show's episodes.")
    if code:
        if not re.match(r"^\d{1,10}$", str(code)):
            raise ValueError(SHOW_FAILED % "that is not a show")
        show = tmdb_get("/tv/%s" % code, {}, key, get)
        if not show.get("name"):
            raise ValueError(SHOW_FAILED % "TMDB has no show there")
        numbers = [s.get("season_number") for s in show.get("seasons") or [] if isinstance(s, dict)]
        numbers = sorted(n for n in numbers if is_minutes(n) and n >= 1)[:40]
        names, minutes = episode_names([tmdb_get("/tv/%s/season/%d" % (code, n), {}, key, get) for n in numbers])
        if not names:
            raise ValueError(SHOW_FAILED % "TMDB lists no episodes for that show")
        return {"source": "TMDB", "type": "show", "title": " ".join(str(show["name"]).split())[:200], "parts": names,
                "minutes": minutes, "seasons": len(numbers), "link": "https://www.themoviedb.org/tv/%s" % code}
    text = " ".join(str(text or "").split())[:300]
    if len(text) < 2:
        raise ValueError("Type the show's name.")
    found = tmdb_get("/search/tv", {"query": text}, key, get).get("results") or []
    choices = []
    for r in found:
        if isinstance(r, dict) and is_minutes(r.get("id")) and r.get("name"):
            other = r.get("original_name") if r.get("original_name") != r.get("name") else ""
            choices.append({"code": str(r["id"]), "title": str(r["name"]), "by": str(r.get("first_air_date") or "")[:4],
                            "read_by": "", "also": str(other or ""), "minutes": 0})
    if not choices:
        raise ValueError("TMDB doesn't know a show called \"%s\". Check the spelling, or type the episodes yourself." % text)
    return {"source": "TMDB", "choices": choices[:5]}


def lookup(text, settings, get=http_get):
    """Fill in a duration from a YouTube link, an Apple Podcasts episode link, or a 'Show S01E02' title.
    Never signs in to anything."""
    if not settings.get("lookups", True):
        raise ValueError("Lookups are turned off in Settings.")
    text = str(text or "").strip()
    vid = youtube_id(text)
    if vid:
        return lookup_youtube(vid, get)
    pod = podcast_ids(text)
    if pod:
        return lookup_podcast(pod[0], pod[1], pod[2], get)
    if EPISODE.match(" ".join(text.split())):
        if not settings.get("tmdb_key"):
            raise ValueError("Add a TMDB key in Settings to look up episode lengths.")
        return lookup_episode(text, settings["tmdb_key"], get)
    raise ValueError("Logbook can look up YouTube links, Apple Podcasts episode links and titles like "
                     "\"Show name S01E02\". For anything else, type the duration yourself.")


# ───────────────────────────── actions ─────────────────────────────
def need_folder(settings):
    f = settings.get("folder") or ""
    if not f:
        raise ValueError("Choose a data folder first.")
    if not os.path.isdir(f):
        raise ValueError("The data folder can't be found: %s" % f)
    return f


def languages(settings):
    """The languages in settings, or Spanish alone if the list there can't be used."""
    got = [l for l in settings.get("languages") or [] if isinstance(l, dict) and LANG_CODE.match(str(l.get("code") or ""))]
    return [{"code": l["code"], "name": str(l.get("name") or l["code"])[:40]} for l in got] or list(DEFAULT_LANGUAGES)


def language_name(settings, lang):
    return next((l["name"] for l in languages(settings) if l["code"] == lang), lang)


def pick_lang(settings, wanted=""):
    """The language asked for, else the one used last, else the first."""
    codes = [l["code"] for l in languages(settings)]
    return next((c for c in (wanted, settings.get("current")) if c in codes), codes[0])


def lang_ok(settings, lang):
    if not any(l["code"] == lang for l in languages(settings)):
        raise ValueError("Unknown language.")
    return lang


def state(settings, lang, today):
    out = {"version": VERSION, "types": TYPES, "words": WORDS, "languages": languages(settings), "lang": lang,
           "lang_name": language_name(settings, lang), "folder": settings.get("folder") or "",
           "today": today.isoformat(), "configured": False, "error": "", "lookups": bool(settings.get("lookups", True)),
           "tmdb": bool(settings.get("tmdb_key")), "stats_folder": settings.get("stats_folder") or "",
           "items": [], "history": [], "titles": [], "totals": None, "milestones": [], "progress": None,
           "cards": {"numbers": None, "note": ""}}
    try:
        need_folder(settings)
    except ValueError as e:
        out["error"] = str(e) if settings.get("folder") else ""
        return out
    out["configured"] = True
    try:
        with LOCK:
            log, cards = sync(settings, lang, today)
    except LogError as e:
        out["error"] = str(e)
        return out
    except OSError as e:
        out["error"] = "Logbook can't write to the data folder: %s" % (e.strerror or e)
        return out
    es = rows(log)
    out["items"] = [item_view(i) for i in log["items"]]
    out["history"] = ordered(es)
    seen = set()
    for o in ordered(log["oneoffs"]):                    # titles of single entries used before, newest first
        if o["title"].lower() not in seen:
            seen.add(o["title"].lower())
            out["titles"].append({"title": o["title"], "type": o["type"], "minutes": o["minutes"]})
    out["totals"] = totals(es, today, settings.get("week_start", 0))
    out["milestones"] = sorted(log["milestones"], key=lambda m: (m.get("date", ""), m.get("recorded", "")), reverse=True)
    out["cards"] = cards
    out["progress"] = progress(log, cards["numbers"])
    return out


def change(settings, lang, today, fn):
    """Load the log, let `fn` change it, then save it and bring the summary up to date."""
    folder = need_folder(settings)
    with LOCK:
        log = load_log(folder, lang)
        out = fn(log)
        if not (isinstance(out, dict) and out.get("duplicate")):
            sync(settings, lang, today, log, save=True)
    return out


ACTIONS = {
    "/api/item/add": lambda log, r, today: item_add(log, r.get("item") or {}),
    "/api/item/edit": lambda log, r, today: item_edit(log, r.get("id"), r.get("item") or {}),
    "/api/item/delete": lambda log, r, today: item_delete(log, r.get("id"), bool(r.get("sure"))),
    "/api/item/finish": lambda log, r, today: item_finish(log, r.get("id"), today),
    "/api/item/reopen": lambda log, r, today: item_reopen(log, r.get("id")),
    "/api/part/log": lambda log, r, today: part_log(log, r.get("item"), r.get("part"), r, today),
    "/api/part/done": lambda log, r, today: part_log(log, r.get("item"), r.get("part"), r, today, tick=True),
    "/api/part/undo": lambda log, r, today: part_undo(log, r.get("item"), r.get("part")),
    "/api/session/edit": lambda log, r, today: session_edit(log, r.get("item"), r.get("part"), r.get("id"), r, today),
    "/api/session/delete": lambda log, r, today: session_delete(log, r.get("item"), r.get("part"), r.get("id")),
    "/api/oneoff/add": lambda log, r, today: oneoff_add(log, r.get("entry") or {}, today, bool(r.get("again"))),
    "/api/oneoff/edit": lambda log, r, today: oneoff_edit(log, r.get("id"), r.get("entry") or {}, today),
    "/api/oneoff/delete": lambda log, r, today: oneoff_delete(log, r.get("id")),
    "/api/milestone/remove": lambda log, r, today: milestone_remove(log, r.get("id")),
}


def set_folder(settings, path):
    path = os.path.abspath(os.path.expanduser(str(path or "").strip()))
    if not os.path.isdir(path):
        raise ValueError("That folder doesn't exist: %s" % path)
    if not os.access(path, os.W_OK):
        raise ValueError("Logbook can't write to that folder.")
    settings["folder"] = path
    save_settings(settings)
    return {"ok": True}


def set_options(settings, req):
    if "lookups" in req:
        settings["lookups"] = bool(req["lookups"])
    if "stats_folder" in req:
        f = str(req["stats_folder"] or "").strip()
        if f:
            f = os.path.abspath(os.path.expanduser(f))
            if not os.path.isdir(f):
                raise ValueError("That folder doesn't exist: %s" % f)
        settings["stats_folder"] = f
    if "tmdb_key" in req:
        key = str(req["tmdb_key"] or "").strip()
        if key and not re.match(r"^[\w.\-]{20,400}$", key):
            raise ValueError("That doesn't look like a TMDB key.")
        settings["tmdb_key"] = key
    save_settings(settings)
    return {"ok": True}


LANG_CODE = re.compile(r"^[a-z]{2,8}$")


def language_add(settings, raw):
    """Add a language. It gets a log of its own the first time something is saved in it."""
    raw = raw if isinstance(raw, dict) else {}
    code, name = str(raw.get("code") or "").strip().lower(), " ".join(str(raw.get("name") or "").split())[:40]
    if not name:
        raise ValueError("Give the language a name, such as French.")
    if not LANG_CODE.match(code):
        raise ValueError("Give it a short code of 2 to 8 letters, such as fr.")
    have = languages(settings)
    if any(l["code"] == code or l["name"].lower() == name.lower() for l in have):
        raise ValueError("You already have that language.")
    settings["languages"] = have + [{"code": code, "name": name}]
    settings["current"] = code
    save_settings(settings)
    return {"ok": True, "lang": code}


def set_current(settings, lang):
    """Remember the language the page is showing, so it opens there next time."""
    settings["current"] = lang_ok(settings, str(lang or ""))
    save_settings(settings)
    return {"ok": True, "lang": settings["current"]}


def list_dir(path):
    home = os.path.expanduser("~")
    path = os.path.abspath(os.path.expanduser(path or home))
    if not os.path.isdir(path):
        path = home
    dirs = []
    try:
        for e in os.scandir(path):
            try:
                if not e.name.startswith(".") and e.is_dir():
                    dirs.append(e.name)
            except OSError:
                pass
    except OSError as err:
        raise ValueError("Can't open that folder: %s" % err.strerror)
    places = [{"name": "Home", "path": home}]
    for n in ("Documents", "Desktop"):
        if os.path.isdir(os.path.join(home, n)):
            places.append({"name": n, "path": os.path.join(home, n)})
    if sys.platform == "darwin" and os.path.isdir("/Volumes"):
        places.append({"name": "Drives", "path": "/Volumes"})
    if os.name == "nt":
        places += [{"name": d + ":", "path": d + ":\\"} for d in string.ascii_uppercase if os.path.isdir(d + ":\\")]
    return {"path": path, "parent": os.path.dirname(path) or path, "sep": os.sep,
            "dirs": sorted(dirs, key=str.lower), "places": places}


# ───────────────────────────── web server ─────────────────────────────
class Handler(BaseHTTPRequestHandler):
    server_version = APP

    def log_message(self, *a):
        pass

    def _send(self, code, body, ctype="application/json"):
        if isinstance(body, (dict, list)):
            body = json.dumps(body).encode("utf-8")
        elif isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _ok(self):
        host = (self.headers.get("Host") or "").split(":")[0]
        if host not in ("127.0.0.1", "localhost"):
            return False
        return secrets.compare_digest(self.headers.get("X-Token") or "", TOKEN)

    def do_GET(self):
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path == "/":
            return self._send(200, PAGE.replace("__TOKEN__", TOKEN), "text/html; charset=utf-8")
        if not u.path.startswith("/api/") or not self._ok():
            return self._send(403, {"error": "Forbidden"})
        g = lambda k, d="": (q.get(k) or [d])[0]
        try:
            s = load_settings()
            if u.path == "/api/state":
                return self._send(200, state(s, pick_lang(s, g("lang")), datetime.date.today()))
            if u.path == "/api/ls":
                return self._send(200, list_dir(g("path")))
            if u.path == "/api/lookup":
                return self._send(200, lookup(g("q"), s))
            if u.path == "/api/book":
                return self._send(200, lookup_book(g("q"), s, code=g("code")))
            if u.path == "/api/show":
                return self._send(200, lookup_show(g("q"), s, code=g("code")))
            self._send(404, {"error": "Not found"})
        except Exception as e:
            self._send(400, {"error": str(e) or e.__class__.__name__})

    def do_POST(self):
        u = urlparse(self.path)
        if not u.path.startswith("/api/") or not self._ok():
            return self._send(403, {"error": "Forbidden"})
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n > 100000:
                raise ValueError("Too much data.")
            req = json.loads(self.rfile.read(n).decode("utf-8") or "{}")
            if not isinstance(req, dict):
                raise ValueError("Bad request.")
            s = load_settings()
            today = datetime.date.today()
            if u.path == "/api/folder":
                return self._send(200, set_folder(s, req.get("path")))
            if u.path == "/api/settings":
                return self._send(200, set_options(s, req))
            if u.path == "/api/language":
                return self._send(200, language_add(s, req["add"]) if "add" in req else set_current(s, req.get("to")))
            if u.path == "/api/quit":
                self._send(200, {"ok": True})
                return threading.Thread(target=self.server.shutdown, daemon=True).start()
            if u.path in ACTIONS:
                lang = lang_ok(s, req.get("lang") or pick_lang(s))
                return self._send(200, change(s, lang, today, lambda log: ACTIONS[u.path](log, req, today)))
            self._send(404, {"error": "Not found"})
        except Exception as e:
            self._send(400, {"error": str(e) or e.__class__.__name__})


# ───────────────────────────── interface ─────────────────────────────
PAGE = r"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>PathToFluent Logbook</title>
<style>
:root{--bg:#f4f4f1;--card:#fff;--ink:#1d1d1f;--mute:#6b6b70;--line:#e2e2dd;--acc:#2f6f5e;--acc2:#e7f1ee;--bad:#b3261e}
@media(prefers-color-scheme:dark){:root{--bg:#161617;--card:#212123;--ink:#ececec;--mute:#9a9aa0;--line:#333336;--acc:#6fc3ab;--acc2:#23332f;--bad:#ff8a80}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 -apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
header{display:flex;align-items:center;gap:12px;padding:18px 28px}header h1{font-size:20px;margin:0;letter-spacing:-.01em}
header span{color:var(--mute);font-size:13px;flex:1}main{max-width:960px;margin:0 auto;padding:0 20px 80px}
section{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:22px 24px;margin-bottom:18px}
section h2{margin:0 0 4px;font-size:16px}.hint{color:var(--mute);font-size:13px;margin:0 0 14px}
.row{display:flex;gap:10px;align-items:center;margin:10px 0;flex-wrap:wrap}
label{font-size:13px;color:var(--mute)}.f{display:flex;flex-direction:column;gap:4px}.f.grow{flex:1;min-width:200px}
input,select,textarea{font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:8px 10px}
textarea{width:100%;min-height:150px;resize:vertical}input[type=number]{width:96px}input:focus,select:focus,textarea:focus{outline:2px solid var(--acc);outline-offset:-1px}
button{font:inherit;border-radius:8px;border:1px solid var(--line);background:var(--card);color:inherit;padding:8px 14px;cursor:pointer}
button:hover{border-color:var(--acc)}button.primary{background:var(--acc);border-color:var(--acc);color:var(--card);font-weight:600}
button.small{padding:3px 10px;font-size:13px}button.bad:hover{border-color:var(--bad);color:var(--bad)}
.err{color:var(--bad);font-size:13px;white-space:pre-wrap}.hide{display:none!important}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}@media(max-width:720px){.tiles{grid-template-columns:repeat(2,1fr)}}
.tile{background:var(--bg);border-radius:10px;padding:12px 14px}.tile b{display:block;font-size:22px;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.tile small{color:var(--mute);font-size:12px}.tile .parts{color:var(--mute);font-size:12px;margin-top:4px}
table{border-collapse:collapse;width:100%;font-size:14px}th{text-align:left;font-size:12px;color:var(--mute);font-weight:500;padding:8px;border-bottom:1px solid var(--line)}
td{padding:8px;border-bottom:1px solid var(--line);vertical-align:top}td.n{font-variant-numeric:tabular-nums;white-space:nowrap}
td.act{white-space:nowrap;text-align:right}tr.cur td{background:var(--acc2)}.note{color:var(--mute);font-size:13px;display:block}
.tag{font-size:12px;border:1px solid var(--line);border-radius:999px;padding:1px 9px;color:var(--mute);white-space:nowrap}
.empty{color:var(--mute);padding:14px 4px}.mute{color:var(--mute);font-size:13px}
.findbox{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:12px 0}.pick{display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--line)}.pick>div{flex:1}
.item{border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin-bottom:12px}.item.fin{opacity:.8}
.head{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;cursor:pointer}.head .chev{color:var(--mute);width:12px}.head .name{font-weight:600;font-size:16px}.head .meta{margin-left:auto;color:var(--mute);font-size:13px;font-variant-numeric:tabular-nums}
.bar{height:6px;background:var(--bg);border-radius:999px;margin:10px 0 4px;overflow:hidden}.bar div{height:6px;background:var(--acc)}
.part{display:flex;gap:10px;align-items:center;padding:7px 0;border-top:1px solid var(--line);font-size:14px;flex-wrap:wrap}.part .mark{width:16px;color:var(--acc);text-align:center}
.part .pn{flex:1;min-width:120px}.part.done{color:var(--mute)}.part.on .pn{font-weight:600;color:var(--ink)}.part .when{min-width:120px;text-align:right;font-variant-numeric:tabular-nums}
.part input[type=number]{width:78px;padding:5px 8px}.part input[type=date]{padding:5px 8px}.acts{display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding-top:10px;border-top:1px solid var(--line)}
.mile{display:flex;gap:12px;align-items:baseline;padding:7px 0;border-bottom:1px solid var(--line)}.mile .when{color:var(--mute);font-size:13px;min-width:130px}.mile .what{flex:1;font-weight:600}
.opt{display:flex;gap:8px;align-items:center;font-size:14px;color:var(--ink)}
dialog{border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);padding:0;width:min(600px,94vw)}
dialog::backdrop{background:#0006}.dlg{padding:18px 20px}.places{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}
.places button{padding:4px 10px;font-size:13px;border-radius:999px}.path{font-size:12px;color:var(--mute);word-break:break-all}
.list{height:300px;overflow:auto;border:1px solid var(--line);border-radius:10px;margin:10px 0}
.list div{padding:7px 12px;cursor:pointer;border-bottom:1px solid var(--line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.list div:hover{background:var(--acc2)}.list .e{color:var(--mute);cursor:default}
.sess{flex-basis:100%;display:flex;gap:10px;align-items:center;padding:2px 0 2px 26px;flex-wrap:wrap}.sess input[type=number]{width:78px;padding:4px 8px}.sess input[type=date]{padding:4px 8px}
</style></head><body>
<header><h1>PathToFluent Logbook</h1><span id="sub">Your time with the language</span>
<select id="lang" class="hide" aria-label="Language"></select><button id="bset">Settings…</button><button id="quit">Quit</button></header>
<main>
<section id="setup" class="hide"><h2>Choose where to keep your log</h2>
<p class="hint">Logbook saves everything as plain files in one folder. Pick any folder you like; you can change it later.</p>
<div class="row"><button id="bsetup" class="primary">Choose a folder…</button></div></section>

<section id="broken" class="hide"><h2>The log can't be opened</h2><p class="err" id="brokenmsg"></p></section>

<section id="addbox"><h2 id="formtitle">Quick log</h2><p class="hint">For a one-off: a single video, a podcast episode, a conversation. Anything with episodes, lessons or chapters goes under Shows, courses and books.</p>
<form id="form" autocomplete="off" novalidate>
<div class="row"><div class="f grow"><label for="title">What</label><input id="title" maxlength="500" list="titles" placeholder="A title, or a YouTube or Apple Podcasts link"><datalist id="titles"></datalist></div>
<div class="f"><label for="type">Type</label><select id="type"></select></div>
<div class="f"><label for="minutes">Minutes</label><input id="minutes" type="number" min="1" max="1440" inputmode="numeric"></div>
<div class="f"><label for="date">Date</label><input id="date" type="date"></div></div>
<div class="row"><div class="f grow"><label for="note">Note (optional)</label><input id="note" maxlength="500"></div>
<div class="f grow"><label for="link">Link (optional)</label><input id="link" maxlength="500" placeholder="https://"></div>
<div class="f"><label>&nbsp;</label><button type="button" id="blook" title="Fill in the duration from a YouTube link, an Apple Podcasts episode link, or a title like Show name S01E02">Look up</button></div></div>
<div class="row"><button class="primary" id="save" type="submit">Add to log</button><button type="button" id="clear">Clear</button><button type="button" id="cancel" class="hide">Cancel</button>
<span class="err" id="formerr" role="alert"></span><span class="mute" id="looknote" role="status"></span></div>
</form></section>

<section id="totalsbox"><h2>Totals</h2><p class="hint" id="weekhint"></p><div class="tiles" id="tiles"></div></section>

<section id="itemsbox"><h2>Shows, courses and books</h2><p class="hint">Press Done when you finish an episode, lesson or chapter. Press Log to record time against one you have not finished. Either way the minutes count on the day you enter.</p>
<div id="items"></div>
<div class="row"><button id="badditem" type="button" class="primary">Add a show, course or book…</button>
<label class="opt hide" id="showdonerow"><input type="checkbox" id="showdone"> <span id="showdonetext"></span></label><span class="err" id="itemserr" role="alert"></span></div></section>

<section id="cardsbox"><h2>Cards</h2><p class="hint" id="cardshint"></p><div class="tiles" id="cardtiles"></div></section>

<section id="milebox"><h2>Milestones</h2><p class="hint" id="milehint"></p><div id="miles"></div><span class="err" id="mileerr" role="alert"></span></section>

<section id="listbox"><h2>History</h2><p class="hint">Everything you have logged, newest first.</p><div id="entries"></div></section>
</main>
<dialog id="fb"><div class="dlg"><b>Choose a folder</b><div class="places" id="fbplaces"></div><div class="path" id="fbpath"></div>
<div class="list" id="fblist"></div><div class="row" style="justify-content:flex-end"><span class="err" id="fberr" style="flex:1"></span><button id="fbpick" class="primary">Use this folder</button><button id="fbclose">Cancel</button></div></div></dialog>
<dialog id="set"><div class="dlg"><b>Settings</b>
<div class="row"><div class="f grow"><label>Data folder</label><div class="path" id="setfolder"></div></div><button id="bfolder">Change…</button></div>
<div class="row"><div class="f grow"><label>Card numbers from Waypoint: folder holding waypoint_stats.json</label><div class="path" id="setstats"></div></div><button id="bstats">Change…</button><button id="bstatsreset">Use the data folder</button></div>
<div class="row"><label class="opt"><input type="checkbox" id="lookups"> Look things up online: YouTube and Apple Podcasts links, episode lengths, a show's episodes, audiobooks on Audible</label></div>
<div class="row"><div class="f grow"><label for="tmdb">TMDB key, for shows and episode lengths (optional, free at themoviedb.org → Settings → API)</label><input id="tmdb" type="password" autocomplete="off" spellcheck="false"></div></div>
<p class="mute" id="tmdbstate"></p>
<div class="row"><div class="f"><label for="lname">Add a language</label><input id="lname" maxlength="40" placeholder="French" style="width:160px"></div>
<div class="f"><label for="lcode">Short code</label><input id="lcode" maxlength="8" placeholder="fr" style="width:80px"></div>
<div class="f"><label>&nbsp;</label><button id="ladd" type="button">Add</button></div><span class="mute" id="langlist"></span></div>
<div class="row" style="justify-content:flex-end"><span class="err" id="seterr" style="flex:1"></span><button id="setsave" class="primary">Save</button><button id="setclose">Close</button></div></div></dialog>
<dialog id="itemdlg"><div class="dlg"><b id="itemhead">Add a show, course or book</b>
<div id="ifindbox" class="findbox"><div class="row" style="margin-top:0"><div class="f grow"><label for="ifind">Find it (optional): a show's name, or an audiobook's title or Audible link</label><input id="ifind" maxlength="300" placeholder="Lupin"></div>
<div class="f"><label>&nbsp;</label><button id="ifindshow" type="button" title="Fill in the title and every episode from TMDB">Find show</button></div>
<div class="f"><label>&nbsp;</label><button id="ifindgo" type="button" title="Fill in the title and chapters from Audible's public catalogue">Find audiobook</button></div></div>
<div id="ifindlist"></div><span class="mute" id="ifindnote" role="status"></span></div>
<div class="row"><div class="f grow"><label for="ititle">Title</label><input id="ititle" maxlength="200"></div>
<div class="f"><label for="itype">Type</label><select id="itype"></select></div></div>
<div class="row"><div class="f"><label for="icount" id="icountlabel">How many parts?</label><input id="icount" type="number" min="1" max="500" inputmode="numeric"></div>
<div class="f"><label for="iword">Each one is called</label><input id="iword" maxlength="40" style="width:150px"></div>
<div class="f"><label>&nbsp;</label><button id="ifill" type="button">List them</button></div></div>
<div class="row"><div class="f grow"><label for="iparts" id="ipartslabel">Or type the names, one per line</label><textarea id="iparts" spellcheck="false"></textarea></div></div>
<div class="row"><div class="f grow"><label for="ilink">Link (optional)</label><input id="ilink" maxlength="500" placeholder="https://"></div>
<div class="f grow"><label for="inote">Note (optional)</label><input id="inote" maxlength="500"></div></div>
<div class="row" style="justify-content:flex-end"><span class="err" id="itemerr" style="flex:1"></span><button id="itemsave" class="primary">Save</button><button id="itemclose">Cancel</button></div></div></dialog>
<script>
const T="__TOKEN__",$=s=>document.querySelector(s);let S=null,editing=null,pending=null,itemEditing=null,lang="";const opened=new Set(),active={};
async function api(path,body){const o={headers:{"X-Token":T}};if(body){o.method="POST";o.body=JSON.stringify(Object.assign({lang},body));o.headers["Content-Type"]="application/json"}else path+=(path.includes("?")?"&":"?")+"lang="+encodeURIComponent(lang);
  const r=await fetch(path,o),d=await r.json().catch(()=>({error:"No answer from Logbook. Is it still running?"}));if(!r.ok)throw new Error(d.error||"Something went wrong.");return d}
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
const btn=(text,fn,cls)=>{const b=el("button","small"+(cls?" "+cls:""),text);b.type="button";b.onclick=fn;return b};
const dur=m=>{const h=Math.floor(m/60),r=m%60;return h?(r?h+" h "+r+" min":h+" h"):r+" min"};
const nice=d=>new Date(d+"T12:00:00").toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short",year:"numeric"});
const cap=s=>s[0].toUpperCase()+s.slice(1);
function show(id,on){$(id).classList.toggle("hide",!on)}
function opts(sel,list){const v=$(sel).value;$(sel).replaceChildren(...list.map(([val,text])=>{const o=el("option",null,text);o.value=val;return o}));if(list.some(l=>l[0]==v))$(sel).value=v}
function link(href){const a=el("a","note",href.replace(/^https?:\/\//,"").slice(0,60));a.href=href;a.target="_blank";a.rel="noopener noreferrer";return a}
async function load(){try{S=await api("/api/state")}catch(e){$("#formerr").textContent=e.message;return}
  lang=S.lang;opts("#lang",S.languages.map(l=>[l.code,l.name]));$("#lang").value=lang;show("#lang",S.languages.length>1);$("#sub").textContent="Your time with "+S.lang_name;
  const broken=S.configured&&S.error;show("#setup",!S.configured);show("#broken",!!broken);$("#brokenmsg").textContent=broken?S.error:"";
  const ready=S.configured&&!S.error;["#addbox","#totalsbox","#itemsbox","#cardsbox","#milebox","#listbox"].forEach(i=>show(i,ready));
  if(!S.configured&&S.error)$("#setup .hint").textContent=S.error+" Choose a folder to carry on.";
  if(!ready)return;
  ["#type","#itype"].forEach(i=>{if(!$(i).options.length)opts(i,S.types.map(t=>[t,cap(t)]))});
  $("#date").max=S.today;if(!$("#date").value)$("#date").value=S.today;
  $("#titles").replaceChildren(...S.titles.map(t=>{const o=el("option");o.value=t.title;return o}));
  tiles();cards();anki();miles();past()}
$("#lang").onchange=async e=>{const to=e.target.value;try{await api("/api/language",{to});lang=to;opened.clear();Object.keys(active).forEach(k=>delete active[k]);if(S&&S.totals)resetForm();await load()}catch(x){$("#formerr").textContent=x.message}};
function anki(){const c=S.cards,n=c.numbers,box=$("#cardtiles");box.replaceChildren();
  if(!n){$("#cardshint").textContent=c.note||"No card numbers for "+S.lang_name+" yet. In Anki, choose a \"Daily numbers folder\" in PathToFluent Waypoint's settings, then reconcile.";return}
  const f=v=>v==null?"–":v.toLocaleString(),ch=(v,d)=>v==null?"":(v>0?"+":"")+v.toLocaleString()+" in "+d+" days";
  $("#cardshint").textContent="From Waypoint, last updated "+nice(n.date)+". Not counted in your hours.";
  [["Known words",n.known_words,[ch(n.change7,7),ch(n.change30,30)].filter(Boolean).join(" · ")||"Changes show after a week"],["Words being learned",n.learning_words,""],
   ["Cards studied",n.cards_studied,"so far"],["Cards waiting",n.cards_waiting,"held until they have one new word"]].forEach(([name,v,sub])=>{
    const d=el("div","tile");d.append(el("small",null,name),el("b",null,f(v)),el("div","parts",sub));box.append(d)})}
function tiles(){const t=S.totals,box=$("#tiles");box.replaceChildren();
  const parts=o=>Object.entries(o.by_type).sort((a,b)=>b[1]-a[1]).map(([k,v])=>cap(k)+" "+dur(v)).join(" · ");
  [["This week",t.week],["This month",t.month],["All time",t.all]].forEach(([name,o])=>{const d=el("div","tile");d.append(el("small",null,name),el("b",null,dur(o.minutes)),el("div","parts",parts(o)||"Nothing yet"));box.append(d)});
  const d=el("div","tile");d.append(el("small",null,"Streak"),el("b",null,t.streak+(t.streak==1?" day":" days")),el("div","parts",t.entries+(t.entries==1?" entry":" entries")+" in all"));box.append(d);
  $("#weekhint").textContent="The week started on "+nice(t.week_from)+"."}
function cards(){const box=$("#items"),fin=S.items.filter(i=>i.finished),live=S.items.filter(i=>!i.finished);box.replaceChildren();
  show("#showdonerow",fin.length>0);$("#showdonetext").textContent="Show finished ("+fin.length+")";
  if(!S.items.length){box.append(el("div","empty","Nothing here yet. Add the show, course or book you are working through."));return}
  const by=(a,b)=>(b.last||"").localeCompare(a.last||"")||a.title.localeCompare(b.title);
  live.sort(by).concat($("#showdone").checked?fin.sort((a,b)=>b.finished.localeCompare(a.finished)):[]).forEach(i=>box.append(card(i)));
  if(!live.length&&!$("#showdone").checked)box.append(el("div","empty","Everything on your list is finished."))}
$("#showdone").onchange=cards;
function card(i){const c=el("div","item"+(i.finished?" fin":"")),h=el("div","head"),isOpen=opened.has(i.id),bar=el("div","bar"),fill=el("div");
  const meta=i.done+" of "+i.total+(i.minutes?" · "+dur(i.minutes):"")+(i.finished?" · finished "+nice(i.finished):i.started?"":" · not started");
  h.append(el("span","chev",isOpen?"▾":"▸"),el("span","name",i.title),el("span","tag",cap(i.type)),el("span","meta",meta));
  h.title=isOpen?"Hide the list":"Show every part";h.onclick=()=>{isOpen?opened.delete(i.id):opened.add(i.id);cards()};
  fill.style.width=Math.round(100*i.done/Math.max(1,i.total))+"%";bar.append(fill);c.append(h,bar);
  const act=i.parts.find(p=>p.id==active[i.id])||(i.finished?null:i.parts.find(p=>p.id==i.next));
  if(isOpen){if(i.note)c.append(el("span","note",i.note));if(i.link)c.append(link(i.link));
    i.parts.forEach(p=>c.append(row(i,p,act&&p.id==act.id)));
    const a=el("div","acts");a.append(btn("Edit…",()=>openItem(i)),i.finished?btn("Reopen",()=>itemAct(i,"reopen")):btn("Mark finished",()=>itemAct(i,"finish")),btn("Delete",()=>delItem(i),"bad"));c.append(a)}
  else if(act)c.append(row(i,act,true));
  return c}
function row(i,p,on){const r=el("div","part"+(p.done?" done":"")+(on?" on":"")),mark=el("span","mark",p.done?"✓":p.minutes?"◐":"○");
  if(!on){r.append(mark,el("span","pn",p.name));
    if(p.minutes)r.append(el("span",null,dur(p.minutes)+(p.done?"":" so far")));
    if(p.done)r.append(el("span","when",nice(p.done)));
    r.append(btn(p.done?"Change":p.minutes?"Open":"Tick",()=>{active[i.id]=p.id;opened.add(i.id);cards()}));return r}
  const m=el("input"),d=el("input"),err=el("span","err"),left=p.length?Math.max(0,p.length-p.minutes):0;
  m.type="number";m.min=1;m.max=1440;m.inputMode="numeric";m.value=p.done?"":p.minutes?(left||""):(p.length||i.usual||"");m.setAttribute("aria-label","Minutes for "+p.name);
  d.type="date";d.max=S.today;d.value=S.today;d.setAttribute("aria-label","Date for "+p.name);
  const go=async what=>{err.textContent="";try{await api("/api/part/"+what,{item:i.id,part:p.id,minutes:m.value.trim(),date:d.value});if(what=="done")delete active[i.id];else active[i.id]=p.id;await load()}catch(e){err.textContent=e.message}};
  m.onkeydown=e=>{if(e.key=="Enter"){e.preventDefault();go(p.done?"log":"done")}};
  r.append(mark,el("span","pn",p.name),m,el("span","mute","min"),d);
  if(p.done){r.append(btn("Add time",()=>go("log")),btn("Untick",async()=>{if(!confirm('Untick "'+p.name+'"? The time logged against it stays.'))return;try{await api("/api/part/undo",{item:i.id,part:p.id});active[i.id]=p.id;await load()}catch(e){err.textContent=e.message}},"bad"))}
  else{const lg=btn("Log",()=>go("log")),b=btn("Done",()=>go("done"));lg.title="Record this time and leave it open";b.title=p.minutes?"Tick it. Leave the minutes empty if there is no more time to add.":"Record this time and tick it";b.className="primary small";r.append(lg,b)}
  if(active[i.id])r.append(btn("Close",()=>{delete active[i.id];cards()}));
  r.append(err);p.sessions.forEach(s=>r.append(sline(i,p,s)));return r}
function sline(i,p,s){const l=el("div","sess"),m=el("input"),d=el("input"),err=el("span","err");m.type="number";m.min=1;m.max=1440;m.inputMode="numeric";m.value=s.minutes;m.setAttribute("aria-label","Minutes logged");
  d.type="date";d.max=S.today;d.value=s.date;d.setAttribute("aria-label","Date logged");
  const act=async(what,body)=>{err.textContent="";try{await api("/api/session/"+what,Object.assign({item:i.id,part:p.id,id:s.id},body));active[i.id]=p.id;opened.add(i.id);await load()}catch(e){err.textContent=e.message}};
  l.append(el("span","mute","Logged"),m,el("span","mute","min"),d,btn("Save",()=>act("edit",{minutes:m.value.trim(),date:d.value,note:s.note||""})),
    btn("Remove",()=>{if(confirm("Remove the "+dur(s.minutes)+" logged on "+nice(s.date)+' against "'+p.name+'"? It comes off your totals.'))act("delete",{})},"bad"),err);return l}
async function itemAct(i,what){$("#itemserr").textContent="";
  if(what=="finish"&&i.done<i.total&&!confirm('Mark "'+i.title+'" finished with '+(i.total-i.done)+" still unticked?"))return;
  if(what=="reopen"&&!confirm('Reopen "'+i.title+'"? Its finished milestone will be removed.'))return;
  try{await api("/api/item/"+what,{id:i.id});await load()}catch(e){$("#itemserr").textContent=e.message}}
async function delItem(i){if(!confirm(i.minutes?'Delete "'+i.title+'" and the '+dur(i.minutes)+" logged against it? Your totals will drop by that much.":'Delete "'+i.title+'" from your list?'))return;
  try{await api("/api/item/delete",{id:i.id,sure:true});opened.delete(i.id);await load()}catch(e){$("#itemserr").textContent=e.message}}
function openItem(i){itemEditing=i?i.id:null;$("#itemhead").textContent=i?"Change "+i.title:"Add a show, course or book";$("#ititle").value=i?i.title:"";$("#itype").value=i?i.type:"show";
  $("#icount").value="";$("#iword").value=i?wordOf(i):S.words[$("#itype").value];$("#icountlabel").textContent=i?"Add how many more?":"How many parts?";
  $("#ipartslabel").textContent=i?"Still to do, one per line. Change, add or remove lines; ticked parts are kept.":"Or type the names, one per line";
  $("#iparts").value=i?i.parts.filter(p=>!p.done).map(p=>p.name).join("\n"):"";$("#ilink").value=i?i.link||"":"";$("#inote").value=i?i.note||"":"";$("#itemerr").textContent="";
  $("#ifindbox").classList.toggle("hide",!!i||!S.lookups);$("#ifind").value="";$("#ifindlist").replaceChildren();$("#ifindnote").textContent="";$("#itemdlg").showModal();$("#ititle").focus()}
async function findIt(kind,q,code){const n=$("#ifindnote"),list=$("#ifindlist"),isShow=kind=="show";
  if(!code&&!q.trim()){n.textContent=isShow?"Type the show's name.":"Type the book's title, or paste its Audible link.";return}
  if(isShow&&!S.tmdb){n.textContent="Add a TMDB key in Settings to find a show's episodes.";return}
  n.textContent="Looking it up…";list.replaceChildren();$("#itemerr").textContent="";
  try{const r=await api("/api/"+kind+"?"+(code?"code="+encodeURIComponent(code):"q="+encodeURIComponent(q.trim())));
    if(r.choices){n.textContent=r.choices.length==1?"One found.":r.choices.length+" found. Choose one.";
      for(const b of r.choices){const row=el("div","pick"),t=el("div");t.append(el("b",null,b.title),el("div","mute",[b.also,b.by,b.read_by&&"read by "+b.read_by,b.minutes&&dur(b.minutes)].filter(Boolean).join(" · ")));
        row.append(t,btn("Use this",()=>findIt(kind,"",b.code)));list.append(row)}
      return}
    $("#ititle").value=r.title;$("#itype").value=r.type;$("#iword").value=S.words[r.type];$("#icount").value="";$("#iparts").value=r.parts.join("\n");$("#ilink").value=r.link;$("#itemerr").textContent="";
    n.textContent="Filled in from "+r.source+": "+r.parts.length+(isShow?" episodes in "+r.seasons+(r.seasons==1?" season":" seasons"):" chapters")+(r.minutes?", "+dur(r.minutes)+" in all":"")+". Change anything you like before you save."}
  catch(e){n.textContent=e.message}}
$("#ifindgo").onclick=()=>findIt("book",$("#ifind").value);$("#ifindshow").onclick=()=>findIt("show",$("#ifind").value);
$("#ifind").addEventListener("keydown",e=>{if(e.key=="Enter"){e.preventDefault();findIt($("#itype").value=="book"?"book":"show",$("#ifind").value)}});
function tail(n){const m=/^(.*?)(\d+)$/.exec(n||"");return m&&m[1].trim()?{head:m[1],n:parseInt(m[2],10),w:m[2].length}:null}
function wordOf(i){const t=tail(i.parts[i.parts.length-1].name);return t?t.head.trim():S.words[i.type]}
function names(){const n=parseInt($("#icount").value,10),w=$("#iword").value.trim()||"Part",it=itemEditing&&S.items.find(i=>i.id==itemEditing);
  if(!(n>=1&&n<=500))return null;const have=$("#iparts").value.split("\n").filter(l=>l.trim()),all=(it?it.parts.filter(p=>p.done).map(p=>p.name):[]).concat(have),t=tail((all[all.length-1]||"").trim());
  if(t&&t.head.trim()==w)return have.concat(Array.from({length:n},(_,k)=>t.head+String(t.n+1+k).padStart(t.w,"0")));
  return have.concat(Array.from({length:n},(_,k)=>w+" "+(all.length+1+k)))}
$("#itype").onchange=()=>{if(!itemEditing)$("#iword").value=S.words[$("#itype").value]};
$("#ifill").onclick=()=>{const l=names();if(!l){$("#itemerr").textContent="Say how many, from 1 to 500.";return}$("#itemerr").textContent="";$("#iparts").value=l.join("\n");$("#icount").value=""};
$("#badditem").onclick=()=>openItem(null);$("#itemclose").onclick=()=>$("#itemdlg").close();
$("#itemsave").onclick=async()=>{const item={title:$("#ititle").value,type:$("#itype").value,link:$("#ilink").value,note:$("#inote").value},more=$("#icount").value.trim()?names():null;
  if($("#icount").value.trim()&&!more){$("#itemerr").textContent="Say how many, from 1 to 500.";return}
  const lines=more?more.join("\n"):$("#iparts").value;
  try{if(itemEditing){item.todo=lines;await api("/api/item/edit",{id:itemEditing,item})}else{item.parts=lines;const r=await api("/api/item/add",{item});opened.add(r.id)}
    $("#itemdlg").close();await load()}catch(e){$("#itemerr").textContent=e.message}};
function miles(){const box=$("#miles"),p=S.progress,bits=[];box.replaceChildren();
  if(p){bits.push(dur(p.minutes_to_go)+" to "+p.hours_next.toLocaleString()+" hours");if(p.words_next)bits.push(p.words_to_go.toLocaleString()+" words to "+p.words_next.toLocaleString()+" known words")}
  $("#milehint").textContent=bits.length?"Next: "+bits.join(" · ")+".":"";
  if(!S.milestones.length)box.append(el("div","empty","None yet. The first is at 10 hours, or when you finish a show, course or book."));
  S.milestones.forEach(m=>{const r=el("div","mile");r.append(el("span","when",nice(m.date)),el("span","what",m.label));
    if(m.kind=="finished"||(m.kind=="hours"&&S.totals.all.minutes<m.value*60))r.append(btn("Remove",()=>delMile(m),"bad"));box.append(r)})}
async function delMile(m){$("#mileerr").textContent="";const it=m.kind=="finished"&&S.items.find(i=>i.id==m.item);
  if(!confirm(it?'Remove "'+m.label+'"? "'+it.title+'" will be open again.':'Remove "'+m.label+'" from your milestones?'))return;
  try{await api("/api/milestone/remove",{id:m.id});await load()}catch(e){$("#mileerr").textContent=e.message}}
function past(){const box=$("#entries");box.replaceChildren();
  if(!S.history.length){box.append(el("div","empty","Nothing logged yet."));return}
  const tb=el("table"),head=el("tr");["Date","What","Type","Time",""].forEach(h=>head.append(el("th",null,h)));tb.append(head);
  S.history.forEach(e=>{const tr=el("tr",editing==e.id?"cur":""),what=el("td"),ty=el("td"),act=el("td","act");
    what.append(el("div",null,e.title+(e.part?" · "+e.part:"")));if(e.note)what.append(el("span","note",e.note));if(e.link)what.append(link(e.link));
    ty.append(el("span","tag",cap(e.type)));
    if(e.kind=="oneoff")act.append(btn("Edit",()=>startEdit(e))," ",btn("Delete",()=>del(e),"bad"));
    else act.append(btn("Show",()=>{opened.add(e.item);active[e.item]=e.part_id;if(S.items.find(i=>i.id==e.item).finished)$("#showdone").checked=true;cards();$("#itemsbox").scrollIntoView({behavior:"smooth"})}));
    tr.append(el("td","n",nice(e.date)),what,ty,el("td","n",dur(e.minutes)),act);tb.append(tr)});box.append(tb)}
function note(t){$("#looknote").textContent=t||""}
const EP=/[\s._\-–]*\b(S\d{1,2}\s*E\d{1,3}|\d{1,2}x\d{1,3})$/i,isEp=v=>EP.test(v.trim());
const isYT=v=>/^https?:\/\/(([a-z]+\.)?(youtube\.com|youtu\.be)|podcasts\.apple\.com)\//i.test(v.trim());
function find(q,replace){pending=find1(q,replace).finally(()=>{pending=null});return pending}
async function find1(q,replace){note("Looking it up…");try{const r=await api("/api/lookup?q="+encodeURIComponent(q));
    if(r.title&&!$("#title").value.trim())$("#title").value=r.title;if(r.link)$("#link").value=r.link;
    if(r.minutes&&(replace||!$("#minutes").value.trim()))$("#minutes").value=r.minutes;if(r.type)$("#type").value=r.type;
    note("Filled in from "+r.source+(r.show?" ("+r.show+")":"")+": "+dur(r.minutes)+". Change it if it's wrong.")}catch(e){note(e.message)}}
$("#title").addEventListener("change",async()=>{const v=$("#title").value.trim();if(!v||!S)return;note("");
  if(isYT(v)){if(S.lookups){$("#title").value="";$("#link").value=v;await find(v,true)}return}
  const known=S.titles.find(t=>t.title.toLowerCase()==v.toLowerCase());if(known&&!editing){$("#type").value=known.type;if(!$("#minutes").value.trim())$("#minutes").value=known.minutes}
  const low=v.toLowerCase(),base=v.replace(EP,"").trim().toLowerCase(),it=S.items.find(i=>!i.finished&&(i.title.toLowerCase()==low||i.title.toLowerCase()==base));
  if(it&&!editing){note('"'+it.title+'" is on your list below. Log it there instead, unless this really is a one-off.');return}
  if(S.lookups&&isEp(v)&&!known&&!editing){if(S.tmdb)await find(v,false);else note("Add a TMDB key in Settings to fill in episode lengths.")}});
$("#blook").onclick=()=>{const l=$("#link").value.trim(),t=$("#title").value.trim();
  if(!S.lookups)return note("Lookups are turned off in Settings.");
  if(isYT(l))return find(l,true);if(isYT(t)){$("#title").value="";$("#link").value=t;return find(t,true)}
  if(isEp(t))return S.tmdb?find(t,true):note("Add a TMDB key in Settings to fill in episode lengths.");
  note('Logbook can look up a YouTube link, an Apple Podcasts episode link, or a title written like "Show name S01E02".')};
$("#link").addEventListener("change",()=>{const v=$("#link").value.trim();if(S&&S.lookups&&!editing&&isYT(v))find(v,false)});
function resetForm(){editing=null;note("");["#title","#minutes","#note","#link"].forEach(i=>$(i).value="");$("#date").value=S.today;
  $("#formtitle").textContent="Quick log";$("#save").textContent="Add to log";show("#cancel",false);$("#formerr").textContent=""}
function startEdit(e){editing=e.id;$("#title").value=e.title;$("#type").value=e.type;$("#minutes").value=e.minutes;$("#date").value=e.date;$("#note").value=e.note||"";$("#link").value=e.link||"";
  $("#formtitle").textContent="Change an entry";$("#save").textContent="Save changes";show("#cancel",true);$("#formerr").textContent="";note("");past();$("#addbox").scrollIntoView({behavior:"smooth"});$("#title").focus()}
$("#clear").onclick=()=>{["#title","#minutes","#note","#link"].forEach(i=>$(i).value="");if(!editing)$("#date").value=S.today;$("#formerr").textContent="";note("");$("#title").focus()};
$("#cancel").onclick=()=>{resetForm();past()};
$("#form").onsubmit=async ev=>{ev.preventDefault();$("#formerr").textContent="";if(pending)await pending;
  const entry={title:$("#title").value,type:$("#type").value,minutes:$("#minutes").value.trim(),date:$("#date").value,note:$("#note").value,link:$("#link").value};
  try{if(editing){await api("/api/oneoff/edit",{id:editing,entry})}
    else{let r=await api("/api/oneoff/add",{entry});
      if(r.duplicate){if(!confirm("You already logged this, with the same date and minutes. Log it again?"))return;r=await api("/api/oneoff/add",{entry,again:true})}}
    resetForm();await load()}catch(e){$("#formerr").textContent=e.message}};
async function del(e){if(!confirm('Delete "'+e.title+'" ('+dur(e.minutes)+", "+nice(e.date)+")?"))return;
  try{await api("/api/oneoff/delete",{id:e.id});if(editing==e.id)resetForm();await load()}catch(x){$("#formerr").textContent=x.message}}
async function ls(p){$("#fberr").textContent="";let d;try{d=await api("/api/ls?path="+encodeURIComponent(p||""))}catch(e){$("#fberr").textContent=e.message;return}
  $("#fbpath").textContent=d.path;$("#fb").dataset.path=d.path;
  $("#fbplaces").replaceChildren(...d.places.map(pl=>{const b=el("button",null,pl.name);b.onclick=()=>ls(pl.path);return b}));
  const L=$("#fblist");L.replaceChildren();const add=(cls,text,fn)=>{const x=el("div",cls,text);if(fn)x.onclick=fn;L.append(x)};
  if(d.parent!=d.path)add("","↑  Up one folder",()=>ls(d.parent));
  d.dirs.forEach(n=>add("",n,()=>ls(d.path+(d.path.endsWith(d.sep)?"":d.sep)+n)));if(!d.dirs.length)add("e","No sub-folders here")}
let fbFor="data";const pick=()=>{fbFor="data";ls(S&&S.folder);$("#fb").showModal()};$("#bfolder").onclick=()=>{$("#set").close();pick()};$("#bsetup").onclick=pick;
$("#bstats").onclick=()=>{$("#set").close();fbFor="stats";ls(S.stats_folder||S.folder);$("#fb").showModal()};
$("#bstatsreset").onclick=async()=>{try{await api("/api/settings",{stats_folder:""});$("#set").close();await load()}catch(e){$("#seterr").textContent=e.message}};
$("#bset").onclick=()=>{$("#setfolder").textContent=S.folder||"Not chosen yet";$("#setstats").textContent=S.stats_folder||"The data folder";$("#lookups").checked=S.lookups;$("#tmdb").value="";$("#seterr").textContent="";
  $("#langlist").textContent="You have: "+S.languages.map(l=>l.name).join(", ")+".";
  $("#tmdbstate").textContent=S.tmdb?"A TMDB key is saved. Leave the box empty to keep it, or paste a new one.":"No TMDB key saved. Without one, type episodes and their lengths yourself.";$("#set").showModal()};
$("#setclose").onclick=()=>$("#set").close();
$("#setsave").onclick=async()=>{const b={lookups:$("#lookups").checked},k=$("#tmdb").value.trim();if(k)b.tmdb_key=k;
  try{await api("/api/settings",b);$("#set").close();await load()}catch(e){$("#seterr").textContent=e.message}};$("#fbclose").onclick=()=>$("#fb").close();
$("#ladd").onclick=async()=>{$("#seterr").textContent="";try{const r=await api("/api/language",{add:{code:$("#lcode").value,name:$("#lname").value}});lang=r.lang;$("#lname").value=$("#lcode").value="";opened.clear();$("#set").close();await load()}catch(e){$("#seterr").textContent=e.message}};
$("#fbpick").onclick=async()=>{try{if(fbFor=="stats")await api("/api/settings",{stats_folder:$("#fb").dataset.path});else await api("/api/folder",{path:$("#fb").dataset.path});$("#fb").close();await load()}catch(e){$("#fberr").textContent=e.message}};
$("#quit").onclick=async()=>{if(!confirm("Quit Logbook?"))return;await api("/api/quit",{x:1}).catch(()=>{});document.body.replaceChildren(el("p",null,"Logbook has stopped. You can close this tab."));document.body.style.padding="40px"};
load();
</script></body></html>"""


def command_line(args):
    """--summary and --mark-used: bring the summary files up to date without opening the page."""
    s = load_settings()
    s["languages"] = languages(s)
    if args.folder:
        s["folder"] = os.path.abspath(os.path.expanduser(args.folder))
        names = os.listdir(s["folder"]) if os.path.isdir(s["folder"]) else []
        found = sorted(m.group(1) for m in (re.match(r"logbook-([a-z]{2,8})\.json$", n) for n in names) if m)
        known = {l["code"] for l in s["languages"]}
        s["languages"] += [{"code": c, "name": c} for c in found if c not in known]
    folder = need_folder(s)
    langs = [args.lang] if args.lang else [l["code"] for l in s["languages"] if os.path.exists(log_path(folder, l["code"]))]
    if not langs:
        print("No log found in that folder.")
        return 1
    today = datetime.date.today()
    for lang in langs:
        lang_ok(s, lang)
        with LOCK:
            if args.mark_used:
                print("%s: summary marked as used at %s" % (lang, mark_used(folder, lang)))
            log, _ = sync(s, lang, today)
        t = totals(rows(log), today, s.get("week_start", 0))
        print("%s: %d min this week, %d min in all, %d milestone(s). Summary: %s" % (
            lang, t["week"]["minutes"], t["all"]["minutes"], len(log["milestones"]),
            os.path.basename(summary_path(folder, lang))))
    return 0


def main():
    ap = argparse.ArgumentParser(description="Logbook - keep a log of your time with a language")
    ap.add_argument("--port", type=int, default=8778)
    ap.add_argument("--no-browser", action="store_true", help="don't open the browser automatically")
    ap.add_argument("--summary", action="store_true", help="update the summary file(s) and exit, without opening the page")
    ap.add_argument("--mark-used", action="store_true", help="note that the summary was used for a post, then update it")
    ap.add_argument("--folder", help="data folder to use for --summary / --mark-used (default: the one in settings)")
    ap.add_argument("--lang", help="language code for --summary / --mark-used (default: every log in the folder)")
    args = ap.parse_args()
    if args.summary or args.mark_used:
        try:
            sys.exit(command_line(args))
        except (ValueError, LogError, OSError) as e:
            sys.exit("Logbook: %s" % e)
    try:
        httpd = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError:
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    url = "http://127.0.0.1:%d/" % httpd.server_address[1]
    print("%s %s is running at %s\nLeave this window open while you use it. Press Ctrl+C to quit." % (APP, VERSION, url))
    if not args.no_browser:
        threading.Timer(0.4, webbrowser.open, args=(url,)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    print("\n%s stopped." % APP)


if __name__ == "__main__":
    main()
