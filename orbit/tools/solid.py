"""Material-aware CSG for closed three-dimensional workpieces.
Mesh IDs distinguish the mould finish, machined cuts and fracture surfaces.
All Boolean operations run at bake time only.
"""
from fracture import *
sys.path.insert(0,str(BAKE/'modules'))
import manifold3d as mf
M=mf.Manifold

def indexed_mesh(vertices,triangles,ident=None):
    m=M(mf.Mesh64(np.ascontiguousarray(vertices,dtype='d'),np.ascontiguousarray(triangles,dtype='uint64')))
    if str(m.status())!='No error':raise ValueError(m.status())
    return m.as_original(ident) if ident is not None else m

def read(m):
    raw=m.to_mesh64()
    tri=raw.vert_properties[:,:3][raw.tri_verts]
    ids=np.repeat(np.array(raw.run_original_id,int),np.diff(np.array(raw.run_index,int))//3)
    return tri,ids

def cut(m,q):
    a,b=m.split(q)
    for t in a,b:
        if str(t.status())!='No error':raise ValueError('Geometry error '+str(t.status()))
    return a,b

def basis(y):
    z=unit(y)
    t=unit(np.cross(z,[.317,.149,1.] if abs(z[2])<.93 else [0,1,0]))
    s=np.cross(z,t)
    return np.stack([t,s,z],axis=1)

def matrix(mat,offset=None):
    return np.c_[mat,[0.,0.,0.] if offset is None else offset]
def lathe(profile,axis=(0,1,0),position=None,segments=96,code=1):
    path=mf.CrossSection([np.asarray(profile,dtype=float)])
    o=M.revolve(path,segments).as_original(code)
    return o.transform(matrix(basis(axis),position))

def rough_plane(ident,normal,offset,radius=133,count=56,amplitude=2.7,waviness=1.62,center=(0,0,0),seed=124):
    """Finite half-space with a continuous, irregularly triangulated surface.
    A split is one exact Boolean operation, not two independent chips.
    """
    rng=np.random.default_rng(seed*6347+743+ident)
    B=basis(normal)
    w=2*radius/(count-1);length=count**2
    x,y=np.meshgrid(np.linspace(-radius,radius,count),np.linspace(-radius,radius,count))
    for u in (x,y):u[1:-1,1:-1]+=w*rng.uniform(-.263,.263,(count-2,count-2))
    from scipy.ndimage import gaussian_filter
    depth=np.zeros_like(x)
    for radiusNoise,h in [(1.,.31),(2.7,.31),(6.7,.39),(.001,.197)]:
        v=gaussian_filter(rng.standard_normal(x.shape),radiusNoise*waviness)
        depth+=h*(v-v.mean())/v.std()
    depth*=amplitude
    depth+=offset
    upper=np.c_[x.ravel(),y.ravel(),depth.ravel()]
    face=np.arange(count*count).reshape(count,count)
    i=face[:-1,:-1].ravel();j=i+1;k=i+count;l=k+1
    choose=rng.uniform(0.,1.,len(i))>.5
    faces=np.vstack([np.where(choose[:,None],np.c_[i,j,l],np.c_[i,j,k]),np.where(choose[:,None],np.c_[i,l,k],np.c_[k,j,l])])
    # The boundary is counterclockwise when viewed from +Z.
    loop=np.r_[face[0,:-1],face[:-1,-1],face[-1,::-1],face[-2:0:-1,0]]
    a=loop;b=np.roll(loop,-1)
    c=np.arange(len(loop))+length;d=np.roll(c,-1)
    lower=upper[loop].copy();lower[:,2]=-radius*2.
    vertices=np.vstack([upper,lower,[0.,0.,-radius*2.]])
    faces=np.vstack([faces,np.c_[a,c,b],np.c_[b,c,d],np.c_[d,c,np.full(len(d),len(vertices)-1)]])
    return indexed_mesh(vertices@B.T+np.array(center),faces,ident)

def reduce_hull(v,count=122,extra=()):
    v=np.unique(np.round(np.asarray(v).reshape(-1,3),6),axis=0)
    if len(v)<6:return v
    v=v[ConvexHull(v).vertices]
    if len(v)<=count:return v
    directions=ball(np.zeros(3),1.,count)[:,:3]
    if len(extra):directions=np.vstack([directions,extra])
    return v[np.unique(np.argmax(v@directions.T,axis=0))]

def subdivide(tri,levels):
    if levels<=0:return tri
    a,b,c=tri.transpose(1,0,2)
    u=(a+b)*.5;v=(a+c)*.5;w=(b+c)*.5
    kids=np.stack([np.stack(f,axis=1) for f in [(a,u,v),(u,b,w),(v,w,c),(v,u,w)]],axis=1)
    return subdivide(kids.reshape(-1,3,3),levels-1)

if __name__=='__main__':
    a=M.sphere(108,176).as_original(1)
    b=lathe([[0,69],[8,69],[11,72],[11,106],[13,108],[13,119],[0,119]],(0,.32,1),code=4)
    top=a-b;print(top.volume(),top.num_tri())
    left,right=cut(top,rough_plane(100,(1.,.123,.3),5))
    for s in left,right:
        t,f=read(s);print(s.volume(),len(t),np.unique(f,return_counts=True))
    print((left.volume()+right.volume())/top.volume())
