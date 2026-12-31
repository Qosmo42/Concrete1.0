"""Tangential drive of the spring modes during a continuous stroke."""
from field import *

def window_rms(x,seconds=.061):
    return np.sqrt(np.maximum(.0,uniform_filter1d(x*x,max(1,int(fs*seconds)))))

def oscillator(x,pitch,life):
    # Complex velocity-state resonator. Demodulation and a stable
    # integrator keep existing energy in phase while the pitch changes.
    angle=np.exp(1j*np.cumsum((2.*pi/fs)*pitch))
    a=np.exp(-1./(life*fs))
    env=signal.lfilter([np.sqrt(1-a*a)],[1.,-a],x*angle.conjugate())
    return (env*angle).real

def spread(m,w,x,z):
    # Short, overlapping physical packets retain part of an attack's
    # decay when individual contacts are spread apart for slow motion.
    hop=int(fs*.171)
    phase=np.arange(hop)/hop
    fade=.5-.5*np.cos(pi*phase)
    win=np.r_[fade,1.-fade]
    for i in range(-hop,len(w),hop):
        a=max(0,i);b=min(len(w),i+2*hop)
        chunk=w[a:b]*win[a-i:b-i]
        if np.max(abs(chunk))>.00001:
            m.emit(a/fs,chunk,x,z)

def drive(s,level):
    m=s.m
    rng=np.random.default_rng(278836 if s.cone else 170262)
    t=m.t
    stage=np.interp(t,m.x,s.q)
    v=m.trace(m.v,.91)
    press=m.trace(m.load,1.157)
    fresh=smooth((t-m.contact)/.052)*(1.-smooth((t-s.depart+.014)/.038))
    distance=np.cumsum(abs(v)*fresh)/fs
    zone=np.interp(stage,np.arange(len(s.d['f'])),s.d['deflection'])
    fromFloor=smooth(zone/.093)
    end=smooth((1.022-zone)/.088)
    texture=np.interp(distance,np.arange(0,distance[-1]+.7,.259),rng.normal(size=int(np.ceil((distance[-1]+.7)/.259))))
    contact=gaussian_filter1d(abs(texture),fs*.00271)
    speed=sat(abs(v)/47.)**.56
    loadTx=speed*(.28+.94*press)*fresh
    # Residual friction is predominantly low frequency, especially with
    # a powder coat. Intermittent sticking excites the first axial modes.
    torque=np.zeros_like(v)
    stops=np.zeros_like(v)
    for down in [True,False]:
        pos=m.contact if down else m.release
        limit=m.at('bottom') if down else s.depart
        u=pos+rng.uniform(.048,.201)
        while u<limit:
            duration=rng.uniform(.021,.199 if down else .09)
            weight=rng.uniform(.026,.74)**.914
            grain=rng.uniform(.003,.011)
            j=round(u*fs)
            b=min(len(t),j+round(1.71*duration*fs))
            x=t[j:b]-u
            gate=smooth(x/grain)*smooth((1.52*duration-x)/duration)
            torque[j:b]+=weight*gate
            # The speed of slipping grows as tangential strain releases.
            pitch=rng.uniform(94.,415.)*(.73+.37*gate)
            pitch*=1.+.089*unit(gaussian_filter1d(rng.normal(size=b-j),.0041*fs))
            grains=phase(pitch)
            stops[j:b]+=gate*weight*(.21*np.sin(grains)+np.sin(2*grains+.497)+.76*np.sin(4*grains))
            u+=duration+rng.uniform(.058,.39 if down else .13)
    # A common random driving force carries phase correlations from the
    # lower seat to the moving upper one. The response changes by mode.
    bands=[0,1,3,5,8,11,14,16,19,21,24,28,32,35]
    noise=rng.normal(size=m.n)
    drive=((.23+torque*4.231)*noise+.936*stops)*loadTx*(.335+1.064*fromFloor)*(.269+1.21*contact)
    channel=np.zeros((3,m.n))
    for i,k in enumerate(bands):
        freq=s.d['f'][:,k]
        pitch=np.interp(stage,np.arange(len(freq)),freq)
        # Loss of a freely moving turn raises damping rapidly. A moving
        # footprint suppresses high frequencies above about 3 kHz.
        shape=smooth((2114.-pitch)/948.)*smooth((pitch-47.)/106.)
        node=s.d['motion'][:,int(s.span*.875),:2,k]
        response=np.hypot(node[:,0],node[:,1])
        pickup=np.interp(stage,np.arange(len(freq)),response)
        strength=(.24+np.minimum(1.36,pickup*.72))*(155./(91.+pitch))**.27
        excitation=(drive+.19*rng.normal(size=m.n)*loadTx)*strength*shape*end
        duration=rng.uniform(.0073,.0387)*(.83 if not s.cone else 1.)
        ring=oscillator(excitation,pitch,duration)
        channel[i%3]+=ring*rng.uniform(.51,1.14)
    w=unit(bp(rng.normal(size=m.n),109,1738))
    w+=.18*unit(bp(rng.normal(size=m.n),1265,7655))
    rub=w*(.4+.87*torque)*contact*loadTx*(.136+.63*end)
    peak=lambda a:np.quantile(window_rms(np.sum(a,axis=0)),.986)
    base=peak(channel)
    PRINT=lambda name,w:print(name,*np.round(np.quantile(window_rms(w),[.13,.67,.86,.986,1]),4))
    PRINT('motion',np.sum(channel,axis=0));PRINT('rub',rub)
    for a,x,z in zip(channel,[-38.,19.,13.],[8.,-12.,29.]):
        spread(m,a*level('move',.0086 if s.cone else .0109)/max(base,.0001),x,z)
    spread(m,rub*level('skid',.00657 if s.cone else .00539)/max(np.quantile(window_rms(rub),.991),.001),-17,22)
