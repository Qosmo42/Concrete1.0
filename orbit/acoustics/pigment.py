"""Brittle wax cores, paper bridges and wax sliding on scratched steel."""
from voice import *
def make(seed):
    m=recording('crayons',seed);u=m.u;rng=m.rng
    core=[(521,.211,.0053),(948,.344,.0061),(1593,.268,.0044),(2594,.265,.00391),
          (3467,.137,.0031),(5241,.122,.0026),(7691,.087,.00149)]
    table=[(287,.189,.022),(612,.193,.011),(1292,.143,.0087),(2149,.097,.0067),(4381,.083,.0054)]
    # Adjacent solver patches of a single contact must not sound like
    # individual objects. Use the initial onset, centroid and damped energy.
    grouped={};masked=[]
    for e in m.events:
        if e['kind'] not in ('tap','flatten'):
            masked.append(e);continue
        glue=e['kind']=='flatten'
        bucket=(e['kind'],round(e['x']/28.),round(e['z']/28.))
        q=grouped.get(bucket)
        if q is not None and e['t']-q['t']<(.087 if glue else .027):
            w=e['gain']**2/(e['gain']**2+q['gain']**2)
            for channel in ('x','z'):q[channel]+=w*(e[channel]-q[channel])
            q['gain']=min(1.18,(q['gain']**2+.33*e['gain']**2)**.5)
        else:
            grouped[bucket]=e.copy();masked.append(grouped[bucket])
    for e in masked:
        k=e['kind'];t=e['t'];x=e['x'];z=e['z'];g=e['gain']*u(.793,1.14)
        if k=='contact':
            m.rumble(t,.217,x,z,.413)
            modes(m,t,.179,x,z,table)
            for i in range(8):
                m.rasp(t+u(0.,.021),u(.014,.044),u(-22,22),u(-23,21),315,3963,.00431)
        if k=='split':
            if seed==81:
                g*=u(.43,1.22)*(.31+.69*np.clip((3.86-t)/.88,0.,1.))
            size=np.clip(e['width']/7.924,.29,1.092)
            scale=u(.82,1.317)*size**(-.41)
            modes(m,t,.637*g,x,z,core,rate=scale,attack=.000053,glide=-.18)
            m.rasp(t,.163*g,x,z,528,6922,.00192,.000047)
            m.rasp(t,.101*g,x,z,2671,14136,.00108,.000058)
            m.rasp(t+.00059,.177*g,x,z,225,1821,.00483,.000157)
            for h in range(rng.integers(3,10)):
                dt=rng.exponential(.00468)
                m.rasp(t+dt,u(.021,.077)*g,x,z,u(1122,2148),u(6814,12027),u(.00093,.00273),.000064)
            if g>.667:m.rumble(t,.122*g,x,z,.62)
        if k=='paper':
            duration=u(.023,.066)
            v=g*u(.071,.124)
            # Short fibre pulls join into a noisy tear with a dry attack.
            friction(m,t-.004,v,x,z,u(712,2418),duration,984,12891,.461,.691)
            for h in range(rng.integers(7,24)):
                dt=duration*u()**1.54
                m.rasp(t+dt,v*u(.26,.93),x+u(-4,4),z,u(729,2328),u(6738,13268),u(.00091,.0027))
        if k=='tap':
            struck=e['target']<0 or e['target']>=(266 if seed==52 else 288)
            scale=u(.82,1.43)
            v=g**1.47*u(.31,.62)
            modes(m,t,.441*v,x,z,core,rate=scale,loss=.731,scatter=.056)
            m.rasp(t,.196*v,x,z,304,3841,.00267)
            m.rasp(t,.066*v,x,z,1628,9562,.00156)
            if struck:
                modes(m,t,.657*v,x,z,table,rate=u(.934,1.025))
                m.rumble(t,.153*v,x,z,.325)
            if g>.516:friction(m,t+.001,.053*g,x,z,u(241,713),u(.018,.067),418,5784,.41,.37)
        if k=='flatten' and u()<(.228 if seed==52 else .163):
            t+=u(-.012,.015)
            v=u(.011,.053)*g
            m.rasp(t,.51*v,x,z,499,2841,.00271)
            friction(m,t,v*.459,x,z,u(144,658),u(.031,.069),281,4276,.48,.38)
            if u()<.228:
                modes(m,t,v*.56,x,z,core,rate=u(.67,.981),loss=.614)
    sliding=m.trace(sat(m.read('slip')/21.3)**.433,2.06)
    flow=m.trace(sat(m.read('wax')/np.quantile(m.read('wax'),.978))**.384,1.54)
    for sign in [-1,1]:
        x=sign*31;z=u(-19,19)
        rasp=.032*m.noise(371,2617)+.018*m.noise(1353,4211)+.013*m.noise(3318,8342)
        body=.032*m.noise(114,581)+.0185*unit(res(m.noise(73,838),u(244,452),3.69))
        pulse=np.clip(.844+.319*m.noise(11,51)+.21*m.noise(78,419),.17,1.61)
        shoulder=np.sin(phase(131.+71.*flow+11.*m.noise(4,123)))
        out=(rasp*sliding*(.53+.47*flow)*(.812 if seed==52 else .686)+body*flow*(.49+.51*sliding)+.0096*shoulder*flow)*pulse
        m.emit(0,out,x,z)
    m.finish(.568,-18.11 if seed==52 else -19.74)
if __name__=='__main__':
    for s in sys.argv[1:] or ['52']:make(int(s))
