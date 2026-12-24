"""Generate pose scripts for a local make-cutscene film set. No execution of the optional bundle."""
import math,json
from pathlib import Path
def actor(file,frames,rig):
    # A standalone numeric pose script can be copied into anim/ with no absolute local paths.
    dense={i:{n:[round(v,5) for v in values] for n,values in f.items()} for i,f in enumerate(frames)}
    code='''"""KyronixStudiosVFX. Adapter for make-cutscene / make-anim by fwjelaa (FWJ STUDIOS)."""
POSES = '''+repr(dense)+'''

def build():
    if FPS != 60 or abs(FRAMES - max(POSES))>1:
        raise ValueError("Match the timeline duration and 60 FPS first")
    animation=ak.Anim(NAME,rig=RIG,length=FRAMES,fps=FPS,priority="Action4")
    for frame in range(FRAMES+1):
        p=POSES[min(frame,max(POSES))]
        animation.key(frame,{n:tuple(v) for n,v in p.items()},"linear")
    return animation
'''
    file.write_text(code,encoding="utf8")
def emit(out):
    scene=json.loads((out/'Timeline.json').read_text(encoding='utf8'))
    path=out/'Filmset'/'anim';path.mkdir(parents=True,exist_ok=True)
    for folder,role in [(out,'player'),(out/'Reaction','target')]:
        for rig,suffix in [('R15',''),('R6','_R6')]:
            src=folder/(rig+'.json')
            if src.is_file():
                actor(path/(role+suffix+'.py'),json.loads(src.read_text(encoding='utf8')),rig)
    def anchor(v):
        x,y,z=[a+b for a,b in zip(v,scene['origin'])]
        return [z,y,-x]
    keys=[]
    for i,(t,label,a,b,l,r,c,d,m,s) in enumerate(scene['shots']):
        last=i+1==len(scene['shots'])
        end=scene['duration'] if last else scene['shots'][i+1][0]
        first=round(t*60);stop=round(end*60)+int(last)
        for f in range(first,stop):
            q=min(1,max(0,(f/60-t)/(end-t)))
            if label!='Chase':q*=1.7-.7*q
            def mix(a,b):return [round(x+(y-x)*q,6) for x,y in zip(a,b)]
            fov=math.degrees(2*math.atan(18/(l+(m-l)*q)*9/16))
            keys.append([f/60,anchor(mix(a,c)),anchor(mix(b,d)),fov,r+(s-r)*q,'constant' if f==stop-1 else 'linear'])
    (path/'camera.py').write_text('"""Local -Z blocking. FWJ STUDIOS filmset bridge."""\nKEYS = '+repr(keys)+'\n\ndef build(cam):\n    for k in KEYS:\n        cam.key(*k)\n',encoding='utf8')
    (path.parent/'Read me.md').write_text("""# Film set bridge

Optional adapter for make-cutscene and make-anim by fwjelaa (FWJ STUDIOS). Use a new approved beat sheet at 60 fps for this duration, actor facing -Z at the origin. Copy the pose and camera scripts into its anim folder after capturing your rigs and stage. Use the R15 master and R6 override for the player. Target scripts are separate role studies where applicable. Match the cast and scene type to supported roles. An R6-only export needs a master for the connected workflow.

Check framing and contacts on the actual rigs. The animation sources carry blocking. CinematicKit supplies the separate VFX playback. When driving it from an existing Director, use Cinema.bindClock with stageTrack.TimePosition and call stop on cleanup. Never run both cameras. This folder contains no Studio credentials, installer or uploader.
""",encoding='utf8')
