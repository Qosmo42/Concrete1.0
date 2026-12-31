"""Polynomial Rayleigh-Ritz models for actual pieces and turned steel.
Coordinates supplied in mm. Density in kg/m^3. The three displacements
of every polynomial are independent. The volume and elastic integrals are
analytic for each tetrahedron or coaxial cylinder in the compound.
"""
import numpy as np
from functools import lru_cache
from scipy.linalg import eigh
from math import factorial,gamma,pi
from numba import njit

def indices(n):
    return [(x,y,d-x-y) for d in range(n+1) for x in range(d+1) for y in range(d-x+1)]

@lru_cache(None)
def cached(n):
    I=indices(n);K=indices(2*n)
    lookup={t:i for i,t in enumerate(K)}
    shape=np.array(I,dtype='i');basis=np.array(K,dtype='i')
    def previous(h):
        r=[]
        for row in h:
            r.append([lookup.get(tuple(row-e),0) for e in np.eye(3,dtype='i')])
        return np.array(r,dtype='i')
    A=previous(shape);B=previous(basis)
    coefficient=np.array([6*factorial(x)*factorial(y)*factorial(z)/factorial(x+y+z+3) for x,y,z in K])
    pair=np.array([[lookup[tuple(x+y)] for x in shape] for y in shape],'i')
    return shape,basis,A,B,coefficient,pair

@njit(cache=True)
def integrate(tet,volume,previous):
    # Coefficients of the generating function of the tetrahedral moments.
    # The fourth vertex is at the origin. Multiplying by 1/(1-p.t)
    # is a forward substitution ordered by total degree.
    n=len(previous)
    a=np.zeros(n)
    b=np.zeros(n+1)
    # Row zero represents the constant monomial. A missing predecessor
    # is written as a separately reserved zero slot.
    for i in range(len(tet)):
        b[:]=0
        b[0]=1.
        for j in range(3):
            x,y,z=tet[i,j]
            for k in range(1,n):
                b[k]+=x*b[previous[k,0]]+y*b[previous[k,1]]+z*b[previous[k,2]]
        for k in range(n):a[k]+=volume[i]*b[k]
    return a

@lru_cache(None)
def recipe(n):
    _,K,_,D,c,_=cached(n)
    return np.where(K>0,D,len(K)).astype('i'),c

def geometry(tri,n):
    x=np.asarray(tri,'d').reshape(-1,3,3)
    o=x.mean((0,1))
    p=x-o
    volume=np.abs(np.linalg.det(p))*(1./6.)
    total=volume.sum()
    w=volume/total
    u=p.sum(1)
    center=w@u*.25
    covariance=np.einsum('i,ijk->jk',w,p.transpose((0,2,1))@p+u[:,:,None]*u[:,None,:])/20.
    covariance-=np.outer(center,center)
    variance,frame=np.linalg.eigh(covariance)
    if variance[0]<=0:raise ValueError('singular cell')
    scale=np.sqrt(variance)*2.73
    tet=((p-center)@frame)/scale
    v=np.abs(np.linalg.det(tet))
    A,c=recipe(n)
    return integrate(tet,v/v.sum(),A)*c,scale,total

def sections(profile,n):
    # Each non-overlapping cylinder is (radius, y0, y1).
    _,K,*_=cached(n)
    r=max(q[0] for q in profile)
    a=min(q[1] for q in profile);b=max(q[2] for q in profile)
    h=.5*(b-a);origin=np.array([0.,.5*(a+b),0.]);scale=np.array([r,h,r])
    mom=np.zeros(len(K))
    for R,y0,y1 in profile:
        x0=(y0-origin[1])/h;x1=(y1-origin[1])/h
        for k,(x,y,z) in enumerate(K):
            if x%2 or z%2:continue
            p,q=x//2,z//2
            disk=(R/r)**(x+z+2)*gamma(p+.5)*gamma(q+.5)/gamma(p+q+2)
            mom[k]+=disk*(x1**(y+1)-x0**(y+1))/(y+1)
    volume=mom[0]*np.prod(scale)
    return mom/mom[0],scale,volume,origin

def basis(points,N):
    shape=cached(N)[0]
    powers=np.asarray(points)[:,:,None]**np.arange(N+1)
    return powers[:,0,shape[:,0]]*powers[:,1,shape[:,1]]*powers[:,2,shape[:,2]]

def solve(moments,scale,volume,N,young,poisson,rho,anchors=None,modes=22,takeVectors=False):
    P,_,grad,_,_,pair=cached(N)
    G=moments[pair]
    # SI derivatives of the basis. Use an isotropic material matrix in
    # the principal frame of the chip.
    r=P*1000./scale
    mu=young/(2.*(1.+poisson));lam=2*poisson*mu/(1.-2*poisson)
    d=len(P)
    D=np.empty((3,3,d,d),'d')
    for i in range(3):
        for j in range(3):
            D[i,j]=G[np.ix_(grad[:,i],grad[:,j])]*(r[:,i,None]*r[:,j])
    lap=D[0,0]+D[1,1]+D[2,2]
    stiffness=lam*D+mu*D.swapaxes(0,1)
    for i in range(3):stiffness[i,i]+=mu*lap
    if anchors is not None:
        coords,springs=anchors
        A=basis(coords/scale,N)
        for i in range(3):
            stiffness[i,i]+=(A.T*springs[:,i])@A/(volume*1.e-9)
    mass=np.kron(np.eye(3),G)
    K=stiffness.transpose(0,2,1,3).reshape(d*3,d*3)/rho
    values,vectors=eigh(K,mass,subset_by_index=(0,min(d*3-1,modes+5)),check_finite=False,driver='gvx')
    freq=np.sqrt(np.maximum(0.,values))/(2*pi)
    if takeVectors:return freq,vectors.reshape(3,d,-1)
    return freq[6:]

def verify():
    n=4
    cube=np.array([[x,y,z] for x in [-1,1] for y in [-1,1] for z in [-1,1]],'d')
    from scipy.spatial import ConvexHull
    tri=cube[ConvexHull(cube).simplices]*[1,2,3]
    M,S,V=geometry(tri,n)
    assert abs(V-48)<1e-10
    assert abs(M[0]-1)<1e-10
    K=cached(n)[1]
    for k,row in enumerate(K):
        expect=0 if np.any(row%2) else (1/((S/[1,2,3])**row*(row+1))).prod()
        assert abs(M[k]-expect)<1e-9,(row,M[k],expect)
    eps=(72.e9,.22,2500.)
    f=solve(M,S,V,n,*eps)
    g=solve(*geometry(tri*2.,n),n,*eps)
    assert np.max(abs(f/g-2))<1e-7
    m,s,v,c=sections([(20.,-10.,10.)],n)
    assert abs(v-8000*pi)<1e-8
    assert abs(m[np.flatnonzero(np.all(K==[2,0,0],1))[0]]-.25)<1.e-11
    hz,v=solve(m,s,v,n,*eps,takeVectors=True)
    assert np.max(hz[:6])<.2 and hz[6]>1000
    print('Exact volume, inertia, six zero modes and size scaling passed. First modes',np.round(hz[6:11]))

if __name__=='__main__':verify()
