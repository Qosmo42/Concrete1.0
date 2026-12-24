// Audio sources. Each one ends in an AnalyserNode the analyzer reads from.
//   system – everything your computer plays (desktop app on Windows: WASAPI loopback;
//            in Chrome: share a screen or tab and tick "Share system audio")
//   input  – a microphone or line-in; on Linux the "Monitor of …" input is your system audio
//   files  – your own music files or a whole folder (mp3, m4a, ogg, wav, flac …), played by loopscope itself
//   demo   – a built-in drum loop, silent, so you can write effects without any music playing
// Nothing is recorded, saved or sent anywhere. Captured system or input sound is never played back.

export const SOURCES = {
  system: "System audio",
  files: "Music files",
  input: "Input device",
  demo: "Demo signal",
};

const FFT_SIZE = 4096;

/** Opens a source. Returns { analyser, context, label, stop() }. Throws an Error with a readable message. */
export async function openSource(kind, { deviceId = "", files = null } = {}) {
  const context = new AudioContext({ latencyHint: "interactive" });
  const analyser = context.createAnalyser();
  analyser.fftSize = FFT_SIZE;
  analyser.smoothingTimeConstant = 0; // smoothing happens in the analyzer, per band
  let stopExtra = () => {};
  let player = null;
  let label = SOURCES[kind] || kind;

  try {
    if (kind === "system") {
      if (!navigator.mediaDevices?.getDisplayMedia) throw new Error("This browser cannot capture system audio. Use the desktop app or an input device.");
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      stream.getVideoTracks().forEach((t) => t.stop()); // only the sound is used
      if (!stream.getAudioTracks().length) throw new Error('No audio in the shared stream. When sharing, tick "Share system audio".');
      context.createMediaStreamSource(stream).connect(analyser);
      stopExtra = () => stream.getTracks().forEach((t) => t.stop());
    } else if (kind === "input") {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      label = stream.getAudioTracks()[0]?.label || label;
      context.createMediaStreamSource(stream).connect(analyser);
      stopExtra = () => stream.getTracks().forEach((t) => t.stop());
    } else if (kind === "files") {
      if (!files?.length) throw new Error("No music files chosen.");
      player = new FilePlayer(context, analyser, files);
      stopExtra = () => player.stop();
      label = `${files.length} music files`;
    } else if (kind === "demo") {
      stopExtra = startDemo(context, analyser);
    } else {
      throw new Error(`Unknown audio source "${kind}"`);
    }
  } catch (err) {
    context.close();
    if (err?.name === "NotAllowedError") throw new Error("Access to audio was denied.");
    throw err instanceof Error ? err : new Error(String(err));
  }

  // without a click first, browsers keep audio paused; it starts with the next click on the page
  context.resume();
  if (context.state !== "running") addEventListener("pointerdown", () => context.resume(), { once: true });
  return {
    analyser,
    context,
    label,
    player,
    stop() {
      stopExtra();
      context.close();
    },
  };
}

export const AUDIO_FILE = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i;

/**
 * Plays your own music files (or a whole folder) one after another and feeds them to the analyser.
 * Unlike the other sources, you hear this one: it goes to the speakers too.
 */
export class FilePlayer {
  constructor(context, analyser, files) {
    this.files = [...files].filter((f) => AUDIO_FILE.test(f.name)).sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name));
    if (!this.files.length) throw new Error("No music files found (mp3, m4a, ogg, opus, wav, flac).");
    this.audio = new Audio();
    this.audio.crossOrigin = "anonymous";
    const node = context.createMediaElementSource(this.audio);
    node.connect(analyser);
    node.connect(context.destination);
    this.index = 0;
    this.shuffle = false;
    this.onChange = () => {};
    this.audio.addEventListener("ended", () => this.next());
    this.audio.addEventListener("play", () => this.onChange());
    this.audio.addEventListener("pause", () => this.onChange());
    this.load(0);
  }

  get title() {
    return this.files[this.index].name.replace(/\.[^.]+$/, "");
  }

  get playing() {
    return !this.audio.paused;
  }

  load(i) {
    this.index = (i + this.files.length) % this.files.length;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(this.files[this.index]);
    this.audio.src = this.url;
    this.audio.play().catch(() => {});
    this.onChange();
  }

  next() {
    this.load(this.shuffle ? Math.floor(Math.random() * this.files.length) : this.index + 1);
  }

  previous() {
    if (this.audio.currentTime > 3) this.audio.currentTime = 0;
    else this.load(this.index - 1);
  }

  toggle() {
    if (this.audio.paused) this.audio.play().catch(() => {});
    else this.audio.pause();
  }

  stop() {
    this.audio.pause();
    this.audio.removeAttribute("src");
    if (this.url) URL.revokeObjectURL(this.url);
  }
}

/** Lists microphones and other inputs (names appear only after access was granted once). */
export async function listInputDevices() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === "audioinput").map((d) => ({ id: d.deviceId, label: d.label || "Input device" }));
}

// A small synthesized loop at 124 BPM: kick, clap, hi-hats, bass and a chord pad.
// It only feeds the analyser and is never connected to the speakers.
function startDemo(ctx, out) {
  const bus = ctx.createGain();
  bus.gain.value = 0.8;
  bus.connect(out);
  const bpm = 124, step = 60 / bpm / 4; // 16th notes
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const chords = [[220, 261.6, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 246.9, 329.6]];
  const bassNotes = [55, 49, 43.65, 49];

  const env = (node, t, peak, attack, decay) => {
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(peak, t + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  };
  const kick = (t) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    env(g, t, 1, 0.003, 0.28);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + 0.35);
  };
  const hiss = (t, freq, peak, decay) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise;
    s.playbackRate.value = 0.5 + Math.random();
    f.type = "highpass";
    f.frequency.value = freq;
    env(g, t, peak, 0.002, decay);
    s.connect(f).connect(g).connect(bus);
    s.start(t, Math.random() * 0.5);
    s.stop(t + decay + 0.05);
  };
  const tone = (t, freq, type, peak, len, cutoff) => {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    f.type = "lowpass";
    f.frequency.value = cutoff;
    env(g, t, peak, 0.02, len);
    o.connect(f).connect(g).connect(bus);
    o.start(t);
    o.stop(t + len + 0.1);
  };

  let next = ctx.currentTime + 0.1, n = 0;
  const timer = setInterval(() => {
    while (next < ctx.currentTime + 0.2) {
      const s = n % 16, bar = Math.floor(n / 16) % 4;
      if (s % 4 === 0) kick(next);
      if (s === 4 || s === 12) hiss(next, 1200, 0.5, 0.18);
      if (s % 2 === 1) hiss(next, 7000, 0.18, 0.05);
      if (s === 0 || s === 6 || s === 10) tone(next, bassNotes[bar], "sawtooth", 0.35, step * 2.5, 400);
      if (s === 0) chords[bar].forEach((f) => tone(next, f, "triangle", 0.06, step * 15, 2400));
      next += step;
      n++;
    }
  }, 50);
  return () => clearInterval(timer);
}
