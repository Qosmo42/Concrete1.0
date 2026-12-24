"""One LightGBM model for all 300 series, retrained every month on outcomes known by then. Prints the typical MAPE."""
import os,warnings; warnings.filterwarnings('ignore')
import numpy as np,pandas as pd,lightgbm as lgb
from panel import panel,win
HERE=os.path.dirname(os.path.abspath(__file__))
d=pd.read_csv(os.path.join(HERE,'..','results','yearly_errors_main.csv'),dtype={'cl':str,'m':str}); d=d[d.g!='elec']
c=d.groupby(['g','cl','m']).S.nunique(); K=sorted(c[c==2].index); P=panel(); print(len(K),'series')
gi={g:i for i,g in enumerate(sorted({k[0] for k in K}))}; ms=lambda k:k[2] if k[0]=='border' or k[0]=='airport' else k[0]; mi={m:i for i,m in enumerate(sorted({ms(k) for k in K}))}
def feats(v,o,k):          # everything known at month index o; returns rows for h=1..12
    L=np.log(v[:o+1]); n=o+1
    yo=np.full(n,np.nan); yo[12:]=L[12:]-L[:-12]
    def g(q): 
        a=yo[-q:]; return np.nan if np.isnan(a).all() else np.nanmean(a)
    vol=np.nanstd(yo[-12:]) if n>14 else np.nan; m12=L[-12:].mean(); R=[]
    for h in range(1,13):
        b=o+h-12; R.append([h,(o+h)%12,g(1),g(3),g(6),g(12),yo[b],vol,L[b]-m12,L[-1]-m12,m12,n,gi[k[0]],mi[ms(k)]])
    return R
def run(S,obj):
    V={k:win(P[k],k[0],S) for k in K}; X=[];Y=[];O=[];H=[];Q=[]
    for j,k in enumerate(K):
        v=V[k]; N=len(v)
        for o in range(11,N-1):
            f=feats(v,o,k)
            for h in range(1,13):
                X.append(f[h-1]); Y.append(np.log(v[o+h]/v[o+h-12]) if o+h<N else np.nan); O.append(o); H.append(h); Q.append(j)
    X=np.array(X,'float32');Y=np.array(Y);O=np.array(O);H=np.array(H);Q=np.array(Q); F={}
    for o in range(23,59):
        te=(O==o)&~np.isnan(Y)&((o+H)<=(((o+1)//12)*12+11))   # months of the current target year only
        if not te.any(): continue
        tr=(O+H<=o)&~np.isnan(Y)
        m=lgb.LGBMRegressor(objective=obj,n_estimators=300,learning_rate=.05,num_leaves=31,min_child_samples=50,subsample=.8,subsample_freq=1,colsample_bytree=.8,random_state=1,n_jobs=2,verbose=-1)
        m.fit(X[tr],Y[tr],categorical_feature=[1,12,13]); p=m.predict(X[te])
        for j,h,y in zip(Q[te],H[te],p): v=V[K[j]]; F[(j,o,h)]=(v[o+h-12]*np.exp(y),v[o+h])
    return F
if __name__=='__main__':
    for obj in('l1','l2'):
        for S in(2015,2022):
            F=run(S,obj); r=pd.DataFrame([(j,(o+h)//12,abs(p/a-1)*100) for (j,o,h),(p,a) in F.items()],columns=['j','T','e'])
            e=r.groupby(['j','T']).e.mean().reset_index(); print(obj,S,'typical MAPE, years 4 and 5:',round(float(np.exp(np.log(e[e['T']>2].e).mean())),2),flush=True)
