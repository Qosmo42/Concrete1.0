/* 猎看Agent客服系统 (AIChat) · Flagship Customer-Facing Messenger Interactive Engine
 * Zero-flicker incremental DOM architecture (no full innerHTML thrashing during stream or interaction)
 */

(function () {
  const CONTEXT_MAP = {
    "/billing": {
      label: "套餐与账单",
      nudge: "需要核对本月超额账单或申请增值税专票吗？",
      suggestions: [
        "为什么 12 月账单多出 1,280 元？",
        "申请 12 月账单超额费用减免"
      ]
    },
    "/pricing": {
      label: "版本与报价",
      nudge: "对比版本有疑问？告诉我团队规模和接入网站数量，帮您直接测算。",
      suggestions: [
        "企业版如何支持多个网站白标？",
        "私有化部署的交付与授权方式"
      ]
    },
    "/orders": {
      label: "我的订单",
      nudge: "点击直接查询订单 ORD-20261204 的顺丰物流进度与讲义领取方式。",
      suggestions: [
        "查询订单 ORD-20261204 物流进度",
        "纸质教材签收后怎么领电子资料？"
      ]
    },
    "/api/hmac": {
      label: "HMAC 身份验签文档",
      nudge: "接入登录态验签或 SPA 路由监听遇到问题？直接粘贴错误码即可诊断。",
      suggestions: [
        "Node.js 如何计算 HMAC-SHA256 签名？",
        "Next.js 切路由时上下文怎么同步？"
      ]
    }
  };

  const HELP_ARTICLES = [
    {
      id: "art_1",
      category: "快速接入",
      title: "单行脚本接入多个网站并配置白标皮肤",
      summary: "5 分钟完成 Shadow DOM 悬浮窗嵌入、域名白名单与主题色同步。",
      body: "1. 在「多站点接入」为每个网站创建独立 siteKey。\n2. 将 <script async src=\".../loader.js\" data-site-key=\"...\"> 放入宿主页面 </body> 前。\n3. 在域名白名单中添加允许嵌入的域（支持 *.company.com），保存后边缘节点 10 秒内生效。"
    },
    {
      id: "art_2",
      category: "账务与开票",
      title: "企业版按量超额计费规则与首次误触发减免政策",
      summary: "了解 API 超额阶梯单价、预警阈值设置及首次循环脚本误触发的额度抵扣流程。",
      body: "企业版包含月度基础调用额度；超出后按阶梯单价计费。若因测试脚本误循环导致首次异常超额：\n• 金额 500 元以内由 AI 自动受理抵扣；\n• 超过 500 元支持在对话中填写减免确认卡，提交至人工财务 4 小时内审批。"
    },
    {
      id: "art_3",
      category: "安全鉴权",
      title: "HMAC-SHA256 登录态验签与防重放规范",
      summary: "保障查订单、查账单等敏感工具仅对已认证用户开放。",
      body: "宿主后端使用站点专属 hmacSecret，对 `${user.id}:${unixTimestamp}` 计算 SHA-256 摘要并通过 OmniDeskSettings.user.hmac 下发。服务端校验签名及 5 分钟时间窗口通过后，方可触发需认证的 AOP 业务流程。"
    },
    {
      id: "art_4",
      category: "履约与售后",
      title: "课程配套纸质教材发货时效与物流查询",
      summary: "下单后 24 小时顺丰发出，对话内输入订单号即可追踪实时节点。",
      body: "训练营纸质教材统一采用顺丰速运发出。输入以 ORD- 开头的订单号，AI 客服会自动调用订单连接器返回运单号与预计送达时间；电子版讲义下单后即可在「我的课程」即时查看。"
    }
  ];

  const state = {
    mode: "floating",
    theme: "light",
    tab: "chat",
    mountedTab: null,
    contextPath: "/billing",
    includeContext: true,
    pendingAttachment: null,
    minimized: false,
    agentMode: "ai",
    streaming: false,
    streamTimer: null,
    stepTimer: null,
    handoffTimer: null,
    autoScrollLocked: true,
    helpQuery: "",
    activeArticleId: null,
    messages: []
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $("#studioToast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
  }

  function clearAsyncTimers() {
    if (state.streamTimer) {
      clearInterval(state.streamTimer);
      state.streamTimer = null;
    }
    if (state.stepTimer) {
      clearTimeout(state.stepTimer);
      state.stepTimer = null;
    }
    if (state.handoffTimer) {
      clearTimeout(state.handoffTimer);
      state.handoffTimer = null;
    }
  }

  function stopStreaming() {
    clearAsyncTimers();
    const wasStreaming = state.streaming;
    state.streaming = false;
    state.messages.forEach((m) => {
      let changed = false;
      if (m.streaming) {
        m.streaming = false;
        changed = true;
      }
      if (m.trace && m.trace.running) {
        m.trace.running = false;
        m.trace.label = "已停止生成";
        changed = true;
      }
      if (changed) patchMessageInPlace(m);
    });
    if (wasStreaming) updateComposerSubmitButton();
  }

  function setAgentHeader(mode) {
    state.agentMode = mode;
    const av = $("#headerAvatar");
    const title = $("#headerTitle");
    const sub = $("#headerSubtitle");
    if (mode === "human") {
      av.classList.add("human");
      av.innerHTML = `CM<span class="od-avatar-dot"></span>`;
      title.textContent = "陈默 · 专属顾问";
      sub.textContent = "真人顾问已接入 · 历史上下文已同步";
    } else {
      av.classList.remove("human");
      av.innerHTML = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v3M12 18v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M3 12h3M18 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/><circle cx="12" cy="12" r="3"/></svg><span class="od-avatar-dot"></span>`;
      title.textContent = "猎看智能顾问";
      sub.textContent = "AI 实时响应 · 通常 1 秒内回复";
    }
  }

  function applyWindowChrome() {
    const stage = $("#studioStage");
    const host = $("#messengerHost");
    const win = $("#odWindow");
    const launcher = $("#odLauncherWrap");

    stage.classList.toggle("stage-dark", state.theme === "dark");
    stage.classList.toggle("mode-drawer", state.mode === "drawer");

    host.className = "od-messenger-host";
    if (state.theme !== "light") host.classList.add(`od-theme-${state.theme}`);

    win.className = "od-window";
    if (state.mode === "expanded") win.classList.add("expanded");
    if (state.mode === "drawer") win.classList.add("docked");
    if (state.mode === "mobile") win.classList.add("mobile-sheet");
    if (state.minimized && state.mode !== "drawer") win.classList.add("minimized");

    launcher.classList.toggle("show", state.minimized && state.mode !== "drawer");

    $$("[data-mode]").forEach((b) => b.classList.toggle("on", b.dataset.mode === state.mode));
    $$("[data-theme]").forEach((b) => b.classList.toggle("on", b.dataset.theme === state.theme));
    $$("[data-ctx]").forEach((b) => b.classList.toggle("on", b.dataset.ctx === state.contextPath));
    $$("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === state.tab));

    const ctxInfo = CONTEXT_MAP[state.contextPath] || CONTEXT_MAP["/billing"];
    $("#odNudgeCard").innerHTML = `检测到您正在查看 <strong>${esc(state.contextPath)}</strong>，${esc(ctxInfo.nudge)}`;
  }

  /* =========================================================
     INCREMENTAL SCROLL & MESSAGE PATCHING (ZERO JUMP)
     ========================================================= */
  let scrollRaf = null;
  function pinScrollToBottom(force = false) {
    const stream = $("#chatStream");
    if (!stream) return;
    if (!force && !state.autoScrollLocked) return;
    if (scrollRaf) cancelAnimationFrame(scrollRaf);
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = null;
      const el = $("#chatStream");
      if (!el) return;
      el.scrollTop = el.scrollHeight;
      syncScrollPill();
    });
  }

  function syncScrollPill() {
    const stream = $("#chatStream");
    const pill = $("#scrollBottomBtn");
    if (!stream || !pill) return;
    const dist = stream.scrollHeight - stream.scrollTop - stream.clientHeight;
    state.autoScrollLocked = dist <= 48;
    pill.classList.toggle("show", dist > 96);
  }

  function formatAnswerText(text, citations, msgId) {
    let safe = esc(text);
    if (citations && citations.length) {
      citations.forEach((c) => {
        const token = `[${c.idx}]`;
        const btn = `<button type="button" class="cite-ref" data-cite-msg="${msgId}" data-cite-idx="${c.idx}" aria-label="查看引用 ${c.idx}">${c.idx}</button>`;
        safe = safe.split(token).join(btn);
      });
    }
    return safe.replace(/\n/g, "<br/>");
  }

  function renderGenUiCard(msg) {
    const c = msg.card;
    if (!c) return "";

    if (c.type === "logistics") {
      return `
        <div class="genui-card">
          <div class="genui-head">
            <strong>物流实时追踪 · ${esc(c.orderId)}</strong>
            <span class="od-badge green">运输中</span>
          </div>
          <div class="stepper">
            <div class="step-node done">
              <div class="step-bar"></div>
              <strong>已揽收</strong>
              <small>昨日 16:40</small>
            </div>
            <div class="step-node active">
              <div class="step-bar"></div>
              <strong>干线运输中</strong>
              <small>杭州转运中心</small>
            </div>
            <div class="step-node">
              <div class="step-bar"></div>
              <strong>预计送达</strong>
              <small>${esc(c.eta)}</small>
            </div>
          </div>
          <div class="kv-compact">
            <div class="kv-line"><span>承运商</span><strong>${esc(c.carrier)}</strong></div>
            <div class="kv-line"><span>顺丰运单号</span><strong class="num" style="font-family:var(--font-mono);">${esc(c.tracking)}</strong></div>
          </div>
          <div class="card-btn-row">
            <button type="button" class="od-btn od-btn-primary" data-copy-track="${esc(c.tracking)}">复制运单号</button>
            <button type="button" class="od-btn" data-quick-send="纸质教材签收后怎么领电子资料？">查看电子讲义</button>
          </div>
        </div>
      `;
    }

    if (c.type === "confirm") {
      const statusBadge =
        c.status === "confirmed"
          ? `<span class="od-badge green">已提交 · ${esc(c.ticketId)}</span>`
          : c.status === "cancelled"
          ? `<span class="od-badge amber">已取消提交</span>`
          : `<span class="od-badge amber">待您确认</span>`;

      return `
        <div class="genui-card">
          <div class="genui-head">
            <strong>${esc(c.title)}</strong>
            ${statusBadge}
          </div>
          <div class="kv-compact">
            <div class="kv-line"><span>工作空间</span><strong>${esc(c.workspace)}</strong></div>
            <div class="kv-line"><span>异常超额费</span><strong class="num">${esc(c.overage)}</strong></div>
            <div class="kv-line"><span>拟申请抵扣</span><strong class="num" style="color:var(--od-brand);">${esc(c.creditAmount)}</strong></div>
          </div>
          ${
            c.status === "pending"
              ? `
            <div class="card-btn-row">
              <button type="button" class="od-btn od-btn-primary" data-confirm-act="confirmed" data-msg="${msg.id}">确认提交审批</button>
              <button type="button" class="od-btn" data-confirm-act="cancelled" data-msg="${msg.id}">暂不提交</button>
            </div>
          `
              : c.status === "confirmed"
              ? `<div style="font-size:12px;color:var(--od-green);font-weight:600;">审批单 ${esc(c.ticketId)} 已推送至财务队列，进度将同步至您的预留邮箱。</div>`
              : `<div style="font-size:12px;color:var(--od-sub);">已取消本次申请，您可随时重新发起。</div>`
          }
        </div>
      `;
    }

    if (c.type === "handoff") {
      const connected = c.status === "connected";
      return `
        <div class="genui-card">
          <div class="genui-head">
            <strong>${connected ? `${esc(c.agentName)} 已加入对话` : "正在为您接通专属人工顾问"}</strong>
            <span class="od-badge ${connected ? "green" : "blue"}">${connected ? "已接通" : "预计 15 秒"}</span>
          </div>
          <div style="font-size:12px;color:var(--od-sub);">转接原因：${esc(c.reason)}</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${c.contextTags.map((t) => `<span class="od-badge blue">${esc(t)}</span>`).join("")}
          </div>
        </div>
      `;
    }

    if (c.type === "csat") {
      const opts = [
        { key: "great", icon: "★", label: "很满意" },
        { key: "ok", icon: "●", label: "一般" },
        { key: "bad", icon: "!", label: "未解决" }
      ];
      return `
        <div class="genui-card">
          <div class="genui-head">
            <strong>本次咨询是否解决了您的问题？</strong>
            ${c.selected ? '<span class="od-badge green">已收到反馈</span>' : ""}
          </div>
          <div class="csat-grid">
            ${opts
              .map(
                (o) => `
              <button type="button" class="csat-opt ${c.selected === o.key ? "on" : ""}" data-csat="${o.key}" data-msg="${msg.id}">
                <span>${o.icon}</span>
                <span>${o.label}</span>
              </button>
            `
              )
              .join("")}
          </div>
        </div>
      `;
    }

    return "";
  }

  function renderTraceHtml(msg) {
    if (!msg.trace) return "";
    return `
      <div class="trace-box ${msg.trace.open ? "open" : ""}" data-trace-box="${msg.id}">
        <button type="button" class="trace-toggle" data-toggle-trace="${msg.id}">
          <span class="trace-left">
            ${
              msg.trace.running
                ? `<span class="trace-pulse"></span>`
                : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--od-green)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`
            }
            <span class="trace-label-text">${esc(msg.trace.label)}</span>
          </span>
          <svg class="trace-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        <div class="trace-collapse">
          <div class="trace-inner">
            <div class="trace-steps">
              ${msg.trace.steps
                .map(
                  (st) => `
                <div class="trace-step">
                  <div>
                    <div style="color:var(--od-ink);font-weight:500;">${esc(st.title)}</div>
                    <div class="trace-step-code">${esc(st.detail)}</div>
                  </div>
                  <span class="num" style="color:var(--od-faint);flex-shrink:0;">${esc(st.ms)}</span>
                </div>
              `
                )
                .join("")}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderSingleMessageHtml(msg, isLast) {
    if (msg.role === "user") {
      return `
        <div class="u-msg-wrap" data-msg-id="${msg.id}">
          ${msg.attachment ? `<div class="u-attach-chip">📎 ${esc(msg.attachment)}</div>` : ""}
          <div class="u-bubble">${esc(msg.text)}</div>
        </div>
      `;
    }

    if (msg.role === "human") {
      return `
        <div class="a-msg-wrap" data-msg-id="${msg.id}">
          <div class="a-sender-row">
            <span class="a-mini-dot human">CM</span>
            <strong style="color:var(--od-ink);">${esc(msg.senderName || "专属顾问")}</strong>
          </div>
          <div class="a-card">${esc(msg.text)}</div>
        </div>
      `;
    }

    const activeCite =
      msg.openCiteIdx != null && msg.citations
        ? msg.citations.find((c) => c.idx === msg.openCiteIdx)
        : null;

    return `
      <div class="a-msg-wrap" data-msg-id="${msg.id}">
        <div class="a-sender-row">
          <span class="a-mini-dot">AI</span>
          <span>AIChat</span>
        </div>

        ${renderTraceHtml(msg)}

        ${
          msg.text || msg.streaming
            ? `
          <div class="a-card">
            <div class="a-stream-text">${formatAnswerText(msg.text, msg.citations, msg.id)}${msg.streaming ? '<span class="stream-cursor"></span>' : ""}</div>
            ${
              msg.code
                ? `<div class="a-code-wrap"><div class="a-code-head"><span>Node.js · HMAC</span><button type="button" class="a-code-copy" data-copy-code="${msg.id}">复制代码</button></div><div class="a-code">${esc(msg.code)}</div></div>`
                : ""
            }
            ${
              msg.citations && msg.citations.length
                ? `
              <div class="cite-chips-row">
                ${msg.citations
                  .map(
                    (c) => `
                  <button type="button" class="cite-chip ${msg.openCiteIdx === c.idx ? "on" : ""}" data-cite-msg="${msg.id}" data-cite-idx="${c.idx}">
                    <span>[${c.idx}]</span>
                    <span>${esc(c.title)}</span>
                  </button>
                `
                  )
                  .join("")}
              </div>
            `
                : ""
            }
            ${
              activeCite
                ? `
              <div class="cite-drawer">
                <div class="cite-drawer-head">
                  <span>${esc(activeCite.title)}</span>
                  <span class="od-badge green num">匹配度 ${esc(activeCite.score)}</span>
                </div>
                <div>${esc(activeCite.excerpt)}</div>
              </div>
            `
                : ""
            }
          </div>
        `
            : ""
        }

        ${renderGenUiCard(msg)}

        ${
          !msg.streaming
            ? `
          <div class="msg-actions">
            <button type="button" class="msg-act-btn" data-copy-msg="${msg.id}" aria-label="复制回复">复制</button>
            <button type="button" class="msg-act-btn ${msg.feedback === "up" ? "active" : ""}" data-fb="up" data-msg="${msg.id}" aria-label="有帮助">有帮助</button>
            <button type="button" class="msg-act-btn ${msg.feedback === "down" ? "active" : ""}" data-fb="down" data-msg="${msg.id}" aria-label="需改进">需改进</button>
            <button type="button" class="msg-act-btn" data-quick-send="帮我转接人工顾问">转人工</button>
          </div>
          ${
            msg.feedback === "down"
              ? `
            <div class="dislike-reasons">
              <button type="button" class="reason-pill" data-fb-reason="内容不够准确">内容不够准确</button>
              <button type="button" class="reason-pill" data-fb-reason="未解决我的问题">未解决我的问题</button>
              <button type="button" class="reason-pill" data-quick-send="帮我转接人工顾问">直接转人工</button>
            </div>
          `
              : ""
          }
        `
            : ""
        }

        ${
          isLast && !msg.streaming && msg.followups && msg.followups.length
            ? `
          <div class="followup-row">
            ${msg.followups.map((f) => `<button type="button" class="followup-chip" data-quick-send="${esc(f)}">${esc(f)}</button>`).join("")}
          </div>
        `
            : ""
        }
      </div>
    `;
  }

  function createElFromHtml(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html.trim();
    return tpl.content.firstElementChild;
  }

  /* Surgical in-place patch of one message node (preserves exact scroll position!) */
  function patchMessageInPlace(msg, shouldPinBottom = false) {
    const stream = $("#chatStream");
    if (!stream) return;
    const existing = stream.querySelector(`[data-msg-id="${msg.id}"]`);
    const isLast = state.messages[state.messages.length - 1]?.id === msg.id;
    const prevScroll = stream.scrollTop;
    const nextNode = createElFromHtml(renderSingleMessageHtml(msg, isLast));
    if (existing) {
      existing.replaceWith(nextNode);
    } else {
      stream.appendChild(nextNode);
    }
    if (shouldPinBottom) {
      pinScrollToBottom(false);
    } else {
      stream.scrollTop = prevScroll;
      syncScrollPill();
    }
  }

  /* Ultra-lightweight text-only patch during token streaming (zero node replacement!) */
  function patchStreamingTextOnly(msg) {
    const stream = $("#chatStream");
    if (!stream) return;
    const node = stream.querySelector(`[data-msg-id="${msg.id}"]`);
    if (!node) return;
    let textEl = node.querySelector(".a-stream-text");
    if (!textEl) {
      patchMessageInPlace(msg, true);
      return;
    }
    textEl.innerHTML = `${esc(msg.text).replace(/\n/g, "<br/>")}<span class="stream-cursor"></span>`;
    pinScrollToBottom(false);
  }

  function appendMessageNode(msg, forceScroll = true) {
    const stream = $("#chatStream");
    if (!stream) return;
    // Remove followups from previous last message cleanly without rebuilding stream
    stream.querySelectorAll(".followup-row").forEach((el) => el.remove());
    const nextNode = createElFromHtml(renderSingleMessageHtml(msg, true));
    stream.appendChild(nextNode);
    pinScrollToBottom(forceScroll);
  }

  function updateComposerPills() {
    const row = $("#composerCtxRow");
    if (!row) return;
    const parts = [];
    if (state.includeContext) {
      parts.push(`<span class="composer-pill">当前页 ${esc(state.contextPath)} <button type="button" data-remove-ctx aria-label="移除页面上下文">×</button></span>`);
    }
    if (state.pendingAttachment) {
      parts.push(`<span class="composer-pill">📎 ${esc(state.pendingAttachment)} <button type="button" data-remove-att aria-label="移除附件">×</button></span>`);
    }
    row.innerHTML = parts.join("");
    row.style.display = parts.length ? "flex" : "none";
  }

  function updateComposerSubmitButton() {
    const slot = $("#composerSubmitSlot");
    if (!slot) return;
    if (state.streaming) {
      slot.innerHTML = `<button type="button" class="send-btn stop" id="btnStopStream" aria-label="停止生成"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="16" height="16" rx="3"/></svg></button>`;
    } else {
      slot.innerHTML = `<button type="submit" class="send-btn" aria-label="发送消息"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button>`;
    }
  }

  /* =========================================================
     SCENARIO PLAYBOOKS
     ========================================================= */
  function mountChatFresh() {
    state.tab = "chat";
    state.mountedTab = null;
    state.autoScrollLocked = true;
    applyWindowChrome();
    renderTabBody();
  }

  function loadScenario(sceneKey) {
    clearAsyncTimers();
    state.streaming = false;
    state.minimized = false;
    $$("[data-scene]").forEach((b) => b.classList.toggle("on", b.dataset.scene === sceneKey));

    if (sceneKey === "home") {
      setAgentHeader("ai");
      state.tab = "home";
      state.mountedTab = null;
      if (state.messages.length === 0) seedRagConversation(false);
      applyWindowChrome();
      renderTabBody();
      return;
    }

    if (sceneKey === "rag") {
      state.contextPath = "/api/hmac";
      setAgentHeader("ai");
      seedRagConversation(true);
      return;
    }

    if (sceneKey === "logistics") {
      state.contextPath = "/orders";
      setAgentHeader("ai");
      state.messages = [
        { id: "u_log", role: "user", text: "帮我查一下订单 ORD-20261204 的纸质教材发货了吗？" }
      ];
      mountChatFresh();
      runLiveStream({
        steps: [
          { title: "验证登录态 HMAC-SHA256 身份", detail: "user_id=usr_88421 · 验签通过", ms: "92ms" },
          { title: "调用工具 order_query_logistics", detail: "order_id='ORD-20261204' -> status='运输中'", ms: "240ms" },
          { title: "检索售后发货指南", detail: "命中《课程教材发货与签收指南》0.95", ms: "165ms" }
        ],
        summaryLabel: "已完成 3 步核查 · 0.5s",
        fullText: "订单 ORD-20261204 的配套纸质教材已通过顺丰速运发出，预计明日 14:00 前送达 [1]。您可以在下方卡片直接复制运单号，电子版讲义现在即可在「我的课程」查阅。",
        citations: [
          {
            idx: 1,
            title: "《课程教材发货与签收指南》",
            score: "0.95",
            excerpt: "严选训练营纸质教材在下单后 24 小时内由顺丰速运发出，学员签收前可随时在「我的课程 -> 资料下载」查阅同步电子版讲义。"
          }
        ],
        card: {
          type: "logistics",
          orderId: "ORD-20261204",
          carrier: "顺丰速运",
          tracking: "SF1029485712",
          eta: "明日 14:00 前",
          currentStep: 1
        },
        followups: ["修改收件地址", "电子讲义下载入口", "转人工班主任"]
      });
      return;
    }

    if (sceneKey === "confirm") {
      state.contextPath = "/billing";
      setAgentHeader("ai");
      state.messages = [
        { id: "u_cf1", role: "user", text: "我们 12 月 2 日测试脚本死循环多扣了 1,280 元超额调用费，能申请首次误触发减免吗？" }
      ];
      mountChatFresh();
      runLiveStream({
        steps: [
          { title: "调用工具 billing_get_overage_detail", detail: "workspace='ws_xinglan_01' · 超额 ¥1,280 (42,600 次)", ms: "180ms" },
          { title: "校验 AOP 护栏规则", detail: "金额 1,280 元 > 自动上限 500 元 · 需用户确认后转人工审批", ms: "110ms" }
        ],
        summaryLabel: "已完成 2 步核查 · 0.3s",
        fullText: "已核实工作空间「星澜科技」在 12 月 2 日由密钥 sk_test_88a1 产生 1,280 元超额调用费，符合首次误触发 50% 额度抵扣政策 [1]。由于金额超出 500 元自动受理上限，请核对下方申请单并确认提交，财务审核预计在 4 小时内完成。",
        citations: [
          {
            idx: 1,
            title: "《企业版超额计费与首次减免 SOP》",
            score: "0.94",
            excerpt: "因研发测试脚本首次误触发产生超额费用，可申请一次性 50% 额度抵扣；超过 500 元须经客户确认后自动创建财务加急审批单。"
          }
        ],
        card: {
          type: "confirm",
          status: "pending",
          title: "超额调用额度抵扣申请确认",
          workspace: "星澜科技 (ws_xinglan_01)",
          overage: "¥1,280.00",
          creditAmount: "¥640.00 (50% 抵扣)",
          ticketId: "#FN-20261205"
        },
        followups: ["如何给测试密钥设置调用上限？", "转接专属客户经理"]
      });
      return;
    }

    if (sceneKey === "handoff") {
      state.contextPath = "/billing";
      setAgentHeader("ai");
      state.messages = [
        { id: "u_hf1", role: "user", text: "我们集团 6 个子公司要统一私有化部署，涉及到多法人主体合同和等保三级要求，直接帮我转人工方案顾问。" }
      ];
      mountChatFresh();
      runLiveStream({
        steps: [
          { title: "意图识别与路由判断", detail: "命中高价值企业私有化商机 · 触发无损转人工", ms: "130ms" },
          { title: "打包 Handoff Context Pack", detail: "已附加当前页 /billing、客户企业档案与核心诉求摘要", ms: "95ms" }
        ],
        summaryLabel: "已触发无损转接 · 0.2s",
        fullText: "明白，多主体合同与等保三级私有化方案已为您直连高级架构顾问，无需重复说明需求，我已将您的核心诉求同步至坐席工作台。",
        citations: [],
        card: {
          type: "handoff",
          status: "connecting",
          reason: "企业私有化定制与多主体合规对接",
          contextTags: ["6 个子品牌多站点", "私有化等保三级", "当前页 /billing"],
          agentName: "陈默 · 资深方案顾问"
        },
        onComplete: (msgObj) => {
          state.handoffTimer = setTimeout(() => {
            if (state.tab !== "chat") return;
            msgObj.card.status = "connected";
            patchMessageInPlace(msgObj, false);
            setAgentHeader("human");
            const humanMsg = {
              id: `h_${Date.now()}`,
              role: "human",
              senderName: "陈默 · 专属顾问",
              text: "林总您好，我是方案顾问陈默，刚刚已经收到 AI 同步过来的 6 品牌私有化与等保三级需求摘要。我们支持单集群多租户白标隔离和内网私有模型接入，方便留个微信或电话，我发您一份《私有化等保合规架构清单》？"
            };
            state.messages.push(humanMsg);
            appendMessageNode(humanMsg, false);
          }, 1300);
        }
      });
      return;
    }

    if (sceneKey === "csat") {
      state.contextPath = "/orders";
      setAgentHeader("ai");
      state.messages = [
        { id: "u_cs1", role: "user", text: "好的，顺丰单号收到了，电子讲义也找到啦，非常清楚。" },
        {
          id: "a_cs1",
          role: "ai",
          text: "很高兴帮到您。学习过程中有任何问题随时点击右下角找我。方便花 2 秒为本次服务打个分吗？",
          card: { type: "csat", selected: null }
        }
      ];
      mountChatFresh();
    }
  }

  function seedRagConversation(animated) {
    state.messages = [
      { id: "u_rag1", role: "user", text: "我们前端是 Next.js App Router，接入你们的悬浮客服后，切路由时上下文怎么同步？如何防止身份伪造？" }
    ];

    const spec = {
      steps: [
        { title: "读取宿主页面上下文", detail: "origin=docs.liekan.ai · path=/api/hmac", ms: "64ms" },
        { title: "Hybrid RAG 检索 + Rerank", detail: "BM25 + pgvector 召回 6 条 · 精排保留 2 条", ms: "310ms" },
        { title: "Supervisor 事实一致性校验", detail: "置信度 0.96 · 全部声明均有文档溯源", ms: "140ms" }
      ],
      summaryLabel: "已完成 3 步核查 · 0.5s",
      fullText: "接入单页应用（SPA）只需关注两项配置：\n\n1. 路由自动同步：在站点后台开启 SPA 路由监听后，loader.js 会自动捕获 History pushState 与 popstate 变更，将最新 URL 与标题通过 postMessage 同步给 AI 引擎 [1]。\n2. 身份防伪造：对于已登录用户，由宿主后端用站点密钥计算 HMAC-SHA256 签名并透传至前端初始化配置，网关验签通过后才开放查单与账务工具 [2]。",
      code: `// 服务端生成 HMAC-SHA256 签名
const hmac = crypto
  .createHmac("sha256", SITE_SECRET)
  .update(\`\${user.id}:\${timestamp}\`)
  .digest("hex");`,
      citations: [
        {
          idx: 1,
          title: "《Widget SDK SPA 适配文档》",
          score: "0.96",
          excerpt: "loader.js 默认支持 History API 监听，自动追踪 pushState、replaceState 与 popstate 路由切换，并同步 URL、标题及页面停留时长。"
        },
        {
          idx: 2,
          title: "《HMAC-SHA256 身份验签规范》",
          score: "0.94",
          excerpt: "登录用户身份必须由宿主服务端签名（HMAC-SHA256 + 5 分钟防重放窗口），彻底阻断前端篡改 user_id 越权查询。"
        }
      ],
      followups: ["查看完整 Next.js 接入示例", "如何配置域名白名单？", "测试订单查询卡片"]
    };

    if (animated) {
      mountChatFresh();
      runLiveStream(spec);
    } else {
      state.messages.push({
        id: "a_rag1",
        role: "ai",
        text: spec.fullText,
        code: spec.code,
        citations: spec.citations,
        openCiteIdx: null,
        trace: { running: false, open: false, label: spec.summaryLabel, steps: spec.steps },
        followups: spec.followups,
        feedback: null
      });
    }
  }

  /* =========================================================
     SMOOTH ZERO-FLICKER STREAMING ENGINE
     ========================================================= */
  function runLiveStream(spec) {
    clearAsyncTimers();
    state.streaming = true;
    state.autoScrollLocked = true;
    updateComposerSubmitButton();

    // Keep trace collapsed (fixed single-line pill) while running so height NEVER collapses/jumps!
    const msgObj = {
      id: `a_${Date.now()}`,
      role: "ai",
      text: "",
      code: null,
      citations: [],
      openCiteIdx: null,
      card: null,
      followups: [],
      feedback: null,
      streaming: true,
      trace: {
        running: true,
        open: false,
        label: spec.steps[0].title + "...",
        steps: [spec.steps[0]]
      }
    };

    state.messages.push(msgObj);
    appendMessageNode(msgObj, true);

    let stepIdx = 1;
    const stepAdvance = () => {
      if (!state.streaming) return;
      if (stepIdx < spec.steps.length) {
        msgObj.trace.steps.push(spec.steps[stepIdx]);
        msgObj.trace.label = spec.steps[stepIdx].title + "...";
        stepIdx++;
        // Update ONLY the single-line trace label text (zero layout height change!)
        const box = document.querySelector(`[data-trace-box="${msgObj.id}"]`);
        if (box) {
          const lb = box.querySelector(".trace-label-text");
          if (lb) lb.textContent = msgObj.trace.label;
        }
        state.stepTimer = setTimeout(stepAdvance, 280);
      } else {
        msgObj.trace.running = false;
        msgObj.trace.label = spec.summaryLabel;
        // Patch trace bar cleanly in-place with all completed steps ready for click-to-expand
        patchMessageInPlace(msgObj, true);

        let cursor = 0;
        const full = spec.fullText;
        state.streamTimer = setInterval(() => {
          if (!state.streaming) {
            clearInterval(state.streamTimer);
            state.streamTimer = null;
            return;
          }
          cursor = Math.min(full.length, cursor + 6);
          msgObj.text = full.slice(0, cursor);
          if (cursor >= full.length) {
            clearInterval(state.streamTimer);
            state.streamTimer = null;
            state.streaming = false;
            msgObj.streaming = false;
            msgObj.code = spec.code || null;
            msgObj.citations = spec.citations || [];
            msgObj.card = spec.card || null;
            msgObj.followups = spec.followups || [];
            patchMessageInPlace(msgObj, true);
            updateComposerSubmitButton();
            if (spec.onComplete) spec.onComplete(msgObj);
          } else {
            patchStreamingTextOnly(msgObj);
          }
        }, 28);
      }
    };

    state.stepTimer = setTimeout(stepAdvance, 300);
  }

  function handleUserSubmit(rawText) {
    const text = rawText.trim();
    if (!text) return;

    if (state.streaming) stopStreaming();

    const userMsg = {
      id: `u_${Date.now()}`,
      role: "user",
      text,
      attachment: state.pendingAttachment
    };
    state.messages.push(userMsg);
    state.pendingAttachment = null;

    if (state.tab !== "chat" || state.mountedTab !== "chat") {
      mountChatFresh();
    } else {
      appendMessageNode(userMsg, true);
      updateComposerPills();
      const inp = $("#odComposerInput");
      if (inp) {
        inp.value = "";
        inp.style.height = "auto";
      }
    }

    const q = text.toLowerCase();
    if (q.includes("人工") || q.includes("班主任") || q.includes("经理")) {
      runLiveStream({
        steps: [
          { title: "识别人工服务诉求", detail: "匹配直连人工策略 · 打包当前对话上下文", ms: "110ms" }
        ],
        summaryLabel: "已触发无损转接 · 0.1s",
        fullText: "好的，正在为您接通专属人工顾问，当前对话历史与页面上下文已一并同步。",
        card: {
          type: "handoff",
          status: "connecting",
          reason: "用户主动请求人工协助",
          contextTags: [`当前页 ${state.contextPath}`, "上下文已完整携带"],
          agentName: "陈默 · 专属顾问"
        },
        onComplete: (msgObj) => {
          state.handoffTimer = setTimeout(() => {
            if (state.tab !== "chat") return;
            msgObj.card.status = "connected";
            patchMessageInPlace(msgObj, false);
            setAgentHeader("human");
            const humanMsg = {
              id: `h_${Date.now()}`,
              role: "human",
              senderName: "陈默 · 专属顾问",
              text: "您好，我是顾问陈默，已经看到您刚才的问题记录，请问具体想先处理哪一项？"
            };
            state.messages.push(humanMsg);
            appendMessageNode(humanMsg, false);
          }, 1200);
        }
      });
      return;
    }

    if (q.includes("订单") || q.includes("ord") || q.includes("物流")) {
      runLiveStream({
        steps: [
          { title: "调用工具 order_query_logistics", detail: "order_id='ORD-20261204' -> 运输中", ms: "210ms" }
        ],
        summaryLabel: "已完成 1 步工具查询 · 0.2s",
        fullText: "已为您查到订单 ORD-20261204 的最新物流节点 [1]，点击下方卡片可一键复制顺丰单号。",
        citations: [
          {
            idx: 1,
            title: "《课程教材发货与签收指南》",
            score: "0.95",
            excerpt: "顺丰速运预计次日送达，运单号支持直接在顺丰小程序查看派件员信息。"
          }
        ],
        card: {
          type: "logistics",
          orderId: "ORD-20261204",
          carrier: "顺丰速运",
          tracking: "SF1029485712",
          eta: "明日 14:00 前",
          currentStep: 1
        },
        followups: ["转人工班主任", "如何查看电子讲义？"]
      });
      return;
    }

    if (q.includes("账单") || q.includes("减免") || q.includes("1280") || q.includes("1,280")) {
      runLiveStream({
        steps: [
          { title: "调用工具 billing_get_overage_detail", detail: "workspace='ws_xinglan_01' · 超额 ¥1,280", ms: "180ms" },
          { title: "核对减免护栏上限", detail: "超出 500 元自动阈值 · 生成确认卡", ms: "90ms" }
        ],
        summaryLabel: "已完成 2 步核查 · 0.3s",
        fullText: "已核对 12 月超额明细（1,280 元），符合首次误触发 50% 额度抵扣条件 [1]。请在下方卡片确认提交财务审核。",
        citations: [
          {
            idx: 1,
            title: "《企业版超额计费与首次减免 SOP》",
            score: "0.94",
            excerpt: "研发测试脚本首次误触发超额，支持提交 50% 抵扣审批单。"
          }
        ],
        card: {
          type: "confirm",
          status: "pending",
          title: "超额调用额度抵扣申请确认",
          workspace: "星澜科技 (ws_xinglan_01)",
          overage: "¥1,280.00",
          creditAmount: "¥640.00 (50% 抵扣)",
          ticketId: "#FN-20261205"
        },
        followups: ["给 API Key 设置限流预警", "转人工客服"]
      });
      return;
    }

    runLiveStream({
      steps: [
        { title: "读取页面上下文", detail: `path=${state.contextPath}`, ms: "52ms" },
        { title: "Hybrid RAG 混合检索", detail: "命中 1 篇高相关文档 · Rerank 0.92", ms: "240ms" }
      ],
      summaryLabel: "已完成 2 步核查 · 0.3s",
      fullText: `已结合您当前所在页面（${state.contextPath}）检索知识库 [1]：猎看Agent客服系统（AIChat）支持单后台管理多站点白标、实时工具调用与无损转人工。您可以点击下方快捷入口体验物流卡片、账单确认卡或直接转人工顾问。`,
      citations: [
        {
          idx: 1,
          title: "《AIChat 多端适配产品指南》",
          score: "0.92",
          excerpt: "每个接入网站通过唯一 siteKey 加载 Shadow DOM 气泡与沙箱 iframe，自动同步 SPA 路由上下文并执行站点级知识库前置过滤。"
        }
      ],
      followups: ["测试订单查询卡片", "申请 12 月账单减免", "转人工顾问"]
    });
  }

  /* =========================================================
     TAB RENDERERS (Home / Chat / Help)
     ========================================================= */
  function renderHomeTab() {
    const ctx = CONTEXT_MAP[state.contextPath] || CONTEXT_MAP["/billing"];
    return `
      <div class="od-scroll-area">
        <div class="home-greeting">
          <h2>早上好，林致远</h2>
          <p>AIChat 实时在线，可直接解答或办理业务</p>
        </div>

        <button type="button" class="home-cta-card" id="homeStartChat">
          <div>
            <strong>向 AI 顾问发起咨询</strong>
            <small>通常 1 秒内响应 · 支持随时无损转人工</small>
          </div>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 5l7 7-7 7"/></svg>
        </button>

        <div class="home-card">
          <div class="home-ctx-tag">正在浏览 · ${esc(ctx.label)} (${esc(state.contextPath)})</div>
          <div style="font-size:12px;color:var(--od-sub);margin-bottom:4px;">基于当前页面的推荐问题</div>
          ${ctx.suggestions
            .map(
              (q) => `
            <button type="button" class="home-q-btn" data-quick-send="${esc(q)}">
              <span>${esc(q)}</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m9 6 6 6-6 6"/></svg>
            </button>
          `
            )
            .join("")}
        </div>

        <div class="home-card">
          <div style="font-size:12px;font-weight:700;margin-bottom:8px;">快速检索帮助文档</div>
          <div style="position:relative;">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--od-faint)" stroke-width="1.8" style="position:absolute;left:11px;top:11px;"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <input type="search" class="home-search-input" id="homeHelpSearch" placeholder="搜索计费规则、HMAC 验签、物流..." />
          </div>
        </div>
      </div>
    `;
  }

  function renderHelpTab() {
    if (state.activeArticleId) {
      const art = HELP_ARTICLES.find((a) => a.id === state.activeArticleId) || HELP_ARTICLES[0];
      return `
        <div class="od-scroll-area">
          <button type="button" class="od-btn" id="btnHelpBack" style="min-height:32px;font-size:12px;margin-bottom:12px;">← 返回帮助列表</button>
          <div class="home-card">
            <span class="od-badge blue">${esc(art.category)}</span>
            <h3 style="font-size:15px;font-weight:700;margin:8px 0 10px;line-height:1.45;">${esc(art.title)}</h3>
            <div style="font-size:13px;line-height:1.72;color:var(--od-sub);white-space:pre-line;">${esc(art.body)}</div>
          </div>
          <button type="button" class="od-btn od-btn-primary" style="width:100%;" data-quick-send="关于《${esc(art.title)}》，我还想继续了解细节">仍有疑问？直接向 AI 追问</button>
        </div>
      `;
    }

    const q = state.helpQuery.trim().toLowerCase();
    const list = HELP_ARTICLES.filter(
      (a) => !q || a.title.toLowerCase().includes(q) || a.summary.toLowerCase().includes(q) || a.category.toLowerCase().includes(q)
    );

    return `
      <div class="od-scroll-area">
        <div style="position:relative;margin-bottom:12px;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--od-faint)" stroke-width="1.8" style="position:absolute;left:11px;top:11px;"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="search" class="home-search-input" id="helpSearchInput" value="${esc(state.helpQuery)}" placeholder="搜索产品文档、计费或接入指南..." />
        </div>
        ${
          list.length === 0
            ? `<div style="text-align:center;padding:28px 12px;color:var(--od-sub);">未找到相关文档，可直接切换到「对话」向 AI 提问</div>`
            : list
                .map(
                  (a) => `
              <button type="button" class="help-article-item" data-open-art="${a.id}">
                <div>
                  <span class="od-badge blue" style="margin-bottom:5px;">${esc(a.category)}</span>
                  <strong>${esc(a.title)}</strong>
                  <small>${esc(a.summary)}</small>
                </div>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--od-faint)" stroke-width="1.8"><path d="m9 6 6 6-6 6"/></svg>
              </button>
            `
                )
                .join("")
        }
      </div>
    `;
  }

  function renderChatShell() {
    const msgsHtml = state.messages
      .map((msg, idx) => renderSingleMessageHtml(msg, idx === state.messages.length - 1))
      .join("");

    return `
      <div class="chat-stream" id="chatStream">
        <div class="chat-date-sep">今天 · 已启用端到端加密</div>
        ${msgsHtml}
      </div>

      <button type="button" class="scroll-bottom-btn" id="scrollBottomBtn">↓ 回到底部</button>

      <div class="od-composer-wrap">
        <form class="od-composer" id="odComposerForm">
          <div class="composer-ctx-row" id="composerCtxRow"></div>
          <textarea id="odComposerInput" rows="1" placeholder="输入您的问题，Enter 发送，Shift+Enter 换行..."></textarea>
          <div class="composer-foot">
            <div class="composer-tools">
              <button type="button" class="tool-mini-btn" id="btnMockAttach" aria-label="添加截图或账单附件">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
                <span>附件</span>
              </button>
              <button type="button" class="tool-mini-btn" id="btnAskHuman">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                <span>转人工</span>
              </button>
            </div>
            <div id="composerSubmitSlot"></div>
          </div>
        </form>
      </div>
    `;
  }

  function renderTabBody() {
    const container = $("#odTabBody");
    if (state.tab === "home") {
      container.innerHTML = renderHomeTab();
      state.mountedTab = "home";
      bindHomeHelpEvents();
      return;
    }
    if (state.tab === "help") {
      container.innerHTML = renderHelpTab();
      state.mountedTab = "help";
      bindHomeHelpEvents();
      return;
    }

    // Chat tab: mount shell once, then use delegated events + surgical patching!
    container.innerHTML = renderChatShell();
    state.mountedTab = "chat";
    updateComposerPills();
    updateComposerSubmitButton();
    bindChatShellEvents();
    pinScrollToBottom(true);
  }

  /* =========================================================
     DELEGATED CHAT EVENTS (Zero listener thrash, zero scroll jump)
     ========================================================= */
  function bindChatShellEvents() {
    const stream = $("#chatStream");
    const scrollBtn = $("#scrollBottomBtn");

    stream.addEventListener("scroll", syncScrollPill, { passive: true });
    scrollBtn.addEventListener("click", () => {
      state.autoScrollLocked = true;
      stream.scrollTo({ top: stream.scrollHeight, behavior: "smooth" });
    });

    // Event delegation inside #chatStream
    stream.addEventListener("click", (e) => {
      const traceBtn = e.target.closest("[data-toggle-trace]");
      if (traceBtn) {
        const m = state.messages.find((x) => x.id === traceBtn.dataset.toggleTrace);
        if (m && m.trace) {
          m.trace.open = !m.trace.open;
          // Toggle class directly on existing DOM node so CSS grid-template-rows animates with ZERO jump!
          const box = stream.querySelector(`[data-trace-box="${m.id}"]`);
          if (box) box.classList.toggle("open", m.trace.open);
        }
        return;
      }

      const citeBtn = e.target.closest("[data-cite-msg]");
      if (citeBtn) {
        const m = state.messages.find((x) => x.id === citeBtn.dataset.citeMsg);
        const idx = Number(citeBtn.dataset.citeIdx);
        if (m) {
          m.openCiteIdx = m.openCiteIdx === idx ? null : idx;
          patchMessageInPlace(m, false);
        }
        return;
      }

      const copyTrack = e.target.closest("[data-copy-track]");
      if (copyTrack) {
        navigator.clipboard?.writeText(copyTrack.dataset.copyTrack).catch(() => {});
        showToast(`已复制顺丰单号 ${copyTrack.dataset.copyTrack}`);
        return;
      }

      const confirmBtn = e.target.closest("[data-confirm-act]");
      if (confirmBtn) {
        const m = state.messages.find((x) => x.id === confirmBtn.dataset.msg);
        if (m && m.card) {
          m.card.status = confirmBtn.dataset.confirmAct;
          showToast(m.card.status === "confirmed" ? "减免审批单已提交" : "已取消提交");
          patchMessageInPlace(m, false);
        }
        return;
      }

      const csatBtn = e.target.closest("[data-csat]");
      if (csatBtn) {
        const m = state.messages.find((x) => x.id === csatBtn.dataset.msg);
        if (m && m.card) {
          m.card.selected = csatBtn.dataset.csat;
          showToast("感谢您的评价，已同步至质检系统");
          patchMessageInPlace(m, false);
        }
        return;
      }

      const copyMsg = e.target.closest("[data-copy-msg]");
      if (copyMsg) {
        const m = state.messages.find((x) => x.id === copyMsg.dataset.copyMsg);
        if (m) {
          navigator.clipboard?.writeText(m.text).catch(() => {});
          showToast("回复内容已复制");
        }
        return;
      }

      const copyCode = e.target.closest("[data-copy-code]");
      if (copyCode) {
        const m = state.messages.find((x) => x.id === copyCode.dataset.copyCode);
        if (m && m.code) {
          navigator.clipboard?.writeText(m.code).catch(() => {});
          showToast("代码片段已复制");
        }
        return;
      }

      const fbBtn = e.target.closest("[data-fb]");
      if (fbBtn) {
        const m = state.messages.find((x) => x.id === fbBtn.dataset.msg);
        if (m) {
          m.feedback = m.feedback === fbBtn.dataset.fb ? null : fbBtn.dataset.fb;
          if (m.feedback === "up") showToast("已记录正面反馈");
          patchMessageInPlace(m, false);
        }
        return;
      }

      const fbReason = e.target.closest("[data-fb-reason]");
      if (fbReason) {
        showToast(`已记录反馈原因：${fbReason.dataset.fbReason}`);
        return;
      }

      const quickSend = e.target.closest("[data-quick-send]");
      if (quickSend) {
        handleUserSubmit(quickSend.dataset.quickSend);
      }
    });

    // Composer events
    const ctxRow = $("#composerCtxRow");
    ctxRow.addEventListener("click", (e) => {
      if (e.target.closest("[data-remove-ctx]")) {
        state.includeContext = false;
        updateComposerPills();
      } else if (e.target.closest("[data-remove-att]")) {
        state.pendingAttachment = null;
        updateComposerPills();
      }
    });

    $("#btnMockAttach").addEventListener("click", () => {
      state.pendingAttachment = "12月账单异常明细截图.png (248 KB)";
      updateComposerPills();
      showToast("已附加测试截图");
    });

    $("#btnAskHuman").addEventListener("click", () => handleUserSubmit("帮我转接人工顾问"));

    $("#composerSubmitSlot").addEventListener("click", (e) => {
      if (e.target.closest("#btnStopStream")) {
        stopStreaming();
        showToast("已停止生成");
      }
    });

    const input = $("#odComposerInput");
    input.addEventListener("input", () => {
      input.style.height = "auto";
      input.style.height = Math.min(92, input.scrollHeight) + "px";
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleUserSubmit(input.value);
      }
    });
    $("#odComposerForm").addEventListener("submit", (e) => {
      e.preventDefault();
      handleUserSubmit(input.value);
    });
  }

  function bindHomeHelpEvents() {
    if ($("#homeStartChat")) {
      $("#homeStartChat").onclick = () => {
        mountChatFresh();
        $("#odComposerInput")?.focus();
      };
    }
    if ($("#homeHelpSearch")) {
      $("#homeHelpSearch").onkeydown = (e) => {
        if (e.key === "Enter") {
          state.helpQuery = e.target.value;
          state.tab = "help";
          state.activeArticleId = null;
          applyWindowChrome();
          renderTabBody();
        }
      };
    }
    if ($("#helpSearchInput")) {
      $("#helpSearchInput").oninput = (e) => {
        state.helpQuery = e.target.value;
        renderTabBody();
        const el = $("#helpSearchInput");
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      };
    }
    $$("[data-open-art]").forEach((b) => {
      b.onclick = () => {
        state.activeArticleId = b.dataset.openArt;
        renderTabBody();
      };
    });
    if ($("#btnHelpBack")) {
      $("#btnHelpBack").onclick = () => {
        state.activeArticleId = null;
        renderTabBody();
      };
    }
    $$("[data-quick-send]").forEach((b) => {
      b.onclick = () => handleUserSubmit(b.dataset.quickSend);
    });
  }

  /* =========================================================
     GLOBAL STUDIO & CHROME EVENTS
     ========================================================= */
  $$("[data-mode]").forEach((b) => {
    b.onclick = () => {
      state.mode = b.dataset.mode;
      state.minimized = false;
      applyWindowChrome();
    };
  });

  $$("[data-theme]").forEach((b) => {
    b.onclick = () => {
      state.theme = b.dataset.theme;
      applyWindowChrome();
    };
  });

  $$("[data-ctx]").forEach((b) => {
    b.onclick = () => {
      state.contextPath = b.dataset.ctx;
      state.includeContext = true;
      applyWindowChrome();
      if (state.tab === "chat") updateComposerPills();
      else renderTabBody();
      showToast(`已切换宿主上下文至 ${state.contextPath}`);
    };
  });

  $$("[data-scene]").forEach((b) => {
    b.onclick = () => loadScenario(b.dataset.scene);
  });

  $$("[data-tab]").forEach((b) => {
    b.onclick = () => {
      if (state.tab === b.dataset.tab) return;
      state.tab = b.dataset.tab;
      state.activeArticleId = null;
      applyWindowChrome();
      renderTabBody();
    };
  });

  $("#btnToggleExpand").onclick = () => {
    state.mode = state.mode === "expanded" ? "floating" : "expanded";
    applyWindowChrome();
  };

  $("#btnResetThread").onclick = () => {
    clearAsyncTimers();
    state.streaming = false;
    setAgentHeader("ai");
    state.messages = [
      {
        id: `a_init_${Date.now()}`,
        role: "ai",
        text: "您好，我是猎看智能顾问。可以直接向我咨询产品能力、查订单物流、核对账单，或点击下方快捷问题体验。",
        followups: ["查询订单 ORD-20261204 物流进度", "申请 12 月账单超额减免", "Next.js 如何同步 SPA 路由？"]
      }
    ];
    mountChatFresh();
    showToast("已开启新对话");
  };

  $("#btnMinimize").onclick = () => {
    if (state.mode === "drawer") state.mode = "floating";
    state.minimized = true;
    applyWindowChrome();
  };

  $("#btnRestoreWidget").onclick = () => {
    state.minimized = false;
    applyWindowChrome();
  };

  // Initial mount
  seedRagConversation(false);
  applyWindowChrome();
  renderTabBody();
})();
