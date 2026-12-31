"""Measured generalized displacements, seam histories and original mold."""
from clutch_run import *
import mould
from scipy.ndimage import maximum_filter1d,label

PRESETS={
    'Q1':'EDGE=8 LAYOUT=4 LIFT=13.22 GRIP=.731 TEAR=.744 FRICTION=.666 DIE=32.1 TIP=17.8 TAPER=.825 OX=1.93 HYST=.86 BOUNCE=1.48 STRENGTH=.771 PIN=.812 VISC=2.14',
    'Q2':'EDGE=8 LAYOUT=1 LIFT=9.67 GRIP=.862 TEAR=.812 FRICTION=.812 DIE=35.8 TIP=16.12 TAPER=1.247 OX=5.81 OZ=-3.51 HYST=.92 BOUNCE=1.43 STRENGTH=.832 PIN=.92 VISC=2.21',
    'Q3':'EDGE=8 LAYOUT=15 LIFT=11.67 GRIP=.74 TEAR=.822 FRICTION=.655 DIE=28.2 TIP=13.2 TAPER=.646 OX=5.43 OZ=-1.76 HYST=2.128 BOUNCE=1.48 STRENGTH=.759 PIN=.64 VISC=2.29',
    'Q4':'EDGE=8 LAYOUT=2 LIFT=8.43 GRIP=.841 TEAR=.78 FRICTION=.698 DIE=31.24 TIP=13.23 TAPER=.875 OX=2.32 OZ=-2.67 HYST=.635 BOUNCE=1.58 STRENGTH=.714 PIN=.78 VISC=2.13',
    'P1':'EDGE=8 LAYOUT=4 LIFT=6.48 GRIP=.82 TEAR=.845 FRICTION=.762 DIE=31.32 TIP=6.2 TAPER=.868 OX=3.18 OZ=-5.14 HYST=2.137 BOUNCE=1.57 VISC=2.43',
    'P2':'EDGE=8 LAYOUT=1 LIFT=6.29 GRIP=.838 TEAR=.92 FRICTION=.7 DIE=30.73 TIP=5.749 TAPER=1.216 OX=4.97 OZ=-3.732 HYST=2.48 BOUNCE=1.69 VISC=2.536',
    'P3':'EDGE=8 LAYOUT=14 LIFT=5.92 GRIP=.75 TEAR=.824 FRICTION=.694 DIE=26.92 TIP=3.2 TAPER=1.523 OX=8.54 OZ=5.43 HYST=2.98 BOUNCE=1.53 VISC=2.312',
    'P4':'EDGE=8 LAYOUT=9 LIFT=5.475 GRIP=.863 TEAR=.85 FRICTION=.734 DIE=30.13 TIP=7.36 TAPER=1.46 OX=5.48 OZ=5.356 HYST=2.51 BOUNCE=1.65 VISC=2.34',
    'N1':'EDGE=8 LAYOUT=4 LIFT=8.62 GRIP=.87 TEAR=.775 FRICTION=.746 DIE=29.82 TIP=11.52 TAPER=1.02 OX=1.36',
    'N2':'EDGE=8 LAYOUT=1 LIFT=6.47 GRIP=.816 TEAR=.898 FRICTION=.684 DIE=31.17 TIP=8.12 TAPER=1.14 OX=2.53 OZ=-2.753',
    'N3':'EDGE=8 LAYOUT=14 LIFT=8.61 GRIP=.844 TEAR=.94 FRICTION=.719 DIE=34.22 TIP=8.51 TAPER=1.363 OX=-4.23 OZ=4.43',
    'N4':'EDGE=8 LAYOUT=6 LIFT=6.49 GRIP=.904 TEAR=.934 FRICTION=.713 DIE=29.79 TIP=10.3 TAPER=1.34 OX=-3.211 OZ=-10.47',
    'M1':'EDGE=8 LAYOUT=4 LIFT=14.26 GRIP=.744 TEAR=.754 FRICTION=.657 DIE=27.1 OX=6.4',
    'M2':'EDGE=8 LAYOUT=1 LIFT=13.82 GRIP=.864 TEAR=.933 FRICTION=.723 DIE=32.7 OX=1.86',
    'M3':'EDGE=8 LAYOUT=15 LIFT=10.13 GRIP=.798 TEAR=.732 FRICTION=.622 DIE=21.6 OX=10.36 OZ=-5.52',
    'M4':'EDGE=8 LAYOUT=1 LIFT=12.49 GRIP=.81 TEAR=.724 FRICTION=.682 DIE=28.1 OX=12.31 OZ=4.31',
    'K1':'EDGE=8 LAYOUT=4 LIFT=53 GRIP=.744 TEAR=.754 FRICTION=.728 DIE=39.7 OX=3',
    'K2':'EDGE=8 LAYOUT=14 LIFT=52 GRIP=.784 TEAR=.81 FRICTION=.754',
    'K3':'EDGE=8 LAYOUT=15 LIFT=57 GRIP=.808 TEAR=.789 FRICTION=.83',
    'K4':'EDGE=8 LAYOUT=10 LIFT=55 GRIP=1.194 TEAR=.877 FRICTION=1.311',
    'J1':'EDGE=8 LAYOUT=10 LIFT=59 GRIP=.831 TEAR=.84 FRICTION=.742',
    'J2':'EDGE=8 LAYOUT=2 LIFT=52 TEAR=.88 FRICTION=.97',
    'J3':'EDGE=8 LAYOUT=1 LIFT=52 GRIP=.753 TEAR=.838 FRICTION=.717 DIE=41.25 OX=12.213',
    'H1':'EDGE=8 LAYOUT=1 LIFT=55 FRICTION=1.1',
    'H2':'LIFT=46 TEAR=.883 GRIP=.76 FRICTION=.721',
    'H3':'LIFT=49 EDGE=8 LAYOUT=2 TEAR=.864',
    'H4':'EDGE=8 LAYOUT=1 LIFT=50 GRIP=.864 TEAR=.933 FRICTION=.873',
    'H5':'EDGE=8 LAYOUT=1 LIFT=48 GRIP=.75 TEAR=.81 FRICTION=.716 MOULD=187',
    'I3':'LIFT=49 EDGE=8 LAYOUT=2 TEAR=.864',
    'I4':'EDGE=8 LAYOUT=1 LIFT=50 GRIP=.864 TEAR=.933 FRICTION=.873 OX=0 DIE=55.7',
    'I6':'LIFT=49 EDGE=8 LAYOUT=5 TEAR=.782 GRIP=.714 FRICTION=.691',
    'I7':'LIFT=54 EDGE=8 LAYOUT=1 GRIP=.82 TEAR=.815 FRICTION=.68',
}

def job(seed,tag):
    opts='HYST=0 OX=0 OZ=0 TAPER=0 TIP=12.73 SUB=2860 PHYSICAL=1 VISC=1.86 BOUNCE=1.26 AIR=.000156 DRAG=.00013 TWIST=.00051 '+PRESETS.get(tag,'')
    if tag[0]>='I':opts+=' FPS=960 SUB=1430'
    for pair in opts.split():
        k,x=pair.split('=')
        os.environ[k]=x
    return plan(seed)

def pigmentation(c):
    # Repeated primary colours at the ends of long rows and occasional
    # pale pieces. The same resin and parting marks follow both halves.
    palette=[0,1,2,3,4,5,6,7]
    a=[2,0,1,2,5,3,0,6,4,1,2,0,3]
    b=[3,6,4,1,2,0,1,5,2,0,5,3,6]
    tones=[]
    for j,l,x,z,angle in c.rows:
        if c.tower:value=(a,b,[1,3,0,5,4,2,5,1,0,4,1],[5,2,7,0,1,5,3,4,6,2,0])[l][j]
        else:value=a[j] if not j%2 else b[j]
        tones.append(palette[value])
    return np.array(tones)

def short_span(c,records,speed):
    # Preserve irreversible short pops as a whole on hold-to-crush.
    k=round(c.fps*.046)
    moving=maximum_filter1d(speed,k*2+1)>.731
    segments,n=label(moving)
    for j in range(1,n+1):
        first,last=c.t[np.flatnonzero(segments==j)[[0,-1]]]
        if first>c.bottom:continue
        c.free.append([float(first),float(min(last,c.bottom,first+.192))])

def export(c,tag,models):
    a,b=results(c,tag)
    assert len(a)==c.n,(tag,len(a),c.n)
    assert np.max(abs(c.gap-a[:,0]))<1.e-6
    impact=np.fromfile(name(c,tag).with_suffix('.hits'),'d').reshape(-1,13)
    assert np.isfinite(b).all()
    count=b.shape[1]
    c.F=np.maximum(a[:,1],0.)
    c.work=np.cumsum(-np.diff(c.gap,prepend=c.top)*c.F*.001)
    c.meta.update(model='assembly',height=c.h,die=c.die,tower=c.tower,
                  punch=tag[0]>='M',slope=env('TAPER',0.),nose=env('TIP',12.73),sampleHz=c.fps,half=count,colors=pigmentation(c).tolist(),tag=tag)
    m=b[:,::2,11]
    # Keep the continuous quaternion lift of SO(3).
    mould.package(c,models)
    groups=[]
    for i,(j,l,x,z,theta) in enumerate(c.rows):
        indices=[i*2,i*2+1]
        related=impact[(impact[:,1]==4)&np.isin(impact[:,2],indices)]
        last=np.max(related[:,0]) if len(related) else 0.
        groups.append([int(c.rng.integers(0,len(models)//2)),j,l,round(last,6),round(c.u(.052,.978),4)])
    c.meta['blocks']=groups
    c.meta['rows']=c.nrow
    from clutch_drop import secondary
    from clutch_return import unload
    transfer=unload(c,tag,b) if tag in ('I4','K1') else {}
    c.templates=models
    b,impact=secondary(c,tag,a,b,impact)
    from loose import tower
    c.meta['detached']=tower(c,b)
    c.push('centre',np.rint(b[:,:,:3]*2000).astype('<i4'),True)
    c.push('rotation',b[:,:,3:7],True,1/32766)
    c.push('strain',b[:,:,7:11],True,1/6000.)
    c.push('peel',m,True,1/32760.)
    c.push('active',b[:,:,12].astype('u1'),True)
    from blocks_spall import debris
    debris(c,a,b,impact)
    speeds=np.linalg.norm(b[:,:,15:18],axis=2)
    short_span(c,impact,speeds.max(1))
    def cue(condition,text):
        if np.any(condition):c.cue(c.t[np.argmax(condition)],text)
    cue(np.max(b[:,:,10],axis=1)>.032,'凸点压扁')
    cue(np.max(b[:,:,9],axis=1)>.318,'侧壁折起')
    cue(a[:,6]>.5,'接缝撕开')
    cue(a[:,6]>=max(4,np.round(a[-1,6]*.731)),'挤出断块')
    c.cue(c.bottom,'压实');c.cue(c.release,'回升')
    peak=int(np.argmax(c.F))
    alive=b[-1,:,12]>.5
    energy=.00117658*.5*(speeds**2+39.*np.sum(b[:,:,18:]**2,axis=2))
    stats=dict(specimen=c.key,massG=round(count*1.17658,5),tag=tag,unit='mm, g, ms, N',
               facets=sum(models[2*f[0]+side][3].shape[0] for f in groups for side in range(2)),
               blocks=len(groups),halfOnTable=int(alive.sum()),torn=int(a[-1,6]),
               peakN=c.F[peak],peakSeconds=c.t[peak],wallPlasticMm=float(b[:,:,9].max()),
               capPlasticMm=float(b[:,:,10].max()),kineticPeakJ=energy.sum(1).max(),
               permanentWorkJ=a[-1,4]*.001,workJ=c.work[-1],maxSignedOverlap=a[-1,7],maxToolContactDepth=a[-1,8],
               endMaxMmPerSecond=1000*speeds[-1,alive].max(),peakMS=speeds.max(),
               registry={t:int(n) for n,t in zip(np.bincount(impact[:,1].astype('i'),minlength=6),
                       ('shell','table','shoe','pin','release','seam'))})
    (c.folder/'assembly.json').write_text(json.dumps(dict(tag=tag,colors=c.meta['colors'],cues=c.cues,detached=c.meta['detached']),ensure_ascii=False))
    stats.update(transfer)
    print(stats)
    c.finish(stats)
if __name__=='__main__':
    for key in sys.argv[1:]:
        doit=key.startswith('+')
        tag=key.strip('+')[:-2]
        c=job(int(key[-2:]),tag)
        if doit:run(c,tag)
        export(c,tag,mould.templates())
