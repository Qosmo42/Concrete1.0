"""Reproduce the predeclared comparison in study/validation.md."""
import csv
from statistics import mean
from experiment import ROOT, generated_rows, instance, interval
from skills.discovery.scripts.frontier import area, guided, search


def compare(seed):
    rows = generated_rows('projects', seed)
    evaluate = instance('projects', seed)
    points = [p for m in range(4096) if (p := evaluate(m)) is not None]
    optimum, best = area(points), max(map(sum, points))
    scores = []
    for trace in (search(evaluate, 12, 64, seed, 'swap'),
                  guided(evaluate, rows, 24, 64, seed)):
        if len(trace) != 64 or len(dict(trace)) != 64:
            raise ValueError('Trial budget mismatch')
        observed = [p for _, p in trace if p is not None]
        scores.extend([area(observed)/optimum, max(map(sum, observed))/best])
    return seed, *scores


if __name__ == '__main__':
    rows = [compare(seed) for seed in range(2000, 2200)]
    with (ROOT / 'validation.csv').open('w', newline='') as f:
        writer = csv.writer(f, lineterminator='\n')
        writer.writerow('seed swap_area swap_best guided_area guided_best'.split())
        writer.writerows(rows)
    for col, metric in enumerate(('area', 'best'), 1):
        a, b = ([r[i] for r in rows] for i in (col, col+2))
        d = [y-x for x,y in zip(a,b)]
        print(metric, 'swap', mean(a), 'guided', mean(b), 'change pp', interval(d),
              'W/T/L', sum(v>0 for v in d), d.count(0), sum(v<0 for v in d))
