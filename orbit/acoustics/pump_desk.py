"""Experimental AB and upgrade of an already-rendered drive.
Preserve the original spatial material and all detached streams."""
from supply import *
from unpack import unpack,DATA
from archive import MIX,TRAY
BASE=BAKE/'build'/'takes'
def setup(key):
    m,d=unpack(key,BASE)
    c=d['clock'].reshape(-1,4)
    stages=[dict(t=t,gap=g,force=w) for t,g,w,u in c]
    events=list(m.get('events',[]))
    if not any(p['kind']=='release' for p in events):
        a=c[:,1].argmin()
        b=np.flatnonzero(c[a:,1]>c[a,1]+.002)
        if len(b):
            events.extend([dict(kind='bottom',t=c[a,0]),dict(kind='release',t=c[a+b[0],0])])
    return Field(key,dict(frames=stages,fps=round((len(c)-1)/c[-1,0]),events=events))
def preview(key,version):
    s=setup(key)
    x=machine(s)
    w,r=sf.read(MIX/key/'work.wav')
    assert r==fs and abs(len(x)-len(w))<8,(len(x),len(w))
    folder=BAKE/'studies'/('mix'+version)/'mix'/key
    folder.mkdir(exist_ok=True,parents=True)
    for k,v in [('master',w+x),('drive',x)]:sf.write(folder/(k+'.wav'),v,fs,subtype='PCM_24')
    bins=np.quantile(strength(x[:,0],.084),[.15,.5,.75,.97])
    print(key,'drive',round(power(x),2),'shape',np.round(20*np.log10(bins+1e-8),2),'peak',np.max(abs(x)),'work',round(power(w),1))

import io,copy
from clockwork import Clockwork
from scipy.ndimage import minimum_filter1d
def supply(s,n,x):
    s.n=n;s.dur=n/fs;s.t=np.arange(n)/fs
    proposed=machine(s)*(smooth(s.t/.008)*smooth((s.dur-s.t)/.052))[:,None]
    peak=np.abs(x[:,0])+np.linalg.norm(x[:,1:],axis=1)
    allowance=np.maximum(0.,.862-peak)
    gain=np.minimum(1.,allowance/np.maximum(1.e-10,np.max(abs(proposed),axis=1)))
    if gain.min()<1.:
        envelope=minimum_filter1d(gain,1153)
        proposed*=np.minimum(gain,inertia(envelope,.0015))[:,None]
    return proposed
def revoice(key):
    assert TRAY and not os.getenv("SLOW")
    # The already rendered signal is read in its original W X Z layout,
    # untouched by any stereo downmix or dithering.
    s=setup(key)
    meta,a=unpack('snd-'+key,BASE)
    assert meta['rate']==fs
    x=a['piece'].T/32768.
    n=len(x)
    assert abs(n-s.n)<8,(key,n,s.n)
    st=a.get('flights')
    for _,j,p,b,gain in meta.get('sideHits',[]):
        x[j:j+b]+=st[p:p+3*b].reshape(3,b).T*(gain/32768.)
    y=supply(s,n,x)
    out=Archive('snd-'+key,meta)
    for name,b in a.items():
        if name=='machine':
            b=np.rint(y.T*32767).astype('<i2')
        out.push(name,b)
    out.save()
    folder=MIX/key
    folder.mkdir(exist_ok=True,parents=True)
    stereo=x[:,0,None]+x[:,1,None]*np.array([-1.,1.])
    full=stereo+y
    for tag,b in [('work',stereo),('drive',y),('master',full)]:sf.write(folder/(tag+'.wav'),b,fs,subtype='PCM_24')
    metrics=dict(name=key,rmsDB=power(full),workDB=power(stereo),machineDB=power(y),
        peakDB=20*np.log10(np.max(abs(full))),peakAt=float(np.argmax(abs(full).max(1))/fs),
        correlation=np.corrcoef(stereo.T)[0,1],octave=octave(stereo.mean(1)).tolist())
    (folder/'stats.json').write_text(json.dumps(metrics,indent=2))
    print(key,'dB',np.round([power(stereo),power(y),metrics['peakDB']],2))
    rates=Clockwork.__new__(Clockwork)
    rates.archive=Archive('rates-'+key,dict(fs=fs,variants=[]))
    meta,b=unpack('rates-'+key,BASE)
    for v in meta['variants']:
        ratio=v['ratio']
        q=copy.copy(s)
        q.x=s.x*ratio;q.fps=s.fps/ratio
        q.events=[dict(e,t=e['t']*ratio)for e in s.events]
        q.home*=ratio;q.release*=ratio;q.contact*=ratio
        a,hz=sf.read(io.BytesIO(b[v['key']].tobytes()),dtype='int16')
        assert hz==fs and a.shape==(v['length'],5)
        # Reconstruct exact spatial PCM in Clockwork.save, removing its
        # deterministic final dither before quantizing. Calibrate on output.
        pcm=a[:,:3]
        f=pcm/32768.
        y=supply(q,len(pcm),f)
        rng=np.random.default_rng(4777+int(ratio*10))
        dither=(rng.uniform(-.5,.5,a.shape)+rng.uniform(-.5,.5,a.shape))[:,:3]
        rates.save(q,(pcm-dither)/32767.,y,ratio)
        test,rate=sf.read(io.BytesIO(rates.archive.chunks[-2]),dtype='int16')
        assert rate==fs and np.array_equal(pcm,test[:,:3])
    rates.archive.save()
if __name__=='__main__':
    if sys.argv[1]=='master':
        for key in sys.argv[2:]:revoice(key)
    else:
        for key in sys.argv[2:]:preview(key,sys.argv[1])
