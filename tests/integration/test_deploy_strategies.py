import http.client
import json
import time

from mini_spinnaker.server import MiniSpinnakerServer


def call(api, method, path, body=None):
    status, payload, _ = api.request(method, path, body)
    return status, payload


def wait_exec(api, exec_id, timeout=6.0):
    deadline = time.monotonic() + timeout
    last = None
    while time.monotonic() < deadline:
        status, payload = call(api, "GET", f"/api/v1/executions/{exec_id}")
        assert status == 200, payload
        last = payload
        if payload["status"] != "RUNNING":
            return payload
        time.sleep(0.02)
    raise AssertionError(f"execution did not finish: {last}")


def stage(execution, stage_id):
    return next(s for s in execution["stages"] if s["id"] == stage_id)


def create_app(api):
    assert call(api, "POST", "/api/v1/applications", {"name": "shop"})[0] == 201
    assert (
        call(
            api,
            "POST",
            "/api/v1/applications/shop/load-balancers",
            {"name": "shop-lb", "protocol": "HTTP", "port": 80, "healthCheckPath": "/"},
        )[0]
        == 201
    )
    assert (
        call(
            api,
            "POST",
            "/api/v1/applications/shop/firewalls",
            {"name": "shop-fw", "rules": [{"cidr": "0.0.0.0/0", "protocol": "tcp", "portRange": "80"}]},
        )[0]
        == 201
    )


def create_pipeline(api, body):
    status, payload = call(api, "POST", "/api/v1/applications/shop/pipelines", body)
    assert status == 201, payload
    return payload


def run_pipeline(api, pipeline_id, parameters=None):
    body = {} if parameters is None else {"parameters": parameters}
    status, payload = call(
        api, "POST", f"/api/v1/applications/shop/pipelines/{pipeline_id}/runs", body
    )
    assert status == 202, payload
    return payload


def deploy_pipeline(name, strategy):
    return {
        "name": name,
        "parameters": [{"name": "image", "default": "shop:1"}],
        "stages": [
            {
                "id": "deploy",
                "type": "deploy",
                "config": {
                    "cluster": "web",
                    "image": "${parameters.image}",
                    "capacity": {"min": 1, "max": 5, "desired": 1},
                    "loadBalancer": "shop-lb",
                    "firewall": "shop-fw",
                    "strategy": strategy,
                    "healthTimeoutSeconds": 4,
                },
            }
        ],
    }


def live_groups(api):
    status, payload = call(api, "GET", "/api/v1/applications/shop/clusters")
    assert status == 200, payload
    if not payload["clusters"]:
        return []
    return payload["clusters"][0]["serverGroups"]


def route(api):
    status, payload = call(api, "GET", "/api/v1/applications/shop/load-balancers/shop-lb/route")
    assert status == 200, payload
    return payload


def test_highlander_replaces_and_destroys_old_server_group(api):
    create_app(api)
    pipeline = create_pipeline(api, deploy_pipeline("highlander", "highlander"))
    first = wait_exec(api, run_pipeline(api, pipeline["id"], {"image": "shop:1"})["id"])
    assert first["status"] == "SUCCEEDED", first
    v1_id = stage(first, "deploy")["outputs"]["serverGroupId"]
    assert stage(first, "deploy")["outputs"]["strategy"] == "highlander"
    groups = live_groups(api)
    assert len(groups) == 1 and groups[0]["id"] == v1_id and groups[0]["enabled"]

    second = wait_exec(api, run_pipeline(api, pipeline["id"], {"image": "shop:2"})["id"])
    assert second["status"] == "SUCCEEDED", second
    out = stage(second, "deploy")["outputs"]
    v2_id = out["serverGroupId"]
    assert out["strategy"] == "highlander" and v1_id in out["replacedServerGroupIds"]
    assert out["enabled"] is True and out["health"] == "HEALTHY"
    groups = live_groups(api)
    assert len(groups) == 1 and groups[0]["id"] == v2_id and groups[0]["image"] == "shop:2"
    status, old = call(api, "GET", f"/api/v1/applications/shop/server-groups/{v1_id}")
    assert status == 200 and old["destroyed"] is True and old["status"] == "DESTROYED"
    assert route(api)["routes"] == [
        {
            "serverGroupId": v2_id,
            "name": out["serverGroupName"],
            "cluster": "web",
            "image": "shop:2",
            "healthyInstances": 1,
            "totalInstances": 1,
            "trafficPercent": 100.0,
        }
    ]

    status, audit = call(api, "GET", "/api/v1/applications/shop/audit?limit=500")
    events = audit["events"]
    enabled_v2 = next(
        e["seq"]
        for e in events
        if e["operation"] == "server_group.enabled" and e["details"].get("serverGroupId") == v2_id
    )
    disabled_v1 = next(
        e["seq"]
        for e in events
        if e["operation"] == "server_group.disabled" and e["details"].get("serverGroupId") == v1_id
    )
    destroyed_v1 = next(
        e["seq"]
        for e in events
        if e["operation"] == "server_group.destroyed" and e["details"].get("serverGroupId") == v1_id
    )
    assert enabled_v2 < disabled_v1 < destroyed_v1


def test_redblack_keeps_old_for_safe_rollback(api):
    create_app(api)
    pipeline = create_pipeline(api, deploy_pipeline("redblack", "redblack"))
    v1_exec = wait_exec(api, run_pipeline(api, pipeline["id"], {"image": "shop:1"})["id"])
    assert v1_exec["status"] == "SUCCEEDED"
    v1_id = stage(v1_exec, "deploy")["outputs"]["serverGroupId"]
    v2_exec = wait_exec(api, run_pipeline(api, pipeline["id"], {"image": "shop:2"})["id"])
    assert v2_exec["status"] == "SUCCEEDED"
    v2_out = stage(v2_exec, "deploy")["outputs"]
    v2_id = v2_out["serverGroupId"]
    assert v2_out["strategy"] == "redblack"
    assert v2_out["disabledServerGroupIds"] == [v1_id]

    groups = {g["id"]: g for g in live_groups(api)}
    assert set(groups) == {v1_id, v2_id}
    assert groups[v2_id]["enabled"] is True and groups[v2_id]["health"] == "HEALTHY"
    assert groups[v1_id]["enabled"] is False and groups[v1_id]["health"] == "HEALTHY"
    assert groups[v1_id]["destroyed"] is False
    assert route(api)["routes"][0]["serverGroupId"] == v2_id
    status, audit = call(api, "GET", "/api/v1/applications/shop/audit?limit=500")
    enabled_v2 = next(
        e["seq"]
        for e in audit["events"]
        if e["operation"] == "server_group.enabled" and e["details"].get("serverGroupId") == v2_id
    )
    disabled_v1 = next(
        e["seq"]
        for e in audit["events"]
        if e["operation"] == "server_group.disabled" and e["details"].get("serverGroupId") == v1_id
    )
    assert enabled_v2 < disabled_v1

    rollback_pipeline = create_pipeline(
        api,
        {
            "name": "rollback",
            "stages": [
                {
                    "id": "rollback",
                    "type": "rollback",
                    "config": {"cluster": "web", "timeoutSeconds": 4},
                }
            ],
        },
    )
    rb_exec = wait_exec(api, run_pipeline(api, rollback_pipeline["id"])["id"])
    assert rb_exec["status"] == "SUCCEEDED", rb_exec
    rb_out = stage(rb_exec, "rollback")["outputs"]
    assert rb_out["targetServerGroupId"] == v1_id
    assert rb_out["disabledServerGroupIds"] == [v2_id]
    groups = {g["id"]: g for g in live_groups(api)}
    assert groups[v1_id]["enabled"] is True and groups[v2_id]["enabled"] is False
    assert route(api)["routes"][0]["serverGroupId"] == v1_id
    assert route(api)["routes"][0]["trafficPercent"] == 100.0

    status, audit = call(api, "GET", "/api/v1/applications/shop/audit?limit=500")
    events = audit["events"]
    start_seq = next(
        e["seq"]
        for e in events
        if e["operation"] == "rollback.started"
        and e["details"].get("targetServerGroupId") == v1_id
    )
    tail = [e for e in events if e["seq"] > start_seq]
    ops = [e["operation"] for e in tail]
    routed_idx = ops.index("rollback.target_routed")
    disabled_idx = next(
        i
        for i, e in enumerate(tail)
        if e["operation"] == "server_group.disabled"
        and e["details"].get("reason") == "rollback"
        and e["details"].get("serverGroupId") == v2_id
    )
    completed_idx = ops.index("rollback.completed")
    assert routed_idx < disabled_idx < completed_idx

    # Rolling back again returns traffic to the other retained server group.
    rb_exec2 = wait_exec(api, run_pipeline(api, rollback_pipeline["id"])["id"])
    assert rb_exec2["status"] == "SUCCEEDED"
    assert stage(rb_exec2, "rollback")["outputs"]["targetServerGroupId"] == v2_id
    groups = {g["id"]: g for g in live_groups(api)}
    assert groups[v2_id]["enabled"] is True and groups[v1_id]["enabled"] is False


def test_unhealthy_new_group_leaves_old_traffic_untouched(tmp_path):
    server = MiniSpinnakerServer(
        host="127.0.0.1",
        port=0,
        db_path=tmp_path / "unhealthy.db",
        health_delay=0.5,
        poll_interval=0.005,
    )
    server.start_background()
    conn_info = ("127.0.0.1", server.port)

    def req(method, path, body=None):
        conn = http.client.HTTPConnection(*conn_info, timeout=20)
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Content-Type": "application/json"} if data is not None else {}
        try:
            conn.request(method, path, body=data, headers=headers)
            resp = conn.getresponse()
            raw = resp.read()
            return resp.status, json.loads(raw) if raw else None
        finally:
            conn.close()

    try:
        assert req("POST", "/api/v1/applications", {"name": "shop"})[0] == 201
        assert (
            req(
                "POST",
                "/api/v1/applications/shop/load-balancers",
                {"name": "shop-lb", "protocol": "HTTP", "port": 80},
            )[0]
            == 201
        )
        status, pipeline = req(
            "POST",
            "/api/v1/applications/shop/pipelines",
            {
                "name": "rb",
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
                            "strategy": "redblack",
                            "healthTimeoutSeconds": 5,
                        },
                    }
                ],
            },
        )
        assert status == 201
        status, exec1 = req(
            "POST", f"/api/v1/applications/shop/pipelines/{pipeline['id']}/runs", {"parameters": {"image": "shop:1"}}
        )
        assert status == 202
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            _, view = req("GET", f"/api/v1/executions/{exec1['id']}")
            if view["status"] != "RUNNING":
                break
            time.sleep(0.03)
        assert view["status"] == "SUCCEEDED", view
        v1_id = stage(view, "deploy")["outputs"]["serverGroupId"]

        status, exec2 = req(
            "POST", f"/api/v1/applications/shop/pipelines/{pipeline['id']}/runs", {"parameters": {"image": "shop:2"}}
        )
        assert status == 202
        v2_id = None
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline:
            groups = server.cloud.list_server_groups("shop")
            new_groups = [g for g in groups if g["id"] != v1_id]
            if new_groups:
                v2_id = new_groups[0]["id"]
                break
            time.sleep(0.01)
        assert v2_id is not None
        status, _ = req(
            "PUT",
            f"/api/v1/applications/shop/server-groups/{v2_id}/health",
            {"healthy": False},
        )
        assert status == 200
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            _, failed = req("GET", f"/api/v1/executions/{exec2['id']}")
            if failed["status"] != "RUNNING":
                break
            time.sleep(0.03)
        assert failed["status"] == "FAILED", failed
        assert "UNHEALTHY" in stage(failed, "deploy")["error"]
        groups = {g["id"]: g for g in server.cloud.list_server_groups("shop")}
        assert groups[v1_id]["enabled"] is True and groups[v1_id]["health"] == "HEALTHY"
        assert groups[v2_id]["enabled"] is False and groups[v2_id]["health"] == "UNHEALTHY"
        route = server.cloud.get_lb_route("shop", "shop-lb")
        assert [r["serverGroupId"] for r in route["routes"]] == [v1_id]
        _, audit = req("GET", "/api/v1/applications/shop/audit?limit=500")
        assert not any(
            e["operation"] == "server_group.disabled"
            and e["details"].get("serverGroupId") == v1_id
            for e in audit["events"]
        )
    finally:
        server.shutdown()


def test_rollback_to_unhealthy_target_fails_without_disabling_current(api):
    create_app(api)
    pipeline = create_pipeline(api, deploy_pipeline("rb", "redblack"))
    v1_exec = wait_exec(api, run_pipeline(api, pipeline["id"], {"image": "shop:1"})["id"])
    v1_id = stage(v1_exec, "deploy")["outputs"]["serverGroupId"]
    v2_exec = wait_exec(api, run_pipeline(api, pipeline["id"], {"image": "shop:2"})["id"])
    v2_id = stage(v2_exec, "deploy")["outputs"]["serverGroupId"]
    status, _ = call(
        api, "PUT", f"/api/v1/applications/shop/server-groups/{v1_id}/health", {"healthy": False}
    )
    assert status == 200

    rollback_pipeline = create_pipeline(
        api,
        {
            "name": "rollback",
            "stages": [
                {
                    "id": "rollback",
                    "type": "rollback",
                    "config": {"cluster": "web", "timeoutSeconds": 2},
                }
            ],
        },
    )
    rb_exec = wait_exec(api, run_pipeline(api, rollback_pipeline["id"])["id"])
    assert rb_exec["status"] == "FAILED"
    assert "UNHEALTHY" in stage(rb_exec, "rollback")["error"]
    groups = {g["id"]: g for g in live_groups(api)}
    assert groups[v2_id]["enabled"] is True and groups[v2_id]["health"] == "HEALTHY"
    assert groups[v1_id]["enabled"] is False and groups[v1_id]["health"] == "UNHEALTHY"
    assert route(api)["routes"][0]["serverGroupId"] == v2_id
    status, audit = call(api, "GET", "/api/v1/applications/shop/audit?limit=500")
    assert any(e["operation"] == "rollback.failed" for e in audit["events"])
    assert any(e["operation"] == "rollback.target_reverted" for e in audit["events"])


def test_resize_disable_enable_destroy_stages(api):
    create_app(api)
    pipeline = create_pipeline(
        api,
        {
            "name": "resource-ops",
            "stages": [
                {
                    "id": "deploy",
                    "type": "deploy",
                    "config": {
                        "cluster": "web",
                        "image": "shop:1",
                        "capacity": {"min": 1, "max": 5, "desired": 1},
                        "loadBalancer": "shop-lb",
                        "strategy": "redblack",
                        "healthTimeoutSeconds": 4,
                    },
                },
                {
                    "id": "grow",
                    "type": "resizeServerGroup",
                    "dependsOn": ["deploy"],
                    "config": {
                        "cluster": "web",
                        "selector": "newest",
                        "capacity": {"min": 1, "max": 5, "desired": 2},
                    },
                },
                {
                    "id": "settle",
                    "type": "wait",
                    "dependsOn": ["grow"],
                    "config": {"seconds": 0.2},
                },
                {
                    "id": "off",
                    "type": "disableServerGroup",
                    "dependsOn": ["settle"],
                    "config": {"cluster": "web", "selector": "current"},
                },
                {
                    "id": "on",
                    "type": "enableServerGroup",
                    "dependsOn": ["off"],
                    "config": {"cluster": "web", "selector": "newest"},
                },
                {
                    "id": "gone",
                    "type": "destroyServerGroup",
                    "dependsOn": ["on"],
                    "config": {"cluster": "web", "selector": "newest"},
                },
            ],
        },
    )
    execution = wait_exec(api, run_pipeline(api, pipeline["id"])["id"])
    assert execution["status"] == "SUCCEEDED", execution
    sg_id = stage(execution, "grow")["outputs"]["serverGroupId"]
    assert stage(execution, "grow")["outputs"]["capacity"] == {"min": 1, "max": 5, "desired": 2}
    assert stage(execution, "off")["outputs"]["enabled"] is False
    assert stage(execution, "on")["outputs"]["enabled"] is True
    assert stage(execution, "gone")["outputs"]["status"] == "DESTROYED"
    status, sg = call(api, "GET", f"/api/v1/applications/shop/server-groups/{sg_id}")
    assert status == 200 and sg["status"] == "DESTROYED"
    assert live_groups(api) == []


def test_failure_stops_downstream_but_running_sibling_settles(api):
    status, _ = call(api, "POST", "/api/v1/applications", {"name": "shop"})
    assert status == 201
    pipeline = create_pipeline(
        api,
        {
            "name": "sibling-failure",
            "stages": [
                {"id": "slow", "type": "wait", "config": {"seconds": 0.25}},
                {
                    "id": "bad",
                    "type": "wait",
                    "when": "parameters.missing == 1",
                    "config": {"seconds": 0},
                },
                {
                    "id": "join",
                    "type": "wait",
                    "dependsOn": ["slow", "bad"],
                    "config": {"seconds": 0},
                },
            ],
        },
    )
    started = time.monotonic()
    execution = run_pipeline(api, pipeline["id"])
    done = wait_exec(api, execution["id"])
    elapsed = time.monotonic() - started
    assert done["status"] == "FAILED"
    assert elapsed >= 0.2
    assert stage(done, "slow")["status"] == "SUCCEEDED"
    assert stage(done, "bad")["status"] == "FAILED"
    assert stage(done, "join")["status"] == "NOT_STARTED"
