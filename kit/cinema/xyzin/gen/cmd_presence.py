"""Command_Presence (2026-10-13): one-shot R6 emote, a commanding presence.

Asked (chat, 2026-10-13): "Make an animation where the player model goes from standing still. Puts his head down and looks
slightly downwards left, raises his hand and takes a powerful stance, commanding an entire room to his will."

Beats (60 fps): still f0-12 -> the head drops and turns down-left, the chest settles forward and leans toward the look (f12-40)
-> gathering, still sinking (f40-56) -> coil: torso turned 12 left and sunk, the right hand to the left hip (f64) -> the rise:
hips unwind first, the right foot steps back 0.55 into a wide stagger (airborne f66-79, planted f81), the hand drives up to the
top (f90, marker "Pose") -> settle, then the draw: the hand gathers across the chest at collarbone height while the body turns
into it (f95-109) -> a breath (f109-113) -> the command: hips, torso, then the hand sweeps out level over the room (fastest
f118-120), braking through f123 (marker "Command") while the chin dips (a nod) and the torso overshoots (f125) -> settle and a
slow drift up to the end (f168). The head stays world-locked 12 left and ~13 down through the stance (eyes from under the brow).
Critic: 3 rounds (Revise, Revise, Ship), round-3 polish applied (ramped sweep, level hand, rise stretched to 26 f).

References (U25, graphed by critic/cmd_graph.py): MixamoRef "Sword And Shield Power Up" (gather with the head dropped forward,
then a burst into a held chest-out power stance, arms flared down and out, staggered narrow feet) and "Sword And Shield Casting"
(the right arm raised up and out, held). House deviations, named on the graph: chest out 6 at most (U32 upright stance; the
ref leans back ~20), the body can't rise above standing (R6 straight legs; the ref's hips rise 0.15), the raise takes 26 f
(the ref's 12 f snaps at ~25 deg/f@30, U3), the head stays lowered to the left (the user's direction; the ref looks up).
Feet: the left stays planted all clip (no skate), the right steps back 0.55 and out 0.12, toes out 12 (a wide stagger like the ref, soles flat,
U30/U33).

    python gen/cmd_presence.py              (self-check: gates)
    python gen/cmd_presence.py export <dir>  (cmd_rig.json for drive_rig, cmd_clips.json for Studio)
"""
import numpy as np

import m1
import pk_base as B
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # same m1 build flags as pk_base (its frames() builds every clip here; README v19)

NAME = 'Command_Presence'
N = 168
COMMAND_F = 123          # marker "Command": the sweep lands (VFX / sound hook)
POSE_F = 90              # the stance lands (hand at the top)

REST = {'T': [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], 'H': [0.0, 0.0],
        'RA': [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], 'LA': [0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        'LF': [-0.5, 0.0, 0.0, 0.0], 'RF': [0.5, 0.0, 0.0, 0.0]}
RF_SET = [0.62, 0.0, 0.55, -12.0]          # the stepped-back right foot (wide stagger, toes out)


def P(T, H, RA, LA, RF=None):
    return {'T': list(T), 'H': list(H), 'RA': list(RA), 'LA': list(LA), 'LF': list(REST['LF']), 'RF': list(RF or REST['RF'])}


# groups: T [yaw(+ face left), pitch(+ fwd), roll(+ top to its left), x, y, z]; H [yaw(+ left), pitch(+ chin up)] rel. torso;
# arms [swing(+ fwd, 180 = up), inward(+ toward centre), twist, ox(+ in), oy(+ up), oz(+ back)]; feet world [x, y, z, yaw].
# The raised and flared arms are blocked as WORLD directions (elevation above horizontal, azimuth + = to the character's
# right of world forward) and turned into the arm's swing / inward for that key's torso (pk_base.aim): critic r0 sheet showed
# m1's (swing 154, inward -31) pointing the arm half sideways and low, a V with the left arm from the back camera.


def wdir(elev, az):
    e, a = np.radians(elev), np.radians(az)
    return np.array([np.cos(e) * np.sin(a), np.sin(e), -np.cos(e) * np.cos(a)])


def arm(T, side, elev, az, off, twist=0.0):
    sw, inw = B.aim(T, side + 'A', wdir(elev, az))
    return [sw, inw, twist] + list(off)


def K(f, T, H, ra, la, RF=None):
    """ra / la: ('dir', elev, az, (ox, oy, oz)) for a world-aimed arm, or a plain m1 arm row"""
    RA = arm(T, 'R', *ra[1:]) if ra[0] == 'dir' else ra
    LA = arm(T, 'L', *la[1:]) if la[0] == 'dir' else la
    return (f, P(T, H, RA, LA, RF))


Z6 = [0.0] * 6
KEYS = [
    K(0,   REST['T'], REST['H'], Z6, Z6),
    K(12,  REST['T'], REST['H'], Z6, Z6),                                                     # standing still
    K(26,  [2.5, 2.5, 0.8, 0, -0.01, 0], [9, -14], [2, 2, 0, 0.0, -0.01, 0], [2, 2, 0, 0.0, -0.01, 0]),
    K(40,  [6.0, 5.5, 1.6, 0, -0.03, 0.01], [14, -27], [5, 3, 0, -0.06, 0.04, -0.04], [4, 2, 0, -0.05, 0.01, 0]),        # head down-left
    K(56,  [8.0, 7.5, 1.6, -0.01, -0.055, 0.01], [15, -31], [12, 5, 0, -0.14, 0.08, -0.12], [5, 1, 0, -0.10, 0.04, 0]),  # gathering, still sinking
    K(64,  [12.0, 7.0, 1.5, -0.03, -0.08, 0.02], [12, -31], ('dir', -58, -35, (-0.10, 0.06, -0.30)), [3, 0, 0, -0.10, 0.03, 0]),  # coil: hand to the left hip
    K(73,  [3.0, 2.0, 0.4, -0.05, -0.06, 0.04], [18, -27], ('dir', -28, 12, (-0.05, 0.02, -0.14)), ('dir', -80, -100, (-0.03, -0.04, 0.04)),
       RF=[0.60, 0.25, 0.28, -6]),                                                  # unwind, right foot in the air
    K(81,  [-5.5, -4.0, 1.0, -0.01, -0.045, 0.12], [19, -21], ('dir', 38, 36, (-0.1, 0.1, -0.14)), ('dir', -74, -104, (-0.04, -0.05, 0.08)),
       RF=RF_SET),                                                  # foot planted, hand driving up
    K(90,  [-8.5, -5.8, 1.4, 0, -0.045, 0.16], [21.0, -19], ('dir', 57, 38, (-0.12, 0.15, -0.18)), ('dir', -72, -105, (-0.05, -0.05, 0.1)),
       RF=RF_SET),                                                  # the stance lands, hand at the top (POSE)
    K(95,  [-8.2, -5.5, 1.3, 0, -0.05, 0.17], [20.7, -19], ('dir', 55, 37.5, (-0.12, 0.14, -0.18)), ('dir', -72, -105, (-0.05, -0.05, 0.1)),
       RF=RF_SET),                                                  # settle; the draw starts
    K(109, [-3.5, -4.6, 0.6, 0, -0.055, 0.16], [16.0, -18], ('dir', 33, -12, (-0.06, 0.08, -0.26)), ('dir', -71, -103, (-0.05, -0.05, 0.1)),
       RF=RF_SET),                                                  # draw: hand gathered across the chest at collarbone height, body turned into it
    K(113, [-5.6, -4.8, 0.9, 0, -0.055, 0.16], [18.1, -18], ('dir', 32, -9, (-0.07, 0.08, -0.28)), ('dir', -71, -103, (-0.05, -0.05, 0.1)),
       RF=RF_SET),                                                  # breath (near-stop); the hips start to unwind first
    K(117, [-9.6, -5.3, 1.7, 0, -0.053, 0.16], [22.1, -18.3], ('dir', 30.5, 2, (-0.1, 0.08, -0.3)), ('dir', -71, -105.5, (-0.05, -0.05, 0.11)),
       RF=RF_SET),                                                  # torso leads the sweep
    K(121, [-12.6, -5.8, 2.5, 0, -0.05, 0.16], [25.1, -20.5], ('dir', 29, 36, (-0.13, 0.08, -0.3)), ('dir', -70.5, -109, (-0.05, -0.05, 0.12)),
       RF=RF_SET),                                                  # the hand sweeps out level over the room, fastest
    K(125, [-14.0, -6.2, 3.0, 0, -0.05, 0.16], [26.5, -22.5], ('dir', 28, 55, (-0.16, 0.08, -0.29)), ('dir', -70, -112, (-0.05, -0.05, 0.12)),
       RF=RF_SET),                                                  # braking past COMMAND (f123); torso overshoots, chin dips (the nod)
    K(130, [-13.8, -6.2, 2.7, 0, -0.05, 0.16], [26.3, -20.5], ('dir', 28, 60, (-0.18, 0.08, -0.26)), ('dir', -70, -112, (-0.05, -0.05, 0.12)),
       RF=RF_SET),
    K(136, [-13.3, -6.1, 2.3, 0, -0.05, 0.16], [25.8, -18.5], ('dir', 28.3, 61.5, (-0.18, 0.08, -0.23)), ('dir', -70.5, -111, (-0.05, -0.05, 0.115)),
       RF=RF_SET),                                                  # hand overshoot
    K(143, [-12.9, -6.1, 1.9, 0, -0.05, 0.16], [25.4, -18], ('dir', 28.8, 60.5, (-0.18, 0.08, -0.2)), ('dir', -71, -110, (-0.05, -0.05, 0.11)),
       RF=RF_SET),                                                  # settle
    K(N,   [-12.4, -6.6, 1.5, 0, -0.045, 0.16], [24.9, -18], ('dir', 30, 59.5, (-0.18, 0.09, -0.2)), ('dir', -71.5, -110, (-0.05, -0.05, 0.11)),
       RF=RF_SET),                                                  # hold: hand drifts up, chest lifts
]
LAG = {'T': 0, 'H': 0, 'RA': 0, 'LA': 2, 'LF': 0, 'RF': 0, 'Tch': {2: 3}}   # roll trails the turn by 3 f


def build():
    keys = [(f, p, 'lin') for f, p in KEYS]
    m1._PCH.clear(); fr = m1.build(keys, LAG, N=N); m1._PCH.clear()
    return fr


B.add(NAME, build, note='one-shot: still -> head down-left -> right hand raised, staggered power stance -> command press -> hold',
      refs=[('mixamo/Sword And Shield Power Up', None, None), ('mixamo/Sword And Shield Casting', None, None)],
      priority='Action', markers={'Pose': POSE_F, 'Command': COMMAND_F})


def export(out):
    """cmd_rig.json (blender deltas for drive_rig), cmd_clips.json (clip JSON for studio/import_direct, markers in seconds)"""
    import json, os
    import export_bl, rbx_export
    os.makedirs(out, exist_ok=True); fr = B.frames(NAME)
    ep, er = rbx_export.check(fr); assert ep < 1e-6 and er < 1e-6, (ep, er)
    json.dump({NAME: export_bl.conv(fr)}, open(os.path.join(out, 'cmd_rig.json'), 'w'), separators=(',', ':'))
    json.dump({NAME: rbx_export.clip_json(fr, priority='Action', markers={'Pose': POSE_F, 'Command': COMMAND_F})},
              open(os.path.join(out, 'cmd_clips.json'), 'w'), separators=(',', ':'))
    return len(fr)


if __name__ == '__main__':
    import sys
    if sys.argv[1:2] == ['export']:
        print(export(sys.argv[2])); sys.exit()
    import json
    fr = B.frames(NAME); g = B.gates(NAME, fr)
    print(NAME, len(fr), 'f', json.dumps({k: g[k] for k in ('summary', 'hitbox_top', 'hitbox_low', 'arm_head', 'arm_leg', 'legs_cross')}))
    print('  peak', {k: v for k, v in g['peak_deg_per_frame'].items()}, '\n  jerk', g['jerk'])
    print('  clipping', g['clipping'], '\n  slide', g['planted_slide'], 'low', g['lowest_corner'])
    print('  sole', {k: (v if k == 'ok' else (v['planted'], v['tilt_max'], v['lean_max'], v['side'], v['top_slide'], v['top_slide_z'])) for k, v in g['sole'].items()})
