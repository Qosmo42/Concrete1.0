"""A failing moulded cup. Local fracture energy sets the dry attack.
Flow and loss of paste bridges drive much softer tack, not a splash."""
from voice import *

def merge(events):
    # Resolving many ligament failures along the same moving crack as a
    # dozen separate impacts exaggerates high frequencies. Give the initial
    # front the attack, following releases the energy of the after-crackle.
    history=[];spots={}
    for e in events:
        x=e.copy()
        if e['kind'] not in ('crack','click'):
            history.append(x);continue
        shell=e['kind']=='crack'
        cell=(e['kind'],round(e['x']/17),round(e['z']/17))
        old=spots.get(cell)
        if old and e['t']-old['t']<(.018 if shell else .047):
            old['gain']=min(1.5,np.hypot(old['gain'],.674*e['gain']))
            old['chain']+=1
            old['end']=e['t']
        else:
            x['chain']=0;x['end']=e['t']
            history.append(x);spots[cell]=x
    return history
def tack(m,t,x,z,v,f):
    q=times(.054)
    pitch=f*m.u(.68,1.31)
    # Short pull-off of a sticky bridge. Reverse the release spectrum as
    # its air pocket vents. A wide band keeps the chirp almost subliminal.
    env=smooth(q/.00021)*np.exp(-q/m.u(.0019,.0052))
    rise=(1.-np.exp(-q/.0031))*.00276
    wave=(.519*np.sin(2*pi*pitch*(q-rise))+.283*np.sin(2*pi*1.87*pitch*(q-rise*.71)))
    debris=.258*m.noise(184,1182,len(q))+.162*m.noise(921,3041,len(q))+.073*m.noise(2487,5816,len(q))
    m.emit(t,(wave+debris)*env*v,x,z)
def run(seed):
    m=recording('cups',seed);u=m.u;rng=m.rng
    top=[(526,.447,.0049),(974,.39,.0047),(1667,.353,.00411),(2471,.213,.0034),(3180,.318,.0031),
         (4398,.15,.0021),(6137,.098,.00176),(7601,.085,.00104)]
    edge=[(347,.36,.0058),(713,.38,.0053),(1349,.32,.00364),(2722,.243,.00296),(4190,.174,.00184)]
    work=[(236,.273,.0174),(894,.278,.0117),(1268,.286,.0084),(2839,.166,.0078),(4136,.103,.00426)]
    onset=min(e['t'] for e in m.events if e['kind']=='crack')
    for e in merge(m.events):
        k=e['kind'];t=e['t'];x=e['x'];z=e['z'];g=e['gain']**1.37*u(.58,1.13)
        if k=='contact':
            m.rumble(t,.153,x,z,.413)
            modes(m,t,.17,x,z,edge,rate=u(.97,1.31))
            m.rasp(t,.054,x,z,351,2941,.00244)
        if k=='crack':
            r=u(.782,1.25)*(6.7/np.clip(e['width'],2.17,14.3))**.32
            g*=.742 if e['skirt'] else .93
            if t<onset+.0071:g*=1.86
            wear=.62 if t>1.15 else 1.
            modes(m,t,.396*g,x,z,edge if e['skirt'] else top,rate=r,loss=u(.686,1.19),glide=-.087)
            m.rasp(t,.148*g,x,z,771,4869,.00161,.000052)
            m.rasp(t+.00017,.087*g*wear,x,z,2826,11635,.00132,.000031)
            m.rasp(t+.001,.089*g,x,z,190,1661,.00414)
            if g>.732:m.rumble(t,.087*g,x,z,.38)
            for j in range(rng.integers(2,5)+min(e['chain'],12)):
                dt=.00066+rng.exponential(.00382)+u()*(e['end']-t)
                m.rasp(t+dt,u(.038,.118)*g*wear,x,z,u(1651,2993),u(7612,12354),u(.00089,.00191),.000083)
        if k=='click' and (g>.442 or e['steel'] and g>.307):
            v=g*.328*(.92 if e['steel'] else .52)
            modes(m,t,.29*v,x,z,edge,rate=u(.779,1.55),loss=.94)
            m.rasp(t,.119*v,x,z,618,4936,.00177)
            if e['steel']:modes(m,t,.289*v,x,z,work,loss=u(.56,1.16))
    move=m.read('slide');vent=m.read('open')
    slide=sat(move/np.quantile(move,.982))**.481
    give=sat(vent/np.quantile(vent,.985))**.646
    window=smooth((m.x-onset)/.153)*(1.-smooth((m.x-m.release-.096)/.37))
    a=m.trace(slide*window,1.41)
    b=m.trace(give*window,1.664)
    for sign in [-1,1]:
        x=sign*23;z=u(-18,18)
        path=.71+.216*m.noise(5,37)+.118*m.noise(42,152)
        grain=(.0101*m.noise(112,682)+.00652*m.noise(339,1636)+.0028*m.noise(2180,3954))
        rolling=.0097*unit(res(m.noise(113,482),u(177,342),2.87))+.00296*m.noise(51,336)
        rub=grain*(a*.73+b*.49)+rolling*a
        m.emit(0,rub*path,x,z)
    for t,slide0,air,w in zip(m.x,slide,give,window):
        if not w or u()>.027+.11*air+.081*slide0:continue
        x=u(-41,44);z=u(-32,39)
        strength=(.011+.092*slide0+.111*air)*w
        burst=u(.526,1.23)*strength
        t+=u(-.004,.004)
        for j in range(rng.integers(1,4)):
            tack(m,t+rng.exponential(.00462),x,z,burst*u(.512,1.03),u(761,2392))
        if u()<.257:friction(m,t,.139*burst,x,z,u(133,511),u(.018,.061),119,2661,.52,.39)
        if u()<.26:
            # Small clusters of air pockets pulling apart at a newly
            # exposed front. Cavity resonance rises as the bridge closes.
            r=times(.048)
            pitch=u(582,1267)
            rise=pitch*(r-.0081*(1.-np.exp(-r/.0096)))
            pulse=np.sin(2*pi*rise)+.32*np.sin(2*pi*rise*1.837)
            texture=np.clip(.59+.269*m.noise(64,337,len(r)),.16,1.)
            taper=smooth(r/.0029)*np.exp(-r/.0132)
            m.emit(t,pulse*texture*taper*burst*.18,x,z)
    # A yielding paste flows almost silently. Many tiny voids close as
    # the folds brush together. Keep their crackle continuous except
    # where the interfacial loss trace actually goes quiet.
    press=m.trace(window,1.2)*a**.67
    for sign in [-1,1]:
        fr=m.noise(711,1278)+.54*m.noise(1162,2768)+.221*m.noise(1893,5426)+.124*m.noise(3433,10254)
        density=.47+.36*m.noise(18,82)+.23*m.noise(168,394)
        agg=np.maximum(.06,density)**.87
        pop=np.where(m.u(0.,1.,m.n)<.041,1.,0.)*m.noise(318,2400)
        grit=unit(bp(pop,867,7118))*agg
        tooth=.29*unit(res(fr,u(1101,1588),2.31))
        m.emit(0,.0181*press*(.43*fr+tooth+.43*grit)*agg,sign*21,7)
    m.finish(.464,-20.34)
if __name__=='__main__':
    for key in sys.argv[1:] or ['52','68']:run(int(key))
