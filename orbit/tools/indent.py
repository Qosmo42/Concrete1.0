"""Coined copper. Package the free surface, accumulated surface work and
unloading histories from polish/indent.cpp for direct 3D examination.
The upper pole of the steel ball uses a separate compliance law. A holding
magnet picks up the ball only at the end of a complete press.
"""
from indent_mesh import *
from bearing import reaction
from process import *
from scipy.interpolate import interp1d
import os

peakDepth=6.39
d=np.linspace(0.,.81,8193)
forceLaw=reaction(d)
def upper(F): return np.interp(F,forceLaw,d)

def table(a,v,x):
    if np.min(np.diff(a))<=0:raise AssertionError(('displacement',np.min(np.diff(a))))
    return interp1d(a,v,axis=0,assume_sorted=True)(np.clip(x,a[0],a[-1]))

def spring(a,surface):
    # Elastic unloading of the upper flattened cap, matched to the stiffness
    # of the circular contact at reversal. Recover a little of the lower
    # indentation as the bulk of the copper unloads.
    force=a[:,1].copy()
    force[-1]=0.
    start=upper(force[0])
    assert abs(force[0]-force.max())<.1
    area=R*start*(1.+.71*smooth(start/.517))
    k=2.*114200.*np.sqrt(area)
    elastic=min(start,1.435*force[0]/k)
    upperCoast=elastic*(1.-clamp(force/force[0])**(1/1.435))
    lowerCoast=a[0,0]-a[:,0]
    r=surface[-1,:topCount,0];y=surface[-1,:topCount,1]
    tangent=np.max(y+np.sqrt(np.maximum(0.,R**2-r*r)))
    lowerCoast[-1]=max(lowerCoast[-2]+.000002,tangent-(H+R-a[0,0]))
    travel=lowerCoast+upperCoast
    elasticReturn=np.cumsum(.5*np.diff(travel,prepend=0.)*(force+np.roll(force,1))*.001)
    return travel,np.stack([force/force[0],lowerCoast,upperCoast,elasticReturn],axis=1)

def branches(c):
    samples=65
    probes=np.linspace(0.,1.,samples)
    origin=np.zeros((samples,4));origin[:,0]=(1.-probes)**1.46
    fields=[origin]
    returns=[np.zeros((samples,len(ref),2))]
    travel=[0.]
    height=[0.]
    for i in range(1,28):
        a,b,_,_=rows('N','.'+str(i))
        ys=faces(b,a[:,0])
        h,s=spring(a,ys)
        height.append(h[-1])
        travel.append(a[0,0]+upper(a[0,1]))
        state=table(h,s,h[-1]*probes)
        fields.append(state)
        returns.append(table(h,ys-ys[:1],h[-1]*probes))
    c.push('setback',np.array(fields,dtype='f'))
    c.push('retreat',np.array(returns),True,.0000026)
    c.push('steps',np.array(travel,dtype='f'))
    c.push('rise',np.array(height,dtype='f'))
    print('elastic recovery at end, mm',fields[-1][-1].round(5),height[-1])

def soft(seed=26,which='M'):
    c=Job('bearing',seed,H+2*R,down=2.79,approach=.486,hold=.415,up=1.119,pause=.743,fps=240,clearance=21.2)
    a,b,p,e=rows(which)
    check=verify(a,p)
    at=int(a[:,0].argmax())
    surface=faces(b,a[:,0],p,e)
    elasticLift,recoil=spring(a[at:],surface[at:])
    k=a[at]
    assert abs(k[0]-peakDepth)<.000001
    force=np.maximum(0.,a[:at+1,1])
    cap=upper(force)
    stroke=a[:at+1,0]+cap
    plateau=stroke[-1]
    coast=28/c.fps
    t0=c.release+coast
    # Controlled slow unloading up to the end of the elastic branch.
    # The remaining faster stroke is free travel with the ball attached.
    squeeze=plateau*c.progress
    t=linear_ramp((c.t-c.release)/coast,.189)
    t[c.t>=t0-1.e-7]=1.
    undo=elasticLift[-1]*t
    free=linear_ramp((c.t-t0)/(c.home-t0),.165)
    forward=table(stroke,np.c_[force,a[:at+1,0],cap],squeeze)
    contact=forward[:,0]
    back=table(elasticLift,recoil,undo)
    c.F=np.maximum(0.,contact*back[:,0])
    lift=(c.top-c.h+plateau-elasticLift[-1])*free
    sink=forward[:,1]-back[:,1]
    crown=forward[:,2]-back[:,2]
    ball=H+R-sink+lift
    c.gap[~c.down]=(ball+R-crown)[~c.down]
    # Combine chronological key indices with the separate unloading branch.
    ids=table(stroke,np.arange(at+1),squeeze)+table(elasticLift,np.arange(len(elasticLift)),undo)
    ids=np.clip(ids,0,len(a)-1)
    profiles=table(np.arange(len(a)),surface,ids)
    r=profiles[:,:topCount,0]
    local=profiles[:,:topCount,1]
    arc=ball[:,None]-np.sqrt(np.maximum(0.,R*R-r*r))
    interference=np.max(local-arc)
    # Remove sub-micron penalty compliance and any sampling overshoot.
    local[:]=np.minimum(local,arc)
    assert interference<.017,interference
    metrology=table(np.arange(len(a)),a,ids)
    c.meta.update(height=c.h,padHeight=H,padRadius=outer,die=21.47,radius=R,
                  maxDepth=peakDepth,hard=False,magnet=t0,topCount=topCount,
                  switchOn=c.bottom+.104,model='copper')
    c.push('padRest',ref.astype('f'))
    profiles[:,:,:2]-=ref
    c.push('profile',profiles,True,[.0001,.0002,.000035,.045,.004])
    c.push('sphere',np.c_[ball,crown].astype('f'))
    branches(c)
    c.extra(depth=sink,land=metrology[:,11]**2*pi,upset=metrology[:,13],
            head=crown,ball=ball,plastic=metrology[:,4]*.001,slip=metrology[:,5]*.001,
            pressure=metrology[:,14],rebound=back[:,3])
    c.cue(c.contact,'球顶接触')
    c.cue(c.reached(.119),'铜面屈服')
    c.cue(c.reached(.531),'侧壁鼓出')
    c.cue(c.bottom,'到底保压')
    c.cue(c.release,'卸载回弹')
    c.cue(t0,'磁吸提球')
    c.cue(c.home,'残余压痕')
    c.event(c.meta['switchOn'],'solenoid',9.2,-12.8)
    c.event(t0,'clear',0.,.48)
    # The sound model has separate contributions from the two interfaces.
    # Export work, area and the radius at which each increment is released.
    r0=space(b.shape[1]-1,b.shape[2]-1)[0]
    ends=.5*(r0[1:]+r0[:-1])
    area=pi*np.diff(np.r_[0.,ends,r0[-1]]**2)
    friction=np.abs(p[:,:,:,1]*p[:,:,:,2])*area[None,:,None]*.001
    clock=np.interp(a[:at+1,0]+cap,squeeze[c.t<=c.bottom],c.t[c.t<=c.bottom])
    active=(c.t>c.release-1.e-7)&(c.t<=t0+1.e-7)
    ts=np.r_[clock,np.interp(elasticLift[1:],undo[active],c.t[active])]
    ts[0]=c.contact
    np.savez(c.folder/'slip.npz',friction=friction,depth=a[:,0],plastic=np.diff(a[:,4],prepend=0)*.001,
             radius=b[:,:,[b.shape[2]-1,0],0],force=a[:,1],ts=ts)
    check.update(upperMaximumMM=cap[-1],maxFlexMM=elasticLift[-1],maxPressureMPa=k[14],
                 unloadedDepthMM=H-surface[-1,0,1],edgeAfterMM=surface[-1,topCount-1,1]-H,
                 afterBulgeMM=a[-1,13],maxCorrectionMM=interference,mesh=b.shape[1:3],
                 forceAtMagnet=float(c.F[np.searchsorted(c.t,t0)]))
    assert check['forceAtMagnet']<1.e-6 and np.min(np.diff(c.gap[c.t>c.bottom]))>-.000001,check
    print(check)
    c.finish(check)
if __name__=='__main__':soft(which=os.getenv('GRID','M'))
