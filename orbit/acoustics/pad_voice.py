"""The copper run. A creep/sliding bed follows two separate dissipations.
Small groups of contact breakaways excite both bolted tools. The pickup
relay occurs during the hold. All sound is generated at the session rate.
Projection, event density, resonator damping and levels are artistic choices.
"""
from steel_voice import *
from types import SimpleNamespace

def seat(s):
    m=s.m;t=m.at('contact')
    # Low speed seating on a damped, initially loose blank. The contact is
    # established under the ram, with no bounce from a freely falling ball.
    for delay,tau,gain in [(0.,.000128,1.),(.000351,.000148,.42),(.00147,.000419,.14)]:
        s.pulse.plate(m,s.head,t+delay,.186*gain,[.0,41.,.0],[.0,1.,.0],tau,pressed=True)
        s.pulse.launch(m,t+delay,.214*gain,tau,.0,.0)
        s.pulse.plate(m,s.anvil,t+delay+.000012,.061*gain,[.0,.0,.0],[.0,-1.,.0],tau+.000295,pressed=True)
        s.pulse.plate(m,s.deck,t+delay+.000123,.196*gain,[.0,.0,.0],[.0,-1.,.0],tau+.000073,pressed=True)
    m.rumble(t,.19,.0,.0,.68)
    m.rasp(t+.0001,.057,0.,0.,653,8523,.00273,.000074)
    for angle,u,v in ((.0,.00156,.067),(2.4,.00339,.053),(5.13,.00744,.023)):
        s.pulse.plate(m,s.deck,t+u,v,[91.*np.cos(angle),0.,91.*np.sin(angle)],[.07,-1.,.05],.00025,pressed=False)
        m.rasp(t+u,v*.34,-5.,-1.,263,2884,.00268,.00028)

def contact_packets(s):
    """Sample a smooth random train with the integrated friction work at
    each interface as clock. Positions are picked from that same FE step
    in proportion to energy, not uniformly across the contact patch."""
    m=s.m;u=m.u
    a=s.a
    for j in (0,1):
        dw=a['friction'][:,:,j]
        steps=a['ts'].copy()
        course=dw.sum(axis=1)
        # The increments at rest are tiny. Never interpolate a new arrival
        # across the dwell or into the free magnet travel.
        for after in [False,True]:
            mask=steps>m.release if after else steps<=m.release
            indexes=np.where(mask&(course>1.e-12))[0]
            work=np.cumsum(course[indexes])
            slope=np.diff(work,prepend=0.)
            weights=slope**.633
            weights/=weights.sum()
            count=(77 if after else [1662,1174][j])
            indices=m.rng.choice(indexes,count,p=weights,replace=True)
            for idx in np.sort(indices):
                k=np.searchsorted(indexes,idx)
                h=idx-1
                t=steps[idx]
                t0=max(steps[h],m.release if after else m.at('contact'))
                start=u(t0,t)
                angle=u(-pi,pi)
                radius=m.rng.choice(a['radius'][idx,:,j],p=dw[idx]/course[idx])
                x=radius*np.cos(angle);z=radius*np.sin(angle)
                tau=u(.000094,.000372) if j==0 else u(.000155,.000618)
                # A burst combines roughly correlated microscopic sites.
                power=np.sqrt(slope[k]/(weights[k]*count))
                power*=u(.18,.69)*(1.+2.34*u()**5)
                power*=1.27 if after else 1.
                yield j,start,x,z,tau,power

def rub(s):
    m=s.m
    pulses=s.pulse
    for j,t,x,z,tau,g in contact_packets(s):
        if j==0:
            pulses.launch(m,t,g*.061,tau,x,z)
            if g>.034:
                pulses.plate(m,s.head,t,g*.076,[.075*x,0,.075*z],
                            [-.051*x,1.,-.051*z],tau*1.06,short=True)
        else:
            pulses.launch(m,t,g*.047,tau,x,z)
            if g>.021:
                pulses.plate(m,s.anvil,t,g*.035,[x,0.,z],[.048*x,-1.,.048*z],tau,short=True)
            if g>.14:
                pulses.plate(m,s.deck,t+.000138,.104*g,[x,0,z],[.038*x,-1.,.038*z],tau*1.29,short=True)

def action(s):
    m=s.m
    # Broad, low emission scales with the plastic work rate. It stops at
    # constant depth. No tonal wind-up on a synthetic oscillator.
    def power(k):
        imp=np.maximum(0.,np.gradient(m.read(k),m.x))
        imp=gaussian_filter1d(imp,.87)
        return m.trace(sat(imp/max(imp))**.54,.2)
    strain=power('plastic')
    skidding=power('slip')
    dr=m.trace('upset')
    for side in (-1,1):
        breath=np.clip(.98+m.noise(6.,32.)*.189+m.noise(37.,74.)*.073,.15,1.84)
        pressure=m.noise(43.,292.)*.0037+unit(res(m.noise(141.,637.),218.,4.2))*.00213
        slide=m.noise(273.,981.)*.00381+m.noise(851.,3164.)*.00147+m.noise(2634.,7288.)*.00081
        valve=m.noise(113.,646.)*.00123
        m.emit(.0,breath*(strain*(pressure+valve)+slide*skidding*(1.-.243*dr)),side*9.14,-4.)
    # Whole joint stick/slip produces a few rapidly diminishing creaks as
    # annular contact moves outwards. Small high asperities break away first.
    peaks=s.a['plastic']**.51
    peaks[s.a['ts']>m.release]=0.
    knots=m.rng.choice(len(peaks),12,p=peaks/peaks.sum(),replace=False)
    for i in np.sort(knots):
        t=s.a['ts'][i]
        k=round(t*fs)
        force=strain[k]
        phi=m.u(0.,2*pi)
        r=m.u(2.,10.)
        x=r*np.cos(phi);z=r*np.sin(phi)
        gain=m.u(.045,.171)*(.29+.72*force)
        tau=m.u(.036,.172)
        n=int(m.u(5,15))
        lowest=m.u(.000267,.00041)
        for j in range(n):
            f=j/(n-1)
            dt=tau*f**1.391*m.u(.976,1.056)
            level=gain*m.u(.34,1.)*(1.-.83*f**.91)
            pulse=lowest*(1.-.59*f)*m.u(.74,1.54)
            s.pulse.plate(m,s.anvil,t+dt,level*.063,[x,0.,z],[0.,-1.,0.],pulse,short=True)
            s.pulse.plate(m,s.deck,t+dt+.00018,level*.491,[x,0.,z],[.02*x,-1.,.02*z],pulse+.00024,short=True)
            s.pulse.launch(m,t+dt,level*.169,pulse,x,z)
        m.rasp(t+.000119,gain*.167,x,z,472,2753,.00648,.00021)

def gall(s):
    # Local asperity junctions nucleate, tighten and then creep away.
    # Uneven, short slip trains filtered through the clamped structure.
    m=s.m
    rates=np.maximum(.0,np.diff(m.read('slip'),prepend=0.))
    weights=rates**.331
    weights[m.x>m.at('bottom')-.112]=0.
    points=m.rng.choice(len(m.x),23,p=weights/weights.sum(),replace=False)
    for index in np.sort(points):
        stamp=m.x[index]
        size=m.u(.021,.095)
        dur=times(size)
        d=dur/size
        work=m.force[index]/max(m.force)
        beta=m.u(.44,1.71)
        loud=m.u(.0031,.017)*(1.+.57*work)
        x=m.u(-12.,12.)
        z=m.u(-8.5,8.5)
        attack=m.u(.13,.64)
        release=m.u(.3,.73)
        amp=smooth(d/attack)*smooth((1.-d)/release)
        drag=m.u(154.,449.)*(1.+m.u(-.68,.42)*d)
        err=m.noise(12.,71.,len(d))*.152+.075*m.noise(29.,224.,len(d))
        frequency=np.maximum(83.,drag*(1.+err))
        teeth=np.zeros_like(d)
        passage=np.cumsum(frequency)/fs
        hits=np.flatnonzero(delta(np.floor(passage))>0)
        teeth[hits]=m.u(.21,1.,len(hits))
        if len(hits)>2:
            grit=m.noise(278.,4291.,len(d))
            friction=unit(bp(teeth,97.,4982.))
            buzz=unit(res(friction,704.,5.27))
            tone=unit(res(friction,2512.+391.*work,9.81))
            grain=unit(res(friction,8911.*beta,5.6))
            packet=.31*buzz+.17*tone+.072*grain+.348*friction+.189*grit
            m.emit(stamp,packet*amp*loud,x,z)
            m.emit(stamp+.000396,amp*unit(res(buzz,292.,3.36))*.327*loud,x*.37,z*.68)

def pickup(s):
    m=s.m;p=s.pulse
    t=m.at('solenoid');t1=m.at('clear')
    # A small relay closing and settling, separated from the sound of the
    # large return valve. A stationary DC magnet does not make a motor sound.
    for i,(a,level) in enumerate([(-.0091,.231),(.0,1.),(.00173,.459),(.00233,.192),(.00292,.089)]):
        x=-27.;z=3.19
        tau=m.u(.000076,.00026)
        p.launch(m,t+a,.084*level,tau,x,z)
        p.plate(m,s.head,t+a,.069*level,[x*.663,0,z],[.186,1.,-.143],tau,short=i!=1,pressed=True)
        m.rasp(t+a+.000071,.024*level,x,z,1834,13681,.00093,.00005)
    # The copper relaxes and the magnetic tool takes the ball away. No
    # material collision is synthesized after the measured separation.
    p.plate(m,s.deck,t+.00165,.077,[-56.,0.,3.],[.342,.728,-.14],.000208,pressed=True)
    m.rumble(t+.00087,.051,-24.,3.,.59)
    tr=m.release
    m.rumble(tr+.007,.079,1.3,-2.6,.53)
    for a,g in [(.0049,.049),(.017,.024),(.021,.015),(.073,.019),(.081,.014)]:
        p.plate(m,s.deck,tr+a,g,[.0,.0,0.],[.0,1.,.0],.000529,short=True)
    p.plate(m,s.head,t1-.00041,.027,[0.,0.,0.],[.0,1.,.0],.000187,pressed=True)
    p.plate(m,s.anvil,t1-.000362,.023,[1.4,.0,.0],[.05,1.,.0],.000192,pressed=False)
    p.launch(m,t1-.000347,.047,.000185,.0,-.42)
    m.rasp(t1-.000364,.011,1.8,-.3,971,7734,.00123,.000066)

def collar(s):
    """The polar contact closes, grows and unloads as an annulus. A
    thin, work-hardened copper ridge grates on the withdrawing ball.
    The ball remains damped by the magnet after it leaves the seat."""
    m=s.m;u=m.u
    tc=m.at('contact')
    spectrum=[(1129,.162,.0131),(3173,.32,.0094),(6121,.15,.0056),(11581,.087,.00324)]
    modes(m,tc,.157,0.,0.,spectrum,scatter=.0028)
    # Short local plastic slips travel around a ring of increasing radius.
    time=s.a['ts']
    work=s.a['friction'][:,:,0]
    energy=np.sum(work,axis=1)
    mask=(time<m.at('bottom')-.061)&(time>tc+.031)
    levels=np.sqrt(energy*mask)
    ids=np.sort(m.rng.choice(len(time),31,replace=False,p=levels/levels.sum()))
    for j in ids:
        angle=u(-pi,pi)
        r=m.rng.choice(s.a['radius'][j,:,0],p=work[j]/energy[j])
        x=r*np.cos(angle);z=r*np.sin(angle)
        stretch=sat(r/11.)
        t=time[j]
        length=u(.016,.121)*(.6+.4*stretch)
        g=(.00142+.00847*levels[j]/np.max(levels))*u(.42,1.4)
        friction(m,t,g,x,z,u(174.,485.)*(1.33-.54*stretch),length,276,4083,.227,.613)
        # More pressure damps the in-plane flexural modes.
        if g>.006:
            f=(1.17-.33*stretch)*u(.967,1.03)
            modes(m,t,g*2.38,x,z,[(432,.55,.021),(953,.87,.017),(1831,.29,.0081)],
                  attack=.00044,rate=f,loss=1.-.64*stretch,scatter=.012,glide=.034)
    # On return the gleaming narrow lip is the last part released.
    stop=m.at('clear')
    for i in range(10):
        q=i/9.
        x=9.*np.cos(i*2.77);z=9.*np.sin(i*2.77)
        friction(m,stop-.108+.087*q,.003+.007*q,x,z,328.+463.*q,.0194,421,6913,.24,.671)
    modes(m,stop-.000203,.156,1.,1.,spectrum,rate=.814,loss=.732,scatter=.004)
    m.rasp(stop-.00046,.081,-2.,1.,674,7826,.00324,.000113)
    s.pulse.plate(m,s.anvil,stop-.00048,.032,[-7.,0.,5.],[.3,1.,-.23],.000182,pressed=False)

def copper():
    m=recording('bearing',26)
    folder=BAKE/'bearing'/'26'
    s=SimpleNamespace(m=m,pulse=Pressure(),head=Radiator(42.94,10,11.32),anvil=Radiator(),deck=Deck(),
                      a=dict(np.load(folder/'slip.npz')))
    toolingLoss(s.head,s.anvil)
    dry,stage=balance(m,folder)
    stage('seat',.821,lambda:seat(s))
    stage('slip',.389,lambda:rub(s))
    stage('draw',.502,lambda:action(s))
    stage('coil',1.035,lambda:pickup(s))
    stage('gall',.187,lambda:gall(s))
    stage('collar',.147,lambda:collar(s))
    m.direct[:]=dry
    m.finish(.691,-24.1)
if __name__=='__main__':copper()
