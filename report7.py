import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from day7 import *
import csv
results=sorted(json.loads((OUT/'classic.json').read_text())+json.loads((OUT/'mlp.json').read_text()),key=lambda r:r['mean_cm'])
with (OUT/'scores.csv').open('w',newline='') as f:
    writer=csv.DictWriter(f,fieldnames=results[0])
    writer.writeheader()
    writer.writerows(results)
V,Y,ids=read('validation')
fig,axes=plt.subplots(1,3,figsize=(14,4.6),layout='constrained')
fig.suptitle('Genesis Lite   /   Validation on 150 unseen scenes',fontsize=17)
for r in results:
    print(r['model'],*[round(n,4) for n in list(r.values())[1:]])
    p=np.load(OUT/(r['model']+'.npy'))
    np.testing.assert_allclose(score(Y,p,ids,V[:,8])['mean_cm'],r['mean_cm'])
learned=results[:8][::-1]
ax=axes[0]
bars=ax.barh([r['model'] for r in learned],[r['mean_cm']*10 for r in learned],
             color=['#077b73' if 'physics' in r['model'] else '#879dbb' for r in learned])
ax.bar_label(bars,fmt='%.2f',padding=3)
ax.set(xlabel='Mean position error (mm)',title='Lower is better',xlim=(0,23))
for kind,color in [('raw','#45658c'),('physics','#077b73')]:
    epochs,tr,va=np.loadtxt(OUT/(kind+'.csv'),skiprows=1,delimiter=',').T
    print(kind,'epoch',va.argmin()+1)
    axes[1].plot(epochs,10*tr,'--',color=color,label=kind+' train')
    axes[1].plot(epochs,10*va,color=color,label=kind+' validation')
    axes[1].scatter(va.argmin()+1,va.min()*10,color=color)
axes[1].set(title='Neural network training',xlabel='Epoch',ylabel='Mean error (mm, log scale)',yscale='log')
for name,color in [('MLP physics','#077b73'),('Boost physics','#cf612b'),('MLP raw','#45658c')]:
    err=np.linalg.norm(np.load(OUT/(name+'.npy'))-Y,axis=1)*1000
    axes[2].plot(V[:20,8],err.reshape(-1,20).mean(0),label=name,color=color)
axes[2].set(title='Longer forecasts are harder',xlabel='Requested time (s)',ylabel='Mean error (mm)')
for ax in axes[1:]: ax.legend(frameon=False,fontsize=8)
for ax in axes: ax.spines[['right','top']].set_visible(False)
fig.savefig(OUT/'comparison.png',dpi=120)
