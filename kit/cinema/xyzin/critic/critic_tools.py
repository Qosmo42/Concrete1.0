# Critic tools: numeric gates + contact sheets for any module exposing CLIPS {name:(keys,lag)} and IMPACT {name:frame}.
# usage: python critic_tools.py <module> <outdir>      (module importable from ../gen)
import sys, os, json, importlib, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'gen'))
from scipy.spatial.transform import Rotation as Rot
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon
import m1

SIZE = {'Torso': (2, 2, 1), 'Head': (1.2, 1, 1), 'Left Arm': (1, 2, 1), 'Right Arm': (1, 2, 1), 'Left Leg': (1, 2, 1), 'Right Leg': (1, 2, 1)}
COL = {'Torso': '#4a78c2', 'Head': '#e8c547', 'Left Arm': '#3fa65a', 'Right Arm': '#d9534f', 'Left Leg': '#2e7d4a', 'Right Leg': '#a83a36'}
SHOULDER = {'Left Arm': np.array([-1, 0.5, 0]), 'Right Arm': np.array([1, 0.5, 0])}

def load(modname):
    m1._PCH.clear()
    mod = importlib.import_module(modname); importlib.reload(mod)
    return mod

def frames_of(mod, nm):
    with m1.using(mod):        # the module's own M1_FLAGS (m1.FLAG_NAMES), whatever else this process imported
        if hasattr(mod, 'frames'): m1._PCH.clear(); return mod.frames(nm)   # modules with a post-process (two-handed grip IK, weapon contact pin)
        keys, lag = mod.CLIPS[nm]; m1._PCH.clear()
        return m1.build(keys, lag)

# ---------- units (issue #20) ----------
# metrics() takes frames sampled at 60 fps (GATE_FPS) and reports each part's angular speed in degrees per 30 fps frame
# ("@30" = deg/s / 30): the rotation over one 60 fps step, x2. jerk = |change of that @30 speed| between consecutive 60 fps
# samples. U3 (rubric.md): peak <= 35 @30 = 17.5 per 60 fps frame = 1050 deg/s; jerk <= ~15 in metrics' unit.
# kfseq.summary(fps=30) uses the same unit but steps a real 1/30 s, so on fast clips it reads lower than metrics()
# (Nugget combos 141-178 vs 190-242): compare a clip with the gate only through metrics().
GATE_FPS = 60
SPEED_UNIT_FPS = 30
U3_PEAK = 35.0
U3_JERK = 15.0

def deg_per_frame(deg_per_s, fps=SPEED_UNIT_FPS):
    """deg/s -> degrees per frame at fps (default the gate's @30 unit)."""
    return deg_per_s / fps

REST = {'Torso': (0, 3, 0), 'Head': (0, 4.5, 0), 'Left Arm': (-1.5, 3, 0), 'Right Arm': (1.5, 3, 0),
        'Left Leg': (-0.5, 1, 0), 'Right Leg': (0.5, 1, 0)}

def turn_frames(deg, n, ease='linear'):
    """Synthetic clip: the whole R6 rest pose turns deg about the vertical axis in n frames at fps (n+1 samples).
    ease 'linear' = constant speed, 'smoothstep' = 3u^2-2u^3 (zero speed at both ends). For unit checks and the
    minimum-frames table; every part turns at the same speed. Samples are GATE_FPS (60 fps) frames."""
    if ease not in ('linear', 'smoothstep'): raise ValueError(ease)
    u = np.linspace(0, 1, n + 1)
    a = np.radians(deg) * (u if ease == 'linear' else 3 * u**2 - 2 * u**3)
    out = []
    for t in a:
        R = Rot.from_euler('y', t).as_matrix()
        out.append({p: (R @ np.array(c, float), R) for p, c in REST.items()})
    return out

def min_turn_frames(deg, ease='linear', cap=U3_PEAK):
    """Fewest 60 fps frames a deg turn needs for metrics() to measure every part <= cap (@30)."""
    deg = abs(deg)
    n = max(2, int(deg // 90) + 1)          # >= 2 samples for jerk; < 180 deg per step so the rotation can't wrap
    while max(v[0] for v in metrics(turn_frames(deg, n, ease))[0]['peak_deg_per_frame'].values()) > cap: n += 1
    return n

def tip(P, part):            # hand / foot end of a limb block
    c, R = P[part]; return c + R @ np.array([0, -1, 0])

def metrics(fr, impact=None):
    n = len(fr); out = {'frames': n}
    sp = {}
    for p in fr[0]:
        s = np.array([np.degrees(Rot.from_matrix(fr[i+1][p][1] @ fr[i][p][1].T).magnitude()) for i in range(n-1)]) * 2  # deg per 30fps frame
        sp[p] = s
    out['peak_deg_per_frame'] = {p: [round(float(s.max()), 1), int(s.argmax())] for p, s in sp.items()}
    out['jerk'] = {p: [round(float(np.abs(np.diff(s)).max()), 1), int(np.abs(np.diff(s)).argmax())] for p, s in sp.items()}
    out['end_speed'] = {'start': round(float(max(s[0] for s in sp.values())), 2), 'end': round(float(max(s[-1] for s in sp.values())), 2)}
    corners = np.array([[a, b, c] for a in (-.5, .5) for b in (-1, 1) for c in (-.5, .5)])
    out['lowest_corner'] = round(float(min(((corners * [1, 1, 1]) @ R.T + c)[:, 1].min() for P in fr for k, (c, R) in P.items() if 'Leg' in k)), 3)
    # planted-foot slide: horizontal travel of the foot while it stays on the ground (bottom y < 0.05)
    slide = {}
    for leg in ('Left Leg', 'Right Leg'):
        pts = np.array([tip(P, leg) for P in fr])
        on = np.array([((corners @ P[leg][1].T) + P[leg][0])[:, 1].min() < 0.03 for P in fr]); best = 0; seg = []
        for i in range(n):
            if on[i]: seg.append(pts[i, [0, 2]])
            if (not on[i] or i == n-1) and seg:
                a = np.array(seg); best = max(best, float(np.linalg.norm(a - a[0], axis=1).max())); seg = []
        slide[leg] = round(best, 3)
    out['planted_slide'] = slide
    out['clipping'] = clipping(fr)
    # torso channels
    eul = np.array([Rot.from_matrix(P['Torso'][1]).as_euler('YXZ', degrees=True) for P in fr])  # yaw, -pitch, roll
    pos = np.array([P['Torso'][0] for P in fr])
    ch = {'yaw': np.degrees(np.unwrap(np.radians(eul[:, 0]))), 'pitch': -eul[:, 1], 'roll': eul[:, 2], 'x': pos[:, 0], 'y': pos[:, 1], 'z': pos[:, 2]}
    out['torso_range'] = {k: [round(float(v.min()), 2), round(float(v.max()), 2)] for k, v in ch.items()}
    if np.std(ch['roll']) > 1e-6 and np.std(ch['yaw']) > 1e-6:
        out['roll_yaw_corr'] = round(float(np.corrcoef(ch['roll'], ch['yaw'])[0, 1]), 2)
    # flow (U13/U15, the ratings board 2026-10-03): 'still' = share of frames near a stop, 'snap' = peak / median body speed.
    # The user's "great flow" clips (spin v3, kick chain v3) measure still 0.32-0.38, snap 3.2-3.6; "snappy" M1 v5 jab/cross/kick 0.41-0.53, 4.9-7.6.
    S = np.sum(list(sp.values()), axis=0)
    out['flow'] = {'still': round(float(np.mean(S[3:-3] < 0.2 * S.max())), 2) if n > 8 else 0.0, 'snap': round(float(S.max() / max(np.median(S), 1e-6)), 1)}
    out['leg_travel'] = {leg: round(float(np.ptp(np.array([P[leg][0] for P in fr]), 0).max()), 2) for leg in ('Left Leg', 'Right Leg')}   # U14
    if impact is not None and impact + 2 < n:
        b = min(impact + 12, n)
        out['flow']['yaw_after_contact'] = round(float(np.ptp(ch['yaw'][impact:b])))          # keeps turning through the target (U15)
        out['flow']['speed_after_contact'] = round(float(S[impact + 1:impact + 7].mean() / max(S[max(impact - 6, 0):impact].mean(), 1e-6)), 2)
    if impact is not None:
        # which hand/foot strikes: the limb tip that travels furthest from its rest in the impact frame
        tips = {p: np.array([tip(P, p) for P in fr]) for p in ('Left Arm', 'Right Arm', 'Left Leg', 'Right Leg')}
        lead = max(tips, key=lambda p: np.linalg.norm(tips[p][impact] - tips[p][0]))
        hv = np.linalg.norm(np.diff(tips[lead], axis=0), axis=1) * 60   # studs/s
        out['striker'] = lead
        out['striker_speed_peak_frame'] = int(hv.argmax())
        w = hv[max(impact-6, 0):impact]
        out['strike_accel'] = {'last3_vs_prev3_speed': [round(float(w[-3:].mean()), 1), round(float(w[:3].mean()), 1)], 'speed_at_impact': round(float(hv[min(impact, n-2)]), 1)}
        # sync: frames of the extremes vs impact
        if 'Arm' in lead:
            ext = np.array([np.linalg.norm(tips[lead][i] - (fr[i]['Torso'][0] + fr[i]['Torso'][1] @ SHOULDER[lead])) for i in range(n)])
        else:
            sgn = -1 if 'Left' in lead else 1
            ext = np.array([np.linalg.norm(tips[lead][i] - (fr[i]['Torso'][0] + fr[i]['Torso'][1] @ np.array([sgn*0.5, -1, 0]))) for i in range(n)])
        yawv = np.abs(np.diff(ch['yaw']))
        out['sync_vs_impact'] = {'max_reach': int(ext.argmax()) - impact, 'max_lunge(z min)': int(ch['z'].argmin()) - impact,
                                 'peak_twist_speed': int(yawv.argmax()) - impact}
        st = tips[lead][max(impact-10, 0):impact+1]
        chord = np.linalg.norm(st[-1] - st[0]); path = np.linalg.norm(np.diff(st, axis=0), axis=1).sum()
        v = tips[lead][impact] - tips[lead][max(impact - 3, 0)]
        out['aim'] = {'tip_height': round(float(tips[lead][impact][1]), 2),   # ground 0, torso centre 3; Ref 09 Hit 1-5: 2.84-3.68
                      'travel_pitch': round(float(np.degrees(np.arctan2(v[1], np.hypot(v[0], v[2])))), 1)}  # Ref 09: -0.7..+7.4
        out['strike_path_curvature(path/chord)'] = round(float(path / max(chord, 1e-6)), 3)
    return out, sp, ch


# ---------- clipping (user: "constant clipping", "clipping issue in the torso and legs") ----------
def _pen(c1, R1, h1, c2, R2, h2):
    """penetration depth of two oriented boxes (separating-axis test); 0 when apart or just touching."""
    axes = [R1[:, i] for i in range(3)] + [R2[:, i] for i in range(3)]
    axes += [np.cross(R1[:, i], R2[:, j]) for i in range(3) for j in range(3)]
    t, best = c2 - c1, 1e9
    for L in axes:
        n = np.linalg.norm(L)
        if n < 1e-6: continue
        L = L / n
        o = np.abs(R1.T @ L) @ h1 + np.abs(R2.T @ L) @ h2 - abs(t @ L)
        if o <= 0: return 0.0
        best = min(best, o)
    return float(best)

TORSO_H = np.array([1, 1, 0.5])

def _inside(p):  # how deep a torso-local point sits inside the torso block (0 = outside)
    d = TORSO_H - np.abs(p); return float(d.min()) if (d > 0).all() else 0.0

def clipping(fr, tol=0.15):
    """What the user calls clipping: a limb's socket end (top centre) pushed inside the torso block, plus legs passing
    through each other. Joint-rotation corner overlap is normal R6 and is NOT counted (the references all have it).
    Per limb: [max depth, share of frames deeper than tol]. Reference attacks (combat, hq_combat, haynob_weld): max <= ~0.47,
    deeper than 0.15 in <= ~20 % of frames; M1 v4 / KM1v2 / spin v3 legs sat 0.38-0.50 deep in 31-100 % of frames."""
    out = {}
    for limb in ('Left Arm', 'Right Arm', 'Left Leg', 'Right Leg'):
        d = []
        for P in fr:
            c, R = P['Torso']; cl, Rl = P[limb]
            d.append(_inside(R.T @ (cl + Rl @ np.array([0, 1, 0]) - c)))
        d = np.array(d); out[limb] = [round(float(d.max()), 2), round(float((d > tol).mean()), 2)]
    h = np.array(SIZE['Left Leg']) / 2
    out['legs_crossing'] = round(max(_pen(P['Left Leg'][0], P['Left Leg'][1], h, P['Right Leg'][0], P['Right Leg'][1], h) for P in fr), 2)
    return out

# ---------- rendering ----------
def view_R(az, el):
    return Rot.from_euler('yx', [az, el], degrees=True).as_matrix()   # rotate world into camera: yaw, then raise (was 'xy': 3/4 and front views sat below the horizon)

def draw(ax, P, V, alpha=1.0, ghost=False):
    faces = []
    for part, (c, R) in P.items():
        sx, sy, sz = SIZE[part]; h = np.array([sx, sy, sz]) / 2
        cs = np.array([[a, b, d] for a in (-1, 1) for b in (-1, 1) for d in (-1, 1)]) * h
        W = cs @ R.T + c; C = W @ V.T
        quads = [(0, 1, 3, 2), (4, 5, 7, 6), (0, 1, 5, 4), (2, 3, 7, 6), (0, 2, 6, 4), (1, 3, 7, 5)]
        for q in quads:
            pts = C[list(q)]; nrm = np.cross(pts[1] - pts[0], pts[2] - pts[0]); nrm /= np.linalg.norm(nrm) + 1e-9
            faces.append((pts[:, 2].mean(), pts[:, :2], abs(nrm[2]), part))
    faces.sort(key=lambda f: f[0])   # camera looks down -z of view space: smaller z = farther
    for z, xy, shade, part in faces:
        col = np.array(matplotlib.colors.to_rgb(COL[part])) * (0.55 + 0.45 * shade)
        ax.add_patch(Polygon(xy, closed=True, fc=col if not ghost else 'none', ec='k' if not ghost else COL[part], lw=0.4, alpha=alpha, zorder=2))   # above the ground (1), above a weapon that is behind the body (1.5)

VIEWS = {'side(right)': (-90, 0), '3/4 front-right': (-145, 12), 'front': (180, 5)}

def contact_sheet(fr, keyframes, title, path, impact=None):
    fig, axs = plt.subplots(len(VIEWS), len(keyframes), figsize=(2.1 * len(keyframes), 2.6 * len(VIEWS)))
    for r, (vn, (az, el)) in enumerate(VIEWS.items()):
        V = view_R(az, el)
        for cidx, f in enumerate(keyframes):
            ax = axs[r, cidx]; ax.set_aspect('equal'); ax.axis('off')
            ax.set_xlim(-4, 4); ax.set_ylim(-0.7, 6)
            g = np.array([[-4, 0, -4], [4, 0, -4], [4, 0, 4], [-4, 0, 4]]) @ V.T
            ax.add_patch(Polygon(g[:, :2], fc='#eeeeee', ec='none'))
            draw(ax, fr[f], V)
            lab = f'f{f}' + (' IMPACT' if f == impact else '')
            if r == 0: ax.set_title(lab, fontsize=9, color='red' if f == impact else 'k')
            if cidx == 0: ax.text(-4, 5.6, vn, fontsize=8)
    fig.suptitle(title + '   (green=left limbs, red=right limbs; character faces -z)', fontsize=10)
    fig.tight_layout(); fig.savefig(path, dpi=80); plt.close(fig)

def trails(fr, sp, title, path, impact=None):
    fig, axs = plt.subplots(1, 3, figsize=(15, 4.6))
    tipc = {'Left Arm': '#3fa65a', 'Right Arm': '#d9534f', 'Left Leg': '#2e7d4a', 'Right Leg': '#a83a36'}
    for ax, (vn, (az, el)) in zip(axs[:2], list(VIEWS.items())[:2]):
        V = view_R(az, el); ax.set_aspect('equal'); ax.set_title(f'limb-tip trails, {vn} (dots every 2 f)')
        draw(ax, fr[impact if impact else 0], V, alpha=0.25)
        for p, c in tipc.items():
            pts = np.array([tip(P, p) for P in fr]) @ V.T
            ax.plot(pts[:, 0], pts[:, 1], '-', c=c, lw=1); ax.plot(pts[::2, 0], pts[::2, 1], '.', c=c, ms=3)
            if impact: ax.plot(pts[impact, 0], pts[impact, 1], '*', c='k', ms=10)
        ax.set_xlim(-4.5, 4.5); ax.set_ylim(-0.5, 6)
    ax = axs[2]
    for p, s in sp.items(): ax.plot(s, label=p, c=COL[p])
    ax.axhline(35, ls='--', c='gray'); ax.text(1, 36, '35°/f cap', fontsize=8)
    if impact: ax.axvline(impact - 0.5, c='k', ls=':'); ax.text(impact, ax.get_ylim()[1] * 0.9, 'impact', fontsize=8)
    ax.set_title('angular speed per part (deg per 30fps frame) vs 60fps frame'); ax.legend(fontsize=7)
    fig.suptitle(title); fig.tight_layout(); fig.savefig(path, dpi=80); plt.close(fig)

def key_frames(keys, impact, n):
    ks = sorted({k[0] for k in keys} | ({impact} if impact else set()))
    ks = [k for k in ks if k < n]
    if len(ks) > 11: ks = ks[::max(1, len(ks) // 11)]
    return ks

if __name__ == '__main__':
    modname, outdir = sys.argv[1], sys.argv[2]; os.makedirs(outdir, exist_ok=True)
    mod = load(modname); report = {}
    for nm, (keys, lag) in mod.CLIPS.items():
        imp = getattr(mod, 'IMPACT', {}).get(nm)
        fr = frames_of(mod, nm); m, sp, ch = metrics(fr, imp); report[nm] = m
        contact_sheet(fr, key_frames(keys, imp, len(fr)), f'{modname} {nm}', f'{outdir}/{nm}_poses.png', imp)
        trails(fr, sp, f'{modname} {nm}', f'{outdir}/{nm}_trails.png', imp)
    json.dump(report, open(f'{outdir}/metrics.json', 'w'), indent=1)
    print(json.dumps(report, indent=1))
