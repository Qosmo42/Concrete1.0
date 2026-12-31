"""Principals (IAM roles) and the policy documents from 3.3.4 and 3.3.6."""

from __future__ import annotations

from dataclasses import dataclass

from .constants import ARCHIVE_PREFIX, PRIMARY_BUCKET


@dataclass(frozen=True)
class Principal:
    name: str
    role: str  # backup | restore | admin | system
    mfa: bool = False  # was MFA used to obtain this session?
    secure_transport: bool = True  # request made over TLS

    def with_mfa(self) -> Principal:
        return Principal(self.name, self.role, True, self.secure_transport)

    def insecure(self) -> Principal:
        return Principal(self.name, self.role, self.mfa, False)


def agent_policy(
    bucket: str = PRIMARY_BUCKET, key_arn: str = "arn:aws:kms:ap-south-1:ACCOUNT:key/KEY-ID"
) -> dict:
    """The least-privilege policy of the backup agent, verbatim from 3.3.6."""
    return {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Action": [
                    "s3:PutObject",
                    "s3:GetObject",
                    "s3:ListBucket",
                    "s3:AbortMultipartUpload",
                    "s3:PutObjectRetention",
                ],
                "Resource": [f"arn:aws:s3:::{bucket}", f"arn:aws:s3:::{bucket}/*"],
            },
            {
                "Effect": "Allow",
                "Action": ["kms:GenerateDataKey", "kms:DescribeKey"],
                "Resource": key_arn,
            },
            {
                "Effect": "Allow",
                "Action": ["kms:Decrypt"],
                "Resource": key_arn,
                "Condition": {"StringLike": {"kms:ViaService": "s3.*.amazonaws.com"}},
            },
            {
                "Effect": "Deny",
                "Action": [
                    "s3:DeleteObject",
                    "s3:DeleteObjectVersion",
                    "s3:PutBucketObjectLockConfiguration",
                    "s3:PutLifecycleConfiguration",
                ],
                "Resource": "*",
            },
        ],
    }


def restore_policy(
    bucket: str = PRIMARY_BUCKET, key_arn: str = "arn:aws:kms:ap-south-1:ACCOUNT:key/KEY-ID"
) -> dict:
    return {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Action": [
                    "s3:GetObject",
                    "s3:GetObjectVersion",
                    "s3:ListBucket",
                    "s3:ListBucketVersions",
                    "s3:RestoreObject",
                ],
                "Resource": [f"arn:aws:s3:::{bucket}", f"arn:aws:s3:::{bucket}/*"],
            },
            {
                "Effect": "Allow",
                "Action": ["kms:Decrypt", "kms:DescribeKey", "kms:GenerateDataKey"],
                "Resource": key_arn,
                "Condition": {"StringLike": {"kms:ViaService": "s3.*.amazonaws.com"}},
            },
            {"Effect": "Allow", "Action": ["kms:Decrypt", "kms:DescribeKey"], "Resource": key_arn},
            {
                "Effect": "Deny",
                "Action": ["s3:PutObject", "s3:DeleteObject", "s3:DeleteObjectVersion"],
                "Resource": "*",
            },
        ],
    }


def admin_policy(bucket: str = PRIMARY_BUCKET) -> dict:
    """Administrators manage the bucket but hold no governance-bypass permission,
    so Object Lock still protects backups from a compromised admin account."""
    return {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Action": ["s3:*"],
                "Resource": [f"arn:aws:s3:::{bucket}", f"arn:aws:s3:::{bucket}/*"],
            },
            {"Effect": "Deny", "Action": ["s3:BypassGovernanceRetention"], "Resource": "*"},
        ],
    }


def system_policy(bucket: str = PRIMARY_BUCKET) -> dict:
    """Lambda verifier / replication service role."""
    return {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Action": [
                    "s3:GetObject",
                    "s3:GetObjectVersion",
                    "s3:ListBucket",
                    "s3:PutObject",
                    "s3:RestoreObject",
                ],
                "Resource": [f"arn:aws:s3:::{bucket}", f"arn:aws:s3:::{bucket}/*"],
            },
            {
                "Effect": "Deny",
                "Action": ["s3:DeleteObject", "s3:DeleteObjectVersion"],
                "Resource": "*",
            },
        ],
    }


def policy_for(role: str, bucket: str, key_arn: str) -> dict:
    if role == "backup":
        return agent_policy(bucket, key_arn)
    if role == "restore":
        return restore_policy(bucket, key_arn)
    if role == "admin":
        return admin_policy(bucket)
    return system_policy(bucket)


def bucket_policy(bucket: str, kms_key_arn: str) -> dict:
    """Resource policy (3.3.4/3.3.6): force SSE-KMS with the designated key, force
    TLS, and require MFA to delete object versions."""
    obj = f"arn:aws:s3:::{bucket}/*"
    both = [f"arn:aws:s3:::{bucket}", obj]
    return {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Sid": "DenyWrongEncryptionHeader",
                "Effect": "Deny",
                "Principal": "*",
                "Action": "s3:PutObject",
                "Resource": obj,
                "Condition": {"StringNotEquals": {"s3:x-amz-server-side-encryption": "aws:kms"}},
            },
            {
                "Sid": "DenyMissingEncryptionHeader",
                "Effect": "Deny",
                "Principal": "*",
                "Action": "s3:PutObject",
                "Resource": obj,
                "Condition": {"Null": {"s3:x-amz-server-side-encryption": "true"}},
            },
            {
                "Sid": "DenyWrongKmsKey",
                "Effect": "Deny",
                "Principal": "*",
                "Action": "s3:PutObject",
                "Resource": obj,
                "Condition": {
                    "StringNotEquals": {"s3:x-amz-server-side-encryption-aws-kms-key-id": kms_key_arn}
                },
            },
            {
                "Sid": "DenyOldTLS",
                "Effect": "Deny",
                "Principal": "*",
                "Action": "s3:*",
                "Resource": both,
                "Condition": {
                    "NumericLessThan": {"s3:TlsVersion": "1.2"},
                    "Bool": {"aws:PrincipalIsAWSService": "false"},
                },
            },
            {
                "Sid": "DenyInsecureTransport",
                "Effect": "Deny",
                "Principal": "*",
                "Action": "s3:*",
                "Resource": both,
                "Condition": {"Bool": {"aws:SecureTransport": "false"}},
            },
            {
                "Sid": "DenyVersionDeleteWithoutMFA",
                "Effect": "Deny",
                "Principal": "*",
                "Action": "s3:DeleteObjectVersion",
                "Resource": obj,
                "Condition": {"BoolIfExists": {"aws:MultiFactorAuthPresent": "false"}},
            },
        ],
    }


def object_lock_rules() -> dict:
    """Governance (30 d) on everything, compliance retention on the archive prefix."""
    return {
        "default": {"Mode": "GOVERNANCE", "Days": 30},
        "compliance_prefix": ARCHIVE_PREFIX,
        "compliance_days": 2555,
    }
