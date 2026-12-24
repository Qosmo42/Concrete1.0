# M1 combo generator (Roblox axes: x right, y up, z back; forward = -z; ground y=0; torso rest centre y=3)
import numpy as np, copy, json
from scipy.spatial.transform import Rotation as Rot
FPS=60
def Rx(a): return Rot.from_euler('x',a,degrees=True).as_matrix()
def Ry(a): return Rot.from_euler('y',a,degrees=True).as_matrix()
def Rz(a): return Rot.from_euler('z',a,degrees=True).as_matrix()
GROUPS={'T':6,'H':2,'LA':6,'RA':6,'LF':4,'RF':4}
# --- stance (from Ref 09: torso yaw -24..-38, pitch ~10, lowered 0.2-0.3, guard arms +120..+165 detached 0.6-0.9, staggered legs)
S={'T':[-30,10,3, 0,-0.30,0],        # yaw, pitch, roll(+ = top to char left), x,y,z offset
   'H':[24,-8],                       # head yaw/pitch relative to torso
   'LA':[118,22,0, 0.28,-0.40,-0.45], # sw (from down, + fwd), inward deg, twist, offset (inward+, y, z) torso space
   'RA':[142,32,0, 0.42,-0.58,-0.30],
   'LF':[-0.55,0,-0.80,-15],          # lead foot target world (x,y,z) + yaw
   'RF':[ 0.80,0, 0.65,-50]}
def pose(**over):
    p=copy.deepcopy(S)
    for g,v in over.items():
        for i,x in enumerate(v):
            if x is not None: p[g][i]=x
    return p
_=None
def ease(u,e):
    if e=='lin': return u
    if e=='in': return u*u
    if e=='out': return 1-(1-u)**2
    if e=='in3': return u**3
    if e=='out3': return 1-(1-u)**3
    if e=='io': return 3*u*u-2*u**3
    if e=='hold': return 0.0
    return u
from scipy.interpolate import PchipInterpolator
_PCH={}
from scipy.interpolate import CubicSpline
class Loop(list): periodic=True          # stance loops: periodic spline, no flat seam
def sample_smooth(keys,f,g):
    k=id(keys)
    if getattr(keys,'periodic',False):
        if (k,g) not in _PCH:
            xs=np.array([kk[0] for kk in keys],float); ys=np.array([kk[1][g] for kk in keys],float)
            _PCH[(k,g)]=CubicSpline(xs,ys,axis=0,bc_type='periodic')
        return _PCH[(k,g)](f%keys[-1][0])
    if (k,g) not in _PCH:
        xs=np.array([kk[0] for kk in keys],float); ys=np.array([kk[1][g] for kk in keys],float)
        xs=np.concatenate([[xs[0]-6],xs,[xs[-1]+6]]); ys=np.concatenate([ys[:1],ys,ys[-1:]])   # flat lead-in/out -> zero velocity at both ends
        _PCH[(k,g)]=PchipInterpolator(xs,ys,axis=0)
    return _PCH[(k,g)](np.clip(f,keys[0][0],keys[-1][0]))
SMOOTH=False
NO_INTRUDE=False   # v5+ modules set True (user: 'clipping'); False keeps v1-v4 output identical
SOLE_FLAT=False    # U30 (user, 2026-10-05: "a part of the sole is always on the ground... it looks like the model's walking on the sidewall of the foot"):
                   # a planted leg keeps its sole level side to side (contact = whole sole, heel edge or toe edge, never the side edge).
                   # The leg top slides sideways instead of tilting; keep stances narrow so that slide stays small. False keeps old output identical.
SOLE_D=0.0         # with SOLE_FLAT (user, 2026-10-05: "feet could be a bit more planted ... All of them"): R6 has no ankle, so a planted leg's fore-aft
                   # lean p is eased to p - D tanh(p / D) (flat through the middle of a stance, heel strike / toe off kept); the leg top slides
                   # fore-aft instead (<= 2 sin D studs); full D up to a 10 deg torso pitch, none from 20. 0 keeps old output identical.
SOLE_SIDE_D=0.0    # with SOLE_FLAT: 0 = the sideways lean is removed (U30); > 0 = eased like the fore-aft (sets made before U30 with wide stances)

# --- Build flags (ROADMAP P0 "m1 globals leak", 2026-10-12). SMOOTH and NO_INTRUDE used to be set by generator modules at
# import and never reset, so a clip's output depended on which modules the process had imported before (measured: in one
# process 12-18 clips of kcombo/kflow/kspin*/combo2-4 came out different from a fresh process). Now each generator module
# declares   M1_FLAGS = dict(SMOOTH=..., NO_INTRUDE=...)   and build() applies the flags for the duration of the build only
# (then restores the globals). Which flags a build uses, first match wins:
#   1. the innermost explicit context:  with m1.flags(NO_INTRUDE=True): ...   /   with m1.using(module): ...
#   2. the OUTERMOST generator module on the call stack that declares M1_FLAGS (the module whose chain_frames()/frames()/
#      import-time code is running; outermost = the entry module, which is what that module's own import used to leave set)
#   3. otherwise the module globals as they are (defaults False; a script may still set m1.SMOOTH by hand, as before).
# Consumers that build a module's CLIPS themselves (export_bl, critic_tools, roundtrip, selftest) wrap it in m1.using(mod).
# Caveat of rule 2: a module that calls ANOTHER module's builder imposes its own flags on it (all such pairs agree today);
# if they ever differ, wrap that call in  with m1.using(other_module):  (verifier note, 2026-10-12).
# SOLE_FLAT / SOLE_D / SOLE_SIDE_D are not managed here: their users set them temporarily and restore them already.
FLAG_NAMES=('SMOOTH','NO_INTRUDE')
FLAG_DEFAULTS={'SMOOTH':False,'NO_INTRUDE':False}
_FLAG_CTX=[]                              # explicit contexts, innermost last; each entry is a full {name: bool}
import contextlib as _ctxlib, sys as _sys
def _check_flags(kw,where):
    bad=set(kw)-set(FLAG_NAMES)
    if bad: raise ValueError(f"m1 flags: unknown {sorted(bad)} in {where} (known: {FLAG_NAMES})")
@_ctxlib.contextmanager
def flags(**kw):
    """Explicit build flags for the block; names not given keep what a build here would have used (active_flags())."""
    _check_flags(kw,'m1.flags()')
    base=dict(_FLAG_CTX[-1]) if _FLAG_CTX else (_stack_flags() or {k:globals()[k] for k in FLAG_NAMES})
    base.update({k:bool(v) for k,v in kw.items()})
    _FLAG_CTX.append(base)
    try: yield base
    finally: _FLAG_CTX.pop()
def module_flags(mod):
    """The full flag set a generator module declares (M1_FLAGS over the defaults); defaults if it declares none."""
    fl=dict(FLAG_DEFAULTS); decl=getattr(mod,'M1_FLAGS',None) or {}
    _check_flags(decl,getattr(mod,'__name__',str(mod))); fl.update({k:bool(v) for k,v in decl.items()}); return fl
def using(mod):
    """with m1.using(module): build that module's clips with the flags it declares, whatever else is imported."""
    return flags(**module_flags(mod))
def _stack_flags():
    found=None; fr=_sys._getframe(2)
    while fr is not None:
        g=fr.f_globals
        if g is not globals() and isinstance(g.get('M1_FLAGS'),dict): found=g
        fr=fr.f_back
    if found is None: return None
    fl=dict(FLAG_DEFAULTS); _check_flags(found['M1_FLAGS'],found.get('__name__','?'))
    fl.update({k:bool(v) for k,v in found['M1_FLAGS'].items()}); return fl
def active_flags():
    """The flags a build() called from here would use (for reports and tests)."""
    if _FLAG_CTX: return dict(_FLAG_CTX[-1])
    return _stack_flags() or {k:globals()[k] for k in FLAG_NAMES}
def sample(keys,f,g):
    if SMOOTH: return sample_smooth(keys,f,g)
    return sample_lin(keys,f,g)
def sample_lin(keys,f,g):
    # keys: list of (frame, pose, ease_to_next)
    if f<=keys[0][0]: return np.array(keys[0][1][g],float)
    for (f0,p0,e),(f1,p1,_) in zip(keys,keys[1:]):
        if f0<=f<=f1:
            u=ease((f-f0)/(f1-f0),e); return np.array(p0[g],float)*(1-u)+np.array(p1[g],float)*u
    return np.array(keys[-1][1][g],float)
def _ease(a,D):
    """the planted-sole easing of a lean a (deg): a soft dead zone (a - D tanh(a / D): flat through the middle of a stance) that
    tapers off between 10 and 22 deg, so a leg at heel strike / toe-off (or swinging) keeps its own angle: no jump where the
    easing starts and stops, and a swinging leg passing vertical never stalls"""
    u=float(np.clip((abs(a)-10)/12,0,1)); return a-D*np.tanh(a/D)*(1-u*u*(3-2*u))
PLANT_RAMP=8      # frames: the planted-sole easing fades out over the first frames after a lift-off / in before a landing (m1.build)
def plant_weights(fys,per=False,R=PLANT_RAMP):
    """0..1 per frame: how much of the easing a foot gets, from its target heights over the clip: 1 on the floor (<= 0.005),
    fading out (smoothstep) over the first R frames after it lifts and back in over the last R before it lands, so a lift-off
    never snaps the leg off its eased angle however fast the foot rises, a planted frame is always fully eased (one-shots start
    and end exactly on their stance), and mid-swing nothing is eased (a swinging leg passing vertical never stalls); per: a loop"""
    fys=np.asarray(fys,float); n=len(fys); on=np.where(fys<=0.005)[0]
    if len(on)==0: return np.zeros(n)
    f=np.arange(n)[:,None]; dd=np.abs(f-on[None,:])
    if per: m=n-1; dd=np.minimum(dd%m,m-dd%m)          # frame n == frame 0
    u=np.clip(dd.min(1)/float(R),0,1); return 1-u*u*(3-2*u)
def sole_up(up,fy,fyaw,pitch,s,w=None,RT=None):
    """a planted leg's direction (unit, foot -> top) under SOLE_FLAT: no sideways lean in the foot's yaw frame (fades out as the
    foot lifts, like the floor contact), and with SOLE_D / SOLE_SIDE_D the fore-aft (and the old sets' outward) lean eased
    (_ease) while the foot is down: w = plant_weights() for the frame (build() passes it), else the target height (< 0.04,
    smoothstep). RT (the torso): the easing never slides a leg top inward along the torso's x (toward the other leg; a leg
    yawed off the torso slides it diagonally). Shared by build() and modules that place planted legs themselves (they must
    match m1's stances)."""
    wf=float(np.clip(1-fy/0.4,0,1)); Y=Ry(fyaw); ul=Y.T@up; ws=wf
    if SOLE_D>0:                               # fades out past 15-35 deg of tilt: pivoting, splayed, lying legs keep theirs
        wt=float(np.clip((35-np.degrees(np.arccos(np.clip(ul[1],-1,1))))/20,0,1)); wt=wt*wt*(3-2*wt); wf*=wt
        if w is None: we=float(np.clip(1-fy/0.04,0,1)); w=we*we*(3-2*we)
        ws=float(w)*wt
        dz=SOLE_D*float(np.clip((20-pitch)/10,0,1))   # upright torsos only: a leaning torso's low front edge would take a slid leg top
        if dz>0 and ws>0:
            p_=np.degrees(np.arctan2(ul[2],ul[1])); ul[2]=ul[1]*np.tan(np.radians(p_+ws*(_ease(p_,dz)-p_)))
    if SOLE_SIDE_D>0:                          # sideways eased the same way (wide action stances keep their splay), outward lean only:
        s_=np.degrees(np.arctan2(ul[0],ul[1]))   # an inward-leaning leg's top would slide into the other leg (slash steps: 0.23)
        if s*s_<0 and ws>0: ul[0]=ul[1]*np.tan(np.radians(s_+ws*(_ease(s_,SOLE_SIDE_D)-s_)))
    else: ul[0]*=1-wf
    out=Y@(ul/np.linalg.norm(ul))
    if RT is not None and SOLE_D>0:
        u0=Y.T@up
        if SOLE_SIDE_D<=0: u0[0]*=1-wf                  # the direction without the easing (U30's side flatten only, or raw)
        up0=Y@(u0/np.linalg.norm(u0)); dx=float(RT[:,0]@(out-up0))
        if s*dx<0: out=out-dx*RT[:,0]; out/=np.linalg.norm(out)
    return out
JOINT={'RA':np.array([1,0.5,0]),'LA':np.array([-1,0.5,0]),'H':np.array([0,1,0])}
def build(keys,lag=None,N=None):
    """Part transforms per frame 0..N. The SMOOTH / NO_INTRUDE flags in force are resolved once here (see FLAG_NAMES)
    and the module globals are restored afterwards, so one build can't leak its flags into the next."""
    if _FLAG_CTX: fl=_FLAG_CTX[-1]
    else: fl=_stack_flags()
    if fl is None: return _build(keys,lag,N)
    g=globals(); old={k:g[k] for k in FLAG_NAMES}
    g.update(fl)
    try: return _build(keys,lag,N)
    finally: g.update(old)
def _build(keys,lag=None,N=None):
    lag=lag or {}
    N=N or keys[-1][0]
    frames=[]
    per=getattr(keys,'periodic',False)
    PW={}
    if SOLE_FLAT and SOLE_D>0 and N>0:                # planted-sole easing weights per foot over the clip (time ramps, plant_weights)
        tf_=lambda f,l:(f-l)%N if per else min(max(f-l,0),N)
        for g_ in ('LF','RF'): PW[g_]=plant_weights([sample(keys,tf_(f,lag.get(g_,0)),g_)[1] for f in range(N+1)],per)
    for f in range(N+1):
        tf=lambda l:(f-l)%N if per else min(max(f-l,0),N)
        v={g:sample(keys,tf(lag.get(g,0)),g) for g in GROUPS}
        for i,l in lag.get('Tch',{}).items():     # per-channel torso lag (loose torso: pitch/roll/sway trail the twist)
            v['T']=np.array(v['T'],float); v['T'][i]=sample(keys,tf(l),'T')[i]
        yaw,pitch,roll,x,y,z=v['T']
        RT=Ry(yaw)@Rx(-pitch)@Rz(roll)
        T=np.array([x,3+y,z])
        parts={'Torso':(T,RT)}
        hy,hp=v['H']; RH=RT@Ry(hy)@Rx(hp)
        parts['Head']=(T+RT@JOINT['H']+RH@np.array([0,0.5,0]),RH)
        for nm,s in (('LA',-1),('RA',1)):
            sw,inw,tw,ox,oy,oz=v[nm]
            Rl=RT@Rx(sw)@Rz(-s*inw)@Ry(tw)          # +inw swings the hand toward the centreline
            off=np.array([-s*ox,oy,oz])
            J=JOINT[nm]; c=T+RT@(J+off)+Rl@np.array([s*0.5,-0.5,0])
            parts['Right Arm' if s>0 else 'Left Arm']=(c,Rl)
        for nm,s in (('LF',-1),('RF',1)):
            fx,fy,fz,fyaw=v[nm]; foot=np.array([fx,fy,fz])
            top=T+RT@np.array([s*0.5,-1,0])            # rest top-centre of the leg block (hip socket)
            up=top-foot; d=np.linalg.norm(up); up/=d
            if SOLE_FLAT: up=sole_up(up,fy,fyaw,pitch,s,PW[nm][f] if nm in PW else None,RT)   # planted: sole level side to side (+ easing)
            # minimal rotation taking +y onto 'up', applied after the foot yaw (no flip when the leg points forward)
            ax_=np.cross([0,1,0],up); cth=float(np.dot([0,1,0],up))
            if np.linalg.norm(ax_)<1e-8: Ral=np.eye(3)
            else: Ral=Rot.from_rotvec(ax_/np.linalg.norm(ax_)*np.arccos(np.clip(cth,-1,1))).as_matrix()
            R=Ral@Ry(fyaw)
            c=foot+up*1.0
            if NO_INTRUDE and d<2:                         # opt-in (v5+): a raised foot close to the hip hangs the block from the socket instead of
                u_=float(np.clip((fy-0.35)/0.8,0,1)); kk=u_*u_*(3-2*u_)         # pushing it into the torso; planted feet keep their exact target (raise the torso instead)
                c=(1-kk)*c+kk*(top-up*1.0)
            CORN=np.array([[a,b,cc] for a in(-.5,.5) for b in(-1,1) for cc in(-.5,.5)])
            lowc=(CORN@R.T+c)[:,1].min()
            w=float(np.clip(1-fy/0.4,0,1))            # planted -> lowest corner exactly on the ground; fades out as the foot lifts
            c=c+np.array([0,w*max(0.0,fy-lowc) ,0])
            lowc2=(CORN@R.T+c)[:,1].min()
            if lowc2<0: c=c+np.array([0,-lowc2,0])     # never through the floor (tilted leg near the ground while the fade is partial)
            parts['Right Leg' if s>0 else 'Left Leg']=(c,R)
        frames.append(parts)
    return frames
