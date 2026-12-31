"""Alternating crest engagement and shoulder contact in a ductile block."""
from voice import *

def bake(seed):
    m=recording('studs',seed)
    copper=seed==74
    u=m.u;rng=m.rng
    # A shorter cantilever as each threaded shank disappears into its pilot.
    for e in m.events:
        t=e['t'];x=e['x'];z=e['z'];g=e['gain'];k=e['kind']
        if k=='seat':
            m.rumble(t,g*.826,x,z)
            steps=[(353,.21,.032),(916,.28,.019),(1584,.17,.033),(2726,.34,.041),(4447,.23,.018),(7602,.11,.026),(9263,.054,.019)]
            modes(m,t,g*.67,x,z,steps,.00012,u(.89,1.063),.75 if copper else 1.,.021)
            m.rasp(t,.118*g,x,z,546,9822,.0032)
            m.rasp(t,.073*g,x,z,176,1283,.011,.00033)
        if k=='thread':
            i=e['tooth']
            g=g*(.78 if copper else 1.)
            t0=t-.0032
            m.rasp(t0,g*.76,x,z,1734,13348,u(.00108,.0028))
            m.rasp(t0+.00035,g*.55,x,z,476,5167,.0034)
            f0=u(621,1490)*(1+.026*i)
            modes(m,t,g*.47,x,z,[(f0,.415,.0081),(f0*1.79,.32,.009),(f0*3.42,.22,.004)],glide=-.08)
            if u(0,1)<.72:
                base=u(217,487)*(1.+.044*i)
                duration=u(.012,.067);start=max(m.contact,t-duration*.91)
                friction(m,start,.47*g,x,z,base,duration,158,5661,.226,.68)
            for j in range(rng.integers(2,6)):
                m.rasp(t+rng.exponential(.004),u(.067,.39)*g,x,z,1476,10620,.00153,.000046)
        if k=='shoulder':
            # The fronts do not all yield simultaneously.
            t+=u(-.004,.021)
            m.rumble(t,g*.43,x,z,.78)
            friction(m,t,g*.061,x,z,263.6,u(.021,.049),114,4670)
            m.rasp(t,g*.095,x,z,430,3689,.007)
            modes(m,t,g*.341,x,z,[(117,.25,.026),(377,.29,.018),(668,.22,.017),(1212,.21,.013),(1944,.147,.011)],.00026,loss=.79)
    dt=sat(m.trace('engaged')/(4 if copper else 6))
    flow=sat(m.trace(m.v,.82)/6.)
    force=m.trace(m.load)
    # Cut bands follow the tooling speed and the fastener count. A swelling
    # pressure rumble replaces most of the thread noise below the shoulders.
    for side in (1,-1):
        m0=m.noise(73,619)
        swage=.039*unit(res(m0,174,4.69))+.024*m0+.011*m.noise(496,1620)
        f=phase(371*flow+.27*m.noise(3,13)+126)
        adhesion=.52*m.noise(491,1740)+.41*m.noise(1721,5384)+.33*m.noise(6.7,54.6)*np.sin(f)
        rub=.026*adhesion*dt**.62*np.clip(.73+.44*m.noise(11,66),.084,1.9)
        scrape=swage*force+rub*(1-.63*force)
        m.emit(0,scrape*np.sqrt(flow),side*26,3.)
    m.finish(.71,-18.5)
if __name__=='__main__':
    for i in (52,74):bake(i)
