from archive import *
import subprocess,os

def compile():
    binary=BAKE/'bin'/'swarm'
    source=ROOT/'orbit/tools/swarm.cpp'
    if not binary.exists() or binary.stat().st_mtime<source.stat().st_mtime:
        subprocess.run(['clang++','-std=c++20','-mcpu=native','-ffp-contract=fast','-O3','-Wall','-Wextra',source,'-o',binary],check=True)
    return binary

def make(c,w,interfaces):
    # Per-particle radius is the end of a flake. A thinner contact
    # envelope is used inside the agitated bed, just as for a rolling chip.
    rng=np.random.default_rng(1491+int(c.seed)*12)
    u=rng.uniform
    emit=[]
    def burst(t,pos,spread,tone,kind,count,size,speeds,vertical,delay=.009,drift=None):
        for j in range(count):
            a=u(-np.pi,np.pi)
            radial=spread*np.sqrt(u(.003,1.))
            r=size[0]+u()**1.7*(size[1]-size[0])
            theta=a+u(-.624,.624)
            x,y,z=pos
            x+=radial*np.sin(a);z+=radial*np.cos(a)
            start=min(c.n-1,int(np.ceil((t+delay*u()**2)*c.fps-.00005)))
            y=np.clip(y+.344*u(-1,1),r,c.gap[start]-r)
            velocity=u(*speeds)*(1.+r*1.67)**-.493
            v=velocity*np.array([np.sin(theta),u(*vertical),np.cos(theta)])
            if drift is not None:v+=drift
            aspect=[(.18,.65),(.4,.91),(.127,.44),(.26,.91),(.31,.89)][kind]
            scale=[.65,.832,.443,.746,.861][kind]
            drag=u(.00175,.00344)*np.sqrt(.43/max(.021,r))
            if kind==3:drag*=1.57
            emit.append([start,kind,x,y,z,*v,r,u(*aspect),tone,scale,u(.185,.527),drag,u(.187,.546)])
    many=len(c.meta['glass'])>4
    for g in c.meta['glass']:
        x,y,z=g['p'];r=g['r'];time=g['breakAt'];hue=g['hue']
        for cy in (-1.,1.):
            down=(-.406,.152) if cy>0 else (-.121,.384)
            origin=[x,y+cy*(r-.61),z]
            burst(time,origin,.32*r,hue,0,123 if many else 172,(.116,.681),(315,3262),down)
            burst(time,origin,.28*r,hue,2,36 if many else 65,(.463,1.747),(186,2485),down,delay=.0054)
            burst(time,origin,.288*r,hue,1,51 if many else 94,(.319,1.171),(238,2194),down)
            burst(time,origin,.166*r,7,3,195 if many else 314,(.041,.207),(243,3512),down,delay=.014)
    for cut in w.cuts[::2]:
        k=cut['packet']['first'];b=cut['parent']
        x,y,z=cut['pos']
        vel=w.motion[k-1,b,:3]-w.motion[max(k-2,0),b,:3]
        vel*=min(111.,476./max(.01,np.linalg.norm(vel)))
        t=c.t[k]
        burst(t,(x,y,z),1.48,7,1,int(rng.integers(1,5)),(.228,.874),(178,1276),(-.71,.84),drift=vel)
        burst(t,(x,y,z),1.66,7,2,int(rng.integers(1,4)),(.264,1.281),(112,1158),(-.67,.81),drift=vel)
        burst(t,(x,y,z),1.34,7,4,int(rng.integers(3,10)),(.084,.45),(126,1952),(-.41,.76),drift=vel)
        burst(t,(x,y,z),1.84,7,3,int(rng.integers(6,16)),(.038,.197),(147,1246),(-.54,.944))
    models=np.zeros((len(w.bodies),9),'f')
    models[:,:2].view('i')[:]=w.life
    planes=[];offset=0
    for j,(b,first,n) in enumerate(w.links):
        h=c.meta['glass'][w.geometry['tag'][j][0,0]]
        scale=np.array([1.,h['squash'],1.])
        anchor=w.geometry['rest'][j][0]-w.vertex[j][0]/(h['r']*scale)
        clip=interfaces[b]
        normal=clip[:,:3]/scale
        den=np.linalg.norm(normal,axis=1)
        poly=np.c_[normal/den[:,None],(clip[:,3]-clip[:,:3]@anchor)*h['r']/den]
        planes.append(poly)
        models[b,2:4].view('i')[:]=[offset,len(poly)]
        offset+=len(poly)
        models[b,4:7]=-anchor*scale*h['r']
        models[b,7:]=[h['r'],np.max(np.linalg.norm(w.vertex[j],axis=1))]
    for j,s in enumerate(w.bodies):
        if s.get('fixed',False):models[j,7:]=s['r']
    assert np.all(models[:,7:]>0)
    run(c,w,emit,models,planes,2512)

def run(c,w,emit,models,planes,rho_m,head=16.99):
    binary=compile()
    offset=sum(len(p) for p in planes)
    seeds=np.asarray(emit,dtype='f')
    seeds=seeds[np.argsort(seeds[:,0],kind='stable')]
    sources=seeds.copy();sources[:,:2].view('i')[:]=seeds[:,:2].astype('i')
    blob=[np.array([c.n,c.fps,int(os.getenv("FINE_STEPS",5)),len(w.bodies),offset,len(sources)],'i').tobytes(),
          np.array([c.meta['die']],'f').tobytes(),c.gap.astype('f').tobytes(),w.motion.astype('f').tobytes(),
          np.concatenate(planes).astype('f').tobytes(),models.tobytes(),sources.tobytes()]
    args=[binary,str(c.meta.get('offset',0)),str(head),str(int(c.meta['id']!='marbles'))]
    if c.meta['id']=='bearing':args.extend([str(c.meta['rim']),str(c.meta['wall'])])
    if hasattr(w,'halfEnvelope'):
        assert w.halfEnvelope.shape==(c.n,len(w.bodies),3)
        blob.append(w.halfEnvelope.astype('f').tobytes())
        args.extend(['0','0','1'])
    ret=subprocess.run(args,input=b''.join(blob),stdout=subprocess.PIPE,check=True)
    header=np.frombuffer(ret.stdout,'i',count=len(sources)+1)
    size=header[:-1];frames=size.sum();offset=header.nbytes
    assert np.all(size>0)
    trail=np.frombuffer(ret.stdout,'f',count=frames*4,offset=offset).reshape(-1,4)
    assert np.isfinite(trail).all()
    finish=trail[np.cumsum(size)-1]
    rho=np.hypot(finish[:,0],finish[:,2]);inside=rho<190
    print('Ray lengths',np.round(np.max(np.abs(trail),axis=0),3),'stay',inside.sum(),'under die',np.sum(rho<c.meta['die']),
      'heights',np.quantile(finish[inside,1],[0,.5,.95,1]))
    clicks=np.frombuffer(ret.stdout,'f',offset=offset+trail.nbytes).reshape(-1,8)
    assert len(clicks)==header[-1]
    # The small clicks are an independent acoustic population. Prefix
    # indices are persistent grain IDs for repeated resonances.
    record=[]
    for row in clicks:
        t,x,y,z,speed,r=row[:6]
        grain,target=row[6:8].view('i')
        density=rho_m if np.isscalar(rho_m) else rho_m[int(seeds[grain,10])]
        energy=.5*density*1.e-15*(1.826*r**3*seeds[grain,9])*speed**2
        record.append((t,x,y,z,speed,r,grain,target,energy))
    np.save(c.folder/'small-impacts.npy',np.array(record,'d'))
    c.meta['grainHz']=c.fps
    c.push('grainRange',np.c_[seeds[:,0],size,seeds[:,8],seeds[:,10],seeds[:,9]].astype('f'))
    c.push('grainKind',seeds[:,1].astype('u1'))
    c.push('grainTrail',trail,False,[max(.001,float(np.max(abs(column)))/32760.) for column in trail.T])
    return seeds,size,trail

def envelopes(w,indices,limit=96,centers=None):
    # Reduced separating planes of each moving body with a bounding
    # sphere. The common collision search accepts a convex frustum clipped
    # by a sphere as well as the true spherical caps in the glass solve.
    from scipy.spatial import ConvexHull
    from solid import reduce_hull
    models=np.zeros((len(w.bodies),9),'f')
    planes=[];offset=0
    for j,b in enumerate(indices):
        v=w.vertex[j]
        e=np.linalg.norm(v,axis=1).max()
        rel=reduce_hull(v,limit)
        hull=ConvexHull(rel)
        a=np.unique(np.round(hull.equations,6),axis=0)
        p=np.column_stack([a[:,:3],-a[:,3]])
        # Test the larger planes first for fast rejection.
        axis=np.argsort(-p[:,3])
        models[b,0:2].view('i')[:]=w.life[b]
        models[b,2:4].view('i')[:]=[offset,len(p)]
        models[b,7:]=[e,e]
        if centers and b in centers:models[b,4:8]=centers[b]
        planes.append(p[axis])
        offset+=len(p)
    return models,planes

def cast(c,w,r):
    from scipy.spatial.transform import Rotation
    R=c.meta['radius']
    models,planes=envelopes(w,[b for b,_,_ in w.links],138,{o.body_index:[*(-o.center),R] for o in r.leaves()})
    rng=np.random.default_rng(c.seed*77318+981)
    u=rng.uniform
    idx={v[0]:i for i,v in enumerate(w.links)}
    fires=[]
    mat=np.asarray(c.meta['refCast'])
    delta=np.asarray(c.meta['offsetCast'])
    profile=np.asarray(c.meta['weightBlock'])
    density=c.meta['massDensities']
    drops=[]
    for o in r.nodes():
        if not o.children:continue
        weighted=[];src=[]
        for leaf in o.children[0].leaves():
            b=leaf.body_index;j=idx[b]
            mask=w.geometry['region'][j].reshape(-1,3)[:,0]==o.cutID
            if not mask.any():continue
            tri=w.vertex[j].reshape(-1,3,3)[mask]
            a,m,n=tri.transpose(1,0,2)
            area=np.linalg.norm(np.cross(m-a,n-a),axis=1)*.5
            radial=np.linalg.norm(tri.mean(axis=1)+leaf.center,axis=1)
            weight=area*(.07+.96*(radial/R)**5+2.43*(radial>R-2.74))
            weighted.extend(weight.tolist())
            src.extend((b,v,leaf.center) for v in tri)
        if not len(src):continue
        k=c.at(o.split_at)
        power=(o.release+.0005)**.154
        target=round(24+np.sqrt(sum(weighted))*(2.41+3.42*power))
        if o.parent is None:target+=469
        for j in rng.choice(len(src),size=target,p=np.array(weighted)/sum(weighted)):
            b,tri,center=src[j]
            born=k+int(u()**2.1*(4 if o.parent is None else 6))
            if w.life[b,1]<=born:continue
            p=rng.dirichlet([1.,1.,1.])@tri
            v=p+center
            normal=np.cross(tri[1]-tri[0],tri[2]-tri[0])
            normal/=np.linalg.norm(normal)+1.e-8
            # Start in the narrow open fissure. Ejection retains material
            # velocity up to the instant a piece of binder is torn loose.
            pose=w.motion[born,b]
            rot=Rotation.from_quat(pose[3:])
            tip=rot.apply(p)
            world=tip+pose[:3]
            prev=w.motion[max(0,born-1),b]
            drift=(world-Rotation.from_quat(prev[3:]).apply(p)-prev[:3])*c.fps
            radius=np.linalg.norm(v)
            q=mat@(v-delta)
            section=np.interp(q[2],profile[:,1],profile[:,0],left=-1.,right=-1.)
            material=0 if radius>=c.meta['inside'] else 2 if np.hypot(q[0],q[1])<section else 1
            q=u()
            if q<.51:kind=3
            elif q<.716:kind=0
            elif q<.831:kind=2
            elif q<.943:kind=4
            else:kind=1
            size,thin,ratio=[((.21,1.31),(.217,.596),.716),((.64,2.217),(.52,.86),.816),
                             ((.387,1.66),(.151,.38),.473),((.049,.23),(.25,.871),.766),
                             ((.15,.741),(.384,.859),.816)][kind]
            rad=size[0]+(size[1]-size[0])*u()**1.85
            speed=u(145.,2391.)*(.344+power)*(.85+rad)**-.604
            direction=normal*.851+v/R*1.54+rng.standard_normal(3)*.634
            direction*=np.sign(u()-.293) if material!=0 else 1.
            heading=rot.apply(direction)
            velocity=speed*heading/(np.linalg.norm(heading)+.001)+drift
            vel=np.linalg.norm(velocity)
            if vel>2951.:velocity*=2951./vel
            drag=u(.00137,.00293)*np.sqrt(.57/rad)
            if kind==3:drag*=2.108
            fires.append([born,kind,*world,*velocity,rad,u(*thin),material,ratio,
                          u(.145,.448),drag,u(.284,.695)])
            drops.append(rad**3*density[material]*1.e-6)
    print('Cast spall',len(fires),'approx g',round(sum(drops),3))
    run(c,w,fires,models,planes,density,23.5)
