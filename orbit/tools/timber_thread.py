"""Arrival and loss of fibre bridges along the opening crack.
Tangents use the actual two fractured surfaces. Heights of anchors are
quantized to existing material nodes, withdrawal times are fractional.
"""
import numpy as np
from process import *
from scipy.spatial.transform import Rotation

def strand_field(b,c,idx,poses):
    rng=np.random.default_rng(316038+b.seed*617)
    u=rng.uniform
    grow=c.fields['front']
    depth=c.fields['penetration']/c.meta['bladeTravel']
    bundle=[]
    stepY=b.H/b.nY
    for k in range(b.count):
        # A few relatively large bundles remain attached quite late.
        # Finer splinters cluster around them and pull free much earlier.
        for big,total in [(True,18 if b.white else 23),(False,97 if b.white else 148)]:
            for _ in range(total):
                r=u(.06,.977)
                if u()<.264:r=1.-u(.005,.227)
                h=u(.082,.841)
                length=u(8.,23.4) if big else 3.1+10.*u()**1.9
                center=min(b.H-5.-.5*length,max(.5*length+2.37,h*b.H))
                size=rng.integers(1,5)if big else rng.integers(1,7)
                strength=u(4.27,16.91) if big else .261+7.63*u()**2.17
                for j in range(size):
                    spread=1. if j==0 else u(.229,.873)
                    R=int(np.clip(round(b.nR*r+rng.normal(0,1.36)),1,b.nR))
                    Y=np.clip(center+rng.normal(0,1.58),.5*length+2.3,b.H-.5*length-.873)
                    a=int(round((Y-.5*length*spread)/stepY))
                    y=max(a+2,int(round((Y+.5*length*spread)/stepY)))
                    if y>=b.nY:y=b.nY-1
                    sign=1 if u()<.447 else -1
                    l=R+int(rng.normal(0,1.38))
                    l=int(np.clip(l,1,b.nR))
                    r0=0 if u()<.11 else 1
                    weight=(u(.294,.683)if big else u(.041,.221))*spread
                    bundle.append([k,a,R,y,l,u(.27,.75),weight,strength*spread*u(.46,1.109),u(.116,.58),u(.004,.021),sign])
    bank=np.array(bundle)
    k,jA,rA,jB,rB,h,width,stretch,twist,dt,sg=bank.T
    left=k.astype(int);right=(left-1)%b.count
    V=np.stack([a[-2*(b.nR+1)*(b.nY+1):].reshape(2,b.nY+1,b.nR+1,3)for a in b.mesh])
    p=V[left,0,jA.astype(int),rA.astype(int)]
    q=V[right,1,jB.astype(int),rB.astype(int)]
    pairs=np.where((sg>0)[:,None],p,q),np.where((sg>0)[:,None],q,p)
    N=len(bank)
    def anchors(owner,P):
        block=c.meta['blocks']
        # Identical crack-front perturbation in the material on either side.
        x,y,z=P.T
        defect=.239*np.sin(x*.274+z*.138+.01*y)+.211*np.cos(x*.136+z*.347-y*.063)+.101*np.sin(x*.762-z*.077)
        shift=np.array([p['offset'] for p in block])[owner]
        G=Rotation.from_quat([p['q'] for p in block]).as_matrix()[owner]
        delta=np.einsum('ijk,ik->ij',G,P)+shift-P
        g=grow[:idx,None]
        d=depth[:idx,None]
        h=clamp(1.-(1.-y/b.H)/np.maximum(.0001,g)*(1.+defect*(1.-g)*g*1.13))
        bend=h*h*(1.5-.5*h)
        scale=d*(bend+smooth((g-.842)/.158)*(1.-bend))
        pre=delta[None,:,:]*scale[:,:,None]+P[None,:,:]
        pre[...,1]=P[None,:,1]+(pre[...,1]-P[None,:,1])*smooth((g-.46)/.54)
        later=poses[idx:idx+round(.113*c.fps),:b.count]
        G=Rotation.from_quat(later[...,3:7].reshape(-1,4)).as_matrix().reshape(len(later),b.count,3,3)
        center=np.array([p['center']for p in block])[owner]
        post=np.einsum('tnjk,nk->tnj',G[:,owner],P-center)+later[:,owner,:3]
        return np.concatenate((pre,post))
    A=anchors(left,p);B=anchors(right,q)
    sep=np.linalg.norm(B-A,axis=-1)
    L=sep[0]
    opening=np.linalg.norm((B-A)-(q-p)[None,:,:],axis=-1)
    threshold=stretch*np.clip((L*.134)**.693,.52,1.417)
    loss=np.sqrt(.13*opening**2+.87*np.maximum(.0,sep-L)**2)
    key=np.argmax(loss>threshold[None,:],axis=0)
    key[key==0]=len(sep)-1
    seq=np.arange(N)
    first=np.argmax(opening>.167,axis=0)
    a=loss[key-1,seq]
    w=clamp((threshold-a)/np.maximum(1.e-5,loss[key,seq]-a))
    release=c.t[key-1]+w/c.fps
    exitAngle=np.minimum(.671*L,(.314*opening[key,seq]+.386)*(.91+(twist-.27)*1.14))
    release=np.maximum(release,c.t[first]+.0035)
    h=(1-h)*(sg<0)+h*(sg>0)
    peak=np.maximum(0,sep[key,seq]/np.maximum(.01,L)-1)
    W=peak*width**2*np.sqrt(L)
    # Keep one onset per small bundle with aggregate energy.
    groups=np.floor(release*329).astype(int)
    for j in np.unique(groups):
        hits=np.flatnonzero(groups==j)
        total=np.sum(W[hits])
        if total<.0021:continue
        a=hits[np.argmax(W[hits])]
        x,y,z=A[key[a],a]
        c.event(release[a],'fibril',x,z,gain=min(2.,total**.4),wire=float(width[a]),span=float(L[a]),count=len(hits),force=float(total))
    c.push('strands',np.stack([k,jA,rA,jB,rB,c.t[first],release,width,h,exitAngle,dt,twist],axis=1).astype('f'))
    print('fibres',len(bank),np.round(np.quantile(release,[0,.2,.5,.75,.93,1]),3),'beyond',np.count_nonzero(release>c.t[idx]))
