"""Fracture and shuffling of thin, porous snack shells.
A short flexural click and a spray of smaller pore-wall failures share the
opening time of each severed bond. Their lengths scale with its perimeter.
"""
from voice import *
def mix(seed):
    m=recording('chips',seed)
    u=m.u;rng=m.rng
    shell=[(581,.112,.0047),(1133,.212,.00364),(1698,.193,.0032),(2611,.236,.0028),
           (3913,.265,.0023),(5228,.173,.00174),(7626,.158,.00154),(10294,.116,.00122),(14479,.071,.00113)]
    # Local modes are broad and short with very little ringing. Small
    # inharmonic splinters break up the pressure front within a millisecond.
    def flake(t,x,z,v,span,depth,brightness,grind):
        rate=u(.787,1.241)*brightness
        a=max(.23,min(1.21,span**.29))
        modes(m,t,x=x,z=z,gain=.447*v,spectrum=shell,attack=u(.000036,.00014),rate=rate,
              loss=u(.53,1.16)*a,scatter=.143,glide=u(-.08,.18))
        r=times(.0128*a)
        w=np.zeros(len(r))
        nf=int(u(6.,19.)*a)
        onset=(rng.exponential(.00091*a,nf)*fs).astype('i').clip(0,len(w)-2)
        impulses=rng.laplace(.0,.74,nf)
        k=onset.argsort()[0]
        impulses[k]=u(1.27,2.66)
        np.add.at(w,onset,impulses)
        wave=unit(bp(w,866.*rate,min(18170.,14430*rate)))
        coarse=unit(res(wave,2658*rate,u(1.56,3.78)))
        middle=unit(res(wave,6429*rate,u(1.9,5.48)))
        w1=(.16*wave+.084*coarse+.075*middle)*np.exp(-r/(.0018*a))
        w2=m.noise(1327,14832,len(r))*np.exp(-r/(.00213*a))*.19
        m.emit(t,v*.538*(w1+w2),x,z)
        m.rasp(t,.221*v*depth,x,z,352,2127,.00367*a,.000144)
        if grind:
            for j in range(rng.integers(1,5)):
                onset=t+rng.exponential(.0057)
                m.rasp(onset,.087*v*u(.43,1.24),x,z,u(561,1272),u(5245,12682),u(.00081,.00321),.000071)
    pitch={}
    for e in m.events:
        kind=e['kind'];t=e['t'];x=e['x']*1.46;z=e['z']*1.27;v=e['gain']
        if kind=='contact':
            m.rumble(t,.106,0,0,.341)
            for j in range(13):
                flake(t+.011*j+u(-.004,.003),u(-28,28),u(-16,16),u(.008,.066),.624,.62,1.31,False)
        elif kind=='snap':
            i=e['layer']
            if i not in pitch:pitch[i]=u(.83,1.18)
            a=max(.29,e['width']/6.)
            f=pitch[i]/a**.134
            g=(v**1.92)*u(.471,1.316)
            # Outer cracks are exposed to the microphones. The insides of
            # the stack attenuate high frequencies and the first impulse.
            exposed=sat((np.hypot(x,z)-23.)/21.)
            span=1.-sat((t-.94)/2.5)
            weight=(.226+.732*exposed)*(.84+.379*span)
            # A panel loses its own flexural resonance as it disintegrates.
            weight*=u(.36,1.09)*(.81 if i%4==3 else 1.)
            flake(t,x,z,g*weight,a,1.37-.54*exposed,f*(.89+.21*exposed),g>.38)
            if g>.56:
                m.rasp(t+.00043,.111*g*weight,x,z,189,1237,.00512,.00029)
                friction(m,t+.0009,.039*g,x,z,u(484,2363),u(.0047,.0213),482,9491,.451,.412)
                if g>.83:m.rumble(t,.143*g*weight,x,z,.33)
        elif kind=='flit':
            scale=np.clip((.051/e['mass'])**.19,.72,1.56)
            g=v*u(.283,.761)
            if e['clatter']:
                modes(m,t,.136*g,x,z,shell,rate=1.09*scale,loss=.813,scatter=.137)
                m.rasp(t,.119*g,x,z,2136,15291,.00183,.000061)
            if v>.212 or u()<.086:
                friction(m,t,.13*g,x,z,u(383,1658),u(.008,.044),917,11381,.56,.366)
        elif kind=='crumb':
            m.rasp(t,.57*v,x,z,783,10657,.00232,.000094)
    # A soft bed of flake-on-flake scrapes moves with the tooling; the
    # crunchy impacts above have their own timing independent of this bed.
    q=m.trace(m.read('intact'))
    load=m.trace(m.read('force'))
    activity=sat((q[0]-q)/q[0])
    work=sat(abs(m.trace(m.v))/18.)*sat(load/5.)**.41
    for x in [-36.,36.]:
        p=np.clip(1.+.33*m.noise(6,41)+.347*m.noise(76,293),.0,1.99)
        ambient=.63*m.noise(189,1661)+.59*m.noise(1279,6804)+.34*m.noise(5949,12381)
        m.emit(0,.027*(.53+.57*activity)*p*ambient*work,x,u(-18,23))
    # Isolated stress drops are louder than a sustained soft shower.
    force=m.trace(m.read('force'))
    release=np.maximum(0.,gaussian_filter1d(force,fs*.011)-gaussian_filter1d(force,fs*.00143))
    gaps=np.clip(.635+.257*m.noise(2,9)+.106*m.noise(12,26),.29,1.11)
    accent=(gaps+.457*sat(release/1.7)+.276*(1.-sat((m.t-1.12)/.677)))
    m.direct*=accent[:,None]
    mids=bp(m.direct,248,4437)
    m.direct=.72*m.direct+.47*mids+.18*bp(m.direct,316,1632)
    m.finish(.59,-17.38)
if __name__=='__main__':
    for a in sys.argv[1:] or ['52','83']:mix(int(a))
