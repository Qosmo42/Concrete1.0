"""Configuration for Snapthyr (JSON file, single-writer workspace)."""

from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass, field
from pathlib import Path

from .constants import (
    CHUNK_AVG,
    CHUNK_MAX,
    CHUNK_MIN,
    DR_BUCKET,
    DR_REGION,
    PRIMARY_BUCKET,
    PRIMARY_REGION,
)


def default_home() -> Path:
    return Path(os.environ.get("SNAPTHYR_HOME", Path.home() / ".snapthyr"))


@dataclass
class Config:
    home: str = field(default_factory=lambda: str(default_home()))
    backend: str = "local"  # local (simulated AWS) | aws
    primary_region: str = PRIMARY_REGION  # Mumbai
    dr_region: str = DR_REGION  # Hyderabad
    primary_bucket: str = PRIMARY_BUCKET
    dr_bucket: str = DR_BUCKET
    kms_alias: str = "snapthyr-backup"
    kms_key_id: str = "snapthyr-cmk-1"  # local key id or AWS key id/ARN
    chunk_min: int = CHUNK_MIN
    chunk_avg: int = CHUNK_AVG
    chunk_max: int = CHUNK_MAX
    sim_replication_latency_s: float = 0.0
    database_url: str = ""  # e.g. mysql+pymysql://user:pw@rds-host/snapthyr
    alert_emails: list = field(default_factory=list)
    alert_phones: list = field(default_factory=list)
    sns_topic_arn: str = ""
    aws_profiles: dict = field(
        default_factory=lambda: {"backup": None, "restore": None, "admin": None, "system": None}
    )
    exclude_patterns: list = field(default_factory=lambda: ["*.tmp", "*.swp", "__pycache__", ".git"])
    # DR (pilot light) parameters for the Tier-1 web application
    dr: dict = field(
        default_factory=lambda: {
            "app_name": "webapp",
            "health_url": "https://app.example.in/health",
            "dr_endpoint": "dr.app.example.in",
            "ami_name_prefix": "webapp-",
            "instance_type": "t3.small",
            "rds_identifier": "webapp-db",
            "rds_class": "db.t3.micro",
            "hosted_zone_id": "Z0000000EXAMPLE",
            "record_name": "app.example.in.",
            "smoke_paths": ["/", "/health"],
            "use_read_replica": False,
        }
    )
    dashboard: dict = field(
        default_factory=lambda: {"host": "127.0.0.1", "port": 8371, "secret_key": ""}
    )

    # ------------------------------------------------------------------ paths
    @property
    def home_path(self) -> Path:
        return Path(self.home)

    @property
    def catalog_path(self) -> Path:
        return self.home_path / "catalog.db"

    @property
    def sim_root(self) -> Path:
        return self.home_path / "sim-cloud"

    @property
    def kms_root(self) -> Path:
        return self.home_path / "kms"

    @property
    def config_path(self) -> Path:
        return self.home_path / "config.json"

    # --------------------------------------------------------------- persist
    def save(self) -> None:
        self.home_path.mkdir(parents=True, exist_ok=True, mode=0o700)
        from .util import atomic_write

        atomic_write(self.config_path, json.dumps(asdict(self), indent=2).encode())

    @classmethod
    def load(cls, home: str | Path | None = None) -> Config:
        home = Path(home) if home else default_home()
        home = home.expanduser().resolve()
        p = home / "config.json"
        if p.exists():
            data = json.loads(p.read_text())
            valid = {k: v for k, v in data.items() if k in cls.__dataclass_fields__}
            valid["home"] = str(home)
            return cls(**valid)
        return cls(home=str(home))
