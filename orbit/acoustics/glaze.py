"""Loaded gel and strands. Timing data comes from the chamber and the
downstream rod solve, including the first contact on each part of the tray.
The chamber, soft adhesive and coupled steel modes have separate losses."""
from voice import *

def vent(m,t,x,z,gain,f,tau,ratio=.66,wet=1.):
    # An air bridge opens in a thin film. The pressure jump is very
    # short. Frequency rises as the trapped volume empties. Variable
    # damping and a layer of broadband flow suppress a pitched whistle.
    u=m.u
    r=times(5.74*tau)
    k=u(.416,1.24)*tau
    current=f*(1-ratio*np.exp(-r/k))
    q=phase(current*(1.+.12*m.noise(112,694,len(r))))
    p=np.sin(q)+u(.138,.342)*np.sin(q*1.73)
    e=smooth(r/(tau*.083))*np.exp(-r/tau)
    sound=p*.673*wet+.147*m.noise(232,2057,len(r))+.052*m.noise(1302,5749,len(r))
    m.emit(t,sound*gain*e,x,z)
    # At after-opening, small bubbles in the adhering rim break in
    # clusters. Each event has a different cavity size and radius.
    for j in range(m.rng.integers(1,4)):
        t0=t+m.rng.exponential(tau*.91)
        scale=gain*u(.043,.102)
        m.rasp(t0,scale*.63,x,z,1163,6901,tau*u(.237,.64),.00007)
        if u()<.52:
            f1=f*u(1.13,3.65)
            m.emit(t0,np.sin(q*f1/f)*scale*np.sqrt(e)*np.exp(-r/tau),x,z)

def slip(m,t,x,z,d,level,size):
    # Sound of intermittent slip at the compressed metal/gel line. Each
    # slip is driven by a noisy pull and a separate smooth bow envelope.
    u=m.u;r=times(d);n=len(r)
    freq=u(108.,327.)*(1.+.38*m.noise(14,44,n)+.179*m.noise(55,171,n))
    step=np.maximum(51,freq)*(1.+u(-.29,.37)*r/d)
    pulse=np.diff(np.floor(phase(step)/(2*pi)),prepend=0.)
    pulse*=np.maximum(.14,.61+.32*m.noise(41,255,n))
    centre=u(379,647)*size
    scrape=unit(res(pulse,centre,2.886))+.41*unit(res(pulse,centre*2.517,3.33))
    pulse=unit(bp(pulse,139,2036))
    grain=m.noise(103,1426,n)+.238*m.noise(1034,4496,n)
    sound=(.31*scrape+.243*pulse+.647*grain)
    env=np.sin(pi*r/d)**u(.563,2.11)*sat(.7+.268*m.noise(7,93,n))
    m.emit(t,level*sound*env,x,z)

def peel(m,t,x,z,energy,scale=1.,d=None):
    # A patch of adhesive shears. A wet moving formant follows the
    # constriction from the broad throat into small films. Its driver
    # is the sum of turbulence and the pressure of released small cells.
    u=m.u
    if d is None:d=u(.067,.243)
    r=times(d);a=r/d;n=len(a)
    start=u(.06,.29);reach=u(.54,.94)
    y=smooth((a-start)/(reach-start))
    if u()<.26:y=1.-y
    y+=.076*m.noise(14,61,n)
    y=np.clip(y,0.,1.)
    f=(u(271,571)+u(458,1421)*y)*scale
    hit=sat(.63+.438*m.noise(26,103,n)+.239*m.noise(137,311,n))
    src=m.Z(n)*(.19+.71*hit)+m.Z(n)*(u(0,1,n)<.035)*4.2
    # Fixed-pole bank with time-dependent excitation and read-out.
    def bank(drive,formant,quality):
        y=np.zeros(len(drive))
        for centre in [132,197,277,376,522,728,976,1383,1981,2781,3916,5473]:
            shape=np.exp(-.5*((np.log(formant/centre))/.217)**2)
            if shape.max()<.01:continue
            v=unit(res(drive,centre,quality))
            y+=v*shape
        return y
    wet=bank(src,f,4.817)+.51*bank(src,f*2.241,3.41)
    dry=m.noise(198,1471,n)+.29*m.noise(1432,3878,n)
    pressure=.74*unit(res(bp(src,106,441),u(127,273),2.39))
    alpha=smooth(a/u(.071,.423))*(1.-smooth((a-u(.54,.81))/.19))*smooth((1-a)*7.)
    m.emit(t,energy*(wet+.33*dry+pressure)*alpha*(.281+.719*hit)*.186,x,z)
    # Individual cells near the moving vent. Large sticky traces can
    # trap relatively slow pressure oscillations. Do not use sustained
    # pure tones: release fragments the cavity into an irregular train.
    for j in range(m.rng.integers(9,27)):
        pos=u(.11,.87);k=int(pos*n);ts=t+pos*d
        f0=f[k]*u(.39,1.18)
        if u()<.26:f0*=1.37
        tau=u(.0023,.0087)
        tt=times(6.76*tau)
        scaleF=u(.143,.637)
        slope=1.-scaleF*np.exp(-tt/u(.0011,.0054))
        theta=phase(f0*slope*(1.+.081*m.noise(27,131,len(tt))))
        tone=np.sin(theta)+.323*np.sin(theta*1.936)+.156*np.sin(theta*2.68)
        decay=smooth(tt/u(.0003,.0012))*np.exp(-tt/tau)
        m.emit(ts,tone*decay*energy*.743*alpha[k]*u(.62,1.45),x,z)

    for j in range(m.rng.integers(2,8)):
        k=int(u(.17,.948)*n)
        vent(m,t+r[k],x,z,energy*u(.61,1.1),f[k]*u(1.14,2.31),u(.0021,.0051),wet=1.74)

def run(seed):
    m=recording('gummy',seed);u,rng=m.u,m.rng
    bears=seed==52
    scale=.937 if bears else 1.118
    # Annulus bolted to the two pillars, partially loaded with gummy.
    metal=[(113,.31,.031),(242,.343,.026),(516,.167,.022),(921,.124,.015),
           (1564,.136,.012),(2243,.071,.009),(3819,.047,.006)]
    insert=[(132,.38,.023),(286,.192,.013),(469,.27,.016),(813,.107,.0077),(1512,.086,.006)]
    first=next(e['t'] for e in m.events if e['kind']=='floor')
    start=next(e['t'] for e in m.events if e['kind']=='emerge')
    end=m.at('bottom')
    for e in m.events:
        kind,t,x,z=e['kind'],e['t'],e['x'],e['z']
        if kind=='contact':
            m.rumble(t,.138,3.,7.,.21)
            modes(m,t,.096,3.,6.,metal,attack=.0014)
            m.rasp(t,.053,-12.,5.,118,1077,.0089,.00138)
            for j in range(5):
                vent(m,t+rng.exponential(.035),u(-19,19),u(-16,24),u(.011,.071),u(420,1407),u(.0014,.0054),wet=.687)
        if kind=='emerge':
            amount=(.119 if bears else .043)*u(.68,1.19)
            vent(m,t,x,z,amount,u(603,1189)*scale,u(.0026,.0079),ratio=u(.28,.67))
            m.rasp(t-.003,.26*amount,x,z,213,1942,.012,.001)
            slip(m,t-u(.019,.045),x,z,u(.034,.135),amount*.297,scale)
        if kind=='stick' or kind=='floor':
            floor=kind=='floor'
            volume=(sat(e['impulse']/(96 if bears else 25))**.443)
            speed=sat(e['slip']/186.)
            g=(.49+.91*e['gain'])*(.13+.981*volume)*u(.682,1.123)
            if floor and t<first+.0038:g*=1.627
            at=t+u(0,.0012)
            # A soft contact excites the lower modes of the plate,
            # followed by a delayed pull and short vents at its edges.
            if floor:
                modes(m,at,.144*g,x,z,insert,attack=.00167,rate=1.,scatter=.006,loss=.813)
                m.rumble(at,.097*g,x,z,.179)
                m.rasp(at,.042*g,x,z,102,639,u(.005,.013),.00071)
                m.rasp(at+.0003,.032*g,x,z,487,2786,u(.0034,.0096),.00041)
            if not floor:
                m.rasp(at,.027*g,x,z,83,612,u(.003,.012),.0012)
                m.rasp(at,.018*g,x,z,634,2218,.0039,.00019)
            if speed>.41 and u()<.37:slip(m,at,x,z,u(.011,.046),g*.017*speed,scale)
            for j in range(1+(floor or u()<.514)):
                tone=u(793,2245)*scale
                strength=(.103 if floor else .032)*g*(1.15-.571*j)
                vent(m,at+.00091+rng.exponential(.0048+j*.011),x,z,strength,tone,u(.00154,.0039),wet=u(.49,1.29))
    peel(m,m.contact+.046,12,11,.0117,.817,.145)
    peel(m,start-.028,-22,13,.034,1.2,.271)
    peel(m,start+.125,23.,-17.,.017,.921,.19)
    peel(m,first-.009,3.,19.,.043,.656,.136)
    peel(m,m.release+.011,7.,14.,.025,1.24,.093)
    # Slow shear, cavity closure and intermittent release. Only movement
    # of material generates this layer. Static clamping remains quiet.
    def relative(key):
        a=m.read(key);return sat(a/max(.00001,np.quantile(a,.974)))
    drive=smooth(m.v/6)*(1.-smooth((m.x-end+.008)/.025))
    pack=smooth((m.x-m.contact)/.18)*(1.-smooth((m.x-start+.029)/.652))
    stream=relative('flow')**.72
    stamp=relative('stamp')**.418*drive
    melt=relative('melt')**.63
    wall=relative('rubbing')**.347*drive
    pull=relative('sliding')**.614*(1.-smooth((m.x-end-.05)/.34))
    a=m.trace((.28*stamp+.64*wall+.58*pack)*drive,1.719)
    b=m.trace((.39*melt+.78*stream)*drive,1.638)
    c=m.trace(pull,2.41)
    for sign in [-1.,1.]:
        x,z=sign*28,u(-17,13)
        texture=np.maximum(.063,.65+.238*m.noise(3,26)+.209*m.noise(35,112))
        pulse=unit(res(m.noise(147,619),u(233,318),2.61))
        grain=.0111*m.noise(94,537)+.0047*m.noise(463,1691)+.0019*m.noise(2341,5218)
        wear=.00573*pulse+.0026*m.noise(79,431)
        squelch=(.0086*m.noise(211,1334)+.0042*m.noise(766,2902)+.0027*m.noise(2226,5889))
        m.emit(0,((grain+wear)*a+squelch*b+.87*grain*c)*.51*texture,x,z)
    for j,t in enumerate(m.x):
        if not drive[j] or t<m.contact:continue
        p=pack[j];q=stream[j];h=stamp[j];r=pull[j]
        if u()<.061*p+.042*q+.029*h+.059*r:
            x=u(-31,31);z=u(-32,32)
            amount=(.009+.032*p+.021*h+.007*q+.016*r)*u(.397,1.69)
            for k in range(rng.integers(1,4)):
                startTime=t+u(-.003,.003)+rng.exponential(.0086)
                pitch=u(587,2019)*scale*(1.41 if k else 1.)
                vent(m,startTime,x,z,amount*u(.417,1.23),pitch,u(.00163,.0041),wet=u(.42,1.11))
        if u()<.041*p+.042*q+.029*h+.018*r:
            peel(m,t,u(-24,24),u(-23,24),(.023*p+.018*q+.014*h+.007*r)*u(.64,1.12),u(.92,1.13))
        if u()<.027*p+.021*q+.011*h:
            slip(m,t,u(-28,28),u(-24,26),u(.033,.17),(.008*p+.008*h+.007*q)*u(.63,1.21),scale)
    # Detachment of the piston from the residue on the return stroke.
    t=m.release+.036
    modes(m,t,.104,0.,4.,metal,attack=.00116)
    m.rasp(t,.069,0,4,117,865,.011,.00098)
    for j in range(27 if bears else 19):
        k=t+rng.exponential(.023)
        vent(m,k,u(-32,32),u(-32,32),u(.022,.096)*np.exp(-(k-t)/.106),u(291,1853),u(.0021,.0052))
    # The enclosure and thick gel filter the high end before it reaches
    # either microphone. Leave a little unfiltered energy for tray hits.
    m.direct=.574*m.direct+.426*bp(m.direct,61,3968)
    m.finish(.472,-20.31)
if __name__=='__main__':
    for s in sys.argv[1:] or ['52','83']:run(int(s))
