"""Offline close microphone for a single open copper tube under flat platens."""
from pathlib import Path
import sys, json
import numpy as np
from scipy import signal as sig
from scipy.ndimage import gaussian_filter1d
import soundfile as sf

sys.dont_write_bytecode = True
root = Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/'triptych/audio'))
from mic import Studio, fs, db, power, unit, bp, sat, smooth, times, phase, res

folder = root/'proof/optical/copper'
# Same tube-to-camera transform as the geometry in optical/copper/studio.py.
view_angle = -1.935
co, si = np.cos(view_angle), np.sin(view_angle)

class Tube(Studio):
    def __init__(self,src,steps):
        # Share the earlier metal-scene microphone position, workshop and master bus.
        super().__init__('can',src)
        self.events=list(self.events)
        if self.at('home') is None:
            up=np.where((self.x>self.release)&(self.gap>=self.gap[0]-.04))[0]
            if len(up):
                self.home=self.x[up[0]]
                self.events.append({'kind':'home','t':self.home})
        self.rng=np.random.default_rng(456109)
        self.u,self.Z=self.rng.uniform,self.rng.standard_normal
        self.length=src.get('L',144.)
        self.wall_thickness=src.get('T',2.05)
        self.height=src.get('H',67.2)
        self.time=np.array([a['t'] for a in steps])
        self.g=np.array([a['gap'] for a in steps])
        self.q=np.array([a['q'] for a in steps],dtype=float)
        self.dt=np.diff(self.time,prepend=0).clip(1e-6)
        modes=[]
        for j,fr in enumerate(self.frames):
            v=fr.get('tubeModes')
            if not v:continue
            rows=np.array(v).reshape(-1,3)
            f,a,err=rows.T
            valid=(f>69)&(f<12500)&(err<.00056)
            f,a=f[valid],a[valid]
            if len(f)==0 or not np.any(a):continue
            # Slightly favour midrange close to the wall. High normal-velocity
            # overtones are increasingly screened by the platen and the body.
            w=(1/np.sqrt(1+(f/2800)**3.9))*np.minimum(1,f/307)**.6
            a=np.sign(a)*abs(a)**.65*w
            a/=np.linalg.norm(a)
            modes.append((j/self.fps,f,a))
        if not modes: raise ValueError('Missing copper wall spectra')
        self.modes=modes
        self.times=np.array([m[0] for m in modes])
        print('modal frames',len(modes),'frequencies',sum(len(m[1]) for m in modes))

    def wall(self,t,decay=1.,friction=False):
        """Short linear response at the instantaneous shape and constraint."""
        i=np.argmin(abs(self.times-t))
        _,f,a=self.modes[i]
        contact=np.interp(t,self.x,self.load)
        stop=sat((67.2-np.interp(t,self.x,self.gap))/62.)
        loss=(1-.49*contact)*(1-.11*stop)
        tau=decay*loss*(.008+.067/(1+(f/1280)**1.27))
        r=times(min(.256,5.3*max(tau)))
        h=np.zeros_like(r)
        for freq,weight,life in zip(f,a,tau):
            phase=self.u(-np.pi,np.pi) if friction else 0.
            h+=weight*np.sin((2*np.pi*freq)*r+phase)*np.exp(-r/life)
        return h*smooth(r/.00028)

    def metal(self,bus,t,a,p):
        # Short contact waves enter the copper and travel down to the table.
        self.place(bus,t,a*self.wall(t,.72),p)
        self.plate(bus,t+.00028,a*.78,p,.64)
        self.dust(bus,t,a*.64,p,706,8860,.00334,.00013)
        self.dust(bus,t+.00049,a*.58,p,143,1420,.0067,.00024)

    def stick(self,bus,t,p,level,duration,base,pressure):
        # Tangential strain builds and slips on successive ridges. Pulse spacing
        # varies within a creak and between the two sides of the copper wall.
        n=round(duration*fs)
        x=np.arange(n)/fs
        z=x/duration
        slope=self.u(-.42,.46)
        f=base*(1+slope*z+.096*np.sin(z*self.u(3,12))+.097*self.noise(16,78,n))
        tip=np.cumsum(np.maximum(55.,f))/fs
        strikes=np.flatnonzero(np.diff(np.floor(tip))>0)
        drive=np.zeros(n)
        if len(strikes)==0:return
        drive[strikes]=self.u(.15,1.03,len(strikes))
        env=np.sin(np.pi*z)**self.u(.63,2.21)
        modulation=(.76+.19*self.noise(11,89,n)+.139*self.noise(93,414,n)).clip(.02)
        drive=bp(drive,127,7901)
        drive*=modulation*env
        modal=self.wall(t,.43,True)
        radiated=sig.fftconvolve(drive,modal)
        radiated=unit(radiated)*np.sqrt(n/len(radiated))
        grain=self.noise(358,4891,n)*env*modulation
        fibre=unit(bp(drive,150,3184))+.37*unit(res(grain,base*2.7,3.3))
        # Losses at higher pressure suppress the free wall's higher harmonics.
        near=.53*grain+.50*fibre
        self.place(bus,t,level*near,p)
        self.place(bus,t,level*(.62-.23*pressure)*radiated,p*.79)

    def vent(self,bus):
        # Approximate the bore as an ellipse; end correction shifts as it closes.
        # Both ends are open. Low-Q air noise responds to rate of volume loss.
        wall=2*self.wall_thickness
        bore=self.height-wall
        height=(self.q[:,35]-self.q[:,34]).clip(wall,self.height)
        y=(height-wall).clip(0,bore)
        width=(self.q[:,36]-wall).clip(bore,1.68*bore)
        area=np.pi*.25*y*width
        area=gaussian_filter1d(area,1.7)
        vol=area*self.length
        rate=-np.gradient(vol,self.time)
        area=np.interp(self.t,self.time,area)
        flux=np.interp(self.t,self.time,abs(rate),left=0,right=0)
        flux=gaussian_filter1d(flux,fs*.0022)
        speed=flux/(2*np.maximum(area,58.))
        motion=(1-np.exp(-speed/352))**.59
        mode=343000/(2*(self.length+1.22*np.sqrt(area/np.pi)))
        for side in (-1.,1.):
            air=self.noise(384,3998)
            tone=np.zeros_like(air)
            hop=round(fs*.016)
            for j in range(0,self.n,hop):
                lo=max(0,j-hop);hi=min(j+hop,self.n)
                win=.5+.5*np.cos(np.pi*(np.arange(lo,hi)-j)/hop)
                tone[lo:hi]+=unit(res(air[lo:hi],mode[j],3.9))*win
            x=side*self.length/2
            self.place(bus,0,(.63*air+.48*tone)*motion*.018,x*co/154,-x*si)

    def synthesize(self):
        body,groan,warp=(self.blank() for _ in range(3))
        t=self.time
        q=self.q
        dt=self.dt.copy()
        dt[0]=self.time[0]-self.contact if self.time[0]>self.contact else dt[1]
        slip=(q[:,4]+q[:,5]).clip(0)/dt
        work=q[:,39].clip(0)/dt
        force=q[:,1].clip(0)
        load=sat(force/max(force))**.5
        speed=np.abs(np.diff(self.g,prepend=67.2)/dt)
        moving=sat(speed/22.)
        released=(-np.diff(q[:,11]+q[:,14],prepend=0)).clip(0)/dt
        # Use locally exposed energy. Slow and dense contacts have lower
        # radiation efficiency than a released wall or newly slipping edge.
        def normal(x):
            active=x[x>1e-5]
            return sat(x/max(1.e-6,np.quantile(active,.92))) if len(active) else x*0
        rub=normal(slip)**.56
        deform=normal(work)**.62
        drop=normal(released)**.63
        # As the active span yields, low wall vibration and friction are
        # present even before the concentrated edge contact reaches the die.
        friction=sat(.48*rub+.374*deform**.61+.22*drop)
        print('slip, plastic, elastic release peaks',*[round(float(x.max()),3) for x in (slip,work,released)])
        # Touch and rebound excite the wall and carriage. Yield, fold and
        # pinch are broad friction windows, never fracture sound effects.
        for e in self.events:
            ts=e['t'];a=e.get('gain',.56)
            x=e.get('x',0)*co/154
            kind=e['kind']
            if kind=='contact':
                self.metal(body,ts,a*.442,x)
                self.dust(body,ts+.002,.089,x,142,611,.021,.00053)
            elif kind in ('yield','fold','pinch'):
                i=np.argmin(abs(ts-t))
                self.stick(groan,ts,x,a*.057,self.u(.046,.134),self.u(113,368),load[i])
            elif kind=='springback':
                self.metal(body,ts,a*.377,x)
            elif kind=='bottom':
                self.plate(body,ts,a*.38,x,.59)
        # Friction is localized along intermittently sliding contact zones.
        # Two lips radiate almost independently through the tube's open ends.
        last_bend=-1.
        for i,ts in enumerate(t):
            if friction[i]<.03:continue
            pos=np.clip(q[i,44]*co/154.,-.35,.35)
            p=np.clip(pos+self.u(-.34,.34),-.51,.51)
            if self.u(0,1)<dt[i]*(22*deform[i]+14*rub[i]+19*drop[i]):
                w=friction[i]*self.u(.026,.078)
                if ts-last_bend>.062:
                    pitch=self.u(94,245)*(1.1-.32*load[i])
                    life=self.u(.043,.134)
                    w*=1.21
                    last_bend=ts
                else:
                    pitch=self.u(317,893)
                    life=self.u(.007,.041)
                self.stick(groan,ts,p,w,life,pitch,load[i])
            if self.u(0,1)<dt[i]*(80*rub[i]+48*drop[i]):
                self.dust(groan,ts+self.u(-.0004,.0007),friction[i]*self.u(.011,.029),p,1572,8865,.0022,.00019)
        # Surface ridge passes start a new creak as sliding work increases.
        # The modal filter follows recorded changes in tube cross section.
        activity=gaussian_filter1d(friction,1.2)
        peaks=sig.find_peaks(activity,prominence=.075,distance=7)[0]
        print('localized sliding peaks',len(peaks))
        for i in peaks:
            p=self.u(-.34,.34)
            a=friction[i]*(.049+.026*drop[i])
            self.stick(groan,t[i],p,a,self.u(.031,.074),self.u(127.,477.),load[i])
            self.place(body,t[i],self.wall(t[i],.43)*a*.91,p)
        # Falling pressure and spring energy excite the metal base.
        threshold=normal(np.maximum(0,-np.gradient(force,t)))
        taps=sig.find_peaks(drop*threshold,prominence=.36,distance=10)[0]
        for i in taps:
            x=q[i,44]*co/154.
            g=self.u(.025,.063)*drop[i]
            self.plate(body,t[i],g,x,.36)
            self.dust(body,t[i],g,x,141,1438,.0068,.0011)
        def follow(x):
            return np.interp(self.t,t,gaussian_filter1d(x,1.7),left=0,right=0)
        # Broadband deformation roar and two local scrape paths. Very low
        # amplitude close to zero travel rate: no sustain during static dwell.
        for edge in (-.27,.27):
            low=self.noise(122,911)
            area=follow((.71*deform**.68+.14*drop)*(.61+.39*moving))
            rubs=follow(rub)
            jitter=(.87+.21*self.noise(6,32)+.27*self.noise(89,267)).clip(0)
            drag=.018*low+.012*unit(res(low,363,5.4))
            scuff=.014*self.noise(873,6117)+.009*self.noise(390,2478)
            self.place(warp,0,(drag*area+scuff*rubs)*jitter,edge)
        # Narrow adhesive squeals occur close to low resonances, which move
        # up and down as the span shortens and collapses. A short incoherent
        # input allows the tone to lose lock as each contact patch advances.
        for side,idx in ((-.31,0),(.23,1)):
            resonances=np.array([f[min(idx,len(f)-1)] for _,f,_ in self.modes])
            freq=np.interp(self.t,self.times,resonances)
            jitter=self.noise(19,49)
            theta=phase(freq*(1+.0037*jitter))
            bow=self.noise(2.1,19)*np.sin(theta)+self.noise(2.1,23)*np.cos(theta)
            force_gate=follow((deform**.63+.43*rub)*moving)
            rise=np.maximum(self.noise(2,8)+.19,0.)**1.32
            self.place(groan,0,.0067*bow*force_gate*rise,side)
        self.vent(warp)
        print('tube, creak, contact and vent dB',*[round(power(x),1) for x in (body,groan,warp)])
        return body+groan+warp

if __name__=='__main__':
    trace=json.loads((folder/'track.json').read_text())
    data=json.loads((folder/'physics.json').read_text())
    studio=Tube(trace,data)
    studio.render(studio.synthesize(),folder)
