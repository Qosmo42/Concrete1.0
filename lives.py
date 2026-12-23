"""Raise creatures on the atlas. No graphics card needed. Writes data/lives.json, data/scale.json, data/kaamos.json, data/ullakko.json."""
import json
from multiprocessing import Pool
import numpy as np
from mind import Mind
WORLD={"kaamos":{"dark","fog","snow"},"ullakko":{"grey","blur","scratch"}};N=60;EYES=("clear","dim","blind")
A=json.load(open("data/atlas.json"));R=A["rows"];HANDS=A["hands"];S=np.array([r["see"] for r in R]);MU,SD=S.mean(0),S.std(0);X=(S-MU)/SD
G=np.array([[r["before"]-r["after"][h] for h in HANDS] for r in R]);PH=np.array([r["photo"] for r in R])
def weight(inj,w):
    s=set(inj);return .5 if not s else 1. if s<=WORLD[w] else .3 if s&WORLD[w] else .1
W={w:np.array([weight(r["injuries"],w) for r in R]) for w in WORLD}
def look(x,eye,g):return x if eye=="clear" else x+g.normal(size=x.shape)*2 if eye=="dim" else x*0
def life(w,eye,trust,half,seed,states=None,n=N):
    g=np.random.default_rng([seed,list(WORLD).index(w)]);st=np.arange(len(R)) if states is None else states;p=W[w][st]/W[w][st].sum();m=Mind(HANDS,X.shape[1],trust,half,seed);got=[]
    for i in g.choice(st,size=n,p=p):
        phi=look(X[i],eye,g);k,_,_=m.choose(phi);m.practise(k);got.append(0 if k is None else G[i,k])
        if k is not None:m.learn(phi,k,G[i,k])
    return m,np.array(got)
def mean_life(a):
    w,eye,t,h,s=a;return life(w,eye,t,h,s)[1].mean()
def ci(d,g=np.random.default_rng(0)):
    d=np.asarray(d,float);b=d[g.integers(len(d),size=(3000,len(d)))].mean(1);return [float(d.mean()),*map(float,np.quantile(b,[.025,.975]))]
def unseen(a):
    """One life on 8 photographs, then judged on the 4 it never saw."""
    eye,t,h,s,w=a;te=np.random.default_rng([8,s]).permutation(12)[:4];tr=np.flatnonzero(~np.isin(PH,te));st=np.flatnonzero(np.isin(PH,te));g=np.random.default_rng([9,s]);m,_=life(w,eye,t,h,s,tr);p=W[w][st]/W[w][st].sum();own=0.
    for i,q in zip(st,p):
        k=m.choose(look(X[i],eye,g),curious=0)[0];own+=q*(0 if k is None else G[i,k])
    fixed=(W[w][tr][:,None]*G[tr]).sum(0).argmax();return own,(p*np.maximum(G[st].max(1),0)).sum(),(p*G[st][:,fixed]).sum(),(p*G[st].mean(1)).sum()
def main():
    rep={};one={}
    for k,h in zip(("dark","fog","grey","blur","scratch","snow"),HANDS):
        i=[j for j,r in enumerate(R) if r["injuries"]==[k]];one[k]=dict(made_for_it=h,best=HANDS[G[i].mean(0).argmax()],gains={a:round(float(v),1) for a,v in zip(HANDS,G[i].mean(0))})
        print(k,one[k])
    rep["single"]=one;i=[j for j,r in enumerate(R) if not r["injuries"]];rep["clean"]={a:round(float(v),1) for a,v in zip(HANDS,G[i].mean(0))};print("clean",rep["clean"])
    grid=[(0,30)]+[(t,h) for t in (1,2,4,8,16,32) for h in (8,30)];rep["habit"]={}
    with Pool(8) as P:
        for eye in EYES:
            J=[(w,eye,t,h,s) for t,h in grid for w in WORLD for s in range(100)];v=np.array(P.map(mean_life,J,chunksize=50)).reshape(len(grid),-1).mean(1);b=int(v[1:].argmax())+1;t,h=grid[b]
            a,c=[np.array(P.map(mean_life,[(w,eye,tt,hh,s) for w in WORLD for s in range(1000,1300)],chunksize=50)) for tt,hh in ((t,h),(0,30))]
            q=rep["habit"][eye]=dict(trust=t,half=h,gain_with=float(a.mean()),gain_without=float(c.mean()),difference=ci(a-c),percent=float(100*(a.mean()/c.mean()-1)),tuning=[[*k,float(x)] for k,x in zip(grid,v)]);print(eye,{k:x for k,x in q.items() if k!="tuning"},flush=True)
        for eye in EYES:
            q=rep["habit"][eye];u=np.array(P.map(unseen,[(eye,q["trust"],q["half"],s,w) for w in WORLD for s in range(200)],chunksize=20));rep.setdefault("unseen",{})[eye]=r=dict(zip(("creature","best_hand","fixed_hand","random_hand"),map(float,u.mean(0))));r["share_of_best"]=r["creature"]/r["best_hand"];r["minus_fixed"]=ci(u[:,0]-u[:,2]);print("unseen",eye,r,flush=True)
    q=rep["habit"]["clear"]
    for w in WORLD:json.dump({**life(w,"clear",q["trust"],q["half"],0)[0].dump(),"name":w},open(f"data/{w}.json","w"))
    json.dump(dict(names=A["names"],mean=MU.tolist(),sd=SD.tolist()),open("data/scale.json","w"));json.dump(rep,open("data/lives.json","w"),indent=1)
if __name__=="__main__":main()
