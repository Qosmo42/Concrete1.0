"""Near-field glass. Short, curved contact followed by a spray of
irregular edge and bench interactions. The effective coupled mass of
the shoe is a listening approximation. Individual broken chips retain
their high elastic modes, never pitch-shifted to make them audible."""
from voice import *

def split(m,anvil,head,pulses,t,x,z,g,r,load):
    u=m.u; q=m.rng
    # The three-point eccentricity affects excitation, not ball colour.
    d=np.hypot(x,z)
    wave=(max(.3,load/7200.)**.68)*(r/12.4)**.61
    tilt=.63+.891*d/49.
    strike=g*wave*u(.59,1.077)
    exposure=np.clip(.68+.47*z/36+.14*np.cos(.14*x),.42,1.23)
    energy=np.clip(.71+.671*(load-4872)/3920,.533,1.528)
    strike*=exposure**.392
    # A receding contact crack has a ragged broadband edge. The captured
    # load and the shielding by adjacent pearls differ for each event.
    breadth=np.clip(1.44-.84*exposure+.15*x/37,.378,1.38)
    # Compressing a small sphere between two much larger bodies.
    # The softer effective contact compliance changes as the drill fills.
    penetration=(.75*load/(53.e9*np.sqrt(r*.001)))**(2/3.)
    tangent=1.5*load/max(.000001,penetration)
    effective=.179+.482*(1.-min(.9,d/53))**1.42
    f=np.sqrt(tangent/effective)*.5/pi
    f*=u(.733,1.103)
    m.rumble(t+.00042,.531*strike,x,z,.52)
    for body,level,dx in [(anvil,-.034,.00021),(head,-.045,.00012)]:
        response=body.render(x,z,[u(-.21,.19),body.sign,u(-.22,.176)],pressed=True,step=True)
        m.emit(t+dx,level*strike*response,x,z,near=.644)
    # Rubbing of the polar cone just before the first contact crack.
    # No large energy until the sampled critical load.
    warning=u(.009,.067)*tilt
    for i in range(q.integers(3,12)):
        at=t-warning*(u(.1,1.)**1.57)
        a=strike*u(.011,.068)
        modes(m,at,a,x,z,[(f,.43,.0034),(1.49*f,.21,.0036),(2.211*f,.121,.0028)],
              rate=u(1.1,1.257),glide=.068,scatter=.027)
        m.emit(at,a*pulses.make(u(.000012,.000056)),x,z)
    bright=u(.639,1.56)
    level=strike**.981*energy**.33
    m.emit(t-.00044,level*.906*pulses.make(u(.000014,.000068)),x,z)
    m.rasp(t-.00017,.227*level,x,z,u(916,2800),u(7150,9192),u(.00101,.00252),.000037)
    m.rasp(t+.00121,.123*level,x,z,371,2501,u(.0048,.0086),.00024)
    m.rasp(t+.00042,.107*level,x,z,3355,16221,u(.0073,.0127),.000059)
    modes(m,t-.00004,level*.299,x,z,[(f*.43,.392,.0217),(f*.733,.374,.0133),
        (f,.483,.0129),(f*1.37,.281,.0093),(f*1.941,.198,.0084),(f*2.47,.29,.0097),
        (f*3.61,.176,.0061)],rate=u(.718,1.218),scatter=.014,loss=u(.681,1.443),glide=-.051)
    for h in range(q.integers(7,16)):
        tw=q.exponential(.0091)*breadth
        g0=level*u(.137,.334)
        a=u(0,2*pi)
        X=x+np.cos(a)*r
        Z=z+np.sin(a)*r
        lo=1563.+2081.*u()
        hi=min(16311,lo*u(2.6,5.8))
        m.rasp(t+tw,g0*u(.63,.91),X,Z,lo,hi,u(.00183,.00442),.000073)
        if h%3==0:
            friction(m,t+tw,g0*.399,X,Z,u(1459,4301),u(.012,.042),low=1197.,high=15600.,rough=.7,sharp=.56)
    # Energy that has passed into the fragmented bed returns as a
    # diffuse, increasingly granular tail. Longer oblique slides retain
    # their own modulation instead of mirroring the opening impulse.
    band=np.clip(1.+z*.041,.7,1.67)
    for j in range(3):
        x2=x+u(-24,24);z2=z+u(-22,23)
        amount=.098*level*u(.49,1.23)*np.clip(1.4-tilt*.63,.47,1.07)
        time0=t+.0016+j*u(.002,.019)
        m.rasp(time0,amount,x2,z2,u(943.,2017.),u(4871.,7810.),u(.017,.038)*band,.00096)
        friction(m,time0,amount*.69,x2,z2,u(2500.,5333.),u(.048,.116)*band,low=u(1360,3117),high=16443,rough=.834,sharp=.28)
    # Rim chips tear away in several groups as the compressed tips peel.
    for cluster in range(q.integers(3,8)):
        delay=0. if not cluster else u(.00096,.029)*tilt
        d=u(0,2*pi);depth=u(.47,.87)*r
        amount=u(.203,.381)*level*bright
        for i in range(q.integers(3,10)):
            b=t+delay+q.exponential(.0042)
            d+=q.normal(0,.34)
            X=x+depth*np.sin(d);Z=z+depth*np.cos(d)
            c=amount*u(.53,1.24)
            m.emit(b-.000481,pulses.make(u(.000013,.000149))*c*u(-1.26,1.24),X,Z)
            m.rasp(b,c*.41,X,Z,u(2264,3921),u(7634,14262),u(.00037,.0017),.000047)
        if u()<.7:
            friction(m,t+delay,amount*.236,X,Z,u(753,2621),u(.0091,.0373),low=u(1481,2306),high=u(7793,13487),rough=.273,sharp=.43)

def spill(m,at,x,z,target,E,ids,grain):
    # Exposed steel impacts make distinct secondary ticks. Group the
    # unresolved contacts into local collision cells before projecting
    # the short broadband/edge components, then the mount modes persist.
    u=m.u;q=m.rng
    begin=np.array([e['t']for e in m.events if e['kind']=='shatter'])
    live=at-begin[np.maximum(0,np.searchsorted(begin,at)-1)]
    rho=np.hypot(x,z)
    # Keep only the loudest arrival per short free-flight interval for
    # the second, weakly supported component of the bench response.
    if not grain:
        select=np.flatnonzero((live>.045)&(rho>40)&(rho<181)&(target==-1))
        groups={}
        for i in select:
            k=int(at[i]*21.)
            if k not in groups or E[i]>E[groups[k]]:groups[k]=i
        for i in groups.values():
            scale=min(.23,.143*(E[i]/.000063)**.292)*(.72+.32*np.sin(.31*rho[i]))
            f=2462.*(1.+.27*np.sin(1.97*ids[i]))
            modes(m,at[i],scale,x[i],z[i],[(f,.38,.027),(f*1.36,.27,.018),(f*2.41,.49,.017),(f*3.19,.198,.016)],
                    attack=.000047,loss=u(.59,1.28),scatter=.032)
            if E[i]>.00006:m.rasp(at[i],scale*.094,x[i],z[i],3764.,13230.,u(.0021,.0074))
    measure=np.sqrt(np.minimum(.0025,E)/.00018)
    measure=measure**.713
    exposed=smooth((rho-26.)/29.)
    arrival=smooth((live-.004)/.048)
    strength0=measure*(.14+.863*exposed)*(.16+.86*arrival)
    strength0*=np.clip((342./(402.-z))**.751,.62,1.54)
    threshold=.002 if grain else .023
    use=np.flatnonzero((strength0>threshold)&(rho<194.)&(target==-1))
    groups={}
    for i in use:
        j=(int(at[i]*(284 if grain else 182)),int(np.arctan2(x[i],z[i])*1.36))
        if j in groups:
            k,p=groups[j]
            groups[j]=(i if strength0[i]>strength0[k] else k,p+strength0[i]**2)
        else:groups[j]=(i,strength0[i]**2)
    mix=0
    for i,p in groups.values():
        # The short polar impulse is broad. Two clusters of high partials
        # are contact and support modes, distinct from the free piece.
        f=(5942 if grain else 3154)*(1.057+.611*np.cos(ids[i]*7.903))
        q0=1.+.61*exposed[i]
        amp=(.023 if grain else .031)*min(1.73,p**.293)*(.039+.847*arrival[i])
        if amp<.0042:continue
        mix+=1
        if grain:amp*=.461
        # Energy lost at the buried end of the contact.
        scale=.713+.361*exposed[i]
        parts=[(f,.481,.0077*scale),(f*1.487,.322,.012*scale),(f*2.047,.36,.008),(f*3.381,.184,.014),
          (f*4.221,.186,.0089)]
        modes(m,at[i],amp,x[i],z[i],parts,attack=.000051,loss=u(.42,.76)*q0,scatter=.0154)
    print('near field arrivals',mix,'of',len(at))
