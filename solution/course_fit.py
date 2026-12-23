"""Train branch-specific course corrections on disjoint generated families."""
import argparse
from pathlib import Path
import hashlib
import json
import math
import numpy as np
from fit import PENALTIES, split, rmse

NAMES = ['bias','logDuration','logStar','starShift','density','chord','jack','variation',
         'score','level2','logDurationByLevel','starShiftByLevel']
EXTRA = ['holds','holdLoad','overlaps','release']


def fields(row,kind):
    t = math.log(min(720,max(180,row['span']))/150)
    s = math.log(row['observed'])
    ds = math.log(row['normalized']/row['observed'])
    level = row['score']/10
    features = [1,t,s,ds,math.log(max(1,row['nps'])),row['chord'],row['jack'],
                row['irregularity'],level,level**2,t*level,ds*level]
    if kind=='ln':
        features += [row['ratio'],row['holdLoad'],row['overlaps'],row['release']]
    return features


def solve(z,y,penalty):
    # Robust IRLS to limit influence of scope-boundary transitions on artificial songs.
    wt=np.ones(len(y))
    shrink=np.eye(z.shape[1])*penalty
    shrink[0,0]=0
    for _ in range(12):
        left=z.T*wt
        beta=np.linalg.solve(left@z+shrink,left@y)
        wt=np.minimum(1,0.25/np.maximum(np.abs(z@beta-y),1e-12))
    return beta


def train(path,kind):
    raw=path.read_bytes()
    rows=[json.loads(x) for x in raw.splitlines()]
    ids=sorted(set(r['id'] for r in rows))
    if not rows or any(r['kind']!=kind or ('ln' if r['ratio']>0.18 else 'rc')!=kind
                       or 'expected' in r or 'got' in r for r in rows):
        raise ValueError('Expected the synthetic course set')
    assert [(x['id'],x['count']) for x in rows]==[(i,j) for i in ids for j in (2,3,4)]
    assert ids==list(range(len(ids))) and len(ids)%160==0
    p=np.array([split(i['id']) for i in rows])
    train_mask = p=='train'
    x=np.array([fields(r,kind) for r in rows])
    y=np.array([r['reference']-r['score'] for r in rows])
    mu=x[train_mask].mean(axis=0)
    sd=np.maximum(x[train_mask].std(axis=0),1e-6)
    mu[0],sd[0]=0,1
    z=np.clip((x-mu)/sd,-3.,3.)
    choices={k:solve(z[train_mask],y[train_mask],k) for k in PENALTIES}
    def stats(beta,mask):
        estim=np.clip(z[mask]@beta,-0.5,0.5)
        return {'groups':int(mask.sum()//3),'n':int(mask.sum()),
                'before':rmse(y[mask]),'after':rmse(y[mask]-estim)}
    grid={k:stats(b,p=='validation')['after'] for k,b in choices.items()}
    best=min(grid,key=grid.get)
    beta=choices[best]
    report={'mode':kind,'sha256':hashlib.sha256(raw).hexdigest(),'n':len(rows),
            'nCoefficients':len(beta),'penalty':best,'validationGrid':grid}
    for name in ('train','validation','test'):
        report[name]=stats(beta,p==name)
    model={'mode':kind,'penalty':best,'fields':NAMES+(EXTRA if kind=='ln' else [])}
    for key,values in [('coef',beta),('mean',mu),('scale',sd)]:
        model[key]=np.round(values,12).tolist()
    return model,report


if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('root',type=Path)
    ap.add_argument('out',type=Path)
    args=ap.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    summary={}
    for kind in ('rc','ln'):
        model,report=train(args.root/(kind+'.jsonl'),kind)
        (args.out/(kind+'-course.json')).write_text(json.dumps(model,indent=2)+'\n')
        summary[kind]=report
    print(json.dumps(summary,indent=2))
