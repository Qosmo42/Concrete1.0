"""Oil and dust transfer at contacts with the steel platen.
A deposit has an optical density, a half-open time interval and a powder
fraction. Coordinates are in the fixed bench frame, in millimetres.
"""
from wafers import *
from unpack import unpack
from numba import njit
from scipy.ndimage import gaussian_filter

@njit(cache=True)
def transfer(pos,R,q,ring,count,work,load,step,begin,w,stamp,heat,drag,touch):
    n=stamp.shape[0]
    px=n/w
    pts=np.empty((32,3))
    for k in range(begin,len(pos),step):
        t=k/len(pos)
        for j in range(len(count)):
            if pos[k,j,1]>15. or pos[k,j,1]<-4.:continue
            h=q[k,j]
            b=R[k,j]
            normal=b[1,1]
            if abs(normal)<.127:continue
            if normal>0.:h=-h
            low=20.;x0=1.e5;x1=-1.e5;z0=1.e5;z1=-1.e5
            for i in range(count[j]):
                for l in range(3):
                    pts[i,l]=pos[k,j,l]+ring[j,i,0]*b[l,0]+h*b[l,1]+ring[j,i,1]*b[l,2]
                x0=min(x0,pts[i,0]);x1=max(x1,pts[i,0])
                z0=min(z0,pts[i,2]);z1=max(z1,pts[i,2])
                low=min(low,pts[i,1])
            if low>.31:continue
            ri=1. if normal>0. else -1.
            a=1.-np.exp(-load[k,j]*24.)
            f=1.-np.exp(-work[k,j]*21.)
            g=(.121+.83*a+.714*f)*step
            for r in range(max(0,int((z0+w*.5)*px)),min(n,int((z1+w*.5)*px)+1)):
                z=(r+.5)/px-w*.5
                for c in range(max(0,int((x0+w*.5)*px)),min(n,int((x1+w*.5)*px)+1)):
                    x=(c+.5)/px-w*.5
                    y=pts[0,1]-(b[0,1]*(x-pts[0,0])+b[2,1]*(z-pts[0,2]))/normal
                    if y>.31:continue
                    hit=True
                    for i in range(count[j]):
                        l=(i+1)%count[j]
                        if ri*((pts[l,0]-pts[i,0])*(z-pts[i,2])-(pts[l,2]-pts[i,2])*(x-pts[i,0]))<0.:
                            hit=False;break
                    if not hit:continue
                    fac=max(0.,1.-max(0.,y)/.31)**1.67
                    u=fac*g*.031
                    if u>0.:
                        stamp[r,c]=min(stamp[r,c],t)
                        heat[r,c]+=u
                        drag[r,c]+=u*(.327+f)
                        touch[r,c]+=u*t

def build(seed):
    c,m,p,b,a,f,log=load(seed)
    key=c.key
    meta,d=unpack(key)
    t=np.memmap(c.folder/'tactile.bin','f',mode='r',shape=(c.n,len(p),10))
    size=936;span=236.
    points=np.zeros((len(p),32,2))
    lengths=[]
    for i,item in enumerate(p):
        k=len(item['collision'])
        points[i,:k]=item['collision'][:,::2]
        lengths.append(k)
    R=Rotation.from_quat(d['motion'][:,:,3:].reshape(-1,4)).as_matrix().reshape(c.n,len(p),3,3).astype('f')
    q=(np.array([t['t']*.5 for t in p])[None]*a[:,:,7]).astype('f')
    heat=np.zeros((size,size),'f');start=np.ones_like(heat);drag=heat.copy();moment=heat.copy()
    transfer(d['motion'][:,:,:3].astype('f'),R,q,points,np.array(lengths),t[:,:,2],t[:,:,0],3,c.at(c.contact),span,start,heat,drag,moment)
    mid=moment/np.maximum(heat,1e-6)
    deposit=1.-np.exp(-heat*.38)
    marks=1.-np.exp(-drag*.673)
    earliest=np.minimum(mid,start)
    end=mid+(mid-earliest)*.883
    # Filtered times around the feather of a stain are normalised by
    # coverage. The dry steel should have no effect on the time of arrival.
    weight=gaussian_filter(deposit,1.42)
    def blur(a):return gaussian_filter(a*deposit,1.42)/np.maximum(1.e-6,weight)
    sheet=np.stack([weight*.39+.61*gaussian_filter(deposit,.59),blur(earliest),blur(end),
                    gaussian_filter(marks,.489)],-1)
    sheet=np.clip(np.rint(sheet*255.),0,255).astype('u1')
    print('stain',key,'area',round(np.sum(sheet[:,:,0]/255.)*(span/size)**2,2),'mm^2')
    out=Archive('grease-'+key,dict(size=size,span=span))
    out.push('contact',sheet);out.save()
if __name__=='__main__':
    for a in sys.argv[1:]:build(int(a))
