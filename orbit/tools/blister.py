"""Periodic frying microstructure in material coordinates.
Four channels: local relief (micrometres), browning, small pores, deposit.
"""
from archive import *
import os
from scipy.ndimage import gaussian_filter,map_coordinates
from functools import lru_cache
from numba import njit

length=54.72
pixels=1152
@njit
def bumps(out,items,pitch):
    m,n=out.shape
    for i in range(len(items)):
        x,z,r,k,a,b,h,p=items[i]
        x*=pitch;z*=pitch;r*=pitch
        span=int(r*1.48+1.6)
        for u in range(int(x)-span,int(x)+span+1):
            for v in range(int(z)-span,int(z)+span+1):
                dx=u-x;dz=v-z
                X=(a*dx+b*dz)/(r*1.111)
                Z=(a*dz-b*dx)/(r*k)
                f=X*X+Z*Z
                if f>1.:continue
                t=1.-f
                out[v%n,u%m]+=h*(t**p)
def make():
    n=pixels
    g=np.random.default_rng(67809)
    u=g.uniform
    def field(sigma):
        a=gaussian_filter(g.standard_normal((n,n)),sigma*n/length,mode='wrap')
        return (a-a.mean())/a.std()
    def bloom(count,lo,hi,power,stretch):
        x,z=u(0.,length,(2,count))
        r=lo+(hi-lo)*u(0,1,count)**power
        ratio=u(stretch,1.13,count)
        angle=u(0,6.283,count)
        h=u(.576,1.,count)
        w=np.column_stack((x,z,r,ratio,np.cos(angle),np.sin(angle),h,u(.49,1.61,count)))
        t=np.zeros((n,n))
        bumps(t,w,n/length)
        return t
    def shape(x,r):return np.tanh(x*r)
    low=field(2.42);mid=field(.452);micro=field(.085);friable=field(.031)
    film=field(.222)
    # An irregular puff surrounded by a darker oil ring. Punctures form
    # craters rather than a blanket of height-independent brown speckles.
    bubbles=bloom(943,.19,1.698,3.19,.514)
    gas=bloom(7418,.073,.59,3.84,.382)
    small=bloom(37619,.026,.242,2.59,.573)
    pit=bloom(16053,.038,.249,3.14,.614)
    crush=(.13*micro+.17*field(.073)+.18*friable)
    high=shape(bubbles+.207*gas,1.492)
    shoulder=shape(gaussian_filter(bubbles,3.85,mode='wrap'),1.36)
    pore=shape(pit+.154*small+.098*np.maximum(0,-micro)+.137*np.maximum(0.,crush),2.36)
    roast=.395-.115*low+.082*mid+.062*film+.075*micro+.093*friable+.151*small+.196*shoulder-.181*high+.139*pore
    crystal=bloom(19840,.017,.231,3.35,.58)
    # Patchy seasoning density with clumps, individual salt and dust.
    clump=.552*field(.896)+.38*field(.132)+.202*field(.046)+.219*field(.341)
    salt=np.clip(.281+.121*clump+.063*friable+.758*crystal+.19*np.maximum(0,clump-.5),0,1)
    height=.039*mid+.012*film+.026*micro+.012*friable+.141*high+.073*gas+.045*small-.077*pore+.074*crystal
    height-=np.mean(height)
    h=np.stack((height/.546+.5,roast,pore,salt),axis=2)
    print('frying relief, mm',np.round(np.percentile(height,[.1,20,90,99.9]),4),'means',np.mean(h,(0,1)))
    return np.clip(np.rint(h*255.),0,255).astype('u1')
@lru_cache(None)
def table():
    path=BAKE/'chips'/'fried-03.npy'
    if path.is_file():return np.load(path)
    v=make();np.save(path,v)
    return v
def send():
    a=Archive('fried-surface',dict(side=pixels,length=length))
    a.push('atlas',table())
    a.save()
@lru_cache(None)
def heights():
    return gaussian_filter(table()[:,:,0].astype('f')*(.546/255.)-.273,.217*pixels/length,mode='wrap')
def relief(j,xz,up):
    p=(xz+np.array([j*13.948+up*18.734,j*31.612-up*9.941]))/length*pixels
    return map_coordinates(heights(),np.array([p[:,1],p[:,0]]),order=1,mode='grid-wrap')
if __name__=='__main__':send()
