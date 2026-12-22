"""Demo data for the Mini Spinnaker console and smoke walkthroughs."""

from __future__ import annotations

from typing import Any


def seed_demo(cloud, executor, *, app: str = "shop") -> dict[str, Any]:
    """Create a demo application, resources, and pipelines.

    Raises the domain errors (e.g. ConflictError) if the application already exists.
    """
    cloud.create_application(
        {
            "name": app,
            "displayName": f"{app.title()} Demo",
            "description": "Sample service used to try Mini Spinnaker pipelines.",
        }
    )
    lb_name = f"{app}-lb"
    firewall_name = f"{app}-fw"
    cloud.create_load_balancer(
        app,
        {
            "name": lb_name,
            "protocol": "HTTP",
            "port": 80,
            "healthCheckPath": "/health",
        },
    )
    cloud.create_firewall(
        app,
        {
            "name": firewall_name,
            "rules": [
                {"cidr": "0.0.0.0/0", "protocol": "tcp", "portRange": "80"}
            ],
        },
    )
    redblack = executor.create_pipeline(
        app,
        {
            "name": "deploy-redblack",
            "description": "Deploy with Red/Black, pause for approval, then keep the old group for rollback.",
            "parameters": [{"name": "image", "default": "shop:1"}],
            "triggers": [{"type": "webhook"}],
            "stages": [
                {
                    "id": "deploy",
                    "type": "deploy",
                    "config": {
                        "cluster": "web",
                        "image": "${parameters.image}",
                        "capacity": {"min": 1, "max": 3, "desired": 1},
                        "loadBalancer": lb_name,
                        "firewall": firewall_name,
                        "strategy": "redblack",
                        "healthTimeoutSeconds": 10,
                    },
                },
                {
                    "id": "approve",
                    "type": "manualJudgment",
                    "dependsOn": ["deploy"],
                    "config": {
                        "instructions": "Promote this deployment?",
                        "inputOptions": ["ship", "hold"],
                    },
                },
                {
                    "id": "settle",
                    "type": "wait",
                    "dependsOn": ["approve"],
                    "config": {"seconds": 0.1},
                },
            ],
        },
    )
    highlander = executor.create_pipeline(
        app,
        {
            "name": "deploy-highlander",
            "description": "Deploy with Highlander: the new group replaces and destroys old groups.",
            "parameters": [{"name": "image", "default": "shop:1"}],
            "stages": [
                {
                    "id": "deploy",
                    "type": "deploy",
                    "config": {
                        "cluster": "web",
                        "image": "${parameters.image}",
                        "capacity": {"min": 1, "max": 3, "desired": 1},
                        "loadBalancer": lb_name,
                        "firewall": firewall_name,
                        "strategy": "highlander",
                        "healthTimeoutSeconds": 10,
                    },
                }
            ],
        },
    )
    rollback = executor.create_pipeline(
        app,
        {
            "name": "rollback-web",
            "description": "Safely move traffic back to the previous server group.",
            "stages": [
                {
                    "id": "rollback",
                    "type": "rollback",
                    "config": {"cluster": "web", "timeoutSeconds": 10},
                }
            ],
        },
    )
    token = next(
        t["token"] for t in redblack["triggers"] if t["type"] == "webhook"
    )
    return {
        "application": app,
        "loadBalancer": lb_name,
        "firewall": firewall_name,
        "pipelines": {
            "redblack": {"id": redblack["id"], "name": redblack["name"], "webhookToken": token},
            "highlander": {"id": highlander["id"], "name": highlander["name"]},
            "rollback": {"id": rollback["id"], "name": rollback["name"]},
        },
    }
