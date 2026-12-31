"""Bearing ball under diametral load. Hardened platens and an alternative
copper witness block use the same ball and two distinct loading laws.
Fracture geometry/direction are authored. The released bodies and chips
are solved with contact, gravity and restitution.
"""
from cluster import *
from meridian import inertia
from clearance import fit
from masonry import perturb
from types import SimpleNamespace
import pickle
R=12.7
def reaction(d):
    # Hertz elastic onset with a smooth limit on mean contact pressure.
    # The projected area increases during local yielding of the surfaces.
    E=114200.
    a2=R*d*(1.+.71*smooth(d/.517))
    H=5830.
    elastic=4./3.*E*np.sqrt(R)*np.maximum(0,d)**1.5
    limit=pi*a2*H
    return elastic/(1.+(elastic/(limit+1.e-8))**4)**.25

def form(vertices,d):
    xyz=vertices.copy()
    y=xyz[:,:,1];cap=R-d
    # A continuous rounded transition from a spherical surface to the
    # small flat left by the load, with mild lateral Poisson displacement.
    spread=.389*d+.011
    z=np.maximum(0.,np.abs(y)-cap+spread)
    loss=np.where(z>2*spread,z-spread,z*z/(4*spread))
    factor=1.+.024*(d/R)*(1.-(np.abs(y)/R)**3.1)
    xyz[:,:,1]=y-np.sign(y)*loss
    xyz[:,:,[0,2]]*=factor[:,:,None]
    return xyz
class Chromed(Node):
    def prepare(self,c):
        tri,code=read(self.shape)
        valid=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)>1.e-8
        tri=tri[valid];code=code[valid]
        d=c.meta['land']
        self.tri=form(tri,d)
        n=np.repeat(orient(self.tri)[:,None,:],3,axis=1)
        skin=code==1
        v=tri[skin]
        r=unit(v)
        g=d*.389+.011
        r[:,:,[0,2]]*=clamp((R-d+g-abs(v[:,:,1]))/(2*g))[:,:,None]
        n[skin]=unit(r)
        self.normals=n
        self.fields={'rest':tri,'region':np.repeat(code.astype('u1'),3)}
def cleave(c,s):
    # Compression cones at the poles. Several treelike meridional cracks
    # radiate from their roots. Newly exposed metal is rough and grey.
    oid=9
    def plane(axis,d,sigma=.167,N=109):
        nonlocal oid
        oid+=1
        return rough_plane(oid,axis,d,radius=16.1,count=N,amplitude=sigma*.872,waviness=2.48,seed=4347)
    def pair(obj,axis,d,sigma=.167):
        a,b=cut(obj,plane(axis,d,sigma))
        assert min(a.volume(),b.volume())>.001,(axis,a.volume(),b.volume())
        return a,b
    def cone(top):
        nonlocal oid
        oid+=1
        # A mildly irregular contact cone shares its mating surface across
        # all shoulders, even where a later oblique crack crosses the cone.
        a=np.arange(131)*2*pi/131
        profile=[(7.64,0.036),(8.08,.963),(9.163,2.117),(10.81,3.562),(12.93,4.236),(17.52,7.053)]
        h=[]
        from scipy.ndimage import gaussian_filter
        ramp=np.linspace(0,len(profile)-1,41)
        X,Y=np.asarray(profile).T
        rough=np.zeros((len(ramp),len(a)))
        for sigma,k in [([.54,1.32],.058),([1.98,5.63],.113),([4.61,10.12],.203)]:
            r0=gaussian_filter(c.rng.normal(0.,1.,rough.shape),sigma,mode=['reflect','wrap'])
            rough+=k*r0/r0.std()
        for i,t in enumerate(ramp):
            y=np.interp(t,np.arange(len(X)),X)
            r=np.interp(t,np.arange(len(X)),Y)
            r=r+smooth(r/1.21)*rough[i]
            h.append(np.c_[r*np.cos(a),y+np.cos(2*a+.13*i)*.066+0.*r,r*np.sin(a)])
        rings=np.vstack(h)
        p=np.arange(len(a));q=(p+1)%len(a)
        faces=[]
        for i in range(len(h)-1):
            v=p+i*len(a);w=q+i*len(a)
            faces.extend([np.c_[v,v+len(a),w],np.c_[v+len(a),w+len(a),w]])
        v=np.arange(1,len(a)-1)
        faces.extend([np.c_[v*0,v,v+1],np.c_[v*0,v+1,v]+(len(h)-1)*len(a)])
        core=indexed_mesh(rings,np.vstack(faces),oid)
        if top:return core.rotate([2.1,13.2,-3.28]).translate([.27,-.219,.12])
        return core.rotate([182.4,41.3,1.96]).translate([-.217,.144,-.26])
    upper,s1=cut(s,cone(True));lower,s2=cut(s1,cone(False))
    left,right=pair(s2,[.97,-.086,.22],-.361,.143)
    back,front=pair(right,[-.206,.115,1.],-1.27,.204)
    lobe,rim=pair(left,[.532,-.066,-.826],2.771,.247)
    foot,crown=pair(rim,[-.317,.831,.19],1.58,.196)
    cheek,lip=pair(front,[.644,-.62,.439],9.18,.229)
    tip,tail=pair(lip,[-.71,.337,.51],-2.38,.158)
    mid,flake=pair(lobe,[-.726,.628,.216],9.899,.162)
    # Two additional slivers from the edge of the main split.
    far,small=pair(back,[-.118,-.894,-.292],9.008,.19)
    # Three corner spalls intersect a crack and the original surface.
    # Their backs are matching negative impressions on the parent.
    cheek,beak=pair(cheek,[.714,.32,.627],10.67,.188)
    mid,shell=pair(mid,[-.587,-.411,.707],10.49,.163)
    far,pole=pair(far,[.17,.91,-.366],10.86,.192)
    upper,head=pair(upper,[.921,.05,.224],3.25,.098)
    loose=[upper,lower,mid,flake,foot,crown,cheek,tip,tail,far,small,beak,shell,pole,head]
    parts=[]
    for cell in loose:
        components=[part for part in cell.decompose() if part.volume()>.006]
        parts.extend(components)
    return [Chromed(p) for p in parts]
def brittle(seed,cache=False):
    long=os.getenv('DEEP','0')=='1'
    c=Job('bearing',seed,2*R,down=3.148 if long else 2.58,approach=.542,up=.867,hold=.41,pause=.576,fps=480,clearance=12.4)
    t=c.t;u=c.u
    start=t[c.at(2.069)]
    d=.519
    die=20.45;cap=R-d;lower=.622 if long else 18.84
    c.meta.update(radius=R,land=d,die=die,start=start,height=2*R,hard=True,model='cohesion')
    path=keyframe(t,[(c.contact,2*R),(start,2*cap),(start+.031,2*cap+.161),
                (start+.123,2*cap-.633),(start+.33,2*cap-1.96),(c.bottom,lower)],.161)
    c.gap[~c.down]=path[~c.down]
    c.gap+=(c.top-lower)*c.unload
    h=np.maximum(0.,.5*(c.h-c.gap))
    c.F=reaction(np.minimum(h,d))*np.exp(-np.maximum(0,t-start)/.0099)
    c.F[t>start+.116]=0.
    c.cue(c.contact,'球面接触')
    c.cue(c.contact+.563,'接触斑扩大')
    c.cue(start,'钢球崩裂',.492)
    c.cue(start+.163,'断块翻转')
    if long:
        c.cue(c.bottom,'压头到底')
        c.meta['travel']=lower
    c.cue(c.release,'压头回程')
    work=np.trapz(c.F[:c.at(start)+1],2*h[:c.at(start)+1])*.001
    c.event(start,'burst',0.,0.,1.,work=work,peak=c.F.max())
    c.extra(approach=h)
    return c,work

def slice_hulls(tri):
    # A small stack of convex layers follows the re-entrant fracture
    # cones. Preserve the outer envelope separately for tool contact.
    pts=np.unique(np.round(tri.reshape(-1,3),7),axis=0)
    lo,hi=pts[:,1].min(),pts[:,1].max()
    levels=[h for h in [-8.74,8.74] if lo+.82<h<hi-.82]
    cuts=[]
    for y in levels:
        # Edge-plane intersections are shared within a part.
        x=tri
        h=x[:,:,1]
        s=x[(h.min(1)<y)&(h.max(1)>y)]
        a=s[:,[0,1,2]].reshape(-1,3);b=s[:,[1,2,0]].reshape(-1,3)
        live=(a[:,1]<y)!=(b[:,1]<y)
        a,b=a[live],b[live]
        p=a+(b-a)*((y-a[:,1])/(b[:,1]-a[:,1]))[:,None]
        cuts.append(np.round(p,7))
    if cuts:pts=np.vstack([pts,*cuts])
    edge=np.vstack([np.eye(3),-np.eye(3)])
    for a,b in zip([lo-.01]+levels,levels+[hi+.01]):
        band=pts[(pts[:,1]>=a-1e-8)&(pts[:,1]<=b+1e-8)]
        yield reduce_hull(band,486,edge)

def shape_set(c,reset=False):
    path=c.folder/'cleavage.pkl'
    if path.exists() and not reset:return pickle.loads(path.read_bytes())
    bodies=[];cells=[];owner=[]
    for i,o in enumerate(cleave(c,M.sphere(R,248).as_original(1))):
        o.prepare(c)
        volume,x,I=inertia(o.tri)
        m=.007825*o.amount
        proxies=list(slice_hulls(o.tri))
        hull=reduce_hull(o.tri,1243,np.vstack([np.eye(3),-np.eye(3)]))
        bodies.append(SimpleNamespace(tri=o.tri,fields=o.fields,normals=o.normals,volume=o.amount,
          mass=m,x=x,J=I*m,hull=hull,compressed=volume,indices=range(len(cells),len(cells)+len(proxies))))
        cells.extend(proxies);owner.extend([i]*len(proxies))
    fitted=fit(cells,.013,owner)
    for piece in bodies:
        piece.cells=[dict(points=(fitted[j]-piece.x).ravel(),envelope=(cells[j]-piece.x).ravel()) for j in piece.indices]
    path.write_bytes(pickle.dumps(bodies,protocol=5))
    print('fragments',len(bodies),'cells',len(cells),'g',round(sum(x.mass for x in bodies),5),
        'compression volume change %',round(100*(sum(x.compressed for x in bodies)/sum(x.volume for x in bodies)-1),5))
    return bodies

def ring(rim,high,n=112):
    # Same turned profile and stud positions as the draw mesh.
    profile=[[rim,.0],[rim+6.8,.0],[rim+7.44,.67],[rim+7.44,high-.48],
              [rim+6.8,high],[rim+4.48,high],[rim+.32,high-.12],[rim,high-.39]]
    v=[[s*r*np.tan(pi/n),y,r] for s in [-1,1] for r,y in profile]
    for i in range(n):
        yield dict(type='hull',points=np.array(v).ravel(),p=[0,0,0],q=Rotation.from_rotvec([0,i*2*pi/n,0]).as_quat(),
                  label=-5,e=.458,mu=.282)
    for a in np.arange(8)*pi/4+.378:
        p=[(rim+5.9)*np.sin(a),high+.606,(rim+5.9)*np.cos(a)]
        yield dict(type='disc',r=1.268,h=1.212,p=p,label=-5,e=.338,mu=.321)

def drive(c,pieces,work,kinetic=.076,rise=10.95,tilt=.087,scatter=13,resistance=.368,skin=.0061,rim=54.63):
    start=c.meta['start'];k=c.at(start);cap=R-c.meta['land']
    rng=np.random.default_rng(scatter*513+227)
    # Launch sideways from the axis of the stress field. Use the pole
    # cones as two roots. The fragment accelerations are a prescribed
    # initial condition, not an explicit integration of the crack front.
    speed=[];twist=[]
    for i,o in enumerate(pieces):
        x,y,z=o.x
        aim=unit([x,tilt*y,z])
        amp=np.clip((547./o.volume)**.273,.53,1.936)
        if i==0:aim=unit([.74,-.386,.41]);amp=.681
        if i==1:aim=unit([-.36,.146,-.7]);amp=.357
        if i==14:aim=unit([.871,-.117,.512]);amp=1.027
        v=(aim+rng.normal(0,[.144,.061,.111]))*amp
        turn=rng.normal(0,1,3)
        w=unit(turn)*amp**.831*rng.uniform(.022,.057)
        speed.append(v*1000.);twist.append(w*1000.)
    e=perturb(pieces,np.array(speed),np.array(twist))
    ratio=np.sqrt(kinetic/e)
    die=c.meta['die'];thick=11.32
    c.meta.update(rim=rim,wall=rise,bodyMass=sum(o.mass for o in pieces))
    fixture=[dict(type='disc',h=h,r=r,offset=[0,y,0]) for r,h,y in [(die,thick,thick/2),(31,7.,thick+3.5),
            (25.,24.,thick+17.),(40.,8.,thick+31.),(93.,6.,thick+37.)]]
    w=Debris(c,die=die,fullRig=True,listen=True,seal=True,dies=fixture,fixed=list(ring(rim,rise)),
            scale=8.,hz=1450,iterations=17,substeps=5,ccdSteps=4,mu=.359,bedFriction=.358,
            bedBounce=.29,drag=1.,tumble=1.65,e=resistance,minDv=17.,allowed=.00041,prediction=.044,soft=.119,skin=skin,
            settle=k+round(.744*c.fps),resting=dict(natural=233,drag=21.,tumble=41.,limit=.115))
    for o in pieces:
        J,F=np.linalg.eigh(o.J)
        if np.linalg.det(F)<0:F[:,0]*=-1
        points=o.hull-o.x
        mark=w.body(p=o.x+[0,cap,0],parts=o.cells,first=k,points=points.ravel(),extent=np.max(np.linalg.norm(points,axis=1)),
            v=o.velocity*ratio,spin=o.spin*ratio,mass=o.mass,inertia=J,frame=Rotation.from_matrix(F).as_quat())
        w.mesh(mark,o.tri-o.x,o.normals,o.fields)
    print('prescribed launch',kinetic,'J from',work,'J, energy fraction',round(kinetic/work,6),flush=True)
    return w

def finish(w,cache=False):
    c=w.w;k=c.at(c.meta['start']);r=c.meta['rim']
    w.solve(not cache)
    m=w.motion
    live=np.linalg.norm(m[-1,:,3:],axis=1)>.8
    pos=m[-1,:,:3]
    mass=np.array([p['mass'] for p in w.bodies])
    radius=np.linalg.norm(pos[:,::2],axis=1)
    print('retained',np.round((mass*((radius<r)&live)).sum()/mass.sum(),4),'rest',w.stats['atRest'],
        'radial',radius.round(1),'height',pos[:,1].round(1),flush=True)
    w.life[:,0]=0
    m[:k]=m[k]
    return w

def solve(seed,cache=False,**kw):
    if not kw:
        from race_trials import candidates
        kw=list(candidates())[60]
    c,work=brittle(seed)
    pieces=shape_set(c,os.getenv('REFRESH')=='1')
    w=finish(drive(c,pieces,work,**kw),cache)
    return w,pieces,work

def adopt(trial,seed=52):
    from race_trials import candidates
    import shutil
    src=BAKE/'balltrial'/str(trial)
    c,work=brittle(seed)
    pieces=shape_set(c)
    kw=list(candidates())[trial]
    w=drive(c,pieces,work,**kw)
    orig=(src/'rigid.json').read_text()
    spec=json.dumps(dict(gap=c.gap,fps=c.fps,spec=w.bodies,options=w.options),default=packable,separators=(',',':'),allow_nan=False)
    assert json.loads(orig)==json.loads(spec)
    for path in src.glob('*'):
        if path.name!='out.log':shutil.copy(path,c.folder/path.name)
    return finish(w,True),pieces,work

def record(w,pieces,work):
    c=w.w
    for ts,i,j,E,x,y,z,v in w.impacts:
        if ts<c.meta['start'] or E<1.e-7:continue
        c.event(ts,'chink',x,z,min(.86,.657*(E/.0041)**.36),part=int(i),target=int(j),v=v,gram=pieces[int(i)].mass)
    for i in range(9):
        tick=c.contact+c.u(.126,1.39)
        c.event(tick,'tension',c.u(-3,3),c.u(-3,3),c.u(.043,.163))
    kinetic=.5e-9*sum(p.mass*np.dot(d['v'],d['v'])+d['spin']@p.J@d['spin']for p,d in zip(pieces,w.bodies))
    stats=dict(w.stats,work=work,releasedKinetic=kinetic,volumeFraction=sum(p.volume for p in pieces)/(4*pi*R**3/3))
    w.send(.0019)
    c.finish(stats)
if __name__=='__main__':
    trial=int(os.getenv('TRIAL','60'))
    from race_trials import candidates
    for token in sys.argv[1:] or ['52']:
        if os.getenv('ADOPT'):measured=adopt(trial)
        else:measured=solve(int(token.lstrip('+')),token.startswith('+'),**list(candidates())[trial])
        import race_support,bearing_spall,shard_tree
        race_support.correct(measured[0])
        bearing_spall.fines(measured[0],measured[1])
        shard_tree.supply(measured[0],measured[1])
        record(*measured)
