"""Modal response of perforated stock and the exposed part of each screw.

Dimensions in mm, material parameters in SI. The local compliances and
damping are synthesis parameters. No captured sound or reference audio.
"""
from field import *
from eigen import cached,solve,basis
from anvil import radiation
from aluminium import wave,loud
from scipy.linalg import eigh
from numpy.polynomial.legendre import leggauss
from functools import lru_cache

def slab(meta,n):
    # Moments over a rectangular billet minus the bores. Gaussian rule in
    # squared radius and exact Fourier sum on each circle integrate all
    # polynomial products up to degree 2 n. y is separable.
    K=cached(n)[1]
    cap=meta['Y']
    size=np.array([meta['nx']*meta['cell']+1.42,cap,meta['cell']*2+1.42])*.5
    volume=8.*np.prod(size)
    moments=volume*np.prod((1.-K%2)/(K+1.),axis=1)
    roots,weights=leggauss(n+1)
    r=meta['pilot']
    m=4*n+5
    rad=np.sqrt(.5*(1.+roots))*r
    phi=(np.arange(m)+.5)*2*pi/m
    X=rad[:,None]*np.cos(phi);Z=rad[:,None]*np.sin(phi)
    power=np.arange(2*n+1)
    depth=meta['shank']+meta['seat']*.66
    a,b,c=K.T
    q=(cap-depth)/size[1]-1.
    axial=size[1]*(1.-q**(b+1))/(b+1.)
    for point in meta['layout']:
        x=((X.ravel()+point['x'])[:,None]/size[0])**power
        z=((Z.ravel()+point['z'])[:,None]/size[2])**power
        prod=x.T@(z*np.repeat(weights,m)[:,None])
        moments-=prod[a,c]*(.5*pi*r*r/m)*axial
    return moments/moments[0],size,moments[0]

def faces(size,meta):
    # Directions in the normal frame of the press; receivers are above the
    # billet and to either side. Skip the bores and the lower contact patch.
    X=[];N=[];A=[]
    for i,j in [(0,1),(0,-1),(2,1),(2,-1),(1,1)]:
        k=(i+1)%3;l=(i+2)%3
        M=int(2543*size[k]*size[l]/1350)+271
        u=np.arange(M)+.5
        p=np.zeros((M,3))
        p[:,i]=j;p[:,k]=(u/M)*2.-1.;p[:,l]=((u*.61803398875)%1.)*2.-1.
        p*=size
        if i==1:
            for q in meta['layout']:
                p=p[((p[:,0]-q['x'])**2+(p[:,2]-q['z'])**2)>meta['pilot']**2]
        vec=np.zeros_like(p);vec[:,i]=j
        X.append(p);N.append(vec);A.append(np.full(len(p),4*size[k]*size[l]/M))
    return np.concatenate(X),np.concatenate(N),np.concatenate(A)

class Blank:
    def __init__(self,d,n=8):
        self.n=n
        self.alloy=al=d['aluminum']
        M,S,V=slab(d,n)
        self.shape=S
        E,v,rho=(69.5e9,.337,2720.) if al else (113.e9,.34,8930.)
        # Support from the tray, not a freely suspended bell. Its vertical
        # motion is restrained much more strongly than its in-plane motion.
        q=np.linspace(-.921,.921,6)
        coords=np.array([[x,-1,z] for x in q for z in q])*S
        springs=np.tile([.28e9,1.38e9,.265e9],(len(coords),1))/len(coords)
        f,H=solve(M,S,V,n,E,v,rho,(coords,springs),14,True)
        take=(f>80.)&(f<17200.)
        self.f=f=f[take];self.U=H[:,:,take]
        self.mass=V*rho*1.e-9
        x,nr,a=faces(S,d)
        ear=np.array([[-65,112,321],[65,122,302],[-285,63,-143]])
        response=np.array([radiation(x,nr,a,f,self.U,n,[0.,0.,0.],S,point) for point in ear])
        d0=.48*response[0]+.49*response[1]+.223*response[2]
        self.radiation=d0*(np.abs(response).mean(0)+1.e-10)**(-.37)*1j*f**.789
        self.tau=(.017 if al else .0081)*np.interp(f,[100.,760.,2900.,8200.,17200.],[1.53,1.,.72,.82,.39])
        print('perforated',round(self.mass,4),'kg',np.round(f).astype(int).tolist())
    def respond(self,q,n,tau,press,excitation):
        p=np.array(q)/self.shape
        proj=n@(self.U.transpose(0,2,1)@basis(p[None],self.n)[0])
        c=proj*self.radiation*excitation.modes(tau,self.f)
        mass=.26+.74/(1.+1.89*press)
        return loud(wave(self.f,c,self.tau*mass,attack=.000068+tau*.34))

@lru_cache(maxsize=512)
def beam(radius,length,cap,seat,grip,n=6):
    # Transverse vibration of the free shank. A consistent-mass beam,
    # eccentric head mass with rotary inertia, and elastic rotational
    # restraint at the newly cut thread. All nodal DOF use SI units.
    R=radius*1.e-3
    L=max(.001,length*1.e-3)
    B=cap*.001;h=seat*.001
    density,E=7785.,207.e9
    A=pi*R*R;I=.25*pi*R**4
    mass=.852*density*pi*B*B*h
    s=L/n
    b=s*s
    k=E*I/s**3*np.array([[12,6*s,-12,6*s],[6*s,4*b,-6*s,2*b],
                          [-12,-6*s,12,-6*s],[6*s,2*b,-6*s,4*b]])
    m=density*A*s/420.*np.array([[156,22*s,54,-13*s],[22*s,4*b,13*s,-3*b],
                               [54,13*s,156,-22*s],[-13*s,-3*b,-22*s,4*b]])
    K=np.zeros((2*n+2,)*2)
    M=K.copy()
    for j in range(0,2*n,2):
        K[j:j+4,j:j+4]+=k;M[j:j+4,j:j+4]+=m
    # Small axial compliance of the rim at the first engaged thread.
    K[0,0]+=grip*1.34e8
    K[1,1]+=grip*8230.
    M[-2,-2]+=mass;M[-1,-2]+=mass*h*.5
    M[-2,-1]+=mass*h*.5;M[-1,-1]+=mass*(.25*B*B+h*h/3)
    values,U=eigh(K,M,subset_by_index=(0,2))
    f=np.sqrt(values)/(2*pi)
    valid=(f>228)&(f<17600)
    return f[valid],(U[-2]+h*U[-1])[valid]

def rod(m,d,q,e,free,gain,stress,edge=False):
    f,a=beam(d['R']-.351*d['pitch'],round(2*free)*.5,d['cap'],d['seat'],q['bite'])
    if not len(f):return
    # Two directions with slightly different restraints at the entrance,
    # angular distribution follows the slot on each head.
    yaw=q['angle']+e.get('tooth',0.)*.76
    w=np.r_[a*np.cos(yaw),a*np.sin(yaw)*.719]
    hz=np.r_[f*.995,f*(1.+.024*q['bite'])]
    life=np.interp(hz,[0,1600,4191,9912,19000],[.024,.021,.018,.013,.0056])
    life*=1./(1.+stress*2.31) if edge else 1./(1.98+stress*5.63)
    body=loud(wave(hz,w*1j,life,.000113))
    m.emit(e['t'],gain*body,q['x'],q['z'])


from impacts import Pressure
from anvil import Radiator
from voice import recording
from unpack import unpack

class Desk:
    def __init__(self,d,m,data):
        self.d=d;self.m=m;self.data=data
        self.plate=Blank(d)
        self.pulse=Pressure()
        self.ram=Radiator(2*(53.2 if d['aluminum'] else 49.1),foot=21.)
        self.bed=Radiator()
        self.bore=data['perBore']
        self.bolts=data['bolts']

    def tap(self,q,t,y,dir,level,duration,load):
        p=[q['x'],self.d['Y']*.5-y,q['z']]
        w=self.plate.respond(p,np.array(dir),duration,load,self.pulse)
        self.m.emit(t,w*level,q['x'],q['z'])

    def head(self,q,e,free,load):
        m=self.m;u=m.u;p=self.pulse;t=e['t']
        X,Z=q['x'],q['z']
        g=e['gain']*(1.07-.31*load)
        # Tool limits axial travel at this one point. The head, tray and
        # block all feel the same pulse, each with a different response.
        tau=u(.000134,.000208)
        p.plate(m,self.ram,t,g*.164,[X,0,Z],[0,1,0],tau,short=False,pressed=True)
        p.plate(m,self.bed,t+.00021,g*.137,[X,0,Z],[0,-1,0],tau*2.15)
        m.emit(t,g*.32*p.direct(tau),X,Z)
        self.tap(q,t+.000057,.9,[.23,-1,.107],.055*g,tau,load)
        rod(m,self.d,q,e,free,.035*g,load,True)
        m.rumble(t,.416*g,X,Z,.57)
        m.rasp(t+.000073,g*.078,X,Z,642,6831,.00171,.000114)

    def rasp(self,q,e,free,load,speed,tooth,slide):
        d,m=self.d,self.m
        u=m.u;X=q['x'];Z=q['z']
        t=e['t'];j=e['tooth'];pitch=d['pitch']
        copper=not d['aluminum']
        g=np.clip(e['gain']*5.54,.15,1.16)
        abrade=g*(.66+.64*np.sqrt(sat(speed/18.2)))
        pressed=smooth((pitch-free)/(pitch*1.5))
        a=q['angle']+e['turn']*2*pi
        dx,dz=np.cos(a),np.sin(a)
        face=[dx*.7,-.821,dz*.7]
        # An instant of incipient slip, a short shear pulse, and a softer
        # recoil. A fixed-duration loop would outrun slow threads.
        life=np.clip(e['span']*pitch/max(.5,speed),.0019,.036)
        s=t-life*(.7+q['bite'])
        count=int(np.ceil(fs*life*2.31))
        r=np.arange(count)/fs
        v=r/r[-1]
        angle=2*pi*(e['turn']+r*speed/pitch)
        edge=1.+.21*np.sin(angle*3.+q['angle'])
        # Two scales of roughness on the worn crest. Short-period texture
        # follows relative helical slip, not a constant-pitch oscillator.
        pitchRate=53811 if copper else 87914
        step=(speed+.146*slide)*pitchRate*.001
        jitter=.231*m.noise(39,414,count)+.093*m.noise(113,1182,count)
        track=np.cumsum(step*edge*(1.+jitter))/fs
        slips=delta(np.floor(track+u(0.,1.)))*u(.42,1.0,count)
        fuel=slips+.147*m.Z(count)
        low=unit(bp(fuel,146,1732))
        high=unit(bp(fuel,1387,5412 if copper else 8381))
        cut=unit(res(high,(1841 if copper else 3262)*u(.955,1.071),9.41))
        w=(.61*low+.74*high+.29*cut)*np.sin(pi*v)**1.35*(1.23-v*.43)
        scale=abrade*(1.-.53*pressed)
        m.emit(s,w*.0127*scale,X+dx*4.,Z+dz*4.)
        m.emit(t,self.pulse.direct(u(.000067,.000177))*.041*scale,X,Z)
        self.tap(q,t,min(18.,j*pitch*.277),face,.0051*scale,life*.018,load)
        rod(m,d,q,e,free,(.0015+.0054*tooth)*scale*(1.-.95*pressed),load)
        # A longer, irregular response in the block below the pressing
        # face. This is dominant when the first few turns break through.
        if tooth>.66:
            tau=u(.000341,.00078)
            self.pulse.plate(m,self.bed,t,.034*scale,[X,0,Z],face,tau,short=True)
        jolt=unit(bp(self.pulse.direct(.00054),109,890))
        m.emit(t+.000133,jolt*.0068*scale,X*.74,Z*.74)
        if scale>.389 and u()<.46:
            m.rasp(t+u(.00036,life*.79),scale*.0081,X,Z,978,7115,.00202)


    def bed_of_bore(self,i,q,speed,slide,pressure):
        # Work sliding down the flank is converted to continuous roughness.
        m=self.m;d=self.d
        X,Z=q['x'],q['z']
        ref=32000 if d['aluminum'] else 48500
        axial=m.trace(pressure/ref)
        rate=m.trace(np.maximum(speed,0),.59)
        stick=gaussian_filter1d(pressure,1.627)
        grind=m.trace(np.abs(pressure-stick)/ref,.54)
        change=m.trace(slide,.57)
        work=sat(rate*(axial+.04)/9.)**.426
        drive=np.sqrt(sat(1.816*change+4.37*grind))
        # Once the shoulder is in, most of the load is carried by the
        # annulus and the thread is screened by the shoe. Noise from the
        # cutting edge is no longer radiated through an open gap.
        seal=m.trace(self.bolts[:,i,3])
        motor=work*(.25+.74*drive)*(1.-.862*seal)
        al=d['aluminum']
        body=m.noise(318,1536 if al else 1230)
        blade=m.noise(2152,9460 if al else 7163)
        hollow=unit(res(body,694 if al else 419,6.14))
        grit=m.noise(913,4504 if al else 3271)
        env=(.63+.22*m.noise(9,217)+.14*m.noise(113,537))*motor
        m.emit(0.,env*(.0068*body+.0058*grit+.0027*blade+.0039*hollow),X,Z)

    def crush(self):
        m,d=self.m,self.d
        p=self.pulse;u=m.u
        impact=m.at('shoulder')
        for i,q in enumerate(d['layout']):
            X,Z=q['x'],q['z'];push,angle,head,blend,r,w,h,lip=self.bolts[:,i].T
            speed=m.fps*np.gradient(push)
            slide=m.fps*d['R']*abs(np.gradient(angle))
            P=self.bore[:,i]
            self.bed_of_bore(i,q,speed,slide,P)
            for e in [a for a in m.events if a.get('bolt')==i]:
                t=e['t'];k=round(t*m.fps)
                free=max(.0,q['stand']-push[k])
                F=m.load[k]
                if e['kind']=='seat':self.head(q,e,free,F)
                if e['kind']=='thread':
                    j=e['tooth']
                    edge=(.33+.71*np.exp(-j*.15))*(1.-.65*blend[k])
                    self.rasp(q,e,free,F,speed[k],edge,slide[k])
                if e['kind']=='shoulder':
                    ts=t+u(.00011,.00387)
                    p.plate(m,self.ram,ts,.056*e['gain'],[X,0,Z],[0,1,0],u(.00039,.00079))
                    self.tap(q,ts,2.,[-.124,-1,.35],.017,u(.000237,.00044),1.)
                    m.rasp(ts,.029,X,Z,414,3387,.00329,.000271)
            # The wider shoulder is now producing a plastic indentation.
            # Drive a few local radial slips from the amount of metal swept
            # into the ridge and the motion against the die.
            travel=np.maximum.accumulate(head)
            shift=u(.11,.84)
            while shift<travel[-1]:
                t=np.interp(shift,travel,m.x)
                g=u(.0028,.0092)*(1.+.61*shift/d['seat'])
                a=u(-pi,pi)
                z=Z+np.sin(a)*d['cap'];x=X+np.cos(a)*d['cap']
                duration=u(.0024,.0174)
                r=times(duration)
                slip=m.noise(476,2472,len(r))
                v=unit(res(slip,u(619,1516),11.13))
                envelope=np.sin(pi*r/duration)**1.72
                m.emit(t,g*(.68*slip+.67*v+.72*m.noise(172,644,len(r)))*envelope,x,z)
                if g>.0077:
                    pulse=p.direct(u(.000196,.00056))
                    m.emit(t,g*1.93*pulse,x,z)
                    self.tap(q,t+u(.00021,.00061),.7,[x-X,-.8,z-Z],.44*g,.000187,1.)
                if g>.0104 and u()<.52:
                    r=times(u(.039,.093))
                    tone=(548. if d['aluminum'] else 396.)*u(.81,1.51)
                    wobble=(.923+.256*r/r[-1]+.114*m.noise(53,283,len(r)))
                    phi=phase(tone*wobble)
                    squeak=np.sin(phi)+.48*np.sin(2.17*phi+.381*m.noise(98,366,len(r)))
                    m.emit(t,g*.87*squeak*sat(np.sin(pi*r/r[-1]))**1.93,x,z)
                shift+=np.exp(m.rng.normal(-.647,.813))
            at=m.release+u(.016,.029)
            self.tap(q,at,1.,[.312,-1,-.611],u(.003,.0093),.00032,.16)
        # The shoulders meet the block together. Unlike a further series of
        # tooth contacts this is one relatively broad load step.
        if impact is None:raise ValueError('No shoulders in the trajectory')
        arr=m.force
        f=np.maximum(.0,np.gradient(gaussian_filter1d(arr,1.1)))
        range1=np.nonzero((m.x>=impact-.004)&(m.x<=impact+.076))[0]
        t=m.x[range1[f[range1].argmax()]]
        m.rasp(t,.052,6.,3.,344.,3915.,.0047)
        m.emit(t+.00032,p.direct(.000234)*.139,-7.,11.)
        p.plate(m,self.bed,t,.115,[11.,0.,8.],[.057,-1.,.06],.000797)
        m.rumble(t,.348,.0,4.,.48)
        # Lower frequencies transmitted into the block via the full
        # shoulder area when the top is no longer free to ring.
        ann=m.trace(np.mean(self.bolts[:,:,3],axis=1))
        drag=m.trace(sat(m.v/6.1),.75)
        grit=m.noise(213,1668)
        slide=unit(res(grit,748 if d['aluminum'] else 413,6.81))+.82*grit
        grain=m.noise(52,111)
        m.emit(0.,.0076*ann*drag*slide*(.81+.18*grain),2.,7.)
        # Low cabinet motion driven by pressure irregularity and approach.
        g=m.trace(np.abs(arr-gaussian_filter1d(arr,1.42))/np.max(arr),1.17)
        jolt=m.trace(sat(m.v/8.),2.18)
        work=(.48*m.trace(m.load)+.53*sat(g*82)**.58)*jolt
        girder=unit(res(m.Z(m.n),119. if d['aluminum'] else 96.,6.24))
        w=.37*girder+.56*m.noise(58,343)+.27*unit(res(m.Z(m.n),347.,8.19))
        m.emit(0.,work*w*.0108,1.,-6.)
        p.plate(m,self.ram,m.release+.019,.012,[7.,0.,1.],[.04,1.,.03],.000593,pressed=False)
        m.rumble(m.release+.018,.047,12.,-8.,.41)

def make(seed):
    m=recording('studs',seed)
    d,take=unpack(m.key)
    model=Desk(d,m,take)
    model.crush()
    print('source',octave(m.direct[:,0]))
    m.finish(wet=.617,ref=-17.9)

if __name__=='__main__':
    for s in sys.argv[1:] or (52,74):make(int(s))
