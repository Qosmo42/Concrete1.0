"""Chain dense packing to either original hollow-shell solve.

The original clock, incl. all ballistic releases before coalescence, is
left untouched up to the last loaded state. The new load branch stores
interpolable displacement fields; manual recovery still uses the sampled
unloading motions in the coordinates of each shell.
"""
from archive import *
from unpack import unpack
from process import linear_ramp,smooth
from scipy.interpolate import PchipInterpolator

def raw(key,folder):
    data=(folder/(key+'.js')).read_bytes()
    value=json.loads(b'['+data.split(b'(',1)[1].rsplit(b')',1)[0]+b']')[1]
    info=gzip.decompress(base64.b64decode(value))
    n=int.from_bytes(info[:4],'little')
    header=json.loads(info[4:n+4])
    start=(n+7)&~3
    for name,tab in header['tables'].items():
        a=np.frombuffer(info,np.dtype('<'+tab['dtype']),offset=start+tab['offset'],count=tab['length']).reshape(tab['shape'])
        if tab.get('stride'):a=np.cumsum(a,dtype=a.dtype,axis=0)
        yield name,tab,a

def extend(x,k,count):
    return np.concatenate((x[:k+1],np.repeat(x[k:k+1],count,axis=0),x[k+1:]))

def source(key):
    folder=BAKE/'testing'/'dryPlastic'/'takes'
    if (folder/(key+'.js')).is_file():return folder
    return BAKE/'build'/'takes'

def extend_motion(seed,d,fps,count,frames,k,forced,field,m):
    # Insert a dense flow interval with a smooth transition to the new
    # resting height. Work comes from the resulting normal reactions.
    old=np.array([[q['t'],q['gap'],q['force'],q['energy']] for q in frames])
    original=old[k,1]
    assert abs(field['gap'][0]-original)<.001
    end=field['gap'][-1]
    t=k/fps
    offset=count/fps
    c=extend(old,k,count)
    j=k+count
    c[:,0]=np.arange(len(c))/fps
    # The press slows as the pressure rises. Keep a finite travelling
    # velocity away from the very short run-in and the final seating.
    a=linear_ramp((np.arange(count+1))/count,.142)
    a=1.-(1.-a)**1.15
    c[k:j+1,1]=original+(end-original)*a
    f=PchipInterpolator(-field['gap'],forced)
    c[k:j+1,2]=f(-c[k:j+1,1])
    # The platen follows the shorter dense packing until material contact
    # breaks, then coasts to the same original clear height.
    full=old[0,1]
    delta=c[j+1:,1]-original
    q=end/original
    clearance=smooth((delta-12.7)/(full-original-12.7))
    c[j+1:,1]=end+q*delta+clearance*(full-end-(full-original)*q)
    c[j+1:,2]*=c[j,2]/old[k,2]
    c[j+1:,2]=np.minimum(c[j+1:,2],c[j,2])
    c[k+1:,3]=old[k,3]+np.cumsum(-.0005*np.diff(c[k:,1])*(c[k+1:,2]+c[k:-1,2]))
    assert c[:,2].max()<=200000.1 and c[:,3].min()>=-.1
    assert np.max(abs(c[j:,1]-np.maximum.accumulate(c[j:,1])))<1.e-6
    first=frames[:k]
    peak=np.maximum.accumulate(c[:,2])
    names=['t','gap','force','energy']
    frames=first+[dict(**{n:float(x) for n,x in zip(names,row)},peak=float(f)) for row,f in zip(c[k:],peak[k:])]
    def later(v):
        return v+offset if v>=t-1.e-5 else v
    for seq in (d['events'],d['cues'],m['events'],m['cues']):
        for e in seq:e['t']=later(e['t'])
    for seq in (d['cues'],m['cues']):
        seq.append(dict(t=t,label='侧向挤出'));seq.sort(key=lambda a:a['t'])
    m['free']=[[later(a),later(b)] for a,b in m['free']]
    m['detached']=[[i,later(a),later(b)] if a>=t else [i,a,b] for i,a,b in m['detached']]
    m['peakTime']=float(c[np.argmax(c[:,2]),0])
    d['frames']=frames
    return c

def make(seed,study):
    key='bricks-'+str(seed)
    src=source(key)
    meta,multi=unpack(key,src)
    assert 'packing' not in meta, 'Regenerate the unextended assembly first'
    work=BAKE/'bricks'/str(seed)
    target=JOBS/'bricks'/str(seed)
    target.mkdir(parents=True,exist_ok=True)
    assert target!=work, 'Keep the folding and packing solves separate (PRESS_TRAY)'
    info=json.loads((work/'track.json').read_text())
    fps=info['fps']
    field=dict(np.load(study))
    k=int(field['k']);t=k/fps
    count=round(float(os.getenv('EXTRA',.917 if seed==52 else 1.025))*fps)
    factor=field['force']
    take=int(np.nonzero(factor<=199900.)[0][-1]+1)
    u=field['u'][:take]
    assert len(u)>12
    field['gap']=field['gap'][:take]
    forced=factor[:take]
    # The fem reaction is recovered from the work over each increment.
    # Use the actual endpoints for the horizontal interpolation.
    assert (np.diff(forced)>0).all() and np.all(np.diff(field['gap'])<0.)
    assert abs(forced[0]-info['frames'][k]['force'])<.1
    clock=extend_motion(seed,info,fps,count,info['frames'],k,forced,field,meta)
    ranges=np.array(meta['detached'])
    tail=ranges[ranges[:,1]>t+count/fps] if len(ranges) else ranges
    initial=field['x']
    dim=field['dim']
    width=np.ptp(initial,axis=0)
    assert np.prod(dim)<=16384
    transition=dict(start=k,count=count,nodes=dim.tolist(),origin=initial.min(0).tolist(),
        scale=((dim-1)/width).tolist(),height=field['gap'][0],end=field['gap'][-1],
        detach=[[int(i),int(round(a*fps))] for i,a,b in tail],steps=take)
    meta['packing']=transition
    out=Archive(key,meta)
    track(out,info['frames'])
    member=np.zeros(meta['half'],'u1')
    member[field['sub']]=1
    # Include the two sides of a linked shell when neither can move alone.
    for j in range(0,len(member),2):
        if multi['peel'][k,j//2]<.986:
            member[j]=member[j+1]=max(member[j],member[j+1])
    from peel_out import detach,adapt
    loose=[i for i,a,b in meta['detached'] if a<t and b>t]
    paths=detach(field,clock,meta,multi,member,target) if seed==39 else {}
    out.push('retained',member)
    out.push('field',u,True,.0015)
    out.push('headQ',field['gap'].astype('f'))
    steps=np.rint(np.interp(-field['gap'][1:],-clock[k:k+count+1,1],np.arange(k,k+count+1))).astype('i')
    n=len(steps)
    assert np.min(np.diff(steps))>0
    for name,tab,a in raw(key,src):
        if name=='clock':continue
        if name in ('centre','rotation','strain','peel','active'):
            a=adapt(a,name,k,count,paths,loose)
        elif name=='absFrame':
            assert a[-1]==k
            a=np.r_[a,steps.astype('u2')]
        elif name=='absGive':
            a=np.vstack((a,np.c_[a[-1,0]*field['gap'][1:]/field['gap'][0],forced[1:]])).astype('f')
        elif name in ('absOffset','absRatio'):
            a=extend(a,len(a)-1,n)
        elif name=='grainRange':
            a=a.copy()
            a[a[:,0]>=round(t*meta['grainHz']),0]+=round(count/fps*meta['grainHz'])
        out.push(name,a,'stride' in tab)
        if 'scale' in tab:out.tables[name]['scale']=tab['scale']
    out.save()
    if os.getenv('WINGS')=='1':
        from peeling import add
        add(out,seed,clock,study)
        out.save()
    (target/'track.json').write_text(json.dumps(info,ensure_ascii=False,separators=(',',':')))
    (target/'assembly.json').write_text(json.dumps({k:meta[k] for k in ('packing','tag','detached','colors','cues')},ensure_ascii=False))
    # Work per integrated cell, for local slip impulses and crackling.
    q=field['cells']
    middle=(initial[None]+u)[:,q].mean(2)
    np.savez_compressed(target/'sliding.npz',p=middle,weights=field['work'][:take],
                        gap=field['gap'],steps=np.r_[k,steps],active=field['support'])
    paths=np.load(work/'small-impacts.npy')
    paths[paths[:,0]>t,0]+=count/fps
    np.save(target/'small-impacts.npy',paths)
    report=dict(postCompaction=transition,source=study.name,maxLoad=float(forced[-1]),
        activeHalves=int(member.sum()),work=float(clock[-1,3]),
        minGaussJacobian=float(field['statistics'][:take-1,0].min()),rows=len(clock))
    (target/'validation.json').write_text(json.dumps(report,indent=2))
    print(key,'K',member.sum(),'release',len(tail),'final %.3f mm, %.1f kN, end energy %.3f J'%(transition['end'],forced[-1]*.001,clock[-1,3]))

if __name__=='__main__':
    for phase in sys.argv[1:]:
        seed=int(phase[-2:])
        make(seed,BAKE/'logs'/('dense'+phase+'.npz'))
