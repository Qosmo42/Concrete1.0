from eigen import *
from field import BAKE
from unpack import unpack
import time

def shards(key,N=6):
    m,d=unpack(key)
    data=np.zeros((len(d['life']),16))
    t0=time.perf_counter()
    for j,(b,start,n0) in enumerate(d['bodies'].astype(int)):
        tri=d['vertices'][start:start+n0].reshape(-1,3,3)
        mom,scale,vol=geometry(tri,N)
        hz=solve(mom,scale,vol,N,72.e9,.22,2512.,modes=12)
        if hz[0]<28500 and N<6:
            q=N+2
            ref,s2,v2=geometry(tri,q)
            hz=solve(ref,s2,v2,q,72.e9,.22,2512.,modes=12)
        data[b,:]=np.r_[vol,scale,hz]
    selected=data[data[:,0]>0,4:]
    print(key,'lowest',np.round(np.quantile(selected[:,0],[0,.01,.10,.5,.9,.99,1])), 'Hz. under 20 kHz',np.sum(selected<20000),'of',len(selected),'pieces',round(time.perf_counter()-t0,2),'seconds')
    np.save(BAKE/'marbles'/key.split('-')[1]/'eigen.npy',data)
if __name__=='__main__':
    for k in ['marbles-87','marbles-52']:shards(k)
