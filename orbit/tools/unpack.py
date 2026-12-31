from archive import *
def unpack(name,folder=DATA):
    data=(folder/(name+'.js')).read_bytes()
    name2,value=json.loads(b'['+data.split(b'(',1)[1].rsplit(b')',1)[0]+b']')
    if name2!=name:raise ValueError('Inconsistent key')
    raw=gzip.decompress(base64.b64decode(value))
    n=int.from_bytes(raw[:4],'little')
    hdr=json.loads(raw[4:n+4])
    start=(n+7)&~3
    arrays={}
    for k,t in hdr['tables'].items():
        arr=np.frombuffer(raw,np.dtype('<'+t['dtype']),offset=start+t['offset'],count=t['length']).reshape(t['shape'])
        if 'stride' in t:arr=np.cumsum(arr,dtype=arr.dtype,axis=0)
        if 'scale' in t:
            shape=np.asarray(t['scale'])
            if shape.ndim==1 and shape.size!=arr.shape[-1]:
                arr=(arr.reshape(-1,len(shape))*shape).reshape(arr.shape)
            else:arr=arr*shape
        arrays[k]=arr
    return hdr['meta'],arrays
def overlaps(key):
    from scipy.spatial.transform import Rotation
    meta,d=unpack(key)
    findings=[]
    for b,index,n in d['bodies']:
        f,t=d['life'][b]
        if f>=t:continue
        u=np.unique(d['vertices'][index:index+n],axis=0)
        p=d['motion'][f:t,b]
        xyz=u@Rotation.from_quat(p[:,3:]).as_matrix().transpose(0,2,1)+p[:,None,:3]
        r=np.hypot(xyz[...,0],xyz[...,2])
        low=np.where(r<193,-xyz[...,1],-1000.)
        a,j=np.unravel_index(np.argmax(low),low.shape)
        findings.append((round(float(low[a,j]),5),int(a+f),int(b),round(r[a,j],5),np.round(p[a,:3],2).tolist()))
    return sorted(findings,reverse=True)
if __name__=='__main__':
    for k in sys.argv[1:]:
        for t in overlaps(k)[:7]:print(*t)
