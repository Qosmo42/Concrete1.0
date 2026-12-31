"""Spatialized contact and structure sound during dense ABS deformation.

The first part of each take retains the original two-piece contact model.
During compaction the moving panel pickup is interpolated through the same
cell displacements as the image. Small edge impacts have individual clocks.
"""
from voice import *
from unpack import unpack
from scipy.spatial.transform import Rotation
from scipy.ndimage import map_coordinates
from steel_voice import arrival
from clutch_bank import nrm
from impacts import contact_time

def extend_record(c,folder,run,a,b,hits):
    from packing import extend
    meta,take=unpack(c.key)
    flow=run['packing'];k=flow['start'];count=flow['count'];fps=c.fps
    assert flow==meta['packing'] and k+count+1<len(take['clock'])
    t=k/fps
    old=b
    a=extend(a,k,count);b=extend(b,k,count)
    c.folder=folder
    c.n=len(b);c.t=np.arange(c.n)/fps
    c.gap=take['clock'][:,1].astype('d')
    c.F=take['clock'][:,2].astype('d')
    assert c.n==len(c.gap)
    a[k:,0:2]=take['clock'][k:,1:3]
    # Original plate force lives on the tool side, second channel on
    # the anvil side. These balance quasi-statically after consolidation.
    w=smooth(np.arange(c.n-k)/(.036*fps))
    a[k:,2]+=w*(c.F[k:]-a[k:,2])
    loose=[i for i,x,y in run['detached'] if x<t and y>t]
    if loose:
        b[k:len(old),loose]=old[k:,loose]
        b[len(old):,loose]=old[-1,loose]
    after=hits[:,0]>t
    following=np.isin(hits[:,2:4],loose).any(axis=1)
    hits=hits.copy()
    hits[after&~following,0]+=count/fps
    if (folder/'end-taps.npy').exists():
        for i,x,y in run['detached']:
            if i>=meta['half'] or x<t or x>t+count/fps:continue
            f=round(x*fps)
            p=take['centre'][f:,i]*.0005
            q=take['rotation'][f:,i]
            b[f:,i,:3]=p
            b[f:,i,3:7]=q
            b[f:,i,12]=take['active'][f:,i]
            b[f:-1,i,15:18]=np.diff(p,axis=0)*(fps*.001)
            R=Rotation.from_quat(q)
            b[f:-1,i,18:21]=(R[1:]*R[:-1].inv()).as_rotvec()*(fps*.001)
            hits=hits[~(np.any(hits[:,2:4]==i,axis=1)&(hits[:,0]>=x))]
        hits=np.vstack((hits,np.load(folder/'end-taps.npy')))
    # Transform all supported shell centres for directional transmission
    # and for the receiver. Velocity for contacts remains the measured one.
    ids=np.flatnonzero(take['retained'])
    p=b[k:,ids,:3]
    support=b[k:,ids,12]>.5
    base=p.copy()
    last=np.full(p.shape[1],len(p),int)
    for i,frame in flow['detach']:
        a0=np.flatnonzero(ids==i)
        if len(a0)==1:
            col=int(a0[0]);last[col]=frame-k
            base[frame-k:,col]=p[frame-k,col]
    field=take['field'].reshape(flow['steps'],*flow['nodes'],3)
    q=np.interp(-np.minimum.accumulate(c.gap[k:]),-take['headQ'],np.arange(len(field)))
    lo=np.minimum(np.floor(q).astype('i'),len(field)-2)
    u=q-lo
    grid=(base-np.array(flow['origin']))*np.array(flow['scale'])
    dist=np.zeros_like(p)
    for step in range(len(field)-1):
        idx=np.flatnonzero(lo==step)
        if not len(idx):continue
        coords=grid[idx].reshape(-1,3).T
        def read(f):
            return np.stack([map_coordinates(field[f,...,j],coords,order=1,mode='nearest') for j in range(3)],axis=1).reshape(len(idx),-1,3)
        dist[idx]=read(step)*(1.-u[idx,None,None])+read(step+1)*u[idx,None,None]
    for j,frame in enumerate(last):
        if frame==len(p):continue
        dist[frame:,j,1]*=sat(p[frame:,j,1]/max(1.,p[frame,j,1]))
    b[k:,ids,:3]=p+dist*support[...,None]
    b[k:,:,11]=np.repeat(take['peel'][k:],2,axis=1)
    return a,b,hits[np.argsort(hits[:,0],kind='stable')]


class Scales:
    """Bending modes of each torn flap. Fit span, breadth and thickness
    to its own permanently curved fracture surface, in the principal frame.
    Each landing excites the same plate with a new contact point."""
    def __init__(self,rig):
        self.r=rig
        m=rig.m
        meta,take=unpack(rig.c.key)
        self.half=meta['half']
        self.targets={}
        data=take['flaps']
        cursor=0
        for k,(_,n,start,source,duration,retired) in enumerate(meta['splits']):
            a=data[cursor:cursor+n,:3]
            cursor+=n
            _,axes=np.linalg.eigh(a.T@a)
            h,w,L=np.ptp(a@axes,axis=0)*.001
            # The geometric envelope after a fold overestimates the wall
            # thickness. Fit a thin plate spectrum in the two longer axes.
            h=np.clip(h,.00031,.00117)
            c=h*np.sqrt(2.14e9/(12.*1048.*(1.-.356**2)))
            f0=4.73**2*c/(2.*pi*L*L)
            torsion=(1.873**2*c/(2.*pi*L*w))
            f=np.array([torsion*.63,f0*.86,torsion*1.63,f0*2.42,torsion*2.37,f0*4.69])
            f=f*m.u(.916,1.042,len(f))
            f=f[(f>1150.)&(f<16990)]
            self.targets[self.half+k]=(f,source,h)
        with np.load(rig.folder/'lips.npz') as src:
            self.fractures=src['fracture']
            self.contacts=src['contacts']
    def tick(self,t,i,g,tau,x,z,loaded):
        m=self.r.m
        f,_,h=self.targets[i]
        if not len(f):return
        loss=(.061 if not loaded else .17)*(1.+.14*m.Z(len(f)))
        loss=np.clip(loss,.04,.28)
        gain=self.r.pulse.modes(tau,f)*m.Z(len(f))*np.exp(-f/12896.)
        r=times(min(.018,6./(pi*np.min(loss*f))))
        w=np.real(gain@np.exp(((2j-loss)*pi*f)[:,None]*r))*smooth(r/(tau*.537+.0000161))
        m.emit(t+.46*tau,g*nrm(w,.027),x,z,near=.99)
    def cracks(self):
        r=self.r;m=r.m;u=m.u
        for t,i,x,y,z,mass,speed,width,eps1 in self.fractures:
            i=int(i)
            p=np.array([x,y,z]);f,j,h=self.targets[i]
            m.locate(t,p,[j])
            g=(mass/.059)**.393*(speed/583.)**.477*(.73+.201*sat(width*.52)+eps1*.683)
            dur=u(.000041,.000097)
            normal=nrm(m.Z(3)*[1.,.46,1.])
            r.loaded(t,j,-1,normal,p,dur,.484*g,.62)
            k=t+arrival(p)
            # Impedance changes when the remaining ligament shears.
            # Last bending pulse radiates through the panel, followed by
            # a progressively lighter series of uncoupled lip sounds.
            self.tick(k,i,.372*g,dur,x,z,True)
            r.pulse.launch(m,k,.34*g,dur,x,z)
            lag=u(.00012,.000381)
            r.pulse.launch(m,k+lag,-.173*g,dur*.791,x,z)
            m.rasp(k+lag,.056*g,x,z,798.,12428.,u(.00074,.00214),.000083)
            for j in range(m.rng.integers(1,5)):
                lag+=u(.00013,.000941)
                self.tick(k+lag,i,g*.19*np.exp(-lag/.00124),dur*u(.56,1.077),x,z,False)
            m.rasp(k+lag*.64,.038*g,x,z,213.,2436.,u(.0017,.00438),.00031)
    def landings(self,level):
        r=self.r;m=r.m;u=m.u
        mass={int(i):q*.001 for t,i,x,y,z,q,*_ in self.fractures}
        prev={}
        for t,i,j,energy,x,y,z,speed in sorted(self.contacts,key=lambda q:q[0]):
            i,j=int(i),int(j)
            dt=t-prev.get(i,-1.)
            prev[i]=t
            g=(energy/.0000037)**.362*min(1.,.187+dt/.0095)*u(.873,1.061)
            if g<.081:continue
            hull=j in (-1,-2)
            tau=contact_time(mass[i],u(.162,.816),speed,2.31e9 if hull else 1.14e9)
            tau=np.clip(tau*u(1.0,1.742),.000033,.000141)
            p=np.array([x,y,z])
            m.flights.event(i,t,level)
            m.locate(t,p)
            k=t+arrival(p)
            self.tick(k,i,.172*g,tau,x,z,False)
            r.pulse.launch(m,k,g*.113,tau,x,z)
            if hull:
                scene=r.anvil if j==-1 else r.head
                r.pulse.plate(m,scene,k,.023*g,p,[u(-.32,.32),1.,u(-.33,.33)],tau*1.73,short=True)
            m.rasp(k+.61*tau,g*.017,x,z,1964.,13584.,u(.00045,.00139),.000082)
            if dt>.005 and speed>309.:
                friction(m,k+tau,g*.017,x,z,u(512.,2467.),u(.0028,.0091),1381.,9271.,.418,.61)
        m.flights.end()

def contact_path(rig):
    # Activation energy and motion from the hexahedral work integration.
    # Select the dissipation centres of irregular shear fronts, distributed
    # in time by the displacement clock. A batch at the exact coarse step
    # time would create a spurious note at the integration frequency.
    with np.load(rig.folder/'sliding.npz') as src:
        p=src['p'];loss=src['weights'];mask=src['active'];gap=src['gap'];steps=src['steps']
    m=rig.m;u=m.u
    support=np.clip(mask,0.,1.)
    bulk=loss[1:]*(.17+.83*support[None])
    work=bulk.sum(axis=1)
    thresholds=np.cumsum(work)
    active=np.arange(steps[0],steps[-1]+1)
    target=0.
    while True:
        target+=np.clip(m.rng.lognormal(np.log(31930. if rig.c.tower else 34741.),.85),4305.,114806.)
        if target>=thresholds[-1]:break
        i=np.searchsorted(thresholds,target)
        fraction=1.-(thresholds[i]-target)/work[i]
        loc=np.searchsorted(np.cumsum(bulk[i]),u(0.,work[i]))
        at=gap[i]+(gap[i+1]-gap[i])*fraction
        t=np.interp(-at,-m.gap[active],m.x[active])
        point=p[i,loc]+(p[i+1,loc]-p[i,loc])*fraction
        strain=bulk[i,loc]/np.mean(bulk[i])
        speed=abs(m.v[round(t*m.fps)])
        yield t,point,strain,sat(speed/48.),(gap[0]-at)/(gap[0]-gap[-1])

def shearing(r):
    m=r.m;u=m.u
    last=-1
    for t,p,energy,speed,closure in contact_path(r):
        x,y,z=p
        k=np.clip(round(t*m.fps),0,len(m.x)-1)
        t0=t+arrival(p)
        distance=np.linalg.norm(r.b[k,:,:3]-p,axis=1)
        i=int(np.argmin(distance))
        m.locate(t,p,[i])
        g=np.clip(m.rng.lognormal(-.028,.581),.23,2.19)
        g*=np.sqrt(.355+.31*speed+.21*energy)*(.38+.62*min(1.,(t-last)/.0094))
        g*=1.-.524*smooth((closure-.74)/.26)
        last=t
        duration=u(.000092,.000316)*(.881+.49*closure)
        direction=nrm(m.Z(3)*[1.,.58,1.])
        r.loaded(t,i,-1,direction,p,duration,.436*g,.516)
        dt=0.
        for j in range(m.rng.integers(2,8)):
            tau=u(.000052,.000161)*(.771+.35*closure)
            rake=u(.162,.631)
            dt+=u(.000073,.000918)
            level=(1.-.81*sat(dt/.00436))*g
            r.pulse.launch(m,t0+dt,level*.314*rake*(-1)**j,tau,x,z)
            if j==0:
                m.rasp(t0+dt,.0181*level,x,z,471.,6107.,u(.0018,.00441),.00023)
            elif j==2:
                m.rasp(t0+dt,.029*level,x,z,1404.,13233.,u(.00053,.00131),.000083)
        # Rasping behaviour on a tapering contact patch. The velocity and
        # available free wall length fall at different rates during closure.
        if g>.614 and u()<.308:
            dur=u(.0043,.016)
            friction(m,t0-.21*dur,.0194*g,x,z,u(349.,1148.)*(.42+.83*speed),dur,213.,5101.,.375,.648)
        if g>1.024:
            r.pulse.plate(m,r.deck,t0+.000281,-.018*g,p,direction,duration*1.68,short=True)
            m.rasp(t0+.00037,.014*g,x,z,144.,1104.,.00381,.00059)
    # Compressed plastic in contact with the tool has its own small
    # force-borne granular component. It follows positive work rate.
    k=r.run['packing']['start']
    end=k+r.run['packing']['count']
    motion=-np.gradient(m.gap)*m.fps
    power=m.force*np.maximum(0.,motion)
    power[:k]=power[end:]=0.
    e=m.trace(sat(power/max(power.max(),1.)),.083)
    s=m.noise(104.,471.)+.863*m.noise(389.,1786.)+.317*m.noise(1707.,4379.)
    tic=.716+.33*m.noise(27.,103.)+.23*m.noise(8.,31.)
    m.emit(0,e**.723*tic*s*.00261,0.,0.)


def vents(r):
    """Little cavity transients as loaded webs open. Vary the port area,
    remaining air volume and flow duration at each contact, coalescing
    openings of the same brick. The neck and leakage are estimated."""
    m=r.m;u=m.u
    last={}
    rows=r.hits[r.hits[:,1]>=4]
    for q in rows:
        t,kind,ix,j=q[:4];p=q[4:7]
        i=int(ix);x,y,z=p
        if t-last.get(i//2,-1.)<.026:continue
        last[i//2]=t
        k=max(0,min(len(m.x)-1,round(t*m.fps)))
        g=sat(np.sqrt(q[11]/(59. if kind==5 else 28.)))
        level=sat(m.force[k]/9742.)**.42
        g*=u(.52,1.18)*level
        if g<.174:continue
        wear=sat((r.b[k,i,7]+.17*r.b[k,i,8])/5.51)
        V=u(1289.,2097.)*(1.-.74*wear)
        A=(u(1.27,6.41) if kind==5 else u(.84,3.45))*(.81+.46*wear)
        neck=1.27+1.421*np.sqrt(A/pi)
        f=343000./(2*pi)*np.sqrt(A/(neck*V))
        tau=u(.0068,.0169)*(1.-wear*.47)
        life=times(tau*4.26)
        vent=u(.171,.65)
        rate=f*np.sqrt(1.+vent*(1.-np.exp(-life/(.641*tau))))
        pitch=phase(rate)
        env=np.exp(-life/tau)*smooth(life/(tau*.077))
        drive=m.noise(263.,min(14147.,f*3.47),len(life))
        jitter=m.noise(55.,211.,len(life))
        tone=np.cos(pitch+u(-.71,1.36))*np.exp(-life*(.00061*f+1.18)/tau)
        mouth=unit(res(drive,f,u(2.13,4.98)))
        turbulent=unit(bp(drive,173.,f*1.712))
        w=(.391*mouth+.353*turbulent+.719*tone+.242*m.noise(116.,831.,len(life)))*env
        w*=.96+.337*jitter
        m.locate(t,p,[i,int(j)])
        m.emit(t+arrival(p)-tau*.113,.0413*g*w,x,z,near=.816)
