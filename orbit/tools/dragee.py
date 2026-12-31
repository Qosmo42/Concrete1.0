"""Closed convex cells for candy coated chocolate lentils. A second family
of shallow cuts allows flakes of the sugar layer to detach independently
of the fractures that travel through the chocolate."""
from process import *
from scipy.optimize import linprog
from scipy.spatial import HalfspaceIntersection,ConvexHull
from scipy.spatial.transform import Rotation
from shapely.geometry import Polygon
from itertools import combinations
import os,pickle,subprocess
HERE=ROOT/'orbit/tools/dragee'
PROGRAM=BAKE/'bin/dragee'
def opt(name,v):return float(os.getenv(name,v))
def unit(v):return v/np.linalg.norm(v,axis=-1,keepdims=True).clip(1.e-13)
def support(p,a):
    # Dual of a solid of revolution with Lamé exponent a.
    q=a/(a-1.)
    return ((p[...,0]**2+p[...,2]**2)**(q*.5)+abs(p[...,1])**q)**(1./q)
def profile(fine,a):
    count,around=(32,64) if fine else (10,18)
    t=np.arange(around)*2*pi/around
    z=np.linspace(-pi/2.,pi/2,count+1)[1:-1]
    # Sample more normals around the flatter poles of the lentil.
    t,z=np.meshgrid(t,z)
    t=t.ravel();z=z.ravel()
    n=np.c_[np.sin(t)*np.cos(z),np.sin(z),np.cos(t)*np.cos(z)]
    n=np.r_[n,[[0.,-1.,0.],[0.,1.,0.]]]
    dist=support(n,a)
    # Collision planes sit just inside the high-resolution outer surface.
    if not fine:dist-=.00233+.0084*(1.-np.abs(n[:,1])**2)
    return np.c_[n,-dist]
def group(center,axis):
    e=unit(np.cross(axis,[.637,1.,.873] if abs(axis[0])<.45 else [.0,.51,1.]))
    return np.stack([e,np.cross(axis,e)]).T
def cut_cell(E,F,cc,scale):
    plane=np.concatenate([E,F])
    slack=plane[:,:3]@cc+plane[:,3]
    assert np.max(slack)<0
    hs=HalfspaceIntersection(plane,cc)
    raw=hs.intersections*scale
    # Qhull can report coincident vertices when four planes meet.
    p,k,b=np.unique(np.round(raw,9),axis=0,return_index=True,return_inverse=True)
    p=raw[k]
    poly={}
    for i,facet in enumerate(hs.dual_facets):
        for j in facet:poly.setdefault(j,set()).add(b[i])
    faces=[];outside=[]
    for j,vs in poly.items():
        if len(vs)<3:continue
        ix=np.array(sorted(vs),dtype=int)
        loc=p[ix];center=loc.mean(0)
        n=unit(plane[j,:3]/scale)
        xy=(loc-center)@group(center,n)
        ids=np.argsort(np.arctan2(xy[:,1],xy[:,0]))
        faces.append(dict(ix=ix[ids],key=j-len(E),normal=n))
        if j<len(E):outside.extend(ix)
    return p,faces

def properties(p,faces):
    tri=np.asarray([[f['ix'][0],j,k] for f in faces for j,k in zip(f['ix'][1:-1],f['ix'][2:])])
    a=p[tri]
    # Integrate the first and second moments exactly over signed tets.
    norm=np.cross(a[:,1],a[:,2])
    v=np.sum(norm*a[:,0],1)/6.
    V=v.sum()
    center=np.sum(v[:,None]*a.sum(1),0)*(.25/V)
    b=a-center
    v=np.sum(b[:,0]*np.cross(b[:,1],b[:,2]),1)/6.
    u=b.sum(1)
    M=np.einsum('i,ija,ijb->ab',v,b,b)+np.einsum('i,ia,ib->ab',v,u,u)
    inertia=(np.eye(3)*np.trace(M)-M)*(.05/V)
    moments,basis=np.linalg.eigh(inertia)
    if np.linalg.det(basis)<0:basis[:,2]*=-1
    assert (moments>.00001).all() and V>.01
    return center,V,moments,basis

def template(seed,R=7.883,H=3.857,G=2.301,coat=10,core=9):
    rng=np.random.default_rng(seed*47809+65);u=rng.uniform
    r=np.array([R,H,R])
    nx=profile(True,G);bx=profile(False,G)
    angle=u(0,6.28)
    i=np.arange(coat)
    y=(2.*i+1.)/coat-1.
    t=i*2.39996323+angle
    d=np.sqrt(1.-y*y)
    planes=unit(np.c_[np.cos(t)*d,y,np.sin(t)*d]+u(-.039,.039,(coat,3)))
    limit=support(planes,G)-u(.091,.163,coat)
    # Each flake has a slightly different thickness. The remaining inner
    # polyhedron is divided by a 3-D power diagram with staggered seeds.
    sites=[]
    for j in range(core):
        if j==0:w=u(-.19,.19,3)
        elif j==1:w=u(-.25,.25,3)+[.04,.57,.076]
        else:
            t=(j-2)*2*pi/(core-2)+angle+u(-.198,.192)
            y=(1. if j%2 else -1.)*u(.128,.493)
            dist=u(.481,.707)
            w=np.array([np.sin(t)*dist,y,np.cos(t)*dist])
        sites.append(w)
    sites=np.array(sites)
    caps=np.c_[planes,-limit]
    cells=[];cuts={}
    for k in range(coat+core):
        skin=k<coat
        if skin:
            P=caps[:k+1].copy()
            P[k]*=-1
            ids=np.arange(k+1)
        else:
            j=k-coat
            m=np.delete(np.arange(core),j)
            normal=unit(sites[m]-sites[j])
            dist=np.sum(normal*(sites[m]+sites[j]),1)*.5
            P=np.r_[caps,np.c_[normal,-dist]]
            ids=np.r_[np.arange(coat),coat+np.minimum(j,m)*core+np.maximum(j,m)]
        tests=np.r_[bx,P]
        ok=linprog([0,0,0,-1],np.c_[tests[:,:3],np.ones(len(tests))],-tests[:,3],bounds=(None,None),method='highs')
        assert ok.success and ok.x[-1]>.002
        center=ok.x[:3]
        coords,faces=cut_cell(nx,P,center,r)
        proxy,facets=cut_cell(bx,P,center,r)
        C,V,J,B=properties(coords,faces)
        pts=(proxy-C)@B
        # A small clearance only on the proxy. Both visible pieces meet
        # at precisely the same material-space coordinates before rupture.
        pts*=.9967 if skin else .9986
        for f in faces:
            if f['key']>=0:
                key=ids[f['key']]
                cuts.setdefault(key,[]).append((k,f['normal'],coords[f['ix']]))
                f['key']=int(key)
            else:f['key']=-1
        cells.append(dict(center=C,V=V,moments=J,axes=B,points=coords,faces=faces,
            hull=pts,loops=[list(f['ix']) for f in facets],skin=skin))
    return adhesion(cells,cuts,R,H,G)
def adhesion(cells,cuts,R,H,G):
    links=[]
    for key,contact in cuts.items():
        for (i,n,A),(j,h,B) in combinations(contact,2):
            if np.dot(n,h)>-.996:continue
            o=A.mean(0);plane=group(o,n)
            sec=Polygon((A-o)@plane).intersection(Polygon((B-o)@plane))
            area=sec.area
            if area<.238:continue
            pos=np.array(sec.centroid.coords)[0]@plane.T+o
            bound=sec.minimum_rotated_rectangle
            edges=np.diff(np.asarray(bound.exterior.coords),axis=0)
            lengths=np.linalg.norm(edges,axis=1)
            L=lengths.max()
            U=plane@unit(edges[np.argmax(lengths)])
            width=L*np.sqrt(area/np.prod(lengths[:2]))
            t=area/width
            # n points from the first to the second cell. The existing
            # elastic joint basis expects n = cross(transverse,along).
            normal=np.cross(U,n)
            arm=np.linalg.norm(cells[i]['center']-cells[j]['center'])
            links.append(dict(a=i,b=j,pos=pos,axis=U,n=normal,area=area,t=t,w=width,L=arm,
                             sugar=bool(cells[i]['skin'] or cells[j]['skin'])))
    return dict(R=R,H=H,t=G,pieces=cells,links=links)
def report(c):
    for k in ['V','hull','faces','loops']:
        values=[p[k] if k=='V' else len(p[k]) for p in c['pieces']]
        print(k,np.round(np.quantile(values,[0,.1,.6,.98,1]),4),np.sum(values))
    print('links',len(c['links']),'largest face',max(len(q) for p in c['pieces'] for q in p['loops']))
if __name__=='__main__':report(template(95))
