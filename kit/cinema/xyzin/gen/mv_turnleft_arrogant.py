"""GS_TurnLeft90_Arrogant (movement + hits set): the arrogant character turns 90 deg to its left in place, sword on the
back, arms folded. Reference: MixamoRef 'Standing Turn Left 90' (106 f @ 60 fps).

    python3 critic/gs_review.py mv_turnleft_arrogant GS_TurnLeft90_Arrogant ../mv     (PYTHONPATH=gen:ref:critic)
    python3 gen/mv_turnleft_arrogant.py                                               (self-check)

The reference (measured, mx.channels): a two-step turn from a bladed stance (chest -30, hips -50). The head goes first and
fast (world -0.5 -> 61 by f20: 34 past its 30 deg rest offset over the chest), the chest follows, pauses (f35-55) and
finishes f56-96 (+89, hips the same). Left foot: lifts f17, swings back-left turning in the air (-20 -> 48), lands f47 on
its end spot, pivots there to 72-75 by f63 (27) while the weight comes onto it, then holds. Right foot: stays put while
the hips turn over it (3.7 deg, -60 -> -63), lifts f64, comes round in the air (-63 -> 17), lands f90, pivots 12. Hips
rise 0.18 and shift 0.55 back / 0.41 left over the left foot, then return (travel -0.05, 0).

R6, blocked by eye at those beats (U26: nothing driven from the Mixamo joints) from GS_Sheathed_Arrogant's stance (key 0
of the idle, exact), ending on that stance turned exactly +90 about C:
- Head leads: an unhurried, chin-up look (world 0 -> 43 by f22, 67 by f36 = 40 past the stance's 12; chin 13 -> 17,
  looking down the nose), then all but holds (0.6 -> 0.3 deg/f to the new front) while the body catches up.
- Torso: two drives with a beat (critic r1): ~1.4 deg/f while the left foot travels, 0.34 deg/f in double support
  (f52-63) while the weight settles back onto the landed foot, ~1.6 deg/f while the right foot comes round.
- Left foot: lifts f24, back and a little out (clear of the right leg), turning in the air, lands f48 on its ball (toe
  edge, leg back 6 deg) and pivots on it with the toe pinned (+16, the sole centre orbits onto the end spot), heel down by
  f68, then turns flat about its sole centre with the body (+35) to the stance's toe-out.
- Right foot: stays put like the ref's (-18 -> -11 while the hips turn ~46 over it), flat; lifts f65, unwinds in the air
  (-6 -> 62) on a forward arc clear of the left leg, lands heel first f91 on its end spot (70 -> 72).
- Weight: back onto the stepping foot as it lands (torso 0.33 back at f52-66, <= 0.1 sideways; ref 0.55 back): it puts
  both hips over their planted feet, so the soles stay flat (U30) and pivot without sliding. Roll -1.5..+1.8, rise
  <= 0.035 (U21). Arrogant: chest out (leaned back 6-7.2, an in-breath with the folded arms f10-66), chin up, arms folded.
- Rotation centre C 0.15 behind / 0.08 left of the torso: about the torso centre the left foot's end spot is 1.08 from the
  planted right foot and the leg blocks overlap; here 1.31. Cost: HRP travel (-0.30, +0.20) (ref 0.06).
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

import m1
import gsword as G
from gsword import *          # noqa: F401,F403  (frames, CLIPS, LH, REF, NOTES, ANCHORS, BUILDERS, W ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gs_persona_arrogant as A            # the stance (folded arms, sword on the back): read only
from gs_turns import bake, turned          # per-frame foot tracks over PCHIP body keys; a pose turned + moved

NAME = 'GS_TurnLeft90_Arrogant'
N = 110
TURN = 90.0
C = np.array([-0.05, 0.25])                # rotation centre (world x, z)
ROOT = {NAME: True}                        # the root turns (+90)

S0 = A.folded()                            # GS_Sheathed_Arrogant key 0 (its frame 0: the idle's lags leave it unchanged)
Y0 = S0['T'][0]                            # -12: the persona's held turn to its right
_D = C - np.array([C[1], -C[0]])           # turned() rotates about the origin: Ry(90) C = (cz, -cx), so move by C - that
END = turned(S0, TURN, *_D)
TOE = 0.49                                 # toe edge midpoint -> sole centre, horizontal (0.5 cos(tilt), tilt ~5-12)


def at(yaw, pitch=-6.0, roll=0.5, dy=0.0, shift=(0.0, 0.0), head=0.0, chin=13.0, k=0.0):
    """body key: torso turned to `yaw` about C (+ a weight shift, world x/z), head at world yaw `head` (relative to the
    starting front) with chin up `chin`; arms folded, k of the way to the idle's in-breath fold (FOLD_IN)"""
    a = np.radians(yaw - Y0); x0, z0 = np.array(S0['T'][3:6:2]) - C
    x = C[0] + np.cos(a) * x0 + np.sin(a) * z0 + shift[0]
    z = C[1] - np.sin(a) * x0 + np.cos(a) * z0 + shift[1]
    return A.folded(A.fold_mix(k), T=[yaw, pitch, roll, x, S0['T'][4] + dy, z], H=[head - yaw, chin])


def pivot(spot, f_spot, yk, frames, toe=True):
    """'W' knots for a planted foot turning through the PCHIP yaw keys yk = [(frame, yaw), ...]. toe: it pivots on its
    toe edge (the sole centre orbits the toe point, TOE behind it), the toe point being where the toe edge is when the
    sole centre sits on `spot` at frame f_spot; else it pivots about its sole centre on `spot`"""
    yaw = PchipInterpolator(*zip(*yk))
    a = np.radians(float(yaw(f_spot))); p = np.array([spot[0], spot[2]]) - toe * TOE * np.array([np.sin(a), np.cos(a)])
    out = []
    for f in frames:
        b = np.radians(float(yaw(f))); q = p + toe * TOE * np.array([np.sin(b), np.cos(b)])
        out.append((f, 'W', [float(q[0]), 0.0, float(q[1]), float(yaw(f))]))
    return out


def clip():
    K = [(0, S0),
         (10, at(-11.2, -6.2, 0.3, 0.0, (0.01, 0), head=9, chin=13.6, k=0.1)),               # the look starts, the in-breath; the body barely
         (22, at(-2.5, -6.8, -0.6, 0.02, (0.04, 0.02), head=42, chin=15, k=0.6)),              # weight onto the right foot, left foot lifts f24
         (36, at(15, -7.2, -1.5, 0.035, (0.07, 0.11), head=66, chin=16.8, k=0.9)),             # first drive; the look is there, held; full in-breath
         (52, at(30, -7.0, -0.4, 0.02, (0.10, 0.32), head=75, chin=17, k=0.7)),                # left foot lands (ball); weight back onto it
         (66, at(36, -6.7, 1.2, 0.03, (0.10, 0.30), head=79, chin=16.2, k=0.35)),              # the beat, on the heels; right foot lifts
         (80, at(55, -6.4, 1.8, 0.035, (0.08, 0.12), head=84, chin=14.8, k=0.2)),              # second drive
         (94, at(74, -6.2, 1.0, 0.01, (0.0, 0.02), head=89, chin=13.8, k=0.08)),               # right foot lands
         (102, at(77.3, -6.0, 0.6, 0.0, (0, 0), head=90, chin=13.2)),
         (N, END)]
    LF0, RF0, LFe, RFe = S0['LF'], S0['RF'], END['LF'], END['RF']
    LY = [(50, 40), (56, 42), (64, 50), (80, 74), (94, 88), (102, 92), (N, 92)]
    RY = [(0, -18), (18, -18), (40, -16), (63, -11)]
    land = pivot(LFe, 64, LY, [50])[0][2]          # where the ball lands: the toe point that pivots the sole centre onto LFe by f64
    tracks = {
        'LF': [(0, 'W', LF0), (22, 'W', LF0), (24, 'W', [-0.62, 0.05, -0.11, 5]), (32, 'W', [-0.65, 0.12, 0.12, 14]),
               (42, 'W', [-0.60, 0.15, 0.55, 32]), (47, 'W', [land[0], 0.05, land[2] - 0.03, 39])]        # comes down onto the ball
              + pivot(LFe, 64, LY, range(50, 64, 3)) + pivot(LFe, 64, LY, [64, 68, 72, 76, 80, 84, 88, 94, 98, 102, N], toe=False),
        'RF': pivot(RF0, 0, RY, [0, 18, 24, 30, 36, 42, 48, 54, 59, 63], toe=False)
              + [(66, 'W', [0.58, 0.06, -0.02, -6]), (70, 'W', [0.53, 0.12, -0.13, 12]), (74, 'W', [0.44, 0.16, -0.25, 28]), (80, 'W', [0.20, 0.16, -0.40, 46]),
                 (88, 'W', [-0.12, 0.07, -0.48, 62]), (94, 'W', RFe[:3] + [70]), (100, 'W', RFe), (N, 'W', RFe)]}
    return [(f, p, 'lin') for f, p in K], tracks


KEYS, TRACKS = clip()
# mount v4 (verifier r2): the look holds the head ~45 over the torso (f22-66), sweeping the head box's back-left corner over
# the crossguard's upper tip (sheath_in_body 0.057 f24 / 0.061 f48; the round R6 head cleared it by 0.064). The neck carries
# the head 0.07 forward (torso space, U6-style, invisible) while it looks, eased in with the look, out as it unwinds: 0.011.
HEAD_FWD = PchipInterpolator(*zip((0, 0.0), (8, 0.0), (24, 0.07), (60, 0.07), (80, 0.0), (N, 0.0)))


def build():
    m1._PCH.clear()
    fr = m1.build(bake(KEYS, TRACKS), {})          # overlap is keyed (head leads), no channel lag: the ends are exact
    for f, P in enumerate(fr):                     # HEAD_FWD is 0 at both ends: the stance stays exact
        hc, hR = P['Head']; P['Head'] = (hc + P['Torso'][1] @ np.array([0, 0, -float(HEAD_FWD(f))]), hR)
    return fr


BUILDERS[NAME] = build
CLIPS[NAME] = ([(f, None, None) for f, *_ in KEYS], None)
LH[NAME] = []
REF[NAME] = 'Standing Turn Left 90'
ANCHORS[NAME] = [(0, 0), (17, 24), (47, 48), (64, 65), (90, 91), (105, N)]     # measured contacts, ref -> ours: L lifts, L lands, R lifts, R lands, end
NOTES[NAME] = ('deliberate: GS_Sheathed_Arrogant stance at both ends (yaw -12, leaned back 6, arms folded; ref bladed, chest -30, pitch 12); '
               'weight back onto the stepping foot 0.33 (ref 0.55); U21 roll/rise\nhead 40 past the stance by f36 (ref 34 by its f20); two drives + beat; '
               'planted pivots L 51 = ball 16 + flat 35 (ref 27), R 8 (ref 4); 111 f vs 106; HRP travel 0.36 (ref 0.06)')
G.SOLE.add(NAME)
G.WEAPON_FN[NAME] = G.back_mount([(0, N)])


def contact_travel(fr):
    """per leg: max travel of the part of the sole on the floor within each contact run (toe / heel edge midpoint when the
    leg is pitched > 3 deg, else the sole centre). planted_slide watches only the sole centre, which a ball pivot lifts."""
    out, CB = {}, np.array([[a, -1.0, c] for a in (-.5, .5) for c in (-.5, .5)])
    for leg in ('Left Leg', 'Right Leg'):
        best, run = 0.0, None
        for P in fr + [None]:
            k = q = None
            if P is not None:
                c, R = P[leg]; w = c + CB @ R.T; pit = np.degrees(np.arcsin(np.clip(R[1, 2], -1, 1)))
                if w[:, 1].min() <= 0.03:
                    k = 'flat' if abs(pit) <= 3 else 'edge'
                    q = (w[np.argsort(w[:, 1])[:2]].mean(0) if k == 'edge' else w.mean(0))[[0, 2]]
            if run and run[0] != k:
                best = max(best, float(np.linalg.norm(np.array(run[1]) - run[1][0], axis=1).max())); run = None
            if k: run = run or (k, []); run[1].append(q)
        out[leg] = round(best, 3)
    return out


if __name__ == '__main__':
    fr = G.frames(NAME)
    idle = G.frames(A.SNAME)[0]
    same = lambda P, Q, R=np.eye(3), t=np.zeros(3): max(max(np.abs(R @ P[k][0] + t - Q[k][0]).max(), np.abs(R @ P[k][1] - Q[k][1]).max()) for k in P)
    assert same(idle, fr[0]) < 1e-9, same(idle, fr[0])
    R90 = m1.Ry(TURN); t = np.array([_D[0], 0, _D[1]])
    assert same(idle, fr[-1], R90, t) < 1e-6, same(idle, fr[-1], R90, t)
    import gs_set, gs_review as RV, slam2 as S
    o = (fr[0]['Torso'][0][0], fr[0]['Torso'][0][2])                    # what gen/move_set.py passes (stance to stance)
    wf, rf, cur = gs_set.clip(NAME, ROOT, {NAME: (o, o)})
    assert abs(cur[2][-1] - TURN) < 1e-6 and same(idle, rf[0]) < 1e-6 and same(idle, rf[-1]) < 1e-6, (same(idle, rf[0]), same(idle, rf[-1]))
    import critic_tools as ct
    slide = ct.metrics(fr)[0]['planted_slide']
    edge = contact_travel(fr)
    assert max(slide.values()) <= 0.25 and max(edge.values()) <= 0.1, (slide, edge)
    g = RV.gates(NAME, fr, G)
    L, _nh = RV.sword_local(G.W); rh = -9.0                              # the real R6 head is round (~1.25 across): cylinder r 0.625
    for P in fr:
        g0, d, e = P.weapon; q = (g0 + np.outer(L[:, 0], d) + np.outer(L[:, 1], e) + np.outer(L[:, 2], np.cross(d, e)) - P['Head'][0]) @ P['Head'][1]
        rh = max(rh, float(np.minimum(0.625 - np.hypot(q[:, 0], q[:, 2]), 0.5 - np.abs(q[:, 1])).max()))
    assert g['sheath_in_body'][0] <= 0.03 and g['weapon_in_arms'][0] <= 0.05 and rh <= 0.0, (g['sheath_in_body'], g['weapon_in_arms'], rh)
    assert g['sole']['ok'] and g['clipping']['legs_crossing'] <= 0.05 and max(v[0] for k, v in g['clipping'].items() if k != 'legs_crossing') <= 0.15
    assert max(v[0] for v in g['peak_deg_per_frame'].values()) <= 35 and max(v[0] for v in g['jerk'].values()) <= 15 and g['arm_leg'][0] <= 0.15
    print(NAME, len(fr), 'f; ends exact (world and root-relative, move_set offsets); root turn %.3f, HRP travel (%.2f, %.2f); planted slide %s; '
          'contact travel %s; sheath_in_body %s, round head %+.3f, weapon_in_arms %s'
          % (cur[2][-1], cur[0][-1] - cur[0][0], cur[1][-1] - cur[1][0], slide, edge, g['sheath_in_body'], rh, g['weapon_in_arms']))
