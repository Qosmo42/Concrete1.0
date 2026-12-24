# M1 combo v6 = v5 poses rebuilt as ONE continuous chain (like kick chain v3, which the user tagged Great flow).
# the ratings board round 2, M1 v5 Tweak 5/10: "That back leg should be more dynamic. Animation needs to flow a bit better,
# right now its a bit snappy." Tags: Snappy, Too slow.
#  - U13 flow: no return to stance between hits; each recovery is the next hit's coil (cuts at the link frames).
#    v5 sat near-still 41-53 % of the time; 4 hits now take 142 f instead of 200.
#  - U14 back leg: the rear foot drags in after the jab step, its heel drives up and pivots on the cross, it pivots
#    on the hook, kicks, and lands back behind; the lead foot slides back to reset at the end.
#  - U15 follow-through: the kick keeps turning ~45 deg past contact (v5: 11).
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (set here at import before 2026-10-12; see m1.FLAG_NAMES)
import m1
from m1 import *
from combo5 import (K, add, blend, setg, S0, TL, j_coil, j_tens, j_imp, j_ov, c_coil, c_tens, c_imp, c_ov,
                    h_coil, h_bd, h_imp, h_wrap, k_load, k_ch, k_tens, k_bd, k_imp, k_fol, k_ret, k_land)

DZ = -0.45   # the jab step + rear-foot drag moves the whole stance forward


def sh(p, dz=DZ):
    """the same pose, a stance further forward (torso and both feet)"""
    return add(add(add(p, 'T', [0, 0, 0, 0, 0, dz]), 'LF', [0, 0, dz, 0]), 'RF', [0, 0, dz, 0])


LZ, RZ = -0.95 + DZ, 0.80 + DZ   # lead / rear foot z after the jab step and the drag
# ---- jab: lead foot steps in, then the rear foot drags in behind it ----
j_imp6 = setg(j_imp, LF=[-0.55, 0, LZ, -15], RF=[0.78, 0.22, 0.66, -20])   # rear heel pushes off at contact
j_drag = setg(blend(j_ov, sh(c_coil), 0.4), RF=[0.74, 0.60, RZ, -38], LF=[-0.55, 0, LZ, -15])
# ---- cross: lead foot stays planted; rear heel drives up and pivots, the rear knee turns in ----
c_coil6 = setg(add(sh(c_coil), 'T', [0, 0, 0, 0, 0.05, 0]), LF=[-0.55, 0, LZ, -10], RF=[0.80, 0, RZ, -50])
c_tens6 = setg(add(sh(c_tens), 'T', [0, 0, 0, 0, 0.05, 0]), LF=[-0.55, 0, LZ, -10], RF=[0.80, 0, RZ, -35])
c_imp6 = setg(add(sh(c_imp), 'T', [-6, 0, 0, 0, 0.05, 0]), LF=[-0.55, 0, LZ, -10], RF=[0.62, 0.30, RZ - 0.08, 40])
c_ov6 = setg(add(c_imp6, 'T', [36, 1, 0, 0, 0, -0.03]), RF=[0.60, 0.32, RZ - 0.10, 44])
# ---- hook: the rear heel comes down in the coil, the lead foot pivots through the punch, the rear heel lifts and pivots with it ----
h_coil6 = setg(add(sh(setg(h_coil, T=[80])), 'T', [0, 0, 0, 0, 0.07, 0]), LF=[-0.60, 0, LZ, -15], RF=[0.78, 0, RZ, -40])
h_bd6 = setg(add(sh(setg(h_bd, T=[55])), 'T', [0, 0, 0, 0, 0.07, 0]), LF=[-0.60, 0, LZ, -15], RF=[0.78, 0, RZ, -45])
h_imp6 = setg(add(sh(h_imp), 'T', [0, 0, 0, 0, 0.11, 0]), LF=[-0.60, 0, LZ, -30], RF=[0.66, 0.30, RZ - 0.25, 10])
h_wrap6 = setg(add(sh(h_wrap), 'T', [0, 0, 0, 0, 0.11, 0]), LF=[-0.60, 0, LZ, -40], RF=[0.62, 0.34, RZ - 0.35, 18])
# ---- kick: load over the lead foot, rear leg kicks, follows through ~45 deg, lands back behind; the lead foot slides back ----
k_load6 = setg(sh(k_load), LF=[-0.60, 0, LZ, 0], RF=[0.80, 0, RZ + 0.35, -45])   # the rear foot stepped back to load the kick (U9/U14)
k_ch6, k_tens6, k_bd6 = (setg(sh(p), LF=[-0.60, 0, LZ, p['LF'][3]]) for p in (k_ch, k_tens, k_bd))
k_imp6 = setg(sh(k_imp), RA=[-30], LF=[-0.60, 0, LZ, 30], RF=[-1.35, 3.05, -3.10 + DZ + 0.25, 90])
k_fol6 = setg(add(k_imp6, 'T', [24, 0, 2, 0, 0, 0.02]), RF=[-2.20, 2.75, -2.40 + DZ + 0.25, 108], LF=[-0.60, 0, LZ, 50], H=[-44, 8])
k_fol6b = setg(add(k_imp6, 'T', [42, 4, -2, 0.02, -0.02, 0.10]), RF=[-1.95, 2.00, -1.35 + DZ + 0.25, 118], LF=[-0.60, 0, LZ, 62], H=[-50, 4])
k_ret6 = setg(sh(k_ret), LF=[-0.60, 0, LZ, 25], RF=[0.40, 1.25, -0.55, -40])
k_mid6 = setg(blend(k_fol6b, k_ret6, 0.4), RF=[-0.55, 1.95, -1.65 + DZ + 0.25, 60])      # the leg comes back in front of the support leg
k_land6 = setg(blend(sh(k_land), k_land, 0.4), LF=[-0.60, 0, LZ, -10], RF=[0.78, 0, 0.75, -50])   # rear foot lands back behind
k_reset = setg(blend(k_land6, S0, 0.5), LF=[-0.60, 0.36, (LZ - 0.95) / 2, -14])            # lead foot slides back to stance

CHAIN = [K(0, S0),
         # jab (impact 17)
         K(7, j_coil), K(10, j_tens), K(14, setg(blend(j_tens, j_imp6, 0.45), LF=[-0.55, 0.38, (LZ - 0.95) / 2, -15], LA=[100])),
         K(17, j_imp6), K(20, j_ov), K(25, j_drag), K(30, c_coil6),
         # cross (impact 41)
         K(33, c_tens6), K(38, setg(blend(c_tens6, c_imp6, 0.55), RF=[0.70, 0.18, RZ - 0.04, 10], RA=[100])),
         K(41, c_imp6), K(44, c_ov6), K(49, blend(c_ov6, h_coil6, 0.5)), K(53, h_coil6),
         # hook (impact 66)
         K(56, add(h_coil6, 'T', [2, 0.5, 0, 0, -0.02, 0.02])), K(60, h_bd6), K(63, blend(h_bd6, h_imp6, 0.45)),
         K(66, h_imp6), K(70, h_wrap6), K(75, setg(blend(h_wrap6, k_load6, 0.5), RF=[0.76, 0.42, RZ + 0.10, -25])), K(80, k_load6),
         # kick (impact 101)
         K(87, k_ch6), K(90, k_tens6), K(94, k_bd6), K(98, setg(blend(k_bd6, k_imp6, 0.4), RF=[0.55, 2.45, -2.30 + DZ + 0.25, 40])),
         K(101, k_imp6), K(105, k_fol6), K(111, k_fol6b), K(117, k_mid6), K(126, k_ret6), K(132, k_land6), K(137, k_reset), K(142, S0)]
LAG = {'H': 2, 'LA': 1, 'RA': 1, 'Tch': TL}
CUTS = {'M1_Jab': (0, 30), 'M1_Cross': (30, 53), 'M1_Hook': (53, 80), 'M1_Kick': (80, 142)}
IMPACT_ABS = {'M1_Jab': 17, 'M1_Cross': 41, 'M1_Hook': 66, 'M1_Kick': 101}


def chain_frames():
    m1._PCH.clear(); return m1.build(CHAIN, LAG)
