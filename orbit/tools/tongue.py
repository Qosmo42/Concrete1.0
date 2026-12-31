"""One-way contact of the scored tongue with the collapsing foot.
The tongue is cut out of the lid except at the short bridge. As the
remaining space disappears its hinge rolls back into the scored hole.
All distances are in the same millimetres as the solver.
"""
import numpy as np
def unit(v):
    return v/np.linalg.norm(v,axis=-1,keepdims=True)

def seam(r,foot=False):
    n=r.shape[1]//4
    o=r.mean(axis=1,dtype=float)
    x=unit(r[:,n]-r[:,3*n])
    y=unit(np.cross(unit(r[:,0]-r[:,2*n]),x))
    z=np.cross(x,y)
    if foot:o[:,1]=np.maximum(o[:,1],.62+25.28*np.hypot(y[:,0],y[:,2]))
    return o[:,None,:],np.stack([x,y,z],axis=1)

def aperture():
    u=np.linspace(0,1,25)[:,None]
    B=np.concatenate([(1-u)**3,3*(1-u)**2*u,3*(1-u)*u*u,u**3],axis=1)
    a=B@[[0,3.77],[4.31,3.77],[9.35,7.77],[9.35,12.91]]
    b=B@[[9.35,12.91],[9.35,18.09],[4.43,19.13],[0,19.13]]
    rim=np.r_[a,b[1:]]
    # Include the spine and inner points since the dome is convex upwards.
    x,z=rim.T
    return .955*np.r_[x,x*.5,x*0,-x*.5,-x],.955*np.tile(z,5)-3.768

def hinge(p,dome):
    base,b=seam(p[:,0,:,:3],True)
    lid,l=seam(p[:,-1,:,:3])
    n=len(p)
    x,z=aperture()
    q=np.empty((n,len(x),3))
    q[:,:,0]=x
    def clearance(angle):
        c,s=np.cos(angle[:,None]),np.sin(angle[:,None])
        q[:,:,1]=-1.752-.244*c-s*z
        q[:,:,2]=3.862-.244*s+c*z
        v=q@l+lid
        f=(v-base)@b.transpose(0,2,1)
        r=np.hypot(f[:,:,0],f[:,:,2])
        ceiling=np.where(r<23.83,1.03+(6.36-dome[:,None])*(1-(r/23.83)**2),
                   np.where(r<26.15,.99-.2*np.minimum(r-23.83,1.9),-.52))
        return np.minimum(v[:,:,1]-.65,f[:,:,1]-ceiling).min(axis=1)
    lo=np.zeros(n)
    hi=np.full(n,1.231)
    good=clearance(hi)>.48
    for _ in range(14):
        mid=(lo+hi)*.5
        free=clearance(mid)>.48
        lo,hi=np.where(free,mid,lo),np.where(free,hi,mid)
    angle=np.where(good,1.231,lo)
    # Permanent hinge set plus a very short elastic return on unloading.
    angle=np.minimum.accumulate(angle)*.941+.059*angle
    angle=np.minimum(angle,np.minimum.accumulate(angle)+.024)
    margin=clearance(angle)
    print('hinge deg',round(float(np.rad2deg(angle.min())),3),'minimum clearance',round(float(margin.min()),4),'at',np.argmin(margin))
    return angle.astype('<f')
