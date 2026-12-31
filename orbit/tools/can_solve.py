"""Capture the actual implicit 355 mL shell at 120 Hz over the complete stroke.
We reuse the same load integrator, startup and pressure limits as the fixed camera take.
No writes to the reference job, including native libraries, poses and caches.
"""
import argparse,os,sys,subprocess
from pathlib import Path
import numpy as np
P=Path(__file__).resolve().parents[2]
os.chdir(P)
cli=argparse.ArgumentParser()
cli.add_argument('seed',type=int)
cli.add_argument('--sectors',type=int,default=96)
cli.add_argument('--rows',type=int,default=60)
cli.add_argument('--radius',type=float,default=35.1)
cli.add_argument('--offset',type=float,default=12.9)
cli.add_argument('--run',type=str,help='Isolated cache key for a different end stroke')
cli.add_argument('--end',type=float,default=22.8)
cli.add_argument('--load',type=float,default=3800.)
cli.add_argument('--press-subs',type=int,default=11)
cli.add_argument('--ramp',type=float,default=28.)
cli.add_argument('--pace',type=float,default=17.)
cli.add_argument('--barrier',type=float,default=0.)
cli.add_argument('--wall',type=float,default=.612)
cli.add_argument('--heel',type=float,default=0.)
cli.add_argument('--confined',type=float,default=0.)
params=cli.parse_args()
if params.run:assert params.run.isalnum()
assert 2.<params.end<32. and 3000.<params.load<200001.
base=P/'proof/orbit/can'/(params.run or str(params.seed))
os.environ['PYTHONDONTWRITEBYTECODE']='1'
if params.run:
    import json
    assert 19.<=params.radius<70.
    base.mkdir(parents=True,exist_ok=True)
    (base/'parameters.json').write_text(json.dumps(vars(params),indent=2))
def run(name,subs):
    path=P/'triptych'/'can'/name
    text=path.read_text()
    for keyword,r in subs:
        assert keyword in text,keyword
        text=text.replace(keyword,r)
    scope={'__file__':str(path),'__name__':'__main__'}
    exec(compile(text,str(path),'exec'),scope)
sys.argv=['solve.py','--sectors',str(params.sectors),'--rows',str(params.rows)]

run('solve.py',[("root/'proof/trio/can'","Path("+repr(str(base))+")"),
  ('4 if phase==2 or (phase==3 and gap<26) else 2', '12 if phase==2 or (phase==3 and gap<31) else 3' if params.seed==37 else '4 if phase==2 or (phase==3 and gap<26) else 2'),
  ("    (tmp/p.name).write_text(body)",f"""    if p.name=='can-law.h':
        from can_limit import compression
        body=compression(body,{params.barrier},{params.wall})
    if p.name in ('can.cpp','can-self.h'):
        from can_limit import foot
        body=foot(body,p.name,{params.heel})
    if p.name=='can-self.h':
        from can_limit import confined
        body=confined(body,{params.confined})
    (tmp/p.name).write_text(body)"""),
  ('*q[:73]', '*q[:78]' if params.heel else '*q[:73]'),
  ('lower=22.80',f'lower={params.end}'),
  ('    for sub in range(steps):',f"""    if gap<{params.ramp} and phase<4:
        steps=max(steps,{params.press_subs})
    for sub in range(steps):"""),
  ('aim=speed*(1-.46',f"""fraction=min(1.,max(0.,({params.ramp}-gap)/9.))
            limit=3800.+({params.load}-3800.)*fraction*fraction*(3.-2.*fraction)
            aim=(speed+({params.pace}-speed)*fraction)*(1-.46"""),
  ('dieR=35.1',f'dieR={params.radius}'),
  ('seed=52',f'seed={params.seed}'),('dieX=12.9',f'dieX={params.offset}'),
  ('if args.burst or tick%4==0:keep.append','keep.append'),('120 if args.burst else fps','120')])
if params.heel:
    physics=np.load(base/'physics.npy')
    # The volume of the collapsed portion of the dome is returned to
    # the chamber, whose acoustic source is the flow through the tab.
    physics[:,3+68]+=.5*np.pi*23.83**2*.001*physics[:,3+73]
    np.save(base/'physics.npy',physics)
run('track.py',[("Path(__file__).resolve().parents[2]/'proof/trio/can'","Path("+repr(str(base))+")"),
 ('fps=30','fps=120'),('12.9',str(params.offset))])
if params.seed==52 and not params.run and params.end==22.8 and params.load==3800:
    a=np.load(base/'poses.npy',mmap_mode='r')
    b=np.load('proof/trio/can/poses.npy')
    np.testing.assert_array_equal(a[::4],b)
    np.testing.assert_array_equal(a[:117],np.load('proof/trio/can/capture/poses.npy'))
    print('Confirmed exact 52 trajectory (including 120 Hz crease release).')
