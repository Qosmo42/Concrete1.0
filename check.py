"""Offline checks for Dual 1.0. No downloads, chart access or model fitting."""
import json
from math import isclose, sqrt

from fetch_sources import ROOT, FROZEN, check_snapshot


def require(ok, label):
    if not ok:
        raise ValueError(label)


def main():
    check_snapshot()
    data = json.loads((ROOT / 'metrics.json').read_text(encoding='utf-8'))
    pins = json.loads((ROOT / 'sources/inputs.sha256.json').read_text(encoding='utf-8'))
    require(len(pins) == 185, 'Unexpected dependency inventory')
    for mode in ('rc', 'ln'):
        split = data['syntheticSplits'][mode]
        for task in ('synth', 'course_pairs', 'stability'):
            rows = split[task]
            require(rows['n'] == rows['nTrain'] + rows['nValidation'] + rows['nTest'], task)
            require(f'training/{task}/{mode}.jsonl' in FROZEN['syntheticInputs'], task)
        counts = [sum(v[k] for v in split.values()) for k in ('nTrain', 'nValidation', 'nTest')]
        require(counts == [3584, 768, 768], mode)
        for suffix in ('', '-course', '-stability'):
            path = ROOT / 'solution/models' / f'{mode}{suffix}.json'
            require(json.loads(path.read_text())['mode'] == mode, path.name)

    for scope, pin, expected in [('main', 'base', 1397), ('transfer', 'other', 1686)]:
        run = data[scope]
        require(run['commit'] == FROZEN[pin], scope)
        for model in ('Dual', 'Mixed'):
            rc, ln, total = (run['scopes'][s][model] for s in ('RC', 'LN', 'ALL'))
            for row in (rc, ln, total):
                require(row['totalRows'] == row['validRows'] == sum(row['bandCounts'].values()), scope)
                require(abs(row['rmseUnrounded'] - row['rmse']) <= 0.00005, model)
            require(rc['totalRows'] + ln['totalRows'] == total['totalRows'] == expected, scope)
            pooled = sqrt(sum(r['validRows'] * r['rmseUnrounded'] ** 2 for r in (rc, ln)) / expected)
            require(isclose(pooled, total['rmseUnrounded'], abs_tol=1e-10), model)
        print(f"{scope}: n={expected}, Dual RMSE={run['scopes']['ALL']['Dual']['rmse']:.4f}")

    screen = data['transfer']['screenedAgainstMain']
    require(screen['LN'] == {'charts': 0, 'rmse': None}, 'No screened LN estimate')
    require((screen['RC']['charts'], screen['RC']['groups']) == (117, 37), 'Screened RC coverage')
    reached = data['main']['scopes']['ALL']['Dual']['rmseUnrounded'] <= data['rmseTarget']
    require(reached == data['targetReached'], 'Target flag')
    print(f"Checked {len(FROZEN['sha256'])} frozen files and aggregate statistics.")


if __name__ == '__main__':
    main()
