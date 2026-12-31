"""Kiln-fired extrusions. None of the perforations are painted on."""
from ligaments import *
from grains import Grains
from audit_rigid import audit
def roundrect(x,y,a,b,r,steps=5):
    points=[]
    for j,(s,t) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
        for u in np.linspace(j*pi/2,(j+1)*pi/2,steps):
            points.append([x+s*(a/2-r)+r*np.cos(u),y+t*(b/2-r)+r*np.sin(u)])
    return np.array(points)
class Brick:
    def __init__(self,seed):
        self.seed=seed;self.dark=seed==52
        self.W,self.H,self.D=(166.,82.,91.) if self.dark else (153.,81.,78.)
        self.nx,self.ny=(5,2) if self.dark else (6,3)
        self.tx,self.ty=(8.3,8.54) if self.dark else (7.6,6.8)
        self.px=(self.W-self.tx)/self.nx
        self.py=(self.H-self.ty)/self.ny
        self.holes=[]
        self.rng=np.random.default_rng(76133+seed*413)
    def blank(self):
        u=self.rng.uniform
        H,D,W=self.H,self.D,self.W
        # A die-extruded course, with a shallow score on the long faces.
        rect=mf.CrossSection([roundrect(0,H*.5,W,H,1.75,7)])
        def prism(profile,height,code):
            return M.extrude(profile,height).translate((0,0,-height*.5)).as_original(code)
        brick=prism(rect,D,1)
        slices=[]
        for x in np.arange(self.nx)*self.px-self.W*.5+self.tx*.5+self.px*.5:
            for y in np.arange(self.ny)*self.py+self.ty*.5+self.py*.5:
                a=self.px-self.tx
                b=self.py-self.ty
                if self.dark:
                    contour=roundrect(x,y,a,b,2.64,5)
                else:
                    t=np.arange(32)*2*pi/32
                    contour=np.stack([x+9.02*np.cos(t),y+9.02*np.sin(t)],axis=1)
                slices.append(contour)
                self.holes.append([x,y])
        brick=brick-prism(mf.CrossSection(slices),D+5,2)
        scores=[]
        for s in (-1,1):
            for y in np.arange(4.,H-3,4.):
                x=s*(.5*W+.21)
                a=np.arange(9)*2*pi/9
                scores.append(np.stack([x+.81*np.cos(a),y+1.14*np.sin(a)],axis=1))
        brick=brick-prism(mf.CrossSection(scores),D+6,3)
        # Chipped corners of the sawn ends, concentrated at the arrises.
        flaws=[]
        for i in range(109):
            p=[u(-W*.5,W*.5),u(0,H),u(-D*.5,D*.5)]
            j=i%3
            if j!=0:p[0]=W*.5*(-1 if u()<.5 else 1)
            if j!=1:p[1]=0 if u()<.5 else H
            if j!=2:p[2]=D*.5*(-1 if u()<.5 else 1)
            r=u(.38,1.72)
            v=np.array([r*u(.6,1.5),r*u(.55,1.24),r*u(.61,1.38)])
            v[j]=r*u(1.22,4.66)
            o=M.sphere(1.,8).scale(v).rotate(u(-18.,18.,3)).translate(p)
            flaws.append(o)
        brick=brick-M.batch_boolean(flaws,mf.OpType.Add).as_original(4)
        return brick
    def sites(self):
        u=self.rng.uniform
        W,D,H=self.W,self.D,self.H
        seeds=[]
        # Place nuclei through the web centreline and in the ribs spanning
        # the holes. The finite solid clips each resulting fracture cell.
        px=self.px;py=self.py;cols=self.nx;rows=self.ny
        for j in range(rows+1):
            y=self.ty*.5+j*py
            for k in range(5 if self.dark else 4):
                z=(k+.5)*D/(5 if self.dark else 4)-.5*D
                for i in range(2*cols+1):
                    x=(i-cols)*px*.5
                    p=[x+u(-3.76,3.76),y+u(-2.79,2.79),z+u(-6.,5.86)]
                    seeds.append(p)
        for j in range(rows):
            y=self.ty*.5+(j+.5)*py
            for k in range(5 if self.dark else 4):
                z=(k+.5)*D/(5 if self.dark else 4)-.5*D
                for i in range(cols+1):
                    x=(i-cols*.5)*px
                    seeds.append([x+u(-3.18,3.18),y+u(-7.32,7.32),z+u(-7.12,6.62)])
        # A stochastic population of small nuclei around saw damage,
        # concentrated on the ends of the thin ribs and near loaded corners.
        # The first population includes variations in the firing density.
        seeds=np.asarray(seeds)
        seeds=seeds[self.rng.random(len(seeds))>.044]
        seeds+=self.rng.normal(0.,[1.11,1.17,1.68],seeds.shape)
        more=[]
        for i in range(32 if self.dark else 39):
            x=(self.rng.integers(0,self.nx+1)-.5*self.nx)*px
            y=u(1.91,H-1.91)
            z=(D*.5-u(.5,7.36))*(-1 if u()<.45 else 1)
            q=np.array([x,y,z])
            for j in range(self.rng.integers(2,5)):
                v=q+self.rng.standard_normal(3)*[1.791,4.31,2.745]
                v=np.clip(v,[-W*.5+.19,.166,-D*.5+.419],[W*.5-.31,H-.29,D*.5-.36])
                if np.linalg.norm(seeds-v,axis=1).min()<2.14:continue
                if len(more) and np.linalg.norm(more-v,axis=1).min()<1.77:continue
                more.append(v)
        return np.vstack([seeds,np.array(more)])
def prepare(seed,reset=False):
    src=BAKE/'claybrick'/str(seed)
    src.mkdir(parents=True,exist_ok=True)
    cache=src/'fracture.pkl'
    if cache.exists() and not reset:return pickle.loads(cache.read_bytes())
    b=Brick(seed)
    slab=b.blank()
    print('original',slab.volume(),'fraction',slab.volume()/(b.W*b.H*b.D))
    parts=partition(slab,b.sites(),scale=(1.,.98,.874),warp=field(1.578,seed),refinement=1,pad=11,threshold=7.6)
    analysis=Cohesion(parts,b.H,modulus=7630 if b.dark else 8010.,seed=seed)
    analysis.run(steps=371)
    cache.write_bytes(pickle.dumps((b,parts,analysis)))
    return b,parts,analysis
if __name__=='__main__':
    for i in [52,65]:prepare(i,True)
