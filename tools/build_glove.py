"""Bouwt het originele demonstratiemodel van de IIBXNG-bokshandschoen (GLB).

Geen productiegetrouw model: vorm en maten zijn met de hand benaderd.
Gebruik: python3 tools/build_glove.py public/models/glove-demo.glb
Assen: y omhoog, +z rug van de hand, -z handpalm, +x duimzijde.
"""
import sys
import numpy as np
import trimesh
import fast_simplification
from skimage.measure import marching_cubes
from scipy.ndimage import map_coordinates

STEP = 0.02
LO = np.array([-1.0, -1.75, -0.95])
HI = np.array([1.25, 1.45, 0.75])
axes = [np.arange(LO[i], HI[i], STEP, dtype=np.float32) for i in range(3)]
X, Y, Z = np.meshgrid(*axes, indexing="ij")


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def ellipsoid(c, r):
    p = [(X - c[0]) / r[0], (Y - c[1]) / r[1], (Z - c[2]) / r[2]]
    k0 = np.sqrt(sum(q * q for q in p))
    k1 = np.sqrt(sum((q / s) ** 2 for q, s in zip(p, r)))
    return k0 * (k0 - 1) / np.maximum(k1, 1e-5)


def superellipse(cx, cz, rx, rz, n=2.6):
    q = (np.abs((X - cx) / rx) ** n + np.abs((Z - cz) / rz) ** n) ** (1 / n)
    return (q - 1) * np.minimum(rx, rz)


def capsule(a, b, ra, rb):
    a, b = np.array(a), np.array(b)
    ba = b - a
    t = np.clip(((X - a[0]) * ba[0] + (Y - a[1]) * ba[1] + (Z - a[2]) * ba[2]) / ba.dot(ba), 0, 1)
    d = np.sqrt((X - a[0] - ba[0] * t) ** 2 + (Y - a[1] - ba[1] * t) ** 2 + (Z - a[2] - ba[2] * t) ** 2)
    return d - (ra + (rb - ra) * t)


def lerp(t, pts):
    from scipy.interpolate import PchipInterpolator as P
    xs = [p[0] for p in pts]
    return P(xs, [p[1] for p in pts])(np.clip(t, xs[0], xs[-1])).astype(np.float32)


# --- hand: profiel over de hoogte, daarna een dikke vingerkrul naar de palm
rx = lerp(Y, [(-0.6, 0.47), (-0.35, 0.50), (0.0, 0.575), (0.4, 0.645), (0.8, 0.655), (1.2, 0.60), (1.5, 0.5)])
front = lerp(Y, [(-0.6, 0.35), (-0.3, 0.37), (0.1, 0.43), (0.5, 0.46), (0.9, 0.46), (1.3, 0.44)])
back = lerp(Y, [(-0.6, 0.35), (-0.3, 0.36), (0.2, 0.36), (0.6, 0.42), (1.3, 0.45)])
dome = np.maximum(Y - 0.50, 0) / 0.66
cz = (front - back) / 2
q = (np.abs(X / rx) ** 2.3 + np.abs((Z - cz) / ((front + back) / 2)) ** 2.3 + dome ** 2.5) ** (1 / 2.3)
slab = (q - 1) * 0.40
hand = smax(slab, -Y - 0.62, 0.05)
curl = ellipsoid((0, 0.70, -0.27), (0.61, 0.46, 0.40))
hand = smin(hand, curl, 0.20)

# --- duim
T = [((0.36, -0.24, -0.04), 0.16), ((0.60, 0.06, -0.12), 0.215), ((0.70, 0.36, -0.17), 0.232), ((0.70, 0.62, -0.20), 0.215), ((0.63, 0.80, -0.22), 0.185)]
from scipy.interpolate import PchipInterpolator, CubicSpline
tt = np.linspace(0, 1, len(T))
cs, cr_ = CubicSpline(tt, [t[0] for t in T]), PchipInterpolator(tt, [t[1] for t in T])
fine = np.linspace(0, 1, 22)
thumb = np.minimum.reduce([capsule(cs(a), cs(b), float(cr_(a)), float(cr_(b))) for a, b in zip(fine, fine[1:])])

# --- manchet
cr = lerp(Y, [(-1.6, 0.53), (-1.45, 0.525), (-1.0, 0.495), (-0.45, 0.475), (-0.3, 0.47)])
cuff_side = superellipse(0, 0.0, cr, cr * 0.74, 2.4)

union = smin(hand, thumb, 0.05)

# lichte leerplooien
wr = 0.006 * np.sin(9 * Y + 3 * X) * np.sin(7 * X + 4 * Z) + 0.004 * np.sin(17 * Y + 6 * Z + 1) * np.sin(13 * X)

R = 0.02
# palmpaneel: afgeronde rechthoek gezien vanaf de palmzijde, onder de vingerkrul
px = np.abs(X + 0.02) - 0.36
py = np.abs(Y + 0.02) - 0.40
pr = 0.16
panel2d = np.sqrt(np.maximum(px + pr, 0) ** 2 + np.maximum(py + pr, 0) ** 2) + np.minimum(np.maximum(px, py) + pr, 0) - pr
palm_region = smax(panel2d, Z + 0.05, 0.04)

SEAM = -0.44
parts = {}
parts["palm"] = smax(smax(hand, palm_region + 0.003, R), -(thumb - 0.006), R) + wr * 0.5
parts["top"] = smax(smax(smax(hand, -(palm_region - 0.003), R), -(thumb - 0.006), R), SEAM + 0.002 - Y, R) + wr
parts["thumb"] = smax(thumb, SEAM + 0.1 - Y, R) + wr * 0.7
wall_out = cuff_side
inner = cuff_side + 0.075
parts["wrist"] = smax(smax(smax(wall_out, -inner, 0.03), Y - SEAM + 0.002, R), -1.408 - Y, R) + wr * 0.4
parts["cuff"] = smax(smax(smax(wall_out - 0.016, -(inner), 0.03), Y + 1.412, 0.03), -1.53 - Y, 0.035)
parts["lining"] = smax(smax(cuff_side + 0.068, -(cuff_side + 0.10), 0.01), np.maximum(Y + 0.5, -1.50 - Y), 0.02)
# strap (klittenband): iets over de manchet heen
strap = smax(smax(cuff_side - 0.034, -(cuff_side + 0.0), 0.02), np.abs(Y + 0.93) - 0.17, 0.035)
parts["strap"] = strap
# donkere kern dicht de naden af
parts["core"] = np.minimum(smin(hand, thumb, 0.03) + 0.022,
                           smax(smax(cuff_side + 0.03, -(cuff_side + 0.06), .01), np.abs(Y + 0.9) - 0.55, .01))

surface = np.minimum(np.minimum(union, smax(cuff_side, np.abs(Y + 0.97) - 0.56, 0.03)), 9)


def mesh_of(d, faces):
    v, f, _, _ = marching_cubes(d, 0.0, spacing=(STEP,) * 3)
    v = v + LO
    f = f[:, ::-1]
    if len(f) > faces:
        v, f = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), 1 - faces / len(f), agg=3)
    m = trimesh.Trimesh(v, f, process=True)
    trimesh.smoothing.filter_taubin(m, lamb=0.5, nu=0.53, iterations=4)
    if m.volume < 0:
        m.invert()
    return m


def normals_from_field(m, d):
    g = np.gradient(d, STEP)
    idx = ((m.vertices - LO) / STEP).T
    n = np.stack([map_coordinates(c, idx, order=1) for c in g], 1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    vn = m.vertex_normals
    n[(n * vn).sum(1) < 0.3] = vn[(n * vn).sum(1) < 0.3]
    return n


def field(d, p):
    return map_coordinates(d, ((np.atleast_2d(p) - LO) / STEP).T, order=1, mode="nearest")


def cast(d, o, direction, steps=400):
    """eerste snijpunt langs een richting (voor decals, stiksels en veters)."""
    o, u = np.asarray(o, float), np.asarray(direction, float)
    ts = np.linspace(0, 2.2, steps)
    vals = field(d, o + ts[:, None] * u)
    i = np.argmax(vals < 0)
    if vals[i] >= 0:
        return None
    a, b = vals[i - 1], vals[i]
    t = ts[i - 1] + (ts[i] - ts[i - 1]) * a / (a - b)
    return o + t * u


def grad(d, p):
    e = STEP
    g = np.array([field(d, p + e * np.eye(3)[i])[0] - field(d, p - e * np.eye(3)[i])[0] for i in range(3)])
    return g / np.linalg.norm(g)


def tube(path, r, sides=6, closed=False):
    path = np.asarray(path, float)
    n = len(path)
    t = np.gradient(path, axis=0)
    if closed:
        t = np.roll(path, -1, 0) - np.roll(path, 1, 0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    up = np.array([0.31, 0.22, 0.93])
    a = np.cross(t, up); a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(t, a)
    ang = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    v = (path[:, None] + r * (np.cos(ang)[None, :, None] * a[:, None] + np.sin(ang)[None, :, None] * b[:, None])).reshape(-1, 3)
    f = []
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for s in range(sides):
            q = (s + 1) % sides
            f += [[i * sides + s, j * sides + s, j * sides + q], [i * sides + s, j * sides + q, i * sides + q]]
    m = trimesh.Trimesh(v, f, process=False)
    if not closed:
        m = trimesh.util.concatenate([m])
    m.fix_normals()
    return m


def resample(path, step):
    path = np.asarray(path)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    u = np.arange(0, s[-1], step)
    return np.stack([np.interp(u, s, path[:, i]) for i in range(3)], 1)


def stitches(path, d, out=0.007, pitch=0.042, length=0.026, r=0.0062):
    p = resample(path, 0.007)
    w = int(round(pitch / 0.007)); l = int(round(length / 0.007))
    ms = []
    for i in range(0, len(p) - l, w):
        seg = p[i:i + l + 1].copy()
        for k in range(len(seg)):
            seg[k] += grad(d, seg[k]) * out
        ms.append(tube(seg, r, 5))
    return ms


def ring(y, d, thetas=np.linspace(0, 2 * np.pi, 160, endpoint=False), skip=None):
    out = []
    for th in thetas:
        u = np.array([np.sin(th), 0, np.cos(th)])
        p = cast(d, np.array([0, y, 0]) + u * 1.15, -u)
        if p is not None and not (skip and skip(p)):
            out.append(p)
    return np.array(out)


wristf = parts["wrist"]
topf, palmf = parts["top"], parts["palm"]
st = []
th = np.linspace(0, 2 * np.pi, 200)
for y, f in [(SEAM - 0.055, cuff_side), (SEAM - 0.085, cuff_side), (-1.375, cuff_side)]:
    st += stitches(ring(y, f, th), f)
# stiksel rond het palmpaneel
ang = np.linspace(0, 2 * np.pi, 240)
loop = []
for a in ang:
    c, s = np.cos(a), np.sin(a)
    k = (abs(c / 0.31) ** 5 + abs(s / 0.345) ** 5) ** (-1 / 5)
    p = cast(hand, [c * k - 0.02, -0.02 + s * k, -1.0 + 0.06], [0, 0, 1])
    if p is not None and field(thumb, p)[0] > 0.03:
        loop.append(p)
st += stitches(np.array(loop), hand)
# boog over de vingerkrul
arc = [cast(hand, [x, 0.50 + 0.10 * np.cos(x * 2.6), -0.94], [0, 0, 1]) for x in np.linspace(-0.5, 0.42, 120)]
st += stitches(np.array([p for p in arc if p is not None]), hand)
stitch = trimesh.util.concatenate(st)

# bies (piping) tussen hand en pols en langs de onderrand
pipe = [tube(ring(SEAM, smin(hand, cuff_side, 0.02)), 0.019, 8, True)]
piping = trimesh.util.concatenate(pipe)


# --- veters aan de palmzijde
def on_cuff(x, y, off):
    p = cast(cuff_side, [x, y, -0.94], [0, 0, 1])
    return p + np.array([0, 0, -off])


lace = []
rows = np.linspace(-1.32, -0.52, 8)
W = 0.115
for i in range(len(rows) - 1):
    for s in (-1, 1):
        a, b = (s * W, rows[i]), (-s * W, rows[i + 1])
        pts = [on_cuff(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t,
                       0.018 + (0.026 if s > 0 else 0.006) * np.sin(np.pi * t)) for t in np.linspace(0, 1, 14)]
        lace.append(tube(pts, 0.017, 7))
for y in (rows[0], rows[-1]):
    lace.append(tube([on_cuff(x, y, 0.02) for x in np.linspace(-W, W, 10)], 0.017, 7))
for s in (-1, 1):  # losse uiteinden
    t = np.linspace(0, 1, 26)
    pts = np.stack([s * (W + 0.10 * np.sin(t * 2.6)), -1.32 - 0.36 * t, -0.42 - 0.10 * np.sin(t * 3.0)], 1)
    lace.append(tube(pts, 0.017, 7))
laces = trimesh.util.concatenate(lace)
eye = []
for y in rows:
    for s in (-1, 1):
        c = on_cuff(s * W, y, 0.002)
        a = np.linspace(0, 2 * np.pi, 14, endpoint=False)
        eye.append(tube(np.stack([c[0] + 0.026 * np.cos(a), c[1] + 0.026 * np.sin(a), np.full(14, c[2])], 1), 0.007, 5, True))
placket_v, placket_f = [], []
xs, ys = np.linspace(-0.055, 0.055, 7), np.linspace(-1.36, -0.50, 30)
for y in ys:
    for x in xs:
        placket_v.append(on_cuff(x, y, 0.004))
for i in range(len(ys) - 1):
    for j in range(len(xs) - 1):
        a = i * len(xs) + j
        placket_f += [[a, a + len(xs), a + 1], [a + 1, a + len(xs), a + len(xs) + 1]]
placket = trimesh.Trimesh(placket_v, placket_f, process=False)
if placket.face_normals[:, 2].mean() > 0:
    placket.invert()


# --- drukzones: gebogen patches met nette UV's
def patch(d, centre, u, v, w, h, nu=40, nv=40, off=0.007):
    centre, u, v = map(lambda a: np.asarray(a, float), (centre, u, v))
    n = np.cross(u, v)
    pos, uv, f, nor = [], [], [], []
    for j in range(nv + 1):
        for i in range(nu + 1):
            s, t = i / nu - .5, j / nv - .5
            p = cast(d, centre + u * s * w + v * t * h + n * 0.9, -n)
            g = grad(d, p)
            pos.append(p + g * off); nor.append(g); uv.append([i / nu, j / nv])
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            f += [[a, a + 1, a + nu + 2], [a, a + nu + 2, a + nu + 1]]
    m = trimesh.Trimesh(pos, f, vertex_normals=nor, process=False)
    m.visual = trimesh.visual.TextureVisuals(uv=np.array(uv))
    return m


scene = trimesh.Scene()
budget = dict(top=15000, palm=5000, thumb=6000, wrist=7000, cuff=4000, lining=2500, strap=4000, core=2500)
for name, d in parts.items():
    m = mesh_of(d, budget[name])
    n = normals_from_field(m, d)
    m = trimesh.Trimesh(m.vertices, m.faces, vertex_normals=n, process=False)
    scene.add_geometry(m, node_name=name, geom_name=name)
for name, m in dict(stitch=stitch, piping=piping, laces=laces, eyelets=trimesh.util.concatenate(eye), placket=placket).items():
    scene.add_geometry(m, node_name=name, geom_name=name)

n = lambda *a: np.array(a, float) / np.linalg.norm(a)
scene.add_geometry(patch(hand + wr, (0, 0.36, 0), n(1, 0, 0), n(0, 1, 0), 0.92, 0.92), node_name="zone_hand", geom_name="zone_hand")
scene.add_geometry(patch(cuff_side, (0, -0.93, 0), n(1, 0, 0), n(0, 1, 0), 0.74, 0.74), node_name="zone_wrist", geom_name="zone_wrist")
tn = n(0.86, 0.0, 0.51)
tu = np.cross([0, 1, 0], tn)
scene.add_geometry(patch(thumb, (0.70, 0.40, -0.18), tu, n(0, 1, 0), 0.25, 0.25, 20, 20), node_name="zone_thumb", geom_name="zone_thumb")

for z in ('hand','wrist','thumb'):
    g = scene.geometry['zone_' + z]; print(z, g.bounds.round(2).tolist(), g.face_normals.mean(0).round(2))
out = sys.argv[1] if len(sys.argv) > 1 else "glove-demo.glb"
scene.export(out, include_normals=True)
import os
print(out, os.path.getsize(out) // 1024, "kB", {k: len(g.faces) for k, g in scene.geometry.items()})
