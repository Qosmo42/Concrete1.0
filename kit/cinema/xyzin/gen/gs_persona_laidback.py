"""GS_Idle_LaidBack: the laid-back greatsword idle (personality set phase 1). Main reference 'Great Sword Idle2' f80-300.

    python critic/gs_review.py gs_persona_laidback GS_Idle_LaidBack ../persona        (PYTHONPATH=gen:ref:critic)
    python gen/gs_persona_laidback.py                                                 (self-check)

Blocked by eye from the reference's relaxed section (U26: nothing is driven from the Mixamo joints). Ref there: chest
upright (pitch -1) and turned right (-23..-28), head 18 down and tilted 4-8 to its left, looking forward past the chest
(+24 vs it), arms hanging, left hand off, weight 0.57-0.6 toward the right foot with the left foot forward, the sword in the
right hand lowered beside the right leg (blade 25-35 down, back-right); then a slow look back over the right shoulder
(ref f160-240: chest to -92, head to -147, weight onto the right foot 0.72, roll to the right) and back.

R6: 5.0 s loop (300 f), two slow breaths (2.5 s). Stance: weight sunk on the right hip (torso over the right leg, leaning
6 deg onto it) with the head counter-tilted 13 the other way, the left leg forward on its heel and turned out (deliberate
heel rest, toe up 8-11), shoulders dropped, the left arm hanging, the sword's tip resting on the floor out to the right (v2; v1 behind-right) (the
sword's weight is on the floor, not in the hand). One character action: a lazy glance over the right shoulder, the head
leads, the torso follows a little and the weight settles further onto the right foot; before it the head sinks a little.

Module helpers (no shared file touched): the head roll (the pose model has none) is applied in the builder; the tip pin
(_pin_tip) keeps the resting tip planted on one spot of the floor (the right arm turns about its shoulder and slides
<= 0.08; the blade keeps its fixed 100 deg to the arm).
"""
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial.transform import Rotation as Rot

from gsword import *          # noqa: F401,F403
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G
import m1
import slam2 as S

NAME = 'GS_Idle_LaidBack'
N = 300                                      # 5.0 s loop at 60 fps


def foot(T, lx, lz, lyaw):
    """world foot target [x, 0, z, yaw] from a spot in the torso's ground frame (lx right, lz back) and a yaw vs the torso"""
    c, s_ = np.cos(np.radians(T[0])), np.sin(np.radians(T[0]))
    return [T[3] + lx * c + lz * s_, 0, T[5] - lx * s_ + lz * c, T[0] + lyaw]


# rest pose (exhaled). Torso turned right like the ref (-24), upright (-2), leaning 6 onto the right leg and shifted 0.26
# toward the right foot (0.63 of the way from the left foot; ref 0.57-0.6, a held weight shift); head looking forward past
# the chest (+16), 18 down (H pitch + = chin up in m1), tilted 13 to its left (ref 18 down, 4-8 left of a chest rolled ~2
# left); right arm forward and a little across (the fixed grip: see NOTE), 0.3 out off the thigh and 0.2 down (v2); left arm hanging straight down a little
# behind (ref -10..-17), slid 0.24 out and dropped 0.12 (loose shoulder, clear of the hip); feet under the hips (narrow,
# U30), the left one 0.42 forward. The feet are placed for the torso at x 0.14, then the torso shifts over the right foot.
FEET_T = [-24, -2, -4, 0.14, -0.02, 0.03]
RT_ = [-24, -2, -6, 0.26, -0.02, 0.03]
REST = dict(T=RT_, H=[16, -18], RA=[42, 15, 0, -0.3, -0.2, 0], LA=[-8, 5, 0, -0.24, -0.12, 0.05],
            LF=foot(FEET_T, -0.68, -0.42, 10), RF=foot(FEET_T, 0.5, -0.07, -2))   # right sole flat (critic r3: it stood on its toe edge)
HEAD_ROLL = 13                               # deg, + = top to its left (with the lean: ~9 left in the world, ref ~9)
# full inhale: chest up and back a little, the head rises with it, shoulders up 0.1, the hanging left arm swings 6 forward
# and 3 out (critic r2: the holds read frozen, the quietest second moved 0.052 vs 0.09-0.12 in the R6 reference idles)
BREATH = dict(T=[0, -1.5, 0, 0, 0.02, 0], H=[0, 1.0], RA=[0, 0, 0, 0, 0.10, 0], LA=[6, -3, 0, 0, 0.10, 0])
DROOP = dict(H=[3, -3])                      # held rest before the glance: the head drifts 3 left and sinks 3 more
# the lazy glance (the ref's look back, done lazily): the head turns 56 further right (world ~-75; ref -147), chin up 5,
# the tilt eases from 13 to 4.5 left (critic r3: flipping it 18 toward the look tipped the top of the head at the game
# camera and read chin-up; the ref tilts toward the look); the torso follows 6 (ref -65), leans back 1.5 and 1.5 more
# onto the right (ref roll +6 -> -3), weight 0.03 further over the right foot (ref 0.57 -> 0.72)
GLANCE_H = dict(H=[-56, -2])
GLANCE_T = dict(T=[-6, -1.5, -1.5, 0.03, 0, 0])
GLANCE_ROLL = -8
BLADE_AZ = -100                              # world azimuth of the resting blade: out to the right side (v2, user rating on v1:
                                             # "sword is pointed WAYYY too far back"; v1 -145, ref -104..-129, see NOTE)
TIP_Y = 0.01                                 # the tip's edge rests on the floor


def breath(f):
    """exhaled at 0/150, full at 75/225; the last exhale ends at 285 so every lagged channel is home at the seam"""
    if f <= 225: return 0.5 - 0.5 * np.cos(2 * np.pi * f / 150)
    return 0.5 + 0.5 * np.cos(np.pi * min(f - 225, 60) / 60)


# (frame, droop, head glance, torso glance), all 0..1: droop 0-80, the head turns 90-160 and the torso follows ~15 f
# behind, held to 200 with a small drift, the head leads the way back (200-270); the torso is home by 270 so its lagged
# pitch/roll/sway (LAG) settle before the seam
GLANCE = [(0, 0, 0, 0), (75, 1, 0, 0), (80, 1, 0, 0), (110, 0.6, 0.3, 0.08), (140, 0.1, 0.8, 0.5), (150, 0.03, 0.92, 0.7),
          (160, 0, 1.0, 0.85), (200, 0, 1.06, 1.03), (220, 0, 0.8, 1.0), (225, 0, 0.7, 0.97), (245, 0, 0.3, 0.6),
          (270, 0, 0, 0), (285, 0, 0, 0), (N, 0, 0, 0)]
HR_KEYS = [(f, HEAD_ROLL + gh * GLANCE_ROLL) for f, _dr, gh, _gt in GLANCE]
# the hanging left arm trails by 0.1 s; the torso's pitch, roll and side sway trail its turn by 8 / 20 / 30 f (critic r2:
# roll and sway moved in lockstep with the yaw, correlation 0.995)
LAG = dict(G.LAG, LA=6, Tch={1: 8, 2: 20, 3: 30})


def layer(b, dr, gh, gt, spec=None):
    base, *lays = spec or (REST, BREATH, DROOP, GLANCE_H, GLANCE_T)
    p = {k: list(v) for k, v in base.items()}
    for d, w in zip(lays, (b, dr, gh, gt)):
        for grp, v in d.items():
            p[grp] = [x + w * y for x, y in zip(p[grp], v)]
    return pose(p)


def _rest_on_floor(p, tag):
    """aim() the blade at BLADE_AZ with the elevation (bisection) that sets its lowest edge on the floor"""
    lo, hi = -40.0, -10.0
    for _ in range(30):
        el = 0.5 * (lo + hi)
        q = aim(p, el, BLADE_AZ, follow=False); G.AIM_LOG.pop()
        m1._PCH.clear(); P = m1.build([(0, q, 'lin'), (1, q, 'lin')])[0]; G.untwist_right(P)
        lo, hi = (el, hi) if S.weapon_points(P, G.W)[:, 1].min() < TIP_Y else (lo, el)
    return aim(p, el, BLADE_AZ, follow=False, tag=tag)


def keys():
    return unwrap_keys([(f, _rest_on_floor(layer(breath(f), dr, gh, gt), f'lb{f}'), 'lin') for f, dr, gh, gt in GLANCE])


def _tip(P):
    Gp, d, _e = S.grip_axes(P, G.W)
    return Gp + d * S.WEAPONS[G.W]['tip']


PIN_SLIDE = []                               # per-frame arm slide of the last build (studs, for the report)


def _pin_tip(fr):
    """the tip stays on the spot where it rests at f0 (between keys, and while the torso breathes and turns, it would drift
    ~0.3 and dip under the floor). Per frame, on the arm as gsword.frames will leave it (untwisted): turn the whole right
    arm with the sword about its shoulder toward the spot, slide it the rest of the way (the shoulder comes closer to the
    tip when the torso turns: a small detach, U6) and sit the edge on the floor. Rigid moves only (blade stays 100 deg)."""
    target = None; PIN_SLIDE.clear()
    for P in fr:
        T, RT = P['Torso']; piv = T + RT @ S.SH_R
        U = dict(P); G.untwist_right(U)
        if target is None: target = _tip(U)
        c, R = U['Right Arm']; Rq = S._align(_tip(U) - piv, target - piv)
        c, R = piv + Rq @ (c - piv), Rq @ R
        U['Right Arm'] = (c, R); mv = target - _tip(U)
        U['Right Arm'] = (c + mv, R); mv[1] += TIP_Y - S.weapon_points(U, G.W)[:, 1].min()
        c = c + mv; PIN_SLIDE.append(float(np.linalg.norm(mv)))
        sw, b, _tw = Rot.from_matrix(RT.T @ R).as_euler('XZY', degrees=True)      # undo the shift untwist_right adds back
        P['Right Arm'] = (c - (RT @ m1.Rx(sw) @ m1.Rz(b) - R) @ np.array([0.5, -0.5, 0]), R)
    return fr


def _build(name=NAME, hr_keys=None, pin=True):
    """m1.build + the tip pin (sword in hand) + the head roll (pivot at the neck, same lag as the head's yaw/pitch)"""
    keys_, lag = G.CLIPS[name]
    m1._PCH.clear()
    fr = m1.build(keys_, lag)
    if pin: fr = _pin_tip(fr)
    hr_keys = hr_keys or HR_KEYS
    f = np.array([k[0] for k in hr_keys], float); v = np.array([k[1] for k in hr_keys], float)
    hr = PchipInterpolator(np.r_[f[0] - 6, f, f[-1] + 6], np.r_[v[0], v, v[-1]])      # flat ends like m1's keys
    for i, P in enumerate(fr):
        T, RT = P['Torso']; _c, RH = P['Head']
        Rr = RH @ m1.Rz(float(hr(min(max(i - lag.get('H', 0), 0), N))))
        P['Head'] = (T + RT @ np.array([0, 1.0, 0]) + Rr @ np.array([0, 0.5, 0]), Rr)
    return fr


NOTE = ('fixed 100-deg grip: R arm 43 fwd, 32 in, 0.3 out / 0.2 down; blade az -100, out to the side (v2, user: v1 -145 "WAYYY too far back"; ref -104..-129)\n'
        'yaw stops at -30 (ref -92): the head leads the look; a one-block torso cannot twist the chest against the hips')
G.add(NAME, keys(), 'Great Sword Idle2', lag=LAG, lh=[], loop=True, anchors=[(80, 0), (299, 299)], note=NOTE)
G.SOLE.add(NAME)
G.BUILDERS[NAME] = _build


# ------------------------------------------------------------------ GS_Sheathed_LaidBack: the same idle, sword on the back
# User (2026-10-05): "Now do them with the sword on the back." The greatsword hangs on the set's back mount for the whole
# loop (hilt above the right shoulder, blade diagonally down to behind the left hip: G.back_mount, the mount GS_Draw starts
# from), so both hands are free. Same footprint, lean and hip shift as GS_Idle_LaidBack. Free hands make the read: the left
# hand rests on the back of the head (elbow up, the hand at the nape, clear of the hilt on the right), the right arm hangs
# loose. Head tilted toward the lean (lolled, not counter-tilted: the raised left arm is on the other side). One action:
# a lazy neck stretch with the same beats as the armed glance; the head lolls further right and turns a little, the torso
# leans into it and the free right shoulder rolls up and back, then everything sinks back. Refs: Idle2 f80-300 (posture),
# 'Unarmed Equip Over Shoulder' f0 (unarmed hanging arms, hands 1.94 below the shoulders) and f40-56 (where a hand goes
# behind the head toward a back hilt).
NAME_S = 'GS_Sheathed_LaidBack'
# critic r2 (back mount v2, sword resting on the back): the raised left arm comes up more vertical and further inward, slid
# 0.2 out and 0.4 back so it no longer sits 0.49 inside the upper back; the right arm hangs 4 out and 0.1 off the side,
# clear of the crossguard's lower quillon just behind it
REST_S = dict(T=RT_, H=[10, -14], RA=[-2, -4, 0, -0.1, -0.12, 0.05], LA=[-175, 40, -86.4, -0.2, -0.1, 0.4],
              LF=REST['LF'], RF=REST['RF'])
HEAD_ROLL_S = -6                             # with the lean: ~12 to the right in the world
# full inhale: as the armed idle, the loose right arm swings 8 and drifts 3 out, the raised left elbow lifts (quietest
# second 0.094 studs vs 0.09-0.12 in the R6 reference idles)
BREATH_S = dict(T=[0, -1.5, 0, 0, 0.02, 0], H=[0, 1.0], RA=[8, -3, 0, 0, 0.12, 0], LA=[2, 0, 0, 0, 0.08, 0])
DROOP_S = dict(H=[3, -3])
STRETCH_H = dict(H=[-15, 0])
STRETCH_T = dict(T=[-4, -1, -2, 0.03, 0, 0], RA=[0, 0, 0, 0, 0.08, 0.05], LA=[0, 0, 0, 0, 0.05, 0])   # shoulder rolls up, back
STRETCH_ROLL = -14
SPEC_S = (REST_S, BREATH_S, DROOP_S, STRETCH_H, STRETCH_T)
HR_KEYS_S = [(f, HEAD_ROLL_S + gh * STRETCH_ROLL) for f, _dr, gh, _gt in GLANCE]


def keys_s():
    return [(f, layer(breath(f), dr, gh, gt, SPEC_S), 'lin') for f, dr, gh, gt in GLANCE]


NOTE_S = ('sword on the back (back_mount, whole loop); left hand behind the head, right arm loose; action = lazy neck stretch '
          '(head 15 + roll 14, torso 4) on the glance beats')
G.add(NAME_S, keys_s(), 'Great Sword Idle2', lag=LAG, lh=[], loop=True, anchors=[(80, 0), (299, 299)], note=NOTE_S)
G.SOLE.add(NAME_S)
G.WEAPON_FN[NAME_S] = G.back_mount([(0, N)])
G.BUILDERS[NAME_S] = lambda: _build(NAME_S, HR_KEYS_S, pin=False)


if __name__ == '__main__':
    import gs_review as R
    import critic_tools as ct
    fr = G.frames(NAME)
    tips = np.array([_tip(P) for P in fr]); low = np.array([S.weapon_points(P, G.W)[:, 1].min() for P in fr])
    assert np.abs(tips - tips[0])[:, [0, 2]].max() < 1e-6 and np.abs(low - TIP_Y).max() < 1e-6, 'tip off its spot'
    assert max(np.abs(fr[0][k][0] - fr[N][k][0]).max() for k in fr[0]) < 2e-3, 'loop seam'
    so = R.sole(fr)
    assert so['ok'] and all(so[k]['tilt_max'] <= 3 and so[k]['top_slide'] <= 0.25 for k in ('Left Leg', 'Right Leg')), so
    assert ct.clipping(fr)['legs_crossing'] <= 0.05 and max(S.weapon_in_body(P, G.W) for P in fr) <= 0.05
    dev = max(a[-1] for a in G.AIM_LOG if a[0].startswith('lb'))
    print(NAME, len(fr), 'f ok; arm slide max %.3f, aim dev max %.1f' % (max(PIN_SLIDE), dev))
    fr = G.frames(NAME_S); so = R.sole(fr)                                  # sheathed: the sword stays on the back
    assert all(P.weapon is not None for P in fr) and R.weapon_in_arms(fr, G.W)[0] <= 0.05
    assert max(S.weapon_in_body(P, G.W) for P in fr) <= 0.05 and so['ok'] and ct.clipping(fr)['legs_crossing'] <= 0.05
    assert max(np.abs(fr[0][k][0] - fr[N][k][0]).max() for k in fr[0]) < 2e-3, 'loop seam'
    print(NAME_S, len(fr), 'f ok')
