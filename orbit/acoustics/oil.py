"""Motor, variable delivery, pump housing, bypass and reversing spool.

This is a sound model. The displacement history is prescribed by the take.
The flow-dependent forcing, reflection delays and losses below are designed
for a close but off-axis stereo recording, not a hydraulic specification.
"""
from field import *

def inertia(x,tau):
    a=np.exp(-1/(fs*tau))
    return signal.lfilter([1.-a],[1.,-a],x)
def ripple(x,k):
    return np.sin(x*k)+.091*np.sin(x*(k-1)+.3)+.073*np.sin(x*(k+1)-.12)
def comb(w,delay,ratio=.51):
    # A short impulse response with alternating pipe-end reflections.
    lag=round(delay*fs)
    r=w.copy()
    for j in range(1,7):
        if lag*j<len(w):r[lag*j:]+=ratio**j*w[:-lag*j]
    return r

class Drive:
    def __init__(self,key,length):
        self.random=np.random.default_rng(1951+sum(ord(v)*(i+13)for i,v in enumerate(key)))
        self.u=self.random.uniform
        self.n=length
        self.t=np.arange(length)/fs
        self.key=key
        self.stems={}
    def noise(self,lo,hi,n=0):
        return unit(bp(self.random.standard_normal(n or self.n),lo,hi))
    def stage(self,name,w,pan,level,timing=.000026):
        # Bands attenuated by the head and the baffled pump enclosure.
        g=bp(w,34,14974)
        l=g*np.sqrt(1.-pan);r=g*np.sqrt(1.+pan)
        delay=round(fs*(.00046*pan+timing))
        def hold(x,n):
            if n<=0:return x
            return np.concatenate([np.zeros(n),x[:-n]])
        v=np.c_[hold(l,delay),hold(r,-delay)]*level
        self.stems[name]=self.stems.get(name,0)+v
    def engine(self,v,load,absolute,run):
        t=self.t;u=self.u;n=self.noise
        rate=sat((abs(v)/54)**.67)
        up=sat((-v)/117)**.68
        advance=sat(v/40)**.51
        spring=inertia(.55*load+.45*absolute,.043)
        flow=inertia(rate,.016)
        delivery=inertia(.86*flow+.39*spring,.032)
        torque=inertia(.24*flow+.48*spring+.31*absolute,.068)
        # A common shaft angle for the 9 delivery pulses, the eccentric
        # fan and harmonics. Load steps temporarily alter the slip.
        rpm=(24.731+u(-.066,.016)-.764*torque-.23*delivery
            +.039*n(.49,6.23)+.036*n(7.,39.1)-.48*(spring-inertia(spring,.164)))
        theta=phase(rpm)
        g=theta+.016*np.sin(2.*theta+.6)+.007*np.sin(theta*5)+.0034*n(6,137)
        line=phase(49.99+.017*n(.49,3.13))+u(-pi,pi)
        whirr=.24*ripple(g,2)+.14*ripple(g,4)+.119*np.sin(2*line+.7)+.086*np.sin(4*line)
        whirr+=.092*ripple(g,3)+.094*ripple(g,6)
        whirr+=.12*n(53,178)+.141*unit(res(n(53,287),119.2,8.7))
        self.stage('stator',whirr*(.77+.27*torque)*run,-.262,1.04)
        # Each cylinder has a distinct port profile. The sharper edges
        # become more audible through the acoustic line under pressure.
        modulation=1+.095*n(2,9)+.074*n(8,63)+.086*np.sin(2.*theta+.19)
        index=sat((spring+.34*flow)*.71)
        excite=np.zeros(self.n)
        for j,a in ((1,.271),(2,.109),(3,.13),(4,.052),(5,.092),(6,.073),(7,.057),(8,.023),(9,.034),(10,.036),(12,.021),(15,.016),(18,.009),(21,.007)):
            noise=.092*n(10,165)
            wave=np.sin((9*j)*g+u(-pi,pi)+noise+.13*j*index)
            excite+=a*wave*(1+index*(.16+.079*j))
        excite*=modulation
        line_noise=n(138,4391)*(.056+.14*index)*(1.+.53*np.sin(9.*theta)+.26*n(11,147))
        pump=excite+line_noise
        pump=.75*comb(pump,.002171,.53)-.36*comb(pump,.000762,-.46)+.39*pump
        self.stage('delivery',pump*run*(.56+.53*delivery),-.173,.97)
        # A thinner, nearly tonal whine from the bearing seats and pressure
        # control, modulated by meshing and side bands at shaft speed.
        teeth=27.*theta+.43*np.sin(3*theta)+.116*n(6,46)+.44*n(.21,6)
        mesh=.142*np.sin(teeth)+.106*np.sin(teeth*1.33333+.66)+.075*np.sin(teeth*2+.87)
        mesh+=.057*np.sin(teeth*2.333333-.39)+.038*np.sin(teeth*3.666667+.017)
        mesh+=.023*n(2554,4554)
        mesh*=.81+.21*np.sin(2*theta)+.078*n(5,58)
        self.stage('mesh',mesh*run*(.25+.48*flow+.63*index),-.213,.99)
        # Hydraulic unit bolted to the bed. Several coupled damped
        # resonances, excited by turbulent flow and torque ripple.
        case=n(54,1432)*(.81+.113*n(3.,28.)+.19*np.cos(theta)+.19*np.sin(9*theta))
        case+=.31*n(545,3104)
        body=np.zeros(self.n)
        for f,Q,a in ((82.3,7,.26),(116.,11,.4),(165.7,10,.29),(189.1,9,.17),(260.2,9,.17),(308.,9,.176),
                      (397.3,14,.127),(470.,6,.152),(686.3,10,.157),(884.,9,.101),(1671.,13,.114),(2335,6,.072)):
            body+=a*unit(res(case,f,Q))
        self.stage('housing',body*run*(.46+.26*flow+.33*spring),-.09,.49)
        # Shear through spool slots. Return is fast and breathier.
        valve=n(366,2504)*.81+.41*n(1281,5254)+.171*n(5271,8963)
        grit=(1+.17*np.sin(9*theta-.43)+.09*n(7,133))
        valve=valve*grit*(.077*flow+.036*advance+.11*up+.068*spring*delivery)
        valve+=.18*unit(res(n(261,3658),798.,3.61))*up
        self.stage('spool',comb(valve,.000241,.38)*run,.174,.8)
        # The seal has a faint high friction noise, coupled to actual ram
        # motion. Higher frequencies travel poorly through the frame.
        scrape=n(182,1494)+.48*n(1215,3745)+.17*n(4419,7163)
        scrape*=1+.35*n(11.,71)+.116*n(76.,219)
        self.stage('seal',scrape*inertia(rate,.026)*run,.046,.049)
        # A slipping relief jet and inertial return of the fluid column.
        close=sat(1.8*(inertia(flow,.103)-flow))
        release=sat(3.4*(inertia(spring,.088)-spring))
        pilot=n(197,1361)*.171+n(885,3760)*.12+n(3741,8488)*.046
        jet=(.79+.21*np.sin(9*theta)+.18*n(4,81))*pilot
        self.stage('jet',jet*run*(1.09*close+.36*release),.35,.94)
        # A little unsynchronized surrounding air at the open guard.
        for i in (-1,1):
            room=.27*n(58,496)+.259*n(200,1262)+.099*n(947,6126)
            self.stage('floor',room,i*.378,.063,timing=i*.000853)
        return sum(self.stems.values())
    def pulse(self,kind,force=0):
        n=self.noise;u=self.u
        r=times(.376)
        raw=np.zeros_like(r)
        def movement(dt,level,speed,snap,mass):
            t=np.maximum(r-dt,0)
            onset=smooth(t/u(.0001,.00043))
            raw[:]+=level*onset*np.exp(-t/.0017)*(.94*n(1120,11745,len(t))+.74*n(246,3904,len(t)))*snap
            raw[:]+=level*onset*np.exp(-t/.0063)*n(175,1313,len(t))*.55
            modes=[(106.4,.28,.052),(156.5,.31,.057),(248,.47,.032),(392.54,.34,.025),(675.4,.22,.014),
                   (817,.153,.016),(1424,.18,.013),(2179,.081,.013),(3712,.089,.006),(8136,.054,.0025)]
            for f,g,tau in modes:
                hz=f*u(.994,1.007)*(speed if f>490 else 1)
                amp=mass if f<385 else snap
                raw[:]+=level*amp*g*u(.79,1.2)*onset*np.sin(2*pi*t*hz)*np.exp(-t/(tau*u(.64,1.06)))
        if kind=='start':
            movement(.00024,.59,1.41,.73,.55)
            movement(u(.009,.018),.91,1.04,1.,.87)
            movement(u(.021,.024),.29,1.03,.89,.9)
        elif kind=='bottom':
            movement(.001,.54,.92,.37,1.42)
            movement(.001+u(.0037,.0082),.167,.91,.48,1.1)
        elif kind=='home':
            movement(.00039,.86,.76,.59,1.42)
            movement(u(.0191,.032),.37,1.27,.88,.73)
        else:
            movement(.00071,.4,.912,.74,.57)
            movement(u(.007,.018),.83,1.14,.69,.86)
            movement(u(.023,.026),.29,1.07,.91,.42)
        t=r-u(.004,.014)
        f=.024 if kind=='bottom' else .037 if kind=='start' or kind=='home' else .054
        t=np.maximum(t,0.)
        decay=smooth(t/.007)*np.exp(-t/f)
        raw+=decay*(.119*n(588,3160,len(r))+.062*n(2611,8693,len(r)))*(.86+.37*n(8,72,len(r)))*(1.+1.17*force)
        if force>.0:
            raw+=.38*force*decay*n(63,384,len(r))
        return bp(raw,53,12412)
    def place(self,mix,t,w,amp,pan=-.194):
        at=int(round(fs*t))
        for ch,z in enumerate((-1,1)):
            k=at+max(0,round(-fs*pan*z*.00046))
            start=max(0,-k);stop=min(len(w),len(mix)-k)
            if stop>start:mix[k+start:k+stop,ch]+=amp*w[start:stop]*np.sqrt(1+z*pan)
    def room(self,x):
        # A different distance to the operator's valve and pump than the
        # close-up workpiece. Off-axis wall reflections and enclosure rolloff.
        for delta,g in ((.000741,.204),(.00137,-.142),(.00341,.174),(.00642,-.128),(.0171,.079),(.02463,.057)):
            n=int(round(delta*fs))
            x[n:]+=g*x[:-n,::-1]
        return bp(x,36,12421)

def calibrate_drive(y):
    # Set the level by the running noise instead of normalising to a clack.
    p=strength(y.mean(1),.087)
    y*=db(-31.58)/max(.01,np.percentile(p,62))
    # Leave headroom for rare valve impulses.
    return .282*np.tanh(y/.282)
def machine(s):
    m=Drive(s.key,s.n);t=m.t
    v=s.trace(s.v,.35)
    load=s.trace(s.load,1.01)
    absolute=np.sqrt(sat(s.trace(s.force,.74)/127000))
    run=(.17+.83*smooth(t/.117))*(1.-.873*smooth((t-s.home)/.24))
    x=m.engine(v,load,absolute,run)
    def pilot(t,kind,gain):
        level=np.interp(max(0,t-.019),m.t,absolute)
        scalar=gain*m.u(.85,1.14)
        m.place(x,t,m.pulse(kind,level),scalar)
    pilot(.012,'start',1.23)
    switches=[]
    for e in s.events:
        k=e['kind'];t0=e['t']
        if k in ('release','bottom','home','relief','valve'):
            if any(abs(t0-u)<.043 for u in switches):continue
            switches.append(t0)
            pilot(t0,k,{'release':1.05,'bottom':1.23,'home':1.71,'relief':1.19,'valve':1.21}[k])
    return calibrate_drive(m.room(x))

def faders():
    # A clean, independent actuator for unscripted drags. No unintended
    # impacts with the workpiece can leak into the hand controls.
    out=Archive('hydraulic',dict(rate=fs))
    generator=Drive('manual',round(2.93*fs))
    n=generator.n
    for key,travel,resistance in (('lower',48.,.052),('raise',-128.,.008),('strain',31.,.86)):
        generator.stems={}
        v,load=np.full(n,travel),np.full(n,resistance)
        x=generator.engine(v,load,load*load,np.ones(n))
        x=calibrate_drive(generator.room(x))
        overlap=int(.248*fs)
        # Find a close phase match at the seam, then use a raised cosine
        # crossfade. Keep the workpiece PCM and the fader signals separate.
        a=x[round(.38*fs):]
        ref=a[:overlap].mean(1)
        offset=len(a)-overlap-round(.112*fs)
        trail=a[offset:].mean(1)
        index=offset+int(np.argmax(signal.correlate(trail,ref,mode='valid',method='fft')))
        t=np.arange(overlap)[:,None]/overlap
        beta=.5-.5*np.cos(pi*t)
        a[:overlap]=a[:overlap]*beta+a[index:index+overlap]*(1-beta)
        y=a[:index]
        print(key,len(y),power(y),max(abs(y[1]-2*y[0]+y[-1])))
        out.push(key,np.rint(y.T*32767).astype('<i2'))
    for key in ('start','bottom','release'):
        w=generator.pulse(key,.26)
        x=np.zeros((len(w),2))
        generator.place(x,0,w,dict(start=.072,bottom=.079,release=.065)[key])
        y=generator.room(x)
        y*=smooth((len(y)-np.arange(len(y))[:,None])/256)
        print(key,power(y),np.max(abs(y)))
        out.push(key,np.rint(y.T*32767).astype('<i2'))
    out.save()
if __name__=='__main__':faders()
