"""Progressive separation of closed solids. A compound body is replaced
by its constituents with pose and momentum inherited at the same time.
The cuts may be nested. Each leaf is rendered with its own materials."""
from solid import *
class Node:
    def __init__(self,shape,code=0):
        self.shape=shape
        self.code=code
        self.children=[]
        self.amount=shape.volume()
        self.split_at=None
        self.parent=None
        self.v=np.zeros(3)
        self.w=np.zeros(3)
        self.shrink=.977
        self.density=1384
        self.mix={}
        self.depth=0
    def name(self,label,**kwargs):
        self.label=label
        for k,v in kwargs.items():setattr(self,k,v)
        return self
    def setup(self,shape):
        return Node(shape)
    def branch(self,children,t,vel,angular=None):
        self.children=children
        self.amount=sum(x.amount for x in children)
        self.split_at=t
        for i,o in enumerate(children):
            o.parent=self;o.depth=self.depth+1
            o.v=np.array(vel[i]);o.shrink=self.shrink;o.density=self.density
            o.w=np.array(angular[i]) if angular is not None else np.zeros(3)
            o.mix=self.mix.copy()
        # Equal and opposite impulses in local coordinates.
        v=sum(x.v*x.amount for x in children)/self.amount
        for o in children:o.v=o.v-v
        return children
    def split(self,knife,t,v,w=(0.,0.,0.)):
        a,b=cut(self.shape,knife)
        if min(a.volume(),b.volume())<.001:raise ValueError('Missed split at '+str(t))
        return self.branch([self.setup(a),self.setup(b)],t,[-np.array(v),v],[-np.array(w),w])
    def leaves(self):
        if not self.children:yield self
        for child in self.children:yield from child.leaves()
    def nodes(self):
        yield self
        for child in self.children:yield from child.nodes()
    def emit(self,job,world,origin,initial):
        c=job;w=world
        for o in self.leaves():
            o.prepare(c)
            x=np.unique(np.round(o.tri.reshape(-1,3),6),axis=0)
            points=x[ConvexHull(x).vertices]
            o.support=points
            o.center=x.mean(0)*.21+points.mean(0)*.79
            o.hull=reduce_hull(points,266)
            o.contact=(o.hull-o.center)*o.shrink+o.center
        for o in self.nodes():
            group=list(o.leaves())
            o.center=sum(a.center*a.amount for a in group)/o.amount
            first=c.at(initial if o.parent is None else o.parent.split_at)
            end=c.at(o.split_at) if o.children else c.n
            if first>=end:raise ValueError((first,end,o.amount))
            hull=np.vstack([a.support for a in group])-o.center
            size=np.max(np.linalg.norm(hull,axis=1))
            parts=[dict(points=(a.contact-o.center).ravel()) for a in group]
            pos=origin+o.center if o.parent is None else o.center-o.parent.center
            o.body_index=w.body(first=first,end=end,parts=parts,p=pos,
                   extent=size,points=hull.ravel(),v=o.v,spin=o.w,density=o.density,
                   **({} if o.parent is None else {'parent':o.parent.body_index}),**o.mix)
            if not o.children:o.send(c,w)
    def send(self,c,w):
        w.mesh(self.body_index,self.tri-self.center,self.normals,self.fields)
    def inherit(self,w,origin):
        # Extend motion backwards through all ancestors, keeping the same
        # per-leaf material coordinates during every join.
        for o in self.nodes():
            b=o.body_index
            k=int(w.life[b,0])
            if not k:continue
            line=w.motion[:k,b]
            if o.parent is None:
                line[:,:3]=origin+o.center;line[:,6]=1.
            else:
                a=w.motion[:k,o.parent.body_index]
                if np.any(np.sum(a[:,3:]**2,axis=1)<.1):
                    w.life[b,1]=0;continue
                line[:,3:]=a[:,3:]
                line[:,:3]=a[:,:3]+Rotation.from_quat(a[:,3:]).apply(o.center-o.parent.center)
                if np.dot(a[-1,3:],w.motion[k,b,3:])<0:w.motion[k:,b,3:]*=-1
            w.life[b,0]=0
    def align_gap(self,w,job):
        # Independent audit on each visible support set. Preserve trajectories
        # when inside the two half-spaces. Return affected body indices.
        out=[]
        for o in self.leaves():
            i=o.body_index
            a,b=w.life[i]
            if a>=b:continue
            sec=w.motion[a:b,i].astype(float)
            R=Rotation.from_quat(sec[:,3:]).as_matrix()
            points=o.support-o.center
            worst=0.;ground=0.
            for t in range(0,len(sec),128):
                p=np.matmul(points,R[t:t+128].transpose(0,2,1))+sec[t:t+128,None,:3]
                bed=p[...,0]**2+p[...,2]**2
                d=head=job.meta['die']
                cap=(p[...,0]-job.meta.get('offset',0))**2+p[...,2]**2
                base=np.max(np.where(bed<=193**2,-p[...,1],-1000),axis=1)
                ram=np.max(np.where(cap<=d*d,p[...,1]-job.gap[a:b][t:t+128,None],-1000),axis=1)
                worst=max(worst,ram.max());ground=max(ground,base.max())
            out.append((i,round(ground,4),round(worst,4),round(o.amount,1)))
        return out
