"""Exploratory, after the main run: is habit useful in itself, or only a brake on curiosity? And was the mind badly set up?
Settings are picked on lives 0-99 and judged on lives 1000-1299, like the main run. Writes data/why_habit.json."""
import json
from multiprocessing import Pool
import numpy as np
import lives as L
from mind import Mind
def one(a):
    """Online gain over a life (all photographs) and share of the best possible on unseen photographs."""
    w,eye,t,h,cur,noise,s,unseen=a;te=np.random.default_rng([8,s]).permutation(12)[:4] if unseen else [];tr=np.flatnonzero(~np.isin(L.PH,te));g=np.random.default_rng([s,list(L.WORLD).index(w)]);p=L.W[w][tr]/L.W[w][tr].sum();m=Mind(L.HANDS,10,t,h,s,noise=noise);got=0.
    for i in g.choice(tr,size=L.N,p=p):
        x=L.look(L.X[i],eye,g);k=m.choose(x,cur)[0];m.practise(k)
        if k is not None:got+=L.G[i,k]/L.N;m.learn(x,k,L.G[i,k])
    if not unseen:return got
    st=np.flatnonzero(np.isin(L.PH,te));q=L.W[w][st]/L.W[w][st].sum();return sum(b*(0 if (k:=m.choose(L.look(L.X[i],eye,g),0)[0]) is None else L.G[i,k]) for i,b in zip(st,q))
def run(P,c,eye,seeds,unseen=False):return np.array(P.map(one,[(w,eye,*c,s,unseen) for w in L.WORLD for s in seeds],chunksize=40))
if __name__=="__main__":
    rep={}
    with Pool(8) as P:
        for eye in L.EYES:
            pick=lambda C:max(C,key=lambda c:run(P,c,eye,range(100)).mean())
            cfg={"as published, no habit":(0,30,1.,6.),"less curious, no habit":pick([(0,30,c,6.) for c in (0,.1,.25,.5,.75,1.)]),"less curious and less sure, no habit":pick([(0,30,c,n) for c in (0,.1,.25,.5,1.) for n in (6.,10.,15.,25.)])}
            _,_,c,n=cfg["less curious and less sure, no habit"];cfg["the same, with habit"]=pick([(t,h,c,n) for t in (1,2,4,8,16,32) for h in (8,30)])
            R={k:(run(P,v,eye,range(1000,1300)),run(P,v,eye,range(1000,1300),True)) for k,v in cfg.items()};b=R["less curious and less sure, no habit"]
            rep[eye]={k:dict(trust_half_curious_noise=cfg[k],life=float(a.mean()),unseen=float(u.mean())) for k,(a,u) in R.items()};a,u=R["the same, with habit"];rep[eye]["habit_adds"]=dict(life=L.ci(a-b[0]),unseen=L.ci(u-b[1]))
            print(eye);[print("  ",k,v) for k,v in rep[eye].items()]
    json.dump(rep,open("data/why_habit.json","w"),indent=1)
