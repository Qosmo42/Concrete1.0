"""Variable pitch compression springs. Unit of length mm. A quadrature
segment stores torsional compliance, closing pitch and wire centre line.
Force and changing active length share the same constrained solution.
"""
from process import *
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d as blur
from scipy.spatial import cKDTree

class Winding:
    def __init__(self,seed):
        self.seed=seed
        self.cone=cone=seed==48
        if cone:
            self.d=7.62;self.core=7.56
            self.start=66.68;self.tip=16.04
            self.turns=5.575
            self.angle=-1.306
            self.hand=-1
            self.grind=self.d*.498
            self.tool=27.82
        else:
            self.d=9.68;self.core=9.31
            self.start=34.56;self.tip=34.56
            self.turns=7.61
            self.angle=-1.774
            self.hand=1
            self.grind=self.d*.126
            self.tool=52.9
        self.n=int(round(self.turns*208))
        self.u=w=np.linspace(0,self.turns,self.n+1)
        self.step=step=self.turns/self.n
        self.angle0=self.angle+self.hand*2*pi*w
        self.frac=q=w/self.turns
        self.r=R=self.start+(self.tip-self.start)*q+.087*np.sin(self.angle0*2.006+.34)+.054*np.sin(self.angle0*3.92-.41)
        if not cone:R+=.26*np.cos(q*4.8+1.1)+.233*np.sin(11*q)
        self.x=.17*q+.137*np.sin(q*7.3-.73)
        self.z=-.42*q-.112*np.sin(q*9.57)
        self.t=t=.5*(w[:-1]+w[1:])
        self.rad=r=(R[:-1]+R[1:])*.5
        G=79400.
        self.k=G*self.core**4/(64*r**3)
        if not cone:
            # Pitch on each active course, with squared, ground ends.
            q=(0,.72,.906,1.211,1.836,2.295,2.783,3.444,3.843,4.179,4.775,5.653,6.245,6.571,6.87,7.61)
            p=(0,0,2.89,4.31,5.92,8.54,9.99,14.7,15.36,17.39,17.88,20.25,20.53,20.02,0,0)
            slack=PchipInterpolator(q,p)(t)
            # Lead correction for the common normal of adjacent helices.
            self.closed=self.d/np.sqrt(1.-(self.d/(2*pi*r))**2)+.046
        else:
            # Radial clearance allows every winding to go to the table.
            # Both tails are set down against their respective tools.
            slack=(44.93*(r/self.start)**1.46+1.04)*smooth((t-.58)/.227)*smooth((self.turns-t-.603)/.213)
            self.closed=np.zeros_like(t)
        slack*=1.+.0036*np.cos(t*8.34)+.0064*np.sin(t*5.662+.17)
        self.maximum=self.k*slack
        self.slack=slack;self.rest=self.closed+slack
        self.F=float(np.max(self.maximum))
        self.minimum=float(2*self.grind+step*self.closed.sum())
        self.height=float(self.minimum+step*slack.sum())
        self.travel=self.height-self.minimum
        self.length0=np.linalg.norm(np.diff(np.stack((self.x+R*np.sin(self.angle0),self.z+R*np.cos(self.angle0)),axis=-1),axis=0),axis=1)
        self.wire=np.hypot(self.length0,self.rest*self.step)
        self.dist=np.r_[0,self.wire.cumsum()]
        self.mass=self.dist[-1]*self.core**2*pi*.25*7.78e-6
        # Each element contributes its compliance only until it closes.
        descending=np.unique(self.maximum)[::-1]
        self.loads=np.sort(np.unique(np.r_[np.linspace(0,self.F,1025),descending]))
        self.delta=np.minimum(self.slack,self.loads[:,None]/self.k)
        self.drop=self.delta.sum(1)*step
        self.energy=.0005*np.sum(self.k*self.delta*self.delta,axis=1)*step
        self.delta=None
    def evaluate(self,gap):
        gap=np.atleast_1d(gap)
        force=np.interp(self.height-gap,self.drop,self.loads)
        change=force[:,None]/self.k
        drop=np.minimum(change,self.slack)
        inc=self.rest-drop
        active=change<self.slack
        compliance=np.sum(active/self.k,axis=1)*self.step
        return force,inc,compliance
    def shape(self,gap):
        force,pitch,compliance=self.evaluate(gap)
        closed=clamp((self.height-np.atleast_1d(gap))/self.travel)
        # A narrow redistribution preserves overall height while easing
        # the change in curvature at the moving front of resting turns.
        pitch=blur(pitch,5.51,axis=1,mode='reflect')
        y=np.empty((len(pitch),self.n+1))
        y[:,0]=self.grind
        y[:,1:]=self.grind+pitch.cumsum(1)*self.step
        D=(self.rest**2-pitch**2)/(4*pi*pi)
        R=self.r+blur(np.pad(D/np.maximum(1,2*self.rad),((0,0),(0,1)),mode='edge'),12,axis=1)
        q=self.frac
        bow=np.sin(q*pi)*np.sin((closed[:,None]**.94)*pi*.945)
        if self.cone:bow*=.126
        x=self.x+bow*(1.276+.237*np.sin(4*pi*q))
        z=self.z+bow*(-.775+.615*np.sin(2*pi*q+.771))
        # Restore the developed length along the complete neutral axis.
        # The helical radius and the angle swept per segment both vary.
        theta=np.broadcast_to(self.angle0,x.shape).copy()
        for _ in range(5):
            a=x+R*np.sin(theta)
            b=z+R*np.cos(theta)
            da=np.diff(a,axis=1);db=np.diff(b,axis=1)
            length=np.sqrt(da*da+db*db+(pitch*self.step)**2)
            tangent=(da*np.cos(theta[:,1:])-db*np.sin(theta[:,1:]))*R[:,1:]/length
            theta[:,1:]+=np.cumsum((self.wire-length)/tangent,axis=1)
        return np.stack((x+R*np.sin(theta),y,z+R*np.cos(theta)),axis=-1)
    def load(self,depth):
        return np.interp(depth,self.drop,self.loads)

def clearance(curve,d):
    # Actual neighbouring turns, not just the nodes one revolution away.
    pairs=cKDTree(curve).query_pairs(2.21*d,output_type='ndarray')
    i,j=pairs[pairs[:,1]-pairs[:,0]>95].T
    if not len(i):return 1.21*d
    return np.min(np.linalg.norm(curve[i]-curve[j],axis=1))-d

def make(seed):
    r=Winding(seed)
    c=Job('coil',seed,r.height,down=3.797 if r.cone else 3.263,approach=.52,hold=.37,up=1.708 if r.cone else 1.487,pause=.473,fps=240,clearance=24.72)
    c.clamp_gap(r.minimum)
    c.F,pitch,cf=r.evaluate(c.gap)
    # A few percent of the strain energy is dissipated at the ground
    # ends and in the line of closing coils, with additional pinning for
    # a conical winding sliding across a flat table.
    depth=clamp((r.height-c.gap)/r.travel)
    stroke=r.height-c.gap
    loss=(.047 if r.cone else .061)*np.sin(pi*depth)**.6
    c.F*=np.where(c.t>=c.release,1-loss,1.)
    c.F=np.maximum(0.,c.F)
    # Unloading cannot return more energy than was stored.
    c.work=np.cumsum(-np.diff(c.gap,prepend=c.top)*.5*(c.F+np.roll(c.F,1))*.001)
    c.work=np.maximum(c.work,0.)
    safe=np.maximum(1e-9,cf)
    live=np.where(cf>.000071,1./safe,0.)
    active=np.sum((pitch-r.closed)>1.e-5,axis=1)*r.step
    c.extra(length=active,stiffness=live,elastic=np.interp(stroke,r.drop,r.energy))
    # Describe starts of new contact as a progression along the actual
    # material. Locate the events with respect to the lower contact plane.
    arc=r.t
    inc=blur(pitch,5.51,axis=1,mode='reflect')
    y=np.concatenate([np.zeros((len(inc),1)),np.cumsum(inc*r.step,axis=1)],axis=1)
    if r.cone:
        engagement=y[:,1:]
        ids=np.where(engagement[0]>.041)[0]
    else:
        turns=round(1/r.step)
        engagement=y[:,turns:]-y[:,:-turns]-np.sum(r.closed[:turns])*r.step
        ids=np.where(engagement[0]>.069)[0]
    a=0;last=0
    events=[]
    for i in ids:
        k=int(np.argmax(engagement[:,i]<=.033))
        if not k:continue
        u=r.t[i];phi=r.angle0[i];radius=r.r[i]
        j=len(c.F)-int(np.argmax(engagement[::-1,i]<=.033))
        if i-a>=8 or abs(k-last)>6 or i==ids[-1]:
            a=i;last=k
            for t,tag in [(k,'land'),(j,'clear')]:
                t=min(t,len(c.t)-1)
                v=abs(engagement[t,i]-engagement[max(0,t-6),i])*c.fps/6
                c.event(c.t[t],tag,radius*np.sin(phi),radius*np.cos(phi),gain=.076+.185*min(v/17,1),s=float(u),rad=float(radius),rate=v)
            events.append([u,k,j])
    hits=[]
    for u,k,j in events:
        if r.cone and u<.774:continue
        if hits and (k-hits[-1][1]<c.fps*.19 or u-hits[-1][0]<.636):continue
        if k>c.at(c.bottom)-41:continue
        hits.append((u,k,j))
    c.cue(c.contact,'压头接触')
    for i,(u,k,j) in enumerate(hits):
        if c.cues and k/c.fps-c.cues[-1]['t']<.49:continue
        c.cue(c.t[k],('外圈着地' if i==0 else '逐圈套叠') if r.cone else ('密圈接触' if i==0 else '逐圈并紧'))
    c.cue(c.bottom,'完全套平' if r.cone else '压至并紧')
    c.cue(c.release+.033,'开始回弹')
    depart=int(np.where((c.t>c.release)&(c.gap>=r.height))[0][0])
    c.event(c.t[depart],'separate')
    c.cue(c.t[depart],'离开压头')
    # Geometry indexed by actual platen height on either side of a
    # reversal, with much denser sampling as the last coil closes.
    d=np.linspace(0,1,249)
    D=np.unique(np.r_[1.-(1.-d)**1.639,np.linspace(.994,1.,18)])*r.travel
    D=np.unique(D.astype('<f')).astype(float)
    H=r.height-D
    path=r.shape(H)
    correction=np.diff(path,axis=1)
    slip=np.abs(np.linalg.norm(correction,axis=-1)-r.wire)
    residual=abs(path[:,-1,1]+r.grind-H)
    gap=min(clearance(p,r.d) for p in [*path[::14],path[-1]])
    load=np.interp(D,r.drop,r.loads)
    torque=(r.rad/r.core**3)*16/pi
    shear=float((torque*r.maximum).max())
    print('course',r.n,r.turns,'wire',r.dist[-1],'mass',r.mass,'slip',slip.max(),'gap',gap,'residual',residual.max(),'shear',shear)
    print('events',len(events),'first/last',events[0],events[-1],hits,'cues',c.cues)
    c.meta.update(height=r.height,solid=r.minimum,cone=r.cone,wire=r.d,die=r.tool,turns=r.turns,polar=r.angle,hand=r.hand,seat=r.grind,
        mass=r.mass,drag=.047 if r.cone else .061,sampleHz=c.fps,depart=c.t[depart],topRadius=r.tip,bottomRadius=r.start)
    c.push('deflect',D.astype('f'))
    c.push('forcePath',load.astype('f'))
    c.push('potential',np.interp(D,r.drop,r.energy).astype('f'))
    c.push('curve',path,True,[.0025,.006,.0025])
    c.push('gaugeLength',r.dist.astype('f'))
    c.push('closing',np.stack((r.slack,r.rest,r.maximum),axis=-1).astype('f'))
    c.push('active',active.astype('f'))
    test=dict(maxWireLengthError=float(slip.max()),axialError=float(residual.max()),turnClearance=float(gap),wireStress=shear,
        cone=r.cone,binds=len(events),mass=r.mass,potential=float(r.energy[-1]),loss=float(c.work[-1]),maxForce=r.F,travel=r.travel)
    (c.folder/'joints.json').write_text(json.dumps(events,default=float))
    c.finish(test)
if __name__=='__main__':
    for s in (map(int,sys.argv[1:]) if len(sys.argv)>1 else (52,48)):make(s)
