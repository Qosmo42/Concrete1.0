"""An empty room: a window with curtains, a table, a glass of water. Brief: briefs/empty_room.md"""
import bpy
from shab_modeling import export, joint, lathe, material, part
from shab_modeling.cloth import curtain, sway
from shab_modeling.kit import finishes
from shab_modeling.shape import METAL, WOOD, uneven

W, D, H = 3.6, 3.2, 2.7
WALL = .16
OPEN, SILL, TOP = 1.2, .85, 2.2     # the window opening: width, bottom, top
BACK = D/2                          # inner face of the back wall
RAIL_Y, RAIL_Z = BACK-.15, 2.38
PLANK = .03
TABLE, BOARD = .74, .028*WOOD


def clear(name, color, alpha, roughness):
    m = material(name, color, roughness=roughness)
    m.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = alpha
    m.surface_render_method = 'BLENDED'
    return m


def build(directory):
    paint = finishes('room_morning')
    brass = material('Brass', '#c9973f', metallic=.75, roughness=.36)
    root = joint('Room')

    with part('Walls', root) as g:
        y, side = BACK+WALL/2, (W-OPEN)/2
        g.box((-W/2-WALL/2, 0, H/2), (WALL, D, H), paint('wall'), 0)
        g.box((-(OPEN+side+WALL)/2, y, H/2), (side+WALL, WALL, H), paint('wall'), 0)
        g.box(((OPEN+side)/2, y, H/2), (side, WALL, H), paint('wall'), 0)
        g.box((0, y, SILL/2), (OPEN, WALL, SILL), paint('wall'), 0)
        g.box((0, y, (TOP+H)/2), (OPEN, WALL, H-TOP), paint('wall'), 0)
    with part('Skirting', root) as g:
        g.box((0, BACK-.014, .065), (W, .028, .13), paint('trim'))
        g.box((-W/2+.014, -.014, .065), (.028, D-.028, .13), paint('trim'))
    with part('Floor', root) as g:
        g.box((-WALL/2, WALL/2, -PLANK-.02), (W+WALL, D+WALL, .04), paint('stone'), 0)
        # the strip under the walls, up to where they stand
        g.box((-W/2-WALL/2, WALL/2, -PLANK/2), (WALL, D+WALL, PLANK), paint('stone'), 0)
        g.box((0, BACK+WALL/2, -PLANK/2), (W, WALL, PLANK), paint('stone'), 0)
        widths = uneven(13)
        x = -W/2
        for w, cut in zip(widths, (.62, .3, .78, .45, .7, .22, .55, .82, .36, .66, .27, .74, .48)):
            w *= W/sum(widths)
            for a, b in ((0, cut), (cut, 1)):
                g.box((x+w/2, -D/2+D*(a+b)/2, -PLANK/2), (w-.004, D*(b-a)-.004, PLANK), paint('floor'))
            x += w

    with part('Window', root) as g:
        y, t = BACK+WALL*.55, .07
        for s in (-1, 1):
            g.box((s*(OPEN-t)/2, y, (SILL+TOP)/2), (t, .09, TOP-SILL), paint('frame'))
        for z in (SILL+t/2, TOP-t/2):
            g.box((0, y, z), (OPEN-2*t, .09, t), paint('frame'))
        g.box((0, y, (SILL+TOP)/2), (.055, .075, TOP-SILL-2*t), paint('frame'))
        for s in (-1, 1):
            g.box((s*(OPEN/2-t+.0275)/2, y, TOP-.46), (OPEN/2-t-.0275, .06, .045), paint('frame'))
    with part('Sill', root) as g:
        g.box((0, BACK-.015, SILL-.024), (OPEN+.16, .07, .05), paint('counter'))

    with part('Rail', root, smooth_angle=.7) as g:
        r = .009*METAL
        g.cylinder((-1.04, RAIL_Y, RAIL_Z), (1.04, RAIL_Y, RAIL_Z), r, brass, 16)
        for s in (-1, 1):
            g.cylinder((s*1.04, RAIL_Y, RAIL_Z), (s*1.085, RAIL_Y, RAIL_Z), r*1.9, brass, 16, r*1.3)
            g.box((s*1, (RAIL_Y+BACK)/2, RAIL_Z), (.024, BACK-RAIL_Y, .024), brass)
            g.box((s*1, BACK-.008, RAIL_Z), (.05, .016, .1), brass)
    cloths = [curtain(root, f'Curtain_{n}', (s*.69, RAIL_Y, RAIL_Z+.035), .54, RAIL_Z+.035-.05, paint('jarA'), pleats=4, depth=.03, thick=.012, rows=7)
              for n, s in (('L', -1), ('R', 1))]

    table = joint('Table', root)
    with part('Table_Body', table) as g:
        wide, deep, leg = 1.1, .7, .045*WOOD
        rows = uneven(3)
        y = -deep/2
        for k in rows:
            k *= deep/sum(rows)
            g.box((0, y+k/2, TABLE-BOARD/2), (wide, k, BOARD), paint('boards'))
            y += k
        under = TABLE-BOARD
        for a in (-1, 1):
            for b in (-1, 1):
                g.box((a*(wide/2-.09), b*(deep/2-.08), under/2), (leg, leg, under), paint('counter'))
            g.box((a*(wide/2-.09), 0, under-.05), (.04, deep-.16-leg, .1), paint('counter'))
            g.box((0, a*(deep/2-.08), under-.05), (wide-.18-leg, .04, .1), paint('counter'))

    glass = joint('Glass', root, (0, 0, TABLE))
    # see-through parts are drawn far to near by their origins: the water's is lower, so from above it comes first
    with part('Water', glass, smooth_angle=.7) as g:
        lathe(g, [(.0245, .0158), (.0265, .0185), (.0326, .1), (.0318, .1012)], clear('Water', '#1f7fa6', .6, .08), 32)
    rim = .14
    with part('Glass_Body', glass, (0, 0, rim), smooth_angle=.7) as g:
        wall = [(.025, .0142), (.028, .018), (.037, .137), (.0385, rim), (.0415, rim), (.043, .137), (.0345, .006), (.031, 0)]
        lathe(g, [(r, z-rim) for r, z in wall], clear('Glass_Clear', '#dcebec', .12, .05), 32)
    joint('Grip_Glass', glass, (0, -.04, .075))

    close = joint('Closeup', root, (0, 0, TABLE+.06))
    close['hh'] = .3
    bpy.context.scene.frame_end = 150
    for rig, late in zip(cloths, (0, 7)):
        moved = sway(rig, wind=[(10+late, 0), (38+late, 1.2), (66+late, .4), (92+late, .9), (135, .1), (150, .1)], back=.04, aside=.03)
        if moved < .05:
            raise ValueError(f'The curtain hardly moves: {moved:.3f} m')
    export(root, directory, budget=20000, animated=True,
           checks=[('meant', 'Curtain_L', 'Rail'), ('meant', 'Curtain_R', 'Rail')])
