"""Provision the AWS side of Snapthyr (Phase 5 / 6 / 7 of the schedule).

``documents(cfg)`` returns every JSON document the deployment requires (bucket policy,
lifecycle, replication, IAM policies, key policy, Step Functions state machine,
EventBridge rules, CloudWatch alarms). ``Provisioner`` applies them with boto3 and
requires a dedicated account or namespace. ``snapthyr provision --dry-run`` prints the plan without calling AWS.
"""

from __future__ import annotations

import json
from pathlib import Path

from ..config import Config
from ..constants import (
    ARCHIVE_PREFIX,
    EXPIRATION_DAYS,
    GOVERNANCE_RETENTION_DAYS,
    REPLICATION_RTC_MINUTES,
)
from ..security import (
    admin_policy,
    agent_policy,
    bucket_policy,
    restore_policy,
    system_policy,
)
from .sim import default_lifecycle

ACCOUNT_PLACEHOLDER = "ACCOUNT"


def lifecycle_document() -> dict:
    doc = default_lifecycle()
    doc["Rules"].append(
        {
            "ID": "abort-incomplete-multipart",
            "Status": "Enabled",
            "Filter": {"Prefix": ""},
            "AbortIncompleteMultipartUpload": {"DaysAfterInitiation": 7},
        }
    )
    return doc


def replication_document(cfg: Config, role_arn: str, replica_key_arn: str) -> dict:
    return {
        "Role": role_arn,
        "Rules": [
            {
                "ID": "crr-to-hyderabad",
                "Priority": 1,
                "Status": "Enabled",
                "Filter": {"Prefix": ""},
                "DeleteMarkerReplication": {
                    "Status": "Disabled"
                },  # a delete in Mumbai must not erase the replica
                "SourceSelectionCriteria": {"SseKmsEncryptedObjects": {"Status": "Enabled"}},
                "Destination": {
                    "Bucket": f"arn:aws:s3:::{cfg.dr_bucket}",
                    "EncryptionConfiguration": {"ReplicaKmsKeyID": replica_key_arn},
                    "ReplicationTime": {
                        "Status": "Enabled",
                        "Time": {"Minutes": REPLICATION_RTC_MINUTES},
                    },
                    "Metrics": {
                        "Status": "Enabled",
                        "EventThreshold": {"Minutes": REPLICATION_RTC_MINUTES},
                    },
                },
            }
        ],
    }


def key_policy(account: str = ACCOUNT_PLACEHOLDER) -> dict:
    # Enable role-specific policies without referencing roles before their creation.
    return {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Sid": "EnableAccountIAM",
                "Effect": "Allow",
                "Principal": {"AWS": f"arn:aws:iam::{account}:root"},
                "Action": "kms:*",
                "Resource": "*",
            }
        ],
    }


def trust_policy(
    service: str | None = None, account: str = ACCOUNT_PLACEHOLDER, require_mfa: bool = False
) -> dict:
    principal = {"Service": service} if service else {"AWS": f"arn:aws:iam::{account}:root"}
    st = {"Effect": "Allow", "Principal": principal, "Action": "sts:AssumeRole"}
    if require_mfa:
        st["Condition"] = {"Bool": {"aws:MultiFactorAuthPresent": "true"}}
    return {"Version": "2012-10-17", "Statement": [st]}


def documents(cfg: Config, account: str = ACCOUNT_PLACEHOLDER) -> dict[str, dict]:
    from ..dr.statemachine import (
        build_state_machine,
        cloudwatch_alarms,
        eventbridge_rules,
    )

    pkey = f"arn:aws:kms:{cfg.primary_region}:{account}:key/KEY-ID"
    rkey = f"arn:aws:kms:{cfg.dr_region}:{account}:key/KEY-ID"
    return {
        "bucket_policy.json": bucket_policy(cfg.primary_bucket, pkey),
        "bucket_policy_replica.json": bucket_policy(cfg.dr_bucket, rkey),
        "lifecycle.json": lifecycle_document(),
        "replication.json": replication_document(
            cfg, f"arn:aws:iam::{account}:role/snapthyr-replication", rkey
        ),
        "object_lock.json": {
            "ObjectLockEnabled": "Enabled",
            "Rule": {"DefaultRetention": {"Mode": "GOVERNANCE", "Days": GOVERNANCE_RETENTION_DAYS}},
            "compliance_prefix": ARCHIVE_PREFIX,
            "compliance_days": EXPIRATION_DAYS,
        },
        "iam_backup_agent_policy.json": agent_policy(cfg.primary_bucket, pkey),
        "iam_restore_policy.json": restore_policy(cfg.primary_bucket, pkey),
        "iam_admin_policy.json": admin_policy(cfg.primary_bucket),
        "iam_system_policy.json": system_policy(cfg.primary_bucket),
        "iam_trust_admin_mfa.json": trust_policy(None, account, require_mfa=True),
        "kms_key_policy.json": key_policy(account),
        "state_machine.asl.json": build_state_machine(cfg, account),
        "eventbridge_rules.json": eventbridge_rules(cfg, account),
        "cloudwatch_alarms.json": cloudwatch_alarms(cfg, account),
    }


def export_documents(cfg: Config, outdir: str | Path, account: str = ACCOUNT_PLACEHOLDER) -> list[str]:
    out = Path(outdir)
    out.mkdir(parents=True, exist_ok=True)
    names = []
    for name, doc in documents(cfg, account).items():
        (out / name).write_text(json.dumps(doc, indent=2) + "\n")
        names.append(name)
    return names


class Provisioner:
    """Provision a dedicated Snapthyr deployment. Review before applying."""

    def __init__(self, cfg: Config, session=None, dry_run: bool = False):
        import boto3

        self.cfg, self.dry = cfg, dry_run
        self.session = session or boto3.Session()
        self.log: list[str] = []
        self.account = ACCOUNT_PLACEHOLDER
        if not dry_run:
            self.account = self.session.client("sts").get_caller_identity()["Account"]

    def step(self, msg: str) -> None:
        self.log.append(msg)

    def _c(self, svc: str, region: str):
        return self.session.client(svc, region_name=region)

    # ------------------------------------------------------------------ KMS
    def kms(self) -> tuple[str, str]:
        cfg = self.cfg
        self.step(
            f"KMS: multi-Region CMK in {cfg.primary_region} + replica in {cfg.dr_region}, rotation on"
        )
        if self.dry:
            return "KEY-ID", "KEY-ID"
        k = self._c("kms", cfg.primary_region)
        existing = None
        try:
            existing = k.describe_key(KeyId=f"alias/{cfg.kms_alias}")["KeyMetadata"]
        except k.exceptions.NotFoundException:
            pass
        if existing:
            if not existing["MultiRegion"]:
                raise ValueError("The alias must identify a multi-region key")
            key_id = existing["KeyId"]
        else:
            key_id = k.create_key(
                Description="Snapthyr backup CMK",
                MultiRegion=True,
                Policy=json.dumps(key_policy(self.account)),
                Tags=[{"TagKey": "project", "TagValue": "snapthyr"}],
            )["KeyMetadata"]["KeyId"]
            k.create_alias(AliasName=f"alias/{cfg.kms_alias}", TargetKeyId=key_id)
        k.enable_key_rotation(KeyId=key_id)
        d = self._c("kms", cfg.dr_region)
        try:
            d.describe_key(KeyId=key_id)
        except d.exceptions.NotFoundException:
            k.replicate_key(KeyId=key_id, ReplicaRegion=cfg.dr_region)
        pk = k.describe_key(KeyId=key_id)["KeyMetadata"]["Arn"]
        return pk, pk.replace(cfg.primary_region, cfg.dr_region)

    # ------------------------------------------------------------------- S3
    def bucket(self, name: str, region: str, key_arn: str, lock: bool = True) -> None:
        self.step(
            f"S3: bucket {name} in {region} (versioning, Object Lock, SSE-KMS default, public access blocked, policy)"
        )
        if self.dry:
            return
        s3 = self._c("s3", region)
        try:
            kw = dict(
                Bucket=name,
                ObjectLockEnabledForBucket=lock,
                CreateBucketConfiguration={"LocationConstraint": region},
            )
            s3.create_bucket(**kw)
        except s3.exceptions.BucketAlreadyOwnedByYou:
            pass
        s3.put_bucket_versioning(Bucket=name, VersioningConfiguration={"Status": "Enabled"})
        s3.put_public_access_block(
            Bucket=name,
            PublicAccessBlockConfiguration={
                "BlockPublicAcls": True,
                "IgnorePublicAcls": True,
                "BlockPublicPolicy": True,
                "RestrictPublicBuckets": True,
            },
        )
        s3.put_bucket_encryption(
            Bucket=name,
            ServerSideEncryptionConfiguration={
                "Rules": [
                    {
                        "ApplyServerSideEncryptionByDefault": {
                            "SSEAlgorithm": "aws:kms",
                            "KMSMasterKeyID": key_arn,
                        },
                        "BucketKeyEnabled": True,
                    }
                ]
            },
        )
        if lock:
            s3.put_object_lock_configuration(
                Bucket=name,
                ObjectLockConfiguration={
                    "ObjectLockEnabled": "Enabled",
                    "Rule": {
                        "DefaultRetention": {
                            "Mode": "GOVERNANCE",
                            "Days": GOVERNANCE_RETENTION_DAYS,
                        }
                    },
                },
            )
        s3.put_bucket_policy(Bucket=name, Policy=json.dumps(bucket_policy(name, key_arn)))

    def lifecycle(self) -> None:
        self.step(
            "S3: lifecycle (30 d IA, 90 d Glacier, 365 d Deep Archive, expire after 2555 d + generation overlap, noncurrent 90 d)"
        )
        if not self.dry:
            for region, b in (
                (self.cfg.primary_region, self.cfg.primary_bucket),
                (self.cfg.dr_region, self.cfg.dr_bucket),
            ):
                self._c("s3", region).put_bucket_lifecycle_configuration(
                    Bucket=b, LifecycleConfiguration=lifecycle_document()
                )

    def replication(self, replica_key_arn: str) -> None:
        self.step(
            f"S3: cross-region replication {self.cfg.primary_region} -> {self.cfg.dr_region} with RTC 15 min"
        )
        if self.dry:
            return
        iam = self.session.client("iam")
        role = "snapthyr-replication"
        try:
            arn = iam.create_role(
                RoleName=role, AssumeRolePolicyDocument=json.dumps(trust_policy("s3.amazonaws.com"))
            )["Role"]["Arn"]
        except iam.exceptions.EntityAlreadyExistsException:
            arn = iam.get_role(RoleName=role)["Role"]["Arn"]
        iam.put_role_policy(
            RoleName=role,
            PolicyName="replicate",
            PolicyDocument=json.dumps(
                {
                    "Version": "2012-10-17",
                    "Statement": [
                        {
                            "Effect": "Allow",
                            "Action": [
                                "s3:GetReplicationConfiguration",
                                "s3:ListBucket",
                                "s3:GetObjectVersionForReplication",
                                "s3:GetObjectVersionAcl",
                                "s3:GetObjectVersionTagging",
                                "s3:GetObjectRetention",
                                "s3:GetObjectLegalHold",
                            ],
                            "Resource": [
                                f"arn:aws:s3:::{self.cfg.primary_bucket}",
                                f"arn:aws:s3:::{self.cfg.primary_bucket}/*",
                            ],
                        },
                        {
                            "Effect": "Allow",
                            "Action": [
                                "s3:ReplicateObject",
                                "s3:ReplicateDelete",
                                "s3:ReplicateTags",
                                "s3:ObjectOwnerOverrideToBucketOwner",
                            ],
                            "Resource": f"arn:aws:s3:::{self.cfg.dr_bucket}/*",
                        },
                        {
                            "Effect": "Allow",
                            "Action": ["kms:Decrypt", "kms:Encrypt", "kms:GenerateDataKey"],
                            "Resource": [
                                replica_key_arn,
                                replica_key_arn.replace(self.cfg.dr_region, self.cfg.primary_region),
                            ],
                        },
                    ],
                }
            ),
        )
        self._c("s3", self.cfg.primary_region).put_bucket_replication(
            Bucket=self.cfg.primary_bucket,
            ReplicationConfiguration=replication_document(self.cfg, arn, replica_key_arn),
        )

    # ------------------------------------------------------------------ IAM
    def iam_roles(self, key_arn: str) -> None:
        self.step("IAM: backup-agent (no delete), restore (decrypt only), admin (MFA required) roles")
        if self.dry:
            return
        iam = self.session.client("iam")
        for name, pol, trust in (
            (
                "snapthyr-backup-agent",
                agent_policy(self.cfg.primary_bucket, key_arn),
                trust_policy("ec2.amazonaws.com"),
            ),
            (
                "snapthyr-restore",
                restore_policy(self.cfg.primary_bucket, key_arn),
                trust_policy("ec2.amazonaws.com"),
            ),
            (
                "snapthyr-admin",
                admin_policy(self.cfg.primary_bucket),
                trust_policy(None, self.account, True),
            ),
            (
                "snapthyr-system",
                system_policy(self.cfg.primary_bucket),
                trust_policy("lambda.amazonaws.com"),
            ),
        ):
            if name == "snapthyr-backup-agent":
                pol["Statement"].append(
                    {
                        "Effect": "Allow",
                        "Action": "sns:Publish",
                        "Resource": f"arn:aws:sns:{self.cfg.primary_region}:{self.account}:snapthyr-alerts",
                    }
                )
            if name == "snapthyr-restore":
                replica_key = key_arn.replace(self.cfg.primary_region, self.cfg.dr_region)
                pol["Statement"].extend(restore_policy(self.cfg.dr_bucket, replica_key)["Statement"])
            try:
                iam.create_role(RoleName=name, AssumeRolePolicyDocument=json.dumps(trust))
            except iam.exceptions.EntityAlreadyExistsException:
                iam.update_assume_role_policy(RoleName=name, PolicyDocument=json.dumps(trust))
            iam.put_role_policy(
                RoleName=name, PolicyName=f"{name}-policy", PolicyDocument=json.dumps(pol)
            )

    # ----------------------------------------------------- notifications/audit
    def notifications(self) -> str:
        self.step("SNS: alert topic with e-mail/SMS subscriptions")
        if self.dry:
            return "arn:aws:sns:REGION:ACCOUNT:snapthyr-alerts"
        sns = self._c("sns", self.cfg.primary_region)
        arn = sns.create_topic(Name="snapthyr-alerts")["TopicArn"]
        for e in self.cfg.alert_emails:
            sns.subscribe(TopicArn=arn, Protocol="email", Endpoint=e)
        for p in self.cfg.alert_phones:
            sns.subscribe(TopicArn=arn, Protocol="sms", Endpoint=p)
        return arn

    def audit(self) -> None:
        self.step(
            "CloudTrail: all-region trail with S3 data events and log-file validation into a separate log bucket"
        )
        if self.dry:
            return
        region, logb = self.cfg.primary_region, f"{self.cfg.primary_bucket}-audit-logs"
        s3 = self._c("s3", region)
        try:
            s3.create_bucket(
                Bucket=logb,
                ObjectLockEnabledForBucket=True,
                CreateBucketConfiguration={"LocationConstraint": region},
            )
        except s3.exceptions.BucketAlreadyOwnedByYou:
            pass
        s3.put_bucket_versioning(Bucket=logb, VersioningConfiguration={"Status": "Enabled"})
        s3.put_object_lock_configuration(
            Bucket=logb,
            ObjectLockConfiguration={
                "ObjectLockEnabled": "Enabled",
                "Rule": {"DefaultRetention": {"Mode": "GOVERNANCE", "Days": 30}},
            },
        )
        s3.put_bucket_policy(
            Bucket=logb,
            Policy=json.dumps(
                {
                    "Version": "2012-10-17",
                    "Statement": [
                        {
                            "Sid": "AclCheck",
                            "Effect": "Allow",
                            "Principal": {"Service": "cloudtrail.amazonaws.com"},
                            "Action": "s3:GetBucketAcl",
                            "Resource": f"arn:aws:s3:::{logb}",
                        },
                        {
                            "Sid": "Write",
                            "Effect": "Allow",
                            "Principal": {"Service": "cloudtrail.amazonaws.com"},
                            "Action": "s3:PutObject",
                            "Resource": f"arn:aws:s3:::{logb}/AWSLogs/{self.account}/*",
                            "Condition": {"StringEquals": {"s3:x-amz-acl": "bucket-owner-full-control"}},
                        },
                    ],
                }
            ),
        )
        ct = self._c("cloudtrail", region)
        try:
            ct.create_trail(
                Name="snapthyr-trail",
                S3BucketName=logb,
                IsMultiRegionTrail=True,
                EnableLogFileValidation=True,
            )
        except ct.exceptions.TrailAlreadyExistsException:
            ct.update_trail(
                Name="snapthyr-trail",
                S3BucketName=logb,
                IsMultiRegionTrail=True,
                EnableLogFileValidation=True,
            )
        ct.put_event_selectors(
            TrailName="snapthyr-trail",
            EventSelectors=[
                {
                    "ReadWriteType": "All",
                    "IncludeManagementEvents": True,
                    "DataResources": [
                        {
                            "Type": "AWS::S3::Object",
                            "Values": [
                                f"arn:aws:s3:::{self.cfg.primary_bucket}/",
                                f"arn:aws:s3:::{self.cfg.dr_bucket}/",
                            ],
                        }
                    ],
                }
            ],
        )
        ct.start_logging(Name="snapthyr-trail")

    def monitoring(self, topic_arn: str) -> None:
        from ..dr.statemachine import cloudwatch_alarms

        self.step("CloudWatch: replication latency and failed Backup jobs -> SNS")
        if self.dry:
            return
        cw = self._c("cloudwatch", self.cfg.primary_region)
        for a in cloudwatch_alarms(self.cfg, self.account).values():
            a = dict(a)
            a["AlarmActions"] = [topic_arn]
            cw.put_metric_alarm(**a)

    def aws_backup(self) -> None:
        self.step("AWS Backup: scheduled RDS/EBS snapshots with cross-region copy to the DR region")
        if self.dry:
            return
        selection = self.cfg.dr.get("backup_resources", [])
        if not selection:
            self.step("No RDS/EBS ARNs selected. Skipping optional AWS Backup plan.")
            return
        for region in (self.cfg.primary_region, self.cfg.dr_region):
            b = self._c("backup", region)
            try:
                b.create_backup_vault(BackupVaultName="snapthyr-vault")
            except b.exceptions.AlreadyExistsException:
                pass
        b = self._c("backup", self.cfg.primary_region)
        plan = b.create_backup_plan(
            CreatorRequestId="snapthyr-hourly-1",
            BackupPlan={
                "BackupPlanName": "snapthyr-tier1",
                "Rules": [
                    {
                        "RuleName": "tier1-hourly",
                        "TargetBackupVaultName": "snapthyr-vault",
                        "ScheduleExpression": "cron(0 * * * ? *)",
                        "StartWindowMinutes": 60,
                        "Lifecycle": {"DeleteAfterDays": 35},
                        "CopyActions": [
                            {
                                "DestinationBackupVaultArn": f"arn:aws:backup:{self.cfg.dr_region}:{self.account}:backup-vault:snapthyr-vault"
                            }
                        ],
                    }
                ],
            },
        )

        b.create_backup_selection(
            BackupPlanId=plan["BackupPlanId"],
            CreatorRequestId="snapthyr-selection-1",
            BackupSelection={
                "SelectionName": "Critical",
                "IamRoleArn": self.cfg.dr["backup_role_arn"],
                "Resources": selection,
            },
        )

    # ------------------------------------------------------------------- run
    def run(self) -> list[str]:
        if (
            self.cfg.dr.get("backup_resources")
            and self.cfg.dr.get("backup_role_arn", "REPLACE") == "REPLACE"
        ):
            raise ValueError("Set the AWS Backup service role before provisioning")
        pk, rk = self.kms()
        self.bucket(self.cfg.primary_bucket, self.cfg.primary_region, pk)
        self.bucket(self.cfg.dr_bucket, self.cfg.dr_region, rk)
        self.lifecycle()
        self.replication(rk)
        self.iam_roles(pk)
        topic = self.notifications()
        if not self.dry:
            self.cfg.kms_key_id = pk
            self.cfg.sns_topic_arn = topic
            self.cfg.save()
        self.audit()
        self.monitoring(topic)
        self.aws_backup()
        self.step(
            "Lambda / Step Functions / EventBridge / Route 53: run `python -m snapthyr deploy-dr` (see dr/deploy.py)"
        )
        return self.log
