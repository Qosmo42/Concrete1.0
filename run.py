#!/usr/bin/env python3
"""LLM Quality Grader — deterministic local-LLM eval. No human or LLM judge.

  python3 run.py                     # interactive: asks for URL, port, reasoning level, runs
  python3 run.py run --url llm-box.example.net --port 8000 --effort high --runs 3
  python3 run.py grade results/<dir> # re-grade saved answers (deterministic)
  python3 run.py compare             # pick saved results -> comparison document
  python3 run.py leaderboard         # rank saved results: score, tokens, time
  python3 run.py selftest            # golden answers must score 100 %, wrong ones less
  python3 run.py prompts             # write PROMPTS.md (the full prompt set + grading)

Standard library only. Model-written code runs in a bubblewrap sandbox (no network,
read-only host filesystem).
"""
import argparse
import concurrent.futures as cf
import hashlib
import json
import os
import re
import sys
import threading
import time
import urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from lqg import GRADER_VERSION, claude_api, claude_code, client, codex, notify, privacy, report, sandbox, visual  # noqa: E402
from lqg.grade import grade_item, prompt_text  # noqa: E402
from suite import TIERS, load, suite_hash  # noqa: E402
from suite import history  # noqa: E402

RESULTS = os.path.join(HERE, "results")
COMMON_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh"]
# Services reached through a command or SDK rather than an OpenAI-compatible server
SERVICES = {m.NAME: m for m in (claude_code, claude_api, codex)}
OPENAI = "openai"  # OpenAI's own API: an OpenAI-compatible server with a few differences
NOT_READY = (claude_api.NotReady, codex.NotReady)


def target_of(url):
    """Which service a --url names: claude-code, claude-api, codex, openai, or None for a model server."""
    for name, m in SERVICES.items():
        if m.is_target(url):
            return name
    return OPENAI if client.is_openai(url) else None


def resolve_key(a, provider):
    """The Claude API reads ANTHROPIC_API_KEY (or an `ant auth login` profile) itself; everything else
    takes --api-key, LQG_API_KEY or OPENAI_API_KEY."""
    if a.api_key is None and provider != claude_api.NAME:
        a.api_key = os.environ.get("LQG_API_KEY") or os.environ.get("OPENAI_API_KEY")
    privacy.add_secret(a.api_key)


def openai_models(models):
    """OpenAI lists every model it has; keep the ones that answer chat questions."""
    skip = ("audio", "realtime", "tts", "transcribe", "image", "embedding", "search", "moderation", "dall-e", "whisper", "davinci", "babbage")
    keep = [m for m in models if str(m.get("id", "")).startswith(("gpt-", "o1", "o3", "o4", "chatgpt"))
            and not any(s in m["id"] for s in skip)]
    return sorted(keep, key=lambda m: m["id"]) or models


def connect(url, port, a):
    """Probe the server; if it demands a key, ask for one (hidden input). The key is never written to disk."""
    privacy.add_secret(a.api_key)
    for _ in range(3):
        try:
            return client.probe(client.normalize_base_url(url, port), a.api_key)
        except client.AuthRequired as e:
            if not sys.stdin.isatty():
                sys.exit(f"{e}. Pass --api-key or set OPENAI_API_KEY.")
            print(e)
            import getpass
            a.api_key = getpass.getpass("API key (hidden; not saved anywhere): ").strip() or None
            privacy.add_secret(a.api_key)
        except ConnectionError as e:
            sys.exit(str(e))
    sys.exit("giving up after 3 rejected keys")


def parse_tiers(text):
    parts = [t for t in re.split(r"[,\s+]+", text.strip().lower()) if t]
    return list(TIERS) if "all" in parts else [t for t in TIERS if t in parts]


def tier_error(text):
    parts = [t for t in re.split(r"[,\s+]+", text.strip().lower()) if t]
    if parts and all(t in TIERS or t == "all" for t in parts):
        return None
    return f"choose {', '.join(TIERS)}, all, or a mix like core,hard"


def default_max_tokens(items):
    return 65536 if any(i["tier"] == "ultra" for i in items) else 32768


def ask(q, default=None, validate=None):
    if not sys.stdin.isatty():
        if default is not None:
            return default
        sys.exit(f"missing required input: {q} (pass it as a flag when not running interactively)")
    while True:
        a = input(f"{q}{f' [{default}]' if default not in (None, '') else ''}: ").strip()
        if not a and default is not None:
            a = default
        if validate is None:
            return a
        err = validate(a)
        if err is None:
            return a
        print(f"  {err}")


def toolchain_versions(st):
    """Versions only - never local paths (results are meant to be shared)."""
    import platform
    import subprocess
    gxx = None
    if st.get("g++"):
        try:
            gxx = subprocess.run(["g++", "--version"], capture_output=True, text=True, timeout=10).stdout.splitlines()[0]
        except (OSError, subprocess.TimeoutExpired, IndexError):
            gxx = "unknown"
    return {"python": platform.python_version(), "node": st.get("node_version"), "g++": gxx,
            "sandbox": "bubblewrap" if st.get("bwrap") and not sandbox.UNSAFE_NO_SANDBOX else "NONE"}


def write_json(path, obj, terms):
    with open(path, "w") as f:
        json.dump(privacy.scrub(obj, terms), f, indent=1, sort_keys=path.endswith("scores.json"))


def slug(s):
    return re.sub(r"[^A-Za-z0-9._-]+", "-", s).strip("-")[:60]


# ------------------------------------------------------------------ run
def pick_from(ids, what="Model", labels=None):
    for n, i in enumerate(ids, 1):
        print(f"  {n}. {labels[n - 1] if labels else i}")
    pick = ask(f"{what} number", "1", lambda x: None if x.isdigit() and 1 <= int(x) <= len(ids) else "pick a listed number")
    return ids[int(pick) - 1]


def pick_service_model(a, provider):
    """Choose the model for a service (Claude Code, Claude API, Codex)."""
    if a.extra_body:
        sys.exit(f"--extra-body does not work with {provider}")
    if a.model:
        return a.model
    if provider == claude_code.NAME:
        return pick_from(claude_code.MODELS)
    if provider == claude_api.NAME:
        try:
            return pick_from(claude_api.list_models(a.api_key))
        except (claude_api.NotReady, claude_code.PlanLimit, OSError) as e:
            sys.exit(f"The Claude API is not ready: {e}")
    try:
        listed = codex.list_models()
    except codex.NotReady as e:
        print(f"note: {e}; type the model name instead")
        return ask("Model name (blank = Codex's default)", "") or codex.DEFAULT_MODEL
    ids = [m["id"] for m in listed] + [codex.DEFAULT_MODEL]
    labels = [f"{m['name']} ({m['id']})" if m["name"] != m["id"] else m["id"] for m in listed] + ["Codex's default (Codex picks)"]
    model = pick_from(ids, labels=labels)
    a.service_efforts = next((m["efforts"] for m in listed if m["id"] == model), None)
    return model


def check_ready(a, provider, model, effort, base=None, token_field="max_tokens"):
    """One tiny request with the chosen settings: proves the login or key works, that the model accepts
    the reasoning level, and gives the exact model name."""
    label = report.provider_label(provider) or "the server"
    print(f"checking {label} with {model} …", flush=True)
    try:
        if provider == OPENAI:
            res = client.chat(base, model, "Reply with OK.", effort=effort, max_tokens=512, temperature=None,
                              api_key=a.api_key, timeout=120, token_field=token_field)
        elif provider == claude_api.NAME:
            res = claude_api.chat(model, "Reply with OK.", effort=effort, max_tokens=512, api_key=a.api_key, timeout=120)
        elif provider == claude_code.NAME:
            res = claude_code.chat(model, "Reply with OK.", effort=effort or "low", timeout=120)
        else:
            res = codex.chat(model, "Reply with OK.", effort=effort, timeout=300)
    except urllib.error.HTTPError as e:
        sys.exit(f"{label} rejected the settings: HTTP {e.code} {e.read().decode(errors='replace')[:300]}")
    except (OSError, claude_code.PlanLimit, *NOT_READY) as e:
        hint = {claude_code.NAME: "\nTo sign in, start `claude` and enter /login.", codex.NAME: "\nTo sign in, run `codex login`."}
        sys.exit(f"{label} is not ready: {e}{hint.get(provider, '')}")
    return res.get("served_model") or model


def record_sampling(meta, base, provider, a, when, answers_so_far):
    """Save the server's default sampling settings at the start of each sitting (start, resume, refresh).

    A server that offers no /props page, and every hosted service, is recorded as unknown (params None).
    """
    seen = client.server_sampling(base, a.api_key) if base and provider is None else None
    entry = {"when": when, "at": time.strftime("%Y-%m-%d %H:%M:%S"), "answers_so_far": answers_so_far,
             "engine": (seen or {}).get("engine"), "params": (seen or {}).get("params")}
    meta.setdefault("server_sampling", []).append(entry)
    print("server sampling defaults: " + (report.sampling_summary(entry["params"]) if entry["params"] else "not reported by the server"))


def cmd_run(a):
    if notify.target_error(a.ntfy):
        sys.exit(f"--ntfy: {notify.target_error(a.ntfy)}")
    a.ntfy_target = None  # set once the questions are answered
    try:
        title, message, ok = run_suite(a)
    except Exception as e:
        send_notification(a, "LLM Quality Grader: run stopped", f"Stopped by an error ({type(e).__name__}). See the terminal.", False)
        raise
    send_notification(a, title, message, ok)


def send_notification(a, title, message, ok):
    if not a.ntfy_target:
        return
    err = notify.send(a.ntfy_target, title, message, ok, os.environ.get("LQG_NTFY_TOKEN"))
    print(f"warning: could not send the ntfy notification: {err}" if err else "ntfy notification sent")


def ask_ntfy(a):
    """--ntfy wins; otherwise ask, offering LQG_NTFY as the default."""
    text = a.ntfy if a.ntfy is not None else ask(
        "ntfy.sh topic to notify when the run is done (or the full topic URL on your own server; 'none' = off)",
        os.environ.get("LQG_NTFY") or "none", notify.target_error)
    try:
        a.ntfy_target = notify.parse_target(text)
    except ValueError as e:
        sys.exit(f"ntfy topic: {e}")


def run_suite(a):
    if a.unsafe_no_sandbox:
        sandbox.UNSAFE_NO_SANDBOX = True
    try:
        tools = sandbox.require_toolchains()
    except sandbox.ToolchainError as e:
        sys.exit(f"cannot grade code items: {e}")
    if a.tier and tier_error(a.tier):
        sys.exit(f"--tier: {tier_error(a.tier)}")
    items = load()
    if a.only:
        keep = {x.strip().upper() for x in a.only.split(",")}
        items = [i for i in items if i["id"] in keep]

    if a.resume:
        rdir = a.resume
        with open(os.path.join(rdir, "meta.json")) as f:
            meta = json.load(f)
        model, effort, n_runs = meta["model"], meta["effort"], meta["n_runs"]
        provider = meta.get("provider")
        resolve_key(a, provider)
        base = privacy.load_endpoints().get(meta["label"])
        if provider in SERVICES:
            base = None
        elif provider == OPENAI:
            base, _ = connect(client.OPENAI_URL, None, a)
        elif not base:
            url = a.url or ask("Model server URL or host for this result (not stored in results/)")
            port = a.port if a.port is not None else ask("Port (blank = from URL / scheme default)", "")
            base, _ = connect(url, port, a)
        else:
            base, _ = connect(base, None, a)
        s = meta["settings"]
        a.max_tokens, a.temperature, a.seed, a.timeout, a.concurrency = (s["max_tokens"], s["temperature"], s["seed"],
                                                                         s["timeout"], s["concurrency"])
        extra = s.get("extra_body")
        token_field = s.get("token_field") or "max_tokens"
        if meta.get("only"):
            items = [i for i in items if i["id"] in set(meta["only"])]
        else:  # results from before the ultra tier existed asked core + hard
            items = [i for i in items if i["tier"] in (meta.get("tiers") or ("core", "hard"))]
        ask_ntfy(a)
        print(f"resuming {rdir}: {model} effort={effort or 'default'} runs={n_runs}")
    else:
        url = a.url or ask("Model server URL or host (e.g. llm-box.example.net or http://127.0.0.1); or a service: "
                           "claude-code (your Claude login), claude-api (Anthropic API key), "
                           "codex (your ChatGPT login), openai (OpenAI API key)")
        provider = target_of(url)
        resolve_key(a, provider)
        token_field = "max_tokens"
        if provider in SERVICES:
            mod = SERVICES[provider]
            a.model = pick_service_model(a, provider)
            a.temperature = a.seed = None  # these services don't let the grader set them
            base, models = None, [{"id": a.model, "owned_by": mod.LABEL if hasattr(mod, "LABEL") else "Claude Code",
                                   "capabilities": {"reasoning_efforts": getattr(a, "service_efforts", None) or mod.EFFORTS}}]
        elif provider == OPENAI:
            a.temperature = a.seed = None  # OpenAI's reasoning models refuse any temperature but the default
            token_field = "max_completion_tokens"
            base, models = connect(client.OPENAI_URL, None, a)
            models = openai_models(models)
        else:
            port = a.port if a.port is not None else ask("Port (blank = from URL / scheme default)", "")
            base, models = connect(url, port, a)
        ids = [m.get("id") for m in models]
        if a.model:
            model = a.model
        elif len(ids) == 1:
            model = ids[0]
        else:
            for n, i in enumerate(ids, 1):
                print(f"  {n}. {i}")
            pick = ask("Model number", "1", lambda x: None if x.isdigit() and 1 <= int(x) <= len(ids) else "pick a listed number")
            model = ids[int(pick) - 1]
        info = next((m for m in models if m.get("id") == model), {})
        efforts = ((info.get("capabilities") or {}).get("reasoning_efforts")) or COMMON_EFFORTS
        choices = ["default"] + list(efforts)
        effort = a.effort or ask(f"Reasoning level ({' / '.join(choices)}; 'default' sends nothing)", "default",
                                 lambda x: None if x in choices else f"choose one of {choices}")
        if provider in SERVICES and effort not in choices:
            sys.exit(f"--effort: choose one of {choices}")
        effort = None if effort == "default" else effort
        if provider:
            model = check_ready(a, provider, model, effort, base, token_field)
            info = dict(info, id=model)
        if not a.only:
            counts = {t: sum(1 for i in items if i["tier"] == t) for t in TIERS}
            tiers = parse_tiers(a.tier or ask(
                "Question set: " + " / ".join(f"{t} ({counts[t]})" for t in TIERS) + f" / all ({len(items)}), or a mix like core,hard",
                "all", tier_error))
            items = [i for i in items if i["tier"] in tiers]
        else:
            tiers = None
        n_runs = a.runs or int(ask("Number of runs", "3", lambda x: None if x.isdigit() and int(x) >= 1 else "integer >= 1"))
        if a.concurrency is None:
            a.concurrency = int(ask("Concurrent requests (1 = cleanest timing; higher finishes sooner if the server supports it)", "1",
                                    lambda x: None if x.isdigit() and int(x) >= 1 else "integer >= 1"))
        if a.concurrency < 1:
            sys.exit("--concurrency must be at least 1")
        if a.max_tokens is None:
            a.max_tokens = int(ask("Max output tokens per answer, reasoning included",
                                   str(default_max_tokens(items)),
                                   lambda x: None if x.isdigit() and int(x) >= 1 else "integer >= 1"))
        notes = a.notes
        if notes is None:
            notes = ask("Notes shown in the report and image (quantization, GPU, backend, anything; blank = none)", "") or None
        ask_ntfy(a)
        extra = json.loads(a.extra_body) if a.extra_body else None
        stamp = time.strftime("%Y%m%d-%H%M%S")
        rdir = os.path.join(a.out or RESULTS, f"{stamp}_{slug(model)}_{effort or 'default'}")
        os.makedirs(rdir, exist_ok=True)
        if base:
            privacy.save_endpoint(os.path.basename(rdir), base)
        meta = {"label": os.path.basename(rdir), "model": model, "model_info": info, "provider": provider,
                "effort": effort, "n_runs": n_runs, "notes": notes,
                "settings": {"max_tokens": a.max_tokens, "temperature": a.temperature, "seed": a.seed,
                             "timeout": a.timeout, "concurrency": a.concurrency, "extra_body": extra,
                             **({"token_field": token_field} if token_field != "max_tokens" else {})},
                "only": [i["id"] for i in items] if a.only else None,
                "tiers": tiers, "suite_hash": suite_hash(items), "prompt_hashes": prompt_hashes(items), "grader": GRADER_VERSION, "toolchain": toolchain_versions(tools),
                "started": time.strftime("%Y-%m-%d %H:%M:%S"), "run_timing": []}
        record_sampling(meta, base, provider, a, "start", 0)
        write_json(os.path.join(rdir, "meta.json"), meta, privacy.sensitive_terms([base]))
        print(f"\n{len(items)} prompts × {n_runs} run(s) · {model} · effort={effort or 'default'} · {base or 'Claude Code login'}\n→ {rdir}\n")

    terms = privacy.sensitive_terms([base])
    resp_path = os.path.join(rdir, "responses.jsonl")
    done = {}
    if os.path.exists(resp_path):
        with open(resp_path) as f:
            for line in f:
                if line.strip():
                    r = json.loads(line)
                    if not r.get("error"):
                        done[(r["run"], r["id"])] = r
    if a.resume:
        record_sampling(meta, base, provider, a, "refresh" if getattr(a, "refresh", False) else "resume", len(done))
        write_json(os.path.join(rdir, "meta.json"), meta, terms)
    lock = threading.Lock()
    limit = []  # set when a plan or credit limit is hit, or the service stops accepting requests: stop asking, keep what we have

    def one(run, it):
        last = None
        if limit:
            return {"run": run, "id": it["id"], "answer": "", "error": "not asked: the run was stopped"}
        for attempt in range(3):
            try:
                if provider == claude_api.NAME:
                    res = claude_api.chat(model, prompt_text(it), effort=effort, max_tokens=a.max_tokens, api_key=a.api_key, timeout=a.timeout)
                elif provider in SERVICES:
                    res = SERVICES[provider].chat(model, prompt_text(it), effort=effort, max_tokens=a.max_tokens, timeout=a.timeout)
                else:
                    res = client.chat(base, model, prompt_text(it), effort=effort, max_tokens=a.max_tokens,
                                      temperature=a.temperature, seed=a.seed, extra_body=extra, api_key=a.api_key,
                                      timeout=a.timeout, token_field=token_field)
                return {"run": run, "id": it["id"], **res, "error": None}
            except claude_code.PlanLimit as e:
                limit.append(f"usage or credit limit reached: {e}")
                last = f"usage limit reached: {e}"
                break
            except NOT_READY as e:  # e.g. the key was revoked: asking again won't help
                limit.append(str(e))
                last = str(e)
                break
            except (urllib.error.URLError, OSError, ValueError, KeyError) as e:
                last = f"{type(e).__name__}: {e}"
                time.sleep(3 * (attempt + 1))
        return {"run": run, "id": it["id"], "answer": "", "error": last}

    for run in range(1, n_runs + 1):
        if limit:
            break
        todo = [it for it in items if (run, it["id"]) not in done]
        if not todo:
            continue
        t0 = time.monotonic()
        print(f"── run {run}/{n_runs}: {len(todo)} prompt(s)")
        # A run's time is saved after every answer, so a run that is stopped and resumed keeps the time
        # it had already spent. Each sitting counts up to its last successful answer: time spent waiting
        # on a server that has gone down, or after the last answer before a stop, is left out.
        timing = None
        if not getattr(a, "refresh", False):  # re-asked questions replace answers already timed
            timing = next((t for t in meta["run_timing"] if t["run"] == run), None)
            if timing is None:
                timing = {"run": run, "wall_clock_s": 0.0, "segments": 0}
                meta["run_timing"].append(timing)
            before, counted = timing["wall_clock_s"], False
        with cf.ThreadPoolExecutor(a.concurrency) as ex:
            futs = [ex.submit(one, run, it) for it in todo]
            for k, fu in enumerate(cf.as_completed(futs), 1):
                r = fu.result()
                with lock:
                    with open(resp_path, "a") as f:
                        f.write(json.dumps(privacy.scrub(r, terms), ensure_ascii=False) + "\n")
                    if not r.get("error"):
                        done[(run, r["id"])] = r
                        if timing is not None:
                            timing["wall_clock_s"] = before + (time.monotonic() - t0)
                            if not counted:
                                timing["segments"] += 1
                                counted = True
                    if r.get("served_model") and not meta.get("served_model"):
                        meta["served_model"], meta["system_fingerprint"] = r.get("served_model"), r.get("system_fingerprint")
                    write_json(os.path.join(rdir, "meta.json"), meta, terms)
                st = f"ERROR {r['error']}" if r.get("error") else \
                    f"{r.get('finish_reason')} {r.get('completion_tokens')} tok {r.get('elapsed_s'):.1f}s"
                why = report.limit_status(r)
                tool = report.tool_call(r)
                print(f"   [{k:2}/{len(todo)}] {r['id']} {st}" + (f"  !! {report.LIMIT_TEXT[why]}" if why else "")
                      + (f"  !! tried to call a tool ({tool})" if tool else ""), flush=True)
        if timing is not None and not timing["segments"]:
            meta["run_timing"].remove(timing)  # no answer at all in this run yet: nothing to time
        write_json(os.path.join(rdir, "meta.json"), meta, terms)

    missing = [(r, i["id"]) for r in range(1, n_runs + 1) for i in items if (r, i["id"]) not in done]
    meta["finished"] = time.strftime("%Y-%m-%d %H:%M:%S")
    write_json(os.path.join(rdir, "meta.json"), meta, terms)
    if limit:  # a score with most answers missing would mislead, so do not grade yet
        text = f"{len(done)} of {n_runs * len(items)} answers saved. Stopped early: {limit[0]}"
        print(f"\n{text}\nNot graded yet. Once that is sorted out, continue with: python3 run.py run --resume {rdir}")
        return f"Paused: {model} ({effort or 'default'})", privacy.scrub_text(text, terms), False
    if missing:
        print(f"\n{len(missing)} request(s) failed after retries; they score 0. Resume with: python3 run.py run --resume {rdir}")
    lines = [f"{len(items)} questions × {n_runs} run(s)"]
    if not a.no_grade:
        S = grade_dir(rdir, a.jobs)
        lines.insert(0, f"Overall {report.avg(S['overall']):.1f}" + "".join(
            f" · {t} {report.avg(S['per_tier'][t]):.1f}" for t in S.get("tiers", [])))
        lines[-1] += f" · {report.fmt_dur(report.avg(S['usage']['wall_clock_s']))} per run"
    if missing:
        lines.append(f"{len(missing)} request(s) failed; use --resume to retry them")
    title = f"{'Finished with errors' if missing else 'Finished'}: {model} ({effort or 'default'})"
    return privacy.scrub_text(title, terms), privacy.scrub_text("\n".join(lines), terms), not missing


# ------------------------------------------------------------------ grade
def load_responses(rdir):
    best = {}
    with open(os.path.join(rdir, "responses.jsonl")) as f:
        for line in f:
            if line.strip():
                r = json.loads(line)
                k = (r["run"], r["id"])
                if k not in best or not r.get("error"):
                    best[k] = r  # a successful answer beats an error; later successes win
    return sorted(best.values(), key=lambda r: (r["run"], r["id"]))


def grade_dir(rdir, jobs=None):
    sandbox.require_toolchains()
    with open(os.path.join(rdir, "meta.json")) as f:
        meta = json.load(f)
    items = {i["id"]: i for i in load()}
    if meta.get("only"):
        items = {k: v for k, v in items.items() if k in set(meta["only"])}
    else:
        items = {k: v for k, v in items.items() if v["tier"] in (meta.get("tiers") or ("core", "hard"))}
    responses = load_responses(rdir)
    asked = {r["id"] for r in responses}
    if not meta.get("only") and asked and not asked >= set(items):
        print(f"note: grading the {len(asked & set(items))} items that were asked (of {len(items)})")
        items = {k: v for k, v in items.items() if k in asked}
    graded_hash = suite_hash([items[k] for k in sorted(items)])  # identifies exactly the questions graded
    changed = changed_questions(meta, list(items.values()))
    if changed:  # answers to an older wording: keep the old suite id so they never pool with current results
        print(f"warning: {len(changed)} question(s) were reworded after these answers were collected: {', '.join(changed)}.\n"
              f"         Ask just those again with: python3 run.py refresh {rdir}")
        graded_hash = meta.get("suite_hash")
    elif meta.get("suite_hash") != graded_hash:
        print(f"note: answers were collected with question set {meta.get('suite_hash')}, grading as {graded_hash}")
    by_key = {(r["run"], r["id"]): r for r in responses}
    tasks = [(run, iid) for run in range(1, meta["n_runs"] + 1) for iid in items]
    print(f"grading {len(tasks)} answers …", flush=True)

    def g(t):
        r = by_key.get(t)
        return t, grade_item(items[t[1]], (r or {}).get("answer", "") if r and not r.get("error") else "")

    out = {}
    with cf.ThreadPoolExecutor(jobs or os.cpu_count() or 2) as ex:
        for t, res in ex.map(g, tasks):
            out[t] = res
    scores = {"grader": GRADER_VERSION, "suite_hash": graded_hash, "changed_questions": changed or [],
              "items": {i: {"category": v["category"], "title": v["title"], "kind": v["kind"], "tier": v.get("tier", "core")} for i, v in items.items()},
              "runs": [{"run": run, "items": {iid: out[(run, iid)] for iid in items}}
                       for run in range(1, meta["n_runs"] + 1)]}
    terms = privacy.sensitive_terms()
    scores = privacy.scrub(scores, terms)
    write_json(os.path.join(rdir, "scores.json"), scores, terms)
    S = report.write_outputs(rdir, privacy.scrub(meta, terms), privacy.scrub(responses, terms), scores)
    card = write_images(visual.result_card_svg(S), os.path.join(rdir, "card"), terms)
    if card:
        md_path = os.path.join(rdir, "report.md")
        with open(md_path) as f:
            md = f.read().split("\n", 1)
        with open(md_path, "w") as f:
            f.write(md[0] + f"\n\n![Result card]({os.path.basename(card)})\n" + (md[1] if len(md) > 1 else ""))
    print("\n" + report.terminal_summary(S))
    print(f"\nreport: {os.path.join(rdir, 'report.md')}" + (f"\nimage:  {card}" if card else ""))
    return S


def write_images(svg, base, terms):
    """Write scrubbed SVG (+PNG when a renderer exists); return the path to link from markdown."""
    try:
        paths = visual.write_card(privacy.scrub_text(svg, terms), base)
    except Exception as e:  # images are a convenience; never fail a grade over them
        print(f"warning: could not write image: {e}")
        return None
    return paths[-1]


def prompt_hashes(items):
    """Fingerprint of the exact text each question sends to the model."""
    return {i["id"]: hashlib.sha256(prompt_text(i).encode()).hexdigest()[:16] for i in items}


def changed_questions(meta, items):
    """IDs of questions whose wording changed since this result's answers were collected.
    None when that can't be told (a result from a question set this version doesn't know)."""
    asked = meta.get("prompt_hashes")
    if asked is None:
        asked = next((p for hashes, p in history.RELEASES if meta.get("suite_hash") in hashes), None)
    if asked is None:
        return None
    now = prompt_hashes(items)
    return sorted(i for i in now if asked.get(i) != now[i])


def cmd_refresh(a):
    """Ask again only the questions reworded since a result was collected, then regrade it."""
    if a.unsafe_no_sandbox:
        sandbox.UNSAFE_NO_SANDBOX = True
    for rdir in (d.rstrip("/") for d in a.result_dirs):
        mpath = os.path.join(rdir, "meta.json")
        with open(mpath) as f:
            meta = json.load(f)
        items = load()
        items = [i for i in items if i["id"] in set(meta["only"])] if meta.get("only") else \
            [i for i in items if i["tier"] in (meta.get("tiers") or ("core", "hard"))]
        changed = changed_questions(meta, items)
        if changed is None:
            print(f"{rdir}: can't tell which questions changed (unknown question set {meta.get('suite_hash')}); "
                  f"skipped. Rerun it, or regrade it with: python3 run.py grade {rdir}")
            continue
        old_suite = meta.get("suite_hash")
        if changed:
            keep, gone = [], []
            with open(os.path.join(rdir, "responses.jsonl")) as f:
                for line in f:
                    if line.strip():
                        (gone if json.loads(line)["id"] in changed else keep).append(line.rstrip("\n") + "\n")
            with open(os.path.join(rdir, "responses_superseded.jsonl"), "a") as f:
                f.writelines(gone)  # kept, not deleted: the answers to the old wording
            with open(os.path.join(rdir, "responses.jsonl"), "w") as f:
                f.writelines(keep)
            print(f"{rdir}: asking again {len(changed)} reworded question(s) × {meta['n_runs']} run(s): {', '.join(changed)}")
        else:
            print(f"{rdir}: no reworded questions; regrading only")
        meta["prompt_hashes"] = prompt_hashes(items)
        meta["suite_hash"] = suite_hash(items)
        if old_suite != meta["suite_hash"]:
            meta.setdefault("refreshed", []).append({"at": time.strftime("%Y-%m-%d %H:%M:%S"), "asked_again": changed,
                                                    "previous_suite_hash": old_suite})
        write_json(mpath, meta, privacy.sensitive_terms())
        if not changed:
            grade_dir(rdir, a.jobs)
            continue
        ra = build_parser().parse_args(["run", "--resume", rdir])
        for k in ("url", "port", "api_key", "ntfy", "jobs", "unsafe_no_sandbox"):
            setattr(ra, k, getattr(a, k))
        ra.refresh = True
        cmd_run(ra)


def cmd_grade(a):
    if a.unsafe_no_sandbox:
        sandbox.UNSAFE_NO_SANDBOX = True
    grade_dir(a.result_dir.rstrip("/"), a.jobs)


# ------------------------------------------------------------------ compare
def list_results(root):
    out = []
    if not os.path.isdir(root):
        return out
    for d in sorted(os.listdir(root)):
        p = os.path.join(root, d)
        if os.path.exists(os.path.join(p, "summary.json")):
            with open(os.path.join(p, "summary.json")) as f:
                out.append((p, json.load(f)))
    return out


def pick_results(a, verb):
    """Results chosen with --select or interactively, as (label, summary) pairs in the order given."""
    res = list_results(a.root or RESULTS)
    if not res:
        sys.exit("no graded results found")

    def bad(x):
        parts = [p for p in re.split(r"[,\s]+", x.strip()) if p]
        if x.strip() == "all" or (parts and all(p.isdigit() and 1 <= int(p) <= len(res) for p in parts)):
            return None
        return f"enter 'all' or numbers from 1 to {len(res)}, e.g. 1,3"

    picks = a.select
    if picks is None:
        print("Graded results:")
        for n, (p, s) in enumerate(res, 1):
            m = s["meta"]
            print(f"  {n:2}. {m.get('started')}  {m.get('model')}  effort={m.get('effort') or 'default'}  "
                  f"runs={len(s['runs'])}  overall={report.avg(s['overall']):.1f}" + (f"  {m['notes']}" if m.get("notes") else ""))
        picks = ask(f"Results to {verb} (e.g. 1,3,4 or 'all')", "all", bad)
    elif bad(picks):
        sys.exit(f"--select: {bad(picks)}")
    idx = range(1, len(res) + 1) if picks.strip() == "all" else \
        dict.fromkeys(int(x) for x in re.split(r"[,\s]+", picks.strip()) if x)  # a repeated number counts once
    return [(os.path.basename(res[i - 1][0]), res[i - 1][1]) for i in idx]


def save_document(a, prefix, md, svg, alt):
    """Write a scrubbed .md with its image linked under the title."""
    os.makedirs(os.path.join(HERE, "comparisons"), exist_ok=True)
    path = a.output or os.path.join(HERE, "comparisons", f"{prefix}_{time.strftime('%Y%m%d-%H%M%S')}.md")
    terms = privacy.sensitive_terms()
    card = write_images(svg, os.path.splitext(path)[0], terms)
    if card:
        head, _, rest = md.partition("\n")
        md = head + f"\n\n![{alt}]({os.path.basename(card)})\n" + rest
    with open(path, "w") as f:
        f.write(privacy.scrub_text(md, terms))
    print(f"wrote {path}" + (f"\nimage: {card}" if card else ""))


def cmd_compare(a):
    pairs = pick_results(a, "compare")
    md = report.render_comparison(pairs)
    if len(pairs) > 8:
        md = md.replace("\n\n", "\n\n> The chart shows the first 8 results (palette limit); the tables show all. "
                        "For one image with every model, use `python3 run.py leaderboard`.\n\n", 1)
    save_document(a, "compare", md, visual.comparison_card_svg(pairs), "Comparison chart")


def cmd_leaderboard(a):
    rows = report.leaderboard_rows(pick_results(a, "rank"))
    for r in rows:
        print(f"  {r['rank']:2}. {r['model']} ({r['effort']})  {r['score']:.1f}  [{' · '.join(f'{v:.1f}' for v in r['scores'])}]  "
              f"{report.fmt_int(r['tokens'])} tokens  {report.fmt_dur(r['time_s'])}")
    save_document(a, "leaderboard", report.render_leaderboard(rows), visual.leaderboard_card_svg(rows), "Leaderboard")


# ------------------------------------------------------------------ prompts / selftest
def cmd_prompts(a):
    from lqg.checks import describe
    items = load()
    out = ["# LLM Quality Grader prompt set", "", f"{len(items)} items · suite `{suite_hash(items)}` · grader `{GRADER_VERSION}`", "",
           "Each item is sent exactly as shown (JSON items get a fixed one-line format footer). "
           "Scoring is mechanical: JSON field checks, text-constraint checks, or hidden unit tests run in a sandbox.", ""]
    cat = None
    for it in items:
        if it["category"] != cat:
            cat = it["category"]
            out += ["---", "", f"# {cat}", ""]
        out += [f"## {it['id']} — {it['title']} (`{it['kind']}`{'/' + it['lang'] if it.get('lang') else ''})", "",
                "**Prompt**", "", "````text", prompt_text(it), "````", "", "**Grading**", ""]
        if it["kind"] == "code":
            out.append(f"- Hidden tests: `suite/tests/{it['test']}`; score = passed / total.")
        else:
            out += [f"- {c.get('name') or describe(c)}" + (f" (weight {c['w']:g})" if c.get("w", 1) != 1 else "")
                    for c in it["checks"]]
            if it.get("require_strict"):
                out.append("- reply is a bare JSON object (no fences or prose)")
        out.append("")
    path = os.path.join(HERE, "PROMPTS.md")
    with open(path, "w") as f:
        f.write("\n".join(out))
    print(f"wrote {path}")


def cmd_audit(a):
    roots = [p for p in (RESULTS, os.path.join(HERE, "comparisons")) if os.path.isdir(p)]
    if a.fix:
        for root in roots:  # pass 1: move endpoints out of meta.json into the private store
            for dp, _, files in os.walk(root):
                if "meta.json" in files:
                    with open(os.path.join(dp, "meta.json")) as f:
                        m = json.load(f)
                    if m.get("base_url"):
                        privacy.save_endpoint(m.get("label") or os.path.basename(dp), m["base_url"])
        terms = privacy.sensitive_terms()
        for root in roots:
            for dp, _, files in os.walk(root):
                for fn in files:
                    p = os.path.join(dp, fn)
                    if fn == "meta.json":
                        with open(p) as f:
                            m = json.load(f)
                        m.pop("base_url", None)
                        if isinstance(m.get("toolchain"), dict) and "python3" in m["toolchain"]:
                            m["toolchain"] = toolchain_versions(m["toolchain"])
                        with open(p, "w") as f:
                            json.dump(m, f, indent=1)
                    if fn.endswith((".json", ".jsonl", ".md", ".svg", ".html", ".csv")):
                        with open(p, encoding="utf-8") as f:
                            txt = f.read()
                        new = privacy.scrub_text(txt, terms)
                        if new != txt:
                            with open(p, "w", encoding="utf-8") as f:
                                f.write(new)
        for root in roots:
            for d in sorted(os.listdir(root)):
                if os.path.exists(os.path.join(root, d, "scores.json")) and a.regrade:
                    grade_dir(os.path.join(root, d))
    leaks = privacy.audit(roots)
    for p, t in leaks:
        print(f"LEAK {os.path.relpath(p, HERE)}: {t}")
    print("audit: clean" if not leaks else f"audit: {len(leaks)} leak(s) - run `python3 run.py audit --fix`")
    sys.exit(1 if leaks else 0)


def cmd_selftest(a):
    import unittest
    if a.unsafe_no_sandbox:
        sandbox.UNSAFE_NO_SANDBOX = True
    suite_ = unittest.defaultTestLoader.discover(os.path.join(HERE, "selftest"), top_level_dir=HERE)
    r = unittest.TextTestRunner(verbosity=1).run(suite_)
    sys.exit(0 if r.wasSuccessful() else 1)


def build_parser():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd")
    r = sub.add_parser("run", help="query a model and grade (default)")
    r.add_argument("--url", help="server URL or host; scheme optional (https tried first); or a service: claude-code (your Claude login), "
                                 "claude-api (Anthropic API key), codex (your ChatGPT login), openai (OpenAI API key)")
    r.add_argument("--port", help="port (overrides any port in --url)")
    r.add_argument("--effort", help="reasoning level, or 'default' to send none")
    r.add_argument("--runs", type=int, help="number of full passes over the suite")
    r.add_argument("--model", help="model id (default: the only model served, else ask)")
    r.add_argument("--api-key", help="API key if the server or service needs one; never written to disk. Defaults: "
                                     "LQG_API_KEY or OPENAI_API_KEY; for claude-api, ANTHROPIC_API_KEY or an `ant auth login` profile. "
                                     "Asked for interactively on HTTP 401/403")
    r.add_argument("--max-tokens", type=int, default=None,
                   help="output token limit per answer, reasoning included (default 32768, or 65536 with ultra; asked for interactively)")
    r.add_argument("--temperature", type=float, default=None,
                   help="send this temperature with every request (default: none sent, so the server's own default applies)")
    r.add_argument("--seed", type=int, default=None,
                   help="send this seed with every request (default: none sent)")
    r.add_argument("--timeout", type=int, default=1800, help="per-request timeout (s)")
    r.add_argument("--concurrency", type=int, default=None,
                   help="parallel requests (default 1 = cleanest timing; asked for interactively)")
    r.add_argument("--extra-body", help='JSON merged into every request, e.g. \'{"chat_template_kwargs":{"enable_thinking":true}}\'')
    r.add_argument("--notes", help="free text stored with the result (quantization, GPU, backend …)")
    r.add_argument("--ntfy", metavar="TOPIC", help="send an ntfy notification when done: a topic on ntfy.sh, a full topic URL, "
                                                   "or none (asked for interactively; default from LQG_NTFY)")
    r.add_argument("--tier", help="question set: core, hard, ultra, all, or a mix like core,hard (asked for interactively)")
    r.add_argument("--only", help="comma-separated item IDs")
    r.add_argument("--out", help="results root directory")
    r.add_argument("--resume", help="continue an interrupted result directory")
    r.add_argument("--no-grade", action="store_true")
    r.add_argument("--jobs", type=int, help="parallel grading jobs")
    r.add_argument("--unsafe-no-sandbox", action="store_true", help="run model code without bubblewrap (not recommended)")
    g = sub.add_parser("grade", help="re-grade a result directory")
    g.add_argument("result_dir")
    g.add_argument("--jobs", type=int)
    g.add_argument("--unsafe-no-sandbox", action="store_true")
    for name, text in (("compare", "build a comparison document from saved results"),
                       ("leaderboard", "rank models: score, tokens and time, one row per configuration")):
        c = sub.add_parser(name, help=text)
        c.add_argument("--select", help="e.g. 1,3,4 or all (otherwise asks)")
        c.add_argument("--root", help="results root (default ./results)")
        c.add_argument("--output", help="output .md path")
    sub.add_parser("prompts", help="write PROMPTS.md")
    au = sub.add_parser("audit", help="check results/ and comparisons/ for endpoints, hostnames, usernames, paths")
    au.add_argument("--fix", action="store_true", help="scrub existing files in place")
    au.add_argument("--regrade", action="store_true", help="with --fix: also regrade (rebuilds reports)")
    s = sub.add_parser("selftest", help="verify the grader with golden/wrong answers")
    s.add_argument("--unsafe-no-sandbox", action="store_true")
    f = sub.add_parser("refresh", help="ask again only the questions reworded since a result was collected, then regrade")
    f.add_argument("result_dirs", nargs="+")
    f.add_argument("--url", help="server URL, if it isn't remembered for this result")
    f.add_argument("--port")
    f.add_argument("--api-key")
    f.add_argument("--ntfy", default="none", metavar="TOPIC", help="notify when done (default none)")
    f.add_argument("--jobs", type=int)
    f.add_argument("--unsafe-no-sandbox", action="store_true")
    return ap


def main():
    argv = sys.argv[1:] or ["run"]
    if argv[0].startswith("-"):
        argv = ["run"] + argv
    a = build_parser().parse_args(argv)
    {"run": cmd_run, "grade": cmd_grade, "refresh": cmd_refresh, "compare": cmd_compare, "leaderboard": cmd_leaderboard, "prompts": cmd_prompts, "selftest": cmd_selftest,
     "audit": cmd_audit}[a.cmd](a)


if __name__ == "__main__":
    main()
