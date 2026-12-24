"""GS_Draw / GS_Sheath: R6 counterparts of the Mixamo 'Draw A Great Sword 2' (48 f) and 'Sheath A Great Sword 2' (68 f), blocked
by eye from the reference sheets (U26); the reference sets the timing (keys at its beats, 1:1) and informs the numbers.
The sword rides on gsword's back mount (hilt above/behind the right shoulder, blade down to the left hip).

    python critic/gs_review.py gs_sheath GS_Draw ../gs        (PYTHONPATH=gen:ref:critic)
"""
import numpy as np

import m1
import slam2 as S
from gsword import *          # noqa: F401,F403  (pose, aim, add, WEAPON_FN, back_mount, back_axes, unwrap_keys, frames ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G


# ------------------------------------------------------------------ the right hand on the back hilt
def hilt_arm():
    """RA (torso space) that puts the hand-held sword on the back mount: aim() lays the blade along BACK_DIR (the arm takes
    the cone direction nearest (-134, 31), the minimum-detach one), then the detach puts the grip on BACK_GRIP. The fixed
    grip can't also lay the flat on the back: the hand-held blade is rolled ~78 deg about its own axis (an exact roll needs a
    2-stud detach), so back_mount's blend turns it over the hold."""
    d = G.BACK_DIR
    q = aim(pose(T=[0, 0, 0, 0, 0, 0], RA=[-134, 31, 0, 0, 0, 0]), float(np.degrees(np.arcsin(d[1]))),
            float(np.degrees(np.arctan2(-d[0], -d[2]))), follow=False, tag='hilt')
    for _ in range(2):                      # the detach doesn't change the arm's direction: one correction lands it
        m1._PCH.clear(); P = m1.build([(0, q, 'lin')], N=0)[0]; G.untwist_right(P)
        D = G.BACK_GRIP - (S.grip_axes(P, W)[0] - P['Torso'][0])
        q['RA'][3] -= D[0]; q['RA'][4] += D[1]; q['RA'][5] += D[2]
    return [round(float(x), 3) for x in q['RA']]


HILT = hilt_arm()


# ------------------------------------------------------------------ GS_Draw
def tfoot(T, x, z, yaw):
    """world foot target [x, 0, z, yaw] from an offset (x right, z back) in the frame of torso T (yaw + position)"""
    v = m1.Ry(T[0]) @ np.array([x, 0.0, z])
    return [T[3] + float(v[0]), 0, T[5] + float(v[2]), yaw]


def toward(T, f_dir, frac):
    """(elev, az) of a blade direction `frac` of the way from the back mount (torso T) to world direction f_dir"""
    a = G._RT(T) @ G.BACK_DIR; a /= np.linalg.norm(a); b = f_dir / np.linalg.norm(f_dir)
    w = np.arccos(np.clip(a @ b, -1, 1)); v = (np.sin((1 - frac) * w) * a + np.sin(frac * w) * b) / np.sin(w)
    return float(np.degrees(np.arcsin(v[1]))), float(np.degrees(np.arctan2(-v[0], -v[2])))


HOLD = 8           # the hand holds the back hilt still over f0-8, then pulls
ROLL_END = 18      # the blade's roll into the grip unwinds over f8-18, carried by the hand

T0 = [-40, 5, -0.4, -0.27, 0.0, 0.12]                          # ref hip travel: right 0.27, back 0.16 then forward 0.12
LF0 = tfoot(T0, -0.6, 0.3, -32)                                # ref: left foot 0.4 behind the hips (legs ~turned with the hips: R6 blocks side by side)
RF0 = [GUARD['RF'][0] - 0.30, 0, GUARD['RF'][2] - 0.24, -34]   # ref right-foot shuffle (0.30 right, 0.24 back)
START = dict(T=T0, H=[45, -21], RA=HILT, LA=[12, -12, 0, 0, 0, 0], LF=LF0, RF=RF0)   # Draw f0 = Sheath f0 (in-game seam)
# feet: (u along the step, target lift, extra width) per key; the R6 leg is rigid, so the lift is where the foot is far
# from the hip (critic c4: lifts < 0.4 are eaten by m1's planted fade and the leg tilt)
LSTEP = {16: (0.05, 0.15, 0.08), 20: (0.5, 0.35, 0.4), 24: (0.95, 0.2, 0.08)}
RSTEP = {3: (0.0, 0.04, 0.0), 6: (0.8, 0.14, 0.1)}           # right shuffle: up, across, down (v2: lower, the ref's shuffle; user
                                                             # rating on v1: "right side foot could be a little more planted"; was 0.08 / 0.3)
TY = {3: 0.1, 6: 0.18, 8: 0.12, 12: 0.1, 16: 0.14, 20: 0.2, 24: 0.22}       # torso up while the feet step (U8: leg tops out of the torso)
# v2 (upright guard): the guard spots sit under the hips, so the steps are shorter and land under the hip: lower lifts, and the
# torso rides higher over them (v1 lifts 0.6 / 0.45 with the torso +0.12 put the leg tops 0.29 into it)


def draw_keys():
    """Draw A Great Sword 2 (ref 48 f): f0 standing turned right (chest -44, hips -29), right hand on the back hilt, left
    foot back, left arm hanging | f0-8 the right foot shuffles out-back 0.38 (ref foot lift 0.04), the body starts to
    unwind, the hand turns on the hilt | f12-28 the sword is pulled up and over the right shoulder (blade -30 -> 70 up, back
    -> up-right) while the left foot steps forward (ref f14-28) and the left arm rises to meet the hilt | f28 both hands on
    the hilt in front of the chest | f28-47 it settles into the guard (chest pitch 20 -> 24, yaw -14 -> -4).
    R6: torso yaw = chest + 27% of the way to the hips (as the guard), pitch x0.75 (U12), roll keyed 4 f early (house roll
    lag), head pitch/yaw = the ref's face direction in the world (looks down 26-29, comes up to the opponent); the stance is
    the ref's (left foot back) on R6 hip width, the steps land on the guard spots (right 0.38, left 0.94; ref 0.38 / 0.84).
    The ref feet slide; R6 feet lift clear (LSTEP/RSTEP) and the torso rises 0.08-0.12 while they step so the rigid legs
    stay out of the torso (U8), then sinks into the guard. The R6 sword leaves the back flat (the ref's points down-back), so it has ~60 deg more to turn:
    the pull starts at f8 (ref f12) under the speed cap."""
    LFg, RFg = GUARD['LF'], GUARD['RF']
    def step(f):
        u, lift, out = LSTEP[f]
        return [LF0[0] + (LFg[0] - LF0[0]) * u - out, lift, LF0[2] + (LFg[2] - LF0[2]) * u, LF0[3] + (LFg[3] - LF0[3]) * u]
    def rstep(f):
        u, lift, out = RSTEP[f]
        return [RF0[0] + (RFg[0] - RF0[0]) * u + out, lift, RF0[2] + (RFg[2] - RF0[2]) * u, RF0[3] + (RFg[3] - RF0[3]) * u]
    T8, T12 = [-37, 6, 3.1, -0.23, TY[8], 0.20], [-33, 7.5, 5.6, -0.19, TY[12], 0.25]
    T16 = [-29, 9, 6.6, -0.10, TY[16], 0.28]                   # v2 (user): the settle comes up into the upright guard (5)
    f16 = (-6, 137)
    a16 = aim(pose(T=T16, RA=[184, 18, 0, 0, 0, 0]), *f16, follow=False, tag='d16')['RA']
    s16 = a16[0] - 360 * round((a16[0] - HILT[0]) / 360)        # same turn as the hilt swing (no wrap)
    e12 = toward(T12, blade_vec(*f16), 0.4)
    K = [(0,  pose(START)),
         (3,  pose(START, T=[-39.6, 5, 0.6, -0.262, TY[3], 0.14], H=[42, -22], LA=[18, -14, 0, 0, 0, 0], RF=rstep(3))),
         (6,  pose(START, T=[-38.3, 5.5, 2.0, -0.245, TY[6], 0.18], H=[38, -23], LA=[28, -17, 0, 0, 0, 0], RF=rstep(6))),
         (HOLD, pose(START, T=T8, H=[36, -23], LA=[34, -19, 0, 0, 0, -0.05], RF=RFg)),
         (12, aim(pose(T=T12, H=[30, -21], RA=[(HILT[0] + s16) / 2, (HILT[1] + a16[1]) / 2, 0, -0.05, -0.1, -0.13],
                       LA=[50, -22, 0, 0, 0, -0.1], LF=LF0, RF=RFg), *e12, follow=False, tag='d12')),
         (16, aim(pose(T=T16, H=[26, -15], RA=[184, 18, 0, 0, 0, 0], LA=[68, -18, 0, 0.1, 0, -0.2], LF=step(16), RF=RFg),
                  *f16, follow=False, tag='d16')),
         (20, aim(pose(T=[-25.5, 10, 5.7, -0.03, TY[20], 0.22], H=[24, -10], RA=[156, 18, 0, 0.1, -0.1, -0.1], LA=[80, -8, 0, 0.2, -0.1, -0.3],
                       LF=step(20), RF=RFg), 37, 169, follow=False, tag='d20')),
         (24, aim(pose(T=[-21, 10, 3.6, 0, TY[24], 0.13], H=[21, -7], RA=[116, 17, 0, 0.3, -0.2, -0.25], LA=[78, 5, 0, 0.35, -0.2, -0.3],
                       LF=step(24), RF=RFg), 68, -154, follow=False, tag='d24')),
         (28, aim(pose(T=[-16, 9, 0.3, 0, 0.06, 0.07], H=[17, -4.6], RA=[91, 23, 0, 0.5, -0.24, -0.3], LF=LFg, RF=RFg), 70, -100, tag='d28')),
         (34, aim(pose(T=[-10.5, 7, -2.4, 0, -0.02, 0.02], H=[13, 0], RA=[70, 22, 0, 0.6, 0.0, -0.5]), 53, -45, tag='d34')),
         (40, aim(pose(T=[-8.1, 5.5, -2, 0, -0.04, 0], H=GUARD['H'], RA=[60, 18]), 40, -22, tag='d40')),   # roll/head = guard: the lagged channels land exactly
         (47, aim(pose(), *GUARD_AIM, tag='d47'))]
    return unwrap_keys([(f, p, 'lin') for f, p in K])


def grab_roll(hold, end):
    """WEAPON_FN for GS_Draw: on the back mount to `hold` (the fist sits on the hilt: grip and blade direction coincide);
    from there the sword rides the hand (grip point and blade direction exactly the hand's, so aim() holds), and the 78 deg
    roll between the mount (flat on the back) and the fixed grip unwinds about the blade's own axis over hold..end, while the
    arm pulls (critic c4: rolled in a still fist it read as the blade spinning on its own)."""
    m1._PCH.clear(); P = G.Pose(m1.build([(0, pose(T=[0, 0, 0, 0, 0, 0], RA=HILT), 'lin')], N=0)[0]); G.untwist_right(P)
    _, dh, eh = G._grip_axes_hand(P, W); _, db, eb = back_axes(P)
    roll = float(np.arctan2(np.cross(eh, eb) @ dh, eh @ eb))     # signed, hand edge -> mount edge about the blade
    def fn(f, P, n=None):
        if f <= hold: return back_axes(P)
        if f >= end: return None
        Gh, d, e = G._grip_axes_hand(P, W); u = (f - hold) / (end - hold); a = roll * (1 - u * u * (3 - 2 * u))
        return Gh, d, e * np.cos(a) + np.cross(d, e) * np.sin(a)    # Rodrigues about d (e is perpendicular to d)
    return fn


add('GS_Draw', draw_keys(), 'Draw A Great Sword 2', lh=[(20, 47)], anchors=[(0, 0), (47, 47)],
    note='deliberate: pitch x0.75 (U12); pull starts f8 not f12 (R6 blade leaves the back flat: more to turn); left step lifts clear (ref feet slide), torso +0.1-0.2 over the steps (leg tops, U8);\n'
         'v2 (user): settles into the upright guard (5), right foot shuffles low (0.1, ref 0.04)')
WEAPON_FN['GS_Draw'] = grab_roll(HOLD, ROLL_END)


# ------------------------------------------------------------------ GS_Sheath
def sheath_keys():
    """Sheath A Great Sword 2 (ref 68 f) covers only the END of a sheath: at f0 the sword is already on the back and the
    right hand holds its hilt above/behind the shoulder (same hand pose vs the chest as Draw f0, within 6 deg); the chest
    leans back 7 and comes upright (f0-24) while the hand turns off the hilt; f24-50 the empty hand comes down the right
    side in a wide arc (out to ~70 deg at f44, a little forward); f50-67 it settles at the hip. Left arm hangs, feet planted
    (left heel pivots out, f12-28), hips drift right 0.19 / back 0.16.
    R6: f0 = GS_Draw f0 exactly (in game: GS_Draw reversed = guard -> hand on the back hilt, then this clip), easing into
    the ref's motion by f12 (the body unwinds from the draw's right turn, -40 -> -12, while the hand still holds the hilt);
    feet stay planted on the draw's start spots and pivot with the hips (R6 legs side by side: the ref's 31 deg toe-out
    would grind the blocks). Sword on the back mount the whole clip. The hand slides off the hilt over f0-12, then rises
    out over the shoulder from f12 (the ref hovers to f24, but the R6 hand starts ~45 deg further back on the hilt, so it
    leaves earlier for an even speed); arm keys f30-67 point where the ref's shoulder -> hand does at its beats; head =
    the ref's face direction in the world.
    v2 (mount v4, 2026-10-05): the v4 hilt sits where v1's release slid the handle through the forearm (0.48) and the arm's
    swing down the side brushed the pommel (0.19): f12/f22 hold the arm 0.35 toward its shoulder end (the handle stays in
    the fist while the hand turns off it, then leaves through the fist's face), f38-50 swing 0.2 wider and 0.3 forward."""
    x0, z0 = T0[3], T0[5]
    def k(T, H, RA, LA, share=1.0):
        T = [T[0], T[1], T[2], x0 + T[3], T[4], z0 + T[5]]                       # ref hip travel from the draw's start spot
        turn = share * (T[0] - T0[0])            # planted feet pivot after the hips (critic r2: 45/80/100% of the unwind at f12/22/30)
        return pose(T=T, H=H, RA=RA, LA=LA, LF=LF0[:3] + [LF0[3] + turn], RF=RF0[:3] + [RF0[3] + turn])
    K = [(0,  pose(START)),
         (12, k([-12.3, -3.6, 2.4, 0.06, 0, 0.09], [14, -8], [-136, 25, 38, -0.308, -0.368, -0.46], [-5, -13, 0, 0, 0, 0], 0.45)),
         (22, k([-10.5, -1.0, 1.9, 0.10, 0, 0.17], [10, -4], [-158, 10, 22, -0.211, -0.44, -0.329], [1, -14, 0, 0, 0, 0], 0.8)),
         (30, k([-8, -1.2, 1.6, 0.14, 0, 0.2], [6, -1.5], [175, -14, 6, -0.08, -0.08, -0.1], [4, -13, 0, 0, 0, 0])),
         (38, k([-7, -1.8, 1.9, 0.16, 0, 0.21], [5, -1], [135, -36, 0, -0.2, -0.03, -0.295], [4, -12, 0, 0, 0, 0])),
         (44, k([-5.5, -2, 2.1, 0.18, 0, 0.2], [3, -1.5], [76, -52, 0, -0.2, 0, -0.3], [3, -11, 0, 0, 0, 0])),
         (50, k([-3.4, -1.8, 2.2, 0.19, 0, 0.19], [1, -1.2], [22, -32, 0, -0.17, 0, -0.255], [2, -10, 0, 0, 0, 0])),
         (57, k([-2.3, -1.5, 2.0, 0.19, 0, 0.18], [-0.5, -1], [6, -5, 0, 0, 0, 0], [1, -10, 0, 0, 0, 0])),
         (67, k([-1.7, -1.5, 1.7, 0.19, 0, 0.16], [-1, -2], [2, -3, 0, 0, 0, 0], [0, -4, 0, 0, 0, 0]))]
    return unwrap_keys([(f, p, 'lin') for f, p in K])


add('GS_Sheath', sheath_keys(), 'Sheath A Great Sword 2', lh=[], anchors=[(0, 0), (67, 67)],
    note='ref covers only the end of a sheath (sword already on the back, hand releases, arm down); f0 = GS_Draw f0, eases into the ref by f12; sword on the back all clip')
WEAPON_FN['GS_Sheath'] = back_mount([(0, 67)])


if __name__ == '__main__':
    # self-check: the fist sits on the back hilt (grip + blade direction; the roll is the grip's limit), the drawn sword never
    # slips in the hand, Draw ends exactly on the guard, Sheath starts exactly on Draw f0
    fr, sh = frames('GS_Draw'), frames('GS_Sheath')
    for f in (0, HOLD):
        Gh, dh, eh = G._grip_axes_hand(fr[f], W); Gb, db, eb = back_axes(fr[f])
        err = np.linalg.norm(Gh - Gb); ang = np.degrees(np.arccos(np.clip(dh @ db, -1, 1)))
        print('GS_Draw f%d hand vs back: grip %.3f studs, blade %.2f deg, roll %.0f deg' % (f, err, ang, np.degrees(np.arccos(min(1.0, abs(eh @ eb))))))
        assert err < 0.02 and ang < 0.5
    slip = max(np.linalg.norm(S.grip_axes(P, W)[0] - G._grip_axes_hand(P, W)[0]) for P in fr[HOLD:])
    print('drawn sword vs the hand after the hold: %.3f studs' % slip); assert slip < 0.02
    idle = frames('GS_Idle')[0]
    assert max(np.linalg.norm(fr[-1][k][0] - idle[k][0]) for k in idle) < 1e-3
    assert max(np.abs(sh[0][k][0] - fr[0][k][0]).max() + np.abs(sh[0][k][1] - fr[0][k][1]).max() for k in fr[0]) < 1e-9
    assert all(np.allclose(a, b) for a, b in zip(S.grip_axes(sh[0], W), S.grip_axes(fr[0], W)))
    print('HILT', HILT, '| seams ok')
