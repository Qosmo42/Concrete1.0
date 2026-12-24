# M1 combo v4: v3 + critic loop rounds 1-2 (strikes accelerate into contact, hook contact in front, kick arc,
# stepping foot lifts, loose torso channels, living stance loop)
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=False)   # m1 build flags for this module's clips (set here at import before 2026-10-12; see m1.FLAG_NAMES)
import m1
from m1 import *
import combo2 as C2, combo3 as C3
def K(f,p): return (f,p,'pchip')
add=C2.add
def blend(p,q,a): return {g:list(np.array(p[g],float)*(1-a)+np.array(q[g],float)*a) for g in p}
def setg(p,**gv):
    q=copy.deepcopy(p)
    for g,vals in gv.items():
        for i,x in enumerate(vals):
            if x is not None: q[g][i]=x
    return q
def hit4(coil,impact,over,f_coil,f_tens,f_imp,f_over,f_settle,recoil,f_recoil,f_end,a=0.5,pre_over=None,extra=()):
    S0=pose(); tens=add(coil,'T',[-1.5,0.5,0,0,-0.02,0.02])
    prev=extra[-1][1] if extra else tens
    pre=blend(prev,impact,a)                       # late key: the last 3 frames are the fastest -> accelerates into contact
    if pre_over: pre=setg(pre,**pre_over)
    ov=impact
    for g,d in over.items(): ov=add(ov,g,d)
    keys=[K(0,S0),K(f_coil,coil),K(f_tens,tens)]+[K(f,p) for f,p in extra]+[K(f_imp-3,pre),K(f_imp,impact),K(f_over,ov),
          K(f_settle,add(impact,'T',[0,0,0,0,0.01,0])),K(f_recoil,recoil),K(f_end,S0)]
    return sorted(keys,key=lambda k:k[0])
g=lambda clip,i: C2.__dict__[clip][i][1]
JAB_IMP=setg(g('JAB',3),T=[None,None,-5,-0.10])
JAB=hit4(coil=g('JAB',1),impact=JAB_IMP,over={'T':[9,1,0,0,0,0]},f_coil=10,f_tens=14,f_imp=23,f_over=26,f_settle=31,
         recoil=setg(g('JAB',-2),LF=[None,0.25]),f_recoil=40,f_end=52,a=0.5,pre_over={'LF':[-0.55,0.35,-1.0,-15]})
CROSS_IMP=setg(g('CROSS',3),T=[None,None,None,-0.12])
CROSS=hit4(coil=g('CROSS',1),impact=CROSS_IMP,over={'RA':[0,0,0,0,0,-0.03],'T':[10,1,0,0,0,-0.01]},f_coil=11,f_tens=14,f_imp=25,
           f_over=28,f_settle=33,recoil=setg(g('CROSS',-2),LF=[None,0.25]),f_recoil=44,f_end=56,a=0.6,pre_over={'LF':[-0.55,0.35,-1.0,-10]})
# hook: contact moved to f25 where the fist crosses the front; f30 becomes the wrap/follow-through
H=dict((k[0],k[1]) for k in C3.HOOK)
h25=blend(H[21],H[30],0.45)
for i in (1,4,5): h25['T'][i]=H[30]['T'][i]
h25['LA'][3]=H[30]['LA'][3]; h25['LF']=list(H[30]['LF']); h25['RF']=list(H[30]['RF'])
HOOK=sorted(list(C3.HOOK)+[K(25,h25)],key=lambda k:k[0])
# kick: wide-then-across arc, follow-through keeps travelling, slower recovery
kk={k[0]:k[1] for k in C2.KICK}
b=blend(kk[28],kk[33],0.45); b['RF'][0]+=0.45; b['RF'][1]+=0.10
f41=copy.deepcopy(kk[35])
for gg,mul in (('T',3),('RF',5)): f41[gg]=list(np.array(kk[33][gg])+mul*(np.array(kk[35][gg])-np.array(kk[33][gg])))   # foot keeps travelling through contact
KICK=[K(0,pose()),K(18,kk[18]),K(23,kk[23]),K(29,kk[28]),K(33,b),K(37,kk[33]),K(41,f41),K(46,kk[33]),K(50,kk[46]),K(66,kk[58]),K(75,kk[66]),K(90,pose())]
# stance: periodic loop, bob 0.07, yaw +-2 / roll +-1.5 out of phase with the bob
S0=pose()
STANCE=Loop([K(0,S0),
             K(30,add(S0,'T',[2,0.5,-1.5,0,-0.035,0])),
             K(60,add(add(add(S0,'T',[0,1,0,0,-0.07,0.01]),'LA',[3,0,0,0,-0.03,0]),'RA',[3,0,0,0,-0.03,0])),
             K(90,add(S0,'T',[-2,0.5,1.5,0,-0.035,0])),
             K(120,S0)])
TL={1:1,2:3,3:2}
CLIPS={'M1_Jab':(JAB,{'H':2,'RA':2,'Tch':TL}),'M1_Cross':(CROSS,{'H':2,'LA':2,'Tch':TL}),'M1_Hook':(HOOK,{'H':2,'RA':2,'Tch':TL}),
       'M1_Kick':(KICK,{'H':2,'LA':2,'RA':1,'Tch':{1:1,2:2,3:2}}),'Combat_Stance':(STANCE,{'H':6,'LA':3,'RA':4,'Tch':{2:30}})}
IMPACT={'M1_Jab':23,'M1_Cross':25,'M1_Hook':25,'M1_Kick':37}
