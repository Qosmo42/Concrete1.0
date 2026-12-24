import './styles.css';
import type { EventBus } from '../core/EventBus';
import { REALMS, type GameState } from '../core/GameState';
import type {
  BossStatusEvent,
  HudDependencies,
  IHudManager,
  QualityPreset,
  SkillId,
  SkillState,
} from '../types/game';
import { FloatingTextSystem } from './FloatingText';
import { createGreenBottleSvg, getHerbIconSvg, getSkillIconSvg, UI_ICONS } from './icons';
import { Minimap } from './Minimap';
import { ModalsManager } from './Modals';
import { TitleScreen } from './TitleScreen';

interface SkillSlotRefs {
  id: SkillId;
  button: HTMLButtonElement;
  cdMask: HTMLDivElement;
  cdText: HTMLDivElement;
  flashTimer: number | null;
}

const QUALITY_ORDER: readonly QualityPreset[] = ['high', 'medium', 'low'];
const QUALITY_LABELS: Record<QualityPreset, string> = {
  high: '极清',
  medium: '均衡',
  low: '流畅',
};

/**
 * 《凡人修仙传：青元剑诀》国风仙侠 UI 与 HUD 统一管理器
 */
export class HudManager implements IHudManager {
  private readonly bus: EventBus;
  private readonly state: GameState;
  private readonly root: HTMLElement;
  private readonly deps: HudDependencies;

  private container: HTMLDivElement | null = null;
  private hudLayer: HTMLDivElement | null = null;

  private titleScreen: TitleScreen | null = null;
  private minimap: Minimap | null = null;
  private floatingText: FloatingTextSystem | null = null;
  private modals: ModalsManager | null = null;

  // 左上角道途玉牌引用
  private realmEmblemEl!: HTMLDivElement;
  private realmBadgeEl!: HTMLSpanElement;
  private swordCapEl!: HTMLElement;
  private atkValEl!: HTMLElement;
  private defValEl!: HTMLElement;
  private hpTextEl!: HTMLSpanElement;
  private shieldTagEl!: HTMLSpanElement;
  private hpFillEl!: HTMLDivElement;
  private shieldFillEl!: HTMLDivElement;
  private mpTextEl!: HTMLSpanElement;
  private mpFillEl!: HTMLDivElement;
  private qiTextEl!: HTMLSpanElement;
  private qiFillEl!: HTMLDivElement;
  private breakthroughBtn!: HTMLButtonElement;
  private breakthroughTargetEl!: HTMLSpanElement;
  private tribulationPillEl!: HTMLDivElement;

  // 左下角掌天瓶面板引用
  private bottleVesselEl!: HTMLDivElement;
  private bottleLiquidRect!: SVGRectElement;
  private bottleLiquidSurface!: SVGEllipseElement;
  private bottlePctEl!: HTMLSpanElement;
  private bottleFillEl!: HTMLDivElement;
  private spiritStoneEl!: HTMLElement;
  private herbNichangEl!: HTMLElement;
  private herbTianlingEl!: HTMLElement;
  private herbLingzhiEl!: HTMLElement;
  private bottleBtn!: HTMLButtonElement;

  // 右上角控制条 & 区域引擎状态引用
  private qualityBtn!: HTMLButtonElement;
  private bloomBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private zoneNameEl!: HTMLDivElement;
  private qiDensityEl!: HTMLSpanElement;
  private backendEl!: HTMLSpanElement;
  private fpsEl!: HTMLSpanElement;

  // 右侧主线任务栏引用
  private questListEl!: HTMLDivElement;

  // 顶部 BOSS 血条引用
  private bossWrapEl!: HTMLDivElement;
  private bossCardEl!: HTMLDivElement;
  private bossTitleEl!: HTMLSpanElement;
  private bossSubEl!: HTMLSpanElement;
  private bossHpTextEl!: HTMLSpanElement;
  private bossFillEl!: HTMLDivElement;
  private bossTrailEl!: HTMLDivElement;

  // 中下方交互胶囊 & 底部技能/状态栏引用
  private interactBtn!: HTMLButtonElement;
  private interactTextEl!: HTMLSpanElement;
  private flightBtn!: HTMLButtonElement;
  private meditateBtn!: HTMLButtonElement;
  private skillSlots: SkillSlotRefs[] = [];

  private readonly unsubs: Array<() => void> = [];
  private fpsSyncTimer = 0;
  private lastInteractKey = '';
  private lastQuestSignature = '';

  constructor(bus: EventBus, state: GameState, root: HTMLElement, deps: HudDependencies) {
    this.bus = bus;
    this.state = state;
    this.root = root;
    this.deps = deps;
  }

  public init(): void {
    const container = document.createElement('div');
    container.className = 'fr-root';
    this.container = container;

    // 1. 构建主游戏 HUD 层
    const hud = document.createElement('div');
    hud.className = 'fr-hud';
    this.hudLayer = hud;

    this.buildTopLeft(hud);
    this.buildBottomLeft(hud);
    this.buildTopRight(hud);
    this.buildQuestPanel(hud);
    this.buildBossBar(hud);
    this.buildInteractPrompt(hud);
    this.buildBottomCenter(hud);

    container.appendChild(hud);

    // 2. 装配 3D→2D 飘字与公告、弹窗结算、标题页
    this.floatingText = new FloatingTextSystem(this.bus, this.deps.camera, container);
    this.modals = new ModalsManager(this.bus, this.state, container);
    this.titleScreen = new TitleScreen(this.bus, this.state, container);

    this.root.appendChild(container);
    this.bindEvents();

    // 初始全量同步
    this.syncHudVisibility();
    this.syncPlayerPanel();
    this.syncBottlePanel();
    this.syncTopControls();
    this.syncZoneAndEngine();
    this.renderQuests(true);
    this.syncStanceButtons();
    this.syncSkillBar();
  }

  private buildTopLeft(parent: HTMLElement): void {
    const wrap = document.createElement('aside');
    wrap.className = 'fr-top-left';
    wrap.innerHTML = `
      <div class="fr-panel fr-cultivator-card">
        <div class="fr-cultivator-head">
          <div class="fr-realm-emblem" data-role="realm-emblem" data-stage="炼气期">炼</div>
          <div class="fr-cultivator-meta">
            <div class="fr-cultivator-name-row">
              <span class="fr-cultivator-name">韩立</span>
              <span class="fr-realm-badge" data-role="realm-badge" data-stage="炼气期">炼气初期</span>
            </div>
            <div class="fr-cultivator-stats">
              <span class="fr-stat-chip">飞剑 <strong class="fr-num" data-role="sword-cap">3</strong></span>
              <span class="fr-stat-chip">攻 <strong class="fr-num" data-role="atk-val">24</strong></span>
              <span class="fr-stat-chip">防 <strong class="fr-num" data-role="def-val">8</strong></span>
            </div>
          </div>
        </div>

        <div class="fr-bars">
          <div class="fr-bar-row">
            <div class="fr-bar-header">
              <span class="fr-bar-label">气血</span>
              <span class="fr-bar-val fr-num"><span data-role="hp-text">220 / 220</span><span class="fr-bar-shield-tag" data-role="shield-tag"></span></span>
            </div>
            <div class="fr-bar-track">
              <div class="fr-bar-fill hp" data-role="hp-fill"></div>
              <div class="fr-bar-fill shield" data-role="shield-fill"></div>
            </div>
          </div>

          <div class="fr-bar-row">
            <div class="fr-bar-header">
              <span class="fr-bar-label">灵力</span>
              <span class="fr-bar-val fr-num" data-role="mp-text">160 / 160</span>
            </div>
            <div class="fr-bar-track">
              <div class="fr-bar-fill mp" data-role="mp-fill"></div>
            </div>
          </div>

          <div class="fr-bar-row">
            <div class="fr-bar-header">
              <span class="fr-bar-label">修为</span>
              <span class="fr-bar-val fr-num" data-role="qi-text">0 / 100</span>
            </div>
            <div class="fr-bar-track">
              <div class="fr-bar-fill qi" data-role="qi-fill"></div>
            </div>
          </div>
        </div>
      </div>

      <button type="button" class="fr-interactive fr-breakthrough-btn" data-role="breakthrough-btn">
        <span class="fr-breakthrough-btn-main">${UI_ICONS.lightning}<span>渡劫突破 [B]</span></span>
        <span class="fr-breakthrough-target" data-role="breakthrough-target">→ 炼气中期</span>
      </button>

      <div class="fr-tribulation-pill" data-role="tribulation-pill">
        ${UI_ICONS.lightning}
        <span>九霄雷劫降临 · 稳守心神</span>
      </div>
    `;

    this.realmEmblemEl = wrap.querySelector('[data-role="realm-emblem"]') as HTMLDivElement;
    this.realmBadgeEl = wrap.querySelector('[data-role="realm-badge"]') as HTMLSpanElement;
    this.swordCapEl = wrap.querySelector('[data-role="sword-cap"]') as HTMLElement;
    this.atkValEl = wrap.querySelector('[data-role="atk-val"]') as HTMLElement;
    this.defValEl = wrap.querySelector('[data-role="def-val"]') as HTMLElement;
    this.hpTextEl = wrap.querySelector('[data-role="hp-text"]') as HTMLSpanElement;
    this.shieldTagEl = wrap.querySelector('[data-role="shield-tag"]') as HTMLSpanElement;
    this.hpFillEl = wrap.querySelector('[data-role="hp-fill"]') as HTMLDivElement;
    this.shieldFillEl = wrap.querySelector('[data-role="shield-fill"]') as HTMLDivElement;
    this.mpTextEl = wrap.querySelector('[data-role="mp-text"]') as HTMLSpanElement;
    this.mpFillEl = wrap.querySelector('[data-role="mp-fill"]') as HTMLDivElement;
    this.qiTextEl = wrap.querySelector('[data-role="qi-text"]') as HTMLSpanElement;
    this.qiFillEl = wrap.querySelector('[data-role="qi-fill"]') as HTMLDivElement;
    this.breakthroughBtn = wrap.querySelector('[data-role="breakthrough-btn"]') as HTMLButtonElement;
    this.breakthroughTargetEl = wrap.querySelector('[data-role="breakthrough-target"]') as HTMLSpanElement;
    this.tribulationPillEl = wrap.querySelector('[data-role="tribulation-pill"]') as HTMLDivElement;

    this.breakthroughBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.breakthroughBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.bus.emit('ui:trigger_breakthrough');
    });

    parent.appendChild(wrap);
  }

  private buildBottomLeft(parent: HTMLElement): void {
    const wrap = document.createElement('aside');
    wrap.className = 'fr-bottom-left';
    wrap.innerHTML = `
      <div class="fr-panel fr-bottle-panel">
        <div class="fr-bottle-top">
          <div class="fr-bottle-vessel" data-role="bottle-vessel">
            ${createGreenBottleSvg()}
          </div>
          <div class="fr-bottle-info">
            <div class="fr-bottle-title-row">
              <span class="fr-bottle-title">掌天瓶</span>
              <span class="fr-bottle-pct fr-num" data-role="bottle-pct">100%</span>
            </div>
            <div class="fr-bottle-charge-track">
              <div class="fr-bottle-charge-fill" data-role="bottle-fill"></div>
            </div>
            <div class="fr-stone-row">
              ${UI_ICONS.stone}
              <span>下品灵石</span>
              <span class="fr-stone-val fr-num" data-role="spirit-stones">20</span>
            </div>
          </div>
        </div>

        <div class="fr-herb-grid">
          <div class="fr-herb-item">
            <div class="fr-herb-head">${getHerbIconSvg('nichang')}<span class="fr-herb-count fr-num" data-role="herb-nichang">0</span></div>
            <span class="fr-herb-name">霓裳草</span>
          </div>
          <div class="fr-herb-item">
            <div class="fr-herb-head">${getHerbIconSvg('tianling')}<span class="fr-herb-count fr-num" data-role="herb-tianling">0</span></div>
            <span class="fr-herb-name">天灵果</span>
          </div>
          <div class="fr-herb-item">
            <div class="fr-herb-head">${getHerbIconSvg('lingzhi')}<span class="fr-herb-count fr-num" data-role="herb-lingzhi">0</span></div>
            <span class="fr-herb-name">千年灵芝</span>
          </div>
        </div>

        <button type="button" class="fr-interactive fr-bottle-btn" data-role="bottle-btn">
          <span>催熟灵草 [G]</span>
        </button>
      </div>
    `;

    this.bottleVesselEl = wrap.querySelector('[data-role="bottle-vessel"]') as HTMLDivElement;
    this.bottleLiquidRect = wrap.querySelector('.fr-bottle-liquid-rect') as SVGRectElement;
    this.bottleLiquidSurface = wrap.querySelector('.fr-bottle-liquid-surface') as SVGEllipseElement;
    this.bottlePctEl = wrap.querySelector('[data-role="bottle-pct"]') as HTMLSpanElement;
    this.bottleFillEl = wrap.querySelector('[data-role="bottle-fill"]') as HTMLDivElement;
    this.spiritStoneEl = wrap.querySelector('[data-role="spirit-stones"]') as HTMLElement;
    this.herbNichangEl = wrap.querySelector('[data-role="herb-nichang"]') as HTMLElement;
    this.herbTianlingEl = wrap.querySelector('[data-role="herb-tianling"]') as HTMLElement;
    this.herbLingzhiEl = wrap.querySelector('[data-role="herb-lingzhi"]') as HTMLElement;
    this.bottleBtn = wrap.querySelector('[data-role="bottle-btn"]') as HTMLButtonElement;

    this.bottleBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.bottleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.bus.emit('ui:trigger_green_bottle');
    });

    parent.appendChild(wrap);
  }

  private buildTopRight(parent: HTMLElement): void {
    const wrap = document.createElement('aside');
    wrap.className = 'fr-top-right';
    wrap.innerHTML = `
      <div class="fr-control-bar fr-interactive">
        <button type="button" class="fr-icon-btn" data-role="quality-btn" title="切换画面品质">极清</button>
        <button type="button" class="fr-icon-btn is-active" data-role="bloom-btn" title="切换 Bloom 灵光泛光">${UI_ICONS.bloom}<span>辉光</span></button>
        <button type="button" class="fr-icon-btn is-active" data-role="mute-btn" title="切换国风音效">${UI_ICONS.soundOn}</button>
        <button type="button" class="fr-icon-btn" data-role="help-btn" title="修仙操作指南 [H]">${UI_ICONS.help}<span>H</span></button>
      </div>

      <div class="fr-panel fr-minimap-card">
        <div class="fr-minimap-canvas-wrap fr-interactive" data-role="minimap-wrap" title="点击切换全局/随身罗盘视角">
          <span class="fr-minimap-mode-tag" data-role="minimap-mode">天南全局</span>
        </div>
        <div class="fr-zone-caption">
          <div class="fr-zone-name" data-role="zone-name">黄枫谷主峰玉台</div>
          <div class="fr-zone-sub-row">
            <span class="fr-qi-density" data-role="qi-density">灵气 1.5x</span>
            <span class="fr-engine-pill fr-num">
              <span class="fr-engine-backend" data-role="backend">WebGL 2</span>
              <span data-role="fps">60 FPS</span>
            </span>
          </div>
        </div>
      </div>
    `;

    this.qualityBtn = wrap.querySelector('[data-role="quality-btn"]') as HTMLButtonElement;
    this.bloomBtn = wrap.querySelector('[data-role="bloom-btn"]') as HTMLButtonElement;
    this.muteBtn = wrap.querySelector('[data-role="mute-btn"]') as HTMLButtonElement;
    const helpBtn = wrap.querySelector('[data-role="help-btn"]') as HTMLButtonElement;

    const minimapWrap = wrap.querySelector('[data-role="minimap-wrap"]') as HTMLDivElement;
    const modeTag = wrap.querySelector('[data-role="minimap-mode"]') as HTMLSpanElement;
    this.minimap = new Minimap(this.state, this.deps, minimapWrap, modeTag);

    this.zoneNameEl = wrap.querySelector('[data-role="zone-name"]') as HTMLDivElement;
    this.qiDensityEl = wrap.querySelector('[data-role="qi-density"]') as HTMLSpanElement;
    this.backendEl = wrap.querySelector('[data-role="backend"]') as HTMLSpanElement;
    this.fpsEl = wrap.querySelector('[data-role="fps"]') as HTMLSpanElement;

    const stopDown = (e: Event) => e.stopPropagation();
    for (const btn of [this.qualityBtn, this.bloomBtn, this.muteBtn, helpBtn]) {
      btn.addEventListener('pointerdown', stopDown);
    }

    this.qualityBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = QUALITY_ORDER.indexOf(this.state.player.qualityPreset);
      const next = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length];
      this.bus.emit('ui:set_quality', { preset: next });
    });

    this.bloomBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.bus.emit('ui:toggle_bloom', {});
    });

    this.muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.bus.emit('ui:toggle_mute');
    });

    helpBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.modals?.toggleHelp();
    });

    parent.appendChild(wrap);
  }

  private buildQuestPanel(parent: HTMLElement): void {
    const panel = document.createElement('section');
    panel.className = 'fr-panel fr-quest-panel';
    panel.innerHTML = `
      <div class="fr-quest-header fr-interactive" data-role="quest-toggle" title="点击收起或展开修仙主线">
        <div class="fr-quest-title-wrap">
          <span>修仙主线</span>
        </div>
        <span class="fr-quest-toggle-icon">${UI_ICONS.chevron}</span>
      </div>
      <div class="fr-quest-list" data-role="quest-list"></div>
    `;

    this.questListEl = panel.querySelector('[data-role="quest-list"]') as HTMLDivElement;
    const toggleHeader = panel.querySelector('[data-role="quest-toggle"]') as HTMLDivElement;

    toggleHeader.addEventListener('pointerdown', (e) => e.stopPropagation());
    toggleHeader.addEventListener('click', (e) => {
      e.stopPropagation();
      panel.classList.toggle('is-collapsed');
    });

    parent.appendChild(panel);
  }

  private buildBossBar(parent: HTMLElement): void {
    const wrap = document.createElement('div');
    wrap.className = 'fr-boss-bar-wrap';
    wrap.innerHTML = `
      <div class="fr-panel fr-boss-card" data-role="boss-card">
        <div class="fr-boss-head">
          <div class="fr-boss-name-group">
            <span class="fr-boss-title" data-role="boss-title">千年墨蛟王</span>
            <span class="fr-boss-sub" data-role="boss-sub">结丹期大妖</span>
            <span class="fr-boss-phase-tag">狂暴 · 妖丹暴走</span>
          </div>
          <span class="fr-boss-hp-text fr-num" data-role="boss-hp-text">0 / 0</span>
        </div>
        <div class="fr-boss-track">
          <div class="fr-boss-trail" data-role="boss-trail"></div>
          <div class="fr-boss-fill" data-role="boss-fill"></div>
        </div>
      </div>
    `;

    this.bossWrapEl = wrap;
    this.bossCardEl = wrap.querySelector('[data-role="boss-card"]') as HTMLDivElement;
    this.bossTitleEl = wrap.querySelector('[data-role="boss-title"]') as HTMLSpanElement;
    this.bossSubEl = wrap.querySelector('[data-role="boss-sub"]') as HTMLSpanElement;
    this.bossHpTextEl = wrap.querySelector('[data-role="boss-hp-text"]') as HTMLSpanElement;
    this.bossFillEl = wrap.querySelector('[data-role="boss-fill"]') as HTMLDivElement;
    this.bossTrailEl = wrap.querySelector('[data-role="boss-trail"]') as HTMLDivElement;

    parent.appendChild(wrap);
  }

  private buildInteractPrompt(parent: HTMLElement): void {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fr-interact-prompt';
    btn.innerHTML = `
      <span class="fr-interact-key">E</span>
      <span data-role="interact-text">采摘灵草</span>
    `;

    this.interactBtn = btn;
    this.interactTextEl = btn.querySelector('[data-role="interact-text"]') as HTMLSpanElement;

    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.bus.emit('ui:trigger_interact');
    });

    parent.appendChild(btn);
  }

  private buildBottomCenter(parent: HTMLElement): void {
    const wrap = document.createElement('div');
    wrap.className = 'fr-bottom-center';

    // 左侧：御剑飞行 [F]
    const flightBtn = document.createElement('button');
    flightBtn.type = 'button';
    flightBtn.className = 'fr-interactive fr-stance-pill';
    flightBtn.innerHTML = `
      ${UI_ICONS.flight}
      <span class="fr-stance-name">御剑飞行</span>
      <span class="fr-stance-key">[F]</span>
    `;
    flightBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    flightBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.bus.emit('ui:trigger_flight');
    });
    this.flightBtn = flightBtn;

    // 中央：7 法宝技能栏
    const dock = document.createElement('div');
    dock.className = 'fr-panel fr-skill-dock';

    const skills = this.state.getSkillList();
    this.skillSlots = skills.map((skill) => {
      const slot = this.createSkillSlot(skill);
      dock.appendChild(slot.button);
      return slot;
    });

    // 右侧：打坐吐纳 [C]
    const meditateBtn = document.createElement('button');
    meditateBtn.type = 'button';
    meditateBtn.className = 'fr-interactive fr-stance-pill';
    meditateBtn.innerHTML = `
      ${UI_ICONS.meditate}
      <span class="fr-stance-name">打坐吐纳</span>
      <span class="fr-stance-key">[C]</span>
    `;
    meditateBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    meditateBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.bus.emit('ui:trigger_meditate');
    });
    this.meditateBtn = meditateBtn;

    wrap.append(flightBtn, dock, meditateBtn);
    parent.appendChild(wrap);
  }

  private createSkillSlot(skill: SkillState): SkillSlotRefs {
    const reqRealmName = REALMS[skill.minRealmIndex]?.name ?? '炼气初期';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'fr-interactive fr-skill-slot';
    button.dataset.skillId = skill.id;
    button.innerHTML = `
      <span class="fr-skill-hotkey">${skill.hotkey}</span>
      ${skill.mpCost > 0 ? `<span class="fr-skill-mp">${skill.mpCost}</span>` : ''}
      <span class="fr-skill-icon">${getSkillIconSvg(skill.id)}</span>
      <span class="fr-skill-name">${skill.shortName}</span>
      <div class="fr-skill-cd-mask" data-role="cd-mask"></div>
      <div class="fr-skill-cd-text" data-role="cd-text"></div>
      <div class="fr-skill-lock-badge">${UI_ICONS.lock}</div>
      <div class="fr-skill-tooltip" role="tooltip">
        <div class="fr-tooltip-head">
          <span class="fr-tooltip-title">${skill.name}</span>
          <span class="fr-tooltip-key">[${skill.hotkey}]</span>
        </div>
        <p class="fr-tooltip-desc">${skill.description}</p>
        <div class="fr-tooltip-meta">
          <span>灵力 ${skill.mpCost > 0 ? skill.mpCost : '无耗'}</span>
          <span>调息 ${skill.cooldown}s</span>
          <span>${reqRealmName}</span>
        </div>
      </div>
    `;

    button.addEventListener('pointerdown', (e) => e.stopPropagation());
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      this.bus.emit('ui:trigger_skill', { skillId: skill.id });
    });

    const cdMask = button.querySelector('[data-role="cd-mask"]') as HTMLDivElement;
    const cdText = button.querySelector('[data-role="cd-text"]') as HTMLDivElement;

    return {
      id: skill.id,
      button,
      cdMask,
      cdText,
      flashTimer: null,
    };
  }

  private bindEvents(): void {
    this.unsubs.push(
      this.bus.on('game:start', () => {
        this.syncHudVisibility();
      }),
      this.bus.on('game:restart', () => {
        this.syncHudVisibility();
        this.bossWrapEl.classList.remove('is-active');
        this.bossCardEl.classList.remove('is-phase2');
        this.renderQuests(true);
      }),
      this.bus.on('state:changed', () => {
        this.syncHudVisibility();
        this.syncTopControls();
        this.syncZoneAndEngine();
      }),
      this.bus.on('quest:updated', () => {
        this.renderQuests(true);
      }),
      this.bus.on('cultivation:flight_toggle', () => {
        this.syncStanceButtons();
      }),
      this.bus.on('cultivation:meditate_toggle', () => {
        this.syncStanceButtons();
      }),
      this.bus.on('combat:skill_cast', ({ skillId }) => {
        this.flashSkillSlot(skillId);
      }),
      this.bus.on('combat:boss_status', (status) => {
        this.updateBossBar(status);
      })
    );
  }

  private flashSkillSlot(skillId: SkillId): void {
    const slot = this.skillSlots.find((s) => s.id === skillId);
    if (!slot) return;
    slot.button.classList.add('is-cast-flash');
    if (slot.flashTimer !== null) {
      window.clearTimeout(slot.flashTimer);
    }
    slot.flashTimer = window.setTimeout(() => {
      slot.button.classList.remove('is-cast-flash');
      slot.flashTimer = null;
    }, 200);
  }

  private updateBossBar(status: BossStatusEvent): void {
    if (!status.active || status.hp <= 0) {
      this.bossWrapEl.classList.remove('is-active');
      return;
    }
    this.bossWrapEl.classList.add('is-active');
    this.bossCardEl.classList.toggle('is-phase2', status.phase === 2);
    this.bossTitleEl.textContent = status.name;
    this.bossSubEl.textContent = status.title || '结丹期大妖';
    const hp = Math.max(0, Math.round(status.hp));
    const maxHp = Math.max(1, Math.round(status.maxHp));
    const pct = Math.min(100, Math.max(0, (hp / maxHp) * 100));
    this.bossHpTextEl.textContent = `${hp} / ${maxHp}`;
    this.bossFillEl.style.width = `${pct.toFixed(1)}%`;
    this.bossTrailEl.style.width = `${pct.toFixed(1)}%`;
  }

  private syncHudVisibility(): void {
    if (!this.hudLayer) return;
    const started = this.state.player.gameStarted;
    this.hudLayer.classList.toggle('is-visible', started);
    if (started) {
      this.titleScreen?.hide(false);
    }
  }

  private syncPlayerPanel(): void {
    const p = this.state.player;
    const realm = this.state.getCurrentRealm();
    const stageChar = realm.stage === '结丹期' ? '丹' : realm.stage === '筑基期' ? '基' : '炼';

    this.realmEmblemEl.textContent = stageChar;
    this.realmEmblemEl.dataset.stage = realm.stage;
    this.realmBadgeEl.textContent = p.realmName;
    this.realmBadgeEl.dataset.stage = realm.stage;

    this.swordCapEl.textContent = String(p.flyingSwordCap);
    this.atkValEl.textContent = String(p.attack);
    this.defValEl.textContent = String(p.defense);

    const hpNow = Math.ceil(p.hp);
    const hpPct = Math.min(100, Math.max(0, (p.hp / Math.max(1, p.maxHp)) * 100));
    const shieldNow = Math.round(p.shield);
    const shieldPct = Math.min(100, Math.max(0, (p.shield / Math.max(1, p.maxHp)) * 100));

    this.hpTextEl.textContent = `${hpNow} / ${p.maxHp}`;
    this.shieldTagEl.textContent = shieldNow > 0 ? `+盾${shieldNow}` : '';
    this.hpFillEl.style.width = `${hpPct.toFixed(1)}%`;
    this.shieldFillEl.style.width = `${shieldPct.toFixed(1)}%`;

    const mpNow = Math.floor(p.mp);
    const mpPct = Math.min(100, Math.max(0, (p.mp / Math.max(1, p.maxMp)) * 100));
    this.mpTextEl.textContent = `${mpNow} / ${p.maxMp}`;
    this.mpFillEl.style.width = `${mpPct.toFixed(1)}%`;

    const qiNow = Math.floor(p.qi);
    const qiPct = Math.min(100, Math.max(0, (p.qi / Math.max(1, p.maxQi)) * 100));
    this.qiTextEl.textContent = `${qiNow} / ${p.maxQi}`;
    this.qiFillEl.style.width = `${qiPct.toFixed(1)}%`;
    this.qiFillEl.classList.toggle('is-full', p.qi >= p.maxQi);

    // 渡劫突破按钮判定
    const check = this.state.canAttemptBreakthrough();
    this.breakthroughBtn.classList.toggle('is-ready', check.ok && !p.isTribulating);
    if (check.targetRealm) {
      this.breakthroughTargetEl.textContent = `→ ${check.targetRealm.name}`;
    }
    this.tribulationPillEl.classList.toggle('is-active', p.isTribulating);
  }

  private syncBottlePanel(): void {
    const p = this.state.player;
    const pct = Math.min(100, Math.max(0, p.greenBottleCharge));
    const pctInt = Math.floor(pct);
    const ready = pct >= 50 && !p.isDead;

    this.bottlePctEl.textContent = `${pctInt}%`;
    this.bottleFillEl.style.width = `${pct.toFixed(1)}%`;

    // 更新掌天瓶 SVG 内部绿液液面高度（y 从 50 升至 14）
    const liquidTopY = 50 - (pct / 100) * 36;
    const liquidHeight = Math.max(0, 52 - liquidTopY);
    this.bottleLiquidRect.setAttribute('y', liquidTopY.toFixed(1));
    this.bottleLiquidRect.setAttribute('height', liquidHeight.toFixed(1));
    this.bottleLiquidSurface.setAttribute('cy', liquidTopY.toFixed(1));
    this.bottleLiquidSurface.setAttribute('opacity', pct > 2 ? '0.82' : '0');

    this.bottleVesselEl.classList.toggle('is-ready', ready);
    this.bottleBtn.classList.toggle('is-ready', ready);
    this.bottleBtn.disabled = !ready;

    this.spiritStoneEl.textContent = String(p.spiritStones);
    this.herbNichangEl.textContent = String(p.herbs.nichang ?? 0);
    this.herbTianlingEl.textContent = String(p.herbs.tianling ?? 0);
    this.herbLingzhiEl.textContent = String(p.herbs.lingzhi ?? 0);
  }

  private syncTopControls(): void {
    const p = this.state.player;
    this.qualityBtn.textContent = QUALITY_LABELS[p.qualityPreset];
    this.bloomBtn.classList.toggle('is-active', p.bloomEnabled);
    this.bloomBtn.classList.toggle('is-off', !p.bloomEnabled);

    this.muteBtn.classList.toggle('is-active', !p.muted);
    this.muteBtn.classList.toggle('is-off', p.muted);
    this.muteBtn.innerHTML = p.muted ? UI_ICONS.soundOff : UI_ICONS.soundOn;
  }

  private syncZoneAndEngine(): void {
    const p = this.state.player;
    this.zoneNameEl.textContent = p.currentZoneName;
    this.qiDensityEl.textContent = `灵气 ${p.currentQiDensity.toFixed(1)}x`;
    this.backendEl.textContent = p.rendererBackend;
    this.fpsEl.textContent = `${p.fps} FPS`;
  }

  private syncStanceButtons(): void {
    const p = this.state.player;
    this.flightBtn.classList.toggle('is-active-flight', p.isFlying);
    this.meditateBtn.classList.toggle('is-active', p.isMeditating);
  }

  private syncSkillBar(): void {
    const p = this.state.player;
    for (const slot of this.skillSlots) {
      const skill = this.state.getSkill(slot.id);
      const locked = p.realmIndex < skill.minRealmIndex;
      const onCd = skill.remainingCooldown > 0.03;
      const lowMp = p.mp < skill.mpCost;

      slot.button.classList.toggle('is-locked', locked);
      slot.button.classList.toggle('is-cooldown', onCd);
      slot.button.classList.toggle('is-low-mp', !locked && lowMp);

      if (onCd) {
        const pct = Math.min(100, (skill.remainingCooldown / Math.max(0.1, skill.cooldown)) * 100);
        slot.cdMask.style.height = `${pct.toFixed(1)}%`;
        slot.cdText.textContent =
          skill.remainingCooldown >= 10
            ? String(Math.ceil(skill.remainingCooldown))
            : skill.remainingCooldown.toFixed(1);
      } else {
        slot.cdMask.style.height = '0%';
        slot.cdText.textContent = '';
      }
    }
  }

  private syncInteractPrompt(): void {
    const nearest = this.state.player.nearestInteractable;
    if (!nearest || this.state.player.isDead) {
      if (this.lastInteractKey !== '') {
        this.lastInteractKey = '';
        this.interactBtn.classList.remove('is-visible');
      }
      return;
    }

    const key = `${nearest.id}:${nearest.prompt}`;
    if (key !== this.lastInteractKey) {
      this.lastInteractKey = key;
      // 去掉自带 [E] 前缀避免与左方键位徽标重复
      const cleanPrompt = nearest.prompt.replace(/^\[E\]\s*/i, '');
      this.interactTextEl.textContent = cleanPrompt;
    }
    this.interactBtn.classList.add('is-visible');
  }

  private renderQuests(force = false): void {
    const sig = this.state.quests
      .map((q) => `${q.id}:${q.currentCount}/${q.targetCount}:${q.completed ? 1 : 0}:${q.active ? 1 : 0}`)
      .join('|');
    if (!force && sig === this.lastQuestSignature) return;
    this.lastQuestSignature = sig;

    const frag = document.createDocumentFragment();
    for (const q of this.state.quests) {
      const item = document.createElement('div');
      item.className = 'fr-quest-item';
      if (q.active && !q.completed) item.classList.add('is-active');
      if (q.completed) item.classList.add('is-completed');

      const pct = Math.min(100, Math.round((q.currentCount / Math.max(1, q.targetCount)) * 100));
      item.innerHTML = `
        <div class="fr-quest-item-head">
          <span class="fr-quest-item-title">${q.order}. ${q.title}</span>
          ${q.completed ? '<span class="fr-quest-stamp">已成</span>' : ''}
        </div>
        ${q.active && !q.completed ? `<p class="fr-quest-desc">${q.description}</p>` : ''}
        ${
          !q.completed
            ? `
          <div class="fr-quest-progress-row">
            <span>${q.objectiveText}</span>
            <span class="fr-num">${q.currentCount} / ${q.targetCount}</span>
          </div>
          <div class="fr-quest-bar">
            <div class="fr-quest-bar-fill" style="width:${pct}%"></div>
          </div>`
            : ''
        }
      `;
      frag.appendChild(item);
    }

    this.questListEl.replaceChildren(frag);
  }

  public update(dt: number): void {
    if (!this.container) return;

    this.floatingText?.update(dt);

    if (!this.state.player.gameStarted) {
      return;
    }

    this.syncPlayerPanel();
    this.syncBottlePanel();
    this.syncStanceButtons();
    this.syncSkillBar();
    this.syncInteractPrompt();
    this.renderQuests(false);
    this.minimap?.update(dt);

    // 每 0.25s 刷新一次 FPS 与区域胶囊文本，减少无谓 DOM 写入
    this.fpsSyncTimer += dt;
    if (this.fpsSyncTimer >= 0.25) {
      this.fpsSyncTimer = 0;
      this.syncZoneAndEngine();
    }
  }

  public dispose(): void {
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs.length = 0;

    for (const slot of this.skillSlots) {
      if (slot.flashTimer !== null) {
        window.clearTimeout(slot.flashTimer);
      }
    }
    this.skillSlots = [];

    this.titleScreen?.dispose();
    this.minimap?.dispose();
    this.floatingText?.dispose();
    this.modals?.dispose();

    this.titleScreen = null;
    this.minimap = null;
    this.floatingText = null;
    this.modals = null;

    this.container?.remove();
    this.container = null;
    this.hudLayer = null;
  }
}
