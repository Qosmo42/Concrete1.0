# Kick chain v4 = v3 + the ratings board round 2 (KM1v4 Tweak 5/10, Great weight + Great flow):
#  - "F87-F105 That side kick, make the model turn more, more, in martial arts, you follow through not stop" (U15)
#    -> roundhouse winds the other way first (+8 yaw) and keeps turning ~45 deg past contact while the leg sweeps across
# Kick chain v3: KM1v2 (one continuous timeline) rebuilt from its the ratings board rating (Tweak 4/10):
#  - "constant clipping through out"                     -> every pose raised ~0.36 (torso near y 0): legs stay out of the torso (U8)
#  - "f48 through f80 ... no shift of the back leg"      -> low kick: weight rocks onto the lead foot, the rear hip drives through,
#                                                           lead foot pivots, bigger twist (U9)
#  - "F90 to f120 ... the leg doesnt even move far enough" -> roundhouse foot reaches ~0.9 further, leg near horizontal (U11)
#  - "axe kick ... feels weak ... bends over too much"    -> higher apex, faster drop, torso stays upright through the landing (U12)
#  - M1 v4 "Too slow"                                     -> chain ~15 % shorter
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (set here at import before 2026-10-12; see m1.FLAG_NAMES)
import m1
from m1 import *
from combo5 import K, add, blend, setg, lift
import kcombo as KC
late = KC.late
UP = 0.36


def up(p, dy=UP):
    return lift(add(p, 'T', [0, 0, 0, 0, dy, 0]), 2.08)


S0 = up(pose(), 0.34)                    # v4/v2 stance (y -0.30) raised to +0.04 like M1 v5

# ---- K1 teep (lead leg): unchanged shapes, raised ----
t_coil, t_tens = up(KC.t_coil), up(KC.t_tens)
t_imp, t_fol = (add(up(KC.t_imp), 'T', [0, 0, 0, 0, 0, -0.2]), add(up(KC.t_fol), 'T', [0, 0, 0, 0, 0, -0.2]))   # hips drive into the teep (critic r1)
teep_plant = up(pose(T=[-40, 15, 4, -0.08, -0.44, -0.08], H=[30, -8], LA=[112, 20, 0, 0.25, -0.35, -0.40], RA=[125, 28, 0, 0.32, -0.46, -0.05],
                     LF=[-0.55, 0, -0.80, -15]))
# ---- K2 rear low roundhouse: rock onto the lead foot first, the rear hip drives through ----
L1 = up(pose(T=[-50, 10, 6, -0.30, -0.42, -0.22], H=[34, -6], RA=[120, 26, 0, 0.30, -0.45, 0.0], LA=[125, 30, 0, 0.38, -0.48, -0.42],
             LF=[-0.55, 0, -0.80, -15], RF=[0.95, 0.40, 0.30, -60]))                       # weight over the lead foot (x -0.30, z -0.12)
l_tens = setg(add(L1, 'T', [-3, 0, 0, -0.03, -0.02, -0.02]), RF=[1.05, 0.75, 0.0, -55])
l_bd = up(setg(KC.l_bd, T=[-20, 4, 12, -0.32, -0.42, -0.27]))
l_imp = add(up(pose(T=[48, 6, 14, -0.36, -0.40, -0.40], H=[-34, 4], RA=[5, -18, 0, -0.05, -0.05, 0.30], LA=[130, 34, 0, 0.42, -0.50, -0.30],
                RF=[-0.55, 1.10, -2.75, 80], LF=[-0.55, 0, -0.80, 40])), 'T', [0, 0, 0, 0, 0.10, 0])   # hips forward + support leg out of the torso (critic r1)                    # +16 twist, lead foot pivots 40, leg reaches further
l_fol = setg(add(l_imp, 'T', [10, 0, 1, 0, 0, 0]), RF=[-1.55, 1.05, -2.45, 92], RA=[-5])
low_retract = up(pose(T=[-10, 6, 6, -0.12, -0.40, 0.05], H=[10, -4], RA=[95, 18, 0, 0.20, -0.40, -0.05], RF=[0.75, 1.0, -0.90, -40], LF=[-0.55, 0, -0.80, 5]))
low_plant = up(pose(T=[-20, 8, 2, 0.12, -0.44, 0.14], H=[16, -6], RF=[0.80, 0, 0.65, -55], LF=[-0.55, 0, -0.80, -5]))   # weight back onto the rear leg
# ---- K3 lead roundhouse: pivot on the planted rear foot, leg near horizontal, reaches ~0.9 further ----
L2 = up(pose(T=[-8, 6, -6, 0.22, -0.36, 0.16], H=[8, -6], LA=[105, 10, 0, 0.20, -0.35, -0.25], LF=[-0.85, 0.75, -0.55, -20], RF=[0.80, 0, 0.65, -60]))
r_tens = setg(add(L2, 'T', [3, 0, -1, 0.02, -0.02, 0]), LF=[-1.10, 1.35, -0.40, -30])
r_bd = up(setg(KC.r_bd, LA=[50]))
r_imp = up(pose(T=[-88, -20, -22, 0.30, -0.32, -0.20], H=[64, 8], LA=[-25, -22, 0, -0.05, 0, 0.35], RA=[140, 34, 0, 0.44, -0.56, -0.28],
                LF=[0.35, 2.55, -2.95, -105], RF=[0.80, 0, 0.65, -115]))
r_fol = setg(add(r_imp, 'T', [-9, 0, -1, 0, 0, 0]), LF=[1.15, 2.20, -2.50, -120])
# follow-through (U15): the body keeps turning past the target and the leg sweeps on across and down before the recovery
r_fol = setg(add(r_imp, 'T', [-24, 2, 2, -0.02, 0, 0.02]), LF=[1.30, 2.25, -2.50, -125], H=[78, 6], RF=[None, None, None, -128])
r_fol2 = setg(add(r_imp, 'T', [-44, 6, 6, -0.04, -0.02, 0.06]), LF=[1.80, 1.75, -1.85, -140], H=[86, 2], RF=[None, None, None, -138],
              LA=[20, -10, 0, 0.0, -0.10, 0.25])
r_retract = up(pose(T=[-45, 4, -4, 0.12, -0.36, 0.08], H=[35, -4], LA=[100, 15, 0, 0.20, -0.35, -0.20], LF=[-0.70, 1.2, -0.55, -30],
                       RF=[0.80, 0, 0.65, -70]))
r_mid = setg(blend(r_fol2, r_retract, 0.45), LF=[0.70, 1.55, -1.25, -80])
r_plant = up(pose(T=[-42, 12, 0, -0.02, -0.44, 0.02], H=[30, -6], LF=[-0.55, 0, -0.80, -15], RF=[0.80, 0, 0.65, -55]))
# ---- K4 axe finisher: higher apex, quick drop through the target, torso stays upright ----
a_wind = up(KC.a_wind)
a_bd = up(KC.a_bd)
a_apex = up(setg(KC.a_apex, T=[-15, -14, 8, -0.20, -0.20, 0.22], RF=[0.40, 4.45, -1.95, -20]))
a_hang = setg(add(add(a_apex, 'T', [0, -2, 0, 0, 0.02, 0]), 'RF', [0, 0.06, 0, 0]),
              LA=[150, 10, 0, 0.18, 0.08, -0.1], RA=[152, 12, 0, 0.2, 0.08, -0.05])
a_imp = up(pose(T=[-20, 6, 4, -0.15, -0.44, -0.22], H=[16, -12], LA=[95, 20, 0, 0.25, -0.30, -0.50], RA=[100, 25, 0, 0.30, -0.30, -0.45],
                RF=[0.30, 2.20, -2.95, -20]))                                                # pitch 15 -> 6
a_land = up(pose(T=[-22, 12, 2, -0.10, -0.50, -0.34], H=[18, -12], LA=[55, 22, 0, 0.25, -0.30, -0.40], RA=[60, 26, 0, 0.30, -0.30, -0.35],
                 RF=[0.35, 0, -1.85, -25]))                                                  # pitch 30 -> 12, lands further forward
a_out = up(pose(T=[-25, 12, 2, -0.05, -0.31, -0.15], H=[20, -10], LA=[100, 22, 0, 0.28, -0.35, -0.42], RA=[108, 28, 0, 0.36, -0.42, -0.32],
                RF=[0.55, 0.55, -0.45, -40]))

CHAIN = [K(0, S0),
         K(10, t_coil), K(14, t_tens), K(20, late(t_tens, t_imp, 0.4)), K(23, t_imp), K(25, t_fol), K(28, blend(t_imp, t_fol, 0.5)),
         K(38, add(teep_plant, 'T', [0, 2, 0, 0, -0.06, 0])), K(44, L1),
         K(48, l_tens), K(51, l_bd), K(54, late(l_bd, l_imp, 0.3)), K(57, l_imp), K(60, l_fol),
         K(63, blend(l_imp, l_fol, 0.6)), K(71, low_retract), K(76, setg(low_plant, RF=[0.80, 0.35, 0.62, -55], T=[None, None, None, None, low_plant['T'][4] + 0.02])), K(80, add(low_plant, 'T', [0, 2, 0, 0, -0.06, 0])), K(86, L2),
         K(90, setg(r_tens, T=[8])), K(94, r_bd), K(97, setg(late(r_bd, r_imp, 0.4), LF=late(r_bd, r_imp, 0.35)['LF'], T=[-52])), K(100, r_imp), K(104, r_fol),
         K(109, r_fol2), K(115, r_mid), K(122, r_retract), K(125, setg(r_plant, LF=[-0.55, 0.35, -0.78, -15], T=[None, None, None, None, r_plant['T'][4] + 0.02])), K(128, add(r_plant, 'T', [0, 2, 0, 0, -0.06, 0])), K(136, a_wind),
         K(145, a_bd), K(154, a_apex), K(158, a_hang), K(162, setg(late(a_hang, a_imp, 0.5), T=[None, 2])), K(165, a_imp),
         K(170, setg(blend(a_imp, a_land, 0.8), RF=[0.35, 0.30, -1.85, -25])), K(173, a_land),
         K(176, add(a_land, 'T', [0, 2, 0, 0, -0.04, 0])), K(180, add(a_land, 'T', [0, -2, 0, 0, 0.04, 0])),
         K(182, setg(add(a_land, 'T', [-1, -3, 0, 0.02, 0.12, 0.04]), RF=[0.38, 0.70, -1.80, -30])), K(190, a_out),
         K(197, up(pose(T=[-29, 12, 3, 0, -0.35, 0.0]))), K(205, S0)]
LAG = {'H': 2, 'LA': 1, 'RA': 2, 'Tch': {1: 1, 2: 2, 3: 2}}
CUTS = {'KM1v4_Teep': (0, 44), 'KM1v4_LowKick': (44, 86), 'KM1v4_Roundhouse': (86, 136), 'KM1v4_Axe': (136, 205)}
IMPACT_ABS = {'KM1v4_Teep': 23, 'KM1v4_LowKick': 57, 'KM1v4_Roundhouse': 100, 'KM1v4_Axe': 162}   # contact = the heel passing head height on the drop (critic r1)


def chain_frames():
    m1._PCH.clear(); return m1.build(CHAIN, LAG)
