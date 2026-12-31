"""Sample and constrain postfracture clearance in the steel containment ring.
For this take all pieces stay inside, therefore the entire inner edge can
be tested as a cylinder. A circumscribed cylinder bounds the bolt heads.
Work with the unshrunk render triangles plus arbitrary subframe samples."""
from unpack import *
from numba import njit,prange
from scipy.ndimage import gaussian_filter1d
import os

@njit(cache=True)
def closest(vertices,offs,n,pose,delta,height,die,ring,wall,bolts):
    px,py,pz,x,y,z,w=pose
    px+=delta[0];py+=delta[1];pz+=delta[2]
    q=2./(x*x+y*y+z*z+w*w)
    d=x*q;e=y*q;f=z*q
    ax,ay,az=1.-e*y-f*z,d*y-f*w,d*z+e*w
    bx,by,bz=d*y+f*w,1.-d*x-f*z,e*z-d*w
    cx,cy,cz=d*z-e*w,e*z+d*w,1.-d*x-e*y
    m=0.;dx=0.;dy=0.;dz=0.;source=0
    for j in range(offs,offs+n):
        a=vertices[j,0];b=vertices[j,1];c=vertices[j,2]
        X=ax*a+ay*b+az*c+px
        Y=bx*a+by*b+bz*c+py
        Z=cx*a+cy*b+cz*c+pz
        if -Y>m:m=-Y;dx=0.;dy=1.;dz=0.;source=1
        r2=X*X+Z*Z
        if Y>height+m:
            if r2<(die-m)**2:
                r=np.sqrt(r2)
                if die-r<Y-height and r>.001:m=die-r;dx=X/r;dy=0.;dz=Z/r
                else:m=Y-height;dx=0.;dy=-1.;dz=0.
                source=2
            if Y>height+11.32+m and Y<height+18.32-m and r2<(31.-m)**2:
                r=np.sqrt(r2)
                if 31.-r<min(Y-height-11.32,height+18.32-Y) and r>.001:m=31.-r;dx=X/r;dy=0.;dz=Z/r
                elif Y>height+14.82:m=height+18.32-Y;dx=0.;dy=1.;dz=0.
                else:m=Y-height-11.32;dx=0.;dy=-1.;dz=0.
                source=3
            if Y>height+16.32+m and r2<(25.-m)**2:
                r=np.sqrt(r2)
                if 25.-r<Y-height-16.32 and r>.001:m=25.-r;dx=X/r;dy=0.;dz=Z/r
                else:m=Y-height-16.32;dx=0.;dy=-1.;dz=0.
                source=3
            if Y>height+38.32+m and r2<(40.-m)**2:
                r=np.sqrt(r2)
                if 40.-r<Y-height-38.32 and r>.001:m=40.-r;dx=X/r;dy=0.;dz=Z/r
                else:m=Y-height-38.32;dx=0.;dy=-1.;dz=0.
                source=3
            if Y>height+45.77+m and r2<93.**2:
                m=Y-height-45.77;dx=0.;dy=-1.;dz=0.;source=3
        if r2<=(ring+m)**2 or Y>wall+1.45:continue
        # The inner ring is faceted at the draw resolution, allowing
        # a further 0.009 mm of sagitta at a radius of 68 mm.
        r=np.sqrt(r2)
        if r<ring+7.44-m and Y<wall+.04-m:
            if wall+.04-Y<r-ring:m=wall+.04-Y;dx=0.;dy=1.;dz=0.
            else:m=r-ring;dx=-X/r;dy=0.;dz=-Z/r
            source=4
        if r>ring+4.46 and Y<wall+1.216-m:
            for j1 in range(len(bolts)):
                ux=X-bolts[j1,0];uz=Z-bolts[j1,1]
                h=np.sqrt(ux*ux+uz*uz)
                if h>1.438-m:continue
                if 1.438-h>wall+1.216-Y or h<1.e-6:m=wall+1.216-Y;dx=0.;dy=1.;dz=0.
                else:m=1.438-h;dx=ux/h;dy=0.;dz=uz/h
                source=5
    return m,dx,dy,dz,source

@njit(cache=True,parallel=True)
def clearance(points,bodies,gaps,motion,first,die,ring,wall,bolts,shift,stats,parts,skin):
    n=len(gaps)
    for j in prange(len(bodies)):
        b,offset,count=bodies[j]
        for k in range(first,n):
            i=min(k+1,n-1)
            cur=motion[k,b];nxt=motion[i,b]
            same=True
            for h in range(7):
                if cur[h]!=nxt[h]:same=False
            # Once the rigid contact has come to rest only the lowest
            # possible height of the returning die has to be checked.
            if same and k>first and k<n-1:
                still=True
                for h in range(7):
                    if cur[h]!=motion[k-1,b,h]:still=False
                if still and cur[1]+15.<min(gaps[k],gaps[i]):
                    shift[k,b]=shift[k-1,b]
                    stats[k,b]=stats[k-1,b]
                    continue
            for s in range(parts if not same else 1):
                f=s/parts
                pose=cur+f*(nxt-cur)
                gap=gaps[k]*(1-f)+gaps[i]*f
                target=shift[k,b]+f*(shift[i,b]-shift[k,b])
                old=target.copy()
                best=1e6
                for step in range(15):
                    m,dx,dy,dz,src=closest(points,offset,count,pose,target,gap,die,ring,wall,bolts)
                    if step==0:stats[k,b,src]=max(stats[k,b,src],m)
                    if skin<0 or m<.000012:break
                    if m>=best:break
                    best=m
                    target[0]+=(m+skin)*dx
                    target[1]+=(m+skin)*dy
                    target[2]+=(m+skin)*dz
                if skin>=0 and k>first:
                    shift[k,b]+=target-old
                    if s:shift[i,b]+=target-old

def rows(parts,divisions):
    pts=[];ranges=[];m=0
    for i,tri in enumerate(parts):
        v=tri.reshape(-1,3)
        q=[v]
        if divisions>0:
            for k in [0,1,2]:
                p=tri[:,k]
                delta=tri[:,(k+1)%3]-p
                length=np.linalg.norm(delta,axis=1)
                for d in range(1,1+divisions):
                    select=length>.491*2**d
                    if select.any():
                        for s in range(1,2**d,2):q.append(p[select]+delta[select]*(s/2**d))
        v=np.unique(np.round(np.vstack(q),6),axis=0)
        pts.append(v);ranges.append([i,m,len(v)]);m+=len(v)
    return np.vstack(pts),np.array(ranges,'i')
def project(parts,motion,gap,m,k,levels=(1,3,7),adjust=True,density=1):
    points,slices=rows(parts,density)
    a=.378+np.arange(8)*np.pi/4
    bolts=(m['rim']+5.9)*np.c_[np.sin(a),np.cos(a)]
    shift=np.zeros_like(motion[:,:,:3],dtype='d')
    for pos,samples in enumerate(levels):
        if pos==1 and adjust:shift=gaussian_filter1d(shift,1.067,axis=0)
        stats=np.zeros((*shift.shape[:2],6))
        # A small projection margin is applied to the resolver only.
        margin=.016 if adjust else 0.
        clearance(points,slices,gap.astype('d'),motion.astype('d'),k,m['die'],m['rim']-.0095-margin,m['wall']+margin,bolts,shift,stats,samples,.0031 if adjust else -1.)
        idx=np.unravel_index(np.argmax(stats),stats.shape)
        print('probe',samples,'pose/body/fixture',idx,'max depth mm tray, die, socket, ring, bolts',stats[:,:,1:].max((0,1)).round(6),
              'largest shift',round(np.linalg.norm(shift,axis=2).max(),5),flush=True)
    shift[:k+1]=0.
    return shift
def correct(w):
    c=w.w;k=c.at(c.meta['start'])
    v=[a.reshape(-1,3,3).astype('f') for a in w.vertex]
    w.motion[:,:,:3]+=project(v,w.motion,c.gap,c.meta,k,levels=(1,3,7,13,19),density=3)
if __name__=='__main__':
    m,d=unpack('bearing-52')
    k=np.argmin(abs(d['clock'][:,0]-m['start']))
    parts=[d['vertices'][a:a+n].reshape(-1,3,3)for b,a,n in d['bodies'].astype('i')]
    project(parts,d['motion'],d['clock'][:,1],m,k,(int(os.getenv('RATE',13)),),False,int(os.getenv('DENSITY',3)))
