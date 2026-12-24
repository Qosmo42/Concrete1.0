"""Review tools for clips blocked from a Mixamo reference (gen/gsword.py and later sets): pose sheets next to the reference,
channel graphs against the reference on our time axis (U25), and the QA gates.

    python gs_review.py <module> <clip> <outdir> [ref_frame:our_frame ...]     (anchors map the ref's time onto ours)
"""
import json
import os
import sys

import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, '..', 'gen'), os.path.join(HERE, '..', 'ref'), HERE]
import critic_tools as ct
import mixamo as mx
import slam2 as S

VIEWS = {'3/4 front-right': (-145, 12), 'side (right)': (-90, 0), 'back (in game)': (0, 15)}


def ours_channels(fr):
    T = np.array([P['Torso'][0] for P in fr]); R = np.array([P['Torso'][1] for P in fr])
    yaw, pitch, roll = mx.angles(R[:, :, 0], R[:, :, 1], -R[:, :, 2])
    out = {'yaw': yaw, 'pitch': pitch, 'roll': roll, 'hip_y': T[:, 1] - T[0, 1], 'travel_x': T[:, 0] - T[0, 0], 'travel_z': T[:, 2] - T[0, 2]}
    for side, sx in (('R', 1.0), ('L', -1.0)):
        part = 'Right Arm' if side == 'R' else 'Left Arm'
        hand = np.array([ct.tip(P, part) for P in fr])
        sh = T + np.einsum('nij,j->ni', R, np.array([sx, 0.5, 0]))
        v = hand - sh
        out[side + 'hand'] = np.stack([np.sum(v * R[:, :, 0], 1), np.sum(v * R[:, :, 1], 1), np.sum(v * R[:, :, 2], 1)], 1)
    return out


def ref_on_ours(ref_ch, n_ref, n_ours, anchors=None, loop=False):
    """ref frame index for each of our frames: loops stretch ref length onto ours; actions use (ref_f, our_f) anchors"""
    t = np.arange(n_ours)
    if anchors and loop:
        # loops: unwrap the ref frames so they increase, extend one period both ways, wrap back (critic r1: an anchor list
        # that crosses the ref's seam played the reference backward). Both clips repeat frame 0 as the last frame.
        a = sorted(anchors, key=lambda x: x[1]); rf = [float(x[0]) for x in a]; of = [float(x[1]) for x in a]
        pr, po = n_ref - 1, n_ours - 1
        for i in range(1, len(rf)):
            while rf[i] <= rf[i - 1]: rf[i] += pr
        rf = [rf[-1] - pr] + rf + [rf[0] + pr]; of = [of[-1] - po] + of + [of[0] + po]
        return np.interp(t, of, rf) % pr
    if anchors:
        a = sorted(anchors, key=lambda x: x[1]); rf = [x[0] for x in a]; of = [x[1] for x in a]
        idx = np.interp(t, of, rf)
    else:
        idx = t * (n_ref - 1) / max(n_ours - 1, 1)
    return np.clip(idx, 0, n_ref - 1)


def sample(arr, idx):
    i0 = np.floor(idx).astype(int); i1 = np.minimum(i0 + 1, len(arr) - 1); u = (idx - i0)
    if arr.ndim == 1: return arr[i0] * (1 - u) + arr[i1] * u
    return arr[i0] * (1 - u)[:, None] + arr[i1] * u[:, None]


def graph(name, fr, ref, path, anchors=None, loop=False, note=''):
    oc = ours_channels(fr); rc = mx.channels(ref)
    idx = ref_on_ours(rc, ref['n'], len(fr), anchors, loop)
    panels = [('torso yaw (deg)', oc['yaw'], sample(rc['yaw'], idx)), ('torso pitch (deg, + forward)', oc['pitch'], sample(rc['pitch'], idx)),
              ('torso roll (deg)', oc['roll'], sample(rc['roll'], idx)),
              ('hip height (studs vs frame 0)', oc['hip_y'], sample(rc['hip_y'], idx)),
              ('right hand height vs shoulder (studs)', oc['Rhand'][:, 1], sample(rc['Rhand'][:, 1], idx)),
              ('travel forward (studs, + = forward)', -oc['travel_z'], -sample(rc['travel_z'], idx))]
    fig, axs = plt.subplots(2, 3, figsize=(15, 6.4))
    rms = {}
    for ax, (lab, a, b) in zip(axs.ravel(), panels):
        ax.plot(a, c='#1f5fbf', lw=2, label='ours (R6)'); ax.plot(b, c='#c27a1f', lw=1.6, ls='--', label='Mixamo ref (warped)')
        r = float(np.sqrt(np.mean((a - b) ** 2))); rms[lab] = round(r, 3)
        ax.set_title(f'{lab}   RMS {r:.2f}', fontsize=9); ax.grid(alpha=.3); ax.tick_params(labelsize=8)
        if anchors:
            for _, of in anchors: ax.axvline(of, c='gray', lw=0.6, ls=':')
    axs[0, 0].legend(fontsize=8)
    fig.suptitle(f'{name} vs "{ref["name"]}" (x = our frame, 60 fps)' + (f'\n{note}' if note else ''), fontsize=10)
    fig.tight_layout(); fig.savefig(path, dpi=80); plt.close(fig)
    return rms


def pose_sheet(name, fr, ref, keyframes, path, anchors=None, loop=False, weapon='Greatsword'):
    """top: our R6 poses at keyframes (3 views, sword drawn); bottom row: the reference mannequin at the matching ref frames"""
    idx = ref_on_ours(None, ref['n'], len(fr), anchors, loop)
    nV = len(VIEWS)
    fig, axs = plt.subplots(nV + 1, len(keyframes), figsize=(2.05 * len(keyframes), 2.45 * (nV + 1)), squeeze=False)
    for r, (vn, (az, el)) in enumerate(VIEWS.items()):
        V = ct.view_R(az, el)
        for c, f in enumerate(keyframes):
            ax = axs[r, c]; ax.set_aspect('equal'); ax.axis('off')
            cx, cz = fr[f]['Torso'][0][0], fr[f]['Torso'][0][2]
            off = np.array([cx, 0, cz])
            g = (np.array([[-4, 0, -4], [4, 0, -4], [4, 0, 4], [-4, 0, 4]]) + off) @ V.T
            o2 = off @ V.T
            ax.set_xlim(o2[0] - 4.5, o2[0] + 4.5); ax.set_ylim(-0.7, 7.2)
            ax.add_patch(Polygon(g[:, :2], fc='#eeeeee', ec='none'))
            ct.draw(ax, fr[f], V)
            try:
                import slam_sheet as SS
                SS.draw_weapon(ax, fr[f], weapon, V)
            except Exception:
                pass
            if r == 0: ax.set_title(f'f{f}', fontsize=9)
            if c == 0: ax.text(o2[0] - 4.4, 6.7, vn, fontsize=8)
    V = ct.view_R(*VIEWS['3/4 front-right'])
    K = 5.0 / 1.75                                       # mannequin scaled to R6 height for the side-by-side
    P, ix = ref['P'], ref['ix']
    for c, f in enumerate(keyframes):
        rf = int(round(idx[f])); ax = axs[nV, c]; ax.set_aspect('equal'); ax.axis('off')
        h = P[rf, ix['Hips']]; X = (P[rf] - np.array([h[0], 0, h[2]])) * K
        o2 = np.zeros(3) @ V.T
        ax.set_xlim(-4.5, 4.5); ax.set_ylim(-0.7, 7.2)
        g = np.array([[-4, 0, -4], [4, 0, -4], [4, 0, 4], [-4, 0, 4]]) @ V.T
        ax.add_patch(Polygon(g[:, :2], fc='#f3eee6', ec='none'))
        for a_, b_ in mx.SEG:
            col = '#2e7d4a' if 'Left' in a_ + b_ else '#a83a36' if 'Right' in a_ + b_ else '#39404d'
            xy = X[[ix[a_], ix[b_]]] @ V.T
            ax.plot(xy[:, 0], xy[:, 1], c=col, lw=2.4, solid_capstyle='round')
        hd = (X[ix['Head']] * 0.5 + X[ix['HeadTop_End']] * 0.5) @ V.T
        ax.plot([hd[0]], [hd[1]], 'o', ms=9, c='#39404d')
        sw = mx.sword_from_hand(ref, rf)
        if sw is not None:
            G, d, L = sw; G = (G - np.array([h[0], 0, h[2]])) * K
            xy = np.array([G - d * 0.4, G + d * L * K]) @ V.T
            ax.plot(xy[:, 0], xy[:, 1], c='#7a2fb3', lw=1.8)
        ax.set_title(f'ref f{rf} (same camera)', fontsize=8, color='#8a5a12')
    fig.suptitle(f'{name}: our R6 poses (top 3 rows) and the Mixamo reference at the matching time (bottom, 3/4 mannequin)', fontsize=10)
    fig.tight_layout(); fig.savefig(path, dpi=92); plt.close(fig)


def gates(name, fr, mod, impact=None):
    w = getattr(mod, 'W', 'Greatsword')
    m, sp, chs = ct.metrics(fr, impact)
    out = {k: m[k] for k in ('peak_deg_per_frame', 'jerk', 'planted_slide', 'lowest_corner') if k in m}
    out['clipping'] = ct.clipping(fr)
    out['weapon_in_body'] = round(max(S.weapon_in_body(P, w) for P in fr), 3)
    out['weapon_in_arms'] = weapon_in_arms(fr, w)
    out['sheath_in_body'] = sheath_in_body(fr, w)
    rep = {}; mod.frames(name, rep)
    if rep.get('left_detach'): out['left_detach_max'] = round(max(rep['left_detach']), 2)
    # critic r1: arms through the head / thighs were not measured. SAT penetration depth of the blocks (studs).
    H = {k: np.array(v) / 2 for k, v in ct.SIZE.items()}
    def pen(a, b):
        d = [ct._pen(P[a][0], P[a][1], H[a], P[b][0], P[b][1], H[b]) for P in fr]
        return round(float(max(d)), 2), int(np.argmax(d))
    out['arm_head'] = max(pen('Left Arm', 'Head'), pen('Right Arm', 'Head'))
    out['arm_leg'] = max(pen(x, y) for x in ('Left Arm', 'Right Arm') for y in ('Left Leg', 'Right Leg'))
    out['arm_torso_info'] = max(pen('Left Arm', 'Torso'), pen('Right Arm', 'Torso'))     # info: crossed two-hand holds touch the chest
    facing = None
    r = getattr(mod, 'ROOT', {}).get(name)
    if r:                                                    # a clip that turns: lean from the character's own facing, not the start camera
        import gs_set
        facing = (r(fr) if callable(r) else gs_set.root_curve(name, fr, True))[2]
    out['sole'] = sole(fr, facing)
    return out


def sword_local(w):
    """the whole sword in grip axes (t along d, e across, s out of the flat) + how many leading rows are handle. Greatsword from the
    W_Greatsword mesh (blender/sword_dims.json, x3.571): pommel r 0.15 (t -0.65..-0.11), handle r 0.09 (to 0.79), crossguard
    0.79-1.14 from the grip, +-0.75 -> +-0.71 wide, +-0.114 -> +-0.082 thick, then the blade box. Other weapons: haft r 0.08 +
    head box. The crossguard was unmodeled until the sheathed idles, where it is what reaches the head."""
    Wd = S.WEAPONS[w]; d0, d1, e0, e1, hs = Wd['head']
    cross = lambda t, r: [(t, 0, 0), (t, r, 0), (t, -r, 0), (t, 0, r), (t, 0, -r)]
    if w in ('Greatsword', 'GreatswordSet'):              # the set's sword is the same W_Greatsword mesh (only its grip differs)
        hand = [p for t in np.arange(-Wd['back'], -0.11, 0.05) for p in cross(t, 0.15)] + [p for t in np.arange(-0.11, 0.79, 0.05) for p in cross(t, 0.09)]
        rest = [(t, e * (0.75 - 0.04 * u), s * (0.114 - 0.032 * u)) for u, t in zip((0, 0.5, 1), (0.79, 0.965, 1.14))
                for e in np.linspace(-1, 1, 13) for s in (-1, 1)]
    else:
        hand = [p for t in np.arange(-Wd['back'], d0, 0.05) for p in cross(t, 0.08)]; rest = []
    rest += [(t, e, s) for t in np.append(np.arange(d0, d1, 0.1), d1) for e in np.linspace(e0, e1, 5) for s in (-hs, hs)]   # to the tip
    return np.array(hand + rest), len(hand)


def weapon_in_arms(fr, w):
    """[deepest point of the sword inside either arm (studs), frame] on frames where the sword is NOT in the hand (a back mount
    or another WEAPON_FN placement): an arm swinging back must not pass through the sheathed sword (handle, blade box,
    crossguard). In-hand frames are skipped (the grip sits inside the hand by design); so is the handle inside a hand (the
    arm's bottom 0.4: a hand on the hilt is contact). Gate <= 0.05."""
    H = np.array([0.5, 1.0, 0.5]); L, nh = sword_local(w); best, at = 0.0, None
    for i, P in enumerate(fr):
        if getattr(P, 'weapon', None) is None: continue
        G, d, e = S.grip_axes(P, w); pts = G + np.outer(L[:, 0], d) + np.outer(L[:, 1], e) + np.outer(L[:, 2], np.cross(d, e))
        for arm in ('Left Arm', 'Right Arm'):
            c, R = P[arm]; q = (pts - c) @ R; dep = (H - np.abs(q)).min(axis=1)
            dep[:nh][q[:nh, 1] < -0.6] = -1                     # handle in the hand
            if dep.max() > best: best, at = float(dep.max()), i
    return [round(best, 3), at]


def hand_to_handle(fr, w, frames=None, arm='Right Arm'):
    """[max over the given frames of the fist's distance to the handle (studs), frame] for grips on a sheathed or dropped sword
    (WEAPON_FN frames). Fist = 0.8 down the arm from its centre (just above the bottom face); handle = pommel (t -0.65) to the
    crossguard (t 0.79). A hand that holds the hilt reads <= ~0.15; use it on the frames the hand is meant to be on it."""
    Wd = S.WEAPONS[w]; worst = [0.0, None]
    for i, P in enumerate(fr):
        if frames is not None and i not in frames: continue
        if getattr(P, 'weapon', None) is None: continue
        G, d, e = S.grip_axes(P, w); c, R = P[arm]; fist = c + R @ np.array([0, -0.8, 0])
        t = float(np.clip((fist - G) @ d, -Wd['back'], 0.79)); dist = float(np.linalg.norm(fist - (G + d * t)))
        if dist > worst[0]: worst = [round(dist, 3), i]
    return worst


def sheath_in_body(fr, w):
    """[deepest point of the sheathed sword (handle, blade box, crossguard) inside the torso, head or legs (studs), frame, part]
    on back-mounted frames. The crossguard resting on the back reads 0; a chin-up head or a leg swung back hits it. Gate <= 0.05."""
    L, _ = sword_local(w); best = [0.0, None, None]
    for i, P in enumerate(fr):
        if getattr(P, 'weapon', None) is None: continue
        G, d, e = S.grip_axes(P, w); pts = G + np.outer(L[:, 0], d) + np.outer(L[:, 1], e) + np.outer(L[:, 2], np.cross(d, e))
        for part, h in S.BODY_HALF.items():
            c, R = P[part]; dep = float((h - np.abs((pts - c) @ R)).min(axis=1).max())
            if dep > best[0]: best = [round(dep, 3), i, part]
    return best


SOLE_TILT = 3.0     # U30 gate: a planted leg's sideways tilt (deg); R6 reference idles: median 3.8, our v1 guard 14 (side-edge contact)
SOLE_LEAN = 6.0     # U30 gate: how tilted a planted leg LOOKS from the in-game back / front camera (deg). A toe-out leg that is also
                    # pitched (a toe or heel rest) leans on screen even with a level sole: feral v1's back leg 12.8 (critic r1).


def sole(fr, facing=None):
    """U30: how each planted leg meets the floor. Per leg: frames on the floor, max sideways tilt of the sole (deg, the leg's
    own frame), contact counts flat / heel / toe / side (side = tilted > SOLE_TILT: standing on the side of the foot), the
    max lean as seen from behind / in front (deg: the leg's long axis vs vertical, projected on the character's right-up
    plane; facing = per-frame yaw of the character in deg, default 0 = in place facing -z), and how far the leg top slid
    sideways from its hip socket (studs, torso space; the price of a flat sole) and fore-aft (top_slide_z). ok = no side contact
    and lean <= SOLE_LEAN."""
    CORN = np.array([[sx * 0.5, -1.0, sz * 0.5] for sx in (-1, 1) for sz in (-1, 1)])
    out = {}
    for leg, s in (('Left Leg', -1), ('Right Leg', 1)):
        n, lat_max, lean_max, top_out, top_z, cls = 0, 0.0, 0.0, 0.0, 0.0, {'flat': 0, 'heel': 0, 'toe': 0, 'side': 0}
        for i, P in enumerate(fr):
            c, R = P[leg]
            if (c + CORN @ R.T)[:, 1].min() > 0.03: continue
            n += 1
            lat = abs(np.degrees(np.arcsin(np.clip(R[1, 0], -1, 1))))
            pit = np.degrees(np.arcsin(np.clip(R[1, 2], -1, 1)))          # + = back corners higher = toe edge down
            lat_max = max(lat_max, lat)
            cls['side' if lat > SOLE_TILT else 'flat' if abs(pit) <= SOLE_TILT else 'toe' if pit > 0 else 'heel'] += 1
            a = np.radians(facing[i] if facing is not None else 0.0)
            right = np.array([np.cos(a), 0.0, -np.sin(a)])                   # the character's right for yaw a (m1: Ry(yaw))
            ax = R[:, 1]
            lean_max = max(lean_max, abs(np.degrees(np.arctan2(ax @ right, ax[1]))))
            Tc, TR = P['Torso']
            top = TR.T @ (c + R @ np.array([0, 1.0, 0]) - Tc)                 # leg top centre in torso space; socket = (s*0.5, -1, 0)
            top_out = max(top_out, abs(top[0] - s * 0.5)); top_z = max(top_z, abs(top[2]))
        out[leg] = {'planted': n, 'tilt_max': round(lat_max, 1), 'lean_max': round(lean_max, 1), **cls, 'top_slide': round(top_out, 2),
                    'top_slide_z': round(top_z, 2)}           # fore-aft: the price of the flat sole (m1.SOLE_D, <= 2 sin D) + any keyed detach
    out['ok'] = all(v['side'] == 0 and v['lean_max'] <= SOLE_LEAN for v in out.values())
    return out


def review(modname, name, outdir, anchors=None, keyframes=None, note=''):
    import importlib
    mod = importlib.import_module(modname)
    os.makedirs(outdir, exist_ok=True)
    fr = mod.frames(name); ref = mx.load(mod.REF[name]); loop = name in mod.LOOPS
    anchors = anchors or getattr(mod, 'ANCHORS', {}).get(name)
    keys = [k[0] for k in mod.CLIPS[name][0]]
    kf = keyframes or [k for k in keys if k < len(fr)]
    if len(kf) > 10: kf = list(np.array(kf)[np.linspace(0, len(kf) - 1, 10).round().astype(int)])
    pose_sheet(name, fr, ref, kf, os.path.join(outdir, f'{name}_poses.png'), anchors, loop, getattr(mod, 'W', 'Greatsword'))
    note = note or getattr(mod, 'NOTES', {}).get(name, '')
    anchors = anchors or getattr(mod, 'ANCHORS', {}).get(name)
    rms = graph(name, fr, ref, os.path.join(outdir, f'{name}_graph.png'), anchors, loop, note)
    g = gates(name, fr, mod)
    rep = {'frames': len(fr), 'loop': loop, 'rms': rms, 'gates': g}
    json.dump(rep, open(os.path.join(outdir, f'{name}_review.json'), 'w'), indent=1, default=float)
    return rep


if __name__ == '__main__':
    an = [tuple(int(x) for x in a.split(':')) for a in sys.argv[4:]] or None
    print(json.dumps(review(sys.argv[1], sys.argv[2], sys.argv[3], an), indent=1, default=float))


ZOOM_VIEWS = {'front': (180, 8), '3/4 front-right': (-145, 12), 'right side': (-90, 0), 'back (in game)': (0, 15), 'left side': (90, 0), 'top': (0, 80)}


def pose_zoom(fr, frames_, weapon, path, ref=None, ref_frames=None, title=''):
    """big single poses (one row per frame, one column per view), for judging hands, grip and clipping by eye"""
    nV = len(ZOOM_VIEWS)
    fig, axs = plt.subplots(len(frames_), nV, figsize=(3.4 * nV, 3.9 * len(frames_)), squeeze=False)
    import slam_sheet as SS
    for r_, f in enumerate(frames_):
        for c, (vn, (az, el)) in enumerate(ZOOM_VIEWS.items()):
            V = ct.view_R(az, el); ax = axs[r_, c]; ax.set_aspect('equal'); ax.axis('off')
            off = np.array([fr[f]['Torso'][0][0], 0, fr[f]['Torso'][0][2]]); o2 = off @ V.T
            ax.set_xlim(o2[0] - 4, o2[0] + 4); ax.set_ylim(o2[1] - 1.0, o2[1] + 7.2)
            g = (np.array([[-4, 0, -4], [4, 0, -4], [4, 0, 4], [-4, 0, 4]]) + off) @ V.T
            ax.add_patch(Polygon(g[:, :2], fc='#eeeeee', ec='none'))
            ct.draw(ax, fr[f], V); SS.draw_weapon(ax, fr[f], weapon, V)
            if r_ == 0: ax.set_title(vn, fontsize=9)
            if c == 0: ax.text(o2[0] - 3.9, o2[1] + 6.8, f'f{f}', fontsize=10)
    fig.suptitle(title, fontsize=10); fig.tight_layout(); fig.savefig(path, dpi=100); plt.close(fig)
