// 专注页实验工具：可同时运行的多个等待闹钟。
// 等待闹钟和 core/timer.js 完全解耦：不调用 startFocus / recordFocus，
// 不写 sessions，也不广播 focus:recorded，所以不会计专注分钟、不会浇灌植物。
import { el, clear } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { uid } from '../../core/model.js';
import { fmtCountdownClock } from '../../core/time.js';
import { startAlarmLoop, stopAlarmLoop } from '../../core/sound.js';

const WAIT_PRESETS = [5, 10, 20, 30, 60];
const MAX_WAIT_MIN = 1440;
const MAX_WAITS = 12;
const WAIT_ALARM_MAX_MS = 10 * 60 * 1000;
const WAIT_ALARM_INTERVAL_MS = 3400;

// 响铃状态放在模块级：initTools 常驻，页面卸载 / 切页后状态不会丢。
// 多个闹钟同时到点时只共用一条循环铃声，用一个全局“关闭闹铃”停止。
const ringingIds = new Set();
let waitAlarmTimer = 0;
let waitAlarmCtx = null;

export function isWaitAlarmActive() {
  return ringingIds.size > 0;
}

function emitAlarm(type, detail = {}) {
  if (!waitAlarmCtx) return;
  try { waitAlarmCtx.bus.emit(type, detail); } catch (e) { /* 忽略 */ }
}

export function stopWaitAlarm(manual = true) {
  if (waitAlarmTimer) {
    try { clearTimeout(waitAlarmTimer); } catch (e) { /* 忽略 */ }
    waitAlarmTimer = 0;
  }
  const had = ringingIds.size > 0;
  ringingIds.clear();
  try { stopAlarmLoop(); } catch (e) { /* 忽略 */ }
  try { if (window.ff && window.ff.setWaitAlarmActive) window.ff.setWaitAlarmActive(false); } catch (e) { /* 忽略 */ }
  if (had || manual) emitAlarm('wait:alarm-stop', { manual: !!manual });
}

function ensureAlarmLoop() {
  if (waitAlarmTimer) {
    try { clearTimeout(waitAlarmTimer); } catch (e) { /* 忽略 */ }
  }
  try { if (window.ff && window.ff.setWaitAlarmActive) window.ff.setWaitAlarmActive(true); } catch (e) { /* 忽略 */ }
  try {
    startAlarmLoop({ intervalMs: WAIT_ALARM_INTERVAL_MS, durationMs: WAIT_ALARM_MAX_MS });
  } catch (e) { /* 音频失败不影响可视提醒 */ }
  waitAlarmTimer = setTimeout(() => stopWaitAlarm(false), WAIT_ALARM_MAX_MS);
  emitAlarm('wait:alarm-start', { count: ringingIds.size });
}

/** 常驻逻辑：页面切走后倒计时仍按真实时间走；应用重启后也按墙钟补算。 */
export function initTools(ctx) {
  waitAlarmCtx = ctx;
  let settling = false;

  function waitsOf() {
    const t = ctx.data && ctx.data.tools;
    return t && Array.isArray(t.waits) ? t.waits : [];
  }

  function elapsedOf(w) {
    if (!w) return 0;
    const running = w.status === 'running' && w.startedAt ? Math.max(0, Date.now() - w.startedAt) : 0;
    return Math.max(0, Math.min(Number(w.targetMs) || 0, (Number(w.baseMs) || 0) + running));
  }

  function finishDue() {
    if (settling) return;
    const due = waitsOf().filter((w) => w && w.status === 'running'
      && elapsedOf(w) >= (Number(w.targetMs) || 0));
    if (!due.length) return;
    settling = true;
    try {
      const now = Date.now();
      const dueIds = new Set(due.map(w => w.id));
      ctx.save('wait:done', (d) => {
        if (!d.tools || !Array.isArray(d.tools.waits)) return;
        for (const x of d.tools.waits) {
          if (!dueIds.has(x.id) || x.status !== 'running') continue;
          x.status = 'done';
          x.baseMs = Number(x.targetMs) || 0;
          x.startedAt = 0;
          x.doneAt = now;
        }
      });

      for (const w of due) ringingIds.add(w.id);
      const settings = (ctx.data.settings && ctx.data.settings.timer) || {};
      if (settings.notify !== false) {
        try {
          if (due.length === 1) {
            const w = due[0];
            ctx.notifier.notify({
              title: '等待结束 · ' + (w.name || '等待闹钟'),
              body: '设定的 ' + Math.round((Number(w.targetMs) || 0) / 60000) + ' 分钟已到。等待不计入专注，也不影响小森林。',
            });
          } else {
            ctx.notifier.notify({
              title: '等待结束 · ' + due.length + ' 个闹钟',
              body: due.map(w => w.name || '等待闹钟').slice(0, 4).join('、')
                + (due.length > 4 ? ' 等' : '') + '已经到点。等待不计入专注，也不影响小森林。',
            });
          }
        } catch (e) { /* 通知失败不影响结束状态 */ }
      }
      if (settings.sound !== false) ensureAlarmLoop();
      for (const w of due) {
        ctx.bus.emit('wait:done', {
          id: w.id,
          name: w.name || '等待闹钟',
          durationMin: Math.round((Number(w.targetMs) || 0) / 60000),
        });
      }
    } finally {
      settling = false;
    }
  }

  // 启动时先结算：应用关闭期间到点的，打开后直接标成结束，并补一条通知。
  finishDue();
  ctx.interval(finishDue, 500);
  ctx.on('data', () => {
    // 删除等待闹钟后，清掉已经不存在的响铃 id，避免横幅一直挂着。
    const ids = new Set(waitsOf().map(w => w.id));
    let changed = false;
    for (const id of Array.from(ringingIds)) {
      if (!ids.has(id)) { ringingIds.delete(id); changed = true; }
    }
    if (changed && !ringingIds.size) stopWaitAlarm(false);
    finishDue();
  });
}

/** 专注页里的实验工具卡：多个等待闹钟。 */
export function buildTools(ctx) {
  let waitSig = '';
  let tickAt = 0;

  const nameInput = el('input', {
    class: 'input tools-name',
    type: 'text',
    maxlength: '30',
    placeholder: '给这次等待命名，如：水浴 20 分钟',
    'aria-label': '等待闹钟名称',
  });
  const minInput = el('input', {
    class: 'input tools-min',
    type: 'number',
    min: '1',
    max: String(MAX_WAIT_MIN),
    step: '1',
    value: '20',
    'aria-label': '等待时长（分钟）',
  });
  const addBtn = el('button', { class: 'btn btn-primary btn-sm tools-add-btn' }, [
    el('span', { html: icon('play') }),
    el('span', { text: '开始等待' }),
  ]);
  const alarmBanner = el('button', {
    class: 'tools-alarm-banner',
    type: 'button',
    hidden: true,
    'aria-live': 'assertive',
    title: '点击关闭闹铃',
  }, [
    el('span', { class: 'tools-alarm-ico', html: icon('bell') }),
    el('span', { class: 'tools-alarm-copy' }, [
      el('strong', { text: '等待结束，闹钟正在响' }),
      el('span', { text: '点这里关闭全部闹铃' }),
    ]),
  ]);
  const waitList = el('div', { class: 'tools-wait-list' });
  const hint = el('p', { class: 'tools-hint', text: '可以同时开多个等待；切到别的页面或最小化也继续计时。等待不计入专注分钟，也不会让植物生长。' });

  const presetRow = el('div', { class: 'tools-presets' }, WAIT_PRESETS.map(m => el('button', {
    class: 'chip chip-xs',
    type: 'button',
    dataset: { min: String(m) },
    text: m + ' 分',
  })));

  const addPanel = el('div', { class: 'tools-add' }, [
    el('label', { class: 'tools-field' }, [
      el('span', { class: 'tools-label', text: '名称' }),
      nameInput,
    ]),
    el('label', { class: 'tools-field tools-field-min' }, [
      el('span', { class: 'tools-label', text: '时长（分钟）' }),
      minInput,
    ]),
    presetRow,
    addBtn,
  ]);

  const card = el('section', { class: 'card pomo-tools' }, [
    el('div', { class: 'tools-head' }, [
      el('div', { class: 'tools-title-wrap' }, [
        el('h3', { class: 'card-title' }, [el('span', { html: icon('spark') }), el('span', { text: '实验工具' })]),
        el('span', { class: 'card-sub', text: '等待闹钟 · 可同时运行多个 · 不影响专注和植物' }),
      ]),
    ]),
    alarmBanner,
    addPanel,
    waitList,
    hint,
  ]);

  function waitsOf() {
    const t = ctx.data && ctx.data.tools;
    return t && Array.isArray(t.waits) ? t.waits : [];
  }

  function elapsedOf(w) {
    if (!w) return 0;
    const running = w.status === 'running' && w.startedAt ? Math.max(0, Date.now() - w.startedAt) : 0;
    return Math.max(0, Math.min(Number(w.targetMs) || 0, (Number(w.baseMs) || 0) + running));
  }

  function saveWait(id, patch) {
    ctx.save('wait:state', (d) => {
      if (!d.tools || !Array.isArray(d.tools.waits)) return;
      const w = d.tools.waits.find(x => x.id === id);
      if (w) Object.assign(w, patch);
    });
  }

  function addWait() {
    const list = waitsOf();
    if (list.length >= MAX_WAITS) {
      ctx.toast('最多同时保留 ' + MAX_WAITS + ' 个等待闹钟，先删一个再建');
      return;
    }
    let min = Math.round(Number(minInput.value));
    if (!Number.isFinite(min)) min = 20;
    min = Math.max(1, Math.min(MAX_WAIT_MIN, min));
    const name = String(nameInput.value || '').replace(/\s+/g, ' ').trim().slice(0, 30)
      || ('等待闹钟 ' + (list.length + 1));
    const id = uid('w');
    ctx.save('wait:add', (d) => {
      if (!d.tools) d.tools = {};
      if (!Array.isArray(d.tools.waits)) d.tools.waits = [];
      d.tools.waits.push({
        id,
        name,
        durationMin: min,
        targetMs: min * 60000,
        status: 'running',
        baseMs: 0,
        startedAt: Date.now(),
        doneAt: 0,
        createdAt: Date.now(),
      });
    });
    nameInput.value = '';
    nameInput.focus();
    ctx.toast('已开始「' + name + '」· ' + min + ' 分钟', 2200);
  }

  function toggleWait(w) {
    if (!w) return;
    if (w.status === 'running') {
      saveWait(w.id, { status: 'paused', baseMs: elapsedOf(w), startedAt: 0 });
      return;
    }
    if (w.status === 'paused') {
      saveWait(w.id, { status: 'running', startedAt: Date.now() });
      return;
    }
    // idle / done -> 重新开始
    if (ringingIds.has(w.id)) {
      ringingIds.delete(w.id);
      if (!ringingIds.size) stopWaitAlarm(false);
    }
    saveWait(w.id, { status: 'running', baseMs: 0, startedAt: Date.now(), doneAt: 0 });
  }

  async function resetWait(w) {
    if (!w) return;
    if (w.status === 'running' || w.status === 'paused') {
      const ok = await ctx.confirm({
        title: '重置「' + (w.name || '等待闹钟') + '」？',
        body: '当前等待进度会清空；它本来也不会留下专注记录。',
        okText: '重置',
        danger: true,
      });
      if (!ok) return;
    }
    if (ringingIds.has(w.id)) {
      ringingIds.delete(w.id);
      if (!ringingIds.size) stopWaitAlarm(false);
    }
    saveWait(w.id, { status: 'idle', baseMs: 0, startedAt: 0, doneAt: 0 });
  }

  async function removeWait(w) {
    if (!w) return;
    const ok = await ctx.confirm({
      title: '删除「' + (w.name || '等待闹钟') + '」？',
      body: w.status === 'running' || w.status === 'paused'
        ? '这个等待还在计时，删除后进度不会保留。'
        : '这个等待闹钟会从列表移除。',
      okText: '删除',
      danger: true,
    });
    if (!ok) return;
    ringingIds.delete(w.id);
    if (!ringingIds.size) stopWaitAlarm(false);
    ctx.save('wait:delete', (d) => {
      if (!d.tools || !Array.isArray(d.tools.waits)) return;
      d.tools.waits = d.tools.waits.filter(x => x.id !== w.id);
    });
  }

  function phaseText(w) {
    if (w.status === 'done') return '等待结束';
    if (w.status === 'paused') return '已暂停';
    if (w.status === 'running') return '等待中';
    return '未开始';
  }

  function buildRow(w) {
    const clock = el('strong', { class: 'tools-clock num', text: '00:00' });
    const phase = el('span', { class: 'tools-item-phase', text: phaseText(w) });
    const bar = el('span', { class: 'tools-item-bar-fill' });
    const row = el('div', {
      class: 'tools-wait-item is-' + w.status,
      dataset: { wait: w.id },
    }, [
      el('div', { class: 'tools-wait-main' }, [
        el('div', { class: 'tools-wait-title' }, [
          el('strong', { class: 'tools-wait-name', text: w.name || '等待闹钟' }),
          phase,
        ]),
        el('div', { class: 'tools-wait-line' }, [
          clock,
          el('span', { class: 'tools-wait-total', text: Math.round((Number(w.targetMs) || 0) / 60000) + ' 分钟' }),
        ]),
        el('div', { class: 'tools-item-bar' }, [bar]),
      ]),
      el('div', { class: 'tools-wait-acts' }, [
        el('button', {
          class: 'btn btn-ghost btn-xs tools-item-toggle',
          type: 'button',
          title: w.status === 'running' ? '暂停' : w.status === 'paused' ? '继续' : '重新开始',
          text: w.status === 'running' ? '暂停' : w.status === 'paused' ? '继续' : '再等一次',
        }),
        el('button', {
          class: 'btn btn-ghost btn-xs tools-item-reset',
          type: 'button',
          text: '重置',
          disabled: w.status === 'idle',
        }),
        el('button', {
          class: 'btn btn-ghost btn-xs tools-item-del',
          type: 'button',
          text: '删除',
        }),
      ]),
    ]);
    row.querySelector('.tools-item-toggle').addEventListener('click', () => toggleWait(w));
    row.querySelector('.tools-item-reset').addEventListener('click', () => resetWait(w));
    row.querySelector('.tools-item-del').addEventListener('click', () => removeWait(w));
    return row;
  }

  function renderWaitList() {
    clear(waitList);
    const list = waitsOf();
    if (!list.length) {
      waitList.append(el('p', { class: 'tools-wait-empty', text: '还没有等待闹钟。上面填一个时长，点“开始等待”。' }));
      return;
    }
    for (const w of list) waitList.append(buildRow(w));
  }

  function renderAlarm() {
    const ids = new Set(waitsOf().map(w => w.id));
    for (const id of Array.from(ringingIds)) if (!ids.has(id)) ringingIds.delete(id);
    const count = ringingIds.size;
    alarmBanner.hidden = count === 0;
    const strong = alarmBanner.querySelector('strong');
    const sub = alarmBanner.querySelector('.tools-alarm-copy span');
    if (strong) strong.textContent = count > 1 ? count + ' 个等待结束，闹钟正在响' : '等待结束，闹钟正在响';
    if (sub) sub.textContent = count > 1 ? '点这里关闭全部闹铃' : '点这里关闭闹铃；点卡片空白处也可以';
    card.dataset.alarm = count ? 'ringing' : 'off';
    card.classList.toggle('is-ringing', count > 0);
  }

  function updateClocks() {
    for (const w of waitsOf()) {
      const row = waitList.querySelector('[data-wait="' + w.id + '"]');
      if (!row) continue;
      const target = Math.max(60000, Number(w.targetMs) || 60000);
      const elapsed = elapsedOf(w);
      const remain = Math.max(0, target - elapsed);
      const done = w.status === 'done' || (w.status === 'running' && remain <= 0);
      const clock = row.querySelector('.tools-clock');
      const bar = row.querySelector('.tools-item-bar-fill');
      if (clock) {
        clock.textContent = done ? '00:00' : fmtCountdownClock(remain);
        clock.classList.toggle('is-done', done);
      }
      if (bar) bar.style.width = Math.round(Math.min(1, elapsed / target) * 100) + '%';
      row.classList.toggle('is-done', done);
      row.classList.toggle('is-ringing', ringingIds.has(w.id));
    }
  }

  function render() {
    const list = waitsOf();
    const sig = list.map(w => [w.id, w.name, w.status, w.targetMs, w.baseMs, w.startedAt, w.doneAt].join('|')).join('~');
    if (sig !== waitSig) {
      waitSig = sig;
      renderWaitList();
    }
    renderAlarm();
    updateClocks();
  }

  addBtn.addEventListener('click', addWait);
  minInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addWait(); }
  });
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addWait(); }
  });
  for (const chip of presetRow.querySelectorAll('.chip')) {
    chip.addEventListener('click', () => {
      minInput.value = chip.dataset.min;
      minInput.focus();
    });
  }

  function dismissAlarm() {
    const was = ringingIds.size;
    stopWaitAlarm(true);
    if (was) ctx.toast('闹铃已关闭');
    render();
  }
  alarmBanner.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    dismissAlarm();
  });
  card.addEventListener('click', (e) => {
    if (!ringingIds.size) return;
    if (e.target.closest('button, input, label, .chip, a')) return;
    dismissAlarm();
  });

  ctx.on('data', render);
  ctx.interval(() => {
    const now = Date.now();
    if (now - tickAt < 240) return;
    tickAt = now;
    updateClocks();
  }, 250);
  ctx.on('wait:done', ({ name }) => {
    ctx.toast('「' + (name || '等待闹钟') + '」等待结束', 3200);
    render();
  });
  ctx.on('wait:alarm-start', renderAlarm);
  ctx.on('wait:alarm-stop', renderAlarm);

  render();
  return card;
}
