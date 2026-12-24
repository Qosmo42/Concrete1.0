from an import *
d,bad,nf=rows('main'); p=pairs(d); p.to_pickle('p_main.pkl'); d.to_pickle('d_main.pkl'); print('forecast cells per method',nf,'failed fits',bad,'windows',len(d)//3)
key=['g','cl','m']; a=p[p.S==2022]; b=p[p.S==2015]; K=set(map(tuple,a[key].values))&set(map(tuple,b[key].values))
M=p[[tuple(x) in K for x in p[key].values]]
def line(x): return dict(series=x.groupby(key).ngroups,pairs=len(x),rho=x.rho.mean(),median=x.rho.median(),neg=(x.rho<0).mean(),again=x.again.mean(),rank=x['rank'].mean(),winner=x.ew.mean(),avg10=x.ea.mean(),winner_vs_avg=np.exp(np.log(x.ew/x.ea).mean()),winner_vs_mean=np.exp(np.log(x.ew/x['mean']).mean()),worst=x.worst_again.mean())
T={}
for g in ['border','cta','airport','chicago','elec']:
    for S in(2015,2022): x=M[(M.g==g)&(M.S==S)]; T[(g,S)]=line(x) if len(x) else {}
Q=M[M.g!='elec']
for S in(2015,2022): T[('ALL transport',S)]=line(Q[Q.S==S])
pd.set_option('display.width',250); print(pd.DataFrame(T).T.round(3).to_string())
print('by year pair',Q.groupby(['S','i']).rho.agg(['mean','sem']).round(3).to_string()); print(Q.groupby(['g','m','S']).rho.mean().unstack().round(2)[lambda z:z.index.get_level_values(0)!='cta'])
def vdiff(x,r,B=5000):
    c=x.groupby(['g','cl','S']).rho.agg(['sum','count']).unstack('S').fillna(0); s=c.values; n=len(s); i=r.integers(0,n,(B,n)); z=s[i].sum(1); return z[:,1]/z[:,3]-z[:,0]/z[:,2]
for nme,x in [('transport',Q)]+[(g,M[M.g==g]) for g in('border','cta','airport','elec')]:
    v=vdiff(x,np.random.default_rng(0)); D=x[x.S==2022].rho.mean()-x[x.S==2015].rho.mean(); print(nme,'diff',round(D,3),'95%',np.percentile(v,[2.5,97.5]).round(3),'clusters',x.groupby(['g','cl']).ngroups)
print('chicago',p[p.g=='chicago'][['m','S','i','rho']])
