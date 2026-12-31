"""Sound of a buckling steel bottle and an open pressed helmet.

Compute a radiated response of the evolving steel, then layer a pressure
pulse from each major snap, flutter at the moving vent, grinding at the die,
and edge vibration. No source recordings. These are acoustic approximations.
Input time is in seconds. All positions passed to Field are in millimetres.
"""
from field import *
from aluminium import Bell,Coils,loud,wave
from scipy.fft import rfftfreq,irfft
from numba import njit

@njit(cache=True)
def sweep(x,f,q):
    # Lossy quadrature resonator. Rotate the state continuously so that
    # changes in the cavity do not re-trigger a series of independent notes.
    out=np.zeros_like(x)
    a=b=0.
    for i in range(len(x)):
        theta=2*pi*f[i]/fs
        g=np.exp(-.5*theta/q[i])
        c=g*np.cos(theta);d=g*np.sin(theta)
        a,b=c*a-d*b+np.sqrt(1-g*g)*x[i],d*a+c*b
        out[i]=b
    return out

class Steel:
    def __init__(self,b,s):
        self.b,self.s=b,s
        self.c=Coils(b,s)
        self.hat=b.subject=='helmet'
        self.wide=int(b.key)==52
        self.spans={}
        self.f=rfftfreq(2016,1/fs)
        self.active=s.contact
        self.seat=s.at('bottom')
        self.flank=b.spec['offset']
        self.H=b.spec['H']
        self.hard=smooth((self.H-s.gap)/(self.H-b.spec['lower']))
        self.hash=0.
        self.trace()
    def layer(self,k):
        s=self.s
        if k not in self.spans:self.spans[k]=np.zeros_like(s.direct)
        s.direct=self.spans[k]
        if s.score:s.score.label=k
    def trace(self):
        q=np.load(self.b.folder/'physics.npy')
        t=q[:,0];q=q[:,3:]
        self.rate=2000.
        self.T=T=np.arange(0,self.s.dur,1/self.rate)
        def read(a):return np.interp(T,t,a)
        def flux(a,tau=.00126):
            return np.gradient(gaussian_filter1d(read(a),self.rate*tau))*self.rate/1000
        self.draw=flux(q[:,4]+q[:,5]).clip(0)
        self.slide=flux(q[:,7]+q[:,42]).clip(0)
        self.free=(-flux(q[:,2]+q[:,3]+q[:,41]+q[:,67])).clip(0)
        self.jerk=(-flux(q[:,0],.0012)).clip(0)
        self.load=read(q[:,0])
        self.air=read(q[:,68]).clip(22)
        self.v=read(q[:,56])
        self.pressure=sat(self.load/(13400 if self.wide else 9300))
        self.lid=self.b.poses[:,-1,:,:3].astype('d')
        self.rim=self.b.poses[:,0,:,:3].astype('d')
        self.dist=np.linalg.norm(np.diff(self.rim,axis=0,prepend=self.rim[:1]),axis=-1)
    def j(self,t):
        return min(len(self.T)-1,max(0,round(t*self.rate)))
    def surface(self,t,g,pos,free,percussion=False):
        # Local difference of two bending impulses, followed by the outward
        # radiation at nearby mic directions. Shorter decay for deformed and
        # heavily supported modes. The mode shapes include rim mass.
        s=self.s;u=s.u;w=self.b.w
        j,(x,y,z)=pos
        k=self.c.keys[np.argmin(abs(t*s.fps-self.c.keys))]
        a=self.c.bank(k)
        f,H=a['f'],a['shape']
        if percussion:
            v=H[j]-.22*H[(j+w if j<w else j-w)]
        else:
            j=np.clip(j,w,len(H)-w-1)
            step=w if u(0,1)<.7 else 1
            v=H[j]-.44*(H[j+step]+H[j-step])
        R=a['radiation']
        direction=int(np.arctan2(z,x)*3/pi+.5)%6
        h=.71*R[1]+.49*R[2]+.395*R[direction]-.21*R[3]
        spread=(abs(h)+.245*np.mean(abs(R),axis=0))**.49
        amp=np.sign(v)*np.abs(v)**.847*spread*u(.8,1.19,len(f))
        fc=(3350. if self.hat else 4580.)*(1.19 if percussion else .948)
        amp*=smooth(f/335.)/(1+(f/fc)**2.42)
        weight=amp*np.exp(1j*np.angle(h))
        tau=(.0041+.037/(.29+(f/1600)**1.15))*(.26+.74*free)
        tau*=u(.81,1.16,len(f))/(1+3*a['contact']+1.81*a['loss'])
        tau*=1.44 if percussion else .72
        # A creasing sheet is struck over a line and a changing support area.
        # Illuminate a cluster around each linear mode and break coherence
        # before it produces a pure note. The early lip stays sharper.
        rng=s.rng
        mx=np.maximum(np.percentile(abs(weight),84),.002)
        weight=weight/(1.+(abs(weight)/mx)**1.26)**.636
        n=3 if percussion else 5
        radius=.0095 if percussion else .056+.026*(1.-free)
        disperse=np.clip(1+radius*s.Z((n,len(f))),.69,1.29)
        disperse[0,:]=1.
        images=weight[None]*u(.27,1.02,(n,len(f)))*np.exp(1j*u(-pi,pi,(n,len(f))))
        images[0]=weight*(1.79 if percussion else .79)
        damp=tau[None]*u(.75,1.39,(n,len(f)))
        mf=f[None]*disperse
        good=(mf<19650)&(damp>.0001)
        pulse=wave(mf[good],images[good],damp[good])
        r=np.arange(len(pulse))/fs
        # Propagating crease. Irregular force along the axis distributes
        # energy over a short span instead of a single coherent blow.
        length=round(u(.0004,.0013)*fs) if percussion else round(u(.0011,.0063)*fs)
        line=rng.standard_t(3.81,length)
        line[0]+=np.sqrt(length)*(.72 if percussion else .24)
        line*=np.exp(-2.16*np.arange(length)/length)
        pulse=signal.fftconvolve(pulse,norm(line))[:len(pulse)]
        if not percussion:
            pulse*=np.exp(-r/(.011+.029*free))
            pulse=bp(pulse,593,11420)
        self.layer('shell')
        s.emit(t,g*loud(pulse),x,z)


    def crease(self,t,g,p,free,lip=False):
        # Direct glint and reflections through the thin sheet. Upper partials
        # travel faster along the metal than the lower airborne component.
        s=self.s;u=s.u;b=self.b
        j,(x,y,z)=p
        f=self.f
        ring=np.clip(j//b.w,1,b.h-2)
        h=b.rest[ring,j%b.w,3]
        d=s.rng.exponential(.46*free+.146,19)
        d[0]=0.
        d+=u(.031,.13)
        freq=np.sqrt(2*pi*f/(h*np.sqrt(b.E/(12*b.rho*(1-b.nu**2)))))
        gain=s.Z(len(d))/(1+d*1.89)
        gain[0]=1.
        H=np.exp(-1j*d[:,None]*freq[None,:])
        bright=u(8540,13720)*(.73+.27*free)
        shape=irfft((gain@H)*smooth(f/(3060 if lip else 4110))/(1+(f/bright)**4.25))
        r=np.arange(len(shape))/fs
        w=shape*np.exp(-r/(.0019+.0041*free))*smooth(r/.000059)
        self.layer('edge')
        s.emit(t,g*loud(w),x,z)
    def roll(self,t,g,pos,free,mouth=False):
        # The outer tube rings separately from the shell. For the bottle
        # lip there is also a short collision across the fluted shoulder.
        s=self.s;u=s.u
        j,(x,y,z)=pos
        if self.hat:
            f=np.array([594,1188,1337,2047,2143,2914,3446,4231,5305,6047,7249,8531,9694])
            level=[.33,.44,.42,.84,.59,.61,.68,.39,.47,.355,.261,.118,.081]
            tau=.0168
        else:
            f=np.array([1397,2103,3027,3426,3861,4545,5318,5986,6498,7106,7930,9137,10828,13501])
            level=[.19,.45,.58,.87,.89,.49,.45,.431,.372,.32,.34,.302,.134,.08]
            tau=.0267
        f=f*(1+(.147 if mouth else .041)*(1-free))*u(.995,1.005,len(f))
        damp=(.0028+tau/(.242+(f/3390)**1.42))*u(.62,1.31,len(f))*(.36+.68*free)
        if not mouth:damp*=.63
        w=wave(f,level*u(.54,1.3,len(f))*np.exp(1j*u(0,2*pi,len(f))),damp)
        self.layer('rim')
        s.emit(t,loud(w)*g,x,z)
    def snap(self,t,g,p,free):
        # A shell crossing the neutral curvature pushes air in two lobes.
        # Superpose the direct near field with a delayed, filtered reflection
        # off the platen, and a cluster of fast local buckling arrests.
        s=self.s;u=s.u
        j,(x,y,z)=p
        length=u(.00061,.00196) if self.hat else u(.00035,.00121)
        length*=.69+.49*free
        r=times(.121)
        lobe=lambda z:z*np.exp(.5-.5*z*z)
        k=(r-2.49*length)/length
        dist=abs(np.interp(t,s.x,s.gap)-y)
        w=lobe(k)-.47*lobe(k-(dist*2/343000+.0024)/length)
        w+=.37*lobe((k-u(3.,4.6))*.91)
        w+=.447*s.noise(91,u(282,869),len(r))*smooth(r/.0016)*np.exp(-r/u(.015,.032))
        w+=.41*s.noise(238,u(754,2084),len(r))*smooth(r/.00032)*np.exp(-r/.0051)
        w*=1 if x>0 else -1
        self.layer('snap')
        s.emit(t,.724*g*w,x,z)
        # Each fold has a short, ragged broadband front. No regularly
        # clocked noise bursts and no repeated pitch shift.
        t0=t
        for j in range(int(u(3,11))):
            t0+=s.rng.exponential(u(.000221,.0018))
            k=u(.00043,.00283)
            f=u(610,2210)
            self.layer('fold')
            s.rasp(t0,g*u(.042,.218)*np.exp(-.136*j),x+u(-7,7),z+u(-6,6),f,u(5400,11760),k)
    def air_path(self):
        s=self.s;u=s.u
        # Width of the unsealed portion of the mouth, using its current
        # angle and the position of the tool edge. A partly occluded neck
        # whistles very differently from pressure spilling around a skirt.
        gap=np.interp(self.T,s.x,s.gap)
        if self.hat:
            r=self.b.spec['baseRadius']
            width=np.maximum(0,self.rim[:,:,1]-self.b.spec['foot'])
            area=2*pi*r*(.048+np.mean(width,1))
            eff=4.7
        else:
            r=self.b.spec['lipRadius']
            out=np.hypot(self.lid[:,:,0]-self.flank,self.lid[:,:,2])-self.b.spec['die']
            width=np.maximum(0,s.gap[:,None]-self.lid[:,:,1]-self.b.spec['lip'])
            area=2*pi*r*np.mean(np.minimum(10.5,width+.076+np.maximum(0,out)),1)
            eff=8.+19.*sat(s.gap/100.)
        area=np.minimum(area,pi*r*r)
        neck=(343000/(2*pi))*np.sqrt(area/((eff+1.56*np.sqrt(area/pi))*np.interp(s.x,self.T,self.air)*1000.))
        # Slow volume flow and the peak acceleration at a buckle feed both
        # the air jet and a damped, moving cavity resonance.
        flow=np.abs(np.gradient(gaussian_filter1d(self.air,8))*self.rate)
        gate=smooth((self.T-self.active)/.004)*smooth((s.release+.075-self.T)/.056)
        breath=gate*(flow/np.maximum(1.,np.interp(self.T,s.x,area)))**.66
        mod=np.interp(s.t,self.T,breath)
        mod=np.tanh(mod/eps(np.percentile(mod,93))*.89)
        freq=np.clip(s.trace(neck,2.2),83,1517)
        if self.hat:freq=np.maximum(freq,187.)
        q=(2.1 if self.hat else 3.8)+1.27*smooth(freq/571)
        noise=s.noise(57,2498)
        puff=unit(sweep(noise,freq,q))
        whisp=s.noise(1313,6676)
        self.layer('vent')
        s.emit(0,.0251*mod*(puff+noise*.65+whisp*.248),self.flank,12.)
        self.freq=freq
    def rubbing(self):
        s=self.s;u=s.u;T=self.T
        v=gaussian_filter1d((self.slide+.018*self.draw).clip(0),6.7)
        p=(v/eps(np.percentile(v,95)))**.58
        p=sat(p*1.36)*smooth((T-self.active)/.013)*smooth((self.seat+.007-T)/.026)
        gate=np.interp(s.t,T,p)
        # Friction alternates between stick patches and dry rough sliding.
        # Give the two sides independent fine texture and slow modulation.
        for side in (-1.,1.):
            low=s.noise(72,370);hi=s.noise(1415,5146);spring=s.noise(456,2412)
            a=unit(s.noise(3,19))*1.34
            a=sat(.481+.62*a)
            w=(.45+.38*a)*(low+hi*.362+spring*.81)
            w+=.37*hi*s.noise(6,67)
            self.layer('scour')
            s.emit(0,.0134*gate*w,side*(47 if self.hat else 24),u(-19,25))
        # Small losses of static friction along the steel streaks. The
        # bottle has the longer moving groove and more stick/slip bursts.
        self.layer('skid')
        for i in np.flatnonzero(s.rng.random(len(p))<p*(9 if self.hat else 24)/self.rate):
            t=T[i]
            a,f=self.c.spot(t)
            span=u(.023,.131)
            r=times(span)
            env=smooth(r/(span*.13))*smooth((span-r)/(.77*span))
            P=s.noise(42,167,len(r))*.224+s.noise(162,527,len(r))*.14
            voice=(u(637,1143) if self.hat else u(922,2711))*(1+P*.184+u(-.27,.181)*r/span)
            raw=s.noise(384,7582,len(r))
            w=unit(sweep(raw,voice,np.full_like(r,u(5.2,19.1))))
            s.emit(t,p[i]*u(.0026,.017)*env*(.671*raw+w)*np.maximum(0,.841+P),f[0],f[2])


    def scrape(self):
        # Small grip-and-release oscillations of the rolled edge. Stick
        # stiffness varies along the brim. The open bottle neck resonates
        # only while there is a path between it and the pressure plate.
        s=self.s
        self.layer('stiction')
        if self.hat:
            # Low-frequency friction from opposing quadrants of the flange.
            # Excite lossy bands with sparse signed impulses. Keep modulation
            # tied to the distributed speed of the edge on the table.
            for sign,block in ((-1,slice(self.b.w//2,None)),(1,slice(None,self.b.w//2))):
                w=self.dist[:,block].mean(1)
                skid=sat(s.trace(w)/eps(np.percentile(w,95)))
                rub=np.interp(s.t,self.T,np.sqrt(self.slide/eps(np.percentile(self.slide,96))))
                q=(.55*skid+.61*rub)*smooth((s.t-self.active-.016)/.062)*smooth((self.seat-s.t)/.096)
                p=gaussian_filter1d(s.Z(s.n),.004*fs)
                rate=(344 if sign<0 else 219)+261*skid+unit(p)*39
                freq=np.clip(1.43*rate,340,980)
                chatter=sat(s.noise(4.7,32.2)*.42+.76)
                pulse=np.where(s.rng.random(s.n)<.064,s.rng.standard_t(3.15,s.n),0.)
                pulse=bp(pulse,153,5390)
                a=sweep(pulse,freq,1.17+2.4*skid)
                b=sweep(pulse,freq*2.19,2.12+3.5*skid)
                l=bp(unit(a)+.52*unit(b)+1.272*unit(pulse),92,3380)
                s.emit(0,.025*l*chatter*q,sign*53,sign*-18)
        else:
            u=s.u
            # A narrow uneven leak near the crown swells then recedes as
            # the tool seats. Avoid a stable whistle on a moving aperture.
            curl=np.linalg.norm(np.diff(self.lid[...,[0,2]],axis=0,prepend=self.lid[:1,...,[0,2]]),axis=2)
            slip=smooth(s.trace(curl.mean(1),1.31)/eps(np.percentile(curl,98)))
            cut=smooth((s.t-self.active)/.05)*smooth((self.seat-s.t)/.264)
            freq=self.freq*np.clip(1.63+.131*s.noise(2.34,43.),1.,2.21)
            v=s.noise(130,4383)
            voice=unit(sweep(v,freq,np.full(s.n,5.17)))
            mix=voice+.51*s.noise(3386,8032)*s.noise(3.19,38.4)+.247*v
            s.emit(0,cut*slip*.031*mix,self.flank+3.5,4.5)
    def compose(self):
        s=self.s;u=s.u;b=self.b;T=self.T
        self.air_path()
        self.rubbing()
        # Large impulses are selected jointly on stored elastic energy,
        # pressure loss and curvature acceleration. Ignore sample count,
        # plateaus, and small sign changes within the same release.
        cutoff=smooth((T-self.active)/.006)*smooth((self.seat+.004-T)/.019)
        shock=gaussian_filter1d(self.free**.67*.187+(self.jerk/342.)**1.21+.08*(self.v/69.)**2,1.84)*cutoff
        peaks,_=signal.find_peaks(shock,prominence=.243,distance=round(self.rate*(.091 if self.hat else .074)))
        cue=[e for e in b.record['events'] if e['kind'] in ('contact','buckle','collapse','springback')]
        limit=5 if self.hat else 10
        picked=[]
        for k in peaks[np.argsort(-shock[peaks])]:
            t=T[k]
            if any(abs(t-e['t'])<.076 for e in cue):continue
            if len(picked)==limit or shock[k]<(.52 if self.hat else .735):break
            picked.append(t)
            cue.append(dict(kind='pop',t=t))
        print('Major transients',[(e['kind'],round(e['t'],4),round(shock[self.j(e['t'])],2)) for e in cue])
        for e in sorted(cue,key=lambda x:x['t']):
            t=e['t'];kind=e['kind'];k=self.j(t)
            f=round(t*s.fps)
            free=1.-.79*self.hard[f]
            if self.hat and not self.wide:free+=.19*self.hard[f]
            p=self.c.spot(t)
            if kind=='contact':
                j=(b.h-1)*b.w+np.argmax(self.lid[f,:,1])
                p=(j,b.poses[f].reshape(-1,4)[j,:3])
                self.surface(t,.18 if self.hat else .126,p,1.,True)
                self.roll(t,.07 if self.hat else .145,p,1.,not self.hat)
                self.crease(t,.055,p,1.,True)
                self.layer('tool')
                s.rumble(t,.228 if self.hat else .151,*p[1][::2],.63)
                continue
            q=np.max(shock[max(0,k-27):k+24])
            g=(.037+.71*min(1.,q**1.17/3.3))*u(.686,1.071)
            if kind=='buckle':g=.853 if self.hat else .472
            if kind=='collapse':g=.614 if self.hat else .409
            if kind=='springback':g=.206 if self.hat else .113
            self.snap(t,g,p,free)
            self.surface(t,g*.327,p,free)
            self.crease(t,g*.212,p,free)
            self.layer('tool')
            s.rumble(t+.00024,g*(1.077 if self.hat else .74),*p[1][::2],.78)
            # A moving wrinkle breaks away in a few connected zones, often
            # on opposite sides of the same panel. Hold space for the decay.
            for dt in np.cumsum(s.rng.exponential(.0047,int(u(2,7)))):
                pos=self.c.spot(t+dt)
                a=g*u(.024,.241)*np.exp(-dt/.021)
                self.surface(t+dt,a,pos,free)
                self.crease(t+dt,a*.592,pos,free)
        # Loss of friction at the lip and skirt. Send each to the
        # corresponding moving point, never a generic fixed stereo centre.
        for geom,base in [(self.lid,False),(self.rim,True)]:
            v=np.diff(geom[:,:,[0,2]],axis=0,prepend=geom[:1,:,[0,2]])
            z=np.linalg.norm(np.diff(v,axis=0,prepend=v[:1]),axis=2)
            force=z.max(1)
            onset=np.interp(T,s.x,force)
            exposed=np.sqrt(sat(onset/(np.quantile(force,.967)+.01)))
            count=17. if base else 9.
            for k in np.flatnonzero(s.rng.random(len(T))<count*exposed*cutoff/self.rate):
                t=T[k]
                f=round(t*s.fps)
                j=int(np.argmax(z[f]+u(0,.014,b.w)))
                p=(j+(0 if base else b.w*(b.h-1)),geom[f,j])
                free=1.-.764*self.hard[f]
                lvl=u(.011,.096)*exposed[k]**1.46*(.34+.66*free)
                if not self.hat and not base:lvl*=1.29
                self.roll(t,lvl,p,free,not base)
                self.crease(t+.000071,lvl*.59,p,free,True)
        # Resolved hiss and micro-fracture from plastic dissipation, in
        # bursts along the actual bending front. Slow, bare tool noise
        # remains audible when there is no plastic work.
        active=gaussian_filter1d(self.draw,5.6)
        level=(active/eps(np.percentile(active,94)))**.73
        scatter=np.sqrt(sat(self.free/18.))+.31*sat(self.jerk/107)
        count=cutoff*(sat(level)*(72. if self.hat else 104.)+128.*scatter)
        for i in np.flatnonzero(s.rng.random(len(T))<count/self.rate):
            t=T[i];p=self.c.spot(t)
            amp=(.0041+.0216*min(level[i],1.7)+.0844*scatter[i])*u(.17,1.28)
            free=1.-.771*self.hard[round(t*s.fps)]
            self.crease(t,amp*.76,p,free)
            if u(0,1)<.427:self.surface(t,amp*1.24,p,free)
            self.layer('fold')
            s.rasp(t+.000067,amp*.58,*p[1][::2],u(410,1742),u(3521,9782),u(.0009,.0048))
        # A raised lip releases into the fully folded body.
        t=s.release;f=round(t*s.fps)
        j=int(np.argmax(self.lid[f,:,1]))
        p=((b.h-1)*b.w+j,self.lid[f,j])
        if self.hat:
            self.layer('fold')
            s.rasp(t+.00022,.113 if self.wide else .069,*p[1][::2],182,2158,.0062)
            self.surface(t+.00074,.036,p,.21,False)
        else:
            self.roll(t+.0024,.026,p,.57,True)
            self.surface(t+.0015,.051,p,.43,False)
            self.crease(t+.0026,.052,p,.463)
            self.layer('scour')
            s.rasp(t+.005,.074,*p[1][::2],745,4850,.00431)
        self.scrape()

def mix(key):
    subject,seed=key.split('-')
    b=Bell(int(seed),subject)
    s=Field(key,b.record)
    if subject=='helmet':
        gain=dict(snap=1.13,tool=1.42,shell=.721,edge=.45,rim=.518,scour=.852,skid=.57,vent=.252,fold=1.38,stiction=.46 if seed=="52" else .371)
    else:
        gain=dict(snap=.563,tool=.94,shell=.857,edge=.918,rim=.987,scour=1.22,skid=.83,vent=.585,fold=1.044,stiction=.154)
    gain.update(json.loads(os.getenv('DUB','{}')))
    if s.score:s.score.gain=gain
    file=b.out/'voices.npz'
    if not os.getenv('REDUB') or not file.exists() or s.score:
        metal=Steel(b,s)
        metal.compose()
        np.savez(file,**{k:v.astype('f')for k,v in metal.spans.items()})
    s.direct=np.zeros((s.n,3))
    with np.load(file) as data:
        for label,v in data.items():
            print(label,'%.2f dB'%(power(v[:,0]*gain[label])))
            s.direct+=v*gain[label]
    s.direct*=smooth((s.t-s.contact+.00006)/.000103)[:,None]
    s.finish(wet=.71,ref=-16.93 if subject=='helmet' else -17.12)
if __name__=='__main__':
    for key in sys.argv[1:]:mix(key)
