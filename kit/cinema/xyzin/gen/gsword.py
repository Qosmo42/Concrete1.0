"""Greatsword set (2026-10-05): the R6 counterparts of the Mixamo greatsword clips (downloaded by hand, measured with
ref/mixamo.py). Every pose is blocked by eye from the reference sheets, R6-styled (U26: nothing is driven from the Mixamo
joints); the reference sets the timing (key frames at its beats) and informs the numbers (lean, turn, where the blade points,
roughly where the arms point).

Weapon: the set has its own Tool.Grip ('GreatswordSet'). R6 has no wrist, so with a fixed grip the blade always sits at the
same angle from the arm. That angle was measured on the reference: the blade direction in the right hand's frame (calibrated
on the two-handed frames, where blade = right hand - left hand; it holds within ~1 deg on the idles) against the shoulder ->
hand direction, over every sword-in-hand frame of the 14 clips: the loops sit at 97-105 deg (Idle 105, 2hand 99, Run 97,
Strafe 97, Crouching 105) and 100 deg fits the whole set best (clip-weighted mean error 14 deg). The slams' grip (pitch 72)
puts the blade 41 deg from the arm: the arms would have to point 60 deg away from the reference's. So the slams keep their
Tool.Grip and this set gets pitch -12.7 (with GRIP_ROLL 38: blade 100 deg from the arm).

aim() puts the blade exactly where the reference has it and turns the arm to the nearest direction the grip allows, starting
from the blocked arm; AIM_LOG records how far each arm had to move. The left arm is solved onto the hilt every frame it holds
the sword (LH ranges). Loops stay in place; moves that travel keep it as a root curve in TRAVEL[name].
"""
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (set here at import before 2026-10-12; see m1.FLAG_NAMES)
import numpy as np
from scipy.spatial.transform import Rotation as Rot, Slerp

import m1
import slam2 as S

FPS = 60
_ = None

THETA = 100.0
PITCH = float(np.degrees(np.arcsin(np.cos(np.radians(THETA)) / np.cos(np.radians(S.GRIP_ROLL)))))
W = 'GreatswordSet'
S.WEAPONS[W] = dict(S.WEAPONS['Greatsword'], pitch=PITCH)
S.GRIP_Z[W] = S.GRIP_Z['Greatsword']
S.M_MODEL[W] = S.M_MODEL['Greatsword']

GUARD = dict(T=[-8, 5, -2, 0, -0.04, 0], H=[8, 2], RA=[44, 30, 0, 0.60, 0.10, -0.60],       # v2: arms 0.1 up / 0.6 forward (the B blade
             # hangs them at 28 deg: at v1's -0.2 / -0.5 the left forearm went 0.5 into the lead thigh)
             LF=[-0.55, 0, -0.4, -8], RF=[0.6, 0, 0.35, -20])
# v2 (user, 2026-10-05): "torso angle should only angle steeply during runs ... stances for combat or idles ... stand more
# straight" -> torso 5 (was 18), head 2 back = looks 3 down; "feet could be a bit more planted" -> feet near under the hips
# (was a 1.6-stud lunge: the lead leg stood 29 deg off on its heel edge); "Sword angle could be better" -> blade forward at the
# enemy, 35 up / 8 right (GUARD_AIM, the user's pick B of three; was 31 up / 36 right, the reference's).
GUARD_AIM = (35, -8)


def pose(base=None, **over):
    """GUARD (or base) with per-group overrides (None keeps the value). LA mirrors RA unless given: it is only the twist
    reference for the left-hand IK while the hand is on the hilt (slam2.P_ does the same)."""
    b = {g: list(v) for g, v in (base or GUARD).items()}
    for g, v in over.items():
        if g not in b: b[g] = list(v); continue
        for i, x in enumerate(v):
            if x is not None: b[g][i] = x
    if 'LA' not in over and 'LA' not in (base or {}):
        b['LA'] = [b['RA'][0], 38, 0, 0.6, b['RA'][4], 0.2]
    return m1.pose(**b)


# ------------------------------------------------------------------ aiming the blade
DOWN = np.array([0, -1.0, 0])
AIM_LOG = []


def _RT(T): return m1.Ry(T[0]) @ m1.Rx(-T[1]) @ m1.Rz(T[2])


def _frame(a, b):
    a = a / np.linalg.norm(a); b = b - (b @ a) * a; b = b / np.linalg.norm(b)
    return np.column_stack([a, b, np.cross(a, b)])


def blade_vec(elev, az):
    """unit direction for (elevation, azimuth); az + = toward the character's left (mixamo.elev_az convention)"""
    e, a = np.radians(elev), np.radians(az)
    return np.array([-np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)])


def weapon_dir(T, RA):
    Rl = _RT(T) @ m1.Rx(RA[0]) @ m1.Rz(-RA[1]) @ m1.Ry(RA[2])
    return S._rg(Rl, W) @ np.array([0, 0, -1.0])


def aim(p, elev, az, arm=None, follow=True, tag=''):
    """blade exactly at (elev, az); the right arm takes the direction nearest the blocked one (its keyed swing/inward, or
    arm=(swing, inward) in torso space) on the cone the grip allows; twist comes out of it (R6 arms are square, so twist
    hardly shows). follow: LA becomes the hilt-IK twist reference (keep False when the left arm is blocked off the hilt)."""
    t = blade_vec(elev, az); RT = _RT(p['T'])
    sw0, inw0 = arm if arm is not None else p['RA'][:2]
    want = RT @ m1.Rx(sw0) @ m1.Rz(-inw0) @ DOWN
    g = m1.Rz(S.GRIP_ROLL) @ m1.Rx(-S.WEAPONS[W]['pitch']) @ np.array([0, 0, -1.0])
    c = float(g @ DOWN); s = np.sqrt(1 - c * c)
    u = np.cross(t, [0, 1.0, 0]) if abs(t[1]) < 0.99 else np.array([1.0, 0, 0])
    u /= np.linalg.norm(u); v = np.cross(t, u)
    ph = np.radians(np.arange(0, 360, 0.25))
    A = t[None] * c + s * (np.cos(ph)[:, None] * u + np.sin(ph)[:, None] * v)
    a = A[int(np.argmax(A @ want))]
    R = _frame(a, t) @ _frame(DOWN, g).T
    sw, b, tw = Rot.from_matrix(RT.T @ R).as_euler('XZY', degrees=True)
    q = {k: list(x) for k, x in p.items()}
    q['RA'][0], q['RA'][1], q['RA'][2] = float(sw), float(-b), float(tw)
    if follow: q['LA'] = [q['RA'][0], 38, 0, 0.6, q['RA'][4], 0.2]
    AIM_LOG.append((tag, round(elev, 1), round(az, 1), round(float(np.degrees(np.arccos(np.clip(a @ want, -1, 1)))), 1)))
    return q


def unwrap_keys(keys):
    """keep each arm angle within 180 deg of the previous key (the solver returns -180..180; a wrap would spin the arm)"""
    prev = None
    for _f, p, _e in keys:
        if prev is not None:
            for g in ('RA', 'LA'):
                for i in (0, 2):
                    while p[g][i] - prev[g][i] > 180: p[g][i] -= 360
                    while p[g][i] - prev[g][i] < -180: p[g][i] += 360
        prev = p
    return keys


# ------------------------------------------------------------------ clips (ref numbers: chest yaw/pitch, blade elev/az, arm swing/inward)
def idle_keys():
    """Great Sword Idle (ref 121 f, 2.0 s loop): two-handed guard, breathing only. Ref: chest yaw -5, pitch 23-25 (v1 18; v2 5:
    the user wants combat stances upright, U32), hips -16; blade 31 up, 36 right of forward (v2: 35 up, 8 right, the user's
    pick B, U34); hands together low in front of the hips. Inhale 0-48 (chest up a hair, blade tip lifts 1 deg), exhale 48-120."""
    g0 = aim(pose(), *GUARD_AIM, tag='idle0')
    g1 = aim(pose(T=[-9.2, 3.8, -1.2, 0, -0.02, 0], H=[8.5, 1.4], RA=[_, _, _, _, 0.11, _]), GUARD_AIM[0] + 1, GUARD_AIM[1] - 0.5, tag='idle48')   # breath = ref's 1.2 deg (critic r1)
    return m1.Loop(unwrap_keys([(0, g0, 'lin'), (48, g1, 'lin'), (120, g0, 'lin')]))


SIDE = dict(T=[-70, 5, 3, 0, 0.05, 0], H=[58, -6], RA=[56, -2, 0, 0.45, -0.18, 0.10],
            LF=[-0.17, 0, -0.71, -35], RF=[0.34, 0, 0.61, -72])
# v2 (user, 2026-10-05): torso 5 (was 10); feet 0.13 out / 0.3 and 0.2 forward of the hips in each leg's own frame, soles flat
# (the old 2.7-stud stance stood 15-19 deg off on the side edges)


def side_idle_keys():
    """2hand Idle (ref 287 f, 4.78 s loop): side-on guard, chest turned 75 right, hands at the right hip, blade 42-44 up
    pointing back-right (az -151), long stance. Two slow breaths (ref chest pitch 9 <-> 17, troughs f38/f180, peaks f105/f250):
    kept to +-2 deg and +-0.03 studs (U21). Head turned back to the front (the opponent)."""
    s0 = aim(pose(SIDE), 42, -151, tag='side0')
    lo = aim(pose(SIDE, T=[-71, 3, 2.5, 0, 0.075, 0], H=[59, -5]), 43, -152, tag='side38')
    hi = aim(pose(SIDE, T=[-69, 7, 3.5, 0, 0.025, 0], H=[57, -7]), 43.5, -151, tag='side105')
    return m1.Loop(unwrap_keys([(0, s0, 'lin'), (38, lo, 'lin'), (105, hi, 'lin'), (180, lo, 'lin'), (250, hi, 'lin'), (286, s0, 'lin')]))


def idle2_keys():
    """Great Sword Idle2 (ref 454 f, 7.57 s loop): an idle break with a look around. Guard (0-22) -> the left hand leaves
    the hilt, the body comes upright and the sword drops to the right side (56-80) -> looks around: turns right (160), all
    the way round to look behind over the right shoulder (200-230: ref chest -88..-93, hips -58, head -145) -> back past the
    front to look left (300: head +53) -> the sword swings up and round over the right side (345-372: blade 59 up,
    back-right) -> both hands on the hilt again (386) -> sweeps forward into the guard (398-453). Feet never move (ref).
    R6 changes: (1) the ref rests the blade 25-33 deg down with the arm hanging; with the fixed grip (blade 100 deg from the
    arm) the rest swings the arm 45 forward (15 in, 0.4 out off the thigh) and holds the blade out to the right side 26 down,
    5 behind square, tip ~0.5 off the floor (v2, user rating on v1: "Sword angle is pointing to the back too much"; v1
    trailed it back-right, 130 off the facing, 18 down; critic r1 before that: a level blade read like Roblox's lowered tool).
    (2) The one-block torso turns only to -68 (the hips' share of the look); the head turns the rest (-75) and the leg blocks
    pivot on the planted feet so they don't grind into each other. (3) The left arm leaves and rejoins the hilt through
    free poses outside the torso (critic r1: the IK blend eased through the default mirror pose, 0.5 deep in the torso)."""
    REST = dict(T=[-24, 3, 1, 0, -0.01, 0], H=[16, 0], RA=[-10, -14, 0, -0.4, -0.04, 0.0],      # arms 0.4 / 0.1 out: clear the thighs
                LA=[-8, -14, 0, 0.02, -0.04, 0.05], LF=GUARD['LF'], RF=GUARD['RF'])                   # (v2: the planted leg tops sit wider)
    rest = lambda **o: pose(REST, **o)
    piv = lambda k: dict(LF=[_, _, _, GUARD['LF'][3] - 30 * k], RF=[_, _, _, GUARD['RF'][3] - 28 * k])   # leg blocks pivot with the turn
    lower = lambda q, tag: aim(q, -26, q['T'][0] - 95, arm=(45, 15), follow=False, tag=tag)           # the rest hold (v2: to the side, see (1))
    K = [(0, aim(pose(), *GUARD_AIM, tag='i2_0')),
         (22, aim(pose(T=[-9, 4.5, -3, 0, -0.03, 0], H=[9, 1], RA=[44, _, _, _, 0.2, -0.7]), GUARD_AIM[0] - 1, GUARD_AIM[1] + 2, follow=False, tag='i2_22') | {'LA': [52, 18, 0, 0.1, 0.0, -0.55]}),   # v2: hands up / out over the lead thigh
         (40, aim(pose(T=[-17, 3.5, 0.5, 0, -0.02, 0], H=[14, 0], RA=[30, -10, _, -0.3, -0.2, -0.65]), 12, -42, follow=False, tag='i2_40') | {'LA': [22, -10, 0, -0.1, -0.12, -0.2]}),   # hand swings out-forward round the thigh
         (56, aim(rest(T=[-22, 4, 1, 0, 0.02, 0], RA=[18, -14, _, -0.25, -0.05, -0.3], LA=[16, -16]), -8, -117, arm=(22, 4), follow=False, tag='i2_56')),
         (80, lower(rest(T=[-25, 1, 0, 0, 0.04, 0], H=[14, -2], LA=[-10, -16]), 'i2_80')),
         (105, lower(rest(T=[-26, 0, 2, 0, 0.04, 0], H=[18, -2], LA=[-15, -10]), 'i2_105')),
         (145, lower(rest(T=[-27, 2.5, 5, 0, 0.03, 0], H=[20, 0], LA=[8, -15]), 'i2_145')),
         (160, lower(rest(T=[-40, 2, 5, 0, 0.03, 0], H=[18, 2], LA=[15, -11], **piv(0.3)), 'i2_160')),
         (180, lower(rest(T=[-55, -1, 2, 0, 0.04, 0], H=[-56, 2], LA=[2, -11], **piv(0.8)), 'i2_180')),
         (215, lower(rest(T=[-68, -3, 0, 0, 0.04, 0], H=[-75, 0], LA=[-6, -11], **piv(1.0)), 'i2_215')),
         (232, lower(rest(T=[-66, -3, -2, 0, 0.04, 0], H=[-75, 0], LA=[-8, -12], **piv(1.0)), 'i2_232')),
         (250, lower(rest(T=[-50, -1, -3, 0, 0.04, 0], H=[-37, -1], LA=[-12, -11], **piv(0.7)), 'i2_250')),
         (272, lower(rest(T=[-28, 0, -4, 0, 0.04, 0], H=[53, -2], LA=[-15, -9], **piv(0.2)), 'i2_272')),
         (300, lower(rest(T=[-12, 1, 1, 0, 0.03, 0], H=[65, -3], LA=[-14, -8]), 'i2_300')),
         (312, aim(rest(T=[-14.4, 1.2, 1.8, 0, 0.03, 0], H=[56, -3], RA=[_, _, _, -0.35], LA=[-11, -10]), 5, -110, arm=(30, 10), follow=False, tag='i2_312')),  # lifts clear of the right leg
         (330, aim(rest(T=[-18, 1.5, 3, 0, 0.03, 0], H=[38, -3], RA=[-1, -19], LA=[-7, -13]), 12, -35, follow=False, tag='i2_330')),
         (345, aim(rest(T=[-29, 1, 3, 0, 0.03, 0], H=[28, -4], RA=[20, -17], LA=[-6, -12]), 53, -59, follow=False, tag='i2_345')),
         (360, aim(rest(T=[-37, 3, 2, 0, 0.02, 0], H=[36, -5], RA=[45, -12], LA=[8, -20, 0, 0.0, -0.04, 0.0]), 59, -128, follow=False, tag='i2_360')),
         (372, aim(rest(T=[-37, 5.5, 0.5, 0, 0.0, 0], H=[36, 1], RA=[60, 0], LA=[38, -5, 0, 0.1, -0.1, -0.4]), 41, -148, follow=False, tag='i2_372')),
         (386, aim(pose(T=[-31, 4, -1, 0, -0.03, 0], H=[30, 0], RA=[62, 16, _, 0.35]), 37, -119, follow=False, tag='i2_386') | {'LA': [50, 15, 0, 0.1, -0.2, -0.45]}),   # inward detach eased in: socket clear
         (398, aim(pose(T=[-21, 4, -1, 0, -0.04, 0], H=[20, 0], RA=[56, 22, _, 0.45]), 40, -79, tag='i2_398')),
         (410, aim(pose(T=[-12, 4.5, 0.5, 0, -0.04, 0], H=[12, 1], RA=[50, 25]), 40, -46, tag='i2_410')),
         (428, aim(pose(T=[-3, 5, -0.5, 0, -0.04, 0], H=[4, 1.5], RA=[46, 19, _, _, 0.12]), 37, -24, tag='i2_428')),
         (440, aim(pose(T=[-4, 5.5, -2, 0, -0.04, 0], H=[5, 2], RA=[45, 15, _, _, 0.1]), 35, -12, tag='i2_440')),
         (453, aim(pose(), *GUARD_AIM, tag='i2_453'))]
    # f31: the left hand swings forward and out on its way off the hilt (critic r1); the other groups halfway f22 -> f40
    a_, b_ = K[1][1], K[2][1]
    k31 = {g: list(np.array(a_[g], float) * 0.5 + np.array(b_[g], float) * 0.5) for g in a_}
    k31['LA'] = [60, -10, 0, -0.1, 0.0, -0.7]
    K.insert(2, (31, k31))
    return unwrap_keys([(f, p, 'lin') for f, p in K])      # not periodic: the seam is the guard hold (PCHIP, no overshoot)


CLIPS, LH, TRAVEL, LOOPS, REF, NOTES, ANCHORS = {}, {}, {}, set(), {}, {}, {}
SOLE = set()      # U30: clips whose planted legs keep the sole level side to side (m1.SOLE_FLAT while they build) and flat fore-aft
PLANT_D = 7.0     # (m1.SOLE_D: soft dead zone, deg; the leg top slides <= 2 sin D instead) - user, 2026-10-05: "feet could be a bit more planted"
SIDE_SOFT = {'GS_Idle', 'GS_2hand_Idle', 'GS_Idle2', 'GS_Run', 'GS_RunBack', 'GS_StrafeRight', 'GS_Draw', 'GS_Sheath', 'GS_Turn180',
             'GS_RiseFromCrouch', 'GS_Slash', 'GS_HighSpinAttack', 'GS_JumpAttack', 'GS_Death'}
# ^ the greatsword set (made before U30, wide action stances): sideways eased by PLANT_D too (m1.SOLE_SIDE_D) instead of removed;
#   removing it slid leg tops up to 1.2 studs off the hips (strafe, rise, slash). The later sets keep U30's full removal.
LAG = {'H': 2, 'Tch': {2: 4}}


def add(name, keys, ref, lag=LAG, lh=None, loop=False, travel=None, note='', anchors=None):
    CLIPS[name] = (keys, lag)
    SOLE.add(name)                 # every clip keeps its planted soles flat (user, 2026-10-05: "feet ... more planted" -> "All of them")
    if note: NOTES[name] = note
    if anchors: ANCHORS[name] = anchors
    LH[name] = lh if lh is not None else [(0, keys[-1][0])]
    REF[name] = ref
    if loop: LOOPS.add(name)
    if travel is not None: TRAVEL[name] = travel


add('GS_Idle', idle_keys(), 'Great Sword Idle', loop=True, note='deliberate (user, v2): torso 5 vs 24, blade 35 up / 8 right vs 31 / 36, feet under the hips')
add('GS_2hand_Idle', side_idle_keys(), '2hand Idle', loop=True, note='deliberate: breaths +-2 deg (ref +-4, U21); torso 5 (user, v2), narrower stance (flat soles)')
add('GS_Idle2', idle2_keys(), 'Great Sword Idle2', lh=[(0, 34), (380, 453)], loop=True,
    note='deliberate: torso turns to -68 not -93 (head turns the rest); torso up 0.1 in the rest (leg tops); no hip drift (in place);\n'
         'v2 (user): guard upright, blade 35 up / 8 right; the rest holds the blade out to the side (v1 trailed it back)')


# ------------------------------------------------------------------ shared helpers for clip modules (gs_*.py)
BUILDERS = {}     # name -> function returning world frames (before the hilt / weapon passes); CLIPS[name] then only lists key frames
WEAPON_FN = {}    # name -> function(f, P, n) returning (grip point, blade dir, edge dir) to override the hand-held sword, or None


class Pose(dict):
    """a frame (part -> (centre, rotation)); .weapon = (G, d, e) when the sword is not where the right hand holds it"""
    weapon = None


_grip_axes_hand = S.grip_axes
_weapon_matrix_hand = S.weapon_matrix


def _grip_axes(P, w):
    wp = getattr(P, 'weapon', None)
    return wp if wp is not None else _grip_axes_hand(P, w)


def _weapon_matrix(P, w):
    wp = getattr(P, 'weapon', None)
    if wp is None: return _weapon_matrix_hand(P, w)
    G, d, e = wp; Rg = np.column_stack([np.cross(e, d), -e, -d])
    Rw = Rg @ S.M_MODEL[w] * S.STUD
    out = np.eye(4); out[:3, :3] = Rw; out[:3, 3] = G - Rw @ np.array([0, 0, S.GRIP_Z[w]]); return out


S.grip_axes = _grip_axes            # slam2's weapon_points / strike_point / weapon_in_body and the sheets all go through these
S.weapon_matrix = _weapon_matrix


def arm_part(T, RT, side, v):
    """R6 arm placement for torso (T, RT) and [swing, inward, twist, ox, oy, oz] (m1.build's formula)"""
    s = 1 if side == 'R' else -1
    sw, inw, tw, ox, oy, oz = v
    Rl = RT @ m1.Rx(sw) @ m1.Rz(-s * inw) @ m1.Ry(tw)
    return T + RT @ (m1.JOINT['RA' if s > 0 else 'LA'] + np.array([-s * ox, oy, oz])) + Rl @ np.array([s * 0.5, -0.5, 0]), Rl


def periodic(keys, n):
    """per-frame values (n + 1 rows, last = first) from (frame, values) keys on a loop of n frames; the last key is frame n"""
    from scipy.interpolate import CubicSpline
    return CubicSpline([k[0] for k in keys], np.array([k[1] for k in keys], float), axis=0, bc_type='periodic')(np.arange(n + 1))


# sword on the back (draw / sheath): hilt above and behind the right shoulder, blade diagonal down to the left hip, flat on the
# back (the Draw reference starts with the blade 41 deg down pointing back-left from a hand above the right shoulder)
# v4 (2026-10-05, movement set): v3 (0.95, 1.05, 0.62) / 50 deg was chosen with a gate that silently skipped the crossguard for
# the set's sword ('GreatswordSet'); with the crossguard its upper quillon went 0.11 / 0.21 into the arrogant and feral heads.
# v4 moves the sword 0.1 further back and tilts its lower blade away (0.12): heads, walk and run legs clear (run v5 -0.25, walk
# proxy -0.1, GS_Walk_* ~0), the sheathed idles' arms within ~0.06. Cost: the blade leans off the back, ~0.6 at its bottom.
# v2 (1.05, 1.0, 0.62) / 37 deg: the left leg's back swing went through the lower blade (walk 0.32, run v5 0.14).
# v1 (0.75, 1.35, 0.85) / (-0.55, -0.83, 0.05) floated 0.34-0.54 off the back. Searches: scratchpad mount/grid2-4*.py.
# In game this is the one weld (Torso -> sword) every clip shares.
BACK_GRIP = np.array([1.05, 1.0, 0.72])                        # torso space (x right, y up, z back)
BACK_DIR = np.array([-0.719, -0.695, 0.12]) / np.linalg.norm([-0.719, -0.695, 0.12])   # 46 deg off vertical, lower blade tilted 6.8 deg off the back


def back_axes(P):
    T, RT = P['Torso']
    d = RT @ BACK_DIR; e = np.cross(d, RT @ np.array([0, 0, 1.0])); e /= np.linalg.norm(e)
    return T + RT @ BACK_GRIP, d, e


def back_mount(ranges, blend=4):
    """WEAPON_FN for clips that take the sword from / put it on the back: on the back over each (f0, f1) range (inclusive),
    blended with the hand over `blend` frames at range ends inside the clip (so a grab or a release never pops)"""
    def fn(f, P, n=None):
        k = 0.0
        for a, b in ranges:
            if a <= f <= b:
                ua = 1.0 if a == 0 else min(1.0, (f - a + 1) / blend)
                ub = 1.0 if (n is not None and b >= n - 1) else min(1.0, (b - f + 1) / blend)
                u = min(ua, ub); k = max(k, u * u * (3 - 2 * u))
        if k <= 0: return None
        Gh, dh, eh = _grip_axes_hand(P, W); Gb, db, eb = back_axes(P)
        if k >= 1: return Gb, db, eb
        q = Slerp([0, 1], Rot.from_matrix([np.column_stack([np.cross(eh, dh), eh, dh]), np.column_stack([np.cross(eb, db), eb, db])]))(k).as_matrix()
        return Gh + (Gb - Gh) * k, q[:, 2], q[:, 1]
    return fn


def _leg_depth(q):
    """deepest leg top centre inside the torso block for one pose (the clipping gate's measure), under the current m1 flags"""
    m1._PCH.clear(); P = m1.build([(0, q, 'lin')], N=0)[0]; m1._PCH.clear()
    c, R = P['Torso']; out = 0.0
    for leg in ('Left Leg', 'Right Leg'):
        d = np.array([1.0, 1.0, 0.5]) - np.abs(R.T @ (P[leg][0] + P[leg][1] @ np.array([0, 1.0, 0]) - c))
        out = max(out, float(d.min()) if (d > 0).all() else 0.0)
    return out


def lift_keys(keys, tol=0.12, ends=6, start=True):
    """contact solve for dense per-frame keys [(f, pose, ease)] (v2, 2026-10-05: the upright guard brings the hip sockets 0.05
    lower and the feet under them, so a rigid leg stepping from / onto a guard spot pushes its top into the torso): where a leg
    top would sit deeper than tol, the torso (head and arms ride on it) rises just enough, smoothed and never below the need,
    eased to 0 over `ends` frames at both ends (they are exact stances; start=False: the first frame isn't one, it may rise too).
    Call it inside the clip's builder (m1's sole flags)."""
    from scipy.ndimage import maximum_filter1d, gaussian_filter1d
    n = len(keys); need = np.zeros(n)
    def up(q, dy): r = {g: list(v) for g, v in q.items()}; r['T'][4] += dy; return r
    for i, (f, q, e) in enumerate(keys):
        if _leg_depth(q) <= tol: continue
        lo, hi = 0.0, 0.8
        for _i in range(12):
            mid = (lo + hi) / 2
            if _leg_depth(up(q, mid)) <= tol: hi = mid
            else: lo = mid
        need[i] = hi
    lift = np.maximum(gaussian_filter1d(maximum_filter1d(need, 7, mode='nearest'), 2.5, mode='nearest'), need)
    lift *= np.interp(np.arange(n), [0, ends, n - 1 - ends, n - 1], [0 if start else 1, 1, 1, 0])
    lift_keys.last = lift
    return [(f, up(q, float(lift[i])), e) for i, (f, q, e) in enumerate(keys)]


# ------------------------------------------------------------------ per-frame passes
def len_of(name): return CLIPS[name][0][-1][0] + 1


BLEND = 12


def _on_hilt(name, f):
    """0..1: how much the left hand is on the hilt at frame f (BLEND f eases at the inner ends of each LH range: 6 f
    snapped the hand off at 23 deg/f)"""
    n, best = len_of(name), 0.0
    for a, b in LH[name]:
        if a <= f <= b:
            ua = 1.0 if a == 0 else min(1.0, (f - a + 1) / BLEND)
            ub = 1.0 if b >= n - 1 else min(1.0, (b - f + 1) / BLEND)
            u = min(ua, ub); best = max(best, u * u * (3 - 2 * u))
    return best


def untwist_right(P):
    """R6 shoulders pivot at the arm's inner face, so a twist about the arm's long axis swings the whole arm round that
    edge (twist -120 put the arm 0.2 inside the torso). aim() leans on twist, so the right arm turns about its own centre
    line instead: same orientation, centre moved back to where the untwisted arm would be (a detach offset, U6)."""
    T, RT = P['Torso']; c, Rl = P['Right Arm']
    sw, b, tw = Rot.from_matrix(RT.T @ Rl).as_euler('XZY', degrees=True)
    Rn = RT @ m1.Rx(sw) @ m1.Rz(b)
    P['Right Arm'] = (c + (Rn - Rl) @ np.array([0.5, -0.5, 0]), Rl)



def frames(name, report=None):
    old = m1.SOLE_FLAT, m1.SOLE_D, m1.SOLE_SIDE_D
    m1.SOLE_FLAT, m1.SOLE_D = True, PLANT_D       # every clip, however it registered (user: "All of them"); SOLE lists them for the sets
    m1.SOLE_SIDE_D = PLANT_D if name in SIDE_SOFT else 0.0
    try:
        if name in BUILDERS:
            fr = BUILDERS[name]()
        else:
            keys, lag = CLIPS[name]
            m1._PCH.clear()
            fr = m1.build(keys, lag)
    finally:
        m1.SOLE_FLAT, m1.SOLE_D, m1.SOLE_SIDE_D = old
    for P in fr: untwist_right(P)
    for i, P in enumerate(fr):
        k = _on_hilt(name, i)
        if k <= 0: continue
        free = P['Left Arm']
        G, d, e = S.grip_axes(P, W)
        o = S.overhead(P, W)
        det = S.left_hand(P, G + d * (o * S.WEAPONS[W]['gap_up'] - (1 - o) * S.WEAPONS[W]['gap']))
        if k < 1:
            (c0, R0), (c1, R1) = free, P['Left Arm']
            q = Slerp([0, 1], Rot.from_matrix([R0, R1]))(k).as_matrix()
            P['Left Arm'] = (c0 + (c1 - c0) * k, q)
        if report is not None: report.setdefault('left_detach', []).append(float(np.linalg.norm(det)))
    fr = [Pose(P) for P in fr]
    if name in WEAPON_FN:
        n = len(fr)
        for i, P in enumerate(fr):
            P.weapon = WEAPON_FN[name](i, P, n)
    return fr


def weapon_track(name):
    """per-frame 4x4 Roblox-world placement of the greatsword model (for the Blender preview action W_<clip>)"""
    return [S.weapon_matrix(P, W) for P in frames(name)]


if __name__ == '__main__':
    # self-check: aim() puts the blade where it was asked, and the arm Euler decomposition rebuilds the solved rotation
    p = aim(pose(), *GUARD_AIM)
    assert abs(np.degrees(np.arccos(np.clip(weapon_dir(p['T'], p['RA']) @ blade_vec(*GUARD_AIM), -1, 1)))) < 0.05
    g = m1.Rz(S.GRIP_ROLL) @ m1.Rx(-PITCH) @ np.array([0, 0, -1.0])
    assert abs(np.degrees(np.arccos(g @ DOWN)) - THETA) < 0.01
    print('grip pitch %.2f -> blade %.1f deg from the arm' % (PITCH, THETA))
    for row in AIM_LOG: print('  aim', row)
    for nm in CLIPS:
        rep = {}; fr = frames(nm, rep)
        wib = max(S.weapon_in_body(P, W) for P in fr)
        print(nm, len(fr), 'f', 'loop' if nm in LOOPS else '', 'weapon in body max %.2f' % wib,
              'left detach max %.2f' % max(rep.get('left_detach', [0])))
