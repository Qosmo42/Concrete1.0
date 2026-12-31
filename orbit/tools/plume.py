"""Voxelized obstacles, moving air, mineral dust and deposited powder.

One-way coupled small particles. The velocities for the obstacle boundary
come from samples inside the actual rendered shards, not their convex hulls.
"""
from unpack import *
import os,subprocess
from numba import njit
from scipy.spatial.transform import Rotation
from scipy.ndimage import gaussian_filter

@njit(cache=True)
def interior(tri,step,seed):
    # Half-open vertical parity columns on an offset lattice. Body space.
    v=tri.reshape(-1,3)
    ox,oy,oz=np.array([v[:,i].min() for i in range(3)])-step*np.array([.7831,.73463,.5187])
    X,Y,Z=[int(np.ptp(v[:,i])/step)+4 for i in range(3)]
    bins=np.zeros((X,Z,Y),np.uint8)
    for j in range(len(tri)):
        a,b,c=tri[j]
        u=b-a;h=c-a
        d=u[0]*h[2]-h[0]*u[2]
        if abs(d)<1.e-11:continue
        x0=int(np.ceil((min(a[0],b[0],c[0])-ox)/step))
        x1=int(np.floor((max(a[0],b[0],c[0])-ox)/step))
        z0=int(np.ceil((min(a[2],b[2],c[2])-oz)/step))
        z1=int(np.floor((max(a[2],b[2],c[2])-oz)/step))
        for x in range(x0,x1+1):
            px=x*step+ox-a[0]
            for z in range(z0,z1+1):
                pz=z*step+oz-a[2]
                s=(px*h[2]-pz*h[0])/d
                t=(pz*u[0]-px*u[2])/d
                if s<0 or t<0 or s+t>=1.:continue
                low=int(np.ceil((a[1]+s*u[1]+t*h[1]-oy)/step))
                bins[x,z,low]^=1
    out=np.empty((X*Y*Z,3),np.float32)
    n=0
    for x in range(X):
        for z in range(Z):
            flag=0
            for y in range(Y):
                flag^=bins[x,z,y]
                if not flag:continue
                out[n,0]=x*step+ox;out[n,1]=y*step+oy;out[n,2]=z*step+oz
                n+=1
    return out[:n].copy()

def obstacles(m,d,step=1.566):
    chunks=[];owner=[]
    for b,k,n in d['bodies']:
        q=interior(d['vertices'][k:k+n].reshape(-1,3,3).astype('d'),step,b)
        chunks.append(q);owner.append(np.full(len(q),int(b),'i'))
    centers=np.vstack(chunks)
    weights=np.empty((len(centers),4),'f')
    weights[:,:3]=centers;weights[:,3].view('i')[:]=np.concatenate(owner)
    print('matrix samples',len(centers),'represented grams',round(len(centers)*step**3*.001833,2),flush=True)
    return weights
def particles(m,d,N=9):
    p=BAKE/m['id']/str(m['seed'])
    rng=np.random.default_rng(92713+m['seed'])
    u=rng.uniform
    with np.load(p/'grains-17462.npz')as f:
        seed=f['emit']
    s=np.repeat(seed,N,axis=0)
    n=len(s);source=np.empty((n,10),'f')
    source[:,:3]=s[:,2:5]+rng.normal(size=(n,3))*u(.013,1.069,(n,1))
    life=s[:,0]
    early=life<180*m['opening']
    source[:,3:6]=s[:,5:8]*u(.44,1.33,(n,1))+rng.normal(0,[154,106,168],(n,3))
    source[:,6]=(s[:,1]==3)*.169+rng.lognormal(-.152,.47,n)
    # Drag response near terminal speed, plus a brief unresolvable
    # jet of air between opposing crack faces at release.
    source[:,7]=np.clip(rng.lognormal(-5.96,.836,n),.00055,.021)
    source[:,8]=life/180.+rng.exponential(.00934,n)
    source[:,9]=u(-1.,1.,n)
    source[:,6]*=np.clip(.229+s[:,8]*.341+.00084*np.linalg.norm(s[:,5:8],axis=1),.1,1.8)
    source[early,6]*=.218
    source[:,1]=np.maximum(.54,source[:,1])
    return np.ascontiguousarray(source[source[:,8].argsort()])
def compile():
    exe=BAKE/'bin'/'drift'
    src=ROOT/'orbit/tools/polish/drift.cpp'
    if not exe.exists() or exe.stat().st_mtime<src.stat().st_mtime:
        subprocess.run(['clang++','-O3','-ffp-contract=fast','-mcpu=native','-Wall','-Wextra','-std=c++20',src,'-o',exe],check=True)
    return exe
def solve(key):
    m,d=unpack(key)
    folder=BAKE/'plume'/key
    folder.mkdir(parents=True,exist_ok=True)
    first=round(m['opening']*180)
    f=np.unique(np.r_[0,first-105,first+np.arange(-89,0,15),
             first+np.arange(0,26,2),first+np.arange(26,76,3),first+np.arange(76,173,5),
             first+np.arange(173,318,7),first+np.arange(318,538,9),np.arange(first+538,len(d['clock']),12),
             len(d['clock'])-1]).astype('i')
    origin=folder/'source.bin'
    path=folder/'density.bin'
    if not os.getenv('PACK'):
        step=1.566
        exe=compile()
        p=obstacles(m,d,step)
        seeds=particles(m,d)
        poses=d['motion'].copy()
        q=poses[:,:,3:]
        q[np.linalg.norm(q,axis=2)<.52]=[0,0,0,1]
        mat=Rotation.from_quat(q.reshape(-1,4)).as_matrix().reshape(*q.shape[:-1],3,3)
        matrix=np.concatenate([mat,poses[:,:,:3,None]],axis=-1).astype('f')
        with origin.open('wb') as out:
            np.array([len(d['clock']),q.shape[1],len(p),len(f),len(seeds),first],'i').tofile(out)
            np.array([m['die'],step],'f').tofile(out)
            for x in (d['clock'][:,1],f,p,matrix,seeds):x.tofile(out)
        subprocess.run([exe,origin,path],check=True)
    with path.open('rb')as stream:
        X,Y,Z,L,count=np.fromfile(stream,'i',count=5)
        h=np.fromfile(stream,'f',count=1)[0]
        assert count==len(f)
        density=np.fromfile(stream,'f',count=X*Y*Z*count).reshape(len(f),Z,Y,X)
        deposits=np.fromfile(stream,'f').reshape(len(f),L,L)
    assert np.isfinite(density).all() and np.isfinite(deposits).all()
    print('cloud',density.shape,'maximum',density.max(),'occupied %',round((density>0).mean()*100.,1))
    for arr in (density,deposits):
        print('mass fraction',np.round(arr.reshape(len(f),-1).sum(1)[::10],1),'levels',
              np.round(np.quantile(arr[arr>0],[.5,.83,.951,.992,.9999]),4))
    pack=Archive('dust-'+key,dict(size=[int(X),int(Y),int(Z)],grid=float(h),pad=int(L)))
    pack.push('stamps',f.astype('u2'))
    density=gaussian_filter(density,(0.,.528,.51,.528),radius=(0,1,1,1))
    exposure=float(os.getenv('EXPOSURE','37.25'))
    film=float(os.getenv('DEPOSIT','.848'))
    pack.push('cloud',np.clip(np.sqrt(density)*exposure,0,255).round().astype('u1'))
    sheet=gaussian_filter(deposits,(0,.994,.994))
    pack.push('fallen',np.clip((1.-np.exp(-sheet*film))*255.,0.,255.).round().astype('u1'),True)
    pack.save()
if __name__=='__main__':
    for key in sys.argv[1:] or ['claybrick-52','claybrick-65']:solve(key)
