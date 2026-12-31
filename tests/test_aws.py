"""Offline checks against boto3 service models. No AWS credentials needed."""

import json

import botocore.session
import pytest
from botocore.validate import validate_parameters

from snapthyr.config import Config
from snapthyr.dr import handler
from snapthyr.dr.deploy import deploy
from snapthyr.storage.aws import AwsS3Store
from snapthyr.storage.provision import Provisioner, documents


def test_policy_shapes():
    cfg = Config()
    bundle = documents(cfg, "123456789012")
    session = botocore.session.get_session()

    def validate(service, operation, data):
        shape = session.get_service_model(service).operation_model(operation).input_shape
        validate_parameters(data, shape)

    validate(
        "s3",
        "PutBucketReplication",
        dict(Bucket="a-test", ReplicationConfiguration=bundle["replication.json"]),
    )
    validate(
        "s3",
        "PutBucketLifecycleConfiguration",
        dict(Bucket="a-test", LifecycleConfiguration=bundle["lifecycle.json"]),
    )
    for alarm in bundle["cloudwatch_alarms.json"].values():
        validate("cloudwatch", "PutMetricAlarm", alarm)
    machine = bundle["state_machine.asl.json"]
    states = machine["States"]
    assert states["TestEndpoint"]["Next"] == "SwitchDNS"
    assert all(s["Next"] in states for s in states.values() if "Next" in s)
    assert len(Provisioner(cfg, dry_run=True).run()) >= 10
    assert deploy(cfg)["mode"] == "preview"
    assert AwsS3Store.retention("archive/chunks/x")["ObjectLockMode"] == "COMPLIANCE"
    assert AwsS3Store.retention("chunks/x") == {}


def test_dns_only_after_smoke(monkeypatch):
    d = dict(
        dr_endpoint="dr.example.invalid",
        smoke_paths=["/health"],
        record_name="test.example.invalid.",
        hosted_zone_id="ZONE",
    )
    monkeypatch.setenv("DR_CONFIG", json.dumps(d))
    calls = []

    class DNS:
        def change_resource_record_sets(self, **kw):
            calls.append(kw)
            return {"ChangeInfo": {"Id": "123"}}

    monkeypatch.setattr(handler.boto3, "client", lambda *a, **kw: DNS())

    class Response:
        status = 200
        url = "https://dr.example.invalid/health"

        def __enter__(self):
            return self

        def __exit__(self, *_):
            pass

        def read(self):
            return json.dumps({"database": self.db}).encode()

    response = Response()
    monkeypatch.setattr(handler.urllib.request, "urlopen", lambda *a, **kw: response)
    response.db = "unavailable"
    with pytest.raises(handler.NotReady):
        handler.handler({"op": "cutover"}, None)
    assert not calls
    response.db = "ok"
    assert handler.handler({"op": "cutover"}, None) == "123"
    assert len(calls) == 1


def test_control_plane_without_network(monkeypatch):
    """Validate API parameter names and types for deployment and backups."""
    import boto3

    from snapthyr.dr import deploy as module

    ses = botocore.session.get_session()
    calls = []

    class ModelClient:
        def __init__(self, service):
            self.model = ses.get_service_model(service)

        def get_waiter(self, *args):
            return self

        def wait(self, **kw):
            pass

        def __getattr__(self, name):
            op = next(n for n in self.model.operation_names if botocore.xform_name(n) == name)

            def f(**kwargs):
                calls.append(op)
                shape = self.model.operation_model(op).input_shape
                if shape:
                    validate_parameters(kwargs, shape)
                return dict(
                    Account="123456789012",
                    Role={"Arn": "arn:aws:iam::123456789012:role/test"},
                    HealthCheck={"Id": "hc-123"},
                    FailedEntryCount=0,
                    RuleArn="arn:aws:events:ap-south-2:123456789012:rule/fake-rule",
                    TopicArn="arn:aws:sns:ap-south-1:123456789012:topic",
                    BackupPlanId="plan-test",
                    KeyMetadata={
                        "KeyId": "mrk-test",
                        "MultiRegion": True,
                        "Arn": "arn:aws:kms:ap-south-1:123456789012:key/mrk-test",
                    },
                )

            return f

    monkeypatch.setattr(boto3, "client", lambda name, **kw: ModelClient(name))
    cfg = Config()
    cfg.dr.update(
        health_url="https://primary.example.test/health",
        dr_endpoint="dr.example.test",
        record_name="portal.example.test.",
        db_security_groups=["sg-123"],
        db_subnet_group="lab",
        launch_template="lt-123",
        db_parameter="/db",
        dr_db_identifier="db-dr",
        backup_resources=["arn:aws:rds:ap-south-1:123456789012:db:lab"],
        agent_instance_id="i-123456789",
        agent_command="python -m snapthyr",
    )
    for k in list(module.REQUIRED) + ["backup_role_arn"]:
        if k.endswith("_arn"):
            cfg.dr[k] = "arn:aws:iam::123456789012:role/example"
    cfg.dr["hosted_zone_id"] = "Z12345"
    monkeypatch.setattr(cfg, "save", lambda: None)
    deploy(cfg, True, False)
    Provisioner(cfg, session=boto3).run()
    assert {"PutRule", "PutBucketReplication", "CreateBackupSelection", "PutMetricAlarm"} <= set(calls)
