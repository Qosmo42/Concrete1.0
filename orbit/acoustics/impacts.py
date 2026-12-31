"""Impulse radiation in a body fitted modal basis and through the tool.

All dimensions in millimetres and seconds, speed in mm/s, mass in kg,
energy in joules, elastic coefficients in pascals. The modal and Hertz
projections give source shape. Acoustic gain and loss remain design choices.
"""
from field import *
from eigen import basis
from scipy.spatial.transform import Rotation

def contact_time(mass,radius,speed,modulus):
    m=np.maximum(.000000001,mass)
    return 2.94*(m*m/(modulus**2*np.maximum(.0000004,radius*.001)*np.maximum(speed*.001,.003)))**.2

class Pressure:
    """Unit energy derivative of a smooth force pulse for airborne radiation.
    The same time history is used to excite body modes and platen modes.
    """
    def __init__(self):
        self.duration=np.geomspace(.000005,.006,166)
        t=np.arange(-23,365,1./16)/fs
        u=sat(t[None,:]/self.duration[:,None])
        force=np.maximum(0.,np.sin(pi*u))**1.5
        pulse=signal.resample_poly(np.gradient(force,axis=1),1,16,axis=1,window=('kaiser',8.5))
        w=bp(pulse.T,112,17302).T
        self.out=w/np.linalg.norm(w,axis=1)[:,None]
        self.trim=(61+np.ceil(fs*self.duration)).astype(int)
        # Symmetric transform of the unshifted time-domain profile.
        grid=self.grid=np.linspace(.0,16.,3201)
        x=(np.arange(256)+.5)/256.
        amp=np.sin(pi*x)**1.5
        self.spectrum=np.cos(2*pi*np.outer(grid,x-.5))@(amp/amp.sum())
    def direct(self,tau):
        k=min(len(self.out)-1,np.searchsorted(self.duration,tau))
        return self.out[k,:self.trim[k]]
    def modes(self,tau,hz):
        return np.interp(hz*tau,self.grid,self.spectrum,right=0.)
    def plate(self,m,plate,t,g,p,n,tau,short=False,pressed=True,offset=0.,near=.713):
        x,y,z=p
        proj=np.asarray(n)@plate.project([x-offset],[z])[0]
        a=proj*self.modes(tau,plate.f)
        w=a@plate.bank(pressed,short)
        # In the band below the first flexural mode, the energy goes mostly
        # to a small set of long chassis modes. Limit the very loud rim.
        level=np.linalg.norm(w)
        w*=1./(1.+(level/12.3)**1.57)**.57
        m.emit(t+tau*.46,g*w,x,z,near=near)
    def launch(self,m,t,g,tau,x,z):
        m.emit(t-23./fs,g*self.direct(tau),x,z,near=.85)

class Solid:
    """Interpolate the directional surface radiation toward the microphones
    after each individual rotation. Project the actual impulses in each
    local face, with an order-convergence check for mode truncation."""
    def __init__(self,h,compare,loss):
        self.mass=float(h['mass'])*.001
        self.center=h['center']
        self.k=int(h['n']);self.h=h
        f=h['hz'];other=compare['hz']
        n=min(len(f),len(other))
        reliability=np.zeros(len(f))
        reliability[:n]=1./np.sqrt(1.+(np.abs(other[:n]/f[:n]-1)/.068)**4)
        keep=(reliability>.13)&(f<17700.)&(self.mass>1.e-5)
        self.f=f[keep]
        self.A=h['transform'];self.U=h['U'][:,:,keep]
        self.r=float((h['volume']*.75/pi)**(1./3.))
        self.transfer=h['receiver'][:,keep]*reliability[keep]
        # Loss factor eta -> amplitude decay exp(-pi f eta t).
        # A second decay path represents scattered losses at chipped edges.
        self.life=1./(58.+pi*self.f*loss)
        limit=min(.097,.006+float(self.life.max())*6.) if self.f.size else .004
        t=times(limit)
        self.w=(np.exp(np.outer(2j*pi*self.f-1./self.life,t))*smooth(t/.000062)*smooth((t[-1]-t)/.004))
    def force(self,arms,normals):
        M=basis(np.atleast_2d(arms)@self.A,self.k)
        return np.einsum('ij,ik,jkl->il',np.atleast_2d(normals),M,self.U,optimize=True)
    def radiate(self,m,t,g,xyz,q,project,spec,step=False):
        if self.f.size==0:return
        ray=Rotation.from_quat(q).apply(np.array([-16.,141.,446.])-np.asarray(xyz))
        direction=norm(ray)
        w=np.maximum(0.,np.r_[direction,-direction])**1.75
        response=w@self.transfer/w.sum()
        # Side scatter decreases the depth of isolated radiation nulls.
        scatter=np.sqrt(np.mean(abs(self.transfer)**2,axis=0))
        response=(.794*abs(response)+.206*scatter)*np.exp(1j*np.angle(response))
        a=response*project*spec
        a*=(self.f/4800.)**(.09 if step else .887)
        a*=1./np.sqrt(1.+(self.f/11833.)**4)
        gain=np.linalg.norm(a)
        # Modal normalization is by body mass. Radiation from a sub-wavelength
        # chip falls away approximately with the size of the exposed surface.
        scale=(.392+1.398*(self.r/41.)**.806)/(1.+(gain/.525)**2)**.438
        y=np.real((a if step else 1j*a)@self.w)
        m.emit(t,g*scale*y,xyz[0],xyz[2])
    def strike(self,m,pulse,t,g,p,k,tau):
        if self.f.size==0:return
        amp=self.force(k['arm'],k['n'])[0]
        self.radiate(m,t+tau*.5,g,p,k['q'],amp,pulse.modes(tau,self.f))

def load_bodies(folder,loss,high=10,low=8):
    def read(n):
        index=json.loads((folder/('record-%d.json'%n)).read_text())
        for i,row in enumerate(index):
            assert row[0]==i
            with np.load(folder/('%03d-%d.npz'%(i,row[2]))) as f:
                part=dict(f)
            assert int(part['id'])==i and abs(part['mass']-row[1])<.0005
            yield part
    return [Solid(h,b,loss(h)) for h,b in zip(read(high),read(low))]
