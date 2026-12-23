# Restaurant Sales Forecasting

An interactive Streamlit dashboard that explores three years of daily restaurant sales and forecasts the next 12 months with machine learning.

It answers eight exploratory questions (trend, weekday, month and quarter patterns, restaurant and menu performance). It also compares **linear regression**, **random forest** and **XGBoost** on the last six months of data before forecasting the next year.

![12-month forecast](docs/images/forecast.png)

## Highlights

- **Five-page dashboard:** Overview, Restaurants, Menu, Forecasting Lab and Data notes.
- **Global filters:** period, restaurants and measure (revenue or units). Every chart and answer updates with them.
- **Answers worked out from the data:** each section carries a headline and an answer box computed from the current selection.
- **Fair comparisons:** figures are shown per day, quarters are averaged over complete quarters only, and seasonality is shown as an index (100 = average).
- **Handles one dominant store:** restaurant charts switch between actual values, share of total, log scale or one scale per restaurant.
- **Time-series decomposition:** MSTL splits revenue into trend, weekly and yearly cycles.
- **Forecasting Lab:** held-out test on the last six months, RMSE / MAE / MAPE against a seasonal baseline, error analysis, feature importance and a 12-month forecast with an uncertainty band.
- **"View data" and CSV download** on every chart.

## Key findings

| Question | Finding |
|---|---|
| Overall trend | Revenue per day grew about 13% a year (2019 → 2021). |
| Day of week | Friday and Saturday earn about 2× Sunday and Monday. |
| Months | Strong summer peak (June +31% vs the average month); December–January are the quietest. |
| Quarters | Q2 and Q3 bring about 60% of yearly revenue. |
| Restaurants | Bob's Diner earns about 99% of all revenue and also leads on revenue per day. |
| Menu | 7 of 100 items make 80% of revenue. The top seller is Strawberry Smoothy (Bob's Diner). |
| Most expensive item | Blue Ribbon Fruity Vegi Lunch at Fou Cher: $53.98, 881 kcal. |

## Forecasting results

Daily revenue, all restaurants. Training: Jan 2019 – Jun 2021 (912 days). Test: Jul – Dec 2021 (184 days).

| Model | Test RMSE / day | MAPE | Next 12 months vs last 12 |
|---|---|---|---|
| **XGBoost** | **$716** | 12.0% | +2.0% |
| Linear regression | $720 | 11.8% | +10.8% |
| Random forest | $784 | 11.5% | +0.3% |
| Baseline (same weekday last year) | $968 | 11.8% | – |

XGBoost scores best, with linear regression close behind. Tree models cannot extend a trend beyond the data they were trained on, so they forecast next year at about this year's level. Linear regression carries the growth trend forward. The two give a **flat case** and a **growth case**.

![Actual vs predicted on the test period](docs/images/test_predictions.png)

**Features** (calendar only, so no future sales values are needed): day of week, weekend flag, day of month, day of year, week of year, month, quarter, year, month start / end flags, a time index and a smooth yearly cycle (sin / cos of the day of year).

## Project structure

```
├── app.py                  # Streamlit entry point: navigation + sidebar filters
├── ui.py                   # Shared UI: cached data, filters, KPI row, chart helpers
├── eda.py                  # Exploratory analysis + Plotly figures (no Streamlit)
├── machinelearning.py      # Features, train/test split, models, metrics, forecast
├── data_acquisition.py     # Merges the raw CSVs into data/merged/merged_sales.csv
├── views/
│   ├── overview.py         # a–d: trend, weekday, month, quarter
│   ├── restaurants.py      # e, g: restaurant performance, volume vs money
│   ├── menu.py             # f, h: popular items, most expensive items
│   ├── forecasting.py      # Forecasting Lab
│   └── data_notes.py       # Coverage, data quality, definitions
├── data/
│   ├── raw/                # sales.csv, items.csv, resturants.csv
│   └── merged/             # merged_sales.csv (used by the app)
├── .streamlit/config.toml  # Theme
└── requirements.txt
```

## Data

| File | Contents |
|---|---|
| `sales.csv` | Daily units sold per item, 2019-01-01 to 2021-12-31 |
| `items.csv` | Item name, restaurant, calories and price |
| `resturants.csv` | Restaurant names (file name as provided) |

`data_acquisition.py` joins them (`sales.item_id → items.id`, `items.store_id → restaurants.id`) into one table of 109,600 item-days. **Revenue = price × units sold.** Cost equals price in the source data, so profit cannot be calculated.

## Run locally

Requires Python 3.11 or newer.

```bash
git clone https://github.com/SHAGHIL123/sales_forecasting.git
cd sales_forecasting
python -m venv .venv
.venv\Scripts\activate            # Windows  (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt

streamlit run app.py
```

Optional command-line runs:

```bash
python data_acquisition.py   # rebuild data/merged/merged_sales.csv from data/raw
python eda.py                # print the EDA answers
python machinelearning.py    # print the model comparison, save the forecast to data/forecast/
```

## Deploy on Streamlit Community Cloud

1. Sign in at [share.streamlit.io](https://share.streamlit.io) with GitHub.
2. Choose **Create app → Deploy a public app from GitHub**.
3. Repository `SHAGHIL123/sales_forecasting`, branch `main`, main file `app.py`.
4. Under **Advanced settings**, pick Python **3.12**.
5. Deploy. The first load trains the three models (a few seconds); results are cached after that.

![Weekly rhythm per restaurant](docs/images/weekday_heatmap.png)

## Tech stack

Python · pandas · Plotly · Streamlit · statsmodels (MSTL) · scikit-learn · XGBoost
