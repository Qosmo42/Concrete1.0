"""GS_HighSpinAttack / GS_JumpAttack: R6 counterparts of the Mixamo 'Great Sword High Spin Attack' and 'Great Sword Jump
Attack'. Blocked by eye from the reference sheets at its beats (U26: nothing is driven from the Mixamo joints); the numbers
(turn, lean, travel, blade elevation/azimuth, step spots, timing) were read off the reference at those beats. World space
with the travel kept (planted feet stay put); both start on the set's guard and end on it after the travel and the turn.

R6 grip: the blade sits 100 deg from the right arm (no wrist), so at every key the arm is blocked first (where the hands
are) and aim() gets the blade direction nearest the reference's that this arm allows (fit()); DEV logs how far that is.

    python critic/gs_review.py gs_aerial GS_HighSpinAttack ../gs        (PYTHONPATH=gen:ref:critic)
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

import m1
import slam2 as S
from gsword import *          # noqa: F401,F403  (pose, aim, add, GUARD, unwrap_keys, frames, registries ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G

_ = None
LEG_YAW = {'LF': GUARD['LF'][3] - GUARD['T'][0], 'RF': GUARD['RF'][3] - GUARD['T'][0]}   # leg blocks turn with the torso
GXZ = {g: (GUARD[g][0], GUARD[g][2]) for g in ('LF', 'RF')}                               # the guard's foot spots (x, z)
DEV = []          # (tag, wanted blade, blade used, deg apart)


def lean(yaw, L, az=0.0):
    """torso (pitch, roll) that tip the torso top L deg toward world azimuth az (0 = forward, + = left) at this yaw"""
    rel, t = np.radians(az - yaw), np.radians(L)
    return float(np.degrees(np.arctan(np.cos(rel) * np.tan(t)))), float(np.degrees(np.arcsin(np.sin(rel) * np.sin(t))))


def fit(p, elev, az, tag):
    """aim() with the blade direction nearest (elev, az) that the blocked arm allows (the grip cone around the arm)"""
    RT = G._RT(p['T']); a = RT @ m1.Rx(p['RA'][0]) @ m1.Rz(-p['RA'][1]) @ G.DOWN
    t = blade_vec(elev, az); tp = t - (t @ a) * a; tp /= np.linalg.norm(tp)
    b = np.cos(np.radians(G.THETA)) * a + np.sin(np.radians(G.THETA)) * tp
    e, z = float(np.degrees(np.arcsin(b[1]))), float(np.degrees(np.arctan2(-b[0], -b[2])))
    DEV.append((tag, (elev, az), (round(e, 1), round(z, 1)), round(float(np.degrees(np.arccos(np.clip(b @ t, -1, 1)))), 1)))
    return aim(p, e, z, tag=tag)


def plant(plan, f):
    """foot spot [x, 0, z] at a body key: plan = [(f0, f1, x, z), ...] plants in time order; between plants (a swing,
    written per frame by bake_swings) the key keeps the last plant"""
    last = plan[0]
    for p in plan:
        if p[0] <= f <= p[1]: return [p[2], 0.0, p[3]]
        if f > p[1]: last = p
    return [last[2], 0.0, last[3]]


def socket(T, side):
    """world hip socket (bottom face of the torso, x +-0.5) for torso channels T"""
    return np.array([T[3], 3 + T[4], T[5]]) + G._RT(T) @ np.array([0.5 * side, -1.0, 0])


def over(foot, side, yaw, tilt=0.0, out=0.15):
    """torso (x, z) that puts its `side` hip socket over a pivot foot (the body orbits the foot it turns on), the
    socket `tilt` studs behind the foot along the travel (+ = socket behind / leg slanting forward) and `out` studs
    inside it (the leg splays out a little: R6 leg tops touch, a leg leaning in pushes its corner into the other)"""
    o = np.array([foot[0], 0.0, foot[1] + tilt]) - m1.Ry(yaw) @ np.array([(0.5 + out) * side, 0.0, 0.0])
    return float(o[0]), float(o[2])


R_SOCKET = 1.92      # a lifted foot stays this far from its hip socket: R6 legs have no knee (leg top out of the torso)


def bake_swings(K, swings, ok=0.09):
    """per-frame keys over each swing: knots (frame, 'w'|'l', [x, y, z]); 'w' = world, 'l' = torso-local (x right, z back
    about the torso centre on the ground). PCHIP in torso-local space and back to world every frame, so a swinging foot
    follows the spin on an arc instead of cutting the chord (slam2.bake_feet, plus the torso's travel). Leg yaw follows
    the keys' leg yaw (torso + LEG_YAW + extras); a lifted foot is lowered to stay R_SOCKET from its socket (never < 0.08)."""
    keyed = {f: p for f, p in K}; fn = S.resample(sorted(keyed.items()))
    def tr(f):
        t = fn['T'](f); return float(t[0]), np.array([t[3], 0.0, t[5]])
    def w2l(f, v):
        yaw, o = tr(f); p = m1.Ry(-yaw) @ (np.array(v, float) - o); return [p[0], v[1], p[2]]
    for g, kn in swings:
        fn = S.resample(sorted(keyed.items()))       # after the earlier swings: other feet are already per-frame there
        xs = [k[0] for k in kn]; side = -1 if g == 'LF' else 1
        pp = PchipInterpolator(xs, np.array([v if kind == 'l' else w2l(f, v) for f, kind, v in kn], float), axis=0)
        for f in range(xs[0], xs[-1] + 1):
            q = {h: list(v) for h, v in keyed[f].items()} if f in keyed else {h: [float(x) for x in fn[h](f)] for h in fn}
            yaw, o = tr(f); l = pp(f); p = m1.Ry(yaw) @ np.array([l[0], 0.0, l[2]]) + o
            for end in ((0, 1), (-1, -2)):                     # straight up off / down onto the floor: world x/z held,
                k0, k1 = kn[end[0]], kn[end[1]]                 # eased into the swing path (no velocity step)
                if k0[1] == 'w' and min(k0[0], k1[0]) <= f <= max(k0[0], k1[0]):
                    u = (f - k0[0]) / (k1[0] - k0[0]); w = u * u * (3 - 2 * u)
                    p = (1 - w) * np.array(k0[2], float) + w * p
            y = float(max(l[1], 0.0))
            if y > 0:
                s_ = socket(q['T'], side); h2 = (p[0] - s_[0]) ** 2 + (p[2] - s_[2]) ** 2
                if h2 < R_SOCKET ** 2: y = min(y, max(float(s_[1] - np.sqrt(R_SOCKET ** 2 - h2)), 0.08))
            q[g] = [float(p[0]), y, float(p[2]), float(fn[g](f)[3])]
            keyed[f] = q
    sw = {}
    for g, kn in swings:
        for f in range(kn[0][0], kn[-1][0] + 1): sw.setdefault(f, set()).add(0 if g == 'LF' else 1)
    rise_over(keyed, sw, ok)
    return sorted(keyed.items())


def leg_tops(q):
    """how deep each leg's top sits inside the torso for one pose (m1's leg solve, no lag)"""
    m1._PCH.clear(); P = m1.build([(0, q, 'lin'), (1, q, 'lin')])[0]; T, RT = P['Torso']; out = []
    for leg in ('Left Leg', 'Right Leg'):
        c, R = P[leg]; v = RT.T @ (c + R @ np.array([0, 1.0, 0]) - T); d = np.array([1, 1, 0.5]) - np.abs(v)
        out.append(float(d.min()) if (d > 0).all() else 0.0)
    return out


def rise_over(keyed, swinging, ok=0.09):
    """the body rises over a passing leg: on swing frames ({frame: {leg index 0 = left, 1 = right}}), lift the torso
    just enough that no swinging leg's top sits deeper than `ok` inside it (a rigid 2-stud leg can't clear the floor under
    a hip 2 studs up), smoothed into a soft bob. The planted leg is left alone (a landing dip stays a dip)."""
    if not swinging: return
    frames = sorted(swinging)
    need = np.array([max(0.0, max(leg_tops(keyed[f])[i] for i in swinging[f]) - ok) for f in frames])
    for _ in range(2): need = np.maximum(need, np.convolve(need, [0.25, 0.5, 0.25], mode='same'))
    for f, n in zip(frames, need):
        if n > 0: keyed[f]['T'][4] += float(n)


def lift(f0, f1, a, b, mids, up=2, h0=0.3, h1=0.25):
    """knots of one step a -> b (world [x, y, z]): straight up off the floor and straight down onto it over `up` frames
    (no skate), through the mid knots (frame, kind, vec). A trailing leg is tilted: its corner leaves the floor only once
    the foot is ~0.5 up (h0)."""
    return ([(f0, 'w', a), (f0 + up, 'w', [a[0], h0, a[2]])] + list(mids) + [(f1 - up, 'w', [b[0], h1, b[2]]), (f1, 'w', b)])


def block(rows, LP, RP, t=lambda f: f, legyaw=lambda f: (0.0, 0.0)):
    """rows: (frame, T, (head yaw, look-down deg), (swing, inward), (ox, oy, oz), (elev, az)[, (left, right) extra leg
    yaw]) in reference frames -> keys at our frames t(f), aimed through fit(), feet from the plans (plan frames are ours).
    The head's look-down is world (net of the torso pitch, as the guard's 5 - 2 = 3; v1 18 - 14). legyaw(ref f) = default extra leg
    yaw (the guard's right-leg -22 is undone while the legs pass close: turned blocks' top corners collide)."""
    out = []
    for f, T, H, arm, det, bl, *ex in rows:
        d = legyaw(f); ly, ry = (d[0] + ex[0][0], d[1] + ex[0][1]) if ex else d; f = t(f)
        p = pose(T=T, H=[H[0], T[1] - H[1]], RA=[arm[0], arm[1], 0, *det], LF=plant(LP, f) + [T[0] + LEG_YAW['LF'] + ly],
                 RF=plant(RP, f) + [T[0] + LEG_YAW['RF'] + ry])
        out.append((f, fit(p, bl[0], bl[1], f'f{f}')))
    return out


def warp(pairs):
    """reference frame -> our frame through (ref, ours) anchor pairs (piecewise linear)"""
    a, b = [x for x, _ in pairs], [y for _, y in pairs]
    return lambda f: int(round(float(np.interp(f, a, b))))


def finish(K, swings, ok=0.09):
    K = unwrap_keys([(f, p, 'lin') for f, p in sorted(K, key=lambda k: k[0])])
    return [(f, p, 'lin') for f, p in bake_swings([(f, p) for f, p, _e in K], swings, ok)]


# ------------------------------------------------------------------ Great Sword High Spin Attack (ref 113 f)
def high_spin_keys():
    """Ref: guard -> the sword goes up and back over the right shoulder while the left foot steps (f0-9) -> it trails low
    behind the right shoulder as the body starts turning left on the left foot (15) -> STRIKE 1: round the right side, up
    over the front and level out to the left (19-31; blade fastest f26) -> the spin carries on, the sword rises over the head
    and circles behind level with it (31-50: the 'high spin', right foot planted and pivoting) -> it drops behind the right
    shoulder again as the left foot plants (55-59) -> STRIKE 2: up round the right side and down across the front (62-72;
    fastest f64, hands f67) -> follow-through: the body over-turns ~100 deg past the front, bent toward the target, sword low
    front-left (76-87) -> unwinds 100 deg back to the front and rises into the guard (87-112). One full turn to the left
    (chest -26 -> 458 -> 358), 5.3 studs forward. It starts from a narrower ready pose (chest -26, pitch 37, left heel up) and
    ends in the Idle guard; ours starts and ends on the set's guard. R6: the rear foot steps (lifted, round behind the hip)
    to its guard spot before strike 2's contact (ref drags it and steps late), so both rigid legs are planted at contact
    and through the over-turn; the over-turn stops at 395 (= ref hips; legs cross beyond). Strike 1 rotates the blade
    right -> over -> left in front of the chest (the grip can't hang it behind), the high spin parks the blade and lets the
    yaw carry it, hands at head height (the left arm clears the head)."""
    Z = -5.3
    t = warp(HS_WARP)
    L0, L1, L2 = GXZ['LF'], (-0.62, -1.41), (GXZ['LF'][0], GXZ['LF'][1] + Z)   # v2: L1 0.14 out (the legs start closer)
    R0, R1, R2 = GXZ['RF'], (-0.18, -3.8), (GXZ['RF'][0], GXZ['RF'][1] + Z)
    LP = [(0, t(2), *L0), (t(12), t(30), *L1), (t(58), 112, *L2)]
    RP = [(0, t(7), *R0), (t(29), t(59), *R1), (t(68), 112, *R2)]
    T = lambda yaw, L, az, xz, y: [yaw, *lean(yaw, L, az), xz[0], y, xz[1]]
    oL = lambda yaw, f: over(L1, -1, yaw, 0.55 - 1.25 * (f - 12) / 16)       # pivot on the left foot (ref f12-28)
    oR = lambda yaw, f: over(R1, 1, yaw, 0.55 - 1.0 * (f - 30) / 28)         # pivot on the right foot (ref f30-58)
    FT = (-20, -3)                                                           # leg blocks turned back while the body over-turns
    rows = [  # ref f, T, H (yaw, look down), arm (sw, inw), detach, blade wanted (elev, az world)[, extra leg yaw]
        (3,   T(-4, 6, -3, (0.02, -0.22), -0.045),          [13, 4],   (58, 16),   (0.56, 0.0, -0.5),   (52, -45)),
        (8,   T(6, 7, 15, (0.05, -0.6), -0.02),             [16, 5],   (112, 0),   (0.5, 0.1, -0.4),    (30, -140)),   # v2: f8 (the arm starts 25 deg lower in the B guard)
        (15,  T(30, 6, 77, oL(30, 15), 0.03),               [8, 6],    (105, -10), (0.5, 0.05, -0.3),   (-17, -129)),
        (19,  T(43, 5, 87, oL(43, 19), 0.04),               [3, 6],    (80, 0),    (0.5, 0.0, -0.35),   (-8, -74)),
        (22,  T(54, 5, 104, oL(54, 22), 0.04),              [-3, 6],   (75, 5),    (0.55, -0.05, -0.4), (16, -57)),
        (25,  T(66, 6, 135, oL(66, 25), 0.04),              [-10, 6],  (65, -5),   (0.1, -0.05, -0.6),  (69, 16)),
        (28,  T(80, 8.5, 161, oL(80, 28), 0.04),            [-15, 6],  (50, -40),  (-0.1, -0.1, -0.6), (13, 123)),   # arm out right, detached
        (31,  T(98, 10, 178, oR(98, 31), 0.1),             [-15, 6],  (70, -10),  (0.1, -0.05, -0.6),  (7, -179)),
        (35,  T(128, 9, -165, oR(128, 35), 0.15),           [2, 4],    (88, 10),   (0.3, 0.0, -0.5),    (0, -112)),
        (39,  T(166, 4, -150, oR(166, 39), 0.14),           [22, 2],   (110, 15),  (0.5, 0.1, -0.55),   (15, -64)),
        (45,  T(214, 4, 72, oR(214, 45), 0.15),             [40, 2],   (115, 10),  (0.5, 0.1, -0.7),    (35, 4)),
        (50,  T(251, 6, 93, oR(251, 50), 0.12),             [36, 2],   (115, 5),   (0.55, -0.1, -0.6),  (50, 71)),
        (55,  T(286, 6.5, 113, oR(286, 55), 0.07),          [30, 4],   (122, 5),   (0.55, -0.1, -0.6),  (35, 136)),
        (59,  T(313, 6, 146, over(R1, 1, 313, -0.45), 0.0), [20, 6],   (130, 15),  (0.55, -0.1, -0.6),  (15, 178)),
        (63,  T(322, 5, -150, (-0.45, -4.95), 0.02),        [12, 8],   (110, 15),  (0.55, -0.1, -0.6),  (35, -150)),
        (66,  T(337, 6, -80, (-0.36, -5.08), 0.0),          [6, 10],   (80, 8),    (0.55, -0.1, -0.6),  (40, -85)),
        (70,  T(357, 18, -10, (-0.26, -5.16), -0.01),       [-6, 12],  (50, -12),  (0.5, -0.05, -0.75), (25, -5), (-10, 0)),
        (74,  T(376, 20, 0, (-0.17, -5.25), -0.02),         [-18, 12], (22, -40),  (0.45, 0.0, -0.9),   (2, 35), FT),
        (78,  T(383, 20, 3, (-0.05, -5.36), -0.03),          [-25, 12], (24, -40),  (0.45, 0.0, -0.9),   (-6, 64), FT),
        (83,  T(387, 18, 5, (0.03, -5.42), -0.03),         [-30, 12], (27, -34),  (0.45, 0.0, -0.9),   (-5, 66), FT),
        (89,  T(384, 15, 8, (0.02, -5.4), -0.04),         [-28, 10], (30, -24),  (0.45, 0.0, -0.9),   (0, 48), FT),
        (95,  T(377, 11, 12, (-0.03, -5.32), -0.04),        [-22, 7],  (34, -12),  (0.5, 0.0, -0.75),   (5, 20), (-12, 0)),
        (101, T(370, 8, 12, (-0.01, -5.3), -0.04),          [-10, 5],  (38, 10),   (0.5, 0.05, -0.7),   (14, -6), (-4, 0)),   # v2: over-turn 387 (the guard's narrower stance crosses the legs past it)
        (106, [362, 5, -2, 0.0, -0.04, -5.30],              [8, 3],    (33, 24),   (0.58, 0.07, -0.6),  (28, -6)),
    ]   # last row: roll / head = guard (the lagged channels land exactly)
    ramp = lambda f, a, b: float(np.clip((f - a) / (b - a), 0, 1))
    legyaw = lambda f: (0.0, -LEG_YAW["RF"] * (ramp(f, 2, 9) - ramp(f, 63, 70)))
    K = [(0, aim(pose(), *GUARD_AIM, tag='hs0'))] + block(rows, LP, RP, t, legyaw)
    K.append((112, aim(pose(T=[GUARD['T'][0] + 360, _, _, 0, _, Z], LF=plant(LP, 112) + [GUARD['LF'][3] + 360],
                            RF=plant(RP, 112) + [GUARD['RF'][3] + 360]), *GUARD_AIM, tag='hs112')))
    tk = lambda kn: [(t(f), k, v) for f, k, v in kn]
    w = lambda p: [p[0], 0, p[1]]
    swings = [('LF', lift(t(2), t(12), w(L0), w(L1), tk([(7, 'w', [-0.52, 0.45, -0.95])]))),
              ('RF', lift(t(7), t(29), w(R0), w(R1),
                          tk([(14, 'l', [1.0, 0.45, 0.3]), (20, 'l', [0.9, 0.45, -0.3]), (25, 'l', [0.7, 0.3, -0.9])]), h0=0.4)),   # v2: 0.15 wider (narrower guard)
              ('LF', lift(t(30), t(58), w(L1), w(L2),
                          tk([(38, 'l', [-0.85, 0.35, 0.3]), (44, 'l', [-0.85, 0.45, -0.3]), (51, 'l', [-0.8, 0.4, -0.9])]), up=3, h0=0.65)),
              ('RF', lift(t(59), t(68), w(R1), w(R2), tk([(63.5, 'w', [0.3, 0.45, -4.15]), (65, 'w', [0.55, 0.42, -4.7])]),
                          h0=0.35, h1=0.3))]                                  # a lifted step round behind the hip
    return finish(K, swings, ok=0.11)


HS_WARP = [(0, 0), (22, 22), (31, 40), (50, 59), (63, 73), (70, 82), (89, 100), (112, 112)]
add('GS_HighSpinAttack', high_spin_keys(), 'Great Sword High Spin Attack', anchors=HS_WARP,
    note='deliberate: set-guard start; over-turn 395 = ref hips (chest 458: one-block torso, legs would cross), lean as pitch (U12); '
         'low blades level (grip); rear foot steps (lifted) before strike 2 (ref drags it)')


# ------------------------------------------------------------------ Great Sword Jump Attack (ref 131 f)
def jump_keys():
    """Ref: guard -> the left foot steps and the body spins left on it, sword dropping low at the right side and trailing
    behind (f0-22) -> the right foot lands (24) and the body spins on it while the left knee drives up and the sword swings
    low round the right side (24-36) -> takeoff off the right foot (37); airborne f37-57: still spinning, leaning back, the
    sword held out level to the right side at head height; apex f45-50 (hips +0.53 studs, both feet ~0.6 up) -> drops onto
    the left foot (57-58) -> STRIKE: pitching forward and spinning, the sword sweeps from the right across the front and low
    (60-75; crosses the front f69, fastest f72-74); the right foot lands (71) -> the spin carries on round the right foot
    while the left foot steps round, the sword rising to vertical in front (75-98) -> it comes down into the guard as the
    left foot plants (103) and the right foot steps up (105-120). Two full turns to the left (chest -26 -> 718), 7.2 studs
    forward. Starts from the narrow ready pose (like the High Spin Attack) and ends in the Idle guard."""
    Z = -7.2
    t = warp(JA_WARP)
    L0, L1, L2, L3 = GXZ['LF'], GXZ['LF'], (-0.5, -4.35), (GXZ['LF'][0], GXZ['LF'][1] + Z)   # pivot spots: each pivot foot stays
    R0, R1, R2, R3 = GXZ['RF'], (-0.3, -2.75), (-0.25, -5.94), (GXZ['RF'][0], GXZ['RF'][1] + Z)  # on its own side of the turning body
    LP = [(0, t(20), *L1), (t(58), t(73), *L2), (t(104), 130, *L3)]
    RP = [(0, t(3), *R0), (t(24), t(37), *R1), (t(71), t(105), *R2), (t(120), 130, *R3)]
    T = lambda yaw, L, az, xz, y: [yaw, *lean(yaw, L, az), xz[0], y, xz[1]]
    rows = [  # ref f, T, H, arm (sw, inw), detach, blade wanted (elev, az world); last row: roll/head = guard (lagged)
        (6,   T(25, 8, 27, (0.01, -0.62), 0.02),           [0, 6],    (35, 25),   (0.5, -0.1, -0.6),   (-2, -34)),
        (12,  T(72, 6, 64, (0.05, -1.18), 0.02),           [2, 8],    (28, 25),   (0.45, 0.1, -0.8),   (-15, -5)),
        (18,  T(105, 12, 90, (0.2, -1.72), 0.02),          [-4, 8],   (30, 15),   (0.45, 0.1, -0.8),   (-9, 7)),
        (24,  T(151, 14.5, 109, (0.17, -2.35), 0.02),       [5, 8],    (45, 0),    (0.5, -0.1, -0.6),   (-18, 18)),
        (30,  T(198, 11.5, 113, (0.05, -2.89), 0.1),        [40, 6],   (45, 0),    (0.5, -0.1, -0.6),   (-10, 100)),
        (36,  T(240, 11, 94, (0.0, -3.1), 0.25),            [50, 4],   (92, -6),   (0.5, 0.0, -0.45),   (-5, 150)),
        (41,  T(268, 12.5, 81, (0.06, -3.31), 0.42),        [52, 2],   (105, -5),  (0.55, 0.0, -0.55),  (-24, 170)),
        (46,  T(292, 14.5, 83, (0.12, -3.60), 0.55),        [50, 2],   (105, -5),  (0.55, 0.0, -0.55),  (-13, 177)),
        (51,  T(319, 15, 91, (0.15, -3.90), 0.55),          [45, 2],   (110, -5),  (0.55, 0.0, -0.55),  (-11, -154)),
        (55,  T(342, 14, 91, (0.14, -4.12), 0.5),          [35, 6],   (112, -5),  (0.55, 0.0, -0.55),  (0, -133)),
        (58,  T(360, 13, 84, (0.08, -4.3), 0.05),           [15, 10],  (118, -5),  (0.55, 0.0, -0.55),  (10, -120)),
        (60,  T(371, 20, 50, (0.09, -4.38), -0.07),         [8, 12],   (118, 2),   (0.55, -0.03, -0.58), (12, -94)),
        (62,  T(383, 24, 50, (0.1, -4.45), -0.05),          [0, 14],   (118, 8),   (0.55, -0.05, -0.6), (14, -68)),   # v2: landing dip 0.04 less (leg tops)
        (66,  T(406, 22, 67, (0.18, -4.62), -0.02),         [-15, 14], (85, 30),   (0.55, -0.1, -0.5),  (-0.5, -21)),
        (69,  T(428, 22.5, 66, (0.27, -4.76), -0.03),       [-35, 14], (50, 40),   (0.55, -0.1, -0.5),  (-6, 7)),
        (72,  T(458, 24.5, 72, (0.27, -5.05), -0.01),       [-50, 14], (30, 60),   (0.5, -0.05, -0.8),  (-12, 52)),
        (76,  T(490, 25, 87, (0.22, -5.45), 0.01),          [-30, 12], (38, 32),   (0.45, 0.0, -1.0),   (5, 112)),
        (82,  T(528, 20, 108, (0.08, -5.87), 0.02),         [-5, 10],  (50, 30),   (0.55, -0.1, -0.5),  (55, 155)),
        (88,  T(560, 12, 115, (-0.05, -6.07), 0.03),        [30, 8],   (85, 10),   (0.55, 0.0, -0.45),  (72, 160)),
        (94,  T(594, 6, 119, (-0.13, -6.23), 0.03),         [45, 6],   (95, 15),   (0.5, 0.05, -0.45),  (82, 140)),
        (100, T(623.5, 3.5, 100, (-0.1, -6.46), 0.02),      [45, 6],   (95, 18),   (0.5, 0.05, -0.45),  (80, -150)),
        (106, T(652, 4, 23, (-0.05, -6.75), 0.0),           [35, 6],   (88, 18),   (0.55, 0.0, -0.4),   (68, -112)),
        (112, T(675, 8, -15, (-0.03, -6.93), -0.02),        [15, 5],   (80, 18),   (0.55, -0.05, -0.4), (57, -86)),
        (118, T(692, 7, -10, (0.0, -7.05), -0.03),          [5, 4],    (62, 24),   (0.6, 0.0, -0.55),   (48, -50)),
        (124, [705, 5, -2, 0.01, -0.04, -7.14],             [8, 3],    (50, 28),   (0.6, 0.08, -0.6),   (40, -24)),
    ]
    ramp = lambda f, a, b: float(np.clip((f - a) / (b - a), 0, 1))
    legyaw = lambda f: (0.0, -LEG_YAW['RF'] * (ramp(f, 3, 10) - ramp(f, 108, 118)))
    K = [(0, aim(pose(), *GUARD_AIM, tag='ja0'))] + block(rows, LP, RP, t, legyaw)
    K.append((130, aim(pose(T=[GUARD['T'][0] + 720, _, _, 0, _, Z], LF=plant(LP, 130) + [GUARD['LF'][3] + 720],
                            RF=plant(RP, 130) + [GUARD['RF'][3] + 720]), *GUARD_AIM, tag='ja130')))
    tk = lambda kn: [(t(f), k, v) for f, k, v in kn]
    w = lambda p: [p[0], 0, p[1]]
    swings = [('RF', lift(t(3), t(24), w(R0), w(R1), tk([(8, 'l', [0.6, 0.85, 1.7]), (13, 'l', [0.7, 0.85, 1.55]),   # kicked back behind the hip
                                                        (18, 'l', [0.85, 0.65, 1.0])]), up=1, h0=0.4)),
              ('LF', lift(t(20), t(58), w(L1), w(L2), tk([(27, 'l', [-0.75, 0.6, -1.0]), (34, 'l', [-0.7, 1.0, -1.4]),
                                                         (40, 'l', [-0.65, 1.1, -1.5]), (46, 'l', [-0.7, 1.05, -1.4]),
                                                         (52, 'l', [-0.75, 0.75, -1.0])]), h0=0.5)),
              ('RF', lift(t(37), t(71), w(R1), w(R2), tk([(42, 'l', [0.75, 0.7, 1.1]), (48, 'l', [0.75, 1.0, 1.4]),
                                                         (54, 'l', [0.75, 1.1, 1.3]), (60, 'l', [0.8, 0.8, 0.6]),
                                                         (65, 'l', [0.8, 0.45, -0.3])]), h0=0.5)),
              ('LF', lift(t(73), t(104), w(L2), w(L3), tk([(81, 'l', [-0.85, 0.35, -0.4]), (89, 'l', [-1.0, 0.4, -0.15]),
                                                          (97, 'l', [-0.85, 0.35, -0.8])]), up=2, h0=0.45)),
              ('RF', lift(t(105), t(120), w(R2), w(R3), tk([(112, 'w', [0.2, 0.4, -6.45])])))]
    return finish(K, swings)


JA_WARP = [(0, 0), (62, 62), (72, 74), (76, 80), (130, 130)]
add('GS_JumpAttack', jump_keys(), 'Great Sword Jump Attack', anchors=JA_WARP,
    note='deliberate: set-guard start; no first left step (pivot feet on their side, R6 legs); leans x0.5-0.8 (U12); landing '
         'dip clips the leg 0.2 (rigid legs); low blades level (grip)')
