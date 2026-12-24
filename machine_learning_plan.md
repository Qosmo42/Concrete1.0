# Machine learning test: rules written before any result (20 December 2026)
Model: one LightGBM model for all 300 matched transport series, retrained every month. Settings fixed in advance, not tuned: absolute-error loss, 300 trees, learning rate 0.05, 31 leaves, at least 50 rows per leaf, 80% of rows and columns per tree, seed 1.
Predicts: log of (month h ahead / the same month in the latest known 12 months).
Inputs: months ahead, target month, growth on the year before (last 1, 3, 6 and 12 months), the base month's own growth, volatility of growth, level against the last-12-month mean, size, months of history, data group and measure.
Fairness: same two windows (2015-2019, 2022-2026), same forecast dates and same scoring as the ten methods. At each date the model is trained only on outcomes already known at that date, inside the window.
Main comparison: typical MAPE (geometric mean) in the 4th and 5th years of each window, the 600 comparisons per period used before, against the equal average, the median and last year's winner. Intervals by bootstrap over locations.
Also reported: the 3rd year, when the model has little to learn from; each data group; the average with the model as an 11th method; a squared-error version.
All results are reported, whatever they show.
