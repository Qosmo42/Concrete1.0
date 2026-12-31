"""Cell collapse, unloading of the stretched skin and a sticky syrup.
All sound is generated here. The timing of each lip rupture and each patch
of fluid contacting the plate comes from the respective mechanical tracks.
"""
from glaze import *

def pore(m,ts,x,z,g,central,long=False):
    # Individual cells release their small excess pressure into the
    # viscoelastic matrix. Losses increase at the short-wavelength end.
    u=m.u
    tau=u(.0013,.0038)*(1.43 if long else 1.)
    t=times(6.8*tau)
    f=central*u(.67,1.18)
    e=smooth(t/.000086)*np.exp(-t/tau)
    ph=2*pi*f*(t+(.00124 if long else .00063)*(1.-np.exp(-t/.00124)))
    out=.362*np.sin(ph)+.172*np.sin(ph*1.59)+.107*np.sin(ph*2.41)
    hiss=m.noise(541,2644,len(t))+.553*m.noise(2116,6474,len(t))
    m.emit(ts,(out+.332*hiss)*g*e,x,z)
def release(m,ts,x,z,level,size):
    # Fast unloading of a crimped, stretched skin. A low damped pulse
    # and the wideband edge of the rip start together. The moving lips
    # launch the next, much shorter events along the opened meridian.
    # The pressure transient has a broad low-frequency foot and a
    # rising resonant air column which dies as the syrup enters it.
    u=m.u
    v=times(.117)
    duration=.01612
    shape=smooth(v/.000507)*np.exp(-v/duration)
    airway=(.719+.284*m.noise(7,61,len(v)))
    tension=(384.+1182.*smooth(v/.0231))*size
    theta=phase(tension*(1.+.066*m.noise(66,194,len(v))))
    cavity=np.sin(theta)+.38*np.sin(theta*1.67)+.226*np.sin(theta*2.127)
    contact=m.noise(137,757,len(v))+.317*m.noise(471,2227,len(v))
    m.emit(ts,(cavity+.38*contact)*airway*shape*level*(.653 if '-62' in m.key else .427),x,z)
    t=times(.112)
    L=u(.0044,.0097)
    f=192.*size
    pitch=(1.+1.206*np.exp(-t/.0042)+.106*m.noise(15,91,len(t)))
    ph=phase(f*pitch)
    y=.721*np.sin(ph)+.432*np.sin(2.293*ph)+.173*np.sin(3.62*ph)
    env=smooth(t/.000376)*np.exp(-t/L)
    edge=m.noise(148,912,len(t))+.429*m.noise(1354,3071,len(t))+.126*m.noise(3794,10213,len(t))
    m.emit(ts,level*env*(y+.266*edge)*.184,x,z)
    m.rumble(ts,level*.163,x,z,.29)
    m.rasp(ts+.0009,level*.046,x,z,1129,7773,.0013,.000063)
    for j in range(19):
        k=ts+m.rng.exponential(.014)
        pore(m,k,x+u(-5,5),z,level*u(.006,.043),u(1134,3672))
    vent(m,ts+.0017,x,z,.252*level,1186*size,.0034,wet=1.36)
    peel(m,ts+.003,x,z,.041*level,.726*size,.123)
def make(seed):
    m=recording('pupil',seed)
    rng=m.rng;u=m.u
    pair=seed==62
    xOf=lambda x:x*(1.52 if pair else 1.91)
    parts=[-1,1] if pair else [1]
    splits=[e for e in m.events if e['kind']=='split']
    left={k:min(e['t'] for e in splits if e['x']*k>0) for k in parts}
    for e in m.events:
        k=e['kind'];t=e['t'];x=xOf(e['x']);z=e['z']
        if k=='contact':
            x=-32 if pair else 4
            m.rasp(t,.039,x,3.,108,754,.0092,.0012)
            m.rumble(t,.091,x,3.,.31)
            m.rasp(t+.0021,.021,x,4.,587,3052,.0045)
            for _ in range(7):
                pore(m,t+rng.exponential(.024),x,0.,u(.007,.021),u(964,2317))
        if k!='split':continue
        side=1 if x>0 else -1
        lag=t-left[side]
        tone=np.sqrt(10./e['area'])
        amp=min(1.22,e['gain']*(.72+.49*np.exp(-lag/.061)))*u(.89,1.173)
        if lag<.00001:release(m,t,x,z,.683 if pair else .736,tone)
        # Distributed cell-wall failures and gel at the tearing front.
        for i in range(rng.integers(2,7)):
            k=t+(rng.exponential(.0032) if i else 0.)
            f=u(611,2526)*tone
            pore(m,k,x+u(-4.3,4.3),z,amp*u(.014,.061),f,i==0)
            if u()<.31:m.rasp(k,.019*amp,x,z,2263,8644,u(.00089,.0021))
        vent(m,t+u(.00096,.0056),x,z,.087*amp,u(763,1274)*tone,u(.0023,.0052),ratio=.58)
        if u()<.47:
            m.rasp(t,.041*amp,x,z,117,1632,u(.006,.011),.0007)
    x=m.x
    bottom=m.at('bottom')
    def normTrace(key,p=.5):
        a=m.read(key)
        return sat(a/np.quantile(a,.976))**p
    strain=normTrace('strain',.67);wear=normTrace('friction',.354)
    pack=smooth((x-m.contact)/.137)*(1.-smooth((x-min(left.values()))/.198))
    slide=normTrace('visc',.419)
    rate=normTrace('kinetic',.44)
    move=normTrace('speed',.557)
    end=m.release+.326
    # Coherent, low-level compression texture, narrowing to a soft breath
    # before the seal gives. Gaps in the movement leave gaps in the sound.
    for side in parts:
        tx=-42 if side<0 else (42 if pair else 13)
        tp=left[side]
        y=m.trace((.32+1.33*wear+.446*strain)*pack,1.43)
        y*=smooth((tp+.009-m.t)/.107)
        slow=np.maximum(.044,.77+.31*m.noise(8,39)+.163*m.noise(52,231))
        releaseFlow=sat(m.trace(smooth((x-tp)/.126)*(move*.34+rate*.463+slide*.341)))
        air=m.noise(321,1257)+.47*m.noise(982,3671)+.187*m.noise(2367,7123)
        m.emit(0,y*slow*(.0042*air+.0053*m.noise(136,526)),tx,6.)
        body=.581*m.noise(91,367)+.519*unit(res(m.noise(126,702),u(143,249),2.44))
        shear=m.noise(356,1232)+.44*m.noise(795,2961)+.28*m.noise(2172,5812)
        m.emit(0,releaseFlow*(.011*body+.0063*shear)*slow,tx,18.)
        for j,t in enumerate(x):
            if m.contact<t<tp:
                power=.28+.35*strain[j]+.721*wear[j]
                if u()<.111*power:
                    for l in range(rng.integers(1,5)):
                        pore(m,t+rng.exponential(.00267),tx+u(-14,14),3, u(.005,.021)*power,u(784,2961))
                if u()<.026*power:slip(m,t,tx,14,u(.044,.097),u(.009,.023),1.19)
            elif tp<t<end:
                pull=.212*move[j]+.358*rate[j]+.591*slide[j]
                energy=u(.54,1.19)*pull*min(1.,(t-tp)*12)
                if u()<.039*energy:
                    peel(m,t+u(-.005,.005),tx+u(-18,22),21.,.018*energy,u(.681,1.338),u(.054,.176))
                if u()<.094*energy:
                    vent(m,t,tx+u(-12,17),u(11,32),u(.022,.117)*energy,u(481,1792),u(.0024,.0068),wet=u(1.316,2.1))
                if u()<.067*wear[j]:
                    slip(m,t,tx,21.,u(.022,.053),u(.008,.019)*energy,.76)
    # Wetting at the advancing edge. Change of contact area provides
    # an independent attack envelope for the little slaps on the anvil.
    front=np.maximum(0,gaussian_filter1d(m.read('patch'),1.751,order=1))
    front=sat(front/max(.03,front.max()))
    wetStart=x[np.argmax(front>.021)]
    last=-10.
    for j,t in enumerate(x):
        if t<wetStart or front[j]<.03:continue
        tx=xOf(u(-34,35)) if pair else u(-8,31)
        press=front[j]**.413
        if t-last>.109 and u()<.084*press:
            level=.11+.146*press
            m.rasp(t,.239*level,tx,35,102,1783,.0076,.000579)
            m.rumble(t,.436*level,tx,31,.238)
            peel(m,t,tx,34,.127*level,.817,.084)
            last=t
    # The steel peels off rather than snapping back all stored energy.
    for s in parts:
        tx=s*38 if pair else 10
        t=m.release+u(.041,.083)
        peel(m,t,tx,19,.024,.694,.116)
        for _ in range(18):
            vent(m,t+rng.exponential(.049),tx+u(-16,14),14.,u(.017,.053),u(619,1981),u(.0018,.0042))
    m.direct=.467*m.direct+.533*bp(m.direct,84,4244)
    m.finish(.381,-20.22)
if __name__=='__main__':
    for seed in sys.argv[1:] or ['52','62']:make(int(seed))
