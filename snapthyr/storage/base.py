"""Abstract object-store interface (Portability principle, 3.1 and 2.2.4).

Everything above this layer talks to ``ObjectStore`` only, so a second provider
(cloud-of-clouds, future scope) can be added by implementing the same methods.
"""

from __future__ import annotations

import base64
import hashlib
from abc import ABC, abstractmethod
from dataclasses import dataclass, field

from ..constants import MULTIPART_PART_SIZE, STANDARD
from ..security import Principal


@dataclass
class ObjectInfo:
    key: str
    version_id: str
    size: int
    etag: str = ""
    checksum_sha256: str = ""
    storage_class: str = STANDARD
    last_modified: str = ""
    is_latest: bool = True
    is_delete_marker: bool = False
    retain_until: str | None = None
    lock_mode: str | None = None
    restore_ready: bool = False
    replication_status: str | None = None
    kms_key_id: str | None = None
    metadata: dict = field(default_factory=dict)


def b64_sha256(data: bytes) -> str:
    return base64.b64encode(hashlib.sha256(data).digest()).decode()


def multipart_checksum(data: bytes, part_size: int = MULTIPART_PART_SIZE) -> str:
    """S3 composite SHA-256: sha256(concat(part digests)) + '-N' (base64)."""
    digests = [
        hashlib.sha256(data[i : i + part_size]).digest() for i in range(0, max(len(data), 1), part_size)
    ]
    return base64.b64encode(hashlib.sha256(b"".join(digests)).digest()).decode() + f"-{len(digests)}"


class ObjectStore(ABC):
    region: str
    bucket: str

    # --- writes
    @abstractmethod
    def put_object(
        self,
        key: str,
        body: bytes,
        *,
        storage_class: str = STANDARD,
        metadata: dict | None = None,
        retention_days: int | None = None,
    ) -> ObjectInfo: ...

    @abstractmethod
    def put_multipart(
        self,
        key: str,
        body: bytes,
        *,
        part_size: int = MULTIPART_PART_SIZE,
        storage_class: str = STANDARD,
        metadata: dict | None = None,
    ) -> ObjectInfo: ...

    @abstractmethod
    def delete_object(self, key: str, version_id: str | None = None) -> None: ...

    # --- reads
    @abstractmethod
    def get_object(self, key: str, version_id: str | None = None) -> bytes: ...

    @abstractmethod
    def head_object(self, key: str, version_id: str | None = None) -> ObjectInfo: ...

    @abstractmethod
    def list_objects(self, prefix: str = "") -> list[ObjectInfo]: ...

    @abstractmethod
    def list_versions(self, prefix: str = "") -> list[ObjectInfo]: ...

    @abstractmethod
    def restore_object(self, key: str, days: int = 7, tier: str = "Standard") -> None:
        """Request thaw of an archived object (Glacier / Deep Archive)."""

    # --- helpers
    def exists(self, key: str) -> bool:
        try:
            self.head_object(key)
            return True
        except Exception:
            return False

    def bind(self, principal: Principal) -> ObjectStore:
        return self
