"""Bifurcation. A 26-second chamber miniature for SHRINCS Explained.

Render with Python, SciPy and NumPy. All oscillators, grains, bow noise,
the imagined acoustic space and movements in air are synthesized here.
"""
from pathlib import Path
import numpy as np
from scipy import ndimage, signal
from scipy.io.wavfile import write

SR = 48000
N = 26*SR
tau = np.pi*2
rng = np.random.default_rng(452718)
u = rng.uniform
bows, solo, air, foundation, reflections, percussion = np.zeros((6,2,N))


def tvec(seconds):
    return np.arange(int(round(seconds*SR))) / SR


def s(x):
    a = np.clip(x,0,1)
    return a*a*(3.-2.*a)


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
    """A bow with independent vibrato, travel, rosin and size-dependent formants."""
    if at>=26:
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
    t=tvec(end-at+fall)
    hz=pitch(note)
    env=s(t/rise)*s((end-at+fall-t)/fall)
    breath=wind(t,740,3870)*.037+wind(t,3550,8200)*.014
    phi=tau*hz*np.cumsum(1+.00096*drift(t,4.6)+.0024*np.sin(tau*u(4.6,5.7)*t))/SR
    x=np.sin(phi)+.11*np.sin(phi*2+.61)+.045*np.sin(phi*3)+breath
    add(air,at,level*x*env*(.94+.058*drift(t,3)),pan,.58)


def breeze(at,rise,fall,level,side,shine=1):
    # Air moves independently of the motif as the camera passes a branch.
    t=tvec(rise+fall)
    env=s(t/rise)**2*s((rise+fall-t)/fall)**2
    for d in [-1,1]:
        x=wind(t,48,168)+.38*wind(t,169,635)
        x+=shine*(.13*wind(t,681,2230)+.118*wind(t,3240,12100))
        pan=.64*side*(2*s(t/(rise+fall))-1)+d*.34
        add(air,at-rise,x*level*env,pan,.24)


def current(begin,end,notes,count,level,side):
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
    t=tvec(rise+fall)
    for d in [-1,1]:
        x=.45*wind(t,4160,14200)+.17*wind(t,1620,6160)
        for k in range(16):
            x+=u(.059,.119)*np.sin(tau*u(3200,9400)*t+u(-3,3))
        x*=s(t/rise)**2*s((rise+fall-t)/fall)**2
        add(percussion,at-rise,x*gain,.31*pan+.64*d,.39)


def strings():
    # D major. Start on the open fifth and follow the moving bass underneath
    # each path. The common upper strings connect the changes of harmony.
    table=[
        # start, bass, bass level, strings, level
        (-.44,38,.156,[50,57,61,66,69],.023),
        (2.31,37,.125,[52,57,61,64],.021),
        (3.35,35,.117,[50,54,57,62],.019),
        (4.19,31,.152,[50,55,59,66],.022),
        (5.79,40,.127,[47,55,59,62],.020),
        (7.96,33,.149,[52,57,62,64],.023),
        (9.19,38,.153,[50,57,62,66,69],.024),
        (10.47,42,.126,[50,57,61,64],.020),
        (11.75,38,.151,[50,57,62,66,69],.022),
        (12.77,35,.13,[50,54,57,61],.019),
        (14.02,31,.148,[50,55,59,66],.021),
        (16.21,40,.141,[47,55,59,62],.022),
        (17.87,42,.133,[50,57,61,64],.022),
        (18.68,43,.148,[50,55,59,66],.023),
        (19.51,33,.154,[52,57,62,64],.025),
        (20.34,33,.142,[52,57,61,69],.024),
        (21.17,38,.18,[50,57,62,66,69],.029),
        (22.79,31,.122,[50,57,59,64],.019),
        (23.82,38,.134,[50,57,62,66],.020)]
    for i,(at,root,bass,notes,level) in enumerate(table):
        end=table[i+1][0] if i+1<len(table) else 25.14
        if i==14:
            pedal(at,end+.83,root,bass,.24,.34)
        elif i!=15:
            pedal(at,end,root,bass,.24,.32)
        choir(at-.04,end-.08,notes,level,.33,.45)

    # Cello question and violin answer. The melody crosses the stereo field.
    line=[(-.103,62,.071),(.86,57,.072),(1.65,64,.062),
          (2.48,61,.065),(3.52,59,.064),(4.35,55,.063),
          (5.12,57,.059),(5.95,59,.06),(6.79,62,.055),(7.58,64,.053),
          (8.15,69,.048),(8.76,64,.052),(9.33,66,.064),
          (10.12,62,.060),(10.9,64,.058),(11.9,69,.056),
          (12.95,66,.053),(13.48,61,.054),(14.15,59,.058),
          (15.02,57,.053),(15.61,55,.059),(16.35,52,.063),
          (17.18,59,.063),(18.0,61,.062),(18.82,62,.061),
          (19.64,64,.061),(20.46,69,.058),(21.35,74,.06),
          (22.12,69,.052),(22.94,64,.055),(24.0,62,.059)]
    prev=None
    for i,(a,m,v) in enumerate(line):
        b=line[i+1][0] if i+1<len(line) else 25.18
        pan=np.interp(a,[0,3.55,8.13,11.9,14.2,17.18,21.35,24],
                      [0,-.22,-.24,0,.23,.22,.04,0])
        string(a-.109,b-.102,m,v,pan,.24,.21 if i+1<len(line) else .79,True,prev)
        prev=m
    for a,b,n,p in [
        (-.4,.95,78,.24),(.78,2.38,76,-.26),(2.39,3.38,73,.12),
        (3.32,5.39,74,-.39),(5.69,7.82,71,-.21),
        (7.88,9.27,76,.19),(9.14,10.78,78,-.31),(10.43,11.83,76,.26),
        (11.69,12.94,74,-.19),(12.77,14.14,73,.24),
        (14.01,15.61,74,.37),(15.47,16.94,71,-.22),
        (16.97,18.67,76,.26),(18.59,19.61,78,.15),
        (19.43,20.51,81,-.28),(20.21,21.24,85,.31),
        (21.12,22.7,86,-.26),(21.26,22.87,78,.35),
        (22.71,23.79,76,-.17),(23.71,25.11,74,.15)]:
        flute(a,b,n,.028 if n<80 else .021,p,.38,.51)


def mallets():
    # Opening ripples between two sides of a single sustained D.
    timpani(.018,38,.22,1.38)
    strike(.013,62,.173,-.08,2.83,.76)
    strike(.023,81,.094,.22,2.23,.92)
    shimmer(.061,.51,1.69,.017,0)
    strike(.807,69,.105,-.49,1.6,.47)
    strike(1.646,76,.107,.47,1.83,.96)
    strike(2.394,76,.072,-.35,.96,.85,True)
    timpani(2.468,37,.094)
    strike(3.5,59,.099,-.38,1.27,.22)
    # A leaf unfolds. Then fifteen hash rounds and all thirty-two tips.
    strike(4.351,67,.144,-.37,1.94,.82)
    strike(4.386,74,.066,-.17,1.48,.99)
    timpani(4.352,43,.117)
    shimmer(5.451,1.08,.79,.013,-1)
    for i in range(15):
        p=i/14
        n=[52,59,64,67,71,67,64,59,52,59,64,67,71,74,76][i]
        strike(5.95+p*2.07,n,.108-.025*p,-.74+1.32*p,.39,.11)
    for i in range(32):
        p=i/31
        hz=[57,64,69,74,76,81,86,88][i//4]
        strike(8.1+p*.77,hz+u(-.048,.048),.048-.019*p,(1-p)*(-1)**i*.84,.39,.63)
    strike(9.279,69,.085,.15,1.18,.83,True)
    shimmer(9.227,.7,.71,.017,0)
    timpani(9.33,38,.174,1.09)
    strike(9.33,62,.145,-.14,2.12,.83)
    strike(9.344,78,.109,.22,1.99,.94)
    for i,n in enumerate([57,62,64,69]):
        strike(10.1+.436*i,n,.075+i*.005,-.47+.14*i,.99,.29)
    # Crossing the crown. Echo the first gesture from the opposite side.
    strike(11.9,74,.142,.036,1.66,.79)
    timpani(11.903,38,.125)
    strike(12.853,69,.069,.46,.77,.94,True)
    strike(12.95,66,.091,.53,1.45,.34)
    # Ten points of light move across the forest.
    for i,n in enumerate([55,62,67,71,74,79,74,71,67,62]):
        strike(14.15+i/6,n,.105-i*.002,-.71+.158*i,.86,.53)
    strike(16.302,71,.085,.27,.79,.76,True)
    shimmer(16.32,.82,1.21,.015,1)
    timpani(16.35,40,.142,1.05)
    strike(16.35,64,.124,.18,1.95,.72)
    strike(16.37,76,.067,.12,1.47,.94)
    # Each level in the canopy gets its own pitched skin and a single glint.
    for i,(root,n) in enumerate([(40,71),(42,73),(43,74),(45,76),(45,81)]):
        at=17.18+.82*i
        timpani(at,root,.096+.011*i)
        strike(at,n,.094+.009*i,.37-.09*i,1.02+.11*i,.43+.09*i)
        strike(at+.422,n-12,.059,-.28+.07*i,.72,.17)
    shimmer(21.31,1.58,1.66,.023,0)
    strike(21.298,74,.071,.14,1.09,.95,True)
    timpani(21.35,38,.19,1.48)
    strike(21.351,62,.137,-.23,2.51,.69)
    strike(21.366,81,.106,.21,2.22,.91)
    # The two phrases come back together on the wordmark.
    strike(22.11,69,.083,.25,1.46,.38)
    strike(22.973,76,.086,-.24,1.52,.73)
    strike(23.90,69,.051,0,.93,.56,True)
    strike(24.009,74,.123,0,1.95,.86)
    strike(24.023,62,.111,.024,1.92,.48)
    timpani(24.012,38,.109,1.08)


def flight():
    breeze(.065,.24,1.12,.039,1,1.43)
    current(-.57,2.21,[69,74,76,78],63,.011,1)
    breeze(2.97,.77,.64,.051,-1,1.46)
    breeze(4.92,.75,.86,.037,-1,1.69)
    current(4.29,5.94,[67,71,74,78],56,.012,-1)
    breeze(7.93,1.47,.31,.024,1,.97)
    breeze(8.69,.72,.62,.038,1,1.64)
    breeze(9.35,.13,.94,.029,-1,1.09)
    current(8.25,10.12,[69,74,76,81],69,.013,1)
    breeze(11.04,1.02,1.01,.044,1,1.43)
    breeze(12.8,.56,.48,.026,1,1.68)
    breeze(13.53,.65,.77,.048,1,1.19)
    current(13.16,15.87,[66,67,71,74],79,.011,1)
    breeze(16.15,.74,.32,.032,-1,1.88)
    current(15.68,16.89,[67,71,74,76],54,.012,-1)
    for i in range(5):
        breeze(17.18+.82*i,.52,.59,.022+i*.002,.83*(-1)**i,1.33)
    breeze(21.21,1.15,1.22,.049,-1)
    current(20.21,22.89,[69,74,76,78,81],96,.014,1)
    breeze(23.39,.64,.74,.038,1,1.63)
    current(23.12,25.32,[69,74,81],41,.008,-1)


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
    out=1.13*solo+1.42*bows+.90*foundation+1.12*air+1.17*hall+percussion
    # Leave the lowest octave centered. Let the outer desks breathe.
    out+=.23*bp(out-out.mean(axis=0),161,15100)
    out+=.29*signal.sosfiltfilt(signal.butter(1,2890,fs=SR,btype='high',output='sos'),out)
    out=bp(out,30,18600)
    t=tvec(26.)
    out*=s(t/.010)*s((26.-t)/.83)
    # Stereo-linked, light slow compression, then a soft peak ceiling.
    avg=ndimage.uniform_filter1d(np.mean(out*out,axis=0),size=9500)
    out*=np.maximum(1,np.sqrt(np.maximum(avg,0))/.146)**(-.39)
    peak=ndimage.maximum_filter1d(np.max(abs(out),axis=0),size=1371)
    out*=ndimage.uniform_filter1d(1/np.maximum(1,peak*1.44),size=1281)
    out=.735*np.tanh(1.419*out)/np.tanh(1.27/1.44)
    print('time   bows    solo     air    bass    mallet    hall       sum     peak')
    for sec in range(26):
        k=slice(sec*SR,(sec+1)*SR)
        levels=[10*np.log10(1.e-12+np.mean(x[:,k]**2)) for x in [bows,solo,air,foundation,percussion,hall,out]]
        print(f'{sec:02d}  ',*(f'{n:7.1f}' for n in levels),f'{20*np.log10(abs(out[:,k]).max()):7.1f}')
    write(Path(__file__).with_name('score.wav'),SR,np.rint(out.T*32767).astype('<i2'))


if __name__=='__main__':
    strings()
    mallets()
    flight()
    master()
