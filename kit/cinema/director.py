"""Offline cinematic compiler. No keys, publication or connections to Studio."""
from pathlib import Path
import json,math,re,sys,subprocess,shutil,os
from xml.etree import ElementTree as ET
HERE=Path(__file__).resolve().parent
sys.path[:0]=[str(HERE),str(HERE.parent/'production')]
import compiler,vault,motion,hellwake
from hellwake import sample
from motion import STYLES,GESTURES
RECIPES={
 'ash-cathedral':('Hellwake','hellwake','demonic','ultimate'),
 'rift-lance':('Rift Lance','lunge','assassin','finisher'),
 'varco':('Varco','summon','demonic','domain'),
 'judgement-rain':('Sky Daggers','cast','divine','ultimate'),
 'eclipse-awakening':('Midnight Hand Vortex','awaken','berserker','awakening'),
 'abyssal-monarch':('Storm Serpent','rise','arrogant','bossintro')}
KINDS='cutscene ultimate awakening finisher intro bossintro summon domain story'.split()
def read(path):return json.loads(Path(path).read_text(encoding='utf-8-sig'))
def save(path,v):path.write_text(json.dumps(v,ensure_ascii=False,indent=2,allow_nan=False,default=float),encoding='utf8')
def check(ok,why):
    if not ok:raise ValueError(why)
def install(sub):
    cmd=sub('cinema')
    cmd.add_argument('--recipe',choices=list(RECIPES),default='ash-cathedral')
    cmd.add_argument('--brief',type=Path)
    cmd.add_argument('--vault')
    cmd.add_argument('--rig',choices=['R6','R15','both'],default='both')
    cmd.add_argument('--profile',choices=list(compiler.PROFILES),default='high')
    cmd.add_argument('--video',type=Path)
    cmd.add_argument('--preview',action='store_true',help='Generate the editable Ash Cathedral Blender demo and soundtrack')
    cmd.add_argument('--blender')
    cmd.add_argument('--plan',action='store_true')
    cmd=sub('animation')
    cmd.add_argument('move',choices=[*GESTURES,'hellwake','warcry'])
    cmd.add_argument('--rig',choices=['R6','R15','both'],default='both')
    cmd.add_argument('--style',choices=list(STYLES),default='disciplined')
    cmd.add_argument('--duration',type=float,default=3.)
def reset(out):
    out=out.resolve()
    check(not out.exists(),'Use a fresh output folder')
    out.mkdir(parents=True)
    return out
def imported(out):
    # Xyzin toolchain is isolated since its modules use global names, e.g. library.py.
    folder=HERE/'xyzin'
    os.environ['R6_WORK']=str(out)
    os.environ['MPLCONFIGDIR']=str(out/'PlotCache')
    sys.path[:0]=[str(folder/k) for k in ['gen','critic','ref']]+[str(folder)]
    import charge_cry as cry,rbx_export as rb,critic_tools as ct
    fr=cry.B.frames(cry.NAME)
    error=rb.check(fr)
    check(max(error)<1e-5,'R6 FK round trip failed')
    data=rb.rbxmx(fr,'Warcry',markers={'Yell':cry.YELL_F,'Charge':cry.CHARGE_F})
    (out/'R6.rbxmx').write_text(data,encoding='utf8')
    save(out/'R6check.json',dict(roundTrip=error,speed=ct.metrics(fr,cry.YELL_F)[0]['peak_deg_per_frame'],clipping=ct.clipping(fr)))
    return len(fr),cry.YELL_F,cry.CHARGE_F
def rigs(what):return ['R6','R15'] if what=='both' else [what]
def animation(a):
    d=a.duration;move=a.move
    check(.5<=d<=30,'Duration must be 0.5 to 30 seconds')
    out=reset(a.out)
    markers={'Impact':d*.6}
    targets=rigs(a.rig)
    if move=='warcry':
        n,y,c=imported(out)
        targets=[r for r in targets if r!='R6']
        d=(n-1)/60;move='summon';markers={'Yell':y/60,'Charge':c/60}
        if a.rig=='R15':
            # Include the timing source for review alongside the adapted clip.
            (out/'R6.rbxmx').rename(out/'TimingReference.rbxmx')
    if move=='hellwake':d=10;markers={'Release':5.25,'Contact':6.25}
    controls=motion.rows(move,d,next(iter(markers.values())))
    save(out/'Controls.json',controls)
    save(out/'MotionCheck.json',{rig:motion.generate(out,'Take',rig,controls,a.style,markers,{}) for rig in targets})
def vector(v):return [v[0],v[2],-v[1]]
def camera_rows(shots):
    rows=[]
    for t,n,a,b,l,r,c,d,m,s in shots:
        rows.append([t,n,vector(a),vector(b),l,r,vector(c),vector(d),m,s])
    return rows
def standard(d,hit):
    return camera_rows([(0,'Establish',(6,-12,5),(0,0,3),35,-3,(4,-9,4),(0,0,3),41,0),
      (hit*.65,'Load',(-4,-7,2),(0,0,3.2),28,8,(-2,-8,1),(0,0,3),31,4),
      (hit,'Release',(-9,-15,5),(4,0,4),26,4,(-6,-21,6),(4,0,3),29,0),
      (hit+(d-hit)*.63,'Return',(-9,-6,5),(0,0,3),33,1,(-9,-1,5),(0,0,3),29,0)])
def validate_rows(rows,n,end,what):
    check(len(rows)>=2 and rows[0][0]==0 and abs(rows[-1][0]-end)<1e-5,what+' needs first and last keys')
    last=-1
    for row in rows:
        check(len(row)==n and all(math.isfinite(x) for x in row) and row[0]>last,what+' invalid row')
        last=row[0]
def compile_scene(cfg,src):
    name=cfg['id'];check(re.fullmatch('[a-zA-Z][a-zA-Z0-9_]{0,42}',name),'Bad scene ID')
    check(cfg['kind'] in KINDS,'Unknown kind')
    warp=cfg.get('warp',[[0,0],[src['duration'],src['duration']]])
    d=warp[-1][0]
    check(.5<=d<=30,'Scene duration out of range')
    validate_rows(warp,2,d,'warp')
    inverse=[[v,k] for k,v in warp];validate_rows(inverse,2,src['duration'],'source time')
    marks={k:round(sample(inverse,t,False)[0],6) for k,t in src['markers'].items()}
    hit=sample(inverse,src['hit'],False)[0]
    check(0<hit<d,'Release must fall inside scene')
    shots=cfg.get('shots') or standard(d,hit)
    check(shots[0][0]==0,'Missing opening shot')
    last=-1
    for t,label,a,b,l,r,c,e,m,s in shots:
        check(last<t<d and 10<=l<=150 and 10<=m<=150 and all(len(v)==3 and all(map(math.isfinite,v)) for v in (a,b,c,e)) and a!=b and c!=e,'Bad camera key')
        last=t
    controls=cfg.get('poses') or motion.rows(cfg['move'],d,hit)
    validate_rows(controls,11,d,'poses')
    events=sorted(cfg.get('events',[]),key=lambda e:e[0])
    for t,typ,value in events:
        check(0<=t<d and typ in ('sound','line','impact','cue') and isinstance(value,str),'Bad event')
    return dict(id=name,kind=cfg['kind'],duration=d,warp=warp,markers=marks,release=hit,events=events,shots=shots,
        skipAfter=cfg.get('skipAfter',None if cfg['kind']=='awakening' and d<=10.5 else .65),
        origin=cfg.get('origin',[0,0,0]),target=cfg.get('target'),style=cfg['style'],motion=cfg['move']),controls
def lua(scene):
    raw=json.dumps(scene,separators=(',',':'),allow_nan=False)
    sep='='
    while ']'+sep+']' in raw:sep+='='
    return 'return game:GetService("HttpService"):JSONDecode(['+sep+'['+raw+']'+sep+'])\n'
def combine(out,spec,scene):
    compiler.package(spec,out)
    path=out/(spec['name']+'.rbxmx')
    xml=ET.parse(path)
    root=xml.getroot().find('Item')
    root.find('Properties/string').text=scene['id']
    for n,code in {'SceneData':lua(scene),'Cinema':(HERE.parent/'runtime/Cinema.luau').read_text(encoding='utf8')}.items():
        (out/'Modules'/(n+'.luau')).write_text(code,encoding='utf8')
        item=ET.SubElement(root,'Item',{'class':'ModuleScript','referent':'RBX'+n})
        props=ET.SubElement(item,'Properties')
        ET.SubElement(props,'string',name='Name').text=n
        ET.SubElement(props,'ProtectedString',name='Source').text=code
    xml.write(path,encoding='utf-8',xml_declaration=True)
    path.rename(out/'CinematicKit.rbxmx')
def run(a):
    if a.action=='animation':return animation(a)
    root=vault.location(a.vault)
    effect,move,style,kind=RECIPES[a.recipe]
    cfg=dict(id=a.recipe.title().replace('-',''),effect=effect,move=move,kind=kind,style=style)
    if a.recipe=='ash-cathedral':
        cfg.update(warp=hellwake.WARP,shots=camera_rows(hellwake.SHOTS),origin=[13,0,0],target=[27,4.5,0],
          events=[[2.2,'sound','Lift'],[4.9,'sound','Crush'],[5.25,'sound','Launch'],[6.25,'impact','Contact'],[6.25,'sound','Contact'],[8.5,'cue','Embers']])
    template=json.loads(json.dumps(cfg))
    if a.brief:cfg=read(a.brief)
    if a.preview:
        check(a.recipe=='ash-cathedral' and cfg==template and not a.plan,'Preview requires the original Ash Cathedral recipe without --plan')
    effect=cfg['effect']
    check(Path(effect).name==effect and effect not in ('.','..') and '/' not in effect and chr(92) not in effect,'Use an original effect title')
    folder=(root/'Roblox Files/KyronixStudiosVFX Originals'/effect).resolve()
    check(folder.is_relative_to(root.resolve()),'Effect outside vault')
    src=read(folder/'source.json')
    scene,controls=compile_scene(cfg,src)
    out=reset(a.out)
    scene['profile']=a.profile
    save(out/'Brief.json',cfg);save(out/'Timeline.json',scene);save(out/'Controls.json',controls)
    if a.video:
        import analysis
        ref=analysis.scan(a.video,out/'Study',{'rate':15})
        save(out/'Study'/'EditReview.json',{'potentialCutsOrFlashes':ref['cutOrFlashCandidates'],'motionPeaks':ref['peakTimes'],'authoredCuts':[x[0] for x in scene['shots']]})
    if a.plan:return
    spec,budget=compiler.compile_spec(src,a.profile,casts=1)
    report={'profile':a.profile,'effect':effect,'vfx':budget,'actors':{},'Studio':'unverified'}
    if budget["warnings"] and a.profile in ("mobile","low_mobile"):
        from budget import fit
        _,adjusted,after,edits=fit(src,a.profile,casts=1,initial=(spec,budget))
        if len(after["warnings"]) < len(budget["warnings"]):
            spec=adjusted
            report.update(vfx=after,decorativeFit=edits)
    for rig in rigs(a.rig):
        report['actors'][rig]=motion.generate(out,scene['id'],rig,controls,scene['style'],scene['markers'],cfg.get('lengths',{}),cfg.get('grips'))
        if cfg.get('reaction') or scene['kind'] in ('ultimate','finisher'):
            rec=out/'Reaction';rec.mkdir(exist_ok=True)
            t=scene['markers'].get('Contact',scene['release']);d=scene['duration']
            poses=[[0,*motion.REST],[t,*motion.REST],[t+(d-t)*.08,*motion.RECOIL],[t+(d-t)*.42,*motion.KNEEL],[d,*motion.REST]]
            report['actors']['Target'+rig]=motion.generate(rec,'Reaction',rig,poses,'disciplined',{'Contact':t},{})
    import bridge
    bridge.emit(out)
    combine(out,spec,scene)
    for asset in ['Meshes.glb','manifest.json']:
        if (folder/asset).is_file():shutil.copyfile(folder/asset,out/asset)
    save(out/'Report.json',report)
    if a.preview:
        from score import compose
        compose(out/'Score.wav')
        (out/'frames').mkdir()
        subprocess.run([a.blender or os.getenv('BLENDER_EXE','blender'),'-b','--factory-startup','--disable-autoexec',str(folder/'Hellwake.blend'),'--python-exit-code','1','--python',str(HERE/'film.py'),'--',str(out),'1280','6','save'],check=True)
    print(scene['id'],effect,scene['duration'],'s',report['vfx']['warnings'])
