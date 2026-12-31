"""Contact and fracture radiation of a stack of moulded crisps.
Static approximations only for the resonances. All trigger times and local
contact quantities come from the same trajectory that drives the viewer.
"""
from voice import *
from free_hits import Flights
from steel_voice import balance,arrival,toolingLoss
from anvil import Radiator
from impacts import Pressure
from numba import njit
import wafers,stack_sound
from unpack import unpack

@njit(cache=True)
def modal(hz,weight,lag,decay,maximum):
    out=np.zeros(maximum)
    for k in range(len(hz)):
        f=hz[k]
        if f<44. or f>18750.:continue
        x=2.*np.pi*f/fs
        w=np.exp(-1./(fs*decay[k]))
        c=2.*np.cos(x)*w;b=w*w
        t=lag[k]
        v=weight[k]*np.cos(t)
        u=weight[k]*w*np.cos(t+x)
        out[0]+=v
        for i in range(1,min(maximum,round(6.83*decay[k]*fs)+1)):
            out[i]+=u
            y=u*c-b*v
            v=u;u=y
    return out

def norm1(x):
    return x/max(.00001,float(np.linalg.norm(x)))

class Charts:
    def __init__(self,seed):
        c,meta,p,b,a,load,log=wafers.load(seed)
        folder=c.folder
        self.n=n=len(p)
        self.root=folder
        self.seed=seed;self.fps=c.fps;self.info=meta
        self.mass=np.array([v['mass']for v in p])
        self.layer=np.array([v['layer']for v in p])
        self.width=np.array([v['t']for v in p])
        self.area=np.array([v['area']for v in p])
        self.normal=np.array([v['plane'][:,1] for v in p])
        self.thermal=np.array([v['porous']for v in p])
        self.links=np.array(b)
        self.pose=a
        self.tactile=np.memmap(folder/'tactile.bin',dtype='f',mode='r',shape=(len(a),n,10))
        self.snap=log[log[:,0]==0]
        self.nips=log[log[:,0]==2]
        self.hits=log[log[:,0]==1]
        self.damage=np.loadtxt(folder/'bursts.dat')
        self.grains=np.load(folder/'small-impacts.npy')
        self.m=Field(c.key,json.loads((folder/'track.json').read_text()))
        self.start=c.contact
        self.press=Pressure()
        z=np.load(folder/'modes.npz')
        self.shape=z['modes'];self.details=z['detail']
        assert len(self.shape)==len(self.damage)==len(self.snap)
        packed=unpack(c.key)[0]
        assert packed['half']==n and abs(packed['seconds']-c.t[-1])<.0001
        self.detach=packed['detached']
        self.over=np.load(folder/'skirt.npy')
        self.m.flights=Flights(self.m,self.detach)
        self.head=Radiator(meta['die']*2,9,25.31 if seed==52 else 34.68)
        self.bed=Radiator()
        toolingLoss(self.head,self.bed)
        self.burst=np.asarray(self.damage[:,1])
        self.stop=self.m.release
        self.splits=np.searchsorted(self.m.x,self.burst).clip(0,len(load)-1)
        self.ix=self.damage[:,0].astype(int)
        self.edges=self.links[self.ix]
        # Focus gain on packets associated with genuine load drops.
        heat=np.bincount(self.splits,weights=np.minimum(self.damage[:,3],1.),minlength=len(a))
        self.pressure=load[:,2]
        self.decay=np.maximum(0,gaussian_filter1d(self.pressure,4.7)-gaussian_filter1d(self.pressure,.48))
        self.flash=heat
        # Short windows with many coherent failures are louder than
        # steady crushing. Use a neighbouring time scale for the baseline
        # so the tail can still contain isolated, audible small fractures.
        local=gaussian_filter1d(heat, .0078*self.fps)
        typical=gaussian_filter1d(heat, .067*self.fps)
        ratio=(local+.019)/(typical+.019)
        self.impulse=np.clip(ratio**.73,.41,1.68)
        self.first=self.damage[:,1]-self.damage[:,2]
    def crack(self):
        m=self.m
        u=m.u
        xi=self.edges[:,0].astype(int);xj=self.edges[:,1].astype(int)
        loading=.5*(self.pose[self.splits,xi,7]+self.pose[self.splits,xj,7])
        aperture=self.layer[xi]
        buried=np.minimum(aperture,self.info['layers']-aperture-1.)
        edge=smooth((np.hypot(self.edges[:,2]/34.,self.edges[:,4]/27.)-.47)/.575)
        visibility=1.-(1.-edge)*(.96-.96*np.exp(-.483*buried))
        speed=np.sqrt(np.minimum(self.damage[:,9],7.)/(.617+self.damage[:,8]*.412))
        # Width / elastic wave speed and the very short process zone set
        # the rise time. Packet centres are staggered within a substep.
        tau=.000069*(self.edges[:,13]/5.)**.43/np.clip(speed,.64,1.76)
        tau*=u(.78,1.63,len(tau))*(1.438-.498*visibility)
        tau=np.clip(tau*float(os.getenv('RISE',1.41)),.000031,.000381)
        H=self.details
        spectral=H[:,5]/(H[:,5]+104.)
        levels=np.clip((self.damage[:,3]/.217)**.769,.037,3.984)
        release=self.damage[:,4]/np.maximum(.0001,self.damage[:,3])
        hinge=self.damage[:,5]
        freshness=(.37+.72*loading**1.9)
        # Elastic snap versus sliding finish on an already soft ligament.
        rate=(.143+.84*np.exp(-self.damage[:,2]*68.))
        gain=levels*(.36+.724*spectral)*(.133+.867*visibility**1.3)*freshness
        gain*=.65+.54*hinge+.324*(1.-release)
        gain*=.341+1.186*rate
        gain*=1.+np.minimum(1.43,self.decay[self.splits]/2.7)
        gain*=self.impulse[self.splits]**.76
        gain*=.84+.487*sat(self.decay[self.splits]/1.83)
        gain=2.925*np.tanh(gain*np.exp(.29*m.Z(len(gain)))/2.925)
        self.brittle=gain
        level=float(os.getenv('LIGHTNESS',.54))
        hollow=float(os.getenv('FOLD',1.21))
        depth=float(os.getenv('FELT',1.))
        precursor=float(os.getenv('NIP',.181))
        wave=times(.018)
        damping=float(os.getenv('DAMPING',.574))
        grain=float(os.getenv('SPALL',.661))
        chorus=float(os.getenv('TONE',.827))
        for i,e in enumerate(self.snap):
            _,t,ia,ib,x,y,z,work,w=e
            g=gain[i]
            dry=visibility[i]
            step=loading[i]
            h,amp,far=self.shape[i].astype('d').T
            t+=arrival([x,y,z])+u(-.000321,.000029)
            # Pore rupture at damage onset precedes opening. It uses a
            # smaller aperture than the final, connected flexural snap.
            if self.damage[i,2]>.00129 and precursor:
                leak=min(.824,.42*self.damage[i,7]/.245)
                knot=self.first[i]+u(-.00026,.000164)
                front=self.press.direct(tau[i]*1.242)
                m.emit(knot-19./fs,front*(precursor*leak*(.173+dry)*np.sqrt(levels[i])),x,z)
            if g<.009:continue
            h=h*step**.768*(.998+.016*u(-1,1))
            # Loaded skins are in acoustic contact. Upper bands lose energy
            # fastest through the narrow, tortuous path inside the stack.
            ray=np.exp(-np.power(h/(3214.+dry*16112.),1.32)*depth)
            hertz=self.press.modes(tau[i]*1.317,h)
            f=.654+1.44*(h/1842.)**hollow
            amp*=ray*hertz*np.sqrt(1.+.122*far)/f
            decay=np.clip(damping*(.00404/(.498+(h/1237.)**.69))*(.44+.66*dry)*(.43+.59*step)*u(.73,1.17),.000183,.0064)
            angle=.42*far+u(-.794,.794,len(h))-.21*h*tau[i]
            wv=modal(h,amp,angle,decay,len(wave))
            norm=np.linalg.norm(wv)
            body=wv/(.106+.67*norm)
            # Opposite sides of the two lips have opposite initial phase.
            polarity=1. if (int(ia)+int(ib))%2 else -1.
            body*=chorus*smooth(wave/(.000033+tau[i]*.69))
            m.emit(t,g*polarity*body,x*1.286,z*1.286)
            # Two distinct source types: a relative step in the ligament,
            # and the short pressure impulse at a newly open cell.
            b=self.press.direct(tau[i]*1.186)
            m.emit(t-20./fs,g*level*polarity*(.192+.351*dry)*b,x,z)
            if g>.065:
                m0=min(18,2+int(u(1.,3.37)*w**.68))
                dt=np.sort(m.rng.exponential(.000891,m0))
                damage=np.zeros(round(.0063*fs))
                offset=np.rint(dt*fs).astype(int)
                ok=offset<len(damage)
                np.add.at(damage,offset[ok],m.Z(m0)[ok]*np.exp(-dt[ok]*440.))
                high=bp(damage,1148,13421)
                crack=norm1(.27*high+res(high,3334.,2.)+res(high,7039.,2.84)*.51)
                m.emit(t+.00013,(.29+.228*dry)*g*level*crack,x,z)
                # The running front across a rough lip. Each new surface
                # exposes sub-millimetric pockets. Excite several families
                # in a short cascade on the forward and return wave.
                if grain>0. and g>.119:
                    count=int(u(2.,3.94)+np.sqrt(w))
                    tail=times(.014)
                    cluster=np.zeros(len(tail))
                    delay=np.sqrt(w)*u(.00038,.00187)
                    for j in range(count):
                        k=min(len(tail)-53,round(fs*delay*(-np.log(u(.023,1.)))))
                        duration=u(.00019,.00081)*min(1.63,.62+.141*w)
                        spread=int(u(4,18))
                        addr=k+np.rint(m.rng.exponential(fs*duration,spread)).astype(int)
                        strength=m.Z(spread)*np.exp(-(addr-k)/(.83*duration*fs))
                        np.add.at(cluster,addr.clip(0,len(tail)-1),strength*m.u(.451,1.38))
                    clatter=.44*res(cluster,1353*u(.78,1.34),u(1.26,2.37))
                    clatter+=.63*res(cluster,3366*u(.72,1.327),u(1.51,3.72))
                    clatter+=.31*res(cluster,6617*u(.78,1.17),u(1.21,2.693))
                    clatter+=.14*bp(cluster,966,12656)
                    width=(.474+.699*hinge[i])*(.71+.31*dry)
                    m.emit(t+.00006,grain*norm1(clatter)*g*width,x,z)

    def pores(self):
        m=self.m;u=m.u
        # Densification energy in a local 12.5 ms window, evaluated on
        # the member which has just collapsed through another 1/22 gauge.
        power=gaussian_filter1d(self.tactile[:,:,1],1.23,axis=0)
        gate=self.layer.max()
        for _,t,k,j,x,y,z,stress,thickness in self.nips:
            k=int(k)
            tick=min(len(power)-1,round(t*self.fps))
            work=power[tick,k]
            if work<.0028:continue
            outer=(np.hypot(x,z)/34.)**2
            front=np.exp(-.56*min(self.layer[k],gate-self.layer[k]))
            free=min(1.,.58*outer+.541*front)
            strain=min(1.,(1.-thickness)*1.669)
            g=np.sqrt(work)*(.191+.871*free)*(.84-.42*strain)
            g*=u(.48,1.31)*min(1.8,stress**.26)
            if g<.034:continue
            wave=times(.0056)
            q=len(wave)
            dry=np.zeros(q)
            n=int(u(3,11))
            spacing=m.rng.exponential(.00032+.000514*strain,n)
            delay=np.rint(fs*np.sort(spacing)).astype(int)
            np.add.at(dry,delay.clip(0,q-1),m.Z(n)*.87)
            scale=u(.871,1.31)*np.sqrt(1.018-strain*.53)
            tone=.62*res(dry,2361*scale,u(1.24,4.26))+.46*res(dry,5064*scale,u(1.78,4.41))
            tone+=(.139+.17*free)*res(dry,9902.*scale,2.8)
            tone=(tone+.098*bp(dry,2715,13827))*np.exp(-wave/(.00123+.00067*strain))
            m.emit(t+u(-.000341,.000029),g*norm1(tone),x,z)
    def rub(self):
        m=self.m
        # Peak plate friction and broadband dry scrape. Spatial energy
        # follows the actual sliding work on each side of the stack.
        x=self.pose[:,:,0];z=self.pose[:,:,2]
        spread=np.sqrt(x*x+z*z)
        movement=np.linalg.norm(np.gradient(self.pose[:,:,:3],axis=0),axis=2)
        slip=self.tactile[:,:,2].copy()
        slip[0]=0.
        slip=np.minimum(slip,.48)
        slip*=.31+.658*sat((spread-6.)/28.)
        slip*=smooth(movement/.037)
        for k in range(6):
            theta=k*pi/3.
            weight=sat((x*np.cos(theta)+z*np.sin(theta))/np.maximum(.1,spread)*1.86-.868)
            envelope=np.sqrt(gaussian_filter1d((slip*weight).sum(1),1.813))
            gate=np.interp(m.t,m.x,envelope)
            mod=np.maximum(.023,.93+.237*m.noise(4.,31.)+.254*m.noise(58,202.))
            grit=.16*m.noise(3898,13526)+.226*m.noise(1420,6443)+.379*m.noise(489,2489)
            grit+=.389*unit(res(m.noise(156,1861),799+237*np.cos(theta),2.51))
            grit+=.22*m.noise(131,1227)
            m.emit(0,gate*mod*grit,34*np.cos(theta),34*np.sin(theta))
        # Individual short rubs as a section drags past a rough edge.
        acc=slip*(.638+.52*(spread>27.))
        jets=np.argwhere((acc==maximum_filter1d(acc,9,axis=0))&(acc>.086))
        for k,i in jets:
            f=np.linalg.norm(self.tactile[k,i,4:7])
            duration=m.u(.0036,.019)
            v=acc[k,i]*m.u(.54,1.14)
            friction(m,k/self.fps-duration*.274,4.1*v,x[k,i],z[k,i],min(2032.,137+f*2.36),
                     duration,245,7621,.36,.71)
    def compression(self):
        # Reaction drops excite the two bolted steel interfaces. Tiny
        # pops share the pressure time but retain separate positions.
        m=self.m;u=m.u
        diff=-np.gradient(m.force)
        z=gaussian_filter1d(diff,.63)
        hits=np.flatnonzero((z>.31)&(z==maximum_filter1d(z,7)))
        for k in hits:
            t=k/m.fps
            mask=np.flatnonzero(np.abs(self.burst-t)<.012)
            if len(mask):
                x,y,z0=self.snap[mask[self.brittle[mask].argmax()],4:7]
            else:x,y,z0=0.,0.,0.
            g=min(1.3,np.sqrt(z[k]/6.8))
            if t>=m.release-.016:g*=.068
            attachment=self.head if y>m.gap[k]*.52 else self.bed
            tau=.00065+u(.0001,.00066)
            self.press.plate(m,attachment,t,g*.41,[x,y,z0],[0,1.,0],tau,True)
            m.rumble(t,g*.086,x,z0,.64)
        t=m.contact
        self.press.plate(m,self.head,t,.144,[8.,0.,-7.],[0,-1.,0],.00112,True)
        m.rumble(t,.028,0.,0.,.223)

    def drops(self,stageGain):
        m=self.m;u=m.u
        # Reject internal constraint chatter. Bound the incident velocity
        # by the approach of the material points on the two bodies over
        # preceding recorded instants, including angular velocity.
        hit=self.hits;tick=np.clip((hit[:,1]*self.fps).astype(int)-1,0,len(m.frames)-1)
        i,j=hit[:,2:4].astype(int).T
        p=hit[:,4:7]
        def speed(ids):
            q=ids.clip(0,self.n-1)
            v=self.tactile[tick,q,4:7].copy()
            v+=np.cross(self.tactile[tick,q,7:],p-self.pose[tick,q,:3])
            v[ids>=self.n]=0.
            v[ids>self.n,1]=-m.v[tick[ids>self.n]]
            return v
        incident=np.linalg.norm(speed(i)-speed(j),axis=1)
        projected=np.minimum(hit[:,7],incident+.144*hit[:,7])
        load=self.mass[i]
        smaller=j<self.n
        load[smaller]=1./(1./load[smaller]+1./self.mass[j[smaller]])
        energy=.5*np.minimum(load*projected,hit[:,8])*projected*1.e-6
        broad=sat((np.hypot(hit[:,4],hit[:,6])-13.)/27.)
        energy*=np.where(j==self.n,1.37,np.where(j>self.n,.172,.048))*(.194+.806*broad)
        q=np.flatnonzero((energy>1.61e-5)&(hit[:,1]>=m.contact))
        group={}
        for k in q:
            h=(int(i[k]),int(hit[k,1]*53))
            if h not in group or energy[k]>energy[group[h]]:group[h]=k
        cache={}
        print('recontacts',len(self.hits),len(group))
        for k in group.values():
            a=int(i[k]);b=int(j[k])
            x,y,z=p[k]
            t=hit[k,1]+arrival(p[k])
            g=min(.398,(energy[k]/.004)**.48*.267)
            if g<.003:continue
            span=np.sqrt(self.area[a])
            tau=np.clip(.000083*(span/6.)**.63*(1.+projected[k]/240.)**-.17,.000039,.000226)
            m.flights.event(a,t,stageGain)
            if a not in cache:
                # Characteristic frequency of a released plate varies
                # as thickness * sqrt(E/rho) / span^2.
                L=max(.004,np.ptp(self.links[self.links[:,0]==a,2]*.001)) if (self.links[:,0]==a).any() else .005
                L=max(L,.00134*span)
                c=self.width[a]*.001*np.sqrt(4.e8/(12.*477.*(1.-.28**2)))
                f=22.373*c/(2.*pi*L**2)
                cache[a]=u(.834,1.11)*f
            rate=cache[a]*self.pose[tick[k],a,7]
            body=1./(1.+(rate/17816.)**2)
            m.emit(t-20./fs,g*(.317+.518*body)*self.press.direct(tau),x,z)
            # Dry impacts are short and radiate little low-frequency energy.
            if b>=self.n and g>.028:
                self.press.plate(m,self.bed if b==self.n else self.head,t,.024*g,p[k],[0.,1.,0.],tau*2.,True,False)
            if rate<16438. and g>.023:
                bank=[(rate,.111,.00124),(1.718*rate,.083,.00082),(2.756*rate,.037,.000613)]
                modes(m,t,g,x,z,bank,scatter=.005,loss=u(.61,1.19))
            t2=times(.008)
            noise=m.Z(len(t2))
            noise=norm1(bp(noise,1282,13816)*np.exp(-t2/(.00119+tau)))
            m.emit(t+.000127,noise*g*(.71+body*.32),x,z)
            m.flights.end()
        for t,i,j,E,x,y,z,v in self.over:
            g=min(.24,np.sqrt(E*4571.))
            m.flights.event(int(i),t,stageGain)
            self.press.plate(m,self.bed,t,.026*g,[x,y,z],[0.,1.,0.],.000211,True,False)
            m.emit(t,g*self.press.direct(.000127),x,z)
            m.flights.end()
    def grains_on_steel(self):
        m=self.m
        if not len(self.grains):return
        for t,x,y,z,v,r,i,j,E in self.grains:
            if v<97. or E<.000000001:continue
            g=min(.073,np.sqrt(E*16371.))*(1. if j<0 else .12)
            if g<.004:continue
            tau=m.u(.000032,.000113)*(.74+.49*r)
            m.emit(t+arrival([x,y,z])-18./fs,g*self.press.direct(tau),x,z)
            if j<0 and g>.038:
                modes(m,t,.279*g,x,z,[(8318,.192,.00143),(13421,.175,.00081)],scatter=.26)
    def mix(self):
        m=self.m
        dry,stage=balance(m,self.root)
        def val(name,x):return float(os.getenv(name.upper(),x))
        stage('snap',val('snap',.692 if self.seed==52 else .849),self.crack)
        stage('pore',val('pore',.881 if self.seed==52 else .762),self.pores)
        stage('bed',val('bed',.0131),self.rub)
        stage('mount',val('mount',.69),self.compression)
        scale=val('drop',1.77)
        stage('drop',scale,lambda:self.drops(scale))
        stage('fine',val('fine',1.163),self.grains_on_steel)
        stage('curl',val('curl',.841 if self.seed==52 else .635),lambda:stack_sound.fronts(self))
        m.direct[:]=dry
        m.finish(val('wet',.461),val('ref',-18.3))
if __name__=='__main__':
    for seed in sys.argv[1:] or ['52','83']:Charts(int(seed)).mix()
