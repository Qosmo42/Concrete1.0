"""Leave the local stack solver when an untethered piece reaches the
skirt of the steel disk. Handoff to the complete machine collision model.
"""
from wafers import *
def spill(c,p,info,a,gap):
    outer=np.hypot(a[:,:,0],a[:,:,2])>181.
    indices=np.flatnonzero(outer.any(0))
    if not len(indices):return []
    path=BAKE/'starch'/str(c.seed)
    path.mkdir(parents=True,exist_ok=True)
    allvel=np.memmap(c.folder/'tactile.bin','f',mode='r',shape=(len(a),len(p),10))
    specs=[]
    for idx in indices:
        k=int(np.argmax(outer[:,idx]))
        item=p[idx]
        y=a[k,idx]
        hull=item['collision']
        h=y[7]*item['t']*.5
        points=np.vstack([hull+[0,h,0],hull-[0,h,0]])
        Ix,Iy,Iz,off=item['inertia']
        moment=np.array([[Ix,0.,off],[0.,Iy,0.],[off,0.,Iz]])
        out,frame=np.linalg.eigh(moment)
        if np.linalg.det(frame)<0:frame[:,0]*=-1.
        v=allvel[k,idx]
        specs.append(dict(first=k,p=y[:3].tolist(),q=y[3:7].tolist(),v=v[4:7].tolist(),spin=v[7:10].tolist(),
            extent=float(np.linalg.norm(points,axis=1).max()),points=points.ravel().tolist(),envelope=points.ravel().tolist(),
            mass=item['mass'],inertia=out.tolist(),frame=Rotation.from_matrix(frame).as_quat().tolist()))
    options=dict(fullRig=True,listen=True,iterations=9,substeps=5,support=False,allowed=.002,hz=562.,scale=5.,
                 drag=5.23,tumble=8.64,limit=4.,skin=.017,mu=.314,e=.163,bedBounce=.177,die=info['die'])
    (path/'rigid.json').write_text(json.dumps(dict(options=options,spec=specs,fps=c.fps,gap=gap.tolist())))
    subprocess.run(['node','orbit/tools/rigid.mjs','starch',str(c.seed)],stdout=subprocess.DEVNULL,check=True)
    record=np.fromfile(path/'motion.f32','f').reshape(len(a),len(indices),7)
    for j,i in enumerate(indices):
        k=specs[j]['first']
        assert np.linalg.norm(a[k,i,:3]-record[k,j,:3])<.001
        q=record[k:,j].copy()
        cut=(q[:,1]<-169.)|(np.linalg.norm(q[:,3:7],axis=1)<.5)
        if cut.any():
            end=int(np.argmax(cut))
            assert end>0
            q[end:]=q[end-1]
        a[k:,i,:7]=q
    clicks=[]
    for d in json.loads((path/'approach.json').read_text()):
        t,i,j,e,x,y,z,speed=d['row']
        if i<0:i,j=j,i
        if i>=0:clicks.append([t,int(indices[i]),-1 if j<0 else int(indices[j]),e,x,y,z,speed])
    print('over rim',len(specs),'impacts',len(clicks),'final height',np.round(a[-1,indices,1],2))
    return clicks
