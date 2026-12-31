"""Match the production stencils, measure two visibility moments and
preserve their out-of-order sampling on the changing shell."""
from unpack import *
import subprocess,os
exe=BAKE/'bin/visibility'
def compile():
    src=ROOT/'orbit/tools/polish/visibility.cpp'
    if not exe.exists() or exe.stat().st_mtime<src.stat().st_mtime:
        subprocess.run(['clang++','-std=c++20','-mcpu=native','-O3','-ffp-contract=fast',str(src),'-o',str(exe)],check=True)
def stencil(n,tri):
    ids={};rows=[];faces=[]
    def edge(a,b,c):
        pair=(min(a,b),max(a,b))
        x=ids.get(pair)
        if x is not None:
            assert rows[x-n][3]==-1
            rows[x-n][3]=c
        else:
            x=ids[pair]=n+len(rows);rows.append([a,b,c,-1])
        return x
    for a,b,c in tri:
        ab=edge(a,b,c);bc=edge(b,c,a);ca=edge(c,a,b)
        faces.extend([(a,ab,ca),(ab,b,bc),(ca,bc,c),(ab,bc,ca)])
    return n+len(rows),faces,np.array(rows,dtype='<i4')
def geometry(n,m):
    tri=[]
    for y in range(m-1):
        for i in range(n):
            a=y*n+i;b=y*n+(i+1)%n;c=a+n;d=b+n
            tri.extend([(a,b,d),(a,d,c)] if y%2 else [(a,b,c),(b,d,c)])
    return tri
def run(key):
    directory=(PUBLIC/'illumination' if TRAY else BAKE/'illumination')/key
    directory.mkdir(exist_ok=True,parents=True)
    trial=int(os.getenv('TRIAL',0))
    rays=int(os.getenv('RAYS',72));workers=int(os.getenv('WORKERS',7))
    meta,d=unpack(key)
    n=meta['sides'];m=meta['rings']
    x=d['shell'].astype('f');x[:,:,1]+=meta['origin'];x[:,:,3]=0
    # Keep the exact sample indices even during the short initial snap.
    if trial:
        keep=np.unique(np.r_[0,np.linspace(int(.25*len(x)),len(x)-1,max(1,trial-1)).astype(int)])
    else:
        keep=[0]
        for k in range(1,len(x)):
            if np.max(abs(x[k]-x[keep[-1]]))>.058:keep.append(k)
    j,n1,x1=stencil(n*m,geometry(n,m))
    h,n2,x2=stencil(j,n1)
    print(key,'poses',len(keep),'first',j,'second',h,'triangles',len(n2),'rays',rays,flush=True)
    a=directory/'work.bin';b=directory/'samples.bin'
    with a.open('wb')as f:
        np.array([len(keep),n*m,j],dtype='<i4').tofile(f)
        x1.tofile(f)
        np.array([j,h],dtype='<i4').tofile(f)
        x2.tofile(f)
        np.array([len(n2)],dtype='<i4').tofile(f)
        np.array(n2,dtype='<i4').tofile(f)
        np.ascontiguousarray(x[keep],'<f').tofile(f)
    subprocess.run([str(exe),str(a),str(b),str(rays),str(workers)],check=True)
    q=np.fromfile(b,'u1').reshape(len(keep),j,2)
    # A broad open crown never encloses as much sky as the tight folds
    # of a can. Both integrals must still resolve a changing field, with
    # short-range occlusion bounded by the broad kernel everywhere.
    assert q.max()>(32 if meta['id']=='helmet' else 70)
    assert np.all(q[:,:,1]<=q[:,:,0])
    if not trial:assert np.ptp(q.mean((1,2)))>1.5
    print(key,'mean shadow',q.mean((1,2))[::max(1,len(keep)//10)].round(2),'max',q.max((0,1)),flush=True)
    label=('trial-' if trial and not TRAY else '')+'light-'+key
    job=Archive(label,dict(samples=rays,vertices=j,faces=len(n2)))
    job.push('frames',d['samples'][keep].astype('<u2'))
    job.push('blocked',q,True)
    job.save()
if __name__=='__main__':
    compile()
    for key in sys.argv[1:]:run(key)
