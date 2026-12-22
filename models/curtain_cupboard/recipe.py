"""A cupboard with a plank door and a curtain. Brief: briefs/curtain_cupboard.md"""
from math import radians
import bpy
from shab_modeling import export, joint, lathe, material, part
from shab_modeling.cloth import curtain, sway
from shab_modeling.kit import finishes
from shab_modeling.motion import dangle, glide
from shab_modeling.parts import leaf, ring, strap
from shab_modeling.shape import METAL, WOOD

W, H, D = 1.3, 1.16, .42
T = .03*WOOD           # boards of the body
FLOOR, TOP = .1, H-T   # inside: from the bottom board to under the top
SIZE = .62*METAL       # smaller fittings than on a street door
PLANK, RAIL = .02*WOOD, .012*WOOD


def build(directory):
    paint = finishes('room_morning')
    iron = material('Iron', '#3a3d40', metallic=.6, roughness=.5)
    brass = material('Brass', '#c9973f', metallic=.75, roughness=.36)
    root = joint('Cupboard')
    with part('Body', root) as g:
        for s in (-1, 1):
            g.box((s*(W-T)/2, 0, TOP/2), (T, D, TOP), paint('counter'))
        g.box((0, 0, (FLOOR+TOP)/2), (T, D-.02, TOP-FLOOR), paint('counter'))
        g.box((0, 0, FLOOR+T/2), (W-T, D-.01, T), paint('shelf'))
        g.box((0, .05, .6), (W-T, D-.14, T*.8), paint('shelf'))
        g.box((0, D/2-.02, (FLOOR+TOP)/2), (W-T, .02, TOP-FLOOR), paint('shelf'), 0)
        g.box((0, -.015, H-T/2+.005), (W+.1, D+.1, T+.01), paint('shelf'))
    with part('Jars', root, smooth_angle=.7) as g:
        for x, z, r, h, kind in ((.14, 1, .062, .2, 'jarA'), (.29, 1, .05, .14, 'jarB'), (.5, 1, .068, .23, 'jarC'),
                                 (.17, 0, .075, .24, 'jarC'), (.45, 0, .06, .17, 'jarA'), (-.42, 1, .07, .21, 'jarB'), (-.22, 0, .075, .25, 'jarA')):
            base = .6+T*.4 if z else FLOOR+T
            turn = [(r*a, h*b) for a, b in ((.8, 0), (.95, .05), (1, .2), (1, .65), (.85, .85), (.66, .93), (.66, 1))]
            cap = [(r*a, h+b) for a, b in ((.72, -.004), (.8, .004), (.8, .02), (.7, .028))]
            for rings, surface in ((turn, kind), (cap, 'lid')):
                place = [(q, base+k) for q, k in rings]
                spin(g, x, .06, place, paint(surface))

    # the door lies on the front of the body; its pins are at its own back edge, outside
    door = joint('Door', root, (-W/2+.012, -D/2-.003, 0))
    leaf(door, 'Door', 1, W/2-.02, FLOOR+.02, TOP-.015, paint, iron, plank=PLANK, rail=RAIL, studs=3, rails=(.14, .86), battens=(),
         rail_height=.1, size=SIZE)
    with part('Straps', door, smooth_angle=.7) as g:
        for z in (.36, .84):
            strap(g, 1, .3, -PLANK, z, iron, size=SIZE*1.3)
    pull = ring(door, 'Pull', W/2-.1, -PLANK, .66, brass, size=SIZE)

    # the curtain hangs inside the other opening, on a brass rail that passes through its pleats
    wide = W/2-1.5*T-.02
    middle = (W/2-T+T/2)/2
    with part('Rail', root, smooth_angle=.7) as g:
        g.cylinder((T/2-.005, -D/2+.06, TOP-.05), (W/2-T+.005, -D/2+.06, TOP-.05), .008*METAL, brass, 14)
    cloth = curtain(root, 'Curtain', (middle, -D/2+.06, TOP-.022), wide, TOP-.022-FLOOR-T-.035, paint('sign'), pleats=5, depth=.018)

    close = joint('Closeup', root, (.17, -D/2, .64))
    close['hh'] = .6
    bpy.context.scene.frame_end = 150
    glide(door, 'rotation_euler', (0, 0, -radians(70)), 6, 40, stiff=13, damp=.5)
    dangle(pull, length=.1*SIZE, limits=(-1, .15), gain=2)
    sway(cloth, wind=[(8, 0), (22, 3.5), (45, 1), (70, .3), (150, .3)], draw=[(72, 1), (108, .34)], to=1, back=.012, aside=0)
    export(root, directory, budget=20000, animated=True, checks=[('meant', 'Curtain', 'Rail'), ('moves', 'Grip_Pull', .3)])


def spin(g, x, y, rings, mat, sides=20):
    """A lathe away from the part's own axis."""
    from math import cos, sin, tau
    g.loft([[(x+r*cos(tau*i/sides), y+r*sin(tau*i/sides), z) for i in range(sides)] for r, z in rings], mat)
