# Rule violations and statistical alerts in tabular data

## A controlled study of screening and quarantine in DataGuard AI

**[Student name]**  ·  [Registration number]  
[Department of Information Technology]  ·  [College or university]  
Guided by [Faculty guide]  ·  [Academic year]

**Academic manuscript for review** · Local experiment · 16 December 2026

### Abstract

An unusual value may warrant investigation even when a dataset owner has no rule that justifies removing it. We compared rule-based checks, statistical screening and the union of both methods on a single synthetic fixture containing 2,000 records. The fixture included 160 labelled errors and 40 deliberately unusual valid orders. Rules found 120 errors without a false positive. The union found all 160 errors and flagged 46 valid records. This raised F1 from 0.857 to 0.874 while reducing precision from 1.000 to 0.777. A separate seven-size CSV trial exercised the processing boundary between single and multipart uploads. The largest input took 19.589 seconds of serial local worker time. These observations support retaining distinct outputs for policy violations and statistical review. The application also implements bounded draft-rule previews, run comparisons and configurable threshold alerts; these workflows were not part of the measured experiment. The reported results require testing on additional populations.

**Keywords** · data quality, anomaly screening, false positives, S3, quarantine, batch processing

### 1. Research question

If the owner can check an identifier, an email format and a broad commercial range, what additional review burden accompanies the recovery of errors inside those bounds? The primary endpoint is record-level detection. A secondary question concerns the computational cost of global reconciliation across file chunks. We report both outcomes separately because they use different inputs and timing boundaries.

---

## 2. Methods

### 2.1 Labels and unit of analysis

The fixture generator uses seed 3026. In each group of 50 records it places a malformed email, a repeated identifier, a negative amount and an amount of 185 designated erroneous. A separate row with an amount of 148 represents an unusual legitimate order. Other amounts follow a Gaussian generator centred at 100 with standard deviation 10. The generator records labels before any detector runs.

The resulting prevalence is 8%. A later repeated ID counts as the injected error. Its earlier occurrence remains valid. The scoring unit is the one-based source row. When several screens flag one row, the union counts it once. No detector learns from the labels.

### 2.2 Screens

**Rules** check ID uniqueness, email format and an inclusive amount range of 0 to 500. A rule-failing row enters quarantine. This deliberate range admits amounts of 185, which are labelled errors in the fixture.

**Statistics** evaluate numeric columns with at least eight valid observations. The engine flags values beyond the lower and upper quartiles extended by 1.5 times the interquartile range. It also checks absolute Z above 3 using population standard deviation, and absolute modified Z above 3.5 using 0.67448975 times deviation from the median divided by median absolute deviation. Zero denominators disable the corresponding check. The NIST references describe the related outlier diagnostics.

**Hybrid** takes the union of rule masks and statistical row references. Its purpose is to estimate review workload. Only the declared rule masks determine exported quarantine. Historical null, category, volume and distribution checks are implemented but lack a prior run in this experiment.

### 2.3 Outcomes

Precision divides true positives by all flagged rows. Recall divides true positives by the 160 injected errors. F1 equals twice the product of precision and recall divided by their sum. False-positive rate divides false alerts by all 1,840 valid records. Accuracy divides correctly classified rows by 2,000.

---

### 2.4 Additional application workflows

The application includes three reviewer workflows separate from the experiment above. Rule Preview calls `POST /api/v1/datasets/{dataset_id}/rules/preview` with a source run and draft rules. It requires an approved or compatible schema and is limited to 1 MB and 10,000 rows. It evaluates in memory and does not persist rules, create a run or history, write results, or send notifications. These limits define the preview path; preview output is not included in the screening measurements.

Dataset History compares completed runs through the existing run-list and run-results endpoints. The frontend shows summary and rule-result differences, column profiles, schema transitions and null-rate changes. This is a presentation of stored reports, not a new server-side comparison algorithm or a measured outcome.

Per-dataset alerts are read and written through `GET` and `PUT /api/v1/datasets/{dataset_id}/alerts`. `quality_score_below` and `quarantined_percentage_above` accept `null` or finite values from 0 to 100. Settings are stored in `alerts.json`, snapshotted in a run manifest, and evaluated into `threshold_alerts` in the final report. For alert-only runs, the notification marker records delivery or `NO_ALERT` when configured thresholds do not match; opted-in run-summary emails remain independent. This alert workflow was not evaluated in the synthetic screening experiment.

---

## 3. Record-level results

|Screen|TP|FP|FN|TN|Precision|Recall|F1|FPR|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|Rules|120|0|40|1840|1.000|0.750|0.857|0.000|
|Statistics|80|46|80|1794|0.635|0.500|0.559|0.025|
|Hybrid|160|46|0|1794|0.777|1.000|0.874|0.025|

*Table 1. Counts are distinct rows. FPR denotes the false-positive rate.*

The rule screen caught the three directly encoded error classes. Statistical screening recognized negative amounts and the injected large amounts. It missed the duplicate identifiers and invalid emails. The union recovered all four groups. Its 206 flagged rows comprised 160 errors and 46 legitimate records.

### 3.1 Cost of the additional flags

The hybrid method added 86 records to the rules-only set. Forty were missed errors and 46 were valid, or 1.15 additional false alerts per recovered error. All 40 deliberately unusual valid orders triggered a statistical flag. Six other valid orders also triggered an alert. This distinction matters to an operator who might otherwise interpret a high recall figure as a reason to reject every flagged order.

|Screen|Seconds|Rows/s|Peak MiB|Accuracy|Unusual valid rows flagged|
|---|---:|---:|---:|---:|---:|
|Rules|0.0042|476190|84.66|98.0%|0|
|Statistics|0.0018|1111111|84.74|93.7%|40|
|Hybrid|0.0054|370370|84.87|97.7%|40|

*Table 2. Single warm calls after construction and profiling of the input frame. A sub-10 ms trial cannot establish a reliable speed ranking.*

### 3.2 What the split actually did

The exported rule split contained 120 quarantined and 1,880 retained records. All 120 rejected records were labelled errors. Of the retained records, 40 were errors. The observed split accuracy was 98.0%. Moving every hybrid alert to quarantine would reduce correct classifications to 1,954 of 2,000, despite recovering every injected error. This comparison assigns equal cost to both kinds of mistake. A reviewer may reasonably choose a different cost model.

---

## 4. Computational observations

A separate generator produced three-column CSVs with approximately 512 bytes per row and repetitive text padding. Each file had one repeated key at its end. All seven trials detected that repeat. One fresh Python process per size used the local S3 adapter and delivered actual main and chunk queue envelopes serially. The timing sum excludes generation, upload, approval and user interaction.

|Bytes|Rows|Upload s|Workers s|Rows/s|Main MiB|Chunk MiB|
|---:|---:|---:|---:|---:|---:|---:|
|1,000,000|1,953|0.0397|1.205|1621|96.38|—|
|9,999,999|19,531|0.0471|1.766|11057|110.15|—|
|10,000,000|19,531|0.0571|1.727|11309.9|110.27|—|
|10,000,001|19,531|0.0736|1.977|9881.1|190.37|174.53|
|50,000,000|97,656|0.2173|5.609|17412.1|431.04|306.85|
|100,000,000|195,312|0.4594|9.837|19855.4|596.46|403.28|
|200,000,000|390,624|0.8389|19.589|19941.1|644.96|370.12|

*Table 3. Exact bytes, record counts, seconds, rows per second and peak sampled resident memory in MiB. A dash indicates the small-file path.*

The first byte above 10,000,000 switches the upload and processing path. That file still fits one logical row chunk. At 200,000,000 bytes the input needs eight chunks. The coordinator verifies ordered parts and evaluates exact global rules in memory. This protects against independently passing a repeated ID on opposite sides of a chunk boundary.

### 4.1 Resource interpretation

The host ran Windows 11 x64, Python 3.12.16, pandas 3.1.0, NumPy 2.5.4 and PyArrow 24.0.0 with 30.9 GiB RAM. A sampling thread observed process RSS every 10 ms and at completion. Cache reuse within a process and short peaks between samples limit attribution. The largest observed coordinator and processor values were 644.96 and 403.28 MiB respectively. These observations justify a supervised trial of the proposed memory settings on similar files. They cannot establish the maximum input shape or predict Lambda latency.

---

## 5. Discussion

The combined method improved recall at the cost of precision. This result follows partly from the fixture design. A repeated identifier is an exact structural violation, while an amount of 185 is deliberately inside the permitted interval and far from the generated mean. The labels are independent of detector outputs, but the constructed examples favour complementary methods. There is no external test set, no random sample of customer data and no evidence here of statistical significance.

For historical monitoring the implementation fixes bin edges from the previous successful distribution, adds half a count to every bin and compares proportions using population stability index. The alert threshold of 0.2 is a project choice. The present experiment does not measure drift sensitivity or specificity. Follow-up work should vary baseline size, seasonality, category turnover and error prevalence.

### 6. Conclusion and reproducibility

A useful review policy should consider the cost of rejecting a valid order alongside the cost of missing an error. The application exposes both sets of evidence. To reproduce the measurements, follow BENCHMARK_REPORT.md in a disposable extraction. The raw file preserves labelled indices, per-method counts and timing by queue event. Repeat with independent seeds and representative widths before generalizing.

### References and materials

- NIST/SEMATECH, [Detection of Outliers](https://www.itl.nist.gov/div898/handbook/eda/section3/eda35h.htm) and [What are outliers in the data?](https://www.itl.nist.gov/div898/handbook/prc/section1/prc16.htm).
- AWS, [Lambda packaging with Python](https://docs.aws.amazon.com/lambda/latest/dg/python-package.html) and [deployment quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html).
- AWS SDK for pandas, [managed layers by region](https://aws-sdk-pandas.readthedocs.io/en/stable/layers.html).
- AWS, [SQS event sources](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html) and [S3 conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html).
- DataGuard AI, local evidence dated 16 December 2026. See research/measure.py, research/results.json and validation/clean-test.txt in the accompanying repository.

**Disclosure** · The project uses synthetic data and AI-assisted implementation and drafting. This manuscript has no peer-review or publication claim.
