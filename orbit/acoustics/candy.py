"""Sugar glaze, damped chocolate centres, small pieces bouncing on steel."""
from voice import *

def groups(events):
    result=[];last={}
    for event in events:
        k=event['kind']
        if k not in ('snap','peel','skit'):
            result.append(event);continue
        key=(event['item'],k,event.get('steel',False))
        old=last.get(key)
        if old and event['t']-old['t']<(.014 if k=='peel' else .0221 if k=='snap' else .0327):
            old['g2']+=event['gain']**2
            old['tail']=event['t']-old['t']
            old['pieces']+=1
            old['gain']=max(event['gain'],old['gain'])
            continue
        last[key]=e=dict(**event,g2=event['gain']**2,pieces=1,tail=0.)
        result.append(e)
    return result

def run(seed):
    m=recording('dragee',seed);u=m.u;rng=m.rng
    big=seed!=52
    contact=m.at('contact')
    lid=[(1240,.342,.0034),(1733,.246,.00419),(2644,.27,.0031),(3720,.251,.00342),(5439,.237,.0028),
         (6714,.148,.00214),(7632,.158,.00134),(8800,.154,.00158),(10216,.092,.0012)]
    snap=[(271,.257,.0042),(477,.453,.0054),(739,.391,.0048),(1138,.331,.0041),(1657,.28,.0034),
          (2246,.293,.0031),(3217,.324,.0029),(4191,.134,.0024),(5973,.126,.00141)]
    foot=[(189,.113,.019),(416,.213,.0077),(1269,.168,.0066),(2376,.145,.0067),(3694,.23,.0046),
          (5296,.193,.0023),(8744,.123,.0022)]
    knuckle=[(643,.414,.00541),(1092,.297,.00412),(1686,.276,.0037),(2164,.361,.0031),(3582,.391,.0028),(5687,.256,.0021)]
    offset=.791 if big else 1.116
    m.rumble(contact,.098,0,2,.45)
    modes(m,contact,.18,0,4,knuckle,rate=offset)
    m.rasp(contact,.061,0,1,737,5184,.0026)
    # Pieces roll against each other before breaking. Impacts between
    # polished lentils are quieter than the ringing of a bare plate.
    motion=m.trace(m.read('roll'),1.68)
    for sign in [-1,1]:
        grain=m.noise(411,1667)+.473*m.noise(922,3891)+.179*m.noise(2144,9133)
        roll=m.noise(105,592)+.547*unit(res(grain,u(882,1718),2.47))
        g=np.clip(.75+.339*m.noise(7,68),.08,1.26)
        m.emit(0,(.00481*grain+.00677*roll)*g*motion,sign*25,9)
    for e in m.events:
        if e['kind']!='roll':continue
        t=e['t'];x=e['x'];z=e['z'];g=e['gain']
        modes(m,t,.129*g,x,z,knuckle,rate=u(.791,1.21)*offset,loss=u(.74,1.38))
        m.rasp(t,.043*g,x,z,1104,4790,u(.00113,.00237))
        if u()<.52:modes(m,t+u(.005,.034),.074*g,x+u(-6,6),z,foot,rate=u(.89,1.09))
    events=groups(m.events)
    print('clusters',len(events))
    start=min(e['t'] for e in events if e['kind']=='snap')
    recent={};cluster=np.zeros_like(m.x)
    for e in events:
        k=e['kind'];t=e['t'];x=e['x'];z=e['z']
        if k not in ('peel','snap','skit'):continue
        load=.781*e['gain']+.219*e['g2']**.413
        g=u(.651,1.166)*min(load,2.07)
        if k=='skit':
            # Metallic bed and a brittle shell have distinct decay times.
            if not e['steel'] and g<.56:continue
            previous=recent.get((e['item'],k),-2.)
            recent[e['item'],k]=t
            g*=float(np.clip((t-previous)/.118,.146,.93))**.773
            if e['speed']<46:g*=.51
            g*=.489 if e['steel'] else .34
            pitch=u(.758,1.39)*offset*(1.43 if e['shell'] else 1.)
            modes(m,t,g*.341,x,z,knuckle,rate=pitch,loss=u(.61,1.14),glide=u(-.036,.047))
            m.rasp(t,.112*g,x,z,1191,6712,.00106,.000043)
            if e['steel']:modes(m,t,g*.28,x,z,foot,rate=u(.94,1.07),loss=u(.81,1.26))
            continue
        shell=k=='peel'
        pitch=(4.64/np.clip(e['area'],1.37,11.2))**.27*u(.816,1.31)*offset
        previous=recent.get((e['item'],k),-2.)
        recent[e['item'],k]=t
        gap=max(.00023,t-previous)
        pressure=min(1.,(gap/.146)**.73)
        gain=g*(.858 if shell else .649)*(.36+.795*pressure)*u(.691,1.21)
        cluster[int(np.argmin(abs(m.x-t)))]+=min(3.8,g*e['pieces']**.347)
        f0=u(663,1563)*pitch
        # Rapid grinding inside the cavity after the opening transient.
        r=times(.079)
        envelope=smooth(r/.00145)*np.exp(-r/u(.00447,.0137))
        rasp=(m.noise(202,1567,len(r))+.934*m.noise(871,4272,len(r))+.648*m.noise(2214,7762,len(r)))
        excite=np.clip(.447+.217*m.noise(83,527,len(r))+.398*m.noise(233,856,len(r)),0.,2.)
        fine=res(rasp,f0,u(1.75,3.82))
        m.emit(t+.00019, .067*gain*envelope*(rasp+.469*unit(fine))*excite, x,z)
        if t-start<.01:gain*=1.14
        # An impact, then a branching front of short, correlated releases.
        modes(m,t,.245*gain,x,z,lid if shell else snap,rate=pitch,loss=u(.677,1.213),glide=-.054,attack=.000045)
        m.rasp(t,.161*gain,x,z,972 if shell else 493,6132 if shell else 3918,.00179,.000058)
        m.rasp(t+.000034,.092*gain,x,z,2826,12713,.00113,.000036)
        if not shell:
            m.rasp(t+.00049,.114*gain,x,z,183,1366,.00376)
            if load>1.19:m.rumble(t,.073*g,x,z,.41)
        for i in range(rng.integers(2,5)+min(9,e['pieces'])):
            d=.00051+u()*e['tail']+rng.exponential(.00418)
            f=u(1163,3494)*(1.24 if shell else .706)
            m.rasp(t+d,gain*u(.037,.093),x+u(-4,4),z,f,u(7299,13731),u(.00041,.00152),.000047)
    # Fine shell grinding and quiet friction. Stop the abrasive layer
    # when there is no relative movement, even while carrying a load.
    shift=m.read('chatter');flow=m.read('shear')
    a=m.trace(shift,1.11);b=m.trace(flow,1.73)
    grain=gaussian_filter1d(cluster,2.793)
    hum=m.trace((grain/max(np.percentile(grain,97),.197))**.549,1.13)
    blend=.867*a+.669*b+.431*hum
    for sign in [-1,1]:
        x=sign*(21 if big else 32)
        noise=m.noise(81,587)+.491*m.noise(491,1552)+.23*m.noise(1119,3918)+.144*m.noise(2101,7892)
        rough=np.clip(.633+.28*m.noise(17,151)+.19*m.noise(114,447),.042,1.627)
        roll=res(m.noise(712,3308),u(1214,1986),4.52)
        grain=unit(bp(m.u(0.,1.,m.n)**68*m.noise(616,9288),971,10224))
        w=.0285*blend*rough*(noise+.42*unit(roll)+.36*grain)
        m.emit(0,w,x,u(-26,31))
    for t,p,q in zip(m.x,shift,flow):
        if u()>.19*p+.13*q:continue
        x=u(-48,46);z=u(-31,42)
        v=u(.049,.136)*(p*.69+q*.41)
        for i in range(rng.integers(2,6)):
            d=u(-.003,.014)
            m.rasp(t+d,v*u(.54,1.16),x,z,u(926,2401),u(5638,13744),u(.00077,.00283),.000061)
        if u()<.34:friction(m,t,.269*v,x,z,u(172,686),u(.015,.053),519,4578,.438,.571)
    m.finish(.556,-20.09)

if __name__=='__main__':
    for seed in sys.argv[1:] or ['52','73']:run(int(seed))
