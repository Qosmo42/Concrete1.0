"""Common material coordinates on both sides of a longitudinal wood crack.
The two end-grain cuts, the live edge, and the adjacent split faces share
their boundary samples. Distances here are in millimetres.
"""
from process import *
from functools import lru_cache
from scipy.ndimage import map_coordinates,gaussian_filter
from scipy.spatial import ConvexHull
from dataclasses import dataclass
from scipy.spatial.transform import Rotation

def bands(v,keys):
    return np.interp(v,[k[0] for k in keys],[k[1] for k in keys])
@lru_cache(64)
def raw(key):
    return np.random.default_rng(key+827134).normal(size=(251,251))
def noise(a,b,k):
    x,y=np.broadcast_arrays(a,b)
    if not x.ndim:return float(map_coordinates(raw(k),[[x.item()],[y.item()]],order=1,mode='grid-wrap')[0])
    return map_coordinates(raw(k),[x,y],order=1,mode='grid-wrap')
def skin(u,y,r0,H,white,k):
    # Periodic in the angular coordinate even after domain warping.
    X=r0*np.cos(u)
    Z=r0*np.sin(u)
    def bump(c,f,g,signed=False):
        p=251.*c/(2*pi)
        return noise(u*p+f,y*g,k+c+(1000 if signed else 0))
    run=np.sin(6*u-.071*y)+.64*np.sin(2*u+.239*y)
    drift=run+.16*bump(1,0,.083)+.17*np.cos(17*u-y*.172+.21)
    ripple=.93*bump(1,.22*drift,.014)+.518*bump(2,.38*drift,.041)+.43*bump(3,.51*drift,.081)
    fine=bump(6,.66*drift,.31)
    polarity=-.59 if white else 1.
    slope=(3.25*np.cos(u+.441)+1.17*np.cos(2*u+.17)+1.23*np.cos(4*u-1.01)+.61*np.cos(7*u+.66)+.34*np.cos(17*u-.537))
    crown=slope*(.673 if white else .798)
    crown=crown+.37*np.sin(u+.029*y)-.39*np.cos(3*u-.022*y+.581)-.0041*y
    radius=r0+crown
    # Deep longitudinal seams divide the bark into irregular raised
    # scales. Several axial levels are broken across each other.
    fld=bump(1,.31*drift,.021,True)
    mid=bump(2,.69*drift,.089,True)
    offset=u*21.0+drift*.21+.23*fld+.044*mid
    fan=np.sin(offset)+.62*fld+.138*mid
    groove=np.exp(-np.abs(fan)*4.13)
    secondary=np.exp(-abs(.39+ripple)*6.27)
    boot=bump(1,.061*drift,.269,True)
    wet=clamp((.61-(.793*boot+.43*ripple))*.917)
    if not white:
        crag=(.29*ripple+.32*bump(1,0,.031)-groove*(.74+1.2*wet)-.64*secondary+.116*fine)
        # Bark around an occluded branch collar.
        spot=np.hypot((u-.363+pi)%(2*pi)-pi,(y-61.)*.0181)*48.
        ridge=np.exp(-(spot/10.)**2)
        radius+=crag+ridge*(2.88+.646*np.sin(1.041*spot))
        attr=clamp(.123+.77*groove+.34*secondary-.073*ripple+.14*wet)
        raised=clamp(.52+.153*crag+.085*wet)
    else:
        # Smooth papery birch periderm, dark horizontal lenticels and
        # peeled back strips drift across very shallow vertical furrows.
        sweep=y*.537+.674*np.sin(3*u+.066*y)+.23*drift
        layer=noise(9.94*np.sin(u),sweep+.78*np.cos(u),k+816)
        layer2=noise(3.22*np.cos(u),sweep*.68+.36*np.sin(u),k+381)
        sheet=.171*np.sin(sweep*1.53)+.226*layer+.073*layer2
        scar=np.exp(-abs(np.sin(1.2*sweep)+.19*mid)*4.)*smooth((layer+.11)/.87)
        radius+=.29*ripple+.063*fine-.144*groove+sheet-scar*.447
        attr=clamp(.169+.19*groove+.053*ripple+.85*scar-.061*layer2)
        raised=clamp(.5+sheet*.309-.36*scar+.077*mid)
    # A few flakes were torn off when the billet was sawn to length.
    edge=smooth(1.-np.minimum(y,H-y)/1.86)
    radius-=edge*(.326+.737*clamp(.61*fine+.5*attr))
    return radius,attr,raised

def cleft(z,y,H,k):
    d=H-y
    drift=1.11*np.sin(z*.111+y*.023)+.029*d+.793*np.cos(.064*y+.48)
    s=z+drift+.42*noise(z*.061,y*.027,k+14)
    a=noise(s*.087,y*.0081,k+11)
    b=noise(s*.245,y*.015,k+1)
    f=noise(s*1.72,y*.061,k+2)
    c=noise(s*4.14,y*.199,k+3)
    chip=noise(s*.541,y*.087,k+5)
    # Thin torn terraces run parallel to the original axial fibre even
    # across an annual ring. The blade enters along a smooth sawn line.
    h=1.07*a+.461*b+.57*np.tanh(b*19.)+.191*f+.081*c+.48*np.tanh(3.2*(chip*.461+.61*f))
    h+=.641*np.sin(.063*d+.16)-.31+.427*np.sin(.173*s)
    return (3.16*np.tanh(h*.32))*smooth(d/22.)+.077*smooth(d/3.15)*np.sin(s*2.4)

def warp(x,y,z,H,white,k):
    x=x+np.exp(-(x/13.4)**2)*cleft(z,y,H,k+115)
    if white:z=z+np.exp(-(z/12.8)**2)*cleft(x,y,H,k+141)
    return x,z

def full_circle(a):return (a+pi)%(2*pi)-pi

def cavity(p,k):
    # Sixteen one-sided elevation horizons on the actual fracture. Also
    # keep the signed relief at two scales so the two mating surfaces
    # do not share baked black spots.
    m,n,_=p.shape
    if k in (1,2):
        return np.dstack([np.zeros((m,n)),np.full((m,n),.5),np.full((m,n),.5)])
    if k==0:v=np.hypot(p[...,0],p[...,2])
    else:
        tangent=p[m//2,-1]-p[m//2,0]
        normal=np.array([tangent[2],0.,-tangent[0]])*(1. if k==3 else -1.)
        normal/=np.linalg.norm(normal)
        v=p@normal
    shadow=np.zeros_like(v)
    rows=np.arange(m);cols=np.arange(n)
    for y,x in [(1,0),(-1,0),(1,1),(-1,1),(1,-1),(-1,-1),(0,1),(0,-1)]:
        near=None
        for d in (1,2,4,7,12,22):
            h=np.clip(rows+d*y,0,m-1)[:,None]
            l=np.clip(cols+d*x,0,n-1)[None,:]
            delta=p[h,l]-p
            dist=np.sum(delta**2,axis=2)
            sine=(v[h,l]-v)/np.sqrt(.0225+dist)
            sine*=1./(1.+dist*.0051)
            near=np.maximum(near,sine) if near is not None else sine
        shadow+=np.maximum(.0,near)
    small=v-gaussian_filter(v,.927)
    wide=v-gaussian_filter(v,(4.92,5.75))
    return clamp(np.stack([shadow*.163,.5+small*.89,.5+wide*.27],axis=-1))

class Billet:
    def __init__(self,seed,quality=1):
        self.seed=seed
        self.white=white=seed==69
        self.count=4 if white else 2
        self.H=97.41 if white else 110.78
        self.R=49.57 if white else 46.76
        self.density=628 if white else 522
        self.N=int(np.ceil(576*quality/4))*4
        self.nR=int(104*quality)
        self.nY=int(142*quality)
        self.shells=[]
        self.vertices=[];self.features=[];self.patches=[];self.cavity=[]
        self.y=self.H*np.linspace(0,1,self.nY+1)
        self.r=np.linspace(0,1,self.nR+1)
        self.normals=[]
        self.start=0. if white else -.5*pi
        self.angle=2*pi/self.count
        self.tip=.17 if white else .143
        self.cot=.307 if white else .271
        self.half=16.23 if white else 17.17
        self.wide=self.R+6.54
        self.mount=self.H+4.8
        self.bevel=.928
    def profile(self):
        shoulder=(self.half-self.tip)/self.cot
        return [[0,self.tip],[.518,self.tip+self.cot*.518],[shoulder-.861,self.half-.861*self.cot],
                [shoulder-.308,self.half-.112],[shoulder+.43,self.half],[self.mount+.34,self.half]]
    def rim(self,a,y):
        return skin(full_circle(a),y,self.R,self.H,self.white,self.seed)
    def point(self,a,y,r,outer=None):
        radius,scar,fat=outer or self.rim(a,y)
        X,Z=warp(r*radius*np.cos(a),y,r*radius*np.sin(a),self.H,self.white,self.seed)
        coord=np.stack(np.broadcast_arrays(X,y,Z),axis=-1)
        detail=np.stack(np.broadcast_arrays((1-r)*radius,scar,fat),axis=-1)
        return coord,detail
    def skin(self,i):
        u=np.linspace(self.start+i*self.angle,self.start+(i+1)*self.angle,self.N//self.count+1)
        Y=self.y[:,None]
        R=self.r[:,None]
        A=u[None,:]
        depth=self.r[None,:]
        # One group per sector. Adjacent sectors evaluate identical
        # material coordinates on their common split face.
        surfaces=[]
        def patch(k,a,y,r,reverse):
            radial=self.rim(a,y)
            v,labels=self.point(a,y,r,radial)
            self.patches.append([i,k,*v.shape[:2],int(reverse)])
            surfaces.append(v.reshape(-1,3))
            self.features.append(labels.reshape(-1,3))
            self.cavity.append(np.rint(cavity(v,k)*255).astype('u1').reshape(-1,3))
        patch(0,A,Y,1.,False)
        patch(1,A,self.H,R,True)
        patch(2,A,0.,R,False)
        patch(3,A[:,0:1],Y,depth,False)
        patch(4,A[:,-1:],Y,depth,True)
        v=np.vstack(surfaces)
        return v
    def generate(self):
        self.mesh=[];self.hu=[];self.index=[];self.mass=[]
        for i in range(self.count):
            a=self.start+(i+.5)*self.angle
            n=np.array([np.cos(a),0.,np.sin(a)])
            self.normals.append(n)
            p=self.skin(i)
            vertices=np.rint(p/.004)*.004
            h=ConvexHull(vertices)
            whole=vertices[h.vertices].copy()
            # Use the actual extremal samples in the support envelope.
            # Deduplicate coplanar points left by the plane cuts.
            self.mesh.append(vertices)
            self.hu.append(whole)
            self.mass.append(h.volume*self.density*1.e-6)
        self.normals=np.stack(self.normals)
        return self
    def save(self,c):
        c.push('liveEdge',np.vstack(self.mesh),False,[.004,.004,.004])
        c.push('periderm',np.vstack(self.features),False,[.002,.00004,.00004])
        c.push('cavity',np.vstack(self.cavity))
        c.meta.update(wood=self.patches,white=self.white,height=self.H,radius=self.R,density=self.density,
            normal=self.normals.tolist(),lead=self.tip,ratio=self.cot,halfWidth=self.half,width=self.wide,
            post=self.mount,profile=self.profile(),rings=self.nR,slices=self.nY)
if __name__=='__main__':
    for k in [52,69]:
        b=Billet(k).generate()
        print(b.H,b.R,b.mass,list(map(len,b.mesh)),list(map(len,b.hu)))
        print([x.min(0) for x in b.hu])
