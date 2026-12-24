import sys, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from sim import compare
def plot(kw, params=None, out="cmp.png", days=4):
    r = compare(kw, params, days)
    fig, ax = plt.subplots(3, 1, figsize=(14, 9), sharex=True)
    for i, name in enumerate(["stock", "patched"]):
        m, log = r[name]
        t = [x[0] / 3600 for x in log]
        ax[i].plot(t, [x[3] for x in log], "k--", lw=1, label="zadana")
        ax[i].plot(t, [x[1] for x in log], label="T głowicy")
        ax[i].plot(t, [x[2] for x in log], alpha=.6, label="T pokoju")
        ax[i].set_title(f"{name}: {m}")
        ax[i].legend(loc="upper right"); ax[i].set_ylim(15, 25)
        ax[2].plot(t, [x[4] * 100 for x in log], label=name, alpha=.8)
    ax[2].set_ylabel("otwarcie %"); ax[2].legend()
    plt.tight_layout(); plt.savefig(out, dpi=80)
    return r
if __name__ == "__main__":
    plot(dict(x0=0.15, w=0.10))
