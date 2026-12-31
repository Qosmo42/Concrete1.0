"""Bake the elliptical cross sections, tears, friction marks and wax chips."""
from wax import *
def surface(c,meta,a):
    n=len(a);m=a.shape[1]
    paint=np.zeros(m,dtype='i')
    radii=np.zeros(m)
    half=np.zeros(m)
    bare=np.zeros(m)
    for j,r in enumerate(meta['rods']):
        h=np.asarray(r['edges'])
        n0=r['first'];s=slice(n0,n0+len(h)-1)
        y=h[:-1]+np.diff(h)*.5
        tip=clamp((y-(r['length']-10.3))/10.3) if r['tip'] else np.zeros(len(y))
        radii[s]=r['radius']*(1.-tip)+tip*1.13
        half[s]=np.diff(h)*.5
        paint[s]=r['color']
        bare[s]=np.where((y<9.21)|(y>r['length']-14.29),1.,.13) if r['tip'] else 1.
    R=Rotation.from_quat(a[:,:,3:7].reshape(-1,4)).as_matrix().reshape(n,m,3,3)
    u=R[:,:,1,:]
    A,Y,B,C=[a[:,:,j] for j in range(7,11)]
    x=-(u[:,:,0]*A+u[:,:,2]*C);z=-(u[:,:,2]*B+u[:,:,0]*C);y=-u[:,:,1]*Y
    rr=np.hypot(x,z)
    bottom=a[:,:,1]-rr*radii-np.abs(y)*half
    xy=radii[None,:]/np.maximum(rr,.13)
    p0=a[:,:,:3].copy()
    p0+=np.einsum('kbij,kbj->kbi',R,np.stack([xy*(x*A+z*C),half*Y*np.clip(y*5,-1.,1.),xy*(x*C+z*B)],axis=2))
    xz=p0[:,:,[0,2]]
    # Pigment is dragged only by a sliding, exposed wax contact. Elevate a
    # trail by a few microns for drawing on the supporting plane.
    slip=np.linalg.norm(xz[1:]-xz[:-1],axis=2)
    slide=np.linalg.norm(a[1:,:,:3]-a[:-1,:,:3],axis=2)
    # Exclude material below the rim of the platen, including debris
    # travelling over the lower steps of the machine. An edge rolling
    # without rubbing does not draw a streak.
    face=(abs(bottom)<.151)&(np.linalg.norm(xz,axis=2)<192.17)
    contact=np.einsum('kbij,kbj->kbi',R[1:]-R[:-1],np.einsum('kbji,kbj->kbi',R[:-1],(p0-a[:,:,:3])[:-1]))+np.diff(a[:,:,:3],axis=0)
    loss=np.linalg.norm(contact[:,:,[0,2]],axis=2)
    valid=face[1:]&face[:-1]&(slip>.046)&(slip<4.01)&(slide>.022)&(loss>.021)
    rubbing=np.where(valid,loss,0.).sum(1)
    i,j=np.nonzero(valid)
    live=(c.u(size=len(i))<bare[j])&(c.t[i]>=c.contact)
    i=i[live];j=j[live]
    if len(i)>10300:
        idx=np.sort(c.rng.choice(len(i),10300,replace=False))
        i=i[idx];j=j[idx]
    points=xz[i,j]
    pattern=np.c_[points,xz[i+1,j],c.t[i],paint[j],c.u(.18,1.41,len(i)),c.u(.13,.85,len(i))]
    c.push('drawn',pattern.astype('f'))
    c.push('leads',j.astype('<u2'))
    return paint,rubbing
def make(seed):
    c,m,n,f,e,a=source(seed)
    assert len(a)==c.n and np.isfinite(a).all()
    A,Y,B,C=[a[:,:,j] for j in range(7,11)]
    det=(A*B-C*C)*Y
    vol=float(np.max(abs(det-1.)))
    assert vol<.0001,vol
    k=c.at(c.contact)
    a[:k]=a[k-1]
    from jacket import spill
    impacts,retired=spill(c,m,e,a,f[:,1])
    np.savez(c.folder/'after.npz',impacts=np.array(impacts).reshape(-1,8),retired=retired)
    c.h=f[k,1];c.top=f[0,1];c.gap=f[:,1]
    c.F=gaussian_filter1d(f[:,2],1.21)
    c.F[:k]=0.
    c.meta.update(m,model='wax',height=c.h)
    a[1:,:,3:7]*=np.cumprod(np.where(np.sum(a[1:,:,3:7]*a[:-1,:,3:7],axis=2)<0.,-1.,1.),axis=0)[:,:,None]
    velocity=np.linalg.norm(np.gradient(a[:,:,:3],axis=0),axis=2)
    filtered=gaussian_filter1d(a[:,:,:11],1.04,axis=0)
    weight=1.-smooth((velocity-.067)/.264)
    a[:,:,:11]+=(filtered-a[:,:,:11])*weight[:,:,None]
    a[:,:,3:7]/=np.maximum(.001,np.linalg.norm(a[:,:,3:7],axis=2))[:,:,None]
    fix=np.cbrt(np.maximum(1.e-5,(A*B-C*C)*Y))
    a[:,:,7:11]/=fix[:,:,None]
    from jacket import windows
    clocks=windows(c,m,e,a) if seed==52 else []
    color,rubbing=surface(c,m,a)
    np.savez(c.folder/'synch.npz',windows=np.array(clocks).reshape(-1,3),motion=a,colors=color)
    c.extra(slip=np.r_[0,rubbing],wax=np.maximum(0,np.gradient(np.sum(a[:,:,12],axis=1))))
    u=c.u
    dust=Grains(c,m['die'],e=.178,slide=.64,drag=.00293,roll=1324)
    cuts=np.full((n,2),c.t[-1]+1.)
    last=np.full((n,3),-.7)
    c.meta['fps']=c.fps
    broken=[]
    kinetic=np.linalg.norm(np.gradient(np.gradient(a[:,:,:3],axis=0),axis=0),axis=2)*c.fps
    for kind,t,i,j,x,y,z,E,W in e:
        i=int(i);j=int(j)
        if kind in (0,3):
            cuts[i,0]=min(t,cuts[i,0])
            if kind==0:
                cuts[i,1]=t;broken.append(t)
            gain=clamp(.188+.734*(E/76.)**.33)
            jacket=kind==0 and cuts[i,0]<t
            c.event(t,'paper' if jacket else 'split',x,z,gain,energy=E,width=W,delayed=jacket,tone=int(color[i]))
            if not jacket:
                dust.spray(t,[x,y,z],int(u(6,21)),2.23,(119.,748.),(.057,.933),color[i],y=(-.06,.496),bias=(x*.009,z*.009))
        if kind==1 and t>c.contact and c.at(t)<retired[i] and (j>=n or c.at(t)<retired[j]):
            k=c.at(t)
            mag=max(kinetic[k,i],kinetic[k,j] if j<n else 0.)
            if t-last[i,1]>.061 and mag>48. and E>79:
                c.event(t,'tap',x,z,clamp(mag/562.)**.593,part=i,target=j)
                last[i,1]=t
        if kind==2 and t-last[i,2]>.16 and W<3.1:
            last[i,2]=t
            c.event(t,'flatten',x,z,clamp((E/268)**.38),part=i,work=E,change=W)
            if u()<.191:
                dust.spray(t,[x,y,z],int(u(2,6)),2.11,(62,348),(.074,.623),color[i],bias=(x*.017,z*.017))
    for t,i,j,work,x,y,z,v in impacts:
        if v>43:c.event(t,'rim',x,z,clamp(v/604.)**.617,part=i,target=j,work=work)
    c.cue(c.contact,'笔尖接触' if m['vertical'] else '交叠接触')
    c.cue(broken[0],'蜡芯断开',.112)
    if m['vertical']:c.cue(broken[len(broken)//2],'纸套撕开',.361)
    c.cue(c.reached(.88),'蜡芯摊开')
    c.cue(c.release,'回程')
    if m['vertical'] and (c.folder/'force.dat').exists():
        from jacket_skin import chart
        chart(c,m,a,cuts)
    c.push('cuts',cuts.astype('f'))
    c.push('motion',a[:,:,:7],True,[max(.004,float(np.max(np.abs(a[:,:,k])))/32762) for k in range(3)]+[1/32766]*4)
    last=np.full(n,c.n)
    gone=a[:,:,1]<-161.
    last[gone.any(0)]=np.argmax(gone[:,gone.any(0)],axis=0)
    c.push('life',np.c_[np.zeros(n),last].astype('<u2'))
    c.push('deform',np.concatenate([a[:,:,7:11],np.minimum(a[:,:,11:12],3.)],axis=2),True,[.00011,.00011,.00011,.00011,.00011])
    stats=dict(sections=n,fractures=len(broken),t0=broken[0],last=broken[-1],maxVolumeRatioError=vol,
               dust=len(dust.packets),trailSamples=c.pack.tables['drawn']['shape'][0])
    dust.send()
    print(stats);c.finish(stats)
if __name__=='__main__':
    for token in sys.argv[1:] or ['52']:make(int(token))
