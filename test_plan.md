# Test plan, written before any accuracy result was computed on the new data
Date: 20 December 2026.
Question: does the ranking of forecasting methods carry over from one year to the next, and is it weaker after the pandemic than before?

Data (all monthly, all official counts; the copies come from public GitHub projects):
1. US border crossings by port (Bureau of Transportation Statistics): personal vehicles, trucks, pedestrians, buses. 1996-Sep 2026.
2. Chicago L station entries (Chicago Transit Authority). 2001-Jun 2026.
3. Australian airports, domestic and international passengers (BITRE). 2009-Jun 2026.
4. Foreign tourists to Spain by country (INE). Oct 2015 on, so after-period only: not in the main test.
5. Chicago taxis. 2014-Nov 2026.
6. Contrast group: national electricity demand (Ember), which had no comparable collapse.

Window: five calendar years starting in January of year S. History starts in January S. Target years S+2, S+3, S+4, so every target year has at least 24 months of history and each window gives 2 year-to-year comparisons. After period: S=2022. Main before period: S=2015, the last window ending before 2020. The final target year stops at the same month in both windows.
Scoring, methods, ranks: exactly as in the New York study. Ten methods, monthly rolling origins, MAPE by target year, Spearman correlation of the ten MAPEs between consecutive years.
Eligibility: in the window every month is present, the mean is at least 1,000 and the minimum at least 100. For the main test a series must be eligible in both windows.

Main test: mean rank correlation, after minus before, on matched series of groups 1, 2, 3 and 5. Standard error by bootstrap over clusters (port, station, airport, city).
Second test, at the level of time: the same statistic for every possible start year S before the pandemic. Series in one window share shocks, so many series do not make many independent periods. The after value is compared with the spread of these earlier windows.
Other outcomes: how often last year's winner wins again (chance 10%); its mean rank; its MAPE against the equal average of all ten methods and against the best single method fixed in advance from other series.
All results are reported, whatever they show.

Added before any result was seen: for computing time, the second test uses a random 50 series per group in each start year (numpy seed 1), or all of them when fewer. A failed or non-finite model fit is replaced by the seasonal naive forecast and counted.
