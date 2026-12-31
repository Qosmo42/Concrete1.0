"""Draw every figure in the README from the archived data.

    python3 figures/make_figures.py          # charts from the CSV and NPZ files
    python3 figures/make_figures.py --flow   # also recompile the solvers and redraw the two fluid replays

Needs NumPy and Matplotlib. --flow also needs Linux with g++. Uses the Inter font when it is installed.
"""
from pathlib import Path
import csv, subprocess, sys, tempfile
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.colors import LinearSegmentedColormap
from matplotlib.patches import Circle, Polygon

here = Path(__file__).resolve().parent
root = here.parent
BG, PANEL, GRID, INK, DIM = "#07131d", "#0c1e2c", "#1b3346", "#eaf3f8", "#8fa9b9"
TEAL, CORAL, AMBER, BLUE, VIOLET = "#5ce6c2", "#ff7c68", "#f6bd5c", "#3f9df0", "#9b87f5"
SPEED = LinearSegmentedColormap.from_list("speed", ["#1d5fae", "#2f9be8", "#58e0d0", "#f6d55c", "#ff6b57"])
Z = np.array([0, 40, 100, 150, 210, 260, 300])
NAMES = ["Classic oval", "Wall hung", "Deep funnel", "Rear offset", "Wide basin", "Sloped shelf"]

for path in font_manager.findSystemFonts():
    if Path(path).name.startswith("Inter-"):
        font_manager.fontManager.addfont(path)
plt.rcParams.update({
    "font.family": ["Inter", "DejaVu Sans"] if any(f.name == "Inter" for f in font_manager.fontManager.ttflist) else ["DejaVu Sans"],
    "figure.facecolor": BG, "savefig.facecolor": BG, "axes.facecolor": PANEL, "axes.edgecolor": GRID, "axes.labelcolor": DIM,
    "axes.titlecolor": INK, "axes.titlesize": 13, "axes.titleweight": "bold", "axes.titlelocation": "left", "axes.titlepad": 12,
    "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True, "axes.axisbelow": True, "grid.color": GRID, "grid.linewidth": .7,
    "xtick.color": DIM, "ytick.color": DIM, "text.color": INK, "font.size": 11, "legend.frameon": False, "legend.labelcolor": INK})


def save(fig, name):
    fig.savefig(here / f"{name}.png", dpi=150, bbox_inches="tight", pad_inches=.25)
    plt.close(fig)
    print(name)


def bowl_axes(ax, profile, water=True):
    """White walls, optional still water. Millimeters above the bowl floor."""
    L, R = profile[:7], profile[7:]
    if water:
        wl, wr = np.interp(100, Z, L), np.interp(100, Z, R)
        pts = [(-l, z) for z, l in zip(Z, L) if z < 100] + [(-wl, 100), (wr, 100)] + [(r, z) for z, r in list(zip(Z, R))[::-1] if z < 100]
        ax.add_patch(Polygon(pts, color=BLUE, alpha=.55, lw=0))
    ax.plot(np.r_[-L[::-1], R], np.r_[Z[::-1], Z], color=INK, lw=2.2, solid_capstyle="round", solid_joinstyle="round")
    ax.set(xlim=(-222, 222), ylim=(-14, 345), aspect="equal", xticks=[], yticks=[])
    ax.grid(False)
    for s in ax.spines.values():
        s.set_visible(False)


one = np.load(root / "part-1-bowls/data/study.npz")
two = np.load(root / "part-2-paper/study-paper.npz")
pop, fit, val = one["pop"].astype(float), one["fit"], one["val"]
medians = np.median(fit[:, :, 0], 1)


def fig_profiles():
    ids = [0, 1, 2, 3, 4, 5, 23]
    fig, axes = plt.subplots(1, 7, figsize=(17, 3.6))
    for ax, i in zip(axes, ids):
        bowl_axes(ax, pop[i])
        best = i == 23
        if best:
            ax.set_facecolor("#0d2f33")
        ax.set_title("Custom #18" if best else NAMES[i], color=TEAL if best else INK, loc="center")
        ax.text(.5, -.04, f"{medians[i]:.1f} mm", transform=ax.transAxes, ha="center", va="top", fontsize=15, weight="bold",
                color=TEAL if best else CORAL if medians[i] > 95 else INK)
    save(fig, "01-bowl-profiles")


def fig_leaderboard():
    order = np.argsort(medians)
    group = lambda i: 0 if i < 6 else 1 if i < 30 else 2 if i < 42 else 3
    colors, labels = [AMBER, BLUE, VIOLET, TEAL], ["Reference bowls", "Random designs", "Mutation round 1", "Mutation round 2"]
    fig, ax = plt.subplots(figsize=(14, 4.8))
    ax.bar(range(54), medians[order], color=[colors[group(i)] for i in order], width=.76)
    ax.axhline(medians[4], color=AMBER, lw=1.2, ls=(0, (5, 4)))
    ax.text(20, medians[4] + 2.5, f"best reference bowl, {medians[4]:.1f} mm", color=AMBER, ha="center")
    ax.annotate("Custom #18\n63.7 mm", (0, medians[23]), (1.2, 112), color=INK, weight="bold", arrowprops=dict(arrowstyle="-", color=DIM))
    for c, l in zip(colors, labels):
        ax.bar(0, 0, color=c, label=l)
    ax.legend(loc="upper left", bbox_to_anchor=(.14, 1.0), ncols=2)
    ax.set(xlim=(-.9, 53.9), xticks=[], ylabel="Median peak height, mm", xlabel="54 bowls, best to worst", title="Screening: 12 drops per bowl")
    ax.grid(axis="x", visible=False)
    save(fig, "02-screening")


def fig_validation_map():
    rng = np.random.default_rng(1791)
    x, d = rng.uniform(-20, 20, 120), 2 * rng.uniform(16, 32, 120)
    fig, axes = plt.subplots(1, 2, figsize=(14, 4.8), sharey=True)
    for ax, v, name in zip(axes, val, ["Wide basin", "Custom #18"]):
        high = v[:, 1] >= 3
        ax.scatter(x[~high], d[~high], s=34, color=BLUE, alpha=.75, lw=0, label="below the line")
        ax.scatter(x[high], d[high], s=110, color=CORAL, edgecolor=BG, lw=1.2, label="high splash")
        ax.set(title=f"{name}: {high.sum()} high splashes in 120 drops", xlabel="Landing point from center, mm", xlim=(-22, 22), ylim=(30, 66))
    axes[0].set_ylabel("Projectile diameter, mm")
    axes[1].legend(loc="upper center", bbox_to_anchor=(-.1, -.16), ncols=2)
    save(fig, "04-validation-map")


def fig_exceedance():
    fig, axes = plt.subplots(1, 2, figsize=(14, 4.8), sharey=True)
    h = np.linspace(40, 180, 600)
    groups = [("Part I: bowl shape", val, ["Wide basin", "Custom #18"], [AMBER, TEAL]),
              ("Part II: toilet paper", two["val"], ["No paper", "1 sheet", "2 sheets"], [AMBER, BLUE, TEAL])]
    for ax, (title, v, names, cs) in zip(axes, groups):
        for w, n, c in zip(v, names, cs):
            ax.plot(h, 100 * (w[:, 0][:, None] > h).mean(0), color=c, lw=2.4, label=n)
        ax.axvline(97, color=CORAL, lw=1.2, ls=(0, (5, 4)))
        ax.text(99, 96, "97 mm line", color=CORAL)
        ax.set(title=title, xlabel="Height above the water, mm", xlim=(40, 180), ylim=(0, 102))
        ax.legend(loc="upper right", bbox_to_anchor=(1, .88))
    axes[0].set_ylabel("Drops that splash higher, %")
    save(fig, "05-exceedance")


def fig_positions():
    m = np.median(two["fit"][:, :, 0], 1)
    fig, ax = plt.subplots(figsize=(14, 4.6))
    ax.axhline(m[0], color=AMBER, lw=1.2, ls=(0, (5, 4)))
    ax.text(0, m[0] + .7, f"no paper, {m[0]:.1f} mm", color=AMBER, ha="center")
    for xs, ys, c, l in [(np.arange(-84, 85, 6), m[1:30], BLUE, "1 sheet, 29 positions"), (np.arange(-30, 31, 6), m[30:], TEAL, "2 sheets, 11 positions")]:
        ax.plot(xs, ys, "-o", color=c, lw=2, ms=5, label=l)
        k = ys.argmin()
        ax.scatter(xs[k], ys[k], s=190, facecolor="none", edgecolor=INK, lw=1.8, zorder=5)
        ax.annotate(f"{ys[k]:.1f} mm", (xs[k], ys[k]), (0, 22 if c == BLUE else -24), textcoords="offset points", ha="center", weight="bold")
    ax.set(title="Where should the paper go?", xlabel="Center of the paper from center of the bowl, mm", ylabel="Median peak height, mm", ylim=(61, 85), xlim=(-88, 88))
    ax.legend(loc="upper left", ncols=2)
    save(fig, "06-paper-position")


def fig_waterfall():
    v = two["val"][:, :, 0]
    fig, axes = plt.subplots(1, 2, figsize=(14, 4.8), sharey=True)
    for ax, t, n in zip(axes, v[1:], ["1 sheet", "2 sheets"]):
        d = np.sort(t - v[0])
        ax.bar(range(150), d, width=1, color=np.where(d < 0, TEAL, CORAL), lw=0)
        ax.axhline(0, color=INK, lw=1)
        k = int((d < 0).sum())
        ax.text(k / 2, 52, f"lower in {k}", color=TEAL, ha="center", weight="bold", fontsize=14)
        ax.text(148, -62, f"higher in {150 - k}", color=CORAL, ha="right", weight="bold", fontsize=14)
        ax.set(title=n, xticks=[], xlabel="150 identical drops, sorted", xlim=(-1, 150), ylim=(-135, 135))
        ax.grid(axis="x", visible=False)
    axes[0].set_ylabel("Change in peak vs. no paper, mm")
    save(fig, "08-paired-differences")


def fig_targets():
    rows = np.genfromtxt(root / "part-2-paper/target-hits.csv", delimiter=",", skip_header=1)
    hits = np.array([rows[rows[:, 0] == j][:, 2:].sum(0) for j in range(3)])
    fig, ax = plt.subplots(figsize=(14, 3.4))
    ax.imshow(hits, cmap=LinearSegmentedColormap.from_list("hits", [PANEL, "#7b3b45", CORAL]), aspect="auto", vmin=0, vmax=6)
    for (r, c), n in np.ndenumerate(hits):
        ax.text(c, r, int(n), ha="center", va="center", fontsize=16, weight="bold", color=INK if n else DIM)
    ax.set(xticks=range(9), xticklabels=[f"{x} mm" for x in range(80, 161, 10)], yticks=range(3), yticklabels=["No paper", "1 sheet", "2 sheets"],
           xlabel="Where the eggplant hangs, from center of the bowl", title="Eggplants hit, out of 150 drops")
    ax.grid(False)
    ax.tick_params(length=0)
    save(fig, "09-eggplant-hits")


def fig_folding():
    rows = np.genfromtxt(root / "part-2-paper/folding.csv", delimiter=",", names=True)
    fig, ax = plt.subplots(figsize=(14, 4.2))
    for n, c in [(1, BLUE), (2, TEAL)]:
        r = rows[rows["sheets"] == n]
        ax.plot(r["time_ms"], r["horizontal_span_mm"], color=c, lw=2.4, label=f"{n} sheet{'s' * (n > 1)}")
    ax.set(title="How wide the paper stays while it folds, drop 66", xlabel="Time after release, ms", ylabel="Horizontal span, mm", xlim=(0, 510), ylim=(0, 225))
    ax.legend(loc="lower left")
    save(fig, "10-folding")


def fig_builds():
    with open(root / "checks/compiler_check.csv") as f:
        rows = list(csv.DictReader(f))
    builds = list(dict.fromkeys(r["build"] for r in rows))
    get = lambda part, b, setup, key: float(next(r for r in rows if r["part"] == part and r["build"] == b and r["setup"] == setup)[key])
    fig, axes = plt.subplots(1, 2, figsize=(14, 4.4))
    y = np.arange(len(builds))[::-1]
    a, b = ([get("1", k, s, "high_splashes") for k in builds] for s in ["Wide basin", "Custom #18"])
    axes[0].hlines(y, b, a, color=GRID, lw=5)
    axes[0].scatter(a, y, s=130, color=AMBER, label="Wide basin", zorder=3)
    axes[0].scatter(b, y, s=130, color=TEAL, label="Custom #18", zorder=3)
    axes[0].set(title="High splashes in 120 drops", xlim=(0, 24), xlabel="Count", yticks=y, yticklabels=builds)
    for s, c in [("1 sheet", BLUE), ("2 sheets", TEAL)]:
        axes[1].scatter([100 * get("2", k, s, "lower_than_control") / 150 for k in builds], y, s=130, color=c, label=s, zorder=3)
    axes[1].axvline(50, color=CORAL, lw=1.2, ls=(0, (5, 4)))
    axes[1].text(49.2, len(builds) - .62, "coin flip", color=CORAL, ha="right")
    axes[1].set(title="Drops where paper lowered the splash", xlim=(40, 100), ylim=(-.5, len(builds) - .3), xlabel="Share of 150 drops, %", yticks=y, yticklabels=[])
    axes[0].set_ylim(-.5, len(builds) - .3)
    for ax in axes:
        ax.legend(loc="upper center", bbox_to_anchor=(.5, -.17), ncols=2)
    save(fig, "11-compiler-check")


def record(source, values, strip):
    """Compile a solver, replay one drop and read back every saved marker."""
    with tempfile.TemporaryDirectory() as tmp:
        exe, out = Path(tmp) / "solver", Path(tmp) / "frames"
        subprocess.run(["g++", "-std=c++17", "-O3", "-ffast-math", str(source), "-o", str(exe)], check=True)
        peak = float(subprocess.check_output([exe, out], input=" ".join(map(str, values)).encode()).split()[0])
        raw = out.read_bytes()
    n = np.frombuffer(raw, "i4", 1)[0]
    at, ids = 4, np.array([], int)
    if strip:
        m = np.frombuffer(raw, "i4", 1, at)[0]
        ids = np.frombuffer(raw, "i4", m, at + 4)
        at += 4 + 4 * m
    data = np.frombuffer(raw, "f4", offset=at).reshape(-1, 1 + 4 * n)
    return data[:, 0], data[:, 1:].reshape(len(data), n, 4), ids, peak


def replay(rows, times, name):
    fig, axes = plt.subplots(len(rows), len(times), figsize=(3.1 * len(times), 2.75 * len(rows)), gridspec_kw=dict(wspace=.05, hspace=.07))
    for r, (label, color, profile, x0, radius, step, (by, p, ids, peak)) in enumerate(rows):
        for c, ms in enumerate(times):
            ax, k = axes[r, c], min(int(round(ms / step)), len(by) - 1)
            bowl_axes(ax, profile, water=False)
            f = p[k]
            dots = ax.scatter(f[:, 0], f[:, 1], c=np.hypot(f[:, 2], f[:, 3]) / 1000, cmap=SPEED, vmin=0, vmax=1.8, s=3.2, lw=0)
            ax.add_patch(Circle((x0, by[k]), radius, facecolor="#b5713c", edgecolor="#5f3517", lw=1.2, zorder=4))
            if len(ids):
                q = f[ids]
                ax.plot(q[:, 0], q[:, 1], color="white", lw=2.8, zorder=5, solid_capstyle="round")
            ax.axhline(197, color=CORAL, lw=1, ls=(0, (4, 4)), zorder=1)
            if r == 0:
                ax.set_title(f"{ms} ms", loc="center", color=DIM)
            if c == 0:
                ax.text(-.06, .5, label, transform=ax.transAxes, rotation=90, ha="center", va="center", weight="bold", fontsize=14, color=color)
        axes[r, -1].text(1.05, .5, f"{peak:.0f}", transform=axes[r, -1].transAxes, ha="left", va="center", fontsize=26, weight="bold", color=CORAL if peak > 97 else TEAL)
        axes[r, -1].text(1.05, .36, "mm peak", transform=axes[r, -1].transAxes, ha="left", va="center", color=DIM)
    bar = fig.colorbar(dots, ax=axes, orientation="horizontal", fraction=.035, pad=.035, aspect=50)
    bar.set_label("Water speed, m/s", color=DIM)
    bar.outline.set_visible(False)
    save(fig, name)


def flow_figures():
    rng = np.random.default_rng(1791)
    xs, rs = rng.uniform(-20, 20, 120), rng.uniform(16, 32, 120)
    x, r = xs[13], rs[13]
    src = root / "part-1-bowls/solve.cpp"
    rows = [(n, c, pop[i], x, r, 6, record(src, [*pop[i], x, r], False)) for n, c, i in [("Wide basin", AMBER, 4), ("Custom #18", TEAL, 23)]]
    replay(rows, [204, 258, 318, 378, 450], "03-flow-bowls")
    rng = np.random.default_rng(219)
    xs, rs = rng.uniform(-22, 22, 150), rng.uniform(16, 32, 150)
    x, r = xs[65], rs[65]
    src = root / "part-2-paper/strip.cpp"
    rows = [(n, c, pop[0], x, r, 1.5, record(src, [*pop[0], x, r, center, 51 * k], True))
            for n, c, k, center in [("No paper", AMBER, 0, 0), ("1 sheet", BLUE, 1, 0), ("2 sheets", TEAL, 2, 6)]]
    replay(rows, [204, 258, 318, 378, 450], "07-flow-paper")


if __name__ == "__main__":
    fig_profiles(); fig_leaderboard(); fig_validation_map(); fig_exceedance(); fig_positions()
    fig_waterfall(); fig_targets(); fig_folding(); fig_builds()
    if "--flow" in sys.argv:
        flow_figures()
