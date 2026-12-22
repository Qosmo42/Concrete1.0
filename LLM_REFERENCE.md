# IBD OPPE 2 LLM Reference Documentation

## Student Details
- **Student Name:** Lokesh Tiwari
- **Roll Number:** 22f3002229

## LLM Usage Details

### 1. Architecture Planning & Dataproc Configuration
- **LLM Tool Used:** Google Gemini (via OpenCode)
- **Prompt Used:** `"plan @oppe_2_problem_statement.md"`, `"can we add jars during cluster creation?"`, `"why do we need these jars to uploaded to gcs? can't we have them auto setup during cluster creation?"`, `"check if external ip allowed and if yes than use option 2"`
- **Purpose of Usage:** Designing the GCP streaming architecture (GCS, Dataproc cluster, standalone Kafka Compute Engine VM), verifying GCP Cloud NAT and external IP organization policy, and configuring `spark:spark.jars.packages` in `cluster-config.yaml` so Spark Kafka connector JARs load automatically on Dataproc.
- **Reference:** Google. (2026). *Gemini* [Large language model]. https://gemini.google.com/

### 2. Pipeline Implementation (Batch Producer, Streaming Consumer, Kafka VM & Automation)
- **LLM Tool Used:** Google Gemini (via OpenCode)
- **Prompt Used:** `"downloaded the csv this folder, proceed. also keep the code as concise as possible."`
- **Purpose of Usage:** Implementing concise, production-ready code for:
  - `scripts/batch_producer.py` (GCS CSV ingestion in `PERMISSIVE` mode, corrupt/invalid row filtering, hourly timestamp truncation, per-city missing-hour forward-fill, and chronological chunked Kafka publishing)
  - `scripts/streaming_consumer.py` (Kafka streaming ingestion, JSON parsing, 8-hour sliding window with 1-hour slide and 1-hour watermark, V1/V2 aggregation, and `foreachBatch` 50-city ranking with V2 tie-breaking)
  - `infra/kafka-startup.sh` (automated Apache Kafka 3.9.0 KRaft setup on a dedicated Compute Engine VM)
  - `Makefile` and `.env` (resource provisioning, upload, live execution, reset, and teardown targets)
- **Reference:** Google. (2026). *Gemini* [Large language model]. https://gemini.google.com/

### 3. Troubleshooting GCP CPU Quota & Concurrent YARN Resource Allocation
- **LLM Tool Used:** Google Gemini (via OpenCode)
- **Prompt Used:** `"ERROR: (gcloud.dataproc.clusters.import) ... Quota 'CPUS_ALL_REGIONS' exceeded. Limit: 12.0 globally.."`, `"i got quota increae to 24, can pt 3 is still a cocern"`, `"fix"`
- **Purpose of Usage:** Diagnosing the GCP global vCPU quota failure across the Kafka VM and Dataproc nodes, and preventing YARN resource starvation between the long-running Structured Streaming consumer and the batch producer by configuring `spark.dynamicAllocation.enabled=false`, `spark.executor.instances=1`, `spark.executor.cores=2`, and `spark.sql.shuffle.partitions=8` on `run-consumer`.
- **Reference:** Google. (2026). *Gemini* [Large language model]. https://gemini.google.com/

### 4. Understanding Dataflow, Windowing, Chunking & Kafka Operations
- **LLM Tool Used:** Google Gemini (via OpenCode)
- **Prompt Used:** `"please help me undertansd this project pipeline and dataflow"`, `"can u elaborate 5 Sequential Kafka Publishing, in little more detai, i do not understood the chunking part"`, `"can help explan all 3 pt in stage 3"`, `"why 250 records?"`, `"does it produces same rankings for each and all 8 hrs windows possible irrespective of the max-offset?"`, `"why can't i see kafka logs in the cloud logging"`, `"explain kafka-tail cmd"`
- **Purpose of Usage:** Conceptual understanding of chronological chunked Kafka publishing, `maxOffsetsPerTrigger`, Spark event-time sliding windows, watermarks in `append` mode, `foreachBatch` ranking, GCP Compute Engine vs. Dataproc logging, and Kafka console consumer inspection.
- **Reference:** Google. (2026). *Gemini* [Large language model]. https://gemini.google.com/

### 5. Live Video Demonstration Script Preparation
- **LLM Tool Used:** Google Gemini (via OpenCode)
- **Prompt Used:** `"can u draft me script for video demo, in 'show and tell' manner. complete req are in /mnt/d/req.md"`, `"what to speak when showing commands to run consumer and producer"`
- **Purpose of Usage:** Structuring a live show-and-tell walkthrough and checklist covering all evaluation rubric requirements (separate infrastructure proof, intermediate stage outputs, 3+ consecutive streaming windows, and spoken explanations).
- **Reference:** Google. (2026). *Gemini* [Large language model]. https://gemini.google.com/
