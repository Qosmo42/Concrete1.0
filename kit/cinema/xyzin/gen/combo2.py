# M1 combo v2: slower overall, heavier impact (bigger coil, body drive + step, overshoot, hit-stop with shake, recoil)
M1_FLAGS = dict(SMOOTH=False, NO_INTRUDE=False)   # m1 build flags for this module's clips (the defaults; see m1.FLAG_NAMES)
from m1 import *
import numpy as np
def add(p,g,delta):
    q=copy.deepcopy(p); q[g]=list(np.array(q[g],float)+np.array(delta,float)); return q
def hit(coil, impact, f_coil, f_hold, f_imp, over, shake_g, f_end, recoil=None, f_recoil=None):
    """coil/impact: poses. over: {group: delta} for the 1-2 f overshoot. shake_g: groups shaken during the hit-stop."""
    S0=pose()
    k=[(0,S0,'out'),(f_coil,coil,'lin')]
    k.append((f_hold, add(coil,'T',[-1.5,0.5,0,0,-0.02,0.02]),'in'))          # tension: drift a little deeper into the coil
    k.append((f_imp, impact,'out'))
    ov=copy.deepcopy(impact)
    for g,d in over.items(): ov=add(ov,g,d)
    k.append((f_imp+2, ov,'out'))                                             # overshoot past contact
    # hit-stop: 4 frames almost frozen with a small shake, then settle back to the contact pose
    sh=[0.035,-0.03,0.02]
    for i,a in enumerate(sh):
        q=copy.deepcopy(impact)
        for g in shake_g:
            if g=='T': q=add(q,'T',[a*30,0,a*20,a,0,0])
            else: q=add(q,g,[a*40,0,0,a,0,0])
        k.append((f_imp+3+i, q,'lin'))
    k.append((f_imp+7, impact,'out'))
    if recoil is not None: k.append((f_recoil, recoil,'io'))
    k.append((f_end, S0,'lin'))
    return k
# ---------------- JAB (lead/left) ----------------
JAB=hit(coil=pose(T=[-40,8,4,0.02,-0.36,0.12], H=[28,-6], LA=[104,18,0,0.30,-0.40,-0.10], LF=[-0.55,0,-0.80,-15]),
        impact=pose(T=[-4,18,0,0,-0.42,-0.55], H=[2,-12], LA=[93,8,0,0.10,-0.10,-1.35], LF=[-0.55,0,-1.10,-15]),
        f_coil=10,f_hold=14,f_imp=22, over={'LA':[0,0,0,0,0,-0.12],'T':[3,1,0,0,0,-0.04]}, shake_g=['T','LA'],
        recoil=pose(T=[-20,12,2,0,-0.36,-0.25], H=[12,-8], LA=[110,18,0,0.25,-0.30,-0.70], LF=[-0.55,0,-0.95,-15]), f_recoil=38, f_end=50)
# ---------------- CROSS (rear/right) ----------------
CROSS=hit(coil=pose(T=[-52,7,5,0.05,-0.40,0.15], H=[34,-6], RA=[120,26,0,0.25,-0.42,0.05], LA=[128,32,0,0.40,-0.48,-0.40]),
          impact=pose(T=[30,20,-3,0.05,-0.46,-0.70], H=[-24,-12], RA=[93,24,0,0.62,-0.12,-1.45], LA=[138,38,0,0.48,-0.55,-0.25],
                      LF=[-0.55,0,-1.15,-10], RF=[0.80,0.10,0.55,10]),
          f_coil=11,f_hold=15,f_imp=24, over={'RA':[0,0,0,0,0,-0.12],'T':[5,1,0,0,0,-0.05]}, shake_g=['T','RA'],
          recoil=pose(T=[0,14,0,0.03,-0.38,-0.30], H=[0,-8], RA=[112,28,0,0.45,-0.35,-0.80], LF=[-0.55,0,-0.95,-12]), f_recoil=42, f_end=54)
# ---------------- HOOK (lead/left) ----------------
HOOK=hit(coil=pose(T=[-6,7,10,-0.05,-0.46,0.05], H=[6,-6], LA=[100,-26,0,-0.38,-0.38,0.06], RA=[144,34,0,0.44,-0.60,-0.30]),
         impact=pose(T=[-78,16,-7,-0.08,-0.48,-0.35], H=[46,-12], LA=[92,64,0,0.58,-0.22,-0.80], LF=[-0.55,0,-0.85,-45], RF=[0.80,0.06,0.62,-65]),
         f_coil=12,f_hold=16,f_imp=26, over={'T':[-6,1,0,0,0,0],'LA':[0,6,0,0.08,0,0]}, shake_g=['T','LA'],
         recoil=pose(T=[-55,12,-3,-0.05,-0.40,-0.18], H=[30,-8], LA=[104,40,0,0.40,-0.30,-0.60]), f_recoil=44, f_end=56)
# breakdown in the hook strike so the arm travels an arc and keeps accelerating
HOOK.insert(3,(20,pose(T=[-24,9,5,-0.06,-0.47,-0.05], H=[16,-8], LA=[98,-8,0,-0.22,-0.33,-0.14]),'lin'))
HOOK[2]=(16,HOOK[2][1],'in')
# ---------------- ROUNDHOUSE KICK finisher (rear/right leg) ----------------
K0=pose()
KICK=[(0,K0,'out'),
      (18,pose(T=[-55,5,12,-0.22,-0.52,0.12], H=[30,-4], RF=[0.45,1.30,-0.55,-60], RA=[62,0,0,0.0,-0.30,0.05], LF=[-0.55,0,-0.80,-20]),'lin'),
      (23,pose(T=[-57,5,13,-0.24,-0.54,0.13], H=[31,-4], RF=[0.45,1.36,-0.57,-60], RA=[61,0,0,0.0,-0.30,0.05], LF=[-0.55,0,-0.80,-20]),'in'),
      (28,pose(T=[-38,1,13,-0.24,-0.42,0.12], H=[16,4], RF=[0.48,1.65,-1.05,-20], RA=[24,-8,0,0.0,-0.20,0.15], LF=[-0.55,0,-0.80,-8]),'lin'),
      (33,pose(T=[40,-18,18,-0.32,-0.24,0.16], H=[-34,10], RF=[-0.10,3.25,-2.05,90], RA=[-58,-24,0,-0.05,0.0,0.35], LA=[128,34,0,0.40,-0.50,-0.30], LF=[-0.55,0,-0.80,22]),'out'),
      (35,pose(T=[46,-19,19,-0.33,-0.24,0.16], H=[-38,10], RF=[-0.22,3.32,-2.12,95], RA=[-62,-25,0,-0.05,0.0,0.36], LA=[128,34,0,0.40,-0.50,-0.30], LF=[-0.55,0,-0.80,24]),'out')]
imp=KICK[4][1]
for i,a in enumerate([0.035,-0.03,0.02]):
    q=add(add(imp,'T',[a*30,0,a*20,a,0,0]),'RF',[a,a,0,0]); KICK.append((36+i,q,'lin'))
KICK+= [(40,imp,'lin'),
        (46,add(imp,'RF',[0.0,-0.10,0.05,0]),'out'),                                 # keep the kick out a beat (finisher hold)
        (58,pose(T=[-8,6,8,-0.14,-0.44,0.04], H=[6,-4], RF=[0.45,1.25,-0.55,-40], RA=[100,20,0,0.2,-0.40,-0.1]),'in'),   # retract to chamber
        (66,pose(T=[-26,13,4,-0.04,-0.52,0.02], RF=[0.80,0,0.60,-50]),'out'),       # foot plants: landing squash (torso dips)
        (82,K0,'lin')]
STANCE=[(0,pose(),'io'),(60,pose(T=[-31,11,3,0,-0.34,0.01],LA=[121,22,0,0.28,-0.43,-0.45],RA=[145,32,0,0.42,-0.61,-0.30]),'io'),(120,pose(),'lin')]
CLIPS={'M1_Jab':(JAB,{'H':2,'RA':2}),'M1_Cross':(CROSS,{'H':2,'LA':2}),'M1_Hook':(HOOK,{'H':2,'RA':2}),'M1_Kick':(KICK,{'H':2,'LA':2,'RA':1}),'Combat_Stance':(STANCE,{'H':6,'LA':3,'RA':4})}
IMPACT={'M1_Jab':22,'M1_Cross':24,'M1_Hook':26,'M1_Kick':33}
