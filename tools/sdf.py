"""Hulpfuncties om originele demonstratiemodellen te bouwen uit afstandsvelden."""
import numpy as np, trimesh, fast_simplification
from skimage.measure import marching_cubes
from scipy.ndimage import map_coordinates
from scipy.interpolate import PchipInterpolator


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def curve(t, pts):
    xs = [p[0] for p in pts]
    return PchipInterpolator(xs, [p[1] for p in pts])(np.clip(t, xs[0], xs[-1])).astype(np.float32)


class Grid:
    def __init__(self, lo, hi, step):
        self.lo, self.step = np.array(lo, float), step
        self.X, self.Y, self.Z = np.meshgrid(*[np.arange(a, b, step, dtype=np.float32) for a, b in zip(lo, hi)], indexing="ij")

    def oval(self, cx, cz, rx, rz, n=2.4, X=None):
        X = self.X if X is None else X
        q = (np.abs((X - cx) / rx) ** n + np.abs((self.Z - cz) / rz) ** n) ** (1 / n)
        return (q - 1) * np.minimum(rx, rz)

    def capsule(self, a, b, ra, rb, flat=1.0):
        a, b = np.array(a, float), np.array(b, float)
        ba = b - a
        p = [self.X - a[0], self.Y - a[1], (self.Z - a[2])]
        t = np.clip((p[0] * ba[0] + p[1] * ba[1] + p[2] * ba[2]) / ba.dot(ba), 0, 1)
        d = np.sqrt((p[0] - ba[0] * t) ** 2 + (p[1] - ba[1] * t) ** 2 + ((p[2] - ba[2] * t) * flat) ** 2)
        return d - (ra + (rb - ra) * t), t

    def field(self, d, p):
        return map_coordinates(d, ((np.atleast_2d(p) - self.lo) / self.step).T, order=1, mode="nearest")

    def grad(self, d, p):
        e = self.step
        g = np.array([self.field(d, p + e * np.eye(3)[i])[0] - self.field(d, p - e * np.eye(3)[i])[0] for i in range(3)])
        return g / max(np.linalg.norm(g), 1e-6)

    def cast(self, d, o, u, far=4.0):
        o, u = np.asarray(o, float), np.asarray(u, float)
        ts = np.arange(0, far, self.step * 0.5)
        v = self.field(d, o + ts[:, None] * u)
        i = int(np.argmax(v < 0))
        if v[i] >= 0 or i == 0:
            return None
        return o + (ts[i - 1] + (ts[i] - ts[i - 1]) * v[i - 1] / (v[i - 1] - v[i])) * u

    def mesh(self, d, faces):
        v, f, _, _ = marching_cubes(d, 0.0, spacing=(self.step,) * 3)
        v, f = v + self.lo, f[:, ::-1]
        if len(f) > faces:
            v, f = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), 1 - faces / len(f), agg=3)
        m = trimesh.Trimesh(v, f, process=True)
        trimesh.smoothing.filter_taubin(m, lamb=0.5, nu=0.53, iterations=5)
        if m.volume < 0:
            m.invert()
        g = np.gradient(d, self.step)
        idx = ((m.vertices - self.lo) / self.step).T
        n = np.stack([map_coordinates(c, idx, order=1) for c in g], 1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        bad = (n * m.vertex_normals).sum(1) < 0.3
        n[bad] = m.vertex_normals[bad]
        return trimesh.Trimesh(m.vertices, m.faces, vertex_normals=n, process=False)

    def patch(self, d, c, n, w, h, nu=36, nv=36, off=0.012, reach=1.6):
        """gebogen drukzone; n is de kijkrichting naar buiten"""
        n = np.asarray(n, float) / np.linalg.norm(n)
        u = np.cross([0, 1, 0], n); u /= np.linalg.norm(u)
        v = np.cross(n, u)
        pos, nor, uv, f = [], [], [], []
        for j in range(nv + 1):
            for i in range(nu + 1):
                s, t = i / nu - .5, j / nv - .5
                base = np.asarray(c, float) + u * s * w + v * t * h
                p = self.cast(d, base + n * reach, -n)
                if p is None:
                    raise SystemExit(f"drukzone valt buiten het model bij {base}")
                g = self.grad(d, p)
                pos.append(p + n * off); nor.append(g); uv.append([i / nu, j / nv])
        for j in range(nv):
            for i in range(nu):
                a = j * (nu + 1) + i
                f += [[a, a + 1, a + nu + 2], [a, a + nu + 2, a + nu + 1]]
        m = trimesh.Trimesh(pos, f, vertex_normals=nor, process=False)
        m.visual = trimesh.visual.TextureVisuals(uv=np.array(uv))
        return m

    def ring(self, d, y, cx=0.0, cz=0.0, n=150, r=3.0):
        out = []
        for a in np.linspace(0, 2 * np.pi, n, endpoint=False):
            u = np.array([np.sin(a), 0, np.cos(a)])
            # van binnen naar buiten: zo raakt een been nooit het andere been
            ts = np.arange(0, r, self.step * 0.5)
            v = self.field(d, np.array([cx, y, cz]) + ts[:, None] * u)
            i = int(np.argmax(v > 0))
            if v[i] > 0 and i:
                out.append(np.array([cx, y, cz]) + u * (ts[i - 1] + (ts[i] - ts[i - 1]) * v[i - 1] / (v[i - 1] - v[i])))
        return np.array(out)

    def stitches(self, path, d, out=0.006, pitch=0.05, length=0.032, r=0.0055):
        path = np.asarray(path, float)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        ms = []
        for a in np.arange(0, s[-1] - length, pitch):
            q = np.linspace(a, a + length, 4)
            seg = np.stack([np.interp(q, s, path[:, k]) for k in range(3)], 1)
            ms.append(tube([p + self.grad(d, p) * out for p in seg], r, 4))
        return ms


def tube(path, r, sides=6, closed=False):
    path = np.asarray(path, float)
    n = len(path)
    t = np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0)
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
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
    m.fix_normals()
    return m


def export(parts, out):
    scene = trimesh.Scene()
    for k, m in parts.items():
        scene.add_geometry(m, node_name=k, geom_name=k)
    scene.export(out, include_normals=True)
    print(out, {k: len(m.faces) for k, m in parts.items()})
