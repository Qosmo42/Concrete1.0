"""Key management: envelope-encryption key hierarchy (Figure 3.8).

``LocalKMS`` is a faithful local stand-in for AWS KMS:
* the customer master key (CMK) never leaves the service object;
* a per-job 256-bit data key (DEK) is generated and returned both in plaintext
  and wrapped by the CMK;
* the key policy lets only the *backup* role generate keys and only the *restore*
  role decrypt (3.3.6);
* the CMK rotates automatically every year (old versions stay usable);
* disabling the CMK blocks every decrypt immediately: the owner's kill switch (ST8).

``AwsKMS`` offers the same interface on top of boto3.
"""

from __future__ import annotations

import base64
import json
import os
import secrets
from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from ..clock import Clock, iso, parse_iso
from ..errors import AccessDenied, KeyDisabled
from ..util import atomic_write

ROTATION_DAYS = 365
MAGIC = b"CBK1"

# Key policy (3.3.6): role -> allowed KMS actions
KEY_POLICY = {
    "backup": {"kms:GenerateDataKey", "kms:DescribeKey"},
    "restore": {"kms:Decrypt", "kms:DescribeKey"},
    "admin": {
        "kms:DescribeKey",
        "kms:DisableKey",
        "kms:EnableKey",
        "kms:EnableKeyRotation",
        "kms:ScheduleKeyDeletion",
        "kms:RotateKey",
    },
    "system": {"kms:GenerateDataKey", "kms:Decrypt", "kms:DescribeKey"},  # Lambda verifier
}


@dataclass
class DataKey:
    key_id: str
    plaintext: bytes
    wrapped: bytes


class KMS(ABC):
    key_id: str

    @abstractmethod
    def generate_data_key(self, role: str, context: dict | None = None) -> DataKey: ...

    @abstractmethod
    def decrypt(self, role: str, wrapped: bytes, context: dict | None = None) -> bytes: ...

    @abstractmethod
    def disable(self, role: str) -> None: ...

    @abstractmethod
    def enable(self, role: str) -> None: ...

    @abstractmethod
    def describe(self) -> dict: ...


def _ctx_bytes(context: dict | None) -> bytes:
    return json.dumps(context or {}, sort_keys=True).encode()


class LocalKMS(KMS):
    def __init__(self, root: str | Path, key_id: str = "snapthyr-cmk-1", clock: Clock | None = None):
        self.root = Path(root)
        self.key_id = key_id
        self.clock = clock or Clock()
        self.path = self.root / f"{key_id}.json"
        if not self.path.exists():
            self._create()

    # ------------------------------------------------------------------ state
    def _create(self) -> None:
        state = {
            "key_id": self.key_id,
            "enabled": True,
            "rotation_enabled": True,
            "created": iso(self.clock.now()),
            "versions": [
                {
                    "v": 1,
                    "material": base64.b64encode(os.urandom(32)).decode(),
                    "created": iso(self.clock.now()),
                }
            ],
        }
        self._save(state)

    def _load(self) -> dict:
        return json.loads(self.path.read_text())

    def _save(self, state: dict) -> None:
        atomic_write(self.path, json.dumps(state, indent=2).encode())
        try:
            os.chmod(self.path, 0o600)
        except OSError:  # pragma: no cover (Windows)
            pass

    def _authorize(self, role: str, action: str) -> None:
        if action not in KEY_POLICY.get(role, set()):
            raise AccessDenied(f"key policy: role '{role}' may not call {action}")

    # --------------------------------------------------------------- rotation
    def rotate_if_due(self) -> bool:
        """Automatic yearly rotation. Returns True when a new key version was made."""
        state = self._load()
        if not state["rotation_enabled"]:
            return False
        latest = parse_iso(state["versions"][-1]["created"])
        if self.clock.now() - latest >= timedelta(days=ROTATION_DAYS):
            return self.rotate("admin")
        return False

    def rotate(self, role: str = "admin") -> bool:
        self._authorize(role, "kms:RotateKey")
        state = self._load()
        v = state["versions"][-1]["v"] + 1
        state["versions"].append(
            {
                "v": v,
                "material": base64.b64encode(os.urandom(32)).decode(),
                "created": iso(self.clock.now()),
            }
        )
        self._save(state)
        return True

    # -------------------------------------------------------------- operations
    def generate_data_key(self, role: str, context: dict | None = None) -> DataKey:
        self._authorize(role, "kms:GenerateDataKey")
        self.rotate_if_due()
        state = self._load()
        if not state["enabled"]:
            raise KeyDisabled(f"CMK {self.key_id} is disabled")
        dek = secrets.token_bytes(32)
        ver = state["versions"][-1]
        cmk = base64.b64decode(ver["material"])
        nonce = os.urandom(12)
        ct = AESGCM(cmk).encrypt(nonce, dek, _ctx_bytes(context))
        wrapped = MAGIC + ver["v"].to_bytes(2, "big") + nonce + ct
        return DataKey(self.key_id, dek, wrapped)

    def decrypt(self, role: str, wrapped: bytes, context: dict | None = None) -> bytes:
        self._authorize(role, "kms:Decrypt")
        state = self._load()
        if not state["enabled"]:
            raise KeyDisabled(f"CMK {self.key_id} is disabled; decryption refused")
        if wrapped[:4] != MAGIC:
            raise ValueError("not a Snapthyr wrapped key")
        v = int.from_bytes(wrapped[4:6], "big")
        nonce, ct = wrapped[6:18], wrapped[18:]
        ver = next(x for x in state["versions"] if x["v"] == v)
        cmk = base64.b64decode(ver["material"])
        return AESGCM(cmk).decrypt(nonce, ct, _ctx_bytes(context))

    def disable(self, role: str = "admin") -> None:
        self._authorize(role, "kms:DisableKey")
        s = self._load()
        s["enabled"] = False
        self._save(s)

    def enable(self, role: str = "admin") -> None:
        self._authorize(role, "kms:EnableKey")
        s = self._load()
        s["enabled"] = True
        self._save(s)

    def describe(self) -> dict:
        s = self._load()
        return {
            "key_id": self.key_id,
            "enabled": s["enabled"],
            "rotation_enabled": s["rotation_enabled"],
            "versions": len(s["versions"]),
            "created": s["created"],
            "arn": f"arn:aws:kms:local:000000000000:key/{self.key_id}",
        }


class AwsKMS(KMS):
    """AWS KMS backend. Uses a multi-Region key so the DR region can decrypt."""

    def __init__(self, key_id: str, region: str, session=None, profiles=None, dr_region=None):
        import boto3

        self.key_id = key_id
        self.region = region
        profiles = profiles or {}

        def client(role, loc):
            name = profiles.get(role)
            return (session or (boto3.Session(profile_name=name) if name else boto3)).client(
                "kms", region_name=loc
            )

        self.client = client("backup", region)
        # Unwrap using the multi-region replica even when Mumbai is down.
        self.reader = client("restore", dr_region or region)
        self.read_key = key_id.replace(region, dr_region or region)

    def generate_data_key(self, role: str, context: dict | None = None) -> DataKey:
        r = self.client.generate_data_key(
            KeyId=self.key_id,
            KeySpec="AES_256",
            EncryptionContext={k: str(v) for k, v in (context or {}).items()},
        )
        return DataKey(self.key_id, r["Plaintext"], r["CiphertextBlob"])

    def decrypt(self, role: str, wrapped: bytes, context: dict | None = None) -> bytes:
        r = self.reader.decrypt(
            CiphertextBlob=wrapped,
            KeyId=self.read_key,
            EncryptionContext={k: str(v) for k, v in (context or {}).items()},
        )
        return r["Plaintext"]

    def disable(self, role: str = "admin") -> None:
        self.client.disable_key(KeyId=self.key_id)

    def enable(self, role: str = "admin") -> None:
        self.client.enable_key(KeyId=self.key_id)

    def describe(self) -> dict:
        m = self.client.describe_key(KeyId=self.key_id)["KeyMetadata"]
        return {
            "key_id": m["KeyId"],
            "enabled": m["Enabled"],
            "arn": m["Arn"],
            "rotation_enabled": self.client.get_key_rotation_status(KeyId=self.key_id)[
                "KeyRotationEnabled"
            ],
        }
