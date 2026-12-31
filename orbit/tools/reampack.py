"""Warp the radius or transverse distance of each sheet to preserve
contour length, then sample both fields on a common material lattice."""
from napkins import *
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d
import ctypes as ct
def draw(s,poses):
    src=HERE/'draw.cpp';lib=BAKE/'bin/drape.dylib'
    if not lib.exists() or lib.stat().st_mtime<src.stat().st_mtime:
        subprocess.run(['clang++','-O3','-ffp-contract=fast','-mcpu=native','-std=c++20','-dynamiclib',str(src),'-o',str(lib)],check=True)
    call=ct.CDLL(str(lib)).project
    call.argtypes=[ct.c_void_p,ct.c_void_p,ct.c_int,ct.c_int,ct.c_int,ct.c_float,ct.c_float,ct.c_int];call.restype=None
    p=np.ascontiguousarray(poses,'<f')
    a=np.empty_like(p)
    call(p.ctypes.data,a.ctypes.data,len(p),s.meta['G'],s.meta['L']+1,s.meta['parameters'][0],s.meta['cx'],int(s.meta['bar']))
    return a

def pack(s,a,p):
    # Denser at the detachment from the ram. Nearest integer sample is
    # also retained at the beginning and end of each stroke.
    t=s.t[s.solveTime]
    k=env('SKIP',2)
    d=np.unique(np.r_[np.arange(0,len(t),k),len(t)-1,np.flatnonzero((t>s.release-.035)&(t<s.release+.415))])
    p=np.ascontiguousarray(p[d],'<f')
    shrink=draw(s,p)
    assert p.max()<146 and shrink.min()>=0 and shrink.max()<.85
    ht=np.rint(p*441.).astype('<u2')
    move=np.rint(shrink*64262.).astype('<u2')
    gap=np.min(np.diff(ht.astype('i4'),axis=3))/441.
    assert gap>.25
    s.push('contactTime',t[d].astype('<f'))
    s.push('heights',ht,True)
    s.push('drawIn',move,True)
    s.meta['levels']=s.meta['L']+1
    s.meta['loadGap']=float(s.gap.min())
    def curve(x):
        return np.r_[np.zeros(s.solveTime[0]),PchipInterpolator(t,x)(s.t[s.solveTime[0]:])]
    s.F=curve(a[:,0])
    s.F[:s.solveTime[0]+1]=0
    time=s.meta['parameters'][1]
    slip=np.diff(shrink,axis=0,prepend=shrink[:1])
    v=np.abs(slip).mean((1,2,3))*s.meta['width']*.41/np.diff(t[d],prepend=t[d][0]-time)
    rise=np.interp(s.t,t[d],v)
    s.extra(total=curve(a[:,1]),pressure=curve(a[:,2]),slip=curve(a[:,9]/time),
            air=curve(a[:,8]/time),bending=curve(a[:,7]/time),
            workRate=curve(a[:,10]/time)*1.e-6,crush=curve(a[:,6]/time),draw=rise)
    # Local seeds of the acoustic crackle. The motion and pressure fields
    # give the frame and position of each irreversible flattening event.
    dz=np.diff(p,axis=3)
    hist=np.minimum.accumulate(dz,axis=0)
    dd=np.maximum(0.,-np.diff(hist,axis=0))
    mat=s.meta
    n=mat['G'];dx=mat['parameters'][0]
    for j in range(len(dd)):
        w=dd[j]*np.power(np.maximum(.2,dz[0]/dz[j]),.62)
        acc=np.cumsum(w.ravel())
        if acc[-1]<=1.e-4:continue
        dt=t[d[j+1]]-t[d[j]]
        weight=min(1.52,acc[-1]*dx*dx/(dt*1142014.))
        count=s.rng.poisson((14+184*weight)*dt)
        for _ in range(count):
            z,x,l=np.unravel_index(np.searchsorted(acc,s.u(0.,acc[-1])),w.shape)
            s.event(t[d[j]]+s.u(0.,dt),'fold',(x-n*.5+s.u(0,1))*dx,(z-n*.5+s.u(0,1))*dx,
                weight**.52*s.u(.233,1.174),depth=l/mat['L'],strain=1.-float(dz[j,z,x,l]/dz[0,z,x,l]))
    # Each folded napkin has its own placement, edge opening and colour.
    count=mat['count'];rng=s.rng;u=s.u
    colors=(['394584','3258a9','1285bd','22a8b2','85b236','f0c718','ee8225','dd3c38','bc3267']
        if not mat['bar'] else ['1a456e','236194','a9c9d2','e7e1cd','3475aa','1b4776','b2cde2','f4ebcd'])
    label=[]
    for j in range(count):
        f=j/count
        b=j*len(colors)//count
        off_x=np.sin(j*.36)*.33+np.sin(j*.079)*.61+u(-.54,.54)
        off_z=np.sin(j*.61-2.171)*.633+np.sin(j*.23-1.79)*.48+u(-.37,.37)
        angle=np.sin(j*.188)*.012+np.cos(j*.394)*.006+u(-.0084,.0084)
        label.append([int(colors[b],16),float(off_x),float(off_z),float(angle),int(j%3==0),u(.894,1.091)])
    mat['sheets']=label
    s.cue(s.reached(.163),'纸层下陷')
    s.cue(s.t[np.argmax(gaussian_filter1d(rise,6.13)*(s.t<s.bottom))],'纸边内收')
    s.cue(s.reached(.927),'压实')
    s.cue(s.release+.237,'折痕回弹')
    s.finish(dict(simulation=s.folder.name,intervals=s.meta['L'],grid=n,storedSamples=len(p),solveSamples=len(t),
       forcePeakN=s.F.max(),pressureKPa=a[:,2].max(),workJ=np.cumsum(-np.diff(s.gap)*.0005*(s.F[1:]+s.F[:-1])).max(),residual=a[:,5].max(),
       punchOverlapMm=a[:,4].max(),minimumCaliperRatio=a[:,3].min(),packetMinMm=gap,mostDrawIn=float(shrink.max()),
       sheetCount=count,u16EnvelopeMm=1./882.,u16DrawInScale=1./64262.,releaseCenter=p[-1,n//2,n//2,-1]))
    dest=BAKE/'napkins'/str(s.seed)
    for key in ('track.json','validation.json'):(dest/key).write_bytes((s.folder/key).read_bytes())
if __name__=='__main__':
    for arg in sys.argv[1:]:pack(*load(BAKE/'napkins'/arg))
