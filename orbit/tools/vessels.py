"""Two additional meridional thin shells cut from spun steel sheet.
Build native jobs in their own output dirs without changing the older projects.
"""
from archive import *
from scipy.interpolate import CubicSpline
import os,subprocess,ctypes as c, math,time, argparse
from scipy.signal import find_peaks
from scipy.ndimage import gaussian_filter1d
def shape(id,seed,S,R):
    rng=np.random.default_rng(seed+217389)
    if id=='flask':
        # Radii, heights and local gauge. Spun heel, two beaded grip marks,
        # a shallow flare and a narrow, open screw finish with a rolled lip.
        H,base,lip=169.8,1.12,.96
        a=np.array([[31.8,base,.438],[34.2,1.61,.395],[35.68,3.3,.364],[35.91,5.74,.327],
                    [35.91,10.,.286],[35.41,12.18,.27],[35.93,14.24,.259],[35.94,17,.252],
                    [35.55,19.11,.252],[35.94,21.31,.245],[35.95,24.47,.246],
                    [35.95,50.1,.242],[35.95,82.8,.243],[35.93,107,.244],
                    [35.92,114,.251],[35.52,116.45,.252],[35.90,119,.268],[35.9,124,.281],
                    [35.42,129.43,.282],[33.78,133.66,.284],[30.52,137.75,.299],
                    [24.15,143.05,.309],[21.43,146.82,.322],[20.98,151.26,.374],
                    [20.98,154.1,.382],[20.82,157.4,.378],[20.92,161.8,.409],
                    [20.91,165.22,.409],[21.12,H-lip,.51]])
        opt=dict(young=196000,density=.00793,nu=.28,yieldMpa=261.,hardening=209.,baseMass=13.64,
                 lipMass=2.38,r=35.95,offset=0. if seed==52 else -9.5,die=58. if seed==52 else 31.4,
                 lower=37.,ceiling=31000,speed=48.,drag=.0108,friction=.263)
    elif id=='helmet':
        # Flanged crown. The lower boundary is a rolled hoop, not a disk.
        H,base,lip=81.4,1.64,.48
        a=np.array([[88.7,base,.429],[87.6,2.33,.386],[81.,4.12,.335],[75.6,5.25,.323],
                    [71.9,7.55,.319],[70.6,10.15,.306],[70.05,15.19,.298],[69.1,17.5,.295],
                    [69.08,19.5,.291],[68.45,22.43,.284],[66.33,34,.279],[62.46,44.82,.271],
                    [57.33,54.2,.264],[50.28,62.77,.257],[41.04,70.14,.256],[29.7,76.21,.26],
                    [21.22,79.17,.267],[14.17,H-lip,.303]])
        opt=dict(young=201000,density=.00785,nu=.298,yieldMpa=210.,hardening=121.,baseMass=12.61,
                 lipMass=1.72,r=67.,offset=6.0 if seed==52 else -16.,die=41. if seed==52 else 34.6,
                 lower=14.,ceiling=32800,speed=31.,drag=.015,friction=.274)
    else:raise ValueError(id)
    length=np.r_[0,np.cumsum(np.linalg.norm(np.diff(a[:,:2],axis=0),axis=1))]
    profile=CubicSpline(length,a,bc_type='natural')(np.linspace(0,length[-1],R+1))
    # Avoid ringing when a short roll transitions into a long cylindrical section.
    from scipy.interpolate import PchipInterpolator
    if id=='flask':
        monotone=PchipInterpolator(length,a)(np.linspace(0,length[-1],R+1))
        profile[7:-13]=monotone[7:-13]
    opt.update(H=H,foot=base,lip=lip,baseRadius=a[0,0],lipRadius=a[-1,0])
    u=np.arange(R+1)[:,None]
    phi=2*np.pi*(np.arange(S)+.5*(u%2))/S
    fade=np.sin(np.minimum(1,np.minimum(u,R-u)/4)*np.pi/2)**2
    r,h,t=profile.T[:,:,None]
    a,b,c=rng.uniform(0,6.28,3)
    d=.087*np.cos(2*phi+a)+.068*np.sin(3*phi+b+.028*h)+.029*np.cos(7*phi+c)
    if id=='helmet':
        # Two raised swages across the crown and a pressed crease on both sides.
        # Fade at the hoop and the small, flat crown button.
        z=r*np.cos(phi)
        d+=1.21*np.exp(-((z-15)/5.8)**2)*(h/H)**1.3+1.21*np.exp(-((z+15)/5.8)**2)*(h/H)**1.3
        d+=.39*np.cos(phi*10)*np.exp(-((h-29.)/16.)**2)
        h=h+fade*d*(h/H)**.68
    for k in range(8):
        u,v,w,power,sx=rng.uniform([0,.15*H,4,.042,6],[2*np.pi,.86*H,11,.37,13])
        d-=power*np.exp(-.5*((h-v)**2/w**2+2*r*r*(1.-np.cos(phi-u))/sx**2))
    radius=r+fade*(d+rng.uniform(-.012,.012,d.shape))
    gauge=t*(1.+fade*(.02*np.cos(3*phi+c)+.013*np.cos(7*phi+b+.061*h)+rng.uniform(-.009,.009,d.shape)))
    xyz=np.stack(np.broadcast_arrays(radius*np.sin(phi),h,radius*np.cos(phi),gauge),axis=-1)
    return xyz.astype('f'),opt

def compile_native(tmp,id,S,R,d):
    src=ROOT/'solver'
    for p in src.glob('can*'):
        if p.suffix not in ('.cpp','.h'):continue
        body=p.read_text().replace('sectors=72,rows=46',f'sectors={S},rows={R}')
        if p.name=='can.h':
            for key,value in [('E=69000.','young'),('nu=.33','nu'),('Y=293.','yieldMpa'),('rho=.00271','density'),
                              ('H=122.5','H'),('R=33.05','r'),('baseRadius=25.28','baseRadius'),
                              ('lipRadius=26.32','lipRadius'),('foot=.62','foot'),('lip=.83','lip')]:
                assert key in body
                body=body.replace(key,key.split('=')[0]+'='+str(d[value]))
        if p.name=='can-mesh.h':
            body=body.replace('3.054:1.763',f"{d['lipMass']}:{d['baseMass']}")
        if p.name=='can-law.h':
            body=body.replace('44.*',str(d['hardening'])+'*').replace('.013+p','.085+p').replace('*.013/sq(.085+p)','*.085/sq(.085+p)')
        if p.name=='can-self.h':
            # Neither open end of the bottle nor the helmet hoop is a solid disk.
            body=body.replace('if(h>(s?2.8:10.))return;',('if(s||h>6.)return;' if id=='flask' else 'if(!s||h>2.)return;'))
            body=body.replace('(s?1.72:1.03)','(s?.05:.42)').replace('23.83','30.4').replace('6.36*','2.23*').replace('-12.72*','-4.46*')
            body=body.replace('317.);','1270.);').replace('thickness,128.','thickness,449.').replace('thickness,113.','thickness,395.').replace('thickness,173.','thickness,606.').replace('gap,s,376.','gap,s,1316.')
        if p.name=='can-tools.h':
            body=body.replace('5550.:2680.','20040.:12250.').replace('1.48&&x.y<gap-1.7','2.36&&x.y<gap-2.36').replace('min(290.','min(1150.')
        if p.name=='can.cpp':
            body=body.replace('23.83*23.83*3.18','30.40*30.40*1.115').replace('baseRadius*baseRadius*1.03','baseRadius*baseRadius*.42').replace('lipRadius*lipRadius*1.72','lipRadius*lipRadius*.0')
        if p.name=='can-law.h' and d.get('barrier'):
            from can_limit import compression
            body=compression(body,d['barrier'],.652)
        if p.name=='can-self.h' and d.get('confined'):
            from can_limit import confined
            body=confined(body,d['confined']).replace('if(gap>23.)','if(gap>38.)')
        (tmp/p.name).write_text(body)
    subprocess.run(['clang++','-std=c++17','-O3','-march=native','-fvisibility=hidden','-dynamiclib','-I',str(src),str(tmp/'can.cpp'),'-o',str(tmp/'vessel.dylib')],check=True)
    lib=c.CDLL(str(tmp/'vessel.dylib'))
    D=c.c_double;I=c.c_int
    lib.data.restype=c.POINTER(c.c_float);lib.data.argtypes=[I]
    lib.start.argtypes=[D,D,D,D,D,I,D];lib.start.restype=None
    lib.advance.argtypes=[D,D];lib.advance.restype=D
    lib.pump.argtypes=[D]*5;lib.pump.restype=D
    assert lib.size(0)==S*(R+1)
    return lib

def solve(id,seed,S,R,subs=10,measure=False,options=None):
    job=os.getenv("VJOB",str(seed))
    assert job.isalnum()
    base=BAKE/id/job
    if measure:base=base/('sensitivity' if subs==20 else 'sensitivity-'+str(subs))
    tmp=base/'cache';tmp.mkdir(parents=True,exist_ok=True)
    ref,d=shape(id,seed,S,R)
    if options:
        assert job!=str(seed)
        d.update(options)
    np.save(base/'ref.npy',ref)
    (base/'parameters.json').write_text(json.dumps(d,indent=2))
    lib=compile_native(tmp,id,S,R,d)
    x=np.ctypeslib.as_array(lib.data(0),shape=ref.shape)
    q=np.ctypeslib.as_array(lib.data(1),shape=(128,))
    x[:]=ref
    if measure:d['drag']=1.-(1.-d['drag'])**(10/subs)
    lib.start(d['offset'],d['die'],d['friction'],1,d['drag'],64,.0025)
    print('start',id,S,R,'g',q[14],flush=True)
    start=time.time()
    H=d['H'];gap=H+25
    stiff=1/(416/(1410*math.pi*3600)+1/250000)
    speed=d['speed'];limit=d['ceiling'];lower=d['lower']
    phase=tic=0;rate=pump=0.
    keep=[];record=[]
    for tick in range(1100):
        keep.append(x.copy())
        if tick%24==0:print(tick,phase,round(gap,4),int(q[0]),round(q[12],3),round(q[39],3),round(time.time()-start,1),flush=True)
        if phase==4 and tick-tic>32:break
        steps=2 if phase==0 else subs*2 if phase==1 and gap>H-7 else subs if phase==1 or phase==2 or gap<lower+18 else 4
        if phase<4 and gap<d.get('ramp',0):
            steps=max(steps,d['press'])
        for sub in range(steps):
            t=(tick+(sub+1)/steps)/120
            dt=1/120/steps
            if phase==0:
                aim=speed+39*min(1.,(gap-H)/14.)
                rate+=(aim-rate)*(1-math.exp(-27*dt))
                gap=max(H,gap-rate*dt)
                if gap<=H:phase=1
            elif phase==1:
                k=min(1.,max(0.,(d.get('ramp',0)-gap)/12.))
                f=k*k*(3.-2.*k)
                limit=d['ceiling']+f*(d.get('load',d['ceiling'])-d['ceiling'])
                aim=(speed+f*(d.get('pace',speed)-speed))*(1-.45*(max(0.,float(q[45]))/limit)**.82)
                rate+=(aim-rate)*(1-math.exp(-42*dt))
                pump=min(H-lower+limit/stiff,pump+rate*dt)
                gap=lib.pump(dt,H-pump,stiff,limit,lower)
                if gap<=lower+1e-6 or q[47]:
                    phase=2;tic=tick;rate=0.
            else:
                if phase==2 and tick-tic>=30:phase=3
                old=gap
                if phase==3:
                    rate+=(146-rate)*(1-math.exp(-22*dt))
                    gap=min(H+25,gap+rate*dt)
                    if gap>=H+25:phase=4;tic=tick
                if phase!=4:lib.advance(dt,gap-old)
            if q[18] or (q[25] and q[12]<.29) or not math.isfinite(gap+q[0]+q[8]):
                raise Exception((tick,gap,q[:55]))
            record.append([t,gap,phase,*q[:73]])
    if phase!=4:raise RuntimeError('did not return home')
    np.save(base/'poses.npy',np.array(keep))
    np.save(base/'physics.npy',np.array(record,dtype='d'))
    track_vessel(id,seed,d,base)

def track_vessel(id,seed,d,base=None):
    if base is None:base=BAKE/id/str(seed)
    f=ROOT/'triptych/can/track.py'
    label=('瓶口接触','瓶底屈曲','瓶肩屈曲','瓶身折叠') if id=='flask' else ('帽顶接触','帽沿弯折','顶壳失稳','穹顶内翻')
    script=f.read_text().replace("Path(__file__).resolve().parents[2]/'proof/trio/can'",'Path('+repr(str(base))+')').replace('fps=30','fps=120').replace('147.5',str(d['H']+25)).replace('12.9',str(d['offset']))
    for orig,b in zip(('接触卷边','底圈屈曲','罐肩屈曲','侧壁塌陷'),label):script=script.replace(orig,b)
    ratio=4.4 if id=='flask' else 2.81
    script=script.replace('prominence=47','prominence='+str(47*ratio)).replace('drop<42','drop<'+str(42*ratio)).replace('drop>140','drop>'+str(140*ratio)).replace('drop/425','drop/'+str(425*ratio))
    exec(compile(script,str(f),'exec'),{'__file__':str(f),'__name__':'__main__'})

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('id',choices=['flask','helmet']);ap.add_argument('seed',type=int)
    ap.add_argument('--sectors',type=int);ap.add_argument('--rows',type=int);ap.add_argument('--steps',type=int,default=10)
    ap.add_argument('--sensitivity',action='store_true')
    for p in ['die','offset','lower','ramp','pace','load','barrier','confined','speed','drag','friction']:
        ap.add_argument('--'+p,type=float)
    ap.add_argument('--press',type=int)
    a=ap.parse_args();assert (a.sectors or 120)%12==0 and (a.rows or 60)%2==0
    solve(a.id,a.seed,a.sectors or (108 if a.id=='flask' else 156),a.rows or (82 if a.id=='flask' else 48),a.steps,a.sensitivity,{k:v for k,v in vars(a).items() if v is not None and k not in ("steps","id","seed","rows","sectors","sensitivity")})
