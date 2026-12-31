"""Controlled loading of a moulded tower and slender wall."""
from process import *
from scipy.spatial.transform import Rotation
import os,subprocess
def env(k,v):
    return float(os.getenv(k,str(v)))
def layout(tall,n):
    joints=[]
    offset=float(os.getenv('EDGE','0'))
    pattern=int(os.getenv('LAYOUT','1'))
    for j in range(n):
        if tall:
            sign=1 if j%2==0 else -1
            for l in range(4):
                a=l*.5*pi
                u=Rotation.from_euler('y',a).apply([8*sign,0,16])
                shift=offset*(int(j>=5) if pattern==1 else int(2<=j<=8) if pattern==2 else int(4<=j<=5) if pattern==3 else int(j==5) if pattern==4 else int(j>6))
                if pattern==14:
                    shift=0.
                    if (j,l) in ((2,0),(4,3),(5,3),(7,1),(8,0),(3,2)):
                        u+=Rotation.from_euler('y',a).apply([0.,0.,offset])
                if pattern==15:
                    shift=0.
                    if 0<j<10 and (j+l*2)%5 in (1,2):
                        u+=Rotation.from_euler('y',a).apply([0.,0.,offset])
                dx=0. if pattern!=5 else shift
                joints.append((j,l,u[0]+dx,u[2]+shift,a))
        else:
            change=(j>=6) if pattern==1 else (4<=j<=8) if pattern==2 else (1<=j<=11)
            advance=(j>=6) if pattern!=4 else (1 if j>=4 else 0)+(1 if j>=8 else 0)
            if pattern<5:displacement=(change if pattern!=4 else (advance-1))*offset
            elif pattern==5:displacement=offset*min(2,max(0,min(j-3,9-j)))
            elif pattern==6:displacement=offset*min(3,max(0,min(j-2,10-j)))
            elif pattern==7:displacement=offset*min(4,max(0,min(j-2,10-j)))
            elif pattern==8:displacement=offset*(min(2,max(0,j-2))-min(3,max(0,j-6))+int(j>=11))
            elif pattern in (10,11,12):displacement=offset*int(5<=j<=pattern-5)
            elif pattern==9:displacement=offset*(min(1,max(0,j-2))-min(2,max(0,j-6))+int(j>=11))
            else:displacement=offset*min(3,max(0,min(j-1,11-j)))
            for l,x in enumerate([-32.,0.,32.] if j%2==0 else [-16.,16.]):
                joints.append((j,l,x,displacement,0.))
    return joints
def plan(seed):
    tower=seed==52
    n=11 if tower else 13
    speed=env('TIMES',1.)
    H=9.6;pin=1.73
    c=Job('bricks',seed,H*n+pin,approach=.477*speed,clearance=23.78,down=(3.673 if tower else 3.223)*speed,
           hold=.417*speed,up=1.08*speed,pause=.517*speed,fps=int(env('FPS',480)))
    gap=c.h
    last=env('LIFT',40. if tower else 12.88)
    c.die=env('DIE',46.8 if tower else 55.7)
    c.rows=layout(tower,n)
    keys=[(.0,0.),(.191,1.93),(.468,6.9),(.8,29.),(1.,gap-last)] if tower else [
        (.0,.0),(.192,1.81),(.521,9.1),(.74,51.),(1.,gap-last)]
    compression=keyframe(c.stroke,keys,.079)
    c.gap+=-compression+(c.top-last)*c.unload
    c.nrow=n
    c.tower=tower
    return c
def coords(c):
    # Modest spread in mould stiffness and section toughness. Imperfect
    # alignment comes from the assembled wall, not a force during flight.
    seed=int(env('MOULD',555+int(c.seed)))
    rng=np.random.default_rng(seed)
    points=[]
    for j,l,x,z,a in c.rows:
        A=Rotation.from_euler('y',a)
        shape=rng.uniform(.894,1.091)
        E=rng.uniform(.924,1.049)
        seam=rng.uniform(.75,1.19)
        for side in [-1,1]:
            p=A.apply([8.*side,0.,0.])+[x,9.6*(j+.5),z]
            p[0]+=env('OX',0.);p[2]+=env('OZ',0.)
            rot=A
            if not c.tower:
                p[2]+=env('CURVE',.013)*np.sin((j+.5)/c.nrow*pi)
            f=shape*rng.uniform(.946,1.032)
            points.append([j,l,*p,*rot.as_quat(),f,E,seam])
    return np.array(points)
def name(c,label):
    return c.folder/('assembly'+label)
def run(c,label):
    path=name(c,label)
    parts=coords(c)
    with path.with_suffix('.txt').open('w') as f:
        print(len(parts),c.n,c.fps,c.die,file=f)
        for j,l,*row in parts:print(int(j),int(l),*row,file=f)
        for gap in c.gap:print(gap,file=f)
    subprocess.run([str(BAKE/'bin'/'tower'),str(path)],check=True)
def results(c,label):
    file=name(c,label).with_suffix('.bin')
    width=9+21*len(c.rows)*2
    size=file.stat().st_size//(8*width)
    data=np.memmap(file,'<f8',mode='r',shape=(size,width))
    return data[:,:9],data[:,9:].reshape(size,2*len(c.rows),21)
if __name__=='__main__':
    for seed in sys.argv[2:]:run(plan(int(seed)),sys.argv[1])
