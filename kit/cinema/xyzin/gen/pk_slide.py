"""Parkour set: the slide. PK_SlideStart (sprint -> slide, 0.33 s), PK_SlideLoop (held, 0.8 s loop), PK_SlideExit (pop up to
the idle stance, 0.4 s). pk_base.py has the brief.

    py -3 gen/pk_slide.py        (self-check: start on the sprint, loop seam, exit ends on PK_Idle f0, torso above the floor)

The slide (movement script): crouch at >= SlideMinSpeed starts it; the root keeps sliding along the velocity it had, the
character keeps facing where it faced (AutoRotate off), speed 1.3x then easing to CrouchSpeed over SlideDuration (1 s).
Pose read from movement/Slide Looped (a movement-system pack: side-on, leaning back 47, yaw -47, roll -25, torso
down 1.9, lead leg out along the travel) and haynob/slide(Loop) (lying back 63): ours leans back 50, turned 28 (the lead
left hip ahead), the lead leg out along the travel on its heel, the trailing leg folded out to the side (R6 has no knee:
the block lies low and out), the low right hand trailing on the floor, the high left arm up and forward for balance, the
head turned back to the travel. R6 collides with Torso + Head only: the torso's lowest corner stays above the floor (a
torso under the floor would make physics push the character up mid-slide); the hitbox drops to ~2.6 studs.
"""
import numpy as np

import pk_base as B
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # same m1 build flags as pk_base (its frames() builds every clip here; README v19)

ST = [-28.0, -50.0, -12.0, 0.0, 0.0, 0.25]                  # torso: turned 28 right, leaning back 50, rolled toward the low hand
# limbs aimed in WORLD directions (x right, y up, -z = the travel): hanging limbs would hold the torso up off the floor
DIRS = {'LL': (-0.10, -0.31, -0.945),    # lead leg out along the travel, heel on the floor (r1: was 0.30 up)
        'RL': (0.86, -0.22, -0.46),      # trailing leg folded out to the side, flat (R6: no knee)
        'RA': (0.42, -0.30, 0.86),       # low hand trailing back along the floor
        'LA': (-0.42, 0.66, -0.62)}      # high arm up, forward and out for balance


def _low(P, parts):
    return min(float(B.corners(P, p)[:, 1].min()) for p in parts)


def slide_pose():
    """the slide: limbs aimed along DIRS, height solved so the lowest of hand / legs sits exactly on the floor (0.02 up)"""
    p = {'T': list(ST), 'H': [24.0, -36.0, 8.0]}
    for g, d in DIRS.items():
        sw, ab = B.aim(ST, g, d)
        p[g] = [sw, ab, 0.0, 0.0, 0.0, 0.0]
    p['RL'][2] = -20.0                                          # trailing leg rolled onto its side
    P = B.apose(p); p['T'][4] += 0.02 - _low(P, ('Left Leg', 'Right Leg'))   # height from the legs (heel and folded leg down)
    p['RA'] = B.arm_to(p['T'], 'R', (1.75, 0.2, 1.1))           # r1: then the low hand put ON the floor behind (it was 1.03 up)
    return p


SP = slide_pose()


# ------------------------------------------------------------------ PK_SlideStart: from the sprint into the slide
def run_frame():
    """the run v5 frame the slide starts from: left leg swinging forward past the hip (it becomes the lead leg)"""
    fr = B.frames('PK_Sprint')
    sw = [B.from_frame(P)['LL'][0] for P in fr[:-1]]
    return fr[int(np.argmax(sw))]


START_N = 20


def _limbs(T, dirs, base):
    """a pose on torso row T with limbs re-aimed along world dirs (other values from base)"""
    p = {g: list(v) for g, v in base.items()}; p['T'] = list(T)
    for g, d in dirs.items():
        sw, ab = B.aim(T, g, d); p[g][0], p[g][1] = sw, ab
    return p


def start_keys():
    R = B.from_frame(run_frame())
    L0 = B.from_frame(B.frames('PK_SlideLoop')[0])
    # f7: the drop. Torso straightening (pitch 41 -> 6) and sinking, lead leg swinging out ahead, trailing leg swinging
    # through under the hip and out, arms opening (the high arm rising, the low hand reaching back for the floor)
    dT = [-12.0, 6.0, -4.0, 0.0, R['T'][4] + 0.4 * (L0['T'][4] - R['T'][4]), 0.1]
    # (the high arm comes from the run's back swing: ~190 deg to travel, spread over the whole start (<= 35 deg/f @30))
    # (r1: the trailing leg's path stays out and up off the floor; under the lowered hip it went 0.84 under the floor and the
    #  floor lift cancelled the drop, so the body only fell in the last frames)
    drop = _limbs(dT, {'LL': (-0.08, -0.62, -0.78), 'RL': (0.50, -0.40, 0.45), 'RA': (0.3, -0.85, 0.42), 'LA': (-0.25, -0.97, -0.05)}, L0)
    drop['H'] = [8.0, -6.0, 3.0, 0, 0, 0]
    # f13: nearly down, leaning back past the vertical, legs nearly out
    nT = [-24.0, -36.0, -9.0, 0.0, L0['T'][4] + 0.12, 0.2]
    near = _limbs(nT, {'LL': (-0.1, -0.3, -0.95), 'RL': (0.90, -0.20, 0.25), 'RA': (0.42, -0.5, 0.75), 'LA': (-0.42, -0.1, -0.9)}, L0)
    near['H'] = [20.0, -30.0, 7.0, 0, 0, 0]
    return B.unwrap_keys([(0, R), (7, drop), (13, near), (START_N, L0)])


def build_start():
    fr = B.abuild(start_keys(), START_N, lag={'H': 1, 'LA': 1})
    return B.floor_lift(fr, ends=(0, START_N))


# ------------------------------------------------------------------ PK_SlideLoop: held, the ground chattering under it
SL_N = 48


def build_loop():
    keys = []
    for f in range(0, SL_N + 1, 6):
        q = {g: list(v) for g, v in SP.items()}
        u = 2 * np.pi * f / 24                                          # 2 chatter cycles per loop over the ground
        # (r1: a frozen heap at 0.4 deg/f; the torso rides the ground in roll / yaw / pitch, all inside U21)
        q['T'][4] += 0.012 * np.sin(u); q['T'][2] += 2.0 * np.sin(u); q['T'][0] += 1.5 * np.sin(u + 1); q['T'][1] += 0.8 * np.sin(u + 2)
        q['LL'][0] += 2.0 * np.sin(u); q['RA'][0] += 4.0 * np.sin(u); q['LA'][0] += 6.0 * np.sin(2 * np.pi * f / 48)
        q['H'][1] += 2.0 * np.sin(u)
        keys.append((f, q))
    keys[-1] = (SL_N, keys[0][1])
    fr = B.floor_lift(B.abuild(keys, SL_N, loop=True, lag={'H': 2}), smooth=3)
    fr[-1] = dict(fr[0])
    return fr


# ------------------------------------------------------------------ PK_SlideExit: pop up onto the feet, into the idle stance
EXIT_N = 24


def build_exit():
    E = B.from_frame(B.frames('PK_Idle')[0]); L0 = B.from_frame(B.frames('PK_SlideLoop')[0])
    # f7: the low hand pushes off the floor, the torso swings up toward vertical, the trailing leg sweeps in under the hip
    pT = [-16.0, -10.0, -5.0, 0.0, L0['T'][4] + 1.0, 0.15]
    push = _limbs(pT, {'LL': (-0.08, -0.55, -0.83), 'RL': (0.72, -0.45, -0.20), 'RA': (0.35, -0.9, 0.25), 'LA': (-0.38, 0.05, -0.92)}, L0)
    push['H'] = [12.0, -6.0, 3.0, 0, 0, 0]
    # f15: up on the feet, legs under the hips, the weight coming over them. r1: the legs are the stance's own (swing turned
    # with the extra lean) and the torso at stance height: a lowered torso over rigid legs was floor-lifted into a hover
    rT = [-9.0, 16.0, -1.0, 0.0, E['T'][4], 0.05]
    rise = _limbs(rT, {'RA': (0.15, -0.95, -0.25), 'LA': (-0.18, -0.9, -0.38)}, E)
    for g in ('LL', 'RL'):
        rise[g] = list(E[g]); rise[g][0] += 16.0 - E['T'][1]
    rise['H'] = [6.0, -4.0, 1.0, 0, 0, 0]
    fr = B.abuild(B.unwrap_keys([(0, L0), (8, push), (15, rise), (EXIT_N, E)]), EXIT_N, lag={'H': 1, 'RA': 1, 'LA': 1})
    # critic r2: lifting the whole body when the sweeping leg dips under the floor made the body hop off the first planted
    # foot; lift the upper body only and let a dipping leg slide up its socket (U6) instead
    from scipy.ndimage import gaussian_filter1d
    fr = B.floor_lift(fr, ends=(0, EXIT_N), parts=('Torso', 'Head', 'Right Arm', 'Left Arm'))
    for leg in ('Left Leg', 'Right Leg'):
        need = np.array([max(0.0, -float(B.corners(P, leg)[:, 1].min())) for P in fr])
        up = np.maximum(gaussian_filter1d(need, 1.5, mode='nearest'), need); up[0] = up[-1] = 0.0
        for P, dy in zip(fr, up): P[leg] = (P[leg][0] + np.array([0, dy, 0]), P[leg][1])
    return fr


B.add('PK_SlideStart', build_start, refs=[('movement/Slide Start', None, None)],
      note='from run v5 (left leg forward) into the slide: drop f7, nearly down f13, slide pose f20 (0.33 s)', priority='Action')
B.add('PK_SlideLoop', build_loop, loop=True, refs=[('movement/Slide Looped', None, None), ('haynob/slide(Loop)', None, None)],
      note='side-on feet-first slide, leaning back 50, turned 28; torso above the floor; chatter y 0.012', priority='Action')
B.add('PK_SlideExit', build_exit, refs=[('movement/Slide Cancel', None, None), ('haynob/slide(End)', None, None)],
      note='hand push f8, legs under f15, idle stance f24 (0.4 s)', priority='Action')


if __name__ == '__main__':
    import json
    import pk_loco  # noqa: F401 (PK_Sprint, PK_Idle)
    P = B.frames('PK_Sprint')[7]; Q = B.apose(B.from_frame(P)); assert B.dist(P, Q) < 1e-9, 'from_frame inverse'
    for nm in ('PK_SlideStart', 'PK_SlideLoop', 'PK_SlideExit'):
        fr = B.frames(nm); g = B.gates(nm, fr)
        print(nm, len(fr), 'f', json.dumps({k: g[k] for k in ('summary', 'hitbox_top', 'hitbox_low', 'arm_head', 'arm_leg', 'legs_cross', 'lowest_corner') if k in g}))
        print('   clipping', g['clipping'])
    print('start f0 vs run frame %.2e' % B.dist(B.frames('PK_SlideStart')[0], run_frame()))
    print('start end vs loop f0 %.2e' % B.dist(B.frames('PK_SlideStart')[-1], B.frames('PK_SlideLoop')[0]))
    print('exit f0 vs loop f0 %.2e, exit end vs idle f0 %.2e' % (B.dist(B.frames('PK_SlideExit')[0], B.frames('PK_SlideLoop')[0]),
                                                                B.dist(B.frames('PK_SlideExit')[-1], B.frames('PK_Idle')[0])))
