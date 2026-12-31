"""Acoustic reference modes of a free, an interlocked and a torn hollow
construction brick. Independent of the time step and the crushing modes.
The square corners here stand in for the mould radii.
"""
from field import *
import rim
from scipy import sparse
from scipy.sparse.linalg import eigsh,splu,LinearOperator
from scipy.spatial import cKDTree
from itertools import product
import time

E,nu,rho=2.14e9,.356,1048.
def make_grid(step,torn=False):
    # Align nodes with both skins, the roof, and the six internal ribs.
    def span(values):
        f=[]
        for a,b in zip(values,values[1:]):
            n=max(1,round((b-a)/step))
            f.extend(np.linspace(a,b,n+1)[:-1])
        return np.array(f+[values[-1]])
    def mirror(vals):
        return span([-t for t in vals[1:][::-1]]+vals)
    x=mirror([0.,.2645,7.7355,8.2645,14.585,15.895])
    y=span([0.,.169,2.56,8.325,9.6,11.33])
    z=mirror([0.,3.02,6.585,7.895])
    X,Y,Z=np.meshgrid(*[.5*(r[1:]+r[:-1]) for r in (x,y,z)],indexing='ij')
    outside=(abs(Z)>6.585)|(abs(X)>14.585)
    roof=(Y>8.325)&(Y<9.6)
    tubeX=abs(abs(X)-8)
    rib=(np.minimum(tubeX,abs(X))<.2645)&(Y>2.56)&(abs(Z)>3.02)
    rs=np.sqrt(np.minimum(tubeX,abs(X))**2+Z*Z)
    sleeve=(rs>=2.382)&(rs<3.159)&(Y>.169)
    stud=(abs(abs(X)-8)-4)**2+(abs(Z)-4)**2<2.354**2
    cell=((Y<=9.6)&(outside|sleeve|rib))|roof|((Y>9.6)&stud)
    if torn:
        cut=.396*(Y-4.8)-.136*Z+.127*np.sin(1.71*Y+.876*Z)
        cell&=X>cut
    ix=np.argwhere(cell)
    vertices=ix[:,None,:]+rim.corner
    nodes,direct=np.unique(vertices.reshape(-1,3),axis=0,return_inverse=True)
    i,j,k=nodes.T
    coords=.001*np.stack((x[i],y[j],z[k]),axis=1)
    return coords,direct.reshape(-1,8)

def blocks(points,elems):
    # Consistent mass. Re-use a stiffness matrix for equal rectangular
    # elements, with each edge rounded to a nanometre for the lookup.
    diag=points[elems[:,-1]]-points[elems[:,0]]
    widths,mapping=np.unique(np.round(diag,9),axis=0,return_inverse=True)
    basis=widths[:,None,:]*rim.corner[None]
    K,M=rim.solid(basis,material=(E,nu,rho))
    def place(A,k):
        i=np.broadcast_to(k[:,:,None],(len(k),k.shape[1],k.shape[1]))
        j=i.transpose(0,2,1)
        return sparse.coo_matrix((A[mapping.ravel()].ravel(),(i.ravel(),j.ravel()))).tocsc()
    cells=(3*elems[:,:,None]+np.arange(3)).reshape(-1,24)
    return place(K,cells),place(M,elems)

def radiation(points,cells,shape,f):
    side={}
    for axis in range(3):
        for positive in [0,1]:
            select=np.flatnonzero(rim.corner[:,axis]==positive)
            for ids in cells[:,select]:
                key=tuple(ids)
                if key in side:del side[key]
                else:side[key]=axis,positive
    code=np.array(list(side.values()))
    surface=np.array(list(side.keys()))
    x=points[surface]
    normals=np.eye(3)[code[:,0]]*(2.*code[:,1:2]-1.)
    area=np.linalg.norm(np.cross(x[:,1]-x[:,0],x[:,2]-x[:,0]),axis=1)
    centers=x.mean(1)
    motion=np.einsum('ek,ekn->en',normals,shape[surface].mean(1))*area[:,None]
    # Finite-difference acceleration and modal spatial cancellation.
    radiated=[]
    for point in [[-.051,.119,.31],[.248,.096,-.221],[.238,.096,.312],[-.034,.286,-.214]]:
        ray=point-centers
        dist=np.linalg.norm(ray,axis=1)
        agree=np.sum(ray*normals,axis=1)/dist
        df=dist-np.linalg.norm(point)
        w=(.419+.581*np.clip(agree,0.,1.))/dist
        phase=np.exp(-2j*pi/343.*df[:,None]*f[None,:])
        radiated.append(((motion*phase).T@w)/(area@w))
    return np.array(radiated)

def solve(step,torn,seat=0.):
    points,elems=make_grid(step,torn)
    K,mass=blocks(points,elems)
    M=sparse.kron(mass,sparse.eye(3),format='csc')
    print('step',step,'n',len(elems),K.shape[0],'dof','mass(g)',round(mass.sum()*1000,5),flush=True)
    if seat>0.:
        weight=mass.sum(1).A1
        y=points[:,1]*1000.
        strength=weight*np.exp(-.5*(y/.281)**2)
        strength+=weight*np.exp(-.5*((y-11.33)/.321)**2)
        strength/=strength.sum()
        mount=seat*strength[:,None]*[.26,1.,.26]
        K+=sparse.diags(mount.ravel(),format='csc')
    sigma=-(pi*2.*1741.)**2
    start=time.time()
    factor=splu(K-sigma*M,permc_spec='MMD_AT_PLUS_A',diag_pivot_thresh=0.,options={'SymmetricMode':True})
    op=LinearOperator(K.shape,matvec=factor.solve,dtype='d')
    values,U=eigsh(K,M=M,OPinv=op,sigma=sigma,k=22,which='LM',v0=np.random.default_rng(2109).normal(size=K.shape[0]),tol=3.e-8)
    low=0 if seat else 6
    err=np.linalg.norm((K@U-(M@U)*values)[:,low:],axis=0)/np.linalg.norm((K@U)[:,low:],axis=0)
    f=np.sqrt(np.maximum(0.,values[low:]))/(2*pi)
    print('elapsed',round(time.time()-start,2),'residual',err.max(),'frequencies',f.round(),flush=True)
    shape=U[:,low:].reshape(len(points),3,-1)
    transfer=radiation(points,elems,shape,f)
    return dict(mass=mass.sum(),points=points*1000.,U=shape.astype('f'),transfer=transfer,f=f)

def modes(step=.544,torn=False,seat=0.):
    stem=BAKE/'bricks'/('eigen-%.4f-%d-%d.npz'%(step,int(torn),seat))
    if not stem.exists():
        result=solve(step,torn,seat)
        np.savez_compressed(stem,**result)
    return dict(np.load(stem))

if __name__=='__main__':
    for arg in sys.argv[1:] or ['.819','.611','.523']:
        parameters=arg.split(',')
        m=modes(float(parameters[0]),bool(int(parameters[1])) if len(parameters)>1 else False,float(parameters[2]) if len(parameters)>2 else 0.)
        radiated=np.sqrt(np.mean(abs(m['transfer'])**2,axis=0)*m['mass'])
        print('spatial weight',radiated.round(3))
