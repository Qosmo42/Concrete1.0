import type {
  EnemyInfo,
  HerbType,
  InteractableInfo,
  PlayerState,
  QualityPreset,
  QuestId,
  QuestStep,
  RealmDefinition,
  RendererBackend,
  SkillId,
  SkillState,
  SpiritHerb,
  WorldZone,
} from '../types/game';
import type { EventBus } from './EventBus';

export const REALMS: readonly RealmDefinition[] = [
  {
    index: 0,
    name: '炼气初期',
    stage: '炼气期',
    maxHp: 220,
    maxMp: 160,
    attack: 24,
    defense: 8,
    speed: 10.5,
    qiRequired: 100,
    flyingSwordCap: 3,
    needsTribulation: false,
    breakthroughHerbCount: 0,
    auraColor: '#56e39f',
    description: '初引灵气入体，青元剑诀第一层小成，可御使三柄青竹蜂云剑。',
  },
  {
    index: 1,
    name: '炼气中期',
    stage: '炼气期',
    maxHp: 280,
    maxMp: 210,
    attack: 32,
    defense: 11,
    speed: 11.2,
    qiRequired: 160,
    flyingSwordCap: 6,
    needsTribulation: false,
    breakthroughHerbCount: 0,
    auraColor: '#48e5b4',
    description: '经脉渐宽，青元剑气凝而不散，御剑数目倍增。',
  },
  {
    index: 2,
    name: '炼气后期',
    stage: '炼气期',
    maxHp: 350,
    maxMp: 270,
    attack: 42,
    defense: 15,
    speed: 12.0,
    qiRequired: 230,
    flyingSwordCap: 9,
    needsTribulation: false,
    breakthroughHerbCount: 1,
    auraColor: '#3adbd0',
    description: '灵力醇厚，剑盾护体愈发凝实，已可踏剑巡山。',
  },
  {
    index: 3,
    name: '炼气大圆满',
    stage: '炼气期',
    maxHp: 440,
    maxMp: 340,
    attack: 54,
    defense: 20,
    speed: 12.8,
    qiRequired: 320,
    flyingSwordCap: 12,
    needsTribulation: true,
    breakthroughHerbCount: 1,
    auraColor: '#47c7ff',
    description: '气海充盈至极，须借灵药之力引动天劫，破关筑基！',
  },
  {
    index: 4,
    name: '筑基初期',
    stage: '筑基期',
    maxHp: 620,
    maxMp: 480,
    attack: 76,
    defense: 28,
    speed: 14.0,
    qiRequired: 480,
    flyingSwordCap: 18,
    needsTribulation: false,
    breakthroughHerbCount: 1,
    auraColor: '#5aa6ff',
    description: '灵气化液，道基初成，青竹蜂云剑阵初露峥嵘！',
  },
  {
    index: 5,
    name: '筑基中期',
    stage: '筑基期',
    maxHp: 780,
    maxMp: 600,
    attack: 96,
    defense: 36,
    speed: 15.0,
    qiRequired: 650,
    flyingSwordCap: 24,
    needsTribulation: false,
    breakthroughHerbCount: 1,
    auraColor: '#8d8aff',
    description: '辟邪神雷与剑气相融，妖邪辟易。',
  },
  {
    index: 6,
    name: '筑基后期',
    stage: '筑基期',
    maxHp: 980,
    maxMp: 760,
    attack: 122,
    defense: 46,
    speed: 16.0,
    qiRequired: 880,
    flyingSwordCap: 36,
    needsTribulation: true,
    breakthroughHerbCount: 2,
    auraColor: '#c385ff',
    description: '灵液将凝金丹，再渡九霄雷劫即可成就结丹大道！',
  },
  {
    index: 7,
    name: '结丹初期',
    stage: '结丹期',
    maxHp: 1380,
    maxMp: 1080,
    attack: 168,
    defense: 64,
    speed: 17.5,
    qiRequired: 1500,
    flyingSwordCap: 72,
    needsTribulation: false,
    breakthroughHerbCount: 0,
    auraColor: '#ffd466',
    description: '金丹大道已成，七十二柄青竹蜂云剑齐出，大庚剑阵威震天南！',
  },
] as const;

export function createInitialSkills(): Record<SkillId, SkillState> {
  return {
    sword_slash: {
      id: 'sword_slash',
      name: '青竹剑气',
      shortName: '剑气',
      hotkey: '左键',
      description: '挥斩凝练青元剑气，三段连击斩裂妖邪。',
      mpCost: 0,
      cooldown: 0.34,
      remainingCooldown: 0,
      minRealmIndex: 0,
      accentColor: '#52f2a8',
    },
    dash: {
      id: 'dash',
      name: '神风闪避',
      shortName: '神风',
      hotkey: '右键',
      description: '催动神风舟遁光，瞬间掠出数丈并规避伤害。',
      mpCost: 12,
      cooldown: 1.8,
      remainingCooldown: 0,
      minRealmIndex: 0,
      accentColor: '#7be8ff',
    },
    flying_swords: {
      id: 'flying_swords',
      name: '青竹蜂云剑',
      shortName: '蜂云剑',
      hotkey: '1',
      description: '齐射环身青竹蜂云剑追踪穿刺敌群，境界越高飞剑愈多。',
      mpCost: 24,
      cooldown: 3.5,
      remainingCooldown: 0,
      minRealmIndex: 0,
      accentColor: '#48f59b',
    },
    gold_seal: {
      id: 'gold_seal',
      name: '符宝·金光砖',
      shortName: '金光砖',
      hotkey: '2',
      description: '祭出古宝符宝，化作巨型金砖镇压前方范围妖兽并击退。',
      mpCost: 34,
      cooldown: 6.5,
      remainingCooldown: 0,
      minRealmIndex: 0,
      accentColor: '#ffcb47',
    },
    sword_shield: {
      id: 'sword_shield',
      name: '青元剑盾',
      shortName: '剑盾',
      hotkey: '3',
      description: '以青元剑气在周身结成护体灵盾，吸收大量伤害并微弱回灵。',
      mpCost: 28,
      cooldown: 9.0,
      remainingCooldown: 0,
      minRealmIndex: 0,
      accentColor: '#4de0d8',
    },
    spirit_thunder: {
      id: 'spirit_thunder',
      name: '辟邪神雷',
      shortName: '神雷',
      hotkey: '4',
      description: '引动金色辟邪神雷自九霄劈落，对妖魔鬼煞造成巨额克制伤害。',
      mpCost: 46,
      cooldown: 10.5,
      remainingCooldown: 0,
      minRealmIndex: 0,
      accentColor: '#ffe97a',
    },
    sword_array: {
      id: 'sword_array',
      name: '大庚剑阵',
      shortName: '大庚阵',
      hotkey: 'R',
      description: '布下青元剑诀绝学大庚剑阵，万千金色剑丝持续绞杀阵中强敌！',
      mpCost: 75,
      cooldown: 18.0,
      remainingCooldown: 0,
      minRealmIndex: 0,
      accentColor: '#ffd452',
    },
  };
}

export function createInitialQuests(): QuestStep[] {
  return [
    {
      id: 'q1_gather_qi',
      order: 1,
      title: '吐纳聚灵 · 采药青竹林',
      description: '在黄枫谷主峰或青竹灵林吐纳修炼，并采摘 3 株天地灵草积蓄修为。',
      objectiveText: '采摘灵草',
      currentCount: 0,
      targetCount: 3,
      completed: false,
      active: true,
      rewardText: '修为 +120 · 灵石 +30',
    },
    {
      id: 'q2_foundation_tribulation',
      order: 2,
      title: '掌天催熟 · 渡劫筑基',
      description: '以掌天瓶绿液(G)催熟灵草或凝练修为，突破瓶颈渡劫踏入筑基期！',
      objectiveText: '境界达到筑基初期',
      currentCount: 0,
      targetCount: 1,
      completed: false,
      active: false,
      rewardText: '灵石 +80 · 掌天瓶满充能',
    },
    {
      id: 'q3_purge_blood_beasts',
      order: 3,
      title: '试炼禁地 · 斩妖除魔',
      description: '前往血色禁地祭坛外围，斩杀作乱的妖狼与血煞傀儡。',
      objectiveText: '击杀禁地妖兽',
      currentCount: 0,
      targetCount: 5,
      completed: false,
      active: false,
      rewardText: '修为 +260 · 灵石 +120',
    },
    {
      id: 'q4_slay_ink_dragon',
      order: 4,
      title: '决战祭坛 · 斩杀千年墨蛟王',
      description: '踏入血色禁地祭坛核心，以青元剑诀与辟邪神雷诛灭千年墨蛟王！',
      objectiveText: '击败千年墨蛟王',
      currentCount: 0,
      targetCount: 1,
      completed: false,
      active: false,
      rewardText: '结丹机缘 · 天南扬名',
    },
  ];
}

export class GameState {
  public readonly bus: EventBus;
  public player: PlayerState;
  public skills: Record<SkillId, SkillState>;
  public quests: QuestStep[];
  private elapsedGameSeconds = 0;
  private bottleRegenAccumulator = 0;

  constructor(bus: EventBus) {
    this.bus = bus;
    this.skills = createInitialSkills();
    this.quests = createInitialQuests();
    this.player = this.createInitialPlayerState();
  }

  private createInitialPlayerState(): PlayerState {
    const realm = REALMS[0];
    return {
      name: '韩立',
      realmIndex: realm.index,
      realmName: realm.name,
      hp: realm.maxHp,
      maxHp: realm.maxHp,
      mp: realm.maxMp,
      maxMp: realm.maxMp,
      qi: 0,
      maxQi: realm.qiRequired,
      attack: realm.attack,
      defense: realm.defense,
      speed: realm.speed,
      shield: 0,
      maxShield: Math.round(realm.maxHp * 0.6),
      flyingSwordCap: realm.flyingSwordCap,
      greenBottleCharge: 100,
      spiritStones: 20,
      herbs: {
        nichang: 0,
        tianling: 0,
        lingzhi: 0,
      },
      totalHerbsCollected: 0,
      isFlying: false,
      isMeditating: false,
      isTribulating: false,
      isDead: false,
      kills: 0,
      bossDefeated: false,
      currentZoneId: 'huangfeng_peak',
      currentZoneName: '黄枫谷主峰玉台',
      currentQiDensity: 1.5,
      nearestInteractable: null,
      rendererBackend: 'WebGL 2',
      fps: 60,
      qualityPreset: 'high',
      bloomEnabled: true,
      muted: false,
      gameStarted: false,
    };
  }

  public getCurrentRealm(): RealmDefinition {
    return REALMS[Math.min(this.player.realmIndex, REALMS.length - 1)];
  }

  public getNextRealm(): RealmDefinition | null {
    const nextIdx = this.player.realmIndex + 1;
    return nextIdx < REALMS.length ? REALMS[nextIdx] : null;
  }

  public getTotalHerbStock(): number {
    return (
      this.player.herbs.nichang +
      this.player.herbs.tianling +
      this.player.herbs.lingzhi
    );
  }

  public getActiveQuest(): QuestStep | null {
    return this.quests.find((q) => q.active && !q.completed) ?? null;
  }

  public getSkill(skillId: SkillId): SkillState {
    return this.skills[skillId];
  }

  public getSkillList(): SkillState[] {
    return [
      this.skills.sword_slash,
      this.skills.dash,
      this.skills.flying_swords,
      this.skills.gold_seal,
      this.skills.sword_shield,
      this.skills.spirit_thunder,
      this.skills.sword_array,
    ];
  }

  public setRendererBackend(backend: RendererBackend): void {
    this.player.rendererBackend = backend;
    this.bus.emit('state:changed', { reason: 'renderer_backend' });
  }

  public setFps(fps: number): void {
    this.player.fps = Math.round(fps);
  }

  public setQualityPreset(preset: QualityPreset): void {
    this.player.qualityPreset = preset;
    this.bus.emit('state:changed', { reason: 'quality' });
  }

  public setBloomEnabled(enabled: boolean): void {
    this.player.bloomEnabled = enabled;
    this.bus.emit('state:changed', { reason: 'bloom' });
  }

  public setMuted(muted: boolean): void {
    this.player.muted = muted;
    this.bus.emit('state:changed', { reason: 'mute' });
  }

  public setGameStarted(started: boolean): void {
    this.player.gameStarted = started;
    this.bus.emit('state:changed', { reason: 'game_started' });
  }

  public setCurrentZone(zone: WorldZone): void {
    if (this.player.currentZoneId === zone.id) return;
    this.player.currentZoneId = zone.id;
    this.player.currentZoneName = zone.name;
    this.player.currentQiDensity = zone.qiDensity;
    this.bus.emit('zone:changed', { zone });
    this.bus.emit('state:changed', { reason: 'zone' });
  }

  public setNearestInteractable(interactable: InteractableInfo | null): void {
    this.player.nearestInteractable = interactable;
  }

  /**
   * 每帧推进冷却、自然回灵、掌天瓶充能、打坐吐纳与护盾衰减
   */
  public tick(dt: number): void {
    if (!this.player.gameStarted || this.player.isDead) return;
    this.elapsedGameSeconds += dt;

    // 技能冷却递减
    for (const skill of Object.values(this.skills)) {
      if (skill.remainingCooldown > 0) {
        skill.remainingCooldown = Math.max(0, skill.remainingCooldown - dt);
      }
    }

    // 掌天瓶吸收日月精华缓慢充能（约 25 秒回满）
    if (this.player.greenBottleCharge < 100) {
      this.bottleRegenAccumulator += dt * 4.0;
      if (this.bottleRegenAccumulator >= 0.5) {
        this.player.greenBottleCharge = Math.min(
          100,
          this.player.greenBottleCharge + this.bottleRegenAccumulator
        );
        this.bottleRegenAccumulator = 0;
      }
    }

    // 御剑飞行消耗微量法力
    if (this.player.isFlying) {
      this.player.mp = Math.max(0, this.player.mp - dt * 4.5);
      if (this.player.mp <= 0.1) {
        this.player.isFlying = false;
        this.bus.emit('cultivation:flight_toggle', { active: false });
        this.bus.emit('ui:toast', {
          message: '法力耗尽，御剑遁光散去，已落回地面。',
          tone: 'warning',
        });
      }
    }

    // 自然回灵 & 打坐聚灵
    const density = this.player.currentQiDensity;
    if (this.player.isMeditating) {
      this.heal(dt * this.player.maxHp * 0.085);
      this.restoreMp(dt * this.player.maxMp * 0.14 * density);
      const qiGain = dt * 22 * density;
      this.addQi(qiGain, '打坐吐纳', true);
    } else if (!this.player.isFlying) {
      this.restoreMp(dt * (6 + this.player.realmIndex * 2.2) * density);
      this.heal(dt * (2.5 + this.player.realmIndex * 1.1));
    }

    // 护盾缓慢衰减（非战斗时略微消散）
    if (this.player.shield > 0) {
      this.player.shield = Math.max(0, this.player.shield - dt * 2.5);
    }
  }

  public canCastSkill(skillId: SkillId): { ok: boolean; reason?: string } {
    if (!this.player.gameStarted) return { ok: false, reason: '尚未踏入仙途' };
    if (this.player.isDead) return { ok: false, reason: '道躯重伤，无法施法' };
    const skill = this.skills[skillId];
    if (!skill) return { ok: false, reason: '未知功法' };
    if (this.player.realmIndex < skill.minRealmIndex) {
      const req = REALMS[skill.minRealmIndex]?.name ?? '更高境界';
      return { ok: false, reason: `需达【${req}】方可施展${skill.name}` };
    }
    if (skill.remainingCooldown > 0.02) {
      return {
        ok: false,
        reason: `${skill.name}调息中（${skill.remainingCooldown.toFixed(1)}秒）`,
      };
    }
    if (this.player.mp < skill.mpCost) {
      return { ok: false, reason: `法力不足，无法施展${skill.name}` };
    }
    return { ok: true };
  }

  public consumeSkill(skillId: SkillId): boolean {
    const check = this.canCastSkill(skillId);
    if (!check.ok) {
      if (check.reason && skillId !== 'sword_slash') {
        this.bus.emit('ui:toast', { message: check.reason, tone: 'warning', durationMs: 1800 });
      }
      return false;
    }
    const skill = this.skills[skillId];
    this.player.mp = Math.max(0, this.player.mp - skill.mpCost);
    skill.remainingCooldown = skill.cooldown;
    if (this.player.isMeditating) {
      this.player.isMeditating = false;
      this.bus.emit('cultivation:meditate_toggle', { active: false });
    }
    this.bus.emit('combat:skill_cast', { skillId });
    return true;
  }

  public applyDamageToPlayer(rawDamage: number): {
    hpLost: number;
    shieldAbsorbed: number;
    died: boolean;
  } {
    if (this.player.isDead) {
      return { hpLost: 0, shieldAbsorbed: 0, died: true };
    }
    const mitigated = Math.max(4, Math.round(rawDamage - this.player.defense * 0.45));
    let remaining = mitigated;
    let shieldAbsorbed = 0;

    if (this.player.shield > 0) {
      shieldAbsorbed = Math.min(this.player.shield, remaining);
      this.player.shield -= shieldAbsorbed;
      remaining -= shieldAbsorbed;
    }

    const hpLost = Math.round(remaining);
    this.player.hp = Math.max(0, this.player.hp - hpLost);

    if (this.player.isMeditating && hpLost > 0) {
      this.player.isMeditating = false;
      this.bus.emit('cultivation:meditate_toggle', { active: false });
    }

    this.bus.emit('combat:player_hit', { damage: hpLost, absorbedByShield: shieldAbsorbed });
    this.bus.emit('audio:play', { sound: 'player_hurt' });

    if (this.player.hp <= 0) {
      this.player.isDead = true;
      this.player.isFlying = false;
      this.player.isMeditating = false;
      this.bus.emit('game:player_dead');
      this.bus.emit('ui:toast', {
        message: '道躯重创！可点击「轮回重修」重返黄枫谷主峰。',
        tone: 'danger',
        durationMs: 5000,
      });
      return { hpLost, shieldAbsorbed, died: true };
    }

    this.bus.emit('state:changed', { reason: 'player_damage' });
    return { hpLost, shieldAbsorbed, died: false };
  }

  public heal(amount: number): void {
    if (this.player.isDead || amount <= 0) return;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + amount);
  }

  public restoreMp(amount: number): void {
    if (this.player.isDead || amount <= 0) return;
    this.player.mp = Math.min(this.player.maxMp, this.player.mp + amount);
  }

  public addShield(amount: number): void {
    if (this.player.isDead || amount <= 0) return;
    this.player.shield = Math.min(this.player.maxShield, this.player.shield + amount);
    this.bus.emit('state:changed', { reason: 'shield' });
  }

  public addQi(amount: number, source: string, silent = false): void {
    if (this.player.isDead || amount <= 0) return;
    const prevFull = this.player.qi >= this.player.maxQi;
    this.player.qi = Math.min(this.player.maxQi * 1.25, this.player.qi + amount);
    if (!silent) {
      this.bus.emit('cultivation:qi_gained', { amount: Math.round(amount), source });
    }
    const nowFull = this.player.qi >= this.player.maxQi;
    if (!prevFull && nowFull && this.getNextRealm()) {
      const next = this.getNextRealm()!;
      this.bus.emit('ui:toast', {
        message: `修为已臻瓶颈！按 [B] 键可冲击【${next.name}】${next.needsTribulation ? '（将引动天劫）' : ''}！`,
        tone: 'realm',
        durationMs: 4200,
      });
    }
  }

  public onHerbCollected(herb: SpiritHerb): void {
    this.player.herbs[herb.type] = (this.player.herbs[herb.type] ?? 0) + 1;
    this.player.totalHerbsCollected += 1;
    const qiGain = herb.isMatured ? Math.round(herb.qiValue * 2.2) : herb.qiValue;
    this.addQi(qiGain, `采摘${herb.name}`);
    this.restoreMp(35);
    this.bus.emit('cultivation:herb_collected', { herb });
    this.bus.emit('audio:play', { sound: 'herb_collect' });
    this.bus.emit('ui:toast', {
      message: `采得${herb.isMatured ? '千年催熟·' : ''}${herb.name}，修为 +${qiGain}！`,
      tone: 'success',
    });

    // 推进任务 1
    this.advanceQuest('q1_gather_qi', 1);
    this.bus.emit('state:changed', { reason: 'herb_collected' });
  }

  public canUseGreenBottle(): { ok: boolean; reason?: string } {
    if (this.player.isDead) return { ok: false, reason: '道躯重伤，无法催动掌天瓶' };
    if (this.player.greenBottleCharge < 50) {
      return {
        ok: false,
        reason: `掌天瓶绿液尚未凝成（当前 ${Math.floor(this.player.greenBottleCharge)}%，需 50%）`,
      };
    }
    return { ok: true };
  }

  public consumeGreenBottleCharge(cost = 50): boolean {
    if (this.player.greenBottleCharge < cost) return false;
    this.player.greenBottleCharge = Math.max(0, this.player.greenBottleCharge - cost);
    this.bus.emit('audio:play', { sound: 'green_bottle' });
    this.bus.emit('state:changed', { reason: 'green_bottle' });
    return true;
  }

  public canAttemptBreakthrough(): {
    ok: boolean;
    needsTribulation: boolean;
    targetRealm: RealmDefinition | null;
    reason?: string;
  } {
    const next = this.getNextRealm();
    if (!next) {
      return { ok: false, needsTribulation: false, targetRealm: null, reason: '已臻当前版本最高境界【结丹初期】！' };
    }
    if (this.player.isTribulating) {
      return { ok: false, needsTribulation: true, targetRealm: next, reason: '正在渡劫中，请专心御雷！' };
    }
    if (this.player.qi < this.player.maxQi) {
      const lack = Math.ceil(this.player.maxQi - this.player.qi);
      return {
        ok: false,
        needsTribulation: next.needsTribulation,
        targetRealm: next,
        reason: `修为尚差 ${lack} 点，可打坐(C)、采摘灵草或使用掌天瓶(G)积蓄灵力。`,
      };
    }
    const current = this.getCurrentRealm();
    const herbReq = current.breakthroughHerbCount;
    if (herbReq > 0 && this.getTotalHerbStock() < herbReq) {
      return {
        ok: false,
        needsTribulation: current.needsTribulation,
        targetRealm: next,
        reason: `突破【${next.name}】需消耗 ${herbReq} 株灵草护脉（当前 ${this.getTotalHerbStock()} 株）。`,
      };
    }
    return { ok: true, needsTribulation: current.needsTribulation, targetRealm: next };
  }

  private consumeHerbs(count: number): void {
    let left = count;
    const order: HerbType[] = ['nichang', 'tianling', 'lingzhi'];
    for (const type of order) {
      if (left <= 0) break;
      const take = Math.min(this.player.herbs[type], left);
      this.player.herbs[type] -= take;
      left -= take;
    }
  }

  public beginTribulation(): RealmDefinition | null {
    const check = this.canAttemptBreakthrough();
    if (!check.ok || !check.targetRealm) {
      if (check.reason) {
        this.bus.emit('ui:toast', { message: check.reason, tone: 'warning' });
      }
      return null;
    }
    this.player.isTribulating = true;
    this.player.isMeditating = false;
    this.bus.emit('cultivation:tribulation_start', { targetRealm: check.targetRealm });
    this.bus.emit('ui:toast', {
      message: `天劫将至！乌云压顶，稳守心神渡过【${check.targetRealm.name}】雷劫！`,
      tone: 'realm',
      durationMs: 4200,
    });
    this.bus.emit('state:changed', { reason: 'tribulation_start' });
    return check.targetRealm;
  }

  public completeBreakthrough(fromTribulation = false): RealmDefinition | null {
    const next = this.getNextRealm();
    if (!next) return null;

    const current = this.getCurrentRealm();
    if (!fromTribulation) {
      const check = this.canAttemptBreakthrough();
      if (!check.ok) {
        if (check.reason) {
          this.bus.emit('ui:toast', { message: check.reason, tone: 'warning' });
        }
        return null;
      }
    }

    if (current.breakthroughHerbCount > 0) {
      this.consumeHerbs(current.breakthroughHerbCount);
    }

    const overflowQi = Math.max(0, this.player.qi - this.player.maxQi);
    this.player.realmIndex = next.index;
    this.player.realmName = next.name;
    this.player.maxHp = next.maxHp;
    this.player.hp = next.maxHp;
    this.player.maxMp = next.maxMp;
    this.player.mp = next.maxMp;
    this.player.maxQi = next.qiRequired;
    this.player.qi = Math.min(overflowQi * 0.4, next.qiRequired * 0.5);
    this.player.attack = next.attack;
    this.player.defense = next.defense;
    this.player.speed = next.speed;
    this.player.maxShield = Math.round(next.maxHp * 0.6);
    this.player.shield = Math.min(this.player.maxShield, Math.round(next.maxHp * 0.25));
    this.player.flyingSwordCap = next.flyingSwordCap;
    this.player.isTribulating = false;

    this.bus.emit('audio:play', { sound: 'breakthrough' });
    this.bus.emit('cultivation:realm_up', { newRealm: next });
    if (fromTribulation) {
      this.bus.emit('cultivation:tribulation_complete', { newRealm: next, success: true });
    }
    this.bus.emit('ui:toast', {
      message: `大道可期！成功突破至【${next.name}】，青竹蜂云剑上限升至 ${next.flyingSwordCap} 柄！`,
      tone: 'realm',
      durationMs: 4500,
    });

    // 达到筑基初期（realmIndex >= 4）完成主线 2
    if (this.player.realmIndex >= 4) {
      this.completeQuestById('q2_foundation_tribulation');
    }

    this.bus.emit('state:changed', { reason: 'realm_up' });
    return next;
  }

  public onEnemyKilled(enemy: EnemyInfo): void {
    this.player.kills += 1;
    const qiReward = enemy.isBoss ? 420 : enemy.kind === 'blood_puppet' ? 75 : 48;
    const stoneReward = enemy.isBoss ? 300 : enemy.kind === 'blood_puppet' ? 28 : 15;

    this.player.spiritStones += stoneReward;
    this.addQi(qiReward, `斩杀${enemy.name}`);
    this.bus.emit('combat:enemy_killed', { enemy, qiReward, stoneReward });

    if (enemy.isBoss) {
      this.player.bossDefeated = true;
      this.completeQuestById('q4_slay_ink_dragon');
      this.bus.emit('ui:toast', {
        message: `千年墨蛟王伏诛！修为 +${qiReward}，灵石 +${stoneReward}！`,
        tone: 'realm',
        durationMs: 5500,
      });
      this.bus.emit('game:victory', {
        elapsedSeconds: Math.round(this.elapsedGameSeconds),
        kills: this.player.kills,
        realmName: this.player.realmName,
      });
    } else {
      this.advanceQuest('q3_purge_blood_beasts', 1);
    }

    this.bus.emit('state:changed', { reason: 'enemy_killed' });
  }

  private advanceQuest(questId: QuestId, delta: number): void {
    const quest = this.quests.find((q) => q.id === questId);
    if (!quest || quest.completed) return;
    quest.currentCount = Math.min(quest.targetCount, quest.currentCount + delta);
    if (quest.currentCount >= quest.targetCount) {
      this.finishQuest(quest);
    } else {
      this.bus.emit('quest:updated', { quests: this.quests, activeQuest: this.getActiveQuest() });
    }
  }

  private completeQuestById(questId: QuestId): void {
    const quest = this.quests.find((q) => q.id === questId);
    if (!quest || quest.completed) return;
    quest.currentCount = quest.targetCount;
    this.finishQuest(quest);
  }

  private finishQuest(quest: QuestStep): void {
    quest.completed = true;
    quest.active = false;

    // 发放任务奖励
    switch (quest.id) {
      case 'q1_gather_qi':
        this.player.spiritStones += 30;
        this.addQi(120, '主线任务奖励', true);
        break;
      case 'q2_foundation_tribulation':
        this.player.spiritStones += 80;
        this.player.greenBottleCharge = 100;
        break;
      case 'q3_purge_blood_beasts':
        this.player.spiritStones += 120;
        this.addQi(260, '主线任务奖励', true);
        break;
      case 'q4_slay_ink_dragon':
        this.player.spiritStones += 300;
        break;
    }

    // 激活下一条未完成主线
    const nextQuest = this.quests.find((q) => !q.completed);
    if (nextQuest) {
      nextQuest.active = true;
    }

    this.bus.emit('audio:play', { sound: 'quest_complete' });
    this.bus.emit('quest:completed', { quest });
    this.bus.emit('quest:updated', { quests: this.quests, activeQuest: this.getActiveQuest() });
    this.bus.emit('ui:toast', {
      message: `主线达成：【${quest.title}】(${quest.rewardText})`,
      tone: 'success',
      durationMs: 3600,
    });
  }

  public reset(): void {
    const backend = this.player.rendererBackend;
    const quality = this.player.qualityPreset;
    const bloom = this.player.bloomEnabled;
    const muted = this.player.muted;

    this.skills = createInitialSkills();
    this.quests = createInitialQuests();
    this.player = this.createInitialPlayerState();
    this.player.rendererBackend = backend;
    this.player.qualityPreset = quality;
    this.player.bloomEnabled = bloom;
    this.player.muted = muted;
    this.player.gameStarted = true;
    this.elapsedGameSeconds = 0;
    this.bottleRegenAccumulator = 0;

    this.bus.emit('quest:updated', { quests: this.quests, activeQuest: this.getActiveQuest() });
    this.bus.emit('state:changed', { reason: 'reset' });
  }
}
