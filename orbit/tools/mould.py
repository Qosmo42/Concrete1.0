"""Shell halves partitioned across the gate. Millimetre coordinates are in
the complete mould frame. Paired lips therefore match under finite folding.
"""
from snap_parts import body,smoothed
from solid import *
import os
from scipy.sparse import coo_matrix
def regularize(tri,tag,rounds=7):
    p,inv=np.unique(tri.reshape(-1,3),axis=0,return_inverse=True)
    faces=inv.reshape(-1,3)
    n=orient(tri)
    index=faces.ravel()
    m=len(p)
    vectors=np.zeros((m,3))
    np.add.at(vectors,index,np.repeat(n,3,axis=0))
    count=np.bincount(index,minlength=m)
    # Relax coplanar patches. Preserve all feature lines, all split
    # boundaries, and the complete mould radii.
    free=np.linalg.norm(vectors,axis=1)>count-.00000032
    free[np.unique(faces[tag>=20])]=False
    moves=coo_matrix((1./count[index],(index,faces[:,[1,2,0]].ravel())),shape=(m,m)).tocsr()
    for j in range(rounds):
        next=p+.57*(moves.dot(p)-p)*free[:,None]
        for step in range(4):
            a=next[faces]
            sign=np.einsum('ij,ij->i',n,np.cross(a[:,1]-a[:,0],a[:,2]-a[:,0]))
            bad=sign<.00000005
            if not np.any(bad):break
            error=np.unique(faces[bad])
            next[error]=p[error]
        p=next
    return p[faces]
def segment(m,step,part):
    a,f=read(m.refine_to_length(step))
    t=regularize(a,f)
    n=smoothed(t,f)
    p=t.reshape(-1,3)
    normal=n.reshape(-1,3)
    tag=np.repeat(f,3)
    raw=np.column_stack((np.rint(p*100000),np.rint(normal*1050),tag))
    _,index,code=np.unique(raw.astype(np.int32),axis=0,return_index=True,return_inverse=True)
    assert len(index)<65536
    # Reorder by first appearance for the vertex cache.
    perm=np.argsort(index)
    remap=np.argsort(perm)
    index=index[perm]
    return p[index],normal[index],tag[index]+64*part,remap[code.ravel()].reshape(-1,3).astype('<u2')
def wing(rng,sign,side):
    # Complete polygons through the return flange start at the open
    # cavity and end below the rigid roof. Narrow jagged triangles on the
    # crack lips carry material freshly exposed during local buckling.
    end=side==0
    low=rng.uniform(-4.9,-3.5) if end else rng.uniform(2.92,6.31)
    high=rng.uniform(3.25,5.12) if end else rng.uniform(11.1,14.25)
    pitch=rng.uniform(-.88,.67)
    other=rng.uniform(-1.42,.36)
    lip=rng.uniform(6.42,8.18)
    points=[[low,-.55],[high,-.55]]
    for i in range(1,13):
        f=i/12
        points.append([high+f*other+rng.uniform(-.28,.33),lip*f+rng.uniform(-.147,.147)])
    for i in range(1,9):
        f=i/9
        points.append([(low+pitch)*f+(1.-f)*(high+other),lip+rng.uniform(-.37,.38)])
    for i in range(12,0,-1):
        f=i/12
        points.append([max(1.89,low+f*pitch+rng.uniform(-.27,.31)) if not end else low+f*pitch+rng.uniform(-.28,.33),lip*f+rng.uniform(-.147,.147)])
    a=mf.CrossSection([np.asarray(points,dtype='d')]).extrude(4.)
    if end:
        a=a.rotate([0.,90.,0.]).translate([14.028,0.,0.])
        if sign<0:a=a.mirror([1.,0.,0.])
    else:
        a=a.translate([0.,0.,5.994])
        if side<0:a=a.mirror([0.,0.,1.])
        if sign<0:a=a.mirror([1.,0.,0.])
    return a.as_original(31+side)
def mould(m,step,index,sign):
    rng=np.random.default_rng(4761+index*10+sign)
    parts=[]
    for side in [-1,0,1]:
        flap,m=cut(m,wing(rng,sign,side))
        assert flap.volume()>15.
        parts.append(flap)
    parts.insert(0,m)
    fields=[segment(a,step,j) for j,a in enumerate(parts)]
    x,v,f,_=map(np.concatenate,zip(*fields))
    first=np.cumsum([0]+[len(a[0]) for a in fields[:-1]])
    t=np.concatenate([g[3]+k for k,g in zip(first,fields)]).astype('<u2')
    return x,v,f,t
def build(step):
    p=body()
    models=[]
    for j,(ay,az,ripple) in enumerate([(.102,-.049,.419),(-.067,.091,.462),(.055,.052,.623),(-.14,-.061,.512)]):
        q=rough_plane(20+j,(1.,ay,az),0.,16.,36,ripple,.83,[0.,4.8,0.],seed=122)
        parts=cut(p,q)
        assert abs(sum(x.volume() for x in parts)-p.volume())<1.e-6
        for sign,b in zip([-1,1],parts):
            model=mould(b,step,j,sign)
            x,v,f,index=model
            assert np.mean(x[:,0])*sign>2.
            span=np.max(np.abs(x[(f>=20)&(f<25),0]))
            print(j,sign,round(b.volume(),3),round(span,3),'mm',len(x),'vertices',len(index),'faces')
            models.append(model)
    return models
def package(c,models):
    from shadow_mould import indirect
    silhouette=indirect(models)
    c.meta['shapes']=[dict(n=len(x),m=t.size,low=d.size) for (x,v,f,t),d in zip(models,silhouette)]
    c.push('proxy',np.concatenate(silhouette))
    x,v,f,t=map(np.concatenate,zip(*models))
    c.push('stock',x,precision=.00049)
    c.push('basis',v,precision=1/32762)
    c.push('surface',f.astype('u1'))
    c.push('faces',t)
def templates(step=None):
    if step is None:step=float(os.getenv('STEP','1.658'))
    path=BAKE/'bricks'/('gate16-%.4f.npz'%step)
    if path.is_file():
        with np.load(path) as r:
            data=[r[k] for k in r.files]
            return [data[i:i+4] for i in range(0,len(data),4)]
    parts=build(step)
    np.savez_compressed(path,*(a for b in parts for a in b))
    return parts
if __name__=='__main__':
    p=templates()
    print('mean',np.mean([len(x)for x,_,_,_ in p]))
