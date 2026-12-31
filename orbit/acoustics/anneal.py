"""Transfer from plastic work and inner wall contact to sound. Open-ended
copper is strongly resonant at first. Its response is increasingly short
and asymmetric when the two lips are pinched together. A continuous
travelling source represents displacement of the two guide bearings.
"""
from voice import *

def pcm(m,t,factor,f,life,rate):
    k=times(min(.311,6.17*life))
    jitter=m.noise(16.1,73,len(k))
    start=f*(1.+factor*np.exp(-k/.0037))
    theta=phase(start*(1.+.0041*jitter))
    env=smooth(k/.00016)*np.exp(-k/(life*rate))
    return env*(np.sin(theta)+.299*np.sin(2.071*theta)*np.exp(-k/.008))

def geometry(m,f,phase0,gate):
    """Friction provokes brief coherent flange tones. Static phases
    never emit, and local speed determines temporal roughness."""
    t=m.t
    rough=m.noise(34,296)
    jitter=m.noise(11,37)
    onset=phase(f*(1.+.023*rough+.031*jitter)) + phase0
    nearside=m.noise(6,27)*.21+.844
    stick=np.maximum(0.,m.noise(3.2,9.4)+.27)**1.18
    a=np.sin(onset)*.544+.183*np.sin(onset*1.932+.43*jitter)+.096*np.sin(onset*3.08)
    return a*nearside*stick*gate

def wallSlip(m,tube):
    t=tube.time;q=tube.q;u=m.u
    d=np.maximum(.0001,np.gradient(t))
    load=sat(q[:,1]/np.max(q[:,1]))**.37
    speed=np.abs(np.gradient(tube.g,t))
    def level(x,p=.94):
        v=gaussian_filter1d(np.maximum(x,0.),2.1)
        return sat(v/max(.0001,np.quantile(v,p)))**.56
    def trace(x):
        return np.interp(m.t,t,x,left=0.,right=0.)
    travel=sat(speed/12.)
    area=level(q[:,39]/d)
    scuff=level((q[:,4]+q[:,5])/d)
    # Ring diameter, span of the opening and normal velocity set
    # the driven range. A final hard pinch interrupts the open resonance.
    lip=np.maximum(.01,q[:,35]-q[:,34]-2*tube.wall_thickness)
    closed=1.-smooth((lip-1.4)/14.3)
    rate=trace(travel*(.42*area+.58*scuff)*(.25+.75*load))
    pinch=trace(closed)
    seam=trace(smooth((q[:,1]-7671.)/27811.)*travel)
    s0=trace(65/np.maximum(9.,lip))**.411
    # Localized bending emits two groups on the front and back. Each
    # rises with slip, but neither resolves as an isolated musical note.
    for sign in [-1,1]:
        low=m.noise(72,469)
        high=m.noise(981,4127)
        carrier=m.noise(96,2161)
        pulse=np.maximum(.1,.91+.31*m.noise(2.6,19)+.106*m.noise(21,196))
        cant=geometry(m,u(177,277)*(.667+.46*s0),u(-pi,pi),rate)
        gritty=.36*unit(res(carrier,u(555,893),3.1))+.31*carrier+.13*high
        brush=(.021*low+.03*gritty)*rate*pulse
        brush+=.0287*cant*(1.-.77*pinch)
        brush+=.0084*seam*unit(res(low,337,3.81))
        m.emit(0,brush,sign*28.,sign*56.)
    # Resolve actual contact group changes. Reject sub-frame solver
    # chatter and events with negligible change of active contact.
    weight=np.maximum(0.,np.abs(np.gradient(gaussian_filter1d(q[:,1],.81))))
    impulse=level(weight)*(.66*scuff+.34*area)*travel
    peaks=signal.find_peaks(impulse,distance=14,prominence=.043)[0]
    # Grazing contact picks up surface striations that unload in small
    # groups. Separate each front from the slower-moving flange rumble.
    for j in range(2,len(t),7):
        if t[j]<m.contact+.117 or t[j]>m.release:continue
        g=(.19+.41*area[j]+.49*scuff[j])*(.52+.89*load[j])*travel[j]
        if g<.08 or u()>.31*g:continue
        t0=t[j]+u(-.002,.0031)
        side=1. if u()>.517 else -1.
        x=side*q[j,36]*.42
        z=side*u(-41,65)
        # The steel bed carries these faint scrapes after the bore mode
        # has been clamped. No independent fracture of the annealed stock.
        friction(m,t0,.017*g,x,z,u(97,413),u(.012,.053),249,3614,.34,.37)
        if u()<.57:
            modes(m,t0,.046*g,x,z,[(443,.38,.017),(1188,.43,.0078),(2066,.31,.0049)],
                  rate=u(.83,1.23),loss=.96-.34*closed[j],glide=-.081)
    for j in peaks:
        if t[j]<m.contact+.044 or t[j]>m.release:continue
        g=u(.033,.119)*impulse[j]**.74
        pan=u(-.34,.34)
        x,z=116*pan,u(-53,53)
        onset=t[j]
        h=tube.wall(onset,.31+.5*(1.-closed[j]))
        m.emit(onset,g*h,x,z)
        m.rasp(onset,.39*g,x,z,241,1735,.00381)
        m.rasp(onset+.0002,.247*g,x,z,1451,7714,.00133)
    print('active wall groups',len(peaks))
    # Upper and lower walls meet. After the elastic springback, the
    # free tube strikes the bed. The free response can now live longer.
    for e in m.events:
        when=e['t']
        if e['kind']=='pinch':
            for side in [-1,1]:
                t0=when+u(.002,.011)
                friction(m,t0,.031,32*side,22*side,311,u(.057,.091),157,3629,.36,.26)
                modes(m,t0+.033,.113,38*side,18*side,[(327,.43,.011),(741,.448,.015),(1771,.269,.0091)],glide=-.17)
        if e['kind']=='springback':
            for k,t0 in enumerate([when+.0127,when+.0296,when+.0681]):
                gain=.128*(.466**k)
                m.emit(t0,gain*tube.wall(t0,.96),37.-61*k,-19+17*k)
                m.rasp(t0,.529*gain,35.,-5.,667,7921,.00166)
            m.emit(when+.001,.041*pcm(m,when,.035,947,.041,.946),-19.,24.)

def guide(m,q,loc):
    """Rolled variant only. Separate rolling roughness, lead screw ripple
    and nip squeal. Displacements are those of the measured roller."""
    u=m.u
    def tr(a):
        return np.interp(m.t,q[:,0],a,left=0.,right=0.)
    spin=tr(q[:,29]);travel=tr(q[:,31])
    load=sat(tr(q[:,1])/6017.)**.52
    v=tr(q[:,32])
    speed=sat(abs(v)/211.)**.52
    spinV=tr(q[:,30])
    creep=abs(v+spinV)
    sign=np.tanh(v/63.)
    gain=speed*(.33+.67*load)
    slip=tr(q[:,4]+q[:,5])
    slip=sat(slip/(np.quantile(slip,.94)+.0001))**.46
    skew=gaussian_filter1d(slip,fs*.00227)
    parts=1.+.19*np.sin(2.*spin)+.136*np.cos(4.11*spin)
    def follow(y):
        # Project a continuously moving source without cutting it into
        # unrelated noise grains in slow versions.
        side=m.noise(4,22)*3.3
        x,z=loc(travel,side)
        for w,px in [(x,0),(z,1)]:
            far=72.
            a=sat(.5+.5*w/far)
            for k in [-1,1]:
                m.emit(0,(a if k==1 else 1.-a)*y*.5,far*k if not px else 0.,far*k if px else 0.)
    # The tool is driven, rather than the loud broadband scrape of a skid.
    theta=phase(abs(v)/6.1)
    nut=.4*np.sin(theta*6)+.17*np.cos(theta*15)+.081*np.sin(theta*21+.4*sign)
    nut*=.83+.138*m.noise(3.1,49.)
    dry=m.noise(434,1629)
    brass=unit(res(dry,681,5.63))*.487+.376*dry
    grit=.117*m.noise(1231,4763)+.101*m.noise(3111,8211)
    roll=parts*gain*(.042*nut+(.024*brass+.034*grit)*(.62+.46*skew))
    rate=271+140*speed+194*load+81*sign
    whine=geometry(m,rate,1.41,gain*(.37+.43*skew+.19*sat(creep/116.)))
    follow(roll+.016*whine)
    # Listen at the inner stop and opposite side guide. A small handoff
    # precedes the change of rolling direction. Decay depends on the pass.
    for i,e in enumerate(k for k in m.events if k['kind']=='reverse'):
        t=e['t'];x,z=loc(e['x'],u(-42,42))
        amp=(.136+.011*i)*u(.683,1.116)
        for lag,f,level in [(-.014,632,.46),(.003,529,.84),(.0168,1332,.57)]:
            tone=pcm(m,t,-.061,f*(1.+.116*(-1)**i),.0124,1.28)
            m.emit(t+lag,amp*level*tone,x,z)
        friction(m,t+.02,.026,x,z,u(182,266),.052,271,4521,.38,.32)

def absorb(w,t,contact):
    f,time,s=signal.stft(w,fs,nperseg=1536,noverlap=1152)
    y=abs(s)**2
    weight=gaussian_filter1d(y,.98,axis=0)
    base=gaussian_filter1d(y,17.3,axis=0)
    lock=smooth((weight/(base+1.e-18)-2.84)/7.14)
    a=smooth((f-499.)/623.)[:,None]*smooth((time-contact-.051)/.1)[None,:]
    gain=1.-.74*a*gaussian_filter1d(lock,.614,axis=1)
    _,out=signal.istft(s*gain,fs,nperseg=1536,noverlap=1152)
    return out[:len(t)]
