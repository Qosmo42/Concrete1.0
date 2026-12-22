from math import radians
from shab_modeling import joint, part, animate, export, material


def build(directory):
    root = joint("TravelChest")
    body = material("Ocean enamel", "#256461", roughness=.42, coat=.25)
    trim = material("Dark leather", "#432e29", roughness=.68)
    gold = material("Brushed brass", "#dba951", metallic=.76, roughness=.32)
    lining = material("Amber lining", "#c68343")
    with part("Case", root) as g:
        g.box((0,0,.048), (.84,.5,.064), trim,.014)
        g.box((0,0,.085), (.77,.43,.01), lining,.004)
        for s in (-1,1):
            g.box((0,s*.233,.213),(.82,.034,.274),body,.01)
            g.box((s*.393,0,.213),(.034,.432,.274),body,.01)
            for x in (-.28,.28):
                g.box((x,s*.254,.212),(.06,.018,.276),trim,.006)
                for z in (.115,.31):
                    g.cylinder((x,s*.26,z),(x,s*.269,z),.009,gold)
                g.box((x,s*.17,.018),(.09,.08,.036),gold,.007)
        g.box((0,-.262,.292),(.105,.026,.10),gold,.01)
        g.cylinder((0,-.276,.29),(0,-.284,.29),.014,trim)
        g.cylinder((-.34,.25,.35),(.34,.25,.35),.017,gold,20)
    lid = joint("Hinge",root,(0,.25,.35))
    lid['axis'] = 'X'
    with part("Lid",lid) as g:
        g.box((0,-.25,.04),(.84,.5,.08),body,.018)
        g.box((0,-.25,.003),(.736,.398,.014),lining,.006)
        for x in (-.28,.28):
            g.box((x,-.25,.083),(.06,.49,.018),trim,.006)
            g.box((x,-.505,.04),(.06,.016,.085),trim,.004)
        for x in (-.092,.092):
            g.box((x,-.25,.103),(.034,.038,.06),gold,.006)
        g.cylinder((-.098,-.25,.13),(.098,-.25,.13),.017,trim,20)
        g.box((0,-.51,.018),(.055,.014,.078),gold,.005)
    joint("Grip",lid,(0,-.25,.13))
    joint("Interior",root,(0,0,.09))
    animate(lid,'rotation_euler',[(f,(radians(a),0,0)) for f,a in
                                [(0,0),(23,-102),(39,-102),(60,0)]])
    export(root,directory,animated=True)
