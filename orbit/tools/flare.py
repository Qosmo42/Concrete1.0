"""Seek a complete post-fracture stroke, without deleting trapped pieces.

Vary the kinetic share, rolling and sliding while conserving each set of
release impulses. Test with the same Rapier bodies and the full press rig.
Only candidate parameters are kept. Regenerate the chosen event from its
solid tree and verify it independently against the visible geometry.
"""
from process import *
from scipy.spatial.transform import Rotation
from concurrent.futures import ThreadPoolExecutor
import subprocess,random
def tooling(die,rod):
    # Same lathed profile as subjects/common.js. Extend the narrow shank
    # for a deep stroke past tall, freely moving fragments.
    stem=min(47.,max(25.,die*.69))
    r=max(die+3.,93.)
    def cylinder(R,y0,y1):return dict(type='disc',r=R,h=y1-y0,offset=[0,(y0+y1)*.5,0])
    return [cylinder(die,0.,23.5),cylinder(stem+6,23.51,30.5),cylinder(stem,30.5,rod+27.5),cylinder(stem+15,rod+26.5,rod+34.5),
            cylinder(r,rod+33.9,rod+44.5),cylinder(r+1.78,rod+44.5,rod+83.95),cylinder(r+3.,rod+83.95,rod+99.9),
            cylinder(.73*r,rod+99.9,rod+122.6),cylinder(.62*r,rod+122.6,rod+214.)]
def pulse(seed,i):
    # Solids/drills and the times of the primary fracture stay unchanged.
    rng=np.random.default_rng(621376+int(i)*137+seed)
    u=rng.uniform
    if i>=170:
        return dict(gain=float(u(2.06,3.83) if seed==52 else u(1.79,3.66)),spread=float(u(.2,7.3)),drag=float(u(1.31,3.76)),tumble=float(u(1.53,5.91)),
                    floor=float(u(.063,.259)),height=1.28 if seed==52 else .86,down=3.35 if seed==52 else 3.571,keep=True,
                    die=float(rng.choice([65.48,60.48,53.8,49.75,45.19] if seed==52 else [71.6,67.8,59.7,52.8,48.6])),
                    rod=129. if seed==52 else 116.)
    if i>=110:
        return dict(gain=float(u(2.21,3.89) if seed==52 else u(2.33,3.72)),spread=float(u(.4,6.3)),drag=float(u(1.14,3.47)),tumble=float(u(1.99,4.84)),
                    floor=float(u(.049,.198)),height=1.36 if seed==52 else .96,down=3.35 if seed==52 else 3.571,keep=True,
                    die=float(rng.choice([65.48,60.48,53.8,49.75,45.19] if seed==52 else [79.6,67.8,59.7,52.8,48.6])))
    if i>=81:
        return dict(gain=float(u(1.53,3.54)),spread=float(u(.73,6.22)),drag=float(u(.72,3.015)),tumble=float(u(1.76,5.79)),
                    floor=float(u(.072,.266)),height=1.36 if seed==52 else .96,down=3.35 if seed==52 else 3.571,keep=True,
                    die=float(rng.choice([84.9,74.34,68.39,60.48] if seed==52 else [85.6,71.1,59.7,52.8])))
    if i>=31:
        return dict(gain=float(u(1.2,3.22)),spread=float(u(3.14,10.63)),drag=float(u(1.13,3.11)),tumble=float(u(2.12,6.16)),
                    floor=float(u(.238,.491)),height=.84 if seed==52 else .63,down=3.35 if seed==52 else 3.571,
                    die=float(rng.choice([117.3,87.15,73.8] if seed==52 else [89.6,71.1,68.4])))
    return dict(gain=float(u(1.19,2.56) if seed==52 else u(1.13,2.28)),
                drag=float(u(.92,3.115)),tumble=float(u(2.57,5.89)),
                floor=float(u(.367,.618)),height=.84 if seed==52 else .63,
                down=3.35 if seed==52 else 3.571)
def configure(seed,tag=None):
    if tag is None:tag=os.getenv('FLARE')
    return pulse(seed,int(tag)) if tag else None
def energy(root,preset,work):
    # A velocity parallel to each daughter's centre-to-centre vector
    # adds no orbital torque. The offset sum weighted by mass is zero.
    for o in root.nodes():
        if o.parent is None:continue
        o.v=o.v*preset['gain']+(o.center-o.parent.center)*preset['spread']
        o.w=o.w*preset['gain']
    amount=0.
    for o in root.nodes():
        if not o.children:continue
        v=sum(a.mass*a.v for a in o.children)
        L=sum(a.tensor@a.w+a.mass*np.cross(a.center-o.center,a.v) for a in o.children)
        assert np.linalg.norm(v)<1.e-5 and np.linalg.norm(L)<1.e-4
        o.release=sum(a.mass*(a.v@a.v)+a.w@a.tensor@a.w for a in o.children)*.5e-9
        amount+=o.release
    print('release energy',amount,'J from',work,'J',preset,flush=True)
    assert amount<work*.12
def stroke(c,start,cap,lower):
    line=[[c.contact,c.h],[start,2*cap],[start+.041,2*cap+1.49],[start+.26,2*cap+1.14],[c.bottom,lower]]
    c.gap[~c.down]=keyframe(c.t[~c.down],line,.13)
    c.gap+=(c.top-lower)*c.unload
def assess(seed,i,folder,spec,opt,W):
    r=json.loads((folder/'contacts.json').read_text())
    stats=r['stats']
    end=np.array(r['end'])
    tr=np.fromfile(folder/'motion.f32','f').reshape(-1,len(spec),7)
    n=len(tr)
    rel,traces=0.,[]
    maxh=0.;on=0.;display=0.;omega=0.;still=0.;edge=300.;drift=0.;near=0
    for index,m in enumerate(spec):
        if end[index]<n or abs(tr[-1,index,6])+np.linalg.norm(tr[-1,index,3:6])<.1:continue
        p=tr[-1,index,:3]
        ratio=m['mass']/spec[0]['mass']
        ar=np.linalg.norm(p[[0,2]])
        if p[1]<-62:continue
        on+=ratio
        if ar<250.:display+=ratio
        if ar<190.:near+=ratio
        drift=max(drift,np.linalg.norm(p-tr[-42,index,:3]))
        pts=Rotation.from_quat(tr[-1,index,3:]).apply(np.array(m['points']).reshape(-1,3))+p
        extent=np.hypot(pts[:,0]-opt['x'],pts[:,2])-W.get('die',opt['die'])
        ceiling=np.maximum(0.,pts[:,1]-W['height'])
        if np.any(extent<0.):
            maxh=max(maxh,np.max(ceiling[extent<0.]))
        if ratio>.017:
            d=np.min(extent)
            edge=min(edge,d)
            traces.append([round(a,2) for a in [*p,100*ratio,d]])
        if ratio>.035 and ar<259.:still+=1
    late=np.fromiter(r['reaction'],float)[round(2.08*300):]
    return dict(k=i,seed=seed,display=round(display,3),visible=still,rim=round(edge,2),near=round(near,3),
                overlap=round(float(maxh),3),maxCorrection=round(float(stats['correction']['max']),3),
                residual=round(stats['correction']['residual'],5),force=round(max(late),3),drift=round(float(drift),3),
                roll=round(stats['maxSpin'],1),speed=round(stats['maxSpeed'],1),lobes=traces)
def trials(args):
    slot,seed,start,n,stride=args
    tray='flareTest'+str(slot)+('C' if start>=110 else 'B' if start>=81 else '')
    folder=BAKE/'testing'/tray/'jobs'/'bowling'/str(seed)
    folder.mkdir(parents=True,exist_ok=True)
    original=json.loads((BAKE/'bowling'/str(seed)/'rigid.json').read_text())
    spec=original['spec']
    records=[]
    j=0
    wide=seed==52
    cmd=['node','orbit/tools/rigid.mjs','bowling',str(seed)]
    for i in range(start,n,stride):
        w=pulse(seed,i)
        c=Job('bowling',seed,215.56,approach=.56,down=w['down'],hold=.274,up=.945,pause=.61,fps=300,clearance=29.7)
        at=c.t[c.at(1.516 if wide else 1.693)]
        stroke(c,at,107.78-.5*(5.76 if wide else 6.51),w['height'])
        out=dict(w,gap=c.gap.tolist())
        if w.get('rod'):out['dies']=tooling(w['die'],w['rod'])
        (folder/'trial.json').write_text(json.dumps(out))
        step=subprocess.run(cmd,cwd=ROOT,env=dict(os.environ,PRESS_TRAY=tray,CAST_TRIAL='1'),
            stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,text=True)
        if step.returncode:
            print('failure',seed,i,step.stderr[-280:],flush=True)
            if not records and j>1:raise ValueError('No valid trials')
            j+=1
            continue
        q=assess(seed,i,folder,spec,original['options'],w)
        records.append(q)
        print(*[v for k,v in q.items() if k!='lobes'],flush=True)
        (folder/'results.json').write_text(json.dumps(records,default=float))
    return records
if __name__=='__main__':
    start,count,workers=map(int,sys.argv[1:4])
    cases=[(j*2+v,seed,j+start,count+start,workers)for j in range(workers)for v,seed in enumerate((52,61))]
    with ThreadPoolExecutor(2*workers)as ex:
        data=sum(ex.map(trials,cases),[])
    (BAKE/'studies'/('flare'+str(start)+'.json')).write_text(json.dumps(data,default=float))
