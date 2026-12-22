"""A child's small gym bag whose zip runs shut. Brief: brief.md
The zip is drawn shut; two rows of small bones along its edges hold it open ahead of the slider, frame by frame."""
from math import atan2, cos, exp, hypot, pi, sin, sqrt, tau, radians
from tempfile import TemporaryDirectory
import bpy
import numpy as np
from mathutils import Vector
from shab_modeling import animate, export, joint, material, part
from shab_modeling.rig import skeleton
from shab_modeling.paint import grain, mix, put, rgb, step
from shab_modeling.parts import tube

SEAM, DOME = .172, .019             # x of the two end seams; how far the round ends stand out
LIP = .0075                         # half the slot the zip sits in
STRIPES = ((.086, .099), (.111, .124))      # heights of the two white stripes, all the way round
LEG, HINGE = .075, .085             # x of the handles' legs; how far from the zip, over the cloth, they leave the bag
WEB = .0125                         # half the width of the webbing
WIDE, RISE = .036, .012             # the open zip: half its width, and how far its edges stand up
END, PITCH = .163, .0034            # where the chain ends; between two teeth of one side
FROM, TO = -.150, .148              # the slider's way
START, SHUT, LAST = 12, 57, 80      # frames


# The surface. A point is (x, arc, side): metres along the bag, metres over the cloth away from the zip, and -1 front or 1 back.

def _outline():
    t = np.linspace(np.arcsin((LIP/.1)**(1/.85)), pi, 600)
    c = np.cos(t)
    y = .1*np.clip(np.sin(t), 0, 1)**.85
    z = .0025+.1975*(.5+.5*np.sign(c)*np.abs(c)**np.where(c > 0, .85, .55))
    return np.concatenate([[0], np.cumsum(np.hypot(np.diff(y), np.diff(z)))]), y, z


ARC, ARC_Y, ARC_Z = _outline()
HALF = ARC[-1]

# side, from (x, arc) to (x, arc), width, height: where the cloth hangs, creases and is pulled by the handles
FOLDS = ((-1, -.075, .10, -.165, .055, .011, .0042), (-1, .075, .10, .160, .075, .012, .0036), (-1, -.060, .125, .035, .155, .014, -.0040),
         (-1, .060, .12, -.020, .128, .010, .0030), (-1, .095, .15, .168, .185, .012, -.0036), (-1, -.100, .17, -.168, .205, .011, .0034),
         (-1, -.040, .05, .045, .062, .013, -.0032), (-1, .020, .19, .120, .205, .012, .0028), (-1, -.168, .13, -.115, .145, .010, -.0030),
         (1, .075, .10, .165, .060, .012, .0040), (1, -.075, .10, -.150, .085, .011, .0034), (1, .055, .125, -.045, .150, .014, -.0042),
         (1, -.095, .16, -.168, .180, .011, -.0034), (1, .100, .18, .168, .160, .012, .0034), (1, .045, .052, -.050, .060, .013, -.0030),
         (1, -.020, .19, .070, .200, .013, .0030))


def sag(x):
    return .021*max(0, 1-(x/SEAM)**2)**2*(1+.18*sin(x*31+.6))


def _cloth(x, arc, side):
    """How far the cloth stands out of its plain shape."""
    out = 0
    for s, x0, a0, x1, a1, wide, high in FOLDS:
        if s == side:
            dx, da = x1-x0, a1-a0
            t = min(1, max(0, ((x-x0)*dx+(arc-a0)*da)/(dx*dx+da*da)))
            out += 2.3*high*(1-.45*t)*exp(-(hypot(x-x0-t*dx, arc-a0-t*da)/wide)**2)
    end = (SEAM-abs(x))/.020
    out += .0017*cos(tau*arc/.031+1.3*side+(2 if x > 0 else 0))*exp(-end*end)*(.6+.4*sin(arc*57+x*9))     # puckers along the seam
    return out*step(0, .010, SEAM-abs(x))*step(.012, .030, arc)*step(.004, .035, HALF-arc)


def spot(x, arc, side, out=0, folds=True):
    y, z = np.interp(arc, ARC, ARC_Y), np.interp(arc, ARC, ARC_Z)
    a, b = max(arc-.002, 0), min(arc+.002, HALF)
    dy, dz = np.interp(b, ARC, ARC_Y)-np.interp(a, ARC, ARC_Y), np.interp(b, ARC, ARC_Z)-np.interp(a, ARC, ARC_Z)
    if arc > HALF-.002:
        dy, dz = -1, 0
    n = hypot(dy, dz)
    up, low = step(.09, .2, z), sag(x)
    out += _cloth(x, arc, side) if folds else 0
    y += .35*low*exp(-((z-.1)/.05)**2)-dz/n*out
    z += dy/n*out*(1 if arc <= HALF-.002 else 1)-low*up
    return Vector((x, side*y, z))


def top(x):
    """The middle of the chain, between the two edges."""
    return spot(x, 0, 1).z-.0004


def round_(y, z):
    """0 in the middle of an end, 1 on its seam."""
    a = np.arctan2(ARC_Y, ARC_Z-.1)
    return np.hypot(y, z-.1)/np.interp(np.arctan2(np.abs(y), z-.1), a, np.hypot(ARC_Y, ARC_Z-.1))


def dome(y, z):
    """How far an end stands out of its seam there."""
    c = min(1, float(round_(y, z)))
    return DOME*sqrt(1-c**4)-.0045*(1-c**4)*exp(-((y-.035)/.026)**2-((z-.135)/.03)**2)-.003*(1-c**4)*exp(-((y+.03+.4*(z-.07))/.011)**2-((z-.07)/.04)**2)


# Pictures: [up, along], 0 to 1. Only the grain comes from the seeded generator.

def nylon(folder, mat, seed, z, along, worn, dust, px):
    """z: height on the bag at every pixel, metres. along: metres along the stripes. px: pixels to a metre, up and along."""
    rng = np.random.default_rng(seed)
    h, w = z.shape
    soft, fine = grain(rng, h, w, 7, 7, 4), grain(rng, h, w, 260, 260, 2)
    rub = grain(rng, h, w, 46, 70, 4)
    v, u = np.mgrid[0:h, 0:w]
    weave = np.sin(tau*v/px[0]/.0011)*np.sin(tau*u/px[1]/.0011)
    color = mix(np.broadcast_to(rgb('#141d3a'), (h, w, 3)), rgb('#1f2b50'), np.clip(.35+1.4*(soft-.5)+.5*(fine-.5)+.10*weave, 0, 1))
    height = .35*weave+26*(grain(rng, h, w, 9, 7, 3)-.5)+5*(grain(rng, h, w, 28, 24, 3)-.5)
    white = np.zeros((h, w))
    for lo, hi in STRIPES:
        edge = (hi-lo)/2-np.abs(z-(lo+hi)/2)
        on = step(-.0002, .0002, edge)
        white = np.maximum(white, on)
        sewn = (np.abs(edge-.0017) < .00035)*(along % .0034 < .0024)
        color = mix(color, rgb('#e6e4dc')*(1+.10*(soft-.5)+.06*(fine-.5))[..., None], on)
        color = mix(color, rgb('#8d929c'), sewn*.85)
        height += 2.2*on+1.6*sewn-1.2*np.exp(-((edge-.0017)/.0007)**2)
    bare = step(.46, .78, rub+.22*(worn-.5)+.5*(fine-.5))*step(.15, .8, worn)
    color = mix(color, mix(np.broadcast_to(rgb('#6b748a'), (h, w, 3)), rgb('#8b8477'), white), bare*.6)
    color = mix(color, rgb('#a08d70'), np.clip(dust*(.35+1.3*(soft-.3)), 0, 1)*.42)
    put(folder, mat, color, height, np.clip(.70+.12*bare+.14*dust+.10*white+.12*(fine-.5), 0, 1))


def paint(folder, m):
    n = 2048
    v, u = (np.mgrid[0:n, 0:n]+.5)/n
    arc = HALF*(1-np.abs(1-2*v))
    z, x = np.interp(arc, ARC, ARC_Z), (u*2-1)*SEAM
    low = step(.085, .0, z)
    ends = step(.045, .004, SEAM-np.abs(x))
    nylon(folder, m['nylon'], 3, z, x+1, np.clip(.75*ends*(.35+low)+.5*step(.02, .004, z), 0, 1), np.clip(low*.9+.12, 0, 1), (n/HALF/2, n/SEAM/2))
    n = 1024
    v, u = (np.mgrid[0:n, 0:n]+.5)/n
    y, z = u*.22-.11, v*.22-.01
    low, rim = step(.085, .0, z), step(.72, 1, round_(y, z))
    nylon(folder, m['end'], 4, z, y+1, np.clip(rim*(.4+low), 0, 1), np.clip(low*.9+.12, 0, 1), (n/.22, n/.22))

    n = 256      # one width of webbing, square
    v, u = (np.mgrid[0:n, 0:n]+.5)/n
    ribs = np.abs(np.sin(tau*(6*v+1.0*np.abs((u*8) % 2-1))))*(.55+.45*np.abs(np.sin(tau*4*u)))
    rng = np.random.default_rng(5)
    put(folder, m['web'], mix(np.broadcast_to(rgb('#111216'), (n, n, 3)), rgb('#3a3c43'), np.clip(ribs*.75+.6*(grain(rng, n, n, 90, 90, 2)-.5), 0, 1)), 2.6*ribs)
    u2 = u*16 % 1      # 2 cm of jersey
    knit = np.abs(np.sin(pi*(v*20+np.abs(u2-.5))))*np.sin(pi*u2)**.5
    put(folder, m['shirt'], mix(np.broadcast_to(rgb('#dcdad3'), (n, n, 3)), rgb('#f3f1ec'), knit), 1.3*knit)


def surfaces():
    plain = lambda name, color, rough=.8, metal=0: material(name, color, metal, rough)
    return dict(nylon=plain('Nylon', '#141d3a', .6), end=plain('Nylon_End', '#141d3a', .6), lining=plain('Lining', '#2a3040', .85),
                web=plain('Webbing', '#1d1e22', .82), pipe=plain('Piping', '#15171c', .7), tape=plain('Zip_Tape', '#191b22', .9),
                teeth=plain('Zip_Teeth', '#cfd0cd', .38), thread=plain('Thread', '#b9bcc2', .85), nickel=plain('Nickel', '#c3c4c6', .3, .9),
                tab=plain('Pull_Ribbon', '#dedbd2', .85), plastic=plain('Black_Plastic', '#17181b', .42),
                shirt=plain('Jersey', '#e9e7e1', .95), neck=plain('Jersey_Inside', '#bcbab4', .95), under=plain('Dark_Jersey', '#3c414b', .95))


# Drawing with a picture place and a bone share for every corner

class Pen:
    def __init__(self, g):
        self.g, self.uv, self.soft = g, [], []

    def loft(self, rings, mat, uv=None, soft=None, closed=False, side=0, caps=None):
        """side: -1 or 1 for a piece that belongs to one edge of the zip though it reaches over the middle."""
        self.g.loft(rings, mat, caps, closed)
        for i, ring in enumerate(rings):
            for j, p in enumerate(ring):
                self.uv.append(uv(i, j, p) if uv else (0, 0))
                self.soft.append((p[0], side or p[1], soft(i, j, p) if soft else 1))

    def ribbon(self, rows, mat, width):
        """rows: (points across the face, points across the back)."""
        n, gone, total = len(rows[0][0]), [0], 0
        for a, b in zip(rows, rows[1:]):
            total += (Vector(b[0][n//2])-Vector(a[0][n//2])).length
            gone.append(total)
        self.loft([[*a, *reversed(b)] for a, b in rows], mat, lambda i, j, p: ((j if j < n else 2*n-1-j)/(n-1), gone[i]/width+(0 if j < n else .03)))

    def dash(self, p, q, out, mat, r=.00045):
        """One stitch, lying on the cloth."""
        p, q, out = Vector(p), Vector(q), Vector(out)
        side = (q-p).cross(out).normalized()*r
        self.loft([[a-side-out*.0003, a+out*r*1.5, a+side-out*.0003] for a in (p, q)], mat)


def lay(name, pen, scale=45, caps=True):
    """Write the picture places down. A face they would fold flat takes its own place instead."""
    mesh = bpy.data.objects[name].data
    layer = mesh.uv_layers.new(name='UVMap')
    area = lambda q: min(abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])) for a, b, c in zip(q, q[1:]+q[:1], q[2:]+q[:2]))
    for p in mesh.polygons:
        uv = [pen.uv[i] for i in p.vertices]
        if len(uv) > 4 and caps or area(uv) < 1e-12:
            flat = [[tuple(c*scale for k, c in enumerate(mesh.vertices[i].co) if k != axis) for i in p.vertices] for axis in range(3)]
            uv = flat[max(range(3), key=lambda k: abs(p.normal[k]))] if len(uv) > 4 else max(flat, key=area)
            if len(uv) > 4:      # the end of a ribbon: its middle points lie on a line
                uv = [(a, b+.01*(k % 2)) for k, (a, b) in enumerate(uv)]
        for i, c in zip(p.loop_indices, uv):
            layer.data[i].uv = c


# Parts

STATIONS = [(-17+i)/100 for i in range(35)]


def bones(root):
    return skeleton(root, 'Bag_Rig', [('Bag', None, (0, 0, .02), (0, 0, .06)),
                    *((f'Zip_{k}_{i:02d}', None, (x, s*LIP, top(x)), (x, s*LIP, top(x)+.02)) for k, s in (('F', -1), ('B', 1)) for i, x in enumerate(STATIONS))])


def hang(name, pen, rig):
    """Corners near the zip follow its bones, the rest stays."""
    obj = bpy.data.objects[name]
    group = {b.name: obj.vertex_groups.new(name=b.name) for b in rig.data.bones}
    for v, (x, y, share) in zip(obj.data.vertices, pen.soft, strict=True):
        t = min(max((x-STATIONS[0])*100, 0), len(STATIONS)-1)
        i, k = min(int(t), len(STATIONS)-2), 'F' if y < 0 else 'B'
        for bone, w in (('Bag', 1-share), (f'Zip_{k}_{i:02d}', share*(1-t+i)), (f'Zip_{k}_{i+1:02d}', share*(t-i))):
            if w > 1e-5:
                group[bone].add([v.index], w, 'REPLACE')
    obj.modifiers.new('Skin', 'ARMATURE').object = rig


def body(rig, m):
    arcs = [0, .0014, .0056, .0078, .012, .019, .027]
    arcs += list(np.linspace(.036, .205, 17))+list(np.linspace(.222, HALF, 3))
    hem = {0: -.0003, 1: .0007, 2: .0007}
    outer = [(a, -1, hem.get(i, 0)) for i, a in enumerate(arcs)]+[(a, 1, hem.get(i, 0)) for i, a in reversed(list(enumerate(arcs[:-1])))]
    # the lining has few corners: it hangs plain, behind the deepest fold
    deep = [.001, .010, .034, .062, .09, .125, .165, .21, HALF]
    inner = [(a, 1, -.0018 if a < .02 else -.0125) for a in deep]+[(a, -1, -.0018 if a < .02 else -.0125) for a in reversed(deep[:-1])]
    ring = outer+inner
    n, cols = len(outer), 56
    xs = [SEAM*(2*i/cols-1) for i in range(cols+1)]
    place = lambda i, j, p: ((xs[i]/SEAM+1)/2, (ring[j][0] if ring[j][1] < 0 else 2*HALF-ring[j][0])/HALF/2+(0 if j < n else 2))
    with part('Body', rig, unwrap=False, smooth_angle=1.2) as g:
        pen = Pen(g)
        pen.loft([[spot(x, *r, folds=j < n) for j, r in enumerate(ring)] for x in xs], [m['nylon'] if j < n-1 else m['lining'] for j in range(len(ring))],
                 place, lambda i, j, p: 1-float(step(.010, .078, ring[j][0])))
    lay('Body', pen)
    hang('Body', pen, rig)


def zip_(rig, m):
    with part('Zip', rig, unwrap=False, smooth_angle=.7) as g:
        pen = Pen(g)
        xs = [-.167+.334*i/40 for i in range(41)]
        for s in (-1, 1):
            rows = []
            for x in xs:
                z, far = top(x), spot(x, .0095, s, -.0026)
                rows.append([(x, s*.0021, z+.0004), (x, s*.0062, z-.0002), far, far-Vector((0, 0, .0008)), (x, s*.0062, z-.001), (x, s*.0021, z-.0004)])
            pen.loft(rows, m['tape'])
            count = int(2*(END-.005)/PITCH)
            for k in range(count):
                x = -END+.005+(k+(.5 if s > 0 else 0))*PITCH
                z = top(x)
                shape = ((.0009, .0050), (.00055, .0023), (.0008, .0004), (.0005, -.0009), (-.0005, -.0009), (-.0008, .0004), (-.00055, .0023), (-.0009, .0050))
                pen.loft([[(x+a*f, s*(b if f == 1 else .002+(b-.002)*.86), z+h) for a, b in shape] for f, h in ((1, -.0013), (.8, .0015))], m['teeth'], side=s)
            for k in range(72):
                x = -.162+k*.0045
                pen.dash(spot(x, .0040, s, .0007), spot(x+.0030, .0040, s, .0007), (0, 0, 1), m['thread'])
    lay('Zip', pen, 60)
    hang('Zip', pen, rig)


def ends(root, m):
    arcs = list(np.linspace(0, HALF, 25))
    rim = [(-np.interp(a, ARC, ARC_Y), np.interp(a, ARC, ARC_Z)) for a in arcs]
    rim += [(-y, z) for y, z in reversed(rim[:-1])]
    with part('Ends', root, unwrap=False, smooth_angle=1.2) as g:
        pen = Pen(g)
        for s in (-1, 1):
            rings = [[(s*(SEAM-.005), y*.985, .1+(z-.1)*.985) for y, z in rim]]
            for c in (.995, .965, .89, .75, .55, .30, .08):
                rings.append([(s*(SEAM+dome(y*c, .1+(z-.1)*c)), y*c, .1+(z-.1)*c) for y, z in rim])
            pen.loft(rings, m['end'], lambda i, j, p: ((p[1]+.11)/.22, (p[2]+.01)/.22), caps=(m['lining'], m['end']))
    lay('Ends', pen, caps=False)
    return rim


def trim(root, m, rim):
    """What is sewn on and never moves: piping, the handles' legs, the tabs at both ends."""
    with part('Trim', root, unwrap=False, smooth_angle=.9) as g:
        pen = Pen(g)
        for s in (-1, 1):
            mid, r = Vector((0, .1)), .0027
            pen.loft([[(s*SEAM+r*cos(tau*k/6), *(Vector(p)+(Vector(p)-mid).normalized()*(r*sin(tau*k/6)-.0004))) for k in range(6)] for p in rim], m['pipe'], closed=True)
        for s in (-1, 1):
            for x in (-LEG, LEG):
                rows = [[[spot(x+d*WEB, a, s, out) for d in (-1, 0, 1)] for out in (.0021, -.001)] for a in np.linspace(HINGE-.002, HALF-.030, 15)]
                pen.ribbon(rows, m['web'], 2*WEB)
                box = [(-.0095, .004), (.0095, .004), (.0095, .027), (-.0095, .027)]
                for p, q in [*zip(box, box[1:]+box[:1]), (box[0], box[2]), (box[1], box[3])]:
                    n = max(2, round(hypot(q[0]-p[0], q[1]-p[1])/.0058))
                    for k in range(n):
                        a, b = ((p[0]+(q[0]-p[0])*t, p[1]+(q[1]-p[1])*t) for t in ((k+.15)/n, (k+.85)/n))
                        a, b = (spot(x+c[0], HINGE+c[1], s, .0023) for c in (a, b))
                        pen.dash(a, b, (0, s*.95, .3), m['thread'], .0004)
        for s in (-1, 1):      # over the ends of the zip, then the loops that hold the rings
            x0 = s*.1672
            pen.ribbon([[[Vector((x0+d*.0045, y, spot(x0, 0, 1).z-abs(y)*.10+o)) for d in (-1, 1)] for o in (.0016, -.002)] for y in (-.0135, -.005, .005, .0135)], m['web'], .02)
            rows = [[[(s*(SEAM+dome(y, z)+o), y, z) for y in (-.0115, 0, .0115)] for o in (.0022, -.0012)] for z in (.149, .156, .163, .170, .177)]
            pen.ribbon(rows, m['web'], .023)
            x0 = s*(SEAM+dome(0, .150)+.0025)
            pen.loft([[(x0+.0034*cos(tau*k/8), y, .150+.0034*sin(tau*k/8)) for k in range(8)] for y in (-.0112, .0112)], m['web'], lambda i, j, p: (i, j/8))
            for z in (.158, .173):
                for k in range(4):
                    y = -.0085+k*.0046
                    pen.dash(*((s*(SEAM+dome(b, z)+.0023), b, z) for b in (y, y+.0032)), (s, 0, 0), m['thread'], .0004)
    lay('Trim', pen)


def handle(root, name, s, m):
    """The free half of one handle, on a hinge where it leaves the bag. Flat webbing, folded and sewn round where the hand closes."""
    foot = (spot(LEG, HINGE, s, .0012)+spot(-LEG, HINGE, s, .0012))/2
    pivot = joint(name, root, (0, foot.y, foot.z))
    lean = Vector((0, s*.0057-foot.y, .303-foot.z))
    out = Vector((0, s*lean.z, abs(lean.y))).normalized()
    count, rows = 34, []
    line = []
    for i in range(count+1):
        t = pi*i/count
        c = cos(t)
        line.append(Vector((LEG*(1 if c > 0 else -1)*abs(c)**.8, 0, 0))+lean*sin(t)**.72)
    line[0] += Vector((0, 0, -.004))
    line[-1] += Vector((0, 0, -.004))
    with part(name+'_Web', pivot, unwrap=False, smooth_angle=.9) as g:
        pen, gone = Pen(g), 0
        along = []
        for i, p in enumerate(line):
            way = (line[min(i+1, count)]-line[max(i-1, 0)]).normalized()
            if i in (0, count):
                way = Vector((0, 0, 1 if i == 0 else -1))
            wide = way.cross(out).normalized()
            n = wide.cross(way).normalized()
            k = float(step(.056, .046, abs(p.x)))*(i > 3 and i < count-3)
            a, b = WEB+(.0072-WEB)*k, .0011+(.0043-.0011)*k
            rows.append([p+wide*a*u+n*b*v for u, v in ((-1, -.45), (-.72, -1), (.72, -1), (1, -.45), (1, .45), (.72, 1), (-.72, 1), (-1, .45))])
            gone += (p-line[i-1]).length if i else 0
            along.append(gone)
        pen.loft(rows, m['web'], lambda i, j, p: ((0, .12, .88, 1, 1, .88, .12, 0)[j]+(.0 if j < 4 else .02), along[i]/(2*WEB)+(.0 if j < 4 else .02)))
    lay(name+'_Web', pen)
    return pivot


def strap(root, m):
    """The shoulder strap, let out short, hangs in a loop behind the bag from a ring on either end."""
    right = [((.1988, 0, .1330), (0, 1, 0)), ((.2070, .004, .112), (0, 1, .25)), ((.2085, .040, .085), (0, .5, .9)), ((.1990, .090, .066), (0, 0, 1)), ((.158, .1225, .051), (0, 0, 1)), ((.06, .1250, .036), (0, 0, 1))]
    left = [((-x-.002*(i > 1), y-.0008*(i > 2), z-.003*(i > 3)+.004*(i == 2)), w) for i, ((x, y, z), w) in enumerate(right)]
    knots = [(Vector(p), Vector(w)) for p, w in right+left[::-1]]
    path = []
    for i in range(len(knots)-1):
        a, b, c, d = (knots[min(max(k, 0), len(knots)-1)] for k in (i-1, i, i+1, i+2))
        for t in (0, .25, .5, .75):
            p = .5*(2*b[0]+(c[0]-a[0])*t+(2*a[0]-5*b[0]+4*c[0]-d[0])*t*t+(3*b[0]-a[0]-3*c[0]+d[0])*t**3)
            path.append((p, b[1].lerp(c[1], t)))
    path.append(knots[-1])
    rows = []
    for i, (p, w) in enumerate(path):
        way = (path[min(i+1, len(path)-1)][0]-path[max(i-1, 0)][0]).normalized()
        w = (w-way*w.dot(way)).normalized()
        n = way.cross(w)*.0009
        half = w*(WEB if 1 < i < len(path)-2 else .0105)
        rows.append(([p-half+n, p+half+n], [p-half-n, p+half-n]))
    with part('Strap', root, unwrap=False, smooth_angle=.9) as g:
        pen = Pen(g)
        pen.ribbon(rows, m['web'], 2*WEB)
    lay('Strap', pen)
    with part('Fittings', root, smooth_angle=.7, segments=1) as g:
        for s in (-1, 1):
            x0 = s*(SEAM+dome(0, .150)+.0025)
            d = [(-.0135, 0), (0, 0), (.0135, 0), (.0135, -.008)]+[(.0135*cos(t), -.008-.0115*sin(t)) for t in (.5, 1.05, pi/2, pi-1.05, pi-.5)]+[(-.0135, -.008)]
            line = [Vector((x0-s*z*.28, y, .150+z)) for y, z in d]
            mid, rings = sum(line, Vector())/len(line), []
            for i, p in enumerate(line):
                way = (line[(i+1) % len(line)]-line[i-1]).normalized()
                u = Vector((s, 0, .28)).normalized()
                v = way.cross(u).normalized()
                rings.append([p+.0015*(u*cos(tau*k/6)+v*sin(tau*k/6)) for k in range(6)])
            g.loft(rings, m['nickel'], closed=True)
        # the slide that sets the length, and the second layer of strap it holds
        p, q = (path[k][0] for k in (17, 19))
        way = (q-p).normalized()
        for d in (-.0085, 0, .0085):
            c = (p+q)/2+way*d
            g.box(c, (.0034, .0062, .033), m['plastic'], .0008)
        for z in (-.0152, .0152):
            g.box((p+q)/2+Vector((0, 0, z)), (.0204, .0058, .0034), m['plastic'], .0008)


def slider(root, m):
    node = joint('Slider', root, (FROM, 0, top(FROM)))
    with part('Slider_Body', node, smooth_angle=.6) as g:
        shape = [(-.0085, -.0038), (-.0075, -.0050), (.0015, -.0056), (.0065, -.0068), (.0085, -.0058), (.0085, .0058), (.0065, .0068), (.0015, .0056), (-.0075, .0050), (-.0085, .0038)]
        for a, b in ((.0018, .0030), (-.0018, -.0030)):
            g.loft([[(x*f, y*f, z) for x, y in shape] for f, z in ((1, a), (1, a+(b-a)*.6), (.93, b))], m['nickel'])
        g.loft([[(.0035, -.0004, z), (.0080, -.0016, z), (.0080, .0016, z), (.0035, .0004, z)] for z in (-.0022, .0022)], m['nickel'])
        for s in (-1, 1):      # the lips that keep the teeth in; the tape runs out between them
            for a, b in ((.0010, .0022), (-.0022, -.0013)):
                g.loft([[(x, s*(y-.0009), z), (x, s*y, z), (x, s*y, w), (x, s*(y-.0009), w)] for x, y, z, w in ((-.0076, .0050, a, b), (.0015, .0056, a, b), (.0063, .0067, a, b))], m['nickel'])
        tube(g, [(-.0052, 0, .0025), (-.0042, 0, .0064), (.0042, 0, .0064), (.0052, 0, .0025)], .0008, m['nickel'], 8, .0014)
    pull = joint('Pull', node, (0, 0, .0046))
    with part('Pull_Tab', pull, smooth_angle=.6, segments=1) as g:
        loop = [(0, -.0036), (0, .0036), (.002, .0046), (.0115, .0046), (.0125, .0036), (.0125, -.0036), (.0115, -.0046), (.002, -.0046)]
        rings = []
        for i, p in enumerate(loop):
            a, b = Vector(loop[i-1]), Vector(loop[(i+1) % 8])
            way = (b-a).normalized()
            side = Vector((way.y, -way.x))
            rings.append([(p[0]+side.x*.0008*cos(tau*k/6), p[1]+side.y*.0008*cos(tau*k/6), .0008*sin(tau*k/6)) for k in range(6)])
        g.loft(rings, m['nickel'], closed=True)
        # ribbon folded round the wire, sewn, its end cut a little crooked
        bend = lambda x: .0009*sin((x-.012)*95)
        for face in (1, -1):
            rows = [(.0105, .0032, .0011), (.0125, .0042, .0021), (.0150, .0052, .0016), (.0250, .0053, .0012), (.0310, .0054, .0011), (.0370, .0054, .0011), (.0455, .0055, .0011)]
            g.loft([[(x+(.0012 if y > 0 and x > .04 else 0), y, bend(x)*(x > .016)+z) for y, z in ((-w, face*.0001), (w, face*.0001), (w, face*h), (-w, face*h))] for x, w, h in rows], m['tab'])
            pen = Pen(g)
            for x in (.0175, .0415):
                for k in range(3):
                    y = -.0042+k*.0030
                    pen.dash((x, y, bend(x)+face*.00125), (x, y+.0021, bend(x)+face*.00125), (0, 0, face), m['thread'], .00035)
            for y in (-.0042, .0042):
                for k in range(6):
                    x = .0180+k*.0039
                    pen.dash((x, y, bend(x)+face*.00125), (x+.0027, y, bend(x+.0027)+face*.00125), (0, 0, face), m['thread'], .00035)
    joint('Grip_Slider', pull, (.036, 0, 0))
    joint('Follow', node)
    return node, pull


def shirt(root, m):
    """A white T-shirt, folded, on top of darker clothes."""
    high = lambda x, y: .133+.0036*sin(34*x+16*y+.5)+.0022*sin(71*x-48*y+1)+.0045*float(step(.004, -.006, y-.35*x-.012))*float(step(.012, -.012, x))+.0040*exp(-((y+.25*x-.02)/.012)**2)-.0035*exp(-((y-.3*x+.035)/.010)**2)-.10*abs(y)**1.5
    layers = (.1285, .1165, .1045)
    with part('Shirt', root, unwrap=False, smooth_angle=1.3) as g:
        pen, rings = Pen(g), []
        for i in range(22):
            x = -.112+.224*i/21
            e = min(1, .88+.12*step(0, .014, .112-abs(x)))
            w = .064*e+.0018*sin(45*x)
            tops = [(y*w, high(x, y*w)-(1-e)*.05) for y in np.linspace(-1, 1, 13)]
            side = []
            for k, z in enumerate(layers):
                q = w+.0035-.0025*(k == 1)+.0012*sin(38*x+2*k)
                side += [(q, z+.0030), (q+.0012, z-.0015), (q-.0045, z-.0062)]
            rings.append([(x, y, z) for y, z in [*tops, *side, *((-y, z) for y, z in reversed(side))]])
        pen.loft(rings, m['shirt'], lambda i, j, p: (p[0]/.02, (j*.008+.001*i % .001)/.02))
        c, n = Vector((.034, .004)), 30
        ring = lambda a, b, o: [(c.x+a*cos(tau*k/n), c.y+b*sin(tau*k/n), high(c.x+a*cos(tau*k/n), c.y+b*sin(tau*k/n))+o) for k in range(n)]
        pen.loft([ring(.027, .040, -.002), ring(.027, .040, .0014), ring(.012, .018, .0014), ring(.002, .003, .0014)], m['neck'])
        band = [ring(.026, .039, -.001), ring(.026, .039, .0027), ring(.0285, .0415, .0034), ring(.0345, .0475, .0030), ring(.0365, .0495, -.0004)]
        pen.loft([[r[k] for r in band] for k in range(n)], m['shirt'], lambda i, j, p: (j*.15, i*.35), closed=True)
        x = c.x-.018
        pen.loft([[(x+a, y+c.y, high(x+a, y+c.y)+o) for a, y in ((0, -.008), (.013, -.008), (.013, .008), (0, .008))] for o in (0, .0026)], m['tab'])
    lay('Shirt', pen)
    with part('Clothes', root, smooth_angle=1.2) as g:
        g.loft([[(x, .078*w*cos(tau*k/16)*(1+.25*abs(sin(tau*k/8))), .055+(.045*h)*sin(tau*k/16)*(1+.15*abs(sin(tau*k/8)))) for k in range(16)]
                for x, w, h in ((-.145, .6, .6), (-.138, .86, .85), (-.10, .97, .98), (-.03, 1, 1.02), (.05, .98, 1), (.11, .96, .97), (.138, .86, .84), (.145, .6, .6))], m['under'])


# Motion

def ease(f):
    """Share of the way: a quick tug, steady, then slower into the last centimetres."""
    u = min(1, max(0, (f-START)/(SHUT-START)))**.92
    return u*u*(3-2*u)


def gape(x, s):
    """(half the gap, lift) of the zip's edges at x, with the slider at s."""
    d, span = x-s, END-s
    w = WIDE*min(1, span/.25)*sin(pi*(d/span)**.92) if 0 < d < span else 0
    return w, RISE*w/WIDE+.0035*exp(-(d/.032)**2)*float(step(SEAM, .140, abs(x)))


def run(rig, node, pull):
    place, turn = [], []
    home = {b.name: b.matrix_local.to_3x3().inverted() for b in rig.data.bones}
    chain = lambda x, s: top(x)+gape(x, s)[1]
    for f in range(LAST+1):
        s = FROM+(TO-FROM)*ease(f)
        z, slope = top(s)+.0035*float(step(SEAM, .140, abs(s))), (top(s+.004)-top(s-.004))/.008
        place.append((f, (s, 0, z)))
        turn.append((f, (0, -atan2(slope, 1), 0)))
        for k, side in (('F', -1), ('B', 1)):
            for i, x in enumerate(STATIONS):
                w, up = gape(x, s)
                name = f'Zip_{k}_{i:02d}'
                bone = rig.pose.bones[name]
                bone.location = home[name] @ Vector((0, side*w, up))
                bone.keyframe_insert('location', frame=f)
    animate(node, 'location', place)
    animate(node, 'rotation_euler', turn)
    # the tab lies back over the end, is picked up, leads the slider, and drops
    animate(pull, 'rotation_euler', [(f, (0, radians(a), 0)) for f, a in
            ((0, -178), (3, -178), (9, -75), (13, -30), (20, -24), (42, -28), (55, -36), (60, -33), (65, -2), (68, -9), (71, -2), (73, -4), (75, -2), (LAST, -2))])


def build(directory):
    bpy.context.scene.frame_end = LAST
    m = surfaces()
    with TemporaryDirectory() as folder:
        paint(folder, m)
    root = joint('KidSportsBag')
    rig = bones(root)
    body(rig, m)
    zip_(rig, m)
    trim(root, m, ends(root, m))
    handle(root, 'Handle_Front', -1, m)
    handle(root, 'Handle_Back', 1, m)
    strap(root, m)
    shirt(root, m)
    node, pull = slider(root, m)
    joint('Grip_Handles', root, (0, 0, .303))
    close = joint('Closeup', root, (0, 0, .185))
    close['hh'] = .13
    run(rig, node, pull)
    export(root, directory, budget=25000, animated=True, checks=[
        ('moves', 'Slider', .29), ('moves', 'Grip_Slider', .3), ('engaged', 'Slider_Body', 'Zip', .003),
        ('meant', 'Slider_Body', 'Zip'), ('meant', 'Body', 'Zip'), ('meant', 'Body', 'Trim'), ('meant', 'Body', 'Ends'), ('meant', 'Trim', 'Zip')])
