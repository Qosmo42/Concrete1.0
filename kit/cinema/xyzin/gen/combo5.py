# M1 combo v5: rebuilt from the the ratings board ratings of v4 (Tweak 4/10):
#  - "clipping issue in the torso and legs ... torso a tad higher"  -> stance/torso at y ~ 0 (legs stay out of the torso, U8)
#  - "punching downwards instead of straight"                      -> arm swing = 92 + torso pitch at contact, arms not dropped (U10)
#  - "doesn't ... plant its back legs for that forward leg strike"  -> weight loads onto the rear leg in the coil, the rear foot
#                                                                     stays planted and pivots while the hips drive forward (U9)
#  - "Too slow", "Small range", "Stiff torso"                        -> ~25 % shorter, bigger twist (refs 106-177), torso drives
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (set here at import before 2026-10-12; see m1.FLAG_NAMES)
import m1
from m1 import *
import copy
import numpy as np


def K(f, p): return (f, p, 'pchip')
def add(p, g, d): q = copy.deepcopy(p); q[g] = list(np.array(q[g], float) + np.array(d, float)); return q
def blend(p, q, a): return {g: list(np.array(p[g], float) * (1 - a) + np.array(q[g], float) * a) for g in p}
def setg(p, **gv):
    q = copy.deepcopy(p)
    for g, vals in gv.items():
        for i, x in enumerate(vals):
            if x is not None: q[g][i] = x
    return q


def lift(p, dmin=2.0):
    """raise the torso until every planted foot (y < 0.05) is at least dmin from its hip socket, so a straight R6 leg
    never has to push into the torso (user: 'clipping'). Brief dips added on top (plants, landings) are still allowed."""
    q = copy.deepcopy(p)
    for _ in range(40):
        yaw, pitch, roll, x, y, z = q['T']
        RT = Ry(yaw) @ Rx(-pitch) @ Rz(roll); T = np.array([x, 3 + y, z]); short = 0.0
        for g, s in (('LF', -1), ('RF', 1)):
            if q[g][1] < 0.05:
                short = max(short, dmin - np.linalg.norm(T + RT @ np.array([s * 0.5, -1, 0]) - np.array(q[g][:3])))
        if short <= 0.002: break
        q['T'][4] += short
    return q


# v5 stance: torso NOT lowered (v4's -0.30 pushed the legs 0.35-0.5 into the torso), guard hands at chin height
V5 = {'T': [-30, 8, 3, 0, 0.0, 0.05], 'H': [24, -6],
      'LA': [124, 22, 0, 0.26, -0.18, -0.45], 'RA': [142, 30, 0, 0.40, -0.30, -0.30],
      'LF': [-0.60, 0, -0.95, -15], 'RF': [0.80, 0, 0.80, -50]}
def st(**over):
    p = copy.deepcopy(V5)
    for g, v in over.items():
        for i, x in enumerate(v):
            if x is not None: p[g][i] = x
    p['T'][4] += DY
    return p
DY = 0.04   # every v5 pose sits 0.04 higher: the planted-foot correction lifts a tilted leg ~0.1, this keeps its top out of the torso
S0 = st()


def strike(keys_in, f_imp, pre_from, a=0.55, pre_over=None):
    """insert the late key at impact-3 (fastest segment last -> accelerates into contact)"""
    imp = dict(keys_in)[f_imp]
    pre = blend(pre_from, imp, a)
    if pre_over: pre = setg(pre, **pre_over)
    ks = dict(keys_in); ks[f_imp - 3] = pre
    return [K(f, p) for f, p in sorted(ks.items())]


# ---------- JAB (lead/left), 40 f ----------
j_coil = st(T=[-44, 5, 5, 0.05, -0.05, 0.20], H=[30, -6], LA=[112, 14, 0, 0.30, -0.22, -0.20])           # weight back on the rear leg
j_tens = add(j_coil, 'T', [-2, 0.5, 0, 0, -0.02, 0.02])
j_imp = st(T=[12, 19, -5, -0.10, -0.06, -0.55], H=[0, -10], LA=[114, 8, 0, 0.10, 0.02, -1.35],
           LF=[-0.55, 0, -1.15, -15], RF=[0.75, 0, 0.70, -25])                                         # hips drive forward off the planted rear foot
j_ov = add(j_imp, 'T', [9, 1, 0, 0, 0, -0.03])
j_rec = st(T=[-20, 10, 2, 0, -0.03, -0.20], H=[12, -8], LA=[116, 18, 0, 0.25, -0.12, -0.70], LF=[-0.55, 0.25, -0.98, -15])
JAB = strike({0: S0, 8: j_coil, 11: j_tens, 18: j_imp, 21: j_ov, 25: add(j_imp, 'T', [0, 0, 0, 0, 0.01, 0]), 31: j_rec, 40: S0},
             18, j_tens, 0.45, {'LF': [-0.55, 0.35, -1.05, -15], 'LA': [100]})

# ---------- CROSS (rear/right), 44 f ----------
c_coil = st(T=[-62, 6, 6, 0.08, -0.06, 0.22], H=[36, -6], RA=[118, 26, 0, 0.30, -0.22, 0.05], LA=[126, 32, 0, 0.40, -0.26, -0.40])
c_tens = add(c_coil, 'T', [-2, 0.5, 0, 0, -0.02, 0.02])
c_imp = st(T=[50, 20, -4, 0.06, -0.08, -0.70], H=[-30, -10], RA=[114, 24, 0, 0.62, 0.02, -1.45], LA=[140, 38, 0, 0.45, -0.30, -0.25],
           LF=[-0.55, 0, -1.20, -10], RF=[0.80, 0.10, 0.80, 15])                                       # rear heel up + pivot: the drive
c_ov = add(c_imp, 'T', [10, 1, 0, 0, 0, -0.03])
c_rec = st(T=[5, 10, 0, 0.03, -0.03, -0.25], H=[0, -8], RA=[116, 26, 0, 0.45, -0.15, -0.80], LF=[-0.55, 0.25, -1.00, -12])
CROSS = strike({0: S0, 9: c_coil, 12: c_tens, 21: c_imp, 24: c_ov, 28: add(c_imp, 'T', [0, 0, 0, 0, 0.01, 0]), 36: c_rec, 46: S0},
               21, c_tens, 0.55, {'LF': [-0.60, 0.35, -1.12, -10], 'RF': [0.80, 0.04, 0.80, -15], 'RA': [100]})

# ---------- HOOK (lead/left), 46 f: contact where the fist crosses the front, then the wrap ----------
h_coil = st(T=[55, 6, 10, -0.05, -0.06, 0.10], H=[4, -6], LA=[102, -26, 0, -0.38, -0.12, 0.06], RA=[144, 34, 0, 0.44, -0.32, -0.30])
h_bd = st(T=[40, 9, 5, -0.06, -0.07, -0.05], H=[16, -8], LA=[102, -6, 0, -0.20, -0.06, -0.20], RA=[144, 34, 0, 0.44, -0.32, -0.30])
h_imp = st(T=[30, 14, -6, -0.10, -0.08, -0.35], H=[-18, -10], LA=[104, 30, 0, 0.55, 0.02, -1.40], RA=[146, 36, 0, 0.46, -0.32, -0.30],
           LF=[-0.60, 0, -0.95, -20], RF=[0.80, 0, 0.80, -45])
h_wrap = setg(add(h_imp, 'T', [-32, 0, -2, 0, 0, 0.05]), LA=[104, 50, 0, 0.62, 0.02, -1.15], H=[-6, -10])
h_rec = st(T=[10, 10, -2, -0.05, -0.03, -0.15], H=[10, -8], LA=[110, 40, 0, 0.40, -0.10, -0.60], LF=[-0.60, 0, -0.95, -35])
HOOK = strike({0: S0, 10: h_coil, 13: add(h_coil, 'T', [2, 0.5, 0, 0, -0.02, 0.02]), 17: h_bd, 23: h_imp, 27: h_wrap,
               32: add(h_wrap, 'T', [3, 0, 0, 0, 0.01, 0]), 39: h_rec, 48: S0}, 23, h_bd, 0.45)

# ---------- KICK (rear-leg roundhouse finisher), 70 f: load over the planted lead foot, chamber, wide arc, chest height ----------
k_load = st(T=[-38, 6, 6, -0.18, -0.03, -0.05], H=[30, -6], LF=[-0.60, 0, -0.95, 0], RA=[105, 12, 0, 0.20, -0.25, -0.05])                     # weight forward over the support foot
k_ch = st(T=[-55, 4, 12, -0.24, 0.0, 0.10], H=[30, -4], RF=[0.85, 1.35, -0.50, -60], RA=[60, 0, 0, 0.0, -0.20, 0.05], LF=[-0.60, 0, -0.95, 5])
k_tens = add(add(k_ch, 'T', [-2, 0, 0, 0, -0.02, 0]), 'RF', [0, 0.05, 0.02, 0])
k_bd = st(T=[-40, -4, 14, -0.30, 0.02, -0.15], H=[24, 2], RF=[1.05, 1.95, -1.00, -25], RA=[20, -8, 0, 0.0, -0.10, 0.15],
          LF=[-0.60, 0, -0.95, 15])
k_imp = st(T=[40, -10, 24, -0.36, 0.04, -0.40], H=[-30, 10], RF=[-1.25, 3.05, -2.95, 90], RA=[-55, -24, 0, -0.05, 0.0, 0.35],
           LA=[128, 34, 0, 0.40, -0.26, -0.30], LF=[-0.60, 0, -0.95, 30])                              # lead foot pivots under the kick
k_fol = setg(add(k_imp, 'T', [8, 0, 1, 0, 0, 0]), RF=[-2.05, 2.95, -2.35, 100])
k_ret = st(T=[-10, 6, 8, -0.14, -0.02, 0.04], H=[6, -4], RF=[0.45, 1.30, -0.60, -40], RA=[100, 20, 0, 0.20, -0.25, -0.10], LF=[-0.60, 0, -0.95, 10])
k_land = st(T=[-26, 12, 4, -0.04, -0.06, 0.02], RF=[0.75, 0, 0.70, -50])
KICK = strike({0: S0, 9: k_load, 16: k_ch, 20: k_tens, 24: k_bd, 29: k_imp, 33: k_fol, 38: blend(k_imp, k_fol, 0.5),
               47: k_ret, 54: k_land, 66: S0}, 29, k_bd, 0.4, {'RF': [0.80, 2.45, -2.05, 40]})

# ---------- stance loop (periodic), as v4 but at the v5 height ----------
STANCE = Loop([K(0, S0), K(30, add(S0, 'T', [2, 0.5, -1.5, 0, -0.035, 0])),
               K(60, add(add(add(S0, 'T', [0, 1, 0, 0, -0.07, 0.01]), 'LA', [3, 0, 0, 0, -0.03, 0]), 'RA', [3, 0, 0, 0, -0.03, 0])),
               K(90, add(S0, 'T', [-2, 0.5, 1.5, 0, -0.035, 0])), K(120, S0)])

TL = {1: 2, 2: 6, 3: 3}
CLIPS = {'M1_Jab': (JAB, {'H': 2, 'RA': 2, 'Tch': TL}), 'M1_Cross': (CROSS, {'H': 2, 'LA': 2, 'Tch': TL}),
         'M1_Hook': (HOOK, {'H': 2, 'RA': 2, 'Tch': TL}), 'M1_Kick': (KICK, {'H': 2, 'LA': 2, 'RA': 1, 'Tch': {1: 1, 2: 2, 3: 2}}),
         'Combat_Stance': (STANCE, {'H': 6, 'LA': 3, 'RA': 4, 'Tch': {2: 30}})}
IMPACT = {'M1_Jab': 18, 'M1_Cross': 21, 'M1_Hook': 23, 'M1_Kick': 29}
