/**
 * 网上柳州 · 实时 Web Audio 音效引擎（SoundEngine）
 *
 * 5 大核心音效模块（纯 Web Audio API 实时合成 + DynamicsCompressorNode 软限幅防破音）：
 * 1. 载具引擎与互动：AE86 4A-GE（5 挡换挡 + 8m 停车怠速衰减 + 开关门/点火/跳灯伺服/1.35Hz 双闪/喇叭/胎啸/防连发碰撞）、
 *    柳快送电动车（无刷电机高频柔鸣 + 清脆双音喇叭 + 金属脚撑）
 * 2. 人物脚步与运动：stone / grass / asphalt / bridge 四种材质滤波脚步（随机微调音高/音量防机械感）、起跳与速度调制落地声
 * 3. 柳州空间环境音：百里柳江水声（结合 mapCtx.distanceToRiverShore + 风情港喷泉距离 + 桥面态）、昼夜微风、白昼远鸟鸣、夜间草丛虫鸣、高速风噪
 * 4. 表情动作与拍照：轮盘开合/翻页/气泡、嗦粉/拍照快门/鼓掌/挥手/电话/比心特色音效
 * 5. UI / 车库 / 传送：清脆克制交互音、车库开合/切类/召唤/收回、全城传送过渡音
 *
 * 工程保障：
 * - 4 条独立增益总线（master / vehicle / ambient / ui）+ muted + localStorage['lz_audio_prefs_v1'] 持久化
 * - 自动播放策略安全：首次 pointerdown / keydown / touchstart 自动静默解锁，零未捕获报错
 * - 联机并发上限 MAX_CONCURRENT_ONESHOTS = 12、空间距离衰减工具与 registerSample(name, audioBuffer) 外部采样覆盖槽
 */

import { createStreetAmbience } from './StreetAmbience.js';
import { assetUrl, originAssetUrl } from './AssetUrl.js';

export const STORAGE_KEY = 'lz_audio_prefs_v1';
export const MAX_CONCURRENT_ONESHOTS = 12;

export const RADIO_STATIONS = Object.freeze([
  Object.freeze({ id: 'auto', label: '智能随昼夜', shortLabel: '随昼夜', desc: '轻琴与江风交替，靠近萝卜洲时听现场' }),
  Object.freeze({ id: 'day', label: '晴空轻爵士', shortLabel: '晴空', desc: '温暖明快白昼轻音乐' }),
  Object.freeze({ id: 'chill', label: '日落 Lo-Fi', shortLabel: '日落', desc: '惬意滨江日落节拍' }),
  Object.freeze({ id: 'night', label: '深夜轻音', shortLabel: '深夜', desc: '静谧百里柳江夜色氛围' }),
  Object.freeze({ id: 'nature', label: '纯自然江风 · 无音乐', shortLabel: '纯自然', desc: '关闭背景乐，只留柳江水声与微风' }),
]);

const VALID_RADIO_STATIONS = new Set(RADIO_STATIONS.map((s) => s.id));
const RADIO_TRACK_URLS = Object.freeze({
  river_day: '/public/audio/liujiang-day.mp3',
  river_chill: '/public/audio/liujiang-chill.mp3',
  river_night: '/public/audio/liujiang-night.mp3',
  day: '/public/audio/bgm-day.mp3?v=20261204c',
  chill: '/public/audio/bgm-chill.mp3?v=20261204c',
  night: '/public/audio/bgm-night.mp3?v=20261204c',
});

const DEFAULT_PREFS = Object.freeze({
  muted: false,
  master: 0.72,
  bgm: 0.24,
  vehicle: 0.78,
  ambient: 0.58,
  ui: 0.68,
  radioStation: 'auto',
});

const CHANNELS = new Set(['master', 'bgm', 'vehicle', 'ambient', 'ui']);

function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function loadPrefs() {
  const out = { ...DEFAULT_PREFS };
  if (typeof localStorage === 'undefined') return out;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return out;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      if (typeof parsed.muted === 'boolean') out.muted = parsed.muted;
      for (const ch of CHANNELS) {
        if (Number.isFinite(Number(parsed[ch]))) out[ch] = clamp01(parsed[ch]);
      }
      if (typeof parsed.radioStation === 'string' && VALID_RADIO_STATIONS.has(parsed.radioStation)) {
        out.radioStation = parsed.radioStation;
      }
    }
  } catch (err) {
    /* 忽略损坏缓存 */
  }
  return out;
}

function savePrefs(prefs) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch (err) {
    /* 隐私模式或无存储权限 */
  }
}

/** 50–100 人联机远端声源距离衰减系数（0..1） */
export function computeDistanceAttenuation(dist, refDist = 6, maxDist = 48) {
  if (!Number.isFinite(dist) || dist >= maxDist) return 0;
  if (dist <= refDist) return 1;
  const u = (dist - refDist) / Math.max(0.001, maxDist - refDist);
  const inv = 1 - u;
  return inv * inv;
}

export function createSoundEngine({ mapCtx = null, fountainPos = [-263.5, 535], startLocked = false } = {}) {
  const prefs = loadPrefs();
  const listeners = new Set();
  const samples = new Map();

  let ctx = null;
  let preparedOutput = null;
  let unlocked = false;
  let resumeInFlight = false;
  let lastResumeAttemptMs = 0;
  let directorSilent = false;
  let loadingLocked = Boolean(startLocked);
  let indoorMuffled = false;
  let timeOfDay = 'day';
  let weatherId = 'clear';
  let rainIntensity = 0;
  let snowWind = 0;
  function setSnowWind(intensity, windSpeed, sheltered) {
    snowWind = clamp01(intensity) * clamp01(windSpeed / 6) * (sheltered ? .18 : 1);
  }
  let activeOneShots = 0;

  // 增益总线与软限幅器（ambientGain 经室内低通隔音滤波器再并入 masterGain；bgmGain 直连 masterGain）
  let compressor = null;
  let masterGain = null;
  let bgmGain = null;
  let vehicleGain = null;
  let ambientGain = null;
  let ambientMuffleFilter = null;
  let ambientMuffleGain = null;
  let uiGain = null;
  let fireworkGain = null;
  let noiseBuffer = null;

  // 连续发声节点（按需懒创建；静默 > 0.5s 自动停止并断连释放音频线程 DSP 开销）
  const SILENT_SUSPEND_SEC = 0.5;
  const SILENT_GAIN_EPS = 0.0005;
  const UPDATE_THROTTLE_SEC = 0.05; // 20Hz 节流驱动

  let continuousReady = false;
  let ae86 = null;
  let ebike = null;
  let tireSqueal = null;
  let windRush = null;
  let riverWater = null;
  let breezeBed = null;
  let rainBed = null;
  let monorailBed = null;
  let cablewayBed = null;
  const silentTimers = {
    ae86: 0,
    ebike: 0,
    squeal: 0,
    wind: 0,
    river: 0,
    breeze: 0,
    rain: 0,
    monorail: 0,
    cableway: 0,
  };
  let updateAccumDt = 0;
  let lastUpdateMode = '';
  let hasUpdatedOnce = false;
  let monorailAccumDt = 0;
  let cablewayAccumDt = 0;

  // 连续状态平滑与节流
  let smoothRpm = 0.14;
  let smoothGear = 1;
  let shiftDip = 0;
  let smoothAe86Gain = 0;
  let smoothEbikeGain = 0;
  let smoothSquealGain = 0;
  let smoothWindGain = 0;
  let smoothRiverGain = 0;
  let smoothBreezeGain = 0;
  let smoothRainGain = 0;
  let smoothMonorailGain = 0;
  let smoothCablewayGain = 0;
  let cablewayLastUpdateTime = 0;
  let monorailJointPhase = 0;
  let monorailLastUpdateTime = 0;

  let envSampleTimer = 0;
  let cachedWaterMix = 0.15;
  let birdTimer = 5.5;
  let nightChirpTimer = 14 + Math.random() * 10;
  let thunderTimer = 18 + Math.random() * 14;
  let lastBumpTime = -10;

  function emitChange() {
    const snap = getPrefs();
    for (const cb of listeners) {
      try {
        cb(snap);
      } catch (err) {
        /* ignore */
      }
    }
  }

  function applyBusGains(immediate = false) {
    syncRadioPlayback({ immediate });
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    const tau = immediate ? 0.005 : 0.04;
    const effMaster = prefs.muted || directorSilent ? 0 : prefs.master;
    masterGain.gain.setTargetAtTime(effMaster, now, tau);
    if (bgmGain) {
      const effBgm = vinylPlaying || monorailMusicPlaying || fireworkMusicPlaying || getBgmMood() === 'off' ? 0 : prefs.bgm;
      bgmGain.gain.setTargetAtTime(effBgm, now, immediate ? 0.015 : 0.22);
    }
    vehicleGain.gain.setTargetAtTime(prefs.vehicle, now, tau);
    ambientGain.gain.setTargetAtTime(prefs.ambient, now, tau);
    uiGain.gain.setTargetAtTime(prefs.ui, now, tau);
    if (fireworkGain) {
      fireworkGain.gain.setTargetAtTime(indoorMuffled ? 0.68 : 1.0, now, tau);
    }
  }

  function createNoiseBuffer(audioCtx, seconds = 6.0) {
    const sr = audioCtx.sampleRate;
    const len = Math.max(1, Math.floor(sr * seconds));
    const fadeLen = Math.min(Math.floor(sr * 0.5), Math.floor(len * 0.25));
    const total = len + fadeLen;
    const raw = new Float32Array(total);
    // 温和粉红近似噪声（比纯白噪更暖不刺耳），多生成 0.5s 用于首尾余弦无缝交叉淡化
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < total; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      raw[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.45));
    }
    const buf = audioCtx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = raw[i];
    }
    // 首尾 0.5s 余弦无缝交叉淡入淡出，彻底消除循环咔哒与规律底噪
    for (let i = 0; i < fadeLen; i++) {
      const t = i / fadeLen;
      const wIn = 0.5 - 0.5 * Math.cos(Math.PI * t);
      const wOut = 0.5 + 0.5 * Math.cos(Math.PI * t);
      data[i] = raw[i] * wIn + raw[len + i] * wOut;
    }
    return buf;
  }

  function applyIndoorMuffle(immediate = false) {
    if (!ctx || !ambientMuffleFilter || !ambientMuffleGain) return;
    const now = ctx.currentTime;
    const tau = immediate ? 0.008 : 0.14;
    const targetFreq = indoorMuffled ? 650 : 20000;
    const targetGain = indoorMuffled ? 0.56 : 1.0; // 室内约 -5dB 低通隔音
    ambientMuffleFilter.frequency.setTargetAtTime(targetFreq, now, tau);
    ambientMuffleGain.gain.setTargetAtTime(targetGain, now, tau);
  }

  // 首次打开音频设备可能同步阻塞数百毫秒。只在确认入城后的加载阶段
  // 预备一个无声的输出，手势前不连接任何声源、不启动播放。受限浏览器仍走原解锁路径。
  function prepareOutput() {
    if (!loadingLocked || preparedOutput || ctx || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      preparedOutput = new AudioCtx();
      if (preparedOutput.state === 'running') preparedOutput.suspend?.()?.catch?.(() => {});
    } catch {
      preparedOutput = null;
    }
  }

  function ensureContext() {
    if (ctx) return ctx;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = preparedOutput && preparedOutput.state !== 'closed' ? preparedOutput : new AudioCtx();
      preparedOutput = null;
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.006;
      compressor.release.value = 0.14;

      masterGain = ctx.createGain();
      bgmGain = ctx.createGain();
      bgmGain.gain.value = 0;
      vehicleGain = ctx.createGain();
      ambientGain = ctx.createGain();
      ambientMuffleFilter = ctx.createBiquadFilter();
      ambientMuffleFilter.type = 'lowpass';
      ambientMuffleFilter.frequency.value = indoorMuffled ? 650 : 20000;
      ambientMuffleFilter.Q.value = 0.7;
      ambientMuffleGain = ctx.createGain();
      ambientMuffleGain.gain.value = indoorMuffled ? 0.56 : 1.0;
      uiGain = ctx.createGain();
      fireworkGain = ctx.createGain();
      fireworkGain.gain.value = 1.0;

      bgmGain.connect(masterGain);
      vehicleGain.connect(masterGain);
      ambientGain.connect(ambientMuffleFilter);
      ambientMuffleFilter.connect(ambientMuffleGain);
      ambientMuffleGain.connect(masterGain);
      uiGain.connect(masterGain);
      fireworkGain.connect(masterGain);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      noiseBuffer = createNoiseBuffer(ctx, 6.0);
      applyBusGains(true);
      applyIndoorMuffle(true);
      return ctx;
    } catch (err) {
      ctx?.close?.().catch(() => {});
      ctx = null;
      return null;
    }
  }

  function stopAndDisconnectNodes(nodes) {
    if (!Array.isArray(nodes)) return;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (!n) continue;
      if (typeof n.stop === 'function') {
        try {
          n.stop();
        } catch {
          /* already stopped */
        }
      }
      if (typeof n.disconnect === 'function') {
        try {
          n.disconnect();
        } catch {
          /* ignore */
        }
      }
    }
  }

  function setParamIfChanged(chain, key, param, value, now, tau, eps) {
    if (!chain || !param || !Number.isFinite(value)) return;
    const prev = chain._last[key];
    if (prev !== undefined && Math.abs(value - prev) <= eps) return;
    chain._last[key] = value;
    param.setTargetAtTime(value, now, tau);
  }

  function ensureAe86Chain() {
    if (ae86 || !ctx || !vehicleGain) return ae86;
    const now = ctx.currentTime;
    const aeGain = ctx.createGain();
    aeGain.gain.setValueAtTime(0, now);
    const aeFilter = ctx.createBiquadFilter();
    aeFilter.type = 'lowpass';
    aeFilter.frequency.setValueAtTime(240, now);
    aeFilter.Q.setValueAtTime(1.6, now);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(58, now);
    const g1 = ctx.createGain();
    g1.gain.value = 0.34;

    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(87, now);
    const g2 = ctx.createGain();
    g2.gain.value = 0.22;

    const oscSub = ctx.createOscillator();
    oscSub.type = 'triangle';
    oscSub.frequency.setValueAtTime(29, now);
    const gSub = ctx.createGain();
    gSub.gain.value = 0.44;

    osc1.connect(g1).connect(aeFilter);
    osc2.connect(g2).connect(aeFilter);
    oscSub.connect(gSub).connect(aeFilter);
    aeFilter.connect(aeGain).connect(vehicleGain);
    osc1.start(now);
    osc2.start(now);
    oscSub.start(now);
    ae86 = {
      osc1,
      osc2,
      oscSub,
      filter: aeFilter,
      gain: aeGain,
      _nodes: [osc1, osc2, oscSub, g1, g2, gSub, aeFilter, aeGain],
      _last: {},
    };
    return ae86;
  }

  function stopAe86Chain() {
    if (!ae86) return;
    stopAndDisconnectNodes(ae86._nodes);
    ae86 = null;
  }

  function ensureEbikeChain() {
    if (ebike || !ctx || !vehicleGain) return ebike;
    const now = ctx.currentTime;
    const ebGain = ctx.createGain();
    ebGain.gain.setValueAtTime(0, now);
    const ebFilter = ctx.createBiquadFilter();
    ebFilter.type = 'bandpass';
    ebFilter.frequency.setValueAtTime(340, now);
    ebFilter.Q.setValueAtTime(1.4, now);

    const ebOsc1 = ctx.createOscillator();
    ebOsc1.type = 'sine';
    ebOsc1.frequency.setValueAtTime(220, now);
    const ebG1 = ctx.createGain();
    ebG1.gain.value = 0.55;

    const ebOsc2 = ctx.createOscillator();
    ebOsc2.type = 'triangle';
    ebOsc2.frequency.setValueAtTime(440, now);
    const ebG2 = ctx.createGain();
    ebG2.gain.value = 0.18;

    ebOsc1.connect(ebG1).connect(ebFilter);
    ebOsc2.connect(ebG2).connect(ebFilter);
    ebFilter.connect(ebGain).connect(vehicleGain);
    ebOsc1.start(now);
    ebOsc2.start(now);
    ebike = {
      osc1: ebOsc1,
      osc2: ebOsc2,
      filter: ebFilter,
      gain: ebGain,
      _nodes: [ebOsc1, ebOsc2, ebG1, ebG2, ebFilter, ebGain],
      _last: {},
    };
    return ebike;
  }

  function stopEbikeChain() {
    if (!ebike) return;
    stopAndDisconnectNodes(ebike._nodes);
    ebike = null;
  }

  function ensureTireSquealChain() {
    if (tireSqueal || !ctx || !vehicleGain || !noiseBuffer) return tireSqueal;
    const now = ctx.currentTime;
    const sqSrc = ctx.createBufferSource();
    sqSrc.buffer = noiseBuffer;
    sqSrc.loop = true;
    const sqFilter = ctx.createBiquadFilter();
    sqFilter.type = 'bandpass';
    sqFilter.frequency.setValueAtTime(1180, now);
    sqFilter.Q.setValueAtTime(5.2, now);
    const sqGain = ctx.createGain();
    sqGain.gain.setValueAtTime(0, now);
    sqSrc.connect(sqFilter).connect(sqGain).connect(vehicleGain);
    sqSrc.start(now);
    tireSqueal = { filter: sqFilter, gain: sqGain, _nodes: [sqSrc, sqFilter, sqGain], _last: {} };
    return tireSqueal;
  }

  function stopTireSquealChain() {
    if (!tireSqueal) return;
    stopAndDisconnectNodes(tireSqueal._nodes);
    tireSqueal = null;
  }

  function ensureWindRushChain() {
    if (windRush || !ctx || !ambientGain || !noiseBuffer) return windRush;
    const now = ctx.currentTime;
    const wSrc = ctx.createBufferSource();
    wSrc.buffer = noiseBuffer;
    wSrc.loop = true;
    const wFilter = ctx.createBiquadFilter();
    wFilter.type = 'bandpass';
    wFilter.frequency.setValueAtTime(260, now);
    wFilter.Q.setValueAtTime(0.85, now);
    const wGain = ctx.createGain();
    wGain.gain.setValueAtTime(0, now);
    wSrc.connect(wFilter).connect(wGain).connect(ambientGain);
    wSrc.start(now);
    windRush = { filter: wFilter, gain: wGain, _nodes: [wSrc, wFilter, wGain], _last: {} };
    return windRush;
  }

  function stopWindRushChain() {
    if (!windRush) return;
    stopAndDisconnectNodes(windRush._nodes);
    windRush = null;
  }

  function ensureRiverWaterChain() {
    if (riverWater || !ctx || !ambientGain || !noiseBuffer) return riverWater;
    const now = ctx.currentTime;
    const rSrc = ctx.createBufferSource();
    rSrc.buffer = noiseBuffer;
    rSrc.loop = true;
    const rFilter = ctx.createBiquadFilter();
    rFilter.type = 'bandpass';
    rFilter.frequency.setValueAtTime(460, now);
    rFilter.Q.setValueAtTime(0.65, now);
    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime(0, now);
    const rLfo = ctx.createOscillator();
    rLfo.type = 'sine';
    rLfo.frequency.setValueAtTime(0.18, now);
    const rLfoGain = ctx.createGain();
    rLfoGain.gain.setValueAtTime(85, now);
    rLfo.connect(rLfoGain).connect(rFilter.frequency);
    rSrc.connect(rFilter).connect(rGain).connect(ambientGain);
    rSrc.start(now);
    rLfo.start(now);
    riverWater = { filter: rFilter, gain: rGain, _nodes: [rSrc, rLfo, rLfoGain, rFilter, rGain], _last: {} };
    return riverWater;
  }

  function stopRiverWaterChain() {
    if (!riverWater) return;
    stopAndDisconnectNodes(riverWater._nodes);
    riverWater = null;
  }

  function ensureBreezeBedChain() {
    if (breezeBed || !ctx || !ambientGain || !noiseBuffer) return breezeBed;
    const now = ctx.currentTime;
    const bSrc = ctx.createBufferSource();
    bSrc.buffer = noiseBuffer;
    bSrc.loop = true;
    const bFilter = ctx.createBiquadFilter();
    bFilter.type = 'lowpass';
    bFilter.frequency.setValueAtTime(300, now);
    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0, now);
    bSrc.connect(bFilter).connect(bGain).connect(ambientGain);
    bSrc.start(now);
    breezeBed = { filter: bFilter, gain: bGain, _nodes: [bSrc, bFilter, bGain], _last: {} };
    return breezeBed;
  }

  function stopBreezeBedChain() {
    if (!breezeBed) return;
    stopAndDisconnectNodes(breezeBed._nodes);
    breezeBed = null;
  }

  function ensureRainBedChain() {
    if (rainBed || !ctx || !ambientGain || !noiseBuffer) return rainBed;
    const now = ctx.currentTime;
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuffer;
    rainSrc.loop = true;
    const rainBp = ctx.createBiquadFilter();
    rainBp.type = 'bandpass';
    rainBp.frequency.setValueAtTime(1250, now);
    rainBp.Q.setValueAtTime(0.55, now);
    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.setValueAtTime(3400, now);
    const rainGain = ctx.createGain();
    rainGain.gain.setValueAtTime(0, now);
    rainSrc.connect(rainBp).connect(rainLp).connect(rainGain).connect(ambientGain);
    rainSrc.start(now);
    rainBed = { bp: rainBp, lp: rainLp, gain: rainGain, _nodes: [rainSrc, rainBp, rainLp, rainGain], _last: {} };
    return rainBed;
  }

  function stopRainBedChain() {
    if (!rainBed) return;
    stopAndDisconnectNodes(rainBed._nodes);
    rainBed = null;
  }

  function ensureMonorailBedChain() {
    if (monorailBed || !ctx || !ambientGain || !noiseBuffer) return monorailBed;
    const now = ctx.currentTime;
    const mrSrc = ctx.createBufferSource();
    mrSrc.buffer = noiseBuffer;
    mrSrc.loop = true;
    const mrFilter = ctx.createBiquadFilter();
    mrFilter.type = 'bandpass';
    mrFilter.frequency.setValueAtTime(160, now);
    mrFilter.Q.setValueAtTime(0.95, now);
    const mrGain = ctx.createGain();
    mrGain.gain.setValueAtTime(0, now);
    mrSrc.connect(mrFilter).connect(mrGain).connect(ambientGain);
    mrSrc.start(now);

    const mrHumOsc = ctx.createOscillator();
    mrHumOsc.type = 'sine';
    mrHumOsc.frequency.setValueAtTime(84, now);
    const mrHumGain = ctx.createGain();
    mrHumGain.gain.setValueAtTime(0, now);
    mrHumOsc.connect(mrHumGain).connect(ambientGain);
    mrHumOsc.start(now);
    monorailBed = {
      filter: mrFilter,
      gain: mrGain,
      humOsc: mrHumOsc,
      humGain: mrHumGain,
      _nodes: [mrSrc, mrFilter, mrGain, mrHumOsc, mrHumGain],
      _last: {},
    };
    return monorailBed;
  }

  function stopMonorailBedChain() {
    if (!monorailBed) return;
    stopAndDisconnectNodes(monorailBed._nodes);
    monorailBed = null;
  }

  function ensureCablewayBedChain() {
    if (cablewayBed || !ctx || !ambientGain || !noiseBuffer) return cablewayBed;
    const now = ctx.currentTime;
    const cwSrc = ctx.createBufferSource();
    cwSrc.buffer = noiseBuffer;
    cwSrc.loop = true;
    const cwFilter = ctx.createBiquadFilter();
    cwFilter.type = 'bandpass';
    cwFilter.frequency.setValueAtTime(340, now);
    cwFilter.Q.setValueAtTime(0.75, now);
    const cwGain = ctx.createGain();
    cwGain.gain.setValueAtTime(0, now);
    cwSrc.connect(cwFilter).connect(cwGain).connect(ambientGain);
    cwSrc.start(now);

    const cwHumOsc = ctx.createOscillator();
    cwHumOsc.type = 'sine';
    cwHumOsc.frequency.setValueAtTime(112, now);
    const cwHumGain = ctx.createGain();
    cwHumGain.gain.setValueAtTime(0, now);
    cwHumOsc.connect(cwHumGain).connect(ambientGain);
    cwHumOsc.start(now);
    cablewayBed = {
      filter: cwFilter,
      gain: cwGain,
      humOsc: cwHumOsc,
      humGain: cwHumGain,
      _nodes: [cwSrc, cwFilter, cwGain, cwHumOsc, cwHumGain],
      _last: {},
    };
    return cablewayBed;
  }

  function stopCablewayBedChain() {
    if (!cablewayBed) return;
    stopAndDisconnectNodes(cablewayBed._nodes);
    cablewayBed = null;
  }

  function stopAllContinuousChains() {
    stopAe86Chain();
    stopEbikeChain();
    stopTireSquealChain();
    stopWindRushChain();
    stopRiverWaterChain();
    stopBreezeBedChain();
    stopRainBedChain();
    stopMonorailBedChain();
    stopCablewayBedChain();
    for (const k of Object.keys(silentTimers)) silentTimers[k] = 0;
  }

  function initContinuousNodes() {
    // 改为按需懒创建：解锁后不常驻空转 44 个 DSP 节点，仅在对应声源有声时启动、静默 >0.5s 自动断连释放
    if (!ctx) return;
    continuousReady = true;
  }

  function unlock() {
    if (loadingLocked) return false;
    const c = ensureContext();
    if (!c) return false;
    const onRunning = () => {
      if (loadingLocked || ctx !== c || c.state !== 'running') return;
      unlocked = true;
      removeUnlockListeners();
      initContinuousNodes();
      applyBusGains(false);
      ensureBgmLoop();
    };
    if (c.state === 'suspended') {
      c.resume().then(onRunning).catch(() => {});
    } else if (c.state === 'running') {
      onRunning();
    }
    return true;
  }

  // 自动播放策略安全：加载期间禁止解锁发声，加载完成后首次用户手势静默解锁
  const onFirstGesture = () => {
    if (!loadingLocked) unlock();
  };
  function removeUnlockListeners() {
    if (typeof window === 'undefined') return;
    window.removeEventListener('pointerdown', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
    window.removeEventListener('touchstart', onFirstGesture, true);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
  }

  function canPlayOneShot() {
    if (prefs.muted || directorSilent) return false;
    if (!ctx || ctx.state !== 'running') return false;
    if (activeOneShots >= MAX_CONCURRENT_ONESHOTS) return false;
    return true;
  }

  function trackOneShot(durationSec) {
    activeOneShots += 1;
    setTimeout(() => {
      activeOneShots = Math.max(0, activeOneShots - 1);
    }, Math.max(20, Math.ceil(durationSec * 1000) + 25));
  }

  function playRegisteredSample(name, bus, gainVal = 1.0, playbackRate = 1.0) {
    const buf = samples.get(name);
    if (!buf || !canPlayOneShot()) return false;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = playbackRate;
      const g = ctx.createGain();
      g.gain.value = clamp01(gainVal);
      src.connect(g).connect(bus);
      src.onended = () => {
        try { src.disconnect(); } catch {}
        try { g.disconnect(); } catch {}
      };
      src.start();
      trackOneShot(buf.duration / Math.max(0.25, playbackRate));
      return true;
    } catch (err) {
      return false;
    }
  }

  function scheduleTone({ bus, type = 'sine', f0 = 440, f1 = null, gain = 0.08, delay = 0, attack = 0.006, duration = 0.1, filterFreq = 0, filterType = 'lowpass' }) {
    if (!ctx || !bus) return;
    const t0 = ctx.currentTime + delay;
    const tEnd = t0 + Math.max(0.015, duration);
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t0);
    if (f1 !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), tEnd);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + Math.min(attack, duration * 0.45));
    g.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    let f = null;
    if (filterFreq > 0) {
      f = ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.setValueAtTime(filterFreq, t0);
      osc.connect(f).connect(g).connect(bus);
    } else {
      osc.connect(g).connect(bus);
    }
    osc.onended = () => {
      try { osc.disconnect(); } catch {}
      if (f) { try { f.disconnect(); } catch {} }
      try { g.disconnect(); } catch {}
    };
    osc.start(t0);
    osc.stop(tEnd + 0.015);
  }

  function scheduleNoise({ ended = null, bus, filterType = 'bandpass', freq = 800, freqEnd = null, Q = 1.2, gain = 0.08, delay = 0, attack = 0.005, duration = 0.08 }) {
    if (!ctx || !bus || !noiseBuffer) return;
    const t0 = ctx.currentTime + delay;
    const tEnd = t0 + Math.max(0.015, duration);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const offset = Math.random() * Math.max(0.05, noiseBuffer.duration - duration - 0.05);

    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(Math.max(40, freq), t0);
    if (freqEnd !== null) f.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), tEnd);
    f.Q.setValueAtTime(Q, t0);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + Math.min(attack, duration * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    src.connect(f).connect(g).connect(bus);
    src.onended = () => {
      try { src.disconnect(); } catch {}
      try { f.disconnect(); } catch {}
      try { g.disconnect(); } catch {}
      ended?.();
    };
    src.start(t0, offset, duration + 0.02);
  }

  // ---------- 1. 载具单次音效 ----------
  function playCarDoor(open = false) {
    if (playRegisteredSample(open ? 'carDoorOpen' : 'carDoorClose', vehicleGain, 0.7)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.22);
    if (open) {
      // 轻脆门把手释放 + 轻低频开合
      scheduleTone({ bus: vehicleGain, type: 'triangle', f0: 980, f1: 520, gain: 0.045, duration: 0.035 });
      scheduleNoise({ bus: vehicleGain, filterType: 'bandpass', freq: 1450, Q: 2.2, gain: 0.04, delay: 0.01, duration: 0.045 });
      scheduleTone({ bus: vehicleGain, type: 'sine', f0: 115, f1: 55, gain: 0.09, delay: 0.04, duration: 0.11 });
    } else {
      // 经典日系跑车扎实关门低频闷响 + 锁扣咔哒
      scheduleTone({ bus: vehicleGain, type: 'sine', f0: 108, f1: 42, gain: 0.17, duration: 0.14 });
      scheduleNoise({ bus: vehicleGain, filterType: 'lowpass', freq: 380, Q: 1.0, gain: 0.14, duration: 0.09 });
      scheduleTone({ bus: vehicleGain, type: 'triangle', f0: 760, f1: 320, gain: 0.045, delay: 0.025, duration: 0.03 });
    }
  }

  function playIgnition() {
    if (playRegisteredSample('ignition', vehicleGain, 0.8)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.62);
    // 继电器轻咔哒 + 启动马达短转 + 4A-GE 暖声点火落入怠速
    scheduleTone({ bus: vehicleGain, type: 'triangle', f0: 1220, f1: 520, gain: 0.055, duration: 0.028 });
    scheduleTone({ bus: vehicleGain, type: 'sawtooth', f0: 76, f1: 152, gain: 0.075, delay: 0.03, attack: 0.04, duration: 0.22, filterFreq: 420 });
    scheduleTone({ bus: vehicleGain, type: 'sawtooth', f0: 152, f1: 88, gain: 0.065, delay: 0.24, attack: 0.02, duration: 0.34, filterFreq: 360 });
    scheduleTone({ bus: vehicleGain, type: 'triangle', f0: 114, f1: 196, gain: 0.055, delay: 0.03, attack: 0.04, duration: 0.22, filterFreq: 540 });
    scheduleTone({ bus: vehicleGain, type: 'triangle', f0: 196, f1: 112, gain: 0.05, delay: 0.24, attack: 0.02, duration: 0.34, filterFreq: 420 });
  }

  function playPopupServo(open = true) {
    if (playRegisteredSample(open ? 'popupOpen' : 'popupClose', vehicleGain, 0.65)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.28);
    // 继电器咔哒 + 柔和电动翻灯伺服微鸣
    scheduleTone({ bus: vehicleGain, type: 'triangle', f0: open ? 1280 : 940, f1: open ? 560 : 430, gain: 0.055, duration: 0.028 });
    scheduleTone({
      bus: vehicleGain,
      type: 'triangle',
      f0: open ? 230 : 340,
      f1: open ? 360 : 210,
      gain: 0.042,
      delay: 0.02,
      attack: 0.025,
      duration: 0.22,
      filterFreq: 720,
    });
  }

  function playHazardTick(onBeat = true) {
    if (playRegisteredSample('hazardTick', vehicleGain, 0.45)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.04);
    // 真实机械闪光继电器“哒-哒”声
    scheduleTone({
      bus: vehicleGain,
      type: 'triangle',
      f0: onBeat ? 1140 : 820,
      f1: onBeat ? 480 : 360,
      gain: onBeat ? 0.045 : 0.032,
      attack: 0.002,
      duration: 0.022,
    });
  }

  function playCustomHorn(hornId = 'stock', { isCar = true, gainScale = 1.0 } = {}) {
    const id = String(hornId || 'stock').trim().toLowerCase();
    const g = Math.max(0.04, Math.min(1.0, Number(gainScale) || 1.0));
    if (g <= 0.04 || !canPlayOneShot()) return false;
    if (!id || id === 'stock') {
      if (g < 0.98) {
        if (isCar) {
          trackOneShot(0.42);
          scheduleTone({ bus: vehicleGain, type: 'sawtooth', f0: 370, gain: 0.088 * g, attack: 0.016, duration: 0.36, filterFreq: 1180 });
          scheduleTone({ bus: vehicleGain, type: 'sawtooth', f0: 466, gain: 0.082 * g, attack: 0.016, duration: 0.36, filterFreq: 1180 });
        } else {
          trackOneShot(0.28);
          for (const d of [0, 0.13]) {
            scheduleTone({ bus: vehicleGain, type: 'triangle', f0: 587, gain: 0.075 * g, delay: d, attack: 0.008, duration: 0.1, filterFreq: 1650 });
            scheduleTone({ bus: vehicleGain, type: 'sine', f0: 880, gain: 0.045 * g, delay: d, attack: 0.008, duration: 0.1 });
          }
        }
        return true;
      }
      if (isCar) playCarHorn(false);
      else playEBikeHorn();
      return true;
    }
    if (id === 'retro_dual') {
      trackOneShot(0.68);
      for (const [freq, delay] of [[185, 0], [233, 0.015], [293.66, 0.04]]) {
        scheduleTone({ bus: vehicleGain, type: 'sawtooth', f0: freq * 0.94, f1: freq, gain: 0.076 * g, delay, attack: 0.04, duration: 0.56, filterFreq: 1050 });
      }
      return true;
    }
    if (id === 'cyber_synth') {
      trackOneShot(0.46);
      scheduleTone({ bus: vehicleGain, type: 'sawtooth', f0: 440, f1: 880, gain: 0.075 * g, delay: 0, attack: 0.008, duration: 0.14, filterFreq: 2400 });
      scheduleTone({ bus: vehicleGain, type: 'triangle', f0: 1320, f1: 660, gain: 0.068 * g, delay: 0.14, attack: 0.006, duration: 0.22, filterFreq: 3200 });
      scheduleTone({ bus: vehicleGain, type: 'sine', f0: 1760, f1: 1175, gain: 0.042 * g, delay: 0.16, attack: 0.006, duration: 0.18 });
      return true;
    }
    if (id === 'v12_backfire') {
      trackOneShot(0.76);
      scheduleTone({ bus: vehicleGain, type: 'sawtooth', f0: 96, f1: 295, gain: 0.105 * g, delay: 0, attack: 0.018, duration: 0.24, filterFreq: 1450 });
      scheduleTone({ bus: vehicleGain, type: 'sawtooth', f0: 295, f1: 128, gain: 0.088 * g, delay: 0.22, attack: 0.012, duration: 0.34, filterFreq: 980 });
      scheduleTone({ bus: vehicleGain, type: 'triangle', f0: 144, f1: 440, gain: 0.062 * g, delay: 0, attack: 0.018, duration: 0.24, filterFreq: 1850 });
      for (const [d, f] of [[0.32, 1650], [0.43, 2100], [0.55, 1480]]) {
        scheduleNoise({ bus: vehicleGain, filterType: 'bandpass', freq: f, Q: 1.6, gain: 0.11 * g, delay: d, duration: 0.055 });
        scheduleTone({ bus: vehicleGain, type: 'sine', f0: 125, f1: 44, gain: 0.075 * g, delay: d, duration: 0.065 });
      }
      return true;
    }
    if (id === 'liuzhou_melody') {
      trackOneShot(0.74);
      const notes = [
        [587.33, 0.0, 0.12],
        [659.25, 0.11, 0.12],
        [783.99, 0.22, 0.13],
        [880.0, 0.34, 0.13],
        [1174.66, 0.46, 0.24],
      ];
      for (const [f, d, dur] of notes) {
        scheduleTone({ bus: vehicleGain, type: 'triangle', f0: f, gain: 0.075 * g, delay: d, attack: 0.006, duration: dur, filterFreq: 2600 });
        scheduleTone({ bus: vehicleGain, type: 'sine', f0: f * 2, gain: 0.024 * g, delay: d, attack: 0.006, duration: dur * 0.75 });
      }
      return true;
    }
    return playCustomHorn('stock', { isCar, gainScale: g });
  }

  function playCarHorn(airHorn = false) {
    if (typeof airHorn === 'string' && airHorn && airHorn !== 'stock') {
      playCustomHorn(airHorn, { isCar: true, gainScale: 1.0 });
      return;
    }
    if (!airHorn && playRegisteredSample('carHorn', vehicleGain, 0.8)) return;
    if (!canPlayOneShot()) return;
    if (airHorn) {
      trackOneShot(0.62);
      for (const frequency of [176, 222]) {
        scheduleTone({ bus: vehicleGain, type: 'sawtooth', f0: frequency * 0.96, f1: frequency,
          gain: 0.083, attack: 0.045, duration: 0.55, filterFreq: 980 });
      }
      return;
    }
    trackOneShot(0.46);
    // 经典双音低通轿车喇叭（F#4 + A#4）
    scheduleTone({ bus: vehicleGain, type: 'sawtooth', f0: 370, gain: 0.095, attack: 0.016, duration: 0.42, filterFreq: 1320 });
    scheduleTone({ bus: vehicleGain, type: 'sawtooth', f0: 466, gain: 0.09, attack: 0.016, duration: 0.42, filterFreq: 1320 });
  }

  function playEBikeHorn(hornId = null) {
    if (typeof hornId === 'string' && hornId && hornId !== 'stock') {
      playCustomHorn(hornId, { isCar: false, gainScale: 1.0 });
      return;
    }
    if (playRegisteredSample('ebikeHorn', vehicleGain, 0.75)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.32);
    // 柳州电驴清脆双音“嘀嘀！”
    for (const d of [0, 0.14]) {
      scheduleTone({ bus: vehicleGain, type: 'triangle', f0: 587, gain: 0.085, delay: d, attack: 0.008, duration: 0.11, filterFreq: 1850 });
      scheduleTone({ bus: vehicleGain, type: 'sine', f0: 880, gain: 0.05, delay: d, attack: 0.008, duration: 0.11 });
    }
  }

  function playRemoteHorn({ isCar = false, gainScale = 0.5, hornId = 'stock' } = {}) {
    const g = Math.max(0.04, Math.min(0.85, Number(gainScale) || 0));
    if (g <= 0.04 || !canPlayOneShot()) return;
    if (typeof hornId === 'string' && hornId && hornId !== 'stock') {
      playCustomHorn(hornId, { isCar, gainScale: g });
      return;
    }
    if (isCar) {
      trackOneShot(0.42);
      scheduleTone({ bus: vehicleGain, type: 'sawtooth', f0: 370, gain: 0.088 * g, attack: 0.016, duration: 0.36, filterFreq: 1180 });
      scheduleTone({ bus: vehicleGain, type: 'sawtooth', f0: 466, gain: 0.082 * g, attack: 0.016, duration: 0.36, filterFreq: 1180 });
    } else {
      trackOneShot(0.28);
      for (const d of [0, 0.13]) {
        scheduleTone({ bus: vehicleGain, type: 'triangle', f0: 587, gain: 0.075 * g, delay: d, attack: 0.008, duration: 0.1, filterFreq: 1650 });
        scheduleTone({ bus: vehicleGain, type: 'sine', f0: 880, gain: 0.045 * g, delay: d, attack: 0.008, duration: 0.1 });
      }
    }
  }

  function playNinebotUnlock() {
    if (playRegisteredSample('ninebotUnlock', vehicleGain, 0.72)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.42);
    // 九号标志性蓝牙靠近感应解锁双音清脆提示（B5 -> E6 上扬晶莹电子音 + 电子锁微咔）
    scheduleTone({ bus: vehicleGain, type: 'triangle', f0: 1650, f1: 920, gain: 0.024, attack: 0.002, duration: 0.022 });
    scheduleTone({ bus: vehicleGain, type: 'sine', f0: 988, gain: 0.075, delay: 0.015, attack: 0.005, duration: 0.13 });
    scheduleTone({ bus: vehicleGain, type: 'triangle', f0: 1976, gain: 0.022, delay: 0.015, attack: 0.004, duration: 0.09, filterFreq: 3600 });
    scheduleTone({ bus: vehicleGain, type: 'sine', f0: 1319, gain: 0.088, delay: 0.125, attack: 0.005, duration: 0.24 });
    scheduleTone({ bus: vehicleGain, type: 'sine', f0: 2637, gain: 0.026, delay: 0.125, attack: 0.005, duration: 0.18 });
  }

  function playModInstall() {
    if (playRegisteredSample('modInstall', uiGain, 0.72)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.44);
    // 潮改工坊：金属棘轮扳手双咔嗒 + 明快科技装车确认双音
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 2900, Q: 4.2, gain: 0.055, delay: 0, attack: 0.002, duration: 0.032 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 1480, f1: 640, gain: 0.048, delay: 0, attack: 0.002, duration: 0.028 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 3400, Q: 4.8, gain: 0.062, delay: 0.068, attack: 0.002, duration: 0.034 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 210, f1: 95, gain: 0.055, delay: 0.068, attack: 0.003, duration: 0.055 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 784, gain: 0.065, delay: 0.135, attack: 0.005, duration: 0.12 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1046.5, gain: 0.08, delay: 0.205, attack: 0.005, duration: 0.2 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1568, gain: 0.032, delay: 0.205, attack: 0.005, duration: 0.17 });
  }

  // ---------- Phase 2/3/4 玩法音效（钓鱼 / 测速门 / 套圈 / 藏宝雷达 / 旅途手账） ----------
  function playCastWhoosh() {
    if (playRegisteredSample('castWhoosh', uiGain, 0.7)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.28);
    // 鱼竿甩杆破空呼啸 + 轻微放线嘶鸣
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 420, freqEnd: 1750, Q: 1.8, gain: 0.075, duration: 0.15 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1650, freqEnd: 580, Q: 2.2, gain: 0.045, delay: 0.1, duration: 0.14 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 260, f1: 680, gain: 0.026, attack: 0.01, duration: 0.12 });
  }

  function playWaterPlop() {
    if (playRegisteredSample('waterPlop', ambientGain, 0.72)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.26);
    // 浮漂落水“咕咚”气泡音 + 轻柔水花
    scheduleTone({ bus: uiGain, type: 'sine', f0: 540, f1: 210, gain: 0.075, attack: 0.003, duration: 0.065 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 240, f1: 620, gain: 0.065, delay: 0.045, attack: 0.006, duration: 0.1 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1150, freqEnd: 520, Q: 1.5, gain: 0.055, delay: 0.01, duration: 0.15 });
  }

  function playBiteAlert() {
    if (playRegisteredSample('biteAlert', uiGain, 0.8)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.38);
    // 鱼咬钩急促水花拽线 + 清脆高亮双提示音
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1350, freqEnd: 680, Q: 1.7, gain: 0.065, duration: 0.12 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 880, gain: 0.08, delay: 0.02, attack: 0.004, duration: 0.095, filterFreq: 2600 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1319, gain: 0.095, delay: 0.115, attack: 0.004, duration: 0.22 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1760, gain: 0.045, delay: 0.115, attack: 0.004, duration: 0.18 });
  }

  function playReelTick() {
    if (playRegisteredSample('reelTick', uiGain, 0.5)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.04);
    const jitter = 0.94 + Math.random() * 0.12;
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 1720 * jitter, f1: 880 * jitter, gain: 0.042, attack: 0.001, duration: 0.022 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 3100 * jitter, Q: 5.0, gain: 0.032, attack: 0.001, duration: 0.018 });
  }

  function playCatchFanfare(rarity = 'common') {
    const r = String(rarity || 'common').toLowerCase();
    if (playRegisteredSample(`catchFanfare_${r}`, uiGain, 0.82)) return;
    if (!canPlayOneShot()) return;
    if (r === 'legendary' || r === 'epic') {
      trackOneShot(0.95);
      const notes = r === 'legendary' ? [523.25, 659.25, 783.99, 987.77, 1046.5] : [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        const d = idx * 0.095;
        const last = idx === notes.length - 1;
        scheduleTone({ bus: uiGain, type: 'triangle', f0: f, gain: last ? 0.095 : 0.072, delay: d, attack: 0.006, duration: last ? 0.48 : 0.16, filterFreq: 3400 });
        scheduleTone({ bus: uiGain, type: 'sine', f0: f * 2, gain: last ? 0.045 : 0.025, delay: d, attack: 0.006, duration: last ? 0.42 : 0.12 });
      });
    } else if (r === 'rare') {
      trackOneShot(0.62);
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        const d = idx * 0.085;
        const last = idx === notes.length - 1;
        scheduleTone({ bus: uiGain, type: 'sine', f0: f, gain: last ? 0.088 : 0.068, delay: d, attack: 0.005, duration: last ? 0.34 : 0.13 });
      });
    } else {
      trackOneShot(0.42);
      scheduleTone({ bus: uiGain, type: 'sine', f0: 523.25, gain: 0.072, delay: 0, attack: 0.005, duration: 0.14 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 783.99, gain: 0.082, delay: 0.11, attack: 0.005, duration: 0.24 });
    }
  }

  function playSpeedTrapFlash() {
    if (playRegisteredSample('speedTrapFlash', uiGain, 0.8)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.36);
    // 路边测速闪光抓拍双快门 + 电子雷达测速确认高音
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 2800, Q: 2.0, gain: 0.085, duration: 0.028 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 1580, f1: 720, gain: 0.05, duration: 0.03 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1175, gain: 0.072, delay: 0.055, attack: 0.004, duration: 0.095 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1760, gain: 0.082, delay: 0.14, attack: 0.004, duration: 0.18 });
  }

  function playRingThrow() {
    if (playRegisteredSample('ringThrow', uiGain, 0.65)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.18);
    // 塑料套圈出手轻盈旋转破风
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 560, freqEnd: 1420, Q: 2.0, gain: 0.058, duration: 0.12 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 340, f1: 660, gain: 0.032, attack: 0.006, duration: 0.11 });
  }

  function playRingBounce() {
    if (playRegisteredSample('ringBounce', uiGain, 0.65)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.11);
    const jitter = 0.92 + Math.random() * 0.16;
    // 清脆塑料圈碰撞弹跳“哒”声
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 940 * jitter, f1: 420 * jitter, gain: 0.062, attack: 0.002, duration: 0.055 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1950 * jitter, Q: 3.4, gain: 0.045, attack: 0.002, duration: 0.035 });
  }

  function playRingWin() {
    if (playRegisteredSample('ringWin', uiGain, 0.8)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.62);
    // 电玩城套圈中奖欢快叮当四连音（G5-B5-D6-G6）
    const notes = [783.99, 987.77, 1174.66, 1567.98];
    notes.forEach((f, idx) => {
      const d = idx * 0.08;
      const last = idx === notes.length - 1;
      scheduleTone({ bus: uiGain, type: 'sine', f0: f, gain: last ? 0.09 : 0.068, delay: d, attack: 0.004, duration: last ? 0.34 : 0.12 });
      if (last) scheduleTone({ bus: uiGain, type: 'triangle', f0: f * 1.5, gain: 0.03, delay: d, attack: 0.005, duration: 0.26, filterFreq: 4200 });
    });
  }

  function playQuestStepDone() {
    if (playRegisteredSample('questStepDone', uiGain, 0.78)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.68);
    // 柳州初来手账节点完成：明亮温暖的四音和弦上行（E5-G#5-B5-E6）
    const notes = [659.25, 830.61, 987.77, 1318.51];
    notes.forEach((f, idx) => {
      const d = idx * 0.085;
      const last = idx === notes.length - 1;
      scheduleTone({ bus: uiGain, type: 'sine', f0: f, gain: last ? 0.088 : 0.062, delay: d, attack: 0.006, duration: last ? 0.38 : 0.16 });
    });
  }

  function playKickstand(down = true) {
    if (playRegisteredSample('kickstand', vehicleGain, 0.55)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.14);
    scheduleTone({
      bus: vehicleGain,
      type: 'triangle',
      f0: down ? 1420 : 1680,
      f1: down ? 860 : 1120,
      gain: 0.045,
      attack: 0.003,
      duration: 0.08,
    });
    scheduleNoise({ bus: vehicleGain, filterType: 'bandpass', freq: 2400, Q: 4.5, gain: 0.035, delay: 0.01, duration: 0.06 });
  }

  function playVehicleBump(intensity = 0.5) {
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - lastBumpTime < 0.24) return;
    lastBumpTime = now;
    const k = clamp01(intensity);
    if (k < 0.08) return;
    if (playRegisteredSample('vehicleBump', vehicleGain, 0.45 + k * 0.45)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.18);
    scheduleTone({ bus: vehicleGain, type: 'sine', f0: 95 + k * 25, f1: 36, gain: 0.08 + k * 0.12, attack: 0.004, duration: 0.15 });
    scheduleNoise({ bus: vehicleGain, filterType: 'lowpass', freq: 340 + k * 280, Q: 1.1, gain: 0.06 + k * 0.09, duration: 0.11 });
  }

  function playCrashLaunch(intensity = 0.8) {
    if (!ctx || !canPlayOneShot()) return;
    const k = clamp01(intensity);
    trackOneShot(0.32);
    // 1. 清脆喜剧撞击闷响 + 金属车架轻晃
    scheduleTone({ bus: vehicleGain, type: 'sine', f0: 150 + k * 45, f1: 38, gain: 0.12 + k * 0.12, attack: 0.003, duration: 0.19 });
    scheduleNoise({ bus: vehicleGain, filterType: 'bandpass', freq: 620 + k * 320, Q: 1.4, gain: 0.08 + k * 0.08, duration: 0.13 });
    // 2. 漫画风弹性弹射 "boing!"
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 230, f1: 590 + k * 140, gain: 0.055 + k * 0.035, delay: 0.035, attack: 0.01, duration: 0.19 });
  }

  function playCrashLand(intensity = 0.7) {
    if (!ctx || !canPlayOneShot()) return;
    const k = clamp01(intensity);
    trackOneShot(0.34);
    // 1. 落地软扑通 + 滑行扬尘
    scheduleTone({ bus: uiGain, type: 'sine', f0: 118 + k * 24, f1: 42, gain: 0.08 + k * 0.07, attack: 0.004, duration: 0.14 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 820, freqEnd: 460, Q: 1.1, gain: 0.055 + k * 0.04, duration: 0.16 });
    // 2. 眼冒金星轻快叮铃声
    scheduleTone({ bus: uiGain, type: 'sine', f0: 880, f1: 932, gain: 0.036, delay: 0.08, attack: 0.006, duration: 0.12 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1175, f1: 1318, gain: 0.032, delay: 0.17, attack: 0.006, duration: 0.14 });
  }

  function playBikePickup() {
    if (!ctx || !canPlayOneShot()) return;
    trackOneShot(0.55);
    // 1. 扶车发力低频沉稳闷响 + 车架金属摩擦
    scheduleTone({ bus: vehicleGain, type: 'sine', f0: 78, f1: 132, gain: 0.075, attack: 0.02, duration: 0.22 });
    scheduleNoise({ bus: vehicleGain, filterType: 'bandpass', freq: 520, freqEnd: 880, Q: 1.8, gain: 0.045, delay: 0.02, duration: 0.20 });
    // 2. 车轮回落避震轻弹 + 边撑“咔嗒”支地
    scheduleTone({ bus: vehicleGain, type: 'triangle', f0: 145, f1: 68, gain: 0.065, delay: 0.34, attack: 0.005, duration: 0.11 });
    scheduleTone({ bus: vehicleGain, type: 'square', f0: 620, f1: 420, gain: 0.038, delay: 0.42, attack: 0.003, duration: 0.055 });
    scheduleNoise({ bus: vehicleGain, filterType: 'bandpass', freq: 2300, Q: 4.0, gain: 0.035, delay: 0.42, duration: 0.05 });
  }

  // ---------- 2. 人物脚步与运动 ----------
  function playFootstep(surface = 'stone', running = false) {
    const jitter = 0.91 + Math.random() * 0.18;
    const volJitter = 0.88 + Math.random() * 0.24;
    if (playRegisteredSample(`footstep_${surface}`, uiGain, (running ? 0.48 : 0.34) * volJitter, jitter)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.09);

    const baseGain = (running ? 0.055 : 0.036) * volJitter;
    if (surface === 'grass') {
      // 柔和草地沙沙声
      scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1350 * jitter, freqEnd: 850, Q: 1.3, gain: baseGain * 1.15, duration: 0.075 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 95 * jitter, f1: 52, gain: baseGain * 0.45, duration: 0.045 });
    } else if (surface === 'bridge') {
      // 跨江大桥轻微空腔木/钢混凝土回响
      scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 780 * jitter, Q: 2.2, gain: baseGain * 0.9, duration: 0.055 });
      scheduleTone({ bus: uiGain, type: 'triangle', f0: 165 * jitter, f1: 78, gain: baseGain * 0.95, duration: 0.07 });
    } else if (surface === 'asphalt') {
      // 沥青路面细颗粒磨擦 + 胶底轻拍
      scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 980 * jitter, Q: 1.5, gain: baseGain * 0.85, duration: 0.05 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 130 * jitter, f1: 62, gain: baseGain * 0.75, duration: 0.05 });
    } else {
      // 广场石砖清脆轻扣
      scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1550 * jitter, Q: 2.0, gain: baseGain * 0.8, duration: 0.045 });
      scheduleTone({ bus: uiGain, type: 'triangle', f0: 210 * jitter, f1: 92, gain: baseGain * 0.8, duration: 0.048 });
    }
  }

  function playJump() {
    if (playRegisteredSample('jump', uiGain, 0.5)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.14);
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 420, freqEnd: 920, Q: 1.1, gain: 0.04, duration: 0.11 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 150, f1: 260, gain: 0.038, duration: 0.09 });
  }

  function playLand(impactSpeed = 4.0, surface = 'stone') {
    const k = clamp01((Math.abs(impactSpeed) - 1.5) / 9.0);
    if (k <= 0.02) return;
    if (playRegisteredSample('land', uiGain, 0.35 + k * 0.45)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.15);
    const freq = surface === 'grass' ? 680 : surface === 'bridge' ? 520 : 960;
    scheduleTone({ bus: uiGain, type: 'sine', f0: 120 + k * 35, f1: 42, gain: 0.055 + k * 0.09, duration: 0.11 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq, Q: 1.3, gain: 0.04 + k * 0.06, duration: 0.085 });
  }

  // ---------- 3. 表情动作与拍照（已静默纯 UI 面板开关/翻页交互音效，保留动作与快门反馈） ----------
  function playEmoteOpen() {
    // UI 交互音效已移除（保持无参静音空实现以兼容全部调用方）
  }

  function playEmotePage() {
    // UI 交互音效已移除
  }

  function playEmotePop() {
    if (playRegisteredSample('emotePop', uiGain, 0.55)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.12);
    scheduleTone({ bus: uiGain, type: 'sine', f0: 320, f1: 720, gain: 0.055, attack: 0.005, duration: 0.085 });
  }

  function playCameraShutter() {
    if (playRegisteredSample('cameraShutter', uiGain, 0.7)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.18);
    // 机械双帘快门清脆声
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 2600, Q: 1.8, gain: 0.085, duration: 0.025 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 1450, f1: 680, gain: 0.045, duration: 0.025 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 2100, Q: 1.6, gain: 0.065, delay: 0.065, duration: 0.03 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 980, f1: 420, gain: 0.04, delay: 0.065, duration: 0.035 });
  }

  function playEmoteSpecial(emoteId) {
    if (!emoteId) return;
    const id = String(emoteId).toLowerCase();
    if (playRegisteredSample(`emote_${id}`, uiGain, 0.65)) return;
    if (id === 'photo' || id === 'selfie') {
      playCameraShutter();
      return;
    }
    if (!canPlayOneShot()) return;

    if (id === 'slurp') {
      // 柳州螺蛳粉俏皮“嗦粉”柔和滑音
      trackOneShot(0.45);
      scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 720, freqEnd: 1950, Q: 4.0, gain: 0.055, delay: 0.05, duration: 0.24 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 340, f1: 680, gain: 0.028, delay: 0.06, duration: 0.22 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 540, f1: 460, gain: 0.025, delay: 0.31, duration: 0.08 });
    } else if (id === 'clap' || id === 'cheer') {
      // 轻快三连掌声
      trackOneShot(0.46);
      for (const d of [0.02, 0.17, 0.32]) {
        scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1450 + Math.random() * 220, Q: 1.6, gain: 0.065, delay: d, duration: 0.05 });
      }
      if (id === 'cheer') {
        scheduleTone({ bus: uiGain, type: 'sine', f0: 523, f1: 784, gain: 0.04, delay: 0.06, duration: 0.16 });
      }
    } else if (id === 'phone') {
      trackOneShot(0.32);
      scheduleTone({ bus: uiGain, type: 'sine', f0: 880, gain: 0.042, delay: 0.02, duration: 0.08 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 1175, gain: 0.042, delay: 0.12, duration: 0.12 });
    } else if (id === 'heart') {
      trackOneShot(0.34);
      scheduleTone({ bus: uiGain, type: 'sine', f0: 587, gain: 0.042, delay: 0.0, duration: 0.12 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 784, gain: 0.042, delay: 0.09, duration: 0.14 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 1046, gain: 0.036, delay: 0.18, duration: 0.14 });
    } else if (id === 'wave') {
      trackOneShot(0.24);
      scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 920, freqEnd: 1300, Q: 1.4, gain: 0.03, duration: 0.14 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 523, f1: 659, gain: 0.035, delay: 0.02, duration: 0.12 });
    }
  }

  // ---------- 4. UI / 车库 / 传送（已移除纯 UI 点击/悬停/面板切换音效，完整保留召车/收车/传送音效） ----------
  function playPoolImpact(kind, intensity = 1) {
    if (!canPlayOneShot()) return;
    const v = Math.min(1, Math.max(0, intensity));
    const pot = kind === 'pot',
      ball = kind === 'ball';
    const pitch = ball ? 1720 : pot ? 290 : kind === 'cue' ? 780 : 410;
    trackOneShot(pot ? 0.13 : 0.07);
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: pitch * 1.52, Q: 1.7, gain: 0.1 * v, duration: 0.032 });
    scheduleTone({
      bus: uiGain,
      type: 'sine',
      f0: pitch,
      f1: pitch * 0.72,
      gain: 0.075 * v,
      duration: pot ? 0.097 : 0.043,
    });
    if (pot)
      scheduleNoise({
        bus: uiGain,
        filterType: 'lowpass',
        freq: 960,
        Q: 1.1,
        gain: 0.082 * v,
        delay: 0.045,
        duration: 0.081,
      });
  }

  function playUiClick() {
    // UI 交互音效已移除
  }

  function playUiHover() {
    // UI 交互音效已移除
  }

  function playGarageOpen() {
    // UI 交互音效已移除
  }

  function playGarageTab() {
    // UI 交互音效已移除
  }

  function playVehicleSummon() {
    if (playRegisteredSample('vehicleSummon', uiGain, 0.7)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.32);
    scheduleTone({ bus: uiGain, type: 'sine', f0: 392, gain: 0.048, delay: 0, duration: 0.11 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 523, gain: 0.048, delay: 0.07, duration: 0.12 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 784, gain: 0.045, delay: 0.14, duration: 0.16 });
  }

  function playVehicleRecall() {
    if (playRegisteredSample('vehicleRecall', uiGain, 0.65)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.26);
    scheduleTone({ bus: uiGain, type: 'sine', f0: 620, f1: 310, gain: 0.048, duration: 0.18 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1100, freqEnd: 380, Q: 1.5, gain: 0.03, duration: 0.18 });
  }

  function playTeleport() {
    if (playRegisteredSample('teleport', uiGain, 0.7)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.42);
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 420, freqEnd: 1480, Q: 1.6, gain: 0.045, duration: 0.28 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 440, f1: 880, gain: 0.045, duration: 0.26 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 659, f1: 1175, gain: 0.032, delay: 0.08, duration: 0.28 });
  }

  // ---------- 4B. 烟花爆竹与任务结算音效 ----------
  let personalFwLastLaunchMs = 0;
  let personalFwLastBurstMs = 0;

  function playFireworkLaunch(opts = null) {
    if (directorSilent) return;
    const isRemote = Boolean(opts && typeof opts === 'object' && opts.isRemote);
    const dist = opts && typeof opts === 'object' && Number.isFinite(Number(opts.distanceM)) ? Math.max(0, Number(opts.distanceM)) : 0;
    if (isRemote && dist > 95) return;
    const nowMs = Date.now();
    const minGap = isRemote ? 280 : 80;
    if (nowMs - personalFwLastLaunchMs < minGap) return;
    if (activeFwVoices >= 8) return;
    personalFwLastLaunchMs = nowMs;

    const att = isRemote ? Math.max(0.24, Math.min(0.85, 34 / (dist + 30))) : 1.0;
    if (playRegisteredSample('fireworkLaunch', ambientGain, 0.7 * att)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.85);
    trackFwVoice(0.75);
    // 呼啸升空哨音 + 细气流声
    scheduleTone({ bus: ambientGain, type: 'sine', f0: 480, f1: 1620, gain: 0.045 * att, attack: 0.03, duration: 0.72 });
    scheduleNoise({ bus: ambientGain, filterType: 'bandpass', freq: 1400, freqEnd: 2900, Q: 2.8, gain: 0.04 * att, duration: 0.68 });
  }

  function playFireworkBurst(opts = null) {
    if (directorSilent) return;
    const isRemote = Boolean(opts && typeof opts === 'object' && opts.isRemote);
    const dist = opts && typeof opts === 'object' && Number.isFinite(Number(opts.distanceM)) ? Math.max(0, Number(opts.distanceM)) : 0;
    if (isRemote && dist > 95) return;
    const nowMs = Date.now();
    const minGap = isRemote ? 260 : 60;
    if (nowMs - personalFwLastBurstMs < minGap) return;
    if (activeFwVoices >= 8) return;
    personalFwLastBurstMs = nowMs;

    const att = isRemote ? Math.max(0.24, Math.min(0.85, 36 / (dist + 30))) : 1.0;
    if (playRegisteredSample('fireworkBurst', ambientGain, 0.85 * att)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(1.1);
    trackFwVoice(0.95);
    // 厚重高空礼花爆破 + 细碎闪烁噼啪余响
    scheduleTone({ bus: ambientGain, type: 'sine', f0: 135, f1: 38, gain: 0.14 * att, attack: 0.004, duration: 0.34 });
    scheduleNoise({ bus: ambientGain, filterType: 'lowpass', freq: 620, freqEnd: 140, Q: 0.9, gain: 0.13 * att, duration: 0.42 });
    const crackleCount = isRemote ? 2 : 4;
    for (let i = 0; i < crackleCount; i++) {
      scheduleNoise({
        bus: ambientGain,
        filterType: 'bandpass',
        freq: 2600 + i * 480,
        Q: 2.2,
        gain: 0.032 * att,
        delay: 0.14 + i * 0.11,
        duration: 0.065,
      });
    }
  }

  function playMissionSuccess() {
    if (directorSilent) return;
    if (playRegisteredSample('missionSuccess', uiGain, 0.78)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.68);
    // 明快上行和弦结算音（C5 - E5 - G5 - C6）
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 523.25, gain: 0.06, delay: 0.0, duration: 0.16 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 659.25, gain: 0.06, delay: 0.09, duration: 0.18 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 783.99, gain: 0.065, delay: 0.18, duration: 0.22 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1046.5, gain: 0.07, delay: 0.28, duration: 0.34 });
  }

  function playCoinChime() {
    if (directorSilent) return;
    if (playRegisteredSample('coinChime', uiGain, 0.68)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.28);
    // 清脆叮当入账音
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1318.5, gain: 0.055, delay: 0.0, attack: 0.003, duration: 0.09 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1760.0, gain: 0.058, delay: 0.065, attack: 0.003, duration: 0.18 });
  }

  // ---------- 4D. 综艺闯关与山道竞速高冲击力音效 ----------
  function playSplash(intensity = 1.0) {
    if (directorSilent) return;
    if (playRegisteredSample('splash', uiGain, 0.9)) return;
    if (!canPlayOneShot()) return;
    const sc = Math.max(0.6, Math.min(2.0, Number(intensity) || 1.0));
    trackOneShot(0.78);
    // 扑通入水重低音深潜冲击 + 多层宽频白浪炸裂
    scheduleTone({ bus: uiGain, type: 'sine', f0: 210, f1: 42, gain: Math.min(0.32, 0.22 * sc), attack: 0.004, duration: 0.30 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 980, freqEnd: 320, Q: 0.75, gain: Math.min(0.28, 0.19 * sc), attack: 0.012, duration: 0.56 });
    scheduleNoise({ bus: uiGain, filterType: 'highpass', freq: 2200, Q: 0.7, gain: Math.min(0.14, 0.095 * sc), delay: 0.05, duration: 0.44 });
  }

  function playCrowdCheer() {
    if (directorSilent) return;
    if (playRegisteredSample('crowdCheer', uiGain, 0.82)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(1.45);
    // 演播厅看台人浪欢呼渐强（低中高频群声共振 + 密集错落掌声簇 + 欢呼哨音）
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 560, freqEnd: 980, Q: 1.5, gain: 0.058, attack: 0.14, duration: 1.18 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1080, freqEnd: 1680, Q: 1.7, gain: 0.072, delay: 0.04, attack: 0.12, duration: 1.15 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 2250, freqEnd: 2950, Q: 1.4, gain: 0.042, delay: 0.10, attack: 0.14, duration: 0.98 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 520, f1: 780, gain: 0.022, delay: 0.14, attack: 0.08, duration: 0.42 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 680, f1: 980, gain: 0.018, delay: 0.28, attack: 0.08, duration: 0.36 });
    for (let i = 0; i < 10; i++) {
      scheduleNoise({
        bus: uiGain,
        filterType: 'bandpass',
        freq: 1350 + Math.random() * 750,
        Q: 1.7,
        gain: 0.036 + (i < 5 ? 0.01 : 0),
        delay: 0.04 + i * 0.105 + Math.random() * 0.035,
        duration: 0.048,
      });
    }
  }

  function playFinishBell() {
    if (directorSilent) return;
    if (playRegisteredSample('finishBell', uiGain, 0.95)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(2.0);
    // 宏大青铜巨钟共振重击 + 荣耀胜利铜管和弦齐鸣
    scheduleTone({ bus: uiGain, type: 'sine', f0: 196.0, f1: 194.5, gain: 0.16, attack: 0.003, duration: 1.85 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 3400, freqEnd: 1800, Q: 2.0, gain: 0.12, attack: 0.002, duration: 0.06 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 392.0, gain: 0.13, attack: 0.003, duration: 1.75 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 783.99, gain: 0.16, attack: 0.002, duration: 1.55 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 1174.66, gain: 0.08, attack: 0.002, duration: 0.85 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1567.98, gain: 0.11, attack: 0.002, duration: 1.15 });
    // 荣耀铜管大三和弦号角齐奏
    scheduleTone({ bus: uiGain, type: 'sawtooth', f0: 523.25, gain: 0.075, delay: 0.14, duration: 0.48, filterFreq: 2100 });
    scheduleTone({ bus: uiGain, type: 'sawtooth', f0: 659.25, gain: 0.075, delay: 0.24, duration: 0.50, filterFreq: 2200 });
    scheduleTone({ bus: uiGain, type: 'sawtooth', f0: 783.99, gain: 0.085, delay: 0.34, duration: 0.56, filterFreq: 2400 });
    scheduleTone({ bus: uiGain, type: 'sawtooth', f0: 1046.5, gain: 0.10, delay: 0.44, duration: 0.85, filterFreq: 2800 });
  }

  function playTrampolineBoing() {
    if (directorSilent) return;
    if (playRegisteredSample('trampolineBoing', uiGain, 0.9)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.60);
    // 巨型冲天弹簧弹射炮：厚重弹网低音 + 金属螺旋上扬颤音 "BOOOOING!"
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 580, freqEnd: 1800, Q: 1.4, gain: 0.11, duration: 0.12 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 98, f1: 480, gain: 0.20, attack: 0.005, duration: 0.44 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 210, f1: 860, gain: 0.10, delay: 0.015, attack: 0.008, duration: 0.42, filterFreq: 2400 });
    try {
      const t0 = ctx.currentTime;
      const tEnd = t0 + 0.50;
      const carrier = ctx.createOscillator();
      carrier.type = 'triangle';
      carrier.frequency.setValueAtTime(195, t0);
      carrier.frequency.exponentialRampToValueAtTime(640, t0 + 0.26);
      carrier.frequency.exponentialRampToValueAtTime(510, tEnd);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(26, t0);
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.setValueAtTime(42, t0);
      lfoDepth.gain.exponentialRampToValueAtTime(5, tEnd);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.11, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, tEnd);

      lfo.connect(lfoDepth).connect(carrier.frequency);
      carrier.connect(g).connect(uiGain);
      lfo.start(t0);
      carrier.start(t0);
      lfo.stop(tEnd + 0.02);
      carrier.stop(tEnd + 0.02);
    } catch (err) {
      /* fallback tones above already played */
    }
  }

  const BOUNCE_PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
  function playInflatableBounce(comboStep = 0) {
    if (directorSilent) return;
    if (playRegisteredSample('inflatableBounce', uiGain, 0.85)) return;
    if (!canPlayOneShot()) return;
    const step = Math.max(0, Math.min(BOUNCE_PENTATONIC.length - 1, Math.floor(Number(comboStep) || 0)));
    const noteHz = BOUNCE_PENTATONIC[step];
    trackOneShot(0.38);
    // Q弹橡胶下压重低音 + 五声音阶递增清脆弹射音 (Do-Re-Mi-Sol-La-Do!)
    scheduleTone({ bus: uiGain, type: 'sine', f0: 165, f1: 68, gain: 0.16, attack: 0.004, duration: 0.085 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: noteHz * 0.5, f1: noteHz, gain: 0.14, delay: 0.035, attack: 0.006, duration: 0.24 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: noteHz, f1: noteHz * 1.15, gain: 0.075, delay: 0.045, attack: 0.006, duration: 0.22, filterFreq: 2600 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 560, freqEnd: 1120, Q: 1.2, gain: 0.065, duration: 0.095 });
  }

  function playBoxingWhooshHit() {
    if (directorSilent) return;
    if (playRegisteredSample('boxingWhooshHit', uiGain, 0.92)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.42);
    // 弹簧重拳 KO：超重低音 "POW!" + 气压破风 + 漫画喜剧弹簧回弹
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 2400, freqEnd: 850, Q: 1.8, gain: 0.12, attack: 0.003, duration: 0.15 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 260, f1: 38, gain: 0.28, delay: 0.02, attack: 0.002, duration: 0.26 });
    scheduleTone({ bus: uiGain, type: 'sawtooth', f0: 520, f1: 115, gain: 0.12, delay: 0.025, attack: 0.003, duration: 0.16, filterFreq: 1650 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 190, f1: 540, gain: 0.07, delay: 0.10, attack: 0.008, duration: 0.22 });
  }

  function playNearMissWhoosh() {
    if (directorSilent) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.32);
    // 极限擦肩闪避：动漫电光破风 + 双高音奖励火花
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 900, freqEnd: 3400, Q: 1.4, gain: 0.10, attack: 0.005, duration: 0.14 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 987.77, f1: 1318.51, gain: 0.095, delay: 0.03, attack: 0.004, duration: 0.14 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 1567.98, gain: 0.075, delay: 0.08, attack: 0.004, duration: 0.18 });
  }

  function playWaterCannonJet() {
    if (directorSilent) return;
    if (playRegisteredSample('waterCannonJet', uiGain, 0.78)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.55);
    // 高压水炮：增压白噪喷射束 + 水雾嘶鸣 + 水柱拍击
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1450, freqEnd: 3200, Q: 1.1, gain: 0.105, attack: 0.015, duration: 0.42 });
    scheduleNoise({ bus: uiGain, filterType: 'highpass', freq: 3100, Q: 0.8, gain: 0.052, delay: 0.02, attack: 0.02, duration: 0.38 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 280, f1: 520, gain: 0.032, attack: 0.018, duration: 0.28, filterFreq: 1100 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 920, freqEnd: 380, Q: 0.9, gain: 0.068, delay: 0.12, duration: 0.34 });
  }

  function playAirDiveWhoosh() {
    if (directorSilent) return;
    if (playRegisteredSample('airDiveWhoosh', uiGain, 0.74)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.32);
    // 空中扑跃：干脆破风气流 + 前冲动能提音
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 360, freqEnd: 1750, Q: 1.0, gain: 0.088, attack: 0.008, duration: 0.19 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1500, freqEnd: 460, Q: 0.95, gain: 0.054, delay: 0.07, duration: 0.21 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 230, f1: 460, gain: 0.042, attack: 0.008, duration: 0.15, filterFreq: 1300 });
  }

  function playWipeoutSlideWhistle() {
    if (directorSilent) return;
    if (playRegisteredSample('wipeoutSlideWhistle', uiGain, 0.82)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.64);
    // 综艺经典落水前滑音哨 "咻——呜↓"
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1320, f1: 1560, gain: 0.068, attack: 0.01, duration: 0.075 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1560, f1: 295, gain: 0.078, delay: 0.065, attack: 0.008, duration: 0.50 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 3120, f1: 590, gain: 0.016, delay: 0.065, attack: 0.008, duration: 0.44, filterFreq: 3400 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 2100, freqEnd: 620, Q: 4.8, gain: 0.018, delay: 0.05, duration: 0.46 });
  }

  function playCheckpointChime() {
    if (directorSilent) return;
    if (playRegisteredSample('checkpointChime', uiGain, 0.78)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.58);
    // CP1 / CP2 能量存档点三连亮音
    const notes = [
      { f: 659.25, delay: 0.0, dur: 0.18 },
      { f: 830.61, delay: 0.085, dur: 0.20 },
      { f: 987.77, delay: 0.17, dur: 0.34 },
    ];
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      scheduleTone({ bus: uiGain, type: 'sine', f0: n.f, gain: 0.068, delay: n.delay, attack: 0.005, duration: n.dur });
      scheduleTone({ bus: uiGain, type: 'triangle', f0: n.f * 2, gain: 0.022, delay: n.delay, attack: 0.005, duration: n.dur * 0.72 });
    }
    scheduleTone({ bus: uiGain, type: 'sine', f0: 1318.51, gain: 0.044, delay: 0.22, attack: 0.008, duration: 0.32 });
  }

  function playStumbleThud() {
    if (directorSilent) return;
    if (playRegisteredSample('stumbleThud', uiGain, 0.78)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.24);
    // 受击踉跄软包钝响
    scheduleTone({ bus: uiGain, type: 'sine', f0: 138, f1: 42, gain: 0.135, attack: 0.003, duration: 0.16 });
    scheduleNoise({ bus: uiGain, filterType: 'lowpass', freq: 520, freqEnd: 170, Q: 1.0, gain: 0.095, duration: 0.11 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 250, f1: 155, gain: 0.045, delay: 0.025, attack: 0.005, duration: 0.12 });
  }

  function playCountdownBeep(go = false) {
    if (directorSilent) return;
    if (playRegisteredSample(go ? 'countdownGo' : 'countdownBeep', uiGain, 0.78)) return;
    if (!canPlayOneShot()) return;
    if (go) {
      trackOneShot(0.48);
      // GO! 明亮号角双音
      scheduleTone({ bus: uiGain, type: 'triangle', f0: 880, gain: 0.082, attack: 0.005, duration: 0.38, filterFreq: 2400 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 1318.51, gain: 0.075, delay: 0.02, attack: 0.006, duration: 0.42 });
    } else {
      trackOneShot(0.18);
      // 3-2-1 干脆短促嘀声
      scheduleTone({ bus: uiGain, type: 'sine', f0: 660, gain: 0.072, attack: 0.004, duration: 0.13 });
    }
  }

  // ---------- 5. 白昼远鸟鸣 & 夜间极轻偶发草丛虫鸣 ----------
  function playSoftNightChirp() {
    if (!canPlayOneShot()) return;
    trackOneShot(0.24);
    const base = 2900 + Math.random() * 450;
    const g = 0.0042 + Math.random() * 0.0012; // 严格 <= 0.0055，温柔自然绝不刺耳
    scheduleTone({ bus: ambientGain, type: 'sine', f0: base, f1: base * 1.04, gain: g, delay: 0, attack: 0.012, duration: 0.062, filterFreq: 3400, filterType: 'bandpass' });
    scheduleTone({ bus: ambientGain, type: 'sine', f0: base * 0.98, f1: base * 1.02, gain: g * 0.85, delay: 0.088, attack: 0.012, duration: 0.068, filterFreq: 3400, filterType: 'bandpass' });
  }

  // 地面琴键共用现有音量、降噪和总限幅器，连续走过相邻键时保留前一音的尾声。
  const plazaNotes=[261.6256,293.6648,329.6276,391.9954,440,523.2511,587.3295,659.2551];
  let street = null;
  let nearGuitar = false;

  function updateStreetSound(listener, car, busker, hour) {
    if (!ctx || ctx.state !== 'running') return;
    const outside = listener && !indoorMuffled && !prefs.muted && !directorSilent && !loadingLocked
      && prefs.master > .001 && prefs.ambient > .001;
    if (!street) {
      if (!outside) return;
      street = createStreetAmbience({
        ctx, ambient: ambientGain, bgm: bgmGain, noise: scheduleNoise, tone: scheduleTone, canPlay: canPlayOneShot, track: trackOneShot,
        duckRadio(on) {
          nearGuitar = on;
          syncRadioPlayback({ immediate: false });
        },
      });
    }
    const music = outside && busker && prefs.bgm > .001 && prefs.radioStation !== 'nature'
      && boomboxTimer === null && !vinylPlaying && !monorailMusicPlaying && !fireworkMusicPlaying
      && rainIntensity <= .15 && !['off', 'rush', 'rush_finale'].includes(getBgmMood());
    street.update(outside ? listener : null, car, music ? busker : null,
      music ? Math.min(1, prefs.ambient / .58) : 0, rainIntensity, hour);
  }

  function playPlazaKey(index,volume=1) {
    const f=plazaNotes[index];
    if(!f||!canPlayOneShot()||!ambientGain||prefs.ambient<=.001)return;
    const gain=Math.min(.088,Math.max(.001,volume*.079));
    trackOneShot(.94);
    scheduleTone({bus:ambientGain,type:'sine',f0:f,gain,duration:.97,attack:.008});
    scheduleTone({bus:ambientGain,type:'sine',f0:2.004*f,gain:gain*.42,duration:.58,attack:.002});
    scheduleTone({bus:ambientGain,type:'triangle',f0:3.013*f,gain:gain*.13,duration:.19,attack:.005});
  }

  function playDistantBird() {
    if (!canPlayOneShot()) return;
    trackOneShot(0.38);
    const base = 2100 + Math.random() * 900;
    const g = 0.016 + Math.random() * 0.01;
    scheduleTone({ bus: ambientGain, type: 'sine', f0: base, f1: base * 1.28, gain: g, attack: 0.012, duration: 0.095 });
    if (Math.random() < 0.65) {
      scheduleTone({ bus: ambientGain, type: 'sine', f0: base * 1.24, f1: base * 0.94, gain: g * 0.85, delay: 0.13, attack: 0.01, duration: 0.11 });
    }
  }

  // ---------- 6. 每帧连续驱动（20Hz 节流 + 变化阈值 + 静默 >0.5s 自动暂停断连） ----------
  function update(dt, state = {}) {
    if (!ctx || ctx.state !== 'running') return;
    if (!continuousReady) initContinuousNodes();
    if (!continuousReady) return;

    const rawStep = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.016, 0), 0.08);
    const mode = state.mode || 'foot';
    updateAccumDt += rawStep;
    if (hasUpdatedOnce && mode === lastUpdateMode && updateAccumDt < UPDATE_THROTTLE_SEC) {
      return;
    }
    const step = Math.min(updateAccumDt, 0.12);
    updateAccumDt = 0;
    lastUpdateMode = mode;
    hasUpdatedOnce = true;

    const now = ctx.currentTime;
    const lerpK = 1 - Math.exp(-9 * step);
    const globallySilent = Boolean(prefs.muted || directorSilent || prefs.master <= 0.001);

    const speed = Math.max(0, Number(state.speed) || 0);
    const throttle = Boolean(state.throttle);
    const boost = Boolean(state.boost);
    const braking = Boolean(state.braking);
    const drifting = Boolean(state.drifting);
    const lateralG = Math.max(0, Number(state.lateralG) || 0);
    const carEngineRunning = Boolean(state.carEngineRunning);
    const carDistance = Number.isFinite(state.carDistance) ? state.carDistance : Infinity;
    const onBridge = Boolean(state.onBridge || state.surface === 'bridge');

    // A. 四轮内燃机 / 两轮摩托引擎声（5 挡换挡 + 差异化音色 + 8m 停车怠速自然衰减）
    const motoSound = mode === 'ride' ? state.motoEngineSound || null : null;
    let targetAeGain = 0;
    let targetRpm = 0.14;
    if (!globallySilent && ((mode === 'drive' && !state.electricCar) || motoSound)) {
      const kmh = speed * 3.6;
      const gearBounds = motoSound === 'sport' || motoSound === 'cyber'
        ? [0, 34, 62, 92, 120, 152]
        : motoSound === 'retro'
          ? [0, 20, 38, 56, 72, 88]
          : [0, 26, 48, 70, 92, 125];
      let gear = 1;
      for (let g = 1; g <= 5; g++) {
        if (kmh >= gearBounds[g - 1]) gear = g;
      }
      if (gear > smoothGear && throttle) shiftDip = 0.22;
      smoothGear = gear;
      shiftDip = Math.max(0, shiftDip - step * 1.1);

      const gLo = gearBounds[gear - 1];
      const gHi = gearBounds[gear];
      const gearFrac = Math.max(0, Math.min(1, (kmh - gLo) / Math.max(8, gHi - gLo)));
      targetRpm = Math.max(0.14, Math.min(1.0, 0.24 + gearFrac * 0.66 + (throttle ? 0.09 : 0) + (boost ? 0.08 : 0) - shiftDip));
      const motoGainScale = motoSound === 'retro' ? 0.68 : motoSound === 'cyber' ? 0.62 : motoSound ? 0.85 : 1.0;
      targetAeGain = (0.068 + targetRpm * 0.068 + (throttle ? 0.022 : 0)) * motoGainScale;
    } else if (!globallySilent && !state.electricCar && carEngineRunning && carDistance < 8.5) {
      const atten = computeDistanceAttenuation(carDistance, 1.5, 8.5);
      targetRpm = 0.13;
      targetAeGain = 0.052 * atten;
    }
    smoothRpm += (targetRpm - smoothRpm) * lerpK;
    smoothAe86Gain += (targetAeGain - smoothAe86Gain) * lerpK;
    if (smoothAe86Gain < SILENT_GAIN_EPS && targetAeGain <= SILENT_GAIN_EPS) smoothAe86Gain = 0;

    if (targetAeGain > SILENT_GAIN_EPS || smoothAe86Gain > SILENT_GAIN_EPS) {
      silentTimers.ae86 = 0;
      const chain = ensureAe86Chain();
      if (chain) {
        let baseFreq = state.dieselTruck ? 31 + smoothRpm * 63 : 46 + smoothRpm * 138;
        let osc2Mul = 1.503;
        let filterBase = 190 + smoothRpm * 760;
        if (motoSound === 'retro') {
          baseFreq = 56 + smoothRpm * 140;
          osc2Mul = 2.005;
          filterBase = 240 + smoothRpm * 640;
        } else if (motoSound === 'street') {
          baseFreq = 70 + smoothRpm * 205;
          osc2Mul = 1.998;
          filterBase = 280 + smoothRpm * 980;
        } else if (motoSound === 'cruiser') {
          baseFreq = 33 + smoothRpm * 76;
          osc2Mul = 1.495;
          filterBase = 155 + smoothRpm * 460;
        } else if (motoSound === 'sport') {
          baseFreq = 82 + smoothRpm * 240;
          osc2Mul = 2.003;
          filterBase = 320 + smoothRpm * 1180;
        } else if (motoSound === 'cyber') {
          baseFreq = 46 + smoothRpm * 118;
          osc2Mul = 1.505;
          filterBase = 240 + smoothRpm * 820;
        }
        setParamIfChanged(chain, 'f1', chain.osc1.frequency, baseFreq, now, 0.04, 0.4);
        setParamIfChanged(chain, 'f2', chain.osc2.frequency, baseFreq * osc2Mul, now, 0.04, 0.6);
        setParamIfChanged(chain, 'fs', chain.oscSub.frequency, baseFreq * 0.5, now, 0.04, 0.25);
        setParamIfChanged(
          chain,
          'ff',
          chain.filter.frequency,
          filterBase + (throttle && (mode === 'drive' || motoSound) ? 160 : 0),
          now,
          0.05,
          4.0
        );
        setParamIfChanged(chain, 'g', chain.gain.gain, smoothAe86Gain, now, 0.05, 0.001);
      }
    } else if (ae86) {
      setParamIfChanged(ae86, 'g', ae86.gain.gain, 0, now, 0.04, 0.0005);
      silentTimers.ae86 += step;
      if (silentTimers.ae86 > SILENT_SUSPEND_SEC) {
        stopAe86Chain();
        silentTimers.ae86 = 0;
      }
    }

    // B. 电动车无刷电机 / 机械增压高频啸叫 / 赛博重机磁驱蜂鸣
    const electricDrive = mode === 'drive' && state.electricCar;
    const electricRide = mode === 'ride' && (!motoSound || motoSound === 'cyber' || motoSound === 'sport');
    const motorActive = !globallySilent && (electricRide || electricDrive);
    const normMax = electricDrive ? 22.22 : motoSound ? 38.0 : 13.5;
    const ebNorm = motorActive ? Math.min(1, speed / normMax) : 0;
    const whineScale = motoSound === 'sport' ? 0.55 : motoSound === 'cyber' ? 0.95 : 1.0;
    const targetEbGain =
      motorActive && speed > 0.25 ? (0.018 + ebNorm * 0.036 + (throttle ? 0.012 : 0)) * whineScale : 0;
    smoothEbikeGain += (targetEbGain - smoothEbikeGain) * lerpK;
    if (smoothEbikeGain < SILENT_GAIN_EPS && targetEbGain <= SILENT_GAIN_EPS) smoothEbikeGain = 0;

    if (targetEbGain > SILENT_GAIN_EPS || smoothEbikeGain > SILENT_GAIN_EPS) {
      silentTimers.ebike = 0;
      const chain = ensureEbikeChain();
      if (chain) {
        const ebFreq = electricDrive
          ? 145 + ebNorm * 460
          : motoSound === 'sport'
            ? 380 + ebNorm * 860
            : motoSound === 'cyber'
              ? 240 + ebNorm * 620
              : 210 + ebNorm * 520;
        setParamIfChanged(chain, 'f1', chain.osc1.frequency, ebFreq, now, 0.045, 1.2);
        setParamIfChanged(chain, 'f2', chain.osc2.frequency, ebFreq * 2.01, now, 0.045, 2.4);
        setParamIfChanged(chain, 'ff', chain.filter.frequency, 320 + ebNorm * 780, now, 0.05, 5.0);
        setParamIfChanged(chain, 'g', chain.gain.gain, smoothEbikeGain, now, 0.05, 0.0008);
      }
    } else if (ebike) {
      setParamIfChanged(ebike, 'g', ebike.gain.gain, 0, now, 0.04, 0.0005);
      silentTimers.ebike += step;
      if (silentTimers.ebike > SILENT_SUSPEND_SEC) {
        stopEbikeChain();
        silentTimers.ebike = 0;
      }
    }

    // C. 过弯/漂移/急刹轮胎轻啸
    let targetSqueal = 0;
    if (!globallySilent && mode === 'drive' && speed > 5.0) {
      if (drifting) targetSqueal = Math.min(0.052, 0.026 + (speed / 28) * 0.026);
      else if (lateralG > 5.8) targetSqueal = Math.min(0.038, ((lateralG - 5.8) / 5.5) * 0.038);
      else if (braking && speed > 9.5) targetSqueal = Math.min(0.032, ((speed - 9.5) / 14) * 0.032);
    }
    smoothSquealGain += (targetSqueal - smoothSquealGain) * lerpK;
    if (smoothSquealGain < SILENT_GAIN_EPS && targetSqueal <= SILENT_GAIN_EPS) smoothSquealGain = 0;

    if (targetSqueal > SILENT_GAIN_EPS || smoothSquealGain > SILENT_GAIN_EPS) {
      silentTimers.squeal = 0;
      const chain = ensureTireSquealChain();
      if (chain) {
        setParamIfChanged(chain, 'ff', chain.filter.frequency, 1060 + Math.min(340, speed * 11), now, 0.06, 8.0);
        setParamIfChanged(chain, 'g', chain.gain.gain, smoothSquealGain, now, 0.06, 0.0008);
      }
    } else if (tireSqueal) {
      setParamIfChanged(tireSqueal, 'g', tireSqueal.gain.gain, 0, now, 0.05, 0.0005);
      silentTimers.squeal += step;
      if (silentTimers.squeal > SILENT_SUSPEND_SEC) {
        stopTireSquealChain();
        silentTimers.squeal = 0;
      }
    }

    // D. 高速行车风噪
    const targetWind = !globallySilent && speed > 9.0 ? Math.min(0.075, ((speed - 9.0) / 22.0) * 0.075) : 0;
    smoothWindGain += (targetWind - smoothWindGain) * lerpK;
    if (smoothWindGain < SILENT_GAIN_EPS && targetWind <= SILENT_GAIN_EPS) smoothWindGain = 0;

    if (targetWind > SILENT_GAIN_EPS || smoothWindGain > SILENT_GAIN_EPS) {
      silentTimers.wind = 0;
      const chain = ensureWindRushChain();
      if (chain) {
        setParamIfChanged(chain, 'ff', chain.filter.frequency, 220 + Math.min(360, speed * 13), now, 0.08, 6.0);
        setParamIfChanged(chain, 'g', chain.gain.gain, smoothWindGain, now, 0.08, 0.0008);
      }
    } else if (windRush) {
      setParamIfChanged(windRush, 'g', windRush.gain.gain, 0, now, 0.06, 0.0005);
      silentTimers.wind += step;
      if (silentTimers.wind > SILENT_SUSPEND_SEC) {
        stopWindRushChain();
        silentTimers.wind = 0;
      }
    }

    // E. 柳州空间环境音：距柳江水域/喷泉/桥面水声 + 昼夜微风/鸟鸣/虫鸣
    envSampleTimer -= step;
    if (envSampleTimer <= 0) {
      envSampleTimer = 0.25;
      const px = state.pos?.x ?? 0;
      const pz = state.pos?.z ?? 0;
      let waterMix = onBridge ? 0.62 : 0;
      if (mapCtx && typeof mapCtx.distanceToRiverShore === 'function') {
        const dShore = mapCtx.distanceToRiverShore(px, pz, 115);
        if (Number.isFinite(dShore) && dShore < 115) {
          waterMix = Math.max(waterMix, Math.pow(1 - dShore / 115, 1.5));
        }
      }
      const dFountain = Math.hypot(px - fountainPos[0], pz - fountainPos[1]);
      if (dFountain < 220) {
        waterMix = Math.max(waterMix, Math.pow(1 - dFountain / 220, 1.35) * 0.92);
      }
      cachedWaterMix = waterMix;
    }

    const ambientSilent = globallySilent || prefs.ambient <= 0.001;
    const targetRiver = ambientSilent ? 0 : (0.0015 + cachedWaterMix * 0.055);
    smoothRiverGain += (targetRiver - smoothRiverGain) * (1 - Math.exp(-3 * step));
    if (smoothRiverGain < SILENT_GAIN_EPS && targetRiver <= SILENT_GAIN_EPS) smoothRiverGain = 0;

    if (targetRiver > SILENT_GAIN_EPS || smoothRiverGain > SILENT_GAIN_EPS) {
      silentTimers.river = 0;
      const chain = ensureRiverWaterChain();
      if (chain) {
        setParamIfChanged(chain, 'g', chain.gain.gain, smoothRiverGain, now, 0.12, 0.0006);
      }
    } else if (riverWater) {
      setParamIfChanged(riverWater, 'g', riverWater.gain.gain, 0, now, 0.08, 0.0005);
      silentTimers.river += step;
      if (silentTimers.river > SILENT_SUSPEND_SEC) {
        stopRiverWaterChain();
        silentTimers.river = 0;
      }
    }

    const targetBreeze = ambientSilent ? 0 :
      (timeOfDay === 'night' ? 0.008 : timeOfDay === 'sunset' ? 0.022 : 0.020) + snowWind * .050;
    const targetBreezeFreq = (timeOfDay === 'night' ? 200 : 300) + snowWind * 245;
    smoothBreezeGain += (targetBreeze - smoothBreezeGain) * (1 - Math.exp(-2 * step));
    if (smoothBreezeGain < SILENT_GAIN_EPS && targetBreeze <= SILENT_GAIN_EPS) smoothBreezeGain = 0;

    if (targetBreeze > SILENT_GAIN_EPS || smoothBreezeGain > SILENT_GAIN_EPS) {
      silentTimers.breeze = 0;
      const chain = ensureBreezeBedChain();
      if (chain) {
        setParamIfChanged(chain, 'ff', chain.filter.frequency, targetBreezeFreq, now, 0.25, 5.0);
        setParamIfChanged(chain, 'g', chain.gain.gain, smoothBreezeGain, now, 0.18, 0.0006);
      }
    } else if (breezeBed) {
      setParamIfChanged(breezeBed, 'g', breezeBed.gain.gain, 0, now, 0.10, 0.0005);
      silentTimers.breeze += step;
      if (silentTimers.breeze > SILENT_SUSPEND_SEC) {
        stopBreezeBedChain();
        silentTimers.breeze = 0;
      }
    }

    const isGrass = state.surface === 'grass';
    if (!ambientSilent && timeOfDay === 'night' && rainIntensity < 0.25 && speed < 6 && (isGrass || cachedWaterMix < 0.35)) {
      nightChirpTimer -= step;
      if (nightChirpTimer <= 0) {
        nightChirpTimer = 12 + Math.random() * 12;
        playSoftNightChirp();
      }
    }

    // F. 动态天气雨声底床 + 阵雨偶发远雷（无雨时自动断连 0 DSP 开销）
    const targetRain = !ambientSilent && rainIntensity > 0.01 ? 0.018 + rainIntensity * 0.088 : 0;
    smoothRainGain += (targetRain - smoothRainGain) * (1 - Math.exp(-2.8 * step));
    const isShelteredNow = Boolean(shelteredMuffle || indoorMuffled);
    const effRain = smoothRainGain < 0.0008 ? 0 : smoothRainGain * (isShelteredNow ? 0.68 : 1.0);
    if (targetRain > SILENT_GAIN_EPS || effRain > SILENT_GAIN_EPS) {
      silentTimers.rain = 0;
      const chain = ensureRainBedChain();
      if (chain) {
        const bpFreq = isShelteredNow ? 640 + rainIntensity * 240 : 1050 + rainIntensity * 550;
        const lpFreq = isShelteredNow ? 880 + rainIntensity * 220 : 2600 + rainIntensity * 1400;
        setParamIfChanged(chain, 'bp', chain.bp.frequency, bpFreq, now, 0.28, 12.0);
        setParamIfChanged(chain, 'lp', chain.lp.frequency, lpFreq, now, 0.28, 18.0);
        setParamIfChanged(chain, 'g', chain.gain.gain, effRain, now, 0.20, 0.0008);
      }
    } else if (rainBed) {
      setParamIfChanged(rainBed, 'g', rainBed.gain.gain, 0, now, 0.12, 0.0005);
      silentTimers.rain += step;
      if (silentTimers.rain > SILENT_SUSPEND_SEC) {
        stopRainBedChain();
        silentTimers.rain = 0;
      }
    }

    if (weatherId === 'heavy_rain' && rainIntensity > 0.65 && !directorSilent) {
      thunderTimer -= step;
      if (thunderTimer <= 0) {
        thunderTimer = 18 + Math.random() * 14;
        playThunder(0.75 + Math.random() * 0.25, 0.05);
      }
    }

    if (!ambientSilent && timeOfDay !== 'night' && rainIntensity < 0.25 && speed < 9) {
      birdTimer -= step;
      if (birdTimer <= 0) {
        birdTimer = (timeOfDay === 'day' ? 7 : 13) + Math.random() * 8;
        playDistantBird();
      }
    }
  }

  let shelteredMuffle = false;

  function setSheltered(on) {
    shelteredMuffle = Boolean(on);
    return shelteredMuffle;
  }

  /**
   * 远方滚雷（纯 WebAudio 合成，0 外部音频，支持与闪电脉冲 delaySec 声光延迟同步）
   * - 2 级低通滤波粉红/棕噪轰鸣（180Hz -> 75Hz，3.2s 有机自然回响衰减）+ 轻脆雷裂 + 低频余震
   */
  function playThunder(intensity = 0.8, delaySec = 1.6) {
    if (directorSilent || prefs.muted) return false;
    if (!ctx || ctx.state !== 'running' || !noiseBuffer || !ambientGain) return false;
    const lvl = clamp01(Number.isFinite(Number(intensity)) ? Number(intensity) : 0.8);
    const delay = Math.max(0, Math.min(6.0, Number.isFinite(Number(delaySec)) ? Number(delaySec) : 1.6));
    const t0 = ctx.currentTime + delay;
    // 重置自动雷声计时器，避免声光同步后重复触发
    thunderTimer = Math.max(thunderTimer, 14 + Math.random() * 10);

    try {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;

      // 2 级串联低通滤波（180Hz -> 75Hz），塑造厚重而柔和的远空滚雷
      const lp1 = ctx.createBiquadFilter();
      lp1.type = 'lowpass';
      lp1.frequency.setValueAtTime(185 + lvl * 35, t0);
      lp1.frequency.exponentialRampToValueAtTime(75, t0 + 3.1);
      lp1.Q.setValueAtTime(0.85, t0);

      const lp2 = ctx.createBiquadFilter();
      lp2.type = 'lowpass';
      lp2.frequency.setValueAtTime(160 + lvl * 25, t0);
      lp2.frequency.exponentialRampToValueAtTime(68, t0 + 3.2);
      lp2.Q.setValueAtTime(0.7, t0);

      const g = ctx.createGain();
      const peak = (0.14 + lvl * 0.12) * (shelteredMuffle || indoorMuffled ? 0.72 : 1.0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.18);
      g.gain.linearRampToValueAtTime(peak * 0.58, t0 + 0.72);
      g.gain.linearRampToValueAtTime(peak * 0.76, t0 + 1.15);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.25);

      src.connect(lp1).connect(lp2).connect(g).connect(ambientGain);
      src.onended = () => {
        try { src.disconnect(); } catch {}
        try { lp1.disconnect(); } catch {}
        try { lp2.disconnect(); } catch {}
        try { g.disconnect(); } catch {}
      };
      src.start(t0, Math.random() * 2.5);
      src.stop(t0 + 3.32);

      // 远空柔和雷裂轻响 + 50Hz 低频滚雷底振
      scheduleNoise({
        bus: ambientGain,
        filterType: 'bandpass',
        freq: 420,
        freqEnd: 140,
        Q: 1.2,
        gain: (0.042 + lvl * 0.032) * (shelteredMuffle || indoorMuffled ? 0.55 : 1.0),
        delay,
        attack: 0.025,
        duration: 0.58,
      });
      scheduleTone({
        bus: ambientGain,
        type: 'sine',
        f0: 52 + Math.random() * 10,
        f1: 28,
        gain: 0.055 * lvl,
        delay: delay + 0.08,
        attack: 0.16,
        duration: 2.3,
      });
      return true;
    } catch {
      return false;
    }
  }

  // ---------- 4C. 街头广场舞音箱节拍 & 1802 室黑胶 Lo-Fi 爵士电钢（纯 WebAudio 零外部资源） ----------
  let boomboxTimer = null;
  let boomboxStopTimer = null;
  let boomboxStep = 0;

  function stopBoomboxGroove() {
    if (boomboxTimer !== null) {
      clearInterval(boomboxTimer);
      boomboxTimer = null;
    }
    if (boomboxStopTimer !== null) {
      clearTimeout(boomboxStopTimer);
      boomboxStopTimer = null;
    }
  }

  function playBoomboxGroove(durationSec = 18) {
    stopBoomboxGroove();
    if (directorSilent || prefs.muted) return false;
    unlock();
    const durMs = Math.max(2000, Math.min(45000, Math.round((Number(durationSec) || 18) * 1000)));
    boomboxStep = 0;

    // 116 BPM City-Pop / Funk 街头律动（8 步循环）
    const bassSeq = [174.61, 174.61, 207.65, 233.08, 155.56, 155.56, 196.0, 233.08]; // F3-Ab3-Bb3 / Eb3-G3-Bb3
    const chordSeq = [
      [349.23, 415.3, 523.25], // Fm
      [311.13, 392.0, 466.16], // Eb
      [293.66, 349.23, 466.16], // Bb/D
      [261.63, 311.13, 392.0], // Cm
    ];

    const triggerStep = () => {
      if (directorSilent || prefs.muted || !ctx || ctx.state !== 'running') return;
      const step = boomboxStep % 8;
      const bar = Math.floor(boomboxStep / 8) % chordSeq.length;
      boomboxStep++;

      // 低音底鼓（1、5 拍）
      if (step === 0 || step === 4) {
        scheduleTone({ bus: ambientGain, type: 'sine', f0: 128, f1: 44, gain: 0.11, attack: 0.004, duration: 0.16 });
      }
      // 清脆拍手（3、7 拍）
      if (step === 2 || step === 6) {
        scheduleNoise({ bus: ambientGain, filterType: 'bandpass', freq: 1650, Q: 1.5, gain: 0.062, duration: 0.075 });
      }
      // 细碎踩镲
      scheduleNoise({ bus: ambientGain, filterType: 'highpass', freq: 6200, Q: 0.9, gain: step % 2 === 0 ? 0.018 : 0.011, duration: 0.028 });
      // Funk 合成低音律动
      if (step !== 3) {
        scheduleTone({
          bus: ambientGain,
          type: 'triangle',
          f0: bassSeq[step],
          gain: 0.055,
          attack: 0.006,
          duration: 0.18,
          filterFreq: 760,
        });
      }
      // City-Pop 电钢和弦切分点缀
      if (step === 0 || step === 3 || step === 6) {
        const chord = chordSeq[bar];
        for (let i = 0; i < chord.length; i++) {
          scheduleTone({
            bus: ambientGain,
            type: 'sine',
            f0: chord[i],
            gain: 0.022,
            attack: 0.012,
            duration: 0.24,
          });
        }
      }
    };

    triggerStep();
    boomboxTimer = setInterval(triggerStep, 258);
    boomboxStopTimer = setTimeout(stopBoomboxGroove, durMs);
    return true;
  }

  // 1802 室黑胶 Lo-Fi 爵士电钢循环（74 BPM）
  let vinylTimer = null;
  let vinylPlaying = false;
  let vinylStep = 0;

  function stopVinylLounge() {
    vinylPlaying = false;
    if (vinylTimer !== null) {
      clearInterval(vinylTimer);
      vinylTimer = null;
    }
    applyBusGains(false);
    return false;
  }

  function startVinylLounge() {
    stopVinylLounge();
    if (directorSilent) return false;
    unlock();
    vinylPlaying = true;
    applyBusGains(false);
    vinylStep = 0;

    // 温柔柳江夜色 Lo-Fi 爵士进行：Cmaj9 -> Am9 -> Fmaj7 -> G13
    const chords = [
      [261.63, 329.63, 392.0, 493.88, 587.33],
      [220.0, 261.63, 329.63, 392.0, 493.88],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 329.63, 349.23],
    ];
    const bassRoots = [130.81, 110.0, 87.31, 98.0];

    const triggerLoungeStep = () => {
      if (!vinylPlaying || directorSilent || prefs.muted || !ctx || ctx.state !== 'running') return;
      const beat = vinylStep % 4;
      const bar = Math.floor(vinylStep / 4) % chords.length;
      vinylStep++;

      if (beat === 0) {
        // 温暖电钢琶音和弦 + 低音铺底
        scheduleTone({
          bus: ambientGain,
          type: 'sine',
          f0: bassRoots[bar],
          gain: 0.042,
          attack: 0.04,
          duration: 1.45,
        });
        const notes = chords[bar];
        for (let i = 0; i < notes.length; i++) {
          scheduleTone({
            bus: ambientGain,
            type: i % 2 === 0 ? 'sine' : 'triangle',
            f0: notes[i],
            gain: 0.017,
            delay: i * 0.045,
            attack: 0.035,
            duration: 1.35,
            filterFreq: 1450,
          });
        }
      } else if (beat === 2) {
        // 轻柔沙锤/胶片刷鼓
        scheduleNoise({ bus: ambientGain, filterType: 'bandpass', freq: 2400, Q: 1.6, gain: 0.016, duration: 0.065 });
      }
      // 极轻黑胶底噪爆点
      if (Math.random() < 0.45) {
        scheduleNoise({ bus: ambientGain, filterType: 'highpass', freq: 4800, Q: 1.2, gain: 0.006, delay: Math.random() * 0.35, duration: 0.016 });
      }
    };

    triggerLoungeStep();
    vinylTimer = setInterval(triggerLoungeStep, 810);
    return true;
  }

  function toggleVinylLounge() {
    if (vinylPlaying) return stopVinylLounge();
    return startVinylLounge();
  }

  function isVinylPlaying() {
    return vinylPlaying;
  }

  // ---------- 4C-2. 龙城云轨报站钟声、轨道律动与「千与千寻」治愈电钢循环 ----------
  function playMonorailChime(kind = 'station') {
    if (directorSilent) return;
    if (playRegisteredSample(`monorail_${kind}`, uiGain, 0.72)) return;
    if (!canPlayOneShot()) return;
    if (kind === 'door') {
      trackOneShot(0.55);
      // 柔和双音开关门提示（G5 -> E5）
      scheduleTone({ bus: uiGain, type: 'sine', f0: 783.99, gain: 0.052, delay: 0.0, attack: 0.008, duration: 0.22 });
      scheduleTone({ bus: uiGain, type: 'triangle', f0: 1567.98, gain: 0.015, delay: 0.0, attack: 0.008, duration: 0.16 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 659.25, gain: 0.056, delay: 0.16, attack: 0.008, duration: 0.34 });
      return;
    }
    if (kind === 'elevator') {
      trackOneShot(0.48);
      // 观光玻璃电梯清脆“叮咚”
      scheduleTone({ bus: uiGain, type: 'sine', f0: 880.0, gain: 0.055, delay: 0.0, attack: 0.006, duration: 0.18 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 1174.66, gain: 0.058, delay: 0.11, attack: 0.006, duration: 0.32 });
      return;
    }
    trackOneShot(0.95);
    // 经典云轨柔和四音报站钟声（E5 - G#5 - B5 - E6）
    const notes = [659.25, 830.61, 987.77, 1318.51];
    for (let i = 0; i < notes.length; i++) {
      scheduleTone({
        bus: uiGain,
        type: 'sine',
        f0: notes[i],
        gain: i === 3 ? 0.062 : 0.048,
        delay: i * 0.125,
        attack: 0.01,
        duration: i === 3 ? 0.52 : 0.26,
      });
      scheduleTone({
        bus: uiGain,
        type: 'triangle',
        f0: notes[i] * 2,
        gain: 0.012,
        delay: i * 0.125,
        attack: 0.008,
        duration: 0.18,
      });
    }
  }

  function updateMonorailAmbience(riding = false, speed = 0, isRaining = false) {
    if (!ctx || ctx.state !== 'running') return;
    if (!continuousReady) initContinuousNodes();
    if (!continuousReady) return;
    const now = ctx.currentTime;
    const rawDt = monorailLastUpdateTime > 0 ? now - monorailLastUpdateTime : 0.016;
    monorailLastUpdateTime = now;
    monorailAccumDt += Math.min(Math.max(rawDt, 0), 0.1);
    if (!riding && !monorailBed && smoothMonorailGain <= SILENT_GAIN_EPS) {
      monorailAccumDt = 0;
      monorailJointPhase = 0;
      return;
    }
    if (monorailAccumDt < UPDATE_THROTTLE_SEC) return;
    const step = Math.min(monorailAccumDt, 0.12);
    monorailAccumDt = 0;

    const spd = Math.max(0, Number(speed) || 0);
    const spdNorm = Math.min(1, spd / 24);
    const targetGain = riding && !prefs.muted && !directorSilent ? (0.012 + spdNorm * 0.048 + (isRaining ? 0.012 : 0)) : 0;
    smoothMonorailGain += (targetGain - smoothMonorailGain) * (1 - Math.exp(-5.5 * step));
    const effGain = smoothMonorailGain < 0.0006 ? 0 : smoothMonorailGain;

    if (targetGain > SILENT_GAIN_EPS || effGain > SILENT_GAIN_EPS) {
      silentTimers.monorail = 0;
      const chain = ensureMonorailBedChain();
      if (chain) {
        setParamIfChanged(chain, 'ff', chain.filter.frequency, 125 + spdNorm * 235 + (isRaining ? 70 : 0), now, 0.1, 4.0);
        setParamIfChanged(chain, 'g', chain.gain.gain, effGain, now, 0.1, 0.0006);
        setParamIfChanged(chain, 'hf', chain.humOsc.frequency, 64 + spdNorm * 58, now, 0.12, 1.0);
        setParamIfChanged(chain, 'hg', chain.humGain.gain, riding ? effGain * 0.34 : 0, now, 0.12, 0.0005);
      }
    } else if (monorailBed) {
      setParamIfChanged(monorailBed, 'g', monorailBed.gain.gain, 0, now, 0.08, 0.0005);
      setParamIfChanged(monorailBed, 'hg', monorailBed.humGain.gain, 0, now, 0.08, 0.0005);
      silentTimers.monorail += step;
      if (silentTimers.monorail > SILENT_SUSPEND_SEC) {
        stopMonorailBedChain();
        silentTimers.monorail = 0;
      }
    }

    // 柔和轨道梁缝双连轻拍（跨座式梁段 36m 节奏：ka-chunk ... ka-chunk）
    if (riding && spd > 2.2 && !prefs.muted && !directorSilent) {
      const prevBeam = Math.floor(monorailJointPhase);
      monorailJointPhase += (spd * step) / 36.0;
      if (Math.floor(monorailJointPhase) > prevBeam && canPlayOneShot()) {
        trackOneShot(0.26);
        const jGain = 0.016 + spdNorm * 0.022;
        scheduleTone({ bus: ambientGain, type: 'sine', f0: 96, f1: 48, gain: jGain, delay: 0.0, attack: 0.005, duration: 0.08 });
        scheduleNoise({ bus: ambientGain, filterType: 'lowpass', freq: 290, Q: 1.0, gain: jGain * 0.7, delay: 0.0, duration: 0.065 });
        const dtBogie = Math.max(0.08, Math.min(0.24, 3.2 / Math.max(4, spd)));
        scheduleTone({ bus: ambientGain, type: 'sine', f0: 88, f1: 44, gain: jGain * 0.82, delay: dtBogie, attack: 0.005, duration: 0.08 });
      }
    } else if (!riding) {
      monorailJointPhase = 0;
    }
  }

  // ---------- 4C-3. 马鞍山云端风景、跨江缆车、云顶茶寮与 19:30 亮灯仪式音效 ----------
  function updateCablewayAmbience(active = false, speed = 0, altitude = 60) {
    if (!ctx || ctx.state !== 'running') return;
    if (!continuousReady) initContinuousNodes();
    if (!continuousReady) return;
    const now = ctx.currentTime;
    const rawDt = cablewayLastUpdateTime > 0 ? now - cablewayLastUpdateTime : 0.016;
    cablewayLastUpdateTime = now;
    cablewayAccumDt += Math.min(Math.max(rawDt, 0), 0.1);
    if (!active && !cablewayBed && smoothCablewayGain <= SILENT_GAIN_EPS) {
      cablewayAccumDt = 0;
      return;
    }
    if (cablewayAccumDt < UPDATE_THROTTLE_SEC) return;
    const step = Math.min(cablewayAccumDt, 0.12);
    cablewayAccumDt = 0;

    const altNorm = clamp01((Number(altitude) || 0) / 180);
    const spdNorm = clamp01((Number(speed) || 0) / 16);
    const targetGain = active && !prefs.muted && !directorSilent ? 0.016 + altNorm * 0.022 + spdNorm * 0.014 : 0;
    smoothCablewayGain += (targetGain - smoothCablewayGain) * (1 - Math.exp(-4.2 * step));
    const effGain = smoothCablewayGain < 0.0005 ? 0 : smoothCablewayGain;

    if (targetGain > SILENT_GAIN_EPS || effGain > SILENT_GAIN_EPS) {
      silentTimers.cableway = 0;
      const chain = ensureCablewayBedChain();
      if (chain) {
        setParamIfChanged(chain, 'ff', chain.filter.frequency, 260 + altNorm * 220 + spdNorm * 95, now, 0.16, 6.0);
        setParamIfChanged(chain, 'g', chain.gain.gain, effGain, now, 0.14, 0.0006);
        setParamIfChanged(chain, 'hf', chain.humOsc.frequency, 98 + spdNorm * 28, now, 0.18, 1.0);
        setParamIfChanged(chain, 'hg', chain.humGain.gain, active ? effGain * 0.24 : 0, now, 0.16, 0.0005);
      }
    } else if (cablewayBed) {
      setParamIfChanged(cablewayBed, 'g', cablewayBed.gain.gain, 0, now, 0.10, 0.0005);
      setParamIfChanged(cablewayBed, 'hg', cablewayBed.humGain.gain, 0, now, 0.10, 0.0005);
      silentTimers.cableway += step;
      if (silentTimers.cableway > SILENT_SUSPEND_SEC) {
        stopCablewayBedChain();
        silentTimers.cableway = 0;
      }
    }
  }

  function playCablewayChime(kind = 'board') {
    if (directorSilent) return;
    if (playRegisteredSample(`cableway_${kind}`, uiGain, 0.72)) return;
    if (!canPlayOneShot()) return;
    if (kind === 'arrive') {
      trackOneShot(0.68);
      // 缆车进站清脆双音风铃（A5 -> D6）
      scheduleTone({ bus: uiGain, type: 'sine', f0: 880.0, gain: 0.052, delay: 0.0, attack: 0.008, duration: 0.26 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 1174.66, gain: 0.06, delay: 0.13, attack: 0.01, duration: 0.44 });
      scheduleTone({ bus: uiGain, type: 'triangle', f0: 2349.32, gain: 0.014, delay: 0.13, attack: 0.008, duration: 0.26, filterFreq: 3800 });
      return;
    }
    if (kind === 'elevator') {
      trackOneShot(0.72);
      // 透明绝壁观光电梯轻盈升空铃音（E5 -> B5）
      scheduleTone({ bus: uiGain, type: 'sine', f0: 659.25, gain: 0.05, delay: 0.0, attack: 0.008, duration: 0.24 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 987.77, gain: 0.058, delay: 0.14, attack: 0.01, duration: 0.46 });
      scheduleNoise({ bus: ambientGain, filterType: 'bandpass', freq: 420, freqEnd: 780, Q: 1.2, gain: 0.018, delay: 0.08, duration: 0.45 });
      return;
    }
    trackOneShot(0.82);
    // 缆车启程风铃三连音（D5 - F#5 - A5）
    const notes = [587.33, 739.99, 880.0];
    for (let i = 0; i < notes.length; i++) {
      scheduleTone({
        bus: uiGain,
        type: 'sine',
        f0: notes[i],
        gain: i === 2 ? 0.058 : 0.044,
        delay: i * 0.115,
        attack: 0.009,
        duration: i === 2 ? 0.48 : 0.24,
      });
      scheduleTone({
        bus: uiGain,
        type: 'triangle',
        f0: notes[i] * 2,
        gain: 0.012,
        delay: i * 0.115,
        attack: 0.008,
        duration: 0.2,
        filterFreq: 3600,
      });
    }
  }

  function playTeaClink() {
    if (directorSilent) return;
    if (playRegisteredSample('teaClink', uiGain, 0.78)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.62);
    // 云顶茶寮：温润陶瓷杯/手打柠檬冰杯轻碰声 + 柔和茶汤轻涌
    scheduleTone({ bus: uiGain, type: 'sine', f0: 2180, f1: 2110, gain: 0.042, delay: 0.0, attack: 0.002, duration: 0.14 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: 3290, f1: 3180, gain: 0.02, delay: 0.0, attack: 0.002, duration: 0.09, filterFreq: 4800 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 2480, f1: 2420, gain: 0.036, delay: 0.095, attack: 0.002, duration: 0.18 });
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1850, freqEnd: 1120, Q: 1.6, gain: 0.028, delay: 0.04, attack: 0.015, duration: 0.28 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 659.25, gain: 0.032, delay: 0.22, attack: 0.012, duration: 0.3 });
  }

  function playScenicChime(kind = 'sit') {
    if (directorSilent) return;
    if (playRegisteredSample(`scenic_${kind}`, uiGain, 0.65)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.45);
    if (kind === 'telescope') {
      // 铜制望远镜对焦微调轻响
      scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1450, freqEnd: 2200, Q: 2.6, gain: 0.022, delay: 0.0, duration: 0.08 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 523.25, gain: 0.036, delay: 0.02, attack: 0.008, duration: 0.22 });
      return;
    }
    if (kind === 'photo') {
      // 心形机位明信片快门柔音
      scheduleTone({ bus: uiGain, type: 'sine', f0: 783.99, gain: 0.04, delay: 0.0, attack: 0.006, duration: 0.16 });
      scheduleTone({ bus: uiGain, type: 'sine', f0: 1046.5, gain: 0.046, delay: 0.08, attack: 0.008, duration: 0.28 });
      return;
    }
    // 坐下赏景：轻盈治愈双音
    scheduleTone({ bus: uiGain, type: 'sine', f0: 523.25, gain: 0.034, delay: 0.0, attack: 0.012, duration: 0.22 });
    scheduleTone({ bus: uiGain, type: 'sine', f0: 659.25, gain: 0.038, delay: 0.09, attack: 0.012, duration: 0.3 });
  }

  function playLightingCountdownTick(step = 3) {
    if (directorSilent) return;
    if (playRegisteredSample(`lighting_tick_${step}`, uiGain, 0.78)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(0.75);
    // 19:30 蓝调亮灯倒计时：空灵钢片琴柔音（3 -> G5, 2 -> A5, 1 -> B5）
    const freqMap = { 3: 783.99, 2: 880.0, 1: 987.77 };
    const f = freqMap[step] || 783.99;
    scheduleTone({ bus: uiGain, type: 'sine', f0: f, gain: 0.056, delay: 0.0, attack: 0.01, duration: 0.52 });
    scheduleTone({ bus: uiGain, type: 'triangle', f0: f * 2, gain: 0.016, delay: 0.0, attack: 0.008, duration: 0.3, filterFreq: 4200 });
    scheduleTone({ bus: ambientGain, type: 'sine', f0: f * 0.5, gain: 0.024, delay: 0.02, attack: 0.04, duration: 0.62 });
  }

  function playLightingWaveSwell(wave = 1) {
    if (directorSilent) return;
    if (playRegisteredSample(`lighting_wave_${wave}`, uiGain, 0.85)) return;
    if (!canPlayOneShot()) return;
    const w = Math.max(1, Math.min(3, Math.round(Number(wave) || 1)));
    trackOneShot(w === 3 ? 2.8 : 2.1);

    // 温暖电钢/弦乐和弦渐强 + 清澈暮色风铃，对应 3 波段点亮百里柳江！
    const chords = {
      // Wave 1: 九桥与沿江金链点亮（Fmaj7）
      1: {
        pad: [174.61, 261.63, 329.63, 440.0],
        chimes: [659.25, 880.0, 1046.5],
        dur: 1.9,
        padGain: 0.032,
      },
      // Wave 2: 滨江星海与喷泉水岸泛光（G6/9）
      2: {
        pad: [196.0, 293.66, 392.0, 493.88],
        chimes: [783.99, 987.77, 1318.51],
        dur: 2.0,
        padGain: 0.036,
      },
      // Wave 3: 地王 303m 与全城媒体天际线璀璨齐亮（Cmaj9）
      3: {
        pad: [130.81, 196.0, 261.63, 329.63, 392.0, 493.88],
        chimes: [523.25, 659.25, 783.99, 1046.5, 1318.51],
        dur: 2.6,
        padGain: 0.04,
      },
    };
    const cfg = chords[w];
    for (let i = 0; i < cfg.pad.length; i++) {
      scheduleTone({
        bus: ambientGain,
        type: i < 2 ? 'sine' : 'triangle',
        f0: cfg.pad[i],
        gain: cfg.padGain,
        delay: i * 0.045,
        attack: 0.36,
        duration: cfg.dur,
        filterFreq: 1650,
      });
    }
    for (let i = 0; i < cfg.chimes.length; i++) {
      const last = i === cfg.chimes.length - 1;
      scheduleTone({
        bus: uiGain,
        type: 'sine',
        f0: cfg.chimes[i],
        gain: last ? 0.056 : 0.042,
        delay: 0.08 + i * 0.13,
        attack: 0.01,
        duration: last ? 1.15 : 0.62,
      });
      scheduleTone({
        bus: uiGain,
        type: 'triangle',
        f0: cfg.chimes[i] * 2,
        gain: 0.011,
        delay: 0.08 + i * 0.13,
        attack: 0.008,
        duration: 0.34,
        filterFreq: 4200,
      });
    }
  }

  let monorailMusicTimer = null;
  let monorailMusicPlaying = false;
  let fireworkMusicPlaying = false;
  let fireworkMusicLastStep = -1;
  let fireworkLastLaunchMs = 0;
  let fireworkLastBurstMs = 0;
  let fireworkLastWaterfallMs = 0;
  let activeFwVoices = 0;

  function tryResumeSuspendedContext() {
    // 严禁在未经用户手势解锁前或每帧 60Hz 狂刷 ctx.resume()（避免数万个悬空 Promise 拖垮音频线程）
    if (!ctx || ctx.state !== 'suspended' || !unlocked || resumeInFlight) return;
    const nowMs = Date.now();
    if (nowMs - lastResumeAttemptMs < 4000) return;
    lastResumeAttemptMs = nowMs;
    resumeInFlight = true;
    try {
      const p = ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(
          () => { resumeInFlight = false; },
          () => { resumeInFlight = false; }
        );
      } else {
        resumeInFlight = false;
      }
    } catch {
      resumeInFlight = false;
    }
  }

  function canPlayFireworkVoice() {
    if (directorSilent || prefs.muted) return false;
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      tryResumeSuspendedContext();
    }
    if (ctx.state !== 'running' || !fireworkGain) return false;
    return activeFwVoices < 8;
  }

  function trackFwVoice(sec) {
    activeFwVoices++;
    setTimeout(() => {
      activeFwVoices = Math.max(0, activeFwVoices - 1);
    }, Math.max(40, Math.ceil(sec * 1000)));
  }

  function playGrandFireworkLaunch(distanceM = 180, intensity = 1.0) {
    if (!canPlayFireworkVoice()) return;
    const nowMs = Date.now();
    // 严格冷却防堆叠：升空声只做清脆克制的低音炮推，不刺耳抢戏
    if (nowMs - fireworkLastLaunchMs < 380) return;
    fireworkLastLaunchMs = nowMs;

    const d = Math.max(20, Number(distanceM) || 180);
    const att = Math.max(0.28, Math.min(0.72, 500 / (d + 460))) * Math.max(0.65, Math.min(1.2, Number(intensity) || 1.0));
    trackFwVoice(0.45);
    scheduleTone({ bus: fireworkGain, type: 'sine', f0: 118, f1: 38, gain: 0.22 * att, attack: 0.006, duration: 0.19 });
    scheduleNoise({ bus: fireworkGain, filterType: 'bandpass', freq: 920, freqEnd: 1850, Q: 2.6, gain: 0.065 * att, delay: 0.03, duration: 0.36 });
  }

  function playGrandFireworkBurst(distanceM = 180, style = 'chrysanthemum') {
    if (!canPlayFireworkVoice()) return;
    const nowMs = Date.now();
    if (style === 'waterfall') {
      if (nowMs - fireworkLastWaterfallMs < 1700) return;
      fireworkLastWaterfallMs = nowMs;
    } else if (style !== 'countdown' && style !== 'word') {
      // 防混浊冷却（>=260ms）：让每一发大爆都清脆有层次，不糊成一团白噪音
      if (nowMs - fireworkLastBurstMs < 260) return;
      fireworkLastBurstMs = nowMs;
    }

    const d = Math.max(20, Number(distanceM) || 180);
    const att = Math.max(0.36, Math.min(0.78, 560 / (d + 440)));
    const lpCutoff = Math.max(1200, Math.min(4400, 4400 - d * 1.6));

    if (style === 'waterfall') {
      trackFwVoice(0.9);
      scheduleNoise({ bus: fireworkGain, filterType: 'bandpass', freq: 2400, freqEnd: 1600, Q: 1.1, gain: 0.055 * att, duration: 0.85 });
      return;
    }

    if (style === 'countdown') {
      trackFwVoice(0.7);
      scheduleTone({ bus: fireworkGain, type: 'sine', f0: 132, f1: 44, gain: 0.34 * att, attack: 0.004, duration: 0.26 });
      scheduleTone({ bus: fireworkGain, type: 'sine', f0: 880, gain: 0.14 * att, delay: 0.01, attack: 0.006, duration: 0.42 });
      return;
    }

    if (style === 'word') {
      trackFwVoice(1.2);
      scheduleTone({ bus: fireworkGain, type: 'sine', f0: 96, f1: 28, gain: 0.42 * att, attack: 0.004, duration: 0.38 });
      scheduleNoise({ bus: fireworkGain, filterType: 'lowpass', freq: lpCutoff, freqEnd: 220, Q: 0.75, gain: 0.26 * att, duration: 0.55 });
      const chord = [587.33, 739.99, 880.0, 1174.66];
      for (let i = 0; i < chord.length; i++) {
        scheduleTone({
          bus: fireworkGain,
          type: 'sine',
          f0: chord[i],
          gain: 0.075 * att,
          delay: 0.04 + i * 0.06,
          attack: 0.012,
          duration: 0.72,
        });
      }
      return;
    }

    if (style === 'willow' || style === 'finale') {
      trackFwVoice(1.45);
      // 清爽通透的巨炮重低音 + 轻柔远江回响 + 精致细腻星雨沙沙声
      scheduleNoise({ bus: fireworkGain, filterType: 'bandpass', freq: 1800, Q: 0.8, gain: 0.32 * att, attack: 0.003, duration: 0.036 });
      scheduleTone({ bus: fireworkGain, type: 'sine', f0: 90, f1: 26, gain: 0.48 * att, attack: 0.004, duration: 0.42 });
      scheduleNoise({ bus: fireworkGain, filterType: 'lowpass', freq: lpCutoff, freqEnd: 170, Q: 0.7, gain: 0.30 * att, duration: 0.72 });
      scheduleNoise({ bus: fireworkGain, filterType: 'lowpass', freq: 380, freqEnd: 110, Q: 0.65, gain: 0.16 * att, delay: 0.12, attack: 0.06, duration: 1.15 });
      for (let i = 0; i < 6; i++) {
        scheduleNoise({
          bus: fireworkGain,
          filterType: 'bandpass',
          freq: 2800 + Math.random() * 2400,
          Q: 2.8,
          gain: 0.055 * att,
          delay: 0.22 + i * 0.12 + Math.random() * 0.05,
          attack: 0.002,
          duration: 0.04,
        });
      }
      return;
    }

    // 默认 chrysanthemum：清脆有弹性的礼花爆鸣 + 干净收尾（绝不糊耳）
    trackFwVoice(1.2);
    scheduleNoise({ bus: fireworkGain, filterType: 'bandpass', freq: 2000, Q: 0.85, gain: 0.28 * att, attack: 0.003, duration: 0.032 });
    scheduleTone({ bus: fireworkGain, type: 'sine', f0: 98, f1: 28, gain: 0.42 * att, attack: 0.004, duration: 0.34 });
    scheduleNoise({ bus: fireworkGain, filterType: 'lowpass', freq: lpCutoff, freqEnd: 200, Q: 0.75, gain: 0.26 * att, duration: 0.56 });
    scheduleNoise({ bus: fireworkGain, filterType: 'lowpass', freq: 360, freqEnd: 120, Q: 0.6, gain: 0.14 * att, delay: 0.11, attack: 0.05, duration: 0.95 });
  }

  function stopFireworkShowMusic() {
    if (!fireworkMusicPlaying) return;
    fireworkMusicPlaying = false;
    fireworkMusicLastStep = -1;
    applyBusGains();
  }

  function updateFireworkShowMusic(active = false, elapsedSec = 0, mood = 'festive', bpm = 120) {
    const shouldPlay = Boolean(active && mood && mood !== 'off' && !loadingLocked && !directorSilent && !prefs.muted);
    if (!shouldPlay) {
      if (fireworkMusicPlaying) stopFireworkShowMusic();
      return;
    }
    if (!fireworkMusicPlaying) {
      fireworkMusicPlaying = true;
      fireworkMusicLastStep = -1;
      applyBusGains();
    }
    if (!ctx || !fireworkGain) return;
    if (ctx.state === 'suspended') {
      tryResumeSuspendedContext();
    }
    if (ctx.state !== 'running') return;

    // 电影级舒缓弦乐长音铺底（每 2 秒一个乐拍，彻底取消抢戏电子鼓点，与礼花炮声完美融合零打架！）
    const safeBpm = Math.max(70, Math.min(160, Number(bpm) || 120));
    const beatSec = 60.0 / safeBpm;
    const stepIdx = Math.floor(Math.max(0, Number(elapsedSec) || 0) / (beatSec * 2));
    if (stepIdx === fireworkMusicLastStep) return;
    fireworkMusicLastStep = stepIdx;

    const vol = Math.max(0.24, Math.min(0.45, prefs.bgm > 0.01 ? prefs.bgm * 1.15 : 0.28));
    const bar = Math.floor(stepIdx / 4) % 4;
    const s = stepIdx % 4;

    // 温暖辽阔的 D 大调电影弦乐和声进行（Dmaj7 -> Aadd9 -> Bm7 -> Gmaj7）
    const bassRoots = [146.83, 110.0, 123.47, 98.0];
    const chords = [
      [293.66, 369.99, 440.0, 554.37],
      [220.0, 329.63, 440.0, 493.88],
      [246.94, 293.66, 369.99, 440.0],
      [196.0, 293.66, 369.99, 493.88],
    ];
    const chimes = [587.33, 739.99, 880.0, 1174.66, 1318.51];
    const chord = chords[bar];
    const root = bassRoots[bar];
    const barDur = beatSec * 8.2;

    if (s === 0) {
      // 仅在每小节开头缓缓铺入一片丝滑低通暖弦乐 + 柔和低音大提琴（绝不与烟花节奏冲突）
      const padMul = mood === 'epic' ? 1.15 : mood === 'ambient' ? 0.72 : 0.92;
      scheduleTone({ bus: fireworkGain, type: 'sine', f0: root * 0.5, gain: 0.095 * vol * padMul, attack: 0.45, duration: barDur });
      for (let i = 0; i < chord.length; i++) {
        scheduleTone({
          bus: fireworkGain,
          type: 'sine',
          f0: chord[i],
          gain: 0.042 * vol * padMul,
          attack: 0.55,
          duration: barDur,
        });
      }
    }

    // 仅在柔美乐拍点缀一颗晶莹轻盈的竖琴/风铃高音（不抢低频、不吵闹）
    if (mood !== 'ambient' && (s === 0 || s === 2)) {
      const note = chimes[(bar * 2 + s) % chimes.length];
      scheduleTone({
        bus: fireworkGain,
        type: 'sine',
        f0: note,
        gain: (mood === 'emotional' || mood === 'epic' ? 0.055 : 0.042) * vol,
        attack: 0.02,
        duration: beatSec * 3.2,
      });
    }
  }
  let monorailMusicStep = 0;

  function stopMonorailMusic() {
    monorailMusicPlaying = false;
    if (monorailMusicTimer !== null) {
      clearInterval(monorailMusicTimer);
      monorailMusicTimer = null;
    }
    applyBusGains(false);
    return false;
  }

  function startMonorailMusic() {
    stopMonorailMusic();
    stopFireworkShowMusic();
    if (directorSilent) return false;
    unlock();
    monorailMusicPlaying = true;
    applyBusGains(false);
    monorailMusicStep = 0;

    // 治愈水上列车电钢慢板（66 BPM，半拍步长 454ms）：Em9 -> Cmaj7 -> Gmaj9 -> D6/9 -> Am9 -> Em7 -> Fmaj7 -> B7sus4
    const chords = [
      [329.63, 392.0, 493.88, 659.25], // Em9
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [293.66, 392.0, 493.88, 587.33], // Gmaj9
      [293.66, 369.99, 440.0, 587.33], // D6/9
      [220.0, 329.63, 392.0, 493.88],  // Am9
      [246.94, 329.63, 392.0, 493.88], // Em7
      [261.63, 349.23, 440.0, 523.25], // Fmaj7
      [246.94, 329.63, 369.99, 493.88],// B7sus4
    ];
    const bass = [164.81, 130.81, 196.0, 146.83, 110.0, 164.81, 174.61, 123.47];
    const melody = [
      [783.99, 0, 739.99, 659.25, 0, 587.33, 0, 0],
      [659.25, 0, 587.33, 523.25, 0, 493.88, 0, 0],
      [587.33, 0, 659.25, 783.99, 0, 739.99, 0, 0],
      [659.25, 0, 587.33, 0, 493.88, 0, 440.0, 0],
      [523.25, 0, 587.33, 659.25, 0, 587.33, 0, 0],
      [493.88, 0, 587.33, 659.25, 0, 783.99, 0, 0],
      [880.0, 0, 783.99, 659.25, 0, 587.33, 0, 0],
      [659.25, 0, 587.33, 493.88, 0, 0, 0, 0],
    ];

    const triggerStep = () => {
      if (!monorailMusicPlaying || directorSilent || prefs.muted || !ctx || ctx.state !== 'running') return;
      const s = monorailMusicStep % 8;
      const bar = Math.floor(monorailMusicStep / 8) % chords.length;
      monorailMusicStep++;

      if (s === 0) {
        scheduleTone({
          bus: ambientGain,
          type: 'sine',
          f0: bass[bar],
          gain: 0.045,
          attack: 0.045,
          duration: 2.8,
          filterFreq: 420,
        });
        const ch = chords[bar];
        for (let i = 0; i < ch.length; i++) {
          scheduleTone({
            bus: ambientGain,
            type: 'sine',
            f0: ch[i],
            gain: 0.019,
            delay: i * 0.065,
            attack: 0.032,
            duration: 2.35,
            filterFreq: 1650,
          });
        }
      } else if (s === 4) {
        const ch = chords[bar];
        scheduleTone({
          bus: ambientGain,
          type: 'triangle',
          f0: ch[2],
          gain: 0.013,
          attack: 0.025,
          duration: 1.4,
          filterFreq: 1350,
        });
      }
      const melFreq = melody[bar][s];
      if (melFreq > 0) {
        scheduleTone({
          bus: ambientGain,
          type: 'sine',
          f0: melFreq,
          gain: 0.024,
          attack: 0.018,
          duration: 1.15,
          filterFreq: 2400,
        });
        scheduleTone({
          bus: ambientGain,
          type: 'triangle',
          f0: melFreq * 2,
          gain: 0.0055,
          attack: 0.012,
          duration: 0.55,
          filterFreq: 2800,
        });
      }
    };

    triggerStep();
    monorailMusicTimer = setInterval(triggerStep, 454);
    return true;
  }

  function toggleMonorailMusic() {
    if (monorailMusicPlaying) return stopMonorailMusic();
    return startMonorailMusic();
  }

  function isMonorailMusicPlaying() {
    return monorailMusicPlaying;
  }

  // ---------- 4C-3. 校园经典下课电铃 & 校园广播站四音前奏（纯 WebAudio 合成，≤6 节点） ----------
  function playSchoolBell() {
    if (directorSilent) return;
    if (playRegisteredSample('schoolBell', uiGain, 0.85)) return;
    if (!canPlayOneShot() || !ctx || !uiGain) return;
    trackOneShot(1.85);
    // 重构为 6 节点（3 金属泛音振荡器 + 2 泛音加权增益 + 1 共享敲击包络增益），彻底替代原 174 节点风暴
    try {
      const tBase = ctx.currentTime;
      const envGain = ctx.createGain();
      envGain.gain.setValueAtTime(0.0001, tBase);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(1185, tBase);

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(2420, tBase);
      const g2 = ctx.createGain();
      g2.gain.value = 0.59;

      const osc3 = ctx.createOscillator();
      osc3.type = 'sine';
      osc3.frequency.setValueAtTime(3680, tBase);
      const g3 = ctx.createGain();
      g3.gain.value = 0.27;

      osc1.connect(envGain);
      osc2.connect(g2).connect(envGain);
      osc3.connect(g3).connect(envGain);
      envGain.connect(uiGain);

      const bursts = [
        { start: 0.0, count: 14, step: 0.048 },
        { start: 0.92, count: 15, step: 0.048 },
      ];
      let tEnd = tBase + 1.82;
      for (let b = 0; b < bursts.length; b++) {
        const burst = bursts[b];
        for (let i = 0; i < burst.count; i++) {
          const t0 = tBase + burst.start + i * burst.step;
          const isLast = i === burst.count - 1;
          const hitDur = isLast ? 0.19 : 0.044;
          envGain.gain.setValueAtTime(0.0004, t0);
          envGain.gain.linearRampToValueAtTime(0.044, t0 + 0.002);
          envGain.gain.exponentialRampToValueAtTime(0.0002, t0 + hitDur);
          if (t0 + hitDur + 0.03 > tEnd) tEnd = t0 + hitDur + 0.03;
        }
      }

      osc1.onended = () => {
        stopAndDisconnectNodes([osc1, osc2, osc3, g2, g3, envGain]);
      };
      osc1.start(tBase);
      osc2.start(tBase);
      osc3.start(tBase);
      osc1.stop(tEnd);
      osc2.stop(tEnd);
      osc3.stop(tEnd);
    } catch {
      /* ignore */
    }
  }

  function playCampusPaChime() {
    if (directorSilent) return;
    if (playRegisteredSample('campusPaChime', uiGain, 0.82)) return;
    if (!canPlayOneShot()) return;
    trackOneShot(1.65);
    // 校园广播站开麦轻咔哒 + 经典四音前奏“叮-咚-咚-咚”（C5 -> E5 -> G5 -> C6 暖钟余韵）
    scheduleNoise({ bus: uiGain, filterType: 'bandpass', freq: 1850, Q: 2.0, gain: 0.026, delay: 0.0, duration: 0.032 });
    const chime = [
      { f: 523.25, delay: 0.06, dur: 0.42 },
      { f: 659.25, delay: 0.36, dur: 0.42 },
      { f: 783.99, delay: 0.66, dur: 0.42 },
      { f: 1046.5, delay: 0.96, dur: 0.66 },
    ];
    for (let i = 0; i < chime.length; i++) {
      const n = chime[i];
      scheduleTone({ bus: uiGain, type: 'sine', f0: n.f, gain: 0.064, delay: n.delay, attack: 0.01, duration: n.dur });
      scheduleTone({ bus: uiGain, type: 'triangle', f0: n.f * 2, gain: 0.018, delay: n.delay, attack: 0.008, duration: n.dur * 0.65 });
    }
  }

  // 柳江电台。自动台曲目离线生成，手机音量只读时由 WebAudio 桥接。
  const VALID_BGM_MOODS = new Set(['day', 'sunset', 'night', 'rush', 'rush_finale', 'touge', 'off']);
  let bgmMoodOverride = null; // null = 自动跟随 timeOfDay
  const radioAudioPool = new Map();
  let townMix = 1;
  let yachtRadioPlaying = false;
  function setYachtRadioPlaying(on) {
    if (yachtRadioPlaying === on) return;
    yachtRadioPlaying = on;
    syncRadioPlayback();
  }
  let interludeTimer = null;
  let lastSong = '';
  function setClubPresence(gain) {
    // The DJ is low-passed over the water. Make room before the kick becomes
    // prominent. Quantize the change, never schedule an audio.play() per frame.
    const x = clamp01((gain - 0.008) / 0.14);
    const next = 1 - Math.round(x * x * (3 - 2 * x) * 24) / 24;
    if (next === townMix) return;
    townMix = next;
    syncRadioPlayback();
  }
  function musicLevel() {
    return prefs.muted ||
      directorSilent ||
      loadingLocked ||
      prefs.radioStation === 'nature' ||
      ['off', 'rush', 'rush_finale'].includes(getBgmMood()) ||
      fireworkMusicPlaying ||
      vinylPlaying ||
      monorailMusicPlaying
      ? 0
      : Math.min(1.4, prefs.bgm / DEFAULT_PREFS.bgm);
  }
  function radioScale() {
    return townMix * (prefs.radioStation === 'auto' ? 0.65 : 1) * (indoorMuffled ? 0.72 : 1) * (nearGuitar ? 0.17 : 1);
  }
  function clearInterlude() {
    if (interludeTimer !== null) clearTimeout(interludeTimer);
    interludeTimer = null;
  }
  function onSongEnded(key) {
    if (key !== radioActiveTrack || prefs.radioStation !== 'auto') return;
    lastSong = key;
    clearInterlude();
    interludeTimer = setTimeout(
      () => {
        interludeTimer = null;
        syncRadioPlayback();
      },
      60000 + Math.random() * 40000
    );
    syncRadioPlayback();
  }
  const radioGainNodes = new Map(); // trackKey -> { source, gain, pauseTimer }（iOS WebAudio 增益桥接）
  const radioTargetVols = new Map(); // trackKey -> 0..1
  let radioActiveTrack = null;
  let radioFadeTimer = null;
  let radioFadeSteps = 0;
  let audioVolumeReadOnly = null;

  function detectReadOnlyAudioVolume() {
    if (audioVolumeReadOnly !== null) return audioVolumeReadOnly;
    if (typeof Audio === 'undefined') {
      audioVolumeReadOnly = false;
      return false;
    }
    try {
      const probe = new Audio();
      probe.volume = 0.5;
      audioVolumeReadOnly = Math.abs(probe.volume - 0.5) > 0.01;
    } catch {
      audioVolumeReadOnly = true;
    }
    return audioVolumeReadOnly;
  }

  function ensureRadioWebAudioBridge(trackKey, audio) {
    if (!audio || !ctx || !masterGain) return null;
    const existing = radioGainNodes.get(trackKey);
    if (existing) return existing;
    if (typeof ctx.createMediaElementSource !== 'function') return null;
    try {
      const source = ctx.createMediaElementSource(audio);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, ctx.currentTime);
      source.connect(gain).connect(masterGain);
      const entry = { source, gain, pauseTimer: null };
      radioGainNodes.set(trackKey, entry);
      return entry;
    } catch {
      return null;
    }
  }

  function clearRadioPauseTimer(trackKey) {
    const bridge = radioGainNodes.get(trackKey);
    if (bridge && bridge.pauseTimer !== null) {
      clearTimeout(bridge.pauseTimer);
      bridge.pauseTimer = null;
    }
  }

  function computeRadioWebAudioGain() {
    if (loadingLocked || directorSilent || prefs.muted || prefs.bgm <= 0.001) return 0;
    return clamp01(prefs.bgm * radioScale());
  }

  function getBgmMood() {
    return bgmMoodOverride || timeOfDay;
  }

  // ---------- 4F. 《男生女生向前冲》专属夏日综艺高燃电音铜管节拍引擎（128 BPM / 终极关 142 BPM 升调提速！） ----------
  let rushGrooveTimer = null;
  let rushGrooveStep = 0;

  function isRushGrooveDesired() {
    if (loadingLocked || directorSilent || prefs.muted || prefs.bgm <= 0.001) return false;
    if (vinylPlaying || monorailMusicPlaying || fireworkMusicPlaying) return false;
    const mood = getBgmMood();
    return mood === 'rush' || mood === 'rush_finale';
  }

  function stopRushGroove() {
    if (rushGrooveTimer !== null) {
      clearTimeout(rushGrooveTimer);
      rushGrooveTimer = null;
    }
  }

  function tickRushGroove() {
    rushGrooveTimer = null;
    if (!isRushGrooveDesired() || !ctx || !bgmGain || ctx.state !== 'running') return;
    const isFinale = getBgmMood() === 'rush_finale';
    const bpm = isFinale ? 142 : 128;
    const stepSec = 60 / bpm / 4; // 16 分音符步进
    const s = rushGrooveStep % 32;
    const pitchMul = isFinale ? 1.12246 : 1.0; // 终极关整体升大二度 (+2 semitones) 肾上腺素暴涨！

    // 1) 四四拍重低音底鼓 (Kick on 0, 4, 8, 12, 16, 20, 24, 28 + 切分双踩)
    if (s % 4 === 0 || (isFinale && (s === 14 || s === 30))) {
      scheduleTone({ bus: bgmGain, type: 'sine', f0: 138, f1: 44, gain: isFinale ? 0.24 : 0.20, attack: 0.002, duration: 0.14 });
    }
    // 2) 清脆夏日拍手/军鼓 (Snare / Clap on 4, 12, 20, 28)
    if (s % 8 === 4) {
      scheduleNoise({ bus: bgmGain, filterType: 'bandpass', freq: 1850, freqEnd: 1200, Q: 1.1, gain: isFinale ? 0.13 : 0.105, attack: 0.002, duration: 0.095 });
      scheduleTone({ bus: bgmGain, type: 'triangle', f0: 220, f1: 120, gain: 0.07, attack: 0.002, duration: 0.055 });
    }
    // 3) 律动开合踩镲 (Hi-Hat)
    if (s % 2 === 0 || isFinale) {
      const accent = s % 4 === 2;
      scheduleNoise({
        bus: bgmGain,
        filterType: 'highpass',
        freq: accent ? 6800 : 8200,
        Q: 0.8,
        gain: accent ? 0.048 : 0.024,
        attack: 0.002,
        duration: accent ? 0.065 : 0.032,
      });
    }
    // 4) 活力放克八度弹跳贝斯 (C - G - Am - F 夏日狂欢进行)
    const bassPattern = [
      130.81, 0, 261.63, 130.81, 0, 196.0, 261.63, 0,
      196.0, 0, 392.0, 196.0, 0, 246.94, 293.66, 0,
      220.0, 0, 440.0, 220.0, 0, 261.63, 329.63, 0,
      174.61, 0, 349.23, 174.61, 196.0, 0, 246.94, 261.63,
    ];
    const bf = bassPattern[s];
    if (bf > 0) {
      scheduleTone({
        bus: bgmGain,
        type: 'sawtooth',
        f0: bf * pitchMul,
        gain: isFinale ? 0.095 : 0.082,
        attack: 0.004,
        duration: stepSec * 1.35,
        filterFreq: isFinale ? 1150 : 880,
      });
    }
    // 5) 阳光马林巴 / 综艺铜管旋律主线
    const leadPattern = [
      523.25, 0, 659.25, 0, 783.99, 0, 659.25, 523.25,
      587.33, 0, 783.99, 0, 987.77, 0, 783.99, 0,
      880.0, 0, 783.99, 659.25, 523.25, 0, 659.25, 0,
      698.46, 0, 880.0, 0, 783.99, 880.0, 987.77, 1046.5,
    ];
    const lf = leadPattern[s];
    if (lf > 0) {
      scheduleTone({
        bus: bgmGain,
        type: isFinale ? 'sawtooth' : 'triangle',
        f0: lf * pitchMul,
        gain: isFinale ? 0.065 : 0.072,
        attack: 0.005,
        duration: stepSec * 1.65,
        filterFreq: isFinale ? 2800 : 2100,
      });
      // 终极关叠高八度闪亮铜管和声
      if (isFinale && s % 4 === 0) {
        scheduleTone({
          bus: bgmGain,
          type: 'triangle',
          f0: lf * pitchMul * 1.5,
          gain: 0.038,
          attack: 0.006,
          duration: stepSec * 1.5,
        });
      }
    }

    rushGrooveStep = (rushGrooveStep + 1) % 32;
    rushGrooveTimer = setTimeout(tickRushGroove, Math.round(stepSec * 1000));
  }

  function syncRushGroove() {
    if (isRushGrooveDesired()) {
      ensureContext();
      if (ctx && ctx.state === 'suspended') {
        try {
          ctx.resume().catch(() => {});
        } catch {}
      }
      if (rushGrooveTimer === null && ctx && ctx.state === 'running') {
        tickRushGroove();
      }
    } else {
      stopRushGroove();
    }
  }

  function resolveDesiredRadioTrack() {
    if (loadingLocked || directorSilent || prefs.muted || prefs.bgm <= 0.001) return null;
    if (vinylPlaying || monorailMusicPlaying || fireworkMusicPlaying) return null;
    const mood = getBgmMood();
    if (mood === 'off' || mood === 'rush' || mood === 'rush_finale') return null;
    const st = prefs.radioStation || 'auto';
    if (yachtRadioPlaying || townMix === 0 || st === 'nature') return null;
    if (st === 'day' || st === 'chill' || st === 'night') return st;
    if (interludeTimer !== null) return null;
    const first = mood === 'night' ? 'river_night' : mood === 'sunset' ? 'river_chill' : 'river_day';
    if (first !== lastSong) return first;
    return first === 'river_chill' ? 'river_night' : 'river_chill';
  }

  function computeRadioTargetVolume() {
    if (loadingLocked || directorSilent || prefs.muted || prefs.bgm <= 0.001) return 0;
    return clamp01(prefs.master * prefs.bgm * radioScale());
  }

  function getOrCreateRadioAudio(trackKey) {
    if (typeof Audio === 'undefined') return null;
    const rawUrl = RADIO_TRACK_URLS[trackKey];
    if (!rawUrl) return null;
    const url = assetUrl(rawUrl);
    const fallbackUrl = originAssetUrl(rawUrl);
    let audio = radioAudioPool.get(trackKey);
    if (!audio) {
      audio = new Audio();
      audio.crossOrigin = 'anonymous';
      audio.playsInline = true;
      audio.loop = !trackKey.startsWith('river_');
      if (!audio.loop) audio.addEventListener('ended', () => onSongEnded(trackKey));
      audio.preload = 'none';
      if (url !== fallbackUrl) {
        let usedFallback = false;
        audio.addEventListener('error', () => {
          if (usedFallback) return;
          usedFallback = true;
          audio.src = fallbackUrl;
          audio.load();
          if (radioActiveTrack === trackKey && unlocked && radioTargetVols.get(trackKey) > 0.001) {
            audio.play().catch(() => {});
          }
        });
      }
      audio.src = url;
      if (!detectReadOnlyAudioVolume()) {
        try {
          audio.volume = 0;
        } catch {
          audioVolumeReadOnly = true;
        }
      }
      radioAudioPool.set(trackKey, audio);
    }
    if (detectReadOnlyAudioVolume() && ctx && masterGain) {
      ensureRadioWebAudioBridge(trackKey, audio);
    }
    return audio;
  }

  function stopRadioFadeLoop() {
    if (radioFadeTimer !== null) {
      clearTimeout(radioFadeTimer);
      radioFadeTimer = null;
    }
    radioFadeSteps = 0;
  }

  function applyReadOnlyRadioState(immediate = false, fromGesture = false) {
    stopRadioFadeLoop();
    const desired = resolveDesiredRadioTrack();
    const webAudioVol = desired ? computeRadioWebAudioGain() : 0;
    const canStartPlay = Boolean(unlocked || fromGesture);
    const now = ctx ? ctx.currentTime : 0;

    for (const [key, audio] of radioAudioPool.entries()) {
      const target = radioTargetVols.get(key) ?? 0;
      const isWanted = key === desired && target > 0.001 && canStartPlay;
      const bridge = ensureRadioWebAudioBridge(key, audio);
      clearRadioPauseTimer(key);

      if (bridge && ctx && ctx.state === 'running') {
        const tau = immediate ? 0.01 : (isWanted ? 0.16 : 0.09);
        bridge.gain.gain.setTargetAtTime(isWanted ? webAudioVol : 0, now, tau);
        if (!isWanted && !audio.paused) {
          if (immediate) {
            try { audio.pause(); } catch {}
          } else {
            bridge.pauseTimer = setTimeout(() => {
              bridge.pauseTimer = null;
              if ((radioTargetVols.get(key) ?? 0) <= 0.001 && !audio.paused) {
                try { audio.pause(); } catch {}
              }
            }, 260);
          }
        }
      } else {
        // 无 WebAudio 桥接时直接停播非当前曲目，彻底杜绝 iOS 三首 BGM 叠音与死循环
        if (!isWanted && !audio.paused) {
          try { audio.pause(); } catch {}
        }
      }
    }
  }

  function stepRadioFades() {
    radioFadeTimer = null;
    if (detectReadOnlyAudioVolume()) {
      applyReadOnlyRadioState(false);
      return;
    }
    radioFadeSteps += 1;
    const forceFinish = radioFadeSteps >= 120;
    let anyMoving = false;
    let detectedReadOnly = false;

    for (const [key, audio] of radioAudioPool.entries()) {
      const target = radioTargetVols.get(key) ?? 0;
      const cur = Number.isFinite(audio.volume) ? audio.volume : 0;
      const diff = target - cur;
      if (forceFinish || Math.abs(diff) <= 0.006) {
        try {
          const snapped = clamp01(target);
          audio.volume = snapped;
          if (Math.abs(audio.volume - snapped) > 0.02) {
            detectedReadOnly = true;
          }
          if (target <= 0.001 && !audio.paused) {
            audio.pause();
          }
        } catch {
          detectedReadOnly = true;
        }
      } else {
        const step = diff * (diff > 0 ? 0.095 : 0.19);
        const nextVol = clamp01(cur + step);
        try {
          audio.volume = nextVol;
          // 运行期二次探测 iOS/WebView 只读 volume（避免假阳/假阴，永不陷入 31Hz 死循环）
          if (Math.abs(audio.volume - nextVol) > 0.02) {
            detectedReadOnly = true;
          } else {
            anyMoving = true;
          }
        } catch {
          detectedReadOnly = true;
        }
      }
    }

    if (detectedReadOnly) {
      audioVolumeReadOnly = true;
      applyReadOnlyRadioState(true);
      return;
    }

    if (anyMoving) {
      radioFadeTimer = setTimeout(stepRadioFades, 32);
    } else {
      radioFadeSteps = 0;
    }
  }

  function syncRadioPlayback({ immediate = false, fromGesture = false } = {}) {
    const desired = resolveDesiredRadioTrack();
    const targetVol = desired ? computeRadioTargetVolume() : 0;
    const canStartPlay = Boolean(unlocked || fromGesture);
    const readOnlyVol = detectReadOnlyAudioVolume();

    for (const key of Object.keys(RADIO_TRACK_URLS)) {
      const wantVol = key === desired && canStartPlay ? targetVol : 0;
      radioTargetVols.set(key, wantVol);
      const existing = radioAudioPool.get(key);
      if (wantVol <= 0.001 && existing) {
        if (immediate || (readOnlyVol && !radioGainNodes.has(key))) {
          clearRadioPauseTimer(key);
          try {
            if (!readOnlyVol) existing.volume = 0;
            if (!existing.paused) existing.pause();
          } catch {
            /* ignore */
          }
        }
      }
    }

    if (desired && targetVol > 0.001 && canStartPlay) {
      const audio = getOrCreateRadioAudio(desired);
      if (audio) {
        radioActiveTrack = desired;
        if (immediate && !readOnlyVol) {
          try {
            audio.volume = targetVol;
          } catch {
            audioVolumeReadOnly = true;
          }
        }
        if (audio.paused) {
          try {
            const p = audio.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          } catch {
            /* ignore autoplay rejection */
          }
        }
      }
    } else if (!desired) {
      radioActiveTrack = null;
    }

    if (detectReadOnlyAudioVolume()) {
      applyReadOnlyRadioState(immediate, fromGesture);
    } else if (immediate) {
      stopRadioFadeLoop();
    } else if (radioFadeTimer === null && radioAudioPool.size > 0) {
      radioFadeSteps = 0;
      radioFadeTimer = setTimeout(stepRadioFades, 32);
    }
    syncRushGroove();
  }

  function stopBgmLoop() {
    clearInterlude();
    stopRushGroove();
    stopRadioFadeLoop();
    radioActiveTrack = null;
    for (const [key, audio] of radioAudioPool.entries()) {
      radioTargetVols.set(key, 0);
      clearRadioPauseTimer(key);
      const bridge = radioGainNodes.get(key);
      if (bridge && ctx) {
        try {
          bridge.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
        } catch {}
      }
      try {
        if (!detectReadOnlyAudioVolume()) audio.volume = 0;
        if (!audio.paused) audio.pause();
      } catch {
        /* ignore */
      }
    }
  }

  function ensureBgmLoop() {
    if (loadingLocked) return;
    syncRadioPlayback({ immediate: false });
  }

  function getRadioStations() {
    return RADIO_STATIONS;
  }

  function getRadioStation() {
    return prefs.radioStation || 'auto';
  }

  function setRadioStation(id) {
    const next = typeof id === 'string' && VALID_RADIO_STATIONS.has(id) ? id : 'auto';
    if (next !== prefs.radioStation) clearInterlude();
    prefs.radioStation = next;
    savePrefs(prefs);
    syncRadioPlayback({ immediate: false, fromGesture: true });
    emitChange();
    return prefs.radioStation;
  }

  function setBgmMood(mood) {
    if (mood === null || mood === undefined || mood === 'auto') {
      bgmMoodOverride = null;
    } else if (VALID_BGM_MOODS.has(mood)) {
      bgmMoodOverride = mood;
    } else {
      return getBgmMood();
    }
    syncRadioPlayback({ immediate: false });
    return getBgmMood();
  }

  // ---------- 7. 状态与音量管理 ----------
  function getPrefs() {
    return { ...prefs };
  }

  function setMuted(val) {
    const next = Boolean(val);
    if (prefs.muted === next) return prefs.muted;
    prefs.muted = next;
    savePrefs(prefs);
    applyBusGains();
    emitChange();
    return prefs.muted;
  }

  function toggleMuted() {
    return setMuted(!prefs.muted);
  }

  function setVolume(channel, v01) {
    if (!CHANNELS.has(channel)) return 0;
    const next = clamp01(v01);
    prefs[channel] = next;
    if (channel === 'master' && next > 0 && prefs.muted) {
      prefs.muted = false;
    }
    savePrefs(prefs);
    applyBusGains();
    emitChange();
    return next;
  }

  function setTimeOfDay(tod) {
    const next = tod === 'night' ? 'night' : tod === 'sunset' ? 'sunset' : 'day';
    if (next !== timeOfDay) {
      timeOfDay = next;
      if (bgmMoodOverride === null && (prefs.radioStation || 'auto') === 'auto') {
        syncRadioPlayback({ immediate: false });
      }
    }
    return timeOfDay;
  }

  function setIndoorMuffle(on) {
    const next = Boolean(on);
    if (indoorMuffled === next) return indoorMuffled;
    indoorMuffled = next;
    applyIndoorMuffle(false);
    syncRadioPlayback({ immediate: false });
    return indoorMuffled;
  }

  function setWeather(id, intensity = 0) {
    weatherId = typeof id === 'string' && id ? id : 'clear';
    rainIntensity = clamp01(intensity);
    if (weatherId !== 'heavy_rain') {
      thunderTimer = Math.max(thunderTimer, 16 + Math.random() * 10);
    }
    return { id: weatherId, rainIntensity };
  }

  function setDirectorSilent(silent) {
    directorSilent = Boolean(silent);
    applyBusGains(true);
    return directorSilent;
  }

  function registerSample(name, audioBuffer) {
    if (!name) return false;
    if (!audioBuffer) {
      samples.delete(String(name));
      return true;
    }
    samples.set(String(name), audioBuffer);
    return true;
  }

  function onChange(cb) {
    if (typeof cb === 'function') listeners.add(cb);
    return () => listeners.delete(cb);
  }

  function destroy() {
    stopBgmLoop();
    for (const [key, bridge] of radioGainNodes.entries()) {
      clearRadioPauseTimer(key);
      stopAndDisconnectNodes([bridge.source, bridge.gain]);
    }
    radioGainNodes.clear();
    radioAudioPool.clear();
    radioTargetVols.clear();
    stopAllContinuousChains();
    stopBoomboxGroove();
    stopVinylLounge();
    stopMonorailMusic();
    stopFireworkShowMusic();
    removeUnlockListeners();
    listeners.clear();
    samples.clear();
    preparedOutput?.close?.()?.catch?.(() => {});
    preparedOutput = null;
    if (ctx && typeof ctx.close === 'function') {
      ctx.close().catch(() => {});
    }
    street = null;
    nearGuitar = false;
    ctx = null;
    continuousReady = false;
  }

  function setLoadingLocked(locked) {
    loadingLocked = Boolean(locked);
    if (loadingLocked) {
      syncRadioPlayback({ immediate: true });
      stopAllContinuousChains();
      if (ctx && ctx.state === 'running') {
        ctx.suspend().catch(() => {});
      }
    } else if (unlocked) {
      syncRadioPlayback({ immediate: false });
    }
    return loadingLocked;
  }

  return {
    unlock,
    prepareOutput,
    // Keep turntable effects on the global master, only music follows the BGM fader.
    setClubPresence,
    setYachtRadioPlaying,
    getYachtMusicLevel: () => townMix * musicLevel(),
    getClubOutput: () => masterGain,
    getClubMusicLevel: musicLevel,
    getRadioMix: () => ({
      track: radioActiveTrack,
      townMix,
      interlude: interludeTimer !== null,
      playing: [...radioAudioPool].filter(([, a]) => !a.paused).map(([id]) => id),
    }),
    getPlaybackContext: () => loadingLocked ? null : ensureContext(),
    setLoadingLocked,
    getPrefs,
    setMuted,
    toggleMuted,
    setVolume,
    onChange,
    setTimeOfDay,
    setIndoorMuffle,
    setSheltered,
    setWeather,
    setSnowWind,
    playThunder,
    playPlazaKey,
    updateStreetSound,
    setDirectorSilent,
    registerSample,
    computeDistanceAttenuation,
    update,
    playCarDoor,
    playDoorToggle: playCarDoor,
    playIgnition,
    playEngineStart: playIgnition,
    playPopupServo,
    playHazardTick,
    playCarHorn,
    playHorn: (opt) => playCarHorn(opt ?? true),
    playEBikeHorn,
    playCustomHorn,
    playRemoteHorn,
    playNinebotUnlock,
    playModInstall,
    playCastWhoosh,
    playWaterPlop,
    playBiteAlert,
    playReelTick,
    playCatchFanfare,
    playSpeedTrapFlash,
    playRingThrow,
    playRingBounce,
    playRingWin,
    playQuestStepDone,
    playKickstand,
    playVehicleBump,
    playCrashLaunch,
    playCrashLand,
    playBikePickup,
    playFootstep,
    playJump,
    playLand,
    playEmoteOpen,
    playEmotePage,
    playEmotePop,
    playEmoteSpecial,
    playCameraShutter,
    playPoolImpact,
    playUiClick,
    playUiHover,
    playGarageOpen,
    playGarageTab,
    playVehicleSummon,
    playVehicleRecall,
    playTeleport,
    playFireworkLaunch,
    playFireworkBurst,
    playGrandFireworkLaunch,
    playGrandFireworkBurst,
    updateFireworkShowMusic,
    stopFireworkShowMusic,
    playMissionSuccess,
    playCoinChime,
    playSplash,
    playCrowdCheer,
    playFinishBell,
    playCountdownBeep,
    playTrampolineBoing,
    playInflatableBounce,
    playBoxingWhooshHit,
    playNearMissWhoosh,
    playWaterCannonJet,
    playAirDiveWhoosh,
    playWipeoutSlideWhistle,
    playCheckpointChime,
    playStumbleThud,
    setBgmMood,
    getBgmMood,
    RADIO_STATIONS,
    getRadioStations,
    getRadioStation,
    setRadioStation,
    playBoomboxGroove,
    stopBoomboxGroove,
    toggleVinylLounge,
    stopVinylLounge,
    isVinylPlaying,
    playMonorailChime,
    updateMonorailAmbience,
    toggleMonorailMusic,
    stopMonorailMusic,
    isMonorailMusicPlaying,
    updateCablewayAmbience,
    playCablewayChime,
    playTeaClink,
    playScenicChime,
    playLightingCountdownTick,
    playLightingWaveSwell,
    playSchoolBell,
    playCampusPaChime,
    destroy,
    get isUnlocked() {
      return unlocked;
    },
    get isDirectorSilent() {
      return directorSilent;
    },
    get isIndoorMuffled() {
      return indoorMuffled;
    },
    get timeOfDay() {
      return timeOfDay;
    },
    get weatherId() {
      return weatherId;
    },
  };
}
