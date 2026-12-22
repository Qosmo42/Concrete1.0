"""Capture and audit a warmed native prediction. Run capture under Nsight Systems."""

import argparse
from collections import Counter
import ctypes
import json
from pathlib import Path
import re
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]


def capture():
    import h5py
    import numpy as np

    sys.path.insert(0, str(ROOT / "build/stage3"))
    import can_native

    artifacts = ROOT / "artifacts"
    runtime = can_native.Runtime(
        str(artifacts / "can-stage2/vision_rgb.engine"),
        str(artifacts / "can-onnx/trt-fp16/noise_pred_net.engine"),
        str(artifacts / "can-stage2/runtime_meta.json"),
        True,
    )
    with h5py.File(ROOT / "calibration/can-ddim10/golden.h5") as data:
        row = json.loads(data.attrs["manifest"])["quick_sample_ids"][0]
        inputs = []
        for key in (
            "agentview_image",
            "robot0_eye_in_hand_image",
            "robot0_eef_pos",
            "robot0_eef_quat",
            "robot0_gripper_qpos",
        ):
            value = data["inputs/" + key][row]
            if key.endswith("image"):
                value = value.transpose(0, 3, 1, 2).astype(np.float32) / 255
            inputs.append(np.ascontiguousarray(value[None], dtype=np.float32))
    commands = np.empty((8, 7), dtype=np.float32)
    for _ in range(3):
        runtime.predict_into(*inputs, commands)
    runtime.reseed(4300000)
    cudart = ctypes.CDLL("libcudart.so.12")
    if cudart.cudaProfilerStart() != 0:
        raise RuntimeError("cudaProfilerStart failed")
    try:
        runtime.predict_into(*inputs, commands)
    finally:
        if cudart.cudaProfilerStop() != 0:
            raise RuntimeError("cudaProfilerStop failed")
    if not np.isfinite(commands).all() or "torch" in sys.modules or "polygraphy" in sys.modules:
        raise AssertionError("Native capture did not satisfy the isolated runtime contract")


def audit(path):
    with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True) as db:
        tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        ranges = db.execute("""SELECT start,end,globalTid FROM NVTX_EVENTS n
            LEFT JOIN StringIds s ON s.id=n.textId
            WHERE COALESCE(n.text,s.value)='ddim_loop' AND n.end IS NOT NULL""").fetchall()
        if len(ranges) != 1:
            raise ValueError(f"Expected one CPU NVTX range for the ten-step loop, found {ranges}")
        start, end, tid = ranges[0]
        calls = []
        for table in ("CUPTI_ACTIVITY_KIND_RUNTIME", "CUPTI_ACTIVITY_KIND_DRIVER"):
            if table in tables:
                calls.extend(
                    db.execute(f"""SELECT a.start,a.end,a.globalTid,a.correlationId,s.value
                    FROM {table} a JOIN StringIds s ON s.id=a.nameId""")
                )
        loop = [a for a in calls if a[2] == tid and start <= a[0] < end]
        ids = {a[3] for a in loop}
        kernel_rows = db.execute("""SELECT k.correlationId,k.streamId,s.value FROM CUPTI_ACTIVITY_KIND_KERNEL k
                                    JOIN StringIds s ON s.id=k.demangledName""").fetchall()
        kernels = [(stream, name) for corr, stream, name in kernel_rows if corr in ids]
        uncorrelated = [name for corr, stream, name in kernel_rows if corr not in {a[3] for a in calls}]
        kinds = dict(db.execute("SELECT id,label FROM ENUM_CUDA_MEMCPY_OPER"))
        copies = list(db.execute("SELECT correlationId,copyKind,bytes FROM CUPTI_ACTIVITY_KIND_MEMCPY"))
    names = Counter(c[4] for c in loop)
    forbidden = {
        k: v
        for k, v in names.items()
        if re.search(
            r"Synchronize|(?:Mem|Host)(?:Alloc|Free)|(?:Malloc|Free|HostRegister|HostUnregister)|GraphLaunch|StreamBeginCapture",
            k,
        )
    }
    all_names = Counter(c[4] for c in calls)
    steps = Counter(name for _, name in kernels if "ddim" in name.lower())

    def memlist(records):
        return [dict(kind=kinds.get(kind, str(kind)), bytes=n) for _, kind, n in records]

    report = {
        "kernels_without_traceable_launch": uncorrelated,
        "range": "one warmed graph-off predict_into with cuRAND; NVTX ddim_loop on submitting thread",
        "kernel_count_in_loop": len(kernels),
        "stream_ids_in_loop": sorted({stream for stream, _ in kernels}),
        "ddim_kernel_launches": dict(steps),
        "cuda_api_calls_in_loop": dict(names),
        "cuda_sync_or_allocation_or_graph_calls_in_loop": forbidden,
        "device_transfers_in_loop": memlist([item for item in copies if item[0] in ids]),
        "device_transfers_full_call": memlist(copies),
        "synchronization_or_allocation_or_graph_apis_full_call": {
            k: v
            for k, v in all_names.items()
            if re.search(r"Synchronize|(?:Mem|Host)Alloc|Malloc|GraphLaunch", k)
        },
    }
    report["passed"] = (
        sum(steps.values()) == 10
        and len(report["stream_ids_in_loop"]) == 1
        and not forbidden
        and not uncorrelated
        and not report["device_transfers_in_loop"]
        and not any("GraphLaunch" in n for n in all_names)
    )
    path.with_suffix(".json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))
    if not report["passed"]:
        raise SystemExit("Inspect actual runtime API/kernel correlations in the saved report.")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sqlite", type=Path, help="Audit an exported trace instead of collecting")
    args = cli.parse_args()
    if args.sqlite:
        audit(args.sqlite)
    else:
        capture()
