"""Forecasting daily sales with linear regression, random forest and XGBoost.

Steps
    1. Build one daily series (total revenue or units for the chosen restaurants).
    2. Generate calendar features: day of week, day of month, day of year, week,
       month, quarter, year, weekend flag, month start/end, a time index, and a
       smooth yearly cycle (sin/cos of the day of year).
    3. Hold out the LAST SIX MONTHS as the test set; train on everything before.
    4. Score each model on the test set with RMSE (plus MAE and MAPE), next to a
       simple baseline (same weekday one year earlier).
    5. Refit every model on all the data and forecast the next 365 days. The
       best model (lowest test RMSE) is the recommended forecast.

Features are calendar-only, so the forecast never needs future sales values.
Note: tree models cannot extrapolate beyond values seen in training, so they
hold the trend flat at its last level; linear regression extends the trend.

Run directly to print the comparison and save the forecast:
    python machinelearning.py
"""
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd
import plotly.graph_objects as go
from plotly.subplots import make_subplots
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from xgboost import XGBRegressor

import eda

TEST_MONTHS = 6
HORIZON_DAYS = 365
RANDOM_STATE = 42
OUTPUT_DIR = eda.BASE_DIR / "data" / "forecast"

MODEL_NAMES = ["Linear regression", "Random forest", "XGBoost"]
BASELINE = "Baseline (same weekday last year)"
MODEL_COLORS = {"Linear regression": eda.PALETTE[0], "Random forest": eda.PALETTE[1],
                "XGBoost": eda.PALETTE[2], BASELINE: eda.MUTED}
ACTUAL_COLOR = eda.INK

FEATURES = ["day_of_week", "is_weekend", "day_of_month", "day_of_year", "week_of_year", "month",
            "quarter", "year", "is_month_start", "is_month_end", "t", "doy_sin", "doy_cos"]
TREE_FEATURES = FEATURES
LINEAR_CATEGORICAL = ["day_of_week", "month"]
LINEAR_NUMERIC = ["t", "doy_sin", "doy_cos", "day_of_month", "is_month_start", "is_month_end"]


# --------------------------------------------------------------------------- #
# Data and features
# --------------------------------------------------------------------------- #
def build_series(df, metric="revenue", stores=None):
    """Daily total of `metric` for the given restaurants (all if None), with every calendar day present."""
    if stores is not None:
        df = df[df["store_name"].isin(stores)]
    s = df.groupby("date")[metric].sum().asfreq("D").fillna(0)
    s.name = metric
    return s


def make_features(dates, origin):
    """Calendar features for each date. `origin` is the first training date (time index t = 0)."""
    d = pd.DatetimeIndex(dates)
    doy = d.day_of_year.to_numpy()
    return pd.DataFrame({
        "day_of_week": d.day_of_week,
        "is_weekend": (d.day_of_week >= 5).astype(int),
        "day_of_month": d.day,
        "day_of_year": doy,
        "week_of_year": d.isocalendar().week.to_numpy().astype(int),
        "month": d.month,
        "quarter": d.quarter,
        "year": d.year,
        "is_month_start": d.is_month_start.astype(int),
        "is_month_end": d.is_month_end.astype(int),
        "t": (d - pd.Timestamp(origin)).days,
        "doy_sin": np.sin(2 * np.pi * doy / 365.25),
        "doy_cos": np.cos(2 * np.pi * doy / 365.25),
    }, index=d)


def split(series, test_months=TEST_MONTHS):
    """Last `test_months` months are the test set. Returns train, test, first test date."""
    cutoff = series.index.max() - pd.DateOffset(months=test_months)
    train, test = series[series.index <= cutoff], series[series.index > cutoff]
    return train, test, test.index.min()


def make_models():
    """name -> (estimator, feature columns)."""
    linear = Pipeline([
        ("prep", ColumnTransformer([
            ("cat", OneHotEncoder(drop="first", handle_unknown="ignore"), LINEAR_CATEGORICAL),
            ("num", StandardScaler(), LINEAR_NUMERIC),
        ])),
        ("model", LinearRegression()),
    ])
    forest = RandomForestRegressor(n_estimators=400, min_samples_leaf=2, random_state=RANDOM_STATE, n_jobs=-1)
    boost = XGBRegressor(n_estimators=600, learning_rate=0.03, max_depth=4, subsample=0.8,
                         colsample_bytree=0.8, random_state=RANDOM_STATE, n_jobs=-1)
    return {
        "Linear regression": (linear, LINEAR_CATEGORICAL + LINEAR_NUMERIC),
        "Random forest": (forest, TREE_FEATURES),
        "XGBoost": (boost, TREE_FEATURES),
    }


def score(actual, predicted):
    actual, predicted = np.asarray(actual, float), np.asarray(predicted, float)
    nonzero = actual != 0
    return {
        "RMSE": float(np.sqrt(mean_squared_error(actual, predicted))),
        "MAE": float(mean_absolute_error(actual, predicted)),
        "MAPE %": float(np.mean(np.abs((actual[nonzero] - predicted[nonzero]) / actual[nonzero])) * 100)
                  if nonzero.any() else np.nan,
        "Bias": float(np.mean(predicted - actual)),
    }


# --------------------------------------------------------------------------- #
# The lab: train, test, forecast
# --------------------------------------------------------------------------- #
@dataclass
class LabResult:
    series: pd.Series
    train: pd.Series
    test: pd.Series
    test_start: pd.Timestamp
    predictions: pd.DataFrame          # index = test dates; columns: actual + each model + baseline
    metrics: pd.DataFrame              # one row per model (+ baseline), sorted by RMSE
    best: str
    importances: pd.DataFrame          # feature x {Random forest, XGBoost}, sums to 1 per model
    forecasts: dict = field(default_factory=dict)  # name -> DataFrame(date, forecast, lower, upper)


def run_lab(series, test_months=TEST_MONTHS, horizon=HORIZON_DAYS):
    train, test, test_start = split(series, test_months)
    origin = series.index.min()
    X_train, X_test = make_features(train.index, origin), make_features(test.index, origin)

    preds = pd.DataFrame({"actual": test}, index=test.index)
    importances = {}
    for name, (model, cols) in make_models().items():
        model.fit(X_train[cols], train.values)
        preds[name] = model.predict(X_test[cols])
        if hasattr(model, "feature_importances_"):
            imp = pd.Series(model.feature_importances_, index=cols)
            importances[name] = imp / imp.sum()
    preds[BASELINE] = series.shift(364).reindex(test.index).to_numpy()

    rows = [{"Model": name, **score(preds["actual"], preds[name])} for name in MODEL_NAMES + [BASELINE]]
    metrics = pd.DataFrame(rows).sort_values("RMSE").reset_index(drop=True)
    best = metrics[metrics["Model"].isin(MODEL_NAMES)].iloc[0]["Model"]
    rmse = metrics.set_index("Model")["RMSE"]

    # Refit on all data and forecast the next `horizon` days.
    future = pd.date_range(series.index.max() + pd.Timedelta(days=1), periods=horizon, freq="D")
    X_all, X_future = make_features(series.index, origin), make_features(future, origin)
    forecasts = {}
    for name, (model, cols) in make_models().items():
        model.fit(X_all[cols], series.values)
        yhat = np.clip(model.predict(X_future[cols]), 0, None)
        band = 1.96 * rmse[name]   # approx. 95% band from the test error
        forecasts[name] = pd.DataFrame({"date": future, "forecast": yhat,
                                        "lower": np.clip(yhat - band, 0, None), "upper": yhat + band})

    return LabResult(series, train, test, test_start, preds, metrics, best,
                     pd.DataFrame(importances).fillna(0), forecasts)


def monthly_forecast(fc):
    out = fc.set_index("date")[["forecast", "lower", "upper"]].resample("MS").sum()
    out.index = out.index.strftime("%b %Y")
    return out.rename_axis("month").reset_index()


# --------------------------------------------------------------------------- #
# Figures
# --------------------------------------------------------------------------- #
def fig_split(r: LabResult, metric):
    hf = eda.hover_format(metric)
    fig = go.Figure()
    fig.add_vrect(x0=r.test_start, x1=r.series.index.max(), fillcolor="#f2f2f2", line_width=0, layer="below")
    fig.add_annotation(x=r.test_start, y=1, yref="paper", text=f"Test: last {TEST_MONTHS} months",
                       showarrow=False, xanchor="left", yanchor="bottom", xshift=6, font=dict(color=eda.INK_2, size=12))
    for part, name, color in ((r.train, "Training data", eda.PALETTE[0]), (r.test, "Test data", eda.PALETTE[1])):
        fig.add_scatter(x=part.index, y=part.values, mode="lines", name=f"{name} ({len(part)} days)",
                        line=dict(color=color, width=1),
                        hovertemplate=f"%{{x|%a %d %b %Y}}<br>{name}: %{{y:{hf}}}<extra></extra>")
    fig.update_yaxes(tickprefix=eda.tick_prefix(metric), rangemode="tozero")
    return eda._fig(fig, f"{eda.METRICS[metric]} per day", "")


def fig_feature_profiles(series, metric):
    """Average target by weekday, month and day of month: what the calendar features can explain."""
    X = make_features(series.index, series.index.min()).assign(y=series.values)
    panels = [("day_of_week", "By day of week", eda.DOW_SHORT),
              ("month", "By month", eda.MONTH_ORDER),
              ("day_of_month", "By day of month", None)]
    fig = make_subplots(rows=1, cols=3, subplot_titles=[p[1] for p in panels], horizontal_spacing=0.06,
                        column_widths=[0.25, 0.3, 0.45])
    hf = eda.hover_format(metric)
    for i, (col, _, labels) in enumerate(panels, start=1):
        g = X.groupby(col)["y"].mean()
        x = [labels[k - (0 if col == "day_of_week" else 1)] for k in g.index] if labels else g.index
        fig.add_bar(x=x, y=g.values, marker_color=eda.ACCENT, showlegend=False,
                    hovertemplate=f"%{{x}}: %{{y:{hf}}} per day<extra></extra>", row=1, col=i)
    fig.update_yaxes(tickprefix=eda.tick_prefix(metric))
    fig.update_annotations(font=dict(size=12, color=eda.INK_2), x=None)
    for a, dom in zip(fig.layout.annotations, ("xaxis", "xaxis2", "xaxis3")):
        a.update(x=fig.layout[dom].domain[0], xanchor="left")
    fig.update_layout(bargap=0.2)
    return eda._fig(fig, height=300)


def fig_test_predictions(r: LabResult, metric, models=None, smooth=False):
    models = models or MODEL_NAMES
    data = r.predictions.rolling(7, center=True, min_periods=7).mean() if smooth else r.predictions
    hf = eda.hover_format(metric)
    fig = go.Figure()
    fig.add_scatter(x=data.index, y=data["actual"], name="Actual", mode="lines",
                    line=dict(color=ACTUAL_COLOR, width=2.5),
                    hovertemplate=f"Actual: %{{y:{hf}}}<extra></extra>")
    for name in models:
        fig.add_scatter(x=data.index, y=data[name], name=name, mode="lines",
                        line=dict(color=MODEL_COLORS[name], width=2, dash="dot" if name == BASELINE else None),
                        hovertemplate=f"{name}: %{{y:{hf}}}<extra></extra>")
    fig.update_layout(hovermode="x unified")
    fig.update_xaxes(hoverformat="%a %d %b %Y")
    fig.update_yaxes(tickprefix=eda.tick_prefix(metric), rangemode="tozero")
    return eda._fig(fig, f"{eda.METRICS[metric]} per day" + (" (7-day average)" if smooth else ""), "", height=400)


def fig_rmse(r: LabResult, metric):
    data = r.metrics[["Model", "RMSE"]].rename(columns={"Model": "model"})
    return eda.fig_highlight_bars(data, "RMSE", "model", metric, highlight=r.best)


def fig_error_by_weekday(r: LabResult, metric):
    p = r.predictions.copy()
    p["day"] = pd.Categorical([eda.DOW_SHORT[d] for d in p.index.day_of_week], eda.DOW_SHORT, ordered=True)
    hf = eda.hover_format(metric)
    fig = go.Figure()
    for name in MODEL_NAMES:
        err = (p[name] - p["actual"]).abs().groupby(p["day"], observed=True).mean()
        fig.add_bar(x=list(err.index), y=err.values, name=name, marker_color=MODEL_COLORS[name],
                    hovertemplate=f"{name}<br>%{{x}}: mean error %{{y:{hf}}}<extra></extra>")
    fig.update_layout(barmode="group")
    fig.update_yaxes(tickprefix=eda.tick_prefix(metric))
    return eda._fig(fig, "Mean absolute error", "", height=320)


def fig_importance(r: LabResult, top=8):
    imp = r.importances
    order = imp.mean(axis=1).sort_values(ascending=True).tail(top).index
    fig = go.Figure()
    for name in imp.columns:
        fig.add_bar(y=list(order), x=imp.loc[order, name].values, name=name, orientation="h",
                    marker_color=MODEL_COLORS[name],
                    hovertemplate=f"{name}<br>%{{y}}: %{{x:.1%}}<extra></extra>")
    fig.update_layout(barmode="group", bargap=0.25)
    fig.update_xaxes(tickformat=".0%", showgrid=True, gridcolor=eda.GRID, showline=False)
    fig.update_yaxes(showgrid=False)
    return eda._fig(fig, "", "Share of importance", height=60 + 42 * len(order))


def fig_forecast(r: LabResult, metric, model, history_days=365, smooth=True):
    fc = r.forecasts[model]
    hist = r.series.iloc[-history_days:]
    color = MODEL_COLORS[model]
    hf = eda.hover_format(metric)
    roll = (lambda s: s.rolling(7, center=True, min_periods=7).mean()) if smooth else (lambda s: s)
    f = fc.set_index("date")
    fig = go.Figure()
    fig.add_scatter(x=hist.index, y=roll(hist), name="Actual (last 12 months)", mode="lines",
                    line=dict(color=ACTUAL_COLOR, width=2),
                    hovertemplate=f"%{{x|%d %b %Y}}<br>Actual: %{{y:{hf}}}<extra></extra>")
    fig.add_scatter(x=f.index, y=roll(f["upper"]), mode="lines", line=dict(width=0), showlegend=False,
                    hoverinfo="skip")
    fig.add_scatter(x=f.index, y=roll(f["lower"]), mode="lines", line=dict(width=0), fill="tonexty",
                    fillcolor="rgba(37,125,224,0.13)" if model == "Linear regression"
                    else "rgba(244,114,48,0.13)" if model == "Random forest" else "rgba(0,184,148,0.13)",
                    name="≈95% range (from test error)", hoverinfo="skip")
    fig.add_scatter(x=f.index, y=roll(f["forecast"]), name=f"Forecast: {model}", mode="lines",
                    line=dict(color=color, width=2.5),
                    hovertemplate=f"%{{x|%d %b %Y}}<br>Forecast: %{{y:{hf}}}<extra></extra>")
    fig.add_vline(x=r.series.index.max(), line=dict(color=eda.INK_2, width=1, dash="dot"))
    fig.update_yaxes(tickprefix=eda.tick_prefix(metric), rangemode="tozero")
    return eda._fig(fig, f"{eda.METRICS[metric]} per day" + (" (7-day average)" if smooth else ""), "", height=420)


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #
def main(metric="revenue"):
    df = eda.load_data()
    series = build_series(df, metric)
    r = run_lab(series)
    print(f"Train: {r.train.index.min():%Y-%m-%d} to {r.train.index.max():%Y-%m-%d} ({len(r.train)} days)")
    print(f"Test:  {r.test.index.min():%Y-%m-%d} to {r.test.index.max():%Y-%m-%d} ({len(r.test)} days)\n")
    print(r.metrics.to_string(index=False, float_format=lambda v: f"{v:,.2f}"))
    print(f"\nBest model: {r.best}")
    fc = r.forecasts[r.best]
    print(f"Forecast {fc.date.min():%Y-%m-%d} to {fc.date.max():%Y-%m-%d}: "
          f"total {eda.fmt(fc.forecast.sum(), metric)} "
          f"(last 12 months actual: {eda.fmt(series.iloc[-365:].sum(), metric)})")
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    fc.to_csv(OUTPUT_DIR / f"forecast_{metric}_{r.best.lower().replace(' ', '_')}.csv", index=False)
    r.metrics.to_csv(OUTPUT_DIR / f"model_comparison_{metric}.csv", index=False)
    print(f"Saved forecast and comparison to {OUTPUT_DIR}")


if __name__ == "__main__":
    main()
