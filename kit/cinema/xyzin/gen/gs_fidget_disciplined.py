"""GS_Fidget_Disciplined_blocking (idle fidget variants, BLOCKING pass, 2026-10-16): the disciplined soldier's sheathed idle
(`GS_Sheathed_Disciplined`, gs_persona_disciplined.py) gets one Animate idle variant: a SENTRY SCAN. Stepped key poses only
(no breakdowns, no spline): for the user's blocking review (SKILL "Blocking first"); the spline pass comes after approval.

Why this action: the base loop's character action is already a hilt check (f120-240), so the fidget must be something else.
BRIEF_personas, Disciplined: "the soldier who waits. Calm regular breath, nothing else moves much"; high status = "head
moves only slightly" (improwiki via the brief). A sentry glances left, then right, and comes back to front: economical, the
torso stays square and still (it turns only 3-4 deg with the head), the arms never move off their stance (they ride the
torso), so the hands stay well clear of the sheathed sword on the back. Candidate "B. Short sentry scan" of
reference/notes/idle/gesture_catalogue.md.

Timing (U26: the references only TIME this; every pose is blocked by eye):
  - G1 = haynob `Idle(LowHP)_Long` double head glance (gesture_catalogue G1, contact sheet 01): out 0.28 s / hold L 0.55 s /
    cross 0.28 s / hold R 1.33 s / back 0.33 s, used at 1.0x (ratio 1 : 1.96 : 1 : 4.75 : 1.18). At 60 fps: 17 / 33 / 17 /
    80 / 20 f. G1's quick turns are kept: a sentry's look is crisp, and the stillness of the holds is what reads disciplined.
  - haynob `ldle2` (reference/notes/idle/haynob_ldle2.md), the exact stock-Animate variant: no lead-in on the base pose
    (it moves from f0), the hold almost frozen (a slow drift, not wiggles), and it ends STILL on the base pose 0.33 s
    (20 f) before "End". So: base lands f167, held to the End key f187 (0.33 s).
  Clip length 187 f = 3.12 s (ldle2 is 6.5 s with a two-beat gesture; ours is one beat).

Keys (60 fps; key = the frame the pose is REACHED, so each move's travel time is the gap before its key; deltas vs the base
frame-0 pose B; head yaw is relative to the torso, + = the character's left):
  K1 f0    B                      exactly GS_Sheathed_Disciplined frame 0 (sampled from its own curves and lags, below)
  K2 f17   look L                 torso yaw +3, head yaw +32 (world ~35 left), eyes level; half an inhale (torso +0.02,
                                  shoulders +0.03): the breath rides the scan, calm and regular
  K3 f50   look L, moving hold    head +2 further (34), full inhale (torso +0.04, chest 0.3 up, shoulders +0.06): the drift
                                  that keeps the hold alive (ldle2's hold drifts the head ~8 deg; ours 2)
  K4 f67   look R                 torso yaw -4, head yaw -28 (world ~32 right), exhaled to B's height
  K5 f147  look R, moving hold    head 2 further (-30), chin 1 down, exhale a hair past rest (torso -0.005): checked, settled
  K6 f167  B                      back to front, square
  K7 f187  B  ("End")             the 0.33 s still tail; last frame = first frame (loop seam), Animate cuts here (0.0 s)
Amplitudes vs G1 (head +47 / -29, torso +3 / -8.5 around its base): ours head ~35 / ~32 world, torso +3 / -4, kept under
G1 because the high-status cue is "head moves only slightly"; the scan still has to read from the in-game back camera.

Blocking mechanism: `stepped()` below holds each key pose on every frame up to the next key, then the pose changes in ONE
60 fps frame (a constant/"stepped" curve, as in Moon Animator / Blender constant interpolation). It builds dense per-frame
keys (every frame keyed), so m1's PCHIP never interpolates between poses. Unlike dance2.stepped (2-frame snap through the
spline) this is a true hold-and-pop: the pops are expected to fail cut-U3 / speed gates inside the clip; they are not
smoothed in the blocking pass. No lags (SLAG) on the keys: lags are a spline-pass job.

Deliberate: frame 0 / the last frame are the base's BUILT frame 0, which is not SSTANCE itself: the base's SLAG samples torso
pitch 4 f early, so its frame 0 has a hair of the inhale in it. `base_f0()` re-samples GS_Sheathed_Disciplined's own key
curves exactly as gs_persona_disciplined.build does at f=0, so the cut base -> variant -> base matches to float precision.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator
from gsword import *
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # same build flags as the base module (gs_persona_disciplined), so frame 0 builds identically
import gsword as G, m1
import gs_persona_disciplined as D

NAME = 'GS_Fidget_Disciplined_blocking'
BASE = D.SNAME                                  # 'GS_Sheathed_Disciplined'
END = 187


def base_f0():
    """the pose dict of GS_Sheathed_Disciplined's frame 0, sampled the way gs_persona_disciplined.build samples it (periodic
    PCHIP over its keys, each group shifted by its SLAG, torso pitch / roll by SLAG['Tch'])"""
    K = G.CLIPS[BASE][0]; N = K[-1][0]; lag = D.SLAG; f = 0
    x = np.array([k[0] for k in K[:-1]], float)
    cur = {g: PchipInterpolator(np.r_[x - N, x, x + N], np.tile([k[1][g] for k in K[:-1]], (3, 1)), axis=0) for g in m1.GROUPS}
    p = {g: [float(v) for v in cur[g]((f - lag.get(g, 0) * (g != 'T')) % N)] for g in m1.GROUPS}
    for i, l in lag['Tch'].items(): p['T'][i] = float(cur['T']((f - l) % N)[i])
    return p


def k(B, T=(0,) * 6, H=(0, 0), RA=(0,) * 6, LA=(0,) * 6):
    """a key as deltas on the base pose B (feet untouched: planted)"""
    p = {g: list(v) for g, v in B.items()}
    for g, dv in (('T', T), ('H', H), ('RA', RA), ('LA', LA)): p[g] = [a + b for a, b in zip(p[g], dv)]
    return p


def keys():
    B = base_f0()
    half_in = dict(RA=(0, 0, 0, 0, 0.03, 0), LA=(0, 0, 0, 0, 0.03, 0))
    full_in = dict(RA=(0, 0, 0, 0, 0.06, 0), LA=(0, 0, 0, 0, 0.06, 0))
    K = [(0, B),
         (17, k(B, T=(3, -0.15, 0, 0, 0.02, 0), H=(32, 0.15), **half_in)),           # look L
         (50, k(B, T=(3, -0.3, 0, 0, 0.04, 0), H=(34, 0.3), **full_in)),             # moving hold: head drifts on, full inhale
         (67, k(B, T=(-4, 0, 0, 0, 0, 0), H=(-28, 0))),                               # look R, exhaled
         (147, k(B, T=(-4, 0.1, 0, 0, -0.005, 0), H=(-30, 0.9))),                     # moving hold: a hair further, chin 1 down
         (167, B),                                                                    # front, square
         (END, B)]                                                                    # still tail -> "End"
    return K


def stepped(K):
    """blocking: every frame keyed with the pose of the last key at or before it (hold, then a one-frame pop)"""
    out, j = [], 0
    for f in range(K[-1][0] + 1):
        while j + 1 < len(K) and K[j + 1][0] <= f: j += 1
        out.append((f, {g: list(v) for g, v in K[j][1].items()}, 'lin'))
    return out


def build():
    m1._PCH.clear()
    return m1.build(stepped(KEYS))


KEYS = keys()
G.add(NAME, [(f, p, 'lin') for f, p in KEYS], 'Great Sword Idle', lag={}, lh=[], loop=True, anchors=[(0, 0), (0, END)],
      note='BLOCKING (stepped, one-frame pops between keys: not smoothed until the user approves the poses).\n'
           'Timing from haynob Idle(LowHP)_Long head glance (G1) 1.0x + ldle2 0.33 s still tail; ref here = the stance only')
G.BUILDERS[NAME] = build
G.WEAPON_FN[NAME] = G.back_mount([(0, END)])
G.SOLE.add(NAME)
