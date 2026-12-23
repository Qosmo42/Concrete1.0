# Local benchmark · 16 December 2026

The raw [measurement file](research/results.json) records labels, method counts, upload statistics, each worker event, sampled memory, operating system and CPU. See [measure.py](research/measure.py). Platform was Windows 11 build 26300, AMD64 Family 25 Model 97, 30.9 GiB RAM, CPython 3.12.16, pandas 3.1.0, NumPy 2.5.4, PyArrow 24.0.0. To repeat, use a disposable extracted copy after Setup and run `.\.venv\Scripts\python.exe research/measure.py`. This overwrites research/results.json in that copy. Leave several GB of disk space free.

## CSV processing

|Bytes|Rows|Upload s|Workers s|Rows/s|Main MiB|Chunk MiB|
|---:|---:|---:|---:|---:|---:|---:|
|1,000,000|1,953|0.0397|1.205|1621|96.38|—|
|9,999,999|19,531|0.0471|1.766|11057|110.15|—|
|10,000,000|19,531|0.0571|1.727|11309.9|110.27|—|
|10,000,001|19,531|0.0736|1.977|9881.1|190.37|174.53|
|50,000,000|97,656|0.2173|5.609|17412.1|431.04|306.85|
|100,000,000|195,312|0.4594|9.837|19855.4|596.46|403.28|
|200,000,000|390,624|0.8389|19.589|19941.1|644.96|370.12|

Each size ran once in a fresh interpreter and object directory. The generator pads three-column rows to about 512 bytes, adjusts the last record for the exact target and repeats an earlier ID on the final row. One duplicate was quarantined in every trial. A dash means the chunk worker did not run. Upload includes local initiation, object writes and completion. Worker seconds sum serial handler event durations including profiling, validation, chunk execution and aggregation as applicable. Throughput divides source rows by this sum. The clock excludes file generation, user decisions and upload. This is not a network latency measurement.

Memory is the maximum process resident set sampled every 10 ms and at exit for each stage, in MiB. A worker can inherit cached allocations from preceding events. Sampling can miss transient peaks. The main-stage maximum was 644.96 MiB at 200 MB. The highest chunk-stage reading was 403.28 MiB at 100 MB. Retain the 1024 and 2048 MB settings for a first supervised trial. Lambda runtime overhead, available CPU, service latency and concurrency remain unknown.

The 10,000,001-byte case takes the multipart branch even with fewer than 50,000 records. The 0.250-second difference from 10,000,000 bytes is one observation. Repetitive padding compresses easily. Wider inputs, string cardinality, rule volume, and format expansion affect memory much more than this benchmark can show.

## Labelled screening

|Screen|TP|FP|FN|TN|Precision|Recall|F1|FPR|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|Rules|120|0|40|1840|1.000|0.750|0.857|0.000|
|Statistics|80|46|80|1794|0.635|0.500|0.559|0.025|
|Hybrid|160|46|0|1794|0.777|1.000|0.874|0.025|

|Screen|Seconds|Rows/s|Peak MiB|Accuracy|Unusual valid rows flagged|
|---|---:|---:|---:|---:|---:|
|Rules|0.0042|476190|84.66|98.0%|0|
|Statistics|0.0018|1111111|84.74|93.7%|40|
|Hybrid|0.0054|370370|84.87|97.7%|40|

Seed 3026. Every block of 50 rows contains one malformed email, one later duplicate ID, one negative amount, one amount of 185 labelled an injected error and one legitimate unusual amount of 148. Remaining amounts follow a Gaussian generator with mean 100 and standard deviation 10. The generator fixes labels independently of detector outputs. Hybrid flags the union of row references. Reported false-positive rate divides FP by the 1,840 valid rows (FP + TN). Classification accuracy is (TP + TN) / 2,000.

The application quarantined 120 and retained 1,880, giving **98% split accuracy** with 40 missed errors. The hybrid review list caught those 40 and raised 46 false alerts. Do not convert that list directly into rejects. Statistics here screen a single batch with no history. Separate tests cover drift.

Screen timings exclude preprocessing the DataFrame and profile. These are short, single, warm calls. Throughput uses elapsed seconds rounded to four decimals. They are unsuitable for ranking runtime efficiency, predicting cloud bills or inferring population accuracy.
