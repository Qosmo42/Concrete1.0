"""Pack visible shells, measured force and fractures from the lamina solve."""
from chipskin import *
from grains import Grains
def record(seed):
    c,m,p,b,a,f,log=load(seed)
    n=len(p);u=c.u
    from wafer_drop import spill
    escaped=spill(c,p,m,a,f[:,1])
    np.save(c.folder/'skirt.npy',np.asarray(escaped).reshape(-1,8))
    assert len(a)==c.n and np.isfinite(a).all()
    # The highest point can be outside a narrow ram. Register contact
    # where the solver first reports a reaction on the steel itself.
    horizon=int(np.flatnonzero(f[:,2]>.00001)[0])
    c.contact=float(c.t[horizon])
    for e in c.events:
        if e['kind']=='contact':e['t']=c.contact
    placed=horizon-2
    # Keep the preloaded rest configuration for the approach. Some
    # iterative residual jitter is not visible to the naked eye.
    a[:placed]=a[placed]
    a[:,:,3:7]/=np.maximum(.00001,np.linalg.norm(a[:,:,3:7],axis=2,keepdims=True))
    a[1:,:,3:7]*=np.cumprod(np.where(np.sum(a[1:,:,3:7]*a[:-1,:,3:7],axis=2)<0,-1.,1.),axis=0)[:,:,None]
    # A short exposure in the contact solver rejects solver-scale chatter.
    # A real snap moves too far to be smoothed and retains its full motion.
    dv=np.linalg.norm(np.gradient(a[:,:,:3],axis=0),axis=2)
    smoothV=gaussian_filter1d(a[:,:,:7],1.12,axis=0)
    weight=(1.-smooth((dv-.036)/.136))*smooth((c.t[:,None]-c.contact+.071)/.071)
    a[:,:,:7]+=(smoothV-a[:,:,:7])*weight[:,:,None]
    a[:,:,3:7]/=np.linalg.norm(a[:,:,3:7],axis=2,keepdims=True)
    Y=a[:,:,:3]
    # Contact energies are recorded only at genuine changes of relative
    # velocity. Condensed spring reactions themselves are not impacts.
    dust=Grains(c,m['die'],0,e=.349,slide=.702,drag=.00321,roll=1789)
    cracks=log[log[:,0]==0]
    crushed=log[log[:,0]==2]
    for _,t,i,j,x,y,z,work,width in cracks:
        size=min(1.4,(work/.45)**.312)
        layer=p[int(i)]['layer']
        c.event(t,'snap',x,z,size,width=width,work=work,layer=layer)
        o=np.hypot(x,z)
        if os.getenv('LEGACY') and (o>19. and u()<.64 or o>31.):
            dust.spray(t,[x,y,z],int(u(2.,7.2)),1.39,(113.,713.),(.062,.64),layer%4,
                       y=(-.43,.48),bias=(.76*x/o,.82*z/o),aspect=(.27,.71))
    for _,t,i,j,x,y,z,r,final in crushed:
        if u()>.25:continue
        c.event(t,'crumb',x,z,min(.47,.151*r**.37),flatten=final)
    y=np.gradient(Y,axis=0)*c.fps
    high=np.linalg.norm(np.gradient(y,axis=0),axis=2)
    last=np.full(n,-.3)
    for _,t,i,j,x,alt,z,v,J in log[log[:,0]==1]:
        if t<c.contact or alt<-16 or abs(x)>174 or abs(z)>165:continue
        k=c.at(t);i=int(i);j=int(j)
        if t-last[i]<.031:continue
        dv=max(high[k,i],high[k,j] if j<n else 0.)
        if dv<39. and (dv<15 or j!=n):continue
        last[i]=t
        gain=clamp((dv/378.)**.631)*u(.53,.937)
        c.event(t,'flit',x,z,gain,turn=dv,clatter=(j==n),mass=p[i]['mass'])
    first=cracks[0,1]
    times=[cracks[int(len(cracks)*q),1] for q in [.28,.73]]
    c.cue(first,'薄边先裂',.101)
    c.cue(times[0],'叠层滑移',.139)
    c.cue(times[1],'碎片连断',.148)
    spillAt=c.t[np.argmax(np.gradient(np.mean(np.hypot(a[:,:,0],a[:,:,2]),axis=1)))]
    if c.cues[-1]['t']+.112<spillAt<c.bottom-.104:c.cue(spillAt,'层间滑脱')
    c.cue(c.bottom,'碎屑压实')
    c.cue(c.release,'回程')
    c.gap=f[:,1];c.h=f[horizon,1];c.top=f[0,1]
    c.F=gaussian_filter1d(f[:,2],.56)
    c.F[:horizon]=0.
    c.extra(intact=f[:,3],rattle=f[:,4])
    c.meta.update(optical=os.getenv('OPTICAL','1')=='1',model='lamina',height=float(c.h),flavor=seed!=52,bonds=len(b),cracks=len(cracks),first=first,**m)
    c.push('motion',a[:,:,:7],True,[max(.0033,float(np.max(np.abs(a[:,:,k])))/32764) for k in range(3)]+[1/32766]*4)
    c.push('life',np.tile(np.array([0,c.n],dtype='<u2'),(n,1)))
    c.push('pore',(np.round(a[:,:,7]*65535)).astype('<u2'))
    s=Skins(seed,p);s.send(c)
    from wafer_flight import detached
    detached(c,m,p,b,a)
    if os.getenv('LEGACY'):
        dust.send()
        count=len(dust.packets)
    else:
        from wafer_crumb import grind
        count=grind(c,m,p,b,a,log)
    stats=dict(fragments=len(p),bonds=len(b),snaps=len(cracks),mass=sum(t['mass'] for t in p),fines=count,
               span=np.round(np.ptp(a[-1,:,:3],axis=0),3).tolist(),settlingP95=float(np.percentile(np.linalg.norm(np.diff(a[-18:,:,:3],axis=0),axis=2),95)))
    print(stats)
    c.finish(stats)
if __name__=='__main__':
    for seed in sys.argv[1:] or ['52','83']:record(int(seed))
