"""A little cast confection with ears, soft muzzle, dimples and paw pads.
Surface and interior quadrature sample one signed field. A packing solve
settles the individual candies before the stroke starts."""
from fracture import *
from skimage.measure import marching_cubes
import pickle
def sdf(x,y,z):
    def ball(a,b,c,X,Y,Z):
        p=(x-a)/X;q=(y-b)/Y;r=(z-c)/Z
        f=p*p+q*q+r*r
        return (np.sqrt(f)-1)*np.sqrt((f+.001)/(p*p/(X*X)+q*q/(Y*Y)+r*r/(Z*Z)+.00001))
    def smoothMin(d,e,t):
        g=np.maximum(0.,1.-np.abs(d-e)/t)
        return np.minimum(d,e)-.25*t*g*g
    def add(d,t,*params):return smoothMin(d,ball(*params),t)
    def carve(d,t,*params):return -smoothMin(-d,ball(*params),t)
    d=ball(0,-3.23,-.46,6.69,8.69,5.17)
    d=add(d,1.78,0,6.38,.07,7.76,6.81,5.11)
    d=add(d,1.09,0,-4.62,2.41,5.02,5.01,3.56)
    d=add(d,.906,0,4.84,4.36,4.17,3.17,2.29)
    d=add(d,.307,0,5.73,6.42,1.641,1.029,.899)
    d=carve(d,.261,0,3.23,6.638,2.179,.515,.602)
    for h in (-1.,1.):
        d=add(d,.641,h*5.81,11.72,.138,3.221,3.34,3.171)
        d=carve(d,.471,h*6.077,12.031,3.329,1.812,1.812,1.561)
        d=add(d,1.074,h*3.899,-10.47,-.23,3.713,4.02,5.263)
        d=add(d,.541,h*4.416,-10.82,3.821,3.58,3.76,2.078)
        d=add(d,.291,h*4.398,-11.08,5.517,2.33,2.53,.695)
        for offset in (-1.26,0.,1.26):d=add(d,.192,h*4.414+offset,-8.81,5.33,.53,.613,.46)
        d=add(d,.961,h*6.572,-.887,.69,2.91,4.484,3.634)
        d=add(d,.47,h*6.75,-.642,3.54,2.644,2.941,1.877)
        d=carve(d,.213,h*3.121,8.066,4.952,1.427,1.536,1.093)
        d=add(d,.142,h*3.177,8.089,4.399,.971,1.135,.998)
        d=add(d,.214,h*3.002,8.391,5.204,.321,.367,.373)
    # Flat open face of the starch mould, with a rounded rim.
    d=-smoothMin(-d,z+4.214,.68)
    return d

def cut(step):
    x,y,z=[np.arange(-a,a+.001,step) for a in (10.4,16.,8.14)]
    m=sdf(*np.meshgrid(x,y,z,indexing='ij',sparse=True))
    verts,faces,norm,_=marching_cubes(m,0.,spacing=(step,)*3,gradient_direction='ascent')
    verts=verts+[x[0],y[0],z[0]]
    faces=faces.copy()
    if np.sum(orient(verts[faces])*norm[faces[:,0]])<0:faces=faces[:,::-1]
    # Calculate orientation from the signed volume, independent of the
    # implementation's choice of face winding.
    a,b,c=verts[faces].transpose(1,0,2)
    V=np.sum(a*np.cross(b,c))/6.
    if V<0:faces=faces[:,::-1]
    return verts,faces.copy(),abs(V)
def pack(op,verts):
    r=op['die'];top=op['plate']
    c=Job('gummy',17,493.,down=.48,up=.08,hold=.3,pause=.14,fps=120)
    # Chamber facets are construction-only. The pressure calculation
    # uses an exact cylinder.
    fixed=[]
    from scipy.spatial.transform import Rotation
    for j in range(52):
        t=j*pi/26.
        fixed.append(dict(type='box',half=[3.11,126,2.],p=[(r+2.)*np.sin(t),top+92,(r+2.)*np.cos(t)],q=Rotation.from_rotvec([0,t,0]).as_quat(),e=.06))
    w=Debris(c,floor=top,scale=19,bedFriction=.48,iterations=8,pgs=2,substeps=4,drag=3.41,tumble=4.12,mu=.438,e=.082,ccd=False,fixed=fixed)
    rng=np.random.default_rng(75739436)
    u=rng.uniform
    hull=verts[ConvexHull(verts).vertices]
    vec=rng.normal(size=(3,476))
    pick=np.unique(np.argmax(hull@vec,axis=0))
    hull=hull[pick]
    colors=[]
    for j in range(4):
        theta=u(-.24,.24)+j*.387
        for k in range(13):
            a=theta+2*pi*k/9
            if k<9:
                rad=u(29.13,31.97)
                pos=[np.sin(a)*rad,top+20.6+33.13*j+u(-1.59,1.59),np.cos(a)*rad]
                twist=(pi if u()<.193 else 0.)+u(-.21,.25)
                R=Rotation.from_euler('YXZ',[a+u(-.227,.218),u(-.132,.21),twist])
            else:
                h=(k-9)*.5*pi+j*.39
                pos=[np.sin(h)*13.34,top+19.71+33.13*j+u(-1.41,1.524),np.cos(h)*13.34]
                R=Rotation.from_euler('YXZ',[h+u(-.16,.16),u(-.234,.248),u(-.128,.121)+(pi if k%2 else 0)])
            w.body(points=(hull*.989).ravel(),q=R.as_quat(),p=pos,first=0,density=1210)
            colors.append((k*3+j*2+int(u(0.,2.11)))%7)
    w.solve()
    a=w.motion[-1].astype(float)
    print('Rigid pack maximum last speed mm/s',np.max(np.linalg.norm(a[:,:3]-w.motion[-2,:,:3],axis=1))*c.fps)
    return a,np.asarray(colors)
def fill(op,path):
    verts,faces,V=cut(.384)
    f=BAKE/'gummy'/'17'/'packed.pkl'
    key=(op['plate'],op['die'],len(verts))
    if f.exists() and pickle.load(open(f,'rb'))[0]==key:
        _,poses,colors=pickle.load(open(f,'rb'))
    else:
        poses,colors=pack(op,verts)
        pickle.dump((key,poses,colors),open(f,'wb'))
    center=poses[:,:3]
    mat=Rotation.from_quat(poses[:,3:]).as_matrix()
    def world(v):return np.einsum('aij,pj->api',mat,v)+center[:,None,:]
    hull=world(verts)
    print('mesh',len(verts),len(faces),'V per gummy',round(V,2),'bed',np.min(hull[:,:,1])-op['plate'],'rad',np.linalg.norm(hull[:,:,[0,2]],axis=2).max())
    # Shift a common microscopic bed allowance into the pitch.
    H=np.max(hull[:,:,1])-op['plate']
    step=op['pitch'];rng=np.random.default_rng(43601)
    x,y,z=[np.arange(-a,a+.01,step) for a in (10.4,16.,8.141)]
    X=np.stack(np.meshgrid(x,y,z,indexing='ij'),axis=-1).reshape(-1,3)
    X+=rng.uniform(-.122,.122,X.shape)*step
    X=X[sdf(*X.T)<0]
    w=world(X)
    n=len(X)
    records=np.c_[w.reshape(-1,3),np.full(n*len(poses),V/n),np.repeat(colors,n),np.repeat(np.arange(len(poses)),n)]
    pickle.dump(dict(V=V,verts=verts,faces=faces,poses=poses,colors=colors,local=X,step=step),open(path/'cast.pkl','wb'))
    return records,H

if __name__=='__main__':
    from extrude import params,folder
    d=folder(52);d.mkdir(exist_ok=True,parents=True)
    a,H=fill(params(52),d)
    print(len(a),np.sum(a[:,3]),H)
