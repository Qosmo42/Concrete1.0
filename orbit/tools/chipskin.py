"""Generate matching rounded outer skins and fresh jagged interior edges.

Vertex indices on each side of an internal edge are paired in the stream.
Consequently a tight shot of the pristine stack has smooth curved skins
without showing the simulation tessellation.
"""
from wafers import *
from shapely import contains_xy
from scipy.spatial import Delaunay
from blister import relief
class Skins:
    def __init__(self,seed,panels,coarse=False):
        self.coarse=coarse
        self.seed=seed
        occurrences={}
        for p in panels:
            ring=p['xy']
            for a,b in zip(ring,np.roll(ring,-1,axis=0)):
                key=self.code(p,a,b)
                occurrences.setdefault(key,[]).append(p['index'])
        self.remaining={};self.panels=[];self.occ=occurrences;self.pairs=[]
        self.vertices=[];self.normals=[];self.reference=[];self.tag=[];self.faces=[]
        self.total=0
        self.border=set((j,v)for (j,a,b),q in occurrences.items() if len(q)==1 for v in (a,b))
        for p in panels:self.shell(p)
        assert not self.remaining
        self.faces=np.vstack(self.faces)
        self.vertices=np.vstack(self.vertices)
        self.normals=np.vstack(self.normals)
        self.reference=np.vstack(self.reference)
        self.tag=np.vstack(self.tag)
        print('wafer mesh',len(self.vertices),'drawn verts',len(self.faces),'facets',len(self.pairs),'stitch pairs')
    def code(self,p,a,b):
        return (p['layer'],*sorted([tuple(np.round(a,5)),tuple(np.round(b,5))]))
    def shell(self,p):
        j=p['layer'];seed=self.seed
        base=self.total
        rng=np.random.default_rng(19437+p['index']*418+seed)
        edges=[];ridge=[];exterior=[]
        ring=p['xy']
        for a,b in zip(ring,np.roll(ring,-1,axis=0)):
            key=self.code(p,a,b)
            cat=self.occ[key]
            l=np.linalg.norm(b-a)
            pitch=1.887 if self.coarse else (.708 if len(cat)==2 else .537)
            m=int(np.ceil(l/pitch))
            edge=a+np.arange(m)[:,None]/m*(b-a)
            if len(cat)==2:
                start=len(edges)
                opposite=self.remaining.pop(key,None)
                if opposite is None:self.remaining[key]=(base,p['index'],start,m)
                else:ridge.append((start,m,opposite))
            edges.extend(edge)
            exterior.extend([len(cat)==1]*m)
        n=len(edges)
        e=np.array(edges)
        exterior=np.array(exterior,bool)
        lips=exterior|np.roll(exterior,1)|np.asarray([(j,tuple(q))in self.border for q in np.round(e,5)])
        def offset(x,x0):
            a,b=x.T
            return np.c_[np.sin(.937*a+1.256*b+j*1.22+x0)+.58*np.cos(3.652*a-2.23*b+j),
                         np.sin(1.321*a-1.83*b+j*.29+x0)-.47*np.cos(2.611*a+2.67*b-1.674*j)]
        lo,hi=ring.min(0),ring.max(0)
        pitch=2.539 if self.coarse else 1.198
        xx,zz=np.mgrid[lo[0]:hi[0]:pitch,lo[1]:hi[1]:pitch*.931]
        g=np.c_[xx.ravel(),zz.ravel()]
        g+=rng.uniform(-.195,.195,size=g.shape)*pitch
        interior=Polygon(ring).buffer(-.429*pitch)
        if not interior.is_empty:g=g[contains_xy(interior,g[:,0],g[:,1])]
        else:g=g[:0]
        points=np.concatenate([e,g])
        N=len(points)
        # Delaunay triangles have positive 2D winding, so the upper side
        # reverses its indices in the Y-up three-dimensional frame.
        tri=Delaunay(points).simplices
        a,b,c=points[tri].transpose(1,0,2)
        area=(b-a)[:,0]*(c-a)[:,1]-(c-a)[:,0]*(b-a)[:,1]
        tri=tri[area>.000001]
        t=np.arange(n);nt=(t+1)%n
        xz=points+.125*offset(points,.6)
        if not self.coarse:
            xz[:n]+=(.047*offset(points[:n]*2.59,.193)+.022*offset(points[:n]*3.15,.719))*(1.-.51*lips)[:,None]
        x,z=xz.T
        normal=gradient(seed,j,xz)
        Y=unit(np.c_[-normal[:,0],np.ones(N),-normal[:,1]])
        mid=ordinates(seed,j,xz,p['h'])
        mid[:,1]+=.038*np.cos(.902*x-.633*z+1.12*j)+.027*np.sin(2.142*x+1.733*z+j*.537)
        h=.473*p['gauge']+.029*np.sin(.81*x-.493*z+1.976*j)+.022*np.cos(.537*x+.981*z+j*.61)
        h[:n]-=lips*.092
        # At the outer lip the shell has a slight, broad rolled edge.
        midline=mid[:n].copy()
        outward=unit(np.c_[e[:,0],np.zeros(n),e[:,1]])
        outward=unit(outward-Y[:n]*np.sum(outward*Y[:n],axis=1,keepdims=True))
        midline+=outward*lips[:,None]*.213
        midline[:,1]+=.061*np.sin(e[:,0]*1.842-e[:,1]*1.42+j*.74)
        midline[:,::2]+=.079*offset(e,.29)+(.069+.039*(1.-lips))[:,None]*offset(e*2.31,1.38)
        a=h+relief(j,xz,1)*.97
        b=h+relief(j,xz,-1)*.97
        layer1=mid+a[:,None]*Y
        layer2=mid-b[:,None]*Y
        step=.048*(1.-lips[:,None]*.68)
        layer1[t,::2]+=step*offset(e*2.01,3.49)
        layer2[t,::2]+=step*offset(e*2.36,-1.755)
        # Duplicated positions at the edge have their own rough break
        # normals, while smooth top and bottom retain a shared baked normal.
        body=np.vstack([layer1,layer2,layer1[t],midline,layer2[t]])
        v1=unit(Y[:n]+outward*(.453*lips[:,None]))
        v2=unit(-Y[:n]+outward*(.418*lips[:,None]))
        nta=unit(Y+.029*unit([.39,.13,.43]))
        ntb=unit(-Y+.022*unit([-.55,.36,.88]))
        nta[t]=v1;ntb[t]=v2
        side=unit(np.cross(Y[:n],midline[nt]-midline[t]))
        side=unit(side+np.roll(side,1,axis=0))
        norm=np.vstack([nta,ntb,unit(side+Y[t]*.292),side,unit(side-Y[t]*.268)])
        # Surface coordinates track the material, including its curvature.
        material=np.vstack([layer1,layer2,layer1[t],midline,layer2[t]])
        material[:,1]+=j*3.057
        self.vertices.append((body-p['center'])@p['plane'])
        self.normals.append(norm@p['plane'])
        self.reference.append(material)
        lip=np.r_[lips,np.zeros(N-n,bool)]
        color=np.r_[np.zeros(N*2),np.tile(np.where(lips,1.,2.),3)]
        self.tag.append(np.c_[np.repeat(j,len(body)),color,
                     np.r_[lip,lip,np.tile(lips,3)],np.r_[np.ones(N),-np.ones(N),np.ones(n),np.zeros(n),-np.ones(n)]])
        faces=[tri[:,[0,2,1]],tri+N]
        for offset in [2*N,2*N+n]:
            # CCW in the XZ projection. Top -> next top -> next bottom
            # must face outward along Y cross tangent.
            faces.extend([offset+np.c_[t,nt,nt+n],offset+np.c_[t,nt+n,t+n]])
        self.faces.append(np.vstack(faces)+base)
        self.panels.append((base,N,n))
        self.total+=len(body)
        for start,m,other in ridge:
            prev,index,s,d=other
            assert m==d
            a=(start+np.arange(m+1))%n
            _,NN,nn=self.panels[index]
            b=(s+np.arange(m,-1,-1))%nn
            for k,h0 in enumerate([0,N,2*N+n]):
                u0=[0,NN,2*NN+nn][k]
                for ai,bi in zip(a,b):self.pairs.append((base+h0+ai,prev+u0+bi))
    def send(self,c):
        c.push('surface',self.vertices,False,.0012)
        c.push('skinNormal',self.normals,False,1/32766.)
        c.push('crumb',self.reference,False,.0041)
        c.push('shade',self.tag.astype('<i2'))
        c.push('facets',self.faces.astype('<u4'))
        c.push('panels',np.array(self.panels,dtype='<u4'))
        c.push('joins',np.unique(np.asarray(self.pairs),axis=0).astype('<u4'))
if __name__=='__main__':
    for arg in sys.argv[1:] or ['52']:
        seed=int(arg);c,meta,plates,*_=pickle.load(open(BAKE/'chips'/str(seed)/'input.pkl','rb'))
        s=Skins(seed,plates)
        a,b=np.array(s.pairs).T
        err=np.linalg.norm(s.reference[a]-s.reference[b],axis=1)
        print('stitched surface residual',np.quantile(err,[.9,.99,1]))
        pickle.dump(s,(c.folder/'skin.pkl').open('wb'))
