"""Continuation after a stop. Return strokes use the same internal stresses,
without backing out the twist or undoing the plastic strain."""
import numpy as np
def pack(c,d):
    if not (c.folder/'return.dat').exists():return
    r=np.loadtxt(c.folder/'return.dat').reshape(-1,10,5)
    n=len(r);size=8
    frame=d['begin']+r[:,0,0].astype(int)
    paths=np.memmap(c.folder/'return.bin','f',mode='r',shape=(n,10,d['count']*d['each'],3))
    off=np.zeros((n,size,*paths.shape[2:]),'f')
    pulse=np.zeros((n,size,2),'f')
    give=np.zeros((n,2),'f')
    h=np.linspace(0.,1.,size)
    for j,line in enumerate(r):
        F=c.F[frame[j]]
        dist=line[:,2]
        normal=np.minimum.accumulate(np.maximum(0.,np.r_[F,line[1:,3]]))
        end=np.nonzero(normal[1:]<=max(.016,.0025*F))[0][0]+1
        limit=dist[end]
        normal[end:]=0
        pressure=np.interp(h*limit,dist,normal/max(.0001,F))
        pressure[0]=1.
        give[j]=[limit,F]
        pulse[j,:,0]=pressure
        pulse[j,1:,1]=np.cumsum((pressure[1:]+pressure[:-1])*.5*np.diff(h))
        for k,x in enumerate(h*limit):
            i=min(end-1,max(0,np.searchsorted(dist,x)-1))
            f=(x-dist[i])/(dist[i+1]-dist[i])
            off[j,k]=(1.-f)*paths[j,i]+f*paths[j,i+1]
    c.push('absFrame',frame.astype('f'))
    c.push('absGive',give)
    c.push('absRatio',pulse)
    c.push('waxLift',off.reshape(n*size,*paths.shape[2:]),True,[.0034])
    print('stop tests',n,'lift',give[:,0].min(),give[:,0].max(),'mm','extremes',off.min(),off.max())

def flake(c,d,a,times):
    from grains import Grains
    dust=Grains(c,d['rad'],e=.214,drag=.00337,slide=.592,roll=1614.)
    u=c.u
    # Only exposed wax near the steel edge sheds. Search each azimuthal
    # sector for the leading surface, then estimate material shear there.
    candidates=[]
    for k in range(2,len(a)):
        if times[k]>c.release+.014:break
        verts=a[k].reshape(-1,4)
        x,y,z,g=verts.T
        sectors=128
        r=np.hypot(x,z)
        ix=np.floor((.5+np.arctan2(z,x)/(2*np.pi))*sectors).astype(int)%sectors
        outer=np.zeros(sectors)
        np.maximum.at(outer,ix,np.where(y<5.,r,0.))
        edge=(r>outer[ix]-.993)&(y<3.35)&(g>.027)
        ids=np.flatnonzero(edge)
        step=verts[ids]-a[k-1].reshape(-1,4)[ids]
        for j,id in enumerate(ids):
            slide=np.hypot(step[j,0],step[j,2])
            if slide<.17:continue
            work=max(.002,step[j,3])**.389*slide**.747
            if work<.018:continue
            candidates.append((k,id,work,ix[id]))
    if not candidates:return
    rank=[(w*u()**3.72,i,j,h)for i,j,w,h in candidates]
    used=[]
    for strength,k,id,h in sorted(rank,reverse=True):
        if any(min(abs(h-q),sectors-abs(h-q))<7 and abs(k-l)<12 for l,q in used):continue
        used.append((k,h))
        xyz=a[k].reshape(-1,4)[id,:3]
        x,y,z=xyz
        r=np.hypot(x,z)
        if r<37.:continue
        j=id//d['each'];t=times[k]
        phi=np.arctan2(z,x)-u(-.488,.663)
        impulse=u(83.,391.)
        for _ in range(c.rng.integers(2,10)):
            rad=.057+.396*u()**2.433
            vel=impulse*(.171/rad)**.319*u(.41,1.28)
            th=phi+u(-.723,.723)
            v=np.array([np.cos(th),u(.004,.389),np.sin(th)])*vel
            p=xyz+np.array([x/r,.19,z/r])*(rad+u(.0,.29))
            dust.add(t+u(0.,.0087),p,v,rad,d['colors'][j],u(.311,.831))
        if len(used)>=66:break
    dust.send()
    c.meta.update(half=1,detached=[])
