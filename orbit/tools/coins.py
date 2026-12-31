"""Confined-height stack of annealed metal tokens.

A slab approximation with rim coining, radial flow, isotropic hardening,
sliding friction and elastic recovery. A common force passes through each
column, while neighbouring columns have a common platen position.
"""
from process import *
from scipy.optimize import brentq

# Illustrative constitutive parameters. These are soft workshop blanks.
# Young [MPa], initial yield [MPa], hardening [MPa], exponent, friction
laws=np.array([[69000,27,114,.43,.082],[111000,47,238,.51,.074],[96000,61,303,.55,.104]])
def stack(rng,n,small,reverse):
    coins=[]
    for j in range(n):
        m=(0,1,0,2,1,0,2,0,0,1,2,0,1,0,1,2,0,1,2,0,1,0,2)[j]
        if reverse:m=(m+1)%3
        if j==n-1:m=2 if not reverse else 1
        base=(8.58 if small else 11.19)
        r=base*[.985,1.,1.026][m]*rng.uniform(.987,1.016)
        h=(1.84 if small else 2.5)*[1.016,.962,.993][m]*rng.uniform(.969,1.041)
        angle=rng.uniform(-np.pi,np.pi) if j<n-1 else rng.uniform(-.2,.34)
        rim=rng.uniform(.050,.093)
        coins.append(dict(mat=m,r=r,h=h,angle=angle,rim=rim,n=int([96,112,120][m]),texture=float(rng.random())))
    h=np.array([a['h'] for a in coins])
    r=np.array([a['r'] for a in coins]);rim=np.array([a['rim'] for a in coins])
    y,sy,k,m,mu=laws[[v['mat'] for v in coins]].T
    sy*=rng.uniform(.918,1.083,n);k*=rng.uniform(.957,1.041,n)
    a0=np.pi*r*r
    eff=h-1.75*rim
    e=np.linspace(0.,1.31,2104)[:,None]
    # Force needed to continue upsetting a disk: current circular area,
    # flow curve and the first-order friction correction of a slab model.
    press=a0*np.exp(e)*(sy+k*e**m)*(1+2*mu*r/(3*eff)*np.exp(1.5*e))
    def field(f):
        f=np.atleast_1d(f)[:,None]
        eps=np.stack([np.interp(f[:,0],press[:,j],e[:,0]) for j in range(n)],axis=-1)
        relief=np.exp(-f/(.29*sy*a0))
        elastic=f/(y*a0*np.exp(eps))
        wall=eff*np.exp(-eps)*(1.-elastic)
        return eps,relief,elastic,wall+1.75*rim*relief
    forces=np.linspace(0,228000,3649)
    heights=field(forces)[3].sum(1)
    return coins,h.sum(),lambda gap:np.interp(gap,heights[::-1],forces[::-1]),field

def make(seed):
    small=seed!=52
    rng=np.random.default_rng(52039+seed)
    stacks=[stack(rng,16 if small else 19,small,False)]
    if small:stacks.append(stack(rng,15,True,True))
    cap=192850 if not small else 185600
    starts=[q[1] for q in stacks];height=max(starts)
    lower=brentq(lambda y:sum(s[2](y) for s in stacks)-cap,.1,height)
    c=Job('coins',seed,height,down=2.94 if small else 3.16,approach=.55,hold=.29,up=.88,pause=.46,clearance=17.,fps=120)
    c.meta['model']='slab'
    c.clamp_gap(lower)
    c.cue(c.contact,'压住齿边')
    c.cue(c.reached(.125),'浮雕压平')
    c.cue(c.reached(.57),'金属外扩')
    c.cue(c.bottom,'叠层压实')
    c.cue(c.release,'弹性恢复')
    index=c.at(c.bottom)
    allColumns=[];strains=[];parallel=[];settings=[];maxHeightError=0;volResidual=0;columns=[]
    for column,(coins,H,forceAt,field) in enumerate(stacks):
        n=len(coins)
        tallest=min(H,height)
        contact=int(np.argmax(c.gap<=H))
        f=forceAt(c.gap);f[c.t>c.release]=0
        eps,relief,elastic,h=field(f)
        # Restore only recoverable elastic compression on unloading.
        spring=(h[index]-1.75*relief[index]*np.array([d['rim'] for d in coins]))*elastic[index]/(1-elastic[index])
        back=clamp((c.gap-lower)/(spring.sum()+1.e-10))*(c.t>c.release)
        eps[index:]=eps[index];relief[index:]=relief[index]
        h[index:]=h[index]+back[index:,None]*spring
        f[c.t>c.release]=f[index]*(1.-back[c.t>c.release])
        c.F+=f
        parallel.append(f)
        dt=(h-1.75*relief*np.array([d['rim'] for d in coins]))*elastic/(1.-elastic)
        dt[index:]=(1.-back[index:,None])*spring
        strains.append(dt)
        assert np.min(h)>.42
        test=h.sum(1)-np.minimum(H,np.maximum(c.gap,lower))
        maxHeightError=max(maxHeightError,np.max(test))
        # Center line has small handling errors. The evolving component is
        # constrained by friction in adjoining layers. Limit motion at dies.
        j=np.linspace(-1,1,n)
        offset=rng.uniform(-.54,.54,(n,2))
        shape=(np.cos(j*2.87+.128*column)[:,None]+.12*rng.normal(size=(n,1)))
        offset+=shape*rng.uniform(.43,.81,(1,2))*(-1 if column else 1)
        a=rng.uniform(-1,1,(n,2))
        shear=gaussian_filter1d(a,1.22,axis=0)
        shear*=np.array([2.05,1.13])
        displace=(1-j*j)[:,None]*(shape*[1.18,.51]+shear)
        to=c.progress[:,None,None]**.9
        center=offset+to*(displace+np.sin(to*5.+j[None,:,None]*4)*.112)
        # Fade in local rolling at the onset of sustained flow.
        center+=.306*(1-relief)[:,:,None]*a
        center[:,:,0]+=0 if not small else (-9.71 if column==0 else 9.71)
        center[:,:,1]+=0 if not small else (1.14 if column==0 else -1.14)
        y=h.cumsum(1)-h*.5
        radii=np.array([q['r'] for q in coins])*np.exp(.5*eps)
        # Integrated radial flux check for the irreversible bulk deformation.
        Vref=np.array([q['r']**2*(q['h']-q['rim']*1.75) for q in coins])
        V=radii**2*(h-1.75*relief*np.array([q['rim'] for q in coins]))/(1-elastic.clip(0,.01))
        volResidual=max(volResidual,float(np.max(abs(V[:index+1]/Vref-1))))
        turn=np.array([v['angle'] for v in coins])[None,:]+.067*a[None,:,0]*(1-relief)+.041*eps
        stream=np.stack([center[:,:,0],y,center[:,:,1],h,radii,eps,relief,turn],axis=-1)
        for i,q in enumerate(coins):
            q.update(column=column,slot=i,outer=bool(i==n-1))
            c.event(c.t[contact]+min(.018,.00048*(n-i)), 'clink',*center[contact,i],gain=(1 if i==n-1 else rng.uniform(.036,.121)),m=q['mat'],radius=q['r'],height=q['h'])
            rise=int(np.argmax(eps[:,i]>.018))
            if rise>0:
                c.event(c.t[rise],'give',*center[rise,i],gain=min(1.,eps[index,i]**.6),m=q['mat'],radius=q['r'],height=q['h'])
            c.event(c.release+.006+rng.exponential(.029),'cool',*center[index,i],gain=rng.uniform(.064,.238),m=q['mat'],radius=q['r'],height=q['h'])
        allColumns.append(stream)
        settings.extend(coins);columns.append(dict(size=n,height=H,contact=c.t[contact],peak=float(f[index])))
    if small:
        # Project the two columns apart by the radius of their barrelled
        # equators. Tool contact is horizontal, so layers are free to spread.
        a,b=allColumns
        for k in range(c.n):
            p,q=a[k],b[k]
            vertical=abs(p[:,None,1]-q[None,:,1])
            mask=vertical<.5*(p[:,None,3]+q[None,:,3])
            r1=p[:,4]*(1.005+.071*clamp(p[:,5]/.58))
            r2=q[:,4]*(1.005+.071*clamp(q[:,5]/.58))
            dist=np.hypot(p[:,None,0]-q[None,:,0],p[:,None,2]-q[None,:,2])
            shift=max(0,(r1[:,None]+r2[None,:]-dist)[mask].max())
            p[:,0]-=shift*.527;q[:,0]+=shift*.527
    stream=np.concatenate(allColumns,axis=1)
    assert maxHeightError<.015 and volResidual<.0001
    c.meta.update(coins=settings,height=height,dual=small)
    c.push('parallelLoad',np.stack(parallel,axis=1).astype('f'))
    c.push('elastic',np.concatenate(strains,axis=1).astype('f'))
    c.push('layers',stream,True,[.001,.002,.001,.00019,.0007,.00004,.00004,.00015])
    c.extra(radial=np.sum(abs(np.gradient(stream[:,:,4],axis=0)),axis=1)*c.fps,
            slip=np.sum(np.linalg.norm(np.gradient(stream[:,:,[0,2]],axis=0),axis=2),axis=1)*c.fps)
    stats=dict(height=height,end=lower,columns=columns,peakN=c.F.max(),volumeResidual=volResidual,maxTopErrorMM=maxHeightError)
    print(stats)
    c.finish(stats)
if __name__=='__main__':
    for seed in (52,36):make(seed)
