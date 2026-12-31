"""Dry sources and a virtual stereo pair shared by all three experiments."""
import numpy as np
from scipy import signal as sig
from scipy.ndimage import gaussian_filter1d, maximum_filter1d, uniform_filter1d
from pathlib import Path
import json, soundfile as sf
from functools import lru_cache

fs = 48000
pi = np.pi
root = Path(__file__).resolve().parents[2]
def unit(x):
    return x / max(1e-12,np.sqrt(np.mean(x*x)))
def db(x):
    return 10.**(x/20)
def sat(x):
    return np.clip(x,0,1)
def smooth(x):
    x=sat(x)
    return x*x*(3-2*x)
def times(d):
    return np.arange(int(np.ceil(d*fs)))/fs
def phase(freq):
    return np.cumsum(freq)*(2*pi/fs)
def power(x):
    return 10*np.log10(np.mean(x*x)+1e-16)
@lru_cache(maxsize=128)
def filt(lo,hi,n=2):
    return sig.butter(n,(lo,hi),'bandpass',fs=fs,output='sos')
def bp(w,lo,hi,n=2):
    return sig.sosfilt(filt(lo,hi,n),w,axis=0)
def res(w,f,q):
    return sig.lfilter(*sig.iirpeak(f,q,fs=fs),w,axis=0)
def delta(x):
    return np.diff(x,prepend=x[0])
def mono(x):
    return np.mean(x,axis=1)

class Studio:
    def __init__(self,case,src):
        self.case=case
        self.fps=src['fps']
        self.frames=src['frames']
        self.events=src['events']
        self.contacts=src.get('contacts',[])
        self.dur=len(self.frames)/self.fps
        self.t=np.arange(round(self.dur*fs))/fs
        self.n=len(self.t)
        self.x=np.arange(len(self.frames))/self.fps
        self.gap=self.read('gap')
        self.force=self.read('force')
        self.load=np.sqrt(sat(self.force/max(1,max(self.force))))
        self.v=-np.gradient(self.gap)*self.fps
        self.rng=np.random.default_rng({'can':1937,'melon':52,'band':2713}[case])
        self.u=self.rng.uniform
        self.Z=self.rng.standard_normal
        self.contact=self.at('contact',self.x[np.argmax(self.force>1)])
        self.home=self.at('home',self.dur)
        self.release=self.at('release',self.x[np.argmax(self.v<-6)] or self.dur)
        self.ir=self.space()
    def at(self,key,default=None):
        return next((a['t'] for a in self.events if a['kind']==key),default)
    def read(self,k,default=0.):
        return np.array([f.get(k,default) or 0. for f in self.frames],float)
    def trace(self,a,blur=.38):
        if isinstance(a,str):a=self.read(a)
        if blur:a=gaussian_filter1d(a,blur)
        return np.interp(self.t,self.x,a)
    def blank(self):
        return np.zeros((self.n,2))
    def noise(self,lo,hi,n=None):
        return unit(bp(self.Z(n or self.n),lo,hi))
    def place(self,bus,t,wave,pan=0.,z=0.):
        # A 17 cm pair. Near-field position changes level and interaural delay.
        p=np.clip(pan,-.84,.84)
        for ear in (0,1):
            x=p*(1-2*ear)
            k=round(t*fs+fs*.00049*max(0,x))
            l=max(0,-k);r=min(len(wave),self.n-k)
            if r>l:bus[l+k:r+k,ear]+=wave[l:r]*np.sqrt(1-x)*np.clip(416/(max(200,416-z)),.6,1.36)
    def dust(self,bus,t,level,pan,lo,hi,tau,on=.0004,z=0):
        x=times(5.4*tau+on)
        wave=self.noise(lo,hi,len(x))*np.exp(-x/tau)*smooth(x/on)
        self.place(bus,t,wave*level,pan,z)
    def plate(self,bus,t,gain,pan,metal=1.):
        # Coupled bed, hub and housing. Excitation bandwidth changes with contact hardness.
        x=times(.289)
        pulse=np.zeros_like(x)
        for f,d,a in ((89,.039,.205),(153,.054,.28),(263,.047,.16),(592,.031,.123),
                      (765,.028,.087),(1487,.026,.085),(2119,.016,.049),(4174,.016,.054),(6671,.012,.027)):
            s=1-.8*(1-metal)*min(f/800,1)
            pulse+=s*a*np.sin(2*pi*f*x)*np.exp(-x/d)*self.u(.52,1.16)
        self.place(bus,t,gain*pulse*smooth(x/.00031),pan*.49)
    def space(self):
        # Short fixed image paths plus a frequency-dependent diffuse tail.
        # A fixed seed keeps the machine in one workshop across the three takes.
        rng=np.random.default_rng(91)
        x=times(.59);ir=np.zeros((len(x),2,2))
        for ch in range(2):
            for a,b,d,g in ((.74,.93,.08,.24),(1.56,1.27,-.07,.18),(3.86,4.14,.19,.162),
                            (7.94,7.57,-.08,-.135),(11.42,11.14,.19,.116),(13.56,13.47,.51,.105),
                            (18.22,18.55,-.11,.082),(24.71,24.39,.32,.067),(36.1,36.44,.2,.045)):
                k=round((a if ch==0 else b)*.001*fs)
                ir[k,ch,ch]+=g*(1-d)
                ir[k,1-ch,ch]+=g*d
            for i in range(2):
                ir[:,i,ch]=bp(ir[:,i,ch],69,8400)
                for lo,hi,d,a in ((126,1430,.098,.219),(1120,6227,.071,.166),(5698,11840,.047,.064)):
                    tail=bp(rng.standard_normal(len(x)),lo,hi)*smooth((x-.011)/.015)*np.exp(-x/d)
                    ir[:,i,ch]+=a*tail/np.linalg.norm(tail)*(.84 if ch==i else .52)
        return ir
    def room(self,w,wet):
        y=w.copy()
        for j in range(2):
            for i in range(2):y[:,j]+=sig.fftconvolve(self.ir[:,i,j],w[:,i])[:self.n]*wet
        return y

    def pump(self):
        t=self.t
        x=self.blank()
        v=self.trace(self.v,.71)
        F=self.trace(self.load,.85)
        down=sat(v/34)
        up=sat(-v/67)
        open_flow=sat(down+up)
        fall=smooth((t-self.home+.023)/.129)
        switch=smooth((t-.018)/.074)*(1-.88*fall)
        # Pump idles while flow changes. Ripple phase follows displacement,
        # with slip, changing load, and low rate irregularities of the shaft.
        omega=phase((24.66-.37*F-.16*open_flow+.053*self.noise(1.4,7.1))*(.653+.347*smooth(t/.16)))
        g=omega+.014*np.sin(2*omega)+.0057*np.sin(7*omega)
        valve=.4+.6*((1.+np.sin(g*9))*.5)**5
        flow=(1+.071*self.noise(2.3,14.5)+.12*np.sin(omega))
        excite=self.noise(78,1971)*(.84+.26*F+.39*open_flow)*flow*(.68+.48*valve)
        body=np.zeros(self.n)
        for f,q,a in ((83,4,.42),(112,7,.58),(159,5,.328),(197,8,.21),(314,7,.291),
                      (458,12,.291),(676,14,.157),(937,9,.132),(1488,8,.075)):
            body+=a*unit(res(excite,f,q))
        body+=.31*np.sin(2*pi*100*t+.5)+.096*np.sin(2*pi*200*t-.41)
        for j,a in ((2,.115),(3,.105),(4,.167),(6,.189),(9,.36),(18,.132),(27,.072),(36,.029)):
            body+=a*np.cos(j*g+self.u(-pi,pi))*flow*(1+.18*F+.224*self.noise(.9,24))
        spool=self.noise(388,3388)*(.17*open_flow+.142*F)+self.noise(1620,8432)*(.064*open_flow+.12*up)
        body=body*(.37+.32*down+.27*up+.31*F)+spool
        self.place(x,0,body*switch,-.13)
        self.place(x,0,unit(res(excite,267,4.1))*.23*switch,.25)
        for j in range(2):
            x[:,j]+=.057*self.noise(98,1634)+.028*self.noise(710,6891)
        # Start, direction changes and unloading. A pilot followed by a seat impact.
        def clack(t,a):
            for d,k in ((0,.46),(.0167,1.),(.0245,.33)):
                self.plate(x,t+d,a*k*5.,-.29)
                self.dust(x,t+d,a*k*2.27,-.26,540,8840,.0041)
                self.dust(x,t+d,a*k*1.79,-.26,125,1720,.0061)
            self.dust(x,t+.016,a*.58,-.26,466,4510,.036,.006)
        clack(.019,1.11)
        self.plate(x,self.contact,4.2,.02,.26)
        self.dust(x,self.contact,1.93,.012,76,571,.0121,.0016)
        for e in self.events:
            k=e['kind'];ts=e['t']
            if k=='release':
                clack(ts,.91)
                self.dust(x,ts,.64,.236,677,6822,.105,.023)
            if k in ('bottom','home','relief','valve'):
                clack(ts,1.4 if k=='bottom' else .87)
                self.dust(x,ts,2.11,.031,71,535,.018,.0023)
        return self.room(bp(x,46,13300),1.03)

    def render(self,material,dst):
        # Separate near and mid-field sources. Common gain for stem-sum null test.
        motor=self.pump()
        d=motor*db(-31-power(motor))
        # Window interpolated friction and air noise at the first physical touch.
        material=material*smooth((self.t-self.contact)/.00035)[:,None]
        f=bp(self.room(material,{'melon':.78,'band':.48,'can':.59}[self.case]),41,16200)
        if not np.isfinite(f).all() or not np.any(f):raise ValueError("invalid material field")
        # Short active RMS reference, not a global transient normalization.
        level=np.sqrt(np.maximum(0,uniform_filter1d(np.mean(f*f,axis=1),int(.094*fs))))
        ref=np.quantile(level,.923)
        if ref<=1.e-9:ref=max(level)
        f*=db({'can':-18.9,'melon':-20.8,'band':-17.3}[self.case])/ref
        fade=smooth(self.t/.009)*smooth((self.dur-self.t)/.049)
        # Smooth peak control with 1.7 ms look-ahead and longer release.
        raw=np.maximum.reduce([abs(d),abs(f),abs(f+d)]).max(axis=1)
        crest=maximum_filter1d(raw,round(fs*.036),origin=round(fs*.015))
        gain=1/np.maximum(1,crest/.544)**.712
        gain=gaussian_filter1d(gain,fs*.00114)
        gain=np.minimum(1,gain)*fade
        gain*=min(1.035,.838/max(raw*gain))
        d*=gain[:,None];f*=gain[:,None]
        for name,pcm in (('scene',f+d),('fruit',f),('drive',d)):
            sf.write(dst/(name+'.wav'),pcm,fs,subtype='PCM_24')
            print(name,'seconds %.4f, peak %.1f dBFS, peak t %.3f, rms %.1f dBFS, stereo corr %.2f'%
                  (self.dur,20*np.log10(abs(pcm).max()),np.argmax(abs(pcm).max(axis=1))/fs,power(pcm),np.corrcoef(pcm.T)[0,1]))
