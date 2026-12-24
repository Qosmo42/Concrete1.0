# SPDX-License-Identifier: AGPL-3.0-only
"""Opt-in, process-local implementation of the change proposed in ExLlama issue 818."""


def enable(mode):
    if mode == "off":
        return
    assert mode in ("all", "last")
    import torch
    import exllamav3.architecture.muse_glimmer as mg

    orig = mg.MLP

    def construct(*args, **kw):
        name = kw.get("key", "")
        if (
            name.startswith("model.vision_tower.layers.")
            and name.endswith(".mlp")
            and (mode == "all" or name.endswith(".49.mlp"))
        ):
            kw["out_dtype"] = torch.float32
        return orig(*args, **kw)

    mg.MLP = construct
    print("VISION MLP FP32", mode, flush=True)
