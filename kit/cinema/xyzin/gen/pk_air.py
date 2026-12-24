"""Parkour set: airborne + wall. PK_Jump, PK_Fall, PK_Land, PK_WallCling, PK_WallJump, PK_LedgeHang, PK_LedgeClimb.
pk_base.py has the brief.

    py -3 gen/pk_air.py        (self-check: chains match, hands on the wall / ledge, nothing collidable inside the ledge)

Geometry the movement script sets (clip space, root at (0, 3, 0) facing -z):
- cling / hang: facing the wall, wall face at z = -0.75 (WALL_GAP); ledge top at y = 3 + LEDGE_DROP = 5.35.
- wall jump: the script turns the root to face AWAY from the wall at the push (wall behind, z = +0.75); the clip starts on
  the cling pose turned 180 (same world pose: no pop) and twists round in the air.
- ledge climb: the root follows ROOT_CLIMB(t) (rise 5.35, forward 1.75) from the hang to standing on the ledge; the clip is
  authored in world space and exported root-relative. R6 collides with Torso + Head: they never enter the ledge block.
Jump / fall / land follow Roblox's jump: physics lifts the body the frame the key is pressed (no wind-up possible), Animate's
jump -> fall states; land plays on landing when the character isn't running (the controller decides).
References (U25 graphs in parkour/review): evade/Jump, evade/Fall, haynob/Land(lite), hq_combat/Landed, hq_combat/Ledge Hang,
hq_combat/Ledge Climb, movement/WallJumpOff (its kick timing; ours is a kick-off, not a flip: the user's pick).
"""
import numpy as np

import m1
import pk_base as B
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # same m1 build flags as pk_base (its frames() builds every clip here; README v19)

LEDGE_Y = 3 + B.LEDGE_DROP          # 5.35
WALL_Z = -B.WALL_GAP                # -0.75
LEDGE_BOX = ((0, LEDGE_Y - 50, WALL_Z - 50), (100, 50, 50))     # the ledge block (clip space at the hang)


WALL_BOX = ((0, 0, WALL_Z - 50), (100, 100, 50))


def touch(T, side, kind, target, box, normal, it=8):
    """limb values putting a hand / foot end at `target`, pushed out along `normal` until the limb block only just
    touches the box (a hand flat on the wall: the block is 1 stud thick, its end centre can't sit on the plane)"""
    tgt = np.array(target, float); n = np.array(normal, float)
    nm = {'RA': 'Right Arm', 'LA': 'Left Arm', 'RL': 'Right Leg', 'LL': 'Left Leg'}[side + kind]
    for _ in range(it):
        v = B.arm_to(T, side, tgt) if kind == 'A' else B.leg_to(T, side, tgt)
        P = B.apose({'T': T, 'H': [0, 0, 0], 'RA': v if nm == 'Right Arm' else [0] * 6, 'LA': v if nm == 'Left Arm' else [0] * 6,
                     'RL': v if nm == 'Right Leg' else [0] * 6, 'LL': v if nm == 'Left Leg' else [0] * 6})
        pen = B.box_pen(P, (nm,), *box)
        if pen <= 0.012: break
        tgt = tgt + n * (pen - 0.005)
    return v


def rot180(p):
    """the same world pose seen from a root turned 180 about y"""
    q = {g: list(v) for g, v in p.items()}; q['T'][0] += 180.0; q['T'][3] = -q['T'][3]; q['T'][5] = -q['T'][5]
    return q


# ------------------------------------------------------------------ fall (the airborne pose every jump ends on)
FALL = {'T': [0.0, 6.0, 0.0, 0.0, 0.05, 0.0], 'H': [0.0, -10.0, 0.0],
        'RA': [122.0, -30.0, 0.0, -0.05, 0.05, 0.0], 'LA': [115.0, -34.0, 0.0, -0.05, 0.05, 0.0],   # arms up and out: balance
        # (r1: 100 / 92 sat level and forward; evade/Fall holds them up and out, 113-126: a V from the back)
        'LL': [26.0, 6.0, 0.0, 0.0, -0.1, -0.1], 'RL': [-14.0, 5.0, 0.0, 0.0, -0.05, 0.05]}         # left knee up, right trailing
FALL_N = 60


def build_fall():
    keys = []
    for f in range(0, FALL_N + 1, 10):
        u = 2 * np.pi * f / FALL_N; q = {g: list(v) for g, v in FALL.items()}
        q['LL'][0] += -9.0 * np.sin(u); q['RL'][0] += 9.0 * np.sin(u)           # slow pedal
        q['RA'][0] += 6.0 * np.sin(u + 0.8); q['LA'][0] += -6.0 * np.sin(u + 0.8); q['RA'][1] += 4 * np.sin(u)
        q['T'][2] += 1.5 * np.sin(u + 0.4); q['T'][1] += 1.0 * np.sin(2 * u); q['H'][1] += 2.0 * np.sin(u + 1.2)
        keys.append((f, q))
    keys[-1] = (FALL_N, keys[0][1])
    return B.abuild(keys, FALL_N, loop=True, lag={'H': 2})


# ------------------------------------------------------------------ jump take-off (physics lifts at f0)
JUMP_N = 20


def build_jump():
    I = B.from_frame(B.frames('PK_Idle')[0]); F = B.from_frame(B.frames('PK_Fall')[0])
    push = {g: list(v) for g, v in I.items()}                                    # f4: legs drive down, arms whip up
    push['T'] = [-3.0, 10.0, 0.0, 0.0, 0.08, 0.0]; push['H'] = [2.0, -4.0, 0.0]
    push['LL'] = [-12.0, 3.0, 0.0, 0.0, -0.05, 0.0]; push['RL'] = [-20.0, 3.0, 0.0, 0.0, -0.05, 0.05]
    push['RA'] = [70.0, -14.0, 0.0, -0.05, 0.0, -0.05]; push['LA'] = [62.0, -16.0, 0.0, -0.05, 0.0, -0.05]
    tuck = B.mix(push, F, 0.6)                                                   # f11: knees come up, arms open
    tuck['LL'] = [40.0, 6.0, 0.0, 0.0, -0.15, -0.15]; tuck['RL'] = [8.0, 5.0, 0.0, 0.0, -0.1, 0.0]
    tuck['RA'] = [132.0, -24.0, 0.0, -0.05, 0.05, 0.0]; tuck['LA'] = [125.0, -28.0, 0.0, -0.05, 0.05, 0.0]
    return B.abuild(B.unwrap_keys([(0, I), (4, push), (11, tuck), (JUMP_N, F)]), JUMP_N, lag={'H': 1, 'RA': 1, 'LA': 1})


# ------------------------------------------------------------------ land (m1: planted feet, flat soles)
LAND_N = 26


def land_keys():
    import pk_loco as L
    S0 = L.idle_keys()[0][1]                                                     # exactly PK_Idle f0's key
    F = B.from_frame(B.frames('PK_Fall')[0])
    def m(T, H, RA, LA, LF, RF): return dict(T=T, H=H, RA=RA, LA=LA, LF=LF, RF=RF)
    # f0: the feet already on the floor (r1: the engine has landed when this plays; feet held 0.35 up hovered for 4 f)
    air = m([0.0, 6.0, 0.0, 0.0, 0.05, 0.0], [0.0, -10.0], F['RA'], F['LA'],
            [S0['LF'][0], 0.0, S0['LF'][2] + 0.05, S0['LF'][3]], [S0['RF'][0], 0.0, S0['RF'][2] - 0.05, S0['RF'][3]])
    # rigid R6 legs with the feet under the hips: the absorb is the hips going BACK and the chest folding over (pitch), not a
    # deep drop (a 0.18 drop pushed the planted legs 0.28 into the torso on 67 % of the frames, U8)
    hit = m([-3.0, 11.0, 0.0, 0.0, -0.06, 0.05], [2.0, -8.0], [98.0, -30.0, 0.0, -0.05, 0.0, -0.05], [90.0, -32.0, 0.0, -0.05, 0.0, 0.0],
            list(S0['LF']), list(S0['RF']))
    deep = m([-5.0, 19.0, 0.0, 0.0, -0.09, 0.14], [4.0, -9.0], [40.0, -18.0, 0.0, -0.05, -0.08, -0.1], [35.0, -20.0, 0.0, -0.05, -0.08, -0.05],
             list(S0['LF']), list(S0['RF']))
    up = m([-5.5, 9.0, 0.0, 0.0, -0.05, 0.05], [5.0, -5.0], [20.0, -11.0, 0.0, -0.05, -0.07, -0.05], [15.0, -12.0, 0.0, -0.05, -0.06, 0.0],
           list(S0['LF']), list(S0['RF']))
    # contact f4, deepest f10 (a medium landing: haynob Land(lite) dips 0.2 / pitch 9, hq Landed 1.18 / 42 is a hard landing)
    return [(0, air, 'lin'), (4, hit, 'lin'), (10, deep, 'lin'), (18, up, 'lin'), (LAND_N, S0, 'lin')]


def build_land():
    m1._PCH.clear(); fr = m1.build(land_keys(), {'H': 2}); m1._PCH.clear(); return fr


# ------------------------------------------------------------------ wall cling (facing the wall)
CLING_T = [10.0, -4.0, 3.0, 0.0, 0.10, 0.05]


def cling_pose(T=CLING_T, slip=0.0):
    p = {'T': list(T), 'H': [-78.0, -6.0, -6.0]}                                 # looking back over the right shoulder (r1: -52
    # read as looking along the wall from the back camera; -78 shows the face's profile)
    out = (0, 0, 1.0)                                                           # off the wall
    p['RA'] = touch(T, 'R', 'A', (1.30, 5.30 + slip, WALL_Z), WALL_BOX, out)    # right hand high on the wall
    p['LA'] = touch(T, 'L', 'A', (-2.05, 4.55 + slip, WALL_Z), WALL_BOX, out)   # left hand out to the side, flat on the wall
    p['LL'] = touch(T, 'L', 'L', (-1.20, 0.50 + 0.5 * slip, WALL_Z), WALL_BOX, out)   # left leg out to the side, toe on the
    # wall (r1: straight under the hip it read as standing; a 2-stud leg from a hip 0.75 off the wall can't raise a knee)
    p['RL'] = B.leg_to(T, 'R', (0.62, 0.05, 0.30))                              # right leg hanging, a touch back
    return p


CLING_N = 48


def build_cling():
    keys = []
    for f in range(0, CLING_N + 1, 6):
        u = 2 * np.pi * f / 24                                                   # hands slip-and-catch twice per loop
        T = list(CLING_T); T[4] += 0.02 * np.sin(u); T[2] += 1.0 * np.sin(2 * np.pi * f / CLING_N)
        T[1] += 1.5 * np.sin(u + 0.7)                                            # r1: the body rocks with the slip (U4, +-1.5)
        q = cling_pose(T, 0.10 * np.sin(u + 0.7))                                # r1: 0.03 of slip couldn't be seen
        q['H'][0] += 4.0 * np.sin(2 * np.pi * f / CLING_N); q['RL'][0] += 3.0 * np.sin(2 * np.pi * f / CLING_N + 1.0)
        keys.append((f, q))
    keys[-1] = (CLING_N, keys[0][1])
    return B.abuild(keys, CLING_N, loop=True, lag={'H': 3})


# ------------------------------------------------------------------ wall jump (kick-off; root faces away from the wall)
WJ_N = 32


def build_walljump(start='PK_WallCling'):
    """the kick-off. The script launches the root (30 out, 50 up) the frame Space is pressed, so the clip can't coil first:
    critic r1 measured the f6 'coil on the wall' playing 3.5 studs off it. It drives in one push instead: the body already
    leaning out of the wall at f6, the twist under way by f11, the head leading the turn"""
    C = rot180(B.from_frame(B.frames(start)[0])); F = B.from_frame(B.frames('PK_Fall')[0])
    wall = ((0, 0, -WALL_Z + 50), (100, 100, 50))                                # the wall is behind the turned root (z +0.75)
    # f6: legs pushing off the wall, chest out of it, arms coming off the wall (still up and forward)
    cT = [178.0, -6.0, 2.0, 0.0, -0.05, -0.10]
    coil = {'T': cT, 'H': [-62.0, -12.0, -4.0], 'RA': [118.0, -6.0, 0.0, 0.0, -0.05, -0.1], 'LA': [108.0, -10.0, 0.0, 0.0, -0.05, -0.05]}
    coil['LL'] = touch(cT, 'L', 'L', (0.62, 0.40, -WALL_Z), wall, (0, 0, -1.0)); coil['RL'] = touch(cT, 'R', 'L', (-0.62, 0.30, -WALL_Z), wall, (0, 0, -1.0))
    # f11: the legs extended off the wall, the twist under way, arms sweeping down and out
    kT = [156.0, -4.0, -2.0, 0.0, 0.0, -0.25]
    kick = {'T': kT, 'H': [-55.0, -10.0, 0.0], 'RA': [85.0, -32.0, 0.0, -0.05, 0.0, 0.0], 'LA': [78.0, -34.0, 0.0, -0.05, 0.0, 0.0]}
    kick['LL'] = [24.0, 6.0, 0.0, 0.0, -0.05, 0.0]; kick['RL'] = [14.0, 4.0, 0.0, 0.0, -0.05, 0.0]
    # f18: twisting round in the air (the head leads), arms flung out wide and off the shoulders (U6), legs trailing
    tw = {'T': [100.0, 2.0, -6.0, 0.0, 0.05, 0.0], 'H': [-40.0, -8.0, 0.0], 'RA': [55.0, -55.0, 0.0, -0.30, 0.05, 0.0],
          'LA': [48.0, -58.0, 0.0, -0.30, 0.05, 0.0], 'LL': [-4.0, 10.0, 0.0, 0.0, 0.0, 0.0], 'RL': [-18.0, 8.0, 0.0, 0.0, 0.0, 0.0]}
    # f25: nearly round, knees coming up, arms opening into the fall pose
    nr = B.mix(tw, F, 0.6); nr['T'][0] = 30.0; nr['H'][0] = -16.0
    return B.abuild(B.unwrap_keys([(0, C), (6, coil), (11, kick), (18, tw), (25, nr), (WJ_N, F)]), WJ_N, lag={'RA': 1, 'LA': 1, 'H': 1})


# ------------------------------------------------------------------ ledge hang (hands over the ledge top)
HANG_T = [0.0, -4.0, 0.0, 0.0, 0.0, 0.0]


def hang_pose(T=HANG_T, sway=0.0):
    """arms straight up against the wall with the hands at the edge (hq_combat/Ledge Hang: arms ~174 up): a rigid R6 arm
    reaching over the edge would cut the ledge corner"""
    p = {'T': list(T), 'H': [0.0, 14.0, 0.0]}                                   # looking up at the ledge
    out = (0, 0, 1.0)
    p['RA'] = touch(T, 'R', 'A', (1.20, LEDGE_Y + 0.20, WALL_Z), LEDGE_BOX, out)
    p['LA'] = touch(T, 'L', 'A', (-1.20, LEDGE_Y + 0.20, WALL_Z), LEDGE_BOX, out)
    p['LL'] = touch(T, 'L', 'L', (-0.55 + 0.1 * sway, 0.10, WALL_Z), LEDGE_BOX, out)   # left toe braced on the wall
    p['RL'] = B.leg_to(T, 'R', (0.55, 0.0, 0.25 + 0.15 * sway))                 # right leg hanging
    return p


HANG_N = 72


def build_hang():
    keys = []
    for f in range(0, HANG_N + 1, 8):
        u = 2 * np.pi * f / HANG_N
        T = list(HANG_T); T[2] += 1.5 * np.sin(u); T[4] += 0.015 * np.sin(2 * u); T[3] += 0.02 * np.sin(u)
        q = hang_pose(T, np.sin(u + 0.8)); q['H'][1] += 2.0 * np.sin(u + 1.5); q['H'][0] += 3.0 * np.sin(u)
        keys.append((f, q))
    keys[-1] = (HANG_N, keys[0][1])
    return B.abuild(keys, HANG_N, loop=True, lag={'H': 3})


# ------------------------------------------------------------------ ledge climb (world space + root curve)
CLIMB_N = 54                                      # 0.9 s (critic r1: the side mantle at 0.8 s sat on the U3 limit)
CLIMB_RISE, CLIMB_FWD = LEDGE_Y, 1.75             # root: from the hang to standing on the ledge (feet 1 past the edge)
RISE_END, FWD_START = 0.55, 0.30                  # the root's rise is done by 55 % of the clip, its move forward starts at 30 %


def _ss(u): u = np.clip(u, 0, 1); return u * u * (3 - 2 * u)


def root_climb(f):
    """root offset (x, y, z) at clip frame f. It rises early (a rigid R6 arm can only swing over the edge once the shoulders
    are above it; hq_combat/Ledge Climb's arms come down by f11 too) and moves onto the ledge after. The movement script
    drives the HumanoidRootPart along the same curve (MovementConfig.MantleTime = CLIMB_N / 60, ClimbRiseEnd, ClimbFwdStart)."""
    u = f / CLIMB_N
    return np.array([0.0, CLIMB_RISE * _ss(u / RISE_END), -CLIMB_FWD * _ss((u - FWD_START) / (1 - FWD_START))])


def climb_keys():
    """world-space keys (root at (0, 3, 0) at f0; the ledge where the hang has it)"""
    H0 = B.from_frame(B.frames('PK_LedgeHang')[0])
    I = B.from_frame(B.frames('PK_Idle')[0]); top = {g: list(v) for g, v in I.items()}
    top['T'][4] += CLIMB_RISE; top['T'][5] -= CLIMB_FWD                           # standing on the ledge = idle f0 + the root's move
    up = (0, 1.0, 0)
    # f9: the pop: shoulders up past the edge (torso centre 5.5), arms swinging over it onto the top, legs hanging
    pT = [0.0, 6.0, 0.0, 0.0, 2.45, 0.12]
    pull = {'T': pT, 'H': [0.0, 4.0, 0.0], 'RA': touch(pT, 'R', 'A', (1.15, LEDGE_Y + 0.5, -1.55), LEDGE_BOX, up),
            'LA': touch(pT, 'L', 'A', (-1.15, LEDGE_Y + 0.5, -1.55), LEDGE_BOX, up)}
    pull['LL'] = touch(pT, 'L', 'L', (-0.55, 3.6, WALL_Z), LEDGE_BOX, (0, 0, 1.0)); pull['RL'] = B.leg_to(pT, 'R', (0.55, 3.35, 0.55))
    # f20: chest over the edge pressing down on the arms (hips now above the top); a side mantle like hq_combat/Ledge Climb
    # (critic r1): the torso rolls and the right leg lifts out to the side along the wall face before it comes round onto
    # the top, so the rigid leg cuts the corner far less than swinging straight through it
    oT = [0.0, 26.0, 12.0, 0.0, 3.55, -0.10]
    over = {'T': oT, 'H': [0.0, -8.0, 0.0], 'RA': touch(oT, 'R', 'A', (1.10, LEDGE_Y + 0.5, -1.30), LEDGE_BOX, up),
            'LA': touch(oT, 'L', 'A', (-1.10, LEDGE_Y + 0.5, -1.30), LEDGE_BOX, up)}
    over['RL'] = [10.0, 60.0, 0.0, 0.0, 0.0, 0.0]; over['LL'] = B.leg_to(oT, 'L', (-0.55, 3.5, 0.45))
    # f32: right foot up on the ledge, body coming over it, the trailing left leg out to the side (not under the edge)
    sT = [-4.0, 22.0, 7.0, 0.0, 4.85, -0.90]       # r2: 4.45 let the straightening legs sink into the top (f36-41)
    step = {'T': sT, 'H': [2.0, -6.0, 0.0], 'RA': [58.0, -18.0, 0.0, -0.10, -0.05, -0.10], 'LA': [54.0, -18.0, 0.0, -0.10, -0.05, -0.10]}
    # (arms carried forward and wide, clear of the legs that come up out to the side)
    step['RL'] = touch(sT, 'R', 'L', (0.5, LEDGE_Y, -1.40), LEDGE_BOX, up); step['LL'] = [0.0, 80.0, 0.0, 0.0, 0.0, 0.0]
    # f26: halfway: the right leg out and coming round over the top
    mid = B.mix(over, step, 0.5); mid['RL'] = [75.0, 45.0, 0.0, 0.0, 0.0, 0.0]
    # f43: rising onto both feet (critic r1: torso 0.2 higher, a rigid leg can't absorb the gap: feet were inside the top)
    rT = [-5.0, 9.0, 0.0, 0.0, 5.30, -1.60]
    rise = {'T': rT, 'H': [4.0, -5.0, 0.0], 'RA': [24.0, -18.0, 0.0, -0.08, -0.06, -0.05], 'LA': [22.0, -20.0, 0.0, -0.08, -0.05, 0.0]}
    rise['RL'] = list(top['RL']); rise['LL'] = list(top['LL'])                  # the stance's own legs: blends straight in
    return B.unwrap_keys([(0, H0), (10, pull), (20, over), (26, mid), (32, step), (43, rise), (CLIMB_N, top)])


def build_climb_world():
    return B.abuild(climb_keys(), CLIMB_N, lag={'H': 1})


def build_climb():
    """root-relative (what the Animator plays while the script moves the root along root_climb)"""
    out = []
    for f, P in enumerate(build_climb_world()):
        r = root_climb(f); out.append({k: (c - r, R) for k, (c, R) in P.items()})
    return out


B.add('PK_Jump', build_jump, refs=[('evade/Jump', None, None), ('movement/Jump', None, None)],
      note='take-off (physics lifts at f0): legs drive down f4, knees up f11, fall pose f20', priority='Action')
B.add('PK_Fall', build_fall, loop=True, refs=[('evade/Fall', None, None), ('haynob/fall', None, None)],
      note='arms up and out for balance, slow pedal, looking down', priority='Action')
B.add('PK_Land', build_land, refs=[('haynob/Land(lite)', None, None), ('hq_combat/Landed', None, None)],
      note='medium landing: feet down f0, arms come down f4, deepest f10 (hips back, torso -0.09, pitch 19), stance f26',
      priority='Action')
B.add('PK_WallCling', build_cling, loop=True, refs=[('hq_combat/WallRun Left', None, None)],
      note='facing the wall: right hand high, left hand out to the side, left foot on the wall; looking back over the shoulder',
      priority='Action2')
B.add('PK_WallJump', build_walljump, refs=[('movement/WallJumpOff', None, None)],
      note='kick-off in one drive (the root launches at f0): push off f6, twist under way f11, round f25, fall pose f32; '
           'root turned away from the wall; play with no fade (f0 = the cling world pose)', priority='Action2')
B.add('PK_WallJumpHang', lambda: build_walljump('PK_LedgeHang'), refs=[('movement/WallJumpOff', None, None)],
      note='the same kick-off from the ledge hang (Space + pulling away); f0 = the hang world pose', priority='Action2')
B.add('PK_LedgeHang', build_hang, loop=True, refs=[('hq_combat/Ledge Hang', None, None)],
      note='hands over the ledge top, left foot braced on the wall, looking up', priority='Action2')
B.add('PK_LedgeClimb', build_climb, refs=[('hq_combat/Ledge Climb', None, None), ('parkour/Climb', None, None)],
      note='0.9 s side mantle: pop f10, over the edge rolled 12 with the right leg out to the side f20, right foot up f32, '
           'both feet f43, stance f54; root follows root_climb. R6 limits (named): rigid arms swing over the edge from f1 '
           '(cut the face <= 0.37 for ~6 f), the legs cut the corner while coming up (Torso + Head never enter the ledge)',
      priority='Action2', root='climb')


def _wall_checks():
    out = {}
    C = B.frames('PK_WallCling')
    out['cling_hands_z'] = [round(float(B.end_of(C[0], p)[2]), 3) for p in ('Right Arm', 'Left Arm', 'Left Leg')]
    out['cling_wall_pen'] = round(max(B.box_pen(P, B.PARTS, (0, 0, WALL_Z - 50), (100, 100, 50)) for P in C), 3)
    Hn = B.frames('PK_LedgeHang')
    out['hang_hands'] = [np.round(B.end_of(Hn[0], p), 3).tolist() for p in ('Right Arm', 'Left Arm')]
    out['hang_pen'] = round(max(B.box_pen(P, B.PARTS, *LEDGE_BOX) for P in Hn), 3)
    W = build_climb_world()
    out['climb_pen_torso_head'] = max((round(B.box_pen(P, ('Torso', 'Head'), *LEDGE_BOX), 3), i) for i, P in enumerate(W))
    for p in ('Right Arm', 'Left Arm', 'Right Leg', 'Left Leg'):           # per limb: max depth, frame, frames deeper than 0.15
        d = [B.box_pen(P, (p,), *LEDGE_BOX) for P in W]
        out['climb_' + p.replace(' ', '')] = [round(max(d), 2), int(np.argmax(d)), int(sum(x > 0.15 for x in d))]
    return out


if __name__ == '__main__':
    import json
    import pk_loco  # noqa: F401
    for nm in ('PK_Jump', 'PK_Fall', 'PK_Land', 'PK_WallCling', 'PK_WallJump', 'PK_LedgeHang', 'PK_LedgeClimb'):
        fr = B.frames(nm); g = B.gates(nm, fr)
        print(nm, len(fr), 'f', json.dumps({k: g[k] for k in ('summary', 'seam', 'hitbox_top', 'arm_head', 'arm_leg', 'legs_cross') if k in g}),
              'clip', {k: v for k, v in g['clipping'].items() if (v[0] if isinstance(v, list) else v) > 0.05})
    print(json.dumps(_wall_checks()))
    print('chains: jump end vs fall f0 %.1e, walljump end vs fall f0 %.1e, land end vs idle f0 %.1e, climb f0 vs hang f0 %.1e' % (
        B.dist(B.frames('PK_Jump')[-1], B.frames('PK_Fall')[0]), B.dist(B.frames('PK_WallJump')[-1], B.frames('PK_Fall')[0]),
        B.dist(B.frames('PK_Land')[-1], B.frames('PK_Idle')[0]), B.dist(B.frames('PK_LedgeClimb')[0], B.frames('PK_LedgeHang')[0])))
    print('climb end vs idle f0 %.1e' % B.dist(B.frames('PK_LedgeClimb')[-1], B.frames('PK_Idle')[0]))
