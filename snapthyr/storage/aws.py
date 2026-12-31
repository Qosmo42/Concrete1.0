"""Amazon S3 backend (boto3). Same interface as the simulator."""

from __future__ import annotations

from datetime import UTC
from typing import Any

from ..constants import MULTIPART_PART_SIZE, STANDARD
from ..errors import (
    AccessDenied,
    ArchivedObject,
    NoSuchKey,
    RetentionActive,
    ServiceUnavailable,
)
from .base import ObjectInfo, ObjectStore


def _translate(e: Exception, key: str = ""):
    from botocore.exceptions import BotoCoreError, ClientError

    if isinstance(e, ClientError):
        code = e.response.get("Error", {}).get("Code", "")
        msg = e.response.get("Error", {}).get("Message", str(e))
        if code in ("NoSuchKey", "404", "NoSuchVersion"):
            return NoSuchKey(key)
        if code == "InvalidObjectState":
            return ArchivedObject(f"{key}: object is archived; request a restore first")
        if code in ("AccessDenied", "403", "AllAccessDisabled"):
            if "retention" in msg.lower() or "object lock" in msg.lower():
                return RetentionActive(msg)
            return AccessDenied(msg)
        if code in ("ServiceUnavailable", "SlowDown", "InternalError", "RequestTimeout"):
            return ServiceUnavailable(msg)
    if isinstance(e, BotoCoreError):
        return ServiceUnavailable(str(e))
    return e


class AwsS3Store(ObjectStore):
    def __init__(self, bucket: str, region: str, kms_key_arn: str, session=None, role: str = "backup"):
        import boto3

        self.bucket, self.region, self.kms_key_arn, self.role = bucket, region, kms_key_arn, role
        self.session = session or boto3.Session(region_name=region)
        self.s3 = self.session.client("s3", region_name=region)

    def _info_from_head(self, key: str, r: dict) -> ObjectInfo:
        return ObjectInfo(
            key=key,
            version_id=r.get("VersionId", ""),
            size=r.get("ContentLength", 0),
            etag=r.get("ETag", "").strip('"'),
            checksum_sha256=r.get("ChecksumSHA256", ""),
            storage_class=r.get("StorageClass", STANDARD),
            last_modified=str(r.get("LastModified", "")),
            retain_until=str(r["ObjectLockRetainUntilDate"])
            if r.get("ObjectLockRetainUntilDate")
            else None,
            lock_mode=r.get("ObjectLockMode"),
            restore_ready='ongoing-request="false"' in r.get("Restore", ""),
            replication_status=r.get("ReplicationStatus"),
            kms_key_id=r.get("SSEKMSKeyId"),
            metadata=r.get("Metadata", {}),
        )

    @staticmethod
    def retention(key):
        from datetime import datetime, timedelta

        if key.startswith("archive/"):
            return {
                "ObjectLockMode": "COMPLIANCE",
                "ObjectLockRetainUntilDate": datetime.now(UTC) + timedelta(days=2555),
            }
        return {}

    def put_object(
        self, key, body, *, storage_class=STANDARD, metadata=None, retention_days=None
    ) -> ObjectInfo:
        try:
            r = self.s3.put_object(
                Bucket=self.bucket,
                Key=key,
                Body=body,
                StorageClass=storage_class,
                ServerSideEncryption="aws:kms",
                SSEKMSKeyId=self.kms_key_arn,
                ChecksumAlgorithm="SHA256",
                Metadata=metadata or {},
                **self.retention(key),
            )
        except Exception as e:
            raise _translate(e, key) from e
        return ObjectInfo(
            key=key,
            version_id=r.get("VersionId", ""),
            size=len(body),
            etag=r["ETag"].strip('"'),
            checksum_sha256=r.get("ChecksumSHA256", ""),
            storage_class=storage_class,
            kms_key_id=r.get("SSEKMSKeyId"),
        )

    def put_multipart(
        self, key, body, *, part_size=MULTIPART_PART_SIZE, storage_class=STANDARD, metadata=None
    ) -> ObjectInfo:
        up = None
        try:
            up = self.s3.create_multipart_upload(
                Bucket=self.bucket,
                Key=key,
                StorageClass=storage_class,
                ServerSideEncryption="aws:kms",
                SSEKMSKeyId=self.kms_key_arn,
                ChecksumAlgorithm="SHA256",
                Metadata=metadata or {},
                **self.retention(key),
            )
            parts = []
            for n, off in enumerate(range(0, max(len(body), 1), part_size), start=1):
                chunk = body[off : off + part_size]
                pr = self.s3.upload_part(
                    Bucket=self.bucket,
                    Key=key,
                    UploadId=up["UploadId"],
                    PartNumber=n,
                    Body=chunk,
                    ChecksumAlgorithm="SHA256",
                )
                parts.append(
                    {"ETag": pr["ETag"], "PartNumber": n, "ChecksumSHA256": pr["ChecksumSHA256"]}
                )
            r = self.s3.complete_multipart_upload(
                Bucket=self.bucket,
                Key=key,
                UploadId=up["UploadId"],
                MultipartUpload={"Parts": parts},
            )
        except Exception as e:
            if up:
                try:
                    self.s3.abort_multipart_upload(Bucket=self.bucket, Key=key, UploadId=up["UploadId"])
                except Exception:  # noqa: BLE001
                    pass
            raise _translate(e, key) from e
        return ObjectInfo(
            key=key,
            version_id=r.get("VersionId", ""),
            size=len(body),
            etag=r["ETag"].strip('"'),
            checksum_sha256=r.get("ChecksumSHA256", ""),
            storage_class=storage_class,
        )

    def delete_object(self, key, version_id=None) -> None:
        try:
            kw: dict[str, Any] = dict(Bucket=self.bucket, Key=key)
            if version_id:
                kw["VersionId"] = version_id
            self.s3.delete_object(**kw)
        except Exception as e:
            raise _translate(e, key) from e

    def get_object(self, key, version_id=None) -> bytes:
        try:
            kw: dict[str, Any] = dict(Bucket=self.bucket, Key=key)
            if version_id:
                kw["VersionId"] = version_id
            return self.s3.get_object(**kw)["Body"].read()
        except Exception as e:
            raise _translate(e, key) from e

    def head_object(self, key, version_id=None) -> ObjectInfo:
        try:
            kw: dict[str, Any] = dict(Bucket=self.bucket, Key=key)
            if version_id:
                kw["VersionId"] = version_id
            return self._info_from_head(key, self.s3.head_object(**kw))
        except Exception as e:
            raise _translate(e, key) from e

    def list_objects(self, prefix="") -> list[ObjectInfo]:
        out: list[ObjectInfo] = []
        try:
            for page in self.s3.get_paginator("list_objects_v2").paginate(
                Bucket=self.bucket, Prefix=prefix
            ):
                for o in page.get("Contents", []):
                    out.append(
                        ObjectInfo(
                            key=o["Key"],
                            version_id="",
                            size=o["Size"],
                            etag=o["ETag"].strip('"'),
                            storage_class=o.get("StorageClass", STANDARD),
                            last_modified=str(o["LastModified"]),
                        )
                    )
        except Exception as e:
            raise _translate(e) from e
        return out

    def list_versions(self, prefix="") -> list[ObjectInfo]:
        out: list[ObjectInfo] = []
        try:
            for page in self.s3.get_paginator("list_object_versions").paginate(
                Bucket=self.bucket, Prefix=prefix
            ):
                for v in page.get("Versions", []):
                    out.append(
                        ObjectInfo(
                            key=v["Key"],
                            version_id=v["VersionId"],
                            size=v["Size"],
                            etag=v["ETag"].strip('"'),
                            storage_class=v.get("StorageClass", STANDARD),
                            last_modified=str(v["LastModified"]),
                            is_latest=v["IsLatest"],
                        )
                    )
                for m in page.get("DeleteMarkers", []):
                    out.append(
                        ObjectInfo(
                            key=m["Key"],
                            version_id=m["VersionId"],
                            size=0,
                            last_modified=str(m["LastModified"]),
                            is_latest=m["IsLatest"],
                            is_delete_marker=True,
                        )
                    )
        except Exception as e:
            raise _translate(e) from e
        return out

    def restore_object(self, key, days=7, tier="Standard") -> None:
        try:
            self.s3.restore_object(
                Bucket=self.bucket,
                Key=key,
                RestoreRequest={"Days": days, "GlacierJobParameters": {"Tier": tier}},
            )
        except Exception as e:
            ce = _translate(e, key)
            if "RestoreAlreadyInProgress" in str(e):
                return
            raise ce from e
