# SPDX-License-Identifier: AGPL-3.0-only
"""Check the prepared EXL3 binary, Python implementation and DFlash2 hook without weights."""

from pathlib import Path
import sys
import os
import threading
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from serve import EXT, BACKEND, T

sys.path[:0] = [str(EXT), str(T)]
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["EXL3_DFLASH2_TREE"] = "0"
os.environ["TARGET_CPP"] = "0"

import torch
import exllamav3
import exllamav3_ext

assert Path(exllamav3_ext.__file__).resolve().parent == EXT
assert Path(exllamav3.__file__).resolve().parent.parent == EXT
from exllamav3.architecture.muse_glimmer import MuseGlimmerVisionModel

assert callable(MuseGlimmerVisionModel.video_pair)
from exllamav3.generator import Generator
import native_loop

before = Generator.iterate_gen
native_loop.install(SimpleNamespace())
assert before is not Generator.iterate_gen
import native_http
from endpoints.OAI.types.chat_completion import ChatCompletionRequest
from common.video_decode import executable

assert callable(native_http.run)
assert "messages" in ChatCompletionRequest.model_fields

for program in ("ffmpeg", "ffprobe"):
    executable(program)
# Exercise a real EXL3 GPU operation, including its half output conversion.
x = torch.ones((8, 6656), device="cuda", dtype=torch.float32)
w = torch.zeros(6656, device="cuda", dtype=torch.bfloat16)
out = torch.empty_like(x, dtype=torch.float16)
exllamav3_ext.rms_norm(x, w, out, 1e-6, 1.0, 1.0, False, False, 1)
torch.testing.assert_close(out, torch.ones_like(out), atol=0, rtol=0)
print("PASS EXL3 CUDA RMSNorm")
from common.video_decode import decode, unpack
from smoke import clip

for colors in (("red", "blue"), ("blue", "red")):
    pixels, indices, rate = decode(unpack(clip(colors)), 2, 120, 120, threading.Event())
    assert pixels.shape == (8, 224, 384, 3) and indices[0] == 0 and indices[-1] == 31 and rate == 8
    for frame, color in zip((pixels[0], pixels[-1]), colors):
        assert frame[..., 0 if color == "red" else 2].mean() > 230
print("PASS FFmpeg decode, sampling and reversed temporal order")
print(
    "PASS backend",
    BACKEND,
    torch.__version__,
    "EXL3 extension, Glimmer video and DFlash2 round hooks",
)
