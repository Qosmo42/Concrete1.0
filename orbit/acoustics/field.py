"""Close microphone synthesis and an orbitable horizontal sound field.

Each contact is mixed through two virtual stereo pairs at right angles. At
runtime the mid channel remains fixed and the two side channels rotate with
the orbit. Distances are in mm. No microphone samples are used.
"""
import os, sys, json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
sys.path[:0]=[str(ROOT/'orbit/tools'),str(ROOT/'triptych/audio')]
import numpy as np
from scipy import signal
from scipy.ndimage import gaussian_filter1d, maximum_filter1d, uniform_filter1d
import soundfile as sf
from archive import BAKE,Archive,MIX,job_path
from mic import fs,Studio,db,unit,sat,smooth,res,bp,times,phase,delta,power,pi

def norm(v):
    return v/max(np.linalg.norm(v),1.e-12)

def strength(a,duration=.066):
    return np.sqrt(np.maximum(0,uniform_filter1d(a*a,max(1,round(duration*fs)),axis=0)))

def eps(x):
    return max(x,1.e-10)

def octave(w):
    f,p=signal.welch(w,fs=fs,nperseg=4096)
    return np.array([np.round(10*np.log10(np.sum(p[(f>=n/np.sqrt(2))&(f<n*np.sqrt(2))])+1.e-18),1) for n in (63,125,250,500,1000,2000,4000,8000,16000)])

# Short FIR for first-order, frequency-dependent time and level differences.
# Center taps are delayed by 12 samples to keep both ears causal at all angles.
def binaural(w,side):
    n=round(abs(side)*fs*.00046)
    v=np.zeros(len(w)+24)
    pol=np.sign(side)*.5
    v[12-n//2:12-n//2+len(w)]+=pol*np.sqrt(1+abs(side))*w
    v[12+n-n//2:12+n-n//2+len(w)]-=pol*np.sqrt(1-abs(side))*w
    return v

class Field(Studio):
    def __init__(self,key,src):
        """src is an equally-spaced clock, including the initial and final poses."""
        super().__init__('can',src)
        self.key=key
        self.events=list(self.events)
        self.rng=np.random.default_rng(55177+sum((i+4)*ord(c) for i,c in enumerate(key)))
        self.u,self.Z=self.rng.uniform,self.rng.standard_normal
        self.direct=np.zeros((self.n,3))
        self.score=None
        self.flights=None
        if os.getenv("SLOW"):
            from clockwork import Clockwork
            self.score=Clockwork(self)
        self.room_ir=self.impulses()
        if self.at('home') is None:
            up=np.flatnonzero((self.x>self.release)&(self.gap>=self.gap[0]-.04))
            if len(up):
                self.home=self.x[up[0]]
                self.events.append(dict(kind='home',t=self.home))
        self.moving=np.interp(self.t,self.x,sat(abs(self.v)/40))
    def emit(self,ts,w,x=0,z=0,*,bus=None,near=1):
        """W (mono), X (left/right difference), Z (front/back difference)."""
        k=round(ts*fs)
        if k+12>=self.n or -k>=len(w)+24:return
        left,right=max(0,-k),min(len(w)+24,self.n-k)
        if bus is None:bus=self.direct
        radius=max(113,np.hypot(x,z)/.79)
        loose=self.flights and self.flights.selected
        if self.score or loose:
            packet=np.zeros((len(w)+24,3));packet[12:-12,0]=w
            for i,p in enumerate((x,z)):
                if abs(p)>.001:packet[:,i+1]=binaural(w,p/radius*near)
            if loose:self.flights.emit(k,packet)
            else:self.score.add(ts,packet)
        a=bus[left+k:k+right]
        lo,hi=max(0,left-12),min(len(w),right-12)
        if hi>lo:a[lo+12-left:hi+12-left,0]+=w[lo:hi]
        for i,p in enumerate((x,z)):
            if abs(p)>.001:a[:,i+1]+=binaural(w,p/radius*near)[left:right]
    def rumble(self,t,g,x,z,hard=.74):
        # Contact force transmitted through the tooling, anvil and mounting bolts.
        l=times(.284);r=np.zeros(len(l))
        for f,a,q in ((74,.24,.042),(116,.43,.05),(167,.18,.035),(256,.25,.045),
                      (309,.15,.024),(463,.12,.038),(716,.098,.019),(943,.07,.023),
                      (1602,.049,.025),(3425,.033,.021),(5097,.025,.008)):
            r+=a*self.u(.74,1.19)*np.sin(2*pi*f*l)*np.exp(-l/q)*(1.-(1-hard)*sat(f/1015))
        self.emit(t,.56*g*r*smooth(l/(.000085+.00072*(1.-hard))),x*.54,z*.54)
    def rasp(self,ts,g,x,z,lo,hi,tau,attack=.00014,**kw):
        t=times(6*tau+attack)
        w=self.noise(lo,hi,len(t))*np.exp(-t/tau)*smooth(t/attack)
        self.emit(ts,g*w,x,z,**kw)
    def impulses(self):
        # Spatially stable early reflections from the bench, safety screens,
        # machine columns and walls, then frequency-dependent scattering.
        rng=np.random.default_rng(671)
        t=times(.649)
        ir=np.zeros((len(t),3))
        for d,g,x,z in ((.49,-.135,.05,.13),(.884,.19,.54,.27),(1.63,.155,-.45,0),
                       (2.81,.138,-.62,-.41),(5.72,-.114,.34,-.5),(8.54,.142,.53,.67),
                       (12.1,.109,-.61,.19),(15.85,.085,-.19,.71),
                       (22.56,-.086,.74,.37),(27.5,.048,.12,-.69),(34.17,.054,-.4,.44)):
            i=round(d/1000*fs)
            ir[i,0]+=g
            for j,p in enumerate((x,z)):
                ir[i-12:i+13,j+1]+=binaural(np.array([g]),p)
        ir=bp(ir,62,9500)
        for ch in range(3):
            for low,high,k,g in ((68,704,.123,.14),(413,3221,.086,.146),(2221,8700,.067,.071),(8104,12652,.042,.034)):
                b=bp(rng.standard_normal(len(t)),low,high)*smooth((t-.008)/.019)*np.exp(-t/k)
                ir[:,ch]+=g*norm(b)*(.59 if ch else 1.)
        return ir
    def machine(self):
        from supply import machine
        return machine(self)
    def transfer(self,source,wet):
        raw=source.copy()
        for j in range(3):
            raw[:,j]+=wet*signal.fftconvolve(self.room_ir[:,j],source[:,0])[:len(source)]
        raw=bp(raw,38,17730)
        raw[:,1:]*=.76
        # A gentle presence lift and bass proximity effect of the close mic.
        raw+=.13*bp(raw,136,374)+.072*bp(raw,2630,7250)
        return raw
    def finish(self,wet=.73,ref=-17.6,drive=True,write=True):
        raw=self.transfer(self.direct,wet)
        if not np.isfinite(raw).all() or not np.any(raw):raise ValueError(self.key)
        env=strength(raw[:,0],.074)
        target=max(np.quantile(env,.946),.41*env.max())
        raw*=db(ref)/eps(target)
        motor=self.machine() if drive else self.blank()
        # Independent actuator bus. An individual foil transient must not
        # punch a conspicuous hole into the pump or the shop ambience.
        radio=np.abs(raw[:,0])+np.linalg.norm(raw[:,1:],axis=1)
        drivepeak=np.max(abs(motor),axis=1)
        worst=radio/np.maximum(.28,.854-drivepeak)
        crest=maximum_filter1d(worst,round(fs*.014),origin=round(fs*.0051))
        hold=1/np.maximum(1.,crest*1.24)**.927
        attack=gaussian_filter1d(hold,fs*.00077)
        relax=signal.lfilter([1-np.exp(-1/(fs*.022))],[1,-np.exp(-1/(fs*.022))],hold-1)+1
        g=np.minimum(attack,.42*relax+.58*attack)
        g*=min(1.09,1./max(1.e-5,max(worst*g)))
        fade=smooth(self.t/.008)*smooth((self.dur-self.t)/.052)
        f=raw*(g*fade)[:,None]; m=motor*fade[:,None]
        if self.flights:
            self.flights.settings=(wet,db(ref)/eps(target)*g*fade)
        if self.score:
            complete=self.direct
            if self.flights:self.direct=self.flights.fixed()
            try:self.score.finish(wet,ref)
            finally:self.direct=complete
        if write and not os.getenv("SLOW_ONLY"):self.save(f,m)
        return f,m
    def save(self,f,m):
        folder=MIX/self.key
        folder.mkdir(exist_ok=True,parents=True)
        stereo=f[:,0,None]+f[:,1,None]*np.array([-1,1])
        full=m+stereo
        for key,a in [('work',stereo),('drive',m),('master',full)]:
            sf.write(folder/(key+'.wav'),a,fs,subtype='PCM_24')
        a=Archive('snd-'+self.key,dict(rate=fs,channels='WXZ/LR',seconds=self.dur))
        if self.flights:f=self.flights.separate(a,f)
        for k,v in [('piece',f),('machine',m)]:
            pcm=np.rint(v.T*32767+self.u(-.5,.5,v.T.shape)+self.u(-.5,.5,v.T.shape)).clip(-32767,32767).astype('<i2')
            a.push(k,pcm)
        a.save()
        metrics=dict(name=self.key,rmsDB=power(full),workDB=power(stereo),machineDB=power(m),
                     peakDB=20*np.log10(max(np.max(abs(full)),.0001)),peakAt=float(np.argmax(abs(full).max(1))/fs),
                     correlation=np.corrcoef(stereo.T)[0,1],octave=octave(stereo.mean(1)).tolist())
        (folder/'stats.json').write_text(json.dumps(metrics,indent=2,default=float))
        print('Work / motor dB %.2f %.2f, crest %.1f at %.3f, correlation %.2f, octave'%(metrics['workDB'],metrics['machineDB'],metrics['peakDB'],metrics['peakAt'],metrics['correlation']),metrics['octave'])
