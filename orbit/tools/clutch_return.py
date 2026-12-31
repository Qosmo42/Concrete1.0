"""Project the tangent and elastic motion measured on separate unloads.
Keep the irreversible split coordinate, and exclude unsupported flight
from the reversible branch. Pressure and energy are integrated together.
"""
import numpy as np
from scipy.optimize import isotonic_regression
from scipy.spatial.transform import Rotation as R

def trace(file,move,velocity,samples=21):
    with np.load(file) as src:
        force=src['force']
        real=src['d']
        pose=src['pose']
    origin=pose[0]
    assert force[0]>0.
    # Sub-frame detachment. The last step is a mean over a partially
    # open interval, so use the terminal secant of the loaded side.
    y=isotonic_regression(force,increasing=False).x
    y=np.clip(y,0.,force[0])
    valid=np.flatnonzero(y>.0065*y[0])
    j=valid[-1];k=max(0,j-2)
    if j>0:
        df=y[k]-y[j]
        v=real[j]-.5*(real[j]-real[j-1])
        stop=max(.0005,v+y[j]*(real[j]-real[k])/max(df,.000156*y[0]))
        stop=min(stop,real[min(len(real)-1,j+4)],move)
        u=.5*(real[1:]+real[:-1])
        d=np.r_[0.,u[u<stop]]
    else:
        stop=min(.5*real[1],move);d=np.array([.0])
    F=np.r_[y[:len(d)]/force[0],0.]
    dx=np.linspace(0.,stop,samples)
    ratio=np.interp(dx,np.r_[d,stop],F)
    avg=.5*(ratio[1:]+ratio[:-1])
    # Reversible fields are local offsets and a rotation vector in the
    # world frame. Components do not jump at the quaternion double cover.
    angle=R.from_quat(pose[:,:,3:7].reshape(-1,4))*R.from_quat(np.tile(origin[:,3:7],(len(real),1))).inv()
    delta=np.zeros_like(pose[:,:,:8])
    delta[:,:,:3]=pose[:,:,:3]-origin[:,:3]
    delta[:,:,3:6]=angle.as_rotvec().reshape(len(real),-1,3)
    # Some reversals land a fraction of a millisecond before a
    # neighbouring wall gives way. Never release a subsequent increment
    # of plastic strain along a reversible displacement basis.
    elastic=pose[:,:,7:9]-pose[:,:,9:11]
    delta[:,:,6:8]=elastic-elastic[0]
    at=np.clip(np.searchsorted(real,dx),1,len(real)-1)
    frac=((dx-real[at-1])/(real[at]-real[at-1]))[:,None,None]
    dv=delta[at-1]*(1.-frac)+delta[at]*frac
    # A free half which clears the platen cannot be made to reverse its
    # ballistic arc when the operator represses. Only retain recoverable
    # motion at this contact. The damage and loose halves have their own
    # loading coordinates in the original history.
    fast=np.linalg.norm(velocity[:,:3],axis=1)+6.6*np.linalg.norm(velocity[:,3:],axis=1)
    dxz=np.linalg.norm(dv[:,:,[0,2]],axis=2).max(0)
    dy=dv[:,:,1]
    excess=np.maximum(dy.max(0)-stop,-dy.min(0))
    spin=np.linalg.norm(dv[:,:,3:6],axis=2).max(0)
    bound=np.maximum(.74,stop)
    err=np.maximum.reduce([fast/.197,excess/(.731+.291*bound),dxz/(1.983+.533*bound),spin/.437])
    influence=np.clip(1.79-err,0.,1.)
    dv*=influence[None,:,None]
    energy=np.r_[0.,np.cumsum(avg)/(samples-1)]
    return ratio,energy,stop,dv,force[0]

def unload(c,tag,b):
    from clutch_unload import indices
    frames=indices(c,tag)
    files=[c.folder/'branches'/(tag+str(i)+'.npz') for i in frames]
    assert all(f.exists() for f in files),('Missing unloads',len([f for f in files if not f.is_file()]),tag)
    q,e,g,d,f=map(np.array,zip(*(trace(file,c.h-c.gap[i],b[i,:,15:])for i,file in zip(frames,files))))
    assert np.all(f==c.F[frames])
    assert np.min(g)>0. and np.max(abs(d))<15.99
    assert np.max(np.diff(q,axis=1))<1.e-10 and np.max(abs(d[:,0]))<1.e-5
    print('unloading',len(frames),'max travel %.6f mm, top at bottom %.6f mm, peak recovery %.3f J'%(
        g.max(),d[-1,-1,:,1].max(),np.max(e[:,-1]*g*f)*.001))
    c.push('absFrame',frames.astype('u2'))
    c.push('absGive',np.column_stack((g,f)).astype('<f4'))
    c.push('absRatio',np.stack((q,e),axis=2).astype('<f4'))
    # 0.49 micrometre, 30 microradian, 0.03 micrometre
    scales=[.00049]*3+[1./32764.]*3+[1./32764.]*2
    c.push('absOffset',d,True,precision=scales)
    return dict(unloads=len(frames),peakRecoveryJ=np.max(e[:,-1]*g*f)*.001,maxTravelMM=g.max())

if __name__=='__main__':
    from blocks_pack import job,results,sys
    for k in sys.argv[1:]:
        c=job(int(k[-2:]),k[:-2])
        a,b=results(c,k[:-2])
        c.F=a[:,1]
        print(unload(c,k[:-2],b))
