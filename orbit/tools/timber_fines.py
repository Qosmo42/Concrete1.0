"""Loose bark and slivers torn from the fracture.
Their motion sees the already solved trajectories as kinematic boundaries.
The small chips cannot alter the trajectory of a several-hundred-gram block.
"""
from splitting import *

def pieces(b,c,idx,poses,rec):
    rng=np.random.default_rng(716215+b.seed*713)
    u=rng.uniform
    shards=[]
    # Sections through two staggered rings, with long eccentric tips.
    for j in range(415 if not b.white else 522):
        k=int(rng.integers(0,b.count))
        right=rng.random()<.5
        n=b.normals[k]
        angle=b.start+(k+right)*b.angle
        normal=np.array([np.sin(angle),0.,-np.cos(angle)])*(-1 if right else 1)
        radial=np.array([np.cos(angle),0.,np.sin(angle)])
        chips=rng.random()<.279
        length=.411+1.92*u()**2
        if chips:length=u(2.3,5.72)
        if j%37==0:length=u(6.61,10.26)
        if b.white:length*=.869
        thickness=(.146+u()**2*.368)*min(1.,.41+length*.274)
        if chips:thickness*=1.28
        sideWidth=thickness*(.56+.652*u())
        vertices=[]
        flare=u(.274,.812)
        for l,z in enumerate([-1.,-.61,.32,1.]):
            f=1. if l in (1,2)else flare
            if z==1.:f*=.432
            for i in range(3):
                crack=i*2*pi/3+.147*l+u(-.17,.17)
                vertices.append([f*thickness*np.sin(crack),length*(z+u(-.086,.086)),f*sideWidth*np.cos(crack)])
        V=np.array(vertices)
        V-=V.mean(0)
        loose=rng.random()<.273
        if loose:
            # Small outer scales released at the second impact.
            records=[e for e in c.events if e['kind']=='wood_bed'and e['wood']==k]
            birth=c.at(max(records,key=lambda e:e['energy'])['t']+u(.0001,.067))if records else idx+int(.219*c.fps)
            rx=max(b.R*.7,b.R*(.749+.227*u()))
            y=b.H*u(.061,.93)
            p=np.array([b.R*np.cos(angle),y,b.R*np.sin(angle)])
            edgeHeight=b.rim(angle,y)[0]
            p+=radial*(edgeHeight+thickness*.8-b.R)
            direction=radial
            shade=2
        else:
            birth=idx+int(rng.integers(1,17))
            # Broad lips, feather edge and carry-off at the outer seam.
            y=u(max(4.18,length*1.306),b.H*.672)
            rim=float(b.rim(angle,y)[0])
            radialPosition=(.231+.77*(1-u()**2.83))
            r=rim*radialPosition
            x,z=warp(np.array([r*radial[0]]),np.array([y]),np.array([r*radial[2]]),b.H,b.white,b.seed)
            p=np.array([x.item(),y,z.item()])
            direction=normal
            shade=2 if radialPosition>.932 and rng.random()<.719 else (0 if rng.random()<.763 else 1)
        core=np.array(c.meta['blocks'][k]['center'])
        body=poses[birth,k]
        q=Rotation.from_quat(body[3:])
        # Birth in the moving local frame. A conservative convex hull
        # is slightly above the valleys of the torn wood.
        spin=Rotation.from_rotvec([u(-.374,.371),u(-3.,3.),u(-.326,.346)])
        rot=q*spin
        rest=p-core
        surface=rec['spec'][k]['points']
        hull=np.array(surface).reshape(-1,3)
        support=np.max(hull@direction)
        protrusion=(spin.apply(V)@direction).min()
        rest+=direction*max(.0,support-np.dot(rest,direction)-protrusion+.019)
        pos=q.apply(rest)+body[:3]
        pos[1]+=max(0.,.026-pos[1]-rot.apply(V)[:,1].min())
        def loc(i):
            f=poses[i,k]
            return Rotation.from_quat(f[3:]).apply(rest)+f[:3]
        v=(loc(birth+1)-loc(birth-1))*.5*c.fps
        tangent=q.apply(direction)
        rangeV=1./np.sqrt(max(.31,thickness*length+.17))
        exitSpeed=(.58+.34*rangeV)*u(83.,427.)
        if loose:v*=.314
        v+=tangent*exitSpeed+q.apply(radial)*(.243 if loose else 1)*u(66.,469.)
        v[1]+=u(11.,361.)*(.47+.49*rangeV)
        v+=rng.normal(0,48,3)
        ang=rng.normal(0.,u(26.,141.),3)*min(1.,2.74/length)
        scale=ConvexHull(V).volume
        density=(.49 if shade==2 else 1.)*b.density
        mass=scale*density*1e-6
        loss=u(.321,1.718)+.37/max(.204,thickness)
        shards.append(dict(p=pos.tolist(),q=rot.as_quat().tolist(),v=v.tolist(),w=ang.tolist(),birth=birth,
                           points=V.ravel().tolist(),mass=mass,shade=shade,length=length,drag=loss,thin=thickness))
    shards.sort(key=lambda s:s['birth'])
    data=dict(idx=idx,fps=c.fps,frames=int(c.fps*1.473),pieces=shards,bodies=rec['spec'][:b.count],
            gap=c.gap.tolist(),dies=rec['options']['dies'][:-1])
    filename=c.folder/'small.json'
    filename.write_text(json.dumps(data,default=float))
    poses.astype('f').tofile(c.folder/'reference.f32')
    return data

def trace(c,data):
    with open(c.folder/'small.log','wb') as f:
        subprocess.run(['node','orbit/tools/timber-fines.mjs',str(c.seed)],check=True,stdout=f,stderr=subprocess.STDOUT)
    return np.fromfile(c.folder/'loose.f32','<f').reshape(data['frames'],len(data['pieces']),7)

def store(b,c,idx,data,path):
    scene=[];runs=[];points=[];status=[]
    omitted={'radius':0,'bed':0,'velocity':0,'tool':0}
    energies=[]
    repeats=0
    for i,item in enumerate(data['pieces']):
        first=item['birth']
        trail=path[first-idx:,i].copy()
        if np.linalg.norm(trail[:,3:],axis=1).min()<.93 or not np.all(np.isfinite(trail)):
            omitted['velocity']+=1;continue
        linear=np.linalg.norm(np.diff(trail[:,:3],axis=0),axis=1)*c.fps
        if linear.max()>2820:
            omitted['velocity']+=1;continue
        hull=np.array(item['points']).reshape(-1,3)
        offset=Rotation.from_quat(trail[:,3:]).as_matrix()@hull.T
        world=trail[:,:3,None]+offset
        if np.hypot(world[:,0],world[:,2]).max()>191.48:
            omitted['radius']+=1;continue
        lift=np.maximum(0.,.00267-world[:,1].min(1))
        if lift.max()>.92:
            omitted['bed']+=1;continue
        trail[:,1]+=lift
        world[:,1]+=lift[:,None]
        # A retained particle must also clear the lowest setting on any
        # subsequent stroke, including an early manual catch on return.
        t=first+np.arange(len(trail))
        gap=c.gap[np.minimum(t,c.at(c.bottom))]
        gap[-1]=c.gap.min()
        h=world[:,1]-gap[:,None]
        width=bands(h,b.profile())
        valid=True
        for j in ((0,2)if b.white else (0,)):
            x=np.abs(world[:,j])
            front=np.abs(world[:,2-j])
            if np.any((h>.0)&(front<b.wide+.012)&(x<width-.008)):
                valid=False;break
        if not valid:
            omitted['tool']+=1;continue
        near=world[:,1].min(axis=1)
        hits=np.where((near[:-1]>.026)&(near[1:]<=.026))[0]+1
        if len(hits):
            j=hits[0]
            E=.5*item['mass']*linear[j-1]**2*1.e-9
            energies.append(E)
            if E>.000000094:
                c.event((first+j)/c.fps,'shaving',trail[j,0],trail[j,2],gain=min(1.,(E/.000004)**.4),energy=E,length=item['length'])
        moved=(np.linalg.norm(trail[:,:3]-trail[-1,:3],axis=1)>.014)|(np.abs(trail[:,3:]@trail[-1,3:])<.999988)
        live=np.flatnonzero(moved)
        length=min(len(trail),4+int(live[-1]) if len(live)else 4)
        scene.append([first,length,item['shade']])
        runs.append(trail[:length]);points.append(hull)
    print('loose',len(scene),'samples',sum(map(len,runs)),'rejected',omitted,'landed',len(energies),'sum J',sum(energies))
    c.push('shaving',np.asarray(scene,dtype='u2'))
    c.push('flakes',np.asarray(points,dtype='f'))
    c.push('shavingPose',np.vstack(runs),True,[.006,.006,.006,.000031,.000031,.000031,.000031])
    return dict(kept=len(scene),rejected=omitted,landed=len(energies))
def loose(b,c,idx,poses,rec):
    data=pieces(b,c,idx,poses,rec)
    path=trace(c,data)
    return store(b,c,idx,data,path)
