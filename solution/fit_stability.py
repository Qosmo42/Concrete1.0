"""Train a smoothness gate for each synthetic mode without human Dan labels."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import numpy as np
from fit import PENALTIES, split, rmse


def curvature(y):
    return y[:, 1] - 0.5 * (y[:, 0] + y[:, 2])


def train(path, mode):
    raw = path.read_bytes()
    rows = [json.loads(line) for line in raw.splitlines()]
    if not rows or any(row['kind'] != mode or set(row) !=
                       {'kind', 'id', 'style', 'view', 'a', 'b', 'x'} for row in rows):
        raise ValueError('Expected one procedural stability set')
    n, rem = divmod(len(rows), 3)
    if rem or n % 160 or [(x['id'], x['view']) for x in rows] != [
            (i, j) for i in range(n) for j in (-1, 0, 1)]:
        raise ValueError('Incomplete synthetic families')
    x = np.array([r['x'] for r in rows]).reshape(n, 3, -1)
    a = np.array([r['a'] for r in rows]).reshape(n, 3)
    b = np.array([r['b'] for r in rows]).reshape(n, 3)
    parts = np.array([split(i) for i in range(n)])
    design = curvature((a-b)[..., None] * x)
    target = -curvature(0.5 * (a+b))
    X, y = design[parts == 'train'], target[parts == 'train']
    ridge = np.eye(x.shape[-1])
    choices = {str(k): np.linalg.solve(X.T @ X + k * ridge, X.T @ y) for k in PENALTIES}
    choices['fixed'] = np.zeros(x.shape[-1])

    def results(beta, subset):
        mask = parts == subset
        w = np.clip(0.5 + x[mask] @ beta, 0.2, 0.8)
        return {'groups': int(mask.sum()), 'n': 3 * int(mask.sum()),
                'before': rmse(target[mask]), 'after': rmse(curvature(
                    b[mask] + w * (a[mask]-b[mask]))), 'meanWeightA': float(w.mean())}

    grid = {k: results(beta, 'validation')['after'] for k, beta in choices.items()}
    key = min(grid, key=grid.get)
    beta = np.round(choices[key], 12)
    model = {'mode': mode, 'penalty': key, 'beta': beta.tolist()}
    report = {'mode': mode, 'sha256': sha256(raw).hexdigest(), 'n': len(rows),
              'nCoefficients': len(beta), 'penalty': key, 'validationGrid': grid}
    for part in ('train', 'validation', 'test'):
        report[part] = results(beta, part)
    return model, report


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('root', type=Path)
    parser.add_argument('out', type=Path)
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    reports = {}
    for mode in ('rc', 'ln'):
        model, reports[mode] = train(args.root / (mode + '.jsonl'), mode)
        (args.out / (mode + '-stability.json')).write_text(json.dumps(model, indent=2)+'\n')
    print(json.dumps(reports, indent=2))
