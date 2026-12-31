"""Interstitial foley for hand-driven holds and interrupted releases.

For every computed cut, read the actual pressure redistribution, slip,
fibre curvature, pore outflow, venting, spill and surface bubble records.
Mix them independently in the same room as the full stroke. There is
no time-reversed impact or return motor in any of these channels.
"""
from voice import *
from rustle import creases
from soak import bubble,vent
from recover_pack import stream,JOBS
from pathlib import Path
import json,sys,os

def field(key,path,wet,hold):
    if wet:
        rows=list(stream(path))
        t=np.array([s[0] for s in rows])
        h=np.array([s[1] for s in rows])
        raw=np.array([s[2] for s in rows])
    else:
        nz=25 if key.endswith('52') else 21
        rows=np.fromfile(path,np.dtype([('i','i4'),('h','f8'),('m','f8',(12,)),('v','f4',(65,65,nz))]))
        raw=rows['m'];h=rows['h'];t=rows['i']
    assert len(t)==40 and t[-1]==135
    def curve(y):return np.interp(np.arange(136),t,y)
    F=curve(raw[:,1 if wet else 0])
    contact=0 if hold else curve(h)
    rec=dict(fps=120,events=[dict(kind='contact',t=0),dict(kind='release',t=0)],frames=[
        dict(gap=40 if hold else 40+contact[j],force=F[j])for j in range(len(F))])
    m=Field(key+'-'+path.stem+str(hold),rec)
    m.taps=lambda i:curve(raw[:,i])
    m.samples=raw
    m.pts=t
    return m

def leaves(m,hold):
    u=m.u
    # Incremental volume of crumpling, rate of local bending, displaced
    # air and cumulative edge slip on this reversal.
    crease=sat(m.taps(6)*120/162000.)**.521
    bend=sat(m.taps(7)*120/633000.)**.54
    air=sat(m.taps(8)*120/694000.)**.635
    slide=sat(m.taps(9)*120/227000.)**.62
    rattle=crease*.28+bend*.32+slide*.65
    for sign in [-1,1]:
        puff=m.noise(103,588)*.79+m.noise(327,1741)*.41+m.noise(1668,5117)*.173
        drag=m.noise(525,1721)*.67+m.noise(1471,5548)*.481+m.noise(4572,12502)*.187
        weight=np.clip(.67+.26*m.noise(9,39)+.161*m.noise(47,238),.01,1.71)
        breath=m.trace(air,1.12)*(.518+.14*m.noise(2.38,6.61))
        m.emit(0,.026*puff*breath+.022*drag*weight*m.trace(rattle,1.11),sign*47,u(-42,47))
    for i,t in enumerate(m.x):
        w=rattle[i]
        for _ in range(m.rng.poisson(w*1.804)):
            x,z=u(-63,64),u(-61,61)
            at=t+u(-.004,.006)
            g=(.196+.804*w)*u(.0129,.0871)
            creases(m,at,g,x,z,u(.43,1.),u(.719,1.61),u(.21,1.1))
            if u(0.,1.)<.43:
                friction(m,at+.0034,.41*g,x,z,u(364,1392),u(.0177,.0837),274,10840,.48,.28)
        if u(0.,1.)<.22*bend[i]:
            m.rasp(t,.0211*bend[i],u(-51,51),u(-35,37),451,6211,u(.009,.0318),.00067)
    if not hold:
        kick=sat(m.force[0]/3100.)**.36
        m.rumble(.013,.053*kick,-4,6,.28)
        m.rasp(.009,.007*kick,7,-11,125,737,.054,.0048)
    m.direct=.57*m.direct+.322*bp(m.direct,146,5142)+.151*bp(m.direct,383,2163)

def rinse(m,hold):
    u=m.u
    rate=lambda i:np.maximum(0,np.gradient(m.taps(i)))*m.fps
    atm=sat(rate(12)/410000.)**.59
    feed=sat(rate(13)/21000.)**.62
    motor=sat(-m.v/97)*sat(m.force[0]/21.)**.477
    air=sat(.57*atm+.67*feed+.361*motor*smooth((1.07-m.x)/.64))
    drain=sat(rate(102)/425000.)**.561
    foam=sat(m.taps(145)/13.)**.43
    spill=sat(m.taps(123)/531.)**.59
    jet=sat(m.taps(125)/376.)**.61
    slap=sat(m.taps(132)/516.)**.41
    friction=sat(m.taps(7)/.36)
    for sign in [-1,1]:
        wash=m.trace(.53*air+.38*jet+.14*slap,1.07)
        gust=np.clip(.814+.261*m.noise(3.1,27)+.176*m.noise(43,171),.11,1.7)
        tunnel=.0197*m.noise(162,863)+.0131*m.noise(561,1838)+.0078*m.noise(1347,5341)
        rub=m.trace(sat(m.force/14.)**.41*(.687*friction+.31*motor),1.2)
        rug=.0136*m.noise(882,2780)+.0071*m.noise(2519,11336)
        m.emit(0,gust*(wash*tunnel+rub*rug),sign*54,u(-33,38))
        flood=m.trace(.61*drain+.51*spill,.834)
        sheet=.0153*m.noise(112,623)+.0091*m.noise(436,2511)+.0047*m.noise(2564,7243)
        fizz=.00476*m.noise(2873,11243)+.001631*m.noise(9593,14314)
        m.emit(0,gust*(sheet*flood+fizz*m.trace(.63*foam+.33*jet)),sign*142,u(-56,82))
    for i,t in enumerate(m.x):
        x,z=u(-71,71),u(-46,47)
        suck=air[i]
        for _ in range(m.rng.poisson(1.76*suck)):
            vent(m,t+u(-.004,.004),suck*u(.041,.153),x,z,not hold)
        for _ in range(m.rng.poisson(.41*(drain[i]+spill[i])+.34*slap[i])):
            theta=u(-pi,pi)
            w=u(.287,.972)*(.32*drain[i]+.38*spill[i]+.3*slap[i])
            x,z=184*np.sin(theta),184*np.cos(theta)
            at=t+u(.009,.079)
            m.rasp(at,.0381*w,x,z,398,7107,.00251,.00026)
            bubble(m,at+u(.0011,.0092),u(.923,2.91),w*u(.0131,.12),x,z)
        if u(0.,1.)<.41*foam[i]:
            x,z=u(-131,136),u(-104,117)
            bubble(m,t+u(.0,.00712),u(.457,2.1),foam[i]*u(.0163,.053),x,z,True)
    for t,r in zip(m.pts,m.samples):
        if r[147]>.085:
            level=u(.024,.053)*min(1.38,r[147])
            bubble(m,t/120,r[147],level,r[148],r[150],True)
            m.rasp(t/120,level*.216,r[148],r[150],1643,11864,.00137,.000073)

def record(key):
    wet=key.startswith('sponges')
    preview=int(os.getenv('PARTIAL',0))
    label=('trial-' if preview else '')+'response-'+key
    out=Archive(label,dict(rate=fs))
    for hold in [True,False]:
        d=BAKE/('dwell' if hold else 'unloading')/key
        plan=json.loads((d/'plan.json').read_text())
        clips=[];volume=[]
        for c in plan['samples'][:preview or None]:
            contact=plan['top']-plan['stroke'][len(clips)]
            m=field(key,d/('release%04d.bin'%c),wet,hold)
            if not c:
                clips.append(np.zeros((3,m.n),dtype='<i2'))
                continue
            if wet:rinse(m,hold)
            else:leaves(m,hold)
            activity=(.26+.74*min(1.,(contact/51.)**.8))
            if hold:
                ref=(-31.11 if wet else -35.43)
                if wet:activity*=.17+.83*sat((m.taps(12)[0]+419)/43752.)**.62
            else:ref=-23.86 if wet else -27.44
            f,_=m.finish(.528,ref,drive=False,write=False)
            f*=activity
            volume.append(round(power(f[:,0]),2))
            clips.append(np.clip(np.rint(f.T*32767),-32767,32767).astype('<i2'))
        print(key,'hold' if hold else 'release',volume,flush=True)
        out.push('hold' if hold else 'up',np.array(clips))
    out.save()
if __name__=='__main__':
    for name in sys.argv[1:]:record(name)
