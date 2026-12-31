"""Folded tissue. Crinkle statistics are driven by the rate at which
fresh areas of the stack go past their previous minimum thickness."""
from voice import *

def creases(m,t,g,x,z,exposed,span,fall):
    # The area under one little fold loses support almost at once,
    # while the group rubbing against it takes a few hundredths to stop.
    u=m.u;r=m.rng
    life=u(.0213,.0817)*span
    f0=u(622,1421)*(1.31-.363*span)
    a=times(life*2.42)
    count=r.integers(15,68)
    index=np.clip((r.exponential(life*fs*.239,count)).astype(int),0,len(a)-1)
    force=r.laplace(0,.186,count)
    scale=u(.57,1.33)
    force[np.argmin(index)]=scale
    w=np.zeros(len(a))
    np.add.at(w,index,force)
    # The paper absorbs high frequency sound from the inner sheets.
    high=2573+4818*exposed
    y=unit(bp(w,351,high))
    bend=unit(res(y,f0,u(1.31,3.127)))
    crease=unit(res(y,f0*2.172,u(2.37,4.93)))
    cloth=unit(res(y,f0*.52,1.737))
    k=1.+.22*m.noise(73,659,len(a))
    burst=(y*.124+bend*.218+crease*.18+cloth*.132)*(.67+.44*exposed)
    # Feather the leading edge of the coincident fibre snaps.
    burst*=smooth(a/.00011)*np.exp(-2.663*a/life)*k
    rough=m.noise(1268,6248,len(a))+.211*m.noise(3945,12883,len(a))
    beneath=m.noise(329,1922,len(a))
    release=smooth(a/(life*.039))*np.exp(-1.73*a/life)
    y=(.137*rough*(.23+.71*exposed)+.096*beneath)*release
    # Damped inner fibres have no exposed, hard breaking edge. At
    # most a small share of the pulse leaves the intervening sheets.
    noise=(burst*.054+y*.623)*(.37+.69*exposed)
    m.emit(t,g*noise*(.672+.307*fall),x,z)

def edges(m,bar):
    """Audible lip folding. The blade forces the front and rear pleats
    into two long, exposed lines. The round pressing covers the centre
    more evenly and displaces a larger cushion of air."""
    u=m.u
    count=0
    for event in m.events:
        if event['kind']!='fold':continue
        x=event['x'];z=event['z'];t=event['t']
        exposure=sat((abs(z) if bar else max(abs(x),abs(z)))/59.)
        g=event['gain']
        curve=sat(event['strain'])
        skin=.47+.533*event['depth']
        size=(.517+.523*exposure)*(.59+.41*skin)*g
        if size<(.097 if bar else .129):continue
        count+=1
        life=u(.008,.035)*(.782+.626*curve)
        t0=times(life*3.27)
        rate=(1.164 if bar else .872)*u(.837,1.36)
        p=m.noise(458,12324,len(t0))
        mid=unit(res(p,1543*rate,2.17))
        high=unit(res(p,3936*rate,2.81))
        below=unit(res(p,587*rate,1.82))
        rasp=(.451*mid+.27*high+.397*below+.16*p)
        onset=smooth(t0/.00041)
        flick=sat(.526+.447*m.noise(61.,457.,len(t0)))
        tail=onset*np.exp(-t0/life*1.29)*(.232+.733*flick)
        level=(.084 if bar else .079)*size*u(.373,1.31)
        m.emit(t,level*rasp*tail,x,z)
        # The same edge first rolls then skates across its neighbour.
        # Thin free pleats break contact a few times during the slide.
        speed=u(343.,1236.)*(1.+.611*curve)
        if size>.193:
            for j in range(m.rng.integers(2,5)):
                duration=life*u(.73,2.18)
                stamp=t+u(.0017,.029)
                gain=level*u(.081,.279)
                dx=u(-12,12)
                friction(m,stamp,gain,x+dx,z,speed*u(.694,1.327),duration,
                         low=514,high=7956 if bar else 6337,rough=.369,sharp=.422)
    print('free edges',count)
    # A wide pad breathes through the loose lower leaves. The
    # envelope follows air leaving the stack, not tool speed.
    wind=m.trace(sat(m.read('air')/461000.)**.719,1.71)
    p=m.trace(sat(m.force/2123.)**.5)
    for side in (-1,1):
        puff=m.noise(119,611)+.613*m.noise(431,1497)+.357*m.noise(1473,3736)
        irregular=sat(.626+.316*m.noise(1.81,7.41)+.133*m.noise(11,42))
        m.emit(0,(.00387 if bar else .00921)*puff*wind*(1.-.59*p)*irregular,side*61,18)

def sound(seed):
    m=recording('napkins',seed)
    u=m.u;bar=seed!=52
    age=smooth((m.x-m.contact)/.177)
    air=sat(m.read('air')/622000)**.741*age
    sliding=sat(m.read('slip')/154000)**.71*age
    edge=sat(m.read('draw')/10.37)**.573*age
    fresh=sat(m.read('crush')/514600)**.84*age
    hard=sat(m.read('workRate')/218.)**.41
    bending=sat(m.read('bending')/781000.)**.677*age
    intensity=.37*edge+.36*sliding+.21*bending+.16*fresh
    pressure=sat(m.force/37600)**.326
    damping=1.-sat((m.gap-17.)/126.)
    # The first impression is quiet; the bed takes the main load at the end.
    m.rasp(m.contact,.009,0,0,190,1579,.0388,.0051)
    m.rasp(m.contact+.006,.005,18,14,796,8165,.0168,.00191)
    m.rumble(m.contact+.008,.029,0,0,.138)
    for e in m.events:
        if e['kind']!='fold':continue
        t=e['t'];x=e['x'];z=e['z'];g=e['gain'];depth=e['depth']
        exposed=sat(.71*depth**1.8+.71*max(abs(x),abs(z))/61.)
        a=1.+.22*e['strain']
        pulse=g**1.56*u(.009,.056)*(.49+.431*exposed)
        # Several folds share a frame, but their individual crests are
        # distributed over the following 20-70ms.
        for j in range(m.rng.integers(1,5)):
            t0=t if j==0 else t+m.rng.exponential(.014)
            volume=pulse*(1. if j==0 else u(.24,.79))
            creases(m,t0,volume,x+u(-18,18),z+u(-14,14),exposed,u(.61,1.55)*a,depth)
    for side in (-1,1):
        s=m.trace(edge,1.31)
        wind=m.trace(air,2.56)
        crimp=m.trace(intensity,.93)
        h=m.trace(hard)
        buckled=m.trace(fresh,.87)
        load=m.trace(pressure)
        hush=m.trace(damping,.93)
        note=460+u(-74,74)
        puff=m.noise(123,773)*.64+m.noise(467,2351)*.36+m.noise(2285,6542)*.182
        breath=puff*np.clip(.74+.207*m.noise(8,19)+.19*m.noise(25,97),.09,1.47)
        fleck=np.clip(.825+.31*m.noise(11,47)+.41*m.noise(49,361),.0,2.1)
        fiber=.511*m.noise(1217,5206)+.342*m.noise(4113,8584)+.172*m.noise(8843,15571)
        buzz=.419*m.noise(466,2533)+.272*unit(res(m.noise(187,1651),note,1.674))
        # Embossed islands rub in small, correlated groups. As this
        # particular part of the edge rolls over, the upper octave is
        # gradually shadowed by the fold that is passing in front of it.
        drift=np.clip(.73+.331*m.noise(2.17,5.33)+.194*m.noise(8.75,22.47),.11,1.5)
        sheet=(buzz+fiber*(.574+.393*s))*(.81+.146*fleck)*(.51+.47*fleck)*drift
        motion=(.72+np.clip(m.noise(1.4,8.3),-1.4,1.94)*.198)
        close=.0232*sheet*(.596*crimp+.234*s+.244*buckled)*motion
        close+=.0178*breath*(.11*crimp+.816*wind)*(1.-.51*hush)
        m.emit(0,close,side*52,u(-43,43))
        housing=.64*m.noise(74,349)+.27*m.noise(162,813)+.167*unit(res(m.noise(67,654),143.,4.71))
        room=(.77+.126*m.noise(11,26))
        m.emit(0,.0062*housing*room*(.814*h+.241*load+.136*crimp),side*14,u(-12,12))
    # Flutter of the cut edge. On release the packets spring back
    # independently and the direction of rubbing reverses.
    for j,t in enumerate(m.x):
        a=intensity[j]
        if a<.022 and hard[j]<.02:continue
        x=u(-53,53)
        z=u(42,66)*(1 if u(0,1)<.6 else -1)
        if u(0,1)<.5 and not bar:x,z=z,x
        if u(0,1)<.552*a:
            t0=t+u(-.00414,.00414)
            friction(m,t0,a*u(.004,.017),x,z,u(370,1786),u(.0097,.0736),
                     low=317,high=11091,rough=.449,sharp=.31)
        if t>m.release and u(0,1)<.881*a:
            creases(m,t+u(-.00393,.00393),u(.009,.032)*a,x,z,u(.67,1.07),u(.72,1.33),.8)
        if u(0,1)<hard[j]*.314:
            friction(m,t+u(-.0041,.0041),u(.006,.021)*hard[j],x,z,u(149,512),u(.017,.071),163,3139,.193,.47)
        if u(0,1)<.38*fresh[j]+.21*bending[j]:
            duration=u(.006,.028)
            m.rasp(t+u(-.00367,.00367),.0138*u(.217,1.31)*a,x,z,591,7611,duration*.41,.00041)
    # The tool and the fibre bed unload at different times.
    for t0 in (m.at('bottom')-.017,m.release+.042):
        m.rumble(t0,u(.046,.077),-8,7,.334)
        m.rasp(t0,.012,3,-16,211,1537,.0092,.00091)
    # Thin papery brushes. As the rim pulls in, the folds along an
    # individual cut approach, overlap and lose friction together.
    for j in range(77):
        at=u(m.contact+.051,m.release+.386)
        span=u(.072,.32)
        k=min(len(m.x)-1,round(at*m.fps))
        drive=(.58*edge[k]+.37*intensity[k]+.26*fresh[k])**.842
        if drive<.052:continue
        t=times(span)
        v=t/span
        body=np.sin(pi*v)**u(.71,2.72)
        contact=np.clip(.73+.241*m.noise(11,44,len(t))+.14*m.noise(78,159,len(t)),.08,1.51)
        hz=u(1350.,2610.)
        f=m.noise(471,5792,len(t))
        brush=(.66*unit(res(f,hz,1.91))+.31*unit(res(f,hz*1.47,1.68))+.21*f)
        tail=m.noise(4513,9744,len(t))*(.116+.35*v)
        volume=drive*u(.005,.0194)
        m.emit(at,volume*(brush+tail)*contact*body,u(-59,61),u(-53,57))
    m.direct*=np.clip(.877+.097*m.noise(1.36,6.33)+.096*m.noise(9,28),.46,1.31)[:,None]
    # Unloading is a softer chorus of settling leaves. Preserve the
    # rubbing on the way down while suppressing coincident high spikes.
    material=.511*m.direct+.366*bp(m.direct,169,4548)+.172*bp(m.direct,416,2214)
    spread=.883+.182*m.noise(.89,4.12)
    flex=smooth((m.t-m.release-.029)/.126)
    # The bundle is aerated at contact. Soft drag is first audible
    # through the loose top packet. Dense layers rub with a shorter,
    # brighter envelope only after the fibre bed seats.
    p=m.trace(sat(np.log1p(m.force)/np.log(35000.)),2.13)
    fiber=m.trace(fresh,4.11)
    height=m.trace(sat((m.gap-19.)/92.),1.26)
    local=np.abs(material[:,0])
    level=np.sqrt(uniform_filter1d(local*local,round(fs*.009)))
    target=np.sqrt(uniform_filter1d(local*local,round(fs*.172)))
    soften=1./np.maximum(1.,level/(.0037+1.31*target))**.48
    # Long perforation-band friction, partially absorbed by the layers
    # in front. The moving free edge makes a softer, brighter undertone.
    envelope=m.trace(edge,2.71)
    m.direct.fill(0.)
    for k in [-1,1]:
        cloth=m.noise(1196,3381)*.44+m.noise(2351,6118)*.43+m.noise(5256,12662)*.232
        drag=m.noise(317,1271)*.411+m.noise(712,1888)*.429
        irregular=np.clip(.72+.23*m.noise(1.27,6.9)+.164*m.noise(12,34)+.141*m.noise(41,116),.091,1.47)
        movement=.389*envelope+.247*fiber
        level=.0193*movement*irregular
        m.emit(0,level*(cloth+.71*drag),k*52,u(-49.,49.))
    raw=(material*soften[:,None])*.561+m.direct
    cotton=.631*raw+.29*bp(raw,143,3961)+.22*bp(raw,2163,8933)
    tint=.734+.371*p+.118*fiber-.23*height
    m.direct=cotton*np.clip((.62+.431*spread)*tint*(1.-.553*flex),.215,1.25)[:,None]
    m.direct*=.851 if bar else .732
    edges(m,bar)
    m.finish(.431 if bar else .483,-27.24 if bar else -27.83)
if __name__=='__main__':
    for seed in (52,67):sound(seed)
