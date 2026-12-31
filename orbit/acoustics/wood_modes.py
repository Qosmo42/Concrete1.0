"""Orthotropic elastic modes for the splitting billet.

As the crack opens, integrate the decreasing area of the bonded parts.
Polynomial trial functions have three independent components on each sector.
A separate free-body basis is used when those same sectors hit the bed.
Elastic constants, seating impedance and damping are engineering estimates.
"""
from field import *
from eigen import cached,integrate,recipe,basis
from scipy.spatial import ConvexHull
from scipy.linalg import block_diag,eigh
from scipy.spatial.transform import Rotation

def wood_tensor(white):
    # Local axis 1 is parallel to the fibre, axis 2 is approximately
    # radial. Reciprocal cross compliance keeps the energy positive.
    E=np.array([.842,13.29,1.594]if white else [.573,10.08,.937])*1.e9
    c=np.array([[1.,-.101,-.337],[-.101,1.,-.099],[-.337,-.099,1.]])
    C=np.linalg.inv(c/np.sqrt(E[:,None]*E[None,:]))
    T=np.zeros((3,3,3,3))
    for i in range(3):
        for j in range(3):T[i,i,j,j]=C[i,j]
    for i,j,mu in [(0,1,.76 if white else .572),(1,2,.939 if white else .71),(0,2,.191 if white else .093)]:
        T[i,j,i,j]=T[i,j,j,i]=T[j,i,i,j]=T[j,i,j,i]=mu*1.e9
    return T
def solid(props,white,N):
    n=np.array(props['radial'])
    y=np.array([0.,1.,0.])
    A=np.column_stack([np.cross(y,n),y,n])
    p=np.array(props['points'],float).reshape(-1,3)
    hull=ConvexHull(p)
    q=p@A
    matches=hull.simplices
    scale=np.maximum(np.max(abs(q),axis=0),1.)
    tetra=(q/scale)[matches]
    weights=abs(np.linalg.det(tetra))
    args,factor=recipe(N)
    moment=integrate(tetra,weights/weights.sum(),args)*factor
    P,_,grad,_,_,pair=cached(N)
    G=moment[pair]
    volume=hull.volume*1.e-9
    r=P*1000./scale
    d=len(P)
    D=np.empty((3,3,d,d),'d')
    for i in range(3):
        for j in range(3):
            D[i,j]=G[np.ix_(grad[:,i],grad[:,j])]*(r[:,i,None]*r[:,j])
    K=np.einsum('iajb,abkl->ikjl',wood_tensor(white),D,optimize=True).reshape(3*d,3*d)*volume
    M=np.kron(np.eye(3),G)*props['mass']*.001
    tri=p[matches]
    areas=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)*.5
    face=hull.equations[:,:3]
    # Surface velocity integrated over the visible hemispheres for a
    # small microphone above the table. Retain weak radiation at grazing
    # incidence for the diffuse room.
    line=norm(np.array([.091,.39,.96]))
    radiance=.093+np.maximum(0.,face@line)
    B=basis((tri.mean(1)@A)/scale,N)
    receiver=((face@A).T*(radiance*areas/areas.sum()))@B
    # A second receiver on the anvil picks up structural sound below
    # the most efficient radiation band.
    pad=((face@A).T*((.031+np.maximum(0.,-face[:,1]))*areas/areas.sum()))@B
    meta=dict(A=A,scale=scale,com=np.array(props['center']),V=volume)
    return M,K,receiver.ravel(),pad.ravel(),meta

def at(m,x,N):
    a=m['A']
    p=np.atleast_2d(x)
    phi=basis((p-m['com'])@a/m['scale'],N)
    return (a[None,:,:,None]*phi[:,None,None,:]).reshape(len(p),3,-1)
def contacts(centers,H,R,sections,N):
    n=len(sections);d=3*len(cached(N)[0])
    bed=[];blade=[];braces=[];ordinate=[]
    def row(i,x):
        a=np.zeros((len(x),3,n*d))
        a[:,:,i*d:(i+1)*d]=at(sections[i],x,N)
        return a
    for i,m in enumerate(sections):
        angle=np.arctan2(centers[i,2],centers[i,0])
        u=angle+np.linspace(-.757,.757,5)*pi/n
        lower=np.array([[r*np.cos(z),0.,r*np.sin(z)]for r in [R*.43,R*.776]for z in u])
        bed.append(row(i,lower))
        base=angle-pi/n
        y=np.linspace(.04,.96,12)
        horizontal=np.linspace(.134,.854,5)*R
        rope=np.array([[r*np.cos(base),j*H,r*np.sin(base)]for j in y for r in horizontal])
        difference=row(i,rope)-row((i-1)%n,rope)
        braces.append(difference)
        ordinate.extend(rope[:,1]/H)
        tip=np.array([[r*np.cos(base),H,r*np.sin(base)]for r in horizontal])
        for j in (i,(i-1)%n):blade.append(row(j,tip))
    return np.vstack(bed),np.vstack(blade),np.vstack(braces),np.asarray(ordinate)
def solve(folder,seed,N=4):
    white=seed==69
    raw=json.loads((folder/'rigid.json').read_text())
    groups=raw['spec']
    n=len(groups)
    centers=np.array([[np.cos(i*2*pi/n+(pi/4 if white else 0.)),0.,np.sin(i*2*pi/n+(pi/4 if white else 0.))]for i in range(n)])
    H=97.41 if white else 110.78
    R=49.57 if white else 46.76
    for i,g in enumerate(groups):
        p=Rotation.from_quat(g['q'])
        a=np.array(g['p'])
        # Recover the undistorted material origin from the stored
        # take, including its small heel shift.
        off=centers[i]*(1.716+.334*np.sin(5.76*i+1.673)if white else 1.876+.334*np.sin(5.76*i+1.673))
        local=np.array(g['points']).reshape(-1,3)
        center=p.inv().apply(a-off)
        center[1]=-local[:,1].min()
        g.update(radial=centers[i],center=center)
    mats=list(zip(*(solid(g,white,N)for g in groups)))
    M=block_diag(*mats[0]);K=block_diag(*mats[1])
    receiver=np.hstack(mats[2]);pad=np.hstack(mats[3])
    bed,top,bond,height=contacts(centers,H,R,mats[4],N)
    def join(C,k):
        T=C.reshape(-1,len(K))
        return T.T@(T*(np.asarray(k)+np.zeros(C.shape[:2])).reshape(-1,1))
    base=join(bed,np.array([4.82,11.87,4.82])*1.e6/len(bed))
    front=join(top,np.array([13.23,6.91,13.23])*1.e6/len(top))
    slices=[0.,.048,.134,.24,.376,.48,.61,.722,.806,.891,.942,.975,.993]
    frequencies=[];vectors=[];loss=[];radiation=[]
    for q in slices:
        link=smooth((1.-q-height+.073)/.138)**1.54
        B=join(bond,link[:,None]*np.array([2.38,1.16,2.38])*1.e8/60.)
        support=base+front*(.26+.776*smooth(q/.25))*(1.-.597*smooth((q-.744)/.252))
        values,U=eigh(K+B+support,M,subset_by_index=(0,61),driver='gvx',check_finite=False)
        f=np.sqrt(np.maximum(values,1.e-22))/(2*pi)
        lossBond=sat(np.sum(U*(B@U),axis=0)/np.maximum(values,1.))
        lossRest=sat(np.sum(U*(support@U),axis=0)/np.maximum(values,1.))
        damping=19.1+pi*f*((.0194 if white else .0241)+.062*lossBond**.77+.053*lossRest**.72+.0076*(f/8111.)**1.24)
        pickup=(receiver@U+.72*(pad@U))
        pickup*=np.sqrt(f/(f+231.))*smooth((17979.-f)/3154.)
        frequencies.append(f);vectors.append(U.T)
        loss.append(damping);radiation.append(pickup)
    out=dict(freq=frequencies,vector=vectors,decay=loss,listener=radiation,slices=slices,N=N)
    for attr in ('A','scale','com'):out[attr]=np.stack([g[attr]for g in mats[4]])
    free=[]
    for i in range(n):
        lam,U=eigh(mats[1][i],mats[0][i],subset_by_index=(6,34),driver='gvx',check_finite=False)
        f=np.sqrt(np.maximum(lam,0))/(2*pi)
        listener=(mats[2][i]@U+.216*mats[3][i]@U)*smooth((18054.-f)/2554.)
        free.append([f,U.T,listener])
    out.update(freeF=np.stack([f[0] for f in free]),freeU=np.stack([f[1] for f in free]),freeW=np.stack([f[2] for f in free]))
    np.savez(folder/'wood-resonances.npz',**out)
    return dict(out)

def cache(seed):
    folder=job_path('timber',seed)
    tag=folder/'wood-resonances.npz'
    if tag.exists() and tag.stat().st_mtime_ns>max(Path(__file__).stat().st_mtime_ns,(folder/'rigid.json').stat().st_mtime_ns):
        return dict(np.load(tag))
    return solve(folder,seed)
if __name__=='__main__':
    for seed in [52,69]:
        d=cache(seed)
        print(seed,'intact / .806 / almost clear / free')
        for freq in (d['freq'][0],d['freq'][8],d['freq'][-1],d['freeF'][0]):print(np.rint(freq[:14]).astype(int))
