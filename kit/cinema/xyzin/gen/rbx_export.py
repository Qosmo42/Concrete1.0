"""Generator frames -> Roblox without Blender (2026-10-07, cloud sessions): the R6 Motor6D transforms per frame, written
as an .rbxanim (RBXMonkey's zlib JSON, same layout as blender/bake.py output) and as the compact clip JSON that
studio/import_clip.lua builds KeyframeSequences from.

    Transform = C0^-1 . Part0^-1 . Part1 . C1        (R6 joints as dumped from Studio, studio_dump/rigs2.json)

The HumanoidRootPart sits at (0, 3, 0) facing -z (in-place clips; moves that travel would pass their root curve).

    python gen/rbx_export.py <module> <outdir> Clip1,Clip2 [--markers]     # -> <outdir>/<Clip>.rbxanim + clips.json
"""
import json, sys, zlib, importlib, os
import numpy as np
from scipy.spatial.transform import Rotation as Rot


def _cf(x, y, z, *r):
    M = np.eye(4); M[:3, :3] = np.array(r, float).reshape(3, 3); M[:3, 3] = [x, y, z]; return M


ROT_R = (0, 0, 1, 0, 1, 0, -1, 0, 0)
ROT_L = (0, 0, -1, 0, 1, 0, 1, 0, 0)
ROT_N = (-1, 0, 0, 0, 0, 1, 0, 1, 0)
JOINTS = {   # part1: (part0, C0, C1)
    'Torso': ('HumanoidRootPart', _cf(0, 0, 0, *ROT_N), _cf(0, 0, 0, *ROT_N)),
    'Head': ('Torso', _cf(0, 1, 0, *ROT_N), _cf(0, -0.5, 0, *ROT_N)),
    'Right Arm': ('Torso', _cf(1, 0.5, 0, *ROT_R), _cf(-0.5, 0.5, 0, *ROT_R)),
    'Left Arm': ('Torso', _cf(-1, 0.5, 0, *ROT_L), _cf(0.5, 0.5, 0, *ROT_L)),
    'Right Leg': ('Torso', _cf(1, -1, 0, *ROT_R), _cf(0.5, 1, 0, *ROT_R)),
    'Left Leg': ('Torso', _cf(-1, -1, 0, *ROT_L), _cf(-0.5, 1, 0, *ROT_L)),
}
PARTS = ['Torso', 'Head', 'Right Arm', 'Left Arm', 'Right Leg', 'Left Leg']
HRP_MONKEY = [0.0, -3.0, 3.0, 1.0, 0.0, 0.0, 0.0, 0.0, -1.0, 0.0, 1.0, 0.0]     # RBXMonkey's constant root entry (blender bakes)


def _world(P, part):
    c, R = P[part]; M = np.eye(4); M[:3, :3] = R; M[:3, 3] = c; return M


def transforms(P, root=None):
    """{part: 4x4 Motor6D transform} for one frame; root = HRP world 4x4 (default (0, 3, 0), facing -z)"""
    W = {'HumanoidRootPart': root if root is not None else _cf(0, 3, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1)}
    for p in PARTS: W[p] = _world(P, p)
    return {p: np.linalg.inv(C0) @ np.linalg.inv(W[p0]) @ W[p] @ C1 for p, (p0, C0, C1) in JOINTS.items()}


def fk(T, root=None):
    """inverse of transforms(): Motor6D transforms -> part world 4x4 (the check)"""
    W = {'HumanoidRootPart': root if root is not None else _cf(0, 3, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1)}
    for p in PARTS:
        p0, C0, C1 = JOINTS[p]; W[p] = W[p0] @ C0 @ T[p] @ np.linalg.inv(C1)
    return W


def _comps(M):
    return [float(x) for x in list(M[:3, 3]) + list(M[:3, :3].ravel())]


def rbxanim(frames, fps=60):
    kfs = []
    for i, P in enumerate(frames):
        T = transforms(P)
        kf = {'HumanoidRootPart': [HRP_MONKEY, 'Linear', 'Out']}
        for p in PARTS: kf[p] = [_comps(T[p]), 'Linear', 'Out']
        kfs.append({'t': i / fps, 'kf': kf})
    return {'t': (len(frames) - 1) / fps, 'kfs': kfs,
            'export_info': {'fps': float(fps), 'frame_start': 0, 'frame_end': len(frames) - 1, 'frame_step': 1, 'time_unit': 'seconds',
                            'source': 'toolkit/gen/rbx_export.py (generator frames, no Blender)'}}


def clip_json(frames, fps=60, loop=False, priority='Action', markers=None):
    """studio/import_clip.lua layout: keys [t, Torso, Head, RA, LA, RL, LL] each [x, y, z, qx, qy, qz, qw]; markers {name: frame}"""
    keys, prev = [], {}
    for i, P in enumerate(frames):
        T = transforms(P); row = [round(i / fps, 4)]
        for p in PARTS:
            q = Rot.from_matrix(T[p][:3, :3]).as_quat()
            if p in prev and q @ prev[p] < 0: q = -q
            prev[p] = q
            row.append([round(float(x), 4) for x in list(T[p][:3, 3]) + list(q)])
        keys.append(row)
    out = {'loop': loop, 'priority': priority, 'keys': keys}
    if markers: out['markers'] = {k: round(f / fps, 4) for k, f in markers.items()}
    return out


def rbxmx(frames, name, fps=60, loop=False, priority='Action', markers=None):
    """the clip as a KeyframeSequence in Roblox XML (.rbxmx), for people without RBXMonkey: Studio Insert from File, then
    right-click > Save to Roblox for an animation id. Same layout as studio/import_direct.py: every frame a Linear keyframe,
    HRP pose (weight 0) -> Torso -> limbs; Pose.CFrame = the Motor6D transform; markers {name: frame} -> KeyframeMarkers"""
    pri = {'Idle': 0, 'Movement': 1, 'Action': 2, 'Action2': 3, 'Action3': 4, 'Action4': 5, 'Core': 1000}[priority]
    ref = iter(range(1, 10 ** 9))
    def cf(M):
        v = list(M[:3, 3]) + list(M[:3, :3].ravel())
        tags = ['X', 'Y', 'Z'] + [f'R{i}{j}' for i in range(3) for j in range(3)]
        return '<CoordinateFrame name="CFrame">' + ''.join(f'<{t}>{x:.6f}</{t}>' for t, x in zip(tags, v)) + '</CoordinateFrame>'
    def pose(nm, M, w, kids=''):
        return (f'<Item class="Pose" referent="RBX{next(ref)}"><Properties><string name="Name">{nm}</string>{cf(M)}'
                f'<token name="EasingDirection">0</token><token name="EasingStyle">0</token><float name="Weight">{w}</float>'
                f'</Properties>{kids}</Item>')
    at = {}
    for k, f in (markers or {}).items(): at.setdefault(int(f), []).append(k)
    kfs = []
    for i, P in enumerate(frames):
        T = transforms(P)
        torso = pose('Torso', T['Torso'], 1, ''.join(pose(p, T[p], 1) for p in PARTS[1:]))
        mk = ''.join(f'<Item class="KeyframeMarker" referent="RBX{next(ref)}"><Properties><string name="Name">{k}</string>'
                     f'<string name="Value"></string></Properties></Item>' for k in at.get(i, []))
        kfs.append(f'<Item class="Keyframe" referent="RBX{next(ref)}"><Properties><string name="Name">Keyframe</string>'
                   f'<float name="Time">{i / fps:.6f}</float></Properties>{pose("HumanoidRootPart", np.eye(4), 0, torso)}{mk}</Item>')
    return ('<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
            'xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4"><External>null</External><External>nil</External>'
            f'<Item class="KeyframeSequence" referent="RBX0"><Properties><string name="Name">{name}</string>'
            f'<bool name="Loop">{"true" if loop else "false"}</bool><token name="Priority">{pri}</token></Properties>'
            + ''.join(kfs) + '</Item></roblox>')


def check(frames):
    """max position / rotation error of fk(transforms(P)) vs P over the clip"""
    ep = er = 0.0
    for P in frames:
        W = fk(transforms(P))
        for p in PARTS:
            c, R = P[p]; ep = max(ep, float(np.abs(W[p][:3, 3] - c).max())); er = max(er, float(np.abs(W[p][:3, :3] - R).max()))
    return ep, er


def write(mod, outdir, names, markers=True):
    import gsword as G
    os.makedirs(outdir, exist_ok=True); data = {}
    for nm in names:
        fr = G.frames(nm)
        ep, er = check(fr); assert ep < 1e-6 and er < 1e-6, (nm, ep, er)
        open(os.path.join(outdir, nm + '.rbxanim'), 'wb').write(zlib.compress(json.dumps(rbxanim(fr)).encode()))
        data[nm] = clip_json(fr, loop=nm in getattr(mod, 'LOOPS', ()), markers=getattr(mod, 'MARKERS', {}).get(nm) if markers else None)
    json.dump(data, open(os.path.join(outdir, 'clips.json'), 'w'), separators=(',', ':'))
    return {n: len(v['keys']) for n, v in data.items()}


if __name__ == '__main__':
    mod = importlib.import_module(sys.argv[1])
    print(write(mod, sys.argv[2], sys.argv[3].split(',')))
