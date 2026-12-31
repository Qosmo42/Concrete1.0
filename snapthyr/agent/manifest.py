"""Manifests (3.3.3): the ordered list of chunk fingerprints of every file.

Layout of a stored manifest / catalogue copy::

    MAGIC(4) | len(wrapped_dek)(4) | wrapped_dek | len(context)(4) | context(json) | sealed

The wrapped data key travels with the object, so a restore needs only the CMK
(and therefore only KMS access) - no database - to read it.
"""

from __future__ import annotations

import json
import struct

from ..crypto.envelope import open_blob, seal_blob
from ..crypto.kms import KMS, DataKey

MAGIC_MANIFEST = b"CBM1"
MAGIC_CATALOG = b"CBC1"


def pack(magic: bytes, payload: bytes, dk: DataKey, context: dict) -> bytes:
    ctx = json.dumps(context, sort_keys=True).encode()
    sealed = seal_blob(payload, dk.plaintext, magic + ctx)
    return (
        magic
        + struct.pack(">I", len(dk.wrapped))
        + dk.wrapped
        + struct.pack(">I", len(ctx))
        + ctx
        + sealed
    )


def unpack(magic: bytes, blob: bytes, kms: KMS, role: str = "restore") -> tuple[bytes, dict]:
    if blob[:4] != magic:
        raise ValueError(f"bad magic {blob[:4]!r}, expected {magic!r}")
    n = struct.unpack(">I", blob[4:8])[0]
    wrapped = blob[8 : 8 + n]
    m = struct.unpack(">I", blob[8 + n : 12 + n])[0]
    ctx_b = blob[12 + n : 12 + n + m]
    sealed = blob[12 + n + m :]
    context = json.loads(ctx_b)
    dek = kms.decrypt(role, wrapped, context)
    return open_blob(sealed, dek, magic + ctx_b), context


def build_manifest(job: dict, files: list[dict], chunks: dict, wrapped_keys: dict, key_id: str) -> bytes:
    return json.dumps(
        {
            "version": 1,
            "job": job,
            "files": files,
            "chunks": chunks,
            "wrapped_keys": wrapped_keys,
            "key_id": key_id,
        },
        separators=(",", ":"),
    ).encode()
