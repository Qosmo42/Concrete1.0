"""An evidence board on a wall and an open case file. Brief: brief.md
Realistic, not chunky: small bevels, painted wear. Two roots, Board and File, under CaseFileBoard.
Photo_1, Photo_2, Photo_3 and Photo_File are plain flat nodes with 0-1 UVs on the front: the real photos go on them later."""
from math import cos, exp, pi, radians, sin, tau
from tempfile import TemporaryDirectory
import bpy
import numpy as np
from shab_modeling import animate, export, joint, material, part
from shab_modeling.motion import glide
from shab_modeling.paint import grain, mix, project, put, rgb, step
from shab_modeling.parts import tube

# Board: frame outside x -.6..6, z .9..1.8, back on the wall at y = 0, front towards -y.
BAR, DEEP, CORK = .04, .024, -.012          # frame bar width and depth; the cork face
S, ATL = 2800, 2048                          # board paper picture: pixels a metre, picture size
# key, kind, x, z, width, height, turn (degrees, anticlockwise seen from the front), front face y
ITEMS = [('map', 'map', .02, 1.33, .42, .30, -1.2, -.014),
         ('print1', 'print', -.40, 1.50, .114, .234, 2.5, -.014),
         ('print2', 'print', .36, 1.58, .224, .164, -2, -.014),
         ('print3', 'print', -.38, 1.10, .159, .174, -3, -.014),
         ('n1', 'lined', -.15, 1.63, .14, .10, 4, -.014),
         ('n2', 'plain', .13, 1.62, .10, .13, -2.5, -.014),
         ('n3', 'grid', .385, 1.33, .115, .16, 2, -.014),
         ('n4', 'sticky', .42, 1.06, .076, .076, -5, -.014),
         ('n5', 'lined', -.12, 1.06, .15, .10, 1.5, -.014),
         ('e1', 'envelope', .20, 1.07, .14, .09, -3, -.017),
         ('e2', 'envelope', -.40, 1.31, .12, .08, 6, -.017),
         ('scrap', 'scrap', -.02, 1.665, .036, .03, 8, -.014)]
# tape strips: note, x, z (from the note's centre), length, turn; all share one picture
TAPE = [('n1', -.055, .045, .05, 35), ('n1', .055, .045, .05, -35), ('n2', 0, .062, .055, 2),
        ('n3', 0, -.075, .05, -4), ('n5', -.072, 0, .045, 88), ('n5', .072, .005, .045, 92)]
PHOTOS = [('Photo_1', 'print1', .09, .21), ('Photo_2', 'print2', .20, .14), ('Photo_3', 'print3', .135, .15)]
# pins: on item (or None: on the cork), x, z from its centre, colour
PINS = dict(A=('map', -.08, .04, 'red'), B=('map', .10, .07, 'red'), C=('map', .03, -.08, 'red'),
            m1=('map', -.195, .135, 'white'), m2=('map', .195, .135, 'blue'), m3=('map', -.195, -.135, 'green'), m4=('map', .195, -.135, 'white'),
            p1=('print1', 0, .111, 'red'), p2=('print2', 0, .076, 'red'), p3=('print3', 0, .081, 'yellow'),
            e1=('e1', 0, .025, 'green'), e2=('e2', 0, .022, 'blue'), n3=('n3', 0, .066, 'red'), s=('scrap', 0, 0, 'yellow'),
            o1=(None, .52, 1.72, 'white'), o2=(None, -.53, .98, 'blue'), o3=(None, .06, 1.718, 'yellow'))
STRINGS = [('p1', 'A'), ('e2', 'A'), ('p2', 'B'), ('n3', 'B'), ('p3', 'C'), ('e1', 'C'), ('A', 'C'), ('A', 'B')]
HOLES = [(-.50, 1.62), (-.47, 1.60), (-.28, 1.71), (-.05, 1.52), (.07, 1.53), (.27, 1.45), (.48, 1.40), (.50, 1.20), (.30, .98),
         (-.02, .97), (-.25, 1.25), (-.49, .96), (.12, 1.74), (.53, 1.55), (-.27, 1.47), (.45, 1.70)]     # old pin holes in the cork

# File: lies on z = 0, spine at x = 0, long side along y.
FW, FL, BOARD = .24, .33, .0018              # folder, card thickness
SHEET, SX, SH = .00025, .012, 30             # sheet thickness, left edge of the sheets, how many
FIRST = .0006                                # the bottom sheet is thicker, so its top stays clear of the board's
STACK = BOARD+FIRST+(SH-2)*SHEET             # top of the 29 lower sheets
PIN_Z = .0125                                # the cover's hinge: its lower left edge
SPLIT = .09                                  # the top sheet bends here
OPEN, END = 170, 104                         # degrees; last frame (frames 90 to 104 are rest)


def surfaces():
    flat = lambda n, c, r, m=0: material(n, c, metallic=m, roughness=r)
    return dict(
        cork=flat('Cork', '#a8794a', .9), frame=flat('Frame_Wood', '#6e4a2c', .6), back=flat('Hardboard', '#4f3d2b', .9),
        screw=flat('Screw_Steel', '#8d8a82', .4, .8), paper=flat('Board_Paper', '#ece7da', .85), photo=flat('Photo_Blank', '#9b9993', .3),
        string=flat('Red_String', '#c0231b', .75), needle=flat('Pin_Steel', '#b9b9b4', .3, .9),
        red=flat('Pin_Red', '#c0261f', .25), blue=flat('Pin_Blue', '#2049a8', .25), green=flat('Pin_Green', '#2b8a3e', .25),
        yellow=flat('Pin_Yellow', '#e3b81c', .25), white=flat('Pin_White', '#e8e6df', .25),
        card=flat('Folder_Board', '#8e9091', .85), inside=flat('Folder_Inside', '#a3a5a4', .85), cloth=flat('Spine_Cloth', '#2f3943', .9),
        typed=flat('File_Paper', '#ece8dc', .85),
        cord=flat('Tag_Cord', '#3f7a3a', .8), tag=flat('Tag_Metal', '#b7b6ae', .35, .85), clip=flat('Clip_Steel', '#c4c4c0', .25, .95))


# Small helpers. Pictures are [up, along], 0 to 1; only the grain comes from the seeded generator.

def hsh(k):
    """A fixed number in 0..1 for every k: written-down variation, not randomness."""
    return (sin(k*12.9898)*43758.5453) % 1


def turn(dx, dz, a):
    a = radians(a)
    return dx*cos(a)-dz*sin(a), dx*sin(a)+dz*cos(a)


def on_item(key, lx, lz):
    _, _, x, z, w, h, a, front = ITEM[key]
    dx, dz = turn(lx, lz, a)
    return x+dx, z+dz, front


ITEM = {i[0]: i for i in ITEMS}


def slab(g, corners, d0, d1, plane, mats, caps):
    """A flat piece with these four corners (in its plane), from depth d0 to d1. plane 'xz' or 'xy'."""
    if plane == 'xz':
        rings = [[(a, d, b) for a, b in corners] for d in (d0, d1)]
    else:
        rings = [[(a, b, d) for a, b in corners] for d in (d0, d1)]
    g.loft(rings, mats, caps)


def rect(cx, cz, w, h, a=0):
    return [(cx+p, cz+q) for p, q in (turn(-w/2, -h/2, a), turn(w/2, -h/2, a), turn(w/2, h/2, a), turn(-w/2, h/2, a))]


def set_uv(name, mapper):
    """mapper(polygon, co, corners) -> (u, v) for every corner of every face."""
    mesh = bpy.data.objects[name].data
    layer = mesh.uv_layers.new(name='UVMap')
    for p in mesh.polygons:
        corners = [mesh.vertices[v].co for v in p.vertices]
        for i in p.loop_indices:
            layer.data[i].uv = mapper(p, mesh.vertices[mesh.loops[i].vertex_index].co, corners)


def flat_map(a, b, d, place):
    """UVs from two in-plane axes a, b; side faces are folded inward by their depth, so none is a line."""
    def f(p, co, corners):
        n = p.normal
        u, v = co[a], co[b]
        if abs(n[d]) < .5:
            k = co[d]-min(c[d] for c in corners)
            if abs(n[a]) > abs(n[b]):
                u -= k*(1 if n[a] > 0 else -1)
            else:
                v -= k*(1 if n[b] > 0 else -1)
        return place(u, v)
    return f


def metal_uv(p, co, corners):
    return (co.x*40+co.z*90, co.y*40+co.z*60)


# Drawing on pictures. Points are in metres from an item's lower left corner.

def stroke(alpha, pts, wide, px):
    """Ink a polyline into alpha (h, w); wide in metres, px pixels a metre."""
    h, w = alpha.shape
    r = wide*px/2
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        x0, y0, x1, y1 = x0*px, y0*px, x1*px, y1*px
        c0, c1 = int(max(min(x0, x1)-r-2, 0)), int(min(max(x0, x1)+r+3, w))
        r0, r1 = int(max(min(y0, y1)-r-2, 0)), int(min(max(y0, y1)+r+3, h))
        if c0 >= c1 or r0 >= r1:
            continue
        yy, xx = np.mgrid[r0:r1, c0:c1]+.5
        dx, dy = x1-x0, y1-y0
        t = np.clip(((xx-x0)*dx+(yy-y0)*dy)/max(dx*dx+dy*dy, 1e-9), 0, 1)
        d = np.hypot(xx-x0-t*dx, yy-y0-t*dy)
        alpha[r0:r1, c0:c1] = np.maximum(alpha[r0:r1, c0:c1], np.clip(r+.5-d, 0, 1))


def wobbly(p, q, seed, n=12, amp=.0012):
    """A hand-drawn line from p to q."""
    (x0, y0), (x1, y1) = p, q
    L = max(np.hypot(x1-x0, y1-y0), 1e-6)
    nx, ny = -(y1-y0)/L, (x1-x0)/L
    out = []
    for i in range(n+1):
        t = i/n
        o = amp*(sin(t*5.3+seed)*.7+sin(t*13+seed*2.1)*.3)*(sin(pi*t)**.5)
        out.append((x0+(x1-x0)*t+nx*o, y0+(y1-y0)*t+ny*o))
    return out


def ring_pts(cx, cy, r, seed, n=40, open_=.12):
    return [(cx+r*(1+.08*sin(3*t+seed))*cos(t), cy+r*(1+.08*sin(3*t+seed))*sin(t)) for t in np.linspace(seed, seed+tau*(1+open_), n)]


def scribble(alpha, right, left, base, tall, seed, px, wide=.00045):
    """One line of unreadable hand writing, right to left like Persian: joined words, a rising stroke here and there, dots."""
    x, k = right, 0
    while x > left:
        n = .007+.02*hsh(seed+k)
        x0 = max(left, x-n)
        xs = np.arange(x, x0, -.0007)
        if len(xs) > 1:
            pts = [(xx, base+tall*(.25*sin((xx*1900+seed+k))+.18*sin(xx*4700+k)+.2)) for xx in xs]
            stroke(alpha, pts, wide, px)
            for j in range(int(1+3*hsh(seed+k+.5))):
                xx = x-(x-x0)*hsh(seed+k+j*.31)
                if hsh(seed+k+j*.71) > .55:
                    stroke(alpha, [(xx, base+tall*.1), (xx+.0004, base+tall*1.15)], wide, px)
                else:
                    y = base+tall*(1.0 if hsh(seed+k+j) > .4 else -.45)
                    stroke(alpha, [(xx, y), (xx+.0005, y)], wide*1.5, px)
        x = x0-.003-.003*hsh(seed+k+.2)
        k += 1


def ink(color, alpha, col, k=.9):
    color[:] = mix(color, rgb(col), np.clip(alpha, 0, 1)*k)


# Board paper picture: every item has its own rectangle; tape strips share one.

def pack():
    sizes = {key: (w, h) for key, _, _, _, w, h, _, _ in ITEMS}
    sizes['tape'], sizes['blank'] = (.055, .018), (.02, .02)
    out, x, y, row = {}, 8, 8, 0
    for key, (w, h) in sorted(sizes.items(), key=lambda kv: -kv[1][1]):
        pw, ph = int(w*S)+2, int(h*S)+2
        if x+pw > ATL-8:
            x, y, row = 8, y+row+16, 0
        out[key] = (x, y, pw, ph)
        x, row = x+pw+16, max(row, ph)
    if y+row > ATL:
        raise ValueError('board paper picture too small')
    return out


SLOTS = pack()


def paper_tone(rng, h, w, base, warm=.04):
    soft, fine = grain(rng, h, w, 6, 6, 3), grain(rng, h, w, 200, 200, 2)
    color = np.broadcast_to(rgb(base), (h, w, 3))*(1-warm*(soft-.5)*2+.03*(fine-.5))[..., None]
    return np.array(color), .6*(fine-.5)+.8*(soft-.5)


def edges_yellow(color, h, w, k=.12):
    v, u = np.mgrid[0:h, 0:w]
    e = np.minimum(np.minimum(u, w-1-u), np.minimum(v, h-1-v))/max(h, w)
    color[:] = mix(color, rgb('#cdbb8e'), step(.03, 0, e)*k)


def paint_map(color, height, w, h, px):
    al = lambda: np.zeros(color.shape[:2])
    pencil, red, blue = al(), al(), al()
    road = lambda x: .15+.012*sin(x*9+.4)
    xs = np.linspace(0, w, 30)
    for off, sd in ((-.011, 1), (.011, 2)):
        stroke(pencil, [(x, road(x)+off+.0008*sin(x*60+sd)) for x in xs], .0007, px)
    for off, sd in ((-.011, 3), (.011, 4)):
        stroke(pencil, wobbly((.27+off, road(.27)+.011), (.275+off, h-.004), sd, 10, .0015), .0007, px)
        stroke(pencil, wobbly((.27+off, road(.27)-.011), (.262+off, .004), sd+9, 10, .0015), .0007, px)
    for i, (p, q) in enumerate((((.08, road(.08)+.011), (.075, .29)), ((.165, road(.165)+.011), (.17, .27)), ((.36, road(.36)-.011), (.37, .02)),
                                ((.01, .07), (.259, .072)), ((.281, .232), (.41, .226)), ((.12, .07), (.13, .01)))):
        stroke(pencil, wobbly(p, q, 10+i, 10, .0018), .0006, px)
    for i, (x, y, bw, bh) in enumerate(((.03, .19, .035, .03), (.10, .195, .04, .03), (.10, .235, .04, .035), (.19, .19, .055, .04),
                                         (.03, .095, .05, .035), (.17, .09, .06, .04), (.30, .18, .05, .035), (.30, .25, .05, .03),
                                         (.29, .095, .05, .035), (.38, .18, .025, .03), (.20, .245, .04, .03))):
        c = [(x, y), (x+bw, y+.001*sin(i)), (x+bw, y+bh), (x, y+bh), (x, y)]
        stroke(pencil, [pt for a, b in zip(c, c[1:]) for pt in wobbly(a, b, 20+i, 4, .0006)], .0005, px)
    yy, xx = (np.mgrid[0:color.shape[0], 0:color.shape[1]]+.5)/px
    hatch = ((xx-.10) > 0)*((xx-.14) < 0)*((yy-.195) > 0)*((yy-.225) < 0)*(np.sin((xx+yy)*tau/.003) > .55)
    pencil = np.maximum(pencil, hatch*.8)
    stroke(red, ring_pts(.12, .21, .032, 1.3), .0011, px)
    stroke(red, [(.234, .062), (.266, .088)], .0013, px)
    stroke(red, [(.234, .088), (.266, .062)], .0013, px)
    route = [(.12, .178), (.16, road(.16)-.004), (.24, road(.24)-.004), (.258, .12), (.252, .09)]
    dense = [p for a, b in zip(route, route[1:]) for p in wobbly(a, b, 3, 14, .0008)]
    for a, b in zip(dense[::2], dense[1::2]):
        stroke(blue, [a, b], .0009, px)
    stroke(pencil, [(.40, .262), (.40, .288)], .0006, px)                       # north arrow
    stroke(pencil, [(.394, .28), (.40, .289), (.406, .28)], .0006, px)
    for i, (r, l, b) in enumerate(((.205, .17, .128), (.40, .35, .128), (.065, .02, .27), (.26, .225, .29), (.415, .38, .05))):
        scribble(pencil, r, l, b, .0035, 30+i, px, .0004)
    scribble(red, .10, .07, .255, .004, 41, px, .0005)
    ink(color, pencil, '#4b4b52', .75)
    ink(color, red, '#b0281f', .9)
    ink(color, blue, '#233f7c', .85)
    fold = np.exp(-((xx-w/2)/.0012)**2)+np.exp(-((yy-h/2)/.0012)**2)
    color[:] = color*(1-.06*np.clip(fold, 0, 1))[..., None]
    height -= 3*np.clip(fold, 0, 1)
    height += .4*pencil


def paint_note(kind, color, height, w, h, px, seed):
    al = np.zeros(color.shape[:2])
    yy, xx = (np.mgrid[0:color.shape[0], 0:color.shape[1]]+.5)/px
    pitch = .007 if kind != 'grid' else .005
    if kind in ('lined', 'grid'):
        lines = np.abs(((h-yy) % pitch)-pitch/2) > pitch/2-.00025
        color[:] = mix(color, rgb('#8fa7c9'), lines*.55)
        if kind == 'grid':
            color[:] = mix(color, rgb('#8fa7c9'), (np.abs((xx % pitch)-pitch/2) > pitch/2-.00025)*.45)
        if kind == 'lined':
            color[:] = mix(color, rgb('#cf6b6b'), (np.abs(xx-(w-.014)) < .0003)*.6)
    rows = int((h-.014)/pitch)
    for r in range(rows):
        base = h-.012-r*pitch-pitch*.25
        right = w-.008-(.006 if kind == 'lined' else 0)-.004*hsh(seed+r)
        left = .008+(.25*w*hsh(seed*3+r) if r % 3 != 2 else .55*w)
        if r == 0:
            left = w*.55
        if base > .006:
            scribble(al, right, left, base, .0028, seed*10+r, px)
    ink(color, al, '#1f2d63' if kind != 'sticky' else '#2a2a2a', .85)
    height += .5*al


def paint_envelope(color, height, w, h, px, seed):
    yy, xx = (np.mgrid[0:color.shape[0], 0:color.shape[1]]+.5)/px
    flap = np.abs(yy-(h-.6*h*(1-np.abs(2*xx/w-1)))) < .0004
    edge = np.abs(yy-(h-.6*h*(1-np.abs(2*xx/w-1))))
    color[:] = color*(1-.10*step(.004, 0, edge)*(yy < h))[..., None]
    color[:] = mix(color, rgb('#6e5235'), flap*.6)
    height += 2*step(.004, 0, edge)
    al = np.zeros(color.shape[:2])
    for r in range(2):
        scribble(al, w*.78, w*.42, h*.38-r*.009, .0026, seed+r, px)
    ink(color, al, '#22284f', .85)


def paint_board_paper(folder, mat):
    rng = np.random.default_rng(81)
    color = np.broadcast_to(rgb('#ece7da'), (ATL, ATL, 3)).copy()
    height, rough = np.zeros((ATL, ATL)), np.full((ATL, ATL), .85)
    bases = dict(map='#efe9db', print='#f1eee6', lined='#eeebe2', plain='#e9e3d2', grid='#eceae3', sticky='#e8d77c',
                 envelope='#b99468', scrap='#e6e0cf')
    for i, (key, kind, _, _, w, h, _, _) in enumerate(ITEMS):
        c0, r0, pw, ph = SLOTS[key]
        px = pw/w
        c, hh = paper_tone(rng, ph, pw, bases[kind], .06 if kind == 'envelope' else .03)
        edges_yellow(c, ph, pw, .2 if kind in ('map', 'scrap') else .1)
        if kind == 'map':
            paint_map(c, hh, w, h, px)
        elif kind in ('lined', 'plain', 'grid', 'sticky'):
            paint_note(kind, c, hh, w, h, px, 7+i)
        elif kind == 'envelope':
            paint_envelope(c, hh, w, h, px, 50+i)
        elif kind == 'print':
            rough[r0:r0+ph, c0:c0+pw] = .45
        elif kind == 'scrap':
            al = np.zeros((ph, pw))
            scribble(al, w*.8, w*.2, h*.4, .0028, 77, px)
            ink(c, al, '#1f2d63')
        color[r0:r0+ph, c0:c0+pw], height[r0:r0+ph, c0:c0+pw] = c, hh
    c0, r0, pw, ph = SLOTS['tape']
    c, hh = paper_tone(rng, ph, pw, '#e3d8b6', .08)
    v, u = np.mgrid[0:ph, 0:pw]
    torn = np.minimum(u, pw-1-u) < 2+2*np.abs(np.sin(v*1.7))
    color[r0:r0+ph, c0:c0+pw] = mix(c, rgb('#cdbf98'), torn*.7)
    rough[r0:r0+ph, c0:c0+pw] = .35
    put(folder, mat, color, height, rough)


def paint_cork(folder, mat):
    """x -.6..6 and z .9..1.8 at 2000 pixels a metre: granules of 1 to 3 mm, low relief."""
    rng = np.random.default_rng(82)
    h, w = 1800, 2400
    zz, xx = .9+(np.arange(h)[:, None]+.5)/2000, -.6+(np.arange(w)[None]+.5)/2000
    coarse, fine, dots = grain(rng, h, w, 14, 18, 3), grain(rng, h, w, 700, 700, 2), grain(rng, h, w, 1000, 1000, 1)
    color = np.broadcast_to(rgb('#a5774a'), (h, w, 3))*(.9+.3*(fine-.5)+.3*(coarse-.5))[..., None]
    color = mix(color, rgb('#704a2a'), step(.6, .72, dots)*.55)
    color = mix(color, rgb('#c9a272'), step(.62, .74, 1-dots)*.35)
    color = mix(color, rgb('#c4a47a'), step(1.4, 1.8, zz)*.22)                                   # sun faded at the top
    color = mix(color, rgb('#6c4a2e'), np.exp(-((xx-.0)/.25)**2-((zz-1.0)/.12)**2)*.25)          # hands at the bottom
    hole = np.zeros((h, w))
    for x, z in HOLES:
        d = np.hypot(xx-x, zz-z)
        hole = np.maximum(hole, step(.0009, .0004, d))
        color = mix(color, rgb('#5c3c22'), step(.003, .001, d)*.3)
    color = mix(color, rgb('#2a1b10'), hole*.9)
    put(folder, mat, color, 2.2*(fine-.5)+1.2*(dots-.5)-3*hole, np.clip(.88+.1*(fine-.5), 0, 1))


def paint_frame(folder, mat):
    """The frame seen from the front, x -.6..6, z .9..1.8: grain along each bar, pale where hands rub."""
    rng = np.random.default_rng(83)
    h, w = 1152, 1536
    zz, xx = .9+(np.arange(h)[:, None]+.5)/h*.9+0*np.arange(w)[None], -.6+(np.arange(w)[None]+.5)/w*1.2+0*np.arange(h)[:, None]
    flat_ = (zz < .9+BAR) | (zz > 1.8-BAR)
    along = np.where(flat_, xx, zz)
    across = np.where(flat_, zz, xx)
    warp = grain(rng, h, w, 3, 3, 3)
    streak = grain(rng, h, w, 2, 40, 3)                                       # long soft streaks across the grain
    rings = np.sin(tau*(across/.009+3.5*warp+.25*np.sin(along*1.7)))**9       # a few thin late-wood lines, nearly straight
    fine = grain(rng, h, w, 300, 300, 2)
    color = mix(np.broadcast_to(rgb('#6a4428'), (h, w, 3)), rgb('#8f623a'), np.clip(.5+1.6*(streak-.5)+.5*(fine-.5), 0, 1))
    color = mix(color, rgb('#4a2d18'), np.clip(rings, 0, 1)*.45)
    edge = np.minimum(np.minimum(np.abs(xx+.6), np.abs(xx-.6)), np.minimum(np.abs(zz-.9), np.abs(zz-1.8)))
    inner = np.minimum(np.minimum(np.abs(xx+.6-BAR), np.abs(xx-.6+BAR)), np.minimum(np.abs(zz-.9-BAR), np.abs(zz-1.8+BAR)))
    rub = np.exp(-((xx-.05)/.3)**2)*(zz < .95)+np.exp(-((zz-1.3)/.14)**2)*(xx > .56)+np.exp(-((zz-1.42)/.1)**2)*(xx < -.56)
    worn = np.clip(step(.004, 0, edge)+step(.003, 0, inner)*.7+rub*.8, 0, 1)*step(.35, .6, fine+.25*warp)
    color = mix(color, rgb('#b08a5e'), worn*.75)
    joint_ = flat_*(np.abs(np.abs(xx)-(.6-BAR)) < .0006)
    color = mix(color, rgb('#2a1a0e'), joint_*.8)
    for x, z in ((-.31, 1.797), (.22, .903), (.598, 1.61), (-.598, 1.08), (.44, 1.797)):            # chips
        color = mix(color, rgb('#c49a68'), step(.004, .0025, np.hypot(xx-x, zz-z))*.9)
    put(folder, mat, color, -1.2*np.clip(rings, 0, 1)-1.5*joint_+1.0*(fine-.5), np.clip(.55+.25*worn, 0, 1))


def card_picture(rng, h, w, base):
    soft, fine, fibre = grain(rng, h, w, 8, 8, 3), grain(rng, h, w, 300, 300, 2), grain(rng, h, w, 700, 140, 1)
    color = np.broadcast_to(rgb(base), (h, w, 3))*(.93+.15*(soft-.5)+.12*(fine-.5))[..., None]
    color = mix(color, rgb('#d8d6cf'), step(.66, .74, fibre)*.4)
    return np.array(color), 1.2*(fine-.5)+.8*(fibre-.5)


FOLDER_PX = 3000                         # folder pictures: x -.005..245, y -.17..17


def folder_uv(u, v):
    return ((u+.005)/.25, (v+.17)/.34)


def paint_folder(folder, outer, inner):
    rng = np.random.default_rng(84)
    h, w = int(.34*FOLDER_PX), int(.25*FOLDER_PX)
    yy, xx = -.17+(np.arange(h)[:, None]+.5)/FOLDER_PX+0*np.arange(w)[None], -.005+(np.arange(w)[None]+.5)/FOLDER_PX+0*np.arange(h)[:, None]
    weave = np.sin(xx*tau/.0006)*np.sin(yy*tau/.0006)
    band = step(.0262, .0255, xx)
    for mat, base, outside in ((outer, '#8e9091', True), (inner, '#a7a9a7', False)):
        color, height = card_picture(rng, h, w, base)
        dist = np.minimum(FW-xx, FL/2-np.abs(yy))
        rubbed = step(.004, 0, dist)*step(.4, .6, grain(rng, h, w, 60, 60, 2))
        color = mix(color, rgb('#c3c1b8'), rubbed*.6)
        if outside:
            label = (np.abs(xx-.14) < .06)*(np.abs(yy-.095) < .028)
            color = mix(color, rgb('#ebe7da'), label*1.0)
            al, px = np.zeros((h, w)), FOLDER_PX
            for r in range(3):
                scribble(al, .192+.005, .09+.005+.03*r, .108-r*.014+.17, .0032, 90+r, px, .0005)
            color = mix(color, rgb('#1c2552'), al*.85)
            stroke(al := np.zeros((h, w)), [(p+.005, q+.17) for p, q in ring_pts(.165, -.085, .036, 2.2, 60, .05)], .003, px)
            color = mix(color, rgb('#7a6248'), al*.18)                                             # an old cup ring
        clothc = mix(np.broadcast_to(rgb('#2c3640'), (h, w, 3)), rgb('#46525d'), np.clip(.5+.4*weave+.5*(grain(rng, h, w, 90, 90, 2)-.5), 0, 1))
        color = mix(color, clothc, band)
        put(folder, mat, color, height+1.5*weave*band+3*step(.0262, .0255, xx)-3*step(.0265, .0258, xx))


FILE_PX, SLIP_X0 = 3000, 646            # file paper picture, 1024 square: the top sheet .21 x .297 at the corner, the slip .07 x .10 beside it


def paint_file_paper(folder, mat):
    rng = np.random.default_rng(85)
    h, w = 1024, 1024
    color = np.broadcast_to(rgb('#ece8dc'), (h, w, 3)).copy()
    height = np.zeros((h, w))
    px = FILE_PX
    sh, sw = int(.297*px), int(.21*px)
    c, hh = paper_tone(rng, sh, sw, '#eeeae0', .03)
    yy, xx = (np.mgrid[0:sh, 0:sw]+.5)/px
    words = np.zeros((sh, sw))
    rows = [(.297-.03-i*.0068) for i in range(34)]
    for r, base in enumerate(rows):
        if base < .035 or (.205 < base < .215):
            continue
        right = .21-.022
        left = .025 if r % 6 != 5 else .025+.12*hsh(r)
        if r < 3:
            left = .11+.02*r
        x, k = right, 0
        while x > left:
            n = .006+.016*hsh(r*7+k)
            x0 = max(left, x-n)
            on = (xx > x0)*(xx < x)*(np.abs(yy-base-.0011) < .0011)
            words = np.maximum(words, on*(.55+.45*(np.sin(xx*tau/.0011+r) > -.3)))
            x, k = x0-.0022, k+1
    c = mix(c, rgb('#3a3a3c'), words*.75)
    sig = np.zeros((sh, sw))
    scribble(sig, .07, .03, .02, .006, 501, px, .0006)
    c = mix(c, rgb('#1d2b6b'), sig*.85)
    for y in (.1485-.04, .1485+.04):                                                               # the punched holes
        d = np.hypot(xx-.012, yy-y)
        c = mix(c, rgb('#b9b5aa'), step(.0029, .0026, d))
        c = mix(c, rgb('#8a867c'), step(.0029, .0026, d)*step(.001, .0026, d)*.4)
    color[:sh, :sw], height[:sh, :sw] = c, hh+.6*words
    x0 = SLIP_X0
    lh, lw = int(.10*px), int(.07*px)
    c, hh = paper_tone(rng, lh, lw, '#ebdfa9', .04)
    al = np.zeros((lh, lw))
    for r in range(8):
        scribble(al, .062, .01+.02*hsh(r+3), .085-r*.009, .0025, 600+r, px)
    c = mix(c, rgb('#25306a'), al*.85)
    color[:lh, x0:x0+lw], height[:lh, x0:x0+lw] = c, hh
    put(folder, mat, color, height)


# The board.

def board(root, m):
    node = joint('Board', root)
    with part('Frame', node, unwrap=False) as g:
        z0, z1 = .9, 1.8
        g.box((0, -DEEP/2, z1-BAR/2), (1.2, DEEP, BAR), m['frame'], .003)
        g.box((0, -DEEP/2, z0+BAR/2), (1.2, DEEP, BAR), m['frame'], .003)
        for x in (-.6+BAR/2, .6-BAR/2):
            g.box((x, -DEEP/2, (z0+z1)/2), (BAR, DEEP, z1-z0-2*BAR), m['frame'], .003)
        for x in (-.58, .58):
            for z in (z0+BAR/2, z1-BAR/2):
                g.cylinder((x, -DEEP+.0006, z), (x, -DEEP-.0012, z), .0036, m['screw'], 12, .0026)
    project('Frame', lambda x, z, c: ((x+.6)/1.2, (z-.9)/.9))
    with part('Cork', node, unwrap=False) as g:
        g.box((0, CORK/2-.002, 1.35), (1.13, abs(CORK)-.004, .83), m['cork'], .001)
    project('Cork', lambda x, z, c: ((x+.6)/1.2, (z-.9)/.9))
    with part('Backing', node) as g:
        g.box((0, -.0032, 1.35), (1.17, .0025, .87), m['back'], .0005)

    faces = []
    with part('Papers', node, segments=1, unwrap=False) as g:
        for key, kind, x, z, w, h, a, front in ITEMS:
            slab(g, rect(x, z, w, h, a), front, -.011, 'xz', m['paper'], None)
            faces += [(key, x, z, w, h, a, front)]*6
        for key, lx, lz, length, a in TAPE:
            x, z, front = on_item(key, lx, lz)
            a = a+ITEM[key][6]
            slab(g, rect(x, z, length, .018, a), -.016, -.0125, 'xz', m['paper'], None)
            faces += [('tape', x, z, length, .018, a, -.016)]*6

    def paper_uv(p, co, corners):
        key, x, z, w, h, a, front = faces[p.index]
        lx, lz = turn(co.x-x, co.z-z, -a)
        n = p.normal
        nx, nz = turn(n.x, n.z, -a)
        if abs(n.y) < .5:
            k = abs(co.y-front)
            if abs(nx) > abs(nz):
                lx -= k*(1 if nx > 0 else -1)
            else:
                lz -= k*(1 if nz > 0 else -1)
        c0, r0, pw, ph = SLOTS[key]
        return ((c0+(lx/w+.5)*(pw-2)+1)/ATL, (r0+(lz/h+.5)*(ph-2)+1)/ATL)
    set_uv('Papers', paper_uv)

    for name, key, w, h in PHOTOS:
        x, z, front = on_item(key, 0, 0)
        with part(name, node, (x, front-.002, z), segments=1, unwrap=False) as g:
            slab(g, rect(0, 0, w, h), 0, .0025, 'xz', m['photo'], None)
        bpy.data.objects[name].rotation_euler = (0, -radians(ITEM[key][6]), 0)
        set_uv(name, flat_map(0, 2, 1, lambda u, v, w=w, h=h: (u/w+.5, v/h+.5)))

    necks = {}
    with part('Pins', node, smooth_angle=.7) as g:
        for name, (key, lx, lz, colour) in PINS.items():
            x, z, f = on_item(key, lx, lz) if key else (lx, lz, CORK)
            mat = m[colour]
            g.cylinder((x, f+.004, z), (x, f-.0004, z), .0005, m['needle'], 6)
            g.cylinder((x, f+.0004, z), (x, f-.0014, z), .0052, mat, 16, .0049)
            g.cylinder((x, f-.0014, z), (x, f-.0085, z), .0026, mat, 12, .0031)
            g.cylinder((x, f-.0085, z), (x, f-.0125, z), .0046, mat, 16, .0047)
            g.cylinder((x, f-.0125, z), (x, f-.0136, z), .0047, mat, 16, .0036)
            necks[name] = (x, f-.0045, z)
    with part('String', node) as g:
        for a, b in STRINGS:
            (x0, y0, z0), (x1, y1, z1) = necks[a], necks[b]
            y = min(y0, y1)
            g.bar((x0, y, z0), (x1, y, z1), .0022, .0022, m['string'], .0005)
    close = joint('Closeup', node, (.02, -.03, 1.36))
    close['hh'] = .28


# The file.

def file_(root, m):
    node = joint('File', root, (.95, -.35, 0))
    with part('Folder_Back', node, segments=1, unwrap=False) as g:
        slab(g, rect(FW/2, 0, FW, FL), 0, BOARD, 'xy', m['card'], (m['card'], m['inside']))
        out = [(-.0002, 0), (-.0026, .0022), (-.0038, .0062), (-.0028, .0104), (-.0004, PIN_Z+BOARD/2)]
        inn = [(x+.0007, z) for x, z in reversed(out)]
        ring = out+inn
        g.loft([[(x, y, z) for x, z in ring] for y in (FL/2, -FL/2)], m['cloth'])
    card = flat_map(0, 1, 2, folder_uv)
    set_uv('Folder_Back', lambda p, co, c: card(p, co, c) if p.material_index < 2 else (co.x/.02, co.z/.02) if abs(p.normal.y) > .5
           else ((co.x+co.z*3)/.05, (co.y+.17)/.34))

    with part('Sheets', node, segments=1, unwrap=False) as g:
        for i in range(SH-1):
            dx, dy = .0024*sin(i*2.4+.3), .0018*sin(i*1.7+1.1)
            dw, dh = .0016*sin(i*3.3), .0014*cos(i*2.9)
            a = .5*sin(i*3.1+.5)
            z0, z1 = (BOARD-.0002, BOARD+FIRST) if i == 0 else (BOARD+FIRST+(i-1)*SHEET, BOARD+FIRST+i*SHEET)
            slab(g, rect(SX+.105+dx, dy, .21+dw, .297+dh, a), z0, z1, 'xy', m['typed'], None)
    set_uv('Sheets', flat_map(0, 1, 2, lambda u, v: (.86+u/.25*.12, .4+(v+.17)/.34*.58)))       # plain paper beside the slip

    pivot = joint('Top_Sheet_Pin', node, (SX, 0, STACK))
    paper = lambda u, v: (u*FILE_PX/1024, (v+.1485)*FILE_PX/1024)
    sheet = lambda place: (lambda p, co, c: flat_map(0, 1, 2, place)(p, co, c) if p.material_index == 0 else metal_uv(p, co, c))
    with part('Top_Sheet', pivot, segments=1, unwrap=False) as g:
        slab(g, rect(SPLIT/2, 0, SPLIT, .297), 0, SHEET, 'xy', m['typed'], None)
        for y in (-.04, .04):
            g.box((.020, y+.0045, SHEET+.0005), (.032, .003, .0007), m['tag'], .0002)
            tube(g, [(.0, y, -.0008), (.0, y, .0004), (.012, y+.0045, .0006)], .0007, m['cord'], 6, .002)
        tube(g, [(.0, -.04, .0004), (-.003, -.01, .0009), (-.002, .02, .0009), (.0, .04, .0004)], .0007, m['cord'], 6, .004)
    set_uv('Top_Sheet', sheet(paper))
    tip = joint('Top_Sheet_Bend', pivot, (SPLIT, 0, 0))
    with part('Top_Sheet_Tip', tip, segments=1, unwrap=False) as g:
        slab(g, rect((.21-SPLIT)/2, 0, .21-SPLIT, .297), 0, SHEET, 'xy', m['typed'], None)
        cy = .13
        clip(g, (.065, cy+.002, SHEET+.0011+.0007), m['clip'], 1)
    set_uv('Top_Sheet_Tip', sheet(lambda u, v: paper(u+SPLIT, v)))
    with part('Photo_File', tip, (.065, .07, SHEET), segments=1, unwrap=False) as g:
        slab(g, rect(0, 0, .09, .12), .0003, .0011, 'xy', m['photo'], None)
    bpy.data.objects['Photo_File'].rotation_euler = (0, 0, radians(-3))
    set_uv('Photo_File', flat_map(0, 1, 2, lambda u, v: (u/.09+.5, v/.12+.5)))
    joint('Sheet_Edge', tip, (.21-SPLIT, 0, 0))

    cover = joint('Cover_Pin', node, (0, 0, PIN_Z))
    with part('Cover', cover, segments=1, unwrap=False) as g:
        slab(g, rect(FW/2, 0, FW, FL), 0, BOARD, 'xy', m['card'], (m['inside'], m['card']))
        slab(g, rect(.135, -.08, .07, .10, 4), -.0008, .0002, 'xy', m['typed'], None)
        clip(g, (.15, -.03, -.0008-.0007), m['clip'], -1)
    slip = (.135, -.08, 4)

    card = flat_map(0, 1, 2, folder_uv)

    def cover_uv(p, co, corners):
        if p.material_index == 3:
            return metal_uv(p, co, corners)
        if p.material_index in (0, 1):
            return card(p, co, corners)
        lx, ly = turn(co.x-slip[0], co.y-slip[1], -slip[2])
        u, v = .5-lx/.07, ly/.10+.5                                                               # read from below: mirrored
        if abs(p.normal.z) < .5:
            k = (co.z-min(c.z for c in corners))*3
            nx, ny = turn(p.normal.x, p.normal.y, -slip[2])
            if abs(nx) > abs(ny):
                u += k*(1 if nx > 0 else -1)
            else:
                v -= k*(1 if ny > 0 else -1)
        return ((SLIP_X0+u*.07*FILE_PX)/1024, v*.10*FILE_PX/1024)
    set_uv('Cover', cover_uv)
    joint('Grip_Cover', cover, (FW-.012, -.02, BOARD+.004))
    joint('Follow', cover, (FW, 0, BOARD/2))
    return cover, pivot, tip


def clip(g, at, mat, side):
    """A gem paper clip lying flat, its length along y; side 1 on top of a sheet, -1 under the cover."""
    x, y, z = at
    path = [(-.0012, .009), (-.0012, -.012), (.0018, -.012), (.0018, .0145), (-.0035, .0145), (-.0035, -.0165), (.0035, -.0165), (.0035, .004)]
    tube(g, [(x+a, y+b, z) for a, b in path], .00048, mat, 6, .0016)


def motion(cover, pivot, tip):
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 0, END
    glide(cover, 'rotation_euler', (0, -radians(OPEN), 0), 10, 55, stiff=13, damp=.72)

    def lift(f):
        if f < 36:
            return 0
        if f < 48:
            return 18*sin(pi/2*(f-36)/12)
        if f < 63:
            return 18*(1-((f-48)/15)**2)
        t = f-63
        return 3.2*abs(sin(pi*t/8))*exp(-t/5) if t < 24 else 0
    bend, keys, tips = 0, [], []
    for f in range(END+1):
        a = lift(f)
        v = (lift(f+1)-lift(f-1))/2
        bend += .45*(-2.6*v-bend)
        bend = max(bend, -.6*a) if f < 90 else 0
        keys.append((f, (0, -radians(a), 0)))
        tips.append((f, (0, -radians(bend), 0)))
    animate(pivot, 'rotation_euler', keys)
    animate(tip, 'rotation_euler', tips)


def build(directory):
    m = surfaces()
    with TemporaryDirectory() as folder:
        paint_board_paper(folder, m['paper'])
        paint_cork(folder, m['cork'])
        paint_frame(folder, m['frame'])
        paint_folder(folder, m['card'], m['inside'])
        paint_file_paper(folder, m['typed'])
    root = joint('CaseFileBoard')
    board(root, m)
    parts = file_(root, m)
    motion(*parts)
    checks = [('moves', 'Grip_Cover', .3), ('moves', 'Sheet_Edge', .04), ('meant', 'Cover', 'Folder_Back'),
              ('meant', 'Top_Sheet', 'Top_Sheet_Tip'), ('meant', 'Top_Sheet', 'Sheets'), ('meant', 'Top_Sheet_Tip', 'Sheets')]
    export(root, directory, budget=30000, animated=True, checks=checks)
