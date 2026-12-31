from unpack import *
import glob
def outline():
 for file in sorted(DATA.glob('*.js')):
    key=file.stem
    if key.startswith(('rates-','snd-','hydraulic')):continue
    m,d=unpack(key);a=d['clock']
    ts=a[:,0];gap=a[:,1];top=gap[0];mi=gap.min();bottom=gap.argmin()
    events={k:next((u['t'] for u in m.get('events',[]) if u['kind']==k),None)for k in ['contact','bottom','release','home']}
    y=gap[:bottom+1]
    diff=np.max(y-np.minimum.accumulate(y))
    stop=np.min(ts[gap<mi+.07]);rel=events.get('release')or m.get('release')or ts[bottom]
    t=events['contact'] or (m.get('cues')or[{'t':0.}])[0]['t']
    after=gap[bottom:]
    free=sum(b-a for a,b in m.get('free',[]))
    print('%-12s %5.1f→%5.1f %5.1f%%  %4.2f..%4.2f/%4.2f/%4.2f..%4.2f %5.2f %5.2f %5.2f %d %.2f'%(key,top,mi,100.*(top-np.interp(t,ts,gap))/(top-mi),t,ts[bottom],rel,stop,ts[-1],diff,max(np.maximum.accumulate(after)-after),gap[0]-gap[-1],len(m.get('free',[])),free))
if __name__=='__main__':outline()
