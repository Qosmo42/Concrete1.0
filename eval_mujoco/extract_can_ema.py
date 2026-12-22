"""Export and verify the EMA inference state from the official Can PH checkpoint."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import dill
import torch
from omegaconf import OmegaConf

from can_policy import CONFIG_SHA256, EMA_FORMAT, OFFICIAL_SHA256, load_policy, verify_checkpoint


def extract(source, output):
    if output.suffix != ".pt" or output.resolve() == source.resolve():
        raise ValueError("Choose a separate .pt destination")
    verify_checkpoint(source)
    payload = torch.load(source, mmap=True, map_location="cpu", weights_only=False, pickle_module=dill)
    cfg = OmegaConf.to_container(payload["cfg"], resolve=False)
    config_json = json.dumps(cfg, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    if sha256(config_json.encode()).hexdigest() != CONFIG_SHA256:
        raise ValueError("Official configuration fingerprint mismatch")
    weights = payload["state_dicts"]["ema_model"]
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent) as tmp:
        stage = Path(tmp) / output.name
        torch.save(
            dict(
                format=EMA_FORMAT, source_sha256=OFFICIAL_SHA256, config_json=config_json, ema_model=weights
            ),
            stage,
        )
        # Exercise the same standalone, weights-only loading path as downstream users.
        restored, restored_cfg = load_policy(stage, device="cpu")
        if OmegaConf.to_container(restored_cfg, resolve=False) != cfg:
            raise ValueError("Reloaded config differs from the source")
        state = restored.state_dict()
        if state.keys() != weights.keys():
            raise ValueError("Reloaded EMA state keys differ from the source")
        for key, value in weights.items():
            copy = state[key]
            if value.shape != copy.shape or value.dtype != copy.dtype:
                raise ValueError(f"Shape or dtype mismatch: {key}")
            if not torch.equal(value.reshape(-1).view(torch.uint8), copy.reshape(-1).view(torch.uint8)):
                raise ValueError(f"EMA tensor bytes differ: {key}")
        stage.replace(output)
    print(
        f"Verified {len(weights)} EMA state tensors, including "
        f"{sum(k.startswith('normalizer.') for k in weights)} normalizer tensors"
    )
    print(f"{source}: {source.stat().st_size:,} bytes; {output}: {output.stat().st_size:,} bytes")


def main():
    data = Path(__file__).resolve().parents[1] / "data/can"
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=data / "official.ckpt")
    parser.add_argument("--output", type=Path, default=data / "ema_model.pt")
    args = parser.parse_args()
    torch.set_num_threads(1)
    extract(args.source, args.output)


if __name__ == "__main__":
    main()
