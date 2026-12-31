"""Convex partitions and per-shard collision caches for brittle materials.
Positions are millimetres. Exterior and fracture faces are identified
separately so their normal fields and finishes can be independent.
"""
from process import *
from scipy.spatial import ConvexHull,HalfspaceIntersection,cKDTree
from scipy.spatial.transform import Rotation
import subprocess,os,time

def unit(a):
    a=np.asarray(a,dtype=float)
    return a/np.maximum(1.e-14,np.linalg.norm(a,axis=-1,keepdims=True))

def box(center,size):
    p=np.array(center);r=np.array(size)*.5
    return np.c_[np.vstack([np.eye(3),-np.eye(3)]),-np.r_[r+p,r-p]]
def ball(center,radius,res=384):
    count=np.arange(res,dtype=float)
    a=count*2.39996322972865332
    y=2*(count+.5)/res-1
    b=np.sqrt(1.-y*y)
    axis=np.c_[b*np.cos(a),y,b*np.sin(a)]
    axis=np.vstack([axis,np.eye(3),-np.eye(3)])
    return np.c_[axis,-radius-axis@np.asarray(center)]
def column(center,radius,height,m=64):
    a=np.arange(m)/m*2*pi
    axis=np.vstack([np.c_[np.sin(a),a*0,np.cos(a)],[0.,1,0],[0.,-1,0]])
    return np.c_[axis,-np.r_[np.full(m,radius),height*.5,height*.5]-axis@np.asarray(center)]
def polyhedron(planes,inside=None):
    if inside is None or np.max(planes[:,:3]@inside+planes[:,3])>=-1e-7:
        from scipy.optimize import linprog
        r=linprog([0.,0.,0.,-1.],A_ub=np.c_[planes[:,:3],np.linalg.norm(planes[:,:3],axis=1)],b_ub=-planes[:,3],bounds=[(None,None)]*4)
        if not r.success or r.x[3]<1.e-5:return
        inside=r.x[:3]
    verts=HalfspaceIntersection(planes,inside).intersections
    verts=np.unique(np.round(verts,8),axis=0)
    if len(verts)<4:return
    h=ConvexHull(verts)
    ix=h.simplices.copy()
    a,b,c=verts[ix].transpose(1,0,2)
    center=verts.mean(axis=0)
    flip=np.sum(np.cross(b-a,c-a)*(a-center),axis=1)<0
    ix[flip]=ix[flip][:,[0,2,1]]
    valid=np.linalg.norm(np.cross(b-a,c-a),axis=1)>1.e-10
    ix=ix[valid]
    return verts,ix,h.volume

def cells(seeds,outer,scale=(1,1,1),allowOutside=False):
    seeds=np.array(seeds,float)
    outside=unit(outer[:,:3])
    order=seeds*np.asarray(scale)**2
    for i,p in enumerate(seeds):
        diff=order-order[i]
        d=.5*np.sum(diff*(seeds+p),axis=1)
        sides=np.delete(np.c_[diff,-d],i,axis=0)
        if not allowOutside:assert np.max(outer[:,:3]@p+outer[:,3])<0
        piece=polyhedron(np.vstack((outer,sides)),p)
        if piece is None:continue
        v,ix,volume=piece
        if volume<1.e-7:continue
        tri=v[ix]
        mid=tri.mean(1)
        # A face on a source plane belongs to the original surface.
        # The remaining half-spaces are shared fracture interfaces.
        err=np.abs(mid@outer[:,:3].T+outer[:,3])
        row=np.argmin(err,axis=1)
        mask=err[np.arange(len(mid)),row]<5.e-6
        yield i,tri,np.where(mask,row,-1),volume

def orient(tri):
    return unit(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]))

def packable(d):
    if isinstance(d,np.ndarray):return d.tolist()
    if isinstance(d,(np.integer,np.floating)):return d.item()
    return float(d)

class Debris:
    def __init__(self,job,**options):
        self.w=job
        self.bodies=[];self.vertex=[];self.facets=[];self.normal=[];self.colors=[];self.extents=[];self.links=[]
        self.codes=[]
        self.options=options
        self.geometry={};self.points=0
    def body(self,**data):
        self.bodies.append(data)
        return len(self.bodies)-1
    def mesh(self,index,tri,normals=None,custom=None):
        tri=tri.reshape(-1,3,3)
        normal=np.repeat(orient(tri),3,axis=0) if normals is None else normals.reshape(-1,3)
        v=tri.reshape(-1,3)
        self.vertex.append(v);self.normal.append(normal)
        self.links.append([index,self.points,len(v)])
        self.points+=len(v)
        for name,attrs in (custom or {}).items():
            a=np.array(attrs).reshape(len(v),-1)
            self.geometry.setdefault(name,[]).append(a)
    def poly(self,tri,first,center=None,normals=None,custom=None,shrink=.985,extra=None,**kw):
        # Collision geometry is the same polyhedron at a fractional clearance
        # to avoid exploding piles from coincident neighbours at separation.
        if center is None:center=np.unique(tri.reshape(-1,3),axis=0).mean(0)
        tri=tri-center
        hull=np.unique(np.round(tri.reshape(-1,3),6),axis=0)
        size=np.linalg.norm(hull,axis=1).max()
        if self.options.get('secondary'):kw['surface']=tri.flatten()
        index=self.body(p=center,points=(hull*shrink).ravel(),first=first,extent=size,shrink=shrink,**kw)
        self.mesh(index,tri,normals,custom)
        return index
    def solve(self,redo=True):
        c=self.w
        directory=c.folder
        input=dict(gap=c.gap,spec=self.bodies,fps=c.fps,options=self.options)
        if redo or not (directory/'motion.f32').exists():
            (directory/'rigid.json').write_text(json.dumps(input,default=packable,separators=(',',':'),allow_nan=False))
            subprocess.run(['node',str(ROOT/'orbit/tools/rigid.mjs'),c.id,str(c.seed)],cwd=ROOT,check=True)
        self.cuts=json.loads((directory/'cuts.json').read_text()) if (directory/'cuts.json').exists() else []
        for cut in self.cuts:
            assert cut['index']==self.body(**cut['packet'])
        motion=np.fromfile(directory/'motion.f32','f').reshape(c.n,len(self.bodies),7)
        record=json.loads((directory/'contacts.json').read_text())
        self.motion=motion;self.stats=record['stats'];self.ruptures=record.get('ruptures',[])
        self.life=np.array([[o.get('first',0),end] for o,end in zip(self.bodies,record['end'])],dtype=np.uint16)
        self.reaction=np.array(record['reaction'])
        self.impacts=np.array(record['impacts']).reshape(-1,8)
        return self
    def send(self,minimum=.004):
        c=self.w
        # Eliminate idle and sleeping data. Centimetre-per-second creep is not
        # dropped while moving. Quaternion signs were made continuous at solve.
        m=self.motion
        prec=np.maximum(minimum,np.ceil(np.max(abs(m[:,:,:3]),axis=(0,1))/.32766)/1.e5)
        c.push('motion',m,True,[float(x) for x in prec]+[1/32766]*4)
        c.push('life',self.life)
        if self.vertex:
            c.push('bodies',np.array(self.links,dtype='u4'))
            c.push('vertices',np.concatenate(self.vertex).astype('f'))
            c.push('normals',np.concatenate(self.normal),False,1./32765)
            for name,a in self.geometry.items():
                data=np.concatenate(a)
                assert len(data)==self.points,name
                if data.dtype.kind=='f':data=data.astype('f')
                c.push(name,data)
    def check(self,plane=0,headRadius=110,subset=None):
        """Measurements on the actual visible vertices, not merely rigid centers."""
        low=[];high=[];bed=[];values=[]
        c=self.w
        def rotary(q):return Rotation.from_quat(q).as_matrix()
        peak=0
        for a,(b,start,length) in enumerate(self.links):
            first,end=self.life[b]
            if end<=first:continue
            if subset is not None and b not in subset:continue
            x=np.unique(self.vertex[a],axis=0).astype('f')
            line=self.motion[first:end,b].astype('d')
            pts=np.matmul(x,rotary(line[:,3:]).transpose(0,2,1))+line[:,None,:3]
            r2=(pts[...,0]**2+pts[...,2]**2)
            dy=np.where(r2<=193**2,plane-pts[...,1],-1e4)
            cap=np.where(r2<=headRadius**2,pts[...,1]-c.gap[first:end,None],-1e4)
            low.append(max(0.,dy.max()));high.append(max(0.,cap.max()))
            values.append(max(dy.max(),cap.max()))
        if not high:return {}
        self.stats.update(maxBedOverlapMM=float(max(low)),maxDieOverlapMM=float(max(high)),p95OverlapMM=max(0.,float(np.quantile(values,.95))))
        return self.stats
