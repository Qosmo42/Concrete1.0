"""Plot the verified complete three-arm experiment. All plotted times are in milliseconds."""

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from summarize_stage5_arm142 import ARMS, RUN, SEEDS, read


INK, SOFT, GRID = "#12263B", "#425D71", "#DEE7EA"
COLORS = ("#425D86", "#057869", "#BD552D")
TEXT = ["Arm 1    FP16 反卷积", "Arm 4    FP16 GEMM", "Arm 2    FP8 GEMM"]
KEYS = ("delta1", "delta2", "total", "delta2_minus_delta1")
LABELS = ["Δ1    FP16 图改写", "Δ2    FP8 路径", "总收益    Arm 1 → 2", "阶段差    Δ2 − Δ1"]
PHASE = (COLORS[1], COLORS[2], COLORS[0], "#725588")
plt.rcParams.update(
    {
        "font.family": ["DejaVu Sans", "Noto Sans CJK JP"],
        "font.size": 11,
        "text.color": INK,
        "xtick.color": SOFT,
        "ytick.color": INK,
        "axes.labelcolor": SOFT,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "axes.spines.left": False,
        "axes.spines.bottom": False,
        "xtick.major.size": 0,
        "ytick.major.size": 0,
        "axes.axisbelow": True,
    }
)


def header(fig, title, note):
    fig.text(0.055, 0.93, title, fontsize=19, weight="bold", va="top")
    fig.text(0.055, 0.845, note, fontsize=11, color=SOFT, va="top")


def save(fig, path):
    fig.savefig(RUN / path, dpi=160, facecolor="white")
    plt.close(fig)


def latency(stats):
    fig, ax = plt.subplots(figsize=(10, 5.25))
    fig.subplots_adjust(left=0.125, bottom=0.22, top=0.745, right=0.96)
    header(
        fig,
        "完整策略延迟  /  无插桩闭环",
        "每组 50 个配对 seed，共 2,500 次同步预测。点的位置表示延迟，越靠左越快。",
    )
    values = np.array([[stats["pooled"][a][k] for k in ("mean_ms", "p95_ms", "p99_ms")] for a in ARMS])
    extent = np.ptp(values)
    for i, (name, color, times) in enumerate(zip(TEXT, COLORS, values)):
        y = np.arange(3) + (i - 1) * 0.25
        ax.scatter(times, y, color=color, s=70, label=name, zorder=4)
        for x, h in zip(times, y):
            ax.annotate(
                f"{x:.3f}",
                (x, h),
                xytext=(10, 0),
                textcoords="offset points",
                va="center",
                color=color,
                weight="bold",
                fontsize=10,
            )
    ax.set_xlim(values.min() - 0.075 * extent, values.max() + 0.16 * extent)
    ax.set_yticks([0, 1, 2], ["Mean", "P95", "P99"], weight="bold")
    ax.set_ylim(2.52, -0.52)
    for line in [0.5, 1.5]:
        ax.axhline(line, color=GRID)
    ax.grid(axis="x", color=GRID, lw=0.75)
    ax.set_xlabel("完整预测延迟（ms）", labelpad=7)
    fig.legend(frameon=False, loc="lower center", bbox_to_anchor=(0.51, 0.01), ncols=3, handletextpad=0.25)
    save(fig, "latency.png")


def gpu():
    med = [read(RUN / a / "profile/trace-summary.json")["median_of_traced_calls"]["target"] for a in ARMS]
    fig, ax = plt.subplots(figsize=(10, 5.25))
    fig.subplots_adjust(left=0.24, bottom=0.23, top=0.735, right=0.94)
    header(
        fig,
        "目标子图 GPU 累计时间  /  Nsight Systems",
        "每次回放含十步去噪，取五次中位数。圆点标出子图内的核心计算，菱形标出独立权重填充。",
    )
    for i, row in enumerate(med):
        total, core, pad = (row[k]["summed_ms"] for k in ("subgraph", "core", "weight_pad"))
        ax.barh(i, total, height=0.53, color=COLORS[i], alpha=0.19)
        ax.vlines(total, i - 0.265, i + 0.265, color=COLORS[i], lw=3)
        ax.annotate(
            f"{total:.4f}",
            (total, i),
            xytext=(9, 0),
            textcoords="offset points",
            va="center",
            weight="bold",
            color=COLORS[i],
        )
        ax.scatter(core, i, color=COLORS[i], s=78, zorder=4)
        if pad:
            ax.scatter(pad, i, marker="D", color=INK, s=53, zorder=4)
    ax.grid(axis="x", color=GRID, lw=0.75)
    ax.set_xlim(0, max(t["subgraph"]["summed_ms"] for t in med) * 1.165)
    ax.set_yticks(range(3), TEXT, ha="right")
    ax.set_ylim(2.48, -0.48)
    ax.set_xlabel("完整子图内核耗时之和（ms）", labelpad=6)
    fig.text(
        0.055,
        0.045,
        "条长含共享输出融合核。核心与填充各自取中位数，标记无需相加。此图不代表无插桩延迟。",
        color=SOFT,
        fontsize=10,
    )
    save(fig, "target-gpu.png")


def savings(stats):
    fig, ax = plt.subplots(figsize=(10, 5.25))
    fig.subplots_adjust(left=0.237, bottom=0.2, top=0.724, right=0.71)
    header(
        fig,
        "两阶段收益与总收益  /  无插桩闭环",
        "点为均值差，线为按 seed 配对重采样 10,000 次的 95% 置信区间。前三行正值表示加速。",
    )
    ax.axvline(0, color=SOFT, lw=1.25)
    for i, (key, color) in enumerate(zip(KEYS, PHASE)):
        est = stats["comparisons"][key]["mean_ms"]
        value, (lo, hi) = est["value"], est["ci95"]
        ax.hlines(i, lo, hi, color=color, lw=3)
        ax.vlines([lo, hi], i - 0.075, i + 0.075, color=color, lw=1.5)
        ax.scatter(value, i, s=76, color=color, edgecolor="white", zorder=4)
        ax.text(
            1.025,
            i,
            f"{value:+.3f}   [{lo:+.3f}, {hi:+.3f}]",
            transform=ax.get_yaxis_transform(),
            color=color,
            fontsize=10.5,
            va="center",
            weight="bold",
        )
    ax.axhline(2.5, ls="--", lw=1.2, color=GRID)
    ax.grid(axis="x", color=GRID, lw=0.75)
    ax.set_yticks(range(4), LABELS)
    ax.set_ylim(3.5, -0.5)
    ax.set_xlabel("配对均值差（ms）", labelpad=6)
    fig.text(
        0.055,
        0.04,
        "阶段差小于 0 表示图改写收益较大，大于 0 表示 FP8 路径收益较大。需结合区间判断显著性。",
        color=SOFT,
        fontsize=10,
    )
    save(fig, "savings.png")


def by_seed(stats):
    fig, axes = plt.subplots(3, 1, figsize=(11, 7.15), sharex=True, sharey=True)
    fig.subplots_adjust(left=0.1, bottom=0.14, top=0.77, right=0.956, hspace=0.4)
    header(
        fig,
        "逐 seed 配对延迟差  /  无插桩闭环",
        "每个点为同一 seed 下两组各 50 次预测的均值差。虚线为零，实线和色带表示跨 seed 均值及其 95% 置信区间。",
    )
    x = np.array(SEEDS) - SEEDS[0]
    for i, ax in enumerate(axes):
        record = stats["comparisons"][KEYS[i]]
        value, (lo, hi) = record["mean_ms"]["value"], record["mean_ms"]["ci95"]
        color = PHASE[i]
        ax.axhspan(lo, hi, color=color, alpha=0.17, lw=0)
        ax.axhline(value, color=color, lw=1.1)
        ax.axhline(0, color=INK, lw=1, ls="--")
        ax.scatter(
            x, record["per_seed_mean_ms"], color=color, edgecolors="white", linewidths=0.6, s=29, zorder=3
        )
        ax.set_title(LABELS[i], loc="left", fontsize=11, color=color, weight="bold")
        ax.set_title(f"{value:+.3f} ms    [{lo:+.3f}, {hi:+.3f}]", loc="right", color=SOFT, fontsize=10)
        ax.grid(axis="y", lw=0.6, color=GRID)
        ax.set_xlim(-0.7, 49.7)
    axes[-1].set_xticks([*range(0, 46, 5), 49])
    axes[-1].set_xlabel("seed − 4300000", labelpad=6)
    fig.text(0.023, 0.46, "节省时间（ms）", rotation=90, ha="center", va="center", color=SOFT)
    save(fig, "paired-seeds.png")


if __name__ == "__main__":
    result = read(RUN / "paired-metrics.json")
    if result["seeds"] != SEEDS or result["draws"] != 10000 or result["verified_episodes"] != 150:
        raise ValueError("Plots require the full paired cohort")
    latency(result)
    gpu()
    savings(result)
    by_seed(result)
