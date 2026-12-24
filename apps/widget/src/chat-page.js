(function () {
  if (typeof window === 'undefined' || !window.__OMNIDESK_CHAT_BOOT__) return;

  var BOOT = window.__OMNIDESK_CHAT_BOOT__;
  var API_BASE = String(BOOT.apiBase || (window.location.origin + '/api/v1')).replace(/\/+$/, '');
  var SITE_KEY = String(BOOT.siteKey || '');
  var CFG = BOOT.chatPageConfig || {};
  var MKT = BOOT.marketingConfig || {};
  var CTX = BOOT.context || {};
  var SIDEBAR_FAQS = Array.isArray(BOOT.sidebarFaqs) ? BOOT.sidebarFaqs : [];

  // Immediately strip one-time ?ticket= from address bar to prevent accidental sharing
  if (CTX.hadTicket && window.history && typeof window.history.replaceState === 'function') {
    try {
      var cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('ticket');
      window.history.replaceState({}, '', cleanUrl.pathname + (cleanUrl.search || '') + (cleanUrl.hash || ''));
    } catch (_) {}
  }

  // Cross-domain visitorUid reconciliation
  function resolveVisitorUid() {
    var key = 'omnidesk_vid_' + SITE_KEY;
    var incoming = String(CTX.visitorUid || '').trim();
    if (incoming && incoming.length >= 6) {
      try {
        window.localStorage.setItem(key, incoming);
      } catch (_) {}
      return incoming;
    }
    try {
      var existing = window.localStorage.getItem(key);
      if (existing && existing.length >= 8) return existing;
      var created = 'vid_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
      window.localStorage.setItem(key, created);
      return created;
    } catch (_) {
      return 'vid_mem_' + Math.random().toString(36).slice(2, 10);
    }
  }

  var VISITOR_UID = resolveVisitorUid();
  var EFFECTIVE_SOURCE_URL = CTX.fromUrl || window.location.href;
  var ENTRY_CHANNEL = CTX.entryChannel || 'standalone_direct';

  // ---- Color & Contrast Helpers ----
  function parseHex(hex) {
    var clean = String(hex || '#0F62FE').replace('#', '');
    if (clean.length === 3) clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    var n = parseInt(clean, 16);
    if (isNaN(n)) return [15, 98, 254];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function hexToRgba(hex, alpha) {
    var rgb = parseHex(hex);
    return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + alpha + ')';
  }

  function darkenHex(hex, amount) {
    var rgb = parseHex(hex);
    var r = Math.max(0, rgb[0] - amount);
    var g = Math.max(0, rgb[1] - amount);
    var b = Math.max(0, rgb[2] - amount);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function contrastForeground(hex) {
    var rgb = parseHex(hex);
    var yiq = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000;
    return yiq >= 195 ? '#111827' : '#FFFFFF';
  }

  var brandColor = CFG.headerColor || BOOT.themeColor || '#0F62FE';
  document.documentElement.style.setProperty('--od-brand', brandColor);
  document.documentElement.style.setProperty('--od-brand-dark', darkenHex(brandColor, 20));
  document.documentElement.style.setProperty('--od-brand-soft', hexToRgba(brandColor, 0.09));
  document.documentElement.style.setProperty('--od-header-fg', contrastForeground(brandColor));

  // ---- Safe Formatting Helpers ----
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
    if (trimmed.indexOf('/api/v1/public/site-assets/') === 0) return trimmed;
    return '#';
  }

  function renderRichText(raw) {
    var text = escHtml(raw || '');
    text = text.replace(/(\d)\*{4}(\d)/g, '$1&#42;&#42;&#42;&#42;$2');
    // Inline code
    text = text.replace(/`([^`\n]+)`/g, '<code class="od-code">$1</code>');
    // Red/accent highlight ==text== (matches screenshot emphasis)
    text = text.replace(/==([^=\n]+)==/g, '<span class="od-hl">$1</span>');
    // Bold
    text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    // Safe markdown links
    text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (_, label, url) {
      var href = safeUrl(url.replace(/&amp;/g, '&'));
      if (href === '#') return label;
      var target = href.indexOf('http') === 0 ? ' target="_blank" rel="noopener noreferrer"' : '';
      return '<a class="od-link" href="' + escHtml(href) + '"' + target + '>' + label + '</a>';
    });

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

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function formatFullTime(d) {
    var dt = d instanceof Date ? d : new Date(d || Date.now());
    return (
      dt.getFullYear() +
      '-' +
      pad2(dt.getMonth() + 1) +
      '-' +
      pad2(dt.getDate()) +
      ' ' +
      pad2(dt.getHours()) +
      ':' +
      pad2(dt.getMinutes()) +
      ':' +
      pad2(dt.getSeconds())
    );
  }

  function formatShortTime(d) {
    var dt = d instanceof Date ? d : new Date(d || Date.now());
    return '今天 ' + pad2(dt.getHours()) + ':' + pad2(dt.getMinutes()) + ':' + pad2(dt.getSeconds());
  }

  // ---- Gentle Web Audio Notification Chime (Zero external audio files) ----
  var soundPrefKey = 'omnidesk_chat_sound_' + SITE_KEY;
  var soundEnabled = CFG.soundEnabledDefault !== false;
  try {
    var savedSound = window.localStorage.getItem(soundPrefKey);
    if (savedSound === '0') soundEnabled = false;
    if (savedSound === '1') soundEnabled = true;
  } catch (_) {}

  function playChime() {
    if (!soundEnabled) return;
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      var ctx = new AudioCtx();
      var now = ctx.currentTime;
      var freqs = [587.33, 880]; // soft D5 -> A5
      freqs.forEach(function (f, idx) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + idx * 0.11);
        gain.gain.setValueAtTime(0.001, now + idx * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.11 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 0.24);
      });
      setTimeout(function () {
        ctx.close().catch(function () {});
      }, 600);
    } catch (_) {}
  }

  var baseDocTitle = document.title;
  var titleFlashTimer = null;

  function notifyIncomingMessage() {
    playChime();
    if (document.hidden && !titleFlashTimer) {
      var toggle = false;
      titleFlashTimer = setInterval(function () {
        document.title = toggle ? baseDocTitle : '【新消息】' + baseDocTitle;
        toggle = !toggle;
      }, 900);
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && titleFlashTimer) {
      clearInterval(titleFlashTimer);
      titleFlashTimer = null;
      document.title = baseDocTitle;
    }
    if (!document.hidden && (state.convStatus === 'human_active' || state.convStatus === 'handoff_pending')) {
      scheduleHumanSync(true);
    }
  });

  // ---- Toast ----
  var toastEl = document.createElement('div');
  toastEl.className = 'od-toast';
  document.body.appendChild(toastEl);
  var toastTimer = null;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 2200);
  }

  function copyText(text, okMsg) {
    var done = function () {
      showToast(okMsg || '已复制到剪贴板');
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

  // ---- State ----
  var personaName = MKT.personaName || BOOT.siteName || '专属顾问';
  var personaTitle = MKT.personaTitle || '在线顾问';
  var leadFormCfg = MKT.leadFormConfig || {
    enabled: true,
    title: '留下您的手机号，安排专家免费沟通',
    subtitle: '仅用于本次咨询回访，信息严格保密',
    phonePlaceholder: '请输入 11 位手机号',
    askName: true,
    askWechat: false,
    submitText: '立即预约回电',
    privacyNote: '严格隐私保护 · 不会向第三方泄露',
    customFields: [],
  };
  var quickActions = Array.isArray(MKT.quickActions)
    ? MKT.quickActions.filter(function (a) {
        return a && a.enabled !== false;
      })
    : [];

  var state = {
    startedAt: new Date(),
    conversationId: null,
    syncToken: '',
    convStatus: 'ai_active',
    assigneeAgentName: null,
    leadCaptured: false,
    leadSubmittedPhone: '',
    sending: false,
    activeAbort: null,
    messages: [],
    knownMsgIds: {},
    followups: [],
    statusTipDismissed: false,
    quickStripDismissed: false,
    unreadNewReply: false,
    slideIndex: 0,
    lastSyncAt: null,
    syncTimer: null,
  };

  function seedOpeningMessage() {
    var openText = CFG.openingMessage || BOOT.welcome || '';
    if (!openText) return;
    state.messages.push({
      id: 'opening_msg',
      kind: 'text',
      sender: 'ai',
      senderLabel: personaName,
      content: openText,
      createdAt: new Date().toISOString(),
      isOpening: true,
    });
  }

  function hydrateInitialSession() {
    // 1. Highest priority: one-time handoff ticket from floating widget popout
    if (BOOT.handoffConversation && BOOT.handoffConversation.conversationId) {
      var hc = BOOT.handoffConversation;
      state.conversationId = hc.conversationId;
      state.syncToken = hc.syncToken || '';
      state.convStatus = hc.status || 'ai_active';
      state.assigneeAgentName = hc.assigneeAgentName || null;
      state.leadCaptured = Boolean(hc.leadCaptured);
      if (Array.isArray(hc.messages) && hc.messages.length > 0) {
        hc.messages.forEach(function (m) {
          state.knownMsgIds[m.id] = true;
          state.messages.push({
            id: m.id,
            messageId: m.id,
            kind: 'text',
            sender: m.sender,
            senderLabel: m.sender === 'agent' ? (hc.assigneeAgentName || '人工专家') : personaName,
            content: m.content,
            citations: m.citations || [],
            createdAt: m.createdAt,
          });
        });
        state.lastSyncAt = hc.messages[hc.messages.length - 1].createdAt;
        return;
      }
    }

    // 2. Optional session persistence if enabled on site
    if (MKT.persistVisitorHistory) {
      try {
        var raw = window.sessionStorage.getItem('omnidesk_standalone_sess_' + SITE_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.messages) && parsed.messages.length > 0) {
            state.conversationId = parsed.conversationId || null;
            state.syncToken = parsed.syncToken || '';
            state.convStatus = parsed.convStatus || 'ai_active';
            state.leadCaptured = Boolean(parsed.leadCaptured);
            state.leadSubmittedPhone = parsed.leadSubmittedPhone || '';
            state.messages = parsed.messages;
            parsed.messages.forEach(function (m) {
              if (m.messageId) state.knownMsgIds[m.messageId] = true;
            });
            return;
          }
        }
      } catch (_) {}
    }

    seedOpeningMessage();
  }

  function saveSessionIfEnabled() {
    var sk = 'omnidesk_standalone_sess_' + SITE_KEY;
    if (!MKT.persistVisitorHistory) {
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
          syncToken: state.syncToken,
          convStatus: state.convStatus,
          leadCaptured: state.leadCaptured,
          leadSubmittedPhone: state.leadSubmittedPhone,
          messages: state.messages.slice(-30),
        })
      );
    } catch (_) {}
  }

  // ---- Human Agent Real-Time Sync ----
  function stopHumanSync() {
    if (state.syncTimer) {
      clearTimeout(state.syncTimer);
      state.syncTimer = null;
    }
  }

  function scheduleHumanSync(immediate) {
    stopHumanSync();
    if (!state.conversationId || !state.syncToken) return;
    if (state.convStatus !== 'human_active' && state.convStatus !== 'handoff_pending') return;
    var delay = immediate ? 250 : document.hidden ? 10000 : 3000;
    state.syncTimer = setTimeout(pollHumanMessages, delay);
  }

  function pollHumanMessages() {
    if (!state.conversationId || !state.syncToken) return;
    var reqConvId = state.conversationId;
    var qs =
      'siteKey=' +
      encodeURIComponent(SITE_KEY) +
      '&visitorUid=' +
      encodeURIComponent(VISITOR_UID) +
      '&syncToken=' +
      encodeURIComponent(state.syncToken) +
      (state.lastSyncAt ? '&after=' + encodeURIComponent(state.lastSyncAt) : '');

    fetch(API_BASE + '/widget/conversations/' + encodeURIComponent(reqConvId) + '/messages?' + qs)
      .then(function (r) {
        if (!r.ok) return null;
        return r.json();
      })
      .then(function (data) {
        if (reqConvId !== state.conversationId) return;
        if (!data) {
          scheduleHumanSync(false);
          return;
        }
        var prevStatus = state.convStatus;
        state.convStatus = data.status || state.convStatus;
        state.assigneeAgentName = data.assigneeAgentName || state.assigneeAgentName;
        if (data.leadCaptured) state.leadCaptured = true;
        if (data.serverTime) state.lastSyncAt = data.serverTime;

        var addedAgentMsg = false;
        if (Array.isArray(data.messages)) {
          data.messages.forEach(function (m) {
            if (!m || !m.id || state.knownMsgIds[m.id]) return;
            state.knownMsgIds[m.id] = true;
            if (m.senderType === 'agent' || m.senderType === 'system') {
              state.messages.push({
                id: m.id,
                messageId: m.id,
                kind: 'text',
                sender: m.senderType,
                senderLabel: m.senderType === 'agent' ? (state.assigneeAgentName || '人工专家') : '',
                content: m.content,
                createdAt: m.createdAt,
              });
              if (m.senderType === 'agent') addedAgentMsg = true;
            }
          });
        }

        if (addedAgentMsg || prevStatus !== state.convStatus) {
          saveSessionIfEnabled();
          renderMessages(addedAgentMsg);
          updateStatusBanner();
          if (addedAgentMsg) notifyIncomingMessage();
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

  // ---- Icons ----
  var ICONS = {
    soundOn:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
    soundOff:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
    reset:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    smile:
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>',
    phone:
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/></svg>',
    spark:
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 3 1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7L12 3Z"/></svg>',
    tag:
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8Z"/><circle cx="7" cy="7" r="1.5"/></svg>',
    shield:
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/></svg>',
    link:
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    info:
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
  };

  var EMOJIS = [
    '😊', '👋', '👍', '🙏', '😄', '🤝', '💡', '📞',
    '✨', '🎉', '❤️', '👌', '🤔', '😅', '💪', '📋',
    '🚀', '🔥', '✅', '⭐', '💼', '📌', '💬', '🙌',
  ];

  // ---- Build DOM ----
  var els = {};

  function isNearBottom() {
    if (!els.messages) return true;
    return els.messages.scrollHeight - els.messages.scrollTop - els.messages.clientHeight < 100;
  }

  function scrollToBottom(force) {
    if (!els.messages) return;
    if (force || isNearBottom()) {
      els.messages.scrollTop = els.messages.scrollHeight;
      state.unreadNewReply = false;
      if (els.jumpBtn) els.jumpBtn.style.display = 'none';
    } else {
      state.unreadNewReply = true;
      if (els.jumpBtn) els.jumpBtn.style.display = 'inline-flex';
    }
  }

  function updateSendBtn() {
    if (!els.sendBtn || !els.textarea) return;
    els.sendBtn.disabled = state.sending || !els.textarea.value.trim();
  }

  function updateStatusBanner() {
    if (!els.statusBar) return;
    if (state.statusTipDismissed && state.convStatus === 'ai_active') {
      els.statusBar.style.display = 'none';
      return;
    }
    if (state.convStatus === 'human_active') {
      els.statusBar.style.display = 'inline-flex';
      els.statusBar.classList.add('is-human');
      els.statusText.textContent =
        '人工专家 ' + (state.assigneeAgentName || '在线坐席') + ' 已接入为您实时服务';
    } else if (state.convStatus === 'handoff_pending') {
      els.statusBar.style.display = 'inline-flex';
      els.statusBar.classList.remove('is-human');
      els.statusText.textContent = '正在为您协调专属人工顾问接入，期间您可继续留言或直接留电回访';
    } else if (state.convStatus === 'resolved') {
      els.statusBar.style.display = 'inline-flex';
      els.statusBar.classList.add('is-human');
      els.statusText.textContent = '本次服务已完成，如有新问题可直接发消息或点击右上角开启新对话';
    } else if (CFG.showStatusTip !== false && CFG.statusTipText) {
      els.statusBar.style.display = 'inline-flex';
      els.statusBar.classList.remove('is-human');
      els.statusText.textContent = CFG.statusTipText;
    } else {
      els.statusBar.style.display = 'none';
    }
  }

  function renderInlinePhoneSlot() {
    if (!els.inlinePhoneWrap) return;
    if (CFG.showInlinePhoneBar === false) {
      els.inlinePhoneWrap.innerHTML = '';
      return;
    }
    if (state.leadCaptured) {
      els.inlinePhoneWrap.innerHTML =
        '<div class="od-inline-phone-done">✓ 已登记回电' +
        (state.leadSubmittedPhone ? ' (' + escHtml(state.leadSubmittedPhone) + ')' : '') +
        '</div>';
      return;
    }
    els.inlinePhoneWrap.innerHTML =
      '<div class="od-inline-phone">' +
      '<input type="tel" inputmode="numeric" maxlength="18" placeholder="' +
      escHtml(CFG.inlinePhonePlaceholder || '输入电话号码') +
      '" />' +
      '<button type="button">' +
      escHtml(CFG.inlinePhoneButtonText || '电话联系') +
      '</button>' +
      '</div>';

    var input = els.inlinePhoneWrap.querySelector('input');
    var btn = els.inlinePhoneWrap.querySelector('button');
    var submitInlinePhone = function () {
      var rawPhone = (input.value || '').replace(/[\s\-+]/g, '').replace(/^86/, '');
      if (!/^1[3-9]\d{9}$/.test(rawPhone)) {
        showToast('请输入正确的 11 位手机号码');
        input.focus();
        return;
      }
      btn.disabled = true;
      btn.textContent = '提交中…';
      fetch(API_BASE + '/widget/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteKey: SITE_KEY,
          conversationId: state.conversationId || undefined,
          visitorUid: VISITOR_UID,
          phone: rawPhone,
          sourceUrl: EFFECTIVE_SOURCE_URL,
          captureChannel: 'standalone_bar',
          entryChannel: ENTRY_CHANNEL,
        }),
      })
        .then(function (r) {
          return r.json().then(function (d) {
            if (!r.ok) throw new Error(d.message || '提交失败');
            return d;
          });
        })
        .then(function (data) {
          state.leadCaptured = true;
          state.leadSubmittedPhone = data.maskedPhone || rawPhone;
          if (data.confirmText) {
            state.messages.push({
              id: 'lead_bar_ok_' + Date.now(),
              kind: 'text',
              sender: 'ai',
              senderLabel: personaName,
              content: data.confirmText,
              createdAt: new Date().toISOString(),
            });
          }
          showToast('登记成功，顾问将尽快回电联系您！');
          renderInlinePhoneSlot();
          saveSessionIfEnabled();
          renderMessages(true);
        })
        .catch(function (err) {
          btn.disabled = false;
          btn.textContent = CFG.inlinePhoneButtonText || '电话联系';
          showToast(err.message || '提交失败，请重试');
        });
    };

    btn.addEventListener('click', submitInlinePhone);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitInlinePhone();
      }
    });
  }

  function renderLeadCardNode(msg) {
    var wrap = document.createElement('div');
    wrap.className = 'od-msg-row is-ai';

    var card = document.createElement('div');
    card.className = 'od-lead-card' + (state.leadCaptured ? ' is-done' : '');

    if (state.leadCaptured) {
      card.innerHTML =
        '<div class="od-card-title" style="color:#15803D;">✓ 已收到您的预约信息</div>' +
        '<div class="od-card-sub" style="color:#166534;margin-bottom:0;">联系方式：<strong>' +
        escHtml(state.leadSubmittedPhone || '已登记') +
        '</strong><br/>' +
        escHtml(personaTitle) +
        '将在 <strong>' +
        escHtml(MKT.slaText || '10 分钟内专属专家回电') +
        '</strong> 与您联系。</div>';
      wrap.appendChild(card);
      return wrap;
    }

    var customDefs = Array.isArray(leadFormCfg.customFields) ? leadFormCfg.customFields : [];
    var customHtml = customDefs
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
          return '<select class="od-card-input" data-custom-key="' + fKey + '">' + opts + '</select>';
        }
        if (f.type === 'textarea') {
          return (
            '<textarea class="od-card-input" rows="2" style="height:auto;padding:8px 10px;resize:none;" data-custom-key="' +
            fKey +
            '" placeholder="' +
            ph +
            '"></textarea>'
          );
        }
        return (
          '<input class="od-card-input" type="' +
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
      '<div class="od-card-title">' +
      ICONS.spark +
      '<span>' +
      escHtml(leadFormCfg.title || '留下手机号，安排专家免费沟通') +
      '</span></div>' +
      '<div class="od-card-sub">' +
      escHtml(leadFormCfg.subtitle || MKT.slaText || '仅用于本次咨询回访，严格保密') +
      '</div>' +
      '<div class="od-card-fields">' +
      '<input class="od-card-input" data-field="phone" type="tel" inputmode="numeric" maxlength="18" placeholder="' +
      escHtml(leadFormCfg.phonePlaceholder || '请输入 11 位手机号') +
      '" />' +
      (leadFormCfg.askName
        ? '<input class="od-card-input" data-field="name" type="text" maxlength="30" placeholder="怎么称呼您？（选填，如：张先生/李女士）" />'
        : '') +
      (leadFormCfg.askWechat
        ? '<input class="od-card-input" data-field="wechat" type="text" maxlength="40" placeholder="微信号（选填）" />'
        : '') +
      customHtml +
      '<div class="od-card-err" style="display:none;"></div>' +
      '</div>' +
      '<button type="button" class="od-btn-primary" style="width:100%;">' +
      escHtml(leadFormCfg.submitText || '立即预约回电') +
      '</button>';

    var phoneInput = card.querySelector('[data-field="phone"]');
    var nameInput = card.querySelector('[data-field="name"]');
    var wxInput = card.querySelector('[data-field="wechat"]');
    var errEl = card.querySelector('.od-card-err');
    var submitBtn = card.querySelector('.od-btn-primary');

    submitBtn.addEventListener('click', function () {
      var rawPhone = (phoneInput && phoneInput.value ? phoneInput.value : '')
        .replace(/[\s\-+]/g, '')
        .replace(/^86/, '');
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
      submitBtn.textContent = '正在登记…';

      fetch(API_BASE + '/widget/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteKey: SITE_KEY,
          conversationId: state.conversationId || undefined,
          visitorUid: VISITOR_UID,
          phone: rawPhone || undefined,
          wechat: wxVal || undefined,
          name: nameVal || undefined,
          customFields: Object.keys(customValues).length > 0 ? customValues : undefined,
          sourceUrl: EFFECTIVE_SOURCE_URL,
          captureChannel: msg.captureChannel || 'inline_card',
          entryChannel: ENTRY_CHANNEL,
        }),
      })
        .then(function (r) {
          return r.json().then(function (d) {
            if (!r.ok) throw new Error(d.message || '提交失败');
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
              senderLabel: personaName,
              content: data.confirmText,
              createdAt: new Date().toISOString(),
            });
          }
          renderInlinePhoneSlot();
          saveSessionIfEnabled();
          renderMessages(true);
        })
        .catch(function (err) {
          submitBtn.disabled = false;
          submitBtn.textContent = leadFormCfg.submitText || '立即预约回电';
          errEl.textContent = err.message || '提交失败，请重试';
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
      '<div class="od-card-title" style="color:var(--od-brand);">' +
      ICONS.phone +
      '<span>官方咨询热线</span>' +
      (msg.serviceHours
        ? '<span style="margin-left:auto;font-size:12px;color:#64748B;font-weight:500;">' +
          escHtml(msg.serviceHours) +
          '</span>'
        : '') +
      '</div>' +
      '<div class="od-hotline-num">' +
      escHtml(msg.phoneNumber) +
      '</div>' +
      '<div class="od-card-sub">' +
      escHtml(msg.content || '欢迎致电，专属顾问为您提供 1 对 1 咨询。') +
      '</div>' +
      '<div class="od-card-btns">' +
      '<a class="od-btn-primary" href="tel:' +
      escHtml(String(msg.phoneNumber).replace(/\s+/g, '')) +
      '">' +
      ICONS.phone +
      '<span>一键拨打</span></a>' +
      '<button type="button" class="od-btn-ghost">复制号码</button>' +
      '</div>';
    card.querySelector('.od-btn-ghost').addEventListener('click', function () {
      copyText(msg.phoneNumber, '已复制热线号码 ' + msg.phoneNumber);
    });
    wrap.appendChild(card);
    return wrap;
  }

  function submitFeedback(msg, helpful) {
    msg.feedback = helpful ? 'up' : 'down';
    renderMessages(false);
    if (!state.conversationId) return;
    fetch(API_BASE + '/widget/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        siteKey: SITE_KEY,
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
        senderLabel: personaName,
        content:
          '我已收到您的联系方式（' +
          (state.leadSubmittedPhone || '已登记') +
          '），顾问正在为您安排回电，无需重复提交。',
        createdAt: new Date().toISOString(),
      });
      renderMessages(true);
      return;
    }
    var last = state.messages[state.messages.length - 1];
    if (last && last.kind === 'lead_card') {
      scrollToBottom(true);
      return;
    }
    state.messages.push({
      id: 'lead_card_' + Date.now(),
      kind: 'lead_card',
      captureChannel: channel || 'inline_card',
      createdAt: new Date().toISOString(),
    });
    saveSessionIfEnabled();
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
          createdAt: new Date().toISOString(),
        });
      } else {
        state.messages.push({
          id: 'inst_' + Date.now(),
          kind: 'text',
          sender: 'ai',
          senderLabel: personaName,
          content: action.payload || '您好，请问有什么可以帮您？',
          createdAt: new Date().toISOString(),
        });
      }
      saveSessionIfEnabled();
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

  function renderMessages(forceScroll) {
    if (!els.messages) return;
    var wasNearBottom = isNearBottom();
    els.messages.innerHTML = '';
    els.activeStreamMsgId = null;
    els.activeStreamRow = null;

    // 1. Notice Box (Pinned at top of message thread)
    if (CFG.showNoticeBanner !== false && CFG.noticeText) {
      var notice = document.createElement('div');
      notice.className = 'od-notice-box';
      notice.innerHTML = renderRichText(CFG.noticeText);
      els.messages.appendChild(notice);
    }

    // 2. Session Start Timestamp
    var ts = document.createElement('div');
    ts.className = 'od-time-pill';
    ts.textContent = formatFullTime(state.startedAt) + ' 开始沟通';
    els.messages.appendChild(ts);

    // 3. Status Banner
    var statusBar = document.createElement('div');
    statusBar.className = 'od-status-bar';
    var statusText = document.createElement('span');
    var statusClose = document.createElement('button');
    statusClose.type = 'button';
    statusClose.className = 'od-status-close';
    statusClose.textContent = '×';
    statusClose.title = '关闭提示';
    statusClose.addEventListener('click', function () {
      state.statusTipDismissed = true;
      updateStatusBanner();
    });
    statusBar.appendChild(statusText);
    statusBar.appendChild(statusClose);
    els.statusBar = statusBar;
    els.statusText = statusText;
    updateStatusBanner();
    els.messages.appendChild(statusBar);

    // 4. Messages
    state.messages.forEach(function (msg) {
      if (msg.kind === 'lead_card') {
        els.messages.appendChild(renderLeadCardNode(msg));
        return;
      }
      if (msg.kind === 'hotline_card') {
        els.messages.appendChild(renderHotlineCardNode(msg));
        return;
      }
      if (msg.sender === 'system') {
        var sRow = document.createElement('div');
        sRow.className = 'od-msg-row is-system';
        sRow.innerHTML = '<div class="od-sys-pill">' + escHtml(msg.content) + '</div>';
        els.messages.appendChild(sRow);
        return;
      }

      var isUser = msg.sender === 'visitor';
      var isAgent = msg.sender === 'agent';
      var row = document.createElement('div');
      row.className = 'od-msg-row ' + (isUser ? 'is-user' : 'is-ai');

      // Sender label + timestamp (classic high-trust chat header)
      var senderHeader = document.createElement('div');
      senderHeader.className = 'od-msg-sender';
      if (isUser) {
        senderHeader.innerHTML = '<span>' + escHtml(formatShortTime(msg.createdAt)) + '</span>';
      } else {
        senderHeader.innerHTML =
          '<span>' +
          escHtml(msg.senderLabel || personaName) +
          '</span>' +
          (isAgent ? '<span class="od-agent-badge">人工专家</span>' : '') +
          '<span>' +
          escHtml(formatShortTime(msg.createdAt)) +
          '</span>';
      }
      row.appendChild(senderHeader);

      if (msg.streaming && !msg.content) {
        var typing = document.createElement('div');
        typing.className = 'od-typing';
        typing.innerHTML =
          '<span class="od-dots"><span></span><span></span><span></span></span><span>' +
          escHtml(msg.statusText || personaName + '正在输入…') +
          '</span>';
        row.appendChild(typing);
        els.activeStreamMsgId = msg.id;
        els.activeStreamRow = row;
      } else {
        var bubble = document.createElement('div');
        bubble.className = 'od-bubble';
        bubble.innerHTML = isUser
          ? escHtml(msg.content).replace(/\n/g, '<br/>')
          : renderRichText(msg.content);
        row.appendChild(bubble);

        if (msg.streaming) {
          els.activeStreamMsgId = msg.id;
          els.activeStreamRow = row;
        }

        if (!isUser && !msg.streaming && !msg.isOpening) {
          if (MKT.showCitations && Array.isArray(msg.citations) && msg.citations.length > 0) {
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
            copyText(msg.content, '已复制回复内容');
          });
          meta.appendChild(copyBtn);

          if (state.conversationId && msg.sender === 'ai') {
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

      els.messages.appendChild(row);
    });

    // 5. Dynamic Follow-up Chips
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
      els.messages.appendChild(fuWrap);
    }

    scrollToBottom(Boolean(forceScroll || wasNearBottom));
  }

  function updateActiveStreamInPlace(aiMsg) {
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
          spans[spans.length - 1].textContent = aiMsg.statusText || personaName + '正在输入…';
        }
      }
    } else {
      var bubble = els.activeStreamRow.querySelector('.od-bubble');
      if (!bubble) {
        var typingOld = els.activeStreamRow.querySelector('.od-typing');
        if (typingOld) typingOld.remove();
        bubble = document.createElement('div');
        bubble.className = 'od-bubble';
        els.activeStreamRow.appendChild(bubble);
      }
      bubble.innerHTML = renderRichText(aiMsg.content);
    }
    scrollToBottom(wasNearBottom);
  }

  function sendMessage(rawText) {
    var text = String(rawText || '').trim();
    if (!text || state.sending) return;

    state.sending = true;
    state.followups = [];
    if (els.textarea) {
      els.textarea.value = '';
    }
    updateSendBtn();

    state.messages.push({
      id: 'u_' + Date.now(),
      kind: 'text',
      sender: 'visitor',
      content: text,
      createdAt: new Date().toISOString(),
    });

    var aiMsg = {
      id: 'a_' + Date.now(),
      kind: 'text',
      sender: 'ai',
      senderLabel: personaName,
      content: '',
      streaming: true,
      statusText: personaName + '正在输入…',
      citations: [],
      createdAt: new Date().toISOString(),
    };
    state.messages.push(aiMsg);
    renderMessages(true);

    var handoffUser = BOOT.handoffUser || {};
    var body = {
      siteKey: SITE_KEY,
      message: text,
      conversationId: state.conversationId || undefined,
      visitorUid: VISITOR_UID,
      currentUrl: EFFECTIVE_SOURCE_URL,
      entryChannel: ENTRY_CHANNEL,
      visitorName: handoffUser.name || '网页访客',
      visitorEmail: handoffUser.email || 'guest@visitor.local',
      externalUserId: handoffUser.externalUserId || undefined,
      handoffAuthToken: handoffUser.authToken || undefined,
    };

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var reqToken = controller || { id: Date.now() + Math.random() };
    state.activeAbort = reqToken;
    var isStale = function () {
      return state.activeAbort !== reqToken;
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
        renderInlinePhoneSlot();
      }
      state.followups = Array.isArray(doneData.followups) ? doneData.followups : [];
      if (doneData.showLeadCard && !state.leadCaptured) {
        state.messages.push({
          id: 'lead_card_' + Date.now(),
          kind: 'lead_card',
          captureChannel: 'inline_card',
          createdAt: new Date().toISOString(),
        });
      }
      saveSessionIfEnabled();
      updateSendBtn();
      renderMessages(false);
      updateStatusBanner();
      notifyIncomingMessage();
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
          aiMsg.statusText = obj.text || personaName + '正在输入…';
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
                if (!r2.ok) throw new Error((d2 && d2.message) || 'chat failed');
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
            err && err.message && err.message !== 'Failed to fetch' && err.name !== 'AbortError'
              ? err.message
              : '网络稍微有点波动，我刚刚没完全收到您的消息，您可以再发一次，或直接在下方输入手机号由顾问回电。',
        });
      });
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
    state.startedAt = new Date();
    state.conversationId = null;
    state.syncToken = '';
    state.convStatus = 'ai_active';
    state.assigneeAgentName = null;
    state.leadCaptured = false;
    state.leadSubmittedPhone = '';
    state.messages = [];
    state.knownMsgIds = {};
    state.followups = [];
    state.unreadNewReply = false;
    seedOpeningMessage();
    saveSessionIfEnabled();
    renderInlinePhoneSlot();
    updateSendBtn();
    renderMessages(true);
    showToast('已为您开启全新对话');
  }

  // ---- Mount Full Page UI ----
  function mount() {
    var root = document.getElementById('od-chat-root');
    if (!root) return;

    var hasSidebar = CFG.showSidebar !== false;
    var shell = document.createElement('div');
    shell.className = 'od-shell' + (hasSidebar ? '' : ' no-sidebar');

    // Top Brand Header
    var topbar = document.createElement('header');
    topbar.className = 'od-topbar';
    var logoInner = CFG.logoUrl
      ? '<img src="' + escHtml(safeUrl(CFG.logoUrl)) + '" alt="' + escHtml(BOOT.siteName) + '" />'
      : '<span>' + escHtml(String(BOOT.siteName || '客').slice(0, 1)) + '</span>';

    topbar.innerHTML =
      '<div class="od-topbar-left">' +
      '<div class="od-brand-logo">' +
      logoInner +
      '</div>' +
      '<div class="od-topbar-meta">' +
      '<div class="od-topbar-title">' +
      escHtml(CFG.headerTitle || BOOT.siteName + '正在为您服务') +
      '</div>' +
      '<div class="od-topbar-sub">' +
      (CFG.hotlinePhone
        ? '<a class="od-hotline-pill" data-act="hotline" href="tel:' +
          escHtml(CFG.hotlinePhone.replace(/\s+/g, '')) +
          '">' +
          escHtml(CFG.hotlinePhone) +
          '</a>'
        : '<span>' + escHtml(personaName + ' · ' + personaTitle + ' 在线接待') + '</span>') +
      '</div></div></div>' +
      '<div class="od-topbar-actions">' +
      (hasSidebar
        ? '<button type="button" class="od-top-btn od-mobile-info-btn" data-act="drawer">' +
          ICONS.info +
          '<span>企业介绍</span></button>'
        : '') +
      '<button type="button" class="od-top-btn" data-act="reset" title="开启新对话">' +
      ICONS.reset +
      '</button>' +
      '<button type="button" class="od-top-btn' +
      (soundEnabled ? '' : ' is-muted') +
      '" data-act="sound" title="' +
      (soundEnabled ? '点击静音提示音' : '点击开启提示音') +
      '">' +
      (soundEnabled ? ICONS.soundOn : ICONS.soundOff) +
      '</button>' +
      '</div>';

    var hotlineEl = topbar.querySelector('[data-act="hotline"]');
    if (hotlineEl) {
      hotlineEl.addEventListener('click', function (e) {
        if (window.innerWidth > 820) {
          e.preventDefault();
          copyText(CFG.hotlinePhone, '已复制服务热线 ' + CFG.hotlinePhone);
        }
      });
    }

    var soundBtn = topbar.querySelector('[data-act="sound"]');
    soundBtn.addEventListener('click', function () {
      soundEnabled = !soundEnabled;
      soundBtn.innerHTML = soundEnabled ? ICONS.soundOn : ICONS.soundOff;
      soundBtn.classList.toggle('is-muted', !soundEnabled);
      soundBtn.title = soundEnabled ? '点击静音提示音' : '点击开启提示音';
      try {
        window.localStorage.setItem(soundPrefKey, soundEnabled ? '1' : '0');
      } catch (_) {}
      showToast(soundEnabled ? '已开启新消息提示音' : '已静音新消息提示音');
      if (soundEnabled) playChime();
    });

    topbar.querySelector('[data-act="reset"]').addEventListener('click', resetChat);
    shell.appendChild(topbar);

    // Main Split Container
    var main = document.createElement('div');
    main.className = 'od-main';

    // Left Chat Column
    var chatCol = document.createElement('section');
    chatCol.className = 'od-chat-col';

    var msgWrap = document.createElement('div');
    msgWrap.className = 'od-messages-wrap';
    var messages = document.createElement('div');
    messages.className = 'od-messages';
    messages.setAttribute('aria-live', 'polite');
    messages.addEventListener('scroll', function () {
      if (isNearBottom() && state.unreadNewReply) {
        state.unreadNewReply = false;
        if (els.jumpBtn) els.jumpBtn.style.display = 'none';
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

    msgWrap.appendChild(messages);
    msgWrap.appendChild(jumpBtn);
    chatCol.appendChild(msgWrap);

    // Quick Prompts Pill Strip (above toolbar)
    var prompts = Array.isArray(BOOT.quickPrompts) ? BOOT.quickPrompts : [];
    if (CFG.showQuickPromptsBar !== false && prompts.length > 0) {
      var strip = document.createElement('div');
      strip.className = 'od-quick-strip';
      var list = document.createElement('div');
      list.className = 'od-quick-strip-list';
      prompts.slice(0, 5).forEach(function (q) {
        var pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'od-prompt-pill';
        pill.textContent = q;
        pill.addEventListener('click', function () {
          sendMessage(q);
        });
        list.appendChild(pill);
      });
      var closeStrip = document.createElement('button');
      closeStrip.type = 'button';
      closeStrip.className = 'od-strip-close';
      closeStrip.textContent = '×';
      closeStrip.title = '收起快捷提问';
      closeStrip.addEventListener('click', function () {
        state.quickStripDismissed = true;
        strip.style.display = 'none';
      });
      strip.appendChild(list);
      strip.appendChild(closeStrip);
      chatCol.appendChild(strip);
    }

    // Toolbar + Inline Phone Bar
    var toolbar = document.createElement('div');
    toolbar.className = 'od-toolbar';

    var emojiPop = document.createElement('div');
    emojiPop.className = 'od-emoji-pop';
    EMOJIS.forEach(function (em) {
      var eb = document.createElement('button');
      eb.type = 'button';
      eb.className = 'od-emoji-item';
      eb.textContent = em;
      eb.addEventListener('click', function () {
        if (els.textarea) {
          els.textarea.value += em;
          els.textarea.focus();
          updateSendBtn();
        }
        emojiPop.classList.remove('is-open');
      });
      emojiPop.appendChild(eb);
    });
    toolbar.appendChild(emojiPop);

    var toolLeft = document.createElement('div');
    toolLeft.className = 'od-tool-left';

    var emojiBtn = document.createElement('button');
    emojiBtn.type = 'button';
    emojiBtn.className = 'od-tool-btn is-icon-only';
    emojiBtn.title = '插入表情';
    emojiBtn.innerHTML = ICONS.smile;
    emojiBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      emojiPop.classList.toggle('is-open');
    });
    toolLeft.appendChild(emojiBtn);

    document.addEventListener('click', function (e) {
      if (!emojiPop.contains(e.target) && e.target !== emojiBtn) {
        emojiPop.classList.remove('is-open');
      }
    });

    quickActions.slice(0, 4).forEach(function (act) {
      var ab = document.createElement('button');
      ab.type = 'button';
      ab.className = 'od-tool-btn';
      ab.innerHTML = (ICONS[act.icon] || ICONS.spark) + '<span>' + escHtml(act.label) + '</span>';
      ab.addEventListener('click', function () {
        handleQuickAction(act);
      });
      toolLeft.appendChild(ab);
    });

    var inlinePhoneWrap = document.createElement('div');
    toolbar.appendChild(toolLeft);
    toolbar.appendChild(inlinePhoneWrap);
    chatCol.appendChild(toolbar);

    // Composer Box
    var composer = document.createElement('div');
    composer.className = 'od-composer-box';

    var textarea = document.createElement('textarea');
    textarea.className = 'od-textarea';
    textarea.placeholder = '请输入您想咨询的问题，按 Enter 发送，Shift+Enter 换行…';
    textarea.addEventListener('input', updateSendBtn);
    textarea.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        sendMessage(textarea.value);
      }
    });

    var foot = document.createElement('div');
    foot.className = 'od-composer-foot';
    var powered = document.createElement('div');
    powered.className = 'od-powered-by';
    powered.textContent =
      CFG.showPoweredBy !== false ? CFG.poweredByText || '猎看Agent客服提供智能咨询支持' : '';

    var sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.className = 'od-send-btn';
    sendBtn.textContent = '发送';
    sendBtn.disabled = true;
    sendBtn.addEventListener('click', function () {
      sendMessage(textarea.value);
    });

    foot.appendChild(powered);
    foot.appendChild(sendBtn);
    composer.appendChild(textarea);
    composer.appendChild(foot);
    chatCol.appendChild(composer);
    main.appendChild(chatCol);

    // Right Brand Sidebar
    if (hasSidebar) {
      var backdrop = document.createElement('div');
      backdrop.className = 'od-drawer-backdrop';
      var sidebar = document.createElement('aside');
      sidebar.className = 'od-sidebar';

      var closeDrawer = function () {
        sidebar.classList.remove('is-open');
        backdrop.classList.remove('is-open');
      };
      backdrop.addEventListener('click', closeDrawer);
      var drawerBtn = topbar.querySelector('[data-act="drawer"]');
      if (drawerBtn) {
        drawerBtn.addEventListener('click', function () {
          sidebar.classList.toggle('is-open');
          backdrop.classList.toggle('is-open');
        });
      }

      // 1. Brand Slides / Logo Showcase
      var slides = Array.isArray(CFG.sidebarSlides) ? CFG.sidebarSlides : [];
      var showcase = document.createElement('div');
      showcase.className = 'od-brand-showcase';
      var slideFrame = document.createElement('div');
      slideFrame.className = 'od-slide-frame';
      var slideCaption = document.createElement('div');
      slideCaption.className = 'od-slide-caption';
      var dotsWrap = document.createElement('div');
      dotsWrap.className = 'od-slide-dots';

      function renderSlide(idx) {
        if (slides.length === 0) {
          if (CFG.logoUrl) {
            slideFrame.innerHTML =
              '<img src="' + escHtml(safeUrl(CFG.logoUrl)) + '" alt="' + escHtml(BOOT.siteName) + '" />';
          } else {
            slideFrame.innerHTML =
              '<div class="od-slide-placeholder">' +
              '<div class="od-slide-badge">' +
              escHtml(String(BOOT.siteName || 'AI').slice(0, 2)) +
              '</div>' +
              '<div class="od-slide-name">' +
              escHtml(BOOT.siteName) +
              '</div></div>';
          }
          slideCaption.style.display = 'none';
          dotsWrap.innerHTML = '<span class="od-slide-dot is-active"></span>';
          return;
        }
        state.slideIndex = idx % slides.length;
        var cur = slides[state.slideIndex];
        var imgHtml = '<img src="' + escHtml(safeUrl(cur.imageUrl)) + '" alt="' + escHtml(cur.caption || BOOT.siteName) + '" />';
        if (cur.linkUrl) {
          slideFrame.innerHTML =
            '<a href="' + escHtml(safeUrl(cur.linkUrl)) + '" target="_blank" rel="noopener noreferrer">' + imgHtml + '</a>';
        } else {
          slideFrame.innerHTML = imgHtml;
        }
        if (cur.caption) {
          slideCaption.textContent = cur.caption;
          slideCaption.style.display = 'block';
        } else {
          slideCaption.style.display = 'none';
        }
        dotsWrap.innerHTML = '';
        slides.forEach(function (_, di) {
          var d = document.createElement('button');
          d.type = 'button';
          d.className = 'od-slide-dot' + (di === state.slideIndex ? ' is-active' : '');
          d.addEventListener('click', function () {
            renderSlide(di);
          });
          dotsWrap.appendChild(d);
        });
      }

      showcase.appendChild(slideFrame);
      showcase.appendChild(slideCaption);
      showcase.appendChild(dotsWrap);
      renderSlide(0);
      if (slides.length > 1) {
        var paused = false;
        showcase.addEventListener('mouseenter', function () {
          paused = true;
        });
        showcase.addEventListener('mouseleave', function () {
          paused = false;
        });
        setInterval(function () {
          if (!paused && !document.hidden) renderSlide(state.slideIndex + 1);
        }, 4500);
      }
      sidebar.appendChild(showcase);

      // 2. Company Introduction
      if (CFG.companyIntro) {
        var intro = document.createElement('p');
        intro.className = 'od-company-intro';
        intro.textContent = CFG.companyIntro;
        sidebar.appendChild(intro);
      }

      // 3. Hotline Card
      if (CFG.showSidebarHotline !== false && CFG.hotlinePhone) {
        var hCard = document.createElement('div');
        hCard.className = 'od-side-card';
        hCard.innerHTML =
          '<div class="od-side-card-title"><span>官方咨询热线</span></div>' +
          '<div class="od-side-hotline">' +
          escHtml(CFG.hotlinePhone) +
          '</div>' +
          '<div class="od-card-btns">' +
          '<a class="od-btn-primary" style="height:32px;font-size:12px;" href="tel:' +
          escHtml(CFG.hotlinePhone.replace(/\s+/g, '')) +
          '">一键拨打</a>' +
          '<button type="button" class="od-btn-ghost" style="height:32px;font-size:12px;">复制</button>' +
          '</div>';
        hCard.querySelector('.od-btn-ghost').addEventListener('click', function () {
          copyText(CFG.hotlinePhone, '已复制热线 ' + CFG.hotlinePhone);
        });
        sidebar.appendChild(hCard);
      }

      // 4. WeChat QR Code
      if (CFG.wechatQrUrl) {
        var qCard = document.createElement('div');
        qCard.className = 'od-side-card od-side-qr';
        qCard.innerHTML =
          '<img src="' +
          escHtml(safeUrl(CFG.wechatQrUrl)) +
          '" alt="微信二维码" />' +
          '<div class="od-side-qr-cap">' +
          escHtml(CFG.wechatQrCaption || '微信扫码添加专属顾问') +
          '</div>';
        sidebar.appendChild(qCard);
      }

      // 5. Site Published Hot FAQs
      if (CFG.showSidebarFaqs !== false && SIDEBAR_FAQS.length > 0) {
        var fCard = document.createElement('div');
        fCard.className = 'od-side-card';
        fCard.innerHTML = '<div class="od-side-card-title"><span>热门常见问题</span></div>';
        var fList = document.createElement('div');
        fList.className = 'od-side-faqs';
        SIDEBAR_FAQS.slice(0, 4).forEach(function (faq) {
          var fb = document.createElement('button');
          fb.type = 'button';
          fb.className = 'od-side-faq-btn';
          fb.innerHTML = '<span>' + escHtml(faq.question) + '</span><span style="color:#94A3B8;">›</span>';
          fb.addEventListener('click', function () {
            closeDrawer();
            sendMessage(faq.question);
          });
          fList.appendChild(fb);
        });
        fCard.appendChild(fList);
        sidebar.appendChild(fCard);
      }

      main.appendChild(sidebar);
      shell.appendChild(backdrop);
    }

    shell.appendChild(main);
    root.innerHTML = '';
    root.appendChild(shell);

    els = {
      messages: messages,
      jumpBtn: jumpBtn,
      inlinePhoneWrap: inlinePhoneWrap,
      textarea: textarea,
      sendBtn: sendBtn,
      statusBar: null,
      statusText: null,
      activeStreamMsgId: null,
      activeStreamRow: null,
    };

    hydrateInitialSession();
    renderInlinePhoneSlot();
    renderMessages(true);
    updateSendBtn();

    if (state.convStatus === 'human_active' || state.convStatus === 'handoff_pending') {
      scheduleHumanSync(true);
    }

    if (CTX.prefill) {
      textarea.value = CTX.prefill;
      updateSendBtn();
    }

    setTimeout(function () {
      textarea.focus();
    }, 100);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }
})();
