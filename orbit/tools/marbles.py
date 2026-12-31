"""Soda-lime glass. Contact-triggered radial cleavage and polar cones.
Visible fragments carry a material-space coordinate field for the inclusion."""
from fracture import *
import splinters
from meridian import kinetic

def support_planes(normals,rest):
    assert 2<=len(normals)<=24
    z=np.max(rest@normals.T,axis=0)
    return np.c_[normals,z+1.5e-7]

def create(seed,cache=False):
    many=seed==52
    if many:
        at=[.7375,1.054,1.346,1.614,1.716,1.895,2.135]
        radii=np.array([12.24,12.04,11.89,11.71,11.57,11.42,11.21])
        a=np.array([0.,.0,3.,5.,1.,4.,2.])*pi/3.+.131
        p=np.c_[np.sin(a),np.cos(a)]*25.08
        p[0]=0.
    else:
        at=[.788,1.32,1.755]
        radii=np.array([16.3,15.7,15.19])
        p=np.array([[0.,-10.8],[-16.12,17.6],[16.69,17.6]])
    c=Job('marbles',seed,2*radii.max(),down=3.23,approach=.508,hold=.344,up=.77,pause=.47,clearance=18.7,fps=240)
    rng=c.rng;u=c.u
    origin=np.c_[p[:,0],radii,p[:,1]]
    at=[c.t[c.at(x)] for x in at]
    # Slight size and strength differences establish the order. Each ball
    # breaks only after its own contact patch has acquired compressive load.
    crush=u(.135,.224,len(radii))
    lower=float(os.getenv('GLASS_RAMP',6.12 if many else 7.42))
    line=[[c.contact,c.h]]+[(a,2*r-delta) for a,r,delta in zip(at,radii,crush)]+[(c.bottom,lower)]
    c.gap[c.t>=c.contact]=keyframe(c.t[c.t>=c.contact],line,.134)
    c.gap+=(c.top-lower)*c.unload
    c.meta.update(height=c.h,die=48.6 if many else 47.1,glass=[],model='brittle')
    w=Debris(c,secondary=True,rimSupport=True,die=c.meta['die'],iterations=12,allowed=.0021,prediction=.079,substeps=6,scale=79,hz=1540,ccdSteps=4,soft=.437,
             mu=.367,e=.341,density=2512,drag=.344,tumble=1.94,bedFriction=.392,bedBounce=.162,minDv=76,settle=c.at(c.release+.122))
    interfaces={}
    for i,(r,p0,ts,d0) in enumerate(zip(radii,origin,at,crush)):
        k=c.at(ts);x,y,z=p0
        start=float(c.t[np.argmax(c.gap<=2*r)])
        c.event(start,'tap',x,z,.135)
        c.event(ts,'shatter',x,z,u(.62,.96),radius=r,index=i)
        q=Rotation.random(random_state=rng).as_quat()
        hue=[0,2,4,1,6,3,5][i] if many else [2,1,3][i]
        strength=u(.76,1.17)
        c.meta['glass'].append(dict(r=r,p=p0.tolist(),breakAt=float(ts),touch=start,q=q.tolist(),hue=hue,squash=(2*r-d0-.025)/(2*r)))
        # Modified Hertzian branch; the damaged surface limits the ideal
        # elastic pressure. Abrupt release and finite line compliance.
        elastic=np.maximum(0,2*r-c.gap)
        load=4./3.*54700.*np.sqrt(r)*(elastic*.5)**1.5
        peak=load[k]*strength
        c.F+=np.where(c.t<=ts,load*strength,peak*np.exp(-np.maximum(0,c.t-ts)/.0036))
        # The intact neighbours remain constraints until their own cleavage.
        w.body(fixed=True,p=p0,type='sphere',r=r*.998,first=0,end=k)
        if i==0:c.cue(ts,'中心开裂',.205)
        elif i==len(radii)-1:c.cue(ts,'余珠爆裂',.289)
        elif i==1:c.cue(ts,'连锁崩裂',.162)
        else:c.free.append([ts,ts+.136])
        # Work of the two nonlinear polar contacts integrated up to fracture.
        joules=.4*peak*d0*.001
        for tri,rest,ctr,surface,vel,spin,mode,planes in kinetic(seed,i,r,d0,joules):
            normal=orient(tri);n=np.repeat(normal[:,None,:],3,axis=1)
            n[surface]=unit(rest[surface])
            offset=p0.copy();offset[1]-=d0*.5
            field=rest.reshape(-1,3)/r
            flags=np.array([np.full(len(field),i),np.repeat(surface,3),np.full(len(field),hue)],dtype=np.uint8).T
            b=w.poly(tri+offset,k,center=ctr+offset,normals=n,custom={'rest':field,'tag':flags},shrink=.996,
                  v=vel,spin=spin,mu=u(.311,.434),e=u(.247,.472),shard=mode)
            interfaces[b]=support_planes(planes,field)
    c.cue(c.bottom,'碾压碎玻璃');c.cue(c.release,'回程')
    w.solve(not cache)
    source={b:j for j,(b,k,n) in enumerate(w.links)}
    for i,cut in enumerate(w.cuts):
        group=source[cut['parent']];part=cut['packet']
        tri=np.array(part['surface']).reshape(-1,3,3)
        pos=tri.reshape(-1,3)+np.array(part['p'])
        parent=w.vertex[group]
        # The same affine material map takes the coloured inclusion onto
        # the newly exposed face and is inherited recursively by both halves.
        mat=np.linalg.lstsq(np.c_[parent,np.ones(len(parent))],w.geometry['rest'][group],rcond=None)[0]
        rest=np.c_[pos,np.ones(len(pos))]@mat
        exterior=np.all(np.linalg.norm(rest,axis=1).reshape(-1,3)>.981,axis=1)
        polygon=rest.reshape(-1,3,3)
        exterior&=np.sum(orient(polygon)*polygon.mean(1),axis=1)>.972
        exterior[-part['cap']:]=False
        # Carry real clipping domains along secondary splits. The final
        # triangle fan is a new common halfspace, oriented outwards.
        a,b,f=np.swapaxes(polygon[-part['cap']:],0,1)
        h=unit(np.cross(b-a,f-a).sum(0))
        if h@(a.mean(0)-rest.mean(0))<0:h=-h
        addition=support_planes(np.r_[interfaces[cut['parent']][:,:3],h[None]],rest)
        interfaces[cut['index']]=addition
        tags=np.broadcast_to(w.geometry['tag'][group][0],(len(pos),3)).copy()
        tags[:,1]=np.repeat(exterior,3)
        n=np.repeat(orient(tri)[:,None,:],3,axis=1)
        n[exterior]=unit(rest.reshape(-1,3,3)[exterior])
        source[cut['index']]=len(w.links)
        w.mesh(cut['index'],tri,n,{'rest':rest,'tag':tags})
        if i%2==0:
            k=part['first'];x,y,z=cut['pos'];amplitude=c.u(.079,.42)
            ts=cut.get('onset',k)/c.fps
            c.event(ts,'secondary',x,z,amplitude,radius=3.,parent=cut['parent'])
            c.F+=amplitude*412*np.exp(-abs(c.t-c.t[k])/.00496)
    for t,b,j,E,x,y,z,v in w.impacts:
        if abs(x)>234 or abs(z)>234 or y<-.02:continue
        if E<3.e-7:continue
        if v<108:continue
        c.event(t,'tink',x,z,float(min(.62,.138*(E/.00018)**.386)),speed=v,energy=E,source=int(b),target=int(j))
    # Dynamic shard contact produces a much smaller secondary signal after
    # cleavage. The force on intact spheres is already accounted for above.
    rubble=gaussian_filter1d(w.reaction,.85)
    c.F+=rubble.clip(0,1810)
    c.extra(debris=rubble)
    splinters.make(c,w,interfaces)
    widths=[len(interfaces[b]) if b in interfaces else 0 for b in range(len(w.bodies))]
    c.push('indexPlane',np.cumsum([0]+widths).astype('u4'))
    c.push('planes',np.concatenate([interfaces[i] for i in sorted(interfaces)]).astype('f'))
    print('planes per shard',np.quantile(widths,[0,.25,.5,.9,1]))
    w.send();stats=w.check(headRadius=c.meta['die']);print(stats)
    c.finish(stats)
if __name__=='__main__':
    for i in sys.argv[1:] or ['52','87']:
        create(int(i.strip('+')),i.startswith('+'))
