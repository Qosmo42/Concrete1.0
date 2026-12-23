"""Execute the four published entry points in isolated processes, with only one archive on each import path."""

import json, os, sys, subprocess, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
names = {
    "MAIN": "file_coordinator",
    "CHUNK": "data_processor",
    "EMAIL": "email_notifier",
    "API": "api_handler",
}


def invoke(name, event):
    result = subprocess.run(
        [sys.executable, "-I", __file__, names[name]],
        input=json.dumps(event),
        capture_output=True,
        text=True,
    )
    if result.returncode:
        raise RuntimeError(result.stderr)
    return json.loads(result.stdout)


def single(name):
    sys.path.insert(0, str(ROOT / "build" / (name + ".zip")))
    from handler import lambda_handler
    from shared import auth, queues

    auth.init_local()
    event = json.load(sys.stdin)
    if event.get("operation") == "parts":
        from shared.transfer import put_local, decode
        from shared.s3_store import Store

        raw = b"id,x\n" + b"".join(
            str(i % 50000).encode() + b"," + b"a" * 200 + b"\n" for i in range(50001)
        )
        if "parts" not in event:
            return len(raw)
        tags = []
        for p in event["parts"]:
            tags.append(put_local(Store(), decode(p["url"][9:], "PUT"), raw[: p["size"]]))
            raw = raw[p["size"] :]
        assert not raw
        return tags
    response = lambda_handler(event, None)
    return [response, list(queues.LOCAL.queue)]


def journey():
    token = ""
    visited = set()

    def request(method, path, body=None):
        response, pending = invoke(
            "API",
            dict(
                version="2.0",
                rawPath="/api/v1/" + path,
                requestContext={"http": {"method": method, "sourceIp": "local"}},
                headers={"authorization": "Bearer " + token, "content-type": "application/json"},
                body=json.dumps(body) if body else "",
            ),
        )
        assert 200 <= response["statusCode"] < 300, (path, response)
        for i in range(20):
            if not pending:
                break
            channel, msg = pending.pop(0)
            visited.add(channel)
            out, more = invoke(
                channel,
                dict(
                    Records=[
                        dict(
                            eventSource="aws:sqs",
                            messageId=str(i),
                            body=json.dumps(msg),
                            attributes={"ApproximateReceiveCount": "1"},
                        )
                    ]
                ),
            )
            assert out == {"batchItemFailures": []}, out
            pending.extend(more)
        assert not pending
        return json.loads(response["body"])

    email = "zip@example.invalid"
    token = request(
        "POST", "auth/signup", dict(email=email, password="example-zip-pass", display_name="Zip")
    )["token"]
    request("POST", "ses/verify-email", dict(email=email))
    path = "datasets/" + request("POST", "datasets", dict(name="QA", notify=True))["dataset_id"] + "/"
    size = invoke("API", dict(operation="parts"))
    t = request("POST", path + "uploads/initiate", dict(filename="qa.csv", size_bytes=size))
    r = t["upload_id"]
    tags = invoke("API", dict(operation="parts", parts=t["parts"]))
    request("POST", path + "uploads/" + r + "/complete", dict(etags=tags))
    request("POST", path + "schema/approve", dict(run_id=r))
    request("PUT", path + "rules", dict(rules=[dict(rule_type="unique", column_or_columns=["id"])]))
    r = request("POST", path + "runs", dict(source_run_id=r))["run_id"]
    m = request("GET", path + "runs/" + r)
    assert (
        visited == {"MAIN", "CHUNK", "EMAIL"}
        and m["quarantined_row_count"] == 1
        and m["clean_row_count"] == 50000
        and m["notification_status"] == "SIMULATED"
    ), m
    print(
        "PASS isolated ZIPs, v2 API, 50001 rows, multipart, two chunks, aggregate, 50000 clean, 1 quarantined, simulated email"
    )


if __name__ == "__main__":
    if len(sys.argv) == 2:
        print(json.dumps(single(sys.argv[1])))
    else:
        with tempfile.TemporaryDirectory() as tmp:
            os.environ.update(DG_LOCAL="1", DG_ROOT=tmp, AWS_EC2_METADATA_DISABLED="true")
            os.environ.pop("AWS_LAMBDA_FUNCTION_NAME", None)
            journey()
