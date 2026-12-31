"""Small-signal modes of the *current* thin shell, over its full forming mesh.

For each chosen pose, linearize around the deformed surface (plane-stress
CST, lumped mass, dihedral hinges). Use the two rigid seam constraints of
the forming model. Discrete inter-sheet contacts and lossy supports are
proxies; assembly does not include residual stress or a coupled air solve.
Export normal participation, modal losses and radiation data, not audio.
"""
import os
os.environ['OPENBLAS_NUM_THREADS']='1'
os.environ['VECLIB_MAXIMUM_THREADS']='1'
from field import *
from scipy.sparse import coo_matrix,csr_matrix,eye,diags,block_diag
from scipy.sparse.linalg import eigsh,splu,LinearOperator
from scipy.spatial import cKDTree
from scipy.linalg import eigh
import time

def dot(a,b):
    return np.einsum('...i,...i->...',a,b)
def length(a):
    return np.maximum(np.sqrt(dot(a,a)),1.e-12)
def direction(a):
    return a/length(a)[...,None]
def faces(shape):
    h,w=shape
    y,x=np.mgrid[:h-1,:w]
    a=(w*y+x).ravel();b=(y*w+(x+1)%w).ravel()
    c=a+w;d=b+w
    return np.r_[np.stack([a,b,np.where(y.ravel()%2,d,c)],1),
                 np.stack([np.where(y.ravel()%2,a,b),d,c],1)]
def hinges(tri,n):
    a,b,c=np.concatenate([np.roll(tri,r,axis=1)for r in range(3)]).T
    f=np.tile(np.arange(len(tri)),3)
    edge=np.minimum(a,b)*n+np.maximum(a,b)
    order=np.argsort(edge)
    over=np.where(np.diff(edge[order])==0)[0]
    i,j=order[over],order[over+1]
    assert np.all((a[i]==b[j])&(a[j]==b[i]))
    return a[i],b[i],c[i],c[j],f[i],f[j]

def gradient(ids,axes,n):
    # axes[tr,ind,xyz] each row is a quadratic energy term.
    m=len(ids)
    col=(ids[:,:,None]*3+np.arange(3)).reshape(m,-1)
    return csr_matrix((axes.ravel(),col.ravel(),np.arange(m+1)*col.shape[1]),shape=(m,n*3))
def rigid(r,m):
    # Retain six mass-orthonormal rigid motions of each rolled end.
    c=np.average(r,axis=0,weights=m)
    d=r-c
    phi=np.tile(np.eye(3),(len(d),1,1))
    h=np.concatenate([phi,np.cross(phi,d[:,None]).transpose(0,2,1)],axis=2).reshape(-1,6)
    h*=np.sqrt(np.repeat(m,3))[:,None]
    return csr_matrix(np.linalg.qr(h)[0])
def gather(n,tri,x):
    g=np.zeros((n,)+x.shape[1:])
    for j in range(3):np.add.at(g,tri[:,j],x/3)
    return g

class Bell:
    def __init__(self,seed,subject="can"):
        import os
        self.subject=subject
        folder=os.getenv('CANJOB' if subject=='can' else 'VJOB',str(seed))
        self.folder=BAKE/subject/folder
        self.key=str(seed)
        self.out=BAKE/'soundfield'/(subject+'-'+folder)
        self.out.mkdir(exist_ok=True,parents=True)
        self.record=json.loads((self.folder/'track.json').read_text())
        self.frames=self.record['frames'];self.fps=self.record['fps']
        self.rest=np.load(self.folder/'ref.npy').astype(float)*.001
        self.poses=np.load(self.folder/'poses.npy',mmap_mode='r')
        self.h,self.w,w=self.rest.shape
        self.n=n=self.h*self.w
        self.rho,self.E,self.nu=2710.,6.9e10,.33
        self.tri=tri=faces(self.rest.shape[:2])
        self.edges=hinges(tri,n)
        a,b,c=self.rest.reshape(n,4)[tri,:3].transpose(1,0,2)
        self.A=length(np.cross(b-a,c-a))*.5
        self.thick=self.rest.reshape(n,4)[tri,3].mean(1)
        foot,lip=1.763,3.054
        self.spec={}
        if subject!='can':
            self.spec=s=json.loads((self.folder/'parameters.json').read_text())
            self.rho,self.E,self.nu=s['density']*1.e6,s['young']*1.e6,s['nu']
            foot,lip=s['baseMass'],s['lipMass']
        self.m=gather(n,tri,self.A*self.rho*self.thick)
        self.m[:self.w]+=.001*foot/self.w;self.m[-self.w:]+=.001*lip/self.w
    def assemble(self,k):
        now=self.poses[k].reshape(self.n,4)
        p=now[:,:3].astype('d')*.001
        tri,E,nu,n,w=self.tri,self.E,self.nu,self.n,self.w
        # Consistent tangent membrane stiffness for a patch with unit area
        # stretch at the current pose. Local thickness follows the area ratio.
        a,b,c=p[tri].transpose(1,0,2)
        z=np.cross(b-a,c-a)
        area=.5*length(z)
        x=direction(b-a);z=direction(z);y=np.cross(z,x)
        t=self.thick*np.clip(self.A/area,.67,1.48)
        dx=np.stack([dot(x,b-a),dot(x,c-b),dot(x,a-c)],1)
        dy=np.stack([dot(y,b-a),dot(y,c-b),dot(y,a-c)],1)
        gx=np.roll(dy,-1,axis=1)/(2*area)[:,None]
        gy=-np.roll(dx,-1,axis=1)/(2*area)[:,None]
        g1=gx[:,:,None]*x[:,None];g2=gy[:,:,None]*y[:,None]
        g3=gx[:,:,None]*y[:,None]+gy[:,:,None]*x[:,None]
        vol=area*t
        scale=np.sqrt(E*vol*.5)[:,None,None]
        strain=np.concatenate([(g1+g2)*(scale/np.sqrt(1-nu)),(g1-g2)*(scale/np.sqrt(1+nu)),g3*(scale/np.sqrt(1+nu))])
        B=gradient(np.tile(tri,(3,1)),strain,n)
        K=B.T@B
        ia,ib,ic,id,l,r=self.edges
        axis=p[ib]-p[ia];L=length(axis)
        gc=z[l]*(-.5*L/area[l])[:,None]
        gd=z[r]*(-.5*L/area[r])[:,None]
        gb=-(gc*dot(p[ic]-p[ia],axis)[:,None]+gd*dot(p[id]-p[ia],axis)[:,None])/(L*L)[:,None]
        ga=-gc-gd-gb
        theta=np.arccos(np.clip(dot(z[l],z[r]),-1.,1.))
        h=(t[l]+t[r])*.5
        kappa=(E/(12*(1-nu*nu)))*h**3*L**2/(area[l]+area[r])
        kappa*=1.+np.minimum(1.4,.56*theta)
        bend=gradient(np.stack([ia,ib,ic,id],1),np.stack([ga,gb,gc,gd],1)*np.sqrt(kappa)[:,None,None],n)
        K+=bend.T@bend
        gap=self.frames[k]['gap']*.001
        force=self.frames[k]['force']
        # Bed and ram compliance. A separated rolled end must be free to ring.
        touch=np.clip(1.-np.minimum(np.abs(p[:,1]),np.abs(gap-p[:,1]))/.000317,0.,1.)
        touch[:w]=.94;touch[-w:]=.92*min(1,max(force,0)/117.)**.3
        if self.spec:
            s=self.spec
            r=np.hypot(p[:,0]-.001*s['offset'],p[:,2])
            # Continuous contact fades at a separating circular tool edge.
            foot=p[:,1].copy();foot[:w]-=.001*s['foot']
            head=gap-p[:,1];head[-w:]-=.001*s['lip']
            body=np.maximum(.00044,.001*self.rest.reshape(-1,4)[:,3]*1200.)
            primary=sat(1.-np.abs(foot)/body)
            load=sat(force/284.)**.25
            upper=sat(1.-np.abs(head)/body)*sat((.001*s['die']-r+.00067)/.00157)*load
            touch=np.maximum(primary,upper)
            # In-plane reaction distributed along the rolled base.
            touch[:w]=np.maximum(touch[:w],.057)
        su=touch[:,None]*np.array([.011,1,.011])*1.74e7/w
        K+=diags(su.ravel())
        # Frictionless normal penalty only between distinct sheets.
        pair=cKDTree(p).query_pairs(.000655,output_type='ndarray')
        d,e=pair.T
        if len(d):
            sep=np.abs(d%w-e%w)
            mask=(abs(d//w-e//w)>2)|(np.minimum(sep,w-sep)>2)
            d=d[mask];e=e[mask]
            if len(d):
                weight=sat(1.-length(p[d]-p[e])/.000655)
                react=direction(p[d]-p[e])*np.sqrt(2.52e5*weight)[:,None]
                contact=gradient(np.stack([d,e],1),np.stack([react,-react],1),n)
                K+=contact.T@contact
                np.maximum.at(touch,d,.71*weight);np.maximum.at(touch,e,.71*weight)
        T=block_diag((rigid(p[:w],self.m[:w]),eye(3*(n-2*w)),rigid(p[-w:],self.m[-w:])),format='csr')
        mapped=diags(1/np.sqrt(self.m.repeat(3)))@T
        A=(mapped.T@K@mapped).tocsc()
        normal=direction(gather(n,tri,area[:,None]*z))
        weights=gather(n,tri,area)
        work=sat(now[:,3]/.097)
        return p,A,mapped,normal,weights,touch,work,len(d)
    def solve(self,k,count,save=True):
        path=self.out/f'{k:04d}-{count}.npz'
        if path.exists() and save and not os.getenv('RECALC'):return
        start=time.perf_counter()
        p,A,mapped,normal,weights,touch,work,pairs=self.assemble(k)
        ready=time.perf_counter()
        # Inverse iteration with a fixed starting vector. Frequencies and
        # modes near 0 ... 4 kHz radiate the low and mid shell response.
        v0=np.random.default_rng(7123).standard_normal(A.shape[0])
        factor=splu(A,permc_spec='MMD_AT_PLUS_A',diag_pivot_thresh=0.,options={'SymmetricMode':True})
        made=time.perf_counter()
        op=LinearOperator(A.shape,matvec=factor.solve,matmat=factor.solve,dtype=float)
        lam,vec=eigsh(A,k=count,which='LM',sigma=0.,tol=2.8e-6,v0=v0,OPinv=op,ncv=count+max(17,count//4))
        dt=time.perf_counter()-made
        error=np.linalg.norm(A@vec-vec*lam,axis=0)/lam
        f=np.sqrt(lam.clip(1))/(2*pi)
        motion=(mapped@vec).reshape(self.n,3,count)
        kinetic=np.sum(motion*motion,axis=1)*self.m[:,None]
        contact=touch@kinetic
        loss=work@kinetic
        normalVel=np.einsum('vj,vjk->vk',normal,motion)
        # Integrate outward volume velocity with propagation delay toward
        # six close microphone positions. Soft visibility instead of sharp
        # acoustic shadows across small surface features.
        receivers=np.array([[np.cos(a),.18,np.sin(a)]for a in np.arange(6)*pi/3])*.256+p.mean(0)
        radiation=[]
        for mic in receivers:
            ray=mic-p;dist=length(ray)
            weight=weights/np.maximum(.08,dist)*(.49+.51*dot(direction(ray),normal))
            receiver=-1j*2*pi*f
            transfer=receiver[None]*np.exp(dist[:,None]*receiver[None]/343.)
            radiation.append(np.sum(transfer*weight[:,None]*normalVel,axis=0))
        radiation=np.array(radiation)
        print('k',k,'time %.2f + %.2f + %.2f'%(ready-start,made-ready,dt),'f',np.round(f[[0,2,6,len(f)//2,-1]],1),'Hz, residual %.3g'%max(error),'contacts',pairs,'participation',np.round(np.percentile(abs(radiation),[14,50,87]),4),flush=True)
        assert np.isfinite(radiation).all() and min(lam)>0. and max(error)<.003
        if save:np.savez(path,f=f,radiation=radiation,contact=contact,loss=loss,shape=normalVel.astype('f'),err=error)
    def keys(self):
        sel={int(np.round(e['t']*self.fps)) for e in self.record['events'] if e['kind'] in ('contact','buckle','fold','collapse','springback')}
        sel.update(range(int(.512*self.fps),int(3.41*self.fps),int(.154*self.fps)))
        bottom=next(e['t'] for e in self.record['events'] if e['kind']=='bottom')
        if bottom>3.65:
            sel.update(range(round(3.41*self.fps),round(bottom*self.fps),max(1,round(.093*self.fps))))
            sel.add(round(bottom*self.fps))
        if self.spec:
            # Take the undeformed response and the release transient too.
            sel.update([0,len(self.frames)-1])
            sel.update(min(len(self.frames)-1,round(e['t']*self.fps)+2)
                       for e in self.record['events'] if e['kind'] in ('buckle','collapse','release'))
        return sorted(sel)
if __name__=='__main__':
    seed=int(sys.argv[1])
    bell=Bell(seed,os.getenv('FORM','can'))
    print(bell.subject,seed,'mass %.5fg'%(1000*sum(bell.m)),'nodes',bell.n,flush=True)
    for k in (list(map(int,sys.argv[3:])) or bell.keys()):
        bell.solve(k,int(sys.argv[2]))
