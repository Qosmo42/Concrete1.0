"""Mutual occlusion of the moving crisps. Trace the warped, two-sided
compressed skins and the steel anvil in their actual pose. The moving
punch uses live contact lighting so it can be withdrawn independently.
"""
import os,subprocess
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d
from chipskin import Skins
import wafers
from expose import poses,unpack,ROOT,BAKE,Archive,sys
exe=BAKE/'bin/occlusion-fried'
def compile():
    p=ROOT/'orbit/tools/polish'
    src=p/'exposure.cpp'
    if not exe.exists() or exe.stat().st_mtime<max(src.stat().st_mtime,(p/'visibility.cpp').stat().st_mtime):
        subprocess.run(['clang++','-DCRISP_FILM','-std=c++20','-mcpu=native','-O3','-ffp-contract=fast',str(src),'-o',str(exe)],check=True)
def ordinal(panels):
    counts=2*panels[:,1]+3*panels[:,2]
    return np.repeat(np.arange(len(panels)),counts.astype(int))
def links(small,d,active,fine):
    # Map only within the same moving plate, favouring vertices with
    # parallel normals, including broken lateral walls.
    c=np.c_[small.vertices,1.412*small.normals,ordinal(np.array(small.panels))*15][active]
    target=np.c_[d['surface'],1.412*d['skinNormal'],fine*15]
    dist,idx=cKDTree(c).query(target,k=3,workers=4)
    assert dist.max()<6.2 and np.all(fine[:,None]*15==c[idx,-1])
    w=1./(.32+dist**2.73)
    w=np.rint(255.*w/w.sum(1)[:,None]).astype('u4')
    print('site distance, mm',np.percentile(dist[:,0],[50,90,99,100]).round(3))
    return idx.astype('u4')|(w<<24)
def run(seed):
    key='chips-'+str(seed)
    m,d=unpack(key)
    c,info,p,b,v,loads,log=wafers.load(seed)
    assert (len(p),len(v))==d['motion'].shape[1::-1] and abs(loads[:,1].min()-d['clock'][:,1].min())<.001
    small=Skins(seed,p,True)
    surfaces=np.array(small.panels)
    # The top and bottom surfaces, plus one row of cross-section samples.
    active=np.zeros(len(small.vertices),bool)
    for i,n,h in surfaces:
        active[i:i+2*n]=True
        active[i+2*n+h:i+2*(n+h)]=True
    ix=links(small,d,active,ordinal(d['panels']))
    folder=c.folder/'light'
    folder.mkdir(parents=True,exist_ok=True)
    rays=int(os.getenv('RAYS',44))
    clock=d['clock'][:,0]
    f=np.unique(np.r_[0,c.at(c.contact)-4:len(v):int(os.getenv('PITCH',6)),len(v)-1])
    if os.getenv('DRAFT'):
        f=np.unique(np.r_[0,np.linspace(c.at(c.contact),len(v)-1,int(os.getenv('DRAFT'))).astype('i')])
    q=poses(d,f)
    q[:,:,3,3]=d['pore'][f]/65535.
    a=folder/'ray.bin';o=folder/'trace.bin'
    with a.open('wb')as z:
        np.array([len(p),len(f),len(active),22610],'<i4').tofile(z)
        np.c_[small.vertices,np.zeros(len(active))].astype('f').tofile(z)
        np.c_[small.normals,active.astype('f')-1.].astype('f').tofile(z)
        ordinal(surfaces).astype('i').tofile(z)
        np.array([len(small.faces)],'i').tofile(z)
        small.faces.astype('i').tofile(z);q.tofile(z)
    if not os.getenv('PACK'):subprocess.run([exe,a,o,str(rays),os.getenv('WORKERS','7')],check=True)
    trace=np.fromfile(o,'u1').reshape(len(f),len(active),2)[:,active]
    assert trace.max()>58 and (trace[:,:,0]>=trace[:,:,1]).all()
    # Mostly broader transport. Keep the very local darkening in crevices.
    light=trace[:,:,0].astype('f')*.786+trace[:,:,1].astype('f')*.214
    if not os.getenv('DRAFT'):
        light=gaussian_filter1d(light,.508,axis=0,mode='nearest')
    light=np.clip(np.rint(light*(63./255.)),0,63).astype('u1')
    print('mean visibility',np.round(1-light.mean(1)[::max(1,len(f)//9)]/63.,3))
    ar=Archive('light-'+key,dict(rays=rays,sites=int(np.sum(active)),points=len(ix)))
    ar.push('frames',f.astype('u2'))
    ar.push('sites',ix)
    counts=surfaces[:,1]*2+surfaces[:,2]
    ar.push('spans',np.c_[np.cumsum(counts)-counts,counts].astype('u4'))
    ar.push('blocked',light,True)
    ar.save()
if __name__=='__main__':
    compile()
    for arg in sys.argv[1:]:run(int(arg))
