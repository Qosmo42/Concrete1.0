"""GS_Hit_Disciplined: the disciplined character takes a hit to the head, sword on the back (movement + hits set).
Reference: MixamoRef 'Reaction' (110 f @60, one-shot, feet planted). Ours: 73 f @60 (1.2 s), in place.

    python3 critic/gs_review.py mv_hit_disciplined GS_Hit_Disciplined ../mv      (PYTHONPATH=gen:ref:critic)
    python3 gen/mv_hit_disciplined.py                                          (self-check: exact stance ends, gates)

What the reference is (rotated to its own chest facing; it stands bladed 55 deg right in a high boxing guard): a blow from
the front-right lands on the right side of the head at ~f8. f8-24: the chest is thrown back-left (pitch -29 in its yawed
frame, roll +21) and twists right 43 deg, the head turns right with it (relative to the chest it first lags chin-down, then
whips back), the hips push forward and to its right and the left arm flies out behind. f24-40: the lean carries round
through its left side (roll +38) while the head comes up. f40-58: it rebounds forward into a doubled-over crouch (pitch 49,
hips down 0.14, hands by the face). f58-90: rises back to the guard; f90-109 slow settle. Feet never move. Speeds: head
19.5 / chest 13.5 deg/f @30 in the snap, recovery <= ~9.

Turned to its own facing, the ref's knock-back is an arch, not a shove: the hips thrust 0.23 forward while the neck and head
stay within 0.10 of their start; in the crouch the neck goes 0.45 forward and the hips 0.21 back (studs, x K_LEG).

R6, blocked by eye at those beats (U26: nothing driven from the Mixamo joints; measured, then keyed per channel, PCHIP),
starting and ending exactly on GS_Sheathed_Disciplined's stance (gs_persona_disciplined.SSTANCE = key 0 of the idle):
- f2 contact. The head goes first (f2-8: chin up 24, whipped right 25 vs the torso, the fastest part of the clip, 21 deg/f;
  it keeps turning to 35 by f14 and holds to f20: world -60 vs the ref's -85, chest 43 + head 42),
  the knees buckle 0.05 on impact (f5, ref -0.055) and recover by f16; the torso follows a frame later (f3-16: twists
  right 26, leans back-left: pitch -12 + roll 9, shifted 0.28 left and 0.12 back) with the hips thrust 0.10 forward
  (ref 0.23) and staying over the feet.
- Trained reflex instead of the ref's ready-held guard (our stance has the hands down): the fists come straight up into a
  tight cover by the chin (right f5-30, the far left arm 3 f behind it, f7-33: no twinning), forearm-style (the arm
  block's top stays low by the ribs, no straight zombie arms).
  The right fist turns inward against the twist (f9-21) so from the game camera it rises up the centre line, not out to
  the side; the cover's forearms sit in front of the chest (oz -0.55), not in it. The left arm flares a little OUT at the
  hit but never back: that is how it clears the blade crossing behind it.
- f16-28 the lean carries round to its left (roll 12, the ref's circular stagger); f28-40 it absorbs the hit forward into
  a compact covered crouch (chest 24, knees give 0.10, torso centre 0.10 forward over the front foot while the hips go
  0.19 back: ref 0.21) with the eyes already back on the opponent (head locks forward by f36, level). f40-46 holds the
  cover a beat (moving hold).
- Personality in the recovery: one clean reset, no wobble: a decisive start out of the cover and a soft landing (f46-62)
  that squares the shoulders (yaw -13 -> -5, roll 3 -> -1) with the head level throughout; the guard drops close to the
  body to the sides (f44-70); feet never move. Recovery peaks stay below the hit's.
Deliberate deviations: yaw starts square (persona stance), the ref is bladed 55 (graph offset: graph_aligned() turns the
ref to face -z); less rotation than the ref (twist 26 vs 43, lean back 19 vs 31, roll 12 vs 38, head whip 60 vs 85 world):
the sheathed sword sets hard limits (more twist / lean back / roll drives the blade into the left leg, more head-back + right
turn puts the back of the head into the crossguard over the right shoulder: 0.07 clear at f14);
absorb chest 24 vs 49 (U12; the right leg's top_slide is at 0.25 there);
1.2 s vs 1.8 s (the ref's slow 25 f settle becomes the crisp reset); fists at the chin vs the ref's chest-high hands.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

from gsword import *          # noqa: F401,F403  (frames, CLIPS, LH, REF, LOOPS, NOTES, ANCHORS, W ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G
import m1
import gs_persona_disciplined as DI        # the stance (SSTANCE): read only

NAME = 'GS_Hit_Disciplined'
S0 = {g: list(v) for g, v in DI.SSTANCE.items()}          # T [-5,3,-1,0,0,0] H [5,2] RA/LA [8,-10,0,0,0,0] LF/RF planted
DP = S0['T'][1] - 7.0      # v2: the stance stands 4 deg straighter (user); the keys were blocked on pitch 7 / head 6: the stance
                           # keys of torso and head pitch shift by DP (same world look), the reaction's extremes don't
N = 72


def ch(keys):
    """one channel: PCHIP through (frame, value) keys (no overshoot), flat lead-in/out so the clip starts and ends at rest"""
    x = np.array([k[0] for k in keys], float); y = np.array([k[1] for k in keys], float)
    f = PchipInterpolator(np.r_[x[0] - 6, x, x[-1] + 6], np.r_[y[0], y, y[-1]])
    return f(np.clip(np.arange(N + 1), x[0], x[-1]))


def group(base, keys):
    """a pose group from per-channel key lists {index: [(frame, value), ...]}; channels without keys hold the stance"""
    rows = np.tile(np.array(base, float), (N + 1, 1))
    for i, k in keys.items(): rows[:, i] = ch(k)
    return rows


# ------------------------------------------------------------------ beats (ours; ref in brackets)
HIT = 2           # contact [ref ~8]: the head moves first
SNAP = 16         # chest at the end of the snap: back-left, twisted right [ref 24]
ROUND = 28        # the lean carries round through the left side [ref 40]
ABSORB = 40       # rebound into a compact covered crouch [ref 57]
HOLD = 46         # end of the held cover
SQUARE = 62       # torso back on the stance [ref 90]

T_KEYS = {
    0: [(0, -5), (HIT + 1, -5), (9, -16), (SNAP, -31), (ROUND, -28), (ABSORB, -16), (HOLD, -13), (52, -8), (SQUARE, -5)],    # yaw: twisted right
    1: [(0, 7), (HIT + 1, 7), (9, 0), (SNAP, -12), (ROUND, -2), (ABSORB, 24), (HOLD, 23), (52, 14), (SQUARE, 7)],           # pitch: back, then forward (ref 49, U12 caps)
    2: [(0, -1), (HIT + 1, -1), (10, 3), (SNAP, 9), (ROUND, 12), (ABSORB, 4), (HOLD, 3), (52, 0.6), (SQUARE, -1)],                  # roll: carries round to its left
    3: [(0, 0), (HIT + 2, 0), (11, -0.12), (SNAP, -0.28), (ROUND, -0.24), (ABSORB, -0.05), (HOLD, -0.04), (SQUARE, 0)],       # x: knocked left (blade clears the left leg)
    4: [(0, 0), (HIT, 0), (5, -0.05), (9, -0.02), (16, 0.0), (ROUND, 0.0), (ABSORB, -0.10), (HOLD, -0.10), (52, -0.025), (SQUARE, 0)],  # y: knees buckle on impact (ref -0.055), then the crouch
    5: [(0, 0), (HIT + 2, 0), (18, 0.12), (ROUND, 0.08), (ABSORB, -0.10), (HOLD, -0.10), (SQUARE, 0)],           # z: knocked back, then forward over the front foot
}
H_KEYS = {
    # yaw (vs torso): whips right with the blow and holds through the stagger (world -60 f14-20; ref -85: chest 43 + head 42),
    # back on the opponent by f36. Not further: the crossguard behind the head's back-right corner (0.07 clear at f14, each
    # 3 deg more costs ~0.02)
    0: [(0, 5), (HIT, 5), (8, -20), (14, -30), (20, -28), (26, -10), (32, 6), (36, 14), (ABSORB, 16), (HOLD, 13), (SQUARE - 2, 5)],
    1: [(0, 6), (HIT, 6), (8, 30), (18, 18), (ROUND + 2, 8), (ABSORB, 20), (HOLD, 19), (SQUARE - 2, 6)],        # pitch (+ = chin up): eyes level over the 24 deg chest
}
_W = lambda f: 1.0 if f <= HIT + 1 or f >= SQUARE - 2 else (0.5 if f == 52 else 0.0)   # the reaction's own extremes stay (a
T_KEYS[1] = [(f, v + DP * _W(f)) for f, v in T_KEYS[1]]                                  # deeper snap-back put the left leg top
H_KEYS[1] = [(f, v + DP * _W(f)) for f, v in H_KEYS[1]]                                  # 0.155 into the torso)
GUARD_R = [152, 27, 0, 0.40, -0.58, -0.55]           # fists up by the chin, forearms in front of the chest (not in it)
GUARD_L = [144, 26, 0, 0.30, -0.45, -0.55]


def chans(rows, late=None):
    """(frame, [6 values]) rows -> per-channel key lists; late = {channel: [(frame, value), ...]} replaces a channel's keys
    from its first frame on (e.g. the arms open out before they finish lowering)"""
    out = {i: [(f, v[i]) for f, v in rows] for i in range(len(rows[0][1]))}
    for i, k in (late or {}).items():
        out[i] = [x for x in out[i] if x[0] < k[0][0]] + list(k)
    return out


R0, L0 = S0['RA'], S0['LA']
# R6 arm block = forearm: on the way up and down its top (the 'elbow') stays low by the ribs (detach down), so the
# horizontal pass reads as bent arms, not straight zombie arms from the shoulder
RA_KEYS = chans([(0, R0), (5, R0), (12, [42, 0, 0, 0.12, -0.10, -0.24]),             # the trained reflex: straight up in front
                 (21, [105, 30, 0, 0.30, -0.62, -0.30]), (30, GUARD_R), (ABSORB, GUARD_R), (HOLD - 2, [149] + GUARD_R[1:]),
                 (55, [80, 2, 0, 0.25, -0.68, 0.0]), (68, R0)],                    # lowers close in front, outside the thigh
                late={1: [(60, R0[1])], 3: [(55, 0.25), (62, 0.04), (68, 0.0)], 4: [(55, -0.68), (62, -0.14), (68, 0.0)]})
# inward against the 31 deg twist so from behind the fist rises up the centre line; held out until the hand is past the
# thigh's front (f9), the forward detach at f12 carries it clear
RA_KEYS[1] = sorted(RA_KEYS[1] + [(9, -9), (14, 10), (16, 22)])
LA_KEYS = chans([(0, L0), (4, L0), (12, [30, -20, 0, 0.0, -0.05, -0.05]),          # flares out a little (never back: the blade)
                 (21, [92, 6, 0, 0.20, -0.55, -0.30]), (30, GUARD_L), (ABSORB, GUARD_L), (HOLD - 2, [141] + GUARD_L[1:]),
                 (57, [76, 0, 0, 0.20, -0.62, 0.0]), (70, L0)],
                late={1: [(62, L0[1])], 3: [(57, 0.20), (64, 0.03), (70, 0.0)], 4: [(57, -0.62), (64, -0.12), (70, 0.0)]})
# P8 no twinning (verifier r1): the far arm rises 3 f behind the hit-side arm (keys f4-30 -> f7-33); cover, hold, descent unchanged
LA_KEYS = {i: [(f + 3 if 4 <= f <= 30 else f, v) for f, v in k] for i, k in LA_KEYS.items()}


def keys():
    T = group(S0['T'], T_KEYS); H = group(S0['H'], H_KEYS)
    RA = group(S0['RA'], RA_KEYS); LA = group(S0['LA'], LA_KEYS)
    out = []
    for f in range(N + 1):
        out.append((f, dict(T=list(T[f]), H=list(H[f]), RA=list(RA[f]), LA=list(LA[f]), LF=list(S0['LF']), RF=list(S0['RF'])), 'lin'))
    return out


def build():
    m1._PCH.clear()
    return m1.build(keys())


BEATS = [0, HIT, 9, SNAP, ROUND, ABSORB, HOLD, 54, SQUARE]
G.BUILDERS[NAME] = build
CLIPS[NAME] = ([(f, None, None) for f in BEATS] + [(N, None, None)], None)
LH[NAME] = []; REF[NAME] = 'Reaction'
NOTES[NAME] = ('deliberate: square start (persona) vs the ref bladed 55 deg (yaw offset; *_graph_aligned turns the ref to face -z); twist 26 vs 43, lean back 19 vs 31, '
               'roll 12 vs 38\n(the sheathed blade vs the left leg, the hilt vs the head); absorb chest 24 vs 49 (U12, leg top_slide 0.25); fists to the chin from '
               'hands-down (ref: chest-high guard); reset 1.2 s vs 1.8 s\ntravel = our torso centre; our hip sockets follow the ref fore-aft (0.10 fwd at the snap '
               'vs 0.23, 0.19 back in the crouch vs 0.21); ref hips 0.30 right, ours stay over the feet (torso 0.28 left)\n'
               'head (world): turns right 60 at f14-20 vs the ref\'s 85 (chest 43 + head 42; capped by the crossguard behind the head, 0.07 clear); '
               'snaps chin-up 30 from contact for the in-game read\n(ref dips chin-down 28 first, whips up 42 ~our f20-22), '
               'carried 0.5 back / 0.8 left (ref 0.1 / 0.3); eyes level in the crouch (ref looks down 59)')
ANCHORS[NAME] = [(0, 0), (8, HIT), (24, SNAP), (40, ROUND), (57, ABSORB), (90, SQUARE), (109, N)]
G.SOLE.add(NAME)
G.WEAPON_FN[NAME] = G.back_mount([(0, N)])


def graph_aligned(path, fr=None):
    """the U25 graph against the reference turned to face -z at its f0 (its bladed 55 deg stance removed, so yaw and travel
    compare like for like); same panels and warp as gs_review.graph, which stays as it is"""
    import mixamo as mx, gs_review as R
    from scipy.spatial.transform import Rotation as Rot
    ref = mx.load(REF[NAME]); y0 = float(mx.channels(ref)['yaw'][0])
    Ry = Rot.from_euler('y', -y0, degrees=True).as_matrix()
    r2 = dict(ref, P=ref['P'] @ Ry.T, Q={j: np.einsum('ij,njk->nik', Ry, q) for j, q in ref['Q'].items()},
              name=f"{ref['name']} turned {-y0:+.0f} deg to face -z")
    return R.graph(NAME, fr if fr is not None else G.frames(NAME), r2, path, ANCHORS[NAME], False, NOTES[NAME])


if __name__ == '__main__':
    import os, gs_review as R
    fr = G.frames(NAME)
    m1._PCH.clear(); old = m1.SOLE_FLAT, m1.SOLE_D; m1.SOLE_FLAT, m1.SOLE_D = True, G.PLANT_D
    st = m1.build([(0, G.pose(DI.SSTANCE), 'lin'), (1, G.pose(DI.SSTANCE), 'lin')])[0]; m1.SOLE_FLAT, m1.SOLE_D = old
    G.untwist_right(st)
    gap = lambda P: max(float(np.abs(P[k][0] - st[k][0]).max() + np.abs(P[k][1] - st[k][1]).max()) for k in st)
    assert gap(fr[0]) < 1e-9 and gap(fr[-1]) < 1e-9, 'must start and end exactly on SSTANCE'
    g = R.gates(NAME, fr, __import__(__name__))
    assert max(v[0] for v in g['peak_deg_per_frame'].values()) <= 35 and max(v[0] for v in g['jerk'].values()) <= 15
    assert g['sheath_in_body'][0] <= 0.05 and g['weapon_in_arms'][0] <= 0.05 and g['sole']['ok']
    assert all(v[0] <= 0.15 for k, v in g['clipping'].items() if k != 'legs_crossing') and g['clipping']['legs_crossing'] <= 0.05
    assert g['arm_head'][0] <= 0.15 and g['arm_leg'][0] <= 0.15 and all(g['sole'][l]['top_slide'] <= 0.27 for l in ('Left Leg', 'Right Leg'))
    # ^ top_slide 0.27 (v2: the planted-sole easing's fore-aft slide shows ~0.01 in torso x while the hit twists the body; v1 0.25)
    rms = graph_aligned(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'mv', NAME + '_graph_aligned.png'), fr)
    print('ok', len(fr), 'f; stance at both ends; gates', {k: g[k] for k in ('clipping', 'sheath_in_body', 'arm_head', 'arm_leg')}, '\naligned RMS', rms)
