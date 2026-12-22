"""Street front of a modest house in a small Iranian town, with a steel door. Brief: brief.md
Realistic, not chunky: small bevels, painted wear."""
from math import cos, exp, radians, sin, tau
from tempfile import TemporaryDirectory
import bpy
import numpy as np
from mathutils import Vector
from shab_modeling import animate, export, joint, material, part
from shab_modeling.brick import BRICK, BRICK_COLS, BRICK_ROWS, COURSE, DIRTY, JOINT, TALL, paint_bricks, paint_cement, paint_mortar
from shab_modeling.paint import crack, grain, mix, project, put, rgb, step
from shab_modeling.parts import disc, grow, moulding, rects, screw, tube
from shab_modeling.motion import glide

HALF, HIGH = 3, 3.2
FRONT, MORTAR, CORE, BACK = -.125, -.117, .11, .125     # y: brick faces, mortar, where the plaster starts, plaster face
GAP, TOP = .555, 2.255                                  # the hole in the wall: half its width, its top
BASE = .5                                               # top of the cement skirting
STEP = .08
LOW = STEP+.008                                         # bottom of the leaf
PIN = (-.5, .068, LOW)                                  # centre of the hinge knuckles
WIDE, DOOR = .997, 2.1
OUT, IN = -.053, -.008                                  # the leaf's faces, seen from its pins
LOCK = .935                                             # handle and locks: distance from the pins


def surfaces():
    flat = lambda n, c, r, m=0: material(n, c, metallic=m, roughness=r)
    mats = dict(
        brick=flat('Brick', '#c7a36b', .92), mortar=flat('Mortar', '#a89e8c', .95), cement=flat('Cement', '#979186', .93),
        plaster=flat('Plaster', '#e2d9c6', .9), stone=flat('Stone', '#b5ab98', .8), door=flat('Door_Paint', '#d8cba9', .5),
        gas=flat('Gas_Paint', '#d9a516', .5), enamel=flat('Enamel', '#1d4a8f', .25),
        steel=flat('Steel', '#a9a9a4', .34, .85), dull=flat('Dull_Steel', '#77756f', .55, .7), iron=flat('Grille_Paint', '#3d3b37', .6, .2),
        black=flat('Black_Plastic', '#17181a', .45), panel=flat('Intercom_Alloy', '#8f9294', .42, .6), lens=flat('Lens', '#07090d', .08),
        button=flat('Button', '#d7d9d8', .4), box=flat('Box_Paint', '#b3b3a6', .55), white=flat('Meter_White', '#d9d8d0', .5),
        red=flat('Valve_Red', '#a32a1e', .5), warn=flat('Warning_Yellow', '#d8ac1c', .55), cable=flat('Cable', '#2a2a2b', .7),
        frost=flat('Frosted_Glass', '#d3dedb', .8))
    glass = mats['frost']
    glass.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .72
    glass.surface_render_method = 'BLENDED'
    return mats


# Pictures

def paint_plaster(folder, mat):
    """The hallway side: 6 m by 3.2 m."""
    rng = np.random.default_rng(24)
    h, w = 1092, 2048
    z, x = (np.arange(h)/h*3.2)[:, None], (np.arange(w)/w*6-3)[None]
    soft, fine, mid = grain(rng, h, w, 4, 7, 5), grain(rng, h, w, 270, 500, 2), grain(rng, h, w, 24, 44, 4)
    color = mix(np.broadcast_to(rgb('#d9cfba'), (h, w, 3)), rgb('#e9e1d0'), step(.25, .75, soft))*(.965+.07*fine)[..., None]
    hands = np.exp(-((x-.72)/.1)**2-((z-1.2)/.22)**2)*step(.3, .65, mid)          # beside the handle
    low = (1-step(.2, .75, z+.4*(mid-.5)))*step(.45, .7, grain(rng, h, w, 60, 50, 3))
    color = mix(color, rgb('#8d7f68'), np.clip(hands*.55+low*.35, 0, 1))
    px = w/6
    lines = crack(h, w, [(2.28/3.2*h, 3.6*px), (2.7/3.2*h, 3.85*px), (3.1/3.2*h, 3.92*px)], 1.1, rng)
    color = color*(1-.45*lines)[..., None]
    put(folder, mat, color, fine*.7+mid*3-lines*1.5)


def paint_stone(folder, mat):
    rng = np.random.default_rng(25)
    n = 1024
    soft, veins, fine = grain(rng, n, n, 5, 4, 5), grain(rng, n, n, 30, 5, 4), grain(rng, n, n, 230, 230, 2)
    color = mix(np.broadcast_to(rgb('#a0957f'), (n, n, 3)), rgb('#c6bba4'), step(.28, .72, soft*.5+veins*.5))*(.88+.24*fine)[..., None]
    pits = step(.76, .84, grain(rng, n, n, 90, 45, 3))
    color = mix(color, rgb('#6b6252'), np.clip(pits*.7+step(.55, .8, soft)*.3, 0, 1))
    put(folder, mat, color, fine*1.2+veins*3-pits*3)


def paint_door(folder, mat):
    """The street side on the left half, the house side on the right: door_uv()."""
    rng = np.random.default_rng(26)
    n, half = 2048, 1024
    z = (np.arange(n)/n*2.15-.025)[:, None]
    x = (np.arange(half)/half*1.05-.025)[None]
    sides = []
    for outside in (1, 0):
        soft, fine, mid = grain(rng, n, half, 8, 4, 5), grain(rng, n, half, 500, 250, 2), grain(rng, n, half, 44, 22, 5)
        small = grain(rng, n, half, 170, 85, 3)
        color = mix(np.broadcast_to(rgb('#cdbd98' if outside else '#d4c7a6'), (n, half, 3)), rgb('#e0d5b8'), step(.3, .7, soft))*(.97+.06*fine)[..., None]
        streaks = step(.5, .8, grain(rng, n, half, 3, 75, 3))
        color = mix(color, rgb('#8d7c5c'), streaks*(.1+.22*(1-step(0, 1.2, z)))*outside)
        dust = (1-step(0, .5, z+.25*(mid-.5)))
        color = mix(color, rgb('#b59a6e'), dust*(.5 if outside else .25))
        near = lambda a, b, r: np.exp(-(((x-a)**2+(z-b)**2)/r**2))
        side = np.minimum(x, 1-x)
        # how ready the paint is to fall off, place by place
        weak = (.62*np.exp(-np.clip(z, 0, None)/.06)+.17*np.exp(-np.clip(z, 0, None)/.3))+.31*near(LOCK, 1.25, .05)+.29*near(LOCK, .98, .065) \
            + .2*np.exp(-np.clip(side, 0, None)/.011)+.3*near(.14, .24, .05)+.26*near(.82, .22, .07)+.2*near(.5, 1.44, .1)+.22*near(.3, 1.47, .05)+.2*near(.7, 1.47, .05)
        if not outside:
            weak = weak*.45       # indoors: dry
        ready = weak+.62*(mid-.5)+.3*(small-.5)
        gone = step(.3, .335, ready)                            # bare, rusted metal
        primer = step(.262, .285, ready)*(1-gone)
        # rust water runs down from every bare spot
        run = np.zeros((n, half))
        strong = gone*step(.4, .62, grain(rng, 1, half, 1, 110, 3))
        for r in range(n-2, -1, -1):
            run[r] = np.maximum(strong[r], run[r+1]*.9935)
        color = mix(color, rgb('#a2622f'), np.clip(run*(1-gone)*.5+step(.12, .3, ready)*.22, 0, 1))
        rust = mix(mix(np.broadcast_to(rgb('#3f281d'), (n, half, 3)), rgb('#6b4330'), step(.3, .65, small)), rgb('#8a5c3c'), step(.6, .8, fine)*.6)
        color = mix(mix(color, rgb('#8d7567'), primer*.85), rust, gone)
        scuff = np.exp(-((z-.16)/.09)**2)*step(.6, .72, grain(rng, n, half, 160, 14, 3))*outside
        hand = (near(LOCK-.06, 1.07, .075)+near(LOCK, 1.16, .06))*step(.3, .7, mid)
        color = mix(color, rgb('#4d4436'), np.clip(scuff*.45+hand*.28, 0, 1))
        sides.append((color, (1-gone)*1.6+gone*small*3+fine*.35+soft*2, .46+.4*gone+.25*primer+.14*dust+.1*(soft-.5)))
    put(folder, mat, *(np.concatenate(k, 1) for k in zip(*sides)))


def paint_gas(folder, mat):
    rng = np.random.default_rng(27)
    n = 512
    soft, mid, fine = grain(rng, n, n, 4, 6, 4), grain(rng, n, n, 24, 34, 4), grain(rng, n, n, 120, 120, 2)
    color = mix(np.broadcast_to(rgb('#c08d17'), (n, n, 3)), rgb('#dcae2c'), step(.3, .7, soft))*(.94+.12*fine)[..., None]
    gone, halo = step(.75, .77, mid), step(.64, .76, mid)
    color = mix(mix(color, rgb('#95602a'), halo*.5), rgb('#5d3822'), gone)
    put(folder, mat, color, (1-gone)*1.5+fine*.6, .5+.35*gone)


def paint_number(folder, mat):
    """۱۲ in white on blue enamel, .17 x .115 m."""
    rng = np.random.default_rng(28)
    h, w = 692, 1024
    v, u = np.mgrid[0:h, 0:w]/(w/.17)*1000                    # millimetres
    def line(dots, wide):
        best = np.full((h, w), 1e9)
        dots = [np.array(d, float) for d in dots]
        for i, (a, b) in enumerate(zip(dots, dots[1:])):
            t = np.clip(((u-a[0])*(b[0]-a[0])+(v-a[1])*(b[1]-a[1]))/((b-a)@(b-a)), 0, 1)
            k = (i+t)/(len(dots)-1)
            best = np.minimum(best, np.hypot(u-a[0]-t*(b[0]-a[0]), v-a[1]-t*(b[1]-a[1]))-np.interp(k, (0, 1), wide)/2)
        return 1-step(-.15, .15, best)
    curve = lambda a, b, c, d: [tuple((1-t)**3*p+3*t*(1-t)**2*q+3*t*t*(1-t)*r+t**3*s for p, q, r, s in zip(a, b, c, d)) for t in np.linspace(0, 1, 13)]
    one = line(curve((54, 85), (59, 72), (61, 50), (61, 29)), (10, 6.5))
    two = line(curve((85, 85), (90, 72), (92, 50), (92, 29)), (10, 6.5))
    hook = line(curve((87, 79), (92, 64), (112, 62), (113, 84)), (8, 6))
    edge = np.minimum(np.minimum(u, 170-u), np.minimum(v, 115-v))
    border = step(4.2, 4.6, edge)*(1-step(6.6, 7, edge))
    ink = np.clip(one+two+hook+border, 0, 1)
    soft, fine = grain(rng, h, w, 4, 6, 4), grain(rng, h, w, 60, 90, 3)
    color = mix(mix(np.broadcast_to(rgb('#173f82'), (h, w, 3)), rgb('#26549c'), soft), rgb('#e6e3d8'), ink)
    chip = lambda a, b, r: 1-step(r-.5, r+.5, np.hypot(u-a, v-b)+5*(fine-.5))
    halo = sum(chip(a, b, r+1.4) for a, b, r in CHIPS)
    bare = sum(chip(a, b, r) for a, b, r in CHIPS)
    below = sum(np.exp(-((u-a)/2.2)**2)*np.exp(-np.clip(b-v, 0, None)/13)*(v < b) for a, b, r in CHIPS)
    color = mix(color, rgb('#a4642f'), np.clip(below*.6, 0, 1))
    color = mix(mix(color, rgb('#20202a'), np.clip(halo, 0, 1)), rgb('#6a3a22'), np.clip(bare, 0, 1))
    put(folder, mat, color*(.95+.08*soft)[..., None], -np.clip(bare, 0, 1)*2, .24+.6*np.clip(bare, 0, 1)+.12*soft)


CHIPS = ((15, 57, 5), (155, 57, 4.2), (167, 4, 7), (40, 1, 3.5), (3, 108, 3))      # bare spots: millimetres from the lower left corner, radius


def wear(m):
    with TemporaryDirectory() as folder:
        paint_bricks(folder, m['brick'])
        paint_mortar(folder, m['mortar'])
        paint_cement(folder, m['cement'])
        paint_plaster(folder, m['plaster'])
        paint_stone(folder, m['stone'])
        paint_door(folder, m['door'])
        paint_gas(folder, m['gas'])
        paint_number(folder, m['enamel'])


def brick_uv(rows):
    """Each brick gets one of the painted ones: a sooty one under the coping, above the skirting and where water runs."""
    mesh = bpy.data.objects['Bricks'].data
    if len(mesh.polygons) != 6*len(rows):
        raise ValueError('Six faces to a brick')
    layer = mesh.uv_layers.new(name='UVMap')
    seed = np.random.default_rng(29).random((len(rows), 3))
    for i, (a, b, c, d, standing) in enumerate(rows):
        x, z = (a+c)/2, (b+d)/2
        dirt = .75*(z > 2.9)+.5*exp(-(z-BASE)/.16)+.8*exp(-((x+1.75)/.2)**2)*(z < 1.15)+.45*exp(-((x-.8)/.1)**2)*(1 < z < 1.26) \
            + sum(.6*exp(-((x-p)/.09)**2)*exp(-(2.95-z)/.6) for p in (-2.07, -1.12, -.16, .81, 1.74, 2.66))      # joints of the coping
        sooty = seed[i, 0] < dirt
        row = DIRTY+int(seed[i, 1]*(BRICK_ROWS-DIRTY)) if sooty else int(seed[i, 1]*DIRTY)
        col = int(seed[i, 2]*BRICK_COLS)
        for p in mesh.polygons[6*i:6*i+6]:
            for k in p.loop_indices:
                q = mesh.vertices[mesh.loops[k].vertex_index].co
                along, up = ((q.z-b)/(d-b), (c-q.x)/(c-a)) if standing else ((q.x-a)/BRICK, (q.z-b)/TALL)
                layer.data[k].uv = (col+.008+.984*along)/BRICK_COLS, (row+.02+.96*up)/BRICK_ROWS


def bricks():
    """(x0, z0, x1, z1, standing) for every brick of the front."""
    out = []
    def row(z0, z1, start, ranges):
        for lo, hi in ranges:
            x = start
            while x < hi:
                a, b = max(x, lo), min(x+BRICK, hi)
                if b-a > .025:
                    out.append((a, z0, b, z1, False))
                x += BRICK+JOINT
    over = round((TOP-BASE)/COURSE)
    for k in range(37):
        z = BASE+COURSE*k+JOINT
        hole = GAP if k < over else .7 if k < over+3 else 0
        ranges = [(-HALF, -hole-JOINT*(k >= over)), (hole+JOINT*(k >= over), HALF)] if hole else [(-HALF, HALF)]
        row(z, z+TALL, -HALF-(0, .1075)[k % 2], ranges)
    for lo, hi, z0, z1 in ((-.7, .7, TOP+JOINT, TOP+3*COURSE), (-HALF, HALF, BASE+37*COURSE+JOINT, 3.12)):      # over the door, under the coping
        n = round((hi-lo)/COURSE)
        wide = (hi-lo+JOINT)/n
        out += [(lo+wide*i, z0, lo+wide*(i+1)-JOINT, z1, True) for i in range(n)]
    return out


def plaster_uv():
    project('Plaster', lambda x, z, c: ((x+3)/6, z/3.2))


def wall(root, m):
    with part('Wall_Core', root, unwrap=False) as g:
        for s in (-1, 1):
            g.box((s*(HALF+GAP)/2, (MORTAR+CORE)/2, TOP/2), (HALF-GAP, CORE-MORTAR, TOP), m['mortar'], 0)
        g.box((0, (MORTAR+CORE)/2, (TOP+3.12)/2), (2*HALF, CORE-MORTAR, 3.12-TOP), m['mortar'], 0)
        # an old repair: cement trowelled over the bricks
        edge = ((1.52, .49), (1.5, .72), (1.58, .86), (1.55, 1.02), (1.68, 1.13), (1.86, 1.1), (1.97, 1.2), (2.14, 1.17), (2.2, 1.0),
                (2.33, .93), (2.36, .75), (2.45, .66), (2.43, .49))
        c = (1.96, .8)
        rings = [[(c[0]+(x-c[0])*k, y, c[1]+(z-c[1])*k if z > .5 else z) for x, z in edge] for k, y in ((1, MORTAR+.004), (1, FRONT-.001), (.97, FRONT-.005))]
        g.loft(rings, m['mortar'])
    project('Wall_Core')

    rows = bricks()
    with part('Bricks', root, unwrap=False) as g:
        for i, (a, b, c, d, _) in enumerate(rows):
            out = (0, .0012, -.0008, .0018, .0004, -.0014, .001)[(i*5+i//28) % 7]        # no two in one plane
            if i % 83 == 41:
                out = -.0045                                                            # its face has come off
            rects(g, [(a, b, c, d, MORTAR+.004), grow((a, b, c, d), -.0022, FRONT-out)], m['brick'])
    brick_uv(rows)

    with part('Skirting', root, unwrap=False, smooth_angle=.5) as g:
        tops = (0, -.004, .003, -.002, .005, -.007, .001, .004, -.003, .002, -.005, 0)
        for s in (-1, 1):
            rings = []
            for i, t in enumerate(tops):
                x = s*(GAP+.002+(HALF-GAP-.0035)*i/(len(tops)-1))
                out = t*.35
                rings.append([(x, MORTAR+.01, 0), (x, FRONT-.022+out, 0), (x, FRONT-.02+out, BASE-.02+t), (x, FRONT-.013, BASE-.006+t), (x, MORTAR+.01, BASE+.006)])
            g.loft(rings, m['cement'])
    project('Skirting', lambda x, z, c: ((x+3)/6, z/.75))

    with part('Coping', root, unwrap=False) as g:
        cuts = (-3, -2.07, -1.12, -.16, .81, 1.74, 2.66, 3)
        for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
            lift = (0, .0015, -.001, .002, 0, .001, 0)[i]
            g.box(((a+b)/2, -.002, 3.1585+lift/2), (b-a-.004*(i < 6), .325, .079+lift), m['stone'], .006)
    project('Coping')

    with part('Plaster', root, unwrap=False) as g:
        for s in (-1, 1):
            g.box((s*(HALF+GAP)/2, (CORE+BACK)/2, TOP/2), (HALF-GAP, BACK-CORE, TOP), m['plaster'], 0)
            g.box((s*(HALF+GAP+.02)/2, BACK+.005, .085), (HALF-GAP-.02, .014, .17), m['stone'], .003)
        g.box((0, (CORE+BACK)/2, (TOP+3.12)/2), (2*HALF, BACK-CORE, 3.12-TOP), m['plaster'], 0)
    plaster_uv()

    with part('Step', root, unwrap=False, smooth_angle=.5) as g:
        rings = []
        for i in range(17):
            x = -.64+1.28*i/16
            dip = .013*exp(-(x/.27)**2)                     # where a generation of feet went
            chip = .012 if i in (13, 14) else 0
            y, h = FRONT-.3+(0, .002, -.001, .001)[i % 4], STEP
            rings.append([(x, y, 0), (x, y+chip*.5, h-.016-dip-chip), (x, y+.006+chip, h-.006-dip-chip*.5), (x, y+.02+chip, h-.001-dip), (x, -.28, h-dip*.8), (x, -.13, h-dip*.3), (x, -.13, 0)])
        g.loft(rings, m['stone'])
        g.box((0, -.0015, STEP/2), (2*GAP-.002, .253, STEP-.001), m['stone'], .002)
    project('Step')


def frame(root, m):
    """Steel frame with the stops the leaf shuts against, the bar under it, and the fixed half of the hinges."""
    with part('Frame', root, unwrap=False) as g:
        y0, y1, stop = -.03, .058, .0115
        for s in (-1, 1):
            g.box((s*(.503+GAP)/2, (y0+y1)/2, (STEP+TOP)/2), (GAP-.503, y1-y0, TOP-STEP), m['door'], .002)
            g.box((s*.494, (y0+.004+stop)/2, (STEP+2.18)/2), (.02, stop-y0-.004, 2.18-STEP), m['door'], .0015)
            g.box((s*(GAP+.012), BACK+.004, (STEP+TOP+.02)/2), (.05, .014, TOP+.02-STEP), m['door'], .003)      # trim over the plaster
        g.box((0, (y0+y1)/2, (2.194+TOP)/2), (1.006, y1-y0, TOP-2.194), m['door'], .002)
        g.box((0, (y0+.004+stop)/2, 2.185), (1.006, stop-y0-.004, .022), m['door'], .0015)
        g.box((0, BACK+.004, TOP+.012), (2*GAP-.026, .0135, .05), m['door'], .003)
        g.box((0, (y0+.004+stop)/2, STEP+.009), (1.004, stop-y0-.004, .02), m['dull'], .002)
        for z in HINGES:
            g.box((PIN[0]-.024, y1+.0016, LOW+z), (.04, .004, .1), m['dull'], .0008)
            for k in (-1, 1):
                g.cylinder((PIN[0], PIN[1], LOW+z+k*.0185), (PIN[0], PIN[1], LOW+z+k*.05), .0075, m['dull'], 14)
                g.cylinder((PIN[0], PIN[1], LOW+z+k*.05), (PIN[0], PIN[1], LOW+z+k*.056), .0085, m['dull'], 14, .004)
        # where the deadbolt and the sliding bolt go in
        g.box((.522, y1+.011, LOW+1.25), (.03, .026, .08), m['dull'], .002)
        g.box((.52, y1+.007, LOW+BOLT), (.026, .018, .032), m['dull'], .002)
    def place(x, z, c):
        return door_uv(.5+x*.9, (z-LOW)*.93, c.y > .06)
    project('Frame', place)


HINGES = (.24, 1.05, 1.86)
BOLT = 1.52
WINDOW = (.3, 1.47, .7, 1.9)
PANELS = [(a, z0, b, z1) for a, b in ((.125, .475), (.515, .865)) for z0, z1 in ((.2, .84), (.9, 1.35))]


def door_uv(x, z, inside):
    return ((x+.025)/2.1+.5*inside, (z+.025)/2.15)


def door(root, m):
    hinge = joint('Door', root, PIN)
    paint = m['door']
    with part('Leaf', hinge, unwrap=False) as g:
        whole = (.003, 0, WIDE, DOOR)
        rects(g, [grow(whole, 0, IN-.003), grow(whole, 0, OUT+.003), grow(whole, -.003, OUT), grow(WINDOW, 0, OUT), grow(WINDOW, 0, IN), grow(whole, -.003, IN)], paint, True)
        for p in PANELS:
            moulding(g, p, .024, OUT, -.008, paint)
            rects(g, [grow(p, -.045, OUT+.003), grow(p, -.062, OUT-.006)], paint)
            moulding(g, p, .018, IN, .004, paint)
        moulding(g, grow(WINDOW, .034, 0), .034, OUT, -.012, paint)
        moulding(g, grow(WINDOW, .03, 0), .03, IN, .008, paint)
        # kick plate, put on later
        g.box((.5, OUT-.001, .085), (.93, .004, .13), paint, .0008)
    project('Leaf', lambda x, z, c: door_uv(x, z, c.y > -.03))

    with part('Window', hinge, unwrap=False) as g:
        a, b, c, d = WINDOW
        g.box(((a+c)/2, -.026, (b+d)/2), (c-a+.004, .006, d-b+.004), m['frost'], 0)
    project('Window')
    with part('Grille', hinge, unwrap=False, smooth_angle=.6) as g:
        y, t = OUT+.006, .009
        for i in range(1, 5):
            x = a+(c-a)*i/5
            g.box((x, y, (b+d)/2), (t, t, d-b+.004), m['iron'], .001)
        for z in (b+.1, d-.1):
            g.box(((a+c)/2, y-.004, z), (c-a+.004, .006, .014), m['iron'], .001)
        mid = (b+d)/2
        for i in (1, 2, 3):      # rings between the bars
            x, big = a+(c-a)*(i+.5)/5, .0375
            g.loft([[(x+(big+.0045*cos(w))*cos(v), y+.0045*sin(w), mid+(big+.0045*cos(w))*sin(v)) for w in (tau*j/6 for j in range(6))]
                    for v in (tau*k/20 for k in range(20))], m['iron'], closed=True)
    project('Grille')

    steel, dull = m['steel'], m['dull']
    with part('Fittings', hinge, unwrap=False, smooth_angle=.5) as g:
        for z in HINGES:
            g.box((.0245, IN+.0013, z), (.041, .0035, .1), dull, .0008)
            g.cylinder((0, 0, z-.0175), (0, 0, z+.0175), .0075, dull, 14)
            for k in (-.03, .03):
                screw(g, .03, IN+.003, z+k, steel, 1)
        for face, way in ((OUT, -1), (IN, 1)):
            f = lambda h: face+way*h
            rects(g, [(LOCK-.022, .86, LOCK+.022, 1.1, f(-.001)), (LOCK-.022, .86, LOCK+.022, 1.1, f(.004)), (LOCK-.018, .864, LOCK+.018, 1.096, f(.0065))], steel)
            disc(g, (LOCK, f(.006), HANDLE), ((.0165, 0), (.0165, .006), (.0135, .009)), steel, 20, way)
            disc(g, (LOCK, f(.006), .925), ((.0088, 0), (.0088, .005), (.008, .006)), dull, 16, way)
            g.box((LOCK, f(.0125), .9235), (.0022, .0015, .009), m['black'], 0)
            for z in (.873, 1.087):
                screw(g, LOCK, f(.0062), z, dull, way)
        # deadbolt: a round cylinder outside, a box with a turn inside
        disc(g, (LOCK, OUT, 1.25), ((.027, -.001), (.027, .004), (.021, .012), (.013, .0125), (.0125, .0105)), steel, 24)
        g.box((LOCK, OUT-.0105, 1.25), (.0024, .0015, .0105), m['black'], 0)
        g.box((.937, IN+.0135, 1.25), (.104, .029, .08), dull, .004)
        disc(g, (.925, IN+.028, 1.25), ((.015, -.001), (.015, .004), (.012, .006)), steel, 18, 1)
        g.box((.925, IN+.04, 1.25), (.008, .014, .03), steel, .002)
        for x in (.895, .978):
            for z in (1.222, 1.278):
                screw(g, x, IN+.028, z, steel, 1, .0035)
        # the sliding bolt, drawn back
        g.box((.885, IN+.0012, BOLT), (.17, .0035, .036), dull, .001)
        for x in (.83, .9, .955):
            g.box((x, IN+.009, BOLT), (.014, .016, .024), dull, .002)
        g.cylinder((.79, IN+.0105, BOLT), (.984, IN+.0105, BOLT), .0055, steel, 12)
        g.cylinder((.865, IN+.0105, BOLT), (.865, IN+.034, BOLT), .004, steel, 10)
        disc(g, (.865, IN+.032, BOLT), ((.005, 0), (.0075, .004), (.0075, .009), (.004, .012)), steel, 14, 1)
        # coat hook
        g.box((.17, IN+.0015, 1.6), (.03, .004, .085), dull, .001)
        tube(g, [(.17, IN+.003, 1.612), (.17, IN+.05, 1.612), (.17, IN+.062, 1.655)], .0042, steel, 8, .02)
        tube(g, [(.17, IN+.003, 1.582), (.17, IN+.032, 1.562), (.17, IN+.036, 1.588)], .0042, steel, 8, .011)
        for p, r in (((.17, IN+.062, 1.656), .0075), ((.17, IN+.036, 1.589), .0065)):
            g.loft([[(p[0]+q*cos(tau*i/10), p[1]+q*sin(tau*i/10), p[2]+h) for i in range(10)] for q, h in ((r*.5, -r*.8), (r, -r*.2), (r*.9, r*.4), (r*.35, r*.9))], steel)
        for z in (1.567, 1.633):
            screw(g, .17, IN+.0035, z, steel, 1, .0035)
    project('Fittings')

    lever = joint('Lever', hinge, (LOCK, 0, HANDLE))
    for name, face, way in (('Outside', OUT, -1), ('Inside', IN, 1)):
        with part('Lever_'+name, lever, unwrap=False, smooth_angle=.9) as g:
            off = face+way*.052
            # round neck, then a bar that is wider than thick and droops a little at the end
            path = [(0, face+way*.008, 0, .009, .009), (0, face+way*.034, 0, .009, .009), (-.004, off-way*.006, 0, .0095, .0095), (-.016, off, 0, .0095, .0085),
                    (-.04, off, .0005, .0105, .007), (-.08, off-way*.001, 0, .0105, .0065), (-.108, off-way*.005, -.002, .0095, .006), (-.12, off-way*.009, -.0035, .006, .004)]
            rings = []
            for i, (x, y, z, tall, thick) in enumerate(path):
                a, b = Vector(path[max(i-1, 0)][:3]), Vector(path[min(i+1, len(path)-1)][:3])
                w = (b-a).normalized()
                up = Vector((0, 0, 1))
                side = w.cross(up).normalized()
                rings.append([Vector((x, y, z))+side*thick*cos(tau*k/14)+up*tall*sin(tau*k/14) for k in range(14)])
            g.loft(rings, steel)
        project('Lever_'+name)
        joint('Grip_'+name, lever, (-.07, off, 0))
    joint('Follow', hinge, (LOCK-.06, OUT-.05, 1.08))
    return hinge, lever


HANDLE = 1.03


def beside(root, m):
    """What hangs on the wall: intercom, number, meter, gas."""
    y = FRONT+.003
    with part('Intercom', root, unwrap=False, smooth_angle=.5) as g:
        x, z = .8, 1.352
        box = lambda w, h, f: (x-w/2, z-h/2, x+w/2, z+h/2, f)
        rects(g, [box(.104, .2, y), box(.104, .2, FRONT-.016), box(.1, .196, FRONT-.019)], m['black'])
        rects(g, [box(.094, .19, FRONT-.018), box(.094, .19, FRONT-.025), box(.09, .186, FRONT-.0275)], m['panel'])
        f = FRONT-.0275
        # rain hood
        g.prism([(-.054, .098), (-.054, .1045), (.054, .1045), (.054, .098)], lambda u, v, d: (x+u, d, z+v), FRONT+.002, FRONT-.04, m['black'])
        # camera window: black glass, ring and lens
        rects(g, [(x-.034, 1.372, x+.034, 1.428, f+.001), (x-.034, 1.372, x+.034, 1.428, f-.0015), (x-.032, 1.374, x+.032, 1.426, f-.0025)], m['black'])
        disc(g, (x, f-.002, 1.4), ((.0165, 0), (.0165, .0035), (.0145, .0045), (.0125, .002)), m['steel'], 24)
        disc(g, (x, f-.0015, 1.4), ((.0122, 0), (.0118, .003), (.0085, .0052), (.004, .0063)), m['lens'], 20)
        for a in (-1, 1):
            for b in (-1, 1):
                disc(g, (x+a*.025, f-.002, 1.4+b*.016), ((.003, 0), (.003, .0012), (.0015, .002)), m['lens'], 8)
        for i in range(6):      # speaker slots
            g.box((x, f, 1.358-.0065*i), (.044-.004*abs(i-2.5), .0016, .0026), m['black'], 0)
        rects(g, [(x-.026, 1.2945, x+.026, 1.3095, f+.001), (x-.026, 1.2945, x+.026, 1.3095, f-.0012)], m['button'])       # name card, empty
        ringed = ((.0125, 0), (.0125, .0025), (.0112, .0035), (.0105, .001))
        disc(g, (x, f, 1.2785), tuple((r*.86, h) for r, h in ringed), m['steel'], 24)
        disc(g, (x, f, 1.2785), ((.0086, 0), (.0086, .003), (.0074, .0042)), m['button'], 20)
        for h in (1.4385, 1.2655):
            for s in (-1, 1):
                screw(g, x+s*.039, f, h, m['dull'], r=.0028)
    project('Intercom')

    with part('House_Number', root, unwrap=False, smooth_angle=.5) as g:
        x, z, w, h = .8, 1.8, .17, .115
        # enamel on sheet steel is never flat: a low cushion
        rects(g, [(x-w/2+k, z-h/2+k, x+w/2-k, z+h/2-k, FRONT+d) for k, d in ((0, -.0006), (0, -.0025), (.006, -.0055), (.03, -.0075))], m['enamel'])
        for sx in (-1, 1):
            g.cylinder((x+sx*.07, FRONT+.004, z), (x+sx*.07, FRONT-.0004, z), .006, m['dull'], 8)
            screw(g, x+sx*.07, FRONT-.0062, z, m['dull'], r=.004)
    project('House_Number', lambda u, v, c: ((u-.715)/.17, (v-1.7425)/.115))

    with part('Meter_Box', root, unwrap=False) as g:
        x, z, w, h, d = -1.75, 1.42, .36, .52, .17
        f = FRONT-d
        paint = m['box']
        g.box((x, (y+f)/2, z), (w, y-f, h), paint, .004)
        g.box((x, f-.006, z-.004), (w-.02, .014, h-.028), paint, .003)
        g.prism([(0, 0), (d+.035, -.02), (d+.035, -.012), (0, .012)], lambda a, b, c: (c, y-a, z+h/2+.0035+b+.004), x-w/2-.012, x+w/2+.012, paint)     # little roof
        f -= .013
        win = (x-.085, z+.03, x+.085, z+.17)
        moulding(g, win, .014, f, -.005, m['black'])
        rects(g, [grow(win, -.012, f+.001), grow(win, -.012, f-.0008)], m['white'])
        rects(g, [(x-.045, z+.095, x+.045, z+.125, f), (x-.045, z+.095, x+.045, z+.125, f-.002)], m['black'])
        for i in range(5):
            g.box((x-.034+.017*i, f-.002, z+.11), (.011, .0016, .019), m['white'], 0)
        g.box((x, f-.001, z+.065), (.09, .0016, .009), m['dull'], 0)
        for k in (-.17, .17):
            g.cylinder((x-w/2+.008, f+.002, z+k-.03), (x-w/2+.008, f+.002, z+k+.03), .006, m['dull'], 10)
        disc(g, (x+w/2-.035, f, z-.03), ((.013, -.001), (.013, .004), (.01, .006)), m['steel'], 16)
        g.box((x+w/2-.035, f-.0065, z-.03), (.003, .0015, .012), m['black'], 0)
        tri = lambda k, a, b, c: g.prism([(-.04*k, -.023*k), (.04*k, -.023*k), (0, .046*k)], lambda u, v, t: (x+u, t, z-.13+v), a, b, m[c])
        tri(1, f+.001, f-.001, 'black')
        tri(.82, f, f-.0018, 'warn')
        g.prism([(-.002, -.013), (.009, .006), (.0025, .006), (.005, .021), (-.008, .0005), (-.0015, .0005)], lambda u, v, t: (x+u, t, z-.128+v), f-.001, f-.0026, m['black'])
        # louvres
        for i in range(4):
            g.box((x, f-.001, z-.196-.012*i), (.1, .005, .004), paint, .001)
    project('Meter_Box')
    with part('Meter_Conduit', root, unwrap=False, smooth_angle=.8) as g:
        cy = FRONT-.02
        tube(g, [(-1.82, cy-.04, 1.67), (-1.82, cy, 1.8), (-1.82, cy, 3.125)], .0125, m['dull'], 10, .05)
        tube(g, [(-1.67, cy-.04, 1.67), (-1.67, cy, 1.76), (-1.662, cy+.002, 2.4), (-1.672, cy, 3.125)], .0055, m['cable'], 6, .05)
        for h in (1.95, 2.45, 2.95):
            g.box((-1.82, FRONT-.016, h), (.05, .037, .016), m['dull'], .001)
            g.box((-1.668, FRONT-.011, h+.03), (.018, .03, .008), m['dull'], .001)
    project('Meter_Conduit')

    with part('Gas_Pipe', root, unwrap=False, smooth_angle=.8) as g:
        x, off, r, up = -.92, FRONT-.056, .0168, 2.71
        pipe = m['gas']
        tube(g, [(x, off, 0), (x, off, up), (-2.56, off, up+.012), (-2.56, MORTAR+.01, up+.012)], r, pipe, 14, .045)
        for z in (.62, 1.18, 1.36, up-.07):      # sockets and the nuts of the valve
            g.cylinder((x, off, z-.016), (x, off, z+.016), .0225, pipe, 6 if 1 < z < 1.5 else 14)
        g.cylinder((x-.075, off, up+.0005), (x-.045, off, up+.0003), .0225, pipe, 14)
        g.loft([[(x+q*cos(tau*i/16), off+q*sin(tau*i/16), 1.27+h) for i in range(16)] for q, h in ((.02, -.08), (.03, -.045), (.034, 0), (.03, .045), (.02, .08))], m['steel'])
        g.cylinder((x, off-.02, 1.27), (x, off-.052, 1.27), .009, m['steel'], 10)
        g.box((x-.005, off-.051, 1.215), (.022, .005, .15), m['red'], .0015)
        g.cylinder((x, off-.048, 1.27), (x, off-.058, 1.27), .011, m['steel'], 6)
        for h in (.82, 1.75, 2.45):
            for z in (h,):
                g.cylinder((x, off, z-.011), (x, off, z+.011), r+.0028, m['dull'], 14)
                g.box((x, (off-r+FRONT)/2+.02, z), (.012, .04, .02), m['dull'], .001)
                g.box((x, FRONT-.002, z), (.07, .006, .022), m['dull'], .001)
        for a in (-1.5, -2.2):
            g.cylinder((a-.011, off, up+.005), (a+.011, off, up+.005), r+.0028, m['dull'], 14)
            g.box((a, (off+FRONT)/2+.008, up+.005), (.02, .05, .012), m['dull'], .001)
        disc(g, (-2.56, FRONT+.001, up+.012), ((.034, 0), (.034, .004), (.02, .007)), m['dull'], 18)
    project('Gas_Pipe', lambda x, z, c: (x*2, z*2))


def build(directory):
    m = surfaces()
    wear(m)
    root = joint('BrickHouseFront')
    wall(root, m)
    frame(root, m)
    hinge, lever = door(root, m)
    beside(root, m)
    close = joint('Closeup', root, (.62, FRONT-.02, 1.27))
    close['hh'] = .42

    bpy.context.scene.frame_end = 105
    down = -radians(38)
    animate(lever, 'rotation_euler', [(0, (0, 0, 0)), (3, (0, 0, 0)), (10, (0, down, 0)), (19, (0, down, 0)), (25, (0, radians(3), 0)), (29, (0, 0, 0))])
    # a heavy steel leaf: it lags behind the push, goes a little too far and comes back
    glide(hinge, 'rotation_euler', (0, 0, radians(85)), 9, 52, stiff=10, damp=.55)
    export(root, directory, budget=40000, animated=True, checks=[('moves', 'Grip_Outside', 1.1), ('moves', 'Grip_Inside', 1.1)])
