# Kick chain v7 = v6 + its the ratings board rating (Tweak 8/10, Great flow):
# "make the arm swing from F93-F105 not so intense and fast. lower its range of motion slightly."
# The left arm keeps its raise and still swings back (not with the leg), but over a smaller arc:
# impact -25 -> -10, follow-through -70/-90 -> -35/-50, return 5. Arm peak in f93-105 33.5 -> 29.4 deg/f,
# hand path 2.32 -> 1.82 studs; the arm is no longer the fastest part of the roundhouse.
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; see m1.FLAG_NAMES)
import m1
import kflow5 as K5
from kflow5 import LAG, setg

LA96 = list(dict((f, p) for f, p, i in K5.CHAIN)[96]['LA']); LA96[0] = -10
ARM = {96: LA96, 99: [-35, -22, 0, -0.06, 0.03, 0.40], 103: [-50, -22, 0, -0.08, 0.08, 0.42], 109: [5, -18, 0, 0.02, -0.02, 0.18]}
CHAIN = [(f, setg(p, LA=ARM[f]) if f in ARM else p, i) for f, p, i in K5.CHAIN]
CUTS = {k.replace('v5', 'v7'): v for k, v in K5.CUTS.items()}
IMPACT_ABS = {k.replace('v5', 'v7'): v for k, v in K5.IMPACT_ABS.items()}


def chain_frames():
    m1._PCH.clear(); return m1.build(CHAIN, LAG)
