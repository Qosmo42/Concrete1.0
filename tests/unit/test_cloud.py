from concurrent.futures import ThreadPoolExecutor

import pytest

from mini_spinnaker.errors import (
    ConflictError,
    NotFoundError,
    OperationError,
    ValidationError,
)


def setup_base(cloud):
    cloud.create_application({"name": "shop", "displayName": "Shop"})
    cloud.create_load_balancer(
        "shop",
        {"name": "shop-lb", "protocol": "HTTP", "port": 80, "healthCheckPath": "/health"},
    )
    cloud.create_firewall(
        "shop",
        {
            "name": "shop-fw",
            "rules": [{"cidr": "0.0.0.0/0", "protocol": "tcp", "portRange": "80"}],
        },
    )


def deploy(cloud, image="shop:1", *, cluster="web", desired=2, lb="shop-lb", fw="shop-fw", **kw):
    return cloud.create_server_group(
        "shop",
        cluster,
        image,
        {"min": 1, "max": 10, "desired": desired},
        load_balancer=lb,
        firewall=fw,
        **kw,
    )


def test_application_lb_firewall_crud_and_conflicts(cloud):
    cloud.create_application({"name": "shop", "displayName": "Shop", "description": "demo"})
    with pytest.raises(ConflictError):
        cloud.create_application({"name": "shop"})
    assert cloud.get_application("shop")["displayName"] == "Shop"
    with pytest.raises(NotFoundError):
        cloud.get_application("missing")
    with pytest.raises(ValidationError):
        cloud.create_application({"name": "Bad Name"})

    lb = cloud.create_load_balancer(
        "shop", {"name": "web-lb", "protocol": "HTTP", "port": 80}
    )
    assert lb["healthCheckPath"] == "/"
    with pytest.raises(ConflictError):
        cloud.create_load_balancer("shop", {"name": "web-lb", "protocol": "HTTP", "port": 80})
    with pytest.raises(ValidationError):
        cloud.create_load_balancer("shop", {"name": "bad-lb", "protocol": "HTTP", "port": 0})
    assert cloud.list_load_balancers("shop")[0]["name"] == "web-lb"
    cloud.delete_load_balancer("shop", "web-lb")
    with pytest.raises(NotFoundError):
        cloud.get_load_balancer("shop", "web-lb")

    fw = cloud.create_firewall(
        "shop",
        {"name": "web-fw", "rules": [{"cidr": "0.0.0.0/0", "protocol": "tcp", "portRange": "80"}]},
    )
    assert fw["rules"][0]["cidr"] == "0.0.0.0/0"
    with pytest.raises(ConflictError):
        cloud.create_firewall("shop", {"name": "web-fw", "rules": fw["rules"]})
    cloud.delete_firewall("shop", "web-fw")

    cloud.delete_application("shop")
    with pytest.raises(NotFoundError):
        cloud.get_application("shop")


def test_deploy_health_and_traffic_lifecycle(cloud, clock):
    setup_base(cloud)
    sg = deploy(cloud)
    assert sg["enabled"] is False
    assert sg["health"] == "DEPLOYING"
    assert [i["health"] for i in sg["instances"]] == ["STARTING", "STARTING"]
    assert cloud.get_lb_route("shop", "shop-lb")["routes"] == []

    clock.advance(5.0)
    sg = cloud.get_server_group("shop", sg["id"])
    assert sg["health"] == "HEALTHY"
    assert len(sg["instances"]) == 2

    sg = cloud.enable_server_group("shop", sg["id"])
    assert sg["enabled"] is True
    route = cloud.get_lb_route("shop", "shop-lb")
    assert len(route["routes"]) == 1
    assert route["routes"][0]["serverGroupId"] == sg["id"]
    assert route["routes"][0]["trafficPercent"] == 100.0

    sg = cloud.disable_server_group("shop", sg["id"])
    assert sg["enabled"] is False
    assert cloud.get_lb_route("shop", "shop-lb")["routes"] == []

    sg = cloud.set_server_group_health("shop", sg["id"], False)
    assert sg["health"] == "UNHEALTHY"
    sg = cloud.enable_server_group("shop", sg["id"])
    assert cloud.get_lb_route("shop", "shop-lb")["routes"] == []
    sg = cloud.set_server_group_health("shop", sg["id"], True)
    assert sg["health"] == "HEALTHY"
    assert cloud.get_lb_route("shop", "shop-lb")["routes"][0]["trafficPercent"] == 100.0
    sg = cloud.set_server_group_health("shop", sg["id"], None)
    assert sg["health"] == "HEALTHY"
    assert all(i["healthOverride"] is None for i in sg["instances"])


def test_resize_scales_instances_and_validates_references(cloud, clock):
    setup_base(cloud)
    sg = deploy(cloud, desired=2)
    clock.advance(5.0)

    sg = cloud.resize_server_group("shop", sg["id"], 4, min_capacity=2, max_capacity=5)
    assert sg["capacity"] == {"min": 2, "max": 5, "desired": 4}
    assert len(sg["instances"]) == 4
    assert [i["health"] for i in sg["instances"][2:]] == ["STARTING", "STARTING"]
    assert sg["health"] == "DEPLOYING"
    clock.advance(5.0)
    assert cloud.get_server_group("shop", sg["id"])["health"] == "HEALTHY"

    sg = cloud.resize_server_group("shop", sg["id"], 2)
    assert [i["id"][-4:] for i in sg["instances"]] == ["0001", "0002"]
    assert sg["health"] == "HEALTHY"
    with pytest.raises(ValidationError):
        cloud.resize_server_group("shop", sg["id"], 6)
    with pytest.raises(ValidationError):
        cloud.resize_server_group("shop", sg["id"], True)

    before = len(cloud.list_server_groups("shop"))
    with pytest.raises(ValidationError):
        deploy(cloud, lb="missing-lb")
    with pytest.raises(ValidationError):
        deploy(cloud, fw="missing-fw")
    assert len(cloud.list_server_groups("shop")) == before


def test_selectors_and_destroy(cloud, clock):
    setup_base(cloud)
    v1 = deploy(cloud, "shop:1")
    v2 = deploy(cloud, "shop:2")
    v3 = deploy(cloud, "shop:3")
    clock.advance(5.0)

    assert cloud.select_server_group("shop", "web", "newest")["id"] == v3["id"]
    assert cloud.select_server_group("shop", "web", "oldest")["id"] == v1["id"]
    assert cloud.select_server_group("shop", "web", "previous")["id"] == v2["id"]
    with pytest.raises(OperationError):
        cloud.select_server_group("shop", "web", "current")
    cloud.enable_server_group("shop", v1["id"])
    cloud.enable_server_group("shop", v3["id"])
    assert cloud.select_server_group("shop", "web", "current")["id"] == v3["id"]
    with pytest.raises(ValidationError):
        cloud.select_server_group("shop", "web", "bogus")

    cloud.destroy_server_group("shop", v3["id"])
    assert cloud.select_server_group("shop", "web", "current")["id"] == v1["id"]
    assert cloud.select_server_group("shop", "web", "newest")["id"] == v2["id"]
    assert cloud.get_server_group("shop", v3["id"])["status"] == "DESTROYED"
    with pytest.raises(ConflictError):
        cloud.enable_server_group("shop", v3["id"])


def test_rollback_safe_ordering_and_failure(cloud, clock):
    setup_base(cloud)
    v1 = deploy(cloud, "shop:1")
    clock.advance(5.0)
    cloud.enable_server_group("shop", v1["id"])

    v2 = deploy(cloud, "shop:2")
    clock.advance(5.0)
    cloud.enable_server_group("shop", v2["id"])
    cloud.disable_server_group("shop", v1["id"])
    assert cloud.get_lb_route("shop", "shop-lb")["routes"][0]["serverGroupId"] == v2["id"]

    result = cloud.rollback_cluster("shop", "web")
    assert result["targetServerGroup"]["id"] == v1["id"]
    assert result["disabledServerGroupIds"] == [v2["id"]]
    assert result["traffic"]["routes"][0]["serverGroupId"] == v1["id"]
    assert result["traffic"]["routes"][0]["trafficPercent"] == 100.0
    assert cloud.get_server_group("shop", v1["id"])["enabled"] is True
    assert cloud.get_server_group("shop", v2["id"])["enabled"] is False

    events = cloud.list_audit("shop", limit=500)
    start_seq = next(
        e["seq"]
        for e in events
        if e["operation"] == "rollback.started"
        and e["details"]["targetServerGroupId"] == v1["id"]
    )
    tail = [e for e in events if e["seq"] > start_seq]
    ops = [e["operation"] for e in tail]
    routed_idx = ops.index("rollback.target_routed")
    disabled_idx = next(
        i
        for i, e in enumerate(tail)
        if e["operation"] == "server_group.disabled" and e["details"].get("reason") == "rollback"
    )
    completed_idx = ops.index("rollback.completed")
    assert routed_idx < disabled_idx < completed_idx

    # Failure path: roll back to an unhealthy target must leave current traffic alone.
    v3 = deploy(cloud, "shop:3")
    clock.advance(5.0)
    cloud.enable_server_group("shop", v3["id"])
    cloud.disable_server_group("shop", v2["id"])
    cloud.disable_server_group("shop", v1["id"])
    cloud.set_server_group_health("shop", v1["id"], False)
    with pytest.raises(OperationError):
        cloud.rollback_cluster("shop", "web", target_server_group_id=v1["id"])
    assert cloud.get_server_group("shop", v3["id"])["enabled"] is True
    assert cloud.get_server_group("shop", v1["id"])["enabled"] is False
    assert cloud.get_lb_route("shop", "shop-lb")["routes"][0]["serverGroupId"] == v3["id"]
    assert cloud.get_server_group("shop", v3["id"])["health"] == "HEALTHY"
    events = cloud.list_audit("shop", limit=500)
    assert any(e["operation"] == "rollback.failed" for e in events)
    assert any(e["operation"] == "rollback.target_reverted" for e in events)

    cloud.destroy_server_group("shop", v2["id"])
    with pytest.raises(ConflictError):
        cloud.rollback_cluster("shop", "web", target_server_group_id=v2["id"])
    assert cloud.get_server_group("shop", v3["id"])["enabled"] is True


def test_rollback_without_load_balancer_and_no_previous(cloud, clock):
    setup_base(cloud)
    v1 = deploy(cloud, cluster="worker", lb=None, fw=None)
    clock.advance(5.0)
    with pytest.raises(OperationError):
        cloud.rollback_cluster("shop", "worker")
    cloud.enable_server_group("shop", v1["id"])
    with pytest.raises(OperationError):
        cloud.rollback_cluster("shop", "worker")
    v2 = deploy(cloud, cluster="worker", lb=None, fw=None)
    clock.advance(5.0)
    cloud.enable_server_group("shop", v2["id"])
    cloud.disable_server_group("shop", v1["id"])
    result = cloud.rollback_cluster("shop", "worker")
    assert result["targetServerGroup"]["id"] == v1["id"]
    assert result["traffic"] is None
    assert cloud.get_server_group("shop", v1["id"])["enabled"] is True
    assert cloud.get_server_group("shop", v2["id"])["enabled"] is False


def test_route_weights_and_health_override(cloud, clock):
    setup_base(cloud)
    v1 = deploy(cloud, "shop:1", desired=3)
    v2 = deploy(cloud, "shop:2", desired=1)
    clock.advance(5.0)
    cloud.enable_server_group("shop", v1["id"])
    cloud.enable_server_group("shop", v2["id"])
    routes = cloud.get_lb_route("shop", "shop-lb")["routes"]
    by_id = {r["serverGroupId"]: r for r in routes}
    assert by_id[v1["id"]]["trafficPercent"] == 75.0
    assert by_id[v2["id"]]["trafficPercent"] == 25.0
    cloud.set_server_group_health("shop", v1["id"], False)
    routes = cloud.get_lb_route("shop", "shop-lb")["routes"]
    assert len(routes) == 1 and routes[0]["serverGroupId"] == v2["id"]


def test_idempotency_keys_prevent_duplicates(cloud, clock):
    setup_base(cloud)
    key = "ex_1:deploy"
    first = deploy(cloud, operation_key=key)
    second = deploy(cloud, image="different:9", operation_key=key)
    assert first["id"] == second["id"]
    assert len(cloud.list_server_groups("shop")) == 1
    clock.advance(5.0)
    enable_key = "ex_1:enable"
    a = cloud.enable_server_group("shop", first["id"], operation_key=enable_key)
    b = cloud.enable_server_group("shop", first["id"], operation_key=enable_key)
    assert a["enabled"] is True and b["enabled"] is True
    assert len(cloud.list_server_groups("shop")) == 1


def test_concurrent_server_group_versions(cloud):
    setup_base(cloud)
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(
            pool.map(
                lambda i: deploy(cloud, f"shop:{i}", lb=None, fw=None),
                range(8),
            )
        )
    versions = sorted(r["version"] for r in results)
    assert versions == list(range(1, 9))
    assert len({r["id"] for r in results}) == 8
    assert len({r["name"] for r in results}) == 8


def test_delete_application_blocked_by_running_execution(cloud, store):
    setup_base(cloud)
    store.insert_execution_record(
        execution_id="ex_1",
        application="shop",
        pipeline_id="pl_1",
        pipeline_name="deploy",
        status="RUNNING",
        trigger={},
        parameters={},
        state={},
    )
    with pytest.raises(ConflictError):
        cloud.delete_application("shop")
    store.update_execution_record("ex_1", status="SUCCEEDED")
    assert cloud.delete_application("shop")["deleted"] == "shop"
