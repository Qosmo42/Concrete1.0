# Dash strike v1 (2026-10-04, user: "I want to see how good your combat animating got with these rules" -> picked
# "Dash strike: sprint in, lunge into a heavy punch, recover to stance").
# One-shot clip that starts inside the action run (run5, frame RUN0) so it can be played straight out of SprintRun:
#  - run part keeps U21 calm torso, U22 tucked back leg, U23 low connected arms (it IS run5 for the first frames);
#  - last stride: right arm stays back on the socket (coil), left arm rises to guard, left foot reaches for the plant;
#  - plant: lead foot lands far forward, torso brakes from the 40 deg run lean (haynob RunEnd: lean back to stop),
#    rear foot touches down behind with the heel up (U9 power from the back leg);
#  - cross: coil -> tension -> strike accelerating into contact (late key at impact-3), lunge + lean into the hit,
#    rear heel drives and pivots, arm detaches to full reach (U23 "not afraid to detach when needed"), soft overshoot,
#    contact beat (U16), follow-through in the twist (U15), recovery slower than the strike, ends in combat stance.
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (set here at import before 2026-10-12; see m1.FLAG_NAMES)
import numpy as np
import m1
from m1 import Rx, Ry, Rz
from scipy.spatial.transform import Rotation as Rot
import run5
from combo5 import K, add, blend, setg, S0

RUN0 = 20                      # clip frame 0 = run5 frame 20 (right foot just landed, right arm swinging back)
RUN = run5.chain_frames()[:-1]
N_RUN = len(RUN)


def run_frame(f):
    return RUN[(RUN0 + f) % N_RUN]


def to_key(P):
    """run5 pose -> m1 key (torso euler + offsets, head, arms in torso space + detach, feet targets)"""
    T, RT = P['Torso']
    a, b, c = Rot.from_matrix(RT).as_euler('YXZ', degrees=True)
    k = {'T': [a, -b, c, T[0], T[1] - 3, T[2]]}
    hc, RH = P['Head']
    hy, hp, _ = Rot.from_matrix(RT.T @ RH).as_euler('YXZ', degrees=True)
    k['H'] = [hy, hp]
    for g, nm, s in (('LA', 'Left Arm', -1), ('RA', 'Right Arm', 1)):
        cc, Rl = P[nm]
        sw, zz, tw = Rot.from_matrix(RT.T @ Rl).as_euler('XZY', degrees=True)
        off = RT.T @ (cc - T - Rl @ np.array([s * 0.5, -0.5, 0])) - m1.JOINT[g]
        k[g] = [sw, -zz / s, tw, -s * off[0], off[1], off[2]]
    for g, nm in (('LF', 'Left Leg'), ('RF', 'Right Leg')):
        cc, R = P[nm]
        foot = cc - R[:, 1]
        yaw = np.degrees(np.arctan2(-R[2, 0], R[0, 0]))
        k[g] = [foot[0], max(foot[1], 0.0), foot[2], yaw]
    return k


k0, k2, k4 = (to_key(run_frame(f)) for f in (0, 2, 4))

# ---- last stride: right arm held back (connected), left arm up to guard, left leg reaching for the plant ----
LZ_PLANT = -1.45               # lead foot lands far forward
s_reach = setg(k4, T=[-32, 34, 2, 0.0, 0.02, -0.05], H=[26, -14],
               RA=[15, 8, 0, 0.0, -0.12, 0.45],                      # back arm comes through low on the socket (U23)
               LA=[120, 28, 0, 0.20, -0.30, -0.40],                  # lead arm rises to guard, low on the torso
               LF=[-0.55, 0.40, -1.00, -10], RF=[0.70, 0.45, 1.30, -30])   # rear leg trails tucked after the push (U22)
# ---- plant: heel lands, torso brakes back from the run lean and sinks; rear foot touches down behind, heel up ----
s_plant = setg(s_reach, T=[-48, 20, 4, 0.04, -0.12, 0.10], H=[34, -8],
               RA=[72, 14, 0, 0.05, -0.32, 0.55],                    # fist cocked at the ribs: forearm level, elbow back
               LA=[126, 32, 0, 0.36, -0.26, -0.40],
               LF=[-0.55, 0, LZ_PLANT, -10], RF=[0.78, 0.30, 0.75, -45])
s_coil = setg(s_plant, T=[-50, 14, 6, 0.06, -0.10, 0.20], H=[38, -6], RA=[86, 18, 0, 0.10, -0.32, 0.62],
              RF=[0.80, 0.08, 0.70, -50])                            # weight settles over the rear foot (U9 load)
s_tens = add(s_coil, 'T', [-3, 0.5, 0, 0, -0.02, 0.03])
# ---- cross: hips drive off the rear foot, lean into the hit, arm to full reach ----
s_imp = setg(s_tens, T=[42, 20, -5, 0.06, -0.10, -0.83], H=[-32, -10],
             RA=[114, 30, 0, 0.62, 0.02, -1.36], LA=[140, 38, 0, 0.45, -0.30, -0.25],
             LF=[-0.55, 0, LZ_PLANT, -10], RF=[0.62, 0.32, 0.62, 40])  # rear heel up and pivoted: the drive
s_pre = setg(blend(s_tens, s_imp, 0.55), RF=[0.70, 0.20, 0.66, 10], RA=[100])
s_ov = setg(add(s_imp, 'T', [18, 1, 0, 0, 0, 0.03]), RA=[110, 32, 0, 0.60, 0.02, -1.26], H=[-38], LA=[134],
            RF=[None, None, None, 48])            # overshoot in the twist; arm eases back, lunge settles (no copied keys = no freeze)
s_fol = setg(add(s_imp, 'T', [40, 0, -1, 0, 0.01, 0.04]), RA=[108, 34, 0, 0.56, 0.0, -1.18], H=[-40], LA=[130],
             RF=[None, None, None, 52])           # keeps turning through the contact beat (U15/U16)
s_rec = setg(blend(s_fol, S0, 0.35), RA=[118, 28, 0, 0.45, -0.20, -0.70], RF=[0.75, 0.20, 0.70, 5])   # arm back first, rear heel starts down
s_fall = setg(blend(s_rec, S0, 0.6), RF=[0.80, 0.25, 0.75, -40])     # then the rear heel comes down
s_slide = setg(blend(s_fall, S0, 0.7), LF=[-0.58, 0.36, (LZ_PLANT - 0.95) / 2, -13])   # lead foot slides back to stance

# timing: the plant lands where run5's next left contact would (clip f18-19), so the stride keeps the run's rhythm
KEYS = [K(0, k0), K(2, k2), K(4, k4), K(8, setg(blend(k4, s_reach, 0.5), LF=to_key(run_frame(8))['LF'])),
        K(11, setg(blend(k4, s_reach, 0.8), LF=to_key(run_frame(11))['LF'])), K(14, s_reach), K(19, s_plant),
        K(23, s_coil), K(26, s_tens), K(31, s_pre), K(34, s_imp), K(37, s_ov), K(43, s_fol), K(50, s_rec),
        K(55, s_fall), K(61, s_slide), K(67, S0)]
IMPACT = 34
LAG = {'H': 2, 'LA': 1, 'RA': 1, 'Tch': {1: 2, 2: 3, 3: 2}}
LEG_HANDOVER = (4, 16)
BLEND_IN = 6                   # frames: run5 -> keyed pose (the converted keys don't detach the legs exactly like run5)


def _mix(A, B, w):
    out = {}
    for p in A:
        ca, Ra = A[p]; cb, Rb = B[p]
        q = Rot.from_matrix(np.stack([Ra, Rb]))
        r = Rot.from_quat(q.as_quat()[0]) if w <= 0 else Rot.from_matrix(Rb) if w >= 1 else None
        if r is None:
            from scipy.spatial.transform import Slerp
            r = Slerp([0, 1], q)([w])[0]
        out[p] = ((1 - w) * ca + w * cb, r.as_matrix())
    return out


def chain_frames():
    m1._PCH.clear()
    kf = m1.build(KEYS, LAG)
    out = []
    for f, P in enumerate(kf):
        u = min(f / BLEND_IN, 1.0); w = u * u * (3 - 2 * u)
        Q = _mix(run_frame(f), P, w) if w < 1 else dict(P)
        # the trailing left leg is detached/tucked in run5 (U22), which the keyed leg can't copy: keep run5's leg until it
        # swings through under the hip (detach ~0 there), then hand over
        v = min(max((f - LEG_HANDOVER[0]) / (LEG_HANDOVER[1] - LEG_HANDOVER[0]), 0.0), 1.0); v = v * v * (3 - 2 * v)
        if v < 1: Q['Left Leg'] = _mix({'L': run_frame(f)['Left Leg']}, {'L': P['Left Leg']}, v)['L']
        out.append(Q)
    return out


CUTS = {'DashStrike_v1': (0, 67)}
IMPACT_ABS = {'DashStrike_v1': IMPACT}
