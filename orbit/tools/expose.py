"""Per-surface light transport between moving pieces, including drilled cavities."""
import os,subprocess
from unpack import *
from scipy.spatial.transform import Rotation
exe=BAKE/'bin/exposure'
def compile():
    folder=ROOT/'orbit/tools/polish'
    src=folder/'exposure.cpp'
    if not exe.exists() or exe.stat().st_mtime<max(src.stat().st_mtime,(folder/'visibility.cpp').stat().st_mtime):
        subprocess.run(['clang++','-std=c++20','-mcpu=native','-O3','-ffp-contract=fast',str(src),'-o',str(exe)],check=True)

def index(d):
    p=[];n=[];f=[];bodies=[];offset=0
    for b,k,length in d['bodies']:
        pos=d['vertices'][k:k+length]
        region=d['region'][k:k+length].reshape(-1,1)
        normal=d['normals'][k:k+length]
        # One sample per distinct vertex of each manufactured surface.
        v=np.c_[np.round(pos,5),region]
        _,take,ix=np.unique(v,axis=0,return_index=True,return_inverse=True)
        w=np.array([np.bincount(ix,weights=q) for q in normal.T]).T
        w/=np.maximum(np.linalg.norm(w,axis=1)[:,None],.0001)
        p.append(pos[take]);n.append(w)
        bodies.append(np.full(len(take),b,'i'))
        f.append(ix+offset)
        offset+=len(take)
    return np.vstack(p),np.vstack(n),np.concatenate(bodies),np.concatenate(f)

def poses(d,frames):
    sample=d['motion'][frames].astype('d')
    v=sample[:,:,3:]
    active=(np.linalg.norm(v,axis=2)>.01)&(frames[:,None]>=d['life'][None,:,0])&(frames[:,None]<d['life'][None,:,1])
    v[~active]=[0.,0.,0.,1.]
    m=np.zeros((len(sample),sample.shape[1],4,4),'f')
    m[:,:,:3,:3]=Rotation.from_quat(v.reshape(-1,4)).as_matrix().reshape(*v.shape[:2],3,3).transpose(0,1,3,2)
    m[:,:,3,:3]=sample[:,:,:3]
    m[:,:,3,3]=active
    return m

def frames(m,d):
    clock=d['clock'][:,0];fps=1./clock[1]
    n=len(clock)
    if m['id']=='claybrick':
        a=int(np.argmin(abs(clock-m['opening'])))
        idx=np.r_[0,a-77,a-23,a-6,a-2,a-1,a+np.arange(19),a+np.arange(19,76,2),
                  a+np.arange(76,175,4),a+np.arange(175,381,7),a+np.arange(381,529,11),
                  np.arange(a+529,n,28),n-1]
    elif m['id']=='bearing':
        a=int(np.argmin(abs(clock-m['start'])))
        idx=np.r_[0,a-1,a+np.arange(0,50),a+np.arange(50,125,2),a+np.arange(125,219,5),
                  a+np.arange(219,359,9),a+np.arange(359,619,17),np.arange(a+619,n,49),n-1]
    elif m['id']=='bowling':
        release=int(np.argmin(abs(clock-m['start'])))
        idx=np.r_[0,release-1,release+np.arange(0,13),release+np.arange(13,59,2),release+np.arange(59,187,4),
                  release+np.arange(187,350,8),release+np.arange(350,682,15),np.arange(release+682,n,23),n-1]
    else:
        idx=np.r_[0:len(clock):max(1,round(fps/44)),n-1]
    return np.unique(idx[(idx>=0)&(idx<n)]).astype('i')
def sample(key):
    quick=os.getenv('DRAFT')
    folder=JOBS/('illumination-fast' if quick else 'illumination')/key
    folder.mkdir(parents=True,exist_ok=True)
    m,d=unpack(key)
    f=frames(m,d)
    if quick:
        a=np.argmin(abs(d['clock'][:,0]-m.get('opening',m.get('start'))))
        f=np.unique(np.r_[0,a-1,a+np.array([3,9,17,28,39,56,82,102,157,251,311,421,482]),len(d['clock'])-1])
    q=poses(d,f)
    p,n,b,ix=index(d)
    settings={'bowling':216,'claybrick':76,'bearing':32}
    radius=float(os.getenv('LENGTH',settings.get(m['id'],78)))
    rays=int(os.getenv('RAYS',112))
    a=folder/'batch.bin';o=folder/'visible.bin'
    print(key,len(p),len(f),rays,'directions',flush=True)
    with a.open('wb')as z:
        np.array([q.shape[1],len(f),len(p),round(radius*1000)],'i').tofile(z)
        for v in p,n:np.c_[v,np.zeros(len(p))].astype('f').tofile(z)
        b.astype('i').tofile(z)
        np.array([len(ix)//3],'i').tofile(z)
        ix.astype('i').tofile(z);q.tofile(z)
    if not os.getenv('PACK'):subprocess.run([exe,a,o,str(rays),os.getenv('WORKERS','7')],check=True)
    light=np.fromfile(o,'u1').reshape(len(f),len(p),2)
    assert light.max()>58 and (light[:,:,0]>=light[:,:,1]).all()
    print('Occlusion',light.mean((1,2))[::max(1,len(f)//10)],flush=True)
    ar=Archive('light-'+key,dict(samples=rays,vertices=len(p)))
    ar.push('frames',f.astype('u2'))
    ar.push('sites',ix.astype('u2' if len(p)<65536 else 'u4'))
    ar.push('blocked',light,True)
    ar.save()

if __name__=='__main__':
    compile()
    for key in sys.argv[1:]:sample(key)
