"""Load the panel from the supplied CSV. Transport values are per day; electricity is in MWh."""
import os, pandas as pd, numpy as np
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(HERE)
LAST={'border':9,'cta':6,'airport':6,'chicago':10,'elec':6}   # last month of the fifth year
def panel():
    d=pd.read_csv(os.path.join(ROOT,'data','panel_monthly.csv.gz'),dtype={'location':str})
    d['p']=pd.PeriodIndex(d.month,freq='M')
    return {k:g.set_index('p').value for k,g in d.groupby(['group','location','measure'],sort=False)}
def win(s,g,S):
    """Five-year window from January of year S, or None when it does not meet the size and completeness rules."""
    w=s.reindex(pd.period_range(f'{S}-01',f'{S+4}-{LAST[g]:02d}',freq='M'))
    raw=w*w.index.days_in_month if g in('border','cta','airport','chicago') else w
    return w.values.astype(float) if w.notna().all() and raw.mean()>=1000 and raw.min()>=100 else None
