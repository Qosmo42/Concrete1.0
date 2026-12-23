"""Compare JSON submissions. No model calls or execution of proposed code."""
import argparse
import json
from pathlib import Path

CASES = {
    "packing": (10, [6, 5, 3, 2, 2, 2]),
    "cutting": (12, [7, 6, 5, 4, 4, 4, 3, 3]),
    "batching": (15, [9, 8, 8, 7, 6, 5, 5, 4, 4, 4]),
}


def prompt(case):
    cap, items = CASES[case]
    return (f"Pack items {json.dumps(items, separators=(',', ':'))} into minimum bins "
            f"capacity {cap}. Return JSON only with bins (arrays of item values) "
            "and mechanisms (array of brief distinct approaches).")


def score(case, answer):
    cap, items = CASES[case]
    if not isinstance(answer, dict):
        raise ValueError("Expected object")
    bins = answer.get("bins")
    if not isinstance(bins, list) or not bins:
        raise ValueError("Missing bins")
    for group in bins:
        if not isinstance(group, list) or not group or any(type(x) is not int for x in group):
            raise ValueError("Expected nonempty integer arrays")
        if sum(group) > cap:
            raise ValueError("Capacity exceeded")
    if sorted(x for group in bins for x in group) != sorted(items):
        raise ValueError("Items changed")
    methods = answer.get("mechanisms")
    if not isinstance(methods, list) or not methods or not all(
        isinstance(m, str) and m.strip() for m in methods
    ):
        raise ValueError("Missing methods")
    bound = (sum(items) + cap - 1) // cap
    return dict(valid=True, bins=len(bins), lower_bound=bound,
                proven_optimal=len(bins) == bound, stated_methods=len(methods))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("case", choices=CASES)
    parser.add_argument("files", nargs="*", type=Path)
    args = parser.parse_args()
    if not args.files:
        print(prompt(args.case))
    failed = False
    for path in args.files:
        try:
            result = score(args.case, json.loads(path.read_text(encoding="utf-8")))
        except (ValueError, OSError) as exc:
            result = dict(valid=False, error=str(exc))
            failed = True
        print(path, json.dumps(result))
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
