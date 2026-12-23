"""Evaluation-only overlap checks. No labels are used to compute groups or masks."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import struct
import unicodedata

from charts import load_charts, read_rows

# A lane permutation that mirrors the chart. A high nibble marks held lanes.
def mirror(byte):
    return sum(((byte>>k)&1) << (3-k%4+4*(k//4)) for k in range(8))


MIRROR = bytes(map(mirror,range(256)))


def normalize(s):
    s = unicodedata.normalize('NFKC', s).casefold()
    s = re.sub(r'\s*[\[(]?(?:rate\s*)?(?:x\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*x)[\])]?$','',s)
    return ''.join(x for x in s if x.isalnum())


def digest(data):
    return hashlib.sha256(data).hexdigest()


def characteristics(row, raw):
    text = raw.decode('utf-8-sig',errors='replace')
    objs = text.split('[HitObjects]',1)
    if len(objs)!=2:
        raise ValueError('No hit objects')
    md = dict(re.findall(r'(?m)^(Artist|Title|BeatmapID|BeatmapSetID)\s*:(.*)$',objs[0]))
    ids = {int(s) for s in (row.bid, md.get('BeatmapID','')) if s.strip().isdigit() and int(s)>0}
    artist, title = [normalize(md.get(k,'')) for k in ('Artist','Title')]
    name = normalize(row.name)
    tags = [('bid',n) for n in ids]
    if name: tags.append(('name',name))
    if title: tags.append(('song',artist,title))
    seq = []
    for line in objs[1].splitlines():
        cells = line.strip().split(',')
        if not cells[0] or len(cells)<5:
            continue
        col = max(0,min(3,int(float(cells[0]))//128))
        head = int(float(cells[2]))
        tail = int(float(cells[5].split(':')[0])) if int(cells[3])&128 else head
        seq.append((head,col,tail-head))
    seq.sort()
    t0 = seq[0][0]
    rows = bytearray()
    exact = bytearray()
    last = None
    for t,c,d in seq:
        if last!=t:
            rows.append(0)
            last = t
        rows[-1] |= 1<<c
        if d>0:
            rows[-1] |= 16<<c
        exact.extend(struct.pack('<iBi',t-t0,c,d))
    masks = bytes(rows)
    topo = min(masks,masks.translate(MIRROR))
    tags.extend([('timing',digest(exact)),('layout',digest(topo))])
    return tags,masks


def chart_keys(path):
    rows = read_rows(path/'data.csv')
    data,stats=load_charts(path,rows)
    if stats['missing']:
        raise ValueError('Missing evaluation material')
    return [characteristics(r,b) for r,b in zip(rows,data)]


def connected(keys):
    # Song clusters are resampled together for paired confidence intervals.
    roots=list(range(len(keys)))
    def root(i):
        while roots[i]!=i:
            roots[i]=roots[roots[i]]
            i=roots[i]
        return i
    index={}
    for i,(tags,_) in enumerate(keys):
        for tag in tags:
            j=index.setdefault(tag,i)
            roots[root(i)]=root(j)
    return [root(i) for i in range(len(keys))]


def overlap(base, other):
    index = {tag for tags,_ in base for tag in tags}
    # Check long exact subsequences to find courses containing prior singles.
    # Every 95-row shared contiguous passage contains a 64-row window aligned
    # to one of these 32-row strides in the original sequence.
    windows=set()
    for _,masks in base:
        for j in range(0,len(masks)-63,32):
            word = masks[j:j+64]
            windows.add(word)
            windows.add(word.translate(MIRROR))
    exclude = []
    for tags,masks in other:
        reasons = {tag[0] for tag in tags if tag in index}
        if not reasons and any(masks[j:j+64] in windows for j in range(len(masks)-63)):
            reasons.add('passage')
        exclude.append(sorted(reasons))
    return exclude


def summary(base,other):
    reasons=overlap(base,other)
    return {'baseClusters':connected(base), 'otherClusters':connected(other),
            'exclude':reasons,'counts':{
                'nMain':len(base),'nOther':len(other),
                'strictDisjoint':sum(not x for x in reasons),
                'newLayout':sum('layout' not in x for x in reasons),
                'overlapByRule':dict(Counter(k for reasons_row in reasons for k in reasons_row))
            }}


if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('main',type=Path)
    ap.add_argument('other',type=Path)
    args=ap.parse_args()
    print(json.dumps(summary(chart_keys(args.main),chart_keys(args.other)),separators=(',',':')))
