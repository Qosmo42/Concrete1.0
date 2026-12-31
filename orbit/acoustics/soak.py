"""Hydrated foam. Rise and outflow are in ml/s. Individual landing
velocities, cap radii and lateral supplies retain their simulation times.
No sample libraries or soundtrack are used."""
from voice import *

def bubble(m,time,radius,amplitude,x,z,air=False):
    # Narrow positive pressure pulse, followed by the damped breathing
    # of the cavity. Nonlinear pitch change as its neck closes or opens.
    u=m.u
    f=np.clip(3198./radius*u(.79,1.18),242,12987)
    decay=u(2.24,6.36)/f if not air else u(1.56,4.51)/f
    a=times(min(.125,6.1*decay))
    t=a/decay
    attack=u(.072,.241)
    bend=u(-.281,.288) if air else u(.051,.329)
    phi=(2*pi*f*decay)*(t-bend*(1.-np.exp(-t)))
    amp=smooth(t/attack)*np.exp(-t)
    w=(np.sin(phi)+u(-.264,.205)*np.sin(1.81*phi-.207)+.124*np.sin(2.29*phi))*amp
    w+=m.Z(len(a))*u(.031,.116)*amp*np.exp(-1.41*t)
    m.emit(time,w*amplitude,x,z)

def vent(m,ts,g,x,z,relax=False):
    # One wet duct opens at a time. A connected group then follows the
    # same throat, changing volume and acoustic impedance in a few ms.
    u=m.u
    radius=np.exp(u(-.73,1.18))*(.826 if relax else .91)
    g*=(radius/2.)**.134*(.48 if relax else .67)
    dt=u(.00128,.00574)
    count=int(u(2,10))
    direction=u(-.36,.55)
    for i in range(count):
        a=i/(count-1)
        r=radius*(1.+direction*(a-.5))*u(.65,1.37)
        volume=(1-.81*a)*g*u(.271,1.14)
        bubble(m,ts,r,volume,x+u(-5,5),z+u(-5,5),relax)
        ts+=dt*u(.36,1.48)
    m.rasp(ts-count*dt,g*u(.079,.162),x,z,244,2519,dt*u(1.62,3.22),dt*.68)

def soak(seed):
    m=recording('sponges',seed)
    u=m.u
    soapy=seed==76
    n=len(m.x)
    rate=lambda k:np.maximum(0,np.gradient(m.read(k))*m.fps)
    out=rate('out');back=rate('refill')
    air=gaussian_filter1d(sat(out/426),1.43)**.7
    breathe=sat(back/24.)**.61
    collapse=sat(-m.v/84)*m.load**.42
    held=sat(m.force/16.)
    drain=sat(m.read('pour')/471.)**.688
    spurt=sat(m.read('jetSpeed')/418.)
    jet=sat(m.read('jets')/498.)**.689
    impact=sat(m.read('wetEnergy')/529.)
    flow=sat(rate('spill')/568000.)**.64
    stream=sat((m.v/59)**2)**.434
    grip=sat(m.read('slip')/.363)
    peel=sat(m.read('peel')/.085)
    foam=sat(m.read('popArea')/(14 if soapy else 8.))
    sticky=peel**.642
    exhaust=held*stream
    undo=collapse+.341*breathe
    m.rumble(m.contact+.015,.177,0,0,.23)
    m.rasp(m.contact,.015,21,2,159,1737,.039,.0034)
    modes(m,m.contact,.028,-15,2,[(121,.56,.038),(291,.38,.018),(497,.16,.012)],attack=.0019)
    for sign in (-1,1):
        pan=sign*51
        airFlow=m.trace(air,2.1);pressure=m.trace(exhaust,2.6)
        incoming=m.trace(undo,1.6)
        spray=m.trace(.51*air+.31*jet+.44*impact,1.27)
        sheet=m.trace(.36*drain+.86*flow,2.21)
        # Pore flow has a fast, irregular internal amplitude envelope. The
        # opening mouth adds air pressure below the pitched fizz.
        puff=np.clip(.79+.33*m.noise(3,37)+.206*m.noise(38,163),.09,1.76)
        breath=(.026*m.noise(92,404)+.014*m.noise(337,935)+.011*m.noise(731,2258))
        breath+=.006*m.noise(1471,6133)
        breath*=(.29*pressure+.42*airFlow+.48*incoming)*puff
        # A subdued rubbing sound from the abrasive web against steel.
        rug=m.trace(held**.6*(.31*stream+.75*grip+.79*sticky),1.12)
        bristle=(m.noise(724,3152)+.533*m.noise(2431,9407)+.069*m.noise(8104,16222))
        breath+=.0141*bristle*rug*(.51+.53*puff)
        # Irregular very fine spatters and continuous streams.
        froth=sat(m.trace(foam**.7,1.35))
        hiss=m.noise(3218,10124)*.0053+.0028*m.noise(8734,16347)
        hiss*=m.trace(.51*spurt+.67*jet+.193*air)*puff+.254*froth
        y=.021*unit(res(m.noise(131,1519),415,2.57))+.018*m.noise(613,2317)+.012*m.noise(1427,5170)
        y*=spray*np.clip(.749+.236*m.noise(2,24)+.217*m.noise(37,152),0,1.72)
        m.emit(0,breath+hiss+y,pan,u(-36,41))
        wet=.019*m.noise(113,769)+.009*m.noise(386,2137)+.006*m.noise(1813,7634)
        wet*=sheet*np.clip(.69+.18*m.noise(4,35)+.21*m.noise(37,187),.08,1.5)
        m.emit(0,wet,sign*127,u(-27,41))
    for e in m.events:
        k=e['kind'];t=e['t'];g=e['gain'];x=e['x'];z=e['z']
        if k=='drop':
            scale=g*u(.51,1.29)
            amount=.0145*scale
            film=sat(e['layer']/5.)
            # Splash column and return jet.
            m.rasp(t,amount,x,z,408,5234,u(.00062,.0036),u(.00004,.00022))
            m.rasp(t+.0004,amount*.76,x,z,246,1631,u(.0017,.0059),u(.000093,.00039))
            m.rasp(t,amount*.63,x,z,3759,12460,u(.00036,.00171),.000037)
            if u(0,1)<.47*film:
                tau=t+u(.00137,.00944)
                size=e['drop']*u(.51,2.82)
                bubble(m,tau,size,scale*u(.027,.089),x,z)
            if u(0,1)<.083:
                for j in range(int(u(2,5))):
                    bubble(m,t+u(.006,.027),u(.328,1.09),scale*u(.0041,.018),x+u(-4,4),z)
        elif k=='pop':
            t+=u(-.0039,.0039)
            level=g*u(.019,.057)*(1.31 if soapy else .97)
            radius=e['radius']
            bubble(m,t,radius,level,x,z,True)
            m.rasp(t,.192*level,x,z,1572,12653,.00091,.000053)
            for i in range(min(int(e['count']),9)):
                bubble(m,t+u(-.0041,.0041),radius*u(.267,.96),level*u(.071,.397),x+u(-34,34),z+u(-37,37),True)
    # Clusters of trapped air escape independently between the recorded
    # macro events. Opening is delayed where the load was held.
    for i,t in enumerate(m.x):
        x,z=u(-71,71),u(-47,47)
        pre=max(0.,exhaust[i]-.73*air[i])
        eff=.54*air[i]+.263*jet[i]+.099*spurt[i]+.153*pre
        suction=.41*breathe[i]+.62*undo[i]
        for recovery,w in ((False,eff),(True,suction)):
            a=u(.31,1.)*w
            for j in range(m.rng.poisson(a*2.37)):
                gain=u(.034,.165)*w**1.054
                vent(m,t+u(-.00416,.00416),gain,x,z,recovery)
        if u(0,1)<pre*.336+grip[i]*held[i]*.23+.035*sticky[i]:
            a=u(.16,.94)*(.37*exhaust[i]+.346*grip[i]+.41*sticky[i])
            t0=t+u(-.003,.003)
            friction(m,t0,.015*a,x,z,u(347,711),u(.008,.068),152,6186,.41,.27)
            m.rasp(t0,.014*a,x,z,509,7953,u(.0028,.014),.00082)
        if u(0,1)<.59*air[i]+.31*exhaust[i]+.31*suction:
            gain=.027*(.86*air[i]+.51*exhaust[i]+.56*suction)
            m.rasp(t+u(-.0038,.0038),gain,x,z,297,2059,u(.004,.017),.0014)
        if u(0,1)<.17*drain[i]+.32*flow[i]:
            wet=t+u(.004,.043)
            x=u(-1,1)*188
            g=.043*(.21*drain[i]+.441*flow[i])*u(.33,1.33)
            m.rasp(wet,g*.47,x,z,216,2773,u(.003,.017),.00031)
            bubble(m,wet+.0038,u(1.31,3.64),g,x,z)
    # Fine threads of condensed water passing the lower chamfer,
    # steep and separated after the continuous overflow dies away.
    for i,t in enumerate(m.x):
        lip=sat((flow[i]+.19*drain[i])**.86)
        late=sat(drain[i]-.75*flow[i])
        for j in range(m.rng.poisson(.52*lip+.36*late)):
            theta=u(0.,pi*2)
            x=186*np.sin(theta);z=186*np.cos(theta)
            t0=t+u(.031,.129)
            r=u(.484,1.76)
            amp=(.47*lip+.63*late)*u(.012,.057)
            m.rasp(t0,.54*amp,x,z,1082,3914,.00319,.000092)
            m.rasp(t0,.28*amp,x,z,1862,11492,.00163,.000134)
            bubble(m,t0+u(.002,.013),r,amp*1.916,x,z)
            if u(0,1)<.53:
                modes(m,t0,amp*.56,x,z,[(183,.61,.0142),(384,.48,.0071),(816,.31,.0027),(1831,.21,.0043)],loss=.74)
        if u(0.,1.)<sticky[i]*.264:
            m.rasp(t,.014*sticky[i],u(-69,69),u(-44,44),211,2941,u(.0036,.0121),.00062)
    m.direct*=((1.-.81*smooth((m.t-(m.dur-.671))/.733))[:,None])
    m.finish(.522,-19.44)
if __name__=='__main__':
    for seed in (52,76):soak(seed)
