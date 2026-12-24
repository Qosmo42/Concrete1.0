"""GS_HitLeft_Arrogant: the arrogant character takes a big hit from his left, sword on the back (movement + hits set).
Reference: MixamoRef 'Standing React Large From Left' (63 f @ 60 fps, both feet planted all clip).

    python3 critic/gs_review.py mv_hitleft_arrogant GS_HitLeft_Arrogant ../mv        (PYTHONPATH=gen:ref:critic)
    python3 gen/mv_hitleft_arrogant.py                                              (self-check: exact stance ends)

What the reference is (measured, mixamo.channels): a boxing-stance character (chest -30, hips -50) gets hit on the left of
the head. The head goes first (f2-6: 70 deg to its right vs the chest, tilted right 33, knocked back 20), the chest whips
right after it (yaw -30 -> -95 by f12) and doubles over toward its front-right (tilt 62 at f20, lean direction 60 deg right
of forward), the hips slide right 0.33 studs (weight onto the right leg), the left arm is flung out wide then swings
forward across; bottom of the fold f20-26, then one slow eased recovery f26-62. No steps, no net travel.

R6, blocked by eye at those beats (U26: numbers measured, nothing driven from the Mixamo joints), per-channel key lists:
- Starts and ends EXACTLY on GS_Sheathed_Arrogant's stance (arms folded, leaned back 6, chin up 13, turned -12).
- Hit, ref timing: head first (f0-7: chin knocked up at f3, then 35 to its right vs the torso, tilted right 10), the
  torso whips right right behind it (yaw -12 -> -31 by f8 -> -47 by f12; head world yaw -62 at f7) and folds (tilt 42 at
  f21 toward 60 deg right of forward = the ref's direction), the folded arms are knocked open (f2-17: the right (top)
  forearm leaves up and forward over the left one, left arm flung out wide, right arm out front-right), the left arm
  swings forward across as he folds (ref f12-22), bottom of the fold f21-28.
- R6 has no spine: the hips can't stay while the chest twists 65, so the torso block turns 36 and leans about its
  bottom (hips over the planted feet, U30 soles flat). More twist pushes the right leg top into the torso (yaw -53:
  clip 0.15, -58: 0.17); the left leg top slides 0.22 whatever the twist. Tilt 42 vs the ref's 62 (U12: ~45 folds).
- Arrogance in the recovery (ref f26-62 -> ours f28-104): no stumble; the head comes up first while the body is still
  bent (unfazed), he straightens slowly with the chest further out than his stance and squares his chest up to his left
  (torso +8, head +12: he looks at where the hit came from, chin above his stance), the arms held out with the attacker's
  (left) one wider and leading, the right closer in and on its own timing (verifier r3, P8: they mirrored over f42-64),
  shrugs it off (left shoulder up first, the right 3 f later and lower; elbows out, drop) and rolls his neck (left 8,
  right 14), then folds his arms again, left forearm under, right coming over the top from above, and settles.
- The left arm never swings back (the sheathed blade behind its lower half): its fling goes out and forward.
- Sheathed crossguard: its upper quillon sits right behind the neck, so the head's angles relative to the torso stay in
  a measured safe envelope (chin <= 17 with yaw 12) and the look and the chin-up ride the torso. On a round R6 head
  (verifier r3: cylinder r 0.6) chin and a left roll drive it, so the recovery keeps chin <= 14 and the left roll 8
  (0.078 there vs the stance's own 0.063; was 0.102). gs_review's
  sheath_in_body / weapon_in_arms model the crossguard and pommel only for W == 'Greatsword', not this set's
  'GreatswordSet' (same mesh), so the self-check below runs them on the 'Greatsword' model (critic r1/r2).
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

from gsword import *          # noqa: F401,F403  (CLIPS, LH, REF, NOTES, ANCHORS, LOOPS, W ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G
import m1
import gs_persona_arrogant as AR          # the stance: read only

NAME = 'GS_HitLeft_Arrogant'
N = 104
S0 = AR.sheathed_keys()[0][1]             # GS_Sheathed_Arrogant key 0: the exact stance


def _raw(p):
    m1._PCH.clear()
    P = m1.build([(0, p, 'lin'), (1, p, 'lin')])[0]
    m1._PCH.clear()
    return P


def _untwist_shift(P):
    """world shift gsword.untwist_right adds to the right arm's centre (1 stud once inward passes 90: the folded arm)"""
    Q = dict(P); G.untwist_right(Q)
    return Q['Right Arm'][0] - P['Right Arm'][0]


def _final_ra(p):
    """right-arm detach re-expressed so the raw build already sits where untwist_right puts it. The builder cancels the
    untwist on every frame, so the arm can unfold through inward 90 without the 1-stud pop."""
    P = _raw(p); d = P['Torso'][1].T @ _untwist_shift(P)
    ra = list(p['RA']); ra[3] -= d[0]; ra[4] += d[1]; ra[5] += d[2]
    return ra


_C0 = np.array([S0['T'][3], 3 + S0['T'][4], S0['T'][5]])
B0 = _C0 + G._RT(S0['T']) @ np.array([0, -1.0, 0])          # stance: bottom centre of the torso (the hips)


def torso(yaw, pitch, roll, dx=0.0, dy=0.0, dz=0.0):
    """m1 torso [yaw, pitch, roll, x, y, z] whose bottom centre sits at the stance's + (dx, dy, dz): R6 has no spine, so the
    hips stay over the planted feet and the block leans about them"""
    c = B0 + np.array([dx, dy, dz]) - G._RT([yaw, pitch, roll]) @ np.array([0, -1.0, 0])
    return [yaw, pitch, roll, float(c[0]), float(c[1] - 3), float(c[2])]


# ------------------------------------------------------------------ keys (frame, values), 60 fps
T0 = [-12, -6, 0.5, 0, 0, 0]                                  # torso about the hips: yaw, pitch, roll, hip dx, dy, dz
TORSO = [(0, T0),
         (4, [-15, -8.5, -2, 0.0, 0.0, 0.02]),                # the blow rocks the chest back a touch (ref f4: chest 12 -> 6)
         (8, [-31, 6, -6, 0.03, 0.0, -0.01]),                 # critic r1: the chest whips sooner and carries the snap (ref chest
                                                              # -51 at f6, -71 at f8), so the head needs less yaw on the hilt side
         (12, [-47, 31, -10, 0.05, 0.01, -0.04]),             # the whip to its right, the fold already deep (ref f12: 86% of its tilt)
         (21, [-48, 40, -12.5, 0.06, 0.03, -0.06]),           # bottom of the fold: twist 36, tilt ~42 toward the front-right (ref az 60)
         (28, [-45, 38, -12, 0.06, 0.03, -0.06]),             # stays down a beat while the twist unwinds a little
         (46, [-18, 9, -4, 0.03, 0.01, -0.03]),               # rises, slowly
         (58, [4, -8.5, 1, 0.0, 0.01, 0.01]),                 # upright, chest out further than his stance, and squared up to his
         (64, [8, -10.5, 1.4, 0, 0.045, 0.01]),               # left (where the hit came from): the look rides the torso, the sword
         (72, [-2, -7.5, 1.5, 0, 0.0, 0]),                    # turns with it (critic r1). Shrug f64: chest and shoulders rise, drop
         (92, [-12, -6.5, 0.8, 0, 0, 0]),
         (N, T0)]
H0 = [12, 13, 0]                                              # head yaw, pitch (+ = chin up), roll (+ = top to its left)
# head keys stay inside the crossguard-safe envelope (critic r1, measured on the whole sword: yaw 12 + chin 17, yaw 16 + chin
# 15, yaw 20 + chin 9 reach ~0.05): the guard's upper quillon sits right behind the neck, so a chin-up or turned head sinks
# its back-bottom edge into it. The arrogant chin and the look come from the torso's lean-back and turn instead.
HEAD = [(0, H0),
        (3, [-5, 19, -9]),                                    # the head takes it first
        (7, [-35, 8, -10]),                                   # snapped right, tilted right, chin knocked up
        (13, [-22, -2, -11]),                                 # the chest catches up; the tilt comes back (ref f14-20)
        (21, [-12, -18, -4]),                                 # bowed with the fold
        (30, [-11, -20, -2]),
        (41, [0, -3, 0]),                                     # the head comes up first, the body still bent: unfazed
        (51, [10, 13, 0]),
        (60, [12, 14, 2]),                                    # chin re-set above his stance (on the torso's lean-back), looking at
        (65, [12, 14, 5]),                                    #   where the hit came from (held). Verifier r3: chin 17 -> 14 and the
        (74, [12, 13, 8]),                                    # neck roll: tilt left (16 -> 8, chin back to the stance's 13): chin and
        (86, [12, 14, -14]),                                  #   a left roll sink the guard into a round head; tilt right (safe side)
        (97, [12, 13.5, 0]),
        (N, H0)]
LA0 = list(S0['LA'])
LARM = [(0, LA0),
        (2, [1, 101, 0, -0.17, -0.54, -0.86]),                # jolted
        (9, [32, 20, 0, -0.05, -0.15, -0.35]),                # knocked loose: forward and down
        (17, [28, -50, 0, 0, 0.03, 0]),                       # flung out wide (forward of the blade on the back)
        (26, [45, -10, 0, 0, -0.05, -0.05]),                  # swings forward across as he folds
        (34, [35, -2, 0, 0, -0.05, 0]),
        (48, [10, -8, 0, 0, 0, 0]),
        (58, [4, -18, 0, 0, 0.02, 0]),                        # held out from the side, the attacker's side wider: takes up space
        (64, [2, -20, 0, 0, 0.18, 0]),                        # shrug: shoulders up, elbows flare
        (68, [12, -12, 0, 0, 0.02, -0.08]),                   # de-twinned re-fold (verifier r4, variant F): the left arm
        (73, [28, 2, 0, -0.02, -0.08, -0.35]),                # leads, forward first (clear of the thigh),
        (81, [30, 55, 0, -0.1, -0.25, -0.65]),                # left forearm across first (under): 50% in at f80
        (89, LA0),
        (N, LA0)]
RA0 = _final_ra(S0)
RARM = [(0, RA0),
        (2, [1, 108, 0, RA0[3], RA0[4] + 0.14, RA0[5] - 0.2]),   # jolted up and forward first: the top forearm leaves over the
                                                                 # left one instead of back through it (critic r2)
        (9, [35, 30, 0, 0, -0.12, -0.45]),
        (16, [42, -30, 0, 0, 0, 0]),                          # thrown out front-right
        (26, [28, -18, 0, 0, 0, 0]),
        (52, [12, -6, 0, 0, 0, 0]),                           # verifier r3 (P8): off the left arm's timing and pose, held closer
        (62, [6, -8, 0, 0, 0.03, 0]),                         # in while the left one flares, then out into its own shrug
        (67, [0, -21, 0, 0, 0.12, -0.04]),                    # shrug 3 f after the left arm (P8) and lower: clear of the pommel
        (74, [8, -13, 0, 0, 0.02, -0.06]),
        (81, [28, 2, 0, 0, -0.08, -0.35]),                    # 6 f behind the left (speed correlation 0.17, was lockstep)
        (89, [30, 58, 0, 0, 0.32, -1.3]),                     # then the right forearm comes over the top, from above and
        (97, [6, 104, 0, RA0[3], RA0[4] + 0.28, RA0[5] - 0.4]),   # in front (it never sinks into the left forearm)...
        (102, RA0),                                           # ...and settles onto the left one: 50% in at f86
        (N, RA0)]


def _curve(keys):
    """PCHIP through the keys with flat lead-in/out (zero velocity at both ends, like m1.sample_smooth), per frame 0..N"""
    f = np.array([k[0] for k in keys], float); v = np.array([k[1] for k in keys], float)
    f = np.r_[f[0] - 6, f, f[-1] + 6]; v = np.r_[v[:1], v, v[-1:]]
    return PchipInterpolator(f, v, axis=0)(np.arange(N + 1))


def build():
    Tq, Hq, Lq, Rq = _curve(TORSO), _curve(HEAD), _curve(LARM), _curve(RARM)
    keys = [(f, dict(T=torso(*Tq[f]), H=list(Hq[f, :2]), LA=list(Lq[f]), RA=list(Rq[f]), LF=list(S0['LF']), RF=list(S0['RF'])), 'lin')
            for f in range(N + 1)]
    m1._PCH.clear(); fr = m1.build(keys); m1._PCH.clear()
    for f, P in enumerate(fr):
        c, R = P['Right Arm']; P['Right Arm'] = (c - _untwist_shift(P), R)      # gsword.frames re-applies it: net 0
        if Hq[f, 2]:                                                           # head roll (m1 has none), pivot at the neck
            T, RT = P['Torso']; _c, RH = P['Head']; Rr = RH @ m1.Rz(Hq[f, 2])
            P['Head'] = (T + RT @ np.array([0, 1.0, 0]) + Rr @ np.array([0, 0.5, 0]), Rr)
    return fr


BEATS = [0, 7, 12, 21, 41, 58, 65, 74, 88]                  # snap, whip, fold, head up first, squared up, shrug, neck roll, re-fold
G.BUILDERS[NAME] = build
CLIPS[NAME] = ([(f, None, None) for f in BEATS] + [(N, None, None)], None)
LH[NAME] = []
REF[NAME] = 'Standing React Large From Left'
NOTES[NAME] = ('deliberate: torso yaw -48 / tilt 42 vs ref -95 / 62 (one block: right leg top clips past ~-53; U12), same world lean '
               '(roll sign = less twist); hips 0.06 vs 0.33 (U30)\nhead snap 35 rel vs ~70 (crossguard); arms start folded (persona); left arm '
               'out, not back (blade); persona recovery f28-104 (105 f vs 63); hip/travel = torso centre')
ANCHORS[NAME] = [(0, 0), (4, 4), (12, 12), (21, 21), (26, 28), (56, 58), (62, N)]
G.SOLE.add(NAME)
G.WEAPON_FN[NAME] = G.back_mount([(0, N)])


if __name__ == '__main__':
    import gs_review as R
    fr, st = G.frames(NAME), G.frames(AR.SNAME)[0]
    for f in (0, N):
        d = max(max(float(np.abs(fr[f][k][0] - st[k][0]).max()), float(np.abs(fr[f][k][1] - st[k][1]).max())) for k in st)
        w = max(float(np.abs(np.asarray(a) - np.asarray(b)).max()) for a, b in zip(fr[f].weapon, st.weapon))
        print('f%d vs %s f0: parts %.1e, sword %.1e' % (f, AR.SNAME, d, w))
        assert d < 1e-9 and w < 1e-9
    # the whole sheathed sword (crossguard + pommel) vs head, body and arms: same mesh, the model gs_review only builds for 'Greatsword'
    sb, wa = R.sheath_in_body(fr, 'Greatsword'), R.weapon_in_arms(fr, 'Greatsword')
    print('whole sword: sheath_in_body %s, weapon_in_arms %s' % (sb, wa))
    assert sb[0] <= 0.05 and wa[0] <= 0.05
