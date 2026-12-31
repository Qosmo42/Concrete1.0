"""Close perspective on a thin moulded shell and a much quieter
granular, slow-moving paste. Keep the shell path, the filling path and
detachment on withdrawal separate. Durations are in seconds.
"""
from voice import *
from confection import merge
from unpack import unpack
from scipy.spatial import cKDTree

def crack(m,e,u,start,white):
    # A propagating front produces a single dry flap and several smaller
    # breaks. The width of the flake controls the coupled skirt modes.
    skirt=e['skirt']
    t,x,z,g=e['t'],e['x'],e['z'],e['gain']
    L=np.clip(e['width'],2.64,22)
    early=t-start
    rate=(.92 if white else 1.07)*u(.76,1.28)*(7.2/L)**.41
    rate*=1. if skirt else .86
    # Chocolate softens as the broken pieces are pushed into the filling.
    damp=.53+.39*np.exp(-early*1.618)
    g*=u(.567,1.15)*(1.+.037*np.sqrt(e['chain']))*(.596 if skirt else 1.)*(.797+.39*damp)
    if early<.013:g*=1.21
    bank=[(663,.374,.0037),(1156,.476,.0028),(1816,.448,.00275),
          (2861,.381,.00239),(3976,.239,.00152),(5401,.219,.00129),
          (7146,.156,.000912),(8687,.099,.00089)]
    modes(m,t,.337*g,x,z,bank,rate=rate,loss=damp*u(.71,1.29),scatter=.135,glide=-.132)
    modes(m,t+.00037,.173*g,x,z,[(349,.42,.00572),(638,.47,.00414),(841,.332,.00319),(1419,.17,.00326)],
          rate=rate*1.01,loss=damp*.96,scatter=.11,glide=-.23)
    # The impulse has a finite edge, and only the instant of separation
    # exposes a glassy snap. Debris follows at a much lower level.
    m.rasp(t,.085*g,x,z,1497,7890,.00114,.000037)
    m.rasp(t,.128*g,x,z,444,3331,.00172,.000073)
    m.rasp(t+.00042,.041*g,x,z,3361,11320,.00091,.000051)
    if early<.089 or g>.829:m.rasp(t+.00061,.067*g,x,z,196,1331,.00295)
    if g>.441 or e['chain']:
        for j in range(1+min(5,e['chain'])):
            dt=u(0.,e['end']-t)+.00035+m.rng.exponential(.0034)
            m.rasp(t+dt,u(.01,.029)*g,x+u(-3,3),z,1377,10238,u(.000497,.00131),.000053)

def wafer(m,start,white):
    u=m.u
    for e in merge(m.events):
        x,z,t=e['x'],e['z'],e['t']
        if e['kind']=='contact':
            m.rumble(t,.154,x,z,.39)
            modes(m,t,.28,x,z,[(457,.364,.0056),(968,.264,.0044),(1537,.243,.003),(3542,.119,.002)])
            m.rasp(t,.063,x,z,832,3317,.00187)
        elif e['kind']=='crack':crack(m,e,u,start,white)
        elif e['kind']=='click':
            g=e['gain']
            if not e['steel'] and g<.659:continue
            g=g**1.58*u(.69,1.16)*(.91 if e['steel'] else .416)
            h=.62 if t<start+.718 else .277
            m.rasp(t,.075*g*h,x,z,683,4182,.00153)
            m.rasp(t+.00038,.068*g*h,x,z,2119,9408,.001039)
            if g>.187:
                modes(m,t,.12*g*h,x,z,[(947,.45,.0037),(2239,.31,.0038),(3128,.17,.0031)],
                      rate=u(.741,1.43),glide=-.091)
            if e['steel'] and g>.471:
                modes(m,t,.057*g,x,z,[(374,.366,.0149),(821,.274,.0094),(1268,.28,.0084),(2839,.21,.0053)],
                      loss=u(.43,.9))

def thumb(m,t,x,z,g,f,pull):
    # Intermittent low-mid creak of a viscoplastic plug. Work rises up to
    # the breakaway. The viscous contact filters the release very quickly.
    u=m.u
    dt=u(.012,.026) if pull else u(.005,.013)
    q=times(dt*3.3)
    envelope=smooth(q/(dt*u(.089,.594)))*np.exp(-q/(.532*dt))
    noise=m.noise(103,1773,len(q))
    rate=f*(.61+.163*m.noise(28,221,len(q))+.636*(1.-np.exp(-q/.0067))+u(-.35,.212)*q/dt)
    wave=np.sin(phase(rate))+.367*np.sin(phase(1.831*rate))
    granular=.33*unit(res(noise,2.34*f,3.42))+.263*noise
    phaseNoise=.94+.217*m.noise(152,386,len(q))
    pulse=(.553*wave+.813*granular)*phaseNoise*envelope
    m.emit(t,g*pulse,x,z)
    if pull:
        m.rasp(t+.51*dt,.138*g,x,z,1063,5919,.00181,.000346)
        v=times(.044)
        band=f*u(1.36,2.78)
        rise=band*(v-.00323*(1.-np.exp(-v/.00371)))
        retraction=np.sin(2*pi*rise)+.187*np.sin(2*pi*2.19*rise)
        m.emit(t+.51*dt,.749*g*retraction*smooth(v/.00067)*np.exp(-v/.00267),x,z)

def tear(m,start,meta,d):
    # Reference neighbours form bridges. Emit a single break when a
    # bridge is pulled apart, never a second event from solver jitter.
    p=d['paste']
    X=d['stock'][:,:3]
    u=m.u
    r=d['stock'][:,3].mean()
    a,b=cKDTree(X).query_pairs(2.32*r,output_type='ndarray').T
    limit=((1.61+.169*u(-1.,1.,len(a)))*(d['stock'][a,3]+d['stock'][b,3]))**2
    prev=np.sum((p[0,a]-p[0,b])**2,axis=1)
    intact=prev<limit
    dt=meta['interval']/m.fps
    first=meta['start']/m.fps
    rho=meta['die']
    n0=len(a)
    for j in range(1,len(p)):
        t=first+j*dt
        step=p[j]
        distance=np.sum((step[a]-step[b])**2,axis=1)
        loss=np.flatnonzero(intact&(distance>=limit))
        level=smooth((t-start-.039)/.379)*smooth((m.release+.113-t)/.523)
        if len(loss) and level>.001:
            # Resolve the faster exposed shear rather than the material
            # still completely muffled under the disk.
            mid=(step[a[loss]]+step[b[loss]])*.5
            rim=np.hypot(mid[:,0],mid[:,2])
            exposure=.19+.81*smooth((rim-rho*.406)/(rho*.771))
            speed=sat((np.sqrt(distance[loss])-np.sqrt(prev[loss]))/r)
            importance=exposure*(.21+speed**.51)
            groups=m.rng.poisson(min(6.1,importance.sum()*.026*level))
            for index in m.rng.choice(len(loss),size=groups,p=importance/importance.sum()):
                e=loss[index]
                x,y,z=mid[index]
                moment=t-dt*sat((distance[e]-limit[e])/(distance[e]-prev[e]))
                g=(.008+.019*importance[index])*(.74+.56*level)*u(.58,1.39)
                dy=u(0,1)
                thumb(m,moment,x,z,g,u(312,971),dy<.61)
                # A sticky interface has an alternating sequence of
                # smooth separation and small rough areas of pull-out.
                if dy<.231:
                    for _ in range(m.rng.integers(1,5)):
                        m.rasp(moment+m.rng.exponential(.0042),g*u(.083,.211),x,z,764,4941,u(.00094,.0039),.000239)
        intact[loss]=False
        prev=distance
    print('paste bridges',n0,'remaining',int(intact.sum()))

def smudge(m,t,x,z,g,drag):
    # Yield and sudden wet separation of a squeezed spoonful. The cavity
    # becomes shorter as material folds over it. Most of the excitation
    # is noisy slip, with damped, overlapping vent sounds at separation.
    u=m.u
    length=u(.029,.091)*drag
    v=times(length)
    b=v/length
    pitch=u(160,343)*(.68+1.45*b**1.123+.091*m.noise(16,154,len(v)))
    vibrate=phase(pitch)
    envelope=np.maximum(0.,np.sin(pi*b))**1.061
    envelope*=np.maximum(0.,.712+.159*m.noise(13,81,len(v))+.198*m.noise(91,292,len(v)))
    y=m.noise(107,963,len(v))
    thick=(.22*np.sin(vibrate)+.113*np.sin(2.483*vibrate)+.283*y+.246*m.noise(848,2844,len(v)))
    m.emit(t,g*envelope*thick,x,z)
    for j in range(m.rng.integers(3,8)):
        r=times(.023)
        k=u(.51,1.14)
        a=u(.041,.178)*g*(1.73-.71*k)
        decay=u(.00091,.0026)
        freq=u(536,2771)*k
        curve=freq*(r-.00194*(1-np.exp(-r/.00224)))
        ring=np.sin(2*pi*curve)+.126*np.sin(10.7*curve)
        burst=smooth(r/.000217)*np.exp(-r/decay)
        m.emit(t+length*k,a*burst*(ring+.187*m.noise(1847,4029,len(r))),x,z)
def bed(m,start,white):
    u=m.u
    a=m.read('slide');b=m.read('open');c=m.read('pore')
    def norm(q):return sat(q/max(1.e-8,np.quantile(q,.978)))
    w=smooth((m.x-start-.018)/.319)*smooth((m.release+.084-m.x)/.475)
    load=norm(m.force)**.43
    rub=norm(a)**.543
    open=norm(b)**.593
    porosity=norm(c)**.683
    flow=m.trace(w*(.693*rub+.211*open+.23*load),1.81)
    exposed=m.trace(w*porosity,1.18)
    for side in [-1,1]:
        # A creased lobe drags, resists and slips. Both contact area and
        # the number of newly exposed surfaces change along the stroke.
        low=m.noise(105,644)
        mid=m.noise(283,1741)
        thick=unit(res(low,u(232,482),3.87))*.39+.47*low+.357*mid
        pulse=np.maximum(.013,.62+.31*m.noise(3,18)+.24*m.noise(23,122))
        grain=np.maximum(.013,.72+.26*m.noise(14,72)+.41*m.noise(160,483))
        grit=unit(bp(m.Z(m.n)*(u(0.,1.,m.n)<.0171),913,5931))
        high=m.noise(1689,6849)
        level=(.598*flow+.412*exposed)*grain
        loose=.0047*thick*flow*pulse+.00214*level*(.583*grit+.274*high+.467*mid)
        # Particles in the lubricated, dense bed lose their high end
        # under load. A low, almost continuous drag bridges the bursts.
        sticky=m.noise(131,739)+.318*m.noise(692,2317)
        breath=.86+.224*m.noise(1.3,11.)+.118*m.noise(18,52)
        rasp=unit(res(sticky,u(323,737),4.16))
        loose+=.0051*flow*(.52*rasp+.636*sticky)*breath
        m.emit(0,loose,side*29.,u(-24,14))
    for j,(t,press) in enumerate(zip(m.x,w)):
        if press<.01:continue
        x=u(-39,39);z=u(-23,27)
        power=press*(.39*rub[j]+.259*open[j]+.337*load[j])
        if u()<.181*power:
            smudge(m,t,x,z,power*u(.028,.111),1. if white else 1.23)
        if u()<.153*power:
            v=power*u(.022,.084)
            thumb(m,t,x,z,v,u(188,537),True)
            if u()<.714:
                friction(m,t+.0025,.194*v,x,z,u(141,429),u(.008,.037),116,2374,.52,.34)
        if u()<.209*load[j]*rub[j]:
            # Small roasted kernels under increasing compression, with
            # no long modal tail. A muffled burst ends each fracture.
            v=power*u(.034,.082)
            m.rasp(t,v*.492,x,z,771,4235,.00192)
            for i in range(m.rng.integers(2,6)):
                m.rasp(t+m.rng.exponential(.0029),v*u(.13,.35),x,z,2157,8614,u(.00087,.00206))
    # The adhesive rim peels back as the tool begins to withdraw.
    smudge(m,m.release+.019,u(-17,17),21,.087,1.43)
    for i in range(8 if white else 5):
        t=m.release+u(.009,.145)
        x=u(-29,29);z=u(-28,24)
        thumb(m,t,x,z,u(.032,.071),u(279,1021),True)

def run(seed):
    m=recording('cups',seed)
    meta,d=unpack(m.key)
    start=min(e['t'] for e in m.events if e['kind']=='crack')
    wafer(m,start,meta['white'])
    tear(m,start,meta,d)
    bed(m,start,meta['white'])
    m.finish(.443,-19.47)

if __name__=='__main__':
    for key in sys.argv[1:] or ['52','68']:run(int(key))
