"""Summaries, per-run reports and multi-result comparison documents."""
import json
import os
import statistics
import time

from lqg.extract import strip_reasoning, tool_markup


def med(xs):
    xs = [x for x in xs if x is not None]
    return statistics.median(xs) if xs else None


def avg(a):
    """The headline number for a score, time or token figure: the mean over runs. Works on summaries written by any version."""
    xs = [x for x in a["runs"] if x is not None]
    return statistics.fmean(xs) if xs else None


def fmt_dur(s):
    if s is None:
        return "—"
    s = int(round(s))
    h, rem = divmod(s, 3600)
    m, sec = divmod(rem, 60)
    return f"{h}h {m:02d}m {sec:02d}s" if h else f"{m}m {sec:02d}s"


def fmt_int(x):
    return "—" if x is None else f"{int(round(x)):,}"


def fmt_pct(x):
    return "—" if x is None else f"{x:.1f}"


TIERS = ("core", "hard", "ultra")


def tier_of(item_meta):
    return item_meta.get("tier") or "core"


COUNT_KEYS = ("errors", "truncated", "no_answer", "empty", "tool_calls")


def total(a):
    """Event counts are totalled over runs: an average would blur a single failure."""
    return sum(v or 0 for v in a["runs"])


PROVIDER_LABELS = {"claude-code": "Claude Code", "claude-api": "Claude API", "codex": "Codex", "openai": "OpenAI API"}


def provider_label(name):
    """How a result's provider is shown; None for a model server."""
    return PROVIDER_LABELS.get(name, name) if name else None


def limit_status(resp):
    """Why a response has no usable answer or an incomplete one; None when it finished normally.

    no_answer: hit the token limit before writing any answer (everything went to reasoning)
    cut_off:   hit the token limit partway through the answer
    empty:     stopped by itself without writing an answer
    """
    if resp.get("error"):
        return None
    has_answer = bool(strip_reasoning(resp.get("answer") or "").strip())
    if resp.get("finish_reason") == "refusal":
        return "refusal"
    if resp.get("finish_reason") == "length":
        return "cut_off" if has_answer else "no_answer"
    return None if has_answer else "empty"


LIMIT_TEXT = {"no_answer": "token limit reached while still reasoning, no answer written",
              "cut_off": "token limit reached partway through the answer",
              "empty": "model stopped without writing an answer",
              "refusal": "the model declined to answer"}


def tool_call(resp):
    """The tool the model tried to call instead of (or as well as) answering, or None. No tools are offered, so nothing ran."""
    if resp.get("error"):
        return None
    if resp.get("tool_calls"):
        return ", ".join(dict.fromkeys(resp["tool_calls"]))
    return tool_markup(resp.get("answer") or "") or ("unnamed tool" if resp.get("finish_reason") in ("tool_calls", "tool_use", "function_call") else None)


def md_cell(x):
    return " ".join(str(x).split()).replace("|", "\\|")


def short_cat(c):
    return c.split(". ", 1)[0]


# ------------------------------------------------------------------ summary
def summarize(meta, responses, scores):
    """Pure function: (meta, responses list, scores dict) -> summary dict."""
    items = scores["items"]
    cats = sorted({v["category"] for v in items.values()})
    tiers = [t for t in TIERS if any(tier_of(v) == t for v in items.values())]
    runs_out = []
    for run in scores["runs"]:
        r = run["run"]
        sc = {i: run["items"][i]["score"] for i in items if i in run["items"]}
        per_cat = {}
        for c in cats:
            vals = [sc[i] for i in items if items[i]["category"] == c and i in sc]
            per_cat[c] = 100 * sum(vals) / len(vals) if vals else None
        per_tier = {}
        for t in tiers:
            vals = [sc.get(i, 0.0) for i in items if tier_of(items[i]) == t]
            per_tier[t] = 100 * sum(vals) / len(vals)
        resp = [x for x in responses if x["run"] == r]
        tim = next((t for t in meta.get("run_timing", []) if t["run"] == r), {})
        req_time = sum(x.get("elapsed_s") or 0 for x in resp)
        comp = sum(x.get("completion_tokens") or 0 for x in resp)
        runs_out.append({
            "run": r,
            "overall": 100 * sum(sc.values()) / len(items),
            "balanced": sum(v for v in per_cat.values() if v is not None) / len(cats),
            "categories": per_cat,
            "tiers": per_tier,
            "items": sc,
            "prompt_tokens": sum(x.get("prompt_tokens") or 0 for x in resp),
            "completion_tokens": comp,
            "reasoning_tokens": sum(x.get("reasoning_tokens") or 0 for x in resp) if any(x.get("reasoning_tokens") for x in resp) else None,
            "request_time_s": req_time,
            "wall_clock_s": tim.get("wall_clock_s"),
            "tok_per_s": comp / req_time if req_time else None,
            "errors": sum(1 for x in resp if x.get("error")),
            "truncated": sum(1 for x in resp if x.get("finish_reason") == "length"),
            "no_answer": sum(1 for x in resp if limit_status(x) == "no_answer"),
            "empty": sum(1 for x in resp if limit_status(x) == "empty"),
            "tool_calls": sum(1 for x in resp if tool_call(x)),
            "median_latency_s": med([x.get("elapsed_s") for x in resp if not x.get("error")]),
        })

    def agg(key, sub=None):
        """Every figure is averaged over runs."""
        vals = [(x[key][sub] if sub else x[key]) for x in runs_out]
        clean = [v for v in vals if v is not None]
        return {"mean": avg({"runs": vals}), "runs": vals, "min": min(clean) if clean else None,
                "max": max(clean) if clean else None}

    item_agg = {}
    for i in items:
        vals = [x["items"].get(i) for x in runs_out]
        item_agg[i] = {"mean": avg({"runs": vals}), "runs": vals}
    stable = sum(1 for v in item_agg.values() if len(set(v["runs"])) == 1)
    # checks most often failed (for items not perfect in every run)
    missed = {}
    for i in items:
        counts = {}
        for run in scores["runs"]:
            d = run["items"].get(i, {})
            for c in d.get("checks", []):
                if not c["ok"]:
                    counts[c["check"]] = counts.get(c["check"], 0) + 1
            t = d.get("tests")
            if t:
                for f in t.get("failures", []):
                    k = f.split(":", 1)[0]
                    counts[k] = counts.get(k, 0) + 1
                if t.get("stage") not in (None, "ran"):
                    counts[f"[{t['stage']}]"] = counts.get(f"[{t['stage']}]", 0) + 1
        if counts:
            missed[i] = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    meta = dict(meta, collected_suite_hash=meta.get("suite_hash"), suite_hash=scores.get("suite_hash"),
                grader=scores.get("grader"))
    return {
        "meta": {k: meta.get(k) for k in ("collected_suite_hash", "label", "model", "effort", "n_runs", "started", "finished",
                                          "suite_hash", "grader", "settings", "provider", "model_info", "served_model",
                                          "system_fingerprint", "notes", "toolchain", "server_sampling")},
        "categories": cats,
        "n_items": len(items),
        "items_meta": items,
        "runs": runs_out,
        "overall": agg("overall"),
        "balanced": agg("balanced"),
        "per_category": {c: agg("categories", c) for c in cats},
        "tiers": tiers,
        "per_tier": {t: agg("tiers", t) for t in tiers},
        "items": item_agg,
        "stable_items": stable,
        "usage": {k: agg(k) for k in ("prompt_tokens", "completion_tokens", "reasoning_tokens", "request_time_s",
                                      "wall_clock_s", "tok_per_s", "errors", "truncated", "no_answer", "empty", "tool_calls", "median_latency_s")},
        "incomplete": [{"run": x["run"], "id": x["id"], "status": limit_status(x),
                        "completion_tokens": x.get("completion_tokens")}
                       for x in sorted(responses, key=lambda x: (x["id"], x["run"]))
                       if x["id"] in items and limit_status(x)],
        "tool_attempts": [{"run": x["run"], "id": x["id"], "tool": tool_call(x), "score": item_agg[x["id"]]["runs"][k]}
                          for x in sorted(responses, key=lambda x: (x["id"], x["run"])) if x["id"] in items and tool_call(x)
                          for k, r in enumerate(runs_out) if r["run"] == x["run"]],
        "missed": missed,
    }


def spread_cell(a, fmt=fmt_pct):
    runs = " · ".join(fmt(v) for v in a["runs"])
    return f"**{fmt(avg(a))}**", runs


def model_details_rows(m):
    info = m.get("model_info") or {}
    caps = info.get("capabilities") or {}
    s = m.get("settings") or {}
    rows = [
        ("Model", f"`{m.get('model')}`" + (f" (server reports `{m['served_model']}`)" if m.get("served_model") and m.get("served_model") != m.get("model") else "")),
        ("Reasoning effort", f"`{m.get('effort') or 'server default'}`"),
        ("Runs", str(m.get("n_runs"))),
        ("Sampling", sampling_line(m)),
        ("Request limits", f"max_tokens={s.get('max_tokens')}, concurrency={s.get('concurrency')}"),
    ]
    sittings = m.get("server_sampling") or []
    if len({json.dumps(e.get("params"), sort_keys=True) for e in sittings}) > 1:
        for e in sittings:
            rows.append((f"Server defaults at {e.get('when')} ({e.get('at')}, {e.get('answers_so_far')} answers saved)",
                         sampling_summary(e["params"]) if e.get("params") else "not reported"))
    if s.get("extra_body"):
        rows.append(("Extra request body", f"`{json.dumps(s['extra_body'])}`"))
    for k, label in (("owned_by", "Owned by / backend"), ("max_model_len", "Context length"),
                     ("quantization", "Quantization")):
        if info.get(k) is not None:
            rows.append((label, str(info[k])))
    if caps.get("reasoning_efforts"):
        rows.append(("Supported efforts", ", ".join(caps["reasoning_efforts"])))
    if info.get("vram_bytes_per_card"):
        rows.append(("VRAM per card", f"{info['vram_bytes_per_card'] / 2**30:.1f} GiB × {len(info.get('cards') or [1])} card(s)"))
    if m.get("system_fingerprint"):
        rows.append(("System fingerprint", f"`{m['system_fingerprint']}`"))
    if m.get("notes"):
        rows.append(("Notes", md_cell(m["notes"])))
    rows += [("Started / finished", f"{m.get('started')} → {m.get('finished')}"),
             ("Suite / grader", f"`{m.get('suite_hash')}` / `{m.get('grader')}`")]
    return rows


def render_report(S):
    m = S["meta"]
    n = len(S["runs"])
    out = [f"# LLM Quality Grader report — {m.get('model')} · effort `{m.get('effort') or 'default'}` · {n} run(s)", ""]
    if m.get("notes"):
        out += ["> **Notes:** " + " ".join(str(m["notes"]).split()), ""]
    out += ["## Model and run details", "", "| | |", "|---|---|"]
    out += [f"| {a} | {b} |" for a, b in model_details_rows(m)]
    out += ["", f"## Scores (0–100) — average and each run (run 1 · run 2 · …)", "",
            "| Category | Items | Average | Per run | Spread (max−min) |", "|---|---:|---:|---|---:|"]

    def row(name, nitems, a):
        mm, runs = spread_cell(a)
        sp = (a["max"] - a["min"]) if a["max"] is not None else None
        return f"| {name} | {nitems} | {mm} | {runs} | {fmt_pct(sp)} |"

    out.append(row("**Overall** (item mean)", S["n_items"], S["overall"]))
    for t in S.get("tiers", []):
        k = sum(1 for v in S["items_meta"].values() if tier_of(v) == t)
        out.append(row(f"{t.capitalize()} tier" + (" (all-or-nothing)" if t == "ultra" else ""), k, S["per_tier"][t]))
    for c in S["categories"]:
        k = sum(1 for v in S["items_meta"].values() if v["category"] == c)
        out.append(row(c, k, S["per_category"][c]))
    out.append(row("Category-balanced mean", S["n_items"], S["balanced"]))
    out += ["", f"Items with an identical score in every run: **{S['stable_items']}/{S['n_items']}**", ""]
    U = S["usage"]
    out += ["## Usage and timing", "", "| Metric | Average (counts: total) | Per run |", "|---|---:|---|"]
    for key, label, f in (("wall_clock_s", "Wall clock", fmt_dur), ("request_time_s", "Summed request time", fmt_dur),
                          ("completion_tokens", "Completion tokens", fmt_int), ("reasoning_tokens", "…of which reasoning", fmt_int),
                          ("prompt_tokens", "Prompt tokens", fmt_int), ("tok_per_s", "Output tokens/s (completion ÷ request time)", fmt_pct),
                          ("median_latency_s", "Typical request time (s)", fmt_pct),
                          ("errors", "Request errors", fmt_int), ("truncated", "Hit the token limit", fmt_int),
                          ("no_answer", "…of which gave no answer (all reasoning)", fmt_int),
                          ("empty", "Stopped without an answer", fmt_int),
                          ("tool_calls", "Tried to call a tool", fmt_int)):
        a = U[key]
        out.append(f"| {label} | **{f(total(a) if key in COUNT_KEYS else avg(a))}** | {' · '.join(f(v) for v in a['runs'])} |")
    if S["incomplete"]:
        out += ["", f"## Missing or cut-off answers (max_tokens = {(m.get('settings') or {}).get('max_tokens')})", "",
                "These lose points because of the token limit or an empty reply, not necessarily because of a wrong answer. "
                "For token-limit cases, try a higher `--max-tokens` or a lower reasoning level.", "",
                "| Item | Run | Output tokens | What happened |", "|---|---:|---:|---|"]
        out += [f"| {x['id']} | {x['run']} | {fmt_int(x['completion_tokens'])} | {LIMIT_TEXT[x['status']]} |"
                for x in S["incomplete"]]
    if S["tool_attempts"]:
        out += ["", "## Tool-call attempts", "",
                "No tools are offered, but in these answers the model tried to call one anyway. Nothing was run, and the text was graded "
                "like any other answer, so a low score here may mean \"tried to use a tool\" rather than \"got it wrong\".", "",
                "| Item | Run | Tool | Score |", "|---|---:|---|---:|"]
        out += [f"| {x['id']} | {x['run']} | {md_cell(x['tool'])} | {'—' if x['score'] is None else format(x['score'], '.2f')} |"
                for x in S["tool_attempts"]]
    out += ["", "## Items (score 0–1)", "", "| ID | Title | Average | Per run |", "|---|---|---:|---|"]
    for i, a in S["items"].items():
        out.append(f"| {i} | {S['items_meta'][i]['title']} | **{avg(a):.2f}** | "
                   f"{' · '.join('—' if v is None else f'{v:.2f}' for v in a['runs'])} |")
    if S["missed"]:
        out += ["", "## What was missed (check or test name × number of runs it failed in)", ""]
        for i, lst in S["missed"].items():
            shown = "; ".join(f"{k} ×{c}" for k, c in lst[:6]) + (f"; … +{len(lst) - 6} more" if len(lst) > 6 else "")
            out.append(f"- **{i}**: {shown}")
    return "\n".join(out) + "\n"


# ------------------------------------------------------------------ comparison
def render_comparison(sums):
    """sums: list of (label, summary). Returns markdown."""
    out = [f"# LLM Quality Grader comparison — {len(sums)} results", "",
           f"Generated {time.strftime('%Y-%m-%d %H:%M')}. Scores are 0–100; each cell is the **average** of the runs, then each run.", ""]
    hashes = {s["meta"].get("suite_hash") for _, s in sums}
    graders = {s["meta"].get("grader") for _, s in sums}
    if len(hashes) > 1 or len(graders) > 1:
        out += [f"> **Warning:** these results used different suite versions ({', '.join(sorted(map(str, hashes)))}) "
                f"or grader versions ({', '.join(sorted(map(str, graders)))}); scores are not strictly comparable.", ""]
    out += ["## Results compared", "", "| # | Model | Effort | Runs | Context | Backend | Started | Notes |",
            "|---:|---|---|---:|---:|---|---|---|"]
    for n, (lab, s) in enumerate(sums, 1):
        m = s["meta"]
        info = m.get("model_info") or {}
        out.append(f"| {n} | `{m.get('model')}` | `{m.get('effort') or 'default'}` | {len(s['runs'])} | "
                   f"{info.get('max_model_len', '—')} | {info.get('owned_by', '—')} | {m.get('started')} | {md_cell(m.get('notes') or '')} |")
    head = "| | " + " | ".join(f"#{n} {s['meta'].get('model')} ({s['meta'].get('effort') or 'default'})"
                                for n, (_, s) in enumerate(sums, 1)) + " |"
    sep = "|---|" + "---|" * len(sums)

    def cell(a, f=None, count=False):  # no format given: a score, so averaged
        v = total(a) if count else avg(a)
        f = f or fmt_pct
        return f"**{f(v)}** <sub>{' · '.join(f(v) for v in a['runs'])}</sub>"

    out += ["", "## Scores", "", head, sep]
    out.append("| **Overall** | " + " | ".join(cell(s["overall"]) for _, s in sums) + " |")
    for t in TIERS:
        if any(t in s.get("per_tier", {}) for _, s in sums):
            out.append(f"| {t.capitalize()} tier | " + " | ".join(cell(s["per_tier"][t]) if t in s.get("per_tier", {}) else "—" for _, s in sums) + " |")
    cats = sorted({c for _, s in sums for c in s["categories"]})
    for c in cats:
        out.append(f"| {c} | " + " | ".join(cell(s["per_category"][c]) if c in s["per_category"] else "—" for _, s in sums) + " |")
    out.append("| Category-balanced | " + " | ".join(cell(s["balanced"]) for _, s in sums) + " |")
    out.append("| Stable items | " + " | ".join(f"{s['stable_items']}/{s['n_items']}" for _, s in sums) + " |")
    out += ["", "## Usage and timing (average per run; error, token-limit and tool-call counts are totals)", "", head, sep]
    for key, label, f in (("wall_clock_s", "Wall clock", fmt_dur), ("completion_tokens", "Completion tokens", fmt_int),
                          ("reasoning_tokens", "Reasoning tokens", fmt_int), ("prompt_tokens", "Prompt tokens", fmt_int),
                          ("tok_per_s", "Output tok/s", fmt_pct), ("median_latency_s", "Typical request time (s)", fmt_pct),
                          ("errors", "Errors", fmt_int), ("truncated", "Hit the token limit", fmt_int),
                          ("no_answer", "…gave no answer (all reasoning)", fmt_int),
                          ("empty", "Stopped without an answer", fmt_int),
                          ("tool_calls", "Tried to call a tool", fmt_int)):
        out.append(f"| {label} | " + " | ".join(cell(s["usage"][key], f, key in COUNT_KEYS) if key in s["usage"] else "—" for _, s in sums) + " |")
    ids = sorted({i for _, s in sums for i in s["items"]})
    out += ["", "## Items (average score 0–1; ◆ = results disagree by ≥ 0.25)", "",
            "| ID | Title | " + " | ".join(f"#{n}" for n in range(1, len(sums) + 1)) + " |",
            "|---|---|" + "---:|" * len(sums)]
    for i in ids:
        vals = [avg(s["items"][i]) if i in s["items"] else None for _, s in sums]
        title = next((s["items_meta"][i]["title"] for _, s in sums if i in s["items_meta"]), "")
        cl = [v for v in vals if v is not None]
        flag = " ◆" if cl and max(cl) - min(cl) >= 0.25 else ""
        best = max(cl) if cl else None
        cells = ["—" if v is None else (f"**{v:.2f}**" if v == best and len(set(cl)) > 1 else f"{v:.2f}") for v in vals]
        out.append(f"| {i}{flag} | {title} | " + " | ".join(cells) + " |")
    out += ["", "## Model details", ""]
    for n, (lab, s) in enumerate(sums, 1):
        out += [f"### #{n} — `{lab}`", "", "| | |", "|---|---|"]
        out += [f"| {a} | {b} |" for a, b in model_details_rows(s["meta"])]
        out.append("")
    return "\n".join(out) + "\n"


# ------------------------------------------------------------------ server sampling
# Values that change nothing: left out of summaries so only settings that matter show.
NEUTRAL = {"min_p": 0, "typical_p": 1, "top_n_sigma": -1, "presence_penalty": 0, "frequency_penalty": 0,
           "repeat_penalty": 1, "dry_multiplier": 0, "xtc_probability": 0, "mirostat": 0, "seed": -1, "n_predict": -1}
SHORT = {"temperature": "temp", "presence_penalty": "presence", "frequency_penalty": "frequency",
         "repeat_penalty": "repeat", "dry_multiplier": "dry", "xtc_probability": "xtc", "n_predict": "server max tokens"}


def sampling_summary(params, sent=None):
    """'temp 1.0 · top_k 20 · top_p 0.95', marking values the grader sent itself (which override the server)."""
    sent = {k: v for k, v in (sent or {}).items() if v is not None}
    merged = dict(params or {}, **sent)
    parts = []
    for k, v in merged.items():
        if k == "repeat_last_n" or (k not in sent and NEUTRAL.get(k) == v):
            continue
        parts.append(f"{SHORT.get(k, k)} {v}" + (" (sent)" if k in sent else ""))
    return " · ".join(parts) or "all neutral"


def sent_sampling(m):
    s = m.get("settings") or {}
    sent = {"temperature": s.get("temperature"), "seed": s.get("seed")}
    sent.update({k: v for k, v in (s.get("extra_body") or {}).items() if k in SAMPLING_FIELDS})
    return sent


SAMPLING_FIELDS = ("temperature", "top_k", "top_p", "min_p", "typical_p", "top_n_sigma", "presence_penalty",
                   "frequency_penalty", "repeat_penalty", "dry_multiplier", "xtc_probability", "mirostat", "seed")


def server_params(m):
    """The distinct server defaults seen across the run's sittings, oldest first (None entries = not reported)."""
    out = []
    for e in m.get("server_sampling") or []:
        if e.get("params") not in out:
            out.append(e.get("params"))
    return out


def sampling_line(m, short=False):
    """What sampling the answers used, for reports and cards."""
    if m.get("provider"):
        return f"via {provider_label(m.get('provider'))}"
    seen = [p for p in server_params(m) if p]
    sent = sent_sampling(m)
    if not seen:
        if any(v is not None for v in sent.values()):
            return sampling_summary({}, sent)
        return "server sampling defaults" if short else "server sampling defaults (not recorded)"
    text = sampling_summary(seen[0], sent)
    if len(seen) > 1:
        text += " · server defaults changed during the run" if not short else " · changed mid-run"
    elif any(v is not None for v in sent.values()):
        text += "" if short else " (sent = set by the grader; the rest are the server's defaults)"
    else:
        text += " (server)" if short else " (server defaults)"
    return text


# ------------------------------------------------------------------ leaderboard
def shown(v):
    return "not sent" if v is None else v


def leaderboard_rows(sums):
    """One row per model configuration, best average first.

    Sessions are pooled only when everything that could change the score or the timing matches:
    model, effort, notes, request settings, concurrency, suite, grader and the items asked.
    """
    groups = {}
    for _, s in sums:
        m, st = s["meta"], s["meta"].get("settings") or {}
        key = json.dumps([m.get("model"), m.get("provider"), m.get("effort"), " ".join((m.get("notes") or "").split()),
                          [st.get(k) for k in ("max_tokens", "temperature", "seed", "extra_body", "concurrency")],
                          server_params(m) if m.get("server_sampling") else None,
                          m.get("suite_hash"), m.get("grader"), sorted(s["items"])], sort_keys=True)
        groups.setdefault(key, []).append(s)
    rows = []
    for ss in groups.values():
        runs = [r for s in ss for r in s["runs"]]
        m = ss[0]["meta"]
        scores = [r["overall"] for r in runs]
        rows.append({
            "model": (m.get("model") or "") + (f" ({provider_label(m.get('provider'))})" if m.get("provider") else ""), "effort": m.get("effort") or "default", "notes": m.get("notes") or "",
            "concurrency": (m.get("settings") or {}).get("concurrency"),
            "suite": m.get("suite_hash"), "grader": m.get("grader"), "n_items": ss[0]["n_items"],
            "sessions": len(ss), "n_runs": len(runs), "scores": scores, "score": avg({"runs": scores}),
            "tiers": {t: avg({"runs": [(r.get("tiers") or {}).get(t) for r in runs]}) for t in TIERS},
            "categories": {c: avg({"runs": [(r.get("categories") or {}).get(c) for r in runs]})
                           for c in sorted({c for r in runs for c in (r.get("categories") or {})})},
            "tokens": avg({"runs": [r["completion_tokens"] for r in runs]}),
            "time_s": avg({"runs": [r["wall_clock_s"] for r in runs]}),
            "errors": sum(r.get("errors") or 0 for r in runs), "truncated": sum(r.get("truncated") or 0 for r in runs),
            # None: graded before tool calls were counted
            "tool_calls": sum(r["tool_calls"] for r in runs) if all("tool_calls" in r for r in runs) else None})
    rows.sort(key=lambda r: (-r["score"], r["tokens"] or 0, r["model"] or "", r["effort"], r["notes"]))
    for r in rows:  # equal displayed scores share a rank
        r["rank"] = 1 + sum(1 for o in rows if round(o["score"], 1) > round(r["score"], 1))
    return rows


def leaderboard_categories(rows):
    return sorted({c for r in rows for c, v in r["categories"].items() if v is not None})


def leaderboard_warnings(rows):
    out = []
    if len({(r["suite"], r["grader"], r["n_items"]) for r in rows}) > 1:
        out.append("Results used different question sets or grader versions, so scores are not strictly comparable.")
    if len({r["concurrency"] for r in rows}) > 1:
        out.append("Results used different concurrency, so times are not directly comparable.")
    return out


def render_leaderboard(rows):
    out = ["# LLM Quality Grader leaderboard", "",
           f"Generated {time.strftime('%Y-%m-%d %H:%M')}. One row per model configuration. Scores, "
           "output tokens (reasoning included) and time are averages over all runs.", ""]
    out += [f"> **Warning:** {w}\n" for w in leaderboard_warnings(rows)]
    out += ["| Rank | Model | Effort | Score | Each run | Core | Hard | Ultra | Output tokens | Time | Runs | Items | Concurrency | Errors | Hit token limit | Tool calls | Notes |",
            "|---:|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|"]
    for r in rows:
        n = f"{r['n_runs']}" + (f" ({r['sessions']} sessions)" if r["sessions"] > 1 else "")
        out.append(f"| {r['rank']} | {md_cell(r['model'])} | {r['effort']} | **{fmt_pct(r['score'])}** | "
                   f"{' · '.join(map(fmt_pct, r['scores']))} | {fmt_pct(r['tiers']['core'])} | {fmt_pct(r['tiers']['hard'])} | {fmt_pct(r['tiers']['ultra'])} | "
                   f"{fmt_int(r['tokens'])} | {fmt_dur(r['time_s'])} | {n} | {r['n_items']} | {r['concurrency']} | "
                   f"{r['errors']} | {r['truncated']} | {fmt_int(r['tool_calls'])} | {md_cell(r['notes'])} |")
    cats = leaderboard_categories(rows)
    if cats:
        out += ["", "## Score by category", "", "Average over all runs, 0–100. **Bold** = best in the category.", "",
                "| Rank | Model | Effort | " + " | ".join(cats) + " |", "|---:|---|---|" + "---:|" * len(cats)]
        best = {c: max(round(r["categories"][c], 1) for r in rows if r["categories"].get(c) is not None) for c in cats}
        for r in rows:
            vals = [r["categories"].get(c) for c in cats]
            out.append(f"| {r['rank']} | {md_cell(r['model'])} | {r['effort']} | " + " | ".join(
                f"**{fmt_pct(v)}**" if v is not None and round(v, 1) == best[c] else fmt_pct(v) for c, v in zip(cats, vals)) + " |")
    return "\n".join(out) + "\n"


def terminal_summary(S):
    lines = [f"Overall {avg(S['overall']):.1f}  (average)  [{' · '.join(f'{v:.1f}' for v in S['overall']['runs'])}]"]
    for t in S.get("tiers", []):
        a = S["per_tier"][t]
        lines.append(f"  {(t.capitalize() + ' tier'):<44} {avg(a):6.1f}  [{' · '.join(f'{v:.1f}' for v in a['runs'])}]")
    for c in S["categories"]:
        a = S["per_category"][c]
        lines.append(f"  {c[:44]:<44} {avg(a):6.1f}  [{' · '.join(f'{v:.1f}' for v in a['runs'])}]")
    U = S["usage"]
    lines.append(f"Wall clock {fmt_dur(avg(U['wall_clock_s']))} per run (average) · completion tokens "
                 f"{fmt_int(avg(U['completion_tokens']))} per run · {fmt_pct(avg(U['tok_per_s']))} tok/s · "
                 f"errors {total(U['errors'])} · hit token limit {total(U['truncated'])} · "
                 f"tool-call attempts {total(U['tool_calls'])} (all runs)")
    if S["incomplete"]:
        lines.append("Missing or cut-off answers:")
        lines += [f"  {x['id']} run {x['run']}: {LIMIT_TEXT[x['status']]} ({fmt_int(x['completion_tokens'])} tokens)"
                  for x in S["incomplete"][:12]]
        if len(S["incomplete"]) > 12:
            lines.append(f"  … and {len(S['incomplete']) - 12} more (see report.md)")
    if S["tool_attempts"]:
        lines.append("Tried to call a tool (none are offered; graded as written):")
        lines += [f"  {x['id']} run {x['run']}: {x['tool']}" for x in S["tool_attempts"][:12]]
        if len(S["tool_attempts"]) > 12:
            lines.append(f"  … and {len(S['tool_attempts']) - 12} more (see report.md)")
    return "\n".join(lines)


def write_outputs(result_dir, meta, responses, scores):
    S = summarize(meta, responses, scores)
    with open(os.path.join(result_dir, "summary.json"), "w") as f:
        json.dump(S, f, indent=1)
    with open(os.path.join(result_dir, "report.md"), "w") as f:
        f.write(render_report(S))
    return S

