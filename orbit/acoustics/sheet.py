"""Extract a collection of local thin plate responses from a forming shell.

The production mesh gives positions, local thickness, and accumulated plastic
hinge rotations. Use the measured changes of hinge rotation to choose radiating
panels. Solve an approximate nonuniform Kirchhoff plate around each one. This
is a sound model, not a second solve of the shell's motion.
"""
from field import *
from scipy.linalg import eigh
from scipy.spatial import cKDTree
from functools import lru_cache
from scipy.ndimage import gaussian_filter
import time

@lru_cache(None)
def operators(n,m):
    a=np.eye(n*m)
    return np.diff(np.pad(a.reshape(n,m,-1),((1,1),(0,0),(0,0))),n=2,axis=0).reshape(n*m,-1),np.diff(np.pad(a.reshape(n,m,-1),((0,0),(1,1),(0,0))),n=2,axis=1).reshape(n*m,-1)

def stiffness(y,x,spacing,t,contact,turn,mass_density,young,poisson):
    # Signed second derivatives in the unrolled sheet. Clamp near an actual
    # contact, stiffen the local ridges and let a plastic fold absorb energy.
    dx,dy=spacing
    thickness=t.reshape(-1)*.001
    bending=young*thickness**3/(12*(1-poisson**2))
    mass=thickness*mass_density
    h,w=t.shape
    ay,ax=operators(h,w)
    ky=ay/(dy*dy);kx=ax/(dx*dx)
    normal=ky+kx
    crease=sat(turn.ravel()/.74)
    # Penalize bending across sharp folds more than along an established hinge.
    d=bending*(1+.92*crease)
    k=normal.T@(normal*d[:,None])
    k+=((ky.T@(ky*crease[:,None]))*.15+(kx.T@(kx*crease[:,None]))*.22)*np.mean(d)
    k.flat[::len(k)+1]+=mass*((2*pi*146)**2+contact.ravel()*(2*pi*6100)**2)
    scale=1/np.sqrt(mass)
    matrix=k*scale[:,None]*scale
    lam,vec=eigh(matrix,subset_by_index=(0,52),check_finite=False,overwrite_a=True)
    freq=np.sqrt(lam.clip(1))/(2*pi)
    excite=np.exp(-.87*((x-w//2)**2+(y-h//2)**2))
    excite-=.5*np.roll(excite,1,axis=0)
    amp=vec.T@excite.ravel()
    # Pressure at a small microphone away from the struck spot. Include some
    # phase cancellation between nodes moving in opposite directions.
    p=np.exp(-((x-w*.44)**2+(y-h*.61)**2)/17.3)
    pickup=.56*np.abs(vec.T@p.ravel())+.58*np.sqrt((vec*vec).T@p.ravel())
    amp=np.sign(amp)*np.abs(amp*pickup)**.54
    amp*=sat(freq/829)**.52/(1+(freq/7280)**2)
    loss=((vec*vec).T@(crease*.32+contact.ravel()*.71))**.64
    return freq,norm(amp),loss

class Panels:
    def __init__(self,s,folder,metal='al'):
        self.s=s
        self.ref=np.load(folder/'ref.npy')
        self.a=np.load(folder/'poses.npy',mmap_mode='r')
        self.n,self.h,self.w=self.a.shape[:3]
        self.keys={}
        self.used=[]
        self.metal=metal
        self.mass,self.young,self.nu={'al':(2710,69.e9,.33),'steel':(7820,202e9,.29),'ss':(7970,196e9,.284)}[metal]
    def point(self,ts):
        k=int(np.clip(round(ts*self.s.fps),1,self.n-1))
        if k not in self.keys:
            a=self.a[k];b=self.a[k-1]
            gain=(a[...,3]-b[...,3]).clip(0)
            motion=(a[...,:3]-b[...,:3])
            rad=a[...,[0,2]];rad/=np.maximum(.01,np.linalg.norm(rad,axis=-1))[...,None]
            velocity=np.abs(np.sum(rad*motion[...,[0,2]],axis=-1))
            field=gaussian_filter(gain**1.46+velocity**1.52*.0081,(1.1,1.1),mode=('nearest','wrap'))
            field[[0,-1]]=0
            if field.max()<1.e-9:field[-2,:]=1.
            self.keys[k]=field.cumsum()
        cdf=self.keys[k]
        i,j=divmod(int(cdf.searchsorted(self.s.u(0,cdf[-1]))),self.w)
        return k,i,j,self.a[k,i,j,:3]
    def modes(self,hit):
        # In material coordinates around a plastic hinge; seams are periodic.
        k,i,j,p=hit
        h,w=15,17
        offset=np.arange(-(h//2),h//2+1)
        rows=(np.clip(i,h//2,self.h-h//2-1)+offset)[:,None]
        cols=(j+np.arange(-(w//2),w//2+1))%self.w
        tile=self.a[k,rows,cols];ref=self.ref[rows,cols]
        dx,dy=[np.median(np.linalg.norm(np.diff(ref[...,:3],axis=d),axis=-1))*.001 for d in (1,0)]
        # Curvature from local edge angle changes, including the circumferential
        # curvature of the original vessel. Contact against tool or base.
        def turns(d):
            line=np.diff(tile[...,:3],axis=d)
            line/=np.maximum(1.e-7,np.linalg.norm(line,axis=-1))[...,None]
            edge=np.linalg.norm(np.diff(line,axis=d),axis=-1)
            return np.pad(edge,((1-d,1-d),(d,d)),mode='edge')
        curve=np.maximum(turns(0),turns(1))
        height=tile[...,1]
        gap=self.s.gap[k]
        support=sat(1.-np.minimum(abs(height),abs(height-gap))/1.3)
        # Non-neighbouring patches trapped within a fold share velocity.
        xyz=self.a[k,...,:3].reshape(-1,3)
        l=cKDTree(xyz).query_ball_point(tile[...,:3],r=min(1.65,dx*770,dy*770),return_length=True)
        support=np.maximum(support,.74*sat(l-1.))
        y,x=np.mgrid[:h,:w]
        freq,amp,loss=stiffness(y,x,(dx,dy),ref[...,3],support,curve,self.mass,self.young,self.nu)
        valid=(freq>125)&(freq<15750)
        self.used.append([int(k),int(i),int(j),round(float(freq[0]),1),int(valid.sum())])
        return freq[valid],amp[valid],loss[valid]

def panel_wave(s,modes,compression,decay=1.,strike=1.):
    f,a,d=modes
    if len(f)==0:return np.zeros(144)
    loss=(.0028+.020/(1+(f/2339)**1.11))*(.84-.35*compression)*decay
    life=loss*np.exp(-1.11*d)*s.u(.72,1.31,len(f))
    weight=a*s.u(.57,1.32,len(f))
    # Short loss of stiffness while the inversion front moves away.
    shift=s.u(-.063,.045)*strike
    r=times(min(.167,max(life)*5.42))
    w=np.zeros_like(r)
    tr=r+shift*.0049*(1-np.exp(-r/.0049))
    for freq,g,tau in zip(f,weight,life):
        w+=g*np.sin(2*pi*freq*tr)*np.exp(-r/tau)
    return smooth(r/.000087)*w

def synthesize(folder,key,metal='al'):
    data=json.loads((folder/'track.json').read_text())
    s=Field(key,data);p=Panels(s,folder,metal)
    a=np.load(folder/'physics.npy');t,gap,state=a[:,:3].T
    q=a[:,3:];dt=np.diff(t,prepend=0).clip(.000001)
    per=1./(720*dt)
    load=q[:,0].clip(0)
    plastic=delta(q[:,4]+q[:,5]).clip(0)*per
    slip=delta(q[:,7]+q[:,42]).clip(0)*per
    stiffness=q[:,2]+q[:,3]+q[:,41]+q[:,67]
    recovered=delta(-stiffness).clip(0)*per
    drop=delta(-load).clip(0)*per
    energy=(recovered+.068*drop)*(.22+.78*sat(plastic/2.8))
    # Calibrate work densities to a comparable acoustic range for different
    # sheet thicknesses. Thicker stock carries much more energy in the press.
    steel=metal!='al'
    crown=metal=='steel'
    if steel:
        plastic/=max(.6,np.quantile(plastic,.9)/22)
        slip/=max(.7,np.quantile(slip,.89)/.88)
        energy/=max(1,np.quantile(energy,.93)/2.4)
    density=sat((q[:,56]-18)/95)
    area=184 if metal=='al' else 862
    closure=sat(q[:,69]);volume=q[:,68].clip(18)
    neck=.39+(1.81+.81*(1-closure))*np.sqrt(area/pi)
    air=343000/(2*pi)*np.sqrt(area/(volume*1000*neck))
    u=s.u
    onset=s.contact
    press=s.gap[0]
    def amt(time):
        return sat((s.gap.max()-np.interp(time,t,gap)-19)/(s.gap.max()-s.gap.min()-19))
    def patch(ts,g,principal=0,source=None):
        k=min(len(t)-1,t.searchsorted(ts));compress=amt(ts)
        hit=source or p.point(ts)
        x,y,z=hit[-1]
        modes=p.modes(hit)
        span=1.48 if crown else 1.28 if steel else 1.
        w=panel_wave(s,modes,compress,span*(u(.64,1.07) if principal else u(.36,.65)))
        if steel:
            # The flanged rim and neck ring are slower to decay than a can.
            r=times(.217);edge=np.zeros_like(r)
            anchors=(297,472,906,1611,2312,3548) if crown else (417,894,1561,2771,4193)
            for n,freq in enumerate(anchors):
                freq*=1.+(.251 if crown else .096)*compress+.004*np.cos(3*n+ts)
                edge+=(1/(1+n*.37))*np.sin(2*pi*freq*r)*np.exp(-r/(.033/(1+.58*n)*(1-.63*compress)))
            s.emit(ts,edge*g*(.23 if principal else .079),x,z)
        if principal:
            s.rumble(ts,g*(.52 if principal==2 else .35),x,z,.89)
            s.rasp(ts,g*.164,x,z,166,972,.0043,.00028)
            # An open vessel emits a short cavity puff when the skin snaps.
            r=times(.057)
            puff=np.sin(2*pi*air[k]*r)*np.exp(-r/.0051)
            s.emit(ts,g*puff*(.0 if crown else .197),x,z)
        s.emit(ts,g*w,x,z)
        # High frequency radiation from the moving line of contact.
        s.rasp(ts,g*u(.128,.307),x,z,1792,14861,u(.00091,.0022),.000086)
        s.rasp(ts,g*.215,x,z,531,5771,u(.00187,.00317),.00013)
        # Small coherent ripples moving out over the same panel.
        for _ in range(s.rng.integers(3,8)):
            t0=ts+s.rng.exponential(.00295)
            x1=x+u(-6,6);z1=z+u(-4,4)
            s.rasp(t0,g*u(.052,.157),x1,z1,772,10336,u(.001,.0027),.000094)
        return modes
    for e in s.events:
        kind=e['kind'];ts=e['t']
        if kind not in ('contact','buckle','fold','collapse','pleat','springback'):continue
        main=kind in ('buckle','collapse','fold')
        g=e['gain']*(1 if main else .73)
        if kind=='contact':g*=.69
        modes=patch(ts,g,2 if main else 1)
        if kind=='contact':
            for k in range(3):
                s.rasp(ts+.00138*(k+1),.042/(k+1),e['x'],2.,1404,8846,.0057)
            continue
        if main:
            patch(ts+u(.0008,.0034),g*.63)
            patch(ts+u(.0021,.0063),g*.41)
        count=19 if main else 7
        for i in range(count):
            d=s.rng.exponential(.0145 if main else .0083);amp=u(.075,.337)*g*np.exp(-d/.035)
            if i<4 or not len(modes[0]):
                patch(ts+d,amp)
                continue
            hit=p.point(ts+d)
            x,_,z=hit[-1]
            wave=panel_wave(s,modes,amt(ts+d),.29)
            s.emit(ts+d,wave*amp,x,z)
            s.rasp(ts+d,.31*amp,x,z,1193,11021,.00198,.0001)
    peaks=signal.find_peaks(energy,prominence=2.88,distance=4)[0]
    for k in peaks:
        if state[k] not in (1,2,3) or t[k]>s.release+.13:continue
        gain=min(.342,.123*(energy[k]/3.9)**.61)*(.43+.57*density[k])
        if state[k]>1:gain*=.41
        if gain>.024:patch(t[k]+u(-.4,.4)*dt[k],gain)
    # The arrest of a moving crease front radiates a cluster even when two
    # different parts let go simultaneously and the net press force is steady.
    # Track spikes in normal acceleration across the actual displaced surface.
    speed=np.diff(p.a[...,:3],axis=0)
    acceleration=np.linalg.norm(np.diff(speed,axis=0),axis=-1)
    recoil=np.sum(acceleration**1.26,axis=(1,2))
    recoil/=max(.01,np.percentile(recoil,79))
    peaks=signal.find_peaks(gaussian_filter1d(recoil,.61),distance=7,prominence=.26)[0]
    for k in peaks:
        ts=(k+1)/s.fps
        if ts<onset or ts>s.release+.16:continue
        main=ts>s.release
        if any(abs(ts-e['t'])<.02 and e['kind'] in ('collapse','fold','buckle') for e in s.events):continue
        i,j=divmod(int(acceleration[k].argmax()),p.w)
        point=p.a[k+1,i,j,:3];x,y,z=point
        amp=min(.66,.242*recoil[k]**.61)*(.52 if main else 1.)
        modes=patch(ts,amp,0,(k+1,i,j,point))
        s.rumble(ts,amp*.46,x,z,.84)
        for hit in range(s.rng.integers(3,9)):
            lag=s.rng.exponential(.0064)
            patch(ts+lag,amp*u(.145,.423))
    # Sub-resolution avalanches. Use measured plastic dissipation and local
    # sliding instead of a metronome or a looped bed of noise.
    for k in np.flatnonzero((state==1)&(plastic>1.)):
        weight=(.25+.75*density[k])*min(1.55,(plastic[k]/12)**.49)
        if u(0,1)>dt[k]*(39+25*weight):continue
        ts=t[k];amp=.069*u(.43,1.24)*min(1.74,weight)
        hit=p.point(ts);x,y,z=hit[-1]
        if u(0,1)<.36:patch(ts,amp,0,hit)
        f0=u(721,5326)
        for j in range(s.rng.integers(2,9)):
            dt0=s.rng.exponential(.0048)
            length=times(u(.004,.0149));g=amp*u(.17,.73)
            noise=s.noise(934,13563,len(length))
            vibration=.62*noise+.38*unit(res(noise,f0,u(2.84,7.3)))
            envelope=np.sin(pi*length/(length[-1]+1/fs))**u(.67,2.)
            s.emit(ts+dt0,g*envelope*vibration,x,z)
    for pos in (-1,1):
        x=21*pos;z=u(-15,15)
        # Rub at a loaded fold and close-mic noise of air leaving the tab.
        energy_rate=np.interp(s.t,t,sat(slip/.91)**.56)
        work_rate=np.interp(s.t,t,sat(plastic/21.)**.72)
        jitter=(.73+.53*s.noise(4,56)+.22*s.noise(75,442)).clip(0)**1.36
        drag=energy_rate*(s.noise(591,5437)*.0084+s.noise(2064,9844)*.0063)
        deform=work_rate*s.noise(371,2537)*.0078
        s.emit(0,(drag+deform)*jitter,x,z)
        rate=sat(-np.gradient(gaussian_filter1d(volume,6),t)/194)
        vent=np.interp(s.t,t,rate*(state==1))
        whistle=np.interp(s.t,t,air)
        ph=phase(whistle)
        turbulence=.38*s.noise(412,3578)+.62*(s.noise(3,52)*np.sin(ph)+s.noise(13,83)*np.cos(ph))
        s.emit(0,vent*turbulence*(.001 if crown else .0063),x*.29,z)
    s.direct*=smooth((s.t-onset)/.000021)[:,None]
    # Trapped folds are progressively screened from the microphone.
    # Keep lower body modes audible as the rough inner contacts disappear.
    compression=sat((press-np.interp(s.t,t,gap)-19.)/max(10,press-gap.min()-19))
    blocked=signal.sosfilt(signal.butter(2,3320,fs=fs,output="sos"),s.direct,axis=0)
    s.direct+=.52*compression[:,None]**1.34*(blocked-s.direct)
    core=bp(s.direct,544,2320)
    s.direct+=.272*core
    if steel:
        s.direct+=.28*bp(s.direct,114,801)
        s.direct+=.27*(bp(s.direct,34,4070)-s.direct)
    s.finish(.74,ref=-16.47)
    (BAKE/'mix'/s.key/'patches.json').write_text(json.dumps(p.used))
    print(len(p.used),'panels,',sum(a[-1] for a in p.used),'modes')
if __name__=='__main__':
    for seed in sys.argv[1:] or ['52']:
        if '-' in seed:
            name,n=seed.split('-')
            synthesize(BAKE/name/n,seed,'ss' if name=='flask' else 'steel')
        else:synthesize(BAKE/'can'/seed,'can-'+seed)
