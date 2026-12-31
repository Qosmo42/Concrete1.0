"""Select and release already torn ABS flanges.

Candidates are not added on top of the packing. A selected flap is a
closed piece of its original shell. At release its actual deformed vertices
and normals become its rigid reference, cut faces and corner radii intact.
"""
from unpack import *
import subprocess
from scipy.spatial import cKDTree,ConvexHull
from scipy.spatial.transform import Rotation
from scipy.ndimage import map_coordinates
from solid import reduce_hull
from densify import sat,smooth

def snapshot(seed,capture=False):
    proc=['node','orbit/tools/wing_frames.mjs',str(seed)]
    if capture:proc+=['capture']
    subprocess.run(proc,check=True)

def choose(path,meta,take,pathfield,parts):
    field=np.load(pathfield)
    packed=meta['packing']
    n=packed['steps']
    size=np.array(packed['nodes'])
    samples=field['u'][:n].reshape(n,*size,3)
    seed=meta['seed']
    K=packed['start'];length=packed['count']
    rng=np.random.default_rng(int(os.getenv('LIPS',5369))+seed)
    u=rng.uniform
    before=np.fromfile(path/'lip-rest.f32','f').reshape(-1,3).astype(float)
    after=np.fromfile(path/'lip-start.f32','f').reshape(-1,3).astype(float)
    shift=np.array([3.,0.,4.]) if seed==52 else np.array([0.,0.,4.])
    allVertices=np.concatenate([after[p['first']:p['last']] for p in parts[::3]])
    m=allVertices-shift
    top=take['clock'].reshape(-1,4)[K:K+length+1,1]
    choices=[]
    scores=[]
    for slot,p in enumerate(parts):
        a=p['base'];b=a+p['count']
        j=p['i']
        # Find matching cut vertices on the two material surfaces.
        i0=p['first'];i1=parts[3*(slot//3)]['base']
        ds,v=cKDTree(before[i0:i1]).query(before[a:b])
        seam=ds<.003
        if seam.sum()<8:continue
        gap=np.linalg.norm(after[i0+v[seam]]-after[a:b][seam],axis=1)
        tear=np.quantile(gap,.863)
        P=after[a:b]
        centre=P.mean(0)
        c0=centre-shift
        if centre[1]<1.7 or centre[1]>top[0]-1.1:continue
        # A free path must exist at the exposed side of the packing.
        coat=after[i0:p['last']].mean(0)
        main=c0 if seed==52 else c0*np.array([.116,0.,1.])
        d=(centre-coat)*.64+main*.36;d[1]=0.
        d=d/np.linalg.norm(d)
        mask=(abs(m[:,1]-centre[1])<=2.91)
        X=m[mask]-c0
        strip=abs(X[:,0]*d[2]-X[:,2]*d[0])<4.92
        distance=X[strip]@d
        behind=np.quantile(distance,.971)
        if behind>4.57:continue
        # Sample the strain in adjoining hexahedra, and fit a local
        # deformation gradient in the undeformed tangent directions.
        source=(P-packed['origin'])*packed['scale']
        addr=source.T[:,::6]
        track=np.stack([P[::6]+np.stack([map_coordinates(x[:,:,:,j],addr,order=1,mode='nearest') for j in range(3)],axis=1)for x in samples])
        B=P[::6]-P[::6].mean(0)
        G=np.linalg.pinv(B)@(track-track.mean(1)[:,None])
        principal=np.linalg.svd(G,compute_uv=False)
        strain=np.maximum.accumulate(np.log(principal[:,0].clip(1.)))
        limit=u(.052,.428 if seed==52 else .506)*(.999-.29*sat(tear))
        good=np.nonzero(strain>limit)[0]
        if not len(good):continue
        k=good[0]
        lift=np.interp(limit,strain,field['gap'][:n])
        onset=K+int(np.searchsorted(-top,-lift))
        score=tear*.812+u(-.72,.91)-.174*behind+.124*abs(c0[0]*d[0]+c0[2]*d[2])
        scores.append([slot,tear,behind,score])
        if tear<.289:continue
        choices.append(dict(slot=slot,i=j,frame=onset,score=score,
                     strain=limit,side=d.tolist(),x=centre.tolist(),gap=tear))
    candidates=sorted(choices,key=lambda q:-q['score'])
    picked=[]
    for q in candidates:
        if any(abs(q['frame']-a['frame'])<11 or a['i']==q['i'] or
               np.linalg.norm(np.array(q['x'])-a['x'])<7.6 for a in picked):continue
        picked.append(q)
        if len(picked)>=(19 if seed==52 else 14):break
    picked=sorted(picked,key=lambda q:q['frame'])
    print('surface',len(scores),'torn',len(choices),'released',len(picked),
          'ten after onset',[(p['frame']-K,p['i'])for p in picked[:10]])
    (path/'slits.json').write_text(json.dumps(picked))
    return picked


def barrier(meta,field,gap):
    # Track the interior advancing faces, not the extreme open lips where
    # new flaps have just detached. These contacts stop inward rebounds.
    profile=meta['packing']
    N=profile['steps']
    knots=np.array(profile['nodes'])
    height=profile['height']
    pts=[]
    wall=not meta['tower']
    r=2.42 if wall else 3.15
    for y in np.arange(r,height,r*1.75):
        z0=8.*sat((y-17.)/11.) if wall else 4.
        x0=0. if wall else 3.
        W,D=(26.,3.07) if wall else (18.63,18.51)
        for sign in [-1,1]:
            for i in range(12 if wall else 8):
                x=x0+W*(2.*i/(11 if wall else 7)-1.)
                pts.append([x,y,z0+sign*D])
            for i in range(1,2 if wall else 7):
                z=z0+D*(2.*i/(2 if wall else 7)-1.)
                pts.append([x0+sign*W,y,z])
    pts=np.array(pts)
    addr=((pts-profile['origin'])*profile['scale']).T
    p=[]
    for x in field['u'][:N].reshape(N,*knots,3):
        p.append(pts+np.stack([map_coordinates(x[:,:,:,j],addr,order=1,mode='nearest') for j in range(3)],axis=1))
    p=np.array(p)
    increment=np.interp(-np.minimum.accumulate(gap),-field['gap'][:N],np.arange(N))
    a=np.minimum(N-2,increment.astype('i'))
    loc=p[a]+(p[a+1]-p[a])*(increment-a)[:,None,None]
    return loc,r

def bed_face(trace,cloud,w):
    """Find the nearest stable hull face supporting the centre of mass.
    Bring the last small rock to that pose. Skip sliding pieces, pieces
    leaning on another support and those on the edge of the work table."""
    if len(trace)<w+2 or np.linalg.norm(trace[-1,[0,2]])>180:return False
    xyz=cloud[:,:3]
    old=Rotation.from_quat(trace[-1,3:])
    lo=np.min(old.apply(xyz)[:,1])+trace[-1,1]
    if abs(lo)>.133:return False
    hull=ConvexHull(xyz)
    normals=hull.equations[:,:3];r=-hull.equations[:,3]
    axis=old.apply(normals)
    t=np.nonzero((axis[:,1]<-.977)&(r<trace[-1,1]+.104))[0]
    if not len(t):return False
    f=hull.simplices[t]
    p=xyz[f[:,0]];a=xyz[f[:,1]]-p;b=xyz[f[:,2]]-p
    q=normals[t]*r[t,None]-p
    dot=lambda A,B:np.sum(A*B,axis=1)
    aa=dot(a,a);ab=dot(a,b);bb=dot(b,b)
    det=aa*bb-ab*ab
    u=(dot(a,q)*bb-dot(b,q)*ab)/np.maximum(det,1.e-20)
    v=(dot(b,q)*aa-dot(a,q)*ab)/np.maximum(det,1.e-20)
    face=t[(det>.000001)&(u>=0.)&(v>=0.)&(u+v<=1.)]
    if not len(face):return False
    ix=face[np.argmin(axis[face,1]+.002*r[face])]
    z=np.cross(axis[ix],[0.,-1.,0.])
    size=np.linalg.norm(z)
    angular=z*(np.arcsin(min(1.,size))/max(1.e-13,size))
    final=Rotation.from_rotvec(angular)*old
    alpha=smooth(np.linspace(.0,1.,w))
    current=Rotation.from_quat(trace[-w:,3:])
    vector=(final*current.inv()).as_rotvec()
    poses=Rotation.from_rotvec(vector*alpha[:,None])*current
    q=poses.as_quat()
    q[np.sum(q*trace[-w:,3:],axis=1)<0]*=-1.
    trace[-w:,3:]=q
    floor=-np.min((poses.as_matrix()[:,1]@xyz.T),axis=1)
    trace[-w:,1]+=(floor+.00027-trace[-w:,1])*alpha
    return True

def release(meta,clock,fieldfile,parts,options,target):
    seed=meta['seed']
    K=meta['packing']['start'];fps=meta['sampleHz']
    base=np.fromfile(target/'lip-frozen.f32','f').reshape(-1,6)
    dest=JOBS/'peel'/str(seed)
    dest.mkdir(exist_ok=True,parents=True)
    floor=clock[K:,1]
    volume=np.load(fieldfile)
    barrier_path,radius=barrier(meta,volume,floor)
    barrier_path.astype('<f4').tofile(dest/'carrier.f32')
    spec=[]
    local=[]
    record=[]
    start=0
    rng=np.random.default_rng(72156+seed)
    u=rng.uniform
    gain=float(os.getenv('CHIP_SPEED','1.'))
    for i,q in enumerate(options):
        shape=parts[q['slot']]
        count=shape['count']
        cloud=base[start:start+count].astype('d')
        start+=count
        # Freeze both the retained creases and the newly exposed jagged
        # seam. Approximate the centre of mass by the hull vertices.
        xyz=cloud[:,:3]
        st=ConvexHull(xyz)
        center=np.mean(xyz[st.vertices],axis=0)
        xyz-=center
        nf=cloud[:,3:]
        size=np.linalg.norm(xyz,axis=1).max()
        mass=np.clip(.001047*st.volume*.783,.025,.147)
        masspoints=xyz[st.vertices]
        inertia=mass*np.mean((masspoints*masspoints)[:,[1,2,0]]+(masspoints*masspoints)[:,[2,0,1]],axis=0)*.691
        pts=reduce_hull(xyz,136)
        a=np.array(q['side']);h=np.array([-a[2],0.,a[0]])
        speed=gain*(u(175.,548.)+88*min(2.15,q['gap'])+u(80,321.)*q['strain'])
        v=speed*(a+h*u(-.43,.43))+np.array([.0,u(-102.,182.),0.])
        spin=rng.normal(0.,u(32.,99.),3)
        spec.append(dict(first=q['frame']-K,extent=size+.02,
                    points=(pts*.96).ravel().tolist(),envelope=pts.ravel().tolist(),
                    p=center.tolist(),q=[.0,.0,.0,1.],v=v.tolist(),spin=spin.tolist(),mass=mass,
                    inertia=inertia.tolist(),mu=u(.233,.442),e=u(.308,.562),drag=u(.463,.931),tumble=u(1.51,2.13)))
        local.append(cloud)
        record.append([shape['base'],count,q['frame'],q['i']])
    assert start==len(base) and len(local)
    opt=dict(fullRig=True,die=meta['die'],iterations=6,listen=True,substeps=3,allowed=.0024,
          support=False,hz=581.,scale=7.25,limit=4.7,skin=.017,bedBounce=.317,e=.42,mu=.36,minSoundSpeed=28.,
          carrier=dict(radius=radius,count=barrier_path.shape[1]))
    doc=dict(gap=floor.tolist(),fps=fps,spec=spec,options=opt)
    (dest/'rigid.json').write_text(json.dumps(doc))
    subprocess.run(['node','orbit/tools/rigid.mjs','peel',str(seed)],check=True,stdout=subprocess.DEVNULL)
    n=len(spec)
    data=np.fromfile(dest/'motion.f32','f').reshape(-1,n,7)
    results=[]
    supported=0
    vmax=0.
    extent=[]
    rest=[]
    hit=[]
    for i,row in enumerate(spec):
        frame=int(row['first'])
        t0=K+frame
        trace=data[frame:,i].astype('d')
        assert np.max(abs(trace[0,:3]-row['p']))<.00001
        invalid=(np.linalg.norm(trace[:,3:],axis=1)<.5)|(trace[:,1]<-167.)|(np.linalg.norm(trace[:,[0,2]],axis=1)>671.)
        steps=int(np.argmax(invalid)) if np.any(invalid) else len(trace)
        trace=trace[:steps]
        V=np.linalg.norm(np.diff(trace[:,:3],axis=0),axis=1)*fps
        vmax=max(vmax,np.max(V))
        p=trace[:,3:]
        sign=np.where(np.sum(p[1:]*p[:-1],axis=1)<0,-1.,1.)
        p[1:]*=np.cumprod(sign)[:,None]
        spin=(Rotation.from_quat(p[1:])*Rotation.from_quat(p[:-1]).inv()).magnitude()*fps
        # The faceted edge of a resting chip can excite a contact pair
        # below one hundredth of a mm per step. Measure persistent travel
        # as well as fast impulses, instead of recording solver jitter.
        w=round(.027*fps)
        from scipy.ndimage import uniform_filter1d
        m=round(.048*fps)
        motion=uniform_filter1d(trace,m,axis=0,mode='nearest')
        span=np.linalg.norm(motion[m:,:3]-motion[:-m,:3],axis=1)
        angle=2*np.linalg.norm(motion[m:,3:]-motion[:-m,3:],axis=1)
        moving=np.flatnonzero((span>.097)|(angle>.094))
        impulse=np.flatnonzero((V>58.)|(spin>33.))
        running=np.r_[moving+m,impulse+1]
        if len(running) and steps==len(data)-frame:
            steps=min(steps,int(max(running))+round(.079*fps)+1)
            # Freeze at the most stable pose in the settled interval.
            j=np.arange(steps-w,steps)
            cost=np.linalg.norm(trace[j,:3]-motion[j,:3],axis=1)+row['extent']*np.linalg.norm(p[j]-motion[j,3:],axis=1)
            steps=int(j[np.argmin(cost)])+1
        extent.append(np.linalg.norm(trace[-1,[0,2]]))
        rest.append(np.linalg.norm(trace[steps-1,:3]-trace[steps-1-w,:3])*fps/w)
        trace=trace[:steps]
        if not np.any(invalid):
            supported+=int(bed_face(trace,local[i],round(.042*fps)))
        results.append(trace)
        record[i]+=[len(trace),int(np.any(invalid))]
        index=i+meta['half']
        meta['detached'].append([index,t0/fps,(t0+len(trace)-1)/fps])
        hit.append([t0/fps,index,*trace[0,:3],row['mass'],np.linalg.norm(row['v']),options[i]['gap'],options[i]['strain']])
    impacts=[]
    for e in json.loads((dest/'approach.json').read_text()):
        t,i,j,E,x,y,z,v=e['row']
        if i<0:i,j=j,i
        if i<0:continue
        if t>(spec[i]['first']+len(results[i])-1)/fps:continue
        impacts.append([K/fps+t,meta['half']+i,j,E,x,y,z,v])
    np.savez_compressed(target/'lips.npz',fracture=np.array(hit),contacts=np.array(impacts))
    print('flanges',len(record),'on hull face',supported,'max m/s',round(vmax*.001,3),'end speed',round(max(rest),3),
          'last radius',np.quantile(extent,[0,.25,.75,1.]).round(2),'contacts',len(impacts))
    assert vmax<4103.
    return record,np.vstack(local),np.vstack(results)

def add(out,seed,clock,filename):
    d=JOBS/'bricks'/str(seed)
    snapshot(seed)
    m,take=unpack('bricks-'+str(seed))
    parts=json.loads((d/'parts.json').read_text())
    picks=choose(d,m,take,filename,parts)
    snapshot(seed,True)
    record,cloth,motion=release(out.meta,clock,filename,parts,picks,d)
    out.meta['splits']=record
    out.push('flaps',cloth,False,[.00073]*3+[1./32760.]*3)
    wear=np.fromfile(d/'lip-wear.f32','f').reshape(-1,2)
    assert len(wear)==len(cloth)
    out.push('discolor',np.rint(255*wear.clip(0.,1.)).astype('u1'))
    out.push('releases',motion.astype('<f4'))
