"""Elastic ring on a bolted anvil. Periodic hexahedral elements, consistent
mass, eight compliant bolt locations and distributed support. Project a
contact in Cartesian coordinates, including radial and torsional modes.
Mounting impedance and losses are estimates for this virtual fixture.
"""
from field import *
from unpack import unpack
from scipy import sparse
from scipy.sparse.linalg import eigsh
from itertools import product
import time
density=7850.
young=202.e9
poisson=.292
mu=.5*young/(1+poisson)
lam=2*poisson*mu/(1.-2*poisson)
corner=np.array(list(product([0,1],repeat=3)))
signs=2*corner-1
phase0=.378
def trilinear(e):
    shape=(1.+signs*e)*.5
    return shape.prod(-1),.5*signs*shape[:,[1,2,0]]*shape[:,[2,0,1]]

def solid(points,material=(young,poisson,density)):
    young,poisson,density=material
    mu=.5*young/(1+poisson)
    lam=2*poisson*mu/(1.-2*poisson)
    n=len(points)
    mass=np.zeros((n,8,8))
    K=np.zeros((n,8,3,8,3))
    for gp in signs/np.sqrt(3.):
        N,D=trilinear(gp)
        jac=points.transpose(0,2,1)@D
        dV=abs(np.linalg.det(jac))
        assert np.min(dV)>1.e-13
        mass+=np.einsum('k,i,j->kij',dV*density,N,N)
        G=D@np.linalg.inv(jac)
        K+=lam*np.einsum('eia,ejb,e->eiajb',G,G,dV)
        K+=mu*np.einsum('eib,eja,e->eiajb',G,G,dV)
        lap=mu*(G@G.transpose(0,2,1))*dV[:,None,None]
        for j in range(3):K[:,:,j,:,j]+=lap
    return K.reshape(n,24,24),mass
def grid(n,r,h):
    nr=max(2,n//48);ny=max(3,round(n/22))
    a=phase0+np.arange(n)*2*pi/n
    b=np.linspace(r,r+7.44,nr+1)
    c=np.linspace(0.,h,ny+1)
    t,u,v=np.meshgrid(a,b,c,indexing='ij')
    points=1.e-3*np.stack((np.sin(t)*u,v,np.cos(t)*u),axis=3)
    ids=np.arange(t.size).reshape(t.shape)
    i,j,k=np.mgrid[0:n,0:nr,0:ny].reshape(3,-1,1)
    elements=ids[(i+corner[:,0])%n,j+corner[:,1],k+corner[:,2]]
    return points.reshape(-1,3),elements,ids

def radiation(points,shape,ids,f):
    # Area-weighted normal accelerations over the top and each curved
    # wall. Include the direct propagation time to the three receivers.
    ring=points[ids]
    direction=ring.copy();direction[...,1]=0.
    radius=np.linalg.norm(direction,axis=-1)
    direction/=radius[...,None]
    n,nr,ny=radius.shape
    dr=radius[0,1,0]-radius[0,0,0];dy=ring[0,0,1,1]
    weights=np.zeros_like(direction)
    weights[:,0]-=direction[:,0]*radius[:,0,:,None]*(2*pi/n)*dy
    weights[:,-1]+=direction[:,-1]*radius[:,-1,:,None]*(2*pi/n)*dy
    weights[:,:,[0,-1]]*=.5
    weights[:,:,-1,1]=dr*radius[:,:,-1]*(2*pi/n)
    weights[:,[0,-1],-1,1]*=.5
    surface=weights.reshape(-1,3)
    area=np.linalg.norm(surface,axis=1)
    index=area>0
    v=np.einsum('ij,ijk->ik',surface[index],shape[index])
    ans=[]
    for x in [[-.086,.097,.317],[.07,.144,.287],[.361,.342,-.211]]:
        path=np.array(x)-points[index]
        length=np.linalg.norm(path,axis=1)
        # The outside of the ring obscures the far side, but some pressure
        # comes back via the hard support even on its inner face.
        align=np.sum(path*surface[index],1)/(area[index]*length)
        visible=.174+.826*np.clip(align,0.,1.)
        distance=np.exp(-2j*pi/343.*(length-np.linalg.norm(x))[:,None]*f[None,:])
        weight=visible/length
        ans.append(((v*distance).T@weight)/(area[index]@weight))
    return np.stack(ans)

def assemble(n,r,h):
    points,elems,ids=grid(n,r,h)
    print(n,'ring',len(elems),'elements',len(points)*3,'dof',flush=True)
    Ke,Me=solid(points[elems])
    def place(A,I):
        i=np.broadcast_to(I[:,:,None],A.shape)
        j=i.transpose(0,2,1)
        return sparse.coo_matrix((A.ravel(),(i.ravel(),j.ravel()))).tocsc()
    cells=(3*elems[:,:,None]+np.arange(3)).reshape(-1,24)
    K=place(Ke,cells)
    mass=place(Me,elems)
    support=np.zeros((len(points),3))
    # Distributed interface stiffness and eight individual fasteners.
    base=ids[:,:,0].ravel()
    footprint=mass.sum(1).A1[base];footprint/=np.sum(footprint)
    support[base]+=footprint[:,None]*[7.16e6,177.e6,7.23e6]
    for j in range(8):
        # Match the small bearing face of each bolt, around R + 5.9.
        a=phase0+j*pi/4
        center=[(r+5.9)*np.sin(a),h,(r+5.9)*np.cos(a)]
        near=np.linalg.norm(1000*points-center,axis=1)
        weights=np.exp(-.5*(near/1.17)**2)
        weights*=1./weights.sum()
        spring=(1.+.074*np.sin(a*3)+.035*np.cos(2.11*a))
        support+=spring*weights[:,None]*[4.83e6,17.32e6,5.37e6]
    M=sparse.kron(mass,sparse.eye(3),format='csc')
    print('mass',round(mass.sum(),5),'kg',flush=True)
    K+=sparse.diags(support.ravel(),format='csc')
    start=time.time()
    values,U=eigsh(K,M=M,sigma=0.,which='LM',k=46,tol=1.e-7,v0=np.random.default_rng(3128).standard_normal(K.shape[0]))
    assert values.min()>0
    f=np.sqrt(values)/(2*pi)
    error=np.linalg.norm(K@U-(M@U)*values,axis=0)/np.linalg.norm(K@U,axis=0)
    print('max residual',round(error.max(),9),'sec',round(time.time()-start,2))
    print('modes',np.round(f,1))
    anchor=support.ravel()@(U*U)/values
    shape=U.reshape(len(points),3,-1)
    transfer=radiation(points,shape,ids,f)
    return dict(r=r,h=h,frequency=f,anchor=anchor,U=shape[ids].astype('f'),transfer=transfer)

def modes(n=192):
    path=job_path('bearing',52)/('ring-%d.npz'%n)
    if not path.exists() or path.stat().st_mtime<max(Path(__file__).stat().st_mtime,(job_path('bearing',52)/'rigid.json').stat().st_mtime):
        m=unpack('bearing-52')[0]
        model=assemble(n,m['rim'],m['wall'])
        np.savez(path,**model)
    return dict(np.load(path))
if __name__=='__main__':
    base=None
    for n in map(int,sys.argv[1:] or ['96','144','192']):
        m=modes(n)
        frequency=m['frequency']
        if base is not None:
            e=abs(frequency/base-1.)
            print('order change',n,'below 16 kHz, median max',np.quantile(e[frequency<16000.],[.5,1]).round(5))
        base=frequency
