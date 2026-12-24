"""The greatsword set (R6 counterparts of the user's Mixamo greatsword clips): every clip module, root motion for the moves
that travel, and the exports for Blender (rig keys, weapon preview tracks) and Roblox (travel curves for TravelMoves.lua).

    python gen/gs_set.py <out_dir> [--suffix _v1]

Root motion (U24, "a dash MOVES"): moves that travel are authored in world space; for the game they are exported root-
relative (torso near the HumanoidRootPart) with a root curve the travel function plays back. The root follows the torso's
ground path, smoothed (sigma 8 f) and pinned to the exact start/end, so a clip that ends in the guard ends on the guard
relative to the root and the idle continues seamlessly. Only the 180 turn turns the root; full spins (slash -360, high spin
+360, jump +720) stay in the clip (the root keeps facing forward, the end pose is the guard again). Small offsets (draw,
sheath, death) stay in the clip.
"""
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; see m1.FLAG_NAMES)
import json
import os
import sys

import numpy as np
from scipy.ndimage import gaussian_filter1d

import m1
import gsword as G
import gs_run, gs_loco, gs_sheath, gs_turns, gs_slash, gs_aerial, gs_death   # noqa: F401  (each registers its clips)
import slam2 as S

ORDER = ['GS_Idle', 'GS_2hand_Idle', 'GS_Idle2', 'GS_Run', 'GS_RunBack', 'GS_StrafeRight', 'GS_Draw', 'GS_Sheath', 'GS_Turn180',
         'GS_RiseFromCrouch', 'GS_Slash', 'GS_HighSpinAttack', 'GS_JumpAttack', 'GS_Death']
ROOT = {'GS_Turn180': True, 'GS_RiseFromCrouch': False, 'GS_Slash': False, 'GS_HighSpinAttack': False, 'GS_JumpAttack': False}  # value = root turns
GUARD_YAW = G.GUARD['T'][0]
SIGMA = 8.0


def _pinned(v, sigma=SIGMA, moving=(False, False)):
    """smooth a per-frame curve, then bend it linearly so the first and last values are exact. moving = (start, end): an end
    where the clip is already travelling (a sprint start's last frame) is padded with its mean velocity over the last 6
    frames instead of held, so the smoothed root keeps the speed there (held: 15 studs/s -> ~8 at the hand-off)"""
    v = np.asarray(v, float); n = len(v); p = int(4 * sigma + 1); w = min(6, n - 1)
    a = v[0] - (v[w] - v[0]) / w * np.arange(p, 0, -1) if moving[0] else np.full(p, v[0])
    b = v[-1] + (v[-1] - v[-1 - w]) / w * np.arange(1, p + 1) if moving[1] else np.full(p, v[-1])
    s = gaussian_filter1d(np.r_[a, v, b], sigma, mode='nearest')[p:p + n]
    u = np.arange(n) / max(n - 1, 1)
    return s + (v[0] - s[0]) * (1 - u) + (v[-1] - s[-1]) * u


def root_curve(name, fr, turns=None, offsets=None, moving=(False, False)):
    """world root per frame: (x, z, yaw deg). Yaw only for clips that end turned (the 180 turn). turns: None = ROOT[name].
    offsets = (o_start, o_end): where the torso stands off the HumanoidRootPart (x, z in the character's own frame) at the first
    and last frame. None = (0, 0): the torso over the root (the greatsword set's guard). Persona stances hold the torso up to
    0.26 off the root: pass their stance offset so the root-relative clip starts and ends exactly on the stance. moving: see
    _pinned (x and z only)."""
    T = np.array([P['Torso'][0] for P in fr])
    if (ROOT.get(name) if turns is None else turns):
        R = np.array([P['Torso'][1] for P in fr])
        yaw = np.degrees(np.unwrap(np.arctan2(R[:, 0, 2], R[:, 2, 2]))) - GUARD_YAW       # m1 yaw: Ry(yaw) -> R[0,2] = sin, R[2,2] = cos
        yaw = _pinned(yaw - yaw[0])
    else:
        yaw = np.zeros(len(fr))
    n = len(fr); u = np.arange(n) / max(n - 1, 1); u = u * u * (3 - 2 * u)
    o0, o1 = (np.zeros(2), np.zeros(2)) if offsets is None else (np.asarray(offsets[0], float), np.asarray(offsets[1], float))
    off = np.array([m1.Ry(yaw[i]) @ np.array([o[0], 0.0, o[1]]) for i, o in enumerate((1 - u)[:, None] * o0 + u[:, None] * o1)])
    x, z = _pinned(T[:, 0] - off[:, 0], moving=moving), _pinned(T[:, 2] - off[:, 2], moving=moving)
    return x, z, yaw


def to_root(fr, curve):
    """root-relative copy of a clip: every part (and an overridden weapon) moved by the inverse root transform"""
    x, z, yaw = curve
    out = []
    for i, P in enumerate(fr):
        Ri = m1.Ry(-yaw[i]); t = np.array([x[i], 0.0, z[i]])
        Q = G.Pose({k: (Ri @ (c - t), Ri @ R) for k, (c, R) in P.items()})
        if P.weapon is not None:
            g, d, e = P.weapon; Q.weapon = (Ri @ (g - t), Ri @ d, Ri @ e)
        out.append(Q)
    return out


def clip(name, root=None, offsets=None):
    """(world frames, root-relative frames, root curve or None). root: {clip: root turns} (default ROOT: the greatsword set);
    offsets: {clip: (o_start, o_end)} torso-off-the-root at the ends (see root_curve; default none). A root value may also
    be a function fr -> (x, z, yaw) per frame: the module's own root curve, for moves the smoothed torso path doesn't fit
    (a run going in or out at full speed, a heading that isn't the torso's twist); offsets are then the module's job."""
    root = ROOT if root is None else root
    fr = G.frames(name)
    if name not in root: return fr, fr, None
    r = root[name]
    cur = tuple(np.asarray(c, float) for c in r(fr)) if callable(r) else root_curve(name, fr, r, (offsets or {}).get(name))
    return fr, to_root(fr, cur), cur


C4 = np.eye(4); C4[:3, :3] = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]])


def export(out_dir, suffix='', order=None, root=None, prefix='gs', lua='TravelCurves.lua', offsets=None):
    """rig keys, world copies of moves that travel, weapon tracks, meta and the Luau root curves. Defaults = the greatsword
    set; other sets pass their own order / root dict / file prefix (gen/move_set.py)."""
    import export_bl
    os.makedirs(out_dir, exist_ok=True)
    rig, world, weapons, curves, meta = {}, {}, {}, {}, {}
    for nm in (ORDER if order is None else order):
        wf, rf, cur = clip(nm, root, offsets)
        rig[nm + suffix] = export_bl.conv(rf)
        weapons[nm + suffix] = {'weapon': 'Greatsword', 'frames': [np.round(C4.T @ S.weapon_matrix(P, G.W), 5).tolist() for P in rf]}
        if cur is not None:
            world[nm + suffix + '_W'] = export_bl.conv(wf)
            weapons[nm + suffix + '_W'] = {'weapon': 'Greatsword', 'frames': [np.round(C4.T @ S.weapon_matrix(P, G.W), 5).tolist() for P in wf]}
            x, z, yaw = cur
            curves[nm] = {'fps': 60, 'x': np.round(x - x[0], 4).tolist(), 'z': np.round(z - z[0], 4).tolist(), 'yaw': np.round(yaw - yaw[0], 3).tolist()}
        meta[nm] = {'frames': len(wf), 'loop': nm in G.LOOPS, 'ref': G.REF[nm], 'root_motion': cur is not None,
                    'travel': [round(float(cur[0][-1] - cur[0][0]), 2), round(float(cur[1][-1] - cur[1][0]), 2), round(float(cur[2][-1]), 1)] if cur else None}
    json.dump(rig, open(os.path.join(out_dir, f'{prefix}_rig{suffix}.json'), 'w'), separators=(',', ':'))
    json.dump(world, open(os.path.join(out_dir, f'{prefix}_world{suffix}.json'), 'w'), separators=(',', ':'))
    json.dump(weapons, open(os.path.join(out_dir, f'{prefix}_weapons{suffix}.json'), 'w'), separators=(',', ':'))
    json.dump(meta, open(os.path.join(out_dir, f'{prefix}_meta{suffix}.json'), 'w'), indent=1)
    with open(os.path.join(out_dir, lua), 'w') as f:
        f.write('-- Root curves for the greatsword moves (generated by gen/gs_set.py). Per frame at 60 fps, relative to where the\n'
                '-- HumanoidRootPart was when the clip started, in the character\'s starting frame: x studs (+ right), z studs\n'
                '-- (+ back, forward is -z), yaw degrees (+ = turn left). Played back by TravelMoves.play.\n')
        f.write('return {\n')
        for nm, c in curves.items():
            f.write(f'\t{nm} = {{\n\t\tfps = 60,\n')
            for k in ('x', 'z', 'yaw'):
                f.write(f'\t\t{k} = {{' + ', '.join(f'{v:g}' for v in c[k]) + '},\n')
            f.write('\t},\n')
        f.write('}\n')
    return meta


if __name__ == '__main__':
    # self-check: root-relative clips end on the guard relative to the root; world = root curve applied to the root copy
    for nm in ROOT:
        wf, rf, cur = clip(nm)
        g = np.array(rf[-1]['Torso'][0]); assert abs(g[0]) < 1e-6 and abs(g[2]) < 1e-6, (nm, g)
        Rr = m1.Ry(cur[2][-1]); back = Rr @ rf[-1]['Torso'][0] + np.array([cur[0][-1], 0, cur[1][-1]])
        assert np.allclose(back, wf[-1]['Torso'][0], atol=1e-6), nm
    out = sys.argv[1] if len(sys.argv) > 1 else '../gs/export'
    meta = export(out, sys.argv[3] if len(sys.argv) > 3 and sys.argv[2] == '--suffix' else '')
    print(json.dumps(meta, indent=1))
