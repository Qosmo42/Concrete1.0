"""GS_Walk_LaidBack: the laid-back character's walk, sword on the back (movement + hits set). Reference: MixamoRef
'Standing Walk Forward' (80 f, f79 == f0: a 79-frame / 1.317 s cycle).

    python3 critic/gs_review.py mv_walk_laidback GS_Walk_LaidBack ../mv        (PYTHONPATH=gen:ref:critic)
    python3 gen/mv_walk_laidback.py                                            (self-check: seam, planted speed, gates,
                                                                                the whole sword incl. crossguard, toe peel)

What the reference is: a slow guarded walk (90 steps/min), body bladed to the right (chest -51 +-5, hips -37 +-7, the trunk
turning with the forward leg: most right-turned as the left leg lands), chest pitched 20, right forearm held forward, left
arm hanging out and swinging. Heel strikes L f21 / R f61, toe-offs R f26 / L f62 (the right foot stays down longer: 44 vs
41 f), swing feet low (lowest point ~0.12 at passing, 0.2-0.3 at the reach before the heel strike), hips bob 0.19 (low
just after each heel strike). Travel 3.10 studs per cycle (x K_LEG) = 2.35 studs/s.

Authored speed 2.35 studs/s = the Mixamo travel. R6 reference walks (ref/library.py, contact point of the sole while on the
floor / foot bottom over the lowest 40% of the cycle): hq_combat Walk 2.1-2.2 / 2.4 (1.33 s cycle, the closest gait),
haynob Walk(V3) 4.2 / 3.8 (1.17 s), haynob walk 4.0 / 4.1, Walk(V2) 7.8 / 5.9, evade Walk ~9 / 6.6-8.2; a lazy walk sits
at the low end. Tuck in those walks: trailing leg 30-51 deg back, foot 0.55-0.62 up, <= 1.38 behind the torso centre.

R6, blocked by eye at those beats (U26: nothing driven from the Mixamo joints; numbers measured, then keyed):
- In place, same 79-frame cycle and beats; planted feet slide straight back at the authored speed V (below), heel strike
  (leg forward: back edge down), roll through flat, toe-off (leg back: front edge down); feet face the travel line (a toed
  pitched leg leans sideways from the back camera, U30). The contact edge is locked to the floor (lock(): heel edge, sole,
  toe edge all move back at exactly V; v3 ran +0..+8% at heel strike / toe-off).
- U22 at walk scale: the trailing heel flicks up behind, leg 44-45 deg back with its top at the socket (under the torso),
  the foot on the 2-stud circle round the hip (0.59-0.64 up, toe corner 0.21-0.27) and <= 1.54 behind the torso centre
  (R6 walks: 30-55 back, 0.55-0.62 up); it comes down the circle (arc key) to a low, lazy passing (~0.05 over the floor).
  v5: the toe peels straight up first (3 f still in the world, 0.3 up), then the heel flicks back in the air (the toe
  skidded back 0.27-0.30 near the floor, now 0.03 / 0.07); the reach before the heel strike is 0.06 higher (swing foot under
  0.10 on 36% / 45% of the swing, was 57% / 72%; R6 walks 8-48%).
- Personality (GS_Sheathed_LaidBack): left hand stays behind the head (that is also how the left arm clears the blade:
  it never swings back; the raised elbow bobs up to 0.06 with each step, never below the rest pose; v5: the arm sits 0.25
  further out than the stance's so the sheathed sword's crossguard clears it), head hanging 13 and
  lolled right, torso turned right (-18 +-5 twisting with the hips, vs the ref's bladed -44 trunk), leaning back a touch
  (-1, persona -2) and sunk onto the right side (held roll -3), right arm dangling and swinging loosely and late (+33 /
  -27 vs the torso: 1.1 studs in the world, half an R6 walk's), feet barely clearing the floor at passing, the right foot
  lingering on the ground (the ref's longer right stance).
- U21: bob 0.046, roll -3 +-1.5 (held lean = the persona's sunk hip), sway +-0.03, pitch -1 +-0.8.
"""
import numpy as np
from scipy.interpolate import CubicHermiteSpline

from gsword import *          # noqa: F401,F403  (frames, CLIPS, LH, REF, LOOPS, NOTES, ANCHORS, W ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G
import m1
import gs_persona_laidback as LB          # the stance (REST_S): read only
from gs_loco import lp as _lp              # periodic PCHIP of (frame, value) keys -> N + 1 rows

NAME = 'GS_Walk_LaidBack'
N = 79                                    # ref cycle: f79 == f0
TRAVEL = 3.10                             # studs per cycle (ref hips 1.396 m x K_LEG)
V = TRAVEL / N                            # 0.0392 studs/frame = 2.35 studs/s (authored speed)
AUTHORED_SPEED = V * 60
MAX_WALKSPEED = 4.0                       # game: the loop plays at rate WalkSpeed / AUTHORED_SPEED. Above ~4 (1.7x, 2.6 steps/s)
                                          # the legs' jerk (5.1, grows with the rate squared) passes U3's ~15 (self-check); 2.35
                                          # is the ref's lazy 1.5 steps/s. The default WalkSpeed 16 plays it 6.8x (a scurry):
                                          # a faster walk state needs a longer-stride re-key, not a higher rate
START = 7                                 # the clip starts at ref f7 (v6, verifier): the phase nearest GS_Sheathed_LaidBack's f0
                                          # (left foot forward reaching for its heel, weight on the right foot): the idle -> walk
                                          # fade moves the left foot 0.35 / right 0.15 (from ref f0: 1.17 / 0.25)

def lp(keys, n=None): return _lp(keys, n or N)[:, 0]


# beats (ref frames; clip frame = ref frame - START, mod N)
L_ON, R_OFF, R_ON, L_OFF = 21, 26, 61, 62

# ------------------------------------------------------------------ torso (world), head, arms: keys at the beats
YAW = lp([(24, -23.0), (64, -13.0)])                     # turns with the forward leg (most right-turned as the left lands)
PITCH = lp([(16, -1.8), (36, -0.2), (62, -1.6)])         # leaning back a touch like the persona (-2; ref 20 is its guard lean), +-0.8
ROLL = lp([(30, -1.5), (68, -4.5)])                      # held -3 (sunk right side) +-1.5 toward the stance foot
SWAY = lp([(36, -0.03), (76, 0.03)])                     # x toward the stance foot
BOB = lp([(4, 0.063), (26, 0.018), (43, 0.063), (66, 0.017)])   # low just after each heel strike (ref f26/f66); mean +0.04:
# a planted leg standing on its heel / toe edge reaches 2.0-2.06 up, so the hips sit there (leg tops out of the torso, U8);
# v5 +0.01: room for the higher reach (the right swing leg top 0.141 -> 0.131)
T_ROWS = np.column_stack([YAW, PITCH, ROLL, SWAY, BOB, np.zeros(N + 1)])

H_YAW = 10 + 0.6 * (-18 - YAW)                               # head keeps looking ~down the path while the trunk twists; 10 =
                                                             # the sheathed idle's (v6, was 12: turned into the shared raised hand)
H_PITCH = lp([(8, -11.5), (27, -14.5), (47, -11.5), (67, -14.5)])   # hanging head nods after each heel strike
H_ROLL = lp([(36, -5.5), (74, -10.5)])                    # lolled right, swaying lazily with the trunk (late)

RA0 = list(LB.REST_S['RA']); RA0[3] = -0.17                 # stance arm [-2, -4, 0, -0.1, -0.12, 0.05]: hanging, shoulder
                                                             # dropped; 0.07 further out: clears the walking right thigh
RA_SW = lp([(25, 33.0), (65, -27.0)])                     # contralateral, late (loose): peaks 4 f after the opposite heel strike;
                                                             # v4 (was +22/-16): the trunk twist ate the swing; hand 0.64 -> 1.10 studs
                                                             # fore-aft in the world (R6 walks 1.65-2.67: still a lazy half swing)
RA_IN = lp([(25, 2.0), (65, -10.0)])                      # a hair across in front (4 touched the right thigh at toe-off), flops out behind
LA0 = list(LB.REST_S['LA'])                                  # hand behind the head: exactly the sheathed idle's raised arm (v6),
                                                             # so the idle <-> walk fade doesn't slide it (v5 sat 0.25 out / 0.04 back
                                                             # to clear mount v3; under v4 the whole sword, crossguard included,
                                                             # clears it: 0.000)
LA_OY = lp([(10, 0.06), (30, 0.0), (49, 0.06), (69, 0.0)])   # the raised elbow bobs with each step, a few frames late (the idle's
                                                             # breath lifts it 0.08); never below the rest pose: the blade's flat is under it


# ------------------------------------------------------------------ feet (world targets; planted = exact constant speed)
def _socket_mean(side):
    """mean world position of a hip socket over the cycle"""
    s = 1 if side == 'R' else -1
    pts = [np.array([t[3], 3 + t[4], t[5]]) + G._RT(t) @ np.array([s * 0.5, -1.0, 0]) for t in T_ROWS]
    return np.mean(pts, axis=0)


SOCK = {'R': _socket_mean('R'), 'L': _socket_mean('L')}
FOOT_YAW = {'R': -4.0, 'L': 1.0}
SPREAD = {'R': 0.06, 'L': -0.13}       # feet outside the sockets: the turned torso brings the hips < 1 stud apart (legs_crossing)
# stance: contact z (vs the socket) chosen so the stance is centred under the hip; swing keys (frame, z, y, dz/df, dy/df)
# vs the socket: lift moving back at the stance speed, tuck (heel flicks up behind, the foot on the 2-stud circle round the
# socket: leg TUCK deg back, its top at the hip; U22 at walk scale, the sole shows to the back camera), down the circle to a
# low passing (vertical leg: the foot scuffs ~0.05 over the floor), reach past the landing spot with the heel leading,
# then back onto the ground at the stance speed (no skid at contact)
STANCE = {'R': (R_ON, R_OFF + N), 'L': (L_ON, L_OFF)}
TUCK = 53.0                     # v6 (v4-v5 45, was 37-38: the toe corner rose only 0.13, the step read as a shuffle from the
                                # back); R6 walks tuck 30-55 back, foot 0.55-0.62 up. 53 with the top dropped TUCK_DROP keeps
                                # the toe corner where 45 had it
# U22 tuck detach (v6, verifier): on the back swing the leg's top drops and tucks forward under the body (run v5: 0.45 down /
# 0.95 forward at 112 back; R6 walks at their 51-55 tuck: haynob Walk(V3)/(V2) 0.24 down / 0.42-0.51 forward, walk 0.52 / 0.13).
# Walk scale: 0.2 down, 0.3 forward (U22: the top within ~0.3 of the torso centre fore-aft), scaled by how far back the leg
# points (0 below TUCK_A0, full at TUCK): a leg nearer vertical has its foot ~0.05-0.1 over the floor (lazy passing)
TUCK_DROP, TUCK_FWD, TUCK_A0 = 0.20, 0.30, 30.0
TUCK_AT = 9                     # frames from toe-off to the tuck key


def _circ(side, f, ang, dang=0.0):
    """swing key on the 2-stud circle round the hip socket, ang deg (+ = foot behind) turning dang deg/f: the leg hangs
    from the hip (a key inside the circle pushes the leg top into the torso)"""
    a, da = np.radians(ang), np.radians(dang)
    return (f, 2 * np.sin(a), SOCK[side][1] - 2 * np.cos(a), 2 * np.cos(a) * da, 2 * np.sin(a) * da)


def _stance_z(side, corr=None):
    """per stance frame (0 = heel strike .. toe-off) the bottom-centre target z vs the socket: back at V, centred under the
    hip, + the rocker correction (lock)"""
    on, off = STANCE[side]; n_st = off - on
    return np.array([-0.5 * V * n_st + V * a + (corr[a] if corr is not None else 0.0) for a in range(n_st + 1)])


def _swing_keys(side, zs):
    on, off = STANCE[side]; f0 = off % N; f1 = f0 + N - (off - on)      # toe-off .. next heel strike (swing frames)
    v_on, v_off = zs[1] - zs[0], zs[-1] - zs[-2]
    # v5 peel (verifier): 3 f after toe-off the foot is still moving back at V (still in the world) but 0.3 up, so the toe
    # rises off the floor before the heel flicks back into the tuck (it skidded back 0.27-0.30 within 0.12 of the floor)
    peel = (f0 + 3, zs[-1] + 3 * V, 0.30, V, 0.08)
    if side == 'R':      # v5 reach 0.06 higher (verifier: the swing foot was under 0.10 on 72% of the swing, R6 walks 8-48%)
        mid = [_circ('R', f0 + TUCK_AT, TUCK), _circ('R', f0 + 14, 31.0, -5.5), (f0 + 19, 0.02, 0.05, -0.16, 0.0),   # v6 31
               # (was 28): the fall from the higher tuck keeps v5's slope (right-leg jerk 5.5 -> 4.6)
               (f1 - 6, -0.98, 0.32, 0.0, 0.0)]
    else:
        mid = [_circ('L', f0 + TUCK_AT, TUCK), _circ('L', f0 + 15, 29.0, -4.5), (f0 + 21, 0.02, 0.06, -0.15, 0.0),
               (f1 - 6, -0.95, 0.34, 0.0, 0.0)]
    return [(f0, zs[-1], 0.0, v_off, 0.03), peel] + mid + [(f1, zs[0], 0.0, v_on, -0.03)]


def foot_rows(side, corr=None):
    on, off = STANCE[side]; n_st = off - on
    zs = _stance_z(side, corr); k = _swing_keys(side, zs)
    f = np.array([x[0] for x in k], float)
    hz = CubicHermiteSpline(f, [x[1] for x in k], [x[3] for x in k])
    hy = CubicHermiteSpline(f, [x[2] for x in k], [x[4] for x in k])
    sx, sz = SOCK[side][0], SOCK[side][2]
    rows = []
    for t in range(N + 1):
        a = (t - on) % N                                  # frames since this foot's contact
        if a <= n_st:
            z, y = zs[a], 0.0
        else:
            u = k[0][0] + (a - n_st)                       # absolute swing frame
            z, y = float(hz(u)), max(float(hy(u)), 0.0)
        rows.append([sx + SPREAD[side], y, sz + z, FOOT_YAW[side]])
    return np.array(rows)


def keys(corr=None):
    corr = corr or {}
    LF, RF = foot_rows('L', corr.get('L')), foot_rows('R', corr.get('R'))
    out = m1.Loop()
    for f in range(N + 1):
        RA = [RA0[0] + RA_SW[f], RA0[1] + RA_IN[f], 0, *RA0[3:]]
        LA = list(LA0); LA[4] += LA_OY[f]
        out.append((f, dict(T=list(T_ROWS[f]), H=[float(H_YAW[f]), float(H_PITCH[f])], RA=RA, LA=LA,
                            LF=list(LF[f]), RF=list(RF[f])), 'lin'))
    out[N] = (N, out[0][1], 'lin')
    return out


LAG = {'H': 3}


def _raw(corr=None):
    m1._PCH.clear(); fr = m1.build(keys(corr), LAG); m1._PCH.clear()
    return fr


def _edge(P, leg):
    """(contact edge z, where that edge would be with the sole flat) of a planted leg: the heel edge while the leg leans
    forward (heel lower), the toe edge while it leans back (mv_walk_arrogant._edge, ported)"""
    c, R = P[leg]
    heel, toe = c + R @ np.array([0, -1.0, 0.5]), c + R @ np.array([0, -1.0, -0.5])
    sgn = 1.0 if heel[1] <= toe[1] else -1.0
    e = heel if sgn > 0 else toe
    yaw = np.radians(FOOT_YAW['R' if leg.startswith('Right') else 'L'])
    return e[2], (c + R @ np.array([0, -1.0, 0]))[2] + sgn * 0.5 * np.cos(yaw)


def lock(iters=3):
    """rocker lock (mv_walk_arrogant.lock, ported; critic r3): during the stance the contact edge (heel, then the sole, then
    the toe) moves back at exactly V. The bottom-centre target is linear in time and the edge sits 0.5 cos(tilt) from it, so
    the edge ran up to +8% fast at heel strike and toe-off; shift the target by 0.5 (1 - cos tilt) (the leg slides fore-aft
    on its socket, U6) and rebuild (the shift changes the tilt a little)"""
    corr = {'L': np.zeros(N + 1), 'R': np.zeros(N + 1)}
    for _ in range(iters):
        fr = _raw(corr)
        for side, leg in (('L', 'Left Leg'), ('R', 'Right Leg')):
            on, off = STANCE[side]
            for a in range(off - on + 1):
                ez, ez_flat = _edge(fr[(on + a) % N], leg)
                corr[side][a] = ez_flat - ez
    return corr


CORR = None


def _smooth(u): u = np.clip(u, 0, 1); return u * u * (3 - 2 * u)


def _tuck_off(R, a):
    """U22 tuck-detach offset (world) of a swing leg a frames after its toe-off: the drop follows how far back the leg points
    (TUCK_A0 .. TUCK deg); so does the forward tuck, except that on the way up it eases in from the toe-off (so the forward
    slide meets the heel flick early: a toe still near the floor isn't dragged back)"""
    ax = R @ np.array([0, -1.0, 0]); wd = _smooth((np.degrees(np.arctan2(ax[2], -ax[1])) - TUCK_A0) / (TUCK - TUCK_A0))
    wf = max(wd, _smooth(a / TUCK_AT)) if a <= TUCK_AT else wd
    return np.array([0, -TUCK_DROP * wd, -TUCK_FWD * wf])


def build():
    global CORR
    if CORR is None: CORR = lock()
    fr = _raw(CORR)
    for side, leg in (('L', 'Left Leg'), ('R', 'Right Leg')):   # U22 tuck detach: the swing leg slides down and forward (path
        on, off = STANCE[side]                                    # direction) off its socket; planted frames untouched
        for i, P in enumerate(fr):
            a = (i - off) % N
            if a == 0 or a >= N - (off - on): continue
            c, R = P[leg]; P[leg] = (c + _tuck_off(R, a), R)
    for i, P in enumerate(fr):                            # head roll (the pose model has none), pivot at the neck, lagged like H
        T, RT = P['Torso']; _c, RH = P['Head']
        Rr = RH @ m1.Rz(float(H_ROLL[(i - LAG['H']) % N]))
        P['Head'] = (T + RT @ np.array([0, 1.0, 0]) + Rr @ np.array([0, 0.5, 0]), Rr)
    fr = fr[START:N] + fr[:START]                         # start at ref f START (periodic: the seam stays exact)
    return fr + [dict(fr[0])]                             # a copy: gsword.frames untwists every frame object once


BEATS = sorted((f - START) % N for f in (4, 15, 21, 26, 35, 45, 55, 61, 71))   # clip frames of: L pass, L reach, L strike,
                                                                               # R off, R tuck, R pass, R reach, R strike, L tuck
G.BUILDERS[NAME] = build
CLIPS[NAME] = ([(f, None, None) for f in BEATS] + [(N, None, None)], None)
LH[NAME] = []; REF[NAME] = 'Standing Walk Forward'; LOOPS.add(NAME)
NOTES[NAME] = ('in place, authored speed %.2f studs/s; trunk -18+-5 (ref chest -51, hips -37), pitch -1 (persona; ref 20: guard lean), '
               'held roll -3 (persona);\nleft hand behind the head (clears the blade), right arm loose (ref holds it forward); '
               'bob 0.046 (ref 0.19, U21); swing foot ~0.05 over the floor at passing (lazy; ref 0.12-0.2)\n'
               'U22 tuck 53 back, top 0.2 down / 0.3 fwd; starts at ref f%d (idle fade); game: rate = WalkSpeed / %.2f, '
               'WalkSpeed <= %g (U3 jerk 15), not the default 16' % (AUTHORED_SPEED, START, AUTHORED_SPEED, MAX_WALKSPEED))
ANCHORS[NAME] = [(START, 0), (START + N, N)]
G.SOLE.add(NAME)
G.WEAPON_FN[NAME] = G.back_mount([(0, N)])


BOT = np.array([[sx * 0.5, -1.0, sz * 0.5] for sx in (-1, 1) for sz in (-1, 1)])


def planted_speed(fr):
    """per leg: (frames on the floor, min / max backward speed in studs/s of the sole's contact point: the leg-local point
    (mean of the bottom corners on the floor: heel edge, whole sole or toe edge) followed from one frame to the next, i.e.
    the skate of the material that touches the floor. The bottom centre is not on the floor while the leg rolls over its
    heel / toe edge, so it is not the measure (v2's self-check read it: +18%)."""
    out = {}
    for leg in ('Left Leg', 'Right Leg'):
        v = []
        for P0, P1 in zip(fr[:-1], fr[1:]):
            (c0, R0), (c1, R1) = P0[leg], P1[leg]; y0, y1 = (BOT @ R0.T + c0)[:, 1], (BOT @ R1.T + c1)[:, 1]
            if y0.min() > 0.005 or y1.min() > 0.005: continue
            loc = BOT[y0 <= y0.min() + 0.03].mean(0)
            v.append(((R1 @ loc + c1) - (R0 @ loc + c0))[2] * 60)
        out[leg] = (len(v), round(float(min(v)), 3), round(float(max(v)), 3))
    return out


def toe_scrape(fr):
    """per lift-off (leg, frame, studs): how far the lowest bottom corner moves BACKWARD in the world (the character moving
    forward at V) while it is still under 0.12 after leaving the floor (verifier r4: 0.27-0.30, a skid; R6 walks move it forward)"""
    out = []
    for leg in ('Left Leg', 'Right Leg'):
        W = np.array([BOT @ fr[i][leg][1].T + fr[i][leg][0] - np.array([0, 0, V * i]) for i in range(N)])
        low = W[:, :, 1].min(1)
        for i in range(N):
            if not low[i] < 0.03 <= low[(i + 1) % N]: continue
            back, j = 0.0, i
            while low[(j + 1) % N] < 0.12 and j - i < N:
                k = int(np.argmin(W[j % N, :, 1])); j1 = (j + 1) % N
                back += W[j1, k, 2] - W[j % N, k, 2] - (V * N if j1 < j % N else 0.0); j += 1
            out.append((leg[0], i, round(float(back), 3)))
    return out


def tuck(fr):
    """U22 per leg at its tuck (the swing frame pointing furthest back): (deg back, leg top vs its socket in torso space:
    drop (+ = down), forward, the foot's bottom centre behind the torso centre (world))"""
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


if __name__ == '__main__':
    import critic_tools as ct, gs_review as RV
    fr = G.frames(NAME)
    seam = max(float(np.abs(fr[0][k][0] - fr[N][k][0]).max()) for k in fr[0])
    m, sp, _c = ct.metrics(fr)
    kink = lambda s: abs((s[0] - s[-1]) - 0.5 * ((s[1] - s[0]) + (s[-1] - s[-2])))
    vjump = max(kink(s) for s in sp.values())         # speed step across the seam vs its neighbours' (deg/f @30): the seam
                                                      # sits mid-swing (START), where the plain step is the leg's acceleration
    ps = planted_speed(fr); g = RV.gates(NAME, fr, G); cl = g['clipping']; ts = toe_scrape(fr); tk = tuck(fr)
    pk = max(v[0] for v in m['peak_deg_per_frame'].values()); jk = max(v[0] for v in m['jerk'].values())
    k = MAX_WALKSPEED / AUTHORED_SPEED                                    # in game at the cap: peak scales with the rate, jerk
    idle0 = G.frames(LB.NAME_S)[0]                                        # with its square (U3); the idle -> walk fade
    fade = {l[0]: round(float(np.linalg.norm(fr[0][l][0] - fr[0][l][1][:, 1] - idle0[l][0] + idle0[l][1][:, 1])), 2)
            for l in ('Left Leg', 'Right Leg')}
    print(NAME, len(fr), 'f; seam %.1e, speed kink %.3f deg/f; authored speed %.3f studs/s' % (seam, vjump, AUTHORED_SPEED), ps)
    print({k_: g[k_] for k_ in ('peak_deg_per_frame', 'jerk', 'clipping', 'arm_head', 'arm_leg', 'weapon_in_arms', 'sheath_in_body')},
          'toe scrape', ts, 'tuck (deg, drop, fwd, foot behind)', tk, 'idle fade feet', fade)
    print('in game at WalkSpeed %g (rate %.2f): peak %.1f deg/f@30, jerk %.1f' % (MAX_WALKSPEED, k, pk * k, jk * k * k))
    assert seam < 0.005 and vjump < 0.1, 'loop seam'
    assert all(abs(lo / AUTHORED_SPEED - 1) <= 0.02 and abs(hi / AUTHORED_SPEED - 1) <= 0.02 for _n, lo, hi in ps.values()), ps
    assert g['sole']['ok'] and max(v[0] for k_, v in cl.items() if k_ != 'legs_crossing') <= 0.15 and cl['legs_crossing'] <= 0.05, g
    assert g['weapon_in_arms'][0] <= 0.05 and g['sheath_in_body'][0] <= 0.05, 'sheathed sword (crossguard included) in the body'
    assert LA0 == list(LB.REST_S['LA']), 'raised left arm differs from the sheathed idle (the fade would slide it)'
    assert all(0.15 <= d <= 0.25 and 0.2 <= f <= 0.3 and b <= 2.0 for _a, d, f, b in tk.values()), tk   # U22 at walk scale
    assert max(fade.values()) <= 0.4, fade
    assert len(ts) == 2 and max(b for _l, _f, b in ts) <= 0.10, ts
    assert g['arm_head'][0] <= 0.15 and g['arm_leg'][0] <= 0.15
    assert pk <= 35 and jk <= 15 and pk * k <= 35 and jk * k * k <= 15, (pk, jk, pk * k, jk * k * k)
    print('ok')
