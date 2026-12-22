"""Export the fixed-shape FP32 Can encoder and single-step noise predictor."""

import argparse
import hashlib
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "eval_mujoco"))


ARTIFACT_FILES = (
    "vision_encoder.onnx",
    "vision_encoder.data",
    "noise_pred_net.onnx",
    "noise_pred_net.data",
    "runtime_meta.json",
)


def file_sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for block in iter(lambda: file.read(8 * 1024**2), b""):
            digest.update(block)
    return digest.hexdigest()


def checksums(directory):
    return "".join(f"{file_sha256(directory / name)}  {name}\n" for name in ARTIFACT_FILES)


def export_graph(path, module, inputs, output_name):
    import onnx
    import torch

    # Tracing without serialized parameters avoids multi-GB protobuf copies. State
    # inputs are converted to external initializers below, one tensor at a time.
    module.eval()
    with torch.no_grad():
        torch.onnx.export(
            module,
            tuple(inputs.values()),
            str(path),
            dynamo=False,
            input_names=list(inputs),
            output_names=[output_name],
            opset_version=17,
            do_constant_folding=False,
            export_params=False,
            keep_initializers_as_inputs=True,
        )
    graph = onnx.load(str(path), load_external_data=False)
    state = module.state_dict()
    weights_path = path.with_suffix(".data")
    with weights_path.open("wb") as weights:
        for tensor in list(graph.graph.input):
            if tensor.name in inputs:
                continue
            array = state[tensor.name].detach().contiguous().numpy()
            dims = [d.dim_value for d in tensor.type.tensor_type.shape.dim]
            dtype = onnx.helper.np_dtype_to_tensor_dtype(array.dtype)
            if list(array.shape) != dims or dtype != tensor.type.tensor_type.elem_type:
                raise ValueError(f"Invalid initializer for {tensor.name}")
            weights.write(b"\x00" * (-weights.tell() % 64))
            offset = weights.tell()
            weights.write(memoryview(array).cast("B"))
            init = graph.graph.initializer.add()
            init.name = tensor.name
            init.data_type = dtype
            init.dims.extend(dims)
            init.data_location = onnx.TensorProto.EXTERNAL
            for key, value in (("location", weights_path.name), ("offset", offset), ("length", array.nbytes)):
                entry = init.external_data.add()
                entry.key, entry.value = key, str(value)
            graph.graph.input.remove(tensor)
    if [i.name for i in graph.graph.input] != list(inputs):
        raise ValueError(f"Unexpected graph inputs in {path.name}")
    onnx.save(graph, str(path))
    onnx.checker.check_model(str(path))
    print(
        f"{path.name}: {len(graph.graph.node)} nodes, {weights_path.stat().st_size:,} weight bytes",
        flush=True,
    )


def runtime_meta(policy, checkpoint_sha256):
    from can_policy import OFFICIAL_SHA256

    scheduler = policy.noise_scheduler
    times = scheduler.timesteps.tolist()
    alphas = scheduler.alphas_cumprod.tolist()
    final_alpha = float(scheduler.final_alpha_cumprod)
    action = policy.normalizer.params_dict["action"]
    return dict(
        format_version=1,
        source_checkpoint_sha256=OFFICIAL_SHA256,
        checkpoint_sha256=checkpoint_sha256,
        scheduler="DDIMScheduler",
        timesteps=times,
        alphas_cumprod=alphas,
        final_alpha_cumprod=final_alpha,
        alpha_t=[alphas[t] for t in times],
        alpha_prev=[alphas[t] for t in times[1:]] + [final_alpha],
        prediction_type=scheduler.config.prediction_type,
        clip_sample=scheduler.config.clip_sample,
        clip_range=1.0,
        eta=policy.kwargs["eta"],
        use_clipped_model_output=False,
        action_scale=action["scale"].tolist(),
        action_offset=action["offset"].tolist(),
        action_start=policy.n_obs_steps - 1,
        action_count=policy.n_action_steps,
        horizon=policy.horizon,
        rotation_rep="rotation_6d_first_two_rows",
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, default=ROOT / "data/can/ema_model.pt")
    parser.add_argument("--out", type=Path, default=ROOT / "artifacts/can-onnx")
    args = parser.parse_args()
    checkpoint_sha256 = file_sha256(args.checkpoint)
    if args.out.exists():
        manifest = args.out / "SHA256SUMS"
        if (
            manifest.is_file()
            and all((args.out / f).is_file() for f in ARTIFACT_FILES)
            and manifest.read_text() == checksums(args.out)
            and json.loads((args.out / "runtime_meta.json").read_text()).get("checkpoint_sha256")
            == checkpoint_sha256
        ):
            print(f"Reusing verified export in {args.out}; choose a new --out for a fresh export.")
            return
        raise FileExistsError(
            f"Existing export cannot be verified for this checkpoint: {args.out}. "
            "Choose a new --out directory."
        )
    import torch
    from can_policy import load_policy
    from run_can import configure_sampler
    from can_wrappers import NoisePredictor, VisionEncoder

    torch.set_num_threads(2)
    policy, cfg = load_policy(args.checkpoint, device="cpu")
    configure_sampler(policy, "ddim", 10)
    meta = runtime_meta(policy, checkpoint_sha256)
    obs_names = (
        "agentview_image",
        "robot0_eye_in_hand_image",
        "robot0_eef_pos",
        "robot0_eef_quat",
        "robot0_gripper_qpos",
    )
    obs = {name: torch.zeros(1, 2, *cfg.shape_meta.obs[name].shape) for name in obs_names}
    unet_inputs = dict(
        sample=torch.zeros(1, 16, 10),
        timestep=torch.tensor([90], dtype=torch.int64),
        global_cond=torch.zeros(1, 274),
    )
    args.out.parent.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=args.out.parent) as tmp:
        stage = Path(tmp) / "models"
        stage.mkdir()
        export_graph(stage / "vision_encoder.onnx", VisionEncoder(policy), obs, "global_cond")
        export_graph(stage / "noise_pred_net.onnx", NoisePredictor(policy), unet_inputs, "eps")
        (stage / "runtime_meta.json").write_text(json.dumps(meta, indent=2) + "\n")
        (stage / "SHA256SUMS").write_text(checksums(stage))
        stage.rename(args.out)


if __name__ == "__main__":
    main()
