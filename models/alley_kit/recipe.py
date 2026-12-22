"""Pieces of a narrow alley in a small Iranian town. Brief: brief.md
Same bricks and cement as the house in it: shab_modeling/brick.py."""
from math import exp, pi, sin
from tempfile import TemporaryDirectory
import bpy
import numpy as np
from shab_modeling import export, joint, material, part
from shab_modeling import paint
from shab_modeling.brick import BRICK, BRICK_COLS, BRICK_ROWS, COURSE, DIRTY, JOINT, TALL, paint_bricks, paint_cement, paint_mortar
from shab_modeling.paint import crack, grain, mix, project, put, rgb, step
from shab_modeling.parts import disc, moulding, rects, tube

FRONT, BACK, SINK = -.125, .125, .008                 # the back of every wall; how deep the mortar lies
PLINTH, ROWS = .24, 39                  # courses level with the house's
SOLDIER = PLINTH+ROWS*COURSE            # a standing row on top, then the cap
CAP = 2.99
HIGH = 3.04


# Pictures

def cells(rng, h, w, count, warp):
    """Distance to the nearest crack of a dried or tired surface, in pixels. It repeats at the edges."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    y += (grain(rng, h, w, 14, 14, 4)-.5).astype(np.float32)*warp
    x += (grain(rng, h, w, 14, 14, 4)-.5).astype(np.float32)*warp
    near = np.full((h, w), 1e9, np.float32)
    second = near.copy()
    for a, b in rng.random((count, 2)):
        dy, dx = np.abs(y-a*h) % h, np.abs(x-b*w) % w
        d = np.hypot(np.minimum(dy, h-dy), np.minimum(dx, w-dx))
        second = np.minimum(second, np.maximum(near, d))
        near = np.minimum(near, d)
    return second-near


def spot(u, v, at, size, noise, ragged=1.6):
    """1 inside a ragged blob."""
    return 1-step(.94, 1, ((u-at[0])/size[0])**2+((v-at[1])/size[1])**2+ragged*(noise-.5))


def bond(rng, h, w, scale, long, tall, gap):
    """Bricks laid in a picture: (1 on a brick and 0 in a joint, a tone for each)."""
    y, x = np.mgrid[0:h, 0:w]/scale
    row = (y//tall).astype(int)
    x = x+(row % 2)*long/2
    col = (x//long).astype(int)
    edge = np.minimum(np.minimum(x % long, long-x % long), np.minimum(y % tall, tall-y % tall))
    return step(gap*.3, gap*.8, edge+(grain(rng, h, w, 90, 120, 3)-.5)*gap), rng.random((row.max()+1, col.max()+1))[row, col]


def paint_mud(folder, mat):
    """Mud and straw, 4 m by 3 m."""
    rng = np.random.default_rng(31)
    h, w, scale = 1536, 2048, 512
    v, u = np.mgrid[0:h, 0:w]/scale
    soft, mid, fine = grain(rng, h, w, 4, 5, 5), grain(rng, h, w, 26, 34, 5), grain(rng, h, w, 330, 440, 2)
    color = mix(np.broadcast_to(rgb('#a5845c'), (h, w, 3)), rgb('#c4a67b'), step(.25, .75, soft*.6+mid*.4))*(.9+.2*fine)[..., None]
    straw = np.zeros((h, w))
    n = 15000
    y, x, turn, long = rng.random(n)*h, rng.random(n)*w, rng.random(n)*pi, 6+rng.random(n)*16
    for k in np.linspace(-.5, .5, 24):
        straw[(y+np.sin(turn)*long*k).astype(int) % h, (x+np.cos(turn)*long*k).astype(int) % w] = .5+.5*rng.random(n)
    color = mix(color, rgb('#dcc594'), straw*.6)
    runs = step(.52, .78, grain(rng, h, w, 2, 90, 4))*step(.8, 2.9, v)
    color = mix(color, rgb('#7d6242'), runs*.45)
    line = cells(rng, h, w, 75, 130)
    where = step(.42, .62, grain(rng, h, w, 4, 5, 3))
    cracks = (1-step(.8, 3.4, line))*where
    for k, dots in enumerate((((.5, 1.0), (1.4, 1.16), (2.3, 1.02), (2.9, 1.1)), ((.3, 3.2), (1.0, 3.05), (1.9, 3.22)))):
        cracks = np.maximum(cracks, crack(h, w, [(a*scale, b*scale) for a, b in dots], 3.2-k*.8, rng))
    # the plaster has come off here and the mud bricks show
    bare = np.maximum(spot(u, v, (2.62, 1.0), (.5, .4), mid), spot(u, v, (.42, .42), (.36, .26), mid))
    cracks = cracks*(1-bare)
    color = color*(1-.6*cracks)[..., None]
    laid, tone = bond(rng, h, w, scale, .23, .085, .018)
    adobe = mix(np.broadcast_to(rgb('#86694a'), (h, w, 3)), rgb('#a88661'), laid*(.5+.5*tone))*(.85+.3*fine)[..., None]
    lip = np.clip(bare*(1-bare)*4, 0, 1)
    color = mix(mix(color, adobe, bare), rgb('#5f4930'), lip*.5)
    damp = 1-step(0, .1, v-.12-.35*grain(rng, 1, w, 1, 9, 4)-.1*(mid-.5))
    color = mix(color, color*rgb('#a08d78'), damp*.8)
    salt = np.exp(-((v-.2-.35*(soft-.3))/.05)**2)*step(.5, .7, mid)
    color = mix(color, rgb('#d9ccb2'), salt*.45)
    put(folder, mat, color, mid*9+fine*1.5+straw*1.1-cracks*4+bare*(laid*4-9))


def paint_render(folder, mat):
    """Cement render with patches from three different years, 4 m by 3 m."""
    rng = np.random.default_rng(32)
    h, w, scale = 1536, 2048, 512
    v, u = np.mgrid[0:h, 0:w]/scale
    soft, mid, fine = grain(rng, h, w, 4, 6, 5), grain(rng, h, w, 26, 34, 5), grain(rng, h, w, 330, 440, 2)
    sweep = grain(rng, h, w, 60, 18, 3)                        # the trowel
    color = mix(np.broadcast_to(rgb('#8e897d'), (h, w, 3)), rgb('#b1ab9c'), step(.25, .75, soft*.7+mid*.3))*(.9+.2*fine)[..., None]
    height = fine*1.5+sweep*4+mid*4
    for at, size, tone, up in (((2.9, 1.5), (.62, .5), '#a39c8c', 3), ((1.1, .75), (.45, .62), '#7f7a70', 4), ((.5, 2.2), (.3, .26), '#bab3a2', 3)):
        # patches are cut nearly square
        a = np.maximum(np.abs(u-at[0])/size[0], np.abs(v-at[1])/size[1])+(mid-.5)*.22
        on = 1-step(.97, 1, a)
        seam = np.exp(-((a-.99)/.018)**2)
        color = mix(mix(color, rgb(tone)*(.9+.2*sweep)[..., None], on*.85), rgb('#5d574d'), seam*.5)
        height = height+on*up-seam*2
    runs = step(.54, .8, grain(rng, h, w, 2, 110, 4))*step(.6, 2.9, v)
    color = mix(color, rgb('#575148'), runs*.5)
    cracks = 0
    for k, dots in enumerate((((0, 1.9), (.8, 2.02), (1.7, 1.86), (2.9, 1.98)), ((1.2, 3.4), (2.0, 3.28), (2.9, 3.42)), ((.9, 2.02), (1.3, 2.32), (1.5, 2.4)))):
        cracks = np.maximum(cracks, crack(h, w, [(a*scale, b*scale) for a, b in dots], 2.4-k*.4, rng))
    # fallen off at the foot: yellow brick behind it
    bare = spot(u, v, (3.35, .3), (.42, .27), mid, 1)
    cracks = cracks*(1-bare)
    color = color*(1-.65*cracks)[..., None]
    laid, tone = bond(rng, h, w, scale, BRICK+JOINT, COURSE, .014)
    brick = mix(np.broadcast_to(rgb('#8b8171'), (h, w, 3)), rgb('#b48f5c'), laid*(.65+.35*tone))*(.85+.3*fine)[..., None]
    lip = np.clip(bare*(1-bare)*4, 0, 1)
    color = mix(mix(color, brick, bare), rgb('#544e44'), lip*.5)
    line = .12+.4*grain(rng, 1, w, 1, 9, 4)+.1*(mid-.5)
    damp = 1-step(-.01, .05, v-line)
    color = mix(color, color*rgb('#8d8474'), damp*.75)
    color = mix(color, rgb('#d6d0c2'), np.exp(-((v-line-.02)/.022)**2)*step(.4, .7, mid)*.6)
    color = mix(color, rgb('#b79f79'), (1-step(0, .1, v+.06*(mid-.5)))*.7)
    put(folder, mat, color, height-cracks*3.5+bare*(laid*4-10))


def paint_steel(folder, mat, seed, size, deep, pale, weak):
    """Old gloss paint on a steel door, size in metres (along, up). weak(x, z) says how ready it is to fall off."""
    rng = np.random.default_rng(seed)
    h, w = 2048, 2048 if size[0] > 1.5 else 1024
    z, x = (np.arange(h)/h*size[1])[:, None], (np.arange(w)/w*size[0])[None]
    up, along = round(size[1]*4), round(size[0]*4)
    soft, mid, small, fine = (grain(rng, h, w, up*k, along*k, o) for k, o in ((1, 5), (5, 5), (20, 3), (60, 2)))
    color = mix(np.broadcast_to(rgb(deep), (h, w, 3)), rgb(pale), .25+.5*step(.2, .8, soft*.7+mid*.3))*(.96+.08*fine)[..., None]
    chalk = step(.45, .8, grain(rng, h, w, 3, along*20, 4))
    color = mix(color, rgb(pale)*.6+.36, chalk*.35)
    dust = 1-step(0, .55, z+.3*(mid-.5))
    color = mix(color, rgb('#b59a6e'), dust*.5)
    ready = weak(x, z)+.62*(mid-.5)+.3*(small-.5)
    gone, primer = step(.3, .335, ready), step(.25, .28, ready)
    run = np.zeros((h, w))
    strong = gone*step(.4, .62, grain(rng, 1, w, 1, along*26, 3))
    for r in range(h-2, -1, -1):
        run[r] = np.maximum(strong[r], run[r+1]*.993)
    color = mix(color, rgb('#8a5a35'), np.clip(run*(1-gone)*.5, 0, 1))
    rust = mix(mix(np.broadcast_to(rgb('#3f281d'), (h, w, 3)), rgb('#6b4330'), step(.3, .65, small)), rgb('#8a5c3c'), step(.6, .8, fine)*.6)
    color = mix(mix(color, rgb('#8c8172'), primer*(1-gone)*.8), rust, gone)
    put(folder, mat, color, (1-gone)*1.6+gone*small*3+fine*.35+soft*2, .5+.36*gone+.16*dust+.1*chalk)


def paint_asphalt(folder, mat):
    """4 m by 4 m. The cracks go on from tile to tile."""
    rng = np.random.default_rng(34)
    n, scale = 2048, 512
    y, x = np.mgrid[0:n, 0:n]/scale
    x = x-2
    soft, mid, fine, stones = grain(rng, n, n, 5, 5, 5), grain(rng, n, n, 34, 34, 5), grain(rng, n, n, 420, 420, 2), grain(rng, n, n, 260, 260, 1)
    color = mix(np.broadcast_to(rgb('#68635b'), (n, n, 3)), rgb('#8b8478'), step(.25, .75, soft*.6+mid*.4))*(.82+.36*fine)[..., None]
    grit = step(.66, .74, stones)
    color = mix(color, rgb('#b0a693'), grit*.5)
    big = cells(rng, n, n, 26, 260)
    tired = step(.5, .62, grain(rng, n, n, 5, 5, 3))           # worn to a net of small cracks here and there
    net = cells(rng, n, n, 420, 60)
    cracks = np.maximum(1-step(1.6, 5.5, big+5*(mid-.5)), (1-step(.8, 3, net))*tired)
    color = mix(color, rgb('#3d3932'), cracks*.8)
    worn = step(.67, .7, mid)*tired
    color = mix(color, rgb('#9d8a6c'), worn*.6)
    side = 2-np.abs(x)
    dust = 1-step(.05, .75, side+1.1*(soft-.5)+.5*(mid-.5))
    color = mix(color, rgb('#b89d75')*(.9+.2*fine)[..., None], np.clip(dust*.92+.16*step(.4, .7, soft), 0, 1))
    put(folder, mat, color, (fine*2.4+grit*2)*(1-.6*dust)+mid*5-cracks*4*(1-.7*dust)-worn*3)


def paint_patch(folder, mat):
    rng = np.random.default_rng(35)
    n = 512
    soft, fine = grain(rng, n, n, 5, 5, 4), grain(rng, n, n, 130, 130, 2)
    grit = step(.64, .74, grain(rng, n, n, 90, 90, 1))
    color = mix(np.broadcast_to(rgb('#45423e'), (n, n, 3)), rgb('#605b53'), step(.3, .7, soft))*(.8+.4*fine)[..., None]
    put(folder, mat, mix(mix(color, rgb('#948a79'), grit*.45), rgb('#a58e6c'), step(.5, .8, soft)*.35), fine*2+grit*2)


def surfaces(folder):
    flat = lambda n, c, r, m=0: material(n, c, metallic=m, roughness=r)
    m = dict(brick=flat('Brick', '#c7a36b', .92), mortar=flat('Mortar', '#a89e8c', .95), cement=flat('Cement', '#979186', .93),
             steel=flat('Steel', '#a9a9a4', .34, .85), dull=flat('Dull_Steel', '#77756f', .55, .7), black=flat('Black_Plastic', '#17181a', .45))
    for name, color in (('mud', '#b3946a'), ('render', '#9d978a'), ('green', '#6f8a72'), ('blue', '#4b7391'), ('asphalt', '#79746a'), ('patch', '#524e48')):
        m[name] = material({'mud': 'Mud_Straw', 'render': 'Cement_Render', 'green': 'Gate_Green', 'blue': 'Door_Blue_Paint', 'asphalt': 'Asphalt', 'patch': 'Asphalt_New'}[name], color, roughness=.94)
    paint_bricks(folder, m['brick'])
    paint_mortar(folder, m['mortar'])
    paint_cement(folder, m['cement'])
    paint_mud(folder, m['mud'])
    paint_render(folder, m['render'])
    paint_asphalt(folder, m['asphalt'])
    paint_patch(folder, m['patch'])
    foot = lambda z, k=.5: k*np.exp(-np.clip(z, 0, None)/.06)+.15*np.exp(-np.clip(z, 0, None)/.3)
    near = lambda x, z, a, b, r: np.exp(-((x-a)**2+(z-b)**2)/r**2)
    paint_steel(folder, m['green'], 36, (2.5, 2.45), '#587560', '#8aa088',
                lambda x, z: foot(z-.05)+.3*near(x, z, 1.33, 1.05, .09)+.2*near(x, z, .3, 1.0, .12)+.22*near(x, z, 2.1, .98, .14)+.16*np.exp(-np.abs(x-1.25)/.03))
    paint_steel(folder, m['blue'], 37, (1.06, 2.16), '#2f5f86', '#5d8aa8',
                lambda x, z: foot(z-.06, .55)+.3*near(x, z, .93, 1.04, .07)+.2*near(x, z, .3, .9, .08))
    return m


# Pieces. Each stands at its own origin, front towards -Y

def courses(long, phase=0, ends=JOINT/2, hole=None):
    """(s0, z0, s1, z1, standing) for a brick face `long` metres wide; hole: (s0, s1, top)."""
    out = []
    for k in range(ROWS):
        z = PLINTH+COURSE*k+JOINT
        spans = [(ends, long-ends)]
        if hole and z < hole[2]:
            spans = [(ends, hole[0]), (hole[1], long-ends)]
        for lo, hi in spans:
            s = ends-(0, .1075)[(k+phase) % 2]
            while s < hi:
                a, b = max(s, lo), min(s+BRICK, hi)
                if b-a > .025:
                    out.append((a, z, b, z+TALL, False))
                s += BRICK+JOINT
    n = round(long/COURSE)
    wide = long/n
    return out+[(wide*i+JOINT/2, SOLDIER+JOINT, wide*(i+1)-JOINT/2, CAP, True) for i in range(n)]


def brickwork(name, parent, m, faces, seed):
    """faces: (start, way along, way out, bricks, places along it where water runs)."""
    rows = []
    with part(name, parent, unwrap=False) as g:
        for start, along, out, bricks, wet in faces:
            at = lambda s, z, d: (start[0]+along[0]*s+out[0]*d, start[1]+along[1]*s+out[1]*d, z)
            for i, (a, b, c, d, standing) in enumerate(bricks):
                lift = (0, .0012, -.0008, .0018, .0004, -.0014, .001)[(i*5+i//19) % 7] if i % 71 != 37 else -.0045
                g.loft([[at(s, z, e) for s, z in ((a+k, b+k), (c-k, b+k), (c-k, d-k), (a+k, d-k))] for k, e in ((0, -SINK-.004), (.0022, lift))], m['brick'])
                rows.append((a, b, c, d, standing, wet))
    mesh = bpy.data.objects[name].data
    if len(mesh.polygons) != 6*len(rows) or len(mesh.vertices) != 8*len(rows):
        raise ValueError('Eight corners and six faces to a brick')
    layer = mesh.uv_layers.new(name='UVMap')
    pick = np.random.default_rng(seed).random((len(rows), 3))
    for p in mesh.polygons:
        i = p.vertices[0]//8
        a, b, c, d, standing, wet = rows[i]
        s, z = (a+c)/2, (b+d)/2
        dirt = .7*(z > 2.8)+.6*exp(-(z-PLINTH)/.2)+sum(.7*exp(-((s-q)/.1)**2)*exp(-(2.9-z)/.8) for q in wet)
        sooty = pick[i, 0] < dirt
        row = DIRTY+int(pick[i, 1]*(BRICK_ROWS-DIRTY)) if sooty else int(pick[i, 1]*DIRTY)
        col = int(pick[i, 2]*BRICK_COLS)
        for k in p.loop_indices:
            v = mesh.loops[k].vertex_index % 8
            inner = .011*(v > 3)
            right, top = v % 4 in (1, 2), v % 4 in (2, 3)
            x, y = (1-inner if right else inner), (1-inner*3 if top else inner*3)
            if standing:
                x, y = y, 1-x
            else:
                x *= (c-a)/BRICK
            layer.data[k].uv = (col+.008+.984*x)/BRICK_COLS, (row+.02+.96*y)/BRICK_ROWS


def cement_uv(x, z, c):
    return (x+3)/6, z/.75


def wall_brick(root, m, node):
    with part('Wall_Brick_Core', node, unwrap=False) as g:
        g.box((0, SINK/2, CAP/2), (4, .25-SINK, CAP), m['mortar'], 0)
        edge = ((-1.5, 1.32), (-1.46, 1.08), (-1.3, 1.0), (-1.12, 1.04), (-.95, .96), (-.78, 1.1), (-.8, 1.36), (-.72, 1.55), (-.9, 1.68), (-1.16, 1.62), (-1.38, 1.66))
        rings = [[(-1.13+(x+1.13)*k, y, 1.3+(z-1.3)*k) for x, z in edge] for k, y in ((1, FRONT+.004), (1, FRONT-.002), (.97, FRONT-.006))]
        g.loft(rings, m['mortar'])
        g.box((0, 0, (CAP+HIGH)/2), (3.998, .31, HIGH-CAP), m['mortar'], .006)
    project('Wall_Brick_Core')
    brickwork('Wall_Brick_Bricks', node, m, [((-2, FRONT), (1, 0), (0, -1), courses(4), (.9, 3.1))], 41)
    with part('Wall_Brick_Plinth', node, unwrap=False) as g:
        g.box((0, FRONT+.004, PLINTH/2), (3.998, .048, PLINTH), m['cement'], .005)
    project('Wall_Brick_Plinth', cement_uv)


def corner(root, m, node):
    h, t = .75, .25
    with part('Corner_Core', node, unwrap=False) as g:
        # one L: no joint inside. Its ends are flush, its faces lie behind the bricks
        a, b = h-SINK, h-t+SINK
        ell = [(-a, -h), (-b, -h), (-b, b), (h, b), (h, a), (-a, a)]
        g.loft([[(x, y, z) for x, y in ell] for z in (0, CAP)], m['mortar'])
        a, b = h+.03, h-t-.03
        ell = [(-a, -h+.001), (-b, -h+.001), (-b, b), (h-.001, b), (h-.001, a), (-a, a)]
        g.loft([[(x, y, z) for x, y in ell] for z in (CAP, HIGH)], m['mortar'])
    project('Corner_Core')
    j = JOINT/2
    brickwork('Corner_Bricks', node, m, [
        ((-h+t, h-t), (1, 0), (0, -1), courses(2*h-t), (.3,)), ((-h+t, -h), (0, 1), (1, 0), courses(2*h-t, 1), ()),
        ((h, h), (-1, 0), (0, 1), courses(2*h, 0), (1.0,)), ((-h, h), (0, -1), (-1, 0), courses(2*h, 1), ())], 42)
    with part('Corner_Plinth', node, unwrap=False) as g:
        a, b = h+.018, h-t-.018
        ell = [(-a, -h+.001), (-b, -h+.001), (-b, b), (h-.001, b), (h-.001, a), (-a, a)]
        g.loft([[(x, y, z) for x, y in ell] for z in (0, PLINTH)], m['cement'])
    project('Corner_Plinth', cement_uv)


def sheet(g, mat, half, front, tops, heights, columns, back=BACK):
    """A plastered wall: a grid of front points, a soft top, a flat back. front(x, z) is how far it bulges; tops(x) its height."""
    rings = []
    for i in range(columns+1):
        x = -half+2*half*i/columns
        top = tops(x)
        ring = [(x, FRONT-front(x, z), z*(top-.05)) for z in heights]
        ring += [(x, FRONT+.02, top-.02), (x, FRONT+.07, top), (x, back-.06, top-.004), (x, back, top-.05), (x, back, 0)]
        rings.append(ring)
    g.loft(rings, mat)


def footing(g, long, mat):
    """Under a wall whose foot is set back: closes the gap to the ground or the channel."""
    g.box((0, 0, -.051), (long, .25, .098), mat, 0)


def wall_mud(root, m, node):
    def fade(x):
        return step(0, .35, 2-abs(x))
    def front(x, z):
        z *= 2.85
        bulge = .013*sin(2.1*x+1.3*z)+.009*sin(4.7*x-2.2*z+1)+.006*sin(9.1*x+5.3*z)
        eaten = .035*exp(-((z-.16)/.17)**2)*(.6+.4*sin(3.3*x+.5))          # damp has eaten the foot
        hole = .02*exp(-(((x-.62)/.42)**2+((z-1)/.33)**2)**2)+.02*exp(-(((x+1.58)/.3)**2+((z-.42)/.22)**2)**2)
        return float(fade(x)*(bulge-eaten-hole))
    def tops(x):
        return float(2.87+fade(x)*(.035*sin(2.3*x+.4)+.022*sin(6.1*x)+.016*sin(13*x+2)-.07*exp(-((x-1.05)/.22)**2)))
    heights = [i/24 for i in range(25)]
    with part('Wall_Mud_Body', node, unwrap=False, smooth_angle=.9) as g:
        sheet(g, m['mud'], 2, front, tops, heights, 40)
        footing(g, 4, m['mud'])
    project('Wall_Mud_Body', lambda x, z, c: ((x+2)/4, z/3))


def wall_cement(root, m, node):
    def front(x, z):
        return float(step(0, .3, 2-abs(x))*(.005*sin(2.6*x+2*z)+.003*sin(7*x-5*z)-.014*exp(-(((x-1.35)/.36)**2+((z*2.9-.28)/.24)**2)**2)))
    with part('Wall_Cement_Body', node, unwrap=False, smooth_angle=.7) as g:
        sheet(g, m['render'], 2, front, lambda x: 2.93, [i/12 for i in range(13)], 24)
        footing(g, 4, m['render'])
    project('Wall_Cement_Body', lambda x, z, c: ((x+2)/4, z/3))
    with part('Wall_Cement_Cap', node, unwrap=False) as g:
        cuts = (-1.999, -.93, .18, 1.12, 1.999)
        for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
            g.box(((a+b)/2, 0, 2.945+.0015*(i % 2)), (b-a-.005*(i < 3), .32, .06), m['mortar'], .007)
    project('Wall_Cement_Cap')


def gate_car(root, m, node):
    """Two leaves between rendered pillars, under a concrete beam."""
    top, sill, inner = 2.42, .05, 1.25
    with part('Gate_Car_Pillars', node, unwrap=False) as g:
        for s in (-1, 1):
            g.box((s*(inner+.125), 0, 1.45), (.25, .25, 2.9), m['render'], 0)
        g.box((0, .004, (top+2.9)/2), (2*inner, .242, 2.9-top), m['render'], 0)
        g.box((0, 0, 2.928), (2.998, .33, .06), m['mortar'], .007)
        g.box((0, .01, sill/2), (2*inner, .22, sill), m['mortar'], .006)
        footing(g, 3, m['mortar'])
    project('Gate_Car_Pillars', lambda x, z, c: ((x+2)/4, z/3) if c.z < 2.899 and c.z > sill+.001 else (x, z))
    green, y = m['green'], -.045
    with part('Gate_Car_Leaves', node, unwrap=False) as g:
        # posts and stop, welded to the pillars; a board behind every gap
        for s in (-1, 1):
            g.box((s*(inner-.0225), y+.02, (sill+top)/2), (.045, .07, top-sill), green, .003)
        g.box((0, y+.02, top-.0225), (2*inner-.092, .07, .045), green, .003)
        g.box((0, y+.034, (sill+top)/2), (2*inner-.08, .006, top-sill-.004), m['black'], 0)
        for s in (-1, 1):
            lo, hi, b, t = .006, 1.2, sill+.018, top-.052
            x0, x1 = (lo, hi) if s > 0 else (-hi, -lo)
            # frame of square tube and a middle rail
            rects(g, [(x0, b, x1, t, y+.024), (x0, b, x1, t, y-.017), (x0+.003, b+.003, x1-.003, t-.003, y-.02),
                      (x0+.047, b+.047, x1-.047, t-.047, y-.02), (x0+.05, b+.05, x1-.05, t-.05, y-.017), (x0+.05, b+.05, x1-.05, t-.05, y+.024)], green, True)
            g.box(((x0+x1)/2, y, .93), (x1-x0-.099, .036, .05), green, .003)
            # ribbed sheet above the rail
            a, e, n = x0+.048, x1-.048, 11
            line = []
            for i in range(n):
                p = (e-a)/n
                line += [(a+p*i, 0), (a+p*(i+.3), 0), (a+p*(i+.42), -.011), (a+p*(i+.88), -.011)]
            line += [(e, 0), (e, .012), (a, .012)]
            g.loft([[(x, y+.002+d, z) for x, d in line] for z in (.953, t-.048)], green)
            # two pressed panels under it
            g.box(((x0+x1)/2, y+.008, (b+.93)/2), (x1-x0-.097, .012, .93-b-.05), green, 0)
            mid = (x0+x1)/2
            for p, q in ((x0+.1, mid-.04), (mid+.04, x1-.1)):
                moulding(g, (p, b+.1, q, .85), .026, y+.002, -.009, green)
                rects(g, [(p+.06, b+.16, q-.06, .79, y+.004), (p+.075, b+.175, q-.075, .775, y-.005)], green)
        g.box((.0, y-.0245, (sill+top)/2), (.05, .011, top-sill-.1), green, .002)      # covers the gap between the leaves
    project('Gate_Car_Leaves', lambda x, z, c: ((x+inner)/2.5, z/2.45))
    with part('Gate_Car_Iron', node, unwrap=False, smooth_angle=.6) as g:
        steel, dull = m['steel'], m['dull']
        for s in (-1, 1):
            for z in (.35, 1.2, 2.1):
                g.cylinder((s*1.2025, y-.022, z-.06), (s*1.2025, y-.022, z+.06), .011, dull, 10)
        g.box((.085, y-.027, 1.06), (.1, .022, .15), dull, .003)
        disc(g, (.085, y-.037, 1.085), ((.014, 0), (.014, .004), (.011, .006)), steel, 14)
        g.box((.085, y-.043, 1.085), (.0026, .002, .012), m['black'], 0)
        for x in (-.085, .2):
            tube(g, [(x, y, 1.0), (x, y-.062, 1.0), (x, y-.062, 1.17), (x, y, 1.17)], .008, dull, 8, .02)
    project('Gate_Car_Iron')


def door_blue(root, m, node):
    half, hole, top, sill = .75, .5, PLINTH+30*COURSE, .06
    with part('Door_Blue_Core', node, unwrap=False) as g:
        for s in (-1, 1):
            g.box((s*(half+hole)/2, SINK/2, top/2), (half-hole, .25-SINK, top), m['mortar'], 0)
        g.box((0, SINK/2, (top+CAP)/2), (2*half, .25-SINK, CAP-top), m['mortar'], 0)
        g.box((0, 0, (CAP+HIGH)/2), (2*half-.002, .31, HIGH-CAP), m['mortar'], .006)
        g.box((0, -.022, sill/2), (2*hole-.002, .24, sill), m['mortar'], .008)
    project('Door_Blue_Core')
    brickwork('Door_Blue_Bricks', node, m, [((-half, FRONT), (1, 0), (0, -1), courses(2*half, hole=(half-hole, half+hole, top)), (.75,))], 43)
    with part('Door_Blue_Plinth', node, unwrap=False) as g:
        for s in (-1, 1):
            g.box((s*(half+hole)/2, FRONT+.004, PLINTH/2), (half-hole-.002, .048, PLINTH), m['cement'], .005)
    project('Door_Blue_Plinth', cement_uv)
    blue, y = m['blue'], -.03
    with part('Door_Blue_Leaf', node, unwrap=False) as g:
        for s in (-1, 1):
            g.box((s*(hole-.0225), y+.012, (sill+top)/2), (.045, .08, top-sill), blue, .003)
        g.box((0, y+.012, top-.0225), (2*hole-.092, .08, .045), blue, .003)
        x0, x1, b, t = -.451, .451, sill+.01, top-.049
        g.box((0, y+.034, (sill+top)/2), (2*hole-.07, .006, top-sill-.004), m['black'], 0)
        rects(g, [(x0, b, x1, t, y+.028), (x0, b, x1, t, y-.004), (x0+.003, b+.003, x1-.003, t-.003, y-.007)], blue)
        face = y-.007
        up, low = (-.36, 1.16, .36, 1.98), (-.36, .2, .36, .9)
        for r in (up, low):
            moulding(g, r, .028, face, -.011, blue)
        # a diamond above, five beads below
        cx, cz, wide, tall = 0, 1.57, .25, .33
        dia = lambda k, d: [(cx-wide*k, d, cz), (cx, d, cz-tall*k), (cx+wide*k, d, cz), (cx, d, cz+tall*k)]
        g.loft([dia(1, face+.004), dia(.96, face-.01), dia(.86, face-.01), dia(.82, face+.004)], blue, closed=True)
        g.loft([dia(.5, face+.004), dia(.46, face-.008), dia(.36, face-.008), dia(.32, face+.004)], blue, closed=True)
        for i in range(5):
            g.box((-.24+.12*i, face-.002, .55), (.026, .014, .56), blue, .005)
        g.box((0, face-.0015, 1.03), (.8, .007, .13), blue, .002)
    project('Door_Blue_Leaf', lambda x, z, c: ((x+.53)/1.06, z/2.2))
    with part('Door_Blue_Iron', node, unwrap=False, smooth_angle=.6) as g:
        x, f = .4, face-.004
        rects(g, [(x-.022, .95, x+.022, 1.15, f), (x-.022, .95, x+.022, 1.15, f-.004), (x-.018, .954, x+.018, 1.146, f-.006)], m['dull'])
        disc(g, (x, f-.005, 1.1), ((.011, 0), (.011, .016), (.024, .03), (.026, .042), (.018, .052)), m['steel'], 18)
        disc(g, (x, f-.005, 1.0), ((.009, 0), (.009, .005), (.008, .006)), m['steel'], 14)
        g.box((x, f-.0115, .999), (.0024, .0015, .009), m['black'], 0)
        # letter slot
        g.box((-.02, f-.001, 1.035), (.24, .006, .05), m['dull'], .0015)
        g.box((-.02, f-.0045, 1.035), (.2, .0016, .016), m['black'], 0)
    project('Door_Blue_Iron')


def channel(root, m, node):
    """Along x like the walls. Rim at z=0, bed 30 cm down."""
    inner, rim = .175, .255
    with part('Channel_Body', node, unwrap=False) as g:
        rings = []
        for i in range(9):
            x = -1+i/4
            w = (0, .004, -.003, .002, .005, -.004, .003, -.002, 0)[i]          # cast by hand; the ends meet the next piece
            chip = .014 if i == 2 else 0
            rings.append([(x, -rim, -.38), (x, -rim, 0), (x, -inner-.012+w-chip, 0), (x, -inner+w-chip*.5, -.012-chip), (x, -inner+.02+w, -.3),
                          (x, inner-.02+w, -.3), (x, inner+w, -.012), (x, inner+.012+w, 0), (x, rim, 0), (x, rim, -.38)])
        g.loft(rings, m['cement'])
    project('Channel_Body', lambda x, z, c: ((x+3)/6, (z+.4)/.75))
    with part('Channel_Silt', node, unwrap=False, smooth_angle=.8) as g:
        rings = []
        for i in range(13):
            x = (-1+i/6)*.998
            h = .03+.018*sin(pi*i/12)*sin(2.4*i+.6)
            rings.append([(x, -.162, -.304), (x, -.158, -.3+h*.9), (x, -.06, -.302+h*.55), (x, .05, -.3+h*.5), (x, .158, -.298+h), (x, .162, -.304)])
        g.loft(rings, m['mud'])
    project('Channel_Silt')
    with part('Channel_Bridge', node, unwrap=False) as g:
        # cast in place: a worn slab with its near corner gone
        out = [(-.02, -.3), (.7, -.3), (.7, .3), (.07, .3), (-.02, .24)]
        small = [(x+(.008 if x < .3 else -.008), y*.974) for x, y in out]
        g.loft([[(x, y, z) for x, y in o] for o, z in ((out, -.004), (out, .05), (small, .058))], m['mortar'])
    project('Channel_Bridge')


def ground(root, m, node):
    def low(x, y):
        """Never above 0. Edges are level, so any tile meets any tile."""
        edge = float(step(0, .4, 2-abs(y))*step(0, .25, 2-abs(x)))
        return edge*(-.006+.003*sin(2.2*x+1)*sin(1.9*y)+.0025*sin(4.1*x-3.3*y))
    for name, a, b, n, deep in (('Ground_Main', -2, 1.49, 22, -.1), ('Ground_Strip', 1.49, 2, 4, -.4)):      # the strip closes the end of a channel
        with part(name, node, unwrap=False, smooth_angle=.6) as g:
            rings = []
            for i in range(25):
                y = -2+i/6
                xs = [a+(b-a)*k/n for k in range(n+1)]
                rings.append([(x, y, low(x, y)) for x in xs]+[(b, y, deep), (a, y, deep)])
            g.loft(rings, m['asphalt'])
        ground_uv(name, 4)
    with part('Ground_Patch', node, unwrap=False) as g:
        edge = [(-1.05, -.62), (-.1, -.7), (.02, -.55), (.0, .28), (-.12, .4), (-.72, .37), (-.98, .42), (-1.1, .2)]
        g.loft([[(-.55+(x+.55)*k, (y+.14)*k-.14, z) for x, y in edge] for k, z in ((1, -.02), (1, -.001), (.96, .004))], m['patch'])
    ground_uv('Ground_Patch', 1)


def ground_uv(name, size):
    mesh = bpy.data.objects[name].data
    layer = mesh.uv_layers.new(name='UVMap')
    for p in mesh.polygons:
        for k in p.loop_indices:
            x, y, z = mesh.vertices[mesh.loops[k].vertex_index].co
            layer.data[k].uv = (x+.7*z+2)/size, (y+.6*z+2)/size


def build(directory):
    paint.QUALITY = 70     # all pictures together stay under 10 MB
    with TemporaryDirectory() as folder:
        m = surfaces(folder)
    root = joint('AlleyKit')
    left = pi/2
    # a sample: the inside of a corner, every joint as in the alley. The channel is lifted out to be seen
    for name, make, at, turn in (
            ('Corner', corner, (-1.5, 1.5, 0), 0), ('Wall_Brick', wall_brick, (1.25, 2.125, 0), 0), ('Door_Blue', door_blue, (4, 2.125, 0), 0),
            ('Wall_Mud', wall_mud, (-2.125, -1.25, 0), left), ('Gate_Car', gate_car, (-2.125, -4.75, 0), left),
            ('Wall_Cement', wall_cement, (6.75, 2.125, 0), 0), ('Ground', ground, (0, 0, 0), 0), ('Channel', channel, (3.6, -.6, .38), 0)):
        node = joint(name, root, at)
        node.rotation_euler.z = turn
        make(root, m, node)
    close = joint('Closeup', root, (-.75, 1.98, .75))
    close['hh'] = .75
    export(root, directory, budget=45000)
