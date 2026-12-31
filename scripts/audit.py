"""Offline Live2D checks. Does not render or edit a model."""
import argparse, csv, json, math, html, os
from pathlib import Path

def require(ok, msg):
    if not ok:
        raise ValueError(msg)

def read(p):
    return json.loads(p.read_text(encoding="utf-8-sig"))

def model(a):
    root=a.file.resolve().parent
    refs=read(a.file)['FileReferences']
    def check(name):
        p=root
        for part in Path(name.replace(chr(92), '/')).parts:
            require(part!='..' and part in {f.name for f in p.iterdir()}, 'Missing or incorrect case: '+name)
            p=p/part
        require(root in p.resolve().parents and p.is_file() and p.stat().st_size, 'Invalid: '+name)
        if name.endswith('.json'):
            return read(p)
    check(refs['Moc'])
    require(refs['Textures'],'No textures')
    for name in refs['Textures']: check(name)
    for k in ('Physics','DisplayInfo','Pose','UserData'):
        if refs.get(k): check(refs[k])
    for e in refs.get('Expressions',[]): check(e['File'])
    n=0
    for group in refs.get('Motions',{}).values():
        for m in group:
            check(m['File'])
            if m.get('Sound'): check(m['Sound'])
            n+=1
    print('textures',len(refs['Textures']),'motion entries',n)
    if a.vts:
        config=read(a.vts)
        links=config.get('FileReferences',{})
        for field in ('Model','Icon','IdleAnimation','IdleAnimationWhenTrackingLost'):
            if links.get(field): check(links[field])
        if links.get('Model'):
            require((root/links['Model'].replace(chr(92),'/')).resolve()==a.file.resolve(),'VTS model mismatch')
        keys=config['Hotkeys']
        seen={}
        for k in keys:
            if k.get('File') and k.get('Action') in ('TriggerAnimation','ToggleExpression'):
                check(k['File'])
            t=k.get('Triggers') or {}
            chord=tuple(sorted(str(t[s]) for s in ('Trigger1','Trigger2','Trigger3') if t.get(s) not in ('','None',None)))
            if not k.get('IsActive',True): print('disabled',k['Name'])
            elif not chord: print('no keyboard binding',k['Name'],'screen',t.get('ScreenButton'))
            elif chord in seen: print('duplicate',chord,seen[chord],k['Name'])
            else: seen[chord]=k['Name']
        print('hotkeys',len(keys),'unique active keyboard combinations',len(seen))

def widths(a):
    groups={}
    global_ids={}
    with a.file.open(encoding='utf-8-sig',newline='') as f:
        for r in csv.DictReader(f):
            g=groups.setdefault(r['gesture'],[])
            require(int(r['local_frame'])==len(g)+1,'Frame gap '+r['gesture'])
            global_ids.setdefault(r['gesture'],[]).append(r.get('frame','?'))
            g.append([float(r[x]) for x in a.cols])
    require(groups,'Empty CSV')
    failed=False
    for name,g in groups.items():
        for i,col in enumerate(a.cols):
            b=(a.base or g[0])[i]
            require(all(math.isfinite(x) and x>0 for x in [b]+[v[i] for v in g]),'Invalid width')
            seq=[100*(v[i]/b-1) for v in g]
            worst=max(seq,key=abs)
            hits=[j for j,x in enumerate(seq) if abs(x)==abs(worst)]
            print(name,col,'frame',hits[0]+1,'global',global_ids[name][hits[0]],'ties',len(hits),'%+.6f%%'%worst)
            if a.limit is not None and abs(worst)>a.limit: failed=True
    print('frames',sum(map(len,groups.values())))
    require(not failed,'Deviation above project limit')

def frames(a):
    import struct
    from urllib.parse import quote
    require(a.count>0 and not a.out.exists(),'Specify a positive count and a new output path')
    size=None
    cols=[]
    for d in a.dirs:
        files={p.name:p for p in d.glob('*.png')}
        require(set(files)=={'%03d.png'%i for i in range(1,a.count+1)},'Wrong filenames/count: '+str(d))
        urls=[]
        for i in range(1,a.count+1):
            p=files['%03d.png'%i]
            with p.open('rb') as f: h=f.read(24)
            require(h[:8]==bytes.fromhex('89504e470d0a1a0a') and len(h)==24,'Bad PNG header '+str(p))
            wh=struct.unpack('>II',h[16:])
            size=size or wh
            require(wh==size,'Dimension mismatch '+str(p))
            urls.append(quote(Path(os.path.relpath(p,a.out.parent)).as_posix()))
        cols.append(urls)
    a.out.write_text("""<!doctype html><meta charset="utf-8"><title>Live2D</title>
<style>body{background:#132031;color:white;font:18px system-ui}img{width:33.33%}input{width:65%}</style>
<p>Baseline / Reference / Result &nbsp; Use the left and right arrow keys to step through frames.</p><input type=range min=1 value=1><output></output><div><img><img><img></div>
<script>const data="""+json.dumps(cols)+""", s=document.querySelector('input');
s.max=data[0].length;
function draw(){document.querySelector('output').textContent=s.value+' / '+s.max;
document.querySelectorAll('img').forEach((im,i)=>im.src=data[i][s.value-1])}
s.oninput=draw;onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();s.value=+s.value+(e.key==='ArrowLeft'?-1:1);draw()}};draw()</script>""",encoding='utf-8')
    print(a.count,size,a.out)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(required=True)
    for fn in (model,widths,frames):
        q=sub.add_parser(fn.__name__)
        q.set_defaults(run=fn)
        if fn!=frames: q.add_argument('file',type=Path)
        if fn==model: q.add_argument('--vts',type=Path)
        if fn==widths:
            q.add_argument('cols',nargs=2)
            q.add_argument('--base',nargs=2,type=float)
            q.add_argument('--limit',type=float)
        if fn==frames:
            q.add_argument('dirs',nargs=3,type=Path)
            q.add_argument('--count',type=int,required=True)
            q.add_argument('--out',type=Path,required=True)
    a=p.parse_args()
    try: a.run(a)
    except (ValueError,KeyError,OSError,TypeError) as err: p.error(str(err))
