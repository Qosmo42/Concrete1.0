"""Profile low-speed chatter and support damping after a free release."""
from archive import *
from concurrent.futures import ThreadPoolExecutor
import subprocess,os
def measure(run):
    seed,trial,a=run
    src=BAKE/'bowling'/str(seed)
    cfg=json.loads((src/'rigid.json').read_text())
    start=cfg['spec'][0]['end'];fps=cfg['fps'];n=len(cfg['gap'])
    k=seed*100+trial
    tgt=BAKE/'settling'/str(k)
    if trial:
        tt,natural,drag,tumble,limit=a
        cfg['options'].update(settle=start+round(fps*tt),
            resting=dict(natural=natural,drag=drag,tumble=tumble,limit=limit))
        tgt.mkdir(exist_ok=True,parents=True)
        if not os.getenv('REVIEW'):
            (tgt/'rigid.json').write_text(json.dumps(cfg,separators=(',',':')))
            subprocess.run(['node','orbit/tools/rigid.mjs','settling',str(k)],cwd=ROOT,stdout=subprocess.DEVNULL,check=True)
    else:tgt=src
    def motion(path):return np.fromfile(path/'motion.f32','f').reshape((n,-1,7))
    prev=motion(src);y=motion(tgt)
    c=json.loads((tgt/'contacts.json').read_text())
    live=np.linalg.norm(y[-1,:,3:],axis=1)>.87
    rest=c['stats']['atRest']
    v=np.linalg.norm(np.diff(y[:,:,:3],axis=0),axis=2)*fps
    w=np.linalg.norm(np.diff(y[:,:,3:],axis=0),axis=2)*fps*2
    z=np.array([p['extent'] for p in cfg['spec']])*w
    mass=np.array([p['mass']for p in cfg['spec']])
    move=np.linalg.norm(y[-1,:,:3]-prev[-1,:,:3],axis=1)
    radial=np.linalg.norm(y[-1,:,[0,2]],axis=0)
    speed=np.hypot(v,z)[:,live]
    print(k,'live/rest',live.sum(),rest,'remain %d g'%(live*(radial<195)@mass),
          'final speeds last .33s',np.quantile(speed[-100:],[.5,.996,1]).round(3),
          'motion mm in .3',np.round(np.max(np.ptp(y[-90:,live,:3],axis=0)),4),
          'diff last',np.round(np.quantile(move[live],[.5,.92,1.]),2),flush=True)
if __name__=='__main__':
    trials=[None,(.898,184,13.,27.,.216),(.774,221,8.,14.,.356),(.844,143,16.,31.,.245),(.924,117,12.,16.,.309)]
    trials.extend([(.874,188,20.,39.,.414),(.929,243,29.,38.,.299),(.828,166,46.,63.,.316),(.897,162,61.,86.,.35),
                   (.763,143,58.,83.,.37),(.921,162,34.,59.,.448)])
    with ThreadPoolExecutor(5) as ex:
        list(ex.map(measure,[(s,i,a)for s in [52,61] for i,a in enumerate(trials) if i>=int(os.getenv('FIRST',0))]))
