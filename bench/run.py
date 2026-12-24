#!/usr/bin/env python3
"""Tokstretch benchmark.

Asks the same prompts three ways - no instruction (baseline), the Lite
instruction and the Full instruction - and measures:

  * answer length (words, and API tokens when available)
  * the cost of the instruction itself, which is sent with every message
  * multi-turn conversations, where every earlier reply is processed again
    with each new message (cumulative context)
  * a quality guard: each answer must still contain the facts it must contain;
    a missing fact means the user would have to ask again

Providers:
  anthropic  needs ANTHROPIC_API_KEY
  openai     needs OPENAI_API_KEY
  gemini     needs GEMINI_API_KEY
  manual     no key: reads answers you pasted from the apps into text files
  mock       fake answers, only for testing this script

Only the Python standard library is used.
"""

import argparse
import csv
import datetime as dt
import json
import os
import re
import statistics
import time
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BENCH = ROOT / "bench"
VARIANTS = ("baseline", "lite", "full")
README_START = "<!-- RESULTS:START -->"
README_END = "<!-- RESULTS:END -->"


# ---------------------------------------------------------------- instructions

def load_instruction(lang: str, variant: str) -> str:
    """Return the fenced block that follows <!-- variant:NAME --> in instructions/<lang>.md."""
    if variant == "baseline":
        return ""
    text = (ROOT / "instructions" / f"{lang}.md").read_text(encoding="utf-8")
    match = re.search(rf"<!-- variant:{variant} -->\s*```\n(.*?)\n```", text, re.S)
    if not match:
        raise SystemExit(f"No '{variant}' block in instructions/{lang}.md")
    return match.group(1).strip()


# ---------------------------------------------------------------- scoring

AR_DIACRITICS = re.compile(r"[\u064B-\u065F\u0670\u0640]")


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    text = AR_DIACRITICS.sub("", text)
    text = re.sub(r"[أإآ]", "ا", text)
    text = text.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789"))
    return text.replace("\u2019", "'").lower()


def has_keyword(text: str, keyword: str) -> bool:
    kw = normalize(keyword)
    if re.fullmatch(r"[a-z0-9 '+.,-]+", kw) and re.search(r"[a-z]", kw):
        return re.search(r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])", text) is not None
    return kw in text


def quality_ok(answer: str, must: list) -> bool:
    """Every group must match at least one of its alternatives."""
    text = normalize(answer)
    return all(any(has_keyword(text, kw) for kw in group) for group in must)


def words(text: str) -> int:
    return len(re.findall(r"\w+", text, re.UNICODE))


# ---------------------------------------------------------------- providers
# Each provider takes (model, system, messages) and returns (text, output_tokens, input_tokens).

def post_json(url: str, headers: dict, body: dict, retries: int = 4) -> dict:
    data = json.dumps(body).encode("utf-8")
    for attempt in range(retries):
        req = urllib.request.Request(url, data=data, method="POST",
                                     headers={"content-type": "application/json", **headers})
        try:
            with urllib.request.urlopen(req, timeout=180) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            detail = err.read().decode("utf-8", "replace")[:500]
            if err.code in (429, 500, 502, 503, 529) and attempt < retries - 1:
                time.sleep(5 * (attempt + 1))
                continue
            raise SystemExit(f"HTTP {err.code} from {url}: {detail}")
    raise SystemExit(f"Failed after {retries} attempts: {url}")


def need_key(name: str) -> str:
    key = os.environ.get(name)
    if not key:
        raise SystemExit(f"Set {name} first, for example: export {name}=...")
    return key


def ask_anthropic(model, system, messages):
    body = {"model": model, "max_tokens": 2048, "messages": messages}
    if system:
        body["system"] = system
    out = post_json("https://api.anthropic.com/v1/messages",
                    {"x-api-key": need_key("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01"}, body)
    text = "".join(b.get("text", "") for b in out.get("content", []) if b.get("type") == "text")
    usage = out.get("usage", {})
    return text, usage.get("output_tokens"), usage.get("input_tokens")


def ask_openai(model, system, messages):
    msgs = ([{"role": "system", "content": system}] if system else []) + messages
    out = post_json("https://api.openai.com/v1/chat/completions",
                    {"authorization": f"Bearer {need_key('OPENAI_API_KEY')}"},
                    {"model": model, "messages": msgs})
    usage = out.get("usage", {})
    return (out["choices"][0]["message"].get("content") or "",
            usage.get("completion_tokens"), usage.get("prompt_tokens"))


def ask_gemini(model, system, messages):
    contents = [{"role": "model" if m["role"] == "assistant" else "user",
                 "parts": [{"text": m["content"]}]} for m in messages]
    body = {"contents": contents}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    out = post_json(url, {"x-goog-api-key": need_key("GEMINI_API_KEY")}, body)
    parts = out.get("candidates", [{}])[0].get("content", {}).get("parts", [])
    usage = out.get("usageMetadata", {})
    return ("".join(p.get("text", "") for p in parts if not p.get("thought")),
            usage.get("candidatesTokenCount"), usage.get("promptTokenCount"))


MOCK_FACTS = ("canberra 3.1 10080 no toxic heat report a + b cancel fee alliance assassination ask gare "
              "اوتاوا 1440 اجازة موعد durée 366 rendez-vous orthographe metro 5 excel 450")


def ask_mock(model, system, messages):
    prompt = messages[-1]["content"]
    core = f"Answer to: {prompt} {MOCK_FACTS}"
    if not system:
        return ("Great question! " + "Here is background that restates your question. " * 4 + core +
                " In summary, I hope this helps. Let me know if you need anything else!"), None, None
    if len(system) < 600:
        return "Sure. " + core + " Hope this helps.", None, None
    return core, None, None


PROVIDERS = {"anthropic": ask_anthropic, "openai": ask_openai, "gemini": ask_gemini, "mock": ask_mock}


# ---------------------------------------------------------------- manual mode

def manual_file(folder: Path, sid: str, variant: str, turn: int = 0) -> Path:
    return folder / (f"{sid}.{variant}.turn{turn}.txt" if turn else f"{sid}.{variant}.txt")


def write_manual_template(folder: Path, scenarios: list) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for s in scenarios:
        for v in VARIANTS:
            turns = range(1, len(s["turns"]) + 1) if s["kind"] == "chat" else [0]
            for t in turns:
                path = manual_file(folder, s["id"], v, t)
                if not path.exists():
                    path.write_text("", encoding="utf-8")
    (folder / "HOW-TO.txt").write_text(
        "For each variant (baseline = no instruction, lite, full):\n"
        "1. Put that variant's instruction in your AI app (none for baseline).\n"
        "2. Single prompts: ask each one in a NEW chat, paste the answer into <id>.<variant>.txt\n"
        "3. Conversations: in ONE new chat, send the turns in order and paste each reply into\n"
        "   <id>.<variant>.turn1.txt, turn2.txt, ...\n"
        f"Then run: python3 bench/run.py --provider manual --dir {folder} --label \"ChatGPT app\"\n"
        "Empty files are skipped, so you can start with a few prompts.\n", encoding="utf-8")
    print(f"Created empty answer files and HOW-TO.txt in {folder}")


# ---------------------------------------------------------------- running

def run_single(ask, model, s, variant, runs, folder):
    """Return a list of runs; each run is a dict with text, out/in tokens and processed words."""
    system = load_instruction(s["lang"], variant)
    results = []
    if ask is None:
        text = manual_file(folder, s["id"], variant).read_text(encoding="utf-8").strip() \
            if manual_file(folder, s["id"], variant).exists() else ""
        if text:
            results.append({"text": text, "out": None, "in": None,
                            "processed": words(system) + words(s["prompt"])})
        return results
    for _ in range(runs):
        text, out_t, in_t = ask(model, system, [{"role": "user", "content": s["prompt"]}])
        results.append({"text": text, "out": out_t, "in": in_t,
                        "processed": words(system) + words(s["prompt"])})
    return results


def run_chat(ask, model, s, variant, runs, folder):
    """Return a list of runs; each run is a list of turns."""
    system = load_instruction(s["lang"], variant)
    all_runs = []
    for _ in range(1 if ask is None else runs):
        history, turns = [], []
        for i, user_msg in enumerate(s["turns"], start=1):
            history.append({"role": "user", "content": user_msg})
            processed = words(system) + sum(words(m["content"]) for m in history)
            if ask is None:
                path = manual_file(folder, s["id"], variant, i)
                text = path.read_text(encoding="utf-8").strip() if path.exists() else ""
                if not text:
                    break
                out_t = in_t = None
            else:
                text, out_t, in_t = ask(model, system, history)
            history.append({"role": "assistant", "content": text})
            turns.append({"text": text, "out": out_t, "in": in_t, "processed": processed})
        if len(turns) == len(s["turns"]):
            all_runs.append(turns)
    return all_runs


def mean_or_blank(values):
    values = [v for v in values if v is not None]
    return round(statistics.mean(values)) if values else ""


def score_single(s, runs):
    if not runs:
        return None
    return {"words": mean_or_blank(words(r["text"]) for r in runs),
            "processed": mean_or_blank(r["processed"] + words(r["text"]) for r in runs),
            "ok": all(quality_ok(r["text"], s["must"]) for r in runs),
            "out_tokens": mean_or_blank(r["out"] for r in runs),
            "in_tokens": mean_or_blank(r["in"] for r in runs)}


def score_chat(s, runs):
    if not runs:
        return None
    def ok(turns):
        return all(quality_ok(turns[c["turn"] - 1]["text"], c["must"]) for c in s.get("checks", []))
    def tok(turns, key):
        vals = [t[key] for t in turns]
        return None if any(v is None for v in vals) else sum(vals)
    return {"words": mean_or_blank(sum(words(t["text"]) for t in turns) for turns in runs),
            "processed": mean_or_blank(sum(t["processed"] + words(t["text"]) for t in turns) for turns in runs),
            "ok": all(ok(turns) for turns in runs),
            "out_tokens": mean_or_blank(tok(turns, "out") for turns in runs),
            "in_tokens": mean_or_blank(tok(turns, "in") for turns in runs)}


# ---------------------------------------------------------------- reporting

def pct(new, old):
    return 0.0 if not old else (new - old) / old * 100


def summarize(rows, kind):
    """Compare each variant with baseline on rows where all three variants are present."""
    rows = [r for r in rows if r["kind"] == kind and all(r.get(f"{v}_words") for v in VARIANTS)]
    if not rows:
        return None
    out = {"n": len(rows)}
    for v in VARIANTS:
        out[v] = {
            "words": sum(r[f"{v}_words"] for r in rows),
            "processed": sum(r[f"{v}_processed"] for r in rows),
            "ok": sum(1 for r in rows if r[f"{v}_ok"]),
            "median": statistics.median(pct(r[f"{v}_words"], r["baseline_words"]) for r in rows),
        }
        toks = [r[f"{v}_out_tokens"] + r[f"{v}_in_tokens"] for r in rows
                if r[f"{v}_out_tokens"] != "" and r[f"{v}_in_tokens"] != ""]
        out[v]["tokens"] = sum(toks) if len(toks) == len(rows) else None
    return out


def rel(summary, v, key):
    base = summary["baseline"][key]
    return "100%" if v == "baseline" else f"{100 + pct(summary[v][key], base):.0f}%"


def markdown_report(rows, label, date, instr_words):
    single, chat = summarize(rows, "single"), summarize(rows, "chat")
    if not single and not chat:
        raise SystemExit("No scenario has answers for all three variants yet.")
    lines = [f"**{label}** - {date}", "",
             "| | Without | Lite | Full |", "|---|---|---|---|",
             f"| Instruction size, sent with every message (words) | 0 | {instr_words['lite']} | {instr_words['full']} |"]
    if single:
        lines += [
            f"| **Single questions** ({single['n']}): answer length | 100% | {rel(single, 'lite', 'words')} | {rel(single, 'full', 'words')} |",
            f"| Median change per answer | | {single['lite']['median']:+.0f}% | {single['full']['median']:+.0f}% |",
            f"| Total processed, instruction included (words) | 100% | {rel(single, 'lite', 'processed')} | {rel(single, 'full', 'processed')} |",
            f"| Answers that kept every required fact | {single['baseline']['ok']}/{single['n']} | {single['lite']['ok']}/{single['n']} | {single['full']['ok']}/{single['n']} |",
        ]
        if all(single[v]["tokens"] for v in VARIANTS):
            lines.append(f"| Total API tokens, input + output | 100% | {rel(single, 'lite', 'tokens')} | {rel(single, 'full', 'tokens')} |")
    if chat:
        lines += [
            f"| **Conversations** ({chat['n']}): total reply length | 100% | {rel(chat, 'lite', 'words')} | {rel(chat, 'full', 'words')} |",
            f"| Cumulative context processed (words) | 100% | {rel(chat, 'lite', 'processed')} | {rel(chat, 'full', 'processed')} |",
            f"| Conversations that kept every required fact | {chat['baseline']['ok']}/{chat['n']} | {chat['lite']['ok']}/{chat['n']} | {chat['full']['ok']}/{chat['n']} |",
        ]
        if all(chat[v]["tokens"] for v in VARIANTS):
            lines.append(f"| Conversations: total API tokens, input + output | 100% | {rel(chat, 'lite', 'tokens')} | {rel(chat, 'full', 'tokens')} |")
    lines += ["", "<details><summary>Per scenario (words)</summary>", "",
              "| Scenario | Without | Lite | Full | Facts kept (without / lite / full) |",
              "|---|---|---|---|---|"]
    for r in rows:
        if not all(r.get(f"{v}_words") for v in VARIANTS):
            continue
        kept = " / ".join("yes" if r[f"{v}_ok"] else "no" for v in VARIANTS)
        lines.append(f"| {r['id']} | {r['baseline_words']} | {r['lite_words']} | {r['full_words']} | {kept} |")
    lines += ["", "</details>"]
    return "\n".join(lines)


def update_readmes(report):
    for name in ("README.md", "README.ar.md", "README.fr.md"):
        path = ROOT / name
        if not path.exists():
            continue
        text = path.read_text(encoding="utf-8")
        if README_START not in text or README_END not in text:
            continue
        before, rest = text.split(README_START, 1)
        _, after = rest.split(README_END, 1)
        path.write_text(f"{before}{README_START}\n{report}\n{README_END}{after}", encoding="utf-8")
        print(f"Updated results in {name}")


# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--provider", required=True, choices=[*PROVIDERS, "manual"])
    ap.add_argument("--model", help="model name, required for API providers")
    ap.add_argument("--lang", default="all", choices=["all", "en", "ar", "fr"])
    ap.add_argument("--only", choices=["single", "chat"], help="run only single questions or only conversations")
    ap.add_argument("--runs", type=int, default=1, help="repeat each scenario N times and average")
    ap.add_argument("--dir", default="bench/manual", help="answer folder for --provider manual")
    ap.add_argument("--init-manual", action="store_true", help="create empty answer files and exit")
    ap.add_argument("--label", help="name shown in the results, e.g. 'Claude Sonnet 5.5 (API)'")
    ap.add_argument("--update-readme", action="store_true", help="write the results table into the READMEs")
    args = ap.parse_args()

    scenarios = json.loads((BENCH / "prompts.json").read_text(encoding="utf-8"))
    if args.lang != "all":
        scenarios = [s for s in scenarios if s["lang"] == args.lang]
    if args.only:
        scenarios = [s for s in scenarios if s["kind"] == args.only]

    folder = Path(args.dir) if Path(args.dir).is_absolute() else ROOT / args.dir
    if args.provider == "manual" and args.init_manual:
        write_manual_template(folder, scenarios)
        return
    if args.provider not in ("manual", "mock") and not args.model:
        raise SystemExit("--model is required for API providers")

    ask = None if args.provider == "manual" else PROVIDERS[args.provider]
    label = args.label or (f"{args.provider} {args.model}" if args.model else args.provider)
    date = dt.date.today().isoformat()
    langs = sorted({s["lang"] for s in scenarios})
    instr_words = {v: round(statistics.mean(words(load_instruction(l, v)) for l in langs)) for v in ("lite", "full")}

    rows, raw = [], []
    for s in scenarios:
        row = {"id": s["id"], "lang": s["lang"], "kind": s["kind"]}
        for v in VARIANTS:
            if s["kind"] == "chat":
                runs = run_chat(ask, args.model, s, v, args.runs, folder)
                score = score_chat(s, runs)
                for turns in runs:
                    raw.append({"id": s["id"], "variant": v, "turns": [t["text"] for t in turns],
                                "output_tokens": [t["out"] for t in turns], "input_tokens": [t["in"] for t in turns]})
            else:
                runs = run_single(ask, args.model, s, v, args.runs, folder)
                score = score_single(s, runs)
                for r in runs:
                    raw.append({"id": s["id"], "variant": v, "answer": r["text"],
                                "output_tokens": r["out"], "input_tokens": r["in"]})
            score = score or {"words": 0, "processed": 0, "ok": False, "out_tokens": "", "in_tokens": ""}
            for key, value in score.items():
                row[f"{v}_{key}"] = value
        rows.append(row)
        print(f"{s['id']:<16} without {row['baseline_words']:>5} | lite {row['lite_words']:>5} | full {row['full_words']:>5} words")

    report = markdown_report(rows, label, date, instr_words)

    out_dir = ROOT / "results"
    out_dir.mkdir(exist_ok=True)
    slug = re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-")
    with open(out_dir / f"{date}-{slug}.csv", "w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    (out_dir / f"{date}-{slug}.md").write_text(report + "\n", encoding="utf-8")
    if raw:
        (out_dir / f"{date}-{slug}-answers.json").write_text(json.dumps(raw, ensure_ascii=False, indent=1),
                                                             encoding="utf-8")
    print()
    print(report)
    if args.update_readme:
        update_readmes(report)


if __name__ == "__main__":
    main()
