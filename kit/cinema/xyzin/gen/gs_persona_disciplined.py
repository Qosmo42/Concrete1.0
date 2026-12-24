"""GS_Idle_Disciplined (personality idles phase 1, 2026-10-05): the soldier who waits. Blocked by eye from 'Great Sword Idle'
(ref 121 f, 2.0 s loop; U26: nothing driven from the Mixamo joints).

Ref: chest pitch 24 (one block: 16, U12), chest ~10 left of the hips (yaw -5 vs -16), head level, weight centred, feet
under the hips (0.86 apart) with the left foot 0.58 ahead, left foot straight forward and the right turned out 38, both
flat; blade 32 up, 36 right; breath = chest 1.1 deg more upright at f62.
R6 (U30): narrow stance, each foot under its own leg (left 0.25 ahead / right 0.25 behind its socket: ~7 deg heel / toe
lean, the R6 idle references' median is 6.5), soles level side to side (G.SOLE). The hips' turn lives in the leg yaws
(left -5 with the chest, right turned out -24; more turn-out slides the right leg top out past the torso). Shoulders
level (roll -1.2 vs the ref's -2.6): the square, upright read of the personality.
Round 2 (critic: a statue in game, 1.8 px): the breath shows in the shoulders and blade, the channels are offset (pitch
leads, roll and arms trail), and the loop is two breaths (241 f) with one character action in the second: the guard re-set.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator
from gsword import *
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G, m1

NAME = 'GS_Idle_Disciplined'
_ = None

STANCE = dict(T=[-5, 5, -1.2, 0, -0.04, 0], H=[5, 3.8], RA=[44, 30, 0, 0.60, 0.10, -0.60],
              LF=[-0.56, 0, -0.21, -5], RF=[0.47, 0, 0.39, -24])
# v2 (user, 2026-10-05): "stances for combat or idles ... stand more straight" -> torso 5 (was 16; the hips come 0.19 forward
# under it, so the feet move with them: still 0.25 ahead / behind their sockets); "sword angle" -> the set's guard blade
# (gsword.GUARD_AIM, 35 up / 8 right: the user's pick B; was the ref's 32 / 36)
AIM = GUARD_AIM
LAG = {'H': 2, 'RA': 6, 'Tch': {1: -4, 2: 4}}       # pitch 4 f early, roll 4 f late, arms (and blade) 6 f late: no common peak


def keys():
    """two calm breaths on the ref's chest timing: inhale f0-62 (chest 1.4 deg more upright, 0.04 up, shoulders and blade
    rise with it), exhale to f104 (a hair past rest, like the ref's 24.55 at f109), moving hold to f120; again f120-240.
    Second breath = the character action, a knight checking his guard (critic r2: a decision, not a bob): the grip eases
    slowly through the exhale (f212), nearly holds at the bottom (f218, shown ~f223 with the arm lag), then re-grips: the
    correction is the quickest move of the loop and lands on the guard (f228, a hair high) and holds through the pause.
    The head counters the chest all loop (eyes level on the opponent)."""
    e, a = AIM                                                             # breath offsets as v1 (blade +2 / -1, torso -1.4 / +0.15)
    rest = lambda: aim(pose(STANCE), e, a, tag='disc_rest')
    inhale = lambda: aim(pose(STANCE, T=[-6, 3.6, -0.6, 0, 0.0, 0], H=[6, 2.4], RA=[_, _, _, _, 0.14, _]), e + 2, a - 0.8, tag='disc_in')
    exhale = lambda: aim(pose(STANCE, T=[_, 5.15, _, _, -0.043, _], H=[_, 3.95]), e - 0.1, a, tag='disc_out')
    dip = aim(pose(STANCE, T=[-5.5, 4.4, -0.9, 0, -0.02, 0], H=[5.5, 3.2], RA=[_, _, _, _, 0.09, _]), e - 1.0, a - 0.4, tag='disc_dip')
    low = aim(pose(STANCE, T=[-5.25, 4.775, -1.05, 0, -0.0315, 0], H=[5.25, 3.575], RA=[_, _, _, _, 0.085, _]), e - 1.2, a - 0.2,
              tag='disc_low')                                                 # torso and head halfway back to the exhale
    regrip = aim(pose(STANCE, T=[_, 5.15, _, _, -0.043, _], H=[_, 3.95], RA=[_, _, _, _, 0.11, _]), e + 0.1, a, tag='disc_regrip')
    K = [(0, rest()), (62, inhale()), (104, exhale()), (120, rest()),
         (182, inhale()), (212, dip), (218, low), (228, regrip), (240, rest())]
    return m1.Loop(unwrap_keys([(f, p, 'lin') for f, p in K]))


def build(name, lag):
    """the keys on a periodic PCHIP (m1.Loop's C2 spline rang around the re-set: blade 35.9 for a keyed 34), sampled with
    the lag offsets modulo the loop (no clamp at f0, no seam pop), then built frame by frame"""
    K = CLIPS[name][0]; N = K[-1][0]
    x = np.array([k[0] for k in K[:-1]], float)
    cur = {g: PchipInterpolator(np.r_[x - N, x, x + N], np.tile([k[1][g] for k in K[:-1]], (3, 1)), axis=0) for g in m1.GROUPS}
    dense = []
    for f in range(N + 1):
        p = {g: [float(v) for v in cur[g]((f - lag.get(g, 0) * (g != 'T')) % N)] for g in m1.GROUPS}
        for i, l in lag['Tch'].items(): p['T'][i] = float(cur['T']((f - l) % N)[i])
        dense.append((f, p, 'lin'))
    m1._PCH.clear()
    return m1.build(m1.Loop(dense))


G.add(NAME, keys(), 'Great Sword Idle', lag=LAG, loop=True, anchors=[(0, 0), (0, 120), (0, 240)],
      note='deliberate (user, v2): pitch 5 vs 24 (stances stand straight), blade 35 up / 8 right vs 32 / 36; roll -1.2 vs -2.6 (square shoulders); narrow flat-soled stance (U30); '
           'breath bob 0.04 vs ref 0.006, hands +-0.04 vs +-0.01 (visible in game, U21 <= 0.05);\n'
           'two ref breaths per loop, guard re-set f190-240')
G.BUILDERS[NAME] = lambda: build(NAME, LAG)
G.SOLE.add(NAME)


# ------------------------------------------------------------------ the same soldier with the sword sheathed on the back
SNAME = 'GS_Sheathed_Disciplined'
# Ready stand (critic r1: the at-attention stance was the R6 bind pose): weight even on a short stagger, chest 3 forward
# (v2, user ratings on v2 / v3: "can be standing straighter up", "Should be standing up more straight"; was 7), arms a little
# off the body, head level (pitch 2 = the old head angle in the world). Hands stay off the lower back: the sheathed blade crosses it.
SSTANCE = dict(T=[-5, 3, -1, 0, 0, 0], H=[5, 2], RA=[8, -10, 0, 0, 0, 0], LA=[8, -10, 0, 0, 0, 0],
               LF=[-0.64, 0, -0.13, -5], RF=[0.64, 0, 0.37, -6])
SLAG = {'H': 2, 'RA': 6, 'LA': 8, 'Tch': {1: -4, 2: 4}}
# right hand on the sheathed handle near the pommel (torso space, so it holds through any torso move). Solved on the whole
# sword model: from the shoulder the arm points almost along the handle (33 deg), so it has to come over and behind the
# shoulder (swing 230) to close the hand on it without the handle, crossguard or blade inside the arm; detach 0.58.
GRIP = [230, 20, -15, -0.33, 0.0, -0.48]


def sheathed_keys():
    """keys as deltas on SSTANCE (RA given absolute where it reaches). Breath 1: inhale f0-62 lifts the torso 0.04 (the
    sword rides with it), chest 0.3 up, shoulders 0.06 up, arms open 3.5; exhale to f104; pause. Breath 2 = the character
    action (blocked on the 'Unarmed Equip Over Shoulder' reach: forward and out, up, over), retimed in critic r2 (the r2
    reach whipped at 27 deg/f, 1.6x the reference's 17, and struck the hilt): an even reach f120-155 with the torso joining
    it (ref f15-39 turns ~9 toward the hilt and rolls ~4.6; ours turns 4, rolls 2.5, the head counters), eased onto the hilt
    from an approach key (f155 -> GRIP f162, no overshoot), checks it (f168), the shoulders shrug and roll and the torso
    hunches a hair, carrying the welded sword (f174-180), drop crisply and square to seat it (f187), the hand lets go
    upward (f195) and returns over 37 f (f211, f223, rest f232), landing through the seam on the arm lag.
    Mount v4 (2026-10-05, the gate now models the pommel and crossguard): the approach key comes in 10 deg wider (inward 5,
    was 15), so the hand closes onto the pommel from the outside and the pommel enters the fist, not the forearm
    (weapon_in_arms 0.063 at f159 -> none, >= 0.035 clear); GRIP and every other key unchanged."""
    def k(T=(0,) * 6, H=(0, 0), RA=(0,) * 6, LA=(0,) * 6, ra=None):
        p = {g: list(v) for g, v in SSTANCE.items()}
        for g, dv in (('T', T), ('H', H), ('RA', RA), ('LA', LA)): p[g] = [a + b for a, b in zip(p[g], dv)]
        if ra is not None: p['RA'] = list(ra)
        return pose(p)
    inhale = dict(T=(-0.5, -0.3, 0.3, 0, 0.04, 0), H=(0.5, -0.3), RA=(1, -3.5, 0, 0, 0.06, 0), LA=(1, -3.5, 0, 0, 0.06, 0))
    shrug = lambda s: dict(T=(-1.5 * s, 3 * s, 4.5 * s, 0, 0.047 * s, 0), H=(1.5 * s, 3 * s), ra=GRIP, LA=(0, -1, 0, 0, 0.05, 0))
    APPR = [218, 5, -14, -0.40, 0.08, -0.46]               # just short of GRIP and wide of the pommel: eases on (v4: inward 5, was 15)
    K = [(0, k()), (62, k(**inhale)), (104, k(T=(0, 0.1, 0, 0, -0.003, 0), H=(0, 0.1))), (112, k()),
         # reach: forward and out, up, then over onto the handle (the arm swings wide of the torso); the torso turns into it
         (120, k(T=(-0.2, -0.2, 0.1, 0, 0.01, 0), H=(0.2, -0.2), ra=[10, -15, 0, -0.04, 0.01, 0])),
         (134, k(T=(-1.0, -0.4, 0.6, 0, 0.022, 0), H=(1.0, -0.4), ra=[72, -30, 0, -0.15, 0.02, 0])),
         (147, k(T=(-2.8, -0.7, 1.6, 0, 0.03, 0), H=(2.8, -0.7), ra=[165, -13, -8, -0.29, 0.05, -0.28])),
         (155, k(T=(-4.0, -1.0, 2.5, 0, 0.033, 0), H=(4.0, -1.0), ra=APPR)),
         (162, k(T=(-3.4, -0.8, 2.0, 0, 0.035, 0), H=(3.4, -0.8), ra=GRIP)),
         (168, k(T=(-2.0, -0.6, 1.0, 0, 0.036, 0), H=(2.0, -0.6), ra=GRIP)),                   # checks the hilt
         (174, k(**shrug(1))), (180, k(**shrug(0.95))),                                        # shrug and roll: the welded sword rides
         (187, k(T=(0, -0.3, -1.0, 0, 0, 0), H=(0, -0.3), ra=GRIP)),                          # drops square: seated
         (191, k(T=(0, -0.2, -0.6, 0, 0, 0), H=(0, -0.2), ra=GRIP)),
         (195, k(T=(0, -0.1, -0.4, 0, 0, 0), H=(0, -0.1), ra=[236, 16, -15, -0.42, 0.15, -0.5])),   # lets go upward
         (211, k(T=(-0.6, 0, -0.2, 0, 0, 0), H=(0.6, 0), ra=[150, -24, -6, -0.28, 0.02, -0.22])),
         (223, k(T=(-0.3, 0, -0.1, 0, 0, 0), H=(0.3, 0), ra=[62, -24, -2, -0.1, 0.0, -0.06])),
         (232, k()), (240, k())]
    return m1.Loop(unwrap_keys([(f, p, 'lin') for f, p in K]))


G.add(SNAME, sheathed_keys(), 'Great Sword Idle', lag=SLAG, lh=[], loop=True, anchors=[(0, 0), (0, 120), (0, 240)],
      note='deliberate: sheathed, hands free: chest 3 vs 24 (v2, user: stand straight), hands at the sides (unarmed stand, Equip Over Shoulder f0);\n'
           'breath bob 0.04 vs ref 0.006 (visible in game); two ref breaths per loop, hilt check f120-240 (shrug: bob 0.05, roll +-2.75)')
G.BUILDERS[SNAME] = lambda: build(SNAME, SLAG)
G.WEAPON_FN[SNAME] = G.back_mount([(0, 240)])
G.SOLE.add(SNAME)
