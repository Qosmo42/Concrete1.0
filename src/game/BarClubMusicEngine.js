/**
 * 萝卜洲 · 巴厘落日俱乐部 2.1 — 双碟实景电音混音器 & 现场 FX 引擎（BarClubMusicEngine.js）
 *
 * 真正可玩的 Pioneer CDJ-3000 × DJM-A9 级双碟 WebAudio DSP 核心：
 * - 双独立播放碟机（Deck A / Deck B）：任意加载 6 首差异化风格电音曲目（Tropical House / Savaya EDM /
 *   Afro House / 复古港乐 Funk / 百里柳江 Acid Rave / 落日星海 Future Bass），独立播放/暂停/CUE/±12% 变速/
 *   一键 SYNC 精准对拍对齐相位、真实 WebAudio 三段 Kill EQ（Low/Mid/High -26dB..+6dB）、共振 Color Filter（LPF <-> HPF）、
 *   通道音量推子、实时 Loop Roll（1/2 | 1 | 2 | 4 拍）、转盘搓碟合成器（scratchDeck）与 60fps 波形/VU 表遥测！
 * - 中央主混音台：顺滑恒功率 Crossfader（A <-> B）、4 种真实主效果器（Echo 反馈延迟 / Stutter 节拍门控 /
 *   Reverb 实景大厅混响 / Riser 张力爬升）、8 枚霓虹采样垫（airhorn/laser_zap/vinyl_scratch/snare_roll/
 *   pyro_boom/hands_up/crowd_clap/mega_drop）、实时现场热度引擎（Crowd Hype 0..100）与多人联机快照同步！
 * - 100% 向下兼容所有既有 API（getBeatState / setTrack / triggerBeatDrop / updateSpatial / 骰盅与吧台音效等），0 系统 Emoji。
 */

const DEFAULT_ISLAND_CENTER = Object.freeze({ x: 572.0, z: -1540.0 });

const TRACK_DEFS = Object.freeze({
  sunset_tropical: Object.freeze({
    id: 'sunset_tropical',
    title: '巴厘落日 Tropical House',
    shortTitle: '巴厘落日',
    genre: 'Tropical House',
    bpm: 118,
    musicalKey: 'Am',
    accentHex: '#ff9640',
    chords: Object.freeze([
      [53, 57, 60, 64],
      [55, 59, 62, 64],
      [52, 55, 59, 62],
      [57, 60, 64, 67],
    ]),
    bassRoots: Object.freeze([41, 43, 40, 45]),
    pluckPattern: Object.freeze([0, -1, 2, 1, -1, 3, 2, -1, 0, -1, 2, 3, -1, 1, 2, -1]),
    kickSteps: Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
    clapSteps: Object.freeze([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]),
    hatSteps: Object.freeze([0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0]),
    style: 'tropical',
  }),
  savaya_edm: Object.freeze({
    id: 'savaya_edm',
    title: 'Savaya 主舞台电音',
    shortTitle: 'Savaya 主场',
    genre: 'Big Room EDM',
    bpm: 128,
    musicalKey: 'Fm',
    accentHex: '#38f2ff',
    chords: Object.freeze([
      [57, 60, 64, 69],
      [53, 57, 60, 65],
      [60, 64, 67, 72],
      [55, 59, 62, 67],
    ]),
    bassRoots: Object.freeze([45, 41, 36, 43]),
    pluckPattern: Object.freeze([3, -1, 2, 3, -1, 1, 2, -1, 3, 2, -1, 3, 1, -1, 2, 0]),
    kickSteps: Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
    clapSteps: Object.freeze([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1]),
    hatSteps: Object.freeze([0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1]),
    style: 'edm',
  }),
  midnight_afro: Object.freeze({
    id: 'midnight_afro',
    title: '深夜律动 Afro House',
    shortTitle: '深夜 Afro',
    genre: 'Afro House',
    bpm: 122,
    musicalKey: 'Cm',
    accentHex: '#f59e0b',
    chords: Object.freeze([
      [50, 53, 57, 60, 64],
      [55, 58, 62, 65],
      [57, 62, 64, 67],
      [50, 53, 57, 60, 64],
    ]),
    bassRoots: Object.freeze([38, 43, 45, 38]),
    pluckPattern: Object.freeze([0, -1, -1, 2, -1, -1, 1, -1, 0, -1, 3, -1, 2, -1, 1, -1]),
    kickSteps: Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
    clapSteps: Object.freeze([0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0]),
    hatSteps: Object.freeze([1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0]),
    logSteps: Object.freeze([0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 1, 0, 0, 2, 0, 1]),
    style: 'afro',
  }),
  cantopop_funk: Object.freeze({
    id: 'cantopop_funk',
    title: '复古港乐 Funk Remix',
    shortTitle: '港乐 Funk',
    genre: 'Retro Funk',
    bpm: 115,
    musicalKey: 'Gm',
    accentHex: '#f484a6',
    chords: Object.freeze([
      [52, 55, 59, 62],
      [57, 61, 64, 67],
      [50, 54, 57, 61],
      [59, 63, 66, 69],
    ]),
    bassRoots: Object.freeze([40, 45, 38, 47]),
    pluckPattern: Object.freeze([2, -1, 3, -1, 1, 2, -1, 3, 2, -1, 0, 1, -1, 3, 2, -1]),
    kickSteps: Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0]),
    clapSteps: Object.freeze([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]),
    hatSteps: Object.freeze([0, 1, 2, 0, 0, 1, 2, 0, 0, 1, 2, 0, 0, 1, 2, 1]),
    style: 'funk',
  }),
  cyber_acid: Object.freeze({
    id: 'cyber_acid',
    title: '百里柳江 Acid Rave',
    shortTitle: '柳江 Acid',
    genre: 'Acid Techno',
    bpm: 132,
    musicalKey: 'Dm',
    accentHex: '#ccf73a',
    // Dm -> Bb -> C -> A7（经典 303 酸性迷幻贝斯线！）
    chords: Object.freeze([
      [50, 53, 57, 62],
      [46, 50, 53, 58],
      [48, 52, 55, 60],
      [45, 49, 52, 57],
    ]),
    bassRoots: Object.freeze([38, 34, 36, 33]),
    acidOffsets: Object.freeze([0, 12, 0, 7, 10, 0, 12, 3, 0, 7, 12, 0, 10, 7, 3, 12]),
    pluckPattern: Object.freeze([0, 3, -1, 2, 0, -1, 3, 1, 0, 2, 3, -1, 1, 2, 0, 3]),
    kickSteps: Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
    clapSteps: Object.freeze([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0]),
    hatSteps: Object.freeze([1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 2]),
    style: 'acid',
  }),
  future_bass: Object.freeze({
    id: 'future_bass',
    title: '落日星海 Future Bass',
    shortTitle: '星海 Future',
    genre: 'Future Bass',
    bpm: 125,
    musicalKey: 'Em',
    accentHex: '#a78bfa',
    // Em9 -> Cmaj7 -> G6 -> Dadd9
    chords: Object.freeze([
      [52, 55, 59, 62, 66],
      [48, 52, 55, 59, 64],
      [55, 59, 62, 64, 67],
      [50, 54, 57, 62, 66],
    ]),
    bassRoots: Object.freeze([40, 36, 43, 38]),
    pluckPattern: Object.freeze([4, -1, 2, 3, -1, 4, -1, 1, 3, -1, 2, 4, -1, 3, 2, 0]),
    kickSteps: Object.freeze([1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0]),
    clapSteps: Object.freeze([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1]),
    hatSteps: Object.freeze([1, 0, 1, 1, 2, 1, 1, 0, 1, 1, 1, 2, 1, 1, 2, 1]),
    style: 'future',
  }),
});

export const CLUB_MUSIC_TRACK_IDS = Object.freeze(Object.keys(TRACK_DEFS));

// 预计算每首曲目 64 步（4 小节）真实多频段波形能量包络，供 60FPS 滚动彩波 1:1 对拍渲染！
const TRACK_WAVEFORM_PROFILES = Object.create(null);
for (const tr of Object.values(TRACK_DEFS)) {
  const arr = new Array(64);
  for (let step = 0; step < 64; step++) {
    const s16 = step % 16;
    const bar = Math.floor(step / 16);
    const kick = tr.kickSteps[s16] ? 1.0 : 0;
    const clap = tr.clapSteps[s16] ? 0.85 : 0;
    const hat = tr.hatSteps[s16] === 2 ? 0.82 : tr.hatSteps[s16] === 1 ? 0.48 : 0.12;
    const pluck = tr.pluckPattern[s16] >= 0 ? 0.72 : 0.18;
    const chord = s16 === 0 || s16 === 8 ? 0.85 : 0.36;
    const acid = tr.style === 'acid' ? 0.55 + ((step * 7) % 5) * 0.10 : 0;
    const low = Math.min(1, kick * 0.92 + (s16 % 4 === 0 ? 0.35 : 0.16) + acid * 0.35);
    const mid = Math.min(1, chord * 0.65 + clap * 0.55 + pluck * 0.45 + (bar % 2 === 1 ? 0.1 : 0));
    const high = Math.min(1, hat * 0.78 + pluck * 0.42 + clap * 0.48);
    const amp = Math.min(1, Math.max(low * 0.95, mid * 0.85, high * 0.75) * (0.86 + (bar === 3 ? 0.14 : 0)));
    arr[step] = Object.freeze({
      amp,
      low,
      mid,
      high,
      isBeat: s16 % 4 === 0,
      isBar: s16 === 0,
    });
  }
  TRACK_WAVEFORM_PROFILES[tr.id] = Object.freeze(arr);
}

const PAD_HYPE_GAINS = Object.freeze({
  airhorn: 7,
  laser_zap: 6,
  vinyl_scratch: 8,
  snare_roll: 9,
  pyro_boom: 11,
  hands_up: 10,
  crowd_clap: 8,
  mega_drop: 18,
});

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function nowSec() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now() * 0.001
    : Date.now() * 0.001;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalizeDeckKey(deck) {
  return String(deck || 'A').toUpperCase() === 'B' ? 'B' : 'A';
}

function createProceduralReverbIR(ac, durationSec = 1.55, decay = 2.6) {
  const rate = ac.sampleRate;
  const len = Math.max(1, Math.floor(rate * durationSec));
  const buf = ac.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, decay);
      data[i] = (Math.random() * 2 - 1) * env * 0.65;
    }
  }
  return buf;
}

/**
 * 创建萝卜洲双碟实景 DJ 混音器与吧台音效引擎
 */
export function createBarClubMusicEngine({
  initialTrackId = 'savaya_edm',
  initialTrackBId = 'sunset_tropical',
  volume = 0.54,
  muted = false,
  islandCenter = DEFAULT_ISLAND_CENTER,
  getPlaybackContext = null,
  getClubOutput = null,
  getClubMusicLevel = null,
} = {}) {
  let userVolume = clamp(Number(volume) || 0.54, 0, 1);
  let isMuted = Boolean(muted);
  let spatialGain = 0;
  let musicLevel = getClubMusicLevel?.() ?? 1;
  let forceFullGain = false;
  let disposed = false;

  // WebAudio 音频图与效果器总线
  let ac = null;
  let masterGain = null;
  let masterMixBus = null;
  let masterGateGain = null;
  let spatialFilter = null;
  let sfxBus = null;
  let noiseBuf = null;
  let unlocked = false;

  // Master FX 节点（Echo 延迟 + Reverb 大厅混响）
  let echoSend = null;
  let echoDelay = null;
  let echoFeedback = null;
  let reverbSend = null;
  let reverbConv = null;

  // 双碟通道数据结构
  function makeDeckState(id, trackId, playing) {
    const tr = TRACK_DEFS[trackId] || TRACK_DEFS.savaya_edm;
    return {
      id,
      track: tr,
      playing: Boolean(playing),
      tempoRate: 1.0, // 0.88..1.12
      eqLow: 0, // -1..+1
      eqMid: 0, // -1..+1
      eqHigh: 0, // -1..+1
      filter: 0, // -1(LPF)..0(flat)..+1(HPF)
      volume: 0.92, // 0..1 通道推子
      loopBeats: 0, // 0 | 0.5 | 1 | 2 | 4
      loopStartStep: 0,
      loopLenSteps: 0,
      beatAccum: 0,
      lastClockSec: nowSec(),
      platterAngle: 0,
      scratchVel: 0,
      lastScratchFxSec: 0,
      seqStep: 0,
      nextStepTime: 0,
      meter: 0,
      lastKickSec: -10,
      // WebAudio per-deck strip nodes
      nodes: null,
    };
  }

  const decks = {
    A: makeDeckState('A', initialTrackId, true),
    B: makeDeckState('B', initialTrackBId, false),
  };

  let crossfader = 0.0; // -1 (全A) .. 0 (双碟等功率混音) .. +1 (全B)
  const fxState = {
    echo: false,
    stutter: false,
    reverb: false,
    riser: false,
  };
  let riserStartSec = -1;

  // 现场热度引擎（Crowd Hype 0..100）
  let hype = 38;
  let lastHypeDecaySec = nowSec();

  // Build-up & Beat Drop 状态机
  let buildStartSec = -1;
  let buildDurationSec = 0;
  let dropStartSec = -1;
  let dropDurationSec = 0;
  let lastDropTriggeredSec = -1;

  let seqTimer = 0;

  // 复用返回对象，每帧 0 GC 分配
  const _beatState = {
    beatPhase: 0,
    barIndex: 0,
    stepIndex: 0,
    kickPulse: 0,
    dropIntensity: 0,
    isBuildingUp: false,
    isDropping: false,
    buildProgress: 0,
    trackId: decks.A.track.id,
    trackTitle: decks.A.track.title,
    bpm: decks.A.track.bpm,
    muted: isMuted,
    volume: userVolume,
    spatialGain: 0,
    unlocked: false,
    hype: 38,
    crossfader: 0,
    activeDeckId: 'A',
    fxState: { echo: false, stutter: false, reverb: false, riser: false },
    deckA: null,
    deckB: null,
  };

  function boostHype(delta = 3) {
    hype = clamp(hype + Number(delta || 0), 0, 100);
  }

  function updateHypeDecay(tSec) {
    const dt = Math.max(0, Math.min(2.0, tSec - lastHypeDecaySec));
    lastHypeDecaySec = tSec;
    const targetFloor = decks.A.playing && decks.B.playing ? 52 : decks.A.playing || decks.B.playing ? 34 : 18;
    if (fxState.riser) {
      hype = clamp(hype + dt * 7.5, 0, 100);
    } else if (dropStartSec >= 0 && tSec >= dropStartSec && tSec < dropStartSec + dropDurationSec) {
      hype = clamp(Math.max(hype, 82), 0, 100);
    } else if (hype > targetFloor) {
      hype = Math.max(targetFloor, hype - dt * 2.1);
    } else if (hype < targetFloor) {
      hype = Math.min(targetFloor, hype + dt * 3.0);
    }
  }

  function getCrossfaderGains() {
    // Pioneer DJM-A9 Constant Power Club Mix 曲线：中位双碟均 1.0，往单侧滑动按余弦丝滑衰减另一侧
    const cf = clamp(crossfader, -1, 1);
    const xfA = cf <= 0 ? 1.0 : Math.cos(cf * Math.PI * 0.5);
    const xfB = cf >= 0 ? 1.0 : Math.cos(-cf * Math.PI * 0.5);
    return { xfA, xfB };
  }

  function getDeckEffectiveBpm(d) {
    return d.track.bpm * d.tempoRate;
  }

  function advanceDeckClock(d, tSec) {
    const dt = Math.max(0, Math.min(0.25, tSec - d.lastClockSec));
    d.lastClockSec = tSec;

    if (Math.abs(d.scratchVel) > 0.01) {
      d.platterAngle = (d.platterAngle + d.scratchVel * dt * 8.5) % (Math.PI * 200);
      d.scratchVel *= Math.exp(-dt * 12);
    }

    if (d.playing) {
      const bpm = getDeckEffectiveBpm(d);
      const dBeats = (dt * bpm) / 60;
      d.beatAccum += dBeats;
      if (d.loopBeats > 0) {
        const loopStartBeat = d.loopStartStep / 4;
        const rel = ((d.beatAccum - loopStartBeat) % d.loopBeats + d.loopBeats) % d.loopBeats;
        d.beatAccum = loopStartBeat + rel;
      }
      // 33.3 RPM 真实黑胶转盘角速度随变速滑块同步
      d.platterAngle = (d.platterAngle + dt * 3.49 * d.tempoRate) % (Math.PI * 200);
    }

    // 计算平滑 VU 电平表（结合通道推子、Crossfader 与 EQ 能量）
    const { xfA, xfB } = getCrossfaderGains();
    const xf = d.id === 'A' ? xfA : xfB;
    const eqEnergy = clamp(1 + (d.eqLow * 0.35 + d.eqMid * 0.25 + d.eqHigh * 0.15) * 0.45, 0.2, 1.25);
    const filterAtten = 1 - Math.abs(d.filter) * 0.26;
    if (d.playing) {
      const bp = ((d.beatAccum % 1) + 1) % 1;
      const pulse = Math.pow(1 - bp, 2.6);
      const targetMeter = clamp((0.28 + pulse * 0.70) * d.volume * xf * eqEnergy * filterAtten, 0, 1);
      d.meter += (targetMeter - d.meter) * Math.min(1, dt * 18);
    } else {
      d.meter *= Math.exp(-dt * 10);
    }
  }

  function buildDeckAudioStrip(d) {
    if (!ac || !masterMixBus) return null;
    const input = ac.createGain();
    input.gain.value = 1.0;

    const chordBus = ac.createGain();
    chordBus.gain.value = 1.0;

    const lowFilter = ac.createBiquadFilter();
    lowFilter.type = 'lowshelf';
    lowFilter.frequency.value = 240;

    const midFilter = ac.createBiquadFilter();
    midFilter.type = 'peaking';
    midFilter.frequency.value = 1100;
    midFilter.Q.value = 0.9;

    const highFilter = ac.createBiquadFilter();
    highFilter.type = 'highshelf';
    highFilter.frequency.value = 4200;

    const colorFilter = ac.createBiquadFilter();
    colorFilter.type = 'lowpass';
    colorFilter.frequency.value = 20000;
    colorFilter.Q.value = 0.7;

    const channelGain = ac.createGain();
    channelGain.gain.value = d.volume;

    chordBus.connect(input);
    input.connect(lowFilter);
    lowFilter.connect(midFilter);
    midFilter.connect(highFilter);
    highFilter.connect(colorFilter);
    colorFilter.connect(channelGain);
    channelGain.connect(masterMixBus);

    d.nodes = { input, chordBus, lowFilter, midFilter, highFilter, colorFilter, channelGain };
    syncDeckAudioParams(d);
    return d.nodes;
  }

  function eqNormToDb(val) {
    const v = clamp(Number(val) || 0, -1, 1);
    return v < 0 ? v * 26 : v * 6;
  }

  function syncDeckAudioParams(d) {
    if (!ac || !d.nodes) return;
    const t = ac.currentTime;
    const { xfA, xfB } = getCrossfaderGains();
    const xf = d.id === 'A' ? xfA : xfB;

    d.nodes.lowFilter.gain.setTargetAtTime(eqNormToDb(d.eqLow), t, 0.03);
    d.nodes.midFilter.gain.setTargetAtTime(eqNormToDb(d.eqMid), t, 0.03);
    d.nodes.highFilter.gain.setTargetAtTime(eqNormToDb(d.eqHigh), t, 0.03);

    // 共振 Color Filter（负值 = 温暖低通扫频，0 = 旁通透明，正值 = 锐利高通扫频！）
    const flt = d.nodes.colorFilter;
    const fVal = clamp(d.filter, -1, 1);
    if (fVal < -0.04) {
      if (flt.type !== 'lowpass') flt.type = 'lowpass';
      const u = (-fVal - 0.04) / 0.96;
      const cutoff = 18000 * Math.pow(220 / 18000, u);
      flt.frequency.setTargetAtTime(cutoff, t, 0.03);
      flt.Q.setTargetAtTime(1.1 + u * 6.2, t, 0.04);
    } else if (fVal > 0.04) {
      if (flt.type !== 'highpass') flt.type = 'highpass';
      const u = (fVal - 0.04) / 0.96;
      const cutoff = 42 * Math.pow(5200 / 42, u);
      flt.frequency.setTargetAtTime(cutoff, t, 0.03);
      flt.Q.setTargetAtTime(1.1 + u * 5.8, t, 0.04);
    } else {
      if (flt.type !== 'lowpass') flt.type = 'lowpass';
      flt.frequency.setTargetAtTime(20000, t, 0.03);
      flt.Q.setTargetAtTime(0.7, t, 0.04);
    }

    const activeGain = d.playing ? clamp(d.volume * xf, 0, 1.1) : 0.0001;
    d.nodes.channelGain.gain.setTargetAtTime(activeGain, t, 0.03);
  }

  function syncMasterFxParams() {
    if (!ac) return;
    const t = ac.currentTime;
    const primaryDeck = getPrimaryDeck();
    const beatSec = 60 / getDeckEffectiveBpm(primaryDeck);
    if (echoDelay) {
      echoDelay.delayTime.setTargetAtTime(clamp(beatSec * 0.75, 0.14, 0.72), t, 0.06);
    }
    if (echoSend) {
      echoSend.gain.setTargetAtTime(fxState.echo ? 0.56 : 0.0001, t, 0.05);
    }
    if (reverbSend) {
      reverbSend.gain.setTargetAtTime(fxState.reverb ? 0.48 : 0.0001, t, 0.06);
    }
    if (masterGateGain && !fxState.stutter) {
      masterGateGain.gain.setTargetAtTime(1.0, t, 0.02);
    }
  }

  function ensureAudioContext() {
    if (disposed || typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC && !getPlaybackContext) return null;
    if (!ac) {
      try {
        // 主游戏已在首次手势解锁音频。独立预览才自己创建、关闭设备。
        ac = getPlaybackContext ? getPlaybackContext() : new AC();
        if (!ac) return null;
        masterGain = ac.createGain();
        masterGain.gain.value = isMuted ? 0 : userVolume;

        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -13;
        comp.knee.value = 18;
        comp.ratio.value = 5.5;
        comp.attack.value = 0.005;
        comp.release.value = 0.14;

        spatialFilter = ac.createBiquadFilter();
        spatialFilter.type = 'lowpass';
        spatialFilter.frequency.value = 18000;
        spatialFilter.Q.value = 0.7;

        masterMixBus = ac.createGain();
        masterMixBus.gain.value = (forceFullGain ? 1 : spatialGain) * musicLevel;

        masterGateGain = ac.createGain();
        masterGateGain.gain.value = 1.0;

        sfxBus = ac.createGain();
        sfxBus.gain.value = 1.08;

        // Echo 反馈延迟效果链
        echoSend = ac.createGain();
        echoSend.gain.value = 0.0001;
        echoDelay = ac.createDelay(1.2);
        echoDelay.delayTime.value = 0.35;
        echoFeedback = ac.createGain();
        echoFeedback.gain.value = 0.46;
        const echoTone = ac.createBiquadFilter();
        echoTone.type = 'lowpass';
        echoTone.frequency.value = 2600;
        echoSend.connect(echoDelay);
        echoDelay.connect(echoTone);
        echoTone.connect(echoFeedback);
        echoFeedback.connect(echoDelay);
        echoTone.connect(spatialFilter);

        // Reverb 大厅混响效果链
        reverbSend = ac.createGain();
        reverbSend.gain.value = 0.0001;
        reverbConv = ac.createConvolver();
        reverbConv.buffer = createProceduralReverbIR(ac, 1.55, 2.6);
        reverbSend.connect(reverbConv);
        reverbConv.connect(spatialFilter);

        masterMixBus.connect(masterGateGain);
        masterGateGain.connect(spatialFilter);
        masterGateGain.connect(echoSend);
        masterGateGain.connect(reverbSend);
        spatialFilter.connect(comp);
        sfxBus.connect(comp);
        comp.connect(masterGain);
        masterGain.connect(getClubOutput?.() || ac.destination);

        // 1 秒可复用白噪缓冲
        const len = Math.floor(ac.sampleRate * 1.0);
        noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

        buildDeckAudioStrip(decks.A);
        buildDeckAudioStrip(decks.B);
        syncMasterFxParams();
      } catch {
        ac = null;
        return null;
      }
    }
    if (ac.state === 'suspended') {
      try {
        ac.resume().then(() => {
          unlocked = ac?.state === 'running';
        }).catch(() => {});
      } catch {
        /* ignore */
      }
    }
    unlocked = ac.state === 'running';
    return ac;
  }

  function unlockAudio() {
    const ctx = ensureAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        unlocked = ac?.state === 'running';
        if (unlocked) syncSequencer();
      }).catch(() => {});
    } else {
      unlocked = ctx.state === 'running';
      if (unlocked) syncSequencer();
    }
    return unlocked;
  }

  const onFirstGesture = () => {
    unlockAudio();
    if (unlocked && typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', onFirstGesture, true);
    window.addEventListener('keydown', onFirstGesture, true);
  }

  function applyGainState() {
    if (!ac || !masterGain || !masterMixBus || !spatialFilter) return;
    const t = ac.currentTime;
    const effSpatial = forceFullGain ? 1.0 : spatialGain;
    masterGain.gain.setTargetAtTime(isMuted ? 0.0001 : userVolume, t, 0.05);
    masterMixBus.gain.setTargetAtTime(effSpatial * musicLevel, t, 0.08);
    const cutoff = 1250 + Math.pow(effSpatial, 1.35) * 16500;
    spatialFilter.frequency.setTargetAtTime(cutoff, t, 0.10);
    syncDeckAudioParams(decks.A);
    syncDeckAudioParams(decks.B);
    syncMasterFxParams();
  }

  // ---------- 每碟独立多风格合成音色 ----------
  function schedDeckKick(d, t, accent = 1.0) {
    if (!d.nodes) return;
    const tr = d.track;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    const startHz = tr.style === 'edm' || tr.style === 'acid' ? 172 : 140;
    const endHz = tr.style === 'acid' ? 38 : 44;
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(endHz, t + 0.095);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.45 * accent, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.30);
    osc.connect(g);
    g.connect(d.nodes.input);
    osc.start(t);
    osc.stop(t + 0.32);

    d.nodes.chordBus.gain.cancelScheduledValues(t);
    d.nodes.chordBus.gain.setValueAtTime(0.40, t);
    d.nodes.chordBus.gain.linearRampToValueAtTime(1.0, t + 0.17);
  }

  function schedDeckClap(d, t, gainAmt = 0.16) {
    if (!d.nodes || !noiseBuf) return;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const flt = ac.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(d.track.style === 'acid' ? 1750 : 1450, t);
    flt.Q.value = 1.25;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainAmt, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    src.connect(flt);
    flt.connect(g);
    g.connect(d.nodes.input);
    src.start(t);
    src.stop(t + 0.15);
  }

  function schedDeckHat(d, t, open = false, gainAmt = 0.07) {
    if (!d.nodes || !noiseBuf) return;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const flt = ac.createBiquadFilter();
    flt.type = 'highpass';
    flt.frequency.setValueAtTime(open ? 6800 : 8900, t);
    const g = ac.createGain();
    const dur = open ? 0.13 : 0.040;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainAmt, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(d.nodes.input);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function schedDeckLogDrum(d, t, high = false) {
    if (!d.nodes) return;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    const baseHz = high ? 245 : 165;
    osc.frequency.setValueAtTime(baseHz * 1.45, t);
    osc.frequency.exponentialRampToValueAtTime(baseHz, t + 0.055);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.20, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(g);
    g.connect(d.nodes.input);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  function schedDeckBass(d, t, midi, dur, stepIdx) {
    if (!d.nodes) return;
    const tr = d.track;
    const osc = ac.createOscillator();
    const flt = ac.createBiquadFilter();
    const g = ac.createGain();
    const isAcid = tr.style === 'acid';
    osc.type = isAcid || tr.style === 'edm' || tr.style === 'funk' ? 'sawtooth' : 'triangle';
    const noteMidi = isAcid && tr.acidOffsets ? midi + tr.acidOffsets[stepIdx % 16] : midi;
    osc.frequency.setValueAtTime(midiToHz(noteMidi), t);
    flt.type = 'lowpass';
    if (isAcid) {
      const sweep = 950 + ((stepIdx * 313) % 1900);
      flt.frequency.setValueAtTime(sweep, t);
      flt.frequency.exponentialRampToValueAtTime(240, t + dur);
      flt.Q.value = 9.5;
    } else {
      flt.frequency.setValueAtTime(tr.style === 'funk' ? 1150 : 540, t);
      flt.frequency.exponentialRampToValueAtTime(200, t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(isAcid ? 0.22 : 0.19, t + 0.009);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(flt);
    flt.connect(g);
    g.connect(d.nodes.chordBus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function schedDeckChord(d, t, notes, dur, intensity = 1.0) {
    if (!d.nodes) return;
    const tr = d.track;
    const flt = ac.createBiquadFilter();
    flt.type = 'lowpass';
    const isFuture = tr.style === 'future';
    flt.frequency.setValueAtTime(isFuture ? 420 : tr.style === 'edm' ? 2450 * intensity : 1680, t);
    if (isFuture) {
      // 标志性 Future Bass 颤动扫频大锯齿和弦！
      flt.frequency.exponentialRampToValueAtTime(3800, t + dur * 0.28);
      flt.frequency.exponentialRampToValueAtTime(720, t + dur * 0.65);
      flt.frequency.exponentialRampToValueAtTime(2900, t + dur * 0.85);
    } else {
      flt.frequency.exponentialRampToValueAtTime(900, t + dur);
    }
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime((isFuture ? 0.068 : 0.052) * intensity, t + 0.028);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    flt.connect(g);
    g.connect(d.nodes.chordBus);

    for (let i = 0; i < notes.length; i++) {
      const osc = ac.createOscillator();
      osc.type = tr.style === 'edm' || isFuture || tr.style === 'acid' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(midiToHz(notes[i]), t);
      osc.detune.setValueAtTime((i - 1.5) * (isFuture ? 11 : 6), t);
      osc.connect(flt);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }
  }

  function schedDeckPluck(d, t, midi, intensity = 1.0) {
    if (!d.nodes) return;
    const tr = d.track;
    const osc = ac.createOscillator();
    const flt = ac.createBiquadFilter();
    const g = ac.createGain();
    osc.type = tr.style === 'tropical' ? 'sine' : tr.style === 'edm' || tr.style === 'acid' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(midiToHz(midi + 12), t);
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(tr.style === 'edm' || tr.style === 'acid' ? 3600 : 2300, t);
    flt.frequency.exponentialRampToValueAtTime(520, t + 0.21);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime((tr.style === 'edm' ? 0.09 : 0.11) * intensity, t + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.23);
    osc.connect(flt);
    flt.connect(g);
    g.connect(d.nodes.chordBus);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  function scheduleDeckStep(d, stepIdx, t) {
    const effSpatial = forceFullGain ? 1.0 : spatialGain;
    if (isMuted || effSpatial < 0.015 || !ac || ac.state !== 'running' || !d.playing || !d.nodes) return;

    const nowS = nowSec();
    const building = buildStartSec >= 0 && nowS >= buildStartSec && nowS < buildStartSec + buildDurationSec;
    const buildProg = building ? clamp((nowS - buildStartSec) / Math.max(0.1, buildDurationSec), 0, 1) : 0;
    const dropping = dropStartSec >= 0 && nowS >= dropStartSec && nowS < dropStartSec + dropDurationSec;

    // Master Stutter FX 门控切片（每偶数 16 分音符打开、奇数步瞬间切停，营造真实 Trance Gate 节奏切碎！）
    if (fxState.stutter && masterGateGain) {
      const openGate = stepIdx % 2 === 0;
      masterGateGain.gain.setTargetAtTime(openGate ? 1.0 : 0.05, t, 0.006);
    }

    const tr = d.track;
    const barInPhrase = Math.floor(stepIdx / 16) % tr.chords.length;
    const s16 = stepIdx % 16;
    const stepDur = 60 / getDeckEffectiveBpm(d) / 4;
    const chord = tr.chords[barInPhrase];
    const bassRoot = tr.bassRoots[barInPhrase];

    if (building || fxState.riser) {
      const prog = building ? buildProg : clamp((nowS - Math.max(0, riserStartSec)) / 4.0, 0, 1);
      const rollHit = prog < 0.5 ? s16 % 2 === 0 : true;
      if (rollHit) schedDeckClap(d, t, 0.10 + prog * 0.17);
      if (s16 % 4 === 0) {
        schedDeckPluck(d, t, chord[Math.min(chord.length - 1, Math.floor(prog * chord.length))], 0.8 + prog * 0.65);
      }
      return;
    }

    const dropBoost = dropping ? 1.22 : 1.0;

    if (tr.kickSteps[s16]) schedDeckKick(d, t, dropBoost);
    if (tr.clapSteps[s16]) schedDeckClap(d, t, 0.15 * dropBoost);
    if (tr.hatSteps[s16]) schedDeckHat(d, t, tr.hatSteps[s16] === 2, (tr.hatSteps[s16] === 2 ? 0.08 : 0.048) * dropBoost);
    if (tr.logSteps && tr.logSteps[s16]) schedDeckLogDrum(d, t, tr.logSteps[s16] === 2);

    if (s16 === 0 || (dropping && s16 === 8) || (tr.style === 'future' && s16 === 6)) {
      schedDeckChord(d, t, chord, stepDur * (tr.style === 'future' ? 5.5 : 7.5), dropBoost);
    }

    if (
      tr.style === 'acid' ||
      s16 === 0 ||
      s16 === 6 ||
      s16 === 10 ||
      (tr.style === 'funk' && s16 === 14)
    ) {
      const octShift = tr.style === 'funk' && s16 === 10 ? 12 : 0;
      schedDeckBass(d, t, bassRoot + octShift, stepDur * (tr.style === 'acid' ? 1.0 : 2.1), s16);
    }

    const pIdx = tr.pluckPattern[s16];
    if (pIdx >= 0 && chord[pIdx % chord.length] !== undefined) {
      schedDeckPluck(d, t, chord[pIdx % chord.length], dropBoost);
    }
  }

  function stepSingleDeckSequencer(d) {
    if (!d.playing) {
      d.nextStepTime = ac.currentTime + 0.04;
      return;
    }
    const stepDur = 60 / getDeckEffectiveBpm(d) / 4;
    if (d.nextStepTime < ac.currentTime - 0.16) {
      d.nextStepTime = ac.currentTime + 0.02;
    }
    while (d.nextStepTime < ac.currentTime + 0.11) {
      scheduleDeckStep(d, d.seqStep, d.nextStepTime);
      d.nextStepTime += stepDur;
      if (d.loopBeats > 0 && d.loopLenSteps > 0) {
        const rel = (d.seqStep - d.loopStartStep + 1 + 64) % d.loopLenSteps;
        d.seqStep = (d.loopStartStep + rel) % 64;
      } else {
        d.seqStep = (d.seqStep + 1) % 64;
      }
    }
  }

  function sequencerTick() {
    if (disposed || !ac || ac.state !== 'running') return;
    const effSpatial = forceFullGain ? 1.0 : spatialGain;
    if (isMuted || effSpatial < 0.015) {
      decks.A.nextStepTime = ac.currentTime + 0.05;
      decks.B.nextStepTime = ac.currentTime + 0.05;
      return;
    }
    stepSingleDeckSequencer(decks.A);
    stepSingleDeckSequencer(decks.B);
  }

  // 乐谱时钟按实际时间计算。远离酒吧时停掉 25ms 定时器，
  // 重新靠近后只排未来的节拍，不追回已经过去的音符。
  function syncSequencer() {
    const audible = musicLevel > 0.001 && (forceFullGain || spatialGain >= 0.015);
    if (disposed || !unlocked || isMuted || !audible) {
      if (seqTimer) clearInterval(seqTimer);
      seqTimer = 0;
      return;
    }
    if (seqTimer || !ac || typeof setInterval !== 'function') return;
    decks.A.nextStepTime = decks.B.nextStepTime = ac.currentTime + 0.05;
    seqTimer = setInterval(sequencerTick, 25);
  }

  // ---------- 通用 SFX 合成基元（独立走 sfxBus） ----------
  function playSfxOsc({ freq, freqEnd = null, type = 'sine', dur = 0.2, gain = 0.2, delay = 0, detune = 0 } = {}) {
    const ctx = ensureAudioContext();
    if (!ctx || !sfxBus || isMuted) return;
    try {
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (detune) osc.detune.setValueAtTime(detune, t0);
      if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gain, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(sfxBus);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch {
      /* ignore */
    }
  }

  function playSfxNoise({ filterFreq = 1200, filterEnd = null, type = 'bandpass', q = 1.6, dur = 0.25, gain = 0.18, delay = 0 } = {}) {
    const ctx = ensureAudioContext();
    if (!ctx || !sfxBus || !noiseBuf || isMuted) return;
    try {
      const t0 = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const flt = ctx.createBiquadFilter();
      flt.type = type;
      flt.frequency.setValueAtTime(filterFreq, t0);
      if (filterEnd) flt.frequency.exponentialRampToValueAtTime(Math.max(80, filterEnd), t0 + dur);
      flt.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(sfxBus);
      src.start(t0);
      src.stop(t0 + dur + 0.04);
    } catch {
      /* ignore */
    }
  }

  // ---------- 双碟控制 API ----------
  function getPrimaryDeck() {
    if (decks.A.playing && !decks.B.playing) return decks.A;
    if (decks.B.playing && !decks.A.playing) return decks.B;
    return crossfader > 0.15 ? decks.B : decks.A;
  }

  function loadDeckTrack(deckKey, trackId) {
    const d = decks[normalizeDeckKey(deckKey)];
    const next = TRACK_DEFS[String(trackId || '').trim()];
    if (!next) return d.track.id;
    advanceDeckClock(d, nowSec());
    d.track = next;
    d.loopBeats = 0;
    d.loopLenSteps = 0;
    return d.track.id;
  }

  function setDeckPlaying(deckKey, playing) {
    const d = decks[normalizeDeckKey(deckKey)];
    const t = nowSec();
    advanceDeckClock(d, t);
    d.playing = Boolean(playing);
    if (d.playing) {
      ensureAudioContext();
      if (unlocked) syncSequencer();
      if (ac) d.nextStepTime = ac.currentTime + 0.02;
    }
    syncDeckAudioParams(d);
    return d.playing;
  }

  function toggleDeckPlay(deckKey) {
    const d = decks[normalizeDeckKey(deckKey)];
    return setDeckPlaying(d.id, !d.playing);
  }

  function cueDeck(deckKey) {
    const d = decks[normalizeDeckKey(deckKey)];
    const t = nowSec();
    advanceDeckClock(d, t);
    d.beatAccum = 0;
    d.seqStep = 0;
    d.platterAngle = 0;
    d.loopBeats = 0;
    d.loopLenSteps = 0;
    if (ac) d.nextStepTime = ac.currentTime + 0.02;
    playSfxOsc({ freq: 620, freqEnd: 310, type: 'triangle', dur: 0.055, gain: 0.12 });
    return true;
  }

  function setDeckTempo(deckKey, rate) {
    const d = decks[normalizeDeckKey(deckKey)];
    advanceDeckClock(d, nowSec());
    d.tempoRate = clamp(Number(rate) || 1.0, 0.88, 1.12);
    syncMasterFxParams();
    return d.tempoRate;
  }

  function syncDeck(deckKey) {
    const targetKey = normalizeDeckKey(deckKey);
    const otherKey = targetKey === 'A' ? 'B' : 'A';
    const d = decks[targetKey];
    const other = decks[otherKey];
    const t = nowSec();
    advanceDeckClock(other, t);
    advanceDeckClock(d, t);

    const otherBpm = getDeckEffectiveBpm(other);
    d.tempoRate = clamp(otherBpm / d.track.bpm, 0.88, 1.12);
    // 相位对齐到对方碟机的当前拍位
    const otherFrac = ((other.beatAccum % 4) + 4) % 4;
    const baseBar = Math.floor(d.beatAccum / 4) * 4;
    d.beatAccum = baseBar + otherFrac;
    d.seqStep = other.seqStep;
    if (ac) d.nextStepTime = other.nextStepTime;
    boostHype(6);
    playSfxOsc({ freq: 880, freqEnd: 1320, type: 'sine', dur: 0.09, gain: 0.11 });
    syncMasterFxParams();
    return { tempoRate: d.tempoRate, effectiveBpm: getDeckEffectiveBpm(d) };
  }

  function setDeckEq(deckKey, band, val) {
    const d = decks[normalizeDeckKey(deckKey)];
    const v = clamp(Number(val) || 0, -1, 1);
    if (band === 'low') d.eqLow = v;
    else if (band === 'mid') d.eqMid = v;
    else if (band === 'high') d.eqHigh = v;
    syncDeckAudioParams(d);
    return v;
  }

  function setDeckFilter(deckKey, val) {
    const d = decks[normalizeDeckKey(deckKey)];
    const prev = d.filter;
    d.filter = clamp(Number(val) || 0, -1, 1);
    if (Math.abs(d.filter - prev) > 0.08) boostHype(1.2);
    syncDeckAudioParams(d);
    return d.filter;
  }

  function setDeckVolume(deckKey, val) {
    const d = decks[normalizeDeckKey(deckKey)];
    d.volume = clamp(Number(val) || 0, 0, 1);
    syncDeckAudioParams(d);
    return d.volume;
  }

  function setDeckLoop(deckKey, beats) {
    const d = decks[normalizeDeckKey(deckKey)];
    const t = nowSec();
    advanceDeckClock(d, t);
    const b = Number(beats) || 0;
    if (b <= 0 || d.loopBeats === b) {
      d.loopBeats = 0;
      d.loopLenSteps = 0;
    } else {
      d.loopBeats = b;
      d.loopLenSteps = Math.max(2, Math.round(b * 4));
      d.loopStartStep = Math.floor(d.seqStep / 2) * 2;
      boostHype(4.5);
    }
    playSfxOsc({ freq: d.loopBeats > 0 ? 1120 : 540, type: 'triangle', dur: 0.06, gain: 0.09 });
    return d.loopBeats;
  }

  function scratchDeck(deckKey, velocity = 1.0) {
    const d = decks[normalizeDeckKey(deckKey)];
    const t = nowSec();
    const v = clamp(Number(velocity) || 0, -4, 4);
    d.scratchVel = v;
    d.platterAngle = (d.platterAngle + v * 0.28) % (Math.PI * 200);
    d.beatAccum = Math.max(0, d.beatAccum + v * 0.06);

    // 真实黑胶“咔滋-呜哇”共振搓碟声（45ms 节流，支持高速前后拉碟！）
    if (Math.abs(v) > 0.14 && t - d.lastScratchFxSec >= 0.045) {
      d.lastScratchFxSec = t;
      const absV = Math.min(3.5, Math.abs(v));
      const fStart = v >= 0 ? 320 + absV * 240 : 1280 + absV * 220;
      const fEnd = v >= 0 ? 1320 + absV * 280 : 280;
      playSfxOsc({ freq: fStart, freqEnd: fEnd, type: 'sawtooth', dur: 0.075, gain: 0.13 });
      playSfxNoise({ filterFreq: Math.max(600, fStart * 1.4), filterEnd: Math.max(450, fEnd * 1.3), type: 'bandpass', q: 4.2, dur: 0.07, gain: 0.12 });
      boostHype(2.2);
    }
    return d.platterAngle;
  }

  function setCrossfader(val) {
    const prev = crossfader;
    crossfader = clamp(Number(val) || 0, -1, 1);
    if (Math.abs(crossfader - prev) > 0.12 && decks.A.playing && decks.B.playing) {
      boostHype(1.8);
    }
    syncDeckAudioParams(decks.A);
    syncDeckAudioParams(decks.B);
    return crossfader;
  }

  function setMasterFx(mode, active) {
    const k = String(mode || '').trim().toLowerCase();
    if (!(k in fxState)) return false;
    const next = active === undefined ? !fxState[k] : Boolean(active);
    const wasRiser = fxState.riser;
    fxState[k] = next;
    if (k === 'riser') {
      if (next) {
        riserStartSec = nowSec();
        playSfxNoise({ filterFreq: 340, filterEnd: 5800, type: 'bandpass', q: 2.6, dur: 3.4, gain: 0.22 });
      } else if (wasRiser) {
        // 释放 Riser 瞬间轰出炸场 Drop 冲击波！
        triggerBeatDrop({ buildBars: 0, dropBars: 6 });
      }
    }
    if (next) boostHype(4.5);
    syncMasterFxParams();
    return fxState[k];
  }

  // ---------- 8 枚 RGB 霓虹采样垫 ----------
  function triggerBeatDrop({ buildBars = 2, dropBars = 8 } = {}) {
    const tNow = nowSec();
    const primary = getPrimaryDeck();
    const beatSec = 60 / getDeckEffectiveBpm(primary);
    const bBars = Math.max(0, Number(buildBars) || 0);
    const dBars = Math.max(2, Number(dropBars) || 8);
    buildStartSec = bBars > 0 ? tNow : -1;
    buildDurationSec = bBars * 4 * beatSec;
    dropStartSec = tNow + buildDurationSec;
    dropDurationSec = dBars * 4 * beatSec;
    lastDropTriggeredSec = tNow;
    boostHype(18);

    if (buildDurationSec > 0.2) {
      playSfxNoise({
        filterFreq: 320,
        filterEnd: 6400,
        type: 'bandpass',
        q: 2.4,
        dur: Math.min(4.2, buildDurationSec),
        gain: 0.22,
      });
    }
    const dropDelay = buildDurationSec;
    playSfxOsc({ freq: 148, freqEnd: 34, type: 'sine', dur: 0.68, gain: 0.56, delay: dropDelay });
    playSfxNoise({ filterFreq: 5200, filterEnd: 2400, type: 'highpass', q: 0.8, dur: 0.9, gain: 0.24, delay: dropDelay });
  }

  function triggerAirhorn() {
    const bursts = [
      { delay: 0.0, dur: 0.13 },
      { delay: 0.17, dur: 0.13 },
      { delay: 0.34, dur: 0.54 },
    ];
    for (const b of bursts) {
      for (const det of [-14, 0, 14]) {
        playSfxOsc({ freq: 465, freqEnd: 486, type: 'sawtooth', dur: b.dur, gain: 0.09, delay: b.delay, detune: det });
        playSfxOsc({ freq: 587, freqEnd: 604, type: 'sawtooth', dur: b.dur, gain: 0.065, delay: b.delay, detune: det * 0.8 });
      }
    }
  }

  function triggerPad(padId) {
    const id = String(padId || '').trim().toLowerCase();
    const gain = PAD_HYPE_GAINS[id] || 6;
    boostHype(gain);

    if (id === 'airhorn' || id === 'horn') {
      triggerAirhorn();
      return { padId: 'airhorn', hype };
    }
    if (id === 'laser_zap' || id === 'lasers' || id === 'laser') {
      // 科幻电音激光脉冲三连扫频
      for (let i = 0; i < 3; i++) {
        playSfxOsc({ freq: 2400 - i * 260, freqEnd: 180, type: 'sawtooth', dur: 0.16, gain: 0.15, delay: i * 0.11 });
      }
      return { padId: 'laser_zap', hype };
    }
    if (id === 'vinyl_scratch' || id === 'scratch') {
      // 经典“Wicka-Wicka”双回拉黑胶搓碟
      playSfxOsc({ freq: 290, freqEnd: 1460, type: 'sawtooth', dur: 0.09, gain: 0.16, delay: 0.0 });
      playSfxOsc({ freq: 1420, freqEnd: 260, type: 'sawtooth', dur: 0.09, gain: 0.16, delay: 0.10 });
      playSfxOsc({ freq: 340, freqEnd: 1680, type: 'sawtooth', dur: 0.11, gain: 0.17, delay: 0.21 });
      playSfxNoise({ filterFreq: 1800, filterEnd: 900, type: 'bandpass', q: 3.5, dur: 0.28, gain: 0.12 });
      decks.A.scratchVel = 2.6;
      return { padId: 'vinyl_scratch', hype };
    }
    if (id === 'snare_roll') {
      // 1 小节加速滚奏军鼓加花
      for (let i = 0; i < 12; i++) {
        const p = i / 11;
        const dly = i < 6 ? i * 0.085 : 0.51 + (i - 6) * 0.044;
        playSfxNoise({ filterFreq: 1350 + p * 1100, type: 'bandpass', q: 1.4, dur: 0.05, gain: 0.11 + p * 0.14, delay: dly });
      }
      return { padId: 'snare_roll', hype };
    }
    if (id === 'pyro_boom' || id === 'pyro') {
      // 重型舞台喷火炮轰鸣 + 烈焰冲天呼啸
      playSfxOsc({ freq: 130, freqEnd: 32, type: 'sine', dur: 0.55, gain: 0.48 });
      playSfxNoise({ filterFreq: 260, filterEnd: 1850, type: 'bandpass', q: 1.5, dur: 0.62, gain: 0.26, delay: 0.02 });
      return { padId: 'pyro_boom', hype };
    }
    if (id === 'hands_up') {
      // 燃炸电音全场合唱高举双手大三和弦 Stab + 声码器亮彩滑音
      const notes = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < notes.length; i++) {
        playSfxOsc({ freq: notes[i], freqEnd: notes[i] * 1.02, type: 'sawtooth', dur: 0.34, gain: 0.085, delay: 0 });
        playSfxOsc({ freq: notes[i] * 1.5, type: 'triangle', dur: 0.42, gain: 0.065, delay: 0.20 });
      }
      return { padId: 'hands_up', hype };
    }
    if (id === 'crowd_clap') {
      // 万人音乐节齐拍掌 + 欢呼声浪
      for (let i = 0; i < 4; i++) {
        playSfxNoise({ filterFreq: 1550, type: 'bandpass', q: 1.2, dur: 0.11, gain: 0.22, delay: i * 0.23 });
      }
      playSfxNoise({ filterFreq: 950, filterEnd: 2100, type: 'bandpass', q: 1.0, dur: 0.95, gain: 0.15, delay: 0.08 });
      return { padId: 'crowd_clap', hype };
    }
    if (id === 'mega_drop' || id === 'drop') {
      triggerBeatDrop({ buildBars: 2, dropBars: 8 });
      return { padId: 'mega_drop', hype };
    }
    return { padId: id, hype };
  }

  // ---------- 既有吧台与骰盅拟真 SFX（100% 保持原签名） ----------
  function triggerChampagnePopAndCheer() {
    boostHype(14);
    playSfxOsc({ freq: 165, freqEnd: 880, type: 'sine', dur: 0.085, gain: 0.42 });
    playSfxNoise({ filterFreq: 3800, filterEnd: 6800, type: 'highpass', q: 0.9, dur: 0.72, gain: 0.18, delay: 0.05 });
    const fanfare = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < fanfare.length; i++) {
      playSfxOsc({ freq: fanfare[i], type: 'triangle', dur: 0.62, gain: 0.11, delay: 0.12 + i * 0.06 });
    }
    playSfxNoise({ filterFreq: 900, filterEnd: 1850, type: 'bandpass', q: 1.1, dur: 0.95, gain: 0.16, delay: 0.14 });
  }

  function triggerFlamingShotWhoosh() {
    playSfxNoise({ filterFreq: 240, filterEnd: 1650, type: 'bandpass', q: 1.8, dur: 0.36, gain: 0.26 });
    playSfxOsc({ freq: 140, freqEnd: 62, type: 'triangle', dur: 0.24, gain: 0.22, delay: 0.02 });
    playSfxNoise({ filterFreq: 3400, filterEnd: 1800, type: 'highpass', q: 1.2, dur: 0.22, gain: 0.12, delay: 0.12 });
  }

  function triggerGlassClink() {
    const jitter = 0.95 + Math.random() * 0.10;
    playSfxOsc({ freq: 2340 * jitter, type: 'sine', dur: 0.26, gain: 0.16 });
    playSfxOsc({ freq: 3520 * jitter, type: 'sine', dur: 0.21, gain: 0.11, delay: 0.015 });
  }

  function triggerDiceRattle(intensity = 1) {
    const hits = Math.max(5, Math.min(10, Math.round(6 + Number(intensity || 1) * 3)));
    for (let i = 0; i < hits; i++) {
      const d = i * 0.036 + Math.random() * 0.014;
      const pitch = 1450 + Math.random() * 1450;
      playSfxOsc({ freq: pitch, freqEnd: pitch * 0.72, type: 'triangle', dur: 0.028, gain: 0.09, delay: d });
      playSfxNoise({ filterFreq: 2400, type: 'bandpass', q: 2.2, dur: 0.026, gain: 0.06, delay: d });
    }
  }

  function triggerDiceCupSlam() {
    playSfxOsc({ freq: 122, freqEnd: 46, type: 'sine', dur: 0.14, gain: 0.34 });
    playSfxNoise({ filterFreq: 420, filterEnd: 180, type: 'lowpass', q: 1.0, dur: 0.10, gain: 0.20 });
    playSfxOsc({ freq: 2150, freqEnd: 1680, type: 'triangle', dur: 0.03, gain: 0.08, delay: 0.045 });
  }

  function triggerRevealDrumroll() {
    for (let i = 0; i < 12; i++) {
      const p = i / 11;
      playSfxNoise({
        filterFreq: 1300 + p * 800,
        type: 'bandpass',
        q: 1.5,
        dur: 0.045,
        gain: 0.06 + p * 0.15,
        delay: i * 0.052,
      });
    }
    playSfxOsc({ freq: 140, freqEnd: 44, type: 'sine', dur: 0.34, gain: 0.38, delay: 0.64 });
    playSfxNoise({ filterFreq: 4600, type: 'highpass', q: 0.8, dur: 0.48, gain: 0.18, delay: 0.64 });
  }

  // ---------- 60FPS 滚动波形、VU 表与联机快照 ----------
  function getDeckWaveformSamples(deckKey, numBars = 88) {
    const d = decks[normalizeDeckKey(deckKey)];
    const t = nowSec();
    advanceDeckClock(d, t);
    const count = Math.max(16, Math.min(240, Math.floor(Number(numBars) || 88)));
    const profile = TRACK_WAVEFORM_PROFILES[d.track.id] || TRACK_WAVEFORM_PROFILES.savaya_edm;
    // 以中心红线 playheadBeat 为锚点，向左右各展开 8 拍（共 16 拍 = 64 个 16 分音符）
    const playheadStep = d.beatAccum * 4;
    const spanSteps = 32; // 左右各 16 步 = 4 拍，清晰看见节拍栅格与滚动物态！
    const samples = new Array(count);
    const eqLowMul = clamp(1 + d.eqLow * 0.55, 0.12, 1.35);
    const eqMidMul = clamp(1 + d.eqMid * 0.50, 0.12, 1.35);
    const eqHighMul = clamp(1 + d.eqHigh * 0.50, 0.12, 1.35);

    for (let i = 0; i < count; i++) {
      const frac = i / (count - 1) - 0.5; // -0.5 .. +0.5
      const rawStep = playheadStep + frac * spanSteps;
      const idx = ((Math.floor(rawStep) % 64) + 64) % 64;
      const cell = profile[idx];
      const subFrac = rawStep - Math.floor(rawStep);
      const shaped = cell.amp * (0.76 + 0.24 * Math.sin(subFrac * Math.PI));
      samples[i] = {
        amp: clamp(shaped * (0.35 + d.volume * 0.65), 0.05, 1.0),
        low: clamp(cell.low * eqLowMul, 0.04, 1.0),
        mid: clamp(cell.mid * eqMidMul, 0.04, 1.0),
        high: clamp(cell.high * eqHighMul, 0.04, 1.0),
        isBeat: cell.isBeat && subFrac < 0.28,
        isBar: cell.isBar && subFrac < 0.28,
      };
    }

    return {
      deckId: d.id,
      trackId: d.track.id,
      samples,
      playheadBeat: d.beatAccum,
      loopBeats: d.loopBeats,
      playing: d.playing,
      platterAngle: d.platterAngle,
      meter: d.meter,
      effectiveBpm: getDeckEffectiveBpm(d),
    };
  }

  function getDeckMeter(deckKey) {
    const d = decks[normalizeDeckKey(deckKey)];
    advanceDeckClock(d, nowSec());
    return d.meter;
  }

  function serializeDeckSnapshot(d) {
    return {
      id: d.id,
      trackId: d.track.id,
      trackTitle: d.track.title,
      shortTitle: d.track.shortTitle,
      genre: d.track.genre,
      musicalKey: d.track.musicalKey,
      accentHex: d.track.accentHex,
      baseBpm: d.track.bpm,
      effectiveBpm: Number(getDeckEffectiveBpm(d).toFixed(1)),
      tempoRate: Number(d.tempoRate.toFixed(4)),
      playing: d.playing,
      eqLow: Number(d.eqLow.toFixed(3)),
      eqMid: Number(d.eqMid.toFixed(3)),
      eqHigh: Number(d.eqHigh.toFixed(3)),
      filter: Number(d.filter.toFixed(3)),
      volume: Number(d.volume.toFixed(3)),
      loopBeats: d.loopBeats,
      platterAngle: d.platterAngle,
      meter: Number(d.meter.toFixed(3)),
    };
  }

  function getMixerSnapshot() {
    const t = nowSec();
    advanceDeckClock(decks.A, t);
    advanceDeckClock(decks.B, t);
    updateHypeDecay(t);
    const activeFxMode = fxState.riser
      ? 'riser'
      : fxState.stutter
        ? 'stutter'
        : fxState.echo
          ? 'echo'
          : fxState.reverb
            ? 'reverb'
            : 'none';
    return {
      deckA: serializeDeckSnapshot(decks.A),
      deckB: serializeDeckSnapshot(decks.B),
      crossfader: Number(crossfader.toFixed(3)),
      fxState: { ...fxState },
      fxMode: activeFxMode,
      fxWet: activeFxMode === 'none' ? 0 : 1,
      hype: Math.round(hype),
      primaryTrackId: getPrimaryDeck().track.id,
    };
  }

  function applyRemoteDjSnapshot(msg = {}) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.trackId && TRACK_DEFS[msg.trackId]) {
      const targetDeck = normalizeDeckKey(msg.deck || 'A');
      loadDeckTrack(targetDeck, msg.trackId);
      if (!decks.A.playing && !decks.B.playing) setDeckPlaying(targetDeck, true);
    }
    const mx = msg.mixer && typeof msg.mixer === 'object' ? msg.mixer : msg;
    if (mx) {
      for (const [key, src] of [['A', mx.deckA], ['B', mx.deckB]]) {
        if (!src || typeof src !== 'object') continue;
        const d = decks[key];
        if (src.trackId && TRACK_DEFS[src.trackId] && d.track.id !== src.trackId) {
          loadDeckTrack(key, src.trackId);
        }
        if (typeof src.playing === 'boolean' && d.playing !== src.playing) {
          setDeckPlaying(key, src.playing);
        }
        if (Number.isFinite(Number(src.tempoRate))) d.tempoRate = clamp(Number(src.tempoRate), 0.88, 1.12);
        if (Number.isFinite(Number(src.eqLow))) d.eqLow = clamp(Number(src.eqLow), -1, 1);
        if (Number.isFinite(Number(src.eqMid))) d.eqMid = clamp(Number(src.eqMid), -1, 1);
        if (Number.isFinite(Number(src.eqHigh))) d.eqHigh = clamp(Number(src.eqHigh), -1, 1);
        if (Number.isFinite(Number(src.filter))) d.filter = clamp(Number(src.filter), -1, 1);
        if (Number.isFinite(Number(src.volume))) d.volume = clamp(Number(src.volume), 0, 1);
        if (Number.isFinite(Number(src.loopBeats))) {
          d.loopBeats = Math.max(0, Number(src.loopBeats));
          d.loopLenSteps = d.loopBeats > 0 ? Math.max(2, Math.round(d.loopBeats * 4)) : 0;
        }
        syncDeckAudioParams(d);
      }
      if (mx.crossfader !== undefined && mx.crossfader !== null && Number.isFinite(Number(mx.crossfader))) {
        crossfader = clamp(Number(mx.crossfader), -1, 1);
        syncDeckAudioParams(decks.A);
        syncDeckAudioParams(decks.B);
      }
      if (mx.fxState && typeof mx.fxState === 'object') {
        for (const k of ['echo', 'stutter', 'reverb', 'riser']) {
          if (typeof mx.fxState[k] === 'boolean') fxState[k] = mx.fxState[k];
        }
        syncMasterFxParams();
      } else if (typeof mx.fxMode === 'string') {
        for (const k of ['echo', 'stutter', 'reverb', 'riser']) {
          fxState[k] = mx.fxMode === k && (mx.fxWet === undefined || Number(mx.fxWet) > 0);
        }
        syncMasterFxParams();
      }
      if (mx.hype !== undefined && mx.hype !== null && Number.isFinite(Number(mx.hype))) {
        hype = clamp(Number(mx.hype), 0, 100);
      }
    }
    if (msg.action === 'scratch' || msg.scratch) {
      const scDeck = normalizeDeckKey(msg.deck || msg.scratch?.deck || 'A');
      const scVel = Number(msg.velocity ?? msg.scratch?.velocity ?? 1.8);
      scratchDeck(scDeck, scVel);
    }
    if (msg.padId) {
      triggerPad(msg.padId);
    } else if (msg.fxType) {
      const fx = String(msg.fxType).toLowerCase();
      if (fx === 'drop') triggerBeatDrop({ buildBars: 2, dropBars: 8 });
      else if (fx === 'airhorn' || fx === 'horn') triggerAirhorn();
      else if (fx === 'pyro') triggerPad('pyro_boom');
      else if (fx === 'lasers' || fx === 'laser') triggerPad('laser_zap');
    }
  }

  // ---------- 公共控制 API（向下兼容 + 双碟扩展） ----------
  function setTrack(trackId, deckKey = 'A') {
    return loadDeckTrack(deckKey, trackId);
  }

  function setMuted(flag) {
    isMuted = Boolean(flag);
    _beatState.muted = isMuted;
    syncSequencer();
    applyGainState();
  }

  function toggleMuted() {
    setMuted(!isMuted);
    return isMuted;
  }

  function setVolume(v) {
    userVolume = clamp(Number(v) || 0, 0, 1);
    _beatState.volume = userVolume;
    applyGainState();
  }

  function setForceFullGain(flag) {
    forceFullGain = Boolean(flag);
    syncSequencer();
    applyGainState();
  }

  function updateSpatial(playerWorldPos, customCenter = null) {
    const previous = spatialGain;
    const ctr = customCenter || islandCenter || DEFAULT_ISLAND_CENTER;
    if (!playerWorldPos || !Number.isFinite(playerWorldPos.x) || !Number.isFinite(playerWorldPos.z)) {
      spatialGain = 0;
    } else {
      const dist = Math.hypot(playerWorldPos.x - ctr.x, playerWorldPos.z - ctr.z);
      if (dist <= 115) {
        spatialGain = 1.0;
      } else if (dist >= 290) {
        spatialGain = 0.0;
      } else {
        const u = (dist - 115) / (290 - 115);
        spatialGain = 0.5 * (1 + Math.cos(u * Math.PI));
      }
    }
    _beatState.spatialGain = forceFullGain ? 1.0 : spatialGain;
    const level = getClubMusicLevel?.() ?? 1;
    // The main audio device may have unlocked during the loading screen,
    // before the island received its first gesture.
    if (_beatState.spatialGain >= 0.015 && !unlocked && !ac && getPlaybackContext) unlockAudio();
    if (level !== musicLevel || (!forceFullGain && previous !== spatialGain)) {
      musicLevel = level;
      syncSequencer();
      applyGainState();
    }
    return _beatState.spatialGain;
  }

  function getBeatState() {
    const t = nowSec();
    advanceDeckClock(decks.A, t);
    advanceDeckClock(decks.B, t);
    updateHypeDecay(t);

    const primary = getPrimaryDeck();
    const totalBeats = primary.beatAccum;
    const beatPhase = ((totalBeats % 1) + 1) % 1;
    const barIndex = Math.floor(totalBeats / 4);
    const stepIndex = ((Math.floor(totalBeats * 4) % 16) + 16) % 16;

    const isBuildingUp =
      fxState.riser || (buildStartSec >= 0 && t >= buildStartSec && t < buildStartSec + buildDurationSec);
    const buildProgress =
      buildStartSec >= 0 && t >= buildStartSec && t < buildStartSec + buildDurationSec
        ? clamp((t - buildStartSec) / Math.max(0.1, buildDurationSec), 0, 1)
        : fxState.riser
          ? clamp((t - Math.max(0, riserStartSec)) / 4.0, 0, 1)
          : 0;
    const isDropping = dropStartSec >= 0 && t >= dropStartSec && t < dropStartSec + dropDurationSec;

    let dropIntensity = 0;
    if (isDropping) {
      const elapsedDrop = t - dropStartSec;
      dropIntensity = clamp((dropDurationSec - elapsedDrop) / 1.4, 0, 1);
    }

    const anyPlaying = decks.A.playing || decks.B.playing;
    const rawKick = !anyPlaying
      ? 0
      : isBuildingUp
        ? Math.pow(1 - ((beatPhase * 2) % 1), 3.0) * (0.35 + buildProgress * 0.55)
        : Math.pow(1 - beatPhase, 3.4);
    const hypeBoost = 0.85 + (hype / 100) * 0.40;
    const kickPulse = clamp(rawKick * (isDropping ? 1.25 : 1.0) * hypeBoost, 0, 1);

    _beatState.beatPhase = beatPhase;
    _beatState.barIndex = barIndex;
    _beatState.stepIndex = stepIndex;
    _beatState.kickPulse = kickPulse;
    _beatState.dropIntensity = dropIntensity;
    _beatState.isBuildingUp = isBuildingUp;
    _beatState.isDropping = isDropping;
    _beatState.buildProgress = buildProgress;
    _beatState.trackId = primary.track.id;
    _beatState.trackTitle = primary.track.title;
    _beatState.bpm = Number(getDeckEffectiveBpm(primary).toFixed(1));
    _beatState.muted = isMuted;
    _beatState.volume = userVolume;
    _beatState.spatialGain = forceFullGain ? 1.0 : spatialGain;
    _beatState.unlocked = unlocked;
    _beatState.hype = Math.round(hype);
    _beatState.crossfader = Number(crossfader.toFixed(3));
    _beatState.activeDeckId = primary.id;
    _beatState.fxState = { ...fxState };
    _beatState.deckA = serializeDeckSnapshot(decks.A);
    _beatState.deckB = serializeDeckSnapshot(decks.B);
    return _beatState;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    syncSequencer();
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
    }
    masterGain?.disconnect();
    echoFeedback?.disconnect();
    if (!getPlaybackContext && ac && typeof ac.close === 'function') {
      try {
        ac.close();
      } catch {
        /* ignore */
      }
    }
    ac = null;
    masterGain = null;
    masterMixBus = null;
    masterGateGain = null;
    spatialFilter = null;
    sfxBus = null;
    noiseBuf = null;
    echoSend = null;
    echoDelay = null;
    echoFeedback = null;
    reverbSend = null;
    reverbConv = null;
    decks.A.nodes = null;
    decks.B.nodes = null;
  }

  return {
    // 既有 API（100% 兼容）
    setTrack,
    getTrackId: () => getPrimaryDeck().track.id,
    getTracks: () => Object.values(TRACK_DEFS),
    setMuted,
    toggleMuted,
    isMuted: () => isMuted,
    setVolume,
    setForceFullGain,
    unlockAudio,
    updateSpatial,
    getBeatState,
    triggerBeatDrop,
    triggerAirhorn,
    triggerChampagnePopAndCheer,
    triggerFlamingShotWhoosh,
    triggerGlassClink,
    triggerDiceRattle,
    triggerDiceCupSlam,
    triggerRevealDrumroll,
    getLastDropTime: () => lastDropTriggeredSec,
    // Club 2.1 双碟 DJ 模拟器 DSP API
    loadDeckTrack,
    setDeckPlaying,
    toggleDeckPlay,
    cueDeck,
    setDeckTempo,
    syncDeck,
    setDeckEq,
    setDeckFilter,
    setDeckVolume,
    setDeckLoop,
    scratchDeck,
    setCrossfader,
    setMasterFx,
    triggerPad,
    getDeckWaveformSamples,
    getDeckMeter,
    getHype: () => Math.round(hype),
    getMixerSnapshot,
    applyRemoteDjSnapshot,
    dispose,
  };
}

export default createBarClubMusicEngine;
