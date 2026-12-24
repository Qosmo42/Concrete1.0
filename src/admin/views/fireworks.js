/**
 * 《网上柳州 · 城主运营指挥台》· 城主烟花导演台 (`src/admin/views/fireworks.js`)
 *
 * 极简清爽、渐进式展开的零代码烟花演出指挥台：
 * - 顶部精简播控条：实时状态、一键开演/暂停/定时/停演、一键跳幕试看
 * - Tab 1 · 现场指挥台：左栏「打字上天」，右栏「一键震撼大招与全城 16 屏预热」
 * - Tab 2 · 剧本与排期：剧本卡片切换 + 震撼规模三档 + 独立清爽字阵清单 + 手风琴分幕条 + 可折叠高级坐标
 *
 * 严守 Anime Neo-Pop 规范，零系统 Emoji，全部使用线性 SVG。
 */
import { api } from '../api.js';
import {
  esc,
  fmtTime,
  fromDatetimeLocalValue,
  icon,
  toast,
  toDatetimeLocalValue,
} from '../ui.js';

const SHELL_OPTIONS = Object.freeze([
  { id: 'chrysanthemum', label: '变色双层大菊花' },
  { id: 'willow', label: '日本锦冠黄金垂柳' },
  { id: 'dahlia_strobe', label: '大丽花银钻闪烁' },
  { id: 'heart', label: '漫天巨型双心' },
  { id: 'fan_sweep', label: '江面扇形流光排炮' },
  { id: 'crossette', label: '子母连环爆星雨' },
  { id: 'ring', label: '交叉土星双环' },
  { id: 'spiral', label: '银河三臂螺旋' },
]);

const MUSIC_MOOD_OPTIONS = Object.freeze([
  { id: 'off', label: '仅礼炮声（无配乐）' },
  { id: 'ambient', label: '星空序曲（铺底）' },
  { id: 'festive', label: '紫荆民乐（欢快五声）' },
  { id: 'carnival', label: '千人狂欢（高燃电音）' },
  { id: 'emotional', label: '星铃抒情（字阵配乐）' },
  { id: 'epic', label: '巨鲸终幕（史诗交响）' },
]);

const ICON_OPTIONS = Object.freeze([
  { id: 'none', label: '纯文字' },
  { id: 'star_ring', label: '庆典星环' },
  { id: 'luosifen_bowl', label: '螺蛳粉碗' },
  { id: 'bauhinia', label: '五瓣洋紫荆' },
  { id: 'double_heart', label: '浪漫双爱心' },
]);

const WORD_COLOR_PRESETS = Object.freeze([
  { id: 'lime_pink', label: '青柠 × 紫荆粉', color: '#ccf73a', accentColor: '#ff8ec4' },
  { id: 'gold_red', label: '流金 × 中国红', color: '#ffd86b', accentColor: '#ff5e6c' },
  { id: 'pink_gold', label: '紫荆粉 × 暖金', color: '#ff8ec4', accentColor: '#ffd86b' },
  { id: 'cyan_lime', label: '极光蓝 × 青柠', color: '#7fe6ff', accentColor: '#ccf73a' },
]);

const PALETTE_PRESETS = Object.freeze([
  { id: 'liuzhou', label: '紫荆柳江', colors: ['#ff3698', '#2e8cff', '#00f59b', '#ffe48f', '#ff2255', '#22e8ff'] },
  { id: 'gold_rain', label: '满江锦冠金雨', colors: ['#ffe48f', '#ff9922', '#ff8a14', '#fff2c2', '#ff3698'] },
  { id: 'romantic', label: '粉金表白夜', colors: ['#ff3698', '#9c3dff', '#ffe48f', '#ff2255', '#ffd0ec'] },
  { id: 'festival', label: '赤金中国红', colors: ['#ff1f4b', '#ffe48f', '#ff7a29', '#fff0b8', '#d0ff2e'] },
  { id: 'cyber', label: '极光霓虹青', colors: ['#d0ff2e', '#00f59b', '#22e8ff', '#ff3698', '#7b5cff'] },
]);

const SCALE_TIERS = Object.freeze([
  {
    id: 'cozy',
    label: '精致小秀',
    desc: '轻柔浪漫 · 低密度',
    intensity: 0.85,
    scale: 0.9,
    heightMin: 105,
    heightMax: 175,
    widthM: 76,
  },
  {
    id: 'grand',
    label: '盛大庆典',
    desc: '双层齐射 · 饱满震撼',
    intensity: 1.2,
    scale: 1.15,
    heightMin: 120,
    heightMax: 215,
    widthM: 90,
  },
  {
    id: 'epic',
    label: '史诗巨幕（推荐）',
    desc: '200米巨炮霸屏 · 满天流光',
    intensity: 1.55,
    scale: 1.38,
    heightMin: 132,
    heightMax: 248,
    widthM: 104,
  },
]);

const WEEKDAY_LABELS = Object.freeze(['周日', '周一', '周二', '周三', '周四', '周五', '周六']);

function fmtMmSs(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function detectScaleTier(sc) {
  const s = Number(sc?.scale) || 1.25;
  if (s <= 1.0) return 'cozy';
  if (s <= 1.26) return 'grand';
  return 'epic';
}

function computeLiveStatus(activePayload, clientNowMs) {
  if (!activePayload || !activePayload.show) {
    return { badgeClass: 'pill-neutral', badgeText: '未选剧本', detail: '请先在「剧本与排期」中启用一套剧本' };
  }
  const rt = activePayload.runtime || {};
  const show = activePayload.show;
  const duration = Math.max(30, Number(show.durationSec) || 600);
  const cdSec = Number(show.script?.countdownSec ?? 10);
  const offsetDelta = (Number(activePayload.serverNowMs) || clientNowMs) - (activePayload._fetchedAtMs || clientNowMs);
  const nowMs = clientNowMs + offsetDelta;

  if (rt.mode === 'force_off' || !show.enabled) {
    return { badgeClass: 'pill-danger', badgeText: '已停演', detail: `当前剧本「${show.name}」已停止（仍可随时实时点放）` };
  }
  if (rt.mode === 'paused') {
    return { badgeClass: 'pill-warning', badgeText: `已暂停 ${fmtMmSs(rt.pausedAtSec)}`, detail: `剧本「${show.name}」已暂停` };
  }
  if (rt.mode === 'force_play' && rt.playbackStartMs > 0) {
    const elapsed = (nowMs - rt.playbackStartMs) / 1000 + (Number(rt.playbackOffsetSec) || 0);
    if (elapsed < 0) {
      return { badgeClass: 'pill-orange', badgeText: `倒计时 ${Math.max(1, Math.ceil(-elapsed))}s`, detail: `全服即将绽放 ·「${show.name}」` };
    }
    if (elapsed < duration) {
      return { badgeClass: 'pill-lime', badgeText: `全服直播中 ${fmtMmSs(elapsed)} / ${fmtMmSs(duration)}`, detail: `正在全服同步绽放 ·「${show.name}」` };
    }
    return { badgeClass: 'pill-success', badgeText: '本场已落幕', detail: `「${show.name}」播放完成，可随时再开或恢复定时` };
  }

  const startMs = Number(activePayload.effectiveStartAtMs) || 0;
  if (!startMs) {
    return { badgeClass: 'pill-info', badgeText: '手动待命', detail: `主剧本「${show.name}」已就绪，点击「立即全服开演」即可开秀` };
  }
  const diffSec = (startMs - nowMs) / 1000;
  if (diffSec > cdSec) {
    const h = Math.floor(diffSec / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    const s = Math.floor(diffSec % 60);
    return {
      badgeClass: 'pill-info',
      badgeText: `距开演 ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
      detail: `预定 ${fmtTime(startMs)} 自动开演 ·「${show.name}」`,
    };
  }
  if (diffSec > 0) {
    return { badgeClass: 'pill-orange', badgeText: `定时倒计时 ${Math.ceil(diffSec)}s`, detail: `即将自动开演 ·「${show.name}」` };
  }
  const elapsed = -diffSec;
  if (elapsed < duration) {
    return { badgeClass: 'pill-lime', badgeText: `定时直播中 ${fmtMmSs(elapsed)} / ${fmtMmSs(duration)}`, detail: `定时自动绽放中 ·「${show.name}」` };
  }
  return { badgeClass: 'pill-neutral', badgeText: '本次排期已结束', detail: `上次排期 ${fmtTime(startMs)} 已结束` };
}

export function mountFireworksView(container, ctx) {
  let disposed = false;
  let activeTab = ctx.params?.tab === 'editor' || ctx.params?.tab === 'library' ? 'plan' : 'live';
  let shows = [];
  let activePayload = null;
  let onlineCount = 0;
  let editingShow = null;
  let expandedActIndex = -1; // 默认折叠所有幕，点击才展开微调，界面极其清爽
  let selectedWordPreset = 'lime_pink';
  let liveTimer = null;

  container.innerHTML = `
    <div class="stack">
      <div class="card" data-fw-transport-card>
        <div class="card-body"><div class="loading-line">正在连接烟花导演台...</div></div>
      </div>

      <div class="tabs" data-fw-tabs>
        <button type="button" class="tab-btn ${activeTab === 'live' ? 'active' : ''}" data-tab="live">现场指挥台（即时点放与预热）</button>
        <button type="button" class="tab-btn ${activeTab === 'plan' ? 'active' : ''}" data-tab="plan">剧本与排期（时间 · 字阵 · 规模）</button>
        <button type="button" class="tab-btn ${activeTab === 'economy_ops' ? 'active' : ''}" data-tab="economy_ops">市民烟花队列 &amp; 桂B靓号周拍</button>
      </div>

      <div data-fw-body></div>
    </div>
  `;

  const transportCard = container.querySelector('[data-fw-transport-card]');
  const tabBar = container.querySelector('[data-fw-tabs]');
  const bodyEl = container.querySelector('[data-fw-body]');

  function setTab(nextTab) {
    activeTab = nextTab;
    tabBar.querySelectorAll('[data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === activeTab);
    });
    renderActiveTab();
  }

  tabBar.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setTab(btn.dataset.tab));
  });

  async function loadAllData({ keepDraft = false } = {}) {
    try {
      const res = await api.get('/api/admin/fireworks/shows');
      if (disposed) return;
      shows = Array.isArray(res.shows) ? res.shows : [];
      activePayload = res.active ? { ...res.active, _fetchedAtMs: Date.now() } : null;
      onlineCount = Number(res.onlineCount) || 0;
      if (!keepDraft || !editingShow) {
        const cur =
          (editingShow && shows.find((s) => s.id === editingShow.id)) ||
          shows.find((s) => s.isActiveSlot) ||
          shows[0] ||
          null;
        editingShow = cur ? deepClone(cur) : null;
      }
      renderTransportBar();
      renderActiveTab();
    } catch (err) {
      if (!disposed) {
        transportCard.innerHTML = `<div class="card-body"><div class="empty-state">加载烟花导演台失败：${esc(err.message)}</div></div>`;
      }
    }
  }

  async function sendPlayback(action, extra = {}) {
    try {
      const res = await api.post('/api/admin/fireworks/playback', { action, ...extra });
      if (disposed) return;
      activePayload = res.active ? { ...res.active, _fetchedAtMs: Date.now() } : activePayload;
      renderTransportBar();
      const mapLabel = {
        start_now: '全服烟花大秀已启动（10 秒倒计时后绽放）',
        jump: '已跳转至指定幕次，全服玩家实时同步',
        pause: '已暂停当前进度',
        resume: '已继续绽放',
        schedule: '已切换回定时自动排期',
        stop: '已停止全服烟花大秀',
      };
      toast(mapLabel[action] || '播控指令已生效', 'success');
    } catch (err) {
      toast(`操作失败：${err.message}`, 'error');
    }
  }

  // ==================== 顶部精简播控栏 ====================
  function renderTransportBar() {
    const st = computeLiveStatus(activePayload, Date.now());
    const activeShow = activePayload?.show || null;
    const rt = activePayload?.runtime || {};
    const acts = Array.isArray(activeShow?.script?.acts) ? activeShow.script.acts : [];
    const cdSec = Math.max(0, Number(activeShow?.script?.countdownSec ?? 10));

    let offset = 0;
    const jumpBtns = [
      `<button type="button" class="btn btn-xs btn-warning-soft" data-fw-jump="${-cdSec}">试看倒计时</button>`,
    ];
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      jumpBtns.push(`<button type="button" class="btn btn-xs" data-fw-jump="${offset}">${esc(a.title || `第 ${i + 1} 幕`)}</button>`);
      offset += Math.max(15, Number(a.durationSec) || 60);
    }

    transportCard.innerHTML = `
      <div class="card-header">
        <div>
          <h3 class="card-title">${icon('spark')} ${esc(activeShow?.name || '烟花导演台')}</h3>
          <p class="card-subtitle" data-fw-status-detail>${esc(st.detail)} · 当前在线 ${onlineCount} 人</p>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="pill ${st.badgeClass}" data-fw-status-pill>${esc(st.badgeText)}</span>
          <button type="button" class="btn btn-xs" data-fw-refresh>${icon('refresh', 'icon-sm')} 刷新</button>
        </div>
      </div>
      <div class="card-body stack-sm">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <button type="button" class="btn btn-primary" data-fw-play-now>${icon('spark', 'icon-sm')} 立即全服开演</button>
          ${rt.mode === 'paused'
            ? `<button type="button" class="btn btn-success" data-fw-resume>继续播放</button>`
            : `<button type="button" class="btn" data-fw-pause>暂停</button>`}
          <button type="button" class="btn btn-ink" data-fw-schedule-mode>恢复定时排期</button>
          <button type="button" class="btn btn-danger-soft" data-fw-stop>停演</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <span style="font-size:12px;font-weight:800;opacity:0.68;">快速跳幕试看：</span>
          ${jumpBtns.join('')}
        </div>
      </div>
    `;

    transportCard.querySelector('[data-fw-refresh]')?.addEventListener('click', () => loadAllData({ keepDraft: true }));
    transportCard.querySelector('[data-fw-play-now]')?.addEventListener('click', () => sendPlayback('start_now'));
    transportCard.querySelector('[data-fw-pause]')?.addEventListener('click', () => sendPlayback('pause'));
    transportCard.querySelector('[data-fw-resume]')?.addEventListener('click', () => sendPlayback('resume'));
    transportCard.querySelector('[data-fw-schedule-mode]')?.addEventListener('click', () => sendPlayback('schedule'));
    transportCard.querySelector('[data-fw-stop]')?.addEventListener('click', () => sendPlayback('stop'));
    transportCard.querySelectorAll('[data-fw-jump]').forEach((btn) => {
      btn.addEventListener('click', () => sendPlayback('jump', { offsetSec: Number(btn.dataset.fwJump) || 0 }));
    });
  }

  function tickStatus() {
    if (disposed || !activePayload) return;
    const pill = transportCard.querySelector('[data-fw-status-pill]');
    const detail = transportCard.querySelector('[data-fw-status-detail]');
    if (!pill || !detail) return;
    const st = computeLiveStatus(activePayload, Date.now());
    pill.className = `pill ${st.badgeClass}`;
    pill.textContent = st.badgeText;
    detail.textContent = `${st.detail} · 当前在线 ${onlineCount} 人`;
  }

  // ==================== TAB 1: 极简两栏「现场指挥台」 ====================
  function renderLiveTab() {
    const wc = activePayload?.show?.script?.wordCenter || { x: -260, y: 158, z: 575 };
    const activePreset = WORD_COLOR_PRESETS.find((p) => p.id === selectedWordPreset) || WORD_COLOR_PRESETS[0];

    bodyEl.innerHTML = `
      <div class="stack">
        <div class="grid grid-2">
          <!-- 左栏：打字上天 -->
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">${icon('spark')} 写字送上柳江夜空</h3>
                <p class="card-subtitle">输入任意文案，1 秒内在 160 米高空巨幅绽放（南北两岸正向不反字）</p>
              </div>
            </div>
            <div class="card-body">
              <form class="stack-sm" data-live-word-form>
                <div class="field">
                  <label class="field-label">想在天上写什么字？（最多 14 字）</label>
                  <input type="text" class="input" name="text" maxlength="14" value="1000+" placeholder="如：嗦粉! / 网上柳州 / 欢迎新市民" style="font-size:15px;font-weight:800;" />
                  <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
                    <button type="button" class="btn btn-xs" data-qword="1000+|star_ring">1000+ 星环</button>
                    <button type="button" class="btn btn-xs" data-qword="嗦粉!|luosifen_bowl">嗦粉! 螺蛳粉碗</button>
                    <button type="button" class="btn btn-xs" data-qword="柳州|bauhinia">柳州 洋紫荆</button>
                    <button type="button" class="btn btn-xs" data-qword="谢谢你|double_heart">谢谢你 双爱心</button>
                    <button type="button" class="btn btn-xs" data-qword="网上柳州|star_ring">网上柳州</button>
                  </div>
                </div>

                <div class="form-grid">
                  <div class="field">
                    <label class="field-label">搭配柳州图腾</label>
                    <select class="select" name="icon">
                      ${ICON_OPTIONS.map((o) => `<option value="${o.id}" ${o.id === 'star_ring' ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field">
                    <label class="field-label">配色风格</label>
                    <select class="select" name="colorPreset" data-word-color-preset>
                      ${WORD_COLOR_PRESETS.map((p) => `<option value="${p.id}" ${p.id === selectedWordPreset ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
                    </select>
                  </div>
                </div>

                <details style="font-size:12.5px;">
                  <summary style="cursor:pointer;font-weight:800;opacity:0.75;padding:4px 0;">高级：调整悬停时长与高空坐标</summary>
                  <div class="form-grid" style="margin-top:8px;">
                    <div class="field">
                      <label class="field-label">悬停秒数</label>
                      <input type="number" class="input" name="holdSec" min="5" max="40" value="15" />
                    </div>
                    <div class="field">
                      <label class="field-label">字阵海拔 Y (米)</label>
                      <input type="number" class="input" name="y" min="110" max="260" value="${wc.y}" />
                    </div>
                    <div class="field">
                      <label class="field-label">坐标 X</label>
                      <input type="number" class="input" name="x" step="10" value="${wc.x}" />
                    </div>
                    <div class="field">
                      <label class="field-label">坐标 Z</label>
                      <input type="number" class="input" name="z" step="10" value="${wc.z}" />
                    </div>
                  </div>
                </details>

                <button type="submit" class="btn btn-primary btn-lg" style="width:100%;">${icon('spark', 'icon-sm')} 立刻送上柳江夜空</button>
              </form>
            </div>
          </div>

          <!-- 右栏：一键震撼大招 -->
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">${icon('globe')} 一键震撼大招</h3>
                <p class="card-subtitle">随时手动引爆 200 米城市级巨炮齐射、文惠桥熔金瀑布或里世界巨鲸</p>
              </div>
            </div>
            <div class="card-body stack-sm">
              <form class="stack-sm" data-live-salvo-form>
                <div class="form-grid">
                  <div class="field">
                    <label class="field-label">巨炮弹型</label>
                    <select class="select" name="shellType">
                      ${SHELL_OPTIONS.map((o) => `<option value="${o.id}">${esc(o.label)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field">
                    <label class="field-label">配色主题</label>
                    <select class="select" name="paletteId">
                      ${PALETTE_PRESETS.map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join('')}
                    </select>
                  </div>
                </div>
                <button type="submit" class="btn btn-ink btn-lg" style="width:100%;">三阵地 200m 巨型齐射（12 连发 + 江面金矿）</button>
              </form>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding-top:6px;">
                <button type="button" class="btn btn-warning-soft" data-cue-wf="35">文惠桥熔金瀑布 (35秒)</button>
                <button type="button" class="btn btn-success" data-cue-ow="90">召唤里世界巨鲸 (90秒)</button>
              </div>
              <div style="display:flex;justify-content:flex-end;">
                <button type="button" class="btn btn-xs btn-ghost" data-cue-ow="0">提前结束临时里世界</button>
              </div>
            </div>
          </div>
        </div>

        <!-- 底部一条：一键全城 16 块大屏预热 + 跑马灯 -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('megaphone')} 一键全城 16 块 3D 大屏预热 + 全服跑马灯</h3>
              <p class="card-subtitle">万象城 / 步步高 / 五星步行街 / 云轨 8 站 / 风情港 LED / 公交灯箱同步换装</p>
            </div>
          </div>
          <div class="card-body">
            <form style="display:grid;grid-template-columns:1.2fr 1.5fr auto;gap:10px;align-items:end;" data-live-campaign-form>
              <div class="field">
                <label class="field-label">大屏主标题</label>
                <input type="text" class="input" name="headline" maxlength="64" value="开服破千 · 今晚 21:00 柳江烟花盛典" required />
              </div>
              <div class="field">
                <label class="field-label">副标题与跑马灯邀请语</label>
                <input type="text" class="input" name="subtitle" maxlength="120" value="马鞍山观景台 / 风情港江边 / 文惠桥观瀑 全服同步绽放" required />
              </div>
              <button type="submit" class="btn btn-primary" style="height:40px;">一键投放 16 屏 + 跑马灯</button>
            </form>
          </div>
        </div>
      </div>
    `;

    const wordForm = bodyEl.querySelector('[data-live-word-form]');
    wordForm.querySelectorAll('[data-qword]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [txt, ic] = btn.dataset.qword.split('|');
        wordForm.querySelector('[name="text"]').value = txt;
        wordForm.querySelector('[name="icon"]').value = ic;
      });
    });
    wordForm.querySelector('[data-word-color-preset]')?.addEventListener('change', (e) => {
      selectedWordPreset = e.target.value;
    });
    wordForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(wordForm);
      const preset = WORD_COLOR_PRESETS.find((p) => p.id === fd.get('colorPreset')) || activePreset;
      try {
        const res = await api.post('/api/admin/fireworks/cue', {
          kind: 'sky_word',
          text: String(fd.get('text') || '').trim(),
          icon: String(fd.get('icon') || 'star_ring'),
          color: preset.color,
          accentColor: preset.accentColor,
          holdSec: Number(fd.get('holdSec')) || 15,
          x: Number(fd.get('x')),
          y: Number(fd.get('y')),
          z: Number(fd.get('z')),
          scale: 1.18,
        });
        toast(`「${res.cue?.text || '图腾'}」已送上柳江夜空（触达 ${res.delivered || 0} 人）`, 'success');
      } catch (err) {
        toast(`点放失败：${err.message}`, 'error');
      }
    });

    const salvoForm = bodyEl.querySelector('[data-live-salvo-form]');
    salvoForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(salvoForm);
      const pal = PALETTE_PRESETS.find((p) => p.id === fd.get('paletteId')) || PALETTE_PRESETS[0];
      try {
        const res = await api.post('/api/admin/fireworks/cue', {
          kind: 'salvo',
          shellType: String(fd.get('shellType') || 'chrysanthemum'),
          count: 12,
          palette: pal.colors,
          scale: 1.35,
        });
        toast(`三阵地 200 米巨型齐射已引爆（触达 ${res.delivered || 0} 人）`, 'success');
      } catch (err) {
        toast(`齐射失败：${err.message}`, 'error');
      }
    });

    bodyEl.querySelectorAll('[data-cue-wf]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const dur = Number(btn.dataset.cueWf) || 35;
        try {
          const res = await api.post('/api/admin/fireworks/cue', { kind: 'waterfall', durationSec: dur });
          toast(`文惠桥熔金瀑布已点燃 ${dur} 秒（触达 ${res.delivered || 0} 人）`, 'success');
        } catch (err) {
          toast(`操作失败：${err.message}`, 'error');
        }
      });
    });

    bodyEl.querySelectorAll('[data-cue-ow]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const dur = Number(btn.dataset.cueOw) || 0;
        try {
          const res = await api.post('/api/admin/fireworks/cue', {
            kind: 'otherworld_pulse',
            enabled: dur > 0,
            durationSec: Math.max(10, dur),
          });
          toast(dur > 0 ? `里世界极光巨鲸已降临 ${dur} 秒（触达 ${res.delivered || 0} 人）` : '已结束临时里世界联动', 'success');
        } catch (err) {
          toast(`操作失败：${err.message}`, 'error');
        }
      });
    });

    const campForm = bodyEl.querySelector('[data-live-campaign-form]');
    campForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(campForm);
      try {
        const res = await api.post('/api/admin/fireworks/launch-campaign', {
          headline: String(fd.get('headline') || '').trim(),
          subtitle: String(fd.get('subtitle') || '').trim(),
          accentColor: '#ccf73a',
          durationHours: 12,
        });
        toast(`全城 ${res.updatedAds} 块 3D 大屏已换装并推送跑马灯（触达 ${res.delivered || 0} 人）`, 'success');
      } catch (err) {
        toast(`预热投放失败：${err.message}`, 'error');
      }
    });
  }

  // ==================== TAB 2: 清爽渐进式「剧本与排期」 ====================
  function renderPlanTab() {
    if (!editingShow) {
      const fb = shows.find((s) => s.isActiveSlot) || shows[0];
      if (!fb) {
        bodyEl.innerHTML = `<div class="empty-state">暂无演出剧本</div>`;
        return;
      }
      editingShow = deepClone(fb);
    }

    const s = editingShow;
    const sc = s.script;
    const curTier = detectScaleTier(sc);
    const totalDur = (sc.acts || []).reduce((acc, a) => acc + Math.max(15, Number(a.durationSec) || 60), 0);

    // 汇总全剧所有高空字阵为一张干净清单
    const flatCues = [];
    (sc.acts || []).forEach((act, ai) => {
      (act.skyCues || []).forEach((cue, ci) => {
        flatCues.push({ ai, ci, actTitle: act.title || `第 ${ai + 1} 幕`, cue });
      });
    });

    bodyEl.innerHTML = `
      <div class="stack">
        <!-- 1. 顶部剧本切换条 -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('book')} 选择要编辑的演出剧本（共 ${shows.length} 套）</h3>
              <p class="card-subtitle">以后过节、破万或表白包场，点「复制」改完时间与文字即可一键启用</p>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn btn-xs" data-plan-dup>${icon('copy', 'icon-sm')} 复制当前剧本</button>
              <button type="button" class="btn btn-xs btn-primary" data-plan-new>${icon('plus', 'icon-sm')} 新建剧本</button>
              ${shows.length > 1 ? `<button type="button" class="btn btn-xs btn-danger-soft" data-plan-del>${icon('trash', 'icon-sm')} 删除</button>` : ''}
            </div>
          </div>
          <div class="card-body">
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
              ${shows.map((item) => `
                <button type="button" class="btn ${item.id === s.id ? 'btn-ink' : ''}" data-plan-pick="${esc(item.id)}" style="gap:8px;">
                  <span>${esc(item.name)}</span>
                  ${item.isActiveSlot ? `<span class="pill pill-lime" style="padding:1px 7px;font-size:11px;">主演出</span>` : ''}
                </button>
              `).join('')}
              ${!s.isActiveSlot ? `<button type="button" class="btn btn-sm btn-primary" data-plan-activate style="margin-left:auto;">把这套设为主演出</button>` : ''}
            </div>
          </div>
        </div>

        <!-- 2. 核心设置：什么时候放 & 有多震撼 -->
        <div class="grid grid-2">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">什么时候放</h3>
            </div>
            <div class="card-body stack-sm">
              <div class="field">
                <label class="field-label">剧本名称</label>
                <input type="text" class="input" data-pf="name" maxlength="64" value="${esc(s.name)}" />
              </div>
              <div class="form-grid">
                <div class="field">
                  <label class="field-label">排期方式</label>
                  <select class="select" data-pf="scheduleMode">
                    <option value="once" ${s.scheduleMode === 'once' ? 'selected' : ''}>单次定时</option>
                    <option value="daily" ${s.scheduleMode === 'daily' ? 'selected' : ''}>每天自动放</option>
                    <option value="weekly" ${s.scheduleMode === 'weekly' ? 'selected' : ''}>每周自动放</option>
                    <option value="manual" ${s.scheduleMode === 'manual' ? 'selected' : ''}>仅手动开演</option>
                  </select>
                </div>
                <div class="field" style="${s.scheduleMode === 'once' ? '' : 'display:none;'}">
                  <label class="field-label">开演时间</label>
                  <input type="datetime-local" class="input" data-pf-dt value="${s.startAt ? toDatetimeLocalValue(s.startAt) : ''}" />
                </div>
                <div class="field" style="${s.scheduleMode === 'daily' || s.scheduleMode === 'weekly' ? '' : 'display:none;'}">
                  <label class="field-label">开演时刻</label>
                  <input type="time" class="input" data-pf="dailyTime" value="${esc(s.dailyTime || '21:00')}" />
                </div>
              </div>
              ${s.scheduleMode === 'weekly' ? `
                <div style="display:flex;flex-wrap:wrap;gap:8px;">
                  ${WEEKDAY_LABELS.map((lbl, idx) => `
                    <label style="display:inline-flex;align-items:center;gap:4px;font-size:12.5px;font-weight:700;">
                      <input type="checkbox" data-pf-wd="${idx}" ${(s.weekdays || []).includes(idx) ? 'checked' : ''} />${lbl}
                    </label>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">震撼程度与城市联动</h3>
            </div>
            <div class="card-body stack-sm">
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
                ${SCALE_TIERS.map((t) => `
                  <button type="button" class="btn ${curTier === t.id ? 'btn-primary' : ''}" data-scale-tier="${t.id}" style="flex-direction:column;height:auto;padding:10px 8px;gap:2px;">
                    <span style="font-size:13px;font-weight:900;">${esc(t.label)}</span>
                    <span style="font-size:11px;opacity:0.78;font-weight:600;">${esc(t.desc)}</span>
                  </button>
                `).join('')}
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:12px;padding-top:6px;">
                <label class="switch"><input type="checkbox" data-sc-b="autoNight" ${sc.autoNight ? 'checked' : ''} /><span class="switch-track"></span><span>自动晴朗夜空</span></label>
                <label class="switch"><input type="checkbox" data-sc-b="bridgeWaterfall" ${sc.bridgeWaterfall ? 'checked' : ''} /><span class="switch-track"></span><span>文惠桥熔金瀑布</span></label>
                <label class="switch"><input type="checkbox" data-sc-b="autoOtherworld" ${sc.autoOtherworld ? 'checked' : ''} /><span class="switch-track"></span><span>终幕里世界巨鲸</span></label>
                <label class="switch"><input type="checkbox" data-sc-b="soundEnabled" ${sc.soundEnabled !== false ? 'checked' : ''} /><span class="switch-track"></span><span>全城礼炮与交响</span></label>
                <label class="switch"><input type="checkbox" data-gift-b="enabled" ${sc.giftPromo?.enabled ? 'checked' : ''} /><span class="switch-track"></span><span>破千纪念礼按钮</span></label>
              </div>
            </div>
          </div>
        </div>

        <!-- 3. 独立清爽的「高空字阵时间表」 -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('spark')} 天上写什么字（共 ${flatCues.length} 句）</h3>
              <p class="card-subtitle">不用翻找每一幕，这里一眼看清所有高空文字与图腾，随时改字增删</p>
            </div>
            <button type="button" class="btn btn-xs btn-primary" data-flat-cue-add>${icon('plus', 'icon-sm')} 加一句上天文字</button>
          </div>
          <div class="card-body stack-sm">
            ${flatCues.length === 0
              ? `<div style="font-size:13px;opacity:0.65;">当前剧本暂无定时字阵，点击右上角「加一句上天文字」随时添加。</div>`
              : flatCues.map((row) => `
                  <div style="display:grid;grid-template-columns:1.1fr 82px 1.2fr 1fr 48px auto;gap:8px;align-items:center;">
                    <select class="select" data-fc-act="${row.ai}:${row.ci}">
                      ${sc.acts.map((a, idx) => `<option value="${idx}" ${idx === row.ai ? 'selected' : ''}>第${idx + 1}幕 · ${esc(a.title.slice(0, 10))}</option>`).join('')}
                    </select>
                    <input type="number" class="input" data-fc-f="${row.ai}:${row.ci}:atSec" min="0" max="600" value="${row.cue.atSec}" title="本幕第几秒出现" />
                    <input type="text" class="input" data-fc-f="${row.ai}:${row.ci}:text" maxlength="14" value="${esc(row.cue.text)}" placeholder="上天文字" />
                    <select class="select" data-fc-f="${row.ai}:${row.ci}:icon">
                      ${ICON_OPTIONS.map((o) => `<option value="${o.id}" ${row.cue.icon === o.id ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
                    </select>
                    <input type="color" class="input" data-fc-f="${row.ai}:${row.ci}:color" value="${esc(row.cue.color || '#ccf73a')}" style="padding:2px;height:36px;" title="文字颜色" />
                    <button type="button" class="btn btn-xs btn-danger-soft" data-fc-del="${row.ai}:${row.ci}">${icon('trash', 'icon-sm')}</button>
                  </div>
                `).join('')}
          </div>
        </div>

        <!-- 4. 清爽手风琴「分幕节奏」（默认每幕收起为单行！） -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">分幕节奏（共 ${sc.acts.length} 幕 · 总时长 ${fmtMmSs(totalDur)}）</h3>
              <p class="card-subtitle">点击任意一幕右侧「微调」可修改弹型、配色、配乐与瀑布开关</p>
            </div>
            <button type="button" class="btn btn-xs" data-act-add>${icon('plus', 'icon-sm')} 加一幕</button>
          </div>
          <div class="card-body stack-sm">
            ${sc.acts.map((act, ai) => {
              const isOpen = expandedActIndex === ai;
              const dots = (act.palette || []).slice(0, 5).map((c) => `<span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${esc(c)};border:1.5px solid #14181f;"></span>`).join('');
              return `
                <div style="border:2px solid var(--border-strong,#14181f);border-radius:12px;padding:10px 12px;background:var(--surface,#fff);">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                      <span class="pill pill-ink" style="font-size:11px;">第 ${ai + 1} 幕</span>
                      <strong style="font-size:14px;">${esc(act.title)}</strong>
                      <span style="font-size:12px;opacity:0.72;">${act.durationSec}秒</span>
                      <span style="display:inline-flex;gap:3px;align-items:center;">${dots}</span>
                      ${act.waterfall ? `<span class="pill pill-warning" style="font-size:11px;">熔金瀑布</span>` : ''}
                      ${act.triggerOtherworld ? `<span class="pill pill-purple" style="font-size:11px;">里世界巨鲸</span>` : ''}
                    </div>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn btn-xs ${isOpen ? 'btn-ink' : ''}" data-act-toggle="${ai}">${isOpen ? '收起' : '微调'}</button>
                      ${ai > 0 ? `<button type="button" class="btn btn-xs" data-act-move="${ai}:-1">上移</button>` : ''}
                      ${ai < sc.acts.length - 1 ? `<button type="button" class="btn btn-xs" data-act-move="${ai}:1">下移</button>` : ''}
                      ${sc.acts.length > 1 ? `<button type="button" class="btn btn-xs btn-danger-soft" data-act-del="${ai}">${icon('trash', 'icon-sm')}</button>` : ''}
                    </div>
                  </div>
                  ${isOpen ? `
                    <div class="stack-sm" style="margin-top:12px;padding-top:12px;border-top:1.5px dashed var(--border-subtle,#dce2ec);">
                      <div class="form-grid-3">
                        <div class="field">
                          <label class="field-label">幕标题</label>
                          <input type="text" class="input" data-af="${ai}:title" value="${esc(act.title)}" />
                        </div>
                        <div class="field">
                          <label class="field-label">时长 (秒)</label>
                          <input type="number" class="input" data-an="${ai}:durationSec" min="15" max="900" value="${act.durationSec}" />
                        </div>
                        <div class="field">
                          <label class="field-label">配乐风格</label>
                          <select class="select" data-af="${ai}:musicMood">
                            ${MUSIC_MOOD_OPTIONS.map((m) => `<option value="${m.id}" ${act.musicMood === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
                          </select>
                        </div>
                      </div>
                      <div class="field">
                        <label class="field-label">主题配色（一键切换）</label>
                        <div style="display:flex;flex-wrap:wrap;gap:6px;">
                          ${PALETTE_PRESETS.map((p) => `<button type="button" class="btn btn-xs" data-apal="${ai}:${p.id}">${esc(p.label)}</button>`).join('')}
                        </div>
                      </div>
                      <div class="field">
                        <label class="field-label">本幕弹型</label>
                        <div style="display:flex;flex-wrap:wrap;gap:10px;">
                          ${SHELL_OPTIONS.map((sh) => `
                            <label style="display:inline-flex;align-items:center;gap:4px;font-size:12.5px;font-weight:700;">
                              <input type="checkbox" data-ash="${ai}:${sh.id}" ${(act.shellTypes || []).includes(sh.id) ? 'checked' : ''} />${esc(sh.label)}
                            </label>
                          `).join('')}
                        </div>
                      </div>
                      <div style="display:flex;gap:16px;flex-wrap:wrap;">
                        <label class="switch"><input type="checkbox" data-ab="${ai}:waterfall" ${act.waterfall ? 'checked' : ''} /><span class="switch-track"></span><span>本幕开启文惠桥熔金瀑布</span></label>
                        <label class="switch"><input type="checkbox" data-ab="${ai}:triggerOtherworld" ${act.triggerOtherworld ? 'checked' : ''} /><span class="switch-track"></span><span>本幕召唤里世界极光巨鲸</span></label>
                      </div>
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- 5. 折叠高级参数（默认收起，需要自定义阵地坐标/BPM/高度时才展开） -->
        <details class="card">
          <summary style="padding:14px 18px;cursor:pointer;font-weight:900;font-size:14px;">高级参数（自定义发射阵地坐标 · 精确海拔高度 · 节奏 BPM）</summary>
          <div class="card-body stack-sm" style="border-top:1px solid var(--border-subtle,#e5e8f0);">
            <div class="grid grid-4">
              <div class="field"><label class="field-label">音乐节拍 BPM</label><input type="number" class="input" data-sc-n="bpm" min="70" max="160" value="${sc.bpm}" /></div>
              <div class="field"><label class="field-label">倒计时秒数</label><input type="number" class="input" data-sc-n="countdownSec" min="0" max="30" value="${sc.countdownSec}" /></div>
              <div class="field"><label class="field-label">最低海拔 (m)</label><input type="number" class="input" data-sc-n="heightMin" min="60" max="220" value="${sc.heightMin}" /></div>
              <div class="field"><label class="field-label">最高海拔 (m)</label><input type="number" class="input" data-sc-n="heightMax" min="90" max="320" value="${sc.heightMax}" /></div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;padding-top:6px;">
              <strong style="font-size:13px;">发射阵地列表</strong>
              <button type="button" class="btn btn-xs" data-anchor-add>${icon('plus', 'icon-sm')} 加一个自定义坐标</button>
            </div>
            ${(sc.anchors || []).map((a, idx) => `
              <div style="display:grid;grid-template-columns:auto 1.4fr 0.8fr 0.8fr auto;gap:8px;align-items:center;">
                <input type="checkbox" data-anc="${idx}:enabled" ${a.enabled !== false ? 'checked' : ''} />
                <input type="text" class="input" data-anc="${idx}:name" value="${esc(a.name)}" />
                <input type="number" class="input" data-anc="${idx}:x" step="10" value="${a.x}" title="X" />
                <input type="number" class="input" data-anc="${idx}:z" step="10" value="${a.z}" title="Z" />
                <button type="button" class="btn btn-xs btn-danger-soft" data-anc-del="${idx}" ${(sc.anchors || []).length <= 1 ? 'disabled' : ''}>${icon('trash', 'icon-sm')}</button>
              </div>
            `).join('')}
          </div>
        </details>

        <!-- 底部大保存按钮 -->
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn btn-primary btn-lg" data-plan-save>${icon('spark', 'icon-sm')} 保存全部设置并实时同步全服</button>
        </div>
      </div>
    `;

    // ---- 绑定事件 ----
    bodyEl.querySelectorAll('[data-plan-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = shows.find((item) => item.id === btn.dataset.planPick);
        if (t) {
          editingShow = deepClone(t);
          expandedActIndex = -1;
          renderPlanTab();
        }
      });
    });

    bodyEl.querySelector('[data-plan-activate]')?.addEventListener('click', async () => {
      try {
        await api.post(`/api/admin/fireworks/shows/${encodeURIComponent(editingShow.id)}/activate`, {});
        toast(`已将「${editingShow.name}」设为主演出`, 'success');
        await loadAllData();
      } catch (err) {
        toast(`切换失败：${err.message}`, 'error');
      }
    });

    bodyEl.querySelector('[data-plan-dup]')?.addEventListener('click', async () => {
      try {
        const res = await api.post('/api/admin/fireworks/shows', { duplicateFromId: editingShow.id });
        toast(`已复制生成「${res.show?.name}」`, 'success');
        await loadAllData();
        if (res.show) {
          editingShow = deepClone(res.show);
          renderPlanTab();
        }
      } catch (err) {
        toast(`复制失败：${err.message}`, 'error');
      }
    });

    bodyEl.querySelector('[data-plan-new]')?.addEventListener('click', async () => {
      try {
        const res = await api.post('/api/admin/fireworks/shows', {
          name: `自定义柳江夜秀 ${new Date().toLocaleDateString('zh-CN')}`,
          scheduleMode: 'manual',
          isActiveSlot: false,
        });
        toast(`已新建「${res.show?.name}」`, 'success');
        await loadAllData();
        if (res.show) {
          editingShow = deepClone(res.show);
          renderPlanTab();
        }
      } catch (err) {
        toast(`新建失败：${err.message}`, 'error');
      }
    });

    bodyEl.querySelector('[data-plan-del]')?.addEventListener('click', async () => {
      if (!window.confirm(`确定删除剧本「${editingShow.name}」吗？`)) return;
      try {
        await api.del(`/api/admin/fireworks/shows/${encodeURIComponent(editingShow.id)}`);
        toast('已删除剧本', 'success');
        editingShow = null;
        await loadAllData();
      } catch (err) {
        toast(`删除失败：${err.message}`, 'error');
      }
    });

    bodyEl.querySelectorAll('[data-pf]').forEach((el) => {
      el.addEventListener('change', () => {
        editingShow[el.dataset.pf] = el.value;
        if (el.dataset.pf === 'scheduleMode') renderPlanTab();
      });
    });
    bodyEl.querySelector('[data-pf-dt]')?.addEventListener('change', (e) => {
      editingShow.startAt = fromDatetimeLocalValue(e.target.value);
    });
    bodyEl.querySelectorAll('[data-pf-wd]').forEach((el) => {
      el.addEventListener('change', () => {
        const set = new Set(editingShow.weekdays || []);
        const d = Number(el.dataset.pfWd);
        if (el.checked) set.add(d);
        else set.delete(d);
        editingShow.weekdays = [...set].sort((a, b) => a - b);
      });
    });

    bodyEl.querySelectorAll('[data-scale-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tier = SCALE_TIERS.find((t) => t.id === btn.dataset.scaleTier);
        if (!tier) return;
        editingShow.script.intensity = tier.intensity;
        editingShow.script.scale = tier.scale;
        editingShow.script.heightMin = tier.heightMin;
        editingShow.script.heightMax = tier.heightMax;
        if (editingShow.script.wordCenter) editingShow.script.wordCenter.widthM = tier.widthM;
        renderPlanTab();
      });
    });

    bodyEl.querySelectorAll('[data-sc-b]').forEach((el) => {
      el.addEventListener('change', () => { editingShow.script[el.dataset.scB] = el.checked; });
    });
    bodyEl.querySelectorAll('[data-gift-b]').forEach((el) => {
      el.addEventListener('change', () => {
        if (!editingShow.script.giftPromo) editingShow.script.giftPromo = {};
        editingShow.script.giftPromo[el.dataset.giftB] = el.checked;
      });
    });
    bodyEl.querySelectorAll('[data-sc-n]').forEach((el) => {
      el.addEventListener('change', () => { editingShow.script[el.dataset.scN] = Number(el.value); });
    });

    // 独立高空字阵清单事件
    bodyEl.querySelector('[data-flat-cue-add]')?.addEventListener('click', () => {
      const targetActIdx = Math.min(2, editingShow.script.acts.length - 1);
      const act = editingShow.script.acts[targetActIdx];
      if (!Array.isArray(act.skyCues)) act.skyCues = [];
      act.skyCues.push({
        atSec: Math.min(Math.max(5, act.durationSec - 15), act.skyCues.length * 18 + 8),
        text: '网上柳州',
        icon: 'star_ring',
        holdSec: 14,
        color: '#ccf73a',
        accentColor: '#ff8ec4',
        scale: 1.15,
      });
      renderPlanTab();
    });

    bodyEl.querySelectorAll('[data-fc-act]').forEach((el) => {
      el.addEventListener('change', () => {
        const [oldAiStr, ciStr] = el.dataset.fcAct.split(':');
        const oldAi = Number(oldAiStr);
        const newAi = Number(el.value);
        if (oldAi === newAi) return;
        const [moved] = editingShow.script.acts[oldAi].skyCues.splice(Number(ciStr), 1);
        if (moved) {
          if (!Array.isArray(editingShow.script.acts[newAi].skyCues)) editingShow.script.acts[newAi].skyCues = [];
          editingShow.script.acts[newAi].skyCues.push(moved);
        }
        renderPlanTab();
      });
    });
    bodyEl.querySelectorAll('[data-fc-f]').forEach((el) => {
      el.addEventListener('change', () => {
        const [aiStr, ciStr, f] = el.dataset.fcF.split(':');
        const cue = editingShow.script.acts[Number(aiStr)]?.skyCues?.[Number(ciStr)];
        if (!cue) return;
        cue[f] = f === 'atSec' ? Number(el.value) : el.value;
      });
    });
    bodyEl.querySelectorAll('[data-fc-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [aiStr, ciStr] = btn.dataset.fcDel.split(':');
        editingShow.script.acts[Number(aiStr)]?.skyCues?.splice(Number(ciStr), 1);
        renderPlanTab();
      });
    });

    // 分幕折叠条事件
    bodyEl.querySelector('[data-act-add]')?.addEventListener('click', () => {
      const n = editingShow.script.acts.length + 1;
      editingShow.script.acts.push({
        id: `act_${Date.now().toString(36).slice(-4)}`,
        title: `第 ${n} 幕 · 自由华章`,
        subtitle: '',
        durationSec: 90,
        palette: ['#ff8ec4', '#ffd86b', '#ccf73a', '#52e5c2'],
        shellTypes: ['chrysanthemum', 'willow'],
        density: 1.2,
        waterfall: false,
        waterfallDelaySec: 0,
        triggerOtherworld: false,
        musicMood: 'festive',
        skyCues: [],
      });
      expandedActIndex = editingShow.script.acts.length - 1;
      renderPlanTab();
    });
    bodyEl.querySelectorAll('[data-act-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.actToggle);
        expandedActIndex = expandedActIndex === idx ? -1 : idx;
        renderPlanTab();
      });
    });
    bodyEl.querySelectorAll('[data-act-move]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [iStr, dStr] = btn.dataset.actMove.split(':');
        const i = Number(iStr);
        const j = i + Number(dStr);
        const list = editingShow.script.acts;
        if (j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        expandedActIndex = j;
        renderPlanTab();
      });
    });
    bodyEl.querySelectorAll('[data-act-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (editingShow.script.acts.length <= 1) return;
        editingShow.script.acts.splice(Number(btn.dataset.actDel), 1);
        expandedActIndex = -1;
        renderPlanTab();
      });
    });
    bodyEl.querySelectorAll('[data-af]').forEach((el) => {
      el.addEventListener('change', () => {
        const [iStr, f] = el.dataset.af.split(':');
        editingShow.script.acts[Number(iStr)][f] = el.value;
      });
    });
    bodyEl.querySelectorAll('[data-an]').forEach((el) => {
      el.addEventListener('change', () => {
        const [iStr, f] = el.dataset.an.split(':');
        editingShow.script.acts[Number(iStr)][f] = Number(el.value);
      });
    });
    bodyEl.querySelectorAll('[data-ab]').forEach((el) => {
      el.addEventListener('change', () => {
        const [iStr, f] = el.dataset.ab.split(':');
        editingShow.script.acts[Number(iStr)][f] = el.checked;
      });
    });
    bodyEl.querySelectorAll('[data-apal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [iStr, pId] = btn.dataset.apal.split(':');
        const pal = PALETTE_PRESETS.find((p) => p.id === pId);
        if (pal) {
          editingShow.script.acts[Number(iStr)].palette = [...pal.colors];
          renderPlanTab();
        }
      });
    });
    bodyEl.querySelectorAll('[data-ash]').forEach((el) => {
      el.addEventListener('change', () => {
        const [iStr, shId] = el.dataset.ash.split(':');
        const act = editingShow.script.acts[Number(iStr)];
        const set = new Set(act.shellTypes || []);
        if (el.checked) set.add(shId);
        else set.delete(shId);
        if (!set.size) {
          el.checked = true;
          toast('每幕至少保留 1 种弹型', 'warning');
          return;
        }
        act.shellTypes = [...set];
      });
    });

    // 高级阵地坐标
    bodyEl.querySelector('[data-anchor-add]')?.addEventListener('click', () => {
      editingShow.script.anchors.push({
        id: `custom_${Date.now().toString(36).slice(-4)}`,
        name: `自定义阵地 ${editingShow.script.anchors.length + 1}`,
        x: -260,
        y: -4.4,
        z: 520,
        enabled: true,
      });
      renderPlanTab();
    });
    bodyEl.querySelectorAll('[data-anc]').forEach((el) => {
      el.addEventListener('change', () => {
        const [iStr, f] = el.dataset.anc.split(':');
        const a = editingShow.script.anchors[Number(iStr)];
        if (!a) return;
        if (f === 'enabled') a.enabled = el.checked;
        else if (f === 'name') a.name = el.value;
        else a[f] = Number(el.value);
      });
    });
    bodyEl.querySelectorAll('[data-anc-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (editingShow.script.anchors.length <= 1) return;
        editingShow.script.anchors.splice(Number(btn.dataset.ancDel), 1);
        renderPlanTab();
      });
    });

    bodyEl.querySelector('[data-plan-save]')?.addEventListener('click', async () => {
      try {
        const res = await api.put(`/api/admin/fireworks/shows/${encodeURIComponent(editingShow.id)}`, {
          name: editingShow.name,
          subtitle: editingShow.subtitle,
          enabled: editingShow.enabled,
          scheduleMode: editingShow.scheduleMode,
          startAt: editingShow.startAt,
          dailyTime: editingShow.dailyTime,
          weekdays: editingShow.weekdays,
          script: editingShow.script,
        });
        toast(`「${res.show?.name}」已保存并实时同步全服！`, 'success');
        if (res.show) editingShow = deepClone(res.show);
        await loadAllData({ keepDraft: true });
      } catch (err) {
        toast(`保存失败：${err.message}`, 'error');
      }
    });
  }

  async function renderEconomyOpsTab() {
    bodyEl.innerHTML = `<div class="loading-line">正在加载市民烟花订单与桂B唯一靓号拍卖台...</div>`;
    let fwOrders = [];
    let plates = [];
    try {
      const [fwRes, plRes] = await Promise.all([
        api.get('/api/admin/fireworks/player-orders'),
        api.get('/api/admin/plates/auctions'),
      ]);
      if (disposed || activeTab !== 'economy_ops') return;
      fwOrders = Array.isArray(fwRes.items) ? fwRes.items : [];
      plates = Array.isArray(plRes.items) ? plRes.items : [];
    } catch (err) {
      if (!disposed) bodyEl.innerHTML = `<div class="empty-state">加载消费运营队列失败：${esc(err.message)}</div>`;
      return;
    }

    bodyEl.innerHTML = `
      <div class="stack">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('spark', 'icon-sm')} 市民定制高空烟花点放队列（实时审核）</h3>
              <p class="card-subtitle">实时查看市民消费点放的高空文字/图腾/文惠瀑布订单，支持异常内容一键拦截</p>
            </div>
            <button type="button" class="btn btn-xs" data-eco-refresh>${icon('refresh', 'icon-sm')} 刷新</button>
          </div>
          <div class="table-wrap">
            ${fwOrders.length === 0 ? `<div class="empty-state">暂无市民点放烟花记录</div>` : `
              <table class="table">
                <thead><tr><th>市民</th><th>档位 / 内容</th><th>消耗</th><th>时间</th><th>状态</th><th style="text-align:right;">操作</th></tr></thead>
                <tbody>
                  ${fwOrders.map((o) => `
                    <tr>
                      <td><strong>${esc(o.userNick)}</strong></td>
                      <td>
                        <div style="font-weight:800;">${esc(o.textContent || o.totem || o.packageId)}</div>
                        <div style="font-size:11px;color:var(--adm-text-muted);">${esc(o.packageId)} · ${esc(o.anchorId)}</div>
                      </td>
                      <td class="tabular"><strong>¥${Number(o.cost || 0).toLocaleString('zh-CN')}</strong></td>
                      <td class="tabular" style="font-size:11.5px;">${fmtTime(o.createdAt, { short: true })}</td>
                      <td><span class="pill ${o.status === 'stopped' ? 'pill-danger' : 'pill-success'}">${o.status === 'stopped' ? '已拦截' : '已绽放'}</span></td>
                      <td style="text-align:right;">
                        ${o.status !== 'stopped' ? `<button type="button" class="btn btn-xs btn-danger-soft" data-fw-order-stop="${esc(o.id)}">急停标记</button>` : '-'}
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('crown', 'icon-sm')} 「桂B」全服唯一顶级靓号每周拍卖管理</h3>
              <p class="card-subtitle">每周日晚 20:00 自动落槌并经系统邮箱发证退款，运营可手动上架新靓号或提前落槌</p>
            </div>
          </div>
          <div class="card-body stack-sm">
            <form class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end;" data-plate-new-form>
              <div class="field" style="min-width:150px;"><label class="field-label">新靓号 (如 桂B·00888)</label><input type="text" class="input mono" name="plateText" required placeholder="桂B·00888" /></div>
              <div class="field" style="min-width:120px;"><label class="field-label">起拍价 (¥)</label><input type="number" class="input mono" name="startPrice" min="1000" value="12888" /></div>
              <div class="field" style="min-width:110px;"><label class="field-label">加价步长</label><input type="number" class="input mono" name="minIncrement" min="100" value="500" /></div>
              <div class="field" style="min-width:120px;"><label class="field-label">等级标签</label><input type="text" class="input" name="tier" value="特邀靓号" /></div>
              <button type="submit" class="btn btn-sm btn-primary">上架新靓号</button>
            </form>
            <div class="table-wrap">
              <table class="table">
                <thead><tr><th>车牌号 / 等级</th><th>起拍 / 当前最高价</th><th>最高出价者 / 归属</th><th>截拍时间</th><th>状态</th><th style="text-align:right;">控制</th></tr></thead>
                <tbody>
                  ${plates.map((p) => `
                    <tr>
                      <td>
                        <strong class="mono" style="font-size:14px;">${esc(p.plateText)}</strong>
                        <span class="pill pill-info" style="margin-left:6px;">${esc(p.tier)}</span>
                      </td>
                      <td class="tabular">
                        <div>起拍 ¥${Number(p.startPrice).toLocaleString('zh-CN')}</div>
                        <div>当前 <strong>¥${Number(p.currentBid || 0).toLocaleString('zh-CN')}</strong></div>
                      </td>
                      <td>${esc(p.ownerNick || p.highestBidderNick || '暂无出价')}</td>
                      <td class="tabular" style="font-size:11.5px;">${p.endsAt ? fmtTime(p.endsAt, { short: true }) : '-'}</td>
                      <td><span class="pill ${p.status === 'active' ? 'pill-lime' : (p.status === 'settled' ? 'pill-success' : 'pill-neutral')}">${p.status === 'active' ? '竞拍中' : (p.status === 'settled' ? '已成交' : '已取消')}</span></td>
                      <td style="text-align:right;white-space:nowrap;">
                        ${p.status === 'active' ? `
                          <button type="button" class="btn btn-xs btn-primary" data-pl-act="settle" data-pl-id="${esc(p.id)}">立即落槌</button>
                          <button type="button" class="btn btn-xs btn-danger-soft" data-pl-act="cancel" data-pl-id="${esc(p.id)}">撤拍退款</button>
                        ` : '-'}
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    bodyEl.querySelector('[data-eco-refresh]')?.addEventListener('click', () => renderEconomyOpsTab());
    bodyEl.querySelectorAll('[data-fw-order-stop]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.post(`/api/admin/fireworks/player-orders/${encodeURIComponent(btn.dataset.fwOrderStop)}/stop`, {});
          toast('烟花订单已急停标记', 'success');
          renderEconomyOpsTab();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    bodyEl.querySelector('[data-plate-new-form]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try {
        await api.post('/api/admin/plates/auctions', {
          plateText: String(fd.get('plateText') || '').trim(),
          startPrice: Number(fd.get('startPrice')) || 12888,
          minIncrement: Number(fd.get('minIncrement')) || 500,
          tier: String(fd.get('tier') || '特邀靓号').trim(),
        });
        toast('新靓号已上架开拍！', 'success');
        renderEconomyOpsTab();
      } catch (err) { toast(err.message, 'error'); }
    });
    bodyEl.querySelectorAll('[data-pl-act]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.post(`/api/admin/plates/auctions/${encodeURIComponent(btn.dataset.plId)}/action`, {
            action: btn.dataset.plAct,
          });
          toast(btn.dataset.plAct === 'cancel' ? '已撤拍并自动退款至邮箱' : '已落槌结算并发放邮箱凭证', 'success');
          renderEconomyOpsTab();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  function renderActiveTab() {
    if (activeTab === 'live') renderLiveTab();
    else if (activeTab === 'economy_ops') renderEconomyOpsTab();
    else renderPlanTab();
  }

  liveTimer = setInterval(tickStatus, 1000);
  loadAllData();

  return {
    destroy() {
      disposed = true;
      if (liveTimer) {
        clearInterval(liveTimer);
        liveTimer = null;
      }
    },
  };
}
