"""Per clip: torso tilt from vertical (mean / max over the clip) and planted-foot soles (flat % of planted frames).
    cd toolkit && python3 critic/rules_audit.py [clip ...]       (U32 torso tilt, U30/U33 soles)"""
import sys
sys.path[:0] = ['gen', 'ref', 'critic']
import numpy as np, gsword as G
import gs_persona_laidback, gs_persona_arrogant, gs_persona_disciplined, gs_loco, gs_run, gs_sheath, gs_turns, gs_slash, gs_aerial, gs_death  # noqa
import move_set as M
CORN = np.array([[sx * 0.5, -1.0, sz * 0.5] for sx in (-1, 1) for sz in (-1, 1)])
GS = ['GS_Idle', 'GS_2hand_Idle', 'GS_Idle2', 'GS_Run', 'GS_RunBack', 'GS_StrafeRight', 'GS_Draw', 'GS_Sheath', 'GS_Turn180',
      'GS_RiseFromCrouch', 'GS_Slash', 'GS_HighSpinAttack', 'GS_JumpAttack', 'GS_Death']
PER = ['GS_Idle_LaidBack', 'GS_Idle_Arrogant', 'GS_Idle_Disciplined', 'GS_Sheathed_LaidBack', 'GS_Sheathed_Arrogant', 'GS_Sheathed_Disciplined']
def feet(fr, loop):
    out = []
    for leg in ('Left Leg', 'Right Leg'):
        n = flat = heel = toe = side = 0; slide = 0.0; prev = None
        for P in fr:
            c, R = P[leg]; W = CORN @ R.T + c; low = W[:, 1].min()
            if low > 0.03: prev = None; continue
            n += 1
            tilt = abs(np.degrees(np.arcsin(np.clip(R[1, 0], -1, 1)))); pit = np.degrees(np.arcsin(np.clip(R[1, 2], -1, 1)))
            if tilt > 3: side += 1
            elif abs(pit) <= 3: flat += 1
            elif pit > 0: toe += 1
            else: heel += 1
            pt = W[W[:, 1] <= low + 0.03].mean(0)
            if prev is not None and not loop: slide += float(np.hypot(*(pt - prev)[[0, 2]]))
            prev = pt
        out.append((n, flat, heel, toe, side, slide))
    return out
if __name__ == '__main__':
    for nm in (sys.argv[1:] or GS + PER + M.ORDER):
        fr = G.frames(nm); loop = nm in G.LOOPS
        tilt = np.array([np.degrees(np.arccos(np.clip(P['Torso'][1][1, 1], -1, 1))) for P in fr])
        f = feet(fr, loop)
        s = ' | '.join(f"{l}: on {n:3d} flat {100 * fl / max(n, 1):3.0f}% heel {h:3d} toe {t:3d} side {sd:3d}" for l, (n, fl, h, t, sd, _) in zip('LR', f))
        print(f"{nm:28s} {len(fr):4d}f tilt mean {tilt.mean():5.1f} max {tilt.max():5.1f} | {s}", flush=True)
