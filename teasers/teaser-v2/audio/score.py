"""Canopy. A 20-second chamber miniature for SHRINCS Explained.

Render with Python, SciPy and NumPy. All oscillators, grains, bow noise,
the imagined acoustic space and movements in air are synthesized here.
"""
from pathlib import Path
import numpy as np
from scipy import ndimage, signal
from scipy.io.wavfile import write

SR = 48000
N = 20*SR
tau = np.pi*2
rng = np.random.default_rng(7142026)
u = rng.uniform
bows, solo, air, foundation, reflections = np.zeros((5,2,N))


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
    if at>=20:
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


def strings():
    # Rising out of the forest. The first bow is already in motion.
    for a,b,n,v in [
        (-.43,1.71,42,.122),(1.69,3.98,44,.125),
        (4.02,5.98,33,.16),(5.98,7.88,37,.17),
        (7.88,9.69,35,.162),(9.76,11.48,37,.124),
        (11.49,12.93,33,.14),(12.91,14.19,35,.157),
        (14.16,16.99,40,.198),(17.01,19.19,40,.13)]:
        pedal(a,b,n,v,.27,.64)
    for a,b,notes,v in [
        (-.53,1.69,[49,57,61,64],.020),
        (1.61,3.96,[47,52,59,64],.023),
        (3.94,5.93,[52,59,61,68],.025),
        (5.89,7.80,[49,56,59,64],.024),
        (7.79,8.94,[54,59,64,71],.027),
        (8.9,9.73,[52,59,68,76],.022),
        (9.76,11.47,[49,56,59,64],.021),
        (11.39,12.86,[52,57,61,64],.022),
        (12.82,14.19,[54,59,63,66],.024),
        (14.12,16.84,[47,56,59,66,71],.028),
        (16.83,19.0,[52,56,59,64],.019)]:
        choir(a,b,notes,v)
    # One long cello phrase, then pass its line to the upper desks.
    score=[
        (-.11,52,.076),(1.01,57,.075),(1.93,59,.068),(3.04,64,.069),
        (4.24,61,.078),(5.16,64,.065),(6.14,66,.073),(7.11,68,.064),
        (8.09,71,.059),(9.00,76,.048),(10.08,71,.047),
        (10.75,68,.051),(11.38,66,.055),(11.98,64,.052),
        (12.53,61,.056),(13.13,59,.061),(13.78,54,.066),
        (14.4,52,.079),(15.74,59,.063),(17.19,64,.052)]
    prev=None
    for i,(a,m,v) in enumerate(score):
        b=score[i+1][0] if i+1<len(score) else 19.0
        pan=np.interp(a,[0,4.3,9,11,14.5,17.3],[-.19,-.04,.22,.03,-.16,0])
        string(a-.098,b-.088,m,v,pan,.244 if i else .27,
               .21 if i+1<len(score) else .82,True,prev)
        prev=m
    flute(-.42,1.46,73,.024,-.42,.87)
    flute(1.33,3.98,71,.033,.24,.61)
    flute(2.86,4.78,76,.032,.43,.51)
    flute(4.04,5.90,73,.031,-.32,.55)
    flute(5.8,7.5,76,.038,.37,.45)
    flute(7.36,8.57,78,.037,.19,.55)
    flute(8.41,9.73,80,.038,-.26,.58)
    flute(9.05,10.31,83,.021,.31,.57)
    flute(10.14,11.78,76,.037,.48,.53)
    flute(11.38,12.97,73,.031,-.31,.63)
    flute(12.79,14.41,71,.032,.29,.57)
    flute(14.17,16.43,76,.045,-.41,.57,.9)
    flute(14.24,16.75,80,.022,.41,.79,1.3)
    flute(16.86,18.86,71,.031,-.045,.65,1.0)


def forest():
    breeze(.082,.37,1.08,.037,-1,1.47)
    breeze(2.12,1.07,.72,.024,1,1.47)
    breeze(4.19,1.32,1.16,.051,-1)
    current(-.86,4.87,[71,73,76,78],97,.013,1)
    for i,at in enumerate([4.36,5.31,6.25,7.21,8.23]):
        breeze(at,.64,.68,.021+.003*i,(-1)**i,1.32)
    current(4.65,9.43,[71,73,76,78,80],124,.014,-1)
    breeze(9.09,1.38,.73,.054,1)
    breeze(9.93,.53,.56,.033,-1,2.8)
    current(9.02,10.96,[76,80,83],91,.014,1)
    for i,at in enumerate([10.13,10.79,11.39,11.98,12.54,13.15,13.78]):
        breeze(at,.53,.61,.023+i*.002,.83*(-1)**i,1.27)
    current(10.34,14.45,[68,71,73,76,78],126,.013,-1)
    breeze(14.43,1.13,1.82,.061,-1)
    current(13.94,17.39,[71,76,78,80],89,.014,1)
    breeze(17.19,1.27,1.49,.034,1,1.57)
    current(16.36,19.41,[71,76,83],44,.009,-1)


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
    out=1.13*solo+1.42*bows+.90*foundation+1.12*air+1.17*hall
    # Leave the lowest octave centered. Let the outer desks breathe.
    out+=.23*bp(out-out.mean(axis=0),161,15100)
    out+=.29*signal.sosfiltfilt(signal.butter(1,2890,fs=SR,btype='high',output='sos'),out)
    out=bp(out,30,18600)
    t=tvec(20.)
    out*=s(t/.035)*s((20.-t)/1.03)
    # Stereo-linked, light slow compression, then a soft peak ceiling.
    avg=ndimage.uniform_filter1d(np.mean(out*out,axis=0),size=9500)
    out*=np.maximum(1,np.sqrt(np.maximum(avg,0))/.146)**(-.39)
    peak=ndimage.maximum_filter1d(np.max(abs(out),axis=0),size=1371)
    out*=ndimage.uniform_filter1d(1/np.maximum(1,peak*1.44),size=1281)
    out=.838*np.tanh(1.02*out)/np.tanh(1.02/1.44)
    print('time   bows    solo     air    bass    hall       sum     peak')
    for sec in range(20):
        k=slice(sec*SR,(sec+1)*SR)
        levels=[10*np.log10(1.e-12+np.mean(x[:,k]**2)) for x in [bows,solo,air,foundation,hall,out]]
        print(f'{sec:02d}  ',*(f'{n:7.1f}' for n in levels),f'{20*np.log10(abs(out[:,k]).max()):7.1f}')
    write(Path(__file__).with_name('score.wav'),SR,np.rint(out.T*32767).astype('<i2'))


if __name__=='__main__':
    strings()
    forest()
    master()
