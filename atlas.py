"""Paint the childhood once: 12 photographs x 4 states, every hand tried on every state. Lives are then replayed from this table in milliseconds.
Pictures go to cache/, numbers to data/atlas.json. Resumes where it stopped. About 15 minutes on an RTX 3060."""
import itertools,json
from pathlib import Path
from PIL import Image
from world import *
from eye import Eye,NAMES
from hands import Hands
Z=384;C=Path("cache/atlas")
def cases():
    """One clean state per photo, 18 single injuries (3 of each), 18 doubles (every pair, and the six same-world pairs... as far as they go)."""
    pairs=list(itertools.combinations(INJURIES,2));W=[{"dark","fog","snow"},{"grey","blur","scratch"}];same=[p for p in pairs if any(set(p)<=w for w in W)]
    inj=[(k,) for k in INJURIES]*3+pairs+same[::2][:3];g=np.random.default_rng(6);inj=[inj[i] for i in g.permutation(36)]
    return [(i,()) for i in range(12)]+[(j%12,c) for j,c in enumerate(inj)]
def keep(path,make):
    f=C/path
    if not f.exists():f.parent.mkdir(parents=True,exist_ok=True);make().save(f)
    return Image.open(f).convert("RGB")
def hurt(H,img,kinds,key):
    for k in sorted(kinds,key=lambda k:("snow","blur","grey","fog","dark","scratch").index(k)):img=H(SNOW,img,1) if k=="snow" else injure(img,k,key)
    return img
def main():
    H=Hands([*TRAIN,*TEST,SNOW,*MEND.values(),*IMAGINE.values()]);E=Eye();rows=[]
    for n,(i,inj) in enumerate(cases()):
        o=keep(f"{i}_original.png",lambda:H(TRAIN[i],size=Z,seed=100+i));nm=f"{i}_{'+'.join(inj) or 'clean'}";b=keep(nm+".png",lambda:hurt(H,o,inj,TRAIN[i]));d0=E.apart(b,o);r=dict(photo=i,injuries=inj,see=E.see(b).tolist(),before=d0,after={})
        for m,w in MEND.items():r["after"][m]=E.apart(keep(f"{nm}__{m}.png",lambda:H(w,b,2)),o)
        rows.append(r);print(n,nm,"away",round(d0,1),{m:round(d0-v,1) for m,v in r["after"].items()},flush=True)
    Path("data").mkdir(exist_ok=True);json.dump(dict(names=NAMES,hands=list(MEND),rows=rows),open("data/atlas.json","w"),indent=0)
if __name__=="__main__":main()
