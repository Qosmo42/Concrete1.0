"""Displacement-controlled damage history of a fired masonry unit."""
from brickwork import *
import os

def prepare_unit(seed,layout='C',reset=False):
    folder=BAKE/'claybrick'/str(seed)
    cache=folder/('weak-'+layout+'.pkl')
    if not reset and cache.exists():return pickle.loads(cache.read_bytes())
    b,p=pickle.loads((folder/('blank-'+layout+'.pkl')).read_bytes())
    C=Cohesion(p,b.H,modulus=7920 if b.dark else 8650.,seed=seed,pad=True,clampF=.133,spread=.268)
    x,y,z=C.center.T
    # Correlated firing variation and end damage. Preserve the stronger
    # surrounding skin as well as the occasional large weak boundary.
    dense=1.+.11*np.sin(.073*x-.064*y+.063*z+.228*seed)+.087*np.cos(.028*x+.021*y-.129*z)
    C.scale*=dense*(1.-.16*np.exp(-(b.D*.5-abs(z))/8.))
    C.run(steps=498,compression=36.1,shear=7.74,tensile=3.47,stop=.352)
    q=np.array(C.history)
    print('history',len(q),'max q*stroke',np.max(abs(q),axis=(0,1))*C.limit)
    cache.write_bytes(pickle.dumps((b,p,C)))
    return b,p,C
if __name__=='__main__':
    for key in sys.argv[1:] or ['52','65']:
        prepare_unit(int(key),os.getenv('BLANK','C'),True)
