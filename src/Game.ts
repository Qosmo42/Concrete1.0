import type { WebGLRenderer } from 'three';
import { AudioEngine } from './audio/AudioEngine';
import { EventBus } from './core/EventBus';
import { Input } from './core/Input';
import { loadSettings, saveSettings } from './core/Settings';
import { Quality } from './render/Quality';
import { GameSim } from './sim/GameSim';
import type { SimEvents } from './sim/types';
import { Hud } from './ui/Hud';
import { Screens } from './ui/Screens';
import { Stage } from './view/Stage';
import { createCityLayout, type CityLayout } from './world/cityLayout';

type State = 'loading' | 'title' | 'intro' | 'playing' | 'paused' | 'outro' | 'results';
const RAD_PER_PX = 0.00165, KEY_RATE = 1.25, INTRO_SECONDS = 1.7, OUTRO_SECONDS = 4.6;

/** Application state machine: connects input, simulation, stage, audio and UI. */
export class Game {
  state: State = 'loading';
  sim: GameSim | null = null;
  stage!: Stage;
  readonly audio = new AudioEngine();
  readonly quality = new Quality();
  readonly input: Input;
  readonly settings = loadSettings();
  private layout!: CityLayout;
  private hud = new Hud();
  private screens: Screens;
  private intro = 0;
  private resumeTo: 'intro' | 'playing' = 'playing';
  private last = 0;
  private bus = new EventBus<SimEvents>();

  constructor(private renderer: WebGLRenderer) {
    this.input = new Input(renderer.domElement);
    this.screens = new Screens(this.settings, {
      start: () => this.begin(), restart: () => this.begin(), resume: () => this.resume(), quit: () => this.toTitle(),
      settingsChanged: () => this.applySettings(),
      hover: () => this.audio.play('hover', { gain: 0.35, bus: 'ui' }),
      click: () => { this.audio.unlock(); this.audio.play('click', { gain: 0.6, bus: 'ui' }); },
    });
    this.input.onLockLost = () => { if (this.state === 'playing' || this.state === 'intro') this.pause(); };
    this.input.onKey = (c) => this.onKey(c);
    window.addEventListener('resize', () => this.resize());
    renderer.domElement.addEventListener('mousedown', () => { if (this.state === 'playing' && !this.input.locked) void this.input.lock(() => this.state === 'playing'); });
  }

  async load(): Promise<void> {
    const paint = (): Promise<void> => new Promise((r) => setTimeout(r, 20));
    this.screens.progress(0.05, 'Laying out the city');
    await paint();
    this.layout = createCityLayout();
    this.screens.progress(0.15, 'Raising towers');
    await paint();
    this.stage = new Stage(this.renderer, this.layout);
    this.applySettings();
    this.resize();
    this.screens.progress(0.5, 'Compiling shaders');
    await paint();
    await this.stage.warmUp();
    this.resize();
    await this.audio.prepare((f) => this.screens.progress(0.6 + f * 0.4, 'Synthesising audio'));

    this.stage.bind(this.bus);
    this.audio.bind(this.bus);
    this.hud.bind(this.bus);
    this.stage.effects.onBlast = ({ pos, size }) => { if (this.stage.drones.wrecks.length) this.audio.blast(pos, size); };
    this.toTitle();
    this.last = performance.now();
    this.renderer.setAnimationLoop((t) => this.tick(t));
  }

  // ---- transitions ----
  private begin(): void {
    this.audio.unlock();
    this.stage.reset();
    this.hud.reset();
    this.sim = new GameSim(this.bus, this.layout.heightAt, Math.floor(Math.random() * 1e9));
    const fromTitle = this.state === 'title';
    this.intro = fromTitle ? 0 : 0.55;
    this.enter('intro');
    this.audio.play('ready', { gain: 0.5, delay: 0.7 });
  }
  private enter(s: 'intro' | 'playing'): void {
    this.state = s;
    this.screens.show(null);
    document.body.classList.add('playing');
    this.audio.setPaused(false);
    this.input.reset();
    this.input.enabled = true;
    if (!this.input.locked) void this.input.lock(() => this.state === 'playing' || this.state === 'intro');
  }
  private release(): void {
    this.input.enabled = false;
    this.input.reset();
    this.input.unlock();
    document.body.classList.remove('playing');
  }
  pause(): void {
    if (this.state !== 'playing' && this.state !== 'intro') return;
    this.resumeTo = this.state;
    this.state = 'paused';
    this.release();
    this.audio.setPaused(true);
    this.screens.show('pause');
  }
  resume(): void { if (this.state === 'paused') this.enter(this.resumeTo); }
  private toTitle(): void {
    this.release();
    this.state = 'title';
    this.sim = null;
    this.stage.reset();
    this.hud.show(false);
    this.audio.setPaused(false);
    this.screens.show('title');
  }
  private finish(): void {
    const sim = this.sim!;
    this.state = 'results';
    this.release();
    this.hud.show(false);
    const best = sim.score.score > this.settings.best;
    if (best) { this.settings.best = sim.score.score; saveSettings(this.settings); }
    this.screens.results(sim, best);
  }

  private onKey(code: string): void {
    if (code === 'KeyM') { this.audio.toggleMute(); return; }
    if (this.screens.current === 'settings') { if (code === 'Escape') this.screens.closeSettings(); return; }
    if (code === 'Escape' || code === 'KeyP') { if (this.state === 'paused') this.resume(); else this.pause(); }
    if (code === 'KeyR' && (this.state === 'playing' || this.state === 'paused' || this.state === 'results')) this.begin();
  }

  private applySettings(): void {
    const s = this.settings;
    saveSettings(s);
    this.audio.setVolume(s.volume);
    this.stage.shakeEnabled = s.shake;
    if (this.quality.mode !== s.quality) { this.quality.setMode(s.quality); this.resize(); }
  }
  private resize(): void {
    if (!this.stage) return;
    const q = this.quality.current(devicePixelRatio);
    this.stage.resize(Math.max(2, innerWidth), Math.max(2, innerHeight), q.scale, q.samples);
  }

  // ---- frame ----
  private tick(now: number): void {
    const real = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    // Transitions allocate and animate more than play does, so they must not drive the resolution.
    if ((this.state === 'playing' || this.state === 'title') && this.quality.sample(real)) this.resize();
    this.advance(Math.min(real, 0.05));
  }

  /** One frame of game time. Public so automated tests can drive it deterministically. */
  advance(dt: number): void {
    const { sim, input, settings: s } = this;
    let step = dt;
    if (this.state === 'paused' || this.state === 'results') step = this.state === 'results' ? dt * 0.5 : 0;

    const zoomScale = 1 - this.stage.zoom * 0.5;
    const turn = input.consume(dt, RAD_PER_PX * s.sensitivity * zoomScale, KEY_RATE * s.sensitivity * zoomScale);
    if (s.invert) turn.pitch *= -1;

    if (this.state === 'intro') {
      this.intro = Math.min(1, this.intro + dt / INTRO_SECONDS);
      if (this.intro >= 1) { this.state = 'playing'; this.hud.show(true); }
    } else if (this.state === 'playing' || this.state === 'outro' || this.state === 'results') {
      if (this.state === 'outro') step *= Math.min(1, 0.35 + sim!.endedFor * 0.3); // brief slow motion on the final moment
      sim!.step(step, { yawDelta: turn.yaw, pitchDelta: turn.pitch, firing: input.firing });
      if (this.state === 'playing' && sim!.phase !== 'running') { this.state = 'outro'; this.hud.show(false); }
      if (this.state === 'outro' && sim!.endedFor > OUTRO_SECONDS * 0.75) this.finish();
    }
    this.stage.render(step, sim, {
      intro: this.state === 'title' ? 0 : this.intro, firing: input.firing, zoom: input.zoom, menu: this.state === 'title' ? 1 : 0,
    });
    if (sim && (this.state === 'playing' || this.state === 'outro')) this.hud.update(dt, sim, this.stage.camera);
    this.audio.update(dt, sim, this.state === 'playing' || this.state === 'outro');
  }
}
