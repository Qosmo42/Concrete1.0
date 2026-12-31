"""Bark compression, longitudinal splitting, individual fibre failures,
free billet impacts and scattering. No audio recordings.
"""
from voice import *
from wood_modes import at,cache
from wood_bark import thock,texture
from deck import Deck
from anvil import Radiator
from impacts import Pressure,contact_time
from steel_voice import toolingLoss

def knob(name,value=1.):
    return float(os.environ.get('WOOD_'+name.upper(),value))
def energy(w):
    return np.dot(w,w)
def tail(t,tau):
    return np.exp(-t/tau)*smooth((t[-1]-t)/(.4*t[-1]))

class Grain:
    def __init__(self,m,seed):
        self.m=m;self.birch=seed==69
        self.texture=np.random.default_rng(seed*7+21271)
        self.d=d=cache(seed)
        self.meta=[{k:d[k][j] for k in ['scale','A','com']}for j in range(len(d['com']))]
        self.pulse=Pressure()
        self.deck=Deck()
        self.base=Radiator()
        self.head=Radiator(73.,foot=16.3)
        toolingLoss(self.head,self.base)
        self.q=m.read('front')
        self.part=m.at('part')
        self.n=len(self.meta)
        self.N=int(d['N'])
        self.nbasis=len(d['freeU'][0,0])
        self.aperture=np.array(d['slices'])
        self.carriers={}
        self.group={}
    def response(self,s,f,loss):
        if s in self.carriers:return self.carriers[s]
        stop=min(.122,6./loss.min())
        t=times(stop)
        damp=np.exp(-loss[:,None]*t[None,:])
        u=np.sin(2*pi*f[:,None]*t[None,:])*damp
        u*=smooth((t[-1]-t)/(.11*t[-1]))*smooth(t/.000043)
        self.carriers[s]=u
        return u
    def click(self,t,g,k,where,dir,width,tag,other=None,free=False,receiver=None):
        if g<=1.e-5:return
        d=self.d;m=self.m
        x,z=receiver if receiver is not None else np.array(where)[[0,2]]
        if free:
            I=k
            f=d['freeF'][I]
            loss=29.+pi*f*((.033 if self.birch else .047)+.029*(f/12067.)**.77)
            ear=d['freeW'][I]
            player=norm(dir)@at(self.meta[I],where,self.N)[0]
            envelope=self.response(100+k,f,loss)
            output=(d['freeU'][I]@player)*ear
        else:
            progress=np.interp(t,m.x,self.q)
            I=int(np.argmin(np.abs(self.aperture-progress)))
            f=np.array(d['freq'][I])
            loss=np.array(d['decay'][I])
            ear=np.array(d['listener'][I])
            envelope=self.response(I,f,loss)
            player=np.zeros((self.n,self.nbasis))
            player[k]=norm(dir)@at(self.meta[k],where,self.N)[0]
            if other is not None:player[other]=-norm(dir)@at(self.meta[other],where,self.N)[0]
            output=(d['vector'][I]@player.ravel())*ear
        a=output*self.pulse.modes(width,f)
        a*=smooth((17743.-f)/3935.)*(.317+.81*(f/(471.+f))**.76)
        if free:a*=1./(1.+(f/7441.)**2)
        w=a@envelope
        strength=np.linalg.norm(w)
        if strength<.0001:return
        w*=g*(.344+.739*strength/(strength+.147))/strength
        self.group[tag]=self.group.get(tag,0)+energy(w)
        m.emit(t+width*.44,w,x,z,near=1.064)
    def rig(self,t,g,x,z,width,tag,pressed=False):
        m=self.m;r=m.u
        where=[x,0.,z]
        v=norm(m.Z(3)*[.347,.11,.319]+np.array([0,-1,0]))
        pre=energy(m.direct[:,0])
        gain=knob('base',.166 if self.birch else .179)*g
        self.pulse.plate(m,self.base,t,gain*.702,where,v,width,pressed=pressed)
        self.pulse.plate(m,self.deck,t+.00091,gain*1.434,where,v,width*1.42,pressed=pressed,short=True)
        if tag!='land':
            self.pulse.plate(m,self.head,t+.000137,gain*.343,where,v,width*1.116,pressed=pressed)
        self.pulse.launch(m,t,gain*.772,width,x,z)
        self.group['bed']=self.group.get('bed',0)+energy(m.direct[:,0])-pre
    def covered(self):
        m=self.m
        height=97.41 if self.birch else 110.78
        side=self.n
        self.rig(m.contact,.433,0.,5.71,.00088,'head',True)
        self.click(m.contact+.00029,.534 if self.birch else .287,0,[.217,height,6.],np.array([-.12,-1,.12]),.000717,'contact')
        m.rasp(m.contact,.027,0.,1.86,334,4116,.0032,.00024)
        for i in range(13):
            t=m.contact+m.rng.exponential(.0041)
            u=m.u(0.,1.)
            self.click(t,m.u(.016,.126),int(side*u),[.245,height,m.u(-21.,23.)],m.Z(3),m.u(.000136,.000383),'contact')
        # A few irregular catches of the edge as the blade seats.
        for j in range(32):
            t=m.contact+.063*m.u(.0,2.97)**.89
            g=m.u(.004,.037)*smooth((t-m.contact)/.041)
            m.rasp(t,g,3.,m.u(-29,35),964,10961,m.u(.0004,.0039))
    def axis(self,t):
        k=int(self.m.u(0,self.n))
        angle=2*pi/self.n*k-(0. if self.birch else pi*.5)
        return k,np.array([np.sin(angle),0.,-np.cos(angle)]),np.array([np.cos(angle),0.,np.sin(angle)])
    def crack(self):
        m=self.m
        for e in m.events:
            if e['kind']!='cleave':continue
            duration=e['duration']
            g=e['delta']**.811*3.887
            high=e['high'];low=e['low']
            peak=e['t']+m.u(-.212,.217)*duration
            # A propagating fracture gives many fast tensile openings.
            # A cascade of smaller bridges persists for several ms.
            k,horizon,length=self.axis(peak)
            center=length*m.u(9.,34.)
            center[1]=(high+low)*.5
            self.rig(peak,g*m.u(.179,.432),center[0],center[2],m.u(.000309,.00084),'cheek',True)
            g*=([.34,.74,.211,1.32,.43,.857,1.196,.58,1.027,.44] if self.birch else [.17,.774,.36,.628,1.546,.827,.468,.926])[e['slot']]
            g*=knob('rip',1.119 if self.birch else .943)*(.578+.687*m.u())
            self.click(peak,.995*g,k,center,horizon,m.u(.000078,.000198),'big',other=k-1)
            self.click(peak+.000186,.611*g,k,center,-horizon+[0,.093,0],m.u(.000117,.000276),'big')
            m.rasp(peak,.13*g,center[0],center[2],418,4821,m.u(.00144,.00343),.00011)
            m.rasp(peak+.000047,.104*g,center[0],center[2],2514,13121,.00123,.000032)
            dt=duration*m.u(.16,.39)
            count=round(11+135*g**.67)
            batch=int(4+15*g**.61)
            timeset=m.rng.laplace(0.,dt,batch)
            amplitudes=m.u(.137,1.,batch)
            for j in range(count):
                slot=int(m.u(0,batch))
                dv=timeset[slot]+m.rng.exponential(.00261)
                t=peak+dv
                if t>=self.part+.006 or t<=m.contact:continue
                power=g*m.u(.018,.35)*amplitudes[slot]**1.86
                if power<.00281:continue
                k,axis,normal=self.axis(t)
                eta=sat(.47+dv/duration)
                p=normal*m.u(2.,39.)
                p[1]=high+(low-high)*eta
                spread=m.u(.000041,.000338)
                if j%4==0:
                    self.click(t,power,k,p,axis+m.Z(3)*.116,spread,'crackle',other=k-1)
                m.rasp(t,power*.112,p[0],p[2],m.u(625,3509),m.u(7813,14861),m.u(.000469,.001817),m.u(.000031,.00012))
                if j%9==0:
                    m.rasp(t,power*.189,p[0],p[2],m.u(118.,421.),m.u(1334,3854),m.u(.00162,.007417),.00028)
    def tear(self):
        m=self.m
        # An exposed bundle initially behaves like a thin cantilever.
        # The corresponding frequency drops as it is pulled out.
        for e in m.events:
            k=e['kind']
            if k!='fibril':continue
            a=e['wire'];length=e['span'];n=e['count']
            amplitude=knob('fiber',.309 if self.birch else .294)*(e['gain']**1.19)
            t=e['t'];x=e['x'];z=e['z']
            f=(3910. if self.birch else 3170.)*394.*a/(2.17+length)**2
            f=np.clip(f,428.,11502.)
            r=m.u(0.,1.)
            for j in range(min(n,8)):
                dt=0. if not j else m.rng.exponential(.00121)
                tau=m.u(.000439,.002131)
                g=amplitude*m.u(.17,.97)*(1. if j==0 else .47)
                if g<.0032:continue
                p=f*m.u(.65,1.35)
                env=times(tau*5)
                F=m.u(.15,.61)
                phase=2*pi*p*env*(1.-F*env/(env+tau))
                zeta=np.sin(phase)+.26*np.sin(1.492*phase)
                a0=tail(env,tau)*smooth(env/.000083)
                y=bp(m.Z(len(env)),259,13286)
                w=(.57*zeta+.754*y)*a0
                w*=g/max(.84,np.linalg.norm(w))
                m.emit(t+dt,w,x,z)
                self.group['thread']=self.group.get('thread',0)+energy(w)
            if amplitude>.138:
                friction(m,t,.037*amplitude,x,z,m.u(620,2151),m.u(.0076,.0217),low=256,high=7048,rough=.63)
        # Final decoupling of the lower hinge.
        t=self.part;g=knob('hinge',.864 if self.birch else 1.076)
        self.rig(t,.914*g,.716,1.12,.000533,'part')
        for j in range(self.n):
            k,n,d=self.axis(t)
            p=d*m.u(9.18,41.);p[1]=m.u(.12,8.22)
            self.click(t+j*.000557,g*.716,k,p,n+.192*m.Z(3),.000216,'release',other=k-1)
            m.rasp(t+.000127+j*.000181,g*.103,p[0],p[2],1361,17383,.00213,.000027)
        m.rasp(t+.000173,.146*g,3.226,2.167,237.,1748.,.00481,.00036)
    def impact(self):
        m=self.m
        for e in m.events:
            if e['kind']not in ('wood_bed','wood_touch','shaving'):continue
            z=e['z'];x=e['x'];t=e['t']
            if e['kind']=='shaving':
                g=e['gain']**1.3
                m.rasp(t,.0113*g,x,z,1517,10371,m.u(.000658,.00271),.000071)
                self.pulse.launch(m,t,g*.0483,.000178,x,z)
                continue
            k=e['wood'];com=self.meta[k]['com']
            site=com+np.asarray(e['local'])
            n=np.asarray(e['direction'])
            width=contact_time(.063 if self.birch else .105,13.,e['speed'],1.514e9)
            g=knob('land',1.57 if self.birch else 1.398)*(e['energy']/.049)**.432
            if e['speed']<68.:g*=.303+.697*smooth(e['speed']/68.)
            thock(self,e,g*knob('knock',1.32 if self.birch else 1.437))
            wood=g*knob('log',.47)
            tau=np.clip(width,.00027,.000718)
            self.rig(t,g,x,z,.97*tau,'land')
            self.click(t,wood,k,site,n,tau*.463,'end',free=True,receiver=(x,z))
            m.rasp(t,.0437*g,x,z,194.,1689.,.00671,.00022)
            m.rasp(t,.0264*g,x,z,1428.,6411.,m.u(.00077,.003221),.00047)
            # Compression of the bark is slower than the gloss on an
            # exposed end. Several highlights release progressively.
            for j in range(int(m.u(2.,11.))):
                u=t+m.rng.exponential(.001971)
                power=m.u(.039,.341)*wood
                direction=n+.574*m.Z(3)
                self.click(u,power,k,site+m.Z(3)*1.216,direction,tau*m.u(.211,.571),'bark',free=True,receiver=(x,z))
            if e['slip']>86.:
                friction(m,t+.000498,.0171*g,x,z,m.u(191,968),m.u(.012,.074),low=157,high=7257,rough=.714)
        # Drag and scrape are derived from the measured centre of mass
        # and the duration of each individual bark/table contact.
        body=np.fromfile(job_path('timber',69 if self.birch else 52)/'reference.f32','f').reshape(len(m.x),-1,7)
        for i in range(self.n):
            begin=min((e['t'] for e in m.events if e['kind']=='wood_bed' and e['wood']==i and e['speed']>303),default=self.part+.238)
            q=np.linalg.norm(np.gradient(body[:,i,:3],axis=0)*m.fps,axis=1)
            for j,t in enumerate(m.x):
                if t<begin or q[j]<1.4 or m.u()>.57:continue
                g=sat(q[j]/277.)**.391*smooth((q[j]-2.72)/48.)
                x,_,z=body[j,i,:3]
                m.rasp(t+m.u(-.0021,.0021),g*.0137*m.u()**1.76,x,z,461,6836,m.u(.0024,.019),.00085)
    def groan(self):
        m=self.m
        load=m.read('force')
        # Grip and release at the wedge cheek. Irregular distance to
        # the next stick, and correlated sub-pulses from a moving tear.
        for sign in (-1.,1.):
            t=m.contact+.021
            while t<self.part-.011:
                duration=m.u(.017,.167)
                dt=m.u(.0073,.029)
                gain=m.u(.024,.273)
                k,h,l=self.axis(t)
                point=l*m.u(6.3,36.)
                point[1]=m.u(81,98)
                e=m.u(.000316,.00084)
                j=0
                while t<self.part-.003 and j<duration/dt+1:
                    y=np.interp(t,m.x,load)
                    g=gain*knob('grip',.64 if self.birch else .354)*np.sqrt(y/load.max())*(.34+.73*m.u())
                    self.click(t,g,k,point,h+.22*m.Z(3),e,'stick')
                    m.rasp(t,g*.112,*point[[0,2]],97.,1251.,m.u(.00367,.0147),.00037)
                    m.rasp(t,g*.0677,*point[[0,2]],1084,7361,m.u(.00121,.00426),.000147)
                    t+=dt*(1.-.43*j*dt/duration)*m.u(.527,1.43)
                    j+=1
                t+=m.u(.032,.21)
        a=m.trace(load,1.)
        b=m.trace(m.v,1.)
        dust=m.noise(711,9683)
        drag=m.noise(95,1122)
        tx=np.abs(m.noise(6,93))*.61+.39
        v=sat(abs(b)/27.)**.507*(a/a.max())**.72
        for x,k in [(-12.,drag),(11.,dust)]:
            w=(.391*dust+.911*drag+.473*k)*v*tx
            # Short overlapping packets keep the texture at native pitch
            # when a fracture is watched in slow motion.
            hop=int(fs*.105)
            fade=.5-.5*np.cos(np.arange(hop)*(pi/hop))
            win=np.r_[fade,1.-fade]
            for start in range(0,round(fs*self.part),hop):
                m.emit(start/fs,w[start:start+2*hop]*win*knob('floor',.00364 if self.birch else .00463),x,15)
    def print(self):
        print({k:round(v,4)for k,v in self.group.items()})
        t=self.m.t
        ms=lambda a,b:round(np.linalg.norm(self.m.direct[(t>=a)&(t<b),0]),3)
        print('zones',ms(.461,.63),ms(.63,self.part-.084),ms(self.part-.084,self.part+.121),ms(self.part+.121,self.part+.461),ms(self.part+.461,self.part+1.31))
def make(seed):
    m=recording('timber',seed)
    kit=Grain(m,seed)
    kit.covered();kit.crack();kit.tear();kit.groan();kit.impact();kit.print()
    texture(kit,knob)
    m.direct=bp(m.direct,51.,16239. if kit.birch else 14902.)
    m.direct+=knob('lower',.54 if kit.birch else .731)*bp(m.direct,156.,659.)
    m.finish(knob('wet',.729),knob('reference',-18.94))
if __name__=='__main__':
    for seed in map(int,sys.argv[1:]or (52,69)):make(seed)
