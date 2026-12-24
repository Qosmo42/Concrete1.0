"""GS_IdleToSprint_Disciplined: from the disciplined sheathed stance into GS_Sprint_Sheathed, travelling (world space).

Reference 'Idle To Sprint' (49 f): the weight tips forward over the front (left) foot (chest 8 -> 28 by f12, hips drop),
the rear (right) foot pushes off at f20 and drives one long first stride (lands f40, 3.85 studs ahead) while the arms pump
(left forward 97, right back -40) and the left pushes off (toe-off f36, short flight), then the left swings through.
Disciplined: no wind-up, one block tipping forward from the hips, head level (eyes on the line), arms pumping straight,
square shoulders.

Contacts (60 fps; sprint frame s = f - 12, so the clip ends on sprint f36 = f0 and the loop starts from its own start):
right toe-off F_RO 14, left toe-off F_LO 25 (s13), right lands F_R 32 (= s20, the sprint's right landing), right toe-off
F_RT 42 (= s30), left lands f50 (= s2, after the clip). Legs in run v5's own parametrization (leg_ch: yaw, world swing, top
offset off its hip socket in torso space; it rebuilds the sprint's legs exactly): planted legs from m1's planted-leg solve
(leg_part), swing legs from keys / the sprint's channels, joined C1 (value and velocity) by cubic Hermite offsets.

    python3 critic/gs_review.py mv_idletosprint_disciplined GS_IdleToSprint_Disciplined ../mv     (PYTHONPATH=gen:ref:critic)
"""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.spatial.transform import Rotation as Rot, Slerp

import m1
from gsword import *          # noqa: F401,F403
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G
import gs_persona_disciplined as PD
import mv_sprint_sheathed as SP

NAME = 'GS_IdleToSprint_Disciplined'
ROOT = {NAME: False}
V = SP.SPEED / 60.0                  # sprint speed, studs per frame
F_RO, F_LO, F_R, F_RT = 14, 25, 32, 42   # right toe-off, left toe-off, right lands (= sprint f20), right toe-off (= sprint f30)
N = 48                               # last frame = sprint f36 (= its f0: the loop restarts from its own start)
PH = 36 - N                          # sprint frame at our f = f + PH
STANCE = PD.sheathed_keys()[0][1]    # GS_Sheathed_Disciplined key 0
LEGS = ('Left Leg', 'Right Leg')

# forward speed of the torso centre (studs / frame). Early on it is the lean pivoting on the hips (the centre runs ahead of
# the sockets by ~sin(pitch) - sin(7)); exactly the sprint's speed at the end.
VEL = [(0, 0.0), (6, 0.02), (12, 0.055), (18, 0.09), (25, 0.13), (32, 0.175), (37, 0.205), (42, 0.235), (46, 0.248),
       (N, V), (N + 6, V)]
_VI = PchipInterpolator(*zip(*VEL)).antiderivative()


def travel(f): return float(_VI(f) - _VI(0))


def curve(beats):
    xs = [b[0] for b in beats]; c = PchipInterpolator(xs, np.array([b[1] for b in beats], float), axis=0)
    return lambda f: c(min(max(f, xs[0]), xs[-1]))


def smooth(f, a, b):
    u = min(max((f - a) / (b - a), 0.0), 1.0); return u * u * (3 - 2 * u)


# ---------------------------------------------------------------- the sprint (raw builder frames: G.frames untwists the right arm once)
_SPR = []


def sprint_raw():
    if not _SPR: _SPR.extend(SP.build())
    return _SPR


def spr(f):
    """sprint frame for our frame f, placed in the world (moved forward by the travel)"""
    P = sprint_raw()[(f + PH) % 36]; o = np.array([0, 0, -travel(f)])
    return {k: (c + o, R) for k, (c, R) in P.items()}


def t_params(P):
    c, R = P['Torso']; y, mp, r = Rot.from_matrix(R).as_euler('YXZ', degrees=True); return [y, -mp, r, c[0], c[1] - 3, c[2]]


def a_params(P, s):
    T, RT = P['Torso']; c, Rl = P['Right Arm' if s > 0 else 'Left Arm']
    sw, b, tw = Rot.from_matrix(RT.T @ Rl).as_euler('XZY', degrees=True)
    off = RT.T @ (c - T - Rl @ np.array([s * 0.5, -0.5, 0])) - m1.JOINT['RA' if s > 0 else 'LA']
    return [sw, -s * b, tw, -s * off[0], off[1], off[2]]


def torso_R(t): return m1.Ry(t[0]) @ m1.Rx(-t[1]) @ m1.Rz(t[2])


def reattach(part, ts, to):
    """a part's pose relative to torso ts, carried onto torso to"""
    (c, R), (Ts, RTs), (To, RTo) = part, ts, to
    return To + RTo @ (RTs.T @ (c - Ts)), RTo @ RTs.T @ R


def mix(a, b, w):
    if w <= 0: return a
    if w >= 1: return b
    (ca, Ra), (cb, Rb) = a, b
    return ca + (cb - ca) * w, Slerp([0, 1], Rot.from_matrix([Ra, Rb]))(w).as_matrix()


def lerp(a, b, w): return [x + (y - x) * w for x, y in zip(a, b)]


CORN = np.array([[a, b, c] for a in (-.5, .5) for b in (-1, 1) for c in (-.5, .5)])


def leg_part(T, RT, s, off, foot, fyaw):
    """m1's planted-leg solve (sole level side to side, lowest corner on the floor) hung from the hip socket moved by off
    (torso space): U6 detach. m1 has no leg detach, so planted legs are placed here."""
    foot = np.array(foot, float); fy = foot[1]
    top = T + RT @ (np.array([s * 0.5, -1.0, 0]) + off)
    up = top - foot; d = np.linalg.norm(up); up = up / d
    wf = float(np.clip(1 - fy / 0.4, 0, 1)); Y = m1.Ry(fyaw)
    up = m1.sole_up(up, fy, fyaw, -np.degrees(Rot.from_matrix(RT).as_euler('YXZ')[1]), s, RT=RT)   # m1's own (v2: + the planted-sole easing)
    ax = np.cross([0, 1.0, 0], up)
    Ral = np.eye(3) if np.linalg.norm(ax) < 1e-8 else Rot.from_rotvec(ax / np.linalg.norm(ax) * np.arccos(np.clip(up[1], -1, 1))).as_matrix()
    R = Ral @ Y; c = foot + up
    c = c + np.array([0, wf * max(0.0, fy - (CORN @ R.T + c)[:, 1].min()), 0])
    lo = (CORN @ R.T + c)[:, 1].min()
    if lo < 0: c = c + np.array([0, -lo, 0])
    return c, R


# ---------------------------------------------------------------- legs in run v5's parametrization
def leg_ch(P, leg):
    """[yaw, swing, ox, oy, oz] of a leg block: R = Ry(yaw) @ Rx(swing) (world; swing + = foot forward), top centre = hip
    socket + (ox, oy, oz) in torso space. Exact for run v5 / the sprint (their legs are built this way); a planted leg's
    sole-flat rotation has this form too."""
    s = 1 if leg == 'Right Leg' else -1
    T, RT = P['Torso']; c, R = P[leg]
    ly = np.degrees(np.arctan2(-R[2, 0], R[0, 0])); up = m1.Ry(-ly) @ R[:, 1]
    return np.array([ly, np.degrees(np.arctan2(up[2], up[1])), *(RT.T @ (c + R[:, 1] - T) - np.array([s * 0.5, -1.0, 0]))])


def leg_from(T, RT, s, ch):
    R = m1.Ry(ch[0]) @ m1.Rx(ch[1])
    return T + RT @ (np.array([s * 0.5, -1.0, 0]) + np.asarray(ch[2:], float)) - R[:, 1], R


_SCH = {}


def sprint_ch(leg):
    """the sprint's leg channels as a periodic cubic over its 36 frames (exact on whole frames)"""
    if leg not in _SCH:
        rows = np.array([leg_ch(P, leg) for P in sprint_raw()])
        _SCH[leg] = CubicSpline(np.arange(37), rows, axis=0, bc_type='periodic')
    return _SCH[leg]


def hermite(f, fa, k, d0, d1):
    """offset that starts at d0 with slope d1 (per frame) at fa and eases to 0 (value and slope) at fa + k"""
    u = min(max((f - fa) / k, 0.0), 1.0)
    return np.asarray(d0) * (2 * u ** 3 - 3 * u ** 2 + 1) + np.asarray(d1) * k * (u ** 3 - 2 * u ** 2 + u)


# ---------------------------------------------------------------- blocked start (torso z is local: world z = z - travel)
S0 = STANCE
T_B = curve([(0, S0['T']), (5, [-5.5, 15.5, -0.8, 0, -0.05, 0]), (10, [-7, 25, -0.4, 0, -0.12, 0]), (14, [-8.5, 29, 0, 0, -0.12, 0]),
             (20, [-11.5, 32.5, 0.6, 0, -0.03, 0]), (25, [-14.5, 35.5, 1.2, 0, 0.05, 0]), (29, [-16.5, 37.8, 1.7, 0, 0.10, 0]),
             (F_R, [-17.8, 39.0, 2.0, 0.01, 0.13, 0.01])])
H_B = curve([(0, S0['H']), (5, [5.5, 14]), (10, [7, 23]), (14, [8.5, 26.5]), (20, [11, 27.2]), (25, [13.5, 27.3]), (F_R, [16, 27.3])])
RA_B = curve([(0, S0['RA']), (6, [12, -10, 0, 0, 0, 0]), (14, [6, -13, 2, -0.06, -0.03, 0.0]), (22, [-10, -18, 4, -0.11, -0.07, 0.04]),
              (28, [-15, -25, 5, -0.16, -0.09, 0.06])])      # pumps straight back; the sprint's blade flare (-33) comes in with the blend
LA_B = curve([(0, S0['LA']), (6, [24, -9, 0, 0, 0, 0]), (14, [52, -2, 1, -0.03, -0.14, -0.14]), (22, [92, 10, 2, -0.05, -0.36, -0.40]),
              (28, [112, 17, 1, -0.07, -0.44, -0.52])])
W_T, W_H, W_A = (27, 37), (26, 36), (27, 37)     # blend windows into the sprint
HEAD_FWD = SP.HEAD_FWD               # head forward on the neck as the chin comes up (sprint: crossguard clearance)

# legs: planted ones from leg_part (foot target world x, y, z + yaw; top offset in torso space)
LF0, RF0 = list(S0['LF']), list(S0['RF'])
LOF = curve([(0, [0, 0, 0]), (14, [0, 0, -0.05]), (20, [0, 0, -0.2]), (F_LO, [-0.03, -0.06, -0.38])])   # the body passes over: top rides forward
ROF0 = curve([(0, [0, 0, 0]), (F_RO, [0, 0, -0.04])])

def r_land():
    """where the first stride lands (world x, z): so that after the stance the foot is exactly where the sprint's is at its
    toe-off (s30) relative to the torso (the torso is the sprint's by then)"""
    tip = sprint_raw()[F_RT + PH]; c, R = tip['Right Leg']; b = c - R[:, 1] - tip['Torso'][0]
    return np.array([b[0], 0.0, b[2] - travel(F_RT)])


# first stride (right leg) swing keys in leg_ch channels [yaw, swing, ox, oy, oz]. R6 legs are rigid 2-stud blocks hung from
# hips ~2.0-2.2 up, so a swing foot clears the floor only by tilting (its toe edge dips first) or with the hip raised:
# toe-off with the top eased back out of the torso (back in torso space = up in the world on a pitched torso), heel lifts
# behind (-38), passes under the hip with the top 0.1 up (depth 0.1, gate 0.15; foot >= 0.15 off the floor), reaches forward
# with the top out in front of the torso (U6 detach, like the sprint's passing leg), paws back onto the floor
R_SWING = [(15, [-5.5, -12, 0.22, 0.07, 0.08]), (16, [-5, -22, 0.18, 0.04, 0.15]), (18, [-4, -38, 0.12, 0.0, 0.10]),
           (22, [-3, -5, 0.06, 0.10, -0.05]), (25, [-4, 18, 0.04, 0.10, -0.25]), (27, [-4, 31, 0.03, 0.15, -0.45]),
           (29, [-5, 38, 0.02, 0.12, -0.62])]          # the top starts 0.24 out (the stance's flat sole) and eases in
K_L, K_R = 12, 4                     # Hermite hand-off lengths into the sprint's left / right swing (both done before the end)


def torso_pass():
    """m1 frames (torso, head, arms blocked and blended into the sprint), the sprint placed in the world, torso per frame"""
    raw = sprint_raw()
    keys, S, TO = [], [], []
    for f in range(N + 1):
        Sw = spr(f); S.append(Sw); Ps = raw[(f + PH) % 36]
        ts = t_params(Ps); ts[5] -= travel(f)
        tb = list(T_B(f)); tb[5] -= travel(f)
        T = lerp(tb, ts, smooth(f, *W_T))
        wa = smooth(f, *W_A)
        LA = lerp(LA_B(f), a_params(Ps, -1), wa); RA = lerp(RA_B(f), a_params(Ps, 1), wa)
        TO.append((np.array([T[3], 3 + T[4], T[5]]), torso_R(T)))
        keys.append((f, dict(T=T, H=list(H_B(f)), LA=LA, RA=RA, LF=LF0, RF=RF0), 'lin'))
    m1._PCH.clear()
    return m1.build(keys, {}), S, TO


def build():
    fr, S, TO = torso_pass()
    land = r_land()
    planted = {'Left Leg': lambda f: leg_part(*TO[f], -1, LOF(f), [LF0[0], 0, LF0[2]], LF0[3]),
               'Right Leg': lambda f: (leg_part(*TO[f], 1, ROF0(f), [RF0[0], 0, RF0[2]], RF0[3]) if f <= F_RO else
                                       leg_part(*TO[f], 1, sprint_ch('Right Leg')(f + PH)[2:], land, float(sprint_ch('Right Leg')(f + PH)[0])))}

    def own_ch(leg, f): return leg_ch(dict(Torso=TO[f], **{leg: planted[leg](f)}), leg)

    # right first stride: C1 cubic through the planted toe-off, the swing keys and the planted landing (values and slopes)
    xs = [F_RO] + [k for k, _ in R_SWING] + [F_R]
    ys = [own_ch('Right Leg', F_RO)] + [np.array(v, float) for _, v in R_SWING] + [own_ch('Right Leg', F_R)]
    d0 = own_ch('Right Leg', F_RO) - own_ch('Right Leg', F_RO - 1); d1 = own_ch('Right Leg', F_R + 1) - own_ch('Right Leg', F_R)
    r_swing = CubicSpline(xs, np.array(ys), axis=0, bc_type=((1, d0), (1, d1)))
    # hand-offs into the sprint's own swings (value and velocity continuous)
    sl, sr = sprint_ch('Left Leg'), sprint_ch('Right Leg')
    hoL = (own_ch('Left Leg', F_LO) - sl(F_LO + PH), own_ch('Left Leg', F_LO) - own_ch('Left Leg', F_LO - 1) - sl(F_LO + PH, 1))
    hoR = (own_ch('Right Leg', F_RT) - sr(F_RT + PH), own_ch('Right Leg', F_RT) - own_ch('Right Leg', F_RT - 1) - sr(F_RT + PH, 1))

    out = []
    for f, P in enumerate(fr):
        Sw, (Tc, RT) = S[f], TO[f]
        Q = dict(P)
        hc, hR = P['Head']; k = smooth(H_B(f)[1], S0['H'][1], 27.3)
        Q['Head'] = mix((hc + RT @ np.array([0, 0, -HEAD_FWD * k]), hR), reattach(Sw['Head'], Sw['Torso'], TO[f]), smooth(f, *W_H))
        Q['Left Leg'] = planted['Left Leg'](f) if f <= F_LO else \
            leg_from(Tc, RT, -1, sl(f + PH) + hermite(f, F_LO, K_L, *hoL))
        if f <= F_RO or F_R <= f <= F_RT: Q['Right Leg'] = planted['Right Leg'](f)
        elif f < F_R: Q['Right Leg'] = leg_from(Tc, RT, 1, r_swing(f))
        else: Q['Right Leg'] = leg_from(Tc, RT, 1, sr(f + PH) + hermite(f, F_RT, K_R, *hoR))
        out.append(Q)
    spread(out)
    return out


CROSS_MAX = 0.03             # legs may overlap this much (gate 0.05)


def spread(fr):
    """legs_crossing: where the legs overlap more than CROSS_MAX the airborne leg slides outward along the torso's x (U6
    detach), eased 2 frames each side (GS_Sprint_Sheathed's spread, not periodic; planted legs never move)"""
    n = len(fr); need = {leg: np.zeros(n) for leg in LEGS}
    for f, P in enumerate(fr):
        if SP.overlap(P) <= CROSS_MAX: continue
        leg = max(LEGS, key=lambda g: SP.low(P, g)); s = 1 if leg == 'Right Leg' else -1
        out = s * P['Torso'][1][:, 0]; c, R = P[leg]; lo, hi = 0.0, 0.4
        for _ in range(24):
            m = 0.5 * (lo + hi)
            lo, hi = (m, hi) if SP.overlap(dict(P, **{leg: (c + out * m, R)})) > CROSS_MAX else (lo, m)
        need[leg][f] = hi
    for leg in LEGS:
        s = 1 if leg == 'Right Leg' else -1; e = need[leg].copy()
        for k in (1, 2):
            w = np.cos(np.pi * k / 6) ** 2
            e = np.maximum(e, w * np.maximum(np.r_[need[leg][k:], np.zeros(k)], np.r_[np.zeros(k), need[leg][:-k]]))
        for f in range(n):
            if e[f] > 0 and SP.low(fr[f], leg) > 0.03:
                c, R = fr[f][leg]; fr[f][leg] = (c + s * fr[f]['Torso'][1][:, 0] * e[f], R)


KEYF = [0, 6, 10, F_RO, 18, 23, F_LO, 28, F_R, 37, F_RT, N]
G.BUILDERS[NAME] = build
CLIPS[NAME] = ([(f, None, None) for f in KEYF], None)
LH[NAME] = []; REF[NAME] = 'Idle To Sprint'
G.SOLE.add(NAME)
G.WEAPON_FN[NAME] = G.back_mount([(0, N)])
NOTES[NAME] = ('deliberate: one block tips 7 -> 40 from the hips (= the sprint\'s lean; ref chest 28-34); roll +-3 vs ref +-18, yaw -5 -> -18 (U21, square '
               'shoulders); hips drop 0.12 vs 0.35 (rigid legs); right stride f14 -> 32 (ref 20 -> 41: no wind-up)\nlands 0.5 ahead (under '
               'the body) so the stance ends on the sprint\'s toe-off; left leg from f25, right from f42 = the sprint\'s own swings (C1 hand-offs); '
               'ref ends mid-stance (its f48 = our f39), ours on sprint f0 (pose + speed)')
ANCHORS[NAME] = [(0, 0), (12, 10), (20, F_RO), (36, F_LO), (41, F_R), (48, F_R + 7)]
ROOT_END = {NAME: tuple(np.array(sprint_raw()[0]['Torso'][0])[[0, 2]])}    # torso (x, z) off the root at the end: the sprint frame's


def check(name, mod, start):
    """self-check shared by both sprint starts: the gates (gates_all / BRIEF limits) and the exact ends the way gen/move_set.py
    exports them (root offsets from the start stance and the sprint frame it ends on, root-relative first / last frame = those
    poses), plus the hand-off velocity (the last step is the sprint's own step into that frame, the torso moving at its speed)"""
    import gs_set, gs_review as RV, critic_tools as ct
    parts = ('Torso', 'Head', 'Left Arm', 'Right Arm', 'Left Leg', 'Right Leg')
    dist = lambda A, B: max(max(np.abs(A[p][0] - B[p][0]).max(), np.abs(A[p][1] - B[p][1]).max()) for p in parts)
    rel = lambda P: {p: (P[p][0] - P['Torso'][0], P[p][1]) for p in parts}
    fr, st, sp = G.frames(name), G.frames(start)[0], G.frames(SP.NAME)
    e = min(range(36), key=lambda j: dist(rel(sp[j]), rel(fr[-1])))
    o0, o1 = tuple(st['Torso'][0][[0, 2]]), tuple(sp[e]['Torso'][0][[0, 2]])
    wf, rf, cur = gs_set.clip(name, mod.ROOT, {name: (o0, o1)})
    ends = (dist(rf[0], st), dist(rf[-1], sp[e]))
    assert ends[0] < 0.005 and ends[1] < 0.005 and abs(cur[2]).max() == 0, ends
    b = (e - 1) % 36                                                                            # the sprint frame before e (f36 = f0)
    step = lambda F, i, j, p: (F[j][p][0] - F[j]['Torso'][0]) - (F[i][p][0] - F[i]['Torso'][0])
    dv = max(max(np.abs(step(fr, -2, -1, p) - step(sp, b, e, p)).max(),
                 np.abs((fr[-1][p][1] - fr[-2][p][1]) - (sp[e][p][1] - sp[b][p][1])).max()) for p in parts)
    dT = np.abs((fr[-1]['Torso'][0] - fr[-2]['Torso'][0]) - (sp[e]['Torso'][0] - sp[b]['Torso'][0]) - np.array([0, 0, -V])).max()
    assert dv < 0.01 and dT < 0.005, (dv, dT)
    g = RV.gates(name, fr, mod); cl = g['clipping']
    assert max(v[0] for k, v in cl.items() if k != 'legs_crossing') <= 0.15 and cl['legs_crossing'] <= 0.05, cl
    assert max(v[0] for v in g['peak_deg_per_frame'].values()) <= 35 and max(v[0] for v in g['jerk'].values()) <= 15, (g['peak_deg_per_frame'], g['jerk'])
    assert g['weapon_in_body'] <= 0.05 and g['weapon_in_arms'][0] <= 0.05 and g['sheath_in_body'][0] <= 0.05, (g['weapon_in_arms'], g['sheath_in_body'])
    assert g['arm_head'][0] <= 0.15 and g['arm_leg'][0] <= 0.15 and g['sole']['ok'], (g['arm_head'], g['arm_leg'], g['sole'])
    assert max(g['planted_slide'].values()) <= 0.25 and g['lowest_corner'] >= -0.01, (g['planted_slide'], g['lowest_corner'])
    pitch = max(-Rot.from_matrix(P['Torso'][1]).as_euler('YXZ', degrees=True)[1] for P in fr)
    assert pitch <= 45, pitch                                                                   # U12: the one block never folds
    seg = 0.0                                                                                   # leg tops between frames (Roblox lerps)
    for leg in LEGS:
        p = np.array([P['Torso'][1].T @ (P[leg][0] + P[leg][1][:, 1] - P['Torso'][0]) for P in fr])
        for u in np.linspace(0, 1, 9)[1:-1]:
            d = np.array([1.0, 1.0, 0.5]) - np.abs((1 - u) * p[:-1] + u * p[1:])
            seg = max(seg, float(np.where((d > 0).all(1), d.min(1), 0).max()))
    assert seg <= 0.151, seg                                                                    # the sprint's own in-between cap
    print('%s %d f ok: starts on %s f0 (%.5f), ends on %s f%d (%.5f), hand-off step off by %.4f / torso %.4f; HRP travel z %.2f; '
          'clip %s, peak %.1f, jerk %.1f, slide %s, sole lean %s, weapon in arms %s, sheath %s, pitch max %.1f, legs between frames %.3f'
          % (name, len(fr), start, ends[0], SP.NAME, e, ends[1], dv, dT, cur[1][-1] - cur[1][0], cl, max(v[0] for v in g['peak_deg_per_frame'].values()),
             max(v[0] for v in g['jerk'].values()), g['planted_slide'], {k: g['sole'][k]['lean_max'] for k in LEGS}, g['weapon_in_arms'][0],
             g['sheath_in_body'][0], pitch, seg))
    return g


if __name__ == '__main__':
    check(NAME, __import__(__name__), PD.SNAME)
