# M1 combo v3: v2's poses and timing, but C1-smooth (PCHIP through keys), no shake, soft overshoot + settle instead of a hard hit-stop
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=False)   # m1 build flags for this module's clips (set here at import before 2026-10-12; see m1.FLAG_NAMES)
import m1
from m1 import *
import combo2 as C2
def K(f,p): return (f,p,'pchip')
def add(p,g,d): return C2.add(p,g,d)
def hit3(coil,impact,over,f_coil,f_tens,f_imp,f_over,f_settle,recoil,f_recoil,f_end,extra=()):
    S0=pose()
    tens=add(coil,'T',[-1.5,0.5,0,0,-0.02,0.02])
    ov=impact
    for g,d in over.items(): ov=add(ov,g,d)
    keys=[K(0,S0),K(f_coil,coil),K(f_tens,tens)]+[K(f,p) for f,p in extra]+[K(f_imp,impact),K(f_over,ov),K(f_settle,add(impact,'T',[0,0,0,0,0.01,0])),K(f_recoil,recoil),K(f_end,S0)]
    return sorted(keys,key=lambda k:k[0])
g=lambda clip,i: C2.__dict__[clip][i][1]
JAB=hit3(coil=g('JAB',1), impact=g('JAB',3), over={'LA':[0,0,0,0,0,-0.10],'T':[3,1,0,0,0,-0.04]},
         f_coil=10,f_tens=14,f_imp=23,f_over=26,f_settle=31,recoil=g('JAB',-2),f_recoil=40,f_end=52)
CROSS=hit3(coil=g('CROSS',1), impact=g('CROSS',3), over={'RA':[0,0,0,0,0,-0.10],'T':[5,1,0,0,0,-0.05]},
           f_coil=11,f_tens=15,f_imp=25,f_over=28,f_settle=33,recoil=g('CROSS',-2),f_recoil=44,f_end=56)
HOOK=hit3(coil=g('HOOK',1), impact=[k for k in C2.HOOK if k[0]==26][0][1], over={'T':[-6,1,0,0,0,0],'LA':[0,6,0,0.08,0,0]},
          f_coil=12,f_tens=16,f_imp=30,f_over=33,f_settle=38,recoil=[k for k in C2.HOOK if k[0]==44][0][1],f_recoil=49,f_end=61,
          extra=[(21,[k for k in C2.HOOK if k[0]==20][0][1])])
kk={k[0]:k[1] for k in C2.KICK}
KICK=[K(0,pose()),K(18,kk[18]),K(23,kk[23]),K(29,kk[28]),K(37,kk[33]),K(41,kk[35]),K(47,kk[33]),K(52,kk[46]),K(64,kk[58]),K(72,kk[66]),K(88,pose())]
STANCE=C2.STANCE
CLIPS={'M1_Jab':(JAB,{'H':2,'RA':2}),'M1_Cross':(CROSS,{'H':2,'LA':2}),'M1_Hook':(HOOK,{'H':2,'RA':2}),'M1_Kick':(KICK,{'H':2,'LA':2,'RA':1}),'Combat_Stance':(STANCE,{'H':6,'LA':3,'RA':4})}
IMPACT={'M1_Jab':23,'M1_Cross':25,'M1_Hook':30,'M1_Kick':37}
