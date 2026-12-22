"""A prison corridor of cells. Brief: brief.md
Realistic, not chunky: small bevels, painted wear. The near end (y = 0) is open, the camera looks down +y."""
from math import cos, sin, tau
from tempfile import TemporaryDirectory
import bpy
import numpy as np
from shab_modeling import animate, export, joint, lathe, material, part
from shab_modeling.paint import crack, grain, mix, paint_simple, project, put, rgb, step
from shab_modeling.parts import tube

W, T, H = 1.2, .25, 3.0              # half the corridor, wall, height
END, LOBBY = 14, 16                  # the gate stands at END; the lobby runs to LOBBY
DEEP = 2.2                           # inside a cell, from the wall's back face
BACK = W+T+DEEP                      # inner face of a cell's back wall
CELLS = [.35+3.15*k for k in range(4)]
LONG, PART = 2.95, .2                # a cell's length, the walls between
OPEN0, OPEN = .35, .9                # door hole: from the cell's start, its width
DOOR, LEAF, LIP = 2.1, .94, .02      # hole height, leaf width, how far the leaf laps the hole
SLIDE = .93
D0, D1 = .02, .07                    # the leaf's faces, out from the wall
RAIL = 2.2                           # bottom of the rail box
LAMPS = (1.75, 4.9, 8.05, 11.2, 15.0)
PIPES = ((-1.05, 2.86, .045), (-.9, 2.86, .032))     # x, z, radius along the left wall


def surfaces():
    flat = lambda n, c, r, m=0, e=0: material(n, c, metallic=m, roughness=r, emission=e)
    mats = dict(
        wall=flat('Corridor_Paint', '#c9d0bd', .85), floor=flat('Corridor_Floor', '#8b877f', .8), ceiling=flat('Ceiling_Paint', '#d5d1c5', .9),
        cell=flat('Cell_Paint', '#55584f', .9), cell_floor=flat('Cell_Floor', '#4a4842', .95),
        bars=flat('Bar_Paint', '#4d5752', .55, .3), steel=flat('Worn_Steel', '#7d7d78', .4, .8), dark=flat('Dark_Steel', '#2c2e2c', .6, .4),
        pipe=flat('Pipe_Paint', '#9a9c94', .6, .1), conduit=flat('Conduit', '#b7b6ad', .55, .2), cage=flat('Cage_Wire', '#3a3b38', .5, .5),
        glass=flat('Lamp_Glass', '#fff2d6', .2, 0, 4), bunk=flat('Bunk_Paint', '#3b3f3c', .7, .2), wool=flat('Blanket', '#4f4a43', 1))
    wear(mats)
    return mats


# Pictures: arrays are [up, along]. Where the wear goes is written down; only the grain is seeded.

def paint_wall(folder, m):
    """3.5 m along, 3 m up; it repeats along the walls (the cells are 3.15 m apart, so no two doors look alike)."""
    rng = np.random.default_rng(61)
    h, w = 1316, 1536
    z, x = (np.arange(h)/h*3)[:, None]+np.zeros((1, w)), (np.arange(w)/w*3.5)[None]+np.zeros((h, 1))
    soft, mid, fine = grain(rng, h, w, 5, 6, 5), grain(rng, h, w, 30, 36, 4), grain(rng, h, w, 300, 350, 2)
    line = 1.5+.004*(mid-.5)
    green = mix(np.broadcast_to(rgb('#93ad95'), (h, w, 3)), rgb('#a5bda4'), step(.3, .7, soft))
    white = mix(np.broadcast_to(rgb('#d7d3c5'), (h, w, 3)), rgb('#e2dfd3'), step(.3, .7, soft))
    color = np.where((z < line)[..., None], green, white)*(.95+.1*fine)[..., None]
    color = mix(color, rgb('#4f6a55'), np.exp(-((z-line-.012)/.009)**2))                         # the dark line on top of the green
    grime = step(1.6, 3.0, z)*step(.35, .75, soft)                                                # yellowed and grey towards the ceiling
    color = mix(color, rgb('#a59c86'), grime*.35)
    stains = sum(np.exp(-((x-a)/.12)**2)*step(2.0, 2.85, z+.3*(mid-.5)) for a in (.6, 2.45))     # water came down from the pipes, here
    color = mix(color, rgb('#9a8460'), np.clip(stains, 0, 1)*.4)
    tide = sum(np.exp(-((x-a)/.13)**2)*np.exp(-((z-2.05-.15*(mid-.5))/.012)**2) for a in (.6, 2.45))
    color = mix(color, rgb('#7d6a4a'), np.clip(tide, 0, 1)*.45)
    scuff = (np.exp(-((z-.95)/.12)**2)+np.exp(-((z-.35)/.08)**2))*step(.7, .8, grain(rng, h, w, 160, 6, 3))  # shoulders and trolleys, in two bands
    boots = (1-step(.05, .32, z))*step(.55, .7, grain(rng, h, w, 60, 40, 3))
    color = mix(color, rgb('#55554c'), np.clip(scuff*.25+boots*.35, 0, 1))
    chips = step(.78, .8, mid*.6+grain(rng, h, w, 90, 90, 3)*.4)*(.4+.6*(1-step(.2, 1.4, z)))      # chipped to the plaster
    color = mix(color, rgb('#bdb4a0'), chips*.9)
    dust = 1-step(0, .08, z+.04*(soft-.5))
    color = mix(color, rgb('#8d8270'), dust*.7)
    lines = crack(h, w, [(0, .15*w), (.35*h, .19*w), (.62*h, .17*w)], 1.2, rng)
    color = color*(1-.4*lines)[..., None]
    put(folder, m, color, fine*.8+mid*2-chips*2-lines*1.5, .82-.25*(z < line)+.1*dust)


def paint_floor(folder, m):
    """2.4 m across (x from -1.2), 16 m along: a dark polished path in the middle, saw joints every 2 m."""
    rng = np.random.default_rng(62)
    h, w = 4096, 640
    y, x = (np.arange(h)/h*16)[:, None]+np.zeros((1, w)), (np.arange(w)/w*2.4-1.2)[None]+np.zeros((h, 1))
    soft, mid, fine = grain(rng, h, w, 40, 6, 5), grain(rng, h, w, 200, 30, 4), grain(rng, h, w, 1600, 240, 2)
    color = mix(np.broadcast_to(rgb('#86837b'), (h, w, 3)), rgb('#9d998f'), step(.3, .7, soft))*(.9+.2*fine)[..., None]
    path = 1-step(.32, .55, np.abs(x-.04*np.sin(y*.9)-.06*(mid-.5)))                              # worn smooth by feet
    color = mix(color, rgb('#5f5d57'), path*.7)
    stains = step(.6, .72, grain(rng, h, w, 60, 9, 3))
    color = mix(color, rgb('#5f5a50'), stains*.35)
    joint_ = np.exp(-((((y+1) % 2)-1)/.006)**2)
    edge = 1-step(.85, 1.17, np.abs(x)+.05*(soft-.5))
    dust = step(.95, 1.18, np.abs(x)+.04*(mid-.5))
    lines = sum(crack(w, h, [(0, a*h/16), (.5*w, b*h/16), (w-1, c*h/16)], 1.4, rng) for a, b, c in ((3.1, 3.3, 3.2), (9.7, 9.5, 9.65), (12.4, 12.6, 12.5))).T
    color = mix(color, rgb('#a59d8a'), dust*.6)*(1-.55*joint_-.5*np.clip(lines, 0, 1))[..., None]
    put(folder, m, color, fine*.25+mid*.4*(1-path)-joint_*2.5-lines*1.5, .92-.6*path*edge+.05*dust)


def paint_bars(folder, m):
    """Grey-green paint, 1 m square, worn to bare steel in spots and rusting at the foot."""
    rng = np.random.default_rng(63)
    n = 1024
    z = (np.arange(n)/n)[:, None]+np.zeros((1, n))
    soft, mid, fine = grain(rng, n, n, 5, 5, 4), grain(rng, n, n, 30, 30, 4), grain(rng, n, n, 260, 260, 2)
    color = mix(np.broadcast_to(rgb('#47524c'), (n, n, 3)), rgb('#55615a'), step(.3, .7, soft))*(.93+.14*fine)[..., None]
    bare = step(.66, .72, mid*.7+fine*.3)
    rust = (1-step(0, .25, z))*step(.5, .62, mid)
    color = mix(mix(color, rgb('#85847c'), bare*.8), rgb('#5b3a26'), rust*.8)
    put(folder, m, color, fine+mid-bare, .55-.2*bare+.3*rust)


def wear(m):
    with TemporaryDirectory() as folder:
        paint_wall(folder, m['wall'])
        paint_floor(folder, m['floor'])
        paint_bars(folder, m['bars'])
        paint_simple(folder, m['ceiling'], 64, '#d3cfc3', '#c2bcad', '#8f897b', bump=.15)
        paint_simple(folder, m['pipe'], 65, '#9a9c94', '#7d6f5c', '#5c5244')
        paint_simple(folder, m['cell'], 66, '#55584f', '#4a4c44', '#36352f')


def wall_uv(name):
    project(name, lambda u, z, middle: (u/3.5, z/3))


def bar_uv(name):
    project(name, lambda u, z, middle: (u+.37*middle.x, z))


# The building

def floor(root, m):
    node = joint('Floor', root)
    with part('Floor_Corridor', node, unwrap=False) as g:
        g.box((0, LOBBY/2, -.05), (2*W, LOBBY, .1), m['floor'], 0)
    mesh = bpy.data.objects['Floor_Corridor'].data
    layer = mesh.uv_layers.new(name='UVMap')
    for loop, uv in zip(mesh.loops, layer.data):
        x, y, z = mesh.vertices[loop.vertex_index].co
        uv.uv = ((x+W)/(2*W)+z*.3, y/LOBBY+z*.3)
    with part('Floor_Cells', node, unwrap=False) as g:
        for s in (-1, 1):
            g.box((s*(W+BACK)/2, (CELLS[-1]+LONG+PART)/2, -.052), (BACK-W, CELLS[-1]+LONG+PART, .1), m['cell_floor'], 0)
    project('Floor_Cells')


def holes(s):
    return [(c+OPEN0, c+OPEN0+OPEN) for c in CELLS]


def walls(root, m):
    node = joint('Walls', root)
    for s, side in ((-1, 'L'), (1, 'R')):
        name = f'Wall_{side}'
        x = s*(W+T/2)
        with part(name, node, unwrap=False) as g:
            a = 0
            for y0, y1 in holes(s):
                g.box((x, (a+y0)/2, H/2), (T, y0-a, H), m['wall'], 0)
                g.box((x, (y0+y1)/2, (DOOR+H)/2), (T, y1-y0, H-DOOR), m['wall'], 0)
                a = y1
            g.box((x, (a+LOBBY)/2, H/2), (T, LOBBY-a, H), m['wall'], 0)
        wall_uv(name)
        # the cells: the walls between, the back
        with part(f'Cells_{side}', node, unwrap=False) as g:
            xm, xl = s*(W+T+BACK)/2, BACK-W-T
            for c in CELLS+[CELLS[-1]+LONG+PART]:
                g.box((xm, c-PART/2, H/2), (xl, PART, H), m['cell'], 0)
            far = CELLS[-1]+LONG+PART
            g.box((s*(BACK+.1), far/2, H/2), (.2, far, H), m['cell'], 0)
            g.box((xm, far/2, H+.05), (xl+.2, far, .1), m['cell'], 0)
        project(f'Cells_{side}')
    with part('Wall_End', node, unwrap=False) as g:
        g.box((0, LOBBY+.1, H/2), (2*W+2*T, .2, H), m['wall'], 0)
    wall_uv('Wall_End')
    with part('Lobby_Door', node, segments=1, unwrap=False) as g:           # shut, plain steel
        y = LOBBY-.003
        g.box((.3, y-.01, 1.05), (.94, .02, 2.1), m['bars'], .004)
        for z in (.55, 1.55):
            g.box((.3, y-.024, z), (.8, .012, .5), m['bars'], .003)
        g.box((.68, y-.034, 1.05), (.03, .03, .16), m['steel'], .004)
        g.box((.3, y-.004, 2.13), (1.04, .008, .06), m['steel'], .002)
        for sx in (-1, 1):
            g.box((.3+sx*.5, y-.004, 1.06), (.04, .008, 2.12), m['steel'], .002)
    bar_uv('Lobby_Door')


def skirting(root, m):
    """A cement skirting along the corridor, broken at the doors."""
    with part('Skirting', root, segments=1, unwrap=False) as g:
        for s in (-1, 1):
            a = 0
            for y0, y1 in holes(s)+[(LOBBY, LOBBY)]:
                y0 -= .07 if y0 < LOBBY else 0
                g.box((s*(W-.009), (a+y0)/2, .06), (.018, y0-a, .12), m['ceiling'], .004)
                a = y1+.07
    project('Skirting')


def ceiling(root, m):
    node = joint('Ceiling', root)
    with part('Ceiling_Slab', node, unwrap=False) as g:
        g.box((0, LOBBY/2, H+.1), (2*W+2*T, LOBBY+.4, .2), m['ceiling'], 0)
    project('Ceiling_Slab', lambda u, z, middle: (u/2, z/2))
    with part('Pipes', node, unwrap=False, smooth_angle=.7) as g:
        for i, (x, z, r) in enumerate(PIPES):
            tube(g, [(x, 0, z), (x, LOBBY-.01, z)], r, m['pipe'], 12)
            for y in np.arange(.6, LOBBY, 1.5)+.2*i:              # collars at the joints
                tube(g, [(x, y-.03, z), (x, y+.03, z)], r+.007, m['pipe'], 12)
        for y in np.arange(.9, LOBBY, 1.5):                       # hangers from the slab
            g.box((-.975, y, H-.035), (.32, .03, .006), m['dark'], .001)
            for x, z, r in PIPES:
                g.box((x, y, (z+r+H)/2), (.008, .03, H-z-r+.002), m['dark'], .001)
                tube(g, [(x-r-.004, y, z), (x-r-.004, y, z-r*.7), (x, y, z-r-.004), (x+r+.004, y, z-r*.7), (x+r+.004, y, z)], .004, m['dark'], 5, .01)
    project('Pipes')
    with part('Conduit', node, segments=1, unwrap=False, smooth_angle=.7) as g:
        tube(g, [(.0, 0, H-.025), (0, LOBBY-.01, H-.025)], .011, m['conduit'], 8)
        for y in np.arange(.5, LOBBY, 1.2):
            g.box((0, y, H-.018), (.04, .018, .036), m['conduit'], .002)
        for y in LAMPS:                                           # junction boxes over the lamps
            g.box((0, y, H-.03), (.1, .1, .06), m['conduit'], .006)
    project('Conduit')
    for i, y in enumerate(LAMPS, 1):
        lamp(node, m, f'Lamp_{i}', y)


def lamp(root, m, name, y):
    """A bulkhead lamp in a wire cage, hanging 12 cm under the junction box."""
    node = joint(name, root, (0, y, H-.06))
    with part(name+'_Body', node, unwrap=False, smooth_angle=.7) as g:
        lathe(g, [(.012, 0), (.012, -.06), (.07, -.07), (.075, -.09), (.07, -.1)], m['dark'], 16)
        lathe(g, [(.064, -.1), (.066, -.13), (.056, -.17), (.03, -.19), (.004, -.195)], m['glass'], 16)
    with part(name+'_Cage', node, unwrap=False, smooth_angle=.6) as g:
        for k in range(6):
            t = tau*k/6
            pts = [(r*cos(t), r*sin(t), z) for r, z in ((.073, -.095), (.074, -.13), (.062, -.175), (.032, -.2), (.0, -.208))]
            tube(g, pts, .0028, m['cage'], 5, .012)
        for r, z in ((.073, -.098), (.07, -.15)):
            g.loft([[(r*cos(tau*j/20), r*sin(tau*j/20), z+dz) for j in range(20)] for dz in (-.0028, .0028)], m['cage'], closed=False)
    project(name+'_Body')
    project(name+'_Cage')


def door(root, m, name, s, y0, shut):
    """A barred leaf hung from a rail. s: -1 the left wall, 1 the right. The leaf runs along +y from its leading edge; open is +y."""
    xw = s*W
    d = lambda k: -s*k                                       # out from the wall, into the corridor
    a, b = y0-LIP, y0+OPEN+LIP                               # the leaf when shut
    # the fixed parts: face strips round the hole, a stop post, the rail
    with part(name+'_Frame', root, segments=1, unwrap=False) as g:
        for y in (y0-.025, y0+OPEN+.025):
            g.box((xw+d(.003), y, DOOR/2), (.006, .05, DOOR+.05), m['bars'], .002)
        g.box((xw+d(.003), y0+OPEN/2, DOOR+.025), (.006, OPEN, .05), m['bars'], .002)
        g.box((xw-d(T/2), y0+.003, DOOR/2), (T-.004, .006, DOOR), m['steel'], 0)          # linings in the hole
        g.box((xw-d(T/2), y0+OPEN-.003, DOOR/2), (T-.004, .006, DOOR), m['steel'], 0)
        g.box((xw+d(.045), a-.015, DOOR/2+.01), (.078, .03, DOOR+.02), m['bars'], .003)   # the stop the leaf hits
        g.box((xw+d(.082), a-.02, 1.12), (.012, .05, .2), m['steel'], .002)                 # keeper
        for z in (.4, 1.12, 1.8):
            g.cylinder((xw+d(.084), a-.02, z), (xw+d(.09), a-.02, z), .006, m['steel'], 8)
        r0, r1 = a-.1, b+SLIDE+.08
        g.box((xw+d(.004), (r0+r1)/2, RAIL+.08), (.008, r1-r0, .16), m['bars'], .002)       # rail box
        g.box((xw+d(.05), (r0+r1)/2, RAIL+.155), (.1, r1-r0, .01), m['bars'], .002)
        g.box((xw+d(.095), (r0+r1)/2, RAIL+.08), (.01, r1-r0, .16), m['bars'], .002)
        for k0, k1 in ((.008, .037), (.055, .09)):
            g.box((xw+d((k0+k1)/2), (r0+r1)/2, RAIL+.005), (k1-k0, r1-r0, .01), m['bars'], .002)
        for y in (r0+.02, r1-.02):
            g.box((xw+d(.05), y, RAIL+.08), (.09, .01, .16), m['bars'], .002)
        for y in np.linspace(r0+.15, r1-.15, 4):
            g.cylinder((xw+d(.096), y, RAIL+.11), (xw+d(.103), y, RAIL+.11), .008, m['steel'], 6)
    bar_uv(name+'_Frame')
    node = joint(name, root, (xw, a+(0 if shut else SLIDE), 0))
    L = b-a
    with part(name+'_Leaf', node, segments=1, unwrap=False) as g:
        mid = (D0+D1)/2
        for y in (.03, L-.03):                               # stiles
            g.box((d(mid), y, 1.06), (D1-D0, .06, 2.08), m['bars'], .003)
        for z, t in ((.055, .08), (2.06, .06), (.75, .05), (1.42, .05)):
            g.box((d(mid), L/2, z), (D1-D0, L-.12, t), m['bars'], .003)
        for k in range(7):                                   # flat bars, edge on to the corridor
            y = .06+(k+.5)*(L-.12)/7
            g.box((d(mid), y, 1.06), (.05, .014, 1.92), m['bars'], .002)
        g.box((d(D1+.03), .1, 1.12), (.07, .15, .27), m['bars'], .006)                # lock box
        g.box((d(mid), .1, 1.12), (D1-D0+.005, .15, .27), m['bars'], .004)
        g.cylinder((d(D1+.065), .11, 1.16), (d(D1+.069), .11, 1.16), .02, m['steel'], 12)
        g.box((d(D1+.07), .11, 1.145), (.004, .006, .022), m['dark'], .001)
        for z in (1.02, 1.22):
            for y in (.04, .16):
                g.cylinder((d(D1+.065), y, z), (d(D1+.068), y, z), .005, m['steel'], 6)
        for z in (.98, 1.3):                                 # the pull
            g.box((d(D1+.025), .25, z), (.05, .02, .02), m['steel'], .003)
        g.cylinder((d(D1+.05), .25, .97), (d(D1+.05), .25, 1.31), .011, m['steel'], 10)
        for y in (.14, L-.14):                               # hangers up into the rail
            g.box((d(.045), y, 2.15), (.01, .08, .12), m['bars'], .002)
            g.cylinder((d(.037), y, RAIL+.045), (d(.053), y, RAIL+.045), .035, m['dark'], 14)
    bar_uv(name+'_Leaf')
    joint('Grip_'+name, node, (d(D1+.05), .25, 1.14))
    return node


def bunk(root, m, s, c, k):
    """A welded bunk against the back wall and a folded blanket; how each cell differs is in k."""
    x0 = s*(BACK-.4)
    y = c+1.65+(0, .05, -.04, .02)[k]
    with part(f'Bunk_{"LR"[s > 0]}{k+1}', root, segments=1, unwrap=False) as g:
        g.box((x0, y, .45), (.8, 1.9, .05), m['bunk'], .006)
        for dx in (-.37, .37):
            for dy in (-.92, .92):
                g.box((x0+dx, y+dy, .215), (.05, .05, .43), m['bunk'], .004)
        g.box((x0, y, .52), (.74, 1.82, .09), m['wool'], .03)                       # thin mattress
        fold = (.04, -.06, .1, 0)[k]
        g.box((x0+s*.05, y-.6+fold, .6+.003), (.5, .4, .07), m['wool'], .025)      # folded blanket
    project(f'Bunk_{"LR"[s > 0]}{k+1}')


def gate(root, m):
    """The heavy barred gate across the far end: a grille wall with a hinged leaf, shut."""
    node = joint('Gate', root, (0, END, 0))
    with part('Gate_Grille', node, segments=1, unwrap=False, smooth_angle=.7) as g:
        for x in (-W+.03, W-.03):
            g.box((x, 0, H/2), (.06, .1, H), m['bars'], .004)
        g.box((0, 0, H-.04), (2*W, .1, .08), m['bars'], .004)
        g.box((0, 0, 2.2), (2*W-.06, .1, .08), m['bars'], .004)
        g.box((0, 0, .02), (2*W, .12, .04), m['steel'], .004)
        for x in np.linspace(-W+.11, W-.11, 21):                                    # round bars over the door height
            if abs(x+.05) > .58:
                g.cylinder((x, 0, .04), (x, 0, 2.16), .014, m['bars'], 10)
            g.cylinder((x, 0, 2.24), (x, 0, H-.08), .014, m['bars'], 10)
        for z in (.9, 1.7):
            for x0, x1 in ((-W+.06, -.68), (.58, W-.06)):
                g.box(((x0+x1)/2, 0, z), (x1-x0, .07, .012), m['bars'], .002)
        for x in (-.68, .58):
            g.box((x, 0, 1.1), (.07, .1, 2.2), m['bars'], .004)
    bar_uv('Gate_Grille')
    with part('Gate_Leaf', node, segments=1, unwrap=False, smooth_angle=.7) as g:
        x0, x1 = -.64, .54
        for x in (x0+.03, x1-.03):
            g.box((x, 0, 1.08), (.05, .07, 2.08), m['bars'], .004)
        for z in (.08, .9, 1.7, 2.11):
            g.box(((x0+x1)/2, 0, z), (x1-x0-.1, .06, .06 if z in (.08, 2.11) else .014), m['bars'], .003)
        for x in np.linspace(x0+.13, x1-.13, 7):
            g.cylinder((x, 0, .11), (x, 0, 2.08), .014, m['bars'], 10)
        g.box((x1-.12, -.06, 1.15), (.18, .06, .3), m['bars'], .006)
        g.cylinder((x1-.1, -.09, 1.2), (x1-.1, -.094, 1.2), .022, m['steel'], 12)
        g.box((x1-.12, .0, 1.15), (.19, .062, .32), m['bars'], .004)
        for z in (.35, 1.8):                                                         # hinges on the grille post
            g.cylinder((x0-.005, 0, z-.08), (x0-.005, 0, z+.08), .02, m['steel'], 10)
    bar_uv('Gate_Leaf')


def slide(node, start, end):
    """Pushed shut: speeds up, hits the stop at `end`, jolts back 8 mm and settles in five frames."""
    y = node.location.y
    keys = []
    for f in range(start, end+1):
        t = (f-start)/(end-start)
        keys.append((f, y-SLIDE*(t*t*(1.6-.6*t))))            # still pushing hard when it hits
    shut = y-SLIDE
    keys += [(end+1, shut+.008), (end+2, shut+.005), (end+3, shut), (end+4, shut+.002), (end+5, shut)]
    animate(node, 'location', [(f, (node.location.x, v, 0)) for f, v in [(0, y)]+keys])


def build(directory):
    m = surfaces()
    root = joint('PrisonCorridor')
    floor(root, m)
    walls(root, m)
    skirting(root, m)
    ceiling(root, m)
    doors = joint('Doors', root)
    for s, side in ((-1, 'L'), (1, 'R')):
        for k, c in enumerate(CELLS):
            name = f'Door_{side}{k+1}'
            node = door(doors, m, name, s, c+OPEN0, name != 'Door_L2')
            bunk(root, m, s, c, k)
            if name == 'Door_L2':
                moving = node
    gate(root, m)
    joint('Follow', moving, (.09, .25, 1.14))
    close = joint('Closeup', root, (-W+.1, CELLS[1]+OPEN0, 1.12))
    close['hh'] = .45
    bpy.context.scene.frame_end = 66
    slide(moving, 12, 48)
    meant = [('meant', 'Door_L2_Leaf', 'Door_L2_Frame')]
    export(root, directory, budget=45000, animated=True, checks=meant+[('moves', 'Grip_Door_L2', .9), ('engaged', 'Door_L2_Leaf', 'Door_L2_Frame', .05)])
