"""Paper-wrapped rainbow crayons and a cross-laid stack of bare wax sticks."""
from wafers import *
from grains import Grains
EXEC=BAKE/'bin/wax'
def solve(seed):
    vertical=seed==52
    c=Job('crayons',seed,86.4 if vertical else 28.4,down=float(os.getenv("DOWN",3.72)) if vertical else 3.28,approach=.556,
          clearance=25.6 if vertical else 17.3,up=1.04,hold=.343,pause=.549,fps=180)
    c.folder=trials(seed);c.folder.mkdir(exist_ok=True,parents=True)
    u=c.u;rng=c.rng
    rods=[];bodies=[];joints=[]
    def crayon(position,rot,radius,length,tip,color,spin):
        i=len(rods)
        start=len(bodies)
        n=int(os.getenv("SECTORS",18))
        normal=rot@np.array([0,1.,0])
        L=length
        if tip:
            step=L-10.3
            h=np.r_[np.linspace(0,step,12),step+3.7,step+7.41,L]
        else:
            h=np.linspace(0,L,13)
        t=np.arange(n)*2*pi/n
        dye=u(.76,1.16)
        H0=position
        prevR=0
        hardness=1.0 if vertical else .53
        E=float(os.getenv('MODULUS',178. if vertical else 98.))
        # A few planes contain inclusions or voids. Intact wax away from
        # these bands yields before cracking. Do not tessellate the rod
        # into equal length prisms when a single crack relieves the stress.
        rng2=np.random.default_rng(4813+8943*i+seed)
        if tip:
            flaws=[rng2.integers(2,6),rng2.integers(7,10),rng2.integers(11,14)]
        else:
            flaws=[rng2.integers(3,7),rng2.integers(8,11)]

        if tip and os.getenv('JOINTS'):
            parts=int(os.getenv("JOINTS"))
            rng3=np.random.default_rng(3741+i*145+int(os.getenv("GRADE",1))*73)
            w=rng3.uniform(.705,1.326,parts)
            edge=np.cumsum(w)/w.sum()*step
            h=np.r_[0.,edge,step+3.346,step+6.271,step+8.378,L]
            # Slender lead and variable grain boundaries along the casting.
            slots=[rng3.integers(2,parts//2),rng3.integers(parts//2+1,parts-1),
                   rng3.integers(parts,parts+3)]
            if rng3.uniform()<.312:slots.insert(1,rng3.integers(slots[0]+1,slots[-2]))
            flaws=slots
        outer=position.copy();outer[1]=0.
        outward=unit(outer+[.016,0,.019])
        twist=np.cross(outward,[.0,1.,.0])
        bow=float(os.getenv('BOW',1.)) if tip else 0.
        drift=(outward*(2.07 if i<12 else .72)*rng2.uniform(.42,1.55)+twist*rng2.uniform(-.34,.378))*bow
        def offset(y):
            return drift*clamp(y/L)**1.83
        for j,(low,high) in enumerate(zip(h,h[1:])):
            block=len(bodies)
            w=high-low
            y=(low+high)/2
            r=radius
            if tip and low>=step-.0001:
                r=radius-(radius-1.13)*(y-step)/10.3
            mass=pi*w*r*r*.000982*float(os.getenv("INERTIA",47))
            J=mass*np.array([(3*r*r+w*w)/12,.5*r*r,(3*r*r+w*w)/12,0])
            xz=(r*1.006+(.091 if tip and 9.026<y<L-13.03 else 0.))*np.c_[np.cos(t),t*0,np.sin(t)]
            strength=dye*u(.851,1.139)*(1. if low<step else .73) if tip else dye*u(.952,1.043)
            center=H0+y*normal+offset(y)
            q=Rotation.from_matrix(rot).as_quat()
            bodies.append([i,*center,*q,mass,*J,pi*r*r,w/2,strength,n,*xz.ravel()])
            if j>0:
                d=y-(h[j]+h[j-1])*.5
                breadth=np.sqrt(pi)*.5*(r+prevR)
                failure=hardness*dye*u(1.893,4.21)
                if j not in flaws:failure*=float(os.getenv('STIFF',7.2 if vertical else 16.8))
                # Interface Y is the axial normal, X,Z are radial.
                joints.append([block-1,block,*(H0+low*normal+offset(low)),*rot[:,0],*rot[:,2],d,breadth,breadth,failure,E*dye])
            prevR=r
        rods.append(dict(first=start,radius=radius,length=L,color=color,edges=h.tolist(),tip=tip,spin=float(spin+rng2.uniform(-1.29,1.39))))
    if vertical:
        # Outer ring deliberately runs in spectral order. Neighbouring
        # tips do not make first contact at exactly the same ram height.
        for ring,n,d in [(2,12,19.421),(1,6,9.998),(0,1,0.)]:
            for i in range(n):
                angle=i*2*pi/n+.752+ring*.264
                radial=np.array([np.sin(angle),0.,np.cos(angle)])
                x=d*radial+np.array([0.,.04,0.])
                R=4.699+u(-.022,.024)
                B=Rotation.from_rotvec(np.array([0.,angle,0.])).as_matrix()
                crayon(x,B,R,85.+u(-1.57,1.07),True,(i+3*ring+6)%12,u(-.57,.23))
    else:
        for j in range(3):
            radius=4.411
            pitch=2*radius+.043
            n=8
            for q in range(n):
                y=(j+.5)*pitch+.017
                length=u(76.,80.2)
                mid=np.array([u(-1.,1.),y,(q-(n-1)/2)*pitch])
                B=Rotation.from_euler('y',.5*pi*j).as_matrix()
                start=B@(mid-[length*.5,0,0])
                D=B@Rotation.from_euler('z',-pi/2).as_matrix()
                crayon(start,D,radius,length,False,(2+q+j*7)%12,u(-pi,pi))
    die=float(os.getenv('DIE',47.8 if vertical else 53.2))
    pressure=float(os.getenv('YIELD',1.))
    meta=dict(die=die,vertical=vertical,rods=rods,joints=len(joints))
    with open(c.folder/'stack.in','w') as o:
        print(len(bodies),len(joints),c.fps,os.getenv('SUB',11),os.getenv('ITERS',16),die,pressure,os.getenv('FRICTION',.563),
            os.getenv('CFM',.000151),os.getenv('YFLOW',2.47 if vertical else 1.31),.238,os.getenv('VISC',7.712),
            os.getenv('WRAP',.071 if vertical else 0),file=o)
        for b in bodies:print(*b,file=o)
        for b in joints:print(*b,file=o)
    end=float(os.getenv('END',7.39 if vertical else 10.74))
    lead=c.top-c.h
    if vertical and os.getenv("CURVE")=="slow":
        c.progress=linear_ramp(c.stroke,.114)
    elif vertical and os.getenv("CURVE")=="stops":
        c.progress=keyframe(c.t,[(c.contact,0.),(1.247,.115),(2.815,.739),(c.bottom,1.)],.161)
    elif vertical:
        c.progress=keyframe(c.t,[(c.contact,0.),(1.127,.084),(1.414,.173),(1.935,.672),(2.37,.801),(c.bottom,1.)],.135)
    with open(c.folder/'stroke.dat','w') as f:
        print(int(os.getenv('FRAMES',c.n)),.102,file=f)
        np.savetxt(f,np.c_[1.-c.progress+c.unload,c.gap-c.h+c.progress*end+c.unload*(lead-end)],fmt='%.10f')
    print('number rods, sections, joints',len(rods),len(bodies),len(joints))
    pickle.dump((c,meta,len(bodies)),(c.folder/'input.pkl').open('wb'))
    if not EXEC.exists() or any(p.stat().st_mtime>EXEC.stat().st_mtime for p in HERE.glob('*')):
        EXEC.parent.mkdir(exist_ok=True,parents=True)
        subprocess.run(['clang++','-std=c++20','-O3','-ffp-contract=fast','-DCORE_WAX','-framework','Accelerate',str(HERE/'solve.cpp'),'-o',str(EXEC)],check=True)
    subprocess.run([str(EXEC),str(c.folder)],check=True)
def trials(seed):return BAKE/'crayons'/os.getenv('WAXJOB',str(seed))
def source(seed):
    folder=trials(seed)
    c,meta,n=pickle.load((folder/'input.pkl').open('rb'))
    line=np.loadtxt(folder/'load.dat',ndmin=2)
    sound=np.loadtxt(folder/'sounds.dat',ndmin=2)
    raw=np.fromfile(folder/'chips.bin',dtype='<f').reshape(-1,n,13)
    return c,meta,n,line,sound,raw
def report(seed):
    c,meta,n,line,sound,raw=source(seed)
    F=raw[:,:,7:11]
    vol=F[:,:,1]*(F[:,:,0]*F[:,:,2]-F[:,:,3]**2)
    print('volume ratio',vol.min(),vol.max(),'peak',line[:,2].max(),'tool gap',line[:,1].min())
    for key in [0,1,2,3]:
        s=sound[sound[:,0]==key] if len(sound) else []
        if len(s):print(int(key),len(s),'time and work',np.quantile(s[:,[1,7]],[0,.05,.5,.95,1],axis=0).T.round(4))
    radius=np.linalg.norm(raw[:,:,::2][:,:,:2],axis=2)
    for i in [0,180,270,450,620,len(line)-1]:
        if i>=len(line):continue
        print(i,'distance',np.quantile(radius[i],[.1,.5,.9,1]).round(1),'y',np.quantile(raw[i,:,1],[.1,.5,.9,1]).round(2),
            'flow',np.quantile(raw[i,:,11],[.1,.5,.9,1]).round(3))
if __name__=='__main__':
    for a in sys.argv[1:] or ['52']:
        seed=int(a.strip('+'))
        if not a.startswith('+'):solve(seed)
        report(seed)
