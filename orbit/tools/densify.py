"""Dense stage of the hollow ABS pressings.

The native assembly calculation resolves a pair of sleeves per brick until
most webs bear on one another. Then integrate a *common* updated Lagrangian
map of the dense packing. Use the same field to advect the two sides of
every torn interface. 8-node bricks, 2x2x2 Gauss integration, von Mises
flow with rate regularisation, volumetric hardening and sliding contact.
Inputs in mm, N, MPa. The porous constitutive law is an approximation.
"""
from archive import BAKE
import sys,os,time
import numpy as np
from scipy.spatial.transform import Rotation
from scipy.ndimage import gaussian_filter
from scipy.sparse import bsr_matrix
from scipy.sparse.linalg import spsolve
from itertools import product
from numba import njit
from pathlib import Path

def sat(x):
    return np.clip(x,0.,1.)
def smooth(x):
    t=sat(x)
    return t*t*(3.-2.*t)
def state(seed):
    tag,n,radius,height=('K1',88,39.7,53.) if seed==52 else ('I4',66,55.7,50.)
    f=BAKE/'bricks'/str(seed)/('assembly'+tag+'.bin')
    shape=(f.stat().st_size//8//(9+n*21),9+n*21)
    src=np.memmap(f,'<f8',mode='r',shape=shape)
    k=int(np.argmin(src[:,0]))
    assert abs(src[k,0]-height)<1.e-7
    body=src[k,9:].copy().reshape(n,21)
    return body,src[k,:9].copy(),k,radius,tag

def grid(seed,height,detail):
    if seed==52:
        lo=np.array([-29.,0.,-27.])
        hi=np.array([35.,height,36.])
        N=[12,11,12]
    else:
        lo=np.array([-48.,0.,-11.4])
        hi=np.array([48.,height,18.9])
        N=[18,11,6]
    dim=np.rint(np.array(N)*detail).astype(int)+1
    ref=np.stack(np.meshgrid(*[np.linspace(a,b,n)for a,b,n in zip(lo,hi,dim)],indexing='ij'),axis=-1)
    index=np.arange(np.prod(dim),dtype='i').reshape(dim)
    corners=np.array(list(product([0,1],repeat=3)))
    cells=index[:-1,:-1,:-1].ravel()[:,None]+corners@np.array([dim[1]*dim[2],dim[2],1])
    signs=corners*2.-1.
    knots=signs/np.sqrt(3.)
    dN=np.empty((8,8,3))
    for i,x in enumerate(knots):
        for j,v in enumerate(signs):
            for k in range(3):
                a=(k+1)%3;b=(k+2)%3
                dN[i,j,k]=v[k]*(1.+v[a]*x[a])*(1.+v[b]*x[b])*.125
    return ref.reshape(-1,3),cells,dN,dim

def coverage(body,X,cells,dim,radius,seed):
    # Integrate the fraction supported by actual folded sleeve envelopes
    # with 4^3 samples per cell. Use the original handling offsets, not
    # a centred cylinder. Retain weaker corridors between sleeve walls.
    select=(body[:,12]>.5)&(np.linalg.norm(body[:,::2][:,:2],axis=1)<radius+5.)
    select&=(body[:,7]>.559)|(body[:,8]>.113)
    q=body[select]
    mid=X[cells].mean(1)
    size=np.ptp(X[cells[0]],axis=0)
    d=np.array(list(product(np.linspace(-.375,.375,4),repeat=3)))
    f=np.zeros(len(cells));resistance=f.copy()
    support=0.
    rng=np.random.default_rng(seed+74125)
    for row in q:
        c=row[:3]
        i0=np.nonzero(np.sum((mid-c)**2,axis=1)<18.5**2)[0]
        if not len(i0):continue
        A=Rotation.from_quat(row[3:7]).as_matrix()
        h=row[7];pin=row[8]
        height=9.6-h
        w=np.array([7.93,height*.5,8.02+.17*h])
        v=(mid[i0,None,:]-c+size*d)@A
        inside=np.all(abs(v)<w,axis=-1)
        score=np.mean(inside,axis=1)
        f[i0]+=score
        response=.884+.232*rng.random()-.075*row[11]+.213*sat(h-4.4)
        resistance[i0]+=score*response
        support+=1.
    shape=tuple(dim-1)
    def blur(x):
        return gaussian_filter(x.reshape(shape),.731,mode='nearest').ravel()
    r=blur(f)
    rate=blur(resistance)/np.maximum(.01,r)
    amount=support*1.17658/1.047*1000.
    actual=np.prod(size)*np.sum(f)
    solid=np.minimum(1.,f*.47+blur(f)*.53)
    # At the perimeter the quadrature cells are only partly occupied.
    # Density inside the occupied fraction is estimated separately.
    filled=np.clip(r*amount/max(1.,actual*1.01),.0,1.)
    density=.779+.141*filled
    rim=float(os.getenv('FRINGE','.128'))
    # Stabilize sparse cut cells with a continuous extension of the flow
    # into the immediate void. Renormalize integrated bearing capacity.
    strength=(rim+(1.-rim)*solid**1.079)*np.clip(rate,.836,1.12)
    strength*=np.sum(solid*rate)/max(.001,np.sum(strength))
    mask=np.nonzero(select)[0]
    print('support',len(q),'of',len(body),'occupied cm³',round(actual*.001,2),
          'solid estimate',round(amount*.001,2),'net mm²',round(np.prod(size)*solid.sum()/np.ptp(X[:,1]),1))
    return strength,density,mask,solid

def metric(x,cells,der):
    jac=der.transpose(0,2,1)[None]@x[cells][:,None]
    det=np.linalg.det(jac)
    # Natural gradients are in rows; x = N x0 -> J = dN^T x0.
    grad=der[None]@np.linalg.inv(jac).transpose(0,1,3,2)
    return grad,det

@njit(cache=True,fastmath=True)
def blocks(grad,det,mu,bulk):
    # Element tangent for the nonlinear secant update. Cache geometry
    # across the local iterations and assemble only 3 x 3 blocks.
    n=len(det)
    out=np.zeros((n,8,8,3,3))
    for p in range(n):
        for k in range(8):
            m=mu[p]*det[p,k]
            lam=(bulk[p]-mu[p]*(2./3.))*det[p,k]
            for i in range(8):
                for j in range(8):
                    dot=0.
                    for a in range(3):
                        dot+=grad[p,k,i,a]*grad[p,k,j,a]
                    for a in range(3):
                        out[p,i,j,a,a]+=m*dot
                        for b in range(3):
                            out[p,i,j,a,b]+=(lam*grad[p,k,i,a]*grad[p,k,j,b]+m*grad[p,k,i,b]*grad[p,k,j,a])
    return out

def pattern(cells,dim):
    count=np.prod(dim)
    row=np.repeat(cells.ravel(),8)
    col=np.broadcast_to(cells[:,None],(len(cells),8,8)).ravel()
    order=np.argsort(row)
    indptr=np.r_[0,np.cumsum(np.bincount(row,minlength=count))]
    def matrix(value):
        K=bsr_matrix((value.reshape(-1,3,3)[order],col[order],indptr),shape=(3*count,3*count))
        K.sum_duplicates()
        return K.tocsr()
    return matrix

def contact(x,dim,support,radius):
    where=np.arange(len(x)).reshape(dim)
    n=np.r_[where[:,0,:].ravel(),where[:,-1,:].ravel()]
    y=n*3+1
    plane=np.stack((where[:,0,:],where[:,-1,:]),axis=1)
    # Nodal surface weights over the top and bottom material patches.
    face=np.stack([plane[i:i+dim[0]-1,:,j:j+dim[2]-1] for i,j in product(range(2),repeat=2)],-1)
    f=face.reshape(-1,4)
    p=x[f]
    area=.5*np.linalg.norm(np.cross(p[:,3]-p[:,0],p[:,2]-p[:,1]),axis=1)
    w=np.stack((support.reshape(dim-1)[:,0,:],support.reshape(dim-1)[:,-1,:]),axis=1)
    A=np.bincount(f.ravel(),weights=np.repeat(.25*area*w.ravel(),4),minlength=len(x))
    dist=np.linalg.norm(x[:,[0,2]],axis=1)
    A*=1.-.933*smooth((dist-radius+1.)/3.)*(x[:,1]>0)
    return n,A,y

def strain(grad,cells,v):
    g=grad.transpose(0,1,3,2)@v[cells][:,None]
    rate=(g+g.transpose(0,1,3,2))*.5
    tr=np.trace(rate,axis1=2,axis2=3)
    strain=np.sqrt(np.maximum(1.e-12,2./3.*(np.sum(rate**2,axis=(2,3))-tr*tr/3.)))
    return strain.mean(1),tr.mean(1),g

def solve(seed,path,detail=1.,steps=19,end=.431,mu0=.177,flow=32.,tol=4):
    start=time.monotonic()
    body,h,k,radius,tag=state(seed)
    X,cells,der,dim=grid(seed,h[0],detail)
    support,density,sub,solid=coverage(body,X,cells,dim,radius,seed)
    build=pattern(cells,dim)
    x=X.copy()
    v=np.zeros_like(x)
    v[:,1]=-x[:,1]
    v[:,[0,2]]=(x[:,[0,2]]-np.average(x[:,[0,2]],axis=0))*.48
    V0=metric(X,cells,der)[1]
    alpha=np.zeros(len(cells))
    displacement=[x*0.]
    F=[h[1]];gap=[h[0]];weights=[np.zeros(len(cells))]
    trace=[]
    startLoad=.45
    inc=-np.log(end)/steps
    # Newtonian initial guess. Each subsequent normalised velocity is
    # integrated over one increment in logarithmic height.
    for step in range(steps):
        H=h[0]*np.exp(-inc*step)
        g,det=metric(x,cells,der)
        J=det/V0
        if J.min()<.14:raise RuntimeError('Mesh distortion '+str(J.min()))
        V=det.sum(1)
        fill=density*V0.sum(1)/V
        phi=smooth((fill-.855)/.163)
        bed,areas,vertical=contact(x,dim,solid,radius)
        free=np.ones(3*len(x),dtype=bool)
        free[vertical]=False
        idx=np.flatnonzero(free)
        y=x[bed,1]
        v[bed,1]=-y
        # Use a continuous transition from folding to dense lateral
        # extrusion. The normal reaction at the first frame comes from
        # the assembly solve. No hidden animation force is applied.
        transition=1.-(1.-startLoad)*np.exp(-4.17*step*inc)
        sigma=flow*support*transition*(.842+.137*phi+.317*alpha**.581)
        for it in range(tol):
            eq,tr,G=strain(g,cells,v)
            mu=sigma/3./np.maximum(.115,eq)**float(os.getenv('SHEAR','.794'))
            bulk=sigma*(1.04+9.324*phi)
            tangent=build(blocks(g,det,mu,bulk))
            slip=np.linalg.norm(v[:,[0,2]],axis=1)
            drag=mu0*areas*transition*flow*np.minimum(1.+.46*inc*step,1.46)/np.hypot(slip,1.23)
            tangent.setdiag(tangent.diagonal()+np.repeat(drag,3)*np.tile([1.,0.,1.],len(v)))
            on=tangent[:,vertical]@y
            out=spsolve(tangent[idx][:,idx],on[idx])
            v.ravel()[idx]=out
        reaction=(tangent@v.ravel()).reshape(-1,3)
        force=-np.sum(reaction[bed[len(bed)//2:],1])
        eq,tr,G=strain(g,cells,v)
        D=2*mu*1.5*eq**2+bulk*tr**2
        if not step:
            # Reaction scales linearly with flow stress. Infer the porous
            # starting resistance from the measured force at handover.
            factor=h[1]*1.081/force
            startLoad*=factor
            force*=factor
            D*=factor
        # Integrate the constant-log-height field. Vertical shortening at
        # all top nodes is exact, independent of the increment count.
        dh=1.-np.exp(-inc)
        x[:,1]+=dh*v[:,1]
        x[:,[0,2]]+=inc*(1.+.229*inc)*v[:,[0,2]]
        alpha+=eq*inc
        displacement.append(x-X)
        F.append(force);gap.append(H*(1.-dh))
        weights.append(V*D*inc)
        trace.append([J.min(),J.mean(),J.max(),eq.max(),np.max(np.abs(v)),F[-1]])
        print('%2d H=%5.2f F=%6.2f kN det %.3f %.3f %.3f eqMax %.2f W%.1f t=%.1fs'%(
            step+1,gap[-1],force*.001,J.min(),np.average(J,weights=det*support[:,None]),J.max(),eq.max(),np.sum(weights[-1])*.001,time.monotonic()-start),flush=True)
    det=metric(x,cells,der)[1]
    assert np.min(det/V0)>.188 and np.max(abs(x[:,1]))<gap[-1]+1.e-5
    np.savez_compressed(path,x=X,u=np.array(displacement),force=F,gap=gap,
                        dim=dim,k=k,sub=sub,support=solid,alpha=alpha,
                        cells=cells,statistics=trace,work=np.array(weights))

if __name__=='__main__':
    seed=int(sys.argv[1])
    settings=dict(detail=float(os.getenv('DETAIL',1.)),steps=int(os.getenv('STEPS',19)),
        end=float(os.getenv('HEIGHT',.431)),mu0=float(os.getenv('CONTACT',.177)),
        flow=float(os.getenv('FLOW',32.)),tol=int(os.getenv('RELAX',4)))
    solve(seed,Path(sys.argv[2]),**settings)
