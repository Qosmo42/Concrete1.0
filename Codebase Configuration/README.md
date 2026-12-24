# Configuration guide

Use [settings.toml](settings.toml) for Spark, sampling, ALS, output paths and dashboard defaults. Python reads these through [anirank/settings.py](../anirank/settings.py). The shipped experiment matches the course report. After changing the protocol rerun the batch and review the interpretation and labels in the report, tests and UI.

| Directory | Contents |
|---|---|
| [python](python/) | Python, Spark and Jupyter requirements plus the virtual environment |
| [frontend](frontend/) | npm manifest, lockfile, build command and installed modules |
| [documents](documents/) | Report section order, author and dataset reference |

Keep secrets outside the repository. Environment overrides are optional.

| Variable | Purpose |
|---|---|
| `ANIRANK_DATA` | Isolated directory for Parquet, results and the executed notebook |
| `SPARK_LOCAL_IP`, `PYSPARK_SUBMIT_ARGS` | Spark network and driver overrides |
| `DASHBOARD_URL`, `CHROMIUM_PATH` | Browser check target and browser binary |

The root `.venv` link keeps existing Python commands working. Git ignores installed packages, generated bundles and runtime data. Keep source edits in the repository modules. Run the [setup commands](../README.md#setup) from the project root.
