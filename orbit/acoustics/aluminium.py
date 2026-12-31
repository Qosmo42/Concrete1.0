"""A moving, vented aluminium shell under the die.
Uses bell.py's modal bases, the high-rate forming trace, the displacement
field and the open area of the original tab. Every layer is procedural.
"""
from bell import Bell
from field import *
from scipy.ndimage import gaussian_filter
from numba import njit
from functools import lru_cache
from pathlib import Path

@njit(cache=True)
def sum_modes(re,im,angle,damp,mark,length):
    w=np.zeros(length,dtype=np.float64)
    for j in range(len(re)):
        a,b=re[j],im[j]
        c=np.cos(angle[j])*damp[j]
        d=np.sin(angle[j])*damp[j]
        end=min(length,int(-6.2/np.log(damp[j])))
        for k in range(end):
            w[k]+=a
            a,b=c*a-d*b,d*a+c*b
    return w
def wave(f,weight,tau,attack=.000071):
    a=np.asarray(weight)
    w=sum_modes(a.real,a.imag,2*pi*f/fs,np.exp(-1/(fs*tau)),0,round(min(.27,np.max(tau)*5.2)*fs))
    r=np.arange(len(w))/fs
    return smooth(r/attack)*w

def loud(w):
    return w/max(np.sqrt(np.sum(w[:202]**2)/144),np.max(abs(w))*.155,1e-7)

class Coils:
    def __init__(self,bell,s):
        self.b=bell;self.s=s
        self.keys=np.array(bell.keys())
        pos=bell.poses
        wear=np.diff(pos[...,3],axis=0,prepend=pos[0:1,...,3]).clip(0)
        xyz=pos[...,:3]
        vel=np.diff(xyz,axis=0,prepend=xyz[:1])
        accel=np.linalg.norm(np.diff(vel,axis=0,prepend=vel[:1]),axis=-1)
        field=wear**1.45+accel**1.17*.00021
        field[:,[0,-1]]=0
        self.fields=gaussian_filter(field,(.67,.6,.64),mode=('nearest','nearest','wrap')).reshape((len(pos),-1)).cumsum(1)
    @lru_cache(3)
    def bank(self,k):
        with np.load(self.b.out/f'{k:04d}-84.npz') as a:return dict(a)
    def spot(self,t):
        k=int(np.clip(round(t*self.s.fps),1,len(self.fields)-1))
        c=self.fields[k]
        j=min(len(c)-1,c.searchsorted(self.s.u(0,c[-1])))
        return j,self.b.poses[k].reshape(-1,4)[j,:3]
    def ring(self,t,level,pos,scale=1.,struck=False):
        # Sample a bending impulse at a crease with a self-equilibrated
        # opposite reaction on either side. Point strikes excite the rim too.
        j,(x,y,z)=pos
        k=self.keys[np.argmin(abs(t*self.s.fps-self.keys))]
        a=self.bank(k)
        f,H=a['f'],a['shape']
        u=self.s.u;w=self.b.w
        m=int(np.clip(j,w,len(H)-1-w))
        offset=w if u(0,1)>.32 else 1
        local=.5*(H[m-offset]+H[m+offset])
        velocity=H[m]-(.22 if struck else .86)*local
        # Average several radiation directions to avoid an exact null when
        # a moving line source is fortuitously perpendicular to the mic.
        R=a['radiation']
        r=R[(int(np.arctan2(z,x)*3/pi+.5)+2)%6]
        radiation=r+.593*R[1]+.42*R[2]-.184*R[3]
        pickup=np.angle(radiation)
        excite=np.sign(velocity)*np.abs(velocity)**.72
        color=(np.abs(radiation)+.27*np.mean(abs(R),axis=0))**.45
        weight=excite*color*u(.77,1.14,len(f))/(1+(f/3334)**1.73)
        load=sat((122-self.s.gap[k])/98.)
        # Decay depends on where each mode's kinetic energy is concentrated.
        tau=(.00279+.015*(1400/f)**.91)/(1+4.*a['contact']+2.76*a['loss']+.83*load)
        tau*=scale*u(.81,1.2,len(f))
        shape=wave(f*(1+u(-.004,.004)),weight*np.exp(1j*pickup),tau)
        r=np.arange(len(shape))/fs
        # As a ridge inverts, its local stiffness changes during the
        # transient. Interpolate the accumulated phase, never a pitch step.
        transient=(u(-.079,.086) if not struck else .012)*scale
        offset=.0032*(1.-np.exp(-r/.0032))*transient
        shape=np.interp(r+offset,r,shape)
        self.s.emit(t,loud(shape)*level,x,z)
    def lid(self,t,g,pos,strike):
        # The scored end disk, narrow drawn rim and stay-on tab allow local
        # bending motion which is absent from the six rigid end coordinates.
        j,(x,y,z)=pos;u=self.s.u
        factor=1+.085*sat((t-self.s.contact)/2.74)
        f=np.array([644,1191,1672,1771,2448,2978,3478,3825,4728,5391,6286,7916,8567,10612,12824,14583])*factor
        amp=np.array([.47,.73,.45,.49,.75,.68,1,.76,.45,.52,.42,.38,.22,.26,.18,.1])*u(.65,1.15,len(f))
        a=amp*np.exp(1j*u(0.,6.283,len(f)))
        tau=(.0023+.018/(.79+(f/3010)**1.42))*u(.71,1.39,len(f))
        if not strike:tau*=.37
        w=wave(f*(1+u(-.003,.003)),a,tau,.000035)
        self.s.emit(t,g*loud(w),x,.48*z)

def mix(seed,regenerate=False,deliver=True):
    b=Bell(seed);s=Field('can-'+str(seed),b.record)
    file=b.out/'layers.npz'
    mult={'hinge':.76,'spit':.61,'air':1.31,'impact':1.82,'film':.613,'lip':1.59,'roll':.183,'spring':.64}
    if os.getenv('DUB'):mult.update(json.loads(os.environ['DUB']))
    if s.score:s.score.gain=mult
    if regenerate or not file.exists() or s.score:build(b,s,file)
    with np.load(file) as a:
        for label,v in a.items():
            print('%-10s %.2f dB (x %.3f)'%(label,power(v[:,0]),mult[label]))
            s.direct+=v*mult[label]
    base=s.direct
    # Radiated high frequencies fall away as the open body is reduced to a
    # few stacked layers, with the 2–5 kHz wrinkling cues still audible.
    load=sat((122.-s.trace(s.gap))/103.)
    filtered=signal.sosfilt(signal.butter(2,4860,fs=fs,output='sos'),base,axis=0)
    s.direct+=.53*load[:,None]**1.18*(filtered-base)
    s.direct*=smooth((s.t-s.contact+.00008)/.0001)[:,None]
    s.finish(.692,ref=-16.51,write=deliver)

def build(b,s,file):
    coils=Coils(b,s)
    a=np.load(b.folder/'physics.npy')
    t,gap,state=a[:,:3].T;q=a[:,3:]
    dt=np.diff(t,prepend=0.).clip(.00007)
    u=s.u;rand=s.rng
    plastic=delta(q[:,4]+q[:,5]).clip(0)/dt/720.
    slip=delta(q[:,7]+q[:,42]).clip(0)/dt/720.
    dU=delta(-q[:,2]-q[:,3]-q[:,41]-q[:,67]).clip(0)/dt/720.
    relief=delta(-q[:,0]).clip(0)/dt/720.
    bend=q[:,57].clip(0)
    crowd=sat(q[:,66]/180)
    opening=q[:,69].clip(.01,1.)
    frac=sat((122.-gap)/103.)
    volume=q[:,68].clip(22)
    mass=184./(.26+np.sqrt(184/pi)*(1.54+.37*(1-opening)))
    helm=343000/(2*pi)*np.sqrt(mass/(volume*1000))
    pin=np.interp(s.t,t,helm)
    layers={label:np.zeros_like(s.direct)for label in ('hinge','spit','air','impact','film','lip','roll','spring')}
    def arm(layer):
        s.direct=layers[layer]
        if s.score:s.score.label=layer
    def hiss(ts,g,x,z,lo,hi,tau,attack=.0001):
        s.rasp(ts,g,x,z,lo,hi,tau,attack)
    def spit(ts,g,pos,hard):
        _,(x,y,z)=pos
        arm('spit')
        # Small broadband shear fronts disperse through different paths in the
        # foil. Superimpose their delayed, inverse-polarity reconstructions.
        r=times(u(.006,.018))
        tt=u(.00118,.00342)*hard
        x0=s.noise(1830,16072,len(r))
        f0=u(2241,7220)
        tex=.75*x0+.42*unit(res(x0,f0,u(1.8,6.05)))+.39*unit(res(x0,f0*1.93,u(2.72,7.61)))
        base=tex-.62*np.roll(tex,rand.integers(3,36))
        pressure=base*np.exp(-r/tt)*smooth(r/u(.00002,.00013))
        s.emit(ts,pressure*g,x,z)
        hiss(ts+.00011,g*.43,x,z,548,3491,tt*1.62)
    def inversion(ts,g,pos,scale):
        # The sharp first pulse releases stored bending energy, followed
        # by a little flapping/popping from the newly unsupported sheet.
        arm('spring')
        j,(x,y,z)=pos
        sample=int(min(len(t)-1,t.searchsorted(ts)))
        H=sat((gap[sample]-31.)/92.)
        f=(u(550,1226)+361*(1.-H))*(.8+.42*sat(q[sample,56]/114.))
        rise=u(.00029,.00092);start=u(.00001,.00062)
        l=u(.0022,.006)*np.sqrt(scale)
        r=times(l*6.)
        pitch=f*(1+.39*np.exp(-r/.00051)-.34*np.exp(-r/.0024))
        ph=phase(pitch)
        w=(np.cos(ph)+.49*np.sin(ph*u(1.24,1.68)+.53)+.38*np.cos(ph*2.49))
        w*=smooth((r-start)/rise)*np.exp(-(r-start)/l)
        w+=.35*s.noise(145,1729,len(r))*np.exp(-r/(.94*l))*smooth(r/.00047)
        w+=.44*np.sin(2*pi*r*u(342,721))*np.exp(-r/(.57*l))*smooth(r/.00009)
        s.emit(ts,loud(w)*g*u(.27,.76)*(.62+.38*H),x,z)
    def burst(ts,g,pos,n,scale):
        j,(x,y,z)=pos
        arm('hinge');coils.ring(ts,g,pos,scale)
        spit(ts,g*.57,pos,1.)
        inversion(ts,g,pos,scale)
        # Travel along a moving crease. Separate the fast and slow arrests,
        # with irregular signs on adjacent segments of the same ridge.
        for i in range(n):
            d=rand.exponential(.0019 if i%3 else .0095)*scale
            amp=g*u(.09,.698)*np.exp(-d/.027)
            nextpos=coils.spot(ts+d)
            if i%3!=1:
                arm('hinge')
                coils.ring(ts+d,amp,nextpos,u(.33,.84)*scale)
            spit(ts+d,amp*u(.46,1.23),nextpos,u(.72,1.34))
    def low(ts,g,pos,puff):
        _,(x,y,z)=pos
        arm('impact')
        s.rumble(ts,g*.74,x,z,.83)
        hiss(ts+.0001,g*.27,x,z,97,771,.0072,.00054)
        if puff:
            arm('air')
            idx=int(np.clip(round(ts*fs),0,len(pin)-1))
            r=times(.078)
            a=phase(pin[idx:idx+len(r)]*(1-.11*np.exp(-r/.0038)))
            l=u(.0034,.011)
            sound=np.sin(a)+.46*s.noise(67,827,len(r))
            s.emit(ts+.00024,g*.54*sound*np.exp(-r/l)*smooth(r/.00021),x*.25,z*.25)
    principal=[]
    for e in b.record['events']:
        ts=e['t'];ev=e['kind']
        if ev not in ('contact','buckle','fold','collapse','pleat','springback'):continue
        principal.append(ts)
        major=ev in ('buckle','fold','collapse')
        g=e['gain']
        pos=coils.spot(ts)
        if ev=='contact':
            j=(b.h-2)*b.w+int(.153*b.w)
            pos=j,b.poses[int(round(ts*b.fps))].reshape(-1,4)[j,:3]
            arm('lip');coils.lid(ts,.092,pos,True)
            coils.lid(ts+.00259,.041,pos,False)
            arm('hinge');coils.ring(ts,.193,pos,1.31,True)
            spit(ts,.143,pos,1.16)
            low(ts,.167,pos,False)
        elif ev=='springback':
            burst(ts,.231,pos,5,.82)
            low(ts,.11,pos,True)
            for d in (.012,.0241,.0791):
                burst(ts+u(.54,1.21)*d,.078*np.exp(-d*9.),coils.spot(ts+d),3,.54)
        else:
            low(ts,g*(.92 if major else .49),pos,True)
            burst(ts,g*(.77 if major else .523),pos,11 if major else 5,1.13 if major else .66)
            if major:
                arm('lip');coils.lid(ts+.00054,.14*g,pos,False)
                for i in range(rand.integers(4,9)):
                    h=rand.exponential(.011)
                    burst(ts+h,g*u(.087,.442)*np.exp(-h/.036),coils.spot(ts+h),4,u(.48,.95))
    # Look for a loss of elastic energy at the high solver rate, rather than
    # repeating impulses on the 120 Hz mesh capture grid.
    amount=(dU+.038*relief)**.77*(.38+.62*sat(plastic/4.))
    amount+=.16*(bend**.7)*sat((q[:,56]-13.)/74.)
    peaks=signal.find_peaks(amount,prominence=.146,distance=3)[0]
    for i in peaks:
        ts=t[i]
        if state[i]!=1 or min(abs(ts-j)for j in principal)<.007:continue
        energy=sat(amount[i]/7.)**.8
        if u(0,1)>.092+energy:continue
        g=min(.394,.44*energy)*u(.41,1.13)
        if g>.016:
            pos=coils.spot(ts)
            burst(ts+u(-.46,.64)*dt[i],g,pos,int(u(1,5)),u(.42,.84))
            if energy>.16:low(ts,g*.35,pos,False)
    # Stick-slip clusters at a density tied to the projected plastic power.
    # Correlated changes of intensity from the actual folds, not equal ticks.
    slow=s.noise(2.,13.)
    for i in np.flatnonzero((state==1)&(plastic>.012)):
        ts=t[i];index=min(int(ts*fs),s.n-1)
        release=sat((q[i,56]-11)/116)
        work=(plastic[i]/17.)**.56
        field=np.clip(.89+.63*slow[index],.094,1.89)
        if u(0,1)>dt[i]*(9.+31.*work+10.*release)*field:continue
        strength=u(.023,.121)*min(1.67,work)*field
        if u(0,1)<.127:strength*=1.65
        pos=coils.spot(ts)
        burst(ts+u(-.29,.48)*dt[i],strength,pos,rand.integers(1,5),u(.26,.67))
        if u(0,1)<.142:
            arm('lip');coils.lid(ts,.28*strength,pos,False)
    arm('air')
    # Open cavity, screened by the platen. Vent flow in ml/s and short
    # pressure discontinuities at the moving inversion front.
    flux=-np.gradient(gaussian_filter1d(volume,1.65),t)
    volumeRate=np.interp(s.t,t,np.clip(flux/143,-.65,2.))
    exhale=(.29*s.noise(324,1997)+.25*s.noise(1408,5811)+.46*s.noise(11,80)*np.cos(phase(pin))+.44*s.noise(11,95)*np.sin(phase(pin)))
    s.emit(0,.023*exhale*volumeRate,0,9)
    arm('film')
    for x in (-24,27):
        # Sliding contacts have a broader, quieter spectrum when buried.
        speed=np.interp(s.t,t,sat(slip/1.37)**.58)
        pressure=np.interp(s.t,t,sat(plastic/27)**.65)
        loudness=(.71+.28*s.noise(8,49)+.26*s.noise(37,129)+.15*s.noise(80,315)).clip(0)
        w=.023*(s.noise(532,3920)+.7*s.noise(2560,11918))*speed
        w+=.014*s.noise(1344,6813)*pressure
        s.emit(0,w*loudness,x,u(-21,21))
    arm('roll')
    # Fine rasp along the newly formed ridges, via short pulses exciting
    # the same shell. A different stroke on each side of the contact.
    for i in np.flatnonzero((state==1)&(slip>.045)):
        if u(0,1)>.27*sat(slip[i]/.69):continue
        pos=coils.spot(t[i])
        g=.023*(slip[i]/.69)**.73*u(.46,1.37)
        coils.ring(t[i]+u(-.28,.36)*dt[i],g,pos,.79)
    np.savez(file,**{k:a.astype('f')for k,a in layers.items()})
    s.direct=np.zeros_like(s.direct)
if __name__=='__main__':
    for n in sys.argv[1:] or ['52']:mix(n.lstrip('+'),not n.startswith('+'))
