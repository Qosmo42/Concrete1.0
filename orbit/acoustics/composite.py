"""Distributed elasticity of a three-material bowling ball, before and
after each split. Integrate signed polynomial moments in the actual drilled
CSG solids. The moduli, damping and receiver positions are design inputs
and have not been measured from the two fictional castings.
"""
from eigen import cached,basis,integrate,recipe
from field import BAKE
from solid import read,unit
from scipy.linalg import eigh
from numpy import pi
import os,sys,json
import numpy as np

def properties(E,nu,rho):
    return np.array([rho,E*nu/((1.+nu)*(1.-2.*nu)),E/(2.*(1+nu))])

def moments(geom,origin,rotation,N):
    # A volume that is not star-shaped requires signed determinants. A
    # negative tetrahedron subtracts the space removed by a finger drill.
    order,weights=recipe(N)
    if geom.volume()<=.000001:return np.zeros(len(weights))
    tri,_=read(geom)
    tet=(tri-origin)@rotation
    factors=np.linalg.det(tet)/6./abs(np.linalg.det(rotation))
    assert abs(factors.sum()-geom.volume())<.0003
    return integrate(tet,factors,order)*weights

def solve(field,scale,N,nmodes):
    # field rows are density, first Lamé parameter and shear modulus
    P,_,grad,_,_,pair=cached(N)
    d=len(P)
    rho,lam,mu=field
    G=lam[pair];T=mu[pair]
    M=np.kron(np.eye(3),rho[pair])
    r=P*1000./scale
    K=np.zeros((3,3,d,d));A=np.zeros((d,d))
    for i in range(3):
        for j in range(3):
            ix=np.ix_(grad[:,i],grad[:,j])
            z=r[:,i,None]*r[:,j]
            K[i,j]+=G[ix]*z
            K[j,i]+=T[ix]*z
            if j==i:A+=T[ix]*z
    for i in range(3):K[i,i]+=A
    H=K.transpose(0,2,1,3).reshape(3*d,3*d)
    count=min(nmodes+6,d*3)
    vals,m=eigh(H,M,subset_by_index=(0,count-1),driver='gvx',check_finite=False)
    f=np.sqrt(np.maximum(vals,0))/(2.*pi)
    assert f[:6].max()<2.8 and f[6]>1.5
    return f[6:],m.reshape(3,d,-1)[:,:,6:]

def radiation(q,origin,A,N,f,U,rng):
    # Surface quadrature. Integrate displacement over the lobed wavefront
    # independently for each direction, allowing cancellation.
    tri,tag=read(q)
    x,y,z=tri.transpose(1,0,2)
    normal=np.cross(y-x,z-x)
    area=np.linalg.norm(normal,axis=1)*.5
    total=area.sum()
    sites=min(12288,max(1260,int(753+(total**.87)*.34)))
    idx=np.searchsorted(np.cumsum(area),((np.arange(sites)+.5)/sites)*total)
    pts=np.sum(rng.dirichlet(np.ones(3),sites)[:,:,None]*tri[idx],axis=1)
    v=basis((pts-origin)@A,N)
    normals=unit(normal[idx])
    velocity=np.zeros((len(pts),len(f)))
    for j in range(3):velocity+=normals[:,j,None]*(v@U[j])
    x=pts-origin
    axes=np.r_[np.eye(3),-np.eye(3)]
    energy=[]
    for n in axes:
        d=x@n
        front=np.clip(.487+1.04*(normals@n),.085,1.)
        phase=2j*pi*(d/343000.)
        S=(velocity*np.exp(phase[:,None]*f)).T@front/front.sum()
        energy.append(S)
    return np.array(energy),total

def model(c,r,o,core,filler,inputs,N,count):
    shape=o.shape
    volume=o.amount
    C=o.tensor/o.mass
    covariance=np.eye(3)*np.trace(C)*.5-C
    s,R=np.linalg.eigh(covariance)
    assert s.min()>0
    if np.linalg.det(R)<0:R[:,0]*=-1
    axis=2.61*np.sqrt(s);A=R/axis
    origin=o.center
    terms=[]
    for h in (shape,shape^filler,shape^core):
        terms.append(moments(h,origin,A,N))
    # Composite domains by exact subtraction of the nested pieces.
    w=np.stack([terms[0]-terms[1],terms[1]-terms[2],terms[2]])
    assert abs(w[:,0].sum()-volume)<.0001
    total=inputs.T@w
    assert abs(total[0,0]*1.e-6-o.mass)<.0004
    f,U=solve(total/total[0,0],axis,N,count)
    material=np.clip(w[:,0]/volume,0.,1.)
    hz=f[f<19480.]
    U=U[:,:,:len(hz)]
    U=np.einsum('ij,jkt->ikt',R,U)
    rng=np.random.default_rng(83181+o.body_index*3721+c.seed)
    direct,area=radiation(shape,origin,A,N,hz,U,rng)
    cell=dict(id=o.body_index,hz=hz,lowest=f[0],U=U,transform=A,volume=volume,area=area,
              density=o.mass/volume*1.e6,mass=o.mass,n=N,receiver=direct,ratio=material,
              children=[s.body_index for s in o.children],center=o.center)
    if o.children:
        d0=read(o.children[0].shape)
        cut=d0[0][d0[1]==o.cutID]
        area=np.linalg.norm(np.cross(cut[:,1]-cut[:,0],cut[:,2]-cut[:,0]),axis=1)*.5
        indices=np.searchsorted(np.cumsum(area),area.sum()*(np.arange(96)+.5)/96.)
        triangles=cut[indices]
        pts=np.sum(rng.dirichlet(np.ones(3),96)[:,:,None]*triangles,axis=1)
        cell['points']=pts
        cell['normal']=unit(np.cross(triangles[:,1]-triangles[:,0],triangles[:,2]-triangles[:,0]))
        cell['surface']=area.sum()
    return cell

def bake(seed):
    import bowling,casting
    c,r=bowling.make(seed,mode_source=True)
    core,fill=casting.layers(c)
    den=c.meta['massDensities']
    data=np.stack([properties(3.62e9,.337,den[0]),properties(2.47e9 if seed==52 else 2.25e9,.306,den[1]),
            properties(7.05e9,.287,den[2])])
    pack=c.folder/'acoustic'
    pack.mkdir(exist_ok=True)
    orders=int(os.environ.get('ORDER',6))
    spec=json.loads((c.folder/'rigid.json').read_text())['spec']
    stats=[]
    for o in r.nodes():
        N=orders-(1 if o.mass<120. else 0)-(1 if o.mass<13. else 0)
        assert abs(spec[o.body_index]['mass']-o.mass)<.001
        if os.getenv('TEST') and o.depth>2:continue
        cache=pack/('%03d-%d.npz'%(o.body_index,N))
        if os.getenv('REPEAT') and cache.exists():
            cell=dict(np.load(cache))
        else:
            cell=model(c,r,o,core,fill,data,N,71)
            np.savez(cache,**cell)
        if o.body_index%11==0 or len(stats)<3:
            print('body',o.body_index,round(o.mass,2),'g',N,'terms',len(cell['hz']),'min',round(float(cell['lowest'])),'Hz',flush=True)
        stats.append([o.body_index,o.mass,N,len(cell['hz']),float(cell['lowest'])])
    (pack/('record-%d.json'%orders)).write_text(json.dumps(stats))
    print(len(stats),'parts,',sum(q[3] for q in stats),'modes',flush=True)

if __name__=='__main__':
    for seed in sys.argv[1:] or [52,61]:bake(int(seed))
