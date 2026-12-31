"""Radiation of a flaw-seeded ball on two hardened tools. For small bearing
steel shards much of the free vibration is above the audible band. Emphasize
the much larger radiators and the radiated contact pressure. Aperture speeds,
losses and levels are design parameters. All impulses come from this take.
"""
from voice import *
from anvil import Radiator
from deck import Deck
from impacts import Pressure,contact_time
from ring_sound import Retainer
from unpack import unpack

def arrival(p):
    return (np.linalg.norm(np.asarray(p)-np.array([-13.,109.,412.]),axis=-1)-426.)/343000.

def toolingLoss(head,anvil):
    # The finite adhesive area to the deck and the clamped dies load
    # the free axisymmetric modes especially strongly. Include the loss
    # here before synthesizing any of the bursts or loaded contacts.
    for part in [head,anvil]:
        f=part.f
        broad=1./np.sqrt(1.+(f/8761.)**3)
        narrow=1.-.68*np.exp(-((f-3045.)/388.)**2)-.52*np.exp(-((f-469.)/91.)**2)
        part.response*=narrow*broad
        part.life*=.432+.144*np.exp(-f/621.)

def handoff(m,pulse,head,anvil,deck):
    t0=m.at('contact');t1=m.at('burst')
    m.rumble(t0,.071,0,0,.61)
    pulse.plate(m,head,t0,.048,[0.,25.4,0.],[0.,1.,0.],.000235,pressed=True)
    pulse.plate(m,anvil,t0+.000007,.116,[0.,0.,0.],[0.,-1.,0.],.000431,pressed=True)
    pulse.plate(m,deck,t0+.000172,.064,[0.,0.,0.],[0.,-1.,0.],.000746,pressed=True)
    pulse.launch(m,t0,.137,.000183,0.,0.)
    m.rasp(t0+.000217,.028,0.,0.,628.,6487.,.00293,.00006)
    # Asperity bedding and stick/slip in the tooling. The contact patch
    # grows as the two poles flatten. No free ring tone while clamped.
    peak=m.force.max()
    p=m.trace(sat(m.force/peak),.217)
    drive=m.noise(21.,55.)*.119+m.noise(8.,19.)*.36
    hiss=m.noise(177,817)*.0014+m.noise(713,3909)*.00093
    strain=m.noise(77,289)*.00139+unit(res(m.noise(137,469),376,3.17))*.00071
    gate=smooth((t1-m.t)/.041)
    m.emit(0,gate*p**.77*(1.+drive)*(strain+hiss),2.,-4.)
    for e in m.events:
        if e['kind']!='tension':continue
        t=e['t'];x=e['x'];z=e['z']
        g=e['gain']*(.57+.71*p[min(m.n-1,round(t*fs))])
        radius=m.u(.14,1.83)
        length=m.u(.0047,.0231)
        n=int(m.u(2.,8.))
        for j in range(n):
            s=j/(n-1)
            amp=g*(.431+.57*np.cos(s*pi*.43))*m.u(.563,1.12)
            dt=length*s**1.49
            a=m.u(.0,2*pi)
            h=.00012+.000426*s+.000121*m.u()
            pole=np.array([radius*np.sin(a),0.,radius*np.cos(a)])
            pulse.plate(m,anvil,t+dt,amp*.048,pole,[.11,-1.,-.07],h,short=True,pressed=True)
            pulse.plate(m,head,t+dt,amp*.031,pole,[-.11,1.,.07],h,short=True,pressed=True)
            pulse.launch(m,t+dt,amp*.16,h,x,z)
        m.rasp(t,.041*g,x,z,409,5207,.00373,.000116)

def fracture_wave(m,meta,d,pulse):
    t=m.at('burst')
    tri=d['rest'].reshape(-1,3,3).astype('d')
    face=d['region'].reshape(-1,3)[:,0]
    origin=np.array([0.,meta['radius']-meta['land'],0.])
    # Each paired surface contributes once. Sum the radiation delays from
    # one side of a moving front, then low-pass 32x oversampling to 48 kHz.
    tri=tri+origin
    h=fs*32.
    samples=np.arange(-round(h*.002),round(h*.004))/h
    for code in np.unique(face[face>1]):
        part=tri[face==code]
        normal=np.cross(part[:,1]-part[:,0],part[:,2]-part[:,0])
        area=np.linalg.norm(normal,axis=1)
        ok=area>1.e-10
        x=part[ok].mean(1)
        a=area[ok]*.25
        n=normal[ok]/area[ok,None]
        surface=a.sum()
        y0=origin[1]+(9.53 if code%2==0 else -9.53)
        source=np.array([.22,y0,-.173])
        # One-sided slope of a traction release, dispersed by path length
        # in steel, then by the much slower path through the air.
        time=np.linalg.norm(x-source,axis=1)/m.u(1.61e6,2.53e6)
        time+=arrival(x)
        axis=np.array([-.11,.237,.96])
        weight=a*(.021+(n@axis)**2)*(.73+.41*np.abs(n[:,1]))
        floor=.5 if code in (10,11) else 1.
        delay=(int(code)-10)*.00000271+floor*m.u(.0,.000008)
        k=(time+delay-samples[0])*h
        i=np.floor(k).astype(int)
        s=k-i
        y=np.bincount(i,(1.-s)*weight,minlength=len(samples))+np.bincount(i+1,s*weight,minlength=len(samples))
        y=np.gradient(gaussian_filter1d(y,m.u(.0000051,.0000096)*h))
        out=signal.resample_poly(y,1,32,window=('kaiser',10.1))
        gain=(surface/122.)**.47*(.46+np.sqrt(weight.sum()/surface))
        g=(1. if code%3 else -.78)*gain
        center=np.average(x,axis=0,weights=a)
        m.emit(t+samples[0],g*norm(out),center[0],center[2])
        # First radial through-transit in the steel. The tip radii and
        # local fracture spacing broaden the reflected pulse.
        for q in range(1,4):
            tau=.000044*q**.786
            pulse.launch(m,t+np.mean(time)+m.u(.000014,.000061)*q,g*(-.48)**q,tau,center[0],center[2])

def release(m,pulse,head,anvil,deck):
    # The load disappears at both poles. The opposed stress release
    # excites the relatively long frame transients and the two tool faces.
    t=m.at('burst')
    for plate,sign,amp,time in [(head,-1.,.523,.000011),(anvil,1.,.841,.000025),(deck,1.,.363,.000198)]:
        for j,weight in enumerate([.522,.228,.136,.114]):
            a=2.*pi*j/3
            r=3.07 if j else .0
            x=r*np.cos(a);z=r*np.sin(a)
            shape=plate.project([x],[z])[0]
            w=(np.array([.086*np.cos(a),sign,.112*np.sin(a)])@shape)@plate.bank(False,False,True)
            m.emit(t+time+.0000021*j,w*weight*amp,x,z)
    m.rumble(t+.000191,.983,1.,.0,.768)
    m.rasp(t,.277,.0,.0,249.,5479.,.00526,.000066)
    m.rasp(t+.000301,.328,-9.,.0,82.,1297.,.01262,.000147)
    m.rasp(t+.0017,.147,11.,4.,71.,422.,.02142,.000348)
    m.rasp(t+.00121,.037,7.,.0,543.,2267.,.00481,.000526)
    # Slack in the mount is taken up a second time after recoil.
    m.rumble(t+.01373,.339,-9.,-1.,.612)
    m.rasp(t+.00024,.112,11.,-4.,1268.,11569.,.00265,.000033)
    pulse.plate(m,head,t+.01317,.066,[.0,0.,.0],[.15,.96,-.16],.000427,pressed=True)
    pulse.plate(m,deck,t+.01363,.148,[11.,0.,-7.],[.17,.88,-.2],.000618,pressed=False)

def concussion(m,hits):
    # The stress front outruns the clatter. Near the large plate, a rapid
    # change of displacement at the two contact patches radiates a very
    # short, asymmetric pulse. Keep its delayed image below the first ring.
    t=m.at('burst')
    e=next(e for e in m.events if e['kind']=='burst')
    energy=np.clip((e['work']/14.)**.25,.73,1.73)
    L=times(.108)
    def front(lo,hi,polarity):
        a=(L-.000071)/lo
        d=np.maximum(0.,a)
        p=(1-d)*np.exp(-d)*smooth(d/.081)
        return polarity*bp(p,76,hi)
    w=front(.00036,10271.,1.)+1.56*front(.00149,2296.,1.)
    w+=.26*np.roll(front(.00047,6383.,-1.),91)
    w+=.14*m.noise(193,1809,len(L))*smooth(L/.00054)*np.exp(-L/.0078)
    w+=.16*m.noise(86,226,len(L))*smooth(L/.00132)*np.exp(-L/.0218)
    m.emit(t,w*energy,0,0)
    # Dynamic traction on the bearing ring and the close table scatters
    # the high frequencies. Use actual arrival times and incoming velocity.
    for t0,i,j,amp,p,n,tau,speed,v,new,loss in hits:
        if j not in (-1,-5) or not new or amp<.022 or speed<4.:continue
        x,y,z=p
        k=np.clip(np.log1p(speed*.021)/3.6,.083,1.3)
        gain=amp*(.26+.74*k)
        h=m.u(9102.,14722.)
        dt=np.clip(tau*3.44,.00031,.00112)
        m.rasp(t0+.000018,gain*.096,x,z,3110.,h,dt,.000028)
        m.rasp(t0+.000104,gain*.131,x,z,1281.,4957.,.00142,.000026)
        m.rasp(t0+.000218,gain*.083,x,z,278.,1613.,.0049,.000096)

def lift_map(meta,d):
    from scipy.spatial.transform import Rotation
    from scipy.spatial import ConvexHull
    k0=np.argmin(abs(d['clock'][:,0]-meta['start']))
    separation={}
    for b,a,n in d['bodies'].astype('i'):
        tri=d['vertices'][a:a+n]
        points=tri[ConvexHull(tri).vertices]
        p=d['motion'][k0:,b];mat=Rotation.from_quat(p[:,3:]).as_matrix()
        gap=np.zeros((len(p),2))
        for j in range(0,len(p),96):
            sel=slice(j,j+96)
            v=points@mat[sel].transpose(0,2,1)+p[sel,None,:3]
            gap[sel,0]=v[:,:,1].min(1)
            ring=meta['rim']-np.sqrt(v[:,:,0]**2+v[:,:,2]**2)
            gap[sel,1]=np.maximum(ring,v[:,:,1]-meta['wall']).min(1)
        separation[(b,-1)]=gap[:,0];separation[(b,-5)]=gap[:,1]
    return separation

def impacts(events,history=None,meta=None):
    state={}
    for item in sorted(events,key=lambda x:x['row'][0]):
        t,i,j,e,x,y,z,speed=item['row']
        rec=item['info'];p=np.array([x,y,z])
        n=np.array(rec['n'])
        if i<0:i,j=j,i;n=-n
        if i<0:continue
        t0,p0=state.get((i,j),(-1.,p))
        state[i,j]=t,p
        new=1.-(1.-smooth((t-t0-.0027)/.022))*(1.-smooth(np.linalg.norm(p-p0)/4.33))
        if history is not None and (i,j) in history:
            # A convex body rocking on a few asperities can generate many
            # successive solver contacts without ever losing support.
            a=max(0,int((max(t-.037,t0)-meta['start'])*480))
            b=max(1,int(np.ceil((t-meta['start'])*480)))
            clearance=history[i,j][a:b].max(initial=.0)
            airborne=smooth((clearance-.021)/.252)
            new*=.245+.755*max(airborne,smooth((speed-116.)/263.))
        mag=(e/.001)**.431*(.069+.931*new)
        mass=.001*rec['grams']
        # At a patch of the old exterior use the radius of the ball.
        # A freshly broken edge or a corner has much smaller curvature.
        arm=rec['a'] if i==rec['i'] else rec['b']
        face=abs(np.dot(norm(np.array(arm['arm'])),arm['n']))
        radius=(.064+12.6*face**13)
        tau=contact_time(mass,radius,speed,110.4e9 if j<0 else 113.e9)
        tau=np.clip(.000028+1.21*tau,.000037,.000492)
        yield t+arrival(p),i,j,mag,p,n,tau,speed,rec['slide'],new,e

def contact(m,hits,pulse,head,anvil,deck,ring,isring):
    slip=np.zeros((len(m.x),4,2))
    for t,i,j,amp,p,n,tau,speed,v,new,e in hits:
        if (j==-5)!=isring:continue
        x,y,z=p
        side=np.dot(n,norm(np.array([-13.,109.,412.])-p))
        g=amp*(.77+.35*abs(side))*np.clip(429./(446.-z),.46,1.39)
        if g<.005:continue
        sign=-1 if side<0 else 1
        pulse.launch(m,t,g*sign*(.343 if j<0 else .598),tau,x,z)
        if j==-5:
            ring.ping(m,t,.097*g,p,-n,tau,pulse,True,g<.184)
            # Shear at the nearest attachment excites the base and deck.
            theta=.378+round((np.arctan2(x,z)-.378)*4/pi)*pi/4
            bolt=np.array([np.sin(theta),.0,np.cos(theta)])*(ring.r+5.9)
            o=-n-.218*np.array([.0,1.,.0])
            if g>.034:
                pulse.plate(m,anvil,t+.000043,.071*g,bolt,o,tau*1.621,short=g<.324,pressed=True)
                pulse.plate(m,deck,t+.000254,.088*g,bolt,o,tau+.00014,short=g<.268,pressed=True)
        elif j<0:
            tool=anvil if j==-1 else head
            pulse.plate(m,tool,t,g*.197,p,-n,tau,short=g<.096,pressed=g<.084)
            if g>.052:
                pulse.plate(m,deck,t+.000214,g*.084,p,-n,tau+.000138,short=g<.307,pressed=True)
        else:
            # The bodies in free flight have a much smaller acoustic
            # aperture. Their efficient partials are mostly ultrasonic.
            pulse.launch(m,t+.000018,-sign*g*.142,.000062+.43*tau,x,z)
        if g>.052:
            # Brief rake noise scaled by the pre-impact tangential speed.
            texture=min(1.7,np.sqrt((12.+v)/(54.+speed)))
            m.rasp(t+.000039,g*.047*texture,x,z,1191.,12881.,.00042+.00124*tau/.00013,.000042)
            m.rasp(t+.00028,g*.024,x,z,425.,4951.,min(.008,.0033+tau*21),.000155)
        if g>.51:
            m.rumble(t+.000281,.037*g,x,z,.54)
        a=(x>0)*2+int(z>0)
        k=max(0,min(len(slip)-1,round(t*m.fps)))
        slip[k,a,0]+=min(.00029,e)*np.clip(v/239.,.012,2.13)*(1.-.48*new)
        slip[k,a,1]+=min(.00007,e)*(.114+.89*(1.-new))
    for a in range(4):
        rough=m.noise(521,5903)*.124+unit(res(m.noise(296.,1627.),1135.,6.31))*.041
        texture=m.noise(1306.,7170.)*.126+m.noise(167.,1601.)*.124
        envelope=np.sqrt(np.maximum(0.,gaussian_filter1d(slip[:,a],3.24,axis=0))/.00031)
        w=m.trace(envelope[:,0])*rough+m.trace(envelope[:,1])*texture
        m.emit(0,w*.168,(a//2*2-1)*37.,(a%2*2-1)*38.,near=.79)

def chips(m,rows,pulse,head,anvil,ring):
    for t,x,y,z,speed,r,grain_id,target,e in rows:
        if e<9.e-11:continue
        p=np.array([x,y,z])
        time=t+arrival(p)
        amp=(e/1.e-7)**.49
        tau=.000018+.000026*r/.21
        pulse.launch(m,time,amp*.054,tau,x,z)
        if amp<.066:continue
        if target==-5:
            ring.ping(m,time,amp*.0047,p,norm(np.array([x,0.,z])),tau,pulse,True,True)
        elif target<0:
            pulse.plate(m,head if target==-2 else anvil,time,amp*.0087,p,[.0,1.,.0],tau,short=True)
        if amp>.28:
            m.rasp(time,.0068*amp,x,z,4325.,15518.,.00067,.00005)

def skirt(m,hits,ring,anvil):
    # Tangential catches in the worktop grinding lay. Sample a random
    # finish in *distance*, not in time. A slowing chip goes over fewer
    # asperities. Smooth the load envelope near the end of a roll.
    for t,i,j,amp,p,n,tau,speed,v,new,e in hits:
        if j not in (-1,-5) or v<4.61 or new>.872 or e<1.1e-7:continue
        length=np.clip(.0187*.31*(.57+v/72.)**.516,.00273,.019)
        q=times(length)
        u=np.maximum(.0,1.-q/length)
        x=np.cumsum(v/fs*(u*.82+.18))
        e0=np.minimum(.875,(e/.000028)**.438)*(.23+.77*np.sqrt(1.-new))
        w=np.zeros(len(x))
        for gap,g in [(.0026,.72),(.013,.643),(.078,.47)]:
            h=np.arange(-gap,x[-1]+gap*2,gap)
            z=unit(np.interp(x,h,m.Z(len(h))))
            w+=z*g
        w=bp(w,349.,11932.)
        w+=.56*res(w,6011. if j==-5 else 2807.,8.14)
        trail=unit(w)*np.sqrt(u)*smooth(q/.00019)*smooth(u/.118)
        m.emit(t,.0139*trail*e0,p[0],p[2])
        # A loaded edge couples into the machine even while it slides.
        vector=norm(np.array([n[2]+.14,-.31,-n[0]+.11]))
        w=anvil.render(float(p[0]),float(p[2]),vector,pressed=True,short=True)
        mech=signal.fftconvolve(trail,w)
        m.emit(t+.000102,.086*e0*norm(mech),p[0],p[2],near=.613)

def balance(m,folder):
    dry=np.zeros_like(m.direct)
    def stage(label,gain,fn):
        if m.score:m.score.label=label;m.score.gain[label]=gain
        fn()
        A=m.direct*gain
        print(label,np.round(np.linalg.norm(A,axis=0),2),octave(A[:,0]),flush=True)
        if os.getenv('MIX_STEMS'):np.save(folder/('render-'+label+'.npy'),A)
        dry[:]+=A
        m.direct[:]=0.
    return dry,stage
def hard():
    m=recording('bearing',52)
    folder=job_path('bearing',52)
    meta,d=unpack('bearing-52')
    pulse=Pressure();head=Radiator(40.9,10,11.32);anvil=Radiator();deck=Deck();ring=Retainer()
    toolingLoss(head,anvil)
    hits=list(impacts(json.loads((folder/'approach.json').read_text()),lift_map(meta,d),meta))
    rows=np.load(folder/'small-impacts.npy')
    dry,stage=balance(m,folder)
    stage('load',1.42,lambda:handoff(m,pulse,head,anvil,deck))
    stage('front',.682,lambda:fracture_wave(m,meta,d,pulse))
    stage('frame',1.14,lambda:release(m,pulse,head,anvil,deck))
    stage('ring',.841,lambda:contact(m,hits,pulse,head,anvil,deck,ring,True))
    stage('click',1.332,lambda:contact(m,hits,pulse,head,anvil,deck,ring,False))
    stage('flint',1.526,lambda:chips(m,rows,pulse,head,anvil,ring))
    stage('skirt',1.464,lambda:skirt(m,hits,ring,anvil))
    stage('air',.914,lambda:concussion(m,hits))
    m.direct[:]=dry
    m.finish(.742,-16.87)
if __name__=='__main__':hard()
