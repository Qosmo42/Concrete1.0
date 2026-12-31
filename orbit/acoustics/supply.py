"""Pump, control block, lines and frame.
A delivery stroke, a valve transition and the pressure of a trapped
column excite different parts of the machine. Drive levels are in the
same gain reference across all specimens. No per-take normalization.
"""
from oil import Drive, inertia, comb
from field import *
from scipy.signal import sosfilt,butter

# Geometry of the visible shoe and its attachments. Used for the pathways
# into the table and its bolted support, not for prescribing an impact.
tool={
    'can':(70.,1.03),'copper':(185.,1.74),'flask':(96.,1.19),
    'helmet':(90.,1.47),'forge':(148.,2.17),'coins':(84.,1.25),
    'studs':(182.,2.22),'marbles':(152.,1.41),'bowling':(174.,2.29),
    'bricks':(71.,.93),'claybrick':(169.,2.06),'chips':(89.,1.16),
    'bearing':(43.,.69),'crayons':(102.,1.36),'cups':(78.,.78),
    'gummy':(113.,2.23),'pupil':(135.,1.17),'dragee':(123.,1.84),
    'coil':(105.8,1.36),'timber':(73.,1.7),'sponges':(160.,2.91),'napkins':(122.,1.95)}
def form(key):
    base=key.split('-')[0]
    return {'coil-48':(55.64,1.047),'forge-23':(57.34,1.47),'forge-52':(71.56,1.63),
            'copper-72':(69,2.54),'flask-19':(55,.862),'chips-83':(63,.73),
            'cups-68':(63,.64),'crayons-81':(107.7,1.97),'dragee-73':(93.,1.31)
           }.get(key,tool.get(base,(103.,1.26)))
def fader(name):
    return float(os.environ.get(name.upper(),'1'))
def focus(x,flow=.008,fb=.071):
    return inertia(x,flow)-inertia(x,fb)
def short(w,freq,Q):
    return unit(res(w,freq,Q))

class Supply(Drive):
    def __init__(self,key,n):
        super().__init__('pressure-'+key,n)
        self.diameter,self.mount=form(key)
        self.kind=key.split('-')[0]
        self.key=key
    def describe(self,v,load,pressure,run):
        # Valve command and actual travel differ when the ram loses
        # support. Integrate over the moving column, retaining abrupt
        # pressure releases for the high-frequency line.
        u=self.u;n=self.noise;t=self.t
        down=inertia(sat(v/66.)**.63,.018)
        up=inertia(sat(-v/147.)**.65,.011)
        passby=up+down
        pressure=inertia(pressure,.0059)
        trapped=inertia(pressure,.092)
        relief=sat((trapped-pressure)*2.35)
        rate=inertia(sat(.97*down+.82*up+.059*load),.021)
        torque=inertia(.63*pressure*(.26+.74*down)+.21*down+.077*up,.033)
        displacement=inertia(sat(.844*rate+.29*pressure),.038)
        # Startup rotation fluctuates independently of the material.
        # A fall in pressure briefly lets the shaft recover, whereas
        # demand for a high return speed opens the bypass and spool.
        command=sat(.197+.706*rate+.22*pressure+.11*load)
        shaft=u(15.93,16.6)+u(8.81,9.72)*inertia(command,.089)
        shaft-=1.15*torque+.97*focus(pressure,.012,.243)+.49*focus(rate)
        shaft+=.026*n(6.,68)+.089*n(.68,7.14)+.047*relief
        angle=phase(shaft)+u(-pi,pi)
        runOut=angle+.0101*np.sin(2*angle+.49)+.0041*np.sin(5.*angle)
        fan=.44*np.cos(angle*2)+.102*np.cos(3*angle+.58)+.159*np.sin(angle*4+1.52)
        field=np.sin(phase(99.92+.16*n(.8,3.47))+u(-pi,pi))
        motor=.33*fan+.099*field+.21*n(47,112)+.143*n(78,311)
        motor+=.175*short(n(69,317),115.3,7.16)
        self.stage('induction',motor*run*(.43+.74*torque+.231*displacement),-.423,.00941)
        # Port-plate imbalance and two short hydraulic paths. Pulse
        # widths vary with delivery, so a loaded pump sounds different
        # even without changing the shaft speed.
        tooth=9.*runOut+.031*n(6.,216.)
        openAngle=.33+.162*displacement+.16*pressure
        pulse=np.zeros(len(t))
        for j,g in ((1,.53),(2,.372),(3,.237),(4,.223),(5,.163),(6,.101),(7,.088),
                    (8,.056),(9,.043),(11,.071),(12,.062),(15,.052),(18,.049),(21,.024)):
            port=np.cos(tooth*j+u(-.69,1.)+.13*j*n(8,30)*.083)
            pulse+=g*port*np.sin((openAngle*(pi*j)+.14))*(1.+min(.71,.04*j)*pressure)
        texture=1+.094*np.sin(angle+.6)+.13*np.cos(2*angle+.2)+.087*n(3,38)+.17*n(51,131)
        pulse+=.24*n(115,1261)+.12*n(326,2886)
        pulse*=texture
        wave=.58*comb(pulse,.001661,-.53)+.44*comb(pulse,.00273,.41)-.26*comb(pulse,.000529,.23)
        weight=(.137+.262*displacement+.521*torque+.16*pressure)*run
        self.stage('barrel',wave*weight,-.337,.0082)
        # Transfer through two bearing housings, cabinet and hollow
        # column, excited by broadband fluid motion and torque ripple.
        case=n(46,1124)+.33*n(321,2441)+.46*pulse
        body=np.zeros(len(t))
        for f,q,a in ((62.,4,.223),(82.1,9,.277),(120.31,8,.39),(156.2,8,.193),(234.,10,.23),
                       (338.3,9,.188),(443.,13,.189),(646.,9,.143),(932.,8,.122),(1381.,7,.087)):
            body+=a*short(case,f,q)
        body*=1+.136*np.sin(angle*3)+.081*n(5,62)
        self.stage('housing',body*(.223+.261*rate+.312*pressure)*run,-.169,.0108)
        # Noise generated at the return gallery and rod guide. Close
        # to the shoe it precedes the off-axis clatter of the unit.
        grain=n(226,1751)+.53*n(1293,4321)+.25*n(3097,7812)+.14*n(7316,13619)
        guide=grain*(1+.15*n(1.3,14)+.11*n(17,125)+.12*np.sin(2*angle+1.03))
        leak=grain*(1+.22*np.cos(tooth)+.27*n(7,78))
        body=.29*short(guide,534.1,4.7)+.44*short(guide,991.49,3.3)+guide
        self.stage('guide',body*passby*run,.147,.00246)
        exhaust=.36*short(leak,1173.,4.1)+.12*short(leak,3122.,3.2)+leak
        self.stage('return',comb(exhaust,.000326,.38)*run*up,.314,.0031)
        hiss=(.72*n(733,2562)+.66*n(2073,6172)+.21*n(6718,15371))
        jet=(.092*rate+.51*pressure*displacement+.39*relief)
        self.stage('jet',hiss*jet*run*(.93+.17*np.sin(tooth+.34)+.23*n(63,189)),.196,.0051)
        # Uneven oil film along the actual polished travel.
        phi=phase(.034*fs*np.tanh(v/73.))
        w=((1.+.21*np.cos(.17*phi)+.37*n(4,63))*(.086*n(371,2407)+.36*n(53,352)+.22*n(241,1003)))
        w+=.039*np.sin(phi+.37*n(15,58))*n(11,161)
        self.stage('wiper',w*run*(.43+pressure)*rate,.024,.0046)
        lead=focus(rate)
        lag=focus(pressure,.0017,.045)
        self.transients(lead,lag,trapped,run)
        # Air at two edges of the enclosure. It should stay low enough
        # that momentary stops do not sound like additional valve events.
        for pol in [-1,1]:
            room=.28*n(49,333)+.26*n(212,1300)+.061*n(1010,6974)
            self.stage('ambience',room,pol*.572,.00172,timing=pol*.00069)
        # Absolute resistance controls how much torque reaches the
        # observer. Nominal displacement alone cannot make a chip sound
        # like the steel dies. Return and sealing remain audible either way.
        stress=.89+.97*np.sqrt(inertia(pressure,.054))
        for name,gain in dict(barrel=1.41,induction=1.357,housing=1.18,jet=1.34).items():
            self.stems[name]*=(gain*stress)[:,None]
        self.stems['guide']*=1.37
        self.stems['return']*=1.65
        return self.sum()
    def transients(self,act,change,memory,run):
        n=self.noise
        knock=focus(change,.00061,.0063)
        # A pressure pulse rings the two columns and is reflected at
        # the shoe. Different fixtures detune their bending modes.
        ringWidth=1./np.sqrt(self.mount)
        unload=sat(-change*1.51)
        shock=bp(2.9*knock+.81*act,37,2687)
        shock=shock/(.062+np.maximum(.012,np.abs(shock)))
        y=comb(shock,.002147,-.45)
        self.stage('recoil',run*(y+.21*comb(shock,.00814,.71)),.096,.041)
        air=bp(n(68,290)+.58*n(174,934)+.23*n(417,3288),76,2573)
        tail=.22*short(air,121.8,4.3)+.15*short(air,237.6,3.7)
        y=tail+.18*short(air,355*ringWidth,5.2)+.26*air
        self.stage('bypass',y*run*(abs(act)+.73*unload),-.109,.037)
        spring=abs(change)*1.43+abs(knock)*.32
        hiss=(.44*n(775,3168)+.76*n(191,1606)+.23*n(3126,9783))*(1.+.29*n(5,73))
        self.stage('slots',hiss*spring*(.47+.53*memory)*run,.186,.029)
    def sum(self):
        return sum(w*fader('snd_'+name) for name,w in self.stems.items())

    def valve(self,kind,load=0.,speed=.57):
        u=self.u;n=self.noise
        x=times(.55)
        def rnd(a,b):return n(a,b,len(x))
        def make(t,brightness,body,snap,force):
            q=(x-t)
            p=np.maximum(0.,q)
            rate=u(.82,1.13)
            d=p*rate
            step=smooth(q/.000143)
            tap=smooth(q/.000033)
            hit=step*np.exp(-d/.0049)*(.22*rnd(343,2182)+.25*rnd(119,691))
            hit+=tap*np.exp(-d/.00142)*snap*(.25*rnd(1191,7626)+.08*rnd(6850,15286))
            for f,a,tau in ((88.1,.25,.043),(128.4,.31,.043),(221.9,.173,.019),
                (313.57,.124,.013),(478.,.139,.011),(619.5,.17,.016),
                (1029.8,.14,.014),(1556.2,.122,.006),(2294.3,.11,.004),
                (3845.4,.063,.003),(6227.3,.05,.0034),(8242.,.047,.0031)):
                c=(brightness if f>600 else .86+.14*brightness)*u(.978,1.022)
                mass=body if f<384. else snap
                hit+=tap*np.exp(-d/(tau*u(.71,1.19)))*np.sin(2*pi*q*f*c)*mass*a*u(.31,1.16)
            return hit*force
        # Armature, moving spool and the rubber stop do not close in phase.
        gain=u(.79,1.15)
        if kind=='start':
            y=make(.0001,1.32,.61,.76,.56)+make(u(.009,.023),1.07,.93,1.13,1.)
            y+=make(u(.026,.033),1.1,.56,.81,.21);tail=.027
        elif kind=='home':
            y=make(.00022,.73,1.56,.47,1.)+make(u(.023,.054),.89,.75,.66,.33)
            y+=make(u(.056,.073),1.05,.71,.62,.16);tail=.041
        elif kind=='bottom':
            y=make(u(.0002,.002),.81,1.12,.33,.45+.34*load)
            if u()<.59:y+=make(u(.006,.011),1.06,1.,.54,.23)
            tail=.037
        else:
            y=make(.00021,.792,.91,.75,.54)+make(u(.007,.021),1.11,.65,.89,.66)
            y+=make(u(.025,.049),1.22,.58,.77,.27)
            tail=.065
        h=x-u(.005,.014)
        body=np.maximum(0.,h)
        z=(.141*rnd(183,1409)+.079*rnd(1326,3520)+.046*rnd(3368,8554))
        z*=.73+.37*rnd(19,144)+.19*rnd(4.,27.)
        z+=.13*rnd(63,583)*(.14+load)
        shape=smooth(h/.007)*np.exp(-body/tail)
        y+=shape*z*(.417+speed*.67+load*1.03)
        return bp(y,37,13100)*gain
    def field(self,z):
        # Cabinet is behind the microphone aimed at the work. A small,
        # diffuse tail avoids having the sound turn off at the control edge.
        y=z.copy()
        for delay,db0,pan in ((.0013,.173,-1),(.00282,-.167,1),(.00617,.139,-1),
                    (.0128,.117,1),(.01914,-.061,-1),(.03612,.041,1)):
            n=round(delay*fs)
            if n<len(y):y[n:]+=db0*z[:-n,::pan]
        y+=.21*bp(y,65,161)+.036*bp(y,719,2327)
        return bp(y,38,12496)

def process(m,jets):
    y=m.field(m.sum())*1.083*fader('snd_run')+m.field(jets)*1.164*fader('snd_act')
    if os.getenv('PUMP_STEMS'):
        folder=Path(os.getenv('PUMP_STEMS'))
        folder.mkdir(exist_ok=True,parents=True)
        for name,v in dict(**m.stems,clicks=jets).items():
            sf.write(folder/(m.key+'-'+name+'.wav'),v,fs,subtype='FLOAT')
    return .186*np.tanh(y*(fader('snd_pump')/.186))

def machine(s):
    m=Supply(s.key,s.n)
    # The smoothed pressure displacement is in a common scale. A few
    # hundred newtons of chip resistance should not strain a shaft like
    # a cold steel pressing operation.
    a=s.trace(s.force,.86)
    force=np.sqrt(sat(a/151000))
    relative=s.trace(s.load,.71)
    rate=s.trace(s.v,.311)
    gate=(.152+.848*smooth(m.t/m.u(.07,.129)))*(1.-.912*smooth((m.t-s.home)/m.u(.141,.249)))
    m.describe(rate,relative,force,gate)
    pulses=np.zeros((s.n,2))
    def inject(ts,kind):
        near=int(np.clip(ts*fs,0,s.n-1))
        y=slice(max(0,near-3211),min(near+4172,s.n))
        h=np.max(force[y]);v=sat(np.max(abs(rate[y]))/123.)
        scale={'start':.057,'bottom':.046,'home':.073,'release':.051,'valve':.039}.get(kind,.053)
        p=m.valve(kind,h,v)
        m.place(pulses,ts,p,scale*(.794+.294*v+.33*h),m.u(-.31,-.22) if kind!='home' else m.u(.13,.21))
    inject(m.u(.006,.021),'start')
    used=[]
    for event in s.events:
        kind=event['kind'];ts=event['t']
        if kind not in ('release','bottom','home','valve','relief'):continue
        if any(abs(ts-other)<.061 for other in used):continue
        inject(ts,kind)
        used.append(ts)
    return process(m,pulses)

def faders():
    # Independent idle / rapid feed / reverse / dead-head signals, with
    # the same mechanical spectrum and common level reference as a run.
    out=Archive('hydraulic',dict(rate=fs,scene=2,changes=6))
    for tag,velocity,rel,absolute in [('lower',46.,.036,.005),('raise',-134.,0.,0.),('strain',11.,.93,.86),('creep',3.57,.69,.069)]:
        n=round(3.63*fs)
        model=Supply('lever-'+tag,n)
        model.describe(np.full(n,velocity),np.full(n,rel),np.full(n,absolute),np.ones(n))
        raw=process(model,np.zeros((n,2)))[int(.512*fs):]
        span=int(.306*fs)
        ref=raw[:span].mean(axis=1)
        base=len(raw)-span-int(.122*fs)
        overlap=raw[base:].mean(axis=1)
        k=base+np.argmax(signal.correlate(overlap,ref,mode='valid',method='fft'))
        # Equal-power overlap for statistically independent side bands.
        u=np.arange(span)[:,None]/span
        w=.5-.5*np.cos(pi*u)
        v=raw[:k]
        path=raw[k:k+span]
        corr=np.corrcoef(path.mean(1),ref)[0,1]
        v[:span]=(w*raw[:span]+(1.-w)*path)/np.sqrt(1.-2*w*(1-w)*(1.-corr))
        print(tag,power(v),np.max(abs(v)))
        out.push(tag,np.rint(v.T*32767).astype('<i2'))
    for tag in ('start','release','bottom'):
        for j in range(out.meta['changes']):
            model=Supply('lever-'+tag+str(j),1)
            pressure=(j%3)/2.
            amplitude={'start':.065,'bottom':.059,'release':.063}[tag]
            ir=model.valve(tag,pressure,model.u(.51,1.))
            z=np.zeros((len(ir),2))
            model.place(z,0,ir,amplitude,model.u(-.32,-.18))
            window=.196 if tag=='bottom' else .352
            y=model.field(z)[:round(fs*window)]
            y*=smooth((len(y)-np.arange(len(y)))[:,None]/1217)
            out.push(tag+(str(j)if j else ''),np.rint(y.T*32767).astype('<i2'))
    out.save()
if __name__=='__main__':faders()
