"""GS_RunBack + GS_StrafeRight: R6 counterparts of the Mixamo 'Great Sword Run' (runs BACKWARD in the guard) and 'Great Sword
Strafe' (side-steps right in the guard). Both loops are in place, last frame == first frame (the references loop the same way:
Run f43 == f0, Strafe f69 == f0).

Blocked by eye (U26): every control is keyed at the reference's beats (feet at contact / passing / lift / high / max reach,
torso at its turn extremes, blade at its extremes) with numbers informed by the measurements; a periodic PCHIP (no
overshoot) runs between the keys. The torso numbers are the reference's whole trunk (Hips -> Neck, shoulders + hips): it
matches what the set already uses (Idle trunk -10/20/0 -> GUARD -8/18/-2, v2 -8/5/-2 upright (U32); Run2 -46/28/17 -> GS_Run
-45/26/22). v2 (2026-10-05): the strafe stands up with the guard (pitch 5); the run back keeps a run's lean, 6 less (20; user
rating on v1: "angle is slightly too forward").

    python critic/gs_review.py gs_loco GS_RunBack ../gs        (PYTHONPATH=gen:ref:critic)
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

import m1
from gsword import *          # noqa: F401,F403  (pose, aim, BUILDERS, CLIPS, LH, REF, LOOPS, NOTES, unwrap_keys ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G

LAG = {'H': 2, 'Tch': {2: 4}}           # the set's lag: head 2 f late, roll 4 f late


def lp(keys, n):
    """periodic PCHIP: (frame, value or list) keys on a loop of n frames -> n + 1 rows (row n == row 0)"""
    keys = sorted(keys, key=lambda k: k[0] % n)
    xs = np.array([k[0] % n for k in keys], float); ys = np.array([np.atleast_1d(k[1]) for k in keys], float)
    X = np.concatenate([xs - n, xs, xs + n]); Y = np.vstack([ys, ys, ys])
    out = PchipInterpolator(X, Y, axis=0)(np.arange(n + 1))
    out[n] = out[0]
    return out


def _guard_look():
    RH = G._RT(GUARD['T']) @ m1.Ry(GUARD['H'][0]) @ m1.Rx(GUARD['H'][1]); d = RH @ np.array([0, 0, -1.0])
    return float(np.degrees(np.arcsin(d[1]))), float(np.degrees(np.arctan2(-d[0], -d[2])))


GUARD_LOOK = _guard_look()             # where the GUARD head looks (elev, az): v2 (-2.7, -0.1), v1 (-3.6, -0.7)


def face(T, elev=GUARD_LOOK[0], az=GUARD_LOOK[1]):
    """head [yaw, pitch] relative to torso T that faces world (elev, az): the reference head looks straight ahead all cycle;
    the default is exactly where the GUARD head looks, so the loops and the guard never nod against each other"""
    RT = m1.Ry(T[0]) @ m1.Rx(-T[1]) @ m1.Rz(T[2])
    d = RT.T @ G.blade_vec(elev, az)
    return [float(np.degrees(np.arctan2(-d[0], -d[2]))), float(np.degrees(np.arcsin(np.clip(d[1], -1, 1))))]


def build_loop(n, T, LF, RF, arm_keys, det, head=GUARD_LOOK):
    """per-frame poses from per-control key curves. T: (n+1, 6) torso rows; LF/RF: (n+1, 4); arm_keys: [(f, elev, az,
    (swing, inward))] solved with aim() in the torso that frame will have (roll lagged like m1 does)"""
    lagT = lambda f: [T[f][0], T[f][1], T[(f - LAG['Tch'][2]) % n][2], T[f][3], T[f][4], T[f][5]]
    ak = []
    for f, el, az, arm in arm_keys:
        p = pose(T=lagT(f), H=[0, 0], RA=[arm[0], arm[1], 0, *det], LF=list(LF[f]), RF=list(RF[f]))
        ak.append((f, aim(p, el, az, tag=f'{f}'), 'lin'))
    seam = {g: list(v) for g, v in ak[0][1].items()}
    unwrap_keys(ak + [(n, seam, 'lin')])
    assert all(abs(seam[g][i] - ak[0][1][g][i]) < 1e-9 for g in ('RA', 'LA') for i in (0, 2)), 'arm winds 360 over the loop'
    RA = lp([(f, p['RA']) for f, p, _ in ak], n); LA = lp([(f, p['LA']) for f, p, _ in ak], n)
    keys = m1.Loop()
    for f in range(n + 1):
        Tf = list(T[f])
        Hf = face(lagT((f + LAG['H']) % n), *head)        # m1 plays H 2 f late: solve it 2 f ahead so the face stays on target
        keys.append((f, dict(T=Tf, H=Hf, RA=list(RA[f]), LA=list(LA[f]), LF=list(LF[f]), RF=list(RF[f])), 'lin'))
    keys[n] = (n, keys[0][1], 'lin')
    return keys


def register(name, fn, beats, n, ref, note):
    def builder():
        m1._PCH.clear()
        return m1.build(fn(), LAG)
    BUILDERS[name] = builder                          # same dict as G.BUILDERS (star import)
    CLIPS[name] = ([(f, None, None) for f in sorted(set(beats))] + [(n, None, None)], None)
    LH[name] = [(0, n)]; REF[name] = ref; LOOPS.add(name); NOTES[name] = note


# ------------------------------------------------------------------ GS_RunBack
RB_N = 43            # ref 'Great Sword Run': 44 f, f43 == f0
RB_DET = tuple(GUARD['RA'][3:])   # arm detach = the guard's (hands up/forward: the left hand on the hilt clears the lead thigh)
RB_V = 0.1           # studs / frame the planted foot slides forward = the ref's travel (4.3 studs back per 43 f, 6 studs/s)


def runback_keys():
    """Ref: faces forward in the guard while running backward. Right foot down f36 -> f5, left f14 -> f27, flight between.
    Trunk yaw -14..-30 (one twist: most turned right f10 as the left foot reaches back, least f31), pitch 23-33, roll 3-13,
    hips +-0.05 (two humps). Blade 30-44 up, az -42..-53 (highest and most right f17). R6: yaw -21.5 +-9.5 (twist kept),
    pitch 20 +-2 (v2, user rating: "slightly too forward"; v1 26, U12 / U21), roll 6 +-3 (U21, as the graph measures it), height +-0.045; feet keyed at the beats, planted
    feet slide forward at the ref's travel speed; swing feet low (a rigid leg keeps its 2 studs to the socket: lower than the
    ref's bent-knee 0.45)."""
    n = RB_N
    yaw = lp([(10, -31.0), (31, -12.0)], n)
    pitch = lp([(6, 18.2), (18, 22.0), (30, 19.0), (42, 21.4)], n)   # v2 (user rating: "angle is slightly too forward"): 20 +-2 (v1 26)
    roll = lp([(8, 7.9), (30, 2.6)], n)                  # keyed 4 f early: m1 plays roll 4 f late -> peaks f12 / f34 like the ref
    y = lp([(5, 0.0), (13, 0.03), (21, -0.06), (31, 0.02)], n)     # v2: the f5 dip shallower (-0.04): the upright torso took the
                                                                  # rising left leg top 0.18 deep at f1-3
    T = np.column_stack([yaw, pitch, roll, np.zeros(n + 1), y, np.zeros(n + 1)])
    v, sx, ry, ly = RB_V, 0.8, -20, -16                 # feet 1.6 apart, leg yaws close: the tops pass clean (-10/-25 crossed 0.13)
    # right foot: contact f36 (z 1.25, behind), planted to f5, lift f6 (keeps the stance speed into the air), still forward
    # f12, passing f19 (low: rigid leg under the hip), high f25, max back f30, comes in at the stance speed
    rz = lambda f: 1.25 - v * ((f - 36) % n)
    RF = lp([(36, [sx, 0, rz(36), ry]), (40, [sx, 0, rz(40), ry]), (0, [sx, 0, rz(43), ry]), (5, [sx, 0, rz(48), ry]),
             (8, [sx, 0.09, -0.15, ry]), (12, [sx, 0.22, -0.24, ry]), (19, [sx - 0.02, 0.10, 0.57, ry]), (25, [sx - 0.02, 0.45, 1.65, ry]),
             (30, [sx, 0.75, 2.0, ry]), (33, [sx, 0.25, 1.6, ry])], n)
    # left foot: contact f14 (z 0.6), planted to f27, lift f28, still forward f31, passing f42, high f5, max back f8
    lz = lambda f: 0.6 - v * ((f - 14) % n)
    LF = lp([(14, [-sx, 0, lz(14), ly]), (18, [-sx, 0, lz(18), ly]), (23, [-sx, 0, lz(23), ly]), (27, [-sx, 0, lz(27), ly]),
             (29, [-sx, 0.08, -0.85, ly]), (31, [-sx, 0.15, -0.89, ly]), (42, [-sx + 0.02, 0.09, 0.24, ly]), (5, [-sx + 0.02, 0.35, 1.2, ly]),
             (8, [-sx, 0.6, 1.5, ly]), (11, [-sx, 0.25, 0.95, ly])], n)
    arms = [(0, 35.9, -43.7, (70, 28)), (8, 37.6, -46.2, (56, 27)), (17, 44.3, -52.7, (69, 24)), (25, 35.9, -46.7, (65, 18)), (33, 30.5, -41.9, (59, 17))]
    return build_loop(n, T, LF, RF, arms, RB_DET)


register('GS_RunBack', runback_keys, [0, 5, 8, 12, 14, 19, 25, 27, 30, 36], RB_N, 'Great Sword Run',
         'in place; trunk yaw -21.5+-9.5, pitch 20+-2 (v2, user: "slightly too forward"; ref chest 29-39), roll 6+-3 (ref -2..15, U21); swing feet lower (rigid legs)')


# ------------------------------------------------------------------ GS_StrafeRight
SR_N = 69            # ref 'Great Sword Strafe': 70 f, f69 == f0
SR_DET = (0.60, 0.05, -0.75)      # ~the guard's detach (v2: 0.1 up / 0.6 fwd) + 0.15 forward: the arm hangs lower here (see the arm keys); clears the lead thigh
SR = dict(v=0.027, xl=-0.58, xr=-0.18, zl=-0.90, zr=0.65, ly=-28, ry=-32, y=0.02)    # v2: hips 0.04 up (upright torso: sockets 0.05 lower)
# The ref is a crossover (grapevine): the left foot swings across IN FRONT of the right one and lands 1.6 to its right,
# then the right foot uncrosses behind. R6's hips are 1 stud wide: crossed legs went 0.28-0.38 into each other at a
# guard-like fore-aft split and still 0.10 at a 2.2-stud lunge, so the R6 counterpart closes the left foot in front of the
# right one (0.4 apart, 1.55 split) and steps the right foot out. Same beats; the planted feet slide at v (the ref's 0.048
# would need a 4-stud stance), i.e. 1.9 studs per cycle vs the ref's 3.3: play it ~1.75x faster for the same strafe speed.


def strafe_keys():
    """Ref: side-steps right in the guard. Both feet down f0-f5; the left foot swings f6-f41 (lands f42), the right foot is
    down f68-f37 and swings f38-f67 (passes under the hip mid-swing, lowest there). Trunk yaw -23..-31 (most turned f33),
    pitch 20-22, roll -2..-15 (leans into the step-out, f61), hips +-0.02. Blade fixed at 32 up, az -26..-31 (f29).
    R6: yaw -27 +-4, pitch 5 +-1 (v2, user: the guard moving sideways stands up like the guard; v1 18.6), roll -5 +-2.4
    (U21), height +0.02 in the left swing."""
    n, k = SR_N, SR
    yaw = lp([(33, -31.0), (48, -28.2), (66, -23.0)], n)
    pitch = lp([(9, 4.2), (27, 6.0), (42, 4.2), (60, 5.6)], n)
    roll = lp([(6, -2.5), (24, -4.5), (35, -2.5), (57, -7.0)], n)         # 4 f early (m1 roll lag): ref -2 f10, -7 f28, -2 f39, -15 f61
    y = lp([(0, k['y']), (22, k['y'] + 0.02), (45, k['y']), (56, k['y'] + 0.05)], n)    # v2: up over each swing (the foot passes under the hip)
    T = np.column_stack([yaw, pitch, roll, np.zeros(n + 1), y, np.zeros(n + 1)])
    v = k['v']
    # right foot: down f68 at xr + 38v, slides left to xr at f37; swing f38-f67: rises, lowest under the hip, out past the
    # landing spot (ref f62-63) and comes in onto it at the stance speed
    xr0, xr = k['xr'] + 38 * v, k['xr']; zr, ry = k['zr'], k['ry']
    rx = lambda f: xr0 - v * ((f - 68) % n)
    RF = lp([(68, [xr0, 0, zr, ry]), (10, [rx(10), 0, zr, ry]), (25, [rx(25), 0, zr, ry]), (37, [xr, 0, zr, ry]),
             (41, [xr + 0.06, 0.08, zr + 0.10, ry]), (46, [xr + 0.32, 0.07, zr + 0.26, ry]), (53, [xr + 0.62, 0.05, zr + 0.36, ry]),
             (59, [xr0 + 0.08, 0.13, zr + 0.14, ry]), (63, [xr0 + 0.10, 0.12, zr + 0.04, ry]), (66, [xr0 + 0.05, 0.05, zr, ry])], n)
    # left foot: down f42 at xl, slides left to xl - 32v at f5; swing f6-f41: low (ref 0.22-0.26), toward the right foot,
    # out to xl + 0.12 at f31 (ref max f30) and in onto the spot at the stance speed
    xl0, xl1 = k['xl'], k['xl'] - 32 * v; zl, ly = k['zl'], k['ly']
    lx = lambda f: xl0 - v * ((f - 42) % n)
    LF = lp([(42, [xl0, 0, zl, ly]), (55, [lx(55), 0, zl, ly]), (0, [lx(69), 0, zl, ly]), (5, [xl1, 0, zl, ly]),
             (9, [xl1 + 0.05, 0.10, zl + 0.03, ly]), (15, [xl1 + 0.28, 0.18, zl + 0.07, ly]), (24, [xl0 - 0.20, 0.21, zl + 0.08, ly]),
             (31, [xl0 + 0.12, 0.20, zl + 0.04, ly]), (37, [xl0 + 0.10, 0.10, zl, ly]), (40, [xl0 + 0.05, 0.03, zl, ly])], n)
    # fixed grip, no wrist: with the blade along the torso's facing the arm can only hang lower than in the guard (swing ~37 vs
    # 53), so the arm detaches 0.2 further forward than the guard's (U6, 0.93 total) to keep the hands ahead of the lead thigh
    arms = [(0, 32.4, -25.9, (38, 34)), (29, 32.4, -31.0, (37, 35)), (51, 32.5, -28.5, (37, 35))]
    return build_loop(n, T, LF, RF, arms, SR_DET)


register('GS_StrafeRight', strafe_keys, [0, 6, 15, 24, 31, 37, 42, 46, 53, 59, 68], SR_N, 'Great Sword Strafe',
         'in place; R6 step-close, not the ref crossover (legs would intersect); stride 1.86/cycle (ref 3.3); pitch 5 (v2, user: upright guard); roll -5+-2.4 (ref -8..-23, U21)')


if __name__ == '__main__':
    import slam2 as S
    for nm in ('GS_RunBack', 'GS_StrafeRight'):
        rep = {}; fr = frames(nm, rep)
        same = max(float(np.abs(fr[0][p][0] - fr[-1][p][0]).max()) for p in fr[0])
        assert same < 1e-6, (nm, same)                       # loop seam: last frame == first
        print(nm, len(fr), 'f; seam %.1e; weapon in body %.2f; left detach %.2f' % (same, max(S.weapon_in_body(P, W) for P in fr), max(rep['left_detach'])))
    for row in AIM_LOG: print('  aim', row)
