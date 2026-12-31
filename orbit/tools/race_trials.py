"""Energy, restitution and lateral launch sweeps for the ball assembly."""
from bearing import *
from concurrent.futures import ThreadPoolExecutor

def candidates():
    for j,(h,a,e) in enumerate([(10.13,.076,.319),(11.89,.008,.333),(12.88,-.005,.353),(13.44,-.097,.399),(13.69,-.049,.277)]):
        for k,s in enumerate([.032,.049,.077,.117,.177,.241,.322]):
            yield dict(kinetic=s,rise=h,tilt=a,scatter=1513+27*j+k*14,resistance=e)
    for j,(r,h,a,e) in enumerate([(68.09,16.47,-.027,.389),(77.36,17.83,-.105,.322),(69.95,19.16,-.062,.366),
                                   (60.6,19.83,.004,.363),(61.7,21.27,-.086,.328),(68.6,22.26,-.055,.341)]):
        for k,s in enumerate([.047,.063,.082,.108,.134,.175,.236]):
            yield dict(kinetic=s,rim=r,rise=h,tilt=a,scatter=1434+13*j+5*k,resistance=e)

def one(run):
    i,(cfg,path)=run
    if not os.getenv('REUSE'):
        with (path/'out.log').open('w') as f:
            subprocess.run(['node','orbit/tools/rigid.mjs','balltrial',str(i)],cwd=ROOT,stdout=f,check=True)
    y=np.fromfile(path/'motion.f32','f').reshape((-1,len(cfg['spec']),7))
    p=y[-1,:,:3];live=np.linalg.norm(y[-1,:,3:],axis=1)>.94
    radial=np.linalg.norm(p[:,::2],axis=1)
    mass=np.array([part['mass'] for part in cfg['spec']])
    start=cfg['spec'][0]['first'];fps=cfg['fps'];moving=y[start:]
    rim=list(candidates())[i].get('rim',54.63)
    focus=live&(radial<rim)
    hit=json.loads((path/'approach.json').read_text())
    pulse=[e for e in hit if -5 in (e['info']['i'],e['info']['j'])]
    rest=json.loads((path/'contacts.json').read_text())['stats']
    major=np.where(mass>7.)[0]
    heights=(p[major,1]).round(1)
    # Exclude sleeping bodies that have been removed at the bottom.
    centers=np.linalg.norm(moving[:int(fps*.139),:,:3][:,:,[0,2]],axis=2)
    vs=np.linalg.norm(np.diff(moving[:int(fps*.11),:,:3],axis=0)*fps,axis=2)
    rt=(centers[:,major]>40).any(axis=1)
    escaped=(np.max(centers,axis=0)>rim+9).sum()
    return (i,round(100*mass@focus/mass.sum(),2),int(focus.sum()),int(rest['atRest']),len(pulse),
            round(float(radial[major].mean()),1),round(float(radial[major].min()),1),round(float(max(heights)),2),
            escaped,len(hit),round(float(np.quantile(vs,.986))), round(float(rest['correction']['max']),3),
            round(1000*np.argmax(rt)/fps,3) if rt.any() else -1.)

if __name__=='__main__':
    c,W=brittle(52)
    bodies=shape_set(c)
    def jobs():
        for i,kw in enumerate(candidates()):
            if i<int(os.getenv('FROM',0)):continue
            path=BAKE/'balltrial'/str(i)
            path.mkdir(exist_ok=True,parents=True)
            if not os.getenv('REUSE'):
                w=drive(c,bodies,W,**kw)
                cfg=dict(gap=c.gap,fps=c.fps,spec=w.bodies,options=w.options)
                (path/'rigid.json').write_text(json.dumps(cfg,default=packable,separators=(',',':'),allow_nan=False))
            else:cfg=json.loads((path/'rigid.json').read_text())
            yield i,(cfg,path)
    with ThreadPoolExecutor(int(os.getenv('WORKERS','4'))) as ex:
        rows=list(ex.map(one,jobs()))
    print('run, retained percent / pieces, rest, wall contacts, mean/min R, max height, out, pulses, speed, correction, wall ms')
    for row in rows:print(*row,flush=True)
    (BAKE/f"balltrial/results-{rows[0][0]}.json").write_text(json.dumps(rows,default=float))
