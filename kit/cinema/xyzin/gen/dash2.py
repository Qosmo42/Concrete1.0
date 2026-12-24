# Directional dash v1 (2026-10-04, user: "this isnt a dash strike, its just an M1 binded to F ... Make an actual dash
# animation with a dash function"). Four clips (forward / back / right; left = mirrored right) for a Q dash that moves the
# character in its input direction.
# References (exact keyframes, ref/library.py): hq_combat Dash W/S/D 0.283 s, front-loaded: the pose is in by f4 and the
# body is carried in it; forward = pitch 38 with both legs trailing, back = hunched with the legs trailing forward, side =
# lean into the travel (roll ~45) with the legs trailing out the other side; dash_nugget DashRight 0.717 s (roll 54).
# House rules on top: U3 (launch spread over 4-5 f, no snap), U13 no dead hold (the carried pose keeps drifting),
# U21 lean ~30 not 45, U22 trailing leg tucked under the hips, U23 arms trail low and stay on the socket.
# Limb model (all four limbs alike, torso space): [swing (+ = limb end forward), abduction (+ = out), detach x (+ out), y, z (+ back)].
M1_FLAGS = dict(SMOOTH=False, NO_INTRUDE=False)   # m1 build flags for this module's clips (the defaults; see m1.FLAG_NAMES)
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial.transform import Rotation as Rot

FPS = 60


def Rx(a): return Rot.from_euler('x', a, degrees=True).as_matrix()
def Ry(a): return Rot.from_euler('y', a, degrees=True).as_matrix()
def Rz(a): return Rot.from_euler('z', a, degrees=True).as_matrix()


Z = {'T': [0, 0, 0, 0, 0, 0], 'H': [0, 0], 'LA': [0, 0, 0, 0, 0], 'RA': [0, 0, 0, 0, 0], 'LL': [0, 0, 0, 0, 0], 'RL': [0, 0, 0, 0, 0]}
LIMB = {'RA': ('Right Arm', 1, np.array([1, 0.5, 0]), np.array([0.5, -0.5, 0])),
        'LA': ('Left Arm', -1, np.array([-1, 0.5, 0]), np.array([-0.5, -0.5, 0])),
        'RL': ('Right Leg', 1, np.array([0.5, -1, 0]), np.array([0, -1, 0])),
        'LL': ('Left Leg', -1, np.array([-0.5, -1, 0]), np.array([0, -1, 0]))}
CORN = np.array([[a, b, c] for a in (-.5, .5) for b in (-1, 1) for c in (-.5, .5)])


def P(**g):
    p = {k: list(v) for k, v in Z.items()}
    for k, v in g.items():
        p[k] = list(v)
    return p


def pose(v):
    yaw, pitch, roll, x, y, z = v['T']
    RT = Ry(yaw) @ Rx(-pitch) @ Rz(roll)
    T = np.array([x, 3 + y, z])
    out = {'Torso': (T, RT)}
    RH = RT @ Ry(v['H'][0]) @ Rx(v['H'][1])
    out['Head'] = (T + RT @ np.array([0, 1, 0]) + RH @ np.array([0, 0.5, 0]), RH)
    for g, (nm, s, J, c0) in LIMB.items():
        sw, ab, ox, oy, oz = v[g]
        R = RT @ Rx(sw) @ Rz(s * ab)
        out[nm] = (T + RT @ (J + np.array([s * ox, oy, oz])) + R @ c0, R)
    return out


def low(P_, parts=('Left Leg', 'Right Leg')):
    return min(float((CORN @ P_[p][1].T + P_[p][0])[:, 1].min()) for p in parts)


def build(keys, planted, lag=None):
    """keys: [(frame, pose)], PCHIP with flat ends; planted(f) in 0..1: feet on the floor (1) or carried (0)"""
    lag = lag or {}
    xs = np.array([k[0] for k in keys], float)
    N = int(xs[-1])
    xs2 = np.concatenate([[xs[0] - 6], xs, [xs[-1] + 6]])
    S = {}
    for g in Z:
        ys = np.array([k[1][g] for k in keys], float)
        S[g] = PchipInterpolator(xs2, np.concatenate([ys[:1], ys, ys[-1:]]), axis=0)
    fr = []
    for f in range(N + 1):
        v = {g: S[g](np.clip(f - lag.get(g, 0), 0, N)) for g in Z}
        Pf = pose(v)
        lw = low(Pf, tuple(Pf))
        w = planted(f)
        dy = w * (-lw) + (1 - w) * max(0.0, -lw)        # planted: feet exactly on the floor; carried: never through it
        Pf = {p: (c + np.array([0, dy, 0]), R) for p, (c, R) in Pf.items()}
        if w > 0:                                         # planted: each foot held at its stance spot, leg aimed at its socket
            for nm, s in (('Left Leg', -1), ('Right Leg', 1)):
                c, R = Pf[nm]; top = c + R[:, 1]
                foot = np.array([s * 0.5, 0.0, 0.0]); up = top - foot; up /= np.linalg.norm(up)
                ax = np.cross([0, 1, 0], up); n = np.linalg.norm(ax)
                Rp = np.eye(3) if n < 1e-9 else Rot.from_rotvec(ax / n * np.arccos(np.clip(up[1], -1, 1))).as_matrix()
                cp = foot + up
                lc = float((CORN @ Rp.T + cp)[:, 1].min()); cp = cp + np.array([0, -lc, 0])   # sole flat on the floor
                q = Rot.from_matrix(np.stack([R, Rp])); from scipy.spatial.transform import Slerp
                Pf[nm] = ((1 - w) * c + w * cp, Slerp([0, 1], q)([w])[0].as_matrix())
        lw2 = low(Pf, tuple(Pf))
        if lw2 < 0: Pf = {p: (c + np.array([0, -lw2, 0]), R) for p, (c, R) in Pf.items()}
        fr.append(Pf)
    return fr


def mirror(fr):
    """left from right: reflect x, swap sides"""
    M = np.diag([-1, 1, 1]); sw = {'Left Arm': 'Right Arm', 'Right Arm': 'Left Arm', 'Left Leg': 'Right Leg', 'Right Leg': 'Left Leg'}
    return [{sw.get(p, p): (M @ c, M @ R @ M) for p, (c, R) in F.items()} for F in fr]


def plant_curve(a, b, c, d):
    """1 until a, ramps to 0 by b (lift-off), 0 until c, ramps back to 1 by d (landing)"""
    def w(f):
        if f <= a or f >= d: return 1.0
        if b <= f <= c: return 0.0
        u = 1 - (f - a) / (b - a) if f < b else (f - c) / (d - c)
        return u * u * (3 - 2 * u)
    return w


# ---------- FORWARD (W): dip, launch, carried low and long, both legs trailing, arms trailing low ----------
F_dip = P(T=[0, 10, 0, 0, -0.18, 0], H=[0, -6], LA=[-12, 6, 0, 0, 0.05], RA=[-12, 6, 0, 0, 0.05], LL=[-16, 0, 0, 0, 0], RL=[-6, 0, 0, 0, 0])
F_air = P(T=[0, 36, 0, 0, -0.10, -0.15], H=[0, -24],
          LA=[-48, 14, 0.0, -0.02, 0.30], RA=[-42, 12, 0.0, -0.02, 0.28],          # arms trail low, on the socket (U23)
          LL=[-58, 4, 0, -0.55, -0.80],                                            # trailing leg past horizontal in world, top tucked under (U22)
          RL=[-18, -4, 0, -0.30, -0.30])                                           # lead knee tucked under the hips
F_carry = P(T=[0, 33, 0, 0, -0.08, -0.12], H=[0, -22],
            LA=[-40, 12, 0.0, -0.02, 0.26], RA=[-36, 10, 0.0, -0.02, 0.24],
            LL=[-54, 4, 0, -0.52, -0.74], RL=[-8, -4, 0, -0.26, -0.24])               # drifts, never a dead hold (U13)
F_land = P(T=[0, 18, 0, 0, -0.22, 0.0], H=[0, -12], LA=[-14, 10, 0, 0, 0.10], RA=[4, 12, 0.03, -0.12, -0.06],
           LL=[-22, 2, 0, -0.10, -0.10], RL=[24, -2, 0, 0, 0])                         # lead foot reaches the floor first
F_set = P(T=[0, 8, 0, 0, -0.08, 0.02], H=[0, -6], LA=[-6, 6, 0, 0, 0.04], RA=[10, 8, 0, -0.04, -0.02],
          LL=[-10, 0, 0, 0, 0], RL=[10, 0, 0, 0, 0])
FWD = [(0, Z), (3, F_dip), (10, F_air), (17, F_carry), (23, F_land), (28, F_set), (33, Z)]
FWD_PLANT = plant_curve(0, 11, 15, 26)

# ---------- BACK (S): hunched, pushed off backwards, legs and arms trail FORWARD ----------
B_dip = P(T=[0, 14, 0, 0, -0.18, 0], H=[0, -8], LA=[14, 8, 0, 0, -0.04], RA=[14, 8, 0, 0, -0.04], LL=[-6, 0, 0, 0, 0], RL=[6, 0, 0, 0, 0])
B_air = P(T=[0, 24, 0, 0, 0.30, 0.12], H=[0, -10],
          LA=[52, 18, 0.05, -0.20, -0.20], RA=[46, 16, 0.05, -0.20, -0.18],      # arms trail forward, dropped low (U23)
          LL=[66, 6, 0, -0.05, -0.30], RL=[84, 0, 0, -0.20, -0.30])                # front leg kicked out ahead, knee under
B_carry = P(T=[0, 22, 0, 0, 0.28, 0.10], H=[0, -10],
            LA=[46, 16, 0.05, -0.18, -0.18], RA=[40, 14, 0.05, -0.18, -0.16],
            LL=[58, 6, 0, -0.05, -0.26], RL=[76, 0, 0, -0.18, -0.26])
B_land = P(T=[0, 22, 0, 0, -0.24, 0.05], H=[0, -10], LA=[24, 12, 0, -0.08, -0.06], RA=[20, 10, 0, -0.08, -0.06],
           LL=[-4, 0, 0, 0, 0], RL=[22, 0, 0, -0.06, -0.06])                         # rear foot catches the slide
B_set = P(T=[0, 8, 0, 0, -0.08, 0], H=[0, -6], LA=[8, 6, 0, 0, 0], RA=[8, 6, 0, 0, 0], LL=[-8, 0, 0, 0, 0], RL=[8, 0, 0, 0, 0])
BACK = [(0, Z), (3, B_dip), (10, B_air), (17, B_carry), (23, B_land), (28, B_set), (33, Z)]
BACK_PLANT = plant_curve(0, 11, 15, 26)

# ---------- RIGHT (D): lean into the travel, legs trail out to the left, right arm low, left arm trails out ----------
R_dip = P(T=[0, 8, 2, 0, -0.18, 0], H=[0, -6], LA=[0, 22, 0, 0, 0], RA=[0, 6, 0, 0, 0], LL=[0, 16, 0, 0, 0], RL=[0, -4, 0, 0, 0])
R_air = P(T=[-14, 14, -30, 0.10, 0.35, 0], H=[10, -8],                             # roll -30 = top leans to the right (U21: not 45)
          LA=[10, 28, 0.06, -0.10, 0.05], RA=[18, -10, 0.0, -0.25, -0.05],        # left arm trails out, right arm low and in
          LL=[26, 22, 0.06, -0.30, -0.25], RL=[62, 10, 0.05, 0.0, -0.35])            # legs trail out the left side, tops kept under
R_carry = P(T=[-10, 12, -24, 0.07, 0.33, 0], H=[9, -8],
            LA=[6, 22, 0.05, -0.10, 0.04], RA=[16, -8, 0.0, -0.22, -0.04],
            LL=[18, 18, 0.05, -0.26, -0.20], RL=[50, 8, 0.04, 0.0, -0.30])
R_land = P(T=[-6, 12, -10, 0.04, -0.22, 0], H=[4, -8], LA=[4, 24, 0.04, 0, 0], RA=[8, 2, 0, -0.08, 0],
           LL=[2, 18, 0.06, -0.06, 0], RL=[4, -10, 0, 0, 0])                         # right foot catches, left follows in
R_set = P(T=[-2, 6, -3, 0.01, -0.08, 0], H=[1, -4], LA=[0, 8, 0, 0, 0], RA=[2, 4, 0, 0, 0], LL=[0, 6, 0, 0, 0], RL=[0, -4, 0, 0, 0])
RIGHT = [(0, Z), (3, R_dip), (10, R_air), (17, R_carry), (23, R_land), (28, R_set), (33, Z)]
RIGHT_PLANT = plant_curve(0, 11, 15, 26)

LAG = {'H': 1, 'LA': 1, 'RA': 1}
CLIP_KEYS = {'Dash_F_v1': (FWD, FWD_PLANT), 'Dash_B_v1': (BACK, BACK_PLANT), 'Dash_R_v1': (RIGHT, RIGHT_PLANT)}
IMPACT = {}                    # no strike; the carried pose starts at f10


def clip(name):
    if name == 'Dash_L_v1':
        return mirror(clip('Dash_R_v1'))
    k, pl = CLIP_KEYS[name]
    return build(k, pl, LAG)


NAMES = ['Dash_F_v1', 'Dash_B_v1', 'Dash_R_v1', 'Dash_L_v1']


def chain_frames():            # all four back to back (export cuts them)
    out = []
    for n in NAMES:
        out += clip(n)
    return out


CUTS, _o = {}, 0
for _n in NAMES:
    CUTS[_n] = (_o, _o + 33); _o += 34
IMPACT_ABS = {}
