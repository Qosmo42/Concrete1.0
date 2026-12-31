"""Coupled stages for perforated ceramic units. Irregular crack growth while
the web carries load, then contact-driven secondary fragmentation."""
from masonry import *
from claybrick import normals
from scipy.ndimage import gaussian_filter1d

def timing(c,A,start):
    a=A.samples
    alpha=.157
    when=c.contact+(start-c.contact)*((1.-alpha)*a[:,0]/A.limit+alpha*a[:,2]/a[-1,2])
    when=np.maximum.accumulate(when+np.arange(len(when))*1e-8)
    when=c.contact+(when-c.contact)*(start-c.contact)/(when[-1]-c.contact)
    active=(c.t>=c.contact)&(c.t<=start)
    c.gap[active]-=np.interp(c.t[active],when,a[:,0])
    c.F[active]=np.interp(c.t[active],when,a[:,1])
    threshold=when[1:2*len(A.events):2]
    for i,e in enumerate(A.events):
        ix=e['idx']
        mass=A.area[ix].sum()
        x,y,z=np.average(A.center[ix],axis=0,weights=A.area[ix])
        c.event(threshold[i],'craze',x,z,float(.614*(mass/630.)**.372),area=mass,sequence=i,
                load=e['F'],count=len(ix),height=y)
    return threshold,when[int(np.argmax(a[:,1]))],when

def seam_times(c,A,parts,trail,threshold,start,released):
    onset={}
    for j,(i,l,area,cen,n,m) in enumerate(A.bonds):
        if A.damage[j]>=0:at=threshold[A.damage[j]]
        else:
            share=None
            for a,b in zip(trail[i],trail[l]):
                if a.i!=b.i:break
                share=a.i
            at=start if share is None else c.t[released[share]] if share in released else c.t[-1]+1.
        for a,b in [(i,l),(l,i)]:
            uid=a,parts[b]['site']
            onset[uid]=min(onset.get(uid,1000.),at)
    return onset

def geometry(c,w,stages,leaf,parts,b,A,rotation,onset,start):
    if not os.getenv('PLAIN'):
        from clay_surface import surface
        parts=surface(c.seed,c.meta['layout'])
    for i,p in enumerate(parts):
        body=int(leaf[i])
        rest=p['tri'];frame=rotation[i]
        local=(rest-A.x[i])*[1.,(b.H-A.limit)/b.H,1.]
        raw=p['region']
        code=np.array(raw,dtype='u2')
        for val in np.unique(raw[raw>=CUT]):
            when=onset.get((i,int(val-CUT)),start)
            code[raw==val]=round(when*c.fps)+10
        w.mesh(body,local@frame.T,normals(p)@frame.T,{'rest':rest,'region':np.repeat(code,3)})

def settle(c,w,leaf):
    # An almost stationary hard crumb may creep in a confined pocket.
    # Static rolling friction damps that motion after the die has cleared.
    # Leave larger motions and unsupported fragments alone.
    first=c.at(c.release+.199)
    fade=smooth((c.t[first:]-(c.release+.199))/.361)
    for b in leaf:
        if w.life[b,1]<c.n or w.bodies[b]['mass']>1.82:continue
        s=w.motion[first:,b]
        r=np.linalg.norm(np.ptp(s[:,:3],axis=0))
        if not .001<r<3.8:continue
        d=np.linalg.norm(np.diff(s[:,:3],axis=0),axis=1)
        if np.quantile(d,.95)>.38:continue
        if np.min(s[:,3:]@s[0,3:])<.859:continue
        anchor=np.median(s[:72],axis=0)
        calm=gaussian_filter1d(s,4.,axis=0)
        s[:]=s*(1-fade[:,None])+(calm*(1-fade[:,None])+anchor*fade[:,None])*fade[:,None]
        s[:,3:]/=np.linalg.norm(s[:,3:],axis=1,keepdims=True)
        print('static friction lock',b,round(r,4),'mm',flush=True)

def support(c,w):
    from rig_contacts import solve
    import hashlib
    data=dict(vertices=np.vstack(w.vertex),life=w.life,bodies=np.array(w.links),
              clock=np.c_[c.t,c.gap],motion=w.motion)
    stamp=hashlib.sha256(b''.join([a.tobytes()for a in data.values()])).hexdigest()
    path=c.folder/('edge2-'+stamp[:18]+'.npy')
    if not path.exists():
        shift=solve(c.meta,data,density=2,passes=(1,2,5,11))
        np.save(path,shift)
    else:shift=np.load(path)
    w.motion[:,:,:3]+=shift
    print('max correction %.4f'%np.linalg.norm(shift,axis=2).max(),flush=True)

def rolling(c,w):
    # Some hard pieces bridge the gap. With the real rough surfaces the
    # contact can move slightly to one side of the proxy hull. Apply the
    # minimum correction of orientation in the point-pair tangent plane.
    at={r['index']:r['k'] for r in w.ruptures}
    for j,(b,_,_) in enumerate(w.links):
        v=w.vertex[j]
        maximum=np.linalg.norm(v,axis=1).max()
        if maximum*2.<c.gap.min():continue
        lo=max(at.get(w.bodies[b].get('parent'),int(w.bodies[b]['first'])),c.at(c.meta['start']))
        pose=w.motion[lo:,b]
        ok=(np.linalg.norm(pose[:,[0,2]],axis=1)<c.meta['die']+1.)&(c.gap[lo:]<2.*maximum)
        if not ok.any():continue
        v=np.unique(np.round(v,6),axis=0)
        if len(v)>15:v=v[ConvexHull(v).vertices]
        x=np.flatnonzero(ok)
        R=Rotation.from_quat(pose[:,3:])
        allR=R.as_matrix()
        delta=np.zeros((len(pose),3))
        for it in range(9):
            matrices=allR[x]@Rotation.from_rotvec(delta[x]).as_matrix()
            local=matrices[:,1]
            y=local@v.T
            span=np.ptp(y,axis=1)
            pinch=span-c.gap[x+lo]+.019
            high=v[np.argmax(y,axis=1)]
            low=v[np.argmin(y,axis=1)]
            h=np.einsum('ijk,ik->ij',matrices,high)+pose[x,:3]
            need=(pinch>0.)&(np.hypot(h[:,0],h[:,2])<c.meta['die']-.007)
            if not need.any():break
            grad=np.cross(high-low,local)
            grad=grad/np.maximum(1.,np.sum(grad**2,axis=1))[:,None]
            shift=np.zeros_like(delta)
            shift[x[need]]=-grad[need]*(pinch[need,None]+.005)
            sigma=2.37 if it<3 else .943
            steady=gaussian_filter1d(shift,sigma,axis=0)
            delta+=.163*shift+1.26*steady
        peak=np.max(np.linalg.norm(delta,axis=1))
        if peak<.0001:continue
        assert peak<.104, (b,peak)
        print('adjusted',b,'rolling contact angle',round(np.rad2deg(peak),4),'degrees')
        pose[:,3:]=(R*Rotation.from_rotvec(delta)).as_quat()

def compaction(c,w,A,trail,start):
    # The rigid solver cannot store elastic energy at a failed interface.
    # Recover the associated crushing work from the measured locations
    # and surface areas of bonds cut in a secondary separation. The
    # characteristic work per area comes from this same model's pre-peak
    # internal energy, not a measured fracture-toughness test.
    loss=0.;area=0.
    for j,e in enumerate(A.events):
        ids=e['idx']
        x=A.history[j].astype('d').ravel()[A.ids[ids]]*e['d']
        W=.0005*np.einsum('ij,ijk,ik->i',x,A.K[ids],x)
        area+=A.area[ids].sum()
        loss+=W.sum()
    G=loss/area
    measures={}
    loose=0.
    for i,j,section,damaged in zip(A.a,A.b,A.area,A.damage):
        if damaged>=0:continue
        joint=None
        for l,r in zip(trail[i],trail[j]):
            if l.i!=r.i:break
            joint=l.i
        if joint is None:loose+=section
        else:measures[joint]=measures.get(joint,0.)+section
    D=-np.diff(c.gap)
    contact=gaussian_filter1d(w.reaction,3.15)
    increase=np.zeros(c.n)
    charged=0.
    for fracture in w.ruptures:
        b=fracture['index'];k=fracture['k']
        section=measures.get(b,0.)
        work=G*section
        available=.5e-9*w.bodies[b]['mass']*fracture['shock']**2
        fracture.update(section=float(section),surfaceEnergy=float(work),driven=0.)
        if c.t[k]>=c.release or work<=available or k<c.at(start)+3:continue
        # A free impact supplies its own energy. Only count the remainder
        # if there is a simultaneous path back to the moving ram.
        path=(1.-np.exp(-contact[k]/43.))*(1. if fracture['head'] or fracture['pinched'] else .437)
        path*=smooth((c.t[k]-start)/.177)
        width=np.clip(.046+.0019*np.sqrt(section),.044,.22)
        g=c.gap-c.gap[k]
        weight=np.exp(-.5*((g-.029)/width)**2)*smooth((c.t[k]+.012-c.t)/.018)
        weight*=smooth((c.t-start)/.036)*smooth((c.t[k]-c.t+.023)/.113+.71)
        J=.0005*((weight[:-1]+weight[1:])@D)
        if J<.000001:continue
        gain=min((work-available)*path/J,section*.81)
        increase+=weight*gain
        fracture['driven']=float(gain*J)
        charged+=gain*J
    print('secondary model',round(G*1.e6,2),'J/m2, initiation area',round(loose,3),
          'mm2, uncompensated work',round(charged,5),'J, peak N',round(increase.max(),2),flush=True)
    c.extra(separation=increase)
    c.F+=increase

def events(c,w,b,A,start):
    c.event(start,'burst',.0,.0,1.,released=int((A.damage>=0).sum()),width=b.W)
    for d in w.ruptures:
        j=d['index'];ts=c.t[d['k']];x,y,z=d['pos']
        amp=min(1.,.17+.63*(d['shock']/461.)**.491)
        c.event(ts,'grind',x,z,amp,shock=d['shock'],head=d['head'],pinched=d['pinched'],parent=int(j),
                surface=d['section'],energy=d['surfaceEnergy'],height=y,driven=d['driven'])
    reaction=gaussian_filter1d(w.reaction,1.46)
    c.F+=np.clip(reaction,0,122533)
    c.F*=1.-smooth((c.t-c.release)/.071)
    for ts,i,j,E,x,y,z,v in w.impacts:
        if abs(x)>451 or abs(z)>283 or y<-86 or E<.000008 or v<104:continue
        c.event(ts,'rubble',x,z,min(.55,.093*(E/.00021)**.381),energy=E,body=int(i),target=int(j),speed=v)

def make(seed,cache=False):
    layout=os.getenv('BLANK','C' if seed==52 else 'D')
    b,parts,A=prepare_unit(seed,layout)
    stages=contact_maps(seed,layout)
    H=b.H
    dark=b.dark
    c=Job('claybrick',seed,H,down=3.438,approach=.533,up=.955,hold=.308,pause=.592,fps=180,clearance=26.5)
    if os.getenv('EXPERIMENT') and os.environ['EXPERIMENT'].isalnum():
        c.id=os.environ['EXPERIMENT']
        c.folder=BAKE/c.id/str(seed)
        c.folder.mkdir(exist_ok=True,parents=True)
    start=c.t[c.at(1.51 if dark else 1.786)]
    k=c.at(start)
    die=102.61 if dark else 93.12
    end=float(os.getenv('FINAL',31.74 if dark else 28.2))
    c.meta.update(height=H,die=die,width=b.W,depth=b.D,red=dark,model='ligament',
                  start=start,opening=start,stroke=A.limit,interfaces=A.nb,broken=int((A.damage>=0).sum()),
                  layout=layout,initialMass=sum(s['mass']for s in stages))
    threshold,peak,when=timing(c,A,start)
    c.cue(threshold[0],'孔壁起裂')
    c.cue(peak,'承载峰值')
    c.cue(start,'砖肋断开',.357)
    c.cue(c.bottom,'压至最低点')
    c.cue(c.release,'回程')
    load=clamp((c.t-start)/(c.bottom-start))
    crush=.511*linear_ramp(load,.087)+.489*(1.-(1.-load)**3.27)
    c.gap[k:]=H-A.limit-(H-A.limit-end)*crush[k:]+(c.top-end)*c.unload[k:]
    c.F[k:]=c.F[k]*np.exp(-(c.t[k:]-start)/.0021)
    work=-np.trapz(c.F[:k+1],c.gap[:k+1])*.001
    w=Debris(c,seal=True,bed=193.,bonded=True,die=die,iterations=10,substeps=int(os.getenv('SUB',5)),
          allowed=.0047,prediction=.112,soft=.454,scale=137,hz=491,ccdSteps=3,
          mu=.627,e=.096,drag=3.38,tumble=7.82,bedFriction=.583,bedBounce=.073,minDv=84.,
          dies=[dict(type='disc',r=die,h=21.,offset=[0,10.5,0])],fullRig=True,skin=.026,
          listen=True,shiftEnergy=os.getenv('IMPACT','1')=='1',omitOld=True,minSoundSpeed=91.,minSoundEnergy=6.4e-8,
          settle=c.at(c.release+.006),resting=dict(natural=156,limit=.34,drag=46.,tumble=59.))
    history,rotation=pose_history(c,b,A,stages,crush,k,when)
    roots,leaf,trail=arrange(w,stages,A,b,k,work)
    w.solve(not cache)
    if os.getenv('CACHE_ONLY'):return
    released=inheritance(w,roots,leaf,k,history)
    onset=seam_times(c,A,parts,trail,threshold,start,released)
    geometry(c,w,stages,leaf,parts,b,A,rotation,onset,start)
    if not os.getenv('PLAIN'):
        settle(c,w,leaf)
        rolling(c,w)
        support(c,w)
    compaction(c,w,A,trail,start)
    events(c,w,b,A,start)
    if not os.getenv('BARE'):
        from clay_spall import run as scatter
        grains=scatter(c,w)
    c.extra(reaction=w.reaction,settling=crush)
    w.send()
    stats=w.check(headRadius=die)
    stats.update(ruptures=len(w.ruptures),components=len(roots),opening=round(start,5),broken=int(sum(A.damage>=0)))
    print(stats)
    c.finish(stats)
if __name__=='__main__':
    for key in sys.argv[1:] or ['52','65']:make(int(key.strip('+')),key.startswith('+'))
