"""Geometry of the injection-moulded construction system, in mm."""
from solid import *
PITCH=8.;H=9.6;STUD=1.73
L=31.79;W=15.79;PIN=2.354
X=np.array([-12.,-4.,4.,12.]);Z=np.array([-4.,4.])

def mold_box(sx,sy,sz,rad=.16,bevel=.108,n=5):
    loops=[]
    rings=[]
    for a in np.linspace(0,np.pi/2,4):rings.append([bevel*(1.-np.cos(a)),bevel*(1.-np.sin(a))])
    rings+= [[sy-y,v] for y,v in rings[::-1]]
    for y,w in rings:
        ring=[]
        for j,(x,z) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
            for a in np.linspace(0,np.pi/2,n)+j*np.pi/2:
                ring.append([x*(sx*.5-rad)+(rad-w)*np.cos(a),y,z*(sz*.5-rad)+(rad-w)*np.sin(a)])
        loops.extend(ring)
    verts=np.array(loops);m=n*4;faces=[]
    for j in range(len(rings)-1):
        for i in range(m):
            p=j*m+i;q=j*m+(i+1)%m
            faces.extend([[p,p+m,q],[q,p+m,q+m]])
    last=m*(len(rings)-1)
    for i in range(1,m-1):faces.extend([[0,i,i+1],[last,last+i+1,last+i]])
    return indexed_mesh(verts,faces)

def body():
    # Parting radii on both vertical and horizontal edges. The open cavity
    # is a real through-cut in the lower face. Three open sleeves and six
    # internal webs continue into the top skin.
    out=mold_box(L,H,W,.237,.154,6).as_original(1)
    cavity=mold_box(L-2.62,H,W-2.62,.318,.12,4).translate([0,-1.275,0]).as_original(2)
    panel=out-cavity
    list=[panel]
    sleeve=lathe([[2.41,.169],[3.063,.169],[3.141,.28],[3.159,H-1.086],[2.382,H-1.086],[2.382,.24]],
        segments=32,code=3)
    for x in (-8.,0.,8.):
        list.append(sleeve.translate((x,0,0)))
        for z in (-1.,1.):
            rib=M.cube((.529,H-3.67,3.62),True).translate((x,H-.5*(H-3.67)-1.11,z*4.83))
            list.append(rib.as_original(4))
    profile=[[0.,H-.115],[PIN+.099,H-.115],[PIN+.066,H+.014],[PIN+.014,H+.064],[PIN,H+.11],
            [PIN-.009,H+STUD-.151],[PIN-.036,H+STUD-.071],[PIN-.099,H+STUD-.017],[PIN-.168,H+STUD],[0.,H+STUD]]
    peg=lathe(profile,segments=32,code=5)
    for x in X:
        for z in Z:list.append(peg.translate([x,0,z]))
    v=M.batch_boolean(list,mf.OpType.Add)
    if str(v.status())!='No error':raise ValueError(v.status())
    return v

def crushing(a,d,bias):
    if not d:return a.copy()
    x,y,z=a.reshape(-1,3).T
    h=clamp(y/H);q=4*h*(1.-h)
    amount=d/2.237
    fold=q*(.7+.31*np.cos(.528*x+.491*bias))*(.45+.55*np.abs(z/7.9))
    crease=q*(1.-.41*np.sin(x*.4+.115*z+bias))
    X=x+amount*(.743*(x/16)**3*crease+.33*np.sin(.31*z+.492*x+bias)*q+.23*np.sin(.274*x)*h*h)
    Z=z+amount*(np.sign(z)*fold*.968+.204*np.cos(.608*x+bias)*q)
    Y=y-d*h+amount*.331*q*np.sin(.611*x+.21*z+bias)
    stud=y>H
    Y=np.where(stud,H-d+(y-H)*(.35+.094*np.sin(.403*x+bias)),Y)
    return np.stack([X,Y,Z],axis=-1).reshape(a.shape)

def smoothed(tri,ident):
    # Corner-angle weighting prevents long, narrow mould triangles from
    # pulling a normal over an edge at the mouth of an injection port.
    a,b,c=tri.transpose(1,0,2)
    n=orient(tri)
    p=np.rint(tri.reshape(-1,3)*1e5)
    q=np.repeat(ident,3)
    code=np.c_[p,q]
    _,idx=np.unique(code,axis=0,return_inverse=True)
    idx=idx.flatten()
    w=np.zeros((len(tri),3))
    for j in range(3):
        x=tri[:,(j+1)%3]-tri[:,j]
        y=tri[:,(j+2)%3]-tri[:,j]
        w[:,j]=np.arccos(np.clip(np.sum(unit(x)*unit(y),axis=1),-1.,1.))
    accum=np.zeros((idx.max()+1,3))
    np.add.at(accum,idx,(w[:,:,None]*n[:,None,:]).reshape(-1,3))
    smooth=unit(accum[idx]).reshape(-1,3,3)
    clean=(np.sum(smooth*n[:,None,:],axis=2)>.796)&(ident[:,None]<12)
    return np.where(clean[:,:,None],smooth,n[:,None,:])

def geometry(solid,d,index):
    t,tag=read(solid.refine_to_length(1.22) if d else solid)
    keep=np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1)>1.e-8
    t=t[keep];tag=tag[keep]
    final=crushing(t,d,index)
    return dict(v=t,n=smoothed(t,tag),end=final,m=smoothed(final,tag),region=np.repeat(tag.astype('u1'),3),
           volume=solid.volume(),d=d)

def shapes():
    result=[]
    full=body()
    result.append(geometry(full,0,0))
    for index,(axis,off,d) in enumerate([
            ((.948,-.273,.182),.14,2.09),
            ((.86,.403,-.311),-.85,2.31),
            ((.239,-.141,.914),-.67,1.76)
        ]):
        q=rough_plane(20+index,axis,off,23.,27,.658,.761,seed=782)
        pair=cut(full,q)
        if min(m.volume() for m in pair)<120:raise ValueError('Unbalanced fracture')
        for p in pair:
            result.append(geometry(p,d,index+1))
    return result
def package(job,models):
    def clean(a):
        return np.concatenate([o[a].reshape(-1,3) for o in models])
    job.push('baseShape',clean('v'),False,.00061)
    job.push('bentShape',clean('end'),False,.00061)
    job.push('baseN',clean('n'),False,1/32765)
    job.push('bentN',clean('m'),False,1/32765)
    job.push('region',np.concatenate([o['region'] for o in models]))
    job.meta['shapes']=[dict(n=len(o['region']),dent=o['d']) for o in models]
if __name__=='__main__':
    parts=shapes()
    for j,o in enumerate(parts):
        print(j,o['v'].shape,round(o['volume'],3),o['end'].min((0,1)),o['end'].max((0,1)))
