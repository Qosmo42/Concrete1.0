from archive import Archive,track,ROOT,BAKE
import numpy as np
import json,sys,os
def can(seed):
    offset={52:12.9,37:-8.3,93:1.8}[seed]
    src=BAKE/'can'/os.getenv('CANJOB',str(seed))
    record=json.loads((src/'track.json').read_text())
    meta=dict(id='can',seed=seed,offset=offset,events=record['events'],cues=record['cues'])
    if (src/'parameters.json').exists():
        config=json.loads((src/'parameters.json').read_text())
        meta.update(die=config['radius'],offset=config['offset'])
    shell(src,record,meta)
def vessel(id,seed):
    src=BAKE/id/os.getenv('VJOB',str(seed))
    record=json.loads((src/'track.json').read_text())
    meta=json.loads((src/'parameters.json').read_text())
    meta.update(id=id,seed=seed,events=record['events'],cues=record['cues'])
    shell(src,record,meta)
def shell(src,record,meta):
    key=meta['id']+'-'+str(meta['seed'])
    take=Archive(key,meta)
    frames=record['frames']
    track(take,frames)
    a=np.load(src/'physics.npy')
    if meta['id']=='can' and a.shape[1]>3+77:
        times=[p['t'] for p in frames]
        take.push('dome',np.interp(times,a[:,0],a[:,3+73]).astype('<f'))
        hot=np.argmax(a[:,3+76])
        if a[-1,3+77]>.6 and a[hot,0]<times[-1]:
            meta['cues'].append(dict(t=float(a[hot,0]),label='底拱屈服'))
            meta['cues'].sort(key=lambda v:v['t'])
    scope=np.array(a[:,[0,3]],dtype='f')
    scope[:,1]=scope[:,1].clip(0)
    take.push('scope',scope)
    take.meta['peakTime']=float(scope[scope[:,1].argmax(),0])
    take.meta['model']='shell'
    x=np.load(src/'poses.npy',mmap_mode='r')
    assert len(x)==len(frames)
    if meta['id']=='can' and 'dome' in take.tables:
        from tongue import hinge
        take.push('hinge',hinge(x,np.interp(times,a[:,0],a[:,3+73])))
    meta.update(rings=x.shape[1],sides=x.shape[2])
    # A steady movement can be reconstructed by linear interpolation. Only
    # drop intermediate samples if the *worst* vertex is within 16 microns.
    a=x.reshape(len(x),-1,4)
    keep=[0]
    def span(i,j):
        if j-i>1:
            l=np.arange(i+1,j)
            t=((l-i)/(j-i)).astype('f')[:,None,None]
            err=np.max(np.abs(a[l,:,:3]-a[i,:,:3]*(1-t)-a[j,:,:3]*t),axis=(1,2))
            hold=np.max(np.abs(a[l,:,3]-a[i,:,3]*(1-t[:,:,0])-a[j,:,3]*t[:,:,0]),axis=1)
            score=np.maximum(err/.016,hold/.001)
            k=int(score.argmax())
            if score[k]>1:
                span(i,i+1+k)
                span(i+1+k,j)
                return
        keep.append(j)
    # Keep the original reference poses, every rapid buckle and an explicit release.
    boundary=[i for i in range(len(x)) if i%4==0 or 92<=i<=116]
    if boundary[-1]!=len(x)-1:boundary.append(len(x)-1)
    for i,j in zip(boundary,boundary[1:]):span(i,j)
    take.push('samples',np.asarray(keep,dtype='u2'))
    take.push('rest',np.load(src/'ref.npy').astype('<f'))
    d=a[keep].copy()
    meta['origin']=round(meta.get('H',128)/2)
    d[:,:,1]-=meta['origin']
    d[:,:,3]=np.minimum(d[:,:,3],.48)
    grid=max(.0025,np.ceil(np.abs(d[:,:,:3]).max()/32766*1e5)/1e5)
    take.push('shell',d,True,[float(grid)]*3+[1/65536])
    print(key,'source ticks',len(x),'keys',len(keep))
    take.save()
def copper():
    src=ROOT/'proof/optical/copper'
    record=json.loads((src/'track.json').read_text())
    meta=dict(id='copper',seed=52,cues=record['cues'])
    take=Archive('copper-52',meta)
    frames=record['frames']
    track(take,frames)
    records=json.loads((src/'physics.json').read_text())
    scope=np.array([[r['t'],max(0,r['force'])] for r in records],dtype='f')
    take.push('scope',scope)
    take.meta['peakTime']=float(scope[scope[:,1].argmax(),0])
    take.meta['model']='shell'
    ctrl=np.array([np.fromfile(src/f'cache/{j}.bin',dtype='<f') for j in range(len(frames))])
    take.push('shell',ctrl)
    take.save()
if __name__=='__main__':
    for arg in sys.argv[1:]:
        if arg=='copper':copper()
        elif '-' in arg:vessel(arg.split('-')[0],int(arg.split('-')[1]))
        else:can(int(arg))
