"""Local API, AWS gateway adapter, and four Step Functions tasks."""

import hashlib, re
import os, json, sqlite3, datetime, hmac, uuid, functools, gzip, base64
from backend.spatial import validate, inventory


class Conflict(Exception):
    pass


def process(task, data):
    p = data["p"]
    if task == "Validate":
        validate(p)
    elif task == "Layout":
        data["inventory"] = inventory(p)
    elif task == "Allocate":
        from backend.allocator import allocate

        if data["op"] == "preview":
            allocate(p, data["inventory"], data.get("hint"))
    elif task == "Review":
        from backend.allocator import check

        check(p, data.pop("inventory"))
        if data["op"] == "commit":
            data = version(data)
    return data


def version(d):
    return {
        "v": int(d["v"]) + 1,
        "p": d["p"],
        "note": str(d["note"])[:140],
        "time": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    }


def local(op, data, db="plans.sqlite", eid="legacy", auth=None):
    with sqlite3.connect(db, timeout=15) as con:
        con.execute(
            "CREATE TABLE IF NOT EXISTS plans(id TEXT, v INTEGER, data TEXT NOT NULL, PRIMARY KEY(id,v))"
        )
        if op == "versions":
            return [
                json.loads(raw)
                for raw, in con.execute(
                    "SELECT data FROM plans WHERE id=? ORDER BY v", (eid,)
                )
            ]
        if op not in ("preview", "commit"):
            raise ValueError("Unknown operation.")
        data["op"] = op
        for step in ("Validate", "Layout", "Allocate", "Review"):
            data = process(step, data)
        if op == "commit":
            con.execute("BEGIN IMMEDIATE")
            current = con.execute(
                "SELECT coalesce(max(v),0) FROM plans WHERE id=?", (eid,)
            ).fetchone()[0]
            if current + 1 != data["v"]:
                raise Conflict("A newer plan is saved. Reload before approving.")
            con.execute(
                "INSERT INTO plans VALUES(?,?,?)", (eid, data["v"], json.dumps(data))
            )
            if eid != "legacy":
                pub = json.dumps(card(eid, data["p"]))
                if auth:
                    con.execute("INSERT INTO events VALUES(?,?,?)", (eid, auth, pub))
                else:
                    con.execute("UPDATE events SET card=? WHERE id=?", (pub, eid))
            return data
        return data["p"]


@functools.lru_cache
def client(k):
    import boto3

    return boto3.client(k)


def obj(key, doc=None):
    args = dict(Bucket=os.environ["BUCKET"], Key=key)
    if doc is not None:
        client("s3").put_object(**args, Body=gzip.compress(json.dumps(doc).encode()))
        return key
    return json.loads(gzip.decompress(client("s3").get_object(**args)["Body"].read()))


def task(event, context):
    if "error" in event:
        return event
    key = event["key"]
    try:
        data = process(os.environ["STEP"], obj(key))
        obj(key, data)
        return event
    except (ValueError, KeyError, TypeError, IndexError) as e:
        return {"error": str(e)[:350]}


def cloud(op, data, eid="active", auth=None):
    db = client("dynamodb")
    table = os.environ["TABLE"]
    if op == "versions":
        rows = db.query(
            TableName=table,
            KeyConditionExpression="pk = :pk AND v > :zero",
            ExpressionAttributeValues={":pk": {"S": eid}, ":zero": {"N": "0"}},
            ConsistentRead=True,
            ScanIndexForward=False,
            Limit=20,
        )["Items"]
        return [obj(row["location"]["S"]) for row in reversed(rows)]
    if op not in ("preview", "commit"):
        raise ValueError("Unknown operation.")
    data["op"] = op
    key = obj("jobs/" + uuid.uuid4().hex, data)
    result = client("stepfunctions").start_sync_execution(
        stateMachineArn=os.environ["FLOW"], input=json.dumps({"key": key})
    )
    if result["status"] != "SUCCEEDED":
        raise ValueError("Planning failed. Check the workflow logs.")
    reply = json.loads(result["output"])
    if "error" in reply:
        raise ValueError(reply["error"])
    plan = obj(reply["key"])
    if op == "preview":
        return plan["p"]
    location = obj("plans/" + uuid.uuid4().hex, plan)
    v = plan["v"]
    condition = "attribute_not_exists(pk)" if v == 1 else "revision = :old"
    vals = {":v": {"N": str(v)}}
    if v != 1:
        vals[":old"] = {"N": str(v - 1)}
    writes = [
        {
            "Update": dict(
                TableName=table,
                Key={"pk": {"S": eid}, "v": {"N": "0"}},
                UpdateExpression="SET revision = :v",
                ConditionExpression=condition,
                ExpressionAttributeValues=vals,
            )
        },
        {
            "Put": dict(
                TableName=table,
                Item={
                    "pk": {"S": eid},
                    "v": {"N": str(v)},
                    "location": {"S": location},
                },
                ConditionExpression="attribute_not_exists(pk)",
            )
        },
    ]
    if eid != "active":
        doc = {
            "pk": {"S": "directory"},
            "v": {"N": eid},
            "card": {"S": json.dumps(card(eid, plan["p"]))},
        }
        if auth:
            writes.append(
                {
                    "Put": dict(
                        TableName=table,
                        Item={**doc, "auth": {"S": auth}},
                        ConditionExpression="attribute_not_exists(pk)",
                    )
                }
            )
        else:
            writes.append(
                {
                    "Update": dict(
                        TableName=table,
                        Key={"pk": {"S": "directory"}, "v": {"N": eid}},
                        UpdateExpression="SET card=:c",
                        ExpressionAttributeValues={":c": doc["card"]},
                    )
                }
            )
    try:
        db.transact_write_items(TransactItems=writes)
    except db.exceptions.TransactionCanceledException:
        raise Conflict("Another organizer approved a change. Reload the plan.")
    return plan


def gateway(event, context):
    def respond(code, x):
        return dict(
            statusCode=code,
            headers={"Content-Type": "application/json", "Cache-Control": "no-store"},
            body=json.dumps(x),
        )

    try:
        raw = event.get("body") or "{}"
        if event.get("isBase64Encoded"):
            raw = base64.b64decode(raw)
        return respond(
            200, dispatch(event["rawPath"].split("/")[-1], json.loads(raw), None)
        )
    except PermissionError as e:
        return respond(401, {"error": str(e)})
    except Conflict as e:
        return respond(409, {"error": str(e)})
    except (ValueError, TypeError, KeyError, AttributeError) as e:
        return respond(400, {"error": str(e)})
    except Exception:
        return respond(
            500, {"error": "Backend error. Refresh to check the current version."}
        )


def card(eid, p):
    fields = {k: p[k] for k in ["title", "venue", "event", "date", "mode"]}
    if not all(
        isinstance(v, str) and 0 < len(v.strip()) <= 140 for v in fields.values()
    ):
        raise ValueError("Check the event name and venue.")
    return dict(id=eid, **fields)


def derive(code, salt):
    return hashlib.pbkdf2_hmac(
        "sha256", code.encode(), bytes.fromhex(salt), 600000
    ).hex()


def aws_rows(pk):
    db = client("dynamodb")
    args = dict(
        TableName=os.environ["TABLE"],
        KeyConditionExpression="pk = :p",
        ExpressionAttributeValues={":p": {"S": pk}},
        ConsistentRead=True,
    )
    while True:
        page = db.query(**args)
        yield from page["Items"]
        if not page.get("LastEvaluatedKey"):
            return
        args["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def dispatch(op, d, db="plans.sqlite"):
    # The client never supplies the database partition, stored verifier or a workflow key.
    if db:
        with sqlite3.connect(db, timeout=15) as con:
            con.execute(
                "CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,auth TEXT,card TEXT)"
            )
            con.execute("CREATE TABLE IF NOT EXISTS responses(id TEXT,body TEXT)")
            if op == "events":
                return [
                    json.loads(x[0])
                    for x in con.execute("SELECT card FROM events ORDER BY rowid DESC")
                ]
    elif op == "events":
        return [json.loads(x["card"]["S"]) for x in aws_rows("directory")]
    run = functools.partial(local, db=db) if db else cloud
    code = d.get("code", "")
    if not isinstance(code, str) or len(code) > 128:
        raise ValueError("Use a passcode of 8 to 128 characters.")
    if op == "create":
        if len(code.strip()) < 8:
            raise ValueError("Choose at least 8 characters.")
        salt = os.urandom(16).hex()
        auth = salt + ":" + derive(code, salt)
        eid = str(uuid.uuid4().int >> 8)
        card(eid, d["p"])
        v = run("commit", dict(v=0, p=d["p"], note="Event created"), eid=eid, auth=auth)
        return dict(id=eid, versions=[v], inbox=[])
    eid = d.get("id", "")
    if not re.fullmatch(r"[0-9]{1,37}", eid):
        raise PermissionError("Select an event and enter the passcode.")
    if db:
        with sqlite3.connect(db) as con:
            row = con.execute(
                "SELECT auth,card FROM events WHERE id=?", (eid,)
            ).fetchone()
    else:
        info = (
            client("dynamodb")
            .get_item(
                TableName=os.environ["TABLE"],
                Key={"pk": {"S": "directory"}, "v": {"N": eid}},
                ConsistentRead=True,
            )
            .get("Item")
        )
        row = (info["auth"]["S"], info["card"]["S"]) if info else None
    if not row:
        raise PermissionError("Unknown event.")
    if op == "rsvp":
        if json.loads(row[1])["mode"] == "Walk-in":
            raise ValueError("Walk-in event.")
        name = d["name"].strip()
        if not name or len(name) > 80 or d["status"] not in ["Confirmed", "Declined"]:
            raise ValueError("Enter your name and attendance.")
        reply = dict(
            id=uuid.uuid4().hex,
            name=name,
            status=d["status"],
            wheel=d.get("wheel") is True,
            warm=d.get("warm") is True,
        )
        if db:
            with sqlite3.connect(db) as con:
                con.execute(
                    "INSERT INTO responses VALUES(?,?)", (eid, json.dumps(reply))
                )
        else:
            client("dynamodb").put_item(
                TableName=os.environ["TABLE"],
                Item={
                    "pk": {"S": "rsvp-" + eid},
                    "v": {"N": str(uuid.uuid4().int >> 8)},
                    "body": {"S": json.dumps(reply)},
                },
            )
        return {"received": True}
    salt, secret = row[0].split(":")
    if not code or not hmac.compare_digest(derive(code, salt), secret):
        raise PermissionError("Incorrect event passcode.")
    if op in ("inbox", "versions"):
        if db:
            with sqlite3.connect(db) as con:
                inbox = [
                    json.loads(x[0])
                    for x in con.execute(
                        "SELECT body FROM responses WHERE id=?", (eid,)
                    )
                ]
        else:
            inbox = [json.loads(x["body"]["S"]) for x in aws_rows("rsvp-" + eid)]
        if op == "inbox":
            return inbox
        return dict(id=eid, versions=run("versions", {}, eid=eid), inbox=inbox)
    if op == "describe":
        model = os.getenv("BEDROCK_MODEL_ID")
        if not model:
            return {"local": True}
        prompt = str(d["prompt"])[:1400]
        instruction = """Map a wedding venue description into a JSON array of edits only. Use objects with kind, optional w and h in metres and position in English (top left, bottom, centre, behind stage, right etc) or numeric x and y in metres measured from top left. Allowed kinds: Venue (w and h required), Entrance, Stage, Pillar, Wall, Restricted, Aisle, Draught, Heating, Sunlight, Round, Square, Row, Rectangle, Roofed, Roofless, HeaterStock. Furniture kinds set layout style in section order. Use optional integer quantity on furniture for explicit stock limits. Use HeaterStock with required quantity for heater counts. Outdoor means Roofless. Do not invent changes. Return only JSON, no markdown."""
        res = client("bedrock-runtime").converse(
            modelId=model,
            system=[{"text": instruction}],
            messages=[{"role": "user", "content": [{"text": prompt}]}],
            inferenceConfig={"maxTokens": 750, "temperature": 0.0},
        )
        return dict(commands=json.loads(res["output"]["message"]["content"][0]["text"]))
    if op not in ("preview", "commit"):
        raise ValueError("Unknown operation.")
    card(eid, d["p"])
    return run(op, {k: d[k] for k in ("p", "v", "note", "hint") if k in d}, eid=eid)
