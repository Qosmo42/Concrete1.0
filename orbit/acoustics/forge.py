"""Hot forging. Hollow boom through the lower die, sliding transfer and
high-frequency mill scale, all timed from the coupled thermo-plastic job."""
from field import *
def run(seed):
    if (job_path('forge',seed)/'taps.json').exists():
        from heat_sound import prepare
        return prepare(seed)
    src=BAKE/'forge'/str(seed)
    data=json.loads((src/'track.json').read_text())
    m=Field('forge-'+str(seed),data)
    rng=m.rng;u=m.u
    def knock(ts,g,x,z):
        t=times(.33)
        h=np.zeros_like(t)
        for f,a,d in ((96.2,.23,.033),(162,.283,.044),(311,.168,.041),(484,.156,.032),(802,.082,.045),(1319,.16,.032),(2673,.075,.027),(4236,.048,.022)):
            h+=np.sin((2*pi*f)*t)*u(.86,1.14)*a*np.exp(-t/d)
        m.emit(ts+.00013,h*g*smooth(t/.00043),x,z)
    for e in m.events:
        g=e['gain'];t=e['t'];kind=e['kind']
        if kind=='dieTouch':
            gain=(.35+e['closure']/49)*g
            knock(t,gain,9*e['pass']-11,8.)
            m.rumble(t,gain*1.2,0,0)
            m.rasp(t,gain*.126,0,0,193,2448,.0044)
            m.rasp(t,gain*.083,0,0,1789,9137,.0025)
            m.rasp(t+.004,gain*.082,-12,23,79,362,.031,.0028)
        if kind=='recoil':
            knock(t,g*.52,11,6)
            m.rumble(t,g*.38,0,0,.32)
        if kind=='spall':
            for _ in range(min(6,e['n'])):
                w=t+rng.exponential(.0025)
                a=g*u(.27,.78)
                m.rasp(w,a,e['x'],e['z'],1487,14200,.00117,.000081)
                m.rasp(w,a*.49,e['x'],e['z'],809,3554,.00243,.00013)
        if kind=='scaleHit':
            # The heavier fragments excite similar die frequencies, but the
            # radiated tinkle of each individual scale dies within milliseconds.
            high=e['y']>6
            amp=g*(.74 if high else .52);x=e['x'];z=e['z']
            if np.hypot(x,z)>168:continue
            r=times(.051);v=np.zeros(len(r))
            for f,k in ((u(2520,3964),.34),(u(6224,10187),.39),(7211 if high else 5987,.3),(4311 if high else 3730,.17)):
                v+=np.sin(2*pi*f*r)*np.exp(-r/u(.0021,.0076))*k
            m.emit(t,v*amp,x,z)
            m.rasp(t,amp*.56,x,z,1103,9367,.0015)
    # Each patch opens by a different amount as the billet expands.
    # Excitation clusters follow the stepwise peel count.
    for t,n,e in zip(m.x,m.read('oxideCracks'),m.read('oxideHits')):
        for _ in range(rng.binomial(int(n),.45)):
            a=u(-pi,pi);x=24*np.cos(a);z=24*np.sin(a)
            m.rasp(t-u(0,.007),u(.005,.031),x,z,u(1528,4630),u(9210,15300),u(.00048,.0021),.000060)
        if e>4.e-7:
            m.rasp(t,.014*(e/8.e-7)**.47,u(-80,80),u(-80,80),1074,11820,.00364)
    forming=sat(m.trace('upsetRate',.69)/13)**.47
    slip=sat(m.trace('slipPower',2)/6)**.6
    pressure=m.trace(m.load,1.74)
    # Wide-band frame and low frequency loaded-hose sound rides the sliding
    # force rather than a free-running oscillator. Edge hiss cuts on lift-off.
    for direction in (1,-1):
        low=m.noise(45,408);tone=.36*unit(res(low,79,4.7))+.54*unit(res(low,144,6.1))+.21*unit(res(low,283,5.5))
        clatter=m.noise(762,3179)*.34+m.noise(257,1451)*.62
        rub=np.clip(1.+.39*m.noise(.87,15)+.16*m.noise(12,102),.13,2.3)
        rumble=(.026*low+.056*tone)*forming*(.51+.63*pressure)
        grind=clatter*slip*(.021+.008*pressure)*rub
        hiss=(m.noise(1203,11398)*.0058+m.noise(191,2536)*.0073)*np.sqrt(forming)*(.43+pressure)
        m.emit(0,rumble+grind+hiss,direction*25,17)
    m.finish(wet=.92,ref=-19.31)
if __name__=='__main__':
    for i in (52,23):run(i)
