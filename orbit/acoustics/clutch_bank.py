"""Two sound scales. Individual radiating shells and a refreshed network
of small vibrations about the loaded, interlocking assembly."""
from field import *
from abs_modes import modes
from scipy.spatial import cKDTree
from scipy.linalg import eigh
from scipy.spatial.transform import Rotation

def nrm(x,limit=1.e-12):
    return x/max(limit,np.linalg.norm(x))
class Shells:
    def __init__(self,row,clock,rng):
        self.x=clock
        self.p=row
        self.material=rng.uniform(.952,1.042,row.shape[1]//2)
        self.dryness=rng.uniform(.85,1.24,row.shape[1]//2)
        self.listen=np.array([[0.,.339,.944],[.717,.288,-.664],[.61,.238,.76],[-.107,.792,-.601]])
        self.modes=[]
        for j in range(4):
            m=modes(.432,bool(j&1),[0.,0.,14800000.,2200000.][j])
            self.modes.append((cKDTree(m['points']),m['U'],m['f'],m['transfer']))
    def project(self,t,i,p,n,held,pulse,duration,soften=0.):
        frame=np.clip(np.searchsorted(self.x,t)-1,0,len(self.x)-1)
        state=self.p[frame,i]
        r=Rotation.from_quat(state[3:7]).as_matrix()
        point=(p-state[:3])@r
        point[0]+=8 if i%2 else -8
        d,H=state[7],9.6
        rib=H-d
        point[1]=point[1]*H/rib+H*.5 if point[1]<.5*rib else H+min(1.73,(point[1]-.5*rib)*1.73/(1.73-min(1.66,state[8])))
        q=n@r
        receiver=nrm(np.array([-13.,109.,412.])-p)@r
        cut=state[11]>.916
        if cut and not i%2:
            point[0]*=-1;q[0]*=-1;receiver[0]*=-1
        tree,bank,hz,transfer=self.modes[2*int(held)+int(cut)]
        dist,near=tree.query(point,5)
        weight=1./(.08+dist**2)
        response=np.einsum('j,k,jkn->n',weight/np.sum(weight),q,bank[near])
        listening=np.exp(3.27*(self.listen@receiver-1.))
        amplitude=(listening@transfer)/(listening.sum()+.01)
        strain=d/5.44
        # The intact-shell modes give a reference. Low-Q spread for
        # yielded material approximates the loss of coherent vibration.
        ratio=self.material[i>>1]*(1-.385*strain-.191*state[11]+.109*held)
        f=hz*ratio*(1.-soften*.13)
        loss=self.dryness[i>>1]*(.0441+.0615*strain+.0264*state[11]+(.092 if held else .0)+.009*soften)
        amplitude*=response*pulse.modes(duration,f)*smooth((18000.-f)/3000.)
        amplitude*=(np.maximum(f,1.)/4960.)**.593/(1.+(f/7496.)**2)
        # Combine delayed surface fronts at a point in the near field.
        life=np.minimum(.0144,1./(pi*f*loss))
        s=np.arange(max(42,round(life.max()*5.84*fs)))/fs
        w=np.real(amplitude@np.exp(((2j*pi)*f-1./life)[:,None]*s))
        w*=smooth(s/(duration*.311+.000033))
        return nrm(w,21.4)

class Assembly:
    def __init__(self,p,a,x,delta=.067):
        self.p=p;self.a=a
        self.keys=x
        self.delta=delta
        self.archive={}
    def snapshot(self,t):
        key=round(t/self.delta)
        if key in self.archive:return self.archive[key]
        k=np.clip(np.searchsorted(self.keys,key*self.delta),0,len(self.p)-1)
        b=self.p[k];count=len(b);u=b[:,:3]
        enabled=b[:,12]>.5
        d=b[:,7]
        ij=np.triu_indices(count,1)
        r=u[ij[1]]-u[ij[0]]
        mid=np.abs(r[:,1])
        reach=(9.6-.5*(d[ij[0]]+d[ij[1]]))
        dx,dz=abs(r[:,0]),abs(r[:,2])
        overlaps=(sat(1.-dx/16.)*sat(1.-dz/16.))
        bridge=ij[1]//2==ij[0]//2
        active=(bridge|((overlaps>.035)&(abs(reach-mid)<.72)))&enabled[ij[0]]&enabled[ij[1]]
        i,j=ij[0][active],ij[1][active]
        axial=overlaps[active]*sat((reach[active]-mid[active]+.72)/.717)
        # Hertzian-level gaps are small compared with the plate length.
        # Series form: two partial shells and a contact in between.
        load=sat(self.a[k,1]/7271.)
        failure=sat((np.maximum(d[i],d[j])-.5)/2.79)
        normal=axial*1.e6*(.719+8.893*load)*(1.-.423*failure)
        shear=axial*1.e6*((1.-failure)*2.925+load*.507)
        across=bridge[active]
        capacity=np.maximum(.0,1.-b[i,11])
        normal[across]=14.94e6*capacity[across]
        shear[across]=18.72e6*capacity[across]
        C=np.zeros((count,3,count,3))
        for axis,k1 in enumerate([shear,normal,shear]):
            np.add.at(C,(i,axis,i,axis),k1)
            np.add.at(C,(j,axis,j,axis),k1)
            C[i,axis,j,axis]-=k1;C[j,axis,i,axis]-=k1
        w=u[:,1]-.5*(9.6-d)
        upper=self.a[k,0]-u[:,1]-.5*(9.6-d)-1.73+b[:,8]
        seat=sat((.352-w)/.42)+sat((.36-upper)/.54)
        anchor=(seat[:,None]*(.37+load)*np.array([.72,4.13,.72])*1.e6).ravel()
        K=C.reshape(count*3,count*3)+np.diag(anchor)
        values,U=eigh(K,check_finite=False,driver='evd')
        f=np.sqrt(np.maximum(0.,values)/.00117658)/(2*pi)
        audible=(f>=247.)&(f<7130.)
        f=f[audible];Q=U[:,audible].reshape(count,3,-1)
        # Exposed areas and front-to-back propagation. The coherent
        # transfer falls rapidly as previously closed pairs disengage.
        path=np.array([-13.,109.,412.])-u
        dist=np.linalg.norm(path,axis=1)
        exposure=enabled*sat(.17+np.linalg.norm(u[:,[0,2]],axis=1)/41.)
        phase=np.exp(-2j*pi*(dist[:,None]-426.)*f[None,:]/343000.)
        signal=np.einsum('iam,ia,im,i->m',Q,path/dist[:,None],phase,exposure)
        signal*=np.sqrt(f/1103.)/(1.+(f/4119.)**2)
        q=self.archive[key]=f,Q,signal
        return q
    def project(self,t,i,j,n,pulse,duration):
        f,A,S=self.snapshot(t)
        w=A[i] if j<0 else A[i]-A[j]*.722
        weight=S*(n@w)*pulse.modes(duration,f)
        liv=np.flatnonzero(np.abs(weight)>.0001)
        if len(liv)>26:liv=liv[np.argpartition(abs(weight[liv]),-26)[-26:]]
        if len(liv)<1:return np.zeros(49)
        f=f[liv]
        t0=np.arange(1104)/fs
        decay=np.clip(4.13/f,.000874,.00614)
        y=np.real(weight[liv]@np.exp((2j*pi*f-1./decay)[:,None]*t0))
        y*=smooth(t0/(duration*.387+.000077))
        return nrm(y,.482)
