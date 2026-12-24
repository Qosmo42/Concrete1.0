"""GS_Sprint_Sheathed: run v5 (gen/run5.py, approved: "Beautiful good work") with the greatsword on the back weld.

Everything the user approved stays run v5's: torso channels (U21: sway/roll calm, the Run(LowHP) bounce), legs (U22 tucked
trailing leg), the forward arm swing (U23 low and connected), 36 f cycle, speed caps. Changed, because the sword or a gate
forces it:
  1. Arms (blade): the mount puts the lower blade behind the left arm, so run v5's back swing (-45 torso space) hits it
     0.26. Forward-biased swing: the back extreme is -18 (measured, torso space; BestRunAnimR6 Run2 -19.5; any further back
     and the arm meets the blade on its way forward) and the arm flares out over the blade as it goes back, 32.7 deg at
     the extreme (run v5 20; Run3 27-30), its shoulder end 0.2 out with it (U23 x out 0..0.3; without it the abducted R6
     shoulder sinks into the torso). The flare follows b**0.7 (b = back-swing share) so it is still there while the arm
     passes the blade on its way forward (with b it went 0.05 into the blade between frames), smoothed over 5 frames:
     b**0.7 is infinitely steep where the arm passes vertical at full speed, which jerked the hand out in one frame (U3).
     The forward swing above +110 is run v5's. The right arm takes the same swing: with only the left one changed the
     run read lopsided from the in-game camera (one arm flapping out, one pumping into the camera; critic blind read).
     Its back detach is x0.35: the handle sits right behind the right shoulder.
  2. Head (crossguard): run v5's head looks ahead from a 40 deg lean (28 deg chin-up against the torso), which sank its
     back-bottom edge 0.12 into the crossguard on every frame. Slid HEAD_FWD forward on the neck (torso space, constant,
     face direction unchanged); its front face stays behind the torso front.
  3. Planted feet (loop gate: constant planted-foot speed): run v5's contact point ran 8.6-20.4 studs/s (heel-toe roll)
     and drifted 0.24 sideways per stance (the +-18 twist). The planted leg slides on its socket (U6) so the contact moves
     back at exactly SPEED and not sideways, centred on run v5's leg.
  4. Swing leg (U8): passing under the hip, run v5 lifts it until its top is 0.39 inside the torso (0.40 between frames,
     where its path cuts the torso's lower front edge), the foot popping to 0.63. It slides down its own axis by the
     smallest amounts that keep the top <= 0.13 deep on the frames and <= 0.15 between them, with the foot end's path
     no rougher than run v5's (U3) and the foot >= 0.10 off the floor: up to 0.39 at f13 / f31 (f12-17 / f30-35).
  5. Trailing leg (legs_crossing): tucked under the body it touched the planted leg (0.06-0.08); it eases out sideways
     (<= 0.05).

    python3 critic/gs_review.py mv_sprint_sheathed GS_Sprint_Sheathed ../mv        (PYTHONPATH=gen:ref:critic)
"""
import numpy as np

import m1
import run5 as R5
from gsword import *          # noqa: F401,F403
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; after the star import, which would overwrite it; see m1.FLAG_NAMES)
import gsword as G

NAME = 'GS_Sprint_Sheathed'
N = R5.N                      # 36 (+ the seam frame = 37)
FPS = 60
SPEED = 15.0                  # authored speed (studs/s): the planted contact point moves back at exactly this

ARM_BACK = -20.0              # back extreme (swing parameter; measured -17.6 torso space. run v5 -44.6, Run2 -19.5)
K1, K2 = -30.0, 110.0         # the swing is run v5's above K2; its slope eases from 1 to RHO between K2 and K1
ARM_FLARE = 33.0              # outward flare (x the flare weight): measured 32.7 out at the back (run v5 20; Run3 27-30)
ARM_OUT = 0.25                # outward detach (x the flare weight): 0.2 at the extreme (U23 refs: x out 0..+0.3)
FLARE_P = 0.7                 # flare / out detach follow b**FLARE_P: they stay while the arm passes the blade going forward
FLARE_SMOOTH = np.array([1, 4, 6, 4, 1]) / 16.0   # ... smoothed over time (cyclic): b**0.7 is infinitely steep at b = 0, where
                                                  # the arm passes vertical at full speed (one-frame outward hitch otherwise)
R_BACKZ = 0.35                # right arm back-swing detach scale (run v5: 1): the handle sits behind the right shoulder
HEAD_FWD = 0.16               # head forward on the neck (torso space): clears the crossguard by 0.013 (0.14 still touched)
LOCK_BLEND = 6                # frames to ease the planted-leg correction in before touchdown / out after lift-off
LOCK_D0 = 0.18                # fore-aft correction at touchdown (studs back): centres it on run v5's leg (0 .. -0.36 -> +-0.18)
CLIP_MAX = 0.13               # swing leg: deepest its top may sit in the torso on the frames (U8 gate 0.15)
SEG_MAX = 0.15                # ... and between frames (the gate; 8 in-betweens per frame pair)
SUB = 8
FLOOR = 0.10                  # swing foot: lowest it may pass over the floor (v6 0.096-0.116, read as no scrape; run v5 0.14)
CROSS_MAX = 0.03              # legs: deepest the two leg blocks may overlap (gate 0.05)
EASE = 2                      # frames each side the trailing-leg correction eases over


def arm(T, RT, yaw, pitch, sw, s, backz=1.0, abd_back=R5.ABD_BACK, out_back=0.0, b=None):
    """run v5's arm (pose_at): world swing sw, abduction and the U23 detach; s = 1 right, -1 left. The back flare and the
    outward detach follow the flare weight b (default run v5's: the back-swing share)"""
    a = max(sw, 0) / 85.0
    if b is None: b = max(-sw, 0) / 85.0
    Ra = R5.Ry(0.5 * yaw) @ R5.Rx(sw) @ R5.Rz(-s * R5.ABD * a + s * abd_back * b)
    st = sw + pitch
    off = np.array([s * (0.08 * max(st, 0) / 130 + out_back * b), -0.5 * min(max((st + 50) / 185, 0), 1),
                    -0.0045 * st if st > 0 else -0.01 * st * backz])
    return T + RT @ (np.array([s * 1.0, 0.5, 0]) + off) + Ra @ np.array([s * 0.5, -0.5, 0]), Ra


ST_MIN = min(float(R5.fARM(u)) + R5.channels(u)[1] for u in np.linspace(0, 1, 721))
def swing_map(st):
    """torso-space swing -> forward-biased swing: d(out)/d(in) eases from 1 (above K2) to rho (below K1), smoothstep in
    between, so run v5's extreme ST_MIN lands on ARM_BACK and the forward swing is untouched"""
    if st >= K2: return st
    W_ = K2 - K1; rho = (K2 - ARM_BACK - W_ / 2) / (K2 - ST_MIN - W_ / 2)
    x = min(max((st - K1) / W_, 0.0), 1.0)
    return K2 - rho * (K2 - st) - (1 - rho) * W_ * (0.5 - (x ** 3 - 0.5 * x ** 4))


BOT = np.array([[sx * 0.5, -1.0, sz * 0.5] for sx in (-1, 1) for sz in (-1, 1)])
LEGS = ('Left Leg', 'Right Leg')


def contact(P, leg, tol=0.03):
    """leg-local contact point (mean of the bottom corners on the floor) or None when the foot is off the floor (critic's
    0.03 floor tolerance)"""
    c, R = P[leg]; W_ = BOT @ R.T + c
    if W_[:, 1].min() > tol: return None
    return BOT[W_[:, 1] <= W_[:, 1].min() + 0.03].mean(0)


def low(P, leg):
    c, R = P[leg]; return float((BOT @ R.T + c)[:, 1].min())


def shift(fr, f, leg, d):
    c, R = fr[f][leg]; fr[f][leg] = (c + d, R)


def foot_lock(fr):
    """planted foot moves back at exactly SPEED and not sideways (in-place loop: no skating at the authored speed). The
    planted leg slides on its socket (U6) by the integrated difference to run v5's contact velocity: fore-aft starting at
    LOCK_D0 on touchdown, sideways centred on its own range; eased in before touchdown and out after lift-off (the leg is
    in the air there)."""
    for leg in LEGS:
        on = [contact(fr[f], leg) is not None for f in range(N)]
        f_a = next(f for f in range(N) if on[f] and not on[f - 1])          # touchdown (cyclic)
        d = {f_a: np.array([0, 0, LOCK_D0])}; f = f_a
        while on[(f + 1) % N]:
            P0, P1 = fr[f % N], fr[(f + 1) % N]; loc = contact(P0, leg)
            v = ((P1[leg][1] @ loc + P1[leg][0]) - (P0[leg][1] @ loc + P0[leg][0])) * FPS
            d[f + 1] = d[f] + np.array([-v[0], 0, SPEED - v[2]]) / FPS; f += 1
        xs = [x[0] for x in d.values()]; cx = 0.5 * (max(xs) + min(xs))
        for k in d: d[k] = d[k] - np.array([cx, 0, 0])
        d0 = d[f_a]
        for k in range(1, LOCK_BLEND + 1):
            w = 1 - k / LOCK_BLEND; w = w * w * (3 - 2 * w)
            d[f + k] = d[f] * w; d[f_a - k] = d0 * w
        for f, dd in d.items(): shift(fr, f % N, leg, dd)


def envelope(need, w=EASE):
    """smallest smooth bump over a periodic per-frame need: max of the needs eased cos^2 over w frames each side"""
    out = need.copy()
    for k in range(1, w + 1):
        e = np.cos(np.pi * k / (2 * w + 2)) ** 2
        out = np.maximum(out, e * np.maximum(np.roll(need, k), np.roll(need, -k)))
    return out


def top_depth(P, leg):
    """how deep the leg's top centre sits inside the torso block (0 = outside): critic clipping's measure"""
    T, RT = P['Torso']; c, R = P[leg]
    d = np.array([1.0, 1.0, 0.5]) - np.abs(RT.T @ (c + R[:, 1] - T))
    return float(d.min()) if (d > 0).all() else 0.0


def leg_depth(fr, leg, d, u):
    """how deep the leg's top centre sits in the torso at in-between u of each frame pair f -> f+1 (u = 0: the frames), after
    sliding the leg d[f] down its own axis; shape (len(u), N). Roblox plays the baked frames lerped. ponytail: the top
    centre lerps in torso space (Roblox lerps the hip pivot, 0.5 out, and slerps: <= 0.005 off at 16 deg/frame)"""
    p = []
    for f in range(N + 1):
        T, RT = fr[f % N]['Torso']; c, R = fr[f % N][leg]
        p.append(RT.T @ (c + R[:, 1] * (1 - d[f % N]) - T))
    p = np.array(p); u = np.asarray(u)[:, None, None]
    dd = np.array([1.0, 1.0, 0.5]) - np.abs((1 - u) * p[:-1] + u * p[1:])
    return np.where((dd > 0).all(-1), dd.min(-1), 0.0)


UF, UB = np.zeros(1), np.linspace(0, 1, SUB + 1)[1:-1]     # the frames / their in-betweens


def swing_clear(fr):
    """U8: passing under the hip, run v5 lifts the swing leg until its top is 0.39 inside the torso, and between frames its
    path cuts the torso's lower front edge (0.40). The leg slides down its own axis by the smallest amounts (least squares,
    SLSQP) that keep its top <= CLIP_MAX deep on the frames and <= SEG_MAX on the in-betweens, while (U3) the foot end's
    path stays as smooth as run v5's (acceleration <= run v5's max, torso-relative) and the foot stays >= FLOOR off the
    floor. Only airborne frames near the pass move (U22's tucked back swing is untouched)."""
    from scipy.optimize import minimize
    z = np.zeros(N)
    for leg in LEGS:
        ax = np.array([fr[f][leg][1][:, 1] for f in range(N)])
        t0 = np.array([fr[f][leg][0] - ax[f] - fr[f]['Torso'][0] for f in range(N)])        # foot end, torso-relative
        cap = np.linalg.norm(np.roll(t0, -1, 0) - 2 * t0 + np.roll(t0, 1, 0), axis=1).max()
        low0 = np.array([low(fr[f], leg) for f in range(N)]); air = low0 >= 0.03
        deep = np.nonzero((leg_depth(fr, leg, z, UF)[0] > CLIP_MAX) | (leg_depth(fr, leg, z, UB).max(0) > SEG_MAX))[0]
        W = sorted({(f + k) % N for f in deep for k in range(-4, 6) if air[(f + k) % N]})
        dvec = lambda e: np.bincount(W, e, N)
        acc = lambda e: (lambda t: np.roll(t, -1, 0) - 2 * t + np.roll(t, 1, 0))(t0 - ax * dvec(e)[:, None])
        cons = [{'type': 'ineq', 'fun': lambda e: CLIP_MAX - leg_depth(fr, leg, dvec(e), UF)[0]},
                {'type': 'ineq', 'fun': lambda e: SEG_MAX - leg_depth(fr, leg, dvec(e), UB).max(0)},
                {'type': 'ineq', 'fun': lambda e: low0[W] - ax[W, 1] * e - np.minimum(FLOOR, low0[W])},
                {'type': 'ineq', 'fun': lambda e: cap ** 2 - (acc(e) ** 2).sum(1)}]
        r = minimize(lambda e: float(e @ e), np.full(len(W), 0.2), method='SLSQP', bounds=[(0, 0.6)] * len(W), constraints=cons)
        assert r.success, (leg, r.message)
        for f, d in enumerate(dvec(r.x)):
            if d > 1e-4: shift(fr, f, leg, -ax[f] * d)


def overlap(P):
    """penetration depth of the two leg blocks (separating axes; 0 = apart): critic legs_crossing's measure"""
    (c1, R1), (c2, R2) = P['Left Leg'], P['Right Leg']; h = np.array([0.5, 1.0, 0.5]); t, best = c2 - c1, 9.0
    for L in [R1[:, i] for i in range(3)] + [R2[:, i] for i in range(3)] + [np.cross(R1[:, i], R2[:, j]) for i in range(3) for j in range(3)]:
        n = np.linalg.norm(L)
        if n < 1e-6: continue
        L = L / n; o = np.abs(R1.T @ L) @ h + np.abs(R2.T @ L) @ h - abs(t @ L)
        if o <= 0: return 0.0
        best = min(best, o)
    return float(best)


def spread(fr):
    """legs_crossing: where the legs overlap more than CROSS_MAX, the higher (airborne) leg eases outward, torso x"""
    need = {leg: np.zeros(N) for leg in LEGS}
    for f in range(N):
        P = fr[f]
        if overlap(P) <= CROSS_MAX: continue
        leg = max(LEGS, key=lambda g: low(P, g)); s = 1 if leg == 'Right Leg' else -1
        out = s * P['Torso'][1][:, 0]; c, R = P[leg]; lo, hi = 0.0, 0.4
        for _ in range(30):
            m = 0.5 * (lo + hi)
            lo, hi = (m, hi) if overlap(dict(P, **{leg: (c + out * m, R)})) > CROSS_MAX else (lo, m)
        need[leg][f] = hi
    for leg in LEGS:
        s = 1 if leg == 'Right Leg' else -1
        for f, d in enumerate(envelope(need[leg])):
            if d > 0: shift(fr, f, leg, s * fr[f]['Torso'][1][:, 0] * d)


def build():
    m1._PCH.clear()
    fr = [dict(P) for P in R5.chain_frames()[:N]]          # copies; the seam frame is added at the end
    ch = [R5.channels(f / N)[:2] for f in range(N)]       # (yaw, pitch) per frame
    for side, s, du, bz in (('Left', -1, 0.5, 1.0), ('Right', 1, 0.0, R_BACKZ)):
        sw = np.array([swing_map(float(R5.fARM((f / N + du) % 1)) + ch[f][1]) - ch[f][1] for f in range(N)])
        b = (np.maximum(-sw, 0) / 85.0) ** FLARE_P
        b = sum(k * np.roll(b, i - len(FLARE_SMOOTH) // 2) for i, k in enumerate(FLARE_SMOOTH))    # cyclic over the 36 frames
        for f, P in enumerate(fr):
            T, RT = P['Torso']
            P[side + ' Arm'] = arm(T, RT, ch[f][0], ch[f][1], sw[f], s, bz, ARM_FLARE, ARM_OUT, b[f])
    for P in fr:
        hc, hR = P['Head']; P['Head'] = (hc + P['Torso'][1] @ np.array([0, 0, -HEAD_FWD]), hR)
    foot_lock(fr)
    swing_clear(fr)
    spread(fr)
    return fr + [dict(fr[0])]                                 # Roblox loops repeat the first pose as the last


G.BUILDERS[NAME] = build
CLIPS[NAME] = ([(f, None, None) for f in (0, 2, 6, 11, 15, 20, 24, 29, 33, N)], None)
LH[NAME] = []; REF[NAME] = 'Idle To Sprint'; LOOPS.add(NAME)
G.SOLE.add(NAME)              # registry only: run v5's legs never tilt sideways (sole tilt 0)
G.WEAPON_FN[NAME] = G.back_mount([(0, N)])
NOTES[NAME] = ('run v5 + sword on the back. U25 graph: GS_Sprint_Sheathed_vs_run5.png. Idle To Sprint = context only (one-shot; only ref f35-48 = our f13-26 '
               'is a stride; RMS meaningless)\nBlade: both arms back -18 (v5 -45, Run2 -19.5), 33 out (v5 20, Run3 27-30): the right matches the forced '
               'left; R back detach x0.35 (handle); head 0.16 fwd (crossguard)\nGates: planted leg slides on its socket (contact 15 studs/s back, 0 '
               'sideways); swing leg <= 0.39 lower under the hip (frames + in-betweens, foot path as smooth as v5); trailing leg <= 0.05 out')
ANCHORS[NAME] = [(35, 13), (42, 20), (48, 26)]            # ref left foot leaves f35 / right lands f42 = ours f13 / f20


if __name__ == '__main__':
    # self-check: arm() rebuilds run v5's arms; the swing map is monotonic and ends on ARM_BACK; seam exact; planted
    # contact moves back at SPEED and not sideways; legs out of the torso (frames and in-betweens) and apart; the whole sword
    # (crossguard included: 'Greatsword' geometry on the back weld) clear of the arms and body; swing feet and hands move as
    # smoothly as run v5's
    import critic_tools as ct
    import gs_review as RV
    fr5 = R5.chain_frames()
    for f in (0, 7, 20):
        u = f / N; yaw, pitch = R5.channels(u)[:2]; T, RT = fr5[f]['Torso']
        for side, s, du in (('Right', 1, 0.0), ('Left', -1, 0.5)):
            c, R = arm(T, RT, yaw, pitch, float(R5.fARM((u + du) % 1)), s)
            assert np.allclose(c, fr5[f][side + ' Arm'][0]) and np.allclose(R, fr5[f][side + ' Arm'][1]), (f, side)
    xs = np.linspace(ST_MIN, 130, 400); ys = [swing_map(x) for x in xs]
    assert np.all(np.diff(ys) > 0) and abs(ys[0] - ARM_BACK) < 1e-6
    fr = G.frames(NAME)
    assert all(np.allclose(fr[0][p][0], fr[N][p][0]) and np.allclose(fr[0][p][1], fr[N][p][1]) for p in fr[0]), 'seam'
    for leg in LEGS:
        v = np.array([((fr[f + 1][leg][1] @ contact(fr[f], leg) + fr[f + 1][leg][0]) - (fr[f][leg][1] @ contact(fr[f], leg) + fr[f][leg][0])) * FPS
                      for f in range(N) if contact(fr[f], leg) is not None and contact(fr[f + 1], leg) is not None])
        assert np.allclose(v[:, 2], SPEED, atol=0.05) and np.allclose(v[:, 0], 0, atol=0.05), (leg, np.round(v, 2))
    cl = ct.clipping(fr)
    assert max(cl[k][0] for k in LEGS) <= 0.15 and cl['legs_crossing'] <= 0.05, cl
    seg = max(leg_depth(fr, leg, np.zeros(N), UB).max() for leg in LEGS)
    assert seg <= SEG_MAX + 1e-3, seg                                              # leg tops between frames too
    wa, sb = RV.weapon_in_arms(fr, 'Greatsword'), RV.sheath_in_body(fr, 'Greatsword')
    assert wa[0] <= 0.05 and sb[0] <= 0.05, (wa, sb)

    def acc(F, part, local):
        """max path acceleration of the part's bottom end (foot / hand), torso-relative (local: in torso axes)"""
        p = np.array([(F[f]['Torso'][1].T if local else np.eye(3)) @ (F[f][part][0] - F[f][part][1][:, 1] - F[f]['Torso'][0]) for f in range(N)])
        return np.linalg.norm(np.roll(p, -1, 0) - 2 * p + np.roll(p, 1, 0), axis=1).max()
    for leg in LEGS:
        assert acc(fr, leg, False) <= acc(fr5, leg, False) + 1e-3, leg                # swing foot as smooth as run v5's
    for a in ('Left Arm', 'Right Arm'):
        assert acc(fr, a, True) <= 1.05 * acc(fr5, a, True), a                         # no flare hitch (unsmoothed: x1.5)
    print('ok: arm() == run v5; swing %.1f -> %.1f; seam exact; planted contact %.0f studs/s back, 0 sideways; clipping %s, '
          'between frames %.3f; foot / hand paths as smooth as run v5; whole sword in arms %s, in body %s' % (ST_MIN, ARM_BACK, SPEED, cl, seg, wa, sb))
