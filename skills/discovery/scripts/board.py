"""Idea board: an append-only ledger of typed notes that moves a discovery run through its phases.

  python3 board.py init "problem" --axis source=a,b --axis timing=x,y [--min-ideas 6]
  python3 board.py write KIND "key=value | key=value" [--by LENS]
  python3 board.py read | gaps | phase [ideate|classify|test|decide]

The board is $DISCOVERY_DIR, else the nearest runs/discovery with a state.json in this folder or a parent, else
runs/discovery under $CLAUDE_PROJECT_DIR or this folder. Every command and refusal is logged to events.jsonl with
the run's id; a refusal prints its reason and exits 1.
"""
import argparse
import json
import os
import re
import sys
import time
import uuid
from contextlib import contextmanager
from pathlib import Path

try:
    import fcntl
except ImportError:  # shortcut: no lock on Windows, so parallel writers there can collide; use msvcrt if needed
    fcntl = None

PHASES = ("ideate", "classify", "test", "decide")
# kind: (label prefix, required fields, phases that accept it)
KINDS = {
    "TABOO": ("T", ("mechanism", "origin"), ("ideate", "classify")),  # tried or known: generators must not repeat it
    "IDEA": ("I", ("mechanism", "cell", "kill_test"), ("ideate",)),
    "VERDICT": ("V", ("idea", "overlap"), ("classify",)),  # the judge's: does the idea repeat known work
    "CLAIM": ("C", ("idea",), ("test",)),  # who is testing which idea now
    "FAIL": ("F", ("idea", "evidence"), ("test",)),  # the idea was falsified
    "RESULT": ("R", ("idea", "evidence", "metric"), ("test",)),  # the idea survived its kill test
}
OVERLAPS = ("none", "marginal", "large", "complete")
REPEATS = ("large", "complete")
LENS_STRIKES = 2  # a lens with this many ideas judged repeats is retired, not replaced
FIELD_CAP = 300
PLACEHOLDERS = {"tbd", "todo", "pending", "unverified", "not verified", "should work", "should pass", "looks right",
                "looks correct", "seems to work", "to be verified", "will verify", "n/a", "na", "none", "-", "?"}
FIELD_SPLIT = re.compile(r"\s*\|\s*(?=[A-Za-z_]+\s*=)")  # a | inside a value (shell output) is kept
LOCK_WAIT_S = 30


def locate(start=None):
    """The board directory for a run started from `start` (default: the current folder)."""
    if os.environ.get("DISCOVERY_DIR"):
        return Path(os.environ["DISCOVERY_DIR"])
    here = Path(start or os.getcwd()).resolve()
    for folder in (here, *here.parents):
        if (folder / "runs" / "discovery" / "state.json").exists():
            return folder / "runs" / "discovery"
    return Path(os.environ.get("CLAUDE_PROJECT_DIR") or here) / "runs" / "discovery"


def read_state(home):
    path = home / "state.json"
    return json.loads(path.read_text()) if path.exists() else None


def save_state(home, state):
    tmp = home / "state.json.tmp"
    tmp.write_text(json.dumps(state, indent=1))
    os.replace(tmp, home / "state.json")  # atomic: the gate never reads half a file


def notes(home):
    path = home / "board.jsonl"
    return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []


def log(home, run, **fields):
    with open(home / "events.jsonl", "a") as f:
        f.write(json.dumps({"ts": round(time.time(), 3), "run": run, **fields}) + "\n")


@contextmanager
def locked(home):
    """Serialize read-check-append across parallel writers."""
    with open(home / "board.lock", "a") as f:
        if fcntl:
            deadline = time.monotonic() + LOCK_WAIT_S
            while True:
                try:
                    fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    break
                except BlockingIOError:
                    if time.monotonic() > deadline:
                        raise SystemExit(f"refused: board locked for {LOCK_WAIT_S} s")
                    time.sleep(0.01)
        yield


def parse(text):
    fields = {}
    for part in FIELD_SPLIT.split(text.strip()):
        key, sep, value = part.partition("=")
        if not sep or not key.strip():
            raise ValueError(f"not key=value: {part.strip()!r}")
        if len(value.strip()) > FIELD_CAP:
            raise ValueError(f"{key.strip()} is over {FIELD_CAP} characters: put details in a file and cite it")
        fields[key.strip()] = value.strip()
    return fields


def placeholder(value):
    return value.strip().strip(".!").lower() in PLACEHOLDERS or not value.strip()


def norm(text):
    return re.sub(r"\W+", " ", text.lower()).strip()


def parse_cell(text, axes):
    """{axis: value} or a refusal string."""
    cell = {}
    for part in text.split(","):
        axis, sep, value = part.partition(":")
        axis, value = axis.strip(), value.strip()
        if not sep or axis not in axes or value not in axes[axis]:
            return f"cell must be axis:value,... with values from {axes}: got {part.strip()!r}"
        cell[axis] = value
    return cell


def latest_verdicts(board):
    latest = {}
    for n in board:
        if n["kind"] == "VERDICT":
            latest[n["fields"]["idea"]] = n["fields"]["overlap"]
    return latest


def struck_lenses(board):
    by = {n["label"]: n["by"] for n in board if n["kind"] == "IDEA"}
    strikes = {}
    for idea, overlap in latest_verdicts(board).items():
        if overlap in REPEATS:
            strikes[by[idea]] = strikes.get(by[idea], 0) + 1
    return {lens for lens, count in strikes.items() if count >= LENS_STRIKES}


def survivors(board):
    latest = latest_verdicts(board)
    return [n for n in board if n["kind"] == "IDEA" and latest.get(n["label"]) in ("none", "marginal")]


def refuse_write(kind, fields, by, board, state):
    """The reason the note is refused, or None."""
    _, required, phases = KINDS[kind]
    if state["phase"] not in phases:
        return f"{kind} only in phase {' or '.join(phases)}: the board is in {state['phase']}"
    missing = [k for k in required if not fields.get(k)]
    if missing:
        return f"{kind} needs {', '.join(missing)}"
    ideas = {n["label"] for n in board if n["kind"] == "IDEA"}
    if kind in ("TABOO", "IDEA") and (kind == "IDEA" or fields.get("cell")):
        cell = parse_cell(fields["cell"], state["axes"])
        if isinstance(cell, str):
            return cell
    if kind == "IDEA":
        if not by:
            return "IDEA needs --by LENS"
        if by in struck_lenses(board):
            return f"lens {by} is retired: {LENS_STRIKES} of its ideas were judged repeats"
    if kind in ("TABOO", "IDEA"):
        for n in board:
            if n["kind"] in ("TABOO", "IDEA") and norm(n["fields"]["mechanism"]) == norm(fields["mechanism"]):
                return f"duplicate of {n['label']}"
    if kind in ("VERDICT", "CLAIM", "FAIL", "RESULT") and fields["idea"] not in ideas:
        return f"idea must name an IDEA note: no {fields['idea']}"
    if kind == "VERDICT":
        if fields["overlap"] not in OVERLAPS:
            return f"overlap must be one of {OVERLAPS}"
        repeated = fields.get("with")
        if repeated == fields["idea"]:
            return "an idea cannot repeat itself"
        if repeated and repeated not in ideas | {n["label"] for n in board if n["kind"] == "TABOO"}:
            return f"with must name a TABOO or IDEA note: no {repeated}"
        if fields["overlap"] != "none" and not (repeated or fields.get("known")):
            return "a repeat names what it repeats: with=T<n>|I<n> or known=<link>"
    if kind in ("FAIL", "RESULT") and placeholder(fields["evidence"]):
        return "evidence is a placeholder: state what was run and what it printed"
    return None


def refuse_phase(target, board, state):
    if target == "ideate":
        return None
    if PHASES.index(target) != PHASES.index(state["phase"]) + 1:
        return f"{state['phase']} moves only to the next phase or back to ideate"
    ideas = [n for n in board if n["kind"] == "IDEA"]
    if target == "classify":
        fresh = ideas[state["round_start"]:]
        lenses = {n["by"] for n in fresh}
        if len(fresh) < state["min_ideas"] or len(lenses) < 2:
            return f"classify needs {state['min_ideas']} new ideas from 2+ lenses: have {len(fresh)} from {len(lenses)}"
    if target == "test":
        unjudged = [n["label"] for n in ideas if n["label"] not in latest_verdicts(board)]
        if unjudged:
            return f"test needs a VERDICT on every idea: missing {', '.join(unjudged)}"
    if target == "decide":
        tested = {n["fields"]["idea"] for n in board if n["kind"] in ("FAIL", "RESULT")}
        if not tested & {n["label"] for n in survivors(board)}:
            return "decide needs a FAIL or RESULT on at least one surviving idea"
    return None


def gaps(board, state):
    """Axis values no idea or taboo touches yet, then the pairs of values never combined."""
    cells = [parse_cell(n["fields"]["cell"], state["axes"]) for n in board
             if n["kind"] in ("IDEA", "TABOO") and n["fields"].get("cell")]
    lines = []
    for axis, values in state["axes"].items():
        empty = [v for v in values if not any(c.get(axis) == v for c in cells)]
        if empty:
            lines.append(f"{axis}: untouched {', '.join(empty)}")
    axes = list(state["axes"])
    for i, a in enumerate(axes):
        for b in axes[i + 1:]:
            for va in state["axes"][a]:
                for vb in state["axes"][b]:
                    if not any(c.get(a) == va and c.get(b) == vb for c in cells):
                        lines.append(f"{a}:{va},{b}:{vb}")
    return lines


def render(board, state):
    out = [f"PROBLEM {state['problem']}", f"PHASE {state['phase']}"]
    retired = struck_lenses(board)
    if retired:
        out.append(f"RETIRED LENSES {', '.join(sorted(retired))}")
    for kind in KINDS:
        rows = [n for n in board if n["kind"] == kind]
        if rows:
            out.append(f"## {kind}")
            out += [f"{n['label']}{' @' + n['by'] if n.get('by') else ''} {n['text']}" for n in rows]
    tested = {n["fields"]["idea"] for n in board if n["kind"] in ("FAIL", "RESULT")}
    untested = [n["label"] for n in survivors(board) if n["label"] not in tested]
    if untested:
        out.append(f"UNTESTED SURVIVORS {', '.join(untested)}")
    return "\n".join(out)


def init(home, args):
    axes = {}
    for spec in args.axis:
        name, _, values = spec.partition("=")
        axes[name.strip()] = [v.strip() for v in values.split(",") if v.strip()]
        if not name.strip() or not axes[name.strip()]:
            sys.exit(f"refused: axis must be name=v1,v2,...: got {spec!r}")
    if args.min_ideas < 2:
        sys.exit("refused: --min-ideas must be 2 or more")
    home.mkdir(parents=True, exist_ok=True)
    if read_state(home):
        sys.exit(f"refused: board exists in {home}: set DISCOVERY_DIR for a new run")
    run = uuid.uuid4().hex[:12]
    save_state(home, {"run": run, "problem": args.problem, "phase": "ideate", "axes": axes,
                      "min_ideas": args.min_ideas, "round_start": 0})
    log(home, run, cmd="init", axes=axes, min_ideas=args.min_ideas, outcome="ok")
    print(f"board {home} run {run} phase ideate axes {axes}")


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("init")
    p.add_argument("problem")
    p.add_argument("--axis", action="append", required=True, help="name=v1,v2,...")
    p.add_argument("--min-ideas", type=int, default=6)
    p = sub.add_parser("write")
    p.add_argument("kind", choices=KINDS)
    p.add_argument("text")
    p.add_argument("--by", default="")
    sub.add_parser("read")
    sub.add_parser("gaps")
    p = sub.add_parser("phase")
    p.add_argument("target", nargs="?", choices=PHASES)
    args = parser.parse_args()

    home = locate()
    if args.cmd == "init":
        return init(home, args)
    if not read_state(home):
        sys.exit(f"refused: no board in {home}: run `board.py init` first")
    with locked(home):
        state, board = read_state(home), notes(home)
        if args.cmd == "write":
            by = args.by.strip().lower()
            try:
                fields = parse(args.text)
                reason = refuse_write(args.kind, fields, by, board, state)
            except ValueError as err:
                reason = str(err)
            if reason:
                log(home, state["run"], cmd="write", kind=args.kind, by=by, outcome="refused", reason=reason)
                sys.exit(f"refused: {reason}")
            label = f"{KINDS[args.kind][0]}{sum(n['kind'] == args.kind for n in board) + 1}"
            with open(home / "board.jsonl", "a") as f:
                f.write(json.dumps({"label": label, "kind": args.kind, "by": by, "text": args.text,
                                    "fields": fields}) + "\n")
            log(home, state["run"], cmd="write", kind=args.kind, by=by, label=label, outcome="ok")
            print(f"{label} written")
        elif args.cmd == "read":
            print(render(board, state))
        elif args.cmd == "gaps":
            print("\n".join(gaps(board, state)) or "no gaps")
        elif args.target is None:
            print(state["phase"])
        else:
            reason = refuse_phase(args.target, board, state)
            if reason:
                log(home, state["run"], cmd="phase", source=state["phase"], target=args.target,
                    outcome="refused", reason=reason)
                sys.exit(f"refused: {reason}")
            log(home, state["run"], cmd="phase", source=state["phase"], target=args.target, outcome="ok")
            if args.target == "ideate":
                state["round_start"] = sum(n["kind"] == "IDEA" for n in board)
            state["phase"] = args.target
            save_state(home, state)
            print(f"phase {args.target}")


if __name__ == "__main__":
    main()
