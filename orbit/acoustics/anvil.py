"""Radiating modes of the two machined steel contact surfaces.
Use a polynomial volume solve for turned sections and a finite-distance
radiation integral on the exposed face and lip. The mounting stiffnesses
and damping are design variables, not measurements from a machine."""
from eigen import *
from field import BAKE,fs,times,smooth
from pathlib import Path
import os

def radiation(pts,normals,areas,hz,U,N,origin,scale,ear):
    to=ear-pts
    d=np.linalg.norm(to,axis=1)
    front=np.sum(to*normals,axis=1)/d
    vis=np.clip(.41+1.15*front,.065,1.)
    A=basis((pts-origin)/scale,N)
    v=np.zeros((len(pts),len(hz)))
    for k in range(3):
        v+=normals[:,k,None]*(A@U[k])
    weight=vis*areas/d
    phase=-2j*pi*(d-np.linalg.norm(ear))/343000.
    return (v*np.exp(phase[:,None]*hz)).T@weight/np.sum(weight)

def fresh(path,diameter,N,foot=17.):
    top=diameter>0
    r=diameter*.5 if top else 195.
    if top:
        s=np.clip(r*.69,25.,47.)
        H=max(r+3.,93.)
        profile=[(r,0.,17.),(s+6.,17.,24.),(s,24.,48.),(s+15.,48.,50.),
            (H,50.,62.),(H+1.5,62.,100.),(H+3.,100.,117.),(H*.73,117.,131.)]
        lip=17.;sign=-1.
        feet=6;ring=H*.486;Y=131.;kz=64.e6;kr=21.6e6
        if foot!=17.:
            lip=float(foot)
            profile=[(r,0.,lip),(s+6.,lip,lip+7.),(s,lip+7.,lip+27.),(s+15.,lip+27.,lip+34.45),
                     (H,lip+34.45,lip+45.),(H+1.5,lip+45.,lip+82.),(H+3.,lip+82.,lip+100.4),
                     (H*.73,lip+100.4,lip+115.)]
            Y=lip+115.
    else:
        profile=[(r,-37.,.0),(194.,-38.,-37.),(201.,-49.,-38.),(209.,-61.,-49.)]
        lip=37.;sign=1.
        feet=9;ring=156.;Y=-61.;kz=61.6e6;kr=19.8e6
    moment,scale,vol,origin=sections(profile,N)
    t=np.arange(feet)*2*pi/feet+.11
    supports=np.c_[ring*np.sin(t),t*0+Y,ring*np.cos(t)]
    strength=(1.+.121*np.cos(3*t+.27)+.047*np.sin(t*1.341))
    springs=strength[:,None]*[kr,.96*kz,.91*kr]
    freq,A=solve(moment,scale,vol,N,202.e9,.292,7850.,(supports-origin,springs),modes=144,takeVectors=True)
    use=(freq>62.)&(freq<18300.)
    freq=freq[use];A=A[:,:,use]
    n=int(23000*(r/195.)**2+1700);m=round(2*lip/r*n)
    t=(np.arange(n)+.5)/n
    az=np.arange(n)*2.399963229728653
    rad=r*np.sqrt(t)
    disk=np.c_[np.sin(az)*rad,t*0,np.cos(az)*rad]
    nface=np.tile([0.,sign,0.],(n,1))
    d=2*pi*(np.arange(m)+.5)/m
    side=np.c_[np.cos(d)*r,-(((np.arange(m)+.5)*.6180339887)%1)*lip*sign,np.sin(d)*r]
    nside=np.c_[np.cos(d),d*0,np.sin(d)]
    pts=np.vstack((disk,side))
    areas=np.r_[np.full(n,pi*r*r/n),np.full(m,2*pi*r*lip/m)]
    normals=np.vstack((nface,nside))
    left=radiation(pts,normals,areas,freq,A,N,origin,scale,np.array([-86.,97.,317.]))
    right=radiation(pts,normals,areas,freq,A,N,origin,scale,np.array([70.,144.,287.]))
    room=radiation(pts,normals,areas,freq,A,N,origin,scale,np.array([361.,342.,-211.]))
    np.savez(path,scale=scale,origin=origin,frequency=freq,shape=A,transfer=np.stack((left,right,room)))
    print('Steel',diameter,'mass',round(vol*7850.e-9,2),'kg','frequencies',np.round(freq).astype(int).tolist())

def load(diameter,n=9,foot=17.):
    path=BAKE/'bin'/('mount-%05d-%02d.npz'%(round(diameter*100),n))
    sources=[Path(__file__),Path(__file__).with_name('eigen.py')]
    if foot!=17.:path=path.with_name(path.stem+'-foot'+str(round(foot*100))+'.npz')
    if not path.exists() or path.stat().st_mtime<max(p.stat().st_mtime for p in sources):fresh(path,diameter,n,foot)
    return dict(np.load(path))

class Radiator:
    def __init__(self,diameter=0.,order=9,foot=17.):
        info=load(diameter,order,foot)
        self.scale=info['scale'];self.center=info['origin'];self.shape=info['shape']
        self.sign=1. if diameter>0 else -1.
        self.limit=diameter*.5 if diameter else 195.
        self.n=order
        f=self.f=info['frequency']
        # A little diffuse energy from the side of the table prevents a
        # node at a single receiver from silencing a whole partial.
        transfer=info['transfer']
        magnitude=np.sqrt((abs(transfer)**2).mean(0))
        direct=transfer[0]+.42*transfer[1]+.24*transfer[2]
        ratio=magnitude/np.maximum(.00005,np.max(magnitude))
        strength=np.maximum(.003,ratio)**.68
        self.strength=strength
        self.response=strength*np.exp(1j*np.angle(direct))
        self.impulse=(f/1200.)**.86
        # The bolted and stacked interface dissipates most of the low
        # rigid-body motion. Local flexure has its own shorter time scale.
        self.life=np.interp(f,[0,320,600,1310,2510,3940,6940,10400,17900],
                            [.041,.027,.021,.018,.029,.038,.025,.021,.009])
        self.life*=.75+.27*np.cos(f*.001814+2*diameter)**2
        self.banks={}
    def project(self,x,z):
        x=np.asarray(x,dtype=float);z=np.asarray(z,dtype=float)
        reduction=np.maximum(1.,np.hypot(x,z)/self.limit)
        pts=np.c_[x/reduction,x*0,z/reduction]
        P=basis((pts-self.center)/self.scale,self.n)
        return np.stack([P@row for row in self.shape],axis=1)
    def bank(self,pressed=False,short=False,step=False):
        key=(pressed,short,step)
        if key in self.banks:return self.banks[key]
        t=times(.037 if short else .146)
        loss=self.life
        if pressed:loss=loss*(.512 if not short else .284)
        elif short:loss=loss*.267
        radiation=self.response.copy()
        if not step:radiation*=self.impulse*1j
        w=radiation[:,None]*np.exp((-1./loss+2j*pi*self.f)[:,None]*t)
        w=w.real*smooth(t/.000094)*smooth((t[-1]-t)/.007)
        w=w/np.sqrt(np.sum(w*w)/fs)*.09
        self.banks[key]=w
        return w
    def render(self,x,z,vector=None,pressed=False,short=False,step=False):
        if vector is None:vector=[0.,self.sign,0.]
        coeff=np.asarray(vector)@self.project([x],[z])[0]
        return coeff@self.bank(pressed,short,step)

if __name__=='__main__':
    for diameter in [0.,94.2,97.2]:
        r=Radiator(diameter)
        print(' f, radiation (relative)',np.round(np.c_[r.f,r.strength],3)[:16])
        for x in [0,r.limit*.41,r.limit*.96]:
            u=r.render(x,1)
            print('  strike',round(x,1),round(np.max(abs(u)),3),round(np.linalg.norm(u),3))
