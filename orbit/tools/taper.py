"""Periodic fracture diagram on a thin fluted frustum, in its unrolled
material chart. Match cap interfaces to the cells that actually touch."""
from wafers import *
from shapely import Point
from scipy.spatial import Voronoi

def skirt(b,plate,joint,caps,solids,small,seed,amplitude=1.):
    H=b['H'];tilt=b['tilt'];g=b['gauge'];wall=b['wall'];rt=b['rt'];rb=b['rb'];o=b['o']
    r=(rb+rt-wall)*.5
    radius=lambda y:rb+(rt-rb)*y/H-wall*.5
    around=lambda t:np.array([np.sin(t),0.,np.cos(t)])
    def world(t,y):return o+around(t)*radius(y)+[0.,y,0.]
    L=pi*2*r
    rng=np.random.default_rng(7753*seed+67*b['id']+762)
    u=rng.uniform
    n=int(os.getenv('WALL',33 if small else 49))
    minimum=np.sqrt((H-2*g)*L/n)*.53
    seeds=[]
    for _ in range(2000):
        x=u(0,L);y=u(g+.21,H-g-.21)
        if any(min(abs(x-a),L-abs(x-a))**2+(y-z)**2<minimum**2 for a,z in seeds):continue
        seeds.append([x,y])
        if len(seeds)>=n:break
    s=np.array(seeds)
    pts=np.vstack([s,s+[L,0.],s-[L,0.]])
    pts=np.vstack([pts,pts*[1.,-1]+[0.,2*g],pts*[1.,-1]+[0.,2*(H-g)]])
    vor=Voronoi(pts)
    edges={}
    for k in range(n):
        poly=vor.regions[vor.point_region[k]]
        assert -1 not in poly
        polygon=wind(Polygon(vor.vertices[poly]),1.)
        pts=np.array(polygon.exterior.coords)[:-1].copy()
        pts[:,1]=np.clip(pts[:,1],g,H-g)
        coords=pts.copy();coords[:,0]=tilt+coords[:,0]/r
        cx,cy=polygon.centroid.coords[0];theta=tilt+cx/r
        radial=around(theta)
        tangent=around(theta+pi*.5)
        normal=unit(radial*H-[0.,rt-rb,0.])
        upward=np.cross(normal,tangent)
        basis=np.column_stack([tangent,normal,-upward])
        corners=np.array([world(x,y) for x,y in coords])
        center=world(theta,cy)
        # A contact slab under the centre surface. Trim its two ends to
        # clear the caps even when the wall has a strong draft angle.
        inset=np.dot(corners.mean(axis=0)-center,radial)
        center+=clamp1(inset*.48,-.521,.151)*radial
        coords2=corners.copy()
        coords2[:,1]=np.clip(corners[:,1],o[1]+g+.261,o[1]+H-g-.261)
        uv=((coords2-center)@basis)[:,[0,2]]
        # Intersect the full sloping prism with both cap support
        # planes. Some cells have an oblique tip near a cap, so clipping
        # the chart y alone is insufficient.
        extent=abs(normal[1])*wall*.483+.041
        lowCap=o[1]+g+extent
        highCap=o[1]+H-g-extent
        if os.getenv("CAP_GUARD","1")=="1":uv[:,1]=np.clip(uv[:,1],(center[1]-highCap)/upward[1],(center[1]-lowCap)/upward[1])
        i=plate(b,2,coords,center,basis,uv,wall*.966,halo=.164)
        for a,z in zip(coords,np.roll(coords,-1,axis=0)):
            da0,da1=a;db0,db1=z
            d0,d1=world(*a),world(*z)
            W=np.linalg.norm(d0-d1)
            if W<.378:continue
            if abs(da1-db1)<.0001 and (abs(da1-g)<.001 or abs(da1-H+g)<.001):
                j=int(da1>H*.5)
                mapping={}
                for fraction in (.1,.3,.5,.7,.9):
                    az=da0+fraction*(db0-da0)
                    rp=Point(np.array([np.sin(az),np.cos(az)])*radius(da1))
                    peer=min(caps[j],key=lambda val:val[0].distance(rp))[1]
                    mapping.setdefault(peer,[]).append(az)
                for peer,vals in mapping.items():
                    az=float(np.mean(vals))
                    G=unit(normal+[0.,1. if j else -1.,0.])
                    length=np.linalg.norm(center-solids[peer]['center'])
                    joint(peer,i,world(az,da1),around(az+pi*.5),G,length,g,W*len(vals)/5,1.056*amplitude)
            else:
                key0=tuple(np.round(d0,6));key1=tuple(np.round(d1,6))
                if (key1,key0) in edges:
                    j=edges.pop((key1,key0))
                    ell=np.linalg.norm(center-solids[j]['center'])
                    N=unit(normal+solids[j]['plane'][:,1])
                    joint(j,i,.5*(d0+d1),d1-d0,N,ell,wall,W,.977*amplitude)
                else:edges[key0,key1]=i
    assert not edges,(len(edges),edges)
def clamp1(a,l,h):return max(l,min(a,h))
