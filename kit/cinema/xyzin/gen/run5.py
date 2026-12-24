# Action run v4: user (2026-10-04): "watch the run cycle from the back ... Make a graph of the bounce motion they use and get it as
# close as possible with the current run cycle" (haynob Run(LowHP)). The bounce is the reference's torso height per step,
# time-warped so its foot contacts land on ours (each step keeps its own shape; 0.19 peak to peak): high at contact,
# lowest at ~45 % of the step, a quick rise at 55-70 %, high plateau into the next contact. Side-to-side stays calm (U21).
# --- v3 header ---
# Action run v3: user (2026-10-04), pointing at haynob Run(LowHP) t=0.28: "take note of the angle on the leg ... apply this to run cycles,
# walk cycles. general movement" + "see how while its still separated it's not moving extremely far away from the model".
# Measured there: trailing leg -113..-115 deg (past horizontal), its top dropped ~0.45 below the socket and kept UNDER the torso
# (torso-space detach forward ~1.0, not back), foot end only ~1.9 behind the torso centre. v2 trailed at -83 with the leg top
# pushed 1.1 back and the foot 3.15 behind. v3: trailing extreme to ~-112, leg detach down/forward on the back swing.
# --- v2 header ---
# Action run v2: user (2026-10-04) "the swaying left and right is too much ... limit bounces and swaying to very little unless specified by user".
# v1 swayed x +-0.45 / roll +-6 / bob 0.25 (references sway +-0.02..0.1). v2: sway, roll, surge, pitch bob, flight lift and vertical bob cut to a trace;
# the stance foot keeps floor contact by sliding the leg on its socket (detach), not by bobbing the torso.
# --- v1 header ---
# Action run v1 (critic round 1 applied: stance-only contact solve, swing-foot clearance, arm off the chest, roll) — vague-prompt test ("make me a cool run cycle for my action game"), no user reference.
# Built only from what the skill documents:
#  - limb curves: skill § Measured R6 sprint, "v4.1 smooth (default)" ARM / LEG / YAW (Ref B, user: "insanely huge jump
#    in quality", then "great job on smoothing it out") — 18 f @30 = 0.6 s, kept at 0.6 s so the 35 deg/f cap holds
#    (the combat-run references hq_combat/Run, haynob/Run(V2) are 0.533 s but peak at 67-71 deg/f);
#  - loose torso v4.2 (pitch 40 +-5 digging in after contact, surge, sway over the planted foot, roll independent of yaw);
#  - detach offsets, but legs only slide fore/aft (an upward leg detach pushes the leg into the torso: U8 "clipping");
#  - arms cross the body (Evade run +-30 deg abduction), head keeps the face forward.
# In place, authored for Roblox's Animate run (speed / 14.5).
M1_FLAGS = dict(SMOOTH=False, NO_INTRUDE=False)   # m1 build flags for this module's clips (the defaults; see m1.FLAG_NAMES)
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.spatial.transform import Rotation as Rot

FPS = 60
N = 36                                     # 0.6 s loop at 60 fps
ARM_BACK = 0.7
ARM_CAP = 30.0
ARM = [35, 68, 85, 83, 68, 43, 10, -23, -56, -89, -109, -117, -122, -121, -97, -64, -31, 2]
# U23 (2026-10-04, user pointing at BestRunAnimR6 Run1-3: "take note of how low they go on the torso and how they're still
# connected yet not afraid to detach when needed"): refs swing back only -20..-63 deg in torso space (ours was -82), so the
# back half of the swing is scaled to 0.7 (torso-space back ~ -45); the forward half already matches (torso ~127 vs 120-136).
ARM = [v if v > 0 else round(v * ARM_BACK, 1) for v in ARM]
LEG = [-79.5, -82.2, -83.5, -82.3, -70.2, -37.2, -4.2, 28.8, 51.1, 50.2, 38, 25.5, 13, 0.5, -12, -31.8, -53.2, -70.6]
YAW = [17.6, 18.3, 17.9, 16.7, 13.4, 7.2, 0.1, -6.9, -13.6, -17.6, -18.3, -17.9, -16.7, -13.4, -7.2, -0.1, 6.9, 13.6]
PITCH0, PITCH_AMP = 40.0, 1.5
SWAY, SURGE, ROLL = 0.05, 0.05, 2.0          # roll +-6 measured on the sprint reference (7.5 in -> +-6.25 out)
ABD = 30.0                                 # forward arm across the chest (refs -20..-43 measured)
ABD_BACK = 12.0                            # back arm slightly out (refs +13 avg)                                 # arms swing across the body (30 pressed the forward arm flat on the chest)
FLIGHT_LIFT = 0.0                          # the reference has no flight hop; the bounce curve carries the height
REF_Y30 = [-0.055, -0.073, -0.088, -0.1, -0.105, -0.079, -0.023, 0.035, 0.064, 0.069, 0.072, 0.074, 0.077, 0.055, 0.006, -0.033, -0.054, -0.069, -0.08, -0.084, -0.059, -0.003, 0.053, 0.08, 0.082, 0.082, 0.078, 0.066, 0.031, -0.02]
HEAD_Y36 = [0.008, 0.017, 0.026, 0.033, 0.037, 0.037, 0.032, 0.018, 0.001, -0.016, -0.03, -0.04, -0.046, -0.049, -0.051, -0.049, -0.045, -0.04, -0.032, -0.023, -0.013, -0.001, 0.017, 0.039, 0.051, 0.047, 0.033, 0.015, -0.001, -0.012, -0.019, -0.023, -0.023, -0.019, -0.012, -0.002]
# ^ neck slide (world y) so the head bounce also matches the reference: its head lags the torso and dips deeper (max 0.05)
REF_CONTACT = (28, 11, 30)                 # Run(LowHP) at 60 fps: left foot lands f28, right f11, 30-frame cycle (uneven 13/17-frame steps)
BOUNCE_SCALE = 1.0                         # 1 = the reference's bounce
LEG_DROP, LEG_TUCK = 0.45, 0.95             # trailing-leg detach in torso space (ref Run(LowHP): down 0.45-0.49, forward 0.96)
BOB = 0.15                                 # keep 15 % of the contact-solve height change (v1: 100 %, 0.25 studs)
U_CONTACT = {'R': 10 / 18, 'L': 1 / 18}    # right leg planted f10-f14 of 18 (skill), left half a cycle later
STANCE = 4.5 / 18


def per(arr):
    u = np.arange(len(arr) + 1) / len(arr)
    return CubicSpline(u, list(arr) + [arr[0]], bc_type='periodic')


TRAIL = 112.0                              # trailing-leg extreme (deg past vertical-down, backwards); v2 83.5, ref Run(LowHP) 113-115
def _trail(v, lo=-30.0, hi=-83.5):
    if v >= lo: return v
    w = min((lo - v) / (lo - hi), 1.0); w = w * w * (3 - 2 * w)
    return v * (1 + (TRAIL / 83.5 - 1) * w)
def _capped(d, cap=31.0, fixed=range(10, 15)):
    """closest periodic curve to d with |step| <= cap per 30 fps frame and an ease term; planted frames fixed (skill: speed cap)"""
    from scipy.optimize import minimize
    d = np.array(d, float); n = len(d)
    w = np.where(np.abs(d) > 75, 4.0, 1.0)                                  # keep the extremes
    f = lambda x: np.sum(w * (x - d) ** 2) + 2.0 * np.sum((np.roll(x, -1) - 2 * x + np.roll(x, 1)) ** 2)
    cons = [{'type': 'ineq', 'fun': lambda x: cap - (np.roll(x, -1) - x)}, {'type': 'ineq', 'fun': lambda x: cap + (np.roll(x, -1) - x)}]
    cons += [{'type': 'eq', 'fun': (lambda x, i=i: x[i] - d[i])} for i in fixed]
    return list(np.round(minimize(f, d, constraints=cons, method='SLSQP', options={'maxiter': 500}).x, 2))
LEG = _capped([_trail(v) for v in LEG])
ARM = _capped(ARM, cap=ARM_CAP, fixed=())                           # abduction swap front/back adds speed; keep arms <= 35 deg/f
fARM, fLEG, fYAW = per(ARM), per(LEG), per(YAW)
dLEG = fLEG.derivative()
def Rx(a): return Rot.from_euler('x', a, degrees=True).as_matrix()
def Ry(a): return Rot.from_euler('y', a, degrees=True).as_matrix()
def Rz(a): return Rot.from_euler('z', a, degrees=True).as_matrix()
CORN = np.array([[a, b, c] for a in (-.5, .5) for b in (-1, 1) for c in (-.5, .5)])


def channels(u):
    """torso channels at cycle phase u (0..1)"""
    yaw = float(fYAW(u % 1))
    # step phase: since the most recent contact (either foot), 0 = contact
    s = ((u - U_CONTACT['L']) % 0.5) / 0.5
    pitch = PITCH0 + PITCH_AMP * np.cos(2 * np.pi * (s - 0.2))
    surge = SURGE * np.cos(2 * np.pi * (s - 0.1))                       # + = back: brakes on landing
    mid_R = U_CONTACT['R'] + STANCE / 2
    side = np.cos(2 * np.pi * (u - (mid_R + 1 / 18)))                   # +1 over the right foot
    return yaw, pitch, -ROLL * side - 0.15 * yaw, SWAY * side, surge


def flight(u):
    """small lift while neither foot is planted"""
    out = 0.0
    for c in U_CONTACT.values():
        a = ((u - c) % 1)                                               # time since this foot's contact
        if STANCE < a < 0.5:                                            # after this foot leaves, before the other lands
            t = (a - STANCE) / (0.5 - STANCE); out = max(out, np.sin(np.pi * t))
    return FLIGHT_LIFT * out


def pose_at(u, ty=0.0):
    yaw, pitch, roll, x, z = channels(u)
    RT = Ry(yaw) @ Rx(-pitch) @ Rz(roll)
    T = np.array([x, 3 + ty, z])
    P = {'Torso': (T, RT)}
    RH = Ry(0.15 * yaw) @ Rx(-(0.5 * pitch - 8))                        # face kept forward, looks ahead
    P['Head'] = (T + RT @ np.array([0, 1, 0]) + RH @ np.array([0, 0.5, 0]), RH)
    for side, s, du in (('Right', 1, 0.0), ('Left', -1, 0.5)):
        sw = float(fARM((u + du) % 1)); a = max(sw, 0) / 85.0; b = max(-sw, 0) / 85.0
        Ra = Ry(0.5 * yaw) @ Rx(sw) @ Rz(-s * ABD * a + s * ABD_BACK * b)   # forward arm crosses the centreline
        # U23 detach, fitted on BestRunAnimR6 Run1-3 (torso space, st = torso-space swing): the arm DROPS as it swings
        # forward (-0.5 at the front: its shoulder end sits at mid-torso), stays on the socket at the back (y ~0), no inward shove
        st = sw + pitch
        off = np.array([s * 0.08 * max(st, 0) / 130, -0.5 * min(max((st + 50) / 185, 0), 1),
                        -0.0045 * st if st > 0 else -0.01 * st])
        J = np.array([s * 1.0, 0.5, 0])
        P[side + ' Arm'] = (T + RT @ (J + off) + Ra @ np.array([s * 0.5, -0.5, 0]), Ra)
        lg = float(fLEG((u + du) % 1)); a = max(lg, 0) / 51.0; b = max(-lg, 0) / 83.5
        Rl = Ry(0.3 * yaw) @ Rx(lg)
        pz = min(max(float(dLEG((u + du) % 1)), 0) / 300, 1) * np.exp(-(lg / 35) ** 2)   # leg passing under the hip going forward
        b = max(-lg, 0) / TRAIL
        offl = np.array([0, 0.3 * a - LEG_DROP * b + 0.4 * pz, -0.85 * a - LEG_TUCK * b])  # back swing: leg drops and tucks UNDER the body (U22)
        hip = T + RT @ (np.array([s * 0.5, -1, 0]) + offl)
        P[side + ' Leg'] = (hip + Rl @ np.array([0, -1, 0]), Rl)
    return P


def low(P, part):
    c, R = P[part]; return float((CORN @ R.T + c)[:, 1].min())


def chain_frames():
    # contact solve from the STANCE foot only (solving from the lowest foot pinned the swing leg to the floor in flight
    # and popped the torso); flight frames interpolate the height periodically, plus a small lift
    ty = np.full(N, np.nan)
    for f in range(N):
        u = f / N; P = pose_at(u)
        st = [low(P, side + ' Leg') for side, c in (('Right', U_CONTACT['R']), ('Left', U_CONTACT['L'])) if (u - c) % 1 <= STANCE]
        if st: ty[f] = -min(st)
    k = ~np.isnan(ty); fi = np.arange(N)
    ty = np.interp(fi, fi[k], ty[k], period=N)
    full = ty.copy()
    # torso height = the reference bounce by step phase (0 = foot contact); base chosen so the planted leg only ever drops
    fY = per(REF_Y30)
    def ref_at(p):                                                    # p = cycle phase from our left contact
        L, R, n = REF_CONTACT
        t = L + (p / 0.5) * ((R - L) % n) if p < 0.5 else R + ((p - 0.5) / 0.5) * ((L - R) % n)
        return float(fY((t % n) / n))
    rb = np.array([BOUNCE_SCALE * ref_at((f / N - U_CONTACT['L']) % 1) for f in range(N)])
    stance = [f for f in range(N) if any((f / N - c) % 1 <= STANCE for c in U_CONTACT.values())]
    ty = max(full[f] - rb[f] for f in stance) + rb
    fr = []
    for f in range(N):
        u = f / N; P = pose_at(u, ty[f] + flight(u))
        # planted leg: drop it on its socket so the foot still meets the floor (blend in/out over the stance edges)
        for side, c in (('Right', U_CONTACT['R']), ('Left', U_CONTACT['L'])):
            a = (u - c) % 1
            E = 0.08
            w = 1.0 if a <= STANCE else max(0.0, 1 - (a - STANCE) / E, (a - 1 + E) / E)
            if w > 0:
                cpos, R = P[side + ' Leg']; P[side + ' Leg'] = (cpos - np.array([0, w * (ty[f] - full[f]), 0]), R)
        hp, hR = P['Head']; P['Head'] = (hp + np.array([0, HEAD_Y36[f], 0]), hR)
        fr.append(P)
    return fr + [fr[0]]


CUTS = {'ActionRun_v5': (0, N)}            # 37 frames, frame N == frame 0 (Roblox loops need the first pose duplicated)
IMPACT_ABS = {}
