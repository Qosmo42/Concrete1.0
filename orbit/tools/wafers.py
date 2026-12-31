"""Curved thin crisps. Each shell has conforming bonds, a local thickness
and its own crooked outline. Solver and close-up geometry use the same cuts.
"""
from fracture import *
from shapely import Polygon,MultiPoint,voronoi_polygons
from shapely.geometry.polygon import orient as wind
import pickle
HERE=ROOT/'orbit/tools/lamina'
BINARY=BAKE/'bin/lamina-fried'
if os.getenv('SURFACE_LOAD'):BINARY=BAKE/'bin/lamina-dry'
def compile_solver():
    if not BINARY.exists() or any(p.stat().st_mtime>BINARY.stat().st_mtime for p in HERE.glob('*')):
        BINARY.parent.mkdir(parents=True,exist_ok=True)
        extra=['-DSURFACE_LOAD'] if os.getenv('SURFACE_LOAD') else []
        subprocess.run(['clang++','-DFRIED',*extra,'-mcpu=native','-std=c++20','-O3','-ffp-contract=fast','-framework','Accelerate',str(HERE/'solve.cpp'),'-o',str(BINARY)],check=True)
def outline(seed,j):
    r=np.random.default_rng(31647+seed*183+j*567)
    sample=r.uniform
    rx=34.7 if seed==52 else 32.4
    rz=26.4 if seed==52 else 28.3
    sx,sz=rx+sample(-.68,.68),rz+sample(-.61,.61)
    x0=.54*np.sin(.61*j)+sample(-.88,.86)
    z0=.61*np.cos(.38*j)+sample(-.76,.83)
    a=sample(-.049,.052)+.023*np.cos(j*1.1)
    drift=float(os.getenv('STACK',0.))
    if drift:
        x0+=drift*(1.93*np.sin(.522*j)+.146*(j-11)+sample(-1.69,1.72))+(3.68 if seed==83 else -.516)
        z0+=drift*(2.23*np.cos(j*.713)+sample(-1.48,1.42))
        a+=drift*(.087*np.cos(.691*j)+sample(-.059,.059))
    m=np.array([[np.cos(a),-np.sin(a)],[np.sin(a),np.cos(a)]])
    t=np.arange(64)*pi/32
    alpha=sample(0,6.28)
    rho=1+.013*np.sin(t*3+alpha)+.006*np.sin(t*4-alpha)+.003*np.cos(8*t+alpha)
    ring=np.c_[sx*np.sin(t)*rho,sz*np.cos(t)*rho]@m+[x0,z0]
    base=MultiPoint(ring).convex_hull
    goal=int(os.getenv("PIECES",46 if seed==52 else 34))
    if os.getenv('VORONOI')!='1':
        from cleft import pattern
        return pattern(seed,j,base,goal)
    pts=[]
    for i in range(301):
        phi=sample(0,2*pi);rr=np.sqrt(sample(.001,1.))
        p=rr*np.array([sx*np.cos(phi),sz*np.sin(phi)])+[x0,z0]
        if pts and np.linalg.norm(np.array(pts)-p,axis=1).min()<sample(3.4,6.71)*min(1.,(34/goal)**.53):continue
        pts.append(p)
        if len(pts)>=goal:break
    fragments=voronoi_polygons(MultiPoint(pts)).geoms
    return [wind(f.intersection(base),sign=1) for f in fragments]
def saddle(seed,j,xz):
    x,z=np.asarray(xz).T
    a=.00691 if seed==52 else .00813
    b=.01214 if seed==52 else .00923
    if os.getenv('PASS')=='B':return a*x*x-b*z*z+.00135*x*z+.186*np.sin(x*.234+.041*j)*np.sin(z*.197-.033*j)+.076*np.cos(.149*x+.219*z+2.53*j)+.106*np.cos(.066*x-.071*z+j*.57)
    u=np.sin(.935*j+seed)
    cross=.00091*np.sin(1.173*j+.49)
    return (.096*np.sin(x*.167+z*.106+j*1.376)+.127*np.sin(x*.375-z*.063+j*1.119)
        +.00016*u*(x*x+z*z-235.)+cross*x*z+.004*u*z+.0041*np.cos(j*1.481)*x+
        a*x*x-b*z*z+.00135*x*z+.186*np.sin(x*.234+.041*j)*np.sin(z*.197-.033*j)+.076*np.cos(.149*x+.219*z+2.53*j)+.106*np.cos(.066*x-.071*z+j*.57))
def gradient(seed,j,xz):
    def d(s):
        shift=np.asarray(s)
        return (saddle(seed,j,xz+shift)-saddle(seed,j,xz-shift))*20.
    return np.array([d([.025,0]),d([0,.025])]).T
def ordinates(seed,j,xz,h):
    return np.stack([xz[...,0],h+saddle(seed,j,xz),xz[...,1]],axis=-1)
def moments(poly,mass,t):
    p=poly
    a,b=p.T;c,d=np.roll(p,-1,axis=0).T
    cross=a*d-b*c
    area=cross.sum()*.5
    xx=(cross*(a*a+a*c+c*c)).sum()/12/area
    zz=(cross*(b*b+b*d+d*d)).sum()/12/area
    xz=(cross*(2*a*b+a*d+c*b+2*c*d)).sum()/24/area
    return mass*np.array([zz+t*t/12,xx+zz,xx+t*t/12,-xz])
def build(seed,layers,step=1.912):
    solids=[];bonds=[]
    rng=np.random.default_rng(seed*71)
    u=rng.uniform
    for j in range(layers):
        faces=outline(seed,j);edges={}
        h=12.+step*j
        gauge=(1.231 if seed==52 else 1.327)*u(.932,1.068)
        porosity=u(.837,1.164)
        blend=np.exp(.164*rng.normal())
        for f in faces:
            points=np.array(f.exterior.coords)[:-1]
            i=len(solids)
            xy=np.array(f.centroid.coords)[0]
            dx,dz=gradient(seed,j,xy)
            y=unit([-dx,1,-dz]);x=unit([1,dx,0]);z=np.cross(x,y)
            basis=np.column_stack([x,y,z])
            center=ordinates(seed,j,xy,h)
            verts=ordinates(seed,j,points,h)
            local=(verts-center)@basis
            # Preserve the saddle on both faces. The collision hull follows
            # its least-error tangent plane with a small contact margin.
            lift=np.mean(local[:,1])*.84
            center+=y*lift
            guard=Polygon(local[:,::2]).convex_hull.buffer(-.097,join_style=2).simplify(.061)
            field=np.array(wind(guard).exterior.coords)[:-1]
            assert 3<=len(field)<=28,(i,len(field),f.area)
            panel=np.c_[field[:,0],field[:,1]*0,field[:,1]]
            measure=guard.area
            thickness=gauge*u(.931,1.056)
            mass=.000477*f.area*thickness*u(.949,1.049)
            q=Rotation.from_matrix(basis).as_quat()
            solid=dict(index=i,layer=j,center=center,xy=points,plane=basis,local=local,collision=panel,gauge=gauge,
                       inertia=moments(field,mass,thickness),q=q,mass=mass,area=measure,t=thickness,h=h,porous=porosity*u(.817,1.236))
            solids.append(solid)
            for a,b in zip(points,np.roll(points,-1,axis=0)):
                pa=tuple(np.round(a,6));pb=tuple(np.round(b,6))
                if (pb,pa) not in edges:
                    edges[pa,pb]=i;continue
                k=edges.pop((pb,pa))
                u0=solids[k]
                mid=(a+b)/2.
                C=ordinates(seed,j,mid,h)
                L=max(np.linalg.norm(center-u0['center']),1.)
                w=np.linalg.norm(ordinates(seed,j,a,h)-ordinates(seed,j,b,h))
                if w<.42:continue
                N=unit(y+u0['plane'][:,1])
                along=unit(ordinates(seed,j,a,h)-ordinates(seed,j,b,h))
                along=unit(along-N*np.dot(N,along))
                if np.dot(np.cross(N,along),center-u0['center'])<0:along=-along
                # Weakest-link size correction on local strength. Approximate
                # characteristic tensile strength on ordinary uncurved strips.
                cells=np.sqrt(u0['porous']*solid['porous'])
                tension=1.562*blend*cells**.83
                yieldStress=tension*np.clip(rng.weibull(4.),.312,1.7)*np.clip((26./(gauge*w))**.25,.83,1.73)
                modulus=401.*cells**.76*u(.786,1.212)
                bonds.append([k,i,*C,*along,*N,L,gauge,w,yieldStress,modulus])
    return solids,bonds
def setup(seed,debug=False):
    layers=int(os.getenv('LAYERS',23 if seed==52 else 19))
    fps=int(os.getenv('HZ',240))
    c=Job('chips',seed,60.,down=3.13 if seed==52 else 2.86,approach=.465,up=.864,hold=.336,pause=float(os.getenv("TAIL",.426)),clearance=18,fps=fps)
    if os.getenv('PASS'):
        tag=os.environ['PASS']
        assert tag.isalnum()
        c.folder=BAKE/'chips'/(str(seed)+tag)
        c.folder.mkdir(parents=True,exist_ok=True)
    pressure=float(os.getenv('YIELD',.81 if seed==52 else .678))
    die=float(os.getenv('DIE',43.3 if seed==52 else 37.9))
    info=dict(die=die,layers=layers,maxForce=pressure)
    plates,bonds=build(seed,layers,1.931 if seed==52 else 1.975)
    with open(c.folder/'stack.in','w') as o:
        print(len(plates),len(bonds),fps,os.getenv('SUB',9),os.getenv('ITERS',23),die,pressure,os.getenv('FRICTION',.44),
              os.getenv('CFM',.008 if seed==52 else .006),os.getenv('POROUS',.020 if seed==52 else .019),os.getenv('MINIMUM',.534),file=o)
        for p in plates:
            print(p['layer'],*p['center'],*p['q'],p['mass'],*p['inertia'],p['area'],.5*p['t'],p['porous'],len(p['collision']),*p['collision'].ravel(),file=o)
        for b in bonds:print(*b,file=o)
    pickle.dump((c,info,plates,bonds),open(c.folder/'input.pkl','wb'))
    final=float(os.getenv('END',13.62 if seed==52 else 11.42))
    a=1.-c.progress+c.unload
    b=c.gap-c.h+c.progress*final+c.unload*(18.-final)
    with open(c.folder/'stroke.dat','w') as out:
        print(int(os.getenv('FRAMES',len(a))),os.getenv('SETTLE',.413 if seed==52 else .411),file=out)
        np.savetxt(out,np.c_[a,b],fmt='%.11f')
    print('mass g',sum(p['mass'] for p in plates),len(plates),'plates,',len(bonds),'bonds')
    compile_solver();subprocess.run([str(BINARY),str(c.folder)],check=True)
def load(seed):
    folder=BAKE/'chips'/(str(seed)+os.getenv('PASS',''))
    c,info,plates,bonds=pickle.load(open(folder/'input.pkl','rb'))
    f=np.loadtxt(folder/'load.dat',ndmin=2)
    log=np.loadtxt(folder/'sounds.dat',ndmin=2)
    a=np.fromfile(folder/'chips.bin',dtype='f').reshape(-1,len(plates),8)
    return c,info,plates,bonds,a,f,log
def report(seed):
    c,info,p,b,a,f,log=load(seed)
    for k in range(3):
        rows=log[log[:,0]==k] if len(log) else []
        if not len(rows):continue
        print(k,len(rows),'time, magnitude:',np.round(np.quantile(rows[:,[1,7]],[0,.1,.5,.9,1],axis=0).T,4))
    print('max rocker',f[:,4].max(),'peak',f[:,2].max(),'frames',len(f),'final bound',np.quantile(a[-1,:,1],[0,.25,.5,.75,1]),'intact',f[-1,3])
if __name__=='__main__':
    for s in sys.argv[1:] or ['52']:
        seed=int(s.strip('+'))
        if not s.startswith('+'):setup(seed)
        report(seed)
