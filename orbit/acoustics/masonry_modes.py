"""Acoustic reduction of the actual web stiffness and individual ceramic chips.
The contact area is shared with the damage model. This isn't measured data.
"""
from field import BAKE
from web_failure import prepare_unit
from ligaments import sparse,jacobian
from meridian import inertia
from aggregate import CUT
from scipy.sparse.linalg import eigsh
from composite import solve,properties
from eigen import recipe,integrate,basis
from unpack import unpack
import numpy as np,os,sys,json
from numpy import pi

def surfaces(parts,indices,rng,num):
    tri=[];owner=[]
    for i in indices:
        p=parts[i]
        exterior=p['tri'][p['region']<CUT]
        tri.append(exterior);owner.append(np.full(len(exterior),i))
    tri=np.vstack(tri);owner=np.concatenate(owner)
    n=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
    w=np.linalg.norm(n,axis=1)
    cumulative=np.cumsum(w)
    if len(w)==0:return None
    face=np.searchsorted(cumulative,cumulative[-1]*(np.arange(num)+.5)/num)
    point=np.sum(rng.dirichlet(np.ones(3),num)[:,:,None]*tri[face],axis=1)
    return point,owner[face],n[face]/w[face,None],cumulative[-1]*.5

def bonds(seed,b,A,parts,folder):
    # Rigid translations in mm, rotations in radians. The mass tensor
    # uses grams exactly as in the large-displacement pass. Therefore
    # omega^2 = 10^6 * lambda for K in N/mm and M in grams.
    rng=np.random.default_rng(seed*341)
    terms=[]
    for i,p in enumerate(parts):
        v,x,J=inertia(p['tri'])
        assert np.linalg.norm(x-A.x[i])<1.e-4
        C=np.eye(6);C[3:,3:]=J
        terms.append(C*(.001833*v))
    M=sparse.block_diag(terms,format='csc')
    nstage=len(A.events)
    span=[];energy=[]
    for i,e in enumerate(A.events):
        ind=e['idx']
        x=A.history[i].ravel()[A.ids[ind]].astype('d')*e['d']
        traction=A.K[ind]@x[:,:,None]
        energy.append(.0005*np.sum(x*traction[:,:,0]))
        f=np.zeros(M.shape[0])
        np.add.at(f,A.ids[ind],traction[:,:,0])
        span.append(f)
    span=np.asarray(span)
    print('bond events',len(energy),'sum local release J',round(sum(energy),5),'bounds',np.round(np.quantile(energy,[0,.5,.92,1]),7))
    # The unequal interval partition follows the actual descent in stiffness.
    splits=np.r_[0,np.searchsorted(np.cumsum(energy),sum(energy)*np.arange(1,13)/13.)+1,
                 np.arange(1,6)*nstage//6,nstage-2,nstage]
    splits=np.unique(splits)
    points,owner,normal,total=surfaces(parts,np.arange(A.n),rng,5406)
    J=jacobian(points-A.x[owner])
    V=np.einsum('ij,ijk->ik',normal,J)
    rows=np.repeat(np.arange(len(V)),6);cols=owner[:,None]*6+np.arange(6)
    sample=sparse.coo_matrix((V.flatten(),(rows,cols.ravel())),shape=(len(V),len(A.f))).tocsc()
    receiver=[-16.,147.,426.]
    path=np.linalg.norm(receiver-points,axis=1)
    gain=.18+.82*np.clip(((receiver-points)*normal).sum(1)/path,.0,1.)
    gain/=path
    gain/=gain.sum()
    ah=0.
    count=109
    hz=np.zeros((nstage,count))
    pulse=np.zeros_like(hz,dtype=complex)
    for j,(start,stop) in enumerate(zip(splits,splits[1:])):
        active=(A.damage>=start)|(A.damage<0)
        rows=A.rows[active].ravel();cols=A.cols[active].ravel()
        mat=sparse.coo_matrix((A.K[active].ravel(),(rows,cols)),A.fixed.shape).tocsc()+A.fixed
        d,U=eigsh(mat,k=count,M=M,which='LM',sigma=-3.127,v0=rng.standard_normal(M.shape[0]),tol=4.e-9)
        freq=np.sqrt(np.maximum(0.,d))*1000./(2.*pi)
        keep=(freq>169)&(freq<18700.)
        f=freq[keep];U=U[:,keep]
        err=np.linalg.norm(mat@U-(M@U)*d[keep],axis=0)/np.linalg.norm(mat@U,axis=0)
        ah=max(ah,err.max())
        # Modal radiation averaged over the actual outside and through bores.
        delay=(path-428.)/343000.
        gather=np.sum((sample@U)*np.exp(-2j*pi*delay[:,None]*f)*gain[:,None],axis=0)
        a=(span[start:stop]@U)*gather
        hz[start:stop,:len(f)]=f
        pulse[start:stop,:len(f)]=a
        if j==0:
            touch=(A.f@U)*gather
            tap=f
        if j%4==0 or stop==nstage:
            print('event',start,stop,'Hz',np.round(f[[0,min(len(f)-1,7),-1]]),'modes',len(f),flush=True)
    print('residual max',ah)
    np.savez(folder/'steps.npz',hz=hz,modes=pulse,tap=tap,touch=touch,energy=energy,offsets=splits)

def resonance(seed,tri,density,E,N,index,mass):
    volume,o,T=inertia(tri)
    cov=np.eye(3)*np.trace(T)*.5-T
    eig,R=np.linalg.eigh(cov)
    if np.linalg.det(R)<0:R[:,0]*=-1
    scale=2.61*np.sqrt(eig);A=R/scale
    # Analytic signed moment integration over all cell faces. The internal
    # interfaces contribute with opposite orientation before separation.
    tet=(tri-o)@A
    order,w=recipe(N)
    fac=np.linalg.det(tet)
    H=integrate(tet,fac/fac.sum(),order)*w
    spec=properties(E,.18,density)
    field=spec[:,None]*H[None,:]/density
    freq,U=solve(field,scale,N,28)
    keep=freq<19480.
    f=freq[keep]
    U=np.einsum('ij,jkt->ikt',R,U[:,:,keep])
    n=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
    w=np.linalg.norm(n,axis=1)
    rng=np.random.default_rng(771*seed+index)
    total=w.sum()
    receiver=[]
    if not len(f):receiver=np.empty((6,0),complex)
    else:
        # Scalar Helmholtz radiation quadrature. Internal facets cancel
        # prior to scatter by the moving outer surfaces.
        count=1823+int(min(5210,total*.221))
        pick=np.searchsorted(np.cumsum(w),total*(np.arange(count)+.5)/count)
        normal=n[pick]/w[pick,None]
        points=np.sum(rng.dirichlet(np.ones(3),count)[:,:,None]*tri[pick],axis=1)-o
        D=basis(points@A,N)
        proj=np.einsum('ij,ik,jks->is',normal,D,U,optimize=True)
        for vec in np.r_[np.eye(3),-np.eye(3)]:
            dt=points@vec/343000.
            receiver.append(np.mean(proj*np.exp(2j*pi*dt[:,None]*f),axis=0))
    return dict(id=index,hz=f,lowest=freq[0],U=U,transform=A,volume=volume,area=total*.5,
                density=density,mass=mass,n=N,receiver=np.asarray(receiver),center=o)
def fragments(seed,b,A,parts,folder):
    spec=json.loads((folder.parent/'rigid.json').read_text())['spec']
    _,d=unpack('claybrick-'+str(seed))
    indices={int(b):[j]for j,(b,k,n)in enumerate(d['bodies'])}
    del d
    for j in range(len(spec)-1,-1,-1):
        if j in indices:continue
        indices[j]=sum((indices[v]for v in spec[j]['children']),[])
    N=int(os.getenv('ORDER',8))
    records=[];found=0
    for j,s in enumerate(spec):
        mass=s['mass']
        n=N-(1 if mass<14 else 0)-(1 if mass<4.4 else 0)
        chunk=np.vstack([parts[k]['tri']for k in indices[j]])
        radius=np.linalg.norm(np.ptp(chunk.reshape(-1,3),axis=0))
        file=folder/('%03d-%d.npz'%(j,n))
        if os.getenv('REPEAT') and file.exists():
            cell=dict(np.load(file))
        elif radius<11.8 or mass<.084:
            # The roll-off of a sub-centimetre corner's impact is retained
            # from its contact pulse. Do not extrapolate unresolved modes.
            cell=dict(id=j,hz=[],U=np.empty((3,1,0)),volume=mass/.001833,n=n,
                      transform=np.eye(3),receiver=np.empty((6,0),complex),lowest=0.,mass=mass,center=np.zeros(3))
            np.savez(file,**cell)
        else:
            cell=resonance(seed,chunk,1833.,A.E*1.e6,n,j,mass)
            assert abs(mass-cell['volume']*.001833)<.0003
            np.savez(file,**cell)
        records.append([j,mass,n,len(cell['hz']),float(cell['lowest'])])
        found+=len(cell['hz'])
        if j%100==0:print(j,len(spec),'bodies',found,'modes',flush=True)
    (folder/('record-%d.json'%N)).write_text(json.dumps(records))
    print(len(records),'bodies',found,'modes')
if __name__=='__main__':
    for seed in sys.argv[1:]or [52,65]:
        seed=int(seed)
        b,parts,A=prepare_unit(seed,'C'if seed==52 else 'D')
        folder=BAKE/'claybrick'/str(seed)/'acoustic'
        folder.mkdir(exist_ok=True)
        if not os.getenv('SKIPWEB'):bonds(seed,b,A,parts,folder)
        if not os.getenv('SKIPCHIPS'):fragments(seed,b,A,parts,folder)
