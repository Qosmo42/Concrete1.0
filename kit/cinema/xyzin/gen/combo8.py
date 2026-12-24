# M1 combo v8 = v7 + its the ratings board rating (Tweak 7/10, tags Great flow, Great weight, Weak impact):
# "make that final leg kick from F85-F124 have a SNAP. Also his leg from F85 shouldn't start lifting until he starts
#  twisting his body, nobody lifts their leg then twists their body to kick"
# Measured in v7: the rear leg chambered (f89-93) while the torso was still coiling away (yaw -44 -> -54), then the
# whole body nearly stopped (f93-97, speed 12) before the twist began. So the kick now:
#  - coils with the rear foot still planted (heel up), weight over the lead foot;
#  - lifts the leg only as the hips start to turn, chamber and twist together, one drive into contact;
#  - planted foot to contact in 12 f (v7: 19), no pause; the leg lifts on the same frame the hips start turning.
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (set here at import before 2026-10-12; see m1.FLAG_NAMES)
import m1
from m1 import *
import combo7 as C7
from combo6 import (K, add, blend, setg, S0, LAG, LZ, RZ, DZ, k_load6, k_ch6, k_tens6, k_bd6, k_imp6, k_fol6, k_fol6b,
                    k_mid6, k_ret6, k_land6, k_reset)

k_coil8 = setg(k_tens6, RF=[0.80, 0.14, RZ + 0.35, -40], LF=[-0.60, 0, LZ, 5])           # coiled away, rear foot still down
k_ch8 = setg(k_ch6, RF=[0.85, 1.25, -0.55, -55], T=[-32])                          # knee comes up as the hips turn
k_pre8 = setg(blend(k_bd6, k_imp6, 0.45), T=[10])

CHAIN = ([k for k in C7.CHAIN if k[0] <= 87] +
         [K(91, k_coil8), K(96, k_ch8), K(101, k_pre8), K(103, k_imp6),
          K(106, k_fol6), K(112, k_fol6b), K(118, k_mid6), K(127, k_ret6), K(133, k_land6), K(138, k_reset), K(143, S0)])
CUTS = {'M1_Jab': (0, 37), 'M1_Cross': (37, 60), 'M1_Hook': (60, 87), 'M1_Kick': (87, 143)}
IMPACT_ABS = {'M1_Jab': 17, 'M1_Cross': 48, 'M1_Hook': 73, 'M1_Kick': 103}


def chain_frames():
    m1._PCH.clear(); return m1.build(CHAIN, LAG)
