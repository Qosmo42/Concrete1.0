"""Fracture templates for an annealed glass sphere between parallel plates.

A load history in the parent job sets the time and recoverable energy.
Model ring cracks as short polygonal sectors of the Hertzian cone. Continue
internal meridian planes through the poles, allow branching, and detach
thin lateral chips from the exterior. Each split conserves volume and
leaves convex parts for the subsequent contact calculation.
"""
import os
import numpy as np
from scipy.spatial import ConvexHull,QhullError

def unit(a):
    return a/np.linalg.norm(a)

class Cell:
    def __init__(self,p):
        x=np.asarray(p)
        surf=ConvexHull(x)
        if len(surf.vertices)<len(x):
            x=x[surf.vertices]
            surf=ConvexHull(x)
        self.vertices=x
        self.volume=surf.volume
        self.planes=surf.equations
        ix=surf.simplices.copy()
        a,b,c=np.swapaxes(x[ix],0,1)
        sign=(np.cross(b-a,c-a)*self.planes[:,:3]).sum(1)
        reverse=sign<0
        ix[reverse]=ix[reverse][:,[0,2,1]]
        self.facets=ix
        # A triangular diagonal on a flat fracture face is not an edge.
        # Ignoring it avoids very small splinters and unstable mass tensors.
        cross=np.einsum('ijk,ik->ij',self.planes[surf.neighbors,:3],self.planes[:,:3])
        use=(cross<.999999995)&(surf.neighbors<np.arange(len(ix))[:,None])
        row,col=np.where(use)
        self.edges=(surf.simplices[row,(col+1)%3],surf.simplices[row,(col+2)%3])
    def plane(self,normal,b,eps=.0001):
        normal=unit(normal)
        p=self.vertices
        proj=p@normal-b
        small=proj<=1e-10
        if small.all():return self,None
        if not small.any():return None,self
        i,j=self.edges
        clip=small[i]!=small[j]
        u=i[clip];v=j[clip]
        a=proj[u]/(proj[u]-proj[v])
        hit=p[u]+(p[v]-p[u])*a[:,None]
        sides=[]
        for k in [small,~small]:
            q=np.unique(np.vstack([p[k],hit]).round(10),axis=0)
            if len(q)<4:break
            try:s=Cell(q)
            except QhullError:break
            if s.volume<eps:break
            sides.append(s)
        if len(sides)==2 and abs(sides[0].volume+sides[1].volume-self.volume)<3.e-7:return sides
        return (self,None) if proj.mean()<0 else (None,self)
    def crack(self,normal,f=.5,eps=.000114):
        v=unit(normal)
        contact=self.vertices@v
        return [q for q in self.plane(v,contact.min()+np.ptp(contact)*f,eps) if q is not None]

def orb(n):
    j=np.arange(n)-n*.5+.5
    y=2*j/n
    r=np.sqrt(1-y*y)
    a=2.39996322972865332*j
    p=[np.c_[r*np.cos(a),y,r*np.sin(a)]]
    for count,d in [(1,0),(14,.032),(27,.081),(25,.122),(29,.196)]:
        t=np.arange(count)*2*np.pi/count
        for h in (-1,1):
            p.append(np.c_[np.cos(t)*d,t*0+h*np.sqrt(1-d*d),np.sin(t)*d])
    return Cell(np.vstack(p))
def sector(origin,axis,t):
    side=np.array([np.sin(t),0.,-np.cos(t)])
    side[1]=-np.dot(side,axis)
    v=unit(side)
    return v,origin@v

def pieces(root,rng,count,pole,split):
    u=rng.uniform
    center=np.array([u(-.031,.043),0.,u(-.038,.039)])
    axis=np.array([u(-.062,.047),1.,u(-.047,.043)])
    widths=rng.lognormal(0,.431,count).clip(.448,1.92)
    theta=np.r_[0,np.cumsum(widths)]*(2*np.pi/widths.sum())+u(0,2*np.pi)
    y=np.array([.0,1.,.0])
    # Rhythms of alternating narrow and broad segments are not locked
    # across specimens. One or both polar cones may be more developed.
    angle=u(.718,1.084,2)
    slopes=u(-.185,.185,2)
    for j in range(count):
        wedge,_=root.plane(*sector(center,axis,theta[j]))
        _,wedge=wedge.plane(*sector(center,axis,theta[j+1]))
        mid=theta[j]+(theta[j+1]-theta[j])*u(.27,.71)
        v=np.array([np.cos(mid),0.,np.sin(mid)])
        w=np.array([-v[2],0.,v[0]])
        # Branch one oblique plane from a primary longitudinal crack.
        if widths[j]>1.19 and u()<.59:
            primary=wedge.crack(w+u(-.83,.78)*v+y*u(-.3,.35),u(.266,.734))
        else:primary=[wedge]
        for piece in primary:
            core=piece
            for cap,s in enumerate([1.,-1.]):
                k=angle[cap]+slopes[cap]*np.cos(mid)+u(-.05,.05)
                n=v+y*(k*s)+w*u(-.127,.141)
                inner,outer=core.plane(n,(k+pole[cap])/np.linalg.norm(n),eps=.00043)
                if not outer or not inner:continue
                core=inner
                # Lateral cracks run back towards the free surface.
                if outer.volume<.026 or u()<.19:
                    yield outer,'cone'
                else:
                    sign=u(-1.,1.)
                    normal=v*.74+y*s*.884+w*.57*sign
                    sections=outer.crack(normal,u(.31,.783))
                    for i,part in enumerate(sections):
                        if part.volume>.028 and u()<split:
                            normals=[v+u(.2,1.3)*w-u(.356,1.23)*y*s,w+y*u(-.71,.64)]
                            for chip in part.crack(normals[int(u()>.47)],u(.239,.848)):
                                yield chip,'lateral'
                        else:yield part,'lateral' if i else 'cone'
            # Spalling from the two poles leaves a much coarser and less
            # fragmented region across the equator. Leave a large long edge.
            for s in (-1.,1.):
                n=y*s+u(-.39,.4)*v+u(-.66,.541)*w
                inner,outer=core.plane(n,u(.57,.87)/np.linalg.norm(n))
                if not outer or not inner:continue
                core=inner
                if outer.volume>.007 and u()<.612:
                    for bit in outer.crack(v*.94+w*u(-.9,.9)+y*u(-.6,.34),u(.208,.79)):
                        yield bit,'pole'
                else:yield outer,'pole'
            if core.volume<.12 or u()<.158:
                yield core,'meridian'
                continue
            direction=u(-1.09,1.09)*v+y+w*u(-1.82,2.54)
            for part in core.crack(direction,u(.25,.75)):
                if part.volume>.09 and u()<.69:
                    for chip in part.crack(v+u(-1.27,1.32)*w+y*u(-.327,.418),u(.22,.782)):
                        yield chip,'fork'
                else:yield part,'meridian'

def partition(r,seed,resolution=884,verbose=False):
    rng=np.random.default_rng(seed)
    root=orb(resolution)
    n=int(rng.integers(7,11) if r<14 else rng.integers(8,13))
    pole=rng.uniform(.048,.091,2)
    parts=list(pieces(root,rng,n,pole,rng.uniform(.27,.66)))
    err=abs(sum(p.volume for p,_ in parts)-root.volume)
    assert err<4.e-6,(err,n)
    pv=np.array([p.volume for p,_ in parts])/root.volume
    if verbose:
        print('seed',seed,'n',n,'parts',len(parts),'core volume',round(root.volume*3/(4*np.pi),6),
            'conservation %.3g'%err,'smallest %.3g'%pv.min(),'largest',np.round(np.sort(pv)[-6:],4),
            'triangles',sum(len(p.facets)for p,_ in parts))
    for j,(p,mode) in enumerate(parts):
        faces=p.facets
        tri=p.vertices[faces]
        mid=tri.mean(1)
        exterior=np.abs(mid@root.planes[:,:3].T+root.planes[:,3]).min(1)<1e-7
        # Keep all coordinates in the same canonical unit sphere. Only
        # vertices that actually belong to the original wall are rounded.
        shell=np.zeros(len(p.vertices),bool);shell[faces[exterior]]=True
        x=p.vertices*r
        x[shell]/=np.maximum(1e-14,np.linalg.norm(p.vertices[shell],axis=1,keepdims=True))
        tri=x[faces]
        # The exact interface planes remain valid inside the glass. The
        # spherical skin has been rounded and must not be used to infer
        # the halfspaces from the now very thin triangles along a rim.
        flat=p.planes[~exterior].copy()
        aa,bb,cc=np.swapaxes(p.vertices[p.facets[~exterior]],0,1)
        area=np.linalg.norm(np.cross(bb-aa,cc-aa),axis=1)
        normals=[]
        for k in np.argsort(-area):
            if area[k]<1.2e-7:continue
            n=unit(flat[k,:3])
            if any(np.dot(n,q)>.999994 for q in normals):continue
            normals.append(n)
        yield j,tri,exterior,p.volume*r**3,mode,np.array(normals)

if __name__=='__main__':
    for key in [52,87]:
        for i in range(7 if key==52 else 3):
            a=list(partition(12 if key==52 else 16,key*92173+i*1847,verbose=True))

def inertia(tri):
    # Exact simplex moments. Shift the spindle to the interior for better
    # conditioning when a small lateral flake lies far from the origin.
    origin=tri.mean((0,1))
    v=tri-origin
    V=np.linalg.det(v)/6.
    s=V.sum()
    T=v.sum(1)
    centroid=(T*V[:,None]).sum(0)/(4*s)
    second=(np.einsum('ij,ik,i->jk',T,T,V)+np.einsum('imj,imk,i->jk',v,v,V))/(20*s)
    second-=np.outer(centroid,centroid)
    tensor=np.eye(3)*np.trace(second)-second
    assert s>0 and np.linalg.eigvalsh(tensor)[0]>0
    return s,origin+centroid,tensor

def kinetic(seed,idx,r,D,elastic_j,material=2512.,resolution=None):
    # The released fraction is art directable. Gravity, Coulomb friction
    # and subsequent impacts are then integrated independently for each piece.
    mark=seed*92173+idx*1847
    rng=np.random.default_rng(mark+313)
    u=rng.uniform
    parts=[]
    fraction=(.104 if seed==52 else .079)*u(.78,1.26)*float(os.environ.get('GLASS_K','1'))
    for j,home,surface,volume,kind,planes in partition(r,mark,resolution or (1168 if r>14. else 813)):
        tri=home.copy()
        tri[:,:,1]*=(2*r-D-.025)/(2*r)
        vol,ctr,tensor=inertia(tri)
        m=vol*material*1.e-6  # g
        # Cone fragments leave the contact annulus at grazing angles.
        # Most of the radial impulse goes to the small lateral splinters.
        axis=unit(ctr*[1.,.01,1.])
        theta=np.arctan2(axis[2],axis[0])+u(-.41,.41)
        normal=u(-.37,.41)
        if kind=='pole':normal=u(-.061,.17)*-np.sign(ctr[1])
        if normal*ctr[1]>0:normal*=.34
        direction=unit(np.array([np.cos(theta),normal,np.sin(theta)]))
        power={'lateral':1.29,'pole':1.32,'cone':.986,'fork':.88,'meridian':.796}[kind]
        speed=u(.448,1.83)*power*(.054*r**3/vol)**.176
        velocity=direction*speed
        # The rotational energy is referenced to the part's actual radius
        # of gyration, not that of the original ball.
        axis=unit(rng.normal(size=3))
        spin=axis*speed*u(.034,.283)/np.sqrt(axis@tensor@axis)
        parts.append((tri,home,ctr,tensor,surface,velocity,spin,m,kind,planes))
    x=np.array([t[2] for t in parts])
    m=np.array([t[7] for t in parts])
    v=np.array([t[5] for t in parts])
    w=np.array([t[6] for t in parts])
    I=np.array([t[3] for t in parts])*m[:,None,None]
    x-=np.sum(x*m[:,None],0)/m.sum()
    v-=np.sum(v*m[:,None],0)/m.sum()
    P=np.zeros((3,3));A=np.zeros(3)
    for a,b,c,d,e in zip(m,x,v,w,I):
        P+=e+a*(np.eye(3)*(b@b)-np.outer(b,b))
        A+=e@d+a*np.cross(b,c)
    rate=np.linalg.solve(P,A)
    v-=np.cross(rate,x);w-=rate
    mechanical=.5e-9*(np.einsum('ij,ij,i->',v,v,m)+np.einsum('ij,ijk,ik->',w,I,w))
    scale=np.sqrt(elastic_j*fraction/mechanical)
    v*=scale;w*=scale
    check=.5e-9*(np.einsum('ij,ij,i->',v,v,m)+np.einsum('ij,ijk,ik->',w,I,w))
    assert np.linalg.norm(np.sum(v*m[:,None],0))<1e-6
    assert np.linalg.norm(np.sum(np.cross(x,v)*m[:,None]+(I@w[:,:,None])[:,:,0],0))<1e-6
    assert abs(elastic_j*fraction-check)<1e-8
    print('sphere',idx,len(m),'pieces','mass g %.4f'%m.sum(),'energy %.5f → %.5f J'%(elastic_j,check),
        'm/s',np.round(np.quantile(np.linalg.norm(v,axis=1),[0,.25,.5,.75,1])*.001,2),flush=True)
    for j,(tri,rest,ctr,tensor,surf,_,_,mass,mode,planes) in enumerate(parts):
        yield tri,rest,ctr,surf,v[j],w[j],mode,planes
