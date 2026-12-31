"""Bending resonances of the actual connected material before each break.
Reassemble links backwards. The free shell approximation projects a local
opening and torque release onto the linearised curved plate system. It
excludes the six rigid modes. Damping by neighbours is in oven.py.
"""
from pathlib import Path
import sys,os
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
import numpy as np
from scipy.linalg import eigh
from wafers import load,unit
pi=np.pi

def block(x):
    i,j,k=x
    return np.array([[0,-k,j],[k,0,-i],[-j,i,0]])

def assemble(p,links):
    mass=np.zeros((len(p),6,6))
    for i,plate in enumerate(p):
        x,y,z,o=plate['inertia']
        J=plate['plane']@np.array([[x,0.,o],[0.,y,0.],[o,0.,z]])@plate['plane'].T
        f,q=np.linalg.eigh(J)
        mass[i,3:,3:]=(q*f**-.5)@q.T
        mass[i,:3,:3]=np.eye(3)*plate['mass']**-.5
    matrices=np.empty((len(links),12,12))
    forces=np.empty((len(links),3,12))
    for i,b in enumerate(links):
        a,g=int(b[0]),int(b[1])
        U,N=b[5:8],b[8:11]
        S=unit(np.cross(N,U))
        l,h,w,strength,E=b[11:16]
        k=E*w*h/l*1.e6
        bend=k*h*h/12.
        R=bend*np.outer(U,U)+1.39*bend*np.outer(S,S)+(k*w*w/12.)*np.outer(N,N)
        G=np.c_[-np.eye(6),np.eye(6)]
        G[:3,3:6]=block(b[2:5]-p[a]['center'])
        G[:3,9:]=-block(b[2:5]-p[g]['center'])
        G[:,:6]=G[:,:6]@mass[a]
        G[:,6:]=G[:,6:]@mass[g]
        matrices[i]=k*(G[:3].T@G[:3])+G[3:].T@R@G[3:]
        forces[i,0]=U@G[3:]*h/6.
        forces[i,1]=N@G[:3]
        forces[i,2]=S@G[:3]
    return mass,matrices,forces

def precrack(n,links,steps):
    owner=list(range(n))
    particles=[{i}for i in owner]
    active=[set()for i in owner]
    def joint(k):
        a,b=links[k,:2].astype(int)
        a,b=owner[a],owner[b]
        if a!=b:
            if len(particles[a])<len(particles[b]):a,b=b,a
            for j in particles[b]:owner[j]=a
            particles[a]|=particles[b];active[a]|=active[b]
        active[a].add(k)
        return a
    for k in np.setdiff1d(np.arange(len(links)),steps[:,0].astype(int)):joint(k)
    for j in range(len(steps)-1,-1,-1):
        k=int(steps[j,0])
        a=joint(k)
        yield j,k,sorted(particles[a]),sorted(active[a])

def modes(seed):
    c,m,p,b,a,f,log=load(seed)
    links=np.asarray(b)
    steps=np.loadtxt(c.folder/'bursts.dat')
    M,K,forcing=assemble(p,links)
    out=np.zeros((len(steps),47,3),'f')
    detail=np.zeros((len(steps),6),'f')
    area=np.asarray([q['area'] for q in p])
    cen=np.array([q['center'] for q in p])
    normal=np.array([q['plane'][:,1] for q in p])
    # Four simultaneous receiver directions. The rough opposite face
    # partially cancels the long wavelengths emitted by the exposed skin.
    dirs=unit([[.43,.73,.86],[-.68,.67,.15],[.19,.47,-.861],[.126,1.,-.134]])
    k0=2*pi/343000.
    for j,k,ids,s in precrack(len(p),links,steps):
        selected=np.array(ids)
        r=len(s);n=len(ids)
        b0=links[k]
        gross=area[ids].sum()
        detail[j,:3]=[n,r,gross]
        local=np.searchsorted(selected,links[s,:2].astype(int))
        idx=(local[:,:,None]*6+np.arange(6)).reshape(r,12)
        A=np.zeros((6*n,6*n))
        np.add.at(A,(idx[:,:,None],idx[:,None,:]),K[s])
        # The first six degrees of freedom have zero strain energy.
        d,U=eigh(A,overwrite_a=True,check_finite=False,subset_by_value=((2*pi*116.)**2,(2*pi*20830.)**2))
        nu=np.sqrt(d)/(2*pi)
        if not len(nu):continue
        z=idx[np.searchsorted(s,k)]
        mix=forcing[k]@U[z]
        _,t,age,work,spent,angle,shear=steps[j,:7]
        # Include the observed ratio of moment, in-plane load and shear.
        excited=(.24+angle)*mix[0]+(.263+.6*shear)*mix[1]+(.23+.514*(1.-shear))*mix[2]
        pol=U.reshape(n,6,-1)
        vel=np.einsum('ia,iab,ibd->id',normal[ids],M[ids,:3,:3],pol[:,:3])*area[selected,None]
        path=(cen[selected]-b0[2:5])@dirs.T
        slope=normal[ids]@dirs.T
        travel=np.exp((1j*k0)*path[...,None]*nu)
        sound=np.sum(slope[...,None]*vel[:,None,:]*travel,0)
        # Pressure scales with mean normal acceleration and the coherent
        # radiation area. Retain weak diffuse scattering in the upper band.
        coherent=np.sqrt(np.mean(np.abs(sound)**2,0))
        scattered=np.linalg.norm(vel,axis=0)
        gain=np.abs(excited)*(.94*coherent+.16*scattered)
        cap=1./np.sqrt(1.+(nu/14560.)**4)
        gain*=cap*np.sqrt(np.clip(nu/1830.,.014,1.))
        gain*=np.sign(excited)
        order=np.argsort(-np.abs(gain)/(1.+(nu/3571.)**2))[:out.shape[1]]
        base=np.sqrt(np.sum(gain*gain))
        detail[j,3:]=[nu[0],len(nu),base]
        if base<1e-9:continue
        out[j,:len(order),0]=nu[order]
        out[j,:len(order),1]=gain[order]/base
        out[j,:len(order),2]=np.clip(coherent[order]/np.maximum(scattered[order],1.e-9),0.,2.)
    np.savez_compressed(c.folder/'modes.npz',modes=out,detail=detail)
    freq=out[:,:,0]*out[:,:,1]**2
    print('Hz lowest, modal centroid',np.round(np.percentile(np.c_[detail[:,3],freq.sum(1)],[0,10,50,90,100],axis=0)))
    print('size and radiation',np.round(np.percentile(detail[:,[0,2,4,5]],[0,10,50,90,100],axis=0),2))
if __name__=='__main__':
    for a in sys.argv[1:]:modes(int(a))
