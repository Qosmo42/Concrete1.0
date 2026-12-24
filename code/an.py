import pickle,glob,re,sys,numpy as np,pandas as pd
from scipy.stats import rankdata
N=['Seasonal naive','Recent growth','Half recent growth','Average past growth','Airline SARIMA','SARIMA with drift','Holt-Winters','Damped Holt-Winters','Theta','Trend regression']
def rows(pref):
    R=[];bad={};nf=0
    for f in sorted(glob.glob(f'out/{pref}_*.pkl')):
        for k,S,F,b in pickle.load(open(f,'rb')):
            for m,c in b.items(): bad[m]=bad.get(m,0)+c
            for T,(P,A,O) in F.items():
                nf+=len(A)
                e=np.abs(P/A-1)*100; r=dict(g=k[0],cl=k[1],m=k[2],S=S,T=T)
                for n,x in zip(N,e.mean(1)): r[n]=x
                r['Equal average']=(np.abs(P.mean(0)/A-1)*100).mean(); r['Median of ten']=(np.abs(np.median(P,0)/A-1)*100).mean(); R.append(r)
    return pd.DataFrame(R),bad,nf
def pairs(d):
    out=[]
    for (g,c,m,S),x in d.groupby(['g','cl','m','S']):
        x=x.sort_values('T'); E=x[N].values; Rk=np.array([rankdata(e) for e in E])
        for i in range(2):
            w=E[i].argmin()
            out.append(dict(g=g,cl=c,m=m,S=S,i=i,rho=np.corrcoef(Rk[i],Rk[i+1])[0,1],again=float(E[i+1].argmin()==w),rank=Rk[i+1][w],win=N[w],ew=E[i+1][w],ea=x['Equal average'].values[i+1],med=x['Median of ten'].values[i+1],best=E[i+1].min(),mean=E[i+1].mean(),worst_again=float(E[i].argmax()==E[i+1].argmax()),spread=np.log(E[i+1]).std(),**{'e_'+n:E[i+1][j] for j,n in enumerate(N)}))
    return pd.DataFrame(out)
def boot(d,f,B=4000,seed=0):
    r=np.random.default_rng(seed); G=[x for _,x in d.groupby(['g','cl'])]; n=len(G); idx=[]
    v=[]
    for _ in range(B): v.append(f(pd.concat([G[i] for i in r.integers(0,n,n)])))
    return np.percentile(v,[2.5,97.5]),np.std(v)
