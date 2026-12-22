/**
 * Procedural 160-second cinematic orchestral-electronic soundtrack via Web Audio API.
 * Features:
 *  - Warm stereo detuned string/pad choir
 *  - Expressive felt-piano / celesta melodic lead motif weaving through all 19 chapters
 *  - Deep breathing cello/sub-bass line
 *  - Crisp keynote pulse kick + delicate shaker/tick rhythm during driving chapters
 *  - Filtered noise risers & optical whooshes sweeping across every chapter transition
 *  - Chapter-authentic foley accents (keystrokes, mail chimes, radar pings, shutter click)
 *  - Live reactive energy envelope for audio-synced motion graphics
 *  - Stereo MediaStreamAudioDestinationNode & OfflineAudioContext renderer for MP4/WebM export
 */

interface ChordCue {
  start: number;
  end: number;
  freqs: number[];
  bass: number;
  cutoff: number;
  gain: number;
  arpRate?: number;
  pulseBpm?: number;
  melody?: number[]; // Hz sequence played across this chord
}

const CHORD_CUES: ChordCue[] = [
  // 00 Origin (0–8): quiet awe Cmaj9 with delicate high piano motif
  {
    start: 0.0,
    end: 8.0,
    freqs: [130.81, 196.0, 246.94, 293.66, 392.0],
    bass: 65.41,
    cutoff: 680,
    gain: 0.22,
    melody: [523.25, 587.33, 659.25, 783.99, 659.25, 523.25],
  },
  // 01 Search (8–17): momentum awakens Fmaj9 -> Cmaj7
  {
    start: 8.0,
    end: 12.5,
    freqs: [174.61, 220.0, 261.63, 329.63, 392.0],
    bass: 87.31,
    cutoff: 1050,
    gain: 0.25,
    arpRate: 0.24,
    pulseBpm: 96,
    melody: [659.25, 783.99, 880.0, 783.99],
  },
  {
    start: 12.5,
    end: 17.0,
    freqs: [130.81, 196.0, 246.94, 329.63, 493.88],
    bass: 65.41,
    cutoff: 1280,
    gain: 0.26,
    arpRate: 0.2,
    pulseBpm: 104,
    melody: [783.99, 987.77, 1046.5, 987.77],
  },
  // 02 Gmail (17–25): warm human intimacy Am9 -> Fmaj7
  {
    start: 17.0,
    end: 21.0,
    freqs: [110.0, 164.81, 246.94, 261.63, 329.63],
    bass: 55.0,
    cutoff: 960,
    gain: 0.24,
    arpRate: 0.28,
    pulseBpm: 96,
    melody: [659.25, 587.33, 523.25, 659.25],
  },
  {
    start: 21.0,
    end: 25.0,
    freqs: [174.61, 220.0, 261.63, 329.63, 440.0],
    bass: 87.31,
    cutoff: 1180,
    gain: 0.25,
    arpRate: 0.22,
    pulseBpm: 102,
    melody: [523.25, 659.25, 783.99, 880.0],
  },
  // 03 Maps (25–34): expansive orbital wonder Cmaj7 -> G6
  {
    start: 25.0,
    end: 29.5,
    freqs: [130.81, 196.0, 261.63, 329.63, 493.88],
    bass: 65.41,
    cutoff: 1380,
    gain: 0.26,
    arpRate: 0.22,
    pulseBpm: 108,
    melody: [783.99, 659.25, 1046.5, 987.77],
  },
  {
    start: 29.5,
    end: 34.0,
    freqs: [98.0, 196.0, 246.94, 329.63, 392.0],
    bass: 49.0,
    cutoff: 1520,
    gain: 0.27,
    arpRate: 0.2,
    pulseBpm: 112,
    melody: [987.77, 1174.66, 987.77, 783.99],
  },
  // 04 Translate (34–42): shimmering international voicing Em9 -> Cmaj9
  {
    start: 34.0,
    end: 38.0,
    freqs: [164.81, 246.94, 293.66, 369.99, 493.88],
    bass: 82.41,
    cutoff: 1380,
    gain: 0.26,
    arpRate: 0.21,
    pulseBpm: 108,
    melody: [739.99, 880.0, 987.77, 739.99],
  },
  {
    start: 38.0,
    end: 42.0,
    freqs: [130.81, 196.0, 261.63, 329.63, 440.0],
    bass: 65.41,
    cutoff: 1520,
    gain: 0.27,
    arpRate: 0.19,
    pulseBpm: 112,
    melody: [659.25, 783.99, 1046.5, 987.77],
  },
  // 05 YouTube (42–51): cinematic crimson lift Dm9 -> Bbmaj7
  {
    start: 42.0,
    end: 46.5,
    freqs: [146.83, 220.0, 261.63, 329.63, 440.0],
    bass: 73.42,
    cutoff: 1700,
    gain: 0.28,
    arpRate: 0.16,
    pulseBpm: 120,
    melody: [880.0, 783.99, 659.25, 880.0, 1046.5],
  },
  {
    start: 46.5,
    end: 51.0,
    freqs: [116.54, 174.61, 220.0, 293.66, 349.23],
    bass: 58.27,
    cutoff: 1850,
    gain: 0.29,
    arpRate: 0.15,
    pulseBpm: 120,
    melody: [932.33, 880.0, 698.46, 1174.66],
  },
  // 06 Chrome (51–59): sparkling precision Fmaj9 -> Em7
  {
    start: 51.0,
    end: 55.0,
    freqs: [174.61, 261.63, 329.63, 392.0, 523.25],
    bass: 87.31,
    cutoff: 1920,
    gain: 0.28,
    arpRate: 0.14,
    pulseBpm: 124,
    melody: [1046.5, 987.77, 783.99, 1046.5],
  },
  {
    start: 55.0,
    end: 59.0,
    freqs: [164.81, 246.94, 329.63, 392.0, 493.88],
    bass: 82.41,
    cutoff: 1980,
    gain: 0.28,
    arpRate: 0.14,
    pulseBpm: 124,
    melody: [987.77, 1174.66, 1318.5, 987.77],
  },
  // 07 Android (59–67): vibrant upbeat Em7 -> Cmaj9
  {
    start: 59.0,
    end: 63.0,
    freqs: [164.81, 246.94, 293.66, 392.0, 493.88],
    bass: 82.41,
    cutoff: 1680,
    gain: 0.27,
    arpRate: 0.17,
    pulseBpm: 118,
    melody: [783.99, 987.77, 783.99, 659.25],
  },
  {
    start: 63.0,
    end: 67.0,
    freqs: [130.81, 196.0, 261.63, 293.66, 392.0],
    bass: 65.41,
    cutoff: 1580,
    gain: 0.26,
    arpRate: 0.18,
    pulseBpm: 116,
    melody: [659.25, 783.99, 1046.5, 783.99],
  },
  // 08 Photos & Workspace (67–75): golden warm nostalgic Fmaj7 -> Am9
  {
    start: 67.0,
    end: 71.0,
    freqs: [174.61, 220.0, 261.63, 329.63, 440.0],
    bass: 87.31,
    cutoff: 1220,
    gain: 0.25,
    arpRate: 0.26,
    pulseBpm: 98,
    melody: [523.25, 659.25, 880.0, 659.25],
  },
  {
    start: 71.0,
    end: 75.0,
    freqs: [110.0, 164.81, 220.0, 261.63, 392.0],
    bass: 55.0,
    cutoff: 1360,
    gain: 0.26,
    arpRate: 0.23,
    pulseBpm: 104,
    melody: [783.99, 659.25, 587.33, 523.25],
  },
  // 09 Open Source (75–83): architectural pulse Gmaj7 -> Dmaj9
  {
    start: 75.0,
    end: 79.0,
    freqs: [196.0, 246.94, 293.66, 369.99, 440.0],
    bass: 98.0,
    cutoff: 1460,
    gain: 0.26,
    arpRate: 0.19,
    pulseBpm: 112,
    melody: [739.99, 880.0, 987.77, 880.0],
  },
  {
    start: 79.0,
    end: 83.0,
    freqs: [146.83, 220.0, 277.18, 329.63, 440.0],
    bass: 73.42,
    cutoff: 1580,
    gain: 0.27,
    arpRate: 0.18,
    pulseBpm: 116,
    melody: [659.25, 880.0, 1108.73, 987.77],
  },
  // 10 Cloud & TPU (83–91): monumental deep Dsus4 -> Em9
  {
    start: 83.0,
    end: 87.0,
    freqs: [146.83, 196.0, 220.0, 293.66, 392.0],
    bass: 73.42,
    cutoff: 1520,
    gain: 0.28,
    arpRate: 0.17,
    pulseBpm: 116,
    melody: [587.33, 783.99, 880.0, 783.99],
  },
  {
    start: 87.0,
    end: 91.0,
    freqs: [164.81, 246.94, 293.66, 369.99, 493.88],
    bass: 82.41,
    cutoff: 1680,
    gain: 0.28,
    arpRate: 0.16,
    pulseBpm: 120,
    melody: [739.99, 987.77, 1174.66, 987.77],
  },
  // 11 Pixel (91–100): sleek sculptural Cmaj9#11 -> D6add9
  {
    start: 91.0,
    end: 95.5,
    freqs: [130.81, 196.0, 246.94, 293.66, 369.99],
    bass: 65.41,
    cutoff: 1740,
    gain: 0.28,
    arpRate: 0.19,
    pulseBpm: 116,
    melody: [739.99, 659.25, 783.99, 987.77],
  },
  {
    start: 95.5,
    end: 100.0,
    freqs: [146.83, 220.0, 246.94, 329.63, 440.0],
    bass: 73.42,
    cutoff: 1860,
    gain: 0.29,
    arpRate: 0.17,
    pulseBpm: 118,
    melody: [880.0, 987.77, 1174.66, 880.0],
  },
  // 12 Ambient Home / Nest (100–108): calm warm felt-piano Fmaj9 -> Cmaj7
  {
    start: 100.0,
    end: 104.0,
    freqs: [174.61, 220.0, 261.63, 329.63, 392.0],
    bass: 87.31,
    cutoff: 1160,
    gain: 0.24,
    arpRate: 0.28,
    pulseBpm: 94,
    melody: [659.25, 587.33, 523.25, 659.25],
  },
  {
    start: 104.0,
    end: 108.0,
    freqs: [130.81, 196.0, 246.94, 329.63, 392.0],
    bass: 65.41,
    cutoff: 1260,
    gain: 0.25,
    arpRate: 0.24,
    pulseBpm: 100,
    melody: [523.25, 659.25, 783.99, 659.25],
  },
  // 13 Waymo (108–116): nocturnal sonar Em11 -> Cmaj9
  {
    start: 108.0,
    end: 112.0,
    freqs: [164.81, 220.0, 293.66, 392.0, 493.88],
    bass: 82.41,
    cutoff: 1480,
    gain: 0.27,
    arpRate: 0.2,
    pulseBpm: 112,
    melody: [783.99, 659.25, 987.77, 783.99],
  },
  {
    start: 112.0,
    end: 116.0,
    freqs: [130.81, 196.0, 261.63, 329.63, 493.88],
    bass: 65.41,
    cutoff: 1680,
    gain: 0.28,
    arpRate: 0.18,
    pulseBpm: 118,
    melody: [987.77, 1046.5, 1174.66, 1318.5],
  },
  // 14 DeepMind & Science (116–125): luminous wonder Am9 -> Fmaj9#11
  {
    start: 116.0,
    end: 120.5,
    freqs: [110.0, 164.81, 246.94, 293.66, 392.0],
    bass: 55.0,
    cutoff: 1620,
    gain: 0.27,
    arpRate: 0.18,
    pulseBpm: 114,
    melody: [659.25, 783.99, 987.77, 1174.66],
  },
  {
    start: 120.5,
    end: 125.0,
    freqs: [174.61, 220.0, 261.63, 329.63, 369.99],
    bass: 87.31,
    cutoff: 1840,
    gain: 0.28,
    arpRate: 0.16,
    pulseBpm: 118,
    melody: [880.0, 987.77, 1174.66, 1479.98],
  },
  // 15 Quantum (125–134): crystalline cryogenic Dmaj9 -> E7sus4
  {
    start: 125.0,
    end: 129.5,
    freqs: [146.83, 220.0, 277.18, 369.99, 493.88],
    bass: 73.42,
    cutoff: 2050,
    gain: 0.28,
    arpRate: 0.13,
    pulseBpm: 122,
    melody: [1108.73, 1318.5, 1479.98, 1174.66],
  },
  {
    start: 129.5,
    end: 134.0,
    freqs: [164.81, 220.0, 293.66, 369.99, 493.88],
    bass: 82.41,
    cutoff: 1960,
    gain: 0.28,
    arpRate: 0.14,
    pulseBpm: 120,
    melody: [987.77, 1174.66, 1318.5, 1479.98],
  },
  // 16 Clean Energy (134–142): expansive organic sunrise Gmaj9 -> Cadd9
  {
    start: 134.0,
    end: 138.0,
    freqs: [196.0, 246.94, 293.66, 369.99, 440.0],
    bass: 98.0,
    cutoff: 1620,
    gain: 0.27,
    arpRate: 0.2,
    pulseBpm: 112,
    melody: [783.99, 987.77, 1174.66, 987.77],
  },
  {
    start: 138.0,
    end: 142.0,
    freqs: [130.81, 196.0, 293.66, 329.63, 392.0],
    bass: 65.41,
    cutoff: 1820,
    gain: 0.28,
    arpRate: 0.16,
    pulseBpm: 118,
    melody: [783.99, 1046.5, 1174.66, 1318.5],
  },
  // 17 Artificial Intelligence (142–152): soaring climax Fmaj9#11 -> Gadd9
  {
    start: 142.0,
    end: 147.0,
    freqs: [174.61, 261.63, 329.63, 392.0, 493.88, 739.99],
    bass: 87.31,
    cutoff: 2250,
    gain: 0.31,
    arpRate: 0.13,
    pulseBpm: 126,
    melody: [1046.5, 1318.5, 1479.98, 1567.98, 1318.5],
  },
  {
    start: 147.0,
    end: 152.0,
    freqs: [196.0, 293.66, 392.0, 440.0, 587.33, 659.25],
    bass: 98.0,
    cutoff: 2400,
    gain: 0.32,
    arpRate: 0.12,
    pulseBpm: 128,
    melody: [1174.66, 1318.5, 1567.98, 1760.0, 1567.98],
  },
  // 18 Finale (152–160): radiant luminous resolution Cmaj9
  {
    start: 152.0,
    end: 160.0,
    freqs: [130.81, 196.0, 261.63, 329.63, 392.0, 523.25],
    bass: 65.41,
    cutoff: 1240,
    gain: 0.25,
    melody: [1046.5, 783.99, 659.25, 523.25],
  },
];

const SEAM_TIMES = [
  8.0, 17.0, 25.0, 34.0, 42.0, 51.0, 59.0, 67.0, 75.0, 83.0, 91.0, 100.0,
  108.0, 116.0, 125.0, 134.0, 142.0, 152.0,
];

const HIT_CUES: Array<{ time: number; freq: number; type: 'bell' | 'pulse' | 'tick' | 'sub' | 'whoosh'; gain: number }> = [
  { time: 0.2, freq: 523.25, type: 'bell', gain: 0.18 },
  { time: 1.4, freq: 659.25, type: 'bell', gain: 0.14 },
  // Search typing soft clicks
  ...Array.from({ length: 18 }, (_, i) => ({
    time: 8.85 + i * 0.1,
    freq: 1420 + (i % 3) * 180,
    type: 'tick' as const,
    gain: 0.045,
  })),
  { time: 11.1, freq: 523.25, type: 'bell', gain: 0.2 },
  { time: 11.24, freq: 659.25, type: 'bell', gain: 0.17 },
  { time: 18.8, freq: 587.33, type: 'bell', gain: 0.16 },
  { time: 28.0, freq: 880.0, type: 'pulse', gain: 0.15 },
  { time: 29.0, freq: 987.77, type: 'pulse', gain: 0.15 },
  { time: 30.0, freq: 1174.66, type: 'pulse', gain: 0.16 },
  // Translate
  { time: 35.8, freq: 739.99, type: 'bell', gain: 0.15 },
  { time: 38.4, freq: 987.77, type: 'pulse', gain: 0.14 },
  // YouTube
  { time: 43.8, freq: 587.33, type: 'bell', gain: 0.18 },
  { time: 44.1, freq: 880.0, type: 'pulse', gain: 0.15 },
  // Chrome
  { time: 52.2, freq: 1046.5, type: 'bell', gain: 0.17 },
  // Android
  { time: 61.0, freq: 523.25, type: 'pulse', gain: 0.16 },
  // Photos & Workspace
  { time: 68.4, freq: 1318.5, type: 'tick', gain: 0.08 },
  { time: 69.5, freq: 659.25, type: 'bell', gain: 0.17 },
  // Open Source
  { time: 77.2, freq: 739.99, type: 'pulse', gain: 0.14 },
  { time: 79.4, freq: 880.0, type: 'bell', gain: 0.15 },
  // Cloud & TPU
  { time: 85.0, freq: 587.33, type: 'pulse', gain: 0.16 },
  // Pixel
  { time: 93.2, freq: 1567.98, type: 'tick', gain: 0.07 },
  { time: 93.6, freq: 783.99, type: 'bell', gain: 0.18 },
  // Ambient Home / Nest
  { time: 102.0, freq: 659.25, type: 'bell', gain: 0.14 },
  // Waymo
  { time: 109.4, freq: 987.77, type: 'pulse', gain: 0.14 },
  { time: 111.2, freq: 1174.66, type: 'pulse', gain: 0.14 },
  // DeepMind & Science
  { time: 118.0, freq: 880.0, type: 'bell', gain: 0.16 },
  { time: 121.0, freq: 1174.66, type: 'bell', gain: 0.15 },
  // Quantum
  { time: 127.0, freq: 1479.98, type: 'bell', gain: 0.15 },
  { time: 129.8, freq: 1760.0, type: 'tick', gain: 0.06 },
  // Clean Energy
  { time: 136.0, freq: 783.99, type: 'bell', gain: 0.16 },
  // AI Climax
  { time: 145.8, freq: 523.25, type: 'bell', gain: 0.22 },
  { time: 145.95, freq: 783.99, type: 'bell', gain: 0.19 },
  { time: 146.1, freq: 1046.5, type: 'bell', gain: 0.17 },
  // Finale
  { time: 152.25, freq: 523.25, type: 'bell', gain: 0.22 },
  { time: 153.2, freq: 659.25, type: 'bell', gain: 0.17 },
  // Deep impact sub + subtle air whoosh on every chapter seam
  ...SEAM_TIMES.map((time) => ({
    time,
    freq: time === 142.0 ? 58.27 : 65.41,
    type: 'sub' as const,
    gain: time === 142.0 ? 0.34 : 0.26,
  })),
  ...SEAM_TIMES.map((time) => ({
    time: time - 0.55,
    freq: 480,
    type: 'whoosh' as const,
    gain: 0.08,
  })),
];

export class FilmSoundtrack {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private padOscs: OscillatorNode[] = [];
  private bassOsc: OscillatorNode | null = null;
  private bassGain: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private padGain: GainNode | null = null;
  private activeChordIdx = -1;
  private lastArpStep = -1;
  private lastBeatStep = -1;
  private lastMelodyStep = -1;
  private lastTime = -1;
  private muted = false;
  private volume = 0.78;
  private isPlaying = true;
  private isInitialized = false;
  private energy = 0.25;

  public init(): void {
    if (this.isInitialized) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    this.masterGain = masterGain;

    // Warm stereo hall convolution reverb
    const reverb = ctx.createConvolver();
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * 2.6);
    const impulse = ctx.createBuffer(2, length, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const decay = Math.pow(1 - i / length, 2.5);
        data[i] = (Math.random() * 2 - 1) * decay * 0.42;
      }
    }
    reverb.buffer = impulse;
    this.reverbNode = reverb;

    // Reusable white-noise buffer for subtle shakers & transition risers
    const noiseLen = Math.floor(sr * 1.2);
    const noiseBuf = ctx.createBuffer(1, noiseLen, sr);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuffer = noiseBuf;

    const reverbGain = ctx.createGain();
    reverbGain.gain.value = 0.36;
    reverb.connect(reverbGain);
    reverbGain.connect(masterGain);

    // Master gentle limiter/compressor so score feels full and broadcast-ready
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 16;
    comp.ratio.value = 4.0;
    masterGain.connect(comp);
    comp.connect(ctx.destination);

    this.mediaDest = ctx.createMediaStreamDestination();
    comp.connect(this.mediaDest);

    // Warm lush analog string/pad bed
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 680;
    padFilter.Q.value = 1.1;

    const padGain = ctx.createGain();
    padGain.gain.value = 0.0;

    padFilter.connect(padGain);
    padGain.connect(masterGain);
    padGain.connect(reverb);

    this.padFilter = padFilter;
    this.padGain = padGain;

    for (let i = 0; i < 6; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = 130.81;
      osc.detune.value = (i - 2.5) * 6.0;
      const g = ctx.createGain();
      g.gain.value = i < 2 ? 0.16 : 0.1;
      osc.connect(g);
      g.connect(padFilter);
      osc.start();
      this.padOscs.push(osc);
    }

    // Deep warm sub/cello bass drone supporting every chord root
    const bassOsc = ctx.createOscillator();
    bassOsc.type = 'triangle';
    bassOsc.frequency.value = 65.41;
    const bassFilter = ctx.createBiquadFilter();
    bassFilter.type = 'lowpass';
    bassFilter.frequency.value = 180;
    const bassGain = ctx.createGain();
    bassGain.gain.value = 0.18;
    bassOsc.connect(bassFilter);
    bassFilter.connect(bassGain);
    bassGain.connect(masterGain);
    bassOsc.start();
    this.bassOsc = bassOsc;
    this.bassGain = bassGain;

    this.isInitialized = true;
    this.applyOutputGain();
  }

  public isRunning(): boolean {
    return this.ctx?.state === 'running';
  }

  public getAudioStream(): MediaStream | null {
    return this.mediaDest?.stream ?? null;
  }

  public getEnergy(): number {
    return this.energy;
  }

  public async resume(): Promise<boolean> {
    if (!this.isInitialized) this.init();
    if (!this.ctx) return false;
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        return false;
      }
    }
    this.applyOutputGain();
    return this.ctx.state === 'running';
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyOutputGain();
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.applyOutputGain();
  }

  public setPlaying(playing: boolean): void {
    this.isPlaying = playing;
    this.applyOutputGain();
  }

  public resetSeek(): void {
    this.lastTime = -1;
    this.activeChordIdx = -1;
    this.lastArpStep = -1;
    this.lastBeatStep = -1;
    this.lastMelodyStep = -1;
  }

  private applyOutputGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.muted || !this.isPlaying ? 0 : this.volume * 0.85;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(target, now, 0.08);
  }

  public update(filmTime: number): void {
    this.energy = Math.max(0.18, this.energy * 0.91 + 0.09 * (0.35 + 0.35 * Math.sin(filmTime * 4.6)));

    if (!this.isInitialized || !this.ctx || !this.isPlaying || this.ctx.state !== 'running') {
      return;
    }

    const now = this.ctx.currentTime;

    if (this.lastTime < 0 || filmTime < this.lastTime - 0.1 || filmTime - this.lastTime > 1.2) {
      this.activeChordIdx = -1;
      this.lastArpStep = -1;
      this.lastBeatStep = -1;
      this.lastMelodyStep = -1;
      this.lastTime = filmTime - 0.02;
    }

    const chordIdx = CHORD_CUES.findIndex((c) => filmTime >= c.start && filmTime < c.end);
    if (chordIdx !== -1 && chordIdx !== this.activeChordIdx) {
      this.activeChordIdx = chordIdx;
      const cue = CHORD_CUES[chordIdx];

      this.padOscs.forEach((osc, i) => {
        osc.frequency.cancelScheduledValues(now);
        osc.frequency.setTargetAtTime(cue.freqs[i % cue.freqs.length], now, 0.36);
      });
      if (this.bassOsc) {
        this.bassOsc.frequency.cancelScheduledValues(now);
        this.bassOsc.frequency.setTargetAtTime(cue.bass, now, 0.25);
      }
      if (this.bassGain) {
        this.bassGain.gain.cancelScheduledValues(now);
        this.bassGain.gain.setTargetAtTime(cue.gain * 0.85, now, 0.35);
      }
      if (this.padFilter) {
        this.padFilter.frequency.cancelScheduledValues(now);
        this.padFilter.frequency.setTargetAtTime(cue.cutoff, now, 0.42);
      }
      if (this.padGain) {
        this.padGain.gain.cancelScheduledValues(now);
        this.padGain.gain.setTargetAtTime(cue.gain, now, 0.38);
      }
      this.lastBeatStep = -1;
      this.lastMelodyStep = -1;
      this.energy = Math.min(1, this.energy + 0.35);
    }

    if (filmTime >= 157.0 && this.padGain) {
      const fade = Math.max(0, 1 - (filmTime - 157.0) / 2.8);
      this.padGain.gain.setTargetAtTime(fade * 0.24, now, 0.12);
      this.bassGain?.gain.setTargetAtTime(fade * 0.18, now, 0.12);
    }

    if (chordIdx !== -1) {
      const cue = CHORD_CUES[chordIdx];
      const elapsed = filmTime - cue.start;
      const dur = cue.end - cue.start;

      // Felt-piano / celesta melodic lead notes spaced cleanly across the chord
      if (cue.melody && cue.melody.length > 0 && !this.muted) {
        const noteDur = dur / cue.melody.length;
        const mStep = Math.floor(elapsed / noteDur);
        if (mStep >= 0 && mStep < cue.melody.length && mStep !== this.lastMelodyStep) {
          this.lastMelodyStep = mStep;
          this.triggerPianoNote(cue.melody[mStep], 0.085, Math.min(2.2, noteDur * 1.65));
          this.energy = Math.min(1, this.energy + 0.28);
        }
      }

      // Shimmering stereo arpeggio pulse
      if (cue.arpRate) {
        const step = Math.floor(elapsed / cue.arpRate);
        if (step !== this.lastArpStep) {
          this.lastArpStep = step;
          this.energy = Math.min(1, this.energy + 0.2);
          if (!this.muted) {
            const noteIdx = (step * 2 + Math.floor(step / 3)) % cue.freqs.length;
            const freq = cue.freqs[noteIdx] * (step % 4 === 3 ? 2 : 1);
            this.triggerNote(freq, 'sine', 0.052, 0.42);
          }
        }
      }

      // Subtle keynote soft kick + airy hi-shaker groove
      if (cue.pulseBpm && !this.muted) {
        const beatSec = 60 / cue.pulseBpm;
        const halfBeat = beatSec * 0.5;
        const bStep = Math.floor(elapsed / halfBeat);
        if (bStep !== this.lastBeatStep) {
          this.lastBeatStep = bStep;
          if (bStep % 2 === 0) {
            this.triggerSoftKick(0.16);
            this.energy = Math.min(1, this.energy + 0.36);
          } else {
            this.triggerShaker(0.028);
          }
        }
      }
    }

    if (!this.muted) {
      for (const hit of HIT_CUES) {
        if (hit.time > this.lastTime && hit.time <= filmTime) {
          if (hit.type === 'bell') {
            this.triggerBell(hit.freq, hit.gain);
            this.energy = Math.min(1, this.energy + 0.45);
          } else if (hit.type === 'sub') {
            this.triggerSub(hit.freq, hit.gain);
            this.energy = 1;
          } else if (hit.type === 'pulse') {
            this.triggerNote(hit.freq, 'triangle', hit.gain, 0.55);
            this.energy = Math.min(1, this.energy + 0.3);
          } else if (hit.type === 'tick') {
            this.triggerTick(hit.freq, hit.gain);
          } else if (hit.type === 'whoosh') {
            this.triggerWhoosh(hit.gain);
          }
        }
      }
    }

    this.lastTime = filmTime;
  }

  private triggerPianoNote(freq: number, gainVal: number, dur: number): void {
    if (!this.ctx || !this.masterGain || !this.reverbNode) return;
    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);

    const g2 = this.ctx.createGain();
    g2.gain.value = 0.22;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, now);
    filter.frequency.exponentialRampToValueAtTime(750, now + dur);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    g.connect(this.reverbNode);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.05);
    osc2.stop(now + dur + 0.05);
  }

  private triggerSoftKick(gainVal: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  private triggerShaker(gainVal: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.06);
  }

  private triggerWhoosh(gainVal: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.reverbNode) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.0;
    bp.frequency.setValueAtTime(280, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + 0.55);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.85);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.52);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    g.connect(this.reverbNode);
    src.start(now);
    src.stop(now + 0.95);
  }

  private triggerNote(freq: number, type: OscillatorType, gainVal: number, dur: number): void {
    if (!this.ctx || !this.masterGain || !this.reverbNode) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    g.connect(this.reverbNode);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  private triggerBell(freq: number, gainVal: number): void {
    this.triggerNote(freq, 'sine', gainVal, 1.8);
    this.triggerNote(freq * 2.003, 'triangle', gainVal * 0.28, 1.0);
  }

  private triggerSub(freq: number, gainVal: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.45, now);
    osc.frequency.exponentialRampToValueAtTime(freq, now + 0.28);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.035);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.6);
  }

  private triggerTick(freq: number, gainVal: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  public dispose(): void {
    this.padOscs.forEach((o) => {
      try {
        o.stop();
      } catch {
        // ignore
      }
    });
    this.padOscs = [];
    try {
      this.bassOsc?.stop();
    } catch {
      // ignore
    }
    this.bassOsc = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.isInitialized = false;
  }
}

export function computeSoundtrackEnergyAt(filmTime: number): number {
  const base = 0.34 + 0.28 * Math.sin(filmTime * 4.6) + 0.14 * Math.cos(filmTime * 9.2);
  let spike = 0;
  for (const s of SEAM_TIMES) {
    const d = filmTime - s;
    if (d >= 0 && d < 0.7) {
      spike = Math.max(spike, (1 - d / 0.7) * 0.55);
    }
  }
  return Math.max(0.18, Math.min(1, base + spike));
}

/**
 * Renders the full 160-second stereo orchestral-electronic soundtrack offline
 * via OfflineAudioContext for sample-accurate AAC muxing inside MP4 exports.
 */
export async function renderOfflineSoundtrackBuffer(
  durationSec: number,
  sampleRate = 48000
): Promise<AudioBuffer> {
  const length = Math.ceil(durationSec * sampleRate);
  const ctx = new OfflineAudioContext(2, length, sampleRate);

  const master = ctx.createGain();
  master.gain.value = 0.72;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 16;
  comp.ratio.value = 4.0;
  master.connect(comp);
  comp.connect(ctx.destination);

  // Hall reverb
  const reverb = ctx.createConvolver();
  const revLen = Math.floor(sampleRate * 2.4);
  const impulse = ctx.createBuffer(2, revLen, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < revLen; i++) {
      const decay = Math.pow(1 - i / revLen, 2.5);
      data[i] = (Math.random() * 2 - 1) * decay * 0.38;
    }
  }
  reverb.buffer = impulse;
  const revGain = ctx.createGain();
  revGain.gain.value = 0.34;
  reverb.connect(revGain);
  revGain.connect(master);

  // Reusable noise buffer
  const noiseBuf = ctx.createBuffer(1, Math.floor(sampleRate * 1.1), sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  // Continuous pad choir & cello bass across full timeline
  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.Q.value = 1.1;
  const padGain = ctx.createGain();
  padGain.gain.setValueAtTime(0.0001, 0);
  padFilter.connect(padGain);
  padGain.connect(master);
  padGain.connect(reverb);

  const padOscs: OscillatorNode[] = [];
  for (let i = 0; i < 6; i++) {
    const osc = ctx.createOscillator();
    osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
    osc.detune.value = (i - 2.5) * 6.0;
    const og = ctx.createGain();
    og.gain.value = i < 2 ? 0.16 : 0.1;
    osc.connect(og);
    og.connect(padFilter);
    osc.start(0);
    osc.stop(durationSec);
    padOscs.push(osc);
  }

  const bassOsc = ctx.createOscillator();
  bassOsc.type = 'triangle';
  const bassFilter = ctx.createBiquadFilter();
  bassFilter.type = 'lowpass';
  bassFilter.frequency.value = 180;
  const bassGain = ctx.createGain();
  bassGain.gain.setValueAtTime(0.0001, 0);
  bassOsc.connect(bassFilter);
  bassFilter.connect(bassGain);
  bassGain.connect(master);
  bassOsc.start(0);
  bassOsc.stop(durationSec);

  const schedNote = (
    time: number,
    freq: number,
    type: OscillatorType,
    gainVal: number,
    dur: number
  ) => {
    if (time < 0 || time >= durationSec) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainVal, time + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, Math.min(durationSec, time + dur));
    osc.connect(g);
    g.connect(master);
    g.connect(reverb);
    osc.start(time);
    osc.stop(Math.min(durationSec, time + dur + 0.04));
  };

  const schedPiano = (time: number, freq: number, gainVal: number, dur: number) => {
    if (time < 0 || time >= durationSec) return;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2, time);
    const g2 = ctx.createGain();
    g2.gain.value = 0.22;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, time);
    filter.frequency.exponentialRampToValueAtTime(750, Math.min(durationSec, time + dur));
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainVal, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, Math.min(durationSec, time + dur));
    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(g);
    g.connect(master);
    g.connect(reverb);
    osc1.start(time);
    osc2.start(time);
    osc1.stop(Math.min(durationSec, time + dur + 0.04));
    osc2.stop(Math.min(durationSec, time + dur + 0.04));
  };

  for (const cue of CHORD_CUES) {
    if (cue.start >= durationSec) break;
    padOscs.forEach((osc, i) => {
      osc.frequency.setTargetAtTime(cue.freqs[i % cue.freqs.length], cue.start, 0.28);
    });
    padFilter.frequency.setTargetAtTime(cue.cutoff, cue.start, 0.35);
    padGain.gain.setTargetAtTime(cue.gain, cue.start, 0.32);
    bassOsc.frequency.setTargetAtTime(cue.bass, cue.start, 0.22);
    bassGain.gain.setTargetAtTime(cue.gain * 0.85, cue.start, 0.3);

    const dur = Math.min(durationSec, cue.end) - cue.start;
    if (cue.melody) {
      const ndur = dur / cue.melody.length;
      cue.melody.forEach((f, idx) => {
        schedPiano(cue.start + idx * ndur, f, 0.085, Math.min(2.2, ndur * 1.65));
      });
    }
    if (cue.arpRate) {
      const steps = Math.floor(dur / cue.arpRate);
      for (let s = 0; s < steps; s++) {
        const noteIdx = (s * 2 + Math.floor(s / 3)) % cue.freqs.length;
        const freq = cue.freqs[noteIdx] * (s % 4 === 3 ? 2 : 1);
        schedNote(cue.start + s * cue.arpRate, freq, 'sine', 0.052, 0.42);
      }
    }
    if (cue.pulseBpm) {
      const halfBeat = 30 / cue.pulseBpm;
      const steps = Math.floor(dur / halfBeat);
      for (let b = 0; b < steps; b++) {
        const bt = cue.start + b * halfBeat;
        if (b % 2 === 0) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(118, bt);
          osc.frequency.exponentialRampToValueAtTime(42, bt + 0.14);
          g.gain.setValueAtTime(0.16, bt);
          g.gain.exponentialRampToValueAtTime(0.0001, bt + 0.24);
          osc.connect(g);
          g.connect(master);
          osc.start(bt);
          osc.stop(bt + 0.25);
        } else {
          const src = ctx.createBufferSource();
          src.buffer = noiseBuf;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 6200;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.028, bt);
          g.gain.exponentialRampToValueAtTime(0.0001, bt + 0.055);
          src.connect(hp);
          hp.connect(g);
          g.connect(master);
          src.start(bt);
          src.stop(bt + 0.06);
        }
      }
    }
  }

  // Graceful finale fadeout
  if (durationSec > 157.0) {
    padGain.gain.setTargetAtTime(0.0001, 157.0, 0.85);
    bassGain.gain.setTargetAtTime(0.0001, 157.0, 0.85);
  }

  // Accent hits, foley ticks, subs, whooshes
  for (const hit of HIT_CUES) {
    if (hit.time < 0 || hit.time >= durationSec) continue;
    if (hit.type === 'bell') {
      schedNote(hit.time, hit.freq, 'sine', hit.gain, 1.8);
      schedNote(hit.time, hit.freq * 2.003, 'triangle', hit.gain * 0.28, 1.0);
    } else if (hit.type === 'pulse') {
      schedNote(hit.time, hit.freq, 'triangle', hit.gain, 0.55);
    } else if (hit.type === 'sub') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hit.freq * 1.45, hit.time);
      osc.frequency.exponentialRampToValueAtTime(hit.freq, hit.time + 0.28);
      g.gain.setValueAtTime(0.0001, hit.time);
      g.gain.linearRampToValueAtTime(hit.gain, hit.time + 0.035);
      g.gain.exponentialRampToValueAtTime(0.0001, hit.time + 1.5);
      osc.connect(g);
      g.connect(master);
      osc.start(hit.time);
      osc.stop(Math.min(durationSec, hit.time + 1.6));
    } else if (hit.type === 'tick') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(hit.freq, hit.time);
      g.gain.setValueAtTime(hit.gain, hit.time);
      g.gain.exponentialRampToValueAtTime(0.0001, hit.time + 0.025);
      osc.connect(g);
      g.connect(master);
      osc.start(hit.time);
      osc.stop(Math.min(durationSec, hit.time + 0.03));
    } else if (hit.type === 'whoosh') {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 2.0;
      bp.frequency.setValueAtTime(280, hit.time);
      bp.frequency.exponentialRampToValueAtTime(2200, hit.time + 0.55);
      bp.frequency.exponentialRampToValueAtTime(420, hit.time + 0.85);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, hit.time);
      g.gain.linearRampToValueAtTime(hit.gain, hit.time + 0.52);
      g.gain.exponentialRampToValueAtTime(0.0001, hit.time + 0.9);
      src.connect(bp);
      bp.connect(g);
      g.connect(master);
      g.connect(reverb);
      src.start(hit.time);
      src.stop(Math.min(durationSec, hit.time + 0.95));
    }
  }

  return await ctx.startRendering();
}

