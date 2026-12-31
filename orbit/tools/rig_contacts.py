"""Position-level correction for contacts with the machine.

Work in machine coordinates on the actual visible triangle vertices, adding
midpoints for long edges. The impulses already come from the ambient rigid
solve. Corrections solve the residual left by its hull tolerances, and do not
add velocities when a face separates. Includes the bevel and lower deck.
"""
from unpack import *
import os
from numba import njit,prange
from scipy.ndimage import gaussian_filter1d

@njit(cache=True)
def rising(x,y,z,r,h,d,x0,y0,z0):
    # Each disk and its narrower base are treated as a single terraced
    # solid. This also handles a vertex on the boundary of two disks.
    if h<=y+d:return d,x0,y0,z0
    rho2=x*x+z*z
    if rho2>=(r-d)*(r-d):return d,x0,y0,z0
    rho=np.sqrt(rho2)
    up=h-y
    if rho<.001 or up<r-rho:return up,0.,1.,0.
    return r-rho,x/rho,0.,z/rho

@njit(cache=True)
def rect(x,y,z,l,h,w,d,x0,y0,z0):
    if h-y<d or l-abs(x)<d or w-abs(z)<d:return d,x0,y0,z0
    a=l-abs(x);b=w-abs(z)
    if min(a,b)>h-y:return h-y,0.,1.,0.
    if a<b:return a,np.copysign(1.,x),0.,0.
    return b,0.,0.,np.copysign(1.,z)

@njit(cache=True)
def search(pts,pose,gap,rhead,off,tall):
    d=0.;x0=0.;y0=0.;z0=0.
    for i in range(len(pts)):
        x=pts[i,0]+pose[0]
        y=pts[i,1]+pose[1]
        z=pts[i,2]+pose[2]
        if y< -178.:continue
        if y<0.:
            if y< -61.25:
                # All three steps below the turned anvil.
                d,x0,y0,z0=rect(x,y,z+12,456.,-61.25,230.,d,x0,y0,z0)
                d,x0,y0,z0=rect(x,y,z+12,463.5,-65.,235.5,d,x0,y0,z0)
                d,x0,y0,z0=rect(x,y,z+19,475.,-79.,252.5,d,x0,y0,z0)
            if x*x+z*z<44200.:
                d,x0,y0,z0=rising(x,y,z,193.,0.,d,x0,y0,z0)
                d,x0,y0,z0=rising(x,y,z,193.43,-.083,d,x0,y0,z0)
                d,x0,y0,z0=rising(x,y,z,194.13,-.30,d,x0,y0,z0)
                d,x0,y0,z0=rising(x,y,z,194.65,-.715,d,x0,y0,z0)
                d,x0,y0,z0=rising(x,y,z,195.,-1.28,d,x0,y0,z0)
                d,x0,y0,z0=rising(x,y,z,195.51,-7.44,d,x0,y0,z0)
                d,x0,y0,z0=rising(x,y,z,195.59,-27.24,d,x0,y0,z0)
                d,x0,y0,z0=rising(x,y,z,201.,-38.5,d,x0,y0,z0)
                d,x0,y0,z0=rising(x,y,z,209.,-49.,d,x0,y0,z0)
        if y>gap:
            d,x0,inv,z0=rising(x-off,-y,z,rhead,-gap,d,x0,-y0,z0)
            y0=-inv
            if tall and y>gap+tall+26.:
                lift=tall-24.
                stem=min(47.,max(25.,rhead*.69))
                d,x0,inv,z0=rising(x-off,-y,z,stem+15.,-gap-lift-50.5,d,x0,-y0,z0)
                y0=-inv
                cap=max(rhead+3.,93.)
                d,x0,inv,z0=rising(x-off,-y,z,cap,-gap-lift-57.95,d,x0,-y0,z0)
                d,x0,inv,z0=rising(x-off,-y,z,cap+1.87,-gap-lift-68.5,d,x0,inv,z0)
                d,x0,inv,z0=rising(x-off,-y,z,cap+3.1,-gap-lift-107.9,d,x0,inv,z0)
                y0=-inv
        if abs(x)>208.:
            nx=abs(x)
            k=np.copysign(1.,x)
            if nx<331.:
                d,dx,y0,z0=rising(nx-269.,y,z+42.,38.,555.,d,k*x0,y0,z0)
                d,dx,y0,z0=rising(nx-269.,y,z+42.,56.,-5.,d,dx,y0,z0)
                d,dx,y0,z0=rising(nx-269.,y,z+42.,60.,-44.,d,dx,y0,z0)
                x0=dx*k
            if nx>273. and z< -111.:
                d,dx,y0,z0=rect(nx-333.,y,z+190.,47.5,610.,73.5,d,x0*k,y0,z0)
                d,dx,y0,z0=rect(nx-333.,y,z+118.,58.,610.,6.5,d,dx,y0,z0)
                x0=k*dx
            if y< -49. and nx>282.:
                d,dx,y0,z0=rising(nx-297.,y,abs(z)-169.,13.,-49.64,d,x0*k,y0,z0*np.copysign(1.,z))
                z0*=np.copysign(1.,z)
                d,dx,y0,z0=rect(nx-381.,y,z,25.,-54.,151.5,d,dx,y0,z0)
                d,dx,y0,z0=rect(nx-381.,y,z,13.5,-50.,125.,d,dx,y0,z0)
                x0=k*dx
    return d,x0,y0,z0

@njit(cache=True,parallel=True)
def project(points,ranges,life,poses,gap,radius,off,start,tall,stride,shift,skin,stats):
    n=len(gap)
    for j in prange(len(ranges)):
        b,h,m=ranges[j]
        pts=np.empty((m,3))
        last=int(life[b,1])
        for k in range(max(start,int(life[b,0])),last):
            for tick in range(stride):
                k1=min(last-1,k+1)
                a=poses[k,b];t=poses[k1,b];u=tick/stride
                v=a+(t-a)*u
                px,py,pz,x,y,z,w=v
                q=2./(x*x+y*y+z*z+w*w)
                d=x*q;e=y*q;f=z*q
                ax,ay,az=1.-e*y-f*z,d*y-f*w,d*z+e*w
                bx,by,bz=d*y+f*w,1.-d*x-f*z,e*z-d*w
                cx,cy,cz=d*z-e*w,e*z+d*w,1.-d*x-e*y
                level=gap[k]*(1-u)+gap[k1]*u
                for i in range(m):
                    p=points[h+i,0];r=points[h+i,1];s=points[h+i,2]
                    pts[i,0]=ax*p+ay*r+az*s+px
                    pts[i,1]=bx*p+by*r+bz*s+py
                    pts[i,2]=cx*p+cy*r+cz*s+pz
                target=shift[k,b]+(shift[k1,b]-shift[k,b])*u
                original=target.copy()
                best=1e9
                bestP=target.copy()
                arm=32
                for step in range(arm):
                    delta,a1,a2,a3=search(pts,target,level,radius,off,tall)
                    if step==0:stats[k,b,0]=max(stats[k,b,0],delta)
                    if delta<best:best=delta;bestP[:]=target
                    if best<.0001:break
                    target[0]+=(delta+skin)*a1
                    target[1]+=(delta+skin)*a2
                    target[2]+=(delta+skin)*a3
                stats[k,b,1]=max(stats[k,b,1],best)
                move=bestP-original
                shift[k,b]+=move
                if tick and k1!=k:shift[k1,b]+=move

def solve(m,d,base=None,density=1,passes=(1,1,2,3)):
    motion=d['motion'].astype('d')
    if base is None:base=np.zeros_like(motion[:,:,:3])
    shift=base.copy()
    n=len(motion)
    vertices=[];rows=[];count=0
    for b,a,many in d['bodies'].astype(int):
        p=d['vertices'][a:a+many].astype('d')
        if density>0:
            tri=p.reshape(-1,3,3)
            samples=[p]
            # Cover each boundary edge; use more samples on thin, long faces.
            for i in range(3):
                x=tri[:,i];span=tri[:,(i+1)%3]-x
                q=np.linalg.norm(span,axis=1)
                for level in range(1,density+1):
                    take=q>1.84*2**(level-1)
                    samples.extend([x[take]+span[take]*(w/2**level) for w in range(1,2**level,2)])
            p=np.vstack(samples)
        v=np.unique(np.round(p,6),axis=0)
        rows.append([b,count,len(v)]);vertices.append(v);count+=len(v)
    points=np.vstack(vertices)
    rows=np.array(rows,'i')
    start=max(0,int(np.searchsorted(d['clock'][:,0],m.get('start',0))-1))
    for i,g in enumerate(passes):
        if i:
            # Dampen isolated quantization steps while preserving contact.
            alpha=[0.,.76,.72,.32,.0][min(i,4)]
            shift=shift*(1.-alpha)+alpha*gaussian_filter1d(shift,2.73 if i==1 else 1.06,axis=0)
        stats=np.zeros((n,motion.shape[1],2))
        project(points,rows,d['life'],motion,d['clock'][:,1].astype('d'),float(m['die']),float(m.get('offset',0)),start,float(m.get('rod',24.)) if m['id']=='bowling' else 0.,g,shift,.0068,stats)
        residual=stats[:,:,1]
        q=np.unravel_index(residual.argmax(),residual.shape)
        L=np.linalg.norm(shift,axis=2)
        print(g,'max error first, last',np.round(stats.max((0,1)),4),'at',q,'count',int((residual>.02).sum()),
            'max correction %.3f, RMS %.4f'%(L.max(),np.sqrt((L**2).mean())),flush=True)
    return shift

if __name__=='__main__':
    for key in sys.argv[1:] or ['bowling-52','bowling-61']:
        m,d=unpack(key);folder=BAKE/m['id']/str(m['seed'])
        print(key,flush=True)
        shift=solve(m,d,density=int(os.getenv('DENSE',1)),passes=list(map(int,os.getenv('PASSES','1,1,2,3').split(','))))
        np.save(folder/'adjust.npy',shift)
