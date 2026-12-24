import type { EventBus } from '../core/EventBus';
import type { GameState } from '../core/GameState';

/**
 * 沉浸式 3D 动态背景标题页
 */
export class TitleScreen {
  private readonly bus: EventBus;
  private readonly state: GameState;
  private readonly el: HTMLElement;
  private readonly backendPill: HTMLSpanElement;
  private readonly unsubs: Array<() => void> = [];
  private hideTimer: number | null = null;
  private dismissed = false;

  constructor(bus: EventBus, state: GameState, parent: HTMLElement) {
    this.bus = bus;
    this.state = state;

    this.el = document.createElement('section');
    this.el.className = 'fr-title-screen';
    this.el.setAttribute('aria-label', '凡人修仙传：青元剑诀 开始界面');
    this.el.innerHTML = `
      <header class="fr-title-top-bar">
        <div class="fr-title-sect-tag">
          <span class="fr-title-sect-dot"></span>
          <span>越国七派 · 黄枫谷外峰玉台</span>
        </div>
        <span class="fr-title-backend-pill" data-role="backend">Three.js WebGPU / TSL</span>
      </header>

      <div class="fr-title-center">
        <div class="fr-title-hero-lockup">
          <div class="fr-title-seal" aria-hidden="true">天南·黄枫谷</div>
          <div class="fr-title-main-wrap">
            <h1 class="fr-title-calligraphy">凡人修仙传</h1>
            <div class="fr-title-divider" aria-hidden="true">
              <span class="fr-title-divider-line"></span>
              <span class="fr-title-divider-diamond"></span>
              <span class="fr-title-divider-line"></span>
            </div>
            <p class="fr-title-subtitle">青元剑诀 · Three.js WebGPU / TSL</p>
            <p class="fr-title-motto">七十二柄青竹蜂云剑出，一瓶绿液逆天改命</p>
          </div>
        </div>

        <button type="button" class="fr-start-btn" data-role="start-btn">踏入仙途</button>
      </div>

      <footer class="fr-title-bottom">
        <div class="fr-feature-badges">
          <span class="fr-feature-badge"><i class="fr-feature-badge-dot"></i>WebGPU / TSL 节点着色</span>
          <span class="fr-feature-badge"><i class="fr-feature-badge-dot"></i>青竹蜂云剑 · 御剑飞行</span>
          <span class="fr-feature-badge"><i class="fr-feature-badge-dot"></i>掌天瓶绿液催熟</span>
          <span class="fr-feature-badge"><i class="fr-feature-badge-dot"></i>九霄雷劫 · 渡劫突破</span>
          <span class="fr-feature-badge"><i class="fr-feature-badge-dot"></i>血色禁地 · 千年墨蛟王</span>
        </div>
        <div class="fr-title-keys">
          <span><kbd class="fr-kbd">WASD</kbd>移动</span>
          <span><kbd class="fr-kbd">左键</kbd>剑气连斩</span>
          <span><kbd class="fr-kbd">1-4 / R</kbd>法宝神通</span>
          <span><kbd class="fr-kbd">F</kbd>御剑飞行</span>
          <span><kbd class="fr-kbd">C</kbd>打坐吐纳</span>
          <span><kbd class="fr-kbd">G</kbd>掌天瓶</span>
          <span><kbd class="fr-kbd">B</kbd>渡劫突破</span>
        </div>
      </footer>
    `;

    this.backendPill = this.el.querySelector('[data-role="backend"]') as HTMLSpanElement;
    const startBtn = this.el.querySelector('[data-role="start-btn"]') as HTMLButtonElement;

    const triggerStart = (e: Event) => {
      e.stopPropagation();
      if (this.dismissed) return;
      this.bus.emit('game:start', {});
    };

    startBtn.addEventListener('click', triggerStart);
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());

    this.unsubs.push(
      this.bus.on('game:start', (payload) => {
        this.hide(Boolean(payload?.skipIntro));
      }),
      this.bus.on('state:changed', () => {
        this.syncBackend();
      })
    );

    parent.appendChild(this.el);
    this.syncBackend();

    if (this.state.player.gameStarted) {
      this.hide(true);
    }
  }

  public syncBackend(): void {
    const backend = this.state.player.rendererBackend;
    this.backendPill.textContent = `${backend} · TSL 实时渲染`;
  }

  public hide(immediate = false): void {
    if (this.dismissed && this.el.classList.contains('is-hidden')) return;
    this.dismissed = true;
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    if (immediate) {
      this.el.classList.add('is-hidden');
      this.el.classList.remove('is-leaving');
      return;
    }
    this.el.classList.add('is-leaving');
    this.hideTimer = window.setTimeout(() => {
      this.el.classList.add('is-hidden');
      this.hideTimer = null;
    }, 560);
  }

  public dispose(): void {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs.length = 0;
    this.el.remove();
  }
}
