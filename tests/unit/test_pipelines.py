import copy

import pytest

from mini_spinnaker.errors import ValidationError
from mini_spinnaker.pipelines import (
    normalize_pipeline,
    resolve_parameters,
    topological_order,
)


def minimal_stage(stage_id="wait", stage_type="wait", config=None):
    return {
        "id": stage_id,
        "type": stage_type,
        "config": config if config is not None else ({"seconds": 0} if stage_type == "wait" else {}),
    }


def pipeline_body(**overrides):
    body = {
        "name": "deploy-shop",
        "description": "demo",
        "enabled": True,
        "allowConcurrentExecutions": True,
        "parameters": [],
        "triggers": [],
        "stages": [minimal_stage()],
    }
    body.update(overrides)
    return body


def test_minimal_pipeline_defaults_and_normalization():
    result = normalize_pipeline({"name": "p", "stages": [minimal_stage()]})
    assert result["name"] == "p" and result["enabled"] is True
    definition = result["definition"]
    assert definition["description"] == ""
    assert definition["allowConcurrentExecutions"] is True
    assert definition["parameters"] == []
    assert definition["triggers"] == []
    stage = definition["stages"][0]
    assert stage == {
        "id": "wait",
        "type": "wait",
        "name": "wait",
        "dependsOn": [],
        "when": None,
        "config": {"seconds": 0},
    }


def test_parameters_coercion_defaults_and_resolution():
    result = normalize_pipeline(
        pipeline_body(
            parameters=[
                {"name": "image", "type": "string", "required": True},
                {"name": "replicas", "type": "number", "default": 2},
                {"name": "dryRun", "type": "boolean", "default": False},
                {"name": "extra", "type": "json", "default": {"a": 1}},
                {"name": "note"},
            ]
        )
    )
    params = result["definition"]["parameters"]
    assert params[1]["default"] == 2
    assert params[4]["default"] is None

    resolved = resolve_parameters(
        params, {"image": "shop:1", "replicas": 4, "dryRun": True, "extra": [1, 2]}
    )
    assert resolved == {
        "image": "shop:1",
        "replicas": 4,
        "dryRun": True,
        "extra": [1, 2],
        "note": None,
    }
    with pytest.raises(ValidationError):
        resolve_parameters(params, {})  # required image missing
    with pytest.raises(ValidationError):
        resolve_parameters(params, {"image": "shop:1", "replicas": True})
    with pytest.raises(ValidationError):
        resolve_parameters(params, {"image": 123})
    with pytest.raises(ValidationError):
        resolve_parameters(params, {"image": "shop:1", "unknown": 1})
    with pytest.raises(ValidationError):
        normalize_pipeline(
            pipeline_body(parameters=[{"name": "x", "type": "number", "default": "nope"}])
        )
    with pytest.raises(ValidationError):
        normalize_pipeline(pipeline_body(parameters=[{"name": "1bad"}]))
    with pytest.raises(ValidationError):
        normalize_pipeline(
            pipeline_body(
                parameters=[{"name": "x"}, {"name": "x"}],
            )
        )


def test_triggers_tokens_and_cron_validation():
    result = normalize_pipeline(
        pipeline_body(
            triggers=[
                {"type": "webhook"},
                {"type": "webhook", "enabled": False, "token": "a" * 24},
                {"type": "cron", "schedule": "*/5  * * * *"},
            ]
        )
    )
    triggers = result["definition"]["triggers"]
    assert triggers[0]["type"] == "webhook" and len(triggers[0]["token"]) >= 16
    assert triggers[1]["enabled"] is False and triggers[1]["token"] == "a" * 24
    assert triggers[2] == {"type": "cron", "enabled": True, "schedule": "*/5 * * * *"}

    for bad in [
        [{"type": "manual"}],
        [{"type": "webhook", "token": "short"}],
        [{"type": "webhook", "token": "bad token!"}],
        [{"type": "cron", "schedule": "99 * * * *"}],
        [{"type": "cron"}],
        [{"type": "cron", "schedule": "* * * * *", "extra": 1}],
    ]:
        with pytest.raises(ValidationError):
            normalize_pipeline(pipeline_body(triggers=bad))


def test_dag_validation_and_topological_order():
    stages = [
        {"id": "deploy", "type": "wait", "dependsOn": [], "config": {"seconds": 0}},
        {
            "id": "left",
            "type": "wait",
            "dependsOn": ["deploy"],
            "config": {"seconds": 0},
        },
        {
            "id": "right",
            "type": "wait",
            "dependsOn": ["deploy"],
            "config": {"seconds": 0},
        },
        {
            "id": "join",
            "type": "wait",
            "dependsOn": ["left", "right"],
            "config": {"seconds": 0},
        },
    ]
    assert topological_order(stages) == ["deploy", "left", "right", "join"]

    cyclic = [
        {"id": "a", "type": "wait", "dependsOn": ["b"], "config": {"seconds": 0}},
        {"id": "b", "type": "wait", "dependsOn": ["a"], "config": {"seconds": 0}},
    ]
    with pytest.raises(ValidationError):
        topological_order(cyclic)
    with pytest.raises(ValidationError):
        normalize_pipeline(pipeline_body(stages=cyclic))
    with pytest.raises(ValidationError):
        normalize_pipeline(
            pipeline_body(
                stages=[{"id": "a", "type": "wait", "dependsOn": ["missing"], "config": {"seconds": 0}}]
            )
        )
    with pytest.raises(ValidationError):
        normalize_pipeline(
            pipeline_body(stages=[{"id": "a", "type": "wait", "dependsOn": ["a"], "config": {"seconds": 0}}])
        )
    with pytest.raises(ValidationError):
        normalize_pipeline(pipeline_body(stages=[minimal_stage("a"), minimal_stage("a")]))
    with pytest.raises(ValidationError):
        normalize_pipeline(pipeline_body(stages=[]))
    with pytest.raises(ValidationError):
        normalize_pipeline(pipeline_body(stages=[{"id": "bad-id", "type": "wait", "config": {"seconds": 0}}]))


def test_deploy_stage_config_validation():
    body = pipeline_body(
        stages=[
            {
                "id": "deploy",
                "type": "deploy",
                "config": {
                    "cluster": "web",
                    "image": "${parameters.image}",
                    "capacity": {"min": 1, "max": 5, "desired": 2},
                    "loadBalancer": "shop-lb",
                    "firewall": "shop-fw",
                    "strategy": "redblack",
                    "healthTimeoutSeconds": 5,
                },
            }
        ]
    )
    stage = normalize_pipeline(body)["definition"]["stages"][0]
    assert stage["config"]["image"] == "${parameters.image}"
    assert stage["config"]["strategy"] == "redblack"
    assert stage["config"]["loadBalancer"] == "shop-lb"
    assert stage["config"]["zone"] == "local-1"

    defaults = copy.deepcopy(body)
    defaults["stages"][0]["config"].pop("strategy")
    defaults["stages"][0]["config"].pop("loadBalancer")
    defaults["stages"][0]["config"].pop("firewall")
    cfg = normalize_pipeline(defaults)["definition"]["stages"][0]["config"]
    assert cfg["strategy"] == "none" and cfg["loadBalancer"] is None

    for mutate in [
        lambda c: c.pop("cluster"),
        lambda c: c.update(strategy="canary"),
        lambda c: c.update(capacity={"min": 2, "max": 1, "desired": 1}),
        lambda c: c.update(extra=1),
        lambda c: c.update(image="${broken"),
        lambda c: c.update(cluster="Bad Cluster"),
        lambda c: c.update(healthTimeoutSeconds=-1),
    ]:
        bad = copy.deepcopy(body)
        mutate(bad["stages"][0]["config"])
        with pytest.raises(ValidationError):
            normalize_pipeline(bad)


def test_manual_wait_webhook_and_resource_stage_configs():
    stages = [
        {
            "id": "approve",
            "type": "manualJudgment",
            "config": {"instructions": "Ship?", "inputOptions": ["ship", "hold"]},
            "when": "parameters.image != ''",
        },
        {"id": "cooldown", "type": "wait", "dependsOn": ["approve"], "config": {"seconds": 1.5}},
        {
            "id": "hook",
            "type": "webhook",
            "dependsOn": ["cooldown"],
            "config": {
                "url": "http://127.0.0.1:9999/hook",
                "method": "post",
                "headers": {"X-Test": "v-${parameters.image}"},
                "body": {"image": "${parameters.image}"},
                "retries": 2,
                "retryDelaySeconds": 0.1,
                "timeoutSeconds": 5,
            },
        },
        {
            "id": "grow",
            "type": "resizeServerGroup",
            "dependsOn": ["hook"],
            "config": {"cluster": "web", "selector": "current", "capacity": {"min": 1, "max": 5, "desired": 3}},
        },
        {
            "id": "off",
            "type": "disableServerGroup",
            "dependsOn": ["grow"],
            "config": {"cluster": "web", "selector": "previous"},
        },
        {
            "id": "back",
            "type": "rollback",
            "dependsOn": ["off"],
            "config": {"cluster": "web", "timeoutSeconds": 5},
        },
    ]
    normalized = normalize_pipeline(
        pipeline_body(
            parameters=[{"name": "image", "default": "shop:1"}],
            stages=stages,
        )
    )["definition"]["stages"]
    assert normalized[0]["config"] == {
        "instructions": "Ship?",
        "inputOptions": ["ship", "hold"],
    }
    assert normalized[0]["when"] == "parameters.image != ''"
    assert normalized[1]["config"]["seconds"] == 1.5
    assert normalized[2]["config"]["method"] == "POST"
    assert normalized[2]["config"]["retries"] == 2
    assert normalized[2]["config"]["body"] == {"image": "${parameters.image}"}
    assert normalized[3]["config"]["capacity"] == {"min": 1, "max": 5, "desired": 3}
    assert normalized[4]["config"]["selector"] == "previous"
    assert normalized[5]["config"]["timeoutSeconds"] == 5

    bad_configs = [
        ("manualJudgment", {"inputOptions": "ship"}),
        ("manualJudgment", {"inputOptions": ["a", "a"]}),
        ("wait", {"seconds": -1}),
        ("webhook", {"url": "ftp://example.com/x"}),
        ("webhook", {"url": "http://x", "method": "TRACE"}),
        ("webhook", {"url": "http://x", "retries": 9}),
        ("webhook", {"url": "http://x", "headers": {"bad header": "x"}}),
        ("resizeServerGroup", {"cluster": "web"}),
        ("resizeServerGroup", {"cluster": "web", "selector": "bogus", "capacity": {"min": 1, "max": 2, "desired": 1}}),
        ("enableServerGroup", {}),
        ("rollback", {}),
    ]
    for stage_type, config in bad_configs:
        with pytest.raises(ValidationError):
            normalize_pipeline(
                pipeline_body(stages=[{"id": "s", "type": stage_type, "config": config}])
            )


def test_invalid_pipeline_and_update_defaults():
    with pytest.raises(ValidationError):
        normalize_pipeline({"stages": [minimal_stage()]})
    with pytest.raises(ValidationError):
        normalize_pipeline(pipeline_body(unknown=1))
    with pytest.raises(ValidationError):
        normalize_pipeline(pipeline_body(name="Bad Name"))
    with pytest.raises(ValidationError):
        normalize_pipeline(pipeline_body(allowConcurrentExecutions="yes"))
    with pytest.raises(ValidationError):
        normalize_pipeline(pipeline_body(stages=[{"id": "x", "type": "nope", "config": {}}]))
    with pytest.raises(ValidationError):
        normalize_pipeline(
            pipeline_body(stages=[{"id": "x", "type": "wait", "when": "1 +", "config": {"seconds": 0}}])
        )

    existing = {
        "name": "old",
        "enabled": False,
        "description": "old desc",
        "allowConcurrentExecutions": False,
        "parameters": [],
        "triggers": [],
        "stages": [minimal_stage()],
    }
    updated = normalize_pipeline(
        {"stages": [minimal_stage()]}, existing=existing, generate_tokens=False
    )
    assert updated["name"] == "old" and updated["enabled"] is False
    assert updated["definition"]["description"] == "old desc"
    assert updated["definition"]["allowConcurrentExecutions"] is False
