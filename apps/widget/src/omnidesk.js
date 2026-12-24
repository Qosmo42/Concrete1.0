(function () {
  if (typeof window === 'undefined' || window.__OMNIDESK_WIDGET_LOADED__) return;
  window.__OMNIDESK_WIDGET_LOADED__ = true;

  var globalCfg = (window.OmniDeskSettings && typeof window.OmniDeskSettings === 'object')
    ? window.OmniDeskSettings
    : null;

  var scriptEl =
    document.currentScript ||
    document.querySelector('script[data-site-key]') ||
    document.querySelector('script[src*="omnidesk.js"]');

  var siteKey =
    (scriptEl && scriptEl.getAttribute('data-site-key')) ||
    (globalCfg && globalCfg.siteKey) ||
    '';
  var apiBaseAttr =
    (scriptEl && scriptEl.getAttribute('data-api-base')) ||
    (globalCfg && globalCfg.apiBase) ||
    '';
  var autoOpen =
    (scriptEl && scriptEl.getAttribute('data-auto-open')) === 'true' ||
    Boolean(globalCfg && globalCfg.autoOpen);
  var forceEmbedded =
    (scriptEl && scriptEl.getAttribute('data-force-embedded')) === 'true' ||
    Boolean(globalCfg && globalCfg.forceEmbedded);

  if (!siteKey) {
    console.warn('[OmniDesk] Missing data-site-key or window.OmniDeskSettings.siteKey.');
    return;
  }

  function resolveApiBase() {
    if (apiBaseAttr) return apiBaseAttr.replace(/\/+$/, '');
    try {
      if (scriptEl && scriptEl.src) {
        var u = new URL(scriptEl.src, window.location.href);
        return u.origin + '/api/v1';
      }
    } catch (_) {}
    return window.location.origin + '/api/v1';
  }

  var SDK_VERSION = '2.2.0';
  var API_BASE = resolveApiBase();

  function getOrCreateVisitorUid(key) {
    var storageKey = 'omnidesk_vid_' + key;
    try {
      var existing = window.localStorage.getItem(storageKey);
      if (existing && existing.length >= 8) return existing;
      var created =
        'vid_' +
        Date.now().toString(36) +
        '_' +
        Math.random().toString(36).slice(2, 10);
      window.localStorage.setItem(storageKey, created);
      return created;
    } catch (_) {
      return 'vid_mem_' + Math.random().toString(36).slice(2, 10);
    }
  }

  var visitorUid = getOrCreateVisitorUid(siteKey);

  // ---- Safe HTML & Markdown Helpers ----
  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(raw) {
    var trimmed = String(raw || '').trim();
    if (/^(https?:\/\/|tel:|mailto:)/i.test(trimmed)) return trimmed;
    return '#';
  }

  function renderMarkdown(raw) {
    var text = escHtml(raw || '');
    // Protect masked phone numbers like 138****7766 from colliding with **bold** syntax
    text = text.replace(/(\d)\*{4}(\d)/g, '$1&#42;&#42;&#42;&#42;$2');
    // Inline code
    text = text.replace(/`([^`\n]+)`/g, '<code class="od-code">$1</code>');
    // Highlight ==text==
    text = text.replace(/==([^=\n]+)==/g, '<span class="od-hl">$1</span>');
    // Bold
    text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    // Safe markdown links [label](url)
    text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (_, label, url) {
      var href = safeUrl(url.replace(/&amp;/g, '&'));
      if (href === '#') return label;
      var target = href.indexOf('http') === 0 ? ' target="_blank" rel="noopener noreferrer"' : '';
      return '<a class="od-link" href="' + escHtml(href) + '"' + target + '>' + label + '</a>';
    });
    // Lists & paragraphs
    var lines = text.split('\n');
    var html = [];
    var inList = false;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var listMatch = line.match(/^\s*[-•*]\s+(.+)$/);
      if (listMatch) {
        if (!inList) {
          html.push('<ul class="od-list">');
          inList = true;
        }
        html.push('<li>' + listMatch[1] + '</li>');
      } else {
        if (inList) {
          html.push('</ul>');
          inList = false;
        }
        if (line.trim() === '') {
          html.push('<div class="od-spacer"></div>');
        } else {
          html.push('<p class="od-p">' + line + '</p>');
        }
      }
    }
    if (inList) html.push('</ul>');
    return html.join('');
  }

  function hexToRgba(hex, alpha) {
    var clean = String(hex || '#0F62FE').replace('#', '');
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    var n = parseInt(clean, 16);
    if (isNaN(n)) return 'rgba(15, 98, 254, ' + alpha + ')';
    var r = (n >> 16) & 255;
    var g = (n >> 8) & 255;
    var b = n & 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  function darkenHex(hex, amount) {
    var clean = String(hex || '#0F62FE').replace('#', '');
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    var n = parseInt(clean, 16);
    if (isNaN(n)) return '#0943B5';
    var r = Math.max(0, ((n >> 16) & 255) - amount);
    var g = Math.max(0, ((n >> 8) & 255) - amount);
    var b = Math.max(0, (n & 255) - amount);
    return (
      '#' +
      ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)
    );
  }

  function avatarMarkup(avatar, name) {
    if (avatar && /^https?:\/\//i.test(avatar)) {
      return '<img class="od-avatar-img" src="' + escHtml(avatar) + '" alt="' + escHtml(name) + '"/>';
    }
    var initial = String(name || '顾').trim().slice(0, 1);
    var icons = {
      lawyer:
        '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 3v18M4 7h16M6 7l-2.5 5a3 3 0 0 0 5 0L6 7Zm12 0-2.5 5a3 3 0 0 0 5 0L18 7ZM8 21h8"/></svg>',
      teacher:
        '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M22 10 12 5 2 10l10 5 10-5Z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/></svg>',
      support:
        '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 12a8 8 0 0 1 16 0"/><path d="M4 12v5a2 2 0 0 0 2 2h2v-6H6a2 2 0 0 0-2 2Zm16 0v5a2 2 0 0 1-2 2h-2v-6h2a2 2 0 0 1 2 2Z"/></svg>',
      consultant:
        '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
    };
    return icons[avatar] || '<span class="od-avatar-char">' + escHtml(initial) + '</span>';
  }

  function actionIconSvg(icon) {
    var map = {
      phone:
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/></svg>',
      spark:
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 3 1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7L12 3Z"/></svg>',
      tag:
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8Z"/><circle cx="7" cy="7" r="1.5"/></svg>',
      shield:
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/></svg>',
      link:
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    };
    return map[icon] || map.spark;
  }

  // ---- Runtime State ----
  var state = {
    bootStatus: 'loading', // loading | ready | paused | blocked | invalid | error | destroyed
    bootError: null,
    mounted: false,
    open: false,
    pendingOpen: autoOpen,
    expanded: false,
    sending: false,
    activeAbort: null,
    bootstrapAbort: null,
    bootstrapRetryTimer: null,
    conversationId: null,
    syncToken: '',
    convStatus: 'ai_active',
    lastSyncAt: null,
    syncTimer: null,
    knownMsgIds: {},
    leadCaptured: false,
    leadSubmittedPhone: '',
    userInfo: (globalCfg && globalCfg.user) ? globalCfg.user : null,
    config: null,
    messages: [],
    followups: [],
    unreadNewReply: false,
    proactiveDismissed: false,
    proactiveTimer: null,
    lastUrl: window.location.href,
    lastPingAt: 0,
  };

  var host = null;
  var shadow = null;
  var spaCleanup = null;
  var escListener = null;

  function ensureShadowHost() {
    if (host && shadow && document.body && document.body.contains(host)) return true;
    if (!document.body) return false;
    var existing = document.getElementById('omnidesk-widget-root');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    host = document.createElement('div');
    host.id = 'omnidesk-widget-root';
    host.style.cssText = 'position:fixed;z-index:2147483000;pointer-events:none;inset:0;';
    document.body.appendChild(host);
    shadow = host.attachShadow({ mode: 'open' });
    return true;
  }

  function runWhenBodyReady(fn) {
    if (document.body) {
      fn();
    } else {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    }
  }

  function buildStyles(brand, brandDark, brandSoft, position) {
    var side = position === 'left' ? 'left:22px;right:auto;' : 'right:22px;left:auto;';
    var panelSide = position === 'left' ? 'left:22px;right:auto;' : 'right:22px;left:auto;';
    return (
      ':host{all:initial;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",Inter,sans-serif;color:#111827;-webkit-font-smoothing:antialiased;}' +
      '*{box-sizing:border-box;}' +
      '.od-launcher-wrap{position:fixed;bottom:22px;' + side + 'display:flex;flex-direction:column;align-items:' + (position === 'left' ? 'flex-start' : 'flex-end') + ';gap:10px;pointer-events:auto;}' +
      '.od-proactive{max-width:276px;background:#fff;border:1px solid rgba(15,23,42,.08);border-radius:16px;padding:12px 14px;box-shadow:0 12px 32px rgba(15,23,42,.14);cursor:pointer;position:relative;animation:odPop .22s ease;}' +
      '.od-proactive-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;font-size:12px;font-weight:600;color:#111827;}' +
      '.od-proactive-x{border:none;background:transparent;color:#9CA3AF;cursor:pointer;font-size:15px;line-height:1;padding:0 2px;}' +
      '.od-proactive-body{font-size:13px;line-height:1.5;color:#374151;}' +
      '.od-launcher{height:54px;border-radius:999px;border:none;cursor:pointer;display:inline-flex;align-items:center;gap:10px;padding:0 18px 0 12px;color:#fff;background:linear-gradient(135deg,' + brand + ' 0%,' + brandDark + ' 100%);box-shadow:0 10px 28px ' + hexToRgba(brand, 0.36) + ';transition:transform .18s ease,box-shadow .18s ease;font-size:14px;font-weight:600;}' +
      '.od-launcher:hover{transform:translateY(-2px);box-shadow:0 14px 34px ' + hexToRgba(brand, 0.44) + ';}' +
      '.od-launcher-ava{width:34px;height:34px;border-radius:999px;background:rgba(255,255,255,.18);display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden;}' +
      '.od-launcher-dot{position:absolute;right:0;bottom:0;width:9px;height:9px;border-radius:999px;background:#22C55E;border:2px solid ' + brand + ';}' +
      '.od-panel{position:fixed;bottom:22px;' + panelSide + 'width:404px;height:668px;max-height:calc(100vh - 44px);background:#F8FAFC;border-radius:20px;box-shadow:0 24px 60px rgba(15,23,42,.22),0 0 0 1px rgba(15,23,42,.06);display:flex;flex-direction:column;overflow:hidden;pointer-events:auto;animation:odSlide .22s cubic-bezier(.22,1,.36,1);}' +
      '.od-panel.is-expanded{width:486px;height:740px;}' +
      '.od-panel.is-hidden{display:none;}' +
      '@keyframes odSlide{from{opacity:0;transform:translateY(14px) scale(.98);}to{opacity:1;transform:translateY(0) scale(1);}}' +
      '@keyframes odPop{from{opacity:0;transform:translateY(6px);}to{opacity:1;transform:translateY(0);}}' +
      '.od-header{background:linear-gradient(135deg,' + brand + ' 0%,' + brandDark + ' 100%);color:#fff;padding:15px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-shrink:0;}' +
      '.od-header-left{display:flex;align-items:center;gap:11px;min-width:0;}' +
      '.od-ava{width:40px;height:40px;border-radius:14px;background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.26);display:flex;align-items:center;justify-content:center;position:relative;flex-shrink:0;color:#fff;}' +
      '.od-avatar-img{width:100%;height:100%;object-fit:cover;border-radius:13px;}' +
      '.od-avatar-char{font-size:16px;font-weight:700;}' +
      '.od-online-dot{position:absolute;right:-2px;bottom:-2px;width:11px;height:11px;border-radius:999px;background:#22C55E;border:2px solid ' + brandDark + ';}' +
      '.od-title-wrap{min-width:0;}' +
      '.od-title{font-size:15px;font-weight:700;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
      '.od-sub{font-size:12px;opacity:.88;margin-top:2px;display:flex;align-items:center;gap:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
      '.od-header-actions{display:flex;align-items:center;gap:4px;flex-shrink:0;}' +
      '.od-icon-btn{width:30px;height:30px;border-radius:9px;border:none;background:rgba(255,255,255,.14);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background .15s;}' +
      '.od-icon-btn:hover{background:rgba(255,255,255,.26);}' +
      '.od-body-wrap{position:relative;flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden;}' +
      '.od-body{flex:1;min-height:0;overflow-y:auto;padding:16px 14px 18px;display:flex;flex-direction:column;gap:12px;position:relative;scroll-behavior:smooth;}' +
      '.od-body::-webkit-scrollbar{width:5px;}' +
      '.od-body::-webkit-scrollbar-thumb{background:rgba(148,163,184,.45);border-radius:99px;}' +
      '.od-welcome-card{background:#fff;border:1px solid rgba(15,23,42,.06);border-radius:16px;padding:15px 15px 14px;box-shadow:0 2px 10px rgba(15,23,42,.04);}' +
      '.od-welcome-badge{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:600;color:' + brand + ';background:' + brandSoft + ';padding:3px 9px;border-radius:999px;margin-bottom:9px;}' +
      '.od-welcome-text{font-size:13.5px;line-height:1.62;color:#1F2937;margin:0;}' +
      '.od-starters{display:flex;flex-direction:column;gap:7px;margin-top:12px;}' +
      '.od-starter{width:100%;text-align:left;background:#F8FAFC;border:1px solid #E5E7EB;border-radius:12px;padding:9px 12px;font-size:13px;color:#1F2937;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;transition:all .15s;}' +
      '.od-starter:hover{background:#fff;border-color:' + brand + ';color:' + brand + ';transform:translateX(2px);}' +
      '.od-msg-row{display:flex;flex-direction:column;gap:5px;max-width:88%;}' +
      '.od-msg-row.is-user{align-self:flex-end;align-items:flex-end;}' +
      '.od-msg-row.is-ai{align-self:flex-start;align-items:flex-start;}' +
      '.od-bubble{padding:11px 14px;border-radius:16px;font-size:13.5px;line-height:1.62;word-break:break-word;}' +
      '.od-msg-row.is-user .od-bubble{background:linear-gradient(135deg,' + brand + ' 0%,' + brandDark + ' 100%);color:#fff;border-bottom-right-radius:5px;box-shadow:0 4px 14px ' + hexToRgba(brand, 0.22) + ';}' +
      '.od-msg-row.is-ai .od-bubble{background:#fff;color:#111827;border:1px solid rgba(15,23,42,.07);border-bottom-left-radius:5px;box-shadow:0 2px 8px rgba(15,23,42,.04);}' +
      '.od-p{margin:0 0 5px;}' +
      '.od-p:last-child{margin-bottom:0;}' +
      '.od-spacer{height:6px;}' +
      '.od-list{margin:4px 0 6px;padding-left:18px;}' +
      '.od-list li{margin-bottom:3px;}' +
      '.od-code{background:#F1F5F9;color:#0F172A;padding:1px 5px;border-radius:5px;font-size:12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;}' +
      '.od-hl{color:#DC2626;font-weight:700;}' +
      '.od-msg-row.is-user .od-hl{color:#FEF08A;}' +
      '.od-msg-row.is-user .od-code{background:rgba(255,255,255,.2);color:#fff;}' +
      '.od-link{color:' + brand + ';text-decoration:underline;text-underline-offset:2px;}' +
      '.od-msg-row.is-user .od-link{color:#fff;}' +
      '.od-typing{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;color:#64748B;padding:9px 13px;background:#fff;border:1px solid rgba(15,23,42,.06);border-radius:14px;border-bottom-left-radius:5px;}' +
      '.od-dots{display:inline-flex;gap:3px;}' +
      '.od-dots span{width:5px;height:5px;border-radius:999px;background:' + brand + ';opacity:.35;animation:odDot 1.1s infinite;}' +
      '.od-dots span:nth-child(2){animation-delay:.18s;}' +
      '.od-dots span:nth-child(3){animation-delay:.36s;}' +
      '@keyframes odDot{0%,80%,100%{opacity:.25;transform:translateY(0);}40%{opacity:1;transform:translateY(-2px);}}' +
      '.od-msg-meta{display:flex;align-items:center;gap:6px;padding:0 2px;}' +
      '.od-meta-btn{border:none;background:transparent;color:#94A3B8;font-size:11.5px;cursor:pointer;padding:2px 6px;border-radius:6px;display:inline-flex;align-items:center;gap:3px;transition:all .15s;}' +
      '.od-meta-btn:hover,.od-meta-btn.is-active{background:#EEF2FF;color:' + brand + ';}' +
      '.od-cites{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px;}' +
      '.od-cite-pill{font-size:11px;color:#475569;background:#F1F5F9;border-radius:999px;padding:2px 8px;}' +
      '.od-hotline-card{background:#fff;border:1px solid ' + hexToRgba(brand, 0.22) + ';border-radius:16px;padding:14px 15px;box-shadow:0 4px 14px rgba(15,23,42,.05);width:100%;max-width:332px;}' +
      '.od-hotline-tag{font-size:11px;font-weight:600;color:' + brand + ';display:flex;align-items:center;gap:5px;margin-bottom:6px;}' +
      '.od-hotline-num{font-size:21px;font-weight:800;letter-spacing:.4px;color:#0F172A;margin-bottom:4px;}' +
      '.od-hotline-sub{font-size:12px;color:#64748B;line-height:1.5;margin-bottom:10px;}' +
      '.od-hotline-btns{display:flex;gap:8px;}' +
      '.od-btn-primary{flex:1;height:36px;border:none;border-radius:10px;background:' + brand + ';color:#fff;font-size:12.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;text-decoration:none;transition:opacity .15s;}' +
      '.od-btn-primary:hover{opacity:.92;}' +
      '.od-btn-primary:disabled{opacity:.55;cursor:not-allowed;}' +
      '.od-btn-ghost{height:36px;padding:0 12px;border:1px solid #E2E8F0;border-radius:10px;background:#fff;color:#334155;font-size:12.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:4px;}' +
      '.od-btn-ghost:hover{background:#F8FAFC;border-color:#CBD5E1;}' +
      '.od-lead-card{background:#fff;border:1px solid ' + hexToRgba(brand, 0.24) + ';border-radius:16px;padding:14px 15px;box-shadow:0 6px 18px rgba(15,23,42,.06);width:100%;max-width:340px;}' +
      '.od-lead-card.is-done{border-color:#86EFAC;background:#F0FDF4;}' +
      '.od-lead-title{font-size:13.5px;font-weight:700;color:#0F172A;margin-bottom:3px;display:flex;align-items:center;gap:6px;}' +
      '.od-lead-sub{font-size:12px;color:#64748B;margin-bottom:10px;line-height:1.45;}' +
      '.od-lead-fields{display:flex;flex-direction:column;gap:8px;margin-bottom:10px;}' +
      '.od-lead-input{width:100%;height:38px;border:1px solid #D1D5DB;border-radius:10px;padding:0 11px;font-size:13px;color:#111827;outline:none;background:#fff;transition:border-color .15s,box-shadow .15s;}' +
      '.od-lead-input:focus{border-color:' + brand + ';box-shadow:0 0 0 3px ' + hexToRgba(brand, 0.14) + ';}' +
      '.od-lead-err{font-size:11.5px;color:#DC2626;margin-top:-4px;}' +
      '.od-lead-privacy{font-size:11px;color:#94A3B8;margin-top:8px;display:flex;align-items:center;gap:4px;}' +
      '.od-lead-done-text{font-size:12.5px;color:#166534;line-height:1.55;}' +
      '.od-followups{display:flex;flex-wrap:wrap;gap:6px;padding:2px 0;}' +
      '.od-followup-chip{background:#fff;border:1px solid #E2E8F0;border-radius:999px;padding:6px 11px;font-size:12px;color:#334155;cursor:pointer;transition:all .15s;}' +
      '.od-followup-chip:hover{border-color:' + brand + ';color:' + brand + ';background:' + brandSoft + ';}' +
      '.od-jump-btn{position:absolute;bottom:10px;right:14px;border:none;border-radius:999px;background:rgba(15,23,42,.88);color:#fff;font-size:11.5px;font-weight:600;padding:6px 12px;cursor:pointer;box-shadow:0 8px 20px rgba(15,23,42,.22);z-index:6;backdrop-filter:blur(6px);}' +
      '.od-quick-bar{display:flex;align-items:center;gap:5px;padding:7px 11px 5px;overflow-x:auto;background:#fff;border-top:1px solid #EEF2F7;flex-shrink:0;scrollbar-width:none;}' +
      '.od-quick-bar::-webkit-scrollbar{display:none;}' +
      '.od-quick-chip{flex-shrink:0;display:inline-flex;align-items:center;gap:4px;height:29px;padding:0 9px;border-radius:999px;border:1px solid #E2E8F0;background:#F8FAFC;color:#1E293B;font-size:11.5px;font-weight:500;cursor:pointer;transition:all .15s;}' +
      '.od-quick-chip:hover{border-color:' + brand + ';color:' + brand + ';background:' + brandSoft + ';}' +
      '.od-quick-chip.is-highlight{border-color:' + hexToRgba(brand, 0.35) + ';background:' + brandSoft + ';color:' + brand + ';font-weight:600;}' +
      '.od-composer{background:#fff;padding:8px 12px 12px;display:flex;align-items:flex-end;gap:8px;flex-shrink:0;}' +
      '.od-textarea{flex:1;min-height:40px;max-height:110px;resize:none;border:1px solid #DCE3EE;border-radius:13px;padding:9px 12px;font-size:13.5px;line-height:1.45;font-family:inherit;color:#111827;outline:none;background:#F8FAFC;transition:all .15s;}' +
      '.od-textarea:focus{background:#fff;border-color:' + brand + ';box-shadow:0 0 0 3px ' + hexToRgba(brand, 0.12) + ';}' +
      '.od-send-btn{width:40px;height:40px;border-radius:12px;border:none;background:' + brand + ';color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;transition:opacity .15s,transform .12s;}' +
      '.od-send-btn:hover:not(:disabled){opacity:.92;transform:translateY(-1px);}' +
      '.od-send-btn:disabled{opacity:.42;cursor:not-allowed;}' +
      '@media (max-width:520px){' +
      '.od-panel,.od-panel.is-expanded{inset:0;width:100vw;height:100dvh;max-height:100dvh;border-radius:0;}' +
      '.od-composer{padding-bottom:calc(12px + env(safe-area-inset-bottom,0px));}' +
      '.od-launcher-wrap{bottom:16px;' + (position === 'left' ? 'left:16px;right:auto;' : 'right:16px;left:auto;') + '}' +
      '}'
    );
  }

  function getConfig() {
    var c = state.config || {};
    var m = c.marketingConfig || {};
    return {
      siteName: c.name || '智能顾问',
      brandTitle: c.brandTitle || '在线顾问',
      themeColor: c.themeColor || '#0F62FE',
      position: c.position === 'left' ? 'left' : 'right',
      welcome:
        c.welcome ||
        '您好！请问有什么可以帮您？直接发消息给我，我会第一时间为您解答。',
      quickPrompts: Array.isArray(c.quickPrompts) && c.quickPrompts.length
        ? c.quickPrompts
        : ['了解一下核心服务与报价', '如何快速开始合作？'],
      proactiveRules: Array.isArray(c.proactiveRules) ? c.proactiveRules : [],
      spaTracking: c.spaTracking !== false,
      chatMode: c.chatMode || 'hybrid',
      personaName: m.personaName || c.brandTitle || '专属顾问',
      personaTitle: m.personaTitle || '在线顾问',
      personaAvatar: m.personaAvatar || 'consultant',
      valueHook: m.valueHook || '免费 1 对 1 专业诊断',
      slaText: m.slaText || '10 分钟内专属专家回电',
      leadFormConfig: m.leadFormConfig || {
        enabled: true,
        title: '留下您的手机号，安排专家免费沟通',
        subtitle: '仅用于本次咨询回访，信息严格保密',
        phonePlaceholder: '请输入 11 位手机号',
        askName: true,
        askWechat: false,
        submitText: '立即预约回电',
        privacyNote: '严格隐私保护 · 不会向第三方泄露',
      },
      quickActions: Array.isArray(m.quickActions)
        ? m.quickActions.filter(function (a) {
            return a && a.enabled !== false;
          })
        : [],
      persistVisitorHistory: Boolean(m.persistVisitorHistory),
      showCitations: Boolean(m.showCitations),
      chatPage: c.chatPage || {
        enabled: false,
        launchMode: 'embedded',
        openTarget: 'new_tab',
        mobileLaunchMode: 'same_tab',
        showPopoutButtonInWidget: false,
        targetUrl: '',
      },
    };
  }

  function isMobileOrInApp() {
    var ua = (navigator && navigator.userAgent) || '';
    if (/MicroMessenger|WeCom|DingTalk|Mobile|Android|iPhone|iPad|iPod/i.test(ua)) return true;
    return typeof window !== 'undefined' && window.innerWidth <= 768;
  }

  function resolveEffectiveOpenAction() {
    if (forceEmbedded) return 'embedded';
    var cp = getConfig().chatPage || {};
    if (!cp.enabled || !cp.targetUrl) return 'embedded';
    var mode = cp.launchMode || 'embedded';
    if (mode === 'embedded') return 'embedded';
    var mobile = isMobileOrInApp();
    if (mode === 'responsive_hybrid') {
      return mobile ? (cp.mobileLaunchMode || 'same_tab') : (cp.openTarget || 'new_tab');
    }
    // standalone_redirect
    if (mobile && cp.openTarget === 'popup_window') {
      return cp.mobileLaunchMode || 'same_tab';
    }
    return cp.openTarget || 'new_tab';
  }

  function buildStandaloneUrlWithParams(baseUrl, entry, prefill) {
    try {
      var u = new URL(baseUrl, window.location.href);
      u.searchParams.set('from', window.location.href.slice(0, 600));
      if (document.title) u.searchParams.set('title', document.title.slice(0, 120));
      u.searchParams.set('vid', visitorUid);
      u.searchParams.set('entry', entry || 'widget_redirect');
      if (prefill) u.searchParams.set('q', String(prefill).slice(0, 300));
      return u.toString();
    } catch (_) {
      return baseUrl;
    }
  }

  function buildPopupFeatures() {
    var w = Math.min(1080, Math.max(760, Math.floor((window.screen && window.screen.availWidth ? window.screen.availWidth : 1280) * 0.82)));
    var h = Math.min(760, Math.max(580, Math.floor((window.screen && window.screen.availHeight ? window.screen.availHeight : 820) * 0.84)));
    var left = Math.max(0, Math.floor(((window.screen && window.screen.availWidth ? window.screen.availWidth : 1280) - w) / 2));
    var top = Math.max(0, Math.floor(((window.screen && window.screen.availHeight ? window.screen.availHeight : 820) - h) / 2));
    return 'width=' + w + ',height=' + h + ',left=' + left + ',top=' + top + ',resizable=yes,scrollbars=yes';
  }

  function openStandaloneChat(opts) {
    var cp = getConfig().chatPage || {};
    if (!cp.enabled || !cp.targetUrl) {
      setOpen(true);
      return false;
    }
    var o = opts || {};
    var entry = o.entry || 'widget_redirect';
    var targetMode = o.openTarget || resolveEffectiveOpenAction();
    if (targetMode === 'embedded') targetMode = cp.openTarget || 'new_tab';
    if (isMobileOrInApp() && targetMode === 'popup_window') {
      targetMode = cp.mobileLaunchMode === 'new_tab' ? 'new_tab' : 'same_tab';
    }

    var directUrl = buildStandaloneUrlWithParams(cp.targetUrl, entry, o.prefill);
    var needsTicket = Boolean(
      state.conversationId || (state.userInfo && (state.userInfo.hmac || state.userInfo.userId || state.userInfo.id))
    );
    var winName = 'omnidesk_chat_' + siteKey.replace(/[^a-zA-Z0-9_]/g, '');

    if (!needsTicket) {
      if (targetMode === 'same_tab') {
        window.location.href = directUrl;
        return true;
      }
      var win =
        targetMode === 'popup_window'
          ? window.open(directUrl, winName, buildPopupFeatures())
          : window.open(directUrl, '_blank', 'noopener,noreferrer');
      if (!win) {
        // Fallback if browser blocked popup: open embedded widget and provide direct link
        setOpen(true);
        state.messages.push({
          id: 'pop_fb_' + Date.now(),
          kind: 'text',
          sender: 'ai',
          content: '浏览器拦截了新窗口，您可以直接在此继续咨询，或点击 [前往独立对话页](' + directUrl + ')。',
        });
        renderMessages(true);
        return false;
      }
      return true;
    }

    // Needs one-time ticket (in-progress conversation handoff or HMAC user):
    // Open placeholder synchronously inside user gesture to avoid popup blockers
    var placeholder =
      targetMode === 'same_tab'
        ? null
        : targetMode === 'popup_window'
          ? window.open('about:blank', winName, buildPopupFeatures())
          : window.open('about:blank', '_blank');

    if (targetMode !== 'same_tab' && !placeholder) {
      setOpen(true);
      return false;
    }

    var ticketPayload = {
      siteKey: siteKey,
      visitorUid: visitorUid,
      conversationId: state.conversationId || undefined,
      fromUrl: window.location.href.slice(0, 600),
      fromTitle: (document.title || '').slice(0, 120),
      entryChannel: entry,
      prefill: o.prefill ? String(o.prefill).slice(0, 300) : undefined,
      visitorName: (state.userInfo && state.userInfo.name) || undefined,
      visitorEmail: (state.userInfo && state.userInfo.email) || undefined,
      externalUserId: (state.userInfo && (state.userInfo.userId || state.userInfo.id)) || undefined,
      hmac: (state.userInfo && state.userInfo.hmac) || undefined,
      timestamp: (state.userInfo && state.userInfo.timestamp) || undefined,
    };

    fetch(API_BASE + '/widget/handoff-ticket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ticketPayload),
    })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (res) {
        var finalUrl = directUrl;
        if (res && res.ticket) {
          try {
            var tu = new URL(cp.targetUrl, window.location.href);
            tu.searchParams.set('ticket', res.ticket);
            finalUrl = tu.toString();
          } catch (_) {}
        }
        if (targetMode === 'same_tab') {
          window.location.href = finalUrl;
        } else if (placeholder) {
          placeholder.location.replace(finalUrl);
        }
      })
      .catch(function () {
        if (targetMode === 'same_tab') {
          window.location.href = directUrl;
        } else if (placeholder) {
          placeholder.location.replace(directUrl);
        }
      });

    if (entry === 'widget_popout') {
      setOpen(false);
    }
    return true;
  }

  function handleUserOpenTrigger(prefill) {
    var action = resolveEffectiveOpenAction();
    if (action !== 'embedded') {
      openStandaloneChat({ openTarget: action, entry: 'widget_redirect', prefill: prefill });
      return;
    }
    setOpen(true);
    if (prefill) {
      setTimeout(function () {
        sendMessage(prefill);
      }, 120);
    }
  }

  // ---- Real-time Human Agent Reply Sync (Shared with Standalone Chat Page) ----
  function stopHumanSync() {
    if (state.syncTimer) {
      clearTimeout(state.syncTimer);
      state.syncTimer = null;
    }
  }

  function scheduleHumanSync(immediate) {
    stopHumanSync();
    if (state.bootStatus === 'destroyed') return;
    if (!state.conversationId || !state.syncToken) return;
    if (state.convStatus !== 'human_active' && state.convStatus !== 'handoff_pending') return;
    var delay = immediate ? 300 : document.hidden ? 10000 : 3000;
    state.syncTimer = setTimeout(pollHumanMessages, delay);
  }

  function pollHumanMessages() {
    if (state.bootStatus === 'destroyed' || !state.conversationId || !state.syncToken) return;
    var reqConvId = state.conversationId;
    var qs =
      'siteKey=' +
      encodeURIComponent(siteKey) +
      '&visitorUid=' +
      encodeURIComponent(visitorUid) +
      '&syncToken=' +
      encodeURIComponent(state.syncToken) +
      (state.lastSyncAt ? '&after=' + encodeURIComponent(state.lastSyncAt) : '');

    fetch(API_BASE + '/widget/conversations/' + encodeURIComponent(reqConvId) + '/messages?' + qs)
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (data) {
        if (state.bootStatus === 'destroyed' || reqConvId !== state.conversationId) return;
        if (!data) {
          scheduleHumanSync(false);
          return;
        }
        state.convStatus = data.status || state.convStatus;
        if (data.leadCaptured) state.leadCaptured = true;
        if (data.serverTime) state.lastSyncAt = data.serverTime;
        var added = false;
        if (Array.isArray(data.messages)) {
          data.messages.forEach(function (m) {
            if (!m || !m.id || state.knownMsgIds[m.id]) return;
            state.knownMsgIds[m.id] = true;
            if (m.senderType === 'agent') {
              state.messages.push({
                id: m.id,
                messageId: m.id,
                kind: 'text',
                sender: 'ai',
                content: '**[' + (data.assigneeAgentName || '人工专家') + ']**\n' + m.content,
              });
              added = true;
            }
          });
        }
        if (added) {
          saveSessionHistoryIfEnabled();
          renderMessages(true);
        }
        if (state.convStatus === 'human_active' || state.convStatus === 'handoff_pending') {
          scheduleHumanSync(false);
        } else {
          stopHumanSync();
        }
      })
      .catch(function () {
        scheduleHumanSync(false);
      });
  }

  function saveSessionHistoryIfEnabled() {
    var cfg = getConfig();
    var sk = 'omnidesk_sess_' + siteKey;
    if (!cfg.persistVisitorHistory) {
      try {
        window.sessionStorage.removeItem(sk);
      } catch (_) {}
      return;
    }
    try {
      window.sessionStorage.setItem(
        sk,
        JSON.stringify({
          conversationId: state.conversationId,
          leadCaptured: state.leadCaptured,
          leadSubmittedPhone: state.leadSubmittedPhone,
          messages: state.messages.slice(-20),
        })
      );
    } catch (_) {}
  }

  function restoreSessionHistoryIfEnabled() {
    var cfg = getConfig();
    if (!cfg.persistVisitorHistory) return;
    try {
      var raw = window.sessionStorage.getItem('omnidesk_sess_' + siteKey);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.messages)) {
        state.conversationId = parsed.conversationId || null;
        state.leadCaptured = Boolean(parsed.leadCaptured);
        state.leadSubmittedPhone = parsed.leadSubmittedPhone || '';
        state.messages = parsed.messages;
      }
    } catch (_) {}
  }

  var els = {};

  function isNearBottom() {
    if (!els.body) return true;
    return els.body.scrollHeight - els.body.scrollTop - els.body.clientHeight < 90;
  }

  function scrollToBottom(force) {
    if (!els.body) return;
    if (force || isNearBottom()) {
      els.body.scrollTop = els.body.scrollHeight;
      state.unreadNewReply = false;
      updateJumpPill();
    } else {
      state.unreadNewReply = true;
      updateJumpPill();
    }
  }

  function updateJumpPill() {
    if (!els.jumpBtn) return;
    els.jumpBtn.style.display = state.unreadNewReply ? 'inline-flex' : 'none';
  }

  function copyText(text, btn) {
    var done = function () {
      if (!btn) return;
      var old = btn.textContent;
      btn.textContent = '已复制';
      setTimeout(function () {
        btn.textContent = old;
      }, 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(done);
    } else {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch (_) {}
      document.body.removeChild(ta);
      done();
    }
  }

  function renderLeadCardNode(msg) {
    var cfg = getConfig();
    var lf = cfg.leadFormConfig;
    var wrap = document.createElement('div');
    wrap.className = 'od-msg-row is-ai';

    var card = document.createElement('div');
    card.className = 'od-lead-card' + (state.leadCaptured ? ' is-done' : '');

    if (state.leadCaptured) {
      card.innerHTML =
        '<div class="od-lead-title" style="color:#15803D;">' +
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M20 6 9 17l-5-5"/></svg>' +
        '已收到您的预约信息</div>' +
        '<div class="od-lead-done-text">联系方式：<strong>' +
        escHtml(state.leadSubmittedPhone || '已登记') +
        '</strong><br/>' +
        escHtml(cfg.personaTitle) +
        '将在 <strong>' +
        escHtml(cfg.slaText) +
        '</strong> 与您联系，为您提供' +
        escHtml(cfg.valueHook) +
        '。</div>';
      wrap.appendChild(card);
      return wrap;
    }

    var customDefs = Array.isArray(lf.customFields) ? lf.customFields : [];
    var customInputsHtml = customDefs
      .map(function (f) {
        var fKey = escHtml(f.key || '');
        var fLabel = escHtml(f.label || f.key || '');
        var ph = escHtml(f.placeholder || fLabel + (f.required ? '（必填）' : '（选填）'));
        if (f.type === 'select' && Array.isArray(f.options) && f.options.length > 0) {
          var opts =
            '<option value="">' +
            ph +
            '</option>' +
            f.options
              .map(function (o) {
                return '<option value="' + escHtml(o) + '">' + escHtml(o) + '</option>';
              })
              .join('');
          return '<select class="od-lead-input" data-custom-key="' + fKey + '">' + opts + '</select>';
        }
        if (f.type === 'textarea') {
          return (
            '<textarea class="od-lead-input" rows="2" style="height:auto;padding:8px 10px;resize:none;" data-custom-key="' +
            fKey +
            '" placeholder="' +
            ph +
            '"></textarea>'
          );
        }
        return (
          '<input class="od-lead-input" type="' +
          (f.type === 'number' ? 'number' : 'text') +
          '" maxlength="120" data-custom-key="' +
          fKey +
          '" placeholder="' +
          ph +
          '" />'
        );
      })
      .join('');

    card.innerHTML =
      '<div class="od-lead-title">' +
      actionIconSvg('spark') +
      '<span>' +
      escHtml(lf.title || '留下手机号，安排专家免费沟通') +
      '</span></div>' +
      '<div class="od-lead-sub">' +
      escHtml(lf.subtitle || cfg.slaText) +
      '</div>' +
      '<div class="od-lead-fields">' +
      '<input class="od-lead-input" data-field="phone" type="tel" inputmode="numeric" maxlength="18" placeholder="' +
      escHtml(lf.phonePlaceholder || '请输入 11 位手机号') +
      '" />' +
      (lf.askName
        ? '<input class="od-lead-input" data-field="name" type="text" maxlength="30" placeholder="怎么称呼您？（选填，如：张先生/李女士）" />'
        : '') +
      (lf.askWechat
        ? '<input class="od-lead-input" data-field="wechat" type="text" maxlength="40" placeholder="微信号（选填，同手机号可直接填「同微」）" />'
        : '') +
      customInputsHtml +
      '<div class="od-lead-err" style="display:none;"></div>' +
      '</div>' +
      '<button type="button" class="od-btn-primary" style="width:100%;">' +
      escHtml(lf.submitText || '立即预约回电') +
      '</button>' +
      '<div class="od-lead-privacy">' +
      actionIconSvg('shield') +
      '<span>' +
      escHtml(lf.privacyNote || '严格隐私保护 · 仅用于本次咨询') +
      '</span></div>';

    var phoneInput = card.querySelector('[data-field="phone"]');
    var nameInput = card.querySelector('[data-field="name"]');
    var wxInput = card.querySelector('[data-field="wechat"]');
    var errEl = card.querySelector('.od-lead-err');
    var submitBtn = card.querySelector('.od-btn-primary');

    submitBtn.addEventListener('click', function () {
      var rawPhone = (phoneInput && phoneInput.value ? phoneInput.value : '').replace(/[\s\-+]/g, '').replace(/^86/, '');
      var wxVal = wxInput && wxInput.value ? wxInput.value.trim() : '';
      var nameVal = nameInput && nameInput.value ? nameInput.value.trim() : '';
      if (!/^1[3-9]\d{9}$/.test(rawPhone) && !wxVal) {
        errEl.textContent = '请输入正确的 11 位中国大陆手机号或微信号';
        errEl.style.display = 'block';
        phoneInput && phoneInput.focus();
        return;
      }
      var customValues = {};
      var customNodes = card.querySelectorAll('[data-custom-key]');
      var customMap = {};
      for (var ci = 0; ci < customNodes.length; ci++) {
        var ck = customNodes[ci].getAttribute('data-custom-key');
        if (ck) customMap[ck] = customNodes[ci].value ? String(customNodes[ci].value).trim() : '';
      }
      var missingReq = '';
      customDefs.forEach(function (f) {
        var val = customMap[f.key] || '';
        if (val) customValues[f.key] = val;
        else if (f.required && !missingReq) missingReq = f.label || f.key;
      });
      if (missingReq) {
        errEl.textContent = '请填写「' + missingReq + '」';
        errEl.style.display = 'block';
        return;
      }
      errEl.style.display = 'none';
      submitBtn.disabled = true;
      submitBtn.textContent = '正在为您登记…';

      fetch(API_BASE + '/widget/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteKey: siteKey,
          conversationId: state.conversationId || undefined,
          visitorUid: visitorUid,
          phone: rawPhone || undefined,
          wechat: wxVal || undefined,
          name: nameVal || undefined,
          customFields: Object.keys(customValues).length > 0 ? customValues : undefined,
          sourceUrl: window.location.href,
          captureChannel: msg.captureChannel || 'inline_card',
        }),
      })
        .then(function (r) {
          return r.json().then(function (d) {
            if (!r.ok) throw new Error(d.message || '提交失败，请重试');
            return d;
          });
        })
        .then(function (data) {
          state.leadCaptured = true;
          state.leadSubmittedPhone = data.maskedPhone || rawPhone;
          if (data.confirmText) {
            state.messages.push({
              id: 'lead_ok_' + Date.now(),
              kind: 'text',
              sender: 'ai',
              content: data.confirmText,
            });
          }
          saveSessionHistoryIfEnabled();
          renderMessages(true);
        })
        .catch(function (err) {
          submitBtn.disabled = false;
          submitBtn.textContent = lf.submitText || '立即预约回电';
          errEl.textContent = err.message || '提交失败，请检查手机号后重试';
          errEl.style.display = 'block';
        });
    });

    wrap.appendChild(card);
    return wrap;
  }

  function renderHotlineCardNode(msg) {
    var wrap = document.createElement('div');
    wrap.className = 'od-msg-row is-ai';
    var card = document.createElement('div');
    card.className = 'od-hotline-card';
    card.innerHTML =
      '<div class="od-hotline-tag">' +
      actionIconSvg('phone') +
      '<span>官方咨询热线</span>' +
      (msg.serviceHours
        ? '<span style="margin-left:auto;color:#64748B;font-weight:500;">' +
          escHtml(msg.serviceHours) +
          '</span>'
        : '') +
      '</div>' +
      '<div class="od-hotline-num">' +
      escHtml(msg.phoneNumber) +
      '</div>' +
      '<div class="od-hotline-sub">' +
      escHtml(msg.content || '欢迎致电，专属顾问为您提供 1 对 1 咨询。') +
      '</div>' +
      '<div class="od-hotline-btns">' +
      '<a class="od-btn-primary" href="tel:' +
      escHtml(String(msg.phoneNumber).replace(/\s+/g, '')) +
      '">' +
      actionIconSvg('phone') +
      '<span>一键拨打</span></a>' +
      '<button type="button" class="od-btn-ghost">复制号码</button>' +
      '</div>';
    var copyBtn = card.querySelector('.od-btn-ghost');
    copyBtn.addEventListener('click', function () {
      copyText(msg.phoneNumber, copyBtn);
    });
    wrap.appendChild(card);
    return wrap;
  }

  function renderMessages(forceScroll) {
    if (!els.body) return;
    var wasNearBottom = isNearBottom();
    var cfg = getConfig();
    els.body.innerHTML = '';
    els.activeStreamMsgId = null;
    els.activeStreamRow = null;

    // Welcome card always at top
    var welcome = document.createElement('div');
    welcome.className = 'od-welcome-card';
    var badgeText =
      cfg.chatMode === 'service'
        ? cfg.personaName + ' · ' + cfg.personaTitle
        : cfg.personaName + ' · ' + cfg.valueHook;
    welcome.innerHTML =
      '<div class="od-welcome-badge">' +
      actionIconSvg('spark') +
      '<span>' +
      escHtml(badgeText) +
      '</span></div>' +
      '<p class="od-welcome-text">' +
      escHtml(cfg.welcome)
        .replace(/==([^=\n]+)==/g, '<span class="od-hl">$1</span>')
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>') +
      '</p>';

    if (state.messages.length === 0 && cfg.quickPrompts.length > 0) {
      var starters = document.createElement('div');
      starters.className = 'od-starters';
      cfg.quickPrompts.slice(0, 4).forEach(function (q) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'od-starter';
        btn.innerHTML =
          '<span>' +
          escHtml(q) +
          '</span><span style="color:#94A3B8;font-size:14px;">›</span>';
        btn.addEventListener('click', function () {
          sendMessage(q);
        });
        starters.appendChild(btn);
      });
      welcome.appendChild(starters);
    }
    els.body.appendChild(welcome);

    // Render messages
    state.messages.forEach(function (msg) {
      if (msg.kind === 'lead_card') {
        els.body.appendChild(renderLeadCardNode(msg));
        return;
      }
      if (msg.kind === 'hotline_card') {
        els.body.appendChild(renderHotlineCardNode(msg));
        return;
      }

      var row = document.createElement('div');
      row.className = 'od-msg-row ' + (msg.sender === 'visitor' ? 'is-user' : 'is-ai');

      if (msg.streaming && !msg.content) {
        var typing = document.createElement('div');
        typing.className = 'od-typing';
        typing.innerHTML =
          '<span class="od-dots"><span></span><span></span><span></span></span><span>' +
          escHtml(msg.statusText || cfg.personaName + '正在输入…') +
          '</span>';
        row.appendChild(typing);
        els.activeStreamMsgId = msg.id;
        els.activeStreamRow = row;
      } else {
        var bubble = document.createElement('div');
        bubble.className = 'od-bubble';
        bubble.innerHTML =
          msg.sender === 'visitor' ? escHtml(msg.content).replace(/\n/g, '<br/>') : renderMarkdown(msg.content);
        row.appendChild(bubble);
        if (msg.streaming) {
          els.activeStreamMsgId = msg.id;
          els.activeStreamRow = row;
        }

        if (msg.sender === 'ai' && !msg.streaming) {
          if (cfg.showCitations && Array.isArray(msg.citations) && msg.citations.length > 0) {
            var cites = document.createElement('div');
            cites.className = 'od-cites';
            msg.citations.slice(0, 3).forEach(function (ct) {
              var pill = document.createElement('span');
              pill.className = 'od-cite-pill';
              pill.textContent = '参考：' + String(ct.title || '').replace(/[《》]/g, '');
              cites.appendChild(pill);
            });
            row.appendChild(cites);
          }

          var meta = document.createElement('div');
          meta.className = 'od-msg-meta';

          var copyBtn = document.createElement('button');
          copyBtn.type = 'button';
          copyBtn.className = 'od-meta-btn';
          copyBtn.textContent = '复制';
          copyBtn.addEventListener('click', function () {
            copyText(msg.content, copyBtn);
          });
          meta.appendChild(copyBtn);

          if (state.conversationId) {
            var upBtn = document.createElement('button');
            upBtn.type = 'button';
            upBtn.className = 'od-meta-btn' + (msg.feedback === 'up' ? ' is-active' : '');
            upBtn.textContent = '👍';
            upBtn.title = '有帮助';
            upBtn.addEventListener('click', function () {
              submitFeedback(msg, true);
            });
            meta.appendChild(upBtn);

            var downBtn = document.createElement('button');
            downBtn.type = 'button';
            downBtn.className = 'od-meta-btn' + (msg.feedback === 'down' ? ' is-active' : '');
            downBtn.textContent = '👎';
            downBtn.title = '需改进';
            downBtn.addEventListener('click', function () {
              submitFeedback(msg, false);
            });
            meta.appendChild(downBtn);
          }
          row.appendChild(meta);
        }
      }
      els.body.appendChild(row);
    });

    // Follow-up chips after latest AI message
    if (!state.sending && state.followups.length > 0) {
      var fuWrap = document.createElement('div');
      fuWrap.className = 'od-followups';
      state.followups.slice(0, 3).forEach(function (q) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'od-followup-chip';
        chip.textContent = q;
        chip.addEventListener('click', function () {
          if (/(?:^预约|留电|留手机|回电|免费诊断)/.test(q) && !state.leadCaptured) {
            openInlineLeadCard('quick_button');
          } else {
            sendMessage(q);
          }
        });
        fuWrap.appendChild(chip);
      });
      els.body.appendChild(fuWrap);
    }

    scrollToBottom(Boolean(forceScroll || wasNearBottom));
  }

  function updateActiveStreamInPlace(aiMsg) {
    var cfg = getConfig();
    if (!els.activeStreamRow || els.activeStreamMsgId !== aiMsg.id) {
      renderMessages(false);
      return;
    }
    var wasNearBottom = isNearBottom();
    if (!aiMsg.content) {
      var typingEl = els.activeStreamRow.querySelector('.od-typing');
      if (typingEl) {
        var spans = typingEl.querySelectorAll('span');
        if (spans.length > 0) {
          spans[spans.length - 1].textContent = aiMsg.statusText || cfg.personaName + '正在输入…';
        }
      }
    } else {
      var bubble = els.activeStreamRow.querySelector('.od-bubble');
      if (!bubble) {
        els.activeStreamRow.innerHTML = '';
        bubble = document.createElement('div');
        bubble.className = 'od-bubble';
        els.activeStreamRow.appendChild(bubble);
      }
      bubble.innerHTML = renderMarkdown(aiMsg.content);
    }
    scrollToBottom(wasNearBottom);
  }

  function submitFeedback(msg, helpful) {
    msg.feedback = helpful ? 'up' : 'down';
    renderMessages(false);
    if (!state.conversationId) return;
    fetch(API_BASE + '/widget/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        siteKey: siteKey,
        conversationId: state.conversationId,
        messageId: msg.messageId || undefined,
        helpful: helpful,
      }),
    }).catch(function () {});
  }

  function openInlineLeadCard(channel) {
    if (state.leadCaptured) {
      state.messages.push({
        id: 'already_' + Date.now(),
        kind: 'text',
        sender: 'ai',
        content:
          '我已经收到您的联系方式（' +
          (state.leadSubmittedPhone || '已登记') +
          '）了，顾问正在为您安排回电，无需重复提交。',
      });
      renderMessages(true);
      return;
    }
    // Avoid duplicating an unsubmitted lead card if the last item is already one
    var last = state.messages[state.messages.length - 1];
    if (last && last.kind === 'lead_card') {
      scrollToBottom(true);
      return;
    }
    state.messages.push({
      id: 'lead_card_' + Date.now(),
      kind: 'lead_card',
      captureChannel: channel || 'inline_card',
    });
    saveSessionHistoryIfEnabled();
    renderMessages(true);
  }

  function handleQuickAction(action) {
    if (!action) return;
    if (action.actionType === 'instant_reply') {
      if (action.phoneNumber) {
        state.messages.push({
          id: 'hotline_' + Date.now(),
          kind: 'hotline_card',
          phoneNumber: action.phoneNumber,
          serviceHours: action.serviceHours || '',
          content: action.payload || '',
        });
      } else {
        state.messages.push({
          id: 'inst_' + Date.now(),
          kind: 'text',
          sender: 'ai',
          content: action.payload || '您好，请问有什么可以帮您？',
        });
      }
      saveSessionHistoryIfEnabled();
      renderMessages(true);
      return;
    }
    if (action.actionType === 'open_lead_card') {
      openInlineLeadCard('quick_button');
      return;
    }
    if (action.actionType === 'open_link') {
      var href = safeUrl(action.payload);
      if (href !== '#') window.open(href, '_blank', 'noopener,noreferrer');
      return;
    }
    sendMessage(action.payload || action.label);
  }

  function sendMessage(rawText) {
    var text = String(rawText || '').trim();
    if (!text || state.sending) return;

    var cfg = getConfig();
    state.sending = true;
    state.followups = [];
    if (els.input) {
      els.input.value = '';
      els.input.style.height = '40px';
    }
    updateSendButton();

    state.messages.push({
      id: 'u_' + Date.now(),
      kind: 'text',
      sender: 'visitor',
      content: text,
    });

    var aiMsg = {
      id: 'a_' + Date.now(),
      kind: 'text',
      sender: 'ai',
      content: '',
      streaming: true,
      statusText: cfg.personaName + '正在输入…',
      citations: [],
    };
    state.messages.push(aiMsg);
    renderMessages(true);

    var body = {
      siteKey: siteKey,
      message: text,
      conversationId: state.conversationId || undefined,
      visitorUid: visitorUid,
      currentUrl: window.location.href,
      entryChannel: 'widget_embedded',
      visitorName: (state.userInfo && state.userInfo.name) || '网页访客',
      visitorEmail: (state.userInfo && state.userInfo.email) || 'guest@visitor.local',
      externalUserId:
        (state.userInfo && (state.userInfo.userId || state.userInfo.id)) || undefined,
      hmac: (state.userInfo && state.userInfo.hmac) || undefined,
      timestamp: (state.userInfo && state.userInfo.timestamp) || undefined,
    };

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var reqToken = controller || { id: Date.now() + Math.random() };
    state.activeAbort = reqToken;
    var isStale = function () {
      return state.activeAbort !== reqToken || state.bootStatus === 'destroyed';
    };

    var finalize = function (doneData) {
      if (isStale()) return;
      state.sending = false;
      state.activeAbort = null;
      aiMsg.streaming = false;
      if (doneData.conversationId) state.conversationId = doneData.conversationId;
      if (doneData.syncToken) state.syncToken = doneData.syncToken;
      if (doneData.status) state.convStatus = doneData.status;
      if (doneData.messageId) {
        aiMsg.messageId = doneData.messageId;
        state.knownMsgIds[doneData.messageId] = true;
      }
      if (doneData.reply) aiMsg.content = doneData.reply;
      aiMsg.citations = Array.isArray(doneData.citations) ? doneData.citations : [];
      if (doneData.leadCaptured) {
        state.leadCaptured = true;
        if (doneData.detectedLead && doneData.detectedLead.phone) {
          var p = doneData.detectedLead.phone;
          state.leadSubmittedPhone = p.slice(0, 3) + '****' + p.slice(-4);
        } else if (doneData.detectedLead && doneData.detectedLead.wechat) {
          state.leadSubmittedPhone = doneData.detectedLead.wechat;
        }
      }
      state.followups = Array.isArray(doneData.followups) ? doneData.followups : [];
      if (doneData.showLeadCard && !state.leadCaptured) {
        state.messages.push({
          id: 'lead_card_' + Date.now(),
          kind: 'lead_card',
          captureChannel: 'inline_card',
        });
      }
      saveSessionHistoryIfEnabled();
      updateSendButton();
      renderMessages(false);
      if (state.convStatus === 'human_active' || state.convStatus === 'handoff_pending') {
        scheduleHumanSync(false);
      }
    };

    var timeoutId = setTimeout(function () {
      if (controller && !isStale()) controller.abort();
    }, 45000);

    var processSseBlock = function (block) {
      if (isStale()) return true;
      var ev = 'message';
      var lines = block.split('\n');
      var dataLines = [];
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].indexOf('event:') === 0) ev = lines[i].slice(6).trim();
        else if (lines[i].indexOf('data:') === 0) dataLines.push(lines[i].slice(5).trim());
      }
      var dataStr = dataLines.join('\n');
      if (!dataStr) return false;
      try {
        var obj = JSON.parse(dataStr);
        if (ev === 'meta') {
          if (obj.conversationId) state.conversationId = obj.conversationId;
          if (obj.syncToken) state.syncToken = obj.syncToken;
          if (obj.leadCaptured) state.leadCaptured = true;
        } else if (ev === 'status') {
          aiMsg.statusText = obj.text || cfg.personaName + '正在输入…';
          updateActiveStreamInPlace(aiMsg);
        } else if (ev === 'delta') {
          aiMsg.content += obj.text || '';
          updateActiveStreamInPlace(aiMsg);
        } else if (ev === 'done') {
          finalize(obj);
          return true;
        }
      } catch (_) {}
      return false;
    };

    fetch(API_BASE + '/widget/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller ? controller.signal : undefined,
    })
      .then(function (resp) {
        if (isStale()) {
          clearTimeout(timeoutId);
          return;
        }
        if (resp.status === 429 || resp.status === 403 || resp.status === 400) {
          return resp
            .json()
            .catch(function () {
              return {};
            })
            .then(function (errBody) {
              clearTimeout(timeoutId);
              finalize({
                reply:
                  (errBody && errBody.message) ||
                  (resp.status === 429
                    ? '您的消息发送太快了，请稍等片刻再继续咨询。'
                    : '当前站点暂未开放对话服务，请稍后再试。'),
              });
            });
        }
        if (!resp.ok || !resp.body || typeof resp.body.getReader !== 'function') {
          return fetch(API_BASE + '/widget/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: controller ? controller.signal : undefined,
          })
            .then(function (r2) {
              return r2.json().then(function (d2) {
                clearTimeout(timeoutId);
                if (!r2.ok) {
                  throw new Error((d2 && d2.message) || 'chat failed');
                }
                return d2;
              });
            })
            .then(finalize);
        }

        var reader = resp.body.getReader();
        var decoder = new TextDecoder('utf-8');
        var buf = '';
        var gotDone = false;

        function pump() {
          return reader.read().then(function (chunk) {
            if (isStale()) {
              clearTimeout(timeoutId);
              try {
                reader.cancel();
              } catch (_) {}
              return;
            }
            if (chunk.done) {
              clearTimeout(timeoutId);
              if (buf.trim() && !gotDone) {
                gotDone = processSseBlock(buf.trim()) || gotDone;
              }
              if (!gotDone) {
                finalize({ reply: aiMsg.content || '您好，请问还有什么可以帮您？' });
              }
              return;
            }
            buf += decoder.decode(chunk.value, { stream: true });
            var idx = buf.indexOf('\n\n');
            while (idx !== -1) {
              var block = buf.slice(0, idx).trim();
              buf = buf.slice(idx + 2);
              idx = buf.indexOf('\n\n');
              if (!block) continue;
              if (processSseBlock(block)) gotDone = true;
            }
            return pump();
          });
        }
        return pump();
      })
      .catch(function (err) {
        clearTimeout(timeoutId);
        if (isStale()) return;
        finalize({
          reply:
            (err && err.message && err.message !== 'Failed to fetch' && err.name !== 'AbortError')
              ? err.message
              : '网络稍微有点波动，我刚刚没完全收到您的消息，您可以再发一次，或点击下方按钮直接联系我们。',
        });
      });
  }

  function updateSendButton() {
    if (!els.sendBtn || !els.input) return;
    els.sendBtn.disabled = state.sending || !els.input.value.trim();
  }

  function setOpen(next) {
    state.open = Boolean(next);
    state.pendingOpen = state.open;
    if (state.open && state.proactiveTimer) {
      clearTimeout(state.proactiveTimer);
      state.proactiveTimer = null;
    }
    if (state.open && els.proactiveSlot) {
      els.proactiveSlot.innerHTML = '';
    }
    if (els.panel) {
      els.panel.classList.toggle('is-hidden', !state.open);
    }
    if (els.launcherWrap) {
      els.launcherWrap.style.display = state.open ? 'none' : 'flex';
    }
    if (state.open && state.mounted) {
      renderMessages(true);
      setTimeout(function () {
        if (els.input) els.input.focus();
      }, 120);
    }
  }

  function resetChat() {
    stopHumanSync();
    if (state.activeAbort && typeof state.activeAbort.abort === 'function') {
      try {
        state.activeAbort.abort();
      } catch (_) {}
    }
    state.activeAbort = null;
    state.sending = false;
    state.conversationId = null;
    state.syncToken = '';
    state.convStatus = 'ai_active';
    state.knownMsgIds = {};
    state.leadCaptured = false;
    state.leadSubmittedPhone = '';
    state.messages = [];
    state.followups = [];
    state.unreadNewReply = false;
    updateJumpPill();
    updateSendButton();
    saveSessionHistoryIfEnabled();
    if (state.mounted) renderMessages(true);
  }

  function shutdownSession() {
    state.userInfo = null;
    try {
      window.sessionStorage.removeItem('omnidesk_sess_' + siteKey);
    } catch (_) {}
    resetChat();
    setOpen(false);
  }

  function destroyWidget() {
    state.bootStatus = 'destroyed';
    stopHumanSync();
    if (state.bootstrapRetryTimer) {
      clearTimeout(state.bootstrapRetryTimer);
      state.bootstrapRetryTimer = null;
    }
    if (state.bootstrapAbort && typeof state.bootstrapAbort.abort === 'function') {
      try {
        state.bootstrapAbort.abort();
      } catch (_) {}
    }
    state.bootstrapAbort = null;
    if (state.activeAbort && typeof state.activeAbort.abort === 'function') {
      try {
        state.activeAbort.abort();
      } catch (_) {}
    }
    state.activeAbort = null;
    if (state.proactiveTimer) {
      clearTimeout(state.proactiveTimer);
      state.proactiveTimer = null;
    }
    if (spaCleanup) {
      spaCleanup();
      spaCleanup = null;
    }
    if (escListener) {
      window.removeEventListener('keydown', escListener);
      escListener = null;
    }
    if (host && host.parentNode) {
      host.parentNode.removeChild(host);
    }
    host = null;
    shadow = null;
    els = {};
    state.mounted = false;
    window.__OMNIDESK_WIDGET_LOADED__ = false;
  }

  function checkProactiveRules() {
    if (state.open || state.proactiveDismissed || !els.proactiveSlot) return;
    var cfg = getConfig();
    var rawPath = (window.location.pathname || '/') + (window.location.search || '') + (window.location.hash || '');
    var pathname = rawPath;
    try {
      pathname = decodeURIComponent(rawPath);
    } catch (_) {}
    var matched = null;
    for (var i = 0; i < cfg.proactiveRules.length; i++) {
      var r = cfg.proactiveRules[i];
      if (!r || r.enabled === false) continue;
      var pat = r.path || r.pathPattern || '';
      if (pat && pathname.indexOf(pat) !== -1) {
        matched = r;
        break;
      }
    }
    if (state.proactiveTimer) clearTimeout(state.proactiveTimer);
    els.proactiveSlot.innerHTML = '';
    if (!matched) return;
    var rawSec = matched.dwellSec !== undefined ? matched.dwellSec : matched.dwellSeconds;
    var delayMs = Math.max(2, Number(rawSec != null ? rawSec : 12)) * 1000;
    state.proactiveTimer = setTimeout(function () {
      if (state.open || state.proactiveDismissed) return;
      var card = document.createElement('div');
      card.className = 'od-proactive';
      card.innerHTML =
        '<div class="od-proactive-head"><span>' +
        escHtml(cfg.personaName) +
        ' · ' +
        escHtml(cfg.personaTitle) +
        '</span><button type="button" class="od-proactive-x" aria-label="关闭">×</button></div>' +
        '<div class="od-proactive-body">' +
        escHtml(matched.message || cfg.welcome) +
        '</div>';
      card.querySelector('.od-proactive-x').addEventListener('click', function (e) {
        e.stopPropagation();
        state.proactiveDismissed = true;
        els.proactiveSlot.innerHTML = '';
      });
      card.addEventListener('click', function () {
        els.proactiveSlot.innerHTML = '';
        handleUserOpenTrigger();
      });
      els.proactiveSlot.appendChild(card);
    }, delayMs);
  }

  function sendHeartbeatPing() {
    var now = Date.now();
    if (now - state.lastPingAt < 15000) return;
    state.lastPingAt = now;
    try {
      fetch(API_BASE + '/widget/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteKey: siteKey,
          pageUrl: window.location.href,
          sdkVersion: SDK_VERSION,
        }),
        keepalive: true,
      }).catch(function () {});
    } catch (_) {}
  }

  function mountUi() {
    if (state.bootStatus === 'destroyed') return;
    if (!ensureShadowHost()) return;
    state.mounted = true;
    var cfg = getConfig();
    var brand = cfg.themeColor || '#0F62FE';
    var brandDark = darkenHex(brand, 26);
    var brandSoft = hexToRgba(brand, 0.09);

    shadow.innerHTML = '';
    var style = document.createElement('style');
    style.textContent = buildStyles(brand, brandDark, brandSoft, cfg.position);
    shadow.appendChild(style);

    // Launcher + Proactive bubble container
    var launcherWrap = document.createElement('div');
    launcherWrap.className = 'od-launcher-wrap';
    var proactiveSlot = document.createElement('div');
    launcherWrap.appendChild(proactiveSlot);

    var launcher = document.createElement('button');
    launcher.type = 'button';
    launcher.className = 'od-launcher';
    launcher.innerHTML =
      '<span class="od-launcher-ava">' +
      avatarMarkup(cfg.personaAvatar, cfg.personaName) +
      '<span class="od-launcher-dot"></span></span>' +
      '<span>咨询 ' +
      escHtml(cfg.personaName) +
      '</span>';
    launcher.addEventListener('click', function () {
      handleUserOpenTrigger();
    });
    launcherWrap.appendChild(launcher);
    shadow.appendChild(launcherWrap);

    // Chat Panel
    var panel = document.createElement('section');
    panel.className = 'od-panel is-hidden';
    panel.setAttribute('aria-label', cfg.personaName);

    var header = document.createElement('header');
    header.className = 'od-header';
    header.innerHTML =
      '<div class="od-header-left">' +
      '<div class="od-ava">' +
      avatarMarkup(cfg.personaAvatar, cfg.personaName) +
      '<span class="od-online-dot"></span></div>' +
      '<div class="od-title-wrap">' +
      '<div class="od-title">' +
      escHtml(cfg.personaName) +
      ' · ' +
      escHtml(cfg.personaTitle) +
      '</div>' +
      '<div class="od-sub"><span>在线 · 通常几秒内回复</span></div>' +
      '</div></div>' +
      '<div class="od-header-actions">' +
      (cfg.chatPage && cfg.chatPage.showPopoutButtonInWidget && cfg.chatPage.targetUrl && !forceEmbedded
        ? '<button type="button" class="od-icon-btn" data-act="popout" title="在独立大窗继续对话">' +
          '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg></button>'
        : '') +
      '<button type="button" class="od-icon-btn" data-act="reset" title="开启新对话">' +
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg></button>' +
      '<button type="button" class="od-icon-btn" data-act="expand" title="切换窗口宽度">' +
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg></button>' +
      '<button type="button" class="od-icon-btn" data-act="close" title="收起窗口">' +
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>' +
      '</div>';

    var popoutBtn = header.querySelector('[data-act="popout"]');
    if (popoutBtn) {
      popoutBtn.addEventListener('click', function () {
        openStandaloneChat({ entry: 'widget_popout' });
      });
    }
    header.querySelector('[data-act="reset"]').addEventListener('click', resetChat);
    header.querySelector('[data-act="expand"]').addEventListener('click', function () {
      state.expanded = !state.expanded;
      panel.classList.toggle('is-expanded', state.expanded);
    });
    header.querySelector('[data-act="close"]').addEventListener('click', function () {
      setOpen(false);
    });

    var bodyWrap = document.createElement('div');
    bodyWrap.className = 'od-body-wrap';

    var body = document.createElement('div');
    body.className = 'od-body';
    body.setAttribute('aria-live', 'polite');
    body.addEventListener('scroll', function () {
      if (isNearBottom() && state.unreadNewReply) {
        state.unreadNewReply = false;
        updateJumpPill();
      }
    });

    var jumpBtn = document.createElement('button');
    jumpBtn.type = 'button';
    jumpBtn.className = 'od-jump-btn';
    jumpBtn.textContent = '↓ 有新回复';
    jumpBtn.style.display = 'none';
    jumpBtn.addEventListener('click', function () {
      scrollToBottom(true);
    });

    bodyWrap.appendChild(body);
    bodyWrap.appendChild(jumpBtn);

    panel.appendChild(header);
    panel.appendChild(bodyWrap);

    // Quick Action Buttons Strip
    if (cfg.quickActions.length > 0) {
      var quickBar = document.createElement('div');
      quickBar.className = 'od-quick-bar';
      cfg.quickActions.forEach(function (act) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className =
          'od-quick-chip' + (act.actionType === 'open_lead_card' ? ' is-highlight' : '');
        chip.innerHTML = actionIconSvg(act.icon) + '<span>' + escHtml(act.label) + '</span>';
        chip.addEventListener('click', function () {
          handleQuickAction(act);
        });
        quickBar.appendChild(chip);
      });
      panel.appendChild(quickBar);
    }

    // Composer
    var composer = document.createElement('div');
    composer.className = 'od-composer';
    var textarea = document.createElement('textarea');
    textarea.className = 'od-textarea';
    textarea.rows = 1;
    textarea.placeholder = '输入您想咨询的问题，按 Enter 发送…';
    textarea.addEventListener('input', function () {
      textarea.style.height = '40px';
      textarea.style.height = Math.min(110, textarea.scrollHeight) + 'px';
      updateSendButton();
    });
    textarea.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        sendMessage(textarea.value);
      }
    });

    var sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.className = 'od-send-btn';
    sendBtn.disabled = true;
    sendBtn.setAttribute('aria-label', '发送');
    sendBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>';
    sendBtn.addEventListener('click', function () {
      sendMessage(textarea.value);
    });

    composer.appendChild(textarea);
    composer.appendChild(sendBtn);
    panel.appendChild(composer);
    shadow.appendChild(panel);

    els = {
      launcherWrap: launcherWrap,
      proactiveSlot: proactiveSlot,
      panel: panel,
      body: body,
      jumpBtn: jumpBtn,
      input: textarea,
      sendBtn: sendBtn,
      activeStreamMsgId: null,
      activeStreamRow: null,
    };

    if (!escListener) {
      escListener = function (e) {
        if (e.key === 'Escape' && state.open) {
          setOpen(false);
        }
      };
      window.addEventListener('keydown', escListener);
    }

    restoreSessionHistoryIfEnabled();
    renderMessages(true);
    // Iron rule: autoOpen NEVER forces page redirect/popup in standalone_redirect mode
    if ((state.pendingOpen || autoOpen) && resolveEffectiveOpenAction() === 'embedded') {
      setOpen(true);
    } else {
      checkProactiveRules();
    }

    // SPA route tracking (pushState + replaceState + popstate + hashchange)
    if (cfg.spaTracking && !window.__OMNIDESK_SPA_HOOKED__) {
      window.__OMNIDESK_SPA_HOOKED__ = true;
      var notifyRoute = function () {
        if (window.location.href !== state.lastUrl) {
          state.lastUrl = window.location.href;
          checkProactiveRules();
          sendHeartbeatPing();
        }
      };
      var origPush = history.pushState;
      var origReplace = history.replaceState;
      history.pushState = function () {
        origPush.apply(history, arguments);
        notifyRoute();
      };
      history.replaceState = function () {
        origReplace.apply(history, arguments);
        notifyRoute();
      };
      window.addEventListener('popstate', notifyRoute);
      window.addEventListener('hashchange', notifyRoute);
      spaCleanup = function () {
        history.pushState = origPush;
        history.replaceState = origReplace;
        window.removeEventListener('popstate', notifyRoute);
        window.removeEventListener('hashchange', notifyRoute);
        window.__OMNIDESK_SPA_HOOKED__ = false;
      };
    }
  }

  // Expose public SDK API (Intercom / Crisp style)
  window.OmniDesk = {
    version: SDK_VERSION,
    open: function () {
      handleUserOpenTrigger();
    },
    openStandalone: function (opts) {
      return openStandaloneChat(opts || { entry: 'widget_redirect' });
    },
    close: function () {
      setOpen(false);
    },
    toggle: function () {
      setOpen(!state.open);
    },
    reset: resetChat,
    identify: function (info) {
      state.userInfo = info || null;
    },
    setUser: function (info) {
      state.userInfo = info || null;
    },
    shutdown: shutdownSession,
    destroy: destroyWidget,
    status: function () {
      return {
        ready: state.bootStatus === 'ready',
        bootStatus: state.bootStatus,
        error: state.bootError,
        siteKey: siteKey,
        sdkVersion: SDK_VERSION,
        open: state.open,
        conversationId: state.conversationId,
      };
    },
  };

  // Bootstrap from backend with single transient retry and clean failure handling
  function runBootstrap(attempt) {
    if (state.bootStatus === 'destroyed') return;
    var bootCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    state.bootstrapAbort = bootCtrl;
    var qs =
      'siteKey=' +
      encodeURIComponent(siteKey) +
      '&sdkVersion=' +
      encodeURIComponent(SDK_VERSION) +
      '&pageUrl=' +
      encodeURIComponent(window.location.href.slice(0, 600));

    fetch(API_BASE + '/widget/bootstrap?' + qs, {
      signal: bootCtrl ? bootCtrl.signal : undefined,
    })
      .then(function (r) {
        if (state.bootStatus === 'destroyed') return null;
        if (r.status === 403) {
          return r
            .json()
            .catch(function () {
              return {};
            })
            .then(function (errBody) {
              if (state.bootStatus === 'destroyed') return null;
              state.bootStatus = 'blocked';
              state.bootError = (errBody && errBody.message) || 'Origin not allowed';
              console.warn('[OmniDesk] Widget blocked by domain policy:', state.bootError);
              return null;
            });
        }
        if (r.status === 404) {
          state.bootStatus = 'invalid';
          state.bootError = 'Invalid siteKey';
          console.warn('[OmniDesk] Site not found for siteKey:', siteKey);
          return null;
        }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (cfg) {
        if (!cfg || state.bootStatus === 'destroyed') return;
        if (cfg.status === 'paused') {
          state.bootStatus = 'paused';
          state.bootError = 'Site is paused';
          console.info('[OmniDesk] Widget is currently paused by site admin.');
          return;
        }
        state.config = cfg;
        state.bootStatus = 'ready';
        state.bootError = null;
        runWhenBodyReady(mountUi);
      })
      .catch(function (err) {
        if (state.bootStatus === 'destroyed') return;
        if (attempt < 1) {
          state.bootstrapRetryTimer = setTimeout(function () {
            state.bootstrapRetryTimer = null;
            runBootstrap(attempt + 1);
          }, 1500);
          return;
        }
        state.bootStatus = 'error';
        state.bootError = err && err.message ? err.message : 'Bootstrap network error';
        console.warn('[OmniDesk] Bootstrap failed (widget hidden to protect host page):', state.bootError);
      });
  }

  runBootstrap(0);
})();
