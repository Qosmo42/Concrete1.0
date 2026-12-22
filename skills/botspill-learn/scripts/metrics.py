"""One private observation in, one labelled record out. No network access."""
import csv, json, math, argparse
from datetime import datetime
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('csv',type=Path)
args=p.parse_args()
def stamp(value):
    t=datetime.fromisoformat(value.replace('Z','+00:00'))
    if t.utcoffset() is None:raise ValueError('Include timezone offsets.')
    return t
def number(value):
    if not value or value.strip().lower() in ('unknown','n/a','na'):return None
    n=float(value)
    if n<0 or not math.isfinite(n):raise ValueError('Use observed nonnegative values or blanks.')
    return n
def rate(n,d,scale=1000):
    return round(n*scale/d,4) if n is not None and d else None
seen=set()
out=[]
with args.csv.open(encoding='utf-8-sig',newline='') as fh:
    for row in csv.DictReader(fh):
        dt=stamp(row['observed'])-stamp(row['published'])
        k=(row['permalink'],stamp(row['observed']))
        if not k[0] or k in seen or dt.total_seconds()<0:raise ValueError('Check permalink, duplicate record or observation time.')
        seen.add(k)
        x={key:number(row[key]) for key in ('views','reach','nonfollower_reach','attributed_follows','shares','saves','meaningful_comments','delivered_resources','duration_sec','avg_watch_sec','early_hold_pct','completion_pct')}
        if any((x[k] or 0)>100 for k in ['early_hold_pct','completion_pct']):raise ValueError('Percentages must be between zero and 100.')
        reach=x['reach']
        non=x['nonfollower_reach']
        if non is not None and reach is not None and non>reach:raise ValueError('Check unique non-follower reach.')
        key='nonfollower_reach' if non is not None else 'reach'
        out.append(dict(permalink=k[0],observed=row['observed'],age_hours=round(dt.total_seconds()/3600,2),source=row['source'],observations=x,follow_denominator=key if x[key] is not None else None,follows_per_1000=rate(x['attributed_follows'],x[key]),shares_per_1000_reached=rate(x['shares'],reach),saves_per_1000_reached=rate(x['saves'],reach),watch_ratio=rate(x['avg_watch_sec'],x['duration_sec'],1)))
print(json.dumps(out,indent=2))
