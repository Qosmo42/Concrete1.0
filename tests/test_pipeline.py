"""Exercise the S3-pointer workflow with in-memory AWS adapters."""

from unittest import TestCase
from unittest.mock import patch
from backend import service
import os, io, json, subprocess


class FakeServices:
    def __init__(self):
        self.objects = {}
        self.rows = []
        self.items = {}
        self.steps = []

    def put_object(self, Bucket, Key, Body):
        self.objects[Key] = Body

    def get_object(self, Bucket, Key):
        return {"Body": io.BytesIO(self.objects[Key])}

    def start_sync_execution(self, stateMachineArn, input):
        self.assert_small(input)
        state = json.loads(input)
        for t in ["Validate", "Layout", "Allocate", "Review"]:
            os.environ["STEP"] = t
            self.steps.append(t)
            state = service.task(state, None)
            self.assert_small(json.dumps(state))
        return dict(status="SUCCEEDED", output=json.dumps(state))

    def assert_small(self, payload):
        if len(payload) > 1000:
            raise AssertionError("Workflow should only receive object pointers")

    def transact_write_items(self, TransactItems):
        self.rows.insert(0, TransactItems[1]["Put"]["Item"])

        if len(TransactItems) > 2:
            doc = TransactItems[2]
            if "Put" in doc:
                self.put_item(Item=doc["Put"]["Item"])

    def put_item(self, Item, **kw):
        self.items[(Item["pk"]["S"], Item["v"]["N"])] = Item

    def get_item(self, Key, **kw):
        return {"Item": self.items.get((Key["pk"]["S"], Key["v"]["N"]))}

    def query(self, **kw):
        vals = kw["ExpressionAttributeValues"]
        if ":p" in vals:
            return dict(
                Items=[v for (k, i), v in self.items.items() if k == vals[":p"]["S"]]
            )
        return dict(Items=[v for v in self.rows if v["pk"] == vals[":pk"]])


class TestPipeline(TestCase):
    def test_contract(self):
        p = json.loads(
            subprocess.check_output(
                [
                    "node",
                    "-e",
                    "console.log(JSON.stringify(require('./dist/model.cjs').example()))",
                ]
            )
        )
        p["photo"] = "x" * 300000
        aws = FakeServices()
        with patch.dict(os.environ, BUCKET="b", TABLE="t", FLOW="arn"), patch.object(
            service, "client", return_value=aws
        ):
            event = dict(headers={}, rawPath="/versions")
            self.assertEqual(service.gateway(event, None)["statusCode"], 401)
            event["headers"]["authorization"] = "Bearer example"
            p["guests"][100]["status"] = "Confirmed"
            proposal = service.cloud("preview", dict(p=p, v=0))
            self.assertTrue(proposal["guests"][100]["seat"])
            self.assertEqual(len(aws.rows), 0)
            result = service.cloud("commit", dict(p=proposal, v=0, note="Demo"))
            self.assertEqual(result["v"], 1)
            self.assertEqual(service.cloud("versions", {}), [result])
            self.assertEqual(
                aws.steps, ["Validate", "Layout", "Allocate", "Review"] * 2
            )
            proposal["guests"][2]["seat"] = proposal["guests"][3]["seat"]
            with self.assertRaises(ValueError):
                service.cloud("commit", dict(p=proposal, v=1, note="Duplicate"))
            self.assertEqual(len(aws.rows), 1)

            session = service.dispatch("create", {"p": p, "code": "secret123"}, None)
            public = service.dispatch("events", {}, None)
            self.assertEqual(len(public), 1)
            self.assertNotIn("guests", public[0])
            self.assertNotIn("auth", public[0])
            key = dict(id=session["id"], code="secret123")
            service.dispatch(
                "rsvp",
                dict(
                    id=key["id"],
                    name="Simran",
                    status="Confirmed",
                    seat="T01.1",
                    cat="VVIP",
                ),
                None,
            )
            loaded = service.dispatch("versions", key, None)
            self.assertEqual(len(loaded["inbox"]), 1)
            self.assertNotIn("seat", loaded["inbox"][0])
            self.assertNotIn("cat", loaded["inbox"][0])
            self.assertEqual(len(loaded["versions"]), 1)
            with self.assertRaises(PermissionError):
                service.dispatch("commit", dict(key, code="bad"), None)
