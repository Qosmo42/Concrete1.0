"""Multiscale fracture of the web, caps and side walls in two fired-clay
units. Sites are drawn within the actual matrix, around perforations where
the walls change direction. Each cell is clipped against the entire solid.
"""
from brickwork import *
import os
from scipy.spatial import cKDTree

class Sawn(Brick):
    def matrix(self,samples):
        # Signed distance to the nearest individual aperture and outer face.
        x,y,z=samples.T
        i=np.clip(np.floor((x+self.W/2-self.tx/2)/self.px),0,self.nx-1)
        j=np.clip(np.floor((y-self.ty*.5)/self.py),0,self.ny-1)
        a=np.abs(x-(self.tx*.5-self.W*.5+(i+.5)*self.px))
        b=np.abs(y-(self.ty*.5+(j+.5)*self.py))
        if self.dark:
            u=a-(self.px-self.tx)*.5+2.64;v=b-(self.py-self.ty)*.5+2.64
            d=np.hypot(np.maximum(0,u),np.maximum(0,v))+np.minimum(np.maximum(u,v),0.)-2.64
            corner=np.hypot(u,v)
        else:
            d=np.hypot(a,b)-9.02
            corner=np.minimum(a,b)+3.3
        end=self.D*.5-abs(z)
        outer=np.minimum(np.minimum(self.W*.5-abs(x),end),np.minimum(y,self.H-y))
        return d,outer,end,corner
    def sites(self):
        rng=self.rng
        cloud=(rng.random((64287,3))-.5)*[self.W,self.H,self.D]+[0,self.H*.5,0]
        d,outer,end,corner=self.matrix(cloud)
        valid=(d>.21)&(outer>.29)
        p=cloud[valid];x,y,z=p.T
        d,outer,end,corner=self.matrix(p)
        # Roughly distributed large cells. A shallow skew of the extrusion
        # direction makes the major blades follow the kiln texture.
        scale=self.scale
        G=p*scale
        tree=cKDTree(G)
        occupied=np.zeros(len(p),bool)
        gap=float(os.getenv('SPACING',17.36 if self.dark else 16.94))
        selected=[]
        for i in range(len(p)):
            if occupied[i]:continue
            selected.append(i)
            occupied[tree.query_ball_point(G[i],gap*rng.uniform(.841,1.232))]=True
        coarse=len(selected)
        # An advancing band of weak mineral inclusions crosses the loaded
        # ligaments. Use a secondary population of nuclei around each band.
        s=1 if self.dark else -1
        q=x*s+6.5*np.sin(z/23.)
        line1=np.abs(q-.762*y+39)
        line2=np.abs(q+.63*y-42.)
        zone=np.exp(-(np.minimum(line1,line2)/14.)**2)
        lip=np.exp(-end/6.)*(.25+np.exp(-d/3.))
        web=np.exp(-(corner/6.)**2)
        score=.179+zone*1.042+lip*1.54+web*.457
        # Leave a more coherent piece of the far wall in each test.
        shadow=s*x<-42
        score[shadow]*=.232
        count=int(os.getenv('SHEAR',37 if self.dark else 43))
        for j in range(count):
            i=rng.choice(len(p),p=score/score.sum())
            reach=rng.uniform(6.5,17.)*float(os.getenv('RADIUS',1.))
            v=tree.query_ball_point(G[i],reach)
            a=G[v]-G[i]
            direction=unit([rng.uniform(-1.,1.),rng.uniform(-.9,.76),rng.uniform(-.83,.976)])
            dist=np.linalg.norm(a,axis=1)
            weight=np.exp(-.85*(dist/reach)**2-1.43*(a@direction/(.54*reach))**2)
            idx=rng.choice(v,size=min(84,len(v)),p=weight/weight.sum(),replace=False)
            taken=0
            step=rng.uniform(2.48,5.14)*float(os.getenv('FINE',1.))
            size=rng.integers(6,17)
            for jx,k in enumerate(idx):
                if np.min(np.linalg.norm(G[k]-G[selected],axis=1))>step:
                    selected.append(k);taken+=1
                    if taken>=size:break
            score[v]*=.173
        print('nuclei',coarse,'broad',len(selected)-coarse,'fine')
        return p[selected]

def inspect(seed,trial):
    folder=BAKE/'claybrick'/str(seed)
    s=Sawn(seed);m=s.blank()
    s.scale=np.array([1.0,1.042 if s.dark else 1.119,.781 if s.dark else .793])
    if trial=='C':s.scale[2]=.689
    seeds=s.sites()
    print(seed,'volume',m.volume(),'sites',len(seeds),flush=True)
    parts=partition(m,seeds,scale=s.scale,warp=field(1.528,seed),refinement=1,pad=17,threshold=1.1)
    volume=np.array([a['volume'] for a in parts])
    print('size',np.round(np.quantile(volume,[0,.1,.25,.5,.75,.9,.976,1]),1),'mm3')
    print('mass coarse/fine %',np.round([volume[volume>4500].sum()/volume.sum()*100,volume[volume<420].sum()/volume.sum()*100],3))
    outfile=folder/('blank-'+trial+'.pkl')
    # Persist only the brick parameters without a __main__ reference.
    copy=Brick(seed);copy.__dict__.update(s.__dict__)
    outfile.write_bytes(pickle.dumps((copy,parts)))
    return s,parts
if __name__=='__main__':
    for key in sys.argv[1:] or ['52','65']:
        inspect(int(key),os.getenv('BLANK','B'))
