# Does last year's best forecasting method win again?

By Chuba Aniwetalu Ogugua.

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/chubaogugua/forecasting-method-rankings/blob/main/Forecasting_Method_Rankings.ipynb) · **[Read the article](ARTICLE.md)**

Planners often pick a forecasting method because it was the most accurate last year. This project tests whether that works, using ten standard methods on 300 monthly transport series.

**Result:** usually not. Last year's best method won again in only 10% to 13% of cases, about the same as picking at random. Choosing it gave about 10% more error than averaging all ten methods. A machine learning model trained on all 300 series beat last year's winner, but not the average.

![How well one year's ranking predicts the next](charts/rankings_by_group.png)

## A strong result that did not hold

The project began with New York taxi and ride-hailing data. There, method rankings were very stable before the pandemic and hardly at all since. Testing 300 more series showed that New York was unusual.

A score of 1 means the ranking is the same the next year. A score of 0 means no relationship.

| Data | Before 2020 | Since 2022 |
|---|---|---|
| New York City (3 series) | 0.80 | 0.07 |
| 300 transport series | 0.13 | 0.25 |

The small rise since 2022 comes mostly from two methods that kept failing because they treated the recovery from the pandemic as a lasting trend.

## Machine learning

One LightGBM model was trained on all 300 series together and retrained every month, using only outcomes already known at the time. Its settings were fixed before any result was seen.

| Typical error | Before 2020 | Since 2022 |
|---|---|---|
| Average of the ten methods | 4.39% | 7.04% |
| Median of the ten methods | 4.41% | 6.85% |
| Machine learning model | 4.62% | 7.41% |
| Last year's winner | 4.84% | 7.72% |

![Typical error of each way of forecasting](charts/machine_learning.png)

## Data

| Group | Series compared | Official source |
|---|---|---|
| US border crossings | 138 | Bureau of Transportation Statistics |
| Chicago L stations | 135 | Chicago Transit Authority |
| Australian airports | 26 | Bureau of Infrastructure and Transport Research Economics |
| Chicago taxis | 1 | City of Chicago |
| Electricity demand (for contrast) | 37 | Ember |
| New York taxis and ride-hailing | 3 | NYC Taxi & Limousine Commission |

Most files were read from public copies of the official releases: [airports](https://github.com/CharlieRego/gold-coast-air-demand), border crossings ([1](https://github.com/kameshreddy-333/PredictiveAnalysis), [2](https://github.com/endorienh2006-sys/ENG-1102-Border-Crossing-Data-Visualization)), [Chicago L](https://github.com/laurenkassman/CTA-L-analysis) and [electricity](https://github.com/AjlaBeca/monthly-global-electricity). The New York and Chicago taxi counts come from [Todd W. Schneider's dashboards](https://toddwschneider.com/dashboards/nyc-taxi-ridehailing-uber-lyft-data/). The data belong to their original publishers.

### Data terms

| Source | Terms |
|---|---|
| US border crossings (Bureau of Transportation Statistics) | US public domain |
| Australian airports (Bureau of Infrastructure and Transport Research Economics) | Creative Commons Attribution (CC BY), Commonwealth of Australia |
| Electricity demand (Ember) | Creative Commons Attribution 4.0 (CC BY 4.0) |
| Chicago L stations (Chicago Transit Authority, via the City of Chicago data portal) | CTA and City of Chicago terms of use. CTA keeps ownership, and the data may not be sold on their own |
| Chicago taxis (City of Chicago) | City of Chicago data portal terms of use |
| New York taxis and ride-hailing (NYC Taxi & Limousine Commission) | NYC Open Data terms of use |

The files here are monthly totals prepared for this project from those sources, shared free for research and learning. They are not an official release, and no endorsement by any publisher is implied.

## Method

1. Ten methods forecast each series month by month, using only the data available at the time.
2. The methods are ranked by average percentage error in each year.
3. Each ranking is compared with the next year's ranking (Spearman correlation).
4. The same series are compared in 2015 to 2019 and 2022 to 2026. Earlier five-year periods, back to 1996, are checked too.

The ten methods are seasonal naive, three growth rules, two SARIMA models, Holt-Winters, damped Holt-Winters, Theta and a trend regression.

## Files

| Folder or file | What it is |
|---|---|
| `Forecasting_Method_Rankings.ipynb` | The whole project in one notebook, for Google Colab or Jupyter |
| `ARTICLE.md` | The article |
| `code/` | Python scripts for the full runs and checks |
| `data/` | Monthly data used |
| `results/` | Errors and year-to-year comparisons |
| `charts/` | Charts |
| `machine_learning_plan.md` | Rules for the machine learning test, written before its results |
| `test_plan.md` | Rules written before the 300-series results were calculated. It also lists tourist arrivals to Spain, which were left out because they have no data for the earlier period |

## Run it

The easiest way is the notebook: open it in Google Colab and choose **Runtime > Run all**. It takes about 5 to 10 minutes and needs no files.

To repeat every step in full with the scripts:

```
pip install -r requirements.txt
cd code
python new_york.py
python run.py main
python run.py time
python main.py
python why.py
python pool.py
python rob.py
python timean.py
python figs.py
python machine_learning.py
```

`new_york.py` takes about a minute and `machine_learning.py` a few minutes. The two `run.py` steps took about two hours in total on two processor cores.

## Limits

- Only one five-year period is available since the pandemic.
- Border crossings and Chicago stations make up most of the series.
- One machine learning model was tested, with fixed settings. A tuned model might do better.
- Apart from the border data, the public copies were not checked against the official releases.
