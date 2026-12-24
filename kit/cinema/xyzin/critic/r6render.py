"""Cloud preview renderer for R6 clips (2026-10-07): a numpy z-buffer rasterizer of the R6 blocks + the greatsword, for
the ratings board previews when the user's Blender isn't reachable from the session. Same three views as bake.render: Cam34
(3/4 front-right), CamSide (orthographic, right side) and CamBack (the Roblox follow camera: 70 deg vertical FOV, 15 deg
down, 8 studs behind the head). Flat shaded, 2x supersampled, outlined, a stud grid on the baseplate and a soft contact
shadow.

    from r6render import render_clip
    render_clip(frames, weapon_fn, out_mp4, label)          # frames: m1/gsword frames (part -> (centre, R)), 60 fps

weapon_fn(P) -> (G, d, e) grip axes or None (slam2.grip_axes for the set's sword).
"""
import os
import subprocess
import tempfile

import numpy as np
from PIL import Image, ImageDraw, ImageFont

SIZE = {'Head': (2, 1, 1), 'Torso': (2, 2, 1), 'Left Arm': (1, 2, 1), 'Right Arm': (1, 2, 1), 'Left Leg': (1, 2, 1), 'Right Leg': (1, 2, 1)}
COL = {'Head': (245, 205, 48), 'Torso': (13, 105, 172), 'Left Arm': (245, 205, 48), 'Right Arm': (245, 205, 48),
       'Left Leg': (164, 189, 71), 'Right Leg': (164, 189, 71)}
STEEL, GOLD, GRIPC = (196, 202, 210), (190, 150, 70), (70, 52, 40)
GROUND, GRID, SKY_TOP, SKY_BOT = (118, 122, 130), (104, 108, 116), (176, 196, 222), (214, 224, 236)
LIGHT = np.array([-0.45, 0.8, 0.4]); LIGHT /= np.linalg.norm(LIGHT)
CUBE = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float) / 2
QUADS = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]       # -x, +x, -y, +y, -z, +z


def box(c, R, size, col, pid):
    """12 triangles of an oriented box: list of (3x3 world verts, colour, part id)"""
    V = c + (CUBE * np.asarray(size, float)) @ R.T
    out = []
    for q in QUADS:
        a, b, c_, d = V[list(q)]
        out += [(np.array([a, b, c_]), col, pid), (np.array([a, c_, d]), col, pid)]
    return out


def sword_tris(G, d, e, pid=9):
    """greatsword from its grip axes: pommel, wrapped handle, crossguard, a blade that tapers to the point (gs_review.sword_local
    dimensions: pommel to -0.65, handle to 0.79, guard 0.79-1.14 +-0.75 wide, blade to 4.54)"""
    s = np.cross(d, e); R = np.column_stack([e, s, d])                  # local x = across, y = flat normal, z = along
    def b(t0, t1, w, h, col):
        return box(G + d * (t0 + t1) / 2, R, (w, h, t1 - t0), col, pid)
    tr = b(-0.65, -0.5, 0.3, 0.3, GOLD) + b(-0.5, 0.79, 0.18, 0.18, GRIPC) + b(0.79, 1.14, 1.5, 0.2, GOLD)
    tr += b(1.14, 3.7, 0.56, 0.08, STEEL)
    # tapered point: a flat pyramid from the blade end to the tip
    t0, t1, w, h = 3.7, 4.54, 0.28, 0.04
    base = [G + d * t0 + e * x + s * y for x, y in ((-w, -h), (w, -h), (w, h), (-w, h))]
    tip = G + d * t1
    for i in range(4):
        tr.append((np.array([base[i], base[(i + 1) % 4], tip]), STEEL, pid))
    return tr


class Cam:
    def __init__(self, eye, target, fov=None, ortho=None, W=640, H=640):
        self.eye = np.asarray(eye, float); f = np.asarray(target, float) - self.eye; f /= np.linalg.norm(f)
        r = np.cross(f, [0, 1.0, 0]); r /= np.linalg.norm(r); u = np.cross(r, f)
        self.R = np.stack([r, u, -f]); self.fov, self.ortho, self.W, self.H = fov, ortho, W, H

    def project(self, X):
        C = (X - self.eye) @ self.R.T                      # camera space, looking down -z
        if self.ortho:
            k = self.H / self.ortho
            return np.stack([self.W / 2 + C[..., 0] * k, self.H / 2 - C[..., 1] * k, -C[..., 2]], -1)
        k = self.H / 2 / np.tan(np.radians(self.fov) / 2); z = -C[..., 2]
        return np.stack([self.W / 2 + C[..., 0] * k / z, self.H / 2 - C[..., 1] * k / z, z], -1)


_BG = {}


def raster(tris, cam, ss=2):
    """z-buffer render -> RGB uint8 (H, W). Triangles in world space."""
    W, H = cam.W * ss, cam.H * ss
    sc = Cam.__new__(Cam); sc.__dict__.update(cam.__dict__); sc.W, sc.H = W, H
    key = (tuple(sc.eye.round(6)), tuple(sc.R.ravel().round(6)), sc.fov, sc.ortho, W, H)
    if key not in _BG:                                  # sky gradient and ground plane: fixed per camera, cached (60 % of a frame)
        img = np.zeros((H, W, 3), float); zb = np.full((H, W), np.inf)
        yy = np.linspace(0, 1, H)[:, None, None]
        img[:] = np.array(SKY_TOP) * (1 - yy) + np.array(SKY_BOT) * yy
        _ground(img, zb, sc)
        if len(_BG) > 16: _BG.clear()
        _BG[key] = (img, zb)
    img, zb = _BG[key][0].copy(), _BG[key][1].copy(); idb = np.full((H, W), -1, int)
    for k, (V, col, pid) in enumerate(tris):
        P = sc.project(V)
        if (P[:, 2] <= 0.05).any(): continue
        n = np.cross(V[1] - V[0], V[2] - V[0]); nn = np.linalg.norm(n)
        if nn < 1e-9: continue
        n /= nn
        view = sc.eye - V.mean(0) if not sc.ortho else -sc.R[2] * -1
        if n @ (view if not sc.ortho else sc.R[2]) < 0: n = -n            # two-sided
        shade = 0.6 + 0.4 * max(0.0, float(n @ LIGHT)) + 0.06 * max(0.0, float(n @ np.array([0, 1.0, 0])))
        c = np.clip(np.array(col, float) * shade, 0, 255)
        x0, x1 = int(max(0, np.floor(P[:, 0].min()))), int(min(W - 1, np.ceil(P[:, 0].max())))
        y0, y1 = int(max(0, np.floor(P[:, 1].min()))), int(min(H - 1, np.ceil(P[:, 1].max())))
        if x0 > x1 or y0 > y1: continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        (ax, ay, az), (bx, by, bz), (cx, cy, cz) = P
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-12: continue
        w0 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / den
        w1 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / den
        w2 = 1 - w0 - w1
        m = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6)
        if not m.any(): continue
        if sc.ortho: z = w0 * az + w1 * bz + w2 * cz
        else: z = 1.0 / (w0 / az + w1 / bz + w2 / cz)
        sub = zb[y0:y1 + 1, x0:x1 + 1]; upd = m & (z < sub)
        sub[upd] = z[upd]
        img[y0:y1 + 1, x0:x1 + 1][upd] = c
        idb[y0:y1 + 1, x0:x1 + 1][upd] = k // 2 if pid != 9 else 10000 + k // 2     # quad id (2 tris per face)
    # outlines: where the face id changes between neighbours on the character (not the ground)
    e = np.zeros((H, W), bool)
    for dy, dx in ((0, 1), (1, 0)):
        a = idb[:H - dy, :W - dx]; b = idb[dy:, dx:]
        diff = (a != b) & ((a >= 0) | (b >= 0))
        e[:H - dy, :W - dx] |= diff; e[dy:, dx:] |= diff
    img[e] *= 0.45
    out = img.reshape(cam.H, ss, cam.W, ss, 3).mean((1, 3))
    return np.clip(out, 0, 255).astype(np.uint8)


def _ground(img, zb, cam, size=40.0):
    """baseplate y = 0 with a 2-stud grid, per pixel (ray-plane)"""
    H, W = zb.shape
    xs, ys = np.meshgrid(np.arange(W) + 0.5, np.arange(H) + 0.5)
    if cam.ortho:
        k = H / cam.ortho
        cx, cy = (xs - W / 2) / k, -(ys - H / 2) / k
        o = cam.eye[None, None] + cx[..., None] * cam.R[0] + cy[..., None] * cam.R[1]
        dvec = np.broadcast_to(-cam.R[2], o.shape)
    else:
        k = H / 2 / np.tan(np.radians(cam.fov) / 2)
        dirs = ((xs - W / 2) / k)[..., None] * cam.R[0] + (-(ys - H / 2) / k)[..., None] * cam.R[1] - cam.R[2]
        o = np.broadcast_to(cam.eye, dirs.shape); dvec = dirs
    with np.errstate(divide='ignore', invalid='ignore'):
        t = -o[..., 1] / dvec[..., 1]
    hit = (t > 0) & np.isfinite(t)
    t = np.where(hit, t, 0.0)
    X = o + dvec * t[..., None]
    hit &= (np.abs(X[..., 0]) < size) & (np.abs(X[..., 2]) < size)
    gx = np.abs(((X[..., 0] + 1) % 2) - 1); gz = np.abs(((X[..., 2] + 1) % 2) - 1)
    line = (np.minimum(gx, gz) < 0.04)
    col = np.where(line[..., None], np.array(GRID, float), np.array(GROUND, float))
    img[hit] = col[hit]
    depth = t * (np.linalg.norm(dvec, axis=-1) if not cam.ortho else 1.0)
    if not cam.ortho:
        depth = ((X - cam.eye) @ -cam.R[2])
    zb[hit] = depth[hit]


def shadow_tris(P):
    """a flat dark quad under each leg block (soft contact shadow), lifted a hair above the floor"""
    out = []
    for leg in ('Left Leg', 'Right Leg'):
        c, R = P[leg]; foot = c + R @ np.array([0, -1.0, 0])
        h = max(0.0, foot[1]); k = max(0.35, 1 - h / 2.5)
        cx, cz = foot[0], foot[2]; w = 0.65 * (1 + h * 0.3)
        V = np.array([[cx - w, 0.01, cz - w], [cx + w, 0.01, cz - w], [cx + w, 0.01, cz + w], [cx - w, 0.01, cz + w]])
        sh = tuple(int(g * (1 - 0.28 * k)) for g in GROUND)
        out += [(V[[0, 1, 2]], sh, 8), (V[[0, 2, 3]], sh, 8)]
    return out


def frame_tris(P, weapon=None):
    tr = []
    for k, (part, sz) in enumerate(SIZE.items()):
        if part in P: tr += box(P[part][0], P[part][1], sz, COL[part], k)
    if weapon is not None:
        G, d, e = weapon; tr += sword_tris(np.asarray(G), np.asarray(d), np.asarray(e))
    return tr


def cameras(root=(0.0, 0.0), W=640, H=640, head_y=4.5):
    x, z = root
    c34 = Cam([x + 9.5, 5.2, z - 9.5], [x + 0.2, 2.4, z - 0.6], fov=38, W=W, H=H)
    cside = Cam([x + 20, 4.6, z - 1.0], [x, 2.9, z - 1.0], ortho=9.5, W=W, H=H)
    a = np.radians(15)
    cback = Cam([x, head_y + 8 * np.sin(a), z + 8 * np.cos(a)], [x, head_y, z], fov=70, W=W, H=H)
    return {'3/4 view': c34, 'side view': cside, 'back view (in game)': cback}


def _font(sz):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'):
        if os.path.exists(p): return ImageFont.truetype(p, sz)
    return ImageFont.load_default()


def render_strip(P, weapon, labels=True, title='', sub='', W=640, H=640):
    """one composite frame: the three views side by side"""
    tr = shadow_tris(P) + frame_tris(P, weapon)
    cams = cameras(W=W, H=H)
    tiles = []
    for name, cam in cams.items():
        im = Image.fromarray(raster(tr, cam))
        if labels:
            d = ImageDraw.Draw(im); f = _font(18)
            d.rectangle([0, 0, 260, 28], fill=(20, 22, 28)); d.text((8, 4), name, fill=(240, 240, 240), font=f)
        tiles.append(im)
    out = Image.new('RGB', (W * 3, H)); [out.paste(t, (i * W, 0)) for i, t in enumerate(tiles)]
    if title or sub:
        d = ImageDraw.Draw(out); f = _font(20)
        d.rectangle([0, H - 34, W * 3, H], fill=(20, 22, 28))
        d.text((10, H - 30), title, fill=(255, 220, 90), font=f)
        if sub: d.text((W * 3 - 10 - d.textlength(sub, font=f), H - 30), sub, fill=(220, 225, 235), font=f)
    return out


def render_clip(frames, weapon_fn, out_mp4, title='', marks=None, halfspeed=True, loops=1, fps=60):
    """mp4 of the three views; one-shots play at normal speed then half speed (Dailies convention); marks = {frame: text}"""
    tmp = tempfile.mkdtemp(prefix='r6r_')
    n = len(frames); k = 0
    seq = [(i, '1x') for _ in range(loops) for i in range(n)]
    if halfspeed: seq += [(i, '0.5x') for i in range(n) for _ in range(2)]
    cache = {}; last = [None, None]
    for i, sp in seq:
        if i not in cache:
            P = frames[i]; w = weapon_fn(P) if weapon_fn else None
            sub = f'f{i:03d}'
            if marks:
                near = [t for f, t in marks.items() if 0 <= i - f < 8]
                if near: sub = near[0] + '   ' + sub
            cache[i] = (P, w, sub)
        P, w, sub = cache[i]
        if (i, sp) != last[0]: last[:] = [(i, sp), render_strip(P, w, title=f'{title}   {sp}', sub=sub)]   # half speed: each frame twice, rendered once
        last[1].save(os.path.join(tmp, f'{k:05d}.png')); k += 1
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(fps), '-i', os.path.join(tmp, '%05d.png'),
                    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', out_mp4], check=True)
    for f in os.listdir(tmp): os.remove(os.path.join(tmp, f))
    os.rmdir(tmp)
    return out_mp4


if __name__ == '__main__':
    import sys
    sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..', 'gen')]
    import gsword as G, slam2 as S
    fr = G.frames('GS_Idle')
    render_strip(fr[0], S.grip_axes(fr[0], G.W), title='GS_Idle f0').save(sys.argv[1] if len(sys.argv) > 1 else 'r6render_test.png')
