"""SQS consumer used by all three experiment modes.

MODE=naive    -> any poison message in the batch makes the whole invocation raise.
MODE=partial  -> returns {"batchItemFailures": [...]} so only the poison messages retry.

The same code runs as "misconfigured": MODE=partial, but the event source mapping
does NOT set FunctionResponseTypes=["ReportBatchItemFailures"], so Lambda ignores
the returned list and treats the batch as a success.
"""
import json
import os
import time

MODE = os.environ.get("MODE", "naive")
WORK_MS = int(os.environ.get("WORK_MS", "50"))


def log(**fields):
    print(json.dumps(fields))


def handler(event, context):
    records = event["Records"]
    failures = []

    for r in records:
        body = json.loads(r["body"])
        receive_count = int(r["attributes"]["ApproximateReceiveCount"])

        if body.get("poison"):
            log(evt="FAIL", id=body["id"], rc=receive_count)
            failures.append({"itemIdentifier": r["messageId"]})
            continue

        time.sleep(WORK_MS / 1000)  # simulated real work for a good message
        log(evt="OK", id=body["id"], rc=receive_count)

    log(evt="BATCH", size=len(records), failed=len(failures), mode=MODE)

    if failures and MODE == "naive":
        raise RuntimeError(f"{len(failures)} poison message(s) in batch of {len(records)}")

    return {"batchItemFailures": failures}
