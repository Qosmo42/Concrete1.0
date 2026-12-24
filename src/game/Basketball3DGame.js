import {
  GRAVITY, BALL_RADIUS, POWER_SWISH_CENTER, POWER_SWISH_MIN, POWER_SWISH_MAX,
  POWER_BANK_MIN, POWER_BANK_MAX, hoopTargets, shotArc, advanceBall,
} from './arcade/HoopArc.js';
import {
  ROUND_DURATION, MONEYBALL_WINDOW, BUZZER_MS, chargeAt, streakMultiplier,
  createHoopRound, advanceRound, throwBall,
} from './arcade/HoopRound.js';
import { HOOPS, atStation, stationById } from './arcade/ArcadePlan.js';
import * as THREE from 'three';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 龙城电玩城双筐投篮（Basketball3DGame）
 *
 * 严格工程、美术与碰撞契约：
 * - 0 动态光源（禁用 PointLight / SpotLight），全量复用共享 MeshToonMaterial(getAnimeToonGradient('crisp3')) + MeshBasicMaterial
 * - 0 系统 Emoji（纯 Crisp Anime Neo-Pop 排版 + 纯矢量 SVG，绝不含任何 Extended_Pictographic 字符）
 * - 全部 3D 篮球、轨迹点、篮圈光环、弹簧球网、粒子与地面投影显式标记 userData.obstacle = false; // collision-allow-passthrough: 3D basketball game visual
 * - 对象池零每帧 GC：本地 6 球池 + 远端联机 6 球池 + 14 轨迹球 + 4 爆发光环 + 18 庆贺火花
 * - 真实 3D 抛物线物理（g = -9.81，180 Hz 固定子步）：真实篮板平面反射打板、真实钢制篮圈圆环碰撞/涮筐/空心入网、回球坡回弹
 * - 联机同步：每次出手广播 prop_fx(kind: 'bball_shot', x, y, z, vx, vy, vz, moneyball, swish)，附近在线玩家实时看见真实 3D 篮球飞行与进球
 */

const STYLE_ID = 'lz-bball3d-hud-style-v1';

const LOCAL_BALL_POOL_SIZE = 6;
const REMOTE_BALL_POOL_SIZE = 6;
const ARC_DOT_COUNT = 14;
const BURST_RING_POOL_SIZE = 4;
const SPARK_POOL_SIZE = 18;

const ARCADE_SPOTS = [{label:'右筐'}, {label:'左筐'}];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// ============================================================================
// 1. 共享程序化 Canvas2D 篮球皮革纹理、花球纹理与球网纹理（零外部依赖）
// ============================================================================
let _sharedAssets = null;

function createBasketballCanvasTexture(isMoneyball = false) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (!isMoneyball) {
    // 经典橙色压纹皮革篮球
    ctx.fillStyle = '#e86a24';
    ctx.fillRect(0, 0, w, h);

    // 细微渐变层次与荔枝皮颗粒感
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(255, 198, 128, 0.24)');
    grad.addColorStop(0.5, 'rgba(232, 106, 36, 0.0)');
    grad.addColorStop(1, 'rgba(138, 45, 12, 0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(122, 42, 10, 0.22)';
    for (let y = 4; y < h; y += 6) {
      for (let x = (y % 12 === 0 ? 3 : 0); x < w; x += 6) {
        ctx.fillRect(x, y, 2, 2);
      }
    }
  } else {
    // 终场 10 秒双倍花球：亮金 / 荧光青柠 / 珊瑚粉三色拼片
    const panels = ['#f59e0b', '#ccf73a', '#ff4d5a', '#f59e0b', '#ccf73a', '#ff4d5a'];
    const segW = w / panels.length;
    for (let i = 0; i < panels.length; i++) {
      ctx.fillStyle = panels[i];
      ctx.fillRect(i * segW, 0, segW + 1, h);
    }
    // 顶部与底部亮金星冠帽区
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 0, w, 16);
    ctx.fillRect(0, h - 16, w, 16);
  }

  // 黑色橡胶筋线（赤道线 + 主经线 + 两条 S 弧肋线，旋转时回旋质感极强）
  ctx.strokeStyle = '#14181f';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';

  // 赤道线
  ctx.beginPath();
  ctx.moveTo(0, h * 0.5);
  ctx.lineTo(w, h * 0.5);
  ctx.stroke();

  // 两条正交子午线
  ctx.beginPath();
  ctx.moveTo(w * 0.25, 0);
  ctx.lineTo(w * 0.25, h);
  ctx.moveTo(w * 0.75, 0);
  ctx.lineTo(w * 0.75, h);
  ctx.stroke();

  // 经典篮球双侧弧形筋线
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 4) {
    const t = (x / w) * Math.PI * 2;
    const y = h * 0.5 + Math.sin(t) * (h * 0.32);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.beginPath();
  for (let x = 0; x <= w; x += 4) {
    const t = (x / w) * Math.PI * 2;
    const y = h * 0.5 - Math.sin(t) * (h * 0.32);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createNetAlphaTexture() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);
  // 顶部挂圈白边
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, 8);

  // 交叉菱形尼龙网绳
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 4.2;
  const cols = 10;
  const stepX = w / cols;
  for (let i = -cols; i <= cols * 2; i++) {
    const x0 = i * stepX;
    ctx.beginPath();
    ctx.moveTo(x0, 4);
    ctx.lineTo(x0 + stepX * 2.1, h - 4);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x0, 4);
    ctx.lineTo(x0 - stepX * 2.1, h - 4);
    ctx.stroke();
  }
  // 底部收口节点
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 3.0;
  ctx.beginPath();
  ctx.moveTo(0, h - 5);
  ctx.lineTo(w, h - 5);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function getSharedAssets() {
  if (_sharedAssets) return _sharedAssets;

  const gradientMap = getAnimeToonGradient('crisp3');
  const regularTex = createBasketballCanvasTexture(false);
  const moneyTex = createBasketballCanvasTexture(true);
  const netTex = createNetAlphaTexture();

  const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 20, 16);
  const shadowGeo = new THREE.CircleGeometry(0.18, 14);
  shadowGeo.rotateX(-Math.PI / 2);

  const dotGeo = new THREE.SphereGeometry(0.056, 8, 6);
  const burstRingGeo = new THREE.RingGeometry(0.19, 0.30, 24);
  burstRingGeo.rotateX(-Math.PI / 2);

  const sparkGeo = new THREE.OctahedronGeometry(0.05, 0);

  const regularBallMat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    map: regularTex,
    gradientMap,
  });

  const moneyBallMat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    map: moneyTex,
    gradientMap,
  });

  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x14181f,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  const netMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    map: netTex,
    transparent: true,
    alphaTest: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  _sharedAssets = {
    ballGeo,
    shadowGeo,
    dotGeo,
    burstRingGeo,
    sparkGeo,
    regularTex,
    moneyTex,
    netTex,
    regularBallMat,
    moneyBallMat,
    shadowMat,
    netMat,
  };
  return _sharedAssets;
}

// ============================================================================
// 2. 纯 WebAudio 篮球程序化音效（空心唰网 / 打板闷响 / 铁框清脆 / 运球弹地 / 倒计时 / 蜂鸣器）
// ============================================================================
function createBasketballAudio() {
  let ctx = null;
  let noiseBuf = null;

  function ensureCtx() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!noiseBuf && ctx) {
      const len = Math.floor(ctx.sampleRate * 0.35);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      noiseBuf = buf;
    }
    return ctx;
  }

  function playRelease(isMoneyball = false, gainScale = 1.0) {
    const c = ensureCtx();
    if (!c || gainScale <= 0.02) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isMoneyball ? 240 : 190, t);
    osc.frequency.exponentialRampToValueAtTime(isMoneyball ? 520 : 380, t + 0.085);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.11 * gainScale, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(g).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  function playSwish(streak = 1, isMoneyball = false, gainScale = 1.0) {
    const c = ensureCtx();
    if (!c || gainScale <= 0.02) return;
    const t = c.currentTime;

    // 1. 尼龙球网唰声（带通滤波白噪）
    if (noiseBuf) {
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200, t);
      bp.frequency.exponentialRampToValueAtTime(880, t + 0.2);
      bp.Q.value = 1.6;
      const g = c.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.24 * gainScale, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      src.connect(bp).connect(g).connect(c.destination);
      src.start(t);
      src.stop(t + 0.24);
    }

    // 2. 连击递增和弦提示音
    const baseFreq = 523.25 * Math.pow(1.06, Math.min(8, Math.max(0, streak - 1)));
    const notes = isMoneyball ? [baseFreq, baseFreq * 1.25, baseFreq * 1.5, baseFreq * 2] : [baseFreq, baseFreq * 1.25, baseFreq * 1.5];
    for (let i = 0; i < notes.length; i++) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      const st = t + i * 0.045;
      osc.frequency.setValueAtTime(notes[i], st);
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.11 * gainScale, st + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.22);
      osc.connect(g).connect(c.destination);
      osc.start(st);
      osc.stop(st + 0.24);
    }
  }

  function playBankThud(gainScale = 1.0) {
    const c = ensureCtx();
    if (!c || gainScale <= 0.02) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(68, t + 0.09);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.22 * gainScale, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(g).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  function playRimClank(gainScale = 1.0) {
    const c = ensureCtx();
    if (!c || gainScale <= 0.02) return;
    const t = c.currentTime;
    const freqs = [415, 682, 1045];
    for (let i = 0; i < freqs.length; i++) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i], t);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.94, t + 0.12);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime((i === 0 ? 0.14 : 0.07) * gainScale, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g).connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    }
  }

  function playBounce(intensity = 0.6, gainScale = 1.0) {
    const c = ensureCtx();
    const vol = clamp(intensity, 0.08, 1.0) * gainScale;
    if (!c || vol <= 0.03) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118 + intensity * 35, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.085);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    osc.connect(g).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  function playCountdownBeep(isLast = false) {
    const c = ensureCtx();
    if (!c) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(isLast ? 980 : 740, t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.08, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(g).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  function playBuzzer() {
    const c = ensureCtx();
    if (!c) return;
    const t = c.currentTime;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 920;
    const master = c.createGain();
    master.gain.setValueAtTime(0.001, t);
    master.gain.linearRampToValueAtTime(0.15, t + 0.02);
    master.gain.setValueAtTime(0.14, t + 0.56);
    master.gain.exponentialRampToValueAtTime(0.001, t + 0.78);
    lp.connect(master).connect(c.destination);

    for (const f of [185, 246.9, 311.1]) {
      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.connect(lp);
      osc.start(t);
      osc.stop(t + 0.8);
    }
  }

  function dispose() {
    if (ctx && typeof ctx.close === 'function') {
      ctx.close().catch(() => {});
    }
    ctx = null;
    noiseBuf = null;
  }

  return {
    playRelease,
    playSwish,
    playBankThud,
    playRimClank,
    playBounce,
    playCountdownBeep,
    playBuzzer,
    dispose,
  };
}

// ============================================================================
// 3. Neo-Pop HUD 样式注入（纯 CSS，0 系统 Emoji）
// ============================================================================
function ensureHudStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    /* 3D 投篮挑战期间隐藏常规 HUD 杂项并保留 Toast 提示置顶可见 */
    body.lz-bball3d-active #lz-hud { z-index: 640 !important; pointer-events: none !important; }
    body.lz-bball3d-active #lz-hud > :not(.lz-toasts) { display: none !important; }
    body.lz-bball3d-active #lz-hud .lz-toasts { top: 96px !important; z-index: 640 !important; }
    body.lz-bball3d-active #lz-mp-hud,
    body.lz-bball3d-active #lz-day1-card,
    body.lz-bball3d-active #lz-interact-prompt,
    body.lz-bball3d-active #interact-tip,
    body.lz-bball3d-active .ops-sponsor-fab { display: none !important; }

    body.lz-bball3d-active #viewport { touch-action: none; }
    .lz-bb3-root {
      position: fixed;
      inset: 0;
      z-index: 620;
      pointer-events: none;
      font-family: "PingFang SC", "Microsoft YaHei", "Barlow Condensed", sans-serif;
      color: #14181f;
      user-select: none;
      -webkit-touch-callout: none;
      touch-action: none;
    }
    .lz-bb3-top {
      position: absolute;
      top: 18px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 18px;
      background: #ffffff;
      border: 3px solid #14181f;
      border-radius: 16px;
      box-shadow: 4px 4px 0 #14181f;
    }
    .lz-bb3-venue {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding-right: 12px;
      border-right: 2px solid #e2e8f0;
      max-width: 240px;
    }
    .lz-bb3-venue-name {
      font-size: 13px;
      font-weight: 900;
      color: #14181f;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lz-bb3-spot-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      font-weight: 800;
      color: #0c6b58;
    }
    .lz-bb3-stat {
      display: flex;
      flex-direction: column;
      align-items: center;
      min-width: 68px;
    }
    .lz-bb3-stat-k {
      font-size: 10px;
      font-weight: 900;
      letter-spacing: 0.06em;
      color: #64748b;
      text-transform: uppercase;
    }
    .lz-bb3-stat-v {
      font-size: 26px;
      font-weight: 900;
      line-height: 1.05;
      font-variant-numeric: tabular-nums;
      color: #14181f;
    }
    .lz-bb3-stat-v.time-hot {
      color: #e11d48;
    }
    .lz-bb3-streak-pill {
      padding: 5px 11px;
      border-radius: 999px;
      border: 2.5px solid #14181f;
      background: #ccf73a;
      color: #14181f;
      font-size: 12px;
      font-weight: 900;
      white-space: nowrap;
      display: none;
    }
    .lz-bb3-streak-pill.show {
      display: inline-flex;
    }
    .lz-bb3-streak-pill.hot {
      background: #f59e0b;
      color: #14181f;
    }
    .lz-bb3-streak-pill.fire {
      background: #ff4d5a;
      color: #ffffff;
    }
    .lz-bb3-money-banner {
      position: absolute;
      top: 90px;
      left: 50%;
      transform: translateX(-50%);
      padding: 6px 16px;
      border-radius: 999px;
      border: 2.5px solid #14181f;
      background: linear-gradient(90deg, #f59e0b 0%, #ccf73a 52%, #ff4d5a 100%);
      color: #14181f;
      font-size: 13px;
      font-weight: 900;
      box-shadow: 3px 3px 0 #14181f;
      display: none;
    }
    .lz-bb3-money-banner.show {
      display: block;
    }
    .lz-bb3-top-right {
      position: absolute;
      top: 18px;
      right: 20px;
      display: flex;
      gap: 8px;
      pointer-events: auto;
    }
    .lz-bb3-btn {
      appearance: none;
      border: 2.5px solid #14181f;
      border-radius: 12px;
      background: #ffffff;
      color: #14181f;
      font-size: 13px;
      font-weight: 900;
      padding: 8px 14px;
      cursor: pointer;
      box-shadow: 3px 3px 0 #14181f;
      transition: transform 0.08s ease;
    }
    .lz-bb3-btn:hover {
      transform: translate(-1px, -1px);
    }
    .lz-bb3-btn:active {
      transform: translate(2px, 2px);
      box-shadow: 1px 1px 0 #14181f;
    }
    .lz-bb3-btn.primary {
      background: #ccf73a;
      color: #14181f;
    }
    .lz-bb3-root.bonus-away [data-act=spot] { background:#fde489; }
    .lz-bb3-root.bonus-away .lz-bb3-spot-chip { color:#b2450f; }
    .lz-bb3-aim-dot.wide { background:#ff724a; }
    .lz-bb3-venue .lz-bb3-spot-chip { white-space:nowrap; }
    .lz-bb3-root .lz-bb3-callout { top:26%; padding:6px 14px; font-size:17px; }
    .lz-bb3-root:has(.lz-bb3-summary-mask.show)>:not(.lz-bb3-summary-mask) { display:none; }
    @media(max-width:765px) and (orientation:portrait) {
      .lz-bb3-root .lz-bb3-top { justify-content:space-between; }
      .lz-bb3-root .lz-bb3-stat { min-width:40px; }
      .lz-bb3-root .lz-bb3-streak-pill { position:absolute; top:calc(100% + 14px); left:0; padding:4px 7px; font-size:12px; }
      .lz-bb3-root .lz-bb3-kbd-txt { display:none; }
    }
    @media(max-height:560px) and (orientation:landscape) {
      .lz-bb3-root .lz-bb3-callout { top:23%; padding:4px 10px; font-size:14px; border-width:2px; }
      .lz-bb3-root .lz-bb3-money-banner { left:auto; right:12px; transform:none; }
    }
    .lz-bb3-callout {
      position: absolute;
      top: 34%;
      left: 50%;
      transform: translate(-50%, -50%) scale(0.85);
      padding: 9px 22px;
      border-radius: 14px;
      border: 3px solid #14181f;
      background: #ccf73a;
      color: #14181f;
      font-size: 22px;
      font-weight: 900;
      letter-spacing: 0.02em;
      box-shadow: 4px 4px 0 #14181f;
      opacity: 0;
      transition: opacity 0.14s ease, transform 0.14s ease;
      white-space: nowrap;
    }
    .lz-bb3-callout.show {
      opacity: 1;
      transform: translate(-50%, -62%) scale(1);
    }
    .lz-bb3-callout.bank {
      background: #f59e0b;
      color: #14181f;
    }
    .lz-bb3-callout.money {
      background: #ff4d5a;
      color: #ffffff;
    }
    .lz-bb3-callout.miss {
      background: #ffffff;
      color: #475569;
      font-size: 16px;
    }
    .lz-bb3-bottom {
      position: absolute;
      bottom: 22px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 9px;
      width: min(460px, 90vw);
    }
    .lz-bb3-aim-row {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 240px;
      padding: 4px 10px;
      background: rgba(255, 255, 255, 0.94);
      border: 2px solid #14181f;
      border-radius: 999px;
      box-shadow: 2px 2px 0 #14181f;
    }
    .lz-bb3-aim-tag {
      font-size: 11px;
      font-weight: 900;
      color: #14181f;
      white-space: nowrap;
    }
    .lz-bb3-aim-track {
      position: relative;
      flex: 1;
      height: 8px;
      border-radius: 999px;
      background: #e2e8f0;
      border: 1.5px solid #14181f;
    }
    .lz-bb3-aim-center {
      position: absolute;
      left: 50%;
      top: -2px;
      width: 10%;
      height: 10px;
      transform: translateX(-50%);
      background: #0c6b58;
      border-radius: 2px;
    }
    .lz-bb3-aim-dot {
      position: absolute;
      top: 50%;
      left: 50%;
      width: 12px;
      height: 12px;
      transform: translate(-50%, -50%);
      border-radius: 50%;
      background: #ccf73a;
      border: 2px solid #14181f;
    }
    .lz-bb3-meter-card {
      width: 100%;
      padding: 10px 14px 11px;
      background: #ffffff;
      border: 3px solid #14181f;
      border-radius: 16px;
      box-shadow: 4px 4px 0 #14181f;
    }
    .lz-bb3-meter-labels {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
      font-size: 11px;
      font-weight: 900;
    }
    .lz-bb3-zone-tags {
      display: flex;
      gap: 8px;
    }
    .lz-bb3-tag-swish {
      color: #14181f;
      background: #ccf73a;
      padding: 1px 7px;
      border-radius: 6px;
      border: 1.5px solid #14181f;
    }
    .lz-bb3-tag-bank {
      color: #14181f;
      background: #f59e0b;
      padding: 1px 7px;
      border-radius: 6px;
      border: 1.5px solid #14181f;
    }
    .lz-bb3-meter-track {
      position: relative;
      width: 100%;
      height: 22px;
      border-radius: 10px;
      background: #1e293b;
      border: 2.5px solid #14181f;
      overflow: hidden;
    }
    .lz-bb3-zone-swish {
      position: absolute;
      top: 0;
      bottom: 0;
      left: ${POWER_SWISH_MIN*100}%;
      width: ${(POWER_SWISH_MAX-POWER_SWISH_MIN)*100}%;
      background: rgba(204, 247, 58, 0.85);
      border-left: 2px solid #14181f;
      border-right: 2px solid #14181f;
    }
    .lz-bb3-zone-bank {
      position: absolute;
      top: 0;
      bottom: 0;
      left: ${POWER_BANK_MIN*100}%;
      width: ${(POWER_BANK_MAX-POWER_BANK_MIN)*100}%;
      background: rgba(245, 158, 11, 0.88);
      border-left: 2px solid #14181f;
      border-right: 2px solid #14181f;
    }
    .lz-bb3-meter-fill {
      position: absolute;
      top: 0;
      left: 0;
      bottom: 0;
      width: 0%;
      background: linear-gradient(90deg, rgba(56, 189, 248, 0.65), rgba(204, 247, 58, 0.72), rgba(245, 158, 11, 0.78), rgba(255, 77, 90, 0.82));
      pointer-events: none;
    }
    .lz-bb3-meter-needle {
      position: absolute;
      top: -2px;
      bottom: -2px;
      left: 0%;
      width: 6px;
      transform: translateX(-50%);
      background: #ffffff;
      border: 2px solid #14181f;
      border-radius: 4px;
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.5);
    }
    .lz-bb3-controls-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-top: 8px;
    }
    .lz-bb3-hints {
      font-size: 11px;
      font-weight: 800;
      color: #475569;
      line-height: 1.35;
    }
    .lz-bb3-shoot-btn {
      pointer-events: auto;
      appearance: none;
      border: 2.5px solid #14181f;
      border-radius: 12px;
      background: #ccf73a;
      color: #14181f;
      font-size: 13px;
      font-weight: 900;
      padding: 8px 16px;
      cursor: pointer;
      white-space: nowrap;
      box-shadow: 3px 3px 0 #14181f;
      touch-action: none;
      user-select: none;
      -webkit-touch-callout: none;
    }
    .lz-bb3-shoot-btn.charging {
      background: #f59e0b;
      transform: translate(1px, 1px);
      box-shadow: 1px 1px 0 #14181f;
    }
    .lz-bb3-summary-mask {
      position: absolute;
      inset: 0;
      padding: 12px;
      box-sizing: border-box;
      background: rgba(20, 24, 31, 0.42);
      display: none;
      align-items: center;
      justify-content: center;
      pointer-events: auto;
    }
    .lz-bb3-summary-mask.show {
      display: flex;
    }
    .lz-bb3-summary-card {
      width: min(420px, 90vw);
      max-height: calc(100% - 12px);
      max-height: calc(100dvh - 16px);
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
      box-sizing: border-box;
      background: #ffffff;
      border: 3px solid #14181f;
      border-radius: 20px;
      box-shadow: 6px 6px 0 #14181f;
      padding: 20px 22px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .lz-bb3-summary-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .lz-bb3-summary-title {
      font-size: 20px;
      font-weight: 900;
      color: #14181f;
    }
    .lz-bb3-pb-badge {
      padding: 4px 10px;
      border-radius: 999px;
      border: 2px solid #14181f;
      background: #ccf73a;
      color: #14181f;
      font-size: 11px;
      font-weight: 900;
      display: none;
    }
    .lz-bb3-pb-badge.show {
      display: inline-block;
    }
    .lz-bb3-summary-score {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      padding: 12px 16px;
      background: #f8fafc;
      border: 2.5px solid #14181f;
      border-radius: 14px;
    }
    .lz-bb3-summary-score-num {
      font-size: 40px;
      font-weight: 900;
      color: #14181f;
      line-height: 1;
    }
    .lz-bb3-summary-reward {
      padding: 5px 12px;
      border-radius: 10px;
      border: 2px solid #14181f;
      background: #ccf73a;
      color: #14181f;
      font-size: 14px;
      font-weight: 900;
    }
    .lz-bb3-summary-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
    }
    .lz-bb3-summary-cell {
      padding: 8px 6px;
      text-align: center;
      border: 2px solid #14181f;
      border-radius: 12px;
      background: #ffffff;
    }
    .lz-bb3-summary-cell-k {
      font-size: 10px;
      font-weight: 800;
      color: #64748b;
    }
    .lz-bb3-summary-cell-v {
      font-size: 16px;
      font-weight: 900;
      color: #14181f;
      margin-top: 2px;
    }
    .lz-bb3-summary-rank {
      border-radius: 8px;
      padding: 5px 10px;
      background: #ddf6f0;
      color: #075552;
      text-align: center;
      font-size: 13px;
      font-weight: 800;
    }
    .lz-bb3-summary-actions {
      display: flex;
      gap: 10px;
    }
    .lz-bb3-summary-actions .lz-bb3-btn {
      flex: 1;
      padding: 11px 14px;
      font-size: 14px;
    }
    .lz-bb3-hint-touch { display: none; }
    @media (pointer: coarse) {
      .lz-bb3-kbd-txt,
      .lz-bb3-hint-desk { display: none !important; }
      .lz-bb3-hint-touch { display: inline; }
    }
    body.lz-touch-active .lz-bb3-kbd-txt,
    body.lz-touch-active .lz-bb3-hint-desk { display: none !important; }
    body.lz-touch-active .lz-bb3-hint-touch { display: inline; }

    @media (max-width: 768px) and (orientation: portrait) {
      .lz-bb3-top {
        top: max(10px, env(safe-area-inset-top, 0px));
        left: 8px;
        right: 8px;
        transform: none;
        padding: 6px 10px;
        gap: 6px;
        justify-content: space-between;
        box-sizing: border-box;
      }
      .lz-bb3-venue {
        max-width: 116px;
        padding-right: 8px;
      }
      .lz-bb3-venue-name { font-size: 11.5px; }
      .lz-bb3-spot-chip { font-size: 10px; }
      .lz-bb3-stat { min-width: 44px; }
      .lz-bb3-stat-v { font-size: 19px; }
      .lz-bb3-top-right {
        top: calc(max(10px, env(safe-area-inset-top, 0px)) + 64px);
        left: 8px;
        right: 8px;
        justify-content: flex-end;
        gap: 6px;
      }
      .lz-bb3-btn { padding: 6px 10px; font-size: 12px; }
      .lz-bb3-money-banner {
        top: calc(max(10px, env(safe-area-inset-top, 0px)) + 106px);
        font-size: 11.5px;
        padding: 4px 12px;
      }
      .lz-bb3-bottom {
        bottom: max(12px, env(safe-area-inset-bottom, 0px));
        width: calc(100vw - 16px);
        gap: 6px;
      }
      .lz-bb3-summary-card { width: min(420px, calc(100vw - 20px)); padding: 14px 14px; gap: 10px; }
    }

    @media (max-height: 560px) and (orientation: landscape) {
      .lz-bb3-top {
        top: max(8px, env(safe-area-inset-top, 0px));
        left: max(10px, env(safe-area-inset-left, 0px));
        transform: none;
        padding: 5px 10px;
        gap: 8px;
        max-width: calc(100vw - 210px);
        box-sizing: border-box;
      }
      .lz-bb3-venue { max-width: 122px; padding-right: 8px; }
      .lz-bb3-venue-name { font-size: 11.5px; }
      .lz-bb3-spot-chip { font-size: 10px; }
      .lz-bb3-stat { min-width: 44px; }
      .lz-bb3-stat-k { font-size: 9px; }
      .lz-bb3-stat-v { font-size: 18px; }
      .lz-bb3-streak-pill { padding: 3px 8px; font-size: 11px; }
      .lz-bb3-top-right {
        top: max(8px, env(safe-area-inset-top, 0px));
        right: max(10px, env(safe-area-inset-right, 0px));
        gap: 5px;
      }
      .lz-bb3-btn { padding: 5px 9px; font-size: 11.5px; border-radius: 10px; }
      .lz-bb3-money-banner { top: 56px; font-size: 11px; padding: 3px 11px; }
      .lz-bb3-callout { top: 36%; font-size: 17px; padding: 6px 14px; }
      .lz-bb3-bottom {
        bottom: max(8px, env(safe-area-inset-bottom, 0px));
        gap: 4px;
        width: min(450px, calc(100vw - 24px));
      }
      .lz-bb3-aim-row {
        position: absolute; bottom: 26px; left: 12px; width: min(52%, 225px);
        padding: 0; border: 0; box-shadow: none; background: transparent;
      }
      .lz-bb3-meter-card { padding: 6px 10px 7px; border-radius: 13px; }
      .lz-bb3-meter-labels { margin-bottom: 4px; font-size: 10.5px; }
      .lz-bb3-meter-track { height: 16px; }
      .lz-bb3-controls-row { margin-top: 5px; }
      .lz-bb3-hints { font-size: 10.5px; padding-top: 14px; }
      .lz-bb3-hint-extra { display:none; }
      .lz-bb3-shoot-btn { padding: 6px 14px; font-size: 12.5px; }
      .lz-bb3-summary-mask { padding: 6px; }
      .lz-bb3-summary-card { width: min(500px, calc(100vw - 20px)); max-height: 100%; padding: 10px 14px; gap: 8px; border-radius: 15px; }
      .lz-bb3-summary-title { font-size: 16px; }
      .lz-bb3-summary-score { padding: 7px 12px; }
      .lz-bb3-summary-score-num { font-size: 28px; }
      .lz-bb3-summary-cell { padding: 5px 4px; }
      .lz-bb3-summary-cell-v { font-size: 14px; }
      .lz-bb3-summary-actions .lz-bb3-btn { padding: 8px 12px; font-size: 13px; }
    }
  `;
  document.head.appendChild(style);
}

// ============================================================================
// 4. 工厂函数：createBasketball3DGame
// ============================================================================
export function createBasketball3DGame({
  engine = null,
  player = null,
  progressStore = null,
  multiplayer = null,
  leaderboardClient = null,
  sound = null,
  onOpenChange = null,
  onRoundComplete = null,
} = {}) {
  let disposed = false;
  const assets = getSharedAssets();
  const sfx = createBasketballAudio();

  const group = new THREE.Group();
  group.name = 'Basketball3DGameGroup';
  group.userData.obstacle = false; // collision-allow-passthrough: 3D basketball game visual
  if (engine?.scene && typeof engine.scene.add === 'function') {
    engine.scene.add(group);
  }

  // 白膜与三渲二材质联动
  const syncClayMode = (mode) => {
    const isClay = mode === 'clay';
    assets.regularBallMat.color.setHex(isClay ? 0xe5e0d6 : 0xffffff);
    assets.moneyBallMat.color.setHex(isClay ? 0xeae5db : 0xffffff);
    assets.regularBallMat.needsUpdate = true;
    assets.moneyBallMat.needsUpdate = true;
  };
  syncClayMode(engine?.materials?.mode || 'toon');
  const unsubClayMode = engine?.materials?.onModeChange?.((m) => syncClayMode(m)) || null;

  // --------------------------------------------------------------------------
  // 4.1 万象城双筐机
  // --------------------------------------------------------------------------
  const hoopsList = HOOPS.map(s => {
    const targets = hoopTargets(s);
    return { ...s, ...targets[0], targets, altRim:targets[1], groundY:s.y };
  });
  const hoopsById = new Map(hoopsList.map(s => [s.id,s]));
  const getHoops = () => hoopsList.slice();

  function tagVisualOnly(obj) {
    obj.userData.obstacle = false; // collision-allow-passthrough: 3D basketball game visual
    obj.userData.skipPlanarReflection = true;
    obj.castShadow = false;
    obj.receiveShadow = false;
    return obj;
  }

  // 活跃篮圈荧光环 + 篮板目标方框 + 弹簧变形尼龙球网
  const activeRimGroup = new THREE.Group();
  activeRimGroup.name = 'Basketball3DActiveRimFX';
  activeRimGroup.visible = false;
  tagVisualOnly(activeRimGroup);
  group.add(activeRimGroup);

  // 奖励筐单独亮一对箭头，投向由玩家切换，不替玩家改变下一球的方向。
  const bonusMark = tagVisualOnly(new THREE.Group());
  bonusMark.visible = false;
  const bonusArrow = new THREE.ConeGeometry(0.108,0.16,4);
  const bonusMat = new THREE.MeshBasicMaterial({ color:0xffce36, toneMapped:false });
  for (const side of [-1,1]) {
    const m = tagVisualOnly(new THREE.Mesh(bonusArrow, bonusMat));
    m.position.x = side*0.12;
    m.rotation.z = Math.PI;
    bonusMark.add(m);
  }
  group.add(bonusMark);

  const rimRingGeo = new THREE.TorusGeometry(0.248, 0.031, 8, 28);
  rimRingGeo.rotateX(Math.PI / 2);
  const rimRingMat = new THREE.MeshBasicMaterial({
    color: 0xccf73a,
    transparent: true,
    opacity: 0.92,
  });
  const rimRingMesh = new THREE.Mesh(rimRingGeo, rimRingMat);
  rimRingMesh.name = 'Basketball3DRimAccentRing';
  tagVisualOnly(rimRingMesh);
  rimRingMesh.userData.skipAnimeOutline = true;
  activeRimGroup.add(rimRingMesh);

  // 篮板打板目标发光框（4 条细边）
  const boardTargetGroup = new THREE.Group();
  boardTargetGroup.name = 'Basketball3DBoardTargetBox';
  tagVisualOnly(boardTargetGroup);
  const boardTargetMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.85,
  });
  const boardBarGeoH = new THREE.BoxGeometry(0.56, 0.032, 0.018);
  const boardBarGeoV = new THREE.BoxGeometry(0.032, 0.42, 0.018);
  const bTop = new THREE.Mesh(boardBarGeoH, boardTargetMat);
  bTop.position.set(0, 0.21, 0);
  const bBot = new THREE.Mesh(boardBarGeoH, boardTargetMat);
  bBot.position.set(0, -0.21, 0);
  const bLeft = new THREE.Mesh(boardBarGeoV, boardTargetMat);
  bLeft.position.set(-0.28, 0, 0);
  const bRight = new THREE.Mesh(boardBarGeoV, boardTargetMat);
  bRight.position.set(0.28, 0, 0);
  for (const bar of [bTop, bBot, bLeft, bRight]) {
    tagVisualOnly(bar);
    bar.userData.skipAnimeOutline = true;
    boardTargetGroup.add(bar);
  }
  activeRimGroup.add(boardTargetGroup);

  // 分段式 3D 弹簧变形尼龙球网
  const NET_HEIGHT = 0.42;
  const netGeo = new THREE.CylinderGeometry(0.225, 0.135, NET_HEIGHT, 14, 5, true);
  netGeo.translate(0, -NET_HEIGHT * 0.5, 0);
  const netPosAttr = netGeo.attributes.position;
  const netRestPositions = new Float32Array(netPosAttr.array);
  const netMesh = new THREE.Mesh(netGeo, assets.netMat);
  netMesh.name = 'Basketball3DAnimatedNet';
  tagVisualOnly(netMesh);
  netMesh.userData.skipAnimeOutline = true;
  activeRimGroup.add(netMesh);

  let netSwishEnergy = 0;
  let netSwishPhase = 0;
  let netKickX = 0;
  let netKickZ = 0;

  function triggerNetSwish(strength = 1.0, kickX = 0, kickZ = 0) {
    netSwishEnergy = Math.min(1.8, Math.max(netSwishEnergy, strength));
    netSwishPhase = 0;
    netKickX = clamp(kickX, -1, 1);
    netKickZ = clamp(kickZ, -1, 1);
  }

  function updateNetDeform(dt) {
    if (netSwishEnergy <= 0.002) return;
    netSwishEnergy *= Math.exp(-3.8 * dt);
    netSwishPhase += dt * 16.5;
    const arr = netPosAttr.array;
    const wave = Math.sin(netSwishPhase) * netSwishEnergy;
    const whip = Math.sin(netSwishPhase * 0.65) * netSwishEnergy;
    for (let i = 0; i < netPosAttr.count; i++) {
      const i3 = i * 3;
      const rx = netRestPositions[i3];
      const ry = netRestPositions[i3 + 1];
      const rz = netRestPositions[i3 + 2];
      // t = 0 贴篮圈顶口不动，t = 1 网尾自由甩动
      const t = clamp(-ry / NET_HEIGHT, 0, 1);
      const t2 = t * t;
      const radialScale = 1.0 + wave * 0.34 * t2 + Math.sin(netSwishPhase - t * 3.2) * 0.14 * netSwishEnergy * t;
      const liftY = Math.abs(wave) * 0.085 * t2;
      arr[i3] = rx * radialScale + netKickX * whip * 0.10 * t2;
      arr[i3 + 1] = ry + liftY;
      arr[i3 + 2] = rz * radialScale + netKickZ * whip * 0.10 * t2;
    }
    netPosAttr.needsUpdate = true;

    if (netSwishEnergy <= 0.002) {
      netSwishEnergy = 0;
      arr.set(netRestPositions);
      netPosAttr.needsUpdate = true;
    }
  }

  // 3D 抛物线虚线轨迹预览（14 颗发光球）
  const arcDots = [];
  for (let i = 0; i < ARC_DOT_COUNT; i++) {
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const dot = new THREE.Mesh(assets.dotGeo, dotMat);
    dot.name = `Basketball3DArcDot_${i}`;
    dot.visible = false;
    tagVisualOnly(dot);
    dot.userData.skipAnimeOutline = true;
    const s = 1.05 - (i / ARC_DOT_COUNT) * 0.5;
    dot.scale.setScalar(s);
    group.add(dot);
    arcDots.push({ mesh: dot, mat: dotMat });
  }

  // 射手手中待出手篮球视觉预览
  const heldBallMesh = new THREE.Mesh(assets.ballGeo, assets.regularBallMat);
  heldBallMesh.name = 'Basketball3DHeldBall';
  heldBallMesh.visible = false;
  tagVisualOnly(heldBallMesh);
  group.add(heldBallMesh);

  // 进球爆发光环池（4 个）
  const burstRings = [];
  for (let i = 0; i < BURST_RING_POOL_SIZE; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rMesh = new THREE.Mesh(assets.burstRingGeo, rMat);
    rMesh.name = `Basketball3DBurstRing_${i}`;
    rMesh.visible = false;
    tagVisualOnly(rMesh);
    rMesh.userData.skipAnimeOutline = true;
    group.add(rMesh);
    burstRings.push({ mesh: rMesh, mat: rMat, active: false, age: 0, maxAge: 0.65, baseY: 0, maxScale: 3.4 });
  }

  function spawnBurstRing(x, y, z, colorHex = 0xccf73a, maxScale = 3.2, delayOffset = 0) {
    let slot = burstRings.find((r) => !r.active);
    if (!slot) {
      slot = burstRings[0];
      for (let i = 1; i < burstRings.length; i++) {
        if (burstRings[i].age > slot.age) slot = burstRings[i];
      }
    }
    slot.active = true;
    slot.age = -delayOffset;
    slot.maxAge = 0.62;
    slot.baseY = y;
    slot.maxScale = maxScale;
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.setScalar(0.5);
    slot.mesh.visible = delayOffset <= 0;
  }

  // 进球庆贺火花粒子池（18 颗）
  const sparks = [];
  const SPARK_COLORS = [0xccf73a, 0xf59e0b, 0xff4d5a, 0x38bdf8, 0xffffff];
  for (let i = 0; i < SPARK_POOL_SIZE; i++) {
    const sMat = new THREE.MeshBasicMaterial({
      color: SPARK_COLORS[i % SPARK_COLORS.length],
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sMesh = new THREE.Mesh(assets.sparkGeo, sMat);
    sMesh.name = `Basketball3DSpark_${i}`;
    sMesh.visible = false;
    tagVisualOnly(sMesh);
    sMesh.userData.skipAnimeOutline = true;
    group.add(sMesh);
    sparks.push({
      mesh: sMesh,
      mat: sMat,
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      maxAge: 0.7,
    });
  }

  function spawnSparks(x, y, z, count = 12, colorPrimary = 0xccf73a) {
    let spawned = 0;
    for (let i = 0; i < sparks.length && spawned < count; i++) {
      const sp = sparks[i];
      if (sp.active && i < sparks.length - count) continue;
      const ang = (spawned / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 1.6 + Math.random() * 2.4;
      sp.active = true;
      sp.age = 0;
      sp.maxAge = 0.55 + Math.random() * 0.28;
      sp.x = x;
      sp.y = y;
      sp.z = z;
      sp.vx = Math.cos(ang) * spd;
      sp.vy = 1.4 + Math.random() * 2.3;
      sp.vz = Math.sin(ang) * spd;
      sp.mat.color.setHex(spawned % 2 === 0 ? colorPrimary : SPARK_COLORS[spawned % SPARK_COLORS.length]);
      sp.mat.opacity = 1;
      sp.mesh.position.set(x, y, z);
      sp.mesh.scale.setScalar(1.0);
      sp.mesh.visible = true;
      spawned++;
    }
  }

  // 篮球对象池构造（本地 6 颗 + 远端 6 颗，零每帧 GC）
  function createBallPool(count, prefix) {
    const pool = [];
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(assets.ballGeo, assets.regularBallMat);
      mesh.name = `${prefix}_${i}`;
      mesh.visible = false;
      tagVisualOnly(mesh);
      // 保留三渲二外描边让篮球轮廓鲜明立体
      mesh.userData.skipAnimeOutline = false;
      group.add(mesh);

      const shadow = new THREE.Mesh(assets.shadowGeo, assets.shadowMat);
      shadow.name = `${prefix}_Shadow_${i}`;
      shadow.visible = false;
      tagVisualOnly(shadow);
      shadow.userData.skipAnimeOutline = true;
      group.add(shadow);

      pool.push({
        mesh,
        shadow,
        active: false,
        isRemote: prefix.includes('Remote'),
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        spinAxisX: 1,
        spinAxisZ: 0,
        spinRate: 8.5,
        age: 0,
        maxAge: 4.5,
        groundY: 0,
        isMoneyball: false,
        basePoints: 2,
        hitBoard: false,
        hitRim: false,
        scored: false,
        bouncedGround: false,
        targetRim: null,
        hoopRef: null,
      });
    }
    return pool;
  }

  const localBallPool = createBallPool(LOCAL_BALL_POOL_SIZE, 'Basketball3DLocalBall');
  const remoteBallPool = createBallPool(REMOTE_BALL_POOL_SIZE, 'Basketball3DRemoteBall');

  function acquireBall(pool) {
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].active) return pool[i];
    }
    // 优先复用最旧的已落地/已结算球
    let pick = pool[0];
    for (let i = 1; i < pool.length; i++) {
      const b = pool[i];
      const pickDone = pick.scored || pick.bouncedGround;
      const bDone = b.scored || b.bouncedGround;
      if ((bDone && !pickDone) || (bDone === pickDone && b.age > pick.age)) {
        pick = b;
      }
    }
    return pick;
  }

  // --------------------------------------------------------------------------
  // 4.3 游戏会话状态与精确弹道求解
  // --------------------------------------------------------------------------
  let active = false;
  let phase = 'idle'; // 'idle' | 'playing' | 'buzzer_wait' | 'summary'
  let activeHoop = null;
  let activeTargetRim = null;
  let spotIndex = 0;
  let round = createHoopRound(hoopsList[0], feedback);
  const elapsedMs = (now = performance.now()) => Math.max(0, Math.floor(ROUND_DURATION * 1000 + now - roundEnds));
  let roundEnds = 0, lastFrame = 0;
  let currentSpot = ARCADE_SPOTS[0];
  let shooterPos = new THREE.Vector3();
  let shooterGroundY = 0;

  let timeLeft = ROUND_DURATION;
  let lastCountdownSec = 6;
  let bestScore = 0;
  let heldHideTimer = 0;
  let animClock = 0;

  // 瞄准与蓄力状态
  let charging = false;
  let chargePower = 0;
  let chargeStart = 0;
  let aimManualOffset = 0; // [-0.28, +0.28] rad
  let aimSwayOffset = 0;
  let aimKeyLeft = false;
  let aimKeyRight = false;
  let aimPointerId = null;
  let shootPointerId = null;
  let pointerDragging = false;
  let pointerDownX = 0, pointerDownY = 0, tapUntil = 0;
  const rimScreen = new THREE.Vector3();
  let pointerDownAim = 0;

  // 相机状态
  let savedFov = 62;
  const _camPos = new THREE.Vector3();
  const _camTarget = new THREE.Vector3();
  const _desiredCamPos = new THREE.Vector3();
  const _desiredCamTarget = new THREE.Vector3();
  const _spinAxis = new THREE.Vector3();
  const _spinQuat = new THREE.Quaternion();
  const _releaseVec = new THREE.Vector3();
  const _launchVel = new THREE.Vector3();
  function isMoneyballActive() {
    return phase === 'playing' && timeLeft <= MONEYBALL_WINDOW;
  }

  function computeShotLaunch(power, aim, origin, velocity) {
    return shotArc(activeHoop, activeTargetRim, power, aim, origin, velocity);
  }

  function positionActiveRimVisuals() {
    if (!activeTargetRim) {
      activeRimGroup.visible = false;
      return;
    }
    const tr = activeTargetRim;
    activeRimGroup.visible = true;
    activeRimGroup.position.set(tr.rimX, tr.rimY, tr.rimZ);

    const rimScale = tr.rimRadius / 0.246;
    rimRingMesh.scale.set(rimScale, 1, rimScale);
    netMesh.scale.set(rimScale, 0.78, rimScale);

    // 篮板打板目标框定位到篮板正前方 0.075m 处，面朝机台方向 dirIn
    const bx = tr.boardX + tr.dirInX * (tr.boardHalfThick + 0.025) - tr.rimX;
    const by = tr.boardY - tr.rimY - 0.04;
    const bz = tr.boardZ + tr.dirInZ * (tr.boardHalfThick + 0.025) - tr.rimZ;
    boardTargetGroup.position.set(bx, by, bz);
    boardTargetGroup.rotation.y = Math.atan2(tr.dirInX, tr.dirInZ);
    const boxScale = 0.62;
    boardTargetGroup.scale.set(boxScale, boxScale, 1);
  }

  function applySpot(index, snapCamera = false) {
    if (!activeHoop) return;
    spotIndex = (index + ARCADE_SPOTS.length) % ARCADE_SPOTS.length;
    currentSpot = ARCADE_SPOTS[spotIndex];
    activeTargetRim = activeHoop.targets[spotIndex];
    positionActiveRimVisuals();
    shooterPos.copy(activeHoop.line);
    shooterGroundY = activeHoop.y;
    aimManualOffset = 0;
    if (snapCamera) {
      updateCamera(0.016, true);
    }
    updateHudDom();
  }

  // --------------------------------------------------------------------------
  // 4.4 球体物理推进（含篮板平面反射、钢圈碰撞、空心判定、弹性地面回弹）
  // --------------------------------------------------------------------------
  function getRemoteGainScale(x, z) {
    const p = player?.getPosition?.() || player?.position;
    if (!p) return 0.35;
    const d = Math.hypot(x - p.x, z - p.z);
    if (d >= 32) return 0;
    return clamp(1 - d / 32, 0, 1) * 0.55;
  }

  function onLocalBallScored(ball) {
    const isSwish = !ball.hitRim && !ball.hitBoard;
    const isBank = ball.hitBoard && !ball.hitRim;

    const { gained } = ball;
    const { streak } = round;
    const tr = ball.targetRim || activeTargetRim;
    if (tr) {
      triggerNetSwish(isSwish ? 1.35 : 0.95, clamp(ball.vx * 0.18, -0.7, 0.7), clamp(ball.vz * 0.18, -0.7, 0.7));
      const burstCol = ball.isMoneyball ? 0xff4d5a : isBank ? 0xf59e0b : 0xccf73a;
      spawnBurstRing(tr.rimX, tr.rimY - 0.05, tr.rimZ, burstCol, isSwish ? 3.5 : 2.7, 0);
      if (isSwish || isBank || ball.isMoneyball) {
        spawnBurstRing(tr.rimX, tr.rimY + 0.04, tr.rimZ, 0xf59e0b, 4.1, 0.09);
      }
      spawnSparks(tr.rimX, tr.rimY - 0.08, tr.rimZ, isSwish || ball.isMoneyball ? 14 : 9, burstCol);
    }

    sfx.playSwish(streak, ball.isMoneyball, 1.0);

    const skill = isSwish ? '空心' : isBank ? '打板' : '命中';
    const label = (ball.isMoneyball ? '花球 ' : '') + (ball.bonus ? '亮筐' : '') + skill;
    showCallout(`${label}  +${gained}`, ball.isMoneyball ? 'money' : isBank ? 'bank' : 'swish');
    updateHudDom();
  }

  function feedback(event, b, speed) {
    const gain = b.isRemote ? getRemoteGainScale(b.x, b.z) : 1;
    if (event === 'board') return sfx.playBankThud(gain);
    if (event === 'rim') return sfx.playRimClank(gain * clamp(speed/5.5,0.35,1));
    if (event === 'bounce') return sfx.playBounce(clamp(speed/7.5,0.15,1),gain);
    if (b.isRemote) {
      if (event === 'score') {
        const tr = b.targetRim;
        spawnBurstRing(tr.rimX,tr.rimY-0.05,tr.rimZ,b.isMoneyball ? 0xff4d5a : 0xccf73a,2.8,0);
        sfx.playSwish(1,b.isMoneyball,gain);
      }
      return;
    }
    if (phase !== 'playing' && phase !== 'buzzer_wait') return;
    if (event === 'score') return onLocalBallScored(b);
    if (event === 'miss') {
      const correction = Math.abs(b.aim) > 0.032 ? (b.aim > 0 ? '偏右 · 往左调' : '偏左 · 往右调') :
        b.power < POWER_SWISH_MIN ? '短了 · 晚点松手' : b.power > POWER_BANK_MAX ? '过猛 · 早点松手' :
        b.hitRim ? '擦框 · 瞄准色带中心' : '在绿区或橙区松手';
      showCallout(correction,'miss');
      updateHudDom();
    }
  }

  function stepBallPool(pool, dt) {
    for (const b of pool) {
      if (!b.active) continue;
      b.age += dt;
      // 离手到入网或首次落地由共用的比赛时钟推进。随后只需渲染回球。
      if (!b.judging && !b.returned) advanceBall(b,dt,feedback);
      if (b.returned || b.age >= b.maxAge) {
        b.active = b.mesh.visible = b.shadow.visible = false;
        continue;
      }

      // 同步 3D 网格位姿、真实后旋与地面接触阴影
      b.mesh.position.set(b.x, b.y, b.z);
      _spinAxis.set(b.spinAxisX, 0, b.spinAxisZ);
      if (_spinAxis.lengthSq() > 1e-4) {
        _spinAxis.normalize();
        _spinQuat.setFromAxisAngle(_spinAxis, -b.spinRate * dt);
        b.mesh.quaternion.premultiply(_spinQuat);
      }

      const hAbove = Math.max(0, b.y - b.groundY - BALL_RADIUS);
      const shadowScale = clamp(1.0 - hAbove * 0.12, 0.35, 1.05);
      b.shadow.position.set(b.x, b.groundY + 0.035, b.z);
      b.shadow.scale.setScalar(shadowScale);
      b.shadow.visible = hAbove < 6.5;
    }
  }

  function launchLocalShot() {
    if (!active || phase !== 'playing' || !activeHoop || !activeTargetRim) return false;
    const release = elapsedMs();
    const totalAim = Math.round((aimManualOffset + aimSwayOffset) * 1e6);
    const ball = acquireBall(localBallPool);
    if (!throwBall(round, [chargeStart, release, spotIndex, totalAim], ball)) return false;
    ball.active = true;
    ball.isRemote = false;
    ball.maxAge = 4.4;
    const { x:sx, y:sy, z:sz, vx, vy, vz, isMoneyball:isMoney } = ball;

    const hLen = Math.hypot(vx, vz) || 1;
    // 后旋轴垂直于飞行方向（右手定则：right = (-vz, vx)）
    ball.spinAxisX = -vz / hLen;
    ball.spinAxisZ = vx / hLen;
    ball.spinRate = 9.2;

    ball.mesh.material = isMoney ? assets.moneyBallMat : assets.regularBallMat;
    ball.mesh.position.set(sx, sy, sz);
    ball.mesh.visible = true;
    ball.shadow.position.set(sx, ball.groundY + 0.035, sz);
    ball.shadow.visible = true;

    heldHideTimer = 0.28;

    sfx.playRelease(isMoney, 1.0);

    // 只有同厅旁观者能收到这次出手。
    multiplayer?.sendPropFx?.({
      kind: 'bball_shot', hoopId: activeHoop.id, side:spotIndex,
      x: Number(sx.toFixed(2)),
      y: Number(sy.toFixed(2)),
      z: Number(sz.toFixed(2)),
      vx: Number(vx.toFixed(2)),
      vy: Number(vy.toFixed(2)),
      vz: Number(vz.toFixed(2)),
      moneyball: isMoney ? 1 : 0,
      swish: 0,
    });

    updateHudDom();
    return true;
  }

  function handleRemoteShot(msg) {
    if (disposed || active || !msg || typeof msg !== 'object') return false;
    const sx = Number(msg.x);
    const sy = Number(msg.y);
    const sz = Number(msg.z);
    const vx = Number(msg.vx);
    const vy = Number(msg.vy);
    const vz = Number(msg.vz);
    if (
      !Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz) ||
      !Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz)
    ) {
      return false;
    }
    const speed = Math.hypot(vx, vy, vz);
    if (speed < 0.2 || speed > 45) return false;

    const nearHoop = hoopsById.get(msg.hoopId);
    if (!nearHoop || active || Math.hypot(sx-nearHoop.line.x,sz-nearHoop.line.z)>2.5 || Math.abs(sy-nearHoop.y)>4) return false;
    const alternate = msg.side === 1 || (msg.side == null && sx + vx * 0.7 < nearHoop.x);
    const targetRim = nearHoop.targets[alternate ? 1 : 0];

    const isMoney = Boolean(msg.moneyball);
    const ball = acquireBall(remoteBallPool);
    ball.active = true;
    ball.isRemote = true;
    ball.x = sx;
    ball.y = sy;
    ball.z = sz;
    ball.vx = vx;
    ball.vy = vy;
    ball.vz = vz;
    ball.age = 0;
    ball.maxAge = 4.2;
    ball.groundY = nearHoop.groundY;
    ball.isMoneyball = isMoney;
    ball.basePoints = 2;
    ball.hitBoard = false;
    ball.hitRim = false;
    ball.scored = false;
    ball.bouncedGround = false;
    ball.remainder = 0;
    ball.offBoard = ball.returned = false;
    ball.targetRim = targetRim;
    ball.hoopRef = nearHoop;

    const hLen = Math.hypot(vx, vz) || 1;
    ball.spinAxisX = -vz / hLen;
    ball.spinAxisZ = vx / hLen;
    ball.spinRate = 9.0;

    ball.mesh.material = isMoney ? assets.moneyBallMat : assets.regularBallMat;
    ball.mesh.position.set(sx, sy, sz);
    ball.mesh.visible = true;
    ball.shadow.position.set(sx, ball.groundY + 0.035, sz);
    ball.shadow.visible = true;

    sfx.playRelease(isMoney, getRemoteGainScale(sx, sz));
    return true;
  }

  // --------------------------------------------------------------------------
  // 4.5 3D 抛物线预览点与越肩相机更新
  // --------------------------------------------------------------------------
  function updateArcPreview() {
    if (!active || phase !== 'playing' || !activeTargetRim) {
      for (let i = 0; i < arcDots.length; i++) arcDots[i].mesh.visible = false;
      heldBallMesh.visible = false;
      return;
    }

    const previewPower = charging ? chargePower : POWER_SWISH_CENTER;
    const totalAim = aimManualOffset + aimSwayOffset;
    const totalT = computeShotLaunch(previewPower, totalAim, _releaseVec, _launchVel);

    // 根据蓄力落区动态切换轨迹色彩
    let dotColor = 0x38bdf8;
    if (!charging) {
      dotColor = isMoneyballActive() ? 0xf59e0b : 0xccf73a;
    } else if (previewPower >= POWER_SWISH_MIN && previewPower <= POWER_SWISH_MAX) {
      dotColor = 0xccf73a;
    } else if (previewPower >= POWER_BANK_MIN && previewPower <= POWER_BANK_MAX) {
      dotColor = 0xf59e0b;
    } else if (previewPower > POWER_BANK_MAX) {
      dotColor = 0xff4d5a;
    }

    const previewSpan = totalT * (charging ? 0.89 : 0.75);
    const baseOpacity = charging ? 0.89 : 0.45;
    for (let i = 0; i < arcDots.length; i++) {
      const frac = (i + 1) / (arcDots.length + 1);
      const t = previewSpan * frac;
      const px = _releaseVec.x + _launchVel.x * t;
      const py = _releaseVec.y + _launchVel.y * t - 0.5 * GRAVITY * t * t;
      const pz = _releaseVec.z + _launchVel.z * t;
      const d = arcDots[i];
      d.mesh.position.set(px, py, pz);
      d.mesh.scale.setScalar((charging ? 0.54 : 0.45) * (0.62 + frac * 0.57));
      d.mat.color.setHex(dotColor);
      d.mat.opacity = baseOpacity * (1.0 - frac * 0.35);
      d.mesh.visible = true;
    }

    // 射手手中待出手篮球预览
    if (heldHideTimer <= 0) {
      const chargeLift = charging ? chargePower * 0.055 : Math.sin(animClock * 3.5) * 0.013;
      heldBallMesh.material = isMoneyballActive() ? assets.moneyBallMat : assets.regularBallMat;
      heldBallMesh.position.set(_releaseVec.x, _releaseVec.y + chargeLift, _releaseVec.z);
      heldBallMesh.rotation.y = animClock * 1.4;
      heldBallMesh.visible = true;
    } else {
      heldBallMesh.visible = false;
    }
  }

  function updateCamera(dt, snap = false) {
    if (!active || !engine?.camera || !activeTargetRim) return;
    // 中轴机位同时容纳两个篮筐，连投与换侧时画面保持稳定。
    const aspect = engine.camera.aspect;
    const fov = clamp(2 * Math.atan(1.77 / (5.25 * aspect)) * 180 / Math.PI, 50, 96);
    if (Math.abs(engine.camera.fov - fov)>0.02) {
      engine.camera.fov = fov;
      engine.camera.updateProjectionMatrix();
    }
    _desiredCamPos.set(shooterPos.x,shooterGroundY+1.93,shooterPos.z+1.12);
    _desiredCamTarget.set(activeHoop.x,shooterGroundY+2.22,activeHoop.rimZ);

    if (snap) {
      _camPos.copy(_desiredCamPos);
      _camTarget.copy(_desiredCamTarget);
    } else {
      const k = 1 - Math.exp(-9.5 * dt);
      _camPos.lerp(_desiredCamPos, k);
      _camTarget.lerp(_desiredCamTarget, k);
    }

    engine.camera.position.copy(_camPos);
    engine.camera.lookAt(_camTarget);
    if (engine.controls && engine.controls.target) {
      engine.controls.target.copy(_camTarget);
    }
  }

  // --------------------------------------------------------------------------
  // 4.6 HUD DOM 管理与结算
  // --------------------------------------------------------------------------
  let hudEl = null;
  let elVenueName = null;
  let elSpotChip = null;
  let elScore = null;
  let elTime = null;
  let elPb = null;
  let elStreakPill = null;
  let elMoneyBanner = null;
  let elCallout = null;
  let elAimDot = null;
  let elMeterFill = null;
  let elMeterNeedle = null;
  let elShootBtn = null;
  let elSummaryMask = null;
  let elSummaryPbBadge = null;
  let elSummaryScore = null;
  let elSummaryReward = null;
  let elSummarySwish = null;
  let elSummaryBank = null;
  let elSummaryStreak = null;
  let elSummaryAcc = null;
  let calloutTimer = 0;

  function showCallout(text, tone = 'swish') {
    if (!elCallout) return;
    elCallout.textContent = text;
    elCallout.className = `lz-bb3-callout show ${tone}`;
    calloutTimer = 0.92;
  }

  function updateHudDom() {
    if (!hudEl) return;
    const { score, streak, bonusSide } = round;
    if (elVenueName && activeHoop && elVenueName.textContent !== activeHoop.name) {
      elVenueName.textContent = activeHoop.name;
    }
    if (elSpotChip && currentSpot) {
      const boost = spotIndex === bonusSide;
      const points = (boost ? 4 : 2) * (isMoneyballActive() ? 2 : 1);
      const cue = boost ? '亮筐' : '换边加分';
      const label = `${currentSpot.label} · ${points}分 · ${cue}`;
      if (elSpotChip.textContent !== label) elSpotChip.textContent = label;
      hudEl.classList.toggle('bonus-away',!boost);
    }
    if (elScore && elScore.textContent !== String(score)) elScore.textContent = String(score);
    if (elPb && elPb.textContent !== String(bestScore)) elPb.textContent = String(bestScore);
    if (elTime) {
      const tShow = Math.max(0, timeLeft);
      const timer = `${tShow.toFixed(1)}s`;
      if (elTime.textContent !== timer) elTime.textContent = timer;
      elTime.classList.toggle('time-hot', tShow <= MONEYBALL_WINDOW);
    }
    if (elMoneyBanner) {
      elMoneyBanner.classList.toggle('show', isMoneyballActive());
    }
    if (elStreakPill) {
      if (streak >= 2) {
        const mult = streakMultiplier(streak);
        elStreakPill.textContent = mult > 1 ? `${streak} 连击 · ×${mult}` : `${streak} 连击`;
        elStreakPill.className = `lz-bb3-streak-pill show${streak >= 8 ? ' fire' : streak >= 5 ? ' hot' : ''}`;
      } else {
        elStreakPill.className = 'lz-bb3-streak-pill';
      }
    }
    if (elAimDot) {
      const totalAim = clamp(aimManualOffset + aimSwayOffset, -0.28, 0.28);
      const pct = 50 + (totalAim / 0.28) * 44;
      elAimDot.style.left = `${pct.toFixed(1)}%`;
      elAimDot.classList.toggle('wide',Math.abs(totalAim) > 0.027);
    }
    if (elMeterFill && elMeterNeedle) {
      const pct = clamp(chargePower * 100, 0, 100);
      elMeterFill.style.width = `${pct.toFixed(1)}%`;
      elMeterNeedle.style.left = `${pct.toFixed(1)}%`;
    }
    if (elShootBtn) {
      elShootBtn.classList.toggle('charging', charging);
      const label = charging ? '松手投篮' : '按住蓄力 · 投篮';
      if (elShootBtn.textContent !== label) elShootBtn.textContent = label;
    }
  }

  function mountHud() {
    if (typeof document === 'undefined') return;
    ensureHudStyles();
    document.body?.classList?.add('lz-bball3d-active');
    if (hudEl) return;

    hudEl = document.createElement('div');
    hudEl.className = 'lz-bb3-root';
    hudEl.innerHTML = `
      <div class="lz-bb3-top">
        <div class="lz-bb3-venue">
          <div class="lz-bb3-venue-name"></div>
          <div class="lz-bb3-spot-chip"></div>
        </div>
        <div class="lz-bb3-stat">
          <span class="lz-bb3-stat-k">本局</span>
          <span class="lz-bb3-stat-v" data-el="score">0</span>
        </div>
        <div class="lz-bb3-stat">
          <span class="lz-bb3-stat-k">倒计时</span>
          <span class="lz-bb3-stat-v" data-el="time">45.0s</span>
        </div>
        <div class="lz-bb3-stat">
          <span class="lz-bb3-stat-k">纪录</span>
          <span class="lz-bb3-stat-v" data-el="pb">0</span>
        </div>
        <div class="lz-bb3-streak-pill" data-el="streak"></div>
      </div>

      <div class="lz-bb3-money-banner" data-el="money">双倍花球 · 每中亮筐换边</div>

      <div class="lz-bb3-top-right">
        <button type="button" class="lz-bb3-btn" data-act="spot">换筐<span class="lz-bb3-kbd-txt"> (Q/E)</span></button>
        <button type="button" class="lz-bb3-btn" data-act="restart">重开<span class="lz-bb3-kbd-txt"> (R)</span></button>
        <button type="button" class="lz-bb3-btn" data-act="exit">退出<span class="lz-bb3-kbd-txt"> (Esc)</span></button>
      </div>

      <div class="lz-bb3-callout" data-el="callout"></div>

      <div class="lz-bb3-bottom">
        <div class="lz-bb3-aim-row">
          <span class="lz-bb3-aim-tag">瞄准<span class="lz-bb3-kbd-txt"> A/D</span></span>
          <div class="lz-bb3-aim-track">
            <div class="lz-bb3-aim-center"></div>
            <div class="lz-bb3-aim-dot" data-el="aim-dot"></div>
          </div>
        </div>
        <div class="lz-bb3-meter-card">
          <div class="lz-bb3-meter-labels">
            <span>蓄力 · 亮筐 +2</span>
            <div class="lz-bb3-zone-tags">
              <span class="lz-bb3-tag-swish">空心区 +1</span>
              <span class="lz-bb3-tag-bank">打板区 +1</span>
            </div>
          </div>
          <div class="lz-bb3-meter-track">
            <div class="lz-bb3-zone-swish"></div>
            <div class="lz-bb3-zone-bank"></div>
            <div class="lz-bb3-meter-fill" data-el="meter-fill"></div>
            <div class="lz-bb3-meter-needle" data-el="meter-needle"></div>
          </div>
          <div class="lz-bb3-controls-row">
            <div class="lz-bb3-hints"><span class="lz-bb3-hint-desk">按住 Space / 左键蓄力，松手投篮<span class="lz-bb3-hint-extra"><br>A / D 微调 · Q 左筐 / E 右筐</span></span><span class="lz-bb3-hint-touch">点筐选边，滑动微调<span class="lz-bb3-hint-extra"><br>按住右侧蓄力，松手投篮</span></span></div>
            <button type="button" class="lz-bb3-shoot-btn" data-act="shoot">按住蓄力 · 投篮</button>
          </div>
        </div>
      </div>

      <div class="lz-bb3-summary-mask" data-el="summary">
        <div class="lz-bb3-summary-card">
          <div class="lz-bb3-summary-head">
            <div class="lz-bb3-summary-title">双筐接力 · 终场</div>
            <span class="lz-bb3-pb-badge" data-el="sum-pb">刷新个人纪录</span>
          </div>
          <div class="lz-bb3-summary-score">
            <div>
              <div class="lz-bb3-stat-k">本局总分</div>
              <div class="lz-bb3-summary-score-num" data-el="sum-score">0</div>
            </div>
            <div class="lz-bb3-summary-reward" data-el="sum-reward">+¥0 柳币</div>
          </div>
          <div class="lz-bb3-summary-grid">
            <div class="lz-bb3-summary-cell">
              <div class="lz-bb3-summary-cell-k">空心入网</div>
              <div class="lz-bb3-summary-cell-v" data-el="sum-swish">0</div>
            </div>
            <div class="lz-bb3-summary-cell">
              <div class="lz-bb3-summary-cell-k">打板得分</div>
              <div class="lz-bb3-summary-cell-v" data-el="sum-bank">0</div>
            </div>
            <div class="lz-bb3-summary-cell">
              <div class="lz-bb3-summary-cell-k">最高连击</div>
              <div class="lz-bb3-summary-cell-v" data-el="sum-streak">0</div>
            </div>
            <div class="lz-bb3-summary-cell">
              <div class="lz-bb3-summary-cell-k">命中率</div>
              <div class="lz-bb3-summary-cell-v" data-el="sum-acc">0%</div>
            </div>
          </div>
          <div class="lz-bb3-summary-rank" role="status" data-el="sum-rank" hidden></div>
          <div class="lz-bb3-summary-actions">
            <button type="button" class="lz-bb3-btn primary" data-act="replay">再来一局<span class="lz-bb3-kbd-txt"> (R)</span></button>
            <button type="button" class="lz-bb3-btn" data-act="exit">返回大厅<span class="lz-bb3-kbd-txt"> (Esc)</span></button>
          </div>
        </div>
      </div>
    `;

    elVenueName = hudEl.querySelector('.lz-bb3-venue-name');
    elSpotChip = hudEl.querySelector('.lz-bb3-spot-chip');
    elScore = hudEl.querySelector('[data-el="score"]');
    elTime = hudEl.querySelector('[data-el="time"]');
    elPb = hudEl.querySelector('[data-el="pb"]');
    elStreakPill = hudEl.querySelector('[data-el="streak"]');
    elMoneyBanner = hudEl.querySelector('[data-el="money"]');
    elCallout = hudEl.querySelector('[data-el="callout"]');
    elAimDot = hudEl.querySelector('[data-el="aim-dot"]');
    elMeterFill = hudEl.querySelector('[data-el="meter-fill"]');
    elMeterNeedle = hudEl.querySelector('[data-el="meter-needle"]');
    elShootBtn = hudEl.querySelector('[data-act="shoot"]');
    elSummaryMask = hudEl.querySelector('[data-el="summary"]');
    elSummaryPbBadge = hudEl.querySelector('[data-el="sum-pb"]');
    elSummaryScore = hudEl.querySelector('[data-el="sum-score"]');
    elSummaryReward = hudEl.querySelector('[data-el="sum-reward"]');
    elSummarySwish = hudEl.querySelector('[data-el="sum-swish"]');
    elSummaryBank = hudEl.querySelector('[data-el="sum-bank"]');
    elSummaryStreak = hudEl.querySelector('[data-el="sum-streak"]');
    elSummaryAcc = hudEl.querySelector('[data-el="sum-acc"]');

    hudEl.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('[data-act]');
      if (!btn) return;
      const act = btn.getAttribute('data-act');
      if (act === 'exit') {
        cancel();
      } else if (act === 'restart' || act === 'replay') {
        resetRound();
      } else if (act === 'spot') {
        if (phase === 'playing') applySpot(spotIndex + 1, false);
      }
    });

    if (elShootBtn) {
      elShootBtn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        e.stopPropagation();
        if (shootPointerId !== null) return;
        shootPointerId = e.pointerId;
        try {
          elShootBtn.setPointerCapture?.(e.pointerId);
        } catch {
          /* ignore */
        }
        beginCharge();
      });
      const onShootEnd = (e) => {
        if (shootPointerId !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        shootPointerId = null;
        if (e.type === 'pointercancel') cancelCharge();
        else if (charging) releaseCharge();
      };
      elShootBtn.addEventListener('pointerup', onShootEnd);
      elShootBtn.addEventListener('pointercancel', onShootEnd);
    }

    document.body.appendChild(hudEl);
  }

  function unmountHud() {
    if (typeof document !== 'undefined') {
      document.body?.classList?.remove('lz-bball3d-active');
    }
    if (hudEl && hudEl.parentNode) {
      hudEl.parentNode.removeChild(hudEl);
    }
    hudEl = null;
    elVenueName = null;
    elSpotChip = null;
    elScore = null;
    elTime = null;
    elPb = null;
    elStreakPill = null;
    elMoneyBanner = null;
    elCallout = null;
    elAimDot = null;
    elMeterFill = null;
    elMeterNeedle = null;
    elShootBtn = null;
    elSummaryMask = null;
  }

  function finishRound() {
    phase = 'summary';
    bonusMark.visible = false;
    charging = false;
    chargePower = 0;
    sfx.playBuzzer();

    const { score, maxStreak, shotsMade, bonusHits, swishCount, bankCount } = round;
    const shotsTaken = round.shots.length;
    const isNewBest = shotsTaken >= 3 && score > bestScore;
    if (isNewBest) {
      bestScore = score;
      progressStore?.recordBasketballBest?.(bestScore);
    }

    let reward = 0;
    if (score > 0 && shotsTaken >= 3) {
      reward = Math.min(200, Math.max(18, Math.round(score * 2.2)));
      progressStore?.addCoins?.(reward, 'basketball_3d_shootout');
      progressStore?.addXp?.(24, 'basketball_3d');
      sound?.playCoinChime?.();
    }
    if (shotsTaken >= 3) progressStore?.recordDailyBountyProgress?.('minigame', 1);
    if (shotsTaken >= 3) onRoundComplete?.({
      score,
      reward,
      isNewBest,
      venueId: activeHoop?.id || '',
    });

    const rank = hudEl?.querySelector('[data-el="sum-rank"]');
    const ranked = score > 0 && shotsTaken >= 3 && leaderboardClient?.isAuthenticated?.();
    if (rank) rank.hidden = !ranked;
    if (ranked) {
      const played = round;
      rank.textContent = '正在核对出手和排名…';
      leaderboardClient.submitScore({
        board: 'basketball', score, tieBreaker: maxStreak,
        meta: { venueId: activeHoop.id }, shots: played.shots,
      }).then(res => {
        if (round !== played || !active || phase !== 'summary') return;
        if (res.ok && res.allRank && res.weeklyRank) {
          rank.textContent = `本周第 ${res.weeklyRank} 名　·　全服第 ${res.allRank} 名`;
          bestScore = Math.max(bestScore, res.entry?.score || 0);
        } else rank.textContent = res.ok ? '本局暂无排名' : res.error || '本局未上榜';
      }).catch(() => {
        if (round === played && active && phase === 'summary') rank.textContent = '未能同步排名，已保留个人纪录';
      });
    }

    const acc = shotsTaken > 0 ? Math.round((shotsMade / shotsTaken) * 100) : 0;
    if (elSummaryMask) elSummaryMask.classList.add('show');
    if (elSummaryPbBadge) elSummaryPbBadge.classList.toggle('show', isNewBest);
    if (elSummaryScore) elSummaryScore.textContent = `${score} 分`;
    if (elSummaryReward) elSummaryReward.textContent = shotsTaken < 3 ? '投满 3 球可上榜' :
      reward > 0 ? `亮筐 ${bonusHits} 球 · +¥${reward}` : '再接再厉';
    if (elSummarySwish) elSummarySwish.textContent = String(swishCount);
    if (elSummaryBank) elSummaryBank.textContent = String(bankCount);
    if (elSummaryStreak) elSummaryStreak.textContent = String(maxStreak);
    if (elSummaryAcc) elSummaryAcc.textContent = `${acc}% (${shotsMade}/${shotsTaken})`;

  }

  function resetRound() {
    if (!activeHoop) return;
    phase = 'playing';
    timeLeft = ROUND_DURATION;
    lastFrame = performance.now();
    roundEnds = lastFrame + 1000 * ROUND_DURATION;
    round = createHoopRound(activeHoop, feedback);
    bonusMark.visible = true;
    aimKeyLeft = aimKeyRight = pointerDragging = false;
    lastCountdownSec = 6;
    heldHideTimer = 0;
    charging = false;
    chargePower = 0;
    chargeStart = 0;
    aimPointerId = null;
    shootPointerId = null;
    aimManualOffset = 0;
    aimSwayOffset = 0;
    if (elSummaryMask) elSummaryMask.classList.remove('show');
    if (elCallout) elCallout.className = 'lz-bb3-callout';

    for (let i = 0; i < localBallPool.length; i++) {
      localBallPool[i].active = localBallPool[i].judging = false;
      localBallPool[i].mesh.visible = false;
      localBallPool[i].shadow.visible = false;
    }

    applySpot(0, true);
    updateArcPreview();
    updateHudDom();
  }

  // --------------------------------------------------------------------------
  // 4.7 输入事件绑定（仅在活跃状态监听）
  // --------------------------------------------------------------------------
  function beginCharge() {
    if (!active || phase !== 'playing') return;
    const start = elapsedMs();
    if (charging || start < round.ready || start > ROUND_DURATION * 1000) return;
    charging = true;
    chargeStart = start;
    chargePower = chargeAt(0);
    updateHudDom();
  }

  function releaseCharge() {
    if (!charging) return;
    charging = false;
    launchLocalShot();
    chargePower = 0;
    updateHudDom();
  }

  function onKeyDown(e) {
    if (!active) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancel();
      return;
    }
    if (e.code === 'KeyR') {
      if (e.repeat) return;
      e.preventDefault();
      e.stopPropagation();
      resetRound();
      return;
    }
    if (phase !== 'playing') return;

    if (e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) beginCharge();
    } else if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
      e.preventDefault();
      aimKeyLeft = true;
    } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
      e.preventDefault();
      aimKeyRight = true;
    } else if (e.code === 'KeyQ' && !e.repeat) {
      e.preventDefault();
      applySpot(1, false);
    } else if (e.code === 'KeyE' && !e.repeat) {
      e.preventDefault();
      applySpot(0, false);
    }
  }

  function onKeyUp(e) {
    if (!active) return;
    if (e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      releaseCharge();
    } else if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
      aimKeyLeft = false;
    } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
      aimKeyRight = false;
    }
  }

  function isHudButtonTarget(target) {
    return Boolean(target && typeof target.closest === 'function' && target.closest('button, .lz-bb3-summary-card'));
  }

  // 点篮板或篮网均能选筐。由实际相机投影出热区，适配横竖屏和不同像素比。
  function pickRim(x, y) {
    const camera = engine?.camera;
    if (!camera || !activeHoop || phase !== 'playing') return;
    const view = engine.renderer?.domElement?.getBoundingClientRect();
    const w = view?.width || window.innerWidth, h = view?.height || window.innerHeight;
    const u = x - (view?.left || 0), v = y - (view?.top || 0);
    let best = -1, nearest = Infinity;
    for (const [index, rim] of activeHoop.targets.entries()) {
      rimScreen.set(rim.boardX, rim.boardY - .12, rim.boardZ).project(camera);
      if (rimScreen.z < -1 || rimScreen.z > 1) continue;
      const cx = (rimScreen.x + 1) * w * .5, cy = (1 - rimScreen.y) * h * .5;
      const d = Math.hypot(u - cx, v - cy);
      const size = Math.max(26, Math.abs(cx - w * .5) * .90);
      if (d < nearest && Math.abs(u - cx) <= size && Math.abs(v - cy) <= size) {
        best = index;
        nearest = d;
      }
    }
    if (best >= 0) applySpot(best);
  }

  function onPointerDown(e) {
    if (!active || phase !== 'playing') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (isHudButtonTarget(e.target)) return;
    if (e.pointerId === shootPointerId || aimPointerId !== null) return;
    aimPointerId = e.pointerId;
    pointerDragging = true;
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
    tapUntil = e.pointerType === 'mouse' ? 0 : performance.now() + 430;
    pointerDownAim = aimManualOffset;
    if (e.pointerType === 'mouse') {
      // 桌面端保留左键按住拖拽蓄力投篮
      beginCharge();
    } else if (e.cancelable) {
      // 触控只负责选筐和瞄准，投篮另用蓄力按钮，避免误射。
      e.preventDefault();
    }
  }

  function onPointerMove(e) {
    if (!active || phase !== 'playing' || !pointerDragging || e.pointerId !== aimPointerId) return;
    if (e.pointerType !== 'mouse' && e.cancelable) e.preventDefault();
    const dx = e.clientX - pointerDownX;
    if (tapUntil && Math.hypot(dx, e.clientY - pointerDownY) <= 8) return;
    tapUntil = 0;
    aimManualOffset = clamp(pointerDownAim + dx * 0.0014, -0.28, 0.28);
  }

  function cancelCharge() {
    aimKeyLeft = aimKeyRight = charging = pointerDragging = false;
    aimPointerId = shootPointerId = null;
    chargePower = 0;
  }

  function onPointerUp(e) {
    if (!active) return;
    if (e?.type === 'pointercancel') return cancelCharge();
    if (e && e.pointerId === shootPointerId) {
      shootPointerId = null;
      if (charging) releaseCharge();
      return;
    }
    if (pointerDragging && (!e || e.pointerId === aimPointerId)) {
      pointerDragging = false;
      aimPointerId = null;
      if (!e || e.pointerType === 'mouse') {
        releaseCharge();
      } else if (performance.now() < tapUntil && Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) <= 8) {
        pickRim(e.clientX, e.clientY);
      }
      tapUntil = 0;
    }
  }

  function attachInputListeners() {
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('pointerdown', onPointerDown, { passive: false });
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('blur', cancelCharge);
  }

  function detachInputListeners() {
    if (typeof window === 'undefined') return;
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('blur', cancelCharge);
    aimKeyLeft = false;
    aimKeyRight = false;
    pointerDragging = false;
    aimPointerId = null;
    shootPointerId = null;
  }

  // --------------------------------------------------------------------------
  // 4.8 场内启动、退出和状态
  // --------------------------------------------------------------------------
  function clearFlyingBalls() {
    for (const list of [remoteBallPool, localBallPool]) for (const b of list) {
      b.active = b.mesh.visible = b.shadow.visible = false;
    }
    for (const f of burstRings) f.active = f.mesh.visible = false;
    for (const f of sparks) f.active = f.mesh.visible = false;
  }

  function startByVenueId(id) {
    const hoop = hoopsById.get(id);
    if (disposed || active || !hoop || !player?.isIndoorLocked || !atStation(stationById(id),player.position)) return false;
    clearFlyingBalls();
    active = true;
    activeHoop = hoop;
    bestScore = progressStore?.getBasketballBest?.() || 0;

    {
      if (engine?.camera && Number.isFinite(engine.camera.fov)) {
        savedFov = engine.camera.fov;
        engine.camera.fov = 56;
        engine.camera.updateProjectionMatrix();
      }
      player?.setCameraOverride?.(true);
      player?.setInputLocked?.(true);
      mountHud();
      attachInputListeners();
      onOpenChange?.(true);
    }

    sound?.playUiClick?.();
    resetRound();
    if (leaderboardClient?.isAuthenticated?.()) {
      const current = round;
      leaderboardClient.fetchLeaderboard({ board: 'basketball', limit: 1 }).then(res => {
        if (active && current === round && res.ok && res.myEntry?.score > bestScore) {
          bestScore = res.myEntry.score;
          progressStore?.recordBasketballBest?.(bestScore);
          updateHudDom();
        }
      }).catch(() => {});
    }
    return true;
  }

  function isActive() {
    return active;
  }

  function cancel() {
    if (!active) {
      if (typeof document !== 'undefined') {
        document.body?.classList?.remove('lz-bball3d-active');
      }
      return false;
    }
    active = false;
    clearFlyingBalls();
    phase = 'idle';
    charging = false;
    chargePower = 0;
    activeHoop = null;
    bonusMark.visible = false;
    activeTargetRim = null;
    activeRimGroup.visible = false;
    heldBallMesh.visible = false;
    for (let i = 0; i < arcDots.length; i++) arcDots[i].mesh.visible = false;

    detachInputListeners();
    unmountHud();

    if (engine?.camera && Number.isFinite(savedFov)) {
      engine.camera.fov = savedFov;
      engine.camera.updateProjectionMatrix();
    }
    player?.setCameraOverride?.(false);
    player?.setInputLocked?.(false);
    onOpenChange?.(false);
    return true;
  }

  function update(dt) {
    if (disposed) return;
    const now = performance.now();
    const step = clamp(active ? (now-lastFrame)/1000 : Number(dt) || 0, 0, 0.13);
    lastFrame = now;
    animClock += step;

    // 1. 始终驱动所有飞行中的本地与远端 3D 篮球物理（零自嗨联机围观）
    const clockMs = active ? elapsedMs(now) : 0;
    if (active && (phase === 'playing' || phase === 'buzzer_wait')) advanceRound(round, clockMs);
    stepBallPool(localBallPool, step);
    stepBallPool(remoteBallPool, step);

    // 2. 更新进球爆发光环与火花粒子
    for (let i = 0; i < burstRings.length; i++) {
      const r = burstRings[i];
      if (!r.active) continue;
      r.age += step;
      if (r.age < 0) continue;
      if (r.age >= r.maxAge) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const prog = r.age / r.maxAge;
      const sc = 0.55 + prog * r.maxScale;
      r.mesh.visible = true;
      r.mesh.scale.setScalar(sc);
      r.mesh.position.y = r.baseY + prog * 0.36;
      r.mat.opacity = Math.max(0, (1 - prog) * 0.92);
    }

    for (let i = 0; i < sparks.length; i++) {
      const sp = sparks[i];
      if (!sp.active) continue;
      sp.age += step;
      if (sp.age >= sp.maxAge) {
        sp.active = false;
        sp.mesh.visible = false;
        continue;
      }
      sp.vy -= GRAVITY * 0.55 * step;
      sp.x += sp.vx * step;
      sp.y += sp.vy * step;
      sp.z += sp.vz * step;
      const prog = sp.age / sp.maxAge;
      sp.mesh.position.set(sp.x, sp.y, sp.z);
      sp.mesh.rotation.x += step * 8;
      sp.mesh.rotation.y += step * 10;
      sp.mesh.scale.setScalar(Math.max(0.05, 1.0 - prog));
      sp.mat.opacity = Math.max(0, 1.0 - prog);
    }

    // 3. 弹簧球网变形衰减
    updateNetDeform(step);

    if (!active) return;

    // 4. 活跃局内计时、瞄准、蓄力与动效
    const { streak, bonusSide } = round;
    if (heldHideTimer > 0) heldHideTimer = Math.max(0, heldHideTimer - step);
    if (calloutTimer > 0) {
      calloutTimer = Math.max(0, calloutTimer - step);
      if (calloutTimer <= 0 && elCallout) {
        elCallout.classList.remove('show');
      }
    }

    // 篮圈光环色彩呼吸（连击金光 / 最后10秒花球珊瑚粉）
    const pulse = 0.78 + Math.sin(animClock * 5.2) * 0.16;
    rimRingMat.opacity = pulse;
    if (isMoneyballActive()) {
      rimRingMat.color.setHex(0xff4d5a);
      boardTargetMat.color.setHex(0xccf73a);
    } else if (streak >= 5) {
      rimRingMat.color.setHex(0xf59e0b);
      boardTargetMat.color.setHex(0xccf73a);
    } else {
      rimRingMat.color.setHex(0xccf73a);
      boardTargetMat.color.setHex(0xf59e0b);
    }

    if (phase === 'playing') {
      timeLeft = Math.max(0, (roundEnds - now) / 1000);
      const target = activeHoop.targets[bonusSide];
      bonusMark.position.set(target.rimX, target.boardY+0.59+0.044*Math.sin(6*animClock), target.boardZ+0.16);
      bonusMat.color.setHex(isMoneyballActive() ? 0xff6479 : 0xffce36);

      // 倒数 5 秒节奏滴答提示音
      if (timeLeft <= 5.0 && timeLeft > 0) {
        const secCeil = Math.ceil(timeLeft);
        if (secCeil < lastCountdownSec) {
          lastCountdownSec = secCeil;
          sfx.playCountdownBeep(secCeil === 1);
        }
      }

      // A / D 微调瞄准
      const aimSpeed = 0.29;
      if (aimKeyLeft) aimManualOffset = clamp(aimManualOffset - aimSpeed * step, -0.28, 0.28);
      if (aimKeyRight) aimManualOffset = clamp(aimManualOffset + aimSpeed * step, -0.28, 0.28);

      // 高连击时的温和动态摇摆（提升技术上限）
      if (streak >= 3) {
        const swayAmp = streak >= 8 ? 0.068 : streak >= 5 ? 0.042 : 0.024;
        const swayFreq = streak >= 8 ? 2.4 : streak >= 5 ? 1.95 : 1.5;
        aimSwayOffset = Math.sin(animClock * swayFreq) * swayAmp;
      } else {
        aimSwayOffset *= Math.exp(-8 * step);
      }

      if (charging) chargePower = chargeAt(clockMs - chargeStart);

      if (timeLeft <= 0) {
        charging = false;
        chargePower = 0;
        // 压哨球有效：若仍有本地球在空中未落定，最多等待 1.5s 再结算
        if (round.flying.length && clockMs < ROUND_DURATION * 1000 + BUZZER_MS) {
          phase = 'buzzer_wait';
          showCallout('压哨出手！', 'money');
        } else finishRound();
      }
    } else if (phase === 'buzzer_wait' && (!round.flying.length || clockMs >= ROUND_DURATION * 1000 + BUZZER_MS)) {
      finishRound();
    }

    updateArcPreview();
    updateCamera(step, false);
    updateHudDom();
  }

  function getState() {
    const { score, streak, maxStreak, shotsMade, bonusSide, bonusHits, swishCount, bankCount } = round;
    return {
      active,
      phase,
      hoopCount: hoopsList.length,
      activeHoopId: activeHoop?.id || null,
      activeHoopName: activeHoop?.name || null,
      spot: currentSpot?.label || null,
      lit: ARCADE_SPOTS[bonusSide].label,
      bonusHits, aim:aimManualOffset+aimSwayOffset,
      remoteBalls:remoteBallPool.filter(b=>b.active).length,
      score,
      bestScore,
      timeLeft: Number(timeLeft.toFixed(2)),
      streak,
      maxStreak,
      shotsTaken:round.shots.length,
      shotsMade,
      swishCount,
      bankCount,
      charging,
      chargePower: Number(chargePower.toFixed(3)),
    };
  }

  function dispose() {
    if (disposed) return;
    cancel();
    if (typeof document !== 'undefined') {
      document.body?.classList?.remove('lz-bball3d-active');
    }
    disposed = true;
    if (typeof unsubClayMode === 'function') unsubClayMode();
    sfx.dispose();

    bonusArrow.dispose();
    bonusMat.dispose();
    rimRingGeo.dispose();
    rimRingMat.dispose();
    boardBarGeoH.dispose();
    boardBarGeoV.dispose();
    boardTargetMat.dispose();
    netGeo.dispose();
    for (let i = 0; i < arcDots.length; i++) arcDots[i].mat.dispose();
    for (let i = 0; i < burstRings.length; i++) burstRings[i].mat.dispose();
    for (let i = 0; i < sparks.length; i++) sparks[i].mat.dispose();

    if (group.parent) group.parent.remove(group);
  }

  function getSightlineAnchor() {
    if (!active || !activeHoop) return null;
    const rim = activeTargetRim || activeHoop;
    const rx = Number.isFinite(rim?.rimX) ? rim.rimX : activeHoop.rimX;
    const ry = Number.isFinite(rim?.rimY) ? rim.rimY : activeHoop.rimY;
    const rz = Number.isFinite(rim?.rimZ) ? rim.rimZ : activeHoop.rimZ;
    return {
      x: (rx + (player?.position?.x ?? rx)) * 0.5,
      y: activeHoop.groundY + 1.2,
      z: (rz + (player?.position?.z ?? rz)) * 0.5,
      targetX: rx,
      targetY: ry,
      targetZ: rz,
      radius: 20,
    };
  }

  return {
    group,
    clearFlyingBalls,
    getHoops,
    getSightlineAnchor,
    startByVenueId,
    handleRemoteShot,
    isActive,
    cancel,
    update,
    dispose,
    getState,
  };
}
