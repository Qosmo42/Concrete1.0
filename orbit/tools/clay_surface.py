"""Material coordinates for a fractured extrusion. Retessellate cut faces
before displacing them. Opposite faces share the displacement field, even
after their rigid transforms and incident lighting have diverged.
"""
from masonry import *
from scipy.ndimage import map_coordinates
from numba import njit

def sq(x):return np.sum(x*x,axis=-1)
def health(a,b,c):
    n=np.cross(b-a,c-a)
    return n,np.sqrt(sq(n))/np.maximum(sq(b-a)+sq(c-b)+sq(c-a),1e-27)

def quality(tri,region,owner,steps=6):
    # Flip only strictly interior diagonals in a coplanar patch.
    _,ind=np.unique(np.rint(tri.reshape(-1,3)*1.e6),axis=0,return_inverse=True)
    ids=ind.reshape(-1,3)
    for _ in range(steps):
        a=ids;b=np.roll(ids,-1,axis=1)
        edge=np.minimum(a,b)+np.maximum(a,b)*(a.max()+1)
        code=(edge*len(np.bincount(owner))+owner[:,None]).reshape(-1)
        order=np.argsort(code)
        pos=np.flatnonzero(np.diff(code[order])==0)
        h=order[pos];j=order[pos+1]
        x=h//3;y=j//3
        s=h%3;t=j%3
        k=(x!=y)&(region[x]==region[y])&(ids[x,s]==ids[y,(t+1)%3])
        x=x[k];y=y[k];s=s[k];t=t[k]
        a=tri[x,s];b=tri[x,(s+1)%3];c=tri[x,(s+2)%3];d=tri[y,(t+2)%3]
        n,qa=health(a,b,c);m,qb=health(b,a,d)
        e,qc=health(a,d,c);f,qd=health(b,c,d)
        u=np.sum(n*m,axis=1)
        same=(u>0)&(u*u>(1.-2.e-10)*sq(n)*sq(m))&(np.sum(e*f,axis=1)>0)
        gain=np.minimum(qc,qd)/np.maximum(np.minimum(qa,qb),1e-19)
        sell=same&(gain>1.005)
        if not sell.any():break
        # No face changes twice in an iteration. Highest gain wins.
        take=np.where(sell,gain,0.)
        threshold=np.zeros(len(tri))
        np.maximum.at(threshold,x,take);np.maximum.at(threshold,y,take)
        ok=sell&(take>=threshold[x])&(take>=threshold[y])
        unique=unique_pairs(x,y,np.flatnonzero(ok),len(tri))
        def put(j,z,q):
            j=j[unique]
            tri[j]=np.stack(z,axis=1)[unique]
            ids[j]=np.stack(q,axis=1)[unique]
        ic=ids[x,(s+2)%3];ia=ids[x,s];ib=ids[x,(s+1)%3];id=ids[y,(t+2)%3]
        put(x,[a,d,c],[ia,id,ic]);put(y,[b,c,d],[ib,ic,id])
    return tri

@njit(cache=True)
def unique_pairs(x,y,order,n):
    seen=np.zeros(n,np.bool_)
    result=np.empty(len(order),np.int64)
    k=0
    for i in order:
        if not seen[x[i]] and not seen[y[i]]:
            seen[x[i]]=seen[y[i]]=True
            result[k]=i;k+=1
    return result[:k]

def split(tri,region,owner,d):
    # Mark by the edge itself, never the face. All neighbours use an
    # identical midpoint, also across an aperture or a crack lip.
    for depth in range(7):
        b=np.roll(tri,-1,axis=1)
        long=sq(b-tri)>d*d
        n=long.sum(axis=1)
        if n.max()==0:break
        fid=[];cells=[]
        def emit(ids,*blocks):
            for u in blocks:
                cells.append(np.stack(u,axis=1))
                fid.append(ids)
        for cnt in range(4):
            q=np.flatnonzero(n==cnt)
            if not len(q):continue
            if not cnt:
                cells.append(tri[q]);fid.append(q);continue
            k=long[q].argmax(1) if cnt==1 else (long[q].argmin(1)+1)%3
            a=tri[q,k];b=tri[q,(k+1)%3];c=tri[q,(k+2)%3]
            x=(a+b)*.5;y=(b+c)*.5;z=(a+c)*.5
            if cnt==1:emit(q,[a,x,c],[x,b,c])
            elif cnt==2:
                emit(q,[x,b,y])
                h=sq(x-c)<sq(y-a)
                emit(q[h],[a[h],x[h],c[h]],[x[h],y[h],c[h]])
                h=~h
                emit(q[h],[a[h],x[h],y[h]],[a[h],y[h],c[h]])
            else:emit(q,[a,x,z],[x,b,y],[z,y,c],[x,y,z])
        index=np.concatenate(fid)
        tri=np.concatenate(cells);region=region[index];owner=owner[index]
    return tri,region,owner

@njit(cache=True)
def regularize(v,field,idx,passes=14):
    # Avoid ripples folding back on very small angles. Constrain the
    # difference between the displacement of a thin apex and its linear
    # interpolation from the other two vertices in the *original* triangle.
    count=0
    for ii in range(passes):
        count=0
        for k in range(len(idx)):
            a,b,c=idx[k]
            ab=(v[a]-v[b]);bc=(v[b]-v[c]);ca=(v[c]-v[a])
            if bc@bc>=ab@ab and bc@bc>=ca@ca:a,b,c=b,c,a
            elif ca@ca>=ab@ab:a,b,c=c,a,b
            e=v[b]-v[a]
            if e@e<1.e-21:continue
            r=(v[c]-v[a])@e/(e@e)
            height=v[c]-v[a]-e*r
            u=field[c]-(1.-r)*field[a]-r*field[b]
            limit=.168*(height@height)+1.e-13
            if u@u>limit:
                change=u*((1.-np.sqrt(limit/(u@u)))/(1.+(1.-r)**2+r*r))
                field[c]-=change
                field[a]+=(1.-r)*change
                field[b]+=r*change
                count+=1
        if count<6:break
    return count

def texture(b,tri,gain):
    core=tri.reshape(-1,3)
    _,first,idx=np.unique(np.rint(core*1.e6),axis=0,return_index=True,return_inverse=True)
    idx=idx.reshape(-1,3)
    v=core[first]
    rng=np.random.default_rng(72376*b.seed+426)
    p=v@Rotation.from_rotvec([.33,.46,-.281]).as_matrix()
    delta=np.zeros_like(v)
    for size,height in [(9.51,.288),(4.173,.203),(2.377,.116),(1.31,.051),(.87,.022)]:
        for a in range(3):
            grid=rng.standard_normal((35,35,35))
            delta[:,a]+=height*map_coordinates(grid,(p/size).T,mode='grid-wrap',order=1)
    # The cutter has run on both z ends. The die leaves light longitudinal
    # scores. Plane faces of the rams confine both capping layers exactly.
    x,y,z=v.T
    end=clamp((.5*b.D-abs(z))/3.26)
    skin=clamp((.5*b.W-abs(x))/3.24)
    cap=clamp(np.minimum(y,b.H-y)/2.4)
    delta[:,0]*=.283+.717*skin
    delta[:,1]*=cap
    delta[:,2]*=.42+.58*end
    delta[:,2]+=.037*np.sin(y*3.59+.41*np.sin(.132*x))*(1.-end)
    delta*=gain
    affected=regularize(v,delta,idx)
    delta[:,1]*=clamp(np.minimum(y,b.H-y)/.36)
    first=orient(tri)
    # Solve the few coupled, high-aspect edges directly. Each constraint
    # has only three entries, and the angular residual is measured explicitly.
    from scipy.sparse import coo_matrix,eye
    from scipy.sparse.linalg import spsolve
    active=np.zeros(len(tri),bool)
    base=delta.copy()
    for iteration in range(12):
        out=tri+delta[idx]
        last=orient(out)
        mask=np.sum(first*last,axis=1)<.33
        if not mask.any():break
        active|=mask
        h=tri[active];j=idx[active]
        i=sq(h-np.roll(h,-1,axis=1)).argmax(1)
        f=np.arange(len(j))
        a=j[f,i];q=j[f,(i+1)%3];c=j[f,(i+2)%3]
        e=v[q]-v[a]
        t=np.sum((v[c]-v[a])*e,axis=1)/np.maximum(1.e-30,sq(e))
        J=coo_matrix((np.c_[1.-t,t,-np.ones(len(j))].flatten(),(f.repeat(3),np.c_[a,q,c].flatten())),shape=(len(j),len(v))).tocsr()
        for axis in range(3):
            mobile=cap if axis==1 else np.ones(len(v))
            U=J.multiply(mobile).tocsr()
            corr=spsolve((U@J.T+eye(len(j))*1.e-10).tocsc(),J@base[:,axis])
            delta[:,axis]=base[:,axis]-U.T@corr
    assert not np.any(np.sum(first*last,axis=1)<0.)
    print('micro relief mm, unresolved edges, inverted',np.round(np.quantile(np.linalg.norm(delta,axis=1),[.5,.95,1]),4),
          affected,(np.sum(first*last,axis=1)<0).sum(),flush=True)
    return out

def build(seed,layout,limit=4.93,gain=1.):
    b,parts,A=prepare_unit(seed,layout)
    region=np.concatenate([t['region']for t in parts])
    owner=np.repeat(np.arange(len(parts)),[len(t['region'])for t in parts])
    tri=np.concatenate([p['tri']for p in parts])
    tri=quality(tri,region,owner)
    tri,region,owner=split(tri,region,owner,limit)
    tri=quality(tri,region,owner,3)
    print('new triangles',len(tri),flush=True)
    out=texture(b,tri,gain)
    j=owner.argsort(kind='stable')
    out=out[j];region=region[j]
    offsets=np.r_[0,np.bincount(owner).cumsum()]
    return [dict(tri=out[i:h],region=region[i:h]) for i,h in zip(offsets,offsets[1:])]

def surface(seed,layout,force=False):
    limit=float(os.getenv('LENGTH',4.93));gain=float(os.getenv('MICRO',.786))
    p=BAKE/'claybrick'/str(seed)/('dressed-%s-%.3f-%.3f.pkl'%(layout,limit,gain))
    if p.exists() and not force:return pickle.loads(p.read_bytes())
    parts=build(seed,layout,limit,gain)
    p.write_bytes(pickle.dumps(parts))
    return parts
if __name__=='__main__':
    for key in sys.argv[1:] or ['52','65']:
        surface(int(key),os.getenv('BLANK','D'),True)
