"""Small material jobs share a millimetre press, a pressure clock, event capture
and local binary archives. Objects own their own constitutive/geometry models."""
from archive import *
from scipy.ndimage import gaussian_filter1d
import math
pi=np.pi
def clamp(a):
    return np.clip(a,0.,1.)
def smooth(a):
    a=clamp(a)
    return a*a*(3-2*a)
def linear_ramp(a,edge=.119):
    """Nearly constant travel with finite acceleration at the endpoints."""
    t=clamp(a)
    return (np.where(t<edge,.5*t*t/edge,np.where(t>1-edge,1.-edge-.5*(1.-t)**2/edge,t-.5*edge)))/(1.-edge)
def keyframe(t,keys,ease=.135):
    value=np.full_like(t,keys[0][1],dtype=float)
    for (a,y),(b,z) in zip(keys,keys[1:]):
        value+=(z-y)*linear_ramp((t-a)/(b-a),ease)
    return value
class Job:
    def __init__(self,id,seed,H,down=3.46,approach=.47,hold=.32,up=.96,pause=.41,clearance=23,fps=120):
        self.id=id;self.seed=seed;self.key=id+'-'+str(seed)
        self.rng=np.random.default_rng(87611+seed*343+sum(ord(c) for c in id))
        self.u=self.rng.uniform
        self.folder=JOBS/id/str(seed)
        self.folder.mkdir(exist_ok=True,parents=True)
        self.fps=fps
        self.h=H;self.top=H+clearance
        self.contact=round(approach*fps)/fps
        self.bottom=self.contact+round(down*fps)/fps
        self.release=self.bottom+round(hold*fps)/fps
        self.home=self.release+round(up*fps)/fps
        self.t=np.arange(round((self.home+pause)*fps)+1)/fps
        self.n=len(self.t)
        self.stroke=(self.t-self.contact)/(self.bottom-self.contact)
        self.progress=linear_ramp(self.stroke,.089)
        self.unload=linear_ramp((self.t-self.release)/(self.home-self.release),.15)
        self.gap=np.full(self.n,float(self.h))
        self.down=self.t<self.contact
        # Match the slow contact drift without a pose jump at handover.
        self.gap+=clearance*(1-linear_ramp(self.t/self.contact,.206))
        self.F=np.zeros(self.n)
        self.work=None
        self.cues=[];self.events=[];self.free=[];self.fields={}
        for t,k in [(self.contact,'contact'),(self.bottom,'bottom'),(self.release,'release'),(self.home,'home')]:self.event(t,k)
        self.meta=dict(id=id,seed=seed,cues=self.cues,events=[],free=self.free,model='curve')
        self.pack=Archive(self.key,self.meta)
    def event(self,t,k,x=0.,z=0.,gain=1.,**kw):
        self.events.append(dict(t=float(t),kind=k,x=float(x),z=float(z),gain=float(gain),**kw))
    def cue(self,t,label,duration=0):
        self.cues.append(dict(t=round(float(t),6),label=label))
        if duration:self.free.append([float(t),float(t+duration)])
    def at(self,y):
        return int(np.argmin(np.abs(self.t-float(y))))
    def reached(self,fraction):
        return self.t[np.argmax(self.progress>=fraction)]
    def clamp_gap(self,lower):
        self.gap-=(self.h-lower)*self.progress
        self.gap+=(self.top-lower)*self.unload
    def extra(self,**kw):self.fields.update(kw)
    def push(self,*args,**kw):self.pack.push(*args,**kw)
    def finish(self,report=None):
        assert self.gap.shape==self.F.shape==self.t.shape
        assert self.gap.min()>0 and self.gap.max()<=self.top+.021
        assert np.isfinite(self.F+self.gap).all() and self.F.min()>=-.0001
        peak=np.maximum.accumulate(self.F)
        assert 0<peak[-1]<=200001,peak[-1]
        if self.work is None:self.work=np.cumsum(-np.diff(self.gap,prepend=self.top)*.5*(self.F+np.roll(self.F,1))*.001)
        self.events.sort(key=lambda e:e['t']);self.cues.sort(key=lambda c:c['t'])
        self.meta['events']=[e for e in self.events if e['kind'] in ('contact','bottom','release','home','valve','relief')]
        self.meta['peakTime']=float(self.t[np.argmax(self.F)])
        frames=[dict(t=float(t),gap=float(self.gap[i]),force=float(self.F[i]),energy=float(self.work[i]),peak=float(peak[i]),
                     **{k:float(v[i]) for k,v in self.fields.items()}) for i,t in enumerate(self.t)]
        track(self.pack,frames)
        record=dict(fps=self.fps,frames=frames,events=self.events,cues=self.cues)
        (self.folder/'track.json').write_text(json.dumps(record,ensure_ascii=False,allow_nan=False,default=float))
        if report is not None:(self.folder/'validation.json').write_text(json.dumps(report,default=float,indent=2,ensure_ascii=False))
        print(self.key,self.n,'gap %.2f, peak %.0f N, %.2f J, %d acoustic events'%(self.gap.min(),peak[-1],self.work[-1],len(self.events)))
        self.pack.save()
