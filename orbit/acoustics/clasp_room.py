"""Aperture and short reflections particular to the current shot.
A closed contact is a different radiator from a loose shell. The shared
workshop tail is applied downstream, after these local paths.
"""
from field import *
from scipy.spatial.transform import Rotation
class Pickup(Field):
    def __init__(self,c,a,b):
        super().__init__(c.key,json.loads((c.folder/'track.json').read_text()))
        self.R=c.die
        self.blend=None
        self.a=a;self.b=b
        self.limit=68
        self.ear=np.array([-13.,109.,412.])
        self.filters=[]
        n=np.arange(self.limit)
        for i in np.linspace(.0,1.,27):
            f=15800.*(.196+(.804)*(1.-i)**1.67)
            trans=signal.sosfilt(signal.butter(1,f,fs=fs,output='sos'),(n==0).astype('d'))
            tap=(1.-.738*i)*(n==0).astype('d')+.738*i*trans
            self.filters.append(tap)
    def locate(self,t,p,exclude=()):
        x,y,z=p
        k=np.clip(round(t*self.fps),0,len(self.x)-1)
        row=self.b[k];gap=self.a[k,0]
        ray=self.ear-p
        length=np.linalg.norm(ray)
        ray/=length
        # Intersections in each moving shell frame. Use occupied chord
        # length to approximate energy passing through multiple thin skins.
        inv=Rotation.from_quat(row[:,3:7]).inv()
        u=inv.apply(p-row[:,:3])
        w=inv.apply(ray)
        span=np.column_stack((np.full(len(row),7.921),4.8-.5*row[:,7],7.896+.174*row[:,7]))
        low=(-span-u)/(w+1.e-20)
        high=(span-u)/(w+1.e-20)
        entry=np.maximum(1.45,np.max(np.minimum(low,high),axis=1))
        leave=np.minimum(length,np.min(np.maximum(low,high),axis=1))
        path=np.maximum(0.,leave-entry)*row[:,12]
        for a in exclude:
            if a>=0:path[a]=0.
        depth=np.sum(path)
        h=(gap-y)/max(1.e-9,ray[1])
        within=x*x+z*z<self.R**2
        cut=ray[1]>0. and h>=0. and h<length and (x+h*ray[0])**2+(z+h*ray[2])**2<self.R**2
        damp=1.-np.exp(-depth*.0347-.312*cut-.156*within)
        k=min(len(self.filters)-1,round(damp*(len(self.filters)-1)))
        direct=self.filters[k]*(1.-.238*damp)
        reflect=np.zeros(self.limit)
        for plane,gain in ((0.,.367 if x*x+z*z<195.**2 else .0),(gap,.256 if within else 0.)):
            if gain==.0:continue
            image=np.array([x,2*plane-y,z])
            delay=(np.linalg.norm(self.ear-image)-length)*fs/343000.
            delay=np.abs(delay)+.25
            j=int(delay)
            if j+1>=self.limit:continue
            t=delay-j
            reflect[j:j+2]+=np.array([1.-t,t])*gain*(1.-damp*.663)
        echo=np.convolve(reflect,self.filters[min(26,k+12)])[:self.limit]
        self.blend=(direct+echo)*.81
    def emit(self,ts,w,x=0,z=0,**kw):
        if self.blend is not None and len(w)<fs*.0211:
            w=np.convolve(w,self.blend)
        super().emit(ts,w,x,z,**kw)
