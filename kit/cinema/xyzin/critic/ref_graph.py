"""Reference graphs: plot our clip against one or more references, channel by channel, on OUR time axis.

User, 2026-10-04: "when you reference with the use of graphs as well you do really great. do that" -> every
reference-matched clip ships with one of these, and the match is judged on it (RMS per channel in a window).

    import ref_graph as rg
    ch = rg.channels(frames)                         # dict name -> array over frames (world-space, generator axes)
    rg.plot([("ours", fr_ours, None), ("HQ Dash W", fr_ref, [(0, 3), (4, 10), (17, 23)])], CHANS, out.png, title)
    rg.rms(fr_ours, fr_ref, warp, CHANS, window=(10, 23))

A warp is a list of (ref_frame, our_frame) anchors; the reference is resampled piecewise-linearly onto our frames
(references are front-loaded / uneven, ours have house timing; compare shape, not clock).
"""
import numpy as np
from scipy.spatial.transform import Rotation as Rot

LIMBS = (('Right Arm', 1), ('Left Arm', -1), ('Right Leg', 1), ('Left Leg', -1))


def channel_row(P):
    T, RT = P['Torso']
    y, x, z = Rot.from_matrix(RT).as_euler('YXZ', degrees=True)
    out = {'torso pitch (+fwd)': -x, 'torso roll (- = top right)': z, 'torso yaw (+ = face left)': y, 'torso height': T[1] - 3}
    for nm, s in LIMBS:
        c, R = P[nm]; d = -R[:, 1]
        out[f'{nm} swing (world, +fwd)'] = np.degrees(np.arctan2(-d[2], -d[1]))
        out[f'{nm} abduction (+out)'] = np.degrees(np.arcsin(np.clip(d[0] * s, -1, 1)))
        out[f'{nm} end height'] = (c - R[:, 1])[1]
    return out


def channels(fr):
    rows = [channel_row(P) for P in fr]
    return {k: np.array([r[k] for r in rows]) for k in rows[0]}


def warp_ref(ref, warp, n):
    """resample reference channels onto our frames 0..n-1 through the anchor list; NaN outside the anchors"""
    rc = channels(ref)
    rf = np.array([a for a, _ in warp], float); of = np.array([b for _, b in warp], float)
    out = {}
    for k, v in rc.items():
        vals = np.full(n, np.nan)
        for f in range(n):
            if of[0] <= f <= of[-1]:
                t = np.interp(f, of, rf)
                vals[f] = np.interp(t, np.arange(len(v)), np.unwrap(v, period=360) if _ang(k) else v)
        out[k] = _wrap(vals) if _ang(k) else vals
    return out


def _ang(k): return 'yaw' in k or 'swing' in k


def _wrap(a): return (np.asarray(a) + 180) % 360 - 180


def rms(fr, ref, warp, chans, window):
    a = channels(fr); b = warp_ref(ref, warp, len(fr)); w = slice(*window)
    return {k: float(np.sqrt(np.nanmean((_wrap(a[k][w] - b[k][w]) if _ang(k) else a[k][w] - b[k][w]) ** 2))) for k in chans}


def plot(series, chans, path, title, ncol=4, window=None):
    """series: [(label, frames, warp or None)] - the first is ours (solid), the rest references (dashed, warped)"""
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    n = len(series[0][1])
    data = [(lab, channels(fr) if w is None else warp_ref(fr, w, n)) for lab, fr, w in series]
    rows = int(np.ceil(len(chans) / ncol))
    fig, axs = plt.subplots(rows, ncol, figsize=(4.2 * ncol, 2.7 * rows), squeeze=False)
    cols = ['#1f6feb', '#d9822b', '#8fc1a9', '#b7a2d8']
    for i, k in enumerate(chans):
        ax = axs[i // ncol][i % ncol]
        for j, (lab, c) in enumerate(data):
            ax.plot(c[k], color=cols[j % 4], lw=2.4 if j == 0 else 1.6, ls='-' if j == 0 else '--', label=lab)
        if window: ax.axvspan(*window, color='#888', alpha=0.08)
        ax.set_title(k, fontsize=10, loc='left'); ax.grid(alpha=0.25)
        for s in ('top', 'right'): ax.spines[s].set_visible(False)
    for i in range(len(chans), rows * ncol): axs[i // ncol][i % ncol].axis('off')
    h, l = axs[0][0].get_legend_handles_labels()
    fig.legend(h, l, loc='upper center', ncol=len(series), frameon=False, bbox_to_anchor=(0.5, 0.985 - 0.035 * title.count("\n")))
    fig.suptitle(title, x=0.01, ha='left', y=0.998, fontsize=13)
    fig.tight_layout(rect=(0, 0, 1, 0.95 - 0.045 * title.count("\n"))); fig.savefig(path, dpi=95); plt.close(fig)
