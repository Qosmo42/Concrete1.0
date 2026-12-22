// content.js - baca blok JSON perintah dari balasan AI, kirim ke bridge (via background),
// lalu tempel feedback balik ke input chat. Murni transport; semua rem ada di bridge.

(function () {
  'use strict';
  const SEEN = 'data-snaptgen-done';
  let busy = false;

  // --- ekstrak perintah JSON dari sebuah elemen code block ---
  function parseCommand(text) {
    const t = (text || '').trim();
    if (!t.startsWith('{')) return null;
    try {
      const obj = JSON.parse(t);
      if (obj && typeof obj.command === 'string') {
        return { command: obj.command.trim(), params: obj.params || {} };
      }
    } catch { /* bukan JSON utuh */ }
    return null;
  }

  // --- cari input chat (textarea atau contenteditable) ---
  function findInput() {
    return document.querySelector('textarea')
      || document.querySelector('[contenteditable="true"]');
  }

  function pasteFeedback(text) {
    const el = findInput();
    if (!el) { showPanel(text); return false; }
    const payload = '[BRIDGE]\n' + text;
    if (el.tagName === 'TEXTAREA') {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(el, payload);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      el.focus();
      document.execCommand('insertText', false, payload);
    }
    return true;
  }

  async function autoSubmit() {
    const el = findInput();
    if (!el) return;
    el.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true,
    }));
  }

  // --- panel apung cadangan kalau input tak ketemu ---
  function showPanel(text) {
    let p = document.getElementById('snaptgen-panel');
    if (!p) {
      p = document.createElement('div');
      p.id = 'snaptgen-panel';
      p.style.cssText = 'position:fixed;right:16px;bottom:16px;max-width:420px;max-height:50vh;'
        + 'overflow:auto;z-index:999999;background:#161b22;color:#e6edf3;border:1px solid #30363d;'
        + 'border-radius:10px;padding:12px;font:12px ui-monospace,monospace;white-space:pre-wrap;'
        + 'box-shadow:0 8px 24px rgba(0,0,0,.4)';
      document.body.appendChild(p);
    }
    p.textContent = 'Feedback bridge (salin manual):\n\n' + text;
  }

  async function handleBlock(codeEl) {
    const call = parseCommand(codeEl.innerText || codeEl.textContent);
    if (!call) { codeEl.setAttribute(SEEN, 'skip'); return; }
    if (busy) return;                       // satu perintah pada satu waktu
    busy = true;
    codeEl.setAttribute(SEEN, 'running');
    try {
      const reply = await chrome.runtime.sendMessage({ type: 'bridge', command: 'agent_step',
        params: { text: codeEl.innerText || codeEl.textContent } });
      codeEl.setAttribute(SEEN, 'done');
      if (!reply || !reply.ok) { showPanel('Error: ' + (reply && reply.error || 'tak ada balasan')); return; }
      const r = reply.res && reply.res.result;
      if (!r || r.status === 'none') return;
      const fb = r.feedback || JSON.stringify(r);
      const pasted = pasteFeedback(fb);
      const { autoSubmit: auto } = await chrome.storage.local.get({ autoSubmit: false });
      if (pasted && auto) setTimeout(autoSubmit, 400);
    } catch (e) {
      codeEl.setAttribute(SEEN, 'error');
      showPanel('Gagal kirim ke bridge: ' + (e.message || e));
    } finally {
      busy = false;
    }
  }

  function scan() {
    const blocks = document.querySelectorAll('pre code:not([' + SEEN + '])');
    for (const b of blocks) {
      // hanya proses blok yang sudah "selesai" dirender (tak sedang streaming di paling bawah)
      handleBlock(b);
    }
  }

  const obs = new MutationObserver(() => { clearTimeout(scan._t); scan._t = setTimeout(scan, 600); });
  obs.observe(document.body, { childList: true, subtree: true });
  scan();
})();
