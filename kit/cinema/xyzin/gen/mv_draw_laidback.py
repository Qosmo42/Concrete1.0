"""GS_Draw_LaidBack: the laid-back character draws the greatsword from the back mount (movement + hits set).
Reference: MixamoRef 'Unarmed Equip Underarm' (75 f).

    python3 critic/gs_review.py mv_draw_laidback GS_Draw_LaidBack ../mv        (PYTHONPATH=gen:ref:critic)
    python3 gen/mv_draw_laidback.py                                            (self-check: seams, grab, floor, gates)

What the reference is: an unarmed equip from a low holster. Hanging arms (f0) -> the right hand reaches back behind the right
hip (f8-26, swing to -30, hand 0.8 behind the shoulder line) -> grabs (hold f26-34) -> swings the arm out to the right side
low (f44-56, hand 1.4 out, ~1 below the shoulder) and forward-down into a ready stance (f60-74: hand out front-right, swing
+13, out 35); the chest turns right 30 (hips 40), the hips sink 0.29 and the chest leans 10 forward. No weapon in the file.

What GS_Draw_LaidBack is (v2): a lazy one-handed draw over the shoulder that lets the sword fall. Blocked by eye (U26: nothing
driven from the Mixamo joints), from GS_Sheathed_LaidBack key 0 to GS_Idle_LaidBack key 0 exactly. The hilt sits above the
right shoulder (back mount), so the reach goes UP: the lazy right hand comes up the front and takes the hilt by the pommel
(f40); the shoulder hitches under the weight as the weld tweens to the hand (f42-54) and the hand rolls out over the
shoulder, so the blade swings OFF the back, away from it, and hangs behind the shoulder (f52); then the arm just drops down
the right side and forward with the blade trailing behind (the reference's low out-to-the-side then forward-down swing; the
arm passes horizontal once, ~f64, detached down like a forearm), the tip lands on the floor behind (f72, the body sinks into
the catch) and slides round to the armed idle's rest spot (f98) as the arm settles forward-down. The left hand stays behind
the head (the laid-back read from the back camera) until the tip is down, then flops down the back (f83-105); the head hangs
and lolls, nods as the tip lands, then rolls into the armed idle's tilt.

How the sword moves (the fixed grip keeps the blade 100 deg from the arm): from the grab on, every key sets the blade's
azimuth, where the arm points relative to it (signed heading offset X: -40 on the hilt, 0 = arm in the blade's vertical
plane over the shoulder, 143 = forward-down as in the idle) and how high its lowest point is (falling to the floor); the
blade's elevation and the arm's come out of the grip cone exactly. Keys every 2-4 f, so the in-betweens stay on the cone.
Why over the shoulder and down the side: at the hilt the arm can only sit on the inner side of the blade (every outer grab
puts the forearm 0.27-0.36 through the mounted crossguard/blade, back mount v4), and with the blade trailing behind, a low arm needs X ~100+
(the arm forward); so the arm has to pass over the top (X = 0, where it is no higher than on the hilt) and come down outside.
A drop down the back (the reference's back-low path) swings the blade to the left, behind both legs, and back again.

Helpers (module-local, no shared file touched): on_handle / approach / slide / grab (fist on the back handle), held / key_x
(the sword in hand, on the grip cone, lowest edge at a height), _floor (per-frame drag: keeps the edge on the floor between
keys, as gs_persona_laidback._pin_tip keeps its tip), the head roll in the builder, sword_in_body (the whole sword INCLUDING
the crossguard vs every part on every frame: the weapon_in_body gate, slam2.weapon_in_body, leaves the crossguard out).
"""
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.optimize import brentq
from scipy.spatial.transform import Rotation as Rot

from gsword import *          # noqa: F401,F403  (frames, CLIPS, LH, REF, LOOPS, NOTES, ANCHORS, W ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G
import m1
import slam2 as S
import gs_persona_laidback as LB          # the two stances (read only)

NAME = 'GS_Draw_LaidBack'


def _copy(p): return {g: [float(x) for x in v] for g, v in p.items()}


START = _copy(G.CLIPS[LB.NAME_S][0][0][1])      # key 0 of GS_Sheathed_LaidBack (sword on the back)
END = _copy(G.CLIPS[LB.NAME][0][0][1])          # key 0 of GS_Idle_LaidBack (sword in hand, tip resting on the floor)
ROLL0, ROLL1 = LB.HR_KEYS_S[0][1], LB.HR_KEYS[0][1]    # head roll of the two stances (-6 lolled right, +13 counter-tilt left)
TIP_Y = LB.TIP_Y                                 # the resting edge's height (the armed idle's)


def P(base=None, **over):
    """pose from START (or base) with per-group overrides (None keeps the value)"""
    b = _copy(base or START)
    for g, v in over.items():
        for i, x in enumerate(v):
            if x is not None: b[g][i] = float(x)
    return b


# ------------------------------------------------------------------ arm angle branches
def equiv(v, side):
    """the same arm rotation as another Euler triple: Rx(sw)Rz(t)Ry(tw) == Rx(sw-180)Rz(180-t)Ry(tw+180), t = -inw (R) / +inw (L)"""
    sw, inw, tw = v[:3]
    return [sw - 180, (-180 - inw) if side == 'R' else (180 - inw), tw + 180] + list(v[3:])


def near(prev, v, side):
    """the Euler triple for arm v (same rotation) closest to prev: both branches, each angle wrapped by 360"""
    best, bd = None, 1e9
    for c in (list(v), equiv(v, side)):
        c = [c[i] + 360 * round((prev[i] - c[i]) / 360) if i < 3 else c[i] for i in range(len(c))]
        d = sum(abs(c[i] - prev[i]) for i in range(3))
        if d < bd: best, bd = c, d
    return best


def arm_of(u):
    """(swing, inward) of a right arm pointing along torso-space direction u (shoulder -> hand)"""
    u = np.asarray(u, float) / np.linalg.norm(u)
    return float(np.degrees(np.arctan2(-u[2], -u[1]))), float(-np.degrees(np.arcsin(np.clip(u[0], -1, 1))))


def dir_of(ra):
    """torso-space direction (shoulder -> hand) of right-arm angles"""
    return m1.Rx(ra[0]) @ m1.Rz(-ra[1]) @ np.array([0, -1.0, 0])


# ------------------------------------------------------------------ the right fist on the back handle
def on_handle(q, t):
    """detach the keyed right arm so its fist (0.8 down the arm from its centre, where gs_review.hand_to_handle measures it)
    sits on the back-mounted handle at t studs from the mount's grip point (- = toward the pommel)"""
    RT, Tc = G._RT(q['T']), np.array([q['T'][3], 3 + q['T'][4], q['T'][5]]); sw, inw, tw = q['RA'][:3]
    Rl = RT @ m1.Rx(sw) @ m1.Rz(-inw) @ m1.Ry(tw); Rn = RT @ m1.Rx(sw) @ m1.Rz(-inw)
    want = Tc + RT @ G.BACK_GRIP + (RT @ G.BACK_DIR) * t
    off = RT.T @ (want - Rl @ np.array([0, -0.8, 0]) - Rn @ np.array([0.5, -0.5, 0]) - Tc) - m1.JOINT['RA']
    q['RA'][3:6] = [float(-off[0]), float(off[1]), float(off[2])]
    return q


def approach(q, dist):
    """the grab pose with the arm drawn back `dist` studs along its own axis (hand short of the handle): the last frames
    before the grab extend the hand onto the handle, so the handle enters through the fist (weapon_in_arms)"""
    u = dir_of(q['RA']); r = list(q['RA']); r[3] += dist * u[0]; r[4] -= dist * u[1]; r[5] -= dist * u[2]
    return P(q, RA=r)


def slide(q, dist):
    """the grab pose with the arm moved `dist` studs along the back-mounted blade (toward the guard): the fist slides down
    the handle and stays on its line"""
    r = list(q['RA']); d = G.BACK_DIR / np.linalg.norm(G.BACK_DIR)
    r[3] -= dist * d[0]; r[4] += dist * d[1]; r[5] += dist * d[2]
    return P(q, RA=r)


# the in-hand blade at the grab points back-left-down, OFF the back (critic r1, tech: aimed along the mount, the weld's tween
# turned the sword 89 deg about its own blade against the back and the crossguard went 0.43 into the upper back)
G_EL, G_AZ, G_ARM = -50.0, 135.0, (200.0, 30.0)


def grab(T, t, prev, **over):
    """hand on the hilt: arm placed for the in-hand blade (G_EL, G_AZ) nearest G_ARM, fist on the back handle at t"""
    q = aim(P(T=T, **over), G_EL, G_AZ, arm=G_ARM, follow=False, tag='grab')
    q['RA'] = near(prev, q['RA'], 'R')
    return on_handle(q, t)


# ------------------------------------------------------------------ the sword in hand
def held(base, el, az, u, prev, det, tag=''):
    """sword in hand: blade exactly at (el, az) (aim), the arm nearest torso-space direction u; Euler branch nearest prev"""
    q = aim(base, el, az, arm=arm_of(u), follow=False, tag=tag)
    q['RA'] = near(prev, q['RA'], 'R')
    q['RA'][3:6] = list(det)
    return q


def low_y(q):
    """lowest point of the hand-held sword for one pose (studs above the floor)"""
    m1._PCH.clear(); Pz = m1.build([(0, q, 'lin'), (1, q, 'lin')])[0]; G.untwist_right(Pz)
    return float(S.weapon_points(Pz, W)[:, 1].min())


def arm_x(T, el, az, X):
    """torso-space direction of a right arm on the grip cone of the blade (el, az world: 100 deg from it) whose world heading
    is az + X deg (X: 0 = the arm in the blade's vertical plane on its side, over the top; ~143 = forward-down, blade behind)"""
    e, Xr = np.radians(el), np.radians(X)
    A, B, C = np.cos(e) * np.cos(Xr), np.sin(e), np.cos(np.radians(G.THETA))
    r = np.hypot(A, B)
    if abs(C / r) > 1: return None
    a = np.arctan2(B, A) + np.arccos(C / r); b = np.radians(az + X)
    return G._RT(T).T @ np.array([-np.sin(b) * np.cos(a), np.sin(a), -np.cos(b) * np.cos(a)])


def key_x(base, X, az, y, prev, det, tag):
    """sword in hand at azimuth az, the arm at heading offset X on the grip cone, the blade's elevation (and so the arm's)
    set by bisection so that the sword's lowest point is at height y"""
    lo, hi = -85.0, -5.0
    for _ in range(22):
        el = 0.5 * (lo + hi); u = arm_x(base['T'], el, az, X)
        if u is None: lo = el; continue
        q = held(base, el, az, u, prev, det); G.AIM_LOG.pop()
        lo, hi = (el, hi) if low_y(q) < y else (lo, el)
    return held(base, hi, az, arm_x(base['T'], hi, az, X), prev, det, tag)


def sched(anchors, f):
    """PCHIP through (frame, value or list) anchors, evaluated at frame f (flat outside)"""
    xs = np.array([x for x, _ in anchors], float); ys = np.array([np.atleast_1d(v) for _, v in anchors], float)
    v = PchipInterpolator(xs, ys, axis=0)(np.clip(f, xs[0], xs[-1]))
    return [float(x) for x in v] if v.size > 1 else float(v[0])


# ------------------------------------------------------------------ timing (60 fps)
F_ON = 40          # fist arrives on the hilt
BLEND = 14
F_GRAB = 54        # last frame of the back mount range: fully on the back to f41, the weld tweens to the hand over f42-54
F_SWITCH = 52      # the sword hangs off the hand behind the shoulder (arm in the blade's vertical plane) ...
F_TOUCH = 72       # ... the arm drops down the side and forward, the tip lands on the floor behind ...
F_LAND = 98        # ... and slides round to its rest spot as the arm settles: right arm on the end pose
F_LA = 83          # the left hand leaves the back of the head ...
F_END = 105        # ... left arm and head settled
N = 110            # last frame (= END)
T_GRAB = -0.5      # where the fist takes the handle (studs from the mount's grip point, - = toward the pommel): by the pommel
SLIDE = 0.15       # the fist slides this far down the handle while it still holds it on the back (critic r1: 0.25 sank the
                   # forearm 0.34 into the shoulder top)
LA_MID = [-128, 26, -58, -0.28, -0.04, 0.32]     # the left arm on its way down the back ...
LA_LOW = [-58, 12, -20, -0.25, -0.1, 0.15]       # ... nearly hanging, settles on the idle's by F_END
DRAG = []          # per-frame floor correction of the last build (deg, for the report)

# Sword in hand, from the roll-out to the rest. X = heading offset of the arm from the blade's azimuth (-40 on the hilt,
# 0 = the arm in the blade's vertical plane over the shoulder, 143 = forward-down as in the idle). The blade hangs steeper
# as it slides off the back (lowest point 0.7 -> 0.4), so the arm passes over the shoulder no higher than on the hilt
# (critic r1: it rose to +50 and held there); then X grows fast and the arm drops down the side and forward (it passes
# horizontal once, ~f63, lowered: detach down, a forearm) while the tip falls to the floor (F_TOUCH) and slides round.
SWORD_F = [49] + list(range(F_SWITCH, F_TOUCH, 2)) + [F_TOUCH, 76, 80, 84, 88, 92]
SX = [(45, None), (49, -22), (F_SWITCH, 0), (54, 22), (56, 42), (58, 60), (60, 75), (62, 88), (64, 98), (66, 106), (68, 112),
      (70, 117), (F_TOUCH, 121), (80, 131), (88, 138), (F_LAND, 142.7)]
SY = [(45, 0.70), (49, 0.58), (F_SWITCH, 0.45), (55, 0.33), (58, 0.27), (61, 0.21), (64, 0.15), (67, 0.09), (70, 0.04),
      (F_TOUCH, TIP_Y)]
# blade azimuth (world, + = left): off the back (135 at the grab) round behind to the rest (215); the slide eases into it
# (critic r1, tech: the old drag's last step was its biggest, 15 -> 0.8 studs/s in 4 f)
AZ = [(45, 136), (49, 141), (F_SWITCH, 147), (55, 155), (58, 163), (61, 171), (64, 178), (67, 185), (70, 191), (F_TOUCH, 195),
      (80, 203.5), (86, 209), (92, 213), (F_LAND, 215)]
DET = [(45, None), (F_SWITCH, (-0.55, -0.38, -0.05)), (57, (-0.48, -0.52, -0.02)), (62, (-0.42, -0.70, 0.0)),
       (67, (-0.36, -0.58, 0.0)), (F_TOUCH, (-0.30, -0.34, 0.0)), (80, (-0.22, -0.22, 0.0)), (88, (-0.16, -0.12, 0.0)),
       (F_LAND, (-0.1, -0.05, 0.0))]
# torso: hitch on the hilt, then sinks and rolls into the sword's weight as it slides off and as the tip lands (critic r1:
# the body ignored both; the right leg reaches 0.13 into the torso at the deepest dip, gate 0.15), recovers through the slide
TS = [(45, [-33.5, -2.5, 1.0, 0.23, 0.04, 0.05]), (49, [-32.6, -2.4, -1.0, 0.234, 0.03, 0.048]),
      (F_SWITCH, [-31.6, -2.2, -3.4, 0.24, 0.0, 0.046]), (56, [-30.6, -1.6, -5.6, 0.247, -0.035, 0.043]),
      (60, [-30.0, -1.2, -6.6, 0.253, -0.05, 0.04]), (66, [-29.4, -0.8, -7.0, 0.258, -0.05, 0.037]),
      (F_TOUCH, [-28.8, -0.5, -7.4, 0.264, -0.06, 0.035]), (75, [-28.4, -0.3, -7.5, 0.267, -0.066, 0.033]),
      (80, [-27.8, -0.2, -7.2, 0.268, -0.058, 0.031]), (88, [-26.4, -0.8, -6.5, 0.266, -0.04, 0.03]), (F_LAND, END['T'])]
HS = [(45, [2, -27]), (F_SWITCH, [0, -24]), (60, [-3, -23]), (66, [-7, -23.5]), (F_TOUCH, [-11, -24.5]), (76, [-12, -25.5]),
      (82, [-8, -25]), (90, [1, -21.5]), (F_LAND, [10, -19])]
# left arm: behind the head until F_LA, then slides off the back of the head and flops down the back to hang (it never
# rises: critic r1, the drop over the head first lifted it 44 -> 68 deg and was the fastest left-arm move of the set)
LAS = [(F_LA, None), (89, LA_MID), (96, LA_LOW), (F_END, END['LA'])]


def draw_keys():
    LA0 = START['LA']
    TA = [-25.5, -2.8, -4.5, 0.25, -0.01, 0.03]      # straightens as the arm starts up
    TB = [-29.0, -3.8, -3.0, 0.23, 0.0, 0.04]        # reach: right shoulder back, lean back a hair
    k = [(0, P())]
    # reach: the lazy hand comes up the front and takes the hilt by the pommel (stretched 26 -> 32 f, critic r1)
    g = grab(TB, T_GRAB, [215, 10, 42], H=[4, -21])
    k.append((8, P(T=[-24.5, -2.3, -5.3, 0.255, -0.015, 0.03], H=[10.5, -15], RA=[10, -3, 5, -0.1, -0.12, 0.03])))
    k.append((17, P(T=TA, H=[11, -16], RA=[55, 6, 16, -0.12, -0.22, -0.15])))       # the hand comes up close in front:
    k.append((25, P(T=TA, H=[10, -18], RA=[122, 12, 28, -0.15, -0.38, -0.35])))     # the shoulder end drops and rolls
    k.append((32, P(T=TB, H=[7, -20], RA=[180, 18, 22, -0.28, -0.36, -0.3])))       # forward (a bent elbow on the arm)
    k.append((37, approach(P(g, H=[5, -21]), 0.2)))
    k.append((F_ON, g))
    # the hand on the hilt (sword on the back to f41): it settles down the handle and the shoulder hitches up and back under
    # the weight as the weld starts to tween (critic r1: the hold sat still for 16 f); hand and mount are both torso-relative,
    # so the fist stays on the handle
    k.append((42, P(slide(g, 0.05), T=[-30.5, -3.3, -2.0, 0.23, 0.01, 0.046], H=[4, -23])))
    gh = P(slide(g, SLIDE), T=sched(TS, 45), H=sched(HS, 45))
    k.append((45, gh))
    sx = [(f, v if v is not None else _x_of(gh)) for f, v in SX]
    dets = [(f, v if v is not None else gh['RA'][3:6]) for f, v in DET]
    prev = gh
    for f in SWORD_F:      # keys every 3-4 f on the grip cone (the in-betweens stay on it)
        q = key_x(P(gh, T=sched(TS, f), H=sched(HS, f)), sched(sx, f), sched(AZ, f), sched(SY, f) if f < F_TOUCH else TIP_Y,
                  prev['RA'], sched(dets, f), 'touch' if f == F_TOUCH else f'sword{f}')
        k.append((f, q)); prev = q
    ra_end = near(prev['RA'], END['RA'], 'R')
    k.append((F_LAND, P(END, H=sched(HS, F_LAND), RA=ra_end)))
    end = P(END, RA=ra_end)
    k += [(F_END, end), (N, end)]
    las = [(f, v if v is not None else LA0) for f, v in LAS]
    out, prev_la = [], LA0
    for f, q in sorted(k, key=lambda x: x[0]):
        q['LA'] = list(LA0) if f <= F_LA else near(prev_la, sched(las, f), 'L')
        prev_la = q['LA']; out.append((f, q, 'lin'))
    return out


def _heading_x(q):
    """(sin, cos) of the signed heading offset of the keyed right arm from its in-hand blade's azimuth (world)"""
    T = q['T']; RT = G._RT(T)
    u = RT @ dir_of(q['RA']); d = G.weapon_dir(T, q['RA'])
    hu, hd = np.arctan2(-u[0], -u[2]), np.arctan2(-d[0], -d[2])
    return np.sin(hu - hd), np.cos(hu - hd)


def _x_of(q): return float(np.degrees(np.arctan2(*_heading_x(q))))


X_END = _x_of(END)


# head roll (deg, + = top to its left): stays lolled right while the left hand is behind the head, then rolls into the armed
# idle's counter-tilt as the left hand drops
HR = [(0, ROLL0), (37, -5), (45, -3), (F_SWITCH, -6), (F_TOUCH, -8), (F_LA, -6.5), (92, 2), (F_END, ROLL1), (N, ROLL1)]


def _floor(fr, f0, f1):
    """the drop and the drag: from f0 the sword is kept off the floor, from F_TOUCH to f1 its lowest edge rides the floor
    (TIP_Y). Per frame the right arm with the sword turns about its shoulder joint on the horizontal axis across the blade by
    the small angle that does it (the keys are already there; this removes the in-between drift). The arm is handled as
    gsword.frames will leave it (untwisted), as gs_persona_laidback._pin_tip does."""
    out = []
    for i in range(f0, f1 + 1):
        Pz = fr[i]; T, RT = Pz['Torso']; piv = T + RT @ S.SH_R
        U = dict(Pz); G.untwist_right(U); c, R = U['Right Arm']
        ax = np.cross(S.grip_axes(U, W)[1], [0, 1.0, 0]); ax /= np.linalg.norm(ax)

        def turned(a):
            Rq = Rot.from_rotvec(ax * np.radians(a)).as_matrix(); return piv + Rq @ (c - piv), Rq @ R

        def low(a):
            V = dict(U); V['Right Arm'] = turned(a); return S.weapon_points(V, W)[:, 1].min() - TIP_Y
        if i < F_TOUCH and low(0.0) >= 0: out.append(0.0); continue      # falling: only kept off the floor
        a = brentq(low, -30, 30); c2, R2 = turned(a); out.append(a)
        sw, b, _tw = Rot.from_matrix(RT.T @ R2).as_euler('XZY', degrees=True)      # undo the shift untwist_right adds back
        Pz['Right Arm'] = (c2 - (RT @ m1.Rx(sw) @ m1.Rz(b) - R2) @ np.array([0.5, -0.5, 0]), R2)
    return out


def _build():
    """m1.build + the floor pass + the head roll (pivot at the neck, same lag as the head's yaw/pitch)"""
    keys_, lag = G.CLIPS[NAME]
    m1._PCH.clear()
    fr = m1.build(keys_, lag)
    DRAG[:] = _floor(fr, F_SWITCH, F_LAND + lag['Tch'][2])      # + the torso roll's lag
    f = np.array([k[0] for k in HR], float); v = np.array([k[1] for k in HR], float)
    hr = PchipInterpolator(np.r_[f[0] - 6, f, f[-1] + 6], np.r_[v[0], v, v[-1]])      # flat ends like m1's keys
    for i, Pz in enumerate(fr):
        T, RT = Pz['Torso']; _c, RH = Pz['Head']
        Rr = RH @ m1.Rz(float(hr(min(max(i - lag.get('H', 0), 0), N))))
        Pz['Head'] = (T + RT @ np.array([0, 1.0, 0]) + Rr @ np.array([0, 0.5, 0]), Rr)
    return fr


# ------------------------------------------------------------------ the whole sword (crossguard included) vs the body
def sword_in_body(fr):
    """{part: [max depth, frame]} of the whole sword (pommel, handle, crossguard, blade: gs_review.sword_local('Greatsword'),
    the same mesh as this set's sword) inside each body part on every frame. The right arm skips the handle in its hand;
    the arms count on every frame (on the back, in the tween and in hand)."""
    import gs_review as R
    L, nh = R.sword_local('Greatsword')
    half = dict(S.BODY_HALF, **{'Left Arm': np.array([0.5, 1.0, 0.5]), 'Right Arm': np.array([0.5, 1.0, 0.5])})
    out = {p: [0.0, None] for p in half}
    for i, Pz in enumerate(fr):
        Gp, d, e = S.grip_axes(Pz, W); pts = Gp + np.outer(L[:, 0], d) + np.outer(L[:, 1], e) + np.outer(L[:, 2], np.cross(d, e))
        for p, h in half.items():
            c, Rp = Pz[p]; q = (pts - c) @ Rp; dep = (h - np.abs(q)).min(axis=1)
            if p == 'Right Arm': dep[:nh][q[:nh, 1] < -0.6] = -1          # the handle in the hand
            if dep.max() > out[p][0]: out[p] = [round(float(dep.max()), 3), i]
    return out


NOTE = ('hilt above the shoulder (back mount): reach goes up, not back-low (hand-height RMS); stance-to-stance (persona offsets, '
        'no ready crouch, no final 30-deg right turn: ends on the idle yaw -24);\nunderarm swing = the hand drops down the side, '
        'the sword trails and falls tip-first to the floor, dragged to rest; roll dips right to -7.5 under the sword (ref rolls '
        'left to +4.5); left hand behind the head; 111 f vs 75 (lazy)')
G.add(NAME, draw_keys(), 'Unarmed Equip Underarm', lh=[], note=NOTE,
      anchors=[(0, 0), (26, F_ON), (34, 45), (50, 60), (60, 70), (74, F_LAND)])
G.SOLE.add(NAME)
G.BUILDERS[NAME] = _build
G.WEAPON_FN[NAME] = G.back_mount([(0, F_GRAB)], blend=BLEND)


if __name__ == '__main__':
    # self-check: exact seams, the fist on the handle while the sword is on the back, the sword never under the floor and
    # riding it through the drag, the whole sword (crossguard incl.) out of the body, and the movement-set gates
    import sys
    import gs_review as R
    fr = G.frames(NAME); s0 = G.frames(LB.NAME_S)[0]; e0 = G.frames(LB.NAME)[0]
    d0 = max(np.abs(fr[0][k][0] - s0[k][0]).max() + np.abs(fr[0][k][1] - s0[k][1]).max() for k in s0)
    d1 = max(np.abs(fr[-1][k][0] - e0[k][0]).max() + np.abs(fr[-1][k][1] - e0[k][1]).max() for k in e0)
    on_back = R.hand_to_handle(fr, W, range(F_ON, F_GRAB - BLEND + 1)); tween = R.hand_to_handle(fr, W, range(F_GRAB - BLEND + 1, F_GRAB + 1))
    low = np.array([S.weapon_points(Pz, W)[:, 1].min() for Pz in fr])
    g = R.gates(NAME, fr, sys.modules[__name__]); sib = sword_in_body(fr)
    print('seams: start %.1e end %.1e | hand_to_handle on the back f%d-%d %s, tween f%d-%d %s | sword low %.3f, drag %.3f-%.3f'
          % (d0, d1, F_ON, F_GRAB - BLEND, on_back, F_GRAB - BLEND + 1, F_GRAB, tween, low.min(),
             low[F_TOUCH:F_LAND + 1].min(), low[F_TOUCH:F_LAND + 1].max()))
    print({k: g[k] for k in ('weapon_in_body', 'weapon_in_arms', 'sheath_in_body', 'arm_head', 'arm_leg')}, 'sole ok', g['sole']['ok'])
    print('whole sword incl. crossguard:', sib)
    assert d0 < 1e-6 and d1 < 1e-6 and on_back[0] <= 0.15 and tween[0] <= 0.25 and low.min() >= 0
    assert np.ptp(low[F_TOUCH:F_LAND + 1]) < 1e-3
    assert max(g['weapon_in_body'], g['weapon_in_arms'][0], g['sheath_in_body'][0]) <= 0.05 and g['sole']['ok']
    assert max(v[0] for v in sib.values()) <= 0.05
    assert g['arm_head'][0] <= 0.15 and g['arm_leg'][0] <= 0.15 and g['clipping']['legs_crossing'] <= 0.05
    assert max(v[0] for v in g['peak_deg_per_frame'].values()) <= 35 and max(v[0] for v in g['jerk'].values()) <= 15
    assert all(v[0] <= 0.15 for k, v in g['clipping'].items() if k != 'legs_crossing') and max(g['planted_slide'].values()) <= 0.25
    print(NAME, len(fr), 'f ok | f_grab %d, k %d' % (F_GRAB, BLEND))
