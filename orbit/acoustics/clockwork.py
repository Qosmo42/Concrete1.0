"""Re-synthesize a slow action on a new timebase before effects are mixed.
Impulse arrivals follow their original simulation times. Their early decay,
impact shape and radiation are kept local in time. Continuous, irregular
textures are reconstructed from the time-varying spatial power spectrum.
"""
import copy,io
from field import *

def texture(x,ratio,length,rng,res=1024):
    if np.max(abs(x))<1.e-9:return np.zeros((length,3))
    hop=res//4
    starts=np.arange(0,length+hop,hop)
    n=np.arange(0,len(x)+hop,hop)
    k=np.minimum(len(n)-1,np.rint(starts/hop/ratio).astype('i'))
    pad=np.pad(x,((res//2,res),(0,0)))
    frames=np.lib.stride_tricks.sliding_window_view(pad,res,axis=0)[::hop][:len(n)]
    window=np.hanning(res+1)[:-1]
    from scipy.fft import rfft,irfft
    spec=rfft((frames*window).astype('f'))
    total=np.sum(abs(spec)**2,axis=1)
    # Preserve local spectral colour without adding a periodic phase or
    # slowing the modulation all the way down to discrete low tones.
    smooth=gaussian_filter1d(gaussian_filter1d(total,1.31,axis=1),2.22,axis=0)
    w=np.minimum(4.,np.sqrt((smooth+1.e-10)/(total+1.e-10)))
    spec*=w[:,None]
    out=np.zeros((length+3*res,3))
    for start in range(0,len(k),96):
        idx=k[start:start+96]
        angle=rng.uniform(-pi,pi,(len(idx),1,res//2+1))
        tape=spec[idx]*np.exp(1j*angle).astype('complex64')
        blocks=irfft(tape)*window*.96
        for pos,block in zip(starts[start:],blocks):
            out[pos:pos+res]+=block.T
    return out[res//2:res//2+length].copy()

class Clockwork:
    def __init__(self,s):
        self.s=s
        self.ratios=[float(v)for v in os.environ.get('SLOW','1.5,2.5,4').split(',')]
        self.bed=np.zeros_like(s.direct)
        self.dry=np.zeros_like(s.direct)
        self.tracks=[np.zeros((round(r*s.n),3))for r in self.ratios]
        self.count=[0,0]
        self.label=None
        self.gain={}
        self.archive=Archive('rates-'+s.key,dict(fs=fs,variants=[]))
    def add(self,t,packet):
        # Long friction, fizz and streaming beds are statistical. The other
        # arrivals are individual events, even if other layers coincide.
        k=int(np.round(t*fs))
        def put(buf,j,level=1.):
            a=max(-j,0);b=min(len(packet),len(buf)-j)
            if b>a:buf[a+j:b+j]+=packet[a:b]*level
        if self.label:packet*=self.gain.get(self.label,1.)
        put(self.dry,k)
        if len(packet)>fs*.461:
            self.count[1]+=1
            put(self.bed,k)
            return
        self.count[0]+=1
        for ratio,buf in zip(self.ratios,self.tracks):
            put(buf,round(t*fs*ratio))
    def finish(self,wet,ref):
        src=self.s
        print('Reclocking',src.key,'events, beds',self.count,flush=True)
        rng=np.random.default_rng(sum((i+5)*ord(c)for i,c in enumerate(src.key))+3274)
        for ratio,w in zip(self.ratios,self.tracks):
            s=copy.copy(src);s.score=None;s.flights=None
            s.direct=w
            s.n=len(w);s.t=np.arange(s.n)/fs
            s.dur=s.n/fs;s.x=src.x*ratio;s.fps=src.fps/ratio
            s.home*=ratio;s.contact*=ratio;s.release*=ratio
            s.events=[dict(e,t=e['t']*ratio)for e in src.events]
            sustain=texture(self.bed,ratio,s.n,rng)
            # Power in dense small events falls as they are separated in time.
            w+=sustain*ratio**(-.31)
            # Transfer the programme EQ (screening, proximity, etc.) which
            # is normally applied by the material after the individual hits.
            if not np.allclose(src.direct,self.dry,rtol=.001,atol=.00001):
                f,P=signal.welch(self.dry[:,0],fs,nperseg=2048)
                _,Q=signal.welch(src.direct[:,0],fs,nperseg=2048)
                gain=np.clip(np.sqrt((Q+1.e-18)/(P+1.e-18)),.114,3.85)
                g=gaussian_filter1d(gain,3)
                eq=signal.firwin2(211,f,g,fs=fs)
                w[:]=signal.fftconvolve(w,eq[:,None],mode='same',axes=0)
            # Use stochastic programme envelope as a bounded slow guide,
            # leaving each impulse and natural decay intact.
            target=strength(src.direct[:,0],.052)
            r1=np.interp(s.t,s.x, np.interp(src.x,src.t,target))
            measured=strength(w[:,0],.052*ratio)
            floor=.009*eps(np.max(target))
            gain=((r1+floor)/(measured+floor)).clip(.362,2.16)
            w*=gain[:,None]**.67
            s.direct*=smooth((s.t-self.s.contact*ratio+.00014)/.000149)[:,None]
            fx,mech=s.finish(wet=wet*1.04,ref=ref-.4,write=False)
            self.save(s,fx,mech,ratio)
            self.tracks[self.ratios.index(ratio)]=None
        if not os.getenv('SLOW_PREVIEW'):self.archive.save()
    def save(self,s,fx,mech,ratio):
        folder=MIX.parent/'reclock'/s.key
        folder.mkdir(parents=True,exist_ok=True)
        desc='%02d'%round(10*ratio)
        raw=fx[:,0,None]+fx[:,1,None]*np.array([-1,1])+mech*.88
        sf.write(folder/(desc+'.wav'),raw,fs,subtype='PCM_24')
        peak=np.max(np.abs(fx[:,0,None]+mech),axis=1)+np.linalg.norm(fx[:,1:],axis=1)
        if np.max(peak)>.865 or not np.isfinite(raw).all():raise ValueError(s.key)
        track=np.column_stack([fx,mech])
        rng=np.random.default_rng(4777+int(ratio*10))
        # Preserve 48 kHz PCM16 exactly after packet decoding. Include
        # sparse calibration values so the viewer can detect a channel
        # reorder or a lossy surround-to-stereo downmix by the decoder.
        pcm=np.rint(track*32767+rng.uniform(-.5,.5,track.shape)+rng.uniform(-.5,.5,track.shape)).astype('<i2')
        buf=io.BytesIO()
        sf.write(buf,pcm,fs,format='FLAC',subtype='PCM_16')
        n=len(pcm)
        slots=[int(j)for j in np.linspace(0,n-1,39)]
        self.archive.meta['variants'].append(dict(ratio=ratio,key='x'+desc,length=n,slots=slots,
           calibration=pcm[slots].T.tolist(),crest=float(peak.max()),rms=power(raw)))
        self.archive.push('x'+desc,np.frombuffer(buf.getbuffer(),dtype='u1'))
        buf.seek(0)
        check,rate=sf.read(buf,dtype='int16')
        assert rate==fs and np.array_equal(check,pcm)
        print(s.key,ratio,'rms, peak, at',power(raw),abs(raw).max(),abs(raw).max(1).argmax()/fs/ratio,flush=True)
