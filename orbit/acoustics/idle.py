"""A free-running workshop and a bank of load-dependent die closures.
Read the existing independent valve controls. Preserve original PCM.
Loop matched in the stereo sum and crossfade the difference equally.
"""
from field import *
from supply import Supply, process
from unpack import unpack

def loop(raw,span,search):
    n=round(span*fs)
    lo=len(raw)-round(search*fs)-n
    ref=raw[:n].mean(1)
    overlap=raw[lo:].mean(1)
    at=lo+np.argmax(signal.correlate(overlap,ref,mode='valid',method='fft'))
    out=raw[:at].copy()
    head=out[:n]
    end=raw[at:at+n]
    t=(np.arange(n)+.5)/n
    w=(.5-.5*np.cos(pi*t))[:,None]
    cross=np.corrcoef(end.mean(1),ref)[0,1]
    out[:n]=((1-w)*end+w*head)/np.sqrt(1.-2*w*(1-w)*(1-cross))
    return out

def ventilate():
    m=Supply('bay-shutter',round(fs*16.351))
    t=m.t;u=m.u;n=m.noise
    # Two ducts fed by separate blowers, drift and line frequencies.
    for j,(shaft,port) in enumerate(((14.932,-.6),(22.47,.427))):
        position=phase(shaft+.029*n(.37,4.27)+.016*n(3.13,29.61))
        yaw=.61+.09*n(.414,4.22)+.123*np.cos(position*2.+1.674)
        air=.18*n(43,115)+.21*n(86,372)+.061*n(277,1047)+.043*n(787,3346)+.026*n(2370,6984)
        air+=.046*unit(res(air,98.+25*j,6))+.046*unit(res(air,471.-68*j,5.62))
        air+=.038*np.sin(position*6)+.028*np.cos(position*3+.84)+.014*np.sin(position*12-.34)
        air+=.024*np.cos(phase(99.978+.034*n(.41,5.1))+.74*j)
        m.stage('duct'+str(j),air*yaw,port,.844 if j==0 else .68)
    y=m.field(m.sum())[round(fs*.71):]
    return loop(y,1.607,.385)
def relief():
    m=Supply('spindle-wind',round(fs*10.817))
    n=m.noise;t=m.t
    # The pressure line pulses against a closed check valve. Tougher
    # stocks keep more of this branch present after the spool closes.
    load=sat(.29+.055*n(.3,7.22)+.038*n(4.,28.))
    trapped=sat(.325+.071*np.sin(2*pi*.43*t)+.124*n(.28,1.37)+.039*n(.49,8.51))
    m.describe(np.zeros(len(t)),load,trapped,np.ones(len(t)))
    y=process(m,np.zeros((m.n,2)))[round(fs*.59):]
    return loop(y,.52,.31)
def seat(j):
    # Tool inertia and pad stiffness determine which modes reach the mic.
    # The broad base and the floating stripper have quite different rings.
    mass,flex,spark=[(.86,.841,.72),(1.49,.714,.59),(1.63,.591,.32),
        (.69,.417,.31),(.917,.618,.22),(1.05,.793,1.13),(.674,.925,1.33),(2.03,.951,.72)][j]
    m=Supply('die-shut'+str(j),round(fs*.573))
    t=m.t;u=m.u;n=m.noise
    force=np.zeros(len(t));light=np.zeros(len(t))
    for lag,weight in [(0.,1.),(u(.00071,.00237),.326),(u(.00681,.014),.12)]:
        q=np.maximum(0.,t-lag)
        step=smooth((t-lag)/(.000104+.00037*(1-flex)))
        for freq,amp,life in [(81.7,.39,.061),(122.,.54,.072),(147.1,.36,.053),
            (219.67,.193,.044),(346.02,.137,.025),(416.71,.183,.056),
            (678.1,.116,.042),(1061.2,.123,.03),(1234.9,.163,.042),
            (2147.33,.118,.024),(2772.4,.091,.027),(3649.12,.095,.019),
            (5146.9,.07,.031),(7642.1,.041,.013),(9173.8,.028,.017),(10563.9,.012,.008)]:
            f=freq*u(.988,1.023)*(mass**(-.37) if freq>322 else 1.)
            gain=amp*weight*u(.57,1.046)
            impulse=gain*step*np.exp(-q/(life*u(.73,1.31)*(.29+flex*.85)))
            if freq>610:
                light+=np.sin(2*pi*f*q)*spark*impulse
            else:force+=np.sin(2*pi*f*q)*impulse
        force+=weight*.292*step*np.exp(-q/(.00624*mass))*n(112,875)
        light+=weight*spark*step*np.exp(-q/.00238)*(.209*n(3302,14410)+.168*n(1237,5123))
    m.stage('face',light,-.089,1.)
    m.stage('foundation',force,.085,.92)
    y=m.field(m.sum())
    ir=Field.impulses(None)
    for k in range(2):
        z=ir[:,0]+(2*k-1)*ir[:,1]
        y[:,k]+=.68*signal.fftconvolve(y[:,k],z)[:len(y)]
    y*=smooth((t[-1]-t)/.048)[:,None]
    return y
def prepare():
    meta,data=unpack('hydraulic',BAKE/'build'/'takes')
    meta.update(workshop=1,ambientRate=24000)
    pack=Archive('hydraulic',meta)
    for key,p in data.items():
        if key not in ('bay','holdLine') and not key.startswith('dieHit'):pack.push(key,p)
    for name,w,rms in [('bay',ventilate(),-44.1),('holdLine',relief(),-37.3)]:
        x=signal.resample_poly(w,1,2,axis=0,padtype='wrap')
        x=x*db(rms-power(x))
        assert np.max(abs(x))<.994
        print(name,'rms',power(x),'peak',max(abs(x[:,0])),'delta',abs(x[0]-x[-1]))
        pack.push(name,np.rint(x.T*32767).astype('<i2'))
    for j in range(8):
        w=seat(j)
        w*=min(db(-23.-power(w[:round(.053*fs)])),.334/np.max(abs(w)))
        print(j,np.round([power(w[:round(.054*fs)]),np.max(abs(w))],4))
        pack.push('dieHit'+str(j),np.rint(w.T*32767).astype('<i2'))
    pack.save()
if __name__=='__main__':prepare()
