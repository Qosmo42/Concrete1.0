"""Append only the VFX hierarchy to a delivery copy of a Blender filmset.
Usage: blender -b --disable-autoexec Set.blend -P layer.py -- Effect.blend Timeline.json Composite.blend
"""
import bpy,sys,json,math
from mathutils import Vector,Matrix
from pathlib import Path
if not bpy.app.background:raise RuntimeError("Use background Blender on a saved film set")
src,manifest,dest=map(lambda p:Path(p).resolve(),sys.argv[sys.argv.index('--')+1:])
if dest.exists() or not bpy.data.filepath:raise ValueError("Start with a saved set and new delivery path")
data=json.loads(manifest.read_text(encoding='utf8'))
scene=bpy.context.scene
fps=scene.render.fps/scene.render.fps_base
offset=scene.frame_start
if scene.frame_end-offset+1 < math.ceil(data['duration']*fps):raise ValueError("Film set is shorter than this scene")
before=set(bpy.data.actions)
with bpy.data.libraries.load(str(src),link=False) as (a,b):
    if len(a.scenes)!=1:raise ValueError("Select a single-scene production VFX source")
    b.scenes=a.scenes[:]
donor=b.scenes[0]
original=donor.render.fps/donor.render.fps_base
def convert(f):
    t=(f-1)/original
    for (s0,v0),(s1,v1) in zip(data['warp'],data['warp'][1:]):
        if t<=v1:return offset+fps*(s0+(t-v0)/(v1-v0)*(s1-s0))
    return offset+fps*(data['duration']+t-data['warp'][-1][1])
for action in set(bpy.data.actions)-before:
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    for p in curve.keyframe_points:
                        p.co.x=convert(p.co.x)
                        if p.interpolation!='CONSTANT':p.interpolation='LINEAR'
                    curve.update()
folder=bpy.data.collections.new('VFX • '+data['id']);scene.collection.children.link(folder)
holder=bpy.data.objects.new('FX Origin',None);folder.objects.link(holder)
# The FWJ film set points down Blender -Y. The VFX kit aims down +X.
x,y,z=data['origin'];holder.location=(-z,-x,y);holder.rotation_euler.z=-math.pi/2
anchors=[o for o in donor.objects if o.type=='EMPTY' and o.name.startswith('Anchor_') and not o.parent]
if not anchors:raise ValueError("Missing authored anchor hierarchy")
for a in anchors:
    for o in [a,*a.children_recursive]:
        if o.type in {'MESH','CURVE','LIGHT','EMPTY'}:folder.objects.link(o)
    a.parent=holder
bpy.data.scenes.remove(donor)
print('Imported',len(folder.objects),'objects. Active camera',scene.camera)
bpy.ops.wm.save_as_mainfile(filepath=str(dest),compress=True,copy=True)
