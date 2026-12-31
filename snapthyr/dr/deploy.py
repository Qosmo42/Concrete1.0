"""Deploy the DR control plane using operator-supplied, scoped IAM roles."""

import io
import json
import zipfile
from pathlib import Path
from urllib.parse import urlparse

from .statemachine import build_state_machine, eventbridge_rules

REQUIRED = (
    "lambda_role_arn",
    "states_role_arn",
    "events_role_arn",
    "forward_role_arn",
    "dr_topic_arn",
    "launch_template",
    "target_group_arn",
    "db_parameter",
    "dr_db_identifier",
    "health_url",
    "record_name",
    "hosted_zone_id",
    "dr_endpoint",
    "ami_name_prefix",
    "rds_identifier",
    "instance_type",
    "smoke_paths",
    "rds_class",
)


def deploy(cfg, apply=False, activate=False):
    d = cfg.dr
    keys = REQUIRED + (() if d.get("use_read_replica") else ("db_subnet_group", "db_security_groups"))
    missing = [k for k in keys if not d.get(k)]
    if not apply:
        return {
            "mode": "preview",
            "required": keys,
            "missing": missing,
            "states": build_state_machine(cfg, "ACCOUNT"),
            "rules": eventbridge_rules(cfg, "ACCOUNT"),
        }
    import boto3

    url = urlparse(d["health_url"])
    if (
        missing
        or ".invalid" in d["health_url"]
        or "REPLACE" in json.dumps(d)
        or url.scheme != "https"
        or not url.hostname
        or "example.in" in d["health_url"]
        or d["record_name"].rstrip(".") in (d["dr_endpoint"], url.hostname)
        or "/health" not in d["smoke_paths"]
    ):
        raise ValueError(
            "Supply a dedicated primary health hostname, DR hostname, /health and missing fields: "
            + str(missing)
        )
    acct = boto3.client("sts").get_caller_identity()["Account"]
    region = cfg.dr_region
    rule = eventbridge_rules(cfg, acct)["health"]
    fn = boto3.client("lambda", region_name=region)
    blob = io.BytesIO()
    with zipfile.ZipFile(blob, "w", zipfile.ZIP_DEFLATED) as z:
        z.write(Path(__file__).with_name("handler.py"), "handler.py")
    env = {k: d[k] for k in keys if not k.endswith("_role_arn")}
    env["use_read_replica"] = bool(d.get("use_read_replica"))
    if d.get("agent_instance_id"):
        env.update(
            agent_instance_id=d["agent_instance_id"],
            agent_region=cfg.primary_region,
            agent_command=d["agent_command"],
        )
    name = "snapthyr-pilot"
    settings = dict(
        FunctionName=name,
        Role=d["lambda_role_arn"],
        Runtime="python3.12",
        Handler="handler.handler",
        Timeout=90,
        Environment={"Variables": {"DR_CONFIG": json.dumps(env)}},
    )
    try:
        fn.get_function(FunctionName=name)
    except fn.exceptions.ResourceNotFoundException:
        fn.create_function(**settings, Code={"ZipFile": blob.getvalue()})
        fn.get_waiter("function_active_v2").wait(FunctionName=name)
    else:
        fn.update_function_code(FunctionName=name, ZipFile=blob.getvalue())
        fn.get_waiter("function_updated_v2").wait(FunctionName=name)
        fn.update_function_configuration(**settings)
        fn.get_waiter("function_updated_v2").wait(FunctionName=name)
    sf = boto3.client("stepfunctions", region_name=region)
    arn = f"arn:aws:states:{region}:{acct}:stateMachine:snapthyr-pilot"
    opts = dict(definition=json.dumps(build_state_machine(cfg, acct)), roleArn=d["states_role_arn"])
    try:
        sf.describe_state_machine(stateMachineArn=arn)
    except sf.exceptions.StateMachineDoesNotExist:
        sf.create_state_machine(name=name, **opts)
    else:
        sf.update_state_machine(stateMachineArn=arn, **opts)
    check = boto3.client("route53").create_health_check(
        CallerReference="snapthyr-" + acct + "-pilot",
        HealthCheckConfig={
            "Type": "HTTPS",
            "FullyQualifiedDomainName": url.hostname,
            "Port": url.port or 443,
            "ResourcePath": url.path or "/",
            "RequestInterval": 30,
            "FailureThreshold": 3,
            "EnableSNI": True,
        },
    )["HealthCheck"]["Id"]
    boto3.client("cloudwatch", region_name="us-east-1").put_metric_alarm(
        AlarmName="snapthyr-primary-health",
        Namespace="AWS/Route53",
        MetricName="HealthCheckStatus",
        Statistic="Minimum",
        Period=60,
        EvaluationPeriods=1,
        Threshold=1,
        ComparisonOperator="LessThanThreshold",
        TreatMissingData="missing",
        Dimensions=[{"Name": "HealthCheckId", "Value": check}],
    )
    for loc, target, role in (
        (region, arn, d["events_role_arn"]),
        ("us-east-1", f"arn:aws:events:{region}:{acct}:event-bus/default", d["forward_role_arn"]),
    ):
        client = boto3.client("events", region_name=loc)
        client.put_rule(
            Name=name, EventPattern=json.dumps(rule), State="ENABLED" if activate else "DISABLED"
        )
        result = client.put_targets(Rule=name, Targets=[{"Id": "pilot", "Arn": target, "RoleArn": role}])
        if result["FailedEntryCount"]:
            raise ValueError(result["FailedEntries"])
    if d.get("agent_instance_id"):
        events = boto3.client("events", region_name=region)
        for op in ("weekly", "scheduler"):
            rule_name = "snapthyr-" + op
            rule_arn = events.put_rule(
                Name=rule_name,
                ScheduleExpression=eventbridge_rules(cfg, acct)[op],
                State="ENABLED" if activate else "DISABLED",
            )["RuleArn"]
            try:
                fn.add_permission(
                    FunctionName=name,
                    StatementId=rule_name,
                    Action="lambda:InvokeFunction",
                    Principal="events.amazonaws.com",
                    SourceArn=rule_arn,
                )
            except fn.exceptions.ResourceConflictException:
                pass
            reply = events.put_targets(
                Rule=rule_name,
                Targets=[
                    {
                        "Id": op,
                        "Arn": f"arn:aws:lambda:{region}:{acct}:function:{name}",
                        "Input": json.dumps({"op": op}),
                    }
                ],
            )
            if reply["FailedEntryCount"]:
                raise ValueError(reply["FailedEntries"])
    return {"health_check": check, "state_machine": arn, "automatic_failover": activate}
