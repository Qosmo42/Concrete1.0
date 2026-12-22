"""Exercise the pinned vLLM block allocator on CPU with a synthetic request.

The group layout is reconstructed from the two Thor startup logs and model
configs. No model forward pass, prefix reuse or GPU allocation takes place.
"""

import json
from types import SimpleNamespace as NS

import torch
from vllm.v1.core.kv_cache_manager import KVCacheManager
from vllm.v1.core.kv_cache_utils import get_kv_cache_capacity
from vllm.v1.core.single_type_kv_cache_manager import (
    DFlashSlidingWindowManager as Draft,
)
from vllm.v1.core.single_type_kv_cache_manager import FullAttentionManager as Full
from vllm.v1.core.single_type_kv_cache_manager import SlidingWindowManager as Window
from vllm.v1.kv_cache_interface import (
    AttentionSpec,
    KVCacheConfig,
    KVCacheGroup,
    ManagerConfig,
)
from vllm.v1.request import RequestStatus


def group(key, policy, params, layers=13, heads=2, size=256):
    spec = AttentionSpec(
        block_size=size, num_kv_heads=heads, head_size=128, dtype=torch.bfloat16
    )
    return KVCacheGroup(
        {f"{key}.{i}": spec for i in range(layers)},
        ManagerConfig(policy, params),
        size,
        dcp_sharded=True,
    )


def check(gib, context, logged_capacity):
    groups = [
        group("full", Full, Full.Params()),
        *(
            group(f"window{i}", Window, Window.Params(sliding_window=2048))
            for i in range(3)
        ),
        group(
            "draft",
            Draft,
            Draft.Params(
                sliding_window=2048,
                num_speculative_tokens=15,
                max_in_flight_steps=2,
                num_lookahead_tokens=15,
            ),
            layers=5,
            heads=8,
            size=64,
        ),
    ]
    # Groups share a pool. Five draft layers occupy the same padded stride as 13 target layers.
    stride = max(
        sum(s.page_size_bytes for s in g.kv_cache_specs.values()) for g in groups
    )
    blocks = (gib * 2**30) // stride
    config = KVCacheConfig(blocks, [], groups, hash_block_size=64)
    opts = NS(
        model_config=NS(max_model_len=context),
        max_in_flight_tokens=4096,
        parallel_config=NS(decode_context_parallel_size=1),
    )
    capacity, _ = get_kv_cache_capacity(opts, config)
    assert capacity == logged_capacity, (capacity, logged_capacity)
    manager = KVCacheManager(
        config,
        context,
        scheduler_block_size=256,
        hash_block_size=64,
        max_in_flight_tokens=4096,
        enable_caching=False,
    )
    request = NS(
        request_id="single",
        num_computed_tokens=0,
        num_prompt_tokens=context,
        num_tokens=context,
        num_in_flight_tokens=0,
        status=RequestStatus.RUNNING,
    )
    start = free = manager.block_pool.get_num_free_blocks()
    for pos in range(0, context, 2048):
        request.num_computed_tokens = pos
        request.num_in_flight_tokens = min(pos, 2048)
        allocation = manager.allocate_slots(
            request,
            2048,
            num_lookahead_tokens=15,
            delay_cache_blocks=True,
            full_sequence_must_fit=pos == 0,
        )
        if allocation is None:
            raise RuntimeError(f"Out of blocks at token {pos}")
        free = min(free, manager.block_pool.get_num_free_blocks())
    manager.free(request)
    assert manager.block_pool.get_num_free_blocks() == start
    return {
        "kv_gib": gib,
        "context": context,
        "logged_capacity": capacity,
        "blocks": blocks,
        "minimum_free_blocks": free,
        "chunks": context // 2048,
        "freed": True,
    }


if __name__ == "__main__":
    print(json.dumps([check(6, 409600, 436629), check(15, 1048576, 1160826)], indent=2))
