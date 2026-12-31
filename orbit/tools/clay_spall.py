"""Grit from the opening on each permanent exterior or tunnel and from
subsequent measured strikes. These one-way details represent loose sinter;
they are not counted in the main balance of the slab's mass.
"""
from archive import *
import splinters,os
from scipy.spatial.transform import Rotation

def length(a):return np.linalg.norm(a,axis=-1)
def unit(p):return p/np.maximum(length(p)[...,None],1.e-14)

def cuts(w):
    # Each edge links an original outside surface to a new cut face.
    pieces=[]
    for j,(body,_,_) in enumerate(w.links):
        p=w.vertex[j]
        _,ix=np.unique(np.round(p,5),axis=0,return_inverse=True)
        reg=w.geometry['region'][j].flatten()
        ids=ix.reshape(-1,3)
        a=ix.flatten()
        b=np.roll(ids,-1,axis=1).flatten()
        key=np.minimum(a,b)+np.maximum(a,b)*(a.max()+1)
        order=key.argsort()
        link=np.flatnonzero(np.diff(key[order])==0)
        i=order[link];k=order[link+1]
        s=(reg[i]>=10)!=(reg[k]>=10)
        ref=np.where(reg[i]<10,i,k)[s]
        when=np.maximum(reg[i],reg[k])[s].astype(int)-10
        other=(ref//3)*3+(ref+1)%3
        n=w.normal[j][ref]+w.normal[j][other]
        pieces.append(np.c_[p[ref],p[other],unit(n),when,reg[ref],np.full(len(when),body)])
    return np.vstack(pieces)

def bunch(c,w,count):
    rng=np.random.default_rng(1195117+76*c.seed)
    u=rng.uniform
    k=c.at(c.meta['opening'])
    edges=cuts(w)
    life=edges[:,9].astype(int)
    amount=length(edges[:,:3]-edges[:,3:6])
    end=np.where(edges[:,10]==2,.514,1.)
    wgt=amount*end
    rows=[]
    def emit(frame,p,velocity,opening=True):
        n=len(frame)
        r=u(size=n)
        # Broad particle sizes. A fine fraction and thin elongated scales.
        kind=np.select([r<.468,r<.689,r<.803,r<.931],[3,4,2,0],1)
        R=np.array([.27,.58,.21,.091,.18])[kind]+u(size=n)**1.96*np.array([1.517,1.414,1.015,.282,.531])[kind]
        R*=1. if opening else .74
        sloped=np.array([.32,.715,.421,.86,.76])[kind]*u(.63,1.16,n)
        support=np.array([.638,.793,.576,.883,.743])[kind]
        tone=rng.choice(4,n,p=[.172,.314,.399,.115])
        # A flake of the same radius has much less inertia per drag area.
        drag=u(.00014,.00042,n)/((.091+R)*(.467+sloped))
        scale=u(.173,.386,n)
        friction=u(.255,.635,n)
        p[:,1]=np.maximum(p[:,1],R)
        s=np.hypot(p[:,0],p[:,2])<c.meta['die']
        p[s,1]=np.minimum(p[s,1],c.gap[frame[s]]-R[s])
        # Do not launch visible material through the bottom of the bench.
        speed=length(velocity)
        velocity*=np.minimum(1.,2223/np.maximum(speed,1.))[:,None]
        rows.append(np.c_[frame,kind,p,velocity,R,sloped,tone,support,scale,drag,friction])
    for value,mask,launch,span in [
        (.074,life<k,146.,1.62),(.519,life<=k,518.,10.64),
        (.197,(life>k)&(life<c.n-2),322.,3.14)]:
        weight=mask*wgt
        hits=rng.choice(len(life),round(value*count),p=weight/weight.sum())
        pick=edges[hits];n=len(pick)
        at=life[hits] if launch!=518 else np.full(n,k)
        frame=np.minimum(c.n-2,at+np.rint(rng.exponential(span,n)).astype(int))
        a=pick[:,:3];e=pick[:,3:6]-a;owner=pick[:,11].astype(int)
        x=a+e*u(size=(n,1))
        pose=w.motion[frame,owner].astype(float)
        active=Rotation.from_quat(pose[:,3:])
        p=pose[:,:3]+active.apply(x)
        prev=w.motion[frame-1,owner].astype(float)
        velocity=(p-(prev[:,:3]+Rotation.from_quat(prev[:,3:]).apply(x)))*c.fps
        normal=active.apply(pick[:,6:9])
        tangent=active.apply(unit(e))
        aim=unit(np.cross(tangent,normal))
        z=np.sign(p[:,2])*np.where(pick[:,10]==2,.832,.233)
        gust=unit(normal*u(.27,.94,(n,1))+aim*rng.normal(.0,.648,(n,1))+
                  tangent*rng.normal(.0,.341,(n,1))+np.c_[p[:,0]*.002,u(-.15,.51,n),z])
        step=rng.lognormal(-.21,.61,(n,1))*launch
        velocity+=gust*step
        p+=normal*u(.021,.417,(n,1))
        if launch==146.:
            p[:,1]*=np.minimum(c.gap[frame],c.h)/(c.h-c.meta['stroke'])
        emit(frame,p,velocity,launch!=146.)
    impact=json.loads((c.folder/'approach.json').read_text())
    times=np.array([x['row'] for x in impact])
    x,y,z=times[:,4:7].T
    valid=(np.hypot(x,z)<193)&(y>=-.21)&(times[:,0]<c.release+.431)
    mass=valid*np.minimum(.002,times[:,3])**.874
    idx=rng.choice(len(times),round(count*.21),p=mass/mass.sum())
    at=times[idx];n=len(idx)
    q=unit(np.array([impact[i]['info']['n'] for i in idx]))
    noise=unit(rng.normal(size=q.shape))
    direction=unit(noise-q*np.sum(noise*q,axis=1)[:,None]*.918)
    start=np.floor(at[:,0]*c.fps+u(0.,1.86,n)).astype(int)
    strand=at[:,4:7]+noise*rng.lognormal(-.08,.637,(n,1))
    v=direction*(u(78.,352.,n)+at[:,7]*u(.1,.794,n))[:,None]
    emit(start,strand,v,False)
    emit=np.vstack(rows)
    v=emit[:,5:8]
    mass=1.826*emit[:,8]**3*emit[:,9]*1833.e-6
    print(len(emit),'grains, loose coating proxy',round(mass.sum(),4),'g, activation energy',
          round(.5e-9*np.sum(mass*np.sum(v**2,axis=1)),6),'J',flush=True)
    return emit
def run(c,w):
    count=int(os.getenv('SPALL',17462))
    cached=c.folder/('grains-%d.npz'%count)
    if cached.exists() and not os.getenv('REDO'):
        with np.load(cached) as v:seeds,size,trail=(v[k]for k in ('emit','size','trail'))
        c.meta['grainHz']=c.fps
        c.push('grainRange',np.c_[seeds[:,0],size,seeds[:,8],seeds[:,10],seeds[:,9]].astype('f'))
        c.push('grainKind',seeds[:,1].astype('u1'))
        c.push('grainTrail',trail,False,[max(.001,float(np.max(abs(column)))/32760.) for column in trail.T])
    else:
        emit=bunch(c,w,count)
        models,planes=splinters.envelopes(w,[b for b,_,_ in w.links],52)
        seeds,size,trail=splinters.run(c,w,emit,models,planes,1833.,head=21.)
        np.savez(cached,emit=seeds,size=size,trail=trail)
    return seeds,size,trail
