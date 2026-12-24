"""Heavy-weapon slams v5 (2026-10-04), blocked by hand from the user's stick GIF (ref/slam_ref.py, U26), one version per heavy
weapon: Warhammer, HeavyAxe, Greatsword (the author's weapon models).

User notes on v4 (the ratings board, 5/10 each, "all the notes can be applied to all of the animations"):
  "less shaking on the overhead slams, make the slams come in faster and harder. small hang times"
  "sword needs to come down faster, and heavier. have a bit more outwards extension"
  "slam needs to come in faster and have a tiny bit of hangtime before the slam"
  "make the spin into the air faster, and before the slam have a slight hang time. make the slam down come in fast"
  "Slam needs to have more impact and come in faster, more range from the arms on that hammer as well"

What v5 changes (vs slam1 = v4):
  * GRIP: the weapon is angled `pitch` deg down from the fist (Tool.Grip) instead of square to the forearm. With a square grip
    the arms had to hang straight down (arm -90 deg, hands behind the hips) to put the head on the floor = no reach. Now the
    arms reach forward-down at contact (hammer ~-60, sword ~-50) and go up past vertical on the wind-up = more range.
  * Slam = tiny hang at the top (6 f, slow drift = "load"), then an ease-in strike (one key per frame, u**k: torso leads,
    arms whip last) that is still accelerating when the weapon meets the floor; hammer top -> contact ~11 f (v4 24 f).
  * Jump: faster dip + takeoff, the turn mostly done on the way up, 6 f hang at the apex with the weapon cocked, then the
    body drops and the weapon comes down with it: both feet land ~3 f before the weapon hits.
  * Less shake: every channel settles one way after contact (v4 rolled -6 -> +7 and twisted back and forth); the hold
    keeps the arm key fixed (the floor pin does the rest); the rear leg kick is one arc that comes down onto the guard spot.

R6 weapon model (Roblox Tool, RightGrip C0 = (0,-1,0)*Angles(-90,0,0)): the grip is the bottom of the right arm; the weapon
points along Rz(GRIP_ROLL)*Rx(-pitch)*(0,0,-1) in the arm frame. GRIP_ROLL = HOLD inward, so with tw = 0 the weapon lies in
the torso's sagittal plane at elevation (swing - pitch). The left arm is solved onto the haft every frame; after impact the
weapon's lowest point is pinned on the floor until release.
"""
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (set here at import before 2026-10-12; see m1.FLAG_NAMES)
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.optimize import brentq
from scipy.spatial.transform import Rotation as Rot
import m1

FPS = 60
Ry = m1.Ry

# studs (1 stud = 0.28 m). Ld/Le = striking point from the right-hand grip along the haft (d) and the edge direction (e);
# gap = left hand down the haft; back/tip = haft ends; head = box (d0, d1, e0, e1, half side) for the floor check;
# pitch = grip angle (deg) from square-to-the-forearm toward in-line; top = weapon elevation at the top of the wind-up.
WEAPONS = {
    'Warhammer':  dict(Ld=3.38, Le=0.66, gap=0.62, gap_up=0.35, back=0.72, tip=3.95, head=(2.84, 3.95, -0.66, 0.66, 0.42), pitch=65, top=124, up=dict(oy=0.6, oz=-0.9, inw=38, ox=0.15),
                       time=dict(lift=1.0, hang=1.0, spin=1.0, strike=1.0, hold=1.0, rec=0.76), dA=(-0.19, 46), dB=(-0.17, 46)),
    'HeavyAxe':   dict(Ld=2.86, Le=1.21, gap=0.62, gap_up=0.35, back=0.72, tip=3.92, head=(1.88, 3.92, -0.29, 1.21, 0.14), pitch=65, top=124, up=dict(oy=0.6, oz=-0.9, inw=38, ox=0.15),
                       time=dict(lift=0.95, hang=1.0, spin=1.0, strike=0.92, hold=0.95, rec=0.73), dA=(-0.19, 46), dB=(-0.17, 46)),
    'Greatsword': dict(Ld=4.54, Le=0.0, gap=0.50, gap_up=0.35, back=0.65, tip=4.54, head=(0.86, 4.54, -0.30, 0.30, 0.05), pitch=72, top=116, up=dict(oy=0.6, oz=-0.9, inw=38, ox=0.15),
                       time=dict(lift=0.95, hang=1.0, spin=1.0, strike=0.85, hold=0.9, rec=0.7), dA=(-0.17, 44), dB=(-0.14, 44)),
}

# ---------------------------------------------------------------- weapon geometry
HOLD = dict(inw=38, ox=0.60, oz=0.20)   # two-handed hold: right hand brought in to the centre line
IMP_INW = 30                            # impact + floor hold: 8 deg less inward leans the weapon right (head visible from the in-game camera)
GRIP_ROLL = 38                          # = HOLD inward: cancels the inward hold so the weapon lies in the sagittal plane


def _rg(R, w):
    return R @ m1.Rz(GRIP_ROLL) @ m1.Rx(-WEAPONS[w]['pitch'])


def grip_axes(P, w):
    c, R = P['Right Arm']; Rg = _rg(R, w)
    return c + R @ np.array([0, -1.0, 0]), Rg @ np.array([0, 0, -1.0]), Rg @ np.array([0, -1.0, 0])


def strike_point(P, w):
    G, d, e = grip_axes(P, w); W = WEAPONS[w]
    return G + d * W['Ld'] + e * W['Le']


def weapon_points(P, w):
    """haft samples + head box corners (floor / drawing)"""
    G, d, e = grip_axes(P, w); W = WEAPONS[w]; s = np.cross(d, e)
    pts = [G + d * t for t in np.linspace(-W['back'], W['tip'], 12)]
    d0, d1, e0, e1, hs = W['head']
    pts += [G + d * a + e * b + s * c for a in (d0, d1) for b in (e0, e1) for c in (-hs, hs)]
    return np.array(pts)


# Tool placement (also the Roblox Tool.Grip): model axes (the weapon's own build coords, metres) -> right-arm frame.
# hammer/axe: haft along model +z (pommel at z 0), face/edge along model +x; greatsword: blade along model -z, edge +x,
# guard at z 0, handle z 0..0.28, pommel to 0.40 (v5: right hand just under the guard, left hand at the pommel end).
GRIP_Z = {'Warhammer': 0.20, 'HeavyAxe': 0.20, 'Greatsword': 0.22}           # model z of the right-hand grip (m): v5 hands at the end of the haft / pommel
M_MODEL = {'Warhammer': np.array([[0, -1, 0], [-1, 0, 0], [0, 0, -1.0]]).T, 'HeavyAxe': np.array([[0, -1, 0], [-1, 0, 0], [0, 0, -1.0]]).T,
           'Greatsword': np.array([[0, -1, 0], [1, 0, 0], [0, 0, 1.0]]).T}   # columns = images of model x, y, z in the arm frame
STUD = 1 / 0.28


def weapon_matrix(P, w):
    """4x4 Roblox-world placement of the weapon model (metres -> studs)"""
    c, R = P['Right Arm']; Rw = _rg(R, w) @ M_MODEL[w] * STUD
    G = c + R @ np.array([0, -1.0, 0])
    out = np.eye(4); out[:3, :3] = Rw; out[:3, 3] = G - Rw @ np.array([0, 0, GRIP_Z[w]]); return out


def tool_grip(w):
    """Roblox Tool.Grip (C1) so the Handle = Right Arm * C0 * Grip^-1 matches weapon_matrix, with C0 = (0,-1,0)*Angles(-90,0,0) and
    the Handle placed at the model origin, handle axes = model axes scaled to studs."""
    C0 = np.eye(4); C0[:3, :3] = m1.Rx(-90); C0[:3, 3] = [0, -1, 0]
    A = np.eye(4); A[:3, :3] = m1.Rz(GRIP_ROLL) @ m1.Rx(-WEAPONS[w]['pitch']) @ M_MODEL[w]
    A[:3, 3] = [0, -1, 0] - A[:3, :3] @ np.array([0, 0, GRIP_Z[w] * STUD])
    return np.linalg.inv(A) @ C0      # Grip = (C0^-1 * A)^-1


# ---------------------------------------------------------------- left hand on the haft (per-frame IK)
SH_L = np.array([-1.0, 0.5, 0]); V_L = np.array([-0.5, -1.5, 0]); L_ARM = np.linalg.norm(V_L)
LIFT_L, DET_MAX = 1.0, 1.4        # share of the overhead arm lift the left shoulder point follows; max reach detach (studs)


def _align(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); ax = np.cross(a, b); n = np.linalg.norm(ax)
    if n < 1e-9: return np.eye(3)
    return Rot.from_rotvec(ax / n * np.arctan2(n, float(a @ b))).as_matrix()


def overhead(P, w):
    """how far into the overhead hold a frame is (0..1), read back from the keyed arm lift (UP keys raise RA/LA oy)"""
    T, RT = P['Torso']; c0, Rk = P['Left Arm']
    lift = float((RT.T @ (c0 - T - Rk @ np.array([-0.5, -0.5, 0])))[1] - (m1.JOINT['LA'][1] + STANCE['RA'][4]))
    u = float(np.clip(lift / WEAPONS[w]['up']['oy'], 0, 1)); return u * u * (3 - 2 * u)


def left_hand(P, target):
    T, RT = P['Torso']; c0, Rk = P['Left Arm']
    lift = float((RT.T @ (c0 - T - Rk @ np.array([-0.5, -0.5, 0])))[1] - (m1.JOINT['LA'][1] + STANCE['RA'][4]))   # keyed arm lift (UP keys)
    P0 = T + RT @ (SH_L + np.array([0, LIFT_L * max(lift, 0.0), 0])); v = target - P0; dist = np.linalg.norm(v)
    det = float(np.clip(dist - L_ARM, -0.5, DET_MAX))   # v5: the tilted grip brings the haft (and the left hand) closer to the chest
    Pd = P0 + v / dist * det
    Rl = _align(Rk @ V_L, target - Pd) @ Rk
    P['Left Arm'] = (Pd + Rl @ np.array([-0.5, -0.5, 0]), Rl)
    return RT.T @ (Pd - T - RT @ SH_L)                   # detach from the socket in torso space (QA), lift included


# ---------------------------------------------------------------- contact pin (weapon rests on the floor after impact)
SH_R = np.array([1.0, 0.5, 0])


def rotate_right_arm(P, ang):
    T, RT = P['Torso']; c, R = P['Right Arm']
    piv = T + RT @ SH_R; Rq = Rot.from_rotvec(RT[:, 0] * np.radians(ang)).as_matrix()
    P['Right Arm'] = (piv + Rq @ (c - piv), Rq @ R)


def lowest(P, w): return weapon_points(P, w)[:, 1].min()


def pin_angle(P, w, guess=0.0, y=0.0):
    """arm rotation (about the shoulder, torso x axis) that puts the weapon's lowest point on the floor, nearest 'guess'"""
    def f(a):
        Q = dict(P); rotate_right_arm(Q, a); return lowest(Q, w) - y
    for lim in (4, 10, 25, 50):
        lo, hi = guess - lim, guess + lim
        if f(lo) * f(hi) <= 0: return brentq(f, lo, hi)
    return guess


# ---------------------------------------------------------------- keys
_ = None
STANCE = dict(T=[-25, 10, 2, 0, 0.05, 0], H=[20, -6], RA=[108, 30, 0, 0.35, -0.35, -0.40], LA=[70, 30, 0, 0.3, -0.4, -0.3],
              LF=[-0.6, 0, -0.8, -15], RF=[0.85, 0, 0.65, -45])     # v5: arms forward at chest height, weapon up-forward ~33 deg


def P_(ox=None, oz=None, inw=None, **kw):
    base = {g: list(v) for g, v in STANCE.items()}
    for g, v in kw.items():
        for i, x in enumerate(v):
            if x is not None: base[g][i] = x
    base['RA'][1], base['RA'][3], base['RA'][5] = HOLD['inw'] if inw is None else inw, HOLD['ox'] if ox is None else ox, HOLD['oz'] if oz is None else oz
    base['LA'] = [base['RA'][0], 38, 0, 0.6, base['RA'][4], 0.2]     # twist reference for the left-hand IK
    return m1.pose(**base)


def UP(w, k, RA):
    """arm overrides for the overhead keys: R6 arms raised straight up only reach the head top, so the two-handed grip lifts
    off the shoulders (oy) and slides toward the right shoulder (less inward) or the hands sit inside the head (critic r1)"""
    u = WEAPONS[w]['up']; ra = list(RA) + [None] * (6 - len(RA))
    ra[4] = STANCE['RA'][4] + k * u['oy']
    return dict(RA=ra, inw=HOLD['inw'] + k * (u['inw'] - HOLD['inw']), ox=HOLD['ox'] + k * (u['ox'] - HOLD['ox']), oz=HOLD['oz'] + k * (u['oz'] - HOLD['oz']))


def SW(w, elev, pitch):
    """right-arm swing that puts the weapon at world elevation 'elev' (deg above forward) for a torso pitched 'pitch' forward"""
    return elev + WEAPONS[w]['pitch'] + pitch


def floc(yaw, local, fyaw=0.0):
    """foot target that turns with the body (airborne tuck): local (x, y, z) about the torso centre"""
    x, y, z = Ry(yaw) @ np.array(local, float)
    return [x, y, z, yaw + fyaw]


def warp(bounds, scales):
    """piecewise-linear time map: base phase boundaries -> per-weapon phase lengths"""
    out = [bounds[0]]
    for (a, b), s in zip(zip(bounds, bounds[1:]), scales): out.append(out[-1] + (b - a) * s)
    return lambda f: int(round(np.interp(f, bounds, out)))


def solve_impact(pose, w, y=0.04):
    """right-arm swing at impact so the weapon's lowest point is at height y (first contact coming down from overhead)"""
    def f(sw):
        p = {g: list(v) for g, v in pose.items()}; p['RA'][0] = sw; m1._PCH.clear()
        P = m1.build([(0, p, 'lin')], N=0)[0]
        return lowest(P, w) - y
    p0 = pose['T'][1]; grid = np.arange(p0 + 110, p0 - 20, -2.0); vals = [f(g) for g in grid]
    for (g1, v1), (g2, v2) in zip(zip(grid, vals), zip(grid[1:], vals[1:])):
        if v1 > 0 >= v2: sw = brentq(f, g2, g1); break
    else: raise ValueError('weapon never reaches the floor')
    pose['RA'][0] = sw
    return sw


def blendp(a, b, u):
    return {g: [x + (y - x) * u for x, y in zip(a[g], b[g])] for g in a}


def path(knots):
    """smooth foot path through (frame, [x, y, z, yaw]) knots (PCHIP, no overshoot)"""
    xs = np.array([k[0] for k in knots], float); ys = np.array([k[1] for k in knots], float)
    f = PchipInterpolator(xs, ys, axis=0)
    return lambda t: [float(v) for v in f(np.clip(t, xs[0], xs[-1]))]


def strike_fill(K, f0, f1, powers, feet=None):
    """one key per frame between f0 (end of the hang) and f1 (impact key, aimed through the floor): u**k per channel, so the
    torso leads and the arms whip last, and the weapon is still accelerating when it meets the floor"""
    p0, p1 = dict(K)[f0], dict(K)[f1]
    out = []
    for f in range(f0 + 1, f1):
        u = (f - f0) / (f1 - f0); q = {}
        for g in p0:
            k = powers.get(g, 1.0); k = k if isinstance(k, (list, tuple)) else [k] * len(p0[g])
            q[g] = [a + (b - a) * u ** kk for a, b, kk in zip(p0[g], p1[g], k)]
        for g, pth in (feet or {}).items(): q[g] = pth(f)
        out.append((f, q))
    return out


def l2w(yaw, l): return floc(yaw, l[:3], l[3])


def w2l(yaw, w):
    x, y, z = Ry(-yaw) @ np.array(w[:3], float); return [float(x), float(y), float(z), float(w[3] - yaw)]


def resample(K):
    """PCHIP per group through the keys (same flat lead-in/out as m1.sample_smooth)"""
    xs = np.array([k[0] for k in K], float); out = {}
    for g in K[0][1]:
        ys = np.array([k[1][g] for k in K], float)
        out[g] = PchipInterpolator(np.r_[xs[0] - 6, xs, xs[-1] + 6], np.vstack([ys[:1], ys, ys[-1:]]), axis=0)
    return out


def bake_feet(K, tracks):
    """per-frame keys wherever a foot track is active: every channel resampled from K, the foot from its track.
    tracks: {g: [(frame, 'w'|'l', vec)]}; 'l' knots are torso-local (turn with the body), 'w' knots are world. All knots go to
    torso-local at the torso yaw of their frame, PCHIP there, back to world per frame: the airborne feet follow the spin on an
    arc instead of cutting the chord (v5 first pass: legs crossed 0.44 deep mid-spin)."""
    K = sorted(K, key=lambda k: k[0]); fn = resample(K); yaw = lambda f: float(fn['T'](f)[0])
    keyed = {f: p for f, p in K}; tr = {}
    for g, kn in tracks.items():
        xs = [k[0] for k in kn]
        for i in range(1, len(xs)): xs[i] = max(xs[i], xs[i - 1] + 1)      # the per-weapon time warp can round two knots onto one frame
        ls = [v if kind == 'l' else w2l(yaw(f), v) for f, (_k, kind, v) in zip(xs, kn)]
        tr[g] = (xs[0], xs[-1], PchipInterpolator(xs, np.array(ls, float), axis=0))
    fa = min(v[0] for v in tr.values()); fb = max(v[1] for v in tr.values())
    for f in range(int(fa), int(fb) + 1):
        q = {g: list(v) for g, v in keyed[f].items()} if f in keyed else {g: [float(x) for x in fn[g](f)] for g in fn}
        for g, (a, b, pp) in tr.items():
            if a <= f <= b: q[g] = l2w(yaw(f), [float(x) for x in pp(f)])
        keyed[f] = q
    return sorted(keyed.items())


# torso: yaw, pitch, roll, x, y (hips drop late, like a fall), z; arms whip last
POWERS = {'T': [1.5, 1.4, 1.0, 1.0, 2.0, 1.5], 'H': 1.5, 'RA': [1.9, 1, 1, 1, 1, 1], 'LA': [1.9, 1, 1, 1, 1, 1]}


def slam_keys(w):
    """standing overhead slam (ref A f0-5). Base frames (hammer): 0 guard | 18 top | 24 end of the hang | 35 impact key |
    39 follow-through | 43 hold end | 46 release | 66 guard"""
    W = WEAPONS[w]; tm = W['time']; dy, dp = W['dA']
    t = warp([0, 18, 24, 35, 46, 66], [tm['lift'], tm['hang'], tm['strike'], tm['hold'], tm['rec']])
    LFi, RFg = [-0.85, 0, -1.4, -10], [0.85, 0, 0.65, -45]          # lead foot under the impact; rear foot = guard spot
    top, ld = W['top'], W['top'] + 4
    imp = P_(oz=-0.15, inw=IMP_INW, T=[-30, dp, 4, 0, dy, -0.30], H=[-4, 14], RA=[_, _, 0, _, -0.10, _], LF=LFi, RF=[0.85, 0.12, 0.8, -58])   # body faces 5 deg right of the guard and the weapon leans right: the head lands where the in-game camera sees it
    solve_impact(imp, w, y=-0.45)                  # the keyed arc aims 0.45 through the floor: full speed at contact, the floor stops it (pin)
    a = imp['RA'][0]
    hold = lambda T, H, RF: P_(oz=-0.15, inw=IMP_INW, T=T, H=H, RA=[a, _, 0, _, -0.10, _], LF=LFi, RF=RF)
    rec = lambda u: a + u * (STANCE['RA'][0] - a)      # recovery arm: one monotonic lift back to the guard (critic r1: release stop-start)
    K = [
        (0,  P_()),
        (8,  P_(T=[-45, 4, 3, 0, 0.03, 0.05], H=[30, -4], **dict(UP(w, 0.5, [SW(w, 85, 4)]), oz=-0.7))),   # hands rise in front of the face, not through it
        (18, P_(T=[-70, -10, 5, 0, 0.0, 0.12], H=[42, -2], **UP(w, 1, [SW(w, top, -10)]), LF=[-0.6, 0, -0.8, -30], RF=[0.85, 0, 0.65, -60])),
        (24, P_(T=[-74, -12, 5, 0, -0.02, 0.14], H=[44, -2], **UP(w, 1, [SW(w, ld, -12)]), LF=[-0.66, 0.62, -1.02, -25], RF=[0.85, 0, 0.65, -62])),   # the hang: drift 4 deg further ("load"), lead foot lifts
        (35, imp),
        (39, hold([-28, dp + 5, 3, 0, dy - 0.05, -0.32], [-2, 20], [0.85, 0.75, 1.75, -60])),   # follow-through: crunch + sink, rear leg at the top of its kick
        (43, hold([-27, dp + 3, 3, 0, dy - 0.03, -0.31], [0, 16], [0.85, 0.6, 1.5, -56])),
        (46, P_(inw=IMP_INW + 0.4 * (HOLD['inw'] - IMP_INW), T=[-27, dp - 4, 2, 0, dy + 0.03, -0.27], H=[4, 12], RA=[rec(0.25), _, 0, _, -0.15, _], LF=LFi, RF=[0.85, 0.42, 1.02, -50])),   # critic r1: was dp-10 / dy+0.08 (torso popped up 13 deg in 2-3 f)
        (50, P_(T=[-26.5, 28, 2, 0, -0.10, -0.15], H=[7, 4], RA=[rec(0.45)], LF=LFi, RF=RFg)),        # rear foot down on the guard spot
        (53, P_(T=[-26, 21, 2, 0, -0.05, -0.10], H=[11, 0], RA=[rec(0.62)], LF=[-0.66, 0.68, -1.06, -14], RF=RFg)),   # lead foot steps back (critic r2: lifts right after the rear foot plants)
        (58, P_(T=[-25.5, 15, 2, 0, 0.01, -0.04], H=[15, -4], RA=[rec(0.85)], RF=RFg)),
        (66, P_()),
    ]
    K = [(t(f), p) for f, p in K]
    f0, f1 = t(24), t(35); L = f1 - f0
    lf = path([(f0, K[3][1]['LF']), (f0 + 0.4 * L, [-0.8, 0.7, -1.3, -15]), (f0 + 0.62 * L, [LFi[0], 0.45, LFi[2], -10]),
               (f0 + 0.8 * L, LFi), (f1, LFi)])                  # lead foot travels high, arrives above its spot, then stamps before contact
    rf = path([(f0, K[3][1]['RF']), (f1 - 1, [0.85, 0, 0.65, -62]), (f1, imp['RF'])])
    K += strike_fill(K, f0, f1, POWERS, {'LF': lf, 'RF': rf})
    K.sort(key=lambda k: k[0])
    keys = [(f, p, 'lin') for f, p in K]
    beats = {'top': t(18), 'hang_end': f0, 'impact_key': f1, 'release': t(46)}
    return keys, f1, (f1, t(43)), beats


def jump_keys(w):
    """jumping spin slam (ref B f6-16). Base frames (hammer): 0 guard | 5 dip | 10 takeoff (knee up) | 24 apex | 30 end of
    the hang | 36 land | 40 impact key | 44 follow-through | 48 hold end | 51 release | 74 guard"""
    W = WEAPONS[w]; tm = W['time']; dy, dp = W['dB']
    t = warp([0, 10, 24, 30, 40, 51, 74], [1.0, tm['spin'], tm['hang'], tm['strike'], tm['hold'], tm['rec']])   # takeoff at one speed (a quicker dip pushed the spin past the cap)
    LFs, RFs = [-0.85, 0, -1.4, 340], [0.8, 0, 1.45, 305]       # the squat feet (Slam_Warhammer stance), yaw after the full turn
    top = W['top']
    imp = P_(oz=-0.15, inw=IMP_INW, T=[330, dp, 5, 0, dy, -0.22], H=[0, 16], RA=[_, _, 0, _, -0.10, _], LF=LFs, RF=RFs)
    solve_impact(imp, w, y=-0.45)
    a = imp['RA'][0]
    hold = lambda T, H: P_(oz=-0.15, inw=IMP_INW, T=T, H=H, RA=[a, _, 0, _, -0.10, _], LF=LFs, RF=RFs)
    rec = lambda u: a + u * (STANCE['RA'][0] - a)
    air = lambda T, H, el: P_(T=T, H=H, **UP(w, 1, [SW(w, el, T[1])]), LF=LFs, RF=RFs)      # feet come from the baked tracks below
    K = [
        (0,  P_()),
        (5,  P_(T=[-10, 12, 0, 0, -0.10, 0.03], H=[4, -8], **dict(UP(w, 0.4, [SW(w, 70, 12)]), oz=-0.7), LF=[-0.6, 0, -0.8, -15], RF=[0.85, 0, 0.65, -20])),   # dip, already turning into the spin; hands start up the right side
        (10, P_(T=[65, 3, -4, 0, 0.18, 0], H=[-30, -4], **UP(w, 1.0, [SW(w, 112, 3)]), LF=[-0.6, 0, -0.8, -15], RF=[0.85, 0, 0.65, 62])),      # knee up, turning on the ball of the right foot
        (15, air([148, 0, -6, 0, 0.46, 0], [-30, -2], top - 8)),
        (20, air([228, 3, -5, 0, 0.61, 0], [-22, 0], top - 3)),
        (24, air([280, 0, -3, 0, 0.65, 0], [-12, -2], top)),                                                                  # apex
        (30, air([296, -6, -2, 0, 0.61, 0.03], [-8, -2], top + 6)),                                                            # the hang: weapon cocks a little further
        (40, imp),
        (44, hold([332, dp + 5, 3, 0, dy - 0.05, -0.25], [2, 21])),
        (48, hold([333, dp + 3, 3, 0, dy - 0.03, -0.24], [3, 17])),
        (51, P_(inw=IMP_INW + 0.4 * (HOLD['inw'] - IMP_INW), T=[334, dp - 4, 2, 0, dy + 0.03, -0.2], H=[6, 12], RA=[rec(0.25), _, 0, _, -0.15, _], LF=LFs, RF=RFs)),
        (58, P_(T=[334.5, 24, 2, 0, -0.06, -0.08], H=[12, 2], RA=[rec(0.45)], LF=[LFs[0] + 0.12, 0.7, LFs[2] + 0.3, 342], RF=RFs)),
        (64, P_(T=[335, 18, 2, 0, 0.0, -0.04], H=[15, -2], RA=[rec(0.65)], LF=[-0.6, 0, -0.8, 345], RF=[0.84, 0.65, 1.0, 310])),
        (69, P_(T=[335, 14, 2, 0, 0.03, -0.02], H=[18, -4], RA=[rec(0.85)], LF=[-0.6, 0, -0.8, 345], RF=[0.85, 0, 0.65, 315])),
        (74, P_(T=[335, 10, 2, 0, 0.05, 0], LF=[-0.6, 0, -0.8, 345], RF=[0.85, 0, 0.65, 315])),   # guard after the full turn (foot yaw unwrapped)
    ]
    K = [(t(f), p) for f, p in K]
    f0, f1 = t(30), t(40); fl = t(36)
    y0 = dict(K)[f0]['T'][4]
    ty = PchipInterpolator([f0, f0 + 3, fl - 1, fl, f1], [y0, y0 - 0.16, 0.1, 0.02, imp['T'][4]])        # drop out of the hang (accelerating), touch down, sink
    K += strike_fill(K, f0, f1, POWERS)
    for f, q in K:
        if f0 < f < f1: q['T'][4] = float(ty(f))
    K.sort(key=lambda k: k[0])
    tracks = {   # airborne feet: torso-local knots ('l') turn with the body; world knots ('w') = ground contacts
        'LF': [(t(3), 'w', [-0.6, 0, -0.8, -15]), (t(6), 'w', [-0.63, 0.5, -0.86, -8]), (t(10), 'l', [-0.7, 1.25, -1.0, 0]),   # knee starts up during the dip
               (t(15), 'l', [-0.62, 1.6, -1.2, 0]),
               (t(26), 'w', [LFs[0] + 0.1, 1.0, LFs[2] + 0.35, 322]), (f0, 'w', [LFs[0] + 0.1, 1.0, LFs[2] + 0.35, 325]),   # legs swing round to the hang pose
               (fl - 2, 'w', [LFs[0], 0.55, LFs[2], 334]), (fl + 1, 'w', LFs)],                                             # over the second half of the spin
        'RF': [(t(10), 'w', [0.85, 0, 0.65, 62]), (t(11), 'l', [0.3, 0.12, 1.0, -5]), (t(13), 'l', [0.4, 0.35, 0.85, -8]),   # push-off foot leaves behind the right hip,
               (t(16), 'l', [0.55, 0.7, 0.3, -5]),                                       # stays on the right side
               (t(26), 'w', [RFs[0] - 0.05, 0.95, RFs[2] - 0.4, 292]), (f0, 'w', [RFs[0] - 0.05, 0.95, RFs[2] - 0.4, 295]), (fl - 3, 'w', [RFs[0], 0.55, RFs[2], 300]), (fl, 'w', RFs)]}
    K = bake_feet(K, tracks)
    keys = [(f, p, 'lin') for f, p in K]
    beats = {'knee_up': t(10), 'apex': t(24), 'hang_end': f0, 'land': fl, 'impact_key': f1, 'release': t(51)}
    return keys, f1, (f1, t(48)), beats


LAG = {'H': 2, 'Tch': {2: 4}}   # roll trails the twist by 4 f
CLIPS, IMPACT, PIN, BEATS = {}, {}, {}, {}
for _w in WEAPONS:
    for _nm, _fn in (('Slam', slam_keys), ('JumpSlam', jump_keys)):
        k, imp, pin, beats = _fn(_w); _n = f'{_nm}_{_w}'
        CLIPS[_n] = (k, LAG); m1._PCH.clear(); _raw = m1.build(k, LAG)
        imp = next(i for i in range(imp - 14, imp + 1) if lowest(_raw[i], _w) <= 0.0)   # contact frame
        IMPACT[_n] = imp; PIN[_n] = (imp, pin[1]); BEATS[_n] = dict(beats, impact=imp)


def weapon_of(name): return name.split('_', 1)[1]


def frames(name, report=None):
    keys, lag = CLIPS[name]; w = weapon_of(name); m1._PCH.clear()
    fr = m1.build(keys, lag)
    a, b = PIN[name]; REL = 9                            # on the floor from contact to the hold end 'b'; then the pin angle
    ang, ang_b = 0.0, 0.0                                # fades out over REL f, but never lets the weapon under the floor
    for i, P in enumerate(fr):                           # (v5 critic r1: the old blend-out dragged the weapon back)
        if a <= i <= b:
            ang = ang_b = pin_angle(P, w, ang); rotate_right_arm(P, ang)
        elif i > b and (i - b <= REL or lowest(P, w) < 0):
            u = min(1.0, (i - b) / REL); fade = ang_b * (1 - u * u * (3 - 2 * u))
            Q = dict(P); rotate_right_arm(Q, fade)
            if lowest(Q, w) < 0: ang = pin_angle(P, w, ang); rotate_right_arm(P, ang)
            else: rotate_right_arm(P, fade); ang = fade
        G, d, e = grip_axes(P, w)
        k = overhead(P, w)                               # 0 = normal grip (left hand at the pommel), 1 = left hand slid up above the right
        det = left_hand(P, G + d * (k * WEAPONS[w]['gap_up'] - (1 - k) * WEAPONS[w]['gap']))
        if report is not None: report.setdefault('left_detach', []).append(float(np.linalg.norm(det)))
    return fr


BODY_HALF = {'Torso': np.array([1.0, 1.0, 0.5]), 'Head': np.array([0.6, 0.5, 0.5]), 'Left Leg': np.array([0.5, 1.0, 0.5]), 'Right Leg': np.array([0.5, 1.0, 0.5])}


def weapon_in_body(P, w):
    """deepest point of the weapon (haft every 0.1 stud + head box) inside the torso, head or legs (studs; 0 = clear).
    v5 critic r1: the tilted grip ran the haft through the face on the wind-up and the pommel into the belly."""
    G, d, e = grip_axes(P, w); W = WEAPONS[w]; s = np.cross(d, e)
    pts = [G + d * t for t in np.arange(-W['back'], W['tip'] + 1e-6, 0.1)]
    d0, d1, e0, e1, hs = W['head']
    pts += [G + d * a + e * b + s * c for a in np.linspace(d0, d1, 4) for b in np.linspace(e0, e1, 3) for c in (-hs, 0, hs)]
    pts = np.array(pts); best = 0.0
    for part, h in BODY_HALF.items():
        c, R = P[part]; q = np.abs((pts - c) @ R); dep = (h - q).min(axis=1)
        best = max(best, float(dep.max()))
    return best


def weapon_floor(fr, name):
    w = weapon_of(name); imp = IMPACT[name]
    low = np.array([weapon_points(P, w)[:, 1].min() for P in fr])
    return {'lowest_before_impact': round(float(low[:imp - 1].min()), 3), 'lowest_overall': round(float(low.min()), 3),
            'strike_y_at_impact': round(float(strike_point(fr[imp], w)[1]), 3)}


if __name__ == '__main__':
    for nm in CLIPS:
        rep = {}; fr = frames(nm, rep)
        print(nm, len(fr), 'impact', IMPACT[nm], BEATS[nm], weapon_floor(fr, nm), 'detach max', round(max(rep['left_detach']), 2))
