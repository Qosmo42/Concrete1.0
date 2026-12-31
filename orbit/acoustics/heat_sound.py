"""Hot compression on the actual contact and peeling clocks.

The radial traction histories excite a small coupled model of the frame,
ram and dies. Their sliding velocities drive two irregular surface textures.
Each fracture and rebound is synthesized from the geometry of one piece of
scale. Radiation levels and mounting losses are artistic estimates.
"""
from voice import *
from impacts import Pressure,contact_time
from steel_voice import arrival,toolingLoss,balance
from anvil import Radiator
from deck import Deck
from free_hits import Flights
from unpack import unpack
from scipy.linalg import eigh

# Millimetres, seconds, N, g, C throughout the archive.
def settings(name,g):
    return float(os.getenv('FORGE_'+name.upper(),g))

def hot_contact(m,pulse,head,base,deck,state,tool):
    # Four moving lumps: crown, piston assembly, anvil and bench.
    # Couple the tools through the tangent load on the blank, limited
    # by two compliant jaw interfaces. Separate squeeze and lift.
    full=m.force.max()
    contacts=[e for e in m.events if e['kind'] in ('dieTouch','recoil')]
    for j,e in enumerate(contacts):
        close=e['kind']=='dieTouch';open_end=e['t']>=m.release-.004
        t=e['t']
        index=round(t*m.fps)
        end=min(index+6,len(m.x))
        after=slice(index,end) if close else slice(index-3,index+1)
        peak=max(m.force[after])
        area=max(m.read('dieArea')[after])
        force=sat(peak/full)
        h=max(1.,m.gap[index]-12)
        T=m.read('topHeat')[after];T=T[T>0]
        C=np.mean(T) if len(T) else 820.
        # Elastic spring for the first fraction of an impact. The
        # high-temperature contact progressively closes the interface.
        modulus=np.interp(C,[660.,923.,1175.],[139.,82.,39.])
        tangent=max(1.,area)*modulus/h
        kn=1.e6/(1./tangent+2./(397.+force*412.))
        k=np.array([89.7,23.57,kn*1e-6,877.,109.1])*1e6
        W=np.array([[1,0,0,0],[-1,1,0,0],[0,-1,1,0],[0,0,-1,1],[0,0,0,1.]])
        mass=np.array([87.,19.5+.008*tool,38.1,173.])
        if open_end:k[2]*=.13
        eig,q=eigh(W.T@(k[:,None]*W),np.diag(mass))
        f=np.sqrt(eig)/(2*pi)
        source=q.T@np.array([-.041,1.,-1.,.041])
        acc=(np.array([-.25,1.,-.92,.26])@q)*source
        A=norm(acc/(1.+(f/307.)**2.2))
        time=times(.258)
        speed=e['closure'] if close else abs(e.get('rate',0))
        speedgain=(.2+.8*sat(speed/27.)**.6) if close else .193+.359*force
        gain=(.81+.33*force)*speedgain
        if close:
            # Successive contacts on an already machined/cooled imprint
            # close a smaller number of remaining surface voids.
            gain*=1.-.29*min(e['pass'],2)
        elif open_end:gain*=.69
        else:gain*=.234 if t>=m.at('bottom')-.004 else .53
        cooling=sat((1162-C)/381)
        width=.00028+.00071*(1-cooling)+1.92e-4*(1.-speedgain)
        if not close:width=.00178 if not open_end else .00063
        excitation=pulse.modes(width,f)
        osc=np.sin(2*pi*f[:,None]*time)
        decay=(.0037+.029*np.exp(-f/216.))*(1.17-.41*force)
        wave=(A*excitation)@(osc*np.exp(-time/decay[:,None]))
        wave*=smooth(time/(width*.84))*smooth((time[-1]-time)/.011)
        m.emit(t,gain*(.221 if close else -.174)*wave,9.,-5.)
        r=np.sqrt(area/pi)
        ix=min(len(state)-1,index+2) if close else max(0,index-1)
        if close:
            # Weight each concentric annulus by its share of axial load.
            # Keep the compact force pulse separate from the large-area
            # projection. A colder, harder end has a shorter attack.
            for side,plate in enumerate((base,head,deck)):
                y=h*min(1,side) if side!=2 else 0.
                radius=.38*np.arange(128)
                load=state[ix,min(1,side),:,3]*radius
                if not np.any(load):continue
                weight=load/load.sum()
                radius=radius[np.searchsorted(np.cumsum(weight),(.5+np.arange(5))/5)]
                theta=(np.arange(7)+m.u())*2*pi/7.
                x=(radius[:,None]*np.sin(theta)).ravel()
                z=(radius[:,None]*np.cos(theta)).ravel()
                thrust=np.clip(1.+(x*.014+z*.007)*(1-cooling),.36,2.)
                projection=plate.project(x,z)
                b=plate.sign*np.average(projection[:,1,:],axis=0,weights=thrust)
                tau=width*[.81,.74,1.42][side]
                a=b*pulse.modes(tau,plate.f)
                w=a@plate.bank(True,False,side!=1)
                w=norm(w)*min(1.,np.linalg.norm(w)/.08)
                m.emit(t+.52*tau,.84*gain*[1.15,.41,2.18][side]*w,x.mean(),z.mean())
            # Local sharp initial patches of oxide hitting the tool.
            for v in range(11):
                theta=m.u(-pi,pi)
                dT=m.rng.exponential(.0021+width)
                x,z=np.sin(theta)*r,np.cos(theta)*r
                dur=width*m.u(.18,.83)
                v=gain*m.u(.066,.242)*(.74+.62*cooling)
                pulse.launch(m,t+dT,v,dur,x,z)
                m.rasp(t+dT,v*.46,x,z,537,8471,.0028,.00011)
        # A small distribution of distances across the footprint
        # brings the asperities into contact at different times. The low
        # structural response broadens as it travels through the clamps.
        hold=e.get('force',0.)/full
        give=1.-cooling if close else .36+hold
        dur=.0023+give*.014
        impulse=np.zeros(round(fs*.272))
        n=87 if close else 63
        onset=m.rng.gamma(1.29,.53*dur,size=n)
        amp=m.rng.lognormal(-.46,.87,size=n)*np.exp(-onset/(1.6*dur))
        np.add.at(impulse,np.clip(np.rint(onset*fs).astype('i'),0,len(impulse)-1),amp)
        impulse*=1./np.linalg.norm(impulse)
        # Broad, short-lived modes of a preloaded steel stack.
        noise=m.Z(len(impulse))
        energies=bp(impulse,97.,1436.)
        contact=norm(energies)*.65+norm(bp(impulse,133.,4278.))*.63
        contact+=.23*norm(bp(impulse,834.,11691.))
        for plate,strength in [(deck,1.76),(base,.91),(head,.383)]:
            p=plate.project([r*.43],[r*.16])[0,1]
            drive=p@plate.bank(pressed=close,short=not close,step=(plate is head))
            q=signal.fftconvolve(impulse,drive)[:len(impulse)]
            contact+=strength*norm(q)
        timespan=np.arange(len(impulse))/fs
        attack=smooth(timespan/.0018)*np.exp(-timespan/(dur*1.42))
        low=norm(bp(noise,65,311)*attack)
        mid=norm(bp(m.Z(len(low)),241.,1874.)*attack)
        clunk=2.13*low+1.27*mid+.42*norm(bp(m.Z(len(low)),988.,9634.)*attack)
        m.emit(t+.000216,gain*(.61*contact+clunk),-11.,14.)
        if close and e['pass']>0:
            # A returning shoe over the previous upset area first seats
            # on a cooler, more developed rim and then the pad takes up.
            g=(.36+.42*e['pass'])*gain
            A=m.u(0.,2*pi)
            x,z=np.sin(A)*r,np.cos(A)*r
            offset=m.u(.0031,.0088)
            pulse.plate(m,base,t+offset,g*.172,[x,12.,z],[.28,-1.,.114],.000197,False,True)
            m.rasp(t+offset,g*.096,x,z,238.,2833.,.0075,.00033)
            m.rasp(t+offset+.015,g*.094,-x,-z,82.,418.,.013,.0034)
        if not close:
            # Return valve and motion are on the actuator bus. This is the
            # release of the stuck interface at the edge of the imprint.
            for k in range(5+int(force*8)):
                delay=m.rng.exponential(.004+.008*force)
                x=r*m.u(-1,1)
                z=r*m.u(-1,1)
                dur=m.u(.000104,.00045)
                pulse.plate(m,base,t+delay,gain*m.u(.017,.055),[x,0.,z],[.27,-1.,.26],dur,True,not open_end)
                m.rasp(t+delay,.039*gain,x,z,241,4437,m.u(.0011,.0032))
        print('impact row',j,round(t,4),int(C),int(area),int(peak),'Hz',f.round(1),'load',round(gain,2))

def rolling(m,transfer):
    # Slip on the concentric bands is stored as integrated local travel.
    # Recover a nonnegative flux, then run contact grains over each band.
    # The grain intervals are integrated in distance rather than time.
    rate=m.read('upsetRate')
    force=m.force/m.force.max()
    press=m.trace(force,.96)
    work=m.trace('plasticPower',1.1)
    speed=m.trace(rate,1.25)
    creep=sat(work/1491.)**.64
    for direction in [-1,1]:
        lo=m.noise(41,173)
        vibration=.71*unit(res(lo,82,4.4))+.57*unit(res(lo,113,6.1))
        vibration+=.46*unit(res(m.noise(115,314),184,6.7))
        vibration+=.23*unit(res(m.noise(241,718),377,6.7))
        wobble=np.clip(.91+.33*m.noise(2.7,15)+.17*m.noise(19,109),.17,1.71)
        weight=(.0032+.0067*press**.72)*creep*wobble
        m.emit(0,(.74*vibration+.57*lo+.31*m.noise(165,734))*weight,direction*23.,16.)
    for side in range(2):
        state=transfer[:,side]
        X=.38*np.arange(128)
        P=state[:,:,3]
        velocity=np.maximum(0.,np.diff(state[:,:,2],axis=0,prepend=state[:1,:,2]))*m.fps
        power=P*X*velocity
        active=power.sum(1)
        base=max(1.,np.percentile(active,98.4))
        for j in range(4):
            k=slice(j,None,4)
            strength_band=power[:,k].sum(1)
            velocity_band=(velocity[:,k]*power[:,k]).sum(1)/np.maximum(1.,strength_band)
            slip=m.trace(velocity_band,1.36)
            load=sat(4*m.trace(strength_band,1.84)/base)**.543
            # Frictional flow and individual tearing junctions. Power
            # builds at different radii as the annulus changes its bore.
            travel=np.cumsum(slip)/fs
            dx=np.exp(m.u(-.72,.89,round(max(2.,travel[-1])*280.)))*m.u(.008,.021)
            J=np.cumsum(dx)
            hits=np.searchsorted(travel,J[J<travel[-1]])
            grains=np.zeros(m.n)
            if len(hits):
                gain=m.rng.lognormal(-.31,.87,len(hits)).clip(.08,4.)
                grains[hits]=gain
            r=(j*2+side)*.5*pi/2
            x,z=24*np.sin(r),24*np.cos(r)
            texture=.49*unit(bp(grains,431,5196))+.32*unit(res(grains,1247+j*164,5.19))
            texture+=.43*unit(res(grains,339+j*67,3.08))
            rub=.35*m.noise(145,1641)+.17*m.noise(1148,5216)
            w=np.clip(1.+.37*m.noise(3,19)+.27*m.noise(11,89),.03,2.07)
            m.emit(0,load*(.00077*texture+.00117*rub)*w,x,z)
        # Micro-welds giving way. A build-up of local relative movement,
        # then a short rasp and loss of support. Irregularly spaced.
        energy=m.trace(sat(active/base),.91)
        wait=m.u(.01,.048)
        total=np.cumsum(energy)/fs
        while wait<total[-1]:
            i=int(np.searchsorted(total,wait))
            scale=energy[i]**.67
            a=m.u(-pi,pi)
            radius=m.u(.47,.96)*m.read('widest')[min(len(m.x)-1,round(m.fps*m.t[i]))]
            x,z=radius*np.sin(a),radius*np.cos(a)
            length=m.u(.025,.121)
            tone=m.u(96.,364.)*(.74+.43*press[i])
            friction(m,m.t[i],m.u(.0026,.0061)*scale,x,z,tone,length,low=79,high=m.u(1183.,3177.),rough=.134,sharp=.61)
            wait+=m.u(.047,.112)

    # Flow over the two press faces. Rising sliding rate exposes a
    # fine, nonrepeating rush, followed by a rub that trails the motion.
    for sign in [-1,1]:
        inlet=sat(m.trace('slipPower',1.53)/34.)
        hiss=.29*m.noise(2807.,15801.)+.43*m.noise(743.,7751.)+.64*m.noise(389.,1581.)
        changing=np.clip(.94+.38*m.noise(3.74,18.)+.24*m.noise(33.,135.),.069,1.85)
        flow=creep*.32+inlet**.61
        passed=signal.lfilter([1.-.99974],[1.,-.99974],flow)
        m.emit(0,.00173*changing*hiss*(.41*flow+.59*passed),sign*16.,-8.)
    # Short imperceptible stalls at the surface can accumulate enough
    # elastic energy for groups of low-frequency complaints. One set
    # of ringing masses loads up and relaxes between those slips.
    slip=sat(m.trace('slipPower',.97)/16.)
    turns=np.cumsum(slip)/fs
    pos=m.u(.011,.132)
    while pos<turns[-1]:
        k=np.searchsorted(turns,pos)
        a=m.u(.0019,.0064)*slip[k]**.61
        x=m.u(-28,28);z=m.u(-24,24)
        duration=m.u(.057,.277)
        r=times(duration)
        n=len(r)
        direction=m.u(-.41,.46)
        centre=m.u(117.,227.)*(.82+press[k]*.49)
        f=centre*(1.+direction*r/duration+.047*m.noise(15.,61.,n))
        phi=phase(f)
        wave=np.sin(phi)+.47*np.sin(2.038*phi)+.23*np.sin(3.12*phi)
        voice=wave*(.59+.33*m.noise(11.,95.,n))+.57*m.noise(93.,448.,n)
        env=np.sin(pi*r/duration)**1.153
        m.emit(m.t[k],a*voice*env,x,z)
        pos+=m.u(.039,.114)
    # A heavily loaded hose carries the pump shaft orders even when
    # the ram is creeping. The accent changes as the two contact zones
    # stick or slide. Keep a distinct, compact sound for a stalled tool.
    speed=sat(speed/22.)
    taper=1./(1.+m.trace('dieArea',1.43)*.0014)
    load=m.trace(sat(m.force/200000.)**.56,2.19)
    warm=m.trace(sat((m.read('topHeat')-728.)/476.),2.67)
    if m.key.endswith('23'):
        rib=1.163
    else:rib=.94
    # Harmonics of the shaft and its load-dependent sidebands. Small
    # coherent rises under load sit under the contact texture.
    rng=np.random.default_rng(53298 if rib==.94 else 15311)
    shaft=19.814+3.31*speed+1.78*load+.48*np.sin(23.*m.t)+.37*m.noise(1.1,14.)
    base=phase(shaft)
    tooth=base*9.0+.39*np.sin(1.673*base)+.58*m.noise(2.,21.)
    gain=load**.89*(.53+.41*speed+.79*press)
    tone=(np.cos(2.935*base)+.51*np.cos(6.*base+.27*np.cos(base))+.43*np.cos(4.97*base))
    tone+=np.cos(tooth)*(.71+.41*taper)+.62*np.cos(2*tooth)+.43*np.cos(4*tooth+.43)
    tone*=(.00271 if rib>1. else .0039)*(.95+.24*m.noise(4.1,28.))
    m.emit(0,gain*tone,43.,-47.,near=.46)
    if rib>1.:
        # Trapped air moving upward on relief, and the shrinking bore.
        # Smooth edge-release noise is short and local to the steel eye.
        t=m.at('release')
        for side in [-1,1]:
            u=times(.156)
            v=unit(bp(m.Z(len(u)),702.,6171.))
            v=.74*v+.96*unit(bp(m.Z(len(u)),209.,1013.))
            v*=np.exp(-u/.028)*smooth(u/.006)
            m.emit(t+.013,.022*v,side*7.,-8.)
    # Nonstationary contact chatter. Most steps are silent or muted.
    dw=m.trace('slipPower',.352)
    delta=sat(np.abs(dw-m.trace('slipPower',2.7))/6.3)
    pitch=.91+.16*taper-.071*warm
    pts=np.cumsum((.12*load+.74*delta+.11*slip)/fs)
    pos=rng.uniform(.003,.014)
    while pos<pts[-1]:
        k=np.searchsorted(pts,pos)
        t=m.t[k]
        length=rng.uniform(.018,.097)
        r=times(length)
        u=r/length
        vo=rng.uniform(.003,.0118)*(.33+.8*press[k]+.6*delta[k])
        f=rng.uniform(372.,793.)*rib*pitch[k]
        excite=np.sin(pi*u)**.762
        chirp=phase(f*(1.+u*rng.uniform(-.17,.285)+.021*m.noise(37.,180.,len(r))))
        if rib>1.:vo*=.574
        w=.53*np.sin(chirp)+.31*np.sin(1.633*chirp)+.21*np.sin(2.037*chirp)
        w+=(.981 if rib>1. else .48)*m.noise(117.,862.,len(r))
        m.emit(t,w*excite*vo,rng.uniform(-19.,19.),rng.uniform(-22.,22.))
        pos+=rng.uniform(.007,.023)
def crack(m,taps,patches,pulse):
    # Bending waves in thin irregular islands of scale. Many free-plate
    # modes are ultrasonic. Use their audible pressure onset and the
    # short loaded response of the surrounding skin instead of folding
    # those frequencies back into the signal.
    for t,i,x,y,z,T,strain in taps['cracks']:
        f=patches[i];area=f['area'];a=f['radius'];h=f['thick']
        energy=(area*h/.27)*(.15+strain*4.21)*(.45+f['flaw'])
        gain=.038*energy**.619*m.u(.42,1.48)
        if gain<.012:continue
        cooling=sat((1064.-T)/277.)
        edge=2.*np.sqrt(pi*area)
        w=2.*edge/(m.u(39.,187.)*1000)
        duration=np.clip(w+.000057,.000043,.00049)
        t+=arrival([x,y,z])
        pulse.launch(m,t,gain,duration,x,z)
        r=times(.0097)
        f0=np.clip(3950*(1.04+h*2.3)/max(.67,a)+1371.+891.*cooling,1874.,13780.)
        sound=bp(m.Z(len(r)),1283,12917)
        sound+=1.54*res(sound,f0,m.u(2.,6.))
        tau=.00031+.00094*h*4.6+.000123*a
        sound*=np.exp(-r/tau)*smooth(r/.000071)
        m.emit(t+duration*.42,sound*(gain*.173),x,z)
    for t,i,x,y,z,T,E,vx,vy,vz in taps['launch']:
        f=patches[i]
        # Partial unzipping follows the actual simultaneous launch burst.
        # Subframe spread covers the interval that crossed the criterion.
        ts=t-m.u(.00012,.00783)+arrival([x,y,z])
        strength=(E/6.7e-7)**.42
        pitch=2189*(1.+f['thick']*3.)/max(.813,f['radius']*.634)
        a=.091*m.u(.55,1.37)*strength
        delay=.000108*(1.+f['radius'])
        pulse.launch(m,ts,a,delay,x,z)
        r=times(.014)
        high=2.679*pitch
        v=.32*np.sin((2*pi*pitch)*r)+.434*bp(m.Z(len(r)),1342,8451)
        if high<14892:v+=.21*np.sin((2*pi*high)*r)
        v*=smooth(r/.000117)*np.exp(-r/m.u(.00094,.00242))
        m.emit(ts+.000132,v*a,x,z)

def showers(m,taps,patches,pulse,top,anvil,deck,amount):
    rows=sorted(taps['hits'],key=lambda a:-a[6])
    # Group chatter on a single chip. Weak rebounds on the same chip
    # contribute to the event at their true offset and at their true site.
    clusters={}
    for row in rows:
        t,i,x,y,z,T,E,kind,vx,vy,vz=row
        if E<(1.07e-8 if m.key.endswith('52') else 4.e-9) or np.hypot(x,z)>194:continue
        if i not in clusters and len(clusters)>319:continue
        seq=clusters.setdefault(i,[])
        if len(seq)<4 and all(abs(t-old[0])>.0013 for old in seq):seq.append(row)
    count=0
    for i,items in clusters.items():
        seq=sorted(items)
        f=patches[i];a=f['radius'];mass=f['mass']
        t0=seq[0][0]
        m.flights.event(i,t0,amount)
        for t,i,x,y,z,T,E,kind,vx,vy,vz in seq:
            at=t+arrival([x,y,z]);count+=1
            v=max(3.,np.sqrt(2.e9*E/mass))
            d=np.clip(contact_time(mass*.001,a,v,4.72e9)*m.u(3.81,7.8),.000035,.000337)
            g=m.u(.66,1.32)*(E/6.8e-7)**.478
            pressed=m.force[min(len(m.x)-1,round(t*m.fps))]>500.
            r=np.hypot(x,z)
            plate=top if kind==1 else deck if r>60. else anvil
            normal=[-.164*vx/v,plate.sign,-.164*vz/v]
            t_impact=max(t0-.000663,at)
            pulse.launch(m,t_impact,.083*g,d,x,z)
            pulse.plate(m,plate,t_impact,.0327*g,[x,y,z],normal,d*1.64,True,pressed and r<61.)
            # A serrated thin edge rattles once and then slides to rest.
            tau=m.u(.00076,.00344)*(1.28 if r>60. else .83)
            w=times(7.*tau)
            seed=3688.*(1.+.74*f['thick'])*max(.78,a)**(-.73)
            dust=(.36*bp(m.Z(len(w)),1368,15328)+.19*np.sin((2*pi*seed)*w))
            if 2.129*seed<15341:dust+=.21*np.sin((2*pi*seed*2.129)*w)
            dust*=np.exp(-w/tau)*smooth(w/.000063)
            m.emit(t_impact,.139*g*dust,x,z)
            if abs(vx)+abs(vz)>156 and E>1.8e-7:
                m.rasp(t_impact+.00063,.011*g,x+vx*.003,z+vz*.003,1829.,8923.,.0035)
        m.flights.end()
    print('mobile impacts',count,len(clusters),len(m.flights.tables))

def prepare(seed):
    m=recording('forge',seed)
    meta,d=unpack(m.key)
    folder=job_path('forge',seed)
    taps=json.loads((folder/'taps.json').read_text())
    patches=json.loads((folder/'patches.json').read_text())
    head=Radiator(meta['tool']*2,10,11.)
    plate=Radiator()
    deck=Deck()
    pulse=Pressure()
    toolingLoss(head,plate)
    fields=d['transfer'].astype(float)/[32.,19.,680.,19.]
    m.flights=Flights(m,meta['detached'])
    dry,stage=balance(m,folder)
    stage('contact',settings('contact',1.04),lambda:hot_contact(m,pulse,head,plate,deck,fields,meta['tool']))
    stage('roll',settings('roll',1.),lambda:rolling(m,fields))
    stage('peel',settings('peel',.48 if seed==52 else .62),lambda:crack(m,taps,patches,pulse))
    level=settings('fall',.251 if seed==52 else .49)
    stage('fall',level,lambda:showers(m,taps,patches,pulse,head,plate,deck,level))
    m.direct[:]=dry
    m.finish(settings('wet',.756),settings('target',-20.91))
if __name__=='__main__':
    for s in sys.argv[1:] or [52,23]:prepare(int(s))
