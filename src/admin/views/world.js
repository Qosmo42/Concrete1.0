/**
 * Module 6: 世界导演台与排行榜治理 (9 Illustrated Weather Cards, 24h Sky-Gradient Slider,
 * Otherworld Segmented Control, Economy ×1.5 Condensed Badges, Treasures & Podium Leaderboards)
 */
import { api, withHighRiskConfirm } from '../api.js';
import { mountWeatherPanel } from './WeatherPanel.js';
import {
  citizenKbd,
  coinPill,
  confirmDialog,
  ECONOMY_CATEGORIES,
  esc,
  fmtNum,
  fmtTime,
  fromDatetimeLocalValue,
  hasPermission,
  icon,
  LEADERBOARD_BOARDS,
  openModal,
  PULSE_PRESETS,
  SPEED_TRAP_SUBKEYS,
  toast,
  toDatetimeLocalValue,
} from '../ui.js';

const TREASURE_ANCHORS = [
  { label: '风情港亲水广场', district: '风情港', x: -450, y: 0, z: 440 },
  { label: '东门城楼广场', district: '东门城楼', x: 48, y: 0, z: 224 },
  { label: '窑埠古镇龙城阁', district: '窑埠古镇', x: 1110, y: 0, z: -340 },
  { label: '五星步行街中心', district: '五星步行街', x: -392, y: 0, z: 141 },
  { label: '万象城西广场', district: '河东万象城', x: 2560, y: 0, z: -1040 },
  { label: '青云早市主街', district: '青云早市', x: -773, y: 0, z: 185 },
  { label: '柳州文庙前庭', district: '柳州文庙', x: 602, y: 0, z: 529 },
];

function fmtHour(h) {
  const safe = ((Number(h) || 0) % 24 + 24) % 24;
  const hh = Math.floor(safe);
  const mm = Math.floor((safe - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function getSkyPhaseMeta(h) {
  const safe = ((Number(h) || 0) % 24 + 24) % 24;
  if (safe >= 5.5 && safe < 8.5) return { label: '晨曦破晓', pill: 'pill-warning' };
  if (safe >= 8.5 && safe < 16.5) return { label: '晴朗白昼', pill: 'pill-info' };
  if (safe >= 16.5 && safe < 19.5) return { label: '暖金日落', pill: 'pill-orange' };
  return { label: '蓝调夜景', pill: 'pill-ink' };
}

function multBadgeClass(v) {
  const n = Number(v) || 1;
  if (n > 1.001) return 'mult-badge boosted';
  if (n < 0.999) return 'mult-badge nerfed';
  return 'mult-badge';
}

export function mountWorldView(container, ctx) {
  let disposed = false;
  let weatherPanel;
  let activeTab = ctx.params?.tab || 'director';

  const canWorld = hasPermission(ctx.admin, ['world', 'economy']);
  const canTreasures = hasPermission(ctx.admin, ['treasures', 'world']);
  const canBoards = hasPermission(ctx.admin, 'leaderboards');

  const tabs = [
    canWorld ? { id: 'director', label: '天时气象 · 里世界 · 经济倍率', icon: 'globe' } : null,
    canTreasures ? { id: 'treasures', label: '限时全城寻宝宝箱', icon: 'compass' } : null,
    canTreasures ? { id: 'redpackets', label: '全城 3D 红包雨投放', icon: 'spark' } : null,
    canBoards ? { id: 'leaderboards', label: '排行榜治理与赛季结算', icon: 'trophy' } : null,
  ].filter(Boolean);

  if (tabs.length && !tabs.some((t) => t.id === activeTab)) activeTab = tabs[0].id;

  let lbState = { boardId: 'river_rush', subKey: 'dongmen-riverside', periodKey: 'all', items: [] };

  container.innerHTML = `
    <div>
      <div class="tabs" data-w-tabs>
        ${tabs.map((t) => `<button type="button" class="tab-btn ${t.id === activeTab ? 'active' : ''}" data-tab="${t.id}">${icon(t.icon, 'icon-sm')}<span>${esc(t.label)}</span></button>`).join('')}
      </div>
      <div data-w-body></div>
    </div>
  `;

  const tabBar = container.querySelector('[data-w-tabs]');
  const bodyEl = container.querySelector('[data-w-body]');

  tabBar.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      tabBar.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === activeTab));
      renderActiveTab();
    });
  });

  // ==================== TAB 1: DIRECTOR & ECONOMY ====================
  async function renderDirectorTab() {
    weatherPanel?.dispose();
    let liveEnv;
    bodyEl.innerHTML = `<div class="loading-line">正在加载世界导演与经济参数...</div>`;
    let cfg = {};
    try {
      const res = await api.get('/api/admin/ops/config');
      if (disposed || activeTab !== 'director') return;
      cfg = res.config || {};
      liveEnv = res.worldEnv;
    } catch (err) {
      if (!disposed) bodyEl.innerHTML = `<div class="empty-state">加载配置失败：${esc(err.message)}</div>`;
      return;
    }

    const wd = cfg.world_director || {};
    const eco = cfg.economy || { globalCoinMult: 1, globalXpMult: 1, fishingRareBonusPct: 0, byCategory: {} };
    const byCat = eco.byCategory || {};
    const pulse = wd.pulseOverride || null;
    const pulseMode = !pulse ? 'none' : (pulse.presetId ? 'preset' : 'custom');
    let selectedOtherworld = wd.otherworldMode || 'auto';
    const initialHour = wd.timeHours ?? 15.6;
    const initialPhase = getSkyPhaseMeta(initialHour);

    bodyEl.innerHTML = `
      <div class="stack">
        <div class="grid grid-2">
          <!-- Weather, Time & Otherworld -->
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">${icon('globe')} 天时气象、昼夜与里世界导演台</h3>
                <p class="card-subtitle">下发后全服在线玩家将在平滑过渡内同步切换气象与时空状态</p>
              </div>
              <button type="button" class="btn btn-xs btn-ghost" data-wd-natural>恢复自然轮转</button>
            </div>
            <div class="card-body stack-sm">
              <div class="stack-sm weather-panel" data-weather-panel></div>

              <div class="sky-slider-wrap stack-sm" style="gap:9px;">
                <div class="row-between">
                  <div class="row" style="gap:8px;">
                    <span style="font-weight:800;font-size:12.5px;">24 小时昼夜时钟</span>
                    <span class="display-num" style="font-size:26px;line-height:1;" data-wd-time-label>${fmtHour(initialHour)}</span>
                    <span class="pill ${initialPhase.pill}" data-wd-phase-pill>${esc(initialPhase.label)}</span>
                  </div>
                  <label class="switch"><input type="checkbox" data-wd-tpause ${wd.timePaused ? 'checked' : ''} /><span class="switch-track"></span><span style="font-size:12px;">暂停流动</span></label>
                </div>
                <input type="range" class="sky-slider" min="0" max="23.95" step="0.1" value="${initialHour}" data-wd-time />
                <div class="row" style="gap:6px;">
                  <button type="button" class="btn btn-xs btn-ghost" data-preset-hour="6.5">日出 06:30</button>
                  <button type="button" class="btn btn-xs btn-ghost" data-preset-hour="12.0">正午 12:00</button>
                  <button type="button" class="btn btn-xs btn-ghost" data-preset-hour="17.8">日落 17:48</button>
                  <button type="button" class="btn btn-xs btn-ghost" data-preset-hour="21.0">夜景 21:00</button>
                </div>
              </div>

              <div class="form-grid">
                <div class="field">
                  <label class="field-label">完整 24h 周期秒数（默认 2880s）</label>
                  <input type="number" class="input" data-wd-cycle value="${wd.cycleDurationSec || 2880}" min="60" max="86400" />
                </div>
                <div class="field">
                  <label class="field-label">里世界异变模式 (otherworldMode)</label>
                  <div class="seg-control" data-wd-ow-seg>
                    <button type="button" class="seg-btn ${selectedOtherworld === 'auto' ? 'active' : ''}" data-ow-val="auto">自动整点</button>
                    <button type="button" class="seg-btn is-danger ${selectedOtherworld === 'force_on' ? 'active' : ''}" data-ow-val="force_on">强制开启</button>
                    <button type="button" class="seg-btn ${selectedOtherworld === 'force_off' ? 'active' : ''}" data-ow-val="force_off">强制关闭</button>
                  </div>
                </div>
              </div>

              <!-- City Pulse Override -->
              <div style="padding:12px 14px;border-radius:12px;background:var(--lz-surface-soft);border:2px solid var(--adm-border);" class="stack-sm">
                <div class="row-between">
                  <span style="font-weight:900;font-size:13px;">${icon('spark', 'icon-sm')} 全城热潮事件覆写 (CityPulse)</span>
                  <select class="select select-sm" style="width:158px;" data-pulse-mode>
                    <option value="none" ${pulseMode === 'none' ? 'selected' : ''}>自然 15 分钟轮换</option>
                    <option value="preset" ${pulseMode === 'preset' ? 'selected' : ''}>锁定 4 大预设活动</option>
                    <option value="custom" ${pulseMode === 'custom' ? 'selected' : ''}>自定义临时热潮</option>
                  </select>
                </div>

                <div data-pulse-preset-box style="display:${pulseMode === 'preset' ? '' : 'none'};">
                  <div class="form-grid">
                    <div class="field">
                      <label class="field-label">选择预设热潮</label>
                      <select class="select select-sm" data-pulse-preset-id>
                        ${PULSE_PRESETS.map((p) => `<option value="${p.id}" ${pulse?.presetId === p.id ? 'selected' : ''}>${esc(p.name)} (×${p.mult})</option>`).join('')}
                      </select>
                    </div>
                    <div class="field">
                      <label class="field-label">持续分钟数 (0=永久锁定)</label>
                      <input type="number" class="input input-sm" data-pulse-preset-mins value="30" min="0" max="1440" />
                    </div>
                  </div>
                </div>

                <div data-pulse-custom-box style="display:${pulseMode === 'custom' ? '' : 'none'};" class="form-grid">
                  <div class="field">
                    <label class="field-label">活动名称</label>
                    <input type="text" class="input input-sm" data-pc-name value="${esc(pulse?.name || '周末柳州全城双倍嘉年华')}" />
                  </div>
                  <div class="field">
                    <label class="field-label">焦点商圈</label>
                    <input type="text" class="input input-sm" data-pc-area value="${esc(pulse?.area || '风情港')}" />
                  </div>
                  <div class="field">
                    <label class="field-label">收益倍率</label>
                    <input type="number" class="input input-sm" step="0.1" min="1" max="5" data-pc-mult value="${Number(pulse?.bonusMult) || 2.0}" />
                  </div>
                  <div class="field">
                    <label class="field-label">持续分钟数</label>
                    <input type="number" class="input input-sm" min="5" max="1440" data-pc-mins value="60" />
                  </div>
                </div>
              </div>

              <div class="row" style="justify-content:flex-end;padding-top:6px;">
                <button type="button" class="btn btn-primary" data-wd-apply>${icon('broadcast', 'icon-sm')} 应用并全服广播天时配置</button>
              </div>
            </div>
          </div>

          <!-- Economy & Gameplay Multipliers -->
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">${icon('coin')} 经济系统与 8 项玩法收益倍率</h3>
                <p class="card-subtitle">实时调控全服柳币/经验产出、垂钓稀有鱼爆率及分项玩法收益</p>
              </div>
              <button type="button" class="btn btn-xs btn-ghost" data-eco-reset>恢复 1.0x 默认</button>
            </div>
            <div class="card-body stack-sm">
              <div class="form-grid-3">
                <div class="flag-item" style="flex-direction:column;align-items:stretch;gap:7px;">
                  <div class="row-between" style="flex-wrap:nowrap;gap:6px;">
                    <span class="flag-key">全局柳币倍率</span>
                    <span class="${multBadgeClass(eco.globalCoinMult)}" data-eco-coin-badge>×${(Number(eco.globalCoinMult) || 1).toFixed(1)}</span>
                  </div>
                  <input type="number" class="input input-sm tabular" step="0.1" min="0.1" max="10" data-eco-coin value="${Number(eco.globalCoinMult) || 1}" />
                </div>
                <div class="flag-item" style="flex-direction:column;align-items:stretch;gap:7px;">
                  <div class="row-between" style="flex-wrap:nowrap;gap:6px;">
                    <span class="flag-key">全局经验倍率</span>
                    <span class="${multBadgeClass(eco.globalXpMult)}" data-eco-xp-badge>×${(Number(eco.globalXpMult) || 1).toFixed(1)}</span>
                  </div>
                  <input type="number" class="input input-sm tabular" step="0.1" min="0.1" max="10" data-eco-xp value="${Number(eco.globalXpMult) || 1}" />
                </div>
                <div class="flag-item" style="flex-direction:column;align-items:stretch;gap:7px;">
                  <div class="row-between" style="flex-wrap:nowrap;gap:6px;">
                    <span class="flag-key">稀有鱼爆率</span>
                    <span class="mult-badge ${(Number(eco.fishingRareBonusPct) || 0) > 0 ? 'boosted' : ''}" data-eco-fish-badge>+${Number(eco.fishingRareBonusPct) || 0}%</span>
                  </div>
                  <input type="number" class="input input-sm tabular" step="5" min="0" max="300" data-eco-fish value="${Number(eco.fishingRareBonusPct) || 0}" />
                </div>
              </div>

              <div class="field-label" style="margin-top:4px;">8 项玩法分项收益倍率</div>
              <div class="form-grid" style="gap:10px;">
                ${ECONOMY_CATEGORIES.map((c) => {
                  const val = Number(byCat[c.key] ?? 1);
                  return `
                    <div class="flag-item" style="flex-direction:column;align-items:stretch;gap:7px;">
                      <div class="row-between">
                        <span class="flag-name">${esc(c.label)}</span>
                        <div class="row" style="gap:6px;">
                          <span class="${multBadgeClass(val)}" data-cat-badge="${c.key}">×${val.toFixed(1)}</span>
                          <input type="number" class="input input-sm mono" style="width:66px;text-align:right;" step="0.1" min="0.1" max="10" value="${val}" data-cat-num="${c.key}" />
                        </div>
                      </div>
                      <input type="range" min="0.5" max="5" step="0.1" value="${Math.min(5, Math.max(0.5, val))}" data-cat-range="${c.key}" style="accent-color:#14181f;" />
                    </div>
                  `;
                }).join('')}
              </div>

              <div class="row" style="justify-content:flex-end;margin-top:auto;padding-top:10px;border-top:2px solid var(--adm-border);">
                <button type="button" class="btn btn-primary" data-eco-save>${icon('check', 'icon-sm')} 保存并下发全服经济倍率</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    weatherPanel = mountWeatherPanel(bodyEl.querySelector('[data-weather-panel]'),
      liveEnv || wd, hasPermission(ctx.admin, 'world'));

    // Wire Otherworld segmented control
    bodyEl.querySelectorAll('[data-ow-val]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedOtherworld = btn.dataset.owVal;
        bodyEl.querySelectorAll('[data-ow-val]').forEach((b) => b.classList.toggle('active', b.dataset.owVal === selectedOtherworld));
      });
    });

    // Wire 24h sky-gradient time slider
    const timeSlider = bodyEl.querySelector('[data-wd-time]');
    const timeLabel = bodyEl.querySelector('[data-wd-time-label]');
    const phasePill = bodyEl.querySelector('[data-wd-phase-pill]');
    const syncClock = () => {
      const h = Number(timeSlider.value);
      timeLabel.textContent = fmtHour(h);
      const pm = getSkyPhaseMeta(h);
      phasePill.className = `pill ${pm.pill}`;
      phasePill.textContent = pm.label;
    };
    timeSlider.addEventListener('input', syncClock);
    bodyEl.querySelectorAll('[data-preset-hour]').forEach((btn) => {
      btn.addEventListener('click', () => {
        timeSlider.value = btn.dataset.presetHour;
        syncClock();
      });
    });

    const pModeSel = bodyEl.querySelector('[data-pulse-mode]');
    const pPresetBox = bodyEl.querySelector('[data-pulse-preset-box]');
    const pCustomBox = bodyEl.querySelector('[data-pulse-custom-box]');
    pModeSel.addEventListener('change', () => {
      pPresetBox.style.display = pModeSel.value === 'preset' ? '' : 'none';
      pCustomBox.style.display = pModeSel.value === 'custom' ? '' : 'none';
    });

    bodyEl.querySelector('[data-wd-natural]').addEventListener('click', async () => {
      try {
        await api.put('/api/admin/world/env', {
          weatherId: null,
          weatherLocked: false,
          timeHours: null,
          timePaused: false,
          cycleDurationSec: 2880,
          otherworldMode: 'auto',
          pulseOverride: null,
        });
        toast('已恢复自然昼夜、天气与热潮轮换', 'success');
        renderDirectorTab();
      } catch (err) { toast(err.message, 'error'); }
    });

    bodyEl.querySelector('[data-wd-apply]').addEventListener('click', async () => {
      let pulseOverride = null;
      if (pModeSel.value === 'preset') {
        const presetId = bodyEl.querySelector('[data-pulse-preset-id]').value;
        const mins = Number(bodyEl.querySelector('[data-pulse-preset-mins]').value) || 0;
        pulseOverride = { presetId, endsAtMs: mins > 0 ? Date.now() + mins * 60000 : 0 };
      } else if (pModeSel.value === 'custom') {
        const name = bodyEl.querySelector('[data-pc-name]').value.trim() || '全城狂欢活动';
        const area = bodyEl.querySelector('[data-pc-area]').value.trim() || '柳州全城';
        const mult = Math.max(1, Number(bodyEl.querySelector('[data-pc-mult]').value) || 1.5);
        const mins = Math.max(1, Number(bodyEl.querySelector('[data-pc-mins]').value) || 60);
        pulseOverride = {
          id: `custom_${Date.now().toString(36)}`,
          name,
          area,
          badge: '官方特惠',
          subtitle: `${area}限时活动 · 全玩法收益 ×${mult}`,
          bonusMult: mult,
          bonusLabel: `全玩法 ×${mult}`,
          bonusCategories: ['stall', 'fishing', 'ringtoss', 'riverrush', 'speedtrap', 'drift', 'explore', 'boardgames'],
          x: -450,
          y: 0,
          z: 440,
          endsAtMs: Date.now() + mins * 60000,
        };
      }

      try {
        const response = await api.put('/api/admin/world/env', {
          ...weatherPanel.patch(),
          timeHours: Number(timeSlider.value),
          timePaused: bodyEl.querySelector('[data-wd-tpause]').checked,
          cycleDurationSec: Number(bodyEl.querySelector('[data-wd-cycle]').value) || 2880,
          otherworldMode: selectedOtherworld,
          pulseOverride,
        });
        weatherPanel.receive(response.worldEnv, true);
        toast('世界天时气象与热潮已广播至全服', 'success');
      } catch (err) { toast(err.message, 'error'); }
    });

    // Sync global + category multiplier badges
    const syncGlobalBadges = () => {
      const cv = Number(bodyEl.querySelector('[data-eco-coin]').value) || 1;
      const xv = Number(bodyEl.querySelector('[data-eco-xp]').value) || 1;
      const fv = Number(bodyEl.querySelector('[data-eco-fish]').value) || 0;
      const cb = bodyEl.querySelector('[data-eco-coin-badge]');
      const xb = bodyEl.querySelector('[data-eco-xp-badge]');
      const fb = bodyEl.querySelector('[data-eco-fish-badge]');
      cb.className = multBadgeClass(cv); cb.textContent = `×${cv.toFixed(1)}`;
      xb.className = multBadgeClass(xv); xb.textContent = `×${xv.toFixed(1)}`;
      fb.className = `mult-badge ${fv > 0 ? 'boosted' : ''}`; fb.textContent = `+${fv}%`;
    };
    bodyEl.querySelector('[data-eco-coin]').addEventListener('input', syncGlobalBadges);
    bodyEl.querySelector('[data-eco-xp]').addEventListener('input', syncGlobalBadges);
    bodyEl.querySelector('[data-eco-fish]').addEventListener('input', syncGlobalBadges);

    ECONOMY_CATEGORIES.forEach((c) => {
      const numEl = bodyEl.querySelector(`[data-cat-num="${c.key}"]`);
      const rngEl = bodyEl.querySelector(`[data-cat-range="${c.key}"]`);
      const badgeEl = bodyEl.querySelector(`[data-cat-badge="${c.key}"]`);
      const updateBadge = (val) => {
        const n = Number(val) || 1;
        badgeEl.className = multBadgeClass(n);
        badgeEl.textContent = `×${n.toFixed(1)}`;
      };
      rngEl.addEventListener('input', () => {
        numEl.value = rngEl.value;
        updateBadge(rngEl.value);
      });
      numEl.addEventListener('input', () => {
        const v = Number(numEl.value);
        if (Number.isFinite(v)) {
          rngEl.value = String(Math.min(5, Math.max(0.5, v)));
          updateBadge(v);
        }
      });
    });

    bodyEl.querySelector('[data-eco-reset]').addEventListener('click', () => {
      bodyEl.querySelector('[data-eco-coin]').value = '1';
      bodyEl.querySelector('[data-eco-xp]').value = '1';
      bodyEl.querySelector('[data-eco-fish]').value = '0';
      syncGlobalBadges();
      ECONOMY_CATEGORIES.forEach((c) => {
        bodyEl.querySelector(`[data-cat-num="${c.key}"]`).value = '1';
        bodyEl.querySelector(`[data-cat-range="${c.key}"]`).value = '1';
        const b = bodyEl.querySelector(`[data-cat-badge="${c.key}"]`);
        b.className = 'mult-badge';
        b.textContent = '×1.0';
      });
    });

    bodyEl.querySelector('[data-eco-save]').addEventListener('click', async () => {
      const nextByCat = {};
      ECONOMY_CATEGORIES.forEach((c) => {
        nextByCat[c.key] = Math.max(0.1, Number(bodyEl.querySelector(`[data-cat-num="${c.key}"]`).value) || 1);
      });
      try {
        await api.put('/api/admin/world/economy', {
          globalCoinMult: Math.max(0.1, Number(bodyEl.querySelector('[data-eco-coin]').value) || 1),
          globalXpMult: Math.max(0.1, Number(bodyEl.querySelector('[data-eco-xp]').value) || 1),
          fishingRareBonusPct: Math.max(0, Number(bodyEl.querySelector('[data-eco-fish]').value) || 0),
          byCategory: nextByCat,
        });
        toast('全服经济与玩法倍率已生效', 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  // ==================== TAB 2: DYNAMIC TREASURES ====================
  async function renderTreasuresTab() {
    bodyEl.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon('compass')} 限时全城寻宝宝箱管理</h3>
            <p class="card-subtitle">投放或下架后即时通过 WebSocket 在 3D 柳州城中刷新寻宝胶囊与雷达指引</p>
          </div>
          <button type="button" class="btn btn-sm btn-primary" data-tr-new>${icon('plus', 'icon-sm')} 投放新宝箱</button>
        </div>
        <div data-tr-table><div class="loading-line">加载宝箱列表...</div></div>
      </div>
    `;
    bodyEl.querySelector('[data-tr-new]').addEventListener('click', () => openTreasureModal(null));
    await loadTreasures();
  }

  async function loadTreasures() {
    const wrap = bodyEl.querySelector('[data-tr-table]');
    if (!wrap) return;
    try {
      const res = await api.get('/api/admin/world/treasures');
      const items = res.items || [];
      if (!items.length) {
        wrap.innerHTML = `<div class="empty-state">暂无限时动态宝箱，点击右上角即可全城空投</div>`;
        return;
      }
      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>宝箱名称 / 商圈</th><th>3D 坐标 (X, Y, Z)</th><th>奖励柳币</th><th>生效时段</th><th>状态</th><th style="text-align:right;">操作</th></tr></thead>
            <tbody>
              ${items.map((t) => `
                <tr>
                  <td><strong>${esc(t.title)}</strong> <span class="pill pill-info">${esc(t.district)}</span></td>
                  <td><span class="lz-kbd light">${Math.round(t.x)}, ${Math.round(t.y)}, ${Math.round(t.z)}</span></td>
                  <td>${coinPill(t.coins)}</td>
                  <td style="font-size:12px;" class="tabular">
                    <div>起：${t.startsAt ? fmtTime(t.startsAt, { short: true }) : '立即'}</div>
                    <div>止：${t.endsAt ? fmtTime(t.endsAt, { short: true }) : '长期'}</div>
                  </td>
                  <td>${t.active ? '<span class="pill pill-success">投放中</span>' : '<span class="pill pill-neutral">已下架</span>'}</td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button type="button" class="btn btn-xs btn-ghost" data-tr-edit="${esc(t.id)}">编辑</button>
                    <button type="button" class="btn btn-xs btn-danger-soft" data-tr-del="${esc(t.id)}">删除</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
      wrap.querySelectorAll('[data-tr-edit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = items.find((x) => x.id === btn.dataset.trEdit);
          if (item) openTreasureModal(item);
        });
      });
      wrap.querySelectorAll('[data-tr-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({ title: '删除宝箱', message: '删除后全服玩家地图将立即移除该宝箱，确定继续？', danger: true, confirmLabel: '删除' });
          if (!ok) return;
          try {
            await api.del(`/api/admin/world/treasures/${encodeURIComponent(btn.dataset.trDel)}`);
            toast('宝箱已删除并同步', 'success');
            loadTreasures();
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载失败：${esc(err.message)}</div>`;
    }
  }

  function openTreasureModal(existing) {
    const t = existing || { title: '周末空投金箱', district: '风情港', x: -450, y: 0, z: 440, coins: 500, active: true, startsAt: 0, endsAt: 0 };
    openModal({
      title: existing ? '编辑限时宝箱' : '全城空投限时寻宝宝箱',
      wide: true,
      bodyHtml: `
        <form class="form-grid" data-tr-form>
          <div class="field col-span-2">
            <label class="field-label">快捷填充柳州地标坐标</label>
            <div class="chip-grid">
              ${TREASURE_ANCHORS.map((a, idx) => `<button type="button" class="btn btn-xs btn-ghost" data-tr-anchor="${idx}">${esc(a.label)}</button>`).join('')}
            </div>
          </div>
          <div class="field">
            <label class="field-label">宝箱名称</label>
            <input type="text" class="input" name="title" required value="${esc(t.title)}" />
          </div>
          <div class="field">
            <label class="field-label">所属商圈</label>
            <input type="text" class="input" name="district" value="${esc(t.district)}" />
          </div>
          <div class="field">
            <label class="field-label">坐标 X</label>
            <input type="number" step="0.5" class="input mono" name="x" value="${t.x}" />
          </div>
          <div class="field">
            <label class="field-label">坐标 Z</label>
            <input type="number" step="0.5" class="input mono" name="z" value="${t.z}" />
          </div>
          <div class="field">
            <label class="field-label">高度偏移 Y (0=自动贴地)</label>
            <input type="number" step="0.5" class="input mono" name="y" value="${t.y}" />
          </div>
          <div class="field">
            <label class="field-label">奖励柳币 (coins)</label>
            <input type="number" class="input tabular" name="coins" min="1" max="1000000" value="${t.coins}" />
          </div>
          <div class="field">
            <label class="field-label">开始时间（留空立即）</label>
            <input type="datetime-local" class="input" name="startsAt" value="${toDatetimeLocalValue(t.startsAt)}" />
          </div>
          <div class="field">
            <label class="field-label">结束时间（留空长期）</label>
            <input type="datetime-local" class="input" name="endsAt" value="${toDatetimeLocalValue(t.endsAt)}" />
          </div>
          <div class="col-span-2">
            <label class="switch success"><input type="checkbox" name="active" ${t.active ? 'checked' : ''} /><span class="switch-track"></span><span>立即启用投放</span></label>
          </div>
        </form>
      `,
      footerHtml: `<button type="button" class="btn btn-ghost" data-modal-close>取消</button><button type="button" class="btn btn-primary" data-tr-submit>保存并全服同步</button>`,
      onMount: ({ el, close }) => {
        const form = el.querySelector('[data-tr-form]');
        el.querySelectorAll('[data-tr-anchor]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const a = TREASURE_ANCHORS[Number(btn.dataset.trAnchor)];
            form.querySelector('[name="district"]').value = a.district;
            form.querySelector('[name="x"]').value = String(a.x);
            form.querySelector('[name="y"]').value = String(a.y);
            form.querySelector('[name="z"]').value = String(a.z);
          });
        });
        el.querySelector('[data-tr-submit]').addEventListener('click', async () => {
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          const payload = {
            title: String(fd.get('title') || '').trim(),
            district: String(fd.get('district') || '').trim(),
            x: Number(fd.get('x')) || 0,
            y: Number(fd.get('y')) || 0,
            z: Number(fd.get('z')) || 0,
            coins: Math.max(1, Math.floor(Number(fd.get('coins')) || 200)),
            startsAt: fromDatetimeLocalValue(fd.get('startsAt')),
            endsAt: fromDatetimeLocalValue(fd.get('endsAt')),
            active: fd.get('active') === 'on',
          };
          try {
            if (existing) await api.put(`/api/admin/world/treasures/${encodeURIComponent(existing.id)}`, payload);
            else await api.post('/api/admin/world/treasures', payload);
            toast('限时寻宝宝箱已同步全服', 'success');
            close();
            loadTreasures();
          } catch (err) { toast(err.message, 'error'); }
        });
      },
    });
  }

  // ==================== TAB 2B: CITY 3D RED PACKET RAIN ====================
  async function renderRedPacketsTab() {
    bodyEl.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon('spark')} 全城 3D 红包雨投放（官方活动 / 品牌冠名专属）</h3>
            <p class="card-subtitle">仅限运营后台统一投放：下发后全服在线玩家即时看到 3D 迎客桌与漂浮红包雨，走近或按 F 即可拼手气抢柳币与幸运 Buff</p>
          </div>
          <div class="row" style="gap:8px;">
            <button type="button" class="btn btn-sm btn-ghost" data-rp-refresh>刷新状态</button>
            <button type="button" class="btn btn-sm btn-primary" data-rp-new>${icon('plus', 'icon-sm')} 投放 3D 红包雨</button>
          </div>
        </div>
        <div data-rp-table><div class="loading-line">加载进行中的红包雨...</div></div>
      </div>
    `;
    bodyEl.querySelector('[data-rp-refresh]').addEventListener('click', () => loadRedPackets());
    bodyEl.querySelector('[data-rp-new]').addEventListener('click', () => openRedPacketModal());
    await loadRedPackets();
  }

  async function loadRedPackets() {
    const wrap = bodyEl.querySelector('[data-rp-table]');
    if (!wrap) return;
    try {
      const res = await api.get('/api/admin/world/red-packets');
      const items = res.items || [];
      if (!items.length) {
        wrap.innerHTML = `<div class="empty-state">当前没有进行中的全城 3D 红包雨，点击右上角「投放 3D 红包雨」即可立即全服空降</div>`;
        return;
      }
      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>冠名署名 / 商圈</th><th>祝福语 / 活动文案</th><th>剩余份数</th><th>剩余 / 总额</th><th>幸运 Buff</th><th>到期时间</th><th style="text-align:right;">操作</th></tr></thead>
            <tbody>
              ${items.map((rp) => `
                <tr>
                  <td><strong>${esc(rp.sponsorNick || '官方运营组')}</strong> <span class="pill pill-info">${esc(rp.district || '百里柳江')}</span></td>
                  <td>${esc(rp.message || '')}</td>
                  <td class="tabular"><strong>${fmtNum(rp.remainingCount)}</strong> / ${fmtNum(rp.totalCount)}</td>
                  <td class="tabular">${coinPill(rp.remainingAmount ?? 0)} <span style="opacity:.65;font-size:12px;">/ ¥${fmtNum(rp.totalAmount ?? 0)}</span></td>
                  <td><span class="pill pill-success">${esc(rp.buffLabel || '无')} (${fmtNum(rp.buffSec || 0)}s)</span></td>
                  <td style="font-size:12px;" class="tabular">${rp.expiresAt ? fmtTime(rp.expiresAt, { short: true }) : '-'}</td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button type="button" class="btn btn-xs btn-danger-soft" data-rp-del="${esc(rp.id)}">提前收回</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
      wrap.querySelectorAll('[data-rp-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: '提前收回红包雨',
            message: '收回后全服玩家街头未抢完的 3D 红包将立即消失，确定继续？',
            danger: true,
            confirmLabel: '立即收回',
          });
          if (!ok) return;
          try {
            await api.del(`/api/admin/world/red-packets/${encodeURIComponent(btn.dataset.rpDel)}`);
            toast('已收回该波红包雨并同步全服', 'success');
            loadRedPackets();
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载失败：${esc(err.message)}</div>`;
    }
  }

  function openRedPacketModal() {
    openModal({
      title: '全城空降 3D 福利红包雨',
      wide: true,
      bodyHtml: `
        <form class="form-grid" data-rp-form>
          <div class="field col-span-2">
            <label class="field-label">
              <span>投放地标（点击快捷填充，或勾选下方「全城 7 大地标齐发」）</span>
              <label class="switch success"><input type="checkbox" name="allLandmarks" data-rp-all /><span class="switch-track"></span><span style="font-size:12px;">全城 7 大地标齐发</span></label>
            </label>
            <div class="chip-grid" data-rp-anchors>
              ${TREASURE_ANCHORS.map((a, idx) => `<button type="button" class="btn btn-xs btn-ghost" data-rp-anchor="${idx}">${esc(a.label)}</button>`).join('')}
            </div>
          </div>
          <div class="field">
            <label class="field-label">冠名方 / 署名（官方或合作商家名）</label>
            <input type="text" class="input" name="sponsorNick" required maxlength="24" value="官方运营组" />
          </div>
          <div class="field">
            <label class="field-label">所属商圈名称</label>
            <input type="text" class="input" name="district" maxlength="24" value="风情港亲水广场" />
          </div>
          <div class="field col-span-2">
            <label class="field-label">祝福语 / 品牌宣传语（最多 32 字）</label>
            <input type="text" class="input" name="message" required maxlength="32" value="官方周末宠粉红包雨，全城一起嗦粉！" />
          </div>
          <div class="field" data-rp-coord-field>
            <label class="field-label">坐标 X</label>
            <input type="number" step="0.5" class="input mono" name="x" value="-446" />
          </div>
          <div class="field" data-rp-coord-field>
            <label class="field-label">坐标 Z</label>
            <input type="number" step="0.5" class="input mono" name="z" value="488" />
          </div>
          <div class="field">
            <label class="field-label">单点红包份数 (1~40)</label>
            <input type="number" class="input tabular" name="count" min="1" max="40" value="15" />
          </div>
          <div class="field">
            <label class="field-label">单点总额柳币</label>
            <input type="number" class="input tabular" name="totalAmount" min="50" max="500000" value="1500" />
          </div>
          <div class="field">
            <label class="field-label">单包最小柳币</label>
            <input type="number" class="input tabular" name="minPer" min="1" max="100000" value="30" />
          </div>
          <div class="field">
            <label class="field-label">单包最大柳币</label>
            <input type="number" class="input tabular" name="maxPer" min="1" max="100000" value="220" />
          </div>
          <div class="field">
            <label class="field-label">持续时长（秒，默认 600s = 10 分钟）</label>
            <input type="number" class="input tabular" name="ttlSec" min="60" max="3600" value="600" />
          </div>
          <div class="field">
            <label class="field-label">抢后幸运 Buff 时长（秒）</label>
            <input type="number" class="input tabular" name="buffSec" min="0" max="600" value="240" />
          </div>
          <div class="field col-span-2">
            <label class="field-label">幸运 Buff 文案</label>
            <input type="text" class="input" name="buffLabel" maxlength="28" value="官方鸿运 · 收益 +25%" />
          </div>
          <div class="col-span-2">
            <label class="switch success"><input type="checkbox" name="marquee" checked /><span class="switch-track"></span><span>同步推送全服顶部跑马灯贺电</span></label>
          </div>
        </form>
      `,
      footerHtml: `<button type="button" class="btn btn-ghost" data-modal-close>取消</button><button type="button" class="btn btn-primary" data-rp-submit>${icon('broadcast', 'icon-sm')} 立即全服空降</button>`,
      onMount: ({ el, close }) => {
        const form = el.querySelector('[data-rp-form]');
        const allChk = el.querySelector('[data-rp-all]');
        const coordFields = el.querySelectorAll('[data-rp-coord-field]');
        const syncAllToggle = () => {
          const allOn = Boolean(allChk.checked);
          coordFields.forEach((f) => { f.style.opacity = allOn ? '0.45' : '1'; });
        };
        allChk.addEventListener('change', syncAllToggle);
        el.querySelectorAll('[data-rp-anchor]').forEach((btn) => {
          btn.addEventListener('click', () => {
            allChk.checked = false;
            syncAllToggle();
            const a = TREASURE_ANCHORS[Number(btn.dataset.rpAnchor)];
            form.querySelector('[name="district"]').value = a.label;
            form.querySelector('[name="x"]').value = String(a.x);
            form.querySelector('[name="z"]').value = String(a.z);
          });
        });
        el.querySelector('[data-rp-submit]').addEventListener('click', async () => {
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          const allLandmarks = fd.get('allLandmarks') === 'on';
          const payload = {
            sponsorNick: String(fd.get('sponsorNick') || '官方运营组').trim(),
            district: String(fd.get('district') || '风情港亲水广场').trim(),
            message: String(fd.get('message') || '').trim(),
            x: Number(fd.get('x')) || -446,
            y: 0,
            z: Number(fd.get('z')) || 488,
            count: Math.max(1, Math.min(40, Math.floor(Number(fd.get('count')) || 15))),
            totalAmount: Math.max(50, Math.floor(Number(fd.get('totalAmount')) || 1500)),
            minPer: Math.max(1, Math.floor(Number(fd.get('minPer')) || 30)),
            maxPer: Math.max(1, Math.floor(Number(fd.get('maxPer')) || 220)),
            ttlSec: Math.max(60, Math.min(3600, Math.floor(Number(fd.get('ttlSec')) || 600))),
            buffSec: Math.max(0, Math.min(600, Math.floor(Number(fd.get('buffSec')) || 240))),
            buffLabel: String(fd.get('buffLabel') || '官方鸿运 · 收益 +25%').trim(),
            marquee: fd.get('marquee') === 'on',
          };
          if (allLandmarks) {
            payload.spots = TREASURE_ANCHORS.map((a) => ({ district: a.label, x: a.x, y: a.y, z: a.z }));
          }
          try {
            const res = await api.post('/api/admin/world/red-packets', payload);
            const n = Array.isArray(res.drops) ? res.drops.length : 1;
            toast(`已向全服空降 ${n} 处 3D 福利红包雨！`, 'success');
            close();
            loadRedPackets();
          } catch (err) { toast(err.message, 'error'); }
        });
      },
    });
  }

  // ==================== TAB 3: LEADERBOARDS & SEASON SETTLEMENT ====================
  function renderLeaderboardsTab() {
    const curBoard = LEADERBOARD_BOARDS.find((b) => b.id === lbState.boardId) || LEADERBOARD_BOARDS[0];
    bodyEl.innerHTML = `
      <div class="stack">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('trophy')} 7 大全城排行榜治理与防作弊</h3>
              <p class="card-subtitle">按榜单/周期检视异常成绩、清除并拉黑防复活、一键赛季发奖与结算归档</p>
            </div>
            <div class="row" style="gap:8px;">
              <select class="select select-sm" style="width:214px;" data-lb-board>
                ${LEADERBOARD_BOARDS.map((b) => `<option value="${b.id}" ${lbState.boardId === b.id ? 'selected' : ''}>${esc(b.label)}</option>`).join('')}
              </select>
              <select class="select select-sm" style="width:184px;display:${curBoard.hasSubKey ? '' : 'none'};" data-lb-sub>
                ${SPEED_TRAP_SUBKEYS.map((s) => `<option value="${s.id}" ${lbState.subKey === s.id ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
              </select>
              <select class="select select-sm" style="width:116px;" data-lb-period>
                <option value="all" ${lbState.periodKey === 'all' ? 'selected' : ''}>总榜 (all)</option>
                <option value="weekly" ${lbState.periodKey === 'weekly' ? 'selected' : ''}>本周榜</option>
              </select>
              <button type="button" class="btn btn-sm btn-primary" data-lb-settle>${icon('crown', 'icon-sm')} 手动赛季结算</button>
            </div>
          </div>
          <div data-lb-table><div class="loading-line">加载榜单数据...</div></div>
        </div>

        <div class="grid grid-2">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">${icon('shield', 'icon-sm')} 防复活剔除黑名单</h3>
              <button type="button" class="btn btn-xs btn-ghost" data-ex-refresh>刷新</button>
            </div>
            <div data-lb-exclusions><div class="loading-line">加载黑名单...</div></div>
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">${icon('trophy', 'icon-sm')} 历史赛季结算归档</h3>
              <button type="button" class="btn btn-xs btn-ghost" data-se-refresh>刷新</button>
            </div>
            <div data-lb-seasons><div class="loading-line">加载结算归档...</div></div>
          </div>
        </div>
      </div>
    `;

    const boardSel = bodyEl.querySelector('[data-lb-board]');
    const subSel = bodyEl.querySelector('[data-lb-sub]');
    const periodSel = bodyEl.querySelector('[data-lb-period]');

    const reloadBoard = () => {
      lbState.boardId = boardSel.value;
      lbState.subKey = subSel.value;
      lbState.periodKey = periodSel.value;
      const b = LEADERBOARD_BOARDS.find((x) => x.id === lbState.boardId);
      subSel.style.display = b?.hasSubKey ? '' : 'none';
      loadLeaderboardEntries();
      loadExclusions();
      loadSeasons();
    };

    boardSel.addEventListener('change', reloadBoard);
    subSel.addEventListener('change', reloadBoard);
    periodSel.addEventListener('change', reloadBoard);
    bodyEl.querySelector('[data-ex-refresh]').addEventListener('click', loadExclusions);
    bodyEl.querySelector('[data-se-refresh]').addEventListener('click', loadSeasons);
    bodyEl.querySelector('[data-lb-settle]').addEventListener('click', openSettleModal);

    loadLeaderboardEntries();
    loadExclusions();
    loadSeasons();
  }

  async function loadLeaderboardEntries() {
    const wrap = bodyEl.querySelector('[data-lb-table]');
    if (!wrap) return;
    const b = LEADERBOARD_BOARDS.find((x) => x.id === lbState.boardId) || LEADERBOARD_BOARDS[0];
    try {
      const res = await api.get('/api/admin/leaderboards', {
        boardId: lbState.boardId,
        subKey: b.hasSubKey ? lbState.subKey : '',
        periodKey: lbState.periodKey,
        limit: 50,
      });
      if (disposed || activeTab !== 'leaderboards') return;
      const items = res.items || [];
      lbState.resolvedPeriod = res.periodKey || lbState.periodKey;
      if (!items.length) {
        wrap.innerHTML = `<div class="empty-state">当前榜单周期 (${esc(lbState.resolvedPeriod)}) 暂无上榜成绩</div>`;
        return;
      }
      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>排名</th><th>市民 / 桂B编号</th><th>成绩 (${esc(b.unit)})</th><th>更新时间</th><th style="text-align:right;">治理操作</th></tr></thead>
            <tbody>
              ${items.map((r) => {
                const medalCls = r.rank === 1 ? 'r1' : r.rank === 2 ? 'r2' : r.rank === 3 ? 'r3' : '';
                return `
                  <tr>
                    <td>
                      <span class="rank-medal ${medalCls}">
                        ${r.rank === 1 ? icon('crown', 'icon-sm') : ''}#${r.rank}
                      </span>
                    </td>
                    <td>
                      <div class="row" style="gap:6px;">
                        <strong>${esc(r.nick)}</strong>
                        ${citizenKbd(r.residentNo)}
                      </div>
                      <div class="mono" style="font-size:11px;color:var(--adm-text-muted);margin-top:2px;">${esc(r.userId)}</div>
                    </td>
                    <td>
                      <span class="display-num" style="font-size:22px;">${b.id === 'river_rush' ? Number(r.score).toFixed(2) : fmtNum(r.score)}</span>
                      <span style="font-size:11.5px;color:var(--adm-text-muted);font-weight:700;margin-left:3px;">${esc(b.unit)}</span>
                    </td>
                    <td class="tabular" style="font-size:12px;">${fmtTime(r.updatedAt, { short: true })}</td>
                    <td style="text-align:right;white-space:nowrap;">
                      <button type="button" class="btn btn-xs btn-warning-soft" data-lb-remove="${esc(r.userId)}" data-nick="${esc(r.nick)}" data-ban="0">清除并防复活</button>
                      <button type="button" class="btn btn-xs btn-danger-soft" data-lb-remove="${esc(r.userId)}" data-nick="${esc(r.nick)}" data-ban="1">清除+全榜拉黑</button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;

      wrap.querySelectorAll('[data-lb-remove]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const userId = btn.dataset.lbRemove;
          const nick = btn.dataset.nick;
          const banUser = btn.dataset.ban === '1';
          const ok = await confirmDialog({
            title: banUser ? '清除成绩并全榜拉黑' : '清除成绩并加入防复活名单',
            message: banUser
              ? `将清除「${nick}」全部榜单成绩并永久禁止其再上任何排行榜，确定执行？`
              : `将清除「${nick}」在当前榜单的成绩并写入防复活黑名单（存档回传/重启均不会复活），确定执行？`,
            danger: true,
            confirmLabel: '确认清除',
          });
          if (!ok) return;
          try {
            await api.del('/api/admin/leaderboards/entry', {
              boardId: lbState.boardId,
              subKey: b.hasSubKey ? lbState.subKey : '',
              periodKey: lbState.resolvedPeriod || lbState.periodKey,
              userId,
              reason: banUser ? '作弊异常全榜拉黑' : '管理员清理异常榜单记录',
              banUser,
            });
            toast('已清理成绩并广播榜单刷新', 'success');
            loadLeaderboardEntries();
            loadExclusions();
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载榜单失败：${esc(err.message)}</div>`;
    }
  }

  async function loadExclusions() {
    const wrap = bodyEl.querySelector('[data-lb-exclusions]');
    if (!wrap) return;
    try {
      const res = await api.get('/api/admin/leaderboards/exclusions', { boardId: lbState.boardId, limit: 40 });
      const items = res.items || [];
      if (!items.length) {
        wrap.innerHTML = `<div class="empty-state" style="padding:20px;">当前榜单无防复活黑名单</div>`;
        return;
      }
      wrap.innerHTML = `
        <table class="table">
          <thead><tr><th>玩家</th><th>周期 / 原因</th><th style="text-align:right;">操作</th></tr></thead>
          <tbody>
            ${items.map((x) => `
              <tr>
                <td><strong>${esc(x.nick)}</strong><div class="mono" style="font-size:11px;color:var(--adm-text-muted);">${esc(x.userId)}</div></td>
                <td style="font-size:12px;"><span class="pill pill-neutral">${esc(x.periodKey)}</span> ${esc(x.reason)}</td>
                <td style="text-align:right;"><button type="button" class="btn btn-xs btn-ghost" data-unex-uid="${esc(x.userId)}" data-unex-sub="${esc(x.subKey)}" data-unex-per="${esc(x.periodKey)}">移除限制</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
      wrap.querySelectorAll('[data-unex-uid]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await api.del('/api/admin/leaderboards/exclusions', {
              boardId: lbState.boardId,
              subKey: btn.dataset.unexSub,
              periodKey: btn.dataset.unexPer,
              userId: btn.dataset.unexUid,
            });
            toast('已移出防复活黑名单', 'success');
            loadExclusions();
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载失败：${esc(err.message)}</div>`;
    }
  }

  async function loadSeasons() {
    const wrap = bodyEl.querySelector('[data-lb-seasons]');
    if (!wrap) return;
    try {
      const res = await api.get('/api/admin/leaderboards/seasons', { boardId: lbState.boardId, limit: 15 });
      const items = res.items || [];
      if (!items.length) {
        wrap.innerHTML = `<div class="empty-state" style="padding:20px;">暂无历史赛季结算记录</div>`;
        return;
      }
      wrap.innerHTML = `
        <table class="table">
          <thead><tr><th>赛季标题 / 周期</th><th>前 3 名领奖台</th><th>结算时间</th></tr></thead>
          <tbody>
            ${items.map((s) => `
              <tr>
                <td><strong>${esc(s.title)}</strong><div style="font-size:11.5px;color:var(--adm-text-muted);">${esc(s.periodKey)} · ${esc(s.settledBy)}</div></td>
                <td>
                  <div class="row" style="gap:5px;">
                    ${(s.topEntries || []).slice(0, 3).map((e) => `<span class="rank-medal ${e.rank === 1 ? 'r1' : e.rank === 2 ? 'r2' : 'r3'}" style="font-size:12px;height:22px;">#${e.rank} ${esc(e.nick)}</span>`).join('') || '<span class="field-help">空榜</span>'}
                  </div>
                </td>
                <td class="tabular" style="font-size:12px;">${fmtTime(s.settledAt, { short: true })}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载失败：${esc(err.message)}</div>`;
    }
  }

  function openSettleModal() {
    const b = LEADERBOARD_BOARDS.find((x) => x.id === lbState.boardId) || LEADERBOARD_BOARDS[0];
    openModal({
      title: `手动赛季结算 · ${b.label}`,
      bodyHtml: `
        <form class="stack-sm" data-settle-form>
          <div class="field">
            <label class="field-label">赛季结算归档标题</label>
            <input type="text" class="input" name="title" required value="${esc(b.label)} · ${esc(lbState.resolvedPeriod || lbState.periodKey)} 赛季结算" />
          </div>
          <div class="form-grid-3">
            <div class="field"><label class="field-label">第 1 名奖励柳币</label><input type="number" class="input" name="r1" value="5000" min="0" /></div>
            <div class="field"><label class="field-label">第 2-3 名奖励柳币</label><input type="number" class="input" name="r23" value="2500" min="0" /></div>
            <div class="field"><label class="field-label">第 4-10 名奖励柳币</label><input type="number" class="input" name="r410" value="1000" min="0" /></div>
          </div>
          <label class="switch danger" style="margin-top:6px;">
            <input type="checkbox" name="resetBoard" />
            <span class="switch-track"></span>
            <span>结算归档后清空当期榜单（开启新赛季）</span>
          </label>
        </form>
      `,
      footerHtml: `<button type="button" class="btn btn-ghost" data-modal-close>取消</button><button type="button" class="btn btn-danger" data-settle-go>确认发奖并结算</button>`,
      onMount: ({ el, close }) => {
        el.querySelector('[data-settle-go]').addEventListener('click', async () => {
          const form = el.querySelector('[data-settle-form]');
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          const resetBoard = fd.get('resetBoard') === 'on';
          const rewardRules = [
            { rankFrom: 1, rankTo: 1, label: '冠军奖励', coins: Math.max(0, Number(fd.get('r1')) || 0) },
            { rankFrom: 2, rankTo: 3, label: '亚季军奖励', coins: Math.max(0, Number(fd.get('r23')) || 0) },
            { rankFrom: 4, rankTo: 10, label: '十强奖励', coins: Math.max(0, Number(fd.get('r410')) || 0) },
          ].filter((r) => r.coins > 0);
          const payload = {
            boardId: lbState.boardId,
            subKey: b.hasSubKey ? lbState.subKey : '',
            periodKey: lbState.resolvedPeriod || lbState.periodKey,
            title: String(fd.get('title') || '').trim(),
            rewardRules,
            resetBoard,
          };
          try {
            await withHighRiskConfirm({
              title: '确认执行赛季发奖结算',
              description: `将对「${payload.title}」前 10 名自动下发系统奖励邮件${resetBoard ? '，并清空当期排行榜记录' : ''}。`,
              confirmLabel: '确认结算',
            }, async (creds) => {
              const res = await api.post('/api/admin/leaderboards/settle', { ...payload, ...creds });
              toast(`赛季结算完成！已奖励 ${fmtNum(res.rewardedUsersCount)} 人，发送 ${fmtNum(res.mailsSentCount)} 批邮件`, 'success', 5000);
              close();
              loadLeaderboardEntries();
              loadSeasons();
            });
          } catch (err) {
            if (err.code !== 'cancelled') toast(err.message, 'error');
          }
        });
      },
    });
  }

  function renderActiveTab() {
    weatherPanel?.dispose();
    if (activeTab === 'director') renderDirectorTab();
    else if (activeTab === 'treasures') renderTreasuresTab();
    else if (activeTab === 'redpackets') renderRedPacketsTab();
    else if (activeTab === 'leaderboards') renderLeaderboardsTab();
  }

  renderActiveTab();

  return {
    refresh: renderActiveTab,
    destroy: () => { disposed = true; weatherPanel?.dispose(); },
  };
}
