"""Axisymmetric copper meshes and metrology on the actual boundary."""
from archive import *
from scipy.interpolate import PchipInterpolator
out=BAKE/'bearing'/'26'
R,H,outer=12.7,15.61,20.43
def rows(profile,suffix=''):
    f=out/('grid-'+profile+'.bin'+suffix)
    a,b=np.fromfile(f,'i',count=2)
    f0=18
    f1=f0+2*(a+1)*(b+1)
    f2=f1+8*(a+1)
    f3=f2+4*a*b
    blob=np.memmap(f,dtype='d',offset=8,mode='r').reshape(-1,f3)
    return blob[:,:f0],blob[:,f0:f1].reshape(-1,a+1,b+1,2),blob[:,f1:f2].reshape(-1,a+1,2,4),blob[:,f2:].reshape(-1,a,b,4)
def metrics(which):
    data,mesh,anchors,strain=rows(which)
    k=np.argmax(data[:,0]);load=data[k];after=data[-1]
    top=mesh[-1,:,-1]
    print(which,mesh.shape[:3],np.round([load[0],.001*load[1],load[8],load[11],load[12],load[13],load[14]],5),
          'recovery, edge, side, dV%, W, eq',np.round([top[0,1]-H+load[0],top[:,1].max()-H,
          np.ptp(mesh[-1,-1,:,0]),(after[7]/data[0,7]-1.)*100,.001*after[3],np.max(abs(data[:,1]-data[:,2]))],6),flush=True)
def verify(data,anchors):
    n=data[:,0].argmax()
    f=data[:,1]
    dV=data[:,7]/(np.pi*outer*outer*H)-1
    err=abs(f-data[:,2])
    pressure=anchors[:,:,:,0]
    shear=np.abs(anchors[:,:,:,1])
    excessive=shear-pressure*np.array([.089,.23])[None,None,:]
    work=data[-1,3]
    balance=work-data[-1,4:7].sum()
    result=dict(maxDifferenceN=float(err.max()),peakN=float(f[n]),
                lastLoadN=float(f[-1]),inputJ=float(work*.001),
                maximumSlipOffContactMPa=float(shear[anchors[:,:,:,3]>0.].max()),
                maximumFrictionExcessMPa=float(excessive.max()),
                relativeEnergyError=float(balance/work),
                minDeterminant=float(data[:,10].min()),residualVolumeError=float(dV[-1]))
    assert err.max()<.03 and abs(balance)<.001*work and abs(f[-1])<.022,result
    assert result['maximumSlipOffContactMPa']<1.e-6 and excessive.max()<1.e-6,result
    assert abs(dV[-1])<.00002 and data[:,10].min()>.8,result
    return result

def space(nr,nz):
    r=np.linspace(0,1,nr+1);y=np.linspace(1,0,nz+1)
    return outer*(.64*r+.36*r*r),H*(1.-.42*y-.58*y*y)

# Dense sampling in the original material domain retains scratches on the
# same patch of copper as the lathe marks spread and curve. Machined edge
# radii are added in that domain, carried through the local deformation.
topCount,sideCount,footCount,bands=286,104,69,12
lip,toe=.26,.31
def arc(top):
    a=np.linspace(0.,np.pi*.5,bands+2)[1:-1]
    w=lip if top else toe
    dr=w*(1.-np.sin(a));dy=w*(1.-np.cos(a))
    return np.c_[outer-dr,H-dy] if top else np.c_[outer-dr,dy][::-1]
top=np.linspace(0.,outer-lip,topCount)
side=np.linspace(H-lip,toe,sideCount)
foot=np.linspace(outer-toe,0.,footCount)
ref=np.vstack([np.c_[top,top*0+H],arc(True),np.c_[side*0+outer,side],arc(False),np.c_[foot,foot*0]])

def corner(mesh,r,y,upper):
    j,i=(-1,-2) if upper else (0,1)
    c=mesh[:,-1:,j]
    a=(c-mesh[:,-2:-1,j])/(r[-1]-r[-2])
    b=(c-mesh[:,-1:,i])/(y[j]-y[i])
    vec=arc(upper)-np.array([outer,y[j]])
    return c+a*vec[None,:,:1]+b*vec[None,:,1:]

def faces(mesh,sink,anchors=None,strain=None):
    nf,nr,nz,_=mesh.shape
    r,y=space(nr-1,nz-1)
    def interp(x,a,t):
        return PchipInterpolator(x,a,axis=1,extrapolate=False)(t)
    def edges(a,b,c):
        f=np.linspace(0.,1.,bands+2)[1:-1][None,:,None]
        return np.concatenate((a,a[:,-1:]*(1-f)+b[:,:1]*f,b,b[:,-1:]*(1.-f)+c[:,:1]*f,c),axis=1)
    tips=interp(r,mesh[:,:,-1],top)
    # A direct cubic in height can overshoot in the last compressed cell.
    # Near the footprint, interpolate clearance from the spherical obstacle
    # at the same material coordinate. Never smooth across its silhouette.
    rt=mesh[:,:,-1,0]
    rr=tips[:,:,0]
    def contact_height(rr):return (H+R-sink[:,None])-np.sqrt(np.maximum(.25,R*R-rr*rr))
    residual=interp(r,mesh[:,:,-1,1]-contact_height(rt),top)
    roll=np.clip((rr-10.48)/.89,0.,1.)
    blend=(1-roll*roll*(3-2*roll))*np.clip((sink[:,None]-.006)*1.3,0.,1.)
    blend=np.maximum(blend,1.-np.clip((np.abs(residual)-.011)/.037,0.,1.))
    tips[:,:,1]+=blend*np.clip(sink[:,None]*400.,0.,1.)*(contact_height(rr)+residual-tips[:,:,1])
    wall=interp(y,mesh[:,-1,:],side)
    bottom=interp(r,mesh[:,:,0],foot)
    # With both contact sets open the exact solution has a rigid vertical
    # null mode. Seat this stress-free state back on the table.
    out=np.concatenate((tips,corner(mesh,r,y,True),wall,corner(mesh,r,y,False),bottom),axis=1)
    out[:,:,1]-=mesh[:,:,0,1].min(1)[:,None]
    out[:,:,1]=np.maximum(out[:,:,1],0.)
    assert np.min(np.diff(out[:,:topCount,0],axis=1))>.013
    if anchors is None:return out
    shear=anchors[:,:,:,1]
    slip=anchors[:,:,:,2]
    history=np.maximum.accumulate(anchors[:,:,:,0],axis=0)
    # Pressure, accumulated rubbing energy per unit reference surface.
    damage=np.stack([history,np.cumsum(np.abs(shear*slip),axis=0)],axis=3)
    wear=edges(interp(r,damage[:,:,0],top),np.zeros((nf,sideCount,2)),interp(r,damage[:,:,1],foot))
    def gauss(t,p,a,b):
        # Evaluate the high/low Gauss rows near each free surface.
        x0=t[:-1]+(.5-.5/np.sqrt(3.))*np.diff(t)
        x1=t[:-1]+(.5+.5/np.sqrt(3.))*np.diff(t)
        x=np.stack((x0,x1),axis=-1).ravel()
        values=p[:,:,[a,b]].reshape(nf,-1)
        def sample(t):return interp(x,values,np.clip(t,x[0],x[-1]))[:,:,None]
        return sample
    ep=edges(gauss(r,strain[:,:,-1],2,3)(top),gauss(y,strain[:,-1,:],1,3)(side),
             gauss(r,strain[:,:,0],0,1)(foot))
    return np.concatenate((out,ep,wear),axis=2)

if __name__=='__main__':
    for which in sys.argv[1:]:metrics(which)
