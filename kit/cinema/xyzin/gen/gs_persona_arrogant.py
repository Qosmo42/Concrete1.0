"""GS_Idle_Arrogant (personality idles phase 1, U31): the arrogant greatsword idle.

Posture blocked by eye from 'Swagger Walk' (a walk: its steps are ignored), against 'Standing Walk Forward' as the neutral it
differs from. Ref: chest pitch -1 vs the normal walk's +20 (chest out), head ~10 deg more upright (chin up), arms held out
from the sides (hands 0.35-0.46 out). R6: torso leaned back 6 (chest out, weight back on the heels), chin up 13 on that
(19 back in world), the left arm flared out in an akimbo-like triangle (hand 0.77 out), stance narrow with flat soles (feet
under the hips, U30). The sword is a prop: its point planted on the floor in front-right, the right hand on the hilt, so the
arms and the sword take up the space, not the feet.

R6 grip note: the blade sits 100 deg from the arm, so a straight-down blade needs the arm 10 deg above horizontal and its grip
is only ~3.8 high: the 4.54 blade ends under the floor. v1 leaned the blade 24 deg off vertical (front-right) to rest the point
on the floor; v2 (user rating on v1: "looks like it couldn't decide between being stuck in the ground or held in the air. make
the angle directly down so its like its stuck in the ground. lower the arms y axis a tad"): the blade stands straight down,
its point stuck ~0.9 into the ground, and both arms sit 0.15 / 0.1 lower (detach). The blade and grip stay fixed in world all
loop (the sword is planted); each key solves the right arm's detach so the grip stays put while the body breathes.

Critic r2 (back camera read "cocky / showing off", too close to LaidBack's flared arm + sword leaning out like a pole): sword
planted in front (az -100 -> -60), left arm flared to an akimbo-like triangle, breath and look on separate keys, soles flat.

Critic r3 (reads proud, distinct from LaidBack, but a statue from the game camera): a visible in-breath (chest up 0.05 and
back 2, the flared arm lifts 0.1 and opens 4) and a held look (plain key list instead of the periodic spline). Deliberate:
the right hand sits at chin height (grip limit: blocking the arm lower only makes aim() correct it 10-20 deg) and the left
hand is 0.77 out (ref 0.35-0.46) for the akimbo-like triangle.

Character action: an in-breath (f55), then a slow chin lift with a look aside to its left (f105), held (f150), back to the
front (f205); the torso yaw trails the head. Breath in the chest and shoulders only (U21: sway 0, roll 0, bob 0.05).
"""
import numpy as np

from gsword import *  # noqa: F401,F403
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G
import m1
import slam2 as S

NAME = 'GS_Idle_Arrogant'
N = 240                                   # 4.0 s loop: slow and controlled
_ = None

STANCE = dict(T=[-12, -6, 0.5, 0.03, 0.0, 0.10],         # turned 12 to its right, leaned back 6, weight on the right leg, 0.1 back: on the heels
              H=[12, 13],                                 # head back to the front, chin up 13 (19 back in world)
              RA=[110, 0, 0, -0.2, -0.15, 0],             # blocked straight forward, a little up, hand on the hilt under the chin (the head
                                                          # stays clear of it from the side camera); 0.2 out: the top corner clears the shoulder;
                                                          # v2: 0.15 lower (user: "lower the arms y axis a tad")
              LA=[-12, -32, 0, -0.1, -0.1, 0],            # akimbo-like triangle: arm flared 32 out (hand 0.77 out), a little back (critic r2); v2: 0.1 lower
              LF=[-0.58, 0, -0.17, 2],                    # left foot a little forward, toe out 14 from the torso: sole flat (critic r2: -0.20
                                                          # sat at 2.9 deg and crossed 3 during the look; -0.17 keeps it flat every frame)
              RF=[0.60, 0, 0.03, -18])                    # right foot under its hip, carries the weight, sole flat
ARM = tuple(STANCE['RA'][:2])
AZ = -60                                  # blade azimuth (world; v1: planted in front-right, leaning 23 on screen, critic r2). v2: the blade
EL = -90                                  # stands straight down (EL), stuck in the ground in front-right; AZ only orients the arm solve


def _one(p):
    """one pose -> world parts after the right arm's untwist (what G.frames shows)"""
    m1._PCH.clear()
    P = m1.build([(0, p, 'lin'), (1, p, 'lin')])[0]
    m1._PCH.clear()                       # the spline cache is keyed by id(): don't leave this temp list's entries for a later clip
    G.untwist_right(P)
    return P




GRIP = S.grip_axes(_one(aim(pose(STANCE), EL, AZ, arm=ARM, follow=False)), W)[0]     # the planted grip (stance key)


def key(**over):
    """stance with overrides; the right hand stays on the planted hilt: blade at (EL, AZ), arm detach solved so the grip is GRIP"""
    p = aim(pose(STANCE, **over), EL, AZ, arm=ARM, follow=False, tag=NAME)
    P = _one(p)
    d = P['Torso'][1].T @ (GRIP - S.grip_axes(P, W)[0])           # detach is linear in torso space (ox + = toward the centre line)
    p['RA'][3] -= d[0]; p['RA'][4] += d[1]; p['RA'][5] += d[2]
    return p


def keys():
    # critic r2: breath and look on separate keys (v1 rode every torso channel on one 4 s sine and smoothed the hold away).
    # critic r3: a breath the game camera sees (chest and the flared arm lift and open), and a plain key list (PCHIP, no
    # overshoot; the seam is the stance hold) so the look really holds: m1.Loop blended the look keys into one bell.
    K = [(0, key()),
         (55, key(T=[_, -8.0, _, _, 0.05, _], LA=[_, -36, _, _, 0.0])),     # in-breath: chest rises (U21 caps: bob 0.05, pitch 2); arm +0.1
         (105, key(T=[-11, _, _, _, _, _], H=[25, 17.5])),                    # chin lifts, looks aside (to its left); the torso follows late
         (150, key(T=[-10.6, _, _, _, _, _], H=[24.5, 17.2])),                # held
         (205, key(T=[-11.8, _, _, _, _, _], H=[12.5, 13.1])),                # head back to the front
         (N, key())]
    return unwrap_keys([(f, p, 'lin') for f, p in K])


G.add(NAME, keys(), 'Swagger Walk', lh=[], loop=True,
      note='deliberate: posture only (ref walks: no steps/travel/arm swing); leaned back 6 (ref -1) + chin up; held turn -12; right hand on '
           'the hilt (grip limit; ref hand hangs);\nv2 (user): blade straight down, stuck in the ground; arms 0.15 / 0.1 lower; left hand 0.77 out (ref 0.35-0.46); breath f55, look f105-205')
G.SOLE.add(NAME)


# ------------------------------------------------------------------ GS_Sheathed_Arrogant: the same character, sword on the back
# User (2026-10-05): "Now do them with the sword on the back." Both hands are free, so the arms fold: the most direct arrogant
# gesture, and one no other persona uses. Stance, chest out, chin up, weight on the heels and the timing are the idle's.
# Arms blocked by eye from the house R6 crossed-arms recipe (dance notes): forearms across the chest ~1 stud forward, stacked
# (right in front and on top), hands rising to the opposite arm, elbows past the sides, at mid-chest. Higher, the elevated back
# camera sees the front forearm above the shoulder line; lower, the bottom forearm runs into the thighs. The forearms overlap
# ~0.5 where they cross, inside the front one (two 1-stud blocks in front of a 1-stud chest; hidden from all three cameras).
SNAME = 'GS_Sheathed_Arrogant'
FOLD = {'RA': (0, 112, 0, (0.50, 0.04, -1.33)),        # (swing, inward, twist, FINAL centre in torso space); right hand rises more
        'LA': (0, 104, 0, (-0.57, -0.30, -0.88))}        # so its elbow sits level with the left one from the back camera; the left
                                                         # hand rises to the right arm: the forearms make an X (critic r2).
                                                         # v2: both 0.12 higher (user ratings on v2 / v3: "Arms could be a little
                                                         # higher", "arms a little too low")
FOLD_IN = {'RA': (0, 112, 0, (0.52, 0.11, -1.35)),     # in-breath: the folded arms ride up with the chest and the elbows open
           'LA': (0, 104, 0, (-0.60, -0.23, -0.90))}


def fold_mix(k):
    """the folded arms k of the way from FOLD to FOLD_IN (same orientations, centres blended)"""
    return {g: a[:3] + (tuple(np.array(a[3]) + k * (np.array(FOLD_IN[g][3]) - np.array(a[3]))),) for g, a in FOLD.items()}


def folded(arms=FOLD, **over):
    """stance with the arms folded; each arm placed by its final centre. G.frames' untwist_right re-decomposes the right arm,
    and past 90 deg inward the decomposition flips and lifts it ~0.95, so the detach is solved after it (_one runs it too).
    Keep RA inward above 90 at every key or the flip pops between keys."""
    p = pose(STANCE, **over, **{g: [a[0], a[1], a[2], 0, 0, 0] for g, a in arms.items()})
    P = _one(p)
    Tc, TR = P['Torso']
    for g, a in arms.items():
        d = np.array(a[3]) - TR.T @ (P['Left Arm' if g == 'LA' else 'Right Arm'][0] - Tc)   # final centre is linear in the detach
        s = -1 if g == 'LA' else 1
        p[g][3] = -s * d[0]; p[g][4] = d[1]; p[g][5] = d[2]
    return p


def sheathed_keys():
    """the idle's timing (critic r2/r3): in-breath f55, look aside f105, held f150, back f205; plain list (PCHIP, seam = the hold).
    Critic r2 (sheathed): the breath lets go slowly through the look (60% / 30% at f105 / f150) and roll has its own keys, so
    the game camera never sees a statue."""
    K = [(0, folded()),
         (55, folded(FOLD_IN, T=[_, -8.0, _, _, 0.05, _])),
         (105, folded(fold_mix(0.6), T=[-11, -7.0, 1.2, _, 0.03, _], H=[25, 17.5])),
         (150, folded(fold_mix(0.3), T=[-10.6, -6.5, 1.5, _, 0.015, _], H=[24.5, 17.2])),
         (205, folded(T=[-11.8, _, 0.8, _, _, _], H=[12.5, 13.1])),
         (N, folded())]
    return unwrap_keys([(f, p, 'lin') for f, p in K])


# roll leads the look by 40 f (critic r3): on the look's own keys it moved in lockstep with yaw (corr 0.97). A lead keeps the
# seam exact on the plain key list (roll is flat 0.5 over f0-55 and back to 0.5 by f240); a lag would read past f240.
G.add(SNAME, sheathed_keys(), 'Swagger Walk', lag={'H': 2, 'Tch': {2: -40}}, lh=[], loop=True,
      note='deliberate: posture only (ref walks); leaned back 6 (ref -1); chin up = head pitch +13 (m1: + = chin up); held turn -12; sword on '
           'the back all loop; arms folded (R6 forearm reading, ~1 stud forward, v2: 0.12 higher, user; ref arms hang out); breath f55, look f105-205')
G.SOLE.add(SNAME)
G.WEAPON_FN[SNAME] = G.back_mount([(0, N)])


if __name__ == '__main__':
    # self-check (v2): the blade stands straight down, stuck in the ground (point under the floor, crossguard well above it),
    # and stays put all loop
    fr = G.frames(NAME)
    ax = [S.grip_axes(P, W) for P in fr]
    tip = np.array([g + d * S.WEAPONS[W]['tip'] for g, d, _e in ax])
    drift = float(np.linalg.norm(tip - tip[0], axis=1).max())
    off_v = max(float(np.degrees(np.arccos(np.clip(-d[1], -1, 1)))) for _g, d, _e in ax)
    guard_y = min(float((g + d * 0.79)[1]) for g, d, _e in ax)            # crossguard 0.79-1.14 from the grip (gs_review.sword_local)
    print('blade %.2f deg off vertical, grip %s, tip y %.3f (in the ground), crossguard y >= %.2f, tip drift %.4f'
          % (off_v, np.round(GRIP, 3), tip[:, 1].max(), guard_y, drift))
    assert off_v <= 1.0 and tip[:, 1].max() < -0.3 and guard_y > 1.0 and drift <= 0.01
    # sheathed: the sword is on the back every frame and the right arm never crosses the untwist flip
    fs = G.frames(SNAME)
    assert all(P.weapon is not None for P in fs) and all(k[1]['RA'][1] > 95 for k in G.CLIPS[SNAME][0])
    print(SNAME, len(fs), 'f, sword on the back all loop')
