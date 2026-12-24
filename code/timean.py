from an import *
d,bad,nf=rows('time'); t=pairs(d); m=pd.read_pickle('p_main.pkl'); m=m[(m.g.isin(['border','cta','airport']))]
a=pd.concat([t,m[m.S.isin([2015,2022])]]); a.to_pickle('time_all.pkl'); print('failed',bad,'cells',nf)
g=a.groupby(['S','g']).rho.mean().unstack(); g['n']=a.groupby('S').size(); g['all']=a.groupby('S').rho.mean(); g['eq']=g[['border','cta','airport']].mean(1)
g['border+cta']=g[['border','cta']].mean(1); g['again']=a.groupby('S').again.mean(); g['wva']=a.groupby('S').apply(lambda x:np.exp(np.log(x.ew/x.ea).mean())); g['wvm']=a.groupby('S').apply(lambda x:np.exp(np.log(x.ew/x.med).mean())); print(g.round(3).to_string())
g.to_pickle('time_tab.pkl'); pre=g[g.index<=2015]
for c in('border','cta','airport','all'): p=pre[c].dropna(); print(c,'earlier mean %.3f sd %.3f min %.3f max %.3f'%(p.mean(),p.std(),p.min(),p.max()),'after %.3f'%g.loc[2022,c],'windows at or above after:',int((p>=g.loc[2022,c]).sum()),'of',len(p))
# by single comparison year
a['Y']=a.S+a.i+3; print(a.groupby('Y').rho.mean().round(2).to_dict())
