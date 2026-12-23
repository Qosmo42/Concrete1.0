"""Fit RC and LN separately to independent procedural *star* pairs.
No human difficulty value or benchmark output is an input to this script.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import numpy as np

BASE = ['constant', 'invNps', 'invNpsSq', 'invRows', 'logNps', 'logStar',
        'chord', 'jack', 'imbalance', 'irregularity', 'peak', 'ratio']
HOLDS = ['holdLoad', 'overlaps', 'release', 'loadByNps', 'overlapByNps']
PENALTIES = [0.01, 0.1, 1., 10., 100., 1000.]


def split(family_id):
    # Every consecutive block of eight groups contains the eight styles.
    block = (family_id // 8) % 20
    return 'train' if block < 14 else 'validation' if block < 17 else 'test'


def fields(row, kind):
    nps = max(1, row['nps'])
    inv = 1 / nps
    base = [1, inv, inv**2, 1/max(1,row['rowRate']), math.log(nps),
            math.log(row['observed']), row['chord'], row['jack'], row['imbalance'],
            row['irregularity'], row['peak'], row['ratio']]
    if kind=='ln':
        base += [row['holdLoad'], row['overlaps'], row['release'],
                 row['holdLoad']*inv, row['overlaps']*inv]
    # Zero intercept at the reference duration. A second-order term models
    # nonlinear note-count damping and the compression at very high strain.
    u = 150 / min(510, max(60, row['span'])) - 1
    return [v*u for v in base]+[v*u*u for v in base]


def fit(x, y, lam):
    scale = np.maximum(np.sqrt((x*x).mean(axis=0)), 1e-10)
    z = x / scale
    return np.linalg.solve(z.T@z + lam*np.eye(z.shape[1]), z.T@y)/scale


def rmse(a):
    return float(np.sqrt(np.mean(a*a)))


def train(path, kind):
    data = path.read_bytes()
    rows = [json.loads(x) for x in data.splitlines()]
    if not rows or any(r['kind']!=kind or ('ln' if r['ratio']>0.18 else 'rc')!=kind
                       or 'expected' in r or 'got' in r for r in rows):
        raise ValueError('Expected the synthetic mode-specific file')
    ids = sorted(set(r['id'] for r in rows))
    assert ids == list(range(len(ids))) and len(ids)%160==0
    assert [(r['id'],r['count']) for r in rows]==[(i,c) for i in ids for c in (2,4,7,11,17)]
    x = np.asarray([fields(r,kind) for r in rows])
    src = np.array([r['observed'] for r in rows])
    ref = np.array([r['reference'] for r in rows])
    y = np.log(ref/src)
    partition = np.array([split(r['id']) for r in rows])
    tr,va,te = (partition==name for name in ['train','validation','test'])
    def loss(coef, which):
        corrected = src[which]*np.exp(np.clip(x[which]@coef,-0.25,0.25))
        return rmse(corrected-ref[which])
    candidates = {k:fit(x[tr],y[tr],k) for k in PENALTIES}
    best = min(PENALTIES, key=lambda k:loss(candidates[k],va))
    coef = candidates[best]  # never refit on test or validation
    report = {'mode':kind,'sha256':hashlib.sha256(data).hexdigest(),
              'families':len(ids),'n':len(rows),'lambda':best,
              'nCoefficients':len(coef),
              'validationGrid':{str(k):loss(candidates[k],va) for k in PENALTIES}}
    for name, mask in [('train',tr),('validation',va),('test',te)]:
        report[name] = {'groups':int(mask.sum()//5),'n':int(mask.sum()),
                        'rawStarRMSE':rmse(src[mask]-ref[mask]),
                        'normalizedStarRMSE':loss(coef,mask)}
    keys = BASE + (HOLDS if kind=='ln' else [])
    model = {'mode':kind,'keys':keys,'referenceSeconds':150,'penalty':best,
             'coef':np.round(coef,12).tolist()}
    return model,report


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('root',type=Path)
    ap.add_argument('out',type=Path)
    args=ap.parse_args()
    args.out.mkdir(exist_ok=True,parents=True)
    summary={}
    for kind in ['rc','ln']:
        model,report=train(args.root/(kind+'.jsonl'),kind)
        (args.out/(kind+'.json')).write_text(json.dumps(model,indent=2)+'\n')
        summary[kind]=report
    print(json.dumps(summary,indent=2))


if __name__=='__main__':
    main()
