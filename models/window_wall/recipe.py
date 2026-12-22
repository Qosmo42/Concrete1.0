"""A living-room wall with a window and a picture frame. Brief: brief.md
Realistic, not chunky: small bevels, painted wear. The room face is y 0, the room at -y.
SHAPE=green, yellow or snow keeps one season outside, for the review only; the model has all three."""
from math import cos, pi, sin, tau
import os
from tempfile import TemporaryDirectory
import bpy
import numpy as np
from mathutils import Vector
from shab_modeling import export, joint, lathe, material, part
from shab_modeling.cloth import curtain, sway
from shab_modeling.paint import crack, grain, mix, paint_simple, project, put, rgb, step
from shab_modeling.parts import grow, rects, tube

W, H, T = 1.5, 2.8, .35              # half the wall's width, its height, its thickness
FD = .9                              # floor strip in front
WX0, WX1, WZ0, WZ1 = -1.25, -.25, .9, 2.1     # the window hole
SILL = .93                           # top of the stone sill
FY0, FY1 = .2, .26                   # the window frame's depth in the wall
FR = .06                             # frame member width
TRANSOM = (1.74, 1.80)
FRAME = (.65, 1.5, .30, .40)         # the picture: centre x, z, width, height
SHELF = (.2, 1.1, .3, .75)           # x0, x1, depth, height
ROD_Z, ROD_Y = 2.32, -.08
LOOP = 150                           # 5 s
SEASON = os.environ.get('SHAPE')


def surfaces():
    flat = lambda n, c, r, m=0: material(n, c, metallic=m, roughness=r)
    m = dict(
        wall=flat('Wall_Plaster', '#e6dcc4', .85), floor=flat('Floor_Ceramic', '#c9bba2', .45),
        stone=flat('Stone_White', '#ddd8cc', .5), window=flat('Window_Paint', '#5e4330', .55),
        iron=flat('Iron_Handle', '#3a3835', .5, .6), radiator=flat('Radiator_White', '#ecebe5', .35),
        pipe=flat('Pipe_Steel', '#9a9890', .4, .7), valve=flat('Valve_Chrome', '#c8c8c4', .2, .9),
        knob=flat('Valve_Knob', '#e8e6df', .4), wood=flat('Shelf_Wood', '#6b4a30', .5),
        doily=flat('Doily_Lace', '#f1ece0', .9), clay=flat('Vase_Clay', '#9b5f3e', .6),
        moulding=flat('Frame_Wood', '#2e221a', .45), backing=flat('Frame_Back', '#8a7a62', .9),
        photo=flat('Photo', '#9a8f80', .35), nail=flat('Nail_Steel', '#55534e', .45, .7),
        rod=flat('Rod_Paint', '#efeee8', .4), bark=flat('Bark', '#4a3a2e', .9),
        green=flat('Leaf_Green', '#58772f', .6), green2=flat('Leaf_Green_Dark', '#3f5e26', .6),
        yellow=flat('Leaf_Yellow', '#d4a43a', .6), orange=flat('Leaf_Orange', '#b9702a', .6),
        snow=flat('Snow', '#f2f4f6', .8))
    sheer = material('Curtain_Sheer', '#f6f3ec', roughness=.9)
    sheer.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .72
    sheer.surface_render_method = 'BLENDED'
    m['sheer'] = sheer
    wear(m)
    return m


# Pictures: arrays are [up, along]. Where the wear goes is written down; only the grain is seeded.

def paint_wall(folder, mat):
    """3 m along (x from -1.5), 2.8 m up: cream paint, a faint crack off the window's corner, the frame's outline."""
    rng = np.random.default_rng(101)
    h, w = 1434, 1536
    z, x = (np.arange(h)/h*H)[:, None]+np.zeros((1, w)), (np.arange(w)/w*2*W-W)[None]+np.zeros((h, 1))
    soft, mid, fine = grain(rng, h, w, 5, 6, 5), grain(rng, h, w, 30, 32, 4), grain(rng, h, w, 300, 320, 2)
    color = mix(np.broadcast_to(rgb('#e3d8bf'), (h, w, 3)), rgb('#ebe2cc'), step(.3, .7, soft))*(.96+.08*fine)[..., None]
    color = mix(color, rgb('#b8ae98'), step(2.2, 2.8, z)*step(.35, .75, soft)*.35)      # grey under the ceiling
    heat = np.exp(-((x+.75)/.45)**2)*step(2.15, 2.4, z)*(1-step(2.5, 2.8, z))           # radiator soot rising above the head
    color = mix(color, rgb('#c6baa0'), heat*.3)
    cx, cz, fw, fh = FRAME
    inside = step(-.004, .004, fw/2+.005-np.abs(x-cx))*step(-.004, .004, fh/2+.002-np.abs(z-cz+.012))
    rim = np.exp(-((np.maximum(np.abs(x-cx)-fw/2-.005, np.abs(z-cz+.012)-fh/2-.002))/.006)**2)
    color = mix(mix(color, rgb('#efe7d3'), inside*.55), rgb('#b9ad93'), rim*.45)             # paint kept fresh behind it, dust round it
    chips = step(.8, .82, mid*.6+grain(rng, h, w, 90, 90, 3)*.4)*(1-step(.15, .9, z))
    scuffs = (1-step(.1, .45, z))*step(.6, .7, grain(rng, h, w, 40, 50, 3))
    color = mix(mix(color, rgb('#d2c6aa'), chips*.8), rgb('#9c9280'), scuffs*.25)
    a = lambda xx: (xx+W)/(2*W)*w
    r = lambda zz: zz/H*h
    lines = crack(h, w, [(r(WZ1+.01), a(WX1+.02)), (r(2.35), a(WX1+.08)), (r(2.6), a(WX1+.12)), (r(H-.002), a(WX1+.2))], 1.1, rng)
    lines += crack(h, w, [(r(.55), a(WX0+.05)), (r(.88), a(WX0+.01))], .8, rng)              # a short hairline under the sill
    lines = np.clip(lines, 0, 1)
    color = color*(1-.35*lines)[..., None]
    dust = 1-step(.1, .16, z+.02*(soft-.5))
    color = mix(color, rgb('#a69a83'), dust*.5)
    put(folder, mat, color, fine*.8+mid*1.6-chips*1.5-lines*1.2, .85+.08*dust)


def paint_floor(folder, mat):
    """3 x 0.9 m of 40 cm beige ceramic tiles, a little dust at the wall."""
    rng = np.random.default_rng(102)
    h, w = 384, 1280
    y, x = (np.arange(h)/h*FD-FD)[:, None]+np.zeros((1, w)), (np.arange(w)/w*2*W-W)[None]+np.zeros((h, 1))
    soft, fine = grain(rng, h, w, 4, 12, 4), grain(rng, h, w, 200, 600, 2)
    tile = (np.floor((x+W)/.4)*7+np.floor(-y/.4)*3) % 5                 # each tile a shade of its own, written down
    color = mix(np.broadcast_to(rgb('#c8b99f'), (h, w, 3)), rgb('#d4c7ae'), tile/4)*(.94+.1*soft+.04*fine)[..., None]
    gx, gy = (x+W) % .4, (-y) % .4
    grout = np.exp(-(np.minimum(np.minimum(gx, .4-gx), np.minimum(gy, .4-gy))/.003)**2)
    color = mix(color, rgb('#8f8676'), np.clip(grout, 0, 1)*.8)
    dust = np.exp(-(-y/.05)**2)
    color = mix(color, rgb('#9e937e'), dust*.5)
    put(folder, mat, color, fine*.3-grout*2, .3+.4*grout+.3*dust)


def paint_photo(folder, mat):
    """A stand-in print: soft sepia, a white border, a dark mark top left to check which way up it is."""
    h, w = 683, 512
    v, u = (np.arange(h)/h)[:, None]+np.zeros((1, w)), (np.arange(w)/w)[None]+np.zeros((h, 1))
    color = mix(np.broadcast_to(rgb('#b9a88c'), (h, w, 3)), rgb('#6e5f4c'), np.clip(((u-.5)**2+(v-.55)**2)*2.2, 0, 1))
    border = 1-step(0, .004, np.minimum(np.minimum(u, 1-u)*.75, np.minimum(v, 1-v))-.035)
    color = mix(color, rgb('#eee9dc'), border)
    mark = step(.0, .01, .08-np.maximum(np.abs(u-.12), np.abs(v-.9)))
    put(folder, mat, mix(color, rgb('#3a2f25'), mark*.7))


def wear(m):
    with TemporaryDirectory() as folder:
        paint_wall(folder, m['wall'])
        paint_floor(folder, m['floor'])
        paint_photo(folder, m['photo'])
        paint_simple(folder, m['stone'], 103, '#ddd8cc', '#cfc8b8', '#b5ad9c', bump=.4)
        paint_simple(folder, m['window'], 104, '#5e4330', '#8a6a4e', '#3b2a1e', bump=.8)       # paint rubbed to the wood
        paint_simple(folder, m['radiator'], 105, '#ecebe5', '#e2ddcf', '#c9bfa6', bump=.2)   # yellowed where the heat rises
        paint_simple(folder, m['wood'], 106, '#6b4a30', '#80593a', '#4a3322', bump=.5, streak=8)
        paint_simple(folder, m['moulding'], 107, '#2e221a', '#4a382a', '#1f1711', bump=.4, streak=8)


def uv(name, size=1.0):
    project(name, lambda u, z, middle: (u/size, z/size))


# The wall and the floor

def wall(root, m):
    with part('Wall', root, unwrap=False) as g:
        y = T/2
        g.box(((-W+WX0)/2, y, H/2), (WX0+W, T, H), m['wall'], 0)
        g.box(((WX1+W)/2, y, H/2), (W-WX1, T, H), m['wall'], 0)
        g.box(((WX0+WX1)/2, y, WZ0/2), (WX1-WX0, T, WZ0), m['wall'], 0)
        g.box(((WX0+WX1)/2, y, (WZ1+H)/2), (WX1-WX0, T, H-WZ1), m['wall'], 0)
    project('Wall', lambda u, z, middle: ((u+W)/(2*W), z/H))
    with part('Floor', root, unwrap=False) as g:
        g.box((0, -FD/2, -.02), (2*W, FD, .04), m['floor'], 0)
    project('Floor', lambda u, z, middle: ((u+W)/(2*W), (z+FD)/FD))
    with part('Skirting', root, segments=1, unwrap=False) as g:       # stone, 10 cm, mitred to nothing: the wall ends at the sides
        g.box((0, -.006, .05), (2*W, .012, .1), m['stone'], .002)
    uv('Skirting', .6)
    with part('Sill', root, segments=1, unwrap=False) as g:           # stone, on the wall, under the frame; a nose past the face
        g.box(((WX0+WX1)/2, FY0/2, (WZ0+SILL)/2), (WX1-WX0-.004, FY0, SILL-WZ0), m['stone'], 0)
        g.box(((WX0+WX1)/2, -.016, SILL-.02), (WX1-WX0+.1, .032, .04), m['stone'], .004)
        g.box(((WX0+WX1)/2, (FY1+T)/2+.01, WZ0+.012), (WX1-WX0+.04, T-FY1+.02, .024), m['stone'], .003)   # the outer sill
    uv('Sill', .6)


def window(root, m):
    node = joint('Window', root)
    x0, x1, z0, z1 = WX0, WX1, SILL, WZ1
    y = (FY0+FY1)/2
    d = FY1-FY0
    with part('Window_Frame', node, segments=1, unwrap=False) as g:
        for x in (x0+FR/2+.002, x1-FR/2-.002):
            g.box((x, y, (z0+z1)/2), (FR, d, z1-z0), m['window'], .004)
        g.box(((x0+x1)/2, y, z1-FR/2), (x1-x0-2*FR-.004, d, FR), m['window'], .004)
        g.box(((x0+x1)/2, y, z0+.035), (x1-x0-2*FR-.004, d+.02, .07), m['window'], .004)     # the bottom with a drip, a little deeper
        g.box(((x0+x1)/2, y, sum(TRANSOM)/2), (x1-x0-2*FR-.004, d, TRANSOM[1]-TRANSOM[0]), m['window'], .004)
        g.box(((x0+x1)/2, y, (TRANSOM[1]+z1-FR)/2), (.03, d*.7, z1-FR-TRANSOM[1]), m['window'], .003)   # the top light's bar
        for z in (TRANSOM[1]+.006, z1-FR-.006):                                             # beads round the top light
            g.box(((x0+x1)/2, FY0+.008, z), (x1-x0-2*FR-.004, .016, .012), m['window'], .002)
    uv('Window_Frame', .7)
    inner = (x0+FR+.004, x1-FR-.004)
    mid = (inner[0]+inner[1])/2
    lo, hi = z0+.07, TRANSOM[0]
    sy0, sy1 = FY0-.008, FY0+.04
    with part('Window_Sashes', node, segments=1, unwrap=False) as g:
        sw, sb = .05, .07
        for a, b in ((inner[0], mid), (mid, inner[1])):
            c = (a+b)/2
            for x in (a+sw/2+.002, b-sw/2-.002):
                g.box((x, (sy0+sy1)/2, (lo+hi)/2), (sw, sy1-sy0, hi-lo-.004), m['window'], .004)
            g.box((c, (sy0+sy1)/2, hi-sw/2-.002), (b-a-2*sw-.004, sy1-sy0, sw), m['window'], .004)
            g.box((c, (sy0+sy1)/2, lo+sb/2+.002), (b-a-2*sw-.004, sy1-sy0, sb), m['window'], .004)
            g.box((c, (sy0+sy1)/2, (lo+hi)/2+.04), (b-a-2*sw-.004, .028, .026), m['window'], .003)     # glazing bar
            g.box((c, sy0-.006, lo+sb+.006), (b-a-2*sw-.004, .014, .012), m['window'], .002)          # weather bead
        g.box((mid-.012, sy0-.008, (lo+hi)/2), (.04, .016, hi-lo-.01), m['window'], .003)            # cover strip on the meeting stiles
    uv('Window_Sashes', .7)
    with part('Window_Handles', node, segments=1, unwrap=False, smooth_angle=.7) as g:
        for x in (mid-.05, mid+.03):
            z = (lo+hi)/2-.08
            g.box((x, sy0-.003, z), (.024, .006, .07), m['iron'], .002)                          # plate
            g.cylinder((x, sy0-.005, z+.015), (x, sy0-.02, z+.015), .006, m['iron'], 10)
            g.bar((x, sy0-.018, z+.015), (x, sy0-.02, z-.075), .014, .009, m['iron'])           # turn handle, down
        for x in (inner[0]+.003, inner[1]-.003):                                                 # hinge knuckles
            for z in (lo+.12, hi-.12):
                g.cylinder((x, sy0-.006, z-.035), (x, sy0-.006, z+.035), .0065, m['iron'], 10)
    uv('Window_Handles', .3)
    return node


# Curtains and their rod

def rod(root, m):
    with part('Rail', root, unwrap=False, smooth_angle=.7) as g:
        g.cylinder((-1.465, ROD_Y, ROD_Z), (-.035, ROD_Y, ROD_Z), .011, m['rod'], 14)
        for x in (-1.465, -.035):
            s = -1 if x < -.7 else 1
            g.cylinder((x+s*.002, ROD_Y, ROD_Z), (x+s*.012, ROD_Y, ROD_Z), .014, m['rod'], 14)     # collar
            g.cylinder((x+s*.012, ROD_Y, ROD_Z), (x+s*.03, ROD_Y, ROD_Z), .02, m['rod'], 14, .006)   # finial
        for x in (-1.445, -.055):
            g.box((x, -.004, ROD_Z+.03), (.03, .008, .08), m['rod'], .002)                          # wall plate
            g.bar((x, -.006, ROD_Z+.03), (x, ROD_Y, ROD_Z+.006), .014, .01, m['rod'])              # arm
            g.cylinder((x, ROD_Y, ROD_Z-.014), (x, ROD_Y, ROD_Z+.014), .016, m['rod'], 14)        # cup the rod lies in
            for z in (ROD_Z+.01, ROD_Z+.05):
                g.cylinder((x, -.008, z), (x, -.011, z), .004, m['nail'], 8)
    uv('Rail', .3)


def curtains(root, m):
    top, hem = ROD_Z+.028, SILL+.03
    rigs = []
    for name, x in (('Curtain_L', -1.19), ('Curtain_R', -.31)):
        rigs.append(curtain(root, name, (x, ROD_Y, top), .44, top-hem, m['sheer'], pleats=7, depth=.018, thick=.007))
    return rigs


def breeze(rigs):
    """Two loops of breeze, then the second laid over the first: the last second fades into the first frame."""
    scene = bpy.context.scene
    scene.frame_end = 2*LOOP
    wind = [(f, p) for k in range(3) for f, p in ((k*LOOP, .7), (k*LOOP+35, 1.4), (k*LOOP+70, .5), (k*LOOP+110, 1.2))]
    for rig, aside in zip(rigs, (.05, .1)):
        sway(rig, wind=wind, back=.05, front=-.2, aside=aside)
    fade = 30
    for rig in rigs:
        bones = rig.pose.bones
        keep = {}
        for f in range(2*LOOP+1):
            scene.frame_set(f)
            keep[f] = [(b.location.copy(), b.rotation_quaternion.copy()) for b in bones]
        for f in range(LOOP+1):
            k = step(LOOP-fade, LOOP, f)
            for b, (l1, q1), (l0, q0) in zip(bones, keep[f+LOOP], keep[f]):
                q0.make_compatible(q1)
                b.location = l1.lerp(l0, k)
                b.rotation_quaternion = q1.slerp(q0, k)
                b.keyframe_insert('location', frame=f)
                b.keyframe_insert('rotation_quaternion', frame=f)
        for f in range(LOOP+1, 2*LOOP+1):
            for b in bones:
                b.keyframe_delete('location', frame=f)
                b.keyframe_delete('rotation_quaternion', frame=f)
    scene.frame_end = LOOP
    scene.frame_set(0)


# Under the window, beside it

def radiator(root, m):
    n, sw = 10, .08
    x0 = -.75-n*sw/2
    yb, yf, z0, z1 = -.05, -.13, .14, .72
    with part('Radiator', root, segments=1, unwrap=False, smooth_angle=.5) as g:
        for i in range(n):
            x = x0+sw*(i+.5)
            g.box((x, (yb+yf)/2+.006, (z0+z1)/2), (.058, yb-yf-.012, z1-z0-.02), m['radiator'], .008)     # the fin
            g.box((x, yf+.008, (z0+z1)/2), (.074, .016, z1-z0), m['radiator'], .006)                   # its front plate
            for z in (z0+.045, z1-.045):                                                               # grilles: three slots
                for k in (-1, 0, 1):
                    g.box((x+k*.02, yf-.0005, z), (.01, .002, .05), m['pipe'], 0)
        for z in (z0+.05, z1-.05):                                                                     # the hubs through the fins
            g.cylinder((x0-.01, (yb+yf)/2, z), (x0+n*sw+.01, (yb+yf)/2, z), .022, m['radiator'], 14)
        g.cylinder((x0+n*sw+.01, (yb+yf)/2, z1-.05), (x0+n*sw+.02, (yb+yf)/2, z1-.05), .012, m['valve'], 10)  # bleed plug
        for x in (-1.0, -.5):                                                                          # wall hooks under the top hub
            g.box((x, -.003, z1-.03), (.03, .006, .06), m['pipe'], .002)
            g.bar((x, -.006, z1-.074), (x, (yb+yf)/2-.004, z1-.074), .016, .008, m['pipe'])
    uv('Radiator', .5)
    with part('Radiator_Pipes', root, segments=1, unwrap=False, smooth_angle=.6) as g:
        ym = (yb+yf)/2
        for x, side, valve in ((x0-.01, -1, True), (x0+n*sw+.01, 1, False)):
            z = z0+.05
            tube(g, [(x, ym, z), (x+side*.07, ym, z), (x+side*.07, ym+.02, .0)], .0105, m['pipe'], 10, .03)
            g.cylinder((x+side*.006, ym, z), (x+side*.035, ym, z), .018, m['valve'], 12)              # union nut
            if valve:                                                                                  # the valve, its white knob up
                g.cylinder((x+side*.07, ym, z+.01), (x+side*.07, ym, z+.04), .015, m['valve'], 12)
                lathe_at(g, (x+side*.07, ym, z+.04), [(.012, 0), (.024, .004), (.025, .02), (.022, .03), (.01, .034)], m['knob'], 16)
            else:
                g.cylinder((x+side*.07, ym, z+.01), (x+side*.07, ym, z+.03), .013, m['valve'], 6)    # lockshield cap
            g.cylinder((x+side*.07, ym+.02, .0), (x+side*.07, ym+.02, .006), .022, m['valve'], 14)   # floor rose
    uv('Radiator_Pipes', .3)


def lathe_at(g, at, rings, mat, sides=20):
    x, y, z = at
    g.loft([[(x+r*cos(tau*i/sides), y+r*sin(tau*i/sides), z+h) for i in range(sides)] for r, h in rings], mat)


def shelf(root, m):
    x0, x1, d, h = SHELF
    b = .018
    yb, yf = -.006, -.006-d
    with part('Shelf', root, segments=1, unwrap=False) as g:
        for x in (x0+b/2, x1-b/2):
            g.box((x, (yb+yf)/2, (h-b)/2), (b, d, h-b), m['wood'], .002)
        g.box(((x0+x1)/2, (yb+yf)/2-.005, h-b/2), (x1-x0+.02, d+.01, b), m['wood'], .003)          # the top, over the sides
        for z in (.07, .4):
            g.box(((x0+x1)/2, (yb+yf)/2+.002, z+b/2), (x1-x0-2*b-.002, d-.004, b), m['wood'], .002)
        g.box(((x0+x1)/2, yf+.012, .035), (x1-x0-2*b-.002, .018, .07), m['wood'], .002)            # plinth
        g.box(((x0+x1)/2, yb-.003, (h-b)/2+.035), (x1-x0-2*b-.002, .005, h-b-.07), m['wood'], .001)  # back board
    project('Shelf', lambda u, z, middle: (u*1.2, z*1.2))
    with part('Doily', root, segments=1, unwrap=False, smooth_angle=.6) as g:
        lathe_at(g, (.88, (yb+yf)/2, h), [(.002, .0), (.1, .0), (.1, .0025), (.002, .0025)], m['doily'], 24)
    uv('Doily', .2)
    with part('Vase', root, (.88, (yb+yf)/2, h+.0025), unwrap=False, smooth_angle=.8) as g:
        lathe(g, [(.001, .0), (.036, .0), (.042, .006), (.056, .05), (.058, .075), (.048, .115), (.026, .15), (.023, .17),
                  (.029, .185), (.03, .19), (.022, .19), (.018, .175), (.019, .15), (.04, .11), (.046, .075), (.04, .02), (.001, .016)], m["clay"], 28)
    uv('Vase', .3)


def picture(root, m):
    cx, cz, fw, fh = FRAME
    with part('Nail', root, segments=1, unwrap=False, smooth_angle=.6) as g:
        g.cylinder((cx, .01, fh/2+cz-.05), (cx, -.004, fh/2+cz-.045), .0014, m['nail'], 6)
        g.cylinder((cx, -.004, fh/2+cz-.045), (cx, -.0053, fh/2+cz-.045), .0035, m['nail'], 10)
    uv('Nail', .1)
    node = joint('Frame', root)
    r = (cx-fw/2, cz-fh/2, cx+fw/2, cz+fh/2)
    with part('Frame_Moulding', node, unwrap=False) as g:
        rects(g, [grow(r, 0, -.006), grow(r, 0, -.024), grow(r, -.004, -.029), grow(r, -.016, -.029),
                  grow(r, -.023, -.024), grow(r, -.03, -.016), grow(r, -.03, -.006)], m['moulding'], True)
    project('Frame_Moulding', lambda u, z, middle: (u*2, z*2))
    with part('Frame_Back', node, segments=1, unwrap=False) as g:                         # hardboard and the wire to the nail
        g.box((cx, -.0085, cz), (fw-.04, .004, fh-.04), m['backing'], 0)
        g.bar((cx-.1, -.0055, cz+.08), (cx, -.0055, cz+fh/2-.046), .002, .0015, m['nail'], 0)
        g.bar((cx, -.0055, cz+fh/2-.046), (cx+.1, -.0055, cz+.08), .002, .0015, m['nail'], 0)
    uv('Frame_Back', .3)
    a, b = fw/2-.026, fh/2-.026                                                           # the print, under the lip
    with part('Photo_Frame', node, segments=1, unwrap=False) as g:
        g.box((cx, -.0117, cz), (2*a, .0014, 2*b), m['photo'], 0)
    project('Photo_Frame', lambda u, z, middle: ((u-cx+a)/(2*a), (z-cz+b)/(2*b)))
    close = joint('Closeup', root, (cx, -.03, cz))
    close['hh'] = .32


# Outside: one bare branch, and its seasons

LIMB = [(.1, 1.0, 2.2, .045), (-.25, .97, 2.02, .036), (-.6, .93, 1.82, .028), (-.9, .9, 1.63, .021), (-1.15, .88, 1.48, .015), (-1.4, .87, 1.36, .009)]
TWIGS = [  # along the limb (0 to 5), then where it goes, as offsets, and its radius at the root; written down, not random.
           # Everything stays inside the wall's outline (x over -1.45, z under 2.75), so nothing shows past it from the front.
    (.6, [(-.1, -.04, .03), (-.24, -.06, .02)], .012), (1.2, [(-.03, -.04, -.2), (-.14, -.06, -.34)], .011),
    (1.7, [(-.1, .04, .12), (-.2, .05, .2), (-.32, .05, .24)], .01), (2.2, [(-.04, -.06, -.18), (-.12, -.08, -.32), (-.18, -.08, -.42)], .009),
    (2.6, [(-.08, .03, .14), (-.2, .05, .22)], .008), (3.1, [(-.02, -.05, -.16), (-.08, -.06, -.28)], .007),
    (3.5, [(-.1, .02, .1), (-.2, .03, .14)], .006), (4.0, [(-.05, -.03, -.12), (-.1, -.03, -.22)], .005),
    (4.4, [(-.06, .02, .08)], .004)]


def limb_point(t):
    i = min(int(t), len(LIMB)-2)
    u = t-i
    a, b = LIMB[i], LIMB[i+1]
    return Vector([a[k]+(b[k]-a[k])*u for k in range(3)]), a[3]+(b[3]-a[3])*u


def twig_paths():
    for t, path, r in TWIGS:
        root, _ = limb_point(t)
        yield [root]+[root+Vector(p) for p in path], r


def branch(root, m):
    node = joint('Branch', root)
    with part('Branch_Wood', node, unwrap=False, smooth_angle=1) as g:
        for a, b in zip(LIMB, LIMB[1:]):
            g.cylinder(a[:3], b[:3], a[3], m['bark'], 10, b[3])
        for pts, r in twig_paths():
            for k, (a, b) in enumerate(zip(pts, pts[1:])):
                r0 = r*(1-.45*k/len(pts))
                g.cylinder(a, b, r0, m['bark'], 6, r*(1-.45*(k+1)/len(pts)))
    uv('Branch_Wood', .3)
    return node


def leaf_spots():
    """Leaves along each twig and the outer limb: alternate sides, turned by the golden angle."""
    n = 0
    spots = []
    paths = list(twig_paths())+[([limb_point(t)[0] for t in (3.4, 4.0, 4.6, 5)], .01)]
    for pts, _ in paths:
        for a, b in zip(pts, pts[1:]):
            for k in range(4):
                p = a.lerp(b, (k+.5)/4)
                n += 1
                spots.append((p, (b-a).normalized(), n*2.39996))
    return spots


def leaf(g, at, way, turn, size, mat, droop=0):
    side = Vector((cos(turn), .3*sin(turn), sin(turn)*.8)).normalized()
    side = (side-way*side.dot(way)).normalized()
    tip = (way*.5+side+Vector((0, 0, -droop))).normalized()
    across = tip.cross(Vector((0, 1, 0))).normalized()*size*.38
    base = at+side*.004
    outline = [base, base+tip*size*.35+across, base+tip*size, base+tip*size*.35-across]
    up = tip.cross(across).normalized()*.0008
    g.loft([[p-up for p in outline], [p+up for p in outline]], mat)


def seasons(branch_node, m):
    spots = leaf_spots()
    show = lambda s: SEASON in (None, s)
    if show('green'):
        with part('Leaves_Green', branch_node, unwrap=False) as g:
            for i, (p, way, turn) in enumerate(spots):
                leaf(g, p, way, turn, .085+.02*((i*7) % 3)/2, m['green'] if i % 3 else m['green2'], .15)
                leaf(g, p, way, turn+pi*.9, .08, m['green2'] if i % 3 else m['green'], .2)
        uv('Leaves_Green', .1)
    if show('yellow'):
        with part('Leaves_Yellow', branch_node, unwrap=False) as g:
            for i, (p, way, turn) in enumerate(spots):
                if i % 3 != 1:                                                            # a third have fallen
                    leaf(g, p+Vector((0, -.004, .003)), way, turn+.3, .08, (m['yellow'], m['orange'], m['yellow'])[i % 3], .6)
        uv('Leaves_Yellow', .1)
    if show('snow'):
        with part('Snow', branch_node, unwrap=False, smooth_angle=1) as g:
            for a, b in zip(LIMB, LIMB[1:]):
                lay(g, Vector(a[:3]), Vector(b[:3]), a[3], b[3], m['snow'])
            for pts, r in twig_paths():
                for k, (a, b) in enumerate(zip(pts, pts[1:])):
                    if abs((b-a).normalized().z) < .6:                                         # snow stays on what is not steep
                        lay(g, a.lerp(b, .3) if k == 0 else a, b, r, r*.7, m['snow'])     # not from inside the limb
        uv('Snow', .2)


def lay(g, a, b, ra, rb, mat, sides=8):
    """A rounded ridge of snow along the top of a stick."""
    ways = (b-a).normalized()
    sidev = ways.cross(Vector((0, 0, 1))).normalized()
    rings = []
    for u in (.04, .3, .7, .96):
        p, r = a.lerp(b, u), ra+(rb-ra)*u
        thick = r*(.5+.7*sin(pi*u))
        ring = []
        for i in range(sides):                         # from 65 degrees one side of the top to 65 the other, on the bark
            q = (i/(sides-1)-.5)*2.27
            ring.append(p+sidev*(r*1.03*sin(q))+Vector((0, 0, r*1.03*cos(q)+thick*cos(q)**2)))
        rings.append(ring)
    g.loft(rings, mat)


def build(directory):
    m = surfaces()
    root = joint('WindowWall')
    wall(root, m)
    window(root, m)
    rod(root, m)
    radiator(root, m)
    shelf(root, m)
    picture(root, m)
    seasons(branch(root, m), m)
    rigs = curtains(root, m)
    breeze(rigs)
    meant = [('meant', c, 'Rail') for c in ('Curtain_L', 'Curtain_R')]
    export(root, directory, budget=30000, animated=True, checks=meant)
