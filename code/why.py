from an import *
from panel import panel,win
import pickle,glob
P=panel(); p=pd.read_pickle('p_main.pkl'); key=['g','cl','m']
# growth by year in each window
def gr(g,c,m,S):
    v=win(P[(g,c,m)],g,S); n=[v[12*i:12*i+12] for i in range(5)]; L=len(n[4]); return np.array([np.log(n[i+1][:len(n[i+1])].sum()/n[i][:len(n[i+1])].sum()) for i in range(4)])
W=p[key+['S']].drop_duplicates(); GG={tuple(r):gr(*r) for r in W.itertuples(index=False)}
# for comparison i (year T=i+2 -> i+3): growth in history year, in year 1, year 2
X=np.array([[GG[(r.g,r.cl,r.m,r.S)][r.i+j] for j in range(3)] for r in p.itertuples()])
p['g0'],p['g1'],p['g2']=X.T; sg=np.sign(X); p['same']=((sg[:,0]==sg[:,1])&(sg[:,1]==sg[:,2])).astype(int); p['chg']=np.abs(X[:,2]-X[:,1])+np.abs(X[:,1]-X[:,0]); p['size']=np.abs(X).mean(1); p['steady']=np.abs(X.mean(1))/(X.std(1)+.01)
K=set(map(tuple,p[p.S==2022][key].values))&set(map(tuple,p[p.S==2015][key].values)); M=p[[tuple(x) in K and x[0]!='elec' for x in p[key].values]].copy()
print('same direction three years'); print(M.groupby(['S','same']).rho.agg(['mean','count']).round(3))
M['q']=pd.qcut(M.steady,5,labels=False); print(M.groupby('q').agg(steady=('steady','mean'),rho=('rho','mean'),again=('again','mean'),n=('rho','size'),wva=('ew',lambda z:0)).round(3)); print(M.groupby(['S','q']).rho.mean().unstack().round(2))
import statsmodels.formula.api as smf
M['after']=(M.S==2022)*1; M['ls']=np.log(M.steady+.1); M['lz']=np.log(M['size']+.01); M['clu']=M.g+M.cl
for f in('rho~after','rho~after+ls','rho~after+ls+lz+C(g)'):
    r=smf.ols(f,M).fit(cov_type='cluster',cov_kwds={'groups':pd.factorize(M.clu)[0]}); print(f,'R2',round(r.rsquared,3)); print(pd.DataFrame({'b':r.params,'se':r.bse,'p':r.pvalues}).round(3).to_string())
import pickle as pk
D=pk.load(open('nyc.pkl','rb'))
for n,st,en in(('yellow',2010,2019),('green',2014,2019),('hail',2015,2019),('yellow',2022,2026),('hail',2022,2026)):
    s=D[n]; a=[]
    for y in range(st+1,en+1):
        ms=[m for m in range(1,13) if (y,m) in s]; a.append(np.log(sum(s[(y,m)] for m in ms)/sum(s[(y-1,m)] for m in ms)))
    a=np.array(a); st_=[abs(a[i:i+3].mean())/(a[i:i+3].std()+.01) for i in range(len(a)-2)]; print(n,st,a.round(2),'steadiness',np.round(st_,1))
# reliability: rank agreement within the same year, odd v even target months
rel=[];cross=[]
for f in glob.glob('out/main_*.pkl'):
    for k,S,F,b in pickle.load(open(f,'rb')):
        if k[0]=='elec' or (k not in K): continue
        RR={}
        for T,(Pm,A,O) in F.items():
            tgt=np.concatenate([np.arange(o+1,o+1+(O==o).sum()) for o in np.unique(O)]); E=np.abs(Pm/A-1); e=[E[:,tgt%2==q].mean(1) for q in(0,1)]; RR[T]=[rankdata(x) for x in e]; rel.append((S,np.corrcoef(*RR[T])[0,1]))
        for T in(2,3): cross+= [(S,np.corrcoef(RR[T][a],RR[T+1][b])[0,1]) for a in(0,1) for b in(0,1)]
print('within-year odd/even agreement',pd.DataFrame(rel,columns=['S','r']).groupby('S').r.mean().round(3).to_dict(),'between-year on halves',pd.DataFrame(cross,columns=['S','r']).groupby('S').r.mean().round(3).to_dict())
# strategies
e=M[[c for c in M if c.startswith('e_')]]; cl=M.clu.values; 
gm=lambda a,b:np.exp(np.mean(np.log(a/b)))
best={}
for S in(2015,2022,'both'):
    x=M if S=='both' else M[M.S==S]; E=x[[c for c in M if c.startswith('e_')]]; LE=np.log(E.values); c=x.clu.values; tot=LE.sum(0); fx=np.empty(len(x)); pick=[]
    for u in np.unique(c):
        i=c==u; j=(tot-LE[i].sum(0)).argmin(); fx[i]=E.values[i,j]; pick.append(E.columns[j][2:])
    print(S,'n',len(x),'geo MAPE: winner %.2f fixed(LOO) %.2f [%s] equal avg %.2f median %.2f random %.2f best %.2f'%tuple([np.exp(np.log(x.ew).mean()),np.exp(np.log(fx).mean()),pd.Series(pick).value_counts().to_dict(),np.exp(np.log(x.ea).mean()),np.exp(np.log(x.med).mean()),np.exp(LE.mean()),np.exp(np.log(x.best).mean())]))
    print('   winner beats: avg %.2f median %.2f fixed %.2f of comparisons'%((x.ew<x.ea).mean(),(x.ew<x.med).mean(),(x.ew.values<fx).mean())); print('   each',{n[2:]:round(v,2) for n,v in zip(E.columns,np.exp(LE.mean(0)))})
    r=np.random.default_rng(0); u=np.unique(c); 
    for nm,z in(('winner/avg',np.log(x.ew/x.ea).values),('winner/median',np.log(x.ew/x.med).values),('winner/fixed',np.log(x.ew.values/fx))):
        s=pd.Series(z).groupby(c).agg(['sum','count']).values; i=r.integers(0,len(s),(5000,len(s))); q=s[i].sum(1); b=np.exp(q[:,0]/q[:,1]); print('   ',nm,round(np.exp(z.mean()),3),np.percentile(b,[2.5,97.5]).round(3))
M.to_pickle('M.pkl')
