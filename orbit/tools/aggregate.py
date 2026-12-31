"""Conforming fracture interfaces cut from a closed solid.

Build each shared face once in reference coordinates. Subdivide its fan
and displace the same points on both sides before cutting the moulded body.
The polygon never fills a void in the parent shape. Facets retain either
the original finish ID or the ID of the neighbouring cell.
"""
from solid import *
from scipy.spatial import Voronoi
import pickle

CUT=100
def faces(vtx,tri,labels):
    order=np.argsort(labels)
    code=np.asarray(labels,dtype=np.uint32)[order]
    key,start=np.unique(code,return_index=True)
    # Matching floating point geometry on the two sides of a cut gives
    # a closed manifold even when a crack crosses a small hole.
    idx=np.ascontiguousarray(tri[order],dtype='u8')
    surface=mf.Mesh64(np.ascontiguousarray(vtx,dtype='d'),idx,
                     run_index=np.asarray(np.r_[start,len(idx)]*3,dtype='u8'),
                     run_original_id=np.asarray(key,dtype='u4'))
    return M(surface)

def fracture_cells(seeds,bounds,scale=(1,1,1),warp=None,refinement=1,pad=14):
    seeds=np.array(seeds,dtype=float)
    weight=np.array(scale)
    lower=np.array(bounds[:3])-pad
    upper=np.array(bounds[3:])+pad
    if np.any(seeds<=lower) or np.any(seeds>=upper):raise ValueError('Sites outside ghosts')
    n=len(seeds)
    pts=[seeds]
    for j in range(3):
        for target in [lower[j],upper[j]]:
            q=seeds.copy();q[:,j]=2*target-q[:,j];pts.append(q)
    points=np.concatenate(pts)
    cloud=Voronoi(points*weight)
    xyz=cloud.vertices/weight
    hold=[[] for i in range(n)]
    for (i,j),face in zip(cloud.ridge_points,cloud.ridge_vertices):
        if i>=n and j>=n:continue
        if -1 in face:raise ValueError('Unbounded cell')
        rim=xyz[np.array(face)]
        cen=rim.mean(0)
        diff=(points[j]-points[i])*weight**2
        if np.dot(np.cross(rim[1]-rim[0],cen-rim[0]),diff)<0:rim=rim[::-1].copy()
        tris=np.stack([np.broadcast_to(cen,rim.shape),rim,np.roll(rim,-1,axis=0)],axis=1)
        tris=subdivide(tris,refinement)
        if i<n:hold[i].append((CUT+j,tris))
        if j<n:hold[j].append((CUT+i,tris[:,[0,2,1]]))
    for rows in hold:
        tag=np.concatenate([np.full(len(q),j,dtype='u4') for j,q in rows])
        t=np.concatenate([q for j,q in rows])
        vertex,idx=np.unique(t.reshape(-1,3),return_inverse=True,axis=0)
        idx=idx.reshape(-1,3)
        if warp is not None:vertex=warp(vertex)
        if not np.isfinite(vertex).all():raise ValueError('Non-finite cell')
        cell=faces(vertex,idx,tag)
        if str(cell.status())!='No error':
            raise ValueError('Fracture cell '+str(cell.status()))
        yield cell

def field(amplitude=1.,seed=1):
    """Global continuous warp with bounded displacement gradient."""
    rng=np.random.default_rng(seed)
    coeff=rng.standard_normal((4,3,3))
    for k in range(4):
        coeff[k]=Rotation.from_rotvec(coeff[k,0]).as_matrix()
    phases=rng.random((4,3))*2*pi
    def warp(v):
        g=v.copy()
        for j,(length,gain) in enumerate([(7.6,.62),(3.74,.339),(2.16,.234),(.96,.126)]):
            q=coeff[j]
            g+=np.sin(v@q/length+phases[j])@q.T*(gain*amplitude)
        return g
    return warp

def base_stats(v):
    a,b,c=v.transpose(1,0,2)
    d=np.einsum('ij,ij->i',a,np.cross(b,c))
    center=np.sum((a+b+c)*d[:,None],axis=0)/(4.*d.sum())
    return center,d.sum()/6.
def chip(s,id,sub):
    vol=s.volume()
    if vol<.000019:return
    tri,codes=read(s)
    a,b,c=tri.transpose(1,0,2)
    ok=np.sum(np.cross(b-a,c-a)**2,axis=1)>1.e-15
    tri=tri[ok];codes=codes[ok]
    if len(tri)<4:return
    origin,v=base_stats(tri)
    if abs(v-vol)>.0004:raise ValueError((v,vol))
    return dict(origin=origin,volume=v,tri=tri,region=codes,site=id,sub=sub)
def partition(parent,seeds,scale=(1,1,1),warp=None,refinement=1,pad=14,threshold=.0001):
    t=time.monotonic()
    pieces=[]
    for i,solid in enumerate(fracture_cells(seeds,parent.bounding_box(),scale,warp,refinement,pad)):
        part=parent^solid
        if str(part.status())!='No error':raise ValueError(part.status())
        if part.is_empty():continue
        # The intersection with a hollow solid may produce two disconnected
        # islands inside the same cell. Never join those islands invisibly.
        for sub,m in enumerate(part.decompose()):
            if m.volume()<threshold:continue
            row=chip(m,i,sub)
            if row is not None:pieces.append(row)
        if i%50==49:print('Boolean',i+1,'of',len(seeds),'t',round(time.monotonic()-t,1))
    ref=parent.volume()
    ratio=sum(p['volume'] for p in pieces)/ref
    print('closed pieces',len(pieces),'retained volume',round(ratio,9),
          'triangle count',sum(len(p['tri']) for p in pieces),'elapsed',round(time.monotonic()-t,1))
    if abs(ratio-1.)>.0023:raise ValueError('Lost volume at a cut')
    return pieces

def contacts(parts):
    # The actual centroids and second moments of the fracture faces. The
    # latter set rotational stiffness; a narrow ligament resists little
    # bending even when the body it joins is very massive.
    arcs=[];lookup={}
    for i,o in enumerate(parts):
        for neighbor in np.unique(o['region']):
            if neighbor<CUT:continue
            j=neighbor-CUT
            q=o['tri'][o['region']==neighbor];a,b,c=q.transpose(1,0,2)
            vector=.5*np.cross(b-a,c-a)
            normal=unit(vector.sum(0))
            w=np.linalg.norm(vector,axis=1)
            if w.sum()<1.e-5:continue
            m=q.mean(1)
            center=np.average(m,axis=0,weights=w)
            tab=q-center
            # Exact integral for the dyadic moment of a linear triangle.
            S=tab.sum(1)
            moment=(np.einsum('i,ij,ik->jk',w,S,S)+np.einsum('i,iaj,iak->jk',w,tab,tab))/12
            entry=i,j,w.sum(),center,normal,moment
            lookup.setdefault((o['site'],j),[]).append(entry)
    for (i,j),a in lookup.items():
        if i>=j or (j,i) not in lookup:continue
        b=lookup[(j,i)]
        # A partition can cross both sides of a perforation. Integrate from
        # the split side so a pair of real faces cannot acquire a phantom
        # bending arm across the hole in the other side.
        rows,other=(a,b) if len(a)>=len(b) else (b,a)
        for row in rows:
            best=min(other,key=lambda x:np.linalg.norm(row[3]-x[3]))
            u,v=row[0],best[0]
            if u==v:continue
            arcs.append((u,v,*row[2:]))
    return arcs
if __name__=='__main__':
    obj=M.cube((160,81,84),True).as_original(1)
    pts=(np.random.default_rng(11).random((115,3))-.5)*[160,81,84]
    parts=partition(obj,pts,warp=field(1.3))
    print('bonds',len(contacts(parts)),np.unique(parts[0]['region']))
