"""GS_Fidget_Arrogant_blocking: BLOCKING pass (stepped key poses only, no breakdowns, no spline) of the Arrogant persona's
sheathed idle FIDGET variant, cut in and out of GS_Sheathed_Arrogant (gen/gs_persona_arrogant.py) by the stock R6 Animate.

The fidget: the folded arms open and the fists land on the hips, the chest puffs (power pose), held, then the arms fold back.
Why arrogant (BRIEF_personas): high status "occupies space" (elbows out widen the silhouette from every camera, the in-game
back view included), "stand up / straighten" (chest held at the base lean, U32, and lifted 0.04), "head moves only slightly" (head
yaw drifts 4 deg, pitch 1 deg in the hold; no chin lift). It is NOT the base clip's action (in-breath + chin lift + look aside:
there the arms stay folded and the head carries it); here the arms carry it and the head stays put.

Sources (U26: they only TIME things / set numbers; every pose blocked by eye):
- timing: haynob `ldle2` (reference/notes/idle/haynob_ldle2.md), the exact stock-Animate fidget variant: its out-2 / hold /
  back / rest = 0.617 / 2.85 / 0.483 / 0.333 s, used at ratio 1.0 (37 / 171 / 29 / 20 f @60). ldle2's first gesture (3 pumps)
  is not used. Unlike ldle2 (which eases out from f0), the stepped blocking holds the base pose until f16 (critic r3); like
  ldle2, the back lands on the base pose 0.333 s before the end. The in-between keys f18, f120 and f222 are blocking choices,
  not sourced (only f37 / f208 / f237 / f257 come from ldle2's phase boundaries).
- pose direction: G6 `Sword And Shield Power Up` hold pose (gesture_catalogue.md): chest out, shoulders opened, arms down and
  out; scaled far down (source chest 31 deg back -> 0 here, only a 0.04 lift, U21; chin 46-55 deg -> 0, the base clip owns the chin lift) and
  its arms are NOT thrown behind the back (the sheathed blade is there, § 4). The R6 hands-on-hips block (one arm block
  flared, twisted and pushed a little back) follows the base idle's akimbo-like triangle (GS_Idle_Arrogant LA).

Keys (@60; f / s):
  K0 f0   base frame 0 = gs_persona_arrogant.folded(), the base clip's key 0 (gap 0.0 studs / 0.0 deg, idle_family)
  K1 f18  [blocking choice] unfold (0.30 s): forearms out of the X, both arms swing down and out (swing 40, 10 out, 0.2 forward so the
          blocks go round the fold and stay clear of the thighs), chest starting up
  K2 f37  fists on the hips (0.617 s, ldle2 out-2): critic r1 AK = arms -15 back, 14 in, twist -30, detach 0.40 out /
          0.05 up / 0.12 back (fist at torso-space x 1.52, y -0.97, on the hip; v1 [-12,-16,-40,-0.12,0,0.1] read flared);
          chest pitch stays -6 (critic r2, U32: -8.5 -> -7 in r1 -> -6, tilt = base 6.0), up 0.04;
          left arm detach 0.48 out (critic r2: 0.40 sat 0.21 into the hip)
  K3 f120 [blocking choice] hold: torso yaw -12 -> -13, head yaw 12 -> 8 (eyes come a little to the front, down the nose)
  K4 f208 hold end (2.85 s after K2, ldle2 hold): chest lets 0.5 deg go (-5.5), head pitch 13 -> 12 (ldle2's hold drifts <= 9 deg)
  K5 f222 [blocking choice] re-fold passing: arms come up in front (swing 55, 40 in, 0.6 forward: critic r1 0.25 -> 0.45,
          critic r3 0.45 -> 0.6: SAT depth in the torso 0.24 -> 0.13, base fold f0 0.12), converging toward the X
  K6 f237 base pose (back 0.483 s, ldle2)
  K7 f257 base pose (rest 0.333 s = 20 f, ldle2's still tail); last frame = frame 0 (loop seam), name the last key "End" at
          import (studio/clip_to_luau.py --end ... ), Loop = true
Total 257 f = 4.28 s (base 4.0 s).

Mechanism: keys() returns the key poses; stepped() (as gen/dance2.py Dance_v2_blocking) holds each key until 2 frames before
the next and snaps over those 2 frames (PCHIP between duplicated keys stays flat), lag = {} so no channel smears the steps.
The snaps are the blocking pops (measured, critic r3, metrics() arm peaks @30: f16-17 121-128, f35-36 64-71, f220-221 65-95,
f235-236 85-91; head 5.0 at f119): expected in blocking, NOT smoothed;
the spline pass (after the user approves the poses) replaces stepped() with eased keys and breakdowns.
Spline-pass note (critic r2): the straight path hips -> re-fold passes through the torso sides at the snap frames (f221), and
the arms pass through each other at f236: add a breakdown ~f215 with the arms forward >= 0.3 so they go round the body
(U35, gen/fairy.py place()), and check K1's unfold the same way.

Deliberate: legs and feet are the base stance all clip (flat soles, U30; slide 0); torso roll / x untouched (U21 sway 0);
the chest change is a held 0.04 lift only (critic r2: pitch back to the base -6, U32 tilt 6.0; the arms carry the read);
sword on the back all clip (back_mount), arms checked against it (weapon_in_arms 0).
"""
import numpy as np

from gsword import *  # noqa: F401,F403
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # same build flags as the base module (gs_persona_arrogant)
import gsword as G
import m1
import gs_persona_arrogant as A

NAME = 'GS_Fidget_Arrogant_blocking'
_ = None

# timing (60 fps): haynob ldle2 out 0.617 s / hold 2.85 s / back 0.483 s / rest 0.333 s
F_OUT, F_HOLD_END, F_BACK, N = 37, 208, 237, 257
B0 = A.folded()                               # GS_Sheathed_Arrogant frame 0 (its key 0)

S = A.STANCE
AK = [-15, 14, -30, -0.40, 0.05, 0.0]              # critic r1: hands on the hips (was [-12,-16,-40,-0.12,0,0.10]: flared, hand x 2.01 y -0.78);
                                                   # critic r3: z 0.12 -> 0.0 so both fists sit at torso-space z +0.40/+0.41 (were +0.28 / +0.53)
AKL = [-15, 14, -30, -0.48, 0.05, 0.24]            # critic r2: left 0.08 further out (at -0.40 it sat 0.21 into the hip vs the right's 0.04);
                                                   # critic r3: z 0.12 -> 0.24 (fists level front-back); hip SAT depth L 0.13 / R 0.10


def hips(T=None, H=None, RA=None, LA=None):
    over = {k: v for k, v in dict(T=T, H=H, RA=RA, LA=LA).items() if v is not None}
    return pose(S, **over)


def keys():
    K = [(0, B0),
         (18, hips(T=[_, -7.0, _, _, 0.02, _], RA=[40, -10, 0, 0, 0, -0.2], LA=[40, -10, 0, 0, 0, -0.2])),
         (F_OUT, hips(T=[_, -6.0, _, _, 0.04, _], RA=AK, LA=AKL)),
         (120, hips(T=[-13, -6.0, _, _, 0.04, _], H=[8, 13], RA=AK, LA=AKL)),
         (F_HOLD_END, hips(T=[-13, -5.5, _, _, 0.03, _], H=[8, 12], RA=AK, LA=AKL)),
         (222, hips(T=[_, -7.0, _, _, 0.02, _], RA=[55, 40, 0, 0, 0, -0.6], LA=[55, 40, 0, 0, 0, -0.6])),
         (F_BACK, B0),
         (N, B0)]
    return unwrap_keys([(f, p, 'lin') for f, p in K])


def stepped(k):
    """blocking: each key held until 2 frames before the next, then a 2-frame snap (gen/dance2.py stepped)"""
    out = []
    for (f, p, e), (f2, _p, _e) in zip(k, k[1:]):
        out.append((f, p, e))
        if f2 - f > 3: out.append((f2 - 2, p, e))
    return out + [k[-1]]


KEYS = keys()
G.add(NAME, stepped(KEYS), 'Swagger Walk', lag={}, lh=[], loop=True, note='blocking (stepped)')
G.SOLE.add(NAME)
G.WEAPON_FN[NAME] = G.back_mount([(0, N)])
