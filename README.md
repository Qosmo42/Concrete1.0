# AniRank · AID 411

AniRank compares four anime recommendation methods in Apache Spark using 6,337,232 cleaned viewer–title pairs. The [executed notebook](training.ipynb) includes the experiment, worked examples and results in English.

## للمناقشة

ابدأ بـ[دليل المذاكرة](STUDY.md) ثم افتح [الـNotebook بالنتائج](training.ipynb). هتلاقي شرح التجربة بالإنجليزي في 13 خطوة وكود الخوارزميات في [anirank](anirank/). للمراجعة خطوة بخطوة استخدم **Shift + Enter**، وللتشغيل الكامل اختار **Restart Kernel and Run All**.

## Review without setup

- Open the [notebook](training.ipynb) or [report](Documentation/report.pdf) to inspect the evaluation.
- Download [demo.html](Documentation/demo.html) and open it locally to explore recommendations for 500 viewers. The file includes the interface and precomputed results.
- Review the [sampling logic](anirank/sampling.py), [models](anirank/models/), [metrics](anirank/evaluation.py) and [tests](tests/).
- See the [presentation](Documentation/presentation.pptx) and [dashboard preview](Documentation/dashboard-1240.png).

The popularity baseline led on the sampled candidate pool with NDCG@10 of 0.5751. See the [evaluation protocol](#evaluation-protocol) for sampling limitations. To retrain, download the [source CSV files](#source) and follow [Setup](#setup).

[Requirements and decisions](Docs/README.md) · [Execution evidence](Tasks/) · [Official documents](Documentation/)

## Repository map

| Location | Purpose |
|---|---|
| [training.ipynb](training.ipynb) and [anirank/](anirank/) | Experiment, Spark transformations, algorithms and evaluation |
| [tests/](tests/README.md) | All automated tests, including browser checks |
| [web/](web/) | React UI, Streamlit app and offline HTML renderer |
| [tools/](tools/) | Headless notebook runner and report generation |
| [Codebase Configuration/](Codebase%20Configuration/) | Dependencies, settings and document metadata |

## Setup

[Configuration and dependencies](Codebase%20Configuration/README.md)

Use Linux or WSL, Python 3.12, Node 20+, and uv. Run from the project root. Place the downloaded `anime.csv` and `rating.csv` in a new `Dataset/` directory. The dataset is excluded from version control.

```bash
cfg="Codebase Configuration"
if [ ! -e .venv ]; then
    uv venv --python 3.12 "$cfg/python/.venv"
    ln -s "$cfg/python/.venv" .venv
fi
source .venv/bin/activate
uv pip install --python .venv/bin/python -r "$cfg/python/requirements.txt"
npm ci --prefix "$cfg/frontend"
npm run build --prefix "$cfg/frontend"
python -m tools.train
python -m pytest -q tests
```

For interactive training, run `python -m jupyterlab training.ipynb` or select the project kernel in VS Code. The CLI runs the same cells and saves a copy in `data/training.executed.ipynb`.

The local job uses four Spark threads in one JVM with a 3 GiB heap. Keep localhost available for Py4J. The bundled JDK is selected at runtime.

## Evaluation protocol

The reproducible [scoring design](Docs/TDR/T0-0-2.md) and [metric definitions](Docs/TDR/T0-0-3.md) specify all sampling choices. The evaluation intentionally includes known held-out items alongside sampled distractors. Popular titles can be much more common among held-out interactions than in a uniform catalog sample. Do not interpret the resulting metrics as full-catalog performance. A displayed pick may be in the hidden test history. Users without explicit ratings are outside this experiment.

The course PDF specifies Spark DataFrames, MLlib, Parquet and a Streamlit or Power BI dashboard. React runs inside Streamlit. The notebook reads CSV directly and writes Parquet intermediates plus data/results.json.

## Source

Youssef Wael supplied the [Cooper Union Anime Recommendations Database](https://www.kaggle.com/datasets/CooperUnion/anime-recommendations-database) reference. Extract both CSV files directly inside Dataset/. Keep filenames lowercase.

## Local demo

```bash
python -m streamlit run web/dashboard.py --server.address 127.0.0.1 --server.port 8511 --browser.gatherUsageStats false
```

Open [AniRank](http://127.0.0.1:8511). Choose a profile and switch among Popularity, Item CF, ALS and Genres. Open Model lab to compare rankings. Rerun training after the CSV files change, then refresh the dashboard to read data/results.json. Stop Streamlit with Ctrl+C.

## Verification and publication materials

Keep Streamlit running. In a second activated terminal at the project root run the following.

```bash
playwright install chromium
RUN_BROWSER_TESTS=1 SAVE_SCREENSHOTS=1 python -m pytest -q tests
python -m web.render
python -m tools.reporting
```

CHROMIUM_PATH can point to an installed Chromium executable. DASHBOARD_URL overrides the browser check address. [Print report](Documentation/report.pdf) · [Slide deck](Documentation/presentation.pptx). Keep personal submission copies in the ignored `Submission/` folder. Update [author.json](Codebase%20Configuration/documents/author.json) with verified contributions before regenerating. Review the report and slide contents after changing any model or data assumption.

## Discussion

Use a team GitHub repository from the outset and keep real commits from each contributor. Do not share submissions with other teams. Rehearse the commands above on the lab machine, including the full batch job. Explain why sampling may favor popularity and what ALS predicts. Every team member should explain every stage. Present the slide file, live demo and printed report during the last week of the semester.

[Offline demo](Documentation/demo.html) opens directly in a browser. Regenerate with `python -m web.render` after updating results. It embeds the exported rankings and works offline. Use the live pipeline for the course demonstration.
