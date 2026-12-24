// The render loop: every frame it reads the audio, builds the `frame` object and hands it to the active effect.
// See CONTRIBUTING.md for everything that is in `frame`.
import { Analyzer } from "./analyzer.js";
import { BeatDetector } from "./beat.js";
import { ShaderRunner } from "./gl.js";

export class Loop {
  constructor({ canvas2d, canvasGl, onError }) {
    this.canvas2d = canvas2d;
    this.ctx = canvas2d.getContext("2d");
    this.canvasGl = canvasGl;
    this.shader = null;
    this.onError = onError;
    this.source = null;
    this.effect = null;
    this.state = {};
    this.values = {};
    this.theme = null;
    this.sensitivity = 1;
    this.beat = new BeatDetector();
    this.beatPulse = 0;
    this.start = performance.now();
    this.last = this.start;
    this.fps = 0;
    this.silent = new Float32Array(2048);
    this.running = false;
    new ResizeObserver(() => this.resize()).observe(canvas2d.parentElement);
    this.resize();
  }

  setSource(source) {
    this.source = source;
    const a = source.analyser;
    this.analyzer = new Analyzer(source.context.sampleRate, a.fftSize);
    this.freq = new Float32Array(a.frequencyBinCount);
    this.wave = new Float32Array(a.fftSize);
    this.beat = new BeatDetector();
  }

  /** Switches to another effect. Each effect gets a fresh `frame.state` object. */
  setEffect(effect, values) {
    this.effect = effect;
    this.values = values;
    this.state = {};
    const isShader = effect.type === "shader";
    this.canvas2d.hidden = isShader;
    this.canvasGl.hidden = !isShader;
    if (isShader) {
      if (!this.shader) this.shader = new ShaderRunner(this.canvasGl);
      this.shader.setEffect(effect);
      this.resize();
    } else {
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.fillStyle = this.theme?.colors.background || "#000";
      this.ctx.fillRect(0, 0, this.canvas2d.width, this.canvas2d.height);
      this.runSetup = true;
    }
  }

  resize() {
    const box = this.canvas2d.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.width = Math.max(1, Math.round(box.width));
    this.height = Math.max(1, Math.round(box.height));
    for (const c of [this.canvas2d, this.canvasGl]) {
      c.width = Math.round(this.width * dpr);
      c.height = Math.round(this.height * dpr);
    }
    if (this.shader) this.shader.resize(this.canvasGl.width, this.canvasGl.height);
    if (this.effect && this.effect.type !== "shader") this.runSetup = true;
  }

  run() {
    if (this.running) return;
    this.running = true;
    const tick = (now) => {
      if (!this.running) return;
      requestAnimationFrame(tick);
      this.step(now);
    };
    requestAnimationFrame(tick);
  }

  step(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (dt > 0) this.fps += (1 / dt - this.fps) * 0.05;
    const time = (now - this.start) / 1000;

    let levels = { spectrum: new Float32Array(64), bass: 0, mid: 0, treble: 0, volume: 0 };
    let wave = this.silent, beat = { beat: false, strength: 0, bpm: 0 };
    if (this.source && this.analyzer) {
      this.source.analyser.getFloatFrequencyData(this.freq);
      this.source.analyser.getFloatTimeDomainData(this.wave);
      levels = this.analyzer.process(this.freq, this.wave, dt, this.sensitivity);
      beat = this.beat.update(this.analyzer.bassMagnitudes(), time, this.sensitivity);
      wave = this.wave;
    }
    this.beatPulse = beat.beat ? 1 : this.beatPulse * Math.pow(0.02, dt * 3);

    const frame = {
      width: this.width,
      height: this.height,
      time,
      dt,
      spectrum: levels.spectrum,
      waveform: wave,
      bass: levels.bass,
      mid: levels.mid,
      treble: levels.treble,
      volume: levels.volume,
      beat: beat.beat,
      beatStrength: beat.strength,
      beatPulse: this.beatPulse,
      bpm: beat.bpm,
      colors: this.theme.colors,
      color: this.theme.color,
      settings: this.values,
      state: this.state,
    };
    this.lastFrame = frame;
    if (!this.effect) return;

    try {
      if (this.effect.type === "shader") {
        this.shader.draw(frame, this.values, this.theme);
        return;
      }
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      if (this.runSetup) {
        this.runSetup = false;
        ctx.globalAlpha = 1;
        ctx.fillStyle = frame.colors.background;
        ctx.fillRect(0, 0, frame.width, frame.height);
        this.effect.setup?.(ctx, frame);
      }
      // clear, or leave a trail when the effect sets `fade`
      ctx.save();
      ctx.globalAlpha = 1 - (this.effect.fade || 0);
      ctx.fillStyle = frame.colors.background;
      ctx.fillRect(0, 0, frame.width, frame.height);
      ctx.restore();
      ctx.save();
      this.effect.draw(ctx, frame);
      ctx.restore();
    } catch (err) {
      const effect = this.effect;
      this.effect = null;
      this.onError?.(effect, err);
    }
  }
}
