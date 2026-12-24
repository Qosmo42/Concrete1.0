/* Nova Analytics front-end. No external dependencies except the bundled Plotly.js. */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } },
  };
  const CSRF = (document.querySelector('meta[name="csrf-token"]') || {}).content || "";
  const nf0 = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
  const nf2 = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
  const gbp = (v, d = 0) => "£" + new Intl.NumberFormat("en-GB", { maximumFractionDigits: d, minimumFractionDigits: d }).format(v);
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function toast(msg, type) {
    const box = $("#toasts"); if (!box) return;
    const t = document.createElement("div");
    t.className = "toast " + (type || ""); t.textContent = msg; box.appendChild(t);
    setTimeout(() => t.remove(), 5200);
  }
  async function api(url, opts) {
    opts = opts || {};
    const method = (opts.method || (opts.json ? "POST" : "GET")).toUpperCase();
    const isFormData = opts.body instanceof FormData;
    const timeoutMs = opts.timeoutMs || (isFormData ? 60000 : 25000);
    const headers = Object.assign({ "X-CSRFToken": CSRF }, opts.headers || {});
    let body = opts.body;
    if (opts.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.json);
    }
    const maxAttempts = method === "GET" ? 2 : 1;
    let lastErr = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      let res;
      try {
        res = await fetch(url, {
          method, headers, body, credentials: "same-origin", signal: ctrl.signal,
        });
      } catch (e) {
        clearTimeout(timer);
        lastErr = e && e.name === "AbortError"
          ? "Request timed out — please try again."
          : "Network error — is the server running?";
        if (attempt < maxAttempts) { await new Promise((r) => setTimeout(r, 350)); continue; }
        return { ok: false, status: 0, data: { error: lastErr } };
      }
      clearTimeout(timer);
      if (attempt < maxAttempts && (res.status === 502 || res.status === 503 || res.status === 504)) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      let data = {};
      try { data = await res.json(); } catch (e) { data = { error: "Unexpected server response (" + res.status + ")" }; }
      return { ok: res.ok, status: res.status, data };
    }
    return { ok: false, status: 0, data: { error: lastErr || "Request failed." } };
  }
  // ---- minimal, safe markdown (escape first, then add known tags) -------------------------------
  function md(src) {
    const lines = esc(src || "").split(/\r?\n/);
    let html = "", list = null;
    const inline = (t) => t.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, "$1<em>$2</em>").replace(/`(.+?)`/g, "<code>$1</code>");
    const close = () => { if (list) { html += "</" + list + ">"; list = null; } };
    for (const raw of lines) {
      const l = raw.trim(); let m;
      if (!l) { close(); continue; }
      if ((m = l.match(/^#{1,4}\s+(.*)$/))) { close(); html += "<h4>" + inline(m[1]) + "</h4>"; }
      else if ((m = l.match(/^[-*•]\s+(.*)$/))) { if (list !== "ul") { close(); html += "<ul>"; list = "ul"; } html += "<li>" + inline(m[1]) + "</li>"; }
      else if ((m = l.match(/^\d+[.)]\s+(.*)$/))) { if (list !== "ol") { close(); html += "<ol>"; list = "ol"; } html += "<li>" + inline(m[1]) + "</li>"; }
      else { close(); html += "<p>" + inline(l) + "</p>"; }
    }
    close(); return html;
  }

  // ---- theme ------------------------------------------------------------------------------------
  const themeOf = () => document.documentElement.getAttribute("data-theme") || "dark";
  function palette() {
    return themeOf() === "light"
      ? { font: "#2b2a5e", grid: "rgba(67,56,202,.13)", hover: "#ffffff", line: "rgba(67,56,202,.25)", sel: "rgba(99,102,241,.12)" }
      : { font: "#d5dbff", grid: "rgba(255,255,255,.09)", hover: "#141a42", line: "rgba(255,255,255,.18)", sel: "rgba(255,255,255,.08)" };
  }
  function themed(layout) {
    const P = palette(); const L = JSON.parse(JSON.stringify(layout || {}));
    L.font = Object.assign({}, L.font, { color: P.font, family: getComputedStyle(document.body).fontFamily });
    L.hoverlabel = { bgcolor: P.hover, bordercolor: P.line, font: { color: P.font } };
    L.autosize = true; delete L.width;
    L.paper_bgcolor = "rgba(0,0,0,0)"; L.plot_bgcolor = "rgba(0,0,0,0)";
    Object.keys(L).forEach((k) => {
      if (/^(x|y)axis\d*$/.test(k)) {
        const a = L[k] = L[k] || {};
        a.gridcolor = P.grid; a.zerolinecolor = P.line; a.linecolor = P.line; a.automargin = true;
        if (a.rangeselector) a.rangeselector = Object.assign({}, a.rangeselector, { bgcolor: P.sel, activecolor: "#8b5cf6", font: { color: P.font } });
        if (a.rangeslider) a.rangeslider = Object.assign({}, a.rangeslider, { bgcolor: P.sel, bordercolor: P.line });
      }
      if (k === "polar") { const p = L.polar = L.polar || {}; p.bgcolor = "rgba(0,0,0,0)"; p.radialaxis = Object.assign({}, p.radialaxis, { gridcolor: P.grid, linecolor: P.line }); p.angularaxis = Object.assign({}, p.angularaxis, { gridcolor: P.grid, linecolor: P.line }); }
      if (k === "scene") { const s = L.scene = L.scene || {}; s.bgcolor = "rgba(0,0,0,0)"; ["xaxis", "yaxis", "zaxis"].forEach((ax) => { s[ax] = Object.assign({}, s[ax], { gridcolor: P.grid, zerolinecolor: P.line, backgroundcolor: "rgba(0,0,0,0)", color: P.font }); }); }
    });
    return L;
  }
  const PLOT_CFG = { responsive: true, displaylogo: false, modeBarButtonsToRemove: ["lasso2d", "select2d"], toImageButtonOptions: { format: "png", scale: 2 } };
  const hasWebGL = (() => {
    try {
      const c = document.createElement("canvas");
      return !!(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl")));
    } catch (e) { return false; }
  })();
  function safeTraces(data) {
    if (hasWebGL || !Array.isArray(data)) return data;
    return data.map((tr) => (tr && tr.type === "scattergl" ? Object.assign({}, tr, { type: "scatter" }) : tr));
  }

  // ---- filters ------------------------------------------------------------------------------------
  const Filters = {
    s: { start: "", end: "", country: "" },
    load() { try { Object.assign(this.s, JSON.parse(store.get("nova.filters") || "{}")); } catch (e) { /* ignore */ } },
    save() { store.set("nova.filters", JSON.stringify(this.s)); },
    qs() { const p = new URLSearchParams(); Object.entries(this.s).forEach(([k, v]) => { if (v) p.set(k, v); }); return p; },
  };
  const dmax = document.body.dataset.dateMax, dmin = document.body.dataset.dateMin;
  function isoShift(iso, days) { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
  function initFilters() {
    Filters.load();
    const fs = $("#f-start"), fe = $("#f-end"), fc = $("#f-country");
    if (!fs) return;
    // drop stale values outside the dataset range
    if (Filters.s.start && (Filters.s.start < dmin || Filters.s.start > dmax)) Filters.s.start = "";
    if (Filters.s.end && (Filters.s.end < dmin || Filters.s.end > dmax)) Filters.s.end = "";
    fs.value = Filters.s.start; fe.value = Filters.s.end; if (fc) fc.value = Filters.s.country;
    if (fc && fc.value !== Filters.s.country) { Filters.s.country = ""; }
    let t;
    const changed = () => {
      Filters.s.start = fs.value; Filters.s.end = fe.value; if (fc) Filters.s.country = fc.value;
      if (Filters.s.start && Filters.s.end && Filters.s.start > Filters.s.end) { toast("'From' must be before 'To'", "err"); return; }
      Filters.save(); clearTimeout(t); t = setTimeout(refreshAll, 250);
    };
    [fs, fe, fc].forEach((el) => el && el.addEventListener("change", changed));
    const q4 = $('[data-range="q4"]'); if (q4 && dmax) q4.textContent = "Q4 " + dmax.slice(0, 4);
    $$("[data-range]").forEach((b) => b.addEventListener("click", () => {
      const r = b.dataset.range;
      if (r === "all") { fs.value = ""; fe.value = ""; }
      else if (r === "q4") { fs.value = dmax.slice(0, 4) + "-10-01"; fe.value = dmax; }
      else { fe.value = dmax; fs.value = isoShift(dmax, -parseInt(r, 10)); }
      changed();
    }));
  }

  // ---- charts ---------------------------------------------------------------------------------------
  function chartUrl(card) {
    const base = document.body.dataset.apiChart.replace("NAME", card.dataset.chart);
    const p = card.dataset.filtered === "false" ? new URLSearchParams() : Filters.qs();
    try { const st = JSON.parse(card.dataset.params || "{}"); Object.entries(st).forEach(([k, v]) => p.set(k, v)); } catch (e) { /* ignore */ }
    $$("[data-param]", card).forEach((el) => {
      let v = el.classList.contains("seg") ? ($(".on", el) || {}).dataset?.value : el.value;
      if (el.type === "checkbox") v = el.checked ? "1" : "";
      if (v !== undefined && v !== "") p.set(el.dataset.param, v);
    });
    Object.entries(card._extra || {}).forEach(([k, v]) => { if (v) p.set(k, v); });
    return base + "?" + p.toString();
  }
  async function loadChart(card) {
    const holder = $(".plot", card); if (!holder) return;
    let pl = $(".pl", holder);
    if (!pl) { pl = document.createElement("div"); pl.className = "pl"; holder.appendChild(pl); }
    const sk = $(".skeleton", holder); if (sk) sk.style.display = "block";
    const url = chartUrl(card); card._url = url;
    try {
      let res = null;
      for (let attempt = 1; attempt <= 2; attempt++) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 20000);
        try {
          res = await fetch(url, { credentials: "same-origin", signal: ctrl.signal });
        } finally {
          clearTimeout(timer);
        }
        if (res.ok || attempt === 2 || (res.status !== 502 && res.status !== 503 && res.status !== 504)) break;
        await new Promise((r) => setTimeout(r, 300));
      }
      if (url !== card._url) return;             // a newer request superseded this one
      if (!res.ok) throw new Error("HTTP " + res.status);
      const fig = await res.json();
      pl._fig = fig;
      await Plotly.react(pl, safeTraces(fig.data), themed(fig.layout), PLOT_CFG);
      if (sk) sk.style.display = "none";
    } catch (e) {
      if (sk) sk.style.display = "none";
      const msg = e && e.name === "AbortError" ? "Timed out" : e.message;
      pl.innerHTML = '<p class="notice bad" style="margin:14px">Could not load this chart (' + esc(msg) + ').</p>';
    }
  }
  const observer = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { observer.unobserve(en.target); loadChart(en.target); } });
  }, { rootMargin: "300px" }) : null;
  function initCharts() {
    $$(".chart-card[data-chart]").forEach((card) => {
      $$("select[data-param], input[data-param]", card).forEach((el) => el.addEventListener("change", () => loadChart(card)));
      $$(".seg[data-param]", card).forEach((seg) => seg.addEventListener("click", (e) => {
        const b = e.target.closest("button"); if (!b) return;
        $$("button", seg).forEach((x) => x.classList.remove("on")); b.classList.add("on"); loadChart(card);
      }));
      const ex = $(".js-expand", card);
      if (ex) ex.addEventListener("click", () => toggleFull(card));
      if (observer) observer.observe(card); else loadChart(card);
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") $$(".chart-card.full").forEach((c) => toggleFull(c)); });
  }
  function toggleFull(card) {
    card.classList.toggle("full");
    const pl = $(".pl", card); if (pl && window.Plotly) setTimeout(() => Plotly.Plots.resize(pl), 60);
  }
  function refreshAll() {
    $$(".chart-card[data-chart]").forEach((c) => { if ($(".pl", c)) loadChart(c); });
    loadKpis(); loadInsights();
  }
  function rethemeCharts() {
    $$(".pl, #fc-live, #cust-live, #prod-live, #anom-live, #rt-live-chart, #rt-batch-chart").forEach((pl) => {
      if (pl._fig) Plotly.react(pl, safeTraces(pl._fig.data), themed(pl._fig.layout), PLOT_CFG);
    });
  }

  // ---- KPI cards --------------------------------------------------------------------------------------
  function countUp(el, to, fmt) {
    if (reduced) { el.textContent = fmt(to); return; }
    const t0 = performance.now(), D = 800;
    (function step(t) { const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(to * e); if (k < 1) requestAnimationFrame(step); })(t0);
  }
  function spark(vals, idx) {
    if (!vals || vals.length < 2) return "";
    const w = 100, h = 30, mn = Math.min(...vals), mx = Math.max(...vals), r = mx - mn || 1;
    const pts = vals.map((v, i) => [(i / (vals.length - 1)) * w, h - 3 - ((v - mn) / r) * (h - 6)]);
    const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
    const gid = "spg-" + idx;
    return '<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none"><defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#22d3ee" stop-opacity="0"/></linearGradient></defs><path class="area" fill="url(#' + gid + ')" d="' + d + ' L100 30 L0 30 Z"/><path class="line" d="' + d + '" vector-effect="non-scaling-stroke"/></svg>';
  }
  async function loadKpis() {
    const grid = $("#kpi-grid"); if (!grid) return;
    const r = await api("/api/kpis/?" + Filters.qs().toString());
    if (!r.ok || r.data.empty) { grid.innerHTML = ""; return; }
    const d = r.data, c = d.current, dl = d.deltas || {};
    const defs = [
      { k: "revenue", label: "Revenue", v: c.revenue, f: (x) => gbp(x), trend: "revenue" },
      { k: "orders", label: "Orders", v: c.orders, f: (x) => nf0.format(x), trend: "orders" },
      { k: "customers", label: "Customers", v: c.customers, f: (x) => nf0.format(x) },
      { k: "quantity", label: "Units sold", v: c.quantity, f: (x) => nf0.format(x), trend: "quantity" },
      { k: "aov", label: "Avg order value", v: c.aov, f: (x) => gbp(x, 2), trend: "aov" },
    ];
    const sel = (grid.dataset.sel || "revenue");
    grid.innerHTML = "";
    defs.forEach((k, idx) => {
      const b = document.createElement("button");
      b.className = "kpi glass" + (k.trend === sel ? " sel" : ""); b.type = "button"; b.dataset.k = k.k;
      const dv = dl[k.k]; const cls = dv == null ? "flat" : dv >= 0 ? "up" : "down";
      const arrow = dv == null ? "" : dv >= 0 ? "▲ " : "▼ ";
      b.innerHTML = '<div class="lbl"><span>' + k.label + '</span></div><div class="val">0</div><div class="delta ' + cls + '">' +
        (dv == null ? '<span class="sub">no earlier period</span>' : arrow + nf2.format(Math.abs(dv)) + '% vs previous') + "</div>" +
        spark((d.spark || {})[k.k === "customers" ? "customers" : k.k], idx);
      grid.appendChild(b); countUp($(".val", b), k.v, k.f);
      if (k.trend) b.addEventListener("click", () => {
        grid.dataset.sel = k.trend; $$(".kpi", grid).forEach((x) => x.classList.toggle("sel", x === b));
        const card = $('.chart-card[data-chart="sales_trend"]');
        if (card) { card._extra = Object.assign(card._extra || {}, { metric: k.trend }); loadChart(card); }
      });
    });
    const extra = [];
    if (d.forecast) extra.push({ label: "Next " + d.forecast.days + " trading days (" + d.forecast.model + ")", v: d.forecast.total, f: (x) => gbp(x), sub: d.forecast.change_pct == null ? "" : (d.forecast.change_pct >= 0 ? "▲ " : "▼ ") + nf0.format(Math.abs(d.forecast.change_pct)) + "% vs last " + d.forecast.days + " days", cls: d.forecast.change_pct >= 0 ? "up" : "down" });
    if (d.return_rate_pct != null) extra.push({ label: "Return rate", v: d.return_rate_pct, f: (x) => nf2.format(x) + "%", sub: "of gross sales value", cls: "flat" });
    extra.push({ label: "Anomalous days", v: d.anomalies, f: (x) => nf0.format(x), sub: "Isolation Forest + robust z", cls: "flat" });
    extra.forEach((k) => {
      const b = document.createElement("div"); b.className = "kpi glass";
      b.innerHTML = '<div class="lbl"><span>' + esc(k.label) + '</span></div><div class="val">0</div><div class="delta ' + k.cls + '">' + esc(k.sub || "") + "</div>";
      grid.appendChild(b); countUp($(".val", b), k.v, k.f);
    });
  }

  // ---- insights ----------------------------------------------------------------------------------------
  function renderInsights(box, list) {
    box.innerHTML = "";
    list.forEach((i, n) => {
      const el = document.createElement("div"); el.className = "insight " + (i.level || ""); el.style.animationDelay = n * 40 + "ms";
      el.innerHTML = "<b>" + esc(i.title) + "</b><span>" + esc(i.text) + "</span>"; box.appendChild(el);
    });
  }
  async function loadInsights() {
    const box = $("#insights"); if (!box) return;
    const r = await api("/api/insights/?" + Filters.qs().toString());
    if (r.ok) renderInsights(box, r.data.rule_based || []);
  }
  function initAiButtons() {
    $$("[data-ai-kind]").forEach((btn) => btn.addEventListener("click", async () => {
      const target = $(btn.dataset.target); if (!target) return;
      btn.disabled = true; const old = btn.textContent; btn.textContent = "Asking Gemini…";
      target.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
      const p = Filters.qs(); p.set("kind", btn.dataset.aiKind); if (btn.dataset.refresh) p.set("refresh", "1");
      const r = await api("/api/insights/?" + p.toString());
      if (r.data.ai) target.innerHTML = '<div class="md">' + md(r.data.ai) + '</div><p class="faint small">Generated by Google Gemini' + (r.data.model ? " (" + esc(r.data.model) + ")" : "") + (r.data.cached ? " · cached" : "") + " from this dataset's aggregates.</p>";
      else target.innerHTML = '<p class="notice">' + esc(r.data.ai_error || r.data.error || "No response") + "</p>";
      btn.disabled = false; btn.textContent = old;
    }));
  }

  // ---- forecasting page --------------------------------------------------------------------------------
  function drawLiveForecast(res) {
    const el = $("#fc-live"); if (!el) return;
    const hDates = res.history_dates && res.history_dates.length ? res.history_dates : [res.last_actual.date];
    const hVals = res.history_values && res.history_values.length ? res.history_values : [res.last_actual.revenue];
    const x = [hDates[hDates.length - 1]].concat(res.dates);
    const data = [
      { x: hDates, y: hVals, mode: "lines+markers", name: res.custom_input ? "Your input data" : "Recent actuals", line: { color: "#94a0c8", width: 2 }, marker: { size: 4 }, type: "scatter", hovertemplate: "%{x}<br>£%{y:,.0f}<extra></extra>" },
      { x: res.dates.concat(res.dates.slice().reverse()), y: res.high.concat(res.low.slice().reverse()), fill: "toself", fillcolor: "rgba(251,191,36,.15)", line: { width: 0 }, hoverinfo: "skip", name: "≈80% band", type: "scatter" },
      { x: x, y: [hVals[hVals.length - 1]].concat(res.values), mode: "lines+markers", name: res.model + " forecast", line: { color: "#22d3ee", width: 3 }, marker: { size: 6 }, type: "scatter", hovertemplate: "%{x}<br>£%{y:,.0f}<extra></extra>" },
    ];
    const layout = themed({ height: 350, margin: { l: 64, r: 20, t: 24, b: 40 }, hovermode: "x unified", showlegend: true, legend: { orientation: "h", y: 1.15 }, yaxis: { title: "Revenue (£)", tickformat: "," }, xaxis: {} });
    el._fig = { data, layout: layout }; Plotly.react(el, safeTraces(data), layout, PLOT_CFG);
  }

  function drawLiveCustomer(res) {
    const card = $("#cust-live-card"), el = $("#cust-live");
    if (!card || !el) return;
    card.style.display = "";
    const f = res.features || {};
    const labels = ["Last 30d", "Last 90d", "Predicted 90d", "Dataset avg 90d"];
    const vals = [f.spend_30d || 0, f.spend_90d || 0, res.prediction || 0, res.dataset_avg_90d || 0];
    const cols = ["#94a0c8", "#a78bfa", "#22d3ee", "#64748b"];
    const drivers = (res.drivers || []).slice().reverse();
    const data = [
      { x: labels, y: vals, type: "bar", marker: { color: cols }, text: vals.map((v) => gbp(v)), textposition: "outside", name: "Spend (£)", xaxis: "x", yaxis: "y", hovertemplate: "%{x}: £%{y:,.0f}<extra></extra>" },
    ];
    if (drivers.length) {
      data.push({
        x: drivers.map((d) => d.effect), y: drivers.map((d) => d.feature.replace(/_/g, " ")),
        type: "bar", orientation: "h", name: "Drivers (£)",
        marker: { color: drivers.map((d) => d.effect >= 0 ? "#34d399" : "#f87171") },
        xaxis: "x2", yaxis: "y2", hovertemplate: "%{y}: %{x:+,.0f} £<extra></extra>",
      });
    }
    const layout = themed({
      height: 340, showlegend: false, margin: { l: 60, r: 24, t: 36, b: 44 },
      grid: drivers.length ? { rows: 1, columns: 2, pattern: "independent" } : undefined,
      xaxis: { domain: drivers.length ? [0, 0.44] : [0, 1] },
      yaxis: { title: "Spend (£)", tickformat: ",", rangemode: "tozero" },
      xaxis2: drivers.length ? { domain: [0.58, 1], title: "Impact on prediction (£)" } : undefined,
      yaxis2: drivers.length ? { automargin: true } : undefined,
      annotations: [
        { text: "Spend comparison", x: drivers.length ? 0.22 : 0.5, y: 1.09, xref: "paper", yref: "paper", showarrow: false, font: { size: 13 } },
      ].concat(drivers.length ? [{ text: "Top feature impacts", x: 0.79, y: 1.09, xref: "paper", yref: "paper", showarrow: false, font: { size: 13 } }] : []),
    });
    el._fig = { data, layout }; Plotly.react(el, safeTraces(data), layout, PLOT_CFG);
  }

  function drawLiveProduct(res) {
    const card = $("#prod-live-card"), el = $("#prod-live");
    if (!card || !el) return;
    card.style.display = "";
    const ranks = res.curve_ranks || [1, res.estimated_rank];
    const revs = res.curve_revs || [res.revenue, res.revenue];
    const data = [
      { x: ranks, y: revs, mode: "lines", name: "Catalog revenue curve", line: { color: "#8b5cf6", width: 2.5 }, type: "scatter", xaxis: "x", yaxis: "y", hovertemplate: "Rank #%{x}<br>£%{y:,.0f}<extra></extra>" },
      { x: [res.estimated_rank], y: [res.revenue], mode: "markers", name: "Your product (Class " + res.abc_class + ")", marker: { size: 14, color: "#22d3ee", symbol: "star", line: { width: 1.5, color: "#ffffff" } }, type: "scatter", xaxis: "x", yaxis: "y", hovertemplate: "Rank #%{x}<br>Revenue £%{y:,.0f}<extra></extra>" },
      { x: ["Previous 90d", "Last 90d"], y: [res.rev_prev_90d || 0, res.rev_last_90d || 0], type: "bar", name: "90d momentum", marker: { color: ["#94a0c8", res.growth_pct >= 0 ? "#34d399" : "#f87171"] }, text: [gbp(res.rev_prev_90d || 0), gbp(res.rev_last_90d || 0)], textposition: "outside", xaxis: "x2", yaxis: "y2", hovertemplate: "%{x}: £%{y:,.0f}<extra></extra>" },
    ];
    const layout = themed({
      height: 340, showlegend: true, legend: { orientation: "h", y: 1.15 }, margin: { l: 64, r: 24, t: 36, b: 46 },
      xaxis: { domain: [0, 0.58], title: "Product rank", type: "log" },
      yaxis: { title: "Revenue (£, log)", type: "log", anchor: "x" },
      xaxis2: { domain: [0.68, 1], anchor: "y2" },
      yaxis2: { title: "90d revenue (£)", tickformat: ",", anchor: "x2", rangemode: "tozero" },
      shapes: [
        { type: "line", xref: "x", yref: "y", x0: 1, x1: res.total_products || 1000, y0: res.a_threshold, y1: res.a_threshold, line: { color: "#34d399", dash: "dot", width: 1.5 } },
        { type: "line", xref: "x", yref: "y", x0: 1, x1: res.total_products || 1000, y0: res.b_threshold, y1: res.b_threshold, line: { color: "#fbbf24", dash: "dot", width: 1.5 } },
      ],
    });
    el._fig = { data, layout }; Plotly.react(el, safeTraces(data), layout, PLOT_CFG);
  }

  function drawLiveAnomaly(res) {
    const card = $("#anom-live-card"), el = $("#anom-live");
    if (!card || !el) return;
    card.style.display = "";
    const ptColor = res.is_anomaly ? "#f87171" : "#34d399";
    const ptLabel = res.is_anomaly ? "Your input (Anomaly)" : "Your input (Normal)";
    let data, layout;
    if (res.mode === "invoice") {
      data = [
        { x: res.sample_qty || [], y: res.sample_rev || [], mode: "markers", name: "Dataset invoices", marker: { size: 6, color: "#8b5cf6", opacity: 0.45 }, type: "scatter", hovertemplate: "Units %{x:,}<br>£%{y:,.0f}<extra></extra>" },
        { x: [res.quantity], y: [res.revenue], mode: "markers", name: ptLabel, marker: { size: 15, color: ptColor, symbol: "star", line: { width: 1.5, color: "#ffffff" } }, type: "scatter", hovertemplate: "Units %{x:,}<br>£%{y:,.0f}<extra></extra>" },
      ];
      layout = themed({ height: 340, margin: { l: 64, r: 20, t: 28, b: 46 }, hovermode: "closest", showlegend: true, legend: { orientation: "h", y: 1.14 }, xaxis: { title: "Units (log)", type: "log" }, yaxis: { title: "Invoice value (£, log)", type: "log" } });
    } else {
      const ds = res.recent_dates || [];
      const rs = res.recent_revenues || [];
      const td = res.test_date || "Entered";
      data = [
        { x: ds, y: rs, mode: "lines+markers", name: "Recent trading days", line: { color: "#22d3ee", width: 2 }, marker: { size: 5 }, type: "scatter", hovertemplate: "%{x}<br>£%{y:,.0f}<extra></extra>" },
        { x: ds.concat([td]), y: ds.concat([td]).map(() => res.expected_revenue), mode: "lines", name: "Expected weekday baseline", line: { color: "#94a0c8", dash: "dot", width: 1.8 }, type: "scatter", hovertemplate: "Expected: £%{y:,.0f}<extra></extra>" },
        { x: [td], y: [res.revenue], mode: "markers", name: ptLabel, marker: { size: 14, color: ptColor, symbol: "diamond", line: { width: 1.5, color: "#ffffff" } }, type: "scatter", hovertemplate: "Entered: £%{y:,.0f}<extra></extra>" },
      ];
      layout = themed({ height: 340, margin: { l: 64, r: 20, t: 28, b: 46 }, hovermode: "x unified", showlegend: true, legend: { orientation: "h", y: 1.14 }, yaxis: { title: "Revenue (£)", tickformat: "," }, xaxis: {} });
    }
    el._fig = { data, layout }; Plotly.react(el, safeTraces(data), layout, PLOT_CFG);
  }
  function renderDrivers(box, drivers, labelKey) {
    if (!drivers || !drivers.length) { box.innerHTML = '<p class="faint small">Local explanation is not available for this model.</p>'; return; }
    const mx = Math.max(...drivers.map((d) => Math.abs(d.effect))) || 1;
    box.innerHTML = drivers.map((d) => '<div class="driver"><span style="flex:0 0 46%">' + esc(d.label || d.feature.replace(/_/g, " ")) + (labelKey && d.value != null ? ' <span class="faint">(' + nf2.format(d.value) + ")</span>" : "") + '</span><span class="bar ' + (d.effect >= 0 ? "pos" : "neg") + '" style="width:' + Math.max(3, Math.abs(d.effect) / mx * 38) + '%"></span><span>' + (d.effect >= 0 ? "+" : "−") + gbp(Math.abs(d.effect)) + "</span></div>").join("");
  }
  async function explain(recordId, outBox, btn) {
    btn.disabled = true; const old = btn.textContent; btn.textContent = "Explaining…";
    outBox.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
    const r = await api("/api/explain/" + recordId + "/", { method: "POST" });
    let h = '<p><b>Data-driven summary.</b> ' + esc(r.data.rule_based || "") + "</p>";
    if (r.data.ai) h += '<div class="ai-box md"><b>Gemini explanation</b>' + md(r.data.ai) + "</div>";
    else if (r.data.ai_error) h += '<p class="notice">' + esc(r.data.ai_error) + "</p>";
    outBox.innerHTML = h; btn.disabled = false; btn.textContent = old;
  }
  function initForecastForm() {
    const form = $("#predict-form"); if (!form) return;
    const days = $("#pf-days"), out = $("#pf-days-out"), mode = $$("input[name=pf-mode]", form);
    const sync = () => {
      const m = mode.find((x) => x.checked).value;
      $("#pf-days-wrap").style.display = m === "date" ? "none" : "";
      $("#pf-date-wrap").style.display = m === "date" ? "" : "none";
      $("#pf-custom-wrap").style.display = m === "custom" ? "" : "none";
    };
    days.addEventListener("input", () => { out.textContent = days.value; });
    mode.forEach((m) => m.addEventListener("change", sync)); sync();
    const runForecast = async () => {
      const btn = $("button[type=submit]", form);
      const m = mode.find((x) => x.checked).value;
      const body = { model: $("#pf-model").value };
      if (m === "date") {
        const dt = $("#pf-date").value;
        if (!dt) { toast("Please select a target date", "err"); return; }
        body.date = dt;
      } else {
        body.days = parseInt(days.value, 10);
      }
      if (m === "custom") {
        const cv = ($("#pf-custom").value || "").trim();
        if (!cv) { toast("Enter at least 14 daily revenue values", "err"); return; }
        body.custom_values = cv;
        const ld = ($("#pf-last-date") || {}).value;
        if (ld) body.last_date = ld;
      }
      btn.disabled = true;
      const r = await api("/api/predict/forecast/", { json: body }); btn.disabled = false;
      const box = $("#pf-result");
      if (!r.ok) { box.innerHTML = '<p class="notice bad">' + esc(r.data.error || "Prediction failed") + "</p>"; return; }
      const d = r.data;
      const metricsNote = d.test_mae != null ? " · " + esc(d.model) + " test MAE " + gbp(d.test_mae) + ", R² " + nf2.format(d.test_r2) : "";
      box.innerHTML = '<div class="stat-row"><div class="stat"><b>' + gbp(d.target_value) + "</b><span>Forecast for " + esc(d.target_date) + '</span></div><div class="stat"><b>' + gbp(d.total) + "</b><span>Total, next " + d.values.length + ' trading days</span></div><div class="stat"><b>' + gbp(d.low[d.low.length - 1]) + " – " + gbp(d.high[d.high.length - 1]) + "</b><span>≈80% band (last day)</span></div></div>" +
        '<p class="faint small">Last actual ' + gbp(d.last_actual.revenue) + " on " + esc(d.last_actual.date) + "; 12-day avg " + gbp(d.recent_avg_12d) + metricsNote + ".</p>" +
        '<h3>Drivers</h3><div id="pf-drivers"></div><button class="btn ghost sm" id="pf-explain" type="button">Explain with AI</button><div id="pf-expl" class="small" style="margin-top:10px"></div>';
      renderDrivers($("#pf-drivers"), d.drivers.map((x) => Object.assign({}, x, { value: null })));
      $("#pf-explain").addEventListener("click", (ev) => explain(d.record_id, $("#pf-expl"), ev.target));
      $("#fc-live-card").style.display = ""; drawLiveForecast(d);
      toast("Prediction saved to history", "ok");
    };
    form.addEventListener("submit", (e) => { e.preventDefault(); runForecast(); });
    const rndBtn = $("#pf-random");
    if (rndBtn) rndBtn.addEventListener("click", () => {
      const sel = $("#pf-model");
      if (sel && sel.options.length) sel.selectedIndex = Math.floor(Math.random() * sel.options.length);
      const m = mode.find((x) => x.checked).value;
      if (m === "date") {
        const dtInput = $("#pf-date");
        const baseStr = (dtInput && dtInput.value) ? dtInput.value : new Date().toISOString().slice(0, 10);
        let dt = new Date(baseStr + "T00:00:00Z");
        let steps = 1 + Math.floor(Math.random() * 14);
        while (steps > 0) {
          dt.setUTCDate(dt.getUTCDate() + 1);
          if (dt.getUTCDay() !== 6) steps -= 1;
        }
        $("#pf-date").value = dt.toISOString().slice(0, 10);
      } else {
        const dVal = 3 + Math.floor(Math.random() * (parseInt(days.max || "30", 10) - 2));
        days.value = String(dVal); out.textContent = String(dVal);
      }
      if (m === "custom") {
        let base = 16000 + Math.random() * 26000;
        const vals = [];
        for (let i = 0; i < 24; i++) {
          base = Math.max(4000, base * (0.85 + Math.random() * 0.3));
          vals.push(Math.round(base));
        }
        $("#pf-custom").value = vals.join(", ");
      }
      runForecast();
    });
  }

  function initDashboardRandom() {
    const btn = $("#dash-random-fc"), out = $("#dash-fc-out");
    if (!btn || !out) return;
    btn.addEventListener("click", async () => {
      btn.disabled = true; const old = btn.textContent; btn.textContent = "Predicting…";
      const days = 5 + Math.floor(Math.random() * 21);
      const r = await api("/api/predict/forecast/", { json: { days } });
      btn.disabled = false; btn.textContent = old;
      if (!r.ok) { toast(r.data.error || "Prediction failed", "err"); return; }
      const d = r.data;
      out.style.display = "block";
      out.innerHTML = '<div class="notice info"><b>Random forecast (' + esc(d.model) + ', ' + d.values.length + ' trading days):</b> ' +
        gbp(d.total) + ' total · ' + gbp(d.target_value) + ' on ' + esc(d.target_date) + '</div>';
      const pl = $('.chart-card[data-chart="revenue_forecast"] .pl');
      if (pl && window.Plotly) {
        const hDates = d.history_dates || [d.last_actual.date], hVals = d.history_values || [d.last_actual.revenue];
        const x = [hDates[hDates.length - 1]].concat(d.dates);
        const traces = [
          { x: hDates, y: hVals, mode: "lines", name: "Actual (history)", line: { color: "#e2e8f0", width: 2.5 }, type: "scatter" },
          { x: d.dates.concat(d.dates.slice().reverse()), y: d.high.concat(d.low.slice().reverse()), fill: "toself", fillcolor: "rgba(251,191,36,.15)", line: { width: 0 }, hoverinfo: "skip", name: "≈80% band", type: "scatter" },
          { x: x, y: [hVals[hVals.length - 1]].concat(d.values), mode: "lines+markers", name: d.model + " (" + d.values.length + "d random)", line: { color: "#22d3ee", width: 3 }, marker: { size: 5 }, type: "scatter" },
        ];
        const ly = themed({ height: 440, margin: { l: 60, r: 20, t: 36, b: 44 }, hovermode: "x unified", showlegend: true, legend: { orientation: "h", y: 1.06 }, yaxis: { title: "Daily revenue (£)", tickformat: "," }, xaxis: {} });
        pl._fig = { data: traces, layout: ly }; Plotly.react(pl, safeTraces(traces), ly, PLOT_CFG);
      }
      toast("Random forecast generated", "ok");
    });
  }

  // ---- customers page -----------------------------------------------------------------------------------
  function initCustomerForm() {
    const form = $("#cust-form"); if (!form) return;
    const tabs = $$("[data-ctab]"), panes = { lookup: $("#ctab-lookup"), whatif: $("#ctab-whatif") };
    tabs.forEach((t) => t.addEventListener("click", () => { tabs.forEach((x) => x.classList.toggle("on", x === t)); Object.entries(panes).forEach(([k, p]) => (p.style.display = k === t.dataset.ctab ? "" : "none")); form.dataset.mode = t.dataset.ctab; }));
    const runCustomer = async () => {
      const btn = $("button[type=submit]", form);
      const body = { model: $("#cf-model").value };
      if (form.dataset.mode === "whatif") { body.features = {}; $$("[data-feat]", form).forEach((i) => (body.features[i.dataset.feat] = parseFloat(i.value || "0"))); }
      else {
        const cid = ($("#cf-id").value || "").trim();
        if (!cid) { toast("Please enter a Customer ID", "err"); return; }
        body.customer_id = cid;
      }
      btn.disabled = true;
      const r = await api("/api/predict/customer/", { json: body }); btn.disabled = false;
      const box = $("#cf-result");
      if (!r.ok) { box.innerHTML = '<p class="notice bad">' + esc(r.data.error || "Prediction failed") + "</p>"; return; }
      const d = r.data;
      let h = '<div class="stat-row"><div class="stat"><b>' + gbp(d.prediction) + "</b><span>Predicted spend, next 90 days</span></div>";
      if (d.profile) h += '<div class="stat"><b>' + esc(d.profile.segment) + "</b><span>Segment · " + esc(d.profile.country) + "</span></div>";
      h += '</div><p class="faint small">' + esc(d.model) + " test MAE " + gbp(d.model_test_mae) + ", R² " + nf2.format(d.model_test_r2) + ".</p>";
      h += '<h3>Drivers</h3><div id="cf-drivers"></div><button class="btn ghost sm" id="cf-explain" type="button">Explain with AI</button><div id="cf-expl" class="small" style="margin-top:10px"></div>';
      box.innerHTML = h; renderDrivers($("#cf-drivers"), d.drivers, true);
      if (d.profile) { $$("[data-feat]", form).forEach((i) => { if (d.features[i.dataset.feat] != null) i.value = d.features[i.dataset.feat]; }); }
      $("#cf-explain").addEventListener("click", (ev) => explain(d.record_id, $("#cf-expl"), ev.target));
      drawLiveCustomer(d);
      toast("Prediction saved to history", "ok");
    };
    form.addEventListener("submit", (e) => { e.preventDefault(); runCustomer(); });
    const rndBtn = $("#cf-random");
    if (rndBtn) rndBtn.addEventListener("click", async () => {
      const sel = $("#cf-model");
      if (sel && sel.options.length) sel.selectedIndex = Math.floor(Math.random() * sel.options.length);
      if (form.dataset.mode === "whatif") {
        const freq = 1 + Math.floor(Math.random() * 24);
        const aov = Math.round(60 + Math.random() * 520);
        const monetary = freq * aov;
        const recency = 1 + Math.floor(Math.random() * 180);
        const tenure = recency + Math.floor(Math.random() * 240);
        const orders90 = Math.min(freq, Math.floor(Math.random() * 8));
        const spend90 = Math.min(monetary, orders90 * aov);
        const spend30 = Math.round(spend90 * Math.random());
        const vals = {
          recency_days: recency, frequency: freq, monetary: monetary, aov: aov,
          n_products: 3 + Math.floor(Math.random() * 90), tenure_days: tenure,
          avg_gap_days: freq > 1 ? Math.round((tenure - recency) / (freq - 1)) : tenure,
          spend_30d: spend30, spend_90d: spend90, orders_90d: orders90,
          items_per_order: Math.round(10 + Math.random() * 250), is_uk: Math.random() < 0.8 ? 1 : 0,
        };
        $$("[data-feat]", form).forEach((i) => { if (vals[i.dataset.feat] != null) i.value = vals[i.dataset.feat]; });
        runCustomer();
      } else {
        const r = await api("/api/customers/random/");
        if (!r.ok || !r.data.customer_id) { toast("Could not pick random customer", "err"); return; }
        $("#cf-id").value = r.data.customer_id;
        runCustomer();
      }
    });
  }

  // ---- products page ---------------------------------------------------------------------------------------
  function initProductSearch() {
    const q = $("#prod-q"), res = $("#prod-results"); if (!q) return;
    const card = $('.chart-card[data-chart="product_trend"]'); let t;
    q.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const v = q.value.trim(); if (v.length < 2) { res.innerHTML = ""; return; }
        const r = await api("/api/products/?q=" + encodeURIComponent(v));
        res.innerHTML = ""; (r.data.results || []).forEach((p) => {
          const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost sm"; b.textContent = p.stock_code + " · " + p.description.slice(0, 34);
          b.addEventListener("click", () => { card._extra = { code: p.stock_code }; res.innerHTML = ""; q.value = p.description; loadChart(card); });
          res.appendChild(b);
        });
      }, 250);
    });
    const rnd = $("#prod-random");
    if (rnd) rnd.addEventListener("click", async () => {
      const r = await api("/api/products/?random=1");
      const item = (r.data.results || [])[0];
      if (!item) return;
      card._extra = { code: item.stock_code }; res.innerHTML = ""; q.value = item.description; loadChart(card);
    });
  }

  function initProductPredict() {
    const form = $("#prod-predict-form"); if (!form) return;
    const run = async () => {
      const btn = $("button[type=submit]", form); btn.disabled = true;
      const body = {
        revenue: parseFloat($("#pr-rev").value || "0"),
        quantity: parseInt($("#pr-qty").value || "0", 10),
        orders: parseInt($("#pr-ord").value || "1", 10),
        rev_last_90d: parseFloat($("#pr-last").value || "0"),
        rev_prev_90d: parseFloat($("#pr-prev").value || "0"),
      };
      const r = await api("/api/predict/product/", { json: body }); btn.disabled = false;
      const box = $("#pr-result");
      if (!r.ok) { box.innerHTML = '<p class="notice bad">' + esc(r.data.error || "Prediction failed") + "</p>"; return; }
      const d = r.data;
      const cls = d.abc_class === "A" ? "good" : d.abc_class === "B" ? "info" : "warn";
      const mCls = d.momentum === "Growing" ? "good" : d.momentum === "Declining" ? "warn" : "info";
      box.innerHTML = '<div class="stat-row">' +
        '<div class="stat"><b><span class="badge ' + cls + '">Class ' + esc(d.abc_class) + '</span></b><span>Predicted ABC tier</span></div>' +
        '<div class="stat"><b>#' + nf0.format(d.estimated_rank) + ' <span class="faint small">/ ' + nf0.format(d.total_products) + '</span></b><span>Estimated rank (top ' + d.top_percentile + '%)</span></div>' +
        '<div class="stat"><b><span class="badge ' + mCls + '">' + esc(d.momentum) + ' (' + (d.growth_pct >= 0 ? "+" : "") + nf0.format(d.growth_pct) + '%)</span></b><span>90-day momentum</span></div>' +
        '<div class="stat"><b>' + gbp(d.avg_order_revenue, 2) + '</b><span>Avg revenue / order</span></div>' +
        '</div><p class="faint small">Dataset Pareto cutoffs: Class A ≥ ' + gbp(d.a_threshold) + ' · Class B ≥ ' + gbp(d.b_threshold) + '.</p>';
      drawLiveProduct(d);
    };
    form.addEventListener("submit", (e) => { e.preventDefault(); run(); });
    const rnd = $("#pr-random");
    if (rnd) rnd.addEventListener("click", () => {
      const tier = Math.random();
      const rev = tier < 0.35 ? Math.round(500 + Math.random() * 2500) : (tier < 0.7 ? Math.round(3000 + Math.random() * 12000) : Math.round(15000 + Math.random() * 65000));
      const price = 1.5 + Math.random() * 18;
      const qty = Math.max(10, Math.round(rev / price));
      const ord = Math.max(2, Math.round(qty / (8 + Math.random() * 25)));
      const prev = Math.max(100, Math.round(rev * (0.2 + Math.random() * 0.35)));
      const last = Math.max(50, Math.round(prev * (0.4 + Math.random() * 1.6)));
      $("#pr-rev").value = rev; $("#pr-qty").value = qty; $("#pr-ord").value = ord;
      $("#pr-last").value = last; $("#pr-prev").value = prev;
      run();
    });
  }

  // ---- anomalies page --------------------------------------------------------------------------------------
  function initAnomalyForm() {
    const form = $("#anom-form"); if (!form) return;
    let mode = "daily";
    const tabs = $$("[data-atab]", form), panes = { daily: $("#atab-daily"), invoice: $("#atab-invoice") };
    tabs.forEach((t) => t.addEventListener("click", () => {
      mode = t.dataset.atab;
      tabs.forEach((x) => x.classList.toggle("on", x === t));
      Object.entries(panes).forEach(([k, p]) => (p.style.display = k === mode ? "" : "none"));
    }));
    const run = async () => {
      const btn = $("button[type=submit]", form); btn.disabled = true;
      const body = mode === "invoice"
        ? { mode: "invoice", revenue: parseFloat($("#afi-rev").value || "0"), quantity: parseInt($("#afi-qty").value || "1", 10), lines: parseInt($("#afi-lines").value || "1", 10), mean_price: parseFloat($("#afi-price").value || "1") }
        : { mode: "daily", revenue: parseFloat($("#af-rev").value || "0"), orders: parseInt($("#af-ord").value || "1", 10), customers: parseInt($("#af-cust").value || "1", 10), quantity: parseInt($("#af-qty").value || "1", 10), dow: parseInt($("#af-dow").value || "0", 10) };
      const r = await api("/api/predict/anomaly/", { json: body }); btn.disabled = false;
      const box = $("#af-result");
      if (!r.ok) { box.innerHTML = '<p class="notice bad">' + esc(r.data.error || "Check failed") + "</p>"; return; }
      const d = r.data;
      const badge = d.is_anomaly ? '<span class="badge bad">Anomaly detected</span>' : '<span class="badge good">Normal</span>';
      if (d.mode === "invoice") {
        box.innerHTML = '<div class="stat-row">' +
          '<div class="stat"><b>' + badge + '</b><span>Status</span></div>' +
          '<div class="stat"><b>' + gbp(d.revenue) + '</b><span>Invoice value (' + nf2.format(d.x_median) + '× median)</span></div>' +
          '<div class="stat"><b>' + nf2.format(d.score) + '</b><span>Isolation Forest score</span></div>' +
          '</div><p class="small muted">' + esc(d.reason) + '.</p>';
      } else {
        box.innerHTML = '<div class="stat-row">' +
          '<div class="stat"><b>' + badge + '</b><span>Status (' + esc(d.direction) + ')</span></div>' +
          '<div class="stat"><b>' + gbp(d.revenue) + '</b><span>Entered vs ' + gbp(d.expected_revenue) + ' expected</span></div>' +
          '<div class="stat"><b>z = ' + nf2.format(d.robust_z) + ' · IF ' + nf2.format(d.iso_score) + '</b><span>Detector scores</span></div>' +
          '</div><p class="small muted">' + esc(d.reason) + '.</p>';
      }
      drawLiveAnomaly(d);
    };
    form.addEventListener("submit", (e) => { e.preventDefault(); run(); });
    const rnd = $("#af-random");
    if (rnd) rnd.addEventListener("click", () => {
      const spike = Math.random() < 0.4;
      if (mode === "invoice") {
        const lines = spike ? (2 + Math.floor(Math.random() * 60)) : (3 + Math.floor(Math.random() * 25));
        const qty = spike ? (600 + Math.floor(Math.random() * 4500)) : (30 + Math.floor(Math.random() * 260));
        const price = +(spike ? (4 + Math.random() * 45) : (1.2 + Math.random() * 5.5)).toFixed(2);
        $("#afi-lines").value = lines; $("#afi-qty").value = qty; $("#afi-price").value = price;
        $("#afi-rev").value = Math.round(qty * price);
      } else {
        const dow = Math.floor(Math.random() * 7);
        const rev = spike ? Math.round((Math.random() < 0.5 ? 2500 : 95000) + Math.random() * 45000) : Math.round(18000 + Math.random() * 32000);
        const ord = Math.max(5, Math.round(rev / (320 + Math.random() * 250)));
        const cust = Math.max(3, Math.round(ord * (0.75 + Math.random() * 0.2)));
        const qty = Math.max(20, Math.round(rev / (1.4 + Math.random() * 1.1)));
        $("#af-dow").value = String(dow); $("#af-rev").value = rev; $("#af-ord").value = ord; $("#af-cust").value = cust; $("#af-qty").value = qty;
      }
      run();
    });
  }

  // ---- assistant -----------------------------------------------------------------------------------------------
  function initChat() {
    const log = $("#chat-log"); if (!log) return;
    const ta = $("#chat-text"), send = $("#chat-send");
    const scroll = () => { log.scrollTop = log.scrollHeight; };
    $$(".msg.model", log).forEach((m) => { m.innerHTML = md(m.textContent); });
    scroll();
    function add(cls, html) {
      const emp = $(".chat-empty", log); if (emp) emp.remove();
      const d = document.createElement("div"); d.className = "msg " + cls; d.innerHTML = html; log.appendChild(d); scroll(); return d;
    }
    async function go(text) {
      text = (text || ta.value).trim(); if (!text) return; ta.value = "";
      add("user", esc(text)); const typing = add("model", '<span class="typing"><i></i><i></i><i></i></span>'); send.disabled = true;
      const r = await api("/api/assistant/chat/", { json: Object.assign({ message: text }, Object.fromEntries(Filters.qs())) });
      typing.remove(); send.disabled = false;
      if (r.ok) add("model", md(r.data.reply)); else add("err", esc(r.data.error || "Something went wrong."));
    }
    send.addEventListener("click", () => go());
    ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); go(); } });
    $$(".suggest button").forEach((b) => b.addEventListener("click", () => go(b.textContent)));
    const clr = $("#chat-clear"); if (clr) clr.addEventListener("click", async () => {
      await api("/api/assistant/clear/", { method: "POST" });
      log.innerHTML = '<div class="chat-empty">Select a quick prompt above or type a question below to get started.</div>';
    });
  }

  // ---- real-time page --------------------------------------------------------------------------------------
  function initRealTime() {
    const form = $("#rt-form"); if (!form) return;
    let streamTimer = null;

    function drawRtForecast(fc) {
      const el = $("#rt-live-chart"), badge = $("#rt-fc-badge");
      if (!el || !fc) return;
      if (badge) badge.textContent = fc.model + " · " + (fc.source === "live_stream" ? "Pure live stream" : fc.source === "hybrid_live" ? "Live + baseline" : "Anchored to today");
      const hDates = fc.history_dates || [], hVals = fc.history_values || [];
      const x = hDates.length ? [hDates[hDates.length - 1]].concat(fc.dates) : fc.dates;
      const startY = hVals.length ? [hVals[hVals.length - 1]].concat(fc.values) : fc.values;
      const traces = [
        { x: hDates, y: hVals, mode: "lines+markers", name: "Recent / live daily revenue", line: { color: "#94a0c8", width: 2 }, marker: { size: 4 }, type: "scatter", hovertemplate: "%{x}<br>£%{y:,.0f}<extra></extra>" },
        { x: fc.dates.concat(fc.dates.slice().reverse()), y: fc.high.concat(fc.low.slice().reverse()), fill: "toself", fillcolor: "rgba(251,191,36,.15)", line: { width: 0 }, hoverinfo: "skip", name: "≈80% band", type: "scatter" },
        { x: x, y: startY, mode: "lines+markers", name: "Live forecast (" + fc.model + ")", line: { color: "#22d3ee", width: 3 }, marker: { size: 6 }, type: "scatter", hovertemplate: "%{x}<br>£%{y:,.0f}<extra></extra>" },
      ];
      const layout = themed({ height: 350, margin: { l: 64, r: 20, t: 28, b: 42 }, hovermode: "x unified", showlegend: true, legend: { orientation: "h", y: 1.14 }, yaxis: { title: "Revenue (£)", tickformat: "," }, xaxis: {} });
      el._fig = { data: traces, layout };
      Plotly.react(el, safeTraces(traces), layout, PLOT_CFG);
    }

    function renderRtState(d) {
      const k = d.kpis || {};
      $("#rt-n").textContent = nf0.format(k.total_events || 0);
      $("#rt-rev").textContent = gbp(k.total_revenue || 0);
      $("#rt-qty").textContent = nf0.format(k.total_units || 0);
      $("#rt-anom").textContent = nf0.format(k.anomaly_count || 0);
      $("#rt-aov").textContent = "Avg order " + gbp(k.avg_order_value || 0);
      $("#rt-last").textContent = k.last_event_time ? "Last: " + k.last_event_time : "Today · " + (k.today || "");
      const fb = $("#rt-feed-badge"); if (fb) fb.textContent = nf0.format(k.total_events || 0) + " events";
      if (d.latest) {
        const l = d.latest;
        const ab = l.is_anomaly ? '<span class="badge bad">Anomaly</span>' : '<span class="badge good">Normal</span>';
        const tb = '<span class="badge ' + (l.abc_class === "A" ? "good" : l.abc_class === "B" ? "info" : "warn") + '">Class ' + esc(l.abc_class) + '</span>';
        $("#rt-latest").innerHTML = '<div class="stat-row">' +
          '<div class="stat"><b>' + gbp(l.revenue, 2) + '</b><span>' + esc(l.invoice_no) + '</span></div>' +
          '<div class="stat"><b>' + ab + '</b><span>IF score ' + nf2.format(l.anomaly_score) + '</span></div>' +
          '<div class="stat"><b>' + tb + '</b><span>Product tier</span></div>' +
          (l.predicted_customer_90d != null ? '<div class="stat"><b>' + gbp(l.predicted_customer_90d) + '</b><span>Predicted cust 90d</span></div>' : '') +
          '</div><p class="small muted">' + esc(l.anomaly_reason) + '</p>';
      }
      const tbody = $("#rt-feed");
      const evs = d.events || [];
      if (!evs.length) {
        tbody.innerHTML = '<tr><td colspan="9" class="muted">No live events yet. Submit a transaction above or click <b>Random values</b>.</td></tr>';
      } else {
        tbody.innerHTML = evs.map((e) =>
          '<tr><td class="nowrap">' + esc(e.event_time) + '</td><td class="nowrap">' + esc(e.invoice_no) + '</td><td>' + esc(e.description.slice(0, 32)) +
          '</td><td class="num">' + nf0.format(e.quantity) + '</td><td class="num">' + gbp(e.revenue, 2) + '</td><td class="nowrap">' + esc(e.country) +
          '</td><td class="nowrap"><span class="badge ' + (e.abc_class === "A" ? "good" : e.abc_class === "B" ? "info" : "warn") + '">' + esc(e.abc_class) +
          '</span></td><td class="num">' + (e.predicted_customer_90d != null ? gbp(e.predicted_customer_90d) : "-") +
          '</td><td class="nowrap"><span class="badge ' + (e.is_anomaly ? "bad" : "good") + '">' + (e.is_anomaly ? "anomaly" : "normal") + '</span></td></tr>'
        ).join("");
      }
      if (d.forecast) drawRtForecast(d.forecast);
    }

    const loadState = async () => {
      const r = await api("/api/realtime/state/");
      if (r.ok) renderRtState(r.data);
    };
    loadState();

    const submitEvent = async (body) => {
      const r = await api("/api/realtime/ingest/", { json: body });
      if (!r.ok) { toast(r.data.error || "Live scoring failed", "err"); return; }
      renderRtState(r.data);
    };

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = $("button[type=submit]", form); btn.disabled = true;
      await submitEvent({
        event_time: $("#rt-time").value,
        invoice_no: $("#rt-inv").value,
        stock_code: $("#rt-sku").value,
        quantity: parseInt($("#rt-qty-in").value || "1", 10),
        unit_price: parseFloat($("#rt-price").value || "1"),
        customer_id: ($("#rt-cid").value || "").trim(),
        country: $("#rt-country").value,
      });
      btn.disabled = false;
      toast("Live event scored", "ok");
    });

    const rndBtn = $("#rt-random-btn");
    if (rndBtn) rndBtn.addEventListener("click", async () => {
      rndBtn.disabled = true;
      const r = await api("/api/realtime/random/");
      if (r.ok) {
        const p = r.data;
        $("#rt-time").value = p.event_time;
        $("#rt-inv").value = p.invoice_no;
        $("#rt-sku").value = p.stock_code;
        $("#rt-qty-in").value = p.quantity;
        $("#rt-price").value = p.unit_price;
        $("#rt-cid").value = p.customer_id || "";
        $("#rt-country").value = p.country;
        await submitEvent(p);
        toast("Random live event scored", "ok");
      }
      rndBtn.disabled = false;
    });

    const streamBtn = $("#rt-stream-btn");
    if (streamBtn) streamBtn.addEventListener("click", () => {
      if (streamTimer) {
        clearInterval(streamTimer); streamTimer = null;
        streamBtn.textContent = "Start live stream";
        toast("Live stream paused", "ok");
      } else {
        submitEvent({ random: true });
        streamTimer = setInterval(() => submitEvent({ random: true }), 3000);
        streamBtn.textContent = "Stop stream";
        toast("Live stream started (every 3s)", "ok");
      }
    });

    const clrBtn = $("#rt-clear-btn");
    if (clrBtn) clrBtn.addEventListener("click", async () => {
      if (streamTimer) { clearInterval(streamTimer); streamTimer = null; if (streamBtn) streamBtn.textContent = "Start live stream"; }
      const r = await api("/api/realtime/clear/", { method: "POST" });
      if (r.ok) { $("#rt-latest").innerHTML = ""; renderRtState(r.data); toast("Live stream cleared", "ok"); }
    });

    // Batch predict CSV/XLSX without overwriting historical DB
    const drop = $("#rt-drop"), input = $("#rt-file-input"), st = $("#rt-batch-status");
    if (drop && input) {
      drop.addEventListener("click", () => input.click());
      ["dragover", "dragenter"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
      ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
      const runBatch = async () => {
        const f = input.files[0]; if (!f) return;
        st.innerHTML = '<div class="progress"><i></i></div><p class="small">Scoring ' + esc(f.name) + " with ML models…</p>";
        const fd = new FormData();
        fd.append("file", f);
        fd.append("model", $("#rt-batch-model").value || "");
        fd.append("horizon", $("#rt-batch-h").value || "14");
        const r = await api("/api/realtime/batch/", { method: "POST", body: fd });
        if (!r.ok) { st.innerHTML = '<p class="notice bad">' + esc(r.data.error || "Batch prediction failed") + "</p>"; return; }
        const d = r.data, s = d.summary;
        st.innerHTML = '<div class="stat-row">' +
          '<div class="stat"><b>' + nf0.format(s.clean_rows) + '</b><span>Clean rows</span></div>' +
          '<div class="stat"><b>' + gbp(s.total_revenue) + '</b><span>Total revenue</span></div>' +
          '<div class="stat"><b>' + nf0.format(s.customers) + '</b><span>Customers scored</span></div>' +
          '<div class="stat"><b>' + nf0.format(s.anomalous_days) + ' / ' + nf0.format(s.anomalous_invoices) + '</b><span>Anomalous days / inv</span></div>' +
          '</div><p class="faint small">Period: ' + esc(s.date_min) + ' → ' + esc(s.date_max) + ' · ABC products: A=' + d.abc_counts.A + ', B=' + d.abc_counts.B + ', C=' + d.abc_counts.C + '.</p>';
        const card = $("#rt-batch-card"), link = $("#rt-batch-csv"), pel = $("#rt-batch-chart");
        card.style.display = "";
        link.href = "/api/realtime/batch/" + encodeURIComponent(d.token) + "/csv/";
        if (d.forecast) {
          const fc = d.forecast;
          const x = [fc.history_dates[fc.history_dates.length - 1]].concat(fc.dates);
          const traces = [
            { x: fc.history_dates, y: fc.history_values, mode: "lines+markers", name: "Uploaded daily revenue", line: { color: "#94a0c8", width: 2 }, marker: { size: 4 }, type: "scatter" },
            { x: x, y: [fc.history_values[fc.history_values.length - 1]].concat(fc.values), mode: "lines+markers", name: "Predicted (" + fc.model + ")", line: { color: "#22d3ee", width: 3 }, marker: { size: 5 }, type: "scatter" },
          ];
          if (d.anom_dates && d.anom_dates.length) {
            traces.push({ x: d.anom_dates, y: d.anom_revs, mode: "markers", name: "Flagged anomalies", marker: { size: 10, color: "#f87171", symbol: "diamond" }, type: "scatter" });
          }
          const ly = themed({ height: 340, margin: { l: 64, r: 20, t: 28, b: 42 }, hovermode: "x unified", showlegend: true, legend: { orientation: "h", y: 1.14 }, yaxis: { title: "Revenue (£)", tickformat: "," }, xaxis: {} });
          pel._fig = { data: traces, layout: ly };
          Plotly.react(pel, safeTraces(traces), ly, PLOT_CFG);
        }
        toast("Batch predictions ready", "ok");
      };
      drop.addEventListener("drop", (e) => { if (e.dataTransfer.files.length) { input.files = e.dataTransfer.files; runBatch(); } });
      input.addEventListener("change", runBatch);
    }
  }

  // ---- data upload ------------------------------------------------------------------------------------------------
  function initUpload() {
    const drop = $("#drop"), input = $("#file-input"); if (!drop) return;
    const status = $("#up-status");
    drop.addEventListener("click", () => input.click());
    ["dragover", "dragenter"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", (e) => { if (e.dataTransfer.files.length) { input.files = e.dataTransfer.files; start(); } });
    input.addEventListener("change", start);
    async function start() {
      const f = input.files[0]; if (!f) return;
      status.innerHTML = '<div class="progress"><i></i></div><p class="small">Uploading ' + esc(f.name) + "…</p>";
      const fd = new FormData(); fd.append("file", f);
      const r = await api("/data/upload/", { method: "POST", body: fd });
      if (!r.ok) { status.innerHTML = '<p class="notice bad">' + esc(r.data.error || "Upload failed") + "</p>"; return; }
      poll(r.data.id);
    }
    window.__novaPoll = poll;
    async function poll(id) {
      const r = await api("/api/dataset/" + id + "/status/"); const d = r.data;
      if (d.status === "success") { status.innerHTML = '<p class="notice info">Done - ' + nf0.format(d.rows_clean) + " clean rows loaded. Reloading…</p>"; setTimeout(() => location.reload(), 1200); return; }
      if (d.status === "failed") { status.innerHTML = '<p class="notice bad"><b>Processing failed.</b> ' + esc(d.error || "") + '</p><pre class="log">' + esc(d.log || "") + "</pre>"; return; }
      status.innerHTML = '<div class="progress"><i></i></div><p class="small"><b>' + esc(d.stage || "Working…") + '</b> - training models can take a few minutes. You can leave this page; processing continues.</p><pre class="log">' + esc(d.log || "") + "</pre>";
      setTimeout(() => poll(id), 2000);
    }
    const run = status && status.dataset.running; if (run) poll(run);
  }

  // ---- misc UI -----------------------------------------------------------------------------------------------------------
  function initChrome() {
    const tb = $("#theme-btn");
    if (tb) tb.addEventListener("click", () => {
      const n = themeOf() === "dark" ? "light" : "dark"; document.documentElement.setAttribute("data-theme", n); store.set("nova.theme", n); rethemeCharts();
    });
    const sb = $("#sidebar"), mb = $("#menu-btn");
    if (mb) mb.addEventListener("click", (e) => { e.stopPropagation(); sb.classList.toggle("open"); });
    document.addEventListener("click", (e) => { if (sb && sb.classList.contains("open") && !sb.contains(e.target)) sb.classList.remove("open"); });
    let raf = 0;
    document.addEventListener("pointermove", (e) => {
      if (raf) return; raf = requestAnimationFrame(() => {
        raf = 0; const g = e.target.closest && e.target.closest(".glass"); if (!g) return;
        const r = g.getBoundingClientRect(); g.style.setProperty("--mx", e.clientX - r.left + "px"); g.style.setProperty("--my", e.clientY - r.top + "px");
      });
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initChrome(); initFilters(); initCharts(); loadKpis(); loadInsights(); initAiButtons();
    initDashboardRandom(); initForecastForm(); initCustomerForm(); initProductSearch(); initProductPredict(); initAnomalyForm(); initRealTime(); initChat(); initUpload();
  });
})();
