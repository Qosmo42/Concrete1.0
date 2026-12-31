"""Fluted chocolate cups. The ridged shell is cut in its material chart,
with shared fold and fracture lines on the crown and on the base. The
inside is a second, yield-limited cohesive mass, coupled to each wall."""
from wafers import *
from shapely import Point
BINARY=BAKE/'bin/cup'

def compile_paste():
    if not BINARY.exists() or any(p.stat().st_mtime>BINARY.stat().st_mtime for p in HERE.glob('*')):
        BINARY.parent.mkdir(parents=True,exist_ok=True)
        subprocess.run(['clang++','-std=c++20','-O3','-DFILLED','-ffp-contract=fast','-framework','Accelerate',str(HERE/'solve.cpp'),'-o',str(BINARY)],check=True)

def choice(name,default):
    return float(os.getenv(name,default))

def lattice(c,info,b):
    # Densely packed interlocking strata. The hcp unit cell fixes the
    # volume of an interior quadrature grain. Tiny radius perturbations
    # prevent coherent slip across an entire layer.
    u=c.u;g=b['gauge'];H=b['H']-g*2
    N=int(os.getenv('LAYERS',5 if c.seed==52 else 6))
    rad=H/(2+np.sqrt(8./3.)*(N-1)+.097)
    off=rad*np.sqrt(8./3.)
    h=np.arange(N)*off+(b['H']-off*(N-1))/2
    cols=[]
    phase=u(-pi,pi)
    R=np.array([[np.cos(phase),-np.sin(phase)],[np.sin(phase),np.cos(phase)]])
    for j,y in enumerate(h):
        radius=b['rb']+(b['rt']-b['rb'])*y/b['H']-b['wall']
        a,bb=np.meshgrid(np.arange(-21,22),np.arange(-21,22))
        xz=np.c_[a.ravel()*2.+bb.ravel()%2+j%2,bb.ravel()*np.sqrt(3.)+j%2/np.sqrt(3.)]
        xz+=u(-.007,.007,xz.shape)
        xz=xz@R*rad
        for x,z in xz[np.linalg.norm(xz,axis=1)<radius-rad-.137]:
            r=rad*u(.975,1.013)
            p=np.array([x,y,z])+b['o']
            cols.append([*p,r,4*np.sqrt(2)*r**3*.00119*info['mass'],b['id']])
    b['volume']=sum(4*np.sqrt(2)*p[3]**3 for p in cols)
    b['rad']=rad
    return cols

def chocolates(c):
    u=c.u
    small=c.seed==52
    N=int(os.getenv('CUPS',3 if small else 1))
    info=dict(die=choice('DIE',43.1 if small else 37.2),mass=choice('SCALE',18.7),
              cups=[],white=not small,ridged=True)
    solids=[];joints=[];kernels=[]
    def joint(i,j,C,along,N,L,t,width,scale=1.):
        S=unit(N)
        link=unit(along-S*np.dot(S,along))
        if np.dot(np.cross(S,link),solids[j]['center']-solids[i]['center'])<0:link=-link
        strength=u(.79,1.43)*(.73 if small else 1.05)*scale
        E=u(164.,347.)*choice('ELASTIC',1.)
        joints.append([i,j,*C,*link,*S,max(L,.85),t,width,strength,E])
    def plate(b,kind,xy,center,M,field,t,halo=.135):
        hull=Polygon(field).convex_hull.buffer(-halo,join_style=2).simplify(.046)
        assert not hull.is_empty
        coords=np.array(wind(hull).exterior.coords)[:-1]
        assert 3<=len(coords)<=28,len(coords)
        v=coords-np.asarray(hull.centroid.coords)[0]
        m=.00131*hull.area*t*info['mass']
        q=Rotation.from_matrix(M).as_quat()
        k=len(solids)
        solids.append(dict(index=k,layer=b['id'],kind=kind,center=center,xy=xy,plane=M,q=q,area=hull.area,t=t,
                        collision=np.c_[coords[:,0],coords[:,0]*0.,coords[:,1]],mass=m,
                        inertia=moments(v,m,t),soft=u(.71,1.27)))
        return k
    for level in range(N):
        H=15.71 if small else 22.84
        g=(2.04 if small else 2.63)*u(.974,1.03)
        wall=2.48 if small else 3.18
        rb,rt=(18.91,22.81) if small else (29.37,35.13)
        seg=15 if small else 19
        tilt=u(0.,2.*pi)
        o=np.array([u(-1.84,1.46)-.73*level if small else 9.74,level*(H+.039)+.021,u(-1.63,1.83)])
        b=dict(o=o,H=H,gauge=g,wall=wall,rb=rb,rt=rt,seg=seg,tilt=tilt,id=level,spin=u(0.,pi*2),marks=u(0.,pi*2))
        info['cups'].append(b)
        kernels.extend(lattice(c,info,b))
        # Two planar faces with independently fractured interiors, attached
        # to an irregular conical belt. The boundary ring is sampled at
        # fixed material angles so the same flutes persist after separation.
        caps=[]
        for which in range(2):
            r=rt if which else rb
            y=H-.5*g if which else .5*g
            v=u(0.,6.283)
            points=[]
            npieces=15 if small else 24
            for _ in range(512):
                t=u(0,2*pi)
                p=u()**.506*r*.983*np.array([np.sin(t),np.cos(t)])
                if points and np.linalg.norm(points-p,axis=1).min()<u(.21,.373)*r:continue
                points.append(p)
                if len(points)>=npieces:break
            assert len(points)==npieces
            # Disk chart r=1 is the nominal unfluted perimeter.
            ang=tilt+np.arange(seg*12)*2*pi/(seg*12)
            disk=Polygon(np.c_[np.sin(ang),np.cos(ang)]*r)
            parts=voronoi_polygons(MultiPoint(points)).geoms
            edges={};local=[]
            for q in parts:
                f=wind(q.intersection(disk),sign=1.)
                verts=np.asarray(f.exterior.coords)[:-1]
                xy=np.asarray(f.centroid.coords)[0]
                center=o+np.array([xy[0],y,xy[1]])
                i=plate(b,which,verts,center,np.eye(3),verts-xy,g,halo=.096)
                local.append((f,i))
                for a,z in zip(verts,np.roll(verts,-1,axis=0)):
                    u0,u1=tuple(np.round(a,6)),tuple(np.round(z,6))
                    if (u1,u0) not in edges:
                        edges[u0,u1]=i;continue
                    j=edges.pop((u1,u0))
                    L=np.linalg.norm(center-solids[j]['center'])
                    x,w=(a+z)*.5
                    along=z-a
                    width=np.linalg.norm(along)
                    if width<.51:continue
                    joint(j,i,o+[x,y,w],np.array([along[0],0.,along[1]]),[0.,1.,0.],L,g,width,choice("CAP",.463 if which else .576))
            caps.append(local)
        from taper import skirt
        skirt(b,plate,joint,caps,solids,small,c.seed,choice('SKIRT',1.))
    return info,solids,joints,np.asarray(kernels)

def solve(seed):
    mini=seed==52
    fps=120
    c=Job('cups',seed,46.,down=3.43 if mini else 3.15,approach=.52,clearance=17.3 if mini else 13.5,
          hold=.417,pause=.33,up=.94,fps=fps)
    if "TEST" in os.environ:
        name=os.environ["TEST"];assert name.isalnum()
        c.folder=BAKE/'cups'/name
        c.folder.mkdir(parents=True,exist_ok=True)
    info,parts,bonds,volume=chocolates(c)
    with open(c.folder/'stack.in','w') as o:
        print(len(parts),len(bonds),fps,int(choice('SUB',9)),int(choice('ITERS',18)),info['die'],choice('YIELD',1.33 if mini else 1.43),
              choice('FRICTION',.371),choice('CFM',.00273),choice('POROUS',.471),choice('MINIMUM',.601),file=o)
        for p in parts:
            print(p['layer'],*p['center'],*p['q'],p['mass'],*p['inertia'],p['area'],.5*p['t'],p['soft'],len(p['collision']),*p['collision'].ravel(),file=o)
        for b in bonds:print(*b,file=o)
    with open(c.folder/'paste.in','w') as o:
        print(len(volume),choice('BULK',1.45),choice('BIND',.00237),choice('SHEAR',.174),
               choice('VISCO',.00246),choice('DAMP',.0037),choice('BRIDGE',.39),int(choice('INNER',6)),file=o)
        np.savetxt(o,volume,fmt=['%.10f']*5+['%d'])
    end=choice('END',9.17 if mini else 4.89)
    a=1.-c.progress+c.unload
    b=c.gap-c.h+c.progress*end+c.unload*(c.top-c.h-end)
    with open(c.folder/'stroke.dat','w') as out:
        print(min(len(a),int(choice('FRAMES',len(a)))),choice('SETTLE',.085 if mini else .096),file=out)
        np.savetxt(out,np.c_[a,b],fmt='%.11f')
    pickle.dump((c,info,parts,bonds,volume),open(c.folder/'input.pkl','wb'))
    print(len(parts),'shell sections',len(bonds),'ligaments',len(volume),'grains. Mass g',
          (sum(p['mass'] for p in parts)+sum(volume[:,4]))/info['mass'])
    compile_paste()
    subprocess.run([str(BINARY),str(c.folder)],check=True)
def source(seed):
    path=BAKE/'cups'/os.getenv('TEST',str(seed))
    c,info,parts,bonds,volume=pickle.load(open(path/'input.pkl','rb'))
    a=np.fromfile(path/'chips.bin',dtype='<f').reshape(-1,len(parts),8)
    v=np.fromfile(path/'paste.bin',dtype='<f').reshape(-1,len(volume),3)
    f=np.loadtxt(path/'load.dat',ndmin=2)
    q=np.loadtxt(path/'paste.dat',ndmin=2)
    e=np.loadtxt(path/'sounds.dat',ndmin=2)
    return c,info,parts,bonds,volume,a,v,f,q,e
def report(seed):
    c,info,parts,bonds,volume,a,v,f,q,e=source(seed)
    print('valid',np.isfinite(a).all(),np.isfinite(v).all(),len(a),'frames, vmax',f[:,4].max(),'peak',f[:,2].max())
    for k in range(3):
        selected=e[e[:,0]==k] if len(e) else []
        if len(selected):print(k,len(selected),'time / E',np.round(np.quantile(selected[:,[1,7]],[0,.1,.5,.9,1],axis=0).T,5))
    print('extents',np.round(np.quantile(np.linalg.norm(a[-1,:,[0,2]],axis=0),[0,.5,.94,1]),2),
          np.round(np.quantile(np.linalg.norm(v[-1,:,[0,2]],axis=0),[0,.5,.94,1]),2))
if __name__=='__main__':
    for token in sys.argv[1:] or ['52']:
        seed=int(token.strip('+'))
        if not token.startswith('+'):solve(seed)
        report(seed)
