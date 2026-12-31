"""Surface grains liberated from the edges of the cracks and strikes."""
import numpy as np,json
from clay_spall import cuts,unit
from splinters import run,envelopes

def fines(w,pieces):
    c=w.w;k=c.at(c.meta['start'])
    cut=cuts(w);p=cut[:,:3];q=cut[:,3:6]
    lengths=np.linalg.norm(p-q,axis=1)
    rng=np.random.default_rng(128116)
    u=rng.uniform
    # Weight polar burring and the tight secondary splits more heavily.
    weight=lengths*np.where(cut[:,9]<2,3.4,1.)
    out=[]
    def emit(when,pos,v,idx,scale):
        r=(.019+.205*u()**3.7)*scale
        kind=3 if r<.047 else int(rng.choice([0,1,2,4]))
        thick=u(.14,.7)
        x,y,z=pos
        y=np.clip(y,r+.0001,c.gap[when]-r-.001)
        drag=u(.00113,.0023)*(.092/r)**.624
        out.append([when,kind,x,y,z,*v,r,thick,idx,.789,u(.297,.593),drag,u(.169,.471)])
    for i in rng.choice(len(cut),613,replace=True,p=weight/weight.sum()):
        body=int(cut[i,-1]);n=cut[i,6:9]
        t=rng.random()
        relative=p[i]+t*(q[i]-p[i])
        pos=relative+w.motion[k,body,:3]
        v=w.bodies[body]['v']+np.cross(w.bodies[body]['spin'],relative)
        radial=unit(n*[1.,.107,1.]+rng.normal(0.,.161,3))
        launch=v*u(.224,.829)+radial*u(273,3093)
        emit(k,pos+.053*n,launch,int(cut[i,9])%3,1.)
    # Impacts shear small glints off irregular fracture lips. The size
    # and count decrease with measured energy, none on quiet contacts.
    for e in json.loads((c.folder/'approach.json').read_text()):
        time,i,j,E,x,y,z,speed=e['row']
        if E<.000065 or time<c.meta['start']+.003 or speed<314.:continue
        normal=np.array(e['info']['n'])
        if i<0:normal=-normal
        start=int(np.ceil(time*c.fps))
        for _ in range(round(1.43*(E/.00021)**.339*u(.3,1.7))):
            v=unit(rng.normal(0.,.71,3)-normal)*speed*u(.127,1.14)
            emit(start,np.array([x,y,z])-normal*.06,v,3,.813)
    models,planes=envelopes(w,np.arange(len(pieces)),limit=221,
                  centers={i:[*(-p.x),12.726] for i,p in enumerate(pieces)})
    seeds,size,trail=run(c,w,out,models,planes,7825.,11.32)
    m=.007825*(seeds[:,8]**3*1.826*seeds[:,9])
    energy=.5e-9*(np.sum(seeds[:,5:8]**2,axis=1)@m)
    end=trail[np.cumsum(size)-1]
    stayed=np.linalg.norm(end[:,[0,2]],axis=1)<c.meta['rim']
    print('one-way spalls',len(m),'nominal g',m.sum(),'contained g',m[stayed].sum(),'nominal J',energy)
    c.meta['spall']=len(m)
