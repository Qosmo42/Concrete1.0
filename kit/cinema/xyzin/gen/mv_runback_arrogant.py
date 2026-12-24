"""GS_RunBack_Arrogant: the arrogant character backing off at a run, sword on the back (movement + hits set). Reference:
MixamoRef 'Standing Run Back' (48 f, f47 == f0: a 47-frame / 0.783 s cycle, 3.47 studs of travel x K_LEG = 4.43 studs/s).

    python3 critic/gs_review.py mv_runback_arrogant GS_RunBack_Arrogant ../mv     (PYTHONPATH=gen:ref:critic)
    python3 gen/mv_runback_arrogant.py         (self-check: seam, planted speed, swing clearance, legs at MAX_WALKSPEED)

What the reference is: a backpedal jog with flight. Right foot down f40 -> f6 (lands ~under the hips, pushes off 0.64 in
front), flight f7-15, left foot down f16 -> f28, flight f29-39; one stride per cycle. Chest pitched 17-23 forward, chest
turned 27-47 to its right (most at f15, least at f38: away from the reaching leg), roll 1-18 (over the left foot), hips
bob 0.23 (lowest mid-stance, highest mid-flight), knees always bent, feet mostly in front of the hips, arms pumping in front.

R6, blocked by eye at those beats (U26: nothing driven from the Mixamo joints; numbers measured, then keyed):
- Personality (GS_Sheathed_Arrogant, read only): leaned back 6 with the chest out, chin up 13 (19 back in world) and the
  face held on the opponent, torso turned 13 to its right (the stance's -12) and swaggering +-9.5 with the steps (the ref
  chest's +-10.4, GS_Walk_Arrogant's +-10), arms folded the whole way (the stance's own FOLD / FOLD_IN, settling 0.07 a few
  frames after each landing): it doesn't even unfold its arms to back off. The folded arms are also how the left arm clears
  the blade: they never swing back.
- Legs: R6 rigid blocks, so the backpedal lands on the toe edge behind the hip, rolls flat under it and leaves on the heel
  edge in front (the mirror of a forward walk's heel strike / toe-off; never the side edge, U30). The planted contact edge
  slides forward at exactly the authored speed (in place: the character backs off). The leg that just left the ground in
  front stays tucked (U22): it barely floats on (+2 deg), swings back under the hip while the body is up in the flight
  (a rigid leg can only pass vertical with the body high: the ref passes at f21 on a bent knee), reaches back (-27, foot
  <= 0.89 behind the torso centre) and paws onto the next toe strike at the ground speed (no skid).
- U21: sway +-0.03, roll -1.3..2.3, pitch +-1.2, no surge; the run bounce is Run(LowHP)'s, warped onto our toe strikes
  like run v5 (0.19: high through the flight into the landing, low ~45 % into the step); the head lags it ~1 f (0.21).
- Authored speed 5.64 studs/s (stride 4.42 per cycle). Measured: Mixamo 4.43; R6 haynob 'Back run' 14.0 (0.533 s cycle),
  'BackRun' 6.4-7.2 (the same poses at 1.167 s), 'back walk' 4.65. Rigid legs need ~+-17 deg of stance to read as running
  steps (the ref's 1.03-stud stance would be +-14 on knees), so the stride is ~27 % longer than the ref's.
- Game side (the lead's call): rate = WalkSpeed / 5.64. Backpedal WalkSpeed ~8 keeps the slow tempo (1.42x, 3.6 steps/s);
  above MAX_WALKSPEED 11 the legs pass U3's jerk ~15; the default 16 plays 2.84x (a scurry). Fade GS_Walk_Arrogant <->
  this clip over >= 0.2 s (the walk swings its arms out, this one folds them: 115-128 deg per arm); the sheathed idle blends
  with any fade (same arms).
"""
import numpy as np
from scipy.interpolate import CubicHermiteSpline, PchipInterpolator

from gsword import *          # noqa: F401,F403  (CLIPS, LH, REF, LOOPS, NOTES, ANCHORS, W ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G
import m1
import gs_persona_arrogant as AR          # the stance and its folded arms: read only
import run5 as R5                         # run v5's Run(LowHP) bounce curve: read only

NAME = 'GS_RunBack_Arrogant'
N = 47                                    # ref cycle: f47 == f0
V = 0.094                                 # studs/frame the planted contact edge slides forward (the character backs off)
AUTHORED_SPEED = V * 60                   # studs/s
MAX_WALKSPEED = 11.0                      # game: the loop plays at rate WalkSpeed / AUTHORED_SPEED. Above ~11 (1.95x) the legs'
                                          # jerk passes ~15 (U3; self-check); ~8 (1.42x, 3.6 steps/s) keeps the slow tempo. The
                                          # default WalkSpeed 16 (2.84x, 7.3 steps/s) is a scurry: the lead caps the backpedal

# beats (our frame; ref in brackets): toe strike, heel-off
ON = {'R': 40, 'L': 16}                   # [40], [16-17]
OFF = {'R': 56, 'L': 31}                  # f9 [7], f31 [29]: a little longer on the ground than the ref (controlled)


def per(keys):
    """periodic PCHIP through (frame, value) keys on the N-frame loop -> callable of a float frame"""
    ks = sorted((f % N, v) for f, v in keys)
    xs = np.array([k[0] for k in ks], float); ys = np.array([k[1] for k in ks], float)
    f = PchipInterpolator(np.r_[xs - N, xs, xs + N], np.r_[ys, ys, ys])
    return lambda t: float(f(t % N))


# ------------------------------------------------------------------ torso (world), head, arms
YAW = per([(15, -22.5), (38, -3.5)])                      # -13 +-9.5: the chest turns away from the reaching leg, like the ref
                                                          # chest (-47.6 f15 .. -26.7 f38, +-10.4); haynob 'Back run' +-10.7, the
                                                          # persona's GS_Walk_Arrogant +-10. Critic r1: +-4.5 read as a statue
                                                          # riding the legs from the game camera; the shoulders now swagger
PITCH = per([(8, -7.2), (21, -4.8), (31, -7.2), (44, -4.8)])   # leaned back 6 +-1.2 (ref +17..+23: its athletic lean)
ROLL = per([(20, 2.3), (43, -1.3)])                       # over the stance foot (+ = top to its left; ref +18 f20 .. +1.3 f40)
SWAY = per([(2, 0.03), (25, -0.03)])                      # x toward the stance foot
BASE = 0.12                               # planted legs hang about this far off their sockets at the low point: the swing leg,
                                          # top on its socket, reads tucked (shorter) and its foot clears the floor (rigid R6 legs)
_FY = R5.per(R5.REF_Y30)                  # haynob Run(LowHP)'s torso height over its 30-frame cycle: the user's run bounce (U21)


def _run_lowhp(t):
    """Run(LowHP)'s torso height at our frame t, warped contact on contact like run v5 (each step keeps its own shape): our
    left toe strike f16 -> its left landing f28, our right toe strike f40 -> its right landing f11"""
    Lr, Rr, n = R5.REF_CONTACT
    a, s = (t - ON['L']) % N, ON['R'] - ON['L']
    r = Lr + (a * ((Rr - Lr) % n) / s if a < s else (Rr - Lr) % n + (a - s) * ((Lr - Rr) % n) / (N - s))
    return float(_FY((r % n) / n))


_Y = [_run_lowhp(t) for t in np.arange(0, N, 0.25)]
_Y0, BOB = min(_Y), max(_Y) - min(_Y)     # BOB 0.187: its bounce as is (run v5: BOUNCE_SCALE 1; Mixamo ref hips 0.23)


def LIFT(t):
    """torso height over BASE: high through the flight into the toe strike, sinking to its low ~45 % into the step (3 f after
    mid-stance), a quick rise through the push-off. U21 (the user's run bounce, never traded away) over the Mixamo hips
    (R): r1 keyed the hips' shape (peak mid-flight, corr 0.87 with Run(LowHP)); haynob 'Back run' also peaks mid-flight"""
    return BASE + _run_lowhp(t) - _Y0


H_LAG, ARM_LAG = 2, 4
LA_UP = 0.06
K_IN = 1.0                                # share of the stance's in-breath arm lift at the flight peak (critic r1: the arms
                                          # settle 0.07 after each landing instead of riding the bounce welded to the chest)
NOD = 0.8                                 # deg: the head's nod with the bounce ("head moves only slightly")
FLOAT = 2.0                               # deg the heel-off leg carries on forward before it whips back (U22: tucked)


def trow(t): return [YAW(t), PITCH(t), ROLL(t), SWAY(t), LIFT(t), 0.0]


def tpose(t):
    r = trow(t); return np.array([r[3], 3 + r[4], r[5]]), G._RT(r)


ARMS = {}                                                  # the stance's folded arms (torso-space values), and its in-breath
for k_, arms_ in (('rest', AR.FOLD), ('in', AR.FOLD_IN)):  # version (arms ride up, elbows open) used as the bounce overlap
    p_ = AR.folded(arms_)
    ARMS[k_] = {'R': np.array(p_['RA'], float), 'L': np.array(p_['LA'], float) + [0, 0, 0, 0, LA_UP, 0]}
# LA_UP: the bottom forearm rides a little higher than in the stance: the left thigh swings forward under it


# ------------------------------------------------------------------ legs
PSI = {'R': -4.0, 'L': -4.0}               # leg yaw: feet along the travel line (the torso is turned -13)
FX = {'R': 0.53, 'L': -0.53}               # foot x: under the hips, a hair out (the legs pass each other clean)
SC = -0.05                                 # stance centre vs the hip socket (- = in front)
POP = 0.035                                # studs/frame: the leg top's vertical velocity step at heel-off (up) and toe strike (down)
SIGN = {'R': 1, 'L': -1}


def socket(side, t):
    T, RT = tpose(t); return T + RT @ np.array([SIGN[side] * 0.5, -1.0, 0]), T, RT


def nst(side): return OFF[side] - ON[side]


Z_ON = {s: float(np.mean([socket(s, f)[0][2] for f in range(N)])) + SC + 0.5 * V * nst(s) for s in 'RL'}


def _planted(side, tau, th_on=None):
    """planted leg tau frames after its toe strike (tau may run a little past either end, for slopes): the contact edge
    (toe while the leg is behind the hip, heel once it is in front) slides forward at exactly V; the bottom centre
    follows it, rolling over the sole. Returns (centre, R, theta)."""
    S, T, RT = socket(side, ON[side] + tau)
    Y = m1.Ry(PSI[side]); th = 0.0 if th_on is None else th_on
    for _ in range(4):
        if th_on is None: d = 0.0
        elif th < 0: d = 0.5 * (np.cos(th) - np.cos(th_on))
        else: d = 0.5 * (2 - np.cos(th_on) - np.cos(th))
        F = np.array([FX[side], 0.0, Z_ON[side] - V * tau + d])
        u = Y.T @ (S - F); u[0] = 0; u /= np.linalg.norm(u)
        th = float(np.arctan2(u[2], u[1]))
    R = Y @ m1.Rx(np.degrees(th))
    return F + R @ np.array([0, 1.0, 0]) + np.array([0, 0.5 * abs(np.sin(th)), 0]), R, th


TH_ON = {s: _planted(s, 0.0)[2] for s in 'RL'}


def planted(side, tau): return _planted(side, tau, TH_ON[side])


def leg_params(side, tau):
    """planted leg as (theta deg, top detach in torso space)"""
    c, R, th = planted(side, tau)
    S, T, RT = socket(side, ON[side] + tau)
    return np.degrees(th), RT.T @ (c + R @ np.array([0, 1.0, 0]) - S)


def _ends(side):
    """lift-off and landing values + slopes (per frame) of theta and the detach, from the planted solution"""
    out = []
    for tau in (nst(side), 0.0):
        a, b = leg_params(side, tau - 0.5), leg_params(side, tau + 0.5); m = leg_params(side, tau)
        out.append((m[0], b[0] - a[0], m[1], b[1] - a[1]))
    return out


BACK_TOP = {'R': (0.02, 0.06), 'L': (0.0, -0.03)}  # leg top (up, back) at the back reach. The left top stays on its socket, a
                                                   # hair forward: its top-back corner passes in front of / inside the blade's
                                                   # lower edge (critic r1: 0.012 -> 0.039; further forward the leg tops overlap)


def swing_curves(side):
    """theta and detach curves over the swing (frames since lift-off). Keys: the trailing float (FLOAT, the forward extreme),
    passing in the flight (the body is up), the back extreme, then forward onto the toe strike at the ground speed.
    Critic r1: passing a frame later and a shorter, later back reach (-27 at L-5, was -30.5 at L-7): the leg no longer whips
    back and parks in a held fore-aft split (peak 13.3 -> ~11, jerk 6.3 -> ~4.4), and stays tucked closer under the body."""
    (th0, dth0, d0, dd0), (th1, dth1, d1, dd1) = _ends(side)
    L = N - nst(side)
    kt = [(0, th0, dth0), (3, th0 + FLOAT, 0.0), (8, 0.0, -4.6), (16, -17.0, -1.8), (L - 5, -27.0, 0.0), (L, th1, dth1)]
    th = CubicHermiteSpline([k[0] for k in kt], [k[1] for k in kt], [k[2] for k in kt])
    mx, pop = 0.5 * (d0[0] + d1[0]), np.array([0, POP, 0])
    kd = [(0, d0, dd0 + pop),                                      # the heel leaves the floor decisively (no skimming)
          (8, np.array([mx, 0.03, -0.12]), np.zeros(3)),           # passing: the top a hair up and forward (knee hint)
          (L - 5, np.array([mx, *BACK_TOP[side]]), np.zeros(3)),   # back reach: the top stays up on its socket (tucked)
          (L, d1, dd1 - pop)]                                      # and drops onto the toe strike
    dc = CubicHermiteSpline([k[0] for k in kd], np.array([k[1] for k in kd]), np.array([k[2] for k in kd]), axis=0)
    return th, dc


SW = {s: swing_curves(s) for s in 'RL'}


def leg(side, t):
    tau = (t - ON[side]) % N
    if tau <= nst(side):
        c, R, _ = planted(side, tau); return c, R
    th, dc = SW[side]; a = tau - nst(side)
    S, T, RT = socket(side, t)
    R = m1.Ry(PSI[side]) @ m1.Rx(float(th(a)))
    top = S + RT @ dc(a)
    return top + R @ np.array([0, -1.0, 0]), R


# ------------------------------------------------------------------ frames
def head(T, RT, t):
    """face held on the opponent (world yaw 0), chin up 13 as in the stance; a couple of frames late on the body"""
    tl = t - H_LAG
    hy = -YAW(tl)
    hp = 13.0 + NOD * (2 * (LIFT(tl) - BASE) / BOB - 1)           # the head's weight: chin a hair down after each landing
    RH = RT @ m1.Ry(hy) @ m1.Rx(hp)
    # the head lags the bounce ~1 f and dips a little deeper (U21 run spec: head 0.23 lagging the torso; run v5 measures head
    # 0.228, lag 1 f, neck 0.051; here 0.212, a little under it for "head moves only slightly"); the neck gives <= 0.041
    # (critic r1: the head rode the torso welded)
    dy = 0.4 * (LIFT(t - 2) - LIFT(t)) + 0.15 * (LIFT(t - 2) - BASE - BOB / 2)
    return T + RT @ np.array([0, 1.0, 0]) + RH @ np.array([0, 0.5, 0]) + np.array([0, dy, 0]), RH


def pose_at(t):
    """the pose at any (fractional) loop frame t: build() samples it per frame, the self-check at game playback rates"""
    t = float(t % N)
    T, RT = tpose(t)
    P = {'Torso': (T, RT), 'Head': head(T, RT, t)}
    k = K_IN * (LIFT(t - ARM_LAG) - BASE) / BOB                      # folded arms float up a little in the flight, settle on
    for side in 'RL':                                                # the landing, a few frames late (overlap)
        v = ARMS['rest'][side] + k * (ARMS['in'][side] - ARMS['rest'][side])
        P['Right Arm' if side == 'R' else 'Left Arm'] = G.arm_part(T, RT, side, list(v))
    for side in 'RL':
        P['Right Leg' if side == 'R' else 'Left Leg'] = leg(side, t)
    return P


def build(): return [pose_at(f) for f in range(N + 1)]


BEATS = [0, 9, 12, 16, 24, 31, 35, 40, 44]    # mid-stance R, heel-off R, flight, toe strike L, mid-stance L, heel-off L, flight, toe strike R
G.BUILDERS[NAME] = build
CLIPS[NAME] = ([(f, None, None) for f in BEATS] + [(N, None, None)], None)
LH[NAME] = []; REF[NAME] = 'Standing Run Back'; LOOPS.add(NAME)
NOTES[NAME] = ('in place, %.2f studs/s (ref 4.43: stride 4.42 vs 3.47 per cycle); leaned back 6 (ref +20) + chin up, face on the opponent; '
               'turn -13+-9.5 (ref chest -37+-10)\nroll -1.3..2.3 (ref 1..18, U21); arms folded (persona; ref pumps); R6 toe strike / heel-off; '
               'stance 16/15 f (ref 14/12.5); swing leg passes in the flight (ref f21)\nbounce: Run(LowHP) %.2f on our toe strikes, like run v5 '
               '(U21; ref hips 0.23); head lags 1 f; game: rate = WalkSpeed / %.2f, WalkSpeed ~8, <= %g (U3), not 16'
               % (AUTHORED_SPEED, BOB, AUTHORED_SPEED, MAX_WALKSPEED))
ANCHORS[NAME] = [(0, 0), (47, 47)]
G.SOLE.add(NAME)
G.WEAPON_FN[NAME] = G.back_mount([(0, N)])


CORN = np.array([[a, b, c] for a in (-.5, .5) for b in (-1, 1) for c in (-.5, .5)])


def planted_speed(fr):
    """per leg: frames on the floor, min / max forward speed (studs/s) of the bottom centre and of the contact point
    (the mean of the bottom corners on the floor, the same local point tracked across each frame pair)"""
    out = {}
    for leg_ in ('Left Leg', 'Right Leg'):
        on, vb, vc = 0, [], []
        for P0, P1 in zip(fr[:-1], fr[1:]):
            c0, R0 = P0[leg_]; c1, R1 = P1[leg_]
            w0 = CORN @ R0.T + c0; w1 = CORN @ R1.T + c1
            if w0[:, 1].min() > 0.03 or w1[:, 1].min() > 0.03: continue
            on += 1
            vb.append(-((c1 + R1 @ [0, -1.0, 0]) - (c0 + R0 @ [0, -1.0, 0]))[2] * 60)
            k = w0[:, 1] <= w0[:, 1].min() + 0.01; loc = CORN[k].mean(0)
            vc.append(-((R1 @ loc + c1) - (R0 @ loc + c0))[2] * 60)
        out[leg_] = (on, round(min(vb), 2), round(max(vb), 2), round(min(vc), 2), round(max(vc), 2))
    return out


if __name__ == '__main__':
    fr = G.frames(NAME)
    seam = max(float(np.abs(fr[0][k][0] - fr[N][k][0]).max()) for k in fr[0])
    ps = planted_speed(fr)
    print(NAME, len(fr), 'f; seam %.1e; authored speed %.3f studs/s;' % (seam, AUTHORED_SPEED), ps)
    assert seam < 0.005
    for on, b0, b1, c0, c1 in ps.values():
        assert c1 - c0 <= 0.1 * AUTHORED_SPEED, (c0, c1)
    for s_, leg_ in (('R', 'Right Leg'), ('L', 'Left Leg')):          # swing feet clear the floor (no skimming)
        for f in range(N):
            a = (f - OFF[s_]) % N
            if 2 <= a <= N - nst(s_) - 2:
                c, R = fr[f][leg_]; assert (CORN @ R.T + c)[:, 1].min() > 0.03, (leg_, f)
    from scipy.spatial.transform import Rotation as Rot              # in game at MAX_WALKSPEED: legs within U3 (peak 35, jerk 15)
    k = MAX_WALKSPEED / AUTHORED_SPEED
    F = [pose_at(j * k) for j in range(int(2 * N / k) + 2)]
    for leg_ in ('Left Leg', 'Right Leg'):
        s = np.array([np.degrees(Rot.from_matrix(b[leg_][1] @ a[leg_][1].T).magnitude()) * 2 for a, b in zip(F, F[1:])])
        print('in game at WalkSpeed %g (rate %.2f): %s peak %.1f deg/f@30, jerk %.1f' % (MAX_WALKSPEED, k, leg_, s.max(), np.abs(np.diff(s)).max()))
        assert s.max() <= 35 and np.abs(np.diff(s)).max() <= 15
