"""Paired, same-scope estimates and cluster bootstrap. No fitting takes place."""
import argparse
from decimal import Decimal
import json
from pathlib import Path
import numpy as np
from charts import read_rows


def outputs(rows, path):
    got=read_rows(path)
    values=[]
    for orig,pred in zip(rows,got,strict=True):
        if orig.original!=pred.original:
            raise ValueError('Metadata mismatch')
        if pred.got.split(':')[0] in {'Invalid','Missing','Failed'}:
            if pred.delta or pred.absolute:
                raise ValueError('Error row should have empty deltas')
            values.append(float('nan'))
            continue
        raw=Decimal(pred.got)
        err=Decimal(orig.expected)-raw
        # Koishi stores unrounded JS arithmetic (up to 3.2e-15 drift).
        if (not raw.is_finite() or abs(Decimal(pred.delta)-err)>Decimal('1e-12')
                or abs(Decimal(pred.absolute)-abs(err))>Decimal('1e-12')):
            raise ValueError(f'Invalid signed or absolute error in {path}')
        values.append(float(raw))
    return np.array(values)


def metrics(a):
    return {'rmse':float(np.mean(a*a)**0.5), 'mae':float(np.abs(a).mean()),
            'bias':float(a.mean()),'p90':float(np.quantile(np.abs(a),0.9)),
            'bands':np.bincount(np.digitize(np.round(abs(a),10),[0.2,0.5,1],right=True),minlength=4).tolist()}


def paired(y,baseline,new,selected,clusters,boot=False):
    mask=selected & np.isfinite(baseline) & np.isfinite(new)
    result={'n':int(mask.sum()),'requested':int(selected.sum())}
    if not result['n']:
        return result
    base_err=(y-baseline)[mask]
    new_err=(y-new)[mask]
    result['baseline']=metrics(base_err)
    result['candidate']=metrics(new_err)
    result['difference']=result['candidate']['rmse']-result['baseline']['rmse']
    _,idx=np.unique(clusters[mask],return_inverse=True)
    totals=np.bincount(idx)
    result['clusters']=totals.size
    if boot and totals.size>=2:
        a=np.bincount(idx,weights=base_err**2)
        b=np.bincount(idx,weights=new_err**2)
        rng=np.random.default_rng(20261220)
        diffs=[]
        for _ in range(40):
            sample=rng.integers(0,len(totals),size=(250,len(totals)))
            size=totals[sample].sum(axis=1)
            diffs.extend(np.sqrt(b[sample].sum(axis=1)/size)-np.sqrt(a[sample].sum(axis=1)/size))
        result['ci95']=np.quantile(diffs,[0.025,0.975]).tolist()
    return result


def compare(samples, baseline, candidate, groups, other, other_algorithms=None, diagnostics=None):
    rows=read_rows(samples/'data.csv')
    b=outputs(rows,baseline)
    c=outputs(rows,candidate)
    if not np.isfinite(b).all() or not np.isfinite(c).all():
        raise ValueError('Full-coverage comparison requires a value on every row')
    y=np.array([float(r.expected) for r in rows])
    labels=np.array([r.pattern.casefold().strip() for r in rows])
    ln=labels=='ln'
    clusters=np.array(groups['otherClusters' if other else 'baseClusters'])
    if len(rows)!=len(clusters):
        raise ValueError('Rebuild the overlap manifest')
    populations={'full':np.ones(len(rows),dtype=bool)}
    if other:
        pops=groups['exclude']
        populations.update(newLayout=np.array(['layout' not in reasons for reasons in pops]),
                           disjoint=np.array([not reasons for reasons in pops]))
    scopes={'RC':~ln,'LN':ln,'ALL':populations['full']}
    out={}
    for name,keep in populations.items():
        out[name]={mode:paired(y,b,c,keep & m,clusters,True) for mode,m in scopes.items()}
    out['patterns']={pat:paired(y,b,c,labels==pat,clusters) for pat in sorted(set(labels))}
    out['rcBands']={label:paired(y,b,c,(~ln)&t,clusters) for label,t in
                    [('below11',y<11),('11to17',(y>=11)&(y<17)),('from17',y>=17)]}
    if other_algorithms:
        others={p.stem:outputs(rows,p) for p in sorted(other_algorithms.glob('*.csv'))}
        out['pairedByAlgorithm']={name:paired(y,values,c,~ln,clusters) for name,values in others.items()}
        common=np.all(np.isfinite(list(others.values())),axis=0)
        out['common']={name:paired(y,values,c,common,clusters) for name,values in others.items()}
    if diagnostics:
        fields=[json.loads(line) for line in diagnostics.read_text().splitlines()]
        if len(fields)!=len(rows) or not np.allclose([x['dan'] for x in fields],c,rtol=0,atol=0.000051):
            raise ValueError('Diagnostics do not match this run')
        ln_gate=np.array([r['kind']=='ln' for r in fields])
        out['routing']={'rc_to_ln':int(np.sum(ln_gate & ~ln)),'ln_to_rc':int(np.sum(~ln_gate & ln)),
                        'koishiAvailable':sum(x.get('k') is not None for x in fields)}
        for col in ['noKoishi','noCourse','unfused']:
            if col in fields[0]:
                values=np.array([round(x[col],4) for x in fields])
                out[col]={name:{mode:paired(y,b,values,s & m,clusters) for mode,m in scopes.items()}
                          for name,s in populations.items()}
    return out


if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('samples',type=Path)
    ap.add_argument('baseline',type=Path)
    ap.add_argument('candidate',type=Path)
    ap.add_argument('groups',type=Path)
    ap.add_argument('--other',action='store_true')
    ap.add_argument('--other-algorithms',type=Path)
    ap.add_argument('--diagnostics',type=Path)
    args=ap.parse_args()
    args.groups=json.loads(args.groups.read_text())
    print(json.dumps(compare(**vars(args)),indent=2))
