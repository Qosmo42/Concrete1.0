# Kick chain v2 (critic round 1 applied) ("more dynamic, good flow"): ONE continuous timeline, no return to stance between hits.
# Each kick's recovery plants into a loaded link pose that is already the next kick's coil, so momentum
# carries across the clip cuts (velocity is continuous; flat ends only at the chain start and end).
# Rhythm contrast: teep -> quick low kick (the teep plant loads it) -> rock back into the roundhouse -> long axe finisher.
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=False)   # m1 build flags for this module's clips (set here at import before 2026-10-12; see m1.FLAG_NAMES)
import m1
from m1 import *
from combo4 import K, add, blend, setg
import kcombo as KC
late=KC.late; S0=pose()

# link / plant poses (new)
teep_plant=pose(T=[-40,15,4,-0.08,-0.44,-0.08],H=[30,-8],LA=[112,20,0,0.25,-0.35,-0.40],RA=[125,28,0,0.32,-0.46,-0.05],LF=[-0.55,0,-0.80,-15])
L1=pose(T=[-50,10,6,-0.12,-0.42,0.06],H=[34,-6],RA=[120,26,0,0.30,-0.45,0.0],LA=[125,30,0,0.38,-0.48,-0.42],LF=[-0.55,0,-0.80,-15],RF=[0.95,0.40,0.30,-60])
low_retract=pose(T=[-10,6,6,-0.12,-0.40,0.05],H=[10,-4],RA=[95,18,0,0.20,-0.40,-0.05],RF=[0.55,1.0,-0.35,-40],LF=[-0.55,0,-0.80,5])
low_plant=pose(T=[-20,8,2,0.10,-0.44,0.12],H=[16,-6],RF=[0.80,0,0.65,-55],LF=[-0.55,0,-0.80,-5])
L2=pose(T=[-8,6,-6,0.18,-0.36,0.12],H=[8,-6],LA=[105,10,0,0.20,-0.35,-0.25],LF=[-0.85,0.75,-0.55,-20],RF=[0.80,0,0.65,-60])
r_retract=pose(T=[-45,4,-4,0.12,-0.36,0.08],H=[35,-4],LA=[100,15,0,0.20,-0.35,-0.20],LF=[-0.70,1.2,-0.55,-30],RF=[0.80,0,0.65,-70])
r_plant=pose(T=[-42,12,0,-0.02,-0.44,0.02],H=[30,-6],LF=[-0.55,0,-0.80,-15],RF=[0.80,0,0.65,-55])

l_tens=setg(add(L1,'T',[-2,0,0,0,-0.02,0]),RF=[1.05,0.75,0.0,-55])
r_tens=setg(add(L2,'T',[3,0,-1,0.02,-0.02,0]),LF=[-1.10,1.35,-0.40,-30])

CHAIN=[K(0,S0),
  # K1 teep
  K(12,KC.t_coil),K(16,KC.t_tens),K(23,late(KC.t_tens,KC.t_imp)),K(26,KC.t_imp),K(28,KC.t_fol),K(31,blend(KC.t_imp,KC.t_fol,0.5)),
  K(44,add(teep_plant,'T',[0,2,0,0,-0.06,0])),K(50,L1),
  # K2 rear low kick
  K(54,l_tens),K(58,KC.l_bd),K(61,setg(late(KC.l_bd,KC.l_imp),RF=late(KC.l_bd,KC.l_imp,0.45)['RF'],T=[0])),K(64,KC.l_imp),K(68,KC.l_fol),
  K(71,blend(KC.l_imp,KC.l_fol,0.6)),K(83,low_retract),K(90,add(low_plant,'T',[0,2,0,0,-0.06,0])),K(98,L2),
  # K3 lead roundhouse
  K(102,r_tens),K(107,KC.r_bd),K(110,setg(late(KC.r_bd,KC.r_imp),LF=late(KC.r_bd,KC.r_imp,0.45)['LF'],T=[-55])),K(113,KC.r_imp),K(117,KC.r_fol),
  K(121,blend(KC.r_imp,KC.r_fol,0.6)),K(137,r_retract),K(143,add(r_plant,'T',[0,2,0,0,-0.06,0])),K(153,KC.a_wind),
  # K4 axe finisher (same beats as v1, shifted +136)
  K(163,KC.a_bd),K(173,KC.a_apex),K(178,KC.a_hang),K(184,setg(late(KC.a_hang,KC.a_imp),T=[None,8])),K(187,KC.a_imp),
  K(194,setg(blend(KC.a_imp,KC.a_land,0.8),RF=[0.35,0.22,-1.22,-25])),K(197,KC.a_land),
  K(202,add(KC.a_land,'T',[0,2,0,0,-0.04,0])),K(209,add(KC.a_land,'T',[0,-2,0,0,0.04,0])),
  K(214,setg(add(KC.a_land,'T',[-1,-4,0,0.02,0.06,0.04]),RF=[0.40,0.70,-1.05,-30])),
  K(221,pose(T=[-25,18,2,-0.05,-0.45,-0.15],H=[20,-10],LA=[100,22,0,0.28,-0.35,-0.42],RA=[108,28,0,0.36,-0.42,-0.32],RF=[0.55,0.55,-0.45,-40])),
  K(231,pose(T=[-29,12,3,0,-0.35,0.0])),K(243,S0)]
LAG={'H':2,'LA':1,'RA':2,'Tch':{1:1,2:2,3:2}}
CUTS={'KM1v2_Teep':(0,50),'KM1v2_LowKick':(50,98),'KM1v2_Roundhouse':(98,153),'KM1v2_Axe':(153,243)}
IMPACT_ABS={'KM1v2_Teep':26,'KM1v2_LowKick':64,'KM1v2_Roundhouse':113,'KM1v2_Axe':184}
def chain_frames():
    m1._PCH.clear(); return m1.build(CHAIN,LAG)
