"""Small fragments released when a full gate flank loses cohesion."""
from types import SimpleNamespace
import numpy as np
from scipy.spatial.transform import Rotation
from splinters import run

def debris(c,a,b,hits):
    N=b.shape[1]
    life=np.where(np.any(b[:,:,12]<.5,axis=0),np.argmax(b[:,:,12]<.5,axis=0),c.n)
    extent=np.empty((c.n,N,3),'f')
    extent[:,:,0]=7.923
    extent[:,:,1]=4.791-.5*b[:,:,7]
    extent[:,:,2]=7.894+.17*b[:,:,7]+.14*np.clip(b[:,:,7]/.63,0.,1.)
    w=SimpleNamespace(bodies=range(N),motion=b[:,:,:7],halfEnvelope=extent)
    pads=np.zeros((N,9),'f')
    pads[:,:2].view('i')[:]=np.c_[np.zeros(N),life].astype('i')
    pads[:,2:4].view('i')[:]=np.c_[np.arange(N)*6,np.full(N,6)].astype('i')
    pads[:,7:]=14.
    sides=np.repeat(np.eye(3),2,axis=0)*np.tile([1.,-1.],3)[:,None]
    plane=[np.c_[sides,np.ones(6)]]*N
    rng=np.random.default_rng(63807+int(c.seed)*7)
    u=rng.uniform
    out=[]
    def emit(t,i,n,origin,speed,size):
        k=int(np.ceil(t*c.fps))
        n=n/max(.000001,np.linalg.norm(n))
        r=u(.11,.293)+size*.527*u()**1.5
        kind=2
        h=u(.193,.613)
        j=c.meta['colors'][i>>1]
        p=origin+n*(r+.071)
        p[1]=np.clip(p[1],r+.003,c.gap[k]-r-.003)
        v=b[max(0,k-1),i,15:18]*u(132.,717.)+speed*n
        out.append([k,kind,*p,*v,r,h,j,.755,u(.226,.51),u(.0019,.0049)*(.457/r)**.56,u(.217,.513)])
    # A few burrs follow each accessible tear edge. Do not transport
    # them through the rest of the stack to find the visible perimeter.
    for row in hits[hits[:,1]==5]:
        t=row[0];i=int(row[2])
        k=max(0,int(t*c.fps)-1)
        x=b[k,i,:3]
        R=Rotation.from_quat(b[k,i,3:7])
        sign=np.sign(R.inv().apply(row[4:7]-x)[2])
        lip=R.apply([0.,0.,sign])
        pos=row[4:7]
        origin=pos+lip*(extent[k,i,2]-abs((pos-x)@lip))
        distance=np.linalg.norm(b[k,:,:3]-origin-4.5*lip,axis=1)
        distance[i:i+2]=100.
        if np.min(distance)<8.32:continue
        boost=np.clip((row[11]/67.)**.25,.51,1.29)
        for _ in range(rng.integers(1,5)):
            axis=lip+rng.normal(0.,[.451,.281,.461])
            emit(t,i,axis,origin,u(223.,1641.)*boost,u(.32,1.2)*boost)
    # Small flakes on the return of a split sleeve.
    for i in range(N):
        threshold=u(1.32,4.25)
        if not np.any(b[:,i,9]>=threshold) or u()<.19:continue
        k=np.argmax(b[:,i,9]>=threshold)
        x=b[k,i,:3]
        R=Rotation.from_quat(b[k,i,3:7])
        sign=1. if i&1 else -1.
        candidates=[R.apply([0.,0.,1.]),R.apply([0.,0.,-1.]),R.apply([sign,0.,0.])]
        for axis in candidates:
            probe=x+axis*13.
            d=np.linalg.norm(b[k,:,:3]-probe,axis=1)
            if np.min(d)<10.:continue
            origin=x+axis*8.612
            for _ in range(rng.integers(1,4)):
                emit(c.t[k],i,axis+rng.normal(0.,[.486,.299,.451]),origin,u(146.,1364.),u(.423,1.273))
            break
    if not out:return
    seeds,size,trail=run(c,w,out,pads,plane,1048.,16.74)
    mass=.001048*(seeds[:,8]**3*1.826*seeds[:,9])
    E=.5e-9*(np.sum(seeds[:,5:8]**2,axis=1)@mass)
    c.meta['spall']=len(seeds)
    print('Flakes',len(mass),'g',mass.sum(),'J',E)
