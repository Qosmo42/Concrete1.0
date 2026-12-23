"""Read-only OBJ index audit. Does not detect intersections or shading errors."""
import argparse, json
from collections import Counter
from pathlib import Path

def audit(lines):
    vertices = 0
    sides, edges, directed = Counter(), Counter(), Counter()
    for line in lines:
        parts = line.partition('#')[0].split()
        if not parts:
            continue
        if parts[0] == 'v':
            vertices += 1
        if parts[0] != 'f':
            continue
        face = [int(token.split('/')[0]) for token in parts[1:]]
        face = [i if i >= 0 else vertices+1+i for i in face]
        if len(face)<3 or len(set(face))!=len(face) or min(face)<1 or max(face)>vertices:
            raise ValueError('Invalid face: '+line[:100])
        sides[len(face)] += 1
        for a,b in zip(face,face[1:]+face[:1]):
            edges[min(a,b),max(a,b)] += 1
            directed[a,b] += 1
    if not sides:
        raise ValueError('No OBJ faces')
    return dict(vertices=vertices, faces=sum(sides.values()), triangles=sides[3], quads=sides[4],
                ngons=sum(n for k,n in sides.items() if k>4), boundary=sum(n==1 for n in edges.values()),
                overused=sum(n>2 for n in edges.values()),
                inconsistent=sum(n==2 and directed[e]!=1 for e,n in edges.items()))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('obj',type=Path)
    parser.add_argument('--closed',action='store_true')
    parser.add_argument('--quads',action='store_true')
    args=parser.parse_args()
    with args.obj.open(encoding='utf-8-sig',errors='replace') as stream:
        r=audit(stream)
    print(json.dumps(r))
    raise SystemExit(int(bool(r['overused'] or r['inconsistent'] or (args.closed and r['boundary']) or
                              (args.quads and r['faces']!=r['quads']))))
