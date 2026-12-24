from an import *
M=pd.read_pickle('M.pkl'); K=set(map(tuple,M[['g','cl','m']].values)); B={}
def score(E): return np.array([rankdata(e) for e in E])
def add(nm,S,R,win=None):
    for i in range(len(R)-1): B.setdefault(nm,{2015:[],2022:[]})[S].append(np.corrcoef(R[i],R[i+1])[0,1])
sub=[0,3,4,7,8]; C={}
for f in glob.glob('out/main_*.pkl'):
    for k,S,F,b in pickle.load(open(f,'rb')):
        if k not in K: continue
        Z={}
        for T,(Pm,A,O) in F.items():
            h=np.concatenate([np.arange(1,(O==o).sum()+1) for o in np.unique(O)]); e=np.abs(Pm/A-1); d=Pm-A
            Z.setdefault('MAPE, all horizons (main)',[]).append(e.mean(1)); Z.setdefault('RMSE',[]).append((d**2).mean(1)); Z.setdefault('Mean absolute error',[]).append(np.abs(d).mean(1)); Z.setdefault('Median absolute percentage error',[]).append(np.median(e,1))
            Z.setdefault('Horizons 1 to 3',[]).append(e[:,h<=3].mean(1)); Z.setdefault('Horizons 4 to 12',[]).append(e[:,h>3].mean(1)); Z.setdefault('December forecasts only',[]).append(e[:,O==O.min()].mean(1)); Z.setdefault('Five distinct methods',[]).append(e[sub].mean(1))
        for n,E in Z.items(): add(n,S,score(E))
        if S==2022: add('x',S,score(Z['MAPE, all horizons (main)']))
for n,v in B.items():
    if n!='x': print(f'{n:36s} before {np.mean(v[2015]):.2f} after {np.mean(v[2022]):.2f}')
Q=M.copy(); sz={}
from panel import panel,win
P=panel(); Q['vol']=[np.mean(win(P[(r.g,r.cl,r.m)],r.g,r.S)) for r in Q.itertuples()]
for lab,x in (('Largest third of series',Q[Q.groupby('S').vol.rank(pct=True)>2/3]),('Each group weighted equally',None)):
    if x is not None: print(lab,x.groupby('S').rho.mean().round(2).to_dict(),len(x))
    else: print(lab,Q[Q.g!='chicago'].groupby(['S','g']).rho.mean().groupby('S').mean().round(2).to_dict())
print('first / last MAPE quartiles', Q.groupby('S').ew.describe().round(1).to_string())
# exclusion: series with any MAPE failure >50
print('share winner in top half next year',Q.groupby('S')['rank'].apply(lambda r:(r<=5).mean()).round(2).to_dict(),'top3',Q.groupby('S')['rank'].apply(lambda r:(r<=3).mean()).round(2).to_dict())
print('Quantiles rho',Q.groupby('S').rho.quantile([.1,.25,.5,.75,.9]).unstack().round(2).to_string()); print('rho>=.71 share',(Q[Q.S==2015].rho>=.7).mean())
