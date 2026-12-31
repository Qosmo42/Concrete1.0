"""Upsetting stamped disks. Sound comes from the coupled, loaded pile.

A single small coin's first free bending partial is near or above the
bandwidth of a close mic. Most of the audible chatter is normal and rocking
motion at the interfaces. This reduced model uses two degrees of freedom
per layer, six independent rim contacts, split raised edges, material
masses and the eccentricity from the motion data. Stiffness, losses and
radiation weights are estimates for sound design.
"""
from voice import *
from unpack import unpack
from aluminium import loud,wave
from anvil import Radiator
from impacts import Pressure
from scipy.linalg import eigh
from scipy.ndimage import gaussian_filter1d as blur

rho=np.array([2695.,8940.,8550.])
young=np.array([69.,111.,96.])

class Stack:
    def __init__(self,info,s,m):
        self.s=s
        self.n=n=len(info)
        self.rim=np.array([q['rim'] for q in info])
        self.kind=k=np.array([q['mat'] for q in info])
        self.reeds=np.array([q['n'] for q in info])
        self.nick=m.u(.84,1.16,(n+1,6))
        self.edge=m.u(-pi,pi,n+1)
        r,h=s[0,:,4],s[0,:,3]
        self.mass=pi*r*r*(h-1.75*self.rim)*rho[k]*1.e-9
        self.banks={}
        self.m=m
    def solve(self,frame,bearing,load,locked):
        n=self.n
        state=self.s[frame]
        r,h,a=state[:,4],state[:,3],state[:,7]
        # Use rim displacement as generalized coordinate i+n.
        mass=np.r_[self.mass,self.mass*(.25+h*h/(12*r*r))]
        force=np.zeros((2*n,2*n))
        normal=np.array([np.cos(bearing),np.sin(bearing)])
        bias=state[:,[0,2]]@normal
        yy=young[self.kind]
        rolls=[]
        for i in range(n+1):
            j=max(0,i-1);k=min(n-1,i)
            radius=min(r[j],r[k])
            orientation=self.edge[i]+a[j]+np.arange(6)*(pi/3.)
            x=.931*radius*np.cos(orientation-bearing)+.5*(bias[j]+bias[k])
            patch=np.zeros((6,2*n))
            if i>0:
                patch[:,j]+=1.
                patch[:,n+j]+=(x-bias[j])/r[j]
            if i<n:
                patch[:,k]-=1.
                patch[:,n+k]-=(x-bias[k])/r[k]
            # The compliance of both surfaces is in series. Small, rough
            # contact patches grow as the relief is flattened.
            C=(2./(1./yy[j]+1./yy[k])/90.)**.66
            K=1.44e6*C*(radius/10.)**.53*(1.+3.6*load**.56)
            K*=1.3+.91*(1.-state[j,6])
            if i==0:K*=.591
            if i==n:K*=.61 if locked else .0
            K*=self.nick[i]/6.
            if not locked:K*=.449
            force+=patch.T@(K[:,None]*patch)
            rolls.append(patch)
        v,u=eigh(force,np.diag(mass))
        freq=np.sqrt(np.maximum(1.,v))/(2*pi)
        keep=(freq>137.)&(freq<16900.)
        f=freq[keep];modes=u[:,keep]
        # Net volume velocity of protruding edges, seen from off axis.
        z=np.cumsum(h)*.48+normal@state[:,[0,2]].T
        delay=np.exp(-2j*pi*(z[:,None]-z.mean())*f/343000.)
        vent=(np.abs(np.gradient(r))+.15)*.59+.49
        vent[[0,-1]]=[.42,.62 if locked else 2.13]
        radiation=((modes[:n]+.69*modes[n:])*vent[:,None]*delay).sum(0)
        radiation*=np.minimum((f/4300.)**1.075,1.69)
        tau=(.0161 if locked else .0217)*(.55+.45/(1.+f/5820.))/(1.+4.*load**.88)
        tau*=.817+.453*np.cos(f*.0021)**2
        return f,np.array(rolls)@modes,radiation,tau
    def hit(self,j,frame,loudness,t,g,angle,fall=False,hardness=.84):
        # Quantize at a sub-centimetre interval and cache the coupled
        # spectrum. Each individual blow selects its own face and side.
        b=int(np.rint(5*angle/pi))%10
        F=round(loudness*10)
        k=(b,F,fall,frame//37)
        if k not in self.banks:
            self.banks[k]=self.solve(frame,b*pi/5.,F/10.,not fall)
        f,H,v,tau=self.banks[k]
        edge=int(self.m.rng.integers(6))
        a=H[j,edge]*v
        a*=np.exp(-np.square(f/(3400.+9300.*hardness)))
        body=loud(wave(f,a*1j,tau))
        return body*g
    def contact(self,ram,base,pulse,column):
        m=self.m;u=m.u
        # Find first touch for this particular pile, including the shorter
        # of two stacks. All height loss is measured in mm.
        y=self.s[:,:,3].sum(1)
        j=np.argmax(m.gap<=y[0]+.002)
        t=m.x[j]
        nearby=[e for e in m.events if e['kind']=='clink' and e['gain']>.9]
        if column<len(nearby):t=nearby[column]['t']-.00048
        j=int(np.rint(t*m.fps))
        gain=.79 if not column else 1.03
        x,_,z,_,r,*_=self.s[j,-1]
        # Fast transmission through rim contacts, followed by a group
        # of softer oblique contacts as the pile fully seats.
        pulse.plate(m,ram,t,.128*gain,[x,0,z],[0,1,0],.000126,pressed=True)
        pulse.plate(m,base,t+.00053,.118*gain,[x,0,z],[0,-1,0],.000244)
        m.rumble(t+.00013,.46*gain,x,z,.73)
        for k in reversed(range(self.n)):
            a=0. if k==self.n-1 else self.edge[k]
            dx,dz=self.s[j,k,[0,2]]+r*.86*np.array([np.cos(a),np.sin(a)])
            lag=(self.n-1-k)*.000067+u(.0,.00035)
            if k!=self.n-1:lag+=min(.031,m.rng.exponential(.0056))
            w=.115 if k==self.n-1 else u(.008,.031)
            at=t+lag
            tone=self.hit(k+1,j,lag*4,t,w*gain,a)
            m.emit(at,tone,dx,dz)
            m.emit(at+.00003,pulse.direct(u(.000036,.000127))*w*gain*1.267,dx,dz)
            if u(0,1)<.42:
                m.emit(at+u(.00073,.0047),tone*u(.121,.344),dx,dz)
        # After axial load subsides the thin disks make a shorter, more
        # damped sound. Do not replay the arrival in reverse.
        j=min(len(y)-1,np.argmax(m.x>=m.release+.036))
        x,z=self.s[j,-1,[0,2]]
        t=m.x[j]
        pulse.plate(m,ram,t,.037,[x,0,z],[0,1,0],.000341,pressed=False)
        for i in m.rng.choice(self.n,min(self.n,8),replace=False):
            ts=t+m.rng.exponential(.013)*2.77
            a=self.edge[i]
            f=u(.0022,.014)
            m.emit(ts,self.hit(i+1,j,0.,t,f,a,True,.52),x+r*np.sin(a),z+r*np.cos(a))
            m.rasp(ts,.51*f,x,z,2616,9540,.00112)
        return j

    def upset(self,base,pulse):
        m,u=self.m,self.m.u
        x,y,z,h,r,e,relief,angle=np.moveaxis(self.s,-1,0)
        start=(relief<.9996).any(1)
        start&=m.x<m.release
        # Independent tangential travel of each side of an interface.
        # Displacements use actual rim changes, translation, relative
        # rotation and compression of the embossed areas. Pre-filter before
        # taking a derivative to suppress the packing quantisation.
        travel=np.zeros((len(m.x),self.n))
        layer=np.zeros_like(travel)
        contact=np.c_[x[:,0],z[:,0]]
        for j in range(self.n):
            segments=np.zeros(len(m.x))
            q=self.edge[j]+np.arange(8)*pi/4.
            k=max(0,j-1)
            for a in q:
                def surface(i):
                    return np.c_[x[:,i]+r[:,i]*np.cos(angle[:,i]-angle[0,i]+a),
                                 z[:,i]+r[:,i]*np.sin(angle[:,i]-angle[0,i]+a)]
                distance=surface(j)-(surface(k) if j else 0.)
                segments+=np.linalg.norm(np.gradient(blur(distance,1.35,axis=0),axis=0),axis=1)/8.
            travel[:,j]=segments*start
            layer[:,j]=np.abs(np.gradient(blur(r[:,j],1.)))
        layer*=start[:,None]
        closing=np.maximum(0.,-np.gradient(blur(relief,1.,axis=0),axis=0))
        # New contacts walk inwards through the embossing as it levels.
        # Tiny slip avalanches share the orientation of the nearest reed.
        for j in range(self.n):
            k=self.kind[j]
            A=self.edge[j]
            distance=travel[:,j]*.64+layer[:,j]*.43+self.rim[j]*closing[:,j]*3.3
            arc=np.cumsum(distance)
            steps=u(.017,.069)
            pitch=2*pi*r[0,j]/self.reeds[j]
            while steps<arc[-1]:
                i=int(np.searchsorted(arc,steps))
                if i>=len(m.x)-1:break
                ts=m.x[i]-(arc[i]-steps)/max(distance[i]*m.fps,.0001)
                R=relief[i,j]
                load=m.load[i]
                f=(.29+.32*load+.81*R)
                gain=u(.0024,.0087)*f*[.86,1.05,1.12][k]
                p=angle[i,j]+A+round(u(-4,4))*pi*.25
                dx=x[i,j]+np.cos(p)*r[i,j];dz=z[i,j]+np.sin(p)*r[i,j]
                if load<.088 or R>.294 or u()<.047:
                    tone=self.hit(j,i,load,ts,gain,p,False,.31+.63*R)
                    m.emit(ts,tone,dx,dz)
                    if R>.25 and u()<.35:
                        m.emit(ts+u(.00055,.0024),tone*u(.16,.45),dx,dz)
                if u()<.38+R*.6:
                    m.rasp(ts,gain*u(.63,1.23),dx,dz,1510,5110+R*6720,u(.00036,.00172),.000068)
                if load>.21 and u()<.297:
                    # The underside is rubbing under high normal load. Drive
                    # the table with short lateral pulses of finite bandwidth.
                    g=gain*(.51+.22*load)
                    pulse.plate(m,base,ts,g,[dx,0,dz],[np.cos(p),-.39,np.sin(p)],
                                u(.00018,.000961),short=True)
                steps+=pitch*u(.077,.53)*(1.55-.76*R)
            # Progressively lower work hardening slope after onset of flow.
            # A small cluster at each distinct yield point replaces a
            # looping metallic ping.
            event=np.nonzero(e[:,j]>.0018)[0]
            if not len(event):continue
            i=event[0]
            t=m.x[i]+u(-.007,.007)
            X=x[i,j]+r[i,j]*np.cos(A);Z=z[i,j]+r[i,j]*np.sin(A)
            w=u(.0131,.0314)*(.82+.69*m.load[i])
            m.emit(t,self.hit(j,i,m.load[i],t,w,A,False,.44),X,Z)
            v=m.noise(655,4264,1933)
            r0=np.arange(len(v))/fs
            m.emit(t,v*w*.6*np.exp(-r0/.0044)*smooth(r0/.000167),X,Z)
        # Intermittent slow slips of an entire stack under the die.
        slip=np.sum(travel,axis=1)
        flux=np.sum(layer,axis=1)
        energy=(.223*slip+flux)*(.18+.82*m.load)
        speed=energy*m.fps
        drive=sat(speed/max(speed))**.54
        contact=contact.mean(0)
        volume=np.cumsum(energy)
        L=u(.12,.4)
        while L<volume[-1]:
            i=np.searchsorted(volume,L)
            t=m.x[i]-(volume[i]-L)/max(.0001,speed[i])
            X=contact[0]+u(-9.,9.);Z=contact[1]+u(-8.,8.)
            rate=u(.013,.079)
            amplitude=drive[i]*u(.0037,.015)
            if u()<.112:amplitude*=1.37
            gr=times(rate)
            v=gr/rate
            # The near periodicity is the breakaway of contact asperities.
            # The excursions have microsecond attacks, different pulse
            # widths, several narrow resonances and slower envelope slew.
            f=u(92.,441.)*(1.+.46*m.load[i])
            jitter=.19*m.noise(22,153,len(v))+.137*m.noise(96,863,len(v))
            intervals=np.cumsum(f*np.maximum(.3,1.+jitter+u(-.68,.72)*v))/fs
            impulse=delta(np.floor(intervals+u(.01,.99)))
            impulse[0]=1.
            impulse*=u(.38,1.34,len(impulse))
            core=unit(bp(impulse+u(.058,.126)*m.Z(len(v)),87,1157))
            scrape=unit(bp(np.cumsum(impulse-m.Z(len(v))*.13),428.,3763.))
            for centre,mix in [(163.,.53),(492.,.521),(914.,.43),(2182.,.254)]:
                core+=mix*unit(res(scrape,centre*u(.915,1.064),u(3.31,14.64)))
            contour=np.exp(-v*u(1.5,4.11))*smooth(gr/u(.0001,.0041))*smooth((1-v)/.28)
            m.emit(t,amplitude*(core+scrape*.19)*contour,X,Z)
            L+=np.exp(m.rng.normal(.11,1.11))
        # A few pauses in slip: while the surfaces stick, shear stress
        # rebuilds. A run of hot spots begins with a high, fine cry and
        # drops out when the joint releases again.
        base_pitch=u(694,1098)
        for anchor in sorted(u(.02,.984,10 if self.n>16 else 6)):
            i=np.searchsorted(volume,min(.981,anchor*u(.92,1.067))*volume[-1])
            ts=m.x[i]
            g=drive[i]*u(.010,.026)
            duration=u(.033,.182)
            x=times(duration)
            q=x/duration
            width=len(q)
            env=np.sin(pi*q)**u(.94,2.43)
            f=base_pitch*(.84+.71*m.load[i])
            rate=(1.+u(-.41,.28)*q+.024*m.noise(16,147,width)+.018*m.noise(154,291,width))
            if u()<.37:rate*=.52
            theta=phase(f*rate)
            rough=m.noise(46,183,width)
            bow=np.clip(.96+.274*rough+.27*m.noise(12,42,width),-.25,1.65)
            edge=np.sin(theta+.53*rough)+.47*np.sin(2.07*theta+.54*rough)+.31*np.sin(3.17*theta+rough)
            scrape=unit(res(m.noise(116,2813,width),f*1.095,u(8,17)))
            m.emit(ts,g*env*bow*(.218*edge+.573*scrape+.123*rough+.212*m.noise(1410.,4902.,width)),contact[0],contact[1]+9.)
            # A slip can entrain neighbouring interleaved disks, leaving a
            # dry, much shorter ring. Inked relief is driven close to the rim.
            if anchor<.72:
                j=int(m.rng.integers(0,self.n))
                bell=self.hit(j,i,m.load[i],ts,g*.66,self.edge[j],False,.76)
                m.emit(ts+duration*.34,bell,contact[0],contact[1]+9.)
        # Sustained, quieter flow and die strain. Grain follows relative
        # motion at interfaces, not simply the position of the ram.
        area=m.trace(drive,2.51)
        shift=m.trace(sat(slip/.47),1.29)
        for side in (-1,1):
            rough=m.noise(118,601)
            shiver=m.noise(311,1736)
            strain=unit(res(rough,171.,7.8))*.42+unit(res(rough,243.,11.3))*.35
            surface=.69*rough+.31*shiver+strain
            w=(.00345*area*surface+.00292*shift*m.noise(1954,7611)+.00197*area*m.noise(750.,3156.))*(.83+.21*m.noise(12,81))
            m.emit(0.,w,contact[0]+side*12.,contact[1]+9.*side)

def make(seed):
    m=recording('coins',seed)
    meta,d=unpack(m.key)
    pulse=Pressure()
    ram=Radiator(72. if meta['dual'] else 49.4,foot=16.)
    base=Radiator()
    columns=2 if meta['dual'] else 1
    for col in range(columns):
        sel=[i for i,q in enumerate(meta['coins']) if q['column']==col]
        a=Stack([meta['coins'][i] for i in sel],d['layers'][:,sel].copy(),m)
        a.contact(ram,base,pulse,col)
        a.upset(base,pulse)
    print('direct energy',octave(m.direct[:,0]))
    m.finish(wet=.653,ref=-18.1)

if __name__=='__main__':
    for s in sys.argv[1:] or (52,36):make(int(s))
