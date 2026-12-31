"""Moulded cup shell. Material coordinates survive bending and fracture.
Cap and skirt charts sample the same scalloped surface. Distinct inner
faces, broken sections and the original moulding get separate normals."""
from cups import *

def normalize(v):return v/np.maximum(1.e-10,np.linalg.norm(v,axis=-1,keepdims=True))
def flavour(b,angle,y):
    phi=b['spin'];v=y/b['H'];phase=b['seg']*3*(angle-b['tilt'])+.038*np.sin(3*pi*v+angle*2)
    # A folded liner has a deep narrow groove and a rounded crown.
    crimp=.38*np.cos(phase)-.102*np.cos(phase*2)+.042*np.cos(phase*3)
    wobble=.054*np.sin(4*angle+v*2+phi)+.041*np.cos(angle*7.-v*3+phi)+.018*np.cos(16*angle+v*5-phi)
    return (crimp*(.773+.227*v)+wobble)
def edge_y(b,theta,upper):
    m=b['marks']
    return (b['H']-b['gauge'] if upper else b['gauge'])+.39*np.sin(theta*8-m)+.213*np.sin(theta*17+m)+.081*np.sin(theta*42.-m)+.053*np.cos(theta*73+m)
def chart(b,kind,u,t):
    x,z=u.T
    g=b['gauge'];H=b['H'];wall=b['wall']
    if kind==2:
        angle=x
        v=(z-g)/(H-2*g)
        y=z+(1.-v)*(edge_y(b,angle,False)-g)+v*(edge_y(b,angle,True)-H+g)
        r=b['rb']+(b['rt']-b['rb'])*y/H-wall*t+flavour(b,angle,y)*(1-t*.93)
    else:
        rho=np.hypot(x,z)
        R=b['rt'] if kind else b['rb']
        edge=R-rho
        angle=np.arctan2(x,z)
        mix=smooth((2.4-edge)/2.2)
        phi=b['marks']
        # Circular traces of the final pour. Keep the slightly raised lip,
        # a shallow meniscus and the asymmetry of a scraped mould.
        if kind:
            swirl=(.166*np.sin(rho*1.26+angle*.0+phi)+.085*np.cos(.93*rho+angle*2+phi))*smooth(rho/5)
            melt=(.147*np.sin(x*.41-z*.22+phi)+.21*np.cos(z*.32+.19*x+phi)+swirl+.19*np.sin(.71*rho+angle*(2+b["id"]%2)+phi)*smooth(rho/5))
            face=H-(1.-mix)*(.517+.52*melt)-.021*(1+np.sin(angle*17.+phi))*mix
            inside=H-g-.01
        else:
            face=(1.-mix)*(.032+.027*np.cos(.61*x+phi)*np.sin(.524*z-x*.146))
            inside=g+.01
        inside+=(edge_y(b,angle,kind)-inside)*mix
        y=face*(1.-t)+inside*t
        # The front edge curls over into a small fillet.
        fillet=.284*(1.-smooth(t/.138))*(1.-smooth(edge/.39))
        r=rho+(y/H-kind)*(b['rt']-b['rb'])*mix+flavour(b,angle,y)*(1.-smooth(edge/1.06))-fillet
    return np.c_[np.sin(angle)*r,y,np.cos(angle)*r]

def grid(b,p):
    kind=p['kind'];side=kind==2;R=b['rt'] if kind else b['rb'];g=b['gauge'];H=b['H']
    flags=[];edge=[];norm=[];border=[]
    src=p['xy']
    # Both neighbours evaluate the same fine jagged crack in physical
    # coordinates. The edges of the mould are not cuts.
    for a,z in zip(src,np.roll(src,-1,axis=0)):
        v=z-a
        step=np.array([.5*(b['rt']+b['rb']),1.]) if side else np.ones(2)
        length=np.linalg.norm(v*step)
        if length<1.e-6:continue
        if side:
            factory=False
            lip=(abs(a[1]-z[1])<1.e-6 and (abs(a[1]-g)<.0001 or abs(a[1]-H+g)<.0001))
        else:
            factory=min(np.linalg.norm(a),np.linalg.norm(z))>R-.02 and length<1.46
            lip=False
        samples=max(1,round(length/(.249 if factory or side else .457)))
        f=np.arange(samples)/samples
        q=a+f[:,None]*v
        if not side and factory:q=normalize(q)*R
        d=unit(v*step)
        n=np.array([d[1],-d[0]])
        xyz=chart(b,kind,q,np.zeros(len(f)))
        x,y,w=xyz.T
        rough=np.c_[.081*np.sin(1.396*x+3.02*w+.749*y)+.044*np.sin(6.21*x+2.91*y),
                    .087*np.cos(3.479*x-1.786*w+y*.659)+.071*np.cos(5.471*w+y*2.42)]
        rough*=np.minimum(1.,length/1.83)*np.sin(pi*f[:,None])**.491*(1.92 if side else 1.17)
        if not factory and not lip:
            # On a handed edge both faces of the same crack agree.
            q+=rough/step
        edge.append(q);norm.extend([n]*samples);flags.extend([int(factory)]*samples);border.extend([int(lip)]*samples)
    edge=np.concatenate(edge)
    flags=np.asarray(flags);border=np.asarray(border);n=len(edge);norm=np.asarray(norm)
    center=np.asarray(Polygon(src).centroid.coords)[0]
    # Surface parameterization. Average axial thickness layers can shrink
    # as the shell is compressed. Discontinuities occur at true cracks.
    points=[];indices=[];bits=[]
    I=np.arange(n);J=(I+1)%n
    def strip(k,l,flip=False):
        tri=np.vstack([np.c_[k+I,l+I,k+J],np.c_[k+J,l+I,l+J]])
        indices.append(tri[:,::-1] if flip else tri)
    def add(xyz,typeId,edgeValue):
        k=sum(len(a) for a in points)
        points.append(xyz)
        bits.append(np.c_[np.broadcast_to(typeId,len(xyz)),np.broadcast_to(edgeValue,len(xyz))])
        return k
    for inside in (0,1):
        last=-1
        # Fan rings sample the waviness without a centre pole.
        reach=np.max(np.linalg.norm((edge-center)*([R,1.] if side else [1.,1.]),axis=1))
        count=max(4,round(reach/(.42 if side else .823)))
        faceCenter=add(chart(b,kind,center[None,:],np.array([inside])),inside,7.)
        for f in np.r_[np.arange(1,count)/count,.974,1.]:
            q=center+(edge-center)*f
            v=chart(b,kind,q,np.full(n,inside))
            edgeDist=(1.-f)*np.linalg.norm((edge-center)*([R,1.] if side else [1.,1.]),axis=1)
            k=add(v,inside,edgeDist+.4*(flags+border))
            if last<0:indices.append(np.c_[np.full(n,faceCenter),k+I,k+J])
            else:strip(last,k)
            last=k
    last=-1
    w=np.minimum(np.roll(flags,1),flags)
    for t in [0.,.052,.131,.318,.549,.816,1.]:
        v=chart(b,kind,edge,np.full(n,t))
        x,y,z=v.T
        # The new faces chip transversely, exposing short conchoidal pits.
        f=.124*np.sin(x*3.22+z*1.517+y*2.63)+.071*np.cos(z*4.91-y*3.78)
        v+=np.sin(t*pi)*(1-w[:,None])*(f[:,None]*np.array([.91,.68,.79]))
        k=add(v,(1.-w)*2.,np.full(n,min(t,1-t)*g)+.35*w)
        if last>=0:strip(last,k)
        last=k
    v=np.concatenate(points);tri=np.concatenate(indices)
    tag=np.concatenate(bits)
    # Orient each triangle toward the relevant side of the original solid,
    # including inward facing back planes and conical skirts.
    u=v[tri];a=u[:,1]-u[:,0];e=u[:,2]-u[:,0];N=np.cross(a,e)
    test=(u.mean(1)+b['o']-p['center'])
    # Per-face reference normals. The centre-of-mass test is used only on
    # the sawtooth fractures to avoid seams on moulded flutes.
    d=np.sum(N*test,axis=1)
    flip=d<0
    exposed=(tag[tri[:,0],0]==0)&(tag[tri[:,1],0]==0)&(tag[tri[:,2],0]==0)
    for inner in (0,1):
        mask=(tag[tri[:,0],0]==inner)&(tag[tri[:,1],0]==inner)&(tag[tri[:,2],0]==inner)
        if side:
            m=u.mean(1)
            flip[mask]=((N[:,0]*m[:,0]+N[:,2]*m[:,2])*(1.-2.*inner)<0)[mask]
        elif inner==1:flip[mask]=(N[:,1]*(1.-2.*kind)<0)[mask]
        else:
            m=(np.minimum.reduce(np.linalg.norm(u[:,:,[0,2]],axis=2),axis=1)<R-.84)
            flip[mask&m]=(N[:,1]*(2.*kind-1.)<0)[mask&m]
    tri[flip]=tri[flip,::-1];N[flip]*=-1.
    normal=np.zeros_like(v)
    for k in range(3):np.add.at(normal,tri[:,k],normalize(N))
    normal=normalize(normal)
    local=(v+b['o']-p['center'])@p['plane']
    shade=normal@p['plane']
    return local,shade,v,tag,tri
def bake(c,parts,info):
    offsets=[];allv=[];alls=[];allr=[];allt=[];alli=[];n=0
    for p in parts:
        b=info['cups'][p['layer']]
        v,s,r,t,idx=grid(b,p)
        offsets.append([p['index'],n,len(v)])
        allv.append(v);alls.append(s);allr.append(r);allt.append(t)
        alli.append(idx+n);n+=len(v)
    print('vertices',n,'triangles',sum(len(i) for i in alli))
    c.push('bodies',np.asarray(offsets,'<u4'))
    c.push('chocolate',np.concatenate(allv),precision=.000872)
    c.push('normals',np.concatenate(alls),precision=1/32766)
    c.push('mould',np.concatenate(allr),precision=.00127)
    c.push('finish',np.concatenate(allt).astype('f'))
    c.push('cells',np.concatenate(alli).astype('<u4'))
