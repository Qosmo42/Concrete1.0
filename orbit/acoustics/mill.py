"""Interaction of a floating roll, a slipping copper tube and the bed."""
from voice import *

ANGLE=-.545

def location(x,s=0.):
    return x*np.cos(ANGLE)+s*np.sin(ANGLE),-x*np.sin(ANGLE)+s*np.cos(ANGLE)

def render(folder):
    src=json.loads((folder/'track.json').read_text())
    q=np.array(json.loads((folder/'physics.json').read_text()))
    m=Field('copper-72',src)
    u=m.u
    t=m.t
    tau=q[:,0]
    dt=np.gradient(tau)
    def trace(v,blur=.005):
        return np.interp(t,tau,gaussian_filter1d(v,blur/np.mean(dt)),left=0.,right=0.)
    def weight(v,blur=.005,gamma=.53):
        gain=max(1e-7,np.quantile(v,.94))
        return np.maximum(0,trace(v,blur)/gain)**gamma
    def where(t):
        return np.interp(t,tau,q[:,31])
    stacks=[]
    for item in src['frames']:
        if not item['modes']:continue
        rows=np.array(item['modes']).reshape(-1,3)
        rows=rows[(rows[:,0]>160)&(rows[:,0]<14122)&(rows[:,2]<.012)]
        if len(rows)<3 and stacks:stacks.append(stacks[-1]);continue
        f=rows[:,0]
        a=np.abs(rows[:,1])**.67/(1+(f/2534.)**1.47)
        amp=norm(a)*.43
        life=(.0045+.051/(1+(f/1708)**1.16))*(1-.41*sat(item['force']/4356))
        stacks.append(list(zip(f,amp,life)))
    def wall(t,g,x,z,loss):
        a=stacks[min(len(stacks)-1,round(t*src['fps']/2))]
        modes(m,t,g,x,z,a,attack=.00018,loss=loss,scatter=.0036)
    def knock(t,g,x,z,loss=.9):
        m.rumble(t,g*.73,x,z,.93)
        wall(t,g,x,z,loss)
        m.rasp(t,g*.123,x,z,1948,10700,.0031,.000073)
        m.rasp(t+.00018,g*.193,x,z,305,1895,.0071,.00039)
        modes(m,t+.00014,.66*g,x,z,[(288,.13,.021),(537,.238,.018),(948,.133,.025),(1947,.089,.016),(4331,.083,.011)],loss=.93,scatter=.0046)
    # The two bearings exchange load at each reversal. Backlash in the
    # lead screw follows a few ms later at the near side of the carriage.
    for e in src['events']:
        a=e['kind'];ts=e['t'];X=e['x']
        x,z=location(X)
        if a=='contact':knock(ts,.79,x,z,1.37)
        if a=='reverse':
            g=.438*max(.1,e['force']/1540)**.52
            knock(ts-.0042,g*.79,x,z,.61)
            x,z=location(X,64)
            m.rumble(ts+.0034,g,x,z,.66)
            m.rasp(ts+.0041,.193*g,x,z,645,4398,.0091)
            modes(m,ts+.005,.77*g,x,z,[(219,.44,.035),(463,.41,.0195),(810,.26,.013),(1578,.097,.011),(2640,.04,.023)])
            knock(ts+u(.011,.024),.28*g,x,z,.47)
        if a=='pinch':
            m.rumble(ts,.29,x,z,.65)
            friction(m,ts-.011,.059,x,z,480,.048)
        if a=='bottom':knock(ts,.58,x,z,.43)
    # New rigid contacts after the tip has been freed. A lower, more
    # resonant wall tone replaces the high rolling nip.
    active=q[:,0]>m.release+.009
    runs=signal.find_peaks(q[:,2]*active,prominence=4.0,distance=4)[0]
    m.rumble(m.release,.43,*location(-89),.49)
    for j in runs:
        if j<=0:continue
        g=.71*sat((q[j,2]-6.5)/56)**.62
        knock(tau[j],g,*location(-64),1.17)
    # The bed contact sweeps from the rolled end towards the belly.
    for i in signal.find_peaks(q[:,10]*active,prominence=.012,distance=9)[0]:
        g=(q[i,10]/12.5)**.45
        if tau[i]<m.release+.085:continue
        knock(tau[i]+.015,g*.58,*location(min(64,358*(tau[i]-m.release)-40)),1.04)
    bend=weight(np.maximum(0,q[:,39])/dt,.013,.44)
    skid=weight(np.maximum(0,q[:,4])/dt,.008,.38)
    bed=weight(np.maximum(0,q[:,5])/dt,.006,.39)
    spin=trace(abs(q[:,30]))*.00392
    load=sat(trace(q[:,1])/5620.)**.45
    rate=trace(abs(q[:,32]),.0016)/6.1
    xtrace=m.trace('x',.18)
    infeed=sat((t-m.contact)*63)*sat((m.release-t)*24)
    def follow(w,dx=0,z=0):
        hop=round(fs*.018)
        for i in range(0,m.n+hop,hop):
            low=max(0,i-hop);high=min(m.n,i+hop)
            if low==high:continue
            weight=.5+.5*np.cos(pi*(np.arange(low,high)-i)/hop)
            x,d=location(xtrace[min(i,m.n-1)]+dx,z)
            m.emit(low/fs,weight*w[low:high],x,d)
    wobble=phase(spin*255/(2*pi*36.2))
    movement=(1+.22*np.sin(wobble*2.)+.12*m.noise(4,43))*(.28+.72*load)
    # Asperity noise filtered through the mounting and the bore.
    scrape=m.noise(175,1075)
    near=.47*unit(res(scrape,393,4.6))+.54*scrape+.21*m.noise(902,3018)+.071*m.noise(2821,6781)
    near*=.029*movement*(bend+.63*skid+.51*bed)
    distant=m.noise(51,315)+.56*unit(res(m.noise(67,359),145,5.9))
    distant*=.023*(.46+.54*load)*(bend+.63*np.sqrt(np.maximum(0,spin)))
    follow(near+distant)
    # Imperfect runs on the screw and two bearing races. Oscillators run
    # continuously through each acceleration. There is no pitch handoff.
    theta=phase(rate*(1+.011*m.noise(4.57,17)))
    rolling=sat(rate/43)**.63*(.53+.47*load)
    drive=.31*m.noise(126,1043)+.059*m.noise(1773,4302)+.28*unit(res(m.noise(188,1186),642,3.91))
    for k,g in ((4,.27),(7,.21),(11,.14),(18,.08),(23,.046)):
        drive+=g*np.sin(k*theta+u(-pi,pi))*(1+.14*m.noise(9,29))
    follow(drive*.041*rolling,0,49)
    # Stick and slip bursts on the two sides are correlated with bed loss,
    # load transfer and plastic work. Add a short modal answer on each break.
    for i in range(0,m.n,211):
        if not infeed[i] or t[i]>4.803:continue
        e=(.59*bend[i]+.61*bed[i]+.48*skid[i])*(.48+.52*load[i])
        if u(0,1)>min(.63,.021+.214*e):continue
        ts=t[i]+u(0,.0034)
        x,z=location(xtrace[i]+u(-14,13),u(-36,36))
        g=u(.026,.088)*(.18+e**.67)
        a=m.rng.random()
        if a<.39:
            friction(m,ts,g*.51,x,z,u(151,561),u(.018,.114),low=149,high=u(1831,4383),rough=u(.105,.29),sharp=.63)
            wall(ts,.71*g,x,z,.36)
        else:
            m.rasp(ts,g*.71,x,z,391,u(3104,8700),u(.00086,.0047),.000076)
            wall(ts,g*u(.83,1.22),x,z,u(.23,.86))
            if a<.57:m.rumble(ts,g*1.13,x,z,.64)
    # Intermittent stiction excites modes in short, slightly gliding
    # packets. Interpolate pressure, then project a train of slips onto
    # the closest supported shapes. Never synchronize to the clock tick.
    for j in range(0,m.n,937):
        if t[j]<m.contact or t[j]>4.74:continue
        activity=sat(.096+.24*bend[j]+.27*skid[j]+.15*bed[j])
        if u(0,1)>activity*.59:continue
        dur=u(.031,.159)
        b=times(dur)
        envelope=np.sin(pi*b/dur)**u(.36,1.1)
        velocity=u(87,326)+u(80,163)*load[j]
        advance=velocity*(1+u(-.38,.42)*(b/dur-.48)+.094*m.noise(13,39,len(b))+.076*m.noise(106,571,len(b)))
        tick=phase(advance)
        imp=np.flatnonzero(np.diff(np.floor(tick/(2*pi))))
        train=np.zeros(len(b))
        if not len(imp):continue
        train[imp]=u(.51,1.17,len(imp))*envelope[imp]
        train=unit(bp(train,132,5282))+.21*envelope*m.noise(443,3262,len(b))
        stamp=t[j]+u(-.004,.014)
        slot=min(len(stacks)-1,round(stamp*src['fps']/2))
        rows=stacks[slot]
        ti=times(.088);impulse=np.zeros_like(ti)
        for f,a,life in rows:
            impulse+=a*np.exp(-ti/(.71*life))*np.sin(2*pi*f*ti)*min(1.,1831./f)
        h=signal.fftconvolve(train,norm(impulse))
        h=unit(h)*np.sqrt(len(train)/len(h))
        g=u(.009,.021)*(.63+.37*activity)
        x,z=location(xtrace[j]+u(-6,9),u(-29,29))
        m.emit(stamp,g*h,x,z)
        s=unit(res(train,u(471,1043),u(4,14)))
        m.emit(stamp,s*g*.36,x,z)
    # Motion travels along two curved contact lines. For the slower
    # component excite the loaded tube with a continuous random drive.
    # Crossfade neighbouring impulse responses at their native rate.
    rough=(m.noise(212,1558)+.42*m.noise(776,5928))*(.87+.21*m.noise(7,49))
    li=times(.076)
    feed=np.zeros_like(t)
    step=round(fs*2/src['fps'])
    for j,rows in enumerate(stacks):
        if j*step<m.contact*fs or j*step>m.release*fs:continue
        impulse=np.zeros_like(li)
        for f,amp,life in rows:
            impulse+=amp*np.exp(-li/(.62*life))*np.sin(2*pi*f*li)
        lo=max(0,(j-1)*step);hi=min(len(feed),(j+1)*step)
        w=.5+.5*np.cos(pi*(np.arange(lo,hi)-j*step)/step)
        head=lo-len(li)
        rumble=signal.fftconvolve(rough[head:hi],norm(impulse))
        feed[lo:hi]+=unit(rumble[len(li):len(li)+hi-lo])*w
    follow(feed*.017*movement*(.72*bend+.41*skid+.18*bed))
    # Strain release at local maxima of the horizontal contact force.
    abrade=np.abs(gaussian_filter1d(q[:,6],.78,order=1))
    for k in signal.find_peaks(abrade,distance=17,prominence=np.percentile(abrade,92))[0]:
        if tau[k]>m.release:continue
        x,z=location(q[k,31],u(-32,32))
        g=.105*(abrade[k]/np.percentile(abrade,98))**.49
        wall(tau[k],g,x,z,.74)
        m.rumble(tau[k],.72*g,x,z,.41)
        m.rasp(tau[k],.52*g,x,z,293,1241,.011)
    from anneal import guide
    guide(m,q,location)
    return m.finish(.702,-18.75)
if __name__=='__main__':render(BAKE/'copper'/os.getenv('TEST','72'))
