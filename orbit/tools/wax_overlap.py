"""Vertical line integral of the material with sign and self-intersection counts."""
from pastel import *
import numba as nb
@nb.njit(cache=True)
def occupancy(p,f,n,h):
    col=np.zeros((n,n),np.int32)
    heights=np.empty((n,n,24),'f')
    codes=np.empty((n,n,24),'i')
    center=n/2-.03621
    skip=0
    for j in range(p.shape[0]):
        for r in f:
            x,y,z=p[j,r[0],:3]
            v,w,u=p[j,r[1],:3]
            t,o,s=p[j,r[2],:3]
            vx=v-x;vz=u-z;tx=t-x;tz=s-z
            den=vx*tz-vz*tx
            if abs(den)<1.e-7:continue
            for a in range(max(0,int(min(x,v,t)/h+center)),min(n,int(max(x,v,t)/h+center)+1)):
                for b in range(max(0,int(min(z,u,s)/h+center)),min(n,int(max(z,u,s)/h+center)+1)):
                    X=(a-center)*h-x;Z=(b-center)*h-z
                    A=(X*tz-Z*tx)/den
                    B=(Z*vx-X*vz)/den
                    if A<0 or B<0 or A+B>1:continue
                    d=y+(w-y)*A+(o-y)*B
                    k=col[a,b]
                    if k==24:
                        skip+=1;continue
                    while k>0 and heights[a,b,k-1]>d:
                        heights[a,b,k]=heights[a,b,k-1]
                        codes[a,b,k]=codes[a,b,k-1]
                        k-=1
                    heights[a,b,k]=d;codes[a,b,k]=j+1 if den>0 else -1-j
                    col[a,b]+=1
    signed=0.;union=0.;inside=0.;weird=0.;shared=0.;maxi=0.
    mask=np.zeros((n,n),np.float32)
    for a in range(n):
        for b in range(n):
            k=0
            active=0
            z=0.
            occupied=0
            for i in range(col[a,b]):
                code=codes[a,b,i]
                step=heights[a,b,i]-z
                signed+=step*k
                if occupied>0:union+=step
                if k>1:inside+=step*(k-1)
                if occupied>1:shared+=step*(occupied-1)
                if occupied!=k:weird+=step
                if k>1:mask[a,b]+=step
                j=1<<int(abs(code)-1)
                if j&active:occupied-=1
                else:occupied+=1
                active^=j
                if code>0:k+=1
                else:k-=1
                z=heights[a,b,i]
            maxi=max(maxi,mask[a,b])
    return (signed*h*h,union*h*h,inside/signed,shared/signed,weird/signed,maxi,skip)
if __name__=='__main__':
    for name in sys.argv[1:]:
        c,d,rest,f,t,a=source(name)
        print(name,'volume, union, multi, shared, folded, worst, overflows')
        for frame in sorted(set([0,len(a)//4,len(a)//2,int(.73*len(a)),int(.84*len(a)),len(a)-1])):
            print(frame,np.round(occupancy(a[frame],f,521,.462),5))
