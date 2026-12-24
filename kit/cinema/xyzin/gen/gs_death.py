"""GS_Death: R6 counterpart of the Mixamo 'Two Handed Sword Death' (145 f, 60 fps, same timing as the ref), blocked by eye
from the reference (U26), authored in world space (the body falls where it falls; travel kept). Starts exactly on the set's
guard (aim(pose(), *GUARD_AIM)).

The ref: hit in the front at f6-8, doubles over (chest pitch 71 by f24), sags bent over on bent knees with both feet down
until f64, left foot up, sits down hard backward (butt down f86-88, 1.5 behind the start), falls flat on its back (left
shoulder first, head down ~f102), arms flop out to the sides (hands on the floor f104-112), still from ~f120.
The sword is dropped: the ref's right hand ends on the floor with a frozen orientation that, holding the set's grip,
would stand the blade 22 deg up off the floor with the pommel 0.28 under it (the clip's own calibration: 54 up, 0.55
under), so nothing is in that hand at the end. It leaves the hand at the butt landing (REL) and falls (WEAPON_FN).

    python3 critic/gs_review.py gs_death GS_Death ../gs        (PYTHONPATH=gen:ref:critic)
"""
import numpy as np
from scipy.spatial.transform import Rotation as Rot, Slerp

import m1
import slam2 as S
from gsword import *          # noqa: F401,F403  (pose, aim, add, unwrap_keys, GUARD, W, WEAPON_FN ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G

_ = None
N = 145
LF0, RF0 = list(GUARD['LF']), list(GUARD['RF'])
LEG_ROLL = 1.0                                   # legs_flat: cancels the roll m1's leg solver gives a yawed horizontal leg


def RTm(yaw, pitch, roll): return m1.Ry(yaw) @ m1.Rx(-pitch) @ m1.Rz(roll)


S0 = np.array([GUARD['T'][3], 3 + GUARD['T'][4], GUARD['T'][5]]) + RTm(*GUARD['T'][:3]) @ np.array([0, -1.0, 0])   # hip sockets' midpoint at the guard


def T_at(sock, yaw, pitch, roll, local=(0, -1.0, 0)):
    """torso key placed by a torso-local point (default: between the hip sockets) instead of its centre"""
    c = np.asarray(sock, float) - RTm(yaw, pitch, roll) @ np.asarray(local, float)
    return [yaw, pitch, roll, float(c[0]), float(c[1] - 3), float(c[2])]


def leg_top(foot, sock):
    """top centre of a planted leg block between hip socket and foot target (m1.build's leg placement)"""
    f = np.asarray(foot[:3], float); up = np.asarray(sock, float) - f; up /= np.linalg.norm(up)
    ax = np.cross([0, 1.0, 0], up); n = np.linalg.norm(ax)
    R = (Rot.from_rotvec(ax / n * np.arccos(np.clip(up[1], -1, 1))).as_matrix() if n > 1e-9 else np.eye(3)) @ m1.Ry(foot[3])
    c = f + up; CORN = np.array([[a, b, cc] for a in (-.5, .5) for b in (-1, 1) for cc in (-.5, .5)])
    w = float(np.clip(1 - foot[1] / 0.4, 0, 1)); c = c + [0, w * max(0.0, foot[1] - (CORN @ R.T + c)[:, 1].min()), 0]
    return c + R @ np.array([0, 1.0, 0])


def plant_socket(foot, tilt_back, tilt_out=0.0):
    """hip socket for a planted leg leaning tilt_back deg (hip behind the foot) and tilt_out deg (hip outward). m1 lifts a
    tilted planted block straight up (lowest corner on the ground), so its top leaves the hip-foot line; the socket goes on
    that line at 2 + lift*cos(tilt): the leg neither pokes into the torso nor hangs off (a small fore-aft offset remains)"""
    a, b = np.radians(tilt_back), np.radians(tilt_out)
    u = np.array([np.sin(b), np.cos(a) * np.cos(b), np.sin(a) * np.cos(b)]); f = np.asarray(foot[:3], float)
    lift = (leg_top(foot, f + 2 * u) - f - 2 * u)[1]
    return f + (2 + lift * u[1]) * u


def legs_flat(sock, yaw, lift_l, lift_r, splay_r=0.0):
    """foot targets for legs lying forward from the sockets of a sitting / lying torso, raised lift_l / lift_r deg off the
    floor; the right leg can splay out splay_r deg (the leg spread in build_frames keeps the hip corners apart)"""
    out = []
    for s, lift, spl in ((-1, lift_l, 0.0), (1, lift_r, splay_r)):
        hp = np.asarray(sock, float) + m1.Ry(yaw) @ np.array([s * 0.5, 0, 0])
        a = np.radians(yaw - s * spl); e = np.radians(lift)
        f = hp + 2.0 * np.array([-np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)])
        out.append([float(f[0]), float(f[1]), float(f[2]), float(LEG_ROLL * yaw)])
    return out


def foot_at(sock, yaw, pitch, roll, side, alpha, fyaw):
    """foot target for a lifted leg hanging from its socket (sockets' midpoint `sock`, torso yaw/pitch/roll), swung
    `alpha` deg forward of straight down: the rigid leg stays on its socket"""
    hp = np.asarray(sock, float) + RTm(yaw, pitch, roll) @ np.array([side * 0.5, 0, 0])
    a = np.radians(alpha); fwd = m1.Ry(yaw) @ np.array([0, 0, -1.0])
    f = hp + 2.0 * (np.array([0, -np.cos(a), 0]) + np.sin(a) * fwd)
    return [float(f[0]), float(f[1]), float(f[2]), float(fyaw)]


def foot_y(sock, yaw, pitch, roll, side, y, fyaw):
    """foot target of a lifted rigid leg hanging forward from its socket with the foot at height y (2 studs from it)"""
    hp = np.asarray(sock, float) + RTm(yaw, pitch, roll) @ np.array([side * 0.5, 0, 0])
    a = np.arccos(np.clip((hp[1] - y) / 2.0, -1, 1))
    return foot_at(sock, yaw, pitch, roll, side, np.degrees(a), fyaw)


def hip_clear(alpha):
    """lowest hip height at which a rigid leg swung alpha deg forward of straight down keeps its foot block 0.03 off the
    floor (2 cos a + 0.5 sin a: the block's lower edge, 1 stud thick)"""
    a = np.radians(alpha); return 2 * np.cos(a) + 0.5 * np.sin(a) + 0.03


def lift_key(K, f, fa, fb, g, k):
    """insert a key at f between the keys fa and fb (everything blended at f's place) whose foot g is already up at
    the fb height but has covered only k of its way"""
    d = dict(K); u = (f - fa) / (fb - fa); pa, pb = d[fa], d[fb]
    q = {gg: [x + (y - x) * u for x, y in zip(pa[gg], pb[gg])] for gg in pa}
    q[g] = [pa[g][i] + (pb[g][i] - pa[g][i]) * k for i in range(4)]; q[g][1] = pb[g][1] * 0.8
    K.append((f, q)); K.sort(key=lambda kk: kk[0])


# ------------------------------------------------------------------ keys
# Ref beats (chest yaw / pitch / roll, hips, set-mean blade elev/az): f0 guard | f6-8 hit, hands part | f24 doubled over
# (pitch 71, hips back 0.34) | f32 twist wobble | f40-64 bent over, sagging, blade low (-7) sweeping forward-left |
# f64 left foot up | f72-86 legs give out, butt lands f86-88 (hips 1.5 back) | f88-104 falls flat on the back, left
# shoulder first, head down ~f102 | f104-112 arms land, legs come down | f120-144 still.
SOCK = np.array([0.1, 0.56, 1.62])          # hip sockets at the butt landing (legs' centre line)
SOCK_L = SOCK * [1, 0, 1] + [0, 0.5, 0]      # lying: back flat on the floor


def death_keys():
    K = []
    put = lambda f, p: K.append((f, p))
    stag = lambda dz, dy=0.0: S0 + [0.0, 0.06 + dy, dz]        # stagger: hips held over the stance (rigid legs, U8)
    # hit and fold
    put(0, aim(pose(), *GUARD_AIM, tag='d0'))
    put(6, aim(pose(T=T_at(stag(0.0, -0.05), -10, 14, -1.5), H=[8, 8]), *GUARD_AIM, tag='d6'))
    put(14, aim(pose(T=T_at(stag(0.08), -13, 30, 2), H=[6, 14], RA=[58, 25, _, 0.55, -0.05, -0.6]), 32, -10, tag='d14'))
    put(24, aim(pose(T=T_at(stag(0.14, 0.05), -16, 44, 5), H=[4, -4], RA=[50, -5, _, 0.25, -0.2, -0.15],
                     LA=[90, 4, 0, 0.2, -0.1, -0.3]), 26, -17, follow=False, tag='d24'))
    # bent over, twist wobble; arms dangle in front (ref): left ~28 deg ahead of vertical, right ~10 with the blade near
    # level (+10; the ref's -7 needs a cocked wrist: the fixed grip would swing the arm 40 deg back, AIM_LOG)
    put(32, aim(pose(T=T_at(stag(0.16, 0.05), -6, 43, -4), H=[2, -17], RA=[53, -5, _, 0.15, -0.15, -0.1],
                     LA=[92, 4, 0, 0.2, -0.1, -0.3]), 14, 0, follow=False, tag='d32'))
    put(42, aim(pose(T=T_at(stag(0.22), -12, 41, 0), H=[-2, -21], RA=[47, -5, _, 0.1, -0.15, -0.1],
                     LA=[86, 4, 0, 0.2, -0.1, -0.3]), 11, 12, follow=False, tag='d42'))
    put(52, aim(pose(T=T_at(stag(0.32), -15, 38, 4), H=[-4, -24], RA=[40, -5, _, 0.1, -0.15, -0.1],
                     LA=[78, 4, 0, 0.2, -0.1, -0.3]), 10, 18, follow=False, tag='d52'))
    put(64, aim(pose(T=T_at(stag(0.46), -10, 33, 5), H=[-2, -23], RA=[35, -5, _, 0.1, -0.15, -0.1],
                     LA=[72, 4, 0, 0.2, -0.1, -0.3]), 10, 26, follow=False, tag='d64'))
    # legs give out (ref f64-88: left foot up, weight back over the right foot, butt down f86-88 1.5 behind the start).
    # Rigid R6 legs can't fold: the body tips back over the planted right foot (the rigid leg pivots on it) until that
    # leg leans 15 deg, then the right foot comes off and both legs swing forward while the hips drop, kept just inside
    # the height where the swinging foot block clears the floor (hip_clear). The right arm swings out to the side and
    # the blade turns to point ahead, so the sword leaves the hand beside the legs, not over them (WEAPON_FN, REL).
    def put_c(f, rs, yaw, pitch, roll, lf, rf, H, arm, blade, la):
        put(f, aim(pose(T=T_at(rs, yaw, pitch, roll, local=(0.5, -1, 0)), H=H, RA=[arm[0], arm[1], _, 0.1, -0.12, -0.1],
                        LA=la + [0, 0.2, -0.1, -0.1], LF=lf, RF=rf), *blade, follow=False, tag='d%d' % f))
    def legs(rs, yaw, pitch, roll, yl, ar=None):
        sock = rs - RTm(yaw, pitch, roll) @ np.array([0.5, 0, 0])
        lf = foot_y(sock, yaw, pitch, roll, -1, yl, -6 * (1 - yl))
        rf = foot_at(sock, yaw, pitch, roll, 1, ar, 0.0) if ar is not None else RF0
        return lf, rf
    for f, (ar, out), (yaw, pitch, roll), yl, H, arm, blade, la in (
            (68, (10, -11), (-8, 29, 6), 0.42, [-2, -23], (32, -8), (9, 28), [68, 4]),
            (72, (15, -10), (-6, 28, 7), 0.50, [-1, -21], (26, -16), (6, 30), [66, 2])):
        rs = plant_socket(RF0, ar, out)
        put_c(f, rs, yaw, pitch, roll, *legs(rs, yaw, pitch, roll, yl), H, arm, blade, la)
    for f, ar, z, (yaw, pitch, roll), yl, H, arm, blade, la in (
            (77, 40, 1.33, (-3, 25, 7), 0.58, [-1, -16], (14, -28), (0, 24), [62, -2]),
            (80, 58, 1.48, (0, 16, 7), 0.66, [0, -14], (4, -40), (-4, 16), [70, -6]),
            (84, 74, 1.58, (3, 3, 5), 0.75, [0, -16], (-3, -48), (-4, 10), [78, -12])):
        rs = np.array([0.5, hip_clear(ar) + 0.06, z])
        put_c(f, rs, yaw, pitch, roll, *legs(rs, yaw, pitch, roll, yl, ar), H, arm, blade, la)
    lift_key(K, 66, 64, 68, 'LF', 0.2)
    lf, rf = legs_flat(SOCK, 6, 8, 9)
    put(88, aim(pose(T=T_at(SOCK, 6, -6, 3), H=[0, -30], RA=[-10, -55, _, 0.1, -0.1, -0.1],
                     LA=[84, -18, 0, 0.2, -0.1, -0.1], LF=lf, RF=rf), -3, 6, follow=False, tag='d88'))
    sw88 = K[-1][1]['RA'][0]; tw = K[-1][1]['RA'][2]; tw_end = 90.0 * round(tw / 90.0)      # free arm keeps its twist, ends square to the floor
    ra = lambda sw, inw, k, oz=-0.1, ox=0.05: [sw, inw, tw + (tw_end - tw) * k, ox, -0.05, oz]
    # falls flat on the back pivoting on the hips (left shoulder first: roll), legs swing up, then slap down
    lf, rf = legs_flat(SOCK + [0, 0.05, 0], 7, 9, 8)                 # the butt lands: hips rebound a touch, legs bounce up
    put(91, pose(T=T_at(SOCK + [0, 0.05, 0], 7, -18, 9), H=[0, -34], RA=ra(sw88 + 2, -58, 0.1), LA=[80, -28, 0, 0.15, -0.1, -0.1], LF=lf, RF=rf))
    lf, rf = legs_flat(SOCK, 7, 11, 10)
    put(94, pose(T=T_at(SOCK, 7, -38, 10), H=[0, -32], RA=ra(sw88 + 6, -62, 0.2), LA=[70, -40, 0, 0.1, -0.1, -0.1], LF=lf, RF=rf))
    sk = SOCK - [0, 0.03, 0]; lf, rf = legs_flat(sk, 6, 13, 12)
    put(100, pose(T=T_at(sk, 6, -72, 6), H=[0, -26], RA=ra(0.4 * sw88, -68, 0.5), LA=[38, -58, 0, 0.05, 0, -0.1], LF=lf, RF=rf))
    lf, rf = legs_flat(SOCK_L, 6, 14, 13)
    put(104, pose(T=T_at(SOCK_L, 6, -90, 0), H=[0, -16], RA=ra(2, -73, 0.8, -0.14), LA=[12, -78, 0, -0.12, 0, -0.26], LF=lf, RF=rf))
    lf, rf = legs_flat(SOCK_L, 6, 10, 12, 12)
    put(107, pose(T=T_at(SOCK_L + [0, 0.04, 0], 6, -87, 0), H=[0, -4], RA=ra(1, -76, 0.95, -0.12), LA=[2, -80, 0, -0.18, 0, -0.12], LF=lf, RF=rf))
    lf, rf = legs_flat(SOCK_L, 6, 0, 0, 12)
    put(112, pose(T=T_at(SOCK_L, 6, -90, 0), H=[14, -8], RA=ra(0, -77, 1, -0.04, -0.12), LA=[0, -66, 0, -0.18, 0, -0.03], LF=lf, RF=rf))
    put(120, pose(T=T_at(SOCK_L, 6, -90, 0), H=[20, -6], RA=ra(0, -77, 1, -0.01, -0.12), LA=[0, -62, 0, -0.18, 0, -0.01], LF=lf, RF=rf))   # right arm 0.12 out: clears the lolled head
    put(144, pose(T=T_at(SOCK_L, 6, -90, 0), H=[20, -6], RA=ra(0, -77, 1, -0.01, -0.12), LA=[0, -62, 0, -0.18, 0, -0.01], LF=lf, RF=rf))
    return unwrap_keys([(f, p, 'lin') for f, p in K])


# ------------------------------------------------------------------ the dropped sword (WEAPON_FN)
REL = 86                      # the grip opens as the butt lands, while the hand still moves (ref f86-88; no prop: blocking choice)
COM = 1.2                     # balance point from the grip along the blade (studs)
GRAV = 50.0 / 3600            # studs per frame^2: the rate the body itself falls at (ref head f88-100 ~48)
TIP_DOWN = 14.0               # deg the blade leads tip-first before it slaps flat
# greatsword mesh (weap/build_greatsword.py, metres / 0.28): pommel ball r 0.154 at 0.43 behind the grip, guard bar
# +-0.70 x 0.114 thick at 0.73 ahead, blade +-0.30 x 0.05 from 0.86 to 4.54
def sword_low(Gp, d, e):
    s = np.cross(d, e)
    lo = [Gp[1] - 0.43 * d[1] - 0.154]
    box = lambda c, h: c[1] - abs(h[0] * d[1]) - abs(h[1] * e[1]) - abs(h[2] * s[1])
    lo.append(box(Gp + 0.73 * d, (0.05, 0.70, 0.114)))
    lo.append(box(Gp + 2.70 * d, (1.84, 0.30, 0.05)))
    lo.append(min(Gp[1] + t * d[1] for t in (-0.65, 4.54)) - 0.05)
    return min(lo)


def _held_track():
    fr = build_frames()
    for P in fr: G.untwist_right(P)
    m1._PCH.clear()
    return [G._grip_axes_hand(P, W) for P in fr]


def _rest(d0, e0, yaw):
    """flat on the floor, blade pointing at `yaw` (az, + = left), pommel and blade tip touching (1.2 deg slope)"""
    a = np.radians(yaw); slope = np.radians(1.2)
    d = np.array([-np.sin(a) * np.cos(slope), -np.sin(slope), -np.cos(a) * np.cos(slope)])
    e = np.cross([0, 1.0, 0], d); e /= np.linalg.norm(e)
    if e @ e0 < 0: e = -e
    return d, e


REST_YAW = 5.0               # where the dropped blade comes to rest (az, deg)


def drop_track():
    """the released sword: its balance point flies on from the hand's velocity under gravity; it tips blade-first, the
    tip meets the floor, it slaps down flat (pommel and tip touching), bounces once and lies still. sword_low keeps
    every part of the mesh on or above the floor on every frame"""
    hand = _held_track()
    G0, d0, e0 = hand[REL]; G1, d1, _e = hand[REL - 1]
    c0 = G0 + COM * d0; v0 = c0 - (G1 + COM * d1)                     # balance point velocity per frame at the release
    dr, er = _rest(d0, e0, REST_YAW)
    R0 = np.column_stack([d0, e0, np.cross(d0, e0)]); R1 = np.column_stack([dr, er, np.cross(dr, er)])
    tip = Rot.from_rotvec(er * np.radians(TIP_DOWN)); tip = tip if (tip.apply(dr)[1] < dr[1]) else tip.inv()
    R_tip = (tip * Rot.from_matrix(R1)).as_matrix()
    ball = lambda k: c0 + v0 * [1, 0, 1] * k + [0, v0[1] * k - 0.5 * GRAV * k * k, 0]
    y_rest = 0.15 + COM * dr[1]                                        # balance point height lying flat (~)
    K1 = next(k for k in range(1, 60) if ball(k)[1] <= y_rest + COM * np.sin(np.radians(TIP_DOWN)))   # tip contact (est.)
    out, Rc, kc = [], None, None
    for k in range(N - REL):
        if kc is None:                                                 # falling, tipping blade-first
            R = Rot.from_matrix(np.stack([R0, R_tip]))
            R = Slerp([0, 1], R)(min(1.0, (k / K1) ** 1.3)).as_matrix()
        elif k <= kc + 6:                                              # tip on the floor: slaps down flat, accelerating
            R = Slerp([0, 1], Rot.from_matrix([Rc, R1]))(((k - kc) / 6) ** 1.6).as_matrix()
        else:                                                          # the tip end bounces once, then still
            R = Slerp([0, 1], Rot.from_matrix([R1, R_tip]))(0.09 * np.sin(np.pi * min(k - kc - 6, 6) / 6)).as_matrix()
        d, e = R[:, 0], R[:, 1]
        kk = k if kc is None else kc + 4.0 * (1 - np.exp(-(k - kc) / 4.0))   # skids to a stop after the tip lands
        c = ball(kk); c[1] = ball(k)[1]
        Gp = c - COM * d
        lo = sword_low(Gp, d, e)
        if kc is None and lo <= 0: kc, Rc = k, R
        Gp = Gp + [0, max(0.0, -lo), 0]                                # never through the floor: rests on its lowest point
        out.append((Gp, d, e))
    return out


_DROP = []


def weapon_fn(f, P, n=None):
    if f < REL: return None
    if not _DROP: _DROP.extend(drop_track())
    return _DROP[f - REL]


SPREAD = [(64, 0.0, 0.0), (67, 0.13, 0.0), (74, 0.13, 0.0), (78, 0.13, 0.13), (N, 0.13, 0.13)]   # (frame, left, right): each
# leg moves out only while its foot is off the floor (left from f65, right from f74), so no planted foot slides


HEAD_CS = np.array([[a, b, c] for a in (-0.6, 0.6) for b in (-0.5, 0.5) for c in (-0.5, 0.5)])
LIMB_CS = np.array([[a, b, c] for a in (-0.5, 0.5) for b in (-1, 1) for c in (-0.5, 0.5)])
TILT = (96, 108, 8.0)         # rest: the body settles 8 deg onto its left shoulder (about the torso long axis), f96-108


def _align(a, b):
    ax = np.cross(a, b); n = np.linalg.norm(ax)
    return Rot.from_rotvec(ax / n * np.arctan2(n, float(a @ b))).as_matrix() if n > 1e-9 else np.eye(3)


def tilt_rest(P, beta):
    """roll the lying body beta deg onto its left shoulder about the torso's own long axis (m1's roll only spins a torso at
    pitch -90): torso and head pivot on the torso's left-back edge (it stays on the floor); each limb's joint end follows
    its socket while its far end stays where it lies, then every block is kept on or above the floor"""
    T, RT = P['Torso']; p = T + RT @ np.array([-1.0, 0, 0.5])
    Q = Rot.from_rotvec(RT[:, 1] * np.radians(beta)).as_matrix()          # + about the head-ward axis: right side up
    mv = lambda x: p + Q @ (x - p)
    lift = max(0.0, -float((np.array([[a, b, c] for a in (-1, 1) for b in (-1, 1) for c in (-0.5, 0.5)]) @ (Q @ RT).T + mv(T))[:, 1].min()))
    M = lambda x: mv(x) + [0, lift, 0]
    for part, J in (('Right Arm', (1, 0.5, 0)), ('Left Arm', (-1, 0.5, 0)), ('Left Leg', (-0.5, -1, 0)), ('Right Leg', (0.5, -1, 0))):
        j0 = T + RT @ np.array(J, float); c, R = P[part]
        top, end = c + R[:, 1], c - R[:, 1]; u = top + (M(j0) - j0) - end; u /= np.linalg.norm(u)
        R = _align(R[:, 1], u) @ R; c = end + u
        c = c + [0, max(0.0, -float((LIMB_CS @ R.T + c)[:, 1].min())), 0]
        if part == 'Right Arm':                                           # gsword.frames runs untwist_right after the
            sw, bb, _tw = Rot.from_matrix((Q @ RT).T @ R).as_euler('XZY', degrees=True)   # builder: pre-cancel its shift
            c = c - (Q @ RT @ m1.Rx(sw) @ m1.Rz(bb) - R) @ np.array([0.5, -0.5, 0])
        P[part] = (c, R)
    P['Torso'] = (M(T), Q @ RT)
    c, R = P['Head']; P['Head'] = (M(c), Q @ R)


def build_frames():
    """m1.build of the keys, then the leg blocks spread apart sideways (torso x) once their feet leave the floor: rigid
    legs swinging past each other (and lying side by side) graze at the hip corners (gen/gs_run.py does the same); the
    head is kept on or above the floor (turned while lying, the box head would cut it)"""
    keys, lag = G.CLIPS['GS_Death']; m1._PCH.clear()
    fr = m1.build(keys, lag)
    fs = [k[0] for k in SPREAD]
    for f, P in enumerate(fr):
        T, RT = P['Torso']
        for i, (leg, sx) in enumerate((('Left Leg', -1), ('Right Leg', 1))):
            u = float(np.interp(f, fs, [k[1 + i] for k in SPREAD])); c, R = P[leg]
            x = RT[:, 0] * [1, 0, 1]; x /= np.linalg.norm(x)                       # horizontal: never into the floor
            P[leg] = (c + sx * u * x, R)
        if f > TILT[0]:
            u = min(1.0, (f - TILT[0]) / (TILT[1] - TILT[0])); tilt_rest(P, TILT[2] * u * u * (3 - 2 * u))
        c, R = P['Head']                                                     # a lolled box head would cut the floor:
        lo = float((HEAD_CS @ R.T + c)[:, 1].min())                          # it rests on its lowest corner instead
        if lo < 0: P['Head'] = (c + [0, -lo, 0], R)
    return fr


add('GS_Death', death_keys(), 'Two Handed Sword Death', lh=[(0, 22)],
    note='deliberate: rigid R6 legs, no knee sag; fold 44 vs 71 (U12); right arm out early, sword dropped f86 by the legs. '
         'Whole-clip yaw/pitch/roll RMS = angle flips once lying (f0-98: 8 / 15 / 15)')
WEAPON_FN['GS_Death'] = weapon_fn
BUILDERS['GS_Death'] = build_frames


if __name__ == '__main__':
    # self-check: starts on the exact guard, sword never under the floor and released where the hand held it, every block
    # on or above the floor, no planted-foot slide past the gate
    import critic_tools as ct
    rep = {}; fr = frames('GS_Death', rep)
    g0 = aim(pose(), *GUARD_AIM); k0 = CLIPS['GS_Death'][0][0][1]
    assert all(np.allclose(g0[g], k0[g]) for g in g0), 'first key is not the guard'
    low = [sword_low(*(P.weapon if P.weapon is not None else G._grip_axes_hand(P, W))) for P in fr]
    assert min(low) >= -1e-6 and min(S.weapon_points(P, W)[:, 1].min() for P in fr) >= -1e-6, 'sword under the floor'
    assert np.allclose(fr[REL].weapon[0], G._grip_axes_hand(fr[REL], W)[0]), 'release pops'
    CS = {k: np.array([[a, b, c] for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]) * np.array(ct.SIZE[k]) / 2 for k in ct.SIZE}
    blk = min(float((CS[k] @ P[k][1].T + P[k][0])[:, 1].min()) for P in fr for k in CS)
    m, _sp, _ch = ct.metrics(fr)
    assert blk >= -0.005 and max(m['planted_slide'].values()) <= 0.25, (blk, m['planted_slide'])
    print('GS_Death %d f, release f%d; weapon in body %.2f; left detach %.2f; lowest block %.3f; sword low %.3f' % (
        len(fr), REL, max(S.weapon_in_body(P, W) for P in fr), max(rep['left_detach']), blk, min(low)))
    for row in AIM_LOG:
        if row[0].startswith('d'): print('  aim', row)
