# Training and dashboard files

| Path | Role |
|---|---|
| Dataset/anime.csv | Source catalog and genre tags |
| Dataset/rating.csv | Source ratings and user IDs |
| data/catalog/ and data/ratings/ | Spark Parquet intermediates refreshed by training |
| data/profile.json | Counts and score distribution |
| data/results.json | Final metrics, timings and ranked lists for React and reporting |
| data/training.executed.ipynb | CLI output for inspection |

Open [training.ipynb](../../training.ipynb) in the repository root. The preparation cell reads the two source files via Spark DataFrames. Re-run the notebook after changing either input. The final cell writes a temporary file alongside results.json and replaces the previous export only when serialization succeeds. Refresh the dashboard to load the new file.

Use ANIRANK_DATA to isolate an experiment. Use the same value when launching the dashboard or generating documents for that run.
