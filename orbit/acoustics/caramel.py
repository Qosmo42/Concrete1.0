"""Adhesive foley. Propagate a line of failing bridges, deform the
enclosed air, radiate through a moving band of the loaded candy.
Lengths in mm, durations in seconds. This is a perceptual model.
"""
from voice import *

def bridges(m,t,x,z,g,length,freq,count,direction=1):
    # Bubble-wall defects along a single track create clustered snaps.
    # They accelerate together, but each one seals a different air pocket.
    u=m.u
    events=np.sort(u(0,1,count))
    r=times(length+.027)
    y=np.zeros_like(r); src=y.copy()
    wide=u(.42,1.26)
    centres=u(.1,.93,(m.rng.integers(2,7),1))
    clump=np.exp(-((events[None]-centres)/u(.026,.09))**2).max(axis=0)
    slope=u(.23,.72)
    upper=u(1.9,3.7)
    for j,e in enumerate(events):
        tt=sat(e+u(-.004,.004))
        d=(1.-tt) if direction<0 else tt
        f=np.clip(freq*2.**(slope*(2.*d-1.)+u(-.46,.46)),426,4970)
        life=u(1.06,3.54)/f+.00019
        amp=(.12+.88*clump[j])*u(.16,1.)**1.74*np.sin(pi*tt)**.37
        n=round(tt*length*fs)
        l=r[:min(len(y)-n,round(life*fs*5.28))]
        # Nonstationary damped pair with a steep attack and a minute,
        # delayed crack. Keep a polarity inside each peeling front.
        v=2*pi*f*(l-u(.22,.67)*life*(1-np.exp(-l/life)))
        core=np.sin(v)+wide*.41*np.sin(v*upper+.34)
        w=amp*smooth(l/.000081)*np.exp(-l/life)
        y[n:n+len(l)]+=w*core
        src[n]+=amp*u(1.,2.34)
        src[min(len(y)-1,n+int(u(3,15)))]-=amp*u(.32,.84)
    attack=bp(src,1727,10210)+.67*bp(src,1044,5319)
    fine=bp(m.Z(len(y))*np.abs(y),721,7158)
    v=(.64*y+.218*attack+.141*fine)
    m.emit(t,g*v,x,z)

def wrinkle(m,t,x,z,g,length,center,life=1):
    # An incipient elastic stick/slip. A small patch resists movement
    # before releasing, leaving an irregular, very short 'zip'.
    r=times(length);n=len(r);u=m.u;v=r/length
    k=smooth((v-u(.02,.3))/u(.34,.826))
    rate=center*(1+m.noise(18,98,n)*.061+u(.19,.59)*(k-.39))
    if u()<.4:rate=rate[::-1]
    phase0=np.cumsum(np.maximum(90,rate))/fs
    clicks=np.diff(np.floor(phase0),prepend=0.)
    clicks*=np.maximum(.13,.87+.473*m.noise(42,379,n))
    drive=unit(clicks)+.51*m.noise(335,2253,n)
    vowels=np.zeros_like(v)
    throat=rate*u(1.581,2.714)*np.exp(.524*k-.28)
    for q in [324,496,772,1050,1437,1920,2810,3780]:
        weight=np.exp(-.5*(np.log(throat/q)/.271)**2)
        if weight.max()>.029:vowels+=unit(res(drive,q,4.7*life))*weight
    env=np.sin(pi*v)**u(.79,1.86)*sat(.64+.29*m.noise(16,137,n))
    audio=unit(bp(vowels,207,4687))+.4*unit(bp(drive,495,3472))+.149*m.noise(2088,6926,n)
    m.emit(t,g*env*audio,x,z)

def tack(m,t,x,z,g,f,depth):
    # An air cushion collapses. Larger contact patches also have short
    # secondary releases at the perimeter of contact.
    u=m.u
    life=np.clip(u(3.22,6.18)/f,.0014,.0094)
    r=times(life*6);n=len(r)
    k=life*u(.17,1.19)
    sweep=np.exp(-r/k)
    q=phase(f*(1.-u(.47,.76)*sweep+.056*m.noise(84,427,n)))
    a=smooth(r/u(.00017,.00049))*np.exp(-r/life)
    y=(np.sin(q)+u(.21,.41)*np.sin(q*1.78)+.19*np.sin(q*3.97))
    noise=m.noise(581,2176,n)+.38*m.noise(1532,6672,n)
    m.emit(t,g*a*(y*.89+.141*noise),x,z)
    if depth>.08:
        bridges(m,t+.00088,x,z,g*depth,u(.009,.043),f*2.33,m.rng.integers(6,27))

def run(seed):
    m=recording('gummy',seed)
    u=m.u;bears=seed==52
    start=m.at('emerge');floor=m.at('floor');finish=m.at('bottom')
    def rel(field):
        v=m.read(field);return sat(v/max(.001,np.quantile(v,.98)))
    on=smooth(m.v/8.)*smooth((finish-m.x+.027)/.056)
    pack=smooth((m.x-m.contact)/.164)*smooth((start+.212-m.x)/.418)
    slip=rel('rubbing')**.48*on
    flow=rel('flow')**.75*on
    slide=rel('sliding')**.6*smooth((finish+.094-m.x)/.19)
    pitch=.94 if bears else 1.151
    # Flexible solid stock initially closes a number of interstices.
    # Laminated sheets have only the thin layer against the die.
    instrument=[(187,.34,.018),(431,.23,.012),(1121,.19,.011),(2061,.093,.006),(4171,.054,.004)]
    modes(m,m.contact,.081,0.,3.,instrument,attack=.0012)
    m.rasp(m.contact,.028,0.,4.,191,1376,.0097,.0012)
    bridges(m,m.contact+.002,3,17,.053,.147,1757,64)
    for i,t in enumerate(m.x):
        if t<m.contact or t>finish:continue
        a,b,c,h=pack[i],flow[i],slide[i],slip[i]
        # Long, audible, interrupted adhesive peel. It changes from
        # high-pitched packing to colder, slower extrusion under load.
        if u()<(.181*a+.109*b+.103*c+.03*h):
            x,z=u(-33,33,2)
            length=u(.036,.173)
            g=(.043*a+.028*b+.013*c+.011*h)*u(.31,1.41)
            f=u(1247,2449)*pitch*(1.+.19*a-.17*c)
            bridges(m,t,x,z,g,length,f,int(length*u(308,1293)),1 if u()<.73 else -1)
            if u()<.78:
                tack(m,t+u(.005,.042),x,z,1.067*g,u(459,1078)*pitch,u(.12,.71))
        if u()<.022*a+.019*b+.018*h:
            wrinkle(m,t,*u(-29,29,2),(.004*a+.0076*b+.0027*h)*u(.57,1.28),
                    u(.069,.186),u(157,437)*pitch,1.14)
    # The piston presses a row of individually sealed plugs through
    # the die. A laminated charge reaches the entire die at once.
    for e in m.events:
        k,t,x,z=e['kind'],e['t'],e['x'],e['z']
        if k=='emerge':
            g=(.064 if bears else .019)*u(.56,1.21)
            tack(m,t,x,z,g,u(551,1274)*pitch,1.)
            bridges(m,t+.004,x,z,g*.47,u(.051,.157),u(1221,2132),m.rng.integers(22,63))
        if k not in ('stick','floor'):continue
        hit=k=='floor';speed=sat(e['slip']/186.)
        impulse=sat(e['impulse']/(119 if bears else 36))
        g=(.1+.96*np.sqrt(impulse))*(.713+.46*e['gain'])*u(.64,1.09)
        if hit:
            # Only the leading impact transmits substantial bass through
            # the anvil. Later arrivals touch an increasingly padded bed.
            g*=.54+.867*np.exp(-(t-floor)/.047)
            modes(m,t,.063*g,x,z,instrument,attack=.00128,scatter=.031,loss=.74)
            m.rasp(t,.019*g,x,z,129,987,.0056,.00054)
            m.rasp(t,.012*g,x,z,843,2711,.0039,.0003)
        else:g*=.428 if bears else .295
        if hit or u()<.65:
            tack(m,t+u(0,.004),x,z,g*u(.032,.063),u(548,1481)*pitch,u(.279,.94))
        if u()<.19+.69*speed:
            bridges(m,t,x,z,g*.052,u(.013,.057),u(1649,3542),m.rng.integers(11,33))
    # Polarized rubbing as the bundle moves. Relatively quiet room tone.
    for side in (-1,1):
        texture=np.maximum(.02,.57+.32*m.noise(2,24)+.18*m.noise(24,113))
        throat=.0029*m.noise(187,672)+.00172*m.noise(574,1611)+.00054*m.noise(1612,5531)
        friction=.0024*m.noise(368,1353)+.00174*m.noise(1253,3462)+.00074*m.noise(2653,7515)
        bed=m.trace((.37*pack+.59*slip+.32*slide),1.61)*throat+m.trace(.61*flow+.51*slide,2.11)*friction
        m.emit(0,texture*bed,side*28.,8)
    # Decompression opens a single large patch, followed by strands.
    t=m.release+.006
    tack(m,t,3,12,.051,481,.82)
    wrinkle(m,t,5,7,.008,.132,277)
    bridges(m,t+.011,19,11,.064,.113,1736,179)
    bridges(m,t+.058,-22,16,.043,.129,2249,68)
    m.finish(.387,-21.49)
if __name__=='__main__':
    for s in sys.argv[1:] or ['52','83']:run(int(s))
