"""Zero-Dependency Browser WebCrypto Confidential Chat UI (`/chat`) for ClobrLM v1.2.0 (Made by Clobr).

Implements Lumo-class confidential AI chat directly in the browser using native `window.crypto.subtle`:
  - Cryptographically verifies the `ClobrLM` worker's `ECDSA-P256` identity signature over its KEM public key
    and displays the verifiable `CLOBR-XXXX-XXXX-XXXX` safety fingerprint.
  - Generates a fresh ephemeral `P-256` ECDH keypair per message, derives separate `req_key`, `resp_key`,
    and 96-bit `resp_nonce_base` via `HKDF-SHA256`, and seals prompts with `AES-256-GCM` before network transit.
  - Authenticates and decrypts sequence-bound (`seq = 0..N`, `final = 0/1`) SSE token chunks locally.
  - Includes 1-click **Ghost Mode** (zero local or server persistence) and **Zero-Access Encrypted History**
    using client-only `PBKDF2-SHA256` (600,000 iterations) + `AES-256-GCM` ciphertext sync.
"""
from __future__ import annotations

CONFIDENTIAL_CHAT_HTML = r"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Clobr Chat · Confidential E2EE (ClobrShield v1.2)</title>
  <style>
    :root {
      --bg: #080b10; --side: #0e121b; --card: #131926; --in: #0c1018;
      --fg: #e8eef7; --mut: #8592a6; --cyan: #38bdf8; --grn: #22c55e;
      --purp: #a855f7; --amb: #f59e0b; --red: #ef4444; --bdr: rgba(255,255,255,0.08);
    }
    * { box-sizing: border-box; }
    body { margin: 0; height: 100vh; display: flex; flex-direction: column; background: var(--bg); color: var(--fg); font-family: -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif; font-size: 13.5px; overflow: hidden; }
    code, .tnum { font-family: ui-monospace, SFMono-Regular, monospace; font-variant-numeric: tabular-nums; }
    header { height: 50px; padding: 0 16px; border-bottom: 1px solid var(--bdr); background: #0c1018; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-shrink: 0; }
    .brand { display: flex; align-items: center; gap: 9px; font-weight: 730; }
    .shield-pill { height: 28px; padding: 0 11px; border-radius: 999px; border: 1px solid rgba(34,197,94,0.42); background: rgba(34,197,94,0.10); color: var(--grn); font-size: 11.3px; font-weight: 680; display: inline-flex; align-items: center; gap: 7px; }
    .ghost-btn { height: 28px; padding: 0 11px; border-radius: 999px; border: 1px solid var(--bdr); background: #161d2b; color: var(--mut); font-size: 11.5px; font-weight: 680; cursor: pointer; }
    .ghost-btn.on { border-color: rgba(168,85,247,0.55); background: rgba(168,85,247,0.16); color: #d8b4fe; }
    .btn { height: 30px; padding: 0 11px; border-radius: 7px; border: 1px solid var(--bdr); background: #182030; color: var(--fg); font-size: 12px; font-weight: 640; cursor: pointer; }
    .btn.pri { background: var(--cyan); color: #041019; border-color: transparent; font-weight: 720; }
    .layout { flex: 1; display: flex; min-height: 0; }
    aside { width: 252px; border-right: 1px solid var(--bdr); background: var(--side); display: flex; flex-direction: column; flex-shrink: 0; }
    .sec-hdr { padding: 11px 13px 8px; font-size: 10.2px; font-weight: 720; text-transform: uppercase; letter-spacing: 0.06em; color: var(--mut); border-bottom: 1px solid var(--bdr); display: flex; justify-content: space-between; align-items: center; }
    .t-item { padding: 9px 13px; border-bottom: 1px solid rgba(255,255,255,0.04); cursor: pointer; font-size: 12.3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .t-item:hover, .t-item.act { background: rgba(56,189,248,0.11); color: var(--cyan); }
    main { flex: 1; display: flex; flex-direction: column; min-width: 0; }
    #msgs { flex: 1; overflow-y: auto; padding: 20px 24px; display: flex; flex-direction: column; gap: 14px; max-width: 880px; width: 100%; margin: 0 auto; }
    .msg { padding: 12px 15px; border-radius: 11px; line-height: 1.55; white-space: pre-wrap; word-break: break-word; }
    .msg.user { align-self: flex-end; max-width: 80%; background: #19253a; border: 1px solid rgba(56,189,248,0.28); }
    .msg.assistant { align-self: flex-start; max-width: 88%; background: var(--card); border: 1px solid var(--bdr); }
    .composer { padding: 12px 20px 16px; border-top: 1px solid var(--bdr); background: #0c1018; }
    .comp-inner { max-width: 860px; margin: 0 auto; display: flex; gap: 9px; align-items: center; }
    .inp { height: 38px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--bdr); background: var(--in); color: var(--fg); font-size: 13px; flex: 1; }
    #wire-drawer { display: none; border-top: 1px solid var(--bdr); background: #090c12; padding: 10px 18px; font-family: ui-monospace, monospace; font-size: 11.2px; color: #94a3b8; max-height: 165px; overflow-y: auto; }
    #wire-drawer.open { display: block; }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <span style="width:9px;height:9px;border-radius:99px;background:var(--grn);box-shadow:0 0 10px var(--grn)"></span>
      <span>CLOBR CHAT</span>
      <span style="font-size:11.5px;color:var(--mut);font-weight:500">Powered by ClobrLM · ClobrShield E2EE</span>
    </div>
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
      <span id="fp-pill" class="shield-pill" title="ECDSA-P256 Verified ClobrLM Worker Identity">Verifying Node Key...</span>
      <button id="ghost-btn" class="ghost-btn" onclick="toggleGhostMode()" title="Ephemeral session: zero history saved anywhere">Ghost Mode: OFF</button>
      <button class="btn" onclick="toggleWire()">Wire Ciphertext Inspector</button>
    </div>
  </header>

  <div class="layout">
    <aside>
      <div class="sec-hdr">
        <span>Zero-Access Vault</span>
        <button class="btn" style="height:23px;padding:0 8px;font-size:11px" onclick="newThread()">+ New</button>
      </div>
      <div style="padding:10px 12px;border-bottom:1px solid var(--bdr)">
        <div style="font-size:11px;color:var(--mut);margin-bottom:6px">Client-only passphrase (<code>PBKDF2-SHA256</code> 600k iter · never sent to server):</div>
        <div style="display:flex;gap:6px">
          <input id="pass-in" type="password" class="inp" style="height:28px;font-size:11.5px" placeholder="Unlock zero-access history"/>
          <button class="btn" style="height:28px" onclick="unlockHistory()">Unlock</button>
        </div>
        <div id="vault-st" style="margin-top:5px;font-size:10.8px;color:var(--mut)">Locked (session-only RAM)</div>
      </div>
      <div id="thread-list" style="flex:1;overflow-y:auto"></div>
      <div style="padding:10px 12px;border-top:1px solid var(--bdr);font-size:11px;color:var(--mut);line-height:1.45">
        <b>Zero-Log Guarantee</b><br/>
        Prompts seal in browser via <code>P-256 ECDH + AES-256-GCM</code>, run in <code>mlock</code> RAM, and zero-wipe on completion.
      </div>
    </aside>

    <main>
      <div id="msgs">
        <div class="msg assistant"><b>ClobrShield E2EE Active.</b> Your messages are encrypted in this browser using ephemeral <code>P-256 ECDH + HKDF-SHA256 + AES-256-GCM</code> before leaving your device. Relays and gateways see only opaque ciphertext, and the ClobrLM worker zero-wipes its <code>mlock</code> RAM buffer immediately after streaming each reply.</div>
      </div>
      <div id="wire-drawer">Wire Inspector ready — send a message to inspect live AEAD ciphertext envelopes.</div>
      <div class="composer">
        <div class="comp-inner">
          <input id="chat-in" class="inp" placeholder="Ask ClobrLM confidentially (e.g. Compute dot([3,4,12],[6,8,24]) with <clir>)..." onkeydown="if(event.key==='Enter')sendConfidential()"/>
          <button class="btn pri" id="send-btn" style="height:38px;padding:0 16px" onclick="sendConfidential()">Send Encrypted</button>
        </div>
      </div>
    </main>
  </div>

  <script>
    var SHIELD = {
      bundle: null, nodeKemKey: null, nodeKemRaw: null,
      ghost: false, vaultKey: null, vaultId: "",
      threadId: "thr_" + Math.random().toString(36).slice(2, 11),
      messages: [], threadsCache: {}
    };

    function b64uEnc(bytes) {
      var bin = "";
      var u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      for (var i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
      return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }

    function b64uDec(str) {
      var s = String(str).replace(/-/g, "+").replace(/_/g, "/");
      while (s.length % 4) s += "=";
      var bin = atob(s);
      var out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }

    function concatBytes(arrays) {
      var total = 0;
      for (var i = 0; i < arrays.length; i++) total += arrays[i].length;
      var out = new Uint8Array(total);
      var off = 0;
      for (var j = 0; j < arrays.length; j++) { out.set(arrays[j], off); off += arrays[j].length; }
      return out;
    }

    function xorNonceSeq(base12, seq) {
      var out = new Uint8Array(base12);
      var lo = seq >>> 0;
      var hi = Math.floor(seq / 4294967296) >>> 0;
      out[4] ^= (hi >>> 24) & 255; out[5] ^= (hi >>> 16) & 255; out[6] ^= (hi >>> 8) & 255; out[7] ^= hi & 255;
      out[8] ^= (lo >>> 24) & 255; out[9] ^= (lo >>> 16) & 255; out[10] ^= (lo >>> 8) & 255; out[11] ^= lo & 255;
      return out;
    }

    async function initNodeHandshake() {
      var r = await fetch("/v1/confidential/pubkey", {cache: "no-store"});
      var b = await r.json();
      var idRaw = b64uDec(b.p256.identity_ecdsa_pub);
      var kemRaw = b64uDec(b.p256.kem_pub);
      var sigRaw = b64uDec(b.p256.kem_sig_p1363);

      var idKey = await crypto.subtle.importKey("raw", idRaw, {name: "ECDSA", namedCurve: "P-256"}, false, ["verify"]);
      var ok = await crypto.subtle.verify({name: "ECDSA", hash: "SHA-256"}, idKey, sigRaw, kemRaw);
      if (!ok) {
        document.getElementById("fp-pill").textContent = "KEY SIGNATURE FAILED";
        document.getElementById("fp-pill").style.color = "var(--red)";
        throw new Error("ClobrShield ECDSA node signature verification failed");
      }
      SHIELD.bundle = b;
      SHIELD.nodeKemRaw = kemRaw;
      SHIELD.nodeKemKey = await crypto.subtle.importKey("raw", kemRaw, {name: "ECDH", namedCurve: "P-256"}, false, []);
      document.getElementById("fp-pill").textContent = "Verified · " + b.safety_fingerprint;
    }

    async function sealPromptEnvelope(payloadObj) {
      if (!SHIELD.nodeKemKey) await initNodeHandshake();
      var enc = new TextEncoder();
      var reqBytes = crypto.getRandomValues(new Uint8Array(12));
      var reqId = "req_" + b64uEnc(reqBytes);
      var reqNonce = crypto.getRandomValues(new Uint8Array(12));

      var eph = await crypto.subtle.generateKey({name: "ECDH", namedCurve: "P-256"}, true, ["deriveBits"]);
      var ephRaw = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
      var sharedBits = await crypto.subtle.deriveBits({name: "ECDH", public: SHIELD.nodeKemKey}, eph.privateKey, 256);

      var transcriptInput = concatBytes([
        enc.encode("clobrshield-v1-transcript|" + reqId + "|"),
        ephRaw,
        enc.encode("|"),
        SHIELD.nodeKemRaw
      ]);
      var transcriptSalt = new Uint8Array(await crypto.subtle.digest("SHA-256", transcriptInput));

      var hkdfBase = await crypto.subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveBits"]);
      var mat = new Uint8Array(await crypto.subtle.deriveBits(
        {name: "HKDF", hash: "SHA-256", salt: transcriptSalt, info: enc.encode("clobrshield-v1-aead-keys")},
        hkdfBase,
        76 * 8
      ));

      var reqKey = await crypto.subtle.importKey("raw", mat.slice(0, 32), "AES-GCM", false, ["encrypt"]);
      var respKey = await crypto.subtle.importKey("raw", mat.slice(32, 64), "AES-GCM", false, ["decrypt"]);
      var respNonceBase = mat.slice(64, 76);

      var aad = enc.encode("clobrshield-v1|req|" + reqId);
      var pt = enc.encode(JSON.stringify(payloadObj));
      var ct = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv: reqNonce, additionalData: aad}, reqKey, pt));

      return {
        envelope: {
          suite: "P256-HKDF-SHA256-AES256GCM",
          request_id: reqId,
          ephemeral_pub: b64uEnc(ephRaw),
          nonce: b64uEnc(reqNonce),
          ct: b64uEnc(ct)
        },
        respKey: respKey,
        respNonceBase: respNonceBase
      };
    }

    async function openResponseFrame(frame, reqId, respKey, respNonceBase, expectedSeq) {
      if (frame.request_id !== reqId || frame.seq !== expectedSeq) {
        throw new Error("ClobrShield stream sequence or request_id mismatch");
      }
      var finFlag = frame.final ? 1 : 0;
      var aad = new TextEncoder().encode("clobrshield-v1|resp|" + reqId + "|" + frame.seq + "|" + finFlag);
      var iv = xorNonceSeq(respNonceBase, frame.seq);
      var ptBuf = await crypto.subtle.decrypt({name: "AES-GCM", iv: iv, additionalData: aad}, respKey, b64uDec(frame.ct));
      return JSON.parse(new TextDecoder().decode(ptBuf));
    }

    function appendDomMsg(role, text) {
      var wrap = document.getElementById("msgs");
      var div = document.createElement("div");
      div.className = "msg " + role;
      div.textContent = text;
      wrap.appendChild(div);
      wrap.scrollTop = wrap.scrollHeight;
      return div;
    }

    async function sendConfidential() {
      var inp = document.getElementById("chat-in");
      var btn = document.getElementById("send-btn");
      var prompt = inp.value.trim();
      if (!prompt) return;
      inp.value = "";
      btn.disabled = true;

      SHIELD.messages.push({role: "user", content: prompt});
      appendDomMsg("user", prompt);
      var botDiv = appendDomMsg("assistant", "Decrypting stream...");

      try {
        var t0 = performance.now();
        var sealed = await sealPromptEnvelope({messages: SHIELD.messages, max_tokens: 96});
        var sealMs = (performance.now() - t0).toFixed(2);
        document.getElementById("wire-drawer").textContent =
          "OUTBOUND WIRE CIPHERTEXT (" + sealMs + " ms WebCrypto seal):\n" + JSON.stringify(sealed.envelope, null, 2);

        var r = await fetch("/v1/confidential/chat/stream", {
          method: "POST",
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify(sealed.envelope)
        });
        var reader = r.body.getReader();
        var dec = new TextDecoder();
        var buf = "", replyText = "", seq = 0;
        botDiv.textContent = "";

        while (true) {
          var step = await reader.read();
          if (step.done) break;
          buf += dec.decode(step.value, {stream: true});
          var lines = buf.split("\n");
          buf = lines.pop();
          for (var i = 0; i < lines.length; i++) {
            var ln = lines[i].trim();
            if (!ln.startsWith("data:")) continue;
            var frame = JSON.parse(ln.slice(5).trim());
            var opened = await openResponseFrame(frame, sealed.envelope.request_id, sealed.respKey, sealed.respNonceBase, seq++);
            if (opened.delta) {
              replyText += opened.delta;
              botDiv.textContent = replyText;
            }
          }
        }
        SHIELD.messages.push({role: "assistant", content: replyText});
        if (!SHIELD.ghost && SHIELD.vaultKey) {
          await saveZeroAccessThread();
        }
      } catch (err) {
        botDiv.textContent = "Confidential stream error: " + err.message;
      } finally {
        btn.disabled = false;
      }
    }

    function toggleGhostMode() {
      SHIELD.ghost = !SHIELD.ghost;
      var b = document.getElementById("ghost-btn");
      b.classList.toggle("on", SHIELD.ghost);
      b.textContent = SHIELD.ghost ? "Ghost Mode: ON (Zero Trace)" : "Ghost Mode: OFF";
      if (SHIELD.ghost) {
        SHIELD.messages = [];
        document.getElementById("msgs").innerHTML =
          '<div class="msg assistant"><b>Ghost Mode Enabled.</b> Nothing from this session is written to disk, IndexedDB, or zero-access sync. Closing this tab destroys all keys and messages immediately.</div>';
      }
    }

    function toggleWire() {
      document.getElementById("wire-drawer").classList.toggle("open");
    }

    async function unlockHistory() {
      var pass = document.getElementById("pass-in").value;
      if (!pass || pass.length < 4) return;
      var enc = new TextEncoder();
      var baseKey = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits", "deriveKey"]);
      SHIELD.vaultKey = await crypto.subtle.deriveKey(
        {name: "PBKDF2", salt: enc.encode("clobr-zero-access-v1-key"), iterations: 600000, hash: "SHA-256"},
        baseKey,
        {name: "AES-GCM", length: 256},
        false,
        ["encrypt", "decrypt"]
      );
      var idBits = await crypto.subtle.deriveBits(
        {name: "PBKDF2", salt: enc.encode("clobr-zero-access-v1-vaultid"), iterations: 100000, hash: "SHA-256"},
        baseKey,
        192
      );
      SHIELD.vaultId = "vid_" + b64uEnc(new Uint8Array(idBits));
      document.getElementById("pass-in").value = "";
      document.getElementById("vault-st").textContent = "Unlocked · Zero-Access AES-256-GCM";
      document.getElementById("vault-st").style.color = "var(--grn)";
      await loadZeroAccessThreads();
    }

    async function saveZeroAccessThread() {
      if (!SHIELD.vaultKey || SHIELD.ghost || !SHIELD.messages.length) return;
      var iv = crypto.getRandomValues(new Uint8Array(12));
      var title = (SHIELD.messages[0].content || "Chat").slice(0, 42);
      var pt = new TextEncoder().encode(JSON.stringify({title: title, messages: SHIELD.messages}));
      var ct = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv: iv}, SHIELD.vaultKey, pt));
      await fetch("/v1/confidential/history", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({vault_id: SHIELD.vaultId, thread_id: SHIELD.threadId, iv: b64uEnc(iv), ct: b64uEnc(ct)})
      });
      await loadZeroAccessThreads();
    }

    async function loadZeroAccessThreads() {
      if (!SHIELD.vaultKey) return;
      var r = await fetch("/v1/confidential/history?vault_id=" + encodeURIComponent(SHIELD.vaultId), {cache: "no-store"});
      var d = await r.json();
      var listEl = document.getElementById("thread-list");
      var html = "";
      SHIELD.threadsCache = {};
      var items = d.threads || [];
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        try {
          var ptBuf = await crypto.subtle.decrypt({name: "AES-GCM", iv: b64uDec(it.iv)}, SHIELD.vaultKey, b64uDec(it.ct));
          var obj = JSON.parse(new TextDecoder().decode(ptBuf));
          SHIELD.threadsCache[it.thread_id] = obj;
          var act = it.thread_id === SHIELD.threadId ? " act" : "";
          html += '<div class="t-item' + act + '" onclick="openThread(\'' + it.thread_id + '\')">' +
            String(obj.title || "Encrypted Chat").replace(/[<>&]/g, "") + '</div>';
        } catch (_e) {}
      }
      listEl.innerHTML = html || '<div style="padding:12px;color:var(--mut);font-size:11.5px">No saved encrypted chats yet.</div>';
    }

    function openThread(tid) {
      var obj = SHIELD.threadsCache[tid];
      if (!obj) return;
      SHIELD.threadId = tid;
      SHIELD.messages = obj.messages || [];
      var wrap = document.getElementById("msgs");
      wrap.innerHTML = "";
      for (var i = 0; i < SHIELD.messages.length; i++) {
        appendDomMsg(SHIELD.messages[i].role, SHIELD.messages[i].content);
      }
      loadZeroAccessThreads();
    }

    function newThread() {
      SHIELD.threadId = "thr_" + Math.random().toString(36).slice(2, 11);
      SHIELD.messages = [];
      document.getElementById("msgs").innerHTML =
        '<div class="msg assistant"><b>New Confidential Session.</b> Fresh ephemeral ECDH keys active.</div>';
    }

    initNodeHandshake();
  </script>
</body>
</html>
"""
