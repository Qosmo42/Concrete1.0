# NRI INSTITUTE OF TECHNOLOGY (AUTONOMOUS)

Approved by AICTE, New Delhi; Permanently Affiliated to JNTUK, Kakinada  
Accredited by NAAC with "A" Grade, Accredited by NBA (CSE, ECE, EEE, IT & MECH)  
An ISO 9001:2015 Certified Institution  
Pothavarappadu (V), Agiripalli (M), Eluru District, A.P., Pin: 521 212  
**Department of Information Technology | Circular/IT/Project-01 | Circular date: 19-12-2026 | Review-1: 24-12-2026**

## Project Review-1 Submission

### DataGuard AI: A Serverless, S3-Only Data Quality Monitoring, Cleaning, and Anomaly Detection Platform

### 1. Major Project Title & Team / Guide Details

| Item | Details |
| --- | --- |
| Year / Branch | IV Year B.Tech — IT |
| Section / Batch | [SECTION] / [BATCH NO.] |
| Project Guide | [GUIDE NAME], [DESIGNATION], Department of Information Technology |

| No. | Student Name | Roll No. |
| --- | --- | --- |
| 1 | [STUDENT NAME 1] | [ROLL NO. 1] |
| 2 | [STUDENT NAME 2] | [ROLL NO. 2] |
| 3 | [STUDENT NAME 3] | [ROLL NO. 3] |
| 4 | [STUDENT NAME 4] | [ROLL NO. 4] |

### 2. Abstract

DataGuard AI is a serverless prototype for reviewing tabular data quality without maintaining an application database server. Its AWS design targets ap-south-1 (Mumbai), uses private S3 for application persistence, four Python ZIP Lambda functions with SQS, CloudFormation, GitHub Actions OIDC, and SES for email. It discovers and versions schemas, offers 25 rule types and a read-only Rule Preview (at most 1 MB and 10,000 rows), and detects potential anomalies using IQR, Z-score, Modified Z-score/MAD, and historical PSI. Rule failures determine clean and quarantine CSV exports; anomaly signals remain review evidence. The interface provides a quality score, comparison of completed runs, and configurable per-dataset score/quarantine thresholds. Local evidence is limited: in one synthetic 2,000-row experiment, rules found 120 of 160 labelled errors with no false positives; the combined screen found all 160 and flagged 46 valid rows (F1 0.857 versus 0.874). The hybrid flags do not automatically define quarantine. A separate local 200,000,000-byte CSV trial (390,624 rows) took 19.589 seconds of serial worker time. These are local observations, not AWS measurements or general performance guarantees.

### 3. Base Paper Details & Summary

| Field | Verified information |
| --- | --- |
| Title | Automating Large-Scale Data Quality Verification |
| Authors | Sebastian Schelter, Dustin Lange, Philipp Schmidt, Meltem Celikel, Felix Biessmann, and Andreas Grafberger |
| Venue / journal | Proceedings of the VLDB Endowment (PVLDB), Vol. 11, No. 12, pp. 1781–1794 |
| Year | 2018 |
| DOI / URL | https://doi.org/10.14778/3229863.3229867 (PDF: https://www.vldb.org/pvldb/vol11/p1781-schelter.pdf) |
| Problem addressed | Manual, error-prone verification of data quality across large processing pipelines where missing or incorrect records compromise downstream decisions. |
| Method / core idea | Declarative constraint verification over dataset metrics (size, uniqueness, distinctness, data types, value ranges, predicate compliance, min, max, mean, standard deviation, histogram, entropy). / Incremental state-plus-delta metric computation S(t) = f(ΔD(t), S(t-1)) with structured pass/fail reporting. |
| Strengths / limitations | Automates repeatable constraint checks, exposes which constraint failed and the value causing failure, and avoids full recomputation via incremental metric updates on append-only data. / Focuses on verification metrics and batch/incremental computation rather than providing a browser-based zero-database serverless app, interactive draft Rule Preview without saving, row-level clean/quarantined CSV splitting with failure reasons, or per-dataset SES threshold alerting. |
| Relevance to DataGuard AI | Directly inspires DataGuard AI's declarative rule-check design, summary metrics, pass/fail reporting, and dataset-level validation workflow while extending it into a self-contained S3-only AWS serverless web platform. |

The citation and summaries above follow the verified source information supplied for this submission.

### 4. Literature Survey

| Paper / verified citation | Method / tool | Strengths | Limitations / gap |
| --- | --- | --- | --- |
| Data Validation for Machine Learning<br><br>Eric Breck, Neoklis Polyzotis, Sudip Roy, Steven Whang, and Martin Zinkevich, 2019; Proceedings of Machine Learning and Systems (MLSys 2019), Vol. 1; DOI/URL: https://proceedings.mlsys.org/paper_files/paper/2019/hash/928f1160e52192e3e0017fb63ab65391-Abstract.html | Automated data validation system deployed in production ML pipelines to catch data errors early and support data-centric workflows. | Demonstrates tangible production benefits—early error detection, improved downstream model quality, and reduced debugging effort. | Built around ML production pipelines rather than lightweight standalone tabular uploads with S3-only persistence, draft Rule Preview, and SES threshold alerts. |
| Profiling Relational Data: A Survey<br><br>Ziawasch Abedjan, Lukasz Golab, and Felix Naumann, 2015; The VLDB Journal, Vol. 24, pp. 557–581; DOI/URL: https://doi.org/10.1007/s00778-015-0389-y | Survey and taxonomy of relational data profiling tasks: single-column statistics (nulls, distinct counts, types, patterns), multi-column analysis, and dependency detection. | Comprehensive foundation for automated metadata extraction and highlights input, scalability, and interpretability challenges. | Survey centered on relational tables; does not provide a multi-format object-store pipeline (CSV/JSON/JSONL/Parquet/XLSX), clean/quarantine outputs, or run-alerting workflow. |
| Methodologies for Data Quality Assessment and Improvement<br><br>Carlo Batini, Cinzia Cappiello, Chiara Francalanci, and Andrea Maurino, 2009; ACM Computing Surveys, Vol. 41, No. 3, pp. 1–52; DOI/URL: https://doi.org/10.1145/1541880.1541883 | Comparative survey of data quality assessment/improvement methodologies, quality dimensions (e.g., completeness, accuracy), and weighted scoring (e.g., Simple Additive Weighting scaling metrics to [0, 1]). | Establishes structured, stakeholder-oriented dimension definitions and weighted score aggregation principles. | Conceptual/methodological survey rather than an executable cloud tool with schema versioning, rule preview, or automated alerting. |
| How to Detect and Handle Outliers<br><br>Boris Iglewicz and David C. Hoaglin, 1993; ASQC Quality Press (Basic References in Quality Control, Vol. 16, 87 pp.), ISBN 978-0-87389-260-5; DOI/URL: https://books.google.com/books/about/Volume_16_How_to_Detect_and_Handle_Outli.html?id=FuuiEAAAQBAJ | Statistical reference covering outlier labeling, accommodation, and identification procedures including boxplot rules. | Rigorous classical foundation for univariate statistical outlier screening without heavy ML dependencies. | Theory/statistical handbook only; does not address pipeline automation, multi-rule validation, file chunking, or cloud notifications. |
| Measuring Data Drift with the Unstable Population Indicator<br><br>Marcel R. Haas and Lisette Sibbald, 2024; Data Science (IOS Press), Vol. 7, No. 1, pp. 1–12; DOI/URL: https://doi.org/10.3233/DS-240059 | Evaluates discretized KL/Jeffrey's divergence and compares against Population Stability Index (PSI) for quantifying data drift, introducing the Unstable Population Indicator (UPI). | Empirically highlights PSI binning flaws (empty bins on continuous data) and advises against blind universal drift cut-offs. | Focuses purely on statistical divergence measurement; justifies treating PSI flags as 'potential anomalies' rather than confirmed data errors. |
| Lambada: Interactive Data Analytics on Cold Data Using Serverless Cloud Infrastructure<br><br>Ingo Müller, Renato Marroquín, and Gustavo Alonso, 2020; Proceedings of the 2020 ACM SIGMOD International Conference on Management of Data (SIGMOD '20), Portland, OR, USA, 16 pp.; DOI/URL: https://doi.org/10.1145/3318464.3389758 | Serverless cloud data processing framework using AWS Lambda, Amazon S3 (large data), Amazon SQS (short messages), and Amazon DynamoDB (small metadata/state). | Demonstrates cost- and latency-effective elasticity of FaaS over cold object-store data with scan and exchange operators. | Still relies on DynamoDB for small state/metadata and focuses on ad-hoc analytical queries rather than data quality validation, schema review, or alert-driven quarantine exports. |

### Survey synthesis

The literature provides complementary foundations rather than one end-to-end predecessor. The base paper (BP) contributes declarative constraints over dataset metrics, incremental state-plus-delta computation, and structured pass/fail reporting. Breck et al. (P1) describe production ML data validation and early error detection; Abedjan et al. (P2) organize relational profiling from column statistics through dependency detection; Batini et al. (P3) provide data-quality dimensions and weighted aggregation principles. Iglewicz and Hoaglin (P4) ground classical univariate outlier procedures, while Haas and Sibbald (P5) evaluate PSI and divergence limitations, cautioning against universal drift cut-offs. Müller et al. (P6) demonstrate elastic S3/SQS serverless processing while retaining DynamoDB for small metadata/state. Together, these sources motivate explicit constraints, profiling, quality scoring, statistical review, careful drift interpretation, and serverless object-store execution; they do not individually establish DataGuard AI's integrated workflow.

### 5. Research Gap & Problem Statement

These sources address complementary parts of data quality and execution: BP focuses on constraint metrics and incremental verification; P1 on ML pipeline validation; P2 on relational profiling; P3 on quality dimensions and weighted assessment; P4 on statistical outlier handling; P5 on drift measures and PSI limitations; and P6 on serverless analytics over S3/SQS with DynamoDB metadata. As described in the supplied records, they do not present a single browser-based, S3-only quality application that combines multi-format uploads, schema/version review, draft Rule Preview without saving, row-level clean and quarantined CSVs with failure reasons, run comparison, and per-dataset SES threshold alerts. This is the implementation gap DataGuard AI addresses; it is a synthesis of the specified source scopes, not a claim that every possible feature of each publication was exhaustively evaluated. The cloud design targets four Python ZIP Lambdas, SQS, CloudFormation and GitHub Actions OIDC in ap-south-1.

The implementation includes 25 rule types; a read-only draft preview is capped at 1 MB and 10,000 rows. Potential anomalies use IQR, Z-score, Modified Z-score/MAD and PSI against stored historical bins. Rule violations determine clean and quarantine CSV exports; statistical findings remain review evidence. Dataset alert settings include `quality_score_below` and `quarantined_percentage_above`, are snapshotted into run manifests, and produce `threshold_alerts` in final reports. For alert-only runs, `NO_ALERT` records that configured thresholds did not match.

Local results are limited to the evidence already recorded in the project research: one synthetic 2,000-row experiment and seven local CSV-size trials. The 200,000,000-byte trial contained 390,624 rows and took 19.589 seconds of serial local worker time. These observations are not cloud benchmarks and are not generalized beyond the tested fixture.

### 6. References

#### Base paper and literature survey — verified references

1. [1] Sebastian Schelter, Dustin Lange, Philipp Schmidt, Meltem Celikel, Felix Biessmann, and Andreas Grafberger, “Automating Large-Scale Data Quality Verification,” Proceedings of the VLDB Endowment (PVLDB), Vol. 11, No. 12, pp. 1781–1794, 2018. DOI/URL: https://doi.org/10.14778/3229863.3229867 (PDF: https://www.vldb.org/pvldb/vol11/p1781-schelter.pdf).

2. [2] Eric Breck, Neoklis Polyzotis, Sudip Roy, Steven Whang, and Martin Zinkevich, “Data Validation for Machine Learning,” Proceedings of Machine Learning and Systems (MLSys 2019), Vol. 1, 2019. DOI/URL: https://proceedings.mlsys.org/paper_files/paper/2019/hash/928f1160e52192e3e0017fb63ab65391-Abstract.html.
3. [3] Ziawasch Abedjan, Lukasz Golab, and Felix Naumann, “Profiling Relational Data: A Survey,” The VLDB Journal, Vol. 24, pp. 557–581, 2015. DOI/URL: https://doi.org/10.1007/s00778-015-0389-y.
4. [4] Carlo Batini, Cinzia Cappiello, Chiara Francalanci, and Andrea Maurino, “Methodologies for Data Quality Assessment and Improvement,” ACM Computing Surveys, Vol. 41, No. 3, pp. 1–52, 2009. DOI/URL: https://doi.org/10.1145/1541880.1541883.
5. [5] Boris Iglewicz and David C. Hoaglin, “How to Detect and Handle Outliers,” ASQC Quality Press (Basic References in Quality Control, Vol. 16, 87 pp.), ISBN 978-0-87389-260-5, 1993. DOI/URL: https://books.google.com/books/about/Volume_16_How_to_Detect_and_Handle_Outli.html?id=FuuiEAAAQBAJ.
6. [6] Marcel R. Haas and Lisette Sibbald, “Measuring Data Drift with the Unstable Population Indicator,” Data Science (IOS Press), Vol. 7, No. 1, pp. 1–12, 2024. DOI/URL: https://doi.org/10.3233/DS-240059.
7. [7] Ingo Müller, Renato Marroquín, and Gustavo Alonso, “Lambada: Interactive Data Analytics on Cold Data Using Serverless Cloud Infrastructure,” Proceedings of the 2020 ACM SIGMOD International Conference on Management of Data (SIGMOD '20), Portland, OR, USA, 16 pp., 2020. DOI/URL: https://doi.org/10.1145/3318464.3389758.

#### Supporting Technical References

- NIST/SEMATECH, "Detection of Outliers," https://www.itl.nist.gov/div898/handbook/eda/section3/eda35h.htm
- NIST/SEMATECH, "What are outliers in the data?," https://www.itl.nist.gov/div898/handbook/prc/section1/prc16.htm
- AWS, "Lambda packaging with Python," https://docs.aws.amazon.com/lambda/latest/dg/python-package.html
- AWS, "Lambda deployment quotas," https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html
- AWS SDK for pandas, managed layers by region, https://aws-sdk-pandas.readthedocs.io/en/stable/layers.html
- AWS, "SQS event sources," https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html
- AWS, "S3 conditional writes," https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html

<div class="page-break"></div>

## Guide Approval & Sign-Off

Review-1 presentation and submission are placed for academic review. Names and dates below are to be completed at the time of signing.

| Role | Name | Signature | Date |
| --- | --- | --- | --- |
| Student 1 | [STUDENT NAME 1] | ________________ | ____________ |
| Student 2 | [STUDENT NAME 2] | ________________ | ____________ |
| Student 3 | [STUDENT NAME 3] | ________________ | ____________ |
| Student 4 | [STUDENT NAME 4] | ________________ | ____________ |
| Project Guide | [GUIDE NAME] | ________________ | ____________ |
| Project Coordinator-1 | [COORDINATOR NAME] | ________________ | ____________ |
| Project Coordinator-2 | [COORDINATOR NAME] | ________________ | ____________ |
| Head of the Department — IT | [HOD NAME] | ________________ | ____________ |

Review-1 submission date: **24-12-2026**
