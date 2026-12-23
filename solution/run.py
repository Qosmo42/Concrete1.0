"""Generate one prediction per row. Evaluator input and estimator input are separate."""
import argparse
import base64
import concurrent.futures
from contextlib import ExitStack
from decimal import Decimal
import json
from pathlib import Path
import subprocess
import sys
import threading
from charts import HEADER, load_charts, read_rows


def analyze(charts, jobs, method='concord4'):
    local = threading.local()
    workers = []

    def process(data):
        if data is None:
            return {'status': 'Missing'}
        if not hasattr(local, 'node'):
            local.node = subprocess.Popen(['node', str(Path(__file__).with_name('worker.mjs')), method],
                                          stdin=subprocess.PIPE, stdout=subprocess.PIPE)
            workers.append(local.node)
        proc = local.node
        proc.stdin.write(base64.b64encode(data) + b'\n')
        proc.stdin.flush()
        line = proc.stdout.readline()
        if not line:
            raise RuntimeError('Worker terminated without a result')
        return json.loads(line)

    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=jobs) as pool:
            for i, result in enumerate(pool.map(process, charts), 1):
                if i % 100 == 0 or i == len(charts):
                    print(f"{i}/{len(charts)}", file=sys.stderr, flush=True)
                yield result
    finally:
        for proc in workers:
            proc.stdin.close()
            proc.stdout.close()
            proc.wait()


def make_csv(rows, outputs, path, method='dan'):
    with Path(path).open('w', encoding='utf-8', newline='') as out:
        print(HEADER, file=out)
        for row, result in zip(rows, outputs, strict=True):
            if 'status' in result:
                cells = [result['status'], '', '']
            else:
                got = Decimal(str(result[method])).quantize(Decimal('0.0001'))
                if not got.is_finite():
                    raise ValueError("Non-finite prediction")
                diff = Decimal(row.expected) - got
                cells = [str(got), str(diff), str(abs(diff))]
            print(','.join((*row.original, *cells)), file=out)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('samples', type=Path)
    p.add_argument('out', type=Path)
    p.add_argument('--method', choices=['concord4','mixed'], default='concord4')
    p.add_argument('--jobs', type=int, default=4)
    p.add_argument('--diagnostics', type=Path, help='Optional temporary JSONL for ablation tests')
    args = p.parse_args()
    rows = read_rows(args.samples / 'data.csv')
    charts, stats = load_charts(args.samples, rows)
    print(stats, file=sys.stderr)
    outputs = []
    with ExitStack() as stack:
        diag = stack.enter_context(args.diagnostics.open('w')) if args.diagnostics else None
        for result in analyze(charts, args.jobs, args.method):
            if diag:
                print(json.dumps(result, separators=(',', ':')), file=diag, flush=True)
            outputs.append(result)
    make_csv(rows, outputs, args.out)
    errors = [r for r in outputs if 'status' in r]
    if errors:
        print(f"{len(errors)} non-numeric rows. Examples {errors[:3]}", file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    main()
