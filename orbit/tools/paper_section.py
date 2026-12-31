"""Internal cross-section diagnostic. Solid lines have equal contour
length, light dotted lines show where a fixed border would have landed."""
import os
from napkins import *
os.environ['MPLCONFIGDIR']=str(BAKE/'cache/plots')
import matplotlib
matplotlib.use('Agg')
from matplotlib import pyplot as plt
from scipy.interpolate import PchipInterpolator
fig,axes=plt.subplots(len(sys.argv)-1,3,squeeze=False,figsize=(13,3.61*(len(sys.argv)-1)),dpi=106,layout='tight')
for i,f in enumerate(sys.argv[1:]):
    s,a,y=load(BAKE/'napkins'/f)
    w=s.meta['width'];n=s.meta['G'];k=n//2
    p=np.linspace(-w*.5,w*.5,n)
    x=np.linspace(-w*.5,w*.5,1301)
    center=s.meta['cx']
    q=np.argmin(abs(x-center))
    print(f)
    for ax,t in zip(axes[i],(s.contact+.58*(s.bottom-s.contact),s.bottom,s.home)):
        j=np.argmin(abs(s.t[s.solveTime]-t))
        v=y[j,k].astype('d')
        h=PchipInterpolator(p,v,0)(x)
        r=np.hypot(np.diff(h,axis=0),x[1]-x[0])
        l=np.r_[np.zeros((1,h.shape[1])),np.cumsum(r,axis=0)]
        l-=l[q]
        xpos=np.column_stack([np.interp(x-x[q],l[:,a],x) for a in range(h.shape[1])])
        ypos=np.column_stack([np.interp(x-x[q],l[:,a],h[:,a]) for a in range(h.shape[1])])
        mask=np.abs(x-center)<=s.meta['die']
        gap=s.gap[s.solveTime[j]]
        tool=die(s,x,x*0)+gap
        ax.fill_between(x[mask],tool[mask],157,color='#232930')
        for b in range(1,h.shape[1]):
            hue=plt.cm.turbo(.083+.827*b/(h.shape[1]-1))
            ax.plot(xpos[:,b],ypos[:,b],c=hue,lw=1.27)
            ax.plot(x,h[:,b],c=hue,lw=.53,alpha=.37,ls='--')
        ax.set_aspect('equal');ax.set_xlim(-68,68);ax.set_ylim(0,128)
        ax.set_title('%s / %.3f s / %.1f N'%(f,t,a[j,0]))
        ax.tick_params(labelsize=7)
        print('top right',xpos[-1,-1].round(2),ypos[-1,-1].round(2),'outermost y',ypos[-1].max().round(2))
fig.savefig(BAKE/'studies/paper-section.jpg')
