# Last year's winner is a poor guide: what 300 transport series showed about forecasting

*By Chuba Aniwetalu Ogugua*

Many teams choose a forecasting method the same way. They test a few methods on recent data, pick the one that came closest, and use it for next year. It feels sensible. This project tested whether it works, and the answer was mostly no.

Across 300 monthly transport series, last year's most accurate method was the most accurate again only 10% to 13% of the time. That is about what a random pick of the ten methods would do. Simply averaging all ten methods gave about 10% less error than trusting last year's winner.

## It started with New York

The question came from New York's taxi and ride-hailing data: yellow taxis, green taxis and apps such as Uber and Lyft.

Ten standard methods made forecasts each month and were ranked by their error each year. They ranged from "same month last year" to seasonal models such as SARIMA and Holt-Winters. Then each year's ranking was compared with the next. A score of 1 means the same order both years, and 0 means no link.

Before the pandemic, New York scored 0.80. The same methods kept doing well year after year. Since 2022 it scored 0.07, and the order had almost disappeared. It looked like a clear story: the pandemic had broken a stable pattern.

The result passed a statistical test, but it came from only three closely related series. A result that strong deserved a harder test.

## Then it was tested on 300 more series

The same test was repeated on 300 series from official sources:

- 138 US border crossing series, covering cars, trucks, buses and people on foot at each port
- 135 Chicago rail stations
- 26 Australian airport series, domestic and international
- Chicago taxis

Each series was compared in the same two five-year windows, 2015 to 2019 and 2022 to 2026. The test rules were written down before any of these results were calculated.

| | Before 2020 | Since 2022 |
|---|---|---|
| New York (3 series) | 0.80 | 0.07 |
| All 300 series | 0.13 | 0.25 |

![How far one year's ranking lasts to the next](charts/rankings_by_group.png)

**New York was the exception.** Everywhere else, rankings were only weakly linked from one year to the next, both before and after the pandemic.

To check whether 2015 to 2019 was just an odd period, the test was repeated for every five-year window back to 1996. Persistence was low in all 20 of them, between 0.03 and 0.14, through the 2008 recession as well as calmer years.

![Persistence for every five-year window since 1996](charts/earlier_years.png)

The small rise since 2022 has a simple cause. Two methods kept failing because they treated the recovery from the pandemic as a lasting trend. Being consistently bad makes a ranking look more stable. Without those two methods, persistence was 0.13 before 2020 and 0.14 since.

## Is it just noise?

Low scores could mean that a year's errors are too noisy to rank anything. They are not. When each year was split into odd and even months, the two halves agreed on the order fairly well, scoring 0.56 before 2020 and 0.77 since. The order within a year is real. It is next year that is different.

## What does choosing last year's winner cost?

| Typical error | Before 2020 | Since 2022 |
|---|---|---|
| Average of the ten methods | 4.39% | 7.04% |
| Median of the ten methods | 4.41% | 6.85% |
| Machine learning model | 4.62% | 7.41% |
| Last year's winner | 4.84% | 7.72% |

Last year's winner had about 10% more error than the average in both periods. It also lost to the average in every one of the 21 five-year windows tested.

## Could machine learning do better?

One fair criticism was that no machine learning was tested. Each series is short, so one model was trained on all 300 series together, which lets it learn patterns that a single series is too short to show.

The model used LightGBM. It was retrained every month and only learned from outcomes already known at the time. Its settings were fixed before any results were seen.

![Typical error of each way of forecasting](charts/machine_learning.png)

It beat last year's winner, with about 4% less error in both periods. But the simple average still beat it by about 5%. It did best on Australian airports since 2022, a small group of 26 series, so that result should be treated with care.

## What this means for anyone who forecasts

1. **Do not pick a method only because it won last year.** Its lead is usually a feature of that year.
2. **Average several standard methods.** It is simple, cheap and hard to beat.
3. **Drop methods that fail for a clear reason,** such as treating a one-off recovery as a trend.
4. **Test strong results widely.** The New York result was clear and statistically significant, and it still did not hold elsewhere.

## Limits

- Only one five-year period is available since the pandemic, and its series share the same events.
- Border crossings and Chicago stations make up most of the series.
- One machine learning model was tested, with fixed settings. A tuned model, or longer histories, might do better.
- Most data were read from public copies of the official releases. Only the border data were checked against a second copy.

## Try it yourself

The notebook runs in Google Colab with no files to upload, in about 5 to 10 minutes.

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/chubaogugua/forecasting-method-rankings/blob/main/Forecasting_Method_Rankings.ipynb)

I am a data analyst and software developer in Manchester, looking for data analyst and software development roles. You can see more of my work at [chubaogugua.github.io](https://chubaogugua.github.io).

*Data: US Bureau of Transportation Statistics, Chicago Transit Authority, Australian Bureau of Infrastructure and Transport Research Economics, City of Chicago, NYC Taxi & Limousine Commission and Ember, with New York and Chicago taxi counts compiled by Todd W. Schneider. The full list of sources is in the [README](README.md#data).*
