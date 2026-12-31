"""Damped vibrations of the still-connected portion of one wax crayon.
Two shear-flexible bending planes and an axial wave. Build the matrices
from deformed lengths and moments. Added inertia in the quasi-static
compression solver must not be used to compute audible vibration."""
from voice import *
from scipy.linalg import eigh
from scipy.spatial.transform import Rotation

def solve(L,A,I,E,inertia,axial=False):
    n=len(L);stride=1 if axial else 2
    K=np.zeros(((n+1)*stride,)*2)
    M=np.zeros_like(K)
    for i in range(n):
        l=L[i];q=inertia[i]
        s=slice(stride*i,stride*(i+2))
        if axial:
            k=E[i]*A[i]/l
            K[s,s]+=k*np.array([[1.,-1.],[-1.,1.]])
            M[s,s]+=q/6.*np.array([[2.,1.],[1.,2.]])
        else:
            phi=12.*2.76*I[i]/(.891*A[i]*l*l)
            bend=E[i]*I[i]/(l**3*(1.+phi))
            a=6.*l;b=l*l*(4.+phi);c=l*l*(2.-phi)
            K[s,s]+=bend*np.array([[12.,a,-12.,a],[a,b,-a,c],[-12.,-a,12.,-a],[a,c,-a,b]])
            # Consistent Euler mass plus distributed rotary inertia.
            v=l*l
            M[s,s]+=q/420.*np.array([[156.,22.*l,54.,-13.*l],[22.*l,4*v,13*l,-3*v],
                                      [54.,13*l,156,-22*l],[-13*l,-3*v,-22*l,4*v]])
            M[2*i+1:2*i+4:2,2*i+1:2*i+4:2]+=q*I[i]/A[i]/6.*np.array([[2.,1.],[1.,2.]])
    e,V=eigh(K,M,driver='gvd',check_finite=False)
    hz=np.sqrt(np.maximum(0.,e))/(2.*pi)
    keep=(hz>126.)&(hz<16527.)
    return hz[keep],V[:,keep].T

class WaxMode:
    def __init__(self,c,meta,width,radius,a,broken):
        self.c=c
        self.meta=meta
        n=len(width)
        self.label=np.zeros(n,'i')
        self.width=width
        self.rad=radius
        self.a=a
        self.breakAt=np.full(n,np.inf)
        for time,i,*_ in broken:self.breakAt[int(i)]=time
        for i,b in enumerate(meta['rods']):
            j=b['first']
            self.label[j:j+len(b['edges'])-1]=i
        self.young=np.empty(n)
        self.mass=np.empty(n)
        with (c.folder/'stack.in').open() as file:
            d=file.readline()
            for j in range(n):
                row=file.readline().split()
                self.mass[j]=pi*(self.rad[j]*.001)**2*.001*self.width[j]*982.
            for row in file:
                v=row.split();i=int(v[0]);self.young[i:i+2]=float(v[-1])*1.e6
        self.cache={}
    def interval(self,j,t):
        low=high=j
        while low and self.label[low-1]==self.label[j] and self.breakAt[low-1]>t:low-=1
        while high+1<len(self.label) and self.label[high+1]==self.label[j] and self.breakAt[high]>t:high+=1
        return slice(low,high+1)
    def bank(self,k,part):
        pose=self.a[k,part]
        pre=tuple(np.round(pose[:,7:11].ravel()*23.).astype(int))
        key=(part.start,part.stop,pre)
        if key in self.cache:return self.cache[key]
        de=pose[:,7:11]
        dist=self.rad[part]*.001
        L=self.width[part]*de[:,1]*.001
        A=pi*dist**2/de[:,1]
        mass=self.mass[part]
        E=self.young[part]*(1.+.068*sat(pose[:,11]))/(1.+.148*pose[:,11])
        # Each direction is projected on the material chart. The inertia
        # of a bent ellipse is its area times the corresponding variance.
        bank=[]
        for i in range(3):
            I=.25*A*dist**2*(de[:,2 if i==2 else 0]**2+de[:,3]**2)
            hz,U=solve(L,A,I,E,mass,axial=i==1)
            bank.append((hz,U))
        self.cache[key]=bank
        return bank
    def impulse(self,j,t,p,force,tau,side=0,moment=None):
        # Response of the newly free piece. At a discontinuity, include
        # the original bending impulse as well as the transverse kick.
        part=self.interval(j,t+.000001)
        k=self.c.at(t)
        local=j-part.start
        R=Rotation.from_quat(self.a[k,part,3:7]).as_matrix()
        c=self.a[k,part,:3]
        q=R[local].T@force
        bend=R[local].T@moment if moment is not None else np.zeros(3)
        l=self.width[part]*self.a[k,part,8]
        cut=sat(.5+np.dot(p-c[local],R[local,:,1])/l[local])
        if side:cut=1. if side>0 else 0.
        mic=np.array([-13.,109.,412.])
        d=np.linalg.norm(c-mic,axis=1)
        direction=(mic-c)/d[:,None]
        weight=l/l.sum()
        out=[]
        for axis,(hz,U) in enumerate(self.bank(k,part)):
            if not len(hz):continue
            v=U if axis==1 else U[:,::2]
            root=q[axis]*(v[:,local]*(1.-cut)+v[:,local+1]*cut)
            if axis!=1:
                turn=U[:,1::2]
                rot=turn[:,local]*(1.-cut)+turn[:,local+1]*cut
                root+=rot*(bend[0] if axis==2 else -bend[2])*.001
            velocity=.5*(v[:,1:]+v[:,:-1])
            aim=np.sum(direction*R[:,:,axis],axis=1)
            far=np.exp(2j*pi*hz[:,None]*(d[None,:]-d[local])/343000.)
            # Weak diffuse component for the off-axis response in the
            # booth. A fixed half-ring around the microphone is retained.
            ray=np.sum(velocity*far*(weight*aim)[None,:],axis=1)
            secondary=np.sqrt(np.sum((velocity*weight)**2,axis=1))
            wave=np.abs(root)*(.287*secondary+np.abs(ray))**.683
            wave*=np.exp(-.57*(tau*hz)**2)*np.minimum(1.,np.sqrt(2893./hz))
            for f,m in zip(hz,wave):
                life=1./(45.+(.057+.031*axis)*f+86.*np.mean(self.a[k,part,11]))
                out.append((f,m,life))
        if not len(out):return []
        limit=max(a for _,a,_ in out)
        if limit<.0001:return []
        return [(f,g/limit,life)for f,g,life in sorted(out,key=lambda x:-x[1])[:6]if g>.039*limit]
