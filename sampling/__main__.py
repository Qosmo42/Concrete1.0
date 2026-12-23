import argparse
import json
import sys
from collections import Counter
from pathlib import Path

from .planner import POLICIES, generate


def main():
    parser = argparse.ArgumentParser(description="Sample graph-grounded QA in JSONL format.")
    parser.add_argument("--graph", type=Path, default=Path(__file__).with_name("example.json"))
    parser.add_argument("--difficulty", choices=[*POLICIES, "all"], default="all")
    parser.add_argument("--limit", type=int, default=12, help="maximum questions per difficulty")
    parser.add_argument("--seed", type=int, default=13)
    parser.add_argument("--output", type=Path, help="write JSONL here (default: stdout)")
    args = parser.parse_args()
    if args.output and args.graph.resolve() == args.output.resolve():
        parser.error("Output must differ from the input graph")
    try:
        data = json.loads(args.graph.read_text(encoding="utf-8"))
        rows = generate(data, args.difficulty, args.limit, args.seed)
        if not rows:
            parser.error("No valid proof found. Check quality, branching and evidence constraints.")
        output = "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows)
        if args.output:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(output, encoding="utf-8")
        else:
            sys.stdout.write(output)
    except (ValueError, KeyError, TypeError, OSError) as exc:
        parser.error(str(exc))
    counts = Counter(row["difficulty"] for row in rows)
    levels = POLICIES if args.difficulty == "all" else [args.difficulty]
    print(" ".join(f"{level}={counts[level]}" for level in levels), file=sys.stderr)


if __name__ == "__main__":
    main()
