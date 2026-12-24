# Spinning hook kick, R6 (critic round 1 applied), retargeted from Ref 10 (TikTok "How to do a Spinning Hook Kick", real person, 30 fps).
# Measured beats (results rep, 30 fps): turn 4 f -> chamber 2-3 f -> extend/rise 3-4 f -> crescent apex (leg ~vertical)
#   -> sweep across at head height 4-5 f -> T-shaped follow-through hold 5-6 f -> recover 6 f -> land 4 f.
# R6 retarget: knee chamber = shin raised in front; straight-leg crescent (out to the side, up, over the top, down across the
# target); torso rolls away from the leg into a T; the support foot pivots in place; the head spots the target and switches
# shoulders. Timing is 1.5-1.9x slower than the reference (this user's taste). The spin is clockwise from above: yaw -30 -> -390.
# The airborne phase is built from PARAMETER curves (body yaw/pitch/roll, hip height, head, arms, and the kicking leg as
# azimuth/elevation/length about the hip), PCHIP-sampled every frame, so the foot travels on a true arc instead of the
# straight chord a foot-position spline would cut (a chord swept the foot under the hip: 110 deg/f spike in v0).
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=False)   # m1 build flags for this module's clips (set here at import before 2026-10-12; see m1.FLAG_NAMES)
import numpy as np, m1
from m1 import *
from scipy.interpolate import PchipInterpolator
from combo4 import K, add, blend, setg
LFOOT=np.array([-0.55,0.0,-0.80])
def Rt(yaw,pitch,roll): return Ry(yaw)@Rx(-pitch)@Rz(roll)
def place(yaw,pitch,roll,hip_y):
    R=Rt(yaw,pitch,roll); off=R@np.array([-0.5,-1,0])
    return R,np.array([LFOOT[0]-off[0],hip_y-off[1],LFOOT[2]-off[2]])     # torso centre with the LEFT hip over the planted foot
def legdir(phi,e): return Ry(phi)@np.array([np.cos(np.radians(e)),np.sin(np.radians(e)),0.0])
def leg_params(yaw,pitch,roll,hip_y,foot):
    R,T=place(yaw,pitch,roll,hip_y); d=np.array(foot)-(T+R@np.array([0.5,-1,0])); L=np.linalg.norm(d)
    return np.degrees(np.arctan2(-d[2],d[0])),np.degrees(np.arcsin(d[1]/L)),L
CHAMBER_OFF=[0.5,-1.9,-0.9]; CHAMBER_Y=1.05                       # shin-up chamber position (torso space, yaw only)
G_L=[125,28,0,0.30,-0.42,-0.35]; G_R=[148,36,0,0.45,-0.55,-0.25]      # tight guard during the spin
# airborne/single-support spec: f: yaw,pitch,roll,hip_y, H(2), LA(6), RA(6), leg(phi,e,L)
SPEC=[
 (28, -55,10, 4,1.72,[70,-4],G_L,G_R,None,(0.76,0.40,0.56)),            # turn, rear foot pushes off (lifts before it travels)
 (31, -68, 9, 5,1.74,[76,-3],G_L,G_R,None,(0.60,0.70,0.45)),
 (36, -88, 9, 6,1.77,[80,-2],G_L,G_R,'chamber',None),                    # knee chamber (shin up in front)
 (42,-110, 8, 8,1.81,[70,-1],G_L,G_R,(-60,-25,1.5),None),
 (46,-135, 8,11,1.85,[45,0],G_L,G_R,(-110,-12,1.85),None),
 (50,-155, 8,14,1.88,[15,1],G_L,G_R,(-150,-3,2.1),None),
 (54,-170, 8,16,1.90,[-10,2],[110,15,0,0.28,-0.38,-0.32],[135,40,0,0.43,-0.52,-0.22],(-178,10,2.2),None),   # out to the side
 (58,-192, 8,22,1.95,[-35,3],[95,10,0,0.25,-0.35,-0.30],[130,40,0,0.42,-0.50,-0.20],(-200,38,2.35),None),  # rise
 (63,-210, 6,30,1.98,[-55,4],[70,0,0,0.15,-0.25,-0.25],[125,45,0,0.42,-0.50,-0.20],(-220,70,2.45),None),   # crescent apex
 (69,-250, 8,50,1.96,[-80,8],[40,-10,0,0.10,-0.20,-0.20],[115,48,0,0.45,-0.45,-0.25],(-250,47,2.53),None),
 (72,-270, 8,60,1.95,[-85,10],[30,-15,0,0.10,-0.15,-0.20],[105,50,0,0.45,-0.45,-0.25],(-274,28,2.55),None), # CONTACT, head height
 (76,-290,10,66,1.92,[-85,12],[25,-15,0,0.10,-0.15,-0.20],[100,50,0,0.45,-0.45,-0.25],(-296,15,2.55),None), # keeps travelling
 (84,-303,12,68,1.90,[-80,15],[25,-15,0,0.10,-0.15,-0.20],[100,50,0,0.45,-0.45,-0.25],(-308,8,2.50),None),  # T hold
 (92,-308,12,62,1.88,[-75,14],[30,-12,0,0.12,-0.18,-0.20],[105,48,0,0.45,-0.45,-0.25],(-313,5,2.45),None),
 (100,-332,12,30,1.82,[-50,4],[80,10,0,0.25,-0.35,-0.30],[125,40,0,0.42,-0.50,-0.25],(-347,-35,1.95),None),   # recover
 (108,-360,12,10,1.75,[-10,-4],G_L,G_R,None,(0.78,0.58,0.60)),           # foot comes home, lifted
]
def build_keys(dense_end=100):
    rows=[]
    for f,yaw,p,r,hy,H,LA,RA,leg,foot in SPEC:
        if leg=='chamber':
            R,T=place(yaw,p,r,hy); fp=T+Ry(yaw)@np.array(CHAMBER_OFF); fp[1]=CHAMBER_Y; leg=leg_params(yaw,p,r,hy,fp)
        elif foot is not None: leg=leg_params(yaw,p,r,hy,foot)
        rows.append([f,yaw,p,r,hy,*H,*LA,*RA,*leg])
    A=np.array(rows,float)
    A[:,-3]=np.degrees(np.unwrap(np.radians(A[:,-3])))                    # continuous leg azimuth
    curve=PchipInterpolator(A[:,0],A[:,1:],axis=0)
    keys=[]
    for f in [*range(int(A[0,0]),dense_end+1),int(A[-1,0])]:          # dense through f100, then hand the landing to the outer spline
        v=curve(f); yaw,p,r,hy=v[:4]; H=v[4:6]; LA=v[6:12]; RA=v[12:18]; phi,e,L=v[18:21]
        R,T=place(yaw,p,r,hy); fp=T+R@np.array([0.5,-1,0])+legdir(phi,e)*L
        keys.append(K(f,pose(T=[yaw,p,r,T[0],T[1]-3,T[2]],H=list(H),LA=list(LA),RA=list(RA),LF=[LFOOT[0],0,LFOOT[2],yaw+15],RF=[fp[0],fp[1],fp[2],yaw-20])))
    return keys
S0=pose(); S1=setg(pose(),T=[-390],LF=[None,None,None,-375],RF=[None,None,None,-410])   # stance after a full turn
KEYS=[K(0,S0),
  K(14,setg(pose(T=[-16,12,2,-0.05,-0.40,-0.30],H=[14,-6],LA=G_L,RA=G_R),LF=[None,None,None,-10])),       # coil: weight onto the lead foot, counter-twist
  K(20,setg(pose(T=[-14,13,2,-0.06,-0.42,-0.32],H=[14,-6],LA=G_L,RA=G_R),LF=[None,None,None,-8]))]+build_keys()+[
  K(114,setg(pose(T=[-380,14,3,0.0,-0.42,0.05],H=[18,-8]),LF=[None,None,None,-365],RF=[0.80,0,0.65,-405])),   # land: dip
  K(130,S1)]
LAG={'H':0,'LA':1,'RA':2,'Tch':{1:1,2:2,3:2}}
CLIPS={'SpinHookKick':(KEYS,LAG)}
IMPACT={'SpinHookKick':72}
