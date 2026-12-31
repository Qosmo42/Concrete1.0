"""Pressure transfer for a soft cross-laid wax billet, with a rotary die.
Each stick drives local friction, each stellate fissure excites a short set
of damped flexural modes. All sources here and in the drive are synthetic."""
from voice import *
from steel_voice import balance,arrival,toolingLoss
from anvil import Radiator
from pastel import source

def level(a,q=.982):
    return np.clip(a/max(np.quantile(a,q),1.e-12),0,2)
def one(x):
    return x/max(.0000001,np.max(abs(x)))
class Colour:
    def __init__(self,name):
        c,d,rest,f,H,skin=source(name)
        self.m=m=Field(c.key,json.loads((c.folder/'track.json').read_text()))
        self.c=c;self.d=d;self.H=H;self.a=skin
        self.hz=c.fps*d['sub']
        path=c.folder/'excite.bin'
        if path.exists():
            self.z=np.fromfile(path,dtype='f').astype(float).reshape(-1,d['count'],7)
        else:
            self.z=np.loadtxt(c.folder/'patches.dat').reshape(len(H),d['count'],8)[1:,:,1:]
            self.hz=c.fps
        self.t=c.contact+(np.arange(len(self.z))+.5)/self.hz
        self.plate=Radiator();self.die=Radiator(d['rad']*2,9,21.63)
        toolingLoss(self.plate,self.die)
        self.load=m.trace(m.force/np.max(m.force),.777)
        self.propel=m.trace(delta(d['angle'])*c.fps,.92)
        self.rng=m.rng
        self.centre=skin[:,:,:,:3].mean(2)

        self.frames=c.t[np.minimum(d['end'],d['begin']+np.arange(len(skin))*d['sample'])]
        self.x=self.z[:,:,0:2]
        self.mobile=np.maximum(0,self.z[:,:,2:5])
        # Keep transient information in the solver tap while removing the
        # sample-and-hold buzz of the internal drive's velocity updates.
        self.active=smooth(1.-(m.t-m.release-.039)/.191)
        self.strain=level(gaussian_filter1d(self.mobile[:,:,0],self.hz*.004,axis=0))
        self.contact=level(gaussian_filter1d(self.mobile[:,:,1],self.hz*.006,axis=0))
        self.abrasion=level(gaussian_filter1d(self.mobile[:,:,2],self.hz*.003,axis=0))
        print('control',self.hz,'Hz',self.mobile.shape,np.round(self.mobile.max((0,1)),2))
    def energy(self,j):
        t=self.t
        m=self.m
        def fill(w):return np.interp(m.t,t,w,left=0,right=0)*self.active
        a=fill(self.strain[:,j])**.53
        b=fill(self.contact[:,j])**.512
        r=fill(self.abrasion[:,j])**.553
        return a,b,r
    def location(self,j,t):
        s=self.frames;Q=self.centre[:,j]
        return tuple(np.interp(t,s,Q[:,k]) for k in (0,2))
    def body(self):
        # Dry oil pastel has a short, low-q resonance, changing from a
        # straight beam to a locally supported tab as the rods flatten.
        m=self.m;u=m.u;z=self.z
        events=[]
        for j in range(self.d['count']):
            head=self.a[:,j,0,:3];tail=self.a[:,j,-self.d['cap'],:3]
            length=np.linalg.norm(tail-head,axis=1)
            # Centroid accelerations and local jumps in plastic power.
            a=np.interp(self.t,self.frames,np.linalg.norm(np.gradient(np.gradient(self.centre[:,j],axis=0),axis=0),axis=1))
            p=self.strain[:,j];b=self.abrasion[:,j];C=self.contact[:,j]
            t=self.t
            rate=np.abs(p-gaussian_filter1d(p,.022*self.hz))
            burst=np.abs(b-gaussian_filter1d(b,.014*self.hz))
            e=level(.44*rate+.138*burst+.32*level(a)*p+.132*C*rate)
            e=np.sqrt(e)*np.clip(1.12-.38*sat((t-2.4)/1.17),.65,1.12)
            e*=smooth(1.-(t-m.release-.004)/.057)
            # Irregular gaps between local granulation events.
            wave=(.19+.81*sat(e))*np.clip(.63+.44*m.noise(12,95,len(e)),.012,1.45)
            peaks=signal.find_peaks(wave,distance=int(.075*self.hz),height=.49)[0]
            for k in peaks:
                if p[k]<.017 or u()>.051+.367*min(.94,e[k]**2):continue
                t0=t[k]
                x,y=self.x[k,j]
                if x==0 and y==0:x,y=self.location(j,t0)
                h=abs(p[k]-b[k])
                strength=(.093+e[k]**.717)*u(.39,1.1)
                events.append((t0,strength,j,x,y,np.interp(t0,self.frames,length),p[k],b[k]))
        # Position-dependent masking of adjacent fragments.
        events.sort(key=lambda e:-e[1])
        selected=[]
        for row in events:
            t,g,j,x,z,L,p,b=row
            if any((abs(t-v)<.079 and np.hypot(a-x,c-z)<57 or abs(t-v)<.017) for v,a,c in selected):continue
            selected.append((t,x,z))
            if p<.008:continue
            g=.833*g**.96*(.692+.231*p)*(.571+.429*sat((m.release-t)/.163))
            span=L*u(.571,1.104)
            # Flexural waves in the longest free piece plus a short
            # irregular initial separation. Pressure damps the partials.
            f=3.56*.00223*153./max(.00023,(span*.001)**2)
            f=np.clip(f*u(.691,1.136),162.,1249.)
            modes(m,t,.141*g,x,z,[(f,.32,.00521),(f*2.719,.219,.0029),(f*5.08,.128,.00168),
                  (f*8.24,.082,.00121)],attack=.000417,loss=u(.691,1.12),glide=u(-.27,-.067))
            m.rasp(t,.047*g,x,z,181.,1721.,.00521,.000351)
            m.rasp(t,.018*g,x,z,1287.,5714.,.00226,.000213)
            for k in range(m.rng.integers(3,9)):
                dt=m.rng.exponential(.01737)
                m.rasp(t+dt,u(.0034,.0148)*g,x,z,u(479,1146),u(3813,10123),u(.00104,.0031),.00012)
            # The flaked binder drags over a neighbouring rough surface as
            # a group, then uncouples. Length in the sliding direction
            # lengthens the softer sound at each rupture.
            t0=t-u(.006,.031)
            friction(m,t0,.0084*g,x,z,u(184.,735.),u(.038,.097),low=205,high=u(1521,3384),rough=.43,sharp=.36)
        print('damped flaws',len(selected))

    def sliding(self):
        m=self.m;u=m.u
        # Integrate the local motion over a fixed, irregular population of
        # asperities. A nearly stationary contact emits no steady hiss.
        for j in range(self.d['count']):
            yield0,abrade,rub=self.energy(j)
            move=np.hypot(*np.gradient(self.centre[:,j,[0,2]].T,axis=1))
            speed=np.interp(m.t,self.frames,move)*(self.c.fps/self.d['sample'])
            v=np.clip(.86*speed+6.2*rub+19*abrade,0.,75.)
            f=v*u(32.,112.)
            thickness=u(.41,1.61)
            a=(yield0*.72+rub*.34)*sat(v/5)**.517
            a*=np.clip(.752+.516*m.noise(3,56)+.157*m.noise(95,521),.011,1.841)
            t=phase(f*(1.+np.clip(.239*m.noise(2,151),-.68,.81)))
            excitation=np.flatnonzero(np.diff(np.floor(t/(2*pi)))>0)
            noise=np.zeros(m.n)
            noise[excitation+1]=np.minimum(5.,m.rng.exponential(size=len(excitation)))
            noise[excitation+1]*=u(.42,1.18,len(excitation))*m.rng.choice([-1,1],len(excitation))
            crackle=unit(bp(noise,184.*thickness,2845.*thickness))
            rasp=unit(bp(noise,1316.,8619.))
            scrape=unit(res(crackle,u(732.,2534.),u(1.66,3.62)))
            wave=(.83*crackle+.31*scrape+.083*rasp)*a
            vel=.014*sat(abrade)**.69
            dry=m.noise(317.,3278.)*.81+m.noise(1998.,6234.)*.389
            w=.01*wave+vel*dry*np.clip(.61+.323*m.noise(37.,227.),.12,1.13)
            w*=sat(1.91*m.noise(3.,11.)-.314)**1.37
            w=bp(w,127.,4413.)
            # A moving dipole is reconstructed from consecutive short
            # Hann-overlapped microphone positions.
            for start in range(round(fs*m.contact),m.n,round(.154*fs)):
                end=min(m.n,start+round(fs*.308))
                l=np.arange(end-start)/(fs*.308)
                x,z=self.location(j,(start+end)*.5/fs)
                clip=w[start:end]*np.sin(pi*l)**2
                if np.max(abs(clip))>.0001:m.emit(start/fs,clip,x,z,near=.894)
    def squeak(self):
        m=self.m;u=m.u
        # A few short stick-slip reversals of a burnished stick. Coupling
        # into the tool varies with the measured radial slip envelope.
        t=self.t
        f=gaussian_filter1d(self.contact,.016*self.hz,axis=0)
        found=[]
        for j in range(self.d['count']):
            local=(f[:,j]*.71+.29*self.abrasion[:,j])*(.236+.764*sat(self.strain[:,j]))
            fast=(local-gaussian_filter1d(local,.044*self.hz))/(.67+gaussian_filter1d(local,.104*self.hz))
            for i in signal.find_peaks(fast,height=.007,distance=.086*self.hz)[0]:
                if t[i]<m.release-.108:found.append((fast[i],j,i))
        used=[]
        for strength,j,i in sorted(found,reverse=True):
            ts=t[i]
            if min([abs(q-ts) for q in used]+[8.])<.168:continue
            used.append(ts)
            span=u(.071,.169)
            vec=times(span)
            x,z=self.location(j,ts)
            v=np.interp(ts+vec-span*.21,t,.73*f[:,j]+.319*self.abrasion[:,j])
            load=np.interp(ts+vec-span*.21,m.t,self.load)
            freq=u(148.,449.)*(.77+.291*load+.218*v+.137*np.sin(pi*vec/span)+.126*m.noise(9,92,len(vec)))
            cycle=phase(freq)
            pulse=np.maximum(0.,np.sin(cycle+.677*np.sin(cycle-.87)))**2.84
            carrier=unit(bp(pulse,119.,2782.))+.913*m.noise(161.,1547.,len(vec))
            gain=(.0123+.0062*u())*sat(strength/.117)**.35
            y=carrier*np.sin(pi*vec/span)**1.08*sat(v*2.)**.41
            m.emit(ts-span*.21,gain*y,x,z)
            if len(used)>=9:break
    def plate_sound(self):
        m=self.m;u=m.u
        # Ring-up is local to a millimetre-scale contact patch. Use just
        # the rapidly changing force left after the quasi-static loading.
        for column,tool in [(5,self.die),(6,self.plate)]:
            q=self.z[:,:,column]
            # Contact of the rods is coherent at the wavelength of steel.
            # Summation before picking extrema cancels mere redistribution
            # between sticks and keeps the press release to one excitation.
            high=gaussian_filter1d(q,.0024*self.hz,axis=0)-gaussian_filter1d(q,.0196*self.hz,axis=0)
            drive=np.abs(high.sum(1))+.25*np.linalg.norm(high,axis=1)
            drive*=sat(q.sum(1)/73.)*sat((m.release+.059-self.t)/.126)
            peaks=signal.find_peaks(drive,height=max(.57,np.quantile(drive,.962)),distance=.091*self.hz)[0]
            for i in peaks:
                ts=self.t[i]
                if ts>m.release+.051:continue
                x,z=np.average([self.location(j,ts) for j in range(q.shape[1])],axis=0,weights=abs(high[i]))
                energy=sat(drive[i]/278.)**.572
                y=tool.render(x,z,pressed=True,short=True)
                y=one(gaussian_filter1d(y,u(7.72,14.2)))
                m.emit(ts,.044*energy*y,x,z,near=.771)
                if energy>.53 and u()<.21:m.rumble(ts,.086*energy,x,z,.32)
        m.rumble(m.contact,.098,0,0,.522)
        modes(m,m.contact,.041,0,0,[(174,.374,.029),(387,.317,.022),(614,.136,.017),(1437,.082,.009)])
        # Reaction torque excites the guide and thrust bearing. Small
        # eccentricity produces short, pressure-dependent clacks.
        spin=self.d.get('angle',np.zeros_like(m.x))
        torque=m.read('torque')
        for at in np.arange(u(.031,.058),spin[-1],2*pi/47):
            k=np.searchsorted(spin,at)
            t=m.x[k]-(spin[k]-at)/max(.001,spin[k]-spin[k-1])/m.fps
            g=.032*sat(abs(torque[k])*.09)**.37
            x=31.*np.sin(at*2+1);z=31.*np.cos(at*2+1)
            # Damped steel guide receiving some of the rotary load.
            t+=u(-.008,.009)
            m.rasp(t,.627*g,x,z,275.,3249.,.0084,.00119)
            modes(m,t,.91*g,x,z,[(287,.331,.018),(736,.179,.017),(1699,.197,.014),
                  (2637,.095,.007)],attack=.00117,scatter=.044,glide=-.019)
    def drag(self):
        # A loaded patch winds up, then releases in a train of shortening
        # and lengthening stick-slip intervals as wax is transferred.
        m=self.m;u=m.u
        pairs=level(self.strain**.71*(.18+self.contact*.44+self.abrasion*.69))
        peaks=[]
        for j in range(pairs.shape[1]):
            load=gaussian_filter1d(pairs[:,j],.043*self.hz)
            strength=(load-gaussian_filter1d(load,.206*self.hz)*.567)/(.147+load)**.746
            i=signal.find_peaks(strength,height=.029,distance=.23*self.hz)[0]
            for k in i:
                if self.t[k]>m.release-.114:continue
                peaks.append((strength[k]*u(.51,1.43),k,j))
        emitted=[]
        for strength,k,j in sorted(peaks,reverse=True):
            ts=self.t[k]
            if any(abs(ts-t)<.227 for t in emitted):continue
            if strength<.18:continue
            emitted.append(ts)
            length=u(.049,.149);x,z=self.location(j,ts)
            q=times(length)
            start=ts-u(.23,.64)*length
            stress=np.interp(start+q,self.t,pairs[:,j])
            f=u(84.,229.)*np.clip(.688+.291*stress+u(-.3,.41)*q/length+.151*m.noise(4.,49.,len(q)),.26,1.26)
            n=np.floor(phase(f)/(2*pi))
            loc=np.flatnonzero(np.diff(n)>0)
            drive=np.zeros_like(q)
            drive[loc]=u(.39,1.24,len(loc))**1.3
            drive[loc]*=np.clip(1.+.439*m.noise(5,67,len(q))[loc],.072,1.23)
            # Overlap local modes and fine grit reducing their coherence.
            carrier=unit(bp(drive,126.,u(2440.,4310.)))
            low=unit(res(carrier,u(314.,679.),u(2.76,6.74)))
            high=unit(res(carrier,u(1186.,1859.),u(1.62,4.39)))
            other=m.noise(269.,2303.,len(q))
            sig=bp(.187*carrier+.493*low+.192*high+.385*other,127,3362)
            envelope=np.sin(pi*q/length)**u(.684,1.48)*(.046+1.02*sat(stress)**.47)
            level0=.0166*sat(strength/.429)**.33
            rough=gaussian_filter1d(sig,3.7)*level0*envelope
            m.emit(start,.0159*np.tanh(rough/.0159),x,z,near=.83)
        print('draws',len(emitted))
    def powder(self):
        # Short-lived comminution close to an existing split. Coupled to
        # the dissipated work per unit surface, so no residual bed of hiss.
        m=self.m;u=m.u
        for j in range(self.d['count']):
            p=self.strain[:,j]**.72*self.abrasion[:,j]**.38
            x=np.interp(m.t,self.t,p,left=0.,right=0.)*self.active
            x=sat(x)*sat(.726*m.noise(2.,11.)-.292)**1.269
            a=np.flatnonzero(u(size=m.n)<.0182*x)
            for k in a:
                ts=k/fs
                x0,z0=self.location(j,ts)
                u0=u()**1.627
                m.rasp(ts,.0097*(.134+u0**.718)*x[k]**.26,x0,z0,u(1097.,2348.),u(5036.,9691.),u(.00047,.00288),.000119)
    def bulk(self):
        m=self.m
        p=m.trace('wax')
        drive=level(np.maximum(p,0.))**.518
        load=sat(self.load)
        frac=np.clip(.692+.296*m.noise(4,41)+.21*m.noise(61,313),.173,1.26)
        base=(.58*m.noise(91,318)+.29*m.noise(331,919)+.42*unit(res(m.noise(42,477),173.,5.31)))
        rubbing=drive*frac*(.73+.325*load)*base
        energy=sat(self.propel*1.631)**.5
        rumble=.617*m.noise(128,664)+.14*m.noise(444,2301)
        m.emit(0,.046*rubbing+.013*rumble*energy,-6,11)
    def strands(self):
        # Sliding tracks printed into the steel. Gather neighbouring
        # tangential stress drops by position, separate their short
        # attacks and taper the tiny tails of wax after the load eases.
        m=self.m;u=m.u
        peaks=[]
        for j in range(self.d['count']):
            flux=self.abrasion[:,j]**.64*self.contact[:,j]**.39
            torque=gaussian_filter1d(flux,.0065*self.hz)
            fall=torque-gaussian_filter1d(torque,.095*self.hz)
            fall=level(np.maximum(0.,fall))**.83*sat(torque*4.8)**.41
            for k in signal.find_peaks(fall,distance=.042*self.hz,height=.017)[0]:
                if self.t[k]>m.release-.066:continue
                x,z=self.location(j,self.t[k])
                exposed=sat((np.hypot(x,z)-7.)/43.)
                peaks.append((fall[k]*(.421+.71*exposed),self.t[k],x,z))
        groups=[]
        for score,t,x,z in sorted(peaks,reverse=True):
            if any(abs(t-s)<.016 or (abs(t-s)<.091 and np.hypot(x-a,z-b)<33.) for s,a,b in groups):continue
            groups.append((t,x,z))
            g=(.00164+.0118*sat(score/.673)**.67)*u(.466,1.31)
            dur=u(.021,.082)
            base=u(171.,697.)
            p=times(dur)
            # An irregular stick/slip train of locally polishing pigment.
            phase0=np.cumsum(base*(1.+u(-.41,.713)*p/dur+.167*m.noise(11,117,len(p))))/fs
            peaks0=np.flatnonzero(np.diff(np.floor(phase0))>0)
            train=np.zeros_like(p)
            train[peaks0]=u(.207,.876,len(peaks0))
            low=unit(res(train,u(428.,883.),2.59))
            high=unit(res(train,u(1206.,2411.),2.16))
            body=.49*low+.286*high+.251*m.noise(712.,4611.,len(p))
            env=np.sin(pi*p/dur)**1.41*sat(.69+.447*m.noise(31,147,len(p)))
            m.emit(t-dur*.56,g*body*env,x*1.3,z)
            m.rasp(t,g*1.2,x,z,211,1834,u(.00193,.0042),.00032)
            if len(groups)==38:break
        # As pressure is released the thin paint film parts over the
        # final set of compression patches. No sticking during free return.
        a0=np.searchsorted(self.t,m.release)
        a1=np.searchsorted(self.t,m.release+.08)
        load=np.maximum(0,self.z[a0-1:a1,:,5])
        weight=np.maximum(0,-np.diff(load,axis=0))
        if np.sum(weight)>1.e-6:
            cells=np.argsort(weight.ravel())[::-1]
            rods=set()
            for key in cells:
                row,j=np.unravel_index(key,weight.shape)
                if weight[row,j]<.09*weight.max() or len(rods)>=9:break
                if j in rods:continue
                rods.add(j)
                t=self.t[a0+row]+u(.0001,.0057)
                x,z=self.location(j,t)
                g=.0283*np.sqrt(weight[row,j]/weight.max())
                m.rasp(t,g,x,z,u(319,618),u(1986,4317),u(.0022,.0054),.00027)
                m.rasp(t+u(.0012,.0043),.39*g,x,z,822.,6217.,.00231,.00019)
            print('releasing patches',len(rods))
        print('tack and slip',len(groups))
    def mix(self):
        m=self.m
        out,stage=balance(m,self.c.folder)
        def val(k,v):return float(os.getenv(k.upper(),v))
        stage('chips',val('chips',.274),self.body)
        stage('shear',val('shear',.107),self.sliding)
        stage('slip',val('slip',.638),self.squeak)
        stage('drag',val('drag',1.517),self.drag)
        stage('plate',val('plate',.627),self.plate_sound)
        stage('powder',val('powder',.437),self.powder)
        stage('bulk',val('bulk',.107),self.bulk)
        stage('tack',val('tack',.83),self.strands)
        m.direct[:]=out
        m.finish(val('wet',.621),val('ref',-24.74))
if __name__=='__main__':
    for s in sys.argv[1:]:Colour(s).mix()
