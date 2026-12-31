"""Mechanical progression for the two wood-splitting tools.
Material quantities use mm, g, seconds and newtons. The advance of the crack
is authored. Its resistance, elastic opening, and change of support are
coupled to that advance. After release the pieces are independent bodies.
"""
from timber_surface import *
import subprocess,time
from scipy.optimize import brentq

def setup(b):
    birch=b.white
    c=Job('timber',b.seed,b.H,down=3.752 if birch else 3.436,approach=.512,hold=.351,up=1.164,pause=.332,
          fps=240,clearance=24.65)
    # Slow loaded cut, sudden loss of resistance, fast free stroke.
    splitDepth=35.31 if birch else 31.84
    release=round((2.364 if birch else 2.12)*c.fps)/c.fps
    idx=c.at(release)
    x=(c.t-c.contact)/(release-c.contact)
    v0=splitDepth/(release-c.contact)
    drive=clamp(x)
    attack=.179
    drive=drive*(1.+attack*drive**2*(1.-drive))
    drive+=.039*drive*(1.-drive)*np.sin(17.3*drive)
    lower=1.08 if birch else 1.23
    c.gap-=drive*splitDepth
    c.gap-=(c.h-splitDepth-lower)*linear_ramp((c.t-release)/(c.bottom-release),.211)
    c.gap+=(c.top-lower)*c.unload
    depth=np.minimum(splitDepth,np.maximum(.0,c.h-c.gap))
    depth[idx:]=splitDepth
    # Each short arrest has its own strength. Splitting work is shared by
    # the long fracture, local crushing on entry, and sliding of the cheeks.
    trace=[(.059,.062,.043),(.176,.232,.041),(.318,.431,.093),(.47,.537,.042),
           (.614,.754,.079),(.752,.858,.094),(.87,.938,.05),(.98,1.,.02)]
    if birch:trace=[(.044,.041,.031),(.123,.168,.052),(.234,.277,.021),(.301,.439,.039),
           (.412,.59,.074),(.516,.687,.043),(.687,.766,.037),(.816,.832,.051),(.916,.913,.046),(.978,1.,.022)]
    f=np.zeros(c.n);strength=np.zeros(c.n)
    old=0.
    for j,(at,end,span) in enumerate(trace):
        q=smooth((drive-at)/span)
        delta=end-old
        f+=delta*q
        # Drop and recover around each unstable opening.
        scale=(.127+2.01*delta)
        strength+=scale*np.exp(-((drive-at+.006)/(span*.151+.044))**2)
        strength-=.36*scale*np.exp(-((drive-at-span*.915)/.0254)**2)
        a=np.argmax(drive>=at);hit=at+.46*span
        r=c.t[np.argmax(drive>=hit)]
        c.event(r,'cleave',0.,b.R*np.sin(1.613*j-.736),.5+delta*4.,
                depth=float(depth[a]),low=float(b.H*(1.-end)),high=float(b.H*(1.-old)),slot=j,delta=delta,duration=float(c.t[np.argmax(drive>=at+span)]-c.t[a]))
        old=end
    growth=.92*f+.08*drive
    growth[idx:]=1.
    area=(4 if birch else 2)*b.R*b.H
    # Effective toughness in N/mm, plus plastic work in the crushed
    # groove and friction against the sloping steel cheeks.
    toughness=1.17 if birch else .83
    fracture=area*toughness
    seat=smooth(depth/2.93)
    track=c.u(-1.,1.,size=c.n)
    tooth=gaussian_filter1d(track,1.077)
    force=seat*((.41+strength)*fracture/splitDepth+(.47+1.23*(1.-growth)**.431)*
                (3336 if birch else 2241)*(.817+.299*strength))
    force*=1.+.062*tooth+.021*np.sin(9.6*depth)
    force*=1.-.96*smooth((growth-.89)/.112)
    force[idx:]=0.
    c.F=np.maximum(0,force)
    c.cue(c.contact,'楔刃接触')
    c.cue(c.t[np.argmax(growth>.08)],'起裂')
    c.cue(c.t[np.argmax(growth>.51)],'撕开木纤维')
    c.cue(release,'木块脱开')
    c.cue(c.bottom,'行程到底')
    c.free.append([release-.05,release+.74])
    c.event(release,'part',gain=1.)
    c.extra(front=growth,penetration=depth)
    c.meta.update(start=release,bladeTravel=splitDepth,model='splitting',sampleHz=c.fps)
    c.push('split',np.stack([growth,depth/splitDepth],axis=-1).astype('f'))
    return c,idx

def centre_mass(p,density):
    # Tetrahedra from the interior point to each face of the hull.
    h=ConvexHull(p)
    origin=p.mean(axis=0)
    w=p[h.simplices]-origin
    gm=np.abs(np.linalg.det(w))*density*1.e-6/6.
    M=gm.sum()
    C=(w.sum(1)*gm[:,None]).sum(0)/4./M
    J=np.einsum('b,bpi,bpj->ij',gm,w,w)+np.einsum('b,bi,bj->ij',gm,w.sum(1),w.sum(1))
    J=J/20.-M*np.outer(C,C)
    tensor=np.eye(3)*np.trace(J)-J
    scalar,axes=np.linalg.eigh(tensor)
    if np.linalg.det(axes)<0:axes[:,1]*=-1
    return M,origin+C,scalar,Rotation.from_matrix(axes).as_quat()
def clearance(b,p,gap,n):
    w=bands(p[:,1]-gap,b.profile())
    mx=1e8
    for j in ((0,2) if b.white else (0,)):
        along=p[:,2-j]
        mask=(p[:,1]>gap)&(abs(along)<b.wide)
        if np.any(mask):mx=min(mx,(p[mask,j]*np.sign(n[j])-w[mask]).min())
    return mx
def launch(b,k,opening):
    p=b.hu[k]
    n=b.normals[k]
    axis=np.array([n[2],0.,-n[0]])
    # Wedge contact + an outside bearing on the bottom + a small slip
    # are the three constraints on each sector at final fibre release.
    slip=(1.716 if b.white else 1.876)+.334*np.sin(5.76*k+1.673)
    def hinge(a,save=False):
        rot=Rotation.from_rotvec(a*axis)
        q=rot.apply(p)
        offset=n*slip
        offset[1]=-q[:,1].min()+.013
        gap=clearance(b,q+offset,opening,n)
        if save:return rot,offset
        return gap-.019
    angle=brentq(hinge,.0,.46)
    rot,offset=hinge(angle,True)
    return rot,offset
def blade(b):
    dies=[]
    for j in range(2 if b.white else 1):
        a=np.array([[side*x,y,sg*b.wide] for y,x in b.profile()for side in (1,-1)for sg in (1,-1)])
        if j:a=a[:,::-1]
        dies.append(dict(type='hull',points=a.ravel().tolist(),e=.073,mu=.293))
    dies.append(dict(type='disc',h=16.3,r=74.8,offset=[0,b.mount+8.15,0]))
    return dies

def release(b,c,idx,speed=1.,side=1.,spin=1.,floor=.484,grip=.417,bounce=.193):
    spec=[];hinges=[];log=[]
    for i,(p,n) in enumerate(zip(b.hu,b.normals)):
        r,o=launch(b,i,c.gap[idx])
        a=r.as_matrix()
        M,C,D,I=centre_mass(p,b.density)
        points=p-C
        start=r.apply(C)+o
        w=np.array([n[2],0.,-n[0]])
        q=1.736*i+.973*b.seed
        away=6.738 if b.white else 7.947
        omega=(w*away*(1.+(.189 if b.white else .113)*np.sin(q))+np.array([0.,np.cos(q)*1.286,0.]))*speed
        omega+=n*(.69*np.cos(q+.2))*spin
        # A portion of released strain energy drives rotation. Give the
        # bearing point a small outward velocity as it loses its grip.
        pivot=r.apply(p)+o
        pt=pivot[pivot[:,1].argmin()]
        pt=n*(np.dot(n,pt))+.309*(pt-n*np.dot(n,pt))
        v=np.cross(omega,start-pt)+n*(65.+38.*np.cos(q*.826))*side
        v+=np.array([0.,.86*max(16.,40.*np.sin(q)),0.])+w*(41.*np.sin(3.64*i+.28))*spin
        spec.append(dict(first=idx,p=start.tolist(),q=r.as_quat().tolist(),v=v.tolist(),spin=omega.tolist(),
            points=points.ravel().tolist(),frame=I.tolist(),inertia=D.tolist(),mass=M,extent=float(np.linalg.norm(points,axis=1).max())))
        hinges.append(dict(q=r.as_quat().tolist(),offset=o.tolist(),center=C.tolist(),mass=M,inertia=D.tolist(),frame=I.tolist()))
        log.append([i,M,np.linalg.norm(v),.5*M*np.dot(v,v)*1.e-9,o[1],np.linalg.norm(r.as_rotvec())])
    opts=dict(dies=blade(b),die=b.wide,bedFriction=floor,bedBounce=.184,mu=grip,e=bounce,
              drag=.113,tumble=.459,substeps=11,iterations=11,pgs=2,hz=553.,prediction=.063,scale=31,allowed=.0009,soft=.036,
              settle=idx+round(c.fps*.47),resting=dict(limit=.063,natural=323.,drag=12.1,tumble=14.3),minDv=7.,
              limit=4.,support=False,ccd=True,listen=True)
    rec=dict(fps=c.fps,gap=c.gap.tolist(),spec=spec,options=opts)
    (c.folder/'rigid.json').write_text(json.dumps(rec,default=float))
    c.meta.update(blocks=hinges)
    print('blocks, mass, speed, KE, pivot rise, angle',np.round(log,3))
    return rec
def evolve(b,c,idx):
    with open(c.folder/'run.log','wb') as f:
        subprocess.run(['node','orbit/tools/rigid.mjs','timber',str(b.seed)],check=True,stdout=f,stderr=subprocess.STDOUT)
    raw=np.fromfile(c.folder/'motion.f32','<f').reshape(c.n,-1,7)
    assert raw.shape[1]>=b.count
    print(json.loads((c.folder/'contacts.json').read_text())['stats'])
    return raw
def tr(t,k,p,offset):
    q=t[:,k,3:7]
    return Rotation.from_quat(q).as_matrix()@((p-offset).T[None,:,:])+t[:,k,:3,None]
def verify(b,c,idx,poses,diagnostic=False):
    report=[]
    for k,p in enumerate(b.hu):
        u=poses[idx:,k,:]
        offset=c.meta['blocks'][k]['center']
        if np.linalg.norm(u[:,3:],axis=1).min()<.999:
            print('bad exit',k,np.argmin(np.linalg.norm(u[:,3:],axis=1)))
            return None
        q=tr(poses[idx:],k,p,offset)
        floor=q[:,1,:].min(1)
        radius=np.hypot(q[:,0,:],q[:,2,:]).max(1)
        # Only consider actual blade penetration, never a half-space
        # beyond its two short ends.
        gap=c.gap[idx:,None]
        ht=q[:,1,:]-gap
        w=bands(ht,b.profile())
        clearance=1.e3
        for j in ((0,2) if b.white else (0,)):
            mask=(ht>0.)&(abs(q[:,2-j,:])<b.wide)
            if mask.any():clearance=min(clearance,float(np.min((q[:,j,:]*np.sign(b.normals[k,j])-w)[mask])))
        tip=q[-1,1,:].max()
        shift=(u[:,:3]-u[0,:3])@b.normals[k]
        a=np.argmax(abs(np.diff(u[:,1],n=2)))
        hold=np.linalg.norm(u[-1,:3]-u[-round(.72*c.fps),:3])
        info=dict(radius=float(radius.max()),min=float(floor.min()),gap=clearance,rest=float(hold),
                  last=u[-1,:3].round(3).tolist(),up=float(tip),out=float(shift[-1]),mass=b.mass[k],
                  tilt=float(np.dot(Rotation.from_quat(u[-1,3:]).apply([0,1,0]),b.normals[k])))
        print(k,np.round([info[x]for x in ('radius','min','gap','rest','up','out','tilt')],4),'parked',np.round(u[-1,:3],1))
        report.append(info)
    return report
def run(seed,quality=1):
    b=Billet(seed,quality).generate()
    c,idx=setup(b)
    options={k:float(os.getenv(k.upper(),v)) for k,v in dict(speed=1,side=1,spin=1,floor=.484,grip=.417,bounce=.193).items()}
    rec=release(b,c,idx,**options)
    poses=evolve(b,c,idx)
    report=verify(b,c,idx,poses)
    return b,c,idx,rec,poses,report
if __name__=='__main__':
    for seed in sys.argv[1:] or [52,69]:run(int(seed))
