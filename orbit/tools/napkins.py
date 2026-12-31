"""Compress a stack of folded paper serviettes with a radiused tool."""
from process import *
from scipy.ndimage import gaussian_filter
import os, subprocess, pickle

HERE=ROOT/'orbit/tools/ream'
exe=BAKE/'bin/ream'
def build():
    src=HERE/'press.cpp'
    if not exe.exists() or src.stat().st_mtime>exe.stat().st_mtime:
        subprocess.run(['clang++','-std=c++20','-mcpu=native','-O3','-ffp-contract=fast','-Wall',str(src),'-o',str(exe)],check=True)
def env(k,val):
    return type(val)(os.getenv(k,val))
def folder(k):
    return BAKE/'napkins'/os.getenv('TEST','pad'+str(k))
def die(s,x,z):
    d=s.meta
    r=d['die'];c=d['fillet'];u=x-d['cx']
    q=abs(u) if d['bar'] else np.sqrt(u*u+z*z)
    m=np.clip(q-r+c,0,c)
    return np.where(q<=r,c-np.sqrt(np.maximum(0,c*c-m*m)),1000.)
def job(seed):
    bar=seed!=52
    n=env('GRID',39)
    L=env('BLOCKS',18 if not bar else 16)
    assert n%2 and n>=19 and L>=5
    count=env('COUNT',90 if not bar else 80)
    width=env('WIDTH',124.)
    h=count*env('PITCH',1.249 if not bar else 1.271)
    f=env('FPS',120)
    s=Job('napkins',seed,h,approach=.531,clearance=27.,fps=f,down=env('DOWN',3.38 if not bar else 3.62),hold=.35,up=1.17,pause=.432)
    end=h*env('END',.184 if not bar else .177)
    # The pump slows under the high load of the compacted fibres.
    c=s.progress
    s.progress=.697*c+.303*np.sin(.5*pi*c)
    s.clamp_gap(end)
    step=env('STEP',3)
    iters=env('ITER',14)
    start=s.at(s.contact)
    profile=env('RAD',38.41 if not bar else 15.37)
    rounding=env('BEVEL',7.1 if not bar else 7.43)
    dx=env('OFFSET',-.14 if not bar else 4.79)
    s.meta.update(height=h,die=profile,fillet=rounding,cx=dx,bar=bar,width=width,count=count,G=n,L=L,start=start)
    # Compressible fibre stiffness, limiting volume, permanent set, membrane
    # tension, stretching and bending energies, viscosity and slow recovery.
    params=np.array([width/(n-1),step/s.fps,env('MOD',.325),env('CORE',.116),env('SET',.781),
        env('T',.73),env('K',4.375),env('B',.467),env('VISC',.00188),env('LAG',.00743),
        env('RELAX',.961),env('CREASE',.517),0.],'<d')
    s.meta.update(parameters=params.tolist())
    times=np.arange(start,s.n,step)
    if times[-1]<s.n-1:times=np.r_[times,s.n-1]
    s.solveTime=times
    y,x=np.meshgrid(*([np.linspace(-width*.5,width*.5,n)]*2),indexing='ij')
    q=die(s,x,y)
    rng=s.rng
    def texture(d,scale=.15):
        v=gaussian_filter(rng.standard_normal((n,n,L)),d)
        return 1.+np.clip(v/max(.0001,np.std(v)),-2.,2.)*scale
    material=np.ones((n,n,L,4))
    pitch=texture((3.2,3.2,.29),.063)*texture((1.14,1.14,.26),.013)
    # Folds are slightly puffier than cut ends. Remove mean planarity
    # error, but keep sub-mm fluctuations of the free top sheet.
    rims=np.maximum(abs(x),abs(y))
    local=(.68+.26*np.sin(x*.19+2.1)+.11*np.cos(y*.36-1.3))*smooth((rims-.393*width)/(.103*width))
    w=texture((2.8,2.8,5.),.157).mean(2)
    warp=.436*local+w*1.05-.23
    pitch*=((h+warp-np.max(warp))/np.sum(pitch,axis=2))[:,:,None]
    material[...,0]=pitch
    material[...,1]=texture((1.41,1.41,.336),.132)*texture((3.1,3.1,1.8),.174)
    material[...,2]=texture((3.8,1.73,.63),.37)
    material[...,3]=texture((3.2,3.2,.59),.058)
    f=folder(seed);f.mkdir(exist_ok=True,parents=True);s.folder=f
    with open(f/'config.bin','wb') as cfg:
        np.array([n,L,len(times),iters],'<i4').tofile(cfg)
        params.tofile(cfg)
        s.gap[times].astype('<d').tofile(cfg)
        q.astype('<d').tofile(cfg)
        material.astype('<d').tofile(cfg)
    (f/'specimen.pkl').write_bytes(pickle.dumps(s))
    print('job',seed,n,L,'packets',h,'mm',len(times),'samples',params)
    return f

def load(f):
    s=pickle.loads((f/'specimen.pkl').read_bytes())
    n=s.meta['G'];layers=s.meta['L']
    records=np.memmap(f/'positions.bin',mode='r',dtype=np.dtype([('test','<f8',(12,)),('pose','<f4',(n,n,layers+1))]))
    assert len(records)==len(s.solveTime)
    return s,records['test'],records['pose']
def audit(f):
    s,a,y=load(f);n=s.meta['G']
    k=n//2
    b=np.argmax(a[:,0])
    print(f.name,'kN peak %.4f'%(.001*a[b,0]),'time',s.t[s.solveTime[b]],'adjacent min',np.min(np.diff(y,axis=-1)),'residual max',a[:,4:6].max(0))
    for t in [s.contact+.9,s.contact+2.61,s.bottom,s.release+.099,s.release+.34,s.home]:
        j=np.argmin(abs(s.t[s.solveTime]-t))
        v=y[j,k,:,-1].astype(float)
        print('%.2f'%(s.t[s.solveTime[j]]),round(a[j,0],1),'N',' '.join('%d'%round(t) for t in v[::max(1,n//16)]),'max slope %.2f'%(max(abs(np.diff(v)))/s.meta['parameters'][0]))
    return s
if __name__=='__main__':
    build()
    for seed in sys.argv[1:]:
        f=job(int(seed))
        subprocess.run([str(exe)],cwd=f,check=True)
        audit(f)
