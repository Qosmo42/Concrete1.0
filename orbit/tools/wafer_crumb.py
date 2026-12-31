"""Brittle lips release a group of flakes, tiny pores and seasoning.
Emitter positions and directions on the material. Secondary particles
then interact with the moving convex skin envelopes and the machine.
"""
from wafers import *
import splinters
from types import SimpleNamespace

def grind(c,m,p,b,a,log):
    rng=np.random.default_rng(8613+361*c.seed)
    u=rng.uniform
    n=len(p)
    envelope=np.zeros((c.n,n,3),'f')
    envelope[:,:,1:]=-1.
    planes=[];offset=0
    models=np.zeros((n,9),'f')
    models[:,:2].view('i')[:]=[0,c.n]
    for j,t in enumerate(p):
        ring=t['collision']
        v=unit(np.roll(ring,-1,axis=0)-ring)
        side=np.stack([v[:,2],v[:,1],-v[:,0]],axis=1)
        half=t['t']*.5
        clip=np.vstack(([0.,1.,0.,half],[0.,-1.,0.,half],np.c_[side,np.sum(side*ring,axis=1)]))
        ext=np.linalg.norm(ring,axis=1).max()+.24+half
        plane0=np.max(ring@side.T-clip[2:,3])
        assert plane0<.0002 and clip[:,3].min()>-.044
        models[j,2:4].view('i')[:]=[offset,len(clip)]
        models[j,7:]=[ext,ext]
        envelope[:,j,0]=a[:,j,7]*half
        offset+=len(clip)
        planes.append(clip)
    w=SimpleNamespace(bodies=p,motion=a[:,:,:7].copy(),halfEnvelope=envelope)
    tactile=np.memmap(c.folder/'tactile.bin','f',mode='r',shape=(len(a),n,10))
    # Sources are tied to actual failed edges. A single spall cluster has
    # one dominant direction with a scattering cone, rather than a single
    # radial spray common to the entire stack.
    snaps=log[log[:,0]==0]
    breaks=np.loadtxt(c.folder/'bursts.dat',ndmin=2)
    assert np.all(np.abs(snaps[:,1]-breaks[:,1])<.0001)
    emit=[]
    totalMass=0.
    def spray(frame,i,o,along,normal,width,rich,energy,num,lip,pressed=False):
        nonlocal totalMass
        mat=tactile[frame,i]
        arm=o-a[frame,i,:3]
        drift=mat[4:7]+np.cross(mat[7:10],arm)
        drift*=min(.92,562./(.01+np.linalg.norm(drift)))
        r=unit([o[0],0.,o[2]])
        sideways=unit(np.cross(normal,along))
        if sideways@r<0:sideways=-sideways
        push=unit(sideways*u(.26,1.14)+r*u(.271,1.484)+normal*u(-.384,.519)+along*u(-1.012,1.062))
        for j in range(num):
            q=u()
            coarse=rich and q<(.19 if pressed else .247)
            grain=q>.787 and not pressed
            if grain:
                kind=3;size=u(.035,.127)
                hue=3 if u()<.713 else 2
            elif coarse:
                kind=2;size=.479+1.149*u()**1.364
                hue=1 if u()<.54 else 0
            else:
                kind=1;size=.096+.509*u()**2.06
                hue=int(u(0,2.77))
            if u()<.192:size*=.746
            aspect=u(.159,.428) if coarse else u(.329,.84)
            orientation=unit(push+normal*u(-.702,.661)+along*u(-.827,.736)+sideways*u(-.541,.556))
            gauge=p[i]['gauge']*a[frame,i,7]
            face=u(.199,.496)*gauge*(-1. if u()<.5 else 1.)
            x,y,z=o+along*u(-.492,.492)*width+normal*face+sideways*u(-.138,.138)
            release=min(c.n-1,frame+int(u()**2*u(.002,.014)*c.fps))
            y=max(min(.351,size),y)
            if x*x+z*z<c.meta['die']**2:y=min(c.gap[release]-.018,y)
            # More energy reaches a detached rim than a confined central pore.
            throw=u(41.,734. if lip else 372.)*(.33+.715*energy)
            velocity=drift+orientation*throw/(.78+size*.36)
            radius=min(.921,aspect*.719+.232)
            drag=u(.00125,.00382)*np.sqrt(.34/size)
            totalMass+=.000462*1.826*size**3*aspect
            emit.append([release,kind,x,y,z,*velocity,size,aspect,hue,radius,u(.125,.394),drag,u(.294,.615)])
    for row,entry in zip(snaps,breaks):
        _,t,i,j,x,y,z,work,width=row
        i=int(i);j=int(j)
        edge=np.asarray(b[int(entry[0])])
        k=min(c.n-1,int(np.ceil(c.fps*t)))
        layer=p[i]['layer']
        loc=np.hypot(edge[2]/34.,edge[4]/27.)
        skin=layer<2 or layer>=m['layers']-2
        exposed=loc>.829 or skin
        near=min(1.,.192+loc**3)
        energy=np.clip((work/.342)**.288,.16,1.43)
        chance=.154+.673*int(exposed)+.12*near
        if u()>=chance:continue
        rich=u()<.227+.384*near
        num=int((u(.49,5.13) if not rich else u(2.84,10.23))*energy**.4)
        if not num:continue
        R=Rotation.from_quat(a[k,i,3:7]).as_matrix()@p[i]['plane'].T
        spray(k,i,np.array([x,y,z]),R@edge[5:8],R@edge[8:11],width,rich,energy,num,exposed)
    # Pore collapse and rubbing can shed chips without opening a bond.
    prior=np.full(n,-1.)
    for row in log[log[:,0]==2]:
        _,t,idx,_,x,y,z,pressure,ratio=row
        i=int(idx);k=c.at(t)
        if t-prior[i]<.163 or u()>.081:continue
        if p[i]['layer'] in (0,m['layers']-1) or np.hypot(x,z)>23.:
            prior[i]=t
            R=Rotation.from_quat(a[k,i,3:7])
            ring=R.apply(p[i]['collision'])+a[k,i,:3]
            end=int(np.argmax(np.hypot(ring[:,0],ring[:,2])))
            mid=(ring[end]+ring[end-1])*.5
            v=ring[end]-ring[end-1]
            spray(k,i,mid,unit(v),R.apply([0,1,0]),np.linalg.norm(v),True,.57,int(u(1.1,6.7)),False,True)
    print('flakes',len(emit),'approximate detached mass g',round(totalMass,4))
    seeds,lengths,trail=splinters.run(c,w,emit,models,planes,462,34.68 if m['die']<34 else 25.31)
    return len(seeds)

def clearance(c,d,p):
    # Outside the die, a detached grain must either be supported by the
    # machine or remain near a moving polygon. Test all separating planes.
    info=d['grainRange']
    stop=np.cumsum(info[:,1].astype('i'))-1
    end=d['grainTrail'][stop,:3].copy()
    q=d['motion'][-1].astype('d')
    height=d['pore'][-1].astype('d')/65535.
    best=end[:,1].copy()
    for k,v in enumerate(p):
        ring=v['collision']
        extent=np.max(np.linalg.norm(ring,axis=1))
        ids=np.nonzero(((end-q[k,:3])**2).sum(1)<(extent+6.)**2)[0]
        if not len(ids):continue
        g=Rotation.from_quat(q[k,3:]).inv().apply(end[ids]-q[k,:3])
        u=unit(np.roll(ring,-1,axis=0)-ring)
        side=np.stack([u[:,2],u[:,1],-u[:,0]],axis=1)
        lateral=np.max(g@side.T-np.sum(side*ring,axis=1),axis=1)
        distance=np.maximum(lateral,np.abs(g[:,1])-v['t']*.5*height[k])
        best[ids]=np.minimum(best[ids],distance)
    dist=best-info[:,2]
    print('unseated >.16 / .4 / 1. / 4. mm',*[np.sum(dist>k) for k in [.16,.4,1.,4.]])
    for j in np.argsort(dist)[-4:]:
        print(j,np.round(end[j],2),'size',round(float(info[j,2]),3),'distance',round(float(dist[j]),3),'last frame',int(sum(info[j,:2])))
if __name__=='__main__':
    from unpack import unpack
    for seed in sys.argv[1:]:
        c,m,p,b,a,f,log=load(int(seed))
        meta,d=unpack('chips-'+seed)
        clearance(c,d,p)
