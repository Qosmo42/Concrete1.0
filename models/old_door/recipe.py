"""Old courtyard street door. Brief: briefs/old_door.md"""
from math import radians
import bpy
from shab_modeling import export, joint, material, part
from shab_modeling.kit import finishes
from shab_modeling.motion import dangle, glide
from shab_modeling.parts import bar, leaf, ring
from shab_modeling.shape import METAL as metal, WOOD as wood

W, LOW, HIGH = .53, .056, 2.066    # one leaf: width, bottom, top
RAILS = [(z-LOW)/(HIGH-LOW) for z in (.3, 1.06, 1.82)]
BATTENS = [(z-LOW)/(HIGH-LOW) for z in (.55, 1.57)]
BACK = .04                         # the pins: at the back face, so the leaf swings in clear of the frame
OPENING = .545                     # half of it


def build(directory):
    post = .1*wood
    deep, lintel, face = .13*wood, .13*wood, -.035*wood
    paint = finishes('room_morning')
    iron = material('Iron', '#3a3d40', metallic=.6, roughness=.5)
    brass = material('Brass', '#c9973f', metallic=.75, roughness=.36)

    def box(g, center, size, surface):
        g.box(center, size, paint(surface))

    root = joint('OldDoor')
    with part('Frame', root) as g:
        for s in (-1, 1):
            box(g, (s*(OPENING+post/2), 0, 1.09), (post, deep, 2.08), 'counter')
            box(g, (s*(OPENING-.004+(post+.02)/2), -.01, .19), (post+.02, deep+.02, .29), 'counter')     # foot blocks
            box(g, (s*(OPENING+.02+.013*wood), -deep/2-.004, 1.2), (.028*wood, .02*wood, 1.74), 'shelf')  # inner moulding
        wide = 2*(OPENING+post)
        box(g, (0, -deep/2-.005, 2.072+.016*wood), (2*OPENING+.13, .024*wood, .032*wood), 'shelf')
        box(g, (0, 0, 2.07+lintel/2), (wide+.01, deep+.02, lintel), 'counter')
        box(g, (0, -.02, 2.067+lintel+.02*wood), (wide+.08, deep+.08, .04*wood), 'shelf')
        box(g, (0, -.02, .025), (wide+.05, deep+.13, .05), 'stone')
    left = joint('Leaf_L', root, (-.54, BACK, 0))
    right = joint('Leaf_R', root, (.54, BACK, 0))
    for hinge, name, side in ((left, 'Left', 1), (right, 'Right', -1)):
        leaf(hinge, name, side, W, LOW, HIGH, paint, iron, rails=RAILS, battens=BATTENS)
    # the strip that hides the gap belongs to the left leaf; the right one opens away from it
    strip = .03*wood
    with part('Cover_Strip', left) as g:
        box(g, (.54, face-.002-strip/2, 1.061), (.062, strip, 2), 'shelf')

    z = 1.36
    ring(left, 'Ring', .33, face, z, brass)
    knocker = bar(right, 'Bar', -.33, face, z, brass)
    close = joint('Closeup', root, (0, -.06, z-.06))
    close['hh'] = .52
    joint('Follow', right, (-.33, face-.06, z-.08))
    bpy.context.scene.frame_end = 100
    # a heavy leaf: it lags behind the push, swings a little too far and comes back. The knocker on it is left behind and taps the wood
    glide(right, 'rotation_euler', (0, 0, -radians(72)), 6, 46, stiff=11, damp=.5)
    dangle(knocker, length=.1*metal, limits=(-1, .17), gain=3)
    export(root, directory, budget=15000, animated=True, checks=[('moves', 'Grip_Bar', .3)])
