"""Original 20 second score and clockwork sound design for SHRINCS Explained.
Use Python with NumPy and SciPy. No samples, downloads or plugins.
"""
from pathlib import Path
import numpy as np
from scipy import signal, ndimage
from scipy.io.wavfile import write

R = 48000
DURATION = 20.
N = round(R * DURATION)
rng = np.random.default_rng(574)
tau = 2 * np.pi
music, detail, bass, room, bloom = np.zeros((5, 2, N))


def timeline(seconds):
    return np.arange(round(seconds * R)) / R


def f(note):
    return 440 * 2 ** ((note - 69) / 12)


def smooth(x):
    u = np.clip(x, 0, 1)
    return u*u*(3-2*u)


def sine(n, t, phase=0):
    return np.sin(tau*n*t+phase)


def filter_(x, cut, kind='low', n=2):
    return signal.sosfilt(signal.butter(n, cut, fs=R, btype=kind, output='sos'), x)


def noise(t, lo, hi):
    s = filter_(rng.standard_normal(len(t)), (lo, hi), 'bandpass')
    return s / (1e-6 + np.mean(s**2)**.5)


def put(bus, start, sample, gain, pan=0, space=.2, trail=0.):
    i = round(start * R)
    k = max(0, -i)
    end = min(N, i+len(sample))
    if end <= max(0, i):
        return
    out = slice(max(0,i), end)
    mono = sample[k:k+end-max(0,i)] * gain
    angle = (np.asarray(pan)+1)*tau/8
    if np.ndim(pan):
        angle = angle[k:k+len(mono)]
    stereo = mono * np.array([np.cos(angle), np.sin(angle)]).reshape(2,-1)
    bus[:,out] += stereo
    room[:,out] += space*stereo
    bloom[:,out] += trail*stereo


def felt(start, note, vol, pan=0, sustain=1.3):
    """A muted upright, softer hammer noise with three slightly drifting strings."""
    hz = f(note)
    t = timeline(sustain+.85)
    bend = t + .00012*(1-np.exp(-90*t))
    damp = np.exp(-9*np.maximum(t-sustain, 0))
    for d, offset, level in ((-.0014, -.13, .26), (0, 0, .66), (.0018, .13, .21)):
        x = np.zeros(len(t))
        for h,a in enumerate((1, .50, .29, .12, .058, .030, .032, .012, .009, .008), 1):
            tone = hz * h * (1+d+.000095*(h*h-1))
            x += a * sine(tone, bend, rng.uniform(-.18,.18)) * np.exp(-t*(.97 + hz/1250 + h*h*.087))
        x *= smooth(t/.0035)*damp
        put(music,start,x,vol*level,pan+offset,.2,.43)
    t = timeline(.13)
    x = (.07*noise(t, 680, 2150)+.21*noise(t, 145, 460))*np.exp(-t*56)*smooth(t/.003)
    put(music,start-.002,x,vol,pan,.28,.2)


def bell(start, note, vol, pan=0, length=1., reverse=False, wet=.55):
    """A struck glass plate with high nonharmonic modes and a slowly beating doublet."""
    t = timeline(length)
    hz = f(note)
    x = np.zeros(len(t))
    for ratio,level,rate in ((1.,.73,4.),(1.0026,.32,4.7),(2.001,.25,7),(2.714,.12,15),(4.07,.088,16),(6.82,.12,23),(8.93,.037,37)):
        if ratio*hz<17000:
            x += sine(ratio*hz,t,rng.uniform(-.5,.5))*level*np.exp(-rate*t/length)
    x += noise(t, 1600, 5200)*.071*np.exp(-260*t)
    x *= smooth(t/.001)*smooth((length-t)/.06)
    put(music,start-length if reverse else start,x[::-1] if reverse else x,vol,pan,.34,wet)


def strings(start, length, notes, vol, rise=.48, fade=.92):
    t = timeline(length+fade)
    for i,n in enumerate(notes):
        hz=f(n)
        for pan in (-.84, .84):
            spread = rng.uniform(.0007,.0032)*np.sign(pan)
            drift = rng.uniform(3.4,5.9)
            v = t*(1+spread)+.000126*sine(drift,t,rng.uniform(0,tau))+.0003*sine(.7,t,rng.uniform(0,tau))
            phi = rng.uniform(0,tau)
            x = sum(a*sine(k*hz,v,k*phi) for k,a in enumerate([1,.33,.16,.065,.047,.023,.006],1))
            x *= smooth(t/(rise*rng.uniform(.6,1.15)))*smooth((length+fade-t)/fade)
            x *= .77+.18*sine(.45,t,phi)+.05*sine(2.,t,phi)
            put(music,start,x,vol/(1+.17*i),pan,.22,.53)


def low(start, note, vol=.26, length=1.68):
    t = timeline(length)
    hz = f(note)
    x = (sine(hz,t)+.33*sine(hz*2,t)+.14*sine(3*hz,t)+.09*sine(4*hz,t)+.20*sine(hz*.5,t))
    x *= smooth(t/.03)*smooth((length-t)/.3)*np.exp(-1.25*t)
    put(bass,start,np.tanh(1.12*x),vol,0,.03)


def thump(start, vol, note=38):
    t = timeline(.96)
    phase = f(note)*.5*t + .87*(1.-np.exp(-110*t)) + 1.93*(1.-np.exp(-16*t))
    x = sine(1,phase) + .44*sine(2,phase)*np.exp(-5*t)+.24*sine(3,phase)*np.exp(-12*t)
    x = np.tanh(x*2.2*np.exp(-8*t)) * smooth(t/.002)
    put(bass,start,x,vol,0,.08)


def click(start, vol=.14, pan=0., scale=1., size=1., dry=.3):
    """Sculpt a small key impact from wood, metal and spring modes."""
    t=timeline(.125*size)
    x=np.zeros(len(t))
    for hz, level, rate in ((410,.76,91),(760,.82,152),(1250,.34,105),(2640,.68,77),(3390,.45,214),(5950,.35,259),(7200,.12,128)):
        x += level * sine(hz*scale*rng.uniform(.93,1.07),t)*np.exp(-t*rate/size)
    x += noise(t,2000,8800)*1.1*np.exp(-t*410/size)
    x += noise(t,470,2130)*.45*np.exp(-t*134/size)
    put(detail,start,np.tanh(x*.85)*smooth(t/.00028),vol*1.27,pan,dry,.075)


def latch(start, vol=1., pan=0):
    click(start-.058,vol*.13,pan-.1,1.1,.59)
    click(start-.028,vol*.17,pan-.03,.75,.69)
    click(start,vol*.42,pan,.48,1.8)
    click(start+.011,vol*.23,pan+.08,.91,1.0)
    click(start+.047,vol*.15,pan+.15,1.23,.95)
    click(start+.084,vol*.073,pan+.17,1.4,.59)
    t=timeline(.24)
    x = (noise(t,360,3600)*.41 + sine(172,t))*smooth(t/.005)*np.exp(-28*t)
    put(detail,start,x,vol*.25,pan,.27,.25)


def sweep(at, rise, fall, vol, pan=1., airy=1.):
    """Moving air brushing across the lens, low rumble coupled to a high rush."""
    t=timeline(rise+fall)
    env = smooth(t/rise)**2*smooth((rise+fall-t)/fall)**2
    for w in (-1,1):
        a=noise(t,75,255)
        b=noise(t,380,1340)
        c=noise(t,4300,10200)
        x = env*(a*.9 + b*.34*airy + c*.127*airy*env)
        put(detail,at-rise,x,vol,(.57*smooth(t/(rise+fall))*2-.57)*pan+.375*w,.23,.15)


def room_ir(amount, seconds, onset, size):
    t=timeline(seconds)
    white = rng.standard_normal(len(t))
    x = (filter_(white, 1450)+.4*filter_(white, 5200)*np.exp(-5*t/seconds)+.09*white*np.exp(-10*t/seconds))
    x *= np.exp(-7*t/seconds)*smooth((t-onset)/size)
    for ms,amp in ((15,.12),(37,.1),(50,.07),(71,.08)):
        x[round((onset+ms*rng.uniform(.85,1.09)*.001)*R)] += amp*np.linalg.norm(x)
    return amount*x/np.linalg.norm(x)


def mix():
    dry=music+detail+bass
    sends=np.zeros_like(dry)
    for source, length, onset, size, level in ((room,.48,.009,.012,.39),(bloom,2.65,.032,.081,.26)):
        source=filter_(source,170,'high')
        for i in range(2):
            h=room_ir(level,length,onset,size)
            feed=.75*source[i]+.25*source[1-i]
            sends[i]+=signal.fftconvolve(feed,h)[:N]
    x=dry+sends
    x=filter_(x,29,'high')
    # Keep the low mids clear and let the small resonances carry on a phone.
    low_mid=signal.sosfiltfilt(signal.butter(1,[143,477],fs=R,btype='bandpass',output='sos'), x)
    sheen=signal.sosfiltfilt(signal.butter(1,1850,fs=R,btype='high',output='sos'), x)
    x+=.314*sheen-.172*low_mid
    t=timeline(DURATION)
    x*=smooth(t/.012)*smooth((DURATION-t)/.52)
    # Soft compression and stereo-linked peak control.
    avg=ndimage.uniform_filter1d(np.mean(x**2,axis=0),size=4800)
    comp=np.maximum(1, np.maximum(0,avg)**.5/.13)**(-.46)
    x*=comp
    peak=ndimage.maximum_filter1d(np.abs(x).max(axis=0),size=1153)
    gain=ndimage.uniform_filter1d(1/np.maximum(1.,peak*1.54),size=961)
    x=.86*np.tanh(1.12*x*gain)/np.tanh(1.12/1.54)
    dest=Path(__file__).with_name('score.wav')
    print('Second     Music   Foley    Bass   Space   Master    Peak')
    for i in range(int(DURATION)):
        def db(x):
            return 10*np.log10(1e-10+x)
        values=[db(np.mean(bus[:,i*R:(i+1)*R]**2)) for bus in [music,detail,bass,sends,x]]
        print(f'{i:2}.0    ', *(f'{v:7.2f}' for v in values),f'{db(np.max(np.abs(x[:,i*R:(i+1)*R]))**2):7.2f}')
    write(dest,R,np.rint(x.T*32767).astype('<i2'))


def music_box():
    # A quiet three-note question opens on glass. The same intervals return
    # with a new bass and the two voices answer each other in contrary motion.
    strings(-.73,2.26,[50,57,64,69],.028,.78,.44)
    low(-.09,38,.19,1.57)
    thump(.029,.162,38)
    felt(.032,62,.248,-.17,1.55)
    bell(.047,74,.087,-.27,1.75)
    felt(.338,69,.164,.04,1.14)
    bell(.347,81,.038,.22,1.03)
    felt(.759,76,.146,.23,.77)
    bell(.770,88,.038,.39,.89)
    bell(1.51,69,.109,-.5,1.19,True)
    bell(1.52,76,.068,.54,.83,True)
    # Bass, upper voicing, the moving right hand and two interlocked clocks.
    bars=[
        (1.60,34,[53,57,62,65],[69,65,64],[53,62,69,74, 65,69,77,69]),
        (3.28,38,[53,57,64,67],[69,72,76],[57,64,69,76, 72,69,64,60]),
        (4.96,41,[57,60,67,72],[74,72,69],[60,65,69,72, 79,77,72,69]),
        (6.64,34,[57,62,65,72],[65,69,77],[58,65,69,74, 81,77,74,69]),
        (8.32,36,[55,60,64,67],[67,72,76],[55,60,67,72, 76,79,84,88])]
    for j,(start,root,chord,mel,seq) in enumerate(bars):
        strings(start-.26,1.84,chord,.027+j*.003,.46,.72)
        low(start,root,.215+j*.018,1.87)
        thump(start,.29 if j%3==0 else .228,root)
        if j<4:
            thump(start+1.05,.135,root)
        felt(start,root+12,.192,-.17,1.57)
        for i,n in enumerate(mel):
            at=start+[.011,.626,1.045][i]
            felt(at,n,[.136,.108,.106][i],[.15,-.04,.26][i],1.22)
            if j>1:
                bell(at+.004,n+12,.036,.29,1.12)
        for i,n in enumerate(seq):
            at=start+i*.210+rng.uniform(-.006,.006)
            a=(.069+.007*j)*[1,.63,.77,.68,.91,.56,.74,.57][i]
            bell(at,n,a,-.54+.1*i,.59+.058*j)
            if j>1 and i+2*j>=7:
                bell(at+.105,seq[7-i]+12,.021+.003*j,.57-.08*i,.42)

    # Big change of focus, leave air around the product.
    thump(10.,.41,38)
    low(10.,38,.334,3.10)
    strings(9.83,2.64,[50,57,64,69],.034,.39,1.01)
    for i,n in enumerate([50,57,62,69,76]):
        felt(10.+.009*i,n,.175-i*.016,.17*i-.36,2.4)
    bell(10.02,81,.083,.15,2.85)
    for start,n,gain,pan in [(10.79,74,.112,-.34),(11.23,69,.128,-.23),(11.69,64,.15,.08),(12.28,62,.175,.23)]:
        felt(start,n,gain,pan,1.33)
        bell(start+.01,n+12,.038,-pan,.88)

    # A subtle semitone rub marks failure, then a major third opens out.
    low(13.35,34,.21,2.13)
    strings(13.28,2.09,[53,57,62,64],.028,.4,.84)
    felt(13.35,46,.135,.09,1.77)
    felt(13.367,57,.113,-.13,1.67)
    felt(14.13,65,.13,.139,1.43)
    felt(14.57,64,.12,-.116,1.22)
    felt(14.91,60,.129,-.21,.85)
    low(15.5,33,.183,1.98)
    strings(15.35,1.84,[52,57,62,69],.027,.65,.55)
    for i,n in enumerate([45,52,57,62,64,69,74,76,81,86]):
        start=15.5+i*.19
        bell(start,n,.097-.004*i,.53-i*.113,.8)
        if i%2==0:
            felt(start,n,.138,.12,1.69-i*.117)
    bell(17.35,69,.104,.18,1.6,True)
    bell(17.35,81,.079,-.21,.81,True)
    # Signature. Invert the question and settle on D.
    thump(17.4,.35)
    low(17.4,38,.259,2.54)
    strings(17.28,1.38,[50,57,62,66,76],.034,.37,1.2)
    for i,n in enumerate([50,57,62,66]):
        felt(17.40+i*.014,n,.157-i*.01,-.33+i*.19,1.98)
    for i,(at,n) in enumerate([(17.40,76),(17.702,69),(18.119,74)]):
        felt(at,n,.159,.22-i*.17,1.8)
        bell(at+.005,n,.104,.11-i*.07,2.1)
        bell(at+.008,n+12,.042,.36-i*.22,1.65)


def mechanics():
    # Rack focus and spring tension.
    sweep(.12,.39,.66,.041,-1)
    click(.032,.205,-.3,.69,1.29)
    click(.058,.081,-.24,1.23,.7)
    for i,a in enumerate([.293,.506,.693,.843,.970,1.074,1.158,1.227,1.278,1.317]):
        click(a,.062+.006*i,-.74+i*.088,.87+i*.04,.64)
    sweep(1.485,.68,.115,.071,.7)
    latch(1.60,1.22)
    sweep(1.64,.084,.412,.064,-.7)

    # Fine-grained clockwork accelerando. Alternate two escapements.
    start=2.
    j=0
    while start < 4.5:
        u=(start-2)/2.5
        step=.193*(1-u)**1.52 + .046
        phase=.68*np.sin(u*tau*1.46-1.31)
        v=(1-.53*u)*rng.uniform(.89,1.1)
        click(start,.162*v,phase,.74+.73*u,.91-.29*u)
        click(start+.019,.096*v,phase-.11,1.46-.45*u,.57)
        if j%3==0:
            click(start+step*.5,.102*v,-phase,.55,1.)
        j+=1
        start+=step

    # Gold rings, singing across the frame.
    sweep(3.10,.72,.46,.059,-1)
    for j,n in enumerate([74,77,81,86,88,93,98]):
        at=2.86+j*.207
        p=-.69+j*.23
        bell(at,n,.069-.005*j,p,1.22)
        click(at,.112,p,.85+j*.057,1.1)
    # Sixty-five changing root bits ripple out around the iris.
    for j in range(65):
        u=j/64
        at=4.5+2.6*(u-.036*np.sin(tau*u))+rng.uniform(-.004,.004)
        p=.71*np.cos(2*tau*u)
        size=(.73+.27*np.sin(3*tau*u)**2)*rng.uniform(.82,1.15)
        click(at,.132*size,p,.71+.68*u,.79)
        click(at+.014,.067*size,p,.93+.4*u,.51)
    sweep(4.53,.65,.62,.052,1)
    sweep(6.58,1.05,.81,.096,-1)
    latch(6.64,.72,-.12)
    # Rolling shiver of many small pieces lifting in waves.
    for j in range(1,8):
        at=6.64+j*.42
        for i in range(17):
            u=i/17
            a=at+.4*u+rng.uniform(-.006,.006)
            click(a,.07*(1-.56*u),(.5-u)*1.71*(-1)**j,.75+.23*u+.039*j,.55)
        if j%2==0:
            click(at,.172,.27*(-1)**(j//2),.57,1.19)
    sweep(8.32,1.32,.49,.049,1)
    sweep(9.75,1.75,.25,.109,-1)
    bell(9.89,74,.126,-.19,1.89,True)
    bell(9.93,86,.077,.21,1.27,True)
    sweep(10.02,.122,1.28,.082,1)
    latch(10.,.92,.09)
    # Cursor, tap, and the rebuilt pair diverging.
    sweep(12.81,.61,.21,.032,.95,1.53)
    click(13.,.268,.23,.82,.84)
    click(13.064,.174,.27,1.16,.73)
    click(13.35,.171,-.06,.47,1.33)
    click(13.445,.151,-.11,.39,1.53)
    thump(13.35,.193,34)
    for at,hz in [(13.35,369.994),(13.445,293.66)]:
        t=timeline(.53)
        x=(sine(hz,t)+.24*sine(2*hz,t)+.12*sine(3*hz,t))*smooth(t/.004)*np.exp(-13.8*t)
        put(detail,at,x,.147,.09,.24,.21)

    # Camera lifts out. Finish with a tiny mechanical acknowledgement.
    sweep(15.63,.96,.58,.058,-1)
    sweep(17.17,1.35,.22,.083,1)
    for i in range(12):
        click(15.5+1.67*(i/11)**.68,.088-i*.002,.66-.12*i,1.31-.06*i,.66)
    latch(17.4,.83)
    sweep(17.45,.13,1.07,.043,-.67)
    click(17.70,.081,-.19,.89,.76)
    click(18.12,.124,.06,.67,.81)
    click(18.148,.06,.09,1.24,.5)


if __name__=='__main__':
    music_box()
    mechanics()
    mix()
