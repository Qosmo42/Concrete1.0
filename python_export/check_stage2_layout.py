"""Audit camera ancestry, feature order and external FP32 proprio on fixed Can observations."""

import argparse
import hashlib
import json
from pathlib import Path

import h5py
import numpy as np
import onnx
import onnxruntime as ort

ROOT = Path(__file__).resolve().parents[1]


def sha256(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(4 << 20), b""):
            h.update(block)
    return h.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-dir", type=Path, default=ROOT / "artifacts/can-stage2")
    parser.add_argument("--golden", type=Path, default=ROOT / "calibration/can-ddim10/golden.h5")
    args = parser.parse_args()
    p = args.model_dir
    m = json.loads((p / "runtime_meta.json").read_text())
    cameras = ["agentview_image", "robot0_eye_in_hand_image"]
    states = ["robot0_eef_pos", "robot0_eef_quat", "robot0_gripper_qpos"]
    if m["rgb_order"] != cameras or m["proprio_order"] != states:
        raise ValueError("Stage-2 input order mismatch")
    original = ROOT / "artifacts/can-onnx/vision_encoder.onnx"
    if m["source_vision_onnx_sha256"] != sha256(original):
        raise ValueError("Source ONNX hash mismatch")
    graph = onnx.load(p / "vision_rgb.onnx", load_external_data=False).graph
    if [v.name for v in graph.input] != cameras or graph.output[0].name != "rgb_features":
        raise ValueError("RGB-only graph signature mismatch")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    session = ort.InferenceSession(str(p / "vision_rgb.onnx"), options, providers=["CPUExecutionProvider"])
    scale = np.asarray(m["proprio_scale"], np.float32)
    offset = np.asarray(m["proprio_offset"], np.float32)
    with h5py.File(args.golden) as h:
        n = len(h["inputs/x_T"])
        if n != 400:
            raise ValueError("Expected the complete 400-row reference")
        rgb_err = [0.0, 0.0]
        state_err = [0.0, 0.0, 0.0]
        for i in range(n):
            inputs = {
                k: np.ascontiguousarray(h[f"inputs/{k}"][i].transpose(0, 3, 1, 2)[None], np.float32)
                / np.float32(255)
                for k in cameras
            }
            rgb = session.run(["rgb_features"], inputs)[0]
            golden = h["outputs/global_cond"][i].reshape(1, 2, 137)
            if rgb.shape != (1, 2, 128) or not np.isfinite(rgb).all():
                raise ValueError(f"Invalid RGB features at row {i}")
            for j, part in enumerate((slice(0, 64), slice(64, 128))):
                rgb_err[j] = max(rgb_err[j], float(np.abs(rgb[..., part] - golden[..., part]).max()))
            raw = np.concatenate([h[f"inputs/{k}"][i] for k in states], -1).astype(np.float32)
            state = (raw * scale + offset)[None]
            for j, part in enumerate((slice(0, 3), slice(3, 7), slice(7, 9))):
                state_err[j] = max(
                    state_err[j], float(np.abs(state[..., part] - golden[..., 128:][..., part]).max())
                )
        manifest = json.loads(h.attrs["manifest"])
        if manifest["model_file_sha256"] != m["checkpoint_sha256"]:
            raise ValueError("Checkpoint hash mismatch")
    report = dict(
        samples=n,
        mode="CPU; ONNX Runtime for RGB and numpy float32 for proprio",
        image_max_abs=dict(zip(cameras, rgb_err)),
        proprio_max_abs=dict(zip(states, state_err)),
        output_layout="[frame0(64 agent + 64 wrist + 3 pos + 4 quat + 2 grip), frame1(same)]",
        normalization="float32(raw) * scale + offset; same nine coefficients for both frames",
        ema_model_sha256=m["checkpoint_sha256"],
        golden_sha256=sha256(args.golden),
        runtime_meta_sha256=sha256(p / "runtime_meta.json"),
        onnx_sha256=sha256(p / "vision_rgb.onnx"),
        data_sha256=sha256(p / "vision_rgb.data"),
        engine_sha256=sha256(p / "vision_rgb.engine"),
        passed=max(rgb_err) < 1e-5 and max(state_err) == 0.0,
    )
    (p / "layout_check.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))
    if not report["passed"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
