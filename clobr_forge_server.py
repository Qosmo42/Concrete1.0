#!/usr/bin/env python3
"""ClobrLM Forge Server (:8099) — Standalone Open-Source Fused Bitplane .clbw v4 Metal Runner, Ground-Up Latent-KV Sparse MoE & Mid-Thought <clir> Lab."""
from __future__ import annotations
import argparse, asyncio, threading
from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, StreamingResponse
import uvicorn
from clobr.clir import ClobrVM
from clobr.rsi_forge import ClobrForgeState
from clobr.clobrshield import ClobrShieldNode, ClobrZeroAccessVault
from clobr.confidential_chat_ui import CONFIDENTIAL_CHAT_HTML

FORGE_HTML = r"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>ClobrLM Forge v1.2.0 · Fused Bitplane .clbw v4 Metal Runner &amp; Ground-Up Latent-KV Sparse MoE</title>
  <style>
    :root {
      --bg: #0b0d12; --card: #131720; --in: #0e1118; --fg: #e7ecf3; --mut: #828d9f;
      --cyan: #38bdf8; --grn: #34d399; --amb: #f59e0b; --bdr: rgba(255,255,255,0.08);
    }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--bg); color: var(--fg); font-family: -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif; font-size: 13px; }
    .tnum, code, td, th { font-variant-numeric: tabular-nums lining-nums; }
    header { height: 48px; padding: 0 20px; border-bottom: 1px solid var(--bdr); display: flex; align-items: center; justify-content: space-between; background: #10131b; }
    .shell { max-width: 1220px; margin: 0 auto; padding: 18px 20px 48px; }
    .grid4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 11px; margin-bottom: 14px; }
    @media (max-width: 820px) { .grid4 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .card { background: var(--card); border: 1px solid var(--bdr); border-radius: 10px; padding: 13px 15px; margin-bottom: 14px; }
    .kicker { font-size: 10px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--mut); }
    .big { font-size: 21px; font-weight: 720; margin: 4px 0 2px; }
    .sub { font-size: 11.3px; color: var(--mut); }
    .btn { height: 32px; padding: 0 12px; border-radius: 7px; border: 1px solid var(--bdr); background: #1c2230; color: var(--fg); font-weight: 650; font-size: 12px; cursor: pointer; }
    .btn.pri { background: var(--cyan); color: #061019; border-color: transparent; }
    .inp { height: 32px; padding: 0 10px; border-radius: 7px; border: 1px solid var(--bdr); background: var(--in); color: var(--fg); font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; flex: 1; }
    select.inp { flex: 0 0 auto; width: 150px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { text-align: left; padding: 7px 9px; border-bottom: 1px solid var(--bdr); }
    th { color: var(--mut); font-size: 10.3px; text-transform: uppercase; }
    .outbox { margin-top: 9px; padding: 10px 12px; border-radius: 8px; background: var(--in); border: 1px solid var(--bdr); font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; white-space: pre-wrap; line-height: 1.5; }
  </style>
</head>
<body>
  <header>
    <div style="display:flex;align-items:center;gap:9px;font-weight:700">
      <span style="width:8px;height:8px;border-radius:99px;background:var(--grn);box-shadow:0 0 9px var(--grn)"></span>
      <span>CLOBRLM FORGE v1.2.0</span>
      <span style="color:var(--mut);font-weight:500;font-size:11.5px">Fused Bitplane-to-E8/RoPE Metal + Ground-Up Latent-KV Sparse MoE + Mid-Thought &lt;clir&gt;</span>
    </div>
    <div style="display:flex;gap:8px">
      <a class="btn" style="display:inline-flex;align-items:center;text-decoration:none;border-color:rgba(34,197,94,0.45);color:#34d399" href="/chat">ClobrShield E2EE Chat</a>
      <button class="btn" onclick="pretrainNative()">Pretrain Native ClobrLM</button>
      <button class="btn" onclick="foldSft()">Distill &amp; Fold SFT Corpus</button>
      <button class="btn pri" onclick="stepRsi()">+ Run ClobrSeal RSI Generation</button>
    </div>
  </header>
  <main class="shell">
    <div class="grid4">
      <div class="card"><div class="kicker">Compression &amp; Bitrate</div><div class="big tnum" id="k-bits">--</div><div class="sub" id="k-comp">vs FP16</div></div>
      <div class="card"><div class="kicker">Full Causal LLM NVMe Shards</div><div class="big tnum" id="k-llm">--</div><div class="sub" id="k-llm-sub">Bounded Layer LRU</div></div>
      <div class="card"><div class="kicker">Unclipped E8 Fidelity (SQNR)</div><div class="big tnum" id="k-sqnr">-- dB</div><div class="sub" id="k-src">Fused Bitplane SIMD32</div></div>
      <div class="card"><div class="kicker">NVMe LRU &amp; ClobrSeal Corpus</div><div class="big tnum" id="k-sft">--</div><div class="sub" id="k-nvme">Free NVMe</div></div>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
        <div class="kicker">Ground-Up Native ClobrLM v1.0 (.clbw v4 4.0x Latent-KV + Striped Sparse MoE + &lt;clir&gt; Gate)</div>
        <div class="sub" id="nat-meta">Bounded-UMA Scratch Pretrainer &amp; Live &lt;clir&gt; Splicer</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <input id="nat-in" class="inp" value="Q: dot([3,4,12],[6,8,24])? A: "/>
        <a class="btn" style="display:inline-flex;align-items:center;text-decoration:none;border-color:rgba(34,197,94,0.45);color:#34d399" href="/chat">ClobrShield E2EE Chat</a>
      <button class="btn" onclick="pretrainNative()">Pretrain &amp; Shard (.clbw v4)</button>
        <button class="btn pri" id="nat-btn" onclick="genNative()">Generate Native + &lt;clir&gt;</button>
      </div>
      <div id="nat-out" class="outbox" style="color:var(--fg)">Ready to pretrain or stream Ground-Up ClobrLM v1.0 (.clbw v4).</div>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
        <div class="kicker">Full Causal LLM NVMe Autoregressive Stream + Inline Mid-Thought &lt;clir&gt; Token Interceptor</div>
        <div class="sub" id="llm-meta">--</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <input id="llm-in" class="inp" value="Compute dot([3,4,12], [6,8,24]) and sqrt(144) + 25 using <clir> and give the final result."/>
        <select id="llm-lru" class="inp">
          <option value="4">LRU Window: 4 Layers</option>
          <option value="6" selected>LRU Window: 6 Layers</option>
          <option value="14">LRU Window: 14 Layers</option>
          <option value="28">LRU Window: 28L (Hot)</option>
        </select>
        <button class="btn pri" id="llm-btn" onclick="genCausalLlm()">Stream NVMe + &lt;clir&gt;</button>
      </div>
      <div id="llm-out" class="outbox" style="color:var(--fg)">Ready for live .clbw v4 NVMe token generation.</div>
    </div>

    <div class="card">
      <div class="kicker" style="margin-bottom:7px">Interactive ClobrLang (CLIR) Deterministic Latent VM</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <input id="clir-in" class="inp" value="[3,4,12] ->a [1,2,2] ->b $a $b cos_sim dup 0.85 > ?assert !emit"/>
        <button class="btn" onclick="evalClir()">Execute CLIR</button>
      </div>
      <div id="clir-out" style="margin-top:8px;font-family:ui-monospace,monospace;font-size:11.6px;color:var(--grn)"></div>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <div><b>ClobrSeal Proof-Carrying RSI Ledger</b> <span class="sub" id="k-seal"></span></div>
      </div>
      <div style="overflow-x:auto">
        <table>
          <thead><tr><th>Gen</th><th>Gate</th><th>Rank</th><th>Gain</th><th>Train MSE</th><th>Holdout MSE</th><th>SQNR</th><th>Bits/W</th><th>Time</th><th>BLAKE2b Seal</th></tr></thead>
          <tbody id="rsi-tb"></tbody>
        </table>
      </div>
    </div>
  </main>
  <script>
    function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){return ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c];}); }
    async function refresh(){
      var r = await fetch("/api/status", {cache:"no-store"});
      var d = await r.json(), b = d.benchmark || {}, cl = d.causal_llm || {}, mf = cl.manifest || {}, ls = cl.lru_stats || {}, ng = d.native_clobrlm || {};
      document.getElementById("k-bits").textContent = (b.ultradense_bits_per_weight || b.effective_bits_per_weight) + " bits/w";
      document.getElementById("k-comp").textContent = (b.ultradense_compression_vs_fp16 || b.compression_vs_fp16) + "x vs FP16 (RSI: " + d.current_bits_per_w + " b/w)";
      if (mf.source_model_name) {
        document.getElementById("k-llm").textContent = mf.clbw_pages_total + " .clbw (" + mf.avg_bits_per_weight + " b/w)";
        document.getElementById("k-llm-sub").textContent = mf.source_model_name + " \u00b7 LRU " + ls.max_resident_layers + "/" + mf.num_hidden_layers + "L (" + ls.active_resident_ram_mib + " MiB)";
        document.getElementById("llm-meta").textContent = "NVMe Page-Ins: " + (ls.nvme_layer_loads||0) + " \u00b7 LRU Evictions: " + (ls.lru_evictions||0) + " \u00b7 Prefetch Hits: " + (ls.prefetch_hits||0) + " \u00b7 Merkle: " + String(mf.checkpoint_merkle_root||"").slice(0,12);
      }
      if (ng.clbw_pages) {
        document.getElementById("nat-meta").textContent = ng.clbw_pages + " .clbw pages \u00b7 bpb " + ng.bpb_before + " -> " + ng.bpb_after + " \u00b7 KV " + ng.kv_compression_factor + "x \u00b7 Peak UMA " + ng.peak_uma_mib + " MiB";
      }
      document.getElementById("k-sqnr").textContent = ((d.rsi_history && d.rsi_history[0]) ? d.rsi_history[0].sqnr_db : b.initial_sqnr_db) + " dB";
      document.getElementById("k-src").textContent = b.weight_source || "";
      document.getElementById("k-sft").textContent = (d.verified_sft_trajectories || 0) + " Sealed Proofs";
      document.getElementById("k-nvme").textContent = d.nvme_free_gib + " GiB NVMe free \u00b7 MoE sweep " + (b.lookahead_16_expert_sweep_ms||"--") + " ms";
      document.getElementById("k-seal").textContent = "Head Merkle: " + (d.head_merkle_seal||"").slice(0,16);
      document.getElementById("rsi-tb").innerHTML = (d.rsi_history||[]).map(function(x){
        var badge = x.accepted
          ? '<span style="color:#34d399;font-weight:700">PROMOTED &amp; FOLDED</span>'
          : '<span style="color:#828d9f">HOLDOUT REJECTED</span>';
        return '<tr><td>#'+x.gen+'</td><td>'+badge+'</td><td>r='+x.rank+'</td><td>'+x.lattice_gain+'</td><td>'+Number(x.train_mse).toExponential(3)+'</td><td>'+Number(x.holdout_mse).toExponential(3)+'</td><td><b>'+x.sqnr_db+' dB</b></td><td>'+x.bits_per_w+'</td><td>'+x.step_ms+' ms</td><td><code>'+esc((x.merkle_seal||"").slice(0,14))+'</code></td></tr>';
      }).join("");
    }
    async function pretrainNative(){
      var out = document.getElementById("nat-out");
      out.textContent = "Pretraining Ground-Up ClobrLM v1.0 under UMA budget & exporting 16 KiB .clbw v4 shards...";
      var r = await fetch("/api/clobrlm/pretrain", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({steps:75})});
      out.textContent = JSON.stringify(await r.json(), null, 2);
      await refresh();
    }
    async function genNative(){
      var out = document.getElementById("nat-out");
      var prompt = document.getElementById("nat-in").value;
      var r = await fetch("/api/clobrlm/generate", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({prompt:prompt})});
      var d = await r.json();
      out.textContent = (d.full_text || d.error) + "\n\n" + JSON.stringify(d, null, 2);
      await refresh();
    }
    async function stepRsi(){
      await fetch("/api/rsi/step", {method:"POST"});
      await refresh();
    }
    async function foldSft(){
      var r = await fetch("/api/rsi/sft-fold", {method:"POST"});
      var d = await r.json();
      if (d.sft) {
        document.getElementById("clir-out").textContent = "SFT Distilled & Folded: CE " + d.sft.train_ce_before + " -> " + d.sft.train_ce_after + " (Seal " + d.sft.sft_merkle_seal + ")";
      }
      await refresh();
    }
    async function genCausalLlm(){
      var btn = document.getElementById("llm-btn");
      var out = document.getElementById("llm-out");
      btn.disabled = true;
      out.textContent = "Streaming zero-unpack .clbw v4 bitplanes through bounded Layer LRU...";
      try {
        var r = await fetch("/api/llm/generate", {
          method: "POST",
          headers: {"Content-Type":"application/json"},
          body: JSON.stringify({
            prompt: document.getElementById("llm-in").value,
            max_resident_layers: parseInt(document.getElementById("llm-lru").value, 10) || 6,
            max_new_tokens: 64,
            temperature: 0.0
          })
        });
        var d = await r.json();
        if (d.ok) {
          var evs = (d.clir_interceptions || []).map(function(e){
            return "  \u21b3 Mid-Thought CLIR #" + e.index + ": <clir> " + e.clir + " </clir>" + e.injected_span + " (" + e.fuel + " VM steps \u00b7 seal " + e.seal + ")";
          }).join("\n");
          out.textContent = d.output_text + "\n\n[" + d.model + " \u00b7 " + d.generated_tokens + " tok @ " + d.tokens_per_sec + " tok/s \u00b7 NVMe Layer Page-Ins: " + d.nvme_layer_page_ins + " \u00b7 LRU Evictions: " + d.lru_layer_evictions + " \u00b7 Prefetch Hits: " + d.lookahead_prefetch_hits + " \u00b7 Minted SFT: " + d.sft_trajectories_minted + "]" + (evs ? ("\n" + evs) : "");
        } else {
          out.textContent = "Error: " + (d.error || "generation failed");
        }
      } catch (err) {
        out.textContent = "Request failed: " + err;
      } finally {
        btn.disabled = false;
        refresh();
      }
    }
    async function evalClir(){
      var code = document.getElementById("clir-in").value;
      var r = await fetch("/api/clir/eval", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({code:code})});
      var d = await r.json();
      document.getElementById("clir-out").textContent = d.ok
        ? ("\u22a8 Result: " + JSON.stringify(d.result) + "  (" + d.meta.tokens + " CLIR tokens \u00b7 " + d.meta.fuel + " deterministic VM steps)")
        : ("Error: " + d.error);
    }
    refresh();
    setInterval(function(){ if (!document.hidden) refresh(); }, 8000);
  </script>
</body>
</html>"""


def build_app(work_dir: Path, model_hint_dir: str = "", auto_rsi_sec: int = 45) -> FastAPI:
    state = ClobrForgeState(work_dir=work_dir, model_hint_dir=model_hint_dir)
    lock = threading.Lock()
    app = FastAPI(title="ClobrLM Open-Source Forge", version="1.2.0", docs_url=None, redoc_url=None)
    app.state.forge = state
    shield = ClobrShieldNode(key_dir=Path(work_dir) / 'clobrshield_keys')
    za_vault = ClobrZeroAccessVault(Path(work_dir) / 'clobrshield_zero_access.sqlite3')
    app.state.shield = shield
    app.state.zero_access = za_vault

    with lock:
        for _ in range(6):
            state.run_rsi_generation()

    if auto_rsi_sec > 0:
        @app.on_event("startup")
        async def _bg_rsi_loop():
            async def _worker():
                while True:
                    await asyncio.sleep(auto_rsi_sec)
                    if state.gen_counter < 60:
                        with lock:
                            state.run_rsi_generation()
            asyncio.create_task(_worker())

    @app.get("/", response_class=HTMLResponse)
    async def home():
        return HTMLResponse(FORGE_HTML)


    @app.get("/chat", response_class=HTMLResponse)
    async def confidential_chat_page():
        return HTMLResponse(CONFIDENTIAL_CHAT_HTML)

    @app.get("/v1/confidential/pubkey")
    async def confidential_pubkey():
        return JSONResponse(shield.public_bundle())

    @app.post("/v1/confidential/chat")
    async def confidential_chat_once(request: Request):
        import json as _json
        envelope = await request.json()
        try:
            pt_arena, sess = shield.unwrap_request(envelope)
        except ValueError as exc:
            return JSONResponse({"ok": False, "error": str(exc)}, status_code=400)
        try:
            body = _json.loads(pt_arena.read_bytes().decode("utf-8"))
            msgs = body.get("messages") or []
            prompt = ""
            for m in reversed(msgs):
                if isinstance(m, dict) and m.get("role") == "user":
                    prompt = str(m.get("content") or "")
                    break
            max_toks = max(1, min(int(body.get("max_tokens") or 96), 256))
            with lock:
                rep = state.run_nvme_causal_llm_generate(prompt=prompt.strip() or "Hello", max_new_tokens=max_toks)
            reply = rep.get("output_text") or ""
            sealed_frame = sess.encrypt_chunk({"delta": reply, "model": rep.get("model", "clobrlm-v1.2-nvme")}, final=True)
            return JSONResponse({"ok": True, "frame": sealed_frame})
        finally:
            pt_arena.wipe()
            sess.close()
            shield.record_arena_wipe(chunks_sent=1)

    @app.post("/v1/confidential/chat/stream")
    async def confidential_chat_stream(request: Request):
        import json as _json
        envelope = await request.json()
        try:
            pt_arena, sess = shield.unwrap_request(envelope)
        except ValueError as exc:
            return JSONResponse({"ok": False, "error": str(exc)}, status_code=400)

        def _event_gen():
            chunks_emitted = 0
            try:
                body = _json.loads(pt_arena.read_bytes().decode("utf-8"))
                msgs = body.get("messages") or []
                prompt = ""
                for m in reversed(msgs):
                    if isinstance(m, dict) and m.get("role") == "user":
                        prompt = str(m.get("content") or "")
                        break
                max_toks = max(1, min(int(body.get("max_tokens") or 96), 256))
                with lock:
                    rep = state.run_nvme_causal_llm_generate(prompt=prompt.strip() or "Hello", max_new_tokens=max_toks)
                # Wipe decrypted prompt RAM immediately before streaming response tokens!
                pt_arena.wipe()
                reply = rep.get("output_text") or ""
                words = reply.split(" ")
                for idx, w in enumerate(words):
                    is_last = idx == len(words) - 1
                    piece = w if is_last else (w + " ")
                    frame = sess.encrypt_chunk({"delta": piece}, final=is_last)
                    chunks_emitted += 1
                    yield f"data: {_json.dumps(frame)}\n\n"
                if chunks_emitted == 0:
                    frame = sess.encrypt_chunk({"delta": ""}, final=True)
                    chunks_emitted = 1
                    yield f"data: {_json.dumps(frame)}\n\n"
            finally:
                pt_arena.wipe()
                sess.close()
                shield.record_arena_wipe(chunks_sent=chunks_emitted)

        return StreamingResponse(_event_gen(), media_type="text/event-stream", headers={"Cache-Control": "no-store"})

    @app.get("/v1/confidential/history")
    async def confidential_history_list(vault_id: str = ""):
        return JSONResponse({"ok": True, "threads": za_vault.list_encrypted_threads(vault_id)})

    @app.post("/v1/confidential/history")
    async def confidential_history_put(request: Request):
        body = await request.json()
        try:
            return JSONResponse(za_vault.put_encrypted_thread(body))
        except ValueError as exc:
            return JSONResponse({"ok": False, "error": str(exc)}, status_code=400)

    @app.get("/health")
    async def health():
        return JSONResponse({
            "ok": True,
            "service": "clobr-forge",
            "project": "ClobrLM",
            "version": "1.2.0",
            "model": "clobrlm-v1.0-nvme",
        })

    @app.get("/v1/models")
    async def openai_models():
        return JSONResponse({
            "object": "list",
            "data": [
                {"id": "clobrlm-v1.1-2t-cartridge", "object": "model", "owned_by": "clobr"},
                {"id": "clobrlm-v1.0-nvme", "object": "model", "owned_by": "clobr"},
                {"id": "clobrlm-v1.0-native", "object": "model", "owned_by": "clobrlm-local"},
                {"id": "clobr-v0.8-nvme", "object": "model", "owned_by": "clobr-local"},
            ],
        })

    @app.post("/v1/chat/completions")
    async def openai_chat_completions(request: Request):
        import time as _time, uuid as _uuid
        body = await request.json()
        msgs = body.get("messages") or []
        prompt = ""
        for m in reversed(msgs):
            if isinstance(m, dict) and m.get("role") == "user":
                c = m.get("content")
                prompt = c if isinstance(c, str) else str(c or "")
                break
        if not prompt and msgs:
            prompt = str(msgs[-1].get("content") or "")
        prompt = prompt.strip()
        if not prompt:
            return JSONResponse({"error": {"message": "Empty prompt", "type": "invalid_request_error"}}, status_code=400)
        req_model = str(body.get("model") or "clobrlm-v1.0-nvme")
        max_tokens = max(1, min(int(body.get("max_tokens") or 128), 256))
        temperature = float(body.get("temperature") or 0.0)
        with lock:
            if req_model == "clobrlm-v1.0-native":
                rep = state.run_native_clobrlm_generate(prompt=prompt, max_new_bytes=max_tokens)
            else:
                rep = state.run_nvme_causal_llm_generate(
                    prompt=prompt,
                    max_new_tokens=max_tokens,
                    temperature=temperature,
                    max_resident_layers=max(1, min(int(body.get("max_resident_layers") or 64), 64)),
                )
        text = rep.get("output_text") or rep.get("error") or ""
        return JSONResponse({
            "id": f"chatcmpl-{_uuid.uuid4().hex[:12]}",
            "object": "chat.completion",
            "created": int(_time.time()),
            "model": req_model,
            "choices": [{
                "index": 0,
                "message": {"role": "assistant", "content": text},
                "finish_reason": "stop",
            }],
            "usage": {
                "prompt_tokens": len(prompt.split()),
                "completion_tokens": int(rep.get("generated_tokens") or len(text.split())),
                "total_tokens": len(prompt.split()) + int(rep.get("generated_tokens") or len(text.split())),
            },
        })

    @app.get("/api/status")
    async def api_status():
        return JSONResponse(state.status_snapshot())

    @app.get("/api/llm/status")
    async def api_llm_status():
        return JSONResponse({"ok": True, **state.causal_llm_status()})

    @app.post("/api/llm/generate")
    async def api_llm_generate(request: Request):
        body = await request.json()
        prompt = str(body.get("prompt") or "").strip()
        if not prompt:
            return JSONResponse({"ok": False, "error": "Empty prompt"}, status_code=400)
        with lock:
            rep = state.run_nvme_causal_llm_generate(
                prompt=prompt,
                max_new_tokens=max(1, min(int(body.get("max_new_tokens") or 64), 256)),
                temperature=float(body.get("temperature") or 0.0),
                max_resident_layers=max(1, min(int(body.get("max_resident_layers") or 6), 64)),
                enable_clir_interceptor=bool(body.get("enable_clir", True)),
                enable_clir_system=bool(body.get("enable_clir_system", True)),
                assistant_prefix=str(body.get("assistant_prefix") or ""),
            )
        return JSONResponse(rep)

    @app.post("/api/clobrlm/pretrain")
    async def api_clobrlm_pretrain(request: Request):
        body = await request.json()
        steps = max(1, min(int(body.get("steps") or 75), 250))
        max_uma = float(body.get("max_uma_mib") or 1024.0)
        with lock:
            rep = state.run_native_clobrlm_pretrain(steps=steps, max_uma_mib=max_uma)
        return JSONResponse(rep)

    @app.post("/api/clobrlm/generate")
    async def api_clobrlm_generate(request: Request):
        body = await request.json()
        prompt = str(body.get("prompt") or "Q: dot([3,4,12],[6,8,24])? A: ")
        max_new = max(1, min(int(body.get("max_new_bytes") or 96), 256))
        with lock:
            rep = state.run_native_clobrlm_generate(prompt=prompt, max_new_bytes=max_new)
        return JSONResponse(rep)

    @app.post("/api/v11/architect-bench")
    async def api_v11_architect_bench():
        with lock:
            return JSONResponse(state.run_v11_2t_architecture_bench())

    @app.post("/api/rsi/sft-fold")
    async def api_sft_fold():
        with lock:
            return JSONResponse({"ok": True, "sft": state.run_sft_fold()})

    @app.post("/api/rsi/step")
    async def api_rsi_step():
        with lock:
            rep = state.run_rsi_generation()
        return JSONResponse({"ok": True, "generation": rep})

    @app.post("/api/chat/clir")
    async def api_chat_clir(request: Request):
        body = await request.json()
        return JSONResponse(state.run_clir_assisted_llm_query(str(body.get("prompt") or "")))

    @app.post("/api/clir/eval")
    async def api_clir_eval(request: Request):
        body = await request.json()
        vm = ClobrVM()
        try:
            res, meta = vm.eval(str(body.get("code") or ""))
            return JSONResponse({"ok": True, "result": res, "meta": meta})
        except Exception as exc:
            return JSONResponse({"ok": False, "error": str(exc)})

    return app


def main() -> None:
    import os as _os
    _default_wd = _os.environ.get("CLOBR_FORGE_WORKDIR") or (
        "/opt/clobr/runtime" if _os.access("/opt/clobr", _os.W_OK) else str(Path(__file__).resolve().parent / "runtime")
    )
    ap = argparse.ArgumentParser(description="ClobrLM Forge Server v1.2.0")
    ap.add_argument("--host", default=_os.environ.get("CLOBR_FORGE_HOST", "0.0.0.0"))
    ap.add_argument("--port", type=int, default=int(_os.environ.get("CLOBR_FORGE_PORT", "8099")))
    ap.add_argument("--workdir", default=_default_wd)
    ap.add_argument("--model-hint-dir", default="")
    ap.add_argument("--auto-rsi-sec", type=int, default=45)
    ap.add_argument("--bench-only", action="store_true")
    args = ap.parse_args()

    if args.bench_only:
        st = ClobrForgeState(Path(args.workdir), model_hint_dir=args.model_hint_dir)
        for _ in range(5):
            st.run_rsi_generation()
        st.run_native_clobrlm_pretrain(steps=75)
        import json as _j
        print(_j.dumps(st.status_snapshot(), indent=2))
        return

    app = build_app(Path(args.workdir), model_hint_dir=args.model_hint_dir, auto_rsi_sec=args.auto_rsi_sec)
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
