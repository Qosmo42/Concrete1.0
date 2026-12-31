"""Fit non-intersecting support polyhedra to a set of fractured solids.

Find a common separating plane for pairs of rough or interlocking facets.
Only the protruding spikes of each convex approximation are cut, leaving the
curved front and all other external contacts intact. This prevents artificial
pressure in the contact solver at the instant a group detaches.
"""
import numpy as np
from scipy.spatial import ConvexHull
from scipy.optimize import minimize

def clip(v,n,h,margin):
    d=v@n-h
    if d.max()<1e-7:return v
    use=d<0
    assert d.min()<-margin*.019
    tri=ConvexHull(v).simplices
    a,b=tri[:,[0,1,2]].ravel(),tri[:,[1,2,0]].ravel()
    cut=use[a]!=use[b]
    a,b=a[cut],b[cut]
    p=v[a]+(v[b]-v[a])*(d[a]/(d[a]-d[b]))[:,None]
    w=np.unique(np.round(np.vstack([v[use],p]),7),axis=0)
    return w[ConvexHull(w).vertices]

def normal(a,b,clearance):
    mean=b.mean(0)-a.mean(0)
    axis=mean/np.linalg.norm(mean)
    direction=np.vstack([ConvexHull(a).equations[:,:3],-ConvexHull(b).equations[:,:3],axis])
    gap=(a@direction.T).max(0)-(b@direction.T).min(0)
    n=direction[np.argmin(gap)]
    if gap.min()<=-clearance:return n
    # Face normals cover the vertex/face cases. Edge/edge pairs can be
    # refined using the local spherical chart and the support functions.
    u=np.cross(n,np.eye(3)[np.argmin(abs(n))])
    v=np.cross(n,u)
    def ray(s):
        t=n+u*s[0]+v*s[1]
        return t/np.linalg.norm(t)
    def objective(s):
        t=ray(s)
        return (a@t).max()-(b@t).min()
    x=minimize(objective,[0.,0.],method='Nelder-Mead',
               options=dict(initial_simplex=[[0.,0.],[.061,0.],[0.,.061]],maxiter=38,xatol=.00007))
    return ray(x.x)

def fit(shapes,clearance=.118,owner=None):
    shapes=[v.copy() for v in shapes]
    count=0;lost=[];depth=[]
    volume=np.array([ConvexHull(x).volume for x in shapes])
    # Work on the main interfaces before the small chips.
    order=np.argsort(volume)[::-1]
    for l,i in enumerate(order):
        for j in order[l+1:]:
            if owner is not None and owner[i]==owner[j]:continue
            a,b=shapes[i],shapes[j]
            if (a.max(0)+clearance<b.min(0)).any() or (b.max(0)+clearance<a.min(0)).any():continue
            n=normal(a,b,clearance)
            va=a@n;vb=b@n
            hi,lo=va.max(),vb.min()
            d=hi-lo+clearance
            if d<1.e-6:continue
            fa=hi-va.min()
            fb=vb.max()-lo
            cap=clearance*.5
            mid=hi-d*(fa**.548/(fa**.548+fb**.548))+cap
            mid=min(vb.max()-fb*.46-cap,max(va.min()+fa*.46+cap,mid))
            assert mid>va.min()+cap and mid<vb.max()-cap
            shapes[i]=clip(a,n,mid-cap,clearance)
            shapes[j]=clip(b,-n,-mid-cap,clearance)
            depth.append(d)
            count+=1
    lost=1.-np.array([ConvexHull(x).volume for x in shapes])/volume
    assert lost.max()<.982
    print('Partitions',count,'cut depths',np.round(np.quantile(depth,[0,.5,.987,1]),3),
          'removed fraction',round((lost@volume)/volume.sum(),3),round(lost.max(),3))
    return shapes
