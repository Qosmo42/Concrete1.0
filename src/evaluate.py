"""All reported numbers, computed from the saved logits only."""
import argparse
import csv
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from scipy.optimize import minimize_scalar
from sklearn.metrics import confusion_matrix, f1_score

from common import CLASSES

K = len(CLASSES)
B = 2000            # bootstrap iterations
TARGET_ACC = 0.95   # selective prediction: accuracy we want on the predictions we keep
OUT = Path("results")


# ---------- loading ----------
def load_logits(path):
    rows = list(csv.DictReader(open(path)))
    files = [r["file"] for r in rows]
    y = np.array([int(r["y"]) for r in rows])
    z = np.array([[float(r[f"logit_{c}"]) for c in CLASSES] for r in rows])
    order = np.argsort(files)  # same order in every run, so predictions are paired
    return [files[i] for i in order], y[order], z[order]


def load_runs(run_dirs, split):
    files, y, zs = None, None, []
    for d in run_dirs:
        f, yy, z = load_logits(Path(d) / f"{split}_logits.csv")
        if files is None:
            files, y = f, yy
        assert f == files, "runs must contain the same images"
        zs.append(z)
    return files, y, np.stack(zs)  # zs: (seeds, n, K)


# ---------- metrics ----------
def softmax(z, T=1.0):
    z = z / T
    z = z - z.max(-1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(-1, keepdims=True)


def macro_f1(y, pred):
    return f1_score(y, pred, average="macro", labels=range(K), zero_division=0)


def nll(z, y, T):
    p = softmax(z, T)
    return -np.mean(np.log(p[np.arange(len(y)), y] + 1e-12))


def fit_temperature(z_val, y_val):
    """Temperature T > 0 minimising validation NLL; it rescales logits and keeps the argmax."""
    res = minimize_scalar(lambda logT: nll(z_val, y_val, np.exp(logT)),
                          bounds=(-3, 3), method="bounded")
    return float(np.exp(res.x))


def ece(p, y, n_bins=15):
    """Expected calibration error: bin by confidence, average |accuracy - confidence|."""
    conf, pred = p.max(1), p.argmax(1)
    correct = (pred == y).astype(float)
    edges = np.linspace(0, 1, n_bins + 1)
    total = 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (conf > lo) & (conf <= hi)
        if m.any():
            total += m.mean() * abs(correct[m].mean() - conf[m].mean())
    return float(total)


def reliability_points(p, y, n_bins=15):
    conf, correct = p.max(1), (p.argmax(1) == y).astype(float)
    edges = np.linspace(0, 1, n_bins + 1)
    mids, accs, counts = [], [], []
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (conf > lo) & (conf <= hi)
        if m.any():
            mids.append(conf[m].mean())
            accs.append(correct[m].mean())
            counts.append(int(m.sum()))
    return mids, accs, counts


def coverage_curve(p, y):
    """For each threshold t: coverage = share with confidence >= t, accuracy on that share."""
    conf, correct = p.max(1), (p.argmax(1) == y)
    ts = np.unique(np.concatenate([[0.0], conf]))
    cov = np.array([(conf >= t).mean() for t in ts])
    acc = np.array([correct[conf >= t].mean() if (conf >= t).any() else np.nan for t in ts])
    return ts, cov, acc


def choose_threshold(p_val, y_val):
    """Smallest confidence threshold whose VALIDATION selective accuracy reaches TARGET_ACC."""
    ts, cov, acc = coverage_curve(p_val, y_val)
    ok = np.where(acc >= TARGET_ACC)[0]
    return float(ts[ok[0]]) if len(ok) else float(ts[-1])


def ci(a):
    return [float(np.percentile(a, 2.5)), float(np.percentile(a, 97.5))]


# ---------- bootstrap ----------
def seed_mean_f1(y, zs, idx):
    return np.mean([macro_f1(y[idx], z[idx].argmax(1)) for z in zs])


def paired_bootstrap(y, zs_a, zs_b, rng, clusters=None):
    """CI of [mean-over-seeds macro-F1 of A] - [same for B], resampling the SAME test photos
    for both models. With clusters, whole bursts are resampled instead of single photos."""
    n = len(y)
    if clusters is not None:
        ids = np.unique(clusters)
        members = {c: np.where(clusters == c)[0] for c in ids}
    diffs = []
    for _ in range(B):
        if clusters is None:
            idx = rng.integers(0, n, n)
        else:
            idx = np.concatenate([members[c] for c in rng.choice(ids, len(ids))])
        diffs.append(seed_mean_f1(y, zs_a, idx) - seed_mean_f1(y, zs_b, idx))
    return np.array(diffs)


def domain_drop_bootstrap(y_val, zs_val, y_test, zs_test, rng):
    """val macro-F1 - phone macro-F1, resampling val and phone sets independently."""
    d = []
    for _ in range(B):
        iv = rng.integers(0, len(y_val), len(y_val))
        it = rng.integers(0, len(y_test), len(y_test))
        d.append(seed_mean_f1(y_val, zs_val, iv) - seed_mean_f1(y_test, zs_test, it))
    return np.array(d)


# ---------- plots ----------
def plot_reliability(p_before, p_after, y, title, path):
    fig, ax = plt.subplots(figsize=(4.2, 4.2))
    ax.plot([0, 1], [0, 1], color="#999", lw=1, ls="--", label="perfect")
    for p, lab, col in [(p_before, "before T", "#d1495b"), (p_after, "after T", "#00798c")]:
        m, a, _ = reliability_points(p, y)
        ax.plot(m, a, marker="o", color=col, label=f"{lab} (ECE {ece(p, y):.3f})")
    ax.set_xlabel("confidence")
    ax.set_ylabel("accuracy")
    ax.set_title(title, fontsize=10)
    ax.legend(fontsize=8, frameon=False)
    fig.tight_layout()
    fig.savefig(path, dpi=150)
    plt.close(fig)


def plot_coverage(curves, threshold, path):
    fig, ax = plt.subplots(figsize=(5, 3.6))
    for (ts, cov, acc), lab, col in curves:
        ax.plot(cov, acc, label=lab, color=col)
    for (ts, cov, acc), lab, col in curves:
        i = np.searchsorted(ts, threshold)
        i = min(i, len(ts) - 1)
        ax.scatter([cov[i]], [acc[i]], color=col, zorder=3)
    ax.axhline(TARGET_ACC, color="#999", ls="--", lw=1)
    ax.set_xlabel("coverage (share of photos answered)")
    ax.set_ylabel("accuracy on answered photos")
    ax.set_title(f"Selective prediction, threshold {threshold:.2f} (dots)", fontsize=10)
    ax.legend(fontsize=8, frameon=False)
    fig.tight_layout()
    fig.savefig(path, dpi=150)
    plt.close(fig)


def plot_confusion(y, pred, title, path):
    cm = confusion_matrix(y, pred, labels=range(K))
    fig, ax = plt.subplots(figsize=(5, 4.4))
    ax.imshow(cm, cmap="Blues")
    for i in range(K):
        for j in range(K):
            ax.text(j, i, cm[i, j], ha="center", va="center",
                    color="white" if cm[i, j] > cm.max() / 2 else "black", fontsize=8)
    ax.set_xticks(range(K), CLASSES, rotation=45, ha="right", fontsize=8)
    ax.set_yticks(range(K), CLASSES, fontsize=8)
    ax.set_xlabel("predicted")
    ax.set_ylabel("true")
    ax.set_title(title, fontsize=10)
    fig.tight_layout()
    fig.savefig(path, dpi=150)
    plt.close(fig)


# ---------- main ----------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scratch", nargs="+", required=True)
    ap.add_argument("--finetuned", nargs="+", required=True)
    ap.add_argument("--target", type=float, default=0.95,
                    help="selective accuracy to reach on VALIDATION when choosing the threshold")
    a = ap.parse_args()
    global TARGET_ACC
    TARGET_ACC = a.target
    OUT.mkdir(exist_ok=True)
    rng = np.random.default_rng(0)
    R = {"bootstrap_iterations": B, "target_selective_accuracy": TARGET_ACC}

    data = {}
    for name, runs in [("scratch", a.scratch), ("finetuned", a.finetuned)]:
        fv, yv, zv = load_runs(runs, "val")
        ft, yt, zt = load_runs(runs, "test")
        data[name] = (yv, zv, ft, yt, zt)
    files_t = data["scratch"][2]
    assert files_t == data["finetuned"][2]
    y_t = data["scratch"][3]
    manifest = {r["file"]: r for r in csv.DictReader(open("data/test/manifest.csv", encoding="utf-8"))}
    bursts = np.array([int(manifest[f]["burst_id"]) for f in files_t])
    R["n_val"], R["n_test"], R["n_test_bursts"] = len(data["scratch"][0]), len(y_t), len(np.unique(bursts))

    # 1) macro-F1 per seed, mean and std, on validation and phone test
    for name, (yv, zv, _, yt, zt) in data.items():
        v = [macro_f1(yv, z.argmax(1)) for z in zv]
        t = [macro_f1(yt, z.argmax(1)) for z in zt]
        R[name] = {"val_macro_f1_per_seed": v, "test_macro_f1_per_seed": t,
                   "val_macro_f1_mean": float(np.mean(v)), "val_macro_f1_std": float(np.std(v, ddof=1)),
                   "test_macro_f1_mean": float(np.mean(t)), "test_macro_f1_std": float(np.std(t, ddof=1)),
                   "test_per_class_f1_seed_mean": dict(zip(CLASSES, np.mean(
                       [f1_score(yt, z.argmax(1), average=None, labels=range(K), zero_division=0)
                        for z in zt], 0).round(4).tolist()))}

    # 2) MAIN comparison: fine-tuned minus scratch on the phone set, paired bootstrap
    zs_ft, zs_sc = data["finetuned"][4], data["scratch"][4]
    idx_all = np.arange(len(y_t))
    point = seed_mean_f1(y_t, zs_ft, idx_all) - seed_mean_f1(y_t, zs_sc, idx_all)
    d_photo = paired_bootstrap(y_t, zs_ft, zs_sc, rng)
    d_burst = paired_bootstrap(y_t, zs_ft, zs_sc, rng, clusters=bursts)
    R["main_comparison"] = {"metric": "phone macro-F1, finetuned - scratch (mean over seeds)",
                            "point": float(point), "ci95_photo_bootstrap": ci(d_photo),
                            "ci95_burst_bootstrap": ci(d_burst),
                            "share_of_bootstrap_diffs_le_0": float((d_photo <= 0).mean())}

    # 3) domain drop per model: val macro-F1 - phone macro-F1
    for name, (yv, zv, _, yt, zt) in data.items():
        dd = domain_drop_bootstrap(yv, zv, yt, zt, rng)
        R[name]["domain_drop_point"] = R[name]["val_macro_f1_mean"] - R[name]["test_macro_f1_mean"]
        R[name]["domain_drop_ci95"] = ci(dd)

    # 4) calibration: temperature fitted on validation only, per seed
    for name, (yv, zv, _, yt, zt) in data.items():
        cal = []
        for s, (z_v, z_t) in enumerate(zip(zv, zt)):
            T = fit_temperature(z_v, yv)
            cal.append({"seed_index": s, "T": T,
                        "ece_val_before": ece(softmax(z_v), yv), "ece_val_after": ece(softmax(z_v, T), yv),
                        "ece_test_before": ece(softmax(z_t), yt), "ece_test_after": ece(softmax(z_t, T), yt),
                        "nll_test_before": nll(z_t, yt, 1.0), "nll_test_after": nll(z_t, yt, T)})
            if s == 0:
                plot_reliability(softmax(z_v), softmax(z_v, T), yv, f"{name}: web validation (T={T:.2f})",
                                 OUT / f"reliability_{name}_val.png")
                plot_reliability(softmax(z_t), softmax(z_t, T), yt, f"{name}: phone test (T={T:.2f})",
                                 OUT / f"reliability_{name}_test.png")
        R[name]["calibration_per_seed"] = cal
        for k in ["T", "ece_val_before", "ece_val_after", "ece_test_before", "ece_test_after"]:
            R[name][f"{k}_mean"] = float(np.mean([c[k] for c in cal]))

    # 5) selective prediction for the fine-tuned model (calibrated), threshold from validation
    yv, zv, _, yt, zt = data["finetuned"]
    sel = []
    for s, (z_v, z_t) in enumerate(zip(zv, zt)):
        T = R["finetuned"]["calibration_per_seed"][s]["T"]
        pv, pt = softmax(z_v, T), softmax(z_t, T)
        thr = choose_threshold(pv, yv)
        keep_v, keep_t = pv.max(1) >= thr, pt.max(1) >= thr
        sel.append({"seed_index": s, "threshold": thr,
                    "val_coverage": float(keep_v.mean()),
                    "val_selective_acc": float((pv.argmax(1) == yv)[keep_v].mean()),
                    "test_coverage": float(keep_t.mean()),
                    "test_selective_acc": float((pt.argmax(1) == yt)[keep_t].mean()) if keep_t.any() else None,
                    "test_full_acc": float((pt.argmax(1) == yt).mean())})
        if s == 0:
            plot_coverage([(coverage_curve(pv, yv), "web validation", "#00798c"),
                           (coverage_curve(pt, yt), "phone test", "#d1495b")], thr,
                          OUT / "coverage_accuracy_finetuned.png")
    R["selective_finetuned"] = sel

    # 6) confusion matrices and the error list for the failure gallery (seed index 0)
    for name in data:
        plot_confusion(y_t, data[name][4][0].argmax(1), f"{name}, phone test (seed 0)",
                       OUT / f"confusion_{name}_test.png")
    T0 = R["finetuned"]["calibration_per_seed"][0]["T"]
    p0 = softmax(zs_ft[0], T0)
    with open(OUT / "errors.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["file", "true", "pred", "confidence", "burst_id", "cause"])
        for i in np.where(p0.argmax(1) != y_t)[0]:
            w.writerow([files_t[i], CLASSES[y_t[i]], CLASSES[p0[i].argmax()],
                        round(float(p0[i].max()), 3), bursts[i], ""])

    json.dump(R, open(OUT / "results.json", "w"), indent=2)
    write_md(R)
    print(open(OUT / "results.md").read())


def write_md(R):
    f, s, m = R["finetuned"], R["scratch"], R["main_comparison"]
    pct = lambda v: f"{100 * v:.1f}"
    rng = lambda c: f"[{pct(c[0])}, {pct(c[1])}]"
    lines = [
        f"# Results (n_val={R['n_val']}, n_test={R['n_test']} phone photos in {R['n_test_bursts']} bursts)",
        "",
        "| model | val macro-F1 | phone macro-F1 | domain drop (95% CI) | ECE phone before→after T | T |",
        "|---|---|---|---|---|---|",
    ]
    for name, r in [("scratch CNN", s), ("ResNet-18 fine-tuned", f)]:
        lines.append(f"| {name} | {pct(r['val_macro_f1_mean'])} ± {pct(r['val_macro_f1_std'])} | "
                     f"{pct(r['test_macro_f1_mean'])} ± {pct(r['test_macro_f1_std'])} | "
                     f"{pct(r['domain_drop_point'])} {rng(r['domain_drop_ci95'])} | "
                     f"{r['ece_test_before_mean']:.3f} → {r['ece_test_after_mean']:.3f} | {r['T_mean']:.2f} |")
    lines += ["", "Mean ± std over seeds, in macro-F1 points.", "",
              f"**Main comparison** (phone macro-F1, fine-tuned − scratch): {pct(m['point'])} points, "
              f"95% CI photo-level {rng(m['ci95_photo_bootstrap'])}, burst-level {rng(m['ci95_burst_bootstrap'])}.",
              "", "**Selective prediction (fine-tuned, calibrated, threshold chosen on validation):**", "",
              "| seed | threshold | val coverage | val acc | phone coverage | phone acc (answered) | phone acc (all) |",
              "|---|---|---|---|---|---|---|"]
    for r in R["selective_finetuned"]:
        ta = "—" if r["test_selective_acc"] is None else pct(r["test_selective_acc"])
        lines.append(f"| {r['seed_index']} | {r['threshold']:.3f} | {pct(r['val_coverage'])} | "
                     f"{pct(r['val_selective_acc'])} | {pct(r['test_coverage'])} | {ta} | {pct(r['test_full_acc'])} |")
    lines += ["", "**Per-class phone F1 (mean over seeds):**", "",
              "| class | scratch | fine-tuned |", "|---|---|---|"]
    for c in CLASSES:
        lines.append(f"| {c} | {pct(s['test_per_class_f1_seed_mean'][c])} | {pct(f['test_per_class_f1_seed_mean'][c])} |")
    open(OUT / "results.md", "w").write("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
