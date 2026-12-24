# Spinning hook kick v3: "make it faster, like the real speed reference". Same poses as v1, re-timed beat-for-beat
# to the measured real-life timing (Ref 10, results rep, 30 fps -> x2 at 60 fps):
#   spin start S=6 -> push-off 9 -> chamber 12 -> out to the side 24 -> crescent apex 30 -> CONTACT 33 (S+27; ref S+24)
#   -> T hold to 46 -> recover 51 -> foot home 57 -> land 61 -> stance 73 (1.22 s total).
# The user explicitly asked for real speed, so this move is allowed past the usual 35 deg/frame smoothness cap;
# the curves stay PCHIP-smooth (no velocity jumps) and the foot still accelerates into contact.
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=False)   # m1 build flags for this module's clips (what its imports used to leave set; see m1.FLAG_NAMES)
import numpy as np, m1, kspin as V1
from m1 import *
from combo4 import K
WARP=np.array([(0,0),(14,4),(20,6),(28,9),(36,12),(54,24),(63,30),(72,33),(76,35),(92,46),(100,51),(108,57),(114,61),(130,73)],float)
def w(f): return float(np.interp(f,WARP[:,0],WARP[:,1]))
HEAD_SWITCH=0.45   # head yaw relative to the torso, scaled on every airborne row (real-speed spin)
CHAMBER=([0.95,-1.9,-0.45],1.05)   # diagonal front-side chamber: less swing to reach the side at real speed
SPEC=[(w(r[0]),)+tuple(r[1:5])+([r[5][0]*HEAD_SWITCH,r[5][1]],)+tuple(r[6:]) for r in V1.SPEC]
def build_keys():
    old=(V1.SPEC,V1.CHAMBER_OFF,V1.CHAMBER_Y); V1.SPEC=SPEC; V1.CHAMBER_OFF,V1.CHAMBER_Y=CHAMBER
    try: return V1.build_keys(int(w(100)))
    finally: V1.SPEC,V1.CHAMBER_OFF,V1.CHAMBER_Y=old
KEYS=[K(0,V1.KEYS[0][1]),K(round(w(14)),V1.KEYS[1][1]),K(round(w(20)),V1.KEYS[2][1])]+build_keys()+[
     K(round(w(114)),V1.KEYS[-2][1]),K(round(w(130)),V1.KEYS[-1][1])]
LAG=V1.LAG
CLIPS={'SpinHookKick_v3':(KEYS,LAG)}
IMPACT={'SpinHookKick_v3':round(w(72))}
