"""Vented drink-can Foley. Spatial modes of the current strained body are
combined with a short thin-wall response above the modal cutoff. The solver
is sampled in physical seconds so that increasing substeps cannot turn an
individual moving fold into a train of loud clicks.
"""
from aluminium import Coils,Bell,loud,wave
from field import *
from scipy.fft import rfftfreq,irfft

class Metal:
    def __init__(self,s,b):
        self.s=s
        self.b=b
        self.c=Coils(b,s)
        self.f=rfftfreq(2304,1/fs)
        self.r=np.arange(2304)/fs
        self.omega=2*pi*self.f
        self.wall=b.thick.mean()
        self.bottom=s.at('bottom')
        self.voices={}
        self.seed=int(b.key)
        self.texture=self.paths()
    def paths(self):
        # The flexural relation of a thin plate is w = B k², giving
        # frequency-dependent delay as the wave travels along a sheet.
        f=self.f
        k=np.sqrt(self.omega/(self.wall*np.sqrt(self.b.E/(12*self.b.rho*(1.-self.b.nu**2)))))
        length=np.geomspace(.006,1.57,1182)[:,None]
        damp=.905+(f/15800)**1.42
        # Graded propagation paths sampled at fine spatial resolution.
        H=np.exp(-length*(1j*k+damp)).astype(np.complex64)
        return H
    def layer(self,label):
        s=self.s
        if label not in self.voices:self.voices[label]=np.zeros_like(s.direct)
        s.direct=self.voices[label]
        if s.score:s.score.label=label
    def plate(self,t,g,p,free,rim=False):
        u=self.s.u;rand=self.s.rng
        j,(x,y,z)=p
        f=self.f;r=self.r
        n=27 if free>.64 else 12
        l=u(.022,.078) if not rim else u(.041,.108)
        d=l+rand.exponential((.11+.44*free)*(.89 if rim else 1.),n)
        d[0]=l
        idx=np.clip(np.rint(np.log(d/.006)*((len(self.texture)-1)/np.log(1.57/.006))).astype('i'),0,len(self.texture)-1)
        gain=(l/d)**.371*rand.standard_normal(n)
        gain[0]=np.sign(gain[0])*(1. if not rim else .77)
        H=np.sum(self.texture[idx]*gain[:,None],axis=0)
        stop=u(9472,15225)*(.746+.32*free)
        low=u(1880.,3020.) if not rim else u(1774.,2560.)
        phasor=H*f**.463*smooth(f/low)/(1+(f/stop)**4.1)
        diffuse=irfft(phasor)
        pulse=diffuse*np.exp(-r/(.0015+.0084*free))*smooth(r/.000042)
        pulse*=smooth((.041-r)/.009)
        self.layer('foil')
        self.s.emit(t,g*loud(pulse),x,z)

    def twig(self,t,g,p,free,n=1):
        # Several arrests on the same accelerating hinge. Each arrest
        # changes the local support length and its shortest reflecting edge.
        s=self.s;u=s.u
        j,(x,y,z)=p
        start=u(.00028,.00071)
        d=0
        for k in range(n):
            d+=s.rng.exponential(start*(2.3 if k==0 else 1.))
            a=min(1.,u(.27,1.56)*np.exp(-d/.00314))
            l=u(.00029,.0017)*(.61+.76*free)
            r=times(l*6.)
            w=s.noise(2231,16740,len(r))
            sh=unit(res(w,u(2815,9100),u(2.46,6.62)))
            v=(.62*w+.69*sh)*smooth(r/.000059)*np.exp(-r/l)
            self.layer('tear')
            s.emit(t+d,g*a*v,x+u(-8,8),z+u(-5,5))

    def buckle(self,t,g,p,free,moving=True):
        # The slow volume acceleration and the abrupt high-frequency
        # release have different paths to the mic. Retain both polarities.
        j,(x,y,z)=p
        s=self.s;u=s.u
        self.layer('curve')
        self.c.ring(t,g*u(.224,.424)*(.59+.41*free),p,u(.7,1.05)*(.74+.71*free))
        self.plate(t+u(.0,.00047),g*u(.33,.65),p,free)
        self.twig(t,g*u(.24,.56),p,free,s.rng.integers(1,4))
        if moving:
            # Adjacent ridges are displaced but share the same collapse.
            for _ in range(s.rng.integers(1,5)):
                delay=s.rng.exponential(.0041+.003*free)
                h=g*u(.082,.58)*np.exp(-delay/.032)
                b=self.c.spot(t+delay)
                self.plate(t+delay,h,b,free)
                if u(0,1)<.57:
                    self.layer('curve')
                    self.c.ring(t+delay,h*.57,b,u(.29,.73)*(1.+.36*free))
                self.twig(t+delay,h*.74,b,free,s.rng.integers(1,4))

    def hollow(self,t,g,p,free,helm,drop):
        # Finite pulses, bandlimited through the drawn end. Couple them to
        # a strongly damped cavity. The slot is an open vent, not a sealed
        # resonator. There is no sustained sine under the crush.
        j,(x,y,z)=p
        s=self.s;u=s.u
        r=times(.135)
        tau=u(.00051,.0016)*(1.14-.38*sat(drop/510))
        src=((1.-(r/tau)**2)*np.exp(-.5*(r/tau)**2))*smooth(r/.00021)
        tail=signal.lfilter([1,-1],[1,-.792],s.noise(137,3457,len(r)))*np.exp(-r/u(.003,.007))
        src=src+.68*tail
        sealed=unit(res(src,helm,u(1.14,2.49)))
        shell=unit(res(src,u(312,449)*(1.+.52*(1.-free)),u(2.1,3.3)))
        end=unit(res(src,u(619,863),u(3.7,5.6)))
        dd=(1 if x>0 else -1)*u(.79,1.22)
        h=loud((.457*sealed+dd*(.41*shell+.36*end))+.63*src)
        self.layer('pop')
        s.emit(t,g*h*(.47+.53*free),x*.49,z*.48)

    def squeeze(self,t,g,p,free):
        j,(x,y,z)=p
        self.layer('skirt')
        s=self.s;u=s.u
        r=times(.071)
        sh=u(.00254,.00577)
        w=s.noise(584,4116,len(r))
        pulse=unit(.25*w+.75*res(w,u(930.,2500.),u(2.4,4.5))+.28*res(w,u(2725.,4970.),u(3.4,8.1)))
        pulse+=.29*s.noise(3472,11028,len(r))
        pulse*=smooth(r/u(.00011,.00047))*np.exp(-r/sh)
        for d in u(.00032,.0029,2):
            pulse-=np.roll(pulse,round(d*fs))*u(.22,.43)
        s.emit(t,g*loud(pulse),x,z)
        self.twig(t,g*.61,p,free,2)

    def compose(self):
        b,s,c=self.b,self.s,self.c;u=s.u;rand=s.rng
        trace=np.load(b.folder/'physics.npy')
        t,gap,state=trace[:,:3].T
        q=trace[:,3:]
        # Uniform integration bins convert substep energies to power (W).
        # A large press force does not imply a large airborne sound.
        f0=1625.
        T=np.arange(int(np.ceil(s.dur*f0)))/f0
        read=lambda x:np.interp(T,t,x)
        def flux(v,sigma=.00164):
            return np.gradient(gaussian_filter1d(read(v),f0*sigma))*f0*.001
        wall=flux(q[:,4]+q[:,5]).clip(0)
        sliding=flux(q[:,7]+q[:,42]).clip(0)
        buckling=(-flux(q[:,2]+q[:,3]+q[:,41]+q[:,67],.00126)).clip(0)
        F=read(q[:,0]).clip(0)
        air=read(q[:,68]).clip(12.)
        length=.26+np.sqrt(184/pi)*(1.54+.37*(1-read(q[:,69]).clip(.01,1.)))
        freq=343000/(2*pi)*np.sqrt(184./(length*air*1000))
        space=smooth((read(gap)-9.2)/108)
        speed=read(q[:,56])
        j=lambda x:int(np.clip(np.round(x*f0),0,len(T)-1))
        finish=s.at('bottom')
        self.dart=[]
        principal=[]
        for e in b.record['events']:
            a=e['t'];ev=e['kind'];i=j(a)
            if ev in ('bottom','release','home'):continue
            p=c.spot(a)
            l=space[i];g=e['gain']
            if ev=='contact':
                k=(b.h-2)*b.w+int((.72 if self.seed==37 else .202)*b.w)
                p=(k,b.poses[int(round(a*b.fps))].reshape(-1,4)[k,:3])
                self.layer('tab')
                c.lid(a,.092,p,True)
                self.layer('curve')
                c.ring(a,.067,p,1.6,True)
                self.plate(a,.058,p,1.,True)
                self.layer('fixture')
                s.rumble(a,.125,*p[1][::2],.74)
                self.hollow(a,.054,p,l,freq[i],0.)
                self.layer('tab')
                c.lid(a+u(.0031,.0048),.029,p,False)
            elif ev=='springback':
                self.layer('curve')
                c.ring(a,.086,p,.71)
                self.squeeze(a,.105,p,0.)
                self.layer('fixture')
                s.rumble(a,.16,*p[1][::2],.49)
                # A short lift-off tick, followed by more highly damped
                # adjustments as the interlocked pleats relax.
                self.layer('tab')
                c.lid(a+.0011,.052,p,False)
                for tail in u(.007,.136,rand.integers(2,6)):
                    self.plate(a+tail,u(.035,.099)*np.exp(-tail/.103),c.spot(a+tail),.08)
            else:
                # Relative drops of stored elastic force, shell speed and
                # cavity screening limit how much of the release radiates.
                strain=(e['drop']/(117.+e['force']))**.59
                loss=.68+.32*sat(e['speed']/146.)
                power=sat(.24+.38*strain+.38*l)*g*loss
                major=ev!='pleat'
                power*=1. if major else .71
                power*=u(.76,1.18)
                self.buckle(a,power,p,l,major)
                if major or l>.17:
                    self.hollow(a+.000068,.72*power,p,l,freq[i],e['drop'])
                    self.layer('fixture')
                    s.rumble(a+.0001,power*(.57 if major else .17),*p[1][::2],.69)
                if major and l>.32:
                    self.layer('tab')
                    c.lid(a+.0007,.075*power,p,False)
                    for z in range(rand.integers(1,5)):
                        k=rand.exponential(.021)
                        self.buckle(a+k,power*u(.092,.51)*np.exp(-k/.034),c.spot(a+k),l,False)
            principal.append(a)

        if q.shape[1]>=78:
            y=read(q[:,77])
            heel=flux(q[:,75],.0031).clip(0)
            # First irreversible base yield, the subsequent short travel
            # of the dome, and a last click if it bottoms inside the foot.
            if y.max()>.07:
                ids=signal.find_peaks(heel,distance=round(.031*f0),prominence=max(1.,heel.max()*.134))[0]
                ref=max(heel.max(),.02)
                for l in ids:
                    if T[l]>=finish:continue
                    p=c.spot(T[l]);amp=(heel[l]/ref)**.51
                    self.squeeze(T[l],.094*amp,p,.11)
                where=int(np.argmax(y>.048))
                stamp=T[where]
                h=np.unravel_index(np.argmin(np.linalg.norm(b.poses[j(stamp)*b.fps//int(f0),1:5,:,:3],axis=-1)),(4,b.w))
                k=b.w*(h[0]+1)+h[1]
                p=k,b.poses[round(stamp*b.fps)].reshape(-1,4)[k,:3]
                self.hollow(stamp,.24,p,.64,min(634,freq[where]),145.)
                self.buckle(stamp,.23,p,.29)
                self.layer('fixture')
                s.rumble(stamp,.27,*p[1][::2],.56)
                principal.append(stamp)
                if y.max()>5.61:
                    stamp=T[int(np.argmax(y>5.61))]
                    self.squeeze(stamp,.127,c.spot(stamp),.02)
                    self.plate(stamp,.081,c.spot(stamp),.01)

        # Stochastic small events. Use stable support on either side of the
        # peak to measure loss. Do not replay a separate impact for every
        # Newton correction, nor for each crossing of a single peak.
        hot=np.maximum(buckling-.024*wall,0)**.69+.091*gaussian_filter1d(np.sqrt(speed.clip(0)),.0016*f0)
        hot*=1./(1.+np.maximum(F-990,0)/1870)**.82
        idx=signal.find_peaks(hot,prominence=.16,distance=round(.0081*f0))[0]
        density=.54+.46*sat(space+.31)
        major=np.array(principal)
        for i in idx:
            a=T[i]
            if a<s.contact or a>=finish or min(abs(a-major))<.014:continue
            severity=sat(hot[i]/4.21)**.96
            if u(0,1)>min(.77,.054+severity)*density[i]:continue
            p=c.spot(a)
            level=u(.06,.419)*severity*(.47+.53*space[i])
            self.buckle(a,level,p,space[i],u(0,1)<.43)
            if u(0,1)<.46:self.hollow(a,level*.49,p,space[i],freq[i],22.)
            self.dart.append((a,level))
        # Fine wrinkles travel in groups separated by elastic loading.
        # Nonlinear phase dependence comes from location and a fresh path
        # for every reflection in the deformed lacquered sheet.
        drive=gaussian_filter1d(sat(wall/16.)**.61,.0032*f0)
        rubbing=gaussian_filter1d(sat(sliding/.81)**.62,.0031*f0)
        bed=u(-1.,1.,len(T))
        bed=unit(gaussian_filter1d(bed,.031*f0))
        grit=.23+.77*sat(.5+.43*bed)**1.52
        buried=1./(1.+np.maximum(F-2590,0)/5200)**.56
        rate=(7*drive+6*rubbing+13*sat(hot/2.4))*grit
        candidates=np.flatnonzero((T>s.contact+.017)&(T<finish)&(u(0,1,len(T))<rate/f0))
        for i in candidates:
            a=T[i]+u(-.43,.43)/f0;l=space[i]
            grow=buried[i]*(.37+.63*grit[i])
            level=.132*grow*(drive[i]+.22*rubbing[i])*u(.47,1.71)
            if min(abs(a-major))<.007:level*=.35
            for m in range(rand.integers(2,7)):
                d=0 if not m else rand.exponential(.0071)
                g=level*u(.13,1.33)*np.exp(-d/.017)
                p=c.spot(a+d)
                if u(0,1)<.59:self.squeeze(a+d,.71*g,p,l)
                else:self.buckle(a+d,.82*g,p,l,False)
            if u(0,1)<.18:
                self.layer('tab')
                c.lid(a,.23*level,c.spot(a),False)
        print('Edges',len(major),len(self.dart),len(candidates))

        track=lambda x:np.interp(s.t,T,x)
        # Follow a sliding contact as a continuous stroke. Spatially
        # correlated lacquer texture is scanned at the measured slip rate,
        # coupled to the two ridges bracketing the moving contact.
        # At low speed its asperities are resolved as discrete ticks.
        wear=track(gaussian_filter1d(np.sqrt(sliding),.0021*f0))
        press=track(smooth((F-27.)/1210.))
        roll=track(gaussian_filter1d(speed,.004*f0))
        self.layer('drag')
        for side in (-1,1):
            rad=u(17.,32.)
            noise=s.noise(.87,12.)
            v=np.maximum(0.,.21+wear*(1.7-.68*press)+.0071*roll)
            duty=smooth(v-.24)*(.44+.56*smooth(.43+.35*noise))
            pos=np.cumsum(v*(.81+.21*np.tanh(noise)))
            fine=np.arange(int(pos[-1])+3)
            grain=rand.standard_normal(len(fine))
            grain+=rand.choice([1.,-1.],len(fine))*np.maximum(0,np.abs(rand.standard_normal(len(fine)))-2.38)**1.27*6.7
            skin=unit(bp(grain,612,7560))
            surface=np.interp(pos,fine,skin)
            scuff=unit(bp(surface,557,8531))
            body=unit(res(scuff,u(813,1371),u(2.6,5.6)))
            rasp=unit(res(scuff,u(1928,2714),u(3.1,7.8)))
            crumble=sat(.67+.32*s.noise(36,411))
            scratch=.19*scuff+.66*body+.31*rasp
            channel=duty*(.32+.68*crumble)*scratch*track(buried)
            s.emit(0,.0121*channel,side*rad,u(-21,21))
        # The open slot emits short puffs. Shape the broadband flutter with
        # the exact time-varying port resonance and depth. Line of sight
        # vanishes before the press reaches the last few mm.
        self.layer('breath')
        exhale=-np.gradient(gaussian_filter1d(air,.0038*f0))*f0
        puff=track(np.tanh(exhale/149.)*(.34+.66*space)*sat(read(gap)/31.))
        fluct=s.noise(213,1240)+.62*s.noise(980,4820)
        p=phase(track(freq))
        fluct+=.74*s.noise(18,151)*np.cos(p)+.61*s.noise(15,170)*np.sin(p)
        s.emit(0,.021*fluct*puff,1,8)
        # Slow sliding of ink against steel and opposing layers of foil.
        self.layer('glide')
        for x in [-23.,24.]:
            mod=(.85+.41*s.noise(4,35)+.2*s.noise(62,271)).clip(.0)
            low=.45*s.noise(543,2139)+.59*s.noise(1140,4360)
            high=s.noise(2886,11740)
            env=track((.0074*rubbing+.0048*drive)*buried*(.4+.6*grit))
            v=(.94*low+(.51+.38*track(space))*high)*env*mod
            s.emit(0,v,x,u(-24,19))
        self.layer('scratch')
        for i in np.flatnonzero((u(0,1,len(T))<rubbing*grit*9./f0)&(T>s.contact)&(T<finish)):
            a=T[i]
            span=u(.017,.074)
            r=times(span)
            roll=.6+.39*sat(s.noise(17,91,len(r)))
            f=u(1460,4770)*np.exp(.111*unit(s.noise(7,81,len(r))))
            k=phase(f)
            squeal=.3*np.cos(k)*s.noise(181,778,len(r))+.39*s.noise(812,3217,len(r))+.31*s.noise(4997,12361,len(r))
            env=np.sin(pi*r/span)**1.5
            g=u(.016,.075)*buried[i]
            x,y,z=c.spot(a)[1]
            s.emit(a,g*roll*env*squeal,x,z)


def mix(seed):
    b=Bell(seed);s=Field('can-'+str(seed),b.record)
    file=b.out/'foil.npz'
    gain=dict(foil=.542,tear=.711,curve=1.04,tab=1.049,skirt=.613,pop=.922,fixture=1.133,
              breath=.295,glide=.572,scratch=.67,drag=1.063)
    # The left-hand setup exposes a longer dry edge. Near-centred
    # compression damps the vent and couples the base to more tooling.
    if int(seed)==37:
        gain.update(curve=1.08,tear=.892,drag=.847,skirt=.75,tab=.96,pop=.841,fixture=.915)
    if int(seed)==93:
        gain.update(curve=.875,tear=.539,foil=.46,tab=.88,drag=1.19,skirt=.69,breath=.198,pop=1.1,fixture=1.314)
    gain.update(json.loads(os.getenv('DUB','{}')))
    if s.score:s.score.gain=gain
    if not os.getenv('REDUB') or not file.exists() or s.score:
        metal=Metal(s,b);metal.compose()
        np.savez(file,**{k:v.astype('f')for k,v in metal.voices.items()})
    s.direct=np.zeros((s.n,3))
    with np.load(file) as data:
        for label,v in data.items():
            print(label,'%.2f dB'%(power(v[:,0]*gain[label])))
            s.direct+=v*gain[label]
    s.direct*=smooth((s.t-s.contact+.00006)/.000103)[:,None]
    s.finish(wet=.61,ref=-16.43)
if __name__=='__main__':
    for seed in sys.argv[1:]:mix(seed)
