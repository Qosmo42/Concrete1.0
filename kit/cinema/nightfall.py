"""Ash Cathedral | Nightfall. Stereo source stems for a ten-second REAPER session."""
from pathlib import Path
import sys
import numpy as np
from scipy.signal import butter,sosfilt,fftconvolve
from scipy.io.wavfile import write,read
from scipy.ndimage import gaussian_filter1d
sr=48000
N=10*sr
rng=np.random.default_rng(719)
pi=2*np.pi
def time(d):return np.arange(int(sr*d))/sr
T=time(10)
def wave(f,t):return np.sin(pi*t*f)
def osc(hz):return np.sin(pi*np.cumsum(hz)/sr)
def noise(t,a,b):
    v=sosfilt(butter(3,[a,b],fs=sr,btype='bandpass',output='sos'),rng.normal(size=len(t)))
    return v/(np.std(v)+1e-6)
def pulse(t,d,a=.02):return (1-np.exp(-t/a))*np.exp(-t/d)
def gate(t,a,b,c,d):return np.interp(t,[a,b,c,d],[0,1,1,0])
def add(at,x,pan=0):
    k=round(at*sr); x=x[:N-k]
    if isinstance(pan,np.ndarray):pan=pan[:len(x)]
    pan=np.clip(pan,-1,1)
    buf[k:k+len(x)]+=x[:,None]*np.sqrt(.5*np.stack(np.broadcast_arrays(1-pan,1+pan),axis=-1))
def room():
    t=time(3.4)
    h=(noise(t,90,2100)+.18*noise(t,640,10000)*np.exp(-t*2))*pulse(t,.49,.031)
    h/=np.linalg.norm(h)
    for f in [.03,.047,.066,.091,.129]:h[int(sr*f*rng.uniform(.83,1.16))]+=.31
    return h
ir=[room(),room()]
buf=np.zeros((N,2))
def finish(name,wet=.15,duck=.085):
    y=buf.copy()
    for ch in (0,1):y[:,ch]+=wet*fftconvolve(buf.mean(axis=1),ir[ch])[:N]
    y=sosfilt(butter(2,25,fs=sr,btype='highpass',output='sos'),y,axis=0)
    y*=((1-(1-duck)*gate(T,4.79,4.977,5.183,5.26))*gate(T,0,.024,9.3,9.997))[:,None]
    y=y/(np.max(np.abs(y))+1e-9)*.8
    assert np.isfinite(y).all() and np.max(np.abs(y))>.01
    write(str(folder/(name+'.wav')),sr,np.int16(y*32767))
    buf.fill(0)
if __name__=='__main__':
    folder=Path(sys.argv[1]);folder.mkdir(exist_ok=True,parents=True)
    rate,score=read(sys.argv[2]);assert rate==sr and score.shape==buf.shape
    buf[:]=score/32768;finish('01 Undertow',.018)
    for side in [-1,1]:
        for f in [90,225,660,1640]:
            w=.59+.28*wave(rng.uniform(.1,.45),T)+.13*wave(rng.uniform(.6,1.7),T)
            add(0,w*noise(T,f,f*2.2)*(90/f)**.59,side*.89)
        add(0,.36*osc(302+4*wave(.54,T)+3*wave(.85,T+side))*(.5+.5*wave(.21,T+side)),side*.8)
    finish('02 Broken windows',.09,.29)
    for k,(f,pan) in enumerate([(73.42,-.4),(110,.2),(146.83,.55),(174.61,-.6),(220,.34),(293.66,-.05)]):
        for j in range(5):
            hz=f*(rng.uniform(.993,1.007)+.004*wave(rng.uniform(4.1,5.6),T)+.013*wave(.57,T)*np.exp(-T))
            a=np.cumsum(hz)*pi/sr+rng.uniform(0,pi)
            y=np.zeros(N)
            for i in range(1,1+int(3100/f)):
                freq=i*f
                v=.55+3.5*np.exp(-((freq-540-155*wave(.177,T)) /115)**2)+2.3*np.exp(-((freq-1050)/195)**2)+1.4*np.exp(-((freq-2470)/350)**2)
                y+=np.sin(i*a)*v/i
            add(0,y*(.7+.3*wave(.42,T+j*.6))*np.interp(T,[0,1.25,2,3,4.79,5.32,6.68,8.42,10],[.22,.4,.12,.63,1,.16,.54,.25,.64]),pan+j*.05)
    finish('03 Choir of ash',.34,.06)
    for start,f,vol,p in [(.04,146.83,1,-.3),(2.19,110,.72,.54),(6.24,73.42,1.13,-.1),(8.46,293.66,.47,.4)]:
        t=time(7)
        for n,u in enumerate([.5,1,1.198,1.505,2,2.514,2.66,3.97,5.48,6.8,9.6]):
            for offset in [0,.9]:
                add(start,vol*wave(f*u+offset,t)*pulse(t,3.6/(u**.86),.005+.015/u)/(1+u*.25),p+rng.uniform(-.32,.32))
    finish('04 Bronze toll',.28)
    for at,pan in [(.07,-1),(.49,1),(2.2,-1),(3.12,1),(3.94,-1),(7.69,.82),(8.38,-.8),(9,.95)]:
        t=time(1.4)
        x=noise(t,315,704)+noise(t,1150,1820)*(.5+.5*wave(4,t))+.31*noise(t,3900,8600)
        add(at,x*np.sin(np.pi*t/1.4)**1.5*(.55+.45*wave(rng.uniform(2,4),t)),pan*(.85-.64*t))
    finish('05 Whispering stone',.2,.24)
    for at,v in [(.76,1),(1.58,.41),(2.32,.73),(3.08,.5),(3.72,.48),(4.26,.7),(4.72,.81),(8.38,.55),(9.13,.29)]:
        for dt,w in [(0,1),(.168,.48)]:
            t=time(.7)
            add(at+dt,v*w*(osc(51+79*np.exp(-t*29))+.21*noise(t,74,164))*pulse(t,.085,.009))
    finish('06 Heart in iron',.038)
    for at,pan,v in [(1.02,.07,1),(1.69,-.38,.6),(2.14,.25,.87),(3.2,-.57,.47),(4.49,-.41,.98),(5.16,.35,.66),(7.92,.21,.79),(8.39,-.26,.9)]:
        t=time(.83)
        add(at,v*(.58*noise(t,220,740)+.17*noise(t,2700,6600))*pulse(t,.114,.019),pan)
        for j in range(4):
            dt=.024*j+rng.uniform(0,.042)
            f=rng.uniform(310,710)
            add(at+dt,v*sum(wave(f*r,t)*pulse(t,.13/r,.0013)/r for r in [1,2.12,3.47,5.26,6.81]),pan)
    finish('07 Plate and chain',.32)
    for at,d,f,end,v in [(1.95,1.63,51,82,1),(3.32,1.51,57,36,.69),(7.67,1.74,67,33,.58)]:
        t=time(d)
        a=pi*np.cumsum(f+(end-f)*t/d+wave(15.5,t)*4+noise(t,8,36)*3)/sr
        x=sum(np.sin(i*a)/i**.8 for i in range(1,22))*(.62+.38*wave(26,t))
        add(at,v*(np.tanh(2.4*x)+.25*noise(t,90,390)+.086*noise(t,450,1400))*np.sin(t*np.pi/d)**.8,.4*wave(.6,t))
    finish('08 The familiar',.21)
    for at,d,v,p in [(1.32,.68,.65,1),(1.98,.62,1,-1),(2.6,2.35,.74,1),(3.42,1.51,.93,-1),(4.1,.83,.93,1),(5.044,.209,.91,-1),(5.44,.82,1,1),(7.54,.72,.68,-1)]:
        t=time(d);q=t/d
        x=(noise(t,105,486)+.28*noise(t,620,2450)+osc(70+460*q**3)*.47)
        add(at,v*x*q**1.4*(1-q)**.27,p*(q*1.78-.89))
    finish('09 Gravity well',.16,.21)
    for k in range(177):
        at=rng.uniform(2.31,8.22)
        t=time(.16)
        add(at,(noise(t,2900,11000)*.45+wave(rng.uniform(750,3200),t))*pulse(t,rng.uniform(.002,.019),.00045)*rng.uniform(.1,.8),rng.uniform(-1,1))
    finish('10 Cinders',.25)
    for at,f,v in [(5.25,47,1),(6.25,36,1.26),(6.44,48,.43),(7.93,39,.52)]:
        t=time(2.6)
        a=osc(f+144*np.exp(-t*26))
        y=1.3*np.tanh(2.6*a)*pulse(t,.36,.0028)+noise(t,55,244)*pulse(t,.26,.004)+.85*noise(t,440,4630)*pulse(t,.036,.0005)
        add(at,v*y)
    finish('11 Rupture',.095)
    t=time(2.86)
    for p in [-1,1]:
        y=noise(t,175,460)+noise(t,500,2180)*.44+.15*noise(t,2930,6200)+.8*osc(96+8*wave(18,t)+57*np.exp(-4*t))
        add(5.245,y*(.79+.21*wave(15.6,t))*gate(t,0,.027,2.52,2.86),p*(.68-.41*wave(.66,t)))
    finish('12 Hellwake',.092)
    for i in range(142):
        t=time(.78);at=6.25+rng.exponential(.55)
        if at>=9.36:continue
        f=np.exp(rng.uniform(4.48,8.04))
        x=(noise(t,f*.65,f*1.35)*.5+wave(f,t)+.47*wave(2.42*f,t))*pulse(t,rng.uniform(.01,.14),.001)
        add(at,x*np.exp(-(at-6.25)*.78),rng.uniform(-1,1))
    finish('13 Shattered halo',.24)
    for at,p in [(0,.39),(2.01,-.46),(5.26,-.39),(6.38,.61),(7.01,-.77),(8.38,.63)]:
        t=time(4)
        add(at,(noise(t,33,99)+.21*noise(t,114,371))*pulse(t,1.22,.19)*(.78+.22*wave(3.2,t)),p)
    finish('14 Distant thunder',.028,.17)

    for at,d,notes,vol in [(0,2.15,[36.71,55,73.42],.57),(1.93,2.98,[36.71,73.42,87.31,110],1),(5.25,1.84,[36.71,55,73.42],.83),(6.24,3.76,[36.71,55,73.42,110],1)]:
        t=time(d)
        for f in notes:
            for pan in [-.54,.54]:
                k=gate(t,0,.035 if at>5 else d*.77,d*.83,d)**.66
                a=pi*np.cumsum(f*(1-.083*np.exp(-t*39)+.003*wave(4.1,t)+rng.uniform(-.004,.004)))/sr
                y=np.tanh(2.1*k*(np.sin(a)+.49*np.sin(2*a)+.32*np.sin(3*a)+.22*np.sin(4*a)+.11*np.sin(7*a))+.025*noise(t,112,1700))
                add(at,vol*k*y,pan)
    finish('15 Cathedral horns',.19)
    for at,d,notes in [(0,2.4,[146.83,220,349.23]),(1.82,3.2,[174.61,293.66,440,466.16]),(5.84,2.31,[110,174.61,293.66]),(7.67,2.33,[146.83,220,293.66])]:
        t=time(d)
        for f in notes:
            for j in range(5):
                hz=f*(rng.uniform(.995,1.005)+.006*wave(rng.uniform(4.45,5.86),t+j)+.0018*noise(t,15,37))
                a=pi*np.cumsum(hz)/sr+rng.uniform(0,pi)
                y=sum(np.sin(h*a)/h**1.21 for h in range(1,10))
                add(at,(y+.058*noise(t,700,3400))*gate(t,0,d*.58,d*.84,d)**.69,(-.86+.43*j))
    finish('16 Bowed lament',.36)
