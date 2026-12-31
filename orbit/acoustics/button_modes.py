"""Short modes of a candy before and after each new cut.

Re-use the actual polyhedra, mass axes, joint midplanes, intact edge set
and break order. The acoustic model uses physical inertia (not the extra
solver inertia used for slow compression). Patch moduli and damping are
fitted for foley. This is a small-signal model around the rest geometry.
"""
import json, pickle, sys
import numpy as np
from scipy.linalg import eigh
from field import job_path, BAKE

def cross_matrix(v):
    x,y,z=v
    return np.array([[0,-z,y],[z,0,-x],[-y,x,0]])

class Lentil:
    def __init__(self,template,scale):
        p=template['pieces']
        n=len(p)
        center=np.array([e['center'] for e in p])*scale
        self.N=6*n
        self.K=np.zeros((self.N,self.N))
        self.joints={}
        self.mass=np.zeros((n,6,6))
        self.drive=np.zeros(self.N)
        self.loud=np.zeros(self.N)
        self.sugar=np.zeros(self.N)
        # Transform to mass-normalized coordinates. Each piece has its
        # own non-diagonal inertia tensor in the mould frame.
        for j,piece in enumerate(p):
            g=piece['V']*scale**3*(.00147 if piece['skin'] else .001279)
            a=piece['axes']
            mat=self.mass[j]
            mat[:3,:3]=np.eye(3)/np.sqrt(g)
            mat[3:,3:]=(a/np.sqrt(piece['moments']*g*scale**2))@a.T
            if piece['skin']:self.sugar[6*j:6*j+6]=1.
            # Signed areas of all exterior facets. A vibrating edge
            # without an exposed face is coupled through its neighbours.
            for face in piece['faces']:
                if face['key']>=0:continue
                X=piece['points'][face['ix']]*scale
                c=np.mean(X,axis=0)
                A=np.sum(np.cross(X,np.roll(X,-1,axis=0)),axis=0)*.5
                if np.dot(A,c-center[j])<0:A*=-1
                q=mat@np.r_[A,np.cross(c-center[j],A)]
                self.loud[6*j:6*j+6]+=q*(.53+.47*max(0.,np.dot(c,[0,.72,.48])/(scale*5.)))
                self.drive[6*j:6*j+6]+=q*max(0.,c[1]/(scale*3.5))**5
        for f in template['links']:
            i,j=f['a'],f['b']
            axis=f['n']/np.linalg.norm(f['n'])
            along=f['axis']-axis*np.dot(f['axis'],axis)
            along/=np.linalg.norm(along)
            base=np.stack((axis,along,np.cross(axis,along)))
            c=f['pos']*scale
            B=np.zeros((6,12))
            for l,k in enumerate((i,j)):
                D=np.zeros((6,6))
                D[:3,:3]=D[3:,3:]=base
                D[:3,3:]=-base@cross_matrix(c-center[k])
                B[:,6*l:6*l+6]=((-1)**l)*D@self.mass[k]
            h,w=f['t']*scale,f['w']*scale
            # Translation, two shear directions, torsion and both bends.
            # N/mm, g and seconds. The two layers have different loss.
            E=212. if f['sugar'] else 63.
            k=1.e6*E*(scale*f['area']/f['L'])
            J=k*np.array([1.,.365,.365,.298*(h*h+w*w)/12.,w*w/12.,h*h/12.])
            S=(B.T*J)@B
            dof=np.r_[6*i:6*i+6,6*j:6*j+6]
            self.K[np.ix_(dof,dof)]+=S
            self.joints[tuple(sorted((i,j)))]=(dof,S,B)
        # All six rigid modes must survive mass normalization.
        rigid=np.zeros((self.N,6))
        for i,c in enumerate(center):
            U=np.eye(6);U[:3,3:]=-cross_matrix(c)
            rigid[6*i:6*i+6]=np.linalg.solve(self.mass[i],U)
        err=np.max(np.abs(self.K@rigid))/(np.max(np.abs(self.K))*np.max(np.abs(rigid)))
        if err>1.e-10:raise ArithmeticError(err)
        self.maxErr=err

    def release(self,i,j):
        dof,S,B=self.joints.pop(tuple(sorted((i,j))))
        self.K[np.ix_(dof,dof)]-=S
        impulse=np.zeros(self.N)
        impulse[dof]=B[0]+.26*B[1]-.17*B[2]
        return impulse

    def response(self,pulse):
        e,V=eigh(self.K,check_finite=False,subset_by_value=((2*np.pi*216)**2,(2*np.pi*17920)**2))
        f=np.sqrt(e)/(2*np.pi)
        sig=pulse@V
        # Monopole + finite-wavelength residual. Highest modes roll off
        # when their patches move in opposition and cancel in the air.
        c=self.loud@V
        power=np.sqrt((V*V).T@(self.loud*self.loud))
        rho=np.sqrt(c*c+(.19+f/27800.)**2*power**2)
        amp=rho*sig/(1.+(f/11210.)**2)**.78
        glaze=(V*V).T@self.sugar
        if not len(e) or np.max(np.abs(amp))<1.e-8:return np.zeros((0,3))
        idx=np.argsort(-np.abs(amp))[:9]
        amp/=max(1.e-6,np.linalg.norm(amp))
        tau=1./(196.+np.pi*f*(.123-.073*glaze))
        return np.stack([f,amp,tau],axis=1)[idx]

def source(seed):
    info=json.loads((job_path('dragee',seed)/'validation.json').read_text())
    return BAKE/'dragee'/info['origin']

def compute(seed):
    folder=source(seed)
    with open(folder/'batch.pkl','rb') as f:info=pickle.load(f)
    raw=np.loadtxt(folder/'sounds.dat')
    breaks=raw[raw[:,0]==0]
    items=info['items'];ids=info['ids']
    di=[]
    for it in items:di.append(Lentil(info['templates'][it['pattern']],it['s']))
    Z=np.zeros((len(items)+len(breaks),9,3))
    for i,s in enumerate(di):
        a=s.response(s.drive)
        Z[i,:len(a)]=a
    for k,(_,t,x,y,*_) in enumerate(breaks):
        item,_,a=ids[int(x)]
        item2,_,b=ids[int(y)]
        assert item==item2
        obj=di[item]
        p=obj.release(a,b)
        a=obj.response(p)
        Z[k+len(items),:len(a)]=a
    assert np.isfinite(Z).all() and np.all(np.diff(breaks[:,1])>=0)
    print('coating',seed,'cells',len(ids),'seams',len(breaks),'rigid',max(d.maxErr for d in di),
          'intact',np.round(Z[:len(items),0,0]).astype(int))
    ok=Z[:,0,0]>0
    print('audible',ok.sum(),np.percentile(Z[ok,0,0],[2,25,50,75,98]).round())
    return Z,breaks[:,1],np.array([it['s'] for it in items])

def response(seed,redo=False):
    path=BAKE/'button-spectra'
    path.mkdir(exist_ok=True)
    dest=path/(str(seed)+'.npz')
    import pathlib
    inputs=[pathlib.Path(__file__),source(seed)/'batch.pkl',source(seed)/'sounds.dat']
    if redo or not dest.is_file() or any(f.stat().st_mtime_ns>dest.stat().st_mtime_ns for f in inputs):
        Z,t,scales=compute(seed)
        np.savez_compressed(dest,spectrum=Z,t=t,scales=scales)
    with np.load(dest) as a:return a['spectrum'],a['t'],a['scales']

if __name__=='__main__':
    for seed in sys.argv[1:] or ['52','73']:response(int(seed),True)
