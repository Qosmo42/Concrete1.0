"""Parkour movement set (2026-10-12), base: registry, the athletic stance, an angle-leg builder for airborne poses, gates.

Asked (chat, 2026-10-12): "lets work on the animations, we need one for walk, sprint, wall jumps, sliding, wall cling, lifting
up from the wall cling" + picked extras: idle, crouch idle + crouch walk, jump + fall + land, slide exit. Choices: R6;
personality "Athletic / ready" (U31); kick-off wall jump; ledge climb + hang ("lifting up" = climbing up from the ledge
hang); WalkSpeed 10 with a brisk walk, SprintSpeed 20 with run v5 (authored 15, plays 1.33x); unarmed (no props).

Game: the place's movement LocalScript (StarterCharacterScripts.Movement) writes the character attribute MovementState
(None, Crouch, Slide, Cling, Hang, Mantle); the set's controller plays these clips from it. R6 collides with Torso + Head
only, so crouch / slide clips lower the hitbox by lowering those parts (no HipHeight trick).

Clip space: HumanoidRootPart at (0, 3, 0) facing -z, floor y = 0 (rbx_export / export_bl). Airborne clips (cling, hang,
wall jump, fall) put the wall / ledge where the movement script holds the root: wall face at z = -WALL_GAP, ledge top at
y = 3 + LEDGE_DROP (MovementConfig.LedgeHangDrop).

    import pk_base as B; fr = B.frames('PK_Idle'); B.gates('PK_Idle', fr)
"""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator

import m1
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags (README v19): the ones pk_base.frames() sets for every clip of this family

FPS = 60
PARTS = ('Torso', 'Head', 'Right Arm', 'Left Arm', 'Right Leg', 'Left Leg')
WALL_GAP = 0.75          # movement script: root.Size.Z / 2 + 0.25 from the wall plane (R6 HRP depth 1)
LEDGE_DROP = 2.35        # root centre this far below the ledge top while hanging (arms reach up over the edge); MovementConfig

# ------------------------------------------------------------------ registry
CLIPS = {}               # name -> builder() returning world frames (60 fps)
ORDER, LOOPS = [], set()
NOTES, REFS, META = {}, {}, {}   # REFS[name] = [(ref id, warp [(ref_f, our_f)], window)]; META[name] = game numbers


def add(name, builder, loop=False, note='', refs=None, **meta):
    CLIPS[name] = builder; ORDER.append(name)
    if loop: LOOPS.add(name)
    NOTES[name] = note; REFS[name] = refs or []; META[name] = dict(meta, loop=loop)


_CACHE = {}


def frames(name):
    """world frames of a clip, built under the house sole flags (U30 / U33: planted soles flat, fore-aft lean eased)"""
    if name not in _CACHE:
        old = m1.SOLE_FLAT, m1.SOLE_D, m1.SOLE_SIDE_D, m1.SMOOTH, m1.NO_INTRUDE
        m1.SOLE_FLAT, m1.SOLE_D, m1.SOLE_SIDE_D, m1.SMOOTH, m1.NO_INTRUDE = True, 7.0, 0.0, True, True
        try:
            m1._PCH.clear(); _CACHE[name] = CLIPS[name](); m1._PCH.clear()
        finally:
            m1.SOLE_FLAT, m1.SOLE_D, m1.SOLE_SIDE_D, m1.SMOOTH, m1.NO_INTRUDE = old
    return [dict(P) for P in _CACHE[name]]


def clear(): _CACHE.clear()


# ------------------------------------------------------------------ the athletic / ready stance (U31, U32, U30)
# weight forward on the balls of the feet but the torso upright-ish (U32: stances ~5 deg), a slight blade (lead left foot),
# arms loose and a little forward and out, chin level. m1 groups: T [yaw, pitch, roll, x, y, z], H [yaw, pitch(+ = chin up)],
# arms [swing, inward, twist, ox(+ in), oy, oz], feet world [x, y, z, yaw].
STANCE = {'T': [-6.0, 6.0, 0.0, 0.0, -0.04, 0.0],
          'H': [5.0, -3.0],
          'RA': [14.0, -9.0, 0.0, -0.05, -0.06, -0.05],
          'LA': [10.0, -11.0, 0.0, -0.05, -0.05, 0.0],
          'LF': [-0.52, 0.0, -0.32, 6.0],
          'RF': [0.50, 0.0, 0.30, -10.0]}


def stance(**over):
    p = {g: list(v) for g, v in STANCE.items()}
    for g, v in over.items():
        for i, x in enumerate(v):
            if x is not None: p[g][i] = x
    return p


def addp(p, **delta):
    """a pose with deltas added per group (None = keep)"""
    q = {g: list(v) for g, v in p.items()}
    for g, v in delta.items():
        for i, x in enumerate(v):
            if x is not None: q[g][i] += x
    return q


def socket(T, side):
    """world hip socket for an m1 torso row"""
    RT = m1.Ry(T[0]) @ m1.Rx(-T[1]) @ m1.Rz(T[2]); s = 1 if side == 'R' else -1
    return np.array([T[3], 3 + T[4], T[5]]) + RT @ np.array([s * 0.5, -1.0, 0])


def _leg_top_y(T, side, foot):
    """torso-local y of a planted leg's top centre as m1.build places it (aimed from the floor target at the socket, then
    lifted until its lowest corner is on the floor); -1 = exactly on the torso's bottom face"""
    RT = m1.Ry(T[0]) @ m1.Rx(-T[1]) @ m1.Rz(T[2]); Tc = np.array([T[3], 3 + T[4], T[5]])
    f = np.array(foot[:3], float); up = socket(T, side) - f; up /= np.linalg.norm(up)
    ax = np.cross([0, 1.0, 0], up); n = np.linalg.norm(ax)
    Ral = np.eye(3) if n < 1e-9 else m1.Rot.from_rotvec(ax / n * np.arccos(np.clip(up[1], -1, 1))).as_matrix()
    R = Ral @ m1.Ry(foot[3]); c = f + up
    c = c + np.array([0, max(0.0, -float((CORN @ R.T + c)[:, 1].min())), 0])
    return float((RT.T @ (c + up - Tc))[1])


def place_foot(T, side, fwd, lat=0.0, yaw=0.0, tol=0.0):
    """the most upright floor foot target, in the horizontal direction (lat, fwd) of the torso's yaw frame from the hip socket
    (fwd + = ahead, lat + = outward), whose leg top stays out of the torso (rigid R6 leg: a lower hip pushes it in, U8)"""
    sk = socket(T, side); s = 1 if side == 'R' else -1
    d = m1.Ry(T[0]) @ np.array([s * lat, 0, -fwd]); d /= np.linalg.norm(d)
    foot = lambda r: [float(sk[0] + d[0] * r), 0.0, float(sk[2] + d[2] * r), yaw]
    lo, hi = 0.0, 2.0
    for _ in range(30):
        mid = (lo + hi) / 2
        if _leg_top_y(T, side, foot(mid)) <= -1.0 + tol: hi = mid
        else: lo = mid
    return foot(hi)


def floor_clamp(P, part):
    """lift a limb so its lowest corner is on / above the floor"""
    c, R = P[part]; low = float((CORN @ R.T + c)[:, 1].min())
    if low < 0: P[part] = (c + np.array([0, -low, 0]), R)


def mix(a, b, u):
    n = lambda g: max(len(a[g]), len(b[g]))
    return {g: [x * (1 - u) + y * u for x, y in zip(_pad(a[g], n(g)), _pad(b[g], n(g)))] for g in a}


# ------------------------------------------------------------------ angle-leg builder (airborne poses)
# groups: T [yaw, pitch(+fwd), roll(+ top to char left), x, y, z]; H [yaw, pitch(+ chin up), roll(+ top to char left)];
# RA / LA [swing(+fwd), inward, twist, ox(+ in), oy, oz] (m1's arm model); RL / LL [swing(+fwd, torso space), abd(+out),
# twist, ox(+ in), oy, oz] (leg pivots at its socket (s*0.5, -1, 0) + the detach, torso space)
AGROUPS = {'T': 6, 'H': 6, 'RA': 6, 'LA': 6, 'RL': 6, 'LL': 6}   # H [yaw, pitch, roll, neck slide x, y, z] (slide optional)


def _pad(v, n): v = list(v); return v + [0.0] * (n - len(v))


def leg_angles(p, side):
    """approximate angle-leg values for an m1 foot target (so an m1 pose can start an airborne clip)"""
    T = p['T']; RT = m1.Ry(T[0]) @ m1.Rx(-T[1]) @ m1.Rz(T[2]); s = 1 if side == 'R' else -1
    sock = np.array([T[3], 3 + T[4], T[5]]) + RT @ np.array([s * 0.5, -1, 0])
    f = np.array(p[side + 'F'][:3]); d = RT.T @ (f - sock); d /= np.linalg.norm(d)
    sw = np.degrees(np.arctan2(-d[2], -d[1])); ab = np.degrees(np.arcsin(np.clip(d[0] * s, -1, 1)))
    return [float(sw), float(ab), 0.0, 0.0, 0.0, 0.0]


def to_air(p):
    """an m1 pose (T, H(2), arms, feet) -> the angle-leg pose (feet -> leg swing / abduction)"""
    return {'T': list(p['T']), 'H': list(p['H'][:2]) + [p['H'][2] if len(p['H']) > 2 else 0.0], 'RA': list(p['RA']),
            'LA': list(p['LA']), 'RL': leg_angles(p, 'R'), 'LL': leg_angles(p, 'L')}


def apose(v):
    """one world frame from angle-leg values"""
    yaw, pitch, roll, x, y, z = v['T']
    RT = m1.Ry(yaw) @ m1.Rx(-pitch) @ m1.Rz(roll); T = np.array([x, 3 + y, z])
    P = {'Torso': (T, RT)}
    hy, hp, hr, hx, hyo, hz = _pad(v['H'], 6); RH = RT @ m1.Ry(hy) @ m1.Rx(hp) @ m1.Rz(hr)
    P['Head'] = (T + RT @ np.array([hx, 1.0 + hyo, hz]) + RH @ np.array([0, 0.5, 0]), RH)
    for g, s, nm in (('RA', 1, 'Right Arm'), ('LA', -1, 'Left Arm')):
        sw, inw, tw, ox, oy, oz = v[g]
        Rl = RT @ m1.Rx(sw) @ m1.Rz(-s * inw) @ m1.Ry(tw)
        P[nm] = (T + RT @ (np.array([s * 1.0, 0.5, 0]) + np.array([-s * ox, oy, oz])) + Rl @ np.array([s * 0.5, -0.5, 0]), Rl)
    for g, s, nm in (('RL', 1, 'Right Leg'), ('LL', -1, 'Left Leg')):
        sw, ab, tw, ox, oy, oz = v[g]
        Rl = RT @ m1.Rx(sw) @ m1.Rz(s * ab) @ m1.Ry(tw)
        hip = T + RT @ (np.array([s * 0.5, -1.0, 0]) + np.array([-s * ox, oy, oz]))
        P[nm] = (hip + Rl @ np.array([0, -1.0, 0]), Rl)
    return P


def from_frame(P):
    """exact inverse of apose(): a world frame (any builder's) -> angle-leg values, so a one-shot can start on a loop's frame"""
    from scipy.spatial.transform import Rotation as Rot
    T, RT = P['Torso']; y, x, z = Rot.from_matrix(RT).as_euler('YXZ', degrees=True)
    v = {'T': [y, -x, z, T[0], T[1] - 3, T[2]]}
    c, RH = P['Head']; hy, hp, hr = Rot.from_matrix(RT.T @ RH).as_euler('YXZ', degrees=True)
    ho = RT.T @ (c - T - RH @ np.array([0, 0.5, 0])) - np.array([0, 1.0, 0]); v['H'] = [hy, hp, hr, ho[0], ho[1], ho[2]]
    for g, s, nm in (('RA', 1, 'Right Arm'), ('LA', -1, 'Left Arm')):
        c, Rl = P[nm]; sw, b, tw = Rot.from_matrix(RT.T @ Rl).as_euler('XZY', degrees=True)
        off = RT.T @ (c - T - Rl @ np.array([s * 0.5, -0.5, 0])) - np.array([s * 1.0, 0.5, 0])
        v[g] = [sw, -s * b, tw, -s * off[0], off[1], off[2]]
    for g, s, nm in (('RL', 1, 'Right Leg'), ('LL', -1, 'Left Leg')):
        c, Rl = P[nm]; sw, b, tw = Rot.from_matrix(RT.T @ Rl).as_euler('XZY', degrees=True)
        off = RT.T @ (c - T - Rl @ np.array([0, -1.0, 0])) - np.array([s * 0.5, -1.0, 0])
        v[g] = [sw, s * b, tw, -s * off[0], off[1], off[2]]
    return v


def unwrap_keys(keys):
    """make each angle channel continuous across keys (no 360 jumps between keys from from_frame)"""
    out = [(keys[0][0], {g: list(v) for g, v in keys[0][1].items()})]
    ang = {'T': (0, 1, 2), 'H': (0, 1, 2), 'RA': (0, 1, 2), 'LA': (0, 1, 2), 'RL': (0, 1, 2), 'LL': (0, 1, 2)}
    for f, p in keys[1:]:
        q = {g: list(v) for g, v in p.items()}; prev = out[-1][1]
        for g, ix in ang.items():
            for i in ix: q[g][i] = prev[g][i] + ((q[g][i] - prev[g][i] + 180) % 360 - 180)
        out.append((f, q))
    return out


def sample(keys, n, loop=False, lag=None):
    """per-frame angle-leg values from keys [(frame, pose)]: loops = periodic cubic (last key at frame n == first), one-shots
    = PCHIP with flat lead-in / out (zero speed at both ends); lag {group: frames} delays a group (wrapped / clamped)"""
    lag = lag or {}; xs = np.array([k[0] for k in keys], float); out = []
    fn = {}
    for g, m in AGROUPS.items():
        ys = np.array([_pad(k[1][g], m) for k in keys], float)
        if loop:
            fn[g] = CubicSpline(xs, ys, axis=0, bc_type='periodic')
        else:
            fn[g] = PchipInterpolator(np.concatenate([[xs[0] - 6], xs, [xs[-1] + 6]]), np.concatenate([ys[:1], ys, ys[-1:]]), axis=0)
    for f in range(n + 1):
        v = {}
        for g in AGROUPS:
            l = lag.get(g, 0)
            if not loop: l *= float(np.clip(min(f - xs[0], xs[-1] - f) / 6.0, 0, 1))   # one-shots: ends land exactly on their keys
            t = f - l
            t = t % n if loop else min(max(t, xs[0]), xs[-1])
            v[g] = list(fn[g](t))
        out.append(v)
    return out


def aim(T, part, d):
    """(swing, abduction-or-inward) that points a limb along world direction d (unit-ish) for torso row T: legs return
    (swing, abd + out), arms (swing, inward + in), in the m1 / apose limb model"""
    RT = m1.Ry(T[0]) @ m1.Rx(-T[1]) @ m1.Rz(T[2]); l = RT.T @ (np.asarray(d, float) / np.linalg.norm(d))
    s = 1 if part in ('RL', 'RA') else -1
    sw = float(np.degrees(np.arctan2(-l[2], -l[1])))
    if part in ('RL', 'LL'): return sw, float(np.degrees(np.arcsin(np.clip(s * l[0], -1, 1))))
    return sw, float(np.degrees(np.arcsin(np.clip(-s * l[0], -1, 1))))


def _RT(T): return m1.Ry(T[0]) @ m1.Rx(-T[1]) @ m1.Rz(T[2])


def arm_to(T, side, target, twist=0.0, iters=4):
    """[swing, inward, twist, ox, oy, oz] putting the arm's hand end (bottom centre) exactly on a world point: aimed at it,
    the remaining gap taken by the detach (torso space). R6 arm: end = joint + R (s 0.5, -1.5, 0) from the shoulder joint"""
    s = 1 if side == 'R' else -1; RT = _RT(T); Tc = np.array([T[3], 3 + T[4], T[5]])
    J = Tc + RT @ np.array([s * 1.0, 0.5, 0]); tgt = np.asarray(target, float); d = tgt - J
    for _ in range(iters):
        sw, inw = aim(T, side + 'A', d)
        Rl = RT @ m1.Rx(sw) @ m1.Rz(-s * inw) @ m1.Ry(twist)
        d = tgt - J - Rl @ np.array([s * 0.5, -0.5, 0])            # the long axis from the arm's top centre to the target
    sw, inw = aim(T, side + 'A', d); Rl = RT @ m1.Rx(sw) @ m1.Rz(-s * inw) @ m1.Ry(twist)
    off = RT.T @ (tgt - (J + Rl @ np.array([s * 0.5, -1.5, 0])))
    return [sw, inw, twist, -s * off[0], off[1], off[2]]


def leg_to(T, side, target, twist=0.0, reach_only=True):
    """[swing, abd, twist, ox, oy, oz] aiming the leg from the hip socket at a world point. A target further than the 2-stud
    leg is reached by the detach (the leg slides off its socket toward it, U6); a nearer one is NOT forced (that would push
    the leg top into the torso, U8): the leg hangs from its socket pointing at it (reach_only=False forces it)"""
    s = 1 if side == 'R' else -1; RT = _RT(T); sk = socket(T, side); d = np.asarray(target, float) - sk
    sw, ab = aim(T, side + 'L', d); Rl = RT @ m1.Rx(sw) @ m1.Rz(s * ab) @ m1.Ry(twist)
    if reach_only and np.linalg.norm(d) < 2.0: return [sw, ab, twist, 0.0, 0.0, 0.0]
    off = RT.T @ (np.asarray(target, float) - (sk + Rl @ np.array([0, -2.0, 0])))
    return [sw, ab, twist, -s * off[0], off[1], off[2]]


def end_of(P, part):
    """bottom centre (hand / foot end) of a limb"""
    c, R = P[part]; return c + R @ np.array([0, -1.0, 0])


def box_pen(P, parts, centre, half):
    """deepest penetration of the given parts into an axis-aligned box (a wall / ledge block)"""
    return max(ct._pen(P[p][0], P[p][1], np.array(ct.SIZE[p]) / 2, np.asarray(centre, float), np.eye(3), np.asarray(half, float))
               for p in parts)


def floor_lift(fr, margin=0.0, parts=PARTS, smooth=2.0, ends=None):
    """raise whole frames so no part's lowest corner is under the floor (smoothed so the lift never pops; never below the
    need). ends = (a, b): frames 0..a and b..n are left exactly as built (they must match the clips they blend with)"""
    from scipy.ndimage import gaussian_filter1d, maximum_filter1d
    need = np.array([max(0.0, margin - min(float(corners(P, p)[:, 1].min()) for p in parts)) for P in fr])
    lift = np.maximum(gaussian_filter1d(maximum_filter1d(need, 5, mode='nearest'), smooth, mode='nearest'), need)
    if ends:
        a, b = ends; n = len(fr) - 1
        lift *= np.interp(np.arange(n + 1), [0, a, a + 4, b - 4, b, n], [0, 0, 1, 1, 0, 0])
        lift = np.maximum(lift, need)
    out = []
    for P, dy in zip(fr, lift):
        out.append({k: (c + np.array([0, dy, 0]), R) for k, (c, R) in P.items()})
    floor_lift.last = lift
    return out


def abuild(keys, n, loop=False, lag=None, post=None):
    """world frames from angle-leg keys; post(f, values) may edit the per-frame values before posing"""
    rows = sample(keys, n, loop, lag)
    fr = []
    for f, v in enumerate(rows):
        if post: post(f, v)
        fr.append(apose(v))
    if loop: fr[-1] = dict(fr[0])
    return fr


# ------------------------------------------------------------------ gates
import critic_tools as ct   # noqa: E402  (critic/ on the path)

CORN = np.array([[a, b, c] for a in (-.5, .5) for b in (-1, 1) for c in (-.5, .5)])


def corners(P, part):
    c, R = P[part]; h = np.array(ct.SIZE[part]) / 2
    return c + (np.array([[a, b, d] for a in (-1, 1) for b in (-1, 1) for d in (-1, 1)]) * h) @ R.T


def hitbox_top(fr):
    """highest point of the parts that collide on R6 (Torso, Head) over the clip: what has to fit under a ceiling"""
    return round(max(max(corners(P, 'Torso')[:, 1].max(), corners(P, 'Head')[:, 1].max()) for P in fr), 3)


def hitbox_low(fr):
    """lowest Torso / Head corner (a slide must keep them above the floor or physics pushes the character up)"""
    return round(min(min(corners(P, 'Torso')[:, 1].min(), corners(P, 'Head')[:, 1].min()) for P in fr), 3)


def gates(name, fr=None):
    import gs_review as RV
    fr = fr or frames(name)
    m, sp, _ = ct.metrics(fr)
    out = {k: m[k] for k in ('peak_deg_per_frame', 'jerk', 'planted_slide', 'lowest_corner') if k in m}
    out['clipping'] = ct.clipping(fr)
    H = {k: np.array(v) / 2 for k, v in ct.SIZE.items()}
    def pen(a, b):
        d = [ct._pen(P[a][0], P[a][1], H[a], P[b][0], P[b][1], H[b]) for P in fr]
        return round(float(max(d)), 2), int(np.argmax(d))
    out['arm_head'] = max(pen('Left Arm', 'Head'), pen('Right Arm', 'Head'))
    out['arm_leg'] = max(pen(x, y) for x in ('Left Arm', 'Right Arm') for y in ('Left Leg', 'Right Leg'))
    out['legs_cross'] = pen('Left Leg', 'Right Leg')
    out['sole'] = RV.sole(fr)
    out['hitbox_top'] = hitbox_top(fr); out['hitbox_low'] = hitbox_low(fr)
    if name in LOOPS:
        out['seam'] = round(max(float(np.abs(fr[0][p][0] - fr[-1][p][0]).max()) + float(np.abs(fr[0][p][1] - fr[-1][p][1]).max())
                                for p in PARTS), 5)
    pk = max(v[0] for v in out['peak_deg_per_frame'].values()); jk = max(v[0] for v in out['jerk'].values())
    out['summary'] = {'peak': round(pk, 1), 'jerk': round(jk, 1)}
    return out


def dist(A, B):
    """max difference of part centres and rotations between two poses"""
    return max(max(float(np.abs(A[p][0] - B[p][0]).max()), float(np.abs(A[p][1] - B[p][1]).max())) for p in PARTS)
