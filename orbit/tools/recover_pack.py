"""Reduce the independent unloading solutions in material coordinates.

The basis is fitted to *displacements from each branch point*, never to
absolute shapes, so that engaging the lever cannot introduce a snap.
Two time coordinates (motion under the die and relaxation in air) enable
continuous interpolation between branches with different detachments.
"""
from recovery import *
import pickle,ctypes,platform
def gram_matrix(x):
    count,n=x.shape
    if platform.system()!='Darwin':
        y=x.astype('d')
        return y@y.T
    lib=ctypes.CDLL('/System/Library/Frameworks/Accelerate.framework/Accelerate')
    call=lib.cblas_dgemm
    ptr=ctypes.c_void_p
    call.restype=None
    call.argtypes=[ctypes.c_int]*6+[ctypes.c_double,ptr,ctypes.c_int,ptr,ctypes.c_int,ctypes.c_double,ptr,ctypes.c_int]
    gram=np.zeros((count,count),dtype='d')
    for i in range(0,n,4096):
        y=np.ascontiguousarray(x[:,i:i+4096],'d')
        v=y.ctypes.data
        call(101,111,112,count,count,y.shape[1],1.,v,y.shape[1],v,y.shape[1],1.,gram.ctypes.data,count)
    return gram

from reampack import draw

def paper(folder,cuts,key,main):
    s=pickle.loads((BAKE/'napkins'/JOBS[key][0]/'specimen.pkl').read_bytes())
    levels=s.meta['levels'] if 'levels' in s.meta else s.meta['L']+1
    n=s.meta['G']
    row=np.dtype([('t','i4'),('h','f8'),('m','f8',(12,)),('v','f4',(n,n,levels))])
    ys=[];fs=[];rs=[]
    for c in cuts:
        r=np.fromfile(folder/('release%04d.bin'%c),row)
        assert len(r)==40 and r[-1]['t']==135
        heights=np.ascontiguousarray(r['v'])
        ys.append(heights)
        rs.append(draw(s,heights))
        fs.append(r['m'][:,0])
    heights=np.array(ys)
    probe=heights[:,:,n//2,int(round(n//2+s.meta['cx']/s.meta['parameters'][0])),-1]
    field=[('heights',heights,441.,1.,.0038),('drawIn',np.array(rs),64262.,s.meta['width']*.5,.005)]
    return r['h'],np.array(fs),probe,field

def stream(path):
    u=np.memmap(path,dtype='u1',mode='r')
    at=0
    while at+784<=len(u):
        i=u[at:at+4].view('<i4')[0]
        h=u[at+4:at+12].view('<f8')[0]
        m=u[at+12:at+780].view('<f4')
        count=int(u[at+780:at+784].view('<i4')[0])
        row=u[at+784:at+784+count*2].view('<u2')
        assert len(row)==count
        yield i,h,m,row
        at+=784+count*2
    assert at==len(u)

def encode(job,name,poses,scale,width,tol):
    base=poses[:,:1]
    x=(poses-base).reshape(int(np.prod(poses.shape[:2])),-1)
    # Accumulate the Gram matrix at double precision. A nearly repeated
    # loading mode can be superimposed on 90 mm of gross elastic rebound.
    count,n=x.shape
    gram=gram_matrix(x)
    vals,vec=np.linalg.eigh(gram)
    residual=np.sqrt(np.maximum(0.,np.cumsum(vals))/x.size)*width
    rank=np.clip(int((residual>=tol).sum()),1,60)
    A=vec[:,::-1][:,:rank].copy().astype('f')
    B=A.T@x
    factor=np.maximum(1.e-12,np.max(abs(B),axis=1)/32764.)
    q=np.rint(B/factor[:,None]).astype('<i2')
    w=A*factor
    w[::poses.shape[1]]=0.
    peak=sse=0.
    minimum=1.e9;maximum=-1.e9
    # Small local buckles have very little total energy. Preserve these
    # as sparse, signed, sub-quantum residuals indexed by physical node.
    ptr=[0];indices=[];patch=[];threshold=.0062 if name=='damp' else .017
    physicalPeak=0.
    for i in range(0,count,24):
        a=w[i:i+24]@q.astype('f')
        physicalPeak=max(physicalPeak,float(abs(a-x[i:i+24]).max())*width)
        for z,row in zip(a,x[i:i+24]):
            j=np.flatnonzero(np.abs(z-row)*width>threshold)
            v=np.rint((row[j]-z[j])*(scale*4))
            assert np.all(np.abs(v)<32767)
            z[j]+=v/(scale*4.)
            indices.append(j)
            ptr.append(ptr[-1]+len(j))
            patch.append(v)
        if name=='heights':
            z=a.reshape(-1,*poses.shape[2:])+base[(i+np.arange(len(a)))//poses.shape[1],0]
            minimum=min(float(np.min(np.diff(z,axis=-1))),minimum)
            assert minimum>.185
        elif name=='node':
            maximum=max(maximum,float(np.max(np.linalg.norm((a-x[i:i+24]).reshape(-1,3),axis=-1))))
        error=(a-x[i:i+24])*width
        peak=max(peak,float(abs(error).max()))
        sse+=np.square(error).sum(dtype='d')
    job.push(name+'Start',np.array(ptr,dtype='<u4'))
    job.push(name+'Index',np.concatenate(indices).astype('<u4'),True)
    job.push(name+'Patch',np.concatenate(patch).astype('<i2'))
    job.push(name+'Mode',q)
    job.push(name+'Mix',(w*scale).astype('<f'))
    stat=dict(rank=int(rank),rmsMm=float(np.sqrt(sse/x.size)),worstMm=peak)
    if name=='heights':stat.update(minimumStepMm=minimum)
    if name=='node':stat.update(worstDistanceMm=maximum)
    if name=='damp':stat={'rank':int(rank),'rmsSaturation':stat['rmsMm'],'worstSaturation':peak}
    stat.update(beforeLocalPatch=physicalPeak,localCount=ptr[-1])
    print(name,stat,flush=True)
    return stat

def pack(key):
    folder=DIR/key;plan=json.loads((folder/'plan.json').read_text())
    partial=int(os.environ.get('PARTIAL',0))
    cuts=plan['samples'][:partial or None]
    m,data=unpack(key)
    h,force,probe,fields=paper(folder,cuts,key,data)
    h=h.copy()
    idx=np.array(cuts)+plan['start']
    ratio=np.clip(force/np.maximum(force[:,:1],.00001),0,1.75 if HOLD else 1.)
    if not HOLD:ratio=np.minimum.accumulate(ratio,axis=1)
    ratio[:,0]=1.
    # Parameterize curves by the travel to loss of contact. At the open
    # end relax freely but never overtake a stationary platen.
    last=np.max(np.where(force>.009,np.arange(len(h)),0),1)
    if HOLD:last[:]=0
    assert last.max()+1<len(h)
    cut=(h[last+1]+h[last])*.5
    cut[0]=0.
    drift=np.maximum.accumulate(probe-probe[:,:1],1)
    label=('dwell-' if HOLD else 'unload-')+key
    if partial:label='trial-'+label
    job=Archive(label,dict(hz=plan['hz'],count=len(idx),wet=plan['wet'],speed=137.))
    job.push('frames',idx.astype('<f'))
    job.push('h',h.astype('<f'))
    job.push('separate',cut.astype('<f'))
    job.push('reaction',ratio.astype('<f'))
    job.push('rise',drift.astype('<f'))
    assert np.max(np.abs(force[:,0]-data['clock'][idx,2]))<.1
    print(key,'peak N',force[:,0].max(),'detach',np.round(cut,1),flush=True)
    del data
    check=dict(samples=len(cuts),steps=len(h),peakN=float(force.max()),recoveryMm=drift[:,-1].tolist(),
        initialMm=probe[:,0].tolist(),finalMm=probe[:,-1].tolist(),detachMm=cut.tolist())
    for k,*args in fields:check[k]=encode(job,k,*args)
    job.save()
    if not partial:
        (folder/'errors.json').write_text(json.dumps(check,indent=2))
if __name__=='__main__':
    for key in sys.argv[1:]:pack(key)
