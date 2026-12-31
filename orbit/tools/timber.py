from splitting import *

PRODUCTION={52:(.619,.645,1.78,.688,.569,.305),69:(.936,.89,3.12,.671,.458,.297)}

def support(b,c,idx,poses):
    # Rapier uses compliant normal impulses. A hard plane is used in the
    # optical geometry. Recover its last fraction of a millimetre here,
    # and evaluate the same constraint after quaternion interpolation.
    corrections=[];mins=[];counts=[]
    for k,p in enumerate(b.hu):
        center=c.meta['blocks'][k]['center']
        q=poses[idx:,k,3:7]
        u=tr(poses[idx:],k,p,center)
        lower=np.min(u[:,1,:],axis=1)
        shift=np.maximum(0,.00068-lower)
        poses[idx:,k,1]+=shift
        corrections.append(float(shift.max()))
        mins.append(float(lower.min()))
        counts.append(len(p))
    c.push('extrema',np.vstack(b.hu).astype('f'))
    c.meta.update(extremaCount=counts)
    return corrections

def mark_contacts(b,c,idx,poses):
    js=lambda k:json.loads((c.folder/(k+'.json')).read_text())
    events=js('approach')
    pairs=[]
    for hit in events:
        row=hit['row']
        t,i,j,E,x,y,z,v=row
        if i>=b.count or (j>=b.count):continue
        if E<.0000061:continue
        a=hit['info']['a']
        c.event(t,'wood_bed'if j==-1 else 'wood_touch',x,z,gain=E**.4/0.366,
             wood=i,other=j,energy=E,speed=v,direction=a['n'],local=a['arm'],
             slip=hit['info']['slide'])
        pairs.append([t,E,i])
    if pairs:
        t=max(pairs,key=lambda a:a[1])[0]
        c.cue(t,'落砧')
    print('taps',len(pairs),'strongest',np.round(sorted(pairs,key=lambda a:-a[1])[:5],6))
    # Keep the secondary impulses separate, with a receiver that follows
    # each billet instead of a single central point.
    turns=np.gradient(poses[idx:,:b.count,:3],axis=0)*c.fps
    curve=np.zeros(c.n)
    curve[idx:]=np.sqrt(np.sum(turns**2,axis=(1,2))/b.count)
    c.extra(rmsMotion=curve)
def make(seed):
    b=Billet(seed).generate()
    c,idx=setup(b)
    rec=release(b,c,idx,*PRODUCTION[seed])
    poses=evolve(b,c,idx)
    mark_contacts(b,c,idx,poses)
    correction=support(b,c,idx,poses)
    report=verify(b,c,idx,poses)
    assert report is not None and all(x['radius']<192 and x['gap']>.008 and x['min']>=-.0001 for x in report)
    c.meta.update(blockFrame=idx)
    c.push('rigid',poses[idx:,:b.count,:7].astype('f'))
    b.save(c)
    from timber_thread import strand_field
    strand_field(b,c,idx,poses)
    metrics=dict(support=correction,logs=report)
    from timber_fines import loose
    metrics['shavings']=loose(b,c,idx,poses,rec)
    c.finish(metrics)
if __name__=='__main__':
    for seed in map(int,sys.argv[1:]or [52,69]):make(seed)
