"""Critic sheet for weapon clips: key poses from side / 3-4 / front with the weapon drawn (haft line + head box), plus a
per-frame strip of weapon floor clearance and left-hand reach.   python slam_sheet.py <clip> <out.png> [frames...]"""
import os
import sys

import numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'gen'))
import critic_tools as ct
import importlib
S = importlib.import_module(os.environ.get('SLAM_MOD', 'slam2'))   # SLAM_MOD=history.slam1 = v4 (gen/history/), slam2 = v5

HEADQ = [(0, 1, 3, 2), (4, 5, 7, 6), (0, 1, 5, 4), (2, 3, 7, 6), (0, 2, 6, 4), (1, 3, 7, 5)]


def draw_weapon(ax, P, w, V):
    G, d, e = S.grip_axes(P, w); W = S.WEAPONS[w]
    a, b = (G - d * W['back']) @ V.T, (G + d * W['tip']) @ V.T
    # a weapon behind the torso from this camera (e.g. sheathed on the back) is drawn under the body (critic_tools.draw: body
    # zorder 2, ground 1); view z: smaller = farther. Otherwise on top, as before.
    z0 = 1.5 if ((a + b) / 2)[2] < (P['Torso'][0] @ V.T)[2] else 50
    ax.plot([a[0], b[0]], [a[1], b[1]], '-', c='#6b4a2b', lw=2.2, zorder=z0)
    pts = S.weapon_points(P, w)[12:] @ V.T
    for q in HEADQ: ax.add_patch(Polygon(pts[list(q), :2], closed=True, fc='#9aa0a6', ec='k', lw=0.4, alpha=0.8, zorder=z0 + 0.1))
    s = S.strike_point(P, w) @ V.T; ax.plot(s[0], s[1], 'o', c='orange', ms=3, zorder=z0 + 0.2)


def sheet(name, path, keyframes=None):
    fr = S.frames(name); w = S.weapon_of(name); imp = S.IMPACT[name]
    keys = [k[0] for k in S.CLIPS[name][0]]
    keyframes = keyframes or sorted(set(keys) | {imp})
    views = {'side(right)': (-90, 0), '3/4 front-right': (-145, 12), 'front': (180, 5)}
    fig, axs = plt.subplots(len(views) + 1, len(keyframes), figsize=(2.0 * len(keyframes), 2.5 * (len(views) + 1)), squeeze=False)
    for r, (vn, (az, el)) in enumerate(views.items()):
        V = ct.view_R(az, el)
        for c, f in enumerate(keyframes):
            ax = axs[r, c]; ax.set_aspect('equal'); ax.axis('off'); ax.set_xlim(-5, 5); ax.set_ylim(-0.7, 7.5)
            g = np.array([[-5, 0, -5], [5, 0, -5], [5, 0, 5], [-5, 0, 5]]) @ V.T
            ax.add_patch(Polygon(g[:, :2], fc='#eeeeee', ec='none'))
            ct.draw(ax, fr[f], V); draw_weapon(ax, fr[f], w, V)
            if r == 0: ax.set_title(f'f{f}' + (' IMPACT' if f == imp else ''), fontsize=9, color='red' if f == imp else 'k')
            if c == 0: ax.text(-5, 7.0, vn, fontsize=8)
    gs = axs[-1, 0].get_gridspec()
    for ax in axs[-1]: ax.remove()
    ax = fig.add_subplot(gs[-1, :])
    low = [S.weapon_points(P, w)[:, 1].min() for P in fr]; st = [S.strike_point(P, w)[1] for P in fr]
    rep = {}; S.frames(name, rep)
    ax.plot(low, label='weapon lowest point (y)'); ax.plot(st, label='striking point (y)'); ax.plot(rep['left_detach'], label='left-arm detach (studs)')
    ax.axhline(0, c='k', lw=0.6); ax.axhline(1.1, c='gray', ls='--', lw=0.6); ax.axvline(imp, c='r', ls=':')
    ax.legend(fontsize=7, ncol=3); ax.set_xlabel('frame (60 fps)')
    fig.suptitle(f'{name}  (green = left limbs, red = right limbs, orange dot = striking point)', fontsize=10)
    fig.tight_layout(); fig.savefig(path, dpi=70); plt.close(fig)


if __name__ == '__main__':
    sheet(sys.argv[1], sys.argv[2], [int(x) for x in sys.argv[3:]] or None)
