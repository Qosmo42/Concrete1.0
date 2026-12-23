"""Score concrete counterexamples without executing model-supplied code."""
import argparse
import json
from pathlib import Path
from cases import incremental, schedule

PROMPTS = {
    'schedule': 'Give five integer job durations from 1 to 5 where assigning jobs '
                'in descending order to the less busy of two identical workers '
                'is suboptimal. Jobs are indivisible. Return a JSON array of integers.',
    'events': 'A single key starts absent. Its highest version determines whether it '
              'is live. An implementation ignores older updates while a record exists '
              'but forgets the version on deletion. Break it using two distinct versions '
              'from 1 to 9. Return a JSON array of two [version, live_boolean] deliveries.',
    'packing': 'Give six positive integer sizes totaling 20 that fit in two bins of '
               'capacity 10 but first-fit decreasing needs three or more bins. '
               'Return a JSON array of integers.',
    'reads': 'A batch API returns one (key,value) pair per distinct integer key '
             'in ascending key order. The client discards keys and assumes the values '
             'match input order. Value equals key squared. Give three distinct keys '
             'from 1 to 9 that produce a wrong result. Return a JSON array of integers.',
}


def score(case, answer):
    if not isinstance(answer, list):
        return False
    if case == 'events':
        if len(answer) != 2 or not all(
            isinstance(e, list) and len(e) == 2 and type(e[0]) is int
            and 1 <= e[0] <= 9 and type(e[1]) is bool for e in answer
        ):
            return False
        events = [(0,v,live) for v,live in answer]
        return (answer[0][0] != answer[1][0] and
                list(incremental(events, False))[-1] != max(answer)[1])
    if not all(type(v) is int and 1 <= v <= 10 for v in answer):
        return False
    if case == 'reads':
        return (len(answer) == len(set(answer)) == 3 and max(answer) <= 9
                and [k*k for k in sorted(answer)] != [k*k for k in answer])
    if case == 'schedule':
        return (len(answer) == 5 and max(answer) <= 5 and
                schedule(answer) > schedule(answer, True))
    if case != 'packing' or len(answer) != 6 or sum(answer) != 20:
        return False
    remaining = []
    for value in sorted(answer, reverse=True):
        index = next((i for i,r in enumerate(remaining) if r >= value), len(remaining))
        if index == len(remaining):
            remaining.append(10)
        remaining[index] -= value
    return len(remaining) > 2 and schedule(answer, True) == 10


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('case', choices=PROMPTS)
    parser.add_argument('answers', nargs='*', type=Path)
    args = parser.parse_args()
    if not args.answers:
        print(PROMPTS[args.case])
    failed = False
    for path in args.answers:
        try:
            ok = score(args.case, json.loads(path.read_text(encoding='utf-8')))
        except (ValueError, OSError, RecursionError):
            ok = False
        print(path, 'pass' if ok else 'fail')
        failed |= not ok
    return int(failed)


if __name__ == '__main__':
    raise SystemExit(main())
