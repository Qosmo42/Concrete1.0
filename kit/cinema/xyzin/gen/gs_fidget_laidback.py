"""GS_Fidget_LaidBack_blocking: BLOCKING pass of an idle fidget variant for GS_Sheathed_LaidBack (laid-back persona, sword
on the back). Stepped key poses only: no breakdowns, no spline. The spline pass comes after the user approves the poses.

    python critic/gs_review.py gs_fidget_laidback GS_Fidget_LaidBack_blocking <out dir>                (PYTHONPATH=gen:ref:critic)
    python critic/idle_family.py gs_persona_laidback:GS_Sheathed_LaidBack --variant gs_fidget_laidback:GS_Fidget_LaidBack_blocking
    python gen/gs_fidget_laidback.py                                                                    (self-check)

THE FIDGET: a lazy look-around (gesture catalogue, Laid back candidate A = G2, the look-around inside Mixamo 'Great Sword
Idle2', the BRIEF's own laid-back reference section: "A slow held weight shift or a lazy glance is the one character
action"). The base sheathed idle's own action is a neck STRETCH (the head lolls right with a 14 deg roll and turns only 15,
the torso leans into it, the right shoulder rolls up): a loll, not a look. Here the head actually LOOKS: over the LEFT
shoulder first (39 deg left of the base facing), holds, swings across to look right (60 deg), holds, and comes home.
Critic r1 (accepted by the lead): the base already lolls the head to the RIGHT (-19..+3 deg world), so a fidget that opens
by turning right read as a bigger copy of the base; the look order is swapped (left first, G2 looks right first) and the
anticipation drifts right, away from the first look. Timing unchanged. Candidate B
(scratch behind the neck) was not taken: the base already rests the left hand behind the head, so a scratch there reads as
the base pose wiggling, and a right-hand scratch would have to pass the hilt above the right shoulder (catalogue § 4).

TIMING (60 fps frames). Sources: G2 = 'Great Sword Idle2' look-around (gesture_catalogue.md: look R out 0.52 s, hold
0.83 s, swing L 0.65 s, hold 0.65 s, back 0.27 s; chest keeps turning to 0.87 s); ldle2 = haynob 'ldle2', the exact
stock-Animate fidget variant (haynob_ldle2.md: back 0.483 s, then still on the base pose 0.333 s before "End").
Laid back = slower: G2's out / holds / swing are stretched x1.3. The x1.3 factor is MY CHOICE (blocking, by eye), not a
sourced number: no source gives a laid-back slow-down ratio; the user judges it. The back uses ldle2's 0.48-0.5 s (G2's 0.27 s x1.3 would
be 0.35 s, Ref 07-A's back is 0.67 s: 0.5 s sits inside that range). The base-pose tail is ldle2's 0.333 s x1.3 = 0.43 s.
The anticipation is not in G2 (G2 starts from a relaxed hang). Its BEAT comes from the base clip: GS_Sheathed_LaidBack
keys a head droop before its stretch (gs_persona_laidback GLANCE: droop 0 -> 1 over f0-75, held to f80; the stretch
starts after f80, 0.3 at f110; DROOP_S = head sinks 3, drifts 3). Its DURATION is not measured from any source: the
base's 80 f droop is shortened by eye to 24 f (0.4 s, 30 % of it) so the first look lands at 1.07 s; flagged as a
blocking choice for the user to judge.

  key  frame   s      pose                                                       timing
  K1     0   0.00   BASE = GS_Sheathed_LaidBack frame 0 (exact, reused REST_S)  -
  K2    24   0.40   anticipation: the head sinks 4 and drifts 8 to its RIGHT   lead-in 0.40 s (base droop beat
                    (counter to the first look), lolls 3 more; shoulders 0.03  f0-80, shortened by eye; see above)
  K3    64   1.07   look L: torso 6 LEFT of base, head key yaw +30 vs base     G2 out 0.52 s x1.3 = 0.67 s (40 f)
                    (world 35 left of base), tilt toward the look
  K4   129   2.15   look-L hold end: attention fades, the head sinks 3 and     G2 hold 0.83 s x1.3 = 1.08 s (65 f)
                    drifts 4 further left (world 39 left of base)
  K5   180   3.00   look R: head key yaw -44 vs base, chin up to near level;   G2 swing 0.65 s x1.3 = 0.85 s (51 f)
                    torso 8 right (70 % of its turn: the chest lags the head,
                    G2); the head tilt eases to level
  K6   231   3.85   look-R hold end: torso finished its turn (12 right), the   G2 hold 0.65 s x1.3 = 0.85 s (51 f)
                    head drifted 4 further (world 60 right of the base facing)
  Head angles: "key yaw +30 / -44 vs base" = the change of H yaw (head relative to the torso) from the base's H. Built
  head-to-torso yaw (measured on the frames, + = to its left): base 11.3, K2 3.9, K3 40.4, K4 44.5, K5 -33.1, K6 -36.9.
  "world N left/right of base" = the head's world yaw minus its world yaw at frame 0 (torso turn included).
  K7   261   4.35   BASE                                                      back 0.50 s (ldle2 0.483; G2 0.27 - Ref07A 0.67)
  K7'  287   4.78   BASE (last frame = frame 0; the "End" keyframe at import)   ldle2 base tail 0.333 s x1.3 = 0.43 s (26 f)

Deliberate:
- Amplitudes are R6-scaled by eye, not copied: G2 turns the head ~147 deg in the world (chest -72, hips -44); an R6
  one-block torso on a calm idle (U21: twist allowed, sway is not; U32 upright) turns 12 and the head the rest.
  Torso pitch / roll / sway stay within +-1.5 deg / 0.03 studs of the base (measured: torso x max +0.03 at f231;
  U21 limit 0.05) and pitch stays at the base's -2 (U32).
- The left hand stays where the base rests it (behind the head) and rides with the turning head: the arm slides 0.06-0.12
  back (and 0.06 out on the look-R hold, 5 deg up on the look L; re-checked after the critic r1 swap) so the hand cradles the back of the head instead of
  sinking into it (arm_head <= 0.10 at every key, the base itself touches at 0.10; <= 0.13 inside a snap); the right arm keeps hanging and only swings a few
  degrees with the torso turn (inertia read). Feet never move (same LF / RF targets as the base: U30 soles, U33).
- MECHANISM (stepped): every key pose is held until 2 frames before the next key and then reaches the next pose in 2
  frames (gen/dance2.py `stepped()`, the Dance_v2_blocking convention; copied here as _stepped, no shared file edited).
  m1.build's PCHIP (SMOOTH) over equal held values stays flat, so the holds are exact and only the 2-frame snaps move.
  Lag is off (lag={}) so nothing trails a key. The head roll (the pose model has none) is stepped the same way in this
  module's builder, as in gs_persona_laidback._build. Those 2-frame snaps are the blocking pops: the U3 speed gate and the
  idle_family cut-U3 check flag them by design (blocking is stepped); the spline pass will replace them.
- Key 0 and the last key are REST_S itself (gs_persona_laidback), head roll HEAD_ROLL_S, M1 flags identical to the base
  module's, so frame 0 / the last frame equal GS_Sheathed_LaidBack frame 0 (idle_family `shared` / `seam`).
"""
import numpy as np

from gsword import *          # noqa: F401,F403
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # the same build flags as gs_persona_laidback (frame 0 must match the base)
import gsword as G
import m1
import gs_persona_laidback as LB

NAME = 'GS_Fidget_LaidBack_blocking'
BASE = LB.NAME_S
N = 287                                      # 4.78 s; last frame = frame 0 = the base pose

# offsets from the base rest pose REST_S (T=[yaw, pitch, roll, x, y, z], H=[yaw, pitch], arms [swing, inward, twist, ox,
# oy, oz]); plus the head roll in deg (+ = top to its left), added to HEAD_ROLL_S (-6)
POSES = {
    'base':    (dict(), 0),
    'antic':   (dict(H=[-8, -4], RA=[0, 0, 0, 0, -0.03, 0], LA=[0, 0, 0, 0, -0.03, 0.06]), -3),
    'lookR':   (dict(T=[-8, 0, -1, 0.02, 0, 0], H=[-44, 9], RA=[-5, -2, 0, 0, 0, 0], LA=[0, 0, -6, 0, 0, 0.11]), 6),
    'lookR_h': (dict(T=[-12, 0, -1.5, 0.03, 0, 0], H=[-48, 8], RA=[-3, -2, 0, 0, 0, 0], LA=[0, 0, -8, -0.06, 0, 0.12]), 5),
    'lookL':   (dict(T=[6, 0, 1, -0.01, 0, 0], H=[30, 4], RA=[4, 0, 0, 0, 0, 0], LA=[5, 0, 4, 0, 0, 0.12]), 10),
    'lookL_h': (dict(T=[6, 0, 1, -0.01, 0, 0], H=[34, 1], RA=[3, 0, 0, 0, -0.02, 0], LA=[5, 0, 4, 0, -0.02, 0.12]), 11),
}
# critic r1: look LEFT first (the base already lolls right), then right; timing unchanged
KEYS = [(0, 'base'), (24, 'antic'), (64, 'lookL'), (129, 'lookL_h'), (180, 'lookR'), (231, 'lookR_h'), (261, 'base'),
        (N, 'base')]
KEY_FRAMES = [f for f, _ in KEYS]


def key_pose(name):
    off, _r = POSES[name]
    p = {k: list(v) for k, v in LB.REST_S.items()}
    for grp, v in off.items():
        p[grp] = [a + b for a, b in zip(p[grp], v)]
    return pose(p)


def _stepped(k):
    """blocking view (gen/dance2.py stepped()): each key held until 2 frames before the next, then a 2-frame snap"""
    out = []
    for (f, p, e), (f2, _, _) in zip(k, k[1:]):
        out.append((f, p, e))
        if f2 - f > 3: out.append((f2 - 2, p, e))
    return out + [k[-1]]


def keys():
    return _stepped([(f, key_pose(nm), 'lin') for f, nm in KEYS])


def roll_keys():
    return _stepped([(f, LB.HEAD_ROLL_S + POSES[nm][1], None) for f, nm in KEYS])


def _build():
    """m1.build of the stepped keys (no lag) + the stepped head roll (pivot at the neck, as gs_persona_laidback._build)"""
    keys_, lag = G.CLIPS[NAME]
    m1._PCH.clear()
    fr = m1.build(keys_, lag)
    rk = roll_keys()
    f = np.array([k[0] for k in rk], float); v = np.array([k[1] for k in rk], float)
    for i, P in enumerate(fr):
        T, RT = P['Torso']; _c, RH = P['Head']
        Rr = RH @ m1.Rz(float(np.interp(i, f, v)))
        P['Head'] = (T + RT @ np.array([0, 1.0, 0]) + Rr @ np.array([0, 0.5, 0]), Rr)
    return fr


NOTE = ('BLOCKING (stepped, 2-f snaps): lazy look-around, LEFT first (critic r1) = G2 timing x1.3 (out 40 / hold 65 / swing 51 / hold 51 f), back 30 f '
        '(ldle2 0.48 s), base tail 26 f\nR6 amplitudes by eye: torso 12 R / 6 L (ref chest -72), head world 39 L / 60 R of base '
        '(ref ~147 R / 53 L); sword on the back, feet fixed')
# graph anchors: G2's look beats in 'Great Sword Idle2' (f158 out, f189 head arrives, f239 hold end, f278 left, f317 hold end,
# f333 back) on our key frames (G2 looks right first; ours left first since critic r1: the beats still line up)
G.add(NAME, keys(), 'Great Sword Idle2', lag={}, lh=[], loop=True,
      anchors=[(150, 0), (158, 24), (189, 64), (239, 129), (278, 180), (317, 231), (333, 261), (350, N)], note=NOTE)
G.SOLE.add(NAME)
G.WEAPON_FN[NAME] = G.back_mount([(0, N)])
G.BUILDERS[NAME] = _build


if __name__ == '__main__':
    import gs_review as R
    import critic_tools as ct
    import slam2 as S
    import idle_family as IF
    with m1.using(LB): fb = G.frames(BASE)
    fr = G.frames(NAME)
    print('frames', len(fr), 'shared f0 gap %.5f / %.3f' % IF.gap(fb[0], fr[0]), 'seam %.5f / %.3f' % IF.gap(fr[0], fr[-1]))
    so = R.sole(fr)
    print('sole ok', so['ok'], {k: (so[k]['tilt_max'], so[k]['top_slide']) for k in ('Left Leg', 'Right Leg')})
    print('weapon_in_body %.3f' % max(S.weapon_in_body(P, G.W) for P in fr), 'weapon_in_arms', R.weapon_in_arms(fr, G.W))
    print('clipping', ct.clipping(fr))
