/* ==========================================================================
   WeChat-OneBot Commercial Web Console Logic + Craft Motion Engine
   ========================================================================== */

const state = {
  page: "overview",
  overview: null,
  uptimeBase: 0,
  uptimeSyncedAt: 0,
  serverPolicy: null,
  draftPolicy: {
    paused: false,
    filehelper_sandbox: true,
    group_mode: "whitelist",
    private_mode: "whitelist",
    group_whitelist: new Set(),
    private_whitelist: new Set(["filehelper"]),
    blacklist: new Set(),
  },
  policyDirty: false,
  chatFilter: "all",
  chats: { fetched_at: 0, groups: [], privates: [] },
  traces: [],
  selectedTrace: null,
  configLoaded: false,
  onboardingCollapsedByUser: null,
  probePassed: false,
  ws: null,
  wsTimer: null,
  statValues: { inbound: 0, actions: 0, degraded: 0, blocked: 0, errors: 0 },
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[m]));
}

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTime(unixSec) {
  if (!unixSec) return "--";
  return new Date(unixSec * 1000).toLocaleString("zh-CN", { hour12: false });
}

function formatShortTime(unixSec) {
  if (!unixSec) return "--";
  return new Date(unixSec * 1000).toLocaleTimeString("zh-CN", { hour12: false });
}

/* ---------- Craft Motion Engine: Sliding Pill, Spotlight & Counter ---------- */
function positionSlider(container, sliderEl, activeSelector) {
  if (!container || !sliderEl) return;
  const active = container.querySelector(activeSelector);
  if (!active || active.offsetWidth === 0) {
    sliderEl.style.opacity = "0";
    return;
  }
  const cRect = container.getBoundingClientRect();
  const aRect = active.getBoundingClientRect();
  const x = aRect.left - cRect.left + container.scrollLeft;
  const y = aRect.top - cRect.top + container.scrollTop;
  sliderEl.style.width = `${aRect.width}px`;
  sliderEl.style.height = `${aRect.height}px`;
  sliderEl.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  sliderEl.style.opacity = "1";
}

function syncAllSliders() {
  positionSlider($("navGroup"), $("navSlider"), ".nav-btn.is-active");
  positionSlider($("chatFilterTabs"), $("tabSlider"), ".filter-tab.active");
}

window.addEventListener("resize", () => requestAnimationFrame(syncAllSliders));

document.addEventListener("pointermove", (e) => {
  const card = e.target?.closest?.(".spotlight-card");
  if (!card) return;
  const rect = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
  card.style.setProperty("--my", `${e.clientY - rect.top}px`);
}, { passive: true });

function animateCounter(el, key, target) {
  const to = Math.max(0, Number(target || 0));
  const from = state.statValues[key] ?? 0;
  state.statValues[key] = to;
  if (!el) return;
  if (from === to || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.textContent = String(to);
    return;
  }
  const start = performance.now();
  const dur = 240;
  const step = (now) => {
    const p = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - p, 4);
    el.textContent = String(Math.round(from + (to - from) * eased));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- Toast & API ---------- */
function toast(msg, type = "ok") {
  const stack = $("toastStack");
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  stack.appendChild(el);
  while (stack.children.length > 4) stack.removeChild(stack.firstChild);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(8px) scale(0.97)";
    el.style.transition = "170ms cubic-bezier(0.23, 1, 0.32, 1)";
    setTimeout(() => el.remove(), 190);
  }, 3000);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts,
  });
  if (res.status === 401) {
    $("authModal").classList.remove("hidden");
    throw new Error("请先输入管理口令登录");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败 (HTTP ${res.status})`);
  return data;
}

/* ---------- Theme ---------- */
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  $("iconSun").classList.toggle("hidden", theme !== "dark");
  $("iconMoon").classList.toggle("hidden", theme === "dark");
  try { localStorage.setItem("wob_theme", theme); } catch (_) {}
}
const queryTheme = new URLSearchParams(location.search).get("theme");
applyTheme(queryTheme === "dark" || queryTheme === "light"
  ? queryTheme
  : (document.documentElement.getAttribute("data-theme") || "light"));
$("btnTheme").addEventListener("click", () => {
  const cur = document.documentElement.getAttribute("data-theme") || "light";
  applyTheme(cur === "dark" ? "light" : "dark");
});

/* ---------- Confirm Modal ---------- */
let confirmResolver = null;
function openConfirm({ title, message, okText = "确认执行", danger = false, requireCheck = false, checkText = "" }) {
  $("confirmTitle").textContent = title;
  $("confirmMessage").innerHTML = message;
  const okBtn = $("btnConfirmOk");
  okBtn.textContent = okText;
  okBtn.className = `btn btn-sm ${danger ? "btn-danger" : "btn-primary"}`;
  const wrap = $("confirmCheckWrap");
  const chk = $("confirmCheckbox");
  chk.checked = false;
  if (requireCheck) {
    wrap.classList.remove("hidden");
    $("confirmCheckText").textContent = checkText || "我已确认风险，继续执行";
    okBtn.disabled = true;
  } else {
    wrap.classList.add("hidden");
    okBtn.disabled = false;
  }
  $("confirmModal").classList.remove("hidden");
  return new Promise((resolve) => { confirmResolver = resolve; });
}
function closeConfirm(val) {
  $("confirmModal").classList.add("hidden");
  if (confirmResolver) {
    const fn = confirmResolver;
    confirmResolver = null;
    fn(val);
  }
}
$("confirmCheckbox").addEventListener("change", () => {
  $("btnConfirmOk").disabled = !$("confirmCheckbox").checked;
});
$("btnConfirmOk").addEventListener("click", () => closeConfirm(true));
$("btnConfirmCancel").addEventListener("click", () => closeConfirm(false));
$("btnConfirmClose").addEventListener("click", () => closeConfirm(false));

/* ---------- Navigation ---------- */
const VALID_PAGES = new Set(["overview", "policy", "traces", "config"]);
function switchPage(name, pushHash = true) {
  if (!VALID_PAGES.has(name)) name = "overview";
  state.page = name;
  if (pushHash) {
    try { history.replaceState(null, "", `#${name}`); } catch (_) {}
  }
  document.querySelectorAll(".nav-btn").forEach((b) => {
    const active = b.dataset.page === name;
    b.classList.toggle("is-active", active);
    if (active) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  document.querySelectorAll(".page").forEach((p) => {
    p.classList.toggle("active", p.id === `page-${name}`);
  });
  requestAnimationFrame(syncAllSliders);
  if (name === "policy" && !state.chats.groups.length && !state.chats.privates.length) {
    loadChats(false);
  }
  if (name === "config") {
    loadSnapshots();
    loadStorageStats();
    loadAutostart();
  }
}
document.querySelectorAll(".nav-btn").forEach((b) => b.addEventListener("click", () => switchPage(b.dataset.page)));
document.querySelectorAll("[data-goto]").forEach((el) => el.addEventListener("click", () => switchPage(el.dataset.goto)));
$("pillBridge").addEventListener("click", () => switchPage("overview"));
$("pillAgent").addEventListener("click", () => switchPage("config"));
$("pillWs").addEventListener("click", () => switchPage("overview"));

/* ---------- Overview & Onboarding ---------- */
function renderOverview(ov) {
  if (!ov) return;
  state.overview = ov;
  state.uptimeBase = ov.uptime_sec || 0;
  state.uptimeSyncedAt = Date.now();

  const running = ov.state === "running";
  const errState = ov.state === "error";
  $("dotBridge").className = "dot " + (running ? "is-ok" : errState ? "is-err" : "is-warn");
  $("txtBridge").textContent = running ? formatDuration(state.uptimeBase) : errState ? "异常" : "已停止";

  $("dotAgent").className = "dot " + (ov.agent_online ? "is-ok" : "is-warn");
  $("txtAgent").textContent = ov.agent_online ? "在线" : "未连接";

  $("dotWs").className = "dot " + (ov.ws_connected ? "is-ok" : "is-warn");
  $("txtWs").textContent = ov.ws_connected ? "已连接" : "未连接";

  const mode = ov.guard_mode || (ov.policy?.paused ? "paused" : ov.policy?.filehelper_sandbox ? "sandbox_filehelper" : "normal");
  const pauseBtn = $("btnPauseToggle");
  if (mode === "paused") {
    pauseBtn.classList.add("is-paused");
    $("txtPauseBtn").textContent = "已暂停 · 恢复";
    $("navPolicyBadge").textContent = "暂停";
    $("footerModeBadge").textContent = "Paused";
    $("footerModeBadge").className = "badge badge-err";
  } else {
    pauseBtn.classList.remove("is-paused");
    $("txtPauseBtn").textContent = "暂停转发";
    $("navPolicyBadge").textContent = mode === "sandbox_filehelper" ? "沙盒" : "放行";
    $("footerModeBadge").textContent = mode === "sandbox_filehelper" ? "Sandbox" : "Active";
    $("footerModeBadge").className = mode === "sandbox_filehelper" ? "badge badge-ok" : "badge badge-primary";
  }

  $("topbarControls").dataset.bridgeState = running ? "running" : "stopped";
  $("btnStart").disabled = running;
  $("btnStop").disabled = !running;

  renderStats(ov.stats || {});
  renderAccountSummary(ov, mode);
  renderOnboarding(ov);

  state.serverPolicy = ov.policy || null;
  if (!state.policyDirty) {
    applyPolicyToDraft(ov.policy);
    $("remotePolicyNotice").classList.add("hidden");
  } else {
    $("remotePolicyNotice").classList.remove("hidden");
  }
  renderConfigForm(ov.config);
  renderGuardRules(ov.guard_rules);
}

function renderAccountSummary(ov, mode) {
  const modeLabel = mode === "paused"
    ? "paused（全局熔断）"
    : mode === "sandbox_filehelper"
      ? "filehelper 沙盒"
      : `自定义策略（群 ${(ov.policy?.group_whitelist || []).length} / 私聊 ${(ov.policy?.private_whitelist || []).length}）`;
  const rows = [
    ["绑定微信账号", ov.account?.alias || ov.account?.own_username || ov.account?.id || "未选择"],
    ["访问保护策略", modeLabel],
    ["agent-wechat API", ov.config?.api_base || "--"],
    ["AstrBot Reverse WS", ov.config?.ws_url || "--"],
    ["伪装 self_id", String(ov.config?.self_id || "--")],
  ];
  $("accountSummary").innerHTML = rows.map(([k, v]) => `
    <div class="kv-row">
      <span class="kv-key">${escapeHtml(k)}</span>
      <span class="kv-val">${escapeHtml(v)}</span>
    </div>`).join("");

  const errBox = $("lastErrorBox");
  if (ov.last_error) {
    errBox.classList.remove("hidden");
    errBox.textContent = `最近异常：${ov.last_error}`;
  } else {
    errBox.classList.add("hidden");
  }
}

function renderOnboarding(ov) {
  const agentOk = !!ov.agent_online;
  const wsOk = !!ov.ws_connected && ov.state === "running";
  const allReady = agentOk && wsOk;

  const setStep = (id, ok, badgeText, descText) => {
    const el = $(id);
    el.classList.toggle("step-done", ok);
    el.classList.toggle("step-todo", !ok);
    const badge = $(id + "Badge");
    badge.textContent = badgeText;
    badge.className = "badge " + (ok ? "badge-ok" : "badge-neutral");
    if (descText) $(id + "Desc").textContent = descText;
  };

  setStep("stepAgent", agentOk, agentOk ? "在线" : "未连接",
    agentOk ? "agent-wechat HTTP API 已连通。" : "确认 agent-wechat 已启动并在配置页核对 API 地址与 Token。");
  setStep("stepWs", wsOk, wsOk ? "已连接" : "未连接",
    wsOk ? "AstrBot 反向 WebSocket 已建立连接。" : "启动 Bridge 并确认 AstrBot 已开启 OneBot v11 反向 WS。");
  setStep("stepProbe", state.probePassed, state.probePassed ? "已通过" : "待测试",
    state.probePassed ? "filehelper 探针回执正常，链路已打通。" : "向 filehelper 发送单条探针消息，验证出站发送与防回环。");

  $("btnCollapseOnboarding").classList.toggle("hidden", !allReady);
  const shouldCollapse = allReady && state.onboardingCollapsedByUser !== false;
  $("onboardingCollapsed").classList.toggle("hidden", !shouldCollapse);
  $("onboardingCard").classList.toggle("hidden", shouldCollapse);
}

function renderStats(st) {
  animateCounter($("statInbound"), "inbound", st.inbound ?? 0);
  animateCounter($("statActions"), "actions", st.actions ?? 0);
  animateCounter($("statDegraded"), "degraded", st.degraded ?? 0);
  animateCounter($("statBlocked"), "blocked", st.blocked ?? 0);
  animateCounter($("statErrors"), "errors", st.errors ?? 0);
}

setInterval(() => {
  if (state.overview?.state === "running") {
    const elapsed = state.uptimeBase + Math.floor((Date.now() - state.uptimeSyncedAt) / 1000);
    $("txtBridge").textContent = formatDuration(elapsed);
  }
}, 1000);

/* ---------- Diagnostics & Filehelper Probe ---------- */
async function runHealthCheck(showToast = true) {
  $("selftestResult").innerHTML = `<div class="empty-state">自检运行中...</div>`;
  try {
    const res = await api("/api/v1/health/detailed");
    renderDiagnostics(res);
    if (showToast) {
      toast(res.all_ok ? `自检全部通过 (${res.passed}/${res.total})` : `自检完成：${res.passed}/${res.total} 通过`, res.all_ok ? "ok" : "warn");
    }
  } catch (e) {
    $("selftestResult").innerHTML = `<div class="empty-state">自检失败：${escapeHtml(e.message)}</div>`;
    if (showToast) toast("自检失败：" + e.message, "err");
  }
}

function renderDiagnostics(res) {
  const checks = res.checks || [];
  const listEl = $("selftestResult");
  const allPassed = checks.length > 0 && checks.every((c) => c.ok);
  listEl.classList.toggle("is-compact", allPassed);
  const toggleBtn = $("btnToggleDiagCompact");
  toggleBtn.classList.toggle("hidden", !allPassed);
  toggleBtn.textContent = allPassed ? "展开详情" : "紧凑显示";
  $("diagLastCheck").textContent = `${res.passed}/${res.total} 通过 · ${formatShortTime(Math.floor(Date.now() / 1000))}`;

  listEl.innerHTML = checks.map((c) => {
    const jumpLabel = c.action_page === "config" ? "去配置" : c.action_page === "policy" ? "看策略" : "";
    return `<div class="diag-item ${c.ok ? "diag-ok" : "diag-fail"}">
      <div class="diag-head">
        <span class="diag-title">${escapeHtml(c.name)}</span>
        <span class="badge ${c.ok ? "badge-ok" : "badge-err"}">${c.ok ? "通过" : "失败"}</span>
      </div>
      ${c.reason ? `<div class="diag-reason">${escapeHtml(c.reason)}</div>` : ""}
      <div class="diag-detail">${escapeHtml(c.detail)}</div>
      ${!c.ok && c.fix_hint ? `<div class="diag-fix">
        <div class="row-between">
          <span><strong>修复建议：</strong>${escapeHtml(c.fix_hint)}</span>
          ${jumpLabel ? `<button class="btn btn-sm" data-diag-goto="${escapeHtml(c.action_page)}">${jumpLabel}</button>` : ""}
        </div>
      </div>` : ""}
    </div>`;
  }).join("");
  listEl.querySelectorAll("[data-diag-goto]").forEach((btn) => {
    btn.addEventListener("click", () => switchPage(btn.dataset.diagGoto));
  });
}

$("btnToggleDiagCompact").addEventListener("click", () => {
  const listEl = $("selftestResult");
  const compact = listEl.classList.toggle("is-compact");
  $("btnToggleDiagCompact").textContent = compact ? "展开详情" : "紧凑显示";
});
$("btnQuickProbe").addEventListener("click", () => $("btnSendProbe").click());

$("btnSelftest").addEventListener("click", () => runHealthCheck(true));
$("btnRefreshHealth").addEventListener("click", async () => {
  await runHealthCheck(false);
  renderOverview(await api("/api/overview"));
  toast("状态已刷新");
});
$("btnExpandOnboarding").addEventListener("click", () => {
  state.onboardingCollapsedByUser = false;
  if (state.overview) renderOnboarding(state.overview);
});
$("btnCollapseOnboarding").addEventListener("click", () => {
  state.onboardingCollapsedByUser = true;
  if (state.overview) renderOnboarding(state.overview);
});

$("btnSendProbe").addEventListener("click", async () => {
  const box = $("probeResultBox");
  box.className = "inline-result";
  box.textContent = "正在向 filehelper 发送探针消息...";
  box.classList.remove("hidden");
  try {
    const res = await api("/api/v1/sandbox/filehelper/test", { method: "POST", body: JSON.stringify({}) });
    state.probePassed = true;
    box.className = "inline-result is-ok";
    box.textContent = `发送成功 (${res.latency_ms}ms)：${res.detail}`;
    if (state.overview) renderOnboarding(state.overview);
    toast("探针消息已发往 filehelper");
  } catch (e) {
    box.className = "inline-result is-err";
    box.textContent = `发送失败：${e.message}`;
    toast(e.message, "err");
  }
});

/* ---------- Bridge Controls & Guard Mode ---------- */
$("btnPauseToggle").addEventListener("click", async () => {
  const isPaused = state.overview?.guard_mode === "paused";
  const nextMode = isPaused
    ? (state.overview?.policy?.filehelper_sandbox ? "sandbox_filehelper" : "normal")
    : "paused";
  try {
    const res = await api("/api/v1/guard/mode", { method: "POST", body: JSON.stringify({ mode: nextMode }) });
    renderOverview(res.overview);
    toast(nextMode === "paused" ? "已暂停全局消息转发" : "已恢复消息转发", nextMode === "paused" ? "warn" : "ok");
  } catch (e) {
    toast("切换失败：" + e.message, "err");
  }
});

async function controlBridge(action, okMsg) {
  try {
    const ov = await api(`/api/bridge/${action}`, { method: "POST" });
    renderOverview(ov);
    toast(okMsg);
  } catch (e) {
    toast(e.message, "err");
  }
}
$("btnStart").addEventListener("click", () => controlBridge("start", "Bridge 已启动"));
$("btnStepStart").addEventListener("click", () => controlBridge("start", "Bridge 已启动"));
$("btnStop").addEventListener("click", () => controlBridge("stop", "Bridge 已停止"));
$("btnReload").addEventListener("click", () => controlBridge("reload", "Bridge 已重载"));

/* ---------- Access Policy & Dirty State ---------- */
function applyPolicyToDraft(p) {
  if (!p) return;
  state.draftPolicy = {
    paused: !!p.paused,
    filehelper_sandbox: !!p.filehelper_sandbox,
    group_mode: p.group_mode || "whitelist",
    private_mode: p.private_mode || "whitelist",
    group_whitelist: new Set(p.group_whitelist || []),
    private_whitelist: new Set(p.private_whitelist || []),
    blacklist: new Set(p.blacklist || []),
  };
  $("chkSandbox").checked = state.draftPolicy.filehelper_sandbox;
  $("groupMode").value = state.draftPolicy.group_mode;
  $("privateMode").value = state.draftPolicy.private_mode;
  state.policyDirty = false;
  updatePolicyDirtyUI();
  renderGuardHero();
  renderChatLists();
}

function countPolicyChanges() {
  const s = state.serverPolicy;
  if (!s) return 0;
  const d = state.draftPolicy;
  let diffs = 0;
  if (!!s.filehelper_sandbox !== !!d.filehelper_sandbox) diffs++;
  if ((s.group_mode || "whitelist") !== d.group_mode) diffs++;
  if ((s.private_mode || "whitelist") !== d.private_mode) diffs++;
  const setDiff = (arr, set) => {
    const a = new Set(arr || []);
    let c = 0;
    a.forEach((x) => { if (!set.has(x)) c++; });
    set.forEach((x) => { if (!a.has(x)) c++; });
    return c;
  };
  diffs += setDiff(s.group_whitelist, d.group_whitelist);
  diffs += setDiff(s.private_whitelist, d.private_whitelist);
  diffs += setDiff(s.blacklist, d.blacklist);
  return diffs;
}

function updatePolicyDirtyUI() {
  const n = countPolicyChanges();
  state.policyDirty = n > 0;
  $("policySavebar").classList.toggle("hidden", !state.policyDirty);
  if (n > 0) $("policyDirtyText").textContent = `有 ${n} 项策略修改尚未保存`;
}

function renderGuardHero() {
  const hero = $("guardHero");
  const d = state.draftPolicy;
  hero.classList.remove("mode-sandbox", "mode-normal", "mode-paused");
  if (d.paused) {
    hero.classList.add("mode-paused");
    $("guardHeroTitle").textContent = "全局转发已暂停（Paused）";
    $("guardHeroBadge").textContent = "已熔断";
    $("guardHeroBadge").className = "badge badge-err";
    $("guardHeroDesc").textContent = "暂停期间拦截所有入站与出站事件；点击顶栏「已暂停 · 恢复」即可无损恢复原策略。";
  } else if (d.filehelper_sandbox) {
    hero.classList.add("mode-sandbox");
    $("guardHeroTitle").textContent = "filehelper 沙盒模式已开启";
    $("guardHeroBadge").textContent = "Sandbox";
    $("guardHeroBadge").className = "badge badge-ok";
    $("guardHeroDesc").textContent = "严格仅放行 filehelper，物理拦截其余全部群聊与私聊；关闭后按下方白名单/黑名单策略生效。";
  } else {
    hero.classList.add("mode-normal");
    $("guardHeroTitle").textContent = "自定义黑白名单模式";
    $("guardHeroBadge").textContent = "Active";
    $("guardHeroBadge").className = "badge badge-primary";
    $("guardHeroDesc").textContent = "按下方群聊/私聊白名单与全局黑名单优先级实时判定（黑名单 > 沙盒 > 群/私聊独立模式）。";
  }
}

function avatarChar(name) {
  const s = String(name || "?").trim();
  return s ? s[0].toUpperCase() : "?";
}

function isEffectiveAllowed(id, kind) {
  const d = state.draftPolicy;
  if (d.paused || d.blacklist.has(id)) return false;
  if (d.filehelper_sandbox) return id === "filehelper";
  const mode = kind === "group" ? d.group_mode : d.private_mode;
  if (mode === "allow_all" || mode === "blacklist") return true;
  const wl = kind === "group" ? d.group_whitelist : d.private_whitelist;
  return wl.has(id);
}

function renderChatLists() {
  const q = ($("chatSearch").value || "").trim().toLowerCase();
  const f = state.chatFilter;
  const d = state.draftPolicy;

  const renderOne = (boxId, items, kind) => {
    const wl = kind === "group" ? d.group_whitelist : d.private_whitelist;
    const mode = kind === "group" ? d.group_mode : d.private_mode;
    const filtered = items.filter((it) => {
      const hitQ = !q || it.name.toLowerCase().includes(q) || (it.remark || "").toLowerCase().includes(q) || it.id.toLowerCase().includes(q);
      if (!hitQ) return false;
      if (f === "allowed") return isEffectiveAllowed(it.id, kind);
      if (f === "blocked") return d.blacklist.has(it.id);
      return true;
    });

    const box = $(boxId);
    if (!filtered.length) {
      box.innerHTML = `<div class="empty-state">${items.length ? "没有匹配的聊天对象" : "暂无数据，点击「从微信刷新列表」加载"}</div>`;
      return;
    }

    box.innerHTML = filtered.map((it) => {
      const checked = wl.has(it.id);
      const blocked = d.blacklist.has(it.id);
      let statusCls = "";
      let statusText = "未放行";
      if (d.paused) { statusCls = "is-blocked"; statusText = "已暂停"; }
      else if (blocked) { statusCls = "is-blocked"; statusText = "黑名单"; }
      else if (d.filehelper_sandbox) {
        statusCls = it.id === "filehelper" ? "is-ok" : "is-warn";
        statusText = it.id === "filehelper" ? "沙盒放行" : "沙盒拦截";
      } else if (mode === "allow_all" || mode === "blacklist") {
        statusCls = "is-ok"; statusText = "已放行";
      } else if (checked) {
        statusCls = "is-ok"; statusText = "白名单";
      }

      const avCls = it.special ? "is-special" : (kind === "group" ? "is-group" : "");
      return `<div class="chat-row ${blocked ? "is-blacklisted" : ""}">
        <input type="checkbox" class="custom-check" data-kind="${kind}" data-id="${escapeHtml(it.id)}" ${checked ? "checked" : ""} />
        <div class="chat-avatar ${avCls}">${escapeHtml(avatarChar(it.name))}</div>
        <div class="chat-meta" data-toggle-kind="${kind}" data-toggle-id="${escapeHtml(it.id)}">
          <div class="chat-name">${escapeHtml(it.name)}${it.remark && it.remark !== it.name ? ` <span class="muted">(${escapeHtml(it.remark)})</span>` : ""}</div>
          <div class="chat-sub mono">${escapeHtml(it.id)}</div>
        </div>
        <span class="status-dot-label ${statusCls}">${statusText}</span>
        <button class="row-action-btn ${blocked ? "is-unblock" : ""}" data-bl="${escapeHtml(it.id)}">${blocked ? "取消拉黑" : "拉黑"}</button>
      </div>`;
    }).join("");

    const toggleWl = (k, id, forceVal) => {
      const set = k === "group" ? state.draftPolicy.group_whitelist : state.draftPolicy.private_whitelist;
      const next = forceVal !== undefined ? forceVal : !set.has(id);
      if (next) set.add(id);
      else set.delete(id);
      updatePolicyDirtyUI();
      renderChatLists();
    };

    box.querySelectorAll('input[type="checkbox"]').forEach((chk) => {
      chk.addEventListener("change", (e) => toggleWl(e.target.dataset.kind, e.target.dataset.id, e.target.checked));
    });
    box.querySelectorAll(".chat-meta").forEach((meta) => {
      meta.addEventListener("click", () => toggleWl(meta.dataset.toggleKind, meta.dataset.toggleId));
    });
    box.querySelectorAll("button[data-bl]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.bl;
        if (state.draftPolicy.blacklist.has(id)) state.draftPolicy.blacklist.delete(id);
        else state.draftPolicy.blacklist.add(id);
        updatePolicyDirtyUI();
        renderChatLists();
      });
    });
  };

  $("groupCountTag").textContent = `已选 ${d.group_whitelist.size}`;
  $("privateCountTag").textContent = `已选 ${d.private_whitelist.size}`;
  $("groupTotalHint").textContent = `${state.chats.groups.length} 群`;
  $("privateTotalHint").textContent = `${state.chats.privates.length} 联系人`;
  renderOne("groupList", state.chats.groups, "group");
  renderOne("privateList", state.chats.privates, "private");
}

async function loadChats(refresh = false) {
  if (refresh) toast("正在刷新微信群与联系人列表...");
  try {
    const data = await api(`/api/chats?refresh=${refresh ? "1" : "0"}`);
    state.chats = {
      fetched_at: data.fetched_at || Math.floor(Date.now() / 1000),
      groups: data.groups || [],
      privates: data.privates || [],
    };
    $("chatFetchedHint").textContent = `同步于 ${formatShortTime(state.chats.fetched_at)}`;
    renderChatLists();
    if (refresh) toast(`已同步 ${state.chats.groups.length} 个群、${state.chats.privates.length} 位联系人`);
  } catch (e) {
    $("groupList").innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message)}</div>`;
    $("privateList").innerHTML = `<div class="empty-state">加载失败：${escapeHtml(e.message)}</div>`;
    if (refresh) toast("刷新失败：" + e.message, "err");
  }
}

$("chkSandbox").addEventListener("change", () => {
  state.draftPolicy.filehelper_sandbox = $("chkSandbox").checked;
  updatePolicyDirtyUI();
  renderGuardHero();
  renderChatLists();
});
$("groupMode").addEventListener("change", () => {
  state.draftPolicy.group_mode = $("groupMode").value;
  updatePolicyDirtyUI();
  renderChatLists();
});
$("privateMode").addEventListener("change", () => {
  state.draftPolicy.private_mode = $("privateMode").value;
  updatePolicyDirtyUI();
  renderChatLists();
});
$("chatSearch").addEventListener("input", renderChatLists);
$("chatFilterTabs").querySelectorAll(".filter-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    state.chatFilter = tab.dataset.filter;
    $("chatFilterTabs").querySelectorAll(".filter-tab").forEach((t) => t.classList.toggle("active", t === tab));
    requestAnimationFrame(syncAllSliders);
    renderChatLists();
  });
});
$("btnRefreshChats").addEventListener("click", () => loadChats(true));
$("btnGroupSelectVisible").addEventListener("click", () => {
  const q = ($("chatSearch").value || "").trim().toLowerCase();
  state.chats.groups.filter((g) => !q || g.name.toLowerCase().includes(q) || g.id.toLowerCase().includes(q))
    .forEach((g) => state.draftPolicy.group_whitelist.add(g.id));
  updatePolicyDirtyUI();
  renderChatLists();
});
$("btnGroupClear").addEventListener("click", () => {
  state.draftPolicy.group_whitelist.clear();
  updatePolicyDirtyUI();
  renderChatLists();
});
$("btnPrivateSelectVisible").addEventListener("click", () => {
  const q = ($("chatSearch").value || "").trim().toLowerCase();
  state.chats.privates.filter((c) => !q || c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q))
    .forEach((c) => state.draftPolicy.private_whitelist.add(c.id));
  updatePolicyDirtyUI();
  renderChatLists();
});
$("btnPrivateClear").addEventListener("click", () => {
  state.draftPolicy.private_whitelist.clear();
  updatePolicyDirtyUI();
  renderChatLists();
});
$("btnDiscardPolicy").addEventListener("click", () => {
  applyPolicyToDraft(state.serverPolicy);
  $("remotePolicyNotice").classList.add("hidden");
  toast("已放弃未保存更改");
});
$("btnSyncRemotePolicy").addEventListener("click", () => {
  applyPolicyToDraft(state.serverPolicy);
  $("remotePolicyNotice").classList.add("hidden");
  toast("已同步后台最新策略");
});

$("btnSavePolicy").addEventListener("click", async () => {
  const d = state.draftPolicy;
  const s = state.serverPolicy || {};
  const closingSandbox = s.filehelper_sandbox && !d.filehelper_sandbox;
  const openAll = !d.filehelper_sandbox && (d.group_mode === "allow_all" || d.private_mode === "allow_all");
  if (closingSandbox || openAll) {
    const ok = await openConfirm({
      title: "安全确认：即将扩大消息转发范围",
      message: openAll
        ? "你已选择<strong>全部放行</strong>模式，Bridge 将向 AstrBot 转发所有非黑名单群聊或私聊消息。"
        : `即将关闭 filehelper 沙盒，切换为按白名单放行（已选 <strong>${d.group_whitelist.size} 个群</strong>、<strong>${d.private_whitelist.size} 位联系人</strong>）。保存前将自动生成配置快照。`,
      okText: "确认并立即热生效",
      danger: openAll,
      requireCheck: true,
      checkText: "我已核对放行名单，确认应用此策略",
    });
    if (!ok) return;
  }
  try {
    const res = await api("/api/policy", {
      method: "PUT",
      body: JSON.stringify({
        paused: d.paused,
        filehelper_sandbox: d.filehelper_sandbox,
        group_mode: d.group_mode,
        private_mode: d.private_mode,
        group_whitelist: [...d.group_whitelist],
        private_whitelist: [...d.private_whitelist],
        blacklist: [...d.blacklist],
      }),
    });
    state.policyDirty = false;
    renderOverview(res.overview);
    toast("访问策略已保存并热生效");
  } catch (e) {
    toast("保存失败：" + e.message, "err");
  }
});

let guardRulesLoaded = false;
function renderGuardRules(gr) {
  if (!gr || guardRulesLoaded) return;
  guardRulesLoaded = true;
  $("grTriggerMode").value = gr.group_trigger_mode || "all";
  $("grKeywords").value = (gr.group_trigger_keywords || []).join(", ");
  $("grRateLimit").value = gr.rate_limit_per_min ?? 0;
  $("grQuietStart").value = gr.quiet_start || "23:00";
  $("grQuietEnd").value = gr.quiet_end || "08:00";
  $("grQuietEnabled").checked = !!gr.quiet_hours_enabled;
  $("grAllowQuote").checked = gr.allow_quote_bot !== false;
  $("grExemptFilehelper").checked = gr.exempt_filehelper !== false;
}

$("btnSaveGuardRules").addEventListener("click", async () => {
  try {
    const keywords = $("grKeywords").value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    const payload = {
      group_trigger_mode: $("grTriggerMode").value,
      group_trigger_keywords: keywords,
      rate_limit_per_min: Math.max(0, Math.min(1000, parseInt($("grRateLimit").value || "0", 10) || 0)),
      quiet_start: $("grQuietStart").value.trim() || "23:00",
      quiet_end: $("grQuietEnd").value.trim() || "08:00",
      quiet_hours_enabled: $("grQuietEnabled").checked,
      allow_quote_bot: $("grAllowQuote").checked,
      exempt_filehelper: $("grExemptFilehelper").checked,
    };
    const res = await api("/api/v1/guard/rules", { method: "PUT", body: JSON.stringify(payload) });
    guardRulesLoaded = false;
    renderOverview(res.overview);
    toast("控流与触发规则已保存并热生效");
  } catch (e) {
    toast("保存控流规则失败：" + e.message, "err");
  }
});

async function loadAutostart() {
  try {
    const st = await api("/api/v1/system/autostart");
    const chk = $("chkAutostart");
    chk.disabled = !st.supported;
    chk.checked = !!st.enabled;
  } catch (_) {}
}

$("chkAutostart").addEventListener("change", async () => {
  const target = $("chkAutostart").checked;
  try {
    const st = await api("/api/v1/system/autostart", { method: "PUT", body: JSON.stringify({ enabled: target }) });
    $("chkAutostart").checked = !!st.enabled;
    toast(st.enabled ? "已开启 Windows 开机自启" : "已关闭 Windows 开机自启");
  } catch (e) {
    $("chkAutostart").checked = !target;
    toast("设置开机自启失败：" + e.message, "err");
  }
});

/* ---------- Traces & Slide-Over Drawer ---------- */
const TRACE_LABELS = {
  inbound: "inbound",
  action: "action",
  blocked: "blocked",
  system: "system",
};

function renderTraces() {
  $("navTraceBadge").textContent = state.traces.length;
  const filter = $("traceFilter").value;
  const q = ($("traceSearch").value || "").trim().toLowerCase();
  const rows = state.traces.slice().reverse().filter((t) => {
    if (filter === "degraded" && !t.degraded) return false;
    else if (filter === "error" && t.status !== "failed" && t.kind !== "error") return false;
    else if (filter !== "all" && filter !== "degraded" && filter !== "error" && t.direction !== filter) return false;
    if (q) {
      const hay = `${t.action || ""} ${t.summary || ""} ${t.thread || ""} ${t.kind || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!rows.length) {
    $("traceList").innerHTML = `<div class="empty-state">暂无匹配的抓包记录</div>`;
    return;
  }

  $("traceList").innerHTML = rows.map((t) => {
    const badgeCls = t.status === "failed" ? "badge-err"
      : (t.degraded || t.direction === "blocked") ? "badge-warn"
      : t.direction === "system" ? "badge-neutral" : "badge-ok";
    const label = t.degraded ? "degraded" : (TRACE_LABELS[t.direction] || t.direction);
    const summaryText = t.summary || t.action || "-";
    const showAction = t.action && !summaryText.includes(t.action);
    const meta = [showAction ? t.action : "", t.thread, t.latency_ms != null ? `${t.latency_ms}ms` : ""].filter(Boolean).join(" · ");
    const selected = state.selectedTrace && state.selectedTrace.id === t.id ? "is-selected" : "";
    return `<div class="trace-row ${selected}" data-trace-id="${t.id}">
      <span class="trace-time">${formatShortTime(t.ts)}</span>
      <span class="badge ${badgeCls}">${escapeHtml(label)}</span>
      <span class="trace-text">${escapeHtml(t.summary || t.action || "-")}</span>
      <span class="trace-meta">${escapeHtml(meta)}</span>
    </div>`;
  }).join("");

  $("traceList").querySelectorAll(".trace-row").forEach((row) => {
    row.addEventListener("click", () => {
      const id = Number(row.dataset.traceId);
      const item = state.traces.find((x) => x.id === id);
      if (item) openTraceDrawer(item);
    });
  });
}

function openTraceDrawer(item) {
  state.selectedTrace = item;
  $("drawerTitle").textContent = `Trace #${item.id}`;
  const kv = [
    ["时间", formatTime(item.ts)],
    ["方向 / 类型", item.degraded ? "degraded" : (TRACE_LABELS[item.direction] || item.direction)],
    ["Action / Kind", item.action || item.kind || "--"],
    ["Thread", item.thread || "--"],
    ["耗时", item.latency_ms != null ? `${item.latency_ms} ms` : "--"],
    ["状态", item.status || "ok"],
  ];
  $("drawerSummary").innerHTML = kv.map(([k, v]) => `
    <div class="kv-row"><span class="kv-key">${escapeHtml(k)}</span><span class="kv-val">${escapeHtml(v)}</span></div>
  `).join("");
  $("drawerJson").textContent = JSON.stringify(item, null, 2);
  $("drawerBackdrop").classList.remove("hidden");
  $("traceDrawer").classList.remove("hidden");
  renderTraces();
}

function closeTraceDrawer() {
  state.selectedTrace = null;
  $("drawerBackdrop").classList.add("hidden");
  $("traceDrawer").classList.add("hidden");
  renderTraces();
}

$("btnCloseDrawer").addEventListener("click", closeTraceDrawer);
$("drawerBackdrop").addEventListener("click", closeTraceDrawer);
$("btnCopyTrace").addEventListener("click", async () => {
  if (!state.selectedTrace) return;
  try {
    await navigator.clipboard.writeText(JSON.stringify(state.selectedTrace, null, 2));
    toast("已复制 JSON");
  } catch (_) {
    toast("复制失败", "warn");
  }
});
$("traceFilter").addEventListener("change", renderTraces);
$("traceSearch").addEventListener("input", renderTraces);
$("btnClearTraces").addEventListener("click", async () => {
  const ok = await openConfirm({
    title: "清空实时抓包日志",
    message: "仅清空内存中的抓包缓冲区，不影响本地配置或 SQLite 映射记录。",
    okText: "确认清空",
  });
  if (!ok) return;
  await api("/api/traces/clear", { method: "POST" });
  state.traces = [];
  closeTraceDrawer();
  renderTraces();
  toast("抓包日志已清空");
});

function triggerDownload(url, label) {
  window.location.href = url;
  toast(`正在下载${label}...`);
}
$("btnExportDiagnostics").addEventListener("click", () => triggerDownload("/api/v1/diagnostics/export", "脱敏诊断包"));
$("btnOverviewDiag").addEventListener("click", () => triggerDownload("/api/v1/diagnostics/export", "脱敏诊断包"));

/* ---------- Config, Snapshots & Storage ---------- */
function renderConfigForm(cfg) {
  if (!cfg || state.configLoaded) return;
  state.configLoaded = true;
  $("cfgApiBase").value = cfg.api_base || "";
  $("cfgTokenHint").textContent = cfg.has_token ? `已配置 ${cfg.token_masked}` : "未配置";
  $("cfgAccountId").value = cfg.account_id || "";
  $("cfgWsUrl").value = cfg.ws_url || "";
  $("cfgWsTokenHint").textContent = cfg.has_ws_token ? `已配置 ${cfg.ws_token_masked}` : "未配置";
  $("cfgSelfId").value = cfg.self_id || 3800000001;
  $("cfgHeartbeat").value = cfg.heartbeat_interval || 5;
  $("cfgRetries").value = cfg.retries ?? 3;
  $("cfgAllowFilehelperSelf").checked = cfg.allow_filehelper_self !== false;
  if ($("stPathHint")) {
    $("stPathHint").textContent = `${cfg.db_path || "data/bridge_live.db"} · ${cfg.media_cache_dir || "data/media_live"}`;
  }
}

$("btnFetchAccounts").addEventListener("click", async () => {
  try {
    const res = await api("/api/accounts");
    const list = res.items || [];
    $("accountOptions").innerHTML = list.map((a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.alias || a.own_username || a.id)}</option>`).join("");
    if (list.length && !$("cfgAccountId").value) $("cfgAccountId").value = list[0].id;
    toast(`检测到 ${list.length} 个账号`);
  } catch (e) {
    toast("检测账号失败：" + e.message, "err");
  }
});

$("btnTestConn").addEventListener("click", async () => {
  const box = $("connTestResult");
  box.className = "inline-result";
  box.textContent = "正在预检 agent-wechat 连通性...";
  box.classList.remove("hidden");
  try {
    const res = await api("/api/v1/test-connection", {
      method: "POST",
      body: JSON.stringify({
        api_base: $("cfgApiBase").value.trim(),
        token: $("cfgToken").value.trim(),
      }),
    });
    box.className = `inline-result ${res.ok ? "is-ok" : "is-err"}`;
    box.textContent = res.ok
      ? `${res.message} (${res.latency_ms}ms)`
      : `${res.message}${res.fix_hint ? " — " + res.fix_hint : ""}`;
    if (res.ok && res.accounts?.length) {
      $("accountOptions").innerHTML = res.accounts.map((a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.alias || a.own_username || a.id)}</option>`).join("");
    }
  } catch (e) {
    box.className = "inline-result is-err";
    box.textContent = "检测出错：" + e.message;
  }
});

async function saveConfig(reload) {
  try {
    const payload = {
      api_base: $("cfgApiBase").value.trim(),
      token: $("cfgToken").value.trim(),
      account_id: $("cfgAccountId").value.trim(),
      ws_url: $("cfgWsUrl").value.trim(),
      ws_token: $("cfgWsToken").value.trim(),
      self_id: Number($("cfgSelfId").value),
      heartbeat_interval: Number($("cfgHeartbeat").value),
      retries: Number($("cfgRetries").value),
      allow_filehelper_self: $("cfgAllowFilehelperSelf").checked,
      reload,
    };
    const res = await api("/api/config", { method: "PUT", body: JSON.stringify(payload) });
    state.configLoaded = false;
    $("cfgToken").value = "";
    $("cfgWsToken").value = "";
    renderOverview(res.overview);
    loadSnapshots();
    toast(reload ? "配置已保存并重载 Bridge" : "配置已保存");
  } catch (e) {
    toast("保存失败：" + e.message, "err");
  }
}
$("btnSaveConfig").addEventListener("click", () => saveConfig(false));
$("btnSaveAndReload").addEventListener("click", () => saveConfig(true));

async function loadSnapshots() {
  try {
    const res = await api("/api/v1/config/snapshots");
    const items = res.items || [];
    if (!items.length) {
      $("snapshotList").innerHTML = `<div class="empty-state">暂无历史快照，每次保存配置或策略会自动备份。</div>`;
      return;
    }
    $("snapshotList").innerHTML = items.map((s) => `
      <div class="snapshot-row">
        <div style="min-width:0;">
          <div style="font-size:12.5px;font-weight:600;">${escapeHtml(s.reason || "自动备份")}</div>
          <div class="muted">${formatTime(s.created_at)}${s.summary ? ` · ${escapeHtml(s.summary)}` : ""}</div>
        </div>
        <button class="btn btn-sm" data-rollback="${escapeHtml(s.revision)}">回滚</button>
      </div>`).join("");
    $("snapshotList").querySelectorAll("[data-rollback]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const rev = btn.dataset.rollback;
        const ok = await openConfirm({
          title: "回滚历史配置快照",
          message: `确认恢复快照 <span class="mono">${escapeHtml(rev)}</span>？回滚前系统会自动备份当前配置。`,
          okText: "确认回滚",
        });
        if (!ok) return;
        try {
          const r = await api("/api/v1/config/rollback", {
            method: "POST",
            body: JSON.stringify({ revision: rev, reload: state.overview?.state === "running" }),
          });
          state.configLoaded = false;
          state.policyDirty = false;
          guardRulesLoaded = false;
          renderOverview(r.overview);
          loadSnapshots();
          toast("已回滚至选定快照");
        } catch (e) {
          toast("回滚失败：" + e.message, "err");
        }
      });
    });
  } catch (e) {
    $("snapshotList").innerHTML = `<div class="empty-state">读取快照失败：${escapeHtml(e.message)}</div>`;
  }
}

$("btnExportConfig").addEventListener("click", () => triggerDownload("/api/v1/config/export", "脱敏配置备份"));
$("btnImportConfig").addEventListener("click", () => $("importConfigFile").click());
$("importConfigFile").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  try {
    const raw = JSON.parse(await file.text());
    const ok = await openConfirm({
      title: "导入配置备份",
      message: `即将导入 <strong>${escapeHtml(file.name)}</strong>。空密钥不会清空现有 Token，导入前会自动留存快照。`,
      okText: "确认导入",
    });
    if (!ok) return;
    const res = await api("/api/v1/config/import", {
      method: "POST",
      body: JSON.stringify({ ...raw, reload: state.overview?.state === "running" }),
    });
    state.configLoaded = false;
    state.policyDirty = false;
    guardRulesLoaded = false;
    renderOverview(res.overview);
    loadSnapshots();
    toast("配置已导入");
  } catch (err) {
    toast("导入失败：" + err.message, "err");
  }
});

async function loadStorageStats() {
  try {
    const s = await api("/api/v1/storage/stats");
    $("stMediaSize").textContent = formatBytes(s.media_cache_bytes ?? s.media_bytes);
    $("stMediaFiles").textContent = `${s.media_cache_files ?? s.media_files ?? 0} 个文件`;
    $("stDbSize").textContent = formatBytes(s.db_size_bytes ?? s.db_bytes);
    $("stDbRows").textContent = `${s.entity_count ?? 0} 实体 / ${s.msg_count ?? 0} 消息`;
    $("stSnapshots").textContent = `${s.snapshot_count ?? 0} 份`;
  } catch (_) {}
}
$("btnRefreshStorage").addEventListener("click", () => { loadStorageStats(); toast("存储统计已刷新"); });
$("btnClearCache").addEventListener("click", async () => {
  const ok = await openConfirm({
    title: "清理媒体缓存",
    message: "将清理 media_cache_dir 下的本地临时媒体文件，不影响配置、白名单或 SQLite 映射。",
    okText: "确认清理",
    danger: true,
  });
  if (!ok) return;
  try {
    const res = await api("/api/v1/storage/clear-cache", { method: "POST" });
    loadStorageStats();
    toast(`已清理 ${res.deleted_files} 个文件，释放 ${formatBytes(res.freed_bytes)}`);
  } catch (e) {
    toast("清理失败：" + e.message, "err");
  }
});

/* ---------- WebSocket ---------- */
function connectWS() {
  clearTimeout(state.wsTimer);
  if (state.ws && state.ws.readyState <= 1) state.ws.close();
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${location.host}/ws/events`);
  state.ws = ws;

  ws.onopen = () => $("wsBanner").classList.add("hidden");
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === "overview") renderOverview(msg.data);
    else if (msg.type === "stats") renderStats(msg.data);
    else if (msg.type === "traces_snapshot") {
      state.traces = msg.data || [];
      renderTraces();
    } else if (msg.type === "trace") {
      state.traces.push(msg.data);
      if (state.traces.length > 300) state.traces.shift();
      if ($("chkAutoRefreshTrace").checked) renderTraces();
      else $("navTraceBadge").textContent = state.traces.length;
    }
  };
  ws.onclose = () => {
    $("wsBanner").classList.remove("hidden");
    state.wsTimer = setTimeout(connectWS, 2500);
  };
}
$("btnReconnectNow").addEventListener("click", connectWS);

/* ---------- Auth & Keyboard ---------- */
async function doAdminLogin() {
  try {
    await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ token: $("adminTokenInput").value }),
    });
    $("authModal").classList.add("hidden");
    $("adminTokenInput").value = "";
    bootstrap();
  } catch (_) {
    toast("管理口令错误", "err");
  }
}
$("btnAdminLogin").addEventListener("click", doAdminLogin);
$("adminTokenInput").addEventListener("keydown", (e) => { if (e.key === "Enter") doAdminLogin(); });

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!$("confirmModal").classList.contains("hidden")) closeConfirm(false);
    else if (!$("traceDrawer").classList.contains("hidden")) closeTraceDrawer();
  }
  if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) {
    e.preventDefault();
    if (state.page === "policy") $("chatSearch").focus();
    else if (state.page === "traces") $("traceSearch").focus();
  }
});

window.addEventListener("beforeunload", (e) => {
  if (state.policyDirty) {
    e.preventDefault();
    e.returnValue = "";
  }
});

async function bootstrap() {
  const initPage = location.hash.replace(/^#/, "");
  if (VALID_PAGES.has(initPage) && initPage !== "overview") {
    switchPage(initPage, false);
  }
  requestAnimationFrame(syncAllSliders);
  try {
    const ov = await api("/api/overview");
    renderOverview(ov);
    connectWS();
    runHealthCheck(false);
    setTimeout(syncAllSliders, 120);
  } catch (_) {
    // 401 handled by auth modal
  }
}
bootstrap();
