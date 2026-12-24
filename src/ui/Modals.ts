import type { EventBus } from '../core/EventBus';
import type { GameState } from '../core/GameState';

/**
 * 操作指南弹窗 (H)、阵亡重修遮罩与通关大捷结算界面
 */
export class ModalsManager {
  private readonly bus: EventBus;
  private readonly state: GameState;
  private readonly helpBackdrop: HTMLDivElement;
  private readonly deadBackdrop: HTMLDivElement;
  private readonly victoryBackdrop: HTMLDivElement;

  private readonly deadRealmEl: HTMLElement;
  private readonly deadKillsEl: HTMLElement;
  private readonly deadHerbsEl: HTMLElement;

  private readonly victoryRealmEl: HTMLElement;
  private readonly victoryKillsEl: HTMLElement;
  private readonly victoryTimeEl: HTMLElement;

  private readonly unsubs: Array<() => void> = [];

  constructor(bus: EventBus, state: GameState, parent: HTMLElement) {
    this.bus = bus;
    this.state = state;

    // 1. 操作指南弹窗 (H)
    this.helpBackdrop = document.createElement('div');
    this.helpBackdrop.className = 'fr-modal-backdrop';
    this.helpBackdrop.innerHTML = `
      <div class="fr-panel fr-modal-card" role="dialog" aria-modal="true" aria-label="修仙操作指南">
        <div class="fr-modal-header">
          <h3 class="fr-modal-title">青元剑诀 · 操作与修仙指南</h3>
          <button type="button" class="fr-modal-close" data-role="close-help" aria-label="关闭">×</button>
        </div>
        <div class="fr-help-grid">
          <section class="fr-help-section">
            <h4>身法与御剑</h4>
            <div class="fr-help-rows">
              <div class="fr-help-row"><span><kbd class="fr-kbd">W A S D</kbd></span><span>四方行走 / 御剑巡航</span></div>
              <div class="fr-help-row"><span><kbd class="fr-kbd">右键拖拽</kbd> / <kbd class="fr-kbd">滚轮</kbd></span><span>旋转视角 / 缩放视距</span></div>
              <div class="fr-help-row"><span><kbd class="fr-kbd">Space</kbd> / <kbd class="fr-kbd">Ctrl</kbd></span><span>跳跃 / 御剑爬升与下降</span></div>
              <div class="fr-help-row"><span><kbd class="fr-kbd">F</kbd></span><span>御剑飞行开关（持续微耗法力）</span></div>
              <div class="fr-help-row"><span><kbd class="fr-kbd">右键</kbd> / <kbd class="fr-kbd">V</kbd></span><span>神风闪避（瞬掠规避伤害）</span></div>
            </div>
          </section>

          <section class="fr-help-section">
            <h4>法宝神通</h4>
            <div class="fr-help-rows">
              <div class="fr-help-row"><span><kbd class="fr-kbd">左键</kbd></span><span>青竹剑气 · 三段连斩</span></div>
              <div class="fr-help-row"><span><kbd class="fr-kbd">1</kbd> 青竹蜂云剑</span><span>追踪飞剑齐射（随境界增数）</span></div>
              <div class="fr-help-row"><span><kbd class="fr-kbd">2</kbd> 符宝·金光砖</span><span>巨砖镇压范围击退</span></div>
              <div class="fr-help-row"><span><kbd class="fr-kbd">3</kbd> 青元剑盾</span><span>凝结护盾并剑气反伤</span></div>
              <div class="fr-help-row"><span><kbd class="fr-kbd">4</kbd> 辟邪神雷 · <kbd class="fr-kbd">R</kbd> 大庚剑阵</span><span>天雷克魔 / 万剑绝阵</span></div>
            </div>
          </section>

          <section class="fr-help-section is-wide">
            <h4>修仙机缘与破境法门</h4>
            <div class="fr-help-rows">
              <div class="fr-help-row"><span><kbd class="fr-kbd">E</kbd> 采集 / 交互</span><span>采摘青竹灵林与碧波灵潭灵草，或参悟传功石碑</span></div>
              <div class="fr-help-row"><span><kbd class="fr-kbd">G</kbd> 掌天瓶催熟</span><span>绿液充能 ≥ 50% 即可催熟附近灵草为千年灵药，或直接凝练海量修为</span></div>
              <div class="fr-help-row"><span><kbd class="fr-kbd">C</kbd> 打坐吐纳 · <kbd class="fr-kbd">B</kbd> 渡劫突破</span><span>在高灵气处打坐极速聚灵，修为满时按 [B] 引动天劫晋升境界！</span></div>
            </div>
          </section>
        </div>
      </div>
    `;

    // 2. 阵亡重修遮罩
    this.deadBackdrop = document.createElement('div');
    this.deadBackdrop.className = 'fr-modal-backdrop';
    this.deadBackdrop.innerHTML = `
      <div class="fr-panel fr-result-card" role="dialog" aria-modal="true" aria-label="道躯重创">
        <span class="fr-result-seal is-dead">道躯重创 · 仙途未绝</span>
        <h2 class="fr-result-title">灵元溃散</h2>
        <p class="fr-result-desc">血色禁地凶险异常，幸得掌天瓶护住一缕真元。可重返黄枫谷主峰玉台，重整剑阵再战妖邪。</p>
        <div class="fr-result-stats">
          <div class="fr-result-stat-box">
            <div class="fr-result-stat-label">当前境界</div>
            <div class="fr-result-stat-val" data-role="dead-realm">炼气初期</div>
          </div>
          <div class="fr-result-stat-box">
            <div class="fr-result-stat-label">斩妖除魔</div>
            <div class="fr-result-stat-val fr-num" data-role="dead-kills">0</div>
          </div>
          <div class="fr-result-stat-box">
            <div class="fr-result-stat-label">采摘灵草</div>
            <div class="fr-result-stat-val fr-num" data-role="dead-herbs">0</div>
          </div>
        </div>
        <div class="fr-result-actions">
          <button type="button" class="fr-btn-primary" data-role="restart-from-dead">重踏仙途</button>
        </div>
      </div>
    `;

    // 3. 通关大捷界面
    this.victoryBackdrop = document.createElement('div');
    this.victoryBackdrop.className = 'fr-modal-backdrop';
    this.victoryBackdrop.innerHTML = `
      <div class="fr-panel fr-result-card" role="dialog" aria-modal="true" aria-label="墨蛟伏诛 通关大捷">
        <span class="fr-result-seal is-victory">天南扬名 · 大道可期</span>
        <h2 class="fr-result-title">千年墨蛟伏诛</h2>
        <p class="fr-result-desc">青竹蜂云剑光映彻血色禁地，千年墨蛟王妖丹碎裂。韩立此战名震越国七派，仙途更进一步！</p>
        <div class="fr-result-stats">
          <div class="fr-result-stat-box">
            <div class="fr-result-stat-label">达成境界</div>
            <div class="fr-result-stat-val" data-role="vic-realm">筑基初期</div>
          </div>
          <div class="fr-result-stat-box">
            <div class="fr-result-stat-label">斩妖总数</div>
            <div class="fr-result-stat-val fr-num" data-role="vic-kills">0</div>
          </div>
          <div class="fr-result-stat-box">
            <div class="fr-result-stat-label">问道历时</div>
            <div class="fr-result-stat-val fr-num" data-role="vic-time">00:00</div>
          </div>
        </div>
        <div class="fr-result-actions">
          <button type="button" class="fr-btn-secondary" data-role="continue-explore">继续游历</button>
          <button type="button" class="fr-btn-primary" data-role="restart-from-victory">重踏仙途</button>
        </div>
      </div>
    `;

    this.deadRealmEl = this.deadBackdrop.querySelector('[data-role="dead-realm"]') as HTMLElement;
    this.deadKillsEl = this.deadBackdrop.querySelector('[data-role="dead-kills"]') as HTMLElement;
    this.deadHerbsEl = this.deadBackdrop.querySelector('[data-role="dead-herbs"]') as HTMLElement;

    this.victoryRealmEl = this.victoryBackdrop.querySelector('[data-role="vic-realm"]') as HTMLElement;
    this.victoryKillsEl = this.victoryBackdrop.querySelector('[data-role="vic-kills"]') as HTMLElement;
    this.victoryTimeEl = this.victoryBackdrop.querySelector('[data-role="vic-time"]') as HTMLElement;

    parent.append(this.helpBackdrop, this.deadBackdrop, this.victoryBackdrop);
    this.bindInteractions();
  }

  private bindInteractions(): void {
    const stopBubble = (e: Event) => e.stopPropagation();

    for (const backdrop of [this.helpBackdrop, this.deadBackdrop, this.victoryBackdrop]) {
      backdrop.addEventListener('pointerdown', stopBubble);
    }

    this.helpBackdrop.addEventListener('click', (e) => {
      if (e.target === this.helpBackdrop) {
        this.closeHelp();
      }
    });

    const closeHelpBtn = this.helpBackdrop.querySelector('[data-role="close-help"]') as HTMLButtonElement;
    closeHelpBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeHelp();
    });

    const restartDeadBtn = this.deadBackdrop.querySelector('[data-role="restart-from-dead"]') as HTMLButtonElement;
    restartDeadBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeAll();
      this.bus.emit('game:restart');
    });

    const restartVicBtn = this.victoryBackdrop.querySelector('[data-role="restart-from-victory"]') as HTMLButtonElement;
    restartVicBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeAll();
      this.bus.emit('game:restart');
    });

    const continueBtn = this.victoryBackdrop.querySelector('[data-role="continue-explore"]') as HTMLButtonElement;
    continueBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.victoryBackdrop.classList.remove('is-open');
    });

    window.addEventListener('keydown', this.onKeyDown);

    this.unsubs.push(
      this.bus.on('game:player_dead', () => {
        this.closeHelp();
        this.deadRealmEl.textContent = this.state.player.realmName;
        this.deadKillsEl.textContent = String(this.state.player.kills);
        this.deadHerbsEl.textContent = String(this.state.player.totalHerbsCollected);
        this.deadBackdrop.classList.add('is-open');
      }),
      this.bus.on('game:victory', ({ elapsedSeconds, kills, realmName }) => {
        this.closeHelp();
        this.victoryRealmEl.textContent = realmName;
        this.victoryKillsEl.textContent = String(kills);
        this.victoryTimeEl.textContent = this.formatDuration(elapsedSeconds);
        this.victoryBackdrop.classList.add('is-open');
      }),
      this.bus.on('game:restart', () => {
        this.closeAll();
      })
    );
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.state.player.gameStarted) return;
    if (e.key === 'h' || e.key === 'H') {
      if (this.deadBackdrop.classList.contains('is-open') || this.victoryBackdrop.classList.contains('is-open')) {
        return;
      }
      this.toggleHelp();
    } else if (e.key === 'Escape' && this.isHelpOpen()) {
      this.closeHelp();
    }
  };

  public isHelpOpen(): boolean {
    return this.helpBackdrop.classList.contains('is-open');
  }

  public toggleHelp(): void {
    this.helpBackdrop.classList.toggle('is-open');
  }

  public closeHelp(): void {
    this.helpBackdrop.classList.remove('is-open');
  }

  public closeAll(): void {
    this.helpBackdrop.classList.remove('is-open');
    this.deadBackdrop.classList.remove('is-open');
    this.victoryBackdrop.classList.remove('is-open');
  }

  private formatDuration(totalSeconds: number): string {
    const mins = Math.floor(totalSeconds / 60);
    const secs = Math.max(0, Math.floor(totalSeconds % 60));
    return `${String(mins).padStart(2, '0')}分${String(secs).padStart(2, '0')}秒`;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs.length = 0;
    this.helpBackdrop.remove();
    this.deadBackdrop.remove();
    this.victoryBackdrop.remove();
  }
}
