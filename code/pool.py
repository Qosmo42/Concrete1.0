from an import *
d=pd.read_pickle('d_main.pkl'); M=pd.read_pickle('M.pkl'); K=set(map(tuple,M[['g','cl','m']].values)); d=d[[tuple(x) in K for x in d[['g','cl','m']].values]].copy(); d['clu']=d.g+d.cl
L={}
for (S,T),x in d.groupby(['S','T']): L[(S,T)]=x.set_index(['g','cl','m'])
out=[]
for S in(2015,2022):
    for T in(2,3):
        a=np.log(L[S,T][N]); b=L[S,T+1].loc[a.index]; cl=L[S,T].clu.values; gl=np.array([i[0] for i in a.index])
        for u in np.unique(cl):
            i=cl==u; j=a.values[~i].mean(0).argmin(); 
            for q in np.where(i)[0]: out.append((S,T,u,N[j],b[N].values[q,j],b[N].values[q,a.values[q].argmin()],b['Equal average'].values[q],b['Median of ten'].values[q],b[N].values[q].min()))
o=pd.DataFrame(out,columns=['S','T','clu','pick','pool','win','avg','med','best']); print(o.groupby(['S','T']).pick.value_counts())
r=np.random.default_rng(0)
for S,x in [(2015,o[o.S==2015]),(2022,o[o.S==2022]),('both',o)]:
    print(S,{k:round(float(np.exp(np.log(x[k]).mean())),2) for k in('win','pool','avg','med','best')})
    for k in('pool','avg','med'):
        z=np.log(x.win/x[k]); s=z.groupby(x.clu).agg(['sum','count']).values; i=r.integers(0,len(s),(5000,len(s))); q=s[i].sum(1); print('  win/',k,round(float(np.exp(z.mean())),3),np.exp(np.percentile(q[:,0]/q[:,1],[2.5,97.5])).round(3),'win better',round((x.win<x[k]-1e-9).mean(),2),'worse',round((x.win>x[k]+1e-9).mean(),2))
for S in (2015,2022): print(S, {n:round(float(np.exp(np.log(d[(d.S==S)&(d['T']>2)][n]).mean())),2) for n in N+['Equal average','Median of ten']})
