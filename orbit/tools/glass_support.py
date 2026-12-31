"""Test the stored high frequency surface using the player's actual normalized
quaternion interpolation. Report both penetration and escape along the rim.
Values in mm relative to the horizontal support disks."""
from unpack import unpack
import numpy as np
from numba import njit,prange
import json,sys,os
from pathlib import Path

@njit(cache=True,parallel=True)
def test(parts,vertices,life,motion,h,radius,nsteps,fix):
    out=np.zeros((len(parts),2,3,10))
    for j in prange(len(parts)):
        body,first,count=parts[j]
        start,end=life[body]
        for i in range(start,end):
            a=motion[i,body]
            b=motion[min(end-1,i+1),body]
            for rate in range(nsteps):
                frame=i+rate/nsteps
                p0,p1,p2,x,y,z,w=a+(b-a)*min(1.,rate/nsteps+.0001)
                if fix.shape[0]:p0,p1,p2=fix[i*nsteps+rate,body]
                q=2./(x*x+y*y+z*z+w*w)
                d=x*q;e=y*q;f=z*q
                ax,ay,az=1.-e*y-f*z,d*y-f*w,d*z+e*w
                bx,by,bz=d*y+f*w,1.-d*x-f*z,e*z-d*w
                cx,cy,cz=d*z-e*w,e*z+d*w,1.-d*x-e*y
                gap=h[i]+(h[min(len(h)-1,i+1)]-h[i])*rate/nsteps
                for k in range(first,first+count):
                    u,v,t=vertices[k]
                    Y=bx*u+by*v+bz*t+p1
                    if Y>=0. and Y<=gap:continue
                    X=ax*u+ay*v+az*t+p0
                    Z=cx*u+cy*v+cz*t+p2
                    rho=np.sqrt(X*X+Z*Z)
                    upper=int(Y>gap)
                    high=(Y-gap if upper else -Y)
                    width=(radius if upper else 193.)-rho
                    if width<=0 or high>=38.:continue
                    item=out[j,upper,0 if rate==0 else 1]
                    item[7]+=1
                    dmin=min(high,width)
                    if dmin>.05:item[8]+=1
                    if dmin>.20:item[9]+=1
                    if item[0]<dmin:
                        item[0]=dmin
                        item[1]=body
                        item[2]=frame
                        item[3]=rho
                        item[4]=Y
                        item[5]=gap
                        item[6]=width
    return out

def sample(key):
    meta,original=unpack(key)
    _,skin=unpack('skin-'+key)
    nsteps=int(os.getenv('STEPS','4'))
    assert skin['index'].max()+1==len(skin['vertices'])
    assert np.all(np.isfinite(skin['normals']))
    norm=np.linalg.norm(skin['normals'],axis=1)
    print(key,'norm',norm.min(),norm.max())
    fix=np.zeros((0,0,3),dtype='f')
    if os.getenv('FIX'):
        fix=np.fromfile('proof/orbit/bin/'+key+'-poses.bin',dtype='f').reshape(-1,original['motion'].shape[1],3)
        assert fix.shape[0]==nsteps*len(original['clock'])
    out=test(skin['bodies'].astype('i'),skin['vertices'],original['life'].astype('i'),original['motion'],
         original['clock'][:,1],float(meta['die']),nsteps,fix)
    results={}
    for i,name in enumerate(('bed','tool')):
        for j,s in enumerate(('keys','between')):
            data=out[:,i,j]
            name2=name+'_'+s
            idx=np.argsort(-data[:,0])
            worst=np.round(data[idx[:5],:7],5)
            counts=data[:,7:].sum(axis=0).astype(int).tolist()
            print(name2,counts,'worst',worst[0].tolist(),'over 50 um',np.sum(data[:,0]>.05))
            results[name2]=dict(worst=worst.tolist(),counts=counts)
    result=dict(data=results,substeps=nsteps,shape=list(original['motion'].shape))
    Path('proof/orbit/qa/'+key+'-surface.json').write_text(json.dumps(result,indent=2))
for key in sys.argv[1:] or ('marbles-87','marbles-52'):sample(key)
