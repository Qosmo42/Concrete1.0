from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
root=Path(__file__).resolve().parent/'results'
d=np.genfromtxt(root/'predictions.csv',delimiter=',',names=True)
e=d['error_mm'].reshape(-1,20)
t=d['seconds'][:20]*1000
worst=d[d['scene']==d['scene'][d['error_mm'].argmax()]]
fig,(a,b)=plt.subplots(1,2,figsize=(11,4),layout='constrained')
for axis in (a,b):
    axis.spines[['top','right']].set_visible(False)
    axis.grid(axis='y',alpha=.2)
    axis.set_xlabel('Forecast time (ms)')
a.plot(t,e.mean(0),color='#06796a',lw=3,label='Mean')
a.plot(t,np.percentile(e,90,axis=0),'--',color='#375890',label='90th percentile')
a.set(title='150 held-out trajectories',ylabel='Position error (mm)',ylim=(0,None))
b.plot(t,1000*(worst['pred_x_m']-worst['x_m']),color='#bc5028',lw=3,label='Horizontal')
b.plot(t,1000*(worst['pred_y_m']-worst['y_m']),color='#375890',label='Vertical')
b.set(title='Largest single miss • scene 714',ylabel='Prediction minus simulation (mm)')
a.legend(frameon=False,loc='upper center')
b.legend(frameon=False,loc='upper left')
fig.savefig(root/'test.png',dpi=130)

