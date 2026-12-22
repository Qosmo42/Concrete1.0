"""Portable CPU inference. Raw input is a list of Day 6 feature dictionaries."""
import json
import numpy as np
from pathlib import Path
from features import engineer

ROOT=Path(__file__).resolve().parent
NAMES=json.loads((ROOT/'day6_data/schema.json').read_text())['features']


def forecast(rows):
    x=np.array([[float(r[k]) for k in NAMES]+list(engineer(r).values()) for r in rows])
    with np.load(ROOT/'day7_results/physics.npz') as m:
        z=(x-m['mean'])/m['std']
        for i in range(3):
            z=z@m[f'w{i}'].T+m[f'b{i}']
            if i<2:
                z=np.maximum(z,0)
    return z/100


if __name__=='__main__':
    import csv
    with (ROOT/'day6_data/validation.csv').open() as f:
        rows=list(csv.DictReader(f))
    pred=forecast(rows)
    np.testing.assert_allclose(pred,np.load(ROOT/'day7_results/MLP physics.npy'),atol=1e-6)
    base=np.mean(np.linalg.norm(pred-np.array([[float(r['x_m']),float(r['y_m'])] for r in rows]),axis=1))
    print('Reloaded all validation predictions. Mean mm:',1000*base)
    rng=np.random.default_rng(42)
    y=np.array([[float(r['x_m']),float(r['y_m'])] for r in rows])
    with (ROOT/'day7_results/sensitivity.csv').open('w',newline='') as f:
        out=csv.writer(f)
        out.writerow(['shuffled','extra_error_mm'])
        for k in ['gravity','friction','elasticity','time_s']:
            errors=[]
            for _ in range(5):
                if k=='time_s':
                    perm=np.concatenate([rng.permutation(np.arange(i,i+20)) for i in range(0,len(rows),20)])
                else:
                    perm=np.repeat(rng.permutation(len(rows)//20)*20,20)
                modified=[dict(r,**{k:rows[j][k]}) for r,j in zip(rows,perm)]
                errors.append(np.linalg.norm(forecast(modified)-y,axis=1).mean())
            out.writerow([k,1000*(np.mean(errors)-base)])
