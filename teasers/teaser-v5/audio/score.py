"""At the glass. A 34-second chamber miniature for SHRINCS Explained.

Render with Python, SciPy and NumPy. All oscillators, grains, bow noise,
the imagined acoustic space and movements in air are synthesized here.
"""
from pathlib import Path
import numpy as np
from scipy import ndimage, signal
from scipy.io.wavfile import write

SR = 48000
N = 34*SR
tau = np.pi*2
rng = np.random.default_rng(452718)
u = rng.uniform
bows, solo, air, foundation, reflections, percussion = np.zeros((6,2,N))


def tvec(seconds):
    return np.arange(int(round(seconds*SR))) / SR


def s(x):
    a = np.clip(x,0,1)
    return a*a*(3.-2.*a)


# Values in camera seconds. Retain pitch and the natural decay of each voice.
spans=[[0.06,0.71,0.18],[0.86,1.83,0.45],[2.09,3.11,0.4],[3.69,5.41,0.08],[5.62,6.62,0.27],[6.69,8.15,0.24],[8.18,8.99,0.23],[9.07,11.38,0.42],[11.5,12.17,0.16],[12.43,13.65,0.21],[13.95,14.56,0.17],[14.68,15.58,0.18],[17.78,19.82,0.08],[22.69,24.67,0.1],[25.1,26.49,0.38],[27.19,27.95,0.1],[28.55,30,0.35]]

def clock(at):
    return at+sum(v*float(s((at-a)/(b-a))) for a,b,v in spans)


def pitch(note):
    return 440*2**((note-69)/12)


def bp(x,lo,hi,order=2):
    return signal.sosfilt(signal.butter(order,[lo,hi],btype='bandpass',
                                        output='sos',fs=SR),x)


def unit(x):
    return x / np.sqrt(np.mean(x*x)+1.e-9)


def wind(t,lo,hi):
    return unit(bp(rng.standard_normal(len(t)),lo,hi))


def drift(t,hz):
    # Smooth fluctuations at the scale of an individual bow stroke.
    n=int(t[-1]*hz)+3
    p=t*hz
    i=p.astype(int)
    a=rng.normal(0,.6,n)
    return a[i]+(a[i+1]-a[i])*s(p-i)


def add(stem,at,x,pan=0,wet=.3):
    start=round(at*SR)
    first=max(0,-start)
    last=min(N-start,len(x))
    if last<=first:
        return
    out=slice(first+start,last+start)
    if np.ndim(pan):
        pan=pan[first:last]
    a=(pan+1.)*tau/8
    pair=np.asarray([np.cos(a),np.sin(a)]).reshape(2,-1)*x[first:last]
    stem[:,out]+=pair
    reflections[:,out]+=wet*pair


def string(at,end,note,level,pan,attack=.36,release=.49,lead=False,from_note=None):
    at,end=clock(at),clock(end)
    """A bow with independent vibrato, travel, rosin and size-dependent formants."""
    if at>=34:
        return
    hz=pitch(note)
    t=tvec(end-at+release)
    body=(.56 if lead else np.interp(note,[40,55,68,78],[.40,.57,.89,1.0]))*u(.966,1.038)
    env=s(t/attack)*s((end+release-at-t)/release)
    pressure=np.clip(.78+.21*drift(t,2.3)+.065*drift(t,11),.41,1.24)
    vibrato=np.sin(tau*(u(4.86,5.89)*t+.083*drift(t,3.3))+u(0,tau))
    cents=(.84+.19*drift(t,3.7))*vibrato*s((t-.041)/.195)*(15 if lead else 10)
    cents+=3.1*drift(t,3.8)+.45*drift(t,35)+rng.normal(0,1.7 if lead else 4.4)
    cents-=u(4,13)*np.exp(-20*t)
    if from_note is not None:
        cents+=(from_note-note)*100*s(1-t/(attack*.96))*.16
    phase=(tau*hz/SR)*np.cumsum(2.**(cents/1200))+u(0,tau)
    wave=np.zeros(len(t))
    sheen=np.zeros(len(t))
    # The moving nulls of the bow, a resonant wooden body and upper bridge hill.
    bowpos=u(.099,.175)
    for k in range(1,min(35,int(8500/hz))+1):
        pos=hz*k/body
        a=(1.0 + .65*np.exp(-((pos-415)/134)**2)+.43*np.exp(-((pos-531)/83)**2)
           +.72*np.exp(-((pos-2190)/610)**2)-.38*np.exp(-((pos-1030)/260)**2))
        a*=abs(np.sinc(k*bowpos*.46))**.47
        a*=u(.79,1.19)/(k**1.03*(1+(hz*k/(5500 if lead else 4100))**2))
        component=a*np.sin(k*phase+u(-.48,.48))
        if k>=4:
            sheen+=component
        else:
            wave+=component
    wave+=sheen*pressure*(.6+.59*env)
    ros=wind(t,1170,5650)*.69+wind(t,336,2320)*.51
    scrape=.065*np.exp(-18*abs(t-attack*.43))+.025
    x=unit(wave)*(.73+.3*pressure)+ros*scrape
    x*=env*level
    add(solo if lead else bows,at,x,pan,.29 if lead else .43)


def choir(at,end,notes,level,attack=.44,release=.62):
    # Paired desks sit across the stereo field.
    for i,note in enumerate(notes):
        for side in [-1,1]:
            string(at+u(-.052,.052),end+u(-.06,.08),note,
                   level*u(.92,1.1)*(.93-.07*i),side*u(.28,.9),
                   attack*u(.81,1.24),release*u(.9,1.13))


def pedal(at,end,note,gain,rise=.21,fall=.47):
    at,end=clock(at),clock(end)
    """An octave pair of contrabass and sine, starting without a transient."""
    t=tvec(end-at+fall)
    hz=pitch(note)
    env=s(t/rise)*s((end-at+fall-t)/fall)
    phase=tau*hz*(t+.00021*np.sin(tau*t*1.48)+.00012*drift(t,2.76))
    x=np.sin(phase)+.38*np.sin(phase*2)+.19*np.sin(phase*3)+.071*np.sin(phase*4)
    x+=.34*np.sin(phase*.5)
    x*=env*gain*(.92+.08*np.exp(-abs(t-rise)/.58))
    add(foundation,at,x,0,.064)


def flute(at,end,note,level,pan=0,rise=.26,fall=.59):
    at,end=clock(at),clock(end)
    t=tvec(end-at+fall)
    hz=pitch(note)
    env=s(t/rise)*s((end-at+fall-t)/fall)
    breath=wind(t,740,3870)*.037+wind(t,3550,8200)*.014
    phi=tau*hz*np.cumsum(1+.00096*drift(t,4.6)+.0024*np.sin(tau*u(4.6,5.7)*t))/SR
    x=np.sin(phi)+.11*np.sin(phi*2+.61)+.045*np.sin(phi*3)+breath
    add(air,at,level*x*env*(.94+.058*drift(t,3)),pan,.58)


def breeze(at,rise,fall,level,side,shine=1):
    at=clock(at)
    # Air moves independently of the motif as the camera passes a branch.
    t=tvec(rise+fall)
    env=s(t/rise)**2*s((rise+fall-t)/fall)**2
    for d in [-1,1]:
        x=wind(t,48,168)+.38*wind(t,169,635)
        x+=shine*(.13*wind(t,681,2230)+.118*wind(t,3240,12100))
        pan=.64*side*(2*s(t/(rise+fall))-1)+d*.34
        add(air,at-rise,x*level*env,pan,.24)


def current(begin,end,notes,count,level,side):
    begin,end=clock(begin),clock(end)
    # A river of tiny overlapping resonances, swept upward in pitch like
    # small bubbles rising. No impact, and no regular subdivisions.
    for _ in range(count):
        p=u(0,1)
        at=begin+p*(end-begin)
        length=u(.086,.39)
        t=tvec(length)
        hz=pitch(rng.choice(notes)+rng.choice([0,12,12,24])+u(-.19,.19))
        phase=hz*tau*(t-u(.00022,.00091)*(1-np.exp(-t*72)))
        x=np.sin(phase)*.66+.18*np.sin(phase*2.003)+.36*wind(t,hz*.7,hz*1.83)
        env=s(t/(length*.17))*s(1-t/length)**3
        gain=level*u(.46,1.14)*np.sin(p*np.pi)
        add(air,at,x*env*gain,(p-.5)*side*1.17+u(-.36,.36),.64)


def strike(at,note,gain,pan=0,ring=1.5,bronze=.68,backwards=False):
    """Interpolate between maple and a small pair of hammered bronze plates."""
    at=clock(at)
    t=tvec(ring)
    hz=pitch(note)
    bend=t+.000034*(1-np.exp(-208*t))
    x=np.zeros(len(t))
    modes=[
        (1, .73, 4.1), (1.0019, .29*bronze, 5.8),
        (2.002, .22+.057*bronze, 6.7), (2.72, .138*bronze, 13),
        (3.019, .13*(1-bronze), 11), (3.997, .118, 17),
        (5.262,.062*bronze,22), (6.86,.043,31), (8.96,.052,39)]
    for r,a,k in modes:
        if hz*r<15400:
            x+=a*np.sin(tau*r*hz*bend+u(-.24,.24))*np.exp(-k*t/ring)
    tap=.077*wind(t,1400,6420)+.19*(1-bronze)*wind(t,290,1120)
    x+=tap*np.exp(-134*t)
    x*=s(t/(.0025+.0015*bronze))*s((ring-t)/min(.072,.25*ring))
    if backwards:
        add(percussion,at-ring,x[::-1]*gain,pan,.64)
    else:
        add(percussion,at,x*gain,pan,.4+bronze*.17)


def timpani(at,note,gain,ring=.87):
    """Soft, felt-covered timpani mallet on a tuned skin."""
    at=clock(at)
    t=tvec(ring)
    hz=pitch(note)
    bend=t+.0032*(1-np.exp(-63*t))
    modes=[(1.,1.,6.),(1.5,.31,8.),(2.,.4,10.),(2.44,.21,15.),(2.98,.13,19.)]
    x=sum(a*np.sin(tau*r*hz*bend)*np.exp(-k*t/ring) for r,a,k in modes)
    x+=.21*wind(t,132,662)*np.exp(-64*t)
    x+=.056*wind(t,958,4210)*np.exp(-108*t)
    x*=s(t/.0042)*s((ring-t)/.11)
    add(percussion,at,gain*x,0,.21)


def shimmer(at,rise,fall,gain,pan):
    """Bowed cymbal swell, mostly air with a few narrow resonances."""
    at=clock(at)
    t=tvec(rise+fall)
    for d in [-1,1]:
        x=.45*wind(t,4160,14200)+.17*wind(t,1620,6160)
        for k in range(16):
            x+=u(.059,.119)*np.sin(tau*u(3200,9400)*t+u(-3,3))
        x*=s(t/rise)**2*s((rise+fall-t)/fall)**2
        add(percussion,at-rise,x*gain,.31*pan+.64*d,.39)


def strings():
    # Suspension at the opening fork, one chord per turn. Leave a pocket
    # in the middle of the tunnel. The second phrase restates the first in inversion.
    harmony=[
        (-.4,38,.163,[50,57,62,64,69],.021),
        (2.31,35,.118,[54,57,61,66],.019),
        (3.25,31,.134,[50,55,59,66],.021),
        (4.91,40,.126,[47,55,59,62],.019),
        (6.29,33,.162,[52,57,62,64],.023),
        (7.34,38,.144,[50,57,62,66],.020),
        (8.27,40,.117,[47,55,59,62],.018),
        (9.18,42,.134,[50,57,61,64],.018),
        (10.10,43,.139,[50,55,59,66],.021),
        (11.02,33,.155,[52,57,62,64],.020),
        (11.93,37,.146,[52,57,61,69],.021),
        (12.87,38,.160,[50,57,62,66,69],.024),
        (14.74,35,.113,[50,54,57,61],.019),
        (15.83,31,.131,[50,55,59,66],.017),
        (17.49,42,.087,[54,57,61,64],.013),
        (19.80,40,.123,[47,55,59,62],.018),
        (21.03,31,.142,[50,55,59,66],.020),
        (22.27,33,.152,[52,57,62,64],.021),
        (23.42,37,.152,[52,57,61,69],.02),
        (24.51,38,.174,[50,57,62,66,69],.024),
        (25.91,43,.134,[50,55,59,66],.02),
        (26.72,33,.124,[52,57,62,64],.017),
        (27.48,38,.146,[50,57,62,66,69],.021)]
    for i,(at,root,bass,notes,level) in enumerate(harmony):
        end=harmony[i+1][0] if i+1<len(harmony) else 28.52
        tail=.80 if i==len(harmony)-1 else .32
        pedal(at-.039,end-.06,root,bass,.21,tail)
        choir(at-.11,end-.109,notes,level,.366,tail+.17)

    line=[
        (-.117,62,.059),(.81,57,.067),(1.62,64,.054),
        (2.39,61,.055),(3.32,59,.048),(4.15,55,.054),
        (4.96,59,.049),(5.66,62,.043),(6.33,64,.054),
        (7.4,62,.052),(8.28,59,.05),(9.19,61,.052),
        (10.1,62,.054),(11.02,64,.056),(11.94,69,.050),
        (12.9,74,.054),(13.79,69,.051),(14.79,66,.049),
        (15.90,59,.048),(16.79,55,.046),(17.56,54,.036),
        (18.82,57,.038),(19.87,59,.045),(20.47,62,.052),
        (21.08,67,.047),(21.7,66,.048),(22.33,64,.052),
        (22.93,62,.051),(23.5,61,.053),(24.04,64,.052),
        (24.55,69,.059),(25.31,66,.047),(25.97,62,.054),
        (26.79,64,.048),(27.51,62,.048)]
    prev=None
    for i,(a,m,v) in enumerate(line):
        b=line[i+1][0] if i+1<len(line) else 28.36
        pan=np.interp(a,[0,3.34,8.29,12.9,14.77,17.64,24.58,27.57],
                      [0,.24,.15,0,-.23,0,.13,0])
        string(a-.12,b-.107,m,v,pan,.248,.228 if i+1<len(line) else .981,True,prev)
        prev=m
    for a,b,n,p in [
        (-.36,.85,78,.23),(.79,2.29,76,-.23),(2.28,3.37,73,.21),
        (3.34,4.86,74,-.24),(4.87,6.28,71,-.21),
        (6.21,7.37,76,.19),(7.26,8.36,78,-.31),(8.24,9.34,76,.26),
        (9.15,10.16,73,-.19),(10.03,11.01,74,.26),(10.93,11.96,76,.23),
        (11.87,12.97,81,-.24),(12.83,13.84,86,.18),(13.77,14.81,81,-.21),
        (14.75,16.02,78,-.22),(15.83,17.6,74,.14),
        (17.52,19.85,73,-.24),(19.91,21.11,71,.16),(21.01,22.23,74,.12),
        (22.20,23.49,76,-.28),(23.38,24.52,81,.25),
        (24.44,25.97,86,-.26),(24.49,25.99,78,.35),
        (25.84,26.78,79,.21),(26.65,27.61,76,-.19),(27.42,28.31,74,.17)]:
        flute(a,b,n,.024 if n<80 else .016,p,.39,.5)


def mallets():
    # The same three tones sign the opening fork and the final mark.
    timpani(.012,38,.210,1.42)
    strike(.017,62,.169,-.10,2.83,.76)
    strike(.025,81,.094,.26,2.23,.92)
    shimmer(.072,.51,1.69,.017,0)
    strike(.805,69,.122,-.48,1.6,.47)
    strike(1.623,76,.117,.46,1.86,.96)
    strike(2.31,76,.072,-.37,.96,.85,True)
    timpani(2.39,35,.099)
    strike(2.40,61,.089,.39,1.15,.18)
    # Music box. Ten staggered pairs: leaf, then root. Arc back to center.
    for i,n in enumerate([55,62,67,71,74,79,74,71,67,62]):
        p=i/9
        strike(3.32+.063*i,n,.078-i*.001,-.75+1.5*p,.71,.28)
        strike(4.075+.063*i,n+12,.056-i*.001,.61-1.22*p,.79,.84)
    strike(4.93,52,.108,.08,1.44,.21)
    for i,n in enumerate([55,59,62,67,71,74,76,79,83,86]):
        strike(5.32+.082*i,n,.066-.0021*i,.63*(-1)**i*(1.-i/10),.59,.52)
    strike(6.274,71,.095,.23,.81,.75,True)
    shimmer(6.32,.82,1.15,.017,1)
    timpani(6.32,33,.152,1.03)
    strike(6.32,64,.137,.12,1.99,.71)
    strike(6.333,76,.061,.12,1.47,.94)
    # The link goes up a layer. First the body, then the top resonance.
    for i,(root,n) in enumerate([(38,69),(40,71),(42,73),(43,74),(45,76)]):
        a=7.413+.915*i
        timpani(a,root,.089+.009*i)
        strike(a+.033,n-12,.087,-.33+.08*i,.83,.17)
        strike(a+.482,n-5,.042,.25*(-1)**i,.53,.12)
        strike(a+.846,n,.092+.008*i,.49-.18*i,1.32,.48+.1*i)
    strike(12.76,81,.072,.13,1.19,.93,True)
    shimmer(12.84,1.34,1.19,.019,-1)
    timpani(12.88,38,.168,1.48)
    strike(12.88,62,.135,-.25,2.33,.69)
    strike(12.894,81,.11,.21,2.22,.93)
    for i,n in enumerate([81,78,76,74,69,66,64,62]):
        strike(13.08+.165*i,n,.062+.002*i,.51-.14*i,.77,.37)
    strike(14.91,66,.115,-.07,1.59,.74)
    strike(15.77,78,.073,.26,.95,.91,True)
    timpani(15.846,31,.124,1.28)
    strike(15.872,59,.091,.05,1.87,.21)
    # Through the barrel. Subtle reverberating tick of passing chain links.
    for i,n in enumerate([55,59,62,67,71,74,78,83,86,83,78,74,71,67,62,59]):
        strike(15.978+.084*i,n,.031+.016*np.sin(i/15*np.pi),.57*np.cos(i*.37),.65,.43)
    strike(17.633,61,.114,.19,1.91,.49)
    strike(18.802,69,.069,-.28,1.31,.21)
    # A faster pulse for the fifteen rounds, then 32 tiny strands in order.
    for i,n in enumerate([52,59,64,67,71,67,64,59,55,62,67,71,74,78,81]):
        p=i/14
        strike(19.932+p*2.29,n,.092-.022*p,-.71+1.22*p,.397,.15)
    for i in range(32):
        p=i/31
        n=[57,64,69,74,76,81,85,88][i//4]
        strike(22.614+p*1.303,n+u(-.053,.053),.047-.016*p,(1-p)*(-1)**i*.85,.44,.68)
    strike(24.46,69,.085,.15,1.18,.83,True)
    shimmer(24.54,.83,1.39,.017,0)
    timpani(24.54,38,.181,1.39)
    strike(24.54,62,.141,-.14,2.77,.81)
    strike(24.557,81,.096,.23,2.32,.96)
    # Let the logo ring. One quiet click when the radio button changes.
    strike(25.27,69,.082,.22,1.28,.37)
    strike(25.956,74,.123,-.17,2.01,.72)
    strike(26.76,76,.084,.20,1.57,.92)
    strike(27.446,69,.048,0,.93,.56,True)
    strike(27.51,74,.112,0,2.37,.83)
    strike(27.518,62,.097,.024,2.29,.48)
    timpani(27.512,38,.113,1.08)
    strike(28.303,81,.056,.25,.52,.27)
    strike(28.31,69,.046,.22,.28,.12)


def flight():
    breeze(.055,.25,1.12,.033,1,1.43)
    current(-.57,2.21,[69,74,76,78],60,.009,1)
    breeze(2.81,.71,.71,.057,1,1.46)
    breeze(3.58,.49,.97,.028,-1,1.65)
    current(3.18,4.83,[67,71,74,78],58,.012,-1)
    breeze(6.17,1.44,.37,.039,1,1.86)
    current(5.17,6.67,[67,71,74,76],61,.012,1)
    breeze(6.951,.62,.84,.054,-1,1.24)
    for i in range(5):
        breeze(7.48+.915*i,.53,.61,.018+i*.0025,.79*(-1)**i,1.28)
    breeze(12.63,.78,.62,.057,-1,1.49)
    current(11.77,13.24,[69,74,76,78,81],63,.0113,-1)
    breeze(13.29,.44,.59,.043,-1,1.38)
    breeze(15.876,1.13,.92,.051,1,1.23)
    current(15.51,17.39,[62,66,67,71,74],104,.013,1)
    breeze(17.29,.83,.61,.047,-1,1.52)
    # Hollow partials of a spinning resonator bloom as we pass through it.
    t=tvec(2.43)
    p=t/2.43
    for i,n in enumerate([43,50,55,59,62,67,71,74]):
        phase=tau*pitch(n)*(t+.007*np.sin(np.pi*p*1.68+.086*i))
        a=s(p/.42)*s((1-p)/.38)
        panning=.75*np.sin(tau*(2.25*p-.54*p*p+i*.38))
        x=(np.sin(phase)+.042*wind(t,440,2390))*a*(.80+.20*np.sin(tau*6.5*p+i))
        add(air,clock(15.34),.039*x*(1-i*.081),panning,.63)
    breeze(20.66,1.32,.86,.037,1,1.49)
    breeze(23.97,1.07,.42,.036,1,1.63)
    current(22.65,24.76,[69,74,76,81],96,.012,1)
    breeze(24.56,.22,.86,.023,-1)
    breeze(25.84,.82,1.53,.04,-1,1.36)
    current(25.2,27.56,[69,74,81],55,.008,-1)


def touch():
    # Short two-part trackpad contacts, grounded in the picture's click times.
    for at,side,force in [(2.36,.31,1.),(5.925,.18,.58),(6.64,.065,.67),
                          (7.94,-.33,.81),(8.58,.42,.5),(12.23,.23,.74),
                          (13.48,.09,.78),(14.32,-.22,.74),(15.51,.11,.9),
                          (23.54,.35,1.),(26.96,-.26,.74)]:
        for dt,ratio,amp in [(0.,1.,.078),(.047,1.25,.037)]:
            t=tvec(.104)
            f=ratio*u(1.,1.058)
            soft=wind(t,521,2400)*.38+wind(t,3400,8100)*.127
            felts=soft*np.exp(-295*t)+sum(
                a*np.sin(tau*t*hz*f)*np.exp(-k*t)
                for hz,a,k in [(226,.69,87),(397,.39,115),(862,.31,169),(1766,.27,203)])
            x=amp*force*felts*s(t/.00066)*s((t[-1]-t)/.015)
            add(percussion,clock(at)+dt,x,side,.15)
    # A resolving high note over the final wordmark.
    strike(29.06,86,.037,.07,.87,.83)


def master():
    # Close early reflections and a broad, dark, diffuse concert room.
    hall=np.zeros_like(reflections)
    for ch in [0,1]:
        src=bp(.74*reflections[ch]+.26*reflections[1-ch],149,10244)
        t=tvec(3.11)
        x=wind(t,115,8300)
        ir=(.52*bp(x,180,1590)+.092*x*np.exp(-1.5*t))*s((t-.027)/.064)*np.exp(-2.65*t)
        ir=ir/np.linalg.norm(ir)
        for ms in [13,21,26,29,34,45,53,56,71,77]:
            ir[round((ms+u(-1.9,1.9))*.001*SR)]+=u(.078,.152)*rng.choice([-1,1])
        hall[ch]=.426*signal.fftconvolve(src,ir)[:N]
    out=.939*solo+1.26*bows+.91*foundation+1.14*air+1.25*hall+1.14*percussion
    # Leave the lowest octave centered. Let the outer desks breathe.
    out+=.23*bp(out-out.mean(axis=0),161,15100)
    out+=.29*signal.sosfiltfilt(signal.butter(1,2890,fs=SR,btype='high',output='sos'),out)
    out=bp(out,30,18600)
    t=tvec(34.)
    out*=s(t/.010)*s((34.-t)/1.03)
    # Stereo-linked, light slow compression, then a soft peak ceiling.
    avg=ndimage.uniform_filter1d(np.mean(out*out,axis=0),size=9500)
    out*=np.maximum(1,np.sqrt(np.maximum(avg,0))/.146)**(-.39)
    peak=ndimage.maximum_filter1d(np.max(abs(out),axis=0),size=1371)
    out*=ndimage.uniform_filter1d(1/np.maximum(1,peak*1.44),size=1281)
    out=.735*np.tanh(1.419*out)/np.tanh(1.27/1.44)
    print('time   bows    solo     air    bass    mallet    hall       sum     peak')
    for sec in range(34):
        k=slice(sec*SR,(sec+1)*SR)
        levels=[10*np.log10(1.e-12+np.mean(x[:,k]**2)) for x in [bows,solo,air,foundation,percussion,hall,out]]
        print(f'{sec:02d}  ',*(f'{n:7.1f}' for n in levels),f'{20*np.log10(abs(out[:,k]).max()):7.1f}')
    write(Path(__file__).with_name('score.wav'),SR,np.rint(out.T*32767).astype('<i2'))


if __name__=='__main__':
    strings()
    mallets()
    flight()
    touch()
    master()
