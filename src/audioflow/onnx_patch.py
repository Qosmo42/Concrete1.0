"""Bit-exact ONNX protobuf patcher converting MatMulInteger U8S8 weights to U8U8.

On x86-64 CPUs with AVX2 but without AVX-VNNI (e.g., AMD Ryzen 4000 Zen 2),
ONNX Runtime MLAS executes U8S8 MatMulInteger via ``vpmaddubsw``, which can
saturate 16-bit accumulators and corrupt FastConformer activations. Shifting
MatMulInteger weight (input 1) and zero-point (input 3) initializers from
INT8 (data_type=3) to UINT8 (data_type=2) by adding 128 modulo 256 is
mathematically identical ((B + 128) - (zp + 128) == B - zp) and selects
the non-saturating U8U8 kernel.
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path

import numpy as np

_DTYPE_UINT8 = 2
_DTYPE_INT8 = 3


def _read_varint(buf: bytes, pos: int) -> tuple[int, int]:
    result = 0
    shift = 0
    while True:
        byte = buf[pos]
        pos += 1
        result |= (byte & 0x7F) << shift
        if not (byte & 0x80):
            return (result, pos)
        shift += 7


def _encode_varint(value: int) -> bytes:
    if value < 0:
        value &= (1 << 64) - 1
    out = bytearray()
    while True:
        byte = value & 0x7F
        value >>= 7
        if value:
            out.append(byte | 0x80)
        else:
            out.append(byte)
            return bytes(out)


def _iter_wire_fields(buf: bytes, start: int = 0, end: int | None = None) -> Iterator[tuple[int, int, int, int, int]]:
    """Yield (field_num, wire_type, field_start, payload_start, field_end)."""
    limit = len(buf) if end is None else end
    pos = start
    while pos < limit:
        field_start = pos
        tag, pos = _read_varint(buf, pos)
        field_num = tag >> 3
        wire_type = tag & 0x7
        if wire_type == 0:
            payload_start = pos
            _, pos = _read_varint(buf, pos)
            yield (field_num, wire_type, field_start, payload_start, pos)
        elif wire_type == 1:
            payload_start = pos
            pos += 8
            yield (field_num, wire_type, field_start, payload_start, pos)
        elif wire_type == 2:
            length, payload_start = _read_varint(buf, pos)
            pos = payload_start + length
            yield (field_num, wire_type, field_start, payload_start, pos)
        elif wire_type == 5:
            payload_start = pos
            pos += 4
            yield (field_num, wire_type, field_start, payload_start, pos)
        else:
            raise ValueError(f"Unsupported protobuf wire type {wire_type} at byte {field_start}")


def _collect_safe_matmul_int8_targets(buf: bytes, g_start: int, g_end: int) -> set[str]:
    """Return initializer names used solely as MatMulInteger B (idx 1) or b_zp (idx 3)."""
    safe_candidates: set[str] = set()
    unsafe_names: set[str] = set()

    for fn, wt, _fs, ps, fe in _iter_wire_fields(buf, g_start, g_end):
        if fn != 1 or wt != 2:
            continue
        op_type = ""
        inputs: list[str] = []
        for nfn, nwt, _nfs, nps, nfe in _iter_wire_fields(buf, ps, fe):
            if nfn == 4 and nwt == 2:
                op_type = buf[nps:nfe].decode("utf-8", errors="replace")
            elif nfn == 1 and nwt == 2:
                inputs.append(buf[nps:nfe].decode("utf-8", errors="replace"))

        for idx, inp_name in enumerate(inputs):
            if not inp_name:
                continue
            if op_type == "MatMulInteger" and idx in (1, 3):
                safe_candidates.add(inp_name)
            else:
                unsafe_names.add(inp_name)

    return safe_candidates - unsafe_names


def _patch_tensor_proto_int8_to_u8(tensor_bytes: bytes, targets: set[str]) -> tuple[bytes, bool]:
    """Convert a TensorProto from INT8 to UINT8 (+128 shift) if its name is in targets."""
    name = ""
    data_type: int | None = None
    for fn, wt, _fs, ps, fe in _iter_wire_fields(tensor_bytes):
        if fn == 8 and wt == 2:
            name = tensor_bytes[ps:fe].decode("utf-8", errors="replace")
        elif fn == 2 and wt == 0:
            data_type, _ = _read_varint(tensor_bytes, ps)

    if data_type != _DTYPE_INT8 or name not in targets:
        return (tensor_bytes, False)

    out = bytearray()
    for fn, wt, fs, ps, fe in _iter_wire_fields(tensor_bytes):
        if fn == 2 and wt == 0:
            out.extend(_encode_varint((2 << 3) | 0))
            out.extend(_encode_varint(_DTYPE_UINT8))
        elif fn == 9 and wt == 2:
            shifted = (np.frombuffer(tensor_bytes[ps:fe], dtype=np.uint8) ^ np.uint8(0x80)).tobytes()
            out.extend(_encode_varint((9 << 3) | 2))
            out.extend(_encode_varint(len(shifted)))
            out.extend(shifted)
        elif fn == 5 and wt == 2:
            packed = bytearray()
            pos = ps
            while pos < fe:
                val, pos = _read_varint(tensor_bytes, pos)
                packed.extend(_encode_varint((val & 0xFF) ^ 0x80))
            out.extend(_encode_varint((5 << 3) | 2))
            out.extend(_encode_varint(len(packed)))
            out.extend(packed)
        elif fn == 5 and wt == 0:
            val, _ = _read_varint(tensor_bytes, ps)
            out.extend(_encode_varint((5 << 3) | 0))
            out.extend(_encode_varint((val & 0xFF) ^ 0x80))
        else:
            out.extend(tensor_bytes[fs:fe])

    return (bytes(out), True)


def convert_matmul_int8_to_u8u8(src_path: Path, dst_path: Path | None = None) -> int:
    """Convert MatMulInteger INT8 weights & zero-points to UINT8 (+128) in an ONNX model.

    If ``dst_path`` is None or equals ``src_path``, writes to a temporary sibling file
    and atomically replaces ``src_path`` only when changes were made.
    Returns the number of TensorProto initializers converted (0 if already U8U8).
    """
    buf = src_path.read_bytes()
    target_out = dst_path or src_path

    graph_span: tuple[int, int, int, int] | None = None
    for fn, wt, fs, ps, fe in _iter_wire_fields(buf):
        if fn == 7 and wt == 2:
            graph_span = (fs, ps, fe, 7)
            break

    if graph_span is None:
        raise ValueError(f"ONNX ModelProto has no graph field: {src_path}")

    g_fs, g_ps, g_fe, _ = graph_span
    targets = _collect_safe_matmul_int8_targets(buf, g_ps, g_fe)
    if not targets:
        if target_out != src_path:
            target_out.write_bytes(buf)
        return 0

    converted_count = 0
    graph_out = bytearray()
    for fn, wt, fs, ps, fe in _iter_wire_fields(buf, g_ps, g_fe):
        if fn == 5 and wt == 2:
            patched_tensor, changed = _patch_tensor_proto_int8_to_u8(buf[ps:fe], targets)
            if changed:
                converted_count += 1
            graph_out.extend(_encode_varint((5 << 3) | 2))
            graph_out.extend(_encode_varint(len(patched_tensor)))
            graph_out.extend(patched_tensor)
        else:
            graph_out.extend(buf[fs:fe])

    if converted_count == 0:
        if target_out != src_path:
            target_out.write_bytes(buf)
        return 0

    model_out = bytearray()
    for fn, wt, fs, _ps, fe in _iter_wire_fields(buf):
        if fn == 7 and wt == 2:
            model_out.extend(_encode_varint((7 << 3) | 2))
            model_out.extend(_encode_varint(len(graph_out)))
            model_out.extend(graph_out)
        else:
            model_out.extend(buf[fs:fe])

    tmp_path = target_out.with_name(f"{target_out.name}.u8u8.tmp")
    try:
        tmp_path.write_bytes(bytes(model_out))
        os.replace(tmp_path, target_out)
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass

    return converted_count
