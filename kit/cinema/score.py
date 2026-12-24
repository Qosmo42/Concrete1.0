"""Generate the Ash Cathedral sound design offline. 48 kHz stereo, no samples required."""
import numpy as np
from scipy.signal import butter,sosfilt
from scipy.io.wavfile import write
from pathlib import Path

def compose(path):
    sr=48000
    rng=np.random.default_rng(438)
    out=np.zeros((sr*10,2))
    def add(start,x,pan=0):
        i=int(start*sr)
        x=x[:len(out)-i]
        out[i:i+len(x)]+=x[:,None]*np.sqrt([.5-pan*.5,.5+pan*.5])
    def band(t,low,high):
        x=sosfilt(butter(3,[low,high],fs=sr,btype='bandpass',output='sos'),rng.normal(size=len(t)))
        return x/(np.std(x)+1e-7)
    def seconds(d):return np.arange(int(sr*d))/sr
    def hit(at,n,vol=1):
        t=seconds(2.7)
        p=2*np.pi*(n*t+2.7*(1-np.exp(-t*23)))
        sound=(np.sin(p)+.27*np.sin(p*2.02)+.18*np.sin(p*3.01))*np.exp(-t*3)
        sound+=.33*band(t,140,590)*np.exp(-t*5)+.21*band(t,600,6000)*np.exp(-t*18)
        add(at,vol*sound*(1-np.exp(-t*680)))
    def sweep(start,d,f,g,v,pan=0):
        t=seconds(d)
        p=2*np.pi*(t*f+(g-f)*t*t/(2*d))
        amp=np.sin(np.pi*t/d)**1.7
        add(start,amp*v*(np.sin(p)+.4*np.sin(1.993*p)+.32*band(t,170,2600)),pan)
    t=seconds(10)
    for k,f in enumerate([36.71,55,73.42,110,146.83,174.61,220.1]):
        amp=np.sin(t*np.pi/10)**.45*(.6+.4*np.cos(t*1.9+k))*np.where((t>4.86)&(t<5.24),.08,1)
        add(0,amp*(np.sin(t*f*6.28318)+np.sin(t*(f+.32)*6.28318))*.097,(-1)**k*.44)
    for z in (0,.58,1.37,2.14,2.36,3.61,4.68,5.25,6.25,6.49,7.95,8.46):
        hit(z,36 if z!=6.25 else 29,1.65 if z in (5.25,6.25) else .48)
    for a in [(1.28,.77,208,41,.18), (1.93,1.1,49,230,.31), (2.5,2.43,70,295,.16), (3.63,1.31,105,690,.16), (4.48,.43,610,60,.19), (5.19,.75,300,42,.32), (5.66,.62,87,467,.28), (7.66,1.2,206,39,.17)]:sweep(*a)
    for at in (1.35,2.38,3.65,6.25,8.45):
        t=seconds(2.8)
        for f in (586,880,1178,1734):
            add(at,.043*np.sin(6.28318*t*f)*(1-np.exp(-t*48))*np.exp(-t*1.87),rng.uniform(-1,1))
    t=seconds(2.78)
    add(5.25,(band(t,57,194)*.21+band(t,570,3100)*.053)*np.minimum(1,t*45)*np.minimum(1,(2.78-t)*4))
    for _ in range(105):
        at=rng.uniform(6.26,8.74)
        t=seconds(.21)
        add(at,band(t,980,8200)*.08*np.exp(-t*40)*np.exp(-(at-6.26)*.7),rng.uniform(-1,1))
    for sec,mul in [(.077,.17),(.154,.13),(.24,.08),(.41,.06)]:
        n=int(sr*sec)
        out[n:]+=out[:-n,::-1]*mul
    out=np.tanh(out*.79)*.92
    out*=np.clip((10-seconds(10))/.75,0,1)[:,None]
    write(str(path),sr,(out*32767).astype('<i2'))
if __name__=='__main__':
    import sys
    compose(Path(sys.argv[1]))
