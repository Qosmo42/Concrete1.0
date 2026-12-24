"""GS_Slash: R6 counterpart of the Mixamo 'Great Sword Slash' (ref 212 f at 60 fps, travels 7.0 studs forward), blocked by
eye from the reference (U26: nothing driven from the Mixamo joints), world space with the travel kept.

What the reference does (measured with ref/mixamo.py): a three-hit spinning combo that walks forward.
  r0-36    guard -> wind-up: chest turns right to -120 (hips -60), sword cocked back at shoulder height (blade 10 up,
           pointing back), left foot steps 0.8 forward.
  r36-60   HIT 1, forehand diagonal: the body unwinds left, the blade comes over the right shoulder (43 up, back-right) and
           cuts down across the front to the low left (-47, az +33); tip crosses chest height in front at r50.
  r60-96   follow-through: the body keeps turning left (chest +190, hips +116: back to the target), the right foot steps
           4 studs through, the trunk folds ~65 deg, the sword rises up the left side and overhead (73 up at r92).
  r96-114  HIT 2, horizontal backhand: unwinding right, the blade sweeps left -> right across the front (tip crosses
           the centre line at r105, chest height), on round behind; the left foot steps through.
  r114-148 the body keeps turning right (back to the target at r140), sword raised behind the head (58 up).
  r148-166 HIT 3, spinning horizontal: the turn carries on (a full turn overall), the blade circles round and crosses the
           front again at r158; the right foot steps.
  r166-211 follow-through to chest -425 (65 right), sword round the back and up (77 up at r196), down into the guard
           as the left foot steps up and the right foot squares (r201-207). Ends one full turn right, 7.03 studs on.

R6 version (236 f, impacts f54 / f116 / f174): same beats and the same six steps (here five: the last right step plants
straight on the guard spot), 7.0 studs, one full turn right; starts on aim(pose(), *GUARD_AIM) and ends on it translated (and
-360 in yaw), held 4 f so the lagged head/roll land on it.
  * Strikes: blocked blade arcs (STRIKES: waypoints read off the reference + a blocked arm each) splined through the
    waypoints, entering and leaving at the keyed blade's speed and direction (no stall or corner at a window edge), timed u**K
    into the impact and slowing after it, aim() solving the arm every frame. The ref blade turns up to 50 deg/f @30; the arcs
    are cut (hit 2 chambers back-left over the top, hit 3 drops from a near-vertical sword) and given 3-6 more frames so the arm
    stays <= 35 deg/f. Impacts pass at chest height (tip 3.3-3.9). m1 plays the roll 4 f late: every arm is re-expressed on
    the lagged torso so the blade stays on its arc.
  * Fixed grip (blade 100 deg from the arm): a blade straight ahead of the torso forces hanging arms (the hilt into the
    thighs), so at each impact the blade is 35-60 deg to the right of the torso (the torso leads on hit 1, lags on the
    backhands), the backhands cross the torso's front with the blade 30-35 up and the hands detached forward (<= ~1.0), and
    after hit 1 the blade drops low left while the body turns past it (ref -47; ours -24: the floor) with the arms forward.
  * Torso yaw between the ref chest and hips, nearer the hips while a foot passes: each planted foot must stay outside its hip
    socket in the torso frame or the leg blocks cross. Folds <= 32 deg (ref 70, U12), roll <= 12 (ref +-77: twisted chest).
  * Feet: planted spots chosen per phase, swings interpolated in torso space (they turn with the body), lifted vertically,
    capped by the socket radius and the floor clearance of the tilted block (ramped in over the lift: no snap). The back foot
    stays planted through each impact (U9). Contact solve: the torso rises only where a rigid leg would push into it (hips
    +0.1 through the coil and hit 1, ref -0.24: a 0.24 sink needs ~45 deg leg tilts, U8). Left hand on the hilt throughout.
    python3 critic/gs_review.py gs_slash GS_Slash ../gs        (PYTHONPATH=gen:ref:critic)
"""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.spatial.transform import Rotation as Rot

import m1
import slam2 as S
from gsword import *          # noqa: F401,F403
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G

_ = None
NAME = 'GS_Slash'
D = 7.0                                                    # travel (studs, forward)
ANCH = [(0, 0), (40, 40), (51, 54), (60, 66), (96, 102), (105, 116), (120, 132), (140, 152), (158, 174), (167, 187), (211, 231)]   # (ref f, our f)


def ours(rf):
    return int(round(np.interp(rf, [a for a, _ in ANCH], [b for _, b in ANCH])))


o = ours
IMPACTS = [ours(51), ours(105), ours(158)]                 # the tip crosses the centre line in front (ref r51 / r105 / r158)


def la_of(ra):
    """left-arm reference for the hilt IK: slam2 switches the left hand above the right one on the haft (overhead grip)
    from the keyed arm lift (oy); only arms really raised overhead (swing >= ~150) get it, or a lifted right arm held
    out to the side would send the left hand up the blade, beyond its reach"""
    w = float(np.clip((ra[0] - 140) / 25, 0, 1)); w = w * w * (3 - 2 * w)
    return [ra[0], 38, 0, 0.6, -0.35 + w * (ra[4] + 0.35), 0.2]


def k(f, T, H, RA, el, az, tag=''):
    q = aim(pose(T=T, H=H, RA=RA), el, az, tag=tag or f'f{f}')
    q['LA'] = la_of(q['RA'])
    return (f, q)


def _loc(P, t):
    """world point -> torso-local (about the torso centre's ground point, torso yaw frame); t = (yaw, x, z)"""
    return list(m1.Ry(-t[0]) @ (np.array(P, float) - [t[1], 0, t[2]]))


def _wld(L, t):
    return list(m1.Ry(t[0]) @ np.array(L, float) + [t[1], 0, t[2]])


def foot_fn(plan, tfn):
    """foot target per frame from a plan of ('plant', f0, f1, P) and ('swing', f0, f1, A, B, mids) phases. Swings are
    interpolated in torso-local space (they turn with the body: the torso spins 120-170 deg during some steps, and a
    world-space spline cuts behind the other leg), lifting and setting down in place over `up` f (default 3); mids = (u, dx, y, dz): local
    offset from the straight local line at fraction u (dx + = to the torso's right, dz + = back)."""
    segs = []
    for ph in plan:
        if ph[0] == 'plant':
            segs.append((ph[1], ph[2], (lambda P: (lambda f: list(P)))(ph[3])))
            continue
        _k, f0, f1, A, B, mids = ph[:6]; up = ph[6] if len(ph) > 6 else min(3, (f1 - f0) // 3)
        a0, a1 = _loc(A, tfn(f0)), _loc([A[0], 0.12, A[2]], tfn(f0 + up))
        b1, b0 = _loc([B[0], 0.10, B[2]], tfn(f1 - up)), _loc(B, tfn(f1))
        kn = [(f0, a0), (f0 + up, a1)]
        for u, dx, y, dz in mids:
            m = np.array(a1) + (np.array(b1) - np.array(a1)) * u
            kn.append((f0 + up + u * (f1 - f0 - 2 * up), [m[0] + dx, y, m[2] + dz]))
        kn += [(f1 - up, b1), (f1, b0)]
        fn = PchipInterpolator([k_[0] for k_ in kn], np.array([k_[1] for k_ in kn], float), axis=0)
        segs.append((f0, f1, (lambda fn: (lambda f: _wld(fn(f), tfn(f))))(fn)))
    def at(f):
        for f0, f1, g in segs:
            if f0 <= f <= f1: return g(f)
        return segs[-1][2](segs[-1][1])
    return at


Z = -D
L0, R0 = [GUARD['LF'][0], 0, GUARD['LF'][2]], [GUARD['RF'][0], 0, GUARD['RF'][2]]
L1, R2, L3 = [-0.9, 0, -1.5], [0.6, 0, -3.6], [0.75, 0, -5.0]
LE, RE = [L0[0], 0, L0[2] + Z], [R0[0], 0, R0[2] + Z]       # end = guard translated by the travel; the 4th step plants on RE
L_PLAN = [('plant', 0, o(12), L0), ('swing', o(12), o(35), L0, L1, [(0.5, -0.15, 0.3, 0)]), ('plant', o(35), o(105), L1),
          ('swing', o(105), o(130), L1, L3, [(0.2, 0.4, 0.3, 0), (0.45, 0.25, 0.3, 0), (0.75, -0.05, 0.3, 0)]), ('plant', o(130), o(159), L3),
          ('swing', o(159), o(197), L3, LE, [(0.06, -0.55, 0.25, 0), (0.4, -0.5, 0.3, 0), (0.72, -0.35, 0.3, 0)], 2), ('plant', o(197), o(211) + 4, LE)]
# ^ v2: the last swing passes 0.15 wider of the right leg (the guard's right spot is 0.25 nearer the centre line), and the
#   hips come 0.1-0.17 further left over it from r148 (the planted right leg no longer leans in under them)
R_PLAN = [('plant', 0, o(51), R0), ('swing', o(51), o(87), R0, R2, [(0.06, 0.4, 0.25, 0.1), (0.3, 0.3, 0.3, 0), (0.6, 0.1, 0.3, 0)], 1),
          ('plant', o(87), o(128), R2), ('swing', o(128), o(152), R2, RE, [(0.1, 0.5, 0.25, 0), (0.55, 0.3, 0.3, 0)], 2), ('plant', o(152), o(211) + 4, RE)]
_RFG = GUARD['RF'][3] - GUARD['T'][0]                     # the guard's right leg yaw off the torso's (v2: -12; v1 -22)
LEG_YAW = {'LF': lambda f: 0.0, 'RF': lambda f: float(np.interp(f, [0, o(12), o(30), o(180), o(203)], [_RFG, _RFG, -4, -4, _RFG]))}
CLEAR = 0.05                                               # swinging foot's lowest corner above the floor
R_SOCKET = 2.0                                            # a swinging foot stays this far from its hip socket (leg top out of the torso)


def socket(q, side):
    yaw, pitch, roll, x, y, z = q['T']
    return np.array([x, 3 + y, z]) + m1.Ry(yaw) @ m1.Rx(-pitch) @ m1.Rz(roll) @ np.array([0.5 * side, -1.0, 0])


def swing_cap(foot, s, yaw):
    """a lifted foot: lowered until it is R_SOCKET from its hip socket (R6 legs have no knee: a lifted foot under the hip
    would push the leg top into the torso), but kept high enough that the tilted block's lowest corner clears the floor
    by CLEAR (else the swinging leg would skate); where both can't hold, the contact solve raises the torso"""
    if foot[1] <= 0: return foot
    k = float(np.clip(foot[1] / 0.12, 0, 1)); k = k * k * (3 - 2 * k)    # toe-off / landing: the clearance ramps in with the lift
    h2 = (foot[0] - s[0]) ** 2 + (foot[2] - s[2]) ** 2
    y = foot[1] if h2 >= R_SOCKET ** 2 else min(foot[1], s[1] - np.sqrt(R_SOCKET ** 2 - h2))
    for _i in range(2):                                    # floor clearance of the tilted block (m1's planted lift w = 1 - y/0.4)
        up = s - np.array([foot[0], y, foot[2]]); up /= np.linalg.norm(up)
        ax = np.cross([0, 1.0, 0], up); sn = np.linalg.norm(ax)
        Ral = np.eye(3) if sn < 1e-8 else Rot.from_rotvec(ax / sn * np.arccos(np.clip(up[1], -1, 1))).as_matrix()
        R = Ral @ m1.Ry(yaw); dlt = 0.5 * (abs(R[1, 0]) + abs(R[1, 2]))
        ymin = CLEAR / (1 - dlt / 0.4) if dlt < 0.4 * (1 - CLEAR / 0.4) else dlt + CLEAR
        y = max(y, k * min(ymin, 0.6))
    return [foot[0], float(y), foot[2]]


def slash_keys():
    """blocked keys (ref frame in the comment). Torso yaw sits between the ref chest and hips, nearer the hips while a
    foot passes (planted feet must stay outside their hip socket in the torso frame or the leg blocks cross)."""
    K = [(0, aim(pose(), *GUARD_AIM, tag='s0')),
         k(o(10), [-16, 10, -3, 0.03, -0.06, -0.07], [15, 0], [55, 25, 0, 0.6, 0.05, -0.6], 19, -60),                 # r10 (v2: guard's arm detach)
         k(o(20), [-62, 6, -6, 0.08, -0.05, -0.25], [40, 6], [70, -11, 0, 0.45, -0.2, -0.4], 19, -162),               # r20
         k(o(32), [-100, 9, -6, 0.1, -0.08, -0.52], [56, 9], [100, -10, 0, 0.3, -0.1, -0.4], 12, -210),               # r32 wind-up
         k(o(40), [-70, 3, -2, 0.07, -0.2, -0.77], [37, 1], [125, 5, 0, 0.3, 0.05, -0.45], 14, -165),                 # r40 hips lead
         k(o(46), [-25, 6, 8, 0.07, -0.26, -0.88], [2, -6], [105, 5, 0, 0.35, -0.05, -0.5], 43, -107),                # r46 over the shoulder
         k(o(51), [13, 18, 7, 0.09, -0.28, -0.98], [-5, 8], [60, 40, 0, 0.35, 0.0, -0.65], 16, -20),                  # r51 HIT 1
         k(o(57), [46, 20, 6, 0.12, -0.25, -1.2], [-4, 10], [70, 50, 0, 0.3, -0.1, -0.6], -10, 6),                    # r57 end of the cut
         k(o(60), [58, 22, 4, 0.15, -0.22, -1.38], [-13, 16], [75, 48, 0, 0.3, -0.1, -0.6], -20, 12),                 # r60 blade low left,
         k(o(66), [74, 25, -2, 0.15, -0.18, -1.75], [-32, 22], [80, 45, 0, 0.3, -0.1, -0.55], -24, 20),               # r66 the body turns
         k(o(72), [90, 27, -6, 0.14, -0.15, -2.0], [-46, 27], [85, 42, 0, 0.35, -0.1, -0.5], -16, 32),                # r72 past it
         k(o(78), [104, 30, -8, 0.15, -0.22, -2.35], [-45, 30], [85, 42, 0, 0.42, -0.1, -0.45], 0, 52),               # r78
         k(o(84), [113, 30, -10, 0.15, -0.3, -2.6], [-43, 28], [85, 48, 0, 0.45, -0.05, -0.4], 22, 76),               # r84 back to the target
         k(o(92), [110, 28, -10, 0.16, -0.4, -2.95], [-38, 28], [95, 10, 0, 0.45, 0.0, -0.4], 73, 190),               # r92 sword overhead
         k(o(96), [85, 24, 0, -0.05, -0.42, -3.04], [-40, 14], [70, 20, 0, 0.6, -0.05, -0.45], 39, 185),               # r96
         k(o(100), [56, 14, 6, -0.3, -0.4, -3.14], [-23, 0], [55, 10, 0, 0.6, 0.0, -0.55], 28, 130),                   # r100
         k(o(105), [28, 16, 6, -0.3, -0.35, -3.32], [-3, 1], [42, 20, 0, 0.45, 0.1, -0.9], 20, -8),                   # r105 HIT 2
         k(o(109), [8, 14, 2, -0.2, -0.28, -3.5], [4, 0], [65, -10, 0, 0.35, -0.25, -0.25], 37, -87),                # r109
         k(o(114), [-25, 15, 2, -0.1, -0.2, -3.76], [8, 9], [60, -35, 0, 0.35, -0.3, -0.25], 23, -145),              # r114
         k(o(120), [-64, 5, 4, 0.0, -0.1, -4.06], [-5, 10], [60, -40, 0, 0.35, -0.3, -0.25], 3, -182),                # r120
         k(o(128), [-120, 20, 0, 0.05, 0.0, -4.64], [-50, 8], [110, 0, 0, 0.35, 0.0, -0.6], 6, -229),                # r128
         k(o(140), [-182, 26, 0, 0.25, 0.0, -5.26], [-70, 4], [95, 30, 0, 0.45, 0.25, -0.3], 75, -120),            # r140 behind the head
         k(o(148), [-228, 22, 8, 0.32, -0.05, -5.5], [-59, 12], [55, -5, 0, 0.62, 0.18, -0.48], 30, -160),              # r148
         k(o(152), [-255, 8, 11, 0.3, -0.05, -5.58], [-52, -2], [38, 0, 0, 0.4, 0.25, -0.9], 35, -225),              # r152
         k(o(158), [-298, 6, 6, 0.3, -0.04, -5.72], [-37, -4], [45, 15, 0, 0.35, 0.15, -0.85], 18, -356),              # r158 HIT 3
         k(o(162), [-335, -2, 6, 0.25, 0.0, -5.9], [-15, -11], [85, 0, 0, 0.4, -0.15, -0.5], 38, -452),              # r162
         k(o(167), [-382, -5, 5, 0.15, 0.02, -6.13], [15, 0], [110, -15, 0, 0.35, -0.1, -0.45], 13, -507),             # r167
         k(o(174), [-410, -6, 5, 0.08, 0.05, -6.35], [45, -1], [135, -10, 0, 0.45, 0.05, -0.6], 21, -914),           # r174
         k(o(196), [-380, 5, 0, 0.0, -0.02, -6.79], [16, 2], [95, 30, 0, 0.5, -0.1, -0.45], 77, -822),              # r196
         k(o(204), [-371, 6, -1, 0.0, -0.04, -6.96], [10, 3], [55, 28, 0, 0.6, 0.1, -0.62], 48, -742),               # r204 (v2: up into the upright guard)
         (o(211), aim(pose(T=[GUARD['T'][0] - 360, _, _, 0, _, Z]), *GUARD_AIM, tag='s_end'))]
    K.append((K[-1][0] + 4, {g: list(v) for g, v in K[-1][1].items()}))   # 4 f on the guard: the lagged head/roll land on it too
    return unwrap_keys([(f, p, 'lin') for f, p in K])


# The three strikes: blocked blade arcs (waypoints el, az + the blocked arm sw, inw; numbers read off the reference and
# R6-styled) timed to accelerate into the impact (u**K, the fastest segment last, U2) and to slow after it (speed continuous
# at the impact), the arm solved by aim() every frame along the arc. Keyed PCHIP would put a speed dip on every impact key.
STRIKES = [
    dict(fa=o(40), fi=o(51), fb=o(57), K=1.4,                 # HIT 1: up over the right shoulder, down across the front, low left
         path=[(14, -165, 125, 5), (30, -135, 115, 12), (43, -105, 95, 20), (30, -55, 65, 35), (16, -20, 60, 40),
               (2, 0, 65, 48), (-10, 6, 70, 50)], hit=4),
    dict(fa=o(92), fi=o(105), fb=o(120), K=2.0,               # HIT 2: backhand from the left, across the front, round to the right
         path=[(73, 190, 95, 10), (62, 192, 86, 14), (51, 188, 76, 18), (43, 179, 68, 20), (36, 164, 62, 20), (31, 140, 57, 18), (30, 45, 40, 5), (20, -8, 42, 20), (30, -60, 55, 0), (23, -120, 60, -30),
               (3, -182, 60, -40)], hit=7),
    dict(fa=o(140), fi=o(158), fb=o(174), K=1.8,              # HIT 3: from overhead, round the left with the spin, across the front
         path=[(75, -120, 95, 30), (40, -127, 85, 22), (30, -160, 55, -5), (35, -225, 38, 0), (34, -280, 36, 5), (18, -356, 45, 15),
               (38, -452, 85, 0), (13, -507, 110, 0), (21, -554, 135, -10)], hit=5),
]


def _ang(x, y): return float(np.degrees(np.arccos(np.clip(x @ y, -1, 1))))


def _bdir(q): return weapon_dir(q['T'], q['RA'])                  # blade direction of a pose (unlagged roll: the design)


def strike_curve(st, qs):
    """the blade path of one strike: a cubic spline through the waypoint directions over their cumulative arc (deg), its end
    tangents taken from the keyed motion just outside the window (no corner where the arc takes over from the keys or hands
    back), renormalised and re-measured by true arc length; the blocked arm (sw, inw) is PCHIP'd on the same parameter.
    Returns S (arc length), Si (arc length at the impact waypoint), at(s) -> (unit blade dir, (sw, inw))."""
    V = np.array([blade_vec(e, a) for e, a, *_ in st['path']])
    cum = np.r_[0, np.cumsum([_ang(x, y) for x, y in zip(V, V[1:])])]
    def tan(a, b, at_):                                               # unit tangent at at_ of the motion a -> b (None: no motion)
        t = b - a; t = t - (t @ at_) * at_; nt = np.linalg.norm(t); return t / nt if nt > 1e-3 else None
    t0 = tan(_bdir(qs[st['fa'] - 1]), _bdir(qs[st['fa']]), V[0]); t1 = tan(_bdir(qs[st['fb']]), _bdir(qs[st['fb'] + 1]), V[-1])
    k = np.pi / 180                                                   # |d dir / d arc-degree| of a unit-speed path
    bc = ((1, t0 * k) if t0 is not None else 'not-a-knot', (1, t1 * k) if t1 is not None else 'not-a-knot')
    sp = CubicSpline(cum, V, axis=0, bc_type=bc)
    u = np.linspace(0, cum[-1], 4000); D = sp(u); D /= np.linalg.norm(D, axis=1)[:, None]
    s = np.r_[0, np.cumsum(np.degrees(np.arccos(np.clip(np.sum(D[1:] * D[:-1], 1), -1, 1))))]
    arm = PchipInterpolator(cum, np.array([p[2:4] for p in st['path']], float), axis=0)
    def at(x):
        p = np.interp(x, s, u); d = sp(p); return d / np.linalg.norm(d), arm(p)
    return float(s[-1]), float(np.interp(cum[st['hit']], u, s)), at


def strike_timing(st, S_, Si, va, vb):
    """arc length per frame fa..fb: accelerating into the impact (u**K, U2) from the keyed speed va at fa, the same speed on
    both sides of the impact, easing out to the keyed speed vb at fb (the blade never stops at a window edge, U3)"""
    fa, fi, fb, K = st['fa'], st['fi'], st['fb'], st['K']
    c = float(np.clip(va * (fi - fa) / Si, 0, 0.5)); d = float(np.clip(vb * (fb - fi) / (S_ - Si), 0, 0.5))
    Vi = Si / (fi - fa) * (c + (1 - c) * K)                            # impact speed (deg/f)
    K2 = max(1.0, (Vi * (fb - fi) / (S_ - Si) - d) / (1 - d))
    out = {}
    for f in range(fa, fb + 1):
        if f <= fi:
            x = (f - fa) / (fi - fa); out[f] = Si * (c * x + (1 - c) * x ** K)
        else:
            r = 1 - (f - fi) / (fb - fi); out[f] = S_ - (S_ - Si) * (d * r + (1 - d) * r ** K2)
    return out


def apply_strikes(qs):
    """per-frame arm along each strike arc (overrides the keyed RA/LA inside fa..fb)"""
    n0 = len(AIM_LOG); worst = {}
    for k_, st in enumerate(STRIKES):
        S_, Si, at = strike_curve(st, qs)
        va = _ang(_bdir(qs[st['fa'] - 1]), _bdir(qs[st['fa']])); vb = _ang(_bdir(qs[st['fb']]), _bdir(qs[st['fb'] + 1]))
        sf = strike_timing(st, S_, Si, va, vb)
        prev = qs[st['fa']]['RA']
        for f in range(st['fa'] + 1, st['fb']):
            d, (sw, inw) = at(sf[f])
            el, az = np.degrees(np.arcsin(np.clip(d[1], -1, 1))), np.degrees(np.arctan2(-d[0], -d[2]))
            q = aim(qs[f], el, az, arm=(sw, inw), tag=f'hit{k_ + 1}')
            ra = list(q['RA'])
            for i in (0, 2):
                while ra[i] - prev[i] > 180: ra[i] -= 360
                while ra[i] - prev[i] < -180: ra[i] += 360
            qs[f]['RA'][:3] = ra[:3]; qs[f]['LA'] = la_of(qs[f]['RA']); prev = ra
            worst[k_] = max(worst.get(k_, (0, 0)), (AIM_LOG[-1][3], f))
    del AIM_LOG[n0:]
    for k_, (dist, f) in worst.items(): AIM_LOG.append((f'hit{k_ + 1} arc, worst arm move at f{f}', None, None, dist))


def lag_arms(qs, rolls):
    """m1.build plays the torso roll LAG f late: turn each right arm so its world orientation (so the blade) stays as designed
    on the unlagged torso (critic r1: the blade sat 10 deg off its arc at f103)"""
    prev = None
    for f, q in enumerate(qs):
        T = q['T']; Tl = [T[0], T[1], rolls[f]] + list(T[3:])
        R = G._RT(T) @ m1.Rx(q['RA'][0]) @ m1.Rz(-q['RA'][1]) @ m1.Ry(q['RA'][2])
        sw, b, tw = Rot.from_matrix(G._RT(Tl).T @ R).as_euler('XZY', degrees=True)
        ra = [float(sw), float(-b), float(tw)]
        ref = prev if prev is not None else q['RA']
        for i in (0, 2):
            while ra[i] - ref[i] > 180: ra[i] -= 360
            while ra[i] - ref[i] < -180: ra[i] += 360
        q['RA'][:3] = ra; prev = ra


CLIP_TOL = 0.12                                            # leg top allowed this deep in the torso (gate 0.15)


def _leg_clip(q):
    """deepest leg top inside the torso for one pose (m1's own leg solver: planted lift, floor clamp)"""
    m1._PCH.clear(); P = m1.build([(0, q, 'lin')], N=0)[0]; m1._PCH.clear()
    c, R = P['Torso']; out = 0.0
    for leg in ('Left Leg', 'Right Leg'):
        d = np.array([1.0, 1.0, 0.5]) - np.abs(R.T @ (P[leg][0] + P[leg][1] @ np.array([0, 1.0, 0]) - c))
        out = max(out, float(d.min()) if (d > 0).all() else 0.0)
    return out


def _feet(q, raw, f):
    qt = dict(q, T=list(q['T']))
    for g, side in (('LF', -1), ('RF', 1)):
        yw = q['T'][0] + LEG_YAW[g](f)
        qt[g] = swing_cap(raw[g], socket(qt, side), yw) + [yw]
    return qt


WEAPON_TOL, HANDS_MAX = 0.03, 0.4                          # handle allowed this deep in the body; most the hands slide forward


def _weapon_depth(q):
    m1._PCH.clear(); P = m1.build([(0, q, 'lin')], N=0)[0]; m1._PCH.clear()
    untwist_right(P)
    return S.weapon_in_body(P, W)


def hands_clear(out, rolls):
    """where the handle would pass through a thigh or the torso, the hands slide forward (right-arm detach along the
    torso's forward axis; the blade keeps its direction, the left hand follows on the hilt), smoothed, at most HANDS_MAX"""
    from scipy.ndimage import maximum_filter1d, gaussian_filter1d
    n = len(out); need = np.zeros(n)
    def q_at(f, dz):
        q = {g: list(v) for g, v in out[f][1].items()}; q['T'][2] = rolls[f]; q['RA'][5] -= dz; return q
    for f in range(n):
        if _weapon_depth(q_at(f, 0.0)) <= WEAPON_TOL: continue
        lo, hi = 0.0, HANDS_MAX
        for _i in range(10):
            mid = (lo + hi) / 2
            if _weapon_depth(q_at(f, mid)) <= WEAPON_TOL: hi = mid
            else: lo = mid
        need[f] = hi
    dz = np.maximum(gaussian_filter1d(maximum_filter1d(need, 7, mode='nearest'), 2.5, mode='nearest'), need)
    for f in range(n): out[f][1]['RA'][5] -= float(dz[f])
    return dz


def baked_keys():
    """every frame: body groups PCHIP through the blocked keys; feet from their own plans (steps on their own timing),
    swing heights capped by the socket radius, leg yaw = torso yaw + LEG_YAW. Contact solve (R6 legs are rigid 2-stud
    blocks): where a leg would push into the torso the torso rises just enough (smoothed, never below the need)."""
    K = slash_keys()
    fn = S.resample([(f, p) for f, p, _ in K])
    n = K[-1][0] + 1
    qs = [{g: [float(x) for x in fn[g](f)] for g in fn} for f in range(n)]
    apply_strikes(qs)
    rolls = [qs[max(f - LAG['Tch'][2], 0)]['T'][2] for f in range(n)]                          # roll lags (as m1.build)
    lag_arms(qs, rolls)
    for f in range(n): qs[f]['_roll'] = rolls[f]
    tfn = lambda f: (lambda T: (T[0], T[3], T[5]))(fn['T'](f))
    plan = {'LF': foot_fn(L_PLAN, tfn), 'RF': foot_fn(R_PLAN, tfn)}
    raw = [{g: plan[g](f) for g in plan} for f in range(n)]
    def lagged(q, dy):
        return {g: (list(v) if g != 'T' else [v[0], v[1], q['_roll'], v[3], v[4] + dy, v[5]]) for g, v in q.items() if g != '_roll'}
    need = np.zeros(n)
    for f in range(n):
        if _leg_clip(_feet(lagged(qs[f], 0.0), raw[f], f)) <= CLIP_TOL: continue
        lo, hi = 0.0, 0.8
        for _i in range(12):
            mid = (lo + hi) / 2
            if _leg_clip(_feet(lagged(qs[f], mid), raw[f], f)) <= CLIP_TOL: hi = mid
            else: lo = mid
        need[f] = hi
    from scipy.ndimage import maximum_filter1d, gaussian_filter1d
    lift = gaussian_filter1d(maximum_filter1d(need, 7, mode='nearest'), 2.5, mode='nearest')
    lift = np.maximum(lift, need) * np.interp(np.arange(n), [0, 6, n - 7, n - 1], [0, 1, 1, 0])
    out = []
    for f in range(n):
        q = {g: list(v) for g, v in qs[f].items() if g != '_roll'}
        q['T'][4] += float(lift[f])
        q = _feet(lagged(dict(q, _roll=qs[f]['_roll']), 0.0), raw[f], f)
        q['T'][2] = qs[f]['T'][2]                                                             # m1.build applies the lag itself
        out.append((f, q, 'lin'))
    baked_keys.lift = lift
    baked_keys.hands = hands_clear(out, [qs[f]['_roll'] for f in range(n)])
    return out, [f for f, _, _ in K]


_CACHE = {}


def build():
    if 'keys' not in _CACHE: _CACHE['keys'] = baked_keys()[0]           # deterministic; the review builds the clip twice
    m1._PCH.clear()
    return m1.build(_CACHE['keys'], LAG)


_KEYS = [f for f, _, _ in slash_keys()]
SHEET = [0, o(32), o(46), IMPACTS[0], o(84), IMPACTS[1], o(140), IMPACTS[2], o(186), _KEYS[-1]]   # beats shown on the review sheet
BUILDERS[NAME] = build
CLIPS[NAME] = ([(f, None, None) for f in SHEET], None)
LH[NAME] = [(0, _KEYS[-1])]
REF[NAME] = 'Great Sword Slash'
ANCHORS[NAME] = ANCH
NOTES[NAME] = ('strikes slowed to the 35 deg/f cap (ref blade up to 50) and accelerate into each hit (U2); torso fold <= 32, roll <= 12 '
               '(ref chest 70 / +-77, U12/U21); hips higher than the ref (rigid R6 legs, U8); blade beside the torso at contact, hands forward (fixed grip, U8)')


if __name__ == '__main__':
    import critic_tools as ct
    rep = {}; fr = frames(NAME, rep); m, sp, ch = ct.metrics(fr)
    assert len(fr) == _KEYS[-1] + 1
    for st in STRIKES:                                     # the built blade sits on its waypoint at each impact (timing + roll-lag fix)
        e, a = st['path'][st['hit']][:2]
        assert np.degrees(np.arccos(np.clip(S.grip_axes(fr[st['fi']], W)[1] @ blade_vec(e, a), -1, 1))) < 1.0, st['fi']
    print(NAME, len(fr), 'f, impacts', IMPACTS, '| weapon in body %.3f, left detach %.2f' % (max(S.weapon_in_body(P, W) for P in fr), max(rep['left_detach'])))
    print('peak', {k: v[0] for k, v in m['peak_deg_per_frame'].items()}, 'jerk', {k: v[0] for k, v in m['jerk'].items()})
    print('clipping', m['clipping'], 'slide', m['planted_slide'])
    for row in AIM_LOG: print('  aim', row)
