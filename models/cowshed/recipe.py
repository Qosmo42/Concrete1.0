"""A small dairy shed, open at the front. Brief: brief.md
Realistic, not chunky: small bevels, painted wear."""
from math import cos, pi, radians, sin, tau
from tempfile import TemporaryDirectory
import bpy
import numpy as np
from mathutils import Vector
from shab_modeling import export, joint, material, part
from shab_modeling import paint
from shab_modeling.brick import paint_mortar
from shab_modeling.paint import crack, grain, mix, project, put, rgb, step
from shab_modeling.parts import tube

HALF, DEEP = 4.5, 3                       # outside of the walls
BLOCK, COURSE, JOINT, ROWS = .4, .2, .011, 7
THICK, LIP = .2, .012                     # wall, and how deep its mortar lies
TRUSSES = (-4.22, -1.407, 1.407, 4.22)
RAILS = (-4.1, -2.6, -1.1, .4, 1.9)       # stall dividers
STALL = (-.72, 1.78)                      # front and back of a stall
TROUGH = (-4.12, 1.92, -1.38, -.8)        # x0, x1, y0, y1
BASIN = (2.4, 3.3, -1.4, -.75)
DRAIN = (1.95, 2.25)
WAVE, SHEET = .0775, .775                 # corrugation, and what one sheet covers


def roof(y):
    """Middle of the corrugated sheet."""
    return 3.435-.281*abs(y)


def even(i, k=0):
    """Spreads numbers over 0 to 1 without chance: a golden-ratio row for each k."""
    return (.37*(k+1)+i*(.6180339887, .7548776662, .5698402910, .8191725134, .6710436067)[k % 5]) % 1


def surfaces():
    flat = lambda n, c, r, m=0: material(n, c, metallic=m, roughness=r)
    mats = dict(
        block=flat('Cement_Block', '#a09b90', .95), mortar=flat('Block_Mortar', '#8b867b', .96), floor=flat('Shed_Floor', '#8a8172', .93),
        concrete=flat('Trough_Concrete', '#a39d90', .9), basin=flat('Basin_Concrete', '#a39d90', .9), zinc=flat('Zinc_Sheet', '#9ea3a3', .55, .35), rust=flat('Rusty_Steel', '#74483a', .85, .1),
        pipe=flat('Pipe_Paint', '#6f98a0', .5, .1), hay=flat('Hay', '#c3a659', 1), straw=flat('Straw', '#d3bc7c', 1),
        fibre=flat('Fibreglass', '#d6d9a4', .6), water=flat('Water', '#26332e', .06), alu=flat('Can_Aluminium', '#b4b6b4', .42, .75),
        tray=flat('Barrow_Paint', '#48705a', .6, .1), rubber=flat('Rubber', '#252422', .85), twine=flat('Twine', '#b5552f', .9),
        galv=flat('Galvanised', '#9b9d9a', .5, .6), red=flat('Valve_Red', '#a32a1e', .5), cable=flat('Cable', '#262626', .7),
        white=flat('Porcelain', '#ddd8ca', .35), bulb=flat('Bulb_Glass', '#f3ead0', .12))
    fibre = mats['fibre']
    fibre.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .62
    fibre.surface_render_method = 'BLENDED'
    wear(mats)
    return mats


# Pictures. Arrays are [up, along] as in the house; where the wear goes is written down, only the grain is seeded.

def paint_blocks(folder, mat):
    """COLS x PICKS cement blocks, 512 x 256 pixels each: bare, bare and dirty, limewashed, limewashed and dirty."""
    rng = np.random.default_rng(51)
    h = w = 2048
    y, x = np.mgrid[0:h, 0:w]
    ph, pw = h//PICKS, w//COLS
    row, col = y//ph, x//pw
    v, u = (y % ph)/ph, (x % pw)/pw
    soft, mid, fine = grain(rng, h, w, 16, 16, 4), grain(rng, h, w, 70, 70, 4), grain(rng, h, w, 500, 500, 2)
    tone = (.95+.08*rng.random((PICKS, COLS)))[row, col]
    color = mix(np.broadcast_to(rgb('#9a958b'), (h, w, 3)), rgb('#a9a498'), step(.25, .75, soft*.5+mid*.5))*(tone*(.88+.24*fine))[..., None]
    pits = step(.78, .86, grain(rng, h, w, 260, 260, 2))
    color = color*(1-.4*pits)[..., None]
    edge = np.minimum(np.minimum(u, 1-u)*2, np.minimum(v, 1-v))
    chip = 1-step(.0, .05, edge-.06*(grain(rng, h, w, 40, 40, 3)-.35))
    color = mix(color, rgb('#6e6a62'), chip*.4)
    lime = row >= 4
    wash = lime*step(.31, .4, grain(rng, h, w, 18, 12, 4))
    color = mix(color, rgb('#dcd7ca')*(.95+.05*fine)[..., None], wash*(.8+.15*step(.4, .7, mid)))
    runs = lime*step(.55, .8, grain(rng, h, w, 3, 120, 3))
    color = mix(color, rgb('#b6ac98'), runs*.35)
    dirty = (row % 4) == 3
    splash = dirty*(1-step(.05, .75, v+.5*(mid-.5)))+dirty*step(.62, .7, grain(rng, h, w, 60, 60, 3))*(v < .7)
    color = mix(color, rgb('#5c4c38'), np.clip(splash, 0, 1)*.75)
    put(folder, mat, color, fine*1.6+mid*3-pits*2.5-chip*3+wash*.8, .95-.05*wash)


def paint_floor(folder, mat):
    """9.6 by 6.5 m from above, x from -4.8, y from -3.3."""
    rng = np.random.default_rng(52)
    h, w = 2048, 3072
    y, x = (np.arange(h)/h*6.5-3.3)[:, None]+np.zeros((1, w)), (np.arange(w)/w*9.6-4.8)[None]+np.zeros((h, 1))
    soft, mid, fine = grain(rng, h, w, 6, 9, 5), grain(rng, h, w, 40, 60, 4), grain(rng, h, w, 600, 900, 2)
    color = mix(np.broadcast_to(rgb('#827a6c'), (h, w, 3)), rgb('#a29a89'), step(.25, .75, soft*.6+mid*.4))*(.86+.28*fine)[..., None]
    height = fine*1.4+mid*3
    # cut joints, and cracks off them
    joints = sum(np.exp(-((x-a)/.006)**2) for a in (-1.5, 1.5))+np.exp(-((y+1.55)/.006)**2)
    cracks = sum(crack(h, w, [(np.clip((b+3.3)/6.5*h, 0, h-1), (a+4.8)/9.6*w) for a, b in d], 1.4, rng)
                 for d in (((-3.6, -3.2), (-3.4, -2.6), (-3.55, -1.9)), ((2.2, .4), (2.05, 1.1), (2.3, 1.9)), ((-.6, -3.2), (-.75, -2.7))))
    color = color*(1-.55*np.clip(joints+cracks, 0, 1))[..., None]
    height = height-2*np.clip(joints+cracks, 0, 1)
    # muck: under the cows' back ends, in the drain, where the barrow goes
    stall = np.exp(-((y-1.55)/.32)**2)*(x < 1.95)*step(.3, .6, mid+.3*(soft-.5))
    drain = (y > DRAIN[0]-.03)*(y < DRAIN[1]+.03)
    color = mix(color, rgb('#4d4532'), np.clip(stall*.8+drain*.85, 0, 1))
    color = mix(color, rgb('#5d6a45'), drain*step(.5, .7, mid)*.35)
    wet = step(.6, 1, 1-np.hypot((x-2.85)/.95, (y+1.07)/.75)+.25*(mid-.5))
    color = color*(1-.35*wet)[..., None]
    track = sum(np.exp(-((x-(1.25+.5*(y+2.3)**2+s))/.025)**2)*(y < -2.1) for s in (0,))
    color = mix(color, rgb('#5f5444'), track*.45)
    # hay dust and stalks, thickest in front of the trough and the bales
    near = np.exp(-((y+1.65)/.45)**2)*(x < 2.1)+np.exp(-np.hypot((x-3.5)/.9, (y-.9)/.8)**2)+.35*np.exp(-((y-.5)/.9)**2)*(x < 1.95)
    straw = np.zeros((h, w))
    n = 26000
    py, px, turn, long = rng.random(n)*h, rng.random(n)*w, rng.random(n)*np.pi, 4+rng.random(n)*14
    keep = rng.random(n) < np.clip(near[py.astype(int), px.astype(int)]*.9+.08, 0, 1)
    for k in np.linspace(-.5, .5, 18):
        straw[((py+np.sin(turn)*long*k).astype(int) % h)[keep], ((px+np.cos(turn)*long*k).astype(int) % w)[keep]] = 1
    color = mix(color, rgb('#c9ad6c')*(.85+.3*fine)[..., None], straw*.8)
    color = mix(color, rgb('#b3986a'), np.clip(near*.35*step(.4, .7, soft), 0, 1))
    walls = np.minimum(np.minimum(4.3-np.abs(x), 2.8-y), 9)
    dust = (1-step(0, .5, walls+.3*(mid-.5)))*(y > -2.9)+(1-step(0, .35, y+3.1+.25*(mid-.5)))
    color = mix(color, rgb('#a58d69'), np.clip(dust, 0, 1)*.6)
    put(folder, mat, color, height+straw*1.5, np.clip(.92-.45*wet-.1*stall, .3, 1))


def paint_concrete(folder, mat, seed, line):
    """2 m along, 1 m up. line: the height the water or the feed comes to."""
    rng = np.random.default_rng(seed)
    h, w = 1024, 2048
    z = (np.arange(h)/h)[:, None]+np.zeros((1, w))
    soft, mid, fine = grain(rng, h, w, 4, 8, 5), grain(rng, h, w, 30, 60, 4), grain(rng, h, w, 300, 600, 2)
    color = mix(np.broadcast_to(rgb('#8d877b'), (h, w, 3)), rgb('#b0aa9d'), step(.25, .75, soft*.6+mid*.4))*(.86+.28*fine)[..., None]
    holes = step(.8, .86, grain(rng, h, w, 120, 240, 2))
    color = color*(1-.35*holes)[..., None]
    band = np.exp(-((z-line)/.03)**2)*step(.3, .6, mid)
    below = (1-step(-.01, .02, z-line+.04*(mid-.5)))
    color = mix(color, rgb('#56604a'), np.clip(band*.6+below*.3, 0, 1))
    foot = 1-step(0, .14, z+.08*(mid-.5))
    color = mix(color, rgb('#5c4c38'), foot*.7)
    runs = step(.56, .8, grain(rng, h, w, 2, 160, 3))*(z < line)
    color = mix(color, rgb('#6c6455'), runs*.35)
    put(folder, mat, color, fine*1.5+mid*3-holes*2, .9-.35*below)


def paint_zinc(folder, mat):
    """Four sheets side by side, each from the ridge (v 0) to the eave (v 1): rust runs down the slope, from screws and laps."""
    rng = np.random.default_rng(53)
    h = w = 2048
    v, u = (np.arange(h)/h)[:, None]+np.zeros((1, w)), (np.arange(w)/w*4)[None]+np.zeros((h, 1))
    sheet, a = u.astype(int), u % 1
    age = np.array([.75, .35, 1, .55])[sheet]                  # the third has been there longest
    soft, mid, fine = grain(rng, h, w, 6, 12, 5), grain(rng, h, w, 50, 90, 4), grain(rng, h, w, 700, 900, 2)
    spangle = grain(rng, h, w, 160, 300, 1)
    color = mix(np.broadcast_to(rgb('#8d9294'), (h, w, 3)), rgb('#b9bdbb'), step(.25, .75, soft*.5+spangle*.5))*(.9+.2*fine)[..., None]
    bloom = step(.5, .75, mid)*age
    color = mix(color, rgb('#cfd0c8'), bloom*.4)
    crest = np.exp(-(((a*11+.5) % 1-.5)/.06)**2)*((np.floor(a*11+.5) % 2) == 0)
    screws = sum(np.exp(-((v-k)/.004)**2) for k in ((.13-.03)/3.17, (1.1-.03)/3.17, (2.1-.03)/3.17, (3.06-.03)/3.17))*crest
    drip = np.zeros((h, w))
    src = np.clip(screws*1.5, 0, 1)*age
    lap = step(.97, 1, np.abs(a-.5)*2)*age
    fall = step(.5, .72, grain(rng, 1, w, 1, 600, 3))[0]
    for r in range(1, h):
        drip[r] = np.maximum(np.maximum(src[r], lap[r]*fall*.8), drip[r-1]*(.996-.004*(1-fall)))
    eave = step(.6, 1, v)*age*step(.3, .65, mid+.3*(soft-.5))
    rust = mix(np.broadcast_to(rgb('#6a3a22'), (h, w, 3)), rgb('#a4602f'), step(.3, .7, fine*.5+mid*.5))
    color = mix(color, rust, np.clip(drip*.75+eave*.85+screws*.9, 0, 1))
    color = mix(color, rgb('#2b2b2a'), np.clip(screws*3-1.5, 0, 1))
    dust = step(.4, .8, soft)*.3
    color = mix(color, rgb('#a28d6c'), dust)
    put(folder, mat, color, fine*1.2+drip*.8+eave*2, np.clip(.45+.4*bloom+.4*eave+.3*drip, 0, 1))


def paint_fibre(folder, mat):
    rng = np.random.default_rng(54)
    h = w = 1024
    v = (np.arange(h)/h)[:, None]+np.zeros((1, w))
    soft, fine = grain(rng, h, w, 8, 8, 4), grain(rng, h, w, 400, 60, 2)
    color = mix(np.broadcast_to(rgb('#cfcf98'), (h, w, 3)), rgb('#e3dcb0'), step(.3, .7, soft))*(.92+.16*fine)[..., None]
    color = mix(color, rgb('#8b7c52'), step(.5, 1, v)*step(.35, .7, soft)*.6)
    put(folder, mat, color, fine*1.5)


def paint_rust(folder, mat):
    """Steel that was painted red oxide a long time ago. 1 m square."""
    rng = np.random.default_rng(55)
    n = 1024
    soft, mid, fine = grain(rng, n, n, 6, 6, 5), grain(rng, n, n, 40, 40, 4), grain(rng, n, n, 300, 300, 2)
    paint = mix(np.broadcast_to(rgb('#5a3b32'), (n, n, 3)), rgb('#6b4a3e'), step(.3, .7, soft))
    gone = step(.52, .62, mid*.6+soft*.4)
    rust = mix(np.broadcast_to(rgb('#43291d'), (n, n, 3)), rgb('#6e4129'), step(.35, .75, fine*.6+mid*.4))
    color = mix(paint, rust, gone*.85)*(.9+.2*fine)[..., None]
    color = mix(color, rgb('#9a8a72'), step(.62, .8, soft)*.3)
    put(folder, mat, color, gone*fine*3+soft*1.5, .7+.25*gone)


def paint_pipe(folder, mat):
    """2 m along, 1.25 m up: rust at the feet, rubbed bright on top where the cows lean."""
    rng = np.random.default_rng(56)
    h, w = 512, 1024
    z = (np.arange(h)/h*1.25)[:, None]+np.zeros((1, w))
    soft, mid, fine = grain(rng, h, w, 4, 8, 4), grain(rng, h, w, 30, 60, 4), grain(rng, h, w, 200, 400, 2)
    color = mix(np.broadcast_to(rgb('#5f8890'), (h, w, 3)), rgb('#7ea6a8'), step(.3, .7, soft))*(.92+.16*fine)[..., None]
    gone = step(.3, .36, (1-step(0, .25, z))*.7+.5*(mid-.5)+.25*step(.6, .8, fine))
    rubbed = np.exp(-((z-1.12)/.03)**2)*step(.35, .6, mid)+np.exp(-((z-.58)/.025)**2)*step(.5, .7, mid)
    rust = mix(np.broadcast_to(rgb('#4d2f1f'), (h, w, 3)), rgb('#8e5631'), step(.4, .7, fine))
    color = mix(mix(color, rust, gone), rgb('#8d8a82'), rubbed*.7)
    color = mix(color, rgb('#5c4c38'), (1-step(0, .12, z))*.5)
    put(folder, mat, color, fine+gone*2, .5+.3*gone-.2*rubbed)


def paint_hay(folder, mat, seed, deep, pale, green):
    rng = np.random.default_rng(seed)
    n = 1024
    color = np.broadcast_to(rgb(deep), (n, n, 3))*1.0
    height = np.zeros((n, n))
    soft = grain(rng, n, n, 5, 5, 4)
    for layer in range(5):
        m = 9000
        y, x, turn, long = rng.random(m)*n, rng.random(m)*n, rng.random(m)*np.pi, 10+rng.random(m)*40
        tone = rng.random(m)
        lit = np.zeros((n, n))
        for k in np.linspace(-.5, .5, 40):
            lit[(y+np.sin(turn)*long*k).astype(int) % n, (x+np.cos(turn)*long*k).astype(int) % n] = .4+.6*tone
        on = lit > 0
        shade = mix(np.broadcast_to(rgb(pale), (n, n, 3)), rgb(green), step(.55, .8, soft)*.6)
        color = np.where(on[..., None], shade*lit[..., None]*(.75+.07*layer), color)
        height = np.where(on, layer+lit, height)
    put(folder, mat, color, height*1.2)


def paint_simple(folder, mat, seed, base, worn, dirt, size=512):
    """Paint or metal, a little worn and dirty at the foot."""
    rng = np.random.default_rng(seed)
    soft, mid, fine = grain(rng, size, size, 4, 4, 4), grain(rng, size, size, 25, 25, 4), grain(rng, size, size, 200, 200, 2)
    z = (np.arange(size)/size)[:, None]+np.zeros((1, size))
    color = mix(np.broadcast_to(rgb(base), (size, size, 3)), rgb(worn), step(.55, .75, mid*.6+fine*.4))*(.92+.16*soft)[..., None]
    color = mix(color, rgb(dirt), (1-step(0, .3, z+.2*(soft-.5)))*.55)
    put(folder, mat, color, fine*1.2+mid)


def wear(m):
    with TemporaryDirectory() as folder:
        paint_blocks(folder, m['block'])
        paint_mortar(folder, m['mortar'])
        paint_floor(folder, m['floor'])
        paint_concrete(folder, m['concrete'], 57, .5)
        paint_concrete(folder, m['basin'], 58, .46)
        paint_zinc(folder, m['zinc'])
        paint_fibre(folder, m['fibre'])
        paint_rust(folder, m['rust'])
        paint_pipe(folder, m['pipe'])
        paint_hay(folder, m['hay'], 59, '#7a6a3c', '#cdb66e', '#a8a35e')
        paint_hay(folder, m['straw'], 60, '#8e7f5c', '#d6c696', '#c4b384')
        paint_simple(folder, m['tray'], 61, '#48705a', '#7b6a55', '#4d3d2b')
        paint_simple(folder, m['alu'], 62, '#b8bab7', '#8f918e', '#6c6252')


# Helpers

def profile(g, a, b, outline, side, mat):
    """A rolled steel section from a to b. outline: (along side, across it) in metres."""
    a, b, side = Vector(a), Vector(b), Vector(side)
    up = (b-a).normalized().cross(side).normalized()
    g.loft([[p+side*u+up*v for u, v in outline] for p in (a, b)], mat)


def angle(w, t=.005):
    return [(0, 0), (w, 0), (w, t), (t, t), (t, w), (0, w)]


def tee(w, h, t=.007):
    return [(-w/2, 0), (-w/2, t), (-t/2, t), (-t/2, h), (t/2, h), (t/2, t), (w/2, t), (w/2, 0)]


def beam(w, h, web=.006, f=.008):
    a, b = w/2, h/2
    return [(-a, -b), (a, -b), (a, -b+f), (web/2, -b+f), (web/2, b-f), (a, b-f), (a, b), (-a, b), (-a, b-f), (-web/2, b-f), (-web/2, -b+f), (-a, -b+f)]


def oval(t, a, b, square):
    """A point on a rounded rectangle; a large `square` has tighter corners."""
    c, s = cos(t), sin(t)
    return a*abs(c)**(2/square)*(1 if c >= 0 else -1), b*abs(s)**(2/square)*(1 if s >= 0 else -1)


def heap(g, at, size, high, mat, *, around=40, rings=5, square=4, base=-.004):
    """Loose stuff on a floor. high(x, y) is its height in the middle; it runs out to nothing at the edge."""
    out = []
    for i in range(rings+1):
        k = 1-.94*i/rings
        ring = []
        for j in range(around):
            t = tau*(j+.5)/around
            x, y = oval(t, *size, square)
            frayed = k*(1-.07*(i == 0)*(1+sin(5*t+at[0]*3)*sin(11*t)))
            x, y = at[0]+x*frayed, at[1]+y*frayed
            ring.append((x, y, at[2]+(base if i == 0 else high(x, y)*(1-k**4))))
        out.append(ring)
    g.loft(out, mat)


def stalk(g, a, b, mat, r=.0035):
    """One straw: three sides."""
    u, v = g.basis(a, b)
    g.loft([[Vector(p)+r*(u*cos(tau*k/3)+v*sin(tau*k/3)) for k in range(3)] for p in (a, b)], mat)


def top_uv(name, place):
    """UVs from above; upright faces lean so that they keep some picture."""
    mesh = bpy.data.objects[name].data
    layer = mesh.uv_layers.new(name='UVMap')
    for loop, uv in zip(mesh.loops, layer.data):
        x, y, z = mesh.vertices[loop.vertex_index].co
        uv.uv = place(x+.7*z, y+.6*z)


# The building

def floor(root, m):
    node = joint('Floor', root)
    with part('Floor_Slab', node, unwrap=False) as g:
        a, b = DRAIN
        rings = []
        for i in range(25):
            x = -4.7+9.4*i/24
            chip = (0, .02, .01, 0, .045, .012, 0, .008, .03, 0, .015, .05, .01)[i % 13]     # the front edge is broken by wheels and hooves
            rings.append([(x, -3.2, -.1), (x, -3.2+chip*.4, -.022-chip*.5), (x, -3.165+chip, 0), (x, a, 0), (x, a+.02, -.055), (x, b-.02, -.055), (x, b, 0), (x, 3.1, 0), (x, 3.1, -.1)])
        g.loft(rings, m['floor'])
    top_uv('Floor_Slab', lambda x, y: ((x+4.8)/9.6, (y+3.3)/6.5))


def courses(long, phase):
    out = []
    for k in range(ROWS):
        s = -(0, BLOCK/2)[(k+phase) % 2]
        while s < long-.001:
            a, b = max(s, 0)+JOINT/2, min(s+BLOCK, long)-JOINT/2
            if b-a > .05:
                out.append((a, k*COURSE+JOINT, b, (k+1)*COURSE))
            s += BLOCK
    return out


def walls(root, m):
    node = joint('Walls', root)
    h, d, t = HALF, DEEP, THICK
    # start, way along, way in, length; the sides' far ends stop at the back wall
    runs = (('Back', (-h, d), (1, 0), (0, -1), 2*h), ('Left', (-h, -d), (0, 1), (1, 0), 2*d-t), ('Right', (h, -d), (0, 1), (-1, 0), 2*d-t))
    for n, (name, start, along, inward, long) in enumerate(runs):
        at = lambda s, e, z: (start[0]+along[0]*s+inward[0]*e, start[1]+along[1]*s+inward[1]*e, z)
        def slab(g, s0, s1, e0, e1, z0, z1, mat):
            g.loft([[at(s0, e0, z), at(s1, e0, z), at(s1, e1, z), at(s0, e1, z)] for z in (z0, z1)], mat)
        gone = .8 if name == 'Right' else 0                     # two blocks have fallen from its front end, and the cap over them
        blocks = [b for b in courses(long, n) if not (b[0] < gone-.05 and b[1] > (ROWS-1)*COURSE)]
        top = ROWS*COURSE
        with part(f'Walls_{name}_Mortar', node, unwrap=False) as g:
            slab(g, .004, long-.001, LIP, t-LIP, 0, top-COURSE+JOINT/2, m['mortar'])
            slab(g, gone+.004, long-.001, LIP, t-LIP, top-COURSE+JOINT/2, top+.002, m['mortar'])
            cuts = (gone, gone+(long-gone)*.28, gone+(long-gone)*.61, long)
            for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
                z = top+.04+(0, .004, -.003)[i]
                e = .012
                o = [(a+.003*(i > 0), -e), (b-.003*(i < 2), -e), (b-.003*(i < 2), t+e), (a+.003*(i > 0), t+e)]
                g.loft([[at(s+(e0 if j in (0, 3) else -e0), q+(e0 if q < 0 else -e0), zz) for j, (s, q) in enumerate(o)] for zz, e0 in ((top+.001, 0), (z-.006, 0), (z, .006))], m['mortar'])
        project(f'Walls_{name}_Mortar')
        with part(f'Walls_{name}_Blocks', node, unwrap=False) as g:
            for i, (a, b, c, e) in enumerate(blocks):
                lift = (0, .002, -.001, .003, .001, -.002, .0015)[(i*5+i//19) % 7]
                g.loft([[at(s, q, z) for s, z in ((a+k, b+k), (c-k, b+k), (c-k, e-k), (a+k, e-k))]
                        for q, k in ((-lift, .004), (.004-lift, 0), (t-.004+lift, 0), (t+lift, .004))], m['block'])
        block_uv(f'Walls_{name}_Blocks', blocks, n)


COLS, PICKS = 4, 8       # blocks in the picture: rows 0 to 2 bare, 3 bare and dirty, 4 to 6 limewashed, 7 limewashed and dirty


def block_uv(name, blocks, seed):
    """Outside bare, inside limewashed, the lowest courses dirty."""
    mesh = bpy.data.objects[name].data
    if len(mesh.polygons) != 14*len(blocks) or len(mesh.vertices) != 16*len(blocks):
        raise ValueError('Fourteen faces to a block')
    layer = mesh.uv_layers.new(name='UVMap')
    for p in mesh.polygons:
        i, f = divmod(p.index, 14)
        a, b, c, d = blocks[i]
        inside = 8 <= f < 12 or f == 13
        low = b < .1 or (b < .3 and even(i, seed+2) < .45)
        row = 4*inside+(3 if low else int(even(i, seed)*3))
        col = int(even(i, seed+1)*COLS)
        for k in p.loop_indices:
            ring, corner = divmod(mesh.loops[k].vertex_index % 16, 4)
            deep = .02 if ring in (0, 3) else 0
            if 4 <= f < 8 and ring == 2:
                deep = .12                                       # ends and beds
            x, y = (1-deep if corner in (1, 2) else deep), (1-deep if corner in (2, 3) else deep)
            x *= (c-a)/(BLOCK-JOINT)
            layer.data[k].uv = (col+.01+.98*x)/COLS, (row+.02+.96*y)/PICKS


def frame(root, m):
    """Posts and trusses. One truss is one drawing in y and z."""
    node = joint('Frame', root)
    steel = m['rust']
    under = lambda y: roof(y)-.0725                      # top of the rafters, below the purlins
    low, tie = 2.4, 2.405                                # post tops, underside of the ties
    for i, x in enumerate(TRUSSES, 1):
        with part(f'Frame_Truss_{i}', node, segments=1, unwrap=False) as g:
            on = lambda y, z: (x, y, z)
            for s in (-1, 1):
                a, b = on(0, under(0)), on(s*3.12, under(3.12))
                profile(g, a, b, [(u, v*s) for u, v in tee(.08, .055)], (1, 0, 0), steel)
                y = s*1.45
                profile(g, on(y, tie+.01), on(y, under(y)-.01), angle(.04), (1, 0, 0), steel)
                profile(g, on(s*.05, tie+.03), on(s*1.4, under(1.4)-.04), angle(.04), (-1, 0, 0), steel)
                profile(g, on(s*1.5, tie+.03), on(s*2.2, under(2.2)-.035), angle(.035), (-1, 0, 0), steel)
                plates = ((s*2.8, under(2.8)-.075, .3, .11), (y, tie+.06, .2, .1), (y, under(y)-.06, .16, .09))
                for py, pz, w, h in plates:
                    g.box(on(py, pz), (.012, w, h), steel, 0)
            profile(g, on(-3, tie), on(3, tie), [(u, v) for u, v in tee(.08, .055)], (-1, 0, 0), steel)
            profile(g, on(0, tie+.01), on(0, under(0)-.01), angle(.045), (1, 0, 0), steel)
            g.box(on(0, tie+.07), (.0125, .26, .12), steel, 0)
            g.box(on(0, under(0)-.085), (.0125, .24, .13), steel, 0)
        project(f'Frame_Truss_{i}')
        for side, y in (('Front', -2.9), ('Back', 2.735)):
            lean = {('Front', 2): .012, ('Front', 3): -.008}.get((side, i), 0)
            with part(f'Frame_Post_{side}_{i}', node, segments=1, unwrap=False) as g:
                profile(g, (x+lean, y, .012), (x, y, low-.008), beam(.064, .12), (1, 0, 0), steel)
                g.box((x+lean, y, .007), (.19, .2 if side == 'Front' else .125, .014), steel, .003)
                g.box((x, y, low-.002), (.12, .14, .014), steel, .003)
                for a in (-1, 1):
                    for b in (-1, 1):
                        p = (x+lean+a*.07, y+b*(.078 if side == 'Front' else .045))
                        g.cylinder((*p, .01), (*p, .03), .01, steel, 6)
                inner = 1 if y < 0 else -1
                profile(g, (x, y+inner*.055, 1.98), (x, y+inner*.5, tie+.012), angle(.04), (1, 0, 0), steel)      # knee
            project(f'Frame_Post_{side}_{i}')


def corrugated(g, i, side, mat, uvs, raised=0, twist=0, start=.03, end=3.2, per=6):
    """Sheet i of 12 on the front (-1) or back (1) slope. raised: how far the wind has bent its free end up."""
    waves = 11
    n, m = per*waves, 4 if raised else 1
    x0 = -6*SHEET+i*SHEET-WAVE/2
    lap = .0042*(i % 2)                               # every second sheet lies on its neighbours
    slip = (0, .02, -.015, .03, .01, -.02, .025)[(i*3+(side > 0)) % 7]
    end += slip
    verts, faces = [], []
    for j in range(m+1):
        k = j/m
        bend = max(0, (k-.42)/.58)**1.7
        for t in (1, -1):
            for c in range(n+1):
                a = c/n
                y = start+(end-start)*k-raised*bend*.22
                up = roof(y)+lap+.0105*cos(tau*c/per)+t*.0015+raised*bend*(1+twist*(a-.5))
                verts.append((x0+a*waves*WAVE, side*y, up))
                uvs.append(((i*5+(side > 0)*2) % 4+.02+.96*a+(.004 if t < 0 else 0), k*.99+(.004 if t < 0 else 0)))
    row = n+1
    v = lambda j, t, c: (2*j+t)*row+c
    for j in range(m):
        for c in range(n):
            faces.append((v(j, 0, c), v(j, 0, c+1), v(j+1, 0, c+1), v(j+1, 0, c)))
            faces.append((v(j, 1, c), v(j+1, 1, c), v(j+1, 1, c+1), v(j, 1, c+1)))
        for c in (0, n):
            faces.append((v(j, 0, c), v(j+1, 0, c), v(j+1, 1, c), v(j, 1, c)))
    for j in (0, m):
        for c in range(n):
            faces.append((v(j, 0, c), v(j, 1, c), v(j, 1, c+1), v(j, 0, c+1)))
    g.solid(verts, faces, mat)


LIFTED = {3: (.2, .5), 9: (.12, -.7)}         # on the front slope: how far, how crooked
CLEAR = 6                                     # the see-through one


def sheets(root, m):
    node = joint('Roof', root)
    def lay(name, mat, which):
        uvs = []
        with part(name, node, unwrap=False, smooth_angle=.9) as g:
            for side, i in which:
                corrugated(g, i, side, mat, uvs, *(LIFTED.get(i, ()) if side < 0 else ()), per=6 if side < 0 else 4)
        mesh = bpy.data.objects[name].data
        layer = mesh.uv_layers.new(name='UVMap')
        for loop, uv in zip(mesh.loops, layer.data):
            u, v = uvs[loop.vertex_index]
            uv.uv = u/4, v
    lay('Roof_Front', m['zinc'], [(-1, i) for i in range(12) if i != CLEAR])
    lay('Roof_Back', m['zinc'], [(1, i) for i in range(12)])
    lay('Roof_Translucent', m['fibre'], [(-1, CLEAR)])
    with part('Roof_Ridge', node, unwrap=False) as g:
        cuts = (-4.68, -1.62, 1.5, 4.68)
        for k, (a, b) in enumerate(zip(cuts, cuts[1:])):
            z = .02+.004*(k % 2)
            line = [(-.21, roof(.21)+z-.012), (-.2, roof(.2)+z), (-.05, roof(.05)+z), (0, roof(0)+z+.012), (.05, roof(.05)+z), (.2, roof(.2)+z), (.21, roof(.21)+z-.012)]
            ring = line+[(y, zz-.003) for y, zz in reversed(line)]
            g.loft([[(x, y, zz) for y, zz in ring] for x in (a-.06*(k > 0), b)], m['zinc'])
    project('Roof_Ridge', lambda x, z, c: (x/4, z))
    with part('Roof_Purlins', node, segments=1, unwrap=False) as g:
        for s in (-1, 1):
            for y in (.13, 1.1, 2.1, 3.06):
                g.box((0, s*y, roof(y)-.0425), (9.24, .04, .058), m['rust'], .003)
    project('Roof_Purlins')


# What stands in it

def stalls(root, m):
    node = joint('Stalls', root)
    a, b = STALL
    for i, x in enumerate(RAILS, 1):
        with part(f'Stalls_Rail_{i}', node, unwrap=False, smooth_angle=.7) as g:
            sag = (0, .012, -.006, .03, .004)[i-1]                    # cows lean on them
            tube(g, [(x, a, .004), (x, a, 1.12), (x, b, 1.12-sag), (x, b, .004)], .024, m['pipe'], 8, .16)
            tube(g, [(x, a, .58), (x+.6*sag, (a+b)/2, .58-sag), (x, b, .58)], .019, m['pipe'], 8, .3)
            for y in (a, b):
                lathe_at(g, (x, y, 0), ((.075, 0), (.075, .006), (.036, .008), (.034, .03)), m['pipe'], 10)
        pipe_uv(f'Stalls_Rail_{i}')
        if i < 5:
            joint(f'Stall_{i}', node, (x+.75, (a+b)/2, 0))


def pipe_uv(name):
    """Along the pipe and up: the paint picture is 2 m by 1.25 m."""
    mesh = bpy.data.objects[name].data
    layer = mesh.uv_layers.new(name='UVMap')
    for loop, uv in zip(mesh.loops, layer.data):
        x, y, z = mesh.vertices[loop.vertex_index].co
        uv.uv = ((x+y)/2+.15*z, z/1.25+.02*(x-y))


def lathe_at(g, at, rings, mat, sides=16):
    g.loft([[(at[0]+r*cos(tau*k/sides), at[1]+r*sin(tau*k/sides), at[2]+z) for k in range(sides)] for r, z in rings], mat)


def tub(g, box, high, wall, bed, mat, cut=.018):
    """A concrete box with a hollow: sides lean, edges are rubbed round. high: (front, back)."""
    x0, x1, y0, y1 = box
    def ring(e, z, back=None):
        z1 = z if back is None else back
        return [(x0+e, y0+e, z), (x1-e, y0+e, z), (x1-e, y1-e, z1), (x0+e, y1-e, z1)]
    f, b = high
    g.loft([ring(-.015, -.001), ring(0, f-cut, b-cut), ring(cut, f, b), ring(wall-cut, f, b), ring(wall, f-cut, b-cut), ring(wall+.05, bed+.02), ring(wall+.09, bed)], mat)


def trough(root, m):
    node = joint('Trough', root)
    x0, x1, y0, y1 = TROUGH
    with part('Trough_Body', node, unwrap=False) as g:
        tub(g, TROUGH, (.52, .42), .085, .16, m['concrete'])
    project('Trough_Body', lambda x, z, c: (x/2, z))
    yc = (y0+y1)/2
    def high(x, y):
        return .34+.05*sin(2.1*x+.6)+.035*sin(5.3*x+8*y)+.02*sin(11*x-14*y)-.1*max(0, 1-abs(x+1.9)/.4)-.07*max(0, 1-abs(x-.9)/.35)     # eaten down where cows reach
    with part('Trough_Hay', node, unwrap=False, smooth_angle=1) as g:
        heap(g, ((x0+x1)/2, yc, .17), ((x1-x0)/2-.13, .19), high, m['hay'], around=72, square=9, rings=4)
        for i in range(170):
            x, y = x0+.25+even(i)*(x1-x0-.5), yc+(even(i, 1)-.5)*.26
            k = max(abs(x-(x0+x1)/2)/((x1-x0)/2-.12), abs(y-yc)/.19)
            z = .17+high(x, y)*(1-min(k, 1)**4)
            t, up, long = even(i, 2)*tau, .1+.75*even(i, 3)**2, .08+.12*even(i, 4)
            w = Vector((cos(t)*cos(up), sin(t)*cos(up), sin(up)))*long
            stalk(g, (x, y, .75*z-.02), (x+w.x, y+w.y*.8, z+w.z+.006), m['straw' if i % 3 else 'hay'])
    project('Trough_Hay')


def basin(root, m):
    x0, x1, y0, y1 = BASIN
    node = joint('Water_Basin', root, ((x0+x1)/2, (y0+y1)/2, 0))
    a, b = (x1-x0)/2, (y1-y0)/2
    with part('Water_Basin_Body', node, unwrap=False) as g:
        tub(g, (-a, a, -b, b), (.56, .56), .08, .14, m['basin'])
    project('Water_Basin_Body', lambda x, z, c: (x/2, z))
    with part('Water_Basin_Water', node, unwrap=False) as g:
        g.box((0, 0, .46), (2*a-.14, 2*b-.14, .02), m['water'], 0)
    project('Water_Basin_Water')
    with part('Water_Basin_Pipe', node, unwrap=False, smooth_angle=.7) as g:
        y = b+.035
        tube(g, [(.28, y, 0), (.28, y, .82), (.28, y-.2, .82), (.28, y-.2, .72)], .0135, m['galv'], 8, .03)
        for z in (.2, .74):
            g.cylinder((.28, y, z-.02), (.28, y, z+.02), .02, m['galv'], 8)
        g.box((.28, b+.012, .4), (.06, .05, .03), m['galv'], .003)
        g.cylinder((.28, y-.1, .82), (.28, y-.1, .865), .011, m['galv'], 8)
        g.box((.28, y-.1, .868), (.085, .016, .01), m['red'], .003)
    project('Water_Basin_Pipe')


def straw(root, m):
    """Thin bedding in the stalls, sweepings, and single stalks between them."""
    node = joint('Straw', root)
    with part('Straw_Bedding', node, unwrap=False, smooth_angle=1) as g:
        for i, x in enumerate(RAILS[:-1]):
            x += .75+(.02, -.04, .03, 0)[i]
            size = ((.66, 1.12), (.62, 1.16), (.67, 1.05), (.64, 1.14))[i]
            heap(g, (x, .52+(.04, -.02, .08, 0)[i], 0), size, lambda p, q: .018+.008*sin(7*p+3*q)+.006*sin(13*q-5*p), m['straw'], around=28, rings=4, square=3)
        for at, size, h in (((3.55, 1.0, 0), (.62, .55), .05), ((-2.4, -1.62, 0), (.8, .2), .035), ((.95, -1.6, 0), (.55, .17), .03), ((-3.95, 2.55, 0), (.26, .2), .09)):
            heap(g, at, size, lambda p, q, h=h: h*(1+.3*sin(9*p+4*q)+.2*sin(17*q)), m['straw'], around=28, rings=3, square=2.4)
    project('Straw_Bedding')
    with part('Straw_Stalks', node, unwrap=False) as g:
        spots = [(x+.75, .55, .72, 1.25, 45) for x in RAILS[:-1]]+[(-2.4, -1.75, 1.3, .45, 70), (1.0, -1.75, 1.2, .5, 70), (3.5, .9, .75, .9, 55), (0, -2.3, 4.2, .75, 80)]
        n = 0
        for x, y, w, d, count in spots:
            for i in range(count):
                n += 1
                r, t = even(n)**.7, even(n, 1)*tau
                p = Vector((x+w*r*cos(t), y+d*r*sin(t), .0025))
                if DRAIN[0]-.15 < p.y < DRAIN[1]+.15 or TROUGH[2]-.14 < p.y < TROUGH[3]+.14 and p.x < 2.1 or BASIN[0]-.2 < p.x < BASIN[1]+.2 and BASIN[2]-.2 < p.y < BASIN[3]+.2 or p.y < -3.05:
                    continue
                t, long = even(n, 2)*pi, .07+.15*even(n, 3)
                q = p+Vector((cos(t)*long, sin(t)*long, .0+.012*(n % 4 == 0)))
                if q.x > 4.28 or DRAIN[0] < q.y < DRAIN[1]:
                    continue
                stalk(g, p, q, m['straw' if n % 5 else 'hay'], .0032)
    project('Straw_Stalks')


def lamp(root, m):
    """Hangs from the tie of the second truss; its wire runs to a switch on the front post."""
    x, y, z = TRUSSES[1], -1.75, 2.405
    node = joint('Lamp', root, (x, y, z))
    with part('Lamp_Bulb', node, unwrap=False, smooth_angle=.8) as g:
        tube(g, [(0, 0, .004), (.006, 0, -.15), (0, 0, -.335)], .0035, m['cable'], 6, .04)
        lathe_at(g, (0, 0, 0), ((.008, -.318), (.019, -.335), (.021, -.365), (.02, -.385)), m['white'], 14)
        lathe_at(g, (0, 0, 0), ((.013, -.38), (.016, -.4), (.028, -.428), (.033, -.455), (.028, -.48), (.013, -.493), (.003, -.496)), m['bulb'], 14)
    project('Lamp_Bulb')
    with part('Lamp_Wire', node, unwrap=False, smooth_angle=.8) as g:
        tube(g, [(.0, 0, -.004), (.02, -.35, -.012), (.02, -.75, -.004), (.034, -1.09, -.02), (.034, -1.09, -.95)], .0035, m['cable'], 6, .03)
        g.box((.034, -1.09, -.97), (.03, .05, .075), m['white'], .004)
    project('Lamp_Wire')


def bale(root, m, name, at, turn, tall):
    node = joint(name, root, at)
    node.rotation_euler.z = turn
    a, b, c = .47, .23, .19
    ties = (-.19, .2)
    def shape(x, t):
        pinch = 1-.035*sum(max(0, 1-abs(x-q)/.07) for q in ties)-.08*(abs(x)/a)**8
        bulge = pinch*(1+.01*sin(9*x+3*t+tall)+.007*sin(23*x-5*t))
        y, z = oval(t, b*bulge, c*bulge, 16)
        return x, y, max(z+c, .0)
    with part(name+'_Hay', node, unwrap=False, smooth_angle=.8) as g:
        n = 20
        xs = (-.47, -.455, -.36, -.26, -.19, -.12, 0, .11, .2, .28, .37, .455, .47)
        g.loft([[shape(x, tau*(j+.5)/n) if abs(x) < .46 else tuple(Vector(shape(x, tau*(j+.5)/n))*1) for j in range(n)] for x in xs], m['hay'])
        for i in range(45):
            x, t = -.43+.86*even(i), tau*even(i, 1)
            if sin(t) < -.6:
                continue
            p = Vector(shape(x, t))
            out = (p-Vector((x, 0, c))).normalized()
            w = out*(.2+.5*even(i, 2))+Vector((even(i, 3)-.5, .6*(even(i, 4)-.5), .4*(even(i, 3)-.5)))*1.6
            stalk(g, p-out*.006, p+w.normalized()*(.03+.05*even(i, 2)), m['straw'], .0028)
        for q in ties:
            ring = []
            for k, e in ((-.004, -.004), (.004, -.004), (.004, .0035), (-.004, .0035)):
                line = []
                for j in range(n):
                    p = Vector(shape(q, tau*(j+.5)/n))
                    d = (p-Vector((q, 0, c))).normalized()
                    line.append(p+d*e+Vector((k, 0, 0)))
                ring.append(line)
            g.loft(ring, m['twine'], closed=True)
    project(name+'_Hay')


def can(root, m, name, at, turn, dent, askew):
    """A forty-litre milk can."""
    node = joint(name, root, at)
    node.rotation_euler.z = turn
    body = ((.15, 0), (.158, .004), (.158, .022), (.165, .028), (.172, .06), (.174, .33), (.168, .37), (.13, .425), (.106, .455), (.1, .475), (.1, .525), (.112, .533), (.112, .541))
    with part(name+'_Body', node, unwrap=False, smooth_angle=.7) as g:
        rings = []
        for r, z in body:
            ring = []
            for j in range(22):
                t = tau*j/22
                k = r-dent*max(0, 1-((z-.2)/.12)**2)*max(0, cos(t+1.9))**6
                ring.append((k*cos(t), k*sin(t), z))
            rings.append(ring)
        g.loft(rings, m['alu'])
        for s in (-1, 1):
            tube(g, [(s*.098, 0, .505), (s*.175, 0, .515), (s*.19, 0, .42), (s*.145, 0, .398)], .008, m['alu'], 6, .025)
    project(name+'_Body', lambda x, z, c: (x/.6, z/.7))
    with part(name+'_Lid', node, (askew*.25, 0, .537), unwrap=False, smooth_angle=.7) as g:
        rings = ((.094, -.03 if not askew else .002), (.096, .004), (.122, .0045), (.126, .012), (.118, .022), (.06, .034), (.03, .038))
        lean = lambda x, y, z: (x, y, z+.0+askew*(x+.12)*1.0)
        g.loft([[lean(r*cos(tau*j/20), r*sin(tau*j/20), z) for j in range(20)] for r, z in rings], m['alu'])
        tube(g, [(-.045, 0, .03-askew*.0), (-.045, 0, .062), (.045, 0, .062), (.045, 0, .03)], .007, m['alu'], 6, .015)
    project(name+'_Lid')


def barrow(root, m):
    """The two-legged builder's barrow. Its wheel points along +x."""
    node = joint('Wheelbarrow', root, (1.35, -2.3, 0))
    node.rotation_euler.z = radians(-157)
    with part('Wheelbarrow_Tray', node, unwrap=False, smooth_angle=.5) as g:
        n = 20
        def ring(x0, x1, w, z, tilt=0, e=0):
            out = []
            for j in range(n):
                x, y = oval(tau*(j+.5)/n, (x1-x0)/2-e, w-e, 7)
                out.append(((x0+x1)/2+x, y*(1-.12*x/(x1-x0)), z+tilt*x))
            return out
        g.loft([ring(-.3, .27, .2, .327), ring(-.31, .29, .212, .335), ring(-.41, .5, .315, .585, .05), ring(-.423, .513, .328, .592, .05), ring(-.423, .513, .328, .598, .05),
                ring(-.407, .497, .312, .598, .05), ring(-.307, .287, .209, .339), ring(-.297, .267, .198, .331)], m['tray'])
        heap(g, (-.02, .01, .33), (.24, .16), lambda x, y: .03+.012*sin(17*x+9*y), m['hay'], around=20, rings=3, square=3, base=-.001)
    project('Wheelbarrow_Tray')
    with part('Wheelbarrow_Frame', node, unwrap=False, smooth_angle=.7) as g:
        for s in (-1, 1):
            tube(g, [(-.9, s*.29, .6), (-.36, s*.2, .31), (.3, s*.15, .31), (.63, s*.062, .19)], .0145, m['rust'], 8, .07)
            g.cylinder((-.93, s*.295, .616), (-.79, s*.2717, .541), .019, m['rubber'], 10)
            tube(g, [(-.27, s*.185, .31), (-.3, s*.235, .014), (-.07, s*.235, .014), (.06, s*.17, .31)], .0125, m['rust'], 8, .05)
            g.box((.63, s*.062, .19), (.05, .008, .05), m['rust'], 0)
        g.cylinder((-.18, -.235, .014), (-.18, .235, .014), .01, m['rust'], 8)
        g.cylinder((.63, -.075, .19), (.63, .075, .19), .009, m['galv'], 8)
    project('Wheelbarrow_Frame')
    with part('Wheelbarrow_Wheel', node, (.63, 0, .19), unwrap=False, smooth_angle=.7) as g:
        sides = 24
        tyre = [(.135, -.034), (.16, -.042), (.18, -.03), (.189, -.012), (.189, .012), (.18, .03), (.16, .042), (.135, .034)]
        g.loft([[(r*cos(tau*k/sides), y, r*sin(tau*k/sides)) for r, y in tyre] for k in range(sides)], m['rubber'], closed=True)
        dish = ((.138, -.028), (.12, -.026), (.11, -.01), (.04, -.006), (.03, -.036), (.03, .036), (.04, .006), (.11, .01), (.12, .026), (.138, .028))
        g.loft([[(r*cos(tau*k/sides), y, r*sin(tau*k/sides)) for k in range(sides)] for r, y in dish], m['galv'])
    project('Wheelbarrow_Wheel')


def build(directory):
    paint.QUALITY = 62     # all pictures together stay under 10 MB
    m = surfaces()
    root = joint('Cowshed')
    for make in (floor, walls, frame, sheets, stalls, trough, basin, straw, lamp, barrow):
        make(root, m)
    bale(root, m, 'Bale_1', (3.55, .95, 0), radians(6), 0)
    bale(root, m, 'Bale_2', (3.6, .97, .372), radians(-17), 2)
    can(root, m, 'Milk_Can_1', (3.62, -1.72, 0), radians(25), 0, 0)
    can(root, m, 'Milk_Can_2', (3.98, -1.5, 0), radians(-50), .022, .12)
    close = joint('Closeup', root, (-1.85, -1.0, .75))
    close['hh'] = .85
    export(root, directory, budget=45000, jpeg=True)
