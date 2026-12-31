from archive import *
def die_history(src,data,n,strips):
    # Along each die radius encode the heat of the steel tool, the
    # highest compressive stress applied, integrated interface slip and
    # instantaneous pressure. Metric, on two independent annular tracks.
    marks=np.zeros((n,2,128,4))
    records=json.loads((src/'radial.json').read_text())
    assert len(records)==n
    X=np.arange(128)*.38
    state=strips[:,567:].reshape(n,2,34)
    fps=data['fps']
    for i,(frame,contact) in enumerate(zip(data['frames'],records)):
        for j,key in enumerate(['low','top']):
            h=marks[i,j]
            h[:,0]=np.interp(X,np.arange(34)*1.35,state[i,j])
            if i>0:h[:,1:3]=marks[i-1,j,:,1:3]
            patch=np.array(contact[key])
            if not len(patch):continue
            r,p,v=patch.reshape(-1,3).T
            start=frame.get(key+'Bore',0.)
            area=np.pi*np.diff(np.r_[start,r]**2)
            assert np.min(area)>0 and np.min(p)>=0
            q=(np.r_[start,r[:-1]]+r)*.5
            f=p*(frame['force']/max(.00001,area@p))
            mask=np.clip((r[-1]+.19-X)/.38,0.,1.)
            if start>0:mask*=np.clip((X-start+.19)/.38,0.,1.)
            load=mask*np.interp(X,q,f)
            slides=abs(np.interp(X,q,v))*np.sqrt(load/108.)/fps
            # Conduction calculations use the predictive sliding speed
            # at the lower face. Slip stops during a dwell.
            if frame['upsetRate']<=.001:slides[:]=0.
            h[:,1]=np.maximum(load,h[:,1])
            h[:,2]+=slides
            h[:,3]=load
    assert np.max(marks[...,0])<950.
    print('die maxima',marks.max(axis=(0,1,2)).round(3))
    # Preserve sub-resolution rub marks; limit only the displayed stain
    # for singular corner stress. The unfiltered records remain on disk.
    return np.rint(np.clip(marks*[32.,19.,680.,19.],0.,65535.)).astype('<u2')

def forge(seed):
    src=JOBS/'forge'/str(seed)
    data=json.loads((src/'track.json').read_text())
    frames=data['frames'];events=data['events'];n=len(frames)
    def when(k):return next(e['t'] for e in events if e['kind']==k)
    cues=[dict(t=e['t'],label=('首锻','复锻','终锻')[e['pass']] if seed==52 else '压模接触') for e in events if e['kind']=='dieTouch']
    if len(cues)==1:
        for frac,line in [(.2,'氧化皮剥落'),(.72,'侧壁鼓胀')]:
            cue=next(f for f in frames if f.get('oxideLost',0)>frames[-1]['oxideLost']*frac)
            cues.append(dict(t=cue['t'],label=line))
    cues.extend([dict(t=when('bottom'),label='保压'),dict(t=when('release'),label='提模')])
    key=f'forge-{seed}'
    meta=dict(id='forge',seed=seed,model='continuum',cues=cues,peakTime=max(frames,key=lambda f:f['force'])['t'],
              events=[v for v in events if v['kind'] not in ('scaleHit','spall')])
    n=len(frames)
    patches=json.loads((src/'patches.json').read_text())
    pace=data.get('pace',1)
    size=0
    if 'stock' in data:
        stock=data['stock'];fps=data['fps']
        released=[]
        for i,f in enumerate(patches):
            if 'packet' not in f:continue
            pos,end=f['packet']
            assert (end-pos)%7==0 and pos==size
            size=end
            count=(end-pos)//7
            t=f['birth']/fps
            t1=t+(count-1)/(fps*pace)
            assert 0<t<t1<=frames[-1]['t']+.00001
            released.append([i,t,t1])
        meta.update(stock=stock,profile=data['profile'],height=stock['height']+12.,
                    tool=data.get('tool',44.1),sampleHz=fps,pace=pace,bodies=len(patches),detached=released)
    pack=Archive(key,meta);track(pack,frames)
    if meta.get('stock',{}).get('bore',0.)>0:
        pack.push('bore',np.fromfile(src/'bore.f32','<f').reshape((n,49,6)))
    if (src/'reservoir.u16').exists():
        history=np.fromfile(src/'reservoir.u16','<u2').reshape(n,-1)
        assert history.shape[1]==3985 and history.max()<65535
        meta.update(thermal=data['settings'])
        pack.push('heatStore',history,True)
        pack.push('steelHeat',np.fromfile(Path(__file__).resolve().parents[1]/'geometry/steel-hot.wasm',np.uint8))
    if 'stock' in data:
        give=np.array([[max(0.,f.get('indent',0.)-f.get('formed',0.)),f.get('dieArea',0.)] for f in frames])
        pack.push('thermalGive',give.astype('f'))
    strips=np.fromfile(src/'strips.f32','<f').reshape((n,-1))
    pack.push('strip',strips)
    if (src/'radial.json').exists():pack.push('transfer',die_history(src,data,n,strips),True)
    pack.push('oxide',np.fromfile(src/'state.u16','<u2').reshape((n,-1)),True)
    pack.push('poses',np.fromfile(src/'poses.f32','<f'))
    pack.push('patches',np.frombuffer((src/'patches.json').read_bytes(),np.uint8))
    pack.push('hot',np.array([[f.get('widest',data.get('stock',{}).get('radius',19.45)),f.get('indent',0),f.get('topHeat',0)] for f in frames],dtype='f'))
    assert pack.tables['strip']['shape'][1]==635
    pack.save()
if __name__=='__main__':
    for key in sys.argv[1:] or ('52','23'):forge(int(key))
