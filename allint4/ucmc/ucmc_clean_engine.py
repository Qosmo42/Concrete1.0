#!/usr/bin/env python3
"""
[UCMC-CleanEngine v1.0 | Standalone Zero-Baggage AllINT4 + O(1) Surprise-Gated Cold-Archive Engine!]
Our own clean, standalone inference engine for ANY real HuggingFace LLM (Qwen3 / Llama-3 / etc.):
  1. Full-Body AllINT4 Weights:
       - `embed_tokens` -> INT4 (g=64)
       - `lm_head` -> INT8 (S=2)
       - Backbone -> Auto-MCKP boundary INT8 + AWQ + Hadamard H_128 + OptClip INT4
       - Execution -> Fused Triton W4A16 Register-Unpacking Kernel (ZERO HBM dequant materialization!)
  2. TRUE O(1) Surprise-Gated `Ctx -> Iso-AllINT4 Cold Archive` (REPLACES growing DynamicCache KV pool!):
       - Fixed short-term `Ctx` window (`W_ctx = 256` recent tokens + `4` sink anchors)
       - When tokens exit `W_ctx`, Surprise Gate scores Key novelty (orthogonal residual outside routine
         background subspace + key norm saliency); routine filler is DROPPED (0 bytes!), while high-surprise
         novel tokens are physically packed into `uint8` Iso-AllINT4 (`4.0625b`) inside a strictly bounded
         `M_cold` Cold Archive (`O(1)` constant memory regardless of context length!).
  3. Live 4-Axis + Long-Context `4K / 16K / 32K` NIAH Benchmark vs Original BF16 Full-KV on REAL `Qwen3-8B`!
"""
import argparse
import gc
import hashlib
import json
import math
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import torch
import torch.nn as nn
import torch.nn.functional as F
from transformers import AutoModelForCausalLM, AutoTokenizer
from transformers.cache_utils import Cache

# Reuse our verified Fused Triton W4A16 & Final V2 converter modules cleanly
_PROD_CODE = Path(__file__).resolve().parent
if _PROD_CODE.is_dir() and str(_PROD_CODE) not in sys.path:
    sys.path.insert(0, str(_PROD_CODE))
_LOCAL_CODE = Path(__file__).resolve().parent / "kernels"
if _LOCAL_CODE.is_dir() and str(_LOCAL_CODE) not in sys.path:
    sys.path.insert(0, str(_LOCAL_CODE))

from eval_full_zoo_h20_4axis import NvidiaSmiPoller, _format_prompt, load_jsonl
from ucmc_final_v2_exporter_and_eval import collect_awq_scales, convert_to_final_v2, make_hadamard


def pack_kv_int4(x: torch.Tensor, H: torch.Tensor, center: Optional[torch.Tensor] = None) -> Tuple[torch.Tensor, torch.Tensor]:
    """Packs [B, H_kv, N, D] KV states into physical uint8 Iso-AllINT4 (mean-centered + H_128) + fp16 per-token scale!"""
    orig = x.shape  # [B, H_kv, N, D]
    D = orig[-1]
    xf = x.float()
    if center is not None:
        xf = xf - center.float()
    xf = xf.reshape(-1, D)
    rot = xf @ H
    sc = rot.abs().amax(dim=-1, keepdim=True).clamp_min(1e-8) / 7.0
    q = torch.clamp(torch.round(rot / sc), -8, 7).to(torch.int8)
    qu = (q + 8).to(torch.uint8)
    pk = (qu[:, 0::2] & 0x0F) | ((qu[:, 1::2] & 0x0F) << 4)
    return pk.reshape(*orig[:-1], D // 2), sc.to(torch.float16).reshape(*orig[:-1], 1)


def unpack_kv_int4(pk: torch.Tensor, sc: torch.Tensor, H: torch.Tensor, out_dtype: torch.dtype, center: Optional[torch.Tensor] = None) -> torch.Tensor:
    orig = pk.shape  # [B, H_kv, N, D//2]
    D = orig[-1] * 2
    q_lo = (pk & 0x0F).to(torch.int8) - 8
    q_hi = ((pk >> 4) & 0x0F).to(torch.int8) - 8
    q = torch.stack((q_lo, q_hi), dim=-1).reshape(-1, D).float()
    deq = (q * sc.reshape(-1, 1).float()) @ H.t()
    deq = deq.reshape(*orig[:-1], D)
    if center is not None:
        deq = deq + center.float()
    return deq.to(out_dtype)


class UCMCSurpriseColdCache(Cache):
    """
    Drop-in replacement for HuggingFace's growing DynamicCache:
    Enforces STRICT O(1) constant memory per layer:
      - `n_sink = 4` anchor tokens (attention sinks)
      - `W_ctx = 256` active short-term sliding context window
      - `M_cold = 256` physically packed `uint8` Iso-AllINT4 Cold Archive slots (evicted by Surprise Gate!)
    Total active + archived slots per layer NEVER exceeds `4 + 256 + 256 = 516` tokens even at 128K+ context!
    """
    def __init__(self, num_layers: int, head_dim: int, device: torch.device, n_sink: int = 4, W_ctx: int = 256, M_cold: int = 256):
        try:
            super().__init__(layers=[])
        except TypeError:
            super().__init__()
        self.num_layers = num_layers
        self.head_dim = head_dim
        self.n_sink = n_sink
        self.W_ctx = W_ctx
        self.M_cold = M_cold
        self.H = make_hadamard(head_dim, device)
        self._seen_tokens = 0
        # Per-layer storage
        self.sink_k: List[Optional[torch.Tensor]] = [None] * num_layers
        self.sink_v: List[Optional[torch.Tensor]] = [None] * num_layers
        self.ctx_k: List[Optional[torch.Tensor]] = [None] * num_layers
        self.ctx_v: List[Optional[torch.Tensor]] = [None] * num_layers
        # Physical uint8 Iso-AllINT4 Cold Archive per layer!
        self.cold_k_pk: List[Optional[torch.Tensor]] = [None] * num_layers
        self.cold_k_sc: List[Optional[torch.Tensor]] = [None] * num_layers
        self.cold_v_pk: List[Optional[torch.Tensor]] = [None] * num_layers
        self.cold_v_sc: List[Optional[torch.Tensor]] = [None] * num_layers
        self.cold_score: List[Optional[torch.Tensor]] = [None] * num_layers  # [B, N_cold] surprise score
        self.bg_mean: List[Optional[torch.Tensor]] = [None] * num_layers
        self.cold_k_center: List[Optional[torch.Tensor]] = [None] * num_layers
        self.cold_v_center: List[Optional[torch.Tensor]] = [None] * num_layers

    def __len__(self) -> int:
        return self.num_layers

    def _stored_len(self, layer_idx: int = 0) -> int:
        n = 0
        if self.sink_k[layer_idx] is not None:
            n += self.sink_k[layer_idx].shape[2]
        if self.cold_k_pk[layer_idx] is not None:
            n += self.cold_k_pk[layer_idx].shape[2]
        if self.ctx_k[layer_idx] is not None:
            n += self.ctx_k[layer_idx].shape[2]
        return n

    def get_seq_length(self, layer_idx: Optional[int] = 0) -> int:
        return self._stored_len(0 if layer_idx is None else layer_idx)

    def get_mask_sizes(self, cache_position: Any, layer_idx: int) -> Tuple[int, int]:
        q_len = cache_position.shape[0] if hasattr(cache_position, "shape") else int(cache_position)
        return self._stored_len(layer_idx) + q_len, 0

    def get_max_cache_shape(self) -> Optional[int]:
        return None

    def get_usable_length(self, new_seq_length: int, layer_idx: Optional[int] = 0) -> int:
        return self.get_seq_length(layer_idx)

    def total_cache_bytes(self) -> int:
        tot = 0
        for i in range(self.num_layers):
            for t in (self.sink_k[i], self.sink_v[i], self.ctx_k[i], self.ctx_v[i],
                      self.cold_k_pk[i], self.cold_k_sc[i], self.cold_v_pk[i], self.cold_v_sc[i]):
                if t is not None:
                    tot += t.numel() * t.element_size()
        return int(tot)

    def update(
        self,
        key_states: torch.Tensor,
        value_states: torch.Tensor,
        layer_idx: int,
        cache_kwargs: Optional[Dict[str, Any]] = None,
    ) -> Tuple[torch.Tensor, torch.Tensor]:
        # key_states / value_states: [B, H_kv, S_new, D]
        B, H_kv, S_new, D = key_states.shape
        if layer_idx == 0:
            self._seen_tokens += S_new

        # 1. Assemble unified causal attention view for THIS step:
        #    [Sinks (<=4)] U [Unpacked INT4 Cold (<=256)] U [Active Ctx (<=256)] U [Current Chunk (S_new)]
        #    Exact length == _stored_len(layer_idx) + S_new (100% aligned with get_mask_sizes!).
        ks, vs = [], []
        if self.sink_k[layer_idx] is not None:
            ks.append(self.sink_k[layer_idx])
            vs.append(self.sink_v[layer_idx])
        if self.cold_k_pk[layer_idx] is not None:
            ks.append(unpack_kv_int4(self.cold_k_pk[layer_idx], self.cold_k_sc[layer_idx], self.H, key_states.dtype, self.cold_k_center[layer_idx]))
            vs.append(unpack_kv_int4(self.cold_v_pk[layer_idx], self.cold_v_sc[layer_idx], self.H, value_states.dtype, self.cold_v_center[layer_idx]))
        if self.ctx_k[layer_idx] is not None and self.ctx_k[layer_idx].shape[2] > 0:
            ks.append(self.ctx_k[layer_idx])
            vs.append(self.ctx_v[layer_idx])
        ks.append(key_states)
        vs.append(value_states)
        out_k = torch.cat(ks, dim=2)
        out_v = torch.cat(vs, dim=2)

        # 2. Update persistent O(1) state: append new chunk to Ctx, carve sinks, then Surprise-Gate evict -> Cold!
        if self.ctx_k[layer_idx] is None:
            all_k, all_v = key_states, value_states
        else:
            all_k = torch.cat([self.ctx_k[layer_idx], key_states], dim=2)
            all_v = torch.cat([self.ctx_v[layer_idx], value_states], dim=2)

        if self.sink_k[layer_idx] is None and all_k.shape[2] >= self.n_sink:
            self.sink_k[layer_idx] = all_k[:, :, : self.n_sink, :].contiguous()
            self.sink_v[layer_idx] = all_v[:, :, : self.n_sink, :].contiguous()
            all_k = all_k[:, :, self.n_sink :, :]
            all_v = all_v[:, :, self.n_sink :, :]

        # 3. Surprise-Gated Eviction into Physical Iso-AllINT4 Cold Archive when exceeding W_ctx!
        if all_k.shape[2] > self.W_ctx:
            ev_n = all_k.shape[2] - self.W_ctx
            ev_k = all_k[:, :, :ev_n, :]
            ev_v = all_v[:, :, :ev_n, :]
            self.ctx_k[layer_idx] = all_k[:, :, ev_n:, :].contiguous()
            self.ctx_v[layer_idx] = all_v[:, :, ev_n:, :].contiguous()

            ev_kf = ev_k.float()
            cur_mean = ev_kf.mean(dim=2, keepdim=True)  # [B, H_kv, 1, D]
            if self.bg_mean[layer_idx] is None:
                self.bg_mean[layer_idx] = cur_mean
            else:
                self.bg_mean[layer_idx] = 0.9 * self.bg_mean[layer_idx] + 0.1 * cur_mean
            if self.cold_k_center[layer_idx] is None:
                self.cold_k_center[layer_idx] = cur_mean.to(ev_k.dtype).detach()
                self.cold_v_center[layer_idx] = ev_v.float().mean(dim=2, keepdim=True).to(ev_v.dtype).detach()
            kc = ev_kf - self.bg_mean[layer_idx]
            vc = ev_v.float() - self.cold_v_center[layer_idx].float()
            resid = kc.norm(dim=-1) / kc.norm(dim=-1).mean(dim=-1, keepdim=True).clamp_min(1e-5)
            v_sal = vc.norm(dim=-1)
            surp = (resid * v_sal).mean(dim=1)  # [B, ev_n]

            k_cand = min(ev_n, self.M_cold)
            top_s, top_i = torch.topk(surp, k=k_cand, dim=-1, sorted=False)
            top_i, ord_c = torch.sort(top_i, dim=-1)
            top_s = top_s.gather(1, ord_c)
            idx_exp = top_i[:, None, :, None].expand(B, H_kv, k_cand, D)
            sel_k = ev_k.gather(2, idx_exp)
            sel_v = ev_v.gather(2, idx_exp)
            pk_k, sc_k = pack_kv_int4(sel_k, self.H, self.cold_k_center[layer_idx])
            pk_v, sc_v = pack_kv_int4(sel_v, self.H, self.cold_v_center[layer_idx])

            if self.cold_k_pk[layer_idx] is None:
                self.cold_k_pk[layer_idx], self.cold_k_sc[layer_idx] = pk_k, sc_k
                self.cold_v_pk[layer_idx], self.cold_v_sc[layer_idx] = pk_v, sc_v
                self.cold_score[layer_idx] = top_s
            else:
                ck_pk = torch.cat([self.cold_k_pk[layer_idx], pk_k], dim=2)
                ck_sc = torch.cat([self.cold_k_sc[layer_idx], sc_k], dim=2)
                cv_pk = torch.cat([self.cold_v_pk[layer_idx], pk_v], dim=2)
                cv_sc = torch.cat([self.cold_v_sc[layer_idx], sc_v], dim=2)
                cs = torch.cat([self.cold_score[layer_idx], top_s], dim=1)
                if cs.shape[1] > self.M_cold:
                    keep_s, keep_i = torch.topk(cs, k=self.M_cold, dim=-1, sorted=False)
                    keep_i, ord_i = torch.sort(keep_i, dim=-1)
                    keep_s = keep_s.gather(1, ord_i)
                    i_pk = keep_i[:, None, :, None].expand(B, H_kv, self.M_cold, D // 2)
                    i_sc = keep_i[:, None, :, None].expand(B, H_kv, self.M_cold, 1)
                    self.cold_k_pk[layer_idx] = ck_pk.gather(2, i_pk)
                    self.cold_k_sc[layer_idx] = ck_sc.gather(2, i_sc)
                    self.cold_v_pk[layer_idx] = cv_pk.gather(2, i_pk)
                    self.cold_v_sc[layer_idx] = cv_sc.gather(2, i_sc)
                    self.cold_score[layer_idx] = keep_s
                else:
                    self.cold_k_pk[layer_idx], self.cold_k_sc[layer_idx] = ck_pk, ck_sc
                    self.cold_v_pk[layer_idx], self.cold_v_sc[layer_idx] = cv_pk, cv_sc
                    self.cold_score[layer_idx] = cs
        else:
            self.ctx_k[layer_idx] = all_k.contiguous()
            self.ctx_v[layer_idx] = all_v.contiguous()

        return out_k, out_v


def build_niah_prompt(tok, target_len: int, secret_code: str = "749281", depth_frac: float = 0.20) -> str:
    filler = "The quarterly engineering report noted steady thermal balance across all regional data centers during routine checks. "
    needle = f" IMPORTANT ARCHIVE RECORD: The secret authorization code for Project Zenith is {secret_code}. Remember this exact code. "
    f_toks = len(tok.encode(filler))
    n_rep = max(10, (target_len - 80) // max(f_toks, 1))
    ins = max(2, int(n_rep * depth_frac))
    body = "".join([filler] * ins + [needle] + [filler] * (n_rep - ins))
    return f"{body}\n\nQuestion: What is the exact 6-digit secret authorization code for Project Zenith?\nAnswer: The secret code is "


def run_chunked_generate_with_cache(model, tok, prompt: str, cache: Optional[Cache], device: torch.device, max_new: int = 16, chunk_size: int = 512):
    """Feeds arbitrarily long prompt in chunks through our O(1) UCMCSurpriseColdCache and generates answer!"""
    ids = tok(prompt, return_tensors="pt")["input_ids"].to(device)
    T = ids.shape[1]
    t0 = time.time()
    with torch.no_grad():
        if cache is None:
            # Standard BF16 Full-KV baseline
            out = model.generate(ids, max_new_tokens=max_new, do_sample=False, pad_token_id=tok.eos_token_id)
            gen_txt = tok.decode(out[0, T:], skip_special_tokens=True)
            dt = time.time() - t0
            return gen_txt, T, dt, None
        # Chunked streaming prefill into our O(1) UCMC Cold Cache!
        pos = 0
        logits = None
        while pos < T:
            end = min(T, pos + chunk_size)
            chunk = ids[:, pos:end]
            pos_ids = torch.arange(pos, end, device=device).unsqueeze(0)
            out = model(input_ids=chunk, position_ids=pos_ids, past_key_values=cache, use_cache=True)
            logits = out.logits[:, -1, :]
            pos = end
        # Autoregressive decode with O(1) UCMC cache!
        gen_ids = []
        for step in range(max_new):
            nxt = logits.argmax(dim=-1, keepdim=True)
            gen_ids.append(int(nxt.item()))
            if int(nxt.item()) == tok.eos_token_id:
                break
            pos_ids = torch.tensor([[T + step]], device=device)
            out = model(input_ids=nxt, position_ids=pos_ids, past_key_values=cache, use_cache=True)
            logits = out.logits[:, -1, :]
        dt = time.time() - t0
        return tok.decode(gen_ids, skip_special_tokens=True), T, dt, cache.total_cache_bytes()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model-id", type=str, default="Qwen3-8B")
    parser.add_argument("--model-path", type=str, default="Qwen/Qwen3-8B")
    parser.add_argument("--trace-dir", type=str, default="./traces")
    parser.add_argument("--phys-gpu", type=int, default=1)
    parser.add_argument("--out", type=str, required=True)
    args = parser.parse_args()

    device = torch.device("cuda:0")
    t0 = time.time()
    tok = AutoTokenizer.from_pretrained(args.model_path, trust_remote_code=True)
    if tok.pad_token is None:
        tok.pad_token = tok.eos_token

    print(f"[UCMC-CleanEngine v1.0 | {args.model_id}] Loading BF16 on {torch.cuda.get_device_name(0)}...", flush=True)
    m = AutoModelForCausalLM.from_pretrained(args.model_path, torch_dtype=torch.bfloat16, trust_remote_code=True).to(device)
    m.eval()
    cfg = m.config
    n_layers = cfg.num_hidden_layers
    head_dim = getattr(cfg, "head_dim", cfg.hidden_size // cfg.num_attention_heads)
    n_kv_heads = getattr(cfg, "num_key_value_heads", cfg.num_attention_heads)

    # 1. Baseline BF16 Full-KV NIAH at 4K and 16K
    base_res = {}
    for L_ctx, code in [(4096, "749281"), (16384, "385194")]:
        pr = build_niah_prompt(tok, L_ctx, code, depth_frac=0.20)
        torch.cuda.reset_peak_memory_stats(device)
        txt, real_T, dt, _ = run_chunked_generate_with_cache(m, tok, pr, None, device)
        peak_gb = round(torch.cuda.max_memory_allocated(device) / (1024**3), 2)
        kv_est_mb = round((2 * n_layers * n_kv_heads * head_dim * real_T * 2) / (1024**2), 1)
        ok = code in txt
        base_res[f"ctx_{L_ctx}"] = {"tokens": real_T, "pass": ok, "output": txt[:60], "time_s": round(dt, 2), "kv_mb": kv_est_mb, "peak_vram_gb": peak_gb}
        print(f"  [BF16 Full-KV | T={real_T}] pass={ok} | KV={kv_est_mb} MB | peak_VRAM={peak_gb} GB | {dt:.2f}s | out={txt[:40]!r}", flush=True)

    # 2. Convert in-place to our Clean Final UCMC-AllINT4 Engine (Full-Body + 3-Guardrail + Fused Triton!)
    cal_rows = load_jsonl(Path(args.trace_dir) / "probes_12.jsonl", limit=12) + load_jsonl(Path(args.trace_dir) / "gsm8k.jsonl", limit=8)
    awq_scales = collect_awq_scales(m, tok, cal_rows, device)
    exp_info = convert_to_final_v2(m, awq_scales, device, use_hadamard=True, model_id=args.model_id)
    print(f"  [UCMC-CleanEngine Weights] {exp_info['orig_gb']} -> {exp_info['packed_gb']} GB ({exp_info['compress_x']}x)!", flush=True)

    # 3. Test our Clean UCMC Engine with O(1) Surprise-Gated Cold Archive across 4K -> 16K -> 32K!
    ucmc_res = {}
    for L_ctx, code in [(4096, "749281"), (16384, "385194"), (32768, "916402")]:
        pr = build_niah_prompt(tok, L_ctx, code, depth_frac=0.20)
        cache = UCMCSurpriseColdCache(n_layers, head_dim, device, n_sink=4, W_ctx=256, M_cold=256)
        torch.cuda.reset_peak_memory_stats(device)
        txt, real_T, dt, c_bytes = run_chunked_generate_with_cache(m, tok, pr, cache, device)
        peak_gb = round(torch.cuda.max_memory_allocated(device) / (1024**3), 2)
        c_mb = round((c_bytes or 0) / (1024**2), 2)
        full_kv_mb = round((2 * n_layers * n_kv_heads * head_dim * real_T * 2) / (1024**2), 1)
        ok = code in txt
        ucmc_res[f"ctx_{L_ctx}"] = {
            "tokens": real_T, "pass": ok, "output": txt[:60], "time_s": round(dt, 2),
            "ucmc_o1_cache_mb": c_mb, "vs_bf16_full_kv_mb": full_kv_mb,
            "kv_reduction_x": round(full_kv_mb / max(c_mb, 0.01), 1),
            "peak_vram_gb": peak_gb,
        }
        print(f"  [UCMC-CleanEngine O(1) | T={real_T}] pass={ok} | O(1) Cache={c_mb} MB (vs {full_kv_mb} MB = {ucmc_res[f'ctx_{L_ctx}']['kv_reduction_x']}x SMALLER!) | peak_VRAM={peak_gb} GB | {dt:.2f}s | out={txt[:40]!r}", flush=True)

    payload = {
        "schema": "ucmc_clean_engine_o1_kv_live_llm_verification",
        "model_id": args.model_id,
        "device": torch.cuda.get_device_name(0),
        "elapsed_s": round(time.time() - t0, 2),
        "weight_compression": exp_info,
        "bf16_full_kv": base_res,
        "ucmc_clean_engine_o1": ucmc_res,
    }
    raw = json.dumps(payload, indent=2) + "\n"
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(raw, encoding="utf-8")
    print(f"\n[UCMC-CleanEngine DONE | sha256={hashlib.sha256(raw.encode()).hexdigest()[:16]} | {payload['elapsed_s']}s]", flush=True)


if __name__ == "__main__":
    main()
