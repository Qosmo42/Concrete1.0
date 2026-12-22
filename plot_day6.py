"""Optional plots with matplotlib 3.10.6. Only read training scenes."""
from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

out = Path(__file__).parent/'day6_data'
a = np.genfromtxt(out/'train.csv',delimiter=',',names=True)
s = a[::20]
mask = np.random.default_rng(42).random(len(a)) < .8
shared = np.intersect1d(a['scene_id'][mask],a['scene_id'][~mask])
print('shared',len(shared),'of',len(np.unique(a['scene_id'][~mask])))
fig,axs=plt.subplots(2,2,figsize=(11,7.6),layout='constrained')
fig.suptitle('Genesis Lite    /    700 training scenes',fontsize=20,fontweight='bold')
teal,orange='#05796e','#cc5427'
ax=axs[0,0]
ax.hist(s['angle_deg'],bins=10,color=teal,rwidth=.9)
ax.set(title='One angle per scene',xlabel='Downhill angle (degrees)',ylabel='Scenes')
ax=axs[0,1]
for i in range(6):
    q=a[20*i:20*i+20]
    ax.plot(q['time_s'],100*q['y_m'],'.-',ms=4)
ax.set(title='Six releases, sampled every 20 ms',xlabel='Time (s)',ylabel='Centre height (cm)')
ax=axs[1,0]
pts=ax.scatter(s['angle_deg'],100*(a['x_m'][19::20]-s['x0_m']),c=s['gravity'],cmap='viridis',s=12)
fig.colorbar(pts,ax=ax,label='Gravity (m/s²)')
ax.set(title='Steeper ramps often give more travel',xlabel='Downhill angle (degrees)',ylabel='Horizontal travel at 0.4 s (cm)')
ax=axs[1,1]
for i,m in enumerate([mask[:160].reshape(8,20),np.arange(8)[:,None]<6]):
    for j in range(8):
        for k in range(20):
            ax.scatter(k,17-i*10-j,marker='s',s=36,color=teal if m[j,k%m.shape[1]] else orange)
ax.set(title='Practice split    •    One row per scene',xlabel='Successive samples    /    teal = fit, orange = evaluate',yticks=[13.5,3.5],yticklabels=['Random rows','Whole scenes'],xticks=[])
for ax in axs.flat:
    ax.spines[['top','right']].set_visible(False)
    ax.title.set_fontweight('bold')
fig.savefig(out/'training.png',dpi=115)
