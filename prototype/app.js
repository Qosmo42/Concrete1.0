/* 猎看Agent客服系统 (AIChat) Interactive Prototype Controller */

(function () {
  const DATA = window.OMNIDESK_DATA;

  const state = {
    view: "overview",
    trendRange: "7d",
    // Inbox state
    inboxFilter: "all",
    inboxSearch: "",
    activeConvId: DATA.conversations[0].id,
    composerMode: "reply", // reply | note
    // Sites state
    activeSiteId: DATA.sites[0].id,
    siteTab: "embed", // embed | theme | triggers
    embedSnippetMode: "basic", // basic | hmac
    // Sandbox state
    sandboxSiteId: DATA.sites[0].id,
    sandboxViewport: "desktop", // desktop | mobile
    sandboxRouteIdx: 0,
    sandboxWidgetOpen: true,
    sandboxProactiveVisible: true,
    sandboxChats: {},
    sandboxLogs: [],
    // AI Engine state
    aiTab: "procedures", // procedures | guardrails | connectors
    confidenceThreshold: 72,
    refundCap: 500,
    routerModel: "gemini-2.5-flash / qwen-turbo (Router <300ms)",
    reasonerModel: "claude-3.7-sonnet / gpt-4.1 (Reasoner)",
    supervisorEnabled: true,
    // Knowledge state
    kbFilterType: "all",
    ragQuery: "React 单页应用怎么同步路由上下文？"
  };

  // Initialize sandbox chats per site
  DATA.sites.forEach((site) => {
    state.sandboxChats[site.id] = [
      { role: "bot", text: site.welcome, citations: [] }
    ];
  });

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
    const el = $("#toastPill");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  function getSite(id) {
    return DATA.sites.find((s) => s.id === id) || DATA.sites[0];
  }

  function updateSidebarCounts() {
    const pending = DATA.conversations.filter((c) => c.status === "handoff_pending").length;
    const pEl = $("#navPendingCount");
    pEl.textContent = String(pending);
    pEl.style.display = pending > 0 ? "" : "none";
    $("#navSiteCount").textContent = String(DATA.sites.length);
    $("#navKbCount").textContent = String(DATA.knowledgeSources.length);
  }

  function pushSandboxLog(eventName, payload) {
    const now = new Date();
    const ts = now.toTimeString().slice(0, 8);
    state.sandboxLogs.unshift({ ts, event: eventName, payload });
    if (state.sandboxLogs.length > 6) state.sandboxLogs.pop();
  }

  function setView(viewName, extra = {}) {
    state.view = viewName;
    if (extra.siteId && viewName === "sites") state.activeSiteId = extra.siteId;
    if (extra.siteId && viewName === "sandbox") {
      state.sandboxSiteId = extra.siteId;
      state.sandboxRouteIdx = 0;
    }
    $$(".nav-item").forEach((btn) => {
      btn.classList.toggle("on", btn.dataset.view === viewName);
    });
    closeMobileDrawer();
    render();
  }

  /* =========================================================
     VIEW 1: OVERVIEW
     ========================================================= */
  function renderTrendSvg(rangeKey) {
    const series = DATA.trends[rangeKey];
    const W = 520;
    const H = 200;
    const padL = 38;
    const padR = 14;
    const padT = 16;
    const padB = 28;
    const chartW = W - padL - padR;
    const chartH = H - padT - padB;
    const maxVal = Math.max(...series.aiSolved) * 1.15;

    const xAt = (i) =>
      series.labels.length === 1
        ? padL + chartW / 2
        : padL + (i / (series.labels.length - 1)) * chartW;
    const yAt = (v) => padT + chartH - (v / maxVal) * chartH;

    const aiPts = series.aiSolved.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(" ");
    const huPts = series.humanHandoff.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(" ");
    const aiArea = `${padL},${padT + chartH} ${aiPts} ${xAt(series.labels.length - 1).toFixed(1)},${padT + chartH}`;

    const gridLines = [0, 0.25, 0.5, 0.75, 1]
      .map((ratio) => {
        const y = (padT + chartH * (1 - ratio)).toFixed(1);
        const val = Math.round(maxVal * ratio);
        return `
          <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#E9ECF1" stroke-width="1"/>
          <text x="${padL - 8}" y="${Number(y) + 4}" text-anchor="end" font-size="10.5" fill="#9AA3B2">${val}</text>
        `;
      })
      .join("");

    const xLabels = series.labels
      .map((lb, i) => `<text x="${xAt(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="#9AA3B2">${esc(lb)}</text>`)
      .join("");

    const aiDots = series.aiSolved
      .map((v, i) => `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(v).toFixed(1)}" r="3.5" fill="#FFFFFF" stroke="#0F62FE" stroke-width="2"><title>${series.labels[i]} AI解决: ${v}</title></circle>`)
      .join("");

    const huDots = series.humanHandoff
      .map((v, i) => `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(v).toFixed(1)}" r="3.2" fill="#FFFFFF" stroke="#B7791F" stroke-width="2"><title>${series.labels[i]} 人工接管: ${v}</title></circle>`)
      .join("");

    return `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:100%;overflow:visible;">
        <defs>
          <linearGradient id="aiGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0F62FE" stop-opacity="0.16" />
            <stop offset="100%" stop-color="#0F62FE" stop-opacity="0.01" />
          </linearGradient>
        </defs>
        ${gridLines}
        <polygon points="${aiArea}" fill="url(#aiGrad)" />
        <polyline points="${aiPts}" fill="none" stroke="#0F62FE" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />
        <polyline points="${huPts}" fill="none" stroke="#B7791F" stroke-width="2" stroke-dasharray="4 3" stroke-linejoin="round" stroke-linecap="round" />
        ${aiDots}
        ${huDots}
        ${xLabels}
      </svg>
    `;
  }

  function renderOverview() {
    $("#pageTitle").textContent = "总览看板";
    $("#toolbarActions").innerHTML = `
      <button type="button" class="btn" id="btnOverviewInbox">进入协同工作台</button>
      <button type="button" class="btn btn-soft" id="btnOverviewSandbox">多端沙盒预览</button>
    `;
    $("#btnOverviewInbox").onclick = () => setView("inbox");
    $("#btnOverviewSandbox").onclick = () => setView("sandbox");

    const m = DATA.metrics;
    const livePending = DATA.conversations.filter((c) => c.status === "handoff_pending").length;
    const liveHandoffNote = livePending > 0 ? `${livePending} 条会话待人工接管` : "当前无排队会话";
    const html = `
      <section class="ph-metrics" aria-label="核心服务指标">
        <div class="ph-metric">
          <div class="ph-metric-top">
            <span class="ph-metric-label">AI 解决率</span>
            <span class="badge badge-${m.aiResolutionRate.tone}">${m.aiResolutionRate.delta}</span>
          </div>
          <strong class="num">${m.aiResolutionRate.value}</strong>
          <div class="ph-metric-foot">${m.aiResolutionRate.note}</div>
        </div>
        <div class="ph-metric">
          <div class="ph-metric-top">
            <span class="ph-metric-label">今日会话总量</span>
            <span class="badge badge-${m.todaySessions.tone}">${m.todaySessions.delta}</span>
          </div>
          <strong class="num">${m.todaySessions.value}</strong>
          <div class="ph-metric-foot">${m.todaySessions.note}</div>
        </div>
        <div class="ph-metric">
          <div class="ph-metric-top">
            <span class="ph-metric-label">平均首次响应</span>
            <span class="badge badge-${m.avgFirstResponse.tone}">${m.avgFirstResponse.delta}</span>
          </div>
          <strong class="num">${m.avgFirstResponse.value}</strong>
          <div class="ph-metric-foot">${m.avgFirstResponse.note}</div>
        </div>
        <div class="ph-metric">
          <div class="ph-metric-top">
            <span class="ph-metric-label">人机转接率</span>
            <span class="badge badge-${m.handoffRate.tone}">${m.handoffRate.delta}</span>
          </div>
          <strong class="num">${m.handoffRate.value}</strong>
          <div class="ph-metric-foot">${liveHandoffNote}</div>
        </div>
      </section>

      <section class="grid-2">
        <div class="ph-panel">
          <div class="ph-panel-head">
            <h2>会话解决趋势</h2>
            <div style="display:flex;align-items:center;gap:12px;">
              <div class="chart-legend">
                <span class="legend-item"><i class="legend-swatch" style="background:#0F62FE;"></i>AI 独立解决</span>
                <span class="legend-item"><i class="legend-swatch" style="background:#B7791F;"></i>人工接管</span>
              </div>
              <div class="seg-tabs">
                <button type="button" class="seg-tab ${state.trendRange === "7d" ? "on" : ""}" data-trend="7d">7天</button>
                <button type="button" class="seg-tab ${state.trendRange === "30d" ? "on" : ""}" data-trend="30d">30天</button>
              </div>
            </div>
          </div>
          <div class="ph-panel-body">
            <div class="chart-box">${renderTrendSvg(state.trendRange)}</div>
          </div>
        </div>

        <div class="ph-panel">
          <div class="ph-panel-head">
            <h2>各网页端 AI 解决率</h2>
            <span class="badge badge-blue">按站点独立统计</span>
          </div>
          <div class="ph-panel-body">
            <div class="site-bars">
              ${DATA.sites
                .map(
                  (s) => `
                <div class="site-bar-row">
                  <div class="site-bar-meta">
                    <span class="site-bar-name"><i class="site-dot" style="background:${s.themeColor};"></i>${esc(s.name)}</span>
                    <span class="site-bar-nums num">
                      <span>${s.todayCount} 会话</span>
                      <strong>${s.aiRate}%</strong>
                    </span>
                  </div>
                  <div class="prog"><i style="width:${s.aiRate}%;background:${s.themeColor};"></i></div>
                </div>
              `
                )
                .join("")}
            </div>
          </div>
        </div>
      </section>

      <section class="ph-panel">
        <div class="ph-panel-head">
          <h2>已接入网页端台账 <span class="ph-count">${DATA.sites.length}</span></h2>
          <button type="button" class="btn btn-primary btn-sm" id="btnAddSiteFromOverview">+ 新增接入站点</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>接入站点</th>
                <th>绑定域名</th>
                <th>运行状态</th>
                <th>身份鉴权</th>
                <th>绑定知识范围</th>
                <th>今日会话</th>
                <th>AI 解决率</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${DATA.sites
                .map(
                  (s) => `
                <tr>
                  <td>
                    <span style="display:inline-flex;align-items:center;gap:8px;font-weight:600;">
                      <i class="site-dot" style="background:${s.themeColor};"></i>${esc(s.name)}
                    </span>
                  </td>
                  <td style="font-family:var(--font-mono);font-size:12px;color:var(--color-sub);">${esc(s.domain)}</td>
                  <td><span class="badge badge-green">在线</span></td>
                  <td>${s.hmacEnabled ? '<span class="badge badge-blue">HMAC-SHA256</span>' : '<span class="badge badge-gray">匿名访问</span>'}</td>
                  <td>${esc(s.kbScope)}</td>
                  <td class="num">${s.todayCount}</td>
                  <td class="num" style="font-weight:600;">${s.aiRate}%</td>
                  <td>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn btn-sm" data-goto-sandbox="${s.id}">沙盒体验</button>
                      <button type="button" class="btn btn-sm" data-goto-site="${s.id}">配置</button>
                    </div>
                  </td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;

    $("#shellMain").innerHTML = html;

    $$("[data-trend]").forEach((btn) => {
      btn.onclick = () => {
        state.trendRange = btn.dataset.trend;
        renderOverview();
      };
    });
    $("#btnAddSiteFromOverview").onclick = () => $("#newSiteDialog").showModal();
    $$("[data-goto-sandbox]").forEach((btn) => {
      btn.onclick = () => setView("sandbox", { siteId: btn.dataset.gotoSandbox });
    });
    $$("[data-goto-site]").forEach((btn) => {
      btn.onclick = () => setView("sites", { siteId: btn.dataset.gotoSite });
    });
  }

  /* =========================================================
     VIEW 2: HUMAN-AI COLLABORATIVE INBOX
     ========================================================= */
  function statusBadge(status) {
    if (status === "ai_active") return '<span class="badge badge-blue">AI 接待中</span>';
    if (status === "handoff_pending") return '<span class="badge badge-amber">待人工接管</span>';
    if (status === "human_active") return '<span class="badge badge-green">人工跟进中</span>';
    return '<span class="badge badge-gray">已解决</span>';
  }

  function renderInbox() {
    $("#pageTitle").textContent = "人机协同工作台";
    $("#toolbarActions").innerHTML = `
      <span class="badge badge-green">坐席在线 · 自动分配开启</span>
      <button type="button" class="btn btn-soft" id="btnInboxSandbox">多端沙盒预览</button>
    `;
    $("#btnInboxSandbox").onclick = () => setView("sandbox");

    const filtered = DATA.conversations.filter((c) => {
      if (state.inboxFilter !== "all" && c.status !== state.inboxFilter) return false;
      if (state.inboxSearch.trim()) {
        const q = state.inboxSearch.trim().toLowerCase();
        const hay = `${c.visitorName} ${c.summary} ${getSite(c.siteId).name}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });

    let activeConv = filtered.find((c) => c.id === state.activeConvId) || filtered[0] || DATA.conversations[0];
    state.activeConvId = activeConv.id;
    const site = getSite(activeConv.siteId);

    const html = `
      <div class="inbox-layout">
        <!-- Left Conversation List -->
        <div class="inbox-list-col">
          <div class="inbox-list-head">
            <div class="inbox-filter-row">
              <button type="button" class="inbox-filter-btn ${state.inboxFilter === "all" ? "on" : ""}" data-ifilter="all">全部</button>
              <button type="button" class="inbox-filter-btn ${state.inboxFilter === "handoff_pending" ? "on" : ""}" data-ifilter="handoff_pending">待接管</button>
              <button type="button" class="inbox-filter-btn ${state.inboxFilter === "ai_active" ? "on" : ""}" data-ifilter="ai_active">AI中</button>
              <button type="button" class="inbox-filter-btn ${state.inboxFilter === "human_active" ? "on" : ""}" data-ifilter="human_active">人工中</button>
            </div>
            <input type="search" class="input" id="inboxSearchInput" placeholder="搜索访客、站点或摘要" value="${esc(state.inboxSearch)}" />
          </div>
          <div class="inbox-items">
            ${
              filtered.length === 0
                ? `<div style="padding:28px 12px;text-align:center;color:var(--color-faint);">暂无匹配会话</div>`
                : filtered
                    .map((c) => {
                      const cs = getSite(c.siteId);
                      const lastMsg = c.messages[c.messages.length - 1];
                      return `
                        <button type="button" class="conv-card ${c.id === activeConv.id ? "on" : ""}" data-conv="${c.id}">
                          <div class="conv-top">
                            <div class="conv-user">
                              <i class="site-dot" style="background:${cs.themeColor};"></i>
                              <strong>${esc(c.visitorName)}</strong>
                            </div>
                            <span class="conv-time">${esc(c.updatedAt)}</span>
                          </div>
                          <div class="conv-preview">${esc(lastMsg ? lastMsg.text : c.summary)}</div>
                          <div class="conv-foot">
                            <span class="conv-site-tag">${esc(cs.shortName)}</span>
                            <div style="display:flex;gap:4px;">
                              ${c.sentiment === "焦虑" ? '<span class="badge badge-red">焦虑</span>' : ""}
                              ${statusBadge(c.status)}
                            </div>
                          </div>
                        </button>
                      `;
                    })
                    .join("")
            }
          </div>
        </div>

        <!-- Center Chat Thread -->
        <div class="inbox-thread-col">
          <div class="thread-head">
            <div class="thread-head-info">
              <strong>${esc(activeConv.visitorName)}</strong>
              <span class="badge badge-gray"><i class="site-dot" style="background:${site.themeColor};"></i>${esc(site.name)}</span>
              ${activeConv.hmacVerified ? '<span class="badge badge-blue">HMAC 已验签</span>' : ""}
              ${statusBadge(activeConv.status)}
            </div>
            <div class="thread-head-actions">
              ${
                activeConv.status !== "human_active"
                  ? `<button type="button" class="btn btn-primary btn-sm" id="btnTakeOver">人工接管</button>`
                  : `<button type="button" class="btn btn-sm" id="btnReturnAi">交回 AI 托管</button>`
              }
              <button type="button" class="btn btn-sm" id="btnResolveConv">标记解决</button>
            </div>
          </div>

          <div class="thread-messages" id="threadMessages">
            ${activeConv.messages
              .map((msg) => {
                if (msg.sender === "system") {
                  return `<div class="sys-divider">${esc(msg.text)}</div>`;
                }
                const roleLabel =
                  msg.sender === "visitor"
                    ? activeConv.visitorName
                    : msg.sender === "ai"
                    ? "AIChat"
                    : msg.sender === "note"
                    ? "内部备注 · 陈默"
                    : "人工坐席 · 陈默";
                return `
                  <div class="msg-row ${msg.sender}">
                    <div class="msg-meta">
                      <span>${esc(roleLabel)}</span>
                      <span>${esc(msg.time || "刚刚")}</span>
                      ${msg.confidence ? `<span class="badge badge-blue">置信度 ${Math.round(msg.confidence * 100)}%</span>` : ""}
                    </div>
                    ${
                      msg.toolCall
                        ? `
                      <div class="msg-tool-card">
                        <div class="msg-tool-head">
                          <span>工具调用 · ${esc(msg.toolCall.name)}</span>
                          <span class="badge badge-green">执行成功</span>
                        </div>
                        <div class="msg-tool-code">${esc(msg.toolCall.args)} → ${esc(msg.toolCall.result)}</div>
                      </div>
                    `
                        : ""
                    }
                    <div class="msg-bubble">${esc(msg.text)}</div>
                    ${
                      msg.citations && msg.citations.length
                        ? `<div class="msg-citations">${msg.citations.map((ct) => `<span class="citation-chip">引用 ${esc(ct)}</span>`).join("")}</div>`
                        : ""
                    }
                  </div>
                `;
              })
              .join("")}
          </div>

          <div class="copilot-bar">
            <div class="copilot-text">
              <div class="copilot-label">AI Copilot 建议回复</div>
              <p title="${esc(activeConv.copilotSuggestion)}">${esc(activeConv.copilotSuggestion)}</p>
            </div>
            <button type="button" class="btn btn-soft btn-sm" id="btnAdoptCopilot">采纳填充</button>
          </div>

          <form class="composer" id="inboxComposerForm">
            <div class="composer-modes">
              <div class="composer-mode-btns">
                <button type="button" class="mode-pill ${state.composerMode === "reply" ? "on" : ""}" data-cmode="reply">回复访客</button>
                <button type="button" class="mode-pill ${state.composerMode === "note" ? "note-on" : ""}" data-cmode="note">内部备注</button>
              </div>
              <span style="font-size:11px;color:var(--color-faint);">发送回复将自动切换为人工接管态</span>
            </div>
            <div class="composer-row">
              <textarea class="textarea" id="composerInput" rows="2" placeholder="${state.composerMode === "reply" ? "输入回复内容，或点击上方采纳 Copilot 建议..." : "输入仅团队内部可见的协作备注..."}"></textarea>
              <button type="submit" class="btn btn-primary btn-lg">发送</button>
            </div>
          </form>
        </div>

        <!-- Right Visitor Context & SDK Telemetry -->
        <aside class="inbox-ctx-col">
          <div class="ctx-section">
            <div class="ctx-title">
              <span>AI 会话摘要</span>
              <span class="badge badge-purple">Handoff Pack</span>
            </div>
            <div class="ctx-summary">${esc(activeConv.summary)}</div>
          </div>

          <div class="ctx-section">
            <div class="ctx-title">实时页面上下文 (SDK)</div>
            <div class="ctx-kv">
              <div class="ctx-row"><span>来源站点</span><strong>${esc(site.name)}</strong></div>
              <div class="ctx-row ctx-row-stack"><span>当前 URL</span><strong style="font-family:var(--font-mono);font-size:11px;color:var(--color-brand);">${esc(activeConv.currentUrl)}</strong></div>
              <div class="ctx-row"><span>页面停留</span><strong class="num">${esc(activeConv.dwellTime)}</strong></div>
              <div class="ctx-row"><span>客户情绪</span><strong>${esc(activeConv.sentiment)}</strong></div>
              <div class="ctx-row"><span>平均置信度</span><strong class="num">${Math.round(activeConv.confidence * 100)}%</strong></div>
            </div>
          </div>

          <div class="ctx-section">
            <div class="ctx-title">访客身份档案</div>
            <div class="ctx-kv">
              <div class="ctx-row"><span>姓名</span><strong>${esc(activeConv.visitorName)}</strong></div>
              <div class="ctx-row"><span>邮箱</span><strong>${esc(activeConv.visitorEmail)}</strong></div>
              <div class="ctx-row"><span>客户层级</span><strong>${esc(activeConv.plan)}</strong></div>
              <div class="ctx-row"><span>验签方式</span><strong>${activeConv.hmacVerified ? "HMAC-SHA256 通过" : "匿名会话 Token"}</strong></div>
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;">
            <button type="button" class="btn" id="btnCreateTicket">生成关联工单</button>
            <button type="button" class="btn" id="btnOpenSiteFromInbox">在沙盒中查看该站点</button>
          </div>
        </aside>
      </div>
    `;

    $("#shellMain").innerHTML = html;

    const msgBox = $("#threadMessages");
    msgBox.scrollTop = msgBox.scrollHeight;

    $$("[data-ifilter]").forEach((btn) => {
      btn.onclick = () => {
        state.inboxFilter = btn.dataset.ifilter;
        renderInbox();
      };
    });
    $("#inboxSearchInput").oninput = (e) => {
      state.inboxSearch = e.target.value;
      const pos = e.target.selectionStart;
      renderInbox();
      const el = $("#inboxSearchInput");
      if (el) {
        el.focus();
        el.setSelectionRange(pos, pos);
      }
    };
    $$("[data-conv]").forEach((btn) => {
      btn.onclick = () => {
        state.activeConvId = btn.dataset.conv;
        renderInbox();
      };
    });
    $$("[data-cmode]").forEach((btn) => {
      btn.onclick = () => {
        state.composerMode = btn.dataset.cmode;
        renderInbox();
      };
    });

    if ($("#btnTakeOver")) {
      $("#btnTakeOver").onclick = () => {
        activeConv.status = "human_active";
        activeConv.messages.push({ id: `s_${Date.now()}`, sender: "system", text: "坐席陈默已接管当前会话 · AI 切换为 Copilot 辅助模式" });
        updateSidebarCounts();
        showToast("已接管会话");
        renderInbox();
      };
    }
    if ($("#btnReturnAi")) {
      $("#btnReturnAi").onclick = () => {
        activeConv.status = "ai_active";
        activeConv.messages.push({ id: `s_${Date.now()}`, sender: "system", text: "已交回 AI 自动接待" });
        updateSidebarCounts();
        showToast("会话已交回 AI 托管");
        renderInbox();
      };
    }
    $("#btnResolveConv").onclick = () => {
      activeConv.status = "resolved";
      activeConv.messages.push({ id: `s_${Date.now()}`, sender: "system", text: "会话已标记解决 · 自动触发满意度评价与质检归档" });
      updateSidebarCounts();
      showToast("会话已标记解决");
      renderInbox();
    };
    $("#btnAdoptCopilot").onclick = () => {
      const inp = $("#composerInput");
      inp.value = activeConv.copilotSuggestion;
      inp.focus();
      showToast("已采纳 AI 建议回复");
    };
    const composerEl = $("#composerInput");
    if (composerEl) {
      composerEl.onkeydown = (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          $("#inboxComposerForm").requestSubmit();
        }
      };
    }
    $("#inboxComposerForm").onsubmit = (e) => {
      e.preventDefault();
      const inp = $("#composerInput");
      const val = inp.value.trim();
      if (!val) return;
      const now = new Date().toTimeString().slice(0, 5);
      if (state.composerMode === "note") {
        activeConv.messages.push({ id: `n_${Date.now()}`, sender: "note", time: now, text: val });
      } else {
        activeConv.status = "human_active";
        activeConv.messages.push({ id: `a_${Date.now()}`, sender: "agent", time: now, text: val });
        activeConv.updatedAt = "刚刚";
      }
      updateSidebarCounts();
      renderInbox();
      $("#composerInput")?.focus();
    };
    $("#btnCreateTicket").onclick = () => showToast(`已为 ${activeConv.visitorName} 创建工单 #TK-${Math.floor(1000 + Math.random() * 8999)}`);
    $("#btnOpenSiteFromInbox").onclick = () => setView("sandbox", { siteId: site.id });
  }

  /* =========================================================
     VIEW 3: MULTI-SITE EMBED & WHITE-LABEL CONFIG
     ========================================================= */
  function buildEmbedCode(site) {
    if (state.embedSnippetMode === "basic") {
      return `<!-- 猎看Agent客服系统 (AIChat) 单行异步加载（Shadow DOM + iframe 双层隔离） -->
<script
  async
  src="https://cdn.omnidesk.ai/sdk/loader.js"
  data-site-key="${site.siteKey}"
></script>`;
    }
    return `<!-- 登录态 HMAC-SHA256 身份验签 + 业务上下文透传 -->
<script>
  window.OmniDeskSettings = {
    siteKey: "${site.siteKey}",
    user: {
      id: currentUser.id,
      name: currentUser.name,
      email: currentUser.email,
      hmac: serverGeneratedHmacSha256,
      timestamp: Math.floor(Date.now() / 1000)
    },
    context: { plan: "enterprise", locale: "zh-CN" }
  };
</script>
<script async src="https://cdn.omnidesk.ai/sdk/loader.js"></script>`;
  }

  function renderSites() {
    $("#pageTitle").textContent = "多站点接入与适配";
    $("#toolbarActions").innerHTML = `
      <button type="button" class="btn" id="btnPreviewCurrentSite">在沙盒中体验当前站点</button>
      <button type="button" class="btn btn-primary" id="btnNewSiteTop">+ 新增接入站点</button>
    `;

    const site = getSite(state.activeSiteId);
    $("#btnNewSiteTop").onclick = () => $("#newSiteDialog").showModal();
    $("#btnPreviewCurrentSite").onclick = () => setView("sandbox", { siteId: site.id });

    let tabBody = "";
    if (state.siteTab === "embed") {
      tabBody = `
        <div style="display:flex;flex-direction:column;gap:18px;">
          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;gap:8px;flex-wrap:wrap;">
              <strong style="font-size:13.5px;">安装代码片段</strong>
              <div style="display:flex;gap:8px;align-items:center;">
                <div class="seg-tabs">
                  <button type="button" class="seg-tab ${state.embedSnippetMode === "basic" ? "on" : ""}" data-smode="basic">基础嵌入</button>
                  <button type="button" class="seg-tab ${state.embedSnippetMode === "hmac" ? "on" : ""}" data-smode="hmac">HMAC 登录态</button>
                </div>
                <button type="button" class="btn btn-primary btn-sm" id="btnCopyEmbed">复制代码</button>
              </div>
            </div>
            <div class="code-block" id="embedCodeBlock">${esc(buildEmbedCode(site))}</div>
          </div>

          <div>
            <strong style="display:block;font-size:13.5px;margin-bottom:8px;">域名白名单 (Origin / CSP frame-ancestors)</strong>
            <div class="domain-chips">
              ${site.allowedDomains
                .map(
                  (d, idx) => `
                <span class="domain-chip">
                  ${esc(d)}
                  <button type="button" data-del-domain="${idx}" title="移除">×</button>
                </span>
              `
                )
                .join("")}
            </div>
            <form id="addDomainForm" style="display:flex;gap:8px;max-width:420px;">
              <input class="input" id="newDomainInput" placeholder="输入允许嵌入的域名，如 *.example.com" />
              <button type="submit" class="btn">添加</button>
            </form>
          </div>

          <div>
            <div class="setting-row">
              <div>
                <strong>强制 HMAC-SHA256 身份验签</strong>
                <small>开启后仅服务端签名的登录用户可调用查账单、查订单等敏感工具</small>
              </div>
              <button type="button" class="switch" id="swHmac" role="switch" aria-label="切换强制 HMAC-SHA256 身份验签" aria-checked="${site.hmacEnabled}"></button>
            </div>
            <div class="setting-row">
              <div>
                <strong>SPA 单页应用路由自动监听</strong>
                <small>自动捕获 History pushState / popstate，实时同步页面 URL 与标题</small>
              </div>
              <button type="button" class="switch" id="swSpa" role="switch" aria-label="切换 SPA 单页应用路由自动监听" aria-checked="${site.spaTracking}"></button>
            </div>
            <div class="setting-row">
              <div>
                <strong>HMAC 签名密钥 (仅存宿主后端)</strong>
                <small style="font-family:var(--font-mono);">${esc(site.hmacSecret)}</small>
              </div>
              <button type="button" class="btn btn-sm" id="btnCopySecret">复制密钥</button>
            </div>
          </div>
        </div>
      `;
    } else if (state.siteTab === "theme") {
      const swatches = ["#0F62FE", "#0E9F6E", "#EA580C", "#16181D", "#7C5CFC", "#D92D20"];
      tabBody = `
        <div class="config-split">
          <div style="display:flex;flex-direction:column;gap:14px;">
            <div>
              <label class="field-label">品牌主题主色 (--od-brand)</label>
              <div class="swatch-row">
                ${swatches
                  .map(
                    (c) => `<button type="button" class="swatch-btn ${site.themeColor === c ? "on" : ""}" style="background:${c};" data-swatch="${c}" aria-label="${c}"></button>`
                  )
                  .join("")}
              </div>
            </div>
            <div>
              <label class="field-label" for="cfgBrandTitle">悬浮窗品牌名称</label>
              <input class="input" id="cfgBrandTitle" value="${esc(site.brandTitle)}" />
            </div>
            <div>
              <label class="field-label" for="cfgPos">气泡停靠位置</label>
              <select class="select" id="cfgPos">
                <option value="right" ${site.position === "right" ? "selected" : ""}>右下角 (默认)</option>
                <option value="left" ${site.position === "left" ? "selected" : ""}>左下角</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="cfgWelcome">开场欢迎语</label>
              <textarea class="textarea" id="cfgWelcome" rows="3">${esc(site.welcome)}</textarea>
            </div>
            <div>
              <label class="field-label" for="cfgKbScope">绑定知识库范围</label>
              <input class="input" id="cfgKbScope" value="${esc(site.kbScope)}" />
            </div>
            <div>
              <button type="button" class="btn btn-primary" id="btnSaveTheme">发布样式至 CDN</button>
            </div>
          </div>

          <!-- Live White-label Preview -->
          <div>
            <div style="font-size:12px;font-weight:600;color:var(--color-sub);margin-bottom:8px;">白标悬浮窗实时预览</div>
            <div class="od-frame-panel" style="width:100%;height:390px;--od-brand:${site.themeColor};box-shadow:0 6px 20px rgba(22,24,29,0.08);">
              <div class="od-frame-head">
                <div>
                  <strong>${esc(site.brandTitle)}</strong>
                  <small>${esc(site.domain)} · Shadow DOM 隔离</small>
                </div>
                <span class="badge" style="background:rgba(255,255,255,0.2);color:#fff;">在线</span>
              </div>
              <div class="od-frame-body">
                <div class="od-msg bot">${esc(site.welcome)}</div>
                <div class="od-quick-row">
                  ${site.quickPrompts.map((q) => `<span class="od-quick-btn" style="color:${site.themeColor};">${esc(q)}</span>`).join("")}
                </div>
              </div>
              <div class="od-frame-foot">
                <input disabled placeholder="输入您的问题..." />
                <button type="button" class="od-frame-send" disabled>发送</button>
              </div>
            </div>
          </div>
        </div>
      `;
    } else {
      tabBody = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>匹配路径 (URL Pattern)</th>
                <th>停留阈值</th>
                <th>主动弹出话术</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              ${site.proactiveRules
                .map(
                  (r, idx) => `
                <tr>
                  <td style="font-family:var(--font-mono);font-size:12px;">${esc(r.path)}</td>
                  <td class="num">${r.dwellSec} 秒</td>
                  <td>${esc(r.message)}</td>
                  <td>
                    <button type="button" class="switch" data-pr-toggle="${idx}" role="switch" aria-label="切换路径 ${esc(r.path)} 的主动触发规则" aria-checked="${r.enabled}"></button>
                  </td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    const html = `
      <div class="sites-grid">
        <div class="site-list-panel">
          ${DATA.sites
            .map(
              (s) => `
            <button type="button" class="site-selector-card ${s.id === site.id ? "on" : ""}" data-select-site="${s.id}">
              <div class="site-selector-top">
                <strong><i class="site-dot" style="background:${s.themeColor};"></i>${esc(s.name)}</strong>
                <span class="badge badge-green">在线</span>
              </div>
              <span class="site-selector-domain">${esc(s.domain)}</span>
            </button>
          `
            )
            .join("")}
        </div>

        <div class="ph-panel" style="margin-bottom:0;">
          <div class="ph-panel-head">
            <h2>
              <i class="site-dot" style="background:${site.themeColor};width:9px;height:9px;"></i>
              ${esc(site.name)}
              <span style="font-family:var(--font-mono);font-size:11.5px;font-weight:500;color:var(--color-sub);">${esc(site.siteKey)}</span>
            </h2>
            <div class="seg-tabs">
              <button type="button" class="seg-tab ${state.siteTab === "embed" ? "on" : ""}" data-stab="embed">嵌入与安全</button>
              <button type="button" class="seg-tab ${state.siteTab === "theme" ? "on" : ""}" data-stab="theme">外观白标</button>
              <button type="button" class="seg-tab ${state.siteTab === "triggers" ? "on" : ""}" data-stab="triggers">主动触发</button>
            </div>
          </div>
          <div class="ph-panel-body">${tabBody}</div>
        </div>
      </div>
    `;

    $("#shellMain").innerHTML = html;

    $$("[data-select-site]").forEach((b) => {
      b.onclick = () => {
        state.activeSiteId = b.dataset.selectSite;
        renderSites();
      };
    });
    $$("[data-stab]").forEach((b) => {
      b.onclick = () => {
        state.siteTab = b.dataset.stab;
        renderSites();
      };
    });

    // Tab-specific bindings
    $$("[data-smode]").forEach((b) => {
      b.onclick = () => {
        state.embedSnippetMode = b.dataset.smode;
        renderSites();
      };
    });
    if ($("#btnCopyEmbed")) {
      $("#btnCopyEmbed").onclick = () => {
        navigator.clipboard?.writeText(buildEmbedCode(site)).catch(() => {});
        showToast("嵌入代码已复制");
      };
    }
    if ($("#btnCopySecret")) {
      $("#btnCopySecret").onclick = () => {
        navigator.clipboard?.writeText(site.hmacSecret).catch(() => {});
        showToast("HMAC 密钥已复制");
      };
    }
    if ($("#swHmac")) {
      $("#swHmac").onclick = () => {
        site.hmacEnabled = !site.hmacEnabled;
        showToast(site.hmacEnabled ? "已开启 HMAC-SHA256 强制验签" : "已关闭 HMAC 强制验签");
        renderSites();
      };
    }
    if ($("#swSpa")) {
      $("#swSpa").onclick = () => {
        site.spaTracking = !site.spaTracking;
        showToast(site.spaTracking ? "已开启 SPA 路由监听" : "已关闭 SPA 路由监听");
        renderSites();
      };
    }
    $$("[data-del-domain]").forEach((btn) => {
      btn.onclick = () => {
        site.allowedDomains.splice(Number(btn.dataset.delDomain), 1);
        renderSites();
      };
    });
    if ($("#addDomainForm")) {
      $("#addDomainForm").onsubmit = (e) => {
        e.preventDefault();
        const v = $("#newDomainInput").value.trim();
        if (!v) return;
        if (!site.allowedDomains.includes(v)) site.allowedDomains.push(v);
        showToast(`已添加白名单域名 ${v}`);
        renderSites();
      };
    }

    // Theme bindings
    $$("[data-swatch]").forEach((b) => {
      b.onclick = () => {
        site.themeColor = b.dataset.swatch;
        renderSites();
      };
    });
    if ($("#cfgBrandTitle")) {
      $("#cfgBrandTitle").oninput = (e) => {
        site.brandTitle = e.target.value;
        $(".od-frame-head strong").textContent = site.brandTitle || "AI 客服";
      };
    }
    if ($("#cfgWelcome")) {
      $("#cfgWelcome").oninput = (e) => {
        site.welcome = e.target.value;
        $(".od-msg.bot").textContent = site.welcome;
      };
    }
    if ($("#cfgPos")) {
      $("#cfgPos").onchange = (e) => {
        site.position = e.target.value;
        showToast(`气泡位置已调整为${site.position === "right" ? "右下角" : "左下角"}`);
      };
    }
    if ($("#cfgKbScope")) {
      $("#cfgKbScope").oninput = (e) => {
        site.kbScope = e.target.value;
      };
    }
    if ($("#btnSaveTheme")) {
      $("#btnSaveTheme").onclick = () => showToast(`已发布「${site.name}」白标配置至边缘节点`);
    }

    // Triggers bindings
    $$("[data-pr-toggle]").forEach((b) => {
      b.onclick = () => {
        const rule = site.proactiveRules[Number(b.dataset.prToggle)];
        rule.enabled = !rule.enabled;
        renderSites();
      };
    });
  }

  /* =========================================================
     VIEW 4: MULTI-WEBSITE LIVE WIDGET SANDBOX
     ========================================================= */
  function generateSandboxReply(site, text) {
    const q = text.toLowerCase();
    if (q.includes("人工") || q.includes("班主任") || q.includes("转接") || q.includes("投诉")) {
      return {
        text: "已为您创建人工转接请求，并自动附带当前页面上下文与对话摘要。专属顾问将在 30 秒内接入，请稍候。",
        citations: ["护栏策略 · 显式转人工"],
        tool: "handoff_enqueue(priority='high')"
      };
    }
    if (q.includes("ord") || q.includes("订单") || q.includes("发货") || q.includes("物流")) {
      return {
        text: "已调用订单连接器查询 ORD-20261204：教材已通过顺丰速运发出（单号 SF1029485712），预计明日 14:00 前送达。",
        citations: ["《课程教材发货与签收指南》"],
        tool: "order_query_logistics('ORD-20261204')"
      };
    }
    if (q.includes("hmac") || q.includes("验签") || q.includes("429") || q.includes("react") || q.includes("spa")) {
      return {
        text: "服务端使用站点密钥计算 HMAC-SHA256(userId + ':' + timestamp) 下发给前端 OmniDeskSettings.user.hmac；SPA 路由切换由 loader.js 自动监听 History pushState 并实时回传。",
        citations: ["《HMAC-SHA256 身份验签》", "《Widget SDK SPA 适配文档》"],
        tool: null
      };
    }
    if (q.includes("报价") || q.includes("区别") || q.includes("私有化") || q.includes("演示")) {
      return {
        text: "专业版面向成长型团队（含 5 个接入站点与标准 RAG）；企业版支持无限站点白标、AOP 业务流程、MCP 连接器与独立私有化部署。如需预约架构师演示，留下手机号即可为您安排。",
        citations: ["《产品版本与企业私有化报价白皮书》"],
        tool: null
      };
    }
    if (q.includes("账单") || q.includes("token") || q.includes("专票") || q.includes("排队")) {
      return {
        text: "已识别您的工作空间身份：本月已用额度 68.4%，状态正常。增值税专票可在「套餐与账单 -> 发票管理」中勾选订单一键申请，电子专票 24 小时内推送至预留邮箱。",
        citations: ["《SaaS 账单计费与开票 SOP》"],
        tool: "billing_get_quota(ws='ws_102')"
      };
    }
    return {
      text: `已基于「${site.kbScope}」检索到相关说明，并结合您当前浏览的 ${site.routes[state.sandboxRouteIdx].path} 页面为您生成解答。如需进一步操作或转接人工顾问，可直接告诉我。`,
      citations: [`《${site.kbScope}》`],
      tool: null
    };
  }

  function renderHostMockContent(site, route) {
    if (site.hostStyle === "corp") {
      return `
        <div class="host-hero-box">
          <span class="badge badge-blue">企业官网宿主 · 明亮营销风格</span>
          <h3 style="font-size:20px;margin:10px 0 6px;">${esc(route.title)}</h3>
          <p style="font-size:13px;color:#697386;max-width:560px;">该页面模拟使用全局样式重置的企业营销官网，右下角悬浮客服运行在独立 Shadow DOM 与沙箱 iframe 中，零样式冲突。</p>
        </div>
        <div class="host-grid-3">
          <div class="host-mini-card"><strong>标准版</strong><div class="num" style="font-size:20px;font-weight:700;margin:6px 0;">¥1,990/月</div><small style="color:#697386;">最多 3 个网站接入</small></div>
          <div class="host-mini-card" style="border-color:#0F62FE;"><strong>企业版</strong><div class="num" style="font-size:20px;font-weight:700;margin:6px 0;color:#0F62FE;">¥5,990/月</div><small style="color:#697386;">多品牌白标 + AOP + MCP</small></div>
          <div class="host-mini-card"><strong>私有化部署</strong><div style="font-size:18px;font-weight:700;margin:8px 0 6px;">定制授权</div><small style="color:#697386;">独立集群与内网模型接入</small></div>
        </div>
      `;
    }
    if (site.hostStyle === "saas") {
      return `
        <div class="host-hero-box" style="background:rgba(255,255,255,0.04);">
          <span class="badge badge-blue">深色 SaaS 应用宿主 · HMAC 已验签登录态</span>
          <h3 style="font-size:18px;margin:10px 0 6px;color:#FFFFFF;">${esc(route.title)}</h3>
          <p style="font-size:12.5px;color:#9AA6BF;">切换上方 SPA 路由标签，右侧 SDK 遥测面板会实时捕获 URL 与页面标题变更。</p>
        </div>
        <div class="host-grid-3">
          <div class="host-mini-card"><small style="color:#9AA6BF;">本月调用额度</small><div class="num" style="font-size:20px;font-weight:700;margin-top:6px;">68.4%</div></div>
          <div class="host-mini-card"><small style="color:#9AA6BF;">运行中采集任务</small><div class="num" style="font-size:20px;font-weight:700;margin-top:6px;">12</div></div>
          <div class="host-mini-card"><small style="color:#9AA6BF;">认证用户</small><div style="font-size:15px;font-weight:600;margin-top:8px;">usr_88421 · 陈林</div></div>
        </div>
      `;
    }
    if (site.hostStyle === "docs") {
      return `
        <div class="host-hero-box" style="background:#FFFFFF;">
          <span class="badge badge-green">开发者文档宿主 · 翡翠绿白标皮肤</span>
          <h3 style="font-size:18px;margin:10px 0 8px;">${esc(route.title)}</h3>
          <div class="code-block" style="font-size:11px;">const sig = crypto.createHmac("sha256", SITE_SECRET)
  .update(\`\${user.id}:\${timestamp}\`)
  .digest("hex");</div>
        </div>
      `;
    }
    return `
      <div class="host-hero-box" style="background:#FFFFFF;border-color:#F3DFCE;">
        <span class="badge" style="color:#EA580C;background:rgba(234,88,12,0.1);">电商商城宿主 · 暖橙白标皮肤 + 订单工具</span>
        <h3 style="font-size:18px;margin:10px 0 6px;">${esc(route.title)}</h3>
        <p style="font-size:12.5px;color:#7A6151;">当前订单号：ORD-20261204（GEO 实战训练营含纸质教材）。点击右下角客服可现场测试物流查询与转人工。</p>
      </div>
      <div class="host-grid-3">
        <div class="host-mini-card" style="background:#FFFFFF;"><strong>订单号</strong><div style="font-family:var(--font-mono);margin-top:6px;">ORD-20261204</div></div>
        <div class="host-mini-card" style="background:#FFFFFF;"><strong>履约状态</strong><div style="color:#0E9F6E;font-weight:600;margin-top:6px;">已发货 · 顺丰</div></div>
        <div class="host-mini-card" style="background:#FFFFFF;"><strong>实付金额</strong><div class="num" style="font-weight:700;margin-top:6px;">¥2,980.00</div></div>
      </div>
    `;
  }

  function renderSandbox() {
    $("#pageTitle").textContent = "多端网页嵌入沙盒";
    const site = getSite(state.sandboxSiteId);
    const route = site.routes[state.sandboxRouteIdx] || site.routes[0];
    const msgs = state.sandboxChats[site.id] || [];
    const matchedRule = site.proactiveRules.find((r) => r.enabled && r.path === route.path);

    $("#toolbarActions").innerHTML = `
      <div class="seg-tabs">
        <button type="button" class="seg-tab ${state.sandboxViewport === "desktop" ? "on" : ""}" data-svp="desktop">桌面端</button>
        <button type="button" class="seg-tab ${state.sandboxViewport === "mobile" ? "on" : ""}" data-svp="mobile">移动端 390px</button>
      </div>
      <a class="btn btn-soft btn-sm" href="./demo-site.html">前台正式官网示例</a>
      <a class="btn btn-sm" href="./widget-studio.html">对话交互实验室</a>
      <button type="button" class="btn btn-sm" id="btnResetSandbox">重置对话</button>
    `;

    const contextPayload = {
      siteKey: site.siteKey,
      origin: `https://${site.domain}`,
      originAllowed: true,
      isolation: "ShadowDOM + Sandboxed iframe",
      hmacVerified: site.hmacEnabled,
      currentPath: route.path,
      pageTitle: route.title,
      kbScope: site.kbScope,
      themeColor: site.themeColor
    };

    const html = `
      <div class="sandbox-wrap">
        <div class="sandbox-stage-panel">
          <div class="sandbox-bar">
            <div class="seg-tabs">
              ${DATA.sites
                .map(
                  (s) => `<button type="button" class="seg-tab ${s.id === site.id ? "on" : ""}" data-sb-site="${s.id}">${esc(s.shortName)}</button>`
                )
                .join("")}
            </div>
            <div class="browser-url-bar">
              <span style="color:var(--status-green);font-weight:700;">HTTPS</span>
              <span>https://${esc(site.domain)}${esc(route.path)}</span>
            </div>
          </div>

          <div class="sandbox-viewport-wrap">
            <div class="mock-host-window host-theme-${site.hostStyle} ${state.sandboxViewport === "mobile" ? "mobile" : ""}">
              <div class="host-nav">
                <span class="host-nav-brand">${esc(site.name)}</span>
                <div class="host-nav-links">
                  ${site.routes
                    .map(
                      (r, idx) => `<button type="button" class="host-route-btn ${idx === state.sandboxRouteIdx ? "on" : ""}" data-sb-route="${idx}">${esc(r.path)}</button>`
                    )
                    .join("")}
                </div>
              </div>

              <div class="host-page-body">
                ${renderHostMockContent(site, route)}
              </div>

              <!-- Embedded Widget Anchor -->
              <div class="od-widget-anchor ${site.position === "left" ? "left" : ""}" style="--od-brand:${site.themeColor};">
                ${
                  state.sandboxWidgetOpen
                    ? `
                  <div class="od-frame-panel">
                    <div class="od-frame-head">
                      <div>
                        <strong>${esc(site.brandTitle)}</strong>
                        <small>${site.hmacEnabled ? "已验证身份 · " : ""}${esc(site.kbScope)}</small>
                      </div>
                      <button type="button" class="od-frame-close" id="btnCloseWidget" aria-label="收起客服窗">×</button>
                    </div>
                    <div class="od-frame-body" id="sandboxChatBody">
                      ${msgs
                        .map(
                          (m) => `
                        <div class="od-msg ${m.role}">
                          ${m.tool ? `<div style="font-family:var(--font-mono);font-size:10.5px;color:#0E9F6E;margin-bottom:4px;">⚡ ${esc(m.tool)}</div>` : ""}
                          <div>${esc(m.text)}</div>
                          ${
                            m.citations && m.citations.length
                              ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:4px;">${m.citations.map((c) => `<span class="citation-chip">${esc(c)}</span>`).join("")}</div>`
                              : ""
                          }
                        </div>
                      `
                        )
                        .join("")}
                      <div class="od-quick-row">
                        ${site.quickPrompts.map((q) => `<button type="button" class="od-quick-btn" data-quick-ask="${esc(q)}">${esc(q)}</button>`).join("")}
                      </div>
                    </div>
                    <form class="od-frame-foot" id="sandboxChatForm">
                      <input id="sandboxChatInput" placeholder="输入问题体验实时 AI 回复..." autocomplete="off" />
                      <button type="submit" class="od-frame-send">发送</button>
                    </form>
                  </div>
                `
                    : `
                  ${
                    matchedRule && state.sandboxProactiveVisible
                      ? `
                    <div class="od-proactive-toast">
                      <span style="flex:1;">${esc(matchedRule.message)}</span>
                      <button type="button" id="btnDismissProactive" style="border:0;background:none;color:#9AA3B2;padding:0 2px;">×</button>
                    </div>
                  `
                      : ""
                  }
                  <button type="button" class="od-launcher" id="btnOpenWidget" aria-label="打开客服对话框">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                  </button>
                `
                }
              </div>
            </div>
          </div>
        </div>

        <!-- Right Real-time SDK Telemetry -->
        <aside class="telemetry-panel">
          <div class="ph-panel-head" style="padding:12px 16px;">
            <h3>SDK 实时上下文遥测</h3>
            <span class="badge badge-green">Bridge OK</span>
          </div>
          <div class="telemetry-body">
            <div>
              <div style="font-size:11.5px;font-weight:600;color:var(--color-sub);margin-bottom:6px;">当前同步载荷 (postMessage)</div>
              <pre class="telemetry-pre">${esc(JSON.stringify(contextPayload, null, 2))}</pre>
            </div>
            <div>
              <div style="font-size:11.5px;font-weight:600;color:var(--color-sub);margin-bottom:6px;">事件流日志</div>
              <div style="display:flex;flex-direction:column;gap:6px;">
                ${
                  state.sandboxLogs.length === 0
                    ? `<div style="font-size:11.5px;color:var(--color-faint);">点击宿主站路由或发送消息，观察实时 SDK 事件。</div>`
                    : state.sandboxLogs
                        .map(
                          (lg) => `
                      <div style="padding:7px 9px;border-radius:8px;background:var(--color-wash);font-size:11px;">
                        <div style="display:flex;justify-content:space-between;font-weight:600;color:var(--color-ink);">
                          <span>${esc(lg.event)}</span>
                          <span style="color:var(--color-faint);font-family:var(--font-mono);">${esc(lg.ts)}</span>
                        </div>
                        <div style="color:var(--color-sub);font-family:var(--font-mono);margin-top:2px;word-break:break-all;">${esc(lg.payload)}</div>
                      </div>
                    `
                        )
                        .join("")
                }
              </div>
            </div>
          </div>
        </aside>
      </div>
    `;

    $("#shellMain").innerHTML = html;

    const chatBody = $("#sandboxChatBody");
    if (chatBody) chatBody.scrollTop = chatBody.scrollHeight;

    $$("[data-svp]").forEach((b) => {
      b.onclick = () => {
        state.sandboxViewport = b.dataset.svp;
        renderSandbox();
      };
    });
    $("#btnResetSandbox").onclick = () => {
      state.sandboxChats[site.id] = [{ role: "bot", text: site.welcome, citations: [] }];
      pushSandboxLog("SESSION_RESET", `siteKey=${site.siteKey}`);
      renderSandbox();
    };
    $$("[data-sb-site]").forEach((b) => {
      b.onclick = () => {
        state.sandboxSiteId = b.dataset.sbSite;
        state.sandboxRouteIdx = 0;
        state.sandboxProactiveVisible = true;
        const ns = getSite(state.sandboxSiteId);
        pushSandboxLog("WIDGET_BOOTSTRAP", `site=${ns.domain}, color=${ns.themeColor}`);
        renderSandbox();
      };
    });
    $$("[data-sb-route]").forEach((b) => {
      b.onclick = () => {
        state.sandboxRouteIdx = Number(b.dataset.sbRoute);
        state.sandboxProactiveVisible = true;
        const nr = site.routes[state.sandboxRouteIdx];
        pushSandboxLog("SPA_CONTEXT_SYNC", `path=${nr.path}`);
        renderSandbox();
      };
    });
    if ($("#btnCloseWidget")) {
      $("#btnCloseWidget").onclick = () => {
        state.sandboxWidgetOpen = false;
        renderSandbox();
      };
    }
    if ($("#btnOpenWidget")) {
      $("#btnOpenWidget").onclick = () => {
        state.sandboxWidgetOpen = true;
        pushSandboxLog("FRAME_OPEN", `siteKey=${site.siteKey}`);
        renderSandbox();
      };
    }
    if ($("#btnDismissProactive")) {
      $("#btnDismissProactive").onclick = () => {
        state.sandboxProactiveVisible = false;
        renderSandbox();
      };
    }

    function sendSandboxMsg(text) {
      if (!text.trim()) return;
      state.sandboxChats[site.id].push({ role: "user", text });
      pushSandboxLog("MESSAGE_SEND", `len=${text.length}, path=${route.path}`);
      const rep = generateSandboxReply(site, text);
      state.sandboxChats[site.id].push({
        role: "bot",
        text: rep.text,
        citations: rep.citations,
        tool: rep.tool
      });
      if (rep.tool) pushSandboxLog("TOOL_EXEC", rep.tool);
      renderSandbox();
      $("#sandboxChatInput")?.focus();
    }

    $$("[data-quick-ask]").forEach((b) => {
      b.onclick = () => sendSandboxMsg(b.dataset.quickAsk);
    });
    if ($("#sandboxChatForm")) {
      $("#sandboxChatForm").onsubmit = (e) => {
        e.preventDefault();
        const inp = $("#sandboxChatInput");
        sendSandboxMsg(inp.value);
      };
    }
  }

  /* =========================================================
     VIEW 5: AI ENGINE, AOP PROCEDURES & GUARDRAILS
     ========================================================= */
  function renderAiEngine() {
    $("#pageTitle").textContent = "AI 流程与护栏";
    $("#toolbarActions").innerHTML = `
      <div class="seg-tabs">
        <button type="button" class="seg-tab ${state.aiTab === "procedures" ? "on" : ""}" data-aitab="procedures">AOP 业务流程</button>
        <button type="button" class="seg-tab ${state.aiTab === "guardrails" ? "on" : ""}" data-aitab="guardrails">模型路由与护栏</button>
        <button type="button" class="seg-tab ${state.aiTab === "connectors" ? "on" : ""}" data-aitab="connectors">连接器 (MCP/API)</button>
      </div>
    `;

    let body = "";
    if (state.aiTab === "procedures") {
      body = `
        <div class="proc-grid">
          ${DATA.procedures
            .map(
              (p, idx) => `
            <div class="proc-card">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
                <div>
                  <strong style="font-size:14px;">${esc(p.name)}</strong>
                  <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
                    ${p.sites.map((sn) => `<span class="badge badge-blue">${esc(sn)}</span>`).join("")}
                    ${p.requireAuth ? '<span class="badge badge-purple">需 HMAC 验签</span>' : '<span class="badge badge-gray">公开可用</span>'}
                    <span class="badge badge-gray num">近7日触发 ${p.hitCount} 次</span>
                  </div>
                </div>
                <button type="button" class="switch" data-proc-toggle="${idx}" role="switch" aria-label="启停流程 ${esc(p.name)}" aria-checked="${p.enabled}"></button>
              </div>
              <div style="font-size:12px;color:var(--color-sub);">触发条件：${esc(p.trigger)}</div>
              <div class="proc-steps">${esc(p.steps)}</div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <div style="display:flex;flex-wrap:wrap;gap:5px;">
                  ${p.tools.map((t) => `<span class="badge badge-green" style="font-family:var(--font-mono);">${esc(t)}</span>`).join("")}
                </div>
                <span style="font-size:11px;color:var(--status-amber);font-weight:600;">护栏：${esc(p.guardrail)}</span>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      `;
    } else if (state.aiTab === "guardrails") {
      body = `
        <div class="grid-2">
          <div class="ph-panel">
            <div class="ph-panel-head"><h2>多模型星座路由</h2></div>
            <div class="ph-panel-body" style="display:flex;flex-direction:column;gap:14px;">
              <div>
                <label class="field-label" for="selRouter">意图分类与情绪路由模型 (Fast Router)</label>
                <select class="select" id="selRouter">
                  <option ${state.routerModel.includes("gemini") ? "selected" : ""}>gemini-2.5-flash / qwen-turbo (Router &lt;300ms)</option>
                  <option>gpt-4.1-mini (Router &lt;350ms)</option>
                  <option>私有化部署 · Qwen3-8B-Instruct</option>
                </select>
              </div>
              <div>
                <label class="field-label" for="selReasoner">主力问答与工具推理模型 (Agent Reasoner)</label>
                <select class="select" id="selReasoner">
                  <option ${state.reasonerModel.includes("claude") ? "selected" : ""}>claude-3.7-sonnet / gpt-4.1 (Reasoner)</option>
                  <option>gemini-2.5-pro (Long-Context Reasoner)</option>
                  <option>deepseek-v3.2 (Cost-Optimized)</option>
                </select>
              </div>
              <div class="setting-row" style="padding-bottom:0;">
                <div>
                  <strong>输出前 Supervisor 事实护栏复核</strong>
                  <small>校验回复是否忠实于 RAG 切片与工具返回值，拦截越权承诺</small>
                </div>
                <button type="button" class="switch" id="swSupervisor" role="switch" aria-label="切换输出前 Supervisor 事实护栏复核" aria-checked="${state.supervisorEnabled}"></button>
              </div>
            </div>
          </div>

          <div class="ph-panel">
            <div class="ph-panel-head"><h2>确定性护栏与转人工阈值</h2></div>
            <div class="ph-panel-body" style="display:flex;flex-direction:column;gap:16px;">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                  <label class="field-label" for="rngConf" style="margin:0;">最低检索置信度阈值 (低于此值自动转人工)</label>
                  <strong class="num" style="color:var(--color-brand);font-size:14px;" id="confReadout">0.${state.confidenceThreshold}</strong>
                </div>
                <input type="range" id="rngConf" min="50" max="90" value="${state.confidenceThreshold}" style="width:100%;accent-color:#0F62FE;" />
              </div>
              <div>
                <label class="field-label" for="inpRefundCap">AI 自动审批退款/减免上限 (人民币元)</label>
                <input type="number" class="input num" id="inpRefundCap" value="${state.refundCap}" />
              </div>
              <div>
                <label class="field-label">强制转人工红线主题</label>
                <div style="display:flex;flex-wrap:wrap;gap:6px;">
                  <span class="badge badge-red">法务与监管投诉</span>
                  <span class="badge badge-red">账号封禁申诉</span>
                  <span class="badge badge-red">大额合同违约</span>
                  <span class="badge badge-red">隐私数据删除请求</span>
                </div>
              </div>
              <div style="display:flex;justify-content:flex-end;">
                <button type="button" class="btn btn-primary" id="btnSaveGuardrails">保存策略配置</button>
              </div>
            </div>
          </div>
        </div>
      `;
    } else {
      body = `
        <div class="ph-panel">
          <div class="ph-panel-head">
            <h2>已接入业务连接器 <span class="ph-count">${DATA.connectors.length}</span></h2>
            <button type="button" class="btn btn-sm" id="btnPingConnectors">全量健康巡检</button>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>工具标识</th>
                  <th>协议</th>
                  <th>接入端点</th>
                  <th>鉴权方式</th>
                  <th>P95 延迟</th>
                  <th>今日调用</th>
                  <th>健康状态</th>
                </tr>
              </thead>
              <tbody>
                ${DATA.connectors
                  .map(
                    (cn) => `
                  <tr>
                    <td style="font-family:var(--font-mono);font-weight:600;">${esc(cn.name)}</td>
                    <td><span class="badge ${cn.protocol === "MCP Server" ? "badge-purple" : "badge-blue"}">${esc(cn.protocol)}</span></td>
                    <td style="font-family:var(--font-mono);font-size:11.5px;color:var(--color-sub);">${esc(cn.endpoint)}</td>
                    <td>${esc(cn.auth)}</td>
                    <td class="num">${esc(cn.latency)}</td>
                    <td class="num">${cn.callsToday}</td>
                    <td>${cn.status === "healthy" ? '<span class="badge badge-green">健康</span>' : '<span class="badge badge-amber">延迟偏高</span>'}</td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    $("#shellMain").innerHTML = body;

    $$("[data-aitab]").forEach((b) => {
      b.onclick = () => {
        state.aiTab = b.dataset.aitab;
        renderAiEngine();
      };
    });
    $$("[data-proc-toggle]").forEach((b) => {
      b.onclick = () => {
        const p = DATA.procedures[Number(b.dataset.procToggle)];
        p.enabled = !p.enabled;
        showToast(`${p.name} 已${p.enabled ? "启用" : "停用"}`);
        renderAiEngine();
      };
    });
    if ($("#rngConf")) {
      $("#rngConf").oninput = (e) => {
        state.confidenceThreshold = Number(e.target.value);
        $("#confReadout").textContent = `0.${state.confidenceThreshold}`;
      };
    }
    if ($("#swSupervisor")) {
      $("#swSupervisor").onclick = () => {
        state.supervisorEnabled = !state.supervisorEnabled;
        renderAiEngine();
      };
    }
    if ($("#btnSaveGuardrails")) {
      $("#btnSaveGuardrails").onclick = () => {
        state.refundCap = Number($("#inpRefundCap").value) || 500;
        showToast("模型路由与护栏策略已生效");
      };
    }
    if ($("#btnPingConnectors")) {
      $("#btnPingConnectors").onclick = () => showToast("5 个连接器巡检完成：4 正常，1 延迟偏高");
    }
  }

  /* =========================================================
     VIEW 6: KNOWLEDGE BASE & HYBRID RAG TEST
     ========================================================= */
  function scoreChunk(chunk, query) {
    const q = query.trim().toLowerCase();
    if (!q) return chunk.score;
    let bonus = 0;
    ["spa", "路由", "账单", "超额", "500", "白标", "站点", "教材", "顺丰", "订单", "hmac"].forEach((kw) => {
      if (q.includes(kw) && (chunk.text.toLowerCase().includes(kw) || chunk.source.toLowerCase().includes(kw))) {
        bonus += 0.08;
      }
    });
    return Math.min(0.99, Number((chunk.score - 0.1 + bonus).toFixed(2)));
  }

  function renderKnowledge() {
    $("#pageTitle").textContent = "知识库管理";
    $("#toolbarActions").innerHTML = `
      <button type="button" class="btn btn-primary" id="btnAddKb">+ 添加知识源</button>
    `;
    $("#btnAddKb").onclick = () => $("#newKbDialog").showModal();

    const hits = DATA.ragChunks
      .map((c) => ({ ...c, dynScore: scoreChunk(c, state.ragQuery) }))
      .sort((a, b) => b.dynScore - a.dynScore)
      .slice(0, 3);

    const rows = DATA.knowledgeSources.filter((k) => state.kbFilterType === "all" || k.type === state.kbFilterType);

    const html = `
      <div class="rag-test-box">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
          <strong style="font-size:13.5px;">Hybrid RAG 检索与 Rerank 模拟测试</strong>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" data-rag-preset="React 单页应用怎么同步路由上下文？">SPA 路由测试</button>
            <button type="button" class="btn btn-sm" data-rag-preset="账单超额超过 500 元怎么处理？">账单护栏测试</button>
            <button type="button" class="btn btn-sm" data-rag-preset="纸质教材什么时候发顺丰？">物流问答测试</button>
          </div>
        </div>
        <form id="ragTestForm" style="display:flex;gap:8px;">
          <input class="input" id="ragQueryInput" value="${esc(state.ragQuery)}" placeholder="输入测试问题，验证 BM25 + pgvector 混合命中结果..." />
          <button type="submit" class="btn btn-primary">检索测试</button>
        </form>
        <div style="margin-top:10px;">
          ${hits
            .map(
              (h) => `
            <div class="rag-hit">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:5px;">
                <span style="font-weight:600;color:var(--color-brand);">${esc(h.source)}</span>
                <div style="display:flex;gap:6px;">
                  <span class="badge badge-gray">站点范围: ${esc(h.site)}</span>
                  <span class="badge badge-green num">Rerank ${h.dynScore.toFixed(2)}</span>
                </div>
              </div>
              <div style="font-size:12px;color:var(--color-control-text);line-height:1.55;">${esc(h.text)}</div>
            </div>
          `
            )
            .join("")}
        </div>
      </div>

      <div class="ph-panel">
        <div class="ph-panel-head">
          <h2>多源知识库台账 <span class="ph-count">${rows.length}</span></h2>
          <div class="seg-tabs">
            <button type="button" class="seg-tab ${state.kbFilterType === "all" ? "on" : ""}" data-kbtype="all">全部</button>
            <button type="button" class="seg-tab ${state.kbFilterType === "站点爬虫" ? "on" : ""}" data-kbtype="站点爬虫">站点爬虫</button>
            <button type="button" class="seg-tab ${state.kbFilterType === "文档 PDF" ? "on" : ""}" data-kbtype="文档 PDF">文档</button>
            <button type="button" class="seg-tab ${state.kbFilterType === "FAQ 集合" ? "on" : ""}" data-kbtype="FAQ 集合">FAQ</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>知识源名称</th>
                <th>类型</th>
                <th>生效站点 (前置过滤)</th>
                <th>可见权限</th>
                <th>向量切片数</th>
                <th>同步状态</th>
                <th>最后更新</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (k) => `
                <tr>
                  <td style="font-weight:600;">${esc(k.title)}</td>
                  <td><span class="badge badge-blue">${esc(k.type)}</span></td>
                  <td>
                    <div style="display:flex;gap:4px;flex-wrap:wrap;">
                      ${k.sites.map((st) => `<span class="badge badge-gray">${esc(st)}</span>`).join("")}
                    </div>
                  </td>
                  <td>${k.audience === "已认证客户" ? '<span class="badge badge-purple">仅认证客户</span>' : '<span class="badge badge-gray">公开访客</span>'}</td>
                  <td class="num">${k.chunks}</td>
                  <td>${k.status === "synced" ? '<span class="badge badge-green">已入库</span>' : '<span class="badge badge-amber">解析中</span>'}</td>
                  <td style="color:var(--color-sub);font-size:12px;">${esc(k.updatedAt)}</td>
                  <td><button type="button" class="btn btn-sm" data-resync-kb="${k.id}">立即同步</button></td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    $("#shellMain").innerHTML = html;

    $$("[data-rag-preset]").forEach((b) => {
      b.onclick = () => {
        state.ragQuery = b.dataset.ragPreset;
        renderKnowledge();
      };
    });
    $("#ragTestForm").onsubmit = (e) => {
      e.preventDefault();
      state.ragQuery = $("#ragQueryInput").value;
      renderKnowledge();
    };
    $$("[data-kbtype]").forEach((b) => {
      b.onclick = () => {
        state.kbFilterType = b.dataset.kbtype;
        renderKnowledge();
      };
    });
    $$("[data-resync-kb]").forEach((b) => {
      b.onclick = () => {
        const item = DATA.knowledgeSources.find((x) => x.id === b.dataset.resyncKb);
        if (item) {
          item.status = "synced";
          item.updatedAt = "刚刚";
          showToast(`已完成「${item.title}」增量向量化同步`);
          renderKnowledge();
        }
      };
    });
  }

  /* =========================================================
     MASTER RENDER & GLOBAL EVENTS
     ========================================================= */
  function render() {
    const isFullBleed = state.view === "inbox" || state.view === "sandbox";
    $("#shellToolbar").classList.toggle("full-bleed", isFullBleed);
    $("#shellMain").classList.toggle("full-bleed", isFullBleed);
    updateSidebarCounts();

    if (state.view === "overview") renderOverview();
    else if (state.view === "inbox") renderInbox();
    else if (state.view === "sites") renderSites();
    else if (state.view === "sandbox") renderSandbox();
    else if (state.view === "ai") renderAiEngine();
    else if (state.view === "knowledge") renderKnowledge();
  }

  // Navigation clicks
  $$(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });

  // Mobile drawer controls
  function closeMobileDrawer() {
    $("#shellSidebar").classList.remove("open");
    $("#drawerBackdrop").classList.remove("show");
  }
  $("#mobileMenuBtn").addEventListener("click", () => {
    $("#shellSidebar").classList.toggle("open");
    $("#drawerBackdrop").classList.toggle("show");
  });
  $("#drawerBackdrop").addEventListener("click", closeMobileDrawer);

  // Resizable Sidebar (Liekan GEO 180-320px rule)
  const resizer = $("#shellResizer");
  resizer.addEventListener("mousedown", (e) => {
    e.preventDefault();
    document.body.classList.add("side-resizing");
    const onMove = (ev) => {
      const next = Math.max(180, Math.min(320, ev.clientX));
      document.documentElement.style.setProperty("--sidebar-width", `${next}px`);
    };
    const onUp = () => {
      document.body.classList.remove("side-resizing");
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  });

  // Native dialog close buttons
  $$("[data-close-dialog]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const dlg = document.getElementById(btn.dataset.closeDialog);
      if (dlg) dlg.close();
    });
  });

  // New site form submit
  $("#newSiteForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#nsName").value.trim();
    const domain = $("#nsDomain").value.trim();
    const color = $("#nsColor").value;
    const kb = $("#nsKb").value.trim() || "公开产品与报价库";
    if (!name || !domain) return;
    const newId = `site_${Date.now()}`;
    const siteKey = `sk_live_${Math.random().toString(36).slice(2, 10)}`;
    const newSite = {
      id: newId,
      name,
      shortName: name.slice(0, 4),
      domain,
      siteKey,
      status: "online",
      themeColor: color,
      position: "right",
      brandTitle: `${name}助手`,
      welcome: `您好，欢迎访问 ${name}，请问有什么可以帮您？`,
      quickPrompts: ["产品介绍", "常见问题", "联系人工"],
      allowedDomains: [domain],
      hmacEnabled: false,
      hmacSecret: `whsec_${Math.random().toString(36).slice(2, 14)}`,
      spaTracking: true,
      kbScope: kb,
      aiRate: 80.0,
      todayCount: 0,
      hostStyle: "corp",
      routes: [{ path: "/", title: `首页 · ${name}` }],
      proactiveRules: [
        { id: `pr_${Date.now()}`, path: "/", dwellSec: 30, message: "需要了解产品或报价？随时向我提问。", enabled: true }
      ]
    };
    DATA.sites.push(newSite);
    state.sandboxChats[newId] = [{ role: "bot", text: newSite.welcome, citations: [] }];
    $("#newSiteDialog").close();
    $("#newSiteForm").reset();
    showToast(`站点「${name}」创建成功，已生成 siteKey`);
    setView("sites", { siteId: newId });
  });

  // New knowledge form submit
  $("#newKbForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const title = $("#kbTitle").value.trim();
    if (!title) return;
    DATA.knowledgeSources.unshift({
      id: `kb_${Date.now()}`,
      title,
      type: $("#kbType").value,
      sites: $("#kbScope").value.split(","),
      audience: $("#kbAudience").value,
      chunks: Math.floor(20 + Math.random() * 80),
      status: "synced",
      updatedAt: "刚刚"
    });
    $("#newKbDialog").close();
    $("#newKbForm").reset();
    showToast(`已将「${title}」解析入库`);
    setView("knowledge");
  });

  // Initial render
  render();
})();
