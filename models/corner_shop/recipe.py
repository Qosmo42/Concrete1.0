from shab_modeling import joint, part, animate, export
from shab_modeling.kit import shop, stairs, cabinet, chassis, finishes


def build(directory):
    root = joint("Block")
    paint = finishes("street_night")
    door = shop(root,"Shop",(0,0,.45),paint)
    with part("Foundation",root) as g:
        g.box((0,1.4,.15),(4.94,2.78,.30),paint('stone'),.02)
    stairs(root,"Steps",(-1.68,-.9,0),paint,.45,.9,1.14,3)
    slides = cabinet(root,"Display",(.9,-.35,0),paint,width=1.65)
    wheels = chassis(root,"Cart",(4,0,0),paint,1.3,.96,.21)
    with part("Cargo_Rails", wheels[0][0].parent) as g:
        for s in (-1,1):
            g.box((s*.32,0,.54),(.05,1.65,.27),paint('boards'),.012)
            g.box((0,s*.8,.54),(.61,.05,.27),paint('boards'),.012)
    animate(door,"rotation_euler",[(0,(0,0,0)),(60,(0,0,1.25))])
    slide = slides[-1]
    animate(slide,"location",[(0,tuple(slide.location)),(60,(0,-slide['travel'],slide.location.z))])
    for i,(pivot,roll) in enumerate(wheels):
        if i<2:
            animate(pivot,"rotation_euler",[(0,(0,0,0)),(60,(0,0,.25))])
        animate(roll,"rotation_euler",[(0,(0,0,0)),(60,(2.8,0,0))])
    export(root,directory,animated=True,checks=[('engaged','Display_Tray_2','Display_Frame',.08),('moves','Shop_Front_Grip',.5)])
