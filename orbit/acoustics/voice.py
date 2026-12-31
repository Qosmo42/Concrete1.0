"""Shared contact primitives for hand built objects. Each material supplies
its own spectrum, damping and impulse times. All phase is sample-continuous.
"""
from field import *
def recording(subject,seed):
    path=job_path(subject,seed)
    return Field(subject+'-'+str(seed),json.loads((path/'track.json').read_text()))
def modes(m,t,gain,x,z,spectrum,attack=.00009,rate=1,loss=1,scatter=.04,glide=0,bus=None):
    """spectrum = (frequency Hz, amplitude, amplitude decay time seconds)."""
    tau=max(row[2] for row in spectrum)*loss
    t0=times(min(.73,5.82*tau)+attack)
    phase=t0+glide*.0034*(1.-np.exp(-t0/.0034)) if glide else t0
    w=np.zeros_like(t0)
    phase=2*pi*phase
    for f,a,life in spectrum:
        frequency=rate*f*(1.+m.u(-scatter,scatter))
        if frequency>19600:continue
        decay=life*loss*m.u(.91,1.09)
        w+=a*m.u(.74,1.24)*np.sin(frequency*phase)*np.exp(-t0/decay)
    m.emit(t,w*smooth(t0/attack)*gain,x,z,bus=bus)

def friction(m,t,g,x,z,base,duration,low=327,high=6411,rough=.23,sharp=.48):
    # A line of microscopic sticking contacts. Local edge speed determines
    # the repetition frequency. Intervals are correlated, not Poisson noise.
    r=times(duration)
    f=base*(1+m.u(-.56,.61)*r/duration+rough*m.noise(9,61,len(r))+.46*rough*m.noise(135,358,len(r)))
    slip=np.floor(np.cumsum(np.clip(f,47,14800))/fs)
    impulses=np.flatnonzero(np.diff(slip)>0)
    if not len(impulses):return
    w=np.zeros_like(r)
    w[impulses]=m.u(.15,1.,len(impulses))
    y=unit(bp(w,low,high))
    y=sharp*y+(.82-sharp*.43)*m.noise(low,high,len(r))+.34*unit(res(y,min(high*1.21,base*m.u(2.,5.)),m.u(3.1,7.6)))
    structure=np.sin(pi*r/duration)**m.u(.63,1.53)*np.clip(.91+.33*m.noise(41,317,len(r)),.16,1.53)
    m.emit(t,g*y*structure,x,z)

def metal_tokens(seed):
    m=recording('coins',seed);rnd=m.rng;u=m.u
    for e in m.events:
        k=e['kind'];t=e['t'];g=e['gain'];x=e['x'];z=e['z']
        if k not in ('clink','give','cool'):continue
        i=e['m'];x=x*2.08+u(-11,11);z=z+u(-13,13)
        # Flexural ring order scales as gauge / radius^2; an adjacent
        # loaded disk damps it, and the stack has a shared longitudinal mode.
        f=(.8+e['height']*.078)*(11.2/e['radius'])**1.76*[6892,5237,5688][i]
        if k=='give':
            m.rumble(t,.164*g,x,z,.82)
            m.rasp(t,g*.106,x,z,549,2638,.0034)
            for j in range(4):
                start=t+rnd.exponential(.017)
                scale=g*u(.035,.147)
                friction(m,start,scale,x,z,u(308,1397),u(.0074,.044),high=6284)
                m.rasp(start,scale*.92,x,z,1771,10536,.0014)
            continue
        principal=k=='clink' and g>.43
        if principal:
            m.rumble(t,.927*g,x,z,.91)
            m.rasp(t,.19*g,x,z,681,4582,.0033)
            m.rasp(t,.128*g,x,z,1984,15884,.0016,.000078)
        resonances=[(594,.172,.02),(1182,.187,.024),(2198,.183,.019),(3539,.168,.027),
                    (f,.342,.031),(1.482*f,.164,.017),(2.71*f,.072,.0097)]
        modes(m,t,g*.71,x,z,resonances,loss=.81 if principal else .42 if k=='clink' else u(.63,.87),scatter=.018)
        m.rasp(t,g*.19,x,z,1887,12341,.00194,.000056)
    rate=m.read('radial')
    friction_rate=m.read('slip')
    d=rate**.54
    d=d/max(d)
    slip=sat(friction_rate/8.)**.67
    press=m.read('force')/195000.
    for j in range(len(m.frames)):
        if rate[j]<.06 or press[j]<.0005:continue
        t=m.x[j]+u(-.004,.004)
        x=u(-19,19);z=u(-16,16)
        if u(0,1)<(.09+.33*d[j]):
            a=u(.34,1.13)*(.028+.054*press[j])*(.51+.49*d[j])
            duration=u(.006,.056)
            friction(m,t,.67*a,x,z,u(212,578),duration,low=129,high=3699,rough=.184)
            f0=u(187,311)
            spectra=[(f0,.34,.0131),(f0*2.43,.51,.0069),(f0*3.67,.27,.0097),(2537,.274,.0074),(4792,.217,.0031)]
            modes(m,t,a,x,z,spectra,rate=1.06-d[j]*.23,glide=-.07)
        if u(0,1)<.34*d[j]*slip[j]:
            m.rasp(t,.056*slip[j],x,z,914,12197,.00208,.000064)
    for side in (-1,1):
        load=m.trace(press,2)
        boundary=m.trace(slip*d)
        rise=m.trace(sat(rate/27)**.74,1.32)
        pulse=np.maximum(0,.84+.33*m.noise(2,23)+.17*m.noise(71,324))
        y=(.019*m.noise(91,614)+.009*m.noise(557,2635))*boundary**.69*pulse
        y+=.022*rise*(.45*m.noise(74,541)+.55*unit(res(m.noise(138,883),193,3.86)))
        y+=.0027*m.noise(2742,9367)*boundary*pulse**1.8
        m.emit(0,y,side*22,7.)
    m.finish(.764,-18.93)

if __name__=='__main__':
    for seed in [52,36]:metal_tokens(seed)
