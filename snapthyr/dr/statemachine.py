"""AWS Step Functions and monitoring definitions. Generation makes no AWS calls."""


def build_state_machine(cfg, account):
    fn = f"arn:aws:lambda:{cfg.dr_region}:{account}:function:snapthyr-pilot"
    states = {}
    for name, op, nxt in [
        ("ConfirmOutage", "confirm", "RecoverDatabase"),
        ("RecoverDatabase", "database", "LaunchApplication"),
        ("LaunchApplication", "launch", "TestEndpoint"),
        ("TestEndpoint", "test", "SwitchDNS"),
        ("SwitchDNS", "cutover", "Recovered"),
    ]:
        states[name] = {
            "Type": "Task",
            "Resource": fn,
            "Parameters": {"op": op, "execution.$": "$$.Execution.Id"},
            "ResultPath": "$.result",
            "TimeoutSeconds": 100,
            "Retry": [
                {
                    "ErrorEquals": ["NotReady"],
                    "IntervalSeconds": 30,
                    "BackoffRate": 1.0,
                    "MaxAttempts": 50,
                },
                {
                    "ErrorEquals": ["States.ALL"],
                    "IntervalSeconds": 10,
                    "BackoffRate": 2,
                    "MaxAttempts": 2,
                },
            ],
            "Catch": [{"ErrorEquals": ["States.ALL"], "Next": "Notify", "ResultPath": "$.failure"}],
            "Next": nxt,
        }
    states["Notify"] = {
        "Type": "Task",
        "Resource": fn,
        "Parameters": {"op": "notify", "error.$": "$.failure.Error"},
        "Next": "ManualRecovery",
        "TimeoutSeconds": 30,
    }
    states["ManualRecovery"] = {
        "Type": "Fail",
        "Cause": "Inspect the recovery execution before manual takeover",
    }
    states["Recovered"] = {"Type": "Succeed"}
    return {"StartAt": "ConfirmOutage", "TimeoutSeconds": 5400, "States": states}


def eventbridge_rules(cfg, account):
    return {
        "health": {
            "source": ["aws.cloudwatch"],
            "detail-type": ["CloudWatch Alarm State Change"],
            "account": [account],
            "region": ["us-east-1"],
            "detail": {"alarmName": ["snapthyr-primary-health"], "state": {"value": ["ALARM"]}},
        },
        "weekly": "cron(0 2 ? * SUN *)",
        "scheduler": "rate(1 minute)",
    }


def cloudwatch_alarms(cfg, account):
    common = dict(
        Statistic="Maximum",
        EvaluationPeriods=1,
        Period=300,
        ComparisonOperator="GreaterThanThreshold",
        TreatMissingData="notBreaching",
    )
    return {
        "replication": dict(
            common,
            AlarmName="snapthyr-replication-delay",
            Namespace="AWS/S3",
            MetricName="ReplicationLatency",
            Threshold=900,
            Dimensions=[
                {"Name": "SourceBucket", "Value": cfg.primary_bucket},
                {"Name": "DestinationBucket", "Value": cfg.dr_bucket},
                {"Name": "RuleId", "Value": "crr-to-hyderabad"},
            ],
        ),
        "backup": dict(
            common,
            AlarmName="snapthyr-snapshot-failed",
            Namespace="AWS/Backup",
            MetricName="NumberOfBackupJobsFailed",
            Threshold=0,
            Dimensions=[{"Name": "BackupVaultName", "Value": "snapthyr-vault"}],
        ),
    }
