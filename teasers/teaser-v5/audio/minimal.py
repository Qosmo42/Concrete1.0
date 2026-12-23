"""The desktop teaser's alternate soundtrack, synthesized entirely at 48 kHz.
The movie and the interactive site are unchanged. Rebuild with Python, NumPy and SciPy.
"""
from pathlib import Path
import math, re
import numpy as np
from scipy import signal, ndimage
from scipy.io.wavfile import write

BASE=Path(__file__).resolve().parents[1]
OUT=BASE/'minimal'
OUT.mkdir(exist_ok=True)
WORK=BASE/'work'
WORK.mkdir(exist_ok=True)
RATE=48000
TOTAL=34*RATE
tau=math.tau

def time(seconds):
    return np.arange(round(seconds*RATE),dtype=np.float64)/RATE

def smooth(x):
    a=np.clip(x,0.,1.)
    return a*a*(3.-2*a)

def gate(t,start,end,rise,fall):
    return smooth((t-start)/rise)*smooth((end-t)/fall)

def band(x,lo,hi,order=2):
    return signal.sosfilt(signal.butter(order,[lo,hi],btype='bandpass',fs=RATE,output='sos'),x,axis=-1)

def unit(x):
    return x/max(1e-10,np.sqrt(np.mean(x*x)))

def norm(x):
    return x/max(1e-12,np.max(abs(x)))

def rmsdb(x):
    return 10*np.log10(np.mean(np.square(x))+1e-14)

def peakdb(x):
    return 20*np.log10(abs(x).max()+1e-10)

def gain(db):
    return 10**(db/20)

def noise(rng,t,lo,hi):
    return unit(band(rng.normal(size=t.size),lo,hi))

def note(n):
    return 440.*2**((n-69)/12.)

def add(bus,at,x,level=1,pan=0):
    idx=round(at*RATE)
    fr,to=max(0,-idx),min(TOTAL-idx,len(x))
    if fr>=to:return
    if isinstance(pan,np.ndarray):pan=pan[fr:to]
    pan=(pan+1)*np.pi/4
    bus[:,idx+fr:idx+to]+=np.stack((np.cos(pan),np.sin(pan))).reshape(2,-1)*x[fr:to]*level*np.sqrt(2.)

def export(path,x):
    if np.max(abs(x))>=.9999:raise ValueError('Overload in '+str(path))
    write(path,RATE,np.rint(x.T*32767).astype('<i2'))
    print(path.name,'peak %5.2f, rms %5.2f' % (peakdb(x),rmsdb(x)),flush=True)

# The renderer holds selected screens a little longer than others. Parse its
# exact map so no sound trigger is placed by estimating a video timestamp.
timing=(BASE/'production'/'main.mm').read_text().split('constexpr float editClock[][3]={')[1].split('};')[0]
spans=[tuple(map(float,v)) for v in re.findall(r'\{([0-9.]+)f,([0-9.]+)f,([0-9.]+)f\}',timing)]
def sec(at):
    return float(at+sum(length*smooth((at-lo)/(hi-lo)) for lo,hi,length in spans))
assert abs(sec(30.)-34.)<1.e-8
motion=(BASE/'production'/'motion.h').read_text().split('void surface(float t)')[1].split('void raisedUI')[0]
actions=sorted([float(v) for v in re.findall(r'\n    point\([.\d]+f,[.\d]+f,([.\d]+)f,',motion)]
    + [float(x) for x in re.findall(r'F.signals.x=t-([.\d]+)f',motion)])
titles=['Stateless','Tree 5','Ten roots','Follow the hypertree','Path only','Building blocks',
    'FXMSS','Unbalanced','Leaf 3','Hash','Home']
assert len(actions)==len(titles)==11
contacts=np.ceil(np.array([sec(x) for x in actions])*60.-1.e-7).astype(int)
touches=contacts/60.
def empty():
    return np.zeros((2,TOTAL),np.float64)


def click_sound(rng,open_switch=False):
    """An over-centre spring, two plastic contacts and the case of a single mouse."""
    t=time(.123)
    out=np.zeros_like(t)
    f=rng.uniform(.978,1.023)*(1.126 if open_switch else 1.)
    def burst(at,hz,q,amp,slope=.0,theta=0.):
        u=np.maximum(t-at,0.)
        p=tau*hz*f*(u+slope*.00089*(1-np.exp(-u/.00089)))
        out[:]+=amp*np.sin(p+theta)*np.exp(-u/q)*smooth(u/.00011)
    # Tension rises through the switch. The return is lighter, with a higher snap.
    tap1=rng.uniform(.00087,.00153)
    tap2=tap1+rng.uniform(.00113,.00264)
    for dt,scale in [(0.,.42),(tap1,1.),(tap2,.45 if open_switch else .65)]:
        d=np.maximum(t-dt,0)
        ping=(.70*noise(rng,t,1740,7600)+.185*noise(rng,t,6350,12900))
        out+=scale*ping*np.exp(-d/rng.uniform(.00124,.00167))*smooth(d/.000085)
        for freq,amp,q in [(918,.33,.00202),(1626,.375,.00168),(2416,.401,.00142),
                            (3660,.313,.00110),(4993,.214,.00160),(7354,.135,.0013)]:
            burst(dt,freq*rng.uniform(.953,1.051),q,amp*scale,.105,rng.uniform(-1.2,1.2))
    foot=tap2+.00012
    burst(foot,278,.007,.204 if not open_switch else .116,.12)
    burst(foot,469,.0052,.313,.14,.45)
    burst(foot,1195,.0028,.194,.07)
    # A little sound transmitted through the desk, then short early reflections.
    d=np.maximum(t-foot,0)
    out+=noise(rng,t,250,1480)*.25*smooth(d/.0003)*np.exp(-d/.0042)
    out+=noise(rng,t,1350,6600)*.068*smooth(d/.0002)*np.exp(-d/.0089)
    out+=.105*np.roll(out,144)+.059*np.roll(out,269)+.038*np.roll(out,496)
    out=band(out,128,14120)*gate(t,0,.121,.0001,.008)
    return norm(np.tanh(.69*out))

def mouse():
    rng=np.random.default_rng(764923)
    bus=empty()
    # Widths model the thumb to finger movement of a press and release.
    holds=[.096,.075,.103,.074,.066,.092,.081,.071,.102,.089,.082]
    pans=[.163,.047,.004,-.116,.154,.075,.009,-.012,.017,.092,-.117]
    powers=[-.05,-2.,-.35,-1.6,-2.45,-.8,-1.5,-1.15,-.21,0.,-1.95]
    for i,(a,p,press,hold) in enumerate(zip(touches,pans,powers,holds)):
        for up,delay in [(False,0.),(True,hold)]:
            x=click_sound(rng,up)
            amount=gain(-6.5+press-(rng.uniform(3.8,5.8) if up else 0))
            add(bus,a+delay,x,amount,p)
            for dt,k in [(.0034,.067),(.0079,.036),(.0151,.017),(.0253,.011)]:
                add(bus,a+delay+dt,x,amount*k,(-1)**i*.48)
    return bus


def motion_foley():
    """Quiet air around large moves and a soft rolling edge around the grid."""
    bus=empty()
    rng=np.random.default_rng(60078)
    def pass_by(at,lead,tail,level,side,pace=1):
        t=time(lead+tail)
        anim=gate(t,0,lead+tail,lead,tail)
        curve=smooth(t/(lead+tail))
        comb=.79*noise(rng,t,95*pace,275*pace)+.31*noise(rng,t,280*pace,643*pace)
        upper=.124*noise(rng,t,695*pace,1620*pace)+.042*noise(rng,t,2200*pace,7050*pace)
        y=comb+.19*noise(rng,t,150,374)+(1.21-.57*curve)*upper
        y*=anim**1.44
        add(bus,at-lead,y,level,side*(2*curve-1))
        for p in [-1,1]:
            layer=noise(rng,t,174*pace,1275*pace)+.32*noise(rng,t,1840*pace,6390*pace)
            add(bus,at-lead,layer*anim,.112*level,.59*p)
    # Match the large reveals only. Keep smaller interactions nearly dry.
    for args in [
        (1.18,.63,.78,.019,-.51,1.),
        (4.53,.84,.97,.018,.72,1.24),(6.76,.77,.33,.014,-.46,1.34),
        (8.223,.19,.36,.010,.23,1.56),
        (11.22,.64,1.09,.021,-.62,.85),
        (14.976,.268,.38,.012,.33,1.79),(16.57,.37,.43,.011,-.61,1.28),
        (19.21,.658,1.09,.027,.46,.89),(20.554,.65,.55,.017,-.61,1.2),
        (23.39,.86,.822,.014,.71,1.),(27.24,.50,.586,.022,.34,1.5),
        (28.22,.43,.49,.008,-.43,1.27),
        (30.28,.61,.37,.016,-.74,1.21),(31.95,.646,.94,.015,.54,1.07)]:
        pass_by(*args)
    def grain(at,amplitude,pan,ratio,soft):
        t=time(.05)
        q=amplitude*gate(t,0,.047,.0009,.01)
        z=noise(rng,t,806*ratio,2347*ratio)*np.exp(-t*155/soft)
        z+=.53*noise(rng,t,390*ratio,903*ratio)*np.exp(-t*95/soft)
        z+=np.sin(tau*316*ratio*t)*np.exp(-t*174/soft)
        add(bus,at,z*q,1,pan)
    # The rotating keys create a single small rattle which folds into air.
    for i in range(18):
        p=i/17
        grain(18.811+.84*p**.8,.014*np.sin(np.pi*p)**.85,.52*np.cos(5.78*p),.78+.45*p,.84)
    # In the site's matrix each new round fans out from the striped values.
    for i in range(15):
        p=i/14
        grain(sec(19.945+i*.153)+.027,.0054+.0086*np.sin(np.pi*p),-.37+.66*p,1.07+.31*p,.83)
    return bus

def reflections(x,length=.26,pre=.014,gain_r=.094,dark=5639):
    rng=np.random.default_rng(int(41832+1000*length))
    hall=np.zeros_like(x)
    t=time(length)
    for ch in [0,1]:
        ir=noise(rng,t,190,dark)*np.exp(-6.86*t/length)*smooth((t-pre)/(.074*length))
        ir=ir/np.linalg.norm(ir)
        for dt,v in [(.009,.153),(.017,.17),(.023,.091),(.031,.142),(.041,.115),(.076,.124)]:
            ir[round(dt*rng.uniform(.89,1.11)*RATE)]+=v*rng.choice([-1,1])
        hall[ch]=signal.fftconvolve(.63*x[ch]+.37*x[1-ch],ir)[:TOTAL]*gain_r
    return hall


def keys():
    """A small felt keyboard. Recur on the same three tones at the two ends."""
    rng=np.random.default_rng(4351)
    main=empty()
    low=empty()
    def bell(at,n,vel=1.,hold=2.8,pan=0.,soft=0.):
        f=note(n+rng.uniform(-.012,.012))
        t=time(hold)
        attack=.0057+rng.uniform(.0016,.00351)+soft*.012
        decay=.955+.105*soft-.0037*(n-63)
        cents=rng.uniform(2.82,4.27)
        sigma=t+.00019*(1-np.exp(-t*33.0))
        sigma+=.000011*np.sin(t*13.6)-.000017*np.sin(t*7.4)
        bright=1-.36*soft
        arr=[(1.,.728,1.),(2.,.402,.81),(3.,.18,.51),(4.,.129,.41),
             (5.,.039,.22),(6.,.026,.21),(7.,.019,.196),(8.,.009,.169)]
        x=np.zeros_like(t)
        for ratio,amp,life in arr:
            phase=tau*ratio*f*np.sqrt(1+.000157*ratio**2)*sigma
            phi=rng.uniform(-.96,.96)
            detune=tau*f*(2**(cents/1200)-1)*t*ratio
            key=(.526*np.sin(phase+phi)+.262*np.sin(phase+phi+detune)+.212*np.sin(phase+phi-.87*detune))
            key*=np.exp(-t/(decay*life))*amp
            x+=key*(1 if ratio==1 else bright**.7)
        x+=.096*bright*np.sin(tau*f*3.996*sigma)*np.exp(-t/.119)
        x+=.038*np.sin(tau*f*5.991*sigma)*np.exp(-t/.158)
        x+=.037*bright*np.sin(tau*f*5.432*sigma)*np.exp(-t/.043)
        x*=smooth(t/attack)*(.85+.15*np.exp(-t/.12))
        # Felt and wood, close to the microphone.
        hammer=(.183*noise(rng,t,173,584)+.089*noise(rng,t,630,1550)+
                .032*noise(rng,t,1660,4900))*np.exp(-66*t)
        x+=hammer*smooth(t/.0026)*bright
        x*=smooth((hold-t)/min(.54,hold*.57))
        x=np.tanh(x*.973)
        add(main,at,x,.151*vel,pan)
    def root(at,n,hold,v):
        t=time(hold)
        f=note(n)
        phase=tau*f*(t+.000241*(1-np.exp(-29*t)))
        x=.74*np.sin(phase)+.35*np.sin(2*phase+.113)+.133*np.sin(3*phase+.282)+.040*np.sin(4*phase+.3)
        x+=.18*np.sin(1.0021*phase+.27)
        x*=gate(t,0,hold,.146,.78)*np.exp(-t/(hold*.58))
        add(low,at,x,v*.095)
        # Sympathetic strings have a slow attack and no rhythmic pulse.
        for k in [-1,1]:
            y=np.sin(tau*f*2.997*t+k*t*2.)+.33*np.sin(tau*f*2.004*t+.7*k*t)
            y*=gate(t,0,hold,.394,.937)*np.exp(-t/2.08)
            add(low,at+.026,y,.014*v,k*.52)
    for event in [(0,39,3.46,.75),(3.67,44,3.47,.66),(7.32,41,3.32,.46),
                  (10.76,46,3.66,.61),(14.14,43,3.12,.47),
                  (17.51,36,3.78,.78),(20.93,44,3.68,.68),(24.39,41,3.23,.55),
                  (27.56,46,2.46,.55),(29.424,39,4.37,.68)]:
        root(*event)
    for event in [
        (.042,58,.72,2.83,-.21,.51),(.089,67,.846,3.39,.095,.28),
        (.864,70,.64,2.8,.19,.52),(1.725,65,.501,2.43,-.11,.32),
        # A little space opens around the path selector.
        (3.701,60,.57,3.26,-.19,.74),(4.287,63,.645,2.54,.087,.35),
        (5.087,70,.656,2.46,.23,.37),(6.299,67,.482,2.04,-.155,.46),
        (7.466,56,.398,2.86,-.156,.82),(8.413,63,.59,2.25,.147,.65),
        
        # The rise through five layers is carried by three soft tones.
        (10.93,58,.543,2.53,-.215,.55),
        (11.84,65,.463,2.22,.011,.61),
        (12.839,70,.592,2.37,.248,.49),
        # Short rests separate the more closely spaced menu presses.
        (15.48,65,.447,2.53,.13,.75),
        (17.595,63,.419,2.45,-.204,.78),
        (19.233,67,.543,3.105,.14,.792),
        (21.107,60,.599,2.78,-.19,.52),
        (22.965,70,.452,2.075,.211,.63),(24.466,65,.564,2.69,-.088,.51),
        (25.337,60,.394,1.74,-.236,.66),
        (27.415,58,.482,2.45,-.214,.82),(27.824,62,.565,2.423,-.029,.86),
        # A compact cadence at the check mark. Reprise over the closing logo.
        (29.371,67,.614,2.74,.056,.15),(29.576,70,.522,2.77,.177,.23),
        (29.780,75,.35,1.887,-.122,.12),
        (31.446,58,.47,2.54,-.167,.815),(31.508,65,.356,2.08,.106,.71),
        (32.548,63,.515,1.403,-.12,.47),(32.592,70,.30,1.38,.177,.573)]:
        bell(*event)
    return main+low+reflections(main,2.87,.021,.419,4879)+reflections(low,.868,.016,.13,1230)

def sustain():
    """Very quiet, diffuse harmonics under the close, dry keyboard notes.
    The sound blooms and recedes with the diagrams, leaving gaps at the menu."""
    bus=empty()
    rng=np.random.default_rng(16834)
    for st,end,weight,tones in [
        (-.97,4.45,.68,[51,58,65,67]),(3.29,7.89,1.,[51,60,63,70]),
        (6.86,10.97,.37,[53,56,63,65]),(10.05,14.94,.88,[53,58,62,65]),
        (13.61,17.22,.24,[50,55,58,65]),(16.99,21.5,.92,[48,55,63,67]),
        (20.04,24.88,.78,[44,51,60,63]),(23.83,27.88,.67,[53,56,60,63]),
        (26.71,30.42,.70,[46,53,58,65]),(28.56,33.88,.85,[51,58,65,67])]:
        t=time(end-st)
        for i,n in enumerate(tones):
            f=note(n)
            width=rng.uniform(1.12,1.44)
            y=gate(t,0,end-st,width,rng.uniform(1.18,1.71))
            for s in [-1,1]:
                timebase=t+np.sin(tau*rng.uniform(.13,.19)*t)*.00037
                phase=tau*f*(2**(s*rng.uniform(2.8,5.5)/1200))*timebase+rng.random()*tau
                wave=np.sin(phase)+.24*np.sin(2*phase+.83)+.082*np.sin(3*phase+.21)
                wave+=.017*noise(rng,t,420,3190)
                wave*=.88+.122*np.sin(tau*rng.uniform(.21,.34)*t+i)
                add(bus,st,wave*y,weight*[.017,.015,.011,.009][i],s*.69)
    return bus+reflections(bus,2.58,.03,.42,3490)


def render():
    snaps=mouse()
    fx=motion_foley()
    clicks=snaps+reflections(snaps,.234,.006,.087,6395)
    fx=fx+reflections(fx,.661,.009,.19,4932)
    bed=keys()+sustain()
    # Let every press cut through the keys while keeping a natural decay.
    env=np.ones(TOTAL)
    for a in touches:
        n=round((a-.081)*RATE)
        t=time(.371)
        env[n:n+len(t)]-=.115*gate(t,0.,.368,.071,.218)
    def master(y):
        t=time(34)
        x=band(y,40,18500)
        x*=gate(t,0.,34.,.010,.53)
        peak=ndimage.maximum_filter1d(np.max(np.abs(x),axis=0),size=734)
        x*=ndimage.uniform_filter1d(1./np.maximum(1.,peak/.834),size=540)
        return .916*np.tanh(1.10*x)
    print('Press map at 60 fps:',flush=True)
    for label,frame in zip(titles,contacts):
        print(f'{frame:04d}  {frame/60:7.3f}  {label}')
    export(WORK/'mouse.wav',snaps)
    export(WORK/'air.wav',fx)
    export(WORK/'keys.wav',bed)
    export(WORK/'minimal.wav',master(2.79*bed*env+.948*clicks+fx*.844))
    export(WORK/'interface.wav',master(1.34*clicks+fx*1.62))

if __name__=='__main__':
    render()
