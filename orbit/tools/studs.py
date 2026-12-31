"""Displacement-driven interference fit, then shoulder indentation and pile-up.

The helix advances axially through a smaller pilot bore. Each turn displaces
a small volume to the rim. A final cold forming stage forces the shoulder
below the surface and spreads the lip around the head. This is a reduced
axisymmetric model per fastener. Cutting, interfacial shear and slip are
estimated and should not be used for choosing manufacturing tolerances.
"""
from process import *
from scipy.optimize import brentq

def make(seed):
    aluminum=seed==52
    nx=3 if aluminum else 2
    cell=32.2 if aluminum else 36.2
    block=41.78 if aluminum else 45.07
    R=4.92 if aluminum else 5.67
    cap=7.92 if aluminum else 9.02
    pitch=1.5 if aluminum else 1.75
    seat=8.13 if aluminum else 9.36
    clearance=4.15 if aluminum else 4.84
    standing=[23.8,30.6,14.5,17.7,26.9,20.9] if aluminum else [28.1,20.3,12.4,31.6]
    h=max(standing)+seat+block;lower=block+(.78 if aluminum else .96)
    c=Job('studs',seed,h,down=3.61,approach=.438,hold=.318,up=1.06,clearance=18)
    c.meta.update(nx=nx,cell=cell,Y=block,R=R,cap=cap,pitch=pitch,seat=seat,pilot=clearance,
                  shank=block-seat-.853,finish=lower-block,height=h,model='indent',aluminum=aluminum)
    # The press closes more slowly when the heads engage the billet.
    x=c.progress
    u=(1.32*x-.32*x*x)
    c.gap-=(h-lower)*u
    c.gap+=(c.top-lower)*c.unload
    n=len(standing)
    data=[]
    c.meta['layout']=[]
    sigma=151. if aluminum else 198.
    pressure=np.zeros((c.n,n))
    index=c.at(c.bottom)
    for i,exposed in enumerate(standing):
        x=cell*((i%nx)-(nx-1)*.5)
        z=cell*((i//nx)-.5)
        angle=c.u(-pi,pi)
        bite=c.u(.77,1.22)
        friction=c.u(.124,.191)
        c.meta['layout'].append(dict(x=x,z=z,angle=angle,stand=exposed,bite=bite,letter=i%3))
        push=(block+exposed+seat-c.gap).clip(0)
        head=(push-exposed).clip(0)
        turns=push/pitch
        # The inner surface experiences intermittent shearing. Resistance peaks
        # before each crest clears, then dips as a local patch slides.
        land=smooth(push/.31)
        contact=smooth((head+.11)/.63)*(push>exposed)
        bearing=np.pi*(cap**2-(R-.28)**2)
        entering=(min(exposed,3.14)+push).clip(0,30)
        tip=sigma*np.pi*((R-.29)**2-clearance**2)
        shear=2*np.pi*friction*(.162*sigma)*entering*R
        stick=np.zeros(c.n)
        seat_t=np.interp(block+exposed+seat,c.gap[index::-1],c.t[index::-1])
        c.event(seat_t,'seat',x,z,.54+c.u(.06,.35),width=2*cap,bolt=i)
        for j in range(int(turns.max())+1):
            phase=j+c.u(.12,.29)
            if phase>=turns.max():break
            t0=np.interp(phase,turns[:index+1],c.t[:index+1])
            force=c.u(.035,.166)*bite
            w=c.u(.035,.092)
            stick+=force*np.exp(-((turns-phase+.076)/(.1+w))**2)-force*1.23*np.exp(-((turns-phase)/w)**2)
            c.event(t0,'thread',x,z,force*(1.21-.021*j),tooth=j,bolt=i,turn=phase,span=w)
        load=(tip+shear)*land*(1+stick+.025*np.cos(2*pi*turns+.2*i))
        # Further draw-in requires radial flow against the partly
        # confined shoulder. Include the rising outer annulus and the
        # reduction of the exposed height of the cap.
        seal=smooth((head-4.07)/(seat-4.07))
        load+=bearing*sigma*contact*(.87+.20*smooth(head/4.6)+(.245 if aluminum else .184)*seal**1.32)
        # Rebound of the contact interface only. The solid retains the imprint.
        unload=clamp((c.gap-lower)/.133)*(c.t>c.release)
        load[index:]=load[index]*(1-unload[index:])
        push[index:]=push[index]-.133*unload[index:]
        head=(push-exposed).clip(0)
        c.F+=load;pressure[:,i]=load
        onset=np.interp(exposed,push[:index+1],c.t[:index+1])
        c.event(onset,'shoulder',x,z,c.u(.43,.78),bolt=i)
        # Pile-up profile. New material rises first at the shank and then at the
        # perimeter of the cap. An increasing fraction flows into the pilot.
        d=np.maximum.accumulate(push)
        p=np.maximum.accumulate(head)
        blend=smooth((push-exposed+2.5)/2.76)
        machined=np.pi*((R-.374)**2-clearance**2)*d
        rim=machined*.32
        volume=rim+np.pi*(cap**2-R**2)*p*.85
        # Integral of an annular Gaussian, normalized separately at each radius.
        width=1.05+.25*blend+.17*p+1.07*np.maximum.accumulate(seal)
        rad=R+.023+(cap-R+.36)*blend
        surface=rad*width*np.sqrt(pi)*.5+.5*width**2
        height=volume/(2*np.pi*surface)
        max_lip=seat+exposed-.854*d-.146*push-.14
        # Keep a material-specific direction of tool scoring.
        c.meta['layout'][-1]['lay']=c.u(-.032,.047)
        angle=angle-.037*turns-.17*np.cumsum(np.maximum(0,np.diff(stick,prepend=0)))*(1-unload)
        angle[index:]=angle[index]-.016*unload[index:]
        data.append(np.stack([push,angle,head,blend,rad,width,height,np.maximum(0,max_lip)],axis=-1))
    c.cue(c.contact,'螺栓接触')
    c.cue(c.t[np.argmax(np.sum(pressure>0,axis=1)==n)],'全部咬合')
    c.cue(c.t[np.argmax(c.gap<block+seat)],'螺帽压入')
    c.cue(c.bottom,'翻边成形');c.cue(c.release,'抬起压头')
    c.extra(shear=np.linalg.norm(np.diff(pressure,axis=0,prepend=pressure[:1]),axis=1),engaged=np.sum(pressure>0,axis=1))
    pack=np.stack(data,axis=1)
    assert np.min(block+np.array(standing)-pack[:,:,0]-c.meta['shank'])>.14
    assert np.min(c.meta['shank']-np.array(standing))>1.7
    c.push('bolts',pack.astype('f'))
    c.push('perBore',pressure.astype('f'))
    maxheight=np.max(block+np.array(standing)+seat-pack[:,:,0],axis=1)
    assert (maxheight-c.gap).max()<.0001
    c.finish(dict(peakPerBolt=pressure.max(0).tolist(),minCapClearance=float((c.gap-maxheight).min()),capFinalDepth=float(pack[-1,0,2])))
if __name__=='__main__':
    for seed in [52,74]:make(seed)
