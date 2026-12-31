"""Quasistatic bond loss, collapse and crushing of the hollow clay tests."""
from brickwork import *
from clusters import *
def solid_time(c,A,start):
    a=A.samples
    # Arc length along monotonically increasing displacement, with a short
    # finite clock for force redistribution in a damage avalanche.
    at=c.contact+(start-c.contact)*(.862*a[:,0]/A.limit+.138*a[:,2]/a[-1,2])
    active=(c.t>=c.contact)&(c.t<=start)
    c.gap[active]-=np.interp(c.t[active],at,a[:,0])
    c.F[active]=np.interp(c.t[active],at,a[:,1])
    threshold=at[1:2*len(A.events):2]
    for i,e in enumerate(A.events):
        ix=e['idx']
        mass=A.area[ix].sum()
        x,y,z=A.center[ix].mean(0)
        c.event(threshold[i],'craze',x,z,float(.614*(mass/630.)**.372),area=mass)
    return threshold,at[int(np.argmax(a[:,1]))]

def normals(p):
    tri=p['tri']
    core=tri.reshape(-1,3)
    fac=p['region']
    raw=orient(tri)
    n=np.repeat(raw[:,None,:],3,axis=1)
    # Preserve the grain of the mould and the jaggedness of the cut.
    # A little averaging within an existing region softens planar artefacts.
    key=np.c_[np.rint(core*1.e4),np.repeat(fac,3)]
    _,ids=np.unique(key,axis=0,return_inverse=True)
    ids=ids.flatten()
    blend=np.zeros((ids.max()+1,3))
    np.add.at(blend,ids,n.reshape(-1,3))
    avg=unit(blend[ids]).reshape(n.shape)
    amount=np.select([fac==2,fac==4,fac>=CUT],[.833,.547,.277],default=.094)
    fraction=amount[:,None]*clamp((np.sum(n*avg,axis=2)-.13)*3.32)
    return unit(n+(avg-n)*fraction[:,:,None])
def make(seed,cache=False):
    b,parts,A=prepare(seed)
    W,H,D=b.W,b.H,b.D
    dark=b.dark
    c=Job('claybrick',seed,H,down=3.438,approach=.533,up=.955,hold=.308,pause=.592,fps=180,clearance=26.5)
    u=c.u
    start=c.t[c.at(1.51 if dark else 1.786)]
    k=c.at(start)
    die=102.61 if dark else 93.12
    end=32.8 if dark else 35.6
    c.meta.update(height=H,die=die,width=W,depth=D,red=dark,model='ligament',
                  opening=start,stroke=A.limit,interfaces=A.nb,broken=int((A.damage>=0).sum()))
    threshold,peak=solid_time(c,A,start)
    c.cue(threshold[0],'孔壁起裂')
    c.cue(peak,'承载峰值')
    c.cue(start,'砖肋断开',.361)
    c.cue(c.bottom,'碎料压实')
    c.cue(c.release,'回程')
    load=clamp((c.t-start)/(c.bottom-start))
    crush=.613*linear_ramp(load,.117)+.387*(1.-(1.-load)**2.91)
    c.gap[k:]=H-A.limit-(H-A.limit-end)*crush[k:]+(c.top-end)*c.unload[k:]
    c.F[k:]=c.F[k]*np.exp(-(c.t[k:]-start)/.0123)
    groups=islands(A,seed,5,48.1 if dark else 46.)
    compact=np.array([1.,(H-A.limit)/H,1.])
    tri=[p['tri']*compact for p in parts]
    # The early radial release is powered by only a small fraction of the
    # strain work. No noise terms are added to resting objects.
    r=np.abs(A.x[:,0])/W+np.abs(A.x[:,2])/D
    elastic=np.array(A.dx[:,:3])
    elastic[:,1]+=A.x[:,1]*A.limit/H
    vec=unit(A.x-[0.,.51*H,0.])*[1.,.17,1.]
    vel=vec*(.24+.75*r[:,None]**2)*u(55.,251.,(len(parts),1))
    vel+=elastic*[1582.,697.,1575.]
    vel+=c.rng.normal(0,[61.,38.,47.],vel.shape)
    volumes=np.array([p['volume'] for p in parts])
    vel-=np.average(vel,axis=0,weights=volumes)
    spin=c.rng.normal(0.,6.31,vel.shape)
    fraction=np.sum(.5*np.sum(vel**2,axis=1)*volumes*1.833e-9*1.e-3)
    print('nominal translation energy J',fraction)
    levels=np.array([p for j in range(b.ny) for p in [b.ty+j*b.py,(j+1)*b.py]])*compact[1]
    w=Debris(c,seal=True,bed=195.47,bonded=True,die=die+.337,iterations=8,substeps=4,allowed=.005,prediction=.128,soft=.731,
         scale=216,hz=534,ccdSteps=2,mu=.618,e=.096,drag=5.92,tumble=6.523,bedFriction=.569,bedBounce=.087,minDv=66)
    family,leaf,shell=bind(w,A,groups,k,tri,levels,vel,spin,
              dict(density=1833.,clearance=.921 if dark else .915,resist=[131.,357.],arm=[8,41],limit=[.33,1.76]))
    w.solve(not cache)
    inherit(w,family,k)
    print('secondary events',len(w.ruptures))
    event={r['index']:c.t[r['k']] for r in w.ruptures}
    arrival={}
    for j,(i,l,area,cen,n,m) in enumerate(A.bonds):
        if A.damage[j]>=0:time=threshold[A.damage[j]]
        elif shell[i]==shell[l] and shell[i]>=0:time=event.get(shell[i],c.t[-1]+1.)
        else:time=start
        arrival[i,parts[l]['site']]=time
        arrival[l,parts[i]['site']]=time
    for i,p in enumerate(parts):
        body=int(leaf[i])
        where=base_stats(tri[i])[0]
        local=tri[i]-where
        w.motion[:k,body,:3]=where
        w.motion[:k,body,6]=1.
        w.life[body,0]=0
        raw=p['region']
        code=np.array(raw,dtype='u2')
        for val in np.unique(raw[raw>=CUT]):
            when=arrival.get((i,int(val-CUT)),start)
            code[raw==val]=round(when*c.fps)+10
        w.mesh(body,local,normals(p),{'rest':p['tri'],'region':np.repeat(code,3)})
    # Fine material leaves the lips of holes and the scored outer skin.
    dust=Grains(c,die,e=.265,slide=.684,drag=.00346,roll=1971)
    for i,e in enumerate(A.events):
        for j in e['idx']:
            pos=A.center[j].copy()
            q=np.min(np.c_[D*.5-abs(pos[2]),W*.5-abs(pos[0]),abs(H-pos[1]),pos[1]])
            if q>18 or A.area[j]<36:continue
            pos[2]=np.sign(pos[2]+.01)*(D*.5+u(-1,1.))
            ts=threshold[i]
            direction=np.sign(pos[2])
            dust.spray(ts,pos,int(u(2,7)),2.31,(78.,473.),(.103,.886),i%3,y=(-.289,.161),bias=(.0,direction*1.02))
    c.event(start,'burst',.0,.0,1.,released=int((A.damage>=0).sum()),width=W)
    for sign in [-1,1]:
        for j in range(b.nx+1):
            x=(j-b.nx/2)*b.px
            for z in [-1,1]:
                h=H*.5+sign*H*.219
                dust.spray(start+u(0.,.127),[x,h,z*D*.5],31,5.8,(172.,1491.),(.087,1.39),j%3,bias=(np.sign(x)*.44,z*.82))
    for i,d in enumerate(w.ruptures):
        j=d['index'];ts=c.t[d['k']];x,y,z=d['pos']
        if y<-18:continue
        amp=min(1.,.17+.61*(d['shock']/461.)**.491)
        c.event(ts,'grind',x,z,amp,shock=d['shock'],head=d['head'],pinched=d['pinched'])
        dust.spray(ts,[x,y,z],16,3.9,(116.,769.),(.131,1.27),i%3,y=(-.27,.291),bias=(np.sign(x)*.78,np.sign(z)*.71))
        if d['head']>.01 or d['pinched']:
            impulse=min(3941.,A.peak*.0421*amp)
            c.F+=impulse*np.exp(-np.where(c.t<ts,(ts-c.t)/.047,(c.t-ts)/.009))
    reaction=gaussian_filter1d(w.reaction,1.46)
    c.F+=np.clip(reaction,0,24533)
    c.F*=1.-smooth((c.t-c.release)/.071)
    for ts,i,j,E,x,y,z,v in w.impacts:
        if abs(x)>294 or abs(z)>247 or y<-42 or E<.000008 or v<104:continue
        c.event(ts,'rubble',x,z,min(.55,.093*(E/.00021)**.381),energy=E,body=int(i),target=int(j),speed=v)
    c.extra(reaction=reaction,settling=crush)
    dust.send();w.send()
    stats=w.check(headRadius=die)
    stats.update(ruptures=len(w.ruptures),components=len(family),opening=round(start,5),broken=int(sum(A.damage>=0)),nominalEnergy=fraction)
    print(stats)
    c.finish(stats)
if __name__=='__main__':
    for seed in sys.argv[1:] or ['52','65']:make(int(seed.strip('+')),seed.startswith('+'))
