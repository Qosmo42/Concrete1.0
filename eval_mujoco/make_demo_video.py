"""Render control-step-aligned PickPlaceCan replays from saved benchmark artifacts."""

import argparse
from contextlib import ExitStack
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import cv2
import imageio_ffmpeg
import numpy as np


ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "results"
STEPS = 400
FPS = 20
SOURCE_SIZE = (168, 84)
SCALE = 3
PANEL, IMAGE_HEIGHT = (dimension * SCALE for dimension in SOURCE_SIZE)
MARGIN = 16
WIDTH = 2 * PANEL + 3 * MARGIN
TOP = 145
HEIGHT = TOP + IMAGE_HEIGHT + 81
NAMES = ("PyTorch FP32 / DDIM-10", "Arm 3 / C++17 + TRT FP8 + CUDA Graph")
FONT = cv2.FONT_HERSHEY_SIMPLEX
LIGHT = (247, 245, 239)
MUTED = (202, 196, 182)
GREEN = (150, 233, 152)


def read(path):
    return json.loads(path.read_text())


def artifact_path(path):
    if path.absolute().is_relative_to(ROOT):
        return path.absolute().relative_to(ROOT).as_posix()
    return str(path)


def label(frame, value, x, y, width, size=0.55, color=LIGHT, thickness=1):
    (measured_width, height), baseline = cv2.getTextSize(value, FONT, size, thickness)
    if measured_width > width or y - height < 0 or y + baseline >= HEIGHT:
        raise ValueError(f"Label does not fit its allotted space: {value}")
    cv2.putText(frame, value, (x, y), FONT, size, color, thickness, cv2.LINE_AA)


def load_episode(directory, seed):
    result_path = directory / "result.json"
    trace_path = directory / "actions.npz"
    result = read(result_path)
    expected = dict(seed=seed, task="PickPlaceCan", steps=STEPS, control_hz=FPS, video_frames=STEPS + 1)
    if any(result[key] != value for key, value in expected.items()):
        raise ValueError(f"Unexpected rollout metadata in {result_path}")
    with np.load(trace_path, allow_pickle=False) as trace:
        successes = trace["task_success"]
    if successes.shape != (STEPS,) or successes.dtype != np.bool_:
        raise ValueError(f"Expected one boolean success flag per control step in {trace_path}")
    hits = np.flatnonzero(successes)
    first = int(hits[0] + 1) if hits.size else None
    if (
        first != result["first_success_step"]
        or bool(successes[-1]) != result["final_success"]
        or bool(hits.size) != result["success"]
    ):
        raise ValueError(f"Success trace disagrees with {result_path}")
    return result, successes


def render(seed, left_dir, right_dir, metrics, output, manifest):
    sources = (left_dir, right_dir)
    episodes = [load_episode(folder, seed) for folder in sources]
    left_result, right_result = (result for result, _ in episodes)
    if (
        right_result["arm"] != "arm3"
        or not right_result["initial_state_and_obs_match_baseline"]
        or not all(result["final_success"] for result, _ in episodes)
    ):
        raise ValueError(f"Seed {seed} needs two successful, aligned PickPlaceCan rollouts")
    for key in ("initial_state_sha256", "initial_observation_sha256"):
        if key in left_result and left_result[key] != right_result[key]:
            raise ValueError(f"Seed {seed}: {key} differs between sources")

    video_paths = [folder / "rollout.mp4" for folder in sources]
    origins = [
        dict(
            video=artifact_path(video),
            result=artifact_path(folder / "result.json"),
            success_trace=artifact_path(folder / "actions.npz"),
            first_success_step=result["first_success_step"],
            final_success=result["final_success"],
        )
        for folder, video, (result, _) in zip(sources, video_paths, episodes)
    ]
    manifest = dict(manifest, seed=seed, video=output.name, source_rollouts=origins)
    first_hit = [result["first_success_step"] for result, _ in episodes]
    static = np.full((HEIGHT, WIDTH, 3), (32, 27, 21), dtype=np.uint8)
    speedup = metrics[0]["mean_ms"] / metrics[1]["mean_ms"]
    label(static, f"PickPlaceCan  /  Seed {seed}", MARGIN, 29, WIDTH - 2 * MARGIN, 0.75, thickness=2)
    label(
        static,
        f"Same MuJoCo control step  |  {FPS} FPS replay  |  {speedup:.2f}x policy speedup",
        MARGIN,
        54,
        WIDTH - 2 * MARGIN,
        0.57,
        MUTED,
    )

    x_positions = (MARGIN, 2 * MARGIN + PANEL)
    for x, name, metric in zip(x_positions, NAMES, metrics):
        cv2.rectangle(static, (x, 70), (x + PANEL - 1, 135), (61, 50, 38), cv2.FILLED)
        label(static, name, x + 12, 96, PANEL - 24, 0.68, thickness=2)
        hz = f"{metric['policy_hz']:.0f}" if name == NAMES[0] else f"{metric['policy_hz']:.1f}"
        line = f"{metric['mean_ms']:.1f} ms mean  |  {hz} Hz  |  {metric['peak_mib']:.0f} MiB peak VRAM"
        label(static, line, x + 12, 122, PANEL - 24, 0.52)
        label(static, "Agent camera", x + 8, TOP + IMAGE_HEIGHT + 19, PANEL // 2 - 16, 0.46, MUTED)
        label(
            static, "Wrist camera", x + PANEL // 2 + 8, TOP + IMAGE_HEIGHT + 19, PANEL // 2 - 16, 0.46, MUTED
        )

    with TemporaryDirectory(dir=output.parent) as temporary:
        staged = Path(temporary) / output.name
        with ExitStack() as stack:
            captures = []
            for path in video_paths:
                cap = cv2.VideoCapture(str(path))
                stack.callback(cap.release)
                metadata = (
                    cap.get(cv2.CAP_PROP_FRAME_WIDTH),
                    cap.get(cv2.CAP_PROP_FRAME_HEIGHT),
                    cap.get(cv2.CAP_PROP_FRAME_COUNT),
                    cap.get(cv2.CAP_PROP_FPS),
                )
                if not cap.isOpened() or metadata != (*SOURCE_SIZE, STEPS + 1, FPS):
                    raise ValueError(f"Unexpected source video metadata at {path}: {metadata}")
                captures.append(cap)

            writer = imageio_ffmpeg.write_frames(
                str(staged),
                (WIDTH, HEIGHT),
                pix_fmt_in="bgr24",
                fps=FPS,
                codec="libx264",
                macro_block_size=1,
                output_params=[
                    "-threads",
                    "2",
                    "-movflags",
                    "+faststart",
                    "-metadata",
                    f"comment={json.dumps(manifest, separators=(',', ':'))}",
                ],
            )
            stack.callback(writer.close)
            writer.send(None)
            for step in range(STEPS + 1):
                canvas = static.copy()
                for x, cap, (_, successes), first in zip(x_positions, captures, episodes, first_hit):
                    ok, image = cap.read()
                    if not ok:
                        raise ValueError(f"Missing video frame at control step {step} for seed {seed}")
                    canvas[TOP : TOP + IMAGE_HEIGHT, x : x + PANEL] = cv2.resize(
                        image, (PANEL, IMAGE_HEIGHT), interpolation=cv2.INTER_CUBIC
                    )
                    if step == 0:
                        status = "Reset frame"
                    else:
                        status = "Success" if successes[step - 1] else "In progress"
                        if first <= step:
                            status += f"  |  First success at step {first}"
                    label(
                        canvas,
                        status,
                        x + 8,
                        HEIGHT - 38,
                        PANEL - 16,
                        0.61,
                        GREEN if step and successes[step - 1] else LIGHT,
                        2,
                    )
                label(
                    canvas,
                    f"Control step {step:03d} / {STEPS}  |  Simulation time {step / FPS:05.2f} s",
                    MARGIN,
                    HEIGHT - 12,
                    WIDTH - 2 * MARGIN,
                    0.53,
                    MUTED,
                )
                writer.send(np.ascontiguousarray(canvas))
            if any(cap.read()[0] for cap in captures):
                raise ValueError(f"Unexpected frames after control step {STEPS} for seed {seed}")

        frames, duration = imageio_ffmpeg.count_frames_and_secs(str(staged))
        if frames != STEPS + 1 or not np.isclose(duration, frames / FPS, atol=0.01):
            raise ValueError(f"Unexpected rendered video length: {frames} frames / {duration}s")
        staged.replace(output)
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path, default=RESULTS / "can-ddim10")
    parser.add_argument("--baseline-vram", type=Path, default=RESULTS / "can-pytorch-ddim10-vram/vram.json")
    parser.add_argument("--arm3-run", type=Path, default=RESULTS / "can-stage5/closedloop-arm3")
    parser.add_argument("--output", type=Path, default=RESULTS / "demo")
    parser.add_argument("--seeds", type=int, nargs="+", default=(4300000, 4300006))
    args = parser.parse_args()

    baseline_summary = args.baseline / "summary.json"
    arm3_summary = args.arm3_run / "summary.json"
    baseline = read(baseline_summary)
    baseline_vram = read(args.baseline_vram)
    candidate = read(arm3_summary)["arms"]["arm3"]
    if baseline["scheduler"] != "DDIMScheduler" or baseline["denoising_steps"] != 10:
        raise ValueError(f"Expected a PyTorch DDIM-10 benchmark at {baseline_summary}")
    if not baseline_vram["complete"] or baseline_vram["child_exit_code"]:
        raise ValueError(f"Incomplete PyTorch peak VRAM repeat at {args.baseline_vram}")

    metrics = []
    for name, policy, vram, summary_path, vram_path in (
        (NAMES[0], baseline, baseline_vram, baseline_summary, args.baseline_vram),
        (NAMES[1], candidate, candidate, arm3_summary, arm3_summary),
    ):
        latency = policy["policy_latency"]
        mean = latency["mean_ms"]
        peak = vram["peak_process_bytes"]
        if not np.isfinite(mean) or mean <= 0 or peak <= 0 or latency["samples"] != 2500:
            raise ValueError(f"Incomplete benchmark metrics at {summary_path}")
        metrics.append(
            dict(
                model=name,
                latency_summary=artifact_path(summary_path),
                vram_evidence=artifact_path(vram_path),
                policy_samples=latency["samples"],
                mean_ms=mean,
                policy_hz=1000 / mean,
                peak_mib=peak / 2**20,
            )
        )

    manifest = dict(
        metrics=metrics,
        speedup=metrics[0]["mean_ms"] / metrics[1]["mean_ms"],
        alignment="Frame 0 is reset; frame n is after control step n in both original rollouts.",
        success="Current task_success[n-1] at step n; first success is the earliest true flag.",
        capture="Both source videos preserve one frame per control step after the initial reset frame.",
        vram="NVML sampled peak process VRAM; PyTorch VRAM is from a separate repeat of the benchmark.",
        timing="Mean per action chunk over 2,500 calls per backend; policy Hz is the inverse mean. "
        "PyTorch scope is synchronized predict_action with GPU inputs and outputs; Arm3 scope "
        "is prepared host observations through synchronous predict_into to host commands.",
        fps=FPS,
        frames=STEPS + 1,
    )
    args.output.mkdir(parents=True, exist_ok=True)
    for seed in args.seeds:
        output = args.output / f"seed-{seed}-pytorch-vs-arm3.mp4"
        record = render(
            seed,
            args.baseline / f"seed-{seed}",
            args.arm3_run / "arm3" / f"seed-{seed}",
            metrics,
            output,
            manifest,
        )
        output.with_suffix(".json").write_text(json.dumps(record, indent=2) + "\n")
        print(f"{output} ({record['frames']} frames at {record['fps']} FPS)")


if __name__ == "__main__":
    main()
