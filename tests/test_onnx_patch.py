"""Tests for bit-exact ONNX MatMulInteger U8S8-to-U8U8 protobuf patcher."""

from __future__ import annotations

from pathlib import Path

from audioflow.onnx_patch import _encode_varint, _iter_wire_fields, _read_varint, convert_matmul_int8_to_u8u8


def _pb_bytes(field_num: int, data: bytes) -> bytes:
    return _encode_varint((field_num << 3) | 2) + _encode_varint(len(data)) + data


def _pb_varint(field_num: int, val: int) -> bytes:
    return _encode_varint((field_num << 3) | 0) + _encode_varint(val)


def _build_synthetic_onnx(
    weight_raw: bytes,
    zp_val: int,
    deq_raw: bytes,
) -> bytes:
    mm_node = (
        _pb_bytes(1, b"x_q")
        + _pb_bytes(1, b"w_q")
        + _pb_bytes(1, b"x_zp")
        + _pb_bytes(1, b"w_zp")
        + _pb_bytes(4, b"MatMulInteger")
    )
    deq_node = (
        _pb_bytes(1, b"d_q")
        + _pb_bytes(1, b"d_scale")
        + _pb_bytes(1, b"d_zp")
        + _pb_bytes(4, b"DequantizeLinear")
    )
    t_weight = _pb_varint(2, 3) + _pb_bytes(8, b"w_q") + _pb_bytes(9, weight_raw)
    t_zp = _pb_varint(2, 3) + _pb_varint(5, zp_val) + _pb_bytes(8, b"w_zp")
    t_deq = _pb_varint(2, 3) + _pb_bytes(8, b"d_q") + _pb_bytes(9, deq_raw)
    graph = (
        _pb_bytes(1, mm_node)
        + _pb_bytes(1, deq_node)
        + _pb_bytes(5, t_weight)
        + _pb_bytes(5, t_zp)
        + _pb_bytes(5, t_deq)
    )
    return _pb_bytes(7, graph)


def test_convert_matmul_int8_to_u8u8_and_idempotency(tmp_path: Path) -> None:
    model_path = tmp_path / "mini.onnx"
    # signed int8 weights [-128, -1, 0, 127] -> bytes [0x80, 0xFF, 0x00, 0x7F]
    raw_w = bytes([0x80, 0xFF, 0x00, 0x7F])
    raw_d = bytes([0x01, 0x02])
    model_path.write_bytes(_build_synthetic_onnx(raw_w, -1, raw_d))

    changed = convert_matmul_int8_to_u8u8(model_path)
    assert changed == 2

    # Second call must be idempotent
    assert convert_matmul_int8_to_u8u8(model_path) == 0

    patched = model_path.read_bytes()
    g_span = next((ps, fe) for fn, wt, _fs, ps, fe in _iter_wire_fields(patched) if fn == 7 and wt == 2)
    tensors: dict[str, tuple[int, bytes | None, int | None]] = {}
    for fn, wt, _fs, ps, fe in _iter_wire_fields(patched, *g_span):
        if fn == 5 and wt == 2:
            name = ""
            dtype = -1
            raw = None
            i32 = None
            for tfn, twt, _tfs, tps, tfe in _iter_wire_fields(patched, ps, fe):
                if tfn == 8 and twt == 2:
                    name = patched[tps:tfe].decode()
                elif tfn == 2 and twt == 0:
                    dtype, _ = _read_varint(patched, tps)
                elif tfn == 9 and twt == 2:
                    raw = patched[tps:tfe]
                elif tfn == 5 and twt == 0:
                    i32, _ = _read_varint(patched, tps)
            tensors[name] = (dtype, raw, i32)

    # MatMulInteger weight and zp shifted by +128 to uint8; DequantizeLinear left untouched
    assert tensors["w_q"] == (2, bytes([0x00, 0x7F, 0x80, 0xFF]), None)
    assert tensors["w_zp"] == (2, None, 127)
    assert tensors["d_q"] == (3, raw_d, None)
