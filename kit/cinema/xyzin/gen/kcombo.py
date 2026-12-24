# Kick M1 chain v1 (after critic rounds 1-2) (vague prompt "make a kick based m1 combo"), built on the v4 recipe:
# PCHIP keys, late key at impact-3, follow-through that keeps travelling, stepping feet lift >= 0.35, loose torso lags.
# Sides alternate (ref 09): K1 lead teep, K2 rear low roundhouse, K3 lead mid roundhouse, K4 rear axe-kick finisher.
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=False)   # m1 build flags for this module's clips (set here at import before 2026-10-12; see m1.FLAG_NAMES)
import m1
from m1 import *
from combo4 import K, add, blend, setg, TL
def late(prev,imp,a=0.55): return blend(prev,imp,a)
S0=pose()

# ---- K1: lead-leg teep (push kick), weight back onto the rear leg ----
t_coil=pose(T=[-38,4,-4,0.18,-0.34,0.22],H=[30,-6],LA=[110,20,0,0.25,-0.35,-0.40],RA=[145,32,0,0.42,-0.55,-0.25],LF=[-0.45,1.25,-0.70,-15])
t_tens=add(add(t_coil,'T',[-1.5,-1,0,0.02,-0.02,0.03]),'LF',[0,0.05,0.03,0])
t_imp=pose(T=[-22,-19,-8,0.22,-0.30,0.30],H=[18,8],LA=[70,10,0,0.20,-0.20,-0.30],RA=[150,34,0,0.45,-0.55,-0.30],LF=[-0.40,2.20,-2.45,-15])
t_fol=add(add(t_imp,'LF',[0,0.08,-0.45,0]),'T',[2,-1,0,0,0,0.06])
TEEP=[K(0,S0),K(12,t_coil),K(16,t_tens),K(23,late(t_tens,t_imp)),K(26,t_imp),K(29,t_fol),K(34,blend(t_imp,t_fol,0.5)),
      K(46,pose(T=[-32,2,-4,0.15,-0.34,0.18],H=[26,-6],LF=[-0.50,1.15,-0.85,-15])),
      K(54,pose(T=[-30,11,3,0,-0.36,-0.02])),K(64,S0)]

# ---- K2: rear-leg low roundhouse (thigh height), pivot on the lead foot ----
l_coil=pose(T=[-48,8,6,-0.12,-0.40,0.10],H=[34,-6],RA=[120,26,0,0.30,-0.45,0.0],LA=[125,30,0,0.38,-0.48,-0.42],RF=[0.95,0.45,0.30,-60])
l_tens=setg(add(l_coil,'T',[-2,0,0,0,-0.02,0]),RF=[1.05,0.75,0.0,-55])
l_bd=pose(T=[-25,4,10,-0.22,-0.42,0.05],H=[14,-4],RA=[70,0,0,0.05,-0.30,0.10],LA=[128,32,0,0.40,-0.50,-0.36],RF=[1.25,1.05,-0.95,-20],LF=[-0.55,0,-0.80,-5])
l_imp=pose(T=[32,2,12,-0.28,-0.40,-0.05],H=[-28,4],RA=[-15,-15,0,-0.05,-0.05,0.25],LA=[130,34,0,0.42,-0.50,-0.30],RF=[-0.35,1.10,-1.95,75],LF=[-0.55,0,-0.80,20])
l_fol=setg(add(l_imp,'T',[9,0,1,0,0,0]),RF=[-1.35,1.05,-1.70,90],RA=[-28])
LOWK=[K(0,S0),K(11,l_coil),K(15,l_tens),K(19,l_bd),K(22,setg(late(l_bd,l_imp),RF=late(l_bd,l_imp,0.45)['RF'],T=[0])),K(25,l_imp),K(29,l_fol),K(34,blend(l_imp,l_fol,0.6)),
      K(45,pose(T=[-10,6,6,-0.12,-0.40,0.05],H=[10,-4],RA=[95,18,0,0.20,-0.40,-0.05],RF=[0.55,1.0,-0.35,-40],LF=[-0.55,0,-0.80,5])),
      K(55,pose(T=[-28,13,4,-0.02,-0.36,0.03])),K(67,S0)]

# ---- K3: lead-leg mid roundhouse (rib height), pivot on the rear foot ----
r_coil=pose(T=[-8,6,-6,0.18,-0.36,0.12],H=[8,-6],LA=[105,10,0,0.20,-0.35,-0.25],LF=[-1.00,1.20,-0.45,-25],RF=[0.80,0,0.65,-60])
r_tens=setg(add(r_coil,'T',[3,0,-1,0.02,-0.02,0]),LF=[-1.10,1.35,-0.40,-30])
r_bd=pose(T=[-35,-4,-10,0.24,-0.34,0.15],H=[28,0],LA=[30,-8,0,0.0,-0.25,0.15],RA=[142,32,0,0.42,-0.56,-0.28],LF=[-1.45,2.30,-1.15,-60],RF=[0.80,0,0.65,-80])
r_imp=pose(T=[-82,-18,-15,0.28,-0.32,0.16],H=[60,6],LA=[-40,-22,0,-0.05,0,0.33],RA=[140,34,0,0.44,-0.56,-0.28],LF=[0.15,2.60,-2.0,-105],RF=[0.80,0,0.65,-110])
r_fol=setg(add(r_imp,'T',[-9,0,-1,0,0,0]),LF=[0.85,2.18,-1.70,-118])
ROUND=[K(0,S0),K(12,r_coil),K(16,r_tens),K(21,r_bd),K(24,setg(late(r_bd,r_imp),LF=late(r_bd,r_imp,0.45)['LF'],T=[-55])),K(27,r_imp),K(32,r_fol),K(37,blend(r_imp,r_fol,0.6)),
       K(53,pose(T=[-45,4,-4,0.12,-0.36,0.08],H=[35,-4],LA=[100,15,0,0.20,-0.35,-0.20],LF=[-0.70,1.2,-0.55,-30],RF=[0.80,0,0.65,-70])),
       K(62,pose(T=[-32,13,2,0,-0.36,-0.03],RF=[0.80,0,0.65,-55])),K(72,S0)]

# ---- K4: rear-leg axe kick finisher: crescent up, hang, drop through the head-height target, land forward, step back ----
a_wind=pose(T=[-38,0,4,-0.05,-0.40,0.15],H=[30,-2],LA=[140,25,0,0.30,-0.30,-0.30],RA=[150,30,0,0.35,-0.35,-0.15],RF=[0.85,0.45,0.10,-45])
a_bd=pose(T=[-25,-10,10,-0.18,-0.32,0.18],H=[20,4],LA=[155,10,0,0.20,0.0,-0.10],RA=[160,10,0,0.20,0.0,0.0],RF=[1.25,2.30,-0.90,-30])
a_apex=pose(T=[-15,-20,8,-0.20,-0.22,0.22],H=[12,10],LA=[168,5,0,0.15,0.15,0.0],RA=[170,5,0,0.15,0.15,0.0],RF=[0.45,4.15,-1.20,-20])
a_hang=setg(add(add(a_apex,'T',[0,-2,0,0,0.02,0]),'RF',[0,0.08,0,0]),LA=[150,10,0,0.18,0.08,-0.1],RA=[152,12,0,0.2,0.08,-0.05])
a_imp=pose(T=[-20,15,4,-0.15,-0.48,-0.18],H=[16,-16],LA=[95,20,0,0.25,-0.30,-0.50],RA=[100,25,0,0.30,-0.30,-0.45],RF=[0.30,2.35,-2.15,-20])
a_land=pose(T=[-22,30,2,-0.10,-0.62,-0.30],H=[18,-20],LA=[55,22,0,0.25,-0.30,-0.40],RA=[60,26,0,0.30,-0.30,-0.35],RF=[0.35,0,-1.20,-25])
AXE=[K(0,S0),K(12,a_wind),K(22,a_bd),K(32,a_apex),K(37,a_hang),K(43,setg(late(a_hang,a_imp),T=[None,8])),K(46,a_imp),K(53,setg(blend(a_imp,a_land,0.8),RF=[0.35,0.22,-1.22,-25])),K(56,a_land),
     K(61,add(a_land,'T',[0,2,0,0,-0.04,0])),K(68,add(a_land,'T',[0,-2,0,0,0.04,0])),
     K(73,setg(add(a_land,'T',[-1,-4,0,0.02,0.06,0.04]),RF=[0.40,0.70,-1.05,-30])),K(80,pose(T=[-25,18,2,-0.05,-0.45,-0.15],H=[20,-10],LA=[100,22,0,0.28,-0.35,-0.42],RA=[108,28,0,0.36,-0.42,-0.32],RF=[0.55,0.55,-0.45,-40])),
     K(90,pose(T=[-29,12,3,0,-0.35,0.0])),K(102,S0)]

CLIPS={'KM1_Teep':(TEEP,{'H':2,'RA':2,'LA':1,'Tch':TL}),'KM1_LowKick':(LOWK,{'H':2,'LA':2,'RA':2,'Tch':{1:1,2:2,3:2}}),
       'KM1_Roundhouse':(ROUND,{'H':2,'RA':2,'LA':1,'Tch':{1:1,2:2,3:2}}),'KM1_Axe':(AXE,{'H':2,'LA':1,'RA':2,'Tch':TL})}
IMPACT={'KM1_Teep':26,'KM1_LowKick':25,'KM1_Roundhouse':27,'KM1_Axe':43}
