"""Original acoustic score for the two interlocking assemblies.

Excitation categories are separate. A crush increment excites bending and
rubbing. The destruction of a cohesive point creates a pair of opposing
pulses. The impulse of a free part excites its own modes and those of its
target. Times come from the contact logs, not from the display clock.
"""
from voice import *
from blocks_pack import job,results,name
from clasp_room import Pickup
from clutch_bank import Assembly,Shells,nrm
from steel_voice import arrival,toolingLoss,balance
from anvil import Radiator
from deck import Deck
from impacts import Pressure,contact_time
from free_hits import Flights

class Machine:
    def __init__(self,seed):
        from archive import job_path,BAKE
        self.folder=job_path('bricks',seed)
        self.run=run=json.loads((self.folder/'assembly.json').read_text())
        tag=run['tag']
        c=self.c=job(seed,tag)
        if 'packing' in run:c.folder=BAKE/'bricks'/str(seed)
        a,b=results(c,tag)
        rail=name(c,tag).with_suffix('.rail.npz')
        if rail.exists():
            with np.load(rail) as pack:
                b=b.copy()
                b[:,pack['idx']]=pack['pose']
                hits=pack['contacts']
        else:hits=np.fromfile(name(c,tag).with_suffix('.hits'),'d').reshape(-1,13)
        if 'packing' in run:
            from packing_voice import extend_record
            a,b,hits=extend_record(c,self.folder,run,a,b,hits)
        self.a=a;self.b=b
        self.m=m=Pickup(c,a,b)
        m.flights=Flights(m,run['detached'])
        self.hits=hits
        assert m.fps==c.fps and len(a)==len(m.x)
        self.shell=Shells(b,c.t,m.rng)
        self.stack=Assembly(b,a,c.t)
        self.head=Radiator(c.die*2.,10,16.74);self.anvil=Radiator();self.deck=Deck()
        toolingLoss(self.head,self.anvil)
        self.pulse=Pressure()
    def loaded(self,t,i,j,n,p,duration,g,shift=.0):
        m=self.m
        x,y,z=p
        k=t+arrival(p)
        w=self.stack.project(t,i,j,n,self.pulse,duration)
        v=self.shell.project(t,i,p,n,True,self.pulse,duration,shift)
        m.emit(k+.42*duration,w*g,x,z,near=.78)
        m.emit(k+.27*duration,v*g*.51,x,z,near=.91)
    def fixture(self):
        m=self.m;u=m.u
        t0=m.at('contact')
        h=self.c.h
        # The upper shoe closes on the individual crowns. The compliant
        # stack delays and broadens the pulse measured at the lower table.
        top=np.flatnonzero(self.b[0,:,1]>h-7.1)
        for j,i in enumerate(top):
            p=self.b[0,i,:3].copy()
            p[1]=h
            m.locate(t0,p,[i])
            self.loaded(t0+u(.0001,.0037),i,-1,np.array([0.,-1.,0.]),p,u(.000208,.000521),.113)
        self.pulse.plate(m,self.head,t0,.038,[0.,h,0.],[0.,1.,0.],.000361,True)
        self.pulse.plate(m,self.deck,t0+.000321,.031,[0.,0.,0.],[0.,-1.,0.],.000583,True)
        m.rasp(t0,.019,0.,0.,432.,4119.,.00643)
        m.rumble(t0,.032,0,0,.371)
        # Rapid tool unloading. Differentiate the average over recorded
        # steps, retaining both the sign and the local radiating location.
        a,b=self.a,self.b
        force=a[:,1]
        transient=force-gaussian_filter1d(force,.0062*m.fps)
        derivative=np.diff(transient,prepend=0.)
        crests,_=signal.find_peaks(abs(derivative),height=383.,distance=round(m.fps*.0097))
        previous=-1.
        for i in crests:
            t=m.x[i]
            g=np.sign(derivative[i])*min(1.31,(abs(derivative[i])/4170.)**.647)
            age=t-previous
            previous=t
            g*=(.16+.89*(1.-np.exp(-age/.087)))*u(.79,1.15)
            tau=u(.000111,.000617)
            activity=np.abs(b[i,:,15:18]-b[i-1,:,15:18]).sum(1)+.003
            x,y,z=activity@b[i,:,:3]/activity.sum()
            v=np.array([.128*np.tanh(x/19.),1.,.146*np.tanh(z/27.)])
            for part,level,height,delay,factor in [(self.head,.147,a[i,0],0.,.743),(self.anvil,-.097,0.,.000061,1.11),(self.deck,-.142,0.,.000177,1.936)]:
                self.pulse.plate(m,part,t+delay,level*g,[x,height,z],v,factor*tau,abs(g)<.18)
            m.rasp(t+.00037,g*.048,x,z,91.,1501.,.00677,.000336)
            if abs(g)>.74:m.rumble(t+.000094,.037*g,x,z,.421)
        # The underside and the piston respond at different times. Pass
        # short measured changes of load through the bed modes. Store
        # separate tails for a slowed handle instead of stretching pitch.
        kernels=[]
        for x,z in [(-28.,-8.),(17.,13.),(22.,-27.)]:
            w=self.deck.project([x],[z])[0,1]@self.deck.bank(pressed=True,step=True)
            kernels.append(nrm(bp(w,82,2381)))
        delta=np.diff(a[:,2],prepend=0.)
        diff=delta-gaussian_filter1d(delta,4.73)
        rms=np.sqrt(np.maximum(0.,uniform_filter1d(diff*diff,15)))
        for i in np.flatnonzero(abs(diff)>122.):
            peak=diff[i]/(1227.+.827*rms[i])
            x,z=b[i,np.argmax(np.linalg.norm(b[i,:,15:18],axis=1)),[0,2]]
            kernel=kernels[(x>0)+2*int(z>8.1) if x<=.0 or z<=8.1 else 1]
            m.emit(m.x[i]-.00043,kernel*(-.133*peak),x*.33,z*.51)
        p=m.trace(sat(a[:,1]/a[:,1].max()),.33)
        bed=m.noise(80,280)*.00127+m.noise(314,1437)*.000641+m.noise(1443,4761)*.00053
        jitter=.193*m.noise(8.,48.)+.367*m.noise(2.,19.)
        m.emit(0,bed*(.76+jitter)*p**.787,0,3)
    def join(self):
        # Burst density varies dramatically by loading and geometry. Share
        # a radiating aperture for simultaneous tearing on nearby studs.
        m=self.m;u=m.u
        d=self.hits[self.hits[:,1]>=4]
        arrivals=d[:,0]
        for row in d:
            t,kind,i,j,*_=row
            i,j=int(i),int(j)
            p=row[4:7];n=row[7:10]
            speed,work,peak=row[10:]
            x,y,z=p
            m.locate(t,p,[i,j])
            tear=kind==5
            t1=t+arrival(p)
            count=np.searchsorted(arrivals,t+.00117)-np.searchsorted(arrivals,t-.00117)
            attenuation=max(1.,count)**-.362
            burst=attenuation*np.sqrt(.78+.53*sat(speed/.61))
            if tear:
                g=burst*(max(.01,work)/65.)**.362
                tau=u(.000035,.000105)
                # Outer cap and two thinner webs give different strengths.
                n=nrm(n+.277*m.Z(3))
                self.loaded(t,i,j,n,p,tau,g*1.05)
                self.pulse.launch(m,t1,g*.486,tau,x,z)
                self.pulse.launch(m,t1+u(.000047,.00038),-g*.282,tau*1.361,x,z)
                m.rasp(t1+.000069,g*.127,x,z,896,12681,u(.000744,.00223),.000042)
                m.rasp(t1+.00061,g*.093,x,z,354,3811,u(.00169,.00432),.00023)
                if peak>340.:
                    self.pulse.plate(m,self.anvil,t1+.00015,.044*g,p,[.13,-1.,.177],tau*1.978,True)
            else:
                g=burst*(max(.001,work)/22.6)**.377
                tau=u(.000038,.000122)
                n=nrm(n*.35+.617*m.Z(3))
                self.loaded(t,i,j,n,p,tau,g*.794,.46)
                self.pulse.launch(m,t1,-g*.313,tau,x,z)
                m.rasp(t1,g*.067,x,z,1457,8911,u(.00046,.00121),.000053)
                # Elastic snap-back, then the cuff skims over the stud.
                m.rasp(t1+u(.00021,.00148),g*.028,x,z,541,3893,.00219,.000118)

    def folding(self):
        m=self.m;u=m.u
        n=len(m.x)
        raw=np.maximum(0.,np.diff(self.b[:,:,13:15],prepend=self.b[0:1,:,13:15],axis=0))
        pin,body=raw[:,:,1],raw[:,:,0]
        for k,scale in enumerate([body,pin]):
            for i in range(scale.shape[1]):
                # Bands of yielding propagate through the shell. Use
                # cumulative local dissipation as the point-process clock.
                cumulative=np.cumsum(scale[:,i])
                dE=896. if k==0 else 271.
                start=dE*u(.016,.196)
                while start<cumulative[-1]:
                    j=int(np.searchsorted(cumulative,start));available=scale[j,i]
                    w=self.b[j,i]
                    t=(j-1+(start-cumulative[j-1])/max(available,.000001))/m.fps
                    z,x=(u(-4.,4.),u(-4.,4.))
                    p=w[:3]+np.array([x,4.8-w[7]*.5 if k else u(-1.18,1.32),z])
                    x,y,z=p
                    m.locate(t,p,[i])
                    t0=t+arrival(p)
                    g=u(.59,1.23)*sat(.214+np.sqrt(available/dE)*.838)
                    g*=.847 if k else .667
                    duration=u(.000049,.000131) if k else u(.00009,.000276)
                    normal=nrm(m.Z(3)*[.74,1.,.74])
                    self.loaded(t,i,-1,normal,p,duration,.594*g,.72)
                    self.pulse.launch(m,t0,u(-.337,.338)*g,duration,x,z)
                    m.rasp(t0+duration*.2,g*.052,x,z,943 if k else 461,9727 if k else 6788,u(.00108,.00392),.000117)
                    # Close satellites from the edges of the yielded band.
                    if g>.158:
                        for j1 in range(m.rng.integers(1,5)):
                            offset=u(.00026,.0051)
                            self.pulse.launch(m,t0+offset,g*u(-.127,.124),u(.000064,.000211),x,z)
                    start+=dE*np.clip(m.rng.lognormal(.061,.57),.162,4.19)
            # Broadband trains of small sub-threshold wall friction
            # mixed on the same centre of dissipation.
            group=scale.reshape(n,scale.shape[1]//2,2).sum(2)
            for sub in range(3):
                energy=group[:,sub::3].sum(1)
                envelope=np.sqrt(np.maximum(0.,gaussian_filter1d(energy,.0046*m.fps))/41.)
                d=m.trace(envelope,.17)
                stress=unit(res(m.noise(119.,2947.),(736 if not k else 1517)+.73*sub,4.427))
                band=m.noise(477.,3671.)+.418*m.noise(1516.,7511.)+.474*stress
                small=m.noise(68.,723.)+band*.13
                process=(.00177*band+.00196*small)*d*(.783+m.noise(16.,73.)*.44)
                m.emit(0,process,(sub-1)*21.,(sub%2-1)*13.)
    def scatter(self):
        m=self.m;u=m.u;last={}
        d=self.hits[self.hits[:,1]<4]
        for row in d:
            t,kind,i,j=row[:4];i=int(i);j=int(j)
            p=row[4:7];n=row[7:10]
            speed,work,peak=row[10:]
            x,y,z=p
            target=(min(i,j),max(i,j))
            wait=t-last.get(target,-1.)
            last[target]=t
            airborne=1.-np.exp(-wait/.00471)
            if peak<.28 or work<.000093:continue
            g=min(1.93,(work/.237)**.291)*(.218+.782*airborne)
            if g<.048:continue
            g*=np.clip(392./max(121.,np.linalg.norm(np.array([-13.,109.,412.])-p)),.49,1.29)
            k=np.clip(round(t*m.fps),0,len(m.x)-1)
            prestress=sat(self.a[k,1]/7142.)
            loaded=prestress>.07 and x*x+z*z<self.c.die**2
            m.flights.event(i,t,.731)
            # Convert mm/ms to mm/s for the rate-dependent contact pulse.
            shear=u(.72,1.37)
            radius=(1.52 if kind==3 else 2.174 if j<0 else 1.287)*shear
            mass=.00117658 if j<0 else .0005883
            tau=contact_time(mass,radius,speed*1000.,2.39e9 if j<0 else 1.21e9)
            tau*=np.clip(.921+.206*m.Z(),.57,1.49)
            m.locate(t,p,[i,j])
            onset=t+arrival(p)
            signal=self.shell.project(t,i,p,n,loaded,self.pulse,tau)
            level=g*(.493 if loaded else .561)
            m.emit(onset+tau*.417,signal*level,x,z)
            side=-1 if n[2]<0 else 1
            self.pulse.launch(m,onset,g*.33*side,tau,x,z)
            if j>=0 and i//2!=j//2:
                partner=self.shell.project(t,j,p,-n,loaded,self.pulse,tau)
                m.emit(onset+tau*.496,partner*g*.403,x,z)
            if loaded and g>.16:
                stack=self.stack.project(t,i,j,n,self.pulse,tau)
                m.emit(onset+tau*.723,stack*g*.736,x,z)
            if j<0:
                tool=self.head if j==-2 else self.deck if y< -51. else self.anvil
                self.pulse.plate(m,tool,onset,.117*g,p,-n,tau,short=g<.214,pressed=loaded)
                if g>.187:
                    self.pulse.plate(m,self.deck,onset+.000139,.081*g,p,-n,tau+.000148,short=g<.267,pressed=True)
            if g>.082:
                m.rasp(onset+tau*.37,g*.042,x,z,814,8643,.00075+.0023*tau/.000238,.000081)
            if g>.274 and wait>.0021:
                # Surface roughness following the impact. Contact points
                # near the return lips rake longer than flat-body contacts.
                w=self.b[max(0,k-1),i]
                vel=w[15:18]+np.cross(w[18:21],p-w[:3])
                if j>=0:
                    w2=self.b[max(0,k-1),j]
                    vel-=w2[15:18]+np.cross(w2[18:21],p-w2[:3])
                rate=np.linalg.norm(vel-n*np.dot(vel,n))
                r=sat(np.sqrt(rate/.96))
                m.rasp(onset+tau*1.17,g*(.048+.057*r),x,z,441,3717,.00199+.0048*r,.000281)
        m.flights.end()
        # Last short scuffs while a released group settles onto the bed.
        b=self.b
        active=(b[:,:,12]>.5)&(b[:,:,1]<9.25)&(b[:,:,1]>-6.)&(np.linalg.norm(b[:,:,[0,2]],axis=2)<193.)
        speed=np.linalg.norm(b[:,:,[15,17]],axis=2)
        for side in [-1,1]:
            skid=sat(speed/.637)*(b[:,:,0]*side>=0)*active
            e=np.sqrt(gaussian_filter1d(np.sum(skid**2,axis=1),m.fps*.0031))
            bed=(m.noise(812,6416)*.00181+m.noise(231,927)*.00172)
            m.emit(0,bed*m.trace(e),side*53.,-19.)
    def cuffs(self):
        # Short chirps from a flexing tongue sliding off the stud. A
        # changing slip velocity and normal pressure vary each pulse.
        m=self.m;u=m.u
        for r in self.hits[self.hits[:,1]==4]:
            if r[11]<3.4 or u()>.49:continue
            t,p=r[0],r[4:7]
            x,y,z=p
            m.locate(t,p,[int(r[2]),int(r[3])])
            tau=u(.0031,.0261)
            age=times(tau)
            q=age/tau
            rise=(q-.61)*(q-.61)
            onset=t-.57*tau
            base=u(517,3043)
            rate=.933+.173*q+.106*np.sin(8.76*q+u(0.,6.28))+.046*m.noise(78,455,len(q))
            angle=phase(rate*base)
            w=np.sin(angle)*.63+.221*np.sin(angle*2.)+.077*np.cos(angle*3.)
            w+=m.noise(base*.67,base*1.55,len(q))*.71
            w*=np.sin(pi*q)**1.53*(1.-rise)*(.651+.372*m.noise(49,254,len(q)))
            g=min(1.,r[11]/18.)**.39*u(.024,.097)
            m.emit(onset+arrival(p),g*w,x,z)
    def flake(self):
        m=self.m
        paths=np.load(self.folder/'small-impacts.npy')
        for t,x,y,z,speed,r,i,body,energy in paths:
            if energy<.0000000022 or speed<193. or r<.201:continue
            p=np.array([x,y,z])
            m.locate(t,p)
            g=min(1.,(energy/.00000031)**.412)
            tau=contact_time((.00000343*r**3)*.186,r*.37,speed,2.14e9)
            t+=arrival(p)
            self.pulse.launch(m,t,g*.041,max(tau,.000027),x,z)
            if body<0:
                m.rasp(t,.0083*g,x,z,1611,14291,.000841,.000067)
    def record(self):
        m=self.m
        dry,stage=balance(m,self.folder)
        stage('base',1.26,self.fixture)
        stage('fold',1.03,self.folding)
        stage('seam',.706,self.join)
        stage('land',.731,self.scatter)
        stage('tongue',.473,self.cuffs)
        stage('swarf',1.0,self.flake)
        if 'packing' in self.run:
            from packing_voice import Scales,shearing,vents
            panels=Scales(self)
            stage('air',1.09,lambda:vents(self))
            stage('flow',1.17,lambda:shearing(self))
            stage('flanges',1.14,panels.cracks)
            stage('loose',.996,lambda:panels.landings(.996))
        m.direct[:]=dry
        m.finish(.813,-16.98)
if __name__=='__main__':
    for seed in sys.argv[1:] or ('39','52'):Machine(int(seed)).record()
