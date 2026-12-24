import * as THREE from 'three/webgpu';
import type { EventBus } from '../core/EventBus';
import type { GameState } from '../core/GameState';
import type {
  InteractableInfo,
  IWorldManager,
  SpiritHerb,
  Vec3Like,
  WorldZone,
} from '../types/game';
import {
  clamp,
  getTerrainHeight,
  resolveZoneAt,
  WORLD_ZONES,
} from './TerrainMath';
import {
  createWorldShaderUniforms,
  type WorldShaderUniforms,
} from './shaders';
import { buildTerrainAndWater, type TerrainBuildResult } from './TerrainBuilder';
import { buildSkyAndClouds, type SkyAndCloudsResult } from './SkyAndClouds';
import { buildSectArchitecture, type SectArchitectureResult } from './SectArchitecture';
import { buildSpiritFlora, type SpiritFloraResult } from './SpiritFlora';

const CALM_SUN_COLOR = new THREE.Color('#fff2d4');
const STORM_SUN_COLOR = new THREE.Color('#8a7acc');
const CALM_HEMI_SKY = new THREE.Color('#9edcf2');
const STORM_HEMI_SKY = new THREE.Color('#302052');
const CALM_HEMI_GROUND = new THREE.Color('#243f32');
const STORM_HEMI_GROUND = new THREE.Color('#130d1d');
const CALM_FOG_COLOR = new THREE.Color('#82b4be');
const STORM_FOG_COLOR = new THREE.Color('#1b132e');
const CALM_BG_COLOR = new THREE.Color('#4d8ca6');
const STORM_BG_COLOR = new THREE.Color('#0c0719');

const HERB_INTERACT_RADIUS = 5.5;
const ALTAR_INTERACT_RADIUS = 6.5;
const STELE_INTERACT_RADIUS = 5.8;

/**
 * 《凡人修仙传：青元剑诀》3D 仙侠世界总管理器
 * 统一装配并驱动：
 * - TSL 连续山谷地形、碧波灵潭与飞瀑
 * - TSL 天空穹顶、双层云海、浮空仙山与灵鹤飞舟
 * - 黄枫谷主峰玉台、牌坊、观星亭、传功石碑与血色禁地祭坛
 * - 实例化青竹林、黄枫苍松、天地灵气光尘与 15 株灵草/掌天瓶催熟系统
 * - 光照、软阴影跟随、东方水墨青岚指数雾与渡劫雷云天象
 */
export class WorldManager implements IWorldManager {
  private readonly bus: EventBus;
  private readonly state: GameState;
  private readonly zones: WorldZone[] = WORLD_ZONES.map((z) => ({
    ...z,
    center: { ...z.center },
  }));

  private scene: THREE.Scene | null = null;
  private rootGroup: THREE.Group | null = null;
  private shaderUniforms: WorldShaderUniforms = createWorldShaderUniforms();

  private terrainPart: TerrainBuildResult | null = null;
  private skyPart: SkyAndCloudsResult | null = null;
  private architecturePart: SectArchitectureResult | null = null;
  private floraPart: SpiritFloraResult | null = null;

  // 光照与雾效句柄
  private sunLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private sceneFog: THREE.FogExp2 | null = null;

  // 关键交互地标坐标
  private altarPos: Vec3Like = { x: 0, y: 2.77, z: 0 };
  private stelePos: Vec3Like = { x: 10.5, y: 2.6, z: -6.5 };

  // 渡劫天象平滑过渡状态
  private targetTribulation = 0;
  private currentTribulation = 0;
  private lightningCooldown = 1.6;
  private lightningIntensity = 0;

  private unsubRestart: (() => void) | null = null;
  private readonly sunOffset = new THREE.Vector3(52, 78, 54);
  private readonly tempColor = new THREE.Color();

  constructor(bus: EventBus, state: GameState) {
    this.bus = bus;
    this.state = state;
  }

  public init(scene: THREE.Scene): void {
    this.dispose();
    this.scene = scene;

    const root = new THREE.Group();
    root.name = 'FanrenXianxiaWorldRoot';

    // 1. 雾效与背景（东方水墨青绿淡岚）
    this.sceneFog = new THREE.FogExp2(CALM_FOG_COLOR.getHex(), 0.0034);
    scene.fog = this.sceneFog;
    scene.background = CALM_BG_COLOR.clone();

    // 2. 光照体系（主日光软阴影 + 半球天光 + 青岚背光 + 局部灵气氛围点光）
    const hemi = new THREE.HemisphereLight(CALM_HEMI_SKY.getHex(), CALM_HEMI_GROUND.getHex(), 1.05);
    root.add(hemi);
    this.hemiLight = hemi;

    const sun = new THREE.DirectionalLight(CALM_SUN_COLOR.getHex(), 1.85);
    sun.position.copy(this.sunOffset);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 6;
    sun.shadow.camera.far = 230;
    const shadowBound = 68;
    sun.shadow.camera.left = -shadowBound;
    sun.shadow.camera.right = shadowBound;
    sun.shadow.camera.top = shadowBound;
    sun.shadow.camera.bottom = -shadowBound;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    root.add(sun);
    root.add(sun.target);
    this.sunLight = sun;

    // 同步日光方向给 TSL 天空穹顶太阳光晕
    this.shaderUniforms.sunDirection.value.copy(this.sunOffset).normalize();

    const rim = new THREE.DirectionalLight('#7cd2eb', 0.52);
    rim.position.set(-60, 42, -75);
    root.add(rim);
    this.rimLight = rim;

    // 碧波灵潭青光与血色禁地暗红氛围灯
    const pondGlow = new THREE.PointLight('#45f0df', 28, 38, 1.5);
    pondGlow.position.set(50, 3.6, -15);
    root.add(pondGlow);

    const altarGlow = new THREE.PointLight('#ff3656', 36, 46, 1.5);
    altarGlow.position.set(0, 5.4, -85);
    root.add(altarGlow);

    // 3. 装配四大世界模块
    this.terrainPart = buildTerrainAndWater(this.shaderUniforms);
    root.add(this.terrainPart.group);

    this.skyPart = buildSkyAndClouds(this.shaderUniforms);
    root.add(this.skyPart.group);

    this.architecturePart = buildSectArchitecture(this.shaderUniforms);
    this.altarPos = this.architecturePart.altarPosition;
    this.stelePos = this.architecturePart.stelePosition;
    root.add(this.architecturePart.group);

    this.floraPart = buildSpiritFlora(this.shaderUniforms);
    root.add(this.floraPart.group);

    scene.add(root);
    this.rootGroup = root;

    // 监听轮回重修，恢复灵草与晴朗天象
    this.unsubRestart = this.bus.on('game:restart', () => {
      this.floraPart?.resetHerbs();
      this.setTribulationIntensity(0);
    });
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    // 1. 区域判定并同步至全局状态
    const activeZone = resolveZoneAt(playerPos.x, playerPos.z);
    this.state.setCurrentZone(activeZone);

    // 2. 更新最近交互目标（同时供 main.ts 与 UI 即时读取）
    const nearest = this.getNearestInteractable(playerPos);
    this.state.setNearestInteractable(nearest);

    // 3. 渡劫天象平滑响应与雷光微闪
    this.updateTribulationAtmosphere(dt);

    // 4. 主日光阴影视锥 texel 对齐跟随玩家附近区域（减少阴影闪烁）
    if (this.sunLight) {
      const snap = 2.0;
      const sx = Math.round(playerPos.x / snap) * snap;
      const sz = Math.round(playerPos.z / snap) * snap;
      this.sunLight.target.position.set(sx, playerPos.y, sz);
      this.sunLight.position.set(
        sx + this.sunOffset.x,
        playerPos.y + this.sunOffset.y,
        sz + this.sunOffset.z
      );
      this.sunLight.target.updateMatrixWorld();
    }

    // 5. 推进各子模块动态效果
    this.terrainPart?.update(dt, elapsed);
    this.skyPart?.update(dt, elapsed, playerPos);
    this.architecturePart?.update(dt, elapsed);
    this.floraPart?.update(dt, elapsed);
  }

  private updateTribulationAtmosphere(dt: number): void {
    const lerpSpeed = this.targetTribulation > this.currentTribulation ? 1.8 : 1.25;
    this.currentTribulation +=
      (this.targetTribulation - this.currentTribulation) * Math.min(1, dt * lerpSpeed);
    if (Math.abs(this.targetTribulation - this.currentTribulation) < 0.001) {
      this.currentTribulation = this.targetTribulation;
    }

    const v = this.currentTribulation;
    this.shaderUniforms.tribulation.value = v;

    // 渡劫雷光微闪
    if (v > 0.25) {
      this.lightningCooldown -= dt;
      if (this.lightningCooldown <= 0) {
        this.lightningIntensity = 0.65 + Math.random() * 0.45;
        this.lightningCooldown = 1.3 + Math.random() * 2.4;
      }
    }
    this.lightningIntensity = Math.max(0, this.lightningIntensity - dt * 3.8);
    const flash = this.lightningIntensity * v;
    this.shaderUniforms.lightningFlash.value = flash;

    // 同步场景光照、雾效与背景色
    if (this.sunLight) {
      this.sunLight.color.copy(CALM_SUN_COLOR).lerp(STORM_SUN_COLOR, v);
      this.sunLight.intensity = 1.85 - v * 0.95 + flash * 1.1;
    }
    if (this.hemiLight) {
      this.hemiLight.color.copy(CALM_HEMI_SKY).lerp(STORM_HEMI_SKY, v);
      this.hemiLight.groundColor.copy(CALM_HEMI_GROUND).lerp(STORM_HEMI_GROUND, v);
      this.hemiLight.intensity = 1.05 - v * 0.42 + flash * 0.35;
    }
    if (this.rimLight) {
      this.rimLight.intensity = 0.52 + v * 0.35 + flash * 0.65;
    }
    if (this.sceneFog) {
      this.sceneFog.color.copy(CALM_FOG_COLOR).lerp(STORM_FOG_COLOR, v);
      this.sceneFog.density = 0.0034 + v * 0.0026;
    }
    if (this.scene) {
      this.tempColor.copy(CALM_BG_COLOR).lerp(STORM_BG_COLOR, v);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(this.tempColor);
      } else {
        this.scene.background = this.tempColor.clone();
      }
    }
  }

  public getTerrainHeight(x: number, z: number): number {
    return getTerrainHeight(x, z);
  }

  public getHerbs(): SpiritHerb[] {
    return this.floraPart ? this.floraPart.getHerbs() : [];
  }

  public collectHerb(id: string): SpiritHerb | null {
    return this.floraPart ? this.floraPart.collectHerb(id) : null;
  }

  public respawnOrMatureHerb(id: string): SpiritHerb | null {
    return this.floraPart ? this.floraPart.respawnOrMatureHerb(id) : null;
  }

  public getZones(): WorldZone[] {
    return this.zones;
  }

  public getNearestInteractable(playerPos: THREE.Vector3): InteractableInfo | null {
    let bestHerb: InteractableInfo | null = null;

    // 1. 检查所有未采集灵草（< 5.5m）
    if (this.floraPart) {
      const herbs = this.floraPart.getHerbs();
      for (const herb of herbs) {
        if (herb.collected) continue;
        const dist = Math.hypot(
          playerPos.x - herb.position.x,
          playerPos.z - herb.position.z
        );
        if (dist < HERB_INTERACT_RADIUS) {
          if (!bestHerb || dist < bestHerb.distance) {
            const displayName = herb.isMatured ? `千年·${herb.name}` : herb.name;
            bestHerb = {
              id: herb.id,
              type: 'herb',
              name: displayName,
              prompt: `按 [E] 采摘${displayName}（+${herb.isMatured ? Math.round(herb.qiValue * 2.2) : herb.qiValue} 修为）`,
              position: { ...herb.position },
              distance: dist,
            };
          }
        }
      }
    }

    // 若玩家靠近灵草，优先返回灵草方便采集
    if (bestHerb) return bestHerb;

    // 2. 检查黄枫谷八卦聚灵阵中心（altar）与青元传功石碑（stele）
    let bestLandmark: InteractableInfo | null = null;

    const steleDist = Math.hypot(
      playerPos.x - this.stelePos.x,
      playerPos.z - this.stelePos.z
    );
    if (steleDist < STELE_INTERACT_RADIUS) {
      bestLandmark = {
        id: 'qingyuan_stele',
        type: 'stele',
        name: '青元传功石碑',
        prompt: '按 [E] 参悟青元剑诀传功碑文',
        position: { ...this.stelePos },
        distance: steleDist,
      };
    }

    const altarDist = Math.hypot(
      playerPos.x - this.altarPos.x,
      playerPos.z - this.altarPos.z
    );
    if (altarDist < ALTAR_INTERACT_RADIUS) {
      if (!bestLandmark || altarDist < bestLandmark.distance) {
        bestLandmark = {
          id: 'huangfeng_bagua_altar',
          type: 'altar',
          name: '黄枫谷八卦聚灵阵',
          prompt: '按 [E] 借聚灵阵引气入体（按 [C] 盘膝打坐）',
          position: { ...this.altarPos },
          distance: altarDist,
        };
      }
    }

    return bestLandmark;
  }

  public setTribulationIntensity(v: number): void {
    this.targetTribulation = clamp(v, 0, 1);
  }

  public dispose(): void {
    if (this.unsubRestart) {
      this.unsubRestart();
      this.unsubRestart = null;
    }

    if (this.rootGroup) {
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();

      this.rootGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && !mesh.geometry.userData?.scultaShared && !disposedGeos.has(mesh.geometry)) {
          disposedGeos.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (!m.userData?.scultaShared && !disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          }
        }
      });

      if (this.rootGroup.parent) {
        this.rootGroup.parent.remove(this.rootGroup);
      }
      this.rootGroup = null;
    }

    if (this.scene && this.scene.fog === this.sceneFog) {
      this.scene.fog = null;
    }
    this.sceneFog = null;
    this.scene = null;
    this.sunLight = null;
    this.rimLight = null;
    this.hemiLight = null;
    this.terrainPart = null;
    this.skyPart = null;
    this.architecturePart = null;
    this.floraPart = null;
  }
}
