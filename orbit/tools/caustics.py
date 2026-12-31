"""Light transport layers for intact soda-lime glass. Each layer is a
view-independent irradiance and first angular moment field in millimetres.
Run from the repository root with a local C++20 compiler and Numpy."""
from unpack import *
from scipy.spatial.transform import Rotation
import subprocess,cv2,os
cv2.setNumThreads(1)
def norm(v):return v/np.linalg.norm(v)
def basis(axis):
    x=norm(np.cross(axis,[0.,1.,0.]))
    y=norm(np.cross(x,axis))
    return x,y
def light(c):
    c=np.array(list(bytes.fromhex(c)),float)/255.
    return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def lights():
    panel=json.loads((ROOT/'orbit/src/studio/lamps.json').read_text())
    sources=[]
    for p,target,W,H,L,color in panel:
        n=norm(np.array(target)-p)
        x,y=basis(n)
        sources.append(np.r_[p,x*W,y*H,n,light(color)*(W*H*L)])
    for pos,spread,gain,hue in [([-325,442,342],.14,1.23,'fff2dd'),
      ([310,233,-406],.122,.47,'badaff'),([300,76,350],.19,.09,'ffebda')]:
        n=norm(np.array(pos))
        x,y=basis(n)
        sources.append(np.r_[n,x*spread,y*spread,-n,light(hue)*gain])
    sources.append(np.zeros(15))
    return sources
def setup(key):
    meta,d=unpack(key)
    n=len(meta['glass'])
    side=int(os.getenv("GRID","384"))
    span=144.
    a=float(d['clock'][0,1])
    die=meta['die']
    h0=meta['glass'][-1]['r']*2-.35
    gaps=[round(x,4) for x in np.r_[np.linspace(h0,meta['height']+.21,3),
          np.linspace(meta['height']+2.,a,6),1.e5]]
    lamps=lights()
    N=int(os.getenv("RAYS","3600000"))
    pack=[]
    add=lambda values:pack.append(' '.join(map(str,values)))
    add([n,side,len(gaps),N,len(lamps),side/span,die,max(25,min(47,die*.69))])
    add(gaps)
    for g in meta['glass']:
        R=Rotation.from_quat(g['q']).as_matrix()
        add(np.r_[g['p'],R.ravel(),g['r']].tolist()+[g['hue']])
    for a in lamps:add(a)
    return ('\n'.join(pack)+'\n').encode(),dict(n=n,side=side,span=span,gaps=gaps,paths=N*n,states=n)

def build(key):
    instructions,header=setup(key)
    side=header['side'];n=header['states'];levels=len(header['gaps'])
    path=BAKE/'bin'/(key+'-photons.bin')
    binary=BAKE/'bin'/'photons'
    pre=path.with_suffix('.config')
    if not pre.exists() or pre.read_bytes()!=instructions or not path.exists() or binary.stat().st_mtime>path.stat().st_mtime:
        with path.with_suffix('.tmp').open('wb') as f:subprocess.run([binary],input=instructions,stdout=f,check=True)
        path.with_suffix('.tmp').replace(path)
        pre.write_bytes(instructions)
    field=np.memmap(path,dtype='f',mode='r',shape=(n,levels,side,side,6))
    pack=Archive('beam-'+key,header)
    # A 10-bit/per-axis signed moment is unnecessary after spatial filtering.
    # Eight-bit RGB is logarithmically encoded *before* sparse tile detection.
    maps=[];regions=[];start=0
    tile=16
    assert side%tile==0
    width=side//tile
    for k in range(n):
        energy=np.zeros_like(field[k,0])
        for j in range(levels):
            energy+=field[k,j]
            q=.78*cv2.GaussianBlur(energy,(0,0),.268*side/header['span'])
            q+=.22*cv2.GaussianBlur(energy,(0,0),.772*side/header['span'])
            lum=q[...,:3]@np.array([.2126,.7152,.0722],dtype='f')
            direction=q[...,3:]/np.maximum(lum[...,None],.0001)
            peak=np.linalg.norm(direction,axis=-1)
            d=np.clip(np.round(direction*126.+128.),0,255).astype('u1')
            idx=lum>.0021
            rgb=np.clip(np.round(np.log2(1.+12.*q[...,:3])*28.118),0,255).astype('u1')
            data=np.zeros((side,side,8),dtype='u1')
            data[...,:3]=rgb
            data[...,3]=np.minimum(255,np.round(peak*255.)).astype('u1')
            data[...,4:7]=d
            data[~idx]=0
            data[...,7]=255*idx
            patches=data.reshape(width,tile,width,tile,8).transpose(0,2,1,3,4).reshape(-1,tile,tile,8)
            keys=np.where(patches[...,7].max((1,2))>0)[0]
            maps.append(patches[keys])
            regions.append(keys)
            if j in [0,levels-2,levels-1] and k in [0,n-1]:
                print(key,k,j,'energy',round(lum.sum()*(header['span']/side)**2,2),'lit',np.sum(idx),
                    'percentiles',np.round(np.quantile(lum[idx],[.1,.5,.95,.99,1]),4) if np.any(idx) else '-')
    patches=np.concatenate(maps)
    pack.meta.update(tile=tile)
    pack.push('offsets',np.cumsum([0]+[len(i) for i in regions]).astype('u4'))
    pack.push('keys',np.concatenate(regions).astype('u2'))
    pack.push('power',patches[...,:4])
    pack.push('direction',patches[...,4:])
    pack.save()
if __name__=='__main__':
    binary=BAKE/'bin'/'photons'
    src=ROOT/'orbit/tools/photons.cpp'
    if not binary.exists() or binary.stat().st_mtime<src.stat().st_mtime:
        subprocess.run(['clang++','-std=c++20','-O3','-mcpu=native','-ffp-contract=fast','-Wall','-Wextra',src,'-o',binary],check=True)
    for key in sys.argv[1:] or ('marbles-87','marbles-52'):build(key)
