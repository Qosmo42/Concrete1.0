#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
sim_zno_tio2.py
================
Simulation-Driven Comparison of ZnO, TiO2, and ZnO/TiO2 Bilayer Memristive
Switching for Nanoscale Resistive Devices
(J. NanoSci. Adv. Mater., 2026)

PURE SIMULATION. A single canonical compact model (VTEAM, Kvatinsky et al.,
IEEE TCAS-II 62(8), 786-790, 2015, doi:10.1109/TCSII.2015.2433536) is used
here only as a TOOL.
No experimental device data are used; every material parameter comes from the
published literature (see PARAMS table below).  No model-vs-model comparison is
made (that is out of scope for this paper).

Outputs
-------
figures/figure1_iv_hysteresis.png     Fig. 1  steady-state I-V loops (TiO2 / ZnO / bilayer)
figures/figure2_bilayer_mechanism.png Fig. 2  layer-resolved bilayer mechanism (first cycle)
figures/figure3_multicycle.png        Fig. 3  multi-cycle convergence of the bilayer
figures/figure4_mobility_sweep.png    Fig. 4  ON/OFF ratio & SET voltage vs ionic mobility
figures/figure5_thickness_sweep.png   Fig. 5  ON/OFF ratio & loop area vs oxide thickness
results/table1_metrics.csv            Table 1 SET/RESET, ON/OFF, energy, loop area
results/multicycle.csv                per-cycle bilayer metrics (Fig. 3)
results/convergence.csv               time-step convergence check (Method)
results/summary.txt                   human-readable summary
(Fig. 6, the device-structure schematic, is drawn by make_schematic.py.)

Author: Fatih Gul.  Reproduce: `python3 code/sim_zno_tio2.py`
"""

import os
import csv
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
FIGDIR = os.path.join(ROOT, "figures")
RESDIR = os.path.join(ROOT, "results")
os.makedirs(FIGDIR, exist_ok=True)
os.makedirs(RESDIR, exist_ok=True)

# ----------------------------------------------------------------------------
# Literature-sourced material parameters (VTEAM compact-model form).
# These are representative ranges from published metal-oxide memristor studies;
# they are used as model INPUTS, not fitted to any in-house measurement.
#
#   TiO2  : Strukov et al., Nature 453, 80 (2008); Kvatinsky VTEAM (2015).
#           thin (D~10 nm), low R_off/R_on (~ 1e2), high ionic mobility.
#   ZnO   : e.g. Chang et al., ACS Nano 5, 7669 (2011); Huang et al.,
#           Nanoscale (ZnO RRAM) -> larger memory window (R_off/R_on ~ 1e3-1e4),
#           higher SET/RESET thresholds, lower effective ionic mobility.
#
# VTEAM state variable w in [w_on, w_off] (metres). Resistance is the linear
# (TEAM-style) interpolation R(w). Threshold-controlled drift:
#   dw/dt = k_on  * (v/v_on  - 1)^a_on  * fwin(w)   for v > v_on  (>0)
#         = k_off * (v/v_off - 1)^a_off * fwin(w)   for v < v_off (<0)
#         = 0                                        otherwise
# k_on, k_off scale with ionic mobility mu_v and field (mu_v / D), so the
# mobility / thickness sweeps below are physically grounded.
# ----------------------------------------------------------------------------

# Kinetic constant C in the normalised drift law  k = C * mu_v / D^2  [s^-1].
# With the state variable normalised to x in [0,1] (x = (w-w_on)/D), the drift
# rate carries units s^-1; since mu_v is in m^2 V^-1 s^-1 and D^2 in m^2, C has
# units of VOLT.  C = 40 V is a single calibration constant common to ALL
# configurations, fixed once so the nominal single-oxide cells switch within one
# quasi-static sweep.  With C fixed, mu_v and D vary the drift RATE only (they do
# NOT rescale R_on/R_off); the mobility and thickness sweeps therefore probe the
# switching KINETICS, not the intrinsic R_off/R_on window.
# Nominal rates:  k_TiO2 = 40*1e-14/(10e-9)^2 = 4.0e3 s^-1 ;
#                 k_ZnO  = 40*2.5e-15/(25e-9)^2 = 1.6e2 s^-1.
C_KIN = 40.0   # V

# --- stimulus / numerical settings (reported in the manuscript Method) ---
F_HZ = 1.0      # triangular sweep frequency -> period T = 1 s
N_PTS = 4000    # samples per cycle -> dt = T/N = 250 us
VAMP = 3.0      # sweep amplitude (V); sweep rate |dv/dt| = 4*VAMP/T = 12 V/s
X0 = 0.05       # initial internal state (both layers)
N_CYC = 1       # number of full triangular cycles

E_ON, E_OFF = 0.0, 1.0          # normalised state bounds (w_on, w_off) -> use D-scaled

PARAMS = {
    "TiO2": dict(
        R_on=1.0e2, R_off=3.8e4,      # ohm  (ON/OFF ~ 380)
        v_on=+0.6, v_off=-0.6,        # V    SET/RESET thresholds
        mu_v=1.0e-14,                 # m^2 V^-1 s^-1  (Strukov)
        D=10.0e-9,                    # m    oxide thickness
        a_on=3.0, a_off=3.0,
        color="tab:blue",
    ),
    "ZnO": dict(
        R_on=1.0e3, R_off=1.0e6,      # ohm  (ON/OFF ~ 1000)
        v_on=+1.2, v_off=-1.0,        # V    higher thresholds
        mu_v=2.5e-15,                 # m^2 V^-1 s^-1  (lower than TiO2)
        D=25.0e-9,                    # m
        a_on=3.0, a_off=3.0,
        color="tab:red",
    ),
}


# ----------------------------------------------------------------------------
# VTEAM single-layer element
# ----------------------------------------------------------------------------
def window(x, direction):
    """Biolek window (p=1): direction-dependent so the boundary the state is
    moving AWAY from does not lock (cures the terminal-state problem that a
    symmetric Joglekar window suffers at x=0/1).
        direction>0 (SET, x rising):  f = 1 - x^2        (free at x=0, slow at 1)
        direction<0 (RESET, x falling): f = 1 - (x-1)^2  (free at x=1, slow at 0)
    """
    if direction >= 0:
        return 1.0 - x ** 2
    return 1.0 - (x - 1.0) ** 2


def k_rates(p):
    """Drift-rate prefactors from ionic mobility and field (mu_v/D).
    Units chosen so that under a few-volt overdrive the state traverses
    [0,1] within a fraction of a sweep period (realistic switching speed)."""
    base = C_KIN * p["mu_v"] / (p["D"] ** 2)      # k = C*mu/D^2  [s^-1]
    k_on = +base
    k_off = -base
    return k_on, k_off


def dxdt(x, v, p):
    """Normalised state velocity dx/dt for VTEAM, x in [0,1]."""
    k_on, k_off = k_rates(p)
    if v > p["v_on"]:
        return k_on * (v / p["v_on"] - 1.0) ** p["a_on"] * window(x, +1)
    elif v < p["v_off"]:
        return k_off * (v / p["v_off"] - 1.0) ** p["a_off"] * window(x, -1)
    return 0.0


def resistance(x, p):
    """Linear (TEAM) R(x): x=0 -> R_off (depleted), x=1 -> R_on (conductive)."""
    return p["R_off"] + (p["R_on"] - p["R_off"]) * x


# ----------------------------------------------------------------------------
# Bilayer = two VTEAM elements (ZnO + TiO2) in SERIES.
# Same current through both; applied voltage divides by instantaneous R.
# Each layer keeps its own state x_zno, x_tio2.
# ----------------------------------------------------------------------------
def simulate(config, vamp=3.0, f=1.0, n=4000, x0=0.05, p_over=None, ncyc=1):
    """Run `ncyc` consecutive triangular-sweep periods WITHOUT reinitialising
    the internal state between cycles. Returns the LAST cycle's full trace
    (t, v, i, per-layer states, g_eff), and — when ncyc>1 — a 'cycles' list of
    per-cycle {v,i,g_eff,x1,x2} dicts and 'cycle1' (the first cycle) so that
    both first-cycle and steady-state metrics can be extracted.

    config: "TiO2", "ZnO", or "bilayer".
    p_over: optional dict of {layer: {param: value}} overrides (for sweeps).
    """
    T = 1.0 / f
    t = np.linspace(0.0, T, n)
    # symmetric triangular sweep 0 -> +vamp -> -vamp -> 0
    v = vamp * (2.0 / np.pi) * np.arcsin(np.sin(2.0 * np.pi * f * t))
    dt = t[1] - t[0]

    def getp(layer):
        p = dict(PARAMS[layer])
        if p_over and layer in p_over:
            p.update(p_over[layer])
        return p

    cycles = []
    if config in ("TiO2", "ZnO"):
        p = getp(config)
        x = x0
        for _c in range(ncyc):
            i = np.zeros(n); xs = np.zeros(n)
            for k in range(n):
                vk = v[k]; R = resistance(x, p); i[k] = vk / R
                x = np.clip(x + dxdt(x, vk, p) * dt, 0.0, 1.0); xs[k] = x
            cycles.append(dict(v=v, i=i, x1=xs, x2=None, g_eff=xs))
        last = cycles[-1]
        out = dict(t=t, v=v, i=last["i"], x1=last["x1"], x2=None, g_eff=last["g_eff"])
        if ncyc > 1:
            out["cycles"] = cycles; out["cycle1"] = cycles[0]
        return out

    elif config == "bilayer":
        pz, pt = getp("ZnO"), getp("TiO2")
        xz, xt = x0, x0
        R_off = pz["R_off"] + pt["R_off"]; R_on = pz["R_on"] + pt["R_on"]
        for _c in range(ncyc):
            i = np.zeros(n)
            xzs, xts = np.zeros(n), np.zeros(n); Rtot_arr = np.zeros(n)
            vz_arr, vt_arr = np.zeros(n), np.zeros(n)
            Rz_arr, Rt_arr = np.zeros(n), np.zeros(n)
            for k in range(n):
                vk = v[k]
                Rz, Rt = resistance(xz, pz), resistance(xt, pt); Rtot = Rz + Rt
                ik = vk / Rtot; i[k] = ik; Rtot_arr[k] = Rtot
                Rz_arr[k], Rt_arr[k] = Rz, Rt
                vz, vt = ik * Rz, ik * Rt; vz_arr[k], vt_arr[k] = vz, vt
                xz = np.clip(xz + dxdt(xz, vz, pz) * dt, 0.0, 1.0)
                xt = np.clip(xt + dxdt(xt, vt, pt) * dt, 0.0, 1.0)
                xzs[k], xts[k] = xz, xt
            g_eff = np.clip((1.0 / Rtot_arr - 1.0 / R_off) / (1.0 / R_on - 1.0 / R_off), 0.0, 1.0)
            cycles.append(dict(v=v, i=i, x1=xzs, x2=xts, g_eff=g_eff,
                               vz=vz_arr, vt=vt_arr, Rz=Rz_arr, Rt=Rt_arr))
        last = cycles[-1]; i = last["i"]; xzs = last["x1"]; xts = last["x2"]
        g_eff = last["g_eff"]; vz_arr = last["vz"]; vt_arr = last["vt"]
        Rz_arr = last["Rz"]; Rt_arr = last["Rt"]
        if ncyc > 1:
            _bilayer_extra = dict(cycles=cycles, cycle1=cycles[0])
        else:
            _bilayer_extra = {}
        return dict(t=t, v=v, i=i, x1=xzs, x2=xts, g_eff=g_eff,
                    vz=vz_arr, vt=vt_arr, Rz=Rz_arr, Rt=Rt_arr, **_bilayer_extra)

    raise ValueError(config)


# ----------------------------------------------------------------------------
# Metrics
# ----------------------------------------------------------------------------
def loop_area(v, i):
    """Signed area enclosed by the I-V hysteresis loop (shoelace).
    A geometric measure of how 'open' the pinched loop is (memory window)."""
    return 0.5 * abs(np.sum(v * np.roll(i, -1) - np.roll(v, -1) * i))


def cycle_energy(res, dt):
    """Energy dissipated per switching cycle, E = ∮ v·i dt  (Joule).
    This is the physically correct dissipation; reported normalised across
    configurations (the absolute value scales with the arbitrary sweep period,
    but the ratio between cells is meaningful and parameter-independent)."""
    return float(np.sum(res["v"] * res["i"]) * dt)


def onoff_ratio(res):
    """R_off/R_on actually realised over the sweep (max|V|/I window)."""
    v, i = res["v"], res["i"]
    R = np.abs(np.divide(v, i, out=np.full_like(v, np.nan), where=np.abs(i) > 1e-15))
    R = R[np.isfinite(R)]
    if R.size == 0:
        return np.nan
    return np.nanmax(R) / np.nanmin(R)


def _eff_state(res):
    """Effective device conductance state in [0,1] (1=ON). For single layers
    this is x1; for the bilayer it is the normalised total conductance, which
    is what an external measurement actually sees."""
    if res["x2"] is None:
        return res["x1"]
    # bilayer: combine the two layer resistances, normalise to [0,1]
    return res["g_eff"]


def set_reset_voltages(res):
    """SET / RESET voltages read where the device state crosses the midpoint
    (x=0.5) on the rising-positive and falling-negative branches respectively
    — the physical definition of the switching voltage, robust to the rails."""
    v = res["v"]
    g = _eff_state(res)

    def cross(mask, target, rising):
        idx = np.where(mask)[0]
        if idx.size < 2:
            return np.nan
        # first index where state passes through `target` in the requested dir
        for a, b in zip(idx[:-1], idx[1:]):
            if rising and g[a] < target <= g[b]:
                return v[b]
            if (not rising) and g[a] >= target > g[b]:
                return v[b]
        return np.nan

    n = len(v)
    pos_half = np.zeros(n, bool); pos_half[: n // 2] = v[: n // 2] > 0.0
    neg_half = np.zeros(n, bool); neg_half[n // 2:] = v[n // 2:] < 0.0
    v_set = cross(pos_half, 0.5, rising=True)    # switching ON during +V sweep
    v_reset = cross(neg_half, 0.5, rising=False)  # switching OFF during -V sweep
    return v_set, v_reset


# ----------------------------------------------------------------------------
# Main: figures + table
# ----------------------------------------------------------------------------
def main():
    configs = ["TiO2", "ZnO", "bilayer"]
    labels = {"TiO2": "TiO$_2$", "ZnO": "ZnO", "bilayer": "ZnO/TiO$_2$ bilayer"}
    colors = {"TiO2": "tab:blue", "ZnO": "tab:red", "bilayer": "tab:green"}
    plt.rcParams.update({"font.size": 12, "axes.labelsize": 13,
                         "axes.titlesize": 13, "legend.fontsize": 11,
                         "xtick.labelsize": 11, "ytick.labelsize": 11})

    NCYC = 8   # consecutive cycles; last cycle = steady state
    runs = {c: simulate(c, vamp=VAMP, ncyc=NCYC) for c in configs}  # last cycle = steady state

    # ---- Figure 1: I-V hysteresis (steady-state / last cycle) --------------
    fig, axes = plt.subplots(1, 3, figsize=(12, 3.8), constrained_layout=True)
    for ax, c in zip(axes, configs):
        r = runs[c]
        ax.plot(r["v"], r["i"] * 1e3, color=colors[c], lw=1.8)
        ax.set_title(labels[c])
        ax.set_xlabel("Voltage (V)")
        ax.set_ylabel("Current (mA)")
        ax.axhline(0, color="0.7", lw=0.6)
        ax.axvline(0, color="0.7", lw=0.6)
        ax.grid(alpha=0.25)
    fig.savefig(os.path.join(FIGDIR, "figure1_iv_hysteresis.png"), dpi=300)
    plt.close(fig)

    # ---- Table 1: metrics -----------------------------------------------
    dt = runs["TiO2"]["t"][1] - runs["TiO2"]["t"][0]
    E_ref = cycle_energy(runs["TiO2"], dt)   # normalise energy to TiO2 = 1
    rows = []
    for c in configs:
        r = runs[c]
        v_set, v_reset = set_reset_voltages(r)
        rows.append(dict(
            config=c,
            v_set_V=round(float(v_set), 3),
            v_reset_V=round(float(v_reset), 3),
            onoff_ratio=round(float(onoff_ratio(r)), 1),
            loop_area_au=float(loop_area(r["v"], r["i"])),
            energy_rel=round(cycle_energy(r, dt) / E_ref, 3),
        ))
    with open(os.path.join(RESDIR, "table1_metrics.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)

    # ---- Figure 4: ionic-mobility sweep (kinetic knob) ---------------------
    # two panels: (a) ON/OFF ratio, (b) SET voltage — configs by colour, so
    # configurations distinguished by colour.
    mu_factors = np.logspace(-1, 1, 11)   # 0.1x .. 10x nominal mobility
    on_m = {c: [] for c in configs}; vs_m = {c: [] for c in configs}
    for mf in mu_factors:
        over = {L: {"mu_v": PARAMS[L]["mu_v"] * mf} for L in ("TiO2", "ZnO")}
        for c in configs:
            r = simulate(c, vamp=VAMP, p_over=over, ncyc=NCYC)   # steady state
            on_m[c].append(onoff_ratio(r)); vs_m[c].append(set_reset_voltages(r)[0])
    fig, (axa, axb) = plt.subplots(1, 2, figsize=(11, 4.2), constrained_layout=True)
    for c in configs:
        axa.loglog(mu_factors, on_m[c], "o-", color=colors[c], lw=1.8, label=labels[c])
        axb.semilogx(mu_factors, vs_m[c], "s-", color=colors[c], lw=1.8, label=labels[c])
    axa.set_xlabel(r"Ionic-mobility factor $\mu/\mu_0$"); axa.set_ylabel("ON/OFF ratio")
    axb.set_xlabel(r"Ionic-mobility factor $\mu/\mu_0$"); axb.set_ylabel("SET voltage (V)")
    axa.set_title("(a) ON/OFF ratio"); axb.set_title("(b) SET voltage")
    for ax in (axa, axb): ax.grid(alpha=0.25); ax.legend()
    fig.savefig(os.path.join(FIGDIR, "figure4_mobility_sweep.png"), dpi=300)
    plt.close(fig)

    # ---- Figure 5: thickness sweep (kinetic knob; drift rate ~ 1/D^2) ------
    d_factors = np.linspace(0.5, 2.0, 10)   # 0.5x .. 2x nominal thickness
    on_d = {c: [] for c in configs}; ar_d = {c: [] for c in configs}
    for df in d_factors:
        over = {L: {"D": PARAMS[L]["D"] * df} for L in ("TiO2", "ZnO")}
        for c in configs:
            r = simulate(c, vamp=VAMP, p_over=over, ncyc=NCYC)   # steady state
            on_d[c].append(onoff_ratio(r)); ar_d[c].append(loop_area(r["v"], r["i"]))
    fig, (axa, axb) = plt.subplots(1, 2, figsize=(11, 4.2), constrained_layout=True)
    for c in configs:
        axa.semilogy(d_factors, on_d[c], "o-", color=colors[c], lw=1.8, label=labels[c])
        axb.plot(d_factors, np.array(ar_d[c]) * 1e3, "s-", color=colors[c], lw=1.8, label=labels[c])
    axa.set_xlabel(r"Oxide-thickness factor $D/D_0$"); axa.set_ylabel("ON/OFF ratio")
    axb.set_xlabel(r"Oxide-thickness factor $D/D_0$"); axb.set_ylabel("Loop area (a.u., ×10$^{-3}$)")
    axa.set_title("(a) ON/OFF ratio"); axb.set_title("(b) hysteresis-loop area")
    for ax in (axa, axb): ax.grid(alpha=0.25); ax.legend()
    fig.savefig(os.path.join(FIGDIR, "figure5_thickness_sweep.png"), dpi=300)
    plt.close(fig)

    # ---- Figure 2: bilayer mechanism (per-layer V, R, x over the FIRST cycle) --
    rb = runs["bilayer"]["cycle1"]; t = runs["bilayer"]["t"]; vv = rb["v"]
    fig, (a1, a2, a3) = plt.subplots(1, 3, figsize=(13, 4.2), constrained_layout=True)
    a1.plot(t, vv, "k-", lw=1.4, label="applied $v$")
    a1.plot(t, rb["vz"], color="tab:red", lw=1.6, label="$v_{ZnO}$")
    a1.plot(t, rb["vt"], color="tab:blue", lw=1.6, label="$v_{TiO_2}$")
    a1.axhline(PARAMS["ZnO"]["v_on"], color="tab:red", ls=":", lw=1)
    a1.axhline(PARAMS["TiO2"]["v_on"], color="tab:blue", ls=":", lw=1)
    a1.set_ylabel("Voltage (V)"); a1.set_xlabel("Time (s)")
    a1.set_title("(a) applied and per-layer voltages"); a1.legend(fontsize=9)
    a2.semilogy(t, rb["Rz"], color="tab:red", lw=1.6, label="$R_{ZnO}$")
    a2.semilogy(t, rb["Rt"], color="tab:blue", lw=1.6, label="$R_{TiO_2}$")
    a2.set_ylabel(r"Resistance ($\Omega$)"); a2.set_xlabel("Time (s)")
    a2.set_title("(b) per-layer resistances"); a2.legend()
    a3.plot(t, rb["x1"], color="tab:red", lw=1.6, label="$x_{ZnO}$")
    a3.plot(t, rb["x2"], color="tab:blue", lw=1.6, label="$x_{TiO_2}$")
    a3.set_ylabel("Internal state $x$"); a3.set_xlabel("Time (s)")
    a3.set_title("(c) per-layer internal states"); a3.legend()
    for ax in (a1, a2, a3): ax.grid(alpha=0.25)
    fig.savefig(os.path.join(FIGDIR, "figure2_bilayer_mechanism.png"), dpi=300)
    plt.close(fig)

    # ---- time-step convergence numbers (text only, no figure) -----------
    Ns = [4000, 32000]
    conv = {c: dict(vset=[], onoff=[], energy=[]) for c in configs}
    for N in Ns:
        for c in configs:
            r = simulate(c, vamp=VAMP, n=N)
            dtN = r["t"][1] - r["t"][0]
            conv[c]["vset"].append(set_reset_voltages(r)[0])
            conv[c]["onoff"].append(onoff_ratio(r))
            conv[c]["energy"].append(cycle_energy(r, dtN))
    with open(os.path.join(RESDIR, "convergence.csv"), "w", newline="") as f:
        w = csv.writer(f); w.writerow(["config", "N", "v_set", "onoff", "energy"])
        for c in configs:
            for k, N in enumerate(Ns):
                w.writerow([c, N, round(conv[c]["vset"][k], 4),
                            round(conv[c]["onoff"][k], 1), conv[c]["energy"][k]])

    # ---- Figure 3: multi-cycle stability of the bilayer --------------------
    NC = 12
    mc = simulate("bilayer", vamp=VAMP, ncyc=NC)["cycles"]
    dtc = runs["bilayer"]["t"][1] - runs["bilayer"]["t"][0]
    Ecyc1 = cycle_energy({"v": mc[0]["v"], "i": mc[0]["i"]}, dtc)
    cyc = np.arange(1, NC + 1)
    setv, resv, oo, en = [], [], [], []
    for cd in mc:
        vs, vr = set_reset_voltages(cd)
        setv.append(vs); resv.append(abs(vr)); oo.append(onoff_ratio(cd))
        en.append(cycle_energy({"v": cd["v"], "i": cd["i"]}, dtc) / Ecyc1)
    fig, (m1, m2, m3) = plt.subplots(1, 3, figsize=(13, 4.0), constrained_layout=True)
    m1.plot(cyc, setv, "o-", color="tab:green", lw=1.8, label="SET")
    m1.plot(cyc, resv, "s--", color="tab:green", lw=1.8, label="|RESET|")
    m1.set_ylabel("Switching voltage (V)"); m1.set_title("(a) SET / |RESET| voltage"); m1.legend()
    m2.plot(cyc, oo, "o-", color="tab:green", lw=1.8, label="ON/OFF")
    m2b = m2.twinx()
    m2b.plot(cyc, en, "s--", color="tab:purple", lw=1.8, label="energy / cycle 1")
    m2.set_ylabel("ON/OFF ratio"); m2b.set_ylabel("Energy / cycle-1", color="tab:purple")
    m2.set_title("(b) ON/OFF ratio and dissipation")
    m3.plot(mc[0]["v"], mc[0]["i"] * 1e3, "k--", lw=1.4, label="cycle 1")
    m3.plot(mc[-1]["v"], mc[-1]["i"] * 1e3, color="tab:green", lw=1.8, label="steady state")
    m3.set_xlabel("Voltage (V)"); m3.set_ylabel("Current (mA)"); m3.set_title("(c) $I$–$V$: cycle 1 vs steady")
    m3.legend(); m3.axhline(0, color="0.7", lw=0.6); m3.axvline(0, color="0.7", lw=0.6)
    for ax in (m1, m2): ax.set_xlabel("Cycle number"); ax.grid(alpha=0.25)
    m3.grid(alpha=0.25)
    fig.savefig(os.path.join(FIGDIR, "figure3_multicycle.png"), dpi=300)
    plt.close(fig)
    # steady vs cycle-1 summary for the manuscript
    with open(os.path.join(RESDIR, "multicycle.csv"), "w", newline="") as f:
        w = csv.writer(f); w.writerow(["cycle", "set", "reset_abs", "onoff", "energy_rel_cyc1"])
        for k in range(NC):
            w.writerow([k + 1, round(setv[k], 4), round(resv[k], 4),
                        round(oo[k], 1), round(en[k], 4)])

    # ---- Summary --------------------------------------
    lines = ["Simulation summary", "=" * 40, ""]
    for row in rows:
        lines.append(
            f"{row['config']:>8}:  SET={row['v_set_V']:+.2f} V  "
            f"RESET={row['v_reset_V']:+.2f} V  "
            f"ON/OFF={row['onoff_ratio']:.0f}  "
            f"E_rel={row['energy_rel']:.2f}  "
            f"loop_area={row['loop_area_au']:.3e} a.u."
        )
    # bilayer-vs-single deltas for the abstract
    by = {r["config"]: r for r in rows}
    lines += ["", "Bilayer vs single-oxide:"]
    lines.append(
        f"  ON/OFF:  ZnO={by['ZnO']['onoff_ratio']:.0f}, "
        f"TiO2={by['TiO2']['onoff_ratio']:.0f}, "
        f"bilayer={by['bilayer']['onoff_ratio']:.0f}"
    )
    lines.append(
        f"  SET V :  ZnO={by['ZnO']['v_set_V']:+.2f}, "
        f"TiO2={by['TiO2']['v_set_V']:+.2f}, "
        f"bilayer={by['bilayer']['v_set_V']:+.2f}"
    )
    lines.append(
        f"  E_rel :  ZnO={by['ZnO']['energy_rel']:.2f}, "
        f"TiO2={by['TiO2']['energy_rel']:.2f}, "
        f"bilayer={by['bilayer']['energy_rel']:.2f}  (TiO2=1.00 ref)"
    )
    summary = "\n".join(lines)
    with open(os.path.join(RESDIR, "summary.txt"), "w") as f:
        f.write(summary + "\n")
    print(summary)
    print("\n[OK] figures -> figures/ , metrics -> results/")


if __name__ == "__main__":
    main()
