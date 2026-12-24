"""GS_Draw_Disciplined: the disciplined soldier draws the greatsword off his back into his guard (movement + hits set).
Reference: MixamoRef 'Unarmed Equip Over Shoulder' (101 f, 60 fps).

    python3 critic/gs_review.py mv_draw_disciplined GS_Draw_Disciplined ../mv        (PYTHONPATH=gen:ref:critic)
    python3 gen/mv_draw_disciplined.py                                               (self-check)

What the reference is: an unarmed back draw. The right arm swings forward-out and up (f0-36), the hand goes over the right
shoulder behind the head (f36-45) and holds there (f45-57: the grab) while the chest turns right (to -40), leans back 6
and rolls 7 toward the reach; then the hand comes forward over the shoulder and down to a low one-handed ready at the right
side (f57-93) as the chest pitches forward to +12, the hips sink 0.29 and travel back 0.47 (the right foot shuffles back,
lift 0.08, f51-69); settle f93-100. The left arm drifts out to the side for balance.

R6, blocked by eye at those beats (U26: nothing driven from the Mixamo joints), 97 f:
- f0 = GS_Sheathed_Disciplined key 0, f96 = GS_Idle_Disciplined key 0 (both exact; held f91-96 so the lagged head and
  roll land on it).
- Reach f0-40: the sheathed idle's hilt check (forward and out, up, over), one deceleration onto the handle (round 2: the
  approach key made a stop-start); the shoulders turn 18 into it and 20 by the pull (round 2: 9 read as an arm on a still
  block), lean back 5, roll +6; the head stays level and nearly faces front (it counters 85% of the turn: a full counter put
  its back corner into the sheathed crossguard); the left hand comes forward and waits in front of the left hip, clear of the belly.
- Grab f40-44: the fist closes on the sheathed handle near the pommel with the in-hand blade lying along the sheath
  (hold_arm: same silhouette as before, twist chosen so the Tool grip's blade IS the sheath line; round 2: the old hold's
  in-hand blade was 87 deg off it, so the weld tween swung the sword by itself at 46-58 deg/f). Round 3 (mount v4, gate
  now models the crossguard and the r 0.15 lower handle): the handle crosses the hand 0.9 down the arm, not at its
  0.8 edge, so it stays inside the hand while the hand closes on it and while the weld lags.
- Weld tween f44 -> f56 (back_mount blend K=12, f_grab 55): only the grip's ~55 deg roll, a 0.4 slide along the handle and
  0.1 down into the grip are left; from f45 the hand pulls the hilt back off the back, square to the forearm (blocked in
  the hold arm's own axes), so the rolling crossguard clears the back (>= 0.036), the handle stays in the hand block
  (<= 0.17 from the hand's axis) and the move is the hand's (sword <= 20 deg/f in the tween).
- Pull f49-91: the arm, staying up, turns about its own axis and takes the blade round behind the back (tip from the left
  hip, out behind, to back-right, rising on the grip's cone; tilted back so it stays >= 0.56 of its length from the back
  camera, round 2), the hand rises above the shoulder (pommel clear of the head), the arm comes forward over the right
  shoulder as the blade rises (f70-80) and passes upright in front of the shoulder (f80, the "present"), then down into the
  guard (f80-91) while the left hand takes the hilt (IK, f79-90); the shoulders unwind into the square guard from f56; the
  right foot steps back under the rising blade (f66-78) and the front foot drags in (f78-88); the body sinks into the guard.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

import m1
from gsword import *          # noqa: F401,F403
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G
import gs_persona_disciplined as D          # the stances (read only)

NAME = 'GS_Draw_Disciplined'
N = 96
F_CONTACT = 40               # fist closes on the sheathed handle near the pommel
F_GRAB, K = 55, 12           # back_mount([(0, F_GRAB)], blend=K): on the back to f44, the weld tweens f44 -> f56
LH_ON = 79                   # left hand onto the hilt (12 f IK ease, full at f90)
F_END = 91                   # on the guard (= GS_Idle_Disciplined key 0), held to N so the lagged head and roll land
LAG = {'H': 2, 'Tch': {2: 3}}

SS, ST = D.SSTANCE, D.STANCE
_ = None


def sk(T=(0,) * 6, ra=None, la=None, head=1.0):
    """sheathed-stance key: torso as a delta on SSTANCE, head countering `head` of its turn (level), arms absolute"""
    p = {g: list(v) for g, v in SS.items()}
    p['T'] = [a + b for a, b in zip(p['T'], T)]
    p['H'] = [SS['H'][0] - head * T[0], SS['H'][1] + T[1]]
    if ra is not None: p['RA'] = list(ra)
    if la is not None: p['LA'] = list(la)
    return pose(p)


def fist_det(arm, target):
    """detach [ox, oy, oz] that puts the fist (0.8 down the arm, after untwist_right) at `target` (torso space) for the arm
    rotation (swing, inward): fist = JOINT + (-ox, oy, oz) + Rx(swing) Rz(-inward) (0.5, -1.3, 0)"""
    off = np.asarray(target, float) - m1.JOINT['RA'] - m1.Rx(arm[0]) @ m1.Rz(-arm[1]) @ np.array([0.5, -1.3, 0])
    return [round(float(-off[0]), 3), round(float(off[1]), 3), round(float(off[2]), 3)]


def hk(T, elev, az, arm, det=None, fist=None, head=1.0, follow=False, tag=''):
    """hand-held key: absolute torso, head level and countering `head` of the turn away from the stance's, blade at
    (elev, az), arm nearest (swing, inward); detach det, or the detach that puts the fist at `fist` (torso space)"""
    p = pose(SS, T=T, H=[SS['H'][0] - head * (T[0] - SS['T'][0]), T[1] - 1.1], RA=[arm[0], arm[1], 0, *(det or (0, 0, 0))],
             LA=SS['LA'])
    q = aim(p, elev, az, follow=follow, tag=tag)
    if fist is not None: q['RA'][3:6] = fist_det(q['RA'][:2], fist)
    return q


def cone_elev(T, arm, az):
    """the blade elevation at azimuth az that lies on the grip's cone for arm direction (swing, inward) and torso T: aim()
    then only turns the arm about its own axis (the blade sweeps round, the arm stays where it is blocked)"""
    a = G._RT(T) @ m1.Rx(arm[0]) @ m1.Rz(-arm[1]) @ np.array([0, -1.0, 0])
    els = np.arange(-85, 85.01, 0.25)
    ang = np.degrees(np.arccos(np.clip(np.array([blade_vec(e, az) for e in els]) @ a, -1, 1)))
    return float(els[np.argmin(np.abs(ang - THETA))])


HOLD_Y = 0.9      # the handle crosses the arm 0.9 down (fist point 0.8, Tool grip 1.0): round 3, mount v4 + the gate's r 0.15
                  # lower handle: at 0.8 its top surface sat 0.01 under the hand zone's edge (arm bottom 0.4) and a 0.02 shift
                  # read as the handle 0.34 inside the forearm (approach f35-38, tween f46-48)


def hold_arm(t=-0.4, pref=(200, 30)):
    """RA (torso space) that closes the fist on the sheathed handle (t studs from the grip toward the pommel) with the
    in-hand blade (the Tool grip) lying exactly along the sheath (BACK_DIR): aim() picks the cone direction nearest pref,
    then the detach puts the handle HOLD_Y down the arm. Torso space, so it holds for any torso pose. What the weld tween
    has left to do is the grip's roll about the blade (~55 deg), a 0.4 slide along the handle and 0.1 down into the grip.
    Also returns the fist (0.8 down) and the arm's axes in torso space: the pull is blocked relative to them."""
    d = G.BACK_DIR; T0 = [0, 0, 0, 0, 0, 0]
    ra = list(aim(pose(SS, T=T0, RA=[pref[0], pref[1], 0, 0, 0, 0]), float(np.degrees(np.arcsin(d[1]))),
                  float(np.degrees(np.arctan2(-d[0], -d[2]))), follow=False, tag='dd_hold')['RA'])
    for _i in range(3):
        m1._PCH.clear(); P = m1.build([(0, pose(SS, T=T0, RA=ra), 'lin')], N=0)[0]; G.untwist_right(P)
        Gb, db, _e = back_axes(P); c, R = P['Right Arm']; Tc, RT = P['Torso']
        dl = RT.T @ (Gb + db * t - (c + R @ np.array([0, -HOLD_Y, 0])))
        ra[3] -= float(dl[0]); ra[4] += float(dl[1]); ra[5] += float(dl[2])
    return [round(float(x), 3) for x in ra], RT.T @ (c + R @ np.array([0, -0.8, 0]) - Tc), RT.T @ R


HOLD, HFIST, HAX = hold_arm()
T_HOLD = (-18.0, -5.0, 6.1, 0, 0.022, 0)          # delta on SSTANCE at the grab: shoulders turned to meet the hand
HEAD = 0.85                       # the head counters 85% of the shoulders' turn: eyes front, and it keeps clear of the sheathed
                                  # crossguard behind the right ear (a full counter swung its back corner into it)

# the pull, as fist targets (torso space): over the tween (f44-56) the hand pulls the hilt back off the back, square to the
# forearm (blocked in the hold arm's own axes, so it stays square whatever the mount: round 3, a pull along the forearm
# pushed the lagging handle up into it), then rises over the shoulder while the arm,
# staying up (its blocked direction), turns about its own axis: the blade goes round behind the back on the grip's cone
# (tip from the left hip, out behind, to back-right, rising). (frame, torso, arm (swing, inward), blade azimuth, fist)
PULL = lambda x, z: tuple(np.round(HFIST + HAX @ np.array([x, 0.0, z]), 3))      # hold fist + (x, 0, z) in the hold arm's axes
SW = [(49, [-24.2, 2.2, 4.9, 0, 0.022, 0.0], (199, 27), 86, PULL(0.26, -0.075)),
      (54, [-24.6, 2.4, 5.0, 0, 0.03, 0.0], (205, 24), 114, PULL(0.47, -0.025)),
      (58, [-23.8, 3.0, 4.6, 0, 0.035, 0.0], (205, 22), 146, (1.45, 1.47, 1.02)),
      (62, [-22.4, 3.8, 4.0, 0, 0.04, 0.0], (207, 20), 178, (1.45, 1.66, 0.86)),
      (66, [-20.5, 5.0, 3.2, 0, 0.045, 0.01], (203, 16), -150, (1.46, 1.86, 0.6)),
      (70, [-18.2, 6.0, 2.2, 0, 0.05, 0.02], (180, 10), -132, (1.42, 2.05, 0.22)),
      (75, [-14.8, 7.0, 1.0, 0, 0.05, 0.03], (124, 10), -124, (1.25, 1.75, -0.55))]


def keys():
    START = pose(SS)
    END = aim(pose(ST), *D.AIM, tag='dd_end')                        # == GS_Idle_Disciplined key 0
    K_ = [(0, START),
          # reach (the sheathed idle's hilt check): forward and out, up, over onto the handle near the pommel; torso turns into it
          (14, sk(T=(-3.0, -0.7, 0.9, 0, 0.008, 0), ra=[72, -30, 0, -0.15, 0.02, 0], head=HEAD)),
          (27, sk(T=(-10.0, -2.4, 3.0, 0, 0.016, 0), ra=[165, -13, -8, -0.29, 0.05, -0.28], head=HEAD)),
          (F_CONTACT, sk(T=T_HOLD, ra=HOLD, head=HEAD)),                              # fist closes on the handle
          (44, sk(T=(-18.4, -5.1, 5.8, 0, 0.016, 0), ra=HOLD, head=HEAD))]            # takes the weight: shoulders set
    for f, T, arm, az, fist in SW:
        K_.append((f, hk(T, cone_elev(T, arm, az), az, arm, fist=fist, head=HEAD, tag='dd%d' % f)))
    K_ += [
           # the present: blade upright in front of the right shoulder, then down into the guard (fist targets, torso space)
           (80, hk([-10.6, 8, -0.2, 0, 0.015, 0.02], 62, -88, (100, 18), fist=(0.95, 1.05, -1.35), tag='dd80')),
           (85, hk([-7.0, 6, -0.85, 0, -0.02, 0.01], 44, -30, (52, 24), fist=(0.45, 0.1, -1.45), tag='dd85')),
           (89, hk([-5.4, 5.2, -1.12, 0, -0.038, 0], 36, -11, (34, 29), fist=(0.22, -0.5, -1.32), tag='dd89')),   # v2: the upright guard, blade B (fist 0.6 down, 1.28 forward)
           (F_END, END), (N, END)]
    return unwrap_keys([(f, p, 'lin') for f, p in K_])


# groups with their own keys (frame, value): the feet step on their own beats; the left hand waits forward of the left hip
# (round 2: the forearm sat 0.25-0.43 inside the belly) and is given explicitly until the hilt IK takes it (the mirror IK reference
# that follow=True keys carry pulled the easing arm into the chest)
RF_UP = [0.55, 0.18, 0.56, -15]
LA_WAIT = [44, 10, 0, 0.06, 0, -0.38]
LA_HILT = [56, 24, 0, 0.14, -0.20, -0.35]           # oy = the guard's: slam2.overhead reads the free arm's lift (it
                                                    # slides the hilt hand along the handle), so it stays put
OWN = {'RF': [(0, SS['RF']), (66, SS['RF']), (72, RF_UP), (78, ST['RF']), (N, ST['RF'])],          # steps back under the blade
       'LF': [(0, SS['LF']), (78, SS['LF']), (88, ST['LF']), (N, ST['LF'])],                       # then the front foot drags in
       'LA': [(0, SS['LA']), (14, [24, -10, 0, -0.02, 0, -0.08]), (27, [40, 4, 0, 0.04, 0, -0.30]),
              (34, [42, 8, 0, 0.06, 0, -0.35]), (40, LA_WAIT), (66, LA_WAIT), (72, [48, 14, 0, 0.08, -0.02, -0.40]),
              (77, [52, 18, 0, 0.10, -0.2, -0.42]), (82, LA_HILT), (86, [55, 30, 0, 0.15, -0.2, -0.33])]}


def build():
    """every group on its own PCHIP (flat ends: zero velocity at f0 / fN); OWN groups have their own keys (the left arm
    ends on END's LA from F_END: the hilt-IK twist reference; the hand-held keys' LA is only a placeholder). The head and the torso roll lag (LAG, clamped at
    the ends, so f0 and fN are the exact keys)"""
    Kk = G.CLIPS[NAME][0]
    cur = {}
    for g in m1.GROUPS:
        if g in OWN:
            kk = OWN[g] + ([(k[0], k[1][g]) for k in Kk if k[0] >= F_END] if g == 'LA' else [])
            fx, fy = zip(*kk)
        else:
            fx, fy = [k[0] for k in Kk], [k[1][g] for k in Kk]
        fx, fy = np.array(fx, float), np.array(fy, float)
        cur[g] = PchipInterpolator(np.r_[fx[0] - 6, fx, fx[-1] + 6], np.vstack([fy[:1], fy, fy[-1:]]), axis=0)
    t = lambda f, l: float(np.clip(f - l, 0, N))
    dense = []
    for f in range(N + 1):
        p = {g: [float(v) for v in cur[g](t(f, LAG.get(g, 0) if g != 'T' else 0))] for g in m1.GROUPS}
        for i, l in LAG['Tch'].items(): p['T'][i] = float(cur['T'](t(f, l))[i])
        dense.append((f, p, 'lin'))
    m1._PCH.clear()
    return m1.build(dense)


G.add(NAME, keys(), 'Unarmed Equip Over Shoulder', lag=LAG, lh=[(LH_ON, N)],
      anchors=[(0, 0), (45, 40), (57, 49), (93, 91), (100, 96)],
      note='deliberate: torso turns 20 not 37, leans back 5 not 8 (square disciplined stance); ends in the persona guard (v2: pitch 5, blade 35 up / 8 right, hips -0.04,\n'
           'in place), not the ref\'s one-handed low ready (+12, -0.29, 0.47 back); left hand waits forward of the left hip, then takes the hilt (not out for balance);\n'
           'hand 1.4 / 1.8 above the shoulder (straight R6 arm; the pommel clears the head); hips +0.05 over the step (rigid leg, U8); the blade goes\n'
           'round behind on the right (the ref\'s implied blade rises behind the head on the left: the R6 head and the fixed grip are in the way)')
G.BUILDERS[NAME] = build
G.WEAPON_FN[NAME] = G.back_mount([(0, F_GRAB)], blend=K)
G.SOLE.add(NAME)


if __name__ == '__main__':
    # self-check: exact seams (key 0 of both stances; the built idle's frame 0 differs only by its own lags), the fist on the
    # sheathed handle over the grab, the whole sword (crossguard and pommel included since the 2026-10-05 gate fix) clear of
    # the arms and body, and the sword itself under the speed cap (U3: it is not a body part, the part gates miss it)
    import gs_review as R, slam2 as S
    from scipy.spatial.transform import Rotation as Rot
    fr = frames(NAME)
    def one(p):
        m1.SOLE_FLAT, m1.SOLE_D = True, G.PLANT_D; m1._PCH.clear(); P = m1.build([(0, p, 'lin')], N=0)[0]
        m1.SOLE_FLAT, m1.SOLE_D = False, 0.0; G.untwist_right(P); return P
    s0, e0 = one(D.sheathed_keys()[0][1]), one(D.keys()[0][1])
    dif = lambda A, B, skip=(): max(np.abs(A[k][0] - B[k][0]).max() + np.abs(A[k][1] - B[k][1]).max() for k in B if k not in skip)
    assert dif(fr[0], s0) < 1e-9 and dif(fr[-1], e0, ('Left Arm',)) < 1e-9      # LA: IK on the hilt (checked next)
    assert dif(fr[-1], frames('GS_Idle_Disciplined')[0]) < 0.02                    # every part incl. the hilt hand
    hold = R.hand_to_handle(fr, W, list(range(F_CONTACT, F_GRAB - K + 2)))
    assert hold[0] <= 0.15, hold
    wia, sib = R.weapon_in_arms(fr, W), R.sheath_in_body(fr, W)
    assert wia[0] <= 0.05 and sib[0] <= 0.05 and max(S.weapon_in_body(P, W) for P in fr) <= 0.05, (wia, sib)
    rot = [np.column_stack([np.cross(S.grip_axes(P, W)[2], S.grip_axes(P, W)[1]), S.grip_axes(P, W)[2], S.grip_axes(P, W)[1]]) for P in fr]
    wsp = max(np.degrees(Rot.from_matrix(rot[i] @ rot[i - 1].T).magnitude()) * 2 for i in range(1, len(fr)))
    assert wsp <= 35, wsp
    print('ok: seams exact; hand_to_handle grab f%d-%d %s; weapon_in_arms %s sheath_in_body %s; sword peak %.1f deg/f@30' % (
        F_CONTACT, F_GRAB - K + 1, hold, wia, sib, wsp))
