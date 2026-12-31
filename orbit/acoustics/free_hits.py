"""Individual moving impacts, split from the original mix after bus effects.

Use the same gain envelope and linear transfer for each micro-event as
for the whole at normal speed. Keep the difference in the synchronized
material bed. This lets the ram and arbitrary groups pause independently.
"""
import numpy as np
from field import fs
class Flights:
    def __init__(self,source,ranges):
        self.src=source
        self.windows={i:(a,b) for i,a,b in ranges}
        self.tables=[]
        self.selected=None
    def event(self,i,t,gain):
        self.selected=None
        if i not in self.windows:return
        a,b=self.windows[i]
        if not a+.0018<t<b:return
        k=round((t-.0012)*fs)
        self.selected=(int(i),int(k),gain,[])
        self.tables.append(self.selected)
    def emit(self,k,packet):
        i,first,gain,segments=self.selected
        assert k>=first,(i,k-first)
        segments.append((k-first,gain*packet))
    def end(self):
        self.selected=None
    def render(self):
        for i,first,level,sources in self.tables:
            if not sources:continue
            count=max(t+len(v) for t,v in sources)
            end=min(self.src.n-first,count+round(.148*fs))
            if end<=0:continue
            y=np.zeros((end,3))
            for j,w in sources:
                if j>=end:continue
                n=min(len(w),end-j)
                y[j:j+n]+=w[:n]
            yield i,first,y
    def fixed(self):
        m=self.src
        w=m.direct.copy()
        for i,k,item in self.render():w[k:k+len(item)]-=item
        return w
    def separate(self,archive,base):
        wet,gain=self.settings
        residual=base.copy()
        blobs=[];cursor=0;events=[]
        for i,k,item in self.render():
            v=self.src.transfer(item,wet)
            v*=gain[k:k+len(v),None]
            pk=np.max(abs(v))
            if pk<.00017:continue
            valid=np.nonzero(np.max(abs(v),axis=1)>max(.000046,pk*.002))[0]
            last=min(len(v),int(valid[-1]) + round(.006*fs))
            v=v[:last]
            fade=min(len(v),round(.004*fs))
            v[-fade:]*=np.linspace(1.,0.,fade)[:,None]
            weight=min(1.,.956/pk)
            # Access the impulses on their own independent timebase. Mono
            # and both azimuth differences remain separate in each packet.
            pcm=np.rint(v.T*weight*32767).astype('<i2')
            residual[k:k+last]-=pcm.T/(32768.*weight)
            events.append([int(i),int(k),cursor,last,round(1./weight,6)])
            cursor+=last*3
            blobs.append(pcm.ravel())
        if blobs:
            archive.meta['sideHits']=events
            archive.push('flights',np.concatenate(blobs))
            print('independent impact groups',len(events),len(self.windows),'PCM samples',cursor)
        assert np.max(abs(residual))<.99996
        return residual
