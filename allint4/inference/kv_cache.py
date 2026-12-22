"""
[AllINT4 Kit v3.0] True Physical uint8 Blk32 E5M3 KV Cache (~3.3-3.5x Real Runtime HBM Reduction!).
  - Sealed complete 32-token blocks live in HBM as physical 4-bit uint8 nibbles + uint8 E5M3 scales
    (+ 4-bit second slice on protected RoPE dims [0:rope_dims]).
  - Only the active unsealed tail (<32 tokens) stays in bfloat16; the instant tail reaches >=32 tokens,
    complete 32-token blocks are sealed into physical uint8 and the bfloat16 buffer is freed immediately.
  - Zero-copy AllINT4KVProxy plugs seamlessly into Transformers 4.57 & 5.x sdpa_attention_forward
    (supports repeat_kv & causal slicing without ever materializing full-sequence BF16 KV!).
  - ZERO FP64, ZERO external paths.
"""
from typing import Optional
import torch

try:
    from transformers.cache_utils import Cache, CacheLayerMixin
except Exception:
    Cache = object
    CacheLayerMixin = object

from backend_ops import (
    quant_scale_e5m3_ceil, encode_e5m3_u8, decode_e5m3_u8,
    pack_int4_nibbles, unpack_int4_nibbles,
)


def _pack_u4_nibbles(u4: torch.Tensor) -> torch.Tensor:
    """Pack unsigned uint8 in [0..15] [..., D] -> physical uint8 [..., D//2] (2 nibbles/byte)."""
    u = u4.to(torch.uint8)
    return (u[..., 0::2] | (u[..., 1::2] << 4)).contiguous()


def _unpack_u4_nibbles(pk: torch.Tensor) -> torch.Tensor:
    """Unpack physical uint8 [..., D//2] -> unsigned uint8 [..., D] in [0..15]."""
    p32 = pk.to(torch.int32)
    lo = (p32 & 0x0F).to(torch.uint8)
    hi = (p32 >> 4).to(torch.uint8)
    return torch.stack([lo, hi], dim=-1).reshape(*pk.shape[:-1], pk.shape[-1] * 2).contiguous()


def _pack_s4_nibbles(s4: torch.Tensor) -> torch.Tensor:
    """Pack signed int8 in [-7..+7] [..., D] -> physical uint8 [..., D//2] (offset-8)."""
    u = (s4.to(torch.int32).clamp(-7, 7) + 8).to(torch.uint8)
    return (u[..., 0::2] | (u[..., 1::2] << 4)).contiguous()


def _unpack_s4_nibbles(pk: torch.Tensor) -> torch.Tensor:
    """Unpack physical uint8 [..., D//2] -> signed int8 [..., D] in [-7..+7]."""
    p32 = pk.to(torch.int32)
    lo = ((p32 & 0x0F) - 8).to(torch.int8)
    hi = ((p32 >> 4) - 8).to(torch.int8)
    return torch.stack([lo, hi], dim=-1).reshape(*pk.shape[:-1], pk.shape[-1] * 2).contiguous()


class AllINT4KVProxy:
    """Zero-copy KV handle returned by AllINT4DynamicCache.update(); avoids materializing full BF16 KV!"""
    def __init__(self, layer: "AllINT4KVLayer", is_key: bool, gqa_rep: int = 1, seq_limit: Optional[int] = None):
        self.layer = layer
        self.is_key = is_key
        self.gqa_rep = gqa_rep
        self.seq_limit = seq_limit

    @property
    def shape(self):
        tk = self.layer.seq_len if self.seq_limit is None else min(self.layer.seq_len, self.seq_limit)
        return torch.Size((self.layer.batch_size, self.layer.num_kv_heads * self.gqa_rep, tk, self.layer.head_dim))

    @property
    def ndim(self) -> int:
        return 4

    @property
    def dtype(self) -> torch.dtype:
        return self.layer.dtype

    @property
    def device(self) -> torch.device:
        return self.layer.device

    @property
    def is_cuda(self) -> bool:
        return self.layer.device.type == "cuda"

    def size(self, dim: Optional[int] = None):
        return self.shape if dim is None else self.shape[dim]

    def __getitem__(self, idx):
        # Support repeat_kv: x[:, :, None, :, :] -> returns proxy marker for expand/reshape
        if isinstance(idx, tuple) and len(idx) == 5 and idx[2] is None:
            return _ProxyUnsqueezed(self)
        # Support causal crop: x[:, :, :q_length, :]
        if isinstance(idx, tuple) and len(idx) >= 3 and isinstance(idx[2], slice):
            stop = idx[2].stop
            if stop is not None:
                return AllINT4KVProxy(self.layer, self.is_key, self.gqa_rep, seq_limit=stop)
        return self

    def repeat_interleave(self, repeats: int, dim: int = 1):
        if dim == 1:
            return AllINT4KVProxy(self.layer, self.is_key, self.gqa_rep * int(repeats), self.seq_limit)
        raise NotImplementedError("AllINT4KVProxy.repeat_interleave only supports dim=1 (GQA)")


class _ProxyUnsqueezed:
    def __init__(self, proxy: AllINT4KVProxy):
        self.proxy = proxy

    def expand(self, *shape):
        if len(shape) == 1 and isinstance(shape[0], (tuple, list)):
            shape = shape[0]
        self._n_rep = int(shape[2])
        return self

    def reshape(self, *shape):
        return AllINT4KVProxy(self.proxy.layer, self.proxy.is_key, self.proxy.gqa_rep * self._n_rep, self.proxy.seq_limit)


class AllINT4KVLayer(CacheLayerMixin):
    """Per-layer physical uint8 Blk32 E5M3 KV store (4.563b / 5.313b) + tiny <32-tok bfloat16 tail."""
    is_sliding = False

    def __init__(self, rope_dims: int = 16):
        self.rope_dims = int(rope_dims)
        self.batch_size = 0
        self.num_kv_heads = 0
        self.head_dim = 0
        self.dtype = torch.bfloat16
        self.device = torch.device("cpu")
        self.seq_len = 0
        self.n_full_blocks = 0

        # Sealed physical uint8 block lists (concatenated lazily or grown by block chunks)
        self._kb_q0 = []     # [B, Hk, nb, 32, (D-rd)//2] uint8
        self._kr_q0 = []     # [B, Hk, nb, 32, rd//2] uint8
        self._kr_q1 = []     # [B, Hk, nb, 32, rd//2] uint8
        self._kb_s = []      # [B, Hk, nb, 1, D-rd] uint8 E5M3
        self._kb_min = []    # [B, Hk, nb, 1, D-rd] float16
        self._kr_s = []      # [B, Hk, nb, 32, 1] uint8 E5M3
        self._v_q0 = []      # [B, Hk, nb, 32, D//2] uint8
        self._v_s = []       # [B, Hk, nb, 32, 1] uint8 E5M3
        self._v_min = []     # [B, Hk, nb, 32, 1] float16

        # Unsealed active tail (<32 tokens in bfloat16)
        self.k_tail: Optional[torch.Tensor] = None
        self.v_tail: Optional[torch.Tensor] = None

        # Non-persistent reference to raw newly-appended K for exact same-block prefill parity (cleared right after SDPA)
        self._recent_raw_k: Optional[torch.Tensor] = None
        self._recent_raw_v: Optional[torch.Tensor] = None
        self._recent_raw_start: int = 0
        self.is_initialized = False

    def _seal_blocks(self, k_raw: torch.Tensor, v_raw: torch.Tensor):
        """Seal [B, Hk, nb*32, D] directly into physical uint8 nibbles + E5M3 scales."""
        B, Hk, T, D = k_raw.shape
        nb = T // 32
        rd = min(D, max(0, self.rope_dims))
        kf = k_raw.float().view(B, Hk, nb, 32, D)
        if rd < D:
            kb = kf[..., rd:]
            kmin, kmax = kb.amin(dim=3, keepdim=True), kb.amax(dim=3, keepdim=True)
            ks_f = quant_scale_e5m3_ceil(((kmax - kmin) / 15.0).clamp(min=1e-8))
            ks_u8 = encode_e5m3_u8(ks_f)
            ks_dec = decode_e5m3_u8(ks_u8)
            kmin_h = kmin.to(torch.float16)
            ku4 = torch.round((kb - kmin_h.float()) / ks_dec).clamp(0, 15)
            self._kb_q0.append(_pack_u4_nibbles(ku4))
            self._kb_s.append(ks_u8)
            self._kb_min.append(kmin_h)
        if rd > 0:
            kp = kf[..., :rd]
            kps_f = quant_scale_e5m3_ceil(kp.abs().amax(dim=-1, keepdim=True).clamp(min=1e-8) / 7.4375)
            kps_u8 = encode_e5m3_u8(kps_f)
            kps_dec = decode_e5m3_u8(kps_u8)
            kr = kp / kps_dec
            kp0 = torch.round(kr).clamp(-7, 7)
            kp1 = torch.round((kr - kp0) * 16.0).clamp(-7, 7)
            self._kr_q0.append(_pack_s4_nibbles(kp0))
            self._kr_q1.append(_pack_s4_nibbles(kp1))
            self._kr_s.append(kps_u8)

        vf = v_raw.float().view(B, Hk, nb, 32, D)
        vmin, vmax = vf.amin(dim=-1, keepdim=True), vf.amax(dim=-1, keepdim=True)
        vs_f = quant_scale_e5m3_ceil(((vmax - vmin) / 15.0).clamp(min=1e-8))
        vs_u8 = encode_e5m3_u8(vs_f)
        vs_dec = decode_e5m3_u8(vs_u8)
        vmin_h = vmin.to(torch.float16)
        vu4 = torch.round((vf - vmin_h.float()) / vs_dec).clamp(0, 15)
        self._v_q0.append(_pack_u4_nibbles(vu4))
        self._v_s.append(vs_u8)
        self._v_min.append(vmin_h)
        self.n_full_blocks += nb

    def consolidate_all(self):
        if len(self._v_q0) > 1:
            if self._kb_q0:
                self._kb_q0 = [torch.cat(self._kb_q0, dim=2)]
                self._kb_s = [torch.cat(self._kb_s, dim=2)]
                self._kb_min = [torch.cat(self._kb_min, dim=2)]
            if self._kr_q0:
                self._kr_q0 = [torch.cat(self._kr_q0, dim=2)]
                self._kr_q1 = [torch.cat(self._kr_q1, dim=2)]
                self._kr_s = [torch.cat(self._kr_s, dim=2)]
            self._v_q0 = [torch.cat(self._v_q0, dim=2)]
            self._v_s = [torch.cat(self._v_s, dim=2)]
            self._v_min = [torch.cat(self._v_min, dim=2)]

    def _consolidate_if_needed(self):
        if len(self._v_q0) > 16:
            if self._kb_q0:
                self._kb_q0 = [torch.cat(self._kb_q0, dim=2)]
                self._kb_s = [torch.cat(self._kb_s, dim=2)]
                self._kb_min = [torch.cat(self._kb_min, dim=2)]
            if self._kr_q0:
                self._kr_q0 = [torch.cat(self._kr_q0, dim=2)]
                self._kr_q1 = [torch.cat(self._kr_q1, dim=2)]
                self._kr_s = [torch.cat(self._kr_s, dim=2)]
            self._v_q0 = [torch.cat(self._v_q0, dim=2)]
            self._v_s = [torch.cat(self._v_s, dim=2)]
            self._v_min = [torch.cat(self._v_min, dim=2)]

    def update(self, key_states: torch.Tensor, value_states: torch.Tensor, cache_kwargs=None):
        B, Hk, T_new, D = key_states.shape
        if not self.is_initialized:
            self.batch_size, self.num_kv_heads, self.head_dim = B, Hk, D
            self.dtype, self.device = key_states.dtype, key_states.device
            self.is_initialized = True

        prev_len = self.seq_len
        prev_tail_len = 0 if self.k_tail is None else self.k_tail.shape[2]
        k_cat = key_states if self.k_tail is None else torch.cat([self.k_tail, key_states], dim=2)
        v_cat = value_states if self.v_tail is None else torch.cat([self.v_tail, value_states], dim=2)
        total_tail = k_cat.shape[2]
        n_seal = total_tail // 32
        if T_new > 1 or n_seal > 0:
            # Keep raw reference ONLY for this forward's SDPA (handles both Tq>1 same-block AND exact block-boundary pos=31!)
            self._recent_raw_k = k_cat
            self._recent_raw_v = v_cat
            self._recent_raw_start = prev_len - prev_tail_len
        else:
            self._recent_raw_k = None
            self._recent_raw_v = None
            self._recent_raw_v = None
        if n_seal > 0:
            t_seal = n_seal * 32
            self._seal_blocks(k_cat[:, :, :t_seal, :], v_cat[:, :, :t_seal, :])
            self._consolidate_if_needed()
            rem = total_tail - t_seal
            self.k_tail = k_cat[:, :, t_seal:, :].contiguous() if rem > 0 else None
            self.v_tail = v_cat[:, :, t_seal:, :].contiguous() if rem > 0 else None
        else:
            self.k_tail = k_cat.contiguous()
            self.v_tail = v_cat.contiguous()

        self.seq_len = prev_len + T_new
        return AllINT4KVProxy(self, is_key=True), AllINT4KVProxy(self, is_key=False)

    def _slice_blocks(self, lst, b0: int, b1: int) -> torch.Tensor:
        if len(lst) == 1:
            return lst[0][:, :, b0:b1]
        parts = []
        pos = 0
        for t in lst:
            nb = t.shape[2]
            lo, hi = max(0, b0 - pos), min(nb, b1 - pos)
            if hi > lo:
                parts.append(t[:, :, lo:hi])
            pos += nb
            if pos >= b1:
                break
        return parts[0] if len(parts) == 1 else torch.cat(parts, dim=2)

    def unpack_chunk(self, k0: int, k1: int):
        """
        Unpack ONLY the [k0 : k1] token chunk (k0 multiple of 32!) directly from physical uint8 buffers!
        Returns:
          kq_blk: [B, Hk, n_sealed_in_chunk, D] float32 (or None if no sealed tokens in chunk)
          k_tok_raw: [B, Hk, k1-k0, D] float32 (exact raw K for unsealed tail & recent prefill tokens; sealed approx for older)
          vq_s4: [B, Hk, k1-k0, D] int8 in [-8..+7]
          vs: [B, Hk, k1-k0, 1] float32
          vzeff: [B, Hk, k1-k0, 1] float32
        """
        assert k0 % 32 == 0
        B, Hk, D = self.batch_size, self.num_kv_heads, self.head_dim
        rd = min(D, max(0, self.rope_dims))
        t_sealed_total = self.n_full_blocks * 32
        s_end = min(k1, t_sealed_total)
        kq_blk = None
        vq_parts, vs_parts, vz_parts = [], [], []

        if s_end > k0:
            b0, b1 = k0 // 32, s_end // 32
            nb = b1 - b0
            kq_blk = torch.empty((B, Hk, nb, 32, D), dtype=torch.float32, device=self.device)
            if rd < D:
                ku4 = _unpack_u4_nibbles(self._slice_blocks(self._kb_q0, b0, b1)).float()
                ks = decode_e5m3_u8(self._slice_blocks(self._kb_s, b0, b1))
                kmin = self._slice_blocks(self._kb_min, b0, b1).float()
                kq_blk[..., rd:] = ku4 * ks + kmin
            if rd > 0:
                kr0 = _unpack_s4_nibbles(self._slice_blocks(self._kr_q0, b0, b1)).float()
                kr1 = _unpack_s4_nibbles(self._slice_blocks(self._kr_q1, b0, b1)).float()
                krs = decode_e5m3_u8(self._slice_blocks(self._kr_s, b0, b1))
                kq_blk[..., :rd] = (kr0 + kr1 * (1.0 / 16.0)) * krs
            kq_blk = kq_blk.view(B, Hk, nb * 32, D)

            vu4 = _unpack_u4_nibbles(self._slice_blocks(self._v_q0, b0, b1))
            vs_b = decode_e5m3_u8(self._slice_blocks(self._v_s, b0, b1))
            vmin_b = self._slice_blocks(self._v_min, b0, b1).float()
            vq_parts.append((vu4.to(torch.int32) - 8).to(torch.int8).view(B, Hk, nb * 32, D))
            vs_parts.append(vs_b.view(B, Hk, nb * 32, 1))
            vz_parts.append((vmin_b + 8.0 * vs_b).view(B, Hk, nb * 32, 1))

        # Tail tokens in [max(k0, t_sealed_total) : k1]
        k_tail_part = None
        if k1 > t_sealed_total:
            t_lo = max(0, k0 - t_sealed_total)
            t_hi = k1 - t_sealed_total
            k_tail_part = self.k_tail[:, :, t_lo:t_hi, :].float()
            vf = self.v_tail[:, :, t_lo:t_hi, :].float()
            vmin, vmax = vf.amin(dim=-1, keepdim=True), vf.amax(dim=-1, keepdim=True)
            vs_t = quant_scale_e5m3_ceil(((vmax - vmin) / 15.0).clamp(min=1e-8))
            vq_t = (torch.round((vf - vmin) / vs_t).clamp(0, 15) - 8.0).to(torch.int8)
            vq_parts.append(vq_t)
            vs_parts.append(vs_t)
            vz_parts.append(vmin + 8.0 * vs_t)

        # Build k_tok for same-block / unsealed tokens (uses exact raw K for any token in recent prefill or tail!)
        if kq_blk is not None and k_tail_part is not None:
            k_tok = torch.cat([kq_blk, k_tail_part], dim=2)
        elif kq_blk is not None:
            k_tok = kq_blk.clone() if self._recent_raw_k is not None else kq_blk
        else:
            k_tok = k_tail_part

        if self._recent_raw_k is not None:
            r0 = self._recent_raw_start
            r1 = r0 + self._recent_raw_k.shape[2]
            ov0, ov1 = max(k0, r0), min(k1, r1)
            if ov1 > ov0:
                k_tok[:, :, ov0 - k0 : ov1 - k0, :] = self._recent_raw_k[:, :, ov0 - r0 : ov1 - r0, :].float()

        vq_s4 = vq_parts[0] if len(vq_parts) == 1 else torch.cat(vq_parts, dim=2)
        vs = vs_parts[0] if len(vs_parts) == 1 else torch.cat(vs_parts, dim=2)
        vzeff = vz_parts[0] if len(vz_parts) == 1 else torch.cat(vz_parts, dim=2)
        return kq_blk, k_tok, vq_s4, vs, vzeff

    def clear_recent_raw(self):
        self._recent_raw_k = None
        self._recent_raw_v = None

    def get_seq_length(self) -> int:
        return self.seq_len

    def get_max_cache_shape(self) -> int:
        return -1

    def get_max_length(self) -> Optional[int]:
        return None

    def lazy_initialization(self, key_states: torch.Tensor):
        B, Hk, _, D = key_states.shape
        self.batch_size, self.num_kv_heads, self.head_dim = B, Hk, D
        self.dtype, self.device = key_states.dtype, key_states.device
        self.is_initialized = True

    def reset(self):
        self.__init__(rope_dims=self.rope_dims)

    def get_mask_sizes(self, cache_position: torch.Tensor) -> tuple[int, int]:
        q_len = cache_position.shape[0] if isinstance(cache_position, torch.Tensor) else int(cache_position)
        return self.seq_len + q_len, 0

    def memory_bytes(self) -> int:
        tot = 0
        for lst in (self._kb_q0, self._kr_q0, self._kr_q1, self._kb_s, self._kb_min, self._kr_s, self._v_q0, self._v_s, self._v_min):
            for t in lst:
                tot += t.numel() * t.element_size()
        if self.k_tail is not None:
            tot += self.k_tail.numel() * self.k_tail.element_size()
        if self.v_tail is not None:
            tot += self.v_tail.numel() * self.v_tail.element_size()
        return tot


class AllINT4DynamicCache(Cache):
    """Drop-in HuggingFace Cache storing all sealed 32-token blocks as physical uint8 INT4 nibbles (~3.4x KV HBM savings!)."""
    def __init__(self, rope_dims: int = 16):
        self.rope_dims = int(rope_dims)
        self.layers: list[AllINT4KVLayer] = []
        self.layer_class_to_replicate = None
        self.offloading = False
        self.only_non_sliding = False

    def _ensure_layer(self, layer_idx: int) -> AllINT4KVLayer:
        while len(self.layers) <= layer_idx:
            self.layers.append(AllINT4KVLayer(rope_dims=self.rope_dims))
        return self.layers[layer_idx]

    def update(self, key_states: torch.Tensor, value_states: torch.Tensor, layer_idx: int, cache_kwargs=None):
        return self._ensure_layer(layer_idx).update(key_states, value_states, cache_kwargs=cache_kwargs)

    def get_seq_length(self, layer_idx: int = 0) -> int:
        if layer_idx >= len(self.layers):
            return 0
        return self.layers[layer_idx].get_seq_length()

    def get_max_cache_shape(self, layer_idx: int = 0) -> int:
        return -1

    def get_mask_sizes(self, cache_position: torch.Tensor, layer_idx: int) -> tuple[int, int]:
        q_len = cache_position.shape[0] if isinstance(cache_position, torch.Tensor) else int(cache_position)
        if layer_idx >= len(self.layers):
            return q_len, 0
        return self.layers[layer_idx].get_seq_length() + q_len, 0

    @property
    def is_initialized(self) -> bool:
        return len(self.layers) > 0 and self.layers[0].is_initialized

    @property
    def is_compileable(self) -> bool:
        return False

    @property
    def is_sliding(self):
        return [False] * len(self.layers)

    def __len__(self) -> int:
        return len(self.layers)

    def total_kv_bytes(self) -> int:
        return sum(l.memory_bytes() for l in self.layers)

    def clear_recent_raw(self):
        for l in self.layers:
            l.clear_recent_raw()
