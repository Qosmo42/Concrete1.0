"""Continuous fracture relief on the moving glass.

The polyhedral impulse model supplies full poses and the optical planes.
Retriangulate the free surface in a whitened projective chart, sampling the
surface by area and true edges by length. The same smooth three-dimensional
displacement acts on both lips of a primary crack and on its later cuts.
Intersect the permitted displacement with support half-spaces over the
entire pose history. This avoids per-frame popping of contact vertices.
"""
import numpy as np
from unpack import *
from scipy.spatial import ConvexHull,cKDTree
from scipy.spatial.transform import Rotation
from numba import njit
import os,time

def norm(x):return np.sqrt(np.sum(x*x,-1))
def unitv(x):return x/np.maximum(.0000001,norm(x)[...,None])

@njit(cache=True)
def restrict(p,delta,rigid,y,die,floor):
    count=len(rigid)
    out=np.ones(len(p))
    for i in range(len(p)):
        x0,y0,z0=p[i]
        u,v,w=delta[i]
        limit=1.
        for j in range(count):
            m=rigid[j]
            h=x0*m[1,0]+y0*m[1,1]+z0*m[1,2]+m[1,3]
            if h>floor+.84 and h<y[j]-.84:continue
            rise=u*m[1,0]+v*m[1,1]+w*m[1,2]
            if rise>1.e-6 and h+limit*rise>y[j]-.001:
                x=x0*m[0,0]+y0*m[0,1]+z0*m[0,2]+m[0,3]
                z=x0*m[2,0]+y0*m[2,1]+z0*m[2,2]+m[2,3]
                if x*x+z*z<(die+.84)**2:limit=min(limit,(y[j]-.002-h)/rise)
            if rise< -1.e-6 and h+limit*rise<floor+.001:
                x=x0*m[0,0]+y0*m[0,1]+z0*m[0,2]+m[0,3]
                z=x0*m[2,0]+y0*m[2,1]+z0*m[2,2]+m[2,3]
                if x*x+z*z<193.92**2:limit=min(limit,(floor+.002-h)/rise)
            if limit<=0.:break
        out[i]=max(0.,limit)
    return out

@njit(cache=True)
def scatter(n,faces,weight):
    values=np.zeros((n,3))
    for i in range(len(faces)):
        for j in range(3):
            for k in range(3):values[faces[i,j],k]+=weight[i,k]
    return values

@njit(cache=True)
def poisson(n,pairs):
    result=np.ones(n,np.bool_)
    start=np.argsort(pairs[:,0])
    for k in start:
        i,j=pairs[k]
        if result[i]:result[j]=False
    return result

def retile(pts,seed,length):
    # An angle-preserving local chart for long, thin chips. A hull of the
    # transformed directions defines a closed triangulation in one pass.
    rng=np.random.default_rng(seed)
    x=np.unique(pts.round(5),axis=0)
    raw=ConvexHull(x)
    v=x[raw.vertices]
    n=raw.equations[:,:3]
    corr=(n[raw.neighbors]*n[:,None]).sum(-1)
    i,j=np.where((corr<.964)&(raw.neighbors<np.arange(len(n))[:,None]))
    p=x[raw.simplices[i,(j+1)%3]];q=x[raw.simplices[i,(j+2)%3]]
    k=np.maximum(0,(norm(q-p)/(length*.554)).round().astype(int)-1)
    edge=np.repeat(np.arange(len(k)),k)
    t=(np.arange(len(edge))+1-np.r_[0,np.cumsum(k)][edge])/(k[edge]+1)
    d=p[edge]+t[:,None]*(q[edge]-p[edge])
    a,b,c=x[raw.simplices].transpose(1,0,2)
    area=.5*norm(np.cross(b-a,c-a))
    count=int(np.ceil(area.sum()*2.716/length**2))
    tri=np.searchsorted(np.cumsum(area),(np.arange(count)+.5)*area.sum()/count)
    phase=rng.uniform(0,1,2)
    r=np.sqrt((phase[0]+np.arange(count)*.75487766624669)%1)
    h=(phase[1]+np.arange(count)*.56984029099805)%1
    surf=(1-r)[:,None]*a[tri]+(r*(1-h))[:,None]*b[tri]+(r*h)[:,None]*c[tri]
    sample=np.vstack((v,d,surf))
    take=poisson(len(sample),cKDTree(sample).query_pairs(.38*length,output_type='ndarray'))
    # Keep the exact silhouette and sharp creases even in a thin shell.
    take[:len(v)]=True
    if len(v)>8:
        take[:len(v)]=poisson(len(v),cKDTree(v).query_pairs(.075*length,output_type='ndarray'))
    if take.sum()<5:take[:len(v)]=True
    sample=sample[take]
    center=np.average((a+b+c)/3,axis=0,weights=area)
    cov=(sample-center).T@(sample-center)/len(sample)
    value,axis=np.linalg.eigh(cov)
    normalized=unitv((sample-center)@axis/np.sqrt(value[None]+.12))
    # Use original signed directions to orient, independent of axis parity.
    hull=ConvexHull(normalized)
    ix=hull.simplices.copy()
    a,b,c=sample[ix].transpose(1,0,2)
    flip=(np.cross(b-a,c-a)*(a-center)).sum(1)<0
    ix[flip]=ix[flip][:,[0,2,1]]
    return sample,ix,raw.volume

def hackle(r,material,seed):
    # Divergence-free modes: displacement is perpendicular to wave vector.
    # Constrain the outer skin to slide on the polished spherical surface.
    rand=np.random.default_rng(7142+517*seed)
    p=material*r
    dw=np.zeros_like(p)
    for rate,amp in [(.52,.291),(1.53,.104),(3.8,.045),(8.21,.017)]:
        axis=unitv(rand.normal(size=(6,3)))
        cross=unitv(np.cross(axis,rand.normal(size=(6,3))))
        phase=(p@axis.T)*(rate*rand.uniform(.62,1.5,len(axis)))+rand.uniform(0,2*np.pi,len(axis))
        dw+=amp*(np.sin(phase)@cross)*.613
    x=p+dw
    delta=norm(x)-norm(p)
    mask=np.clip((norm(material)-.763)*4.24,0,1)
    x-=unitv(x)*(delta*mask*mask*(3-2*mask))[:,None]
    return x-p

def piece(data,g,anchor,p,seq,stamp,die,seed,length,gain,planes):
    r=g['r']
    scale=np.array([r,r*g['squash'],r])
    first,faces,v0=retile(p,seed,length)
    rest=first/scale+anchor
    vertex=r*rest
    # Assign every triangle to its closest physical surface. Keep both
    # normal limits at a sharp edge while sharing an exact position.
    pole=planes[:,:3]
    d=planes[:,3]
    gaps=np.maximum(0.,np.c_[d-rest@pole.T,1.-norm(rest)])*r
    i,j,k=faces.T
    a,b,c=first[i],first[j],first[k]
    N=unitv(np.cross(b-a,c-a))
    score=(gaps[i]+gaps[j]+gaps[k])/3
    vnorm=unitv(rest[i]+rest[j]+rest[k])
    align=np.c_[N@pole.T,(N*vnorm).sum(1)]
    label=(score+.41*(1.-align)).argmin(1)
    shell=label==len(planes)
    # The nearest true edge and a small loss at its chipped lip.
    nearby=gaps.argmin(1)
    weights=np.partition(gaps,1)[:,:2]
    w=weights[:,1]
    movement=hackle(r,rest,g['hue']+71)
    movement*=gain*np.clip(v0**(1./3.)*.476,.25,1.)
    # Round very small lips, avoiding erosion of the whole face.
    wear=np.exp(-w*w*5.8)*(.011+.042*np.sin(6.73*vertex[:,0]+2.86*vertex[:,1]+5.19*vertex[:,2])**4)
    movement-=unitv(first)*wear[:,None]
    if len(seq):
        shape=np.concatenate([Rotation.from_quat(seq[:,3:]).as_matrix(),seq[:,:3,None]],2)
        motion=restrict(first,movement,shape,stamp,die,0.)
        movement*=motion[:,None]
    out=first+movement
    # Reduce a highly local warp on the rare views that invert a sliver.
    for loop in range(4):
        F=np.cross(out[j]-out[i],out[k]-out[i])
        bad=((F*N).sum(1)<.13*norm(F))&(norm(F)>.0001)
        if not np.any(bad):break
        affected=np.unique(faces[bad])
        out[affected]=.53*out[affected]+.47*first[affected]
    F=np.cross(out[j]-out[i],out[k]-out[i])
    volume=(F*out[i]).sum()/6.
    base_index=faces*(len(planes)+1)+label[:,None]
    common,ids=np.unique(base_index.ravel(),return_inverse=True)
    group=ids.reshape(-1,3).astype('i')
    n=common//(len(planes)+1)
    tag=(common%(len(planes)+1))==len(planes)
    normal=unitv(scatter(len(n),group,F))
    normal[tag]=unitv(out[n[tag]]/scale+anchor)
    bad=norm(normal)<.99
    if bad.any():normal[bad]=unitv(first[n[bad]])
    return out[n],normal,rest[n],tag,w[n],group,volume,v0

def build(key):
    t0=time.perf_counter()
    meta,d=unpack(key)
    out=Archive('skin-'+key,{})
    length=float(os.getenv('TESS',.962))
    gain=float(os.getenv('RELIEF','1'))
    rng=np.random.default_rng(417)
    group=[];nums=0
    rows=[];vol=[];skips=[]
    for j,(b,first,count) in enumerate(d['bodies'].astype(int)):
        g=meta['glass'][d['tag'][first,0]]
        vertices=d['vertices'][first:first+count].astype(float)
        p=d['rest'][first]-vertices[0]/(np.array([1,g['squash'],1])*g['r'])
        a,z=d['life'][b]
        seq=d['motion'][a:z,b]
        planes=d['planes'][d['indexPlane'][b]:d['indexPlane'][b+1]]
        pn,dir,home,flag,dist,idx,v,v0=piece(d,g,p,vertices,seq,d['clock'][a:z,1],meta['die'],170421+j*43,length,gain,planes)
        signs=np.zeros_like(home,dtype='u1')
        signs[:,0]=d['tag'][first,0];signs[:,1]=flag
        group.append((b,nums,len(pn)))
        rows.append((pn,dir,home,signs,dist,idx+nums,np.array(p)))
        nums+=len(pn)
        vol.append((v,v0))
        if j%200==199:print(key,j+1,'of',len(d['bodies']),'vertices',nums,'seconds',round(time.perf_counter()-t0,2),flush=True)
    V=np.array(vol)
    ratio=V[:,0]/V[:,1]
    print(key,'overall',np.round(V[:,0].sum()/V[:,1].sum(),5),'volume ratios',np.round(np.quantile(ratio,[0,.01,.1,.5,.9,.99,1]),5))
    assert np.all(ratio>0)
    p,n,home,tag,edge,ix,anc=[np.concatenate(a) for a in zip(*rows)]
    print(key,'vertices',len(p),'triangles',len(ix),'seconds',time.perf_counter()-t0)
    out.push('bodies',np.array(group,dtype='u4'))
    out.push('anchors',anc.astype('f'))
    out.push('vertices',p,False,.001)
    out.push('normals',n,False,1./32766)
    out.push('rest',home,False,1./32760)
    out.push('tag',tag[:,:2].astype('u1'))
    out.push('edge',np.rint(np.minimum(.509,edge)*500).astype('u1'))
    out.push('index',ix.astype('u4'),True)
    # Exact support of the quantised optical surface. Any separating plane
    # containing these points also contains the interior of every triangle.
    bounds=[];ids=[];prefix=0
    for i,(body,first,n0) in enumerate(group):
        u=np.rint(p[first:first+n0]*1000.)
        hull=ConvexHull(u)
        ids.append(hull.vertices+first)
        end=prefix+len(hull.vertices)
        bounds.append((prefix,end,int(np.ceil(np.max(norm(u))))))
        prefix=end
    out.push('points',np.concatenate(ids).astype('u4'))
    out.push('support',np.array(bounds,dtype='u4'))
    print('Support points',prefix)
    out.save()
if __name__=='__main__':
    for name in sys.argv[1:]:build(name)
