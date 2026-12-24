"""Charge_Cry (2026-10-14): one-shot R6 emote, a war cry calling a charge, sword (imaginary) raised.

Asked (chat, 2026-10-14): "Create an animation where the character raises his arm while yelling for a charge to commence.
Have his stance feel powerful and threatening. pretend a sword is in his hand but dont add one, my friend will add the sword
himself"

The sword: no prop is keyed. The right arm is posed for the standard Roblox Tool hold (RightGrip at the bottom of the arm,
the blade out of the FRONT of the fist, at right angles to the arm; Lessons Learned "Grip": R6 has no wrist, the measured packs
hold swords at 97-105 deg to the arm). `blade(P)` gives that direction; review sheets draw a ghost blade along it. The arm
swings up through the front and past vertical (tipped ~33 back) while the forearm turns over, so the blade ends pointing
forward-up at the enemy, 34 up / 9 right (the user's guard pick B, U34). The turn is applied about the arm's own centre line
(`untwist_right`, as gsword): R6 shoulders pivot at the inner face, and a raw twist swung the raised arm over the head.

Beats (60 fps): a menacing hunch (U31: arms held out from the body, shoulders up, chin down, sword low, point forward-down)
f0-10 -> inhale f10-26 -> coil f26-46 (torso 14 right, sword hand behind the hip, head down) -> marker "Yell" f52: one drive,
the arm swings from behind, through down, up in front and past vertical (f46-74, decelerating to f80) while the left foot lifts
(f58), is held forward and stomps 0.8 ahead at f70; the hips bottom out and the yell (chest out 6, chin up 22) peaks at f74;
the back foot steps 0.3 back and re-plants turned out (f74-88) -> the cry carries, leaning in (f74-108) -> a breath, the
sword dips (f115) -> marker "Charge" f121: the right shoulder drives in (torso 10 left, 12 pitched in, 0.18 forward), the
sword pumps up with a 0.5 lift, the head goes back, the left fist swings back -> settles into the held lean-in (f131-168).
References (U25, critic/charge_graph.py): MixamoRef "Sword And Shield Power Up" (gather -> burst roar -> held stance) and
"Sword And Shield Casting" (an arm raised and held); no war-cry clip exists in the R6 library or MixamoRef.
Critic: one agent, 3 rounds (Revise, Revise, Ship) + round-3 polish (ramped drive, later stomp, blade to 34 up).

    python gen/charge_cry.py                (self-check: gates + blade directions)
    python gen/charge_cry.py export <dir>    (cr_rig.json for drive_rig, cr_clips.json for Studio, Charge_Cry.rbxmx)
"""
import numpy as np
from scipy.spatial.transform import Rotation as Rot

import m1
import pk_base as B
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # same m1 build flags as pk_base (its frames() builds every clip here; README v19)

NAME = 'Charge_Cry'
N = 168
YELL_F = 52               # marker "Yell": the burst starts (start the shout sound here)
CHARGE_F = 121            # marker "Charge": the second, bigger shout and the sword pump

LF0 = [-0.62, 0.0, -0.05, 8.0]
RF0 = [0.60, 0.0, 0.12, -10.0]
LF_SET = [-0.62, 0.0, -0.80, 8.0]          # the stomp forward
RF_SET = [0.58, 0.0, 0.34, -16.0]          # the rear foot re-plants back and turned out after the stomp (power stance)


def wdir(elev, az):          # az + = to the character's right of world forward
    e, a = np.radians(elev), np.radians(az)
    return np.array([np.cos(e) * np.sin(a), np.sin(e), -np.cos(e) * np.cos(a)])


def arm(T, side, elev, az, off, twist=0.0):
    sw, inw = B.aim(T, side + 'A', wdir(elev, az))
    return [sw, inw, twist] + list(off)


def _wrap(v):
    return (v + 180.0) % 360.0 - 180.0


def updir(back, out):
    """a raised arm direction: straight up, tipped back (deg, + = behind vertical) and out to the right (deg)"""
    b, o = np.radians(back), np.radians(out)
    return np.array([np.sin(o), np.cos(o) * np.cos(b), np.cos(o) * np.sin(b)])


def arm_vec(T, side, d, off, blade_to, ref_sw, ref_tw):
    """the arm along world direction d on the forward-swing branch (swing unwrapped near ref_sw, so an arm past vertical keeps
    swinging the same way), twisted so the blade (front of the fist) points as close as it can to world blade_to = (elev, az);
    twist taken within 180 of ref_tw so the forearm keeps turning one way"""
    s = 1 if side == 'R' else -1
    RT = m1.Ry(T[0]) @ m1.Rx(-T[1]) @ m1.Rz(T[2]); l = RT.T @ (np.asarray(d, float) / np.linalg.norm(d))
    sw = float(np.degrees(np.arctan2(-l[2], -l[1]))); sw = ref_sw + _wrap(sw - ref_sw)
    inw = float(np.degrees(np.arcsin(np.clip(-s * l[0], -1, 1))))
    if blade_to is None:
        return [sw, inw, float(ref_tw)] + list(off)
    want = wdir(*blade_to)
    tws = np.arange(ref_tw - 180, ref_tw + 180.5, 0.5)
    err = [-(RT @ m1.Rx(sw) @ m1.Rz(-s * inw) @ m1.Ry(t) @ np.array([0, 0, -1.0])) @ want for t in tws]
    return [sw, inw, float(tws[int(np.argmin(err))])] + list(off)


def K(f, T, H, ra, la, LF=None, RF=None):
    """T torso row, H [yaw, pitch] relative to the torso (None = keep the head facing world forward: yaw = -T yaw);
    ra / la: ('dir', elev, az, (ox, oy, oz)[, twist]) world-aimed, ('vec', d, off, blade_to, ref_sw, ref_tw) (arm_vec), or a
    plain m1 arm row"""
    RA = arm(T, 'R', *ra[1:]) if ra[0] == 'dir' else arm_vec(T, 'R', *ra[1:]) if ra[0] == 'vec' else ra
    LA = arm(T, 'L', *la[1:]) if la[0] == 'dir' else la
    return (f, {'T': list(T), 'H': list(H), 'RA': list(RA), 'LA': list(LA), 'LF': list(LF or LF0), 'RF': list(RF or RF0)})


def hd(T, pitch):            # head looking world-forward at the enemy, chin pitch (+ up) relative to the torso
    return [-T[0], pitch]


T0 = [0.0, 5.0, 0.0, 0.0, -0.03, 0.02]
UP = (34, 9)              # where the blade points on the raised hold: forward-up at the enemy (the user's pick B: 35 up / 8 right, U34)
HUNCH_R = [-6, -12, 0, -0.14, 0.15, -0.10]                 # arms held out from the body, shoulders up (U31: menacing, not idle)
HUNCH_L = [4, -12, 0, -0.14, 0.15, -0.10]
LA_HOLD = ('dir', -70, -152, (-0.06, -0.05, 0.15))         # off fist low, behind the hip
KEYS = [
    K(0,   T0, hd(T0, -18), HUNCH_R, HUNCH_L),                                                        # menacing hunch, sword low
    K(10,  Ta := [0.0, 5.5, 0.0, 0.0, -0.035, 0.02], hd(Ta, -18), HUNCH_R, HUNCH_L),
    K(26,  T1 := [-3.0, 3.0, 0.2, 0.0, -0.015, 0.04], hd(T1, 2), [-22, -8, 0, -0.10, 0.12, -0.02], [2, -10, 0, -0.10, 0.12, -0.04]),  # inhale
    K(40,  T2 := [-12.0, 7.0, 0.2, 0.01, -0.07, 0.07], hd(T2, -22), [-50, -6, 0, -0.12, 0.06, 0.08], [10, 0, 0, -0.12, 0.04, -0.04]),  # coil right (deepest)
    K(46,  T3 := [-14.0, 8.0, 0.2, 0.01, -0.08, 0.08], hd(T3, -24), [-38, -6, -4, -0.13, 0.05, 0.07], [10, -2, 0, -0.14, 0.03, -0.05]),                   # the drive starts
    K(52,  T4 := [-9.0, 4.5, 0.2, -0.01, -0.05, 0.02], hd(T4, -6), [18, -6, -16, -0.12, 0.05, -0.05], [-6, -8, 0, -0.12, 0.0, 0.04]),   # YELL starts: unwind
    K(58,  T5 := [-5.0, 1.5, 0.0, -0.02, -0.05, -0.05], hd(T5, 8), ('dir', -16, 20, (-0.08, 0.07, -0.08), -40), ('dir', -70, -135, (-0.06, -0.03, 0.08)),
       LF=[-0.60, 0.24, -0.44, 5.0]),                                                                  # foot up, arm swinging up
    K(64,  T6 := [-2.0, -2.0, -0.4, -0.02, -0.04, -0.14], hd(T6, 14), ('vec', updir(-40, 17), (-0.09, 0.10, -0.12), None, 120, -85),
       ('dir', -68, -142, (-0.06, -0.04, 0.12)), LF=[-0.62, 0.26, -0.74, 7.0]),
    K(70,  T7 := [0.0, -5.0, -0.8, -0.03, -0.07, -0.20], hd(T7, 19), ('vec', updir(15, 15), (-0.10, 0.14, -0.11), None, 175, -140),
       ('dir', -69, -148, (-0.06, -0.05, 0.14)), LF=LF_SET),                                              # STOMP + arm arrives + yell
    K(74,  T8 := [1.0, -6.0, -1.0, -0.03, -0.10, -0.21], hd(T8, 22), ('vec', updir(21, 15), (-0.10, 0.16, -0.10), None, 198, -160),
       LA_HOLD, LF=LF_SET, RF=[0.58, 0.06, 0.18, -13.0]),                                                 # YELL peak: arm overshoots back, hips lowest
    K(80,  T9 := [1.0, -4.5, -1.3, -0.03, -0.075, -0.21], hd(T9, 21), ('vec', updir(34, 15), (-0.10, 0.18, -0.10), UP, 210, -172),
       LA_HOLD, LF=LF_SET, RF=[0.58, 0.08, 0.30, -15.0]),                                                # back foot coming down
    K(88,  T10 := [1.0, -2.0, -1.1, -0.03, -0.07, -0.22], hd(T10, 19), ('vec', updir(37, 15), (-0.10, 0.18, -0.10), UP, 212, -172),
       ('dir', -70, -150, (-0.06, -0.05, 0.15)), LF=LF_SET, RF=RF_SET),                                   # the cry carries, leaning in
    K(100, T11 := [0.5, 2.5, -0.9, -0.03, -0.075, -0.24], hd(T11, 15), ('vec', updir(34, 15), (-0.10, 0.17, -0.10), UP, 210, -172),
       ('dir', -70, -153, (-0.06, -0.05, 0.15)), LF=LF_SET, RF=RF_SET),
    K(108, T12 := [0.0, 6.0, -0.7, -0.02, -0.08, -0.26], hd(T12, 12), ('vec', updir(31, 15), (-0.10, 0.15, -0.10), UP, 207, -172),
       ('dir', -70, -151, (-0.06, -0.05, 0.15)), LF=LF_SET, RF=RF_SET),
    K(115, T13 := [-2.0, 3.0, -0.4, -0.02, -0.065, -0.20], hd(T13, 8), ('vec', updir(10, 15), (-0.09, 0.10, -0.08), UP, 188, -172),
       ('dir', -70, -146, (-0.06, -0.05, 0.13)), LF=LF_SET, RF=RF_SET),                                   # a breath: weight back, the sword dips
    K(121, T14 := [10.0, 12.0, -1.4, -0.03, -0.10, -0.38], hd(T14, 28), ('vec', updir(38, 15), (-0.12, 0.50, -0.12), UP, 214, -172),
       ('dir', -66, -168, (-0.07, -0.06, 0.18)), LF=LF_SET, RF=RF_SET),                                   # CHARGE: shoulder drives in, pump, head back
    K(131, T15 := [6.0, 9.0, -1.2, -0.03, -0.085, -0.33], hd(T15, 22), ('vec', updir(35, 15), (-0.11, 0.30, -0.11), UP, 211, -172),
       ('dir', -68, -160, (-0.07, -0.05, 0.16)), LF=LF_SET, RF=RF_SET),
    K(146, T16 := [3.0, 7.5, -1.0, -0.03, -0.075, -0.30], hd(T16, 18), ('vec', updir(33, 15), (-0.10, 0.22, -0.10), UP, 209, -172),
       ('dir', -69, -156, (-0.06, -0.05, 0.15)), LF=LF_SET, RF=RF_SET),
    K(N,   T17 := [2.5, 7.0, -0.9, -0.03, -0.07, -0.29], hd(T17, 17), ('vec', updir(33, 15), (-0.10, 0.20, -0.10), UP, 209, -172),
       ('dir', -69, -155, (-0.06, -0.05, 0.15)), LF=LF_SET, RF=RF_SET),                                   # hold: sword high, leaning in
]
LAG = {'T': 0, 'H': 2, 'RA': 0, 'LA': 3, 'LF': 0, 'RF': 0, 'Tch': {2: 3}}


def untwist_right(P):
    """R6 shoulders pivot at the arm's inner face, so a twist swings the whole arm round that edge (over the head when the arm
    is up). Turn the right arm about its own centre line instead (gsword.untwist_right): same orientation, block where the
    untwisted arm would be (a detach offset, U6)."""
    T, RT = P['Torso']; c, Rl = P['Right Arm']
    sw, b, _ = Rot.from_matrix(RT.T @ Rl).as_euler('XZY', degrees=True)
    P['Right Arm'] = (c + (RT @ m1.Rx(sw) @ m1.Rz(b) - Rl) @ np.array([0.5, -0.5, 0]), Rl)


def build():
    keys = [(f, p, 'lin') for f, p in KEYS]
    m1._PCH.clear(); fr = m1.build(keys, LAG, N=N); m1._PCH.clear()
    for P in fr: untwist_right(P)
    return fr


def blade(P):
    """standard Tool hold: grip point (bottom of the right arm) and the blade direction (out of the front of the fist)"""
    c, R = P['Right Arm']
    return c + R @ np.array([0, -1.0, 0]), R @ np.array([0, 0, -1.0]), R @ np.array([0, 1.0, 0])


def blade_elev_az(P):
    _, d, _ = blade(P)
    return float(np.degrees(np.arcsin(d[1]))), float(np.degrees(np.arctan2(d[0], -d[2])))


B.add(NAME, build, note='one-shot war cry: menacing hunch -> inhale, gather -> stomp + sword up + yell -> held cry -> CHARGE pump -> hold',
      refs=[('mixamo/Sword And Shield Power Up', None, None), ('mixamo/Sword And Shield Casting', None, None)],
      priority='Action', markers={'Yell': YELL_F, 'Charge': CHARGE_F})


def export(out):
    """cr_rig.json (blender deltas for drive_rig), cr_clips.json (clip JSON, markers in seconds), Charge_Cry.rbxmx"""
    import json, os
    import export_bl, rbx_export
    os.makedirs(out, exist_ok=True); fr = B.frames(NAME); mk = {'Yell': YELL_F, 'Charge': CHARGE_F}
    ep, er = rbx_export.check(fr); assert ep < 1e-6 and er < 1e-6, (ep, er)
    json.dump({NAME: export_bl.conv(fr)}, open(os.path.join(out, 'cr_rig.json'), 'w'), separators=(',', ':'))
    json.dump({NAME: rbx_export.clip_json(fr, priority='Action', markers=mk)}, open(os.path.join(out, 'cr_clips.json'), 'w'), separators=(',', ':'))
    open(os.path.join(out, NAME + '.rbxmx'), 'w').write(rbx_export.rbxmx(fr, NAME, markers=mk))
    return len(fr)


if __name__ == '__main__':
    import sys, json
    if sys.argv[1:2] == ['export']:
        print(export(sys.argv[2])); sys.exit()
    fr = B.frames(NAME); g = B.gates(NAME, fr)
    print(NAME, len(fr), 'f', json.dumps({k: g[k] for k in ('summary', 'hitbox_top', 'hitbox_low', 'arm_head', 'arm_leg', 'legs_cross')}))
    print('  peak', g['peak_deg_per_frame'], '\n  jerk', g['jerk'])
    print('  clipping', g['clipping'], '\n  slide', g['planted_slide'], 'low', g['lowest_corner'])
    print('  sole', {k: (v if k == 'ok' else (v['planted'], v['tilt_max'], v['lean_max'], v['side'], v['top_slide'], v['top_slide_z'])) for k, v in g['sole'].items()})
    print('  blade (elev, az)', {f: tuple(round(x) for x in blade_elev_az(fr[f])) for f in (0, 46, 52, 58, 64, 70, 74, 100, 115, 121, N)})
