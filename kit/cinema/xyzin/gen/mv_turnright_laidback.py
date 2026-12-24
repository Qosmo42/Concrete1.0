"""GS_TurnRight90_LaidBack: the laid-back character turns 90 deg to its right in place, sword on the back (movement + hits
set). Reference: MixamoRef 'Standing Turn Right 90' (99 f, 60 fps).

    python3 critic/gs_review.py mv_turnright_laidback GS_TurnRight90_LaidBack ../mv        (PYTHONPATH=gen:ref:critic)
    python3 gen/mv_turnright_laidback.py                                                  (self-check: stance ends, gates)
    root_clip()   the game export with the root on the HRP (gs_set.clip's torso-rooted root pops 0.26 in this stance)

What the reference is (measured): from a bladed stance (chest -30, hips -50, head looking ahead) the head turns first (90 deg
by f30, ~4 overshoot), the chest follows (-90 by f50, overshoots 4 at f60, settles), the hips last (-90 by f88). The weight
goes onto the front (left) foot (hips 0.4 toward it by f24, roll +3 onto it), the back (right) foot shuffles round behind
(off f12-38, lifted only ~0.08 studs, turning 90 in the air, lands at its final yaw), both feet down f38-50, then the left
foot peels (it held still to f36, then pivots 23 on its ball) and steps forward into the new stance (off f52-80, lifted
~0.17, turning the other 67 in the air). The end stance is the start stance rotated exactly -90 about the hips (feet, hands,
head: hips travel ~0.05). Hands hang and lag the turn (the right hand swings 0.5 forward by f50, flops 0.13 out at f72).

R6, blocked by eye at those beats (U26: nothing driven from the Mixamo joints; the numbers below are measured, then keyed):
- Starts on GS_Sheathed_LaidBack's key 0 and ends on it turned -90 about the HumanoidRootPart (gs_turns.turned): the root
  turns exactly -90 and the HRP ends where it started. The ref's timing 1:1 to f80, its settle f80-98 -> f80-100.
- Same footwork, done lazily: the weight leaves the sunk right hip and sinks onto the left (roll +2.5, ref +2.9; its heel
  rest rolls flat under it), the right foot shuffles round behind barely clearing the floor (lands f38 on its heel), the
  weight moves over it, the left foot slides forward low into the heel rest (f52-80) and the weight sinks back into the
  right hip. Both swings ease along their path (smoothstep spacing, critics r1: they flicked off the floor, then crawled);
  the right foot eases into its landing (critics r2: it stopped in mid-air at f28-31, then crept 6 f over its spot).
- Planted feet. The right foot lands 12 short of its stance yaw (ref: ~3) and pivots on its heel edge into it (the heel
  stays, the toe swings out). R6 limit: the planted left sole turns 86 deg on the floor with the body (f6-50; its touching
  corners travel ~0.8; the ref holds it to f36, then pivots 23 on its ball). The two square leg blocks hang side by side: a
  left leg twisted > ~12 deg past the torso pokes its corner into the passing right leg (f20-32, f44-52), a heel pivot swings
  its toe into it, a ball pivot swings its heel out past the hip (top_slide 0.47); a torso on the ref hips' timing put the
  left foot under the body (legs_crossing 0.28). Tested, rejected; see the report.
- Head leads (50% of its turn at f19, 90% f32, 4 overshoot), torso follows (f28 / f52, 1.2 overshoot; ~5 f behind the ref
  chest, overshoot 1.2 vs 4), the steps finish last (f38, f80). The hanging, lolled head nods after each foot lands (like
  GS_Walk_LaidBack); the hand stays behind the head (its arm lags 3 back); the loose right arm lags the turn and flops out,
  3 deg wider while the right leg swings under it.
- The torso rises 0.03 while the feet are off the floor (ref hips 0.18; R6: keeps the swinging leg's top out of the torso);
  its roll -6 -> +2.5 -> -6 is the weight transfer (ref +4.4 range; at that range the swinging leg sits 0.17 in the torso).
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

from gsword import *          # noqa: F401,F403  (frames, CLIPS, LH, REF, NOTES, ANCHORS, W ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G
import m1
import gs_persona_laidback as LB          # the stance: read only
from gs_turns import bake, turned         # body keys + per-foot world knots baked per frame; a pose turned about the origin

NAME = 'GS_TurnRight90_LaidBack'
N = 100
TURN = -90.0
ROOT = {NAME: True}

S0 = {g: [float(x) for x in v] for g, v in G.CLIPS['GS_Sheathed_LaidBack'][0][0][1].items()}   # the idle's key 0 (exact)
S1 = turned(S0, TURN)                     # the same stance, turned -90 about the HRP (origin)
Y0 = S0['T'][0]                           # -24
HR0 = LB.HR_KEYS_S[0][1]                  # head roll of the stance (-6, builder-applied like the idle)


def k(T, H, RA, la=0.0):
    """body pose: T = [yaw vs the start, pitch, roll, x, y, z] (world), H, RA (torso space); the left hand stays behind the
    head, its arm swung la deg further back (it lags the turn a little)"""
    LA = list(S0['LA']); LA[0] -= la
    return dict(T=[Y0 + T[0], *T[1:]], H=list(H), RA=list(RA) + S0['RA'][len(RA):], LA=LA, LF=S0['LF'], RF=S0['RF'])


# (frame, body, head roll). Torso x/z: like the ref's hips, toward the middle of the new base (left foot + the right foot's
# landing spot) by f40, then over the new right foot and sunk back into the hip; yaw: the ref's chest/hips blend, a lazy
# start, 1.2 overshoot at f70; roll: the weight sinks onto the left hip while the right foot shuffles (+2.5, ref +2.9), then
# back to the sunk -6. Head yaw relative to the torso: leads by up to 26 (world: 88 of the 90 by f36, 3 overshoot); chin
# lifts 4 for the look, hangs again. Right arm: loose, lags the turn forward (+17 at f50) and flops out at the stop (-11);
# 3 deg wider (inward -1 / -2 at f24 / f32) while the right leg swings under it (critic r1).
KEYS = [
    (0, S0, HR0),
    (6, k([-3, -2, -4.8, 0.20, -0.02, -0.01], [5, -13.5], [-2, -4]), -6.5),
    (14, k([-15, -2.3, -1.5, 0.05, -0.01, -0.09], [-6, -12], [1, -2], 1.0), -7),
    (24, k([-37, -2.3, 2.0, -0.10, 0.01, -0.13], [-15, -10.5], [6, -1], 2.5), -7.5),
    (32, k([-54, -1.5, 2.5, -0.18, 0.01, -0.07], [-16, -10], [9, -2, 0, -0.13], 2.8), -7.5),
    (40, k([-67, -0.3, 1.5, -0.23, 0.0, 0.02], [-12, -10], [14, -2, 0, -0.16], 2.2), -7),
    (50, k([-80, 1.0, -0.5, -0.22, -0.005, 0.07], [-3, -11], [17, -1, 0, -0.14], 1.2), -6.5),
    (60, k([-88, 0.6, -2.4, -0.17, 0.0, 0.13], [5, -12], [12, -6], 0.4), -6),
    (70, k([-91.2, -0.3, -3.8, -0.10, 0.0, 0.21], [10, -12.8], [3, -11]), -5.6),
    (80, k([-90.8, -1.2, -4.8, -0.05, -0.018, 0.25], [10.8, -13.6], [-2, -9]), -5.6),
    (90, k([-90.2, -1.8, -5.6, -0.035, -0.02, 0.257], [10.2, -14], [-2.5, -5.5]), -6),
    (N, S1, HR0)]
# the hanging head nods after each foot lands (deg, chin down; like GS_Walk_LaidBack's nod after each heel strike)
NOD = [(0, 0), (38, 0), (45, -2.5), (55, 0), (80, 0), (87, -1.5), (97, 0), (N, 0)]


def heel_pivot(p, yaw):
    """a planted foot [x, y, z, yaw0] turned to `yaw` about its heel edge (0.49 behind the sole centre on a few-degree heel
    rest): the heel stays put and the toe swings, instead of the heel skating round the sole centre"""
    b = lambda a: 0.49 * np.array([np.sin(np.radians(a)), np.cos(np.radians(a))])        # the foot's back direction (x, z)
    x, z = np.array([p[0], p[2]]) + b(p[3]) - b(yaw)
    return [float(x), p[1], float(z), yaw]


LF0, RF0, LF1, RF1 = S0['LF'], S0['RF'], S1['LF'], S1['RF']
RLAND = heel_pivot(RF1, -104)             # where the right foot lands so that its heel pivot ends exactly on RF1
# 'W' world [x, y, z, yaw] knots, PCHIP per frame (gs_turns.bake). The swing knots sit on the old swing paths, re-spaced by a
# smoothstep (right f13-38, left f50-80): the feet ease off the floor and into the landing (peaks 3.8 / 3.1 studs/s; ref
# foot 3.5 / 3.7, toe 3.8 / 4.4) instead of flicking (9.5) and crawling; the swinging foot stays under its hip (U22).
TRACKS = {
    # right (back) foot: the weight leaves it, it shuffles round behind under its hip (low, square with the body while it
    # passes the left leg, then turning ahead), slows down along a straight f27 -> landing line (f31/f35 knots: ease-out,
    # deceleration <= 30 studs/s^2, ref 38; critics r2), lands f38 on its heel 12 short of the stance yaw and pivots on that heel
    'RF': [(0, 'W', RF0), (4, 'W', RF0), (12, 'W', RF0[:3] + [-33]), (15, 'W', [0.616, 0.06, 0.194, -40]),
           (19, 'W', [0.523, 0.10, 0.275, -51.5]), (23, 'W', [0.337, 0.12, 0.369, -61.3]), (27, 'W', [0.113, 0.12, 0.448, -73]),
           (31, 'W', [-0.034, 0.10, 0.496, -84]), (35, 'W', [-0.116, 0.05, 0.523, -96]), (38, 'W', RLAND)]
          + [(f, 'W', heel_pivot(RLAND, y)) for f, y in ((44, -108.5), (56, -113.5), (66, -115.5))] + [(N, 'W', RF1)],
    # left (front) foot: takes the weight, its toe-out squares up (10 -> 5) and it pivots on its sole with the body (R6: see
    # the docstring), then slides forward low under its hip into the new heel rest at f80 (toe-out back to the stance's 10)
    'LF': [(0, 'W', LF0), (6, 'W', LF0), (14, 'W', LF0[:3] + [-27]), (24, 'W', LF0[:3] + [-50]),
           (32, 'W', LF0[:3] + [-70]), (40, 'W', LF0[:3] + [-85]), (50, 'W', LF0[:3] + [-99]),
           (54, 'W', [-0.263, 0.05, -0.617, -101.8]), (60, 'W', [-0.058, 0.11, -0.552, -105]), (67, 'W', [0.263, 0.12, -0.422, -106.9]),
           (74, 'W', [0.547, 0.09, -0.321, -105.7]), (78, 'W', [0.638, 0.03, -0.302, -104.9]), (80, 'W', LF1), (N, 'W', LF1)]}


def build():
    """bake (body PCHIP + world foot knots) -> m1.build (no channel lag: the overlap is keyed, the end pose is exact) -> the
    head nod and roll the pose model lacks (pivot at the neck, as in the persona's builder)"""
    K = [(f, p, 'lin') for f, p, _ in KEYS]
    m1._PCH.clear()
    fr = m1.build(bake(K, TRACKS), {})
    hr = PchipInterpolator([-6] + [f for f, _, _ in KEYS] + [N + 6], [HR0] + [r for _, _, r in KEYS] + [HR0])   # flat ends
    nod = PchipInterpolator([f for f, _ in NOD], [d for _, d in NOD])
    for i, P in enumerate(fr):
        T, RT = P['Torso']; _c, RH = P['Head']
        Rr = RH @ m1.Rx(float(nod(i))) @ m1.Rz(float(hr(i)))
        P['Head'] = (T + RT @ np.array([0, 1.0, 0]) + Rr @ np.array([0, 0.5, 0]), Rr)
    return fr


def corner_slide(fr, leg):
    """[max travel of any bottom corner over one continuous touch (y < 0.03), first frame of that touch]. planted_slide
    samples the sole centre, so it can't see a sole that spins about its centre while an edge touches (critics r1)"""
    CB = np.array([[x, -1.0, z] for x in (-0.5, 0.5) for z in (-0.5, 0.5)])
    cw = np.array([P[leg][0] + CB @ P[leg][1].T for P in fr])                       # (frame, corner, xyz)
    best = [0.0, None]
    for j in range(4):
        on = np.r_[cw[:, j, 1] < 0.03, False]; i = 0
        while i < len(fr):
            if on[i]:
                e = i + int(np.argmin(on[i:])); seg = cw[i:e, j][:, [0, 2]]
                d = float(np.linalg.norm(seg - seg[0], axis=1).max())
                if d > best[0]: best = [round(d, 3), i]
                i = e
            i += 1
    return best


def root_clip(fr=None):
    """(world frames, root-relative frames, root curve) for the game, root on the HumanoidRootPart: x = z = 0 (an in-place
    turn: the HRP ends where it started) with gs_set's pinned yaw. gs_set.root_curve puts the root on the torso, which this
    stance holds (0.26, 0.03) off the HRP: a 0.26 pop into and out of the clip and (-0.29, +0.23) of fake travel. Same name
    and return as mv_turnleft_arrogant.root_clip, for the movement-set exporter."""
    import gs_set
    fr = G.frames(NAME) if fr is None else fr
    zero = np.zeros(len(fr)); cur = (zero, zero, gs_set.root_curve(NAME, fr, True)[2])
    return fr, gs_set.to_root(fr, cur), cur


G.BUILDERS[NAME] = build
CLIPS[NAME] = ([(f, None, None) for f in (0, 14, 24, 32, 40, 50, 60, 70, 80, N)], None)
LH[NAME] = []; REF[NAME] = 'Standing Turn Right 90'
ANCHORS[NAME] = [(0, 0), (12, 14), (38, 38), (52, 52), (80, 80), (98, N)]
NOTES[NAME] = ('deliberate: laid-back stance (torso pitch -2 vs ref 12, roll -6 sunk hip, yaw starts -24 vs ref chest -30); yaw ~5 f behind the ref chest, '
               'overshoot 1.2 vs 4; roll range 8.5 vs ref 4.4\n(weight transfer; at 4.4 the swinging leg sits 0.17 in the torso); R6 limit: the planted '
               'left sole turns 86 on the floor with the body (corners ~0.8; ref held, 23 on the ball); turns about the HRP; hand behind the head')
G.SOLE.add(NAME)
G.WEAPON_FN[NAME] = G.back_mount([(0, N)])


if __name__ == '__main__':
    # self-check: exact stance ends (world, and root-relative with the root on the HRP), the root turns exactly -90, the gates
    import gs_review as R
    import critic_tools as ct
    import slam2 as S
    import gs_set
    fr = G.frames(NAME); idle0 = G.frames('GS_Sheathed_LaidBack')[0]
    same = lambda A, B, Rm=np.eye(3): max(max(np.abs(Rm @ A[p][0] - B[p][0]).max(), np.abs(Rm @ A[p][1] - B[p][1]).max()) for p in A)
    assert same(idle0, fr[0]) < 1e-9 and same(idle0, fr[N], m1.Ry(TURN)) < 1e-9, 'stance ends'
    _, rf, cur = root_clip(fr); yaw = cur[2]
    assert abs(yaw[-1] - TURN) < 1e-9 and same(idle0, rf[0]) < 1e-9 and same(idle0, rf[N]) < 1e-9, 'root yaw / root-relative ends == stance'
    pop = np.linalg.norm(gs_set.to_root(fr, gs_set.root_curve(NAME, fr, True))[0]['Torso'][0] - idle0['Torso'][0])  # torso-rooted export
    m = ct.metrics(fr)[0]; cl = m['clipping']; so = R.sole(fr, facing=yaw)      # facing: the character's heading (root yaw)
    assert max(m['planted_slide'].values()) <= 0.25 and cl['legs_crossing'] <= 0.05 and so['ok'], (m['planted_slide'], cl, so)
    assert max(cl[k][0] for k in ('Left Arm', 'Right Arm', 'Left Leg', 'Right Leg')) <= 0.15, cl
    assert max(S.weapon_in_body(P, G.W) for P in fr) <= 0.05 and R.weapon_in_arms(fr, G.W)[0] <= 0.05 and R.sheath_in_body(fr, G.W)[0] <= 0.05
    assert max(v[0] for v in m['peak_deg_per_frame'].values()) <= 35 and max(v[0] for v in m['jerk'].values()) <= 15
    cs = {leg[0]: corner_slide(fr, leg) for leg in ('Left Leg', 'Right Leg')}
    assert cs['R'][0] <= 0.27, cs              # the planted_slide limit on the corners (v2, planted-sole easing: the heel pivot now
                                               # turns a flat sole, its toe corners sweep 0.26; v1 an edge 0.13); left: information only
    sp = np.linalg.norm(np.diff(np.array([ct.tip(P, 'Right Leg') for P in fr])[:, [0, 2]], axis=0), axis=1) * 60
    dec = float(np.diff(sp).min() * 60)        # studs/s^2
    assert sp.max() <= 4.5 and dec >= -40, (sp.max(), dec)   # no flick (was 9.5 studs/s, ref 3.5-3.8), no mid-air stop (was -95, ref -38)
    print(NAME, len(fr), 'f ok; slide', m['planted_slide'], 'corners', cs, 'legs_crossing', cl['legs_crossing'],
          'R swing peak %.2f studs/s, decel %.0f' % (sp.max(), dec),
          'sole (facing = root yaw):', {k[0]: (v['tilt_max'], v['lean_max'], v['top_slide']) for k, v in so.items() if k != 'ok'},
          '| gs_set torso-rooted export would pop %.3f (use root_clip)' % pop)
