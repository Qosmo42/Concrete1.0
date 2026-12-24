"""GS_Sneak_Disciplined: the disciplined soldier's controlled tactical crouch-walk, greatsword on the back (movement + hits
set). Reference: MixamoRef 'Sneak Walk' (64 f, f63 == f0: a 63-frame / 1.05 s cycle of two steps).

    python3 critic/gs_review.py mv_sneak_disciplined GS_Sneak_Disciplined ../mv        (PYTHONPATH=gen:ref:critic)
    python3 gen/mv_sneak_disciplined.py          (self-check: seam, planted speed, full sword, toe-off skid, U3 at MAX_WALKSPEED)

What the reference is: a cartoon creep. Spine hunched 61-70 deg, the whole body turned ~37 left of the travel line, hips
low (0.72-0.75 m vs 0.92-1.0 m in 'Standing Walk Forward': 0.75 of standing), barely any bob (0.03 m). Long reaching
steps on a narrow line, one foot down at a time: L planted f17-49, R f48-16 (31-32 f each, no real double support),
feet placed flat and peeled heel-first; the swing foot lifts ~0.3 at passing (bent knee), reaches 0.33 past its landing
spot and is set down pulling back. Right hand out front and up, left arm trailing down the body. Travel 4.67 studs per
cycle (x K_LEG) = 4.45 studs/s.

R6, blocked by eye at those beats (U26: nothing driven from the Mixamo joints; numbers measured, then keyed): the
disciplined soldier's version, a controlled tactical crouch-walk instead of the cartoon creep.
- Same 63-frame cycle and heel strikes (L f17, R f48). Short heel-to-toe steps (1.75 studs per step, ref 2.33): each foot
  down 36 f (4-5 f of double support), its touching edge (heel, sole, toe) sliding back at exactly the authored speed
  (3.33 studs/s, see STRIDE).
- Low and level: one-block torso hunched 34 (ref spine 61-70: U12) with the hips at standing height (rigid legs: a planted
  leg passes vertical, so a lower torso pushes the leg tops into it, U8); bob 0.043, sway +-0.015, roll +-1.5 (U21).
- Square and steady (GS_Sheathed_Disciplined): torso around the stance's square -4, twisting +-4.5 with the forward leg
  (ref hips +-16 around 37 left); head 15 down on the path, countering half the twist about the mean heading (world yaw
  -6.7..-1.2, roll within +-2.1: level from the back camera); feet on the line.
- Compact ready arms, which is also how the left arm clears the blade: the stance's 'a little off the body' (inward -10)
  with both forearms carried forward at the belly (world +31..+47, shoulder ends 0.15 forward), a +-7 counter-swing that
  trails the body by 3-4 f; the left never goes behind torso-space +67 (the mount allows ~-8..-16).
- Swing (rigid leg, keyed as pitch + lift of the leg top above its socket): toe-off, the leg peels (the toe rises 0.06 in
  2 f without sliding back), tucks back to 33 deg (heel flicks up ~0.7, toe 0.13-0.16 off the floor: U22 at sneak scale),
  passes with the foot 0.15 off the floor (leg top 0.10 into the torso, gate 0.15), reaches ~0.17 past its landing spot
  and sets the heel down pulling back, decelerating to the floor's speed (no skid at either end).
- Game: rate = WalkSpeed / AUTHORED_SPEED; careful at sneak WalkSpeed 3.3-4 (114-137 steps/min), 5 already reads hurried
  (171), never above MAX_WALKSPEED (U3 jerk); for a faster sneak lengthen the stride (re-key u17/u20), not the rate.
Critic round 1 applied (2026-10-05): crossguard out of the head (LOOK 6 -> 15, half head counter-yaw), stance arms, a
living upper body, the reach-and-place heel, visible foot lift and a smooth leg path through passing.
Critic round 2 (2026-10-05): toe-off peel (skid 0.09 -> ~0.005 studs, leg jerk 3.4 -> 3.3), head level (torso roll +-1.5,
counter-yaw about the mean heading: head roll -3.6..+1.3 -> +-2.1), the game WalkSpeed limits (NOTES, MAX_WALKSPEED).
"""
import numpy as np
from scipy.interpolate import CubicHermiteSpline

from gsword import *          # noqa: F401,F403  (frames, CLIPS, LH, REF, LOOPS, NOTES, ANCHORS, W ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G
import m1
from gs_loco import lp as _lp              # periodic PCHIP of (frame, value) keys -> N + 1 rows

NAME = 'GS_Sneak_Disciplined'
N = 63                                    # ref cycle: f63 == f0
REF_TRAVEL = 4.67                         # studs per cycle: ref hips 2.101 m x K_LEG (mx.channels travel_z at f63) = 4.45 studs/s
STRIDE = 2.0                              # planted slide per step: short tactical steps, legs +-27 deg at the exchanges (ref ~2.1 with bent knees)
L_ON, R_ON, ST = 17, 48, 36               # heel strikes (ref: flat placements f17 / f48), each foot down ST frames
V = STRIDE / ST                           # studs / frame the planted contact moves back
TRAVEL = V * N                            # studs per cycle
AUTHORED_SPEED = V * 60                   # studs/s
MAX_WALKSPEED = 7.0                       # game: rate = WalkSpeed / AUTHORED_SPEED; careful at sneak WalkSpeed 3.3-4 (5 reads hurried)
# (1.05-1.5x, 114-171 steps/min). Above ~7 (2.1x) the legs' jerk (grows with the rate squared) passes U3's ~15; 8 = 2.4x,
# 274 steps/min, a scurry. A sneak WalkSpeed of 8+ needs a longer stride (re-key u17/u20 for the new contact pitch)


def lp(keys): return _lp(keys, N)[:, 0]


L_OFF, R_OFF = L_ON + ST, R_ON + ST - N     # 53, 21: 4-5 f of double support at each exchange (ref ~0: a glide)

# ------------------------------------------------------------------ torso (world), head, arms: keys at the beats
PITCH0 = 34.0
YAW = lp([(18, -8.5), (49, 0.5)])                        # turns with the forward leg (ref hips: most left-turned at R contact);
# critic r1 (a statue): yaw range 9 around the stance's square -4 (was 5)
PITCH = lp([(20, PITCH0 + 0.5), (36, PITCH0 - 0.4), (51, PITCH0 + 0.5), (4, PITCH0 - 0.4)])
ROLL = lp([(39, 1.5), (8, -1.5)])                         # over the stance leg, late (critic r1: +-2, was +-1; r2: +-1.5, head level)
SWAY = lp([(37, -0.015), (5, 0.015)])                     # toward the stance foot
SOCK_Y = lp([(19, 1.99), (35, 2.025), (50, 1.99), (3, 2.025)])   # hip sockets: low exchanges, up 0.035 at passing so the swing
# foot visibly clears (tech r1: it skimmed 0.045); the vertical stance leg hangs 0.025 off its socket there (U6)


def torso_rows():
    rows = []
    for f in range(N + 1):
        T = [YAW[f], PITCH[f], ROLL[f], SWAY[f], 0.0, 0.0]
        RT = G._RT(T)
        sy = np.mean([(RT @ np.array([s * 0.5, -1.0, 0]))[1] for s in (-1, 1)])
        T[4] = SOCK_Y[f] - 3.0 - sy                        # torso centre so the sockets sit at SOCK_Y
        rows.append(T)
    return np.array(rows)


T_ROWS = torso_rows()
LOOK = 15.0                                                # head: eyes on the path ~17 studs ahead (15 down; ref 21-24)
HEAD_FOLLOW = 0.5                                          # the head takes half the torso's twist about its mean heading (the
# stance's square -4): world yaw -6.7..-1.2, roll within +-2.1
# tech r1: at LOOK 6 the head tilted 28 back on the 34-deg torso and counter-yawed +6.5, and the sheathed sword's crossguard
# sat 0.085 inside the back of the head (mount v3; v4 clears it: head 0.16); a full counter-yaw on the
# pitched torso also leaked 4 deg of roll into the head. Critic r2: any head yaw on the 34-deg torso rolls the head ~0.56 deg
# per deg, so countering the whole yaw (mean -4) tilted it -3.6..+1.3; countering only the twist about the mean levels it
H_ROWS = np.column_stack([-(1 - HEAD_FOLLOW) * (T_ROWS[:, 0] - T_ROWS[:N, 0].mean()), T_ROWS[:, 1] - LOOK])

# arms: compact, carried a little forward of the hunched torso (world swing = torso swing - pitch), modest counter-swing.
# critic r1: the stance's 'arms a little off the body' (GS_Sheathed_Disciplined inward -10, shoulders not dropped), and
# a +-7 swing with 3-4 f of arm lag instead of a +-3 statue
RA_SW = lp([(21, PITCH0 + 45.0), (52, PITCH0 + 31.0)])    # forward as the left foot lands; world +31..+45: hands carried at the
LA_SW = lp([(52, PITCH0 + 47.0), (21, PITCH0 + 33.0)])    # belly, ready, not hanging (blade limit: torso-space ~-8..-16)
RA_REST = [0, -10, 0, 0, 0, -0.15]                         # the stance's abduction, shoulder end 0.15 forward: forearms ready
LA_REST = [0, -10, 0, 0, 0, -0.15]
LAG = {'RA': 3, 'LA': 4, 'H': 2}                           # arms and head trail the body (not twinned)


# ------------------------------------------------------------------ feet (world targets; planted contact = constant speed)
def sockets(f):
    T = T_ROWS[f]; RT = G._RT(T); c = np.array([T[3], 3 + T[4], T[5]])
    return {s: c + RT @ np.array([(1 if s == 'R' else -1) * 0.5, -1.0, 0]) for s in ('L', 'R')}


SOCK = {s: np.mean([sockets(f)[s] for f in range(N)], axis=0) for s in ('L', 'R')}
FOOT_X = {'R': SOCK['R'][0] + 0.04, 'L': SOCK['L'][0] - 0.04}   # under the sockets (the pitched, right-turned torso shifts
# them 0.04 left), a hair outside: the feet pass 0.08 apart (the leg tops share the hip line, as in any R6 walk)
FOOT_YAW = {'R': 0.0, 'L': 0.0}                     # feet on the travel line (a yawed pitched leg leans from the back camera, U30)
ZC = -0.05                                 # stance centre vs the socket: a hair forward (hunched: weight ahead of the hips)
ON = {'L': L_ON, 'R': R_ON}


def stance_z(side, a):
    """target z (bottom centre) a frames after contact: the touching edge moves back at exactly V. Heel phase (leg ahead):
    the heel edge (z + 0.5 cos th) tracks s + 0.5; flat: the centre tracks s; toe phase: the toe edge tracks s - 0.5"""
    f = (ON[side] + a) % N
    sk = sockets(f)[side]
    s = SOCK[side][2] + ZC - 0.5 * V * ST + V * a
    z = s
    for _ in range(4):
        th = np.arctan2(sk[2] - z, sk[1])                  # + = foot ahead of the socket
        z = s + np.sign(th) * 0.5 * (1 - np.cos(th))
    return z


def stance_leg(side, a):
    """(pitch deg, + = foot ahead; lift of the leg top above its socket) of the planted leg a frames after contact: m1 sets
    its lowest edge on the floor, so the bottom centre sits 0.5 |sin th| up (sole level side to side: G.SOLE)"""
    sk = sockets((ON[side] + a) % N)[side]
    th = np.arctan2(sk[2] - stance_z(side, a), sk[1])
    return float(np.degrees(th)), float(0.5 * abs(np.sin(th)) + 2 * np.cos(th) - sk[1])


def swing_target(th, lift, sk, fx):
    """m1 foot target (z, y) for a swing leg at pitch th (deg, + = foot ahead) whose top ends `lift` above its socket sk.
    Keying the leg top (it pivots on the hip) keeps the leg's path smooth through vertical; keying the lowest corner made
    it dip for a frame at passing (tech r1: |sin th| has a corner at 0). m1 hangs the leg from the target toward the socket
    (SOLE_FLAT cuts its sideways lean by w = clip(1 - y / 0.4)) and lifts it by w x the drop of its lowest corner below the
    bottom centre, s = 0.5 (|ux| + |uz|) (the lean counts too: tech r1), so the bottom centre ends at y + w s."""
    t = np.radians(th); want = sk[1] + lift - 2 * np.cos(t)
    lo, hi = -1.0, 1.5
    for _ in range(50):
        y = 0.5 * (lo + hi); z = sk[2] - (sk[1] - y) * np.tan(t); w = min(max(1 - y / 0.4, 0.0), 1.0)
        u = np.array([(sk[0] - fx) * (1 - w), sk[1] - y, sk[2] - z]); u /= np.linalg.norm(u)
        lo, hi = (y, hi) if y + w * 0.5 * (abs(u[0]) + abs(u[2])) < want else (lo, y)
    return z, y


def swing_keys(side):
    """swing blocked as the leg's pitch th (deg, + = foot ahead) and the lift of its top above the socket (studs, + = into
    the torso), keys (frame after toe-off, th, dth/df, lift, dlift/df); ends match the stance (pose and speed). A rigid
    R6 leg clears the floor only by lifting its top: toe-off, the leg peels (2 f at the stance's own pitch rate while its
    top lifts 0.035: the toe rises 0.06 without sliding back), tucks back to -33 (heel flicks up, U22 at sneak scale),
    swings through with the foot visibly off the floor (0.15 at passing, 0.08 either side; leg top 0.10 into the torso,
    U8 gate 0.15), reaches ~0.17 past the landing spot at u20 (the ref's sneak placement; critic r1: it skidded in at body
    speed and stopped dead) and sets the heel down pulling back, easing to the floor's speed. A bigger reach (+8..10 deg)
    pulls back faster than the floor (the stance takes over at -1.16 deg/f): the heel retracted at 1 stud/s and touched a
    frame early.
    Critic r2: the old tuck (-36 at u5, starting at toe-off) doubled the pitch rate while the toe was still down, a 0.09
    backward skid within 0.08 of the floor. Peel + the same tuck reach in 3 f (the critic's u2 key) cut it to 0.045 but
    raised the leg jerk 3.4 -> 4.9 (U3 at game rate); -33 keeps the jerk at 3.3 with the skid ~0."""
    nsw = N - ST
    (th0, l0), (th0m, l0m) = stance_leg(side, ST), stance_leg(side, ST - 1)
    (th1, l1), (th1p, l1p) = stance_leg(side, 0), stance_leg(side, 1)
    d0 = th0 - th0m                                        # the stance's pitch rate at toe-off (deg/f)
    return [(0, th0, d0, l0, l0 - l0m),
            (2, th0 + 2 * d0, d0, l0 + 0.035, 0.012),      # peel: the toe lifts moving with the floor
            (5, -33.0, 0.0, 0.085, 0.005),                 # tuck
            (13, 0.0, 6.6, 0.115, 0.0),                    # passing
            (17, 24.4, 4.7, 0.08, -0.015),
            (20, th1 + 6.0, 0.0, 0.017, 0.0),              # reach past the landing spot
            (nsw, th1, th1p - th1, l1, l1p - l1)]


def foot_rows(side):
    k = swing_keys(side)
    a_ = np.array([x[0] for x in k], float)
    hth = CubicHermiteSpline(a_, [x[1] for x in k], [x[2] for x in k])
    hl = CubicHermiteSpline(a_, [x[3] for x in k], [x[4] for x in k])
    rows = []
    for t in range(N + 1):
        a = (t - ON[side]) % N
        if a <= ST:
            z, y = stance_z(side, a), 0.0
        else:
            u = a - ST
            z, y = swing_target(float(hth(u)), float(hl(u)), sockets(t % N)[side], FOOT_X[side])
        rows.append([FOOT_X[side], y, z, FOOT_YAW[side]])
    return np.array(rows)


def keys():
    LF, RF = foot_rows('L'), foot_rows('R')
    out = m1.Loop()
    for f in range(N + 1):
        RA = list(RA_REST); RA[0] = float(RA_SW[f])
        LA = list(LA_REST); LA[0] = float(LA_SW[f])
        out.append((f, dict(T=list(T_ROWS[f]), H=list(H_ROWS[f]), RA=RA, LA=LA, LF=list(LF[f]), RF=list(RF[f])), 'lin'))
    out[N] = (N, out[0][1], 'lin')
    return out


def build():
    m1._PCH.clear()
    return m1.build(keys(), LAG)


BEATS = [3, 10, 17, 21, 26, 34, 41, 48, 58]   # L passing, L reach, L heel, R toe-off, R tuck, R passing, R reach, R heel, L tuck
G.BUILDERS[NAME] = build
CLIPS[NAME] = ([(f, None, None) for f in BEATS] + [(N, None, None)], None)
LH[NAME] = []; REF[NAME] = 'Sneak Walk'; LOOPS.add(NAME)
NOTES[NAME] = ('in place, authored speed %.2f studs/s (ref 4.45: long cartoon reach; steps 1.75 vs ref 2.33); hips at standing height '
               '(ref 0.75 of standing: rigid legs, U8); ref chest yaw/roll = Euler readout of a 66-deg hunch turned ~40 left;\nours: pitch 34 (U12), '
               'square yaw -4+-4.5 + roll +-1.5 (persona, U21), head 15 down (ref 21-24), high point at passing (rigid legs), '
               'compact ready forearms (ref right hand up);\ngame: rate = WalkSpeed / %.2f -> sneak WalkSpeed 3.3-4 (5 reads hurried), never above %g '
               '(U3 jerk ~15), not the default 16' % (AUTHORED_SPEED, AUTHORED_SPEED, MAX_WALKSPEED))
ANCHORS[NAME] = [(0, 0), (63, 63)]
G.SOLE.add(NAME)
G.WEAPON_FN[NAME] = G.back_mount([(0, N)])

BOT = np.array([[sx * 0.5, -1.0, sz * 0.5] for sx in (-1, 1) for sz in (-1, 1)])


def planted_speed(fr, tol=0.005):
    """per leg: (frames on the floor, min / max backward speed of the touching part in studs/s). The touching part = the
    bottom corners within 0.03 of the lowest one (heel edge, whole sole or toe edge), followed as the same leg-local point
    into the next frame (a rolling sole changes which part touches; that is not a slip)"""
    out = {}
    for leg in ('Left Leg', 'Right Leg'):
        n_on, vs = 0, []
        for f in range(len(fr) - 1):
            c, R = fr[f][leg]; Wc = BOT @ R.T + c
            if Wc[:, 1].min() > tol: continue
            n_on += 1
            loc = BOT[Wc[:, 1] <= Wc[:, 1].min() + 0.03].mean(0)
            c1, R1 = fr[f + 1][leg]
            if (BOT @ R1.T + c1)[:, 1].min() > tol: continue
            vs.append(((R1 @ loc + c1) - (R @ loc + c))[2] * 60)
        out[leg] = (n_on, round(float(min(vs)), 2), round(float(max(vs)), 2))
    return out


if __name__ == '__main__':
    # self-check: exact seam, planted contact at the authored speed, left arm never swings toward the blade
    fr = G.frames(NAME)
    seam = max(float(np.abs(fr[0][k][0] - fr[N][k][0]).max()) for k in fr[0])
    ps = planted_speed(fr)
    import gs_review as R
    sib, wia = R.sheath_in_body(fr, W), R.weapon_in_arms(fr, W)   # whole sword incl. crossguard (gs_review, 2026-10-05)
    print(NAME, len(fr), 'f; seam %.1e; authored speed %.3f studs/s' % (seam, AUTHORED_SPEED), ps, 'full sword: sheath', sib, 'arms', wia)
    assert seam < 0.005
    # brief: planted-foot speed constant within ~10%; the heel's first touch (one frame, 4 mm up, still easing in) reads 4% slow
    assert all(abs(v - AUTHORED_SPEED) < 0.05 * AUTHORED_SPEED for _, a, b in ps.values() for v in (a, b))
    assert LA_SW.min() > 30, 'left arm swings back into the sheathed blade'
    assert sib[0] <= 0.05 and wia[0] <= 0.05, 'sheathed sword (crossguard included) inside the body'
    # critic r2: no toe skid after toe-off (backward travel in the walking frame while the toe is within 0.08 of the floor)
    toe = np.array([0, -1.0, -0.5])
    for leg, off in (('Left Leg', L_OFF), ('Right Leg', R_OFF)):
        p = [fr[f % N][leg][1] @ toe + fr[f % N][leg][0] for f in range(off, off + 9)]
        skid = sum(max(b[2] - a[2] - V, 0) for a, b in zip(p, p[1:]) if a[1] < 0.08)
        print(leg, 'toe-off skid %.3f studs' % skid)
        assert skid <= 0.02, (leg, skid)
    # in game at MAX_WALKSPEED: peak scales with the rate, jerk with its square (U3: 35 deg/f @30, ~15)
    import critic_tools as ct
    m, _sp, _ch = ct.metrics(fr); k = MAX_WALKSPEED / AUTHORED_SPEED
    pk = max(v[0] for v in m['peak_deg_per_frame'].values()); jk = max(v[0] for v in m['jerk'].values())
    print('in game at WalkSpeed %g (rate %.2f): peak %.1f deg/f@30, jerk %.1f' % (MAX_WALKSPEED, k, pk * k, jk * k * k))
    assert pk * k <= 35 and jk * k * k <= 15, (pk * k, jk * k * k)
