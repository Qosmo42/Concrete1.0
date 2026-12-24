import { Vector3 } from 'three/webgpu';
import type { PerspectiveCamera } from 'three/webgpu';
import type { EventBus } from '../core/EventBus';
import type { DamageNumberEvent, ToastNoticeEvent } from '../types/game';

interface ActiveFloatingNumber {
  el: HTMLDivElement;
  worldPos: Vector3;
  offsetX: number;
  age: number;
  duration: number;
  riseSpeed: number;
  scalePeak: number;
}

const MAX_FLOATING_NUMBERS = 28;
const MAX_TOASTS = 3;

/**
 * 3D → 2D 伤害/修为飘字、水墨卷轴公告、地名横匾与渡劫/境界突破横幅
 */
export class FloatingTextSystem {
  private readonly bus: EventBus;
  private readonly camera: PerspectiveCamera;
  private readonly layer: HTMLDivElement;
  private readonly toastStack: HTMLDivElement;
  private readonly zoneBanner: HTMLDivElement;
  private readonly zoneTitleEl: HTMLDivElement;
  private readonly zoneSubEl: HTMLDivElement;
  private readonly realmBanner: HTMLDivElement;
  private readonly realmKickerEl: HTMLDivElement;
  private readonly realmMainEl: HTMLDivElement;
  private readonly realmDescEl: HTMLDivElement;
  private readonly tribulationVignette: HTMLDivElement;
  private readonly hurtVignette: HTMLDivElement;

  private readonly numbers: ActiveFloatingNumber[] = [];
  private readonly projected = new Vector3();
  private readonly unsubs: Array<() => void> = [];

  private zoneTimer: number | null = null;
  private realmTimer: number | null = null;
  private hurtTimer: number | null = null;

  constructor(bus: EventBus, camera: PerspectiveCamera, parent: HTMLElement) {
    this.bus = bus;
    this.camera = camera;

    this.tribulationVignette = document.createElement('div');
    this.tribulationVignette.className = 'fr-vignette-tribulation';

    this.hurtVignette = document.createElement('div');
    this.hurtVignette.className = 'fr-vignette-hurt';

    this.layer = document.createElement('div');
    this.layer.className = 'fr-floating-layer';

    this.toastStack = document.createElement('div');
    this.toastStack.className = 'fr-toast-stack';
    this.toastStack.setAttribute('aria-live', 'polite');

    this.zoneBanner = document.createElement('div');
    this.zoneBanner.className = 'fr-zone-banner';
    this.zoneBanner.innerHTML = `
      <div class="fr-zone-banner-title" data-role="title"></div>
      <div class="fr-zone-banner-sub" data-role="sub"></div>
    `;
    this.zoneTitleEl = this.zoneBanner.querySelector('[data-role="title"]') as HTMLDivElement;
    this.zoneSubEl = this.zoneBanner.querySelector('[data-role="sub"]') as HTMLDivElement;

    this.realmBanner = document.createElement('div');
    this.realmBanner.className = 'fr-realm-banner';
    this.realmBanner.innerHTML = `
      <div class="fr-realm-banner-kicker" data-role="kicker"></div>
      <div class="fr-realm-banner-main" data-role="main"></div>
      <div class="fr-realm-banner-desc" data-role="desc"></div>
    `;
    this.realmKickerEl = this.realmBanner.querySelector('[data-role="kicker"]') as HTMLDivElement;
    this.realmMainEl = this.realmBanner.querySelector('[data-role="main"]') as HTMLDivElement;
    this.realmDescEl = this.realmBanner.querySelector('[data-role="desc"]') as HTMLDivElement;

    parent.append(
      this.tribulationVignette,
      this.hurtVignette,
      this.layer,
      this.toastStack,
      this.zoneBanner,
      this.realmBanner
    );

    this.bindEvents();
  }

  private bindEvents(): void {
    this.unsubs.push(
      this.bus.on('combat:damage_number', (ev) => this.spawnDamageNumber(ev)),
      this.bus.on('ui:toast', (ev) => this.showToast(ev)),
      this.bus.on('zone:changed', ({ zone }) => {
        this.showZoneBanner(zone.name, `${zone.subtitle} · 灵气浓度 ${zone.qiDensity.toFixed(1)}x`);
      }),
      this.bus.on('cultivation:tribulation_start', ({ targetRealm }) => {
        this.tribulationVignette.classList.add('is-active');
        this.showRealmBanner(
          '九霄雷劫降临',
          `渡劫冲击 · ${targetRealm.name}`,
          '乌云压顶，天雷滚滚，稳守心神运起青元剑诀御雷！',
          true,
          1050
        );
      }),
      this.bus.on('cultivation:tribulation_complete', () => {
        this.tribulationVignette.classList.remove('is-active');
      }),
      this.bus.on('cultivation:realm_up', ({ newRealm }) => {
        this.tribulationVignette.classList.remove('is-active');
        this.showRealmBanner(
          `大道进阶 · ${newRealm.stage}`,
          `破境踏入【${newRealm.name}】`,
          `${newRealm.description}（御剑上限 ${newRealm.flyingSwordCap} 柄）`,
          false,
          3800
        );
      }),
      this.bus.on('combat:player_hit', ({ damage }) => {
        if (damage > 0) {
          this.triggerHurtFlash();
        }
      }),
      this.bus.on('game:restart', () => {
        this.tribulationVignette.classList.remove('is-active');
        this.clearFloatingNumbers();
      })
    );
  }

  private spawnDamageNumber(ev: DamageNumberEvent): void {
    if (this.numbers.length >= MAX_FLOATING_NUMBERS) {
      const oldest = this.numbers.shift();
      oldest?.el.remove();
    }

    const el = document.createElement('div');
    el.className = `fr-dmg-num kind-${ev.kind}`;
    el.textContent = this.formatDamageText(ev);
    this.layer.appendChild(el);

    const isBig = ev.kind === 'crit' || ev.kind === 'thunder';
    const item: ActiveFloatingNumber = {
      el,
      worldPos: new Vector3(ev.worldPos.x, ev.worldPos.y + 0.5, ev.worldPos.z),
      offsetX: (Math.random() - 0.5) * 34,
      age: 0,
      duration: isBig ? 1.18 : 0.92,
      riseSpeed: isBig ? 54 : 42,
      scalePeak: ev.kind === 'crit' ? 1.24 : ev.kind === 'thunder' ? 1.18 : 1.04,
    };
    this.numbers.push(item);
    this.positionNumber(item);
  }

  private formatDamageText(ev: DamageNumberEvent): string {
    const num = Math.round(ev.amount);
    if (ev.label) {
      return num > 0 ? `${ev.label} ${num}` : ev.label;
    }
    switch (ev.kind) {
      case 'crit':
        return `暴击 ${num}!`;
      case 'thunder':
        return `神雷 ${num}`;
      case 'qi':
        return `修为 +${num}`;
      case 'heal':
        return `+${num}`;
      case 'shield':
        return `剑盾 -${num}`;
      case 'player_hurt':
        return `-${num}`;
      default:
        return `${num}`;
    }
  }

  private positionNumber(item: ActiveFloatingNumber): void {
    const progress = Math.min(1, item.age / item.duration);
    this.projected.copy(item.worldPos);
    this.projected.project(this.camera);

    if (
      this.projected.z > 1 ||
      this.projected.z < -1 ||
      Math.abs(this.projected.x) > 1.04 ||
      Math.abs(this.projected.y) > 1.04
    ) {
      item.el.style.opacity = '0';
      return;
    }

    const padX = Math.min(108, window.innerWidth * 0.16);
    const rawSx = (this.projected.x * 0.5 + 0.5) * window.innerWidth + item.offsetX;
    const rawSy = (-this.projected.y * 0.5 + 0.5) * window.innerHeight - progress * item.riseSpeed;
    const sx = Math.max(padX, Math.min(window.innerWidth - padX, rawSx));
    const sy = Math.max(58, Math.min(window.innerHeight - 106, rawSy));

    const scale =
      progress < 0.16
        ? 0.72 + (item.scalePeak - 0.72) * (progress / 0.16)
        : item.scalePeak - (item.scalePeak - 0.94) * ((progress - 0.16) / 0.84);
    const opacity = progress < 0.65 ? 1 : Math.max(0, 1 - (progress - 0.65) / 0.35);

    item.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)})`;
    item.el.style.opacity = opacity.toFixed(3);
  }

  public update(dt: number): void {
    for (let i = this.numbers.length - 1; i >= 0; i--) {
      const item = this.numbers[i];
      item.age += dt;
      if (item.age >= item.duration) {
        item.el.remove();
        this.numbers.splice(i, 1);
      } else {
        this.positionNumber(item);
      }
    }
  }

  private showToast(ev: ToastNoticeEvent): void {
    while (this.toastStack.children.length >= MAX_TOASTS) {
      this.toastStack.firstElementChild?.remove();
    }

    const toast = document.createElement('div');
    toast.className = `fr-toast tone-${ev.tone}`;

    const dot = document.createElement('span');
    dot.className = 'fr-toast-dot';
    const text = document.createElement('span');
    text.textContent = ev.message;

    toast.append(dot, text);
    this.toastStack.appendChild(toast);

    const duration = ev.durationMs ?? 2800;
    window.setTimeout(() => {
      toast.classList.add('is-out');
      window.setTimeout(() => toast.remove(), 300);
    }, duration);
  }

  private showZoneBanner(title: string, sub: string): void {
    this.zoneTitleEl.textContent = title;
    this.zoneSubEl.textContent = sub;
    this.zoneBanner.classList.add('is-visible');

    if (this.zoneTimer !== null) {
      window.clearTimeout(this.zoneTimer);
    }
    this.zoneTimer = window.setTimeout(() => {
      this.zoneBanner.classList.remove('is-visible');
      this.zoneTimer = null;
    }, 2900);
  }

  private showRealmBanner(
    kicker: string,
    main: string,
    desc: string,
    isTribulation: boolean,
    durationMs: number
  ): void {
    this.realmKickerEl.textContent = kicker;
    this.realmMainEl.textContent = main;
    this.realmDescEl.textContent = desc;
    this.realmBanner.classList.toggle('is-tribulation', isTribulation);
    this.realmBanner.classList.add('is-visible');

    if (this.realmTimer !== null) {
      window.clearTimeout(this.realmTimer);
    }
    this.realmTimer = window.setTimeout(() => {
      this.realmBanner.classList.remove('is-visible');
      this.realmTimer = null;
    }, durationMs);
  }

  private triggerHurtFlash(): void {
    this.hurtVignette.classList.add('is-flash');
    if (this.hurtTimer !== null) {
      window.clearTimeout(this.hurtTimer);
    }
    this.hurtTimer = window.setTimeout(() => {
      this.hurtVignette.classList.remove('is-flash');
      this.hurtTimer = null;
    }, 220);
  }

  private clearFloatingNumbers(): void {
    for (const item of this.numbers) {
      item.el.remove();
    }
    this.numbers.length = 0;
  }

  public dispose(): void {
    if (this.zoneTimer !== null) window.clearTimeout(this.zoneTimer);
    if (this.realmTimer !== null) window.clearTimeout(this.realmTimer);
    if (this.hurtTimer !== null) window.clearTimeout(this.hurtTimer);
    this.clearFloatingNumbers();
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs.length = 0;
    this.tribulationVignette.remove();
    this.hurtVignette.remove();
    this.layer.remove();
    this.toastStack.remove();
    this.zoneBanner.remove();
    this.realmBanner.remove();
  }
}
