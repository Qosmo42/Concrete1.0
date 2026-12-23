import pytest, os, json

os.environ.update(DG_LOCAL="1", AWS_EC2_METADATA_DISABLED="true")
from shared import auth, queues
from shared.s3_store import Store
from lambdas.api_handler.handler import lambda_handler
from scripts.local_server import deliver
from shared.transfer import decode, put_local
from urllib.parse import urlsplit
import queue


@pytest.fixture(autouse=True)
def setup(tmp_path, monkeypatch):
    monkeypatch.setenv("DG_ROOT", str(tmp_path))
    monkeypatch.setattr(queues, "LOCAL", queue.Queue())
    auth.init_local()


def drain():
    while not queues.LOCAL.empty():
        deliver(*queues.LOCAL.get_nowait())


class Api:
    token = ""

    def call(self, method, path, data=None, expect=200, **kwargs):
        target = urlsplit("/api/v1/" + path if not path.startswith("/") else path)
        event = dict(
            version="2.0",
            rawPath=target.path,
            rawQueryString=target.query,
            requestContext={"http": {"method": method, "sourceIp": "local"}},
            headers={"authorization": "Bearer " + self.token, "content-type": "application/json"},
            body=json.dumps(data) if data is not None else "",
        )
        out = lambda_handler(event | kwargs, None)
        assert out["statusCode"] == expect, (method, path, out)
        return json.loads(out["body"]) if out["body"] else {}

    def register(self, email="test@example.invalid"):
        self.creds = dict(email=email, display_name="Student", password="test-passphrase")
        a = self.call("POST", "auth/signup", self.creds, 201)
        self.token = a["token"]
        self.user = a["user"]
        return self

    def create(self, name="Sales", **kw):
        self.d = self.call("POST", "datasets", dict(name=name, **kw), 201)["dataset_id"]
        self.base = "datasets/" + self.d + "/"
        return self.d

    def upload(self, body=b"id,value\n1,5\n1,9\n", filename="a.csv"):
        t = self.call(
            "POST", self.base + "uploads/initiate", dict(filename=filename, size_bytes=len(body)), 201
        )
        start = 0
        tags = []
        for part in t["parts"]:
            n = part["size"]
            tags.append(put_local(Store(), decode(part["url"][9:], "PUT"), body[start : start + n]))
            start += n
        self.r = t["upload_id"]
        self.call("POST", self.base + "uploads/" + self.r + "/complete", dict(etags=tags), 202)
        drain()
        return self.r

    def approve(self, field="id"):
        self.call("POST", self.base + "schema/approve", dict(run_id=self.r))
        self.call(
            "PUT", self.base + "rules", dict(rules=[dict(rule_type="unique", column_or_columns=[field])])
        )

    def start(self):
        return self.call("POST", self.base + "runs", dict(source_run_id=self.r), 202)["run_id"]


@pytest.fixture
def api():
    return Api().register()
