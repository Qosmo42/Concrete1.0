"""Local compliance at the bark, and audible slip events at an inclined
contact. The orthotropic modal bank supplies the much brighter component."""
from field import *
from helix_motion import oscillator

def shape_wave(w,tau):
    t=np.arange(len(w))/fs
    g=smooth(t/.000134)*smooth((t[-1]-t)/(.16*t[-1]))
    return w*g*np.exp(-t/tau)

def thock(s,e,g):
    t=e['t'];x=e['x'];z=e['z']
    # The effective mass of an eccentric impact can be much smaller
    # than the translation mass of a free log.
    M=e['energy']*2.*1.e6/max(1.,e['speed']**2)
    o=s.birch
    rng=s.texture
    u=rng.uniform
    load=np.clip(np.sqrt(e['speed']/761.),.34,1.472)
    patch=u(7.46,25.8)*load
    skin=(.0021 if o else .0047)
    soft=(84.6e6 if o else 63.7e6)*patch*1.e-6/skin
    elastic=1./(1./soft+1./3.13e6)
    f=np.clip(np.sqrt(elastic/max(.026,M))/(2*pi),176.,667.)
    T=times(.129)
    touch=np.clip(1./(f*3.71),.00031,.00146)
    # With plastic collapse of cells the contact force rises quickly
    # and relaxes through a sequence of shorter returns.
    core=np.sin(pi*sat(T/touch))**2
    force=core+np.interp(T-touch*.772,T,core,left=0.)*u(.104,.427)
    flow=np.gradient(force)
    velocity=unit(bp(flow,85,1746))
    texture=rng.standard_normal(len(T))
    surface=bp(texture,294,3847)
    rumble=unit(bp(texture,89,838))
    hammer=unit(res(velocity,f*u(.91,1.21),u(2.21,3.73)))
    # Energy spread across a moving line of support lifts the very low
    # frequency radiation, even when a single patch is quite dry.
    w=.316*norm(hammer)+.23*norm(velocity)
    for q,a,k in [(1.,.479,4.13),(1.923,.34,4.71),(3.178,.21,3.21),(4.61,.174,4.66)]:
        x0=f*q*u(.83,1.28)
        y=res(.337*velocity+rumble+.661*surface,x0,k)
        w+=a*norm(shape_wave(y,.00973*u(.79,1.41)))
    # Machinery at the ram mounting takes up some low energy.
    rub=norm(shape_wave(rumble,.0161))
    sound=norm(w+.268*rub)
    s.m.emit(t,g*sound,x,z,near=.766)
    delayed=norm(shape_wave(bp(rng.standard_normal(len(T)),134.,1587.),.00573))
    s.m.emit(t+u(.00048,.00241),g*.263*delayed,x,z,near=.842)

def texture(s,knob):
    m=s.m;d=s.texture
    r=d.uniform
    load=m.read('force')
    strain=m.read('front')
    height=97.41 if s.birch else 110.78
    # Axial slip excites a chorus of short, irregular contacts. A
    # neighbouring patch takes over when a local group of fibres fails.
    peaks=sorted([e for e in m.events if e['kind']=='cleave'],key=lambda e:e['t'])
    for j,e in enumerate(peaks):
        if j in ([0,2,4,8]if s.birch else [0,2,5]):continue
        period=r(.064,.207 if s.birch else .281)
        t=max(m.contact+.064,e['t']-.87*period)
        end=min(s.part+.014,e['t']+.23*period)
        if end-t<.028:continue
        T=times(end-t)
        a=T/(end-t)
        phase=m.x
        motion=np.interp(t+T,phase,load,0.)
        crack=np.interp(t+T,phase,strain)
        dwell=motion/max(load)
        dP=np.gradient(motion)
        peak=dwell**.46*(.56+.63*sat(abs(dP)/2.))
        base=207.61 if s.birch else 149.74
        f=r(.61,1.63)*base
        tremor=unit(gaussian_filter1d(d.normal(size=len(a)),.004713*fs))
        v=f*(.672+.42*np.sqrt(dwell)+r(.048,.413)*a+.133*tremor)
        zeta=d.normal(size=len(a))
        clock=np.cumsum(np.maximum(37.,v*(1.+zeta*r(.26,1.21))))/fs
        hits=np.where(np.diff(np.floor(clock))>0)[0]
        if len(hits)<2:continue
        drive=np.zeros_like(a)
        drive[hits]=r(.16,1.,len(hits))**1.36*r(1.,1.523)
        drive+=np.roll(drive,13)*.361+np.roll(drive,27)*.211
        drive+=d.normal(size=len(T))*.0113
        # The radiating modes are selected from this opening state.
        snap=np.abs(s.aperture-np.median(crack)).argmin()
        modes=s.d['freq'][snap]
        modulation=unit(gaussian_filter1d(d.normal(size=len(a)),.0114*fs))
        waves=np.zeros_like(a)
        for k in [0,3,5,6,8]:
            pitch=modes[k]*r(.91,1.08)*(1.+.062*modulation-.021*tremor)
            y=oscillator(drive,pitch,r(.00112,.00571))
            waves+=unit(y)*r(.31,.87)*(475./modes[k])**.31
        high=bp(drive,384,4713)
        low=bp(drive,107,731)
        moving=.306*unit(waves)+.416*unit(low)+.211*unit(high)
        gate=.5+.5*np.sin(pi*np.minimum(1.,a*1.05))
        contour=smooth(a/.51)*smooth((1.-a)/.39)*peak*gate*(.81+.26*modulation)
        amplitude=knob('groan',.0367 if s.birch else .0538)*(.481+.61*d.random())*(.76 if s.birch else 1.16)
        w=amplitude*moving*contour
        m.emit(t,w,e['x']+r(-24.,27.),e['z'])
