"""New York results: yearly errors, rank correlations and the exact permutation test."""
from methods import *; import os
from scipy.stats import rankdata
from itertools import combinations
d=pd.read_csv(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data','new_york_monthly.csv'))
N=list(M); cor=lambda a,b:np.corrcoef(rankdata(a),rankdata(b))[0,1]
def ev(x,lo,hi):
    x=x[(x.year>=lo)&(x.year<=hi)]; v=x.trips_per_day.values; out={}
    for T in range(2,hi-lo+1):
        n=min(12*(T+1),len(v)); E=[[] for _ in M]
        for o in range(12*T-1,n-1):
            for j,f in enumerate(M.values()): E[j]+=list(np.abs(np.asarray(f(v[:o+1],n-o-1))/v[o+1:n]-1)*100)
        out[lo+T]=np.array([np.mean(e) for e in E])
    return out
A={'before':[],'since':[]}; first=[]; R={}
for s,st in(('hail',2015),('yellow',2010),('green',2014)):
    for lab,lo,hi in(('before',st,2019),('since',2022,2026)):
        o=ev(d[d.service==s],lo,hi); y=sorted(o)
        for i,(a,b) in enumerate(zip(y,y[1:])):
            c=cor(o[a],o[b]); A[lab].append(c); w=o[a].argmin(); print(s,b,'last winner:',N[w],'rank',int(rankdata(o[b])[w]),'correlation',round(c,2))
            if lab=='before' and i<2: first.append(c)
print({k:round(float(np.mean(v)),3) for k,v in A.items()},'first two per series',round(float(np.mean(first)),3))
z=np.array(first+A['since']); g=abs(np.mean(first)-np.mean(A['since'])); print('permutation p',np.mean([abs(z[list(c)].mean()-np.delete(z,c).mean())>=g-1e-9 for c in combinations(range(12),6)]))
import pickle; pickle.dump(({},{'pre':A['before'],'post':A['since']},first),open('nyc_res.pkl','wb'))
pickle.dump({s:{(int(r.year),int(r.month)):r.trips_per_day for r in g.itertuples()} for s,g in d.groupby('service')},open('nyc.pkl','wb'))
