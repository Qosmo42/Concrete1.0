# SPDX-License-Identifier: AGPL-3.0-only
"""Offline layout probes against the local implementation, no CUDA model load."""

from pathlib import Path
from types import SimpleNamespace
import sys
import ast
import numpy as np
import torch
from PIL import Image

E = Path(__file__).resolve().parents[1] / ".work"
backend = (E / "backend").read_text().strip() if (E / "backend").is_file() else "src"
sys.path.insert(0, str(E / "tabby"))
from common.video_decode import indices, unpack

torch.set_num_threads(1)


def method(file, cls, name):
    tree = ast.parse((E / backend / "exllamav3" / file).read_text("utf8"))
    item = next(node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == cls)
    fn = next(node for node in item.body if isinstance(node, ast.FunctionDef) and node.name == name)
    fn.decorator_list = []
    env = dict(
        globals(), get_for_device=lambda params, key, *_: params.get(key), to2=lambda y, *_: y
    )
    exec(compile(ast.Module(body=[fn], type_ignores=[]), file, "exec"), env)
    return env[name]


assert indices(11, 5, 2, 120) == [0, 3, 6, 10]
assert indices(1, 24, 2, 120) == [0, 0]
assert indices(720, 24000 / 1001, 2, 120) == np.linspace(0, 719, 60).astype(int).tolist()
assert len(indices(137, 5, 2, 37)) == 36
for url in ("https://invalid.example/clip.mp4", "file:///video.mp4", "data:video/mp4;base64,?"):
    try:
        unpack(url)
    except ValueError:
        pass
    else:
        raise AssertionError(url)
pair = method("architecture/muse_glimmer.py", "MuseGlimmerVisionModel", "video_pair")
shuffle = method(
    "modules/arch_specific/muse_glimmer.py", "MuseGlimmerVisionPixelShuffle", "forward"
)
pp = dict(
    resample=3, rescale_factor=1 / 255, image_mean=[0.5] * 3, image_std=[0.5] * 3, patch_size=14
)
captured = []


def forward(tensor, params):
    assert params["video_pool"] and params["grid"] == (1, 8, 12)
    captured.append(tensor)
    return torch.zeros((1, 6, 6656))


fake = SimpleNamespace(
    config=SimpleNamespace(video_15=True, video_pp=pp, vision=SimpleNamespace(patch_temporal=2)),
    make_vision_params=lambda grid: dict(grid=grid),
    forward=forward,
)
pixels = np.random.default_rng(47).integers(0, 256, (2, 112, 168, 3), dtype=np.uint8)
for arr in [pixels, pixels[::-1].copy(), np.repeat(pixels[:1], 2, axis=0)]:
    pair(fake, [Image.fromarray(image) for image in arr], (168, 112))
    raw = torch.from_numpy(arr).float().permute(0, 3, 1, 2) * (1 / 255)
    ref = (
        ((raw - 0.5) / 0.5)
        .reshape(1, 1, 2, 3, 8, 14, 12, 14)
        .permute(0, 1, 4, 6, 2, 3, 5, 7)
        .reshape(1, 96, 1176)
        .half()
    )
    assert torch.equal(captured[-1], ref)
assert torch.equal(captured[0][:, :, :588], captured[1][:, :, 588:])
assert not torch.equal(captured[0], captured[1])
assert torch.equal(captured[2][:, :, :588], captured[2][:, :, 588:])
fake = SimpleNamespace(device="cpu", merge_size=2, out_dtype=None)
for h, w in [(8, 12), (36, 64)]:
    x = torch.randn(1, 5, h, w, generator=torch.Generator().manual_seed(199))
    order = torch.randperm(h * w)
    xp = x.flatten(2).transpose(1, 2)[:, order]
    for is_video in (False, True):
        got = shuffle(
            fake,
            xp,
            dict(grid_thw=torch.tensor([[1, h, w]]), window_index=order, video_pool=is_video),
        )
        spatial = torch.nn.functional.avg_pool2d(x, 2) if is_video else x
        ref = torch.nn.functional.pixel_unshuffle(spatial, 2).flatten(2).transpose(1, 2)
        torch.testing.assert_close(got, ref, rtol=1e-6, atol=1e-6)
print(
    "PASS CFR sampling, single and odd limits, URL rejection, temporal order, duplicated patch parity, inverse permutation, image and pooled video channel layout"
)
