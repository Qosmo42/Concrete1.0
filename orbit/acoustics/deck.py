"""Two interfacing plates under the anvil. Dimensions and anchor coordinates
are those of src/rig/machine.js. Elastic bed contact and loss coefficients
are illustrative. This is a transverse, simply supported plate approximation
over the common footprint. The thick substructure provides a foundation.
"""
from field import *
from scipy.linalg import eigh

A=.912
B=.460
H=np.array([.0045,.018])
density=7850.
stiffness=202.e9*H**3/(12.*(1-.292**2))
mass=density*H
foundation=1.41e8
interface=3.43e8
def grid(n):
    return np.mgrid[1:n+1,1:round(n*B/A)+2].reshape(2,-1).T.astype(float)
def shape(X,Z,ij):
    x=pi*(.5+np.asarray(X).reshape(-1,1)*.001/A)
    z=pi*(.5+(np.asarray(Z).reshape(-1,1)+12)*.001/B)
    return np.sin(ij[:,0]*x)*np.sin(ij[:,1]*z)
def plates(n):
    upper=grid(n);lower=grid(round(n*.55))
    upper=upper[upper[:,0]**2+(upper[:,1]*A/B)**2<(n+.21)**2]
    lower=lower[lower[:,0]**2+(lower[:,1]*A/B)**2<(n*.55+.21)**2]
    d=len(upper)
    diag=[]
    for j,harmonics in enumerate((upper,lower)):
        modulus=(pi**2*((harmonics/[A,B])**2).sum(1))**2
        diag.append((stiffness[j]*modulus+interface+foundation*j)/mass[j])
    K=np.diag(np.r_[diag[0],diag[1]])
    # In the orthogonal coordinates the constant stiffness over the
    # footprint is diagonal within each matched pair of harmonics.
    indices={tuple(a):i for i,a in enumerate(upper)}
    for i,a in enumerate(lower):
        j=indices[tuple(a)]
        K[j,d+i]=K[d+i,j]=-interface/np.sqrt(np.prod(mass))
    constraints=[]
    def anchors(X,Z,k,weights):
        rows=np.hstack([weights[i]*shape(X,Z,g)*np.sqrt(4./(A*B*mass[i]))for i,g in enumerate((upper,lower))])
        constraints.append(rows.T@(rows*np.atleast_1d(k)[:,None]))
    # Four bolted corners, loaded surface below each press column,
    # circular support of the turntable and two side clamps.
    anchors([-297.,297.,297.,-297.],[-169.,-169.,169.,169.],
            [126.e6,143.e6,122.e6,147.e6],(1.,0.))
    theta=np.arange(24)*pi/12
    for side in (-1.,1.):
        anchors(47*np.cos(theta)+269*side,47*np.sin(theta)-42.,12.8e6,(1.,0.))
        anchors(np.full(7,side*381),np.linspace(-138.,138.,7),9.13e6,(1.,-1.))
    anchors(182*np.cos(theta),182*np.sin(theta),18.7e6,(1.,0.))
    anchors(134*np.cos(theta),134*np.sin(theta),9.26e6,(1.,-1.))
    K+=sum(constraints)
    eig,U=eigh(K,subset_by_value=(0,(2*pi*10286.)**2),check_finite=False)
    hz=np.sqrt(eig)/(2*pi)
    surface=U[:d]*np.sqrt(4./(A*B*mass[0]))
    return hz,upper,surface,np.sum(U[d:]**2,axis=0)

def build(path,n):
    f,indices,shapes,base=plates(n)
    data=[]
    x,z=np.mgrid[-455:456:140j,-241:217:73j].reshape(2,-1)
    y0=-61.25
    shutter=np.minimum(1,np.hypot(x,z)/213.)**2
    opening=np.where((np.hypot(x,z)>208.)&(np.hypot(abs(x)-269,z+42)>61.),1.,.041)
    for ear in [(-78.,88.,357.),(81.,134.,346.),(310.,327.,-246.)]:
        d=np.sqrt((x-ear[0])**2+(z-ear[2])**2+(y0-ear[1])**2)
        visibility=(opening*shutter)/(d/500.)
        response=np.zeros_like(f,dtype=complex)
        for i in range(0,len(d),512):
            take=slice(i,i+512)
            order=shape(x[take],z[take],indices)@shapes
            phase=-2j*pi*np.outer((d[take]-np.mean(d))/343000.,f)
            response+=np.sum(np.exp(phase)*order*visibility[take,None],axis=0)
        data.append(response/visibility.sum())
    np.savez(path,f=f,indices=indices,shapes=shapes,transfer=np.stack(data),base=base,n=n)
    print('Deck',n,len(f),'modes, first',np.round(f[:18],1),flush=True)

class Deck:
    sign=-1.
    def __init__(self,n=34):
        path=BAKE/'bin'/('plates-%d.npz'%n)
        if not path.exists() or path.stat().st_mtime<Path(__file__).stat().st_mtime:
            build(path,n)
        with np.load(path) as record:
            self.f=f=record['f']
            self.indices=record['indices'];self.shapes=record['shapes']
            transfer=record['transfer']
            base=record['base']
        energy=np.linalg.norm(transfer,axis=0)
        response=transfer[0]+transfer[1]*.603+.151*transfer[2]
        self.response=(energy/energy.max())**.672*np.exp(1j*np.angle(response))
        self.loss=1./(32.+39*base+pi*f*(.008+.012*base))
        self.banks={}
    def project(self,x,z):
        ij=self.indices
        a=(np.clip(np.asarray(x).reshape(-1,1),-441,441)*.001/A+.5)*pi*ij[:,0]
        b=((np.clip(np.asarray(z).reshape(-1,1)+12.,-218,218)*.001/B+.5))*pi*ij[:,1]
        sx=np.sin(a);sz=np.sin(b)
        ux=-H[0]*.5*pi*ij[:,0]/A*np.cos(a)*sz
        uz=-H[0]*.5*pi*ij[:,1]/B*sx*np.cos(b)
        return np.stack([ux,sx*sz,uz],axis=1)@self.shapes
    def bank(self,pressed=False,short=False,step=False):
        key=(pressed,short,step)
        if key in self.banks:return self.banks[key]
        t=times(.044 if short else .159)
        loss=self.loss*(.78 if pressed else 1.)*(.594 if short else 1.)
        amp=self.response*(1. if step else 1j*(self.f/800.)**.834)
        w=np.real(amp[:,None]*np.exp(np.outer(2j*pi*self.f-1./loss,t)))
        w*=smooth(t/.000107)*smooth((t[-1]-t)/.0058)
        w*=.111/(np.sum(w*w)/fs)**.5
        self.banks[key]=w
        return w

if __name__=='__main__':
    previous=None
    for n in (23,29,34,41):
        f,*_=plates(n)
        if previous is not None:
            err=abs(previous[:70]/f[:70]-1)*100
            print(n,'first 70 modes change, median, p95 and max',np.quantile(err,[.5,.95,1]))
        previous=f
    deck=Deck()
    for x,z in [(0,0),(210,171),(-245,-114),(147,-218),(321,98)]:
        gain=np.linalg.norm(deck.project([x],[z])[0,1]@deck.bank())
        print('site',x,z,'energy',round(gain,3))
