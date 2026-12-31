"""Branch loads and elastic off-ram motion at intermediate reversals."""
from archive import *
from unpack import unpack
import subprocess,os
ROOTDIR=ROOT/'orbit/tools/recovery'
HOLD=bool(os.environ.get('HOLD_STILL'))
DIR=BAKE/('dwell' if HOLD else 'unloading')
JOBS={'napkins-52':('petal',13),'napkins-67':('cloth',13)}
def compile(suffix):
    exe=BAKE/'bin'/(('dwell-' if HOLD else 'recovery-')+suffix)
    args=['clang++','-std=c++20','-mcpu=native','-O3','-ffp-contract=fast',str(ROOTDIR/(suffix+'.cpp')),'-o',str(exe)]
    exe.parent.mkdir(parents=True,exist_ok=True)
    subprocess.run(args,check=True)
def setup(key):
    source,count=JOBS[key];id,seed=key.split('-')
    src=BAKE/id/source;folder=DIR/key;folder.mkdir(exist_ok=True,parents=True)
    meta,data=unpack(key)
    gap=data['clock'][:,1].astype(float)
    n0=meta['start'];nb=gap.argmin()
    # Concentrate samples near fibre densification.
    step=1-(1-np.linspace(0,1,count+1))**1.39
    grid=gap[n0:nb+1]
    timing=np.array([abs(grid-(grid[0]+s*(grid[-1]-grid[0]))).argmin()for s in step])
    timing=np.unique(np.rint(timing).astype(int))
    d=dict(key=key,wet=False,hz=120,samples=timing.tolist(),start=n0,top=meta['height'],stroke=[float(gap[n0+i]) for i in timing])
    (folder/'plan.json').write_text(json.dumps(d))
    p=BAKE/'bin'/(('dwell-' if HOLD else 'recovery-')+'dry')
    file=src/'config.bin'
    print(d,flush=True)
    subprocess.run([str(p),str(file),*map(str,timing)],cwd=folder,check=True)
if __name__=='__main__':
    for k in sys.argv[1:]:
        if k=='compile':compile('dry')
        else:setup(k)
