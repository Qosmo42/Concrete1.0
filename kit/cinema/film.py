"""Render a fresh delivery copy of the paired Hellwake scene in background Blender."""
import sys,math,random,bpy,json
from pathlib import Path
from mathutils import Vector as V,Quaternion as Q,Euler
from math import sin,cos,pi,radians as rad
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).parent))
from hellwake import WARP,POSES,SHOTS,camera,sample
assert bpy.app.background
args=sys.argv[sys.argv.index('--')+1:]
out=Path(args[0]);out.mkdir(exist_ok=True,parents=True)
S=bpy.context.scene
fps=24
rng=random.Random(917)
def key(o,k,f):o.keyframe_insert(data_path=k,frame=f)
# Retime all baked materials, lights, transforms and visibility together.
for action in bpy.data.actions:
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    for p in curve.keyframe_points:
                        p.co.x=1+fps*sample([(y,x) for x,y in WARP],(p.co.x-1)/S.render.fps,False)[0]
                        if p.interpolation!='CONSTANT':p.interpolation='LINEAR'
                    curve.update()
for marker in list(S.timeline_markers):S.timeline_markers.remove(marker)
for t,label,*_ in SHOTS:S.timeline_markers.new(label,frame=1+round(t*fps))
for name in ('Review floor','Softbox','Gameplay'):bpy.data.objects[name].hide_render=True
S.render.fps=fps;S.frame_start=1;S.frame_end=10*fps
S.render.resolution_x=int(args[1]);S.render.resolution_y=round(int(args[1])*9/16);S.render.resolution_percentage=100
S.render.image_settings.file_format='PNG';S.render.image_settings.color_mode='RGB'
S.render.use_persistent_data=True;S.render.use_overwrite=False
S.cycles.samples=int(args[2]);S.cycles.max_bounces=2;S.cycles.use_denoising=True
S.cycles.use_adaptive_sampling=True
try:
    pref=bpy.context.preferences.addons['cycles'].preferences
    pref.compute_device_type='OPTIX';pref.get_devices()
    if any(d.type=='OPTIX' for d in pref.devices):
        for d in pref.devices:d.use=d.type=='OPTIX'
        S.cycles.device='GPU'
except Exception:pass
S.view_settings.view_transform='AgX';S.view_settings.look='AgX - Medium High Contrast';S.view_settings.exposure=.35
S.world.node_tree.nodes.get('Background').inputs[0].default_value=(.018,.025,.063,1)
glare=S.compositing_node_group.nodes.get('Glare')
if glare.inputs.get('Strength'):glare.inputs['Strength'].default_value=.62
def mat(name,c,metal=.2,rough=.34,e=0):
    m=bpy.data.materials.new(name);m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*c,1)
    bs.inputs['Metallic'].default_value=metal;bs.inputs['Roughness'].default_value=rough
    if e:
        bs.inputs['Emission Color'].default_value=(*c,1);bs.inputs['Emission Strength'].default_value=e
    return m
black=mat('Night steel',(.017,.021,.047),.62)
iron=mat('Blued steel',(.071,.081,.15),.72)
gold=mat('Burnished bronze',(.55,.218,.055),.78,.25)
cloth=mat('Oxblood',(.28,.003,.013),0,.6)
red=mat('Cinder',(1,.009,.006),.1,.32,6)
orange=mat('Amber',(1,.14,.017),.1,.32,10)
white=mat('Gaze',(1,.36,.14),.1,.32,34)
stone=mat('Basalt',(.048,.046,.081),.28,.29)
ash=mat('Slag',(.023,.016,.033),.2,.6)
indigo=mat('Cold light',(.14,.3,1),.1,.4,3)
def obj(n,d=None,p=(0,0,0),parent=None):
    o=bpy.data.objects.new(n,d);group.objects.link(o);o.parent=parent;o.location=p;return o
def coll(n):
    global group
    group=bpy.data.collections.new(n);S.collection.children.link(group)
def mesh(n,pts,faces,m,parent=None,p=(0,0,0)):
    d=bpy.data.meshes.new(n);d.from_pydata(pts,[],faces);d.materials.append(m)
    return obj(n,d,p,parent)
def box(n,p,size,m,parent=None,b=.035,rot=(0,0,0)):
    x,y,z=[a*.5 for a in size]
    o=mesh(n,[(i*x,j*y,k*z) for k in (-1,1) for j in (-1,1) for i in (-1,1)],[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(1,3,7,5),(0,4,6,2)],m,parent,p)
    o.rotation_euler=rot
    if b:
        mod=o.modifiers.new('Edge','BEVEL');mod.width=b;mod.segments=2;mod.harden_normals=True
    return o
def spike(n,a,b,r,m,parent=None,tip=.001):
    d=V(b)-V(a);N=7
    o=mesh(n,[(R*cos(t*2*pi/N),R*sin(t*2*pi/N),z) for R,z in ((r,0),(tip,d.length)) for t in range(N)],[(i,(i+1)%N,N+(i+1)%N,N+i) for i in range(N)]+[tuple(reversed(range(N))),tuple(range(N,N*2))],m,parent,a)
    o.rotation_euler=d.to_track_quat('Z','Y').to_euler();return o
def ring(p,R,w,m,parent=None,plane=0):
    pts=[];faces=[]
    for i in range(96):
        for r in (R-w,R):
            x,y=r*cos(i*pi/48),r*sin(i*pi/48)
            pts.append((x,y,0) if not plane else (0,x,y))
        a=i*2;b=(a+2)%192;faces.append((a,a+1,b+1,b))
    return mesh('Seal',pts,faces,m,parent,p)
def light(p,c,power,r):
    d=bpy.data.lights.new('Pool','POINT');d.color=c;d.energy=power;d.shadow_soft_size=r
    return obj('Pool',d,p)
coll('01 • The cathedral')
for i in range(-8,9):
    for j in range(-10,4):
        box('Obsidian flagstone',(4*i,4*j,-.21),(3.985,3.985,.4),stone,b=.045)
for y in [-8,8]:
    for z in [0,.26]:
        box('Inlay',(0,y+z,0),(64,.049,.014),gold if z else red,b=0)
    for x in range(-30,32,6):
        if y<0: continue
        h=rng.uniform(12,20)
        box('Pillar',(x,y*1.42,h/2),(1.77,1.77,h),ash,b=.12)
        for z,w in [(1,2.6),(2.1,2.2),(2.41,2.05),(9,2.23),(9.5,2.18)]:
            box('Capital',(x,y*1.42,z),(w,w,.35 if z!=1 else 2),gold if z==2.41 else stone)
        box('Votive',(x,y*1.42-math.copysign(.9,y),5.4),(.09,.08,4),red)
        for side in [-1,1]:
            spike('Vault',(x,y*1.42,8),(x+side*3,y*1.42,13),.73,stone,tip=.24)
        if (x//6)%2==0: light((x,y,5),(.9,.012,.009),480,1.7)
for x in [-13,14]:
    for radius in [3,3.12,3.61,3.72,5]:
        ring((x,0,.009),radius,.037,red if radius in [3.12,3.72] else gold)
    for i in range(48):
        a=i*pi/24
        box('Tick',(x+3.36*cos(a),3.36*sin(a),.011),(.32 if i%3==0 else .14,.044,.015),orange if i%6==0 else gold,b=0,rot=(0,0,a))
for i in range(85):
    a=i*2*pi/85;r=rng.uniform(57,74);x,y=cos(a)*r,sin(a)*r
    spike('Spire',(x,y,-6),(x,y,rng.uniform(8,34)),rng.uniform(1,4),ash,tip=.12)
for x in [-13,-4,8,16]:
    light((x,5,9),(.23,.4,1),2350,3)
    light((x,-5,7),(.47,.55,1),900,4)
light((-10,-3,6),(1,.4,.21),630,2)
# Floating relic at the strike point
coll('02 • Reliquary')
relic=obj('Ward',None,(14,0,4.5))
for R in [1.8,2.05,2.16]:
    ring((0,0,0),R,.043,indigo if R==2.05 else gold,relic,1)
for i in range(12):
    a=i*pi/6
    spike('Ray',(0,1.88*cos(a),1.88*sin(a)),(0,2.75*cos(a),2.75*sin(a)),.118,gold,relic)
for sign in [-1,1]:
    spike('Shard',(0,0,0),(0,0,sign*1.52),.77,iron,relic)
    spike('Core',(-.58,0,0),(-.58,0,sign*.7),.21,indigo,relic)
for f,q in [(1,1),(150,1),(154,.001),(240,.001)]:
    relic.scale=(q,)*3;relic.rotation_euler.x=f*.014;key(relic,'scale',f);key(relic,'rotation_euler',f)
coll('03 • Knight')
root=obj('Pelvis');torso=obj('Spine',parent=root);head=obj('Mask',parent=torso)
box('Belt',(0,0,.12),(.93,1.43,.47),black,root)
box('Buckle',(.48,0,.14),(.09,.37,.34),gold,root)
box('Chest',(0,0,.97),(.97,1.61,1.6),black,torso,.12)
for i in range(4):
    box('Lames',(.462,0,.38+i*.23),(.18,1.36+i*.066,.213),iron,torso,.036)
for side in [-1,1]:
    box('Gorget',(.53,.38*side,1.31),(.15,.92,.36),gold,torso,.045,(side*.39,0,0))
    box('Rim',(.613,.38*side,1.31),(.06,.87,.07),red,torso,.016,(side*.39,0,0))
box('Heart',(.641,0,1.14),(.17,.35,.35),orange,torso,.025,(pi/4,0,0))
box('Mantle',(0,0,1.77),(1.22,1.97,.41),cloth,torso,.145)
box('Cowl',(0,0,0),(1.16,1.29,1.18),iron,head,.19)
box('Visor',(.51,0,.02),(.24,1.16,.88),black,head,.09)
box('Crown',(.601,0,.33),(.18,.16,.69),gold,head,.04)
for sign in [-1,1]:
    box('Brow',(.625,.32*sign,.215),(.14,.69,.16),gold,head,.03,(sign*.31,0,0))
    box('Eye',(.659,.29*sign,.066),(.05,.445,.077),white,head,.021,(sign*.3,0,0))
    for i in range(3):
        box('Fang',(.64,sign*(.12+i*.135),-.24),(.052,.041,.36-.053*i),red if i==0 else iron,head,.011,(sign*.16,0,0))
    spike('Horn',(-.08,.48*sign,.27),(-.21,.97*sign,.83),.285,gold,head,.153)
    spike('Horn',(-.21,.97*sign,.83),(.06,1.17*sign,1.58),.159,iron,head)
    spike('Fin',(.14,.55*sign,-.04),(-.85,.86*sign,.55),.214,black,head)
arms=[];legs=[]
for sign in [-1,1]:
    arm=obj('Shoulder');fore=obj('Elbow');hand=obj('Fist')
    arms.append((arm,fore,hand))
    for bone,sz in [(arm,.75),(fore,.81)]:
        box('Sleeve',(0,0,-.52),(sz,sz,1.05),iron if bone==fore else black,bone,.095)
        for i in [.22,.82]:box('Trim',(0,0,-i),(sz+.05,sz+.05,.08),gold,bone,.018)
    box('Pauldron',(0,0,-.1),(1.04,1.06,.64),iron,arm,.12)
    box('Pauldron trim',(0,0,-.34),(1.055,1.075,.104),gold,arm)
    box('Knuckles',(0,0,-.19),(.66,.68,.59),black,hand,.098)
    box('Mark',(.01,.35*sign,-.16),(.31,.034,.31),red,hand,.012,(0,.78,0))
    thigh=obj('Hip');calf=obj('Knee');legs.append((thigh,calf))
    for o in [thigh,calf]:
        box('Greave',(0,0,-.6),(.82,.76,1.25),black if o==thigh else iron,o,.072)
        box('Band',(0,0,-.3),(.86,.81,.114),gold,o)
    box('Boot',(-12.89+sign*.69,sign*.72,.246),(1.24,.85,.49),black,b=.082)
def quat(x=0,y=0,z=0):return Euler(tuple(map(rad,(x,y,z))),'XYZ').to_quaternion()
def setpose(o,p,q,f):
    o.location=p;o.rotation_mode='QUATERNION';o.rotation_quaternion=q
    key(o,'location',f);key(o,'rotation_quaternion',f)
cam=obj('Cinema',bpy.data.cameras.new('Cinema'));S.camera=cam;cam.data.clip_end=300
for f in range(1,241):
    t=(f-1)/fps
    dx,z,pitch,yaw,nod,lift,bend,off,offbend,spread=sample(POSES,t)
    base=V((-13+dx,0,z))
    rot=quat(0,pitch,yaw)
    setpose(root,base,quat(),f);setpose(torso,(0,0,0),rot,f)
    setpose(head,(0,0,2.39),quat(0,nod-pitch,-yaw*.71),f)
    for i,side in enumerate([-1,1]):
        a,b,d=arms[i]
        pos=base+rot@V((0,side*1.19,1.52))
        q=quat(0,0,yaw*.27)@quat(side*spread,-(lift if not i else off),0)
        u=q@quat(0,-(bend if not i else offbend),0)
        setpose(a,pos,q,f)
        elbow=pos+q@V((0,0,-1.04));setpose(b,elbow,u,f)
        setpose(d,elbow+u@V((0,0,-1.04)),u,f)
        A=base+V((0,side*.46,0));B=V((-13+side*.69,side*.72,.38))
        delta=B-A;along=delta.normalized();pole=V((1,side*.27,0))
        joint=(A+B)*.5+(pole-along*pole.dot(along)).normalized()*max(.001,1.25**2-delta.length_squared*.25)**.5
        for o,p1,p2 in [(legs[i][0],A,joint),(legs[i][1],joint,B)]:
            setpose(o,p1,(p2-p1).to_track_quat('-Z','Y'),f)
    eye,target,lens,roll=camera(t)
    setpose(cam,eye,(V(target)-V(eye)).to_track_quat('-Z','Y')@quat(0,0,roll),f)
    cam.data.lens=lens;key(cam.data,'lens',f)
coll('04 • Cinders')
for i in range(155):
    x,y,z=rng.uniform(-22,24),rng.uniform(-9,10),rng.uniform(-4,10)
    size=rng.uniform(.008,.038)
    o=spike('Ember',(x,y,z),(x+.04,y,z+size*3),size,orange if i%3 else red)
    key(o,'location',1);o.location+=V((rng.uniform(-6,2),0,rng.uniform(3,8)));key(o,'location',240)
for i in range(65):
    a=rng.random()*pi*2;v=V((rng.uniform(-5,4),sin(a)*7,cos(a)*7))
    o=spike('Break',(0,0,0),(0,0,rng.uniform(.25,1.4)),rng.uniform(.06,.3),gold if i%5==0 else iron)
    for f in [149,150,154,160,170,180,200,220,240]:
        dt=max(0,(f-150)/24)
        pos=V((14,0,4.5))+v*dt+V((0,0,-4.7*dt**2))
        setpose(o,pos,quat(i+dt*201,dt*101,i*59),f)
        o.scale=(.001 if f<=150 else 1,)*3;key(o,'scale',f)
S.render.filepath=str(out/'frames')+'/'
S.frame_set(78)
if args[3]=='save':
    S.render.filepath='//frames/'
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'AshCathedral.blend'),compress=True)
else:
    for frame in map(int,args[3:]):
        S.frame_set(frame);S.render.filepath=str(out/('take%d.png'%frame));bpy.ops.render.render(write_still=True)
