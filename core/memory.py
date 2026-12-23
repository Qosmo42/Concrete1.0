"""
Persistent personal memory: facts the assistant keeps about you between sessions
(names, contacts, accounts, preferences, routines...). Stored as readable JSON in
~/Assistant/memory.json -- you can open and edit it yourself.
"""
import json
import os
import re
import threading
import time

import config

SECRET_RE = re.compile(
    r"(password|passcode|passwd|\botp\b|\bcvv\b|\bpin\b|api[_ -]?key|secret|token|\b\d{13,19}\b)", re.I)
CATEGORIES = ("person", "contact", "account", "preference", "routine", "project", "general")


def _norm(s):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9@. ]", " ", s.lower())).strip()


class MemoryStore:
    def __init__(self, path=None):
        self.path = path or config.MEMORY_FILE
        self._lock = threading.RLock()
        self.items = []
        self._next_id = 1
        self.load()

    # ------------------------------------------------------------ persistence
    def load(self):
        with self._lock:
            try:
                with open(self.path, encoding="utf-8") as f:
                    data = json.load(f)
                self.items = [i for i in data.get("items", []) if isinstance(i, dict) and i.get("text")]
            except FileNotFoundError:
                self.items = []
            except Exception:
                try:
                    os.replace(self.path, self.path + ".bad")      # keep a corrupt file for inspection
                except OSError:
                    pass
                self.items = []
            self._next_id = max([i.get("id", 0) for i in self.items] + [0]) + 1

    def _save(self):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"items": self.items}, f, indent=2, ensure_ascii=False)
        os.replace(tmp, self.path)

    # -------------------------------------------------------------------- API
    def add(self, text, category="general"):
        text = re.sub(r"\s+", " ", (text or "")).strip()
        if len(text) < 3:
            raise ValueError("Nothing to remember.")
        if SECRET_RE.search(text):
            raise ValueError("I don't store passwords, OTPs, PINs or card numbers.")
        category = category if category in CATEGORIES else "general"
        with self._lock:
            for item in self.items:
                if _norm(item["text"]) == _norm(text):
                    return item, False
            item = {"id": self._next_id, "text": text[:300], "category": category,
                    "created": time.strftime("%Y-%m-%d %H:%M")}
            self._next_id += 1
            self.items.append(item)
            self._save()
            return item, True

    def remove(self, what):
        """Remove by id, or every note containing all the words in `what` (max 5 at once)."""
        what = str(what).strip()
        with self._lock:
            if what.isdigit():
                matches = [i for i in self.items if i["id"] == int(what)]
            else:
                tokens = _norm(what).split()
                matches = [i for i in self.items if tokens and all(t in _norm(i["text"]) for t in tokens)]
            if not matches:
                return []
            if len(matches) > 5:
                raise ValueError(f"{len(matches)} notes match - be more specific.")
            ids = {i["id"] for i in matches}
            self.items = [i for i in self.items if i["id"] not in ids]
            self._save()
            return matches

    def search(self, query, limit=8):
        tokens = set(_norm(query).split())
        scored = []
        for item in self.items:
            words = set(_norm(item["text"] + " " + item["category"]).split())
            score = len(tokens & words)
            if score:
                scored.append((score, item["id"], item))
        scored.sort(key=lambda t: (-t[0], -t[1]))
        return [i for _, _, i in scored[:limit]]

    def all(self):
        with self._lock:
            return list(self.items)

    def prompt_block(self, query="", max_chars=1800):
        """Notes to show the model: everything if it fits, else the most relevant + newest."""
        items = self.all()
        if not items:
            return "Saved notes about the user: (none yet)"
        lines = [f"- [{i['category']}] {i['text']}" for i in items]
        if sum(len(l) for l in lines) > max_chars:
            relevant = {i["id"] for i in self.search(query, 12)}
            ordered = [i for i in items if i["id"] in relevant] + \
                      [i for i in reversed(items) if i["id"] not in relevant]
            lines, used = [], 0
            for i in ordered:
                line = f"- [{i['category']}] {i['text']}"
                if used + len(line) > max_chars:
                    break
                lines.append(line)
                used += len(line)
        return "Saved notes about the user:\n" + "\n".join(lines)
