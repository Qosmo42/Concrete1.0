"""GS_Turn180 / GS_RiseFromCrouch: R6 counterparts of the Mixamo 'Great Sword 180 Turn' (34 f) and 'Great Sword Crouching'
(43 f). Blocked by eye from the reference sheets (U26): the reference sets the timing (keys at its beats, 1:1) and informs
the numbers (turn, lean, dip, travel, where the blade points, foot contacts). Both one-shots are authored in world space with
their travel and turn kept (a root-motion function moves the character in game).

    python critic/gs_review.py gs_turns GS_Turn180 ../gs        (PYTHONPATH=gen:ref:critic)
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

import m1
import slam2 as S
from gsword import *          # noqa: F401,F403  (pose, aim, add, unwrap_keys, frames, registries ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G

_ = None
NOLAG = {}                    # the overlap is keyed (head offsets); no channel lag, so the end pose is exact


def socket(T, s):
    """world hip socket (top centre of the leg block at rest) for torso group T; s = -1 left, +1 right"""
    RT = m1.Ry(T[0]) @ m1.Rx(-T[1]) @ m1.Rz(T[2])
    return np.array([T[3], 3 + T[4], T[5]]) + RT @ np.array([s * 0.5, -1.0, 0])


def hang(T, g, back, out, yaw):
    """world foot target for an airborne leg hung from its socket: 2 studs (the block's length, so its top sits on the
    socket) along a direction swung `back` deg from straight down (+ = behind, in the torso's heading) and `out` deg
    sideways (+ = away from the centre line); leg yaw relative to the torso's"""
    s = -1 if g == 'LF' else 1
    b, o = np.radians(back), np.radians(out)
    p = socket(T, s) + 2.0 * (m1.Ry(T[0]) @ np.array([s * np.cos(b) * np.sin(o), -np.cos(b) * np.cos(o), np.sin(b)]))
    return [float(p[0]), float(p[1]), float(p[2]), T[0] + yaw]


def aligned(T, g, foot, pref):
    """leg yaw nearest `pref` (mod 90: the block is square) that squares the block's faces with its tilt: a tilted R6
    leg then drops its lowest corner 0.5 sin(tilt) below its bottom instead of up to 0.71 sin(tilt) (less lift into the
    torso when planted, more floor clearance in the air)"""
    up = socket(T, -1 if g == 'LF' else 1) - np.array(foot[:3], float)
    if np.hypot(up[0], up[2]) < 1e-3: return pref
    a = float(np.degrees(np.arctan2(up[0], up[2])))
    return pref + ((a - pref + 45) % 90 - 45)


def bake(K, tracks):
    """per-frame keys: every group resampled from the body keys K (PCHIP with m1's flat ends, so the body is unchanged),
    each foot from its own knots (frame, kind, value): 'w' world [x, y, z, yaw] (contacts), 'l' torso-local (body()),
    'h' hung from the socket (hang(): back, out, yaw). Knots are placed at their frame's torso, then PCHIP in world: a
    planted foot between equal knots stays put, airborne knots 2-3 f apart follow the turning body closely. Lower-case
    kinds square the leg yaw with its tilt (aligned()); upper-case keep the yaw given. Foot tracks get the body's flat
    lead-in/out (end knots repeated 6 f outside), so the feet start and stop at rest too (critic c4: f0 pop, f33 stop)."""
    K = [(f, p) for f, p, *_ in K]; fn = S.resample(K); n = K[-1][0]
    Tat = lambda f: [float(v) for v in fn['T'](f)]
    put = {'w': lambda T, g, v: list(v), 'l': lambda T, g, v: body(T, v), 'h': lambda T, g, v: hang(T, g, *v)}
    feet = {}
    for g, kn in tracks.items():
        xs, vs = [f for f, _, _ in kn], []
        for i, (f, kd, v) in enumerate(kn):
            T = Tat(f); q = put[kd.lower()](T, g, v)
            if kd.islower(): q[3] = aligned(T, g, q, q[3])
            vs.append(q)
        vs = np.array(vs, float)
        feet[g] = (xs[0], xs[-1], PchipInterpolator(np.r_[xs[0] - 6, xs, xs[-1] + 6], np.vstack([vs[:1], vs, vs[-1:]]), axis=0))
    out = []
    for f in range(n + 1):
        q = {g: [float(x) for x in fn[g](f)] for g in fn}
        for g, (a, b, P) in feet.items(): q[g] = [float(x) for x in P(min(max(f, a), b))]
        out.append((f, q, 'lin'))
    return out


def turned(p, ang, dx=0.0, dz=0.0):
    """the same pose turned `ang` deg about the torso's vertical axis, then moved (dx, dz): torso yaw/offset and both feet
    (targets + yaw). Arms and head are torso-relative, so the blade turns with it (aim() is equivariant)."""
    q = {k: list(v) for k, v in p.items()}
    R = m1.Ry(ang); T = q['T']
    x, _, z = R @ np.array([T[3], 0.0, T[5]])
    q['T'] = [T[0] + ang, T[1], T[2], x + dx, T[4], z + dz]
    for g in ('LF', 'RF'):
        fx, fy, fz = R @ np.array(q[g][:3], float) - R @ np.array([T[3], 0.0, T[5]]) + np.array([x + dx, 0.0, z + dz])
        q[g] = [float(fx), q[g][1], float(fz), q[g][3] + ang]
    return q


# ------------------------------------------------------------------ GS_Turn180
# Ref 'Great Sword 180 Turn' (34 f, 60 fps). Chest yaw -23 -> -205.5 (turn 182.5 to its right, fastest f8-f18 ~10 deg/f),
# hips -19 -> -201; chest pitch 37 -> 6 (f7) -> 43 (f20) -> 37; roll 7 -> -32 (f12) -> 7 (banks into the pivot); hips dip
# 0.51 (f12-14); hips travel forward 1.70 (f17) then back to 0.53. Feet: the ref starts feet together (left on its toes);
# the left foot lunges 2.5 forward (lands f9-11), the body pivots on it (f11-24) with the right foot tucked under the hips
# (off the floor f7-27), the right foot plants (f25-28) and the left foot drags back beside it (f25-33). Blade: two-handed
# all through; elevation 46 -> 63 (f2) -> 28 (f11) -> 64 (f20) -> 46, swinging out to the right of the chest (az rel -29 ->
# -96 at f6-12 -> -51 at f24) and round with the turn. The ref is cut mid-motion at both ends (blade swinging 20 deg/f at
# f0, yaw still turning 3.6 deg/f at f33): ours starts and ends at rest on the guard.
TURN = -182.5                 # ref chest -23 -> -205.5 (hips 182, blade 182.7)
TRAVEL = (0.0, -0.53)         # ref hips travel at f33 (studs, x right / z back): 0.53 forward


def body(T, loc):
    """world foot target [x, y, z, yaw] from a torso-local one (x right / z back in the torso's heading, about the torso
    centre; y = height above the floor; yaw relative to the torso's): a tucked foot that rides with the body"""
    x, _, z = m1.Ry(T[0]) @ np.array([loc[0], 0.0, loc[2]])
    return [T[3] + x, loc[1], T[5] + z, T[0] + loc[3]]


def turn_clip():
    """body keys at the ref's beats (1:1) + foot tracks with their own contact timing (baked per frame). R6: torso yaw =
    ref chest + 15 (starts on the guard's -8); pitch changes half as much as the chest (the one block can't fold, U12:
    the ref's upright f7 / hunched f20 became 3 / 21 around v1's guard 18; v2 (U32): 0 / 9 around the upright guard's 5, the
    steps off / onto its narrower spots lifted clear by gsword.lift_keys); roll 3/4 of the chest's (the bank into the
    pivot -30, ref -32). Travel = ref up to f11, the peak held short (1.45 vs 1.70), the dip 0.37 (ref 0.51) and the body
    shifted 0.3 over the pivot foot f17-26, all so the rigid legs stay out of the torso; the body is back at guard height
    by f23 for the right foot to land. Feet: the right foot pushes off (planted f0-4), is carried out to the side while
    the body spins (hung from its socket, it clears the floor), comes down onto its spot from above and touches f26 (the
    ref plants f25), pivoting there to f37 as the new back foot; the left foot lunges across into the turn (touches f9, planted f11), pivots
    there to f23 (yaw turning with the body), then steps through, out past the hip (R6 legs can't pass under a
    2-stud-high hip), and comes down onto the guard spot f33-35. The ref is cut mid-turn at f33: ours settles on the
    guard f33-38 (39 frames; ANCHORS keep the ref's time 1:1)."""
    g0 = aim(pose(), *GUARD_AIM, tag='t0')
    end = turned(g0, TURN, *TRAVEL)
    LFe, RFe = end['LF'], end['RF']
    PL = [1.3, 0, -2.6]                                        # the lunge spot: across into the turn, ~1.7 left of the hips f11-20
    k = lambda T, H, RA, el, az, tag: aim(pose(T=T, H=H, RA=RA), el, az, tag=tag)
    K = [(0, g0),
         (4, k([-25, 2, -4, 0, -0.05, -0.41], [12, -0.6], [75, 28], 45, -66, 't4')),
         (8, k([-56, 0, -23, 0, -0.26, -0.85], [19, 1], [91, 14], 34, -138, 't8')),
         (11, k([-77, 1.5, -30, 0, -0.38, -1.21], [13, 0.9], [93, 10], 26, -168, 't11')),     # v2: the blade starts 28 further left (guard B)
         (14, k([-104, 5, -30, 0, -0.43, -1.38], [10, 0.2], [95, 15], 32, -193, 't14')),
         (17, k([-136, 8, -20, 0.12, -0.31, -1.45], [13.5, 0.2], [91, 22], 52, -209, 't17')),
         (20, k([-150, 9, -14, 0.25, -0.15, -1.42], [8, 0.3], [92, 26], 60, -216, 't20')),
         (23, k([-158.5, 8.5, -12, 0.30, -0.03, -1.30], [1, 0.8], [85, 28], 57, -212, 't23')),
         (26, k([-169, 7.5, -8, 0.22, -0.035, -1.14], [-1.5, 1.3], [82, 27], 54, -214, 't26')),
         (29, k([-176.6, 6, -6.6, 0.10, -0.05, -0.92], [-1.5, 1.2], [75, 25], 45, -208.6, 't29')),
         (31, k([-183, 5.8, -4, 0.04, -0.05, -0.74], [2, 1.7], [64, 27], 37, -199, 't31')),
         (38, end)]
    tracks = {
        'LF': [(0, 'W', GUARD['LF']), (2, 'W', [-0.58, 0.17, -0.88, -27]), (4, 'W', [-0.2, 0.55, -1.6, -36]),
               (6, 'W', [0.6, 0.65, -2.15, -42]), (8, 'W', [PL[0] - 0.03, 0.6, PL[2] + 0.03, -48]), (11, 'w', PL + [-62]),
               (17, 'W', PL + [-108]), (23, 'W', PL + [-150]), (24, 'W', [PL[0] + 0.02, 0.24, PL[2] + 0.04, -153]),
               (26, 'L', [-1.6, 0.5, 0.4, 4]), (28, 'L', [-1.75, 0.5, -0.15, 2]), (31, 'L', [-1.0, 0.6, -0.8, -3]),
               (33, 'W', [LFe[0], 0.42, LFe[2], LFe[3]]), (35, 'W', LFe), (38, 'W', LFe)],
        'RF': [(0, 'W', GUARD['RF']), (4, 'W', GUARD['RF'][:3] + [-36]),
               (6, 'W', [GUARD['RF'][0] + 0.06, 0.24, GUARD['RF'][2] + 0.07, -50]), (8, 'H', (15, 55, -2)),   # v2: lifts off the narrower spot (no scrub)
               (11, 'h', (12, 62, 0)), (14, 'h', (12, 62, 0)), (17, 'h', (14, 56, 0)), (20, 'h', (10, 50, 0)), (23, 'h', (5, 32, 0)),
               (24, 'W', [RFe[0] - 0.2, 0.18, RFe[2] - 0.03, -171]), (25, 'W', [RFe[0] - 0.05, 0.05, RFe[2], -172]),
               (26, 'W', RFe[:3] + [-173]), (31, 'W', RFe[:3] + [-200]), (38, 'W', RFe)]}
    return unwrap_keys([(f, p, 'lin') for f, p in K]), tracks


TURN_K, TURN_TRACKS = turn_clip()


def turn_frames():
    k = lift_keys(bake(TURN_K, TURN_TRACKS), ends=3)   # v2: the steps off / onto the narrower guard spots (rigid legs)
    m1._PCH.clear()
    return m1.build(k, NOLAG)


BUILDERS['GS_Turn180'] = turn_frames
CLIPS['GS_Turn180'] = ([(f, None, None) for f, *_ in TURN_K], None)
LH['GS_Turn180'] = [(0, 38)]; REF['GS_Turn180'] = 'Great Sword 180 Turn'
ANCHORS['GS_Turn180'] = [(0, 0), (33, 33)]       # ref time 1:1; f33-38 = our settle on the guard (the ref is cut mid-turn)
NOTES['GS_Turn180'] = ('deliberate: starts/ends on the set guard (v2, user: upright, torso 5; pitch 0-9 vs the ref 6-43: stances stand straight); dip 0.37 vs 0.51 and '
                      'travel peak 1.45 vs 1.70 (rigid R6 pivot leg); hands at chest f6-24 (fixed grip: ref blade 122-140 deg from the arm, ours 100); '
                      'f33-38 settle on the guard (ref cut mid-turn)')


# ------------------------------------------------------------------ GS_RiseFromCrouch
# Ref 'Great Sword Crouching' (43 f). Starts in a deep squat (hips 1.10 below standing; left foot 1.45 ahead, right foot under
# the right hip with the knee out), chest -72 / hips -57, sword held vertical in front (elev 75 tilted left -> 88 at f4);
# rises f4-f32 (hips +1.0, fastest f8-f20) while turning to -12 (fastest f8-f16) and stepping the right foot forward-right
# (off the floor f20-35); the blade tilts forward-right and comes down to the guard (az -61 f6-f16 -> -36, elev 43 at f20,
# 24 at f36). It ends on the Idle's guard rotated 7.7 deg right in the ref's world (same pitch/roll/hands), so ours = the
# set's mapping (torso = chest + 27% toward the hips) + 7 deg. Left foot planted throughout. Head keeps looking ahead.


def rise_clip():
    """R6: a rigid leg standing on its block corner tops out at 2cos(t) + 0.5sin(t) above the floor, so with the left foot
    planted on its guard spot the crouch is 0.56 deep (ref 1.10) with the legs splayed wide, and the torso starts 1.45
    behind its end spot (ref 0.73): the travel forward lags the rise until the hips are up (the left leg's limit), then
    catches up by f28; the hips are up by f32, 0.04 over the guard, settling by f42 (the stepping leg then clears the floor).
    Right foot: splayed out to the right (2.4 from its hip), lifts straight up f20-21, swings forward hung from its hip, is
    set down from above (f31-33) and lands on the guard spot f35 (the ref lands f35). Arms: detach raised and forward at the start
    (the hands hold the sword up in front of the face, clear of the head), 0.1 above the guard's while rising (the left
    arm clears the forward-raked left thigh), on the guard at f42. Head: ~10 deg down in the crouch easing to the guard's
    ~4 (= the ref's head pitch + 3, the set's offset)."""
    g0 = aim(pose(), *GUARD_AIM, tag='r42')
    k = lambda T, H, RA, el, az, tag: aim(pose(T=T, H=H, RA=RA), el, az, tag=tag)
    K = [(0, k([-61, 15, 12.7, -0.45, -0.62, 1.45], [60, 8.2], [85, 20, _, 0.6, 0.0, -0.6], 75, 102, 'r0')),
         (4, k([-61.3, 15.4, 11.5, -0.45, -0.60, 1.43], [61, 8.6], [86, 18, _, 0.6, 0.0, -0.6], 88, 71, 'r4')),
         (10, k([-51.6, 16.6, 8.2, -0.44, -0.48, 1.34], [52, 8.3], [84, 14, _, 0.6, -0.06, -0.5], 70, -61, 'r10')),
         (16, k([-30, 15.8, 5.8, -0.28, -0.34, 1.06], [30, 7.7], [76, 14, _, 0.6, -0.1, -0.5], 53, -57, 'r16')),
         (20, k([-19.4, 16.1, 5.6, -0.20, -0.27, 0.82], [19, 8.7], [70, 15, _, 0.6, -0.1, -0.5], 46, -53, 'r20')),
         (24, k([-15, 13, 4.9, -0.18, -0.21, 0.56], [14, 6.7], [64, 18, _, 0.6, 0.0, -0.55], 40, -42, 'r24')),
         (28, k([-13.9, 10, 3, -0.17, -0.08, 0.32], [12, 4.7], [60, 20, _, 0.6, 0.03, -0.57], 37, -30, 'r28')),
         (32, k([-12.8, 7.5, 1.0, -0.15, -0.02, 0.17], [11, 2.9], [57, 22, _, 0.6, 0.06, -0.58], 36, -20, 'r32')),
         (36, k([-11, 5.8, -0.3, -0.08, -0.03, 0.06], [10, 1.5], [55, 25, _, 0.6, 0.09, -0.6], 35, -12, 'r36')),   # v2: arms rise to the guard's
         (42, g0)]
    RF0, RFe = [1.95, 0, 1.8, -58], GUARD['RF']
    tracks = {
        'LF': [(0, 'w', GUARD['LF']), (16, 'w', GUARD['LF']), (42, 'W', GUARD['LF'])],
        'RF': [(0, 'W', RF0), (19, 'W', RF0[:3] + [-24]), (21, 'W', [RF0[0], 0.55, RF0[2], -26]), (23, 'h', (8, 46, 0)),
               (27, 'h', (5, 41, 0)), (31, 'W', [0.95, 0.35, 0.55, -24]), (33, 'W', [0.72, 0.15, 0.42, -22]),
               (35, 'W', RFe[:3] + [RFe[3] - 1]), (42, 'W', RFe)]}
    return unwrap_keys([(f, p, 'lin') for f, p in K]), tracks


RISE_K, RISE_TRACKS = rise_clip()


def rise_frames():
    k = lift_keys(bake(RISE_K, RISE_TRACKS), start=False)          # the crouch isn't a stance: it may rise too
    m1._PCH.clear()
    return m1.build(k, NOLAG)


BUILDERS['GS_RiseFromCrouch'] = rise_frames
CLIPS['GS_RiseFromCrouch'] = ([(f, None, None) for f, *_ in RISE_K], None)
LH['GS_RiseFromCrouch'] = [(0, 42)]; REF['GS_RiseFromCrouch'] = 'Great Sword Crouching'
NOTES['GS_RiseFromCrouch'] = ('deliberate: crouch 0.56 deep vs 1.10 and travel 1.45 vs 0.73 (rigid R6 legs, left foot planted on its guard spot); '
                              'ends on the set guard (v2, user: upright, torso 5 vs 24; blade 35 up / 8 right); yaw = chest + 27% toward hips (set mapping)')


if __name__ == '__main__':
    # self-check: the clips start / end exactly on the set's guard (the turn's end = that guard turned and moved)
    g = aim(pose(), *GUARD_AIM)
    e = turned(g, TURN, *TRAVEL)
    assert np.allclose(e['RA'], g['RA']) and abs(e['T'][0] - (-8 + TURN)) < 1e-9
    # the turned guard holds the blade at the guard's elevation, azimuth turned with the body
    assert abs(np.degrees(np.arccos(np.clip(weapon_dir(e['T'], e['RA']) @ blade_vec(GUARD_AIM[0], GUARD_AIM[1] + TURN), -1, 1)))) < 0.05
    idle, turn, rise = frames('GS_Idle')[0], frames('GS_Turn180'), frames('GS_RiseFromCrouch')
    R = m1.Ry(TURN); c0 = idle['Torso'][0]; t = np.array([TRAVEL[0], 0, TRAVEL[1]]) + c0 - R @ c0
    same = lambda A, B, R=np.eye(3), t=np.zeros(3): all(np.allclose(R @ A[k][0] + t, B[k][0], atol=1e-3) and
                                                        np.allclose(R @ A[k][1], B[k][1], atol=1e-3) for k in A)
    assert same(idle, turn[0]) and same(idle, rise[-1]) and same(idle, turn[-1], R, t)
    for nm in ('GS_Turn180', 'GS_RiseFromCrouch'):
        rep = {}; fr = frames(nm, rep)
        print(nm, len(fr), 'f  weapon in body %.2f' % max(S.weapon_in_body(P, W) for P in fr), ' left detach %.2f' % max(rep['left_detach']))
