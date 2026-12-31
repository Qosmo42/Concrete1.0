"""Spatially fixed pigment rubbed onto the bed and the rotating tool sleeve.
The closest actual material point trajectories carry the slip and colour."""
from pastel_light import *
from numba import njit
from scipy.ndimage import gaussian_filter
@njit(cache=True)
def print_area(points,line,faces,tones,dye,nx,ny,cyclic):
    amount=np.zeros((ny,nx),np.float32)
    tint=np.zeros((ny,nx,3),np.float32)
    first=np.zeros((ny,nx,3),np.float32)
    times=np.zeros((ny,nx,3),np.float32)
    times[:,:,0]=1.
    for s in range(1,len(points)):
        t=line[s]
        p=points[s]
        for tri in faces:
            i,j,k=tri
            ax,ay,az,aa=p[i]
            bx,by,bz,bb=p[j]
            cx,cy,cz,cc=p[k]
            if min(az,bz,cz)>.243 or max(aa,bb,cc)<=.00023:continue
            if cyclic:
                if bx-ax>nx*.5:bx-=nx
                if bx-ax<-nx*.5:bx+=nx
                if cx-ax>nx*.5:cx-=nx
                if cx-ax<-nx*.5:cx+=nx
            lo=int(np.floor(min(ax,bx,cx)));hi=int(np.floor(max(ax,bx,cx)))
            down=max(0,int(np.floor(min(ay,by,cy))));up=min(ny-1,int(np.floor(max(ay,by,cy))))
            if not cyclic:lo=max(0,lo);hi=min(nx-1,hi)
            if lo>hi or down>up:continue
            ux=bx-ax;uy=by-ay;vx=cx-ax;vy=cy-ay
            den=ux*vy-uy*vx
            if abs(den)<1.e-7:continue
            for row in range(down,up+1):
                y=row+.5-ay
                for col in range(lo,hi+1):
                    x=col+.5-ax
                    u=(x*vy-y*vx)/den
                    v=(y*ux-x*uy)/den
                    if u<0. or v<0. or u+v>1.:continue
                    d=max(0.,az+u*(bz-az)+v*(cz-az))
                    if d>.241:continue
                    delta=(aa+u*(bb-aa)+v*(cc-aa))*max(0.,1.-d/.242)**2
                    if delta<.00026:continue
                    q=col%nx
                    prev=amount[row,q]
                    amount[row,q]+=delta
                    times[row,q,0]=min(times[row,q,0],t)
                    times[row,q,1]+=t*delta
                    times[row,q,2]=max(times[row,q,2],t)
                    for l in range(3):
                        if prev<=0.:first[row,q,l]=tones[dye[i],l]
                        tint[row,q,l]+=tones[dye[i],l]*delta
    return amount,tint,first,times
def sheet(result,opacity,radius):
    a,tint,first,clock=result
    def blur(w):return gaussian_filter(w,tuple([radius,radius]+([0] if w.ndim>2 else [])))
    weight=blur(a)
    live=weight>.00041
    rgba=np.zeros((*a.shape,12),'f')
    for j in range(3):
        rgba[:,:,j]=np.sqrt(clamp(blur(first[:,:,j]*a)/np.maximum(weight,1.e-7)))
        rgba[:,:,j+4]=np.sqrt(clamp(blur(tint[:,:,j])/np.maximum(weight,1.e-7)))
    rgba[:,:,3]=1.-np.exp(-opacity*weight)
    rgba[:,:,7]=np.clip(1.-np.exp(-1.84*weight),0,1.)
    rgba[:,:,8]=blur(clock[:,:,0]*a)/np.maximum(weight,1.e-7)
    rgba[:,:,9]=blur(clock[:,:,1])/np.maximum(weight,1.e-7)
    rgba[:,:,10]=blur(clock[:,:,2]*a)/np.maximum(weight,1.e-7)
    rgba[:,:,11]=np.clip(weight*.249,0,1.)
    rgba[~live]=0.
    print('area pixels',np.count_nonzero(live),'weight',round(weight.sum(),1),'max',round(np.max(weight),2))
    return np.rint(255.*clamp(np.concatenate(np.split(rgba,3,axis=2),axis=1))).astype('u1')
def deposit(c,d,r,faces,a):
    ids=np.minimum(d['end'],np.arange(len(a))*d['sample']+d['begin'])
    head=d.get('angle',np.zeros(c.n))[ids]
    g=c.gap[ids,None]
    t=c.t[ids]/c.t[-1]
    v=a.reshape(len(a),len(r),4)
    F=index(d,faces)
    dye=r[:,4].astype('i')
    x,y,z,flow=(v[:,:,i]for i in range(4))
    plane=1024
    scale=plane/236.
    slip=np.hypot(np.diff(x,axis=0,prepend=x[:1]),np.diff(z,axis=0,prepend=z[:1]))
    alpha=(1.-np.exp(-2.63*flow))*(.024+.37*np.minimum(slip,2.4))
    bed=np.stack([x*scale+.5*plane,z*scale+.5*plane,y,alpha],-1).astype('f')
    c.push('bed',sheet(print_area(bed,t,F,palette,dye,plane,plane,False),.683,.87))
    # Die-local azimuth is not a screen UV. The mark stays with the rotor
    # even after the original piece has detached from the steel.
    width=2048;height=140;R=d['rad']
    theta=np.arctan2(x,z)-head[:,None]
    gap=np.hypot(x,z)-R
    height0=y-g
    delta=np.diff(theta,axis=0,prepend=theta[:1])
    travel=np.hypot(np.diff(height0,axis=0,prepend=height0[:1]),np.sin(delta)*R)
    alpha=(1.-np.exp(-2.13*flow))*(.047+.542*np.minimum(travel,2.21))
    barrel=np.stack([np.mod(theta/2/pi+.5,1.)*width,height0/21.63*height,gap,alpha],-1).astype('f')
    c.push('rim',sheet(print_area(barrel,t,F,palette,dye,width,height,True),.791,.918))
    radii=np.zeros_like(x)
    latest=np.zeros(x.shape[1])
    pos=np.hypot(x,z)
    for i in range(1,len(ids)):
        used=(y[i]>g[i]-.121)&(pos[i]<R)
        latest[used]=pos[i,used]
        radii[i]=latest
    c.push('grain',radii,True,[.002])
