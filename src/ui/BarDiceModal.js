import { createLiveDiceHud } from './LiveDiceHud.js';
import { createBarDice3DStage } from '../game/BarDice3DStage.js';
import { createLiveStudioViewport } from './LiveStudioViewport.js';

const DICE_CAM_PRESETS = Object.freeze({
  overview: Object.freeze({
    azimuth: 0.0,
    elevation: 0.56,
    distMul: 0.52,
    targetOffsetRatio: Object.freeze([0, 0.03, 0.02]),
    pauseAutoSpin: true,
  }),
  peek: Object.freeze({
    azimuth: 0.0,
    elevation: 0.4,
    distMul: 0.28,
    targetOffsetRatio: Object.freeze([0, -0.05, 0.3]),
    pauseAutoSpin: true,
  }),
  reveal: Object.freeze({
    azimuth: 0.34,
    elevation: 0.6,
    distMul: 0.56,
    targetOffsetRatio: Object.freeze([0, 0.03, 0.0]),
    pauseAutoSpin: false,
  }),
});
function exitPointerLockSafe() {
  try {
    if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
      document.exitPointerLock();
    }
  } catch {
    /* ignore */
  }
}

/**
 * 绘制 1..6 雕刻矢量骰面 SVG（象牙白底 + 中式红 1 / 红 4 点，0 系统 Emoji）
 * highlight: 可选亮青柠匹配框（用于暗骰保底高亮与开盅揭晓匹配高亮）
 */
function renderDieFaceSvg(face, size = 18, { highlight = false, wild = false } = {}) {
  const f = Math.max(1, Math.min(6, Math.round(Number(face) || 1)));
  const isRed = f === 1 || f === 4;
  const col = isRed ? '#d92638' : '#14181f';
  const fill = highlight ? '#f7fee0' : wild ? '#fff8dc' : '#fbf6ea';
  const stroke = highlight ? '#0c6b58' : wild ? '#d97706' : '#14181f';
  const sw = highlight || wild ? '2.2' : '1.8';
  const map = {
    1: [[10, 10, 2.8]],
    2: [
      [6.2, 6.2, 1.85],
      [13.8, 13.8, 1.85],
    ],
    3: [
      [5.8, 5.8, 1.75],
      [10, 10, 1.75],
      [14.2, 14.2, 1.75],
    ],
    4: [
      [6.2, 6.2, 1.85],
      [13.8, 6.2, 1.85],
      [6.2, 13.8, 1.85],
      [13.8, 13.8, 1.85],
    ],
    5: [
      [5.8, 5.8, 1.7],
      [14.2, 5.8, 1.7],
      [10, 10, 1.7],
      [5.8, 14.2, 1.7],
      [14.2, 14.2, 1.7],
    ],
    6: [
      [6.2, 5.2, 1.65],
      [13.8, 5.2, 1.65],
      [6.2, 10, 1.65],
      [13.8, 10, 1.65],
      [6.2, 14.8, 1.65],
      [13.8, 14.8, 1.65],
    ],
  };
  const dots = (map[f] || map[1])
    .map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}"/>`)
    .join('');
  return `<svg width="${size}" height="${size}" viewBox="0 0 20 20" style="flex:none;display:inline-block;vertical-align:middle" aria-hidden="true"><rect x="1.4" y="1.4" width="17.2" height="17.2" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>${dots}</svg>`;
}

const visualSeat = (i, mine) => (i - Math.max(0, mine) + 4) % 4;

// The island and the fallback viewport share one set of rules and controls.
// Neither the animation channel nor a late HTTP response can replace a newer hand.
export function createBarDiceModal({
  engine,
  renderer,
  sound,
  musicEngine,
  onJoinTable,
  createLiveStage,
  onStartMatch,
  onBid,
  onChallenge,
  onTaunt,
  onLeaveTable,
  onOpenChange,
  onClose,
} = {}) {
  const hasDom = typeof document !== 'undefined' && Boolean(document.body);
  let engineRef = engine,
    stageElapsed = 0,
    vpMountEl,
    studioViewport,
    diceStage,
    overlay,
    hud;
  let tableState,
    tableId,
    generation = 0,
    busy = false,
    receivedAt = 0,
    notice = '';
  let playingLive = false,
    closeAfter = false;
  const liveTaunts = new Map();
  const resolveRenderer = () => renderer || engineRef?.renderer;
  function ensureViewport() {
    if (!hasDom) return null;
    if (!vpMountEl) {
      vpMountEl = document.createElement('div');
      vpMountEl.className = 'lz-dc-vp-mount';
    }
    const r = resolveRenderer();
    if (!r) return null;
    if (!studioViewport || studioViewport.isDisposed) {
      diceStage = createBarDice3DStage();
      studioViewport = createLiveStudioViewport({
        renderer: r,
        engine: engineRef,
        container: vpMountEl,
        maxWidth: 1200,
        maxHeight: 720,
        maxDpr: 1.15,
        minZoom: 0.2,
        fov: 28,
        darkBackdrop: true,
        backgroundColor: 0x0e1624,
        darkBackgroundColor: 0x0e1624,
        showPedestal: false,
        autoSpin: false,
        autoSpinSpeed: 0.16,
        initialPreset: DICE_CAM_PRESETS.overview,
        autoStart: false,
        onTick: (dt) => {
          const step = Math.min(0.05, Math.max(0.001, Number(dt) || 0.016));
          stageElapsed += step;
          diceStage?.update?.(step, stageElapsed);
        },
      });
      studioViewport.setModel(diceStage.group, {
        autoFrame: true,
        disposePrevious: false,
        ownsModel: false,
        sanitize: true,
        keepAdditive: true,
        groundAlign: true,
        preset: DICE_CAM_PRESETS.overview,
        immediate: true,
      });
    }
    return studioViewport;
  }

  function syncStage(t, prev) {
    const mine = t.mySeatIndex;
    const fresh = !prev || prev.round !== t.round || prev.phase !== t.phase;
    if (fresh) diceStage?.resetRound();
    diceStage?.setTable?.(t);
    const allSeatDice = [null, null, null, null];
    t.seats.forEach((s, i) => {
      const vi = visualSeat(i, mine);
      const hand = s?.dice?.length === 5 ? s.dice : t.lastResult?.allSeatDice?.[i];
      diceStage?.setSeatVisible(vi, !!s || t.phase === 'lobby');
      if (hand?.length === 5) {
        allSeatDice[vi] = hand;
        diceStage?.setSeatDice(vi, hand);
      }
    });
    if (t.phase === 'playing') {
      if (fresh) {
        diceStage?.playShake(-1);
        musicEngine?.triggerDiceRattle?.(0.8);
      }
      diceStage?.setActiveTurn(visualSeat(t.turnSeatIndex, mine));
      diceStage?.setPeek(mine >= 0);
      if (prev?.turnId !== t.turnId && mine === t.turnSeatIndex && !fresh) sound?.playUiClick?.();
    } else if (fresh && t.phase === 'reveal' && t.lastResult) {
      diceStage?.playReveal({
        allSeatDice,
        targetFace: t.lastResult.bid?.face || 1,
        zhaiMode: !!t.lastResult.effectiveZhai,
        loserSeatIdx: visualSeat(t.lastResult.loserSeatIndex, mine),
      });
      musicEngine?.triggerRevealDrumroll?.();
    } else if (t.phase === 'lobby') {
      diceStage?.setActiveTurn(-1);
      diceStage?.setPeek(false);
    }
    if (fresh) studioViewport?.setPreset?.(t.phase === 'reveal' ? DICE_CAM_PRESETS.reveal : DICE_CAM_PRESETS.overview);
  }

  function render() {
    if (!hud) return;
    const t = tableState;
    hud.render({ t, busy, notice: notice || t?.notice, taunts: liveTaunts, receivedAt });
  }
  function apply(next, { refresh = false } = {}) {
    if (!hud || !next || next.id !== tableId) return;
    const prev = tableState;
    if (!refresh && next.mySeatIndex < 0 && prev?.mySeatIndex !== -1) return;
    if (prev && (next.updatedAt < prev.updatedAt || (next.updatedAt === prev.updatedAt && next.round < prev.round)))
      return;
    if (next.phase !== prev?.phase || next.turnId !== prev?.turnId || next.proposal?.id !== prev?.proposal?.id)
      notice = '';
    tableState = next;
    receivedAt = performance.now();
    syncStage(next, prev);
    if (next.phase === 'playing') closeAfter = !!next.seats[next.mySeatIndex]?.leaveAfter;
    if (closeAfter && next.phase !== 'playing') {
      closeAfter = false;
      // Keep the result legible without keeping a server seat.
      const key = generation;
      setTimeout(() => {
        if (key === generation) close({ leaveServer: false });
      }, 2600);
    }
    render();
  }
  function fx(msg) {
    if (!hud || msg?.tableId !== tableId) return;
    if (msg.fx === 'taunt' && msg.text) {
      liveTaunts.set(msg.seatIndex, { text: String(msg.text), expiresAt: Date.now() + 4200 });
      render();
    } else if (msg.fx === 'bid') musicEngine?.triggerDiceCupSlam?.();
  }
  async function submit(fn, data = {}) {
    if (!hud || busy) return;
    const key = generation;
    const id = tableId;
    busy = true;
    notice = '';
    render();
    try {
      const r = await fn({ tableId: id, turnId: tableState?.turnId, round: tableState?.round, ...data });
      if (generation !== key) return;
      if (r?.ok || r?.spectating) {
        if (r.table) apply(r.table, { refresh: true });
      } else notice = r?.error || '操作未完成，请重试';
      return r?.ok;
    } catch (e) {
      if (generation === key) notice = e?.message || '连接骰桌失败';
    } finally {
      if (generation === key) {
        busy = false;
        render();
      }
    }
  }
  function open(opts = {}) {
    if (!hasDom) return false;
    if (hud) return true;
    tableId = typeof opts === 'string' ? opts : opts.tableId || 'dice_table_1';
    exitPointerLockSafe();
    generation++;
    busy = closeAfter = false;
    notice = '';
    receivedAt = performance.now();
    overlay = document.createElement('div');
    overlay.className = 'lz-dc-ov';
    overlay.dataset.role = 'bar-dice-modal';
    document.body.appendChild(overlay);
    diceStage = createLiveStage?.(tableId, close);
    playingLive = !!diceStage;
    if (!playingLive) {
      overlay.classList.add('dt-standalone');
      const vp = ensureViewport();
      if (vp) {
        overlay.appendChild(vpMountEl);
        vp.setVisible(true);
        vp.resize();
        vp.start();
      }
    }
    hud = createLiveDiceHud(
      overlay,
      diceStage,
      {
        close,
        join: () => submit(onJoinTable),
        start: (data) => submit(onStartMatch, data),
        bid: (bid) => submit(onBid, bid),
        challenge: () => submit(onChallenge),
        taunt: (text) => submit(onTaunt, { text }),
        after: (cancelAfter) => submit(onLeaveTable, { after: true, cancelAfter }),
        tap: () => sound?.playUiClick?.(),
      },
      renderDieFaceSvg
    );
    if (opts.table) apply(opts.table, { refresh: true });
    onOpenChange?.(true);
    return submit(onJoinTable);
  }
  function close({ leaveServer = true, forceLeave = false } = {}) {
    if (!hud) return;
    generation++;
    const prev = tableState;
    const leave = leaveServer && prev?.mySeatIndex !== -1 && (!closeAfter || forceLeave);
    tableState = null;
    liveTaunts.clear();
    hud.dispose();
    hud = null;
    if (playingLive) {
      diceStage?.dispose();
      diceStage = null;
    } else if (studioViewport) {
      studioViewport.stop();
      studioViewport.setVisible(false);
    }
    overlay.remove();
    overlay = null;
    if (leave) Promise.resolve(onLeaveTable?.({ tableId, round: prev?.round })).catch(() => {});
    onOpenChange?.(false);
    onClose?.();
  }
  function dispose() {
    close({ leaveServer: false });
    studioViewport?.dispose();
    if (!playingLive) diceStage?.dispose();
    diceStage = studioViewport = vpMountEl = null;
  }
  return {
    open,
    close,
    isOpen: () => !!hud,
    getActiveTableId: () => tableId,
    getTableState: () => tableState,
    handleServerTableUpdate: apply,
    handleServerDiceFx: fx,
    refresh: render,
    dispose,
    getStudioViewport: () => studioViewport,
    setEngine: (next) => {
      engineRef = next;
    },
  };
}

export default createBarDiceModal;
