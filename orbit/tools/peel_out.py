"""Transfer the loose end caps of the ABS wall to a moving boundary solve.

Only the compacted core is part of the porous continuum. Three shells with
essentially intact webs sit outside that core. Track those using their
original convex envelopes and material-facing contact sites driven by the
deformed hexahedra. Local bursts at the damaged joint release a small
fraction of its estimated energy. All dimensions in mm and s.
"""
from archive import *
from solid import reduce_hull
from scipy.ndimage import map_coordinates
from scipy.spatial.transform import Rotation
import subprocess

def carrier(field,clock,k,added):
    U=field['u'];X=field['x']
    origin=X.min(0);scale=(field['dim']-1)/np.ptp(X,axis=0)
    # The two end bearing faces of the interior column. Neither is aligned
    # with the initial die axis; the upper courses are 8 mm further forward.
    points=[]
    for side in (-1,1):
        for y in np.linspace(1.97,48.03,15):
            z0=8.*np.clip((y-18.)/9.,0.,1.)
            for z in np.linspace(-5.84,5.84,6):
                points.append([side*29.718,y,z0+z])
    q=np.array(points)
    samples=[]
    for u in U:
        delta=u.reshape(*field['dim'],3)
        addr=((q-origin)*scale).T
        samples.append(q+np.stack([map_coordinates(delta[:,:,:,j],addr,order=1,mode='nearest') for j in range(3)],axis=1))
    sample=np.asarray(samples)
    age=np.interp(-clock[k:k+added+1,1],-field['gap'],np.arange(len(U)))
    i=np.minimum(len(sample)-2,age.astype('i'))
    loc=sample[i]+(sample[i+1]-sample[i])*(age-i)[:,None,None]
    rest=len(clock)-k-added-1
    return np.concatenate((loc,np.repeat(loc[-1:],rest,axis=0)))

def detach(field,clock,meta,data,member,target):
    k=meta['packing']['start']
    extra=meta['packing']['count']
    fps=meta['sampleHz']
    # Store the separate rigid solve outside the shell input folder; it
    # must never overwrite the first-stage flight paths.
    job=JOBS/'relief'/'39'
    job.mkdir(parents=True,exist_ok=True)
    ends=[25,35,50]
    centre=data['centre'][k]*.0005
    rot=Rotation.from_quat(data['rotation'][k])
    assert np.max(data['strain'][k,ends,:2])<.1
    assert np.min(data['peel'][k,np.array(ends)//2])>.75
    U=carrier(field,clock,k,extra)
    U.astype('f').tofile(job/'carrier.f32')
    spec=[]
    off=np.array([0.,.847,0.])
    params=[(0,[106.,0.,-51.],[3.84,1.,.7]),(23,[521.,179.,116.],[21.3,-13.,14.1]),(44,[-531.,188.,-142.],[4.96,11.81,22.48])]
    adjust=float(os.getenv('TOE','1.'))
    for i,j in enumerate(ends):
        first,v,w=params[i]
        r=rot[j]
        pos=centre[j]+r.apply(off)
        block=meta['blocks'][j//2]
        id=block[0]*2+j%2
        start=sum(q['n'] for q in meta['shapes'][:id])
        xyz=data['stock'][start:start+meta['shapes'][id]['n']]
        pts=xyz-[(8. if j%2 else -8.),4.8,0.]-off
        hull=reduce_hull(pts,158)
        mass=1.17658
        spec.append(dict(p=pos.tolist(),q=r.as_quat().tolist(),first=first,
                         v=(np.array(v)*adjust).tolist(),spin=(np.array(w)*adjust).tolist(),
                         points=(hull*.993).ravel().tolist(),envelope=hull.ravel().tolist(),extent=14.,
                         mass=mass,inertia=(mass*np.array([34.37,46.23,34.51])).tolist()))
    opt=dict(fullRig=True,die=meta['die'],iterations=7,listen=True,
              support=False,substeps=3,allowed=.0034,hz=573.,scale=16.,limit=16.,
              drag=.286,tumble=.788,skin=.023,bedBounce=.344,e=.38,mu=.361,
              carrier=dict(count=U.shape[1],radius=2.05))
    cfg=dict(fps=fps,gap=clock[k:,1].tolist(),spec=spec,options=opt)
    (job/'rigid.json').write_text(json.dumps(cfg))
    result=subprocess.run(['node','orbit/tools/rigid.mjs','relief','39'],check=True,stdout=subprocess.PIPE)
    raw=np.fromfile(job/'motion.f32','f').reshape(-1,len(ends),7)
    assert np.isfinite(raw).all()
    events=[]
    paths={}
    for i,j in enumerate(ends):
        member[j]=0
        f=spec[i]['first']
        row=raw[f:,i].astype('d')
        cut=(np.linalg.norm(row[:,3:],axis=1)<.5)|(row[:,1]<-168.)|(np.linalg.norm(row[:,[0,2]],axis=1)>662.)
        count=int(np.argmax(cut)) if np.any(cut) else len(row)
        live=count+f+k
        row=row[:count]
        Q=row[:,3:]
        turn=np.sum(Q[1:]*Q[:-1],axis=1)<0.
        Q[1:]*=np.cumprod(1.-2*turn)[:,None]
        if np.dot(Q[0],rot[j].as_quat())<0.:Q*=-1.
        rotation=Rotation.from_quat(Q)
        xyz=row[:,:3]-rotation.apply(off)
        assert np.linalg.norm(centre[j]-xyz[0])<.001
        delta=np.diff(xyz,axis=0)
        omega=(rotation[1:]*rotation[:-1].inv()).as_rotvec()
        moving=np.nonzero(np.linalg.norm(delta,axis=1)+6.6*np.linalg.norm(omega,axis=1)>.022)[0]
        last=int(moving[-1])+1 if len(moving) else 0
        t0=k+f
        t1=min(live-1,t0+last+round(.176*fps))
        if t1>t0:meta['detached'].append([j,t0/fps,t1/fps])
        paths[j]=(t0,live,xyz,rotation.as_quat())
        print('released',j,'speed %.3f m/s'%(fps*.001*np.linalg.norm(delta,axis=1).max()),
              'at',t0,'settled',t1,xyz[-1].round(2))
        if f:
            # Cohesive section 0.76 or 0.92 has already peeled at the
            # start of this stage. Only the final ligament gives way.
            events.append([t0/fps,5,j,j^1,*xyz[0],(1. if j%2 else -1.),0.,0.,.63,1.31,41.8])
    for e in json.loads((job/'approach.json').read_text()):
        t,i,j,energy,x,y,z,speed=e['row']
        n=np.array(e['info']['n'])
        if i<0:i,j,n=j,i,-n
        if i<0 or j==-5:continue
        events.append([t+k/fps,1 if j<0 else 0,ends[i],-1 if j<0 else ends[j],
                       x,y,z,*n,speed*.001,energy*1000.,speed*.0081])
    np.save(target/'end-taps.npy',np.asarray(events))
    return paths

def adapt(a,name,k,count,paths,loose):
    # Bodies already airborne must continue their own clock; adding a row
    # of repeated frames at full pressure would suspend a falling part.
    from packing import extend
    ext=extend(a,k,count)
    if name in ('centre','rotation','active','strain'):
        if len(loose):
            ext[k:len(a),loose]=a[k:,loose]
            ext[len(a):,loose]=a[-1,loose]
    for j,(start,end,xyz,q) in paths.items():
        if name=='peel':
            if start>k:
                r=np.linspace(0.,1.,start-k+1)
                base=a[k,j//2]
                ext[k:start+1,j//2]=np.rint(base+(32760-base)*r*r)
            ext[start:,j//2]=32760
        elif name=='centre':
            ext[start:end,j]=np.rint(2000.*xyz)
            ext[end:,j]=ext[end-1,j]
        elif name=='rotation':
            ext[start:end,j]=np.rint(32766.*q)
            ext[end:,j]=ext[end-1,j]
        elif name=='active':
            ext[start:end,j]=1;ext[end:,j]=0
    return ext
