import http.client
import json
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from mini_spinnaker.server import MiniSpinnakerServer


def call(api, method, path, body=None):
    status, payload, _ = api.request(method, path, body)
    return status, payload


class RawClient:
    def __init__(self, port):
        self.port = port

    def request(self, method, path, body=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=20)
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Content-Type": "application/json"} if data is not None else {}
        try:
            conn.request(method, path, body=data, headers=headers)
            response = conn.getresponse()
            raw = response.read()
            status = response.status
        finally:
            conn.close()
        return status, json.loads(raw) if raw else None


def wait_exec(api, exec_id, predicate=None, timeout=6.0):
    deadline = time.monotonic() + timeout
    last = None
    while time.monotonic() < deadline:
        status, payload = call(api, "GET", f"/api/v1/executions/{exec_id}")
        assert status == 200, payload
        last = payload
        if predicate is not None:
            if predicate(payload):
                return payload
        elif payload["status"] != "RUNNING":
            return payload
        time.sleep(0.02)
    raise AssertionError(f"execution did not reach expected state: {last}")


def stage(execution, stage_id):
    return next(s for s in execution["stages"] if s["id"] == stage_id)


def create_app(api, app="shop", *, lb=True, fw=True):
    status, payload = call(api, "POST", "/api/v1/applications", {"name": app})
    assert status == 201, payload
    if lb:
        status, payload = call(
            api,
            "POST",
            f"/api/v1/applications/{app}/load-balancers",
            {"name": f"{app}-lb", "protocol": "HTTP", "port": 80, "healthCheckPath": "/"},
        )
        assert status == 201, payload
    if fw:
        status, payload = call(
            api,
            "POST",
            f"/api/v1/applications/{app}/firewalls",
            {"name": f"{app}-fw", "rules": [{"cidr": "0.0.0.0/0", "protocol": "tcp", "portRange": "80"}]},
        )
        assert status == 201, payload


def create_pipeline(api, app, body):
    status, payload = call(api, "POST", f"/api/v1/applications/{app}/pipelines", body)
    assert status == 201, payload
    return payload


def run_pipeline(api, app, pipeline_id, parameters=None):
    body = {} if parameters is None else {"parameters": parameters}
    status, payload = call(
        api, "POST", f"/api/v1/applications/{app}/pipelines/{pipeline_id}/runs", body
    )
    assert status == 202, payload
    return payload


def wait_stage(api, exec_id, stage_id, stage_status, timeout=5.0):
    return wait_exec(
        api,
        exec_id,
        predicate=lambda ex: stage(ex, stage_id)["status"] == stage_status,
        timeout=timeout,
    )


class _HookHandler(BaseHTTPRequestHandler):
    requests = []
    counters = {}

    def do_GET(self):
        self._handle()

    def do_POST(self):
        self._handle()

    def _handle(self):
        length = int(self.headers.get("Content-Length", "0") or 0)
        raw = self.rfile.read(length) if length else b""
        cls = type(self)
        cls.requests.append(
            {
                "path": self.path,
                "headers": {k.lower(): v for k, v in self.headers.items()},
                "body": raw.decode("utf-8", "replace"),
            }
        )
        if self.path == "/ok":
            status, payload = 200, b'{"ok":true}'
        elif self.path == "/redirect":
            status, payload = 302, b""
        elif self.path == "/bad":
            status, payload = 404, b"not found"
        elif self.path == "/flaky":
            cls.counters["flaky"] = cls.counters.get("flaky", 0) + 1
            status = 500 if cls.counters["flaky"] == 1 else 200
            payload = b"err" if status == 500 else b"ok"
        elif self.path == "/always500":
            cls.counters["always500"] = cls.counters.get("always500", 0) + 1
            status, payload = 500, b"err"
        else:
            status, payload = 404, b""
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, fmt, *args):
        pass


@pytest.fixture
def hook_server():
    _HookHandler.requests = []
    _HookHandler.counters = {}
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), _HookHandler)
    port = httpd.server_address[1]
    thread = threading.Thread(
        target=httpd.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True
    )
    thread.start()
    yield port, _HookHandler
    httpd.shutdown()
    httpd.server_close()
    thread.join(timeout=2)


def test_pipeline_crud_validation_enable_disable_and_tokens(api):
    create_app(api, "shop", lb=False, fw=False)
    create_app(api, "other", lb=False, fw=False)
    body = {
        "name": "first",
        "description": "demo",
        "triggers": [{"type": "webhook"}],
        "stages": [{"id": "wait", "type": "wait", "config": {"seconds": 0}}],
    }
    pipeline = create_pipeline(api, "shop", body)
    token = pipeline["triggers"][0]["token"]
    assert len(token) >= 16 and pipeline["enabled"] is True
    assert pipeline["stages"][0]["id"] == "wait"

    status, payload = call(api, "POST", "/api/v1/applications/shop/pipelines", body)
    assert status == 409 and payload["error"]["code"] == "CONFLICT"
    status, payload = call(
        api,
        "POST",
        "/api/v1/applications/shop/pipelines",
        {
            "name": "cycle",
            "stages": [
                {"id": "a", "type": "wait", "dependsOn": ["b"], "config": {"seconds": 0}},
                {"id": "b", "type": "wait", "dependsOn": ["a"], "config": {"seconds": 0}},
            ],
        },
    )
    assert status == 422
    status, payload = call(
        api, "POST", "/api/v1/applications/shop/pipelines/validate", {"name": "ok", "stages": body["stages"]}
    )
    assert status == 200 and payload["valid"] is True and payload["name"] == "ok"
    status, payload = call(
        api, "POST", "/api/v1/applications/shop/pipelines/validate", {"name": "Bad Name", "stages": body["stages"]}
    )
    assert status == 422

    status, payload = call(api, "GET", "/api/v1/applications/shop/pipelines")
    assert status == 200 and [p["name"] for p in payload["pipelines"]] == ["first"]
    status, payload = call(api, "GET", f"/api/v1/applications/shop/pipelines/{pipeline['id']}")
    assert status == 200 and payload["description"] == "demo"
    status, payload = call(api, "GET", f"/api/v1/applications/other/pipelines/{pipeline['id']}")
    assert status == 404

    # Update keeps the name when omitted; token reuse across pipelines is rejected.
    status, updated = call(
        api,
        "PUT",
        f"/api/v1/applications/shop/pipelines/{pipeline['id']}",
        {
            "description": "updated",
            "stages": [{"id": "wait", "type": "wait", "config": {"seconds": 0.25}}],
        },
    )
    assert status == 200 and updated["name"] == "first" and updated["description"] == "updated"
    status, payload = call(
        api,
        "POST",
        "/api/v1/applications/shop/pipelines",
        {
            "name": "second",
            "triggers": [{"type": "webhook", "token": "T" * 24}],
            "stages": [{"id": "wait", "type": "wait", "config": {"seconds": 0}}],
        },
    )
    assert status == 201
    status, payload = call(
        api,
        "POST",
        "/api/v1/applications/shop/pipelines",
        {
            "name": "third",
            "triggers": [{"type": "webhook", "token": "T" * 24}],
            "stages": [{"id": "wait", "type": "wait", "config": {"seconds": 0}}],
        },
    )
    assert status == 422 and "token" in payload["error"]["message"]

    status, payload = call(api, "POST", f"/api/v1/applications/shop/pipelines/{pipeline['id']}/disable", {})
    assert status == 200 and payload["enabled"] is False
    status, payload = call(
        api, "POST", f"/api/v1/applications/shop/pipelines/{pipeline['id']}/runs", {}
    )
    assert status == 409 and "disabled" in payload["error"]["message"]
    status, payload = call(api, "POST", f"/api/v1/applications/shop/pipelines/{pipeline['id']}/enable", {})
    assert status == 200 and payload["enabled"] is True

    execution = run_pipeline(api, "shop", pipeline["id"])
    status, payload = call(api, "DELETE", f"/api/v1/applications/shop/pipelines/{pipeline['id']}")
    assert status == 409 and "running" in payload["error"]["message"]
    status, payload = call(api, "POST", f"/api/v1/executions/{execution['id']}/cancel", {})
    assert status == 200 and payload["status"] == "TERMINATED"
    status, payload = call(api, "DELETE", f"/api/v1/applications/shop/pipelines/{pipeline['id']}")
    assert status == 200 and payload == {"deleted": pipeline["id"]}


def test_deploy_none_enable_parameters_and_snapshot(api):
    create_app(api, "shop")
    pipeline = create_pipeline(
        api,
        "shop",
        {
            "name": "deploy-none",
            "parameters": [{"name": "image", "default": "shop:1"}],
            "stages": [
                {
                    "id": "deploy",
                    "type": "deploy",
                    "config": {
                        "cluster": "web",
                        "image": "${parameters.image}",
                        "capacity": {"min": 1, "max": 3, "desired": 1},
                        "loadBalancer": "shop-lb",
                        "firewall": "shop-fw",
                        "strategy": "none",
                        "healthTimeoutSeconds": 3,
                    },
                },
                {
                    "id": "enable",
                    "type": "enableServerGroup",
                    "dependsOn": ["deploy"],
                    "config": {"cluster": "web", "selector": "newest"},
                },
            ],
        },
    )
    execution = run_pipeline(api, "shop", pipeline["id"])
    done = wait_exec(api, execution["id"])
    assert done["status"] == "SUCCEEDED", done
    assert all(s["status"] == "SUCCEEDED" for s in done["stages"])
    deploy_out = stage(done, "deploy")["outputs"]
    assert deploy_out["strategy"] == "none" and deploy_out["serverGroupId"]
    enable_out = stage(done, "enable")["outputs"]
    assert enable_out["enabled"] is True and enable_out["serverGroupId"] == deploy_out["serverGroupId"]

    status, clusters = call(api, "GET", "/api/v1/applications/shop/clusters")
    groups = clusters["clusters"][0]["serverGroups"]
    assert len(groups) == 1 and groups[0]["image"] == "shop:1" and groups[0]["health"] == "HEALTHY"
    status, route = call(api, "GET", "/api/v1/applications/shop/load-balancers/shop-lb/route")
    assert route["routes"][0]["trafficPercent"] == 100.0

    execution2 = run_pipeline(api, "shop", pipeline["id"], {"image": "shop:2"})
    done2 = wait_exec(api, execution2["id"])
    assert done2["status"] == "SUCCEEDED"
    status, clusters = call(api, "GET", "/api/v1/applications/shop/clusters")
    images = sorted(g["image"] for g in clusters["clusters"][0]["serverGroups"])
    assert images == ["shop:1", "shop:2"]

    status, payload = call(
        api, "POST", f"/api/v1/applications/shop/pipelines/{pipeline['id']}/runs", {"parameters": {"image": 5}}
    )
    assert status == 422
    status, payload = call(
        api, "POST", f"/api/v1/applications/shop/pipelines/{pipeline['id']}/runs", {"parameters": {"nope": "x"}}
    )
    assert status == 422

    # Pipeline edits do not alter a running execution's snapshot.
    snap_pipeline = create_pipeline(
        api,
        "shop",
        {
            "name": "snapshot",
            "parameters": [{"name": "image", "default": "shop:3"}],
            "stages": [
                {"id": "delay", "type": "wait", "config": {"seconds": 0.25}},
                {
                    "id": "deploy",
                    "type": "deploy",
                    "dependsOn": ["delay"],
                    "config": {
                        "cluster": "web",
                        "image": "${parameters.image}",
                        "capacity": {"min": 1, "max": 3, "desired": 1},
                        "loadBalancer": "shop-lb",
                        "strategy": "none",
                        "healthTimeoutSeconds": 3,
                    },
                },
            ],
        },
    )
    running = run_pipeline(api, "shop", snap_pipeline["id"])
    wait_stage(api, running["id"], "delay", "RUNNING")
    status, payload = call(
        api,
        "PUT",
        f"/api/v1/applications/shop/pipelines/{snap_pipeline['id']}",
        {
            "stages": [
                {"id": "changed", "type": "wait", "config": {"seconds": 0}},
            ],
        },
    )
    assert status == 200
    finished = wait_exec(api, running["id"])
    assert finished["status"] == "SUCCEEDED"
    assert stage(finished, "deploy")["outputs"]["image"] == "shop:3"
    assert [s["id"] for s in finished["stages"]] == ["delay", "deploy"]


def test_parallel_branches_join_conditions_and_expression_failure(api):
    create_app(api, "shop", lb=False, fw=False)
    pipeline = create_pipeline(
        api,
        "shop",
        {
            "name": "dag",
            "parameters": [{"name": "flag", "type": "boolean", "default": False}],
            "stages": [
                {"id": "start", "type": "wait", "config": {"seconds": 0}},
                {"id": "a", "type": "wait", "dependsOn": ["start"], "config": {"seconds": 0.15}},
                {"id": "b", "type": "wait", "dependsOn": ["start"], "config": {"seconds": 0.15}},
                {"id": "join", "type": "wait", "dependsOn": ["a", "b"], "config": {"seconds": 0}},
                {
                    "id": "cond",
                    "type": "wait",
                    "dependsOn": ["join"],
                    "when": "parameters.flag == true",
                    "config": {"seconds": 0},
                },
                {
                    "id": "after",
                    "type": "wait",
                    "dependsOn": ["cond"],
                    "when": '${stages.cond.status == "SKIPPED"}',
                    "config": {"seconds": 0},
                },
            ],
        },
    )
    started = time.monotonic()
    execution = run_pipeline(api, "shop", pipeline["id"])
    done = wait_exec(api, execution["id"])
    elapsed = time.monotonic() - started
    assert done["status"] == "SUCCEEDED", done
    assert elapsed < 0.29, f"parallel branches did not overlap (elapsed {elapsed:.3f}s)"
    a, b = stage(done, "a"), stage(done, "b")
    assert a["startedAt"] <= b["finishedAt"] and b["startedAt"] <= a["finishedAt"]
    assert stage(done, "join")["status"] == "SUCCEEDED"
    assert stage(done, "cond")["status"] == "SKIPPED"
    assert stage(done, "after")["status"] == "SUCCEEDED"

    execution_true = run_pipeline(api, "shop", pipeline["id"], {"flag": True})
    done_true = wait_exec(api, execution_true["id"])
    assert done_true["status"] == "SUCCEEDED"
    assert stage(done_true, "cond")["status"] == "SUCCEEDED"
    assert stage(done_true, "after")["status"] == "SKIPPED"

    failing = create_pipeline(
        api,
        "shop",
        {
            "name": "expr-fail",
            "stages": [
                {
                    "id": "bad",
                    "type": "wait",
                    "when": "parameters.missing == 1",
                    "config": {"seconds": 0},
                },
                {"id": "after", "type": "wait", "dependsOn": ["bad"], "config": {"seconds": 0}},
            ],
        },
    )
    execution_bad = run_pipeline(api, "shop", failing["id"])
    done_bad = wait_exec(api, execution_bad["id"])
    assert done_bad["status"] == "FAILED"
    assert stage(done_bad, "bad")["status"] == "FAILED"
    assert "unknown property" in stage(done_bad, "bad")["error"]
    assert stage(done_bad, "after")["status"] == "NOT_STARTED"
    assert "unknown property" in (done_bad["error"] or "")


def test_manual_judgment_continue_stop_and_cancel(api):
    create_app(api, "shop", lb=False, fw=False)
    pipeline = create_pipeline(
        api,
        "shop",
        {
            "name": "approval",
            "stages": [
                {"id": "start", "type": "wait", "config": {"seconds": 0}},
                {
                    "id": "judge",
                    "type": "manualJudgment",
                    "dependsOn": ["start"],
                    "config": {
                        "instructions": "Deploy?",
                        "inputOptions": ["ship", "hold"],
                    },
                },
                {"id": "finish", "type": "wait", "dependsOn": ["judge"], "config": {"seconds": 0}},
            ],
        },
    )
    execution = run_pipeline(api, "shop", pipeline["id"])
    waiting = wait_stage(api, execution["id"], "judge", "WAITING")
    assert waiting["status"] == "RUNNING"
    assert stage(waiting, "finish")["status"] == "NOT_STARTED"
    status, payload = call(
        api,
        "POST",
        f"/api/v1/executions/{execution['id']}/stages/judge/continue",
        {"inputs": {"decision": "maybe"}},
    )
    assert status == 422
    status, payload = call(
        api,
        "POST",
        f"/api/v1/executions/{execution['id']}/stages/judge/continue",
        {"inputs": {"decision": "ship"}},
    )
    assert status == 200
    judge = stage(payload, "judge")
    assert judge["status"] == "SUCCEEDED"
    assert judge["outputs"] == {"decision": "continue", "inputs": {"decision": "ship"}}
    done = wait_exec(api, execution["id"])
    assert done["status"] == "SUCCEEDED" and stage(done, "finish")["status"] == "SUCCEEDED"

    execution2 = run_pipeline(api, "shop", pipeline["id"])
    wait_stage(api, execution2["id"], "judge", "WAITING")
    status, payload = call(
        api,
        "POST",
        f"/api/v1/executions/{execution2['id']}/stages/judge/stop",
        {"inputs": {"decision": "hold"}},
    )
    assert status == 200 and payload["status"] == "TERMINATED"
    judge2 = stage(payload, "judge")
    assert judge2["status"] == "TERMINATED" and judge2["outputs"]["decision"] == "stop"
    assert stage(payload, "finish")["status"] == "TERMINATED"
    assert "manual judgment stopped" in (payload["error"] or "")
    status, payload = call(
        api,
        "POST",
        f"/api/v1/executions/{execution2['id']}/stages/judge/continue",
        {},
    )
    assert status == 409

    slow = create_pipeline(
        api,
        "shop",
        {
            "name": "slow",
            "stages": [
                {"id": "wait", "type": "wait", "config": {"seconds": 3}},
                {
                    "id": "judge",
                    "type": "manualJudgment",
                    "dependsOn": ["wait"],
                    "config": {"instructions": "Never reached"},
                },
            ],
        },
    )
    execution3 = run_pipeline(api, "shop", slow["id"])
    wait_stage(api, execution3["id"], "wait", "RUNNING")
    status, payload = call(api, "POST", f"/api/v1/executions/{execution3['id']}/cancel", {})
    assert status == 200 and payload["status"] == "TERMINATED"
    assert all(s["status"] == "TERMINATED" for s in payload["stages"])
    time.sleep(0.15)
    status, again = call(api, "GET", f"/api/v1/executions/{execution3['id']}")
    assert again["status"] == "TERMINATED"
    status, payload = call(api, "POST", f"/api/v1/executions/{execution3['id']}/cancel", {})
    assert status == 409


def test_webhook_triggers_stages_and_retries(api, hook_server):
    port, handler = hook_server
    create_app(api, "shop", lb=False, fw=False)
    ok_pipeline = create_pipeline(
        api,
        "shop",
        {
            "name": "hook-ok",
            "parameters": [{"name": "ping", "required": True}],
            "triggers": [{"type": "webhook"}],
            "stages": [
                {
                    "id": "hook",
                    "type": "webhook",
                    "config": {
                        "url": f"http://127.0.0.1:{port}/ok",
                        "method": "POST",
                        "headers": {"X-Test": "v-${parameters.ping}"},
                        "body": {"ping": "${parameters.ping}"},
                        "timeoutSeconds": 3,
                    },
                }
            ],
        },
    )
    token = ok_pipeline["triggers"][0]["token"]
    status, execution = call(api, "POST", f"/api/v1/webhooks/{token}", {"ping": "hello"})
    assert status == 202, execution
    assert execution["trigger"]["type"] == "webhook"
    done = wait_exec(api, execution["id"])
    assert done["status"] == "SUCCEEDED", done
    out = stage(done, "hook")["outputs"]
    assert out["status"] == 200 and out["attempts"] == 1 and '"ok":true' in out["body"]
    request = handler.requests[-1]
    assert request["path"] == "/ok"
    assert request["headers"]["x-test"] == "v-hello"
    assert json.loads(request["body"]) == {"ping": "hello"}
    assert request["headers"]["idempotency-key"] == f"{execution['id']}:hook"

    status, payload = call(api, "POST", "/api/v1/webhooks/unknown-token", {})
    assert status == 404
    status, payload = call(api, "POST", f"/api/v1/webhooks/{token}", {})
    assert status == 422
    status, payload = call(api, "POST", f"/api/v1/webhooks/{token}", {"ping": "x", "extra": 1})
    assert status == 422

    disabled_trigger = create_pipeline(
        api,
        "shop",
        {
            "name": "disabled-trigger",
            "triggers": [{"type": "webhook", "enabled": False, "token": "D" * 24}],
            "stages": [{"id": "wait", "type": "wait", "config": {"seconds": 0}}],
        },
    )
    status, payload = call(api, "POST", f"/api/v1/webhooks/{'D' * 24}", {})
    assert status == 404
    call(api, "POST", f"/api/v1/applications/shop/pipelines/{ok_pipeline['id']}/disable", {})
    status, payload = call(api, "POST", f"/api/v1/webhooks/{token}", {"ping": "hello"})
    assert status == 409
    call(api, "POST", f"/api/v1/applications/shop/pipelines/{ok_pipeline['id']}/enable", {})

    concurrent = create_pipeline(
        api,
        "shop",
        {
            "name": "serialized",
            "allowConcurrentExecutions": False,
            "stages": [{"id": "wait", "type": "wait", "config": {"seconds": 0.3}}],
        },
    )
    first = run_pipeline(api, "shop", concurrent["id"])
    status, payload = call(
        api, "POST", f"/api/v1/applications/shop/pipelines/{concurrent['id']}/runs", {}
    )
    assert status == 409 and "already has a running execution" in payload["error"]["message"]
    assert wait_exec(api, first["id"])["status"] == "SUCCEEDED"
    run_pipeline(api, "shop", concurrent["id"])

    flaky = create_pipeline(
        api,
        "shop",
        {
            "name": "flaky-hook",
            "stages": [
                {
                    "id": "hook",
                    "type": "webhook",
                    "config": {
                        "url": f"http://127.0.0.1:{port}/flaky",
                        "retries": 1,
                        "retryDelaySeconds": 0,
                        "timeoutSeconds": 3,
                    },
                }
            ],
        },
    )
    flaky_exec = run_pipeline(api, "shop", flaky["id"])
    flaky_done = wait_exec(api, flaky_exec["id"])
    assert flaky_done["status"] == "SUCCEEDED"
    assert stage(flaky_done, "hook")["outputs"]["attempts"] == 2

    redirect = create_pipeline(
        api,
        "shop",
        {
            "name": "redirect-hook",
            "stages": [
                {
                    "id": "hook",
                    "type": "webhook",
                    "config": {"url": f"http://127.0.0.1:{port}/redirect", "timeoutSeconds": 3},
                }
            ],
        },
    )
    redirect_done = wait_exec(api, run_pipeline(api, "shop", redirect["id"])["id"])
    assert redirect_done["status"] == "SUCCEEDED"
    assert stage(redirect_done, "hook")["outputs"]["status"] == 302

    bad = create_pipeline(
        api,
        "shop",
        {
            "name": "bad-hook",
            "stages": [
                {
                    "id": "hook",
                    "type": "webhook",
                    "config": {
                        "url": f"http://127.0.0.1:{port}/bad",
                        "retries": 2,
                        "retryDelaySeconds": 0,
                        "timeoutSeconds": 3,
                    },
                }
            ],
        },
    )
    bad_done = wait_exec(api, run_pipeline(api, "shop", bad["id"])["id"])
    assert bad_done["status"] == "FAILED"
    assert "HTTP 404" in stage(bad_done, "hook")["error"]
    assert sum(1 for r in handler.requests if r["path"] == "/bad") == 1

    always = create_pipeline(
        api,
        "shop",
        {
            "name": "always500-hook",
            "stages": [
                {
                    "id": "hook",
                    "type": "webhook",
                    "config": {
                        "url": f"http://127.0.0.1:{port}/always500",
                        "retries": 1,
                        "retryDelaySeconds": 0,
                        "timeoutSeconds": 3,
                    },
                }
            ],
        },
    )
    always_done = wait_exec(api, run_pipeline(api, "shop", always["id"])["id"])
    assert always_done["status"] == "FAILED"
    assert "after 2 attempt" in stage(always_done, "hook")["error"]
    assert sum(1 for r in handler.requests if r["path"] == "/always500") == 2


def test_cron_trigger_deterministic_and_skips(api, server):
    create_app(api, "shop", lb=False, fw=False)
    pipeline = create_pipeline(
        api,
        "shop",
        {
            "name": "nightly",
            "triggers": [{"type": "cron", "schedule": "0 0 1 1 *"}],
            "stages": [{"id": "wait", "type": "wait", "config": {"seconds": 0}}],
        },
    )
    executor = server.executor
    first_ids = executor.tick_cron(datetime(2030, 1, 1, 0, 0, tzinfo=timezone.utc))
    assert len(first_ids) == 1
    assert executor.tick_cron(datetime(2030, 1, 1, 0, 0, 30, tzinfo=timezone.utc)) == []
    assert executor.tick_cron(datetime(2030, 1, 1, 0, 1, tzinfo=timezone.utc)) == []
    second_ids = executor.tick_cron(datetime(2031, 1, 1, 0, 0, tzinfo=timezone.utc))
    assert len(second_ids) == 1
    assert wait_exec(api, first_ids[0])["status"] == "SUCCEEDED"
    assert wait_exec(api, second_ids[0])["status"] == "SUCCEEDED"
    status, payload = call(api, "GET", f"/api/v1/applications/shop/executions?pipelineId={pipeline['id']}")
    assert status == 200 and len(payload["executions"]) == 2

    missing = create_pipeline(
        api,
        "shop",
        {
            "name": "cron-missing-param",
            "parameters": [{"name": "image", "required": True}],
            "triggers": [{"type": "cron", "schedule": "0 0 2 1 *"}],
            "stages": [{"id": "wait", "type": "wait", "config": {"seconds": 0}}],
        },
    )
    assert executor.tick_cron(datetime(2032, 1, 2, 0, 0, tzinfo=timezone.utc)) == []
    status, audit = call(api, "GET", "/api/v1/applications/shop/audit?limit=100")
    assert any(
        e["operation"] == "cron.skipped" and e["details"].get("pipelineId") == missing["id"]
        for e in audit["events"]
    )

    call(api, "POST", f"/api/v1/applications/shop/pipelines/{pipeline['id']}/disable", {})
    assert executor.tick_cron(datetime(2033, 1, 1, 0, 0, tzinfo=timezone.utc)) == []


def test_restart_recovery_manual_judgment(tmp_path):
    db_path = tmp_path / "restart.db"
    srv1 = MiniSpinnakerServer(
        host="127.0.0.1", port=0, db_path=db_path, health_delay=0.03, poll_interval=0.005
    )
    srv1.start_background()
    client1 = RawClient(srv1.port)
    try:
        status, _ = client1.request("POST", "/api/v1/applications", {"name": "shop"})
        assert status == 201
        status, pipeline = client1.request(
            "POST",
            "/api/v1/applications/shop/pipelines",
            {
                "name": "approval",
                "stages": [
                    {"id": "judge", "type": "manualJudgment", "config": {"instructions": "ok?"}},
                    {"id": "after", "type": "wait", "dependsOn": ["judge"], "config": {"seconds": 0}},
                ],
            },
        )
        assert status == 201
        status, execution = client1.request(
            "POST", f"/api/v1/applications/shop/pipelines/{pipeline['id']}/runs", {}
        )
        assert status == 202
        exec_id = execution["id"]
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline:
            status, view = client1.request("GET", f"/api/v1/executions/{exec_id}")
            if status == 200 and stage(view, "judge")["status"] == "WAITING":
                break
            time.sleep(0.02)
        else:
            raise AssertionError("manual judgment never became WAITING")
    finally:
        srv1.shutdown()

    srv2 = MiniSpinnakerServer(
        host="127.0.0.1", port=0, db_path=db_path, health_delay=0.03, poll_interval=0.005
    )
    srv2.start_background()
    client2 = RawClient(srv2.port)
    try:
        status, view = client2.request("GET", f"/api/v1/executions/{exec_id}")
        assert status == 200 and view["status"] == "RUNNING"
        assert stage(view, "judge")["status"] == "WAITING"
        status, view = client2.request(
            "POST", f"/api/v1/executions/{exec_id}/stages/judge/continue", {}
        )
        assert status == 200
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline:
            status, view = client2.request("GET", f"/api/v1/executions/{exec_id}")
            if view["status"] != "RUNNING":
                break
            time.sleep(0.02)
        assert view["status"] == "SUCCEEDED", view
    finally:
        srv2.shutdown()


def test_restart_recovery_running_deploy_is_idempotent(tmp_path):
    db_path = tmp_path / "deploy_restart.db"
    srv1 = MiniSpinnakerServer(
        host="127.0.0.1", port=0, db_path=db_path, health_delay=0.4, poll_interval=0.005
    )
    srv1.start_background()
    client1 = RawClient(srv1.port)
    sg_id = None
    try:
        assert client1.request("POST", "/api/v1/applications", {"name": "shop"})[0] == 201
        assert (
            client1.request(
                "POST",
                "/api/v1/applications/shop/load-balancers",
                {"name": "shop-lb", "protocol": "HTTP", "port": 80},
            )[0]
            == 201
        )
        status, pipeline = client1.request(
            "POST",
            "/api/v1/applications/shop/pipelines",
            {
                "name": "deploy",
                "stages": [
                    {
                        "id": "deploy",
                        "type": "deploy",
                        "config": {
                            "cluster": "web",
                            "image": "shop:1",
                            "capacity": {"min": 1, "max": 3, "desired": 1},
                            "loadBalancer": "shop-lb",
                            "strategy": "none",
                            "healthTimeoutSeconds": 6,
                        },
                    }
                ],
            },
        )
        assert status == 201
        status, execution = client1.request(
            "POST", f"/api/v1/applications/shop/pipelines/{pipeline['id']}/runs", {}
        )
        assert status == 202
        exec_id = execution["id"]
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline:
            groups = srv1.cloud.list_server_groups("shop")
            if groups:
                sg_id = groups[0]["id"]
                break
            time.sleep(0.01)
        assert sg_id is not None
    finally:
        srv1.shutdown()

    srv2 = MiniSpinnakerServer(
        host="127.0.0.1", port=0, db_path=db_path, health_delay=0.02, poll_interval=0.005
    )
    srv2.start_background()
    client2 = RawClient(srv2.port)
    try:
        deadline = time.monotonic() + 6
        view = None
        while time.monotonic() < deadline:
            status, view = client2.request("GET", f"/api/v1/executions/{exec_id}")
            if status == 200 and view["status"] != "RUNNING":
                break
            time.sleep(0.03)
        assert view is not None and view["status"] == "SUCCEEDED", view
        groups = srv2.cloud.list_server_groups("shop")
        assert len(groups) == 1 and groups[0]["id"] == sg_id
        assert groups[0]["health"] == "HEALTHY"
        status, audit = client2.request("GET", "/api/v1/applications/shop/audit?limit=100")
        deployed = [e for e in audit["events"] if e["operation"] == "server_group.deployed"]
        assert len(deployed) == 1
    finally:
        srv2.shutdown()
