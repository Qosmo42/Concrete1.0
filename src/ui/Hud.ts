import { Vector3, type PerspectiveCamera } from 'three';
import type { EventBus } from '../core/EventBus';
import { clamp, wrapAngle } from '../core/math';
import { DRONES, EYE, WEAPON } from '../sim/balance';
import type { GameSim } from '../sim/GameSim';
import type { Drone, SimEvents } from '../sim/types';

const $ = <T extends Element = HTMLElement>(id: string): T => document.getElementById(id) as unknown as T;
const p = new Vector3(), dir = new Vector3();

interface Pop { el: HTMLElement; pos: Vector3; life: number }

/** In-mission overlay. Text nodes are only touched when their value changes. */
export class Hud {
  private root = $('hud');
  private time = $('time');
  private tape = $<HTMLCanvasElement>('tape');
  private ctx = this.tape.getContext('2d')!;
  private reticle = $<SVGElement>('reticle');
  private heat = $<SVGElement>('heat');
  private hitmark = $<SVGElement>('hitmark');
  private dmgDir = $<SVGElement>('dmg-dir');
  private thermal = $('thermal');
  private lead = $('lead');
  private base = $('base');
  private cache = new Map<string, string>();
  private hitLife = 0;
  private dmgLife = 0;
  private dmgBearing = 0;
  private pops: Pop[] = [];
  private nextPop = 0;
  private missiles: HTMLElement[] = [];
  private tapeTick = 0;

  constructor() {
    for (let i = 0; i < 8; i++) { const e = document.createElement('div'); e.className = 'pop'; $('pops').append(e); this.pops.push({ el: e, pos: new Vector3(), life: 0 }); }
    for (let i = 0; i < 12; i++) { const e = document.createElement('div'); e.className = 'msl'; $('missiles').append(e); this.missiles.push(e); }
  }

  bind(bus: EventBus<SimEvents>): void {
    const mark = (cls: string): void => { this.hitLife = 1; this.hitmark.setAttribute('class', cls); };
    bus.on('hit', ({ weak }) => { if (this.hitLife < 0.9 || !this.hitmark.classList.contains('kill')) mark(weak ? 'weak' : ''); });
    bus.on('droneKilled', ({ drone, byPlayer, score }) => {
      if (!byPlayer || !score) return;
      mark('kill');
      this.hitLife = 1.6;
      this.pop(drone.pos, `+${score.toLocaleString('en')}`, drone.type === 'goliath');
    });
    bus.on('missileKilled', ({ pos, byPlayer }) => { if (byPlayer) { mark('kill'); this.pop(pos, '+50', false); } });
    bus.on('wave', ({ index, name }) => this.notice(`Wave ${index} of 5`, name));
    bus.on('baseHit', ({ pos, source }) => {
      this.dmgLife = 1;
      this.dmgBearing = Math.atan2(pos.x - EYE.x, -(pos.z - EYE.z));
      if (source !== 'bolt') { this.root.classList.remove('jolt'); void this.root.offsetWidth; this.root.classList.add('jolt'); }
    });
  }

  show(on: boolean): void { this.root.classList.toggle('on', on); }
  notice(kicker: string, text: string): void {
    $('notice-k').textContent = kicker;
    $('notice-t').textContent = text;
    const n = $('notice');
    n.classList.remove('show');
    void n.offsetWidth;
    n.classList.add('show');
  }
  reset(): void {
    this.hitLife = this.dmgLife = 0;
    for (const x of this.pops) { x.life = 0; x.el.style.opacity = '0'; }
    $('notice').classList.remove('show');
  }

  private pop(pos: Vector3, text: string, big: boolean): void {
    const x = this.pops[this.nextPop++ % this.pops.length]!;
    x.el.textContent = text;
    x.el.className = big ? 'pop big' : 'pop';
    x.pos.copy(pos);
    x.life = 1;
  }
  private text(id: string, v: string): void {
    if (this.cache.get(id) === v) return;
    this.cache.set(id, v);
    $(id).textContent = v;
  }
  private project(v: Vector3, cam: PerspectiveCamera, w: number, h: number): boolean {
    p.copy(v).project(cam);
    if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) return false;
    p.set((p.x * 0.5 + 0.5) * w, (-p.y * 0.5 + 0.5) * h, 0);
    return true;
  }

  update(dt: number, sim: GameSim, cam: PerspectiveCamera): void {
    const w = innerWidth, h = innerHeight, t = sim.timeLeft;
    this.text('time', `${Math.floor(t / 60)}:${(Math.floor(t * 10) / 10 % 60).toFixed(1).padStart(4, '0')}`);
    this.time.classList.toggle('low', t < 15);
    this.text('integrity', String(Math.ceil(sim.integrity)));
    $('integrity-bar').style.transform = `scaleX(${sim.integrity / 100})`;
    this.base.className = sim.integrity < 30 ? 'critical' : sim.integrity < 60 ? 'hurt' : '';
    this.text('score', sim.score.score.toLocaleString('en'));
    this.text('kills', String(sim.score.totalKills));
    this.text('acc', String(Math.round(sim.score.accuracy * 100)));
    this.text('mult', sim.score.multiplier > 1 ? `×${sim.score.multiplier} streak` : '');

    const ht = sim.weapon.heat, locked = sim.weapon.overheated;
    this.heat.style.strokeDasharray = `${ht * 100} 200`;
    this.heat.style.stroke = locked || ht > 0.9 ? 'var(--red)' : ht > WEAPON.warnAt ? 'var(--amber)' : 'var(--ink)';
    this.thermal.classList.toggle('on', locked);
    this.reticle.classList.toggle('locked', locked);

    this.hitLife = Math.max(0, this.hitLife - dt * 6);
    this.hitmark.style.opacity = String(Math.min(1, this.hitLife));
    this.dmgLife = Math.max(0, this.dmgLife - dt * 0.9);
    this.dmgDir.style.opacity = String(Math.min(1, this.dmgLife * 1.6));
    if (this.dmgLife > 0) this.dmgDir.setAttribute('transform', `rotate(${(wrapAngle(this.dmgBearing - sim.viewYaw) * 57.3).toFixed(1)})`);

    this.updateLead(sim, cam, w, h);
    for (let i = 0; i < this.missiles.length; i++) {
      const el = this.missiles[i]!, m = sim.projectiles.missiles[i];
      if (m && this.project(m.pos, cam, w, h)) { el.style.transform = `translate(${p.x}px,${p.y}px)`; el.style.opacity = '1'; } else if (el.style.opacity !== '0') el.style.opacity = '0';
    }
    for (const x of this.pops) {
      if (x.life <= 0) continue;
      x.life -= dt * 0.85;
      const ok = this.project(x.pos, cam, w, h);
      x.el.style.opacity = ok ? String(clamp(x.life * 2, 0, 1)) : '0';
      if (ok) x.el.style.transform = `translate(${p.x + 16}px,${p.y - 34 - (1 - x.life) * 26}px)`;
    }
    if ((this.tapeTick += dt) > 0.03) { this.tapeTick = 0; this.drawTape(sim); }
  }

  /** A small ring shows where to shoot to meet the drone nearest the reticle. */
  private updateLead(sim: GameSim, cam: PerspectiveCamera, w: number, h: number): void {
    sim.aimDirection(dir);
    let best: Drone | null = null, bestCos = Math.cos(0.17);
    for (const d of sim.drones.drones) {
      p.copy(d.pos).sub(cam.position);
      const c = p.normalize().dot(dir);
      if (d.alive && c > bestCos && d.pos.length() < WEAPON.range * 0.6) { best = d; bestCos = c; }
    }
    let onTarget = false;
    if (best) {
      const dist = best.pos.distanceTo(cam.position);
      onTarget = Math.acos(Math.min(1, bestCos)) < (DRONES[best.type].boundR * 0.8) / dist + 0.006;
      const aim = new Vector3().copy(best.pos).addScaledVector(best.vel, dist / WEAPON.muzzleVelocity);
      if (best.type !== 'goliath' && this.project(aim, cam, w, h)) { this.lead.style.transform = `translate(${p.x}px,${p.y}px)`; this.lead.style.opacity = '0.9'; } else this.lead.style.opacity = '0';
    } else if (this.lead.style.opacity !== '0') this.lead.style.opacity = '0';
    this.reticle.classList.toggle('target', onTarget);
  }

  /** Bearing tape: where threats are, including those outside the view. */
  private drawTape(sim: GameSim): void {
    const c = this.ctx, W = 840, mid = W / 2, half = 1.25;
    c.clearRect(0, 0, W, 60);
    const x = (b: number): number => mid + (wrapAngle(b - sim.viewYaw) / half) * mid;
    c.fillStyle = 'rgba(233,237,240,.6)';
    for (let deg = -110; deg <= 110; deg += 5) {
      const px = x((deg * Math.PI) / 180);
      if (px < 4 || px > W - 4) continue;
      const fade = 1 - Math.abs(px - mid) / mid;
      c.globalAlpha = Math.min(1, fade * 2.4);
      c.fillRect(px - 1, 2, 2, deg % 15 === 0 ? 12 : 6);
    }
    c.globalAlpha = 1;
    c.fillStyle = '#e9edf0';
    c.beginPath(); c.moveTo(mid, 18); c.lineTo(mid - 6, 10); c.lineTo(mid + 6, 10); c.fill();
    for (const d of sim.drones.drones) {
      const raw = x(Math.atan2(d.pos.x - EYE.x, -(d.pos.z - EYE.z))), px = clamp(raw, 10, W - 10);
      const s = d.type === 'goliath' ? 13 : d.type === 'lancer' ? 9 : 5.5;
      c.fillStyle = d.state === 'dive' || d.charge > 0.5 ? '#ff4b33' : '#ffb15c';
      c.beginPath();
      if (d.type === 'wasp') c.arc(px, 38, s, 0, 7);
      else if (d.type === 'lancer') { c.moveTo(px, 38 - s); c.lineTo(px + s, 38); c.lineTo(px, 38 + s); c.lineTo(px - s, 38); } else c.rect(px - s, 38 - s * 0.7, s * 2, s * 1.4);
      c.fill();
    }
    c.fillStyle = '#ff4b33';
    for (const m of sim.projectiles.missiles) c.fillRect(clamp(x(Math.atan2(m.pos.x, -m.pos.z)), 6, W - 6) - 2, 50, 4, 9);
  }
}
