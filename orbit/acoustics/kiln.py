"""Dry ceramic fracture, local resonances and crumbling from physical contacts."""
from voice import *
from impacts import load_bodies,Pressure,contact_time,Rotation
from anvil import Radiator
from deck import Deck
from unpack import unpack
import terracotta_voice as fired

def distance(x,y,z):
    return (np.sqrt((x+16.)**2+(141.-y)**2+(447.-z)**2)-452.)/343000.

def dipole(m,t,g,x,z,hz,source,loss,length=.027):
    keep=(hz>150.)&(hz<17866.)
    if not keep.any():return
    f=hz[keep]
    t0=times(length)
    coef=source[keep].copy()/(1.+(f/9452.)**3.05)**.48
    coef*=np.minimum(1.,(f/1640.)**.788)
    rise=smooth(t0/.000067)*smooth((t0[-1]-t0)/.0031)
    modal=np.exp(np.outer(-108.-pi*f*loss+2j*pi*f,t0))
    w=(coef@modal).real
    y=w*rise
    m.emit(t,g*y/(.74*np.linalg.norm(coef)+.000114),x,z)

def ports(m,b,seq):
    # Near-microphone air driven through open apertures by moving walls.
    # Each bore is shorter than a quarter of a low bass wavelength.
    R=np.sqrt((b['width']*.191-8.8)*(b['height']*.452-8.22)/pi) if b['red'] else 9.02
    apertures=5 if b['red'] else 6
    center=m.at('burst')
    f=343000./(2.*(b['depth']+1.29*R))
    print('air aperture fundamental',round(f))
    for j in range(apertures):
        x=b['width']*((j+.5)/apertures-.5)
        delay=np.hypot(x,47)/102610.
        for sign in (-1,1):
            z=b['depth']*.5*sign
            nearest=[v for v in seq if abs(v['x']-x)<21]
            # Excitation follows measured opening times in the vicinity.
            t0=times(.427)
            noise=m.Z(len(t0))
            narrow=np.zeros_like(noise)
            for n,g in [(1.,.315),(2.,.251),(3.,.146),(4.,.062)]:
                a,q=signal.iirpeak(f*n,m.u(3.2,8.6),fs)
                narrow+=g*unit(signal.lfilter(a,q,noise))
            drive=.417*unit(bp(noise,217,1892))+.228*unit(bp(noise,1845,6786))+.512*narrow
            q=np.zeros(len(t0))
            for event in nearest:
                dt=t0-(event['t']-center)
                q+=np.where(dt>=0,np.exp(-np.maximum(dt,0.)/.024)*event['gain'],0.)
            q=gaussian_filter1d(q,92.)
            q=smooth(t0/.0143)*(.37+.183*q)*np.exp(-t0/.084)
            w=drive*q
            m.emit(center+delay+distance(x,43.,z),.042*w,x,z)
def pressure(m,info,records,pulse,head,anvil):
    peak=m.force.max()
    start=m.at('burst')
    u=m.u
    for e in m.events:
        kind=e['kind'];g=e['gain']
        x,z=e['x'],e['z']
        t=e['t']+distance(x,e.get('height',42.),z)
        if kind=='contact':
            m.rumble(t,.126,x,z,.438)
            pulse.plate(m,head,t,.026,[1.,info['height'],1.],[0,1,0],.00047,pressed=True)
            dipole(m,t,.088,x,z,records['tap'],records['touch'],.0203)
            m.rasp(t,.023,x,z,191,2627,.0054,.00028)
        elif kind=='craze':
            i=e['sequence']
            E=records['energy'][i]
            gain=(E/.055)**.48*min(1.18,(e['load']/peak)**.578)
            if gain<.001:continue
            slip=.833+.251*u()-.38*smooth((e['t']-start+.046)/.046)
            gain*=slip
            delay=t+u(-.000494,.000434)
            dipole(m,delay,.054*gain,x,z,records['hz'][i],records['modes'][i],.031)
            wave=.000114+min(.000203,np.sqrt(e['area'])*.0000062)
            pulse.launch(m,t,m.u(-.18,.18)*gain,wave,x,z)
            m.rasp(t,.024*gain,x,z,422,8181,u(.0011,.0029),.000081)
            # The broken web no longer carries this part of the reaction.
            if gain>.22:
                y=e.get('height',42.)
                bearing=np.array([.19*x/82.,-1 if y>40 else 1,.11])
                machine=head if y>40 else anvil
                w=machine.render(x,z,bearing,pressed=True,short=True,step=True)
                m.emit(t+.000093,.018*gain*w,x,z)
                m.rasp(t+.00011,.011*gain,x,z,173,1591,.0054,.000144)
    strain=m.trace(sat(m.force/peak)**.84,.77)
    rough=m.noise(24,179)
    m.emit(0,strain*(.86+.29*rough)*(.00381*m.noise(146,936)+.00194*m.noise(1996,8818)),-17.,3.)

def give(m,info,events,models,pulse,head,anvil):
    # Release wave through the supporting frame. The ram and the bed
    # lose tractions of opposite sign when the remaining ribs drop out.
    t=m.at('burst');u=m.u
    base=Deck()
    m.rumble(t,.294 if info["red"] else .201,0,0,.511)
    for machine,sign in [(anvil,-1.),(head,1.)]:
        for j in range(3):
            x=info['width']*(j-1)*.332;z=u(-26,26)
            w=machine.render(x,z,[u(-.187,.14),sign,u(-.18,.22)],pressed=True,step=True)
            m.emit(t+distance(x,53.,z)+u(.00003,.00031),w*u(.013,.033),x,z)
    m.rasp(t,.055,1.,-3.,152,2339,.0095,.000176)
    m.rasp(t+.000347,.042,-16.,14.,847,7761,.0058,.000132)
    m.rasp(t+.00184,.038,19.,2.,113,1100,.0163,.000463)
    for e in events:
        i=e['parent']
        x,y,z=e['x'],e['height'],e['z']
        ts=e['t']+u(-.00179,.00189)+distance(x,y,z)
        available=.5*models[i].mass*(e['shock']*.001)**2
        E=.481*e['energy']+e['driven']+min(.05,available)
        severity=np.minimum(1.,(.097+e['shock']/362.)**.6)
        gain=min(1.59,(E/.037)**.492)*(.53+.47*severity)
        gain*=1./(1.+np.exp(-(ts-t-.221)*25))*.52+.616
        main=ts
        n=max(3,round(2.43+.037*e['surface']**.824))
        # Several detachments along a single propagating split, timed to
        # fit the shock and rough edge length of this parent.
        width=np.sqrt(e['surface'])
        for k in range(n):
            h=u(0.,1.)
            tsi=main+(u(.00039,.00247)+width/31653.)*h+(.00018*u() if k else 0.)
            radius=width*.517
            x0=x+radius*u(-1,1);z0=z+radius*u(-1.,1.)
            amp=.342*gain*u(-1.,1.)/np.sqrt(n)
            tau=u(.000092,.00064)
            pulse.launch(m,tsi,amp,tau,x0,z0)
        m.rasp(main,.029*gain,x,z,u(256,720),u(3276,7521),u(.0019,.0056),.000069)
        m.rasp(main,.024*gain,x,z,u(2301,3742),u(8423,16220),u(.0006,.0019),.000039)
        if e['driven']>.00083:
            effect=min(1.,(e['driven']/.009)**.53)
            pulse.plate(m,base,ts+.00017,.038*gain*effect,[x,0,z],
                         [u(-.14,.14),u(.55,1.),0.],u(.00022,.00081),pressed=True,short=True)
            m.rasp(main,.038*gain*effect,x,z,189,1647,u(.0062,.0127),.000219)
            friction(m,ts,.0172*gain*effect,x,z,u(216,834),u(.011,.057),321,6751,.377,.354)
def clicks(m,contacts,models,pulse,anvil,head):
    deck=Deck()
    u=m.u
    hits=0;dings=0
    shear=np.zeros((len(m.x),4));churn=np.zeros_like(shear)
    state={};vibration={}
    for event in sorted(contacts,key=lambda item:item['row'][0]):
        t,i,j,E,_,_,_,speed=event['row'];rec=event['info']
        if E<6.e-8:continue
        x,y,z=rec['p'];p=[x,y,z]
        if abs(x)>465. or y<-70 or abs(z)>251:continue
        n=np.array(rec['n']);slip=rec['slide']
        shift=distance(x,y,z)
        ts=t+shift+u(-.000546,.000551)
        # A persistent contact has multiple solver impulses per revolution.
        # Resolve one new pulse after spatial separation or enough free
        # flight; put the remainder into tangential and rolling excitation.
        pair=(min(i,j),max(i,j))
        previous,a,b,c=state.get(pair,(-1.,0.,0.,0.))
        travelled=np.sqrt((x-a)**2+(y-b)**2+(z-c)**2)
        state[pair]=(t,x,y,z)
        free=smooth((t-previous-.003)/.034)
        hop=smooth((travelled-.37)/6.8)
        renewed=free+hop*(1.-free)
        burden=0.
        for node in (i,j):
            if node<0:continue
            prev,amount=vibration.get(node,(-1.,0.))
            amount*=np.exp((prev-t)/.0167)
            burden+=amount
            vibration[node]=(t,amount+min(2.,(E/.00012)**.426))
        quiet=(.017+.983*renewed)/(1.+.637*burden)**.61
        bucket=int(x>0)*2+int(z>0)
        k=min(len(shear)-1,round(m.fps*t))
        ref=min(.000267,E)/(1.+.317*burden)**.73
        shear[k,bucket]+=ref*min(1.891,slip/386.)**1.26
        churn[k,bucket]+=ref*(1.31-.58*quiet)
        level=(E/.0016)**.46*np.clip(449./(459.-z),.427,1.43)
        gain=level*u(.659,1.247)*quiet/np.sqrt(1.+(level/2.11)**2)
        if gain<.014:continue
        hits+=1
        a=models[i]
        radius=a.r if j<0 else min(a.r,models[j].r)
        pole=abs(np.dot(norm(np.array(rec['a']['arm'])),rec['a']['n']))
        r=np.clip(radius*(.019+.45*pole**7)*u(.419,1.14),.054,15.)
        tau=contact_time(.001*rec['grams'],r,speed,5.8e9 if j<0 else 3.2e9)
        tau=min(.00151,.000053+tau*1.36)
        sign=np.sign(n@norm(np.array([-16.,141.,446.])-p))
        pulse.launch(m,ts,gain*sign*(.206 if j<0 else .143),tau,x,z)
        # The contacting pair also rocks against its neighbours. A
        # heavily damped contact response spreads the blow between the
        # first pressure pulse and the much faster free ceramic modes.
        if gain>.136 and (j<0 or y<23):
            decay=.0027+.00427*min(1.45,radius/12.)
            rate=np.clip(.33/tau,267.,1670.)
            q=times(decay*5)
            w=np.exp(-q/decay)*np.sin(2*pi*rate*q*(1.-.23*smooth(q/decay)))
            m.emit(ts+tau*.42,.062*gain*sign*w,x,z,near=.747)
        if gain>.13:
            pulse.launch(m,ts+.000047,gain*.073*sign,.000039+.126*tau,x,z)
        for body,who in ((i,'a'),(j,'b')):
            if body>=0 and gain>.052:
                models[body].strike(m,pulse,ts,.147*gain,p,rec[who],tau)
        if j<0:
            dings+=1
            tray=j==-4 and y< -57.
            machine=deck if tray else head if j==-2 else anvil
            amp=gain*(.108 if tray else .089)
            pulse.plate(m,machine,ts,amp,p,-n,tau,short=gain<.392,pressed=not tray)
            if not tray and gain>.106:
                pulse.plate(m,deck,ts+.000284,.061*gain,p,-n,.000217+tau*1.3,
                             pressed=True,short=gain<.387,near=.59)
            if gain>.151:
                m.rasp(ts+.000092,.041*gain,x,z,176,u(1321,3084),u(.003,.0093),.000105)
                if gain>.683:m.rumble(ts+.000163,.041*gain,x,z,.49)
        if gain>.073:
            m.rasp(ts,.0385*gain,x,z,u(376,1031),u(3107,8492),u(.0011,.00464),.000066)
            if slip>81. and gain>.218:
                strength=min(1.42,(slip/432.)**.683)
                friction(m,ts,.0126*gain*strength,x,z,176+u(.18,.8)*slip,u(.01,.046),354,6942,.49,.481)
    for i in range(4):
        x=53 if i//2 else -53;z=31 if i%2 else -31
        level=m.trace((shear[:,i]/.00155)**.53,2.64)
        squeeze=m.trace((churn[:,i]/.00138)**.56,2.17)
        grind=m.noise(611,4350)*.0061+.00532*m.noise(183,928)+.00339*m.noise(4419,11227)
        rough=1.+.327*m.noise(19,142)
        roll=.00556*m.noise(153,873)+.00671*m.noise(721,3236)
        m.emit(0,grind*rough*level+roll*squeeze,x,z)
    print('direct impacts',hits,'on steel',dings,flush=True)
def sand(m,events,pulse,anvil,head):
    t,x,y,z,speed,radius,ids,target,E=events.T
    mass=2.*E/np.maximum(.07,speed*.001)**2
    tau=contact_time(mass,radius*m.u(.084,.362,len(t)),speed,np.where(target<0,4.94e9,2.41e9))
    tau=m.u(.000069,.000203,len(t))+1.52*tau
    amp=.0136*(E/.0000018)**.422*m.u(.47,1.71,len(t))
    amp*=np.clip(441./(488.-z),.552,1.48)
    when=t+m.u(-.00037,.00047,len(t))-z/343000.
    # Only the earliest strike of a bouncing grain transfers the full
    # pulse to steel. Later chattering contacts are usually on loose dust.
    last=np.full(int(ids.max()+1),-.4)
    for i,k in enumerate(ids.astype(int)):
        dt=t[i]-last[k]
        amp[i]*=min(1.,.13+max(0.,dt)*8.73)
        last[k]=t[i]
    sel=np.flatnonzero((amp>.00214)&(y>-67.))
    for i in sel:
        pulse.launch(m,when[i],amp[i]*m.u(-1.36,1.36),tau[i],x[i],z[i])
        if amp[i]>.0094:
            m.rasp(when[i],.286*amp[i],x[i],z[i],m.u(728,1926),m.u(5147,12667),.00136,.000074)
    tray=(target==-4)&(y< -59.)
    for machine,mask in ((anvil,(target<0)&(target!=-2)&~tray),(head,target==-2),(Deck(),tray)):
        idx=sel[mask[sel]]
        for j in range(0,len(idx),112):
            pick=idx[j:j+112]
            a=machine.project(x[pick],z[pick])
            v=m.u(-.27,.27,(len(pick),3));v[:,1]=machine.sign
            b=np.einsum('ijk,ij->ik',a,v)*pulse.modes(tau[pick,None],machine.f)
            voiced=b@machine.bank(pressed=True,short=True)
            for i,w in zip(pick,voiced):
                scale=1./(1.+(np.linalg.norm(w)/12.3)**1.57)**.57
                m.emit(when[i]+.5*tau[i],amp[i]*.061*scale*w,x[i],z[i],near=.811)
    print(len(sel),'fine impacts')
def make(seed):
    m=recording('claybrick',seed);folder=BAKE/'claybrick'/str(seed)
    info,d=unpack('claybrick-'+str(seed))
    del d
    models=load_bodies(folder/'acoustic',lambda h:.041+.019*min(1.,3.4/h['mass']))
    with np.load(folder/'acoustic'/'steps.npz') as Q:
        web=dict(Q)
    impacts=json.loads((folder/'approach.json').read_text())
    pulse=Pressure();head=Radiator(2*info['die']);anvil=Radiator()
    events=[v for v in m.events if v['kind']=='grind']
    dry=np.zeros_like(m.direct)
    def stage(label,gain,fn):
        if m.score:
            m.score.label=label;m.score.gain[label]=gain
        fn()
        A=m.direct*gain
        print(label,'energy',np.round(np.linalg.norm(A,axis=0),2),'bands',octave(A[:,0]),flush=True)
        if os.getenv('MIX_STEMS'):np.save(folder/('render-'+label+'.npy'),A)
        dry[:]+=A
        m.direct[:]=0.
    stage('preload',.991,lambda:pressure(m,info,web,pulse,head,anvil))
    stage('break',.712,lambda:give(m,info,events,models,pulse,head,anvil))
    stage('bores',.844,lambda:ports(m,info,events))
    stage('fragments',1.111,lambda:clicks(m,impacts,models,pulse,anvil,head))
    stage('grains',1.87,lambda:sand(m,np.load(folder/'small-impacts.npy'),pulse,anvil,head))
    stage('wall',.89,lambda:fired.seed_web(m,info))
    stage('grit',.86,lambda:fired.grit(m,info,impacts))
    m.direct[:]=dry
    # Lose the highest bands inside the rubble, preserving exposed
    # early attacks and the last clink on the bare steel.
    buried=smooth((m.t-m.at('burst')-.086)/.31)*smooth((m.release-m.t)/.34)
    high=bp(dry,4512 if info['red'] else 7312,16521)
    middle=bp(dry,249 if info['red'] else 416,1043 if info['red'] else 2119)
    m.direct[:]+=buried[:,None]*(.237*middle-.329*high)
    m.finish(.766,-17.96)
if __name__=='__main__':
    for seed in sys.argv[1:] or ['52','65']:make(int(seed))
