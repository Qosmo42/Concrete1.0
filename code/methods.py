import warnings; warnings.filterwarnings('ignore')
import os
for k in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS'): os.environ[k]='1'
import numpy as np, pandas as pd
from statsmodels.tsa.holtwinters import ExponentialSmoothing as ES
from statsmodels.tsa.forecasting.theta import ThetaModel
from statsforecast.arima import arima, predict_arima
IX=pd.date_range('1900-01-01',periods=600,freq='MS')
def rule(s,h,g): b=s[-12:]; i=np.arange(h); return b[i%12]*(1+g)**(i//12+1)
def rg(s): return s[-12:].sum()/s[-24:-12].sum()-1
def ar(s,h,o,so,drift=False):
    y=np.log(s); n=len(y)
    if drift:
        x=np.arange(1,n+1,dtype=float).reshape(-1,1); m=arima(y,order=o,seasonal={'order':so,'period':12},xreg=x,method='CSS-ML'); f=predict_arima(m,h,newxreg=np.arange(n+1,n+h+1,dtype=float).reshape(-1,1))[0]
    else: m=arima(y,order=o,seasonal={'order':so,'period':12},method='CSS-ML'); f=predict_arima(m,h)[0]
    return np.exp(np.asarray(f))
def hw(s,h,d): return ES(s,trend='add',damped_trend=d,seasonal='mul',seasonal_periods=12,initialization_method='estimated').fit().forecast(h)
def th(s,h): return ThetaModel(pd.Series(s,IX[:len(s)]),period=12,deseasonalize=True,use_test=True).fit().forecast(h).values
def tr(s,h):
    n=len(s); t=np.arange(n+h); X=np.column_stack([t]+[(t%12==k).astype(float) for k in range(12)]); b=np.linalg.lstsq(X[:n],np.log(s),rcond=None)[0]; return np.exp(X[n:]@b)
M={'Seasonal naive':lambda s,h:rule(s,h,0),'Recent growth':lambda s,h:rule(s,h,rg(s)),'Half recent growth':lambda s,h:rule(s,h,rg(s)/2),
'Average past growth':lambda s,h:rule(s,h,np.mean(s[12:]/s[:-12]-1)),'Airline SARIMA':lambda s,h:ar(s,h,(0,1,1),(0,1,1)),'SARIMA with drift':lambda s,h:ar(s,h,(1,0,0),(0,1,0),True),
'Holt-Winters':lambda s,h:hw(s,h,False),'Damped Holt-Winters':lambda s,h:hw(s,h,True),'Theta':th,'Trend regression':tr}
