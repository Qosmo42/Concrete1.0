"""Wires configuration, clock, catalogue, KMS, storage and alerting together."""

from __future__ import annotations

from pathlib import Path

from .alerts import Notifier
from .catalog import Catalog
from .clock import Clock
from .config import Config
from .crypto.kms import KMS, AwsKMS, LocalKMS
from .security import Principal
from .storage.base import ObjectStore

ROLE_PRINCIPALS = {
    "backup": Principal("snapthyr-backup-agent", "backup"),
    "restore": Principal("snapthyr-restore", "restore"),
    "admin": Principal("snapthyr-admin", "admin", mfa=True),
    "system": Principal("snapthyr-system", "system"),
}


class Runtime:
    def __init__(
        self,
        cfg: Config | None = None,
        clock: Clock | None = None,
        catalog: Catalog | None = None,
        *,
        recovery=False,
    ):
        self.cfg = cfg or Config.load()
        cfg = self.cfg
        cfg.home_path.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.local = cfg.backend == "local"
        if cfg.backend not in {"local", "aws"} or cfg.primary_region == cfg.dr_region:
            raise ValueError("Choose a valid backend and two distinct regions")
        if self.local:
            for part in [cfg.primary_region, cfg.dr_region, cfg.kms_key_id]:
                if not part or part in {".", ".."} or Path(part).name != part:
                    raise ValueError("Invalid local storage identifier")
            key = cfg.kms_root / (cfg.kms_key_id + ".json")
            if (cfg.sim_root.exists() or cfg.catalog_path.exists()) and not key.is_file():
                raise RuntimeError(
                    "Missing local recovery key. Restore the original key directory before starting."
                )
            if not recovery and cfg.sim_root.exists() and not cfg.catalog_path.exists():
                raise RuntimeError(
                    "Missing catalogue. Recover it in a separate workspace before starting."
                )

        self.clock = clock or Clock()
        self.catalog = catalog or Catalog(":memory:" if recovery else cfg.catalog_path, self.clock)
        if self.catalog.setting("backend", cfg.backend) != cfg.backend:
            self.catalog.close()
            raise ValueError("Storage backend changed. Use a separate workspace for each backend.")
        self.catalog.save_setting("backend", cfg.backend)
        if self.local and not recovery and self.catalog.one("SELECT 1 FROM chunks LIMIT 1"):
            for region in (cfg.primary_region, cfg.dr_region):
                if not (cfg.sim_root / region / "index.db").is_file():
                    self.catalog.close()
                    raise RuntimeError(
                        f"Missing storage index in {region}. Preserve the workspace before recovery."
                    )
        self.cloud = None
        if self.local:
            from .storage.sim import SimCloud

            self.kms: KMS = LocalKMS(cfg.kms_root, cfg.kms_key_id, self.clock)
            import base64
            import hashlib
            import json

            material = json.loads(self.kms.path.read_text())["versions"][0]["material"]
            identity = hashlib.sha256(base64.b64decode(material, validate=True)).hexdigest()
            if self.catalog.setting("key_fingerprint", identity) != identity:
                self.catalog.close()
                raise RuntimeError(
                    "The local key does not match this catalogue. Restore its original keys."
                )
            self.catalog.save_setting("key_fingerprint", identity)
            self.cloud = SimCloud(
                cfg.sim_root,
                self.clock,
                self.kms.describe()["arn"],
                cfg.primary_region,
                cfg.dr_region,
                cfg.primary_bucket,
                cfg.dr_bucket,
                cfg.sim_replication_latency_s,
            )
            sns = None
        else:
            import boto3

            self.kms = AwsKMS(
                cfg.kms_key_id,
                cfg.primary_region,
                profiles=cfg.aws_profiles,
                dr_region=cfg.dr_region,
            )
            sns = (
                boto3.Session(
                    profile_name=cfg.aws_profiles.get("backup"), region_name=cfg.primary_region
                ).client("sns")
                if cfg.sns_topic_arn
                else None
            )
        self.notifier = Notifier(self.catalog, sns, cfg.sns_topic_arn)

    # ----------------------------------------------------------------- storage
    def store(self, region: str, role: str = "backup", mfa: bool | None = None) -> ObjectStore:
        p = ROLE_PRINCIPALS[role]
        if mfa is not None and mfa != p.mfa:
            p = Principal(p.name, p.role, mfa)
        if self.local:
            return self.cloud.store(region, p)
        import boto3

        from .storage.aws import AwsS3Store

        profile = self.cfg.aws_profiles.get(role)
        session = (
            boto3.Session(profile_name=profile, region_name=region)
            if profile
            else boto3.Session(region_name=region)
        )
        bucket = self.cfg.primary_bucket if region == self.cfg.primary_region else self.cfg.dr_bucket
        key_arn = self.cfg.kms_key_id.replace(self.cfg.primary_region, region)
        if role == "backup" and not key_arn.startswith("arn:"):
            key_arn = session.client("kms").describe_key(KeyId=key_arn)["KeyMetadata"]["Arn"]
        return AwsS3Store(bucket, region, key_arn, session, role)

    def primary(self, role: str = "backup", mfa: bool | None = None) -> ObjectStore:
        return self.store(self.cfg.primary_region, role, mfa)

    def replica(self, role: str = "restore", mfa: bool | None = None) -> ObjectStore:
        return self.store(self.cfg.dr_region, role, mfa)

    def close(self) -> None:
        self.catalog.close()
        if self.local:
            for bucket in self.cloud.buckets.values():
                bucket.db.close()
