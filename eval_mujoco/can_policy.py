"""Load the official Can checkpoint or its standalone EMA-only export."""

from hashlib import sha256
import json
from pathlib import Path
from unittest.mock import patch

import dill
import hydra
import torch
from omegaconf import OmegaConf
from robomimic.models import base_nets, obs_core


EMA_FORMAT = "can-ph-ema-v1"
OFFICIAL_SHA256 = "54cacc92b29b4ef1432e4421869e4020b048b2930e7145cb57757c9149b5b7b7"
# The config drives Hydra construction, including the ordered vision inputs.
CONFIG_SHA256 = "465f527ffd9b5db77c445a1db82d5a717c03edefe56cd31a6193c131efd42390"


def verify_checkpoint(path):
    """Only unpickle the exact published Can PH checkpoint."""
    digest = sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    if digest.hexdigest() != OFFICIAL_SHA256:
        raise ValueError("Expected the official Can PH train_0 epoch-350 checkpoint")


def load_policy(checkpoint, device="cuda"):
    """Use the checkpoint's ordered observations, sampler and trained normalizers."""
    if Path(checkpoint).suffix == ".pt":
        payload = torch.load(checkpoint, map_location="cpu", mmap=True, weights_only=True)
        if payload["format"] != EMA_FORMAT or payload["source_sha256"] != OFFICIAL_SHA256:
            raise ValueError("Unexpected Can EMA export format or checkpoint provenance")
        config_json = payload["config_json"]
        if sha256(config_json.encode()).hexdigest() != CONFIG_SHA256:
            raise ValueError("Expected the official Can training configuration and observation order")
        cfg = OmegaConf.create(json.loads(config_json))
        weights = payload["ema_model"]
    else:
        verify_checkpoint(checkpoint)
        # The authors' trusted checkpoint includes an OmegaConf object.
        payload = torch.load(
            checkpoint,
            map_location="cpu",
            mmap=True,
            pickle_module=dill,
            weights_only=False,
        )
        cfg = payload["cfg"]
        weights = payload["state_dicts"]["ema_model" if cfg.training.use_ema else "model"]
    # robomimic 0.4 moved this class. Let the authors' constructor recognize
    # it so it can install its own deterministic evaluation crop.
    with patch.object(base_nets, "CropRandomizer", obs_core.CropRandomizer, create=True):
        policy = hydra.utils.instantiate(cfg.policy)

    policy.load_state_dict(weights, strict=True, assign=True)
    return policy.to(device).eval(), cfg
