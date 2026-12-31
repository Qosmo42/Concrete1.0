"""Unequal spans and running cracks in a curved, stacked snack.
Successive potential crack planes are intersected with the convex envelope.
Every T intersects both plates, so every hinge has actual common endpoints.
No split is visible until the local ligament fails.
"""
import numpy as np
from shapely.geometry.polygon import Polygon,orient
def measure(r):
    x,z=r.T
    return abs(x@np.roll(z,-1)-z@np.roll(x,-1))*.5
def bisect(r,cut):
    i=np.flatnonzero((cut>0.)!=(np.roll(cut,-1)>0.))
    if len(i)!=2:return None
    a,b=i
    def cap(j):
        k=(j+1)%len(r)
        return r[j]+cut[j]/(cut[j]-cut[k])*(r[k]-r[j])
    v,w=cap(a),cap(b)
    return np.vstack((v,r[a+1:b+1],w)),np.vstack((w,r[b+1:],r[:a+1],v))
def segments(base,num,rng):
    ring=np.asarray(base.exterior.coords)[:-1]
    seed=rng.uniform(-.28,.28)
    polygons=[ring]
    weights=[1.]
    for k in range(3*num+1):
        if len(polygons)>=num:break
        if max(weights)<=0:raise ValueError('all pieces below cutoff')
        j=rng.choice(len(polygons),p=np.array(weights)/sum(weights))
        r=polygons[j]
        xz=r-r.mean(0)
        eig,vec=np.linalg.eigh(xz.T@xz)
        phi=np.arctan2(*vec[:,1][::-1])
        for n in range(26):
            if k<2:
                theta=seed+(0 if k==0 else rng.uniform(.81,1.93))
            else:
                scale=.47 if eig[1]>eig[0]*3 else .96
                theta=phi+rng.normal(0.,scale)
            d=r@np.array([np.cos(theta),np.sin(theta)])
            u=rng.uniform(.215,.795) if k>2 else rng.uniform(.356,.644)
            notch=d.min()+np.ptp(d)*u
            cut=d-notch
            if abs(cut).min() < (.119 if n<11 else .063):continue
            new=bisect(r,cut)
            if new is None:continue
            areas=[measure(v) for v in new]
            if min(areas)<4.036:continue
            if any(np.ptp(v,axis=0)@np.ptp(v,axis=0)>16.5*a for v,a in zip(new,areas)):continue
            if min(np.linalg.norm(np.roll(v,-1,axis=0)-v,axis=1).min() for v in new)<.138:continue
            break
        else:
            weights[j]=0.
            continue
        polygons[j]=new[0];polygons.append(new[1])
        def mass(a):return a**1.431*rng.uniform(.61,1.3) if a>8.1 else 0.
        weights[j]=mass(areas[0]);weights.append(mass(areas[1]))
    assert len(polygons)==num
    # Hidden T nodes on the long side of earlier cuts.
    points=np.unique(np.round(np.vstack(polygons),7),axis=0)
    polys=[]
    for r in polygons:
        start=[]
        for a,b in zip(r,np.roll(r,-1,axis=0)):
            v=b-a
            t=(points-a)@v/(v@v)
            err=points-a-t[:,None]*v
            ids=np.nonzero((t>1.e-5)&(t<1.-1.e-5)&(np.sum(err*err,axis=1)<1.e-12))[0]
            start.append(a)
            if len(ids):start.extend(points[ids[np.argsort(t[ids])]])
        polys.append(orient(Polygon(np.round(start,7)),sign=1))
    assert abs(sum(p.area for p in polys)-base.area)<.001
    return polys
def pattern(seed,j,base,num):
    gen=np.random.default_rng(881421+seed*154+j*655)
    return segments(base,num,gen)
