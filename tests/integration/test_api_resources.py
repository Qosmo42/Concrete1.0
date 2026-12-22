import time

import pytest

from mini_spinnaker.config import MAX_REQUEST_BYTES
from mini_spinnaker.errors import ConfigError
from mini_spinnaker.server import MiniSpinnakerServer


def call(api, method, path, body=None):
    status, payload, headers = api.request(method, path, body)
    return status, payload


def create_base(api):
    assert call(api, "POST", "/api/v1/applications", {"name": "shop", "displayName": "Shop"})[0] == 201
    status, payload = call(
        api,
        "POST",
        "/api/v1/applications/shop/load-balancers",
        {"name": "shop-lb", "protocol": "HTTP", "port": 80, "healthCheckPath": "/health"},
    )
    assert status == 201, payload
    status, payload = call(
        api,
        "POST",
        "/api/v1/applications/shop/firewalls",
        {
            "name": "shop-fw",
            "rules": [{"cidr": "0.0.0.0/0", "protocol": "tcp", "portRange": "80"}],
        },
    )
    assert status == 201, payload


def wait_for_health(api, app, sg_id, timeout=3.0):
    deadline = time.monotonic() + timeout
    last = None
    while time.monotonic() < deadline:
        status, sg = call(api, "GET", f"/api/v1/applications/{app}/server-groups/{sg_id}")
        assert status == 200
        last = sg
        if sg["health"] == "HEALTHY":
            return sg
        time.sleep(0.02)
    raise AssertionError(f"server group did not become healthy: {last}")


def test_health_routing_errors_and_limits(api):
    status, payload = call(api, "GET", "/api/v1/health")
    assert status == 200 and payload["status"] == "ok" and payload["service"] == "mini-spinnaker"
    status, payload = call(api, "GET", "/api/v1/nope")
    assert status == 404 and payload["error"]["code"] == "NOT_FOUND"
    status, payload = call(api, "DELETE", "/api/v1/health")
    assert status == 405 and payload["error"]["code"] == "METHOD_NOT_ALLOWED"
    status, payload = call(api, "POST", "/api/v1/applications", {"name": "bad name"})
    assert status == 422 and payload["error"]["code"] == "VALIDATION_ERROR"

    status, payload, _ = api.request_raw(
        "POST", "/api/v1/applications", data=b"{not-json", headers={"Content-Type": "application/json"}
    )
    assert status == 400 and payload["error"]["code"] == "BAD_REQUEST"
    status, payload, _ = api.request_raw(
        "POST", "/api/v1/applications", data=b"[]", headers={"Content-Type": "application/json"}
    )
    assert status == 422
    # Advertise an oversized body without streaming 1 MB; the server must reject on Content-Length.
    status, payload, _ = api.request_raw(
        "POST",
        "/api/v1/applications",
        data=None,
        headers={
            "Content-Type": "application/json",
            "Content-Length": str(MAX_REQUEST_BYTES + 1),
        },
    )
    assert status == 413 and payload["error"]["code"] == "PAYLOAD_TOO_LARGE"


def test_application_crud_and_delete_guard(api, server):
    status, app = call(
        api, "POST", "/api/v1/applications", {"name": "shop", "displayName": "Shop", "description": "demo"}
    )
    assert status == 201 and app["name"] == "shop" and app["displayName"] == "Shop"
    status, payload = call(api, "POST", "/api/v1/applications", {"name": "shop"})
    assert status == 409 and payload["error"]["code"] == "CONFLICT"
    status, payload = call(api, "POST", "/api/v1/applications", {"name": "shop", "bogus": 1})
    assert status == 422

    status, payload = call(api, "GET", "/api/v1/applications")
    assert status == 200 and [a["name"] for a in payload["applications"]] == ["shop"]
    status, payload = call(api, "GET", "/api/v1/applications/shop")
    assert status == 200 and payload["description"] == "demo"
    status, payload = call(api, "GET", "/api/v1/applications/missing")
    assert status == 404

    server.store.insert_execution_record(
        execution_id="ex_active",
        application="shop",
        pipeline_id="pl_1",
        pipeline_name="deploy",
        status="RUNNING",
        trigger={},
        parameters={},
        state={},
    )
    status, payload = call(api, "DELETE", "/api/v1/applications/shop")
    assert status == 409 and "running" in payload["error"]["message"]
    server.store.update_execution_record("ex_active", status="SUCCEEDED")
    status, payload = call(api, "DELETE", "/api/v1/applications/shop")
    assert status == 200 and payload == {"deleted": "shop"}
    status, payload = call(api, "GET", "/api/v1/applications/shop")
    assert status == 404


def test_load_balancer_and_firewall_api(api, server):
    create_base(api)
    status, payload = call(api, "GET", "/api/v1/applications/shop/load-balancers")
    assert status == 200 and [lb["name"] for lb in payload["loadBalancers"]] == ["shop-lb"]
    status, payload = call(api, "GET", "/api/v1/applications/shop/load-balancers/shop-lb")
    assert status == 200 and payload["port"] == 80
    status, payload = call(
        api, "POST", "/api/v1/applications/shop/load-balancers", {"name": "shop-lb", "protocol": "HTTP", "port": 81}
    )
    assert status == 409
    status, payload = call(
        api, "POST", "/api/v1/applications/shop/load-balancers", {"name": "bad", "protocol": "FTP", "port": 21}
    )
    assert status == 422
    status, payload = call(api, "GET", "/api/v1/applications/shop/load-balancers/shop-lb/route")
    assert status == 200 and payload["routes"] == [] and payload["totalHealthyInstances"] == 0

    status, payload = call(api, "GET", "/api/v1/applications/shop/firewalls")
    assert status == 200 and [fw["name"] for fw in payload["firewalls"]] == ["shop-fw"]
    status, payload = call(api, "GET", "/api/v1/applications/shop/firewalls/shop-fw")
    assert status == 200 and payload["rules"][0]["portRange"] == "80"
    status, payload = call(
        api, "POST", "/api/v1/applications/shop/firewalls", {"name": "shop-fw", "rules": [{"cidr": "0.0.0.0/0"}]}
    )
    assert status == 409
    status, payload = call(api, "DELETE", "/api/v1/applications/shop/firewalls/shop-fw")
    assert status == 200

    sg = server.cloud.create_server_group(
        "shop",
        "web",
        "shop:1",
        {"min": 1, "max": 3, "desired": 1},
        load_balancer="shop-lb",
    )
    status, payload = call(api, "DELETE", "/api/v1/applications/shop/load-balancers/shop-lb")
    assert status == 409 and "referenced" in payload["error"]["message"]
    server.cloud.destroy_server_group("shop", sg["id"])
    status, payload = call(api, "DELETE", "/api/v1/applications/shop/load-balancers/shop-lb")
    assert status == 200


def test_cluster_server_group_actions_and_audit(api, server):
    create_base(api)
    sg = server.cloud.create_server_group(
        "shop",
        "web",
        "shop:1",
        {"min": 1, "max": 5, "desired": 2},
        load_balancer="shop-lb",
        firewall="shop-fw",
    )
    sg = wait_for_health(api, "shop", sg["id"])

    status, payload = call(api, "GET", "/api/v1/applications/shop/clusters")
    assert status == 200 and payload["clusters"][0]["cluster"] == "web"
    assert payload["clusters"][0]["serverGroups"][0]["id"] == sg["id"]
    status, payload = call(api, "GET", "/api/v1/applications/shop/server-groups?cluster=web")
    assert status == 200 and len(payload["serverGroups"]) == 1

    status, payload = call(api, "PUT", f"/api/v1/applications/shop/server-groups/{sg['id']}/health", {"healthy": False})
    assert status == 200 and payload["health"] == "UNHEALTHY"
    status, payload = call(api, "POST", f"/api/v1/applications/shop/server-groups/{sg['id']}/enable", {})
    assert status == 200 and payload["enabled"] is True
    status, payload = call(api, "GET", "/api/v1/applications/shop/load-balancers/shop-lb/route")
    assert payload["routes"] == []
    status, payload = call(api, "PUT", f"/api/v1/applications/shop/server-groups/{sg['id']}/health", {"healthy": True})
    assert status == 200 and payload["health"] == "HEALTHY"
    status, payload = call(api, "GET", "/api/v1/applications/shop/load-balancers/shop-lb/route")
    assert payload["routes"][0]["trafficPercent"] == 100.0

    status, payload = call(
        api,
        "POST",
        f"/api/v1/applications/shop/server-groups/{sg['id']}/resize",
        {"capacity": {"min": 1, "max": 5, "desired": 3}},
    )
    assert status == 200 and payload["capacity"]["desired"] == 3 and len(payload["instances"]) == 3
    wait_for_health(api, "shop", sg["id"])
    status, payload = call(
        api,
        "POST",
        f"/api/v1/applications/shop/server-groups/{sg['id']}/resize",
        {"desired": 2},
    )
    assert status == 200 and len(payload["instances"]) == 2
    status, payload = call(api, "POST", f"/api/v1/applications/shop/server-groups/{sg['id']}/disable", {})
    assert status == 200 and payload["enabled"] is False
    status, payload = call(api, "POST", f"/api/v1/applications/shop/server-groups/{sg['id']}/destroy", {})
    assert status == 200 and payload["status"] == "DESTROYED"
    status, payload = call(api, "GET", "/api/v1/applications/shop/load-balancers/shop-lb/route")
    assert payload["routes"] == []

    status, payload = call(api, "GET", "/api/v1/applications/shop/audit?limit=100")
    assert status == 200
    seqs = [event["seq"] for event in payload["events"]]
    assert seqs == sorted(seqs)
    ops = {event["operation"] for event in payload["events"]}
    assert {"application.created", "server_group.deployed", "server_group.resized", "server_group.destroyed"} <= ops
    status, payload = call(api, "GET", "/api/v1/applications/shop/audit?limit=bad")
    assert status == 422


def test_rollback_http_action(api, server):
    create_base(api)
    v1 = server.cloud.create_server_group(
        "shop", "web", "shop:1", {"min": 1, "max": 3, "desired": 1}, load_balancer="shop-lb"
    )
    wait_for_health(api, "shop", v1["id"])
    status, payload = call(api, "POST", f"/api/v1/applications/shop/server-groups/{v1['id']}/enable", {})
    assert status == 200
    v2 = server.cloud.create_server_group(
        "shop", "web", "shop:2", {"min": 1, "max": 3, "desired": 1}, load_balancer="shop-lb"
    )
    wait_for_health(api, "shop", v2["id"])
    assert call(api, "POST", f"/api/v1/applications/shop/server-groups/{v2['id']}/enable", {})[0] == 200
    assert call(api, "POST", f"/api/v1/applications/shop/server-groups/{v1['id']}/disable", {})[0] == 200

    status, payload = call(api, "POST", "/api/v1/applications/shop/clusters/web/rollback", {})
    assert status == 200
    assert payload["targetServerGroup"]["id"] == v1["id"]
    assert payload["disabledServerGroupIds"] == [v2["id"]]
    status, route = call(api, "GET", "/api/v1/applications/shop/load-balancers/shop-lb/route")
    assert route["routes"][0]["serverGroupId"] == v1["id"]
    status, payload = call(api, "POST", "/api/v1/applications/shop/clusters/web/rollback", {"bad": 1})
    assert status == 422


def test_static_serving_and_bind_guard(api, tmp_path):
    status, payload, headers = api.request_raw("GET", "/")
    assert status == 200
    assert b"Mini Spinnaker" in payload
    assert headers["content-type"].startswith("text/html")
    assert headers.get("x-content-type-options") == "nosniff"
    status, payload, _ = api.request_raw("GET", "/index.html")
    assert status == 200 and b"Mini Spinnaker" in payload
    status, payload, _ = api.request_raw("GET", "/%2e%2e/pyproject.toml")
    assert status == 404
    status, payload, _ = api.request_raw("GET", "/%2e%2e%2fpyproject.toml")
    assert status == 404
    status, payload, _ = api.request_raw("GET", "/missing.js")
    assert status == 404

    db_path = tmp_path / "should_not_exist.db"
    with pytest.raises(ConfigError):
        MiniSpinnakerServer(host="0.0.0.0", port=0, db_path=db_path)
    assert not db_path.exists()
