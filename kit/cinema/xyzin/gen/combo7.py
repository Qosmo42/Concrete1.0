# M1 combo v7 = v6 + its the ratings board rating (Tweak 7/10, tags Great flow, Great weight, Small range):
# "F14-F30 needs to have a bit more impact and weight, its a little rough to see whats going on. Really thats all I see
#  wrong AMAZING follow throughs, great fluidity. MASSIVE improvements."
# Measured in v6: the jab's recovery + rear-foot drag (f21-28) moved as fast as the punch itself (118 vs 119), and the
# torso didn't sink at contact. So the jab:
#  - lands heavier: deeper coil, bigger twist and lunge, the torso leans 23 deg into the hit (a real sink pushed the
#    rear leg into the torso: 0.04 sink -> 26 % clipping, so the weight comes from the lean and the contact hold);
#  - holds the contact a beat (soft overshoot, settle back onto the contact pose) so the hit reads;
#  - recovers slower than it struck: the arm comes back first, then the rear foot drags in (+4 f before the cross).
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (set here at import before 2026-10-12; see m1.FLAG_NAMES)
import m1
from m1 import *
import combo6 as C6
from combo6 import K, add, blend, setg, S0, LAG, j_coil, j_tens, j_imp6, j_ov, j_drag, c_coil6

j_coil7 = add(j_coil, 'T', [-8, 0, 1, 0, -0.02, 0.04])                                   # deeper coil (range)
j_tens7 = add(j_coil7, 'T', [-2, 0.5, 0, 0, -0.02, 0.02])
j_imp7 = setg(add(j_imp6, 'T', [6, 3, -1, -0.02, -0.03, -0.10]), LA=[None, None, None, None, None, -1.42])   # lean + lunge
j_ov7 = add(j_imp7, 'T', [8, 1, 0, 0, -0.01, -0.02])
j_set7 = add(j_imp7, 'T', [3, 0, 0, 0, 0.0, 0.0])                                         # settle back onto the contact pose
j_ret7 = setg(blend(j_set7, c_coil6, 0.35), RF=j_imp6['RF'])                              # arm comes back first, rear foot still planted
pre = setg(blend(j_tens7, j_imp7, 0.45), LF=[-0.55, 0.38, (C6.LZ - 0.95) / 2, -15], LA=[100])

D = 7
CHAIN = ([K(0, S0), K(7, j_coil7), K(10, j_tens7), K(14, pre), K(17, j_imp7), K(20, j_ov7), K(23, j_set7), K(28, j_ret7),
          K(31, j_drag), K(37, c_coil6)] + [(f + D, p, i) for f, p, i in C6.CHAIN if f > 30])
CUTS = {'M1_Jab': (0, 37), 'M1_Cross': (37, 60), 'M1_Hook': (60, 87), 'M1_Kick': (87, 149)}
IMPACT_ABS = {'M1_Jab': 17, 'M1_Cross': 48, 'M1_Hook': 73, 'M1_Kick': 108}


def chain_frames():
    m1._PCH.clear(); return m1.build(CHAIN, LAG)
