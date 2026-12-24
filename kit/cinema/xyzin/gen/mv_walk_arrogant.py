"""GS_Walk_Arrogant: the arrogant character's walk, sword on the back (movement + hits set). Reference: MixamoRef
'Swagger Walk' (168 f, f167 == f0: two strides, 4 steps). Loop = one stride (84 f), in place. Plus its start / stop
one-shots GS_WalkStart_Arrogant (idle stance -> walk f0) and GS_WalkStop_Arrogant (walk f44 -> idle stance), r3 below.

    python3 critic/gs_review.py mv_walk_arrogant GS_Walk_Arrogant ../mv        (PYTHONPATH=gen:ref:critic; also the two
                                                                                one-shots by name)
    python3 gen/mv_walk_arrogant.py            (self-check: seam, planted speed, toe clearance, gates, MAX_WALKSPEED, the
                                                one-shots' exact ends and arm paths)

What the reference is: a slow strut (86 steps/min, stride 81-84 f), chest upright (pitch -1 vs the normal walk's +20: chest
out), head ~14 more upright than the normal walk (chin up) and held on the path (world yaw +-1 while the chest turns +-10),
shoulders rolling (chest yaw +-10 against the hips +-6), arms held out from the sides (abducted 10-17) swinging -13..+15
(right) / -17..+27 (left, forward-biased; it swings in toward the belt in front, out behind), heel strikes toe-up, the
trailing foot leaving heel-first with the toe skimming the floor, then flicked forward toes-up before the next heel strike.
Beats (first stride): L heel strike f24, R toe-off ~f30, R heel strike f63, L toe-off ~f68. Hips bob 0.11 (low at each heel
strike), sway 0.17, roll +-2.5 toward the stance foot. Travel 5.77 studs per 167 f (x K_LEG) = 2.07 studs/s.

R6, blocked by eye at those beats (U26: measured, then keyed; nothing driven from the Mixamo joints):
- Persona (GS_Sheathed_Arrogant): leaned back 6 (chest out), chin up 13, slow and controlled, eyes level on the path (the
  head counter-turns the shoulder roll), weight back on the heels (each stance sits 0.08 in front of the hip: long toe-up heel
  strikes). The idle's folded arms open into the swagger's wide arms: takes up space with the arms, not the feet.
- Left arm vs the blade (the blade crosses behind the left arm's lower half): the arms swing wide; the left swing is
  forward-biased like the ref's (torso +18 / -10, world +24 / -4) and flares out on the back swing (abduction 10 in front ->
  20 behind, 0.06 out): it passes 0.03 clear of the blade.
- U21: bob 0.045, sway +-0.04, roll +-2.4 (the ref's), pitch -6 +-0.65. U22 at walk scale: the trailing leg tucks 40 back,
  its top sliding 0.3 forward under the hip (R6 walks: -30..-55, top 0.5-0.84 forward), toe skimming like the ref's.
  U30: heel strike -> flat -> toe-off, feet nearly straight; the contact edge is locked to the floor speed (rocker: heel edge,
  then sole, then toe edge move at exactly V; the touch-down ramps to V, no skid).

Critic r1: the right arm flares out at the front and in at the back like the ref's (the back camera saw it frozen); the swing
leg eases into the reach (no dead stop, jerk 3.7 -> 2.9); the pitch rock in the ref's phase (forward f17/f58, back f30/f71).
Whole sword incl. crossguard and pommel (the set gate models a thin haft; the self-check runs the full model): the neck sits
0.03 forward so the chin-up head clears the crossguard tip (was 0.013 in), the right arm sits 0.03 lower so its abducted top
clears the pommel (0.008 -> 0.026). Idle <-> walk: the idle's folded arms vs these wide arms cross the chest in a fade; that
needs start/stop one-shots or a different idle arm (lead).
Critic r2: the real R6 head is round and ~1.25 deep, not the gate's 1.0-deep box, so the neck sits 0.12 forward (crossguard tip
0.068 inside a r 0.625 head -> 0.017 clear; the self-check asserts it). Each forward leg swing has one speed hump like the
ref's shank (the mid-arc key is gone, the passing key runs at the swing's top speed): R peaks 10.8 at f47 (ref f46-47).

r3 (lead): toe peel: the toe skimmed 0.010 / 0.028 / 0.053 over the floor 1-3 f after toe-off and drifted 0.08 back in the
world into the tuck; now the foot is 0.2 up 2 f after toe-off at the stance speed (PEEL) and lock() pins the toe edge in the
world until the tuck (PIN), so it lifts straight up: lowest corner 0.04 / 0.09 / 0.11 at +1 / +2 / +3 f, 0.19-0.20 at the
tuck, >= 0.067 for the rest of the swing (passing 0.08), world drift 0.000 (the tuck stays 38-39 back, top 0.29-0.31
forward). MAX_WALKSPEED 5.2 (game rate cap: the legs' jerk; self-check, which also holds the one-shots to it).
GS_WalkStart_Arrogant / GS_WalkStop_Arrogant: the idle folds the arms and the loop swings them wide, so a 0.1-0.2 s fade
slerped each arm 115-128 deg straight through the chest; these carry the arms along clean paths (keyed on the block's centre,
measured: the forearms part or meet with their overlap only shrinking / only growing, never back through each other or
deeper into the chest than the stance's own 0.12). The rest is the walk itself: the start plays the walk's f45-f84 from the
stance (the stance's left foot is exactly where the walk has it at f45), the stop leaves the walk at f44 (left foot planted
mid-stance, 0.12 in front of the stance's spot, sliding back onto it) and settles. In place, sword on the back,
soles flat.
"""
import numpy as np
from scipy.interpolate import CubicHermiteSpline, CubicSpline

from gsword import *          # noqa: F401,F403  (CLIPS, LH, REF, LOOPS, NOTES, ANCHORS, W ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G
import m1
import gs_persona_arrogant as AR           # the stance (STANCE): read only
from gs_loco import lp as _lp               # periodic PCHIP of (frame, value) keys -> N + 1 rows

NAME = 'GS_Walk_Arrogant'
N = 84                                    # one stride (ref: 167 f = two strides)
V = 5.7667 / 167                          # studs/frame the planted contact moves back: ref hips 2.596 m per 167 f x K_LEG
AUTHORED_SPEED = V * 60                   # 2.07 studs/s
MAX_WALKSPEED = 5.2                       # game: the loop plays at rate WalkSpeed / AUTHORED_SPEED. Above ~5.29 (2.55x) the
                                          # legs' jerk (2.30, grows with the rate squared) passes U3's ~15 (the peak 10.8 deg/f
                                          # alone would allow 6.7); the default WalkSpeed 16 plays it 7.7x (a scurry): a faster
                                          # walk needs a longer stride re-key, not a higher rate (self-check)


def lp(keys): return _lp(keys, N)[:, 0]


# beats (ours; ref first stride: L on f24, R off ~f30, R on f63, L off ~f68; ours keep the ref's uneven steps 41 / 43 f)
L_ON, R_OFF, R_ON, L_OFF = 24, 30, 65, 70

# ------------------------------------------------------------------ torso (world), head, arms
ST = AR.STANCE['T']                                          # persona: [-12, -6, 0.5, 0.03, 0, 0.10]
YAW0 = 0.0                                                   # walks square (the idle's -12 turn would crab the walk)
YAW = YAW0 + lp([(14, 10.0), (55, -10.0)])                   # shoulder roll (ref +-10): right shoulder forward as the left leg reaches
PITCH = ST[1] + lp([(17, 0.6), (30, -0.7), (58, 0.6), (71, -0.7)])  # ref phase (critic r1): forward as the swing leg reaches,
                                                                     # back after each heel strike, slowly forward again
ROLL = lp([(32, 2.4), (73, -2.4)])                           # toward the stance foot, after each heel strike (ref +-2.5)
SWAY = lp([(46, -0.04), (4, 0.04)])                          # hips roll over the stance foot (ref +-0.085; U21 +-0.05)
BOB = 0.035 + lp([(4, 0.045), (23, 0.0), (46, 0.045), (64, 0.0)])   # low at each heel strike, high at mid-stance
T_ROWS = np.column_stack([YAW, PITCH, ROLL, SWAY, BOB, np.zeros(N + 1)])

H_LAG = 3
def _sh(a, k): return np.roll(a[:N], -k).tolist() + [np.roll(a[:N], -k)[0]]
H_YAW = -0.8 * (np.array(_sh(YAW, H_LAG)) - YAW0)             # eyes stay on the path (solved ahead of the head's lag)
H_PITCH = AR.STANCE['H'][1] + lp([(30, -1.2), (50, 0.6), (71, -1.2), (8, 0.6)])   # chin up 13; dips 2 after each strike (ref 4)
H_ROLL = 0.25 * np.array(_sh(ROLL, H_LAG))                    # head rocks with the shoulders (world +-3, ref +-3-4), no more
HEAD_FWD = 0.12                                               # neck 0.12 forward (U6, invisible): the real R6 head is round, ~1.25
                                                              # deep (the gate's box is 1.0): crossguard tip 0.068 in -> 0.017 clear

# arms (torso space): wide, forward swing with the shoulder roll; abduction grows on the back swing (the blade, left)
RA_SW = lp([(19, 14.0), (60, -18.0)])                       # world +20 / -12 (torso leaned back 6); ref -13..+15
RA_IN = lp([(19, -20.0), (60, -10.0)])                       # out at the front, in at the back (ref hand 0.59 / 0.35 out):
                                                             # the back camera sees it move (critic r1: it looked frozen)
RA_OZ = lp([(19, -0.06), (60, 0.05)])                        # shoulder rolls forward with the swing
LA_SW = lp([(61, 18.0), (20, -10.0)])                        # world +24 / -6, forward-biased like the ref (-17..+27)
LA_IN = lp([(61, -10.0), (20, -20.0)])                       # in toward the belt in front (ref), flares over the blade behind
LA_OZ = lp([(61, -0.06), (20, 0.0)])
LA_OX = lp([(61, 0.0), (20, -0.06)])                         # and slides out a little at the back
ARM_OX = -0.03                                               # a hair out from the sockets (takes up space)
RA_OY = -0.03                                                # right arm a hair down: its abducted top clears the pommel 0.026


# ------------------------------------------------------------------ feet (world targets; planted contact = exact speed)
def _socket_mean(s):
    pts = [np.array([t[3], 3 + t[4], t[5]]) + G._RT(t) @ np.array([s * 0.5, -1.0, 0]) for t in T_ROWS]
    return np.mean(pts, axis=0)


SOCK = {'R': _socket_mean(1), 'L': _socket_mean(-1)}
FOOT_YAW = {'R': -3.0, 'L': 2.0}                             # toes out a hair (more crossed the tucked leg into the other)
SPREAD = {'R': 0.07, 'L': -0.08}                             # feet just outside the sockets: the legs pass without touching
CENTRE = -0.08                                               # stance centre vs the hip: weight back on the heels
STANCE = {'R': (R_ON, R_OFF + N), 'L': (L_ON, L_OFF)}


def _stance_track(side):
    on, off = STANCE[side]; n_st = off - on
    z_on = CENTRE - 0.5 * V * n_st
    return z_on, n_st


TUCK = dict(ang=40.0, at=0.27, dy=-0.03, dz=-0.30)          # U22 at walk scale: leg 40 back, its top slid 0.3 forward (and a
                                                             # hair down) under the hip (R6 walks: -30..-55, top 0.5-0.84 fwd)
PASS = 0.55                                                  # passing (share of the swing)
PEEL = (2, 0.20, 0.08)                                       # r3 toe peel: 2 f after toe-off the foot is 0.2 up, still at the
                                                             # stance speed (was: the toe skimmed 0.010 / 0.028 / 0.053 over the
                                                             # floor and drifted 0.08 back in the world into the tuck)
PIN = 10                                                     # ...and lock() keeps the lifting toe put in the world until the tuck


def _swing_keys(side, z_on, z_off, v_on, v_off):
    """(frame, z, y, dz/df, dy/df) vs the socket: toe-off, peel (the toe lifts while it keeps the stance speed), tuck
    (target on the 2-stud circle round the socket at TUCK ang: the leg hangs from it, heel up; build() slides it forward),
    low passing, reach toes-up past the landing spot, then down onto the heel at the floor speed (no skid)"""
    on, off = STANCE[side]
    T = (on + N) - off                                       # swing frames
    a = np.radians(TUCK['ang'])
    return [(off, z_off, 0.0, v_off, 0.0),
            (off + PEEL[0], z_off + PEEL[0] * v_off, PEEL[1], v_off, PEEL[2]),
            (off + TUCK['at'] * T, 2 * np.sin(a), SOCK[side][1] - 2 * np.cos(a), 0.0, 0.0),
            (off + PASS * T, 0.05, 0.085, -0.18, 0.0),              # passing ~0.09 over the floor, at the swing's top speed:
                                                                     # one speed hump per swing like the ref's shank (critic r2)
            (on + N - 7, z_on - 0.08, 0.30, -0.05, -0.015),          # reach, easing in (critic r1: no dead stop): ~30 forward,
            (on + N, z_on, 0.0, v_on, -0.03)]                        # toes up, heel 0.05 up; then down onto the heel


def _tuck_w(a, T):
    """0..1 weight of the tuck slide, a = frames since lift-off: eases in to the tuck, out by the passing"""
    u0, u1 = TUCK['at'] * T, PASS * T
    if a <= 0 or a >= u1: return 0.0
    x = a / u0 if a <= u0 else (u1 - a) / (u1 - u0)
    return x * x * (3 - 2 * x)


def foot_rows(side, corr=None):
    """per-frame [x, y, z, yaw] target of the leg's bottom centre. corr[a] (a = frames since heel strike) = z correction:
    the rocker lock in the stance, the toe pin after toe-off (see lock)"""
    on, off = STANCE[side]
    z_on, n_st = _stance_track(side)
    zs = np.array([z_on + V * a + (corr[a] if corr is not None else 0.0) for a in range(n_st + 1)])
    v_on = zs[1] - zs[0]; v_off = zs[-1] - zs[-2]
    k = _swing_keys(side, zs[0], zs[-1], v_on, v_off)
    f = np.array([x[0] for x in k], float)
    hz = CubicHermiteSpline(f, [x[1] for x in k], [x[3] for x in k])
    hy = CubicHermiteSpline(f, [x[2] for x in k], [x[4] for x in k])
    sx, sz = SOCK[side][0], SOCK[side][2]
    rows = []
    for t in range(N + 1):
        a = (t - on) % N
        if a <= n_st:
            z, y = zs[a], 0.0
        else:
            u = off + (a - n_st)
            z, y = float(hz(u)) + (corr[a] if corr is not None else 0.0), max(float(hy(u)), 0.0)
        rows.append([sx + SPREAD[side], y, sz + z, FOOT_YAW[side]])
    return np.array(rows)


def keys(corr=None):
    corr = corr or {}
    LF, RF = foot_rows('L', corr.get('L')), foot_rows('R', corr.get('R'))
    out = m1.Loop()
    for f in range(N + 1):
        RA = [RA_SW[f], RA_IN[f], 0, ARM_OX, RA_OY, RA_OZ[f]]
        LA = [LA_SW[f], LA_IN[f], 0, ARM_OX + LA_OX[f], 0.0, LA_OZ[f]]
        out.append((f, dict(T=list(T_ROWS[f]), H=[float(H_YAW[f]), float(H_PITCH[f])], RA=RA, LA=LA,
                            LF=list(LF[f]), RF=list(RF[f])), 'lin'))
    out[N] = (N, out[0][1], 'lin')
    return out


def _edge(P, leg):
    """(contact edge z, edge z when the sole is flat) for a planted leg: heel edge when the leg leans forward (heel lower),
    toe edge when it leans back"""
    c, R = P[leg]
    heel, toe = c + R @ np.array([0, -1.0, 0.5]), c + R @ np.array([0, -1.0, -0.5])
    e = heel if heel[1] <= toe[1] else toe
    sgn = 1.0 if heel[1] <= toe[1] else -1.0
    yaw = np.radians(FOOT_YAW['R' if leg.startswith('Right') else 'L'])
    return e[2], (c + R @ np.array([0, -1.0, 0]))[2] + sgn * 0.5 * np.cos(yaw), sgn


TOE = np.array([[-0.5, -1.0, -0.5], [0.5, -1.0, -0.5]])     # the leg's front bottom edge (leg space)


def _toe_z(P, leg, i):
    """world z of the toe edge at loop frame i (in place: the body walks forward at V)"""
    return float((TOE @ P[leg][1].T + P[leg][0])[:, 2].mean()) - V * i


def lock(iters=4):
    """rocker lock: during the stance the contact edge (heel, then the sole, then the toe) moves back at exactly V. The
    bottom-centre target is linear in time; the edge sits 0.5 cos(tilt) from it, so it drifts by 0.5 (1 - cos tilt) ~0.05
    over the stance. Shift the target by that (the leg slides fore-aft on its socket, U6) and rebuild.
    Toe pin (r3): from toe-off to the tuck (PIN f) the peeling toe stays where it left the floor in the world (it drifted
    0.08 back as the leg rotated into the tuck), then the correction eases out over 6 f (<= 0.07 studs either way)."""
    corr = {'L': np.zeros(200), 'R': np.zeros(200)}
    for _ in range(iters):
        fr = _frames(_rows(corr))
        for side, leg in (('L', 'Left Leg'), ('R', 'Right Leg')):
            on, off = STANCE[side]; n_st = off - on
            for a in range(n_st + 1):
                ez, ez_flat, _s = _edge(fr[(on + a) % N], leg)
                corr[side][a] = ez_flat - ez                 # move the block so the edge sits where the flat edge would
            z0 = _toe_z(fr[off % N], leg, off)
            for a in range(1, PIN + 1):
                corr[side][n_st + a] -= _toe_z(fr[(off + a) % N], leg, off + a) - z0
            for a in range(1, 6):
                corr[side][n_st + PIN + a] = corr[side][n_st + PIN] * _smooth(1 - a / 6)
    return corr


def _smooth(u): return u * u * (3 - 2 * u)


CORR = None


CORN = np.array([[a, b, c] for a in (-.5, .5) for b in (-1, 1) for c in (-.5, .5)])


def _rows(corr=None):
    """the walk per frame: (m1 pose, head pre-lagged; extras: tuck-slide weight per leg, head roll, neck forward)"""
    k = keys(corr)
    out = []
    for f in range(N + 1):
        p = {g: list(v) for g, v in k[f][1].items()}; p['H'] = list(k[(f - H_LAG) % N][1]['H'])
        w = {s: _tuck_w((f - STANCE[s][1]) % N, (STANCE[s][0] + N) - STANCE[s][1]) for s in 'LR'}
        out.append((p, dict(w=w, roll=float(H_ROLL[(f - H_LAG) % N]), fwd=HEAD_FWD)))
    return out


def _untwist_shift(P):
    """world shift gsword.untwist_right adds to the right arm's centre (1 stud once inward passes 90: the folded arm)"""
    Q = dict(P); G.untwist_right(Q)
    return Q['Right Arm'][0] - P['Right Arm'][0]


def _frames(rows):
    """world frames from rows: the m1 pose; the tuck slide (U22: the trailing leg's top slides under the hip, never into
    the floor); head roll about the neck, HEAD_FWD forward (the chin-up head's back face clears the crossguard tip, 0.11
    above the back's top edge, as it counter-turns); the right arm stays where m1 puts it (gsword.frames' untwist_right
    re-adds what is taken off here: net 0, so a folding arm passes inward 90 without the 1-stud pop)"""
    old = m1.SOLE_FLAT; m1.SOLE_FLAT = True                              # U30: every clip here keeps planted soles level
    try:
        m1._PCH.clear(); fr = m1.build([(i, p, 'lin') for i, (p, _x) in enumerate(rows)]); m1._PCH.clear()
    finally:
        m1.SOLE_FLAT = old
    for P, (_p, x) in zip(fr, rows):
        Tc, RT = P['Torso']
        for side, leg in (('L', 'Left Leg'), ('R', 'Right Leg')):
            if x['w'][side] <= 0: continue
            c, R = P[leg]; c = c + x['w'][side] * (RT @ np.array([0, TUCK['dy'], TUCK['dz']]))
            P[leg] = (c + np.array([0, max(0.0, 0.01 - (CORN @ R.T + c)[:, 1].min()), 0]), R)
        Rr = P['Head'][1] @ m1.Rz(x['roll'])
        P['Head'] = (Tc + RT @ np.array([0, 1.0, -x['fwd']]) + Rr @ np.array([0, 0.5, 0]), Rr)
        c, R = P['Right Arm']; P['Right Arm'] = (c - _untwist_shift(P), R)
    return fr


def build():
    global CORR
    if CORR is None: CORR = lock()
    return _frames(_rows(CORR))


BEATS = [0, 12, 24, 30, 39, 47, 58, 65, 70, 80]          # L reach, L strike, R off, R tuck, R pass, R reach, R strike, L off, L tuck
G.BUILDERS[NAME] = build
CLIPS[NAME] = ([(f, None, None) for f in BEATS] + [(N, None, None)], None)
LH[NAME] = []; REF[NAME] = 'Swagger Walk'; LOOPS.add(NAME)
NOTES[NAME] = ('in place, authored speed %.2f studs/s; game: rate = WalkSpeed / %.2f, WalkSpeed <= %g (U3 jerk 15), not the default 16\n'
               'pitch -6 = persona lean (ref -1); head world +19 (persona chin 13 + lean 6; ref 2-8.5); arms abducted 10-20 (ref 4-17),\n'
               'left back swing torso -10 (blade); U21: bob 0.045 (ref 0.11), sway +-0.04 (ref +-0.085); toe peels up, no skim (ref drags it)'
               % (AUTHORED_SPEED, AUTHORED_SPEED, MAX_WALKSPEED))
ANCHORS[NAME] = [(0, 0), (24, 24), (63, 65), (84, 84)]
G.SOLE.add(NAME)
G.WEAPON_FN[NAME] = G.back_mount([(0, N)])


# ------------------------------------------------------------------ r3: walk start / stop one-shots (in place, sword on the back)
# The idle folds the arms, the walk swings them wide: a 0.1-0.2 s fade between them slerps each arm 115-128 deg straight
# through the chest. These two carry the arms along a clean path instead; a fade into WalkStop's first frame from any walk
# frame is open arm to open arm.
START, STOP = 'GS_WalkStart_Arrogant', 'GS_WalkStop_Arrogant'
S0 = AR.sheathed_keys()[0][1]                    # GS_Sheathed_Arrogant key 0: the exact stance


def _stance_row():
    """the stance as a row; its right-arm detach re-expressed so m1 already puts the folded arm where untwist_right does"""
    p = {g: list(v) for g, v in S0.items()}
    m1._PCH.clear(); P = m1.build([(0, p, 'lin'), (1, p, 'lin')])[0]; m1._PCH.clear()
    d = P['Torso'][1].T @ _untwist_shift(P)
    p['RA'][3] -= d[0]; p['RA'][4] += d[1]; p['RA'][5] += d[2]
    return p, dict(w={'L': 0.0, 'R': 0.0}, roll=0.0, fwd=0.0)


def _c2(keys, n):
    """C2 cubic spline through (frame, values) keys, zero velocity at the first and last key (held outside), frames 0..n:
    smoother than PCHIP (no acceleration step at the keys, the arms' jerk halves)"""
    f = np.array([k[0] for k in keys], float); v = np.array([k[1] for k in keys], float)
    z = np.zeros(v.shape[1])
    return CubicSpline(f, v, axis=0, bc_type=((1, z), (1, z)))(np.clip(np.arange(n + 1), f[0], f[-1]))


def _sm(u, a, b):
    """smoothstep 0 -> 1 over frames a..b"""
    return _smooth(min(1.0, max(0.0, (u - a) / (b - a))))


def _hermite(u, u0, u1, p0, p1, v0, v1):
    """cubic Hermite between (u0, p0, v0) and (u1, p1, v1), per channel (arrays), v per frame"""
    t, h = (u - u0) / (u1 - u0), u1 - u0
    return ((2 * t ** 3 - 3 * t ** 2 + 1) * p0 + (t ** 3 - 2 * t ** 2 + t) * h * v0 + (-2 * t ** 3 + 3 * t ** 2) * p1
            + (t ** 3 - t ** 2) * h * v1)


def _cen(side, v, inverse=False):
    """m1 arm [sw, inw, tw, ox, oy, oz] -> [sw, inw, tw, centre x, y, z] (the block's centre in torso space); inverse
    back. Paths are keyed on the centre: it says where the block is, so a path in front of the chest stays there."""
    s = 1 if side == 'R' else -1
    k = m1.JOINT[side + 'A'] + m1.Rx(v[0]) @ m1.Rz(-s * v[1]) @ m1.Ry(v[2]) @ np.array([s * 0.5, -0.5, 0])
    if inverse:
        o = np.array(v[3:]) - k; return [v[0], v[1], v[2], -s * o[0], o[1], o[2]]
    return [v[0], v[1], v[2], *(k + np.array([-s * v[3], v[4], v[5]]))]


def _arm(rows, key, keys, n, fade, into_walk):
    """arm per frame: a C2 spline through centre keys, cross-faded (centre space) with the walk's own arm over frames fade
    (a, b): into it (into_walk: the custom path hands over to the swing) or out of it (the swing hands over)"""
    c = _c2(keys, n); side = key[0]
    for u, (p, _x) in enumerate(rows):
        s = _sm(u, *fade)
        if not into_walk: s = 1 - s
        p[key] = _cen(side, list(c[u] * (1 - s) + np.array(_cen(side, p[key])) * s), inverse=True)


# WalkStart: the stance's left foot sits where the walk has it at f45 (planted, mid-stance), so the start IS the walk's
# f45-f84 (f84 = f0) run from the stance: the planted left foot ramps from rest to the floor speed in 5 f and is then on
# the walk's own track (it never skates), the right foot peels straight up off the floor (f0-f4), swings and joins the
# walk's swing at f56, the hips rise onto the left leg by f9, body and head are the walk's by f63. Arms (keyed on the
# block's centre, the folded right arm passes inward 90 without a pop): the bottom (left) forearm lets go first, dropping
# out from under, hand down, then down and forward into its forward swing; the top (right) one eases forward, slides out
# across the chest once the left has gone, opens out to the side and drops into the swing (different paths and 6-7 f
# apart: not twinned).
L_START, F_START = 39, 45
J_RF = 11                                        # the right foot is on the walk's swing from here
LIFT_RF = (4, -0.05, 0.09, -0.05, 0.015)         # (frame, dz, y, dz/df, dy/df): it peels up off the floor before it swings
START_RA = [(6, [0, 112, 0, 0.52, -0.06, -1.40]),         # [sw, inw, tw, centre in torso space]: eases forward off the left one
            (12, [2, 98, 0, 0.80, -0.10, -1.55]),         # slides out across the chest, a little lower (the left one has gone;
            (20, [10, 58, 0, 1.30, -0.20, -1.43]),        #   higher, the in-game camera sees the forearm over the shoulder)
            (27, [11, 18, 0, 1.65, -0.22, -0.98]),        # opens out, down at the side, outside the stepping thigh (v2: +0.07 out)
            (34, [-4, -11, 0, 1.63, 0.08, 0.00]),         # into the swing, next to where the walk's own arm is (f79-f83)
            (38, [-2, -14.5, 0, 1.64, 0.115, 0.00])]
START_RA_FADE = (32, 39)
START_LA = [(5, [0, 95, 0, -0.62, -0.47, -0.90]),         # the bottom (left) forearm lets go first: drops out from under,
            (11, [8, 62, 0, -1.00, -0.62, -1.10]),        #   hand down, in front of the belly (the forearms part by f11)
            (18, [25, 25, 0, -1.35, -0.45, -1.10]),       # down and forward (not out: the right one opens out, P8), clear of the thigh
            (24, [22, 0, 0, -1.60, -0.20, -0.70]),
            (30, [17, -10, 0, -1.65, 0.10, -0.15])]       # into the forward swing
START_LA_FADE = (28, 36)


def start_rows():
    if CORR is None: build()
    W = _rows(CORR); p0, _x0 = _stance_row()
    rows = [({g: list(v) for g, v in W[F_START + u][0].items()}, dict(W[F_START + u][1], w=dict(W[F_START + u][1]['w'])))
            for u in range(L_START + 1)]
    lf0 = np.array(W[F_START][0]['LF']); A = np.array(p0['LF']) - lf0       # stance - walk at f45 (left foot)
    vL = np.array(W[F_START + 1][0]['LF']) - lf0                              # the walk's floor speed there
    rf1 = np.array(W[F_START + J_RF][0]['RF']); vR = (np.array(W[F_START + J_RF + 1][0]['RF']) - np.array(W[F_START + J_RF - 1][0]['RF'])) / 2
    for u, (p, x) in enumerate(rows):
        s = _sm(u, 0, 18)                                                     # body and head into the walk; the hips rise
        sT = np.array([s, s, s, s, _sm(u, 0, 9), s])                          # onto the left leg sooner (as the right foot lifts:
        p['T'] = list(np.array(p0['T']) * (1 - sT) + np.array(p['T']) * sT)    # its top stays out of the torso)
        p['H'] = list(np.array(p0['H']) * (1 - s) + np.array(p['H']) * s)
        x['roll'] *= s; x['fwd'] *= s
        if u < 5:                                                             # left foot: from rest onto the walk's track
            t = u / 5; h = (2 * t ** 3 - 3 * t ** 2 + 1) + (t ** 3 - 2 * t ** 2 + t) * (-5 * vL[2] / A[2])
            p['LF'] = list(np.array(p['LF']) + np.r_[A[0] * (1 - _smooth(t)), 0.0, A[2] * h, 0.0])
        if u < J_RF:                                                          # right foot: peels up, then swings into the walk's swing
            a = np.array(p0['RF'], float); m = a + np.r_[0.0, LIFT_RF[2], LIFT_RF[1], 0.0]; vm = np.r_[0.0, LIFT_RF[4], LIFT_RF[3], 0.0]
            q = (_hermite(u, 0, LIFT_RF[0], a, m, np.zeros(4), vm) if u < LIFT_RF[0] else
                 _hermite(u, LIFT_RF[0], J_RF, m, rf1, vm, vR))
            k = _sm(u, 0, 8); q[0] = p0['RF'][0] * (1 - k) + rf1[0] * k; q[3] = p0['RF'][3] * (1 - k) + rf1[3] * k
            q[1] = max(q[1], 0.0); p['RF'] = list(q); x['w']['R'] = 0.0
    _arm(rows, 'RA', [(0, _cen('R', p0['RA']))] + START_RA, L_START, START_RA_FADE, True)
    _arm(rows, 'LA', [(0, _cen('L', p0['LA']))] + START_LA, L_START, START_LA_FADE, True)
    return rows


# WalkStop: from walk f44 (left foot planted mid-stance, right leg swinging through after its tuck) he stops: the planted
# left foot decelerates to rest in 7 f onto the stance's spot (in game the body stops, so it must not keep sliding), the
# right foot swings on and sets down flat under its hip, toes turning out, and he settles back onto his heels, chest out,
# into the stance. Arms: the left one was swinging forward, so it leads: forward first (clear of the thigh), across low
# in front of the belly, and waits there; the right one finishes its back swing, comes forward at the side, turns in low
# and crosses at chest height over the top of the waiting left forearm (never touching it), then the left tucks up under
# it into the fold. Low on purpose: the elevated in-game camera lifts a forearm held in front over the shoulder line.
L_STOP, F_STOP = 48, 44
STOP_LA = [(8, [24, 0, 0, -1.55, -0.15, -0.75]),          # [sw, inw, tw, centre]: forward first, clear of the thigh
           (16, [14, 45, 0, -1.15, -0.62, -1.05]),        # across, low in front of the belly
           (24, [0, 58, 0, -1.05, -0.64, -1.05]),         # waits there, under where the right one will lie
           (33, [0, 62, 0, -1.02, -0.64, -1.04]),
           (45, None)]                                    # tucks up under the right forearm into the fold (the stance's)
STOP_RA = [(7, [-10, -12, 0, 1.63, 0.10, 0.10]),          # the back swing ends, softly
           (16, [14, 10, 0, 1.55, -0.05, -0.90]),         # forward at the side
           (23, [12, 48, 0, 1.36, -0.45, -1.38]),         # in front of the right hip, turning in low (in-game camera)
           (32, [2, 95, 0, 0.85, -0.02, -1.55]),          # across, over the top of the waiting left forearm (never touching)
           (39, [0, 112, 0, 0.52, -0.06, -1.40]),
           (47, None)]                                    # settles: the left tucks in under it (the stance's)
STOP_FADE = (0, 6)                                        # the swing hands over to the fold


def stop_rows():
    if CORR is None: build()
    W = _rows(CORR); p1, _x1 = _stance_row()
    rows = [({g: list(v) for g, v in W[(F_STOP + u) % N][0].items()}, dict(W[(F_STOP + u) % N][1], w=dict(W[(F_STOP + u) % N][1]['w'])))
            for u in range(L_STOP + 1)]
    lf0 = np.array(W[F_STOP][0]['LF']); vz = W[F_STOP + 1][0]['LF'][2] - lf0[2]
    d = 2 * (p1['LF'][2] - lf0[2]) / vz                                     # decel frames: lands exactly on the stance's spot
    rf0 = np.array(W[F_STOP][0]['RF']); vR = (np.array(W[F_STOP + 1][0]['RF']) - np.array(W[F_STOP - 1][0]['RF'])) / 2
    for u, (p, x) in enumerate(rows):
        s = _sm(u, 0, 24)                                                     # body and head settle into the stance
        for g in ('T', 'H'): p[g] = list(np.array(p[g]) * (1 - s) + np.array(p1[g]) * s)
        x['roll'] *= 1 - s; x['fwd'] *= 1 - s
        x['w'] = {'L': 0.0, 'R': x['w']['R'] if u < 10 else 0.0}               # the left leg stays planted
        t = min(u / d, 1.0)                                                   # left foot: decelerates to rest
        p['LF'] = list(lf0 + (np.array(p1['LF']) - lf0) * (2 * t - 2 * t ** 3 + t ** 4))
        if u < 10:                                                            # right foot: swings on, sets down flat
            q = _hermite(u, 0, 10, rf0, np.array(p1['RF']), vR, np.zeros(4))
            k = _sm(u, 1, 9); q[0] = rf0[0] * (1 - k) + p1['RF'][0] * k; q[3] = rf0[3] * (1 - k) + p1['RF'][3] * k
            q[1] = max(q[1], 0.0); p['RF'] = list(q)
        else:
            p['RF'] = list(p1['RF'])
    for key, ks in (('LA', STOP_LA), ('RA', STOP_RA)):
        ks = [(f, _cen(key[0], p1[key]) if v is None else v) for f, v in ks]
        _arm(rows, key, [(0, _cen(key[0], rows[0][0][key]))] + ks, L_STOP, STOP_FADE, False)
    return rows


def build_start(): return _frames(start_rows())
def build_stop(): return _frames(stop_rows())


# beats: start f4 right foot peeled up / left forearm lets go, f11 forearms apart / right foot on the walk's swing, f20 right
# heel strike / right forearm opening out, f25 left toe-off, f39 = walk f0; stop f7 left foot at rest, f10 right foot down,
# f16 left forearm across low, f24 body settled, f32 right forearm across over the top, f41 folded
for _nm, _fn, _n, _beats, _an in ((START, build_start, L_START, [0, 4, 8, 11, 15, 20, 25, 30, 34], [(44, 0), (84, L_START)]),
                                  (STOP, build_stop, L_STOP, [0, 7, 10, 16, 24, 32, 37, 41, 45], [(43, 0), (55, 12)])):
    G.BUILDERS[_nm] = _fn
    CLIPS[_nm] = ([(f, None, None) for f in _beats] + [(_n, None, None)], None)
    LH[_nm] = []; REF[_nm] = 'Swagger Walk'; ANCHORS[_nm] = _an
    G.SOLE.add(_nm)
    G.WEAPON_FN[_nm] = G.back_mount([(0, _n)])
NOTES[START] = ('in place one-shot 0.65 s (lead: ~0.3-0.5): the walk\'s own f45-f84 run from the stance (its left foot is where the walk has it\n'
                'at f45; shorter = the planted foot skates); first step: right foot peels up, the left stays planted; arms: the left forearm\n'
                'drops out from under first, the right slides out across the chest and opens to the side; ref = the walk (it has no start)')
NOTES[STOP] = ('in place one-shot 0.8 s (R6 haynob walkend 0.75): leaves the walk at f44, left foot at rest in 7 f on the stance spot,\n'
               'right foot sets down flat under the hip, settles back onto the heels; arms fold left first (across, low), right across\n'
               'over the top, the left tucks up under it; ref = the walk, which keeps walking (it has no stop)')


def planted_speed(fr, tol=0.005):
    """per leg: frames on the floor and min / max backward speed (studs/s) of the contact edge while planted"""
    out = {}
    for leg in ('Left Leg', 'Right Leg'):
        low = np.array([((CORN @ P[leg][1].T) + P[leg][0])[:, 1].min() for P in fr])
        ed = [_edge(P, leg) for P in fr]
        on = low < tol; v = []
        for i in range(len(fr) - 1):
            if on[i] and on[i + 1] and ed[i][2] == ed[i + 1][2]:
                v.append((ed[i + 1][0] - ed[i][0]) * 60)
        out[leg] = (int(on.sum()), round(min(v), 3), round(max(v), 3))
    return out


def toe_clearance(fr):
    """per leg, from toe-off: (lowest corner over the floor at +1, +2, +3 f, the lowest it gets until the tuck, how far the
    toe edge drifts back in the world until the tuck) -- the true clearance, not the target's"""
    out = {}
    for side, leg in (('L', 'Left Leg'), ('R', 'Right Leg')):
        off = STANCE[side][1]; low = [float((CORN @ fr[(off + a) % N][leg][1].T + fr[(off + a) % N][leg][0])[:, 1].min()) for a in range(PIN + 1)]
        z0 = _toe_z(fr[off % N], leg, off)
        drift = max(_toe_z(fr[(off + a) % N], leg, off + a) - z0 for a in range(PIN + 1))
        out[side] = tuple(round(x, 3) for x in (low[1], low[2], low[3], min(low[3:]), drift))
    return out


def _round_head(fr):
    """the whole sheathed sword vs the real R6 head (round, ~1.25 across: a cylinder r 0.625; the gate's box is 1.0 deep)"""
    import gs_review as RV
    L, _nh = RV.sword_local(W); rh = -9.0
    for P in fr:
        g0, d, e = P.weapon; q = (g0 + np.outer(L[:, 0], d) + np.outer(L[:, 1], e) + np.outer(L[:, 2], np.cross(d, e)) - P['Head'][0]) @ P['Head'][1]
        rh = max(rh, float(np.minimum(0.625 - np.hypot(q[:, 0], q[:, 2]), 0.5 - np.abs(q[:, 1])).max()))
    return rh


def _gates_ok(g):
    cl = g['clipping']
    return (g['sole']['ok'] and max(v[0] for k, v in cl.items() if k != 'legs_crossing') <= 0.15 and cl['legs_crossing'] <= 0.05
            and g['weapon_in_body'] <= 0.05 and g['weapon_in_arms'][0] <= 0.05 and g['sheath_in_body'][0] <= 0.05
            and g['arm_head'][0] <= 0.15 and g['arm_leg'][0] <= 0.15
            and max(v[0] for v in g['peak_deg_per_frame'].values()) <= 35 and max(v[0] for v in g['jerk'].values()) <= 15)


if __name__ == '__main__':
    import critic_tools as ct, gs_review as RV
    fr = G.frames(NAME)
    seam = max(float(np.abs(fr[0][k][0] - fr[N][k][0]).max()) for k in fr[0])
    ps = planted_speed(fr); g = RV.gates(NAME, fr, G); rh = _round_head(fr); tc = toe_clearance(fr)
    print(NAME, len(fr), 'f; seam %.1e; authored speed %.3f studs/s' % (seam, AUTHORED_SPEED), ps)
    print({k: g[k] for k in ('peak_deg_per_frame', 'jerk', 'clipping', 'weapon_in_arms', 'sheath_in_body', 'arm_head', 'arm_leg')},
          'round head %+.3f' % rh)
    print('toe after toe-off (lowest corner +1/+2/+3 f, lowest until the tuck, world drift back until the tuck):', tc)
    m, sp, _ch = ct.metrics(fr)
    pk = max(float(v.max()) for v in sp.values()); jk = max(float(np.abs(np.diff(v)).max()) for v in sp.values())
    k = MAX_WALKSPEED / AUTHORED_SPEED                                    # in game: peak scales with the rate, jerk with its square
    print('in game at WalkSpeed %g (rate %.2f): peak %.1f deg/f@30, jerk %.1f; U3 limit WalkSpeed %.2f (peak alone %.2f)'
          % (MAX_WALKSPEED, k, pk * k, jk * k * k, (15 / jk) ** 0.5 * AUTHORED_SPEED, 35 / pk * AUTHORED_SPEED))
    assert seam < 0.005 and all(abs(a - AUTHORED_SPEED) < 0.01 and abs(b - AUTHORED_SPEED) < 0.01 for _n, a, b in ps.values()), ps
    assert _gates_ok(g) and rh <= 0.0, g
    assert all(c1 >= 0.03 and c2 >= 0.08 and c3 >= 0.1 and lo >= 0.1 and dr <= 0.005 for c1, c2, c3, lo, dr in tc.values()), tc
    assert pk * k <= 35 and jk * k * k <= 15, (pk * k, jk * k * k)

    # start / stop one-shots: exact ends, gates, clean arm paths
    stance, H = G.frames(AR.SNAME)[0], {q: np.array(v) / 2 for q, v in ct.SIZE.items()}
    pen = lambda P, a, b: ct._pen(P[a][0], P[a][1], H[a], P[b][0], P[b][1], H[b])
    def same(A, B):
        return max(max(max(float(np.abs(A[q][0] - B[q][0]).max()), float(np.abs(A[q][1] - B[q][1]).max())) for q in A),
                   max(float(np.abs(np.asarray(a) - np.asarray(b)).max()) for a, b in zip(A.weapon, B.weapon)))
    for nm, first, last in ((START, stance, fr[0]), (STOP, fr[F_STOP], stance)):
        fo = G.frames(nm); g = RV.gates(nm, fo, G); _m, so, _c = ct.metrics(fo)
        e0, e1 = same(fo[0], first), same(fo[-1], last)
        rl = np.array([pen(P, 'Left Arm', 'Right Arm') for P in fo])
        at = max(max(pen(P, 'Left Arm', 'Torso'), pen(P, 'Right Arm', 'Torso')) for P in fo)
        mono = max(rl[i + 1] - rl[i] for i in range(len(rl) - 1)) if nm == START else max(rl[:i + 1].max() - rl[i] for i in range(len(rl)))
        pk1 = max(float(v.max()) for v in so.values()); jk1 = max(float(np.abs(np.diff(v)).max()) for v in so.values())
        print(nm, len(fo), 'f; ends %.1e / %.1e; arms crossed %.2f -> %.2f, against their path %.3f; arm in chest <= %.2f; round head %+.3f;'
              % (e0, e1, rl[0], rl[-1], mono, at, _round_head(fo)),
              {q: g[q] for q in ('clipping', 'arm_head', 'arm_leg', 'weapon_in_arms', 'sheath_in_body')}, 'sole', g['sole']['ok'],
              'peak %.1f jerk %.1f -> own U3 rate cap %.2f (WalkSpeed %.2f)' % (pk1, jk1, min(35 / pk1, (15 / jk1) ** 0.5),
                                                                              min(35 / pk1, (15 / jk1) ** 0.5) * AUTHORED_SPEED))
        assert e0 < 1e-9 and e1 < 1e-9 and _gates_ok(g) and _round_head(fo) <= 0.0, (nm, e0, e1, g)
        assert pk1 * k <= 35 and jk1 * k * k <= 15, (nm, pk1 * k, jk1 * k * k)   # U3 also at the loop's rate up to MAX_WALKSPEED
        assert mono <= 0.01 and at <= 0.125, (nm, mono, at)      # the forearms only part / only meet; never deeper in the chest
                                                                  # than the stance's own crossed arms (0.12)
    print('ok')
