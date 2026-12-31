"""Secondary integration on the skirt and the larger machine frame.
Hand off only detached halves which clear a 188 mm radius and can no
longer interact with the tower. Matched centre of mass and angular speed.
"""
from clutch_run import results,name
from snap_parts import *
from scipy.spatial.transform import Rotation
import subprocess

def secondary(c,tag,a,b,impact):
    idx=np.nonzero(b[-1,:,12]<.5)[0]
    if not len(idx):return b,impact
    m=c.folder/('assembly'+tag+'.rail.npz')
    if m.exists() and m.stat().st_mtime>max(name(c,tag).with_suffix('.bin').stat().st_mtime,Path(__file__).stat().st_mtime):
        with np.load(m) as r:
            poses=b.copy()
            poses[:,r['idx']]=r['pose']
            return poses,r['contacts']
    b=b.copy()
    groups=c.meta['blocks'];templates=c.templates
    offset=np.array([0.,.847,0.])
    parts=[]
    for j in idx:
        k=int(np.argmax(np.linalg.norm(b[:,j,:3:2],axis=1)>=188.))
        row=b[k,j]
        assert row[11]>.99999 and max(row[7:9])<.00003,(tag,j,k,row)
        p=row[:3]+Rotation.from_quat(row[3:7]).apply(offset)
        shape=templates[2*groups[j//2][0]+j%2][0]
        points=reduce_hull(shape-[(-8 if j%2==0 else 8),4.8,0]-offset,138).ravel().tolist()
        parts.append(dict(p=p.tolist(),q=row[3:7].tolist(),v=(row[15:18]*1000.).tolist(),spin=(row[18:]*1000.).tolist(),
          first=k,extent=13.7,points=points,envelope=points,mass=1.17658,inertia=(1.17658*np.array([34.37,46.23,34.51])).tolist()))
    settings=dict(fullRig=True,listen=True,iterations=7,substeps=3,support=False,allowed=.003,hz=611.,scale=16.,
                  drag=.237,tumble=.786,limit=16.,skin=.027,mu=.327,e=.444,bedBounce=.311,die=c.die)
    recipe=dict(fps=c.fps,gap=c.gap.tolist(),spec=parts,options=settings)
    (c.folder/'rigid.json').write_text(json.dumps(recipe))
    subprocess.run(['node','orbit/tools/rigid.mjs',c.id,str(c.seed)],check=True,stdout=subprocess.DEVNULL)
    record=np.fromfile(c.folder/'motion.f32','f').reshape(c.n,len(idx),7)
    for i,j in enumerate(idx):
        k=parts[i]['first']
        cur=record[k:,i].astype('d')
        cut=(np.linalg.norm(cur[:,3:],axis=1)<.5)|(cur[:,1]<-168.)|(np.linalg.norm(cur[:,[0,2]],axis=1)>662.)
        end=k+int(np.argmax(cut)) if np.any(cut) else c.n
        cur=cur[:end-k]
        q=cur[:,3:]
        flip=np.sum(q[1:]*q[:-1],axis=1)<0
        q[1:]*=np.cumprod(1-2*flip)[:,None]
        if q[0]@b[k,j,3:7]<0.:q*=-1
        rot=Rotation.from_quat(q)
        p=cur[:,:3]-rot.apply(offset)
        assert np.linalg.norm(b[k,j,:3]-p[0])<.001
        b[k:end,j,:3]=p
        b[k:end,j,3:7]=rot.as_quat()
        scale=c.fps*.001
        b[k+1:end,j,15:18]=np.diff(cur[:,:3],axis=0)*scale
        b[k+1:end,j,18:]=(rot[1:]*rot[:-1].inv()).as_rotvec()*scale
        b[k:end,j,12]=1.
        b[end:,j]=b[end-1,j]
        b[end:,j,12]=0.
        b[end:,j,15:]=0.
    rows=[]
    for d in json.loads((c.folder/'approach.json').read_text()):
        t,i,j,e,x,y,z,v=d['row']
        n=np.asarray(d['info']['n'])
        if i<0:i,j,n=j,i,-n
        if i<0:continue
        rows.append([t,1 if j<0 else 0,idx[i],-1 if j<0 else idx[j],x,y,z,*n,v*.001,e*1000.,v*.0081])
    handoff={j:parts[i]['first']/c.fps for i,j in enumerate(idx)}
    for col in [2,3]:
        impact=impact[np.array([t<handoff.get(int(j),np.inf) for t,j in impact[:,[0,col]]])]
    if rows:impact=np.concatenate((impact,np.array(rows)))
    impact=impact[impact[:,0].argsort(kind='stable')]
    print('skirt',len(idx),len(rows),'nearest',b[-1,idx,1].round(2))
    np.savez_compressed(m,pose=b[:,idx],idx=idx,contacts=impact)
    return b,impact
