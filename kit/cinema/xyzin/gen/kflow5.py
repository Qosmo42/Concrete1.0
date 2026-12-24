# Kick chain v5 = v4 retimed from its the ratings board rating (Tweak 6/10, tags Too slow, Stiff torso, Great flow):
#  - "F85-F105 needs to be done more swiftly, its a swift kick" -> roundhouse wind-up to contact in 10 f instead of 14, one continuous drive
#    (v4's counter-wind made two speed humps with a dip between them; dropped)
#  - "F133-174 needs to also be done faster, the leg can hang there for a quick second before SLAMMING down"
#    -> axe rises in 10 f (v4: 18), hangs ~7 f at the top, slams to the ground in ~5 f accelerating all the way,
#       then a heavy landing dip with the torso crunching in (the torso was flat through v4's axe: "Stiff torso")
import m1
from kflow4 import *          # poses, K, add, blend, setg, late, S0 ...
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import kflow4 as K4

head = [k for k in K4.CHAIN if k[0] <= 86]
# critic: faster, wider follow-through so the foot keeps travelling through contact ("swift kick")
r_fol = setg(r_fol, LF=[1.75, 2.35, -2.60, -130])
r_fol2 = setg(r_fol2, LF=[2.05, 1.75, -1.85, -140])
CHAIN = head + [
    # roundhouse: swift, one drive (impact 96), then the v4 follow-through
    K(90, blend(L2, r_bd, 0.6)), K(93, setg(late(r_bd, r_imp, 0.3), T=[-45])), K(96, r_imp),   # speed ramps 43 -> 171 into contact
    K(99, r_fol), K(103, r_fol2), K(109, r_mid), K(116, r_retract),
    K(119, setg(r_plant, LF=[-0.55, 0.35, -0.78, -15], T=[None, None, None, None, r_plant['T'][4] + 0.02])),
    K(122, add(r_plant, 'T', [0, 2, 0, 0, -0.06, 0])), K(130, a_wind),
    # axe: fast rise, a quick hang at the top, SLAM (heel passes head height ~151, foot on the ground 155)
    # the torso opens on the rise (yaw -45, roll 10-12, leaning back) and whips square on the slam ("Stiff torso")
    K(135, setg(a_bd, T=[-45, None, 10])), K(140, setg(a_apex, T=[-35, None, 12])), K(146, setg(a_hang, T=[-33, None, 12])),
    K(149, setg(blend(a_hang, a_imp, 0.3), T=[-28, -6, 9])),
    K(152, setg(a_imp, T=[-12, 10, -2])),
    K(154, setg(blend(a_imp, a_land, 0.85), RF=[0.35, 0.25, -1.85, -25], T=[-9, 14, -4])),
    K(155, setg(a_land, T=[-8, 16, -4])),
    K(158, add(setg(a_land, T=[-8, None, -4]), 'T', [-4, 6, 2, 0, -0.10, 0])),   # heavy landing: sink + crunch
    K(161, add(setg(a_land, T=[-14, None, -1]), 'T', [-2, 0, 0, 0, 0.0, 0])),
    K(164, setg(add(a_land, 'T', [-1, -3, 0, 0.02, 0.12, 0.04]), RF=[0.38, 0.70, -1.80, -30])),
    K(169, a_out), K(175, up(pose(T=[-29, 12, 3, 0, -0.35, 0.0]))), K(182, S0)]
CUTS = {'KM1v5_Teep': (0, 44), 'KM1v5_LowKick': (44, 86), 'KM1v5_Roundhouse': (86, 130), 'KM1v5_Axe': (130, 182)}
IMPACT_ABS = {'KM1v5_Teep': 23, 'KM1v5_LowKick': 57, 'KM1v5_Roundhouse': 96, 'KM1v5_Axe': 151}


def chain_frames():
    m1._PCH.clear(); return m1.build(CHAIN, LAG)
