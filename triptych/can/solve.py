"""Offline, higher resolution version of our thin-shell solver, for one empty 355 mL can."""
from pathlib import Path
import ctypes as c, subprocess as sp, numpy as np, argparse, math, time, os
root=Path(__file__).resolve().parents[2]
base=root/'proof/trio/can'
cli=argparse.ArgumentParser()
mode=cli.add_mutually_exclusive_group()
mode.add_argument('--matched',action='store_true',help='Half-step sensitivity with matched per-time velocity damping')
mode.add_argument('--burst',action='store_true',help='Capture the early buckle window at 120 Hz')
mode.add_argument('--refine',action='store_true',help='Half-step temporal sensitivity run, kept separate from master track')
cli.add_argument('--sectors',type=int,default=96)
cli.add_argument('--rows',type=int,default=60)
args=cli.parse_args()
if args.matched:base=base/'matched'
if args.refine:base=base/'refine'
if args.burst:base=base/'capture'
tmp=base/'cache'
for p in [tmp,base/'frames',base/'tests']:p.mkdir(parents=True,exist_ok=True)
src=root/'solver'
sectors=args.sectors
rows=args.rows
assert sectors%12==0 and rows%2==0
seed=52
dieX=12.9
dieR=35.1
fps=30
for p in src.glob('can*'):
    if p.suffix not in ['.cpp','.h']:continue
    body=p.read_text().replace('sectors=72,rows=46',f'sectors={sectors},rows={rows}')
    if args.matched and p.name=='can.cpp':body+='\nAPI void setDecay(double d){soda::drag=d;}\n'
    (tmp/p.name).write_text(body)
body=(root/'src/physics/can-blank.js').read_text().replace('sectors=72,rows=46',f'sectors={sectors},rows={rows}').replace('../core.js',os.path.relpath(root/'src/core.js',tmp))
(tmp/'blank.mjs').write_text(body+'\nprocess.stdout.write(Buffer.from(blank('+str(seed)+').coordinates.buffer));')
sp.run(['clang++','-std=c++17','-O3','-march=native','-fvisibility=hidden','-dynamiclib','-I',str(src),str(tmp/'can.cpp'),'-o',str(tmp/'shell.dylib')],check=True)
lib=c.CDLL(str(tmp/'shell.dylib'))
D=c.c_double;I=c.c_int
lib.data.restype=c.POINTER(c.c_float);lib.data.argtypes=[I]
lib.start.argtypes=[D,D,D,D,D,I,D];lib.start.restype=None
lib.advance.argtypes=[D,D];lib.advance.restype=D
lib.pump.argtypes=[D]*5;lib.pump.restype=D
if args.matched:
    lib.setDecay.argtypes=[D];lib.setDecay.restype=None
assert lib.size(0)==sectors*(rows+1)
x=np.ctypeslib.as_array(lib.data(0),shape=(rows+1,sectors,4))
q=np.ctypeslib.as_array(lib.data(1),shape=(128,))
x[:]=np.frombuffer(sp.check_output(['node',str(tmp/'blank.mjs')]),dtype='f').reshape(x.shape)
np.save(base/'ref.npy',x)
lib.start(dieX,dieR,.24,1,.006,36,.0035)
print('shell',sectors,rows,'weight',q[14],flush=True)
start=time.time()
H=122.5
gap=H+25
# dt resolves ram/shell coupling and is stepped up near shoulder collapse.
stiff=1/(460/(1380*math.pi*2500)+1/90000)
speed=37
rate=0
pump=0
limit=3800
lower=22.80
phase=0;tic=0
keep=[]
record=[]
phases=['down','load','dwell','up','settle']
for tick in range(900):
    if args.burst or tick%4==0:keep.append(x.copy())
    if args.burst and tick==116:break
    if tick%60==0:print(tick,phases[phase],gap,round(float(q[0])),round(time.time()-start,1),flush=True)
    if phase==4 and tick-tic>30 and tick%4==0:break
    steps=18 if phase==1 and gap>118 else 6 if phase==1 else 4 if phase==2 or (phase==3 and gap<26) else 2
    if args.matched:lib.setDecay(1-math.sqrt(1-.006) if phase==1 else .006)
    if (args.refine or args.matched) and phase==1:steps*=2
    for sub in range(steps):
        t=(tick+(sub+1)/steps)/120
        dt=1/120/steps
        if phase==0:
            aim=speed+32*min(1.,(gap-H)/14.)
            rate+=(aim-rate)*(1-math.exp(-27*dt))
            gap=max(H,gap-rate*dt)
            if gap<=H:phase=1
        elif phase==1:
            aim=speed*(1-.46*(max(0.,float(q[45]))/limit)**.82)
            rate+=(aim-rate)*(1-math.exp(-42*dt))
            pump=min(H-lower+limit/stiff,pump+rate*dt)
            gap=lib.pump(dt,H-pump,stiff,limit,lower)
            if gap<=lower+1e-6 or q[47]:
                phase=2;tic=tick;rate=0.
        else:
            if phase==2 and tick-tic>=25:phase=3
            old=gap
            if phase==3:
                rate+=(137-rate)*(1-math.exp(-22*dt))
                gap=min(H+25,gap+rate*dt)
                if gap>=H+25:phase=4;tic=tick
            if phase!=4:lib.advance(dt,gap-old)
        if q[18] or (q[25] and q[12]<.38) or not math.isfinite(gap+q[0]+q[8]):
            raise Exception((tick,gap,q))
        record.append([t,gap,phase,*q[:73]])
if phase!=4 and not args.burst:raise RuntimeError("Ram did not return home")
poses=np.array(keep)
np.save(base/'poses.npy',poses)
np.save(base/'physics.npy',np.array(record,dtype='d'))
print('samples',len(poses),'fps',120 if args.burst else fps,'solve time',time.time()-start,flush=True)
