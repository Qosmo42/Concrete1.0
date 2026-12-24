/**
 * Module 1: 实时监控大盘 (Anime Neo-Pop KPI Deck, 14-day Comic Chart, Server Health Gauges, Backups & Client JS Errors)
 */
import { api } from '../api.js';
import {
  esc,
  fmtBytes,
  fmtDurationSec,
  fmtNum,
  fmtTime,
  hasPermission,
  icon,
  renderPagination,
  toast,
} from '../ui.js';

export function mountDashboardView(container, ctx) {
  let disposed = false;
  let dashData = null;
  let errorsState = { items: [], total: 0, limit: 15, offset: 0, resolved: 'false', search: '' };
  let expandedSigs = new Set();
  let backingUp = false;
  let chartSeriesVisibility = { dau: true, pcu: true, newUsers: true };
  let chartHoverIdx = -1;
  let autoTimer = null;

  container.innerHTML = `
    <div class="stack">
      <div class="grid grid-kpi" data-kpi-grid>
        <div class="loading-line">正在加载实时监控大盘数据...</div>
      </div>

      <div class="grid" style="grid-template-columns: minmax(0, 1.62fr) minmax(0, 1fr);">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('activity')} 14 日核心指标趋势</h3>
              <p class="card-subtitle">东八区每日活跃 (DAU)、在线峰值 (PCU) 与新增注册市民曲线</p>
            </div>
            <div class="row" style="gap:6px;" data-chart-toggles>
              <button type="button" class="series-pill active" data-series="dau">
                <i class="series-dot" style="background:#00b894;"></i>DAU 日活
              </button>
              <button type="button" class="series-pill active" data-series="pcu">
                <i class="series-dot" style="background:#f59e0b;"></i>PCU 峰值
              </button>
              <button type="button" class="series-pill active" data-series="newUsers">
                <i class="series-dot" style="background:#ff4d5a;"></i>今日新增
              </button>
            </div>
          </div>
          <div class="card-body">
            <div class="chart-wrap">
              <canvas class="chart-canvas" data-trend-canvas></canvas>
              <div class="chart-tooltip" data-trend-tooltip></div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('database')} 服务健康与数据库备份</h3>
              <p class="card-subtitle" data-build-ver>构建版本：加载中...</p>
            </div>
            ${hasPermission(ctx.admin, 'system_backup') ? `<button type="button" class="btn btn-sm btn-primary" data-btn-backup>${icon('database', 'icon-sm')} 立即异步备份</button>` : ''}
          </div>
          <div class="card-body stack-sm" data-health-body>
            <div class="loading-line">加载中...</div>
          </div>
        </div>
      </div>

      <div class="card" id="admin-client-errors-card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon('alert')} 客户端 JS 报错聚合面板</h3>
            <p class="card-subtitle">按错误指纹去重聚合，展示影响市民数、构建版本与完整堆栈追踪</p>
          </div>
          <div class="row" style="gap:8px;">
            <select class="select select-sm" style="width:132px;" data-err-filter>
              <option value="false" selected>未解决报错</option>
              <option value="true">已解决报错</option>
              <option value="">全部状态</option>
            </select>
            <input type="search" class="input input-sm" style="width:215px;" placeholder="搜索错误消息 / 版本 / 指纹" data-err-search />
            <button type="button" class="btn btn-sm btn-primary" data-err-refresh>${icon('refresh', 'icon-sm')} 查询</button>
          </div>
        </div>
        <div data-err-table-wrap>
          <div class="loading-line">正在加载报错日志...</div>
        </div>
      </div>
    </div>
  `;

  const kpiGrid = container.querySelector('[data-kpi-grid]');
  const healthBody = container.querySelector('[data-health-body]');
  const buildVerEl = container.querySelector('[data-build-ver]');
  const trendCanvas = container.querySelector('[data-trend-canvas]');
  const trendTooltip = container.querySelector('[data-trend-tooltip]');
  const errFilter = container.querySelector('[data-err-filter]');
  const errSearch = container.querySelector('[data-err-search]');
  const errWrap = container.querySelector('[data-err-table-wrap]');
  const backupBtn = container.querySelector('[data-btn-backup]');

  function renderKpis() {
    if (!dashData) return;
    const live = dashData.live || {};
    const today = dashData.metrics?.today || {};
    const ret = dashData.metrics?.retention || {};
    const openReports = Number(dashData.openReportsCount) || 0;
    const unresolvedErrs = Number(dashData.unresolvedErrorsCount) || 0;

    ctx.updateLiveHeader?.({
      onlineTotal: Number(live.onlineTotal) || 0,
      maintenanceEnabled: Boolean(live.maintenanceEnabled),
      openReportsCount: openReports,
      buildVersion: dashData.buildVersion || 'dev',
    });

    kpiGrid.innerHTML = `
      <div class="kpi-card accent-jade">
        <div class="kpi-head">
          <span>实时在线 (CCU)</span>
          <span class="kpi-icon success">${icon('activity', 'icon-sm')}</span>
        </div>
        <div class="kpi-value">${fmtNum(live.onlineTotal)}</div>
        <div class="kpi-sub">
          <span class="pill pill-lime">注册 ${fmtNum(live.onlineAuth)}</span>
          <span class="pill pill-neutral">游客 ${fmtNum(live.onlineGuests)}</span>
        </div>
      </div>

      <div class="kpi-card accent-lime">
        <div class="kpi-head">
          <span>今日峰值 (PCU)</span>
          <span class="kpi-icon lime">${icon('globe', 'icon-sm')}</span>
        </div>
        <div class="kpi-value">${fmtNum(today.pcu)}</div>
        <div class="kpi-sub">日期 <span class="mono">${esc(today.dayKey || '—')}</span> · 会话 ${fmtNum(today.activeSessions)}</div>
      </div>

      <div class="kpi-card accent-sky">
        <div class="kpi-head">
          <span>今日新增注册</span>
          <span class="kpi-icon sky">${icon('players', 'icon-sm')}</span>
        </div>
        <div class="kpi-value">${fmtNum(today.newUsers)}</div>
        <div class="kpi-sub">累计桂B市民 <strong>${fmtNum(today.totalUsers)}</strong></div>
      </div>

      <div class="kpi-card accent-gold">
        <div class="kpi-head">
          <span>今日活跃 (DAU)</span>
          <span class="kpi-icon warning">${icon('dashboard', 'icon-sm')}</span>
        </div>
        <div class="kpi-value">${fmtNum(today.dau)}</div>
        <div class="kpi-sub">
          次日留存 <span class="pill pill-warning">${Number(ret.d1Pct || 0).toFixed(1)}%</span> (${ret.d1Retained || 0}/${ret.d1Cohort || 0})
        </div>
      </div>

      <div class="kpi-card accent-jade">
        <div class="kpi-head">
          <span>7 日留存率</span>
          <span class="kpi-icon success">${icon('trophy', 'icon-sm')}</span>
        </div>
        <div class="kpi-value">${Number(ret.d7Pct || 0).toFixed(1)}%</div>
        <div class="kpi-sub">7 日队列留存 ${fmtNum(ret.d7Retained)} / ${fmtNum(ret.d7Cohort)}</div>
      </div>

      <div class="kpi-card ${openReports > 0 ? 'accent-gold' : 'accent-jade'}" data-clickable="1" style="cursor:pointer;" data-jump-reports>
        <div class="kpi-head">
          <span>待处理举报工单</span>
          <span class="kpi-icon ${openReports > 0 ? 'warning' : 'success'}">${icon('shield', 'icon-sm')}</span>
        </div>
        <div class="kpi-value" style="color:${openReports > 0 ? 'var(--lz-gold-ink)' : 'var(--adm-text)'};">${fmtNum(openReports)}</div>
        <div class="kpi-sub">${openReports > 0 ? '点击前往风控台处置' : '当前无积压工单'}</div>
      </div>

      <div class="kpi-card ${unresolvedErrs > 0 ? 'accent-coral' : 'accent-jade'}" data-clickable="1" style="cursor:pointer;" data-jump-errors>
        <div class="kpi-head">
          <span>未解决前端报错</span>
          <span class="kpi-icon ${unresolvedErrs > 0 ? 'danger' : 'success'}">${icon('alert', 'icon-sm')}</span>
        </div>
        <div class="kpi-value" style="color:${unresolvedErrs > 0 ? 'var(--lz-coral)' : 'var(--adm-text)'};">${fmtNum(unresolvedErrs)}</div>
        <div class="kpi-sub">${unresolvedErrs > 0 ? '点击展开报错详情' : '前端运行健康'}</div>
      </div>
    `;

    kpiGrid.querySelector('[data-jump-reports]')?.addEventListener('click', () => {
      if (hasPermission(ctx.admin, ['reports', 'moderation'])) {
        ctx.navigate('moderation', { tab: 'reports' });
      }
    });
    kpiGrid.querySelector('[data-jump-errors]')?.addEventListener('click', () => {
      container.querySelector('#admin-client-errors-card')?.scrollIntoView({ behavior: 'smooth' });
    });
  }

  function renderHealth() {
    if (!dashData) return;
    const live = dashData.live || {};
    const db = dashData.dbStats || {};
    const rules = dashData.ruleSummary || {};
    const backups = Array.isArray(dashData.backups) ? dashData.backups : [];

    buildVerEl.innerHTML = `<span class="lz-kbd">${esc(dashData.buildVersion || 'dev')}</span> · 运行 ${esc(fmtDurationSec(live.uptimeSec))}`;

    const heapMB = Number(live.heapUsedMB) || 0;
    const rssMB = Math.max(heapMB || 1, Number(live.rssMB) || 1);
    const heapPct = Math.min(100, Math.max(8, Math.round((heapMB / rssMB) * 100)));

    const lag = Number(live.eventLoopLagMs) || 0;
    const lagPct = Math.min(100, Math.max(6, Math.round((lag / 120) * 100)));
    const lagColor = lag > 100 ? 'coral' : lag > 40 ? 'gold' : 'jade';
    const lagPill = lag > 100 ? 'pill-danger' : lag > 40 ? 'pill-warning' : 'pill-success';

    const wsRate = Number(live.wsMessagesPerSec) || 0;
    const wsPct = Math.min(100, Math.max(8, Math.round((wsRate / 200) * 100)));

    const dbBytes = Number(db.dbSizeBytes) || 0;
    const walBytes = Number(db.walSizeBytes) || 0;
    const walRatio = dbBytes > 0 ? Math.min(100, Math.max(8, Math.round((walBytes / Math.max(dbBytes, walBytes)) * 100))) : 10;

    healthBody.innerHTML = `
      <div class="form-grid" style="gap:9px;">
        <div class="flag-item" style="flex-direction:column;align-items:stretch;gap:7px;">
          <div class="row-between" style="flex-wrap:nowrap;">
            <span class="flag-key">堆内存 / RSS</span>
            <span class="pill pill-lime tabular">${heapPct}%</span>
          </div>
          <div class="display-num" style="font-size:21px;">${heapMB.toFixed(1)} <small style="font-size:12px;color:var(--adm-text-muted);">/ ${rssMB.toFixed(1)} MB</small></div>
          <div class="bar-track"><div class="bar-fill" style="width:${heapPct}%;"></div></div>
        </div>

        <div class="flag-item" style="flex-direction:column;align-items:stretch;gap:7px;">
          <div class="row-between">
            <span class="flag-key">事件循环延迟</span>
            <span class="pill ${lagPill} tabular">${lag > 100 ? '偏高' : lag > 40 ? '波动' : '丝滑'}</span>
          </div>
          <div class="display-num" style="font-size:21px;">${lag.toFixed(1)} <small style="font-size:12px;color:var(--adm-text-muted);">ms</small></div>
          <div class="bar-track"><div class="bar-fill ${lagColor}" style="width:${lagPct}%;"></div></div>
        </div>

        <div class="flag-item" style="flex-direction:column;align-items:stretch;gap:7px;">
          <div class="row-between">
            <span class="flag-key">WS 消息吞吐</span>
            <span class="pill pill-info">实时</span>
          </div>
          <div class="display-num" style="font-size:21px;">${wsRate.toFixed(1)} <small style="font-size:12px;color:var(--adm-text-muted);">msg/s</small></div>
          <div class="bar-track"><div class="bar-fill sky" style="width:${wsPct}%;"></div></div>
        </div>

        <div class="flag-item" style="flex-direction:column;align-items:stretch;gap:7px;">
          <div class="row-between">
            <span class="flag-key">SQLite DB / WAL</span>
            <span class="pill pill-success">WAL</span>
          </div>
          <div class="display-num" style="font-size:21px;">${fmtBytes(dbBytes)} <small style="font-size:12px;color:var(--adm-text-muted);">+ ${fmtBytes(walBytes)}</small></div>
          <div class="bar-track"><div class="bar-fill jade" style="width:${walRatio}%;"></div></div>
        </div>
      </div>

      <div class="row" style="font-size:12px;color:var(--adm-text-secondary);gap:6px;">
        <span class="pill pill-neutral">竞速 ${fmtNum(live.rushPlayers)} 人</span>
        <span class="pill pill-neutral">桌游 ${fmtNum(live.streetGameTables)} 桌</span>
        <span class="pill pill-neutral">词库 拦${fmtNum(rules.localBlockCount)} / 码${fmtNum(rules.localMaskCount)} / 动${fmtNum(rules.dynamicCount)}</span>
      </div>

      <div>
        <div class="field-label" style="margin-bottom:6px;">
          <span>最近数据库快照归档 (${backups.length})</span>
          <span class="field-help">支持非阻塞 WAL 热备</span>
        </div>
        ${backups.length === 0
          ? `<div class="field-help" style="padding:11px 12px;background:var(--lz-surface-soft);border:1.5px solid var(--adm-border);border-radius:9px;">暂无本地备份记录，可点击右上角一键触发异步备份。</div>`
          : `<div class="stack-sm" style="gap:6px;max-height:132px;overflow-y:auto;">
              ${backups.slice(0, 8).map((b) => `
                <div class="row-between" style="padding:7px 10px;border-radius:8px;background:var(--lz-surface-soft);border:1.5px solid var(--lz-border-soft);font-size:12px;">
                  <span class="mono" style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:62%;" title="${esc(b.file || b.name)}">${esc(b.name || b.file)}</span>
                  <span class="tabular" style="color:var(--adm-text-muted);">${fmtBytes(b.sizeBytes)} · ${fmtTime(b.createdAt || b.mtimeMs, { short: true })}</span>
                </div>
              `).join('')}
            </div>`
        }
      </div>
    `;
  }

  function drawTrendChart() {
    if (!trendCanvas || !dashData) return;
    const series = Array.isArray(dashData.metrics?.series) ? dashData.metrics.series : [];
    const rect = trendCanvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(220, Math.floor(rect.height));
    if (trendCanvas.width !== Math.floor(w * dpr) || trendCanvas.height !== Math.floor(h * dpr)) {
      trendCanvas.width = Math.floor(w * dpr);
      trendCanvas.height = Math.floor(h * dpr);
    }
    const g = trendCanvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const inkCol = isDark ? '#f4f6f9' : '#14181f';
    const gridCol = isDark ? 'rgba(204,247,58,0.12)' : 'rgba(20,24,31,0.09)';
    const textCol = isDark ? '#93a1b5' : '#5b6675';
    const nodeFill = isDark ? '#181f2b' : '#ffffff';

    if (series.length === 0) {
      g.fillStyle = textCol;
      g.font = '700 13px sans-serif';
      g.textAlign = 'center';
      g.fillText('暂无 14 日指标数据', w / 2, h / 2);
      return;
    }

    const pad = { top: 18, right: 20, bottom: 34, left: 48 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;

    // Subtle Neo-Pop chart plot backdrop
    g.fillStyle = isDark ? 'rgba(255,255,255,0.02)' : 'rgba(244,246,249,0.72)';
    g.fillRect(pad.left, pad.top, plotW, plotH);

    const lines = [
      { key: 'dau', label: 'DAU 日活', color: '#00b894', fill: 'rgba(0, 184, 148, 0.14)' },
      { key: 'pcu', label: 'PCU 峰值', color: '#f59e0b', fill: 'rgba(245, 158, 11, 0.12)' },
      { key: 'newUsers', label: '今日新增', color: '#ff4d5a', fill: 'rgba(255, 77, 90, 0.10)' },
    ].filter((l) => chartSeriesVisibility[l.key]);

    let maxVal = 4;
    for (const pt of series) {
      for (const l of lines) {
        maxVal = Math.max(maxVal, Number(pt[l.key]) || 0);
      }
    }
    const step = Math.pow(10, Math.floor(Math.log10(maxVal)));
    maxVal = Math.ceil((maxVal * 1.18) / step) * step;

    // Dashed horizontal gridlines & Y ticks
    g.font = '800 11px ui-monospace, monospace';
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    const yTicks = 4;
    for (let i = 0; i <= yTicks; i++) {
      const ratio = i / yTicks;
      const y = pad.top + plotH * (1 - ratio);
      if (i > 0) {
        g.save();
        g.strokeStyle = gridCol;
        g.lineWidth = 1.2;
        g.setLineDash([4, 4]);
        g.beginPath();
        g.moveTo(pad.left, y);
        g.lineTo(pad.left + plotW, y);
        g.stroke();
        g.restore();
      }
      g.fillStyle = textCol;
      g.fillText(String(Math.round(maxVal * ratio)), pad.left - 10, y);
    }

    const xOf = (i) => pad.left + (series.length === 1 ? plotW / 2 : (i / (series.length - 1)) * plotW);
    const yOf = (val) => pad.top + plotH * (1 - Math.max(0, Number(val) || 0) / maxVal);

    // X axis labels
    g.textAlign = 'center';
    g.textBaseline = 'top';
    const labelEvery = series.length > 10 ? 2 : 1;
    series.forEach((pt, idx) => {
      if (idx % labelEvery !== 0 && idx !== series.length - 1) return;
      g.fillStyle = textCol;
      g.fillText((pt.dayKey || '').slice(5), xOf(idx), pad.top + plotH + 10);
    });

    // Hover vertical guide
    if (chartHoverIdx >= 0 && chartHoverIdx < series.length) {
      const hx = xOf(chartHoverIdx);
      g.save();
      g.strokeStyle = inkCol;
      g.lineWidth = 1.5;
      g.setLineDash([4, 3]);
      g.beginPath();
      g.moveTo(hx, pad.top);
      g.lineTo(hx, pad.top + plotH);
      g.stroke();
      g.restore();
    }

    // Draw filled areas & bold Neo-Pop strokes
    for (const l of lines) {
      g.beginPath();
      series.forEach((pt, idx) => {
        const x = xOf(idx);
        const y = yOf(pt[l.key]);
        if (idx === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.strokeStyle = l.color;
      g.lineWidth = 2.8;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.stroke();

      g.lineTo(xOf(series.length - 1), pad.top + plotH);
      g.lineTo(xOf(0), pad.top + plotH);
      g.closePath();
      g.fillStyle = l.fill;
      g.fill();
    }

    // Thick Anime Comic Axes (L-frame in #14181f)
    g.strokeStyle = inkCol;
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(pad.left, pad.top);
    g.lineTo(pad.left, pad.top + plotH);
    g.lineTo(pad.left + plotW, pad.top + plotH);
    g.stroke();

    // White-filled ink-ringed data nodes on top of axes
    for (const l of lines) {
      series.forEach((pt, idx) => {
        const x = xOf(idx);
        const y = yOf(pt[l.key]);
        const isHover = idx === chartHoverIdx;
        if (isHover) {
          g.beginPath();
          g.arc(x, y, 8, 0, Math.PI * 2);
          g.fillStyle = 'rgba(204, 247, 58, 0.55)';
          g.fill();
        }
        g.beginPath();
        g.arc(x, y, isHover ? 5 : 3.6, 0, Math.PI * 2);
        g.fillStyle = nodeFill;
        g.fill();
        g.strokeStyle = isHover ? '#14181f' : l.color;
        g.lineWidth = isHover ? 2.4 : 2.1;
        g.stroke();
      });
    }
  }

  trendCanvas.addEventListener('mousemove', (e) => {
    const series = dashData?.metrics?.series;
    if (!Array.isArray(series) || series.length === 0) return;
    const rect = trendCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const padL = 48;
    const padR = 20;
    const plotW = Math.max(1, rect.width - padL - padR);
    const ratio = Math.max(0, Math.min(1, (mx - padL) / plotW));
    const idx = Math.round(ratio * (series.length - 1));
    if (idx !== chartHoverIdx) {
      chartHoverIdx = idx;
      drawTrendChart();
    }
    const pt = series[idx];
    if (!pt) return;
    trendTooltip.style.display = 'block';
    trendTooltip.innerHTML = `
      <div style="font-weight:900;color:#ccf73a;margin-bottom:4px;font-family:var(--font-mono);">${esc(pt.dayKey)}</div>
      <div style="color:#4ef0ca;">DAU 日活：${fmtNum(pt.dau)}</div>
      <div style="color:#fcd34d;">PCU 峰值：${fmtNum(pt.pcu)}</div>
      <div style="color:#ff8e96;">今日新增：${fmtNum(pt.newUsers)}</div>
      <div style="color:#cbd5e1;margin-top:4px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.16);font-size:11px;">累计市民：${fmtNum(pt.totalUsers)}</div>
    `;
    const tipX = Math.min(rect.width - 164, Math.max(10, mx + 14));
    trendTooltip.style.left = `${tipX}px`;
    trendTooltip.style.top = '12px';
  });

  trendCanvas.addEventListener('mouseleave', () => {
    chartHoverIdx = -1;
    trendTooltip.style.display = 'none';
    drawTrendChart();
  });

  container.querySelectorAll('[data-series]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.series;
      chartSeriesVisibility[key] = !chartSeriesVisibility[key];
      btn.classList.toggle('active', chartSeriesVisibility[key]);
      drawTrendChart();
    });
  });

  function renderErrors() {
    const { items, total, limit, offset } = errorsState;
    if (!items.length) {
      errWrap.innerHTML = `<div class="empty-state">暂无符合条件的前端报错记录，柳州城运行丝滑</div>`;
      return;
    }
    const canResolve = hasPermission(ctx.admin, 'errors');
    errWrap.innerHTML = `
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>报错消息与指纹</th>
              <th>构建版本</th>
              <th>发生次数</th>
              <th>影响人数</th>
              <th>最近出现</th>
              <th>状态</th>
              <th style="text-align:right;">操作</th>
            </tr>
          </thead>
          <tbody>
            ${items.map((er) => {
              const expanded = expandedSigs.has(er.signature);
              return `
                <tr>
                  <td style="max-width:420px;">
                    <div style="font-weight:800;word-break:break-word;">${esc(er.message)}</div>
                    <div class="mono" style="font-size:11px;color:var(--adm-text-muted);margin-top:2px;">#${esc(er.signature)}</div>
                    ${expanded ? `
                      <div class="code-box" style="margin-top:8px;">${esc(er.stack || '(无堆栈信息)')}${er.sampleContext && Object.keys(er.sampleContext).length ? `\n\n--- Context ---\n${esc(JSON.stringify(er.sampleContext, null, 2))}` : ''}</div>
                    ` : ''}
                  </td>
                  <td><span class="lz-kbd light">${esc(er.buildVersion || 'dev')}</span></td>
                  <td class="display-num" style="font-size:20px;">${fmtNum(er.count)}</td>
                  <td class="tabular">${fmtNum(er.affectedUsersCount)}</td>
                  <td class="tabular" style="white-space:nowrap;">${fmtTime(er.lastSeenAt, { short: true })}</td>
                  <td>${er.resolved ? '<span class="pill pill-success">已解决</span>' : '<span class="pill pill-danger">未解决</span>'}</td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button type="button" class="btn btn-xs btn-ghost" data-toggle-stack="${esc(er.signature)}">${expanded ? '收起堆栈' : '查看堆栈'}</button>
                    ${canResolve ? `
                      <button type="button" class="btn btn-xs ${er.resolved ? 'btn-ghost' : 'btn-primary'}" data-resolve-sig="${esc(er.signature)}" data-next-resolved="${er.resolved ? '0' : '1'}">
                        ${er.resolved ? '重新打开' : '标记已解决'}
                      </button>
                    ` : ''}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
      ${renderPagination({ total, limit, offset })}
    `;

    errWrap.querySelectorAll('[data-toggle-stack]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sig = btn.dataset.toggleStack;
        if (expandedSigs.has(sig)) expandedSigs.delete(sig);
        else expandedSigs.add(sig);
        renderErrors();
      });
    });

    errWrap.querySelectorAll('[data-resolve-sig]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sig = btn.dataset.resolveSig;
        const resolved = btn.dataset.nextResolved === '1';
        try {
          await api.patch(`/api/admin/errors/${encodeURIComponent(sig)}`, { resolved });
          toast(resolved ? '已标记为已解决' : '已重新打开报错', 'success');
          await Promise.all([loadErrors(), loadDashboard()]);
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    errWrap.querySelector('[data-page-prev]')?.addEventListener('click', () => {
      errorsState.offset = Math.max(0, errorsState.offset - errorsState.limit);
      loadErrors();
    });
    errWrap.querySelector('[data-page-next]')?.addEventListener('click', () => {
      errorsState.offset += errorsState.limit;
      loadErrors();
    });
  }

  async function loadDashboard() {
    try {
      const res = await api.get('/api/admin/dashboard');
      if (disposed) return;
      dashData = res;
      renderKpis();
      renderHealth();
      drawTrendChart();
    } catch (err) {
      if (!disposed) toast(`大盘数据加载失败：${err.message}`, 'error');
    }
  }

  async function loadErrors() {
    if (!hasPermission(ctx.admin, ['errors', 'dashboard'])) return;
    try {
      const params = { limit: errorsState.limit, offset: errorsState.offset, search: errorsState.search };
      if (errorsState.resolved === 'true' || errorsState.resolved === 'false') {
        params.resolved = errorsState.resolved;
      }
      const res = await api.get('/api/admin/errors', params);
      if (disposed) return;
      errorsState.items = res.items || [];
      errorsState.total = Number(res.total) || 0;
      renderErrors();
    } catch (err) {
      if (!disposed) {
        errWrap.innerHTML = `<div class="empty-state">加载报错失败：${esc(err.message)}</div>`;
      }
    }
  }

  errFilter.addEventListener('change', () => {
    errorsState.resolved = errFilter.value;
    errorsState.offset = 0;
    loadErrors();
  });
  container.querySelector('[data-err-refresh]').addEventListener('click', () => {
    errorsState.search = errSearch.value.trim();
    errorsState.offset = 0;
    loadErrors();
  });
  errSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      errorsState.search = errSearch.value.trim();
      errorsState.offset = 0;
      loadErrors();
    }
  });

  backupBtn?.addEventListener('click', async () => {
    if (backingUp) return;
    backingUp = true;
    backupBtn.disabled = true;
    backupBtn.textContent = '备份归档中...';
    try {
      const res = await api.post('/api/admin/system/backup', {});
      toast(`数据库备份成功：${res.file || '已归档'} (${fmtBytes(res.sizeBytes)})`, 'success', 4500);
      await loadDashboard();
    } catch (err) {
      toast(`备份失败：${err.message}`, 'error');
    } finally {
      backingUp = false;
      backupBtn.disabled = false;
      backupBtn.innerHTML = `${icon('database', 'icon-sm')} 立即异步备份`;
    }
  });

  const onResize = () => drawTrendChart();
  window.addEventListener('resize', onResize);

  loadDashboard();
  loadErrors();
  autoTimer = setInterval(loadDashboard, 15000);

  return {
    refresh: () => Promise.all([loadDashboard(), loadErrors()]),
    destroy: () => {
      disposed = true;
      clearInterval(autoTimer);
      window.removeEventListener('resize', onResize);
    },
  };
}
