"""Apply the frozen calibration to a new 4K chart. Read file contents only."""
from pathlib import Path
import argparse
import json
import math

import trees
from dual import fuse
from run import analyze


def combine(f, value):
    if 'status' in f:
        raise ValueError(f['status'])
    if f['kind'] == 'rc' and value is None:
        # Outside the tree model's support (e.g. very short charts).
        estimate = f['dan']
    else:
        estimate = fuse(f, value)
    if not math.isfinite(estimate):
        raise ValueError('Non-finite Dan')
    return {'kind': f['kind'], 'dan': estimate, 'k': f.get('k'),
            'concord': f['dan'], 'isortree': value}


def predict(raw):
    result, = analyze([raw], 1)
    if 'status' in result:
        raise ValueError(result['status'])
    chart = trees.parse(raw.decode('utf-8-sig', 'replace'))
    tree = trees.predict(trees.create(), chart) if chart.is_supported_rice_hybrid else None
    return combine(result, tree)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('chart', type=Path)
    args = parser.parse_args()
    out = predict(args.chart.read_bytes())
    print(json.dumps({'branch': out['kind'], 'Concord4': round(out['concord'], 4),
                      'Dual': round(out['dan'], 4)}))
