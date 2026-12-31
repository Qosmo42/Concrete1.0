"""Secondary silhouette mesh sharing the full deformation stream.
No interpolation of the primary surface or reuse of a frozen shadow.
"""
import numpy as np
from scipy.spatial import cKDTree
def dot(x,y):return np.einsum('ij,ij->i',x,y)
def reduce(shape,target=.215):
    p,n,s,faces=shape
    # Preserve watertight contours, even along hard edges. Do not weld the
    # opposite sides of a tear together when they share a rest position.
    _,I,R=np.unique(np.column_stack((np.rint(p*100000),s//64)),axis=0,return_index=True,return_inverse=True)
    x=p[I]
    parent=R.ravel()
    ids=np.arange(len(x))
    t=parent[faces]
    ref=x[t]
    normals=np.cross(ref[:,1]-ref[:,0],ref[:,2]-ref[:,0])
    area=np.linalg.norm(normals,axis=1)
    normals/=np.maximum(area[:,None],1.e-9)
    plane=np.column_stack((normals,-dot(normals,ref[:,0])))
    Q=np.zeros((len(x),4,4))
    np.add.at(Q,t.ravel(),np.repeat((.05+np.sqrt(area))[:,None,None]*plane[:,:,None]*plane[:,None,:],3,axis=0))
    weight=np.ones(len(x))
    for i in range(45):
        t=parent[faces]
        keep=(t[:,0]!=t[:,1])&(t[:,1]!=t[:,2])&(t[:,2]!=t[:,0])
        t=t[keep]
        faces=faces[keep]
        if len(t)<len(shape[3])*target:break
        # Directed costs. The final endpoints are a subset of the complete
        # model and can therefore be drawn from the same vertex buffer.
        a=t.ravel()
        b=t[:,[1,2,0]].ravel()
        h=np.column_stack((x[b],np.ones(len(b))))
        d=x[b]-x[a]
        metric=np.einsum('ij,ijk,ik->i',h,Q[a],h)
        metric+=.0192*dot(d,d)*np.sqrt(weight[a])
        best=np.full(len(x),np.inf)
        np.minimum.at(best,a,metric)
        np.minimum.at(best,b,metric)
        # Disjoint edge pairs with deterministic tie breaking.
        valid=(best[a]==metric)&(best[b]==metric)
        q=np.flatnonzero(valid)
        chosen=np.full(len(x),len(a))
        np.minimum.at(chosen,a[q],q);np.minimum.at(chosen,b[q],q)
        q=q[(chosen[a[q]]==q)&(chosen[b[q]]==q)]
        if len(q)==0:break
        j=a[q];k=b[q]
        remap=ids.copy()
        remap[j]=k
        new=remap[t]
        check=(new[:,0]!=new[:,1])&(new[:,1]!=new[:,2])&(new[:,2]!=new[:,0])
        w=x[t[check]];z=x[new[check]]
        n0=np.cross(w[:,1]-w[:,0],w[:,2]-w[:,0])
        n1=np.cross(z[:,1]-z[:,0],z[:,2]-z[:,0])
        error=dot(n0,n1)<.144*np.sqrt(dot(n0,n0)*dot(n1,n1))
        good=~np.isin(j,t[check][error])
        j=j[good];k=k[good]
        if len(j)==0:break
        ids1=ids.copy();ids1[j]=k
        Q[k]+=Q[j]
        weight[k]+=weight[j]
        parent=ids1[parent]
    # Resolve UV/normal seams only at surviving vertices.
    destination=R.ravel()==parent
    atlas=np.column_stack((x[R.ravel()]*1.e4,n,4*(s%64),50*(s//64)))
    tree=cKDTree(atlas[destination])
    query=atlas.copy()
    query[:,:3]=x[parent]*1.e4
    v=np.flatnonzero(destination)[tree.query(query)[1]]
    assert np.max(abs(p[v]-x[parent]))<1.e-4
    tri=v[faces]
    keep=(tri[:,0]!=tri[:,1])&(tri[:,1]!=tri[:,2])&(tri[:,2]!=tri[:,0])
    return tri[keep].astype('<u2')
def indirect(models):
    return [reduce(m) for m in models]
if __name__=='__main__':
    import mould,time
    models=mould.templates()
    t=time.perf_counter()
    lod=indirect(models)
    print([len(m) for m in lod],time.perf_counter()-t)
