from fracture import *
def audit(folder):
    meta=json.loads((folder/'rigid.json').read_text())
    bodies=meta['spec'];height=np.array(meta['gap']);settings=meta['options'];dir=folder
    if (dir/'cuts.json').exists():bodies+=[a['packet'] for a in json.loads((dir/'cuts.json').read_text())]
    path=np.fromfile(dir/'motion.f32','f').reshape(len(height),len(bodies),7)
    record=json.loads((dir/'contacts.json').read_text())
    report=[]
    for i,s in enumerate(bodies):
        a=s.get('first',0);b=record['end'][i]
        if b<=a or 'points' not in s:continue
        if s.get('passive'):
            r=np.flatnonzero(np.linalg.norm(path[a:b,i,3:],axis=1)>.1)
            if not len(r):continue
            a+=int(r[0])
        line=path[a:b,i];pose=Rotation.from_quat(line[:,3:]).as_matrix()
        point=np.array(s['points']).reshape(-1,3)/s.get('shrink',1.)
        l=np.zeros(len(line));h=l.copy()
        for k in range(0,len(line),96):
            p=point@pose[k:k+96].transpose(0,2,1)+line[k:k+96,None,:3]
            y=p[...,1]
            l[k:k+96]=np.max(np.where(p[...,0]**2+p[...,2]**2<=193**2,-y,-10000.),axis=1)
            h[k:k+96]=np.max(np.where((p[...,0]-settings.get('x',0))**2+p[...,2]**2<=settings['die']**2,y-height[a:b][k:k+96,None],-10000),axis=1)
        x=np.maximum(l,h)
        bad=np.flatnonzero(x>.101)
        report.append([i,round(max(0,l.max()),3),round(max(0,h.max()),3),int(a+x.argmax()),int(a+bad[0]) if len(bad) else None,len(bad),round(s['extent'],1)])
    return report
if __name__=='__main__':
    for seed in sys.argv[2:]:
        f=BAKE/sys.argv[1]/seed;report=audit(f)
        print(sys.argv[1],seed, 'body, maxBelow, maxAbove, worst frame, first .1mm, count, extent')
        for row in report:
            if row[-2]>0:print(*row)
