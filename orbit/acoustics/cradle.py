"""A paper sleeve crackles after a short-lived bend in the coloured core.
Damped individual beam modes, soft impact pressure, paper peel and plate
sound reconstructed from the two interacting solves. Synthetic signals."""
from baton import *
from free_hits import Flights
from steel_voice import balance,arrival,toolingLoss
from anvil import Radiator
from impacts import Pressure,contact_time
from unpack import unpack
import jacket

def peak(x):
    return x/max(.0000001,np.max(abs(x)))

class Hue:
    def __init__(self):
        c,b,n,f,e,a=jacket.source(52)
        self.c=c;self.meta=b;self.n=n;self.e=e
        folder=c.folder
        self.m=m=Field(c.key,json.loads((folder/'track.json').read_text()))
        self.press=Pressure();self.head=Radiator(b['die']*2,9,15.31);self.bed=Radiator()
        toolingLoss(self.head,self.bed)
        self.echo=np.memmap(folder/'felt.bin','f',mode='r',shape=(c.n,n,9))
        self.peel=np.loadtxt(folder/'peel.dat')
        self.forces=np.loadtxt(folder/'force.dat')
        final=np.load(folder/'synch.npz')
        self.a=final['motion']
        back=np.load(folder/'after.npz')
        self.after=back['impacts']
        self.at=back['retired']
        self.det=unpack(c.key)[0]['detached']
        assert np.max(abs(np.array(self.det)-final['windows']))<.00005
        m.flights=Flights(m,self.det)
        pieces={}
        self.tears=[]
        for kind,t,i,j,*rest in e:
            if kind not in (0,3):continue
            if int(i) in pieces:self.tears.append((t,int(i),*rest))
            else:pieces[int(i)]=(t,int(i),*rest)
        self.snap=pieces
        self.w,self.r,_=jacket.sizes(b)
        self.model=WaxMode(c,b,self.w,self.r,self.a,pieces.values())
        self.orientation=Rotation.from_quat(self.a[:,:,3:7].reshape(-1,4)).as_matrix().reshape(c.n,n,3,3)
        self.force=m.force
        self.drop=np.maximum(0.,gaussian_filter1d(m.force,4.83)-gaussian_filter1d(m.force,.47))
        self.rolling=np.maximum(0.,np.diff(self.a[:,:,12],axis=0,prepend=self.a[:1,:,12]))
    def cracks(self):
        m=self.m;u=m.u
        listened=[];modes0=[]
        force={int(row[1]):row[2:8] for row in self.forces}
        for t,i,x,y,z,E,width in self.snap.values():
            p=np.array([x,y,z])
            k=self.c.at(t)
            q=force.get(i,np.array([u(-.4,.4),1.,u(-.4,.4),0.,0.,0.]))
            q=q/max(1.e-6,np.linalg.norm(q[:3]))
            R=self.orientation[k,i]
            scale=np.clip(width/8.,.272,1.27)
            impact=(.247+.691*sat(E/74.)**.44+.181*sat(self.drop[k]/1002.)**.63)
            speed=.00017*u(.83,1.28)*scale**.72
            overlap=sum(1. for time,r in listened[-9:] if t-time<.0091 and np.linalg.norm(r-p)<34.)
            onset=t+arrival(p)
            g=impact*scale**.487/(1.+overlap*.43)
            listened.append((t,p))
            # Spatial impulse from the two newly separated ends. The
            # high-frequency modes of very short tips do not radiate in
            # band. A local, non-periodic pulse remains in their place.
            for id,side in [(i,1),(i+1,-1)]:
                bank=self.model.impulse(id,t,p,R@q[:3],speed,side,R@q[3:])
                if not bank:continue
                modes0.append(bank[0][0])
                level=.073*g*np.sqrt(2873./max(1752.,bank[0][0]))
                modes(m,onset,level,x,z,bank,attack=speed*.79,loss=u(.59,.86),scatter=.009,glide=-.023)
            self.press.launch(m,onset,.169*g,speed*1.41,x,z)
            m.rasp(onset,.103*g,x,z,417.,2515.,.00384,speed)
            m.rasp(onset,.044*g,x,z,1947.,10481.,.00146,speed*.68)
            for _ in range(m.rng.integers(3,8)):
                dt=m.rng.exponential(.0049)
                m.rasp(onset+dt,u(.005,.016)*g,x,z,u(777.,1611.),u(3471.,12411.),u(.00053,.00193),.000117)
            # Radiation through the loaded column and lower mounting plate.
            below=sat(1.-y/max(1.,m.gap[k]))
            self.press.plate(m,self.bed,onset,.011*g*below,p,[0.,1.,0.],speed*4.2,True,True)
            self.press.plate(m,self.head,onset,.014*g*(1.-below),p,[0.,1.,0.],speed*3.4,True,True)
        print('snaps',len(listened),'audible banks',len(modes0),np.round(np.percentile(modes0,[0,25,50,75,100])))
    def fibres(self):
        m=self.m;u=m.u
        # Successive positions of the tear, at the scale of the lap.
        # Integrate short groups of cellulose pulls around the active
        # circumference in order of the simulated release azimuth.
        layer=self.peel[:,2]
        for t,i,x,y,z,E,width in self.tears:
            q=self.snap[i]
            span=t-q[0]
            if not span>.0001:continue
            start=t-.613*span+arrival(q[2:5])
            points=np.sort(u(0.,pi,m.rng.integers(22,42)))
            at=(.5+.5*np.cos(points))[::-1]
            strength=np.sqrt(sat(E/381.)+.041)*sat(span/.014)**.18
            count=len(at)
            group=np.clip(.532+.372*m.noise(551,4368,count),.091,1.13)
            for j,w in enumerate(at):
                dt=.593*span*w+m.rng.exponential(.0017)
                a=start+dt
                k=self.c.at(a)
                where=np.array(q[2:5])*(1.-w)+np.array([x,y,z])*w
                where+=np.array([np.sin(points[j]),0.,np.cos(points[j])])*4.
                energy=sat(layer[k]/.119)**.31
                g=(.368+.61*energy)*group[j]*strength
                m.rasp(a,g*.032,where[0],where[2],u(645.,1874.),u(4736.,13193.),u(.00064,.00273),u(.000061,.00019))
                if j%9==3:
                    m.rasp(a,.023*g,where[0],where[2],394.,3216.,.00411,.000261)
            friction(m,start,.00385*strength,x,z,u(287.,1333.),.016+.67*span,718,7374,.397,.57)
        print('fibre releases',len(self.tears))
    def candidates(self):
        # The pre-solve contact velocities include internal spring release.
        # Bound the kinetic energy by relative, observed motion approaching
        # the collision from the previous sample of the trajectory.
        n=self.n
        hit=self.e[self.e[:,0]==1]
        c=self.c
        a=self.a
        k=(hit[:,1]*c.fps).astype(int).clip(1,c.n-1)
        i,j=hit[:,2:4].astype(int).T
        p=hit[:,4:7]
        def motion(id):
            z=id.clip(0,n-1)
            # A point on each body as seen in two orientations.
            arm=p-a[k,z,:3]
            r=self.orientation[k,z]
            d=np.einsum('kji,kj->ki',r,arm)
            previous=a[k-1,z,:3]+np.einsum('kij,kj->ki',self.orientation[k-1,z],d)
            v=(p-previous)*c.fps
            v[id>=n]=0.
            v[id>n,1]=-self.m.v[k[id>n]]
            return v
        rel=motion(i)-motion(j)
        target=np.linalg.norm(rel,axis=1)
        target[j>=n]=np.abs(rel[j>=n,1])
        speed=np.minimum(hit[:,7],1.34*target)
        edge=np.hypot(p[:,0],p[:,2])
        ok=(speed>82.)&(hit[:,1]>c.contact)&(k<self.at[i])
        ok&=(j>=n)|(k<self.at[j.clip(0,n-1)])
        # Do not double-trigger an impact between sections that still
        # form one rod or as a rod is being pressure-flattened in place.
        items=[]
        for h in np.flatnonzero(ok):
            t=hit[h,1];b=int(i[h]);other=int(j[h]);s=speed[h]
            group=self.model.interval(b,t)
            load=sum(self.model.mass[group])
            board=other>=n
            if not board:
                if group.start<=other<group.stop:continue
                q=self.model.interval(other,t)
                second=sum(self.model.mass[q])
                load=load*second/(load+second)
            E=.5*load*(s*.001)**2
            sc=.27+.73*sat((edge[h]-14.)/43.)
            E*=sc*(.206 if not board else 1. if other==n else .214)
            if E<.0000024:continue
            if board:
                normal=np.array([0.,1.,0.])
            else:normal=norm(rel[h])
            items.append((E,b,other,t,p[h],load,s,normal,group.start))
        for t,i,j,E,x,y,z,v in self.after:
            if v<49:continue
            b=int(i)
            group=self.model.interval(b,t)
            load=sum(self.model.mass[group])
            e=.5*load*(v*.001)**2
            items.append((e,b,n,t,np.array([x,y,z]),load,v,np.array([0.,1.,0.]),group.start))
        selected=[]
        for item in sorted(items,key=lambda e:-e[0]):
            E,i,j,t,p,load,v,normal,g=item
            if any(abs(t-w[3])<.012 and (g==w[-1] or np.linalg.norm(p-w[4])<12.) for w in selected):continue
            selected.append(item)
        print('impacts',len(items),'isolated',len(selected),'energy',np.percentile([v[0] for v in selected],[5,50,85,100]))
        return sorted(selected,key=lambda e:e[3])
    def covered(self,i,t,p):
        # A landing on a paper lap takes longer to load the metal than
        # wax at the end of the same rod. Locate it in the original sheet.
        m=self.model
        k=self.c.at(t)
        rod=self.meta['rods'][m.label[i]]
        u=i-rod['first']
        center=.5*sum(rod['edges'][u:u+2])
        x,y,z=(self.orientation[k,i].T@(p-self.a[k,i,:3]))
        a,b,c,d=self.a[k,i,7:11]
        s=(a*c-d*d)*self.r[i]
        rho=np.hypot(c*x-d*z,a*z-d*x)/s
        h=center+y/b
        edge=min(h-8.81,rod['length']-12.9-h)
        return smooth((edge+.091)/1.37)*smooth((rho-.661)/.28)*(.77+.23*np.exp(-self.a[k,i,11]))
    def fall(self,level):
        m=self.m;u=m.u
        for E,i,j,t,p,load,v,normal,leader in self.candidates():
            tp=t+arrival(p)
            x,y,z=p
            board=j>=self.n
            wrap=self.covered(i,t,p)
            if not board:wrap=max(wrap,self.covered(j,t,p))
            h=contact_time(load,self.r[i],v,(1.94e8 if board else 1.04e8))*(1.+.468*wrap)
            tau=np.clip(h*u(.87,1.18),.000186,.001012)
            g=.407*(1.-np.exp(-(E/.00086)**.586))*(1.-.326*wrap)
            if g<.01:continue
            if i in m.flights.windows:m.flights.event(i,tp,level)
            elif j in m.flights.windows:m.flights.event(j,tp,level)
            self.press.launch(m,tp,.473*g,tau*1.13,x,z)
            model=self.model.impulse(i,t,p,normal,.538*tau)
            if model:
                pitch=model[0][0]
                lim=1./(1.+(pitch/5322.)**2)
                modes(m,tp,.219*g*lim,x,z,model,attack=.548*tau,loss=u(.372,.884),scatter=.009)
            m.rasp(tp,.116*g,x,z,361.,u(1851.,3471.),u(.00274,.0056),.000164)
            m.rasp(tp,.046*g,x,z,2117.,8517.,.00196)
            if board:
                tool=self.head if j>self.n else self.bed
                self.press.plate(m,tool,tp,.139*g,p,[0.,1.,0.],tau,True,y>2.)
                if g>.144:
                    m.rumble(tp,.081*g,x,z,.524)
            if wrap>.41 and g>.024:
                m.rasp(tp,.037*wrap*g,x,z,671.,4721.,.00523,.000339)
                friction(m,tp+.0019,.021*g*wrap,x,z,u(596.,1241.),u(.012,.053),328.,3541.,.791,.331)
            if v>248. and g>.042:
                friction(m,tp+tau,.018*g,x,z,u(581.,1418.),u(.007,.039),474.,5112.,.484,.471)
            m.flights.end()
    def rack(self):
        m=self.m;u=m.u
        # Integrate a force-controlled short recoil on the mounts instead
        # of a second full-strength impact for each failure at the tool.
        F=m.force
        w=self.c.fps
        smoothF=gaussian_filter1d(F,.884)
        y=np.abs(smoothF-gaussian_filter1d(F,.037*w))
        peaks=signal.find_peaks(y,height=91.,distance=.057*w)[0]
        for k in peaks:
            onset=self.c.t[k]
            g=.087*sat(y[k]/2382.)**.61
            if onset>m.release+.06:g*=.36
            x,z=u(-38.,38.,2)
            m.rumble(onset,.219*g,x,z,.767)
            self.press.plate(m,self.head,onset,.097*g,[x,0.,z],[0.,1.,0.],u(.00053,.00181),True)
            m.rasp(onset,.286*g,x,z,118.,1407.,.01491,.00117)
        p=self.a[self.c.at(m.contact),:,:3]
        x,y,z=p[np.argmax(p[:,1])]
        self.press.plate(m,self.head,m.contact,.014,[x,y,z],[0.,1.,0.],.000847,True)
        m.rumble(m.contact,.047,x,z,.679)
        m.rasp(m.contact,.019,x,z,412.,3218.,.0051,.00049)
    def knead(self):
        m=self.m;u=m.u
        yieldPower=self.rolling
        fromBed=self.echo[:,:,0].astype(float)
        fromBed[np.arange(self.c.n)[:,None]>=self.at]=0
        # Spatial groups drive slow sliding and crunches on the surface.
        # Short elements at the conical noses have lower modal mass.
        for j,rod in enumerate(self.meta['rods']):
            i=rod['first']
            sl=slice(i,i+len(rod['edges'])-1)
            x,y,z=self.a[self.c.at(m.contact),i,:3]
            work=np.sum(yieldPower[:,sl],axis=1)
            slip=np.sum(fromBed[:,sl],axis=1)
            s=m.trace(sat(slip/7.64),1.726)**.812
            r=m.trace(sat(work/37.),1.39)**.621
            rough=sat(1.246*m.noise(2.,19.)+.012)**1.16
            breath=m.noise(133.,797.)+.521*m.noise(778.,2934.)
            groove=.73*m.noise(911.,4617.)+.51*m.noise(4117.,8314.)
            sig=(.013*breath*r+.0064*groove*s)*rough
            m.emit(0,sig*(.85+.297*m.noise(26.,159.)),x,z)
            window=sat(np.maximum(work,0.)/28.)
            ix=signal.find_peaks(window+.137*self.m.u(size=len(work))*window,height=.153,distance=17)[0]
            for k in ix:
                if u()>.423:continue
                b=np.argmax(yieldPower[k,sl])+i
                cx,cy,cz=self.a[k,b,:3]
                t=self.c.t[k]+u(-.003,.007)
                friction(m,t,.0062*window[k]**.628,cx,cz,u(172.,821.),u(.033,.096),247.,u(1804.,3777.),.613,.327)
    def sigh(self):
        # Tiny paper slips pick up the long, unresolved curve of sheet
        # tension. Only emit the part changing faster than 25 Hz.
        e=self.peel[:,1];m=self.m
        g=abs(e-gaussian_filter1d(e,.023*self.c.fps))
        band=sat(m.trace(g/max(np.percentile(g,97.2),.00001),1.21))
        fold=sat(m.trace(np.maximum(0,self.peel[:,2]-.0029)/.063,1.67))
        press=sat(self.force/1716.)
        active=m.trace(press,.66)
        for x in [-17.,22.]:
            texture=m.noise(476.,2785.)+.418*m.noise(2816.,9147.)
            w=.543*m.noise(31.,114.)+.721*m.noise(7.,24.)
            m.emit(0,.0168*texture*band**.731*(.23+.61*active+.81*fold)*np.clip(w,.025,1.),x,15.)
    def knuckles(self):
        # A long protruding crayon fails with a short, dry, paired knock.
        # The wax drops load before the wrapper parts. The sound of a
        # folded wrapper hitting its core follows the local peel clock.
        m=self.m;u=m.u
        used=[]
        for t,i,x,y,z,E,width in sorted(self.snap.values()):
            p=np.array([x,y,z])
            dt=min([t-w for w,r in used if np.linalg.norm(p-r)<24]+[.052])
            if dt<.014 or E<4.5:continue
            used.append((t,p))
            k=self.c.at(t)
            bare=1.-self.covered(i,t,p)
            g=(.064+.144*sat(E/74.)**.47)*(.613+.43*bare)*sat(dt/.041)**.31
            f=u(.802,1.197)*(1.35-.45*sat(width/8.))
            onset=t+arrival(p)
            modes(m,onset,g,x,z,[(616,.396,.00316),(1482,.373,.00181),(2913,.142,.00139)],
                  loss=u(.63,1.17),rate=f,glide=-.09)
            m.rasp(onset+.00052,.491*g,x,z,198.,1276.,.00379,.000218)
            m.rasp(onset+u(.0027,.0089),.213*g,x,z,377.,2702.,.00216,.000184)
        print('wax hinges',len(used))
        for t,i,x,y,z,E,width in self.tears:
            gap=t-self.snap[i][0]
            if gap<.015:continue
            g=u(.013,.047)*sat(E/153.)**.34
            m.rasp(t+.00048,g,x,z,u(312.,661.),u(2041.,4384.),.00272,.000193)
            friction(m,t-u(.004,.009),g*.14,x,z,u(328.,1341.),u(.011,.032),627.,8139.,.361,.46)
    def mix(self):
        m=self.m
        dry,stage=balance(m,self.c.folder)
        def val(name,x):return float(os.getenv(name.upper(),x))
        stage('snap',val('snap',.698),self.cracks)
        stage('paper',val('paper',.627),self.fibres)
        g=val('drop',3.17)
        stage('drop',g,lambda:self.fall(g))
        stage('rack',val('rack',1.293),self.rack)
        stage('sigh',val('sigh',1.146),self.sigh)
        stage('flow',val('flow',.237),self.knead)
        stage('hinge',val('hinge',.821),self.knuckles)
        m.direct[:]=dry
        m.finish(val('wet',.605),val('ref',-19.21))
if __name__=='__main__':Hue().mix()
