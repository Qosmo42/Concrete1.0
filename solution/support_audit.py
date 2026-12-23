"""Report only aggregate training-overlap indicators; do not affect predictions."""
from pathlib import Path
import argparse
import json
from charts import read_rows, load_charts
from run import analyze

def summarize(rows, charts, jobs):
    results=list(analyze(charts,jobs,'audit'))
    if any('status' in x for x in results):
        raise RuntimeError('Audit failure')
    def stats(mask):
        keep=[x for x,yes in zip(results,mask,strict=True) if yes]
        return dict(n=len(keep),**{k:sum(bool(x.get(k)) for x in keep) for k in ('eligible','sameFeatures','nearFeatures')})
    return stats

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('samples',type=Path)
    ap.add_argument('--groups',type=Path)
    ap.add_argument('--jobs',type=int,default=5)
    args=ap.parse_args()
    rows=read_rows(args.samples/'data.csv')
    charts,_=load_charts(args.samples,rows)
    stats=summarize(rows,charts,args.jobs)
    out={'all':stats([True]*len(rows))}
    if args.groups:
        overlaps=json.loads(args.groups.read_text())['exclude']
        out['disjoint']=stats([not reasons for reasons in overlaps])
        out['newLayout']=stats(['layout' not in reasons for reasons in overlaps])
    print(json.dumps(out,indent=2))
