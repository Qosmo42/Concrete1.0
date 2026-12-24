# AniRank tests

Run commands from the repository root with the project environment active.

| File | Coverage |
|---|---|
| [test_pipeline.py](test_pipeline.py) | Spark cleaning, split integrity, scoring, cold items, ties and metric formulas |
| [test_notebook.py](test_notebook.py) | Notebook format, cell syntax and saved execution errors |
| [test_results.py](test_results.py) | Complete results and atomic file replacement |
| [test_render.py](test_render.py) | Empty input, asset resolution and HTML escaping |
| [test_dashboard.py](test_dashboard.py) | Desktop and mobile behavior, profile and model selection, reduced motion and comparison table |

Run `python -m pytest -q tests` for the standard suite. The full dataset check requires the output from `python -m tools.train`. Browser tests are opt-in.

For all checks, build the app, train the models and start Streamlit using the [setup guide](../README.md#setup). In a second activated terminal run

```bash
playwright install chromium
RUN_BROWSER_TESTS=1 python -m pytest -q tests
```

Set `SAVE_SCREENSHOTS=1` when refreshing the report images. The default test run leaves the documentation untouched.
