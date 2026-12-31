"""Audible phases of the brick failure. Pre-existing cracks, friable edges
wearing down under mutual contact, and ringing fragments rolling off
the crushed bed. Input energy comes from the brick solver contact paths.
"""
from voice import *

def seed_web(m,info):
    u=m.u
    end=m.at('burst')
    red=info['red']
    walls=[(329,.41,.0147),(492,.29,.012),(947,.423,.0082),(1461,.31,.0058),(2817,.26,.0043)]
    if not red:walls=[(517,.293,.0141),(807,.303,.0112),(1709,.337,.0063),(3663,.329,.0058),(4762,.244,.0042)]
    seen={}
    for e in m.events:
        if e['kind']!='craze':continue
        x,y,z=e['x'],e['height'],e['z']
        t=e['t']-(z+41)/341000.
        key=(round(x/26),round(z/24),round(y/32))
        dt=t-seen.get(key,-1.)
        seen[key]=t
        if dt<.0033:continue
        early=.71+.26*smooth((end-t)/.139)
        stress=e['load']/max(m.force)
        energy=e['gain']*(.761+.43*stress)*early
        size=np.clip(np.sqrt(e['area']),.91,21.)
        gain=min(.91,energy**.7)*u(.049,.079)
        velocity=(5.1/size)**.169*u(.773,1.31)
        modes(m,t,gain,x,z,walls,attack=.00026,rate=velocity,scatter=.147,
              loss=(.51+.22*early)*u(.43,.72),glide=-.138)
        # On a drying porous face, rough faces slip before the last
        # ligament parts. Never use the break of the following rib.
        m.rasp(t-.0031,.147*gain,x,z,1162,5238,.00381,.001641)
        m.rasp(t+.00028,.414*gain,x,z,701,4913,.00214,.00017)
        m.rasp(t+.00012,.29*gain,x,z,2841,11173,.00076,.00007)
    # Follow the release wave from one web to the next. The exposed bores
    # acquire their own shorter resonance as the loose rubble fills them.
    for j in range(5 if red else 6):
        x=info['width']*((j+.5)/(5 if red else 6)-.5)
        z=u(-39,39)
        start=end+u(.00037,.014)+abs(x)*.000103
        modes(m,start,u(.034,.068),x,z,walls,rate=u(.54,1.17),loss=u(.471,.92),scatter=.183)
        friction(m,start+.0018,.00931,x,z,u(131,567),u(.022,.046),311,4391,.54,.32)

def grit(m,info,contacts):
    u=m.u;red=info['red']
    density=np.zeros((4,len(m.x)))
    speed=density.copy()
    strongest={}
    begin=m.at('burst')
    for ev in contacts:
        t,i,j,E,_,_,_,v=ev['row'];contact=ev['info']
        if t<begin or v<38. or E<1.e-7:continue
        x,y,z=contact['p']
        if y< -63 or abs(x)>231 or abs(z)>224:continue
        vel=contact['slide']
        k=round(t*m.fps)
        if k<0 or k>=len(m.x):continue
        panel=2*(x>0)+(z>0)
        if vel>12.:
            weight=(E*min(1.73,vel/349.))**.623
            density[panel,k]+=weight
            speed[panel,k]+=weight*vel
        # Chipped angular surfaces make a short scrape as they rotate
        # and then strike. Resolve one foreground impact per local group.
        sector=(panel,round(t/.0137))
        e=E*(.31+.69*min(1.3,v/319.))
        if e<3.78e-6:continue
        if sector not in strongest or e>strongest[sector][0]:
            strongest[sector]=(e,t,x,y,z,vel,v,min(i,j)<0)
    for j in range(4):
        w=m.trace(density[j],1.23)
        v=m.trace(speed[j],1.23)/np.maximum(.00003,w)
        intensity=np.minimum(1.43,w/.0036)**.54
        smoothed=gaussian_filter1d(intensity,fs*.0037)
        grip=np.clip(.58+.38*m.noise(5,47)+.31*m.noise(81,284),.0,1.76)
        yr=m.Z(m.n)*(u(0,1,m.n)<.0217)
        scratch=unit(bp(yr,1281,7240))
        granular=.557*scratch+.353*m.noise(1543,6266)+.244*m.noise(4334,10766)
        hard=.612*m.noise(312,1528)+.411*unit(res(m.noise(163,1176),331 if red else 637,3.94))
        shift=sat(v/433.)
        dust=.548*hard+(.393+.33*shift)*granular
        m.emit(0,.0053*dust*smoothed*grip,46 if j//2 else -46,33 if j%2 else -33)
    ringing=([(247,.31,.016),(539,.297,.0129),(1091,.268,.0089),(2613,.233,.0053)]
             if red else [(514,.22,.014),(1018,.341,.013),(2234,.284,.0093),(3721,.239,.0074)])
    count=0
    for E,t,x,y,z,vel,v,steel in strongest.values():
        rate=(1.13 if steel else .851)*u(.74,1.4)
        damp=u(.42,.833)*(.71+.26*smooth((t-begin-.071)/.284))
        g=min(1.361,(E/.000176)**.456)*u(.65,1.18)
        if g<.17:continue
        count+=1
        t+=u(-.00048,.000916)-z/343000.
        # Loaded fragments are briefly muffled, exposed pieces have a
        # more hollow ceramic ring as they fall onto the deck.
        gain=.043*g*(1. if steel else .613)
        modes(m,t,gain,x,z,ringing,rate=rate,scatter=.149,loss=damp)
        m.rasp(t,.34*gain,x,z,513,3321,u(.00117,.00481))
        m.rasp(t,.211*gain,x,z,2731,9148,.00114,.000081)
        if vel>115 and g>.28:
            friction(m,t-.0037,gain*.17,x,z,u(153,682),u(.0061,.026),361,6457,.46,.249)
    print('foreground contacts',count,'groups',len(strongest))
