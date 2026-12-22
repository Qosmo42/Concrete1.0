#!/usr/bin/env python3
"""The Poison Batch Tax: an end-to-end SQS -> Lambda experiment.

One command: deploys 3 identical consumers that differ only in failure handling,
sends the same messages (with a few poison ones) to each, waits for the queues
to drain, reads the exact numbers from CloudWatch Logs + the DLQs, writes a
report, and tears everything down.

    python run.py                      # defaults: 1000 msgs, 1% poison
    python run.py --messages 5000 --poison-pct 2
    python run.py --keep               # leave resources up to inspect
    python run.py --cleanup results/<run-dir>   # delete a kept/crashed run
"""
import argparse
import io
import json
import math
import random
import re
import sys
import time
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import boto3
from botocore.exceptions import ClientError

ROOT = Path(__file__).resolve().parent

# us-east-1 on-demand prices (arm64). Change if you run elsewhere.
PRICE_GB_SECOND = 0.0000133334
PRICE_PER_REQUEST = 0.20 / 1_000_000

MODES = {
    "naive": {
        "code_mode": "naive",
        "report_failures": False,
        "label": "Naive (raise -> whole batch retries)",
    },
    "partial": {
        "code_mode": "partial",
        "report_failures": True,
        "label": "Partial batch response",
    },
    "misconfigured": {
        "code_mode": "partial",
        "report_failures": False,
        "label": "Returns batchItemFailures, ESM flag missing",
    },
}

REPORT_RE = re.compile(
    r"Duration: (?P<dur>[\d.]+) ms\s+Billed Duration: (?P<billed>\d+) ms\s+"
    r"Memory Size: (?P<mem>\d+) MB\s+Max Memory Used: (?P<maxmem>\d+) MB"
    r"(?:\s+Init Duration: (?P<init>[\d.]+) ms)?"
)


def say(msg):
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}", flush=True)


# --------------------------------------------------------------------------- state

class Run:
    def __init__(self, out_dir: Path, state: dict):
        self.out_dir = out_dir
        self.state = state

    def save(self):
        (self.out_dir / "state.json").write_text(json.dumps(self.state, indent=2))


# --------------------------------------------------------------------------- deploy

def build_zip() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.write(ROOT / "lambda" / "handler.py", "handler.py")
    return buf.getvalue()


def retry_iam(fn, what, attempts=25, delay=3):
    """New IAM roles take a few seconds to become usable by Lambda."""
    for i in range(attempts):
        try:
            return fn()
        except ClientError as e:
            code = e.response["Error"]["Code"]
            if code == "InvalidParameterValueException" and i < attempts - 1:
                time.sleep(delay)
                continue
            raise RuntimeError(f"{what} failed: {e}") from e


def deploy(sess, run: Run, args):
    iam, sqs, lam, logs = (sess.client(s) for s in ("iam", "sqs", "lambda", "logs"))
    st = run.state
    prefix = st["prefix"]
    tags = {"project": "poison-batch-tax", "run": prefix}

    say(f"Creating IAM role {prefix}-role")
    role = iam.create_role(
        RoleName=f"{prefix}-role",
        AssumeRolePolicyDocument=json.dumps({
            "Version": "2012-10-17",
            "Statement": [{"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"},
                           "Action": "sts:AssumeRole"}],
        }),
        Tags=[{"Key": k, "Value": v} for k, v in tags.items()],
    )["Role"]
    st["role"] = role["RoleName"]
    run.save()
    iam.attach_role_policy(
        RoleName=role["RoleName"],
        PolicyArn="arn:aws:iam::aws:policy/service-role/AWSLambdaSQSQueueExecutionRole",
    )

    code = build_zip()
    for mode in args.modes:
        cfg = MODES[mode]
        m = st["modes"].setdefault(mode, {})
        name = f"{prefix}-{mode}"

        say(f"[{mode}] queues")
        m["dlq_url"] = sqs.create_queue(QueueName=f"{name}-dlq", Attributes={"MessageRetentionPeriod": "3600"},
                                        tags=tags)["QueueUrl"]
        run.save()
        dlq_arn = sqs.get_queue_attributes(QueueUrl=m["dlq_url"], AttributeNames=["QueueArn"])["Attributes"]["QueueArn"]
        m["queue_url"] = sqs.create_queue(QueueName=name, tags=tags, Attributes={
            "VisibilityTimeout": str(args.visibility),
            "MessageRetentionPeriod": "3600",
            "RedrivePolicy": json.dumps({"deadLetterTargetArn": dlq_arn, "maxReceiveCount": str(args.max_receive)}),
        })["QueueUrl"]
        run.save()
        m["queue_arn"] = sqs.get_queue_attributes(QueueUrl=m["queue_url"], AttributeNames=["QueueArn"])["Attributes"]["QueueArn"]

        m["log_group"] = f"/aws/lambda/{name}"
        logs.create_log_group(logGroupName=m["log_group"])
        run.save()
        logs.put_retention_policy(logGroupName=m["log_group"], retentionInDays=1)

        say(f"[{mode}] function")
        retry_iam(lambda: lam.create_function(
            FunctionName=name, Runtime="python3.12", Role=role["Arn"], Handler="handler.handler",
            Code={"ZipFile": code}, Architectures=["arm64"], MemorySize=args.memory, Timeout=args.timeout,
            Environment={"Variables": {"MODE": cfg["code_mode"], "WORK_MS": str(args.work_ms)}}, Tags=tags,
        ), f"create_function {name}")
        m["function"] = name
        run.save()

    for mode in args.modes:
        lam.get_waiter("function_active_v2").wait(FunctionName=st["modes"][mode]["function"])

    for mode in args.modes:
        m = st["modes"][mode]
        kw = dict(EventSourceArn=m["queue_arn"], FunctionName=m["function"], BatchSize=args.batch_size,
                  MaximumBatchingWindowInSeconds=0, ScalingConfig={"MaximumConcurrency": args.concurrency},
                  Enabled=True)
        if MODES[mode]["report_failures"]:
            kw["FunctionResponseTypes"] = ["ReportBatchItemFailures"]
        say(f"[{mode}] event source mapping (ReportBatchItemFailures={MODES[mode]['report_failures']})")
        m["esm_uuid"] = retry_iam(lambda: lam.create_event_source_mapping(**kw), f"ESM {mode}")["UUID"]
        run.save()

    say("Waiting for event source mappings to become Enabled (usually ~30-60s)")
    deadline = time.time() + 300
    for mode in args.modes:
        while True:
            s = lam.get_event_source_mapping(UUID=st["modes"][mode]["esm_uuid"])["State"]
            if s == "Enabled":
                break
            if time.time() > deadline:
                raise RuntimeError(f"ESM for {mode} stuck in state {s}")
            time.sleep(5)


# --------------------------------------------------------------------------- traffic

def send_messages(sess, run: Run, args):
    sqs = sess.client("sqs")
    rng = random.Random(args.seed)
    k = max(1, round(args.messages * args.poison_pct / 100)) if args.poison_pct > 0 else 0
    poison = set(rng.sample(range(args.messages), k))
    run.state["poison_ids"] = sorted(poison)
    run.save()
    msgs = [{"id": i, "poison": i in poison} for i in range(args.messages)]

    for mode in args.modes:
        url = run.state["modes"][mode]["queue_url"]
        for i in range(0, len(msgs), 10):
            entries = [{"Id": str(m["id"]), "MessageBody": json.dumps(m)} for m in msgs[i:i + 10]]
            resp = sqs.send_message_batch(QueueUrl=url, Entries=entries)
            if resp.get("Failed"):
                raise RuntimeError(f"send failed: {resp['Failed']}")
        run.state["modes"][mode]["sent_at"] = time.time()
        say(f"[{mode}] sent {len(msgs)} messages ({k} poison)")
    run.state["sent_at"] = time.time()
    run.save()


def queue_depth(sqs, url):
    a = sqs.get_queue_attributes(QueueUrl=url, AttributeNames=[
        "ApproximateNumberOfMessages", "ApproximateNumberOfMessagesNotVisible", "ApproximateNumberOfMessagesDelayed",
    ])["Attributes"]
    return sum(int(v) for v in a.values())


def wait_for_drain(sess, run: Run, args):
    sqs = sess.client("sqs")
    start, stable = time.time(), 0
    while True:
        depths = {m: queue_depth(sqs, run.state["modes"][m]["queue_url"]) for m in args.modes}
        now = time.time()
        for m, d in depths.items():
            if d > 0:  # last time this queue still had work; ~10 s resolution
                run.state["modes"][m]["drained_s"] = round(now - run.state["modes"][m]["sent_at"])
        say("in flight: " + "  ".join(f"{m}={d}" for m, d in depths.items()))
        stable = stable + 1 if all(d == 0 for d in depths.values()) else 0
        if stable >= 3:  # SQS counters are approximate; require 3 quiet polls
            break
        if time.time() - start > args.max_wait:
            say("WARNING: max wait reached, measuring anyway")
            break
        time.sleep(10)
    run.state["drained_after_s"] = round(time.time() - run.state["sent_at"], 1)
    run.save()


# --------------------------------------------------------------------------- measure

def read_logs(logs, group, since_ms):
    events, token = [], None
    while True:
        kw = dict(logGroupName=group, startTime=since_ms)
        if token:
            kw["nextToken"] = token
        try:
            resp = logs.filter_log_events(**kw)
        except ClientError as e:
            if e.response["Error"]["Code"] == "ResourceNotFoundException":
                return []
            raise
        events += resp["events"]
        token = resp.get("nextToken")
        if not token:
            return events


def parse_logs(events):
    ok_ids, fail_events, batches, reports = [], 0, [], []
    for e in events:
        line = e["message"].strip()
        if line.startswith("{"):
            try:
                d = json.loads(line)
            except ValueError:
                continue
            if d.get("evt") == "OK":
                ok_ids.append(d["id"])
            elif d.get("evt") == "FAIL":
                fail_events += 1
            elif d.get("evt") == "BATCH":
                batches.append(d)
        elif line.startswith("REPORT"):
            mt = REPORT_RE.search(line)
            if mt:
                reports.append(mt.groupdict())
    return ok_ids, fail_events, batches, reports


def drain_dlq(sqs, url):
    good, poison, empty = 0, 0, 0
    while empty < 2:
        msgs = sqs.receive_message(QueueUrl=url, MaxNumberOfMessages=10, WaitTimeSeconds=2,
                                   VisibilityTimeout=600).get("Messages", [])
        if not msgs:
            empty += 1
            continue
        for m in msgs:
            if json.loads(m["Body"]).get("poison"):
                poison += 1
            else:
                good += 1
    return good, poison


def measure(sess, run: Run, args):
    logs, sqs = sess.client("logs"), sess.client("sqs")
    since = int((run.state["sent_at"] - 120) * 1000)
    n_poison = len(run.state["poison_ids"])
    n_good = args.messages - n_poison

    say("Waiting for CloudWatch Logs to settle")
    time.sleep(20)
    prev = None
    for _ in range(12):
        counts = {m: sum(1 for e in read_logs(logs, run.state["modes"][m]["log_group"], since)
                         if e["message"].startswith("REPORT")) for m in args.modes}
        if counts == prev:
            break
        prev = counts
        time.sleep(15)

    results = {}
    init_included_votes = []
    for mode in args.modes:
        m = run.state["modes"][mode]
        events = read_logs(logs, m["log_group"], since)
        ok_ids, fail_events, batches, reports = parse_logs(events)

        billed_ms = 0
        for r in reports:
            billed, dur, init = int(r["billed"]), float(r["dur"]), float(r["init"] or 0)
            if init:
                included = billed >= math.floor(dur + init)
                init_included_votes.append(included)
                billed_ms += billed if included else billed + math.ceil(init)
            else:
                billed_ms += billed

        dlq_good, dlq_poison = drain_dlq(sqs, m["dlq_url"])
        gb_s = billed_ms / 1000 * args.memory / 1024
        cost = gb_s * PRICE_GB_SECOND + len(reports) * PRICE_PER_REQUEST
        unique_ok = len(set(ok_ids))

        results[mode] = {
            "label": MODES[mode]["label"],
            "drain_s": m.get("drained_s", 0),
            "invocations": len(reports),
            "failed_batches": sum(1 for b in batches if b["failed"] > 0),
            "good_processed_total": len(ok_ids),
            "good_processed_unique": unique_ok,
            "good_reprocessed": len(ok_ids) - unique_ok,
            "poison_attempts": fail_events,
            "dlq_good": dlq_good,
            "dlq_poison": dlq_poison,
            "poison_silently_dropped": n_poison - dlq_poison,
            "good_never_processed": n_good - unique_ok,
            "cold_starts": sum(1 for r in reports if r["init"]),
            "init_ms_total": round(sum(float(r["init"] or 0) for r in reports)),
            "billed_ms_total": billed_ms,
            "gb_seconds": round(gb_s, 4),
            "cost_usd": cost,
            "cost_per_million_msgs_usd": cost / args.messages * 1_000_000,
        }
    if init_included_votes:
        run.state["init_in_billed_duration"] = all(init_included_votes)
    return results


# --------------------------------------------------------------------------- report

def write_report(run: Run, args, results):
    out = run.out_dir
    (out / "results.json").write_text(json.dumps({"config": vars(args), "state": run.state, "results": results},
                                                 indent=2, default=str))
    modes = list(results)
    base = results.get("partial")

    rows = [
        ("Time to drain the queue (s, ~10 s resolution)", "drain_s", "{:,}"),
        ("Lambda invocations", "invocations", "{:,}"),
        ("Batches containing a poison message", "failed_batches", "{:,}"),
        ("Good messages processed (total)", "good_processed_total", "{:,}"),
        ("Good messages processed more than once (wasted)", "good_reprocessed", "{:,}"),
        ("Poison processing attempts", "poison_attempts", "{:,}"),
        ("Good messages that ended up in the DLQ", "dlq_good", "{:,}"),
        ("Poison messages in the DLQ", "dlq_poison", "{:,}"),
        ("Poison messages silently deleted", "poison_silently_dropped", "{:,}"),
        ("Cold starts", "cold_starts", "{:,}"),
        ("Billed duration (ms)", "billed_ms_total", "{:,}"),
        ("GB-seconds", "gb_seconds", "{:,.4f}"),
        ("Lambda cost for this run (USD)", "cost_usd", "${:.8f}"),
        ("Lambda cost per 1M messages (USD)", "cost_per_million_msgs_usd", "${:,.4f}"),
    ]
    n_poison = len(run.state["poison_ids"])
    lines = [
        f"# Poison Batch Tax results: run `{run.state['prefix']}`",
        "",
        f"- When: {run.state['started']}  |  Region: {args.region}",
        f"- Messages: {args.messages:,} per mode, poison: {n_poison} ({args.poison_pct}%), seed {args.seed}",
        f"- Batch size {args.batch_size}, max concurrency {args.concurrency}, work {args.work_ms} ms per good msg",
        f"- Lambda python3.12 arm64 {args.memory} MB, timeout {args.timeout}s; queue visibility {args.visibility}s, "
        f"maxReceiveCount {args.max_receive}",
        f"- Queues drained in {run.state.get('drained_after_s')} s",
        f"- INIT included in REPORT `Billed Duration`: {run.state.get('init_in_billed_duration', 'n/a (no cold starts seen)')}",
        "",
        "| Metric | " + " | ".join(results[m]["label"] for m in modes) + " |",
        "|---|" + "---|" * len(modes),
    ]
    for title, key, fmt in rows:
        lines.append(f"| {title} | " + " | ".join(fmt.format(results[m][key]) for m in modes) + " |")

    lines += ["", "## Headline numbers", ""]
    if base and "naive" in results and base["billed_ms_total"]:
        nv = results["naive"]
        lines.append(f"- Naive handling used **{nv['billed_ms_total'] / base['billed_ms_total']:.2f}x** the billed "
                     f"compute of partial batch responses, and **{nv['invocations'] / max(base['invocations'], 1):.2f}x** "
                     f"the invocations.")
        lines.append(f"- Naive handling re-ran **{nv['good_reprocessed']:,}** good messages "
                     f"(side effects ran twice or more if your handler is not idempotent).")
        lines.append(f"- Naive handling pushed **{nv['dlq_good']:,}** perfectly good messages into the DLQ.")
    if "misconfigured" in results:
        mc = results["misconfigured"]
        lines.append(f"- Misconfigured (code returns `batchItemFailures` but the mapping lacks "
                     f"`ReportBatchItemFailures`): **{mc['poison_silently_dropped']} of {n_poison}** poison messages "
                     f"were deleted as if they had succeeded. Nothing reached the DLQ, and no alarm fired.")
    lines += ["", "Costs cover only Lambda compute and requests (SQS polling is not included). "
              "Approximate SQS counters and Lambda's batching mean small differences between runs are normal; "
              "run 2 or 3 times and quote the range.", ""]

    md = "\n".join(lines)
    (out / "results.md").write_text(md, encoding="utf-8")
    print("\n" + md)
    say(f"Report written to {out / 'results.md'}")


# --------------------------------------------------------------------------- teardown

def cleanup(sess, state: dict):
    iam, sqs, lam, logs = (sess.client(s) for s in ("iam", "sqs", "lambda", "logs"))

    def quiet(fn, **kw):
        try:
            fn(**kw)
        except ClientError as e:
            if e.response["Error"]["Code"] not in ("ResourceNotFoundException", "NoSuchEntity",
                                                   "AWS.SimpleQueueService.NonExistentQueue", "QueueDoesNotExist"):
                say(f"  cleanup warning: {e}")

    say(f"Tearing down run {state.get('prefix')}")
    for mode, m in state.get("modes", {}).items():
        if m.get("esm_uuid"):
            quiet(lam.delete_event_source_mapping, UUID=m["esm_uuid"])
        if m.get("function"):
            quiet(lam.delete_function, FunctionName=m["function"])
        for k in ("queue_url", "dlq_url"):
            if m.get(k):
                quiet(sqs.delete_queue, QueueUrl=m[k])
        if m.get("log_group"):
            quiet(logs.delete_log_group, logGroupName=m["log_group"])
    if state.get("role"):
        quiet(iam.detach_role_policy, RoleName=state["role"],
              PolicyArn="arn:aws:iam::aws:policy/service-role/AWSLambdaSQSQueueExecutionRole")
        quiet(iam.delete_role, RoleName=state["role"])
    say("Teardown complete")


# --------------------------------------------------------------------------- main

def parse_args():
    p = argparse.ArgumentParser(description="The Poison Batch Tax: SQS -> Lambda failure-handling experiment")
    p.add_argument("--messages", type=int, default=1000)
    p.add_argument("--poison-pct", type=float, default=1.0)
    p.add_argument("--batch-size", type=int, default=10)
    p.add_argument("--work-ms", type=int, default=50, help="simulated work per good message")
    p.add_argument("--memory", type=int, default=128)
    p.add_argument("--timeout", type=int, default=10)
    p.add_argument("--visibility", type=int, default=20, help="queue visibility timeout (>= function timeout)")
    p.add_argument("--max-receive", type=int, default=3, help="maxReceiveCount before DLQ")
    p.add_argument("--concurrency", type=int, default=2, help="ESM MaximumConcurrency (min 2)")
    p.add_argument("--modes", default="naive,partial,misconfigured")
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--max-wait", type=int, default=900, help="seconds to wait for queues to drain")
    p.add_argument("--region", default=None)
    p.add_argument("--profile", default=None)
    p.add_argument("--keep", action="store_true", help="do not tear down at the end")
    p.add_argument("--cleanup", metavar="RUN_DIR", help="tear down a previous run from its state.json and exit")
    a = p.parse_args()
    a.modes = [m.strip() for m in a.modes.split(",") if m.strip()]
    bad = [m for m in a.modes if m not in MODES]
    if bad:
        p.error(f"unknown modes {bad}; choose from {list(MODES)}")
    if a.visibility < a.timeout:
        p.error("--visibility must be >= --timeout (Lambda refuses the mapping otherwise)")
    if a.concurrency < 2:
        p.error("--concurrency must be >= 2 (SQS ESM minimum)")
    return a


def main():
    args = parse_args()
    sess = boto3.Session(profile_name=args.profile, region_name=args.region)
    args.region = sess.region_name or "us-east-1"
    sess = boto3.Session(profile_name=args.profile, region_name=args.region)

    if args.cleanup:
        cleanup(sess, json.loads((Path(args.cleanup) / "state.json").read_text()))
        return

    ident = sess.client("sts").get_caller_identity()
    say(f"Account {ident['Account']}  region {args.region}")
    acct = sess.client("lambda").get_account_settings()["AccountLimit"]["UnreservedConcurrentExecutions"]
    if acct < args.concurrency * len(args.modes):
        say(f"WARNING: unreserved concurrency {acct} < {args.concurrency * len(args.modes)} needed; expect throttles")

    prefix = "pbt-" + uuid.uuid4().hex[:6]
    started = datetime.now(timezone.utc)
    out_dir = ROOT / "results" / f"{started.strftime('%Y%m%d-%H%M%S')}-{prefix}"
    out_dir.mkdir(parents=True)
    run = Run(out_dir, {"prefix": prefix, "region": args.region, "started": started.isoformat(), "modes": {}})
    run.save()

    try:
        deploy(sess, run, args)
        send_messages(sess, run, args)
        wait_for_drain(sess, run, args)
        results = measure(sess, run, args)
        write_report(run, args, results)
    finally:
        if args.keep:
            say(f"--keep set. Remove later with: python run.py --cleanup \"{out_dir}\"")
        else:
            cleanup(sess, run.state)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit("Interrupted. If resources were created, run: python run.py --cleanup results/<run-dir>")
