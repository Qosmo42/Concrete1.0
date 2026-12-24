# System architecture

```mermaid
flowchart LR
 CSV --> Notebook[training.ipynb] --> Spark --> Parquet --> Split
 Split --> Train --> Popularity & CF & ALS & Genres
 Split --> Test --> Evaluation
 Popularity & CF & ALS & Genres --> Evaluation
 Evaluation --> Snapshot[results.json] --> Streamlit --> React
 Snapshot --> Report
```

One offline local job owns cleaning, exploration, splitting, feature computation, training, scoring and metrics. Persist cleaned interactions for inspection. Bound pair expansion in CF by retaining a deterministic subset of likes per training user. Use a fixed evaluation cohort and sampled candidates to fit laptop memory. This measures retrieval on that pool only. The full catalog remains available to training.

Collect only aggregate measures and a bounded top ten per user/model. Serve the last complete result during retraining. An offline JSON export supports report generation and a portable demo. No Spark session runs on browser changes. Rebuild after input changes and compare runs only when split, cohort and candidate policy match.

## Reading the code

[Configuration](../../Codebase%20Configuration/README.md) owns the dependency manifests, document metadata and experiment defaults. The [settings reader](../../anirank/settings.py) resolves repository paths independently of the shell working directory.

The [training notebook](../../training.ipynb) runs preparation, sampling, four model sections and evaluation in order. The [CLI](../../tools/train.py) executes that same notebook with nbclient. The [model module](../../anirank/models/__init__.py) joins one score column per method to the shared candidates. The [evaluation module](../../anirank/evaluation.py) is responsible for ordering ties and computing metrics. The final cell writes the completed [results file](../../anirank/results.py).

[Streamlit](../../web/dashboard.py) and the offline export share [one renderer](../../web/render.py). [React](../../web/app.jsx) switches between picks and model comparison. [Document generation](../../tools/reporting/__main__.py) reads the same saved experiment for the report and slides.
