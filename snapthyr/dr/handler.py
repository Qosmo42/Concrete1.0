"""Standalone Lambda handler. The launch template must read the DB endpoint from SSM."""

import hashlib
import json
import os
import urllib.request

import boto3


class NotReady(Exception):
    pass


def handler(event, context):
    op = event["op"]
    d = json.loads(os.environ["DR_CONFIG"])
    if op in ("weekly", "scheduler"):
        # Dispatch only preconfigured commands to a nominated SSM-managed agent.
        ssm = boto3.client("ssm", region_name=d["agent_region"])
        reply = ssm.send_command(
            InstanceIds=[d["agent_instance_id"]],
            DocumentName="AWS-RunShellScript",
            Parameters={"commands": [d["agent_command"] + (" verify" if op == "weekly" else " tick")]},
            Comment="Snapthyr " + op,
            TimeoutSeconds=600,
        )
        return reply["Command"]["CommandId"]
    if op == "notify":
        return boto3.client("sns").publish(
            TopicArn=d["dr_topic_arn"],
            Subject="Snapthyr needs attention",
            Message="Recovery failed: " + str(event["error"]),
        )["MessageId"]
    if op == "confirm":
        response = boto3.client("cloudwatch", region_name="us-east-1").describe_alarms(
            AlarmNames=["snapthyr-primary-health"]
        )
        if response["MetricAlarms"][0]["StateValue"] != "ALARM":
            raise ValueError("Health alarm cleared")
        boto3.client("sns").publish(
            TopicArn=d["dr_topic_arn"], Message="Primary health alarm. Starting disaster recovery."
        )
        return "confirmed"
    if op == "database":
        client = boto3.client("rds")
        name = d["dr_db_identifier"]
        try:
            db = client.describe_db_instances(DBInstanceIdentifier=name)["DBInstances"][0]
        except client.exceptions.DBInstanceNotFoundFault:
            if d.get("use_read_replica"):
                raise ValueError("Configured read replica is missing")
            snaps = []
            for pg in client.get_paginator("describe_db_snapshots").paginate():
                for snap in pg["DBSnapshots"]:
                    if (
                        snap["DBInstanceIdentifier"] == d["rds_identifier"]
                        and snap["Status"] == "available"
                        and snap["Engine"] == "mysql"
                        and snap.get("Encrypted")
                    ):
                        snaps.append(snap)
            if not snaps:
                raise NotReady("No matching encrypted MySQL snapshot")
            latest = max(snaps, key=lambda s: s["SnapshotCreateTime"])
            client.restore_db_instance_from_db_snapshot(
                DBInstanceIdentifier=name,
                DBSnapshotIdentifier=latest["DBSnapshotArn"],
                DBInstanceClass=d["rds_class"],
                DBSubnetGroupName=d["db_subnet_group"],
                VpcSecurityGroupIds=d["db_security_groups"],
                PubliclyAccessible=False,
                Tags=[{"Key": "snapthyr-execution", "Value": event["execution"]}],
            )
            raise NotReady("Restoring database")
        if db["DBInstanceStatus"] != "available":
            raise NotReady("Database is starting")
        if d.get("use_read_replica") and db.get("ReadReplicaSourceDBInstanceIdentifier"):
            client.promote_read_replica(DBInstanceIdentifier=name)
            raise NotReady("Promoting read replica")
        if not d.get("use_read_replica"):
            tags = client.list_tags_for_resource(ResourceName=db["DBInstanceArn"])["TagList"]
            if not any(
                t["Key"] == "snapthyr-execution" and t["Value"] == event["execution"] for t in tags
            ):
                raise ValueError("Refusing to reuse an unrelated or stale database")
        endpoint = db["Endpoint"]["Address"]
        boto3.client("ssm").put_parameter(
            Name=d["db_parameter"], Value=endpoint, Type="String", Overwrite=True
        )
        return endpoint
    if op == "launch":
        ec2 = boto3.client("ec2")
        imgs = ec2.describe_images(
            Owners=["self"],
            Filters=[
                {"Name": "name", "Values": [d["ami_name_prefix"] + "*"]},
                {"Name": "state", "Values": ["available"]},
            ],
        )["Images"]
        image = max(imgs, key=lambda i: i["CreationDate"])
        token = hashlib.sha256(event["execution"].encode()).hexdigest()
        instances = ec2.run_instances(
            ClientToken=token,
            LaunchTemplate={"LaunchTemplateId": d["launch_template"], "Version": "$Default"},
            ImageId=image["ImageId"],
            InstanceType=d["instance_type"],
            MinCount=1,
            MaxCount=1,
        )["Instances"]
        boto3.client("elbv2").register_targets(
            TargetGroupArn=d["target_group_arn"],
            Targets=[{"Id": i["InstanceId"]} for i in instances],
        )
        return instances[0]["InstanceId"]
    if op in ("test", "cutover"):
        for path in d["smoke_paths"]:
            try:
                with urllib.request.urlopen("https://" + d["dr_endpoint"] + path, timeout=7) as response:
                    if response.status != 200 or response.url.split("/")[2] != d["dr_endpoint"]:
                        raise NotReady("Unexpected response")
                    if path == "/health" and json.load(response).get("database") != "ok":
                        raise NotReady("Database check failed")
            except Exception as exc:
                raise NotReady("Endpoint check failed") from exc
        if op == "test":
            return "ready"
        record = {
            "Name": d["record_name"],
            "Type": "CNAME",
            "TTL": 30,
            "ResourceRecords": [{"Value": d["dr_endpoint"]}],
        }
        return boto3.client("route53").change_resource_record_sets(
            HostedZoneId=d["hosted_zone_id"],
            ChangeBatch={"Changes": [{"Action": "UPSERT", "ResourceRecordSet": record}]},
        )["ChangeInfo"]["Id"]
    raise ValueError("Unknown stage")
