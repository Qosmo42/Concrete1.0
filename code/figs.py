import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt, pandas as pd, numpy as np, pickle
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':10,'axes.spines.top':False,'axes.spines.right':False,'axes.edgecolor':'#888','xtick.color':'#333','ytick.color':'#333'})
B='#0072B2';O='#D55E00';G='#8a8a8a'
M=pd.read_pickle('p_main.pkl'); key=['g','cl','m']; K=set(map(tuple,M[M.S==2022][key].values))&set(map(tuple,M[M.S==2015][key].values)); M=M[[tuple(x) in K for x in M[key].values]]
R,A,f=pickle.load(open('nyc_res.pkl','rb'))
rows=[('New York City\n(3 series)',None),('All transport\n(300 series)','ALL'),('Border crossings\n(138)','border'),('Chicago L\n(135)','cta'),('Australian airports\n(26)','airport'),('Electricity demand\n(37, contrast)','elec')]
fig,ax=plt.subplots(figsize=(7.2,4.3)); r=np.random.default_rng(0)
for i,(lab,g) in enumerate(rows):
    y=len(rows)-1-i
    for S,c,dy,mk in((2015,B,.13,'o'),(2022,O,-.13,'s')):
        if g is None: v=np.array(A['pre' if S==2015 else 'post']); lo=hi=v.mean(); ci=None
        else:
            x=M[(M.S==S)&((M.g==g) if g!='ALL' else (M.g!='elec'))]; s=x.rho.groupby(x.g+x.cl).agg(['sum','count']).values; j=r.integers(0,len(s),(4000,len(s))); q=s[j].sum(1); ci=np.percentile(q[:,0]/q[:,1],[2.5,97.5]); v=x.rho.values
        if ci is not None: ax.plot(ci,[y+dy]*2,color=c,lw=2)
        else: ax.plot(v,[y+dy]*len(v),'|',color=c,alpha=.5,ms=8)
        ax.plot(v.mean(),y+dy,mk,color=c,ms=7,label={2015:'Before 2020',2022:'Since 2022'}[S] if i==0 else None); ax.annotate(f'{v.mean():.2f}',(v.mean(),y+dy),xytext=(0,7 if dy>0 else -14),textcoords='offset points',ha='center',fontsize=8.5,color=c)
ax.axvline(0,color=G,lw=.8); ax.set_yticks(range(len(rows))); ax.set_yticklabels([x[0] for x in rows][::-1]); ax.set_ylim(-.6,len(rows)-.4); ax.set_xlim(-.6,1.05); ax.set_xlabel('Mean rank correlation between one year and the next'); ax.legend(frameon=False,loc='lower right'); ax.tick_params(axis='y',length=0)
plt.tight_layout(); plt.savefig('fig1.png',dpi=300); plt.close()
g=pd.read_pickle('time_tab.pkl'); fig,ax=plt.subplots(figsize=(7.2,3.8))
p=g[g.index<=2015]
for c,col,mk,l in(('border',B,'o','Border crossings'),('cta','#009E73','^','Chicago L'),('airport','#CC79A7','D','Australian airports')):
    z=p[c].dropna(); ax.plot(z.index,z,color=col,marker=mk,ms=4.5,lw=1.6,label=l); ax.plot([2022],[g.loc[2022,c]],marker=mk,ms=8,color=col,ls='')
    ax.annotate(f'{g.loc[2022,c]:.2f}',(2022,g.loc[2022,c]),xytext=(8,-3),textcoords='offset points',fontsize=9,color=col)
ax.axhline(0,color=G,lw=.8); ax.axvspan(2015.5,2021.5,color='#eee',zorder=0); ax.text(2018.5,ax.get_ylim()[1]*.97,'windows that\ninclude 2020\nor 2021',ha='center',va='top',fontsize=8.5,color='#555')
ax.set_xlabel('First year of the five-year window'); ax.set_ylabel('Mean rank correlation'); ax.set_xlim(1995.3,2023.3); ax.legend(frameon=False,loc='upper left',ncol=3,bbox_to_anchor=(0,1.14)); plt.tight_layout(); plt.savefig('fig2.png',dpi=300); plt.close()
L=['Median of ten','Equal average','Last year\u2019s winner\nacross other series','Last year\u2019s winner\nfor this series','Best in hindsight']; V={'Before 2020':[4.41,4.39,4.87,4.84,3.46],'Since 2022':[6.85,7.04,7.53,7.72,4.88]}
fig,ax=plt.subplots(figsize=(7.2,3.4)); y=np.arange(5)[::-1]
for k,(n,c,d) in enumerate((('Before 2020',B,.19),('Since 2022',O,-.19))):
    b=ax.barh(y+d,V[n],.34,color=[c]*4+['#c9c9c9' if k==0 else '#a9a9a9'],label=n); [ax.text(v+.08,yy+d,f'{v:.2f}',va='center',fontsize=9) for v,yy in zip(V[n],y)]
ax.set_yticks(y); ax.set_yticklabels(L); ax.set_xlabel('Typical error, MAPE % (geometric mean, 600 comparisons per period)'); ax.tick_params(axis='y',length=0); ax.set_xlim(0,8.6)
from matplotlib.patches import Patch; ax.legend(handles=[Patch(color=B,label='Before 2020'),Patch(color=O,label='Since 2022')],frameon=False,loc='lower right'); plt.tight_layout(); plt.savefig('fig3.png',dpi=300)
