"""Cast ball and resin fragments, from the release tree, rigid impacts,
and fine spall contacts. No Foley/video recordings."""
from voice import *
from archive import job_path
from anvil import Radiator
from deck import Deck
from impacts import load_bodies,Pressure,contact_time,Rotation
from unpack import unpack

def opening(m,e,part,position,models,press,g):
    # Sample the actual common face as the moving fracture reveals it.
    # Small (disconnected) corner flakes are represented by the spall layer.
    i=int(e['seq']);h=part.h;t=e['t'];u=m.u
    N=h['normal'];a=h['points']
    q=Rotation.from_quat(position[3:])
    points=q.apply(a-part.center)+position[:3]
    # Crack speed is below the elastic wave speed. Start on the loaded
    # side of the break. Account for sound travel to the near receiver.
    start=points[np.argmax(points[:,1])]
    width=np.linalg.norm(points-start,axis=1)
    time=width/u(332000.,653000.)
    reach=(np.linalg.norm(points-[-16.,141.,446.],axis=1)-450.)/343000.
    face=points.mean(axis=0)
    radius=np.sqrt(h['surface']/pi)
    gain=g*np.clip((radius/54.)**.37,.259,1.31)
    scale=.24+.76*min(1.,radius/45.)
    onset=time+reach
    sign=1 if np.mean(q.apply(N)[:,2])>0 else -1
    press.launch(m,t+onset.min(),2.32*gain*sign,.000094+.000554*scale,face[0],face[2])
    # Each of the daughter bodies receives the same traction with opposite
    # sign. The impulse is projected onto its newly free surface.
    wave=norm(np.maximum(0.,1.+m.Z(len(N))*.59))
    wave/=wave.sum()
    for j,b in enumerate(h['children'][:2]):
        child=models[int(b)]
        if len(child.f)==0:continue
        amp=child.force(a-child.center,(-1)**j*N)
        shift=np.exp(-2j*pi*np.outer(time,child.f))
        effort=(wave[:,None]*amp*shift).sum(0)
        spec=press.modes(.000053,child.f)
        child.radiate(m,t+reach.mean()+time.min(),gain*1.62,face,q.inv().as_quat(),effort,spec,True)
    # Roughly cohort the process zone into correlated microtears near the
    # front. Do not introduce an unrelated tonal pitch on every break.
    for k in m.rng.choice(len(points),int(5+min(37,radius*.544)),replace=False):
        x,y,z=points[k]
        ts=t+onset[k]+m.rng.exponential(.0007+scale*.0021)
        access=np.clip(.7+.35*(z-face[2])/max(2.,radius),.316,1.29)
        a=gain*u(.033,.145)*access
        press.launch(m,ts,a*u(-2.33,2.33),u(.000021,.000147),x,z)
        m.rasp(ts,a*.544,x,z,u(717,3252),u(5876,15776),u(.00039,.0021),.000047)
    m.rasp(t+onset.min(),gain*.234,face[0],face[2],267,2631,.0067,.000084)
    m.rasp(t+onset.min(),gain*.089,face[0],face[2],886,12785,.00353,.00006)
    cuts=4 if i==0 else 2 if e['mode']=='radial' else 1
    for j in range(cuts):
        k=m.rng.integers(len(points));x,y,z=points[k]
        friction(m,t+onset[k]+u(.0005,.011),u(.026,.084)*gain,x,z,u(210,1051),u(.006,.027),
                 low=u(337,1450),high=u(4900,9675),rough=.294,sharp=.531)

def load(m,events,models,poses,press,head,anvil,offset):
    first=next(a['t'] for a in events if a['kind']=='cleave')
    u=m.u
    peak=m.force.max()
    for e in events:
        t=e['t'];x=e['x'];z=e['z'];g=e['gain'];k=e['kind']
        if k=='contact':
            # Two opposing reactions through the cover stock and steel.
            press.plate(m,head,t,.127,[0,0,0],[0,1,0],.001065,offset=offset)
            press.plate(m,anvil,t+.00028,.085,[0,0,0],[0,-1,0],.00191)
            press.launch(m,t,.54,.00053,x,z)
            m.rasp(t,.072,1.1,1.7,431,3673,.0037)
            m.rumble(t,.284,x,z,.427)
        elif k=='crazing':
            n=m.rng.integers(3,9)
            drive=g*(.165+.627*((t-m.contact)/(first-m.contact)))**1.31
            # Nonuniform local strain release before the main failure.
            arm=[x,(1 if x>0 else -1)*np.sqrt(105.**2-x*x-z*z),z]
            info=dict(arm=arm,q=[0,0,0,1.],n=[0.,-np.sign(arm[1]),0.])
            models[0].strike(m,press,t,drive*.321,[x,99.,z],info,.000147)
            m.rasp(t,.064*drive,x,z,435,3843,.00647,.000059)
            for k in range(n):
                a=t+m.rng.exponential(.0089 if n>5 else .0136)
                d=drive*u(.046,.29)
                ts=a-z/343000.
                press.launch(m,ts,d*u(-2.1,2.1),u(.000032,.00015),x,z)
                friction(m,ts,.253*d,x,z,u(168,691),u(.003,.026),
                    low=u(226,912),high=u(3693,7369),rough=.282,sharp=.582)
                m.rasp(ts,d*.572,x,z,1003,u(6532,12392),u(.00064,.0027),.000061)
            press.plate(m,head,t,.016*drive,[x,0,z],[0,1,0],.00043,short=True,offset=offset)
            m.rasp(t,.076*drive,x,z,184,1533,.013,.00043)
        elif k=='cleave':
            i=e['seq']
            position=poses[round(t*m.fps)-1,i]
            # Under load the dominant low-end wave is the drop in elastic
            # force, followed by the bench losing its compressive preload.
            if i==0:
                p=peak/120000.
                m.rumble(t+.00049,1.79*p,x,z,.711)
                for r,x0,c in ((head,offset,.297),(anvil,0.,.319)):
                    w=r.render(-x0,z,[u(-.12,.12),-r.sign,u(-.12,.12)],True,step=True)
                    m.emit(t+u(.00014,.00042),p*c*w,x,z,near=.62)
                m.rasp(t+.00038,p*.379,x,z,118,1592,.0094,.00032)
            energy=(e['joules']/.154)**.312
            amount=1.45 if i==0 else (.222*g**.63+.319*min(1.,energy))*(.62+.38*min(1.,energy))
            opening(m,e,models[i],position,models,press,amount)
    # The low, uneven creak is modulated by pressure on the shell.
    envelope=m.trace((np.maximum(m.force,0)/peak)**.796,.81)
    y=bp(m.Z(m.n),99,1081)
    modulation=np.maximum(.036,.737+.37*m.noise(4,67))
    w=(.0144*unit(y)+.0062*m.noise(1417,6802))*envelope*modulation
    m.emit(0,w,-21.,13.)

def rebound(m,contacts,models,press,head,anvil,offset):
    u=m.u
    deck=Deck()
    count=0;lo=0
    for event in sorted(contacts,key=lambda item:item['row'][0]):
        t,i,j,E,x0,y0,z0,speed=event['row']
        v=event['info']; assert i==v['i'] and j==v['j']
        if E<4.1e-8:continue
        p=v['p'];x,y,z=p;material=models[i]
        n=np.array(v['n'])
        # Effective mass from the energy of the relative normal velocity.
        # Flexure depends on the local edge rather than the overall radius.
        slip=v['slide']
        radius=material.r if j<0 else min(material.r,models[j].r)
        corner=abs(np.dot(norm(np.array(v['a']['arm'])),v['a']['n']))
        r=np.clip(radius*(.0105+.506*corner**6)*u(.41,1.25),.095,101.)
        mass=v['grams']*.001
        tau=contact_time(mass,r,speed,2.971e9 if j<0 else 1.661e9)
        ts=t+u(-.00022,.00024)+(np.linalg.norm(np.array(p)-[-16.,141.,446.])-452.)/343000.
        g=(E/.061)**.48*np.clip((speed/599.)**.094,.811,1.21)
        g=g/np.sqrt(1.+(g/1.77)**2)
        g*=np.clip(421./(456.-z),.58,1.28)*u(.82,1.174)
        # Body pulse and very brief asperity contacts occur on a faster
        # time scale than the deformation of a large rounded corner.
        spec=g*(.688 if j<0 else .912)
        flutter=np.clip(.076*tau+.000039,.000019,.00019)
        sign=np.sign(n@norm(np.array([-16.,141.,446.])-p))
        press.launch(m,ts,1.79*spec*sign,tau,x,z)
        press.launch(m,ts+.000034,.54*g*sign,flutter,x,z)
        for b,k in ((i,'a'),(j,'b')):
            if b<0:continue
            models[b].strike(m,press,ts,spec*.543,p,v[k],tau)
            models[b].strike(m,press,ts,spec*.172,p,v[k],flutter)
        # Shock through the stainless platen, anvil lip, or lower deck.
        if j<0:
            scaled=g*(.83 if j==-3 else .91 if j==-4 else 1.22)
            machine=head if j==-2 else anvil
            delta=offset if j==-2 else 0.
            vec=-n
            tray=j==-4 and y< -59.
            if tray:
                machine=deck
                ts+=.000047
            pressed=(j!=-1 or E<.00076)
            press.plate(m,machine,ts,(.569 if tray else .264)*scaled,p,vec,tau,pressed=pressed,short=E<.00132,offset=delta)
            press.plate(m,machine,ts,(.139 if tray else .032)*scaled,p,vec,flutter,short=True,offset=delta)
            if tray and g>.089:
                press.plate(m,anvil,ts+.00032,.083*scaled,p,vec,tau,pressed=True,short=True)
            if g>.216:
                m.rumble(ts+.00069,scaled*(.337 if tray else .578),x,z,.527)
                m.rasp(ts+.00036,scaled*.106,x,z,132,1867,u(.0068,.0112),.00013)
                lo+=1
        if g>.021:
            m.rasp(ts,g*.114,x,z,342,u(2914,6130),u(.0011,.0045),.000063)
            m.rasp(ts,g*.065,x,z,u(1450,1902),u(8594,13931),u(.00048,.00171),.000046)
        # Friction vanishes for a pure normal strike. Surface speed at
        # contact includes the torque of a rolling shard.
        if slip>23. and g>.037:
            grit=min(1.96,(slip/291.)**.62)
            friction(m,ts+.00022,.055*g*grit,x,z,u(187,467)*(.36+.61*grit),
                    u(.006,.048)*(.83+.58*grit),low=u(164,694),high=u(4103,8311),rough=.42,sharp=.44)
        count+=1
    print(count,'collisions,',lo,'severe',flush=True)

def dust(m,events,press,anvil,head,offset):
    t,x,y,z,speed,radius,ids,target,E=events.T
    sel=np.flatnonzero(E>3.6e-9)
    mass=2.*E/np.maximum(.07,speed*.001)**2
    tau=contact_time(mass,radius*m.u(.076,.487,len(t)),speed,np.where(target<0,3.3e9,1.606e9))
    amp=.0321*(E/.0000036)**.405*m.u(.64,1.27,len(t))
    amp*=np.clip(432./(457.-z),.67,1.51)
    when=t+m.u(-.00031,.00042,len(t))-z/343000.
    for i in sel:
        press.launch(m,when[i],amp[i]*m.u(-2,2),tau[i],x[i],z[i])
        if amp[i]>.019:
            m.rasp(when[i],.291*amp[i],x[i],z[i],1703,11467,.00142,.000054)
    tray=(target==-4)&(y< -59.)
    for machine,off,mask in ((anvil,0.,(target<0)&(target!=-2)&~tray),(head,offset,target==-2),(Deck(),0.,tray)):
        idx=sel[mask[sel]]
        for j in range(0,len(idx),192):
            choose=idx[j:j+192]
            a=machine.project(x[choose]-off,z[choose])
            v=m.u(-.31,.31,(len(choose),3));v[:,1]=machine.sign
            b=np.einsum('ijk,ij->ik',a,v)
            b*=press.modes(tau[choose,None],machine.f)
            bank=b@machine.bank(pressed=True,short=True)
            for i,w in zip(choose,bank):
                signal=w/(1.+(np.linalg.norm(w)/12.3)**1.57)**.57
                m.emit(when[i]+.5*tau[i],amp[i]*.286*signal,x[i],z[i],near=.844)
    print('Spall impacts',len(sel),flush=True)

def bass(m,contacts):
    """Transient pressure released at a major fracture and bending of the
    bench as heavy cheeks fall. The hand work transfers to shell and base
    at different times. Keep the low notes in the die, never a long ring
    inside the dissipative filler."""
    u=m.u;events=[e for e in m.events if e['kind']=='cleave']
    when=events[0]['t']
    red=m.key.endswith('61')
    for e in events:
        E=e['joules']
        if E<.061 or e['mass']<248:continue
        x,z=e['x'],e['z']
        g=(E/2.56)**.626*(1 if e['mode']=='radial' else .673)
        t=e['t']-z/343000.
        h=(e['mass']/6200.)**.31
        a=u(.00043,.00081)*h
        r=times(.119)
        k=(r-a*1.52)/a
        front=(1.-np.square(k))*np.exp(-.5*k*k)
        j=(r-u(2.21,4.84)*a)/(a*u(1.32,1.81))
        front-=.67*(1.-j*j)*np.exp(-.5*j*j)
        w=front+.52*m.noise(107,610,len(r))*np.exp(-r/(.012*h))*smooth(r/.00072)
        w+=.421*m.noise(344,2156,len(r))*np.exp(-r/(.0039*h))*smooth(r/.000087)
        m.emit(t+.000071,1.26*g*w*smooth(r/.00019),x,z)
        # Side branching in the cover and the brittle mineral filling.
        if e['seq']==0 or g>.276:
            for _ in range(int(4+18*g)):
                da=m.rng.exponential(.0054)
                m.rasp(t+da,u(.047,.218)*g,x+u(-67,67),z+u(-48,53),
                       u(688,2232),u(3648,11255),u(.00035,.00256),.000044)
    # Use the actual arriving mass, tangential speed and drop height to
    # separate the primary pressure wave from secondary, dull deck hits.
    for event in contacts:
        t,i,j,E,x,y,z,speed=event['row']
        v=event['info']
        if E<.00043 or j>=0 or t<when+.058:continue
        mass=v['grams']
        k=np.clip((mass/600.)**.37,.224,1.42)
        g=min(1.36,(E/.31)**.59)*(.42+.54*k)
        q=.78 if j==-4 else 1.081
        t=t-z/343000.
        r=times(.144)
        a=u(.00041,.00135)*k
        u0=(r-1.7*a)/a
        mount=u0*np.exp(.5-.5*u0*u0)
        w=mount+.51*m.noise(118*q,848*q,len(r))*np.exp(-r/(u(.009,.024)*k))
        w+=.218*m.noise(520,1709,len(r))*np.exp(-r/.00482)
        m.emit(t,g*w*smooth(r/.000224),x,z)
        if g>.27:
            # Sympathetic, lossy ringing of the workshop frame.
            modes(m,t+.0004,g,x*.53,z*.62,[(81,.293,.06),(126,.353,.047),
                  (217,.241,.036),(295,.238,.024),(387,.104,.018),(789,.051,.012)],
                  rate=q,attack=.00041,loss=.672+.433*k)
            m.rasp(t+.00017,g*.163,x,z,182,3814,.00314)
    # Short debris trail along the work surface without a synthetic crash
    # tail. Decay follows the last tangential contact of each material.
    if red:
        for event in contacts:
            t,i,j,E,x,y,z,speed=event['row']
            if t<when+.088 or j>=0 or E<.00131:continue
            slip=event['info']['slide']
            scale=np.clip((slip/792.)**.6,.036,1.29)
            m.rasp(t,.046*scale,x,z,941,u(3362,6921),u(.0057,.0177),.0011)

def bowl(seed):
    m=recording('bowling',seed)
    folder=job_path('bowling',seed)
    meta,data=unpack('bowling-'+str(seed))
    # Loss factors for the cover, low-density filler and mineral core.
    modes=folder/'acoustic'
    if not modes.is_dir():modes=BAKE/'bowling'/str(seed)/'acoustic'
    models=load_bodies(modes,lambda h:h['ratio']@np.array([.024,.048,.019]))
    assert len(models)==len(data['life'])
    contacts=json.loads((folder/'approach.json').read_text())
    anvil=Radiator();head=Radiator(meta['die']*2)
    offset=meta.get('offset',0.)
    press=Pressure()
    dry=np.zeros_like(m.direct)
    gain=dict(opening=.954,impact=.934,dust=1.034 if seed==52 else 1.21,low=.813 if seed==52 else .543)
    gain.update(json.loads(os.getenv('DUB','{}')))
    if m.score:m.score.gain=gain;m.score.label='opening'
    def layer(label):
        if m.score:m.score.label=dict(opening='impact',impact='dust',dust='low',low=None)[label]
        m.direct*=gain[label]
        print(label,'energy',np.round(np.linalg.norm(m.direct,axis=0),2),'bands',octave(m.direct[:,0]))
        if os.getenv('MIX_STEMS'):np.save(folder/('render-'+label+'.npy'),m.direct)
        dry[:]+=m.direct
        m.direct[:]=0.
    load(m,m.events,models,data['motion'],press,head,anvil,offset)
    layer('opening')
    rebound(m,contacts,models,press,head,anvil,offset)
    layer('impact')
    dust(m,np.load(folder/'small-impacts.npy'),press,anvil,head,offset)
    layer('dust')
    bass(m,contacts)
    layer('low')
    m.direct[:]=dry
    m.finish(.795,-17.78)
if __name__=='__main__':
    for seed in sys.argv[1:] or [52,61]:bowl(int(seed))
