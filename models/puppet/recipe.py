import bpy
from shab_modeling import joint, part, export, animate, lathe
from shab_modeling.kit import finishes
from shab_modeling.rig import skeleton, bind, expression


def build(directory):
    paint = finishes("room_morning")
    root = joint("Puppet")
    rig = skeleton(root, "Spine", [
        ("Base",None,(0,0,.03),(0,0,.35)),
        ("Chest","Base",(0,0,.35),(0,0,.65)),
        ("Head","Chest",(0,0,.65),(0,0,1.1)),
    ])
    with part("Body",root,smooth_angle=.65) as g:
        lathe(g,[(.24,0),(.27,.055),(.26,.17),(.21,.32),(.19,.42),(.18,.54),(.14,.64)],paint('trim'))
    bind(bpy.data.objects['Body'],rig,bones=['Base','Chest'])
    with part("HeadShell",root) as g:
        g.box((0,0,.87),(.58,.42,.45),paint('sign'),.08)
        for s in (-1,1):
            g.cylinder((s*.29,0,.87),(s*.33,0,.87),.078,paint('trim'),20)
    bind(bpy.data.objects['HeadShell'],rig,bones=['Head'])
    with part("Face",root) as g:
        for x in (-.12,.12):
            g.box((x,-.214,.92),(.047,.025,.089),paint('frame'),.011)
        # Multiple cross sections let the corners rise independently of the centre.
        g.loft([[(i*.017,y,z) for y,z in
                 [(-.207,.79),(-.227,.79),(-.227,.815),(-.207,.815)]]
                for i in range(-7,8)],paint('frame'))
    face = bpy.data.objects['Face']
    bind(face,rig,bones=['Head'])
    expression(face,'Blink',lambda p:(0,0,(.92-p.z)*.9 if p.z>.85 else 0),
               [(0,0),(12,0),(15,1),(18,0),(60,0)])
    expression(face,'Smile',lambda p:(0,0,.029*(abs(p.x)/.1)**2 if p.z<.85 else 0),
               [(0,0),(30,1),(45,1),(60,0)])
    for name,angle in [('Chest',.15),('Head',.21)]:
        bone = rig.pose.bones[name]
        bone.rotation_mode = 'XYZ'
        animate(bone,'rotation_euler',[(0,(0,0,0)),(30,(0,0,angle)),(60,(0,0,0))])
    # the head rests on an open neck and dips into it when it tilts
    export(root,directory,animated=True,checks=[('meant','Body','HeadShell')])
