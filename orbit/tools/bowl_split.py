"""Through-drill fracture trees and skin/core spall of a resin ball.
The shape of the first fissure and the branching thresholds are authored.
After a branch opens the solver integrates its motion from the parent.
"""
from solid import *

def fracture_tree(c,r):
    start=c.meta['start'];u=c.u
    wide=c.meta['wide']
    hand=1 if wide else -1
    group=0
    # Right axis threads between the two finger drills and along the
    # thumb hole. The second mould is asymmetric about this axis.
    X=unit([.918*hand,0,.396])
    Y=np.array([0.,1.,0.])
    Z=unit([-.396*hand,0,.918])
    cuts=[]
    ktime=float(os.environ.get('BREAK_DT',1.))
    def fork(o,axis,a,w,at,speed,tumble,quality=63,limit=186.,mode='radial',radius=135.,center=None):
        nonlocal group
        if center is None:center=np.zeros(3)
        axis=unit(axis)
        n=group+21
        when=c.t[c.at(start+at*ktime)]
        if o.parent and when<=o.parent.split_at:when=o.parent.split_at+1./c.fps
        knife=rough_plane(n,axis,a-np.dot(center,axis),radius=radius,count=quality,amplitude=w,
            waviness=1.054,seed=3843+c.seed,center=center)
        left,right=cut(o.shape,knife)
        if min(left.volume(),right.volume())<limit:
            if mode=='radial':raise RuntimeError((n,left.volume(),right.volume()))
            return
        if mode=='chip':
            # Where the cut nicks two unrelated surfaces, retry on another
            # patch. The tongue of varnish must be attached to its backing.
            isolated=right.decompose()
            if len(isolated)>1 and max(p.volume() for p in isolated)<right.volume()*.992:return
        v=axis*speed;v[1]*=.38
        spin=unit(c.rng.normal(size=3))*tumble
        group+=1
        o.cutID=n;o.mode=mode
        cuts.append(dict(id=n,t=when-start,mode=mode,axis=axis.tolist()))
        # A thin rough cut sometimes clips a distant sliver at a second
        # intersection. Do not weld disconnected chips to the main cheek.
        # Sub-millimetre islands remain bonded at their other boundary.
        slices=[]
        for side,component in enumerate([left,right]):
            pieces=sorted(component.decompose(),key=lambda h:-h.volume())
            slices.append(pieces)
        keep=[p[0] for p in slices]
        extra=[]
        for side,pieces in enumerate(slices):
            for item in pieces[1:]:
                if item.volume()>.18:extra.append((side,item))
                else:keep[1-side]=keep[1-side]+item
        for item in keep:
            if len(item.decompose())>1:raise ValueError('Unresolved ligament')
        branches=[o.setup(item) for item in keep]
        vel=[-v,v];angular=[-spin,spin]
        for k,(side,item) in enumerate(extra):
            child=o.setup(item)
            child.detached=True
            branches.append(child)
            vel.append(vel[side]*1.428+(k-1.5)*38.*np.cross(axis,Y))
            angular.append(angular[side]*1.141)
        o.branch(branches,when,vel,angular)
        return branches[:2]

    if wide:
        left,right=fork(r,X+Y*.024,-3.67,2.76,0.,258.,1.56,96)
        # One broad cheek is recognisable after the break. A transverse
        # crack pulls a smaller lobe away from its opposite side.
        back,front=fork(left,Z+X*.116-Y*.041,4.1,3.44,.014,207.,2.46,74)
        low,high=fork(right,Z*.825+Y*.566-X*.072,-23.83,2.62,.024,148.,1.69,81)
        ear,trunk=fork(front,Y-.314*Z-.138*X,-43.,2.95,.046,163.,1.68,65)
        a,pole=fork(back,Y-Z*.222,33.1,2.083,.052,108.,1.04,66)
        b,foot=fork(low,-Y-Z*.36-.156*X,75.32,2.765,.062,127.,1.59,58)
        # A crack from one bore intersects the cast primer.
        a,dome=fork(high,Y-Z*.337-X*.36,35.722,1.65,.072,116.,.993,69)
    else:
        left,right=fork(r,X+Z*.23-Y*.119,10.37,3.283,0.,203.,1.22,95)
        low,front=fork(left,Z+X*.332-Y*.178,18.2,3.08,.023,165.,1.81,75)
        back,side=fork(right,Z-X*.316+Y*.084,-18.2,2.45,.009,186.,1.67,81)
        for i,(o,normal,a) in enumerate([
              (front,Y-.217*Z+X*.126,-15.72),(back,Y+Z*.317-X*.221,-12.46),
              (side,Y+.371*Z+X*.158,24.96),(low,-Y-.165*Z+X*.413,13.083)]):
            a,b=fork(o,normal,a,u(1.937,3.55),[.048,.063,.031,.079][i],u(105.,176.),u(.97,2.36),68)
            for j,q in enumerate([a,b]):
                if (i,j) in ((0,1),(2,0),(1,0)):continue
                n=unit(X*(-1. if i%3==0 else 1.)+.37*Z+.623*(2*j-1)*Y)
                p=read(q.shape)[0].reshape(-1,3)@n
                fork(q,n,(p.min()+p.max())*.5+u(-13,16),u(1.56,2.27),u(.086,.168),u(65.,159.),1.17,61,mode='shear')

    # Chip the actual fracture surfaces. A plane tangential to the far
    # end of the cheek gives a true sliver of the skin, while the shallow
    # cuts directed toward the centre detach pieces of the filled core.
    spalls=[]
    candidates=list(r.leaves())
    for i,main in enumerate(candidates):
        o=main
        for attempt in range(c.rng.integers(2,6 if wide else 5)):
            tri,ids=read(o.shape)
            mid=tri.mean(axis=1)
            onFace=ids>=21
            probe=mid[onFace]
            if len(probe)<10:break
            outer=u()<.53
            normal=unit(c.rng.normal(size=3))
            if outer and (ids==1).any():
                direction=probe[np.argmax(probe@normal)]
                normal=unit(normal*.57+unit(direction)*.8)
            else:normal=unit(normal*.803-unit(mid.mean(axis=0)))
            projection=mid@normal
            index=np.argmax(projection)
            tip=mid[index];span=projection.ptp()
            d=min(span*u(.072,.28),u(5.962,18.33))
            if d<3.:continue
            h=tip@normal-d
            burst=max(o.parent.split_at-start+u(.009,.081),u(.013,.112))
            split=fork(o,normal,h,min(2.1,d*.119),burst,u(118.,647.),u(4.61,16.72),
                       48,limit=49.,mode='chip',radius=114.,center=tip*.54)
            if split is None:continue
            o,chip=split
            spalls.append(chip)
    for q in spalls:
        if q.amount<6540. or u()<.426:continue
        v=read(q.shape)[0].reshape(-1,3)
        normal=unit(c.rng.normal(size=3))
        ctr=v.mean(axis=0)
        t=q.parent.split_at-start+u(.013,.083)
        fork(q,normal,np.mean(v@normal),1.15,t,u(84.,225.),u(3.22,17.3),
             54,limit=129.,mode='chip',radius=111.,center=ctr*.91)
    c.meta['splits']=cuts
    assert all(len(x.shape.decompose())==1 for x in r.nodes())
    print('Primary mould',len(candidates),'spalls',len(spalls),'leaves',len(list(r.leaves())))
    return r
