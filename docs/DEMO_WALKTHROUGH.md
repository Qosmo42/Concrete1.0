# Six-minute demonstration

Use the setup in [START_HERE](../START_HERE.md). Keep the sample folder open beside the browser.

## 1 · Sign in and create a catalog entry
Register, log out and sign in again. Select **New dataset** and enter Sales ledger. Repeat with a different case and extra spaces. Show the duplicate error and cancel. Another user has a different catalog.

## 2 · Establish the schema
Select **Upload** and pick `backend/sample_data/sales_with_anomalies.csv`. Choose **Upload and profile**. Explain that the API sees metadata and the bytes travel to object storage. Examine the columns, then choose **Approve schema**.

## 3 · Set the contract
Select **Custom rule**, choose `unique` and `id` for Column 1, then **Add rule**. Add the `email_format` suggestion for email. Create a `numeric_range` rule on amount with min 0 and max 500. Keep failure thresholds at zero. Use only those three rules. **Save rules** and **Run validation**.

![Rule builder in Chrome](../validation/builder.png)

Before saving, choose **Preview draft** to see how unsaved rules behave on the profiled source. Preview requires the approved schema and accepts at most 1 MB and 10,000 rows. It is read-only; it does not create a run or send email.

## 4 · Explain the outcome
Wait for the results page. Read the score and the failed checks. Download clean, quarantine, certificate and report. Count records using a CSV reader. The two files contain 116 and 4 rows respectively, excluding headers. Read the reasons column and a Potential Anomaly. A large payment may be valid. The HTML certificate describes this run and gives no guarantee of correctness.

## 5 · Compare versions
Choose **Dataset history → Upload another file**. Use sales_later.csv. Point out the added channel field. Review, approve and validate again. In Dataset History, select two completed runs and compare their summary changes, rule-result changes, column profiles, schema transitions and null-rate changes. The view uses existing run and report data. Try orders_sample.jsonl, customers_sample.json, orders.parquet and orders.xlsx with their defaults. The automated Chrome journey also generates a temporary multipart file with a duplicate across the 50,000-row boundary.

![Schema change in Chrome](../validation/drift.png)

## 6 · Verify the local mail experience
Open **Settings**. Point out simulation mode. Select **Send Verification Email**, refresh and **Send Test Alert**. Show SIMULATED. In Dataset History, configure a score-below or quarantined-percentage-above threshold; values accept 0–100 and blank disables a threshold. A match appears in the run report and can send an alert. With an alert configured but no match, an alert-only run records `NO_ALERT`; opted-in summary email remains separate. Look in .data/objects/app/metadata/users under your local ID for the outbox preview. Enable user and dataset notifications before another validation to demonstrate summaries. Log out and revisit a protected URL.

![Local simulation only](../validation/ses.png)
