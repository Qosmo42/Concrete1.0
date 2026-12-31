"""Impact, sticking and dispersive ring of the spring. Original stereo.
Each drive impulse is projected onto the local modes of the wire. The
changing support length shifts the radiation pattern. The surface bed and
the two end restraints also emit a more damped, close sound.
"""
from voice import *
from helix_modes import cache
from impacts import Pressure
from anvil import Radiator
from steel_voice import toolingLoss
from deck import Deck

def level(k,g=1.):return float(os.getenv('HELIX_'+k.upper(),str(g)))

class Coil:
    def __init__(self,m,seed):
        self.m=m
        self.pick=Pressure()
        self.base=Radiator()
        self.head=Radiator(55.64,foot=13.82) if seed==48 else Radiator(105.8,foot=16.84)
        self.deck=Deck()
        toolingLoss(self.head,self.base)
        self.cone=seed==48
        self.d=d=dict(np.load(cache(seed)))
        self.contact=m.contact;self.bottom=m.at('bottom')
        self.depart=m.at('separate')
        self.H=m.gap.max()
        self.buckets=[[]for _ in d['f']]
        self.turns=self.d['nodes'][-1]
        self.span=len(self.d['nodes'])-1
        h=d['height']
        self.q=np.interp(m.gap,h[:0:-1],np.arange(len(h)-1,0,-1))

    def point(self,u):
        return np.clip(u*self.span/self.turns,0,self.span)
    def frame(self,t):
        return np.interp(t,self.m.x,self.q) if self.contact-.004<t<self.depart else 0.
    def strike(self,t,u,h,g,duration,tag,x=None,slight=False,bed=0):
        if t<self.contact-.0002:return
        q=self.frame(t)
        # Project a balanced pair onto both sides of a closing turn.
        # A touch of the bed has no opposite-side point in this wire.
        p=self.point(u)
        top=self.point(u+1) if tag in ('land','clear') and not self.cone else None
        v=np.array(h,float);v=norm(v)
        pos=self.d['xyz'][round(q),round(p)]
        if x is None:x=(pos[0],pos[2])
        if bed:
            power=level('deck',.792)*bed
            tau=duration*self.m.u(.72,1.31)
            t0=duration*.39
            clearance=tag in ('bounce','detached')
            at=(x[0],0.,x[1])
            self.pick.plate(self.m,self.head,t,power*.416,at,v,tau,pressed=not clearance)
            self.pick.plate(self.m,self.deck,t+.00087,power*1.41,at,v,tau*1.65,short=tag not in ('die','detached'),pressed=not clearance)
            self.pick.plate(self.m,self.base,t+.000207,power*.562,at,v,tau*.94,pressed=not clearance)
            self.pick.launch(self.m,t+.0002,power*.773,tau,x[0],x[1])
            self.m.rasp(t+t0,power*.157,*x,116,2078,.00627,.00027)
        # Length and supports vary continuously. Crossfade the two local
        # impulse responses using weights with unit summed power.
        for k in (int(q),int(q)+1):
            scale=np.sqrt(max(0,1.-abs(q-k)))
            if scale<.00001 or k>=len(self.buckets):continue
            self.buckets[k].append((t,p,top,v,g*scale,duration,x,tag,slight))
    def start_stop(self):
        m=self.m;u=self.turns
        later=.39 if self.cone else .741
        self.strike(self.contact,u-.169,(.043,-1,.049),.371 if self.cone else .517,.000171 if self.cone else .000327,'die',bed=.343*later)
        for j in range(8):
            a=m.u(.000087,.0025)*(j+1)
            self.strike(self.contact+a,u-m.u(0,.38),(m.u(-.83,.54),-1,m.u(-.73,.34)),m.u(.022,.123)*np.exp(-a*125),m.u(.00016,.0004),'die')
        self.strike(self.bottom-.008,u-.158,(.26,-1,.347),.151,.000178,'die',bed=.116 if self.cone else .082)
        self.strike(m.release+.001,u-.067,(-.37,1,-.118),.132,.000131,'die',bed=.076 if self.cone else .044)
        self.strike(self.depart+.00011,u-.13,(.141,1,.137),.062 if self.cone else .109,.000272,'detached',bed=.049 if self.cone else .042)
        self.strike(self.depart+.021,.241,(.37,1,-.634),.063,.000176,'bounce',bed=.046)
        # A few slight wind-down motions at the bottom bevel.
        t=self.depart+.025
        for j in range(7):
            t+=m.u(.0035,.021)*(1+.13*j)
            self.strike(t,.13+j*.023,m.Z(3),.038*np.exp(-j*.38),m.u(.000124,.00038),'bounce')
    def closure(self):
        m=self.m
        for name in ('land','clear'):
            release=name=='clear'
            e=sorted([p for p in m.events if p['kind']==name],key=lambda p:p['t'])
            last=-1
            phase=m.u(-.26,.27)
            for j,event in enumerate(e):
                t=event['t']
                s=event['s']
                v=event['rate']
                angle=np.arctan2(event['x'],event['z'])
                # The load is distributed over a set of discrete surface
                # asperities rather than radiated equally along the helix.
                band=np.sin(angle+phase)*.5+.5
                high=band**5
                gap=t-last
                b=m.u(0,1)
                growth=min(1.,(v/.86)**.51)
                proj=growth*(.12+.56*high+.25*b**8+.24*min(gap/.042,1))
                amp=m.u(.031,.219)*proj*(1. if self.cone else 1.21)
                if j==0 or gap>.24:amp=max(.063,amp)
                step=abs(event['s']-e[max(0,j-1)]['s'])
                amp*=.064+.936*smooth(step/.038)*smooth(v/.8)
                sign=-1 if not release else 1
                amp*=(.61 if release else 1)*level('closure',.596 if self.cone else .529)
                dt=m.u(.000074,.00029)*(.83 if self.cone else 1.18)
                h=np.array([m.u(-.26,.28),.81*sign,m.u(-.38,.29)])
                where=(event['x'],event['z'])
                bed=amp*(.75 if self.cone else .43)
                if gap<.023 or b<.327 or amp<.018:bed=0
                if amp>.001:
                    self.strike(t+m.u(-.002439,.003751),s,h,amp,dt,name,where,bed=bed)
                if amp>.036:
                    for _ in range(m.rng.integers(1,4)):
                        w=m.u(.00019,.00685)
                        self.strike(t+w,s+m.u(-.034,.041),m.Z(3),amp*m.u(.067,.27),dt*m.u(.53,1.28),name)
                    m.rasp(t,amp*.148,*where,2109,10879,.00328,.000044)
                last=t
    def stick(self):
        m=self.m
        # Follow the actual relative motion of the two ground ends.
        # A trapped spot slips after a small amount of tangential travel.
        for end in (0,1):
            site=.297 if self.cone else .108
            u=self.turns-site if end else site
            pos=self.d['xyz'][:,int(self.point(u))]
            trajectory=np.stack([np.interp(self.q,np.arange(len(pos)),pos[:,j])for j in (0,2)],axis=1)
            path=np.linalg.norm(np.gradient(trajectory,axis=0),axis=1)
            path+=np.abs(m.v)/m.fps*(.013 if end else .009)
            path[(m.x<m.contact)|(m.x>self.depart)]=0
            distance=path.cumsum()
            t=0.;station=0.;j=0
            while True:
                station+=m.u(.032,.204)*min(2.,1.+.51*np.sin(j*.661))
                frame=distance.searchsorted(station)
                if frame>=len(m.x):break
                t=m.x[frame]+m.u(-.002,.002)
                x,z=trajectory[frame]
                depth=m.load[frame]
                direction=np.array([z,m.u(-.19,.11)*24,-x])
                a=(.44+.789*depth)*m.u(.001,.037)*(.26+.93*m.u()**2)
                k=m.u(.000102,.000357)
                tooth=m.u(.000443,.00221)*(1.29-abs(m.v[frame])/204.)
                count=int(m.u(2,13))
                for i in range(count):
                    env=np.sin(pi*(i+.5)/count)**.49
                    h=direction+3.71*m.Z(3)
                    at=t+i*tooth*(1.12-.16*i/count)+m.u(-.00009,.00009)
                    self.strike(at,u+m.u(-.044,.044),h,a*env*level('shear',1.178 if self.cone else .921),k,'slip',slight=True)
                if a>.011:
                    m.rasp(t,a*.506,x,z,538,3961,m.u(.004,.031),.00049)
                j+=1
    def render(self):
        m=self.m
        packetCount=0
        intensity=level('loss',.962 if self.cone else 1.057)
        allBands={}
        for i,taps in enumerate(self.buckets):
            if not taps:continue
            U=self.d['motion'][i]
            f=self.d['f'][i].astype(float)
            radiation=self.d['output'][i]
            rate=self.d['rate'][i]*intensity
            # The first transverse resonances persist after both ends
            # separate. At coil bind their decay remains contact limited.
            if i==0:rate=rate*(.77+.22*smooth(f/3711.))
            elif self.cone:rate=rate*(.71+.29*smooth(f/3216.))
            else:rate=rate*(.782+.22*smooth(f/2100.))
            T=times(.427 if i<=1 else .36 if i<23 else .216)
            amp=(radiation*1j)[None,:]
            # The impulse has finite contact width. High steel modes
            # disappear rapidly when a broad painted face is rubbing.
            response=np.exp(T[:,None]*(-rate+2j*pi*f)[None,:])
            table=(amp*response).real.T.copy()
            window=smooth((T[-1]-T)/.023)
            coef=[]
            def at(p):
                j=min(len(U)-2,int(p));w=p-j
                return U[j]+w*(U[j+1]-U[j])
            for t,p,top,v,g,width,x,tag,slight in taps:
                mat=at(p)
                if top is not None:mat=mat-at(top)
                transfer=(v@mat)*np.exp(-((f*width)*1.262)**2)
                if tag in ('bounce','detached'):transfer*=1.+.386*np.exp(-np.square((f-448.)/483.))
                if slight:transfer*=.43+.52*f/(f+1477.)
                coef.append(transfer*g)
            w=np.asarray(coef)@table
            for j,(t,p,top,v,g,width,x,tag,slight) in enumerate(taps):
                count=min(len(T),round(fs*.152)) if slight else len(T)
                out=w[j,:count]*smooth(T[:count]/(width*.63))
                if count!=len(T):out*=smooth((T[count-1]-T[:count])/.017)
                else:out*=window
                allBands[tag]=allBands.get(tag,0)+np.dot(out,out)
                m.emit(t,out*level('bell',1.188 if self.cone else 1.46),*x,near=1.17)
                packetCount+=1
        print('springs',self.cone,packetCount,{k:round(v,2) for k,v in allBands.items()},flush=True)

def make(seed):
    m=recording('coil',seed)
    s=Coil(m,seed)
    s.start_stop()
    s.closure()
    s.stick()
    s.render()
    from helix_motion import drive
    print('direct',np.round(np.quantile(strength(m.direct[:,0]),[.5,.75,.93,.99,1]),4),flush=True)
    drive(s,level)
    # The bed picks up some slow motion from the spring as well.
    m.direct=bp(m.direct,61,15647)
    m.direct+=level('body',.384 if s.cone else .72)*bp(m.direct,173,696)
    m.finish(level('wet',.817),level('target',-19.41))
if __name__=='__main__':
    for seed in sys.argv[1:] or (52,48):make(int(seed))
