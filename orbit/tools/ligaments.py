"""Quasistatic bonded-cell damage under a flat press.

Six small-motion DOFs per rigid cell. Each irregular interface integrates
normal and tangential cohesive tractions over its area and second moments.
Loading is displacement-controlled with redistribution after a bond loss.
Units are mm, N, MPa. This is a reduced-order illustrative model. It does not
resolve plasticity, acoustic wave propagation or arbitrary crack nucleation.
After loss of the load path we switch to large-motion rigid dynamics.
"""
from aggregate import *
import scipy.sparse as sparse
from scipy.sparse.linalg import spsolve
def skew(x):
    x=np.asarray(x)
    r=np.zeros(x.shape[:-1]+(3,3))
    r[...,0,1]=-x[...,2];r[...,0,2]=x[...,1]
    r[...,1,0]=x[...,2];r[...,1,2]=-x[...,0]
    r[...,2,0]=-x[...,1];r[...,2,1]=x[...,0]
    return r
def jacobian(offset):
    return np.concatenate([np.broadcast_to(np.eye(3),offset.shape[:-1]+(3,3)),-skew(offset)],axis=-1)
def T(m):return np.swapaxes(m,-1,-2)
def faces_at(parts,height,tol=.042,spread=False):
    out=[]
    for i,p in enumerate(parts):
        tri=p['tri']
        for side in (0.,height):
            section=tri[np.all(abs(tri[:,:,1]-side)<tol,axis=1)]
            if len(section)==0:continue
            w=np.abs(np.cross(section[:,1]-section[:,0],section[:,2]-section[:,0])[:,1])*.5
            if w.sum()<.04:continue
            at=np.average(section.mean(1),axis=0,weights=w)
            if not spread:
                out.append([i,float(side!=0),w.sum(),*at])
                continue
            # Four-point quadrature exact for energy of linear displacement
            # at the platen. Preserve resistance to rocking of a long cap.
            p=section-at
            a=p.sum(1)
            M=(np.einsum('i,ij,ik->jk',w,a,a)+np.einsum('i,iaj,iak->jk',w,p,p))/(12*w.sum())
            D,B=np.linalg.eigh(M)
            for j in [1,2]:
                for sign in [-1,1]:
                    pos=at+sign*np.sqrt(2.*max(.0,D[j]))*B[:,j]
                    out.append([i,float(side!=0),w.sum()*.25,*pos])
    return np.array(out)
class Cohesion:
    def __init__(self,pieces,height,modulus=6720.,nu=.18,seed=447,clampF=.23,spread=.237,pad=False):
        self.parts=pieces;self.h=height;self.n=len(pieces)
        rng=np.random.default_rng(seed*435+902)
        self.x=np.stack([a['origin'] for a in pieces])
        self.bonds=contacts(pieces)
        self.nb=len(self.bonds)
        I,J,A,C,N,Q=(np.asarray(a) for a in zip(*self.bonds))
        self.a=I;self.b=J;self.area=A;self.center=C;self.normal=N
        self.scale=rng.lognormal(-.5*spread*spread,spread,len(A)).clip(.387,1.914)
        E=self.E=modulus;G=self.G=.5*E/(1+nu)
        r=C-self.x[I];s=C-self.x[J]
        # Limit very short characteristic lengths at coarse-fine seams.
        L=self.length=np.maximum(1.31,np.linalg.norm(s-r,axis=1))
        D=self.diff=np.concatenate([-jacobian(r),jacobian(s)],axis=2)
        slip=np.eye(3)*G+(E-G)*N[:,:,None]*N[:,None,:]
        k=slip*(A/L)[:,None,None]
        K=T(D)@k@D
        M=G*(np.trace(Q,axis1=1,axis2=2)[:,None,None]*np.eye(3)-Q)
        M+=(E-G)*skew(N)@Q@T(skew(N))
        M/=L[:,None,None]
        K[:,3:6,3:6]+=M;K[:,9:12,9:12]+=M
        K[:,3:6,9:12]-=M;K[:,9:12,3:6]-=M
        ids=self.ids=np.c_[I[:,None]*6+np.arange(6),J[:,None]*6+np.arange(6)]
        self.K=K
        self.rows=np.broadcast_to(ids[:,:,None],K.shape).copy()
        self.cols=np.broadcast_to(ids[:,None,:],K.shape).copy()
        # Traction evaluated at opposed points of the two principal axes
        # of each interface. Preserve the bending resistance of narrow webs.
        eig,dirs=np.linalg.eigh(Q/A[:,None,None])
        a=1.586*np.sqrt(np.maximum(0,eig[:,-1,None]))*dirs[:,:,-1]
        b=1.586*np.sqrt(np.maximum(0,eig[:,-2,None]))*dirs[:,:,-2]
        self.points=np.stack([a,-a,b,-b],axis=1)
        self.attach=faces_at(pieces,height,.00021 if pad else .042,pad)
        # Distributed elastic pads standing in for the ram and its base.
        idx=self.attach[:,0].astype(int)
        offset=self.attach[:,3:]-self.x[idx]
        self.boundary=self.attach[:,1]
        self.supportID=idx[:,None]*6+np.arange(6)
        self.B=jacobian(offset)
        self.w=E*self.attach[:,2]/np.maximum(abs(offset[:,1]),2.45)
        diag=np.array([clampF,1.,clampF])
        terms=T(self.B)@(self.B*diag[:,None])*self.w[:,None,None]
        bnd=np.broadcast_to(self.supportID[:,:,None],terms.shape)
        shape=(6*self.n,6*self.n)
        self.fixed=sparse.coo_matrix((terms.ravel(),(bnd.ravel(),T(bnd).ravel())),shape).tocsc()
        self.fixed+=sparse.eye(6*self.n,format='csc')*E*.00000051
        self.f=np.zeros(6*self.n)
        np.add.at(self.f,self.supportID,-self.B[:,1,:]*(self.boundary*self.w)[:,None])
        print('bond model',self.n,'nodes',len(I),'interfaces',sum(self.boundary),'upper supports',len(self.boundary)-sum(self.boundary),'lower')
    def calculate(self,active):
        rows=self.rows[active].ravel();cols=self.cols[active].ravel()
        H=sparse.coo_matrix((self.K[active].ravel(),(rows,cols)),self.fixed.shape).tocsc()+self.fixed
        q=spsolve(H,self.f)
        path=q[self.supportID]
        movement=np.sum(path*self.B[:,1,:],axis=1)
        traction=(movement+self.boundary)*self.w
        reaction=np.dot(traction,self.boundary)
        if not np.isfinite(reaction):raise ValueError('Invalid force')
        v=q[self.ids]
        du=np.einsum('ijk,ik->ij',self.diff,v)
        curvature=v[:,9:]-v[:,3:6]
        dx=du[:,None,:]+np.cross(curvature[:,None,:],self.points)
        opening=np.sum(dx*self.normal[:,None,:],axis=2)
        stress=opening*self.E/self.length[:,None]
        shear=np.linalg.norm(dx-opening[:,:,None]*self.normal[:,None,:],axis=2)*self.G/self.length[:,None]
        return q.reshape(-1,6),reaction,stress,shear
    def run(self,limit=.49,tensile=3.1,shear=6.2,compression=32.,stop=.41,steps=284):
        valid=np.ones(self.nb,dtype=bool)
        displacement=0.
        events=[];samples=[];peak=0
        damage=np.full(self.nb,-1)
        lastOK=None;self.history=[]
        for i in range(steps):
            q,K,s,t=self.calculate(valid)
            self.history.append(q.astype('f'))
            P=np.maximum(0,-s)
            Tn=np.maximum(0,s)
            # Unified initiation criterion for tensile opening, confined
            # shear and local compressive failure. Tested at all four points.
            demand=np.sqrt((P/compression)**2+(Tn/tensile)**2+
                  (np.maximum(0,t-.227*P)/shear)**2)
            risk=demand.max(1)/self.scale
            risk[~valid]=0.
            if K<1.e-5:break
            critical=1./max(1e-9,risk.max())
            if critical>limit:break
            samples.append((displacement,displacement*K,i))
            if peak>0 and K*displacement<peak*stop:break
            displacement=max(displacement,critical)
            force=K*displacement
            lastOK=q*displacement
            peak=max(peak,force)
            samples.append((displacement,force,i))
            fail=valid&(risk*displacement>=.997)
            idx=np.flatnonzero(fail)
            if len(idx)==0:raise ValueError('No trigger')
            damage[fail]=len(events)
            valid[fail]=False
            events.append(dict(d=displacement,F=force,idx=idx,step=i))
            if i%20==0:print('iteration',i,'stroke %.5f load %.2f'%(displacement,force),'lost',(~valid).sum())
        if not events:raise ValueError('No ligament damage')
        print('damage solution',round(peak),'N',round(displacement,5),'mm',len(events),'events',(~valid).sum(),'failed')
        self.events=events;self.damage=damage;self.samples=np.array(samples)
        self.dx=lastOK;self.limit=displacement;self.peak=peak
        return self
