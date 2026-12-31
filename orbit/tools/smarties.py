"""Stacking, joining and testing the colour-coated chocolate buttons."""
from dragee import *
from frilled import button
def sizes(seed):
    return 32.9 if seed==52 else 31.84
def arrangement(j,prototype):
    u=j.u;large=j.seed!=52
    trial=os.getenv('MINI','')
    def place(x,y,z,size,around=None,tilt=.14):
        yaw=u(0,2*pi) if around is None else around
        q=Rotation.from_euler('YXZ',[yaw,u(-tilt,tilt),u(-tilt,tilt)]).as_matrix()
        return dict(center=np.array([x,y,z]),basis=q,s=size,pattern=int(u(0,len(prototype))))
    items=[]
    def circle(n,r,y,angle,scale,tilt=.15):
        for k in range(n):
            a=k*2*pi/n+angle
            x,z=np.cos(a)*r,np.sin(a)*r
            items.append(place(x+u(-.35,.35),y+u(-.13,.13),z+u(-.35,.35),scale*u(.954,1.014),tilt=tilt))
    if trial:
        circle(3,9.51,5.,.521,1.)
        circle(3,9.87,15.2,-.56,1.)
        items.append(place(.54,25.,.61,1.,tilt=.28))
    elif large:
        circle(3,19.11,9.6,.390,2.023,.061)
        items.append(place(1.7,30.1,-2.71,2.60,tilt=.104))
    else:
        a=u(0,2*pi)
        items.append(place(0,5,0,1.019))
        circle(6,16.48,5.2,a,1.)
        circle(12,33.16,5.,a+.164,1.,.275)
        items.append(place(.212,15.8,-1.,.976,tilt=.210))
        circle(7,19.475,16.5,a+.974,1.,.274)
        circle(3,9.74,27.21,a-1.06,1.016,.210)
        items.append(place(-.27,37.4,1.41,1.,tilt=.242))
    colors=np.resize(np.arange(7),len(items))
    j.rng.shuffle(colors)
    if large:colors=[1,2,4,0]
    for x,c in zip(items,colors):x['color']=int(c)
    return items

def recipe(seed,folder):
    seed=int(seed);large=seed!=52
    j=Job('dragee',seed,40.,down=2.85 if large else 3.53,approach=.55,hold=.28,up=.931,pause=.38,
          clearance=opt('LIFT',37.8 if large else 39.2),fps=int(opt('HZ',120)))
    u=j.u
    new=not os.getenv('CLASSIC','')
    count,flakes=int(opt('CENTER',14)),int(opt('EDGE',6))
    saved=BAKE/'dragee'/('want-%d-%d.pkl'%(count,flakes) if new else 'proto.pkl')
    if not saved.exists() or any(saved.stat().st_mtime<(HERE.parent/name).stat().st_mtime for name in ['dragee.py','frilled.py']):
        saved.write_bytes(pickle.dumps([button(94+i,count=count,flakes=flakes) if new else template(94+i) for i in range(8)]))
    proto=pickle.loads(saved.read_bytes())
    items=arrangement(j,proto)
    die=opt('DIE',sizes(seed))
    floor=opt('END',6.7 if large else 3.59)
    tip=j.gap+(floor-j.h)*j.progress+(j.top-floor)*j.unload
    coeff=1.-j.progress+j.unload
    folder.mkdir(exist_ok=True,parents=True)
    with (folder/'stroke.dat').open('w') as f:
        print(j.n,opt('SETTLE',.506),file=f)
        np.savetxt(f,np.c_[coeff,tip-j.h*coeff],fmt='%.10f')
    source=[];joints=[]
    ids=[]
    for index,item in enumerate(items):
        A=item['basis'];S=item['s'];C=item['center']
        p=proto[item['pattern']]
        offset=len(source)
        weak=u(.86,1.18)
        for a in p['pieces']:
            vol=a['V']*S**3
            mass=vol*(.00147 if a['skin'] else .001279)*opt('MASS',4.)
            center=C+A@a['center']*S
            quat=Rotation.from_matrix(A@a['axes']).as_quat()
            inertia=a['moments']*S*S*mass
            # projected area used only for yielding of the inner cells
            section=1.02*vol**(2./3.)
            source.append(([index,int(a['skin']),*center,*quat,mass,*inertia,section,u(.79,1.17),len(a['hull'])],a['hull']*S,a['loops']))
            ids.append((index,item['pattern'],len(source)-offset-1))
        for a in p['links']:
            strength=opt('CRUST',.368) if a['sugar'] else opt('HEART',.452)
            G=opt('HARDCOAT',142.) if a['sugar'] else opt('SOLID',71.)
            stress=weak*strength*u(.77,1.21)
            joints.append([offset+a['a'],offset+a['b'],*(C+A@a['pos']*S),*(A@a['axis']),*(A@a['n']),
                           a['L']*S,a['t']*S,a['w']*S,stress,G])
    with (folder/'stack.in').open('w') as f:
        print(len(source),len(joints),j.fps,int(opt('SUB',6)),int(opt('ITERS',16)),die,
              opt('BREAK',1.),opt('SLIP',.316),opt('SOFT',.002),opt('FLOW',.375),opt('CAP',.82),opt('ETA',6.4),opt('DRAG',4.1),file=f)
        for m,v,polys in source:
            print(*m,file=f)
            np.savetxt(f,v,fmt='%.11f')
            print(len(polys),file=f)
            for q in polys:print(len(q),*q,file=f)
        for q in joints:print(*q,file=f)
    data=dict(job=j,items=items,die=die,floor=floor,ids=ids,templates=proto)
    (folder/'batch.pkl').write_bytes(pickle.dumps(data))
    subprocess.run([str(PROGRAM),str(folder)],check=True)
def target(seed):return BAKE/'dragee'/os.getenv('TEST','stack'+str(seed))
if __name__=='__main__':
    if not PROGRAM.exists() or any(x.stat().st_mtime>PROGRAM.stat().st_mtime for base in [HERE,HERE.parent/'lamina'] for x in base.glob('*.*')):
        PROGRAM.parent.mkdir(exist_ok=True)
        subprocess.run(['clang++','-std=c++20','-mcpu=native','-O3','-framework','Accelerate','-ffp-contract=fast',str(HERE/'batch.cpp'),'-o',str(PROGRAM)],check=True)
    for arg in sys.argv[1:]:recipe(int(arg),target(arg))
