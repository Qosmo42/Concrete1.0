"""Brittle sugar, yielding chocolate and the small detached flakes.
One emission per actual release. No nearest beat quantization. Pressure
release is partly shared by cracks at the same instant and nearby sites.
"""
from voice import *
from button_modes import response

def crowded(a,span=.018):
    # Finite temporal pooling on a much finer grid than the ram.
    grid=np.array([round(e['t']*2000.) for e in a])
    area=np.bincount(grid,minlength=grid.max()+round(span*5000)).astype(float)
    return np.maximum(1.,np.sqrt(2*pi)*span*2000.*gaussian_filter1d(area,span*2000.,mode='constant')[grid])

def ring(m,t,x,z,gain,spec,attack,ratio=1.,loss=1.):
    spec=spec[spec[:,2]>.00001]
    if not len(spec):return
    r=times(min(.078,6*np.max(spec[:,2])*loss+attack))
    f,A,tau=spec.T
    # A finite unloading time attenuates higher partials. A momentary
    # release of stress lets the remaining plate relax during the attack.
    F=f*ratio
    a=A/np.sqrt(1.+(f*attack*1.57)**4)
    r1=r-.017*.00073*(1.-np.exp(-r/.00073))
    y=np.sum(np.sin((2*pi*F)[:,None]*r1)*(a[:,None]*np.exp(-(1./(tau*loss))[:,None]*r)),axis=0)
    m.emit(t,y*gain*smooth(r/attack),x,z)

def run(seed):
    m=recording('dragee',seed)
    u=m.u; rng=m.rng
    spec,clock,scales=response(seed)
    shells=seed==52
    breaks=[e for e in m.events if e['kind'] in ('peel','snap')]
    assert len(clock)==len(breaks)
    assert np.max(abs(clock-[e['t'] for e in breaks]))<1.e-6
    ratio=1. if shells else .746
    # Plate driven by a very small area. Damping depends on contact
    # with the mass of other pieces. Use the same plate for both sizes.
    face=[(383,.154,.0112),(912,.25,.0082),(1686,.196,.0075),(2665,.221,.0061),
          (3976,.177,.0057),(5234,.146,.0051),(8071,.105,.0022),(10386,.071,.0017)]
    deck=[(219,.27,.0103),(465,.17,.0086),(724,.31,.0069),(1936,.257,.0076),(3887,.186,.0041),
          (6719,.118,.0028)]
    modes(m,m.contact,.074,0.,3.,face,attack=.00019,loss=.76)
    ring(m,m.contact,0.,3.,.214,spec[len(scales)-1],.000085,loss=1.57)
    m.rasp(m.contact,.029,0,2,771,3953,.0019)
    # Preparatory chatter. Only a few of the pieces actually move. The
    # four large ones rock together instead of a continuous rattle.
    for e in m.events:
        if e['kind']!='roll':continue
        x,z,t=e['x'],e['z'],e['t'];a=e['gain']
        a*=.095*u(.52,1.16)
        ring(m,t,x,z,a,spec[rng.integers(len(scales))],.000077,loss=1.72)
        modes(m,t,.59*a,x,z,face,attack=.00019,rate=u(.91,1.19),loss=u(.51,1.08))
        m.rasp(t,.27*a,x,z,771,3791,u(.0012,.0023))
    # Shear faults have a small number of audible crack fronts.
    # Form correlated chains of flaws with a finite time between chips.
    bridge=crowded(breaks,.0088)
    cluster=crowded(breaks,.037)
    last=np.full(len(scales),-.3)
    track=np.zeros(len(m.x))
    for j,e in enumerate(breaks):
        k=e['item'];x,z,t=e['x'],e['z'],e['t'];shell=e['kind']=='peel'
        local=sat((t-last[k])/.037)
        last[k]=t
        # A new slit radiates more effectively than closely connected
        # branches. Reduce pressure density smoothly in a closing pile.
        power=np.clip(e['work']/(.0042 if shell else .034),.046,4.)**.331
        power*=np.clip(e['area']/4.93,.34,2.)**.26
        vol=power*(.68+.46*local)*(1.64/(.64+bridge[j]))**.293
        vol*=(3./(2.+cluster[j]))**.144*u(.69,1.21)
        x0=x+u(-.63,.63);z0=z+u(-.63,.63)
        g=vol*(.237 if shell else .137)
        dt=u(.000032,.000071) if shell else u(.000065,.00014)
        ring(m,t,x0,z0,g,spec[len(scales)+j],dt,loss=1.31 if shell else 1.08)
        # Actual sub-mm bevel and flake contacts before the core yields.
        r=times(.037)
        mask=np.exp(-r/u(.00096,.00347))*smooth(r/dt)
        main=u(2786,5116) if shell else u(1241,2451)
        main*=ratio
        wait=u(.00032,.00121)
        samples=np.cumsum(rng.exponential(wait,size=rng.integers(5,14)))
        src=np.zeros(len(r));n=(samples*fs).astype(int);n=n[n<len(r)]
        src[n]=u(.12,.84,len(n))*np.exp(-samples[:len(n)]/.0061)
        src[0]=1.
        shape=main*(1.-u(.019,.121)*np.exp(-r/.00061))
        zeta=phase(shape)
        # Short low-Q resonance driven by impulses from the weak sugar
        # joints and the grainy, much more heavily damped chocolate.
        cavity=(np.sin(zeta)+.381*np.sin(zeta*1.717)+.26*np.sin(zeta*2.47))*mask
        y=signal.fftconvolve(src,cavity)[:len(r)]
        grit=m.Z(len(r))*np.minimum(1.,np.abs(y)+mask*.52)
        v=y*.56+bp(grit,978 if shell else 516,11783 if shell else 5342)*.47
        m.emit(t,v*(.122 if shell else .124)*vol,x,z)
        if not shell:
            # Partial failure squeezes crumbs between the stiffer outer
            # faces. Bursts lose their edge as the gap closes.
            m.rasp(t,.046*vol,x,z,299,1812,u(.0019,.0047),.000287)
            dt=u(.00031,.0016)
            speed=u(384,1072)*ratio
            rebound=np.sin(2*pi*speed*r)*(1.+.48*m.noise(172,479,len(r)))
            decay=smooth(r/.00037)*np.exp(-r/u(.0021,.0054))
            m.emit(t+dt,.096*vol*decay*rebound,x,z)
            if local>.35:
                modes(m,t,vol*.059,x,z,deck,attack=.00046,loss=.617)
        track[min(len(m.x)-1,round(t*m.fps))]+=vol*vol
    touches=[e for e in m.events if e['kind']=='skit']
    density=crowded(touches,.016)
    for e,n in zip(touches,density):
        k=e['item'];x,z,t=e['x'],e['z'],e['t'];shell=e['shell'];steel=e['steel']
        speed=sat(e['speed']/155.)
        g=(.074+.79*e['gain'])*(.188+.871*speed)*(.82 if shell else .57)
        g*=u(.41,1.51)*(2./(1.+n))**.258
        if steel:
            modes(m,t,.318*g,x,z,face,attack=.000109,rate=u(.991,1.012),loss=u(.58,1.31))
            m.rasp(t,.069*g,x,z,1074,8056,.00113,.000048)
        if shell:
            pitch=u(3679,6983)*ratio
            modes(m,t,.314*g,x,z,[(pitch,.733,.00146),(pitch*1.863,.336,.00109)],attack=.000062)
        else:m.rasp(t,.147*g,x,z,527,4529,u(.000817,.00291))
    rolling=m.trace(m.read('roll'),1.61)
    shift=m.trace(m.read('chatter'),1.18)
    sliding=m.trace(m.read('shear'),1.89)
    settle=m.trace(np.sqrt(gaussian_filter1d(track,2.786)),1.04)
    for side in [-1.,1.]:
        a=sat(.66+.41*m.noise(19,116)+.17*m.noise(129,712))
        base=.0067*m.noise(167,982)+.00223*m.noise(731,2716)+.00062*m.noise(2126,5751)
        body=(.73*rolling+.32*settle+.79*shift+.46*sliding)*base
        ice=unit(bp((u(0.,1.,m.n)**91)*m.Z(m.n),1661,7888))
        flake=(.47*shift+.69*sliding+.446*settle)*(.0034*ice+.00241*m.noise(1782,5891))
        m.emit(0,a*(body+flake),37.*side,11.)
    m.direct-=.149*bp(m.direct,3873,11841)
    m.finish(.537,-21.36)
if __name__=='__main__':
    for key in sys.argv[1:] or ['52','73']:run(int(key))
