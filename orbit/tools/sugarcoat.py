"""Pack full three-dimensional crack faces and material coordinates once
per mould. A motion table then carries local rigid poses plus the much
sparser matrix histories of pieces that underwent permanent compression."""
from smarties import *
from grains import Grains
def warp(p,r,g):
    # Advect an identical corrugated cut field on both pieces. Project
    # near-surface perturbations tangentially to keep the polished skin.
    x,y,z=p.T
    def rho(x):
        return ((np.linalg.norm(x[:,[0,2]],axis=1)/r[0])**g+(abs(x[:,1])/r[1])**g)**(1./g)
    radial=rho(p)
    a=np.sin(1.86*x+.65*y-1.844*z)+.411*np.cos(4.24*z+2.478*y)+.18*np.sin(7.93*y-.788*z+x)
    b=np.cos(1.36*z+2.72*y-x)+.39*np.sin(1.83*x+3.19*z)+.184*np.sin(3.51*x+6.72*z+2.77*y)
    c=np.cos(x*2.45-.895*y+1.67*z)+.482*np.sin(y*3.17-4.17*x)+.147*np.cos(8.7*z+x-3.1*y)
    k=np.stack((a,b,c),1)*(.107-.039*smooth((radial-.419)/.512))[:,None]
    v=p+k
    scale=radial/np.clip(rho(v),.021,None)
    change=1.+smooth((radial-.46)/.47)*(scale-1.)
    return v*change[:,None]

def facets(cell,c):
    f=cell['faces'];X=cell['points']
    G=c['t'];r=np.array([c['R'],c['H'],c['R']])
    surface=sorted({int(v) for face in f if face['key']<0 for v in face['ix']})
    hint=dict(zip(surface,range(len(surface))))
    triangles=[]
    lighting=[]
    corners=[]
    outer=X[surface]
    # True gradient of a Lamé solid of revolution in material space.
    v=outer/r
    grad=v*np.stack([np.linalg.norm(v[:,[0,2]],axis=1),abs(v[:,1]),np.linalg.norm(v[:,[0,2]],axis=1)],1)**(G-2.)/r
    corners.extend(outer);lighting.extend(unit(grad))
    for face in f:
        if face['key']<0:
            ix=[hint[x] for x in face['ix']]
            triangles.extend((ix[0],a,b) for a,b in zip(ix[1:],ix[2:]))
    boundary=len(corners)
    for face in f:
        if face['key']<0:continue
        p=X[face['ix']]
        center=p.mean(0)
        # Give broad cross sections relief. Preserve exact coordinates on
        # their common outside boundary, including T-junctions.
        loop=[]
        for a,b in zip(p,np.roll(p,-1,0)):
            loop.extend(np.linspace(a,b,int(np.ceil(np.linalg.norm(a-b)/2.74)),endpoint=False))
        n=len(loop)
        start=len(corners)
        corners.append(center)
        lighting.append(face['normal'])
        rings=max(1,int(np.ceil(np.linalg.norm(p-center,axis=1).max()/1.98)))
        for j in range(rings):
            corners.extend(center+(np.array(loop)-center)*((j+1)/rings))
            lighting.extend([face['normal']]*n)
            if not j:triangles.extend((start,start+i+1,start+1+(i+1)%n) for i in range(n))
            else:
                base=start+1+(j-1)*n
                for i in range(n):
                    x=base+i;y=base+(i+1)%n
                    triangles.extend(((x,x+n,y+n),(x,y+n,y)))
    p=np.array(corners)
    if c['t']<2.3:
        p=warp(p,r,G)
        v=p[:boundary]/r
        grad=v*np.stack([np.linalg.norm(v[:,[0,2]],axis=1),abs(v[:,1]),np.linalg.norm(v[:,[0,2]],axis=1)],1)**(G-2.)/r
        lighting[:boundary]=unit(grad)
    assert np.isfinite(p).all()
    return p,np.array(lighting),boundary,np.array(triangles)
def package(job,items,templates):
    table=[];V=[];N=[];I=[]
    for k in sorted(set(x['pattern'] for x in items)):
        pattern=templates[k]
        row=[]
        for cell in pattern['pieces']:
            p,normal,boundary,tri=facets(cell,pattern)
            row.append((len(p),boundary,len(tri)*3))
            V.append(p);N.append(normal);I.append(tri)
        table.append(dict(pattern=k,lengths=row))
    job.push('verts',np.vstack(V),precision=.000267)
    job.push('dir',np.vstack(N),precision=1./32760.)
    job.push('elements',np.vstack(I).astype('<u2'))
    job.meta.update(templates=table,objects=[(x['pattern'],round(x['s'],8),x['color']) for x in items])
    print('unique vertices',sum(len(p) for p in V),'triangles',sum(len(t) for t in I))
def poses(job,items,ids,templates,x,events):
    n=len(ids)
    F=x[:,:,7:16].reshape(job.n,n,3,3).swapaxes(2,3).astype(float)
    R=Rotation.from_quat(x[:,:,3:7].reshape(-1,4)).as_matrix().reshape(F.shape)
    volume=np.empty(n)
    B=np.empty((n,3,3))
    center=np.empty((n,3))
    for i,(index,k,a) in enumerate(ids):
        cell=templates[k]['pieces'][a]
        volume[i]=cell['V']
        B[i]=cell['axes']
        center[i]=cell['center']*items[index]['s']
    stretch=B@F@B.swapaxes(1,2)
    angle=R@B.swapaxes(1,2)
    offset=x[:,:,:3]-np.einsum('tnij,nj->tni',angle@stretch,center)
    # Use one continuous skin on intact pieces before their own first break.
    # Individual translational & angular compliance is left unchanged as soon
    # as there is a crack or permanent set.
    cuts=events[events[:,0]==0]
    for i,item in enumerate(items):
        first=min((a[1] for a in cuts if ids[int(a[2])][0]==i),default=99.)
        mask=np.array([row[0]==i for row in ids])
        M=np.average(angle[:,mask],axis=1,weights=volume[mask])
        mean=Rotation.from_matrix(M).as_matrix()
        v=np.average(offset[:,mask],axis=1,weights=volume[mask])
        t=smooth((first-job.t)/.025)[:,None,None]
        offset[:,mask]+=(v[:,None,:]-offset[:,mask])*t
        angle[:,mask]+=(mean[:,None,:,:]-angle[:,mask])*t[:,:,:,None]
    q=Rotation.from_matrix(angle.reshape(-1,3,3)).as_quat().reshape(job.n,n,4)
    sign=np.where((q[1:]*q[:-1]).sum(2)<0,-1.,1.)
    q[1:]*=np.cumprod(sign,0)[:,:,None]
    assert (q[1:]*q[:-1]).sum(-1).min()>.01
    q=np.concatenate((offset,q),axis=2)
    # Omit material histories that never deviated from the identity.
    live=np.flatnonzero(x[-1,:,16]>1.e-7)
    chart=stretch[:,live].reshape(job.n,len(live),9)
    if len(live):
        job.push('stretch',chart,True,max(.000051,np.max(abs(chart))/32760.))
        job.push('subset',live.astype('<u2'))
    job.push('life',np.tile([0,job.n],(n,1)).astype('<u2'))
    job.push('motion',q,True,[max(.0031,float(v)/32760.) for v in np.max(abs(offset),axis=(0,1))]+[1./32765]*4)
    print('deform',len(live),'max abs',np.max(abs(offset),axis=(0,1)))
def finish(seed,folder):
    inp=pickle.loads((folder/'batch.pkl').read_bytes())
    job=inp['job'];templates=inp['templates'];ids=inp['ids'];items=inp['items'];die=inp['die']
    size=seed!=52
    motion=np.fromfile(folder/'motion.bin',dtype='<f').reshape(job.n,len(ids),17)
    q=np.loadtxt(folder/'load.dat')
    assert np.isfinite(motion).all() and q.shape==(job.n,9)
    allEvents=np.loadtxt(folder/'sounds.dat')
    cracks=allEvents[allEvents[:,0]==0]
    print(len(cracks),'breaks out of',q[0,3])
    job.gap=q[:,1]
    job.h=job.gap[job.at(job.contact)];job.top=job.gap.max()
    job.F=gaussian_filter1d(q[:,2],.697)
    job.F[job.t<job.contact]=0.;job.F[job.t>=job.release+.04]=0.
    job.meta.update(H=templates[0]['H'],exponent=templates[0]['t'])
    job.meta.update(height=job.h,die=die,hz=job.fps,giant=size,first=cracks[0,1])
    exposed=np.full(len(ids),99.,dtype='<f')
    for _,t,a,b,*_ in cracks:
        for w in (int(a),int(b)):exposed[w]=min(exposed[w],t)
    job.push('exposed',exposed)
    package(job,items,templates)
    poses(job,items,ids,templates,motion,allEvents)
    grains=Grains(job,die,e=.387,slide=.759,drag=.00243,roll=1051)
    u=job.u
    # Cracks free flecks of hard glaze, white sugar and brown confection.
    for _,t,a,b,x,y,z,w,h in cracks:
        k,r,idx=ids[int(a)]
        outer=templates[r]['pieces'][idx]['skin'] or templates[r]['pieces'][ids[int(b)][2]]['skin']
        strength=min(1.58,.187+(w/.099)**.39*.65+.09*(h/4.)**.75)
        job.event(t,'peel' if outer else 'snap',x,z,strength,area=h,work=w,item=k)
        count=round(u(.49,2.79)*(2.06 if size else 1.)*(.64+strength*.69))
        for _ in range(count):
            tone=items[k]['color'] if outer and u()<.611 else (7 if outer and u()<.72 else 8)
            bias=np.array([x,z])/max(13.,np.hypot(x,z))*u(.16,.911)
            scale=(1.64 if size else 1.)*(1.23 if tone==8 else 1.)
            grains.spray(t,[x,y,z],1,.49+h*.16,(49,413*(.81+strength*.51)),
                         (.069*scale,.386*scale),tone,bias=bias,aspect=(.18,.86),delay=.012)
    grains.send()
    slide=np.zeros(job.n);texture=np.zeros(job.n)
    # Cap the acoustic energy by the resolved kinetic energy of the two
    # neighbouring pieces. Constraint impulses can be large even at rest,
    # e.g. between anvil and faces still under compression.
    radius=np.array([np.linalg.norm(templates[r]['pieces'][a]['hull'],axis=1).max()*items[k]['s'] for k,r,a in ids])
    mass=np.array([templates[r]['pieces'][a]['V']*.00132*items[k]['s']**3 for k,r,a in ids])
    change=np.diff(motion[:,:,:7],axis=0,prepend=motion[:1,:,:7])
    kinetic=np.sqrt(np.sum(change[:,:,:3]**2,2)+np.sum(change[:,:,3:7]**2,2)*radius[None,:]**2*1.51)*job.fps
    kinetic=np.maximum(kinetic,np.r_[kinetic[1:],kinetic[-1:]])
    def impact(f,a,b):
        s=kinetic[f,a];weight=mass[a]
        if b<len(ids):
            s+=kinetic[f,b]
            weight=1./(1./weight+1./mass[b])
        return s,weight
    candidates={}
    for tag,t,a,b,x,y,z,speed,J in allEvents:
        k,r,idx=ids[int(a)]
        f=job.at(t)
        shell=templates[r]['pieces'][idx]['skin']
        if tag==2:texture[f]+=min(2.4,speed*1.89);continue
        if tag!=1:continue
        steel=b>=len(ids)
        rate,weight=impact(f,int(a),int(b))
        if rate<17.:continue
        speed=min(speed,rate*1.42)
        power=.5*speed*min(J/18.,speed*weight)*1.e-6
        slide[f]+=np.sqrt(max(0.,power))
        key=(k,steel,int(t*74.))
        if power>.0000161 and (key not in candidates or power>candidates[key][0]):
            candidates[key]=(power,t,x,z,shell,speed)
    for (item,steel,step),(p,t,x,z,shell,speed) in candidates.items():
        gain=min(1.26,(p/.00164)**.452*.63)
        job.event(t,'skit',x,z,gain,steel=steel,shell=shell,speed=speed,item=item)
    def band(a):
        a=gaussian_filter1d(a,2.)
        return np.minimum(1.,a/max(.005,np.percentile(a,98.)))
    rolls=np.zeros(job.n)
    for i,item in enumerate(items):
        subset=[a for a,k in enumerate(ids) if k[0]==i]
        # Soft rolling and small bumps, including the gravity-driven
        # escape of whole pieces before the brittle onset.
        centre=np.mean(motion[:,subset,:3],axis=1)
        speed=np.linalg.norm(np.diff(centre[:,::2],axis=0,prepend=centre[:1,::2]),axis=1)*job.fps
        onset=float(np.min(exposed[subset]))
        v=np.minimum(speed,61.)*smooth((onset+.072-job.t)/.111)
        rolls+=v
        last=-.5
        for h in range(1,job.n-2):
            t=job.t[h]
            if t<job.contact-.004 or t>onset or t-last<.055:continue
            if v[h]>=9.8 and v[h-1]<v[h] and v[h+1]<=v[h]:
                change=max(0.,v[h]-v[h+2])
                if change>2.85:
                    last=t
                    job.event(t,'roll',*centre[h,::2],min(.91,np.sqrt(change/33.)))
    job.extra(roll=band(rolls),chatter=band(slide),shear=band(texture),failed=1.-q[:,3]/q[0,3])
    first=cracks[0,1]
    job.cue(first,'糖衣剥落',.056)
    middle=cracks[len(cracks)//2,1]
    if middle>first+.28:job.cue(middle,'巧克力断开',.053)
    if job.bottom>middle+.24:job.cue(job.t[np.argmax(job.F)],'碎片压实')
    job.finish(dict(origin=folder.name,items=len(items),pieces=len(ids),bonds=int(q[0,3]),broken=len(cracks),
                    pressurePeak=float(job.F.max()),minDeterminant=float(np.linalg.det(motion[:,:,7:16].reshape(-1,3,3)).min()),
                    uncorrectedProxyPairMax=q[1:,5].max(),uncorrectedProxyPressMax=q[1:,6].max()))
if __name__=='__main__':
    for v in sys.argv[1:]:finish(int(v),target(v))
