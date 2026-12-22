import type { EventBus } from '../core/EventBus';
import { clamp, clamp01 } from '../core/math';
import { EYE, MISSION_SECONDS, WEAPON, type DroneType } from '../sim/balance';
import type { GameSim } from '../sim/GameSim';
import type { Drone, SimEvents } from '../sim/types';
import * as S from './synth';

type Data = Float32Array<ArrayBuffer>;

const several = (n: number, f: (i: number) => Data): Data[] => Array.from({ length: n }, (_, i) => f(i + 1));

/** Synthesis jobs, run one at a time while loading so the page stays responsive. */
const JOBS: Record<string, () => Data[]> = {
  gun: () => several(5, S.gunshot),
  boomS: () => several(3, (i) => S.explosion(i, 0.8)),
  boomM: () => several(2, (i) => S.explosion(i + 10, 1.5)),
  boomL: () => several(1, (i) => S.explosion(i + 20, 2.6)),
  hull: () => several(4, (i) => S.metalHit(i, 'hull')),
  armor: () => several(4, (i) => S.metalHit(i, 'armor')),
  weak: () => several(3, (i) => S.metalHit(i, 'weak')),
  dirt: () => several(3, S.dirtHit),
  plasma: () => several(3, S.plasmaShot),
  charge: () => [S.chargeUp()],
  missile: () => several(2, S.missileLaunch),
  steam: () => [S.steam()],
  lock: () => [S.mechanism([[0, 0.8, 1], [0.07, 0.55, 0.9]], 0.5, 1)],
  ready: () => [S.mechanism([[0, 0.7, 0.8], [0.13, 1, 1], [0.19, 0.5, 1]], 0.7, 2)],
  dry: () => [S.mechanism([[0, 1.7, 1]], 0.15, 3)],
  casing: () => several(4, S.casing),
  heat: () => [S.tones([{ hz: 1480, at: 0, len: 0.06 }], 0.09, 0.4, 0.4)],
  alarm: () => [S.tones([0, 1, 2, 3].flatMap((k) => [{ hz: 880, at: k * 0.3, len: 0.13 }, { hz: 622, at: k * 0.3 + 0.15, len: 0.13 }]), 1.25, 0.6, 0.5)],
  critical: () => [S.tones([{ hz: 466, at: 0, len: 0.34 }, { hz: 349, at: 0.4, len: 0.5 }], 1, 0.7, 0.5)],
  hitTick: () => [S.tones([{ hz: 2100, at: 0, len: 0.028 }], 0.04, 0.2, 0.4)],
  kill: () => [S.tones([{ hz: 660, at: 0, len: 0.06 }, { hz: 990, at: 0.05, len: 0.12 }], 0.2, 0.3, 0.45)],
  click: () => [S.tones([{ hz: 520, at: 0, len: 0.04 }, { hz: 780, at: 0.035, len: 0.06 }], 0.12, 0.3, 0.4)],
  hover: () => [S.tones([{ hz: 900, at: 0, len: 0.025 }], 0.04, 0.1, 0.25)],
  horn: () => [S.hornSwell(55, 3.2, 0.5)],
  victory: () => [S.hornSwell(65.4, 6, 1.4)],
  down: () => [S.powerDown()],
  pulseA: () => [S.pulse(true)],
  pulseB: () => [S.pulse(false)],
  wasp: () => [S.waspLoop()], lancer: () => [S.lancerLoop()], goliath: () => [S.goliathLoop()],
  wind: () => [S.windLoop()], city: () => [S.cityLoop()], pad: () => [S.padLoop()],
  ir: () => [S.impulse(1), S.impulse(2)],
};

interface Voice { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode; pan: StereoPannerNode; drone: number }
const VOICES: Record<DroneType, number> = { wasp: 4, lancer: 3, goliath: 2 };
const LOUD: Record<DroneType, number> = { wasp: 0.3, lancer: 0.42, goliath: 0.75 };
const REF: Record<DroneType, number> = { wasp: 45, lancer: 80, goliath: 190 };

export class AudioEngine {
  private ir: Data[] = [];
  private buffers = new Map<string, AudioBuffer[]>();
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private wet!: GainNode;
  private ui!: GainNode;
  private padGain!: GainNode;
  private padFilter!: BiquadFilterNode;
  private ambience!: GainNode;
  private voices: Record<DroneType, Voice[]> = { wasp: [], lancer: [], goliath: [] };
  private volume = 0.8;
  private muted = false;
  private heatTimer = 0;
  private alarmTimer = 0;
  private nextBeat = 0;
  private beat = 0;
  private listenerYaw = 0;
  private casingTimer = 0;

  async prepare(onProgress: (f: number) => void): Promise<void> {
    const jobs = Object.entries(JOBS);
    for (let i = 0; i < jobs.length; i++) {
      const [k, f] = jobs[i]!;
      // AudioBuffers can be built without a context, which keeps the first click instant.
      const data = f();
      if (k === 'ir') this.ir = data;
      else this.buffers.set(k, data.map((d) => { const b = new AudioBuffer({ length: d.length, sampleRate: S.RATE }); b.copyToChannel(d, 0); return b; }));
      onProgress((i + 1) / jobs.length);
      if (i % 3 === 0) await new Promise((r) => setTimeout(r));
    }
  }

  /** Must be called from a user gesture. Safe to call repeatedly. */
  unlock(): void {
    if (!this.ctx) this.createGraph();
    if (this.ctx!.state !== 'running') void this.ctx!.resume().catch(() => {});
  }
  get state(): string { return this.ctx?.state ?? 'none'; }

  private createGraph(): void {
    const c = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -13; limiter.ratio.value = 7; limiter.attack.value = 0.002; limiter.release.value = 0.16;
    this.master = c.createGain();
    this.master.gain.value = 0;
    limiter.connect(this.master).connect(c.destination);
    const bus = (v: number): GainNode => { const g = c.createGain(); g.gain.value = v; g.connect(limiter); return g; };
    this.sfx = bus(1);
    this.ui = bus(0.5);
    this.ambience = bus(0.5);
    const ir = this.ir, irb = c.createBuffer(2, ir[0]!.length, S.RATE);
    irb.copyToChannel(ir[0]!, 0);
    irb.copyToChannel(ir[1]!, 1);
    const conv = c.createConvolver();
    conv.buffer = irb;
    this.wet = c.createGain();
    this.wet.connect(conv).connect(bus(0.85));

    this.loop('wind', 0.5, this.ambience);
    this.loop('city', 0.6, this.ambience);
    this.padFilter = c.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 180;
    this.padGain = c.createGain();
    this.padGain.gain.value = 0.16;
    this.padFilter.connect(this.padGain).connect(limiter);
    this.loop('pad', 1, this.padFilter);

    for (const type of Object.keys(VOICES) as DroneType[]) for (let i = 0; i < VOICES[type]; i++) {
      const gain = c.createGain(), filter = c.createBiquadFilter(), pan = c.createStereoPanner();
      gain.gain.value = 0;
      filter.type = 'lowpass';
      const src = this.loop(type, 1, filter, i * 0.37);
      filter.connect(gain).connect(pan).connect(this.sfx);
      this.voices[type].push({ src, gain, filter, pan, drone: -1 });
    }
    this.applyVolume();
  }
  private loop(key: string, gain: number, to: AudioNode, offset = 0): AudioBufferSourceNode {
    const c = this.ctx!, s = c.createBufferSource(), g = c.createGain();
    s.buffer = this.buffers.get(key)![0]!;
    s.loop = true;
    g.gain.value = gain;
    s.connect(g).connect(to);
    s.start(0, offset);
    return s;
  }

  setVolume(v: number): void { this.volume = v; this.applyVolume(); }
  toggleMute(): boolean { this.muted = !this.muted; this.applyVolume(); return this.muted; }
  private applyVolume(): void {
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume * this.volume * 1.1, this.ctx.currentTime, 0.04);
  }
  setPaused(p: boolean): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfx.gain.setTargetAtTime(p ? 0 : 1, t, 0.05);
    this.ambience.gain.setTargetAtTime(p ? 0.2 : 0.5, t, 0.1);
  }

  play(key: string, o: { gain?: number; rate?: number; pan?: number; delay?: number; wet?: number; cutoff?: number; bus?: 'sfx' | 'ui' } = {}): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const list = this.buffers.get(key)!;
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = list[Math.floor(Math.random() * list.length)]!;
    s.playbackRate.value = o.rate ?? 1;
    g.gain.value = o.gain ?? 1;
    let head: AudioNode = s;
    if (o.cutoff && o.cutoff < 16000) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.cutoff;
      head = head.connect(f);
    }
    head.connect(g);
    let out: AudioNode = g;
    if (o.pan) { const p = c.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); out = g.connect(p); }
    out.connect(o.bus === 'ui' ? this.ui : this.sfx);
    if (o.wet) { const w = c.createGain(); w.gain.value = o.wet; out.connect(w).connect(this.wet); }
    s.start(c.currentTime + (o.delay ?? 0));
  }

  /** Distance attenuation, air absorption, panning and a compressed travel delay. */
  private at(pos: { x: number; y: number; z: number }, ref: number): { gain: number; pan: number; cutoff: number; delay: number } {
    const dx = pos.x - EYE.x, dy = pos.y - EYE.y, dz = pos.z - EYE.z, d = Math.hypot(dx, dy, dz);
    return {
      gain: ref / (ref + d), cutoff: 900 + 17000 * Math.exp(-d / 170), delay: Math.min(0.35, d / 1400),
      pan: Math.sin(Math.atan2(dx, -dz) - this.listenerYaw) * 0.85,
    };
  }

  bind(bus: EventBus<SimEvents>): void {
    const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
    bus.on('shot', ({ barrel }) => {
      this.play('gun', { gain: 0.62, rate: rnd(0.95, 1.05), pan: barrel ? 0.16 : -0.16, wet: 0.16 });
      if ((this.casingTimer = (this.casingTimer + 1) % 3) === 0) this.play('casing', { gain: 0.07, rate: rnd(0.85, 1.2), pan: barrel ? 0.5 : -0.5, delay: rnd(0.35, 0.6) });
    });
    let lastHit = 0;
    bus.on('impact', ({ pos, surface }) => {
      const a = this.at(pos, 90);
      const key = surface === 'hull' ? 'hull' : surface === 'armor' ? 'armor' : surface === 'weak' ? 'weak' : 'dirt';
      this.play(key, { ...a, gain: a.gain * (key === 'dirt' ? 0.3 : 0.55), rate: rnd(0.88, 1.14), wet: 0.05 });
    });
    bus.on('hit', ({ weak }) => {
      const now = performance.now();
      if (now - lastHit < 45) return;
      lastHit = now;
      this.play('hitTick', { gain: weak ? 0.5 : 0.3, rate: weak ? 0.72 : 1, bus: 'ui' });
    });
    bus.on('droneKilled', ({ drone, byPlayer }) => {
      const a = this.at(drone.pos, drone.type === 'goliath' ? 300 : 150);
      const key = drone.type === 'goliath' ? 'boomL' : drone.type === 'lancer' ? 'boomM' : 'boomS';
      if (drone.type !== 'wasp' || byPlayer) this.play(key, { ...a, gain: a.gain * 1.1, rate: rnd(0.9, 1.1), wet: 0.4 });
      if (byPlayer) this.play('kill', { gain: 0.6, rate: drone.type === 'goliath' ? 0.75 : drone.type === 'lancer' ? 0.9 : 1.1, bus: 'ui' });
    });
    bus.on('missileKilled', ({ pos }) => { const a = this.at(pos, 130); this.play('boomS', { ...a, rate: rnd(1.15, 1.35), wet: 0.3 }); });
    bus.on('boltFired', ({ pos }) => { const a = this.at(pos, 130); this.play('plasma', { ...a, gain: a.gain * 0.7, rate: rnd(0.92, 1.08), wet: 0.15 }); });
    bus.on('lancerCharge', ({ drone }) => { const a = this.at(drone.pos, 110); this.play('charge', { ...a, gain: a.gain * 0.4 }); });
    bus.on('missileLaunched', ({ missile }) => { const a = this.at(missile.pos, 190); this.play('missile', { ...a, gain: a.gain * 0.75, rate: rnd(0.9, 1.1), wet: 0.2 }); });
    bus.on('baseHit', ({ pos, source }) => {
      const a = this.at(pos, 70);
      if (source === 'bolt') this.play('boomS', { ...a, gain: a.gain * 0.55, rate: rnd(1.5, 1.8), delay: 0, wet: 0.15 });
      else this.play('boomM', { ...a, gain: a.gain * 1.5, rate: rnd(0.9, 1.05), delay: 0, wet: 0.35 });
    });
    bus.on('overheat', () => { this.play('lock', { gain: 0.8 }); this.play('steam', { gain: 0.6, wet: 0.1 }); this.play('alarm', { gain: 0.55, bus: 'ui' }); });
    bus.on('weaponReady', () => this.play('ready', { gain: 0.75 }));
    bus.on('dryFire', () => this.play('dry', { gain: 0.45 }));
    bus.on('wave', () => this.play('horn', { gain: 0.34, wet: 0.5 }));
    bus.on('ended', ({ phase }) => {
      if (phase === 'victory') { this.play('boomL', { gain: 0.8, wet: 0.6 }); this.play('victory', { gain: 0.6, wet: 0.5 }); } else { this.play('boomL', { gain: 1, wet: 0.5 }); this.play('down', { gain: 0.95, wet: 0.3 }); }
    });
  }

  /** Wreck impacts and secondary blasts that only exist in the presentation layer. */
  blast(pos: { x: number; y: number; z: number }, size: number): void {
    const a = this.at(pos, 120 + size * 10);
    this.play(size > 15 ? 'boomL' : size > 6 ? 'boomM' : 'boomS', { ...a, gain: a.gain * 0.6, rate: 0.85 + Math.random() * 0.25, wet: 0.3 });
  }

  update(dt: number, sim: GameSim | null, playing: boolean): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const now = c.currentTime;
    if (sim) this.listenerYaw = sim.viewYaw;
    const active = sim !== null && playing && sim.phase === 'running';
    for (const type of Object.keys(VOICES) as DroneType[]) this.updateVoices(type, sim && playing ? sim.drones.drones : [], now);

    const tension = active ? clamp01(sim.time / MISSION_SECONDS) : 0;
    this.padFilter.frequency.setTargetAtTime(active ? 220 + tension * 780 : 170, now, 0.8);
    this.padGain.gain.setTargetAtTime(active ? 0.12 + tension * 0.1 : 0.17, now, 0.8);
    if (active) this.sequence(now, tension);
    else this.nextBeat = 0;

    if (!active) return;
    // Thermal warning accelerates toward lock-out
    if (sim.weapon.heat > WEAPON.warnAt && !sim.weapon.overheated) {
      if ((this.heatTimer -= dt) <= 0) {
        this.heatTimer = 0.34 - 0.24 * ((sim.weapon.heat - WEAPON.warnAt) / (1 - WEAPON.warnAt));
        this.play('heat', { gain: 0.5, bus: 'ui' });
      }
    } else this.heatTimer = 0;
    if (sim.integrity < 30 && (this.alarmTimer -= dt) <= 0) {
      this.alarmTimer = 2.4;
      this.play('critical', { gain: 0.5, bus: 'ui' });
    }
  }

  private sequence(now: number, tension: number): void {
    const step = 60 / (96 + tension * 28) / 2;
    if (this.nextBeat < now) { this.nextBeat = now + 0.05; }
    while (this.nextBeat < now + 0.12) {
      const b = this.beat++ % 8, delay = this.nextBeat - now;
      if (b === 0 || b === 3 || (tension > 0.5 && b === 6)) this.play('pulseA', { gain: 0.2 + tension * 0.16, delay });
      else if (tension > 0.2) this.play('pulseB', { gain: 0.025 + tension * 0.06, delay, pan: b % 2 ? 0.35 : -0.35 });
      this.nextBeat += step;
    }
  }

  /** The nearest few drones of each class own real voices, with Doppler and air absorption. */
  private updateVoices(type: DroneType, drones: readonly Drone[], now: number): void {
    const dist = (d: Drone): number => Math.hypot(d.pos.x - EYE.x, d.pos.y - EYE.y, d.pos.z - EYE.z);
    const near = drones.filter((d) => d.alive && d.type === type).sort((a, b) => dist(a) - dist(b)).slice(0, VOICES[type]);
    const pool = this.voices[type];
    for (const v of pool) if (v.drone >= 0 && !near.some((d) => d.id === v.drone)) { v.drone = -1; v.gain.gain.setTargetAtTime(0, now, 0.07); }
    for (const d of near) {
      const v = pool.find((x) => x.drone === d.id) ?? pool.find((x) => x.drone < 0);
      if (!v) continue;
      v.drone = d.id;
      const r = Math.max(4, dist(d)), a = this.at(d.pos, REF[type]);
      const radial = (d.vel.x * (d.pos.x - EYE.x) + d.vel.y * (d.pos.y - EYE.y) + d.vel.z * (d.pos.z - EYE.z)) / r;
      const doppler = clamp(343 / (343 + radial), 0.75, 1.35);
      v.gain.gain.setTargetAtTime(a.gain * a.gain * LOUD[type] * 1.7, now, 0.08);
      v.filter.frequency.setTargetAtTime(a.cutoff, now, 0.08);
      v.pan.pan.setTargetAtTime(clamp(a.pan, -1, 1), now, 0.05);
      v.src.playbackRate.setTargetAtTime(doppler * (0.93 + d.seed * 0.14) * (d.state === 'dive' ? 1.28 : 1), now, 0.08);
    }
  }
}
