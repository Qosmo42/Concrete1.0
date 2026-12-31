from cocoa import *
from grains import Grains

def make(seed):
    c,info,parts,bonds,k,a,v,f,q,events=source(seed)
    cups=info['cups']
    u=c.u
    assert len(a)==len(v)==c.n
    assert np.isfinite(v).all() and np.isfinite(a).all()
    c.h=f[c.at(c.contact),1];c.top=f[0,1];c.gap=f[:,1]
    c.F=gaussian_filter1d(f[:,2],.817);c.F[:c.at(c.contact)]=0.
    c.meta.update(die=info['die'],height=c.h,white=info['white'],model='filled')
    c.extra(slide=q[:,3],open=q[:,4],pore=q[:,2]/len(k),bind=q[:,1])
    val=events[:,0]==0
    t0=events[val,1].min()
    assert t0>=c.contact-.02
    alpha=smooth((c.t-c.contact)/max(t0-c.contact,.014))[:,None,None]
    p=np.array([h['center'] for h in parts])
    for j,h in enumerate(parts):
        l=h['layer'];p[j,1]-=.039*l+.021
    a[:,:,:3]=p+(a[:,:,:3]-p)*alpha
    orientations=np.array([h['q'] for h in parts])
    sign=np.sign(np.sum(a[:1,:,3:7]*orientations,axis=2))
    a[:,:,3:7]*=np.sign(np.cumprod(np.r_[sign,np.sign(np.sum(a[1:,:,3:7]*a[:-1,:,3:7],axis=2))],axis=0))[:,:,None]
    a[:,:,3:7]=orientations+(a[:,:,3:7]-orientations)*alpha
    # Reduce high frequency stick-slip between consecutive snapshots of
    # nearly stationary pieces. Preserve the initial snap and ejections.
    for x in [a,v]:
        vel=np.linalg.norm(np.gradient(x[:,:,:3],axis=0),axis=2)
        weight=1.-smooth((vel-.094)/.241)
        x[:]+=(gaussian_filter1d(x,.775,axis=0)-x)*weight[:,:,None]
    a[:,:,3:7]/=np.linalg.norm(a[:,:,3:7],axis=2,keepdims=True)
    c.push('motion',a[:,:,:7],True,[.004,.004,.004,1/32766,1/32766,1/32766,1/32766])
    c.push('life',np.tile(np.array([0,c.n],dtype='u2'),(len(parts),1)))
    start=c.at(t0)-4
    frames=np.arange(start,c.n,2)
    v=v[frames].copy()
    c.meta.update(volume=float(sum(b['volume'] for b in cups)),start=int(start),interval=2)
    c.push('stock',np.c_[k[:,:3],k[:,3]].astype('f'))
    c.push('paste',v,True,[.005,.005,.005])
    bake(c,parts,info)
    dust=Grains(c,info['die'],e=.231,slide=.68,drag=.00314,roll=1417)
    c.cue(c.contact,'壳面受压')
    c.cue(t0,'脆壳裂开',.318)
    c.cue(t0+.387,'露出夹心',.337)
    c.cue(c.reached(.784),'夹心摊开')
    c.cue(c.release,'残屑回落')
    last=np.full(len(parts),-2.)
    scale=.27 if seed==52 else .69
    for kind,t,ia,ib,x,y,z,E,W in events:
        i=int(ia);j=int(ib)
        if kind==0:
            gain=clamp((E/scale)**.436)
            c.event(t,'crack',x,z,gain,width=W,work=E,skirt=parts[i]['kind']==2 or parts[j]['kind']==2)
            n=int(u(1.92,10.66)*gain)
            if n:dust.spray(t,[x,y,z],n,1.41,(35,293),(.084,.717),0,bias=(.016*x,.016*z))
        if kind==1 and t-last[i]>.031 and W>.32:
            last[i]=t
            gain=clamp(E/374.)**.74*clamp(W/26.)**.36
            c.event(t,'click',x,z,gain,steel=j>=len(parts))
            if gain>.613 and u()<.471:dust.spray(t,[x,y,z],int(u(1,7)),2.42,(18,169),(.077,.562),1,bias=(x*.008,z*.008))
    dust.send()
    c.finish(dict(shell=len(a[0]),bonds=len(bonds),grains=len(k),cracks=int(val.sum()),t0=t0,
                  targetVolume=c.meta['volume'],dust=len(dust.packets)))
if __name__=='__main__':
    for key in sys.argv[1:] or ['52','68']:make(int(key))
