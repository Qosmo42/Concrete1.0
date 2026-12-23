"""Score a local benchmark manifest using the same event-only Dual estimator as predict.py."""
import argparse
import concurrent.futures
import multiprocessing
from pathlib import Path
import sys

from charts import load_charts, read_rows
from predict import combine
from run import analyze, make_csv
import trees


def initialize():
    global model
    model = trees.create()


def tree_value(raw):
    if raw is None:
        return None
    chart = trees.parse(raw.decode('utf-8-sig', 'replace'))
    if chart.is_supported_rice_hybrid:
        return trees.predict(model, chart)
    return None


def score(data, jobs):
    # Each worker gets file bytes, never the lookup key or human annotations.
    count = max(1, (jobs + 1) // 2)
    with concurrent.futures.ProcessPoolExecutor(
        max_workers=count, initializer=initialize,
        mp_context=multiprocessing.get_context('spawn')
    ) as pool:
        expert = pool.map(tree_value, data, chunksize=2)
        values = analyze(data, max(1, jobs-count))
        for f, branch in zip(values, expert, strict=True):
            yield f if 'status' in f else combine(f, branch)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('samples', type=Path)
    p.add_argument('output', type=Path)
    p.add_argument('--jobs', type=int, default=6)
    args = p.parse_args()
    if args.jobs < 2:
        p.error('Pass at least two jobs')
    if args.output.exists():
        p.error('Choose a new output file')
    rows = read_rows(args.samples/'data.csv')
    raw, checks = load_charts(args.samples, rows)
    print(checks, file=sys.stderr)
    predictions = list(score(raw, args.jobs))
    make_csv(rows, predictions, args.output)
    bad = sum('status' in item for item in predictions)
    print(f'{len(rows)-bad}/{len(rows)} numeric predictions')
    if bad:
        raise SystemExit('Incomplete coverage. Review error markers before submitting.')


if __name__ == '__main__':
    main()
