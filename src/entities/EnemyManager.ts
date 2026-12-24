import * as THREE from 'three/webgpu';
import type { EventBus } from '../core/EventBus';
import type { GameState } from '../core/GameState';
import type {
  DamageNumberEvent,
  EnemyAIState,
  EnemyInfo,
  EnemyKind,
  IWorldManager,
  ZoneId,
} from '../types/game';
import type { VfxManager, VfxTargetInfo } from '../combat/VfxManager';
import {
  buildBloodPuppetModel,
  buildDemonWolfModel,
  buildInkFloodDragonModel,
  type MonsterModelRig,
} from './MonsterModels';

interface EnemySpawnSpec {
  id: string;
  kind: EnemyKind;
  name: string;
  title: string;
  realmLabel: string;
  zoneId: ZoneId;
  x: number;
  z: number;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  radius: number;
  height: number;
  aggroRange: number;
  attackRange: number;
  isBoss: boolean;
}

interface EnemyRuntime {
  spec: EnemySpawnSpec;
  group: THREE.Group;
  position: THREE.Vector3;
  spawnPos: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  hp: number;
  state: EnemyAIState;
  staggerTimer: number;
  attackCooldown: number;
  attackWindup: number;
  patrolAngle: number;
  patrolTimer: number;
  respawnTimer: number;
  hitFlashTimer: number;
  phase: 1 | 2;
  bossSkillIndex: number;
  // 精细雕塑模型与动画状态
  rig: MonsterModelRig;
  attackAnimTimer: number;
  attackSkillType: number;
  seedOffset: number;
  hpBarGroup: THREE.Group | null;
  hpBarFill: THREE.Mesh | null;
}

const ENEMY_SPECS: readonly EnemySpawnSpec[] = [
  // ---- 青竹灵林 (-45, 0, -20) 4 只血瞳妖狼 ----
  {
    id: 'wolf_bamboo_1',
    kind: 'demon_wolf',
    name: '血瞳妖狼',
    title: '青竹林妖兽',
    realmLabel: '炼气后期妖兽',
    zoneId: 'bamboo_forest',
    x: -36,
    z: -14,
    maxHp: 170,
    attack: 19,
    defense: 5,
    speed: 7.4,
    radius: 0.95,
    height: 1.35,
    aggroRange: 18,
    attackRange: 3.8,
    isBoss: false,
  },
  {
    id: 'wolf_bamboo_2',
    kind: 'demon_wolf',
    name: '血瞳妖狼',
    title: '青竹林妖兽',
    realmLabel: '炼气后期妖兽',
    zoneId: 'bamboo_forest',
    x: -50,
    z: -24,
    maxHp: 180,
    attack: 20,
    defense: 6,
    speed: 7.6,
    radius: 0.95,
    height: 1.35,
    aggroRange: 18,
    attackRange: 3.8,
    isBoss: false,
  },
  {
    id: 'wolf_bamboo_3',
    kind: 'demon_wolf',
    name: '幽影妖狼',
    title: '青竹林头狼',
    realmLabel: '炼气圆满妖兽',
    zoneId: 'bamboo_forest',
    x: -44,
    z: -33,
    maxHp: 215,
    attack: 23,
    defense: 7,
    speed: 7.9,
    radius: 1.05,
    height: 1.45,
    aggroRange: 19,
    attackRange: 4.0,
    isBoss: false,
  },
  {
    id: 'wolf_bamboo_4',
    kind: 'demon_wolf',
    name: '血瞳妖狼',
    title: '青竹林妖兽',
    realmLabel: '炼气后期妖兽',
    zoneId: 'bamboo_forest',
    x: -56,
    z: -12,
    maxHp: 175,
    attack: 19,
    defense: 5,
    speed: 7.4,
    radius: 0.95,
    height: 1.35,
    aggroRange: 18,
    attackRange: 3.8,
    isBoss: false,
  },

  // ---- 碧波灵潭 (48, 0, -15) 2 妖狼 + 2 血煞傀儡 ----
  {
    id: 'wolf_pond_1',
    kind: 'demon_wolf',
    name: '碧潭妖狼',
    title: '灵潭护药兽',
    realmLabel: '炼气圆满妖兽',
    zoneId: 'jade_pond',
    x: 40,
    z: -10,
    maxHp: 210,
    attack: 22,
    defense: 7,
    speed: 7.6,
    radius: 0.98,
    height: 1.4,
    aggroRange: 18,
    attackRange: 3.8,
    isBoss: false,
  },
  {
    id: 'wolf_pond_2',
    kind: 'demon_wolf',
    name: '碧潭妖狼',
    title: '灵潭护药兽',
    realmLabel: '炼气圆满妖兽',
    zoneId: 'jade_pond',
    x: 54,
    z: -24,
    maxHp: 220,
    attack: 24,
    defense: 8,
    speed: 7.7,
    radius: 0.98,
    height: 1.4,
    aggroRange: 18,
    attackRange: 3.8,
    isBoss: false,
  },
  {
    id: 'puppet_pond_1',
    kind: 'blood_puppet',
    name: '血煞傀儡',
    title: '禁地守卫',
    realmLabel: '筑基初期傀儡',
    zoneId: 'jade_pond',
    x: 49,
    z: -4,
    maxHp: 310,
    attack: 30,
    defense: 11,
    speed: 6.4,
    radius: 1.05,
    height: 2.2,
    aggroRange: 20,
    attackRange: 12.5,
    isBoss: false,
  },
  {
    id: 'puppet_pond_2',
    kind: 'blood_puppet',
    name: '血煞傀儡',
    title: '禁地守卫',
    realmLabel: '筑基初期傀儡',
    zoneId: 'jade_pond',
    x: 58,
    z: -16,
    maxHp: 320,
    attack: 31,
    defense: 12,
    speed: 6.5,
    radius: 1.05,
    height: 2.2,
    aggroRange: 20,
    attackRange: 12.5,
    isBoss: false,
  },

  // ---- 血色禁地祭坛 (0, 0, -85) 外围 4 只血煞傀儡 ----
  {
    id: 'puppet_altar_1',
    kind: 'blood_puppet',
    name: '血煞傀儡',
    title: '祭坛卫士',
    realmLabel: '筑基中期傀儡',
    zoneId: 'blood_altar',
    x: -18,
    z: -66,
    maxHp: 340,
    attack: 33,
    defense: 13,
    speed: 6.7,
    radius: 1.05,
    height: 2.25,
    aggroRange: 21,
    attackRange: 13.0,
    isBoss: false,
  },
  {
    id: 'puppet_altar_2',
    kind: 'blood_puppet',
    name: '血煞傀儡',
    title: '祭坛卫士',
    realmLabel: '筑基中期傀儡',
    zoneId: 'blood_altar',
    x: 18,
    z: -66,
    maxHp: 340,
    attack: 33,
    defense: 13,
    speed: 6.7,
    radius: 1.05,
    height: 2.25,
    aggroRange: 21,
    attackRange: 13.0,
    isBoss: false,
  },
  {
    id: 'puppet_altar_3',
    kind: 'blood_puppet',
    name: '赤甲血傀',
    title: '祭坛精锐',
    realmLabel: '筑基后期傀儡',
    zoneId: 'blood_altar',
    x: -22,
    z: -95,
    maxHp: 375,
    attack: 36,
    defense: 14,
    speed: 6.9,
    radius: 1.1,
    height: 2.3,
    aggroRange: 22,
    attackRange: 13.5,
    isBoss: false,
  },
  {
    id: 'puppet_altar_4',
    kind: 'blood_puppet',
    name: '赤甲血傀',
    title: '祭坛精锐',
    realmLabel: '筑基后期傀儡',
    zoneId: 'blood_altar',
    x: 22,
    z: -95,
    maxHp: 375,
    attack: 36,
    defense: 14,
    speed: 6.9,
    radius: 1.1,
    height: 2.3,
    aggroRange: 22,
    attackRange: 13.5,
    isBoss: false,
  },

  // ---- 血色禁地祭坛中心终极 BOSS：千年墨蛟王 ----
  {
    id: 'boss_ink_flood_dragon',
    kind: 'ink_flood_dragon',
    name: '千年墨蛟王',
    title: '血色禁地主宰 · 结丹期大妖',
    realmLabel: '结丹初期妖王',
    zoneId: 'blood_altar',
    x: 0,
    z: -85,
    maxHp: 1850,
    attack: 52,
    defense: 18,
    speed: 7.8,
    radius: 2.85,
    height: 4.5,
    aggroRange: 34,
    attackRange: 16.0,
    isBoss: true,
  },
];

/**
 * 妖兽 AI 与千年墨蛟王 BOSS 管理器
 */
export class EnemyManager {
  private readonly bus: EventBus;
  private readonly state: GameState;
  private readonly scene: THREE.Scene;
  private readonly world: IWorldManager;
  private readonly vfx: VfxManager;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly root = new THREE.Group();

  private readonly enemies: EnemyRuntime[] = [];
  private bossBarVisible = false;
  private lastPlayerPos = new THREE.Vector3();
  private readonly tmpLocalDir = new THREE.Vector3();
  private readonly tmpMouthPos = new THREE.Vector3();

  constructor(
    bus: EventBus,
    state: GameState,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    world: IWorldManager,
    vfx: VfxManager
  ) {
    this.bus = bus;
    this.state = state;
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.vfx = vfx;
    this.root.name = 'EnemiesRoot';
    this.scene.add(this.root);

    this.spawnAll();
  }

  private spawnAll(): void {
    for (const spec of ENEMY_SPECS) {
      const runtime = this.createEnemyRuntime(spec);
      this.enemies.push(runtime);
      this.root.add(runtime.group);
    }
  }

  private createEnemyRuntime(spec: EnemySpawnSpec): EnemyRuntime {
    const h = this.world.getTerrainHeight(spec.x, spec.z);
    const spawnPos = new THREE.Vector3(spec.x, h, spec.z);

    let rig: MonsterModelRig;
    if (spec.kind === 'demon_wolf') {
      rig = buildDemonWolfModel();
    } else if (spec.kind === 'blood_puppet') {
      rig = buildBloodPuppetModel();
    } else {
      rig = buildInkFloodDragonModel();
    }

    rig.group.position.copy(spawnPos);

    // 非 BOSS 怪附带轻量头顶血条
    let hpBarGroup: THREE.Group | null = null;
    let hpBarFill: THREE.Mesh | null = null;
    if (!spec.isBoss) {
      hpBarGroup = new THREE.Group();
      hpBarGroup.position.y = spec.height + 0.65;
      const bgMat = new THREE.MeshBasicNodeMaterial({
        color: '#121820',
        transparent: true,
        opacity: 0.72,
      });
      const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.16), bgMat);
      const fillMat = new THREE.MeshBasicNodeMaterial({ color: '#e84855' });
      hpBarFill = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.1), fillMat);
      hpBarFill.position.z = 0.01;
      hpBarGroup.add(bg, hpBarFill);
      hpBarGroup.visible = false;
      rig.group.add(hpBarGroup);
    }

    return {
      spec,
      group: rig.group,
      position: spawnPos.clone(),
      spawnPos,
      velocity: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      hp: spec.maxHp,
      state: 'patrol',
      staggerTimer: 0,
      attackCooldown: 1.0 + Math.random() * 1.0,
      attackWindup: 0,
      patrolAngle: Math.random() * Math.PI * 2,
      patrolTimer: 2 + Math.random() * 3,
      respawnTimer: 0,
      hitFlashTimer: 0,
      phase: 1,
      bossSkillIndex: 0,
      rig,
      attackAnimTimer: 0,
      attackSkillType: 0,
      seedOffset: Math.random() * Math.PI * 2,
      hpBarGroup,
      hpBarFill,
    };
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    playerInSafeZone: boolean,
    onDamagePlayer: (damage: number, sourcePos: THREE.Vector3) => void
  ): void {
    this.lastPlayerPos.copy(playerPos);
    const boss = this.enemies.find((e) => e.spec.isBoss);

    for (const enemy of this.enemies) {
      // 受击闪光与攻击动作计时衰减
      if (enemy.hitFlashTimer > 0) {
        enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
      }
      if (enemy.attackAnimTimer > 0) {
        enemy.attackAnimTimer = Math.max(0, enemy.attackAnimTimer - dt);
      }

      // 死亡与普通妖兽定时复活
      if (enemy.state === 'dead') {
        if (!enemy.spec.isBoss) {
          enemy.respawnTimer -= dt;
          if (enemy.respawnTimer <= 0) {
            this.respawnEnemy(enemy);
          }
        }
        continue;
      }

      // 更新非 BOSS 头顶血条朝向与显隐
      if (enemy.hpBarGroup && enemy.hpBarFill) {
        const showBar = enemy.hp < enemy.spec.maxHp || enemy.state === 'chase' || enemy.state === 'attack';
        enemy.hpBarGroup.visible = showBar;
        if (showBar) {
          enemy.hpBarGroup.lookAt(this.camera.position);
          const ratio = Math.max(0.001, enemy.hp / enemy.spec.maxHp);
          enemy.hpBarFill.scale.x = ratio;
          enemy.hpBarFill.position.x = -(1 - ratio) * 0.71;
        }
      }

      // 击退物理衰减
      if (enemy.velocity.lengthSq() > 0.01) {
        enemy.position.addScaledVector(enemy.velocity, dt);
        enemy.velocity.multiplyScalar(Math.max(0, 1 - dt * 6.5));
      }

      // 受击硬直
      if (enemy.staggerTimer > 0) {
        enemy.staggerTimer -= dt;
        this.clampEnemyToGround(enemy);
        this.animateEnemy(enemy, dt, elapsed, 0);
        continue;
      }

      enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);

      const toPlayer = playerPos.clone().sub(enemy.position);
      const flatDist = Math.hypot(toPlayer.x, toPlayer.z);
      const distToSpawn = Math.hypot(
        enemy.position.x - enemy.spawnPos.x,
        enemy.position.z - enemy.spawnPos.z
      );

      // 安全区 / 玩家死亡 / 超出领地则脱离仇恨回归巡逻
      const canAggro =
        this.state.player.gameStarted &&
        !playerDead &&
        !playerInSafeZone &&
        flatDist <= enemy.spec.aggroRange &&
        distToSpawn < (enemy.spec.isBoss ? 44 : 36);

      if (enemy.spec.isBoss) {
        this.updateBossAI(enemy, dt, elapsed, playerPos, flatDist, canAggro, onDamagePlayer);
      } else if (enemy.spec.kind === 'demon_wolf') {
        this.updateWolfAI(enemy, dt, elapsed, playerPos, flatDist, canAggro, onDamagePlayer);
      } else {
        this.updatePuppetAI(enemy, dt, elapsed, playerPos, flatDist, canAggro, onDamagePlayer);
      }

      this.clampEnemyToGround(enemy);
      enemy.group.position.copy(enemy.position);
      enemy.group.rotation.y = enemy.yaw;
    }

    // 实时广播千年墨蛟王 BOSS 血条状态
    if (boss) {
      const distBoss = Math.hypot(
        playerPos.x - boss.spec.x,
        playerPos.z - boss.spec.z
      );
      const shouldShow =
        this.state.player.gameStarted &&
        boss.state !== 'dead' &&
        (distBoss < 46 || boss.hp < boss.spec.maxHp);

      if (shouldShow) {
        this.bossBarVisible = true;
        this.bus.emit('combat:boss_status', {
          active: true,
          id: boss.spec.id,
          name: boss.spec.name,
          title: boss.phase === 2 ? '狂暴妖王 · 结丹期大妖' : boss.spec.title,
          hp: Math.ceil(boss.hp),
          maxHp: boss.spec.maxHp,
          phase: boss.phase,
        });
      } else if (this.bossBarVisible) {
        this.bossBarVisible = false;
        this.bus.emit('combat:boss_status', {
          active: false,
          id: boss.spec.id,
          name: boss.spec.name,
          title: boss.spec.title,
          hp: Math.max(0, Math.ceil(boss.hp)),
          maxHp: boss.spec.maxHp,
          phase: boss.phase,
        });
      }
    }
  }

  private updateWolfAI(
    enemy: EnemyRuntime,
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    flatDist: number,
    canAggro: boolean,
    onDamagePlayer: (damage: number, sourcePos: THREE.Vector3) => void
  ): void {
    let moveFactor = 0;

    if (enemy.attackWindup > 0) {
      enemy.attackWindup -= dt;
      this.animateEnemy(enemy, dt, elapsed, 0.25);
      return;
    }

    if (canAggro) {
      const desiredYaw = Math.atan2(-(playerPos.x - enemy.position.x), -(playerPos.z - enemy.position.z));
      enemy.yaw = this.lerpAngle(enemy.yaw, desiredYaw, dt * 8);

      if (flatDist > enemy.spec.attackRange) {
        enemy.state = 'chase';
        const forward = new THREE.Vector3(-Math.sin(enemy.yaw), 0, -Math.cos(enemy.yaw));
        enemy.position.addScaledVector(forward, enemy.spec.speed * dt);
        moveFactor = 1.0;
      } else if (enemy.attackCooldown <= 0) {
        // 蓄力扑击 + 地面红圈预警
        enemy.state = 'attack';
        enemy.attackWindup = 0.72;
        enemy.attackCooldown = 2.4;
        const lungeTarget = playerPos.clone();
        const atkDmg = enemy.spec.attack;
        this.vfx.spawnGroundTelegraph(lungeTarget, 2.5, 0.72, '#ff3b5c', (center, radius) => {
          if (enemy.state === 'dead') return;
          // 妖狼扑到预警圈内
          enemy.position.x = THREE.MathUtils.lerp(enemy.position.x, center.x, 0.7);
          enemy.position.z = THREE.MathUtils.lerp(enemy.position.z, center.z, 0.7);
          this.vfx.spawnShockwaveRing(center.clone().add(new THREE.Vector3(0, 0.15, 0)), 2.8, '#ff4d6d', 0.35);
          if (this.lastPlayerPos.distanceTo(center) <= radius + 0.6) {
            onDamagePlayer(atkDmg, center);
          }
        });
      }
    } else {
      enemy.state = 'patrol';
      moveFactor = this.runPatrol(enemy, dt, 6.5, 0.45);
    }

    this.animateEnemy(enemy, dt, elapsed, moveFactor);
  }

  private updatePuppetAI(
    enemy: EnemyRuntime,
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    flatDist: number,
    canAggro: boolean,
    onDamagePlayer: (damage: number, sourcePos: THREE.Vector3) => void
  ): void {
    let moveFactor = 0;

    if (canAggro) {
      const desiredYaw = Math.atan2(-(playerPos.x - enemy.position.x), -(playerPos.z - enemy.position.z));
      enemy.yaw = this.lerpAngle(enemy.yaw, desiredYaw, dt * 6);

      if (flatDist > 7.5) {
        enemy.state = 'chase';
        const forward = new THREE.Vector3(-Math.sin(enemy.yaw), 0, -Math.cos(enemy.yaw));
        enemy.position.addScaledVector(forward, enemy.spec.speed * dt);
        moveFactor = 0.85;
      }

      if (flatDist <= enemy.spec.attackRange && enemy.attackCooldown <= 0) {
        enemy.state = 'attack';
        if (flatDist < 4.5) {
          // 近身血刃冲锋劈斩
          enemy.attackCooldown = 2.1;
          enemy.attackAnimTimer = 0.72;
          enemy.attackSkillType = 0;
          const strikePos = playerPos.clone();
          const dmg = enemy.spec.attack;
          this.vfx.spawnGroundTelegraph(strikePos, 2.8, 0.65, '#ff2a55', (center, radius) => {
            if (enemy.state === 'dead') return;
            this.vfx.spawnShockwaveRing(center.clone().add(new THREE.Vector3(0, 0.18, 0)), 3.2, '#ff2a55', 0.38);
            if (this.lastPlayerPos.distanceTo(center) <= radius + 0.6) {
              onDamagePlayer(dmg, center);
            }
          });
        } else {
          // 发射暗红煞气弹
          enemy.attackCooldown = 2.6;
          enemy.attackAnimTimer = 0.65;
          enemy.attackSkillType = 1;
          const origin = enemy.position.clone().add(new THREE.Vector3(0, 1.65, 0));
          const aim = playerPos.clone().add(new THREE.Vector3(0, 1.0, 0));
          this.vfx.spawnEnemyProjectile(origin, aim, 17, '#ff2a55', enemy.spec.attack * 0.85, (dmg, pos) => {
            onDamagePlayer(dmg, pos);
          });
        }
      }
    } else {
      enemy.state = 'patrol';
      moveFactor = this.runPatrol(enemy, dt, 7.5, 0.4);
    }

    this.animateEnemy(enemy, dt, elapsed, moveFactor);
  }

  private updateBossAI(
    boss: EnemyRuntime,
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    flatDist: number,
    canAggro: boolean,
    onDamagePlayer: (damage: number, sourcePos: THREE.Vector3) => void
  ): void {
    // 检查二阶段狂暴（血量 < 50%）
    if (boss.phase === 1 && boss.hp < boss.spec.maxHp * 0.5) {
      boss.phase = 2;
      boss.attackAnimTimer = 1.45;
      boss.attackSkillType = 2;
      this.bus.emit('audio:play', { sound: 'boss_roar' });
      this.bus.emit('ui:toast', {
        message: '千年墨蛟王妖血沸腾，步入二阶段狂暴态！小心毒雷与妖潮！',
        tone: 'danger',
        durationMs: 4200,
      });
      this.vfx.spawnShockwaveRing(
        boss.position.clone().add(new THREE.Vector3(0, 0.5, 0)),
        15,
        '#d948ff',
        0.9
      );
    }

    const phaseMult = boss.phase === 2 ? 1.35 : 1.0;

    if (canAggro) {
      const desiredYaw = Math.atan2(-(playerPos.x - boss.position.x), -(playerPos.z - boss.position.z));
      boss.yaw = this.lerpAngle(boss.yaw, desiredYaw, dt * 4.2);

      // 盘旋逼近玩家，保持祭坛战斗压迫感
      if (flatDist > 8.5) {
        boss.state = 'chase';
        const forward = new THREE.Vector3(-Math.sin(boss.yaw), 0, -Math.cos(boss.yaw));
        boss.position.addScaledVector(forward, boss.spec.speed * phaseMult * dt);
      }

      if (boss.attackCooldown <= 0) {
        boss.state = 'attack';
        boss.bossSkillIndex = (boss.bossSkillIndex + 1) % (boss.phase === 2 ? 3 : 2);
        boss.attackCooldown = (boss.phase === 2 ? 2.6 : 3.5);
        boss.attackSkillType = boss.bossSkillIndex;
        boss.attackAnimTimer = boss.bossSkillIndex === 2 ? 1.35 : 1.05;

        if (boss.bossSkillIndex === 0) {
          // 招式一：毒雷煞环（在玩家周边连续降下 3 个地面预警红圈毒雷）
          const strikes = boss.phase === 2 ? 4 : 3;
          for (let s = 0; s < strikes; s++) {
            const angle = (s / strikes) * Math.PI * 2 + Math.random() * 0.6;
            const offsetR = s === 0 ? 0.5 : 3.8 + Math.random() * 2.5;
            const target = new THREE.Vector3(
              playerPos.x + Math.cos(angle) * offsetR,
              playerPos.y,
              playerPos.z + Math.sin(angle) * offsetR
            );
            const dmg = Math.round(boss.spec.attack * (boss.phase === 2 ? 1.15 : 0.95));
            this.vfx.spawnGroundTelegraph(
              target,
              3.4,
              boss.phase === 2 ? 0.88 : 1.08,
              boss.phase === 2 ? '#d44dff' : '#ff3d68',
              (center, radius) => {
                if (boss.state === 'dead') return;
                this.vfx.spawnSpiritThunder([center], false);
                if (this.lastPlayerPos.distanceTo(center) <= radius + 0.65) {
                  onDamagePlayer(dmg, center);
                }
              }
            );
          }
        } else if (boss.bossSkillIndex === 1) {
          // 招式二：墨蛟俯冲撕咬 + 煞气弹扇射
          const lungeCenter = playerPos.clone();
          const dmg = Math.round(boss.spec.attack * 1.15);
          this.vfx.spawnGroundTelegraph(lungeCenter, 4.8, 0.95, '#ff2c55', (center, radius) => {
            if (boss.state === 'dead') return;
            boss.position.x = THREE.MathUtils.lerp(boss.position.x, center.x, 0.45);
            boss.position.z = THREE.MathUtils.lerp(boss.position.z, center.z, 0.45);
            this.vfx.spawnShockwaveRing(center.clone().add(new THREE.Vector3(0, 0.25, 0)), 6.0, '#ff3d6e', 0.55);
            if (this.lastPlayerPos.distanceTo(center) <= radius + 0.7) {
              onDamagePlayer(dmg, center);
            }
          });
          // 同时从真实龙口位置喷吐两道妖煞弹
          const mouthPos = boss.rig.getMouthWorldPosition
            ? boss.rig.getMouthWorldPosition(this.tmpMouthPos).clone()
            : boss.position.clone().add(new THREE.Vector3(0, 3.6, 0));
          for (const spread of [-0.24, 0.24]) {
            const aim = playerPos.clone().add(new THREE.Vector3(Math.sin(boss.yaw + spread) * 3, 1.0, Math.cos(boss.yaw + spread) * 3));
            this.vfx.spawnEnemyProjectile(
              mouthPos,
              aim,
              18,
              boss.phase === 2 ? '#d44dff' : '#28f0b8',
              boss.spec.attack * 0.72,
              (d, p) => onDamagePlayer(d, p)
            );
          }
        } else {
          // 招式三（二阶段专属）：墨蛟震怒·九霄毒潮大范围冲击波
          this.bus.emit('audio:play', { sound: 'boss_roar' });
          const centerSnapshot = boss.position.clone();
          const dmg = Math.round(boss.spec.attack * 1.32);
          this.vfx.spawnGroundTelegraph(centerSnapshot, 11.5, 1.25, '#c83dff', (center, radius) => {
            if (boss.state === 'dead') return;
            this.vfx.spawnShockwaveRing(center.clone().add(new THREE.Vector3(0, 0.35, 0)), 13.0, '#d85eff', 0.75);
            if (this.lastPlayerPos.distanceTo(center) <= radius) {
              onDamagePlayer(dmg, center);
            }
          });
        }
      }
    } else {
      // 在祭坛中心缓慢盘踞巡游
      boss.state = 'patrol';
      boss.patrolAngle += dt * 0.45;
      const targetX = boss.spawnPos.x + Math.cos(boss.patrolAngle) * 7.5;
      const targetZ = boss.spawnPos.z + Math.sin(boss.patrolAngle) * 7.5;
      const dx = targetX - boss.position.x;
      const dz = targetZ - boss.position.z;
      boss.yaw = this.lerpAngle(boss.yaw, Math.atan2(-dx, -dz), dt * 3);
      boss.position.x += dx * dt * 0.9;
      boss.position.z += dz * dt * 0.9;
    }

    this.animateEnemy(boss, dt, elapsed, canAggro ? 1.2 * phaseMult : 0.65);
  }

  private runPatrol(enemy: EnemyRuntime, dt: number, radius: number, speedMult: number): number {
    enemy.patrolTimer -= dt;
    if (enemy.patrolTimer <= 0) {
      enemy.patrolTimer = 2.6 + Math.random() * 2.5;
      enemy.patrolAngle = Math.random() * Math.PI * 2;
    }
    const tx = enemy.spawnPos.x + Math.cos(enemy.patrolAngle) * radius;
    const tz = enemy.spawnPos.z + Math.sin(enemy.patrolAngle) * radius;
    const dx = tx - enemy.position.x;
    const dz = tz - enemy.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.8) {
      enemy.yaw = this.lerpAngle(enemy.yaw, Math.atan2(-dx, -dz), dt * 4.5);
      enemy.position.x += (dx / dist) * enemy.spec.speed * speedMult * dt;
      enemy.position.z += (dz / dist) * enemy.spec.speed * speedMult * dt;
      return speedMult;
    }
    return 0;
  }

  private animateEnemy(enemy: EnemyRuntime, dt: number, elapsed: number, moveFactor: number): void {
    let targetLocalDir: THREE.Vector3 | undefined;
    if (enemy.spec.isBoss) {
      // 计算玩家在 BOSS 自身局部坐标系中的方向，用于龙头凝视追踪
      const dx = this.lastPlayerPos.x - enemy.position.x;
      const dy = this.lastPlayerPos.y + 1.2 - (enemy.position.y + 4.0);
      const dz = this.lastPlayerPos.z - enemy.position.z;
      const cosY = Math.cos(-enemy.yaw);
      const sinY = Math.sin(-enemy.yaw);
      this.tmpLocalDir.set(dx * cosY + dz * sinY, dy, -dx * sinY + dz * cosY);
      if (this.tmpLocalDir.lengthSq() > 0.001) {
        this.tmpLocalDir.normalize();
        targetLocalDir = this.tmpLocalDir;
      }
    }

    enemy.rig.updateAnimation({
      dt,
      elapsed,
      moveFactor,
      state: enemy.state,
      phase: enemy.phase,
      attackWindup: enemy.attackWindup,
      attackAnimTimer: enemy.attackAnimTimer,
      attackSkillType: enemy.attackSkillType,
      hitFlash: Math.min(1, enemy.hitFlashTimer / 0.16),
      seedOffset: enemy.seedOffset,
      targetLocalDir,
    });
  }

  /**
   * 对指定妖兽施加伤害、击退、飘字与击杀结算
   */
  public damageEnemy(
    id: string,
    rawAmount: number,
    kind: DamageNumberEvent['kind'],
    knockbackDir?: THREE.Vector3,
    knockbackForce = 0
  ): boolean {
    const enemy = this.enemies.find((e) => e.spec.id === id);
    if (!enemy || enemy.state === 'dead') return false;

    const dmg = Math.max(6, Math.round(rawAmount - enemy.spec.defense * 0.35));
    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hitFlashTimer = 0.16;

    if (!enemy.spec.isBoss) {
      enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.16);
      if (knockbackDir && knockbackForce > 0) {
        enemy.velocity.addScaledVector(knockbackDir, knockbackForce);
      }
    } else if (knockbackDir && knockbackForce > 0) {
      enemy.velocity.addScaledVector(knockbackDir, knockbackForce * 0.18);
    }

    this.bus.emit('audio:play', { sound: 'hit' });
    this.bus.emit('combat:damage_number', {
      amount: dmg,
      worldPos: {
        x: enemy.position.x + (Math.random() - 0.5) * 0.7,
        y: enemy.position.y + enemy.spec.height + 0.35,
        z: enemy.position.z + (Math.random() - 0.5) * 0.7,
      },
      kind,
      label: kind === 'thunder' ? '神雷' : kind === 'crit' ? '暴击' : undefined,
    });

    if (enemy.hp <= 0) {
      enemy.state = 'dead';
      enemy.group.visible = false;
      enemy.respawnTimer = enemy.spec.isBoss ? 999999 : 26;
      this.vfx.spawnDeathBurst(enemy.position, enemy.spec.isBoss);
      this.state.onEnemyKilled(this.toEnemyInfo(enemy));
    }

    return true;
  }

  private respawnEnemy(enemy: EnemyRuntime): void {
    const h = this.world.getTerrainHeight(enemy.spec.x, enemy.spec.z);
    enemy.position.set(enemy.spec.x, h, enemy.spec.z);
    enemy.velocity.set(0, 0, 0);
    enemy.hp = enemy.spec.maxHp;
    enemy.state = 'patrol';
    enemy.staggerTimer = 0;
    enemy.attackWindup = 0;
    enemy.attackAnimTimer = 0;
    enemy.attackSkillType = 0;
    enemy.attackCooldown = 1.2;
    enemy.hitFlashTimer = 0;
    enemy.phase = 1;
    enemy.group.visible = true;
    enemy.group.position.copy(enemy.position);
  }

  private clampEnemyToGround(enemy: EnemyRuntime): void {
    const h = this.world.getTerrainHeight(enemy.position.x, enemy.position.z);
    enemy.position.y = h;
  }

  private lerpAngle(current: number, target: number, t: number): number {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * Math.min(1, t);
  }

  private toEnemyInfo(enemy: EnemyRuntime): EnemyInfo {
    const dist = Math.hypot(
      enemy.position.x - this.lastPlayerPos.x,
      enemy.position.z - this.lastPlayerPos.z
    );
    return {
      id: enemy.spec.id,
      kind: enemy.spec.kind,
      name: enemy.spec.name,
      title: enemy.spec.title,
      realmLabel: enemy.spec.realmLabel,
      isBoss: enemy.spec.isBoss,
      position: {
        x: Number(enemy.position.x.toFixed(2)),
        y: Number(enemy.position.y.toFixed(2)),
        z: Number(enemy.position.z.toFixed(2)),
      },
      hp: Math.ceil(enemy.hp),
      maxHp: enemy.spec.maxHp,
      attack: enemy.spec.attack,
      defense: enemy.spec.defense,
      state: enemy.state,
      zoneId: enemy.spec.zoneId,
      distanceToPlayer: Number(dist.toFixed(2)),
    };
  }

  public getEnemies(): EnemyInfo[] {
    return this.enemies.map((e) => this.toEnemyInfo(e));
  }

  public getAliveTargets(): VfxTargetInfo[] {
    const out: VfxTargetInfo[] = [];
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      out.push({
        id: e.spec.id,
        position: e.position.clone(),
        radius: e.spec.radius,
        height: e.spec.height,
        isBoss: e.spec.isBoss,
      });
    }
    return out;
  }

  public reset(): void {
    this.bossBarVisible = false;
    for (const enemy of this.enemies) {
      this.respawnEnemy(enemy);
    }
    const boss = this.enemies.find((e) => e.spec.isBoss);
    if (boss) {
      this.bus.emit('combat:boss_status', {
        active: false,
        id: boss.spec.id,
        name: boss.spec.name,
        title: boss.spec.title,
        hp: boss.spec.maxHp,
        maxHp: boss.spec.maxHp,
        phase: 1,
      });
    }
  }

  public dispose(): void {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (!disposedGeos.has(obj.geometry)) {
          obj.geometry.dispose();
          disposedGeos.add(obj.geometry);
        }
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => {
            if (!disposedMats.has(m)) {
              m.dispose();
              disposedMats.add(m);
            }
          });
        } else if (!disposedMats.has(obj.material)) {
          obj.material.dispose();
          disposedMats.add(obj.material);
        }
      }
    });
    this.scene.remove(this.root);
    this.enemies.length = 0;
  }
}
