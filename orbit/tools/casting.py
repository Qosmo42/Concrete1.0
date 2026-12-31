"""Distributed mass and angular momentum of a moulded, drilled bowling ball.
All of the material domains are defined in mould coordinates. The visible
surfaces, mass quadrature and normal-mode calculation use the same boundaries.
"""
from solid import *
from meridian import inertia
LB=453.59237
def layers(c):
    wide=c.meta['wide']
    # The tapered guide stem locates the block during overmoulding.
    if wide:
        profile=[(0,-63.5),(9,-63.5),(24,-57.),(34,-49.),(40,-39.),(41,-35.),(41,-24.),(37,-16.),
                 (27,-11.),(23,-8.),(21.,-4.),(21.,5.),(27.,11.),(32.,14.),(34.,19.),(34.,32.),
                 (28.,42.),(12.,50.),(6.,50.),(6.,71.),(0.,71.)]
    else:
        profile=[(0,-50.),(12,-50.),(26,-46.),(32.,-37.),(33,-28.),(30,-23.),(26,-21.),
                 (25,-11.),(26.,8.),(29.,14.),(36.,18.),(37.,21.),(35.,29.),(31.,36.),
                 (23.,41.),(14.,44.),(9.,44.),(9.,59.),(0.,59.)]
    a=unit([.177 if wide else -.147,.96,-.162 if wide else -.27])
    offset=np.array([-6.571,-2.617,-3.39] if wide else [4.31,-5.144,-2.74])
    shell=c.meta['radius']-(9.14 if wide else 8.13)
    scale=.91 if wide else .824
    # Axial lathe uses an arbitrary radial basis; apply ellipticity only
    # afterwards in the same local frame used by the shader.
    cast=M.revolve(mf.CrossSection([np.array(profile,float)]),96).scale([1.,scale,1.])
    core=cast.transform(matrix(basis(a),offset))
    angle=(basis(a)@np.diag([1.,scale,1.]))
    c.meta.update(refCast=np.linalg.inv(angle).tolist(),offsetCast=offset.tolist(),
                  weightBlock=profile,inside=shell,weightLB=14 if wide else 13)
    return core,M.sphere(shell,156)

def measure(shape):
    if shape is None or shape.volume()<1.e-7:return 0.,np.zeros(3),np.zeros((3,3))
    tri,ids=read(shape)
    return inertia(tri)

def parallel(r):return np.eye(3)*(r@r)-np.outer(r,r)

def compose(rows):
    m=sum(a for a,_,_ in rows)
    pos=sum(x*a for a,x,_ in rows)/m
    I=sum(a*(j+parallel(x-pos)) for a,x,j in rows)
    assert np.linalg.eigvalsh(I).min()>0
    return m,pos,I

def weigh(c,r):
    core,filler=layers(c)
    target=LB*c.meta['weightLB']
    leaves=list(r.leaves())
    # Subtract overlapping domains exactly with triangle/tetrahedron
    # integrals. Even an off-axis drill passing through the core is removed.
    for o in leaves:o.regions=[measure(o.shape),measure(o.shape^filler),measure(o.shape^core)]
    v=np.array([[s[0] for s in o.regions] for o in leaves])
    a,b,d=np.sum(v,axis=0)
    coat=.001208
    ballast=.002585 if c.meta['wide'] else .002412
    matrix=(target-(a-b)*coat-d*ballast)/(b-d)
    den=[coat,matrix-coat,ballast-matrix]
    c.meta.update(massDensities=[x*1.e6 for x in (coat,matrix,ballast)],coreVolume=d)
    print('Domains cc',np.round(np.array([a-b,b-d,d])/1000,1),'density',np.round(c.meta['massDensities'],1))
    for o in leaves:
        o.mass,o.center,o.tensor=compose([(a*k,b,d) for (a,b,d),k in zip(o.regions,den)])
        o.avgRho=o.mass*1.e6/o.amount
    for o in reversed(list(r.nodes())):
        if not o.children:continue
        o.mass,o.center,o.tensor=compose([(h.mass,h.center,h.tensor/h.mass) for h in o.children])
    print('g, ctr, inertia',round(r.mass,3),np.round(r.center,3),np.round(np.linalg.eigvalsh(r.tensor)*1.e-6,3))
    assert abs(r.mass-target)<.01

def balance(c,r,elastic,fraction):
    # Each local split supplies a release direction and a relative angular
    # speed. Remove all six rigid modes before spending the elastic budget.
    work=0.
    for o in r.nodes():
        if not o.children:continue
        V=sum(i.mass*i.v for i in o.children)/o.mass
        L=np.zeros(3)
        for i in o.children:
            i.v=i.v-V
            L+=i.tensor@i.w+i.mass*np.cross(i.center-o.center,i.v)
        W=np.linalg.solve(o.tensor,L)
        for i in o.children:
            i.v-=np.cross(W,i.center-o.center)
            i.w-=W
            work+=i.mass*(i.v@i.v)+i.w@i.tensor@i.w
        assert np.linalg.norm(sum(i.mass*i.v for i in o.children))<1.e-6
        assert np.linalg.norm(sum(i.tensor@i.w+i.mass*np.cross(i.center-o.center,i.v) for i in o.children))<1.e-5
    factor=(elastic*.0025/(.5e-9*work))**.5
    target=0.
    for o in r.nodes():
        o.v*=factor;o.w*=factor
        absorb=c.settings['damp'] if o.parent and o.parent.mass>2360. else 1.
        target+=(o.mass*(o.v@o.v)+o.w@o.tensor@o.w)*.5e-9*absorb**2*fraction/.0025
        rate=np.sqrt(fraction/.0025)*absorb
        o.v*=rate;o.w*=rate
    for o in r.nodes():
        o.release=sum(i.mass*(i.v@i.v)+i.w@i.tensor@i.w for i in o.children)*.5e-9
    assert abs(sum(o.release for o in r.nodes())-target)<1.e-6
    print('Release J',round(elastic,3),'x',round(target/elastic,6),'=',round(target,4))

def setting(c,die):
    keys=('kick','drag','tumble','delay','damp','height')
    values=(.00152,2.265,4.835,.76,1.,129.) if c.seed==52 else (.0033,2.91,4.01,.84,.78,117.9)
    c.settings={k:float(os.getenv(k.upper(),v)) for k,v in zip(keys,values)}
    r=max(die+3.,93.)
    def cylinder(R,y0,y1):return dict(type='disc',r=R,h=y1-y0,offset=[0,(y0+y1)*.5,0])
    c.dies=[cylinder(die,0.,23.5),cylinder(53.,23.51,31.),cylinder(47.,30.9,50.5),cylinder(62.,50.51,58.),
            cylinder(r,57.9,68.5),cylinder(r+1.78,68.5,107.95),cylinder(r+3.,107.95,123.9),
            cylinder(.73*r,123.9,146.6),cylinder(.62*r,146.6,226.)]

def retime(c,r):
    k=c.at(c.meta['start'])
    sequence={x['id']:x for x in c.meta['splits']}
    for o in r.nodes():
        if o.split_at is None:continue
        steps=int(round((c.at(o.split_at)-k)*c.settings['delay']))
        lower=0 if o.parent is None else c.at(o.parent.split_at)+1-k
        o.split_at=c.t[k+max(steps,lower)]
        sequence[o.cutID]['t']=o.split_at-c.meta['start']

def emit(c,w,r,origin,start):
    for o in r.leaves():
        o.prepare(c)
        x=np.unique(np.round(o.tri.reshape(-1,3),6),axis=0)
        o.support=x[ConvexHull(x).vertices]
        o.hull=reduce_hull(o.support,351)
    import clearance
    contact=clearance.fit([o.hull for o in r.leaves()],float(os.getenv('SEAM','.145')))
    for o,v in zip(r.leaves(),contact):
        o.contact=reduce_hull(v,674)
        o.contact=(o.contact-o.center)*.9984+o.center
    for o in r.nodes():
        g=list(o.leaves())
        first=c.at(start if o.parent is None else o.parent.split_at)
        end=c.at(o.split_at) if o.children else c.n
        if first>=end:raise ValueError((first,end,o.amount))
        hull=np.vstack([a.support for a in g])-o.center
        size=np.max(np.linalg.norm(hull,axis=1))
        parts=[dict(points=(a.contact-o.center).ravel(),envelope=(a.support-o.center).ravel()) for a in g]
        pos=origin+o.center if o.parent is None else o.center-o.parent.center
        principal,frame=np.linalg.eigh(o.tensor)
        if np.linalg.det(frame)<0:frame[:,0]*=-1
        o.body_index=w.body(first=first,end=end,parts=parts,p=pos,
          extent=size,points=hull.ravel(),v=o.v,spin=o.w,mass=o.mass,inertia=principal,
          frame=Rotation.from_matrix(frame).as_quat(),
          **({} if o.parent is None else {'parent':o.parent.body_index}),**o.mix)
        if not o.children:o.send(c,w)

def project(c,w):
    from rig_contacts import solve
    path=c.folder/'adjust.npy'
    if not path.exists() or path.stat().st_mtime<(c.folder/'motion.f32').stat().st_mtime:
        d=dict(vertices=np.vstack(w.vertex),life=w.life,bodies=np.array(w.links),
               clock=np.c_[c.t,c.gap],motion=w.motion)
        shift=solve(c.meta,d,density=3,passes=(1,2,4,8,17))
        np.save(path,shift)
    w.motion[:,:,:3]+=np.load(path).astype('f')

def subdivide_bores(tri,normals,radius):
    # Give the indirect lighting enough sampling sites along the long,
    # cylindrical bores. Preserve the exact CSG boundary on each split.
    p=np.concatenate([tri,normals],axis=2)
    for i in range(14):
        d=np.linalg.norm(np.roll(p[:,:,:3],-1,axis=1)-p[:,:,:3],axis=-1)
        active=d.max(1)>radius
        if not active.any():break
        q=p[active]
        ax=d[active].argmax(axis=1)
        a,b,c=q[np.arange(len(ax))[:,None],(ax[:,None]+np.arange(3))%3].transpose(1,0,2)
        h=(a+b)*.5
        p=np.concatenate([p[~active],np.stack([a,h,c],axis=1),np.stack([h,b,c],axis=1)])
    return p[:,:,:3],unit(p[:,:,3:])

def finish(c,w):
    for index,(b,_,_) in enumerate(w.links):
        n=w.normal[index].reshape(-1,3,3)
        p=w.geometry['rest'][index].reshape(-1,3,3)*c.meta['radius']
        code=w.geometry['region'][index].reshape(-1,3)[:,0]
        active=code>=21
        if active.any():
            # Smooth within a single fracture, never across the boundary
            # between two cracks. Angle weighting is independent of the
            # very thin triangles produced by the Boolean intersection.
            tri=p[active]
            sides=unit(np.roll(tri,-1,axis=1)-tri)
            t=np.roll(sides,1,axis=1)
            wgt=np.arccos(np.clip(-(sides*t).sum(-1),-1.,1.))
            weight=wgt[:,:,None]*n[active]
            _,ids=np.unique(np.c_[np.round(tri.reshape(-1,3),5),np.repeat(code[active],3)],axis=0,return_inverse=True)
            normal=unit(np.array([np.bincount(ids,weights=y) for y in weight.reshape(-1,3).T]).T)
            smooth=normal[ids].reshape(-1,3,3)
            blend=clamp((np.sum(smooth*n[active],axis=2)-.047)*3.23)*.871
            n[active]=unit(n[active]*(1.-blend[:,:,None])+smooth*blend[:,:,None])
        origin=w.vertex[index][0]-p[0,0]
        origin[1]=w.vertex[index][0,1]-np.asarray([p[0,0,1]]).clip(-c.meta['cap'],c.meta['cap'])[0]
        # Use the exact original local translation, including flattened poles.
        pivot=np.argmin(abs(p[:,:,1]).reshape(-1))
        if abs(p.reshape(-1,3)[pivot,1])<c.meta['cap']-1.9:
            origin=w.vertex[index][pivot]-p.reshape(-1,3)[pivot]
        vertices=[];shell=[];region=[];normal=[]
        untouched=(code>=10)|(code==1)
        vertices.append(w.vertex[index].reshape(-1,3,3)[untouched])
        shell.append(p[untouched]);region.append(code[untouched]);normal.append(n[untouched])
        for j in range(2,5):
            pick=code==j
            if not pick.any():continue
            a,t=subdivide_bores(p[pick],n[pick],5.23)
            vertices.append(a+origin)
            shell.append(a);region.append(np.full(len(a),j,dtype='u1'));normal.append(t)
        w.vertex[index]=np.concatenate(vertices).reshape(-1,3)
        w.normal[index]=np.concatenate(normal).reshape(-1,3)
        w.geometry['region'][index]=np.repeat(np.concatenate(region),3)
        w.geometry['rest'][index]=np.concatenate(shell).reshape(-1,3)/c.meta['radius']
    w.points=0
    for i,(b,_,_) in enumerate(w.links):
        n=len(w.vertex[i]);w.links[i]=(b,w.points,n);w.points+=n
    print('Shaded vertices',w.points)
