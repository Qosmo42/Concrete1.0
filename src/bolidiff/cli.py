import argparse
import json
import os
import sys
from functools import partial
from html import escape
from http.client import HTTPException
from importlib.resources import files
from pathlib import Path

from .adapters import booking, local_agent, transcribe
from .engine import Case, canonical, check, minimize
from .prediction import openai_booking


def encode(data):
    return json.dumps(data, indent=2, ensure_ascii=False)


def write_json(path, data):
    with path.open("x", encoding="utf-8") as stream:
        stream.write(encode(data) + "\n")


def render(result):
    original = Case.load(result["original"])
    reduced = Case.load(result["reduced"])
    template = files("bolidiff").joinpath("report.html").read_text(encoding="utf-8")
    trials = "".join(
        "<tr><td>"
        + escape(t["removed"])
        + "</td><td>"
        + ("Dropped" if t["accepted"] else "Kept")
        + "</td><td>"
        + escape(" · ".join(dict.fromkeys(canonical(x) for x in t["observations"])))
        + "</td></tr>"
        for t in result["trials"]
    )
    return template.format(
        title=escape(original.name),
        status=escape(result["status"].replace("_", " ")),
        language=escape(original.language),
        before=escape(original.transcript),
        after=escape(reduced.transcript),
        calls=result["calls"],
        repeats=result["repeats"],
        before_count=len(original.chunks),
        after_count=len(reduced.chunks),
        expected=escape(canonical(original.expected)),
        actual=escape(
            " · ".join(dict.fromkeys(canonical(x) for x in result["observations"]))
        ),
        trials=trials or '<tr><td colspan="3">No deletion trials.</td></tr>',
    )


def parser():
    p = argparse.ArgumentParser(
        prog="bolidiff",
        description="Find a smaller transcript that reproduces a voice-agent failure.",
    )
    commands = p.add_subparsers(dest="action", required=True)
    for name, desc in [
        ("demo", "Run an offline date-correction example."),
        ("reduce", "Try removing unpinned phrases."),
        ("check", "Exit 1 on an unexpected state."),
    ]:
        cmd = commands.add_parser(name, help=desc)
        if name == "demo":
            cmd.add_argument(
                "--language", choices=["en", "hi", "hinglish"], default="hinglish"
            )
        else:
            cmd.add_argument("case", type=Path)
            group = cmd.add_mutually_exclusive_group(required=True)
            group.add_argument(
                "--agent", choices=["buggy", "fixed"], help="Use a toy booking agent."
            )
            group.add_argument(
                "--endpoint", help="Loopback HTTP URL for a resettable sandbox."
            )
            group.add_argument(
                "--openai-model",
                help="Send transcripts to this OpenAI model for day prediction. Uses credits.",
            )
        cmd.add_argument("--repeats", type=int, default=3)
        if name != "check":
            cmd.add_argument(
                "--budget", type=int, default=60, help="Maximum number of agent calls."
            )
            cmd.add_argument(
                "--out",
                type=Path,
                help="A new output directory (default: replays/run-N).",
            )
    cmd = commands.add_parser(
        "transcribe", help="Send a short clip to Sarvam (requires credits)."
    )
    cmd.add_argument("audio", type=Path)
    cmd.add_argument("--out", type=Path, default=Path("private/transcript.json"))
    cmd.add_argument(
        "--send-to-sarvam",
        action="store_true",
        required=True,
        help="Confirm external upload.",
    )
    return p


def run(args):
    if args.action == "transcribe":
        args.out.parent.mkdir(exist_ok=True, parents=True)
        if args.out.exists():
            raise ValueError("Choose a new transcript path.")
        write_json(args.out, transcribe(args.audio, os.getenv("SARVAM_API_KEY", "")))
        print(f"Saved {args.out}. Review the transcript before making a case.")
        return 0
    if args.action == "demo":
        raw = (
            files("bolidiff")
            .joinpath("cases", args.language + ".json")
            .read_text(encoding="utf-8")
        )
        agent = booking
    else:
        raw = args.case.read_text(encoding="utf-8-sig")
        if args.endpoint:
            agent = local_agent(args.endpoint)
        elif args.openai_model:
            agent = openai_booking(args.openai_model, os.getenv("OPENAI_API_KEY", ""))
        else:
            agent = partial(booking, fixed=args.agent == "fixed")
    case = Case.load(json.loads(raw))
    if args.action == "check":
        observations = check(case, agent, args.repeats)
        failures = sum(canonical(x) != canonical(case.expected) for x in observations)
        print(
            encode(
                {
                    "expected": case.expected,
                    "observations": observations,
                    "failures": failures,
                }
            )
        )
        return int(failures > 0)
    out = args.out
    if out is None:
        n = 1
        while (Path("replays") / f"run-{n}").exists():
            n += 1
        out = Path("replays") / f"run-{n}"
    if out.exists():
        raise ValueError("Choose a new directory to avoid overwriting an earlier run.")
    result = minimize(case, agent, args.repeats, args.budget)
    out.mkdir(parents=True, exist_ok=False)
    write_json(out / "result.json", result)
    (out / "report.html").write_text(render(result), encoding="utf-8")
    print(f"{result['status']} | {result['calls']} calls | {out / 'report.html'}")
    if result["status"] in ("reproduced", "budget_limited"):
        write_json(out / "regression.json", result["reduced"])
        print(f"Regression saved to {out / 'regression.json'}")
    return 0


def main(argv=None):
    p = parser()
    args = p.parse_args(argv)
    try:
        return run(args)
    except (OSError, ValueError, HTTPException) as exc:
        print(f"bolidiff: {exc}", file=sys.stderr)
        return 2
