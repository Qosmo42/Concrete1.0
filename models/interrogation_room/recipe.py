"""A police interview room and the corridor side of its door. Brief: brief.md
Realistic, not chunky: small bevels, painted wear. Front faces -y; the door is in the back wall.
SHAPE=open leaves the front and right walls out, for the review only."""
from math import cos, exp, pi, radians, sin, tau
import os
from tempfile import TemporaryDirectory
import bpy
import numpy as np
from shab_modeling import animate, export, joint, lathe, material, part
from shab_modeling.paint import crack, grain, mix, paint_simple, project, put, rgb, step
from shab_modeling.parts import tube

X, Y, H = 1.8, 1.6, 2.8              # half the room across, half its depth, its height
T, TB = .2, .25                      # walls; the back wall with the door
ROOMB, CORB = Y+.125, Y+.127         # the back wall is two layers: room plaster to ROOMB, corridor plaster from CORB
BACKF = Y+TB                         # the corridor face
CW, CD = 2.4, 2.0                    # half the corridor wall's width, the corridor floor's depth
D0, D1, DT = -1.4, -.4, 2.15         # the door hole: from, to, top
J = .04                              # jamb lining
LEAF_W, LEAF_T, LEAF_Z = .91, .045, .014
HINGE = (D0+J+.003, Y)               # the pin, at the room face (it opens into the room)
WIN = (.345, .565, 1.40, 1.72)       # the door window in the leaf: x0, x1, z0, z1
WY0, WY1, WZ0, WZ1 = -.2, .8, 2.05, 2.45     # the high window in the left wall
CLOCK = (.75, 2.2)                   # x, z on the back wall
SWITCH = (-.22, 1.35)
LAMP_TOP, RIM = H-.025, 1.9
SWING, SETTLE, REST = 6, 120, 30     # degrees, frames, frames held at the end
OPEN = os.environ.get('SHAPE') == 'open'


def surfaces():
    flat = lambda n, c, r, m=0, e=0: material(n, c, metallic=m, roughness=r, emission=e)
    mats = dict(
        wall=flat('Room_Plaster', '#a7b2a0', .85), cracked=flat('Room_Plaster_Back', '#a7b2a0', .85),
        corridor=flat('Corridor_Plaster', '#d9d2bf', .85), floor=flat('Room_Cement', '#8d8a82', .85),
        tiles=flat('Corridor_Mosaic', '#9a958b', .6), ceiling=flat('Ceiling_Plaster', '#d8d5ca', .9),
        door=flat('Door_Paint', '#6b7472', .5, .3), steel=flat('Worn_Steel', '#8a8a84', .38, .8),
        dark=flat('Dark_Steel', '#2b2d2c', .55, .4), black=flat('Black_Plastic', '#1d1d1c', .45),
        enamel=flat('Lamp_Enamel', '#3e5a4b', .3, .2), white=flat('Enamel_White', '#ece9df', .3),
        bulb=flat('Bulb_Glow', '#fff0cf', .2, 0, 6), frosted=flat('Frosted_Glass', '#e3e8e2', .3, 0, 1.2),
        clockface=flat('Clock_Face', '#efede6', .5), clockrim=flat('Clock_Rim', '#5a5d5a', .45),
        wood=flat('Bench_Wood', '#7a5a3c', .6), frame=flat('Bench_Frame', '#3d4440', .5, .4),
        switch=flat('Switch_Plastic', '#e2dccb', .45), conduit=flat('Conduit', '#c4c0b3', .55))
    glass = material('Wired_Glass', '#c9d6cf', roughness=.08)
    glass.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .3
    glass.surface_render_method = 'BLENDED'
    mats['glass'] = glass
    wear(mats)
    return mats


# Pictures: arrays are [up, along]. Where the wear goes is written down; only the grain is seeded.

def paint_wall(folder, m, cracked):
    """3.6 m along (x from -1.8 seen from inside), 2.8 m up. The back wall's copy has the crack and the switch smudge."""
    rng = np.random.default_rng(71)
    h, w = 1194, 1536
    z, x = (np.arange(h)/h*H)[:, None]+np.zeros((1, w)), (np.arange(w)/w*3.6-1.8)[None]+np.zeros((h, 1))
    soft, mid, fine = grain(rng, h, w, 5, 6, 5), grain(rng, h, w, 30, 36, 4), grain(rng, h, w, 300, 360, 2)
    line = 1.35+.003*(mid-.5)
    top = mix(np.broadcast_to(rgb('#a5b19f'), (h, w, 3)), rgb('#b2bcaa'), step(.3, .7, soft))
    dado = mix(np.broadcast_to(rgb('#768a7c'), (h, w, 3)), rgb('#82958a'), step(.3, .7, soft))
    color = np.where((z < line)[..., None], dado, top)*(.95+.1*fine)[..., None]
    color = mix(color, rgb('#4b5d50'), np.exp(-((z-line-.01)/.008)**2))
    color = mix(color, rgb('#9c9887'), step(1.9, 2.8, z)*step(.4, .8, soft)*.35)        # grey towards the ceiling
    patch = step(.0, .06, .25-np.maximum(np.abs(x-1.45)/1.2, np.abs(z-1.75))*1.6)      # a filled hole, painted a shade off
    color = mix(color, rgb('#b6bfae'), patch*.8)
    chairs = np.exp(-((z-.86)/.06)**2)*step(.62, .72, grain(rng, h, w, 120, 8, 3))       # chair backs pushed to the wall
    boots = (1-step(.04, .3, z))*step(.55, .7, grain(rng, h, w, 60, 40, 3))
    color = mix(color, rgb('#4d5249'), np.clip(chairs*.35+boots*.4, 0, 1))
    chips = step(.8, .82, mid*.6+grain(rng, h, w, 90, 90, 3)*.4)*(.3+.7*(1-step(.2, 1.3, z)))
    color = mix(color, rgb('#c3bba6'), chips*.9)
    dust = 1-step(0, .07, z+.04*(soft-.5))
    color = mix(color, rgb('#7f786a'), dust*.7)
    height = fine*.8+mid*2-chips*2+patch*.6
    if cracked:
        hands = np.exp(-(((x-SWITCH[0])/.09)**2+((z-SWITCH[1])/.12)**2))*step(.4, .6, fine)    # fingers round the switch
        hands += np.exp(-(((x-D1-.06)/.06)**2+((z-1.05)/.25)**2))*step(.45, .6, fine)          # a hand on the wall by the latch
        color = mix(color, rgb('#5b5e52'), np.clip(hands, 0, 1)*.5)
        a = lambda xx: (xx+1.8)/3.6*w
        r = lambda zz: zz/H*h
        lines = crack(h, w, [(r(.9), a(1.28)), (r(1.6), a(1.18)), (r(2.2), a(1.3)), (r(h*H/h-.002), a(1.22))], 1.4, rng)
        lines += crack(h, w, [(r(1.75), a(1.2)), (r(1.95), a(1.42))], 1.0, rng)                 # one short branch
        lines = np.clip(lines, 0, 1)
        stain = np.exp(-((x-1.25)/.12)**2)*step(1.9, 2.75, z+.2*(mid-.5))                      # a little water came through
        color = mix(color, rgb('#988a6a'), stain*.3)*(1-.5*lines)[..., None]
        height = height-lines*1.6
    put(folder, m, color, height, .78-.2*(z < line)+.12*dust)


def paint_corridor(folder, m):
    """4.8 m along (x from -2.4, seen from the corridor, so x runs right to left), 2.8 m up: cream over a grey-green dado."""
    rng = np.random.default_rng(72)
    h, w = 1024, 1756
    z, x = (np.arange(h)/h*H)[:, None]+np.zeros((1, w)), (np.arange(w)/w*4.8-2.4)[None]+np.zeros((h, 1))
    soft, mid, fine = grain(rng, h, w, 5, 8, 5), grain(rng, h, w, 30, 50, 4), grain(rng, h, w, 300, 500, 2)
    line = 1.2+.003*(mid-.5)
    top = mix(np.broadcast_to(rgb('#d6cfbb'), (h, w, 3)), rgb('#e0dac8'), step(.3, .7, soft))
    dado = mix(np.broadcast_to(rgb('#7d8f80'), (h, w, 3)), rgb('#889a8b'), step(.3, .7, soft))
    color = np.where((z < line)[..., None], dado, top)*(.95+.1*fine)[..., None]
    color = mix(color, rgb('#4d5d50'), np.exp(-((z-line-.01)/.008)**2))
    bench = step(-.05, .1, x)*(1-step(1.25, 1.4, x))
    rub = bench*(np.exp(-((z-.86)/.05)**2)*.5+np.exp(-((z-1.2)/.1)**2)*step(.45, .6, mid)*.45)   # backs and heads of people waiting
    boots = (1-step(.04, .3, z))*step(.55, .7, grain(rng, h, w, 60, 50, 3))
    color = mix(color, rgb('#56574d'), np.clip(rub+boots*.4, 0, 1))
    chips = step(.8, .82, mid*.6+grain(rng, h, w, 90, 140, 3)*.4)*(1-step(.2, 1.1, z))
    color = mix(color, rgb('#c9c1ab'), chips*.9)
    dust = 1-step(0, .07, z+.04*(soft-.5))
    color = mix(color, rgb('#857d6c'), dust*.7)
    put(folder, m, color, fine*.8+mid*2-chips*2, .8-.25*(z < line)+.1*dust)


def paint_floor(folder, m):
    """The room's cement, 3.6 x 3.2 m: trowel marks, worn dark where the table and chairs stand, scrapes, dust at the walls."""
    rng = np.random.default_rng(73)
    h, w = 1138, 1280
    y, x = (np.arange(h)/h*3.2-Y)[:, None]+np.zeros((1, w)), (np.arange(w)/w*3.6-X)[None]+np.zeros((h, 1))
    soft, mid, fine = grain(rng, h, w, 6, 7, 5), grain(rng, h, w, 40, 45, 4), grain(rng, h, w, 400, 450, 2)
    color = mix(np.broadcast_to(rgb('#8a877f'), (h, w, 3)), rgb('#9c988e'), step(.3, .7, soft))*(.9+.2*fine)[..., None]
    trowel = step(.55, .7, grain(rng, h, w, 25, 4, 3))*.5
    worn = np.exp(-((x/1.1)**2+(y/.95)**2)**2)
    color = mix(color, rgb('#6d6a63'), worn*.55)
    scrapes = worn*step(.7, .76, grain(rng, h, w, 300, 6, 2))                       # chair legs, mostly front to back
    stains = step(.62, .72, grain(rng, h, w, 9, 10, 3))
    color = mix(mix(color, rgb('#5d5951'), stains*.3), rgb('#b0aa9c'), scrapes*.5)
    edge = np.minimum(X-np.abs(x), Y-np.abs(y))
    dust = 1-step(.0, .12, edge+.03*(mid-.5))
    lines = np.clip(crack(h, w, [(.1*h, .62*w), (.45*h, .7*w), (.8*h, .66*w)], 1.3, rng), 0, 1)
    color = mix(color, rgb('#a39a88'), dust*.6)*(1-.45*lines)[..., None]
    put(folder, m, color, fine*.3+mid*.5+trowel-lines*1.5, .9-.3*worn+.05*dust)


def paint_tiles(folder, m):
    """Corridor mosaic, 4.8 x 2 m of 40 cm tiles: grey chips in cement, a worn path along the wall."""
    rng = np.random.default_rng(74)
    h, w = 512, 1228
    y, x = (np.arange(h)/h*CD)[:, None]+np.zeros((1, w)), (np.arange(w)/w*4.8-CW)[None]+np.zeros((h, 1))
    soft, fine = grain(rng, h, w, 4, 9, 4), grain(rng, h, w, 200, 480, 2)
    chips = step(.6, .63, grain(rng, h, w, 160, 380, 2))
    color = mix(np.broadcast_to(rgb('#a29d92'), (h, w, 3)), rgb('#5f5d58'), chips*.8)*(.92+.16*soft)[..., None]
    gx = np.exp(-((((x+CW+.2) % .4)-.2)/.0025)**2)
    gy = np.exp(-((((y+.2) % .4)-.2)/.0025)**2)
    grout = np.maximum(gx, gy)
    path = np.exp(-((y-.9)/.45)**2)
    color = mix(color, rgb('#6e6a62'), grout*.8)*(1-.08*path)[..., None]
    put(folder, m, color, fine*.4-grout*2, .55-.2*path+.3*grout)


def paint_door(folder, m):
    """The leaf, 1 x 2.2 m in its own metres from the hinge: grey paint, rubbed at the lever, kicked and rusting at the foot."""
    rng = np.random.default_rng(75)
    h, w = 1126, 512
    z, x = (np.arange(h)/h*2.2)[:, None]+np.zeros((1, w)), (np.arange(w)/w)[None]+np.zeros((h, 1))
    soft, mid, fine = grain(rng, h, w, 6, 3, 4), grain(rng, h, w, 40, 18, 4), grain(rng, h, w, 400, 180, 2)
    color = mix(np.broadcast_to(rgb('#666f6d'), (h, w, 3)), rgb('#727b78'), step(.3, .7, soft))*(.94+.12*fine)[..., None]
    runs = step(.55, .7, grain(rng, h, w, 4, 60, 3))*.25                           # old brush runs, up and down
    hand = np.exp(-(((x-.84)/.07)**2+((z-1.0)/.12)**2))*step(.45, .6, mid*.5+fine*.5)
    bare = np.clip(hand+step(.74, .78, mid*.7+fine*.3)*.6, 0, 1)
    rust = (1-step(.0, .14, z+.05*(mid-.5)))*step(.4, .6, mid)
    kicks = (1-step(.15, .45, z))*step(.62, .7, grain(rng, h, w, 30, 20, 3))
    color = mix(mix(mix(color, rgb('#9a9a93'), bare*.8), rgb('#3c3d38'), kicks*.45), rgb('#6a4228'), rust*.8)
    put(folder, m, color, fine+mid-bare+runs, .5-.25*bare+.35*rust)


def wear(m):
    with TemporaryDirectory() as folder:
        paint_wall(folder, m['wall'], False)
        paint_wall(folder, m['cracked'], True)
        paint_corridor(folder, m['corridor'])
        paint_floor(folder, m['floor'])
        paint_tiles(folder, m['tiles'])
        paint_door(folder, m['door'])
        paint_simple(folder, m['ceiling'], 76, '#d6d3c8', '#c6c1b3', '#9a9488', bump=.15)
        paint_simple(folder, m['wood'], 77, '#7a5a3c', '#a07c55', '#4a3524', bump=.6)       # varnish worn pale on the edges
        paint_simple(folder, m['frame'], 78, '#3d4440', '#6e6d66', '#4b3a2c')


def wall_uv(name, along=3.6, left=-X):
    project(name, lambda u, z, middle: ((u-left)/along, z/H))


# The building

def floors(root, m):
    with part('Floor', root, unwrap=False) as g:
        g.box((0, 0, -.05), (2*X, 2*Y, .1), m['floor'], 0)
    project('Floor', lambda u, z, middle: ((u+X)/3.6, (z+Y)/3.2))         # the top: z here is y
    with part('Threshold', root, segments=1, unwrap=False) as g:          # steel plate under the door
        g.box(((D0+D1)/2, (Y+BACKF)/2, -.021), (D1-D0, TB, .058), m['steel'], .003)
    project('Threshold')


def walls(root, m):
    hole = lambda g, x0, x1, y0, y1, mat: (
        g.box(((-X-T+x0)/2, (y0+y1)/2, H/2), (x0+X+T, y1-y0, H), mat, 0),
        g.box(((x1+X+T)/2, (y0+y1)/2, H/2), (X+T-x1, y1-y0, H), mat, 0),
        g.box(((x0+x1)/2, (y0+y1)/2, (DT+H)/2), (x1-x0, y1-y0, H-DT), mat, 0))
    node = joint('Walls', root)
    with part('Wall_Back', node, unwrap=False) as g:                      # room layer: plaster with the crack
        hole(g, D0, D1, Y, ROOMB, m['cracked'])
    wall_uv('Wall_Back')
    with part('Wall_Left', node, unwrap=False) as g:
        x = -X-T/2
        g.box((x, (-Y-T+WY0)/2, H/2), (T, WY0+Y+T, H), m['wall'], 0)
        g.box((x, (WY1+Y)/2, H/2), (T, Y-WY1, H), m['wall'], 0)
        g.box((x, (WY0+WY1)/2, WZ0/2), (T, WY1-WY0, WZ0), m['wall'], 0)
        g.box((x, (WY0+WY1)/2, (WZ1+H)/2), (T, WY1-WY0, H-WZ1), m['wall'], 0)
    project('Wall_Left', lambda u, z, middle: ((u+1.0)/3.6, z/H))          # u is -y here: shift so the patch is not under the window
    if not OPEN:
        front = joint('Wall_Front', root)
        with part('Wall_Front_Plaster', front, unwrap=False) as g:
            g.box((0, -Y-T/2, H/2), (2*X+2*T, T, H), m['wall'], 0)
        wall_uv('Wall_Front_Plaster', left=-X+.9)
        right = joint('Wall_Right', root)
        with part('Wall_Right_Plaster', right, unwrap=False) as g:
            g.box((X+T/2, 0, H/2), (T, 2*Y, H), m['wall'], 0)
        wall_uv('Wall_Right_Plaster', left=-X+1.7)
    with part('Skirting', node, segments=1, unwrap=False) as g:            # a dark cement band, 10 cm, broken at the door
        k, s = .012, .1
        g.box((-X+k/2, 0, s/2), (k, 2*Y, s), m['dark'], .003)
        if not OPEN:
            g.box((X-k/2, 0, s/2), (k, 2*Y, s), m['dark'], .003)
            g.box((0, -Y+k/2, s/2), (2*X-2*k-.004, k, s), m['dark'], .003)
        for x0, x1 in ((-X+k+.002, D0-.06), (D1+.06, X-(k+.002 if not OPEN else 0))):
            g.box(((x0+x1)/2, Y-k/2, s/2), (x1-x0, k, s), m['dark'], .003)
    project('Skirting')
    with part('Window_High', node, segments=1, unwrap=False) as g:          # frosted, at the outer face; a grille at the room face
        xo = -X-T
        g.box((xo+.03, (WY0+WY1)/2, (WZ0+WZ1)/2), (.006, WY1-WY0, WZ1-WZ0), m['frosted'], 0)
        for y in (WY0+.02, WY1-.02, (WY0+WY1)/2):
            g.box((xo+.045, y, (WZ0+WZ1)/2), (.03, .04 if y != (WY0+WY1)/2 else .03, WZ1-WZ0), m['dark'], .003)
        for z in (WZ0+.02, WZ1-.02):
            g.box((xo+.045, (WY0+WY1)/2, z), (.03, WY1-WY0, .04), m['dark'], .003)
        g.box((-X-.02, (WY0+WY1)/2, WZ0-.012), (.06, WY1-WY0+.1, .024), m['wall'], .005)   # a plaster sill lip
        for y in np.linspace(WY0+.08, WY1-.08, 7):                          # grille: round bars through two flats
            g.cylinder((-X-.03, y, WZ0+.004), (-X-.03, y, WZ1-.004), .007, m['dark'], 8)
        for z in (WZ0+.1, WZ1-.1):
            g.box((-X-.03, (WY0+WY1)/2, z), (.008, WY1-WY0-.008, .03), m['dark'], .002)
    project('Window_High')


def corridor(root, m):
    node = joint('Corridor', root)
    with part('Corridor_Wall', node, unwrap=False) as g:
        x0, x1 = D0, D1
        g.box(((-CW+x0)/2, (CORB+BACKF)/2, H/2), (x0+CW, BACKF-CORB, H), m['corridor'], 0)
        g.box(((x1+CW)/2, (CORB+BACKF)/2, H/2), (CW-x1, BACKF-CORB, H), m['corridor'], 0)
        g.box(((x0+x1)/2, (CORB+BACKF)/2, (DT+H)/2), (x1-x0, BACKF-CORB, H-DT), m['corridor'], 0)
    wall_uv('Corridor_Wall', 4.8, -CW)
    with part('Corridor_Floor', node, unwrap=False) as g:
        g.box((0, BACKF+CD/2, -.05), (2*CW, CD, .1), m['tiles'], 0)
    project('Corridor_Floor', lambda u, z, middle: ((u+CW)/4.8, (z-BACKF)/CD))
    with part('Corridor_Skirting', node, segments=1, unwrap=False) as g:   # tile skirting, broken at the door
        for x0, x1 in ((-CW, D0-.06), (D1+.06, CW)):
            g.box(((x0+x1)/2, BACKF+.006, .05), (x1-x0, .012, .1), m['tiles'], .003)
    project('Corridor_Skirting', lambda u, z, middle: ((u+CW)/4.8, z/CD))
    bench(node, m)


def bench(root, m):
    """A waiting bench: two seat slats and two back slats on a square-tube frame, three legs, against the wall."""
    x0, x1 = .0, 1.3
    yb = BACKF+.003
    with part('Bench_Frame', root, segments=1, unwrap=False) as g:
        for x in (x0+.08, (x0+x1)/2, x1-.08):
            g.box((x, yb+.05, .2), (.03, .03, .4), m['frame'], .003)               # back leg, to the back rest
            g.box((x, yb+.05, .66), (.03, .03, .5), m['frame'], .003)
            g.box((x, yb+.37, .2), (.03, .03, .4), m['frame'], .003)               # front leg
            g.box((x, yb+.21, .415), (.03, .35, .03), m['frame'], .003)            # seat bearer
            g.box((x, yb+.21, .025), (.026, .29, .02), m['frame'], .003)           # foot rail
        g.box(((x0+x1)/2, yb+.37, .14), (x1-x0-.13, .025, .025), m['frame'], .003)
        for x in (x0+.08, (x0+x1)/2, x1-.08):                                      # feet
            for y in (yb+.05, yb+.37):
                g.box((x, y, .004), (.04, .04, .008), m['black'], .002)
    project('Bench_Frame')
    with part('Bench_Wood', root, segments=1, unwrap=False) as g:
        for k, (y, w) in enumerate(((yb+.12, .15), (yb+.29, .15))):
            g.box(((x0+x1)/2+(.004, -.003)[k], y, .442), (x1-x0, w, .025), m['wood'], .005)
        for z, w in ((.62, .12), (.8, .1)):
            g.box(((x0+x1)/2, yb+.031, z), (x1-x0-.02, .022, w), m['wood'], .005)
        for x in np.linspace(x0+.04, x1-.04, 6):                                   # carriage bolt heads on the seat
            for y in (yb+.12, yb+.29):
                g.cylinder((x, y, .4535), (x, y, .4575), .007, m['steel'], 8)
    project('Bench_Wood', lambda u, z, middle: (u*.7, z*.7))


def ceiling(root, m):
    node = joint('Ceiling', root)
    with part('Ceiling_Slab', node, unwrap=False) as g:
        g.box((0, (-Y-T+ROOMB)/2, H+.1), (2*X+2*T, ROOMB+Y+T, .2), m['ceiling'], 0)
    project('Ceiling_Slab', lambda u, z, middle: (u/2, z/2))
    with part('Rose', node, unwrap=False, smooth_angle=.7) as g:
        lathe(g, [(.045, H), (.045, H-.018), (.038, H-.026), (.012, H-.026), (.012, H-.03)], m['switch'], 20)
    project('Rose')
    lamp(root, m)


def lamp(root, m):
    """The pendant: cable, bakelite holder, green enamel shade white inside, a bulb. The pin is the rose."""
    node = joint('Lamp', root, (0, 0, LAMP_TOP))
    drop = LAMP_TOP-RIM                       # pin to rim
    with part('Lamp_Cable', node, unwrap=False, smooth_angle=.7) as g:
        g.cylinder((0, 0, -.005), (0, 0, -drop+.21), .0035, m['black'], 8)
    with part('Lamp_Shade', node, unwrap=False, smooth_angle=.6) as g:
        z = lambda k: -drop+k                 # heights above the rim
        lathe(g, [(.006, z(.24)), (.016, z(.235)), (.017, z(.2)), (.022, z(.195)), (.022, z(.15))], m['black'], 16)   # holder
        lathe(g, [(.028, z(.16)), (.045, z(.15)), (.11, z(.09)), (.175, z(.025)), (.195, z(.006)),
                  (.198, z(0)), (.19, z(.003)), (.17, z(.02)), (.105, z(.082)), (.042, z(.142)), (.026, z(.152))], m['enamel'], 32)
        lathe(g, [(.186, z(.008)), (.167, z(.024)), (.103, z(.084)), (.041, z(.143)), (.025, z(.15))], m['white'], 32)
        lathe(g, [(.012, z(.152)), (.02, z(.14)), (.036, z(.115)), (.034, z(.085)), (.018, z(.068)), (.005, z(.066))], m['bulb'], 16)
    project('Lamp_Cable')
    project('Lamp_Shade')
    joint('Follow', node, (0, 0, -drop+.05))


def swing(node):
    """Starts 6 degrees out and dies away: a pendulum of the shade's length, side to side with a little ellipse."""
    length = LAMP_TOP-RIM-.05
    w = (9.81/length)**.5
    keys = []
    for f in range(SETTLE+REST+1):
        t = f/30
        fade = min(1, (SETTLE-f)/20) if f < SETTLE else 0
        fade = fade*fade*(3-2*fade)
        a = radians(SWING)*exp(-t/1.15)*fade
        keys.append((f, (.2*a*sin(w*t), a*cos(w*t), 0)))
    animate(node, 'rotation_euler', keys)


def wall_details(root, m):
    with part('Switch', root, segments=1, unwrap=False, smooth_angle=.6) as g:   # a switch plate and the conduit up and over to the rose
        x, z = SWITCH
        g.box((x, Y-.006, z), (.08, .012, .08), m['switch'], .003)
        g.box((x, Y-.014, z), (.024, .006, .034), m['switch'], .002)
        tube(g, [(x, Y-.011, z+.042), (x, Y-.011, H-.011), (x, Y-.3, H-.011), (x, .0, H-.011), (-.046, 0, H-.011)], .009, m['conduit'], 8, .06)
        for zz in (1.7, 2.3):
            g.box((x, Y-.011, zz), (.03, .022, .014), m['conduit'], .002)                   # saddles
        for yy in (.9, .35):
            g.box((x, yy, H-.011), (.03, .014, .022), m['conduit'], .002)
    project('Switch')
    clock = joint('Clock', root, (CLOCK[0], Y, CLOCK[1]))
    clock.rotation_euler = (pi/2, 0, 0)        # its z is out of the wall, its y up
    with part('Clock_Body', clock, unwrap=False, smooth_angle=.6) as g:
        lathe(g, [(.15, .0), (.155, .012), (.157, .03), (.15, .042), (.14, .044), (.136, .036), (.134, .02)], m['clockrim'], 40)
        lathe(g, [(.137, .032), (.137, .034)], m['clockface'], 40)
    with part('Clock_Hands', clock, segments=1, unwrap=False) as g:
        for k in range(60):                    # ticks, long at the hours
            t = tau*k/60
            long = k % 5 == 0
            r = .12 if long else .125
            g.box((r*sin(t), r*cos(t), .035), (.006 if long else .002, .022 if long else .01, .0016), m['black'], 0)
        for ang, length, wid, dz in ((tau*(4+35/60)/12, .075, .009, .038), (tau*35/60, .115, .006, .04), (tau*12/60, .12, .002, .042)):
            c, s = cos(ang), sin(ang)
            g.bar((-s*.02, -c*.02, dz), (s*length, c*length, dz), wid, .0016, m['black'] if wid > .003 else m['enamel'])
        g.cylinder((0, 0, .034), (0, 0, .044), .006, m['black'], 12)
    project('Clock_Body')
    project('Clock_Hands')


def door(root, m):
    side = joint('Door_Side', root)
    yr, yc = Y, BACKF
    with part('Door_Frame', side, segments=1, unwrap=False) as g:
        for x in (D0+J/2, D1-J/2):                                                       # jamb linings, the wall's depth
            g.box((x, (yr+yc)/2, DT/2), (J, yc-yr, DT), m['door'], 0)
        g.box(((D0+D1)/2, (yr+yc)/2, DT-J/2), (D1-D0-2*J, yc-yr, J), m['door'], 0)
        for y, k in ((yr, -1), (yc, 1)):                                                 # face strips both sides
            for x in (D0-.025, D1+.025):
                g.box((x, y+k*.004, (DT+.05)/2), (.05, .008, DT+.05), m['door'], .002)
            g.box(((D0+D1)/2, y+k*.004, DT+.025), (D1-D0, .008, .05), m['door'], .002)
        stop = yr+LEAF_T                                                                  # the leaf shuts against this
        for x in (D0+J+.0075, D1-J-.0075):
            g.box((x, stop+.008, (DT-J)/2), (.015, .016, DT-J), m['door'], .002)
        g.box(((D0+D1)/2, stop+.008, DT-J-.0075), (D1-D0-2*J, .016, .015), m['door'], .002)
        g.box((D1-J-.0015, yr+.02, 1.0), (.003, .03, .1), m['steel'], .001)          # strike plate
        g.box(((D0+D1)/2+.2, yr-.02, DT+.035), (.06, .024, .04), m['dark'], .004)        # closer shoe on the head strip
    project('Door_Frame', lambda u, z, middle: (u-D0, z/2.2))
    node = joint('Door', side, (HINGE[0], HINGE[1], 0))
    x0, x1, z0, z1 = WIN
    w, t = LEAF_W, LEAF_T
    top = LEAF_Z+2.09
    with part('Door_Leaf', node, segments=1, unwrap=False) as g:
        my = t/2
        g.box((x0/2, my, (LEAF_Z+top)/2), (x0, t, top-LEAF_Z), m['door'], .004)
        g.box(((x1+w)/2, my, (LEAF_Z+top)/2), (w-x1, t, top-LEAF_Z), m['door'], .004)
        g.box(((x0+x1)/2, my, (LEAF_Z+z0)/2), (x1-x0, t, z0-LEAF_Z), m['door'], 0)
        g.box(((x0+x1)/2, my, (z1+top)/2), (x1-x0, t, top-z1), m['door'], 0)
        for y, k in ((0, -1), (t, 1)):                                                   # glass beads, both faces
            for x in (x0-.01, x1+.01):
                g.box((x, y+k*.005, (z0+z1)/2), (.02, .01, z1-z0+.04), m['door'], .002)
            for z in (z0-.01, z1+.01):
                g.box(((x0+x1)/2, y+k*.005, z), (x1-x0, .01, .02), m['door'], .002)
            g.box((w/2, y+k*.0008, .14), (w-.06, .0016, .25), m['steel'], .0008)         # kick plates
            for x in (.05, w-.05):
                for z in (.035, .245):
                    g.cylinder((x, y+k*.0016, z), (x, y+k*.0028, z), .004, m['steel'], 6)
            hx = w-.065                                                                  # lever and keyhole plate, latch side
            g.box((hx, y+k*.003, .97), (.05, .006, .2), m['steel'], .002)
            g.cylinder((hx, y+k*.006, 1.04), (hx, y+k*.05, 1.04), .009, m['steel'], 10)
            g.bar((hx+.004, y+k*.05, 1.04), (hx-.115, y+k*.055, 1.035), .022, .016, m['steel'])
            g.box((hx, y+k*.0055, .92), (.008, .005, .02), m['dark'], 0)
        for z in (.25, 1.05, 1.85):                                                       # hinges: knuckles at the room face
            g.cylinder((-.006, -.006, z-.075), (-.006, -.006, z+.075), .011, m['steel'], 10)
            g.box((.02, -.002, z), (.045, .004, .14), m['steel'], .001)
        g.box((.21, -.025, 1.995), (.27, .05, .06), m['dark'], .006)                      # the closer and its arm, folded
        g.cylinder((.1, -.05, 1.995), (.1, -.062, 1.995), .012, m['dark'], 10)
        hx = (D0+D1)/2+.2-HINGE[0]
        g.bar((.1, -.06, 1.995), (.3, -.13, 2.03), .018, .008, m['dark'])
        g.bar((.3, -.13, 2.03), (hx, -.032, DT+.035), .014, .007, m['dark'])
    project('Door_Leaf', lambda u, z, middle: (u, z/2.2))
    with part('Door_Glass', node, segments=1, unwrap=False) as g:
        g.box(((x0+x1)/2, t/2, (z0+z1)/2), (x1-x0+.008, .006, z1-z0+.008), m['glass'], 0)
        for x in np.arange(x0+.0125, x1, .025):                                         # the wire inside, 25 mm squares
            g.box((x, t/2, (z0+z1)/2), (.0012, .0012, z1-z0+.004), m['steel'], 0)
        for z in np.arange(z0+.0125, z1, .025):
            g.box(((x0+x1)/2, t/2, z), (x1-x0+.004, .0012, .0012), m['steel'], 0)
    project('Door_Glass')
    close = joint('Closeup', node, ((x0+x1)/2+.12, -.05, 1.3))
    close['hh'] = .4


def build(directory):
    m = surfaces()
    root = joint('InterrogationRoom')
    floors(root, m)
    walls(root, m)
    corridor(root, m)
    ceiling(root, m)
    wall_details(root, m)
    door(root, m)
    bpy.context.scene.frame_end = SETTLE+REST
    swing(bpy.data.objects['Lamp'])
    meant = [('meant', 'Lamp_Cable', 'Rose'), ('meant', 'Lamp_Cable', 'Lamp_Shade')]
    export(root, directory, budget=35000, animated=True, checks=meant+[('moves', 'Follow', .08)])
