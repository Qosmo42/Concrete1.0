#!/usr/bin/env python3
"""Kraken probe accuracy tracker.

Parses host beacon logs (or receives live beacons from host.py), records each
jailbreak attempt with its outcome and probe revision, and renders a
self-contained HTML tracker/graph plus JSON stats.

Outcomes:
  hit         - tail/FD probe completed, verifyOk=1 and rootFinal=1 / CODEEXEC=1
  tail_miss   - fd-table tail page was not reclaimed (P756F ready=0)
  fd_miss     - tail page found, but live fd-table target was missed (hit=-1)
  other       - tail/FD-era failure outside hit/tail/fd (GC_EAGAIN, stage stop, etc.)
  legacy_ok   - early diagnostic micro-probe P184–P672 completed (numeric VERDICT)
  legacy_fail - early diagnostic micro-probe P184–P672 returned a failure VERDICT
  aborted     - probe data was seen, then the attempt stopped before a probe
                outcome (OOM, system-software error, browser/console crash,
                Guide close/reload, or host restart; logs often do not name which)

Only attempts with probe data (P<num> metadata/result, P756/P1410 metadata or
P756F/P1410F) are counted in the report/statistics.  Plain exploit BOOT attempts
that never reached a probe payload are kept in history but excluded from stats.
"""

from __future__ import annotations

import argparse
import collections
import datetime as _dt
import hashlib
import html
import json
import os
import re
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DEFAULT_LOG = ROOT / "host.log"
DEFAULT_HISTORY = ROOT / "probe_history.jsonl"

OUTCOME_LABELS = {
    "hit": "Hit / success",
    "tail_miss": "Tail miss",
    "fd_miss": "FD-table miss",
    "other": "Other failure",
    "legacy_ok": "Diagnostic probe OK (legacy)",
    "legacy_fail": "Diagnostic probe failed (legacy)",
    "aborted": "Aborted / interrupted",
}
OUTCOME_COLORS = {
    "hit": "#47d16c",
    "tail_miss": "#f0b84b",
    "fd_miss": "#f2764a",
    "other": "#b18cff",
    "legacy_ok": "#4da3ff",
    "legacy_fail": "#c79bff",
    "aborted": "#65727f",
}
RESOLVED = ("hit", "tail_miss", "fd_miss", "other")
LEGACY = ("legacy_ok", "legacy_fail")
MODEL_MIN_PROBE = 673  # P673 is the first tail/FD probe with ready/hit result fields

BEACON_RE = re.compile(r"\[LOG\] beacon ([^ ]+)(?: (.*))?$")
PROBE_META_RE = re.compile(r"^P(\d+)$")
PROBE_RESULT_RE = re.compile(r"^P(\d+)\$$")


def parse_kv(data: str) -> dict:
    out = {}
    for part in (data or "").split("|"):
        if "=" in part:
            k, v = part.split("=", 1)
            out[k] = v
    return out


def parse_int(value, default=None):
    try:
        return int(value, 0) if isinstance(value, str) else int(value)
    except (TypeError, ValueError):
        return default


def _probe_number_of(a: dict):
    """Probe number from a metadata tag or family (P756/P1410 map to 756/1410)."""
    for field in ("probe_tag", "family"):
        m = re.match(r"^P(\d+)$", a.get(field) or "")
        if m:
            return int(m.group(1))
    fam = a.get("family") or ""
    if fam == "probe757":
        return 756
    if fam == "probe1410":
        return 1410
    return None


def _has_probe_data(a: dict) -> bool:
    """True when this attempt actually reached probe metadata/result data."""
    return bool(a.get("family") or a.get("probe_tag") or a.get("meta_raw") or
                a.get("f_stage") or a.get("result"))


def _is_legacy_attempt(a: dict) -> bool:
    """P184–P672 diagnostic micro-probes use the old VERDICT outcome model."""
    num = _probe_number_of(a)
    return num is not None and num < MODEL_MIN_PROBE


def _is_model_attempt(a: dict) -> bool:
    num = _probe_number_of(a)
    return num is not None and num >= MODEL_MIN_PROBE


def _progress_label(tag: str, data: str = "") -> str:
    """Short human-readable last-probe-progress label for abort diagnostics."""
    if tag == "POC_RESULT":
        kv = parse_kv(data)
        rnd = kv.get("round", "?")
        inner = kv.get("tag", "")
        return "POC round %s%s" % (rnd, (" (%s)" % inner) if inner else "")
    if re.match(r"^P(?:756|1410)[A-Z0-9]*$", tag or ""):
        return tag
    if re.match(r"^P\d+\$?$", tag or ""):
        return tag
    return ""


def _probe_meta(data: str, tag: str = ""):
    """Probe boot/comment metadata, normalised for revision comparison."""
    meta = parse_kv(data)
    if tag in ("P756", "P1410") or not tag:
        # Old experimental probes used expProbe/expLateSplit/... aliases;
        # normalise them so a rename does not look like a probe change.
        aliases = {
            "expProbe": ("probe", lambda v: v[3:] if v.startswith("exp") else v),
            "expLateSplit": ("lateSplit", None),
            "expWritev": ("writev", None),
            "expEarlyCleanup": ("earlyCleanup", None),
        }
        for old, (new, conv) in aliases.items():
            if old in meta:
                val = meta.pop(old)
                if new not in meta:
                    meta[new] = conv(val) if conv else val
        return meta
    # Older probes: keep structured rounds/pages fields readable, and keep
    # free-form/comment metadata as one config string so every experiment
    # change is still detected.
    if data.startswith(("rounds=", "pages=")) or "pages=" in data or "dups=" in data:
        return meta if meta else {"config": data}
    if meta and not data.startswith("#"):
        return meta
    return {"config": data}


def _compact_meta(meta: dict) -> str:
    if not meta:
        return ""
    return ";".join("%s=%s" % (k, meta[k]) for k in sorted(meta))


def _smart_style(console_pre: dict | None, smart_close=None) -> str:
    if console_pre is not None and "smartClose" in console_pre:
        return "smart-close"
    if smart_close in ("0", "1"):
        return "smart-close"
    return "legacy"


def _signature(family: str, meta: dict, smart_style: str) -> str:
    return "%s|%s|%s" % (family or "unknown", _compact_meta(meta), smart_style)


def _result_is_hit(result: dict | None) -> bool:
    if not result:
        return False
    if result.get("ready") != "1":
        return False
    if result.get("verifyOk") == "1" and result.get("rootFinal") == "1":
        return True
    # Older logs may not have verifyOk/rootFinal fields; rootOk/rootFinal were
    # the success markers of the P672–P755 probe iterations.
    if result.get("CODEEXEC") == "1" or result.get("entryOk") == "1":
        return True
    if result.get("rootOk") == "1" or result.get("rootFinal") == "1":
        return True
    return False


def classify_result(result: dict | None, f_stage: dict | None) -> tuple[str, str] | None:
    """Classify a Pxxx$ result, or None if still pending."""
    if result:
        if result.get("ready") is None and result.get("hit") is None:
            token = result.get("VERDICT") or result.get("verdict") or result.get("verdict") or ""
            return "other", ("legacy probe: " + token) if token else "legacy probe result"
        if _result_is_hit(result):
            return "hit", "hit"
        ready = result.get("ready") == "1"
        hit = result.get("hit", "-1")
        f_ready = (f_stage or {}).get("ready")
        f_hit = (f_stage or {}).get("hit")
        if f_ready == "0" or not ready:
            return "tail_miss", "tail page missed"
        if hit == "-1" or f_hit == "-1":
            return "fd_miss", "tail hit but fd-table target missed"
        if hit not in (None, "-1"):
            return "other", "exploit stopped after fd hit"
        return "other", "probe result not verified"
    if f_stage:
        if f_stage.get("ready") == "0":
            return "tail_miss", "tail page missed (no Pxxx$ result)"
        if f_stage.get("ready") == "1" and f_stage.get("hit") == "-1":
            return "fd_miss", "fd-table target missed (no Pxxx$ result)"
        if f_stage.get("ready") == "1" and f_stage.get("hit") not in (None, "-1"):
            return "other", "probe stopped after fd hit"
    return None


def classify_probe_fail(reason: str) -> tuple[str, str]:
    reason = (reason or "").strip()
    low = reason.lower()
    if "tail page miss" in low or low.startswith("tail page"):
        return "tail_miss", reason or "tail page missed"
    if "fd-table" in low or "fd table" in low or "fd target" in low:
        return "fd_miss", reason or "tail hit but fd-table target missed"
    if "gc_eagain" in low:
        return "other", "GC_EAGAIN"
    if "packed_cleanup_unsafe" in low:
        return "other", reason
    if "inconclusive" in low:
        return "other", reason
    return "other", reason or "other failure"


class AttemptAccumulator:
    """State machine shared by live host beacons and host.log backfill."""

    def __init__(self, source: str = "live"):
        self.source = source
        self.cur = None
        self.done = []

    def _new_attempt(self, line=None, boot_rev=""):
        now = time.time()
        self.cur = {
            "source": self.source,
            "started_at": now if self.source == "live" else None,
            "ended_at": None,
            "start_line": line,
            "end_line": None,
            "boot_rev": boot_rev,
            "meta": {},
            "meta_raw": "",
            "family": "",
            "probe_tag": "",
            "probe_file": "",
            "probe_sha256": "",
            "smart_style": "legacy",
            "console_pre": None,
            "console_detect": None,
            "f_stage": None,
            "result": None,
            "result_raw": "",
            "verdict": "",
            "outcome": None,
            "reason": None,
            "hit_fd": None,
            "pid": None,
            "slide": None,
            "leak": None,
            "cleanup": None,
            "abort_kind": None,
            "abort_detail": None,
            "last_probe_event": "",
        }

    def _finish(self, outcome: str, reason: str, line=None,
                abort_kind=None, abort_detail=None):
        if self.cur is None:
            return
        a = self.cur
        a["outcome"] = outcome
        a["reason"] = reason
        a["ended_at"] = time.time() if self.source == "live" else None
        a["end_line"] = line
        if outcome == "aborted":
            a["abort_kind"] = abort_kind or "interrupted"
            a["abort_detail"] = abort_detail or (
                "Probe data seen, then stopped before result; possible OOM, "
                "browser/system-software crash, console crash, reload or close "
                "(cause not logged).")
        else:
            a["abort_kind"] = None
            a["abort_detail"] = None
        result = a.get("result") or {}
        if result:
            a["hit_fd"] = parse_int(result.get("hit"))
            a["pid"] = parse_int(result.get("pid"))
            a["slide"] = result.get("slide")
            a["leak"] = result.get("leak")
            a["cleanup"] = parse_int(result.get("cleanup"))
        f_stage = a.get("f_stage") or {}
        if a["hit_fd"] is None:
            a["hit_fd"] = parse_int(f_stage.get("hit"))
        # Free large/raw event payloads; keep the useful normalised fields.
        rec = {
            "source": a["source"],
            "started_at": a["started_at"],
            "ended_at": a["ended_at"],
            "start_line": a["start_line"],
            "end_line": a["end_line"],
            "boot_rev": a["boot_rev"],
            "family": a["family"],
            "probe_tag": a["probe_tag"],
            "probe_file": a["probe_file"],
            "probe_sha256": a["probe_sha256"],
            "meta": a["meta"],
            "meta_raw": a["meta_raw"],
            "smart_style": a["smart_style"],
            "console_pre": a["console_pre"],
            "console_detect": a["console_detect"],
            "f_stage": {k: v for k, v in (a["f_stage"] or {}).items()
                        if k in ("ready", "hit", "ok", "p1", "p24", "ntgt", "inj", "try", "er")},
            "result": {k: v for k, v in (a["result"] or {}).items()
                       if k in ("ready", "hit", "rootOk", "verifyOk", "rootFinal",
                                "CODEEXEC", "entryOk", "jxOk", "elfOk", "cleanup",
                                "pid", "slide", "leak", "phase", "err")},
            "result_raw": a["result_raw"] if not (a["result"] or {}).get("ready") else "",
            "verdict": a["verdict"],
            "outcome": outcome,
            "reason": reason,
            "hit_fd": a["hit_fd"],
            "pid": a["pid"],
            "slide": a["slide"],
            "leak": a["leak"],
            "cleanup": a["cleanup"],
            "probe_data": _has_probe_data(a),
            "abort_kind": a["abort_kind"],
            "abort_detail": a["abort_detail"],
            "last_probe_event": a["last_probe_event"],
        }
        self.done.append(rec)
        self.cur = None

    def _finish_provisional(self, line=None):
        if self.cur is None:
            return
        a = self.cur
        verdict = str(a.get("verdict") or "").strip()
        token = verdict.split("|")[0] if verdict else ""
        if _is_legacy_attempt(a):
            # P184–P672 diagnostic micro-probes: a numeric VERDICT is success
            # (getpid()), not a "tail/FD hit".  Keep this separate from the
            # tail/FD accuracy model.
            if token.isdigit():
                self._finish("legacy_ok", "diagnostic micro-probe completed (legacy numeric VERDICT)", line)
                return
            if token:
                self._finish("legacy_fail", "diagnostic micro-probe failed: " + token, line)
                return
            if a.get("result") or a.get("result_raw"):
                self._finish("legacy_ok", "diagnostic micro-probe returned legacy result", line)
                return
            self._finish("aborted", "diagnostic probe stopped before result", line,
                         abort_kind="interrupted",
                         abort_detail=self._abort_detail())
            return
        if _has_probe_data(a):
            classified = classify_result(a.get("result"), a.get("f_stage"))
            if classified:
                outcome, reason = classified
                self._finish(outcome, reason, line)
                return
            if token:
                if token.isdigit():
                    self._finish("other", "numeric verdict, no probe result", line)
                else:
                    self._finish("other", token or "verdict failure", line)
                return
            self._finish("aborted", "probe stopped before result (no outcome before next attempt)", line,
                         abort_kind="interrupted",
                         abort_detail=self._abort_detail())
            return
        # Attempts with no probe data are excluded from reports, but still
        # preserve a sensible raw outcome in history.
        classified = classify_result(a.get("result"), a.get("f_stage"))
        if classified:
            outcome, reason = classified
            self._finish(outcome, reason, line)
        elif token:
            if token.isdigit():
                self._finish("other", "numeric verdict, no probe result", line)
            else:
                self._finish("other", token or "verdict failure", line)
        else:
            self._finish("aborted", "no probe data before next attempt", line,
                         abort_kind="no_probe_data",
                         abort_detail="No probe metadata/result was logged before the next attempt.")

    def _abort_detail(self):
        last = (self.cur or {}).get("last_probe_event") or "probe setup"
        return ("Probe stopped before result; last probe event: %s. Possible causes "
                "include OOM, system-software error, browser crash, console crash, "
                "Guide close/reload or host restart (cause not logged)." % last)

    def start_attempt(self, line=None, boot_rev=""):
        if self.cur is not None:
            self._finish_provisional(line)
        self._new_attempt(line, boot_rev)

    def on_event(self, tag: str, data: str = "", line=None, code_lookup=None):
        """Feed one beacon.  Returns newly completed records."""
        before = len(self.done)
        if tag == "BOOT":
            self.start_attempt(line, data)
            return self.done[before:]
        if self.cur is not None:
            label = _progress_label(tag, data)
            if label:
                self.cur["last_probe_event"] = label
        if PROBE_META_RE.match(tag):
            if self.cur is None:
                self._new_attempt(line)
            if not self.cur.get("meta_raw"):
                num = PROBE_META_RE.match(tag).group(1)
                family = "probe757" if tag == "P756" else "probe1410" if tag == "P1410" else tag
                self.cur["probe_tag"] = tag
                self.cur["family"] = family
                self.cur["meta_raw"] = data
                self.cur["meta"] = _probe_meta(data, tag)
                self.cur["smart_style"] = _smart_style(None)
                if code_lookup and family in ("probe757", "probe1410"):
                    info = code_lookup(family)
                    if info:
                        self.cur["probe_file"] = info.get("file", "")
                        self.cur["probe_sha256"] = info.get("sha256", "")
        elif tag == "CONSOLE_PRE":
            if self.cur is None:
                self._new_attempt(line)
            self.cur["console_pre"] = parse_kv(data)
            self.cur["smart_style"] = _smart_style(self.cur["console_pre"])
        elif tag == "CONSOLE_DETECT":
            if self.cur is not None:
                self.cur["console_detect"] = parse_kv(data)
        elif tag in ("P756F", "P1410F"):
            if self.cur is not None:
                self.cur["f_stage"] = parse_kv(data)
        elif PROBE_RESULT_RE.match(tag):
            if self.cur is None:
                self._new_attempt(line)
            self.cur["result"] = parse_kv(data)
            self.cur["result_raw"] = data
            classified = classify_result(self.cur["result"], self.cur.get("f_stage"))
            if classified and classified[0] == "hit":
                self._finish(classified[0], classified[1], line)
        elif tag == "VERDICT":
            if self.cur is not None:
                self.cur["verdict"] = data
        elif tag == "PROBE_FAIL":
            if self.cur is None:
                self._new_attempt(line)
            outcome, reason = classify_probe_fail(data)
            self._finish(outcome, reason, line)
        elif tag in ("GUIDE_CLOSED", "GUIDE_AWAY", "GUIDE_HIDDEN") and self.cur is not None:
            # A close while an attempt is live: only finalize when no result was
            # seen; a completed attempt already cleared self.cur.
            if (self.cur.get("result") is None and self.cur.get("f_stage") is None and
                    not self.cur.get("verdict")):
                self._finish("aborted", "User's Guide closed/backgrounded before probe outcome", line,
                             abort_kind="guide_closed",
                             abort_detail="GUIDE_CLOSED/GUIDE_AWAY beacon arrived before a probe result.")
        return self.done[before:]

    def flush(self, line=None):
        before = len(self.done)
        if self.cur is not None:
            self._finish_provisional(line)
        return self.done[before:]


def _code_info(root: Path, active_probe: str = ""):
    cache = {}

    def lookup(family: str):
        rel = "document/en/ps5/src/poc/payload.probe1410.js" if family == "probe1410" else "document/en/ps5/src/poc/payload.probe757.js"
        if active_probe:
            cand = root / active_probe
            if not cand.exists():
                cand = root / "document/en/ps5/src/poc" / active_probe
            if cand.exists():
                rel = str(cand.relative_to(root))
        path = root / rel
        try:
            st = path.stat()
        except OSError:
            return {"file": Path(rel).name, "sha256": "", "mtime": 0, "size": 0}
        key = (str(path), st.st_mtime_ns, st.st_size)
        if key not in cache:
            h = hashlib.sha256()
            with path.open("rb") as fp:
                for chunk in iter(lambda: fp.read(1 << 20), b""):
                    h.update(chunk)
            cache[key] = {
                "file": Path(rel).name,
                "sha256": h.hexdigest(),
                "mtime": st.st_mtime,
                "size": st.st_size,
            }
        return cache[key]

    return lookup


def _iso(ts):
    if not ts:
        return ""
    try:
        return _dt.datetime.fromtimestamp(float(ts)).strftime("%Y-%m-%d %H:%M:%S")
    except (TypeError, ValueError, OSError):
        return ""


def load_history(path: Path) -> list[dict]:
    out = []
    if not path.exists():
        return out
    with path.open("r", encoding="utf-8", errors="replace") as fp:
        for line in fp:
            line = line.strip()
            if not line:
                continue
            try:
                out.append(json.loads(line))
            except json.JSONDecodeError:
                continue
    return out


def append_history(path: Path, records: list[dict]):
    if not records:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as fp:
        for rec in records:
            fp.write(json.dumps(rec, separators=(",", ":"), sort_keys=True) + "\n")
        fp.flush()
        try:
            os.fsync(fp.fileno())
        except OSError:
            pass


class ProbeTracker:
    """Live beacon sink used by host.py."""

    def __init__(self, root: Path | str, history_path: Path | str | None = None,
                 active_probe: str = ""):
        self.root = Path(root)
        self.history_path = Path(history_path) if history_path else self.root / "probe_history.jsonl"
        self.active_probe = active_probe or ""
        self._code_lookup = _code_info(self.root, self.active_probe)
        self._acc = AttemptAccumulator(source="live")
        self._lock = threading.Lock()
        self._seq = len(load_history(self.history_path))

    def on_beacon(self, tag: str, data: str = ""):
        with self._lock:
            finished = self._acc.on_event(tag, data, code_lookup=self._code_lookup)
            if finished:
                now = time.time()
                for rec in finished:
                    rec["id"] = "live-%d-%d-%s" % (int(now * 1000), self._seq, rec.get("outcome", "x"))
                    rec["seq"] = self._seq
                    self._seq += 1
                append_history(self.history_path, finished)

    def stats(self):
        with self._lock:
            return build_report(load_history(self.history_path))


def _log_slug(log_path: Path) -> str:
    path = log_path.resolve()
    parent = re.sub(r"[^A-Za-z0-9]+", "-", path.parent.name or "log").strip("-") or "log"
    h = hashlib.sha1(str(path).encode()).hexdigest()[:6]
    return "%s-%s" % (parent[:24], h)


def _last_probe_stage(lines) -> str:
    last = ""
    for raw in lines:
        m = BEACON_RE.search(raw.rstrip("\n"))
        if not m:
            continue
        tag, data = m.group(1), m.group(2) or ""
        if tag == "BOOT":
            continue
        label = _progress_label(tag, data)
        if label:
            last = label
    return last


def _enrich_abort(rec: dict, lines):
    """Add evidence-based abort kind/detail from raw host.log lines.

    Host logs rarely spell out "OOM", "console crash" or the PS5's
    "Something went wrong with the system software" dialog.  We therefore
    record what the log actually proves: explicit Guide close, host restart,
    page reload before a result, or an unlogged interruption.  All of these
    remain counted as aborted probes rather than being dropped.
    """
    if rec.get("outcome") != "aborted":
        return
    guide = any(("beacon GUIDE_CLOSED" in l or "beacon GUIDE_AWAY" in l or
                 "beacon GUIDE_HIDDEN" in l) for l in lines)
    serving = any("serving[" in l for l in lines)
    seen_probe = False
    reloaded = False
    for raw in lines:
        line = raw.rstrip("\n")
        m = BEACON_RE.search(line)
        if m:
            tag, data = m.group(1), m.group(2) or ""
            if tag == "BOOT":
                continue
            if _progress_label(tag, data) or tag in ("P756F", "P1410F", "PROBE_FAIL"):
                seen_probe = True
        elif seen_probe and line.startswith("[LOG] GET /document/en/ps5/ "):
            reloaded = True
    last = _last_probe_stage(lines)
    if last and not rec.get("last_probe_event"):
        rec["last_probe_event"] = last
    tail = (" Last probe event: %s." % last) if last else ""
    if guide:
        kind = "guide_closed"
        detail = "User's Guide closed/backgrounded before a probe result." + tail
        reason = "User's Guide closed/backgrounded before probe outcome"
    elif serving:
        kind = "host_restart"
        detail = "Host restarted before a probe result." + tail
        reason = "host restarted before probe outcome"
    elif reloaded:
        kind = "page_reload"
        detail = ("Probe stopped before a result and the page was reloaded; the log "
                  "does not distinguish OOM, system-software error, browser crash, "
                  "console crash or manual reopen." + tail)
        reason = "probe stopped before result; page reloaded (cause not logged)"
    else:
        kind = "interrupted"
        detail = ("Probe stopped before a result without a logged close/reload; the "
                  "log does not distinguish OOM, system-software error, browser "
                  "crash, console crash or host interruption." + tail)
        reason = "probe stopped before result (cause not logged)"
    rec["abort_kind"] = kind
    rec["abort_detail"] = detail
    rec["reason"] = reason


def import_log(log_path, history_path: Path, root: Path,
               active_probe: str = "", replace: bool = False):
    """Import one or more host.log files into JSONL history.

    log_path may be a single path or an ordered list of paths (oldest first).
    """
    log_paths = [Path(log_path)] if isinstance(log_path, (str, Path)) else [Path(p) for p in log_path]
    imported = []
    for idx, log_path in enumerate(log_paths):
        acc = AttemptAccumulator(source="host.log")
        ln = 0
        seg_lines = []
        if log_path.exists():
            with log_path.open("r", encoding="utf-8", errors="replace") as fp:
                for ln, raw in enumerate(fp, 1):
                    line = raw.rstrip("\r\n")
                    m = BEACON_RE.search(line)
                    if not m:
                        seg_lines.append(line)
                        continue
                    tag, data = m.group(1), m.group(2) or ""
                    finished = acc.on_event(tag, data, line=ln)
                    if finished:
                        extra = seg_lines if tag == "BOOT" else seg_lines + [line]
                        for rec in finished:
                            _enrich_abort(rec, extra)
                    if tag == "BOOT":
                        seg_lines = [line]
                    else:
                        seg_lines.append(line)
            # If the final (active) host log ends mid-attempt with no result or
            # verdict yet, leave it for the live tracker to record when it
            # completes rather than importing a duplicate provisional attempt.
            unfinished = (acc.cur is not None and acc.cur.get("result") is None and
                          not acc.cur.get("verdict"))
            finished = acc.flush(line=ln if log_path.exists() else None)
            for rec in finished:
                _enrich_abort(rec, seg_lines)
            if unfinished and idx == len(log_paths) - 1 and acc.done:
                acc.done.pop()
        slug = _log_slug(log_path)
        for a in acc.done:
            start, end = a.get("start_line"), a.get("end_line")
            a["id"] = "hist-%s-%s-%s" % (slug, start, end)
            a["source_log"] = "%s/%s" % (log_path.parent.name, log_path.name)
            imported.append(a)

    # Assign the current probe-file SHA to the latest historical revision of
    # each family so future live attempts continue that revision unless the
    # probe file changes again.  Older historical revisions stay hash-less.
    lookup = _code_info(root, active_probe)
    for family in ("probe757", "probe1410"):
        fam_attempts = [a for a in imported if a.get("family") == family and a.get("meta_raw")]
        if not fam_attempts:
            continue
        last = fam_attempts[-1]
        last_sig = _signature(last.get("family"), last.get("meta") or {}, last.get("smart_style") or "legacy")
        info = lookup(family)
        for a in fam_attempts:
            sig = _signature(a.get("family"), a.get("meta") or {}, a.get("smart_style") or "legacy")
            if sig == last_sig:
                a["probe_sha256"] = info.get("sha256", "")
                a["probe_file"] = info.get("file", a.get("probe_file", ""))

    existing = [] if replace else load_history(history_path)
    existing_ids = {r.get("id") for r in existing}
    # Avoid duplicate import if host.log already contains attempts recorded by
    # a live tracker: match the trailing run of live records against imported
    # records by outcome/result fields.
    live = [r for r in existing if r.get("source") == "live"]
    if live:
        def key(r):
            return (r.get("outcome"), r.get("reason"), r.get("hit_fd"),
                    r.get("pid"), r.get("meta_raw"), r.get("smart_style"))
        live_keys = [key(r) for r in live]
        if len(imported) >= len(live) and [key(r) for r in imported[-len(live):]] == live_keys:
            imported = imported[:-len(live)]

    records = []
    for a in imported:
        aid = a.get("id")
        if aid in existing_ids:
            continue
        existing_ids.add(aid)
        records.append(a)

    if replace:
        existing = records
    else:
        nonlive = [r for r in existing if r.get("source") != "live"]
        existing = nonlive + records + live
    if existing:
        history_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = history_path.with_suffix(history_path.suffix + ".tmp")
        with tmp.open("w", encoding="utf-8") as fp:
            for r in existing:
                fp.write(json.dumps(r, separators=(",", ":"), sort_keys=True) + "\n")
        tmp.replace(history_path)
    return existing


# --------------------------------------------------------------------------
# Reporting

FIELD_LABELS = {
    "pages": "pages",
    "expSplit": "splitFree",
    "expDrain": "drainBytes",
    "expDrainW": "drainWrites",
    "expMaxTail": "maxTail",
    "expRetryB": "retryB",
    "expSkipGrow": "skipGrow",
    "expReorder": "reorderR9",
    "expFree": "freeOrder",
    "probe": "probe",
    "lateSplit": "lateSplit",
    "expLateSplit": "lateSplit",
    "writev": "writev",
    "expWritev": "writev",
    "earlyCleanup": "earlyCleanup",
    "expEarlyCleanup": "earlyCleanup",
    "expProbe": "expProbe",
}


def _meta_for_display(meta: dict) -> str:
    if "config" in meta:
        return str(meta["config"])[:140]
    parts = []
    for k in ("rounds", "pages", "lateSplit", "expSplit", "expDrain", "expDrainW", "expMaxTail",
              "expRetryB", "expSkipGrow", "expProbe", "writev", "earlyCleanup"):
        if k in meta:
            parts.append("%s=%s" % (FIELD_LABELS.get(k, k), meta[k]))
    return " ".join(parts)


def _diff_note(prev: dict | None, cur: dict) -> str:
    if prev is None:
        return "initial recorded revision"
    notes = []
    if prev.get("family") != cur.get("family"):
        notes.append("probe %s → %s" % (prev.get("family") or "none", cur.get("family") or "none"))
    if prev.get("probe_file") != cur.get("probe_file") and cur.get("probe_file"):
        notes.append("file → %s" % cur["probe_file"])
    pm, cm = prev.get("meta") or {}, cur.get("meta") or {}
    keys = set(pm) | set(cm)
    for k in sorted(keys):
        if pm.get(k) == cm.get(k):
            continue
        label = FIELD_LABELS.get(k, k)
        pv = str(pm.get(k, "∅"))
        cv = str(cm.get(k, "∅"))
        if len(pv) > 70:
            pv = pv[:67] + "…"
        if len(cv) > 70:
            cv = cv[:67] + "…"
        notes.append("%s %s→%s" % (label, pv, cv))
    if prev.get("smart_style") != cur.get("smart_style"):
        if cur.get("smart_style") == "smart-close":
            notes.append("smart appcache fd detection/close added")
        elif prev.get("smart_style") == "smart-close":
            notes.append("smart appcache fd detection/close removed")
        else:
            notes.append("smart style → %s" % cur.get("smart_style"))
    if (prev.get("probe_sha256") and cur.get("probe_sha256") and
            prev.get("probe_sha256") != cur.get("probe_sha256")):
        notes.append("probe JS modified (%s… → %s…)" %
                     (prev["probe_sha256"][:8], cur["probe_sha256"][:8]))
    if not notes:
        notes.append("probe modified (new fingerprint)")
    return "; ".join(notes)


def _probe_number(a: dict):
    return _probe_number_of(a)


def build_report(attempts: list[dict]):
    # Attempts are expected in chronological / append order.
    raw_attempts = [a for a in attempts if isinstance(a, dict)]
    excluded_no_probe = [a for a in raw_attempts if not _has_probe_data(a)]
    probe_attempts = [a for a in raw_attempts if _has_probe_data(a)]
    for i, a in enumerate(probe_attempts):
        a["_idx"] = i
        a.setdefault("family", "")
        a.setdefault("probe_tag", "")
        a.setdefault("meta", {})
        a.setdefault("smart_style", "legacy")
        a.setdefault("probe_sha256", "")
        a.setdefault("outcome", "other")
        a.setdefault("abort_kind", None)
        a.setdefault("abort_detail", None)
        a.setdefault("last_probe_event", "")
        a["probe_data"] = True
        a["probe_num"] = _probe_number(a)
        a["model_probe"] = _is_model_attempt(a)
        # Normalise legacy history records: P184–P672 diagnostic micro-probes
        # used numeric VERDICT = getpid() success, not the tail/FD outcome model.
        if _is_legacy_attempt(a) and a.get("outcome") not in ("legacy_ok", "legacy_fail", "aborted"):
            verdict = str(a.get("verdict") or "").strip()
            token = verdict.split("|")[0] if verdict else ""
            if token.isdigit():
                a["outcome"] = "legacy_ok"
                a["reason"] = "diagnostic micro-probe completed (legacy numeric VERDICT)"
            elif token:
                a["outcome"] = "legacy_fail"
                a["reason"] = "diagnostic micro-probe failed: " + token
            elif a.get("result") or a.get("result_raw"):
                a["outcome"] = "legacy_ok"
                a["reason"] = "diagnostic micro-probe returned legacy result"
        if a.get("outcome") == "aborted" and not a.get("abort_kind"):
            a["abort_kind"] = "interrupted"
        if not a.get("abort_detail"):
            a["abort_detail"] = ""
        # Diagnostic micro-probes P184–P672 are kept as one readable early
        # revision (all attempts remain in timeline/total counts); P673+ probe
        # versions and probe757 modifications each get their own revision.
        if not a["model_probe"]:
            a["signature"] = "early-diagnostic"
        else:
            a["signature"] = _signature(a.get("family"), a.get("meta") or {},
                                        a.get("smart_style") or "legacy")
        a["_era"] = _probe_era(a)

    revisions = []
    last_rev = None
    for a in probe_attempts:
        sig = a["signature"]
        sha = a.get("probe_sha256") or ""
        early = not a["model_probe"]
        if early:
            if last_rev is not None and last_rev.get("signature") == "early-diagnostic":
                rev = last_rev
            else:
                rev = None
        elif (last_rev is not None and last_rev.get("signature") == sig and
              not (sha and last_rev.get("probe_sha256") and sha != last_rev["probe_sha256"])):
            rev = last_rev
        else:
            rev = None
        if rev is None:
            # Chronological segmentation: a probe edit starts a new revision,
            # even if the configuration later changes back to an older one.
            if early:
                rev = {
                    "id": "r%d" % (len(revisions) + 1),
                    "signature": sig,
                    "family": "early",
                    "probe_file": "",
                    "probe_sha256": "",
                    "meta": {"config": "early diagnostic micro-probes P184–P672 (legacy VERDICT/result; not tail/FD accuracy)"},
                    "meta_raw": "",
                    "smart_style": "legacy",
                    "attempts": [],
                    "first_attempt": a["_idx"],
                    "last_attempt": a["_idx"],
                    "first_seen": a.get("started_at") or "",
                    "last_seen": a.get("ended_at") or "",
                    "note": "diagnostic micro-probes (legacy VERDICT/result; not scored as hit/tail/FD)",
                }
            else:
                rev = {
                    "id": "r%d" % (len(revisions) + 1),
                    "signature": sig,
                    "family": a.get("family") or "unknown",
                    "probe_file": a.get("probe_file") or "",
                    "probe_sha256": sha,
                    "meta": a.get("meta") or {},
                    "meta_raw": a.get("meta_raw") or "",
                    "smart_style": a.get("smart_style") or "legacy",
                    "attempts": [],
                    "first_attempt": a["_idx"],
                    "last_attempt": a["_idx"],
                    "first_seen": a.get("started_at") or "",
                    "last_seen": a.get("ended_at") or "",
                }
                if revisions:
                    if revisions[-1].get("family") == "early":
                        rev["note"] = "tail/FD probe era begins (%s)" % rev["family"]
                    else:
                        rev["note"] = _diff_note(revisions[-1], rev)
                else:
                    rev["note"] = "baseline"
            rev["era"] = a["_era"]
            revisions.append(rev)
            last_rev = rev
        rev["attempts"].append(a)
        rev["last_attempt"] = a["_idx"]
        if a.get("started_at") and not rev["first_seen"]:
            rev["first_seen"] = a["started_at"]
        if a.get("ended_at"):
            rev["last_seen"] = a["ended_at"]
        a["_revision"] = rev["id"]
        a["_era"] = rev["era"]

    for rev in revisions:
        c = collections.Counter(a["outcome"] for a in rev["attempts"])
        resolved = sum(c[k] for k in RESOLVED)
        rev["counts"] = dict(c)
        rev["total"] = len(rev["attempts"])
        rev["resolved"] = resolved
        rev["legacy_ok"] = c.get("legacy_ok", 0)
        rev["legacy_fail"] = c.get("legacy_fail", 0)
        rev["aborted"] = c.get("aborted", 0)
        for k in RESOLVED:
            rev["%s_rate" % k] = (100.0 * c.get(k, 0) / resolved) if resolved else 0.0
        rev["meta_summary"] = _meta_for_display(rev.get("meta") or {})
        rev["sha_short"] = (rev.get("probe_sha256") or "")[:12]
        rev["first_seen_text"] = _iso(rev.get("first_seen"))
        rev["last_seen_text"] = _iso(rev.get("last_seen"))

    overall_counts = collections.Counter(a["outcome"] for a in probe_attempts)
    model_attempts = [a for a in probe_attempts if a.get("model_probe")]
    model_counts = collections.Counter(a["outcome"] for a in model_attempts)
    overall_resolved = sum(model_counts[k] for k in RESOLVED)
    overall = {
        "total": len(probe_attempts),
        "resolved": overall_resolved,
        "aborted": overall_counts.get("aborted", 0),
        "model_total": len(model_attempts),
        "model_aborted": model_counts.get("aborted", 0),
        "legacy_ok": overall_counts.get("legacy_ok", 0),
        "legacy_fail": overall_counts.get("legacy_fail", 0),
        "legacy_total": overall_counts.get("legacy_ok", 0) + overall_counts.get("legacy_fail", 0),
        "excluded_no_probe": len(excluded_no_probe),
        "counts": {k: overall_counts.get(k, 0) for k in list(RESOLVED) + list(LEGACY) + ["aborted"]},
        "rates": {k: (100.0 * overall_counts.get(k, 0) / overall_resolved) if overall_resolved else 0.0
                  for k in RESOLVED},
    }
    abort_kinds = collections.Counter()
    abort_stages = collections.Counter()
    for a in probe_attempts:
        if a.get("outcome") != "aborted":
            continue
        abort_kinds[a.get("abort_kind") or "interrupted"] += 1
        label = a.get("last_probe_event") or "no probe event logged"
        if label.startswith("POC round"):
            label = "during POC rounds"
        abort_stages[label] += 1
    current = revisions[-1] if revisions else None
    return {
        "overall": overall,
        "revisions": revisions,
        "current": current,
        "attempts": probe_attempts,
        "excluded_no_probe": len(excluded_no_probe),
        "abort_kinds": dict(abort_kinds),
        "abort_stages": dict(abort_stages.most_common(15)),
    }


def _esc(s):
    return html.escape(str(s), quote=True)


def _render_timeline_svg(report) -> str:
    attempts = report["attempts"]
    revisions = report["revisions"]
    if not attempts:
        return '<p class="muted">No attempts recorded yet.</p>'
    n = len(attempts)
    cols = min(n, 100)
    cell_w, gap = 10.5, 1.5
    label_w, right = 58, 16
    top, row_h, bar_h = 42, 24, 16
    rows = (n + cols - 1) // cols
    width = int(round(label_w + cols * cell_w + right))
    height = top + rows * row_h + 28
    left = label_w
    svg = []
    svg.append('<svg class="chart timeline" viewBox="0 0 %d %d" width="%d" height="%d" role="img">' % (
        width, height, width, height))
    # revision background bands (wrapped across rows)
    for i, rev in enumerate(revisions):
        start_i = max(0, rev["first_attempt"])
        end_i = min(n - 1, rev["last_attempt"])
        if end_i < start_i:
            continue
        fill = "#18242c" if i % 2 == 0 else "#1d2b34"
        for row in range(start_i // cols, end_i // cols + 1):
            c0 = start_i % cols if row == start_i // cols else 0
            c1 = end_i % cols if row == end_i // cols else cols - 1
            row_max = min(cols, n - row * cols) - 1
            c1 = min(c1, row_max)
            if c1 < c0:
                continue
            x0 = left + c0 * cell_w
            x1 = left + (c1 + 1) * cell_w
            y0 = top + row * row_h - 2
            svg.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%d" fill="%s"><title>%s %s — %s</title></rect>' % (
                x0, y0, max(1.0, x1 - x0), row_h - 2, fill,
                _esc(rev["id"]), _esc(rev.get("family") or ""), _esc(rev.get("note", ""))))
    # dashed markers at probe revision changes
    for rev in revisions[1:]:
        pos = rev["first_attempt"]
        if pos <= 0 or pos >= n:
            continue
        row, col = divmod(pos, cols)
        x = left + col * cell_w
        y = top + row * row_h - 2
        svg.append('<line x1="%.1f" y1="%d" x2="%.1f" y2="%d" stroke="#7d93a2" stroke-width="1" stroke-dasharray="2 2" opacity="0.8"/>' % (
            x, y, x, y + bar_h + 4))
    # outcome cells
    for i, a in enumerate(attempts):
        row, col = divmod(i, cols)
        x = left + col * cell_w + gap / 2
        y = top + row * row_h
        outcome = a.get("outcome", "aborted")
        color = OUTCOME_COLORS.get(outcome, "#b18cff")
        title = "#%d %s %s — %s%s" % (
            i + 1, a.get("probe_tag") or a.get("_revision", "?"),
            OUTCOME_LABELS.get(outcome, outcome),
            a.get("reason") or "",
            (" fd=%s" % a.get("hit_fd")) if a.get("hit_fd") is not None else "")
        if a.get("outcome") == "aborted":
            title += " [" + (a.get("abort_kind") or "interrupted") + "]"
            if a.get("last_probe_event"):
                title += " last=" + str(a.get("last_probe_event"))
        if a.get("started_at"):
            title += " " + _iso(a.get("started_at"))
        svg.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%d" rx="1.5" fill="%s"><title>%s</title></rect>' % (
            x, y, cell_w - gap, bar_h, color, _esc(title)))
    # row range labels
    for row in range(rows):
        lo = row * cols + 1
        hi = min(n, (row + 1) * cols)
        label = str(lo) if lo == hi else "%d–%d" % (lo, hi)
        y = top + row * row_h + 12
        svg.append('<text x="%d" y="%d" fill="#778a97" font-size="10" font-family="monospace" text-anchor="end">%s</text>' % (
            left - 7, y, label))
    svg.append('<text x="%d" y="%d" fill="#9fb1be" font-size="10" font-family="monospace">%s</text>' % (
        left, height - 8, _esc("left → right, then top → bottom · hover a cell for attempt details · dashed lines mark probe changes")))
    svg.append('</svg>')
    return "".join(svg)


def _render_cumulative_svg(report) -> str:
    # Tail/FD accuracy model only (P673+ / P756 / P1410), excluding the
    # P184–P672 legacy diagnostic probes.
    attempts = [a for a in report.get("attempts", []) if a.get("model_probe")]
    resolved = []
    for i, a in enumerate(attempts):
        if a.get("outcome") in RESOLVED:
            resolved.append((i + 1, 1 if a.get("outcome") == "hit" else 0, a))
    if not resolved:
        return '<p class="muted">No resolved tail/FD probe outcomes yet.</p>'
    width, height = 1100, 230
    left, right, top, bottom = 52, 18, 18, 34
    plot_w = width - left - right
    plot_h = height - top - bottom
    n = max(1, len(attempts))
    svg = ['<svg class="chart" viewBox="0 0 %d %d" width="100%%" role="img" preserveAspectRatio="none">' % (width, height)]
    # grid/axes
    for pct in (0, 25, 50, 75, 100):
        y = top + plot_h * (1 - pct / 100.0)
        svg.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#2c3a44" stroke-width="1"/>' % (left, y, width - right, y))
        svg.append('<text x="%d" y="%.1f" fill="#778a97" font-size="10" font-family="monospace" text-anchor="end">%d%%</text>' % (left - 6, y + 3, pct))
    # revision boundaries in model-attempt space
    for rev in report["revisions"][1:]:
        if rev.get("era") == "early":
            continue
        before = sum(1 for a in attempts if a.get("_idx", 0) < rev.get("first_attempt", 0))
        if before <= 0 or before >= n:
            continue
        x = left + plot_w * before / n
        svg.append('<line x1="%.1f" y1="%d" x2="%.1f" y2="%d" stroke="#526776" stroke-width="1" stroke-dasharray="3 3"/>' % (x, top, x, top + plot_h))
    # cumulative line (resolved tail/FD attempts only)
    hits = 0
    total = 0
    pts = []
    for idx, (attempt_no, is_hit, _a) in enumerate(resolved):
        hits += is_hit
        total += 1
        x = left + plot_w * (attempt_no - 1) / max(1, n - 1)
        y = top + plot_h * (1 - hits / total)
        pts.append((x, y))
    path = " ".join(("M" if i == 0 else "L") + "%.1f,%.1f" % p for i, p in enumerate(pts))
    svg.append('<path d="%s" fill="none" stroke="#7ee0ff" stroke-width="2"/>' % path)
    # endpoint dot + label
    last_x, last_y = pts[-1]
    svg.append('<circle cx="%.1f" cy="%.1f" r="3" fill="#7ee0ff"/>' % (last_x, last_y))
    svg.append('<text x="%d" y="%d" fill="#9fb1be" font-size="11" font-family="monospace">resolved tail/FD probe attempts →</text>' % (left, height - 10))
    svg.append('<text x="%d" y="%d" fill="#9fb1be" font-size="11" font-family="monospace" text-anchor="end">cumulative hit rate</text>' % (width - right, height - 10))
    svg.append('</svg>')
    return "".join(svg)


def _render_stacked_bars(rev) -> str:
    counts = rev.get("counts") or {}
    if rev.get("family") == "early":
        keys = ("legacy_ok", "legacy_fail", "aborted")
        total = rev.get("total") or 0
    else:
        keys = RESOLVED
        total = rev.get("resolved") or 0
    if not total:
        return '<span class="muted">no resolved tail/FD outcomes</span>'
    segs = []
    for k in keys:
        n = counts.get(k, 0)
        if not n:
            continue
        pct = 100.0 * n / total
        segs.append('<span class="seg" style="width:%.2f%%;background:%s" title="%s: %d (%.1f%%)"></span>' % (
            pct, OUTCOME_COLORS[k], OUTCOME_LABELS[k], n, pct))
    return '<div class="stack">%s</div>' % "".join(segs)


def report_summary(report):
    """Compact JSON-friendly report without the per-attempt event list."""
    out = {
        "overall": report.get("overall", {}),
        "abort_kinds": report.get("abort_kinds", {}),
        "abort_stages": report.get("abort_stages", {}),
        "current": None,
        "revisions": [],
    }
    cur = report.get("current")
    if cur:
        out["current"] = {k: v for k, v in cur.items() if k != "attempts"}
    for rev in report.get("revisions", []):
        out["revisions"].append({k: v for k, v in rev.items() if k != "attempts"})
    return out


def _probe_era(a: dict) -> str:
    if a.get("_era"):
        return a["_era"]
    num = a.get("probe_num")
    if num is None:
        num = _probe_number(a)
    fam = a.get("family") or ""
    smart = a.get("smart_style") or "legacy"
    if num is None or num < MODEL_MIN_PROBE:
        return "early"
    if num <= 710:
        return "p673_710"
    if num <= 755:
        return "p711_755"
    if fam == "probe1410":
        return "p1410"
    if fam == "probe757" and smart == "smart-close":
        return "p757_smart"
    return "p757_legacy"


ERA_LABELS = [
    ("early", "Early diagnostic probes P184–P672 (legacy VERDICT)"),
    ("p673_710", "Tail/FD probes P673–P710"),
    ("p711_755", "Tail/FD probes P711–P755"),
    ("p757_legacy", "P756 / probe757 (pre-smart-close)"),
    ("p1410", "P1410 / 14.10 probe"),
    ("p757_smart", "P756 / probe757 + smart-close (current)"),
]


def render_progression_svg(report, generated_at=None) -> str:
    """Compact README-friendly infographic (pure static SVG)."""
    attempts = report.get("attempts", [])
    revisions = report.get("revisions", [])
    generated_at = generated_at or _dt.datetime.now().strftime("%Y-%m-%d %H:%M")
    width = 1400
    esc = lambda s: html.escape(str(s), quote=True)
    out = []
    out.append('<rect width="100%" height="100%" fill="#10161b"/>')
    out.append('<style>text{font-family:ui-monospace,\'DejaVu Sans Mono\',monospace;fill:#d7e2e8}.muted{fill:#8496a3}.title{fill:#7ee0ff;font-weight:700;letter-spacing:2px}.k{fill:#8496a3;font-size:12px}.v{fill:#ffffff;font-weight:700}.s{fill:#8496a3;font-size:11px}.lbl{font-size:12px}.note{fill:#c7d3db;font-size:12px}.hit{fill:#47d16c}.tail{fill:#f0b84b}.fd{fill:#f2764a}.other{fill:#b18cff}.legacy{fill:#4da3ff}.legacyfail{fill:#c79bff}</style>')
    out.append('<text x="30" y="42" class="title" font-size="24">KRAKEN PROBE PROGRESSION</text>')
    out.append('<text x="30" y="63" class="muted" font-size="12">Probe attempts with probe metadata/result across development logs · updated %s</text>' % esc(generated_at))

    ov = report["overall"]
    cur = report.get("current")
    cards = [
        ("Probe attempts", str(ov["total"]), "has probe data"),
        ("Tail/FD resolved", str(ov["resolved"]), "hit + tail + FD + other"),
        ("All-time hits", "%d (%.1f%%)" % (ov["counts"]["hit"], ov["rates"]["hit"]), "of tail/FD resolved"),
        ("Tail misses", "%d (%.1f%%)" % (ov["counts"]["tail_miss"], ov["rates"]["tail_miss"]), "of tail/FD resolved"),
        ("FD misses", "%d (%.1f%%)" % (ov["counts"]["fd_miss"], ov["rates"]["fd_miss"]), "of tail/FD resolved"),
        ("Aborted probes", str(ov["aborted"]), "stopped before result"),
        ("Current revision", "%s · %.1f%% hit" % (cur["id"], cur["hit_rate"]) if cur else "—", ("%d resolved / %d attempts" % (cur["resolved"], cur["total"])) if cur else ""),
    ]
    cw, gap, x0, y0 = 180, 10, 30, 84
    for i, (k, v, sub) in enumerate(cards):
        x = x0 + i * (cw + gap)
        out.append('<rect x="%d" y="%d" width="%d" height="78" rx="8" fill="#151f26" stroke="#2b3a44"/>' % (x, y0, cw))
        out.append('<text x="%d" y="%d" class="k">%s</text>' % (x + 10, y0 + 21, esc(k)))
        fs = 15 if len(v) > 15 else 18 if len(v) > 13 else 21 if len(v) > 10 else 24
        out.append('<text x="%d" y="%d" class="v" font-size="%d">%s</text>' % (x + 10, y0 + 47, fs, esc(v)))
        out.append('<text x="%d" y="%d" class="s">%s</text>' % (x + 10, y0 + 65, esc(sub)))

    # Attempt timeline
    ty = 194
    out.append('<text x="30" y="%d" font-size="15" font-weight="700">Attempt timeline by probe revision</text>' % (ty - 10))
    out.append('<text x="1370" y="%d" class="muted" font-size="11" text-anchor="end">wrapped grid · each cell = 1 attempt · hover for revision details</text>' % (ty - 10))
    tx, tw = 30, 1340
    n = max(1, len(attempts))
    cols = min(n, 100)
    left = tx + 44
    cell_w = (tw - 48) / cols
    row_h, bar_h = 23, 16
    rows = max(1, (n + cols - 1) // cols)
    th = 30 + rows * row_h + 8
    out.append('<rect x="%d" y="%d" width="%d" height="%d" rx="8" fill="#121a20" stroke="#2b3a44"/>' % (tx, ty, tw, th))
    top = ty + 18
    # revision background bands across wrapped rows
    for ri, rev in enumerate(revisions):
        start_i = max(0, rev.get("first_attempt", 0))
        end_i = min(n - 1, rev.get("last_attempt", start_i))
        if end_i < start_i:
            continue
        fill = "#18242c" if ri % 2 == 0 else "#1b2831"
        for row in range(start_i // cols, end_i // cols + 1):
            c0 = start_i % cols if row == start_i // cols else 0
            c1 = end_i % cols if row == end_i // cols else cols - 1
            row_max = min(cols, n - row * cols) - 1
            c1 = min(c1, row_max)
            if c1 < c0:
                continue
            x0 = left + c0 * cell_w
            x1 = left + (c1 + 1) * cell_w
            y0 = top + row * row_h
            out.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%d" fill="%s"><title>%s %s — %s</title></rect>' % (
                x0, y0, max(1.0, x1 - x0), bar_h + 4, fill,
                esc(rev["id"]), esc(rev.get("family") or ""), esc(rev.get("note", ""))))
    # dashed markers at probe revision changes
    for rev in revisions[1:]:
        pos = rev.get("first_attempt", 0)
        if pos <= 0 or pos >= n:
            continue
        row, col = divmod(pos, cols)
        x = left + col * cell_w
        y = top + row * row_h
        out.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#7d93a2" stroke-width="1" stroke-dasharray="2 2" opacity="0.8"/>' % (
            x, y - 1, x, y + bar_h + 5))
    # attempt cells
    for i, a in enumerate(attempts):
        row, col = divmod(i, cols)
        x = left + col * cell_w + 0.8
        y = top + row * row_h
        colr = OUTCOME_COLORS.get(a.get("outcome", "aborted"), "#b18cff")
        title = "#%d %s — %s%s" % (
            i + 1, a.get("probe_tag") or a.get("_revision", "?"),
            OUTCOME_LABELS.get(a.get("outcome", "aborted"), a.get("outcome", "aborted")),
            (" — " + str(a.get("reason"))) if a.get("reason") else "")
        out.append('<rect x="%.2f" y="%d" width="%.2f" height="%d" rx="1.5" fill="%s"><title>%s</title></rect>' % (
            x, y, max(0.55, cell_w - 1.6), bar_h, colr, esc(title)))
    # row range labels
    for row in range(rows):
        lo = row * cols + 1
        hi = min(n, (row + 1) * cols)
        label = str(lo) if lo == hi else "%d–%d" % (lo, hi)
        out.append('<text x="%d" y="%d" fill="#778a97" font-size="10" text-anchor="end">%s</text>' % (
            left - 6, top + row * row_h + 12, esc(label)))
    out.append('<text x="%d" y="%d" class="muted" font-size="10">attempt # left → right, then top → bottom · dashed lines mark probe changes</text>' % (
        left, ty + th - 7))
    legend_y = ty + th + 18
    lx = tx
    legend = [
        ("hit", "Hit / success"), ("tail_miss", "Tail miss"), ("fd_miss", "FD-table miss"),
        ("other", "Other failure"), ("legacy_ok", "Legacy probe OK"),
        ("legacy_fail", "Legacy probe fail"), ("aborted", "Aborted / interrupted"),
    ]
    for k, label in legend:
        out.append('<rect x="%d" y="%d" width="10" height="10" rx="2" fill="%s"/>' % (lx, legend_y - 9, OUTCOME_COLORS[k]))
        out.append('<text x="%d" y="%d" class="muted" font-size="10">%s</text>' % (lx + 15, legend_y, esc(label)))
        lx += 188

    # Era stacked outcome bars
    py = legend_y + 38
    out.append('<text x="30" y="%d" font-size="15" font-weight="700">Outcome mix by probe era</text>' % (py - 10))
    out.append('<text x="1370" y="%d" class="muted" font-size="11" text-anchor="end">tail/FD bars = resolved outcomes · diagnostic row = legacy OK/fail + aborted</text>' % (py - 10))
    out.append('<rect x="30" y="%d" width="1340" height="274" rx="8" fill="#121a20" stroke="#2b3a44"/>' % py)
    era_rows = []
    for era, label in ERA_LABELS:
        group = [a for a in attempts if _probe_era(a) == era]
        if not group:
            continue
        counts = collections.Counter(a.get("outcome") for a in group)
        resolved = sum(counts[k] for k in RESOLVED)
        era_rows.append((era, label, len(group), resolved, counts))
    row_y = py + 26
    for era, label, total, resolved, counts in era_rows:
        out.append('<text x="48" y="%d" class="lbl">%s</text>' % (row_y + 12, esc(label)))
        if era == "early":
            sub = "%d attempts · %d legacy OK · %d fail · %d aborted" % (
                total, counts.get("legacy_ok", 0), counts.get("legacy_fail", 0), counts.get("aborted", 0))
            keys = ("legacy_ok", "legacy_fail", "aborted")
            denom = total
        else:
            sub = "%d attempts · %d resolved · %d aborted" % (total, resolved, counts.get("aborted", 0))
            keys = RESOLVED
            denom = resolved
        out.append('<text x="48" y="%d" class="muted" font-size="10">%s</text>' % (row_y + 27, esc(sub)))
        bx, bw = 460, 760
        out.append('<rect x="%d" y="%d" width="%d" height="22" rx="4" fill="#1b2831"/>' % (bx, row_y, bw))
        if denom:
            cx = bx
            for k in keys:
                cnt = counts.get(k, 0)
                if not cnt:
                    continue
                seg = bw * cnt / denom
                out.append('<rect x="%.1f" y="%d" width="%.1f" height="22" fill="%s"><title>%s: %d (%.1f%%)</title></rect>' % (
                    cx, row_y, max(0.5, seg), OUTCOME_COLORS[k], esc(OUTCOME_LABELS[k]), cnt, 100.0 * cnt / denom))
                cx += seg
        if era == "early":
            out.append('<text x="1240" y="%d" class="muted" font-size="13" font-weight="700">diagnostic</text>' % (row_y + 16))
        else:
            hit_pct = (100.0 * counts.get("hit", 0) / resolved) if resolved else 0.0
            out.append('<text x="1240" y="%d" class="hit" font-size="17" font-weight="700">%.1f%%</text>' % (row_y + 16, hit_pct))
            out.append('<text x="1310" y="%d" class="muted" font-size="10">hit rate</text>' % (row_y + 16))
        row_y += 42

    # footer / current details
    foot_y = py + 274 + 34
    height = foot_y + 104
    out.insert(0, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" role="img">' % (width, height, width, height))
    if cur:
        detail = "Current %s · %s · %s" % (cur["id"], cur["family"], cur.get("meta_summary") or "")
        out.append('<text x="30" y="%d" class="note">%s</text>' % (foot_y, esc(detail[:180])))
        out.append('<text x="30" y="%d" class="muted" font-size="11">change: %s</text>' % (foot_y + 20, esc((cur.get("note") or "")[:180])))
    out.append('<text x="30" y="%d" class="muted" font-size="11">Aborted = probe data seen, then stopped before result: possible OOM, system-software error, browser/console crash, Guide close/reload or host restart (logs rarely name the cause).</text>' % (foot_y + 42))
    out.append('<text x="30" y="%d" class="muted" font-size="11">Tail/FD accuracy uses P673+ resolved probes; P184–P672 legacy diagnostic probes are shown separately. %d no-probe BOOT attempts excluded.</text>' % (foot_y + 60, ov.get("excluded_no_probe", 0)))
    out.append('<text x="30" y="%d" class="muted" font-size="11">Full report: probe_tracker.html · live host endpoint: /probe/tracker · history: probe_history.jsonl</text>' % (foot_y + 84))
    out.append('</svg>')
    return "\n".join(out)


def render_current_svg(report, generated_at=None) -> str:
    """Narrow, mobile-first SVG summary + attempt timeline for the current probe."""
    generated_at = generated_at or _dt.datetime.now().strftime("%Y-%m-%d %H:%M")
    esc = lambda s: html.escape(str(s), quote=True)
    cur = report.get("current")
    width = 560
    if not cur:
        return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 180" width="560" height="180" role="img">'
                '<rect width="100%" height="100%" fill="#10161b"/>'
                '<text x="20" y="52" fill="#7ee0ff" font-size="28" font-weight="700">CURRENT PROBE</text>'
                '<text x="20" y="88" fill="#8496a3" font-size="14">No probe attempts recorded yet.</text></svg>')
    rev_id = cur["id"]
    attempts = [a for a in report.get("attempts", []) if a.get("_revision") == rev_id]
    n = len(attempts)
    counts = cur.get("counts") or {}
    total = cur.get("total", n)
    resolved = cur.get("resolved", 0)
    aborted = cur.get("aborted", 0)
    hit_rate = cur.get("hit_rate", 0.0)
    rate = lambda k: (100.0 * counts.get(k, 0) / resolved) if resolved else 0.0
    out = []
    out.append('<rect width="100%" height="100%" fill="#10161b"/>')
    out.append('<style>text{font-family:ui-monospace,\'DejaVu Sans Mono\',monospace;fill:#d7e2e8}.muted{fill:#8496a3}.title{fill:#7ee0ff;font-weight:700;letter-spacing:1px}.k{fill:#8496a3;font-size:13px}.v{fill:#ffffff;font-weight:700}.s{fill:#8496a3;font-size:13px}.lbl{font-size:15px}.note{fill:#c7d3db;font-size:13px}.hit{fill:#47d16c}.tail{fill:#f0b84b}.fd{fill:#f2764a}.other{fill:#b18cff}</style>')
    out.append('<text x="20" y="38" class="title" font-size="28">CURRENT PROBE</text>')
    out.append('<text x="20" y="62" class="muted" font-size="14">%s · %s · %s · updated %s</text>' % (
        esc(rev_id), esc(cur.get("family") or "probe"), esc(cur.get("smart_style") or ""), esc(generated_at)))

    # 2-column metric cards
    cards = [
        ("Current revision", rev_id, "%s · %s" % (cur.get("family") or "probe", cur.get("smart_style") or "current")),
        ("Attempts", str(total), "%d resolved · %d aborted" % (resolved, aborted)),
        ("Hit rate", "%.1f%%" % hit_rate, "%d hits of %d resolved" % (counts.get("hit", 0), resolved)),
        ("Tail misses", "%d (%.1f%%)" % (counts.get("tail_miss", 0), rate("tail_miss")), "of resolved attempts"),
        ("FD-table misses", "%d (%.1f%%)" % (counts.get("fd_miss", 0), rate("fd_miss")), "of resolved attempts"),
        ("Other failures", "%d (%.1f%%)" % (counts.get("other", 0), rate("other")), "of resolved attempts"),
    ]
    margin, gap_x, gap_y, cw, ch = 20, 10, 10, 255, 82
    y0 = 78
    for i, (k, v, sub) in enumerate(cards):
        col = i % 2
        row = i // 2
        x = margin + col * (cw + gap_x)
        y = y0 + row * (ch + gap_y)
        out.append('<rect x="%d" y="%d" width="%d" height="%d" rx="8" fill="#151f26" stroke="#2b3a44"/>' % (x, y, cw, ch))
        out.append('<text x="%d" y="%d" class="k">%s</text>' % (x + 12, y + 22, esc(k)))
        fs = 20 if len(v) > 13 else 24 if len(v) > 10 else 28
        out.append('<text x="%d" y="%d" class="v" font-size="%d">%s</text>' % (x + 12, y + 52, fs, esc(v)))
        out.append('<text x="%d" y="%d" class="s">%s</text>' % (x + 12, y + 71, esc(sub)))
    grid_bottom = y0 + 3 * ch + 2 * gap_y

    # Current-probe timeline: 16 attempts per row
    ty = grid_bottom + 42
    out.append('<text x="20" y="%d" font-size="19" font-weight="700">Current probe attempt timeline</text>' % (ty - 10))
    tx, tw = 20, 520
    cols = min(max(1, n), 16)
    left = tx + 52
    cell_w = (tw - 56) / cols
    row_h, bar_h = 32, 24
    rows = max(1, (n + cols - 1) // cols)
    th = 16 + rows * row_h + 22
    out.append('<rect x="%d" y="%d" width="%d" height="%d" rx="8" fill="#121a20" stroke="#2b3a44"/>' % (tx, ty, tw, th))
    top = ty + 14
    for i, a in enumerate(attempts):
        row, col = divmod(i, cols)
        x = left + col * cell_w + 1.5
        y = top + row * row_h
        outcome = a.get("outcome", "aborted")
        colr = OUTCOME_COLORS.get(outcome, "#b18cff")
        title = "#%d/%d %s — %s%s" % (
            i + 1, n, a.get("probe_tag") or rev_id,
            OUTCOME_LABELS.get(outcome, outcome),
            (" — " + str(a.get("reason"))) if a.get("reason") else "")
        if a.get("outcome") == "aborted":
            title += " [" + (a.get("abort_kind") or "interrupted") + "]"
        if a.get("started_at"):
            title += " " + _iso(a.get("started_at"))
        out.append('<rect x="%.2f" y="%d" width="%.2f" height="%d" rx="2" fill="%s"><title>%s</title></rect>' % (
            x, y, max(1.0, cell_w - 3), bar_h, colr, esc(title)))
    for row in range(rows):
        lo = row * cols + 1
        hi = min(n, (row + 1) * cols)
        label = str(lo) if lo == hi else "%d–%d" % (lo, hi)
        out.append('<text x="%d" y="%d" fill="#8496a3" font-size="14" text-anchor="end">%s</text>' % (
            left - 8, top + row * row_h + 17, esc(label)))
    out.append('<text x="%d" y="%d" class="muted" font-size="12">each cell = 1 attempt · left → right, then top → bottom</text>' % (
        left, ty + th - 8))
    timeline_bottom = ty + th

    # Legend in 3 rows × 2 columns
    legend_y = timeline_bottom + 26
    legend_items = [("hit", "Hit / success"), ("tail_miss", "Tail miss"), ("fd_miss", "FD-table miss"),
                    ("other", "Other failure"), ("aborted", "Aborted / interrupted")]
    for i, (k, label) in enumerate(legend_items):
        col, row = i % 2, i // 2
        lx = tx + col * 260
        ly = legend_y + row * 26
        out.append('<rect x="%d" y="%d" width="14" height="14" rx="2" fill="%s"/>' % (lx, ly - 12, OUTCOME_COLORS[k]))
        out.append('<text x="%d" y="%d" class="muted" font-size="14">%s</text>' % (lx + 21, ly, esc(label)))
    legend_bottom = legend_y + 2 * 26

    # Outcome breakdown as large horizontal bars
    py = legend_bottom + 44
    out.append('<text x="20" y="%d" font-size="19" font-weight="700">Outcome breakdown</text>' % (py - 10))
    out.append('<rect x="20" y="%d" width="520" height="264" rx="8" fill="#121a20" stroke="#2b3a44"/>' % py)
    bx, bw = 38, 484
    row_y = py + 14
    for k in RESOLVED:
        cnt = counts.get(k, 0)
        pct = 100.0 * cnt / resolved if resolved else 0.0
        colr = OUTCOME_COLORS[k]
        out.append('<rect x="%d" y="%d" width="14" height="14" rx="2" fill="%s"/>' % (bx, row_y + 3, colr))
        out.append('<text x="%d" y="%d" font-size="15">%s</text>' % (bx + 22, row_y + 16, esc(OUTCOME_LABELS[k])))
        out.append('<text x="%d" y="%d" font-size="15" font-weight="700" text-anchor="end">%d (%.1f%%)</text>' % (
            bx + bw, row_y + 16, cnt, pct))
        out.append('<rect x="%d" y="%d" width="%d" height="12" rx="6" fill="#1b2831"/>' % (bx, row_y + 25, bw))
        seg = bw * cnt / resolved if resolved else 0.0
        if seg > 0:
            out.append('<rect x="%d" y="%d" width="%.1f" height="12" rx="6" fill="%s"><title>%s: %d (%.1f%%)</title></rect>' % (
                bx, row_y + 25, max(1.0, seg), colr, esc(OUTCOME_LABELS[k]), cnt, pct))
        row_y += 46
    out.append('<rect x="%d" y="%d" width="14" height="14" rx="2" fill="%s"/>' % (bx, row_y + 3, OUTCOME_COLORS["aborted"]))
    out.append('<text x="%d" y="%d" font-size="15">Aborted / interrupted</text>' % (bx + 22, row_y + 16))
    apct = 100.0 * aborted / total if total else 0.0
    out.append('<text x="%d" y="%d" font-size="15" font-weight="700" text-anchor="end">%d of %d (%.1f%%)</text>' % (
        bx + bw, row_y + 16, aborted, total, apct))
    out.append('<rect x="%d" y="%d" width="%d" height="12" rx="6" fill="#1b2831"/>' % (bx, row_y + 25, bw))
    if aborted:
        aseg = bw * aborted / total if total else 0.0
        out.append('<rect x="%d" y="%d" width="%.1f" height="12" rx="6" fill="%s"><title>Aborted: %d (%.1f%% of attempts)</title></rect>' % (
            bx, row_y + 25, max(1.0, aseg), OUTCOME_COLORS["aborted"], aborted, apct))
    out.append('<text x="%d" y="%d" class="muted" font-size="12">Resolved bars ÷ resolved attempts · aborted ÷ all attempts.</text>' % (
        bx, py + 248))
    panel_bottom = py + 264

    foot_y = panel_bottom + 26
    out.append('<text x="20" y="%d" class="muted" font-size="12">%s</text>' % (
        foot_y, esc("Full historical record: probe_tracker.html · history: probe_history.jsonl")))
    height = foot_y + 20
    out.insert(0, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" role="img">' % (width, height, width, height))
    out.append('</svg>')
    return "\n".join(out)


def render_html(report, generated_at=None) -> str:
    overall = report["overall"]
    current = report["current"]
    revisions = report["revisions"]
    generated_at = generated_at or _dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    def pct(x):
        return ("%.1f%%" % x) if x is not None else "—"

    cards = [
        ("Probe attempts", str(overall["total"]), "with probe metadata/result"),
        ("Tail/FD resolved", str(overall["resolved"]), "hit + tail + FD + other"),
        ("Hit rate", pct(overall["rates"]["hit"]), "%d hits / %d resolved" % (overall["counts"]["hit"], overall["resolved"])),
        ("Tail miss", pct(overall["rates"]["tail_miss"]), "%d attempts" % overall["counts"]["tail_miss"]),
        ("FD-table miss", pct(overall["rates"]["fd_miss"]), "%d attempts" % overall["counts"]["fd_miss"]),
        ("Other failure", pct(overall["rates"]["other"]), "%d attempts" % overall["counts"]["other"]),
        ("Legacy diagnostic", "%d OK / %d fail" % (overall["legacy_ok"], overall["legacy_fail"]), "P184–P672 micro-probes"),
        ("Aborted", str(overall["aborted"]), "probe stopped before result"),
    ]
    cards_html = "".join(
        '<div class="card"><div class="k">%s</div><div class="v">%s</div><div class="sub">%s</div></div>' % (
            _esc(k), _esc(v), _esc(sub)) for k, v, sub in cards)

    abort_kinds = report.get("abort_kinds") or {}
    abort_stages = report.get("abort_stages") or {}
    kind_labels = {
        "guide_closed": "User's Guide closed/backgrounded",
        "host_restart": "host restarted",
        "page_reload": "page reloaded before result (OOM / browser-or-system crash / console crash / manual reopen)",
        "interrupted": "interrupted; no close/reload logged",
        "no_probe_data": "no probe data",
    }
    abort_kind_html = "".join(
        '<span>%s: <b>%d</b></span>' % (_esc(kind_labels.get(k, k)), v)
        for k, v in sorted(abort_kinds.items(), key=lambda kv: (-kv[1], kv[0])))
    abort_stage_html = " · ".join(
        "%s: %d" % (_esc(k), v) for k, v in abort_stages.items()) or "none"
    abort_html = """
    <section class="panel">
      <div class="panel-head"><h2>Aborted probe attempts — %d</h2><span class="muted small">probe data seen, then stopped before a probe result</span></div>
      <p class="muted small">Includes diagnostic and tail/FD probes. Host logs rarely name the exact cause: OOM, “Something went wrong with the system software”, browser crash, console crash, Guide close/reload or host restart all remain counted here. The log usually proves only that the probe stopped and a page reload/restart/close followed.</p>
      <div class="stats-row">%s</div>
      <div class="meta">Last observed probe stage: %s</div>
    </section>""" % (overall["aborted"], abort_kind_html or '<span class="muted">none</span>', abort_stage_html)

    current_html = ""
    if current:
        c_counts = current["counts"]
        current_html = """
        <section class="panel current">
          <div class="panel-head"><h2>Current probe revision — %s</h2><span class="pill">%s</span></div>
          <p class="muted">%s</p>
          <div class="meta">%s</div>
          <div class="meta">%s%s%s</div>
          <div class="stats-row">
            <span><b>%d</b> attempts</span><span><b>%d</b> resolved</span>
            <span class="hit"><b>%s</b> hit rate (%d)</span>
            <span class="tail"><b>%s</b> tail miss (%d)</span>
            <span class="fd"><b>%s</b> fd miss (%d)</span>
            <span class="other"><b>%s</b> other (%d)</span>
            <span class="muted"><b>%d</b> aborted</span>
          </div>
        </section>""" % (
            _esc(current["id"]), _esc(current["family"]),
            _esc(current.get("note", "")),
            _esc(current.get("meta_summary") or "no payload metadata"),
            _esc(current.get("probe_file") or "no probe file"),
            (" · SHA-256 " + _esc(current["sha_short"] + "…")) if current.get("sha_short") else "",
            (" · " + _esc(current.get("smart_style"))) if current.get("smart_style") else "",
            current["total"], current["resolved"],
            pct(current["hit_rate"]), c_counts.get("hit", 0),
            pct(current["tail_miss_rate"]), c_counts.get("tail_miss", 0),
            pct(current["fd_miss_rate"]), c_counts.get("fd_miss", 0),
            pct(current["other_rate"]), c_counts.get("other", 0),
            current["aborted"])

    rows = []
    for rev in revisions:
        c = rev["counts"]
        is_current = current and rev["id"] == current["id"]
        is_early = rev.get("family") == "early"
        if is_early:
            att_cell = "%d / diagnostic" % rev["total"]
            hit_cell = '<td class="num muted">—</td>'
        else:
            att_cell = "%d / %d" % (rev["total"], rev["resolved"])
            hit_cell = '<td class="num hit">%s <small>(%d)</small></td>' % (
                pct(rev["hit_rate"]), c.get("hit", 0))
        rows.append("""
          <tr class="%s">
            <td><b>%s</b>%s</td>
            <td>%s</td>
            <td class="bar-cell">%s</td>
            %s
            <td class="num tail">%s <small>(%d)</small></td>
            <td class="num fd">%s <small>(%d)</small></td>
            <td class="num other">%s <small>(%d)</small></td>
            <td class="num legacy">%d / %d</td>
            <td class="num muted">%d</td>
            <td><div>%s</div><div class="note">%s</div><div class="meta">%s %s</div></td>
          </tr>""" % (
            "current-row" if is_current else "",
            _esc(rev["id"]), " ★" if is_current else "",
            att_cell, _render_stacked_bars(rev), hit_cell,
            pct(rev["tail_miss_rate"]), c.get("tail_miss", 0),
            pct(rev["fd_miss_rate"]), c.get("fd_miss", 0),
            pct(rev["other_rate"]), c.get("other", 0),
            rev.get("legacy_ok", 0), rev.get("legacy_fail", 0),
            rev["aborted"],
            _esc(rev.get("note", "")),
            _esc(rev.get("meta_summary") or "no payload metadata"),
            _esc(rev.get("probe_file") or ""),
            ("· " + _esc(rev["sha_short"] + "…")) if rev.get("sha_short") else ""))

    css = """
    :root{color-scheme:dark;--bg:#10161b;--panel:#151f26;--line:#2b3a44;--text:#d7e2e8;--muted:#8496a3;--accent:#7ee0ff;--hit:#47d16c;--tail:#f0b84b;--fd:#f2764a;--other:#b18cff;--legacy:#4da3ff}
    *{box-sizing:border-box} body{margin:0;padding:22px;background:var(--bg);color:var(--text);font-family:ui-monospace,'Lucida Console','Courier New',monospace;line-height:1.45}
    h1{margin:0 0 4px;color:var(--accent);font-size:24px;letter-spacing:.06em} h2{margin:0;font-size:16px} .muted{color:var(--muted)}
    .wrap{max-width:1500px;margin:0 auto} .top{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;margin-bottom:16px}
    .panel{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:16px;margin-bottom:16px}
    .panel.current{border-color:#2c6477;background:linear-gradient(135deg,#15252d,#151f26)}
    .panel-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:8px}
    .pill{font-size:11px;border:1px solid #3c7c93;color:#c9f2ff;border-radius:999px;padding:2px 9px}
    .meta{font-size:12px;color:var(--muted);margin:3px 0;word-break:break-word}
    .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin-bottom:16px}
    .card{background:var(--panel);border:1px solid var(--line);border-radius:9px;padding:12px 14px}
    .card .k{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
    .card .v{font-size:22px;font-weight:700;margin:3px 0;color:#fff}.card .sub{font-size:11px;color:var(--muted)}
    .stats-row{display:flex;flex-wrap:wrap;gap:14px;font-size:13px;margin-top:10px}.stats-row b{font-size:15px}
    .hit{color:var(--hit)}.tail{color:var(--tail)}.fd{color:var(--fd)}.other{color:var(--other)}.legacy{color:var(--legacy)}
    .chart{width:100%;height:auto;display:block;background:#121a20;border:1px solid var(--line);border-radius:8px}
    .scroll{overflow-x:auto;padding-bottom:4px}
    .table-scroll{overflow:auto;max-height:620px;border:1px solid var(--line);border-radius:8px}
    .table-scroll thead th{position:sticky;top:0;background:#151f26;z-index:1}
    table{width:100%;border-collapse:collapse;font-size:12px} th{text-align:left;color:var(--muted);font-weight:600;border-bottom:1px solid var(--line);padding:8px 6px;white-space:nowrap}
    td{border-bottom:1px solid #223039;padding:8px 6px;vertical-align:top}.num{white-space:nowrap}.bar-cell{min-width:150px}
    .stack{display:flex;height:14px;border-radius:3px;overflow:hidden;background:#1b2831;min-width:120px}.seg{display:block;height:100%}
    .current-row{background:#152830}.note{font-size:11px;color:#c7d3db;margin-top:3px}
    .legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--muted);margin:10px 0 2px}
    .dot{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}
    .foot{color:var(--muted);font-size:11px;margin-top:8px}.small{font-size:12px}
    """

    legend = "".join('<span><i class="dot" style="background:%s"></i>%s</span>' % (
        OUTCOME_COLORS[k], OUTCOME_LABELS[k])
        for k in ("hit", "tail_miss", "fd_miss", "other", "legacy_ok", "legacy_fail", "aborted"))

    return """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kraken Probe Accuracy Tracker</title><style>%s</style></head>
<body><div class="wrap">
  <div class="top"><div><h1>KRAKEN PROBE ACCURACY TRACKER</h1>
  <div class="muted">Probe attempts with probe metadata/result: tail/FD outcomes, legacy diagnostic probes and aborted/interrupted probes by revision</div></div>
  <div class="muted small">Generated %s</div></div>
  <div class="cards">%s</div>
  %s
  %s
  <section class="panel">
    <div class="panel-head"><h2>Attempt timeline</h2><span class="muted small">hover a bar for details · dashed lines mark probe changes</span></div>
    <div class="scroll">%s</div>
    <div class="legend">%s</div>
    <div class="foot">Attempts without any probe metadata/result (plain BOOT/exploit attempts) are excluded: %d. Tail/FD rates use resolved tail/FD probes (hit + tail miss + FD miss + other). P184–P672 diagnostic micro-probes use legacy numeric VERDICT/result and are shown separately. Aborted = probe data seen, then stopped before result (possible OOM, system-software error, browser/console crash, Guide close/reload or host restart; logs rarely name the cause).</div>
  </section>
  <section class="panel">
    <div class="panel-head"><h2>Cumulative hit rate</h2><span class="muted small">resolved tail/FD probes only · %d model attempts</span></div>
    %s
  </section>
  <section class="panel">
    <div class="panel-head"><h2>Probe revisions</h2><span class="muted small">new rows are appended automatically when the probe changes</span></div>
    <div class="scroll table-scroll"><table><thead><tr>
      <th>Revision</th><th>Attempts / resolved</th><th>Outcome mix</th><th>Hit</th><th>Tail miss</th><th>FD miss</th><th>Other</th><th>Legacy OK / fail</th><th>Aborted</th><th>Change / metadata</th>
    </tr></thead><tbody>%s</tbody></table></div>
  </section>
  <div class="muted small">Source: probe_history.jsonl · Update: host.py records live attempts at /beacon/*; or run <code>python3 probe_tracker.py --import-log host.log --report probe_tracker.html</code>.</div>
</div></body></html>""" % (
        css, _esc(generated_at), cards_html, current_html, abort_html,
        _render_timeline_svg(report), legend, overall.get("excluded_no_probe", 0),
        overall.get("model_total", overall["total"]), _render_cumulative_svg(report), "".join(rows))


def main(argv=None):
    ap = argparse.ArgumentParser(description="Kraken probe accuracy tracker")
    ap.add_argument("--log", action="append", default=None,
                    help="host.log to parse (repeat for multiple logs, oldest first)")
    ap.add_argument("--history", default=str(DEFAULT_HISTORY), help="JSONL attempt history")
    ap.add_argument("--root", default=str(ROOT), help="Kraken repository root")
    ap.add_argument("--probe-script", default="", help="active probe script override")
    ap.add_argument("--import-log", action="store_true", help="import host.log attempts into history")
    ap.add_argument("--replace", action="store_true", help="with --import-log: replace history instead of append")
    ap.add_argument("--report", default="", help="write standalone HTML report to this path")
    ap.add_argument("--svg", default="", help="write compact progression SVG infographic to this path")
    ap.add_argument("--current-svg", default="", help="write current-probe SVG summary to this path")
    ap.add_argument("--json", default="", help="write stats JSON to this path")
    ap.add_argument("--compact-json", action="store_true", help="omit per-attempt events from --json")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args(argv)

    history_path = Path(args.history)
    if args.import_log:
        logs = args.log or [str(DEFAULT_LOG)]
        attempts = import_log(logs, history_path, Path(args.root),
                              active_probe=args.probe_script, replace=args.replace)
    else:
        attempts = load_history(history_path)
    report = build_report(attempts)
    if args.report:
        Path(args.report).write_text(render_html(report), encoding="utf-8")
    if args.svg:
        Path(args.svg).write_text(render_progression_svg(report), encoding="utf-8")
    if args.current_svg:
        Path(args.current_svg).write_text(render_current_svg(report), encoding="utf-8")
    if args.json:
        json_obj = report_summary(report) if args.compact_json else report
        Path(args.json).write_text(json.dumps(json_obj, indent=2), encoding="utf-8")
    if not args.quiet:
        ov = report["overall"]
        print("probe_attempts=%d (no_probe_excluded=%d) tailfd_resolved=%d hit=%d (%.1f%%) tail_miss=%d (%.1f%%) fd_miss=%d (%.1f%%) other=%d aborted=%d legacy_ok=%d legacy_fail=%d" % (
            ov["total"], ov.get("excluded_no_probe", 0), ov["resolved"],
            ov["counts"]["hit"], ov["rates"]["hit"],
            ov["counts"]["tail_miss"], ov["rates"]["tail_miss"],
            ov["counts"]["fd_miss"], ov["rates"]["fd_miss"],
            ov["counts"]["other"], ov["aborted"],
            ov.get("legacy_ok", 0), ov.get("legacy_fail", 0)))
        for r in report["revisions"]:
            if r.get("family") == "early":
                print("  %s n=%d legacy_ok=%d legacy_fail=%d aborted=%d  %s" % (
                    r["id"], r["total"], r.get("legacy_ok", 0), r.get("legacy_fail", 0),
                    r["aborted"], r.get("note", "")))
            else:
                print("  %s n=%d resolved=%d hit=%.1f%% tail=%.1f%% fd=%.1f%% other=%.1f%% aborted=%d  %s" % (
                    r["id"], r["total"], r["resolved"], r["hit_rate"], r["tail_miss_rate"],
                    r["fd_miss_rate"], r["other_rate"], r["aborted"], r.get("note", "")))
    return 0


if __name__ == "__main__":
    sys.exit(main())
