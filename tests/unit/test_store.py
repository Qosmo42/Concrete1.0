from mini_spinnaker.db import Database
from mini_spinnaker.store import Store


def test_store_persists_across_connections(tmp_path, clock):
    path = tmp_path / "persist.db"
    db = Database(path)
    store = Store(db, clock=clock)
    store.insert_application("shop", "Shop", "demo")
    store.insert_load_balancer(
        "shop",
        {"name": "web-lb", "protocol": "HTTP", "port": 80, "healthCheckPath": "/"},
    )
    store.insert_firewall(
        "shop",
        {
            "name": "web-fw",
            "rules": [{"cidr": "0.0.0.0/0", "protocol": "tcp", "portRange": "80"}],
        },
    )
    store.add_audit("shop", "api", "test.event", "shop", {"x": 1})
    db.close()

    db2 = Database(path)
    store2 = Store(db2, clock=clock)
    assert store2.get_application("shop")["displayName"] == "Shop"
    assert store2.get_load_balancer("shop", "web-lb")["port"] == 80
    assert store2.get_firewall("shop", "web-fw")["rules"][0]["cidr"] == "0.0.0.0/0"
    assert store2.list_audit("shop")[0]["operation"] == "test.event"
    db2.close()


def test_nested_transaction_rolls_back_on_error(store):
    try:
        with store.transaction():
            store.insert_application("shop", "Shop", "")
            with store.transaction():
                store.insert_application("other", "Other", "")
                raise RuntimeError("boom")
    except RuntimeError:
        pass
    assert store.get_application("shop") is None
    assert store.get_application("other") is None


def test_application_delete_cascades_resources_pipelines_and_history(store):
    store.insert_application("shop", "Shop", "")
    store.insert_load_balancer(
        "shop",
        {"name": "web-lb", "protocol": "HTTP", "port": 80, "healthCheckPath": "/"},
    )
    store.insert_firewall(
        "shop",
        {
            "name": "web-fw",
            "rules": [{"cidr": "0.0.0.0/0", "protocol": "tcp", "portRange": "80"}],
        },
    )
    store.deploy_server_group_record(
        sg_id="sg_1",
        application="shop",
        cluster="web",
        name="shop-web-v001",
        version=1,
        image="shop:1",
        capacity={"min": 1, "max": 2, "desired": 1},
        zone="local-1",
        load_balancer="web-lb",
        firewall="web-fw",
        ready_at=store.clock(),
        created_at=store.now_iso(),
        operation_key=None,
    )
    pipeline = store.insert_pipeline_record("shop", "deploy", True, {"stages": []})
    store.insert_execution_record(
        execution_id="ex_1",
        application="shop",
        pipeline_id="pl_x",
        pipeline_name="deploy",
        status="SUCCEEDED",
        trigger={},
        parameters={},
        state={},
    )
    store.add_audit("shop", "api", "test", "shop", {})
    store.put_idempotent("op_1", "shop", "test", {"ok": True})
    store.set_cron_last_fired(pipeline["id"], 0, "2026-01-01T00:00")

    assert store.delete_application_cascade("shop") is True
    assert store.get_application("shop") is None
    assert store.list_load_balancers("shop") == []
    assert store.list_firewalls("shop") == []
    assert store.list_server_groups("shop", include_destroyed=True) == []
    assert store.list_pipeline_records("shop") == []
    assert store.list_execution_records(application="shop") == []
    assert store.list_audit("shop") == []
    assert store.get_idempotent("op_1") is None
    assert store.get_cron_last_fired(pipeline["id"], 0) is None


def test_execution_and_pipeline_updates(store):
    store.insert_application("shop", "Shop", "")
    pipeline = store.insert_pipeline_record(
        "shop",
        "deploy",
        True,
        {
            "description": "d",
            "allowConcurrentExecutions": False,
            "parameters": [],
            "triggers": [],
            "stages": [{"id": "wait", "type": "wait", "config": {"seconds": 0}}],
        },
    )
    assert pipeline["enabled"] is True
    updated = store.update_pipeline_record(
        pipeline["id"], enabled=False, definition={"description": "new", "stages": []}
    )
    assert updated["enabled"] is False
    assert updated["description"] == "new"

    execution = store.insert_execution_record(
        execution_id="ex_1",
        application="shop",
        pipeline_id=pipeline["id"],
        pipeline_name="deploy",
        status="RUNNING",
        trigger={"type": "manual"},
        parameters={"x": 1},
        state={"stages": {"wait": {"status": "NOT_STARTED"}}},
    )
    assert execution["status"] == "RUNNING"
    done = store.update_execution_record(
        "ex_1", status="SUCCEEDED", state={"stages": {}}, finished_at=store.now_iso()
    )
    assert done["status"] == "SUCCEEDED"
    assert done["finishedAt"] is not None
    assert store.count_executions(application="shop", status="RUNNING") == 0
