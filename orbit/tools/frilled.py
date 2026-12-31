"""Secondary cuts constrained to the periphery of real fracture faces.
A separated shell piece grows from a wedge inside one cell. It cannot
leave a circular dish-shaped scar in the centre of an unbroken surface."""
from dragee import *
def interior(planes):
    fit=linprog([0.,0.,0.,-1.],np.c_[planes[:,:3],np.ones(len(planes))],-planes[:,3],bounds=(None,None),method='highs')
    if not fit.success or fit.x[-1]<.014:return None
    return fit.x[:3]
def button(seed,R=7.883,H=3.504,G=2.191,count=14,flakes=6):
    rng=np.random.default_rng(seed*9013+93);u=rng.uniform
    r=np.array([R,H,R])
    fine=profile(True,G);rough=profile(False,G)
    # A small centre, irregular cells at high tilt, then shallow peeling
    # planes at the edges of a subset of the angular cells.
    inner=1 if count<=17 else 5 if count<=32 else 9
    d=np.arange(count-inner)
    y=2.*(d+.5)/(count-inner)-1.
    phi=2.39996323*d+u(-1,1)
    circle=np.sqrt(1.-y*y)
    shell=unit(np.stack((np.cos(phi)*circle,y,np.sin(phi)*circle),1)+u(-.149,.149,(count-inner,3)))
    shell=Rotation.from_rotvec(u(-.99,.99,3)).apply(shell)
    a=unit(u(-.91,.91,3))*u(.012,.196)
    if inner==1:sites=np.r_[[a],shell*u(.423,.82,(count-1,1))]
    else:
        quarter=np.arange(inner-1)*2.4+u(-1,1)
        radius=u(.213,.348,inner-1)
        centers=np.c_[np.sin(quarter)*radius,u(-.196,.197,inner-1),np.cos(quarter)*radius]
        sites=np.r_[[a],centers,shell*u(.573,.829,(count-inner,1))]
    extras=set(inner+rng.choice(count-inner,flakes,replace=False))
    cuts={};cells=[]
    for j in range(count):
        m=np.delete(np.arange(count),j)
        axis=unit(sites[m]-sites[j])
        chord=np.sum(axis*(sites[m]+sites[j]),1)*.5
        P=np.c_[axis,-chord]
        ids=np.minimum(j,m)*count+np.maximum(j,m)
        cc=interior(np.r_[rough,P])
        assert cc is not None
        variants=[(False,P,ids,cc)]
        if j in extras:
            X,side=cut_cell(rough,P,cc,[1.,1.,1.])
            edge={int(x) for f in side if f['key']>=0 for x in f['ix']}
            outer={int(x) for f in side if f['key']<0 for x in f['ix']}
            rim=X[list(sorted(outer.intersection(edge)))]
            for k in range(19):
                if not len(rim):break
                target=rim[int(u(0,len(rim)))]
                normal=unit(target+.31*sites[j]+u(-.102,.102,3))
                strip=rim@normal
                limit=max(strip)-u(.163,.346)*min(.79,np.ptp(strip))
                plane=np.r_[normal,-limit]
                c=interior(np.r_[rough,P,[plane]])
                h=interior(np.r_[rough,P,[-plane]])
                if c is None or h is None:continue
                ix=np.r_[ids,count*count+j]
                variants=[(False,np.r_[P,[plane]],ix,c),(True,np.r_[P,[-plane]],ix,h)]
                break
        for skin,faces,ix,cc in variants:
            coords,visual=cut_cell(fine,faces,cc,r)
            proxy,physical=cut_cell(rough,faces,cc,r)
            C,V,J,B=properties(coords,visual)
            pts=(proxy-C)@B
            pts*=.9984
            for f in visual:
                if f['key']>=0:
                    key=ix[f['key']]
                    cuts.setdefault(key,[]).append((len(cells),f['normal'],coords[f['ix']]))
                    f['key']=int(key)
                else:f['key']=-1
            cells.append(dict(center=C,V=V,moments=J,axes=B,points=coords,faces=visual,
                    hull=pts,loops=[list(f['ix']) for f in physical],skin=skin))
    return adhesion(cells,cuts,R,H,G)
if __name__=='__main__':
    for i in range(8):
        d=button(94+i)
        print(i,len(d['pieces']),len(d['links']),np.round([a['V'] for a in d['pieces'] if a['skin']],1))
