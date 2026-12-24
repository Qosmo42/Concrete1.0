"""GS_Run: R6 counterpart of the Mixamo 'Great Sword Run2' (the forward run, sword trailing back-right). Legs, bounce and
foot contacts come from the approved run v5 (gen/run5.py: tucked trailing leg U22, the Run(LowHP) bounce the user asked for);
the torso, head and the two-handed hold are blocked from the reference. In place (Roblox's run slot moves the character).

    python critic/gs_review.py gs_run GS_Run ../gs        (PYTHONPATH=gen:ref:critic)
"""
import numpy as np

import m1
import run5 as R5
from gsword import *          # noqa: F401,F403  (pose, aim, add, BUILDERS, arm_part, periodic, frames, registries ...)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G

# Great Sword Run2 (ref 37 f, 0.62 s): the forward run, sword trailing. Ref: chest yaw -34..-84 (turned right, one twist per
# cycle: least turned just after the right contact, most just after the left), hips -13..-41; lean into the run 35 deg (pitch
# 20-32 / roll 16-32 because the chest faces right); blade 6-18 up pointing back-right (az -146..-166) held at the right
# chest, both arms forward in chest space (swing 89-101). R6: legs, bounce and foot contacts are run v5 (the user's approved
# run: tucked trailing leg U22, Run(LowHP) bounce); the one-block torso turns -45 +-13 (between chest and hips), pitch 26 and
# roll 22 carry the lean, +-1.5 / +-2 per step (U21); the head looks down the run. Phase: run v5 right contact u 0.556 =
# ref f30, so ref f = 37 * (u + 0.255).
RUN_YAW, RUN_TWIST = -45.0, 13.0
LEG_SPREAD = 0.45


def run_channels(u):
    yaw = RUN_YAW + RUN_TWIST * np.cos(2 * np.pi * (u - 0.988)) + 3.0 * np.cos(4 * np.pi * (u - 0.2))
    st = ((u - R5.U_CONTACT['L']) % 0.5) / 0.5
    pitch = 26 + 1.5 * np.cos(2 * np.pi * (st - 0.2))
    side = np.cos(2 * np.pi * (u - (R5.U_CONTACT['R'] + R5.STANCE / 2 + 1 / 18)))
    roll = 22 - 2.0 * side
    return yaw, pitch, roll, 0.05 * side, 0.05 * np.cos(2 * np.pi * (st - 0.1))


def run_keys():
    """arm keys at 4 phases (blade from the ref at the matching frame), solved in that phase's torso space"""
    out = []
    for f, (el, az), arm in ((0, (8, -146), (92, -16)), (9, (16, -153), (93, -18)), (18, (15, -164), (92, -10)), (27, (9, -155), (95, -9))):
        yaw, pitch, roll, _x, _z = run_channels(f / R5.N)
        p = pose(dict(T=[yaw, pitch, roll, 0, 0, 0], H=[0, 0], RA=[arm[0], arm[1], 0, 0.1, -0.2, -0.1], LF=GUARD['LF'], RF=GUARD['RF']))
        q = aim(p, el, az, tag=f'run{f}')
        out.append((f, q['RA']))
    out.append((R5.N, out[0][1]))
    return out


def run_frames():
    save = R5.channels
    R5.channels = run_channels
    try:
        m1._PCH.clear(); fr = [dict(P) for P in R5.chain_frames()]       # run v5 repeats frame 0 as the same object at the end
    finally:
        R5.channels = save
    RA = periodic(run_keys(), R5.N)
    for f, P in enumerate(fr):
        bt = max(-float(R5.fLEG((f % R5.N) / R5.N)), 0) / R5.TRAIL; bt = bt * bt * (3 - 2 * bt)   # right leg's back-swing share
        for leg, sx, dz, rot, tuck in (('Right Leg', 1, -0.3, 20.0, 0.7 * bt), ('Left Leg', -1, 0.0, -0.3 * RUN_YAW, 0.0)):
            # the turned torso brings the hip sockets 0.7 apart: spread the legs (detach); run v5 swings the legs in a plane
            # turned 0.3 * yaw, which with the -45 offset skidded the planted feet 0.63-0.71 sideways per contact (critic r1):
            # turn each leg back about its top; the right leg sits 0.3 forward, and on its back swing it tucks 0.7 in so its
            # top stays under the turned torso instead of hanging off the right hip (U22, critic r2)
            c, R = P[leg]; c = c + np.array([sx * LEG_SPREAD, 0, 0]); top = c + R @ np.array([0, 1.0, 0]); Q = m1.Ry(rot)
            P[leg] = (top + Q @ (c - top) + np.array([-tuck, 0, dz]), Q @ R)
        T, RT = P['Torso']; yaw = run_channels((f % R5.N) / R5.N)[0]
        ra = list(RA[f]); P['Right Arm'] = arm_part(T, RT, 'R', ra)
        P['Left Arm'] = arm_part(T, RT, 'L', [ra[0], 38, 0, 0.6, ra[4], 0.2])
        RH = m1.Ry(0.15 * yaw) @ m1.Rx(-6)                       # world: face down the run (critic r1: -0.85*yaw looked 29-51 left)
        P['Head'] = (T + RT @ np.array([0, 1.0, 0]) + RH @ np.array([0, 0.5, 0]) + np.array([0, R5.HEAD_Y36[f % R5.N], 0]), RH)
    return fr


G.BUILDERS['GS_Run'] = run_frames
CLIPS['GS_Run'] = ([(f, None, None) for f in (0, 9, 18, 27, R5.N)], None)
LH['GS_Run'] = [(0, R5.N)]; REF['GS_Run'] = 'Great Sword Run2'; LOOPS.add('GS_Run')
NOTES['GS_Run'] = 'legs/bounce = run v5 (U22, Run(LowHP) bounce); torso -45+-13 (ref chest -58+-25, hips -27); lean 35 deg as pitch 26/roll 22; in place'
ANCHORS['GS_Run'] = [(int(round(37 * ((u / 36 + 0.255) % 1))), u) for u in (0, 9, 18, 27)]



if __name__ == '__main__':
    import slam2 as S
    rep = {}; fr = frames('GS_Run', rep)
    print('GS_Run', len(fr), 'weapon in body %.2f' % max(S.weapon_in_body(P, W) for P in fr), 'left detach %.2f' % max(rep['left_detach']))
    for row in AIM_LOG: print('  aim', row)
