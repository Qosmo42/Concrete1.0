"""Give the twins the same eight unseen photographs. First hands over all 72 cross-world pairs, then real FLUX edits on one pair per photograph."""
import itertools,json
from pathlib import Path
import numpy as np
from PIL import Image
from world import *
from atlas import keep,hurt,Z
from eye import Eye
from hands import Hands
from mind import Mind
import lives as L
PAIRS=[(a,b) for a in ("dark","fog","snow") for b in ("grey","blur","scratch")]
def main(seeds=40):
    H=Hands([*TRAIN,*TEST,SNOW,*MEND.values(),*IMAGINE.values()]);E=Eye();rep=json.load(open("data/lives.json"));orig=[];see=[];pic={}
    for i,t in enumerate(TEST):
        o=keep(f"test/{i}_original.png",lambda:H(t,size=Z,seed=200+i));orig.append(o);base=keep(f"test/{i}_snow.png",lambda:H(SNOW,o,1))
        for p in PAIRS:
            b=injure(base,p[1],t) if p[0]=="snow" else hurt(H,o,p,t);pic[i,p]=b;see.append((E.see(b)-L.MU)/L.SD)
    see=np.array(see);out={}
    def first(m,X):return np.array([-1 if (k:=m.choose(x,curious=0)[0]) is None else k for x in X])
    for eye in L.EYES:
        q=rep["habit"][eye];dif=[];sw=[];g=np.random.default_rng(5)
        for s in range(seeds):
            a,b=[L.life(w,eye,q["trust"],q["half"],500+s)[0] for w in L.WORLD];X=L.look(see,eye,g);fa,fb=first(a,X),first(b,X);dif.append((fa!=fb).mean());a.F,b.F=b.F,a.F;ga,gb=first(a,X),first(b,X);sw.append(((ga!=fa).mean()+(gb!=fb).mean())/2)
        out[eye]=dict(different_first_hand=L.ci(dif),habit_swap_changes_first_hand=L.ci(sw),trust=q["trust"]);print(eye,out[eye],flush=True)
    M={w:json.load(open(f"data/{w}.json")) for w in L.WORLD};rows=[];sheet=[]
    def work(w,b,o,noise):
        m=Mind.load(M[w]);used=[];im=b
        for step in range(3):
            k=m.choose((E.see(im)-L.MU)/L.SD,curious=0,skip=used)[0]
            if k is None:break
            used.append(k);im=H(MEND[m.hands[k]],im,seed=noise+step)
        return im,[m.hands[k] for k in used],E.apart(im,o)
    for i in range(len(TEST)):
        p=PAIRS[i%9];b=pic[i,p];o=orig[i];a,ha,da=work("kaamos",b,o,10);a2,ha2,da2=work("kaamos",b,o,20);c,hc,dc=work("ullakko",b,o,10);c2,hc2,dc2=work("ullakko",b,o,20)
        r=dict(photo=TEST[i],injuries=p,start=E.apart(b,o),kaamos=[ha,da],ullakko=[hc,dc],twins_apart=E.apart(a,c),repeat_apart=(E.apart(a,a2)+E.apart(c,c2))/2);rows.append(r);print(r,flush=True);sheet.append([b,a,c,o])
    out["pictures"]=rows;json.dump(out,open("data/twins.json","w"),indent=1);W=Image.new("RGB",(240*8,240*4))
    for i,r in enumerate(sheet):
        for j,im in enumerate(r):W.paste(im.resize((240,240)),(240*((i%2)*4+j),240*(i//2)))
    W.save("twins.jpg",quality=90)
if __name__=="__main__":main()
