from pathlib import Path
from scipy.signal import find_peaks
import numpy as np,json
base=Path(__file__).resolve().parents[2]/'proof/trio/can'
poses=np.load(base/'poses.npy')
p=np.load(base/'physics.npy')
fps=30
t,gap,phase=p[:,:3].T
q=p[:,3:]
force=q[:,0].clip(0)
fmax=np.maximum.accumulate(force)
stages=['down','load','dwell','up','settle']
frames=[]
events=[];cues=[]
def first(s):return int(np.argmax(phase==s))
def event(k,name,label,gain,x=None,drop=None):
    e=dict(t=t[k],kind=name,force=force[k],speed=q[k,56],gain=gain,
      x=q[k,52] if x is None else x,drop=max(0.,force[k-1]-force[k]) if drop is None else drop)
    if label:cues.append(dict(t=t[k],label=label))
    events.append(e)
event(first(1),'contact','接触卷边',.37,12.9)
i=first(1);j=first(2);h=first(3)
# Pick distinct load drops at measured instability, not at prescribed depth.
instability,prominence=find_peaks(force[i:j+1],prominence=47)
indices=i+instability
last=0
for k in indices:
    r=np.searchsorted(t,t[k]+.023)
    s=k+np.argmin(force[k:r])
    drop=force[k]-force[s]
    if drop<42 or t[k]-last<.035 or k>=j-8:continue
    major=drop>140
    kind='fold' if major else 'pleat';label=''
    hot=k+np.argmax(q[k:s+1,56])
    if len(events)==1:kind='buckle';label='底圈屈曲' if q[hot,53]<gap[hot]*.5 else '罐肩屈曲'
    elif major and t[k]-t[i]>.2 and len(cues)==2:kind='collapse';label='侧壁塌陷'
    event(hot,kind,label,np.clip((drop/425)**.58,.1,.98),drop=drop)
    last=t[k]
event(j,'bottom','压实',.42,12.9)
event(h,'release','卸载回弹',.36,12.9)
recoil=h+np.argmax(q[h:np.searchsorted(t,t[h]+.012),56])
event(recoil,'springback','',.32)
event(first(4),'home','',.23,12.9)
for a in range(len(poses)):
    k=min(len(t)-1,np.searchsorted(t,a/fps-1e-7))
    l=max(0,np.searchsorted(t,(a-1)/fps-1e-7))
    v=q[k]
    hot=q[l+np.argmax(q[l:k+1,56])]
    frames.append(dict(t=a/fps,gap=gap[k] if a else 147.5,force=force[k],peak=fmax[k],energy=v[6]*.001,phase=stages[int(phase[k])],
      stepPeak=max(force[l:k+1]),stress=force[k]/max(.01,v[51]),area=v[51],
      bendWork=v[5],stretchWork=v[4],slipWork=v[7]+v[42],contacts=v[66],airVolume=v[68],
      bendSpeed=hot[56],spotX=hot[52],plastic=(v[4]-q[l,4])+(v[5]-q[l,5]),elastic=v[2]+v[3]+v[41]+v[67]))
out=dict(fps=fps,frames=frames,events=events,cues=cues)
(base/'track.json').write_text(json.dumps(out,ensure_ascii=False,allow_nan=False))
print('poses',poses.shape,'peak',max(force),'minArea',min(q[i+1:,12]),'force mismatch',np.abs(q[i:j,0]-q[i:j,45]).mean(),'max penetration residual',q[:,39].max(),'work',q[-1,6]*.001,'max plastic',poses[-1,:,:,3].max())
for e in events:print(e['kind'],round(e['t'],3),round(e['force']),round(e['drop']),round(e['speed']))
print('cues',cues)
