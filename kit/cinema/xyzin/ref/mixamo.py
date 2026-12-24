"""Mixamo reference clips (<work>/mixamo_ref/<clip>.json: your own Mixamo FBX files sampled in Blender at 60 fps; see the docstring below for the layout).

REFERENCE ONLY (U26): look at them to block R6 poses by eye, and measure them for timing and numbers. Never drive the R6 rig
from these joints.

Axes: Roblox (x right, y up, z back; the character faces -z). Blender z-up (faces -y, right at -x) -> (x, y, z) = (-xb, zb, yb).
Scale: R6 legs are 2 studs, a Mixamo leg ~0.9 m, so lengths that come from the legs (travel, stride, hip drop) use K_LEG;
R6 arms are 2 studs vs ~0.55 m, so hand reach uses K_ARM. Both are approximate (R6 proportions differ from a human).

    import mixamo as mx
    r = mx.load('Great Sword Idle')     # dict: name, n, fps, P (n, 27, 3) metres in Roblox axes, ix {joint: k}
    ch = mx.channels(r)                 # per-frame measures (see channels())
    mx.sheet(r, [0, 20, 40], 'out.png') # 3/4 + side + top stick figures with hand paths
"""
import glob
import json
import os
import sys

import numpy as np

sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import paths  # noqa: E402  (toolkit/paths.py: MIXAMO_REF env var, else the repo's mixamo_ref/, else the staged layout)
DIR = paths.MIXAMO_REF
K_LEG = 2.0 / 0.90
K_ARM = 2.0 / 0.55
SEG = [("Hips", "Spine"), ("Spine", "Spine1"), ("Spine1", "Spine2"), ("Spine2", "Neck"), ("Neck", "Head"), ("Head", "HeadTop_End"),
       ("Spine2", "LeftShoulder"), ("LeftShoulder", "LeftArm"), ("LeftArm", "LeftForeArm"), ("LeftForeArm", "LeftHand"), ("LeftHand", "LeftHandMiddle1"),
       ("Spine2", "RightShoulder"), ("RightShoulder", "RightArm"), ("RightArm", "RightForeArm"), ("RightForeArm", "RightHand"), ("RightHand", "RightHandMiddle1"),
       ("Hips", "LeftUpLeg"), ("LeftUpLeg", "LeftLeg"), ("LeftLeg", "LeftFoot"), ("LeftFoot", "LeftToeBase"), ("LeftToeBase", "LeftToe_End"),
       ("Hips", "RightUpLeg"), ("RightUpLeg", "RightLeg"), ("RightLeg", "RightFoot"), ("RightFoot", "RightToeBase"), ("RightToeBase", "RightToe_End")]


def names():
    return sorted(os.path.splitext(os.path.basename(f))[0] for f in glob.glob(os.path.join(DIR, '*.json')))


B2R = np.array([[-1.0, 0, 0], [0, 0, 1], [0, 1, 0]])    # Blender world -> Roblox axes (a proper rotation)


def load(name):
    """P = joint positions; Q = {joint: (n, 3, 3)} bone orientations in Roblox axes (columns = the bone's local axes; a hand
    bone's local +y runs wrist -> middle knuckle) for the joints sampled with rotations (hips, chest, head, forearms, hands)"""
    d = json.load(open(os.path.join(DIR, name + '.json')))
    n = len(d['pos']); J = d['joints']
    B = np.array(d['pos'], float).reshape(n, len(J), 3)
    P = np.stack([-B[..., 0], B[..., 2], B[..., 1]], axis=-1)
    Q = {}
    if d.get('rot') and d['rot'][0]:
        from scipy.spatial.transform import Rotation as _R
        rj = d['rot_joints']; q = np.array(d['rot'], float).reshape(n, len(rj), 4)
        for k, j in enumerate(rj):
            Q[j] = np.einsum('ij,njk->nik', B2R, _R.from_quat(q[:, k][:, [1, 2, 3, 0]]).as_matrix())
    return {'name': name, 'n': n, 'fps': d['scene_fps'], 'P': P, 'Q': Q, 'ix': {j: k for k, j in enumerate(J)}, 'joints': J}


def _unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def chest_frame(r):
    """per-frame chest axes (right, up, forward) from the joints: up = Spine -> Neck, right = LeftArm -> RightArm"""
    P, ix = r['P'], r['ix']
    up = _unit(P[:, ix['Neck']] - P[:, ix['Spine']])
    right = P[:, ix['RightArm']] - P[:, ix['LeftArm']]
    right = _unit(right - up * np.sum(right * up, axis=1, keepdims=True))
    fwd = np.cross(up, right)
    return right, up, fwd


def hips_frame(r):
    P, ix = r['P'], r['ix']
    up = np.tile([0.0, 1.0, 0.0], (r['n'], 1))
    right = P[:, ix['RightUpLeg']] - P[:, ix['LeftUpLeg']]; right[:, 1] = 0; right = _unit(right)
    return right, up, np.cross(up, right)


def angles(right, up, fwd):
    """m1 torso convention: yaw (+ = turned to its left... sign as m1: Ry(yaw) applied to forward -z), pitch + = top forward,
    roll + = top to the character's left. Degrees, yaw unwrapped."""
    yaw = np.degrees(np.unwrap(np.arctan2(-fwd[:, 0], -fwd[:, 2])))
    a = np.radians(yaw)
    fh = np.stack([-np.sin(a), np.zeros_like(a), -np.cos(a)], 1)
    rh = np.stack([np.cos(a), np.zeros_like(a), -np.sin(a)], 1)
    pitch = np.degrees(np.arctan2(np.sum(up * fh, 1), up[:, 1]))
    roll = np.degrees(np.arctan2(-np.sum(up * rh, 1), up[:, 1]))
    return yaw, pitch, roll


def channels(r):
    """per-frame measures: t (s); travel x/z (studs, legs scale, from frame 0); hip_y (studs above its frame-0 height);
    chest yaw/pitch/roll and hips yaw (deg); hands in chest space (studs, arm scale, from the shoulder); hand speed vs hips
    (studs/s, arm scale); foot heights (studs) and planted flags."""
    P, ix, n, fps = r['P'], r['ix'], r['n'], r['fps']
    hips = P[:, ix['Hips']]
    out = {'t': np.arange(n) / fps}
    out['travel_x'] = (hips[:, 0] - hips[0, 0]) * K_LEG
    out['travel_z'] = (hips[:, 2] - hips[0, 2]) * K_LEG
    out['hip_y'] = (hips[:, 1] - hips[0, 1]) * K_LEG
    R, U, F = chest_frame(r)
    out['yaw'], out['pitch'], out['roll'] = angles(R, U, F)
    hr, hu, hf = hips_frame(r)
    out['hips_yaw'] = angles(hr, hu, hf)[0]
    for side in ('Left', 'Right'):
        sh = P[:, ix[side + 'Arm']]; hand = P[:, ix[side + 'Hand']]
        v = hand - sh
        out[side[0] + 'hand'] = np.stack([np.sum(v * R, 1), np.sum(v * U, 1), -np.sum(v * F, 1)], 1) * K_ARM   # x right, y up, z back
        rel = hand - hips
        sp = np.linalg.norm(np.diff(rel, axis=0), axis=1) * fps * K_ARM
        out[side[0] + 'hand_speed'] = np.r_[sp[:1], sp]
        foot = np.minimum(P[:, ix[side + 'Foot'], 1], P[:, ix[side + 'ToeBase'], 1])
        fv = np.linalg.norm(np.diff(P[:, ix[side + 'ToeBase']], axis=0), axis=1) * fps
        fv = np.r_[fv[:1], fv]
        out[side[0] + 'foot_y'] = foot * K_LEG
        out[side[0] + 'planted'] = (foot < 0.06) & (fv < 0.6)
    return out


def beats(r, ch=None, min_gap=6):
    """candidate key frames: pose holds (local minima of whole-body speed vs hips) and strikes (hand-speed peaks), plus the ends"""
    ch = ch or channels(r)
    P = r['P'] - r['P'][:, [r['ix']['Hips']]]
    sp = np.r_[0, np.linalg.norm(np.diff(P, axis=0), axis=2).mean(axis=1)] * r['fps']
    sp = np.convolve(sp, np.ones(5) / 5, mode='same')
    hs = np.maximum(ch['Lhand_speed'], ch['Rhand_speed'])
    hs = np.convolve(hs, np.ones(3) / 3, mode='same')
    holds = [i for i in range(2, r['n'] - 2) if sp[i] <= sp[i - 2:i + 3].min() and sp[i] < np.percentile(sp, 40)]
    peaks = [i for i in range(2, r['n'] - 2) if hs[i] >= hs[max(0, i - 3):i + 4].max() and hs[i] > np.percentile(hs, 75)]
    def thin(xs):
        out = []
        for x in xs:
            if not out or x - out[-1] >= min_gap: out.append(x)
        return out
    return {'holds': thin(holds), 'strikes': thin(peaks), 'speed': sp, 'hand_speed': hs}


# ------------------------------------------------------------------ drawing
def _view(az, el):
    a, e = np.radians(az), np.radians(el)
    Ry = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    Rx = np.array([[1, 0, 0], [0, np.cos(e), -np.sin(e)], [0, np.sin(e), np.cos(e)]])
    return Rx @ Ry


VIEWS = {'3/4': (35, 12), 'side': (90, 5), 'front': (0, 5), 'top': (0, 89)}


def draw(ax, r, f, view, trail=None, alpha=1.0, centre=None, sword=None):
    """stick figure of frame f (left limbs teal, right amber) in an orthographic view; trail = (a, b) frame range of hand paths.
    centre = the point the view is centred on; sword = (grip point, direction, length) to draw a weapon line."""
    P, ix = r['P'], r['ix']
    M = _view(*VIEWS[view])
    c = centre if centre is not None else np.array([P[f, ix['Hips'], 0], 0.9, P[f, ix['Hips'], 2]])
    proj = lambda X: ((np.asarray(X) - c) @ M.T)[..., :2]
    if trail is not None:
        a, b = trail
        for side, col in (('Left', '#2c8a98'), ('Right', '#c27a1f')):
            xy = proj(P[a:b + 1, ix[side + 'Hand']])
            ax.plot(xy[:, 0], xy[:, 1], color=col, lw=0.8, alpha=0.45)
    g = proj(np.array([[x, 0, z] for x in np.linspace(-1.5, 1.5, 7) for z in (-1.5, 1.5)]) + [c[0], 0, c[2]])
    for i in range(0, len(g), 2):
        ax.plot(g[i:i + 2, 0], g[i:i + 2, 1], color='#ccd2db', lw=0.5, zorder=0)
    for a_, b_ in SEG:
        col = '#2c8a98' if a_.startswith('Left') or b_.startswith('Left') else '#c27a1f' if a_.startswith('Right') or b_.startswith('Right') else '#39404d'
        xy = proj(P[f, [ix[a_], ix[b_]]])
        ax.plot(xy[:, 0], xy[:, 1], color=col, lw=2.2, alpha=alpha, solid_capstyle='round')
    h = proj(P[f, ix['Head']] * 0.5 + P[f, ix['HeadTop_End']] * 0.5)
    ax.plot([h[0]], [h[1]], 'o', ms=8, color='#39404d', alpha=alpha)
    if sword is not None:
        G, d, L = sword
        xy = proj(np.array([G - d * 0.15, G + d * L]))
        ax.plot(xy[:, 0], xy[:, 1], color='#7a2fb3', lw=1.6, alpha=alpha)
    ax.set_aspect('equal'); ax.set_xlim(-1.3, 1.3); ax.set_ylim(-1.15, 1.25); ax.axis('off')


def sheet(r, frames, path, views=('3/4', 'side', 'top'), title=None, trail=True, sword_fn=None):
    """contact sheet: one column per frame, one row per view; hand paths over the whole clip in faint colour"""
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    nC, nR = len(frames), len(views)
    fig, axs = plt.subplots(nR, nC, figsize=(1.9 * nC, 2.0 * nR), squeeze=False)
    tr = (0, r['n'] - 1) if trail else None
    for j, f in enumerate(frames):
        cen = np.array([r['P'][f, r['ix']['Hips'], 0], 0.9, r['P'][f, r['ix']['Hips'], 2]])
        for i, v in enumerate(views):
            draw(axs[i, j], r, f, v, trail=tr, centre=cen, sword=sword_fn(r, f) if sword_fn else None)
            if i == 0:
                axs[i, j].set_title(f"f{f}  {f / r['fps']:.2f}s", fontsize=8)
        axs[0, 0].text(-1.3, 1.25, '', fontsize=7)
    for i, v in enumerate(views):
        axs[i, 0].text(-1.28, -1.1, v, fontsize=7, color='#5b6372')
    fig.suptitle(title or r['name'], fontsize=10)
    fig.tight_layout()
    fig.savefig(path, dpi=110)
    plt.close(fig)
    return path


def sword_from_hands(r, f, length=1.35):
    """greatsword line for the sheets: two-handed when both hands are within 0.25 m (blade from the lower hand through the upper
    hand's side... the line through both hands), else none"""
    P, ix = r['P'], r['ix']
    L, R = P[f, ix['LeftHand']], P[f, ix['RightHand']]
    if np.linalg.norm(L - R) > 0.25:
        return None
    mR, mL = P[f, ix['RightHandMiddle1']], P[f, ix['LeftHandMiddle1']]
    d = _unit((R - L) if np.linalg.norm(R - L) > 0.04 else (mR - R))
    return (R, d, length)


# ------------------------------------------------------------------ the sword in the reference (Mixamo has no weapon mesh)
BLADE_IN_HAND = np.array([0.79, 0.161, -0.591]) / np.linalg.norm([0.79, 0.161, -0.591])   # greatsword set mean (13 clips, 1242 f)


def blade_dir(r, side='Right', local=None):
    """per-frame blade direction (unit, Roblox axes) from the hand's orientation: the blade's direction in the hand's frame
    is calibrated on the clip's own two-handed frames (blade = right hand - left hand when they are < 0.25 m apart; it holds
    within ~1 deg on the idles) and carried through the one-handed frames. Returns (dirs, local, spread_deg); spread = how
    well one fixed grip explains the two-handed frames (median deg)."""
    P, ix, Rh = r['P'], r['ix'], r['Q'][side + 'Hand']
    if local is None:
        RH, LH = P[:, ix['RightHand']], P[:, ix['LeftHand']]
        sep = np.linalg.norm(RH - LH, axis=1); two = sep < 0.25
        if two.sum() >= 10:
            loc = np.einsum('nji,nj->ni', Rh[two], _unit(RH - LH)[two])
            local = _unit(loc.mean(0)); spread = float(np.median(np.degrees(np.arccos(np.clip(loc @ local, -1, 1)))))
        else:
            local, spread = BLADE_IN_HAND, float('nan')
    else:
        spread = float('nan')
    return np.einsum('nij,j->ni', Rh, local), local, spread


def elev_az(d):
    """(elevation above horizontal, azimuth from world forward, + = toward the character's left), degrees"""
    d = np.asarray(d, float)
    return np.degrees(np.arcsin(np.clip(d[..., 1], -1, 1))), np.degrees(np.arctan2(-d[..., 0], -d[..., 2]))


def arm_angles(r, side='Right'):
    """shoulder -> hand direction in chest space as the R6 arm's (swing, inward) that points the same way (m1: swing from
    hanging, + = forward; inward + = toward the centre line). Use it to inform a blocked arm, never to drive it (U26)."""
    P, ix = r['P'], r['ix']
    Rr, U, F = chest_frame(r)
    v = _unit(P[:, ix[side + 'Hand']] - P[:, ix[side + 'Arm']])
    x, y, z = np.sum(v * Rr, 1), np.sum(v * U, 1), -np.sum(v * F, 1)
    s = 1.0 if side == 'Right' else -1.0
    inw = np.degrees(np.arcsin(np.clip(-s * x, -1, 1)))
    sw = np.degrees(np.arctan2(-z, -y))
    return sw, inw


def sword_from_hand(r, f, length=1.35):
    """greatsword line from the right hand's orientation (works one-handed too); see blade_dir"""
    if 'RightHand' not in r.get('Q', {}):
        return sword_from_hands(r, f, length)
    if '_blade' not in r:
        r['_blade'] = blade_dir(r)[0]
    return (r['P'][f, r['ix']['RightHand']], r['_blade'][f], length)
