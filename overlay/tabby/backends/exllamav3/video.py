# SPDX-License-Identifier: AGPL-3.0-only
"""Glimmer 1.5 temporal EXL3 input for the local OpenAI endpoint."""

import asyncio
import copy
import hashlib
import json
import secrets
import threading
import time
import torch
from PIL import Image
from fastapi import HTTPException
from exllamav3.architecture.mm_processing.muse_glimmer import muse_smart_resize
from exllamav3.tokenizer.mm_embedding import MMEmbedding, global_allocator
from backends.exllamav3.vision import image_embedding_cache
from common import signals
from common.video_decode import unpack, decode
from common.video_state import disconnected

# Only an uncached clip needs exclusive decode/vision workspace. Cached
# media and ordinary generation always go through the regular scheduler.
video_workspace = asyncio.Lock()


def check():
    if signals.SHUTTING_DOWN or disconnected.get()():
        print("VIDEO cancelled", flush=True)
        raise HTTPException(499, "Video request cancelled")


async def load(raw, fps, cap, budget):
    cancel = threading.Event()
    work = asyncio.create_task(asyncio.to_thread(decode, raw, fps, cap, budget, cancel))
    try:
        while not work.done():
            check()
            await asyncio.wait([work], timeout=0.08)
        return work.result()
    finally:
        cancel.set()
        if not work.done():
            await asyncio.gather(work, return_exceptions=True)


async def encode(container, frames, indices, rate):
    vision = container.vision_model
    tokenizer = container.tokenizer
    _, h, w, _ = frames.shape
    size = muse_smart_resize((w, h), 56, 256)
    per_pair = (size[0] // 56) * (size[1] // 56)
    if not 1 <= per_pair <= 256:
        raise ValueError("Invalid resize")
    start, sep, end = [
        tokenizer.single_id(s) for s in ("<|vid_start|>", "<|vid_frame_separator|>", "<|vid_end|>")
    ]
    if (start, sep, end) != (200082, 200087, 200083):
        raise ValueError("Unexpected video delimiters")
    total = len(indices) // 2 * per_pair
    if global_allocator.next_token_index + total >= 2**31:
        raise HTTPException(503, "Restart to reset dynamic media token IDs")
    values = torch.empty((total, 6656), dtype=torch.float16)
    tokens = [start]
    ts = []
    for i in range(0, len(indices), 2):
        check()
        if i:
            tokens.append(sep)
        ts.append(f"{indices[i] / rate:.1f}")
        tokens.extend(tokenizer.encode("Time: " + ts[-1] + "s", add_bos=False)[0].tolist())
        tokens.extend([-1] * per_pair)
        pos = i // 2 * per_pair
        values[pos : pos + per_pair].copy_(
            vision.video_pair([Image.fromarray(frame) for frame in frames[i : i + 2]], size)
        )
        if (i // 2 + 1) % 10 == 0:
            print(f"VIDEO pairs {i // 2 + 1}/{len(indices) // 2}", flush=True)
        await asyncio.sleep(0.001)
    check()
    tokens.append(end)
    if tokens.count(-1) != total:
        raise ValueError("Video row count mismatch")
    emb = MMEmbedding(embeddings=values, token_string=torch.tensor([tokens], dtype=torch.long))
    emb.metadata.update(
        video=True, source_fps=rate, indices=indices, times=ts, size=size, per_pair=per_pair
    )
    return emb


async def add_video(wrapper, container, part, budget):
    start = time.perf_counter()
    check()
    vision = container.vision_model
    pp = getattr(vision.config, "video_pp", {})
    if not getattr(vision.config, "video_15", False) or any(
        pp.get(key) != value
        for key, value in dict(
            temporal_patch_size=2,
            patch_size=14,
            merge_size=2,
            video_compression_ratio=4,
            max_video_frame_tokens=256,
            video_processor_type="MuseGlimmerVideoProcessor",
        ).items()
    ):
        raise HTTPException(400, "Requires a Glimmer 1.5 video-enabled quant")
    cap = min(120, part.max_frames)
    try:
        raw = unpack(part.video_url.url)
        # In-process LRU cleared on unload. Policy version covers the decoder, pooling and layout.
        digest = hashlib.sha256(raw)
        digest.update(
            json.dumps(["glimmer-video-v1", id(vision), pp, part.fps, cap], sort_keys=True).encode()
        )
        key = digest.digest()
        tag = key.hex()
        emb = image_embedding_cache.get(key, tag)
        hit = emb is not None
        decoded = time.perf_counter()
        if not hit:
            if video_workspace.locked():
                raise HTTPException(429, "A video is being processed. Retry this clip shortly.")
            async with video_workspace:
                frames, indices, rate = await load(raw, part.fps, cap, budget[0])
                decoded = time.perf_counter()
                print(
                    f"VIDEO encoding {len(indices)} samples from {frames.shape[2]}x{frames.shape[1]}",
                    flush=True,
                )
                emb = await encode(container, frames, indices, rate)
                del frames
                image_embedding_cache.put(key, tag, emb, wrapper.cache_keys)
        budget[0] -= len(emb.metadata["indices"])
        if budget[0] < 0:
            raise ValueError("Exceeds 120 sampled frames per request")
    except (
        ValueError,
        TypeError,
        KeyError,
        ZeroDivisionError,
        IndexError,
        OverflowError,
        OSError,
    ) as exc:
        print("VIDEO rejected", type(exc).__name__, str(exc)[:160], flush=True)
        raise HTTPException(
            400, str(exc) if type(exc) is ValueError else "Invalid MP4 or unavailable decoder"
        ) from None
    placed = copy.copy(emb)
    placed.text_alias = "GLIMMERVIDEO" + secrets.token_hex(16)
    wrapper.content.append(placed)
    wrapper.text_alias.append(placed.text_alias)
    wrapper.cache_keys.append(key)
    print(
        "VIDEO_STATS",
        json.dumps(
            dict(
                hit=hit,
                decode_s=round(decoded - start, 4),
                encode_s=round(time.perf_counter() - decoded, 4),
                rows=emb.mm_length,
                tokens=emb.full_length,
                cache_MiB=round(image_embedding_cache.size_bytes / 2**20, 2),
            )
        ),
        flush=True,
    )
