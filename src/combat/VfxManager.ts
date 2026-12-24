import * as THREE from 'three/webgpu';
import { scultaAssets } from '../assets/ScultaAssetLibrary';
import {
  createAdditiveGlowMaterial,
  createBambooFlyingSwordMesh,
  createFormationRingMaterial,
  createSpiritBeamMaterial,
  createSwordAuraMaterial,
  createThunderBeamMaterial,
  createWarningRingMaterial,
} from './VfxMaterials';

export interface VfxTargetInfo {
  id: string;
  position: THREE.Vector3;
  radius: number;
  height: number;
  isBoss: boolean;
}

interface TimedEffect {
  object: THREE.Object3D;
  age: number;
  duration: number;
  update: (dt: number, progress: number) => void;
  onEnd?: () => void;
}

interface SlashProjectile {
  mesh: THREE.Group;
  opacityUniform: ReturnType<typeof createSwordAuraMaterial>['opacityUniform'];
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
  radius: number;
  damage: number;
  isCrit: boolean;
  hitIds: Set<string>;
  onHit: (targetId: string, damage: number, isCrit: boolean, dir: THREE.Vector3) => void;
}

interface HomingSwordProjectile {
  mesh: THREE.Group;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
  speed: number;
  targetId: string | null;
  damage: number;
  hitIds: Set<string>;
  onHit: (targetId: string, damage: number, dir: THREE.Vector3) => void;
}

interface EnemyOrbProjectile {
  mesh: THREE.Object3D;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
  damage: number;
  radius: number;
  onHitPlayer: (damage: number, pos: THREE.Vector3) => void;
}

interface SwordArrayInstance {
  group: THREE.Group;
  center: THREE.Vector3;
  radius: number;
  age: number;
  duration: number;
  tickTimer: number;
  swordSpawnTimer: number;
  damagePerTick: number;
  opacityUniform: ReturnType<typeof createFormationRingMaterial>['opacityUniform'];
  fallingSwords: Array<{
    mesh: THREE.Group;
    y: number;
    targetY: number;
    speed: number;
    landedAge: number;
    landed: boolean;
  }>;
  onAreaHit: (center: THREE.Vector3, radius: number, damage: number) => void;
}

/**
 * 全套修仙法宝技能、掌天瓶、渡劫天雷与妖兽预警 VFX 管理器
 */
export class VfxManager {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly getTerrainHeight: (x: number, z: number) => number;
  private readonly getTargets: () => VfxTargetInfo[];
  private readonly getPlayerPos: () => THREE.Vector3;

  private readonly timedEffects: TimedEffect[] = [];
  private readonly slashProjectiles: SlashProjectile[] = [];
  private readonly homingSwords: HomingSwordProjectile[] = [];
  private readonly enemyOrbs: EnemyOrbProjectile[] = [];
  private readonly swordArrays: SwordArrayInstance[] = [];

  // 共享基础几何体（降低 GC 与创建开销）
  private readonly sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  private readonly ringGeo = new THREE.RingGeometry(0.75, 1.0, 32);
  private readonly planeGeo = new THREE.PlaneGeometry(2, 2);

  constructor(
    scene: THREE.Scene,
    getTerrainHeight: (x: number, z: number) => number,
    getTargets: () => VfxTargetInfo[],
    getPlayerPos: () => THREE.Vector3
  ) {
    this.scene = scene;
    this.getTerrainHeight = getTerrainHeight;
    this.getTargets = getTargets;
    this.getPlayerPos = getPlayerPos;
    this.root.name = 'VfxRoot';
    this.scene.add(this.root);
  }

  public update(dt: number, _elapsed: number): void {
    const targets = this.getTargets();
    const playerPos = this.getPlayerPos();

    // 1. 通用定时特效
    for (let i = this.timedEffects.length - 1; i >= 0; i--) {
      const fx = this.timedEffects[i];
      fx.age += dt;
      const progress = Math.min(1, fx.age / fx.duration);
      fx.update(dt, progress);
      if (fx.age >= fx.duration) {
        fx.onEnd?.();
        this.disposeObject(fx.object);
        this.timedEffects.splice(i, 1);
      }
    }

    // 2. 青竹剑气斩击波
    for (let i = this.slashProjectiles.length - 1; i >= 0; i--) {
      const p = this.slashProjectiles[i];
      p.age += dt;
      p.mesh.position.addScaledVector(p.velocity, dt);
      const t = p.age / p.maxAge;
      const scale = 1.0 + t * 0.55;
      p.mesh.scale.setScalar(scale);
      p.opacityUniform.value = Math.max(0, 1.0 - t * t);

      const dir = p.velocity.clone().normalize();
      for (const target of targets) {
        if (p.hitIds.has(target.id)) continue;
        const dx = target.position.x - p.mesh.position.x;
        const dz = target.position.z - p.mesh.position.z;
        const dy = target.position.y + target.height * 0.5 - p.mesh.position.y;
        const hitDist = target.radius + p.radius;
        if (dx * dx + dz * dz <= hitDist * hitDist && Math.abs(dy) <= target.height + 1.8) {
          p.hitIds.add(target.id);
          p.onHit(target.id, p.damage, p.isCrit, dir);
          this.spawnHitSparks(
            new THREE.Vector3(target.position.x, p.mesh.position.y, target.position.z),
            '#60ffbe',
            8
          );
        }
      }

      if (p.age >= p.maxAge) {
        this.disposeObject(p.mesh);
        this.slashProjectiles.splice(i, 1);
      }
    }

    // 3. 青竹蜂云剑追踪飞剑
    for (let i = this.homingSwords.length - 1; i >= 0; i--) {
      const sw = this.homingSwords[i];
      sw.age += dt;

      // 寻找当前或最近存活目标
      let target = sw.targetId ? targets.find((t) => t.id === sw.targetId) : undefined;
      if (!target && targets.length > 0) {
        let bestDistSq = 36 * 36;
        for (const cand of targets) {
          if (sw.hitIds.has(cand.id)) continue;
          const dSq = cand.position.distanceToSquared(sw.mesh.position);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            target = cand;
          }
        }
        sw.targetId = target ? target.id : null;
      }

      // 起手 0.14s 扇形散开，随后高速弧线追踪
      if (target && sw.age > 0.12) {
        const aim = new THREE.Vector3(
          target.position.x,
          target.position.y + target.height * 0.55,
          target.position.z
        );
        const desired = aim.sub(sw.mesh.position).normalize().multiplyScalar(sw.speed);
        sw.velocity.lerp(desired, Math.min(1, dt * 8.5));
        sw.velocity.normalize().multiplyScalar(sw.speed);
      }

      sw.mesh.position.addScaledVector(sw.velocity, dt);
      // 飞剑朝向速度方向（默认剑尖沿 +Y）
      const velDir = sw.velocity.clone().normalize();
      sw.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), velDir);

      // 碰撞检测
      let finished = false;
      for (const cand of targets) {
        if (sw.hitIds.has(cand.id)) continue;
        const center = new THREE.Vector3(
          cand.position.x,
          cand.position.y + cand.height * 0.5,
          cand.position.z
        );
        const dist = center.distanceTo(sw.mesh.position);
        if (dist <= cand.radius + 1.05) {
          sw.hitIds.add(cand.id);
          sw.onHit(cand.id, sw.damage, velDir);
          this.spawnHitSparks(sw.mesh.position, '#54ffc0', 7);
          // 贯穿后继续追踪下一个，最多穿透 2 个目标
          if (sw.hitIds.size >= 2) {
            finished = true;
            break;
          } else {
            sw.targetId = null;
          }
        }
      }

      if (finished || sw.age >= sw.maxAge) {
        this.disposeObject(sw.mesh);
        this.homingSwords.splice(i, 1);
      }
    }

    // 4. 敌方煞气弹
    for (let i = this.enemyOrbs.length - 1; i >= 0; i--) {
      const orb = this.enemyOrbs[i];
      orb.age += dt;
      orb.mesh.position.addScaledVector(orb.velocity, dt);
      orb.mesh.rotation.y += dt * 6;
      orb.mesh.rotation.x += dt * 4;

      const playerCenter = new THREE.Vector3(playerPos.x, playerPos.y + 1.05, playerPos.z);
      if (orb.mesh.position.distanceTo(playerCenter) <= orb.radius + 0.72) {
        orb.onHitPlayer(orb.damage, orb.mesh.position.clone());
        this.spawnHitSparks(orb.mesh.position, '#ff4d6d', 8);
        this.disposeObject(orb.mesh);
        this.enemyOrbs.splice(i, 1);
        continue;
      }

      const groundY = this.getTerrainHeight(orb.mesh.position.x, orb.mesh.position.z);
      if (orb.age >= orb.maxAge || orb.mesh.position.y < groundY - 0.5) {
        this.disposeObject(orb.mesh);
        this.enemyOrbs.splice(i, 1);
      }
    }

    // 5. 大庚剑阵持续剑雨
    for (let i = this.swordArrays.length - 1; i >= 0; i--) {
      const arr = this.swordArrays[i];
      arr.age += dt;
      arr.tickTimer += dt;
      arr.swordSpawnTimer += dt;

      // 阵盘自旋与渐隐
      const fadeOut = arr.age > arr.duration - 0.7 ? (arr.duration - arr.age) / 0.7 : 1.0;
      const fadeIn = Math.min(1, arr.age / 0.35);
      arr.opacityUniform.value = Math.max(0, fadeIn * fadeOut * 0.95);
      arr.group.children[0].rotation.z += dt * 0.9;

      // 持续倾泻金光巨剑（总计约 22 柄）
      if (arr.age < arr.duration - 0.6 && arr.swordSpawnTimer >= 0.16) {
        arr.swordSpawnTimer = 0;
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.sqrt(Math.random()) * (arr.radius - 1.0);
        const sx = arr.center.x + Math.cos(angle) * dist;
        const sz = arr.center.z + Math.sin(angle) * dist;
        const groundY = this.getTerrainHeight(sx, sz);

        const bigSword = createBambooFlyingSwordMesh(2.2, true);
        bigSword.rotation.x = Math.PI; // 剑尖朝下
        bigSword.rotation.z = (Math.random() - 0.5) * 0.22;
        bigSword.position.set(sx, groundY + 18 + Math.random() * 6, sz);
        this.root.add(bigSword);
        arr.fallingSwords.push({
          mesh: bigSword,
          y: bigSword.position.y,
          targetY: groundY + 0.8,
          speed: 38 + Math.random() * 14,
          landedAge: 0,
          landed: false,
        });
      }

      // 更新下落巨剑
      for (let j = arr.fallingSwords.length - 1; j >= 0; j--) {
        const fs = arr.fallingSwords[j];
        if (!fs.landed) {
          fs.y -= fs.speed * dt;
          if (fs.y <= fs.targetY) {
            fs.y = fs.targetY;
            fs.landed = true;
            this.spawnShockwaveRing(
              new THREE.Vector3(fs.mesh.position.x, fs.targetY - 0.55, fs.mesh.position.z),
              2.6,
              '#ffd85c',
              0.38
            );
          }
          fs.mesh.position.y = fs.y;
        } else {
          fs.landedAge += dt;
          if (fs.landedAge > 0.7) {
            fs.mesh.scale.setScalar(Math.max(0.01, 1 - (fs.landedAge - 0.7) * 2.5));
          }
          if (fs.landedAge > 1.1) {
            this.disposeObject(fs.mesh);
            arr.fallingSwords.splice(j, 1);
          }
        }
      }

      // 周期性范围绞杀伤害
      if (arr.tickTimer >= 0.45 && arr.age < arr.duration - 0.2) {
        arr.tickTimer = 0;
        arr.onAreaHit(arr.center, arr.radius, arr.damagePerTick);
      }

      if (arr.age >= arr.duration) {
        for (const fs of arr.fallingSwords) {
          this.disposeObject(fs.mesh);
        }
        this.disposeObject(arr.group);
        this.swordArrays.splice(i, 1);
      }
    }
  }

  /**
   * 技能 0：青竹剑气（三段连招弧形发光剑气）
   */
  public spawnSwordSlash(
    origin: THREE.Vector3,
    yaw: number,
    comboStep: number,
    damage: number,
    onHit: (targetId: string, damage: number, isCrit: boolean, dir: THREE.Vector3) => void
  ): void {
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const group = new THREE.Group();
    group.position.copy(origin).addScaledVector(forward, 1.1);
    group.position.y += 1.15;
    group.rotation.y = yaw;

    const isThird = comboStep === 3;
    const { material, opacityUniform } = createSwordAuraMaterial(
      isThird ? '#fff2a8' : '#b8ffea',
      isThird ? '#ffc848' : '#26e89e'
    );

    const buildArc = (rollAngle: number, scale: number): THREE.Mesh => {
      const geo = new THREE.RingGeometry(1.05 * scale, 1.95 * scale, 22, 1, -Math.PI * 0.42, Math.PI * 0.84);
      const mesh = new THREE.Mesh(geo, material);
      // 令弧形面向前方 -Z 水平略斜切出
      mesh.rotation.x = Math.PI / 2;
      mesh.rotation.z = Math.PI / 2;
      mesh.rotation.y = rollAngle;
      return mesh;
    };

    if (comboStep === 1) {
      group.add(buildArc(0.28, 1.0));
    } else if (comboStep === 2) {
      group.add(buildArc(-0.32, 1.08));
    } else {
      // 第三段双十字巨弧斩
      group.add(buildArc(0.45, 1.32));
      group.add(buildArc(-0.45, 1.32));
    }

    this.root.add(group);
    this.slashProjectiles.push({
      mesh: group,
      opacityUniform,
      velocity: forward.multiplyScalar(isThird ? 28 : 25),
      age: 0,
      maxAge: isThird ? 0.68 : 0.56,
      radius: isThird ? 2.45 : 1.85,
      damage: isThird ? Math.round(damage * 1.38) : damage,
      isCrit: isThird,
      hitIds: new Set<string>(),
      onHit,
    });
  }

  /**
   * 技能 1：神风闪避残影与风环
   */
  public spawnDashAfterimage(pos: THREE.Vector3, yaw: number): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = yaw;

    const { material, opacityUniform } = createAdditiveGlowMaterial('#5bf5d4', 1.8, 0.58);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.02, 6, 10), material);
    body.position.y = 0.95;
    group.add(body);

    const ring = new THREE.Mesh(this.ringGeo, material);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    ring.scale.setScalar(0.9);
    group.add(ring);

    this.root.add(group);
    this.timedEffects.push({
      object: group,
      age: 0,
      duration: 0.42,
      update: (_dt, p) => {
        opacityUniform.value = 0.58 * (1 - p);
        ring.scale.setScalar(0.9 + p * 1.2);
      },
    });
  }

  /**
   * 技能 2：青竹蜂云剑齐射（高速弧线追踪飞剑）
   */
  public spawnFlyingSwords(
    origin: THREE.Vector3,
    yaw: number,
    count: number,
    damage: number,
    onHit: (targetId: string, damage: number, dir: THREE.Vector3) => void
  ): void {
    const clampedCount = Math.min(12, Math.max(3, count));
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const targets = this.getTargets();

    for (let i = 0; i < clampedCount; i++) {
      const ratio = clampedCount === 1 ? 0 : (i / (clampedCount - 1)) * 2 - 1;
      const sword = createBambooFlyingSwordMesh(0.92, i % 3 === 0);

      const startPos = origin
        .clone()
        .addScaledVector(right, ratio * 1.35)
        .add(new THREE.Vector3(0, 1.45 + Math.abs(ratio) * 0.45, 0));
      sword.position.copy(startPos);

      const spreadDir = forward
        .clone()
        .addScaledVector(right, ratio * 0.65)
        .add(new THREE.Vector3(0, 0.25 + (1 - Math.abs(ratio)) * 0.2, 0))
        .normalize();

      const assignedTarget = targets.length > 0 ? targets[i % targets.length].id : null;
      this.root.add(sword);
      this.homingSwords.push({
        mesh: sword,
        velocity: spreadDir.multiplyScalar(28),
        age: 0,
        maxAge: 1.85,
        speed: 31 + (i % 3) * 2.5,
        targetId: assignedTarget,
        damage,
        hitIds: new Set<string>(),
        onHit,
      });
    }
  }

  /**
   * 技能 3：符宝·金光砖（高空具现巨型黄金符印砖，轰然砸落震击）
   */
  public spawnGoldSeal(
    targetPos: THREE.Vector3,
    damage: number,
    onImpact: (impactPos: THREE.Vector3, radius: number, damage: number) => void
  ): void {
    const groundY = this.getTerrainHeight(targetPos.x, targetPos.z);
    const impactPos = new THREE.Vector3(targetPos.x, groundY, targetPos.z);

    const group = new THREE.Group();
    group.position.set(impactPos.x, groundY + 13.5, impactPos.z);

    const brickMat = new THREE.MeshStandardNodeMaterial({
      color: '#ffcf48',
      emissive: new THREE.Color('#ff9d1c'),
      emissiveIntensity: 2.1,
      metalness: 0.85,
      roughness: 0.18,
    });
    const trimBundle = createAdditiveGlowMaterial('#fff2a6', 2.6, 0.92);
    const sealModel = scultaAssets.clone('item_gold_seal', {
      castShadow: true,
      materialOverrides: {
        gold_seal_body: brickMat,
        gold_seal_rune: trimBundle.material,
      },
    });
    group.add(sealModel);

    // 落点金色法阵投影
    const markerBundle = createFormationRingMaterial('#ffcb48', '#fff5b8', 2.4);
    const marker = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.2), markerBundle.material);
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(impactPos.x, groundY + 0.14, impactPos.z);

    this.root.add(group);
    this.root.add(marker);

    let impacted = false;
    this.timedEffects.push({
      object: group,
      age: 0,
      duration: 1.05,
      update: (_dt, p) => {
        if (p < 0.36) {
          // 加速砸落
          const fallT = p / 0.36;
          const ease = fallT * fallT * fallT;
          group.position.y = THREE.MathUtils.lerp(groundY + 13.5, groundY + 0.72, ease);
          group.rotation.y = (1 - ease) * 0.6;
          markerBundle.opacityUniform.value = 0.4 + fallT * 0.6;
        } else {
          if (!impacted) {
            impacted = true;
            group.position.y = groundY + 0.68;
            onImpact(impactPos, 6.8, damage);
            this.spawnShockwaveRing(impactPos, 8.2, '#ffd04f', 0.62);
            this.spawnShockwaveRing(impactPos, 5.2, '#fff4b8', 0.45);
            this.spawnHitSparks(impactPos.clone().add(new THREE.Vector3(0, 0.8, 0)), '#ffd85c', 18);
          }
          const fadeT = (p - 0.36) / 0.64;
          group.scale.setScalar(1 + fadeT * 0.12);
          brickMat.emissiveIntensity = 2.1 * (1 - fadeT);
          trimBundle.opacityUniform.value = 0.92 * (1 - fadeT);
          markerBundle.opacityUniform.value = (1 - fadeT) * 0.8;
        }
      },
      onEnd: () => {
        this.disposeObject(marker);
      },
    });
  }

  /**
   * 技能 4：青元剑盾展开爆发光环
   */
  public spawnSwordShieldBurst(playerPos: THREE.Vector3): void {
    const pos = playerPos.clone();
    pos.y += 1.05;
    this.spawnShockwaveRing(pos, 4.4, '#4ef8e2', 0.52);
    this.spawnHitSparks(pos, '#7cfff0', 12);
  }

  /**
   * 技能 5：辟邪神雷（高空劈下数道紫金色锯齿雷柱 + 地面雷环）
   */
  public spawnSpiritThunder(
    strikePositions: THREE.Vector3[],
    isTribulation = false
  ): void {
    for (const strikePos of strikePositions) {
      const groundY = this.getTerrainHeight(strikePos.x, strikePos.z);
      const base = new THREE.Vector3(strikePos.x, groundY, strikePos.z);
      const boltGroup = this.buildLightningBolt(base, isTribulation ? 34 : 24, isTribulation);
      this.root.add(boltGroup.group);

      this.spawnShockwaveRing(
        base.clone().add(new THREE.Vector3(0, 0.16, 0)),
        isTribulation ? 7.8 : 5.4,
        isTribulation ? '#c77dff' : '#ffe478',
        isTribulation ? 0.72 : 0.54
      );
      this.spawnHitSparks(
        base.clone().add(new THREE.Vector3(0, 0.9, 0)),
        isTribulation ? '#d68fff' : '#ffe885',
        isTribulation ? 18 : 12
      );

      this.timedEffects.push({
        object: boltGroup.group,
        age: 0,
        duration: isTribulation ? 0.56 : 0.44,
        update: (_dt, p) => {
          const flicker = p < 0.25 ? 1.0 : Math.max(0, 1 - (p - 0.25) / 0.75);
          boltGroup.opacityUniform.value = flicker;
          const s = 1.0 - p * 0.35;
          boltGroup.group.scale.set(s, 1, s);
        },
      });
    }
  }

  private buildLightningBolt(
    groundPos: THREE.Vector3,
    height: number,
    heavy: boolean
  ): {
    group: THREE.Group;
    opacityUniform: ReturnType<typeof createThunderBeamMaterial>['opacityUniform'];
  } {
    const group = new THREE.Group();
    group.position.copy(groundPos);

    const { material, opacityUniform } = createThunderBeamMaterial(
      '#ffffff',
      heavy ? '#b85cff' : '#ffd84d'
    );

    // 锯齿折线主雷柱
    const segments = 9;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const jitter = i === 0 || i === segments ? 0 : (heavy ? 1.35 : 0.95);
      pts.push(
        new THREE.Vector3(
          (Math.random() - 0.5) * jitter * 2,
          t * height,
          (Math.random() - 0.5) * jitter * 2
        )
      );
    }

    const radius = heavy ? 0.48 : 0.28;
    for (let i = 0; i < segments; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const diff = b.clone().sub(a);
      const len = diff.length();
      const segGeo = new THREE.CylinderGeometry(radius * 0.72, radius, len, 7, 1, true);
      const segMesh = new THREE.Mesh(segGeo, material);
      segMesh.position.copy(a).add(b).multiplyScalar(0.5);
      segMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
      group.add(segMesh);
    }

    // 2~3 条分叉细电弧
    const branchCount = heavy ? 3 : 2;
    for (let b = 0; b < branchCount; b++) {
      const startPt = pts[2 + b * 2];
      if (!startPt) continue;
      const endPt = startPt
        .clone()
        .add(new THREE.Vector3((Math.random() - 0.5) * 4.5, -height * 0.25, (Math.random() - 0.5) * 4.5));
      const diff = endPt.clone().sub(startPt);
      const branchGeo = new THREE.CylinderGeometry(0.04, 0.14, diff.length(), 5, 1, true);
      const branch = new THREE.Mesh(branchGeo, material);
      branch.position.copy(startPt).add(endPt).multiplyScalar(0.5);
      branch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
      group.add(branch);
    }

    // 高空紫金雷云环
    const cloudRing = new THREE.Mesh(
      new THREE.RingGeometry(1.2, heavy ? 4.4 : 2.8, 24),
      material
    );
    cloudRing.rotation.x = Math.PI / 2;
    cloudRing.position.y = height;
    group.add(cloudRing);

    return { group, opacityUniform };
  }

  /**
   * 技能 6：大庚剑阵（巨型旋转金青八卦阵 + 剑雨轰炸）
   */
  public spawnSwordArray(
    centerPos: THREE.Vector3,
    damagePerTick: number,
    onAreaHit: (center: THREE.Vector3, radius: number, damage: number) => void
  ): void {
    const groundY = this.getTerrainHeight(centerPos.x, centerPos.z);
    const center = new THREE.Vector3(centerPos.x, groundY, centerPos.z);
    const radius = 10.5;

    const group = new THREE.Group();
    group.position.set(center.x, groundY + 0.16, center.z);

    const { material, opacityUniform } = createFormationRingMaterial('#ffd24d', '#48f5c2', 1.35);
    const arrayDisk = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), material);
    arrayDisk.rotation.x = -Math.PI / 2;
    group.add(arrayDisk);

    // 剑阵边缘立起 8 道金光剑气光柱界标
    const pillarBundle = createSpiritBeamMaterial('#ffc840', '#58ffd0', 3.0);
    const pillarGeo = new THREE.CylinderGeometry(0.14, 0.28, 7.5, 8, 1, true);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const pillar = new THREE.Mesh(pillarGeo, pillarBundle.material);
      pillar.position.set(Math.cos(a) * radius * 0.9, 3.7, Math.sin(a) * radius * 0.9);
      group.add(pillar);
    }

    this.root.add(group);
    this.swordArrays.push({
      group,
      center,
      radius,
      age: 0,
      duration: 4.2,
      tickTimer: 0.35, // 迅速触发首段伤害
      swordSpawnTimer: 0.16,
      damagePerTick,
      opacityUniform,
      fallingSwords: [],
      onAreaHit,
    });
  }

  /**
   * 掌天瓶催熟：翡翠螺旋灵光柱 + 玉色冲击环
   */
  public spawnGreenBottleVfx(pos: THREE.Vector3): void {
    const groundY = this.getTerrainHeight(pos.x, pos.z);
    const base = new THREE.Vector3(pos.x, groundY, pos.z);
    const group = new THREE.Group();
    group.position.copy(base);

    const { material, opacityUniform } = createSpiritBeamMaterial('#1cff8a', '#b6ffdf', 6.0);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.45, 10.5, 18, 1, true), material);
    beam.position.y = 5.25;
    group.add(beam);

    const coreBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 11.5, 12, 1, true), material);
    coreBeam.position.y = 5.75;
    group.add(coreBeam);

    this.root.add(group);
    this.spawnShockwaveRing(base.clone().add(new THREE.Vector3(0, 0.18, 0)), 5.6, '#3aff9e', 0.85);
    this.spawnHitSparks(base.clone().add(new THREE.Vector3(0, 1.1, 0)), '#42ffaa', 16);

    this.timedEffects.push({
      object: group,
      age: 0,
      duration: 1.45,
      update: (dt, p) => {
        group.rotation.y += dt * 3.5;
        const env = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
        opacityUniform.value = Math.max(0, env);
        group.scale.set(1 + p * 0.35, 1 + p * 0.2, 1 + p * 0.35);
      },
    });
  }

  /**
   * 境界突破 / 渡劫成功冲天金青光柱与横扫冲击波
   */
  public spawnBreakthroughWave(pos: THREE.Vector3, auraHex = '#52f7be'): void {
    const groundY = this.getTerrainHeight(pos.x, pos.z);
    const base = new THREE.Vector3(pos.x, groundY, pos.z);
    const group = new THREE.Group();
    group.position.copy(base);

    const { material, opacityUniform } = createSpiritBeamMaterial('#ffd75c', auraHex, 5.0);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.6, 28, 22, 1, true), material);
    pillar.position.y = 14;
    group.add(pillar);

    this.root.add(group);
    this.spawnShockwaveRing(base.clone().add(new THREE.Vector3(0, 0.2, 0)), 14.5, '#ffd862', 1.05);
    this.spawnShockwaveRing(base.clone().add(new THREE.Vector3(0, 0.45, 0)), 10.5, auraHex, 0.85);
    this.spawnHitSparks(base.clone().add(new THREE.Vector3(0, 1.5, 0)), '#ffe47a', 26);

    this.timedEffects.push({
      object: group,
      age: 0,
      duration: 1.65,
      update: (dt, p) => {
        group.rotation.y += dt * 2.2;
        const fade = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
        opacityUniform.value = Math.max(0, fade);
        pillar.scale.set(1 + p * 0.9, 1, 1 + p * 0.9);
      },
    });
  }

  /**
   * 地面红圈预警（妖狼扑击 / 墨蛟王毒雷 / BOSS 冲击波）
   */
  public spawnGroundTelegraph(
    pos: THREE.Vector3,
    radius: number,
    duration: number,
    colorHex: string,
    onDetonate: (center: THREE.Vector3, radius: number) => void
  ): void {
    const groundY = this.getTerrainHeight(pos.x, pos.z);
    const center = new THREE.Vector3(pos.x, groundY, pos.z);
    const bundle = createWarningRingMaterial(colorHex);
    const mesh = new THREE.Mesh(this.planeGeo, bundle.material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.setScalar(radius);
    mesh.position.set(center.x, groundY + 0.14, center.z);
    this.root.add(mesh);

    this.timedEffects.push({
      object: mesh,
      age: 0,
      duration,
      update: (_dt, p) => {
        bundle.progress.value = p;
        bundle.opacity.value = p > 0.88 ? 1.0 : 0.82;
      },
      onEnd: () => {
        onDetonate(center, radius);
      },
    });
  }

  /**
   * 敌方远程煞气弹（血煞傀儡 / 墨蛟王）
   */
  public spawnEnemyProjectile(
    origin: THREE.Vector3,
    targetPos: THREE.Vector3,
    speed: number,
    colorHex: string,
    damage: number,
    onHitPlayer: (damage: number, pos: THREE.Vector3) => void
  ): void {
    const mat = new THREE.MeshStandardNodeMaterial({
      color: colorHex,
      emissive: new THREE.Color(colorHex),
      emissiveIntensity: 2.5,
      roughness: 0.2,
    });
    const orb = scultaAssets.clone('item_blood_orb', {
      materialOverrides: { blood_orb_core: mat },
    });
    orb.position.copy(origin);
    const dir = targetPos.clone().sub(origin).normalize();
    this.root.add(orb);

    this.enemyOrbs.push({
      mesh: orb,
      velocity: dir.multiplyScalar(speed),
      age: 0,
      maxAge: 3.2,
      damage,
      radius: 0.45,
      onHitPlayer,
    });
  }

  /**
   * 扩散冲击波环
   */
  public spawnShockwaveRing(
    pos: THREE.Vector3,
    maxRadius: number,
    colorHex: string,
    duration = 0.55
  ): void {
    const { material, opacityUniform } = createAdditiveGlowMaterial(colorHex, 2.3, 0.95);
    const ring = new THREE.Mesh(this.ringGeo, material);
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(pos);
    ring.scale.setScalar(0.3);
    this.root.add(ring);

    this.timedEffects.push({
      object: ring,
      age: 0,
      duration,
      update: (_dt, p) => {
        const ease = 1 - Math.pow(1 - p, 2);
        ring.scale.setScalar(0.3 + ease * maxRadius);
        opacityUniform.value = Math.max(0, 0.95 * (1 - p));
      },
    });
  }

  /**
   * 打击火花粒子爆发
   */
  public spawnHitSparks(pos: THREE.Vector3, colorHex: string, count = 8): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    const { material, opacityUniform } = createAdditiveGlowMaterial(colorHex, 2.4, 1.0);
    const particles: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3 }> = [];

    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sparkGeo, material);
      const theta = Math.random() * Math.PI * 2;
      const spd = 2.8 + Math.random() * 5.2;
      const vel = new THREE.Vector3(
        Math.cos(theta) * spd,
        1.5 + Math.random() * 4.5,
        Math.sin(theta) * spd
      );
      group.add(m);
      particles.push({ mesh: m, vel });
    }
    this.root.add(group);

    this.timedEffects.push({
      object: group,
      age: 0,
      duration: 0.42,
      update: (dt, p) => {
        opacityUniform.value = 1 - p;
        for (const pt of particles) {
          pt.vel.y -= 12 * dt;
          pt.mesh.position.addScaledVector(pt.vel, dt);
          pt.mesh.scale.setScalar(Math.max(0.05, 1 - p));
        }
      },
    });
  }

  /**
   * 妖兽 / 千年墨蛟王死亡爆散特效
   */
  public spawnDeathBurst(pos: THREE.Vector3, isBoss: boolean): void {
    const base = pos.clone();
    base.y += isBoss ? 1.8 : 0.9;
    this.spawnShockwaveRing(base, isBoss ? 16 : 4.2, isBoss ? '#c76bff' : '#e04f6b', isBoss ? 1.15 : 0.52);
    if (isBoss) {
      this.spawnShockwaveRing(base.clone().add(new THREE.Vector3(0, 0.6, 0)), 12, '#ffd863', 0.95);
      this.spawnBreakthroughWave(pos, '#c870ff');
      this.spawnHitSparks(base, '#d878ff', 32);
      this.spawnHitSparks(base, '#ffd85c', 24);
    } else {
      this.spawnHitSparks(base, '#ff5c7c', 14);
    }
  }

  private disposeObject(obj: THREE.Object3D): void {
    this.root.remove(obj);
    const disposedMats = new Set<THREE.Material>();
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        if (
          !child.geometry.userData?.scultaShared &&
          child.geometry !== this.sparkGeo &&
          child.geometry !== this.ringGeo &&
          child.geometry !== this.planeGeo
        ) {
          child.geometry.dispose();
        }
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (!m.userData?.scultaShared && !disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      }
    });
  }

  public clearAll(): void {
    for (const fx of this.timedEffects) this.disposeObject(fx.object);
    this.timedEffects.length = 0;

    for (const p of this.slashProjectiles) this.disposeObject(p.mesh);
    this.slashProjectiles.length = 0;

    for (const sw of this.homingSwords) this.disposeObject(sw.mesh);
    this.homingSwords.length = 0;

    for (const orb of this.enemyOrbs) this.disposeObject(orb.mesh);
    this.enemyOrbs.length = 0;

    for (const arr of this.swordArrays) {
      for (const fs of arr.fallingSwords) this.disposeObject(fs.mesh);
      this.disposeObject(arr.group);
    }
    this.swordArrays.length = 0;
  }

  public dispose(): void {
    this.clearAll();
    this.sparkGeo.dispose();
    this.ringGeo.dispose();
    this.planeGeo.dispose();
    this.scene.remove(this.root);
  }
}
