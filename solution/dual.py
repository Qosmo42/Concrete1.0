"""Mode-specific inference math shared by independent synthetic fitting and use."""
import math
import json
from functools import lru_cache
from pathlib import Path


def clip(x,low=0.,high=1.):
    return min(high,max(low,x))


def ramp(x,lo,hi):
    return clip((x-lo)/(hi-lo))


def endpoints(f, tree=None):
    """Two smoothness experts per mode. A 50/50 LN share is the base LN branch."""
    if f['kind']=='rc':
        if not math.isfinite(tree):
            raise ValueError("Missing RC expert")
        return f['dan'],tree
    h=0 if f['projected'] is None else ramp(f['x'],10.5,11.5)/3
    support=ramp(f['ratio'],0.18,0.60)*(1-ramp(f['lnSunny'],15,17))
    raw=f['lnSunny']
    a=raw+h*((f['projected'] or raw)-raw)+f['adjustment']
    return a,a+(1-h)*support*(f['releaseDan']-raw)


def covariates(f):
    base=[1,clip(math.log(max(1,f['nps'])/12),-1,1),f['chord'],f['jack']]
    if f['kind']=='rc':
        return base+[float(f['k'] is not None)]
    return base+[f['ratio'],f['holdLoad'],f['overlaps']]


@lru_cache
def params(mode):
    p=Path(__file__).with_name('models')/(mode+'-stability.json')
    model=json.loads(p.read_text())
    if model['mode']!=mode:
        raise ValueError('Incorrect branch')
    return model['beta']


def fuse(f,tree=None):
    mode=f['kind']
    a,b=endpoints(f,tree)
    weight=clip(0.5+sum(x*y for x,y in zip(covariates(f),params(mode),strict=True)),0.2,0.8)
    dan=b+weight*(a-b)
    # Between native support limits use both charts' interpretations, not
    # an externally supplied type. The upper limit is ISOR 4's native gate.
    if mode=='ln' and f['ratio']<0.22 and tree is not None:
        w=ramp(f['ratio'],0.18,0.22)
        dan=w*dan+(1-w)*tree
    return dan
