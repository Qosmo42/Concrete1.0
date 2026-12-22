#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""
GREYFLUX
========
Predictive analysis of electricity consumption in Oriental Mindoro using the
Adaptive Weighted Error-Corrected Grey Model (AWECGM), compared with GM(1,1),
ARIMA and SARIMA.

What this script does (maps to the study's research questions)
--------------------------------------------------------------
RQ1  Historical trend      -> annual totals, YoY growth, CAGR, seasonal profile
RQ2  AWECGM accuracy       -> MAE, RMSE (+ MAPE, sMAPE, NRMSE, R2, bias, MASE)
                              + sensitivity analysis
RQ3  Forecasts             -> monthly and annual forecasts, growth (default 2027-2029)
RQ4  AWECGM vs ARIMA/SARIMA-> same train/test split, same metrics, Diebold-Mariano
                              test, and the same sensitivity scenarios for every model

AWECGM (Definition of Terms and Chapter 3, Phase 2.1 of the paper)
------------------------------------------------------------------
    E^_{o+h|o}  =  E^G_{o+h|o}  +  r^_{o+h|o}
    Final forecast = Grey-model prediction + Predicted error correction

      E^G_{o+h|o} : exponentially weighted GM(1,1). AGO -> EWLS estimate of a, b
                    (forgetting factor lam) -> GM(1,1) response -> IAGO back to MWh.
      r^_{o+h|o}  : AR(1) residual error correction:
                        r^_{o+h|o} = c/(1-phi) + phi^h ( r_o - c/(1-phi) )
                    r_t are the out-of-sample one-step errors of the grey stage (refit before every t);
                    c and phi come from an OLS AR(1) fit; the correction only starts once >= 36 such
                    residuals exist (Phase 2.1.5).

Implementation choices (all documented, all switchable):
  * a and b are re-estimated at every forecast origin by WEIGHTED least squares on the
    GM(1,1) whitening equation  x0(k) + a z1(k) = b, with weights w_k = lam ** (o - k).
  * The grey response is on the accumulated scale and is converted back with the inverse AGO.
  * Monthly data are made comparable with SARIMA by removing a multiplicative seasonal
    index (ratio-to-centred-moving-average) before the grey model and putting it back
    afterwards.  GM(1,1) and the ablation variants get the same treatment.
  * lam is tuned ONLY on the training window by rolling-origin validation.
  * Sensitivity varies lam, phi, a, b, and the training-window configuration.
  * Anchor: --anchor first  = literal E_1 of the paper's formula;
            --anchor last   = re-anchor the response at the latest observation.

Usage
-----
    pip install numpy pandas scipy statsmodels matplotlib openpyxl reportlab pypdf

    python greyflux.py --make-template                # writes input templates
    python greyflux.py                                # search the internet for real ORMECO/PSA data
    python greyflux.py --demo                         # SYNTHETIC data, only to see the output
    python greyflux.py --data ormeco_monthly.csv --population psa_population.csv \
                       --unit kWh --start-year 2027 --end-year 2029 --out results

Input files
-----------
consumption CSV/XLSX (monthly OR annual), e.g.
        date,consumption_mwh            year,month,consumption_kwh          year,consumption_mwh
        2015-01-01,17850.2              2015,1,17850200                      2015,219800
population CSV/XLSX (PSA census counts):  year,population

Outputs (in --out): greyflux_results.xlsx, report.txt, fig1..fig7 PNG files.
"""
from __future__ import annotations

import argparse
import itertools
import json
import sys
import time
import warnings
from dataclasses import dataclass, replace
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

warnings.filterwarnings("ignore")

# --------------------------------------------------------------------------------------
# Small utilities
# --------------------------------------------------------------------------------------
REPORT: list[str] = []


def log(*args) -> None:
    text = " ".join(str(a) for a in args)
    print(text)
    REPORT.append(text)


def banner(title: str) -> None:
    log("\n" + "=" * 92)
    log(title)
    log("=" * 92)


def fmt_df(df: pd.DataFrame, digits: int = 2) -> str:
    return df.to_string(float_format=lambda v: f"{v:,.{digits}f}")


MODEL_COLORS = {          # colour-blind-safe (Okabe-Ito)
    "AWECGM": "#D55E00",
    "GM(1,1)": "#009E73",
    "ARIMA": "#0072B2",
    "SARIMA": "#CC79A7",
    "Actual": "#222222",
}


# --------------------------------------------------------------------------------------
# Data loading
# --------------------------------------------------------------------------------------
_MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def _month_numbers(s: pd.Series) -> pd.Series:
    num = pd.to_numeric(s, errors="coerce")
    names = s.astype(str).str.strip().str[:3].str.lower().map(_MONTHS)
    return num.fillna(names).astype(int)


def _read_table(path: str) -> pd.DataFrame:
    p = Path(path)
    if not p.exists():
        sys.exit(f"File not found: {path}")
    df = pd.read_excel(p) if p.suffix.lower() in (".xlsx", ".xls") else pd.read_csv(p)
    df.columns = [str(c).strip() for c in df.columns]
    return df


def load_consumption(path: str, unit: str = "auto") -> tuple[pd.Series, int, dict | None]:
    """Return (series in MWh indexed by period start, seasonal period 12|1, population dict or None)."""
    df = _read_table(path)
    low = {c.lower(): c for c in df.columns}

    # ---- dates -------------------------------------------------------------------
    if "year" in low and "month" in low:
        dates = pd.to_datetime(dict(year=pd.to_numeric(df[low["year"]]).astype(int),
                                    month=_month_numbers(df[low["month"]]), day=1))
        date_cols = {low["year"], low["month"]}
    else:
        dcol = next((low[k] for k in ("date", "period", "time", "datetime", "month") if k in low), None)
        if dcol is not None:
            raw = df[dcol]
            if pd.api.types.is_numeric_dtype(raw) and raw.between(1900, 2200).all():
                dates = pd.to_datetime(raw.astype(int).astype(str) + "-01-01")
            else:
                dates = pd.to_datetime(raw, errors="coerce")
            date_cols = {dcol}
        elif "year" in low:
            dates = pd.to_datetime(pd.to_numeric(df[low["year"]]).astype(int).astype(str) + "-01-01")
            date_cols = {low["year"]}
        else:
            sys.exit("Could not find a date (date / year+month / year) column in the consumption file.")
    if dates.isna().any():
        sys.exit("Some dates could not be parsed.")

    # ---- consumption column ------------------------------------------------------
    pop_col = next((c for c in df.columns if "pop" in c.lower()), None)
    keys = ("consumption", "mwh", "kwh", "gwh", "offtake", "energy", "load", "demand", "sales")
    ccol = next((c for k in keys for c in df.columns if k in c.lower() and c not in date_cols and c != pop_col), None)
    if ccol is None:
        numeric = [c for c in df.columns if c not in date_cols and c != pop_col
                   and pd.api.types.is_numeric_dtype(df[c])]
        if not numeric:
            sys.exit("Could not find a numeric consumption column.")
        ccol = numeric[0]
    vals = pd.to_numeric(df[ccol], errors="coerce")

    # ---- unit --------------------------------------------------------------------
    u = unit.lower()
    if u == "auto":
        u = next((k for k in ("gwh", "mwh", "kwh") if k in ccol.lower()), "mwh")
    factor = {"kwh": 1e-3, "mwh": 1.0, "gwh": 1e3}[u]
    s = pd.Series(vals.values * factor, index=pd.DatetimeIndex(dates)).sort_index()
    s = s[~s.index.duplicated(keep="last")]

    # ---- frequency & regular grid -----------------------------------------------
    gap = np.median(np.diff(s.index.values).astype("timedelta64[D]").astype(float)) if len(s) > 1 else 365
    if gap > 300:
        period, freq = 1, "YS"
        s.index = s.index.to_period("Y").to_timestamp()
    else:
        period, freq = 12, "MS"
        s.index = s.index.to_period("M").to_timestamp()
    full = pd.date_range(s.index[0], s.index[-1], freq=freq)
    s = s.reindex(full)
    n_missing = int(s.isna().sum())
    if n_missing:
        if n_missing > 0.2 * len(s):
            sys.exit(f"{n_missing} of {len(s)} consumption values are empty - please fill the file first.")
        log(f"[data] {n_missing} missing/blank value(s) were filled by linear interpolation "
            f"(the grey model is designed for incomplete data, but check them).")
        s = s.interpolate(limit_direction="both")
    if (s <= 0).any():
        sys.exit("Consumption must be strictly positive.")

    pop = None
    if pop_col is not None:
        tmp = pd.Series(pd.to_numeric(df[pop_col], errors="coerce").values, index=pd.DatetimeIndex(dates)).dropna()
        if len(tmp):
            pop = tmp.groupby(tmp.index.year).mean().to_dict()
    return s.rename("consumption_mwh"), period, pop


def load_population(path: str) -> dict:
    df = _read_table(path)
    low = {c.lower(): c for c in df.columns}
    ycol = next((low[k] for k in low if "year" in k), None)
    pcol = next((low[k] for k in low if "pop" in k), None)
    if ycol is None or pcol is None:
        sys.exit("Population file needs 'year' and 'population' columns.")
    d = df[[ycol, pcol]].dropna()
    return {int(y): float(p) for y, p in zip(d[ycol], d[pcol])}


def build_population(dates: pd.DatetimeIndex, pop_by_year: dict | None, period: int,
                     growth: float | None = None) -> np.ndarray | None:
    """Log-linear interpolation between census years (treated as mid-year); beyond the last census
    the series is extrapolated at the fitted log-trend of the last <=4 census points, or at
    `growth` (annual rate, e.g. 0.012) if given."""
    if not pop_by_year:
        return None
    ys = np.array(sorted(pop_by_year), dtype=float) + 0.5
    lp = np.log([pop_by_year[int(y - 0.5)] for y in ys])
    x = dates.year.values + ((dates.month.values - 0.5) / 12 if period == 12 else 0.5)
    out = np.interp(x, ys, lp)
    if len(ys) >= 2:
        k = min(4, len(ys))
        slope = np.polyfit(ys[-k:], lp[-k:], 1)[0]
        slope_left = (lp[1] - lp[0]) / (ys[1] - ys[0])
    else:
        slope, slope_left = 0.0, 0.0
    if growth is not None:
        slope = np.log1p(growth)
    right, left = x > ys[-1], x < ys[0]
    out[right] = lp[-1] + slope * (x[right] - ys[-1])
    out[left] = lp[0] + slope_left * (x[left] - ys[0])
    return np.exp(out)


# --------------------------------------------------------------------------------------
# Demo data (SYNTHETIC) and templates
# --------------------------------------------------------------------------------------
# ======================================================================================
#  DATA
# ======================================================================================
# Default run: greyflux_webdata.search_real_data() searches the internet for real
# ORMECO consumption and PSA population. The optional table below is only used if
# you pass --embedded. Leave it empty unless you have a private monthly extract.
ORMECO_UNIT = "MWh"          # unit of the numbers below: "kWh", "MWh" or "GWh"
ORMECO_MONTHLY = {
    2015: [None] * 12,
    2016: [None] * 12,
    2017: [None] * 12,
    2018: [None] * 12,
    2019: [None] * 12,
    2020: [None] * 12,
    2021: [None] * 12,
    2022: [None] * 12,
    2023: [None] * 12,
    2024: [None] * 12,
    2025: [None] * 12,
}
# Annual ORMECO offtake quoted in Chapter 1 of the thesis (ORMECO, 2021) - used only as a sanity check.
PAPER_ANCHORS = {2013: 187367.0, 2020: 327690.0}      # MWh

# Filled from PSA OpenSTAT at run time. These census counts are the last verified
# official figures and are used only if the live PSA query fails.
PSA_POPULATION = {2010: 785602, 2015: 844059, 2020: 908339, 2024: 919504}


def embedded_series() -> pd.Series | None:
    """Monthly series from the ORMECO_MONTHLY table above, or None if it is (nearly) empty."""
    rows = []
    for yr in sorted(ORMECO_MONTHLY):
        vals = list(ORMECO_MONTHLY[yr]) + [None] * 12
        for mth in range(12):
            v = vals[mth]
            rows.append((pd.Timestamp(int(yr), mth + 1, 1), np.nan if v is None else float(v)))
    if not rows:
        return None
    s_ = pd.Series([v for _, v in rows], index=pd.DatetimeIndex([d for d, _ in rows]), name="consumption_mwh")
    s_ = s_.loc[s_.first_valid_index():s_.last_valid_index()] if s_.notna().any() else s_.iloc[:0]
    if s_.notna().sum() < 60:
        return None
    miss = int(s_.isna().sum())
    if miss:
        if miss / len(s_) > 0.2:
            sys.exit(f"ORMECO_MONTHLY has {miss} empty months out of {len(s_)} - too many gaps (max 20%).")
        log(f"[data] {miss} empty month(s) in ORMECO_MONTHLY were filled by linear interpolation.")
        s_ = s_.interpolate(limit_direction="both")
    factor = {"kwh": 1e-3, "mwh": 1.0, "gwh": 1e3}[ORMECO_UNIT.lower()]
    return s_ * factor


def make_demo(seed: int = 7) -> pd.Series:
    """SYNTHETIC monthly series 2015-2025. Loosely scaled so that annual offtake runs from about the
    187,367 MWh (2013) -> 327,690 MWh (2020) figures quoted in Chapter 1. NOT REAL ORMECO DATA."""
    rng = np.random.default_rng(seed)
    dates = pd.date_range("2015-01-01", "2025-12-01", freq="MS")
    ty = np.arange(len(dates)) / 12.0
    g1 = np.log(327690 / 219800) / 5
    loglevel = np.where(ty < 5, g1 * ty, g1 * 5 + 0.045 * (ty - 5))
    seas = np.array([0.93, 0.92, 0.97, 1.06, 1.10, 1.07, 1.02, 1.01, 1.00, 1.02, 0.98, 0.92])
    seas = seas / seas.mean()
    covid = np.ones(len(dates))
    covid[(dates >= "2020-04-01") & (dates <= "2020-12-01")] = 0.93
    y = 219800 / 12 * np.exp(loglevel) * seas[dates.month - 1] * covid * np.exp(rng.normal(0, 0.02, len(dates)))
    return pd.Series(y, index=dates, name="consumption_mwh")


def write_templates(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    dates = pd.date_range("2015-01-01", "2025-12-01", freq="MS")
    pd.DataFrame({"date": dates.strftime("%Y-%m-%d"), "consumption_mwh": ""}).to_csv(
        folder / "consumption_template.csv", index=False)
    pd.DataFrame({"year": list(PSA_POPULATION), "population": list(PSA_POPULATION.values())}).to_csv(
        folder / "population_psa.csv", index=False)
    log(f"Wrote {folder / 'consumption_template.csv'} (fill in ORMECO monthly MWh) and "
        f"{folder / 'population_psa.csv'} (PSA census counts - please verify against the PSA release).")


# --------------------------------------------------------------------------------------
# Context object shared by all models
# --------------------------------------------------------------------------------------
@dataclass
class Ctx:
    dates: pd.DatetimeIndex          # observed + future periods
    y: np.ndarray                    # observed consumption (MWh)
    exog: np.ndarray                 # (len(dates), k): [population?, time index]
    period: int                      # 12 monthly, 1 annual
    pop_by_year: dict | None = None

    @property
    def n_obs(self) -> int:
        return len(self.y)

    @property
    def months(self) -> np.ndarray:
        return self.dates.month.values

    @property
    def has_pop(self) -> bool:
        return self.exog.shape[1] == 2


def build_ctx(series: pd.Series, period: int, pop_by_year: dict | None, end_year: int,
              pop_growth: float | None = None) -> Ctx:
    last = series.index[-1]
    if period == 12:
        fut = pd.date_range(last + pd.offsets.MonthBegin(1), pd.Timestamp(end_year, 12, 1), freq="MS")
        hist = pd.date_range(series.index[0], last, freq="MS")
    else:
        fut = pd.date_range(last + pd.offsets.YearBegin(1), pd.Timestamp(end_year, 1, 1), freq="YS")
        hist = pd.date_range(series.index[0], last, freq="YS")
    dates = hist.append(fut)
    T = np.arange(1, len(dates) + 1, dtype=float)
    pop = build_population(dates, pop_by_year, period, pop_growth)
    exog = np.column_stack([pop, T]) if pop is not None else T[:, None]
    return Ctx(dates, series.values.astype(float), exog, period, pop_by_year)


def with_pop_growth(ctx: Ctx, growth: float) -> Ctx:
    pop = build_population(ctx.dates, ctx.pop_by_year, ctx.period, growth)
    exog = np.column_stack([pop, ctx.exog[:, -1]])
    return replace(ctx, exog=exog)


def drop_oldest(ctx: Ctx, n_periods: int) -> Ctx:
    return replace(ctx, dates=ctx.dates[n_periods:], y=ctx.y[n_periods:], exog=ctx.exog[n_periods:])


# --------------------------------------------------------------------------------------
# Metrics
# --------------------------------------------------------------------------------------
def metrics(actual, pred, mase_scale: float | None = None) -> dict:
    a, p = np.asarray(actual, float), np.asarray(pred, float)
    e = a - p
    sst = np.sum((a - a.mean()) ** 2)
    out = {
        "MAE": np.mean(np.abs(e)),
        "RMSE": np.sqrt(np.mean(e ** 2)),
        "MAPE (%)": np.mean(np.abs(e) / np.abs(a)) * 100,
        "sMAPE (%)": np.mean(2 * np.abs(e) / (np.abs(a) + np.abs(p))) * 100,
        "NRMSE (%)": np.sqrt(np.mean(e ** 2)) / a.mean() * 100,
        "R2": 1 - np.sum(e ** 2) / sst if sst > 0 else np.nan,
        "Bias (pred-actual)": np.mean(p - a),
    }
    if mase_scale:
        out["MASE"] = np.mean(np.abs(e)) / mase_scale
    return out


def diebold_mariano(e1, e2, h: int = 1) -> tuple[float, float]:
    """DM test (squared-error loss, Harvey-Leybourne-Newbold correction). Negative stat => model 1 better."""
    d = np.asarray(e1) ** 2 - np.asarray(e2) ** 2
    n = len(d)
    if n < 5 or np.allclose(d, 0):
        return np.nan, np.nan
    dbar = d.mean()
    acov = lambda k: np.sum((d[k:] - dbar) * (d[:n - k] - dbar)) / n
    var = acov(0) + 2 * sum(acov(k) for k in range(1, h))
    if var <= 0:
        return np.nan, np.nan
    dm = dbar / np.sqrt(var / n) * np.sqrt((n + 1 - 2 * h + h * (h - 1) / n) / n)
    return float(dm), float(2 * (1 - stats.t.cdf(abs(dm), n - 1)))


# --------------------------------------------------------------------------------------
# Seasonality
# --------------------------------------------------------------------------------------
def seasonal_indices(y: np.ndarray, months: np.ndarray) -> np.ndarray:
    """Multiplicative monthly indices, ratio to centred 2x12 moving average, normalised to mean 1."""
    n = len(y)
    S = np.ones(12)
    if n < 36:
        return S
    ma = np.convolve(y, np.r_[0.5, np.ones(11), 0.5] / 12, mode="valid")
    ratio = y[6:n - 6] / ma
    m = months[6:n - 6]
    for k in range(1, 13):
        v = ratio[m == k]
        if len(v):
            S[k - 1] = v.mean()
    return S / S.mean()


# --------------------------------------------------------------------------------------
# AWECGM core
# --------------------------------------------------------------------------------------
@dataclass(frozen=True)
class GreyParams:
    lam: float = 1.0           # forgetting factor of the exponentially weighted LS (1 = classic, equal weights)
    anchor: str = "first"      # 'first' = E_1 (paper formula) | 'last'
    ar: bool = False           # AR(1) residual error correction
    min_resid: int = 36        # paper: no residual correction until >= 36 out-of-sample residuals exist
    m0: int = 24               # shortest training window used to generate the out-of-sample residuals
    a_mult: float = 1.0        # sensitivity: multiply the fitted grey development coefficient a
    b_mult: float = 1.0        # sensitivity: multiply the fitted grey input b
    phi_add: float = 0.0       # sensitivity: add this amount to the fitted AR(1) coefficient phi

    def label(self) -> str:
        s = f"lam={self.lam:g}, m0={self.m0}, anchor={self.anchor}"
        return s + (f", AR(1) residual correction (needs >= {self.min_resid} residuals)" if self.ar else "")


def _grey_response(x_anchor: float, a: float, b: float, dk: np.ndarray) -> np.ndarray:
    if abs(a) < 1e-9:
        return x_anchor + b * dk
    return (x_anchor - b / a) * np.exp(-a * dk) + b / a


def _grey_stage(yd: np.ndarray, H: int, p: GreyParams) -> dict:
    """Grey stage E^G: EWLS-fitted GM(1,1) fitted on yd, predicted n+H periods.
    Everything is returned on the scale of yd."""
    n = len(yd)
    scale = float(np.mean(yd))
    y = yd / scale
    w = p.lam ** np.arange(n - 1, -1, -1, dtype=float)          # newest observation has weight 1
    x1 = np.cumsum(y)                                            # AGO
    z = 0.5 * (x1[1:] + x1[:-1])                                 # background value
    B = np.column_stack([-z, np.ones(n - 1)])
    sw = np.sqrt(w[1:])
    (a, b), *_ = np.linalg.lstsq(B * sw[:, None], y[1:] * sw, rcond=None)   # EWLS
    a, b = float(a) * p.a_mult, float(b) * p.b_mult

    k = np.arange(1, n + H + 1, dtype=float)
    if p.anchor == "first":
        x1hat = _grey_response(y[0], a, b, k - 1)
    else:
        x1hat = _grey_response(x1[-1], a, b, k - n)
    g = np.empty(n + H)
    g[0] = y[0]
    g[1:] = np.diff(x1hat)                                       # IAGO
    eg = g * scale
    eg[0] = yd[0]
    return {"eg": eg, "a": a, "b": b}


def ar1_fit(r: np.ndarray) -> tuple[float, float]:
    """OLS fit of r_t = c + phi * r_{t-1} + e_t.  phi is kept inside (-0.98, 0.98) so the forecast is stable."""
    x, v = r[:-1], r[1:]
    sx = np.sum((x - x.mean()) ** 2)
    phi = float(np.sum((x - x.mean()) * (v - v.mean())) / sx) if sx > 0 else 0.0
    phi = float(np.clip(phi, -0.98, 0.98))
    return float(v.mean() - phi * x.mean()), phi


def awecgm_core(yd: np.ndarray, H: int, p: GreyParams) -> dict:
    """yd: deseasonalised training series (n).

        E^_{o+h|o} = E^G_{o+h|o} + r^_{o+h|o}
        r^_{o+h|o} = c/(1-phi) + phi^h (r_o - c/(1-phi))            (AR(1))

    r_t are the OUT-OF-SAMPLE one-step errors of the grey stage: for each origin t the grey stage is refitted on
    the data before t and its one-step forecast is compared with the observation at t.  The correction is only
    switched on once at least p.min_resid such residuals exist (paper: 36)."""
    n = len(yd)
    st = _grey_stage(yd, H, p)
    eg = st["eg"]
    r_hat = np.zeros(H)
    c = phi = np.nan
    n_res = 0
    r_last = float(yd[-1] - eg[n - 1])
    if p.ar:
        res = []
        for o in range(p.m0, n):
            s_o = _grey_stage(yd[:o], 1, p)
            res.append(yd[o] - s_o["eg"][o])
        res = np.asarray(res)
        n_res = len(res)
        if n_res >= p.min_resid:
            c, phi = ar1_fit(res)
            phi = float(np.clip(phi + p.phi_add, -0.98, 0.98))
            mu = c / (1 - phi)
            r_last = float(res[-1])
            r_hat = mu + phi ** np.arange(1, H + 1) * (r_last - mu)
    fit = eg[:n].copy()
    return {"fc": eg[n:] + r_hat, "grey": eg[n:], "r_hat": r_hat, "fit": fit, "a": st["a"], "b": st["b"],
            "e_last": r_last, "c": c, "phi": phi, "n_resid": n_res,
            "ar_active": bool(p.ar and n_res >= p.min_resid)}


def _prep(ctx: Ctx, n: int, H: int):
    y = ctx.y[:n]
    if ctx.period == 12:
        fac = seasonal_indices(y, ctx.months[:n])[ctx.months[:n + H] - 1]
    else:
        fac = np.ones(n + H)
    yd = y / fac[:n]
    return yd, fac


def grey_forecast(ctx: Ctx, n: int, H: int, p: GreyParams) -> np.ndarray:
    yd, fac = _prep(ctx, n, H)
    return awecgm_core(yd, H, p)["fc"] * fac[n:]


def grey_components(ctx: Ctx, n: int, H: int, p: GreyParams) -> tuple[np.ndarray, np.ndarray]:
    """Return (E^G, r^): grey-model prediction and predicted error correction on the original scale.
    Their sum is exactly grey_forecast()."""
    yd, fac = _prep(ctx, n, H)
    res = awecgm_core(yd, H, p)
    return res["grey"] * fac[n:], res["r_hat"] * fac[n:]


def grey_insample(ctx: Ctx, n: int, p: GreyParams) -> tuple[np.ndarray, dict]:
    yd, fac = _prep(ctx, n, 0)
    res = awecgm_core(yd, 0, p)
    return res["fit"] * fac[:n], res


def default_grid(period: int) -> dict:
    if period == 12:
        lam = [0.75, 0.80, 0.85, 0.90, 0.93, 0.95, 0.97, 0.98, 0.99, 0.995, 1.0]
    else:
        lam = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0]
    return {"lam": lam}


def tune_grey(ctx: Ctx, n: int, grid: dict, anchor: str, ar: bool = False,
              min_resid: int = 36, m0: int = 24) -> GreyParams:
    """Rolling-origin validation INSIDE the first n observations (multi-step, hv periods ahead).
    Tunes the forgetting factor lam. The AR(1) correction has no tuning parameter - c and phi are
    estimated from the residuals - so it is left out of the validation loss."""
    monthly = ctx.period == 12
    hv, step, n_orig, min_train = (12, 6, 8, 36) if monthly else (2, 1, 4, 6)
    origins = [o for o in (n - hv - j * step for j in range(n_orig)) if o >= min_train]
    default = GreyParams(lam=grid["lam"][-1], anchor=anchor, ar=ar, min_resid=min_resid, m0=m0)
    if not origins:
        log("[tune] too little training data for validation - using defaults.")
        return default
    pre = []
    for o in origins:
        yd, fac = _prep(ctx, o, hv)
        pre.append((yd, fac, ctx.y[o:o + hv], o))
    best, best_loss = default, np.inf
    for lam in grid["lam"]:
        p = GreyParams(lam=lam, anchor=anchor, ar=False, min_resid=min_resid, m0=m0)
        loss = 0.0
        for yd, fac, act, o in pre:
            f = awecgm_core(yd, hv, p)["fc"] * fac[o:o + hv]
            loss += np.mean((act - f) ** 2)
        if np.isfinite(loss) and loss < best_loss - 1e-12:
            best, best_loss = p, loss
    return replace(best, ar=ar)


# --------------------------------------------------------------------------------------
# Model wrappers (uniform interface: prepare / use / forecast / rolling)
# --------------------------------------------------------------------------------------
class BaseModel:
    group = "main"

    def __init__(self, name: str):
        self.name = name
        self.state = None
        self.by_n: dict = {}

    def prepare(self, ctx: Ctx, n: int) -> None:
        self.state = self._prepare(ctx, n)
        self.by_n[n] = self.state

    def use(self, n: int) -> None:
        self.state = self.by_n[n]

    def describe(self) -> str:
        return str(self.state)


class GreyModel(BaseModel):
    def __init__(self, name, grid: dict, anchor: str, group: str = "main",
                 ar: bool = False, min_resid: int = 36, m0: int = 24):
        super().__init__(name)
        self.grid, self.anchor, self.group = grid, anchor, group
        self.ar, self.min_resid, self.m0 = ar, min_resid, m0

    def _prepare(self, ctx, n):
        if all(len(v) == 1 for v in self.grid.values()):
            g = {k: v[0] for k, v in self.grid.items()}
            return GreyParams(lam=g["lam"], anchor=self.anchor, ar=self.ar, min_resid=self.min_resid, m0=self.m0)
        p = tune_grey(ctx, n, self.grid, self.anchor, self.ar, self.min_resid, self.m0)
        lams = self.grid["lam"]
        if len(lams) > 1 and p.lam in (min(lams), max(lams)):
            log(f"[tune] {self.name}: lam={p.lam:g} is at the edge of the search grid {min(lams):g}-{max(lams):g} "
                f"(n={n}); consider widening default_grid().")
        return p

    def describe(self):
        return self.state.label()

    def forecast(self, ctx, n, H, params: GreyParams | None = None, **_):
        return grey_forecast(ctx, n, H, params or self.state)

    def rolling(self, ctx, n, n_test, **_):
        return np.array([self.forecast(ctx, n + i, 1)[0] for i in range(n_test)])


def _adf_p(x: pd.Series) -> float:
    from statsmodels.tsa.stattools import adfuller
    x = x.dropna()
    try:
        return adfuller(x)[1] if len(x) > 12 else 0.0
    except Exception:
        return 0.0


def _trend_for(d_total: int) -> str:
    return "c" if d_total == 0 else ("t" if d_total == 1 else "n")


class ArimaModel(BaseModel):
    """ARIMA / SARIMA via statsmodels, order chosen by AIC on the training window (ADF test for d)."""

    def __init__(self, name: str, seasonal: bool, refit: bool = False, deseason: bool = False, group: str = "main"):
        super().__init__(name)
        self.seasonal, self.refit, self.deseason, self.group = seasonal, refit, deseason, group

    def _data(self, ctx, n, H=0):
        y = ctx.y[:n]
        if self.deseason and ctx.period == 12:
            fac = seasonal_indices(y, ctx.months[:n])[ctx.months[:n + H] - 1]
        else:
            fac = np.ones(n + H)
        return pd.Series(y / fac[:n], index=ctx.dates[:n]), fac

    @staticmethod
    def _fit(y: pd.Series, spec: dict):
        from statsmodels.tsa.arima.model import ARIMA
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            return ARIMA(y, order=spec["order"], seasonal_order=spec["seasonal_order"], trend=spec["trend"]).fit()

    def _prepare(self, ctx, n):
        y, _ = self._data(ctx, n)
        s = ctx.period
        D = 1 if (self.seasonal and s == 12) else 0
        z = y.diff(s) if D else y
        d = 0
        while d < 2 and _adf_p(z) > 0.05:
            z = z.diff()
            d += 1
        trends = ["c", "ct"] if d + D == 0 else (["t"] if d + D == 1 else ["n"])   # drift kept when differenced once
        if D:
            orders = [((p, d, q), (P, D, Q, 12)) for p in range(3) for q in range(3) for P in range(2) for Q in range(2)]
        else:
            orders = [((p, d, q), (0, 0, 0, 0)) for p in range(4) for q in range(4)]
        best, best_aic = None, np.inf
        for (order, sorder), trend in itertools.product(orders, trends):
            spec = {"order": order, "seasonal_order": sorder, "trend": trend}
            try:
                aic = self._fit(y, spec).aic
            except Exception:
                continue
            if np.isfinite(aic) and aic < best_aic:
                best, best_aic = spec, aic
        if best is None:
            best = {"order": (1, max(d, 1), 0), "seasonal_order": (0, 0, 0, 0), "trend": "n"}
        best["aic"] = best_aic
        return best

    def describe(self):
        sp = self.state
        txt = f"ARIMA{sp['order']}"
        if sp["seasonal_order"][3]:
            txt = f"SARIMA{sp['order']}x{sp['seasonal_order']}"
        return f"{txt}, trend='{sp['trend']}', AIC={sp['aic']:.1f}"

    def forecast(self, ctx, n, H, ci: bool = False, **_):
        y, fac = self._data(ctx, n, H)
        fc = self._fit(y, self.state).get_forecast(H)
        mean = np.asarray(fc.predicted_mean) * fac[n:]
        if ci:
            c = np.asarray(fc.conf_int(alpha=0.05)) * fac[n:, None]
            return mean, c[:, 0], c[:, 1]
        return mean

    def rolling(self, ctx, n, n_test, **_):
        y, fac = self._data(ctx, n, n_test)
        res = self._fit(y, self.state)
        out = []
        for i in range(n_test):
            out.append(float(np.asarray(res.forecast(1))[0]) * fac[n + i])
            new = pd.Series([ctx.y[n + i] / fac[n + i]], index=ctx.dates[n + i:n + i + 1])
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                res = res.append(new, refit=self.refit)
        return np.array(out)


# --------------------------------------------------------------------------------------
# Helpers for aggregation
# --------------------------------------------------------------------------------------
def annual_sum(dates, values) -> pd.Series:
    return pd.Series(np.asarray(values, float), index=pd.DatetimeIndex(dates)).groupby(lambda d: d.year).sum()


def target_total(ctx: Ctx, fc: np.ndarray, n_obs: int, y0: int, y1: int) -> float:
    d = ctx.dates[n_obs:n_obs + len(fc)]
    m = (d.year >= y0) & (d.year <= y1)
    return float(np.sum(np.asarray(fc)[m]))


# --------------------------------------------------------------------------------------
# Historical trend analysis (RQ1)
# --------------------------------------------------------------------------------------
def historical_analysis(ctx: Ctx):
    s = pd.Series(ctx.y, index=ctx.dates[:ctx.n_obs])
    out = {}
    if ctx.period == 12:
        ann = s.groupby(s.index.year).agg(["sum", "count"])
        ann.columns = ["Total (MWh)", "Months"]
        ann["Complete year"] = ann["Months"] == 12
    else:
        ann = s.to_frame("Total (MWh)")
        ann.index = ann.index.year
        ann["Complete year"] = True
    full = ann[ann["Complete year"]]["Total (MWh)"]
    ann["YoY growth (%)"] = np.nan
    ann.loc[full.index, "YoY growth (%)"] = full.pct_change() * 100
    out["annual"] = ann
    if len(full) >= 2:
        n_y = full.index[-1] - full.index[0]
        out["cagr"] = ((full.iloc[-1] / full.iloc[0]) ** (1 / n_y) - 1) * 100
        out["slope"] = np.polyfit(full.index.values, full.values, 1)[0]
        out["span"] = (int(full.index[0]), int(full.index[-1]))
    if ctx.period == 12:
        S = seasonal_indices(ctx.y, ctx.months[:ctx.n_obs])
        out["seasonal"] = pd.DataFrame({"Month": ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep",
                                                  "Oct", "Nov", "Dec"], "Seasonal index": S})
    return out


# --------------------------------------------------------------------------------------
# Backtest (RQ2, RQ4)
# --------------------------------------------------------------------------------------
def run_backtest(ctx: Ctx, n_test: int, models: list[BaseModel]):
    n_train = ctx.n_obs - n_test
    actual = ctx.y[n_train:]
    s = ctx.period
    scale = np.mean(np.abs(ctx.y[s:n_train] - ctx.y[:n_train - s]))
    hold, roll, times, rows_h, rows_r, blocks = {}, {}, {}, [], [], []
    for m in models:
        t0 = time.perf_counter()
        m.prepare(ctx, n_train)
        t1 = time.perf_counter()
        hold[m.name] = m.forecast(ctx, n_train, n_test)
        t2 = time.perf_counter()
        roll[m.name] = m.rolling(ctx, n_train, n_test)
        times[m.name] = {"prepare/tune (s)": t1 - t0, "forecast (s)": t2 - t1}
        rows_h.append({"Model": m.name, "Group": m.group, **metrics(actual, hold[m.name], scale)})
        rows_r.append({"Model": m.name, "Group": m.group, **metrics(actual, roll[m.name], scale)})
        if s == 12 and n_test >= 12:
            for b in range(n_test // 12):
                sl = slice(b * 12, b * 12 + 12)
                a_, p_ = actual[sl].sum(), hold[m.name][sl].sum()
                blocks.append({"Model": m.name, "Forecast year": b + 1, "Actual (MWh)": a_,
                               "Forecast (MWh)": p_, "Error (%)": (p_ - a_) / a_ * 100})
    return {
        "n_train": n_train, "actual": actual, "hold": hold, "roll": roll, "times": times,
        "hold_metrics": pd.DataFrame(rows_h).set_index("Model"),
        "roll_metrics": pd.DataFrame(rows_r).set_index("Model"),
        "annual_blocks": pd.DataFrame(blocks),
    }


# --------------------------------------------------------------------------------------
# Sensitivity analysis (RQ2.3, RQ4.3)
# --------------------------------------------------------------------------------------
def sensitivity_oat(ctx: Ctx, n_train: int, p_train: GreyParams, p_final: GreyParams, y0: int, y1: int) -> pd.DataFrame:
    """One-parameter-at-a-time on the new AWECGM parameters: forgetting factor lam, AR(1) coefficient phi,
    grey-model parameters a and b, and the training-window configuration. Each change is applied RELATIVE
    to the setting used for that stage, so the BASE row equals the reported hold-out accuracy and forecast."""
    H_t = ctx.n_obs - n_train
    H_f = len(ctx.dates) - ctx.n_obs
    actual = ctx.y[n_train:]

    def evaluate(mod, c=ctx, ntr=n_train, nobs=None):
        nobs = c.n_obs if nobs is None else nobs
        ht = c.n_obs - ntr
        hf = len(c.dates) - nobs
        m = metrics(c.y[ntr:], grey_forecast(c, ntr, ht, mod(p_train)))
        ff = grey_forecast(c, nobs, hf, mod(p_final))
        return m["RMSE"], m["MAE"], target_total(c, ff, nobs, y0, y1)

    ident = lambda p: p
    base = evaluate(ident)
    lam_lo = 0.70 if ctx.period == 12 else 0.30
    lam_steps = (-0.05, -0.02, -0.01, 0.01, 0.02, 0.05) if ctx.period == 12 else (-0.2, -0.1, -0.05, 0.05, 0.1)
    variants = []
    for d in lam_steps:
        variants.append(("forgetting factor (lam)", f"{d:+g}",
                         lambda p, d=d: replace(p, lam=min(1.0, max(lam_lo, p.lam + d)))))
    for d in (-0.10, -0.05, 0.05, 0.10):
        variants.append(("AR(1) coefficient (phi)", f"{d:+g}",
                         lambda p, d=d: replace(p, phi_add=p.phi_add + d)))
    for f in (0.90, 0.95, 1.05, 1.10):
        variants.append(("grey parameter a", f"x{f:g}", lambda p, f=f: replace(p, a_mult=p.a_mult * f)))
        variants.append(("grey parameter b", f"x{f:g}", lambda p, f=f: replace(p, b_mult=p.b_mult * f)))
    m0_steps = (-6, -3, 3, 6) if ctx.period == 12 else (-2, -1, 1, 2)
    for d in m0_steps:
        variants.append(("training window (residual start m0)", f"{d:+d}",
                         lambda p, d=d: replace(p, m0=max(3, p.m0 + d))))

    rows = [{"Parameter": "BASE", "Setting": "tuned: " + p_final.label(), "Holdout RMSE": base[0],
             "Holdout MAE": base[1], "Target-window total (MWh)": base[2],
             "dRMSE (%)": 0.0, "dMAE (%)": 0.0, "dForecast (%)": 0.0}]
    for name, label, mod in variants:
        if mod(p_train) == p_train and mod(p_final) == p_final:
            continue
        r = evaluate(mod)
        rows.append({"Parameter": name, "Setting": label, "Holdout RMSE": r[0], "Holdout MAE": r[1],
                     "Target-window total (MWh)": r[2],
                     "dRMSE (%)": (r[0] / base[0] - 1) * 100, "dMAE (%)": (r[1] / base[1] - 1) * 100,
                     "dForecast (%)": (r[2] / base[2] - 1) * 100})

    # Training-window configurations: keep the hold-out years fixed and change which history is used.
    windows = []
    start_2015 = int(np.searchsorted(ctx.dates[:ctx.n_obs].year, 2015))
    if 0 < start_2015 < n_train - 4:
        windows.append(("training window (history used)", "from 2015 (paper scope)", start_2015))
    for years in ((10, 8) if ctx.period == 1 else (8, 6)):
        drop = ctx.n_obs - years * ctx.period
        if 0 < drop < n_train - 4:
            windows.append(("training window (history used)", f"last {years} years", drop))
    for name, label, drop in windows:
        c2 = drop_oldest(ctx, drop)
        r = evaluate(ident, c2, n_train - drop, c2.n_obs)
        rows.append({"Parameter": name, "Setting": label, "Holdout RMSE": r[0], "Holdout MAE": r[1],
                     "Target-window total (MWh)": r[2],
                     "dRMSE (%)": (r[0] / base[0] - 1) * 100, "dMAE (%)": (r[1] / base[1] - 1) * 100,
                     "dForecast (%)": (r[2] / base[2] - 1) * 100})
    return pd.DataFrame(rows)


def sensitivity_scenarios(ctx: Ctx, models: list[BaseModel], n_train: int, y0: int, y1: int) -> pd.DataFrame:
    """Same input perturbations applied to every model; reports % change of the target-window total."""
    n = ctx.n_obs
    H = len(ctx.dates) - n
    L = 12 if ctx.period == 12 else 1
    for m in models:
        m.use(n)

    def totals(c: Ctx, nobs: int):
        out = {}
        for m in models:
            try:
                f = m.forecast(c, nobs, len(c.dates) - nobs)
                out[m.name] = target_total(c, f, nobs, y0, y1)
            except Exception:
                out[m.name] = np.nan
        return out

    base = totals(ctx, n)
    scen = []
    for f in (0.90, 0.95, 1.05, 1.10):
        y2 = ctx.y.copy()
        y2[-L:] *= f
        scen.append((f"Latest {'12 months' if L == 12 else 'year'} {f - 1:+.0%} (data revision/shock)", replace(ctx, y=y2)))
    max_drop = 3 if len(ctx.y) // ctx.period > 8 else 1
    for k in range(1, max_drop + 1):
        scen.append((f"Oldest {k} year(s) removed (shorter history)", drop_oldest(ctx, k * ctx.period)))
    rows = []
    for label, c2 in scen:
        nobs = len(c2.y)
        for m in models:
            m.use(n)
        t = totals(c2, nobs)
        row = {"Scenario": label}
        for m in models:
            row[m.name] = (t[m.name] / base[m.name] - 1) * 100
        rows.append(row)
    return pd.DataFrame(rows)


def monte_carlo(ctx: Ctx, models: list[BaseModel], n_train: int, n_draws: int, sigma: float, seed: int,
                y0: int, y1: int) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Multiplicative lognormal noise on the observed series; hyper-parameters / orders stay fixed."""
    rng = np.random.default_rng(seed)
    n = ctx.n_obs
    H = len(ctx.dates) - n
    n_test = n - n_train
    rec = []
    for i in range(n_draws):
        c2 = replace(ctx, y=ctx.y * np.exp(rng.normal(0, sigma, n)))
        for m in models:
            try:
                m.use(n)
                tot = target_total(c2, m.forecast(c2, n, H), n, y0, y1)
                m.use(n_train)
                fh = m.forecast(c2, n_train, n_test)
                rmse = float(np.sqrt(np.mean((ctx.y[n_train:] - fh) ** 2)))
                rec.append({"draw": i, "Model": m.name, "Target total (MWh)": tot, "Holdout RMSE (vs true)": rmse})
            except Exception:
                pass
    for m in models:
        m.use(n)
    raw = pd.DataFrame(rec)
    summ = raw.groupby("Model").agg(
        **{"Mean total (MWh)": ("Target total (MWh)", "mean"),
           "SD total (MWh)": ("Target total (MWh)", "std"),
           "P5 total (MWh)": ("Target total (MWh)", lambda v: np.percentile(v, 5)),
           "P95 total (MWh)": ("Target total (MWh)", lambda v: np.percentile(v, 95)),
           "Mean holdout RMSE": ("Holdout RMSE (vs true)", "mean"),
           "SD holdout RMSE": ("Holdout RMSE (vs true)", "std")})
    summ["CV total (%)"] = summ["SD total (MWh)"] / summ["Mean total (MWh)"] * 100
    summ = summ.reindex([m.name for m in models if m.name in summ.index])
    return summ, raw


# --------------------------------------------------------------------------------------
# Figures
# --------------------------------------------------------------------------------------
def make_figures(out: Path, ctx: Ctx, hist: dict, bt: dict, final: dict, annual_tbl: pd.DataFrame,
                 oat: pd.DataFrame | None, scen: pd.DataFrame | None, mc_raw: pd.DataFrame | None,
                 y0: int, y1: int, main_names: list[str], tag: str) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plt.rcParams.update({"font.size": 10, "axes.spines.top": False, "axes.spines.right": False,
                         "axes.grid": True, "grid.alpha": 0.25, "figure.dpi": 110})
    n = ctx.n_obs
    obs_dates = ctx.dates[:n]
    unit = "MWh"

    def save(fig, name, title):
        fig.suptitle(title + tag, fontsize=12, fontweight="bold")
        fig.tight_layout()
        fig.savefig(out / name, dpi=160)
        plt.close(fig)

    # 1 history
    fig, ax = plt.subplots(1, 3 if ctx.period == 12 else 2, figsize=(15 if ctx.period == 12 else 10, 4.2))
    ax[0].plot(obs_dates, ctx.y, color=MODEL_COLORS["Actual"], lw=1.3)
    ax[0].set_title(f"{'Monthly' if ctx.period == 12 else 'Annual'} consumption ({unit})")
    ann = hist["annual"]
    comp = ann[ann["Complete year"]]
    ax[1].bar(comp.index, comp["Total (MWh)"], color="#56B4E9")
    ax1b = ax[1].twinx()
    ax1b.plot(comp.index, comp["YoY growth (%)"], color=MODEL_COLORS["AWECGM"], marker="o")
    ax1b.set_ylabel("YoY growth (%)", color=MODEL_COLORS["AWECGM"])
    ax1b.grid(False)
    ax[1].set_title("Annual total and YoY growth")
    if ctx.period == 12:
        ax[2].bar(hist["seasonal"]["Month"], hist["seasonal"]["Seasonal index"], color="#009E73")
        ax[2].axhline(1, color="k", lw=0.8)
        ax[2].set_title("Seasonal index (1 = average month)")
    save(fig, "fig1_history.png", "Historical trend")

    # 2 backtest
    n_train = bt["n_train"]
    fig, ax = plt.subplots(1, 2, figsize=(14, 4.4), sharey=True)
    d_test = ctx.dates[n_train:n]
    for a_, key, ttl in ((ax[0], "hold", f"Hold-out: {len(d_test)}-period multi-step forecast"),
                         (ax[1], "roll", "Rolling-origin one-step-ahead")):
        a_.plot(obs_dates[max(0, n_train - 36):n_train], ctx.y[max(0, n_train - 36):n_train], color="#999", lw=1)
        a_.plot(d_test, bt["actual"], color=MODEL_COLORS["Actual"], lw=2, label="Actual")
        for nm in main_names:
            a_.plot(d_test, bt[key][nm], color=MODEL_COLORS[nm], lw=1.6, label=nm)
        a_.set_title(ttl)
    ax[0].legend(ncol=2, fontsize=8)
    save(fig, "fig2_backtest.png", "Back-test on the last observed periods")

    # 3 metrics
    fig, ax = plt.subplots(2, 3, figsize=(14, 7))
    for r, (key, lab) in enumerate((("hold_metrics", "Hold-out"), ("roll_metrics", "Rolling 1-step"))):
        tbl = bt[key].loc[main_names]
        for c, met in enumerate(("MAE", "RMSE", "MAPE (%)")):
            bars = ax[r, c].bar(tbl.index, tbl[met], color=[MODEL_COLORS[m] for m in tbl.index])
            ax[r, c].set_title(f"{lab}: {met}")
            ax[r, c].bar_label(bars, fmt="%.1f", fontsize=8)
            ax[r, c].tick_params(axis="x", labelsize=8)
    save(fig, "fig3_metrics.png", "Accuracy comparison (lower is better)")

    # 4 monthly/periodic forecast
    fig, ax = plt.subplots(figsize=(13, 4.8))
    ax.plot(obs_dates, ctx.y, color=MODEL_COLORS["Actual"], lw=1.4, label="Actual")
    fd = ctx.dates[n:]
    for nm in main_names:
        ax.plot(fd, final["fc"][nm], color=MODEL_COLORS[nm], lw=1.6, label=nm)
    ax.axvspan(pd.Timestamp(y0, 1, 1), pd.Timestamp(y1, 12, 31), color="#F0E442", alpha=0.25, label=f"{y0}-{y1}")
    ax.set_ylabel(unit)
    ax.legend(ncol=3, fontsize=8)
    save(fig, "fig4_forecast.png", "Forecast to the end of the target window")

    # 5 annual forecast
    fig, ax = plt.subplots(figsize=(11, 4.6))
    years = list(annual_tbl.index)
    w = 0.8 / (len(main_names) + 1)
    act = ann["Total (MWh)"].where(ann["Complete year"])
    ax.bar(act.index, act.values, width=w, color=MODEL_COLORS["Actual"], label="Actual")
    for i, nm in enumerate(main_names):
        ax.bar(np.array(years) + (i + 1) * w - 0.4 + w / 2, annual_tbl[nm], width=w,
               color=MODEL_COLORS[nm], label=nm)
    ax.set_ylabel(f"Annual total ({unit})")
    ax.legend(ncol=3, fontsize=8)
    save(fig, "fig5_annual.png", "Annual totals: actual vs forecasts")

    # 6 sensitivity
    if oat is not None:
        fig, ax = plt.subplots(1, 3 if scen is not None else 2, figsize=(19 if scen is not None else 12, 5.6))
        o = oat[oat["Parameter"] != "BASE"].copy()
        o["lbl"] = o["Parameter"].str.split(" ").str[0] + " = " + o["Setting"]
        for a_, col, ttl in ((ax[0], "dRMSE (%)", "Change in hold-out RMSE (%)"),
                             (ax[1], "dForecast (%)", f"Change in {y0}-{y1} forecast total (%)")):
            oo = o.reindex(o[col].abs().sort_values().index)
            a_.barh(oo["lbl"], oo[col], color=np.where(oo[col] >= 0, "#D55E00", "#0072B2"))
            a_.axvline(0, color="k", lw=0.8)
            a_.set_title(ttl, fontsize=10)
            a_.tick_params(axis="y", labelsize=7)
        if scen is not None:
            sc = scen.set_index("Scenario")[main_names]
            sc.index = [s[:42] for s in sc.index]
            sc.plot.barh(ax=ax[2], color=[MODEL_COLORS[m] for m in main_names], width=0.8)
            ax[2].axvline(0, color="k", lw=0.8)
            ax[2].set_title(f"Input scenarios: change in {y0}-{y1} total (%)", fontsize=9)
            ax[2].tick_params(axis="y", labelsize=7)
            ax[2].legend(fontsize=7)
        save(fig, "fig6_sensitivity.png", "Sensitivity analysis")

    # 7 Monte Carlo
    if mc_raw is not None and len(mc_raw):
        fig, ax = plt.subplots(1, 2, figsize=(12, 4.6))
        for a_, col, ttl in ((ax[0], "Target total (MWh)", f"{y0}-{y1} total forecast"),
                             (ax[1], "Holdout RMSE (vs true)", "Hold-out RMSE")):
            data = [mc_raw[mc_raw["Model"] == m][col].values for m in main_names]
            bp = a_.boxplot(data, patch_artist=True, tick_labels=main_names)
            for patch, nm in zip(bp["boxes"], main_names):
                patch.set_facecolor(MODEL_COLORS[nm])
                patch.set_alpha(0.7)
            a_.set_title(ttl, fontsize=10)
        save(fig, "fig7_montecarlo.png", "Monte-Carlo input-noise robustness")


# --------------------------------------------------------------------------------------
# Excel export
# --------------------------------------------------------------------------------------
def write_excel(path: Path, sheets: dict[str, pd.DataFrame]) -> None:
    with pd.ExcelWriter(path, engine="openpyxl") as xw:
        for name, df in sheets.items():
            df.to_excel(xw, sheet_name=name[:31], index=not isinstance(df.index, pd.RangeIndex))
            ws = xw.sheets[name[:31]]
            for col in ws.columns:
                width = max(len(str(c.value)) if c.value is not None else 0 for c in col[:60]) + 2
                ws.column_dimensions[col[0].column_letter].width = min(max(width, 10), 60)
            ws.freeze_panes = "B2"


# --------------------------------------------------------------------------------------
# PDF report (results + plain-language description)
# --------------------------------------------------------------------------------------
def build_pdf_report(path: Path, R: dict) -> bool:
    """Write the full results report as one PDF. Returns False (with a message) if reportlab is missing."""
    try:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle
        from reportlab.lib.units import mm
        from reportlab.lib.utils import ImageReader
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.ttfonts import TTFont
        from reportlab.platypus import (Image, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer,
                                        Table, TableStyle)
        import matplotlib
        from xml.sax.saxutils import escape
    except ImportError:
        log("[pdf] reportlab is not installed - run:  pip install reportlab   (the PDF report was skipped)")
        return False

    fdir = Path(matplotlib.get_data_path()) / "fonts" / "ttf"
    for nm, fn in (("DV", "DejaVuSans.ttf"), ("DV-B", "DejaVuSans-Bold.ttf"), ("DV-I", "DejaVuSans-Oblique.ttf"),
                   ("DV-BI", "DejaVuSans-BoldOblique.ttf")):
        pdfmetrics.registerFont(TTFont(nm, str(fdir / fn)))
    pdfmetrics.registerFontFamily("DV", normal="DV", bold="DV-B", italic="DV-I", boldItalic="DV-BI")

    INK, ACC, SOFT = colors.HexColor("#1F2A37"), colors.HexColor("#0B6E4F"), colors.HexColor("#EEF4F1")
    st = {
        "title": ParagraphStyle("title", fontName="DV-B", fontSize=26, leading=31, textColor=ACC, spaceAfter=6),
        "sub": ParagraphStyle("sub", fontName="DV", fontSize=12.5, leading=17, textColor=INK, spaceAfter=10),
        "h1": ParagraphStyle("h1", fontName="DV-B", fontSize=15, leading=19, textColor=ACC, spaceBefore=4, spaceAfter=6, keepWithNext=1),
        "h2": ParagraphStyle("h2", fontName="DV-B", fontSize=11, leading=14, textColor=INK, spaceBefore=8, spaceAfter=3, keepWithNext=1),
        "p": ParagraphStyle("p", fontName="DV", fontSize=9, leading=13, textColor=INK, spaceAfter=5),
        "b": ParagraphStyle("b", fontName="DV", fontSize=9, leading=13, textColor=INK, leftIndent=12, bulletIndent=2, spaceAfter=3),
        "cap": ParagraphStyle("cap", fontName="DV-I", fontSize=8, leading=10.5, textColor=colors.HexColor("#4B5563"), spaceAfter=8),
        "cell": ParagraphStyle("cell", fontName="DV", fontSize=7.4, leading=9.2, textColor=INK),
        "cellb": ParagraphStyle("cellb", fontName="DV-B", fontSize=7.4, leading=9.2, textColor=colors.white),
        "box": ParagraphStyle("box", fontName="DV", fontSize=9, leading=13, textColor=INK, backColor=SOFT,
                              borderPadding=(6, 6, 6, 6), spaceBefore=4, spaceAfter=10),
        "warn": ParagraphStyle("warn", fontName="DV-B", fontSize=10, leading=14, textColor=colors.HexColor("#9B1C1C"),
                               backColor=colors.HexColor("#FDECEC"), borderPadding=(7, 7, 7, 7), spaceBefore=6, spaceAfter=12),
    }
    W = A4[0] - 36 * mm
    demo = R["demo"]
    out = []

    def P(t, s="p"):
        out.append(Paragraph(t, st[s]))

    def B(t):
        out.append(Paragraph(t, st["b"], bulletText="\u2022"))

    def n0(v):
        return f"{v:,.0f}"

    def n1(v):
        return f"{v:,.1f}"

    def n2(v):
        return f"{v:,.2f}"

    def fcell(v, d=2, pct=False):
        if isinstance(v, (bool, np.bool_)):
            return "yes" if v else "no"
        if isinstance(v, (int, np.integer)):
            return str(v)
        if isinstance(v, (float, np.floating)):
            return "-" if np.isnan(v) else f"{v:,.{d}f}"
        return escape(str(v))

    def table(df: pd.DataFrame, digits=2, first_w=None, index=True, col_digits: dict | None = None, bold_min: list | None = None):
        d = df.reset_index() if index else df.copy()
        cols = list(d.columns)
        rows = [[Paragraph(escape(str(c)), st["cellb"]) for c in cols]]
        best = {}
        for c in (bold_min or []):
            if c in d.columns:
                best[c] = int(np.argmin(d[c].astype(float).values))
        for i in range(len(d)):
            cells = []
            for c in cols:
                v = d[c].iloc[i]
                dg = (col_digits or {}).get(c, digits)
                txt = fcell(v, dg)
                if c in best and best[c] == i:
                    txt = f"<b>{txt}</b>"
                cells.append(Paragraph(txt, st["cell"]))
            rows.append(cells)
        n = len(cols)
        fw = first_w or W / n
        cw = [fw] + [(W - fw) / (n - 1)] * (n - 1) if n > 1 else [W]
        t = Table(rows, colWidths=cw, repeatRows=1)
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), ACC), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, SOFT]),
            ("LINEBELOW", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5D1")),
            ("TOPPADDING", (0, 0), (-1, -1), 2.2), ("BOTTOMPADDING", (0, 0), (-1, -1), 2.2),
            ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3)]))
        out.append(t)
        out.append(Spacer(1, 4))

    def fig(name: str, caption: str):
        f = R["out"] / name
        if not f.exists():
            return
        iw, ih = ImageReader(str(f)).getSize()
        w = W
        h = w * ih / iw
        if h > 150 * mm:
            h = 150 * mm
            w = h * iw / ih
        out.append(KeepTogether([Image(str(f), width=w, height=h), Paragraph(caption, st["cap"])]))

    ctx, hist, bt = R["ctx"], R["hist"], R["bt"]
    main_names, y0, y1 = R["main_names"], R["y0"], R["y1"]
    n = ctx.n_obs
    n_test = n - bt["n_train"]
    unit_p = "month" if ctx.period == 12 else "year"
    hm, rm = bt["hold_metrics"], bt["roll_metrics"]
    others = [m for m in main_names if m != "AWECGM"]
    annual, growth, cagr_df = R["annual"], R["growth"], R["cagr_df"]
    first_d, last_d = ctx.dates[0], ctx.dates[n - 1]

    # ------------------------------------------------------------------ cover
    out.append(Spacer(1, 22 * mm))
    P("GREYFLUX", "title")
    P("Predictive Analysis of Electricity Consumption in Oriental Mindoro Province Using the "
      "Adaptive Weighted Error-Corrected Grey Model (AWECGM)", "sub")
    P("Results report &nbsp;&middot;&nbsp; generated " + pd.Timestamp.now().strftime("%d %B %Y, %H:%M"), "sub")
    if demo:
        P("SYNTHETIC DEMO DATA \u2013 NOT REAL. This run used --demo, so every number, table and figure in this report "
          "comes from an artificial series made only to show how the report looks. None of it is a forecast for "
          "Oriental Mindoro. Run without --demo so GREYFLUX searches the internet for real data.", "warn")
    P(f"<b>Data used:</b> {escape(R['data_source'])}<br/><b>Period:</b> {first_d.strftime('%B %Y')} \u2013 "
      f"{last_d.strftime('%B %Y')} ({n} {unit_p}s, unit MWh)<br/><b>Models compared:</b> AWECGM (proposed), "
      f"GM(1,1), ARIMA" + (", SARIMA" if ctx.period == 12 else "") +
      f"<br/><b>Target forecast window:</b> {y0}\u2013{y1}", "box")
    P("This report answers the four research questions of the study: (1) historical trend, (2) accuracy of AWECGM "
      "(MAE, RMSE, sensitivity), (3) forecasts for the target window, and (4) comparison with ARIMA/SARIMA. "
      "Each table is followed by a short plain-language description of what it shows.")
    out.append(PageBreak())

    # ------------------------------------------------------------------ 1 summary
    P("1. Summary of results", "h1")
    best_h, best_r = hm.loc[main_names, "RMSE"].idxmin(), rm.loc[main_names, "RMSE"].idxmin()
    a_h, a_r = hm.loc["AWECGM"], rm.loc["AWECGM"]
    B(f"<b>Data.</b> {n} {unit_p}ly observations from {first_d.strftime('%b %Y')} to {last_d.strftime('%b %Y')}. "
      f"Complete-year CAGR {hist['cagr']:.2f}% per year." if "cagr" in hist else f"<b>Data.</b> {n} observations.")
    B(f"<b>Accuracy of AWECGM (RQ2).</b> On the {n_test}-{unit_p} hold-out forecast AWECGM scored MAE = {n0(a_h['MAE'])} MWh and "
      f"RMSE = {n0(a_h['RMSE'])} MWh (MAPE {a_h['MAPE (%)']:.2f}%). On one-step rolling forecasts: MAE = {n0(a_r['MAE'])} MWh, "
      f"RMSE = {n0(a_r['RMSE'])} MWh (MAPE {a_r['MAPE (%)']:.2f}%).")
    cmp_txt = "; ".join(f"{m}: MAE {n0(hm.loc[m, 'MAE'])} / RMSE {n0(hm.loc[m, 'RMSE'])}" for m in others)
    B(f"<b>Versus the comparison models (RQ4), hold-out.</b> {cmp_txt}. Lowest hold-out RMSE: <b>{best_h}</b>. "
      f"Lowest rolling one-step RMSE: <b>{best_r}</b>.")
    dm = R["dm"]
    dm_txt = "; ".join(f"vs {k}: {r['Verdict (5%)']} (p = {r['p-value']:.3f})" if not np.isnan(r["p-value"])
                       else f"vs {k}: {r['Verdict (5%)']}" for k, r in dm.iterrows())
    B(f"<b>Statistical test.</b> Diebold\u2013Mariano on rolling one-step errors \u2013 {dm_txt}.")
    tw = annual[annual["Target window"]]
    aw_tot = tw["AWECGM"]
    B(f"<b>Forecast (RQ3).</b> AWECGM projects " + ", ".join(f"{y}: {n0(v)} MWh" for y, v in aw_tot.items()) +
      f" \u2013 a {y0}\u2013{y1} total of {n0(aw_tot.sum())} MWh.")
    oat = R["oat"]
    non_base = oat[oat["Parameter"] != "BASE"]
    top = non_base.loc[non_base["dForecast (%)"].abs().idxmax()]
    B(f"<b>Sensitivity.</b> The largest one-parameter swing in the {y0}\u2013{y1} AWECGM forecast is "
      f"{top['dForecast (%)']:+.1f}% ({top['Parameter']}: {top['Setting']}).")
    if demo:
        P("Reminder: all figures above are from synthetic demo data.", "warn")

    # ------------------------------------------------------------------ 2 data and method
    P("2. Data and method", "h1")
    P("2.1 Data", "h2")
    freq_word = "monthly" if ctx.period == 12 else "annual"
    if demo:
        P("Electricity consumption in this report is a SYNTHETIC monthly series made only to show the output. "
          "It is not ORMECO data and it is not a forecast for Oriental Mindoro.")
    else:
        P(f"Electricity consumption is the {freq_word} energy delivered in the province (ORMECO), expressed in MWh. "
          "The figures are taken from published ORMECO / DOE / PSA sources found on the internet. "
          "Weather, prices, and private generation are outside the model, as stated in the study's scope.")
        if ctx.period == 1:
            P("A complete machine-readable monthly actual series of 60 or more months was not published online, "
              "so the model uses the real annual ORMECO offtake series. Later DOE, PSA, and ORMECO sales or "
              "consumption figures are kept as cross-checks because those definitions differ from offtake. "
              "Monthly values for 2023 onward in the cooperative procurement plan are forecasts and are not used as history.")
    P(f"<b>Source:</b> {escape(R['data_source'])}")
    P("2.2 The AWECGM model", "h2")
    P("<b>Final forecast = Grey-model prediction + Predicted error correction</b><br/>"
      "<i>\u00CA</i><sub>o+h|o</sub> = <i>\u00CA</i><sup>G</sup><sub>o+h|o</sub> + <i>r\u0302</i><sub>o+h|o</sub>", "box")
    B("<b>AGO.</b> The consumption series is accumulated (cumulative sum) so that short-term swings are smoothed.")
    B("<b>EWLS.</b> The grey parameters <i>a</i> and <i>b</i> are estimated by exponentially weighted least squares, "
      "minimising \u03A3 \u03BB<sup>o\u2212k</sup>[E<sup>(0)</sup>(k) + a\u00B7z<sup>(1)</sup>(k) \u2212 b]<sup>2</sup>. "
      "A forgetting factor \u03BB &lt; 1 gives recent months more weight (the \u201Cadaptive weighting\u201D); \u03BB is chosen on the "
      "training data only.")
    B("<b>GM(1,1) response and IAGO.</b> The fitted accumulated response is differenced back to MWh.")
    ar_need = 36 if ctx.period == 12 else 5
    B("<b>AR(1) residual correction.</b> The out-of-sample one-step errors of the grey stage, r<sub>t</sub>, are modelled as "
      "r<sub>t</sub> = c + \u03C6\u00B7r<sub>t\u22121</sub> + \u03B5<sub>t</sub>, and projected forward with "
      "<i>r\u0302</i><sub>o+h|o</sub> = c/(1\u2212\u03C6) + \u03C6<sup>h</sup>(r<sub>o</sub> \u2212 c/(1\u2212\u03C6)). The correction starts only once at "
      f"least {ar_need} out-of-sample residuals exist"
      + (" , as the study specifies." if ctx.period == 12 else
         ". The study's threshold of 36 applies to monthly data; with annual data the threshold is scaled to 5 years."))
    if ctx.period == 12:
        B("<b>Seasonality.</b> Monthly data are seasonally adjusted (multiplicative ratio-to-moving-average) before the grey model and "
          "restored afterwards, so that the comparison with the seasonal SARIMA model is fair. GM(1,1) gets the same treatment.")
    else:
        B("<b>Seasonality.</b> The series is annual, so there is no monthly seasonal profile. SARIMA is skipped and the comparison is "
          "AWECGM versus GM(1,1) and ARIMA.")
    P("2.3 Comparison models and evaluation", "h2")
    P("<b>GM(1,1)</b> is the classical grey model (equal weights, no correction). <b>ARIMA</b> and <b>SARIMA</b> orders are chosen by AIC "
      "(ADF test for differencing) on the training window only. An extra \u201CARIMA (deseasonalised)\u201D is reported as a fairness check "
      "because plain ARIMA ignores seasonality. Two back-tests are used: (A) a <b>hold-out</b> in which each model forecasts the whole last "
      f"{n_test} {unit_p}s in one go \u2013 the same task as the {y0}\u2013{y1} forecast \u2013 and (B) a <b>rolling-origin</b> test of one-step-ahead "
      "forecasts, with models updated after each new observation.")
    P("<b>How to read the metrics.</b> MAE is the average absolute error in MWh; RMSE is the root of the average squared error "
      "and punishes large misses more. Lower is better for both. MAPE/sMAPE are relative errors in %, NRMSE is RMSE divided by the mean demand, "
      "R\u00B2 is the share of variation explained, Bias is the average (forecast \u2212 actual) and MASE compares the error with a naive "
      "seasonal forecast (below 1 beats the naive forecast).", "box")

    # ------------------------------------------------------------------ 3 RQ1
    P("3. Historical consumption trend (RQ1)", "h1")
    ann = hist["annual"].copy()
    ann.index.name = "Year"
    ann_show = ann[["Total (MWh)", "Months", "YoY growth (%)"]] if "Months" in ann.columns else ann[["Total (MWh)", "YoY growth (%)"]]
    table(ann_show, 2, first_w=22 * mm, col_digits={"Total (MWh)": 0})
    if "cagr" in hist:
        a0, a1 = hist["span"]
        full = ann[ann["Complete year"]]["Total (MWh)"]
        yoy = ann["YoY growth (%)"].dropna()
        txt = (f"Between {a0} and {a1} annual consumption moved from {n0(full.iloc[0])} to {n0(full.iloc[-1])} MWh, a compound growth of "
               f"<b>{hist['cagr']:.2f}% per year</b> (linear trend about {n0(hist['slope'])} MWh more each year). ")
        if len(yoy):
            txt += (f"Year-on-year growth was strongest in {int(yoy.idxmax())} ({yoy.max():+.1f}%) and weakest in {int(yoy.idxmin())} "
                    f"({yoy.min():+.1f}%).")
        P(txt)
    if "seasonal" in hist:
        s_ = hist["seasonal"].set_index("Month")["Seasonal index"]
        P(f"The monthly profile is seasonal: demand peaks in <b>{s_.idxmax()}</b> (index {s_.max():.3f}, i.e. {abs(s_.max() - 1) * 100:.1f}% above the "
          f"average month) and is lowest in <b>{s_.idxmin()}</b> (index {s_.min():.3f}, {abs(1 - s_.min()) * 100:.1f}% below).")
    fig("fig1_history.png", "Figure 1. Monthly series, annual totals with year-on-year growth, and the seasonal profile.")
    out.append(PageBreak())

    # ------------------------------------------------------------------ 4 RQ2 / RQ4
    P("4. Accuracy of AWECGM and comparison with ARIMA / SARIMA (RQ2, RQ4)", "h1")
    cols = ["MAE", "RMSE", "MAPE (%)", "sMAPE (%)", "NRMSE (%)", "R2", "Bias (pred-actual)", "MASE"]
    P(f"4.1 Hold-out test (last {n_test} {unit_p}s)", "h2")
    table(hm.loc[main_names, cols], 2, first_w=22 * mm, col_digits={"MAE": 0, "RMSE": 0, "Bias (pred-actual)": 0, "R2": 3, "MASE": 3},
          bold_min=["MAE", "RMSE", "MAPE (%)", "sMAPE (%)", "NRMSE (%)", "MASE"])
    P(f"Each model forecast all {n_test} held-out {unit_p}s at once after seeing only the earlier data. <b>{best_h}</b> has the lowest RMSE "
      f"({n0(hm.loc[best_h, 'RMSE'])} MWh); AWECGM has RMSE {n0(a_h['RMSE'])} MWh and MAE {n0(a_h['MAE'])} MWh, "
      f"{'better' if a_h['RMSE'] < hm.loc[others, 'RMSE'].min() else 'not better'} than the best comparison model "
      f"({others[int(np.argmin(hm.loc[others, 'RMSE'].values))]}, {n0(hm.loc[others, 'RMSE'].min())} MWh). Best value per column in bold.")
    P(f"4.2 Rolling one-step test", "h2")
    table(rm.loc[main_names, cols], 2, first_w=22 * mm, col_digits={"MAE": 0, "RMSE": 0, "Bias (pred-actual)": 0, "R2": 3, "MASE": 3},
          bold_min=["MAE", "RMSE", "MAPE (%)", "sMAPE (%)", "NRMSE (%)", "MASE"])
    P(f"Here every model predicts only the next {unit_p} and is updated after each real observation, which is how a utility would use it day to day. "
      f"The lowest RMSE is <b>{best_r}</b>. AWECGM's RMSE is {n0(a_r['RMSE'])} MWh against "
      + ", ".join(f"{n0(rm.loc[m, 'RMSE'])} MWh for {m}" for m in others) + ".")
    P("4.3 Statistical significance (Diebold\u2013Mariano)", "h2")
    dmt = dm.copy()
    table(dmt, 4, first_w=26 * mm)
    P("A negative DM statistic means AWECGM's squared errors are smaller. A p-value below 0.05 means the difference is unlikely to be chance; "
      "otherwise the two models are statistically indistinguishable on this test sample.")
    if len(bt["annual_blocks"]):
        piv = bt["annual_blocks"][bt["annual_blocks"]["Model"].isin(main_names)].pivot(
            index="Model", columns="Forecast year", values="Error (%)").loc[main_names]
        piv.columns = [f"Year {c} error (%)" for c in piv.columns]
        P("4.4 Error of the annual total in the hold-out forecast", "h2")
        table(piv, 2, first_w=22 * mm)
        P("Positive = the model over-forecast the year's total, negative = under-forecast. Utilities plan on annual energy, so this is the error that matters for procurement.")
    P("4.5 What each AWECGM component adds (ablation)", "h2")
    table(R["abl"], 2, first_w=44 * mm, col_digits={c: 0 for c in R["abl"].columns})
    P("Reading top to bottom: the classical GM(1,1), then adding adaptive weights, then adding the AR(1) residual correction "
      "(full AWECGM). A falling error down the table means each added component helped on this data.")
    if R["fair"] is not None:
        P("4.6 Fairness check on seasonality", "h2")
        table(R["fair"], 2, first_w=44 * mm, col_digits={c: 0 for c in R["fair"].columns})
        P("Plain ARIMA ignores monthly seasonality, which handicaps it. The deseasonalised row gives ARIMA the same seasonal adjustment the grey models receive.")
    fig("fig2_backtest.png", "Figure 2. Hold-out and rolling forecasts against actual consumption.")
    fig("fig3_metrics.png", "Figure 3. Accuracy comparison (lower is better).")
    out.append(PageBreak())

    # ------------------------------------------------------------------ 5 RQ3
    P(f"5. Forecast {y0}\u2013{y1} (RQ3)", "h1")
    P("5.1 Annual forecasts and growth", "h2")
    at = annual.drop(columns=["Target window"]).copy()
    at.index.name = "Year"
    g2 = growth.copy()
    g2.columns = [c.replace(" YoY (%)", " YoY %") for c in g2.columns]
    comb = at.join(g2)
    table(comb, 2, first_w=16 * mm, col_digits={m: 0 for m in main_names})
    P(f"Totals are in MWh. Years before {y0} (if shown) are bridge years that must be forecast to reach the target window; "
      f"\u201CActual+forecast\u201D marks a year that is partly observed. YoY % compares each year with the previous one "
      f"(the first row with the last complete actual year, {R['base_year']}).")
    P(f"5.2 Summary of the {y0}\u2013{y1} window", "h2")
    cd = cagr_df.copy()
    cd.index.name = "Model"
    table(cd, 2, first_w=22 * mm, col_digits={c: 0 for c in cd.columns if "total" in c})
    aw_c = cd.loc["AWECGM"]
    P(f"AWECGM expects <b>{n0(aw_c.iloc[0])} MWh</b> in total over {y0}\u2013{y1}, growing at about "
      f"<b>{aw_c.iloc[1]:.2f}% per year</b>; the last year is {aw_c.iloc[2]:+.1f}% against {R['base_year']}.")
    P("5.3 Monthly forecasts in the target window", "h2")
    mt = R["monthly"][R["monthly"]["In target window"]].copy()
    mt = mt[["AWECGM: grey prediction E^G", "AWECGM: predicted correction r^"] + main_names]
    mt.columns = ["Grey pred. E\u1D33", "Correction r\u0302", "AWECGM final"] + others if False else \
        ["Grey prediction", "Correction", "AWECGM (final)"] + others
    mt.index = [d.strftime("%b %Y") for d in mt.index]
    mt.index.name = "Month"
    table(mt, 0, first_w=22 * mm)
    eg_tot = R["monthly"].loc[R["monthly"]["In target window"], "AWECGM: grey prediction E^G"].sum()
    rh_tot = R["monthly"].loc[R["monthly"]["In target window"], "AWECGM: predicted correction r^"].sum()
    P(f"For AWECGM, <b>Final forecast = Grey prediction + Predicted error correction</b>. Over the window the grey prediction totals {n0(eg_tot)} MWh and "
      f"the AR(1) correction adds {rh_tot:+,.0f} MWh ({rh_tot / eg_tot * 100:+.2f}%). All values in MWh.")
    core = R["core"]
    if core["ar_active"]:
        P(f"The AR(1) residual model was fitted on {core['n_resid']} out-of-sample grey errors: c = {core['c']:+.2f}, \u03C6 = {core['phi']:+.3f}. "
          f"A positive \u03C6 means a month's error tends to carry over into the next, so the correction fades gradually "
          f"toward its long-run mean of {core['c'] / (1 - core['phi']):+,.1f} MWh.")
    else:
        P(f"The AR(1) correction was <b>not active</b>: only {core['n_resid']} out-of-sample residuals were available and the study requires at least 36. "
          "The AWECGM forecast therefore equals its grey prediction.")
    fig("fig4_forecast.png", "Figure 4. Observed series and forecasts to the end of the target window (shaded).")
    fig("fig5_annual.png", "Figure 5. Annual totals: actual versus forecasts.")
    out.append(PageBreak())

    # ------------------------------------------------------------------ 6 sensitivity
    P("6. Sensitivity analysis (RQ2.3, RQ4.3)", "h1")
    P("6.1 One parameter at a time (AWECGM)", "h2")
    o2 = oat[["Parameter", "Setting", "Holdout RMSE", "dRMSE (%)", "dMAE (%)", "dForecast (%)"]]
    table(o2, 2, index=False, first_w=40 * mm, col_digits={"Holdout RMSE": 0})
    rng_f = non_base["dForecast (%)"].abs().max()
    verdict = "stable" if rng_f < 5 else "moderately sensitive" if rng_f < 15 else "highly sensitive"
    P(f"Each row changes one AWECGM parameter relative to its fitted value: forgetting factor \u03BB, AR(1) coefficient \u03C6, grey parameters a and b, "
      f"and the training-window configuration. The table reports the change in hold-out error (dRMSE, dMAE) and in the {y0}\u2013{y1} "
      f"forecast total (dForecast). The largest swing in the forecast is {rng_f:.1f}%, so the model is <b>{verdict}</b> to these parameters. "
      "A negative dRMSE means that setting would have fitted the hold-out better.")
    P("6.2 Input scenarios applied to every model", "h2")
    sc = R["scen"].set_index("Scenario")
    table(sc, 2, first_w=62 * mm)
    P("Each row perturbs the same input and shows the percentage change of each model's target-window total. A smaller number means the model is less shaken "
      "by that change.")
    if R["mc_summ"] is not None:
        P("6.3 Monte-Carlo robustness to noisy data", "h2")
        mcs = R["mc_summ"].copy()
        mcs.index.name = "Model"
        table(mcs, 2, first_w=22 * mm, col_digits={c: 0 for c in mcs.columns if "CV" not in c})
        P(f"The observed series was perturbed {R['mc_draws']} times with {R['mc_sigma']:.1%} random multiplicative noise while the model settings stayed fixed. "
          "The spread (SD, P5\u2013P95, CV) measures robustness to measurement error or data revisions; it is <b>not</b> a statistical prediction interval.")
    fig("fig6_sensitivity.png", "Figure 6. Sensitivity of AWECGM to its parameters and of every model to input scenarios.")
    fig("fig7_montecarlo.png", "Figure 7. Monte-Carlo distribution of the target-window total.")
    out.append(PageBreak())

    # ------------------------------------------------------------------ 7 interpretation
    P("7. Interpretation, assumptions and limitations", "h1")
    P("7.1 What the results mean", "h2")
    if a_h["RMSE"] <= hm.loc[others, "RMSE"].min() and a_r["RMSE"] <= rm.loc[others, "RMSE"].min():
        B("AWECGM had the lowest error on <b>both</b> back-tests, which supports the claim that adaptive weighting plus AR(1) correction improves on the comparison models for this series.")
    elif a_h["RMSE"] <= hm.loc[others, "RMSE"].min() or a_r["RMSE"] <= rm.loc[others, "RMSE"].min():
        B("AWECGM won <b>one</b> of the two back-tests but not the other (see Sections 4.1 and 4.2). The honest reading is mixed evidence: "
          "it is competitive, and which model is best depends on whether the task is multi-step planning or next-period updating.")
    else:
        B("AWECGM did <b>not</b> have the lowest error on either back-test. This should be reported as it is: on this data a comparison model was more accurate.")
    B("A back-test shows how the models would have performed on the most recent past; it cannot guarantee future accuracy, especially "
      "through typhoons, outages, or policy shocks, which the model does not see.")
    P("7.2 Assumptions made where the paper was not explicit", "h2")
    B("The AR(1) residuals are generated by refitting the grey stage before each period (expanding window; first 24 months as warm-up on monthly data).")
    B("The paper names both ARIMA and SARIMA as comparators and gives the forecast window as 2026\u20132028 in Chapter 1 but 2027\u20132029 in Chapter 3. "
      "Both comparators are included and the window is set by --start-year / --end-year (default 2027\u20132029).")
    P("7.3 Limitations", "h2")
    B("Only the consumption series itself is used; weather, prices, economic activity, and private or solar generation are excluded by design.")
    if ctx.period == 1 and not demo:
        B("The public internet sources provide a real annual offtake series through 2022. Years after the last observation, including any years between the data end and the target window, are forecasts.")
    B("Hyper-parameters are tuned on the training window only, so the hold-out result is honest, but with a short history the choice of \u03BB is itself uncertain (see Section 6).")
    B("Sensitivity varies the forgetting factor \u03BB, the AR(1) coefficient \u03C6, the grey parameters a and b, and the training-window configuration.")
    if demo:
        P("All conclusions above are about the synthetic demo series. Run without --demo so GREYFLUX searches the internet for real Oriental Mindoro data before drawing any conclusion.", "warn")

    P("Appendix A. Settings selected by the data", "h1")
    table(R["settings"], 2, index=False, first_w=45 * mm)
    P("Appendix B. Computational cost", "h1")
    table(R["runtime"], 3, first_w=44 * mm)
    P("Appendix C. Reproducibility", "h1")
    P(f"Random seed {R['seed']}; hold-out length {n_test} {unit_p}s; anchor = {R['anchor']}. All tables are also saved in greyflux_results.xlsx; the full console log is in report.txt.")

    def decorate(canvas, doc):
        canvas.saveState()
        canvas.setFont("DV", 7.5)
        canvas.setFillColor(colors.HexColor("#6B7280"))
        canvas.drawString(18 * mm, 10 * mm, "GREYFLUX \u2013 AWECGM electricity forecasting, Oriental Mindoro")
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Page {doc.page}")
        if demo:
            canvas.setFillColor(colors.HexColor("#9B1C1C"))
            canvas.setFont("DV-B", 8)
            canvas.drawCentredString(A4[0] / 2, A4[1] - 10 * mm, "SYNTHETIC DEMO DATA \u2013 NOT REAL")
            canvas.setFillColor(colors.Color(0.6, 0.1, 0.1, alpha=0.07))
            canvas.setFont("DV-B", 54)
            canvas.translate(A4[0] / 2, A4[1] / 2)
            canvas.rotate(40)
            canvas.drawCentredString(0, 0, "DEMO DATA")
        canvas.restoreState()

    doc = SimpleDocTemplate(str(path), pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm,
                            bottomMargin=16 * mm, title="GREYFLUX results report",
                            author="GREYFLUX", subject="AWECGM electricity forecasting, Oriental Mindoro")
    doc.build(out, onFirstPage=decorate, onLaterPages=decorate)
    return True


# --------------------------------------------------------------------------------------
# Main pipeline
# --------------------------------------------------------------------------------------
def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="GREYFLUX: AWECGM vs GM(1,1), ARIMA, SARIMA for Oriental Mindoro electricity.")
    ap.add_argument("--data", help="consumption CSV/XLSX (monthly or annual)")
    ap.add_argument("--population", help="PSA population CSV/XLSX: year,population")
    ap.add_argument("--unit", default="auto", choices=["auto", "kWh", "MWh", "GWh", "kwh", "mwh", "gwh"],
                    help="unit of the consumption column (default: detect from the header, else MWh)")
    ap.add_argument("--start-year", type=int, default=2027, help="first year of the target forecast window")
    ap.add_argument("--end-year", type=int, default=2029, help="last year of the target forecast window")
    ap.add_argument("--n-test", type=int, help="hold-out length (default: 36 months / 3 years)")
    ap.add_argument("--anchor", default="first", choices=["first", "last"],
                    help="grey response anchor: 'first' = E_1 as in the paper formula, 'last' = latest observation")
    ap.add_argument("--pop-growth", type=float, help="annual population growth after the last census, e.g. 0.012")
    ap.add_argument("--mc", type=int, default=30, help="Monte-Carlo draws for the sensitivity analysis (0 = skip)")
    ap.add_argument("--mc-sigma", type=float, default=0.02, help="Monte-Carlo log-noise SD (default 2%%)")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--arima-refit", action="store_true", help="re-estimate ARIMA parameters at every rolling origin (slow)")
    ap.add_argument("--out", default="greyflux_results")
    ap.add_argument("--no-plots", action="store_true")
    ap.add_argument("--no-pdf", action="store_true", help="skip the PDF report")
    ap.add_argument("--demo", action="store_true", help="run on SYNTHETIC data to see the output")
    ap.add_argument("--embedded", action="store_true",
                    help="use the optional ORMECO_MONTHLY table in this file instead of searching the internet")
    ap.add_argument("--offline", action="store_true",
                    help="reuse the last internet download in greyflux_internet_data instead of searching again")
    ap.add_argument("--make-template", action="store_true", help="write input templates and exit")
    args = ap.parse_args(argv)

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    if args.make_template:
        write_templates(out)
        return 0

    demo = args.demo
    emb = None
    internet = None
    if not args.data and not demo and not args.embedded:
        from greyflux_webdata import search_real_data
        cache = Path("greyflux_internet_data")
        if args.offline and (cache / "provenance.json").exists():
            log("[internet] --offline: reusing the last downloaded real data.")
            prov = json.loads((cache / "provenance.json").read_text(encoding="utf-8"))
            annual = pd.read_csv(cache / "ormeco_annual_offtake.csv")
            monthly_path = cache / "ormeco_monthly_purchased.csv"
            monthly = pd.read_csv(monthly_path, index_col=0, parse_dates=True).iloc[:, 0] if monthly_path.exists() else pd.Series(dtype=float)
            if monthly.notna().sum() >= 60:
                series = monthly.astype(float)
                period = 12
            else:
                series = pd.Series(annual["offtake_mwh"].values,
                                   index=pd.to_datetime(annual["year"].astype(int).astype(str) + "-01-01"),
                                   name="consumption_mwh")
                period = 1
            pop_in_file = {int(k): float(v) for k, v in (prov.get("population") or {}).items()}
            data_source = prov.get("consumption_source", "cached internet search")
            internet = {"source": data_source, "provenance": prov}
        else:
            try:
                internet = search_real_data(cache, REPORT)
            except Exception as ex:
                sys.exit("Internet search failed and GREYFLUX will not fall back to sample data: "
                         f"{type(ex).__name__}: {ex}")
            series, period, pop_in_file = internet["series"], internet["period"], internet["population"]
            data_source = internet["source"]
    elif args.embedded:
        emb = embedded_series()
        if emb is None:
            sys.exit("The optional ORMECO_MONTHLY table is empty. Run without --embedded so GREYFLUX "
                     "searches the internet for real data, or pass --data with a consumption file.")
    tag = "  [SYNTHETIC DEMO DATA]" if demo else ""
    if demo:
        data_source = "SYNTHETIC demo series (not real data)"
    elif args.data:
        data_source = f"file {args.data}"
    elif args.embedded:
        data_source = "ORMECO_MONTHLY table embedded in greyflux.py"
    elif internet is None:
        data_source = "internet search"

    banner("GREYFLUX - AWECGM electricity forecasting for Oriental Mindoro" + tag)
    if demo:
        log("!! The demo series is SYNTHETIC (scaled loosely to the ORMECO totals quoted in Chapter 1).")
        log("!! Nothing below is a real forecast for Oriental Mindoro.")
        series, period, pop_in_file = make_demo(args.seed), 12, None
    elif internet is not None:
        pass
    elif emb is not None:
        series, period, pop_in_file = emb, 12, None
    else:
        series, period, pop_in_file = load_consumption(args.data, args.unit)
    pop = load_population(args.population) if args.population else (pop_in_file or PSA_POPULATION)
    if pop is not None and not args.population:
        src = "PSA OpenSTAT census counts fetched from the internet" if internet is not None else \
              "PSA census counts 2010/2015/2020/2024"
        log(f"[data] PSA population counts recorded for the study context: {src} {pop}")
    if internet is not None:
        checks = (internet.get("provenance") or {}).get("cross_checks") or {}
        for key, val in checks.items():
            log(f"[check] {key}: {val}")

    if args.end_year < args.start_year:
        sys.exit("--end-year must be >= --start-year")
    last = series.index[-1]
    if last.year >= args.end_year:
        sys.exit(f"Data already run through {last.date()}; choose a later --end-year.")
    ctx = build_ctx(series, period, pop, args.end_year, args.pop_growth)
    n = ctx.n_obs
    H = len(ctx.dates) - n
    y0, y1 = args.start_year, args.end_year
    freq_name = "monthly" if period == 12 else "annual"
    log(f"Data: {freq_name}, {series.index[0].date()} -> {last.date()}  ({n} periods), unit MWh")
    if last.year + (0 if (period == 12 and last.month < 12) else 1) < y0:
        log(f"Note: data end before {y0}; the years in between are forecast too (needed to reach {y0}-{y1}).")

    # ---- test length --------------------------------------------------------------
    n_test = args.n_test or (36 if period == 12 else 3)
    min_train, min_test = (48, 12) if period == 12 else (6, 2)
    if n - n_test < min_train:
        n_test = n - min_train
        if n_test < min_test:
            sys.exit("Not enough data for a back-test (monthly: >= 5 years, annual: >= 8 years).")
        log(f"[backtest] hold-out reduced to {n_test} periods because the history is short.")

    # ---- RQ1 historical analysis --------------------------------------------------
    banner("RQ1  Historical trend")
    hist = historical_analysis(ctx)
    log(fmt_df(hist["annual"], 1))
    if "cagr" in hist:
        a, b = hist["span"]
        log(f"\nCAGR of complete years {a}-{b}: {hist['cagr']:.2f}% per year;  linear trend: {hist['slope']:,.0f} MWh per year")
    if "seasonal" in hist:
        s_ = hist["seasonal"].set_index("Month")["Seasonal index"]
        log(f"Seasonality: peak {s_.idxmax()} ({s_.max():.3f}), trough {s_.idxmin()} ({s_.min():.3f})")

    if not demo:
        for yr, ref in PAPER_ANCHORS.items():
            if yr in hist["annual"].index and hist["annual"].loc[yr, "Complete year"]:
                got = float(hist["annual"].loc[yr, "Total (MWh)"])
                dev = (got / ref - 1) * 100
                log(f"[check] {yr} total {got:,.0f} MWh vs {ref:,.0f} MWh quoted in Chapter 1 of the thesis: {dev:+.1f}%"
                    + ("  <-- large gap: check the unit and the data" if abs(dev) > 10 else ""))

    # ---- models -------------------------------------------------------------------
    grid = default_grid(period)
    one = lambda v: [v]
    # paper: the AR(1) residual correction starts only after >= 36 out-of-sample residuals (monthly data);
    # for annual data 36 residuals cannot exist, so the rule is scaled down to 5.
    min_resid, m0 = (36, 24) if period == 12 else (5, 4)
    main_models: list[BaseModel] = [
        GreyModel("AWECGM", grid, args.anchor, ar=True, min_resid=min_resid, m0=m0),
        GreyModel("GM(1,1)", {"lam": one(1.0)}, args.anchor),
        ArimaModel("ARIMA", seasonal=False, refit=args.arima_refit),
    ]
    if period == 12:
        main_models.append(ArimaModel("SARIMA", seasonal=True, refit=args.arima_refit))
    extra = [ArimaModel("ARIMA (deseasonalised)", seasonal=False, refit=args.arima_refit, deseason=True, group="extra")] \
        if period == 12 else []
    ablation = [
        GreyModel("GM + adaptive weights", {"lam": grid["lam"]}, args.anchor, "ablation"),
    ]
    all_models = main_models + extra + ablation
    main_names = [m.name for m in main_models]

    # ---- back-test ----------------------------------------------------------------
    banner(f"RQ2 / RQ4  Back-test: train on first {n - n_test} periods, test on the last {n_test}")
    log("(hyper-parameters and ARIMA orders are chosen on the training part only)")
    bt = run_backtest(ctx, n_test, all_models)
    for m in all_models:
        log(f"  {m.name:<28s} {m.describe()}")
    cols = ["MAE", "RMSE", "MAPE (%)", "sMAPE (%)", "NRMSE (%)", "R2", "Bias (pred-actual)", "MASE"]
    log("\nA) Hold-out: one multi-step forecast over the whole test window (same task as the 2027-2029 forecast)")
    log(fmt_df(bt["hold_metrics"].loc[main_names, cols], 3))
    log("\nB) Rolling-origin: one-step-ahead forecasts, models updated with each new observation")
    log(fmt_df(bt["roll_metrics"].loc[main_names, cols], 3))
    if len(bt["annual_blocks"]):
        piv = bt["annual_blocks"][bt["annual_blocks"]["Model"].isin(main_names)].pivot(
            index="Model", columns="Forecast year", values="Error (%)").loc[main_names]
        log("\nC) Annual-total error of the hold-out forecast (%, positive = over-forecast)")
        log(fmt_df(piv, 2))
    log("\nAblation (what each AWECGM component adds; hold-out / rolling RMSE)")
    abl_names = ["GM(1,1)", "GM + adaptive weights", "AWECGM"]
    abl = pd.DataFrame({"Hold-out RMSE": bt["hold_metrics"].loc[abl_names, "RMSE"],
                        "Rolling RMSE": bt["roll_metrics"].loc[abl_names, "RMSE"],
                        "Hold-out MAE": bt["hold_metrics"].loc[abl_names, "MAE"],
                        "Rolling MAE": bt["roll_metrics"].loc[abl_names, "MAE"]})
    log(fmt_df(abl, 2))

    fair = None
    if extra:
        fair = pd.DataFrame({"Hold-out RMSE": bt["hold_metrics"].loc[["ARIMA", "ARIMA (deseasonalised)", "SARIMA", "AWECGM"], "RMSE"],
                             "Rolling RMSE": bt["roll_metrics"].loc[["ARIMA", "ARIMA (deseasonalised)", "SARIMA", "AWECGM"], "RMSE"]})
        log("\nFairness check: plain ARIMA ignores the monthly seasonality, so it is also run on the same "
            "deseasonalised series the grey models use")
        log(fmt_df(fair, 2))

    dm_rows = []
    for nm in main_names[1:]:
        e1 = bt["actual"] - bt["roll"]["AWECGM"]
        e2 = bt["actual"] - bt["roll"][nm]
        stat, pval = diebold_mariano(e1, e2, 1)
        if np.isnan(pval):
            verdict = "not computed (too few test points)"
        elif pval < 0.05:
            verdict = "AWECGM significantly better" if stat < 0 else "comparator significantly better"
        else:
            verdict = "no significant difference"
        dm_rows.append({"AWECGM vs": nm, "DM statistic": stat, "p-value": pval, "Verdict (5%)": verdict})
    dm = pd.DataFrame(dm_rows).set_index("AWECGM vs")
    log("\nDiebold-Mariano test on rolling one-step errors (squared-error loss, negative = AWECGM more accurate)")
    log(fmt_df(dm, 4))
    best_rmse = bt["hold_metrics"].loc[main_names, "RMSE"].idxmin()
    best_roll = bt["roll_metrics"].loc[main_names, "RMSE"].idxmin()
    log(f"\nLowest RMSE -> hold-out: {best_rmse};  rolling one-step: {best_roll}")

    # ---- final fit and forecasts --------------------------------------------------
    banner(f"RQ3  Final models fitted on all {n} periods -> forecasts to {y1}")
    final = {"fc": {}, "lo": {}, "hi": {}}
    runtime = []
    for m in all_models:
        t0 = time.perf_counter()
        m.prepare(ctx, n)
        t1 = time.perf_counter()
        if isinstance(m, ArimaModel):
            f, lo, hi = m.forecast(ctx, n, H, ci=True)
            final["lo"][m.name], final["hi"][m.name] = lo, hi
        else:
            f = m.forecast(ctx, n, H)
        t2 = time.perf_counter()
        final["fc"][m.name] = np.asarray(f)
        runtime.append({"Model": m.name, "Selection/tuning (s)": t1 - t0, "Fit+forecast (s)": t2 - t1,
                        "Back-test prepare (s)": bt["times"][m.name]["prepare/tune (s)"]})
        log(f"  {m.name:<28s} {m.describe()}")
    runtime_df = pd.DataFrame(runtime).set_index("Model")
    aw_model = next(m for m in main_models if m.name == "AWECGM")
    _, core = grey_insample(ctx, n, aw_model.state)
    log(f"\nAWECGM fitted parameters on the full data (deseasonalised):")
    log(f"  forgetting factor lam = {aw_model.state.lam:g}")
    log(f"  development coefficient a = {core['a']:+.5f}  (negative = growing series),  grey input b = {core['b']:+.5f}")
    log(f"  training window: residual start m0 = {aw_model.state.m0}, history = {n} periods")
    if core["ar_active"]:
        log(f"  AR(1) residual model on {core['n_resid']} out-of-sample one-step grey errors: c = {core['c']:+,.2f}, "
            f"phi = {core['phi']:+.3f}, last residual r_o = {core['e_last']:+,.1f} MWh "
            f"(long-run mean c/(1-phi) = {core['c'] / (1 - core['phi']):+,.1f})")
    else:
        log(f"  AR(1) residual correction NOT active: only {core['n_resid']} out-of-sample residuals are available "
            f"(the paper requires >= {min_resid}); the AWECGM forecast equals the grey prediction.")

    fd = ctx.dates[n:]
    monthly = pd.DataFrame({"Period": fd, **{nm: final["fc"][nm] for nm in final["fc"]}})
    for nm in ("ARIMA", "SARIMA"):
        if nm in final["lo"]:
            monthly[f"{nm} 95% low"], monthly[f"{nm} 95% high"] = final["lo"][nm], final["hi"][nm]
    eg, rh = grey_components(ctx, n, H, aw_model.state)
    assert np.allclose(eg + rh, final["fc"]["AWECGM"]), "decomposition mismatch"
    monthly.insert(1, "AWECGM: grey prediction E^G", eg)
    monthly.insert(2, "AWECGM: predicted correction r^", rh)
    monthly["In target window"] = (monthly["Period"].dt.year >= y0) & (monthly["Period"].dt.year <= y1)
    monthly = monthly.set_index("Period")

    tw_m = (monthly["In target window"]).values
    log(f"\nAWECGM decomposition over {y0}-{y1}:  Final = Grey prediction + Predicted error correction")
    log(f"  grey prediction total  = {eg[tw_m].sum():,.0f} MWh;  predicted correction total = {rh[tw_m].sum():+,.0f} MWh "
        f"({rh[tw_m].sum() / eg[tw_m].sum() * 100:+.2f}% of the grey prediction)")

    # annual table: actual + forecast combined so a partly observed year is handled correctly
    combo = {nm: np.r_[ctx.y, final["fc"][nm]] for nm in main_names}
    years = sorted(set(ctx.dates.year))
    annual = pd.DataFrame({nm: annual_sum(ctx.dates, combo[nm]) for nm in main_names})
    annual = annual.loc[[yv for yv in years if yv > hist["annual"].index[hist["annual"]["Complete year"]].max()]]
    obs_months = pd.Series(1, index=ctx.dates[:n]).groupby(lambda d: d.year).sum()
    per_year = 12 if period == 12 else 1
    annual["Basis"] = ["Actual+forecast" if obs_months.get(yv, 0) > 0 else "Forecast" for yv in annual.index]
    annual["Target window"] = [(y0 <= yv <= y1) for yv in annual.index]
    last_full = hist["annual"][hist["annual"]["Complete year"]]["Total (MWh)"]
    base_year, base_val = int(last_full.index[-1]), float(last_full.iloc[-1])
    growth = pd.DataFrame(index=annual.index)
    for nm in main_names:
        prev = np.r_[base_val, annual[nm].values[:-1]]
        growth[f"{nm} YoY (%)"] = (annual[nm].values / prev - 1) * 100
    log(f"\nAnnual totals (MWh); last complete actual year {base_year} = {base_val:,.0f}")
    log(fmt_df(annual.drop(columns=["Target window"]), 0))
    log("\nYear-on-year growth (%)")
    log(fmt_df(growth, 2))
    tw = annual[annual["Target window"]]
    cagr_rows = {}
    for nm in main_names:
        yrs = len(tw)
        start_val = float(annual[nm].get(y0 - 1, base_val if y0 - 1 == base_year else np.nan))
        if np.isnan(start_val):
            start_val = base_val
            yrs_c = y1 - base_year
        else:
            yrs_c = y1 - (y0 - 1)
        cagr_rows[nm] = {f"{y0}-{y1} total (MWh)": tw[nm].sum(),
                         f"CAGR {y0 - 1 if y0 - 1 in annual.index else base_year}->{y1} (%)":
                             ((tw[nm].iloc[-1] / start_val) ** (1 / yrs_c) - 1) * 100,
                         f"{y1} vs {base_year} (%)": (tw[nm].iloc[-1] / base_val - 1) * 100}
    cagr_df = pd.DataFrame(cagr_rows).T
    log(f"\nTarget window {y0}-{y1} summary")
    log(fmt_df(cagr_df, 2))

    # ---- sensitivity --------------------------------------------------------------
    banner("RQ2.3 / RQ4.3  Sensitivity analysis")
    n_train = bt["n_train"]
    for m in all_models:
        m.use(n)
    aw = next(m for m in main_models if m.name == "AWECGM")
    oat = sensitivity_oat(ctx, n_train, aw.by_n[n_train], aw.by_n[n], y0, y1)
    log("A) AWECGM one-parameter-at-a-time, relative to the tuned setting (negative dRMSE = the change would have helped)")
    log(fmt_df(oat[["Parameter", "Setting", "Holdout RMSE", "dRMSE (%)", "dMAE (%)", "dForecast (%)"]], 2))
    rng_f = oat["dForecast (%)"].abs().max()
    log(f"   Largest single-parameter swing in the {y0}-{y1} forecast: {rng_f:.2f}% "
        f"({'stable' if rng_f < 5 else 'moderately sensitive' if rng_f < 15 else 'highly sensitive'})")

    scen = sensitivity_scenarios(ctx, main_models, n_train, y0, y1)
    log(f"\nB) Input scenarios, same perturbation for every model (% change of the {y0}-{y1} total forecast)")
    log(fmt_df(scen.set_index("Scenario"), 2))
    log("   Smaller absolute change = the model is less shaken by that input change.")

    mc_summ = mc_raw = None
    if args.mc > 0:
        log(f"\nC) Monte-Carlo: {args.mc} draws of {args.mc_sigma:.1%} multiplicative noise on the observed data "
            "(hyper-parameters/orders fixed)")
        mc_summ, mc_raw = monte_carlo(ctx, main_models, n_train, args.mc, args.mc_sigma, args.seed, y0, y1)
        log(fmt_df(mc_summ, 2))
        log("   Lower CV / smaller RMSE spread = the model is more robust to noisy or revised input data.")
    for m in all_models:
        m.use(n)

    log("\nRuntime (computational efficiency)")
    log(fmt_df(runtime_df, 3))

    # ---- tables -> Excel / figures ------------------------------------------------
    hold_pred = pd.DataFrame({"Actual": bt["actual"], **bt["hold"]}, index=ctx.dates[n_train:n])
    roll_pred = pd.DataFrame({"Actual": bt["actual"], **bt["roll"]}, index=ctx.dates[n_train:n])
    pr = pd.DataFrame({"Model": [m.name for m in all_models], "Selected setting": [m.describe() for m in all_models]})
    notes = pd.DataFrame({"Notes": [
        "GREYFLUX - AWECGM vs GM(1,1), ARIMA, SARIMA" + tag,
        "AWECGM: Final forecast = exponentially weighted GM(1,1) prediction + AR(1) correction of the "
        "out-of-sample grey residuals (needs >= 36 residuals on monthly data).",
        "Back-test: hyper-parameters and ARIMA orders chosen on the training part only.",
        "Hold-out = one multi-step forecast over the test window; Rolling = one-step-ahead with updating.",
        "Sensitivity: OAT on lam, phi, a, b, and the training-window configuration; input scenarios and "
        "Monte-Carlo noise applied to all models.",
        "Monte-Carlo ranges describe robustness to input noise, NOT statistical prediction intervals.",
        "Demo data are SYNTHETIC." if demo else "Default run uses real internet electricity data.",
    ]})
    sheets = {
        "Notes": notes,
        "Hist_Annual": hist["annual"],
        **({"Hist_Seasonal": hist["seasonal"]} if "seasonal" in hist else {}),
        "Settings": pr,
        "Holdout_Metrics": bt["hold_metrics"],
        "Rolling_Metrics": bt["roll_metrics"],
        "Holdout_Annual_Err": bt["annual_blocks"],
        "Ablation": abl,
        "DM_Test": dm,
        "Holdout_Pred": hold_pred,
        "Rolling_Pred": roll_pred,
        "Forecast_Monthly": monthly,
        "Forecast_Annual": annual.join(growth),
        "Target_Summary": cagr_df,
        "Sens_OAT": oat,
        "Sens_Scenarios": scen,
        **({"Sens_MC_Summary": mc_summ, "Sens_MC_Draws": mc_raw} if mc_summ is not None else {}),
        "Runtime": runtime_df,
    }
    write_excel(out / "greyflux_results.xlsx", sheets)
    if not args.no_plots:
        make_figures(out, ctx, hist, bt, final, annual[main_names], oat, scen, mc_raw, y0, y1, main_names, tag)
    pdf_ok = False
    if not args.no_pdf:
        R = dict(out=out, ctx=ctx, hist=hist, bt=bt, main_names=main_names, y0=y0, y1=y1, demo=demo, data_source=data_source,
                 dm=dm, annual=annual, growth=growth, cagr_df=cagr_df, oat=oat, scen=scen, mc_summ=mc_summ, abl=abl, fair=fair,
                 monthly=monthly, core=core, settings=pr, runtime=runtime_df, base_year=base_year, seed=args.seed,
                 anchor=args.anchor, mc_draws=args.mc, mc_sigma=args.mc_sigma)
        try:
            pdf_ok = build_pdf_report(out / "GREYFLUX_Results_Report.pdf", R)
        except Exception as ex:                       # never lose the Excel/text results because of the PDF
            log(f"[pdf] report failed: {type(ex).__name__}: {ex}")
    (out / "report.txt").write_text("\n".join(REPORT), encoding="utf-8")
    banner("Done")
    log(f"Results written to: {out.resolve()}  (" + ("GREYFLUX_Results_Report.pdf, " if pdf_ok else "") + "greyflux_results.xlsx, report.txt"
        + ("" if args.no_plots else ", fig1..fig7 PNG") + ")")
    return 0


if __name__ == "__main__":
    sys.exit(main())
