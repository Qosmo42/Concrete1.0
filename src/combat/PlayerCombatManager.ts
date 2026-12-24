import * as THREE from 'three/webgpu';
import type { EventBus } from '../core/EventBus';
import type { GameState } from '../core/GameState';
import { EnemyManager } from '../entities/EnemyManager';
import { HanLiModel } from '../entities/HanLiModel';
import type {
  EnemyInfo,
  IPlayerCombatManager,
  IWorldManager,
  SkillId,
} from '../types/game';
import { VfxManager } from './VfxManager';

const WORLD_BOUND = 128;
const GRAVITY = 28;
const JUMP_SPEED = 11.8;
const TRIBULATION_DURATION = 3.2;
const TRIBULATION_STRIKE_TIMES = [0.42, 1.18, 1.94, 2.68] as const;

/**
 * 韩立角色控制、第三人称/御剑相机、7 大法宝神通、掌天瓶、渡劫天雷与妖兽战斗总控
 */
export class PlayerCombatManager implements IPlayerCombatManager {
  private readonly bus: EventBus;
  private readonly state: GameState;

  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private world: IWorldManager | null = null;
  private canvas: HTMLCanvasElement | null = null;

  private hanLi: HanLiModel | null = null;
  private vfx: VfxManager | null = null;
  private enemyManager: EnemyManager | null = null;

  // 角色位置与物理状态（初始站在黄枫谷主峰 (0, h, 8) 面向北方 -Z）
  private readonly position = new THREE.Vector3(0, 0, 8);
  private verticalVelocity = 0;
  private isGrounded = true;
  private playerYaw = 0;
  private turnTilt = 0;

  // 相机轨道参数
  private cameraYaw = 0;
  private cameraPitch = 0.28;
  private cameraDistance = 10.5;
  private readonly cameraLookTarget = new THREE.Vector3(0, 2, 8);
  private readonly cameraCurrentPos = new THREE.Vector3(0, 6, 18);
  private cameraShakeIntensity = 0;
  private cameraShakeDuration = 0;
  private cameraShakeTimer = 0;

  // 战斗连招、闪避、无敌与反伤计时器
  private attackCombo = 0;
  private attackComboResetTimer = 0;
  private attackAnimTimer = 0;
  private swordsLaunchedTimer = 0;

  private dashTimer = 0;
  private dashAfterimageTimer = 0;
  private readonly dashDirection = new THREE.Vector3(0, 0, -1);
  private invulnerableTimer = 0;
  private shieldThornsTimer = 0;
  private meditateTickTimer = 0;
  private steleReadOnce = false;

  // 渡劫演出状态
  private tribulationActive = false;
  private tribulationElapsed = 0;
  private tribulationStrikesFired = [false, false, false, false];

  // 输入状态
  private readonly keys = new Set<string>();
  private isDraggingCamera = false;
  private dragButton = -1;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerDownTime = 0;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private shiftDownTime = 0;
  private leftMouseHeld = false;

  // 事件取消订阅句柄
  private readonly unsubscribers: Array<() => void> = [];

  constructor(bus: EventBus, state: GameState) {
    this.bus = bus;
    this.state = state;
  }

  public init(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    world: IWorldManager,
    canvas: HTMLCanvasElement
  ): void {
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.canvas = canvas;

    // 1. 初始化韩立 3D 模型并贴地放置于 (0, h, 8)
    this.hanLi = new HanLiModel();
    const spawnY = world.getTerrainHeight(0, 8);
    this.position.set(0, spawnY, 8);
    this.playerYaw = 0;
    this.cameraYaw = 0;
    this.cameraPitch = 0.28;
    this.hanLi.root.position.copy(this.position);
    this.scene.add(this.hanLi.root);

    // 2. 初始化 VFX 与妖兽管理器
    this.vfx = new VfxManager(
      scene,
      (x, z) => this.world?.getTerrainHeight(x, z) ?? 0,
      () => this.enemyManager?.getAliveTargets() ?? [],
      () => this.position
    );

    this.enemyManager = new EnemyManager(
      this.bus,
      this.state,
      scene,
      camera,
      world,
      this.vfx
    );

    // 3. 初始化相机默认位置
    this.cameraLookTarget.set(this.position.x, this.position.y + 1.6, this.position.z);
    this.cameraCurrentPos.set(0, spawnY + 6.0, 20.5);
    camera.position.copy(this.cameraCurrentPos);
    camera.lookAt(this.cameraLookTarget);

    // 4. 绑定系统内部状态联动（注意：ui:trigger_* 与 game:restart 已在 main.ts 中统一路由，避免重复绑定）
    this.unsubscribers.push(
      this.bus.on('cultivation:flight_toggle', ({ active }) => {
        if (!active) {
          this.verticalVelocity = 0;
        }
      }),
      this.bus.on('game:start', () => {
        // 开始游戏时把相机顺滑对齐到韩立背后，俯瞰北方玉台与仙山
        this.cameraYaw = this.playerYaw;
        this.cameraPitch = 0.28;
      })
    );

    this.bindInputListeners();
  }

  public update(dt: number, elapsed: number): void {
    if (!this.world || !this.camera || !this.hanLi || !this.vfx || !this.enemyManager) return;

    // 更新战斗计时器
    if (this.attackAnimTimer > 0) this.attackAnimTimer = Math.max(0, this.attackAnimTimer - dt);
    if (this.attackComboResetTimer > 0) {
      this.attackComboResetTimer = Math.max(0, this.attackComboResetTimer - dt);
      if (this.attackComboResetTimer === 0) this.attackCombo = 0;
    }
    if (this.swordsLaunchedTimer > 0) {
      this.swordsLaunchedTimer = Math.max(0, this.swordsLaunchedTimer - dt);
    }
    if (this.invulnerableTimer > 0) {
      this.invulnerableTimer = Math.max(0, this.invulnerableTimer - dt);
    }

    // 1. 更新渡劫天雷演出
    if (this.tribulationActive) {
      this.updateTribulationSequence(dt);
    }

    // 2. 更新角色移动 / 飞行 / 打坐 / 连击
    let moveSpeedRatio = 0;
    if (this.state.player.gameStarted && !this.state.player.isDead) {
      moveSpeedRatio = this.updatePlayerMovement(dt);

      // 按住鼠标左键自动连挥青竹剑气
      if (this.leftMouseHeld && this.state.skills.sword_slash.remainingCooldown <= 0) {
        this.triggerSkill('sword_slash');
      }

      // 打坐吐纳期间周期性播放清越古筝与修为飘字
      if (this.state.player.isMeditating) {
        this.meditateTickTimer += dt;
        if (this.meditateTickTimer >= 1.85) {
          this.meditateTickTimer = 0;
          this.bus.emit('audio:play', { sound: 'meditate_tick' });
          this.bus.emit('combat:damage_number', {
            amount: Math.round(22 * 1.85 * this.state.player.currentQiDensity),
            worldPos: {
              x: this.position.x,
              y: this.position.y + 2.1,
              z: this.position.z,
            },
            kind: 'qi',
            label: '聚灵',
          });
        }
      } else {
        this.meditateTickTimer = 0;
      }

      // 青元剑盾持续近身剑气反伤
      if (this.state.player.shield > 1) {
        this.shieldThornsTimer += dt;
        if (this.shieldThornsTimer >= 0.65) {
          this.shieldThornsTimer = 0;
          this.applyShieldThorns();
        }
      }
    } else {
      // 未进入游戏时保持稳稳贴地
      this.position.y = this.world.getTerrainHeight(this.position.x, this.position.z);
    }

    // 3. 同步韩立 3D 模型位置与姿态动画
    this.hanLi.root.position.copy(this.position);
    this.hanLi.root.rotation.y = this.playerYaw;
    this.hanLi.updateAnimation(dt, elapsed, {
      speedRatio: moveSpeedRatio,
      isFlying: this.state.player.isFlying,
      isMeditating: this.state.player.isMeditating,
      isTribulating: this.state.player.isTribulating,
      isDead: this.state.player.isDead,
      isDashing: this.dashTimer > 0,
      attackTimer: this.attackAnimTimer,
      attackCombo: Math.max(1, this.attackCombo),
      shieldRatio:
        this.state.player.maxShield > 0
          ? this.state.player.shield / this.state.player.maxShield
          : 0,
      flyingSwordCap: this.state.player.flyingSwordCap,
      greenBottleCharge: this.state.player.greenBottleCharge,
      swordsLaunchedTimer: this.swordsLaunchedTimer,
      tiltX: this.turnTilt,
    });

    // 4. 更新妖兽 AI 与千年墨蛟王 BOSS
    const inSafeZone = this.state.player.currentZoneId === 'huangfeng_peak';
    this.enemyManager.update(
      dt,
      elapsed,
      this.position,
      this.state.player.isDead,
      inSafeZone,
      (dmg, sourcePos) => this.handlePlayerDamaged(dmg, sourcePos)
    );

    // 5. 更新所有法宝 VFX 与投射物
    this.vfx.update(dt, elapsed);

    // 6. 更新相机（标题页优雅环绕 / 实战丝滑第三人称跟随）
    this.updateCamera(dt, elapsed);
  }

  private updatePlayerMovement(dt: number): number {
    if (!this.world) return 0;

    // 键盘备选旋转相机（Q/E 与方向键，附近无交互物时按住 E 顺滑右旋视角）
    const yawSpeed = 1.95;
    if (this.keys.has('KeyQ') || this.keys.has('ArrowLeft')) {
      this.cameraYaw += yawSpeed * dt;
    }
    if (
      this.keys.has('ArrowRight') ||
      (this.keys.has('KeyE') && !this.state.player.nearestInteractable)
    ) {
      this.cameraYaw -= yawSpeed * dt;
    }

    // 收集 WASD 平面输入
    let moveForward = 0;
    let moveRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
    if (this.keys.has('KeyD')) moveRight += 1;
    if (this.keys.has('KeyA')) moveRight -= 1;

    const hasMoveInput = moveForward !== 0 || moveRight !== 0;

    // 移动时自动退出打坐吐纳
    if (hasMoveInput && this.state.player.isMeditating) {
      this.state.player.isMeditating = false;
      this.bus.emit('cultivation:meditate_toggle', { active: false });
    }

    // 计算基于相机朝向的水平方向向量（yaw=0 时 forward 为 (0, 0, -1)）
    const camForward = new THREE.Vector3(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
    const camRight = new THREE.Vector3(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));
    const moveDir = new THREE.Vector3()
      .addScaledVector(camForward, moveForward)
      .addScaledVector(camRight, moveRight);

    if (moveDir.lengthSq() > 0.0001) {
      moveDir.normalize();
    }

    // 神风闪避期间高速突进 + 留青色残影
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      this.dashAfterimageTimer -= dt;
      if (this.dashAfterimageTimer <= 0) {
        this.dashAfterimageTimer = 0.07;
        this.vfx?.spawnDashAfterimage(this.position, this.playerYaw);
      }
      this.position.addScaledVector(this.dashDirection, 27 * dt);
      this.clampHorizontalBounds();
      if (!this.state.player.isFlying) {
        this.position.y = this.world.getTerrainHeight(this.position.x, this.position.z);
      }
      return 1.5;
    }

    const baseSpeed = this.state.player.speed;
    const isSprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    if (this.state.player.isFlying) {
      // ---- 御剑飞行模式 ----
      const flySpeed = baseSpeed * (isSprinting ? 2.45 : 1.78);
      if (hasMoveInput) {
        this.position.addScaledVector(moveDir, flySpeed * dt);
        const targetYaw = Math.atan2(-moveDir.x, -moveDir.z);
        const angleDelta = this.shortestAngleDiff(this.playerYaw, targetYaw);
        this.turnTilt = THREE.MathUtils.lerp(
          this.turnTilt,
          THREE.MathUtils.clamp(angleDelta * 1.4, -1, 1),
          dt * 8
        );
        this.playerYaw = this.lerpAngle(this.playerYaw, targetYaw, dt * 9);
      } else {
        this.turnTilt = THREE.MathUtils.lerp(this.turnTilt, 0, dt * 8);
      }

      // Space 爬升，Control / X 下降
      let climb = 0;
      if (this.keys.has('Space')) climb += 1;
      if (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyX')) {
        climb -= 1;
      }
      this.position.y += climb * 12.5 * dt;

      this.clampHorizontalBounds();
      const groundY = this.world.getTerrainHeight(this.position.x, this.position.z);
      const minFlyY = groundY + 1.65;
      const maxFlyY = groundY + 42.0;
      this.position.y = THREE.MathUtils.clamp(this.position.y, minFlyY, maxFlyY);
      this.isGrounded = false;
      this.verticalVelocity = 0;
      return hasMoveInput ? (isSprinting ? 1.45 : 1.0) : 0.25;
    }

    // ---- 地面行走 / 疾跑 / 跳跃模式 ----
    this.turnTilt = THREE.MathUtils.lerp(this.turnTilt, 0, dt * 8);
    const groundSpeed = baseSpeed * (isSprinting ? 1.45 : 1.0);
    if (hasMoveInput) {
      this.position.addScaledVector(moveDir, groundSpeed * dt);
      const targetYaw = Math.atan2(-moveDir.x, -moveDir.z);
      this.playerYaw = this.lerpAngle(this.playerYaw, targetYaw, dt * 12);
    }

    this.clampHorizontalBounds();
    const terrainY = this.world.getTerrainHeight(this.position.x, this.position.z);

    if (!this.isGrounded || this.position.y > terrainY + 0.05) {
      this.verticalVelocity -= GRAVITY * dt;
      this.position.y += this.verticalVelocity * dt;
      if (this.position.y <= terrainY) {
        this.position.y = terrainY;
        this.verticalVelocity = 0;
        this.isGrounded = true;
      }
    } else {
      this.position.y = terrainY;
      this.verticalVelocity = 0;
      this.isGrounded = true;
    }

    return hasMoveInput ? (isSprinting ? 1.35 : 0.92) : 0;
  }

  private updateCamera(dt: number, elapsed: number): void {
    if (!this.camera || !this.world) return;

    if (!this.state.player.gameStarted) {
      // 未进入游戏：围绕黄枫谷主峰玉台与韩立优雅缓慢环绕俯瞰，展示仙山云海
      const orbitAngle = elapsed * 0.14 + 0.35;
      const radius = 15.5;
      const centerX = 0;
      const centerZ = 3.5;
      const centerY = this.world.getTerrainHeight(centerX, centerZ) + 2.2;

      const camX = centerX + Math.sin(orbitAngle) * radius;
      const camZ = centerZ + Math.cos(orbitAngle) * radius;
      const camGround = this.world.getTerrainHeight(camX, camZ);
      const camY = Math.max(camGround + 3.2, centerY + 4.8 + Math.sin(elapsed * 0.35) * 0.65);

      this.cameraCurrentPos.lerp(new THREE.Vector3(camX, camY, camZ), Math.min(1, dt * 3.5));
      this.cameraLookTarget.lerp(new THREE.Vector3(0, centerY - 0.3, 4.0), Math.min(1, dt * 4.0));
      this.camera.position.copy(this.cameraCurrentPos);
      this.camera.lookAt(this.cameraLookTarget);
      return;
    }

    // 进入游戏：第三人称弹簧阻尼跟随
    const targetLook = new THREE.Vector3(
      this.position.x,
      this.position.y + (this.state.player.isFlying ? 1.85 : 1.55),
      this.position.z
    );
    this.cameraLookTarget.lerp(targetLook, Math.min(1, dt * 14));

    const dist = this.state.player.isFlying ? this.cameraDistance + 2.4 : this.cameraDistance;
    const horizDist = Math.cos(this.cameraPitch) * dist;
    const vertOffset = Math.sin(this.cameraPitch) * dist;

    // 相机位于 cameraYaw 的反方向（后上方）
    const desiredX = targetLook.x + Math.sin(this.cameraYaw) * horizDist;
    const desiredZ = targetLook.z + Math.cos(this.cameraYaw) * horizDist;
    const terrainAtCam = this.world.getTerrainHeight(desiredX, desiredZ);
    const desiredY = Math.max(terrainAtCam + 1.15, targetLook.y + vertOffset);

    this.cameraCurrentPos.lerp(new THREE.Vector3(desiredX, desiredY, desiredZ), Math.min(1, dt * 11));

    // 叠加镜头震动
    const finalCamPos = this.cameraCurrentPos.clone();
    if (this.cameraShakeTimer > 0) {
      this.cameraShakeTimer = Math.max(0, this.cameraShakeTimer - dt);
      const decay = this.cameraShakeDuration > 0 ? this.cameraShakeTimer / this.cameraShakeDuration : 0;
      const mag = this.cameraShakeIntensity * decay;
      finalCamPos.x += (Math.random() - 0.5) * mag;
      finalCamPos.y += (Math.random() - 0.5) * mag;
      finalCamPos.z += (Math.random() - 0.5) * mag;
    }

    this.camera.position.copy(finalCamPos);
    this.camera.lookAt(this.cameraLookTarget);
  }

  private addCameraShake(intensity: number, duration: number): void {
    this.cameraShakeIntensity = Math.max(this.cameraShakeIntensity, intensity);
    this.cameraShakeDuration = Math.max(this.cameraShakeDuration, duration);
    this.cameraShakeTimer = Math.max(this.cameraShakeTimer, duration);
  }

  /**
   * 释放 7 大法宝神通技能
   */
  public triggerSkill(skillId: SkillId): boolean {
    if (!this.vfx || !this.enemyManager) return false;
    if (!this.state.consumeSkill(skillId)) return false;

    const atk = this.state.player.attack;

    switch (skillId) {
      case 'sword_slash': {
        this.faceNearestEnemyOrCamera(18);
        this.attackCombo = (this.attackCombo % 3) + 1;
        this.attackComboResetTimer = 1.45;
        this.attackAnimTimer = 0.34;
        this.bus.emit('audio:play', { sound: 'sword_slash' });

        this.vfx.spawnSwordSlash(
          this.position,
          this.playerYaw,
          this.attackCombo,
          Math.round(atk * 1.1),
          (targetId, dmg, isCrit, dir) => {
            this.enemyManager?.damageEnemy(targetId, dmg, isCrit ? 'crit' : 'normal', dir, isCrit ? 6.5 : 3.2);
          }
        );
        return true;
      }

      case 'dash': {
        this.bus.emit('audio:play', { sound: 'dash' });
        const forward = new THREE.Vector3(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
        const right = new THREE.Vector3(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));
        const dir = new THREE.Vector3();
        if (this.keys.has('KeyW')) dir.add(forward);
        if (this.keys.has('KeyS')) dir.sub(forward);
        if (this.keys.has('KeyD')) dir.add(right);
        if (this.keys.has('KeyA')) dir.sub(right);
        if (dir.lengthSq() < 0.01) {
          dir.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
        } else {
          dir.normalize();
          this.playerYaw = Math.atan2(-dir.x, -dir.z);
        }

        this.dashDirection.copy(dir);
        this.dashTimer = 0.32;
        this.dashAfterimageTimer = 0;
        this.invulnerableTimer = 0.5;
        this.vfx.spawnDashAfterimage(this.position, this.playerYaw);
        return true;
      }

      case 'flying_swords': {
        this.faceNearestEnemyOrCamera(28);
        this.swordsLaunchedTimer = 1.15;
        this.attackAnimTimer = 0.28;
        this.bus.emit('audio:play', { sound: 'flying_sword' });

        const count = Math.min(12, Math.max(3, this.state.player.flyingSwordCap));
        const perSwordDmg = Math.round(atk * 0.68);
        this.vfx.spawnFlyingSwords(this.position, this.playerYaw, count, perSwordDmg, (targetId, dmg, dir) => {
          this.enemyManager?.damageEnemy(targetId, dmg, 'normal', dir, 2.5);
        });
        return true;
      }

      case 'gold_seal': {
        this.faceNearestEnemyOrCamera(26);
        this.bus.emit('audio:play', { sound: 'gold_seal' });
        const targetPos = this.findAimedWorldPoint(11.5, 24);
        const dmg = Math.round(atk * 2.45);

        this.vfx.spawnGoldSeal(targetPos, dmg, (impactPos, radius, amount) => {
          this.addCameraShake(0.62, 0.34);
          const targets = this.enemyManager?.getAliveTargets() ?? [];
          for (const t of targets) {
            const d = Math.hypot(t.position.x - impactPos.x, t.position.z - impactPos.z);
            if (d <= radius + t.radius) {
              const push = t.position.clone().sub(impactPos);
              push.y = 0;
              if (push.lengthSq() < 0.01) push.set(0, 0, -1);
              push.normalize();
              this.enemyManager?.damageEnemy(t.id, amount, 'crit', push, 11.5);
            }
          }
        });
        return true;
      }

      case 'sword_shield': {
        this.bus.emit('audio:play', { sound: 'shield' });
        const shieldGain = Math.round(this.state.player.maxShield * 0.85);
        this.state.addShield(shieldGain);
        this.vfx.spawnSwordShieldBurst(this.position);
        this.bus.emit('combat:damage_number', {
          amount: shieldGain,
          worldPos: { x: this.position.x, y: this.position.y + 2.0, z: this.position.z },
          kind: 'shield',
          label: '剑盾',
        });
        return true;
      }

      case 'spirit_thunder': {
        this.faceNearestEnemyOrCamera(28);
        this.bus.emit('audio:play', { sound: 'thunder' });
        this.addCameraShake(0.75, 0.42);

        const nearby = this.getSortedTargetsWithin(28).slice(0, 5);
        const strikePoints: THREE.Vector3[] = [];
        const thunderDmg = Math.round(atk * 2.85);

        if (nearby.length > 0) {
          for (const t of nearby) {
            strikePoints.push(t.position.clone());
            const bonus = t.isBoss ? 1.25 : 1.1; // 辟邪神雷对妖魔有克制加成
            this.enemyManager.damageEnemy(
              t.id,
              Math.round(thunderDmg * bonus),
              'thunder',
              undefined,
              4.0
            );
          }
        } else {
          const fallback = this.findAimedWorldPoint(10, 0);
          strikePoints.push(fallback);
          strikePoints.push(fallback.clone().add(new THREE.Vector3(2.4, 0, -1.5)));
          strikePoints.push(fallback.clone().add(new THREE.Vector3(-2.4, 0, 1.5)));
        }

        this.vfx.spawnSpiritThunder(strikePoints, false);
        return true;
      }

      case 'sword_array': {
        this.faceNearestEnemyOrCamera(26);
        this.bus.emit('audio:play', { sound: 'sword_array' });
        this.addCameraShake(0.55, 0.45);

        const center = this.findAimedWorldPoint(9.5, 24);
        const tickDmg = Math.round(atk * 1.18);
        this.vfx.spawnSwordArray(center, tickDmg, (arrCenter, radius, amount) => {
          const targets = this.enemyManager?.getAliveTargets() ?? [];
          let hitAny = false;
          for (const t of targets) {
            const d = Math.hypot(t.position.x - arrCenter.x, t.position.z - arrCenter.z);
            if (d <= radius + t.radius) {
              hitAny = true;
              const isCrit = Math.random() < 0.35;
              this.enemyManager?.damageEnemy(
                t.id,
                isCrit ? Math.round(amount * 1.35) : amount,
                isCrit ? 'crit' : 'normal'
              );
            }
          }
          if (hitAny) {
            this.addCameraShake(0.24, 0.16);
          }
        });
        return true;
      }
    }
  }

  private applyShieldThorns(): void {
    if (!this.enemyManager || !this.vfx) return;
    const targets = this.enemyManager.getAliveTargets();
    const dmg = Math.round(this.state.player.attack * 0.48);
    for (const t of targets) {
      const dist = Math.hypot(t.position.x - this.position.x, t.position.z - this.position.z);
      if (dist <= 4.6 + t.radius) {
        const push = t.position.clone().sub(this.position).normalize();
        this.enemyManager.damageEnemy(t.id, dmg, 'normal', push, 2.5);
        this.vfx.spawnHitSparks(
          t.position.clone().add(new THREE.Vector3(0, 1.0, 0)),
          '#5ef7e4',
          5
        );
      }
    }
  }

  private handlePlayerDamaged(rawDamage: number, _sourcePos: THREE.Vector3): void {
    if (this.state.player.isDead) return;
    if (this.invulnerableTimer > 0) {
      this.bus.emit('combat:damage_number', {
        amount: 0,
        worldPos: { x: this.position.x, y: this.position.y + 2.0, z: this.position.z },
        kind: 'shield',
        label: '神风闪避',
      });
      return;
    }

    const res = this.state.applyDamageToPlayer(rawDamage);
    this.addCameraShake(0.38, 0.22);

    if (res.hpLost > 0) {
      this.bus.emit('combat:damage_number', {
        amount: res.hpLost,
        worldPos: { x: this.position.x, y: this.position.y + 1.9, z: this.position.z },
        kind: 'player_hurt',
      });
    } else if (res.shieldAbsorbed > 0) {
      this.bus.emit('combat:damage_number', {
        amount: Math.round(res.shieldAbsorbed),
        worldPos: { x: this.position.x, y: this.position.y + 1.9, z: this.position.z },
        kind: 'shield',
        label: '护盾抵消',
      });
    }
  }

  public toggleFlight(): boolean {
    if (!this.state.player.gameStarted || this.state.player.isDead) return false;
    if (this.state.player.isTribulating) {
      this.bus.emit('ui:toast', { message: '渡劫期间请稳守心神，不可御剑遁走！', tone: 'warning' });
      return false;
    }

    if (!this.state.player.isFlying) {
      if (this.state.player.mp < 10) {
        this.bus.emit('ui:toast', { message: '法力不足（需至少 10 点），难以御剑腾空！', tone: 'warning' });
        return false;
      }
      if (this.state.player.isMeditating) {
        this.state.player.isMeditating = false;
        this.bus.emit('cultivation:meditate_toggle', { active: false });
      }
      this.state.player.isFlying = true;
      const groundY = this.world?.getTerrainHeight(this.position.x, this.position.z) ?? 0;
      this.position.y = Math.max(this.position.y, groundY + 3.6);
      this.isGrounded = false;
      this.bus.emit('audio:play', { sound: 'flying_sword' });
      this.vfx?.spawnShockwaveRing(
        new THREE.Vector3(this.position.x, groundY + 0.16, this.position.z),
        3.8,
        '#4cf8c2',
        0.5
      );
      this.bus.emit('ui:toast', {
        message: '踏剑御风！[Space] 爬升，[Ctrl/X] 下降，[Shift] 加速遁光。',
        tone: 'info',
        durationMs: 2600,
      });
    } else {
      this.state.player.isFlying = false;
      this.verticalVelocity = 0;
    }

    this.bus.emit('cultivation:flight_toggle', { active: this.state.player.isFlying });
    this.bus.emit('state:changed', { reason: 'flight_toggle' });
    return this.state.player.isFlying;
  }

  public toggleMeditation(): boolean {
    if (!this.state.player.gameStarted || this.state.player.isDead) return false;
    if (this.state.player.isTribulating) return false;

    if (!this.state.player.isMeditating) {
      if (this.state.player.isFlying) {
        this.state.player.isFlying = false;
        this.bus.emit('cultivation:flight_toggle', { active: false });
      }
      const groundY = this.world?.getTerrainHeight(this.position.x, this.position.z) ?? 0;
      this.position.y = groundY;
      this.isGrounded = true;
      this.verticalVelocity = 0;
      this.state.player.isMeditating = true;
      this.bus.emit('audio:play', { sound: 'meditate_tick' });
    } else {
      this.state.player.isMeditating = false;
    }

    this.bus.emit('cultivation:meditate_toggle', { active: this.state.player.isMeditating });
    this.bus.emit('state:changed', { reason: 'meditate_toggle' });
    return this.state.player.isMeditating;
  }

  /**
   * 渡劫突破系统（支持小境界瞬破 & 大境界 3.2 秒九霄天雷渡劫演出）
   */
  public attemptBreakthrough(): boolean {
    if (!this.state.player.gameStarted || this.state.player.isDead) return false;
    const check = this.state.canAttemptBreakthrough();
    if (!check.ok) {
      if (check.reason) {
        this.bus.emit('ui:toast', { message: check.reason, tone: 'warning' });
      }
      return false;
    }

    if (check.needsTribulation) {
      const target = this.state.beginTribulation();
      if (!target) return false;

      if (this.state.player.isFlying) {
        this.state.player.isFlying = false;
        this.bus.emit('cultivation:flight_toggle', { active: false });
      }
      const groundY = this.world?.getTerrainHeight(this.position.x, this.position.z) ?? 0;
      this.position.y = groundY;

      this.tribulationActive = true;
      this.tribulationElapsed = 0;
      this.tribulationStrikesFired = [false, false, false, false];
      this.invulnerableTimer = TRIBULATION_DURATION + 0.8;
      this.world?.setTribulationIntensity(1);
      this.bus.emit('audio:play', { sound: 'thunder' });
      return true;
    }

    // 小境界直接突破 + 灵光冲击波
    const newRealm = this.state.completeBreakthrough(false);
    if (newRealm) {
      this.vfx?.spawnBreakthroughWave(this.position, newRealm.auraColor);
      this.addCameraShake(0.45, 0.35);
      return true;
    }
    return false;
  }

  private updateTribulationSequence(dt: number): void {
    this.tribulationElapsed += dt;

    // 驱动世界暗紫雷劫天象强度
    if (this.tribulationElapsed < TRIBULATION_DURATION - 0.45) {
      this.world?.setTribulationIntensity(1.0);
    } else {
      const fade = Math.max(0, (TRIBULATION_DURATION - this.tribulationElapsed) / 0.45);
      this.world?.setTribulationIntensity(fade);
    }

    // 连续劈下 4 道九霄紫金天雷
    for (let i = 0; i < TRIBULATION_STRIKE_TIMES.length; i++) {
      if (!this.tribulationStrikesFired[i] && this.tribulationElapsed >= TRIBULATION_STRIKE_TIMES[i]) {
        this.tribulationStrikesFired[i] = true;
        const strikePos = this.position
          .clone()
          .add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 1.2));
        this.vfx?.spawnSpiritThunder([strikePos], true);
        this.bus.emit('audio:play', { sound: 'thunder' });
        this.addCameraShake(0.85, 0.38);
        this.bus.emit('combat:damage_number', {
          amount: 180 + i * 65,
          worldPos: { x: this.position.x, y: this.position.y + 2.3, z: this.position.z },
          kind: 'thunder',
          label: `第${i + 1}重天雷·抗劫`,
        });
      }
    }

    if (this.tribulationElapsed >= TRIBULATION_DURATION) {
      this.tribulationActive = false;
      this.world?.setTribulationIntensity(0);
      const newRealm = this.state.completeBreakthrough(true);
      if (newRealm) {
        this.vfx?.spawnBreakthroughWave(this.position, newRealm.auraColor);
        this.addCameraShake(0.7, 0.48);
      }
    }
  }

  /**
   * 掌天瓶催熟附近灵草（无草则原地凝炼千年灵液化为修为）
   */
  public useGreenBottle(): boolean {
    if (!this.state.player.gameStarted || this.state.player.isDead) return false;
    const check = this.state.canUseGreenBottle();
    if (!check.ok) {
      if (check.reason) {
        this.bus.emit('ui:toast', { message: check.reason, tone: 'warning' });
      }
      return false;
    }

    if (!this.state.consumeGreenBottleCharge(50)) return false;

    // 优先寻找 16m 内最近的灵草（优先已采摘或未催熟的灵草）
    const herbs = this.world?.getHerbs() ?? [];
    let bestHerb = null;
    let bestScore = Infinity;

    for (const herb of herbs) {
      const dist = Math.hypot(
        herb.position.x - this.position.x,
        herb.position.z - this.position.z
      );
      if (dist > 16.5) continue;
      // 已采摘或未催熟优先
      const priorityBonus = herb.collected ? -6 : !herb.isMatured ? -3 : 4;
      const score = dist + priorityBonus;
      if (score < bestScore) {
        bestScore = score;
        bestHerb = herb;
      }
    }

    if (bestHerb && this.world) {
      const matured = this.world.respawnOrMatureHerb(bestHerb.id);
      if (matured) {
        const herbPos = new THREE.Vector3(matured.position.x, matured.position.y, matured.position.z);
        this.vfx?.spawnGreenBottleVfx(herbPos);
        this.bus.emit('cultivation:herb_matured', { herb: matured });
        this.bus.emit('ui:toast', {
          message: `掌天瓶绿液滴落！【${matured.name}】瞬息催熟为千年灵药，按 [E] 采摘！`,
          tone: 'success',
          durationMs: 3200,
        });
        return true;
      }
    }

    // 附近无灵草：原地凝炼千年灵液转化为修为与法力
    const qiGain = 110 + this.state.player.realmIndex * 28;
    this.vfx?.spawnGreenBottleVfx(this.position);
    this.state.addQi(qiGain, '掌天瓶凝炼灵液');
    this.state.restoreMp(55);
    this.bus.emit('combat:damage_number', {
      amount: qiGain,
      worldPos: { x: this.position.x, y: this.position.y + 2.2, z: this.position.z },
      kind: 'qi',
      label: '千年灵液',
    });
    this.bus.emit('ui:toast', {
      message: `催动掌天瓶凝炼一滴千年灵液，修为 +${qiGain}，法力大复！`,
      tone: 'success',
      durationMs: 2800,
    });
    return true;
  }

  /**
   * 交互：采摘灵草 / 参悟传功石碑 / 聚灵阵回灵
   */
  public interact(): boolean {
    if (!this.world || !this.state.player.gameStarted || this.state.player.isDead) return false;
    const nearest = this.world.getNearestInteractable(this.position);
    if (!nearest) {
      this.bus.emit('ui:toast', { message: '附近暂无可采集或交互的天地灵物。', tone: 'info', durationMs: 1600 });
      return false;
    }

    if (nearest.type === 'herb') {
      const herb = this.world.collectHerb(nearest.id);
      if (herb) {
        this.state.onHerbCollected(herb);
        const qiGain = herb.isMatured ? Math.round(herb.qiValue * 2.2) : herb.qiValue;
        this.vfx?.spawnHitSparks(
          new THREE.Vector3(herb.position.x, herb.position.y + 0.8, herb.position.z),
          '#45ffad',
          14
        );
        this.bus.emit('combat:damage_number', {
          amount: qiGain,
          worldPos: { x: herb.position.x, y: herb.position.y + 1.5, z: herb.position.z },
          kind: 'qi',
          label: herb.name,
        });
        return true;
      }
      return false;
    }

    if (nearest.type === 'altar' || nearest.type === 'spirit_vein') {
      const healAmt = Math.round(this.state.player.maxHp * 0.4);
      const mpAmt = Math.round(this.state.player.maxMp * 0.45);
      this.state.heal(healAmt);
      this.state.restoreMp(mpAmt);
      this.vfx?.spawnShockwaveRing(
        this.position.clone().add(new THREE.Vector3(0, 0.2, 0)),
        5.5,
        '#4af7c8',
        0.7
      );
      this.bus.emit('audio:play', { sound: 'meditate_tick' });
      this.bus.emit('combat:damage_number', {
        amount: healAmt,
        worldPos: { x: this.position.x, y: this.position.y + 2.0, z: this.position.z },
        kind: 'heal',
        label: '灵脉滋养',
      });
      this.bus.emit('ui:toast', {
        message: `引动【${nearest.name}】灵脉，气血与法力大幅恢复！按 [C] 在此吐纳事半功倍。`,
        tone: 'success',
      });
      return true;
    }

    if (nearest.type === 'stele') {
      this.bus.emit('audio:play', { sound: 'ui_click' });
      if (!this.steleReadOnce) {
        this.steleReadOnce = true;
        this.state.addQi(50, '参悟青元剑诀石碑');
        this.bus.emit('combat:damage_number', {
          amount: 50,
          worldPos: { x: this.position.x, y: this.position.y + 2.1, z: this.position.z },
          kind: 'qi',
          label: '剑诀顿悟',
        });
      }
      this.bus.emit('ui:toast', {
        message: '《青元剑诀》碑文：「以青竹蜂云剑为基，辅以辟邪神雷，大庚剑阵成则妖王可斩！」',
        tone: 'realm',
        durationMs: 4800,
      });
      return true;
    }

    return false;
  }

  private faceNearestEnemyOrCamera(maxRange: number): void {
    const sorted = this.getSortedTargetsWithin(maxRange);
    if (sorted.length > 0) {
      const target = sorted[0];
      const dx = target.position.x - this.position.x;
      const dz = target.position.z - this.position.z;
      this.playerYaw = Math.atan2(-dx, -dz);
    } else {
      this.playerYaw = this.cameraYaw;
    }
  }

  private getSortedTargetsWithin(maxRange: number) {
    const targets = this.enemyManager?.getAliveTargets() ?? [];
    return targets
      .map((t) => ({
        ...t,
        dist: Math.hypot(t.position.x - this.position.x, t.position.z - this.position.z),
      }))
      .filter((t) => t.dist <= maxRange)
      .sort((a, b) => a.dist - b.dist);
  }

  private findAimedWorldPoint(defaultDist: number, lockRange: number): THREE.Vector3 {
    if (lockRange > 0) {
      const nearby = this.getSortedTargetsWithin(lockRange);
      if (nearby.length > 0) {
        return nearby[0].position.clone();
      }
    }
    const forward = new THREE.Vector3(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    const p = this.position.clone().addScaledVector(forward, defaultDist);
    p.y = this.world?.getTerrainHeight(p.x, p.z) ?? this.position.y;
    return p;
  }

  private clampHorizontalBounds(): void {
    this.position.x = THREE.MathUtils.clamp(this.position.x, -WORLD_BOUND, WORLD_BOUND);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -WORLD_BOUND, WORLD_BOUND);
  }

  private shortestAngleDiff(current: number, target: number): number {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return diff;
  }

  private lerpAngle(current: number, target: number, t: number): number {
    return current + this.shortestAngleDiff(current, target) * Math.min(1, t);
  }

  // ==================== 输入事件监听 ====================

  private bindInputListeners(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('blur', this.onWindowBlur);

    if (this.canvas) {
      this.canvas.addEventListener('mousedown', this.onCanvasMouseDown);
      this.canvas.addEventListener('wheel', this.onCanvasWheel, { passive: false });
      this.canvas.addEventListener('contextmenu', this.onContextMenu);
      this.canvas.addEventListener('dblclick', this.onCanvasDoubleClick);
    }
  }

  private unbindInputListeners(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('blur', this.onWindowBlur);

    if (this.canvas) {
      this.canvas.removeEventListener('mousedown', this.onCanvasMouseDown);
      this.canvas.removeEventListener('wheel', this.onCanvasWheel);
      this.canvas.removeEventListener('contextmenu', this.onContextMenu);
      this.canvas.removeEventListener('dblclick', this.onCanvasDoubleClick);
    }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const firstPress = !this.keys.has(e.code);
    this.keys.add(e.code);

    if (!this.state.player.gameStarted) return;

    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && firstPress) {
      this.shiftDownTime = performance.now();
    }

    if (!firstPress) return;

    switch (e.code) {
      case 'Space':
        e.preventDefault();
        if (!this.state.player.isFlying && this.isGrounded && !this.state.player.isDead) {
          if (this.state.player.isMeditating) {
            this.state.player.isMeditating = false;
            this.bus.emit('cultivation:meditate_toggle', { active: false });
          }
          this.verticalVelocity = JUMP_SPEED;
          this.isGrounded = false;
        }
        break;
      case 'Digit1':
        this.triggerSkill('flying_swords');
        break;
      case 'Digit2':
        this.triggerSkill('gold_seal');
        break;
      case 'Digit3':
        this.triggerSkill('sword_shield');
        break;
      case 'Digit4':
        this.triggerSkill('spirit_thunder');
        break;
      case 'KeyR':
        this.triggerSkill('sword_array');
        break;
      case 'KeyV':
        this.triggerSkill('dash');
        break;
      case 'KeyF':
        this.toggleFlight();
        break;
      case 'KeyC':
        this.toggleMeditation();
        break;
      case 'KeyE':
        this.interact();
        break;
      case 'KeyG':
        this.useGreenBottle();
        break;
      case 'KeyB':
        this.attemptBreakthrough();
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (!this.state.player.gameStarted) return;

    // 短按 Shift（< 180ms）可快捷触发神风闪避
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      const heldMs = performance.now() - this.shiftDownTime;
      if (heldMs > 0 && heldMs < 180 && !this.state.player.isFlying) {
        this.triggerSkill('dash');
      }
    }
  };

  private onCanvasMouseDown = (e: MouseEvent): void => {
    if (!this.state.player.gameStarted) return;

    if (e.button === 0) {
      this.leftMouseHeld = true;
      this.triggerSkill('sword_slash');
    } else if (e.button === 2 || e.button === 1) {
      this.isDraggingCamera = true;
      this.dragButton = e.button;
      this.pointerDownX = e.clientX;
      this.pointerDownY = e.clientY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.pointerDownTime = performance.now();
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.state.player.gameStarted) return;

    const locked = this.canvas !== null && document.pointerLockElement === this.canvas;
    if (locked) {
      this.cameraYaw -= e.movementX * 0.0032;
      this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + e.movementY * 0.0026, -0.12, 1.05);
      return;
    }

    if (this.isDraggingCamera) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.cameraYaw -= dx * 0.0052;
      this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + dy * 0.0042, -0.12, 1.05);
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.leftMouseHeld = false;
    }
    if (this.isDraggingCamera && e.button === this.dragButton) {
      this.isDraggingCamera = false;
      // 右键轻点（未拖动）触发神风闪避
      if (e.button === 2) {
        const moved = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
        const heldMs = performance.now() - this.pointerDownTime;
        if (moved < 6 && heldMs < 240) {
          this.triggerSkill('dash');
        }
      }
      this.dragButton = -1;
    }
  };

  private onCanvasWheel = (e: WheelEvent): void => {
    if (!this.state.player.gameStarted) return;
    e.preventDefault();
    this.cameraDistance = THREE.MathUtils.clamp(
      this.cameraDistance + e.deltaY * 0.007,
      5.5,
      17.0
    );
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onCanvasDoubleClick = (): void => {
    if (!this.state.player.gameStarted || !this.canvas) return;
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.isDraggingCamera = false;
    this.leftMouseHeld = false;
  };

  // ==================== 接口查询与生命周期 ====================

  public getPlayerPosition(): THREE.Vector3 {
    return this.position.clone();
  }

  public getPlayerYaw(): number {
    return this.playerYaw;
  }

  public getEnemies(): EnemyInfo[] {
    return this.enemyManager?.getEnemies() ?? [];
  }

  public reset(): void {
    const spawnY = this.world ? this.world.getTerrainHeight(0, 8) : 0;
    this.position.set(0, spawnY, 8);
    this.verticalVelocity = 0;
    this.isGrounded = true;
    this.playerYaw = 0;
    this.cameraYaw = 0;
    this.cameraPitch = 0.28;
    this.cameraDistance = 10.5;
    this.attackCombo = 0;
    this.attackAnimTimer = 0;
    this.dashTimer = 0;
    this.invulnerableTimer = 0;
    this.tribulationActive = false;
    this.tribulationElapsed = 0;
    this.steleReadOnce = false;
    this.keys.clear();
    this.leftMouseHeld = false;

    this.vfx?.clearAll();
    this.enemyManager?.reset();
    this.world?.setTribulationIntensity(0);
  }

  public dispose(): void {
    this.unbindInputListeners();
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;

    if (this.hanLi && this.scene) {
      this.scene.remove(this.hanLi.root);
      this.hanLi.dispose();
      this.hanLi = null;
    }

    this.vfx?.dispose();
    this.vfx = null;

    this.enemyManager?.dispose();
    this.enemyManager = null;
  }
}
