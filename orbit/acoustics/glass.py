"""Brittle contact acoustics. The radiators are loaded glass, two steel
mounts and the airborne collision pulses. Dry micro-impacts have distinct
arrival times, travel directions, strengths and physical contact durations.
No video or microphone samples are used."""
from voice import *
from glint import split,spill
from anvil import Radiator
from glass_modes import shards
from unpack import unpack

class Pulses:
    """Smooth Hertz contact and fast acoustic dipole impulses. Construct
    from the force history at 16x audio rate before bandlimiting."""
    def __init__(self):
        self.duration=np.geomspace(2.e-6,.00058,93)
        t=np.arange(-24,155,1./16)/fs
        u=sat(t[None,:]/self.duration[:,None])
        force=np.maximum(0.,np.sin(pi*u))**1.5
        differentiated=np.gradient(force,axis=1)
        y=signal.resample_poly(differentiated,1,16,axis=1,window=('kaiser',8.5))
        y=bp(y.T,469,16950).T
        self.output=y/np.maximum(.000001,np.linalg.norm(y,axis=1)[:,None])
    def make(self,tau):
        k=min(np.searchsorted(self.duration,tau),len(self.duration)-1)
        return self.output[k]

def contact_time(mass,radius,speed,modulus=55.e9):
    # R in mm, m in kg, speed in mm/s.
    return 2.94*(mass**2/(modulus**2*np.maximum(.0000001,radius*.001)*np.maximum(speed*.001,.003)))**.2

def damped(x,limit):
    return x/(1.+(x/limit)**2)**.5

def shot(m,r,t,a,x,z,pressed=True,step=False):
    u=m.u
    raw=r.render(x,z,[u(-.136,.137),r.sign,u(-.137,.136)],pressed=pressed,step=step)
    m.emit(t,a*raw,x,z,near=.62)

def crunch(m,anvil,pulses,t,x,z,g,vol):
    u=m.u
    # Arrival from the actual overstress substep, with travel to the two
    # structures and the microphone. Avoid synchronous attacks at 240 Hz.
    t+=u(-.00024,.00039)-z/343000.
    g*=np.clip((vol/112.)**.394,.17,1.74)*u(.507,.995)
    polarity=1 if u()<.5 else -1
    if vol>146 and g>.248:m.rumble(t,polarity*.209*g,x,z,.741)
    m.rasp(t,g*.293,x,z,u(377,1486),u(4362,9184),u(.00162,.0043),.000043)
    m.emit(t-.00045,pulses.make(u(.000027,.0001))*g*polarity*.766,x,z)
    if u()<.245:shot(m,anvil,t,g*.031*polarity,x,z,True,True)
    for j in range(m.rng.integers(1,6)):
        f=t+m.rng.exponential(.0038)
        m.rasp(f,g*u(.076,.226),x,z,u(691,3012),u(7111,14772),u(.00044,.0031),.000071)

def impacts(m,anvil,head,pulses,folder,model,contacts):
    # Use the same chip identification on repeat impacts. The direct
    # sound carries a broad contact pulse. Steel receives a spatially
    # weighted modal load at the actual event address.
    u=m.u;R=m.rng
    count=0
    for grains in (False,True):
        if grains:
            events=np.load(folder/'small-impacts.npy')
            t,x,y,z,speed,radius,ids,target,E=events.T
            mass=2.*E/np.maximum(.1,speed*.001)**2
            sel=np.flatnonzero((E>2.e-9)&(np.hypot(x,z)<193.))
        else:
            events=np.array([[e[k] for k in ('t','x','z','speed','source','target','energy')] for e in contacts])
            t,x,z,speed,ids,target,E=events.T
            mass=2.*E/(speed*.001)**2
            radius=np.cbrt(mass*1.e9*3./(4*pi*2512.))
            sel=np.arange(len(t))
        count+=len(sel)
        actual=np.maximum(1.e-8,np.minimum(4.5e-3,E))
        strength=(actual/.0001)**.446
        strength=damped(strength,2.83)
        steel=target<0
        k=np.asarray(ids,dtype=int)
        tau=contact_time(mass,np.maximum(.064,radius*u(.067,.381,len(t))),speed,np.where(steel,54.e9,37.e9))
        delay=-(z/343000.)*.69+u(-.00027,.00041,len(t))
        when=t+delay
        spill(m,when,x,z,target,E,ids,grains)
        breakpoints=np.array([e['t'] for e in m.events if e['kind']=='shatter'])
        num=np.maximum(0,np.searchsorted(breakpoints,t)-1)
        lapse=t-breakpoints[num]
        coupling=.172+.795*smooth((lapse-.001)/.068)
        # Attenuation of the pressure wave by the unbroken neighbours.
        coupling*=np.clip(.748+.265*np.sin(num*2.144+1.64)+.18*z/41.,.311,1.32)
        amp=coupling*.673*strength*u(.71,1.241,len(t))*(.125 if grains else .077)
        amp*=np.clip((speed/581.)**.24,.42,1.59)
        amp*=np.clip(347./(371.-z),.58,1.64)
        # A small collision with a narrow edge radiates in either
        # polarity depending on the two opposite accelerations.
        for i in sel:
            g=amp[i]
            contact=pulses.make(tau[i])
            a=g*(1.28 if grains else 1.77)*(1 if u()<.56 else -1)
            m.emit(when[i]-.0005,a*contact,x[i],z[i])
            if not grains:
                # A partial above Nyquist is simply omitted. A subaudible
                # projection is never replaced with an invented pitch.
                for b in [k[i],int(target[i])]:
                    if b<0 or b>=len(model):continue
                    partials=model[b,4:]
                    f=partials[(partials>20)&(partials<19100)]
                    if len(f):
                        modes(m,when[i],g*1.14,x[i],z[i],[(h,.68/(v+1),u(.0021,.0084)) for v,h in enumerate(f)],
                              attack=.000041,scatter=.0003)
            if g>.047 or not grains and u()<.16:
                m.rasp(when[i],g*.45,x[i],z[i],1418,16211,u(.00053,.00216),.000048)
        for instrument,mask in ((anvil,steel&(target!=-2)),(head,target==-2)):
            which=sel[mask[sel]]
            for i in range(0,len(which),288):
                choose=which[i:i+288]
                projected=instrument.project(x[choose],z[choose])
                j=u(-.22,.22,(len(choose),3))
                j[:,1]=instrument.sign
                a=np.einsum('mic,mi->mc',projected,j)
                # Estimate the low-pass coupling of each area of contact.
                a*=np.exp(-1.5*(tau[choose,None]*instrument.f)**2)
                wave=a@instrument.bank(pressed=False,short=True)
                for b,w in zip(choose,wave):
                    g=amp[b]*(.273 if grains else .371)
                    m.emit(when[b],damped(g,.32)*w,x[b],z[b],near=.811)
        # The tip of an airborne fragment can strike the unladen part
        # of the table. It has a much longer free response than a chip
        # rubbing in the pile. Preserve the most exposed local attacks.
        if not grains:
            start=np.array([e['t'] for e in m.events if e['kind']=='shatter'])
            last=t-np.maximum(0,start[np.maximum(0,np.searchsorted(start,t)-1)])
            exposed=smooth((np.hypot(x,z)-39)/52.)
            priority=(.083+exposed*.895)*strength*smooth((last-.004)/.055)
            winners={}
            for i in np.flatnonzero((target==-1)&(priority>.028)):
                bucket=int(t[i]*53.)
                if bucket not in winners or priority[i]>priority[winners[bucket]]:winners[bucket]=i
            for i in winners.values():
                scale=priority[i]**.653*coupling[i]
                sound=anvil.render(x[i],z[i],(u(-.51,.51),-1.,u(-.53,.53)),pressed=False)
                norm=1./max(.7,np.linalg.norm(sound)**.71*.291)
                m.emit(when[i],.025*scale*norm*sound,x[i],z[i],near=.89)
                m.rasp(when[i],.104*scale,x[i],z[i],1730,13905,u(.0017,.0039),.00004)
            print('Free contacts',len(winners))
    print(count,'tracked arrivals')

def rubbing(m,data,model,start):
    # Integrate slip of the actual sharp edges. The time derivative is
    # evaluated only within the lifespan of a chip.
    v=data['motion'];N=len(v);birth,end=data['life'].T
    p=v[:,:,:3];q=v[:,:,3:]
    a=np.arange(N-1)[:,None];live=(a>=birth)&(a+1<end)
    area=model[:,0]**(2/3.)
    broad=np.maximum(.051,np.sqrt(area))
    move=np.linalg.norm(np.diff(p,axis=0),axis=2)
    spin=np.linalg.norm(np.diff(q,axis=0),axis=2)*2
    speed=(move+.333*spin*broad)*m.fps
    rough=speed*np.exp(-speed/316.)
    contact=np.maximum(np.exp(-np.maximum(.0,p[:-1,:,1]-broad*.41)/1.51),
                    np.exp(-np.maximum(.0,m.gap[:-1,None]-p[:-1,:,1]-broad*.42)/1.75))
    energy=live*contact*(.27+area**.336)*rough
    energy*=np.clip((m.x[:-1,None]-start+.032)*9.,0.,1.)
    sums=energy.sum(1)
    scale=np.quantile(sums,.876)+.001
    activity=(sums/scale)**.623
    activity*=smooth((m.x[:-1]-start)/.216)
    for direction in (-1,1):
        groups=np.where(p[:-1,:,0]*direction>0,energy,0.)
        total=groups.sum(1)
        shape=activity*(total/(sums+.001))**.6
        n=len(m.t);z=direction*m.u(-41,39)
        y1=m.noise(514,4670,n)
        y2=m.noise(2311,14446,n)
        detail=gaussian_filter1d(m.Z(n),4.1)
        envelope=np.interp(m.t,m.x[:-1],gaussian_filter1d(shape,1.11))
        shade=np.clip(envelope,.0,.895)*(.83+detail*.79)
        texture=shade*(.728*y1+.494*y2)
        m.emit(0,.0103*texture,direction*35,z)
        for j,a in enumerate(shape):
            if a<.008 or m.u()>.17*min(1.3,a**.62):continue
            i=min(len(area)-1,np.searchsorted(np.cumsum(groups[j]),m.u()*total[j]))
            X,Y,Z=p[j,i]
            time=m.x[j]+m.u()*.003
            level=min(1.2,a**.67)*m.u(.009,.046)
            friction(m,time,level,X,Z,m.u(328,981),m.u(.0063,.039),
                 low=m.u(610,1520),high=m.u(4712,12551),rough=.45,sharp=.65)

def bake(seed):
    m=recording('marbles',seed)
    folder=BAKE/'marbles'/str(seed)
    key='marbles-'+str(seed)
    path=folder/'eigen.npy'
    if not path.exists() or path.stat().st_mtime<(folder/'cuts.json').stat().st_mtime:shards(key,6)
    model=np.load(path)
    meta,data=unpack(key)
    assert len(model)==len(data['life'])
    anvil=Radiator();head=Radiator(meta['die']*2);pulses=Pulses()
    contacts=[];starts=[]
    direct=np.zeros_like(m.direct)
    def component(key):
        if os.getenv('MIX_STEMS'):
            print(key,round(power(m.direct[:,0]),2))
            np.save(folder/('render-'+key+'.npy'),m.direct)
        direct[:]+=m.direct
        m.direct[:]=0
    for e in m.events:
        k=e['kind'];t=e['t'];g=e['gain'];x=e['x'];z=e['z']
        if k=='tink':contacts.append(e)
        if k=='tap':
            shot(m,anvil,t,.051*g,x,z,False)
            shot(m,head,t,.104*g,x,z,False)
            m.rasp(t,g*.068,x,z,1432,8821,.00143)
            m.rumble(t,.366*g,x,z,.77)
        if k=='shatter':
            starts.append(t)
            split(m,anvil,head,pulses,t,x,z,g,e['radius'],m.force[min(len(m.force)-1,round(t*m.fps))])
    component('snap')
    for e in m.events:
        if e['kind']=='secondary':crunch(m,anvil,pulses,e['t'],e['x'],e['z'],e['gain']*.711,model[e['parent'],0])
    component('crush')
    impacts(m,anvil,head,pulses,folder,model,contacts)
    component('impacts')
    rubbing(m,data,model,starts[-1])
    component('rub')
    # The microphone is behind the polycarbonate screen. Gentle diffuse
    # HF loss, while retaining the very short tips of individual impulses.
    lo=signal.sosfiltfilt(signal.butter(2,6940,fs=fs,output='sos'),direct,axis=0)
    body=signal.sosfiltfilt(signal.butter(2,[371.,2100.],btype='bandpass',fs=fs,output='sos'),direct,axis=0)
    m.direct[:]=.596*direct+.404*lo+.213*body
    m.finish(.978,-18.29)
if __name__=='__main__':
    for seed in sys.argv[1:] or [52,87]:bake(int(seed))
