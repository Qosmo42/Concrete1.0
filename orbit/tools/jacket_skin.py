"""Material charts for the solid crayon and the printed sleeve."""
from jacket import *

def cells(c,m,a,cuts):
    total=a.shape[1]
    out=np.empty((total,16),'f')
    load=np.loadtxt(c.folder/'force.dat',ndmin=2)
    moment={int(row[1]):row[2:8] for row in load}
    theta=np.arange(total)*35.11
    for idx,b in enumerate(m['rods']):
        h=b['edges']
        start=b['first']
        for n in range(len(h)-1):
            j=start+n
            # The orientation of the most tensile fibre sets the first
            # lifted part of the sleeve. A weak shear plane is oblique.
            q=moment.get(j)
            e=theta[j] if q is None else np.arctan2(q[3],-q[5])
            if q is None:slant=.152
            else:slant=.123+.166*np.hypot(q[0],q[2])/(np.linalg.norm(q[:3])+.000001)
            out[j]=[h[n],h[n+1],b['radius'],b['length'],b['spin'],idx,
                j-1 if n else -1,j+1 if n+2<len(h) else -1,
                *cuts[j],e,slant,b['color'],.0,.0,.0]
    return out

def strips(m,b,cols=33,step=1.33,seconds=5.):
    rows=[]
    patches=[]
    u=np.linspace(0,1.,cols)
    for rod in m['rods']:
        lo,hi=8.81,rod['length']-12.9
        start=rod['first']
        bands=[(lo,-1)]
        for j in range(start,start+len(rod['edges'])-2):
            if b[j,8]<seconds and lo+.41<b[j,1]<hi-.41:bands.append((b[j,1],j))
        bands.append((hi,-1))
        for (x,left),(y,right) in zip(bands,bands[1:]):
            idx=len(rows)
            n=max(2,round((y-x)/step))
            for k,h in enumerate(np.linspace(x,y,n+1)):
                j=int(np.searchsorted(rod['edges'],h+(-.001 if k==n else .001))-1)+start
                # A strip shares end vertices until the rip passes. The
                # final strip of paper overlaps the other end of the lap.
                angle=rod['spin']+(u-.5)*2*pi*1.039
                d0=h-x;d1=y-h
                side=-1 if d0<d1 else 1
                edge=left if side<0 else right
                if min(d0,d1)>=2.77:edge=-1
                fall=1.-smooth(min(d0,d1)/2.77) if edge>=0 else 0.
                rows.append(np.c_[np.full(cols,j),np.full(cols,h),angle,np.full(cols,fall),
                    np.full(cols,edge),np.full(cols,side),u,np.full(cols,0.)])
            patches.append([idx,n+1,left,right])
    return np.array(rows,'f'),np.array(patches,'<i4')

def transforms(c,a):
    t=np.zeros((*a.shape[:2],16),'f')
    R=Rotation.from_quat(a[:,:,3:7].reshape(-1,4)).as_matrix().reshape(*a.shape[:2],3,3)
    A,Y,B,D=[a[:,:,j,None] for j in range(7,11)]
    t[:,:,:3]=R[:,:,:,0]*A+R[:,:,:,2]*D
    t[:,:,3:6]=R[:,:,:,1]*Y
    t[:,:,6:9]=R[:,:,:,2]*B+R[:,:,:,0]*D
    t[:,:,9:12]=a[:,:,:3]
    t[:,:,12]=a[:,:,11]
    t[:,:,13]=c.t[:,None]
    t[:,:,14]=a[:,:,1]>-161
    return t
def chart(c,m,a,cuts):
    cell=cells(c,m,a,cuts)
    c.push('slice',cell)
    if os.getenv('NOCOVER'):return
    rows,patches=strips(m,cell,seconds=c.t[-1],cols=int(os.getenv('COLS',33)),step=float(os.getenv('ROW',1.33)))
    src=ROOT/'orbit/tools/encaustic/sleeve.cpp'
    exe=BAKE/'bin/sleeve'
    if not exe.is_file() or max(src.stat().st_mtime,(ROOT/'orbit/geometry/tint.h').stat().st_mtime)>exe.stat().st_mtime:
        subprocess.run(['clang++','-std=c++20','-O3','-mcpu=native','-ffp-contract=off',str(src),'-o',str(exe)],check=True)
    job=c.folder
    data=transforms(c,a)
    dim=[c.n,data.shape[1],len(rows),rows.shape[1],len(patches),c.fps]
    print('sheet grid',dim,len(rows)*rows.shape[1])
    with (job/'paper.in').open('wb') as out:
        np.array(dim,'<i4').tofile(out)
        np.array([m['die']],'f').tofile(out)
        for v in (cell,rows,patches,c.gap.astype('f'),data):v.tofile(out)
    if not os.getenv('SKIP_FOLD'):subprocess.run([str(exe),str(job)],check=True)
    c.meta['strips']=patches.tolist()
    c.push('sleeve',rows)
    pack_cover(c,job,rows,patches)

def pack_cover(c,job,rows,patches):
    if os.getenv('FOLD_ONLY'):sys.exit(0)
    compress(c,job,rows,patches)

def compress(c,job,rows,patches):
    shape=(c.n,len(rows),rows.shape[1],3)
    table=np.memmap(job/'cover.bin','i2',mode='r',shape=shape)
    stride=rows.shape[1]*3
    keys=[];pack=[];offsets=[]
    count=0;slot=0;peak=0
    err=float(os.getenv('PAPER_ERROR',.044))/.008
    for low,n,left,right in patches:
        # Keep corners of the deformation curve. The motion of the whole
        # rigid crayon does not enter the error estimate.
        a=table[:,low:low+n].copy().reshape(c.n,-1)
        d=a.astype('f')
        keep=[0,c.n-1]
        stack=[(0,c.n-1)]
        while stack:
            i,j=stack.pop()
            if j-i<=1:continue
            w=np.arange(1,j-i,dtype='f')[:,None]/(j-i)
            test=np.abs(d[i+1:j]-(d[i]+(d[j]-d[i])*w)).max(1)
            k=test.argmax()
            if test[k]<=err:
                peak=max(peak,test[k])
                continue
            t=i+1+k
            if j-i>19:t=max(i+(j-i)//6,min(j-(j-i)//6,t))
            keep.append(t);stack.extend([(i,t),(t,j)])
        indices=np.unique(keep)
        f=a[indices]
        f[1:]-=f[:-1]
        offsets.append([count,len(indices),slot])
        count+=len(indices);slot+=f.size
        keys.append(indices)
        pack.append(f.ravel())
    c.meta['sheetKeys']=offsets
    c.push('page',np.concatenate(keys).astype('<u2'))
    c.push('paperShape',np.concatenate(pack).astype('<i2'))
    print('sheet temporal keys',count,'of',len(patches)*c.n,'components',slot,'peak component interpolation error',peak*.008,'mm')
