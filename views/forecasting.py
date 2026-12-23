"""Forecasting Lab: linear regression vs random forest vs XGBoost, tested on the last 6 months."""
import streamlit as st

import eda
import machinelearning as ml
import ui

c = ui.ctx()
m, label = c.metric, c.metric_label
low = label.lower()


@st.cache_data(show_spinner="Training linear regression, random forest and XGBoost…")
def run_lab(stores: tuple, metric: str):
    series = ml.build_series(ui.load_data(), metric, list(stores))
    return ml.run_lab(series)


r = run_lab(tuple(c.stores), m)
metrics = r.metrics.set_index("Model")
best = r.best
best_row = metrics.loc[best]
baseline = metrics.loc[ml.BASELINE]

ui.page_header("Forecasting Lab",
               f"Daily {low} for {len(c.stores)} of {c.df_all['store_name'].nunique()} restaurants. "
               "Uses the full history: the sidebar period does not apply here, the restaurant and measure filters do.")

k1, k2, k3, k4 = st.columns(4)
k1.metric("Best model", best, border=True)
k2.metric("Test RMSE (per day)", eda.fmt(best_row["RMSE"], m),
          delta=f"{(best_row['RMSE'] / baseline['RMSE'] - 1) * 100:+.0f}% vs baseline",
          delta_color="inverse", border=True)
k3.metric("Test MAPE", f"{best_row['MAPE %']:.1f}%", border=True)
fc_best = r.forecasts[best]
last_year = r.series.iloc[-365:].sum()
k4.metric("Next 12 months forecast", eda.fmt(fc_best["forecast"].sum(), m, compact=True),
          delta=f"{(fc_best['forecast'].sum() / last_year - 1) * 100:+.1f}% vs last 12 months", border=True)

# --------------------------------------------------------------------------- 1. Data
ui.section("1 · The data the models learn from",
           f"Train on {len(r.train)} days, test on the last {ml.TEST_MONTHS} months ({len(r.test)} days)",
           f"Training: {r.train.index.min():%d %b %Y} – {r.train.index.max():%d %b %Y}. "
           f"Test: {r.test.index.min():%d %b %Y} – {r.test.index.max():%d %b %Y}. "
           "The models never see the test period while training.")
ui.chart(ml.fig_split(r, m), "ml_split", r.series.rename(m).reset_index())

st.markdown("**What the calendar features can explain**")
st.caption("The models use only calendar features. Strong, repeating shapes by weekday and month "
           "are what makes this series forecastable. Day of month shows almost no pattern.")
ui.chart(ml.fig_feature_profiles(r.series, m), "ml_profiles")
with st.expander("Features used"):
    st.markdown(
        "- **Calendar:** day of week, weekend flag, day of month, day of year, week of year, month, quarter, year, "
        "month start / end flags\n"
        "- **Trend:** `t`, the number of days since the first date\n"
        "- **Smooth yearly cycle:** sin and cos of the day of year\n\n"
        "Linear regression gets day of week and month as one-hot categories plus the trend and cycle terms. "
        "The tree models get every feature as a number.")

# --------------------------------------------------------------------------- 2. Test
ui.section("2 · How well each model predicts the last 6 months",
           f"{best} has the lowest error: {eda.fmt(best_row['RMSE'], m)} RMSE per day",
           "RMSE = root mean square error: the typical size of a daily miss, with large misses weighted more. "
           "Lower is better. The baseline repeats the same weekday from one year earlier.")
col1, col2 = st.columns([2, 3])
with col1:
    st.markdown("<div class='sec-sub'>Test RMSE per day</div>", unsafe_allow_html=True)
    ui.chart(ml.fig_rmse(r, m), "ml_rmse")
with col2:
    st.dataframe(r.metrics, hide_index=True, width="stretch", column_config={
        "RMSE": st.column_config.NumberColumn(format="%,.0f"),
        "MAE": st.column_config.NumberColumn(format="%,.0f"),
        "MAPE %": st.column_config.NumberColumn(format="%.1f%%"),
        "Bias": st.column_config.NumberColumn(format="%+,.0f",
                                              help="Average of prediction − actual. Positive = over-forecasting.")})
    ranked = r.metrics[r.metrics["Model"].isin(ml.MODEL_NAMES)].reset_index(drop=True)
    gap = (ranked.loc[1, "RMSE"] / ranked.loc[0, "RMSE"] - 1) * 100
    ui.answer(f"<b>{best}</b> wins, with <b>{ranked.loc[1, 'Model']}</b> only {gap:.1f}% behind. "
              f"All three beat the baseline by {(1 - ranked['RMSE'].max() / baseline['RMSE']) * 100:.0f}% or more. "
              f"Typical daily miss: about <b>{best_row['MAPE %']:.0f}%</b>.")

st.markdown("**Actual vs predicted, test period**")
cc1, cc2 = st.columns([3, 1])
with cc1:
    shown = st.multiselect("Models", ml.MODEL_NAMES + [ml.BASELINE], default=ml.MODEL_NAMES,
                           key="ml_models", label_visibility="collapsed")
with cc2:
    smooth = st.toggle("7-day average", value=False, key="ml_smooth",
                       help="Smooths daily noise so the lines are easier to compare.")
ui.chart(ml.fig_test_predictions(r, m, shown, smooth), "ml_test", r.predictions.reset_index(names="date"))

col1, col2 = st.columns(2)
with col1:
    st.markdown("**Where the errors are: mean error by weekday**")
    ui.chart(ml.fig_error_by_weekday(r, m), "ml_err_dow")
with col2:
    st.markdown("**Which features the tree models rely on**")
    ui.chart(ml.fig_importance(r), "ml_importance", r.importances.reset_index(names="feature"))

# --------------------------------------------------------------------------- 3. Forecast
ui.section("3 · Forecast for the next 12 months",
           f"{best} forecasts {eda.fmt(fc_best['forecast'].sum(), m, compact=True)} for "
           f"{fc_best['date'].min():%b %Y} – {fc_best['date'].max():%b %Y}",
           "Each model is refitted on all data before forecasting. "
           "The shaded band is about ±2 × the model's test RMSE.")
cc1, cc2 = st.columns([3, 1])
with cc1:
    model = st.segmented_control("Forecast model", ml.MODEL_NAMES, default=best, required=True,
                                 key="ml_fc_model",
                                 format_func=lambda n: f"{n} (best)" if n == best else n)
with cc2:
    smooth_fc = st.toggle("7-day average", value=True, key="ml_fc_smooth")
fc = r.forecasts[model]
ui.chart(ml.fig_forecast(r, m, model, smooth=smooth_fc), "ml_forecast", fc,
         file_name=f"forecast_{m}_{model.lower().replace(' ', '_')}.csv")

col1, col2 = st.columns([3, 2])
with col1:
    st.markdown(f"**Monthly forecast: {model}**")
    fmt = "$%,.0f" if m == "revenue" else "%,.0f"
    st.dataframe(ml.monthly_forecast(fc), hide_index=True, width="stretch", column_config={
        "month": "Month", "forecast": st.column_config.NumberColumn("Forecast", format=fmt),
        "lower": st.column_config.NumberColumn("Low", format=fmt),
        "upper": st.column_config.NumberColumn("High", format=fmt)})
with col2:
    st.markdown("**12-month total by model**")
    totals = [{"Model": n, "Forecast": r.forecasts[n]["forecast"].sum(),
               "vs last 12 months %": (r.forecasts[n]["forecast"].sum() / last_year - 1) * 100}
              for n in ml.MODEL_NAMES]
    st.dataframe(totals, hide_index=True, width="stretch", column_config={
        "Forecast": st.column_config.NumberColumn(format=fmt),
        "vs last 12 months %": st.column_config.NumberColumn(format="%+.1f%%")})
    ui.answer("Tree models (random forest, XGBoost) cannot extend a trend beyond the data they were trained on, "
              "so they forecast next year at roughly this year's level. Linear regression carries the growth "
              "trend forward. Their test scores are close, so treat the two as a <b>flat case</b> and a "
              "<b>growth case</b>.")
