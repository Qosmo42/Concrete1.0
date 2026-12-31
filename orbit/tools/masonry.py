"""Contact envelopes and mass integrals for fractured clay."""
from web_failure import prepare_unit
from clusters import *
from meridian import inertia
from clearance import fit
import os

def reception(b,pieces,A,density=1833.):
    # A clay unit under these loads is shortened less than half a millimetre.
    # The geometry encodes the residual axial strain. During the first loading
    # stage the mode displacements will be added to the imposed closure.
    compact=np.array([1.,(b.H-A.limit)/b.H,1.])
    shapes=[p['tri']*compact for p in pieces]
    levels=np.array([p for j in range(b.ny) for p in [b.ty+j*b.py,(j+1)*b.py]])*compact[1]
    stages=[]
    joined=[];owner=[]
    for i,poly in enumerate(shapes):
        volume,center,I=inertia(poly)
        grams=pieces[i]['volume']*density*1.e-6
        _,cells,_=reduce_proxy(poly,levels,1.)
        envelope=reduce_hull(poly,181)
        h=range(len(joined),len(joined)+len(cells))
        joined.extend(cells);owner.extend([i]*len(cells))
        stages.append(dict(center=center,mass=grams,volume=volume,J=I*grams,support=envelope,
                           size=np.linalg.norm(envelope-center,axis=1).max(),h=h))
    print('rough convex hulls',len(joined),flush=True)
    polished=fit(joined,.081,owner)
    for i,s in enumerate(stages):
        s['cells']=[polished[k] for k in s['h']]
        s['fixed']=[joined[k] for k in s['h']]
    return stages

def contact_maps(seed,variant,reset=False):
    folder=BAKE/'claybrick'/str(seed)
    path=folder/('hulls-'+variant+'.pkl')
    if not reset and path.exists():return pickle.loads(path.read_bytes())
    b,p,A=prepare_unit(seed,variant)
    layers=reception(b,p,A)
    print('net mass grams',round(sum(v['mass'] for v in layers),2))
    path.write_bytes(pickle.dumps(layers))
    return layers
if __name__=='__main__':
    for key in sys.argv[1:] or ['52','65']:
        contact_maps(int(key),os.getenv('BLANK','C'),True)

def pose_history(c,b,A,stages,progress,k,when):
    # Recover each cell's movement after bond failure. Remove the imposed
    # homogeneous axial strain from those relative displacements, as it
    # is already in the material coordinates. The affine part is added
    # back by the renderer. No extrapolation across the loss of stiffness.
    h=c.t[:k+1]
    work=A.samples[:,0]
    shift=np.zeros((k+1,len(stages),3))
    angles=np.zeros_like(shift)
    last=np.minimum(len(A.events)-1,A.samples[:,2].astype(int))
    hist=np.array(A.history)[last].astype('d')
    hist[:,:,1]+=A.x[:,1]/b.H
    hist*=work[:,None,None]
    burden=np.zeros((len(A.samples),len(stages)))
    for j in np.flatnonzero(A.damage>=0):
        # Large interfaces carry a larger proportion of bending moment.
        lost=(A.samples[:,2]>A.damage[j])*A.area[j]
        burden[:,A.a[j]]+=lost;burden[:,A.b[j]]+=lost
    total=np.bincount(np.r_[A.a,A.b],weights=np.tile(A.area,2),minlength=len(stages))
    weakness=np.sqrt(clamp(burden/np.maximum(1.,total)))
    hist*=weakness[:,:,None]*.741
    for i,layer in enumerate(stages):
        for j in range(3):
            shift[:,i,j]=np.interp(h,when,hist[:,i,j])
            angles[:,i,j]=np.interp(h,when,hist[:,i,j+3])
    # A one-dimensional platen does not distribute lateral confinement.
    # Limit the last residual to the assembly clearance in the bore wall.
    amt=np.linalg.norm(shift,axis=2)+np.linalg.norm(angles,axis=2)*np.array([s['size']for s in stages])
    weight=.148/np.maximum(.148,amt)
    shift*=weight[:,:,None]
    angles*=weight[:,:,None]
    orientations=Rotation.from_rotvec(angles.reshape(-1,3)).as_matrix().reshape(k+1,len(stages),3,3)
    xyz=shift+np.array([s['center']for s in stages])
    for i,layer in enumerate(stages):
        local=layer['support']-layer['center']
        y=orientations[:,i,1]@local.T
        xyz[:,i,1]=np.clip(xyz[:,i,1],-y.min(1),b.H-A.limit-y.max(1))
        # A body, its support points, and all hulls keep one origin.
        R=orientations[-1,i]
        orig=layer['center']
        layer['center']=xyz[-1,i]
        layer['J']=R@layer['J']@R.T
        layer['support']=local@R.T+xyz[-1,i]
        for key in ('cells','fixed'):
            layer[key]=[(v-orig)@R.T+xyz[-1,i] for v in layer[key]]
    relative=orientations@orientations[-1,:,:,:].swapaxes(1,2)
    quat=Rotation.from_matrix(relative.reshape(-1,3,3)).as_quat().reshape(k+1,len(stages),4)
    quat*=np.where(quat[:,:,3:]<0,-1.,1.)
    print('Dilation maximum',round(float(amt.max()),5),'mm before limit',flush=True)
    return np.concatenate((xyz,quat),axis=2),orientations[-1]

def clusters(A,seed):
    # Two ordered scales of productive bonds. At the first load drop a
    # partially intact surround can keep its socket shape. A blow to that
    # surround can later release one or more thin sections of ligament.
    parent=np.arange(A.n)
    groups={i:[i] for i in range(A.n)}
    sub={}
    rng=np.random.default_rng(31736+seed*1471)
    score=A.area*A.scale*rng.lognormal(0.,.294,A.nb)
    ordering=score.argsort()[::-1]
    for step in range(2):
        for j in ordering:
            if A.damage[j]>=0:continue
            x=parent[A.a[j]];y=parent[A.b[j]]
            if x==y:continue
            both=groups[x]+groups[y]
            loc=A.x[both]
            if len(both)>(4 if step==0 else 17):continue
            if np.linalg.norm(np.ptp(loc,axis=0))>(21.2 if step==0 else 64.8):continue
            if np.ptp(loc[:,1])>(17. if step==0 else 49.3):continue
            groups[x]=both
            del groups[y];parent[both]=x
        if not step:
            sub={a:j for j in groups.values() for a in j}
    result=[]
    for ids in groups.values():
        children=[sub[a] for a in ids if sub[a][0]==a]
        group=children if len(children)>1 else [[i] for i in ids]
        result.append((ids,group if len(ids)>1 else []))
    return result

def parallel(v):
    return np.eye(3)*(v@v)-np.outer(v,v)

def perturb(children,v,omega):
    """Remove all six rigid degrees of freedom from a relative release."""
    M=sum(child.mass for child in children)
    X=sum(child.x*child.mass for child in children)/M
    J=sum(child.J+parallel(child.x-X)*child.mass for child in children)
    v-=sum(child.mass*t for child,t in zip(children,v))/M
    L=sum(child.J@w+child.mass*np.cross(child.x-X,t)for child,t,w in zip(children,v,omega))
    W=np.linalg.solve(J,L)
    omega-=W
    for i,o in enumerate(children):
        v[i]-=np.cross(W,o.x-X)
        o.velocity=v[i];o.spin=omega[i]
    assert np.linalg.norm(sum(o.mass*o.velocity for o in children))<.0001
    assert np.linalg.norm(sum(o.J@o.spin+o.mass*np.cross(o.x-X,o.velocity)for o in children))<.0001
    return .5e-9*sum(o.mass*o.velocity@o.velocity+o.spin@o.J@o.spin for o in children)

class Course:
    def __init__(self,o,s,ids,sub,level=0):
        self.ids=ids
        self.level=level
        self.mass=sum(s[i]['mass']for i in ids)
        self.x=sum(s[i]['mass']*s[i]['center'] for i in ids)/self.mass
        self.J=sum(s[i]['J']+parallel(s[i]['center']-self.x)*s[i]['mass'] for i in ids)
        self.children=[Course(o,s,part,[[j] for j in part] if len(part)>1 else [],level+1) for part in sub]
        self.height=0 if not self.children else max(child.height for child in self.children)+1
        if self.children:
            n=len(self.children)
            v=unit(np.array([child.x for child in self.children])-self.x)*o.u(12.,62.,(n,1))
            omega=o.rng.normal(0.,1.724,(n,3))
            self.kick=perturb(self.children,v,omega)
        else:self.kick=0.
    def all(self):
        yield self
        for node in self.children:yield from node.all()

def arrange(w,stages,A,b,k,work):
    c=w.w
    roots=[Course(c,stages,*q) for q in clusters(A,c.seed)]
    p=np.array([n.x for n in roots])
    d=p-[4.3 if b.dark else -5.1,b.H*.47,-4.]
    radial=unit(d*[1.,.27,1.])
    # Release directions correlate with the deformation immediately before
    # the last web gives way. Remove drift and rescale to a fraction of work.
    strain=A.dx[:,:3].copy();strain[:,1]+=A.x[:,1]*A.limit/b.H
    lost=np.array([np.average(strain[o.ids],axis=0,
              weights=[stages[i]['mass'] for i in o.ids]) for o in roots])
    speed=(.42+(abs(p[:,0])/b.W+abs(p[:,2])/b.D)**2.3)
    v=radial*speed[:,None]*c.u(71,263,(len(roots),1))
    v+=lost*[1430,264,1751]
    v+=c.rng.normal(0.,[71.,34.,65.],v.shape)
    omega=c.rng.normal(0.,5.33,v.shape)
    E=perturb(roots,v,omega)
    charge=float(os.getenv('KICK',.0234 if b.dark else .0122))
    for o in roots:
        ratio=np.sqrt(work*charge/E)
        o.velocity*=ratio;o.spin*=ratio
    print(len(roots),'assemblies, elastic work',round(work,3),'J, translational+rotational',
          round(E*ratio**2,4),'J, secondary budget',round(sum(j.kick for o in roots for j in o.all()),6),'J')
    leaf=np.empty(len(stages),dtype=int)
    trail=[[] for _ in range(len(stages))]
    def spawn(o,parent=None):
        for j in o.ids:trail[j].append(o)
        parts=[dict(points=(a-o.x).ravel(),envelope=(b-o.x).ravel()) for i in o.ids
                    for a,b in zip(stages[i]['cells'],stages[i]['fixed'])]
        raw=np.vstack([stages[i]['support'] for i in o.ids])-o.x
        support=raw[ConvexHull(raw).vertices]
        extent=np.linalg.norm(support,axis=1).max()
        J,R=np.linalg.eigh(o.J)
        if np.linalg.det(R)<0:R[:,0]*=-1
        extra={}
        if o.children:
            # Energy per contact area needed to separate a scored ligament
            # increases relative to mass as the cells get smaller.
            strong=o.height==1
            s=(10./max(.68,o.mass))**.158
            scale=float(os.getenv('RESIST',.97 if b.dark else .76))
            extra=dict(children=[],arm=k+round(c.fps*c.u(.016,.086)),
                      resist=scale*s*c.u(188.,349.)*(1.13 if strong else .742),
                      limit=k+round(c.fps*c.u(.18,1.08)))
        if parent:extra.update(parent=parent.i,passive=True)
        o.i=w.body(p=o.x-parent.x if parent else o.x,parts=parts,first=k,points=support.ravel(),extent=extent,
          v=o.velocity,spin=o.spin,mass=o.mass,inertia=J,frame=Rotation.from_matrix(R).as_quat(),**extra)
        if o.children:
            for child in o.children:
                spawn(child,o)
                extra['children'].append(child.i)
        else:
            assert len(o.ids)==1
            leaf[o.ids[0]]=o.i
    for r in roots:spawn(r)
    print(len(w.bodies),'rigid bodies',len(leaf),'leaves',flush=True)
    return roots,leaf,trail

def inheritance(w,roots,leaf,k,history):
    released={u['index']:int(u['k']) for u in w.ruptures}
    # The visible leaves inherit all ancestor poses before separation.
    def motion(o):
        if not o.children:return
        frame=released.get(o.i,int(w.life[o.i,1]))
        if frame<=k:return
        t=w.motion[k:frame,o.i]
        path=Rotation.from_quat(t[:,3:])
        for sub in o.children:
            b=sub.i
            w.motion[k:frame,b,:3]=t[:,:3]+path.apply(sub.x-o.x)
            w.motion[k:frame,b,3:]=t[:,3:]
            w.life[b,0]=k
            if o.i not in released:w.life[b,1]=frame
            elif np.dot(t[-1,3:],w.motion[frame,b,3:])<0:w.motion[frame:,b,3:]*=-1
            motion(sub)
    for root in roots:motion(root)
    w.motion[:k,leaf]=history[:k]
    w.life[leaf,0]=0
    return released
