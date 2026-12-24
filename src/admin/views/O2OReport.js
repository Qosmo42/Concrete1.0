import { esc, fmtNum, icon } from '../ui.js';

function kpi(accent, symbol, name, value, detail) {
  return `<div class="kpi-card accent-${accent}">
    <div class="kpi-head"><span>${name}</span><span class="kpi-icon ${accent}">${icon(symbol, 'icon-sm')}</span></div>
    <div class="kpi-value">${fmtNum(value)}</div>
    <div class="kpi-sub">${detail}</div>
  </div>`;
}

function merchantRow(m) {
  const pct = Math.min(100, Math.max(0, Number(m.conversionPct || 0)));
  return `
    <tr data-report-merchant="${esc(m.targetId)}">
      <td><strong>${esc(m.merchantName)}</strong><div class="field-help">${esc(m.district)} · ${esc(m.targetId)}</div></td>
      <td class="tabular">${fmtNum(m.visits)} 次 · ${(m.avgDwellMs / 1000).toFixed(1)} 秒</td>
      <td class="tabular">${fmtNum(m.couponViews)}</td>
      <td class="tabular">${fmtNum(m.couponClaims)}</td>
      <td class="tabular"><strong>${fmtNum(m.couponRedemptions)}</strong></td>
      <td class="tabular">${fmtNum(m.redeemedFromClaims)}</td>
      <td class="tabular">${
        m.uniqueUsers
          ? `<span class="pill pill-success">${pct.toFixed(1)}%</span>
        <span class="field-help">${fmtNum(m.visitorsWhoClaimed)} / ${fmtNum(m.uniqueUsers)} 人</span>`
          : '—'
      }</td>
    </tr>`;
}

export function renderO2OReport(bodyEl, summary, onDays) {
  const totals = summary.totalsByEventType || {};
  const imp = totals.ad_impression || { count: 0, uniqueUsers: 0 };
  const dwell = totals.merchant_dwell || { count: 0, uniqueUsers: 0, totalDwellMs: 0 };
  const view = totals.coupon_view || { count: 0, uniqueUsers: 0 };
  const claim = totals.coupon_claim || { count: 0, uniqueUsers: 0, redeemedFromClaims: 0 };
  const redeem = totals.coupon_redeem || { count: 0, uniqueUsers: 0 };
  const bySlot = summary.byAdSlot || [];
  const byMerch = summary.byMerchant || [];
  const daily = summary.dailySeries || [];
  const avg = dwell.count ? dwell.totalDwellMs / dwell.count / 1000 : 0;

  bodyEl.innerHTML = `
    <div class="stack">
      <div class="row-between">
        <div class="row" style="gap:7px;">
          ${[7, 14, 30].map((d) => `<button type="button" class="btn btn-xs ${summary.days === d ? 'btn-primary' : 'btn-ghost'}" data-an-days="${d}">近 ${d} 天</button>`).join('')}
        </div>
        <span class="pill pill-neutral">北京时间 · ${esc(daily[0]?.dayKey || '')} 至 ${esc(daily.at(-1)?.dayKey || '')}</span>
      </div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(186px,1fr));">
        ${kpi('lime', 'broadcast', '3D 大屏曝光', imp.count, `触达 ${fmtNum(imp.uniqueUsers)} 位登录用户`)}
        ${kpi('sky', 'store', '游戏内到访', dwell.count, `${fmtNum(dwell.uniqueUsers)} 位登录用户 · 平均 ${avg.toFixed(1)} 秒`)}
        ${kpi('gold', 'ticket', '门店券页浏览', view.count, `${fmtNum(view.uniqueUsers)} 位登录用户`)}
        ${kpi('jade', 'ticket', '本期领券', claim.count, `${fmtNum(claim.uniqueUsers)} 人领取 · 其中 ${fmtNum(claim.redeemedFromClaims)} 张已核销`)}
        ${kpi('coral', 'check', '本期线下核销', redeem.count, `${fmtNum(redeem.uniqueUsers)} 人核销 · 含往期领取的券`)}
      </div>
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon('store', 'icon-sm')} 商户对账</h3>
            <p class="card-subtitle">到访按游戏内进入门店范围的次数统计，连续停留只记一次。到访领券率按本期到访且领券的登录用户数除以到访的登录用户数计算。</p>
            <p class="card-subtitle">领券和核销按券码流水分别计入发生日。本期领券已核销只统计本期领取并已核销的券。</p>
          </div>
        </div>
        ${
          !byMerch.length
            ? '<div class="empty-state">本期暂无商户记录</div>'
            : `
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>商户</th><th>游戏内到访 · 均停留</th><th>券页浏览</th><th>本期领券</th><th>本期核销</th><th>本期领券已核销</th><th>到访领券率</th></tr></thead>
              <tbody>${byMerch.map(merchantRow).join('')}</tbody>
            </table>
          </div>`
        }
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">${icon('activity', 'icon-sm')} 每日趋势</h3>
          <div class="row" style="gap:8px;">
            <span class="series-pill active"><i class="series-dot" style="background:#00b894;"></i>3D 大屏曝光</span>
            <span class="series-pill active"><i class="series-dot" style="background:#f59e0b;"></i>游戏内到访</span>
            <span class="series-pill active"><i class="series-dot" style="background:#ff4d5a;"></i>领券</span>
            <span class="series-pill active"><i class="series-dot" style="background:#8471ee;"></i>核销</span>
          </div>
        </div>
        <div class="card-body">
          <div class="chart-wrap" style="height:228px;"><canvas class="chart-canvas" data-o2o-chart></canvas></div>
          <details>
            <summary style="cursor:pointer;">逐日核对明细</summary>
            <div class="table-wrap">
              <table class="table">
                <thead><tr><th>日期</th><th>大屏曝光</th><th>游戏内到访</th><th>当日领券</th><th>当日核销</th><th>当日领取且截至本期末已核销</th></tr></thead>
                <tbody>${daily
                  .map(
                    (d) => `<tr><td>${esc(d.dayKey)}</td>
                  <td>${fmtNum(d.impressions)}</td><td>${fmtNum(d.visits)}</td>
                  <td>${fmtNum(d.couponClaims)}</td><td>${fmtNum(d.couponRedemptions)}</td>
                  <td>${fmtNum(d.redeemedFromClaims)}</td></tr>`
                  )
                  .join('')}</tbody>
              </table>
            </div>
          </details>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">${icon('broadcast', 'icon-sm')} 3D 屏位曝光排行</h3></div>
        ${
          bySlot.length === 0
            ? '<div class="empty-state">暂无大屏曝光数据</div>'
            : `
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>屏位 / 商圈</th><th>曝光</th><th>登录人数</th><th>平均注视</th></tr></thead>
              <tbody>${bySlot
                .map(
                  (s) => `
                <tr>
                  <td><strong>${esc(s.slotName)}</strong><div class="field-help">${esc(s.district)}</div></td>
                  <td class="tabular">${fmtNum(s.impressions)}</td>
                  <td class="tabular">${fmtNum(s.uniqueUsers)}</td>
                  <td class="tabular">${(s.avgDwellMs / 1000).toFixed(1)} 秒</td>
                </tr>`
                )
                .join('')}
              </tbody>
            </table>
          </div>`
        }
      </div>
    </div>
  `;
  bodyEl.querySelectorAll('[data-an-days]').forEach((btn) => {
    btn.addEventListener('click', () => onDays(Number(btn.dataset.anDays)));
  });

  const canvas = bodyEl.querySelector('[data-o2o-chart]');
  if (canvas && daily.length > 0) {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(200, Math.floor(rect.height));
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const inkCol = isDark ? '#f4f6f9' : '#14181f';
    const gridCol = isDark ? 'rgba(204,247,58,0.12)' : 'rgba(20,24,31,0.09)';
    const textCol = isDark ? '#93a1b5' : '#5b6675';
    const nodeFill = isDark ? '#181f2b' : '#ffffff';

    const pad = { top: 18, right: 20, bottom: 30, left: 46 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;

    let maxV = 0;
    for (const d of daily) maxV = Math.max(maxV, d.impressions, d.visits, d.couponClaims, d.couponRedemptions);
    maxV = Math.max(4, Math.ceil((maxV * 1.1) / 4) * 4);

    const xOf = (i) => pad.left + (daily.length === 1 ? plotW / 2 : (i / (daily.length - 1)) * plotW);
    const yOf = (v) => pad.top + plotH * (1 - (Number(v) || 0) / maxV);

    g.fillStyle = isDark ? 'rgba(255,255,255,0.02)' : 'rgba(244,246,249,0.72)';
    g.fillRect(pad.left, pad.top, plotW, plotH);

    g.font = '800 11px ui-monospace, monospace';
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const r = i / 4;
      const y = pad.top + plotH * (1 - r);
      if (i > 0) {
        g.save();
        g.strokeStyle = gridCol;
        g.setLineDash([4, 4]);
        g.beginPath();
        g.moveTo(pad.left, y);
        g.lineTo(pad.left + plotW, y);
        g.stroke();
        g.restore();
      }
      g.fillStyle = textCol;
      g.fillText(String(Math.round(maxV * r)), pad.left - 8, y);
    }

    g.textAlign = 'center';
    g.textBaseline = 'top';
    daily.forEach((d, i) => {
      if (daily.length > 14 && i % 2 !== 0 && i !== daily.length - 1) return;
      g.fillStyle = textCol;
      g.fillText((d.dayKey || '').slice(5), xOf(i), pad.top + plotH + 9);
    });

    const defs = [
      { k: 'impressions', col: '#00b894' },
      { k: 'visits', col: '#f59e0b' },
      { k: 'couponClaims', col: '#ff4d5a' },
      { k: 'couponRedemptions', col: '#8471ee' },
    ];
    for (const def of defs) {
      g.beginPath();
      daily.forEach((d, i) => {
        const x = xOf(i);
        const y = yOf(d[def.k]);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.strokeStyle = def.col;
      g.lineWidth = 2.6;
      g.lineJoin = 'round';
      g.stroke();
    }

    g.strokeStyle = inkCol;
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(pad.left, pad.top);
    g.lineTo(pad.left, pad.top + plotH);
    g.lineTo(pad.left + plotW, pad.top + plotH);
    g.stroke();

    for (const def of defs) {
      daily.forEach((d, i) => {
        const x = xOf(i);
        const y = yOf(d[def.k]);
        g.beginPath();
        g.arc(x, y, 3.6, 0, Math.PI * 2);
        g.fillStyle = nodeFill;
        g.fill();
        g.strokeStyle = def.col;
        g.lineWidth = 2;
        g.stroke();
      });
    }
  }
}
