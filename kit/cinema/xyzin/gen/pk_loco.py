"""Parkour set: ground loops. PK_Idle, PK_Walk, PK_Sprint, PK_CrouchIdle, PK_CrouchWalk (pk_base.py has the brief).

    py -3 gen/pk_loco.py        (self-check: seams, planted speed = authored speed, gates)

PK_Idle (4 s): the athletic stance breathing (2 breaths, shoulders and arms ride them), a slow weight shift, a glance along
  the route, and one character action: the right leg shaken out behind with the hands (a runner staying loose).
  Ref evade/Idle (calm, bob ~0.04) and movement/Idle1; U21 calm, U31 personality, U32 upright (pitch 6).
PK_Walk: brisk athletic walk at WalkSpeed 10 (user's pick). R6 legs are 2 studs, so 10 studs/s needs short planted contacts
  (15 f of a 44 f / 0.733 s cycle per foot: a light float between steps, like the R6 reference walks evade/Walk (0.9 s, feet
  ~9 studs/s) and haynob Walk(V2)); feet locked to the floor at exactly 10 studs/s (heel, sole, toe), U22 tuck at walk
  scale, U23 arms scaled, U21 calm torso (bob 0.05).
PK_Sprint: run v5 (gen/run5.py, the user's "Beautiful good work"), authored 15 studs/s -> plays 1.33x at SprintSpeed 20.
PK_CrouchIdle / PK_CrouchWalk: low enough for a 4.6-stud ceiling (R6 collides with Torso + Head only): torso pitched 42 with
  the hip sockets at 1.80, near standing (a lower torso pushes the rigid legs into it, U8: the sneak's lesson), head held
  level to look ahead. The walk at CrouchSpeed 8 (MovementConfig).
"""
import numpy as np
from scipy.interpolate import CubicHermiteSpline, PchipInterpolator

import m1
import pk_base as B
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # same m1 build flags as pk_base (its frames() builds every clip here; README v19)

N_IDLE = 240


def lp(keys, n):
    """periodic PCHIP: (frame, value or list) keys on a loop of n frames -> n + 1 rows (row n == row 0)"""
    keys = sorted(keys, key=lambda k: k[0] % n)
    xs = np.array([k[0] % n for k in keys], float); ys = np.array([np.atleast_1d(k[1]) for k in keys], float)
    X = np.concatenate([xs - n, xs, xs + n]); Y = np.vstack([ys, ys, ys])
    out = PchipInterpolator(X, Y, axis=0)(np.arange(n + 1)); out[n] = out[0]
    return out


def bump(f, c, w, n):
    """periodic gaussian bump at frame c, width w (frames)"""
    d = (f - c + n / 2) % n - n / 2; return np.exp(-0.5 * (d / w) ** 2)


# ------------------------------------------------------------------ PK_Idle
def idle_keys():
    n = N_IDLE; f = np.arange(n + 1); S = B.STANCE
    breath = 0.5 - 0.5 * np.cos(2 * np.pi * (f - 0) / 120)            # 0 exhaled (f0, f120) .. 1 inhaled (f60, f180)
    side = np.sin(2 * np.pi * f / n)                                    # weight over the right foot (+) then the left
    # the character action (critic r1: a toe bounce under U21's 0.05 bob can't be seen from the back camera, 0.01 studs of leg
    # motion): the right leg shaken out behind, the classic athlete staying loose (f134-184, sole toward the camera, 0.7 studs
    # of back-plane motion), weight rolled onto the planted left leg, the hands shaken out with it
    dip = np.zeros(n + 1)
    sm = lambda u: (lambda v: v * v * (3 - 2 * v))(np.clip(u, 0, 1))
    kick = sm((f - 134) / 12) * (1 - sm((f - 170) / 14))
    wig = np.sin(2 * np.pi * (f - 146) / 9) * sm((f - 142) / 6) * (1 - sm((f - 166) / 6))
    shake = np.sin(2 * np.pi * (f - 138) / 11) * np.clip(1 - np.abs(f - 157) / 22, 0, 1)
    shake = shake * (1 - 0.5 * (np.abs(f - 157) / 22) ** 2)
    look = lp([(0, 5.0), (70, 5.0), (96, -16.0), (128, -14.0), (150, 5.0), (210, 14.0)], n)[:, 0]   # scanning the route (r1: wider)
    nod = lp([(0, -3.0), (96, -1.0), (150, -4.5), (200, -2.5)], n)[:, 0]
    keys = m1.Loop()
    for i in range(n + 1):
        T = list(S['T']); T[1] += -1.0 * breath[i] + 0.4; T[2] += -1.0 * side[i]; T[3] += 0.035 * side[i]
        T[4] += 0.03 * breath[i] + dip[i]; T[0] += 1.5 * side[i]
        T[2] += 1.2 * kick[i]; T[3] += -0.015 * kick[i]
        RF = list(S['RF']); RF[1] += 0.45 * kick[i]; RF[2] += 1.15 * kick[i]; RF[0] += 0.10 * kick[i] * wig[i]
        RA = list(S['RA']); LA = list(S['LA'])
        for A, k in ((RA, 1), (LA, -1)):
            A[4] += 0.05 * breath[i] + 0.5 * dip[i]; A[0] += -2.0 * breath[i]
            A[1] += 9.0 * k * shake[i]; A[0] += 4.0 * abs(shake[i]); A[3] += 0.04 * breath[i]
        H = [look[i] - 1.5 * side[i], nod[i] + 1.2 * breath[i]]
        keys.append((i, dict(T=T, H=H, RA=RA, LA=LA, LF=list(S['LF']), RF=RF), 'lin'))
    keys[n] = (n, keys[0][1], 'lin')
    return keys


def build_idle():
    m1._PCH.clear(); fr = m1.build(idle_keys(), {'H': 3, 'RA': 1, 'LA': 2}); m1._PCH.clear()
    fr[-1] = dict(fr[0]); return fr


# ------------------------------------------------------------------ gaits (walk, crouch walk): feet locked to the floor
class Gait:
    """one periodic gait. Torso rows (yaw, pitch, roll, x, y, z) per frame; feet planted ST frames each at exactly V studs/f
    (the contact edge locked: heel, sole, toe), swing keyed on Hermite splines; U22 tuck detach on the back swing."""

    def __init__(s, N, V, ST, L_ON, T_rows, spread, fyaw, tuck, tuck_at, pas, reach, peel=(3, 0.18),
                 tuck_drop=0.2, tuck_fwd=0.3, tuck_a0=30.0):
        s.N, s.V, s.ST, s.T = N, V, ST, T_rows
        s.ON = {'L': L_ON, 'R': (L_ON + N // 2) % N}
        s.spread, s.fyaw, s.tuck, s.tuck_at, s.pas, s.reach, s.peel = spread, fyaw, tuck, tuck_at, pas, reach, peel
        s.tuck_drop, s.tuck_fwd, s.tuck_a0 = tuck_drop, tuck_fwd, tuck_a0
        s.SOCK = {k: s._socket_mean(k) for k in 'LR'}

    def RT(s, t): return m1.Ry(t[0]) @ m1.Rx(-t[1]) @ m1.Rz(t[2])

    def _socket_mean(s, side):
        sg = 1 if side == 'R' else -1
        return np.mean([np.array([t[3], 3 + t[4], t[5]]) + s.RT(t) @ np.array([sg * 0.5, -1.0, 0]) for t in s.T], axis=0)

    def _circ(s, side, f, ang, dang=0.0):
        a, da = np.radians(ang), np.radians(dang); h = s.SOCK[side][1]
        return (f, 2 * np.sin(a), max(h - 2 * np.cos(a), 0.0), 2 * np.cos(a) * da, 2 * np.sin(a) * da)

    def stance_z(s, side, corr=None):
        return np.array([-0.5 * s.V * s.ST + s.V * a + (corr[a] if corr is not None else 0.0) for a in range(s.ST + 1)])

    def swing_keys(s, side, zs):
        on = s.ON[side]; off = on + s.ST; f0 = off; f1 = on + s.N
        v = s.V; pf, py = s.peel[:2]; pz = s.peel[2] if len(s.peel) > 2 else 1.0
        # peel: the heel flicks up fast while the foot drifts back slower than the floor (a leg that rotates back with
        # its toe still low drags the toe edge along the floor: its corner sits 0.5 sin(tilt) under the bottom centre)
        k = [(f0, zs[-1], 0.0, v, 0.03), (f0 + pf, zs[-1] + pf * v * pz, py, v * pz, 0.07),
             s._circ(side, f0 + s.tuck_at, s.tuck)]
        pf_, py_ = s.pas; k.append((f0 + pf_, 0.0, py_, -0.22 * (s.N / 44.0) ** -1 * (s.V / (10 / 60)), 0.0))
        rf, rz, ry = s.reach; k.append((f1 - rf, zs[0] - rz, ry, 0.0, -0.02))
        k.append((f1, zs[0], 0.0, v, -0.04))
        return k

    def foot_rows(s, side, corr=None):
        zs = s.stance_z(side, corr); k = s.swing_keys(side, zs); on = s.ON[side]
        fk = np.array([x[0] for x in k], float)
        hz = CubicHermiteSpline(fk, [x[1] for x in k], [x[3] for x in k]); hy = CubicHermiteSpline(fk, [x[2] for x in k], [x[4] for x in k])
        sx, sz = s.SOCK[side][0], s.SOCK[side][2]; rows = []
        for t in range(s.N + 1):
            a = (t - on) % s.N
            if a <= s.ST: z, y = zs[a], 0.0
            else:
                u = k[0][0] + (a - s.ST); z, y = float(hz(u)), max(float(hy(u)), 0.0)
            rows.append([sx + s.spread[side], y, sz + z, s.fyaw[side]])
        return np.array(rows)

    def keys(s, upper, corr=None):
        """upper(f) -> (H, RA, LA) per frame"""
        corr = corr or {}
        LF, RF = s.foot_rows('L', corr.get('L')), s.foot_rows('R', corr.get('R'))
        out = m1.Loop()
        for f in range(s.N + 1):
            H, RA, LA = upper(f)
            out.append((f, dict(T=list(s.T[f]), H=H, RA=RA, LA=LA, LF=list(LF[f]), RF=list(RF[f])), 'lin'))
        out[s.N] = (s.N, out[0][1], 'lin')
        return out

    def raw(s, upper, corr=None, lag=None):
        m1._PCH.clear(); fr = m1.build(s.keys(upper, corr), lag or {}); m1._PCH.clear(); return fr

    def _edge(s, P, leg, side):
        c, R = P[leg]
        heel, toe = c + R @ np.array([0, -1.0, 0.5]), c + R @ np.array([0, -1.0, -0.5])
        sgn = 1.0 if heel[1] <= toe[1] else -1.0; e = heel if sgn > 0 else toe
        return e[2], (c + R @ np.array([0, -1.0, 0]))[2] + sgn * 0.5 * np.cos(np.radians(s.fyaw[side]))

    def lock(s, upper, lag=None, iters=3):
        """rocker lock (mv_walk_laidback.lock): the contact edge moves back at exactly V through the stance"""
        corr = {'L': np.zeros(s.ST + 1), 'R': np.zeros(s.ST + 1)}
        for _ in range(iters):
            fr = s.raw(upper, corr, lag)
            for side, leg in (('L', 'Left Leg'), ('R', 'Right Leg')):
                on = s.ON[side]
                for a in range(s.ST + 1):
                    ez, ezf = s._edge(fr[(on + a) % s.N], leg, side); corr[side][a] = ezf - ez
        return corr

    def tuck_off(s, R, a):
        sm = lambda u: (lambda v: v * v * (3 - 2 * v))(np.clip(u, 0, 1))
        ax = R @ np.array([0, -1.0, 0]); wd = sm((np.degrees(np.arctan2(ax[2], -ax[1])) - s.tuck_a0) / (s.tuck - s.tuck_a0))
        wf = max(wd, sm(a / s.tuck_at)) if a <= s.tuck_at else wd
        return np.array([0, -s.tuck_drop * wd, -s.tuck_fwd * wf])

    def build(s, upper, lag=None, start=0):
        corr = s.lock(upper, lag); fr = s.raw(upper, corr, lag)
        for side, leg in (('L', 'Left Leg'), ('R', 'Right Leg')):
            on = s.ON[side]; off = on + s.ST
            for i, P in enumerate(fr):
                a = (i - off) % s.N
                if a == 0 or a >= s.N - s.ST: continue
                c, R = P[leg]; P[leg] = (c + s.tuck_off(R, a), R)
                B.floor_clamp(P, leg)            # the tuck drop is applied after m1's floor clamp: keep the toe out of the floor
        fr = fr[start:s.N] + fr[:start]
        return fr + [dict(fr[0])]


BOT = np.array([[sx * 0.5, -1.0, sz * 0.5] for sx in (-1, 1) for sz in (-1, 1)])


def planted_speed(fr):
    """per leg: (frames on the floor, min / max backward speed of the sole's contact point, studs/s) (mv_walk_laidback)"""
    out = {}
    for leg in ('Left Leg', 'Right Leg'):
        v = []
        for P0, P1 in zip(fr[:-1], fr[1:]):
            (c0, R0), (c1, R1) = P0[leg], P1[leg]; y0, y1 = (BOT @ R0.T + c0)[:, 1], (BOT @ R1.T + c1)[:, 1]
            if y0.min() > 0.005 or y1.min() > 0.005: continue
            loc = BOT[y0 <= y0.min() + 0.03].mean(0); v.append(((R1 @ loc + c1) - (R0 @ loc + c0))[2] * 60)
        out[leg] = (len(v), round(float(min(v)), 3), round(float(max(v)), 3)) if v else (0, 0, 0)
    return out


def tuck(fr):
    """U22 per leg at its tuck: (deg back, leg top drop, forward, foot behind the torso centre)"""
    out = {}
    for leg, s in (('Left Leg', -1), ('Right Leg', 1)):
        best = None
        for P in fr:
            c, R = P[leg]; T, RT = P['Torso']; ax = R @ np.array([0, -1.0, 0]); a = np.degrees(np.arctan2(ax[2], -ax[1]))
            if (BOT @ R.T + c)[:, 1].min() < 0.03 or (best and a <= best[0]): continue
            top = RT.T @ (c - ax - T) - np.array([s * 0.5, -1.0, 0])
            best = (round(float(a), 1), round(float(-top[1]), 3), round(float(-top[2]), 3), round(float((c + ax - T)[2]), 2))
        out[leg[0]] = best
    return out


# ------------------------------------------------------------------ PK_Walk (WalkSpeed 10)
W_N, W_V, W_ST, W_LON = 44, 10.0 / 60, 15, 4      # 0.733 s cycle (2.73 steps/s); planted 15 f per foot; L heel strike f4
W_PITCH = 7.5


def walk_torso():
    N = W_N; f = np.arange(N + 1); Ls = W_LON; Rs = Ls + N // 2
    ph = lambda c: 2 * np.pi * (f - c) / N
    yaw = -4.0 + 9.0 * np.cos(ph(Ls + 2))                  # twists toward the forward leg (left leg forward at L strike -> +)
    step = 2 * np.pi * (f - Ls) / (N / 2)                  # per step: 0 at each heel strike
    pitch = W_PITCH + 1.0 * np.cos(step - 0.9)
    side = np.cos(ph(Ls + W_ST / 2 + 1))                   # + over the left foot (mid-stance L)
    roll = 1.4 * side
    sway = -0.03 * side
    bob = 0.0 - 0.05 * (0.5 + 0.5 * np.cos(step - 0.6))    # low just after each heel strike, high at passing
    return np.column_stack([yaw, pitch, roll, sway, bob - 0.02, np.zeros(N + 1)])


WALK = Gait(W_N, W_V, W_ST, W_LON, walk_torso(), spread={'L': 0.0, 'R': 0.0}, fyaw={'L': 0.0, 'R': 0.0},
            tuck=54.0, tuck_at=9, pas=(16, 0.12), reach=(4, 0.12, 0.16), peel=(3, 0.40, 0.5), tuck_a0=46.0)
# ^ critic r1: tuck_a0 38 started the tuck drop while the peel was still lifting the heel: the toe touched back down for 2 f
W_ARM = {'fwd': 38.0, 'back': -26.0}


def walk_upper(f):
    N = W_N; Ls = W_LON; t = W_WALK_T[f]
    # contralateral arms: right arm peaks forward between the left leg's reach and its strike (critic r1: 7 f late before,
    # arm RMS vs evade/Walk 24 / 28 -> 11 / 16), forward swing bigger (U23 scaled)
    u = np.cos(2 * np.pi * (f - Ls + 2) / N)
    def arm(k):
        a = max(k, 0); b = max(-k, 0)
        sw = W_ARM['fwd'] * a + W_ARM['back'] * b
        # carried a little out (athletic, and the arm clears the same-side leg where they pass at the hip: blocks touch at x 1.0)
        return [sw + 6.0, 6.0 * a - 12.0 * b - 5.0, 0.0, -0.04 - 0.04 * b, -0.22 * a, -0.12 * a + 0.05 * b]
    RA, LA = arm(u), arm(-u)
    H = [-0.6 * (t[0] + 4.0) + 3.0, -4.0 - 0.6 * (t[1] - W_PITCH)]
    return H, RA, LA


W_WALK_T = WALK.T


def build_walk():
    return WALK.build(walk_upper, {'H': 2, 'RA': 1, 'LA': 1})


# ------------------------------------------------------------------ PK_Sprint (run v5)
def build_sprint():
    import run5
    return run5.chain_frames()


# ------------------------------------------------------------------ crouch
C_PITCH = 42.0                                               # U12 limit ~45; hips stay near standing height (socket 1.80)
C_SOCK = 1.80
C_Y = C_SOCK - 3 + np.cos(np.radians(C_PITCH))               # torso y offset that puts the hip sockets 1.80 up
CROUCH = {'T': [-1.5, C_PITCH, 0.0, 0.0, C_Y, 0.0],          # square: a 40-deg leg lean off the camera axis reads as a side tilt
          'H': [8.0, C_PITCH - 4.0],                         # head held near level (a forward-tilted head sticks up more), eyes ahead
          'RA': [56.0, 4.0, 0.0, -0.02, -0.18, -0.12],       # forearms forward and low, ready
          'LA': [50.0, -2.0, 0.0, -0.04, -0.15, -0.05]}
CROUCH['LF'] = B.place_foot(CROUCH['T'], 'L', 1.0, 0.0, CROUCH['T'][0], -0.05)  # lead foot ahead (heel edge), back foot behind
CROUCH['RF'] = B.place_foot(CROUCH['T'], 'R', -1.0, 0.0, CROUCH['T'][0], -0.05) # (toe edge): exactly a leg from each hip (no leg
# top in the torso), straight fore-aft under the hip, the foot turned the way the leg leans (U30: a lean off the foot's yaw
# reads as a side-edge contact)
N_CIDLE = 180


def cidle_keys():
    n = N_CIDLE; f = np.arange(n + 1)
    breath = 0.5 - 0.5 * np.cos(2 * np.pi * f / 90)
    side = np.sin(2 * np.pi * f / n)
    look = lp([(0, 8.0), (60, 8.0), (85, -6.0), (120, -5.0), (140, 9.0)], n)[:, 0]
    keys = m1.Loop()
    for i in range(n + 1):
        T = list(CROUCH['T']); T[1] += -0.8 * breath[i]; T[4] += 0.025 * breath[i]; T[2] += -0.8 * side[i]; T[3] += 0.03 * side[i]
        T[0] += 1.5 * side[i]
        RA, LA = list(CROUCH['RA']), list(CROUCH['LA'])
        for A in (RA, LA): A[4] += 0.04 * breath[i]; A[0] += -1.5 * breath[i]
        H = [look[i] - 1.5 * side[i], CROUCH['H'][1] + 1.0 * breath[i]]
        keys.append((i, dict(T=T, H=H, RA=RA, LA=LA, LF=list(CROUCH['LF']), RF=list(CROUCH['RF'])), 'lin'))
    keys[n] = (n, keys[0][1], 'lin')
    return keys


def build_cidle():
    m1._PCH.clear(); fr = m1.build(cidle_keys(), {'H': 3, 'RA': 1, 'LA': 2}); m1._PCH.clear()
    fr[-1] = dict(fr[0]); return fr


CW_N, CW_V, CW_ST, CW_LON = 48, 8.0 / 60, 20, 4      # 0.8 s cycle; planted 20 f per foot


def cwalk_torso():
    N = CW_N; f = np.arange(N + 1); Ls = CW_LON
    step = 2 * np.pi * (f - Ls) / (N / 2)
    yaw = -2.0 + 4.0 * np.cos(2 * np.pi * (f - Ls - 2) / N)   # r1: centred -8 read as a constant lean from behind (pitched 42)
    pitch = C_PITCH + 1.0 * np.cos(step - 0.9)
    side = np.cos(2 * np.pi * (f - Ls - CW_ST / 2 - 1) / N)
    # hips rise over the planted leg: the passing swing leg (vertical under a 1.80 socket) would push 0.2 into the torso
    pas = 0.5 + 0.5 * np.cos(step - 2 * np.pi * (CW_ST / 2) / (N / 2))
    # r1 (U21): 0.15 of bob is 3x the gate; the hips sit 0.10 higher throughout and rise only 0.05 at passing
    return np.column_stack([yaw, pitch, 1.5 * side, -0.03 * side, C_Y + 0.10 + 0.05 * pas, np.zeros(N + 1)])


CWALK = Gait(CW_N, CW_V, CW_ST, CW_LON, cwalk_torso(), spread={'L': 0.0, 'R': 0.0}, fyaw={'L': 4.0, 'R': -4.0},
             tuck=46.0, tuck_at=8, pas=(14, 0.10), reach=(5, 0.10, 0.30), peel=(3, 0.42, 0.4), tuck_drop=0.0, tuck_fwd=0.15,
             tuck_a0=34.0)
# ^ no tuck drop in the crouch: the hips are low, so the tucked foot is only ~0.4 up and a dropped leg top would put the toe
#   back on the floor (a 10-frame toe drag)


def cwalk_upper(f):
    N = CW_N; Ls = CW_LON; t = CWALK.T[f]
    u = np.cos(2 * np.pi * (f - Ls - 3) / N)
    def arm(k, base):
        a = max(k, 0); b = max(-k, 0)
        return [base[0] + 16.0 * a - 12.0 * b, base[1] + 6.0 * a, 0.0, base[3], base[4] - 0.06 * a, base[5] - 0.06 * a]
    RA, LA = arm(u, CROUCH['RA']), arm(-u, CROUCH['LA'])
    H = [-0.6 * (t[0] + 2.0) + 1.5, CROUCH['H'][1] + (t[1] - C_PITCH)]
    return H, RA, LA


def build_cwalk():
    return CWALK.build(cwalk_upper, {'H': 2, 'RA': 1, 'LA': 1})


# ------------------------------------------------------------------ register
B.add('PK_Idle', build_idle, loop=True, refs=[('evade/Idle', None, None), ('movement/Idle1', None, None)],
      note='athletic stance (pitch 6, lead left foot, loose forward arms); 2 breaths / 4 s, weight shift, a glance along the '
           'route; character action f134-184: the right leg shaken out behind + the hands shaken out', priority='Idle')
B.add('PK_Walk', build_walk, loop=True, refs=[('evade/Walk', None, None)], authored_speed=W_V * 60,
      note='brisk athletic walk, authored 10 studs/s (WalkSpeed 10): 0.733 s cycle, 15 f contacts, tuck 54', priority='Movement')
B.add('PK_Sprint', build_sprint, loop=True, refs=[('haynob/Run(LowHP)', None, None)], authored_speed=15.0,
      note='run v5 (approved): authored 15 studs/s, plays 1.33x at SprintSpeed 20', priority='Movement')
B.add('PK_CrouchIdle', build_cidle, loop=True, refs=[('movement/Crouch', None, None), ('haynob/Crouch', None, None)],
      note='crouch: torso 42 fwd, hip sockets 1.80 (near standing), head level; fits a 4.6 ceiling', priority='Idle')
B.add('PK_CrouchWalk', build_cwalk, loop=True, refs=[('movement/Crouch_Walk', None, None), ('haynob/Crouch(walk)', None, None)],
      authored_speed=CW_V * 60, note='crouch walk, authored 8 studs/s (CrouchSpeed 8): 0.8 s cycle, 20 f contacts', priority='Movement')


if __name__ == '__main__':
    import json
    for nm in ('PK_Idle', 'PK_Walk', 'PK_Sprint', 'PK_CrouchIdle', 'PK_CrouchWalk'):
        fr = B.frames(nm); g = B.gates(nm, fr)
        print(nm, len(fr), 'f', json.dumps({k: g[k] for k in ('summary', 'seam', 'hitbox_top', 'hitbox_low', 'arm_head', 'arm_leg', 'legs_cross')}))
        print('   clipping', g['clipping'], '\n   sole', {k: (v if k == 'ok' else (v['planted'], v['tilt_max'], v['lean_max'], v['side'], v['top_slide'])) for k, v in g['sole'].items()})
        if nm in ('PK_Walk', 'PK_CrouchWalk', 'PK_Sprint'): print('   planted', planted_speed(fr), 'tuck', tuck(fr))
