// 专注模式：铺满窗口的沉浸层，只保留「在种的植物 + 计时 + 关键按钮」。
// 背景走 Forest 那种虚化场景：四张横版柔光插画轮换，切换时交叉淡入，
// 上面叠一层缓慢呼吸的光斑和浮尘；换生长阶段仍沿用原来的放大淡出。
import { el, clear } from './dom.js';
import { icon } from './icons.js';
import { fmtCountdownClock, fmtCountupClock } from './time.js';
import { todayStats } from './selectors.js';
import { artBottomGap } from '../data/plant-art-gap.js';
import { growLive, inFlightBonus } from './grow-progress.js';

// 季节只决定“没手动选过时默认用哪张”，用户选过就以选择为准。
// land 是立绘脚下那块「土地」贴图，和背景成对出现：背景不再画中间的空地，
// 由这一层给植物垫出落脚点。
const SCENES = {
  meadow: { name: '草地晨光', src: 'assets/focus/scene_meadow.webp', land: 'assets/focus/land_meadow.webp' },
  pond: { name: '草塘暖阳', src: 'assets/focus/scene_pond.webp', land: 'assets/focus/land_pond.webp' },
  underwater: { name: '海底静水', src: 'assets/focus/scene_underwater.webp', land: 'assets/focus/land_underwater.webp' },
  snow: { name: '雪原初雪', src: 'assets/focus/scene_snow.webp', land: 'assets/focus/land_snow.webp' },
};
const SCENE_ORDER = ['meadow', 'pond', 'underwater', 'snow'];
const SEASON_SCENE = {
  spring: 'meadow',
  summer: 'pond',
  autumn: 'pond',
  winter: 'snow',
  special: 'meadow',
  fairy: 'meadow',
};
const SCENE_KEY = 'yantu.focus.scene';
const SCENE_FADE_MS = 1150;

const SWAP_MS = 780;

/** 浮尘/雪花：固定种子生成，位置与节奏每次打开一致，不会乱跳 */
function buildMotes() {
  const layer = el('div', { class: 'fm-motes' });
  let seed = 20261204;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // 56 颗：远处细一点、近处大一点，铺满整屏才像空气里的浮尘
  for (let i = 0; i < 56; i += 1) {
    const near = i % 6 === 0;
    const size = (1.8 + rnd() * 4.4) * (near ? 1.7 : 1);
    layer.append(el('i', {
      class: 'fm-mote' + (near ? ' is-near' : ''),
      style: [
        'left:' + (rnd() * 100).toFixed(2) + '%',
        'top:' + (16 + rnd() * 74).toFixed(2) + '%',
        'width:' + size.toFixed(1) + 'px',
        'height:' + size.toFixed(1) + 'px',
        '--dur:' + (14 + rnd() * 22).toFixed(1) + 's',
        '--delay:' + (-rnd() * 30).toFixed(1) + 's',
        '--o:' + (0.18 + rnd() * 0.5).toFixed(2),
        '--dx:' + ((rnd() * 2 - 1) * 46).toFixed(0) + 'px',
      ].join(';'),
    }));
  }
  return layer;
}

export function createFocusMode({ store, timer, bus, toast, confirm, registry, onOpenChange }) {
  let root = null;
  let open = false;
  let ticker = null;
  let swapTimer = null;
  let hideTimer = null;
  let frontIsA = true;
  let artSrc = '';
  let artPlantId = '';
  let artStage = -1;
  let lastLiveMinute = -1;
  let themeSeason = '';

  // 背景：两层 img 交叉淡入，sceneFront 指向当前可见的那一层
  let sceneFront = null;
  let sceneKey = '';

  const refs = {};

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (e) {
      toast('全屏切换失败，可以试试 Esc');
    }
    syncFullButton();
  }

  function syncFullButton() {
    if (!refs.full) return;
    const on = !!document.fullscreenElement;
    refs.full.innerHTML = icon(on ? 'compress' : 'expand');
    refs.full.title = on ? '退出全屏' : '全屏';
    refs.full.setAttribute('aria-label', on ? '退出全屏' : '全屏');
    refs.full.setAttribute('aria-pressed', on ? 'true' : 'false');
    refs.full.classList.toggle('is-on', on);
  }

  function readScene() {
    try { return localStorage.getItem(SCENE_KEY) || ''; } catch (e) { return ''; }
  }

  function writeScene(key) {
    try { localStorage.setItem(SCENE_KEY, key); } catch (e) { /* 忽略 */ }
  }

  function markPicker(key) {
    if (!refs.picker) return;
    refs.picker.querySelectorAll('.fm-scene-opt').forEach((btn) => {
      const on = btn.dataset.scene === key;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function setPicker(show) {
    if (!refs.picker || !refs.bg) return;
    refs.picker.hidden = !show;
    refs.bg.classList.toggle('is-on', show);
    refs.bg.setAttribute('aria-expanded', show ? 'true' : 'false');
  }

  /** 换背景：新图先铺在下层并解码完，再把上层淡出，避免中间闪一帧底色 */
  function paintScene(key) {
    const item = SCENES[key];
    if (!root || !refs.sceneA || !item) return;
    sceneKey = key;
    markPicker(key);

    if (!sceneFront) {
      sceneFront = refs.sceneA;
      sceneFront.dataset.src = item.src;
      sceneFront.src = item.src;
      sceneFront.style.zIndex = '2';
      sceneFront.classList.add('is-on');
      refs.sceneB.classList.remove('is-on');
      root.dataset.scene = key;
      if (refs.land && item.land) refs.land.src = item.land;
      return;
    }

    const back = sceneFront === refs.sceneA ? refs.sceneB : refs.sceneA;
    if (back === sceneFront) return;
    if (back.dataset.src === item.src && back.classList.contains('is-on')) return;

    back.style.zIndex = '1';
    sceneFront.style.zIndex = '2';
    back.classList.remove('is-on');

    const commit = () => {
      // 新图垫在下层直接铺满（这一帧不做透明度过渡），再由上层旧图淡出揭开。
      // 两层同时半透明会叠出一层发灰的“雾”，文字对比度也会跟着掉。
      back.classList.add('is-snap');
      back.classList.add('is-on');
      const old = sceneFront;
      sceneFront = back;
      // 土地层和背景同步换，别让植物脚下短暂空一块
      if (refs.land && item.land) refs.land.src = item.land;
      // 配色（文字、遮罩、光斑）等淡入走到一半再换：前半段旧文字压在旧画上、
      // 后半段新文字压在新画上，任何时刻都不会出现「白字压亮地」的瞬间。
      setTimeout(() => {
        if (sceneKey === key) root.dataset.scene = key;
      }, Math.round(SCENE_FADE_MS * 0.42));
      requestAnimationFrame(() => { back.classList.remove('is-snap'); });
      // 让旧图再等一帧才开始淡出，避免和上面这一帧挤在一起
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (sceneFront !== old) old.classList.remove('is-on');
      }));
      setTimeout(() => {
        if (sceneFront !== old) {
          old.removeAttribute('src');
          old.dataset.src = '';
        }
      }, SCENE_FADE_MS);
    };

    if (back.dataset.src === item.src && back.complete && back.naturalWidth) {
      commit();
      return;
    }

    back.dataset.src = item.src;
    back.src = item.src;
    if (back.complete && back.naturalWidth) commit();
    else {
      back.addEventListener('load', commit, { once: true });
      back.addEventListener('error', commit, { once: true });
    }
  }

  /** 打开时 / 换季时对齐背景：手动选过就固定，没选过跟季节走 */
  function syncScene() {
    if (!root) return;
    const saved = readScene();
    const key = SCENES[saved] ? saved : (SEASON_SCENE[themeSeason] || 'meadow');
    if (key === sceneKey && sceneFront) return;
    paintScene(key);
  }

  function pickScene(key, fromKeyboard) {
    if (!SCENES[key]) return;
    writeScene(key);
    paintScene(key);
    setPicker(false);
    // 键盘选中才把焦点交回按钮；鼠标点完别留下橙色焦点环
    if (fromKeyboard && refs.bg) refs.bg.focus();
  }

  function build() {
    if (root) return;

    const sceneA = el('img', { class: 'fm-scene', alt: '', decoding: 'async' });
    const sceneB = el('img', { class: 'fm-scene', alt: '', decoding: 'async' });
    const scenes = el('div', { class: 'fm-scenes', 'aria-hidden': 'true' }, [
      sceneA,
      sceneB,
      el('div', { class: 'fm-light', 'aria-hidden': 'true' }, [
        el('i', { class: 'fm-light-patch' }),
        buildMotes(),
      ]),
      el('div', { class: 'fm-veil' }),
    ]);

    const artA = el('img', { class: 'fm-art', alt: '', decoding: 'async' });
    const artB = el('img', { class: 'fm-art', alt: '', decoding: 'async' });
    const primary = el('button', { class: 'fm-btn is-primary', type: 'button' });
    const stop = el('button', { class: 'fm-btn', type: 'button' });
    const exit = el('button', { class: 'fm-exit', type: 'button', title: '退出专注模式（Esc）', 'aria-label': '退出专注模式' });
    exit.innerHTML = icon('close');
    const full = el('button', { class: 'fm-full', type: 'button', title: '全屏', 'aria-label': '全屏', 'aria-pressed': 'false' });
    full.innerHTML = icon('expand');
    const bg = el('button', {
      class: 'fm-bg',
      type: 'button',
      title: '切换背景',
      'aria-label': '切换背景',
      'aria-expanded': 'false',
    });
    bg.innerHTML = icon('spark');

    const picker = el('div', { class: 'fm-scene-picker', hidden: true, 'aria-label': '选择专注背景' });
    SCENE_ORDER.forEach((key) => {
      const item = SCENES[key];
      const opt = el('button', {
        class: 'fm-scene-opt',
        type: 'button',
        dataset: { scene: key },
        title: item.name,
        'aria-pressed': 'false',
      }, [
        el('i', { class: 'fm-scene-thumb', style: "background-image:url('" + item.src + "')" }),
        el('span', { class: 'fm-scene-name', text: item.name }),
      ]);
      opt.addEventListener('click', (e) => pickScene(key, e.detail === 0));
      picker.append(opt);
    });

    const tag = el('div', { class: 'fm-tag' });
    const task = el('div', { class: 'fm-task', hidden: true }, [
      el('span', { class: 'fm-task-label', text: '当前任务' }),
      el('strong', { class: 'fm-task-name', text: '' }),
    ]);
    const clock = el('div', { class: 'fm-clock', text: '00:00' });
    const sub = el('p', { class: 'fm-sub', text: '' });
    const emptyLine = el('p', { class: 'fm-empty-line', text: '今天的地还空着，去小森林种一棵吧' });
    const empty = el('div', { class: 'fm-empty' }, [emptyLine]);

    root = el('section', {
      class: 'focus-mode',
      'aria-hidden': 'true',
      'aria-label': '专注模式',
      'data-open': '0',
    }, [
      scenes,
      el('div', { class: 'fm-main' }, [
        el('header', { class: 'fm-top' }, [
          el('div', { class: 'fm-top-left' }, [task, tag]),
          el('div', { class: 'fm-top-right' }, [
            el('div', { class: 'fm-top-acts' }, [bg, full, exit]),
            picker,
          ]),
        ]),
        el('div', { class: 'fm-stage' }, [
          el('div', { class: 'fm-glow' }),
          el('div', { class: 'fm-art-stack' }, [
            // 土地层：跟着立绘走，始终垫在立绘和摆动层下面
            el('img', { class: 'fm-land', alt: '', decoding: 'async', 'aria-hidden': 'true' }),
            el('div', { class: 'fm-ground', 'aria-hidden': 'true' }, [
              el('i', { class: 'fm-ground-bed' }),
              el('i', { class: 'fm-ground-grass' }),
            ]),
            // 摆动层单独一层：立绘换图用的是自身的 scale/translate 动画，
            // 摇摆挂在外层就不会和它抢 transform，换图、刷新数据都不会打断摆动
            el('div', { class: 'fm-art-sway' }, [
              // 补底：素材画布底部留白各家不同，这里按每张图把可见底边压到同一条地面线
              el('div', { class: 'fm-art-shift' }, [artA, artB]),
            ]),
          ]),
          empty,
        ]),
        el('div', { class: 'fm-clock-zone' }, [
          clock,
          sub,
          el('div', { class: 'fm-actions' }, [primary, stop]),
        ]),
      ]),
    ]);

    refs.artA = artA;
    refs.artB = artB;
    refs.sceneA = sceneA;
    refs.sceneB = sceneB;
    refs.primary = primary;
    refs.stop = stop;
    refs.exit = exit;
    refs.full = full;
    refs.bg = bg;
    refs.picker = picker;
    refs.tag = tag;
    refs.task = task;
    refs.taskName = task.querySelector('.fm-task-name');
    refs.clock = clock;
    refs.sub = sub;
    refs.empty = empty;
    refs.stack = root.querySelector('.fm-art-stack');
    refs.shift = root.querySelector('.fm-art-shift');
    refs.land = root.querySelector('.fm-land');

    exit.addEventListener('click', () => close());
    full.addEventListener('click', () => toggleFullscreen());
    document.addEventListener('fullscreenchange', syncFullButton);

    bg.addEventListener('click', () => setPicker(picker.hidden));
    // 点空白处收面板；用冒泡阶段，避免和按钮自己的 toggle 打架
    document.addEventListener('click', (e) => {
      if (!refs.picker || refs.picker.hidden) return;
      if (refs.picker.contains(e.target) || (refs.bg && refs.bg.contains(e.target))) return;
      setPicker(false);
    });

    primary.addEventListener('click', () => {
      const s = timer.snapshot();
      try {
        if (s.status === 'idle') {
          if (s.kind === 'focus') {
            timer.startFocus({
              minutes: s.mode === 'countup' ? 0 : Math.round(s.targetMs / 60000),
              mode: s.mode,
              taskId: s.taskId,
            });
          } else {
            timer.startBreak();
          }
        } else {
          timer.toggle();
        }
      } catch (e) {
        toast('计时启动失败，请重试');
      }
      renderClock();
    });

    stop.addEventListener('click', async () => {
      const s = timer.snapshot();
      if (s.status === 'idle') return;
      const isBreak = s.kind === 'break' || s.kind === 'long';
      if (isBreak) {
        timer.skipBreak();
        renderClock();
        return;
      }
      const mins = Math.floor(s.elapsedMs / 60000);
      const isCountup = s.mode === 'countup';
      const ok = await confirm({
        title: isCountup ? '结束这次正计时？' : '结束这一轮？',
        body: mins >= 1
          ? (isCountup
            ? '已正计时 ' + mins + ' 分钟，会按实际时长记一条「正计时」记录（不满 1 分钟才不算），不占番茄个数。'
            : '已专注 ' + mins + ' 分钟，会按实际时长记入统计（不满 1 分钟才不算），只是不算完成一个番茄。')
          : '还没到 1 分钟，结束不会留下记录。',
        okText: mins >= 1 ? '结束并记录' : '结束',
        danger: true,
      });
      if (!ok) return;
      try { timer.abandon(); } catch (e) { toast('结束失败，请重试'); }
      renderClock();
    });

    document.body.append(root);
  }

  /** 取当前在种的植物与阶段；没有就返回 null */
  function currentPlant() {
    const cur = store.get().garden && store.get().garden.current;
    if (!cur) return null;
    // 实时口径：存档分钟 + 本轮在途分钟，到节点就切立绘（落账仍只在会话结束时发生）
    const live = growLive(cur, inFlightBonus(cur, timer));
    if (!live) return null;
    const { plant, need, stageN, stage, minutes } = live;
    return {
      cur,
      plant,
      need,
      stageN,
      stage,
      minutes,
      src: live.src,
      stageNames: live.stageNames,
      bloomed: live.bloomed,
    };
  }

  function clearSwapTimer() {
    if (swapTimer) {
      clearTimeout(swapTimer);
      swapTimer = null;
    }
  }

  /** 素材底部的透明留白按盒子大小换算成像素，补到下面，让可见底边落在盒子底边 */
  function applyArtShift(src) {
    if (!refs.shift || !refs.stack) return;
    const box = Math.min(refs.stack.clientWidth, refs.stack.clientHeight);
    const px = artBottomGap(src) * box;
    refs.shift.style.setProperty('--art-shift', (Math.round(px * 10) / 10) + 'px');
  }

  /** 直接落图（打开时 / 换了一株植物且没有旧图） */
  function paintNow(src) {
    clearSwapTimer();
    const a = refs.artA;
    const b = refs.artB;
    a.className = 'fm-art';
    b.className = 'fm-art';
    a.src = src;
    b.removeAttribute('src');
    frontIsA = true;
    artSrc = src;
    applyArtShift(src);
    root.dataset.animating = '0';
  }

  /** 旧图放大淡出 → 新图从略小、模糊处浮上来 */
  function swapArt(src) {
    clearSwapTimer();
    const front = frontIsA ? refs.artA : refs.artB;
    const back = frontIsA ? refs.artB : refs.artA;
    back.className = 'fm-art is-before';
    back.src = src;
    // 先让新图以“缩小 + 透明”的状态挂上去，再触发离场/入场，避免第一帧闪一下
    void back.offsetWidth;
    front.classList.add('is-leaving');
    back.className = 'fm-art is-entering';
    root.dataset.animating = '1';
    artSrc = src;
    applyArtShift(src);

    swapTimer = setTimeout(() => {
      swapTimer = null;
      front.className = 'fm-art';
      front.removeAttribute('src');
      back.className = 'fm-art';
      frontIsA = !frontIsA;
      root.dataset.animating = '0';
    }, SWAP_MS);
  }

  function renderPlant() {
    if (!root) return;
    const info = currentPlant();
    if (!info) {
      artPlantId = '';
      artStage = -1;
      refs.empty.hidden = false;
      refs.stack.style.visibility = 'hidden';
      refs.tag.textContent = '专注模式';
      lastLiveMinute = -1;
      root.dataset.plant = '';
      root.dataset.artKind = '';
      root.dataset.stage = '';
      root.dataset.src = '';
      syncScene();
      return;
    }

    themeSeason = info.plant.season || 'spring';
    refs.empty.hidden = true;
    refs.stack.style.visibility = 'visible';

    const samePlant = artPlantId === info.plant.id;
    if (!artSrc) paintNow(info.src);
    else if (info.src !== artSrc) swapArt(info.src);

    artPlantId = info.plant.id;
    artStage = info.stage;

    const name = info.stageNames[info.stage] || '';
    clear(refs.tag);
    refs.tag.append(
      el('span', { class: 'fm-tag-dot' }),
      el('span', { class: 'fm-tag-kind', text: '专注模式' }),
      el('span', { class: 'fm-tag-sep', text: '·' }),
      el('strong', { class: 'fm-tag-plant', text: info.plant.name }),
      el('span', { class: 'fm-tag-stage', text: name }),
      el('span', { class: 'fm-tag-min', text: info.minutes + ' / ' + info.need + ' 分钟' }),
    );

    root.dataset.plant = info.plant.id;
    // 花草立绘整体比树小一档（1.5 倍树 = 花草），CSS 按这个标记换尺寸
    root.dataset.artKind = info.plant.type === 'tree' ? 'tree' : 'flower';
    root.dataset.stage = String(info.stage);
    root.dataset.stageCount = String(info.stageN);
    root.dataset.src = artSrc;
    root.dataset.samePlant = samePlant ? '1' : '0';
    lastLiveMinute = info.minutes;

    syncScene();
  }

  /**
   * 实时生长：每分钟只改标签上的分钟数，跨过生长节点才换立绘（走现有交叉淡入）。
   * 存档不动，落账仍由会话结束时的 focus:recorded 触发，所以不会双计。
   */
  function syncLiveProgress() {
    if (!open || !root) return;
    const info = currentPlant();
    if (!info) return;
    if (info.minutes !== lastLiveMinute) {
      lastLiveMinute = info.minutes;
      const minNode = refs.tag ? refs.tag.querySelector('.fm-tag-min') : null;
      if (minNode) minNode.textContent = info.minutes + ' / ' + info.need + ' 分钟';
    }
    if (info.stage !== artStage) renderPlant();
  }

  let lastClock = '';
  let lastSub = '';
  let lastPrimaryText = '';
  let lastStopText = '';

  function renderClock() {
    if (!root) return;
    const s = timer.snapshot();
    const taskTitle = String(s.taskTitle || '').trim();
    refs.task.hidden = !taskTitle;
    if (taskTitle) {
      refs.taskName.textContent = taskTitle;
      refs.task.title = '当前任务：' + taskTitle;
    } else {
      refs.taskName.textContent = '';
      refs.task.removeAttribute('title');
    }
    const isBreak = s.kind === 'break' || s.kind === 'long';
    const ms = s.mode === 'countup' ? s.elapsedMs : s.remainMs;
    const text = s.mode === 'countup' ? fmtCountupClock(ms) : fmtCountdownClock(Math.max(0, ms));
    if (text !== lastClock) {
      refs.clock.textContent = text;
      lastClock = text;
    }

    let phase;
    if (s.status === 'idle') phase = isBreak ? '准备休息' : '准备专注';
    else if (s.status === 'paused') phase = '已暂停';
    else phase = isBreak ? '休息中' : '专注中';

    let sub;
    if (s.status === 'idle') {
      sub = isBreak ? '起身走两步，看看远处' : '一株植物，一段安静的时间';
    } else {
      const stats = todayStats(store.get());
      // 循环次数 = 1：休息时就先说清楚「这一轮结束就停」，免得以为会自动接下一轮
      const tail = s.stopAfterBreak ? ' · 这一轮结束就停' : '';
      sub = phase + ' · 第 ' + s.round + ' 轮 · 今日 ' + stats.count + ' 个' + tail;
    }
    if (sub !== lastSub) {
      refs.sub.textContent = sub;
      lastSub = sub;
    }

    const primaryText = s.status === 'running' ? '暂停' : s.status === 'paused' ? '继续' : (isBreak ? '开始休息' : (s.singleRound && s.round > 1 ? '再来一轮' : '开始专注'));
    if (primaryText !== lastPrimaryText) {
      clear(refs.primary);
      refs.primary.append(
        el('span', { class: 'fm-btn-ico', html: icon(s.status === 'running' ? 'pause' : 'play') }),
        el('span', { text: primaryText }),
      );
      lastPrimaryText = primaryText;
    }

    // 单轮模式的休息里没有「下一轮」，按钮直接说明按下去就等于结束本轮
    const stopText = isBreak
      ? (s.stopAfterBreak ? '结束本轮' : '跳过休息')
      : (s.mode === 'countup' ? '结束并记录' : '结束本轮');
    if (stopText !== lastStopText) {
      refs.stop.textContent = stopText;
      lastStopText = stopText;
    }
    refs.stop.hidden = s.status === 'idle';
    refs.primary.disabled = false;

    root.dataset.clock = text;
    root.dataset.status = s.status;
    root.dataset.kind = s.kind;
  }

  function onKey(e) {
    if (!open || e.key !== 'Escape') return;
    // 应用内确认框开着时，Esc 交给弹窗自己处理，别顺手退出专注模式
    const dlgHost = document.getElementById('dialog-host');
    if (dlgHost && !dlgHost.hidden) return;
    // 面板开着时，Esc 先收面板，而不是直接退出专注模式
    if (refs.picker && !refs.picker.hidden) {
      e.preventDefault();
      e.stopPropagation();
      setPicker(false);
      if (refs.bg) refs.bg.focus();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    close();
  }

  /** 和花园共用一个摇摆开关：花园里按了「暂停动画」，专注页也停在同一姿态 */
  function syncMotion() {
    if (!root) return;
    const ui = (store.get().settings && store.get().settings.ui) || {};
    root.classList.toggle('is-motion-off', ui.gardenMotion === false);
  }

  function openMode() {
    if (open) return;
    build();
    open = true;
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    root.hidden = false;
    root.dataset.open = '1';
    root.setAttribute('aria-hidden', 'false');
    document.documentElement.classList.add('is-focus-mode');
    const shell = document.getElementById('shell');
    if (shell) shell.setAttribute('inert', '');
    artSrc = '';
    artPlantId = '';
    artStage = -1;
    lastLiveMinute = -1;
    themeSeason = '';
    sceneFront = null;
    sceneKey = '';
    lastClock = '';
    lastSub = '';
    lastPrimaryText = '';
    lastStopText = '';
    setPicker(false);
    syncMotion();
    renderPlant();
    renderClock();
    if (!ticker) ticker = setInterval(() => {
      if (document.hidden) return;
      renderClock();
      syncLiveProgress();
    }, 250);
    document.addEventListener('keydown', onKey, true);
    syncFullButton();
    if (onOpenChange) onOpenChange(true);
  }

  function close() {
    if (!open) return;
    open = false;
    if (root) {
      root.dataset.open = '0';
      root.setAttribute('aria-hidden', 'true');
      setPicker(false);
      // 过渡结束后彻底移出命中测试；只靠 visibility 在某些后台窗口会晚一拍。
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        hideTimer = null;
        if (!open && root) {
          root.hidden = true;
          // 收起后释放立绘与背景的已解码位图；下次打开会重新取本地图，避免常驻占显存
          if (refs.artA) refs.artA.removeAttribute('src');
          if (refs.artB) refs.artB.removeAttribute('src');
          if (refs.sceneA) {
            refs.sceneA.removeAttribute('src');
            refs.sceneB.removeAttribute('src');
            refs.sceneA.classList.remove('is-on');
            refs.sceneB.classList.remove('is-on');
            refs.sceneA.dataset.src = '';
            refs.sceneB.dataset.src = '';
          }
          sceneFront = null;
          sceneKey = '';
          root.dataset.src = '';
        }
      }, 420);
    }
    document.documentElement.classList.remove('is-focus-mode');
    const shell = document.getElementById('shell');
    if (shell) shell.removeAttribute('inert');
    if (ticker) {
      clearInterval(ticker);
      ticker = null;
    }
    document.removeEventListener('keydown', onKey, true);
    if (onOpenChange) onOpenChange(false);
  }

  // 计时 / 数据变化时只刷新相关部分；监听器随应用常驻，开销可忽略
  bus.on('timer:state', () => { if (open) renderClock(); });
  bus.on('data', () => { if (open) { renderPlant(); renderClock(); } });
  bus.on('garden:matured', () => { if (open) renderPlant(); });

  return {
    open: openMode,
    close,
    toggle() { if (open) close(); else openMode(); },
    isOpen: () => open,
    get element() { return root; },
  };
}
