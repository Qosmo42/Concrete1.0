"""Departure windows for the loose pieces of a stack.
All polygons of one intact remnant share one clock. Do not advance a
loaded chip past another break if the ram is stationary.
"""
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

def detached(c,m,p,b,a):
    n=len(p)
    data=np.memmap(c.folder/'tactile.bin','f',mode='r',shape=(len(a),n,10))
    edge=np.asarray(b)[:,:2].astype(int)
    failed=np.loadtxt(c.folder/'bursts.dat',ndmin=2)
    ids=failed[:,0].astype(int)
    x,y=np.delete(edge,ids,axis=0).T
    groups,label=connected_components(coo_matrix((np.ones(len(x)),(x,y)),(n,n)),directed=False)
    end=np.zeros(n)
    for z in [0,1]:np.maximum.at(end,edge[ids,z],failed[:,1])
    radius=np.hypot(a[:,:,0],a[:,:,2])
    mass=np.array([q['mass']for q in p])
    hands=[]
    for j in range(groups):
        ids=np.flatnonzero(label==j)
        r=radius[:,ids]@(mass[ids]/mass[ids].sum())
        # Driven material stays on the stroke. A pressure below the
        # fracture plateau can be a natural landing or final rest.
        if r[-1]<37.7:continue
        active=(r>31.)&(c.t>=end[ids].max())&(np.gradient(r)*c.fps>15.)
        live=np.flatnonzero(active)
        if not len(live):continue
        last=np.flatnonzero((data[:,ids,0].max(1)>.018)|(data[:,ids,1].sum(1)>.00018))
        k=max(int(live[0]),int(last[-1])+1 if len(last) else 0)
        if k>=c.n-2 or r[-1]<r[k]+1.21:continue
        motion=a[k:,ids,:3]-a[-1,ids,:3]
        spinning=1.-np.abs(np.sum(a[k:,ids,3:7]*a[-1,ids,3:7],axis=2))
        due=np.flatnonzero(((motion**2).sum(2)>.0064).any(1)|(spinning>.000054).any(1))
        if not len(due):continue
        stop=min(c.n-1,k+int(due[-1])+23)
        for i in ids:hands.append([int(i),float(c.t[k]),float(c.t[stop])])
    print(groups,'remaining islands',len(hands),'loose polygons',len(set(a for i,a,b in hands)),'takeoffs')
    c.meta.update(half=n,sampleHz=c.fps,detached=hands)
    return hands
