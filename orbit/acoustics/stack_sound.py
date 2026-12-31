"""Pressure drop across neighbouring fracture patches of the same crisp.
A few exposed lips radiate directly, the interior of the stack loses
treble through adjacent layers, and a wide failure front couples to air.
"""
from voice import *

def fronts(stack):
    m=stack.m;u=m.u
    groups={};layer=stack.layer[stack.snap[:,2].astype(int)]
    for j in np.argsort(stack.snap[:,1],kind='stable'):
        hit=stack.snap[j]
        _,t,a,b,x,y,z,work,width=hit
        k=layer[j]
        # A patch can extend a previous fracture for only a short time,
        # and must be contiguous along the actual lip.
        runs=groups.setdefault(k,[])
        for patch in reversed(runs):
            if t-patch[0]>.012:break
            if np.hypot(x-patch[1],z-patch[2])<23.41:
                patch[3].append(j);break
        else:
            runs.append([t,x,z,[j]])
            continue
        if t-patch[0]>.012:runs.append([t,x,z,[j]])
    events=0
    bright=stack.seed==83
    for label,runs in groups.items():
        count=stack.info['layers']
        shelf=np.exp(-.294*min(label,count-1-label))
        used=0
        for when,_,_,indices in runs:
            n=len(indices);idx=np.array(indices)
            w=stack.damage[idx,3]
            if not np.sum(w)>0:continue
            x,y,z=np.average(stack.snap[idx,4:7],weights=w,axis=0)
            energy=np.sqrt(np.sum(w**1.44))
            shedding=np.max(stack.decay[stack.splits[idx]])
            open_=.417*shelf+.583*sat((np.hypot(x,z)-11.)/26.)
            intact=1.-used/max(1,(layer==label).sum())
            used+=n
            power=energy*(.45+.58*intact)*(.58+.52*open_)*(.74+.41*sat(shedding))
            if power<(.267 if bright else .182):continue
            events+=1
            # Fast changes in curvature excite a short, hollow report.
            # Lower bands are coherent over the front, allowing the sound
            # to retain its volume even in the half-buried centre.
            scale=(1.+.197*intact-.211*sat(n/7.))*u(.659,1.38)
            gain=min(1.32,power**1.18)*u(.266,.72)*stack.impulse[stack.splits[indices[0]]]**.74
            span=np.clip(.001132+.000167*np.sqrt(used),.00117,.00301)*u(.618,1.458)*(.781 if bright else 1.041)
            shift=when-.000158+u(-.00021,.00024)-z/343000.
            crest=times(.019)
            noise=m.noise(263,4381,len(crest))
            low=unit(res(noise,(827 if bright else 472)*scale,3.4))
            rough=unit(res(noise,(1657 if bright else 974)*scale,2.74))
            high=unit(res(noise,u(2661,5239),1.771))
            wave=(.552*low+.563*rough+.333*high+.24*noise)*np.exp(-crest/span)
            m.emit(shift,gain*wave*smooth(crest/.00014),x*1.18,z)
            if n>=2 and power>.361:
                # Small secondary shears follow the dominant snap with a
                # shorter attack and a ragged end to the fracture front.
                length=u(.0042,.0187)
                t=times(length)
                h=m.noise(797,7367,len(t))
                holes=np.maximum(0.,.33+.411*m.noise(76,481,len(t)))
                a=(.46*h+.38*unit(res(h,u(1572,2693),3.143)))*holes
                m.emit(shift+.000817,gain*.58*a*np.sin(pi*t/length)**1.21,x,z)
    print('coherent layer fronts',events,'of',sum(map(len,groups.values())))
