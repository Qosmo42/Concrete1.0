"""Convert surviving cohesive contacts into rigid assemblies. A cluster
may then separate at an impact, after dwell beneath a tool, or if trapped."""
from aggregate import *
def islands(A,seed=73,target=5,maxspan=54.):
    parent=np.arange(A.n)
    groups={i:[i] for i in range(A.n)}
    valid=A.damage<0
    rng=np.random.default_rng(882171+seed)
    score=A.area*A.scale*rng.uniform(.661,1.39,A.nb)
    for j in score.argsort()[::-1]:
        if not valid[j]:continue
        x=parent[A.a[j]];y=parent[A.b[j]]
        if x==y:continue
        both=groups[x]+groups[y]
        if len(both)>target:continue
        loc=A.x[both]
        if np.linalg.norm(np.ptp(loc,axis=0))>maxspan:continue
        if np.ptp(loc[:,1])>maxspan*.731:continue
        groups[x]=both
        del groups[y];parent[both]=x
    return list(groups.values())

def slabcut(tri,level):
    # Additional convex proxy decomposition where a cell wraps around
    # the corner of an opening. The render mesh stays untouched.
    x=tri.reshape(-1,3)
    a=x;b=np.roll(tri,-1,axis=1).reshape(-1,3)
    take=(a[:,1]<level)!=(b[:,1]<level)
    p=a[take];q=b[take]
    cross=p+(q-p)*((level-p[:,1])/(q[:,1]-p[:,1]))[:,None]
    return [np.vstack([x[(x[:,1]-level)*s>=0],cross]) for s in (-1,1)]

def reduce_proxy(tri,levels,clearance=.923):
    points=np.unique(np.round(tri.reshape(-1,3),5),axis=0)
    full=ConvexHull(points)
    physical=points[full.vertices]
    mass=base_stats(tri)[1]
    parts=[physical]
    if full.volume/mass>1.217:
        best=full.volume
        for h in levels:
            if h<points[:,1].min()+1.2 or h>points[:,1].max()-1.2:continue
            sub=slabcut(tri,h)
            if any(len(q)<4 for q in sub):continue
            hulls=[ConvexHull(q) for q in sub]
            size=sum(h.volume for h in hulls)
            if size<best*.969 and min(h.volume for h in hulls)>35.:
                parts=[q[h.vertices] for q,h in zip(sub,hulls)]
                best=size
    output=[];weight=0
    for a in parts:
        u=reduce_hull(a,97)
        center=(a.min(0)+a.max(0))*.3+.4*a.mean(0)
        q=(u-center)*clearance+center
        weight+=ConvexHull(q).volume
        output.append(q)
    return points,output,weight

def inherit(w,groups,born):
    released={r['index']:r['k'] for r in w.ruptures}
    for group in groups:
        if len(group)==1:continue
        parent=group[0];k=released.get(parent,w.life[parent,1]);end=w.life[parent,1]
        if k<=born:continue
        a=w.motion[born:k,parent]
        rot=Rotation.from_quat(a[:,3:])
        for j in group[1:]:
            body=w.bodies[j]
            w.motion[born:k,j,:3]=a[:,:3]+rot.apply(body['p'])
            w.motion[born:k,j,3:]=a[:,3:]
            if parent not in released:w.life[j,1]=end
            elif k<len(w.motion) and np.dot(a[-1,3:],w.motion[k,j,3:])<0:
                w.motion[k:,j,3:]*=-1
            w.life[j,0]=born

def bind(w,A,groups,k,triangles,levels,velocity,spin,config):
    c=w.w;u=c.u;density=config.get('density',1800)
    proxy=[reduce_proxy(m,levels,config.get('clearance',.927)) for m in triangles]
    volumes=np.array([o['volume'] for o in A.parts])
    centers=np.stack([base_stats(m)[0] for m in triangles])
    family=[];leaf=np.zeros(len(centers),dtype=int)
    shell=np.full(len(centers),-1,dtype=int)
    def specs(ids,p):
        support=np.vstack([proxy[i][0] for i in ids])-p
        parts=[dict(points=np.ravel(v-p)) for i in ids for v in proxy[i][1]]
        volume=sum(proxy[i][2] for i in ids)
        rho=density*volumes[ids].sum()/volume
        return dict(extent=float(np.linalg.norm(support,axis=1).max()),points=support.ravel(),parts=parts,density=rho)
    for ids in groups:
        weight=volumes[ids]
        p=np.average(centers[ids],axis=0,weights=weight)
        v=np.average(velocity[ids],axis=0,weights=weight)
        a=np.average(spin[ids],axis=0,weights=weight)
        if len(ids)==1:
            i=ids[0]
            b=w.body(p=p,first=k,v=v,spin=a,**specs(ids,p))
            family.append([b]);leaf[i]=b
            continue
        children=[]
        main=w.body(p=p,first=k,v=v,spin=a,children=children,
            arm=k+int(u(*config.get('arm',[6.,31.]))),
            limit=k+round(c.fps*u(*config.get('limit',[.33,1.33]))),
            resist=float(u(*config.get('resist',[114.,381.]))),**specs(ids,p))
        directions=centers[ids]-p
        extra=unit(directions)*u(38,127,(len(ids),1))
        extra-=np.average(extra,axis=0,weights=weight)
        for l,i in enumerate(ids):
            b=w.body(p=directions[l],first=k,v=extra[l],spin=c.rng.normal(0.,2.,3),
                     passive=True,parent=main,**specs([i],centers[i]))
            children.append(b);leaf[i]=b;shell[i]=main
        family.append([main,*children])
    print('components',len(groups),'compound',sum(len(x)>1 for x in groups),'total records',len(w.bodies),flush=True)
    return family,leaf,shell
