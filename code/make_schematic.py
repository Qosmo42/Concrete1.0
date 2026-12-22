#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""make_schematic.py — device-structure figure (Fig. 6).

(a) and (b) are single-oxide memristor layer stacks reported previously; only
    their geometry is used here (no device was fabricated for this work and no
    measured I-V data are imported):
      TiO2 cell : Al / TiO2 / TiO2-x / TiO2 / Al  (reactive-sputtered; ref. [10])
      ZnO  cell : Al / ZnO / Al                   (forming-free, DC reactive
                                                   magnetron sputtering; ref. [18])
(c) is the HYPOTHETICAL ZnO/TiO2 bilayer studied here — a series combination of
    the two single cells — with its equivalent circuit (two VTEAM elements in
    series sharing a common current).
Reference numbers follow the article's reference list.

Output: figures/figure6_device_structures.png
"""
import os
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle

HERE = os.path.dirname(os.path.abspath(__file__))
FIGDIR = os.path.join(os.path.dirname(HERE), "figures")
os.makedirs(FIGDIR, exist_ok=True)

EL = "#9e9e9e"      # electrode grey
ZN = "#f4a3a3"      # ZnO
TI = "#a3c4f4"      # TiO2
TIX = "#c9ddfb"     # TiO2-x (lighter)

fig, (axA, axB, axC) = plt.subplots(1, 3, figsize=(12, 4.8))
for ax in (axA, axB, axC):
    ax.set_xlim(0, 10); ax.set_ylim(0, 10); ax.axis("off")


def stack(ax, layers, x0=2.2, w=5.6, ytop=8.4):
    """Draw a vertical layer stack; layers = [(label,height,color), ...] top→bottom."""
    y = ytop
    for lbl, h, fc in layers:
        ax.add_patch(Rectangle((x0, y - h), w, h, facecolor=fc, edgecolor="black", lw=1.2))
        ax.text(x0 + w / 2, y - h / 2, lbl, ha="center", va="center", fontsize=10)
        y -= h
    # bias + current
    ax.annotate("", xy=(x0 + w / 2, ytop + 0.15), xytext=(x0 + w / 2, ytop + 1.15),
                arrowprops=dict(arrowstyle="-|>", lw=1.5))
    ax.text(x0 + w / 2 + 0.25, ytop + 0.65, "$+V$", ha="left", va="center", fontsize=10.5)
    ax.annotate("", xy=(x0 - 0.55, y + 0.15), xytext=(x0 - 0.55, ytop - 0.15),
                arrowprops=dict(arrowstyle="-|>", lw=1.3, color="tab:green"))
    ax.text(x0 - 0.8, (y + ytop) / 2, "$i$", ha="right", va="center", fontsize=11, color="tab:green")
    return y

# (a) real TiO2 cell
axA.set_title("(a) TiO$_2$ cell — reported [10]", fontsize=12)
stack(axA, [("Al (top electrode)", 0.95, EL),
            ("TiO$_2$", 0.95, TI),
            ("TiO$_{2-x}$", 1.0, TIX),
            ("TiO$_2$", 0.95, TI),
            ("Al (bottom electrode)", 0.95, EL)])
axA.text(5.0, 1.15, "reactive-sputtered", ha="center", va="center", fontsize=9, color="0.35")

# (b) real ZnO cell
axB.set_title("(b) ZnO cell — reported [18]", fontsize=12)
stack(axB, [("Al (top electrode)", 1.0, EL),
            ("ZnO", 2.3, ZN),
            ("Al (bottom electrode)", 1.0, EL)])
axB.text(5.0, 1.5, "forming-free, DC reactive\nmagnetron sputtering", ha="center", va="center",
         fontsize=9, color="0.35")

# (c) hypothetical bilayer + equivalent circuit
axC.set_title("(c) ZnO/TiO$_2$ bilayer — hypothetical", fontsize=12)
ytop = 8.4
stack(axC, [("Al", 0.9, EL),
            ("ZnO", 1.9, ZN),
            ("TiO$_2$", 1.5, TI),
            ("Al", 0.9, EL)], x0=1.3, w=3.4, ytop=ytop)
axC.text(3.0, 1.9, "series combination\n(not fabricated)", ha="center", va="center",
         fontsize=9, color="0.35")

# compact equivalent circuit on the right of panel (c)
cx = 7.6
def mem(ax, xc, yc, color, vlabel):
    h, w = 1.5, 1.0
    ax.add_patch(Rectangle((xc - w / 2, yc - h / 2), w, h, fill=False, lw=1.6, edgecolor=color))
    ys = np.linspace(yc - h / 2 + 0.15, yc + h / 2 - 0.15, 7); xs = xc + 0.22 * ((-1) ** np.arange(7))
    ax.plot(xs, ys, color=color, lw=1.2)
    ax.text(xc - w / 2 - 0.2, yc, vlabel, ha="right", va="center", fontsize=9, color=color)
axC.plot([cx, cx], [8.4, 7.7], "k-", lw=1.4); axC.plot(cx, 8.55, "ko", ms=4)
axC.text(cx + 0.2, 8.5, "$+V$", fontsize=9.5)
mem(axC, cx, 6.7, "tab:red", "$v_{ZnO}$"); axC.text(cx + 0.7, 6.7, "ZnO", fontsize=9.5, color="tab:red", va="center")
axC.plot([cx, cx], [5.95, 5.35], "k-", lw=1.4); axC.plot(cx, 5.65, "ko", ms=4)
mem(axC, cx, 4.35, "tab:blue", "$v_{TiO_2}$"); axC.text(cx + 0.7, 4.35, "TiO$_2$", fontsize=9.5, color="tab:blue", va="center")
axC.plot([cx, cx], [3.6, 3.0], "k-", lw=1.4)
for dy, ww in [(0, 0.6), (-0.18, 0.4), (-0.34, 0.22)]:
    axC.plot([cx - ww, cx + ww], [3.0 + dy, 3.0 + dy], "k-", lw=1.4)
axC.text(cx, 2.2, "$V\\!=\\!v_{ZnO}\\!+\\!v_{TiO_2}$", ha="center", fontsize=8.5, color="0.3")

fig.tight_layout()
fig.savefig(os.path.join(FIGDIR, "figure6_device_structures.png"), dpi=300, bbox_inches="tight")
print("wrote figures/figure6_device_structures.png")
