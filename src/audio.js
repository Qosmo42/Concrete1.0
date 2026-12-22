/**
 * 圣诞节氛围背景音乐与星光音效引擎（零外部音频依赖，离线/线上 100% 可播）
 *
 * 采用动漫八音盒 + 钢片琴 (Celesta) + 温暖弦乐铺底 + 轻柔雪橇铃声，
 * 搭配程序化大厅混响，循环演奏 3 首经典西式圣诞名曲：
 * 1. 《铃儿响叮当 · Jingle Bells》
 * 2. 《祝你圣诞快乐 · We Wish You a Merry Christmas》
 * 3. 《平安夜 · Silent Night》
 */

const NOTE_FREQ = {
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, 'F#4': 369.99, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, 'F#5': 739.99, G5: 783.99, A5: 880.0, B5: 987.77,
  C6: 1046.5, D6: 1174.66, E6: 1318.51, F6: 1396.91, G6: 1567.98,
};

const CHORDS = {
  C: ['C3', 'G3', 'C4', 'E4'],
  F: ['F3', 'C4', 'F4', 'A4'],
  G: ['G3', 'B3', 'D4', 'G4'],
  G7: ['G3', 'B3', 'D4', 'F4'],
  Am: ['A3', 'E4', 'A4', 'C5'],
  Dm: ['D3', 'A3', 'D4', 'F4'],
  D7: ['D3', 'A3', 'D4', 'F#4'],
};

const CHRISTMAS_TRACKS = [
  {
    id: 'jingle-bells',
    title: '铃儿响叮当 · Jingle Bells',
    beatSec: 0.44,
    sleighBells: true,
    events: [
      // [note, beats, chordName?]
      ['E5', 1, 'C'], ['E5', 1], ['E5', 2],
      ['E5', 1, 'C'], ['E5', 1], ['E5', 2],
      ['E5', 1, 'C'], ['G5', 1], ['C5', 1.5], ['D5', 0.5],
      ['E5', 4, 'C'],

      ['F5', 1, 'F'], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
      ['F5', 1, 'C'], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
      ['E5', 1, 'D7'], ['D5', 1], ['D5', 1], ['E5', 1],
      ['D5', 2, 'G7'], ['G5', 2],

      ['E5', 1, 'C'], ['E5', 1], ['E5', 2],
      ['E5', 1, 'C'], ['E5', 1], ['E5', 2],
      ['E5', 1, 'C'], ['G5', 1], ['C5', 1.5], ['D5', 0.5],
      ['E5', 4, 'C'],

      ['F5', 1, 'F'], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
      ['F5', 1, 'C'], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
      ['G5', 1, 'G7'], ['G5', 1], ['F5', 1], ['D5', 1],
      ['C5', 3.5, 'C'], [null, 1.5],
    ],
  },
  {
    id: 'merry-christmas',
    title: '祝你圣诞快乐 · Merry Christmas',
    beatSec: 0.42,
    sleighBells: true,
    events: [
      ['G4', 1],
      ['C5', 1, 'C'], ['C5', 0.5], ['D5', 0.5], ['C5', 0.5], ['B4', 0.5],
      ['A4', 1, 'F'], ['A4', 1], ['A4', 1],
      ['D5', 1, 'G7'], ['D5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 0.5],
      ['B4', 1, 'G'], ['G4', 1], ['G4', 1],
      ['E5', 1, 'C'], ['E5', 0.5], ['F5', 0.5], ['E5', 0.5], ['D5', 0.5],
      ['C5', 1, 'Am'], ['A4', 1], ['G4', 0.5], ['G4', 0.5],
      ['A4', 1, 'Dm'], ['D5', 1], ['B4', 1, 'G7'],
      ['C5', 2, 'C'], ['G4', 1],

      ['C5', 1, 'C'], ['C5', 1], ['C5', 1],
      ['B4', 2, 'G'], ['B4', 1],
      ['C5', 1, 'Am'], ['B4', 1], ['A4', 1, 'D7'],
      ['G4', 2, 'G'], ['D5', 1],
      ['E5', 1, 'C'], ['D5', 1], ['C5', 1],
      ['G5', 1, 'G'], ['G4', 1], ['G4', 0.5], ['G4', 0.5],
      ['A4', 1, 'F'], ['D5', 1], ['B4', 1, 'G7'],
      ['C5', 3, 'C'], [null, 1.5],
    ],
  },
  {
    id: 'silent-night',
    title: '平安夜 · Silent Night',
    beatSec: 0.62,
    sleighBells: false,
    events: [
      ['G5', 1.5, 'C'], ['A5', 0.5], ['G5', 1],
      ['E5', 3, 'C'],
      ['G5', 1.5, 'C'], ['A5', 0.5], ['G5', 1],
      ['E5', 3, 'C'],
      ['D6', 2, 'G7'], ['D6', 1],
      ['B5', 3, 'G7'],
      ['C6', 2, 'C'], ['C6', 1],
      ['G5', 3, 'C'],

      ['A5', 2, 'F'], ['A5', 1],
      ['C6', 1.5, 'F'], ['B5', 0.5], ['A5', 1],
      ['G5', 1.5, 'C'], ['A5', 0.5], ['G5', 1],
      ['E5', 3, 'C'],
      ['A5', 2, 'F'], ['A5', 1],
      ['C6', 1.5, 'F'], ['B5', 0.5], ['A5', 1],
      ['G5', 1.5, 'C'], ['A5', 0.5], ['G5', 1],
      ['E5', 3, 'C'],

      ['D6', 2, 'G7'], ['D6', 1],
      ['F6', 1.5, 'G7'], ['D6', 0.5], ['B5', 1],
      ['C6', 3, 'C'],
      ['E6', 3, 'C'],
      ['C6', 1, 'C'], ['G5', 1], ['E5', 1],
      ['G5', 1.5, 'G7'], ['F5', 0.5], ['D5', 1],
      ['C5', 4.5, 'C'], [null, 1.5],
    ],
  },
];

export class ChimeAudioEngine {
  constructor() {
    this.enabled = false;
    this.userExplicitlyMuted = false;
    this.ctx = null;
    this.masterGain = null;
    this.reverbNode = null;
    this.noiseBuffer = null;

    this.trackIndex = 0;
    this.eventIndex = 0;
    this.nextNoteTime = 0;
    this.schedulerId = null;
    this.onTrackChange = null;

    this.lastStepIndex = -1;
    this.scale = [
      523.25, 587.33, 659.25, 783.99, 880.0,
      1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0,
    ];
  }

  getCurrentTrack() {
    return CHRISTMAS_TRACKS[this.trackIndex];
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();

      // 总输出母线（柔滑压缩 + 主音量淡入淡出）
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-16, this.ctx.currentTime);
      comp.ratio.setValueAtTime(3.2, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);

      // 温暖音乐厅混响（程序化立体声脉冲响应）
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this._createReverbImpulse(2.3, 2.8);

      const dryGain = this.ctx.createGain();
      dryGain.gain.value = 0.78;
      const wetGain = this.ctx.createGain();
      wetGain.gain.value = 0.36;

      this.dryBus = this.ctx.createGain();
      this.dryBus.connect(dryGain);
      this.dryBus.connect(this.reverbNode);
      dryGain.connect(this.masterGain);
      this.reverbNode.connect(wetGain);
      wetGain.connect(this.masterGain);

      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);

      this.noiseBuffer = this._createSleighNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      return this.ctx.resume();
    }
    return Promise.resolve();
  }

  _createReverbImpulse(durationSec, decay) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * durationSec);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.6;
      }
    }
    return buf;
  }

  _createSleighNoiseBuffer() {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * 0.14);
    const buf = this.ctx.createBuffer(1, len, rate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
    }
    return buf;
  }

  /** 开启背景音乐与全部音效 */
  async start(fromAutoGesture = false) {
    if (fromAutoGesture && this.userExplicitlyMuted) return false;
    if (this.enabled) return true;

    try {
      await this._ensureContext();
      if (this.ctx.state !== 'running') return false;

      this.enabled = true;
      this.userExplicitlyMuted = false;

      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.exponentialRampToValueAtTime(0.75, now + 0.45);

      this.nextNoteTime = now + 0.08;
      this._startScheduler();
      if (typeof this.onTrackChange === 'function') {
        this.onTrackChange(this.getCurrentTrack(), true);
      }
      return true;
    } catch {
      return false;
    }
  }

  /** 静音/停止背景音乐 */
  stop(explicitByUser = true) {
    if (explicitByUser) this.userExplicitlyMuted = true;
    this.enabled = false;
    this._stopScheduler();
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
    }
    if (typeof this.onTrackChange === 'function') {
      this.onTrackChange(this.getCurrentTrack(), false);
    }
  }

  /** 切换开关 */
  async toggle() {
    if (this.enabled) {
      this.stop(true);
      return false;
    }
    this.userExplicitlyMuted = false;
    return await this.start(false);
  }

  /** 切换下一首圣诞歌曲 */
  async nextTrack() {
    this.trackIndex = (this.trackIndex + 1) % CHRISTMAS_TRACKS.length;
    this.eventIndex = 0;
    if (!this.enabled) {
      this.userExplicitlyMuted = false;
      await this.start(false);
    } else if (this.ctx) {
      this.nextNoteTime = this.ctx.currentTime + 0.12;
      if (typeof this.onTrackChange === 'function') {
        this.onTrackChange(this.getCurrentTrack(), true);
      }
    }
    return this.getCurrentTrack();
  }

  _startScheduler() {
    this._stopScheduler();
    this.schedulerId = window.setInterval(() => this._scheduleAhead(), 60);
  }

  _stopScheduler() {
    if (this.schedulerId !== null) {
      clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  _scheduleAhead() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const lookahead = 0.22;

    while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
      const track = CHRISTMAS_TRACKS[this.trackIndex];
      const ev = track.events[this.eventIndex];
      const [noteName, beats, chordName] = ev;
      const dur = beats * track.beatSec;

      if (noteName && NOTE_FREQ[noteName]) {
        this._playCelestaNote(NOTE_FREQ[noteName], this.nextNoteTime, Math.max(0.45, dur * 1.45), 0.19);
      }

      if (chordName && CHORDS[chordName]) {
        this._playWarmChord(CHORDS[chordName], this.nextNoteTime, Math.max(1.1, dur * 2.2), 0.052);
        if (track.sleighBells) {
          this._playSleighBell(this.nextNoteTime, 0.036);
        }
      } else if (track.sleighBells && this.eventIndex % 2 === 1) {
        this._playSleighBell(this.nextNoteTime, 0.020);
      }

      this.nextNoteTime += dur;
      this.eventIndex += 1;

      if (this.eventIndex >= track.events.length) {
        this.eventIndex = 0;
        this.trackIndex = (this.trackIndex + 1) % CHRISTMAS_TRACKS.length;
        if (typeof this.onTrackChange === 'function') {
          this.onTrackChange(this.getCurrentTrack(), true);
        }
      }
    }
  }

  /** 动漫钢片琴 / 晶体八音盒主旋律音色 */
  _playCelestaNote(freq, startTime, duration, volume) {
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const osc3 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const overtoneGain = this.ctx.createGain();
    const bellGain = this.ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc3.type = 'sine';
    osc1.frequency.setValueAtTime(freq, startTime);
    osc2.frequency.setValueAtTime(freq * 2.0, startTime);
    osc3.frequency.setValueAtTime(freq * 3.0, startTime);

    overtoneGain.gain.setValueAtTime(0.18, startTime);
    bellGain.gain.setValueAtTime(0.06, startTime);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(0.28, duration * 0.4));

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.014);
    gain.gain.exponentialRampToValueAtTime(volume * 0.35, startTime + duration * 0.38);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc1.connect(gain);
    osc2.connect(overtoneGain);
    overtoneGain.connect(gain);
    osc3.connect(bellGain);
    bellGain.connect(gain);
    gain.connect(this.dryBus);

    osc1.start(startTime);
    osc2.start(startTime);
    osc3.start(startTime);
    osc1.stop(startTime + duration + 0.05);
    osc2.stop(startTime + duration + 0.05);
    osc3.stop(startTime + duration + 0.05);
  }

  /** 温暖竖琴分解和弦 + 柔和冬夜弦乐铺底 */
  _playWarmChord(noteNames, startTime, duration, volume) {
    noteNames.forEach((name, idx) => {
      const freq = NOTE_FREQ[name];
      if (!freq) return;
      const t = startTime + idx * 0.045;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1150, t);

      const noteVol = idx === 0 ? volume * 1.15 : volume * 0.78;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(noteVol, t + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.dryBus);

      osc.start(t);
      osc.stop(t + duration + 0.05);
    });
  }

  /** 细腻轻柔的圣诞雪橇银铃节拍 */
  _playSleighBell(startTime, volume) {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(6400 + Math.random() * 1200, startTime);
    band.Q.setValueAtTime(6.0, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.12);

    src.connect(band);
    band.connect(gain);
    gain.connect(this.dryBus);
    src.start(startTime);
  }

  resetSequence() {
    this.lastStepIndex = -1;
  }

  /** 圣诞树点亮进度伴随轻柔风铃闪音 */
  onIgnitionProgress(progress) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    if (progress < 0 || progress > 1.0) return;

    const totalSteps = 18;
    const stepIdx = Math.floor(progress * totalSteps);
    if (stepIdx > this.lastStepIndex && stepIdx < totalSteps) {
      this.lastStepIndex = stepIdx;
      const noteIndex = Math.min(
        this.scale.length - 1,
        Math.floor((stepIdx / totalSteps) * this.scale.length)
      );
      this.playSparkle(this.scale[noteIndex], 0.065, 0.9);
    }
  }

  /** 树顶星冠点亮或挂上新小纸条时的欢快星光琶音 */
  playClimaxChord() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    const now = this.ctx.currentTime;
    chord.forEach((freq, idx) => {
      this._playCelestaNote(freq, now + idx * 0.06, 1.5, 0.085);
    });
  }

  playSparkle(freq, gainLevel = 0.085, duration = 1.0) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    this._playCelestaNote(freq, this.ctx.currentTime, duration, gainLevel);
  }

  /** 远山世界烟花绽放时的柔和低频礼炮轰鸣 + 高频星火噼啪声 */
  playFireworkBurst() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // 1. 远距离低沉礼炮声
    const boomLen = Math.floor(this.ctx.sampleRate * 0.65);
    const buf = this.ctx.createBuffer(1, boomLen, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < boomLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.16));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(240, now);
    lp.frequency.exponentialRampToValueAtTime(55, now + 0.55);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.dryBus);
    src.start(now);

    // 2. 细腻碎星闪烁余韵
    [1318.51, 1567.98, 2093.0].forEach((f, idx) => {
      this._playCelestaNote(f, now + 0.08 + idx * 0.09, 0.7, 0.045);
    });
  }

  /** 光头强圣诞猎枪对着屏幕射击音效（清脆枪响 + 玻璃裂纹崩裂声） */
  playShotgunCrack() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;
    const out = this.dryBus || this.ctx.destination;

    // 1. 猎枪击发低频轰鸣
    const bangLen = Math.floor(this.ctx.sampleRate * 0.36);
    const bangBuf = this.ctx.createBuffer(1, bangLen, this.ctx.sampleRate);
    const bangData = bangBuf.getChannelData(0);
    for (let i = 0; i < bangLen; i++) {
      bangData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.075));
    }
    const bangSrc = this.ctx.createBufferSource();
    bangSrc.buffer = bangBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(980, now);
    lp.frequency.exponentialRampToValueAtTime(110, now + 0.32);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.45, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    bangSrc.connect(lp);
    lp.connect(bg);
    bg.connect(out);
    bangSrc.start(now);

    // 2. 屏幕玻璃受击碎裂高频脆响
    const crackLen = Math.floor(this.ctx.sampleRate * 0.24);
    const crackBuf = this.ctx.createBuffer(1, crackLen, this.ctx.sampleRate);
    const crackData = crackBuf.getChannelData(0);
    for (let i = 0; i < crackLen; i++) {
      const env = Math.exp(-i / (this.ctx.sampleRate * 0.045));
      crackData[i] = (Math.random() * 2 - 1) * env * (i % 19 < 7 ? 1.0 : 0.35);
    }
    const crackSrc = this.ctx.createBufferSource();
    crackSrc.buffer = crackBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2600, now + 0.025);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.32, now + 0.025);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    crackSrc.connect(hp);
    hp.connect(cg);
    cg.connect(out);
    crackSrc.start(now + 0.025);
  }
}
