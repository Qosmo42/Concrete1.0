"""Modes of an initially curved elastic steel wire. Six DOFs per node.
The helix and the bed contacts follow the same deflection as the scene.
Units m, N, rad and kg. Damping and end support compliance are estimates.
"""
import time
from field import *
from coil import Winding
from scipy.linalg import eigh
from scipy.interpolate import interp1d

def element(T,L,E,G,I,A):
    # Local shear-flexible bending, torsion, extension. Transform both
    # rotations and translations with the local frame of the segment.
    n=len(T)
    u=T
    v=np.stack((-u[:,2],np.zeros(n),u[:,0]),axis=1)
    v/=np.linalg.norm(v,axis=1)[:,None]
    Q=np.stack((u,v,np.cross(u,v)),axis=1)
    R=np.zeros((n,12,12))
    for j in range(0,12,3):R[:,j:j+3,j:j+3]=Q
    M=np.zeros((n,12,12))
    for j,k in [(0,E*A/L),(3,G*(2*I)/L)]:
        M[:,j,j]=M[:,j+6,j+6]=k
        M[:,j,j+6]=M[:,j+6,j]=-k
    eta=12*E*I/(.887*G*A*L**2)
    y=E*I/(L*(1+eta))
    a=12*y/L**2;b=6*y/L;c=(4+eta)*y;d=(2-eta)*y
    for j,k,sign in [(1,5,1.),(2,4,-1.)]:
        M[:,j,j]=M[:,j+6,j+6]=a
        M[:,j,j+6]=M[:,j+6,j]=-a
        M[:,k,k]=M[:,k+6,k+6]=c
        M[:,k,k+6]=M[:,k+6,k]=d
        for i in (k,k+6):
            M[:,i,j]=M[:,j,i]=sign*b
            M[:,i,j+6]=M[:,j+6,i]=-sign*b
    return R.transpose(0,2,1)@M@R

def solve(model,X,h,free=False,limit=124):
    r=model.core*.0005
    Y=X*.001
    E=206.e9;G=79.4e9;rho=7810.
    A=pi*r**2;I=A*r*r*.25
    n=len(Y)
    d=np.diff(Y,axis=0)
    length=np.linalg.norm(d,axis=1)
    T=d/length[:,None]
    K=element(T,length,E,G,I,A)
    L=np.zeros(n)
    L[:-1]+=.5*length
    L[1:]+=.5*length
    J=L*rho*A
    # Lump translational and rotary inertia. The small endpoint terms
    # stand for the cut, not an additional concentrated end weight.
    M=np.empty((n,6))
    M[:,:3]=J[:,None]
    M[:,3:]=J[:,None]*(L[:,None]**2/24+r*r*.316)
    K0=np.zeros((n*6,n*6))
    for j in range(n-1):
        k=6*j;K0[k:k+12,k:k+12]+=K[j]
    B=np.zeros_like(K0)
    foot=np.zeros((2,n))
    # Opposed turns and end platens contribute normal and tangential
    # stiffness only where the corresponding clearances actually close.
    low=X[:,1]-model.d*.5;high=h-X[:,1]-model.d*.5
    for kind,gap in enumerate((low,high)):
        if kind and free:continue
        weights=smooth((.13-np.maximum(.0,gap))/.129)**1.7
        if kind:weights*=smooth((model.tool+.43-np.hypot(X[:,0],X[:,2]))/.74)
        for i in np.flatnonzero(weights>.0001):
            k=6*i
            strength=L[i]*weights[i]*(2.9e9 if model.cone else 4.25e9)
            if free:strength*=.17
            foot[kind,i]=strength
            B[k:k+3,k:k+3]+=np.diag([.061,1.,.061])*strength
    pairs=0
    if not model.cone:
        for i in range(n-1):
            a=i+round((n-1)/model.turns)
            if a>=n:break
            j=min(n-2,a)
            # Linear contact point at a pitch, with shape-function
            # interpolation on the neighbouring beam element.
            s=(n-1)/model.turns+i-j
            u=X[i]-X[j]-(X[j+1]-X[j])*s
            delta=np.linalg.norm(u)
            # Approximate angular displacement of the two contact normals.
            weight=smooth((model.d+.29-delta)/.19)
            if weight<1.e-5:continue
            pairs+=1
            m=u/delta
            W=(.91*np.outer(m,m)+np.eye(3)*.063)*weight*L[i]*1.52e9
            for ix,v in ((i,1.),(j,s-1.),(j+1,-s)):
                for iy,w in ((i,1.),(j,s-1.),(j+1,-s)):
                    B[6*ix:6*ix+3,6*iy:6*iy+3]+=v*w*W
    # Symmetric diagonal scaling. Low modes restricted to the acoustic
    # pass band. The high axial branch is not extrapolated into the band.
    sq=1/np.sqrt(M.ravel())
    R=(K0+B)*sq[None,:]*sq[:,None]
    values,U=eigh(R,subset_by_index=(0,limit-1),driver='evr',check_finite=False)
    f=np.sqrt(np.maximum(values,.0))/(2*pi)
    U*=sq[:,None]
    fraction=sat(np.sum(U*(B@U),axis=0)/np.maximum(.1,values))
    # Fractional energy in the end contacts and in the paint substantially
    # alters the lifetimes. Short waves lose more to the coating.
    cover=.00094 if model.cone else .0031
    loss=cover+(.027 if model.cone else .032)*fraction**.79
    loss+=.00084*(f/9162.)**1.34
    rate=pi*f*loss+2.54+(3.22 if not free else .36)
    # Radiation of the moving wire in three directions. Integrate the
    # phase variation at a finite source distance across the windings.
    V=U.reshape(n,6,-1)[:,:3]
    acoustic=[]
    for eye in [(-.174,.151,.327),(.12,.137,.376),(-.08,.078,.408)]:
        ray=np.array(eye)[None,:]-Y
        D=np.linalg.norm(ray,axis=1)
        incidence=np.einsum('ij,ijk->ik',ray/D[:,None],V)
        z=J[:,None]/D[:,None]*np.exp(-2j*pi*f[None,:]*(D[:,None]-D.mean())/343.)
        acoustic.append(np.sum(z*incidence,axis=0))
    signal=np.stack(acoustic)
    tool=foot@V[:,1,:]/np.maximum(2*pi*f,1.)**2
    transfer=signal.mean(0)+.173*(signal[0]-signal[2])+.153j*signal[1]
    transfer+=.617*tool[0]-.248j*tool[1]
    weight=(f/(f+144))**2.16*(np.maximum(1.,f)/1250.)**.587
    weight/=1.+(f/(9362. if model.cone else 6472.))**2
    transfer*=weight*smooth((18537.-f)/3190.)
    return dict(f=f,rate=rate,weight=fraction,motion=V,output=transfer,foot=foot,length=J,xyz=X,pairs=pairs)

def cache(seed):
    folder=job_path('coil',seed)
    name=folder/'resonance.npz'
    if name.exists() and name.stat().st_mtime>=max((folder/'track.json').stat().st_mtime,Path(__file__).stat().st_mtime):return name
    start=time.monotonic()
    r=Winding(seed)
    # More trials near coil bind, where the active length changes fastest.
    u=np.linspace(0,1,39)
    q=1.-(1.-u)**1.62
    q=np.r_[-.01,q]
    H=r.height-np.maximum(0,q)*r.travel
    P=r.shape(H)
    # Vary the angular segment count for the two different radii.
    n=round(r.turns*(27 if r.cone else 21))+1
    X=interp1d(r.u,P,axis=1,kind='cubic')(np.linspace(0,r.turns,n))
    solution=[]
    for i,(x,h) in enumerate(zip(X,H)):
        frame=solve(r,x,h,i==0)
        if i%7==0 or i==1 or i==len(X)-1:
            print('modes',seed,i,'free',i==0,'pairs',frame['pairs'],'contact',np.count_nonzero(frame['foot']),'lowest',np.round(frame['f'][:4],1),'last',int(frame['f'][-1]),'time',round(time.monotonic()-start,2),flush=True)
        solution.append(frame)
    out={k:np.array([z[k] for z in solution])for k in solution[0]}
    out.update(height=H,deflection=q,nodes=np.linspace(0,r.turns,n))
    for k,x in out.items():
        assert np.isfinite(x).all()
        if x.dtype==np.float64:out[k]=x.astype('f')
    np.savez(name,**out)
    return name
if __name__=='__main__':
    for seed in (map(int,sys.argv[1:]) if len(sys.argv)>1 else [52,48]):print(cache(seed))
