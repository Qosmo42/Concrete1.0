"""Check every saved shell pose with an independent edge-triangle test."""
from pathlib import Path
import json,sys
import numpy as np
from scipy.spatial import cKDTree
base=Path(__file__).resolve().parents[2]/'proof/trio/can'
dense='--burst' in sys.argv
source=base/'capture' if dense else base
poses=np.load(source/'poses.npy')
ref=np.load(base/'ref.npy')
record=np.load(source/'physics.npy')
track=json.loads((base/'track.json').read_text())
assert np.isfinite(poses).all() and np.isfinite(record).all()
if dense:
    ends=np.searchsorted(record[:,0],np.arange(len(poses))/120-1e-8)
    track['frames']=[dict(gap=record[k,1] if i else 147.5,force=record[k,3]) for i,k in enumerate(ends)]
    track['fps']=120
assert len(poses)==len(track['frames']) and len(poses)==round(track['fps']*record[-1,0])+1
if '--images' in sys.argv and not dense:
    from PIL import Image
    files=list(sorted((base/'frames').glob('*.png')))
    assert len(files)==len(poses)
    for i,f in enumerate(files):
        assert f.name==f'{i:03}.png'
        with Image.open(f) as im:
            assert im.size==(1440,810)
            im.verify()
R,S=ref.shape[0]-1,ref.shape[1]
faces=[]
for j in range(R):
    for i in range(S):
        a=j*S+i;b=j*S+(i+1)%S;c=a+S;d=b+S
        faces.extend([[a,b,c],[b,d,c]] if j%2==0 else [[a,b,d],[a,d,c]])
tri=np.array(faces)
edges=np.unique(np.sort(np.vstack([tri[:,[i,(i+1)%3]] for i in range(3)]),axis=1),axis=0)
dot=lambda a,b:np.einsum('ij,ij->i',a,b)
norm=lambda p:np.linalg.norm(p,axis=1)
# Adapted to the high-density native shell output from tools/can-check.py.
def intersections(x):
    a,b,c=x[tri].transpose(1,0,2)
    o,e=x[edges].transpose(1,0,2)
    l=norm(e-o);u=b-a;v=c-a
    area=norm(np.cross(u,v))
    ctr=(a+b+c)/3;mid=.5*(o+e)
    reach=.5*l.max()+np.max([norm(q-ctr).max() for q in (a,b,c)])
    pairs=cKDTree(mid).sparse_distance_matrix(cKDTree(ctr),reach,output_type='coo_matrix')
    k,h=pairs.row,pairs.col
    mask=np.ones(len(k),dtype=bool)
    for w in range(3):
        mask&=tri[h,w]!=edges[k,0]
        mask&=tri[h,w]!=edges[k,1]
    k=k[mask];h=h[mask]
    d=e[k]-o[k];s=o[k]-a[h]
    w=np.cross(d,v[h]);det=dot(w,u[h])
    det[np.abs(det)<1e-13]=np.nan
    r=dot(s,w)/det
    q=np.cross(s,u[h]);t=dot(d,q)/det;dist=dot(v[h],q)/det
    ok=(r>0)&(t>0)&(r+t<1)&(dist>0)&(dist<1)
    return area,l,int(ok.sum())
res=[]
for i,(v,frame) in enumerate(zip(poses,track['frames'])):
    x=v.reshape(-1,4)[:,:3].astype('d')
    y=frame['gap']-x[:,1]+1.24
    r=np.hypot(x[:,0]-12.9,x[:,2])-35.1+1.24
    punch=np.hypot(np.maximum(0,y),np.maximum(0,r))+np.minimum(0,np.maximum(y,r))-1.24
    a,l,folds=intersections(x)
    if i==0:area0=a;length0=l
    res.append(dict(frame=i,crossings=folds,minLocalAreaRatio=min(a/area0),sumAreaRatio=sum(a)/sum(area0),
        maxEdgeExtension=max(l/length0)-1,dieClearance=min(punch),bedClearance=min(x[:,1])))
    if i%15==0:print(i,folds,float(sum(a)/sum(area0)),flush=True)
phase=record[:,2];p=record[:,3:]
assert set(phase)==({0,1} if dense else {0,1,2,3,4})
assert np.all(np.diff(phase)>=0) and np.all(np.diff(record[:,0])>0)
summary=dict(peakLoadN=float(p[:,0].max()),workJ=float(p[-1,6]/1000),peakSamplesN=max(f['force'] for f in track['frames']),
    permanentWorkJ=float(p[-1,[4,5]].sum()/1000),meanForceMismatchN=np.abs(p[phase==1,0]-p[phase==1,45]).mean(),
    minLocalAreaRatio=min(r['minLocalAreaRatio'] for r in res),maxTotalAreaDrift=max(abs(r['sumAreaRatio']-1) for r in res),
    maxEdgeExtension=max(r['maxEdgeExtension'] for r in res),minDieClearance=min(r['dieClearance'] for r in res),
    minBedClearance=min(r['bedClearance'] for r in res),crossings=sum(r['crossings'] for r in res),frames=len(res))
(source/'validation.json').write_text(json.dumps(dict(summary=summary,frames=res),indent=2))
print(summary)
assert summary['minLocalAreaRatio']>.68 and summary['maxTotalAreaDrift']<.04
assert summary['minDieClearance']>-.14 and summary['minBedClearance']>-.14
assert summary['crossings']==0
