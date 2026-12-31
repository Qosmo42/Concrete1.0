"""Post-fracture mechanics of a paper sleeve. Each surviving group of
sections is handed off together when it reaches the edge of the platter.
Use the current deformation for its inertia, contacts and spin, retaining
its linear and angular momentum during the change of solver."""
from wax import *

def sizes(meta):
    widths=[];radii=[];tips=[]
    for rod in meta['rods']:
        h=np.asarray(rod['edges'])
        tip=np.clip((h-rod['length']+10.3)/10.3,0.,1.)
        r=rod['radius']*(1.-tip)+1.13*tip
        if rod['tip']==False:r[:]=rod['radius']
        widths.extend(np.diff(h))
        radii.extend((r[:-1]+r[1:])*.5)
        tips.extend(np.c_[r[:-1],r[1:]])
    return np.array(widths),np.array(radii),np.array(tips)

def groups(meta,e):
    seams={int(i):t for k,t,i,*_ in e if k==0}
    for rod in meta['rods']:
        a=start=rod['first']
        end=start+len(rod['edges'])-1
        for j in range(a,end):
            if j+1==end or j in seams:
                start=max(seams.get(a-1,0.),seams.get(j,0.))
                yield start,np.arange(a,j+1)
                a=j+1

def spill(c,meta,e,a,gap):
    n=a.shape[1]
    known=(c.folder/'felt.bin').exists()
    if not known:return [],np.full(n,len(a))
    vel=np.memmap(c.folder/'felt.bin','f',mode='r',shape=(len(a),n,9))
    width,r,perimeter=sizes(meta)
    mass=pi*r*r*width*.000982
    at=np.full(n,len(a))
    specs=[];sets=[]
    t=np.arange(24)*pi/12
    ring=np.c_[np.cos(t),np.zeros_like(t),np.sin(t)]
    for birth,ids in groups(meta,e):
        flight=np.hypot(a[:,ids,0],a[:,ids,2]).max(1)>172.3
        if not flight.any():continue
        k=max(int(flight.argmax()),c.at(birth)+1)
        if k+3>=len(a):continue
        w=mass[ids];w0=w.sum()
        weights=w/w0
        at[ids]=k
        state=a[k,ids].astype(float)
        frame=Rotation.from_quat(state[:,3:7]).as_matrix()
        p=state[:,:3]
        U=vel[k,ids,3:6].astype(float)
        S=vel[k,ids,6:].astype(float)
        center=weights@p;u=weights@U
        rel=p-center
        I=np.zeros((3,3));L=np.zeros(3)
        env=[];colliders=[]
        for b,j in enumerate(ids):
            x,y,z,g=state[b,7:11]
            F=frame[b]@np.array([[x,0,g],[0,y,0],[g,0,z]])
            M=F@np.diag([r[j]**2/4,width[j]**2/12,r[j]**2/4])@F.T
            C=w[b]*(np.trace(M)*np.eye(3)-M)
            d=rel[b]
            I+=C+w[b]*(d@d*np.eye(3)-np.outer(d,d))
            L+=C@S[b]+w[b]*np.cross(d,U[b]-u)
            hull=np.vstack([ring*perimeter[j,t]+[0,(t-.5)*width[j],0] for t in range(2)])@F.T
            body=hull+d
            # Two separate hulls for body-body contact and for the turned
            # surfaces of the support. The latter includes the paper.
            shell=body+.065*hull/np.maximum(.1,np.linalg.norm(hull,axis=1,keepdims=True))
            colliders.append(dict(points=body.ravel().tolist(),envelope=shell.ravel().tolist()))
            env.extend(shell)
        spin=np.linalg.solve(I,L)
        eig,axes=np.linalg.eigh(I)
        if np.linalg.det(axes)<0:axes[:,0]*=-1.
        extent=np.linalg.norm(env,axis=1).max()
        specs.append(dict(first=k,p=center.tolist(),q=[0.,0.,0.,1.],v=u.tolist(),spin=spin.tolist(),extent=extent,
                    parts=colliders,mass=w0,inertia=eig.tolist(),frame=Rotation.from_matrix(axes).as_quat().tolist(),
                    e=.217,mu=.29))
        sets.append((ids,k,rel,Rotation.from_matrix(frame)))
    if not specs:return [],at
    path=BAKE/'crayons'/str(c.seed)
    options=dict(fullRig=True,listen=True,iterations=10,substeps=6,support=False,allowed=.002,hz=536.,scale=5.,
                 drag=2.74,tumble=7.61,limit=1.23,skin=.009,mu=.388,e=.174,bedBounce=.172,die=meta['die'])
    (path/'rigid.json').write_text(json.dumps(dict(options=options,spec=specs,fps=c.fps,gap=gap.tolist())))
    subprocess.run(['node','orbit/tools/rigid.mjs','crayons',str(c.seed)],stdout=subprocess.DEVNULL,check=True)
    record=np.fromfile(path/'motion.f32','f').reshape(len(a),len(sets),7)
    for i,(ids,k,rel,orientation) in enumerate(sets):
        m=record[k:,i].copy()
        alive=(m[:,1]>-185)&(np.linalg.norm(m[:,3:7],axis=1)>.79)
        assert alive[0]
        if not alive.all():
            q=int(np.argmax(~alive))
            m[q:]=m[q-1]
        p=m[:,:3];q=Rotation.from_quat(m[:,3:])
        assert np.max(abs(p[0]-specs[i]['p']))<.005
        for b,j in enumerate(ids):
            a[k:,j,:3]=p+q.apply(rel[b])
            a[k:,j,3:7]=(q*orientation[b]).as_quat()
            a[k:,j,7:]=a[k,j,7:]
    clicks=[]
    for d in json.loads((path/'approach.json').read_text()):
        t,i,j,work,x,y,z,speed=d['row']
        if i<0:i,j=j,i
        if i>=0:
            ids=sets[i][0]
            idx=ids[np.argmin(np.linalg.norm(a[c.at(t),ids,:3]-[x,y,z],axis=1))]
            clicks.append([t,int(idx),-1 if j<0 else int(sets[j][0][0]),work,x,y,z,speed])
    print('edge',len(sets),'loose sections',sum(len(x[0]) for x in sets),'hits',len(clicks),'last y range',a[-1,:,1].min(),a[-1,:,1].max())
    return clicks,at

def windows(c,m,e,a):
    n=a.shape[1]
    keys=[]
    r=np.hypot(a[:,:,0],a[:,:,2])
    width,rad,_=sizes(m)
    change=np.abs(np.diff(a[:,:,11],axis=0))
    for birth,ids in groups(m,e):
        # Start after the last external bond parts. Do not let a loose
        # track carry future compression under a stationary tool.
        if not birth:continue
        at=c.at(birth)+1
        v=r[:,ids].mean(1)
        if v[-1]<m['die']*.89:continue
        elapsed=np.flatnonzero(change[:,ids].max(1)>.001)
        if len(elapsed):at=max(at,int(elapsed[-1])+1)
        near=(r[:,ids]<m['die']+rad[ids])&(a[:,ids,1]+np.maximum(rad[ids],width[ids]*.5)+.31>c.gap[:,None])
        gate=np.flatnonzero(near.any(1))
        if len(gate):at=max(at,int(gate[-1])+1)
        rr=np.flatnonzero((v>m['die']*.58)&(np.gradient(v)*c.fps>11.)&(c.t>=at/c.fps))
        if not len(rr):continue
        first=int(rr[0])
        if first+7>=c.n:continue
        delta=a[first:,ids,:3]-a[-1,ids,:3]
        q=1.-abs((a[first:,ids,3:7]*a[-1,ids,3:7]).sum(2))
        err=((delta**2).sum(2)>.018)|(q>.00017)
        span=np.flatnonzero(err.any(1))
        if len(span)<3:continue
        stop=min(c.n-1,first+int(span[-1])+27)
        keys.extend([[int(j),float(c.t[first]),float(c.t[stop])] for j in ids])
    c.meta.update(detached=keys,half=n,sampleHz=c.fps)
    print('released',len(keys),'of',n,'sections',len(set((t,end)for j,t,end in keys)),'groups')
    return keys
