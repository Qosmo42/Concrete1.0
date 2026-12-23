"""Offline evaluation. Run from repository root with Python 3.10+."""
import csv
import json
import random
import re
from itertools import combinations
from pathlib import Path
from statistics import mean
from skills.discovery.scripts.frontier import search, pareto, area

ROOT = Path(__file__).parent / 'study'
METHODS = ('random', 'hill', 'hill_unseen', 'archive_repeat', 'archive')


def tasks():
    for line in (ROOT / 'task.txt').read_text().splitlines()[1:]:
        key, _, budget = line.split(':')[0].split()
        rows = {k: tuple(map(int, (a, b, c))) for k, a, b, c in
                re.findall(r'([A-Z])\((\d+),(\d+),(\d+)\)', line)}
        valid = {}
        for combo in combinations(rows, 3):
            cost, x, y = map(sum, zip(*(rows[k] for k in combo)))
            if cost <= int(budget):
                valid[''.join(combo)] = (x, y)
        yield key, valid


def pilot():
    for run in range(1, 7):
        arm = 'control' if run in (1, 4, 5) else 'discovery'
        data = json.loads((ROOT / 'raw' / f'p{run}.json').read_text())
        for key, valid in tasks():
            offered = data.get(key, [])[:5]
            points = [valid[k] for s in offered if isinstance(s, str)
                      and (k := ''.join(sorted(s))) in valid]
            yield (arm, run, key, area(points) / area(valid.values()),
                   len(set(points).intersection(pareto(valid.values()))),
                   len(offered) - len(points), 5 - len(offered))


def generated_rows(domain, seed):
    rng = random.Random(seed)
    if domain == 'projects':
        rows = [(rng.randint(2, 8), rng.randint(1, 20), rng.randint(1, 20))
                for _ in range(12)]
    else:
        rows = [(1, rng.randint(1, 255), rng.randint(1, 255)) for _ in range(12)]

    return rows


def instance(domain, seed):
    rows = generated_rows(domain, seed)

    def evaluate(mask):
        cost = a = b = 0
        for i, (w, x, y) in enumerate(rows):
            if mask & (1 << i):
                cost += w
                if domain == 'projects':
                    a += x
                    b += y
                else:
                    a |= x
                    b |= y
        if domain == 'projects':
            return (a, b) if cost <= 24 else None
        return (a.bit_count(), b.bit_count()) if cost <= 3 else None
    return evaluate


def trials(seeds=range(60), methods=METHODS):
    for domain in ('projects', 'facilities'):
        for seed in seeds:
            evaluate = instance(domain, seed)
            all_points = [p for i in range(4096) if (p := evaluate(i)) is not None]
            optimal = area(all_points)
            best = max(map(sum, all_points))
            for method in methods:
                trace = search(evaluate, 12, 64, seed, method)
                pts = [p for _, p in trace if p is not None]
                yield (domain, seed, method, area(pts)/optimal, max(map(sum, pts))/best,
                       len(set(m for m, _ in trace)))


def interval(delta):
    rng = random.Random(42)
    values = sorted(sum(rng.choices(delta, k=len(delta))) / len(delta) for _ in range(5000))
    return [round(100*x, 2) for x in (mean(delta), values[124], values[4874])]


def report():
    responses = list(pilot())
    results = list(trials())
    for name, fields, rows in [
        ('agents', 'arm run case coverage frontier invalid missing', responses),
        ('search', 'domain seed method coverage best_sum unique', results)
    ]:
        with (ROOT / (name + '.csv')).open('w', newline='') as f:
            writer = csv.writer(f, lineterminator='\n')
            writer.writerow(fields.split())
            writer.writerows(rows)
    for arm in ('control', 'discovery'):
        rows = [r for r in responses if r[0] == arm]
        print(arm, 'coverage, frontier, invalid, missing',
              round(mean(r[3] for r in rows), 5), *[sum(r[i] for r in rows) for i in (4,5,6)])
    for domain in ('projects', 'facilities'):
        for m in METHODS:
            rows = [r for r in results if r[0] == domain and r[2] == m]
            archive = [r for r in results if r[0] == domain and r[2] == 'archive']
            diff = [a[3]-b[3] for a,b in zip(archive, rows)]
            print(domain, m, *(round(mean(r[i] for r in rows), 5) for i in (3,4,5)),
                  'archive delta pp [mean, low, high]', interval(diff),
                  'W/T/L', sum(d>0 for d in diff), diff.count(0), sum(d<0 for d in diff))


if __name__ == '__main__':
    report()
