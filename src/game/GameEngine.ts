import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { soundEngine, type FxName } from '../audio/soundEngine';
import { DISTRICTS, getDistrictAt } from '../data/districts';
import { getContextualQuestForNpc, getNextMainChapter } from '../data/missions';
import {
  ActiveQuestState,
  BossHudState,
  CommsMessage,
  DistrictId,
  DistrictInfo,
  EnemyKind,
  HudSnapshot,
  NearbyNpcPrompt,
  PlayerProgression,
  ProjectedDamageNumber,
  QuestDefinition,
  QuestObjectiveState,
  QuestTargetKind,
  RadarBlip,
  SkillId,
} from '../types/game';
import { buildCityWorld, CityWorld, DestructibleProp } from './cityWorld';
import { createEnemyEntity, EnemyEntity } from './enemies';
import { LANDMARKS } from './landmarks';
import { cheerChance, mealPrice, newsHeadlines, tipPrice } from './reputation';
import { CRIME_TEMPLATES, crimeRewards, dangerFor, DANGER_COLORS, enemyLevelScale, pickTemplate, CrimeTemplate } from './crimes';
import { SERVICE_LABELS, PLACE_INDEX, type ServiceKind } from '../data/places';
import { buildHeroRig, HeroRig } from './heroBuilder';
import { ActiveSpec, Kit, StatusApply } from '../data/tomes';
import { compileKit, defaultPassives, heroAttachments, visualRanks } from './powerSystem';
import { AttachmentId, HeroAnim, HeroModel, isHeroModelReady, preloadHeroModels } from './heroModel';
import { Atmosphere } from './atmosphere';
import { AssetSlots } from './assetSlots';
import { CIV_FILES, NPC_MODEL, PersonModel, attachPerson, playPerson, preloadPeopleModels } from './peopleModels';
import { EnemyModelFile, attachEnemyModel, playEnemyAnim, preloadEnemyModels, updateEnemyModel } from './enemyModels';
import type { Physics } from './physics';
import { buildAllPlaces, drawTv, setHeadlines, type BuiltPlace } from './interiors';
import { placeAt } from '../data/places';
import type { MapData } from '../components/PhoneModal';
import { COSMETIC_CATALOG } from '../data/cosmetics';
import { uniformColors } from './heroGear';
import { addBuildingGrounding, addSkylineCards, addSurfaceDetail, applyTextureSlot, loadSkyTextures } from './visualPass';
import { createCityTextures } from './textures';

interface Projectile {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  fromPlayer: boolean;
  damage: number;
  splashRadius: number;
  applyBurnDps: number;
  life: number;
  spec?: ActiveSpec;
  homingTarget?: EnemyEntity | null;
  pierceLeft?: number;
  hitIds?: Set<number>;
  spin?: boolean;
}

interface ZoneState {
  spec: ActiveSpec;
  x: number;
  z: number;
  t: number;
  tick: number;
  mesh: THREE.Group;
  entered: boolean;
}

interface HitFx {
  heavy?: boolean;
  status?: StatusApply;
  melee?: boolean;
  magic?: boolean;
  fire?: boolean;
  noTag?: boolean;
}

interface DebrisPiece {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  life: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  maxScale: number;
  life: number;
  maxLife: number;
  beam?: boolean;
}

interface WorldDamageTag {
  id: number;
  worldPos: THREE.Vector3;
  text: string;
  tone: 'hit' | 'crit' | 'burn' | 'heal' | 'shield';
  life: number;
  maxLife: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onGainRewards: (money: number, xp: number, destroyedPropDelta?: number, enemyDelta?: number) => void;
  onQuestComplete: (quest: QuestDefinition) => void;
  onInteractNpc: (npcId: string) => void;
  /** an NPC was tapped / selected: show the action menu */
  onNpcTapped: (npcId: string) => void;
  /** texts arrive on the phone */
  onPhoneMessage: (contactId: string, texts: string[], reply: string | null) => void;
  onDistrictChange: (district: DistrictInfo) => void;
  onComms: (msg: Omit<CommsMessage, 'id'>) => void;
  onEvent: (text: string, tone: 'cash' | 'xp' | 'skill' | 'mission' | 'alert') => void;
  onToggleModal: (modal: 'skills' | 'shop' | 'missions' | 'phone') => void;
  onCrimeStopped: (title: string, xp: number, money: number) => void;
  /** hero tapped a service inside a place (sleep, shop, eat, case board…) */
  onService: (kind: ServiceKind) => void;
  /** a story fight you were meant to lose just ended */
  onScriptedLoss: (speaker: string, lines: string[]) => void;
  /** trust / fear moved because of something you did in the world */
  onReputation: (d: { trust?: number; fear?: number }, reason: string) => void;
  /** a new story step started: show it big for a moment */
  onObjective: (o: { quest: string; step: string; title: string; text: string }) => void;
}

const MAX_DEBRIS = 90;
const GRAVITY = 28;
const _tmpVec = new THREE.Vector3();
const _tmpVec2 = new THREE.Vector3();
const _projVec = new THREE.Vector3();

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const str = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(str);
  } catch {
    return false;
  }
}

interface CrimeState {
  id: number;
  template: CrimeTemplate;
  level: number;
  x: number;
  z: number;
  active: boolean;
  timeLeft: number | null;
  age: number;
  marker: THREE.Group;
  label: THREE.Sprite;
  labelKey: string;
  /** a police case you took: stays until you get there, pays extra */
  tracked?: boolean;
  bonus?: number;
}

export interface CaseOffer {
  templateId: string;
  title: string;
  alert: string;
  districtId: DistrictId;
  districtName: string;
  level: number;
  xp: number;
  money: number;
  x: number;
  z: number;
}

function makeLabelSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(9,14,26,0.82)';
  const r = 28;
  ctx.beginPath();
  ctx.roundRect(8, 16, 496, 96, r);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = 'bold 52px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 66, 470);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }),
  );
  sprite.renderOrder = 10;
  return sprite;
}

export class GameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private progression: PlayerProgression;

  private renderer: THREE.WebGLRenderer;
  private isSoftwareWebGL = false;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremEnv: THREE.WebGLRenderTarget;
  private city: CityWorld;
  private heroRig!: HeroRig;
  private heroModel: HeroModel | null = null;
  private castAnim: HeroAnim | null = null;
  private wasGrounded = true;

  private enemies: EnemyEntity[] = [];
  /** defeated enemies playing their death clip before removal */
  private dyingEnemies: { e: EnemyEntity; t: number }[] = [];
  /** walk instead of run (HUD toggle) */
  public walkMode = false;
  /** combat lock-on: face this enemy, camera looks past you at it */
  private lockTarget: EnemyEntity | null = null;
  public lockEnabled = true;
  private lockRing: THREE.Mesh | null = null;
  /** -1 backing away, 0 strafing, 1 moving toward the target (for the hero's legs) */
  private lockMoveDir = 0;
  /** shop staff and patrons inside places */
  private decorPeople: PersonModel[] = [];
  private projectiles: Projectile[] = [];
  private debris: DebrisPiece[] = [];
  private rings: ShockwaveRing[] = [];
  private damageTags: WorldDamageTag[] = [];
  private nextDamageTagId = 1;

  // Player kinematic & combat state (spawn facing Marcus Bell at -16, 22 with camera behind hero)
  private playerPos = new THREE.Vector3(-19, 0, 15);
  private playerVel = new THREE.Vector3();
  private playerYaw = Math.atan2(3, 7);
  private cameraYaw = Math.atan2(3, 7) + Math.PI;
  private cameraPitch = 0.24;
  private manualLookCooldown = 0;
  private aerialWarnCooldown = 0;
  private isGrounded = true;
  private hasDoubleJumped = false;
  private isFlying = false;
  private jumpHeldPrev = false;

  private hp = 150;
  private maxHp = 150;
  private energy = 100;
  private maxEnergy = 100;
  private comboCount = 0;
  private comboResetTimer = 0;
  private punchAnimTimer = 0;
  private punchArmToggle = false;
  private dashTimer = 0;
  private dashDir = new THREE.Vector3();
  private invulnTimer = 0;
  private gameOver = false;

  // Cooldowns
  private meleeCd = 0;
  private dashCd = 0;

  // Tome power state
  private kit: Kit = { actives: {}, passives: defaultPassives() };
  private abilityCd: Record<string, number> = {};
  private abilityCharges: Record<string, number> = {};
  private shieldHp = 0;
  private shieldMax = 0;
  private shieldTimer = 0;
  private shieldSource = '';
  private shieldMesh: THREE.Mesh | null = null;
  private buff: { spec: ActiveSpec; t: number } | null = null;
  private regenRate = 0;
  private regenTimer = 0;
  private charge = 0;
  private reactorTimer = 0;
  private hasteTimer = 0;
  private gateAnchor: THREE.Vector3 | null = null;
  private gateMesh: THREE.Mesh | null = null;
  private zones: ZoneState[] = [];
  private auraAccum = 0;
  private repulseTimer = 0;
  private diveSpec: ActiveSpec | null = null;
  private diveStartY = 0;
  private pendingDive: { spec: ActiveSpec; t: number } | null = null;
  private chargeState: { spec: ActiveSpec; hit: Set<number> } | null = null;
  private dashHits = new Set<number>();
  private hoverTime = 0;

  // Combat juice
  private hitStopTimer = 0;
  private shakeIntensity = 0;

  // Quest & District state
  private currentQuestDef: QuestDefinition | null = null;
  private activeQuest: ActiveQuestState | null = null;
  private storyGuideTarget: { x: number; z: number } | null = null;
  private waypointMesh: THREE.Group;
  private lastDistrictId: string = 'brick_quarter';
  private nearbyNpc: NearbyNpcPrompt | null = null;

  // Street crimes (procedural open-world jobs)
  private crimes: CrimeState[] = [];
  private crimeSpawnTimer = 4;
  private crimesEnabled = false;
  private nextCrimeId = 1;

  // Input state (Keyboard/Mouse + Mobile Touch Virtual Pad)
  private keys = new Set<string>();
  private pointerLocked = false;
  private isPaused = true;
  private isMouseDownLeft = false;
  private virtualMoveX = 0;
  private virtualMoveY = 0;
  private virtualJumpHeld = false;
  private virtualDescendHeld = false;
  private virtualAttackHeld = false;
  private lookTouchId: number | null = null;
  private lookTouchStart = { x: 0, y: 0, t: 0, moved: 0 };
  // ---- indoor places, quest items, tap-to-walk ----
  private places: BuiltPlace[] = [];
  private inside: BuiltPlace | null = null;
  private doorPrompt: { label: string; kind: 'enter' | 'leave'; placeId: string } | null = null;
  private servicePrompt: { kind: ServiceKind; label: string } | null = null;
  /** diner meal: bonus XP from crimes until this time (elapsed seconds) */
  private wellFedUntil = 0;
  private caseOffers: CaseOffer[] = [];
  /** armed while a "lose on purpose" story fight is running */
  private scriptedLoss: { speaker: string; lines: string[]; wakePlaceId: string; timer: number } | null = null;
  private lossPending = false;
  private heldItems: { id: string; name: string }[] = [];
  private autoWalk: { npcId: string; onArrive: () => void } | null = null;
  private tvTimer = 0;
  private tvIndex = 0;
  private sun: THREE.DirectionalLight | null = null;
  private hemi: THREE.HemisphereLight | null = null;
  private atmo!: Atmosphere;
  private assets = new AssetSlots();
  /** cutscene light dimmer (1 = normal) */
  private sceneDim = 1;
  private raycaster = new THREE.Raycaster();
  private lastLookTouchX = 0;
  private lastLookTouchY = 0;
  private isPortraitViewport = false;
  private rafId: number | null = null;
  private softwareTimeoutId: number | null = null;
  private disposed = false;
  private physics: Physics | null = null;
  private lastTime = 0;
  private elapsedTime = 0;
  private hudEmitAccum = 0;
  private titleOrbitAngle = 0;

  // Bound event listeners
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onMouseDownBound: (e: MouseEvent) => void;
  private onMouseUpBound: (e: MouseEvent) => void;
  private onTouchStartBound: (e: TouchEvent) => void;
  private onTouchMoveBound: (e: TouchEvent) => void;
  private onTouchEndBound: (e: TouchEvent) => void;
  private onContextMenuBound: (e: MouseEvent) => void;
  private onPointerLockChangeBound: () => void;
  private onResizeBound: () => void;

  constructor(
    container: HTMLElement,
    initialProgression: PlayerProgression,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.progression = initialProgression;
    this.callbacks = callbacks;
    void preloadEnemyModels();
    void preloadPeopleModels().then(() => {
      if (!this.disposed) this.attachPeopleModels();
    });

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.isSoftwareWebGL = detectSoftwareWebGL(this.renderer);
    this.renderer.setPixelRatio(
      this.isSoftwareWebGL ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    this.renderer.shadowMap.enabled = !this.isSoftwareWebGL;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    // Sunlit New Meridian Sky & Atmospheric Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x6cb8eb);
    this.scene.fog = new THREE.FogExp2(0x9bd2f5, 0.0026);

    // IBL via RoomEnvironment for rich metallic & armor highlights on all devices
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmremEnv = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.pmremEnv.texture;
    pmrem.dispose();

    const initW = container.clientWidth || window.innerWidth || 1280;
    const initH = container.clientHeight || window.innerHeight || 720;
    const initAspect = initW / Math.max(1, initH);
    this.isPortraitViewport = initAspect < 0.85;
    this.camera = new THREE.PerspectiveCamera(
      this.isPortraitViewport ? 72 : 60,
      initAspect,
      0.2,
      360,
    );

    // Sunlit Daylight Rig (Warm Golden Sun + Sky Hemisphere + Rim Fill)
    const hemi = new THREE.HemisphereLight(0xbbe6ff, 0x6b7280, 0.95);
    this.scene.add(hemi);
    this.hemi = hemi;

    const sun = new THREE.DirectionalLight(0xfff2d6, 2.05);
    sun.position.set(58, 92, 46);
    if (!this.isSoftwareWebGL) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.near = 10;
      sun.shadow.camera.far = 230;
      // tight box around the player: sharper shadows from the same 2048 map
      const d = 58;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.035;
    }
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;

    const fill = new THREE.DirectionalLight(0x7dd3fc, 0.45);
    fill.position.set(-60, 35, -55);
    this.scene.add(fill);

    // Build sunlit 5-district New Meridian city
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const textures = createCityTextures(maxAniso);
    this.city = buildCityWorld(textures);
    this.scene.add(this.city.group);
    this.atmo = new Atmosphere(this.scene, this.renderer, { hemi, sun, fill });
    this.atmo.scanCity(this.city.group);
    // relief on painted surfaces, dirt and contact shade where buildings meet the street
    addSurfaceDetail(this.city.group);
    addBuildingGrounding(this.city.colliders, this.city.group);
    void applyTextureSlot(this.city.group, textures.asphaltMap, 'textures/ground/road');
    void applyTextureSlot(this.city.group, textures.plazaTileMap, 'textures/ground/plaza');
    void applyTextureSlot(this.city.group, textures.harborWoodMap, 'textures/ground/boardwalk');
    this.city.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.name === 'park_grass' && m.map) void applyTextureSlot(this.city.group, m.map, 'textures/ground/park_grass');
    });
    void loadSkyTextures().then((p) => this.atmo.setSkyPictures(p));
    addSkylineCards(this.scene);
    this.atmo.setClouds(this.city.clouds);
    this.city.updateNpcMarkers(this.progression, null);
    this.places = buildAllPlaces();
    for (const pl of this.places) {
      this.scene.add(pl.group);
      this.scene.add(pl.doorMarker);
      if (pl.tv) drawTv(pl.tv, 0);
    }
    this.assets.apply(this.city, this.places);
    // physics engine (WASM) loads in the background; until then debris uses the simple fallback
    void import('./physics')
      .then(async (m) => {
        if ((await m.initPhysics()) && !this.disposed) this.physics = new m.Physics([...this.city.colliders, ...this.places.flatMap((p) => p.colliders)]);
      })
      .catch(() => {});

    // Build vertical quest waypoint beacon
    this.waypointMesh = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.6, 56, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#f59e0b',
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    beam.position.y = 28;
    const baseRing = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 2.1, 24),
      new THREE.MeshBasicMaterial({
        color: '#f59e0b',
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      }),
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.09;
    this.waypointMesh.add(beam, baseRing);
    this.waypointMesh.visible = false;
    this.scene.add(this.waypointMesh);

    // Build evolving hero & compute derived stats
    this.recalcDerivedStats(true);
    this.rebuildHeroMesh();
    this.snapCameraBehindPlayer();

    // Bind events (Desktop + Android Multi-Touch Camera Look)
    this.renderer.domElement.style.touchAction = 'none';
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseUpBound = this.handleMouseUp.bind(this);
    this.onTouchStartBound = this.handleTouchStart.bind(this);
    this.onTouchMoveBound = this.handleTouchMove.bind(this);
    this.onTouchEndBound = this.handleTouchEnd.bind(this);
    this.onContextMenuBound = (e: MouseEvent) => e.preventDefault();
    this.onPointerLockChangeBound = this.handlePointerLockChange.bind(this);
    this.onResizeBound = this.handleResize.bind(this);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    this.renderer.domElement.addEventListener('touchstart', this.onTouchStartBound, { passive: false });
    this.renderer.domElement.addEventListener('touchmove', this.onTouchMoveBound, { passive: false });
    this.renderer.domElement.addEventListener('touchend', this.onTouchEndBound, { passive: true });
    this.renderer.domElement.addEventListener('touchcancel', this.onTouchEndBound, { passive: true });
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenuBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.addEventListener('resize', this.onResizeBound);

    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareWebGL) {
      this.softwareTimeoutId = window.setTimeout(() => {
        if (!this.disposed) {
          this.rafId = requestAnimationFrame(this.loop);
        }
      }, 65);
    } else {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    this.update(dt);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareWebGL) {
      this.renderer.getContext().finish();
    }
    this.scheduleNextFrame();
  };

  // =========================================================================
  // PUBLIC API FOR REACT SHELL
  // =========================================================================

  public setPaused(paused: boolean) {
    const wasPaused = this.isPaused;
    this.isPaused = paused;
    if (paused) {
      this.keys.clear();
      this.isMouseDownLeft = false;
      this.virtualMoveX = 0;
      this.virtualMoveY = 0;
      this.virtualJumpHeld = false;
      this.virtualDescendHeld = false;
      this.virtualAttackHeld = false;
      this.lookTouchId = null;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
    } else if (wasPaused) {
      this.snapCameraBehindPlayer();
    }
  }

  public requestPointerLock() {
    soundEngine.unlock();
    if (!this.isPaused && document.pointerLockElement !== this.renderer.domElement) {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  public syncProgression(prog: PlayerProgression, rebuildVisuals = false) {
    const prevMaxHp = this.maxHp;
    const prevMaxEnergy = this.maxEnergy;
    this.progression = prog;
    setHeadlines(newsHeadlines(prog));
    this.kit = compileKit(prog);
    if (!this.kit.passives.canFly && this.isFlying) this.isFlying = false;
    this.recalcDerivedStats(false);
    if (this.maxHp > prevMaxHp) {
      this.hp = Math.min(this.maxHp, this.hp + (this.maxHp - prevMaxHp));
    }
    if (this.maxEnergy > prevMaxEnergy) {
      this.energy = Math.min(this.maxEnergy, this.energy + (this.maxEnergy - prevMaxEnergy));
    }
    if (rebuildVisuals) {
      this.rebuildHeroMesh();
    }
    this.city.updateNpcMarkers(this.progression, this.activeQuest);
    this.emitHud();
  }

  public setStoryGuideTarget(pos: { x: number; z: number } | null) {
    this.storyGuideTarget = pos ? { x: pos.x, z: pos.z } : null;
    this.syncWaypointBeacon();
  }

  private syncWaypointBeacon() {
    const s = this.inside ? 0.45 : 1;
    this.waypointMesh.scale.set(s, this.inside ? 0.12 : 1, s);
    if (this.activeQuest && !this.activeQuest.completed) {
      const t = this.resolveTarget(this.activeQuest.waypoint);
      this.waypointMesh.position.set(t.x, 0, t.z);
      this.waypointMesh.visible = true;
    } else if (this.storyGuideTarget) {
      const t = this.resolveTarget(this.storyGuideTarget);
      this.waypointMesh.position.set(t.x, 0, t.z);
      this.waypointMesh.visible = true;
    } else {
      this.waypointMesh.visible = false;
    }
  }

  private snapCameraBehindPlayer() {
    const portraitExtra = this.isPortraitViewport ? 2.4 : 0;
    const camDist = this.inside ? (this.isPortraitViewport ? 5.2 : 4.4) : (this.isFlying ? 9.4 : 7.4) + portraitExtra;
    const camHeight = (this.isFlying ? 2.8 : 2.3) + (this.isPortraitViewport ? 0.55 : 0);
    const offsetX = Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * camDist;
    const offsetY = Math.sin(this.cameraPitch) * camDist + camHeight;
    const offsetZ = Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * camDist;
    const fwdX = -Math.sin(this.cameraYaw);
    const fwdZ = -Math.cos(this.cameraYaw);
    this.camera.position.set(
      this.playerPos.x + offsetX,
      Math.max(1.2, this.playerPos.y + offsetY),
      this.playerPos.z + offsetZ,
    );
    this.camera.lookAt(
      this.playerPos.x + fwdX * 1.4,
      this.playerPos.y + 1.65,
      this.playerPos.z + fwdZ * 1.4,
    );
  }

  public resetHeroPositionForNewGame() {
    // the story starts at home: inside your apartment, next to the bed
    const apt = this.places.find((p) => p.def.id === 'apartment');
    this.inside = apt ?? null;
    this.heldItems = [];
    this.autoWalk = null;
    if (apt) this.playerPos.set(apt.origin.x - 3, 0, apt.origin.z - 0.4);
    else this.playerPos.set(-19, 0, 15);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = Math.PI / 2;
    this.cameraYaw = this.playerYaw + Math.PI;
    this.cameraPitch = 0.24;
    this.manualLookCooldown = 0;
    this.isFlying = false;
    this.gameOver = false;
    this.clearAllPowerEffects();
    this.recalcDerivedStats(true);
    this.clearQuestEntities();
    this.currentQuestDef = null;
    this.activeQuest = null;
    this.heroRig.root.position.copy(this.playerPos);
    this.heroRig.root.rotation.y = this.playerYaw;
    this.snapCameraBehindPlayer();
    this.syncWaypointBeacon();
    this.city.updateNpcMarkers(this.progression, null);
    this.emitHud();
  }

  public respawnPlayer() {
    this.gameOver = false;
    // Losing a mission resets it: go get stronger and try again
    if (this.activeQuest && !this.activeQuest.completed && this.currentQuestDef?.id !== 'prologue') {
      this.abandonQuest();
    }
    this.clearAllCrimes();
    this.hp = this.maxHp;
    this.energy = this.maxEnergy;
    this.clearAllPowerEffects();
    this.inside = null;
    this.autoWalk = null;
    this.playerPos.set(-19, 0, 15);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = Math.atan2(3, 7);
    this.cameraYaw = this.playerYaw + Math.PI;
    this.cameraPitch = 0.24;
    this.isFlying = false;
    this.invulnTimer = 2.5;
    this.heroRig.root.position.copy(this.playerPos);
    this.heroRig.root.rotation.y = this.playerYaw;
    this.snapCameraBehindPlayer();
    this.callbacks.onEvent('Revived in Old Brick Quarter', 'mission');
    this.emitHud();
  }

  public abandonQuest() {
    this.clearQuestEntities();
    this.currentQuestDef = null;
    this.activeQuest = null;
    this.syncWaypointBeacon();
    this.city.updateNpcMarkers(this.progression, null);
    this.emitHud();
  }

  public setCrimesEnabled(enabled: boolean) {
    this.crimesEnabled = enabled;
    if (!enabled) this.clearAllCrimes();
  }

  /** Scene 0 climax: the Genesis canister blows up in the hero's hands. */
  // ---------------- The Genesis accident (cutscene at the end of the prologue) ----------------
  private cine: {
    t: number;
    beat: number;
    core: THREE.Mesh;
    halo: THREE.Mesh;
    light: THREE.PointLight;
    tendrils: THREE.Mesh[];
    hpTarget: number;
    focus: THREE.Vector3;
    roomLights: { l: THREE.PointLight; c: THREE.Color; i: number }[];
  } | null = null;

  /** Start the lab accident. The App's overlay then calls setAccidentBeat for each line. */
  public startGenesisAccident() {
    this.endGenesisAccident();
    const thorne = this.city.npcs.find((n) => n.def.id === 'npc_thorne');
    const tp = thorne ? thorne.mesh.position : new THREE.Vector3(this.playerPos.x + 2, 0, this.playerPos.z);
    // the parcel floats between you and Thorne
    const focus = new THREE.Vector3((this.playerPos.x * 2 + tp.x) / 3, 1.15, (this.playerPos.z * 2 + tp.z) / 3);
    this.playerYaw = Math.atan2(focus.x - this.playerPos.x, focus.z - this.playerPos.z);
    this.heroRig.root.rotation.y = this.playerYaw;
    this.playerVel.set(0, 0, 0);
    this.autoWalk = null;
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.22, 1),
      new THREE.MeshStandardMaterial({ color: '#7dd3fc', emissive: '#38bdf8', emissiveIntensity: 1.2, roughness: 0.2, metalness: 0.3 }),
    );
    core.position.copy(focus);
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 20, 14),
      new THREE.MeshBasicMaterial({ color: '#0ea5e9', transparent: true, opacity: 0.18, depthWrite: false }),
    );
    halo.position.copy(focus);
    const light = new THREE.PointLight('#38bdf8', 6, 9, 1.5);
    light.position.copy(focus);
    this.scene.add(core, halo, light);
    const roomLights: { l: THREE.PointLight; c: THREE.Color; i: number }[] = [];
    this.inside?.group.traverse((o) => {
      const l = o as THREE.PointLight;
      if (l.isPointLight) roomLights.push({ l, c: l.color.clone(), i: l.intensity });
    });
    this.cine = { t: 0, beat: 0, core, halo, light, tendrils: [], hpTarget: this.hp, focus, roomLights };
    this.setPaused(false);
  }

  public setAccidentBeat(beat: number) {
    const c = this.cine;
    if (!c) return;
    c.beat = beat;
    const { x, z } = this.playerPos;
    if (beat === 2) {
      soundEngine.playTelegraphWarning();
      this.shakeIntensity = 0.25;
    }
    if (beat === 3) soundEngine.playTelegraphWarning();
    if (beat === 4) {
      // the canister cracks: energy ribbons reach for you
      soundEngine.playShatter(1.2);
      soundEngine.playFx('magic');
      for (let i = 0; i < 5; i++) {
        const t = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.1, 1, 6, 1, true),
          new THREE.MeshBasicMaterial({ color: i % 2 ? '#7dd3fc' : '#0284c7', transparent: true, opacity: 0.9, depthWrite: false }),
        );
        this.scene.add(t);
        c.tendrils.push(t);
      }
      this.heroModel?.play('stagger');
      c.hpTarget = this.maxHp * 0.35;
    }
    if (beat === 5) {
      soundEngine.playFx('mind');
      this.heroModel?.play('hit');
      c.hpTarget = Math.max(1, this.maxHp * 0.03);
    }
    if (beat === 6) {
      // the blast
      soundEngine.playShatter(2);
      soundEngine.playFx('crash', 1.4);
      this.shakeIntensity = 1.2;
      this.spawnShockwave(c.focus.x, 0.4, c.focus.z, 12, 0x38bdf8);
      this.spawnShockwave(c.focus.x, 1.2, c.focus.z, 8, 0xf8fafc);
      this.spawnDebrisBurst(c.focus.x, 1.2, c.focus.z, 30, 0x38bdf8);
      this.spawnDebrisBurst(x, 1.2, z, 16, 0xf59e0b);
      this.heroModel?.play('death');
      c.core.visible = false;
      for (const t of c.tendrils) t.visible = false;
      c.light.intensity = 40;
    }
  }

  private setSceneDim(d: number) {
    this.sceneDim = d;
  }

  /** in-game clock for the phone */
  public get clock(): string {
    return this.atmo.clock();
  }

  public endGenesisAccident() {
    const c = this.cine;
    if (!c) return;
    this.scene.remove(c.core, c.halo, c.light);
    for (const t of c.tendrils) this.scene.remove(t);
    for (const r of c.roomLights) {
      r.l.color.copy(r.c);
      r.l.intensity = r.i;
    }
    this.setSceneDim(1);
    this.cine = null;
  }

  private updateCinematic(dt: number) {
    const c = this.cine!;
    c.t += dt;
    const b = c.beat;
    // the core swells and flickers as it destabilises
    const unstable = Math.min(1, b / 5);
    const pulse = 1 + Math.sin(c.t * (4 + unstable * 18)) * (0.08 + unstable * 0.25);
    c.core.scale.setScalar((1 + unstable * 1.4) * pulse);
    c.core.rotation.y += dt * (1 + unstable * 8);
    c.core.rotation.x += dt * 0.7;
    c.halo.scale.setScalar((1 + unstable * 1.3) * pulse);
    (c.halo.material as THREE.MeshBasicMaterial).opacity = 0.18 + unstable * 0.17;
    if (b < 6) c.light.intensity = 4 + unstable * 26 * pulse;
    else c.light.intensity = Math.max(0, c.light.intensity - dt * 30);
    // alarm: room lights flash red, the rest of the room goes dark so the core stands out
    const alarm = b >= 2 && b < 6;
    const wantDim = b >= 1 && b < 6 ? 0.35 : b >= 6 ? 0.6 : 1;
    this.setSceneDim(this.sceneDim + (wantDim - this.sceneDim) * Math.min(1, dt * 2));
    for (const r of c.roomLights) {
      const on = alarm && Math.sin(c.t * 7) > 0;
      if (on) r.l.color.set('#ef4444');
      else r.l.color.copy(r.c);
      r.l.intensity = r.i * (alarm ? (on ? 0.7 : 0.25) : this.sceneDim);
    }
    if (alarm && Math.floor(c.t * 1.1) !== Math.floor((c.t - dt) * 1.1)) soundEngine.playTelegraphWarning();
    this.shakeIntensity = Math.max(this.shakeIntensity, b >= 2 && b < 6 ? 0.08 + (b - 2) * 0.06 : 0);
    // energy ribbons from the core to your chest and hands
    c.tendrils.forEach((t, i) => {
      const end = new THREE.Vector3(
        this.playerPos.x + Math.sin(c.t * 9 + i * 2) * 0.35,
        this.playerPos.y + 0.9 + (i % 3) * 0.35 + Math.sin(c.t * 13 + i) * 0.1,
        this.playerPos.z + Math.cos(c.t * 11 + i) * 0.35,
      );
      const mid = c.focus.clone().add(end).multiplyScalar(0.5);
      t.position.copy(mid);
      t.scale.set(1 + Math.sin(c.t * 20 + i) * 0.4, c.focus.distanceTo(end), 1);
      t.lookAt(end);
      t.rotateX(Math.PI / 2);
    });
    // health drains away
    if (this.hp > c.hpTarget) {
      const before = Math.ceil(this.hp);
      this.hp = Math.max(c.hpTarget, this.hp - this.maxHp * 0.45 * dt);
      if (Math.floor(c.t * 3) !== Math.floor((c.t - dt) * 3)) {
        this.pushDamageTag(this.playerPos.x, this.playerPos.y + 2.1, this.playerPos.z, `${before - Math.ceil(this.hp) || 1}`, 'hit');
      }
    }
    if (this.heroModel && b < 4 && !this.heroModel.busy) this.heroModel.play('idle');
    this.heroModel?.setMotion(Math.hypot(this.playerVel.x, this.playerVel.z));
    this.heroModel?.update(dt);
    this.updateVfx(dt);
    // slow cinematic orbit around you and the core
    const ang = 0.9 + c.t * 0.12;
    const dist = b >= 6 ? 3.2 : 4.4 - Math.min(1.4, b * 0.25);
    const mid = new THREE.Vector3((this.playerPos.x + c.focus.x) / 2, 1.2, (this.playerPos.z + c.focus.z) / 2);
    const shake = this.shakeIntensity * 0.25;
    this.camera.position.set(
      mid.x + Math.sin(this.playerYaw + ang) * dist + (Math.random() - 0.5) * shake,
      (b >= 6 ? 3.6 : 1.9) + (Math.random() - 0.5) * shake,
      mid.z + Math.cos(this.playerYaw + ang) * dist + (Math.random() - 0.5) * shake,
    );
    this.camera.lookAt(mid.x, b >= 6 ? 0.4 : 1.25, mid.z);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.2);
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  public playGenesisAccident() {
    const { x, z } = this.playerPos;
    soundEngine.playShatter(2);
    soundEngine.playUnlock();
    this.shakeIntensity = 1.2;
    this.hitStopTimer = 0.12;
    this.spawnShockwave(x, 0.4, z, 22, 0x38bdf8);
    this.spawnShockwave(x, 1.6, z, 14, 0xf8fafc);
    this.spawnDebrisBurst(x, 1.2, z, 30, 0x38bdf8);
    this.spawnDebrisBurst(x, 1.2, z, 20, 0xf59e0b);
  }

  // =========================================================================
  // INDOOR PLACES, QUEST ITEMS, TAP-TO-WALK
  // =========================================================================

  public get insidePlaceId(): string | null {
    return this.inside?.def.id ?? null;
  }

  /** Enter / Leave button. */
  public useDoor() {
    if (this.isPaused || this.gameOver || !this.doorPrompt) return;
    if (this.doorPrompt.kind === 'leave') this.leavePlace();
    else this.enterPlace(this.doorPrompt.placeId);
  }

  public enterPlace(id: string) {
    const pl = this.places.find((p) => p.def.id === id);
    if (!pl) return;
    this.inside = pl;
    this.isFlying = false;
    this.playerVel.set(0, 0, 0);
    this.playerPos.set(pl.exit.x, 0, pl.exit.z - 0.6);
    this.playerYaw = Math.PI; // face into the room
    this.cameraYaw = 0;
    this.cameraPitch = 0.3;
    this.manualLookCooldown = 0;
    this.heroRig.root.position.copy(this.playerPos);
    this.snapCameraBehindPlayer();
    soundEngine.playDash();
    this.advanceObjectiveWhere((o) => o.targetKind === 'enter_place' && (!o.targetPlaceId || o.targetPlaceId === id));
    this.syncWaypointBeacon();
    this.emitHud();
  }

  public leavePlace() {
    const pl = this.inside;
    if (!pl) return;
    this.inside = null;
    const d = pl.def.door;
    this.playerVel.set(0, 0, 0);
    this.playerPos.set(d.x + Math.sin(d.yaw) * 5, 0, d.z + Math.cos(d.yaw) * 5);
    this.playerYaw = d.yaw;
    // camera at an angle so the wall behind you doesn't squeeze it
    this.cameraYaw = d.yaw + Math.PI + 0.7;
    // finish "leave the building" first, so we aim at the NEXT goal, not the door behind us
    this.advanceObjectiveWhere((o) => o.targetKind === 'leave_place' && (!o.targetPlaceId || o.targetPlaceId === pl.def.id));
    // if there's somewhere to go, look that way
    const goal = this.activeQuest && !this.activeQuest.completed ? this.activeQuest.waypoint : this.storyGuideTarget;
    if (goal) {
      const g = this.resolveOutdoor(goal);
      const gx = g.x - this.playerPos.x;
      const gz = g.z - this.playerPos.z;
      if (Math.hypot(gx, gz) > 3) {
        this.playerYaw = Math.atan2(gx, gz);
        // stay on the street side of the door so the building is never between you and the camera
        const toGoal = Math.atan2(-gx, -gz);
        const diff = Math.atan2(Math.sin(toGoal - d.yaw), Math.cos(toGoal - d.yaw));
        this.cameraYaw = Math.abs(diff) < Math.PI / 2 ? toGoal : d.yaw + Math.PI + Math.sign(diff || 1) * 0.9;
      }
    }
    this.cameraPitch = 0.3;
    this.manualLookCooldown = 0;
    this.heroRig.root.position.copy(this.playerPos);
    this.snapCameraBehindPlayer();
    soundEngine.playDash();
    this.lastDistrictId = '';
    this.syncWaypointBeacon();
    this.emitHud();
  }

  private lastCollateralAt = -99;
  /** Wrecking cars in front of people costs you their trust. */
  private noteCollateral(at: THREE.Vector3) {
    if (this.elapsedTime - this.lastCollateralAt < 4) return;
    const seen = this.city.civilians.some((c) => c.mesh.visible && c.position.distanceTo(at) < 18);
    if (!seen) return;
    this.lastCollateralAt = this.elapsedTime;
    this.callbacks.onReputation({ trust: -1 }, 'collateral');
  }

  /** Voss (or whoever) wins: fade out, wake up somewhere safe, story moves on. */
  private triggerScriptedLoss() {
    const sl = this.scriptedLoss;
    if (!sl) return;
    this.scriptedLoss = null;
    this.clearQuestEntities();
    this.clearAllPowerEffects();
    this.shakeIntensity = 0.6;
    soundEngine.playDash();
    this.callbacks.onScriptedLoss(sl.speaker, sl.lines);
    // wake up at home
    const place = PLACE_INDEX[sl.wakePlaceId];
    if (place) {
      this.enterPlace(place.id);
      const o = this.inside?.origin;
      if (o) this.playerPos.set(o.x - 4.6, 0, o.z - 0.8);
      this.heroRig.root.position.copy(this.playerPos);
      this.snapCameraBehindPlayer();
    }
    this.hp = Math.round(this.maxHp * 0.6);
    this.energy = this.maxEnergy;
    this.invulnTimer = 3;
    this.advanceObjectiveWhere((o) => o.targetKind === 'scripted_loss');
  }

  public useService() {
    if (this.isPaused || this.gameOver || !this.servicePrompt) return;
    this.callbacks.onService(this.servicePrompt.kind);
  }

  /** Sleep or a good meal: full health and energy. */
  public restoreHero() {
    this.hp = this.maxHp;
    this.energy = this.maxEnergy;
    soundEngine.playPickup();
    this.emitHud();
  }

  /** Diner meal: crimes give extra XP for a while. */
  public setWellFed(seconds: number) {
    this.wellFedUntil = this.elapsedTime + seconds;
    this.emitHud();
  }

  /** Three open police cases: one at your level, one harder, one elsewhere. */
  public getCaseOffers(onlyDistrict?: DistrictId): CaseOffer[] {
    const lvl = this.progression.level;
    const all = Object.values(DISTRICTS).filter((d) => !onlyDistrict || d.id === onlyDistrict);
    const sorted = [...all].sort((a, b) => a.minLevel - b.minLevel);
    const fit = sorted.filter((d) => d.minLevel <= lvl).pop() ?? sorted[0];
    const harder = sorted.find((d) => d.minLevel > lvl) ?? fit;
    const others = sorted.filter((d) => d !== fit && d !== harder);
    const third = others.length ? others[Math.floor(Math.random() * others.length)] : fit;
    const picks = onlyDistrict ? [fit, fit, fit] : [fit, harder, third];
    const offers: CaseOffer[] = [];
    for (const d of picks) {
      const spot = this.randomSpotIn(d.id);
      if (!spot) continue;
      const template = pickTemplate(d.id);
      const base = Math.max(d.minLevel, Math.min(d.maxLevel, d === fit ? lvl : d.minLevel));
      const level = Math.min(d.maxLevel, base + (onlyDistrict ? offers.length * 2 : 0));
      const reward = crimeRewards(level);
      const bonus = onlyDistrict ? 2 : 1.5;
      offers.push({
        templateId: template.id,
        title: template.title,
        alert: template.alert,
        districtId: d.id,
        districtName: d.name,
        level,
        xp: Math.round(reward.xp * bonus),
        money: Math.round(reward.money * bonus),
        x: spot.x,
        z: spot.z,
      });
    }
    this.caseOffers = offers;
    return offers;
  }

  /** Take a case: the crime appears where the case says and waits for you. */
  public takeCase(index: number): CaseOffer | null {
    const offer = this.caseOffers[index];
    if (!offer) return null;
    for (let i = this.crimes.length - 1; i >= 0; i--) if (this.crimes[i].tracked && !this.crimes[i].active) this.removeCrime(i, null);
    const template = CRIME_TEMPLATES.find((t) => t.id === offer.templateId) ?? pickTemplate(offer.districtId);
    const reward = crimeRewards(offer.level);
    this.createCrime({ x: offer.x, z: offer.z }, template, offer.level, { tracked: true, bonus: offer.xp / Math.max(1, reward.xp) });
    this.caseOffers = [];
    this.emitHud();
    return offer;
  }

  private randomSpotIn(districtId: DistrictId): { x: number; z: number } | null {
    const r = this.city.worldRadius - 10;
    for (let i = 0; i < 80; i++) {
      const x = (Math.random() * 2 - 1) * r;
      const z = -r + Math.random() * (r + 50);
      if (getDistrictAt(x, z).id !== districtId) continue;
      const pos = this.findSafeSpot(x, z);
      if (getDistrictAt(pos.x, pos.z).id !== districtId) continue;
      if (Math.hypot(pos.x - this.playerPos.x, pos.z - this.playerPos.z) < 40) continue;
      return pos;
    }
    return null;
  }

  /** Where a world point is reachable from here: a room's street door, the exit, or the point itself. */
  private resolveTarget(pt: { x: number; z: number }): { x: number; z: number } {
    const target = placeAt(pt.x, pt.z);
    if (this.inside) {
      if (target && target.id === this.inside.def.id) return pt;
      return this.inside.exit;
    }
    if (target) return { x: target.door.x, z: target.door.z };
    return pt;
  }

  private get activeColliders() {
    return this.inside ? this.inside.colliders : this.city.colliders;
  }

  public hasItem(id: string) {
    return this.heldItems.some((i) => i.id === id);
  }

  /** What the hero can hand this NPC right now (for the Give action). */
  public giveableItemFor(npcId: string): { id: string; name: string } | null {
    const obj = this.activeQuest?.objectives.find(
      (o) => o.targetKind === 'give_npc' && o.targetNpcId === npcId && o.current < o.required && o.item && this.hasItem(o.item),
    );
    if (!obj) return null;
    return this.heldItems.find((i) => i.id === obj.item) ?? null;
  }

  public giveItemToNpc(npcId: string): boolean {
    const item = this.giveableItemFor(npcId);
    if (!item) return false;
    this.heldItems = this.heldItems.filter((i) => i.id !== item.id);
    soundEngine.playPickup();
    this.callbacks.onEvent(`Gave: ${item.name}`, 'mission');
    this.advanceObjectiveWhere((o) => o.targetKind === 'give_npc' && o.targetNpcId === npcId && o.item === item.id);
    this.emitHud();
    return true;
  }

  public notifyPhoneOpened() {
    this.advanceObjectiveWhere((o) => o.targetKind === 'open_phone');
    this.emitHud();
  }

  public notifyPhoneReply(contactId: string) {
    this.advanceObjectiveWhere((o) => o.targetKind === 'phone_reply' && (!o.contactId || o.contactId === contactId));
    this.emitHud();
  }

  public distanceToNpc(npcId: string): number {
    const npc = this.city.npcs.find((n) => n.def.id === npcId);
    if (!npc) return Infinity;
    return Math.hypot(npc.def.position.x - this.playerPos.x, npc.def.position.z - this.playerPos.z);
  }

  /** Walk the hero up to an NPC in the same space, then run `onArrive`. False if they're somewhere else. */
  public walkToNpc(npcId: string, onArrive: () => void): boolean {
    const npc = this.city.npcs.find((n) => n.def.id === npcId);
    if (!npc) return false;
    const npcPlace = placeAt(npc.def.position.x, npc.def.position.z);
    if ((npcPlace?.id ?? null) !== (this.inside?.def.id ?? null)) return false;
    if (this.distanceToNpc(npcId) < 2.6) {
      onArrive();
      return true;
    }
    this.autoWalk = { npcId, onArrive };
    return true;
  }

  /** Static + live data for the phone map. */
  public getMapData(): MapData {
    const r = this.city.worldRadius;
    const doors = this.places.map((p) => ({ x: p.def.door.x, z: p.def.door.z, name: p.def.short, full: p.def.name }));
    const people = this.city.npcs.filter((n) => n.mesh.visible).map((n) => {
      const pos = this.resolveOutdoor(n.def.position);
      return { x: pos.x, z: pos.z, name: n.def.name.replace(/^(Dr\.|Capt\.)\s*/, '').split(' ')[0], main: n.markerMode === 'main' || n.markerMode === 'objective' };
    });
    const target = this.activeQuest && !this.activeQuest.completed ? this.activeQuest.waypoint : this.storyGuideTarget;
    return {
      minX: -r - 8,
      maxX: r + 8,
      minZ: -r - 8,
      maxZ: 96,
      buildings: this.city.colliders
        .filter((b) => b.maxX - b.minX < 60 && b.maxZ - b.minZ < 60)
        .map((b) => ({ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, w: b.maxX - b.minX - 0.7, d: b.maxZ - b.minZ - 0.7 })),
      roads: this.city.roads,
      doors,
      people,
      landmarks: LANDMARKS.map((l) => ({ x: l.x, z: l.z, name: l.name })),
      crimes: this.crimes.map((c) => ({
        x: c.x,
        z: c.z,
        color: DANGER_COLORS[dangerFor(c.level, this.progression.level)],
        tracked: !!c.tracked,
      })),
      objective: target ? this.resolveOutdoor(target) : null,
    };
  }

  private goalDistance(): number | null {
    const target = this.activeQuest && !this.activeQuest.completed ? this.activeQuest.waypoint : this.storyGuideTarget;
    if (!target) return null;
    const t = this.resolveTarget(target);
    let d = Math.hypot(t.x - this.playerPos.x, t.z - this.playerPos.z);
    // inside a room heading out: add the street leg from the door
    if (this.inside && placeAt(target.x, target.z)?.id !== this.inside.def.id) {
      const door = this.inside.def.door;
      const out = this.resolveOutdoor(target);
      d += Math.hypot(out.x - door.x, out.z - door.z);
    }
    return Math.round(d);
  }

  /** Outdoor map position of a point (rooms map to their street door). */
  private resolveOutdoor(pt: { x: number; z: number }) {
    const pl = placeAt(pt.x, pt.z);
    return pl ? { x: pl.door.x, z: pl.door.z } : { x: pt.x, z: pt.z };
  }

  /** Name of the place an NPC is in (for "find them at…" hints). */
  public npcWhereabouts(npcId: string): string | null {
    const npc = this.city.npcs.find((n) => n.def.id === npcId);
    if (!npc) return null;
    return placeAt(npc.def.position.x, npc.def.position.z)?.name ?? getDistrictAt(npc.def.position.x, npc.def.position.z).name;
  }

  private advanceObjectiveWhere(pred: (o: QuestObjectiveState) => boolean) {
    if (!this.activeQuest || this.activeQuest.completed) return;
    let changed = false;
    for (const obj of this.activeQuest.objectives) {
      if (pred(obj) && obj.current < obj.required) {
        obj.current += 1;
        changed = true;
      }
    }
    if (changed) this.checkQuestStepCompletion();
  }

  private tapAt(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    // tapped near an enemy: lock on to it
    let tapped: EnemyEntity | null = null;
    let best = 0.12;
    for (const e of this.enemies) {
      if (!e.alive || e.fleeTo) continue;
      _projVec.set(e.mesh.position.x, e.mesh.position.y + e.height * 0.6, e.mesh.position.z).project(this.camera);
      if (_projVec.z > 1) continue;
      const d = Math.hypot(_projVec.x - ndc.x, (_projVec.y - ndc.y) * (rect.height / rect.width));
      if (d < best) {
        best = d;
        tapped = e;
      }
    }
    if (tapped) {
      this.lockEnabled = true;
      this.setLockTarget(tapped);
      return;
    }
    this.raycaster.setFromCamera(ndc, this.camera);
    const meshes = this.city.npcs.filter((n) => n.mesh.visible).map((n) => n.mesh);
    const hits = this.raycaster.intersectObjects(meshes, true);
    if (!hits.length || hits[0].distance > 40) return;
    let o: THREE.Object3D | null = hits[0].object;
    while (o && !meshes.includes(o as THREE.Group)) o = o.parent;
    const npc = this.city.npcs.find((n) => n.mesh === o);
    if (npc) this.callbacks.onNpcTapped(npc.def.id);
  }

  private updatePlacesAndDoors(dt: number) {
    // TV news loop in any room with a TV you're in
    if (this.inside?.tv) {
      this.tvTimer += dt;
      if (this.tvTimer > 5) {
        this.tvTimer = 0;
        this.tvIndex++;
        drawTv(this.inside.tv, this.tvIndex);
      }
    }
    let service: typeof this.servicePrompt = null;
    if (this.inside) {
      const o = this.inside.origin;
      for (const sv of this.inside.def.services ?? []) {
        if (sv.kind === 'research' && !this.progression.prologueDone) continue;
        if (Math.hypot(o.x + sv.x - this.playerPos.x, o.z + sv.z - this.playerPos.z) < 1.5) {
          const t = this.progression.trust ?? 50;
          const f = this.progression.fear ?? 10;
          const label =
            sv.kind === 'meal' ? `Eat · $${mealPrice(t)}` : sv.kind === 'tip' ? `Pay the informant · $${tipPrice(f)}` : SERVICE_LABELS[sv.kind];
          service = { kind: sv.kind, label };
          break;
        }
      }
    }
    this.servicePrompt = service;
    let prompt: typeof this.doorPrompt = null;
    if (this.inside) {
      if (Math.hypot(this.inside.exit.x - this.playerPos.x, this.inside.exit.z - this.playerPos.z) < 1.9) {
        prompt = { label: 'Leave', kind: 'leave', placeId: this.inside.def.id };
      }
    } else if (this.playerPos.y < 2) {
      for (const pl of this.places) {
        if (Math.hypot(pl.def.door.x - this.playerPos.x, pl.def.door.z - this.playerPos.z) < 2.4) {
          prompt = { label: `Enter ${pl.def.name}`, kind: 'enter', placeId: pl.def.id };
          break;
        }
      }
    }
    this.doorPrompt = prompt;
    for (const pl of this.places) pl.doorMarker.rotation.y = pl.def.door.yaw;
  }

  public startQuest(quest: QuestDefinition, stepIndex = 0) {
    this.clearQuestEntities();
    this.currentQuestDef = quest;
    this.loadQuestStep(quest, stepIndex);
  }

  public completeNpcTalkObjective(npcId: string): boolean {
    if (!this.activeQuest || !this.currentQuestDef || this.activeQuest.completed) return false;
    let changed = false;
    for (const obj of this.activeQuest.objectives) {
      if (obj.targetKind === 'talk_npc' && obj.targetNpcId === npcId && obj.current < obj.required) {
        obj.current = obj.required;
        changed = true;
        if (obj.grantItem && !this.hasItem(obj.grantItem.id)) {
          this.heldItems.push({ ...obj.grantItem });
          soundEngine.playPickup();
          this.callbacks.onEvent(`Got: ${obj.grantItem.name}`, 'mission');
        }
      }
    }
    if (changed) {
      this.checkQuestStepCompletion();
      this.emitHud();
    }
    return changed;
  }

  public triggerAbilityFromHud(slot: 'melee' | 'flare' | 'slam' | 'teleport' | 'mending' | 'dash') {
    if (this.isPaused || this.gameOver) return;
    soundEngine.unlock();
    if (slot === 'melee') this.performMelee();
    else if (slot === 'flare') this.castSlot(0);
    else if (slot === 'slam') this.castSlot(1);
    else if (slot === 'teleport') this.castSlot(2);
    else if (slot === 'mending') this.castSlot(3);
    else if (slot === 'dash') this.performDash();
  }

  public toggleWalk() {
    this.walkMode = !this.walkMode;
    this.emitHud();
  }

  /** Lock button: on/off. Turning it on grabs the nearest enemy right away. */
  public toggleLock() {
    this.lockEnabled = !this.lockEnabled;
    if (!this.lockEnabled) this.setLockTarget(null);
    else this.setLockTarget(this.nearestLockable(18));
    this.emitHud();
  }

  private nearestLockable(range: number, except?: EnemyEntity | null): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bd = range;
    for (const e of this.enemies) {
      if (!e.alive || e === except || e.fleeTo) continue;
      const d = Math.hypot(e.mesh.position.x - this.playerPos.x, e.mesh.position.z - this.playerPos.z);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  private setLockTarget(e: EnemyEntity | null) {
    this.lockTarget = e;
    if (!this.lockRing) {
      this.lockRing = new THREE.Mesh(
        new THREE.RingGeometry(0.9, 1.15, 32),
        new THREE.MeshBasicMaterial({ color: '#f43f5e', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
      );
      this.lockRing.rotation.x = -Math.PI / 2;
      this.scene.add(this.lockRing);
    }
    this.lockRing.visible = !!e;
  }

  /** keep the lock on someone who's still fighting; switch when they drop */
  private updateLockOn(dt: number) {
    let t = this.lockTarget;
    if (t && (!t.alive || Math.hypot(t.mesh.position.x - this.playerPos.x, t.mesh.position.z - this.playerPos.z) > 26)) t = null;
    if (!t && this.lockEnabled && !this.isFlying && !this.inside) t = this.nearestLockable(t === null && this.lockTarget ? 16 : 11, this.lockTarget);
    if (this.isFlying || this.inside) t = null;
    if (t !== this.lockTarget) this.setLockTarget(t);
    if (t && this.lockRing) {
      const s = (t.radius ?? 0.8) * 1.4 + Math.sin(this.elapsedTime * 6) * 0.08;
      this.lockRing.scale.set(s, s, 1);
      this.lockRing.position.set(t.mesh.position.x, 0.08, t.mesh.position.z);
      this.lockRing.rotation.z += dt * 1.5;
    }
  }

  public setVirtualMove(x: number, y: number) {
    this.virtualMoveX = Math.max(-1, Math.min(1, x));
    this.virtualMoveY = Math.max(-1, Math.min(1, y));
  }

  public setVirtualJump(held: boolean) {
    if (held) soundEngine.unlock();
    this.virtualJumpHeld = held;
  }

  public setVirtualDescend(held: boolean) {
    this.virtualDescendHeld = held;
  }

  public setVirtualAttackHold(held: boolean) {
    if (held && !this.isPaused && !this.gameOver) {
      soundEngine.unlock();
      this.performMelee();
    }
    this.virtualAttackHeld = held;
  }

  public toggleFlightFromHud() {
    if (this.isPaused || this.gameOver || this.inside) return;
    soundEngine.unlock();
    this.toggleFlight();
  }

  public dispose() {
    this.disposed = true;
    this.physics?.dispose();
    this.physics = null;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.softwareTimeoutId !== null) clearTimeout(this.softwareTimeoutId);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    this.renderer.domElement.removeEventListener('touchstart', this.onTouchStartBound);
    this.renderer.domElement.removeEventListener('touchmove', this.onTouchMoveBound);
    this.renderer.domElement.removeEventListener('touchend', this.onTouchEndBound);
    this.renderer.domElement.removeEventListener('touchcancel', this.onTouchEndBound);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenuBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.removeEventListener('resize', this.onResizeBound);
    this.pmremEnv.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  // =========================================================================
  // QUEST LOADING & STEP PROGRESSION
  // =========================================================================

  private clearQuestEntities() {
    // Remove boss telegraph rings & enemies belonging to previous mission (keep 2 ambient drones)
    for (const enemy of this.enemies) {
      if (enemy.crimeId !== undefined) continue;
      if (enemy.telegraphRingMesh) {
        this.scene.remove(enemy.telegraphRingMesh);
      }
      this.scene.remove(enemy.mesh);
    }
    this.enemies = this.enemies.filter((e) => e.crimeId !== undefined);

    // Remove previous quest-tagged props (pylons, mission relays, crates)
    for (let i = this.city.props.length - 1; i >= 0; i--) {
      const p = this.city.props[i];
      if (p.questTag) {
        this.city.group.remove(p.mesh);
        this.city.props.splice(i, 1);
      }
    }
  }

  private loadQuestStep(quest: QuestDefinition, stepIndex: number) {
    const step = quest.steps[stepIndex];
    if (!step) return;

    const district = getDistrictAt(step.waypoint.x, step.waypoint.z);
    this.activeQuest = {
      questId: quest.id,
      category: quest.category,
      title: quest.title,
      stepIndex,
      totalSteps: quest.steps.length,
      stepTitle: step.title,
      instruction: step.instruction,
      districtName: district.name,
      waypoint: { ...step.waypoint },
      objectives: step.objectives.map((o) => ({ ...o, current: 0 })),
      completed: false,
      recommendedLevel: quest.recommendedLevel ?? 1,
    };

    this.syncWaypointBeacon();

    if (step.commsOnStart) {
      soundEngine.playCommsChirp();
      this.callbacks.onComms(step.commsOnStart);
    }
    if (step.phoneOnStart) {
      soundEngine.playCommsChirp();
      this.callbacks.onPhoneMessage(step.phoneOnStart.contactId, step.phoneOnStart.texts, step.phoneOnStart.reply ?? null);
    }

    this.scriptedLoss = step.scriptedLoss ? { ...step.scriptedLoss, timer: 0 } : null;

    // Spawn enemies, boss & destructible props for this step
    const plan = step.spawnPlan;
    if (plan) {
      const cx = step.waypoint.x;
      const cz = step.waypoint.z;
      const qLevel = quest.recommendedLevel ?? 1;
      const hpMul = quest.id === 'prologue' ? 0.45 : 1;

      const spawnCluster = (kind: EnemyKind, count: number, minR: number, maxR: number) => {
        for (let i = 0; i < count; i++) {
          const a = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.6;
          const r = minR + Math.random() * (maxR - minR);
          const pos = this.findSafeSpot(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
          this.spawnEnemy(kind, pos.x, pos.z, qLevel, { hpMul });
        }
      };

      if (plan.thief) {
        const pos = this.findSafeSpot(cx + 4, cz - 4);
        const t = this.spawnEnemy('brawler', pos.x, pos.z, 1, { hpMul: 0.05 });
        t.name = 'Bag thief';
        t.fleeTo = plan.thief;
        t.speed = 8.2;
      }
      if (plan.drones) spawnCluster('drone', plan.drones, 5, 13);
      if (plan.brawlers) spawnCluster('brawler', plan.brawlers, 4, 11);
      if (plan.snipers) spawnCluster('sniper', plan.snipers, 10, 17);
      if (plan.enforcers) spawnCluster('enforcer', plan.enforcers, 5, 12);
      if (plan.mechs) spawnCluster('mech', plan.mechs, 6, 12);
      if (plan.boss) {
        const bPos = this.findSafeSpot(cx, cz);
        this.spawnEnemy(plan.boss, bPos.x, bPos.z, plan.bossLevel ?? qLevel);
      }

      const spawnPropRing = (
        kind: 'crate' | 'barrier' | 'relay' | 'pylon',
        count: number,
        dist: number,
      ) => {
        for (let i = 0; i < count; i++) {
          const a = (i / Math.max(1, count)) * Math.PI * 2 + 0.4;
          const pos = this.findSafeSpot(cx + Math.cos(a) * dist, cz + Math.sin(a) * dist);
          this.city.spawnDestructibleProp(kind, pos.x, pos.z, quest.id);
        }
      };

      if (plan.crates) spawnPropRing('crate', plan.crates, 7.5);
      if (plan.barriers) spawnPropRing('barrier', plan.barriers, 9.0);
      if (plan.relays) spawnPropRing('relay', plan.relays, 12.5);
      if (plan.pylons) spawnPropRing('pylon', plan.pylons, 11.5);
    }

    this.city.updateNpcMarkers(this.progression, this.activeQuest);
    this.callbacks.onObjective({
      quest: quest.title,
      step: `Step ${stepIndex + 1} of ${quest.steps.length}`,
      title: step.title,
      text: step.instruction,
    });
    this.emitHud();
  }

  private advanceObjective(kind: QuestTargetKind) {
    if (!this.activeQuest || this.activeQuest.completed) return;
    let changed = false;
    for (const obj of this.activeQuest.objectives) {
      if (obj.targetKind === kind && obj.current < obj.required) {
        obj.current += 1;
        changed = true;
      }
    }
    if (changed) {
      this.checkQuestStepCompletion();
    }
  }

  private checkQuestStepCompletion() {
    if (!this.activeQuest || !this.currentQuestDef || this.activeQuest.completed) return;
    const allDone = this.activeQuest.objectives.every((o) => o.current >= o.required);
    if (!allDone) return;

    const nextIdx = this.activeQuest.stepIndex + 1;
    if (nextIdx < this.currentQuestDef.steps.length) {
      soundEngine.playUnlock();
      this.loadQuestStep(this.currentQuestDef, nextIdx);
    } else {
      this.activeQuest.completed = true;
      const finished = this.currentQuestDef;
      this.currentQuestDef = null;
      this.syncWaypointBeacon();
      soundEngine.playUnlock();
      this.callbacks.onQuestComplete(finished);
      this.city.updateNpcMarkers(this.progression, null);
    }
  }

  private findSafeSpot(x: number, z: number): { x: number; z: number } {
    const R = this.city.worldRadius - 4;
    let sx = Math.max(-R, Math.min(R, x));
    let sz = Math.max(-R, Math.min(54, z));
    for (let attempt = 0; attempt < 8; attempt++) {
      let blocked = false;
      for (const b of this.city.colliders) {
        if (sx >= b.minX - 1.2 && sx <= b.maxX + 1.2 && sz >= b.minZ - 1.2 && sz <= b.maxZ + 1.2) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return { x: sx, z: sz };
      const angle = attempt * 0.9;
      sx = Math.max(-R, Math.min(R, x + Math.cos(angle) * (4 + attempt * 2)));
      sz = Math.max(-R, Math.min(54, z + Math.sin(angle) * (4 + attempt * 2)));
    }
    return { x: sx, z: sz };
  }

  private spawnEnemy(
    kind: EnemyKind,
    x: number,
    z: number,
    level = 1,
    opts: { crimeId?: number; hpMul?: number } = {},
  ): EnemyEntity {
    const enemy = createEnemyEntity(kind, x, z);
    const scale = enemyLevelScale(level);
    enemy.level = level;
    enemy.maxHp = Math.round(enemy.maxHp * scale.hp * (opts.hpMul ?? 1));
    enemy.hp = enemy.maxHp;
    enemy.damage = enemy.damage * scale.damage;
    enemy.rewardXp = Math.max(3, Math.round(enemy.rewardXp * scale.xp));
    enemy.rewardMoney = Math.round(enemy.rewardMoney * 0.5 * (1 + (level - 1) * 0.1));
    if (opts.crimeId !== undefined) {
      enemy.crimeId = opts.crimeId;
      enemy.idleBeyond = 34;
    }
    const file = this.enemyModelFor(enemy);
    if (enemy.kind === 'brawler' && file === 'enemies/thug') enemy.name = 'Street Thug';
    if (enemy.kind === 'brawler' && file === 'enemies/mobster') enemy.name = 'Velvet Mobster';
    attachEnemyModel(enemy, file, enemy.keepParts ?? []);
    const tag = makeLabelSprite(
      `Lv ${level}`,
      DANGER_COLORS[dangerFor(level, this.progression.level)],
    );
    tag.scale.set(1.5, 0.375, 1);
    tag.position.set(0, enemy.height + 1.05, 0);
    enemy.mesh.add(tag);
    if (enemy.isBoss) {
      // Create reusable red ground danger telegraph ring in world space
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.15, 1.0, 28),
        new THREE.MeshBasicMaterial({
          color: '#ef4444',
          transparent: true,
          opacity: 0.48,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.12, z);
      ring.visible = false;
      this.scene.add(ring);
      enemy.telegraphRingMesh = ring;
    }
    this.scene.add(enemy.mesh);
    this.enemies.push(enemy);
    return enemy;
  }

  /** Swap the procedural pedestrians, story cast and shop staff for Astra's people. */
  private attachPeopleModels() {
    this.city.civilians.forEach((civ, i) => {
      if (civ.model) return;
      civ.model = attachPerson(civ.mesh, CIV_FILES[i % CIV_FILES.length], 1.62 + ((i * 7) % 5) * 0.05);
    });
    for (const npc of this.city.npcs) {
      const file = NPC_MODEL[npc.def.id];
      if (!file || npc.model) continue;
      npc.model = attachPerson(npc.mesh, file, 1.8, [npc.markerGroup]);
    }
    const LOOK_FILE: Record<string, string> = { clerk: 'clerk', officer: 'officer', scientist: 'civ_04', patron: 'civ_06' };
    let n = 0;
    for (const pl of this.places) {
      for (const p of pl.people) {
        const file = p.look === 'patron' ? CIV_FILES[(n++ * 3) % CIV_FILES.length] : LOOK_FILE[p.look] ?? 'civ_01';
        const pm = attachPerson(p.root, file, 1.75, p.keep);
        if (pm) this.decorPeople.push(pm);
      }
    }
  }

  /** Which of Astra's models an enemy uses (brawlers change look by district). */
  private enemyModelFor(e: EnemyEntity): EnemyModelFile {
    switch (e.kind) {
      case 'brawler': {
        const d = getDistrictAt(e.mesh.position.x, e.mesh.position.z).id;
        if (this.currentQuestDef?.id === 'prologue' || d === 'brick_quarter' || d === 'meridian_green') return 'enemies/thug';
        if (d === 'velvet_row') return 'enemies/mobster';
        return 'enemies/brawler';
      }
      case 'boss_sledge':
        return 'bosses/sledge';
      case 'boss_krell':
        return 'bosses/krell';
      case 'boss_voss':
        return e.phase >= 3 ? 'bosses/voss_apex' : 'bosses/voss';
      default:
        return `enemies/${e.kind}` as EnemyModelFile;
    }
  }

  /** Defeated enemies with a model fall down before vanishing. */
  private updateDyingEnemies(dt: number) {
    for (let i = this.dyingEnemies.length - 1; i >= 0; i--) {
      const d = this.dyingEnemies[i];
      d.t -= dt;
      updateEnemyModel(d.e, dt);
      if (d.t < 0.4) d.e.mesh.position.y -= dt * 1.2;
      if (d.t <= 0) {
        this.scene.remove(d.e.mesh);
        this.dyingEnemies.splice(i, 1);
      }
    }
  }

  // =========================================================================
  // HERO STATS & VISUAL REBUILD
  // =========================================================================

  private recalcDerivedStats(resetVitals: boolean) {
    const p = this.kit.passives;
    this.maxHp = 150 + p.hpBonus + (this.progression.level - 1) * 12;
    this.maxEnergy = 100 + p.energyBonus + (this.progression.level - 1) * 6;
    if (resetVitals) {
      this.hp = this.maxHp;
      this.energy = this.maxEnergy;
    } else {
      this.hp = Math.min(this.hp, this.maxHp);
      this.energy = Math.min(this.energy, this.maxEnergy);
    }
  }

  private rebuildHeroMesh() {
    if (this.heroRig) {
      this.scene.remove(this.heroRig.root);
    }
    this.heroRig = buildHeroRig(
      visualRanks(this.progression),
      this.progression.equippedCosmetics,
      this.progression.heroProfile,
    );
    this.heroRig.root.position.copy(this.playerPos);
    this.heroRig.root.rotation.y = this.playerYaw;
    this.scene.add(this.heroRig.root);
    this.attachHeroModel();
  }

  /** Swap the procedural body for Astra's rigged model once its file has loaded. */
  private attachHeroModel() {
    this.heroModel?.dispose();
    this.heroModel = null;
    const prof = this.progression.heroProfile;
    const build = prof.build ?? 'athletic';
    if (!isHeroModelReady(build)) {
      void preloadHeroModels(build).then((ok) => {
        if (ok && !this.disposed && (this.progression.heroProfile.build ?? 'athletic') === build) this.rebuildHeroMesh();
      });
      return;
    }
    const cos = this.progression.equippedCosmetics;
    const suit = COSMETIC_CATALOG.find((c) => c.id === cos.suit) ?? COSMETIC_CATALOG[0];
    const aura = COSMETIC_CATALOG.find((c) => c.id === cos.aura);
    const powered = this.progression.prologueDone && (this.progression.powers?.tomes.length ?? 0) > 0;
    const uniform = prof.uniform ?? 'classic';
    const cols = uniformColors(uniform, prof.suitColor ?? suit.primaryColor, prof.trimColor ?? suit.secondaryColor);
    const model = new HeroModel({
      build,
      uniform,
      mask: !!prof.mask,
      cloak: !!prof.cloak,
      primary: cols.primary,
      secondary: cols.secondary,
      accent: prof.starterAccent,
      skin: prof.skinTone,
      hair: prof.hairColor,
      powered,
      attachments: heroAttachments(this.progression) as AttachmentId[],
    });
    // hide the procedural body, keep the ground shadow
    for (const child of this.heroRig.root.children) {
      const isShadow = (child as THREE.Mesh).isMesh && (child as THREE.Mesh).geometry?.type === 'CircleGeometry';
      if (!isShadow) child.visible = false;
    }
    this.heroRig.root.add(model.root);
    this.heroModel = model;
  }

  private animateHeroModel(dt: number) {
    const m = this.heroModel;
    if (!m) return;
    const speed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const landed = this.isGrounded && !this.wasGrounded;
    this.wasGrounded = this.isGrounded;
    if (this.gameOver) {
      if (m.playing !== 'death') m.play('death');
    } else if (this.castAnim) {
      m.play(this.castAnim, 1.4, 0.08);
      this.castAnim = null;
    } else if (this.punchAnimTimer > 0.2 && !m.busy) {
      m.play(`punch_${Math.max(1, Math.min(3, this.comboCount))}` as HeroAnim, 1.5, 0.06);
    } else if (this.dashTimer > 0 && !m.busy) {
      m.play(this.chargeState ? 'sprint' : 'dodge', 1.6, 0.06);
    } else if (!m.busy) {
      if (this.isFlying) m.play(speed > 3 ? 'fly_fwd' : 'fly_idle', 1, 0.25);
      else if (this.diveSpec) m.play('fall', 1.5);
      else if (!this.isGrounded) {
        const hovering = this.kit.passives.doubleJump && (this.keys.has('Space') || this.virtualJumpHeld) && this.playerVel.y <= 0.5;
        m.play(hovering ? 'glide' : this.playerVel.y > 0 ? 'jump' : 'fall', 1, 0.2);
      } else if (landed) m.play('land', 1.6, 0.05);
      else if (speed > 15) m.play('sprint', speed / 18, 0.2);
      else if (speed > 6.5) m.play('run', (speed / 11) * (this.lockTarget && this.lockMoveDir < 0 ? -1 : 1), 0.2);
      else if (speed > 0.6) m.play('walk', Math.max(0.6, speed / 4) * (this.lockTarget && this.lockMoveDir < 0 ? -1 : 1), 0.2);
      else m.play('idle', 1, 0.3);
    }
    m.update(dt);
  }

  // =========================================================================
  // INPUT HANDLERS
  // =========================================================================

  private handlePointerLockChange() {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  }

  private handleResize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);
    this.isPortraitViewport = aspect < 0.85;
    this.camera.fov = this.isPortraitViewport ? 72 : 60;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private handleTouchStart(e: TouchEvent) {
    if (this.isPaused || this.gameOver) return;
    soundEngine.unlock();
    if (this.lookTouchId !== null) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    this.lookTouchId = touch.identifier;
    this.lastLookTouchX = touch.clientX;
    this.lastLookTouchY = touch.clientY;
    this.lookTouchStart = { x: touch.clientX, y: touch.clientY, t: performance.now(), moved: 0 };
  }

  private handleTouchMove(e: TouchEvent) {
    if (this.isPaused || this.gameOver || this.lookTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.lookTouchId) {
        e.preventDefault();
        const dx = t.clientX - this.lastLookTouchX;
        const dy = t.clientY - this.lastLookTouchY;
        this.lookTouchStart.moved += Math.abs(dx) + Math.abs(dy);
        this.lastLookTouchX = t.clientX;
        this.lastLookTouchY = t.clientY;
        this.cameraYaw -= dx * 0.0055;
        this.cameraPitch = Math.max(
          -0.25,
          Math.min(1.05, this.cameraPitch + dy * 0.0044),
        );
        this.manualLookCooldown = 1.25;
        break;
      }
    }
  }

  private handleTouchEnd(e: TouchEvent) {
    if (this.lookTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.lookTouchId) {
        this.lookTouchId = null;
        const st = this.lookTouchStart;
        if (st.moved < 12 && performance.now() - st.t < 350 && !this.isPaused) this.tapAt(st.x, st.y);
        break;
      }
    }
  }

  private handleKeyDown(e: KeyboardEvent) {
    const code = e.code;

    // Allow hotkeys to open/close modals even when paused
    if (code === 'KeyK') {
      this.callbacks.onToggleModal('skills');
      return;
    }
    if (code === 'KeyB') {
      this.callbacks.onToggleModal('shop');
      return;
    }
    if (code === 'KeyM') {
      this.callbacks.onToggleModal('missions');
      return;
    }
    if (code === 'KeyP') {
      this.callbacks.onToggleModal('phone');
      return;
    }

    if (this.isPaused || this.gameOver) return;
    soundEngine.unlock();

    this.keys.add(code);

    if (code === 'KeyT' && this.nearbyNpc) {
      this.callbacks.onNpcTapped(this.nearbyNpc.npcId);
      return;
    }
    if ((code === 'KeyG' || code === 'Enter') && !this.doorPrompt && this.servicePrompt) {
      this.useService();
      return;
    }
    if ((code === 'KeyG' || code === 'Enter') && this.doorPrompt) {
      this.useDoor();
      return;
    }
    if (code === 'KeyE') {
      this.castSlot(0);
    } else if (code === 'KeyQ') {
      this.castSlot(1);
    } else if (code === 'KeyC') {
      this.castSlot(2);
    } else if (code === 'KeyR') {
      this.castSlot(3);
    } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this.performDash();
    } else if (code === 'KeyF') {
      this.toggleFlight();
    }
  }

  private handleKeyUp(e: KeyboardEvent) {
    this.keys.delete(e.code);
  }

  private handleMouseMove(e: MouseEvent) {
    if (this.isPaused || !this.pointerLocked) return;
    this.cameraYaw -= e.movementX * 0.0026;
    this.cameraPitch = Math.max(
      -0.25,
      Math.min(1.05, this.cameraPitch + e.movementY * 0.0022),
    );
    this.manualLookCooldown = 1.25;
  }

  private handleMouseDown(e: MouseEvent) {
    if (this.isPaused || this.gameOver) return;
    soundEngine.unlock();
    if (!this.pointerLocked) {
      this.tapAt(e.clientX, e.clientY);
      this.requestPointerLock();
      return;
    }
    if (e.button === 0) {
      this.isMouseDownLeft = true;
      this.performMelee();
    } else if (e.button === 2) {
      this.castSlot(0);
    }
  }

  private handleMouseUp(e: MouseEvent) {
    if (e.button === 0) {
      this.isMouseDownLeft = false;
    }
  }

  // =========================================================================
  // TOME POWERS: generic executor for every active in the kit
  // =========================================================================

  private getAimDirection(out: THREE.Vector3): THREE.Vector3 {
    this.camera.getWorldDirection(out);
    return out.normalize();
  }

  private flatAim(): THREE.Vector3 {
    return new THREE.Vector3(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
  }

  private canHitEnemy(e: EnemyEntity): boolean {
    return e.alive && e.st.banish <= 0 && e.st.turned <= 0;
  }

  /** Soft lock-on: best enemy in front of the camera within range. */
  private findTargets(range: number, count: number, from = this.playerPos): EnemyEntity[] {
    const aim = this.flatAim();
    const scored: { e: EnemyEntity; s: number }[] = [];
    for (const e of this.enemies) {
      if (!this.canHitEnemy(e)) continue;
      const dx = e.mesh.position.x - from.x;
      const dz = e.mesh.position.z - from.z;
      const d = Math.hypot(dx, dz);
      if (d > range) continue;
      const dot = d > 0.01 ? (dx * aim.x + dz * aim.z) / d : 1;
      if (dot < 0.35 && d > 4) continue;
      scored.push({ e, s: d * (1.7 - dot) });
    }
    scored.sort((a, b) => a.s - b.s);
    return scored.slice(0, count).map((x) => x.e);
  }

  private outDmgMul(): number {
    let m = this.buff?.spec.buff?.dmgMul ?? 1;
    if (this.reactorTimer > 0) m *= 1.5;
    return m;
  }

  private castSlot(slot: number) {
    if (this.isPaused || this.gameOver) return;
    const id = this.progression.powers?.loadout?.[slot];
    if (!id) {
      this.callbacks.onEvent(this.progression.prologueDone ? 'Empty slot · equip a power in Powers' : 'No powers yet', 'alert');
      return;
    }
    const a = this.kit.actives[id];
    if (a) this.castActive(a);
  }

  private castActive(a: ActiveSpec) {
    const cdLeft = this.abilityCd[a.id] ?? 0;
    const charges = this.abilityCharges[a.id] ?? a.charges;
    if (a.charges > 1 ? charges <= 0 : cdLeft > 0) return;
    const free = this.reactorTimer > 0;
    const cost = free ? 0 : a.cost;
    if (this.energy < cost) {
      this.callbacks.onEvent('Low energy', 'alert');
      return;
    }
    // Invalid casts (no target, blocked destination) cost nothing
    if (!this.executeActive(a)) return;
    const animFor: Record<string, HeroAnim> = { bolt: 'cast_flare', nova: a.heavy ? 'slam' : 'cast_flare', blink: 'teleport', gate: 'teleport', heal: 'cast_heal', shield: 'cast_heal', buff: 'cast_heal', throw: 'throw', command: 'cast_flare', zone: 'cast_heal', dive: 'jump', charge: 'sprint' };
    const fxByTome: Partial<Record<string, FxName>> = {
      fire: 'fire', frost: 'frost', water: 'water', lightning: 'magic', earth: 'crash', storms: 'water', energy: 'magic', space: 'magic', telekinesis: 'mind', domination: 'mind',
    };
    const fx = fxByTome[a.tome];
    if (fx) soundEngine.playFx(fx, 0.8);
    if (a.cone && a.tome === 'might') this.castAnim = 'punch_3';
    else this.castAnim = animFor[a.kind] ?? null;
    this.energy -= cost;
    if (a.charges > 1) {
      this.abilityCharges[a.id] = charges - 1;
      if (cdLeft <= 0) this.abilityCd[a.id] = a.cd;
    } else {
      this.abilityCd[a.id] = a.cd;
    }
  }

  private executeActive(a: ActiveSpec): boolean {
    switch (a.kind) {
      case 'bolt':
        return this.castBolt(a);
      case 'nova':
        return this.castNova(a);
      case 'blink':
        return this.castBlink(a);
      case 'heal':
        return this.castHeal(a);
      case 'shield':
        return this.castShield(a);
      case 'buff':
        return this.castBuff(a);
      case 'throw':
        return this.castThrow(a);
      case 'command':
        return this.castCommand(a);
      case 'zone':
        return this.castZone(a);
      case 'dive':
        return this.castDive(a);
      case 'charge':
        return this.castCharge(a);
      case 'gate':
        return this.castGate(a);
    }
    return false;
  }

  private invalidCast(text: string): false {
    this.pushDamageTag(this.playerPos.x, this.playerPos.y + 2.4, this.playerPos.z, text, 'shield');
    return false;
  }

  private colorNum(css: string): number {
    return new THREE.Color(css).getHex();
  }

  // ---- bolts -------------------------------------------------------------

  private castBolt(a: ActiveSpec): boolean {
    const targets = this.findTargets(46, Math.max(1, a.count));
    const origin = new THREE.Vector3(this.playerPos.x, this.playerPos.y + 1.45, this.playerPos.z);
    const baseDir = new THREE.Vector3();
    if (targets[0]) {
      baseDir.set(
        targets[0].mesh.position.x - origin.x,
        targets[0].mesh.position.y + targets[0].height * 0.55 - origin.y,
        targets[0].mesh.position.z - origin.z,
      ).normalize();
    } else {
      this.getAimDirection(baseDir);
    }
    this.playerYaw = Math.atan2(baseDir.x, baseDir.z);
    const color = this.colorNum(a.color);
    soundEngine.playPlasma(a.count > 2 || a.splash > 0);
    for (let i = 0; i < a.count; i++) {
      const off = a.count > 1 ? (i - (a.count - 1) / 2) * a.spread : 0;
      const dir = baseDir.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, off);
      const size = a.splash > 0 ? 0.36 : a.tome === 'frost' ? 0.2 : 0.26;
      const geo = a.tome === 'frost' ? new THREE.ConeGeometry(size * 0.7, size * 3, 6) : new THREE.IcosahedronGeometry(size, 1);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
      if (a.tome === 'frost') mesh.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, dir);
      mesh.position.copy(origin).addScaledVector(dir, 1.0);
      this.scene.add(mesh);
      this.projectiles.push({
        mesh,
        velocity: dir.multiplyScalar(a.speed),
        fromPlayer: true,
        damage: a.dmg * a.potency,
        splashRadius: a.splash,
        applyBurnDps: 0,
        life: a.homing ? 2.6 : 1.8,
        spec: a,
        homingTarget: a.homing ? targets[i % Math.max(1, targets.length)] ?? null : null,
        pierceLeft: a.pierce,
        hitIds: new Set(),
      });
    }
    return true;
  }

  // ---- area bursts ---------------------------------------------------------

  private castNova(a: ActiveSpec): boolean {
    let dmg = a.dmg * a.potency;
    if (a.special === 'discharge') {
      if (this.charge < 10) return this.invalidCast('NO CHARGE STORED');
      dmg = this.charge * 2.5 * a.potency;
      this.charge = 0;
    }
    const aim = this.flatAim();
    if (a.cone) this.playerYaw = Math.atan2(aim.x, aim.z);
    const color = this.colorNum(a.color);
    const cx = this.playerPos.x;
    const cz = this.playerPos.z;
    if (a.cone) {
      const steps = Math.max(1, Math.round(a.radius / 3));
      for (let s = 1; s <= steps; s++) {
        const d = (s / steps) * a.radius * 0.8;
        this.spawnShockwave(cx + aim.x * d, this.playerPos.y + 1, cz + aim.z * d, 1.2 + d * 0.35, color);
      }
      this.punchAnimTimer = 0.24;
    } else {
      this.spawnShockwave(cx, this.playerPos.y + 0.2, cz, a.radius, color);
      if (a.radius > 10) this.spawnShockwave(cx, this.playerPos.y + 0.4, cz, a.radius * 0.6, 0xffffff);
    }
    if (a.cone) {
      const d = a.radius * 0.5;
      this.physicsImpact(cx + aim.x * d, this.playerPos.y, cz + aim.z * d, a.radius * 0.6, a.heavy ? 14 : 8);
    } else {
      this.physicsImpact(cx, this.playerPos.y, cz, a.radius, a.heavy || a.radius > 9 ? 16 : 8);
    }
    if (a.heavy || a.radius > 9) {
      soundEngine.playShatter(a.radius > 10 ? 1.4 : 1.1);
      this.shakeIntensity = Math.max(this.shakeIntensity, a.radius > 10 ? 0.5 : 0.28);
      this.hitStopTimer = 0.03;
    } else {
      soundEngine.playDash();
    }
    const grounded = this.playerPos.y < 1.75;
    let hits = 0;
    for (const e of this.enemies) {
      if (!this.canHitEnemy(e)) continue;
      if (e.kind === 'drone' && a.heavy && grounded) continue;
      const dx = e.mesh.position.x - cx;
      const dz = e.mesh.position.z - cz;
      const dist = Math.hypot(dx, dz);
      if (dist > a.radius + e.radius) continue;
      if (a.cone && dist > 2.2 && (dx * aim.x + dz * aim.z) / dist < 0.5) continue;
      const nx = dist > 0.01 ? dx / dist : aim.x;
      const nz = dist > 0.01 ? dz / dist : aim.z;
      hits++;
      this.damageEnemy(e, dmg, a.heavy || dmg > 120, a.heavy, 0, nx * a.knock, nz * a.knock, {
        heavy: a.heavy,
        status: a.status,
        magic: a.tome === 'energy',
        fire: a.tome === 'fire',
      });
    }
    if (a.heavy || a.tome === 'might') {
      for (const prop of this.city.props) {
        if (prop.destroyed) continue;
        const dx = prop.position.x - cx;
        const dz = prop.position.z - cz;
        const dist = Math.hypot(dx, dz);
        if (dist > a.radius + prop.radius) continue;
        if (a.cone && dist > 2.2 && (dx * aim.x + dz * aim.z) / dist < 0.5) continue;
        this.damageProp(prop, dmg * 1.3 * this.kit.passives.propMul);
      }
    }
    if (a.id === 'tidal' || a.id === 'mass_freeze' || a.id === 'nova' || a.id === 'inferno' || a.id === 'lockdown') {
      this.callbacks.onEvent(`${a.name}${hits ? ` · ${hits} hit` : ''}`, 'skill');
    }
    return true;
  }

  // ---- movement powers -----------------------------------------------------

  private isInsideBuilding(x: number, y: number, z: number): boolean {
    for (const b of this.city.colliders) {
      if (x >= b.minX - 0.5 && x <= b.maxX + 0.5 && z >= b.minZ - 0.5 && z <= b.maxZ + 0.5 && y < b.height) return true;
    }
    return false;
  }

  /** Walks along a ray and returns the farthest legal spot (never inside walls or outside the map). */
  private safeDestination(dir: THREE.Vector3, range: number): THREE.Vector3 {
    const out = this.playerPos.clone();
    const steps = Math.max(8, Math.ceil(range / 1.2));
    for (let s = 1; s <= steps; s++) {
      const t = (s / steps) * range;
      const nx = this.playerPos.x + dir.x * t;
      const ny = Math.max(0, Math.min(48, this.playerPos.y + dir.y * t));
      const nz = this.playerPos.z + dir.z * t;
      if (Math.abs(nx) > this.city.worldRadius - 1 || nz < -this.city.worldRadius + 1 || nz > 63) break;
      if (this.isInsideBuilding(nx, ny, nz)) break;
      out.set(nx, ny, nz);
    }
    return out;
  }

  private castBlink(a: ActiveSpec): boolean {
    this.playerYaw = this.cameraYaw + Math.PI;
    const dir = this.getAimDirection(new THREE.Vector3());
    if (!this.isFlying) {
      dir.y = Math.max(0, dir.y * 0.35);
      dir.normalize();
    }
    const dest = this.safeDestination(dir, a.range);
    if (dest.distanceTo(this.playerPos) < 1.5) return this.invalidCast('BLOCKED');
    this.spawnShockwave(this.playerPos.x, this.playerPos.y + 1, this.playerPos.z, 3.2, 0x818cf8);
    this.playerPos.copy(dest);
    if (this.playerPos.y > 0.2) this.isGrounded = false;
    this.invulnTimer = Math.max(this.invulnTimer, this.kit.passives.phaseEscape ? 1.5 : 0.45);
    soundEngine.playTeleport();
    this.spawnShockwave(dest.x, dest.y + 1, dest.z, 4.2, this.colorNum(a.color));
    if (this.kit.passives.phaseEscape) this.clearEnemyShotsNear(this.playerPos, 9);
    if (this.kit.passives.blinkShock) {
      this.spawnShockwave(dest.x, dest.y + 0.4, dest.z, 6.5, 0x38bdf8);
      for (const e of this.enemies) {
        if (!this.canHitEnemy(e)) continue;
        if (Math.hypot(e.mesh.position.x - dest.x, e.mesh.position.z - dest.z) <= 6.5 + e.radius) {
          this.damageEnemy(e, 60 * a.potency, false, true, 0, 0, 0, { status: { stun: 1 } });
        }
      }
    }
    return true;
  }

  private castGate(a: ActiveSpec): boolean {
    const p = this.kit.passives;
    if (!this.gateAnchor) {
      this.gateAnchor = this.playerPos.clone();
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.3, 0.12, 8, 28),
        new THREE.MeshBasicMaterial({ color: this.colorNum(a.color), transparent: true, opacity: 0.85 }),
      );
      ring.position.set(this.playerPos.x, this.playerPos.y + 1.4, this.playerPos.z);
      this.scene.add(ring);
      this.gateMesh = ring;
      soundEngine.playTeleport();
      this.callbacks.onEvent('Portal placed · tap again to return', 'skill');
      return true;
    }
    if (this.gateAnchor.distanceTo(this.playerPos) > a.range) return this.invalidCast('PORTAL TOO FAR');
    const from = this.playerPos.clone();
    this.spawnShockwave(from.x, from.y + 1, from.z, 3.5, this.colorNum(a.color));
    this.playerPos.copy(this.gateAnchor);
    this.playerVel.set(0, 0, 0);
    this.isGrounded = this.playerPos.y < 0.2;
    soundEngine.playTeleport();
    if (p.gateHeal) {
      const heal = Math.round(this.maxHp * 0.15);
      this.hp = Math.min(this.maxHp, this.hp + heal);
      this.pushDamageTag(this.playerPos.x, this.playerPos.y + 2.3, this.playerPos.z, `+${heal} HP`, 'heal');
    }
    if (p.gateBlast) {
      for (const c of [from, this.playerPos]) {
        this.spawnShockwave(c.x, c.y + 0.4, c.z, 6, this.colorNum(a.color));
        for (const e of this.enemies) {
          if (this.canHitEnemy(e) && Math.hypot(e.mesh.position.x - c.x, e.mesh.position.z - c.z) <= 6 + e.radius) {
            this.damageEnemy(e, 70 * a.potency, true, true, 0, 0, 0, { magic: true });
          }
        }
      }
    }
    if (p.gateHaste) {
      this.invulnTimer = Math.max(this.invulnTimer, 1);
      this.hasteTimer = 4;
    }
    if (this.gateMesh) this.scene.remove(this.gateMesh);
    this.gateMesh = null;
    this.gateAnchor = null;
    return true;
  }

  private castDive(a: ActiveSpec): boolean {
    if (this.isGrounded && !this.isFlying) {
      this.playerVel.y = 21;
      this.isGrounded = false;
      this.pendingDive = { spec: a, t: 0.5 };
    } else {
      this.startDive(a);
    }
    soundEngine.playDash();
    return true;
  }

  private startDive(a: ActiveSpec) {
    this.isFlying = false;
    this.diveSpec = a;
    this.diveStartY = this.playerPos.y;
    this.playerVel.y = -40;
    const t = this.findTargets(18, 1)[0];
    if (t) {
      const dx = t.mesh.position.x - this.playerPos.x;
      const dz = t.mesh.position.z - this.playerPos.z;
      const d = Math.hypot(dx, dz) || 1;
      const sp = Math.min(30, d * 2.2);
      this.playerVel.x = (dx / d) * sp;
      this.playerVel.z = (dz / d) * sp;
    }
  }

  private diveImpact() {
    const a = this.diveSpec;
    this.diveSpec = null;
    if (!a) return;
    const fall = Math.max(0, this.diveStartY - this.playerPos.y);
    const spec: ActiveSpec = { ...a, status: { ...a.status } };
    if (this.kit.passives.meteorSlam) {
      const slam = this.kit.actives['ground_slam'];
      const scale = 1 + Math.min(1, fall / 20);
      spec.radius = Math.max(spec.radius, (slam?.radius ?? 9) * scale);
      spec.dmg += (slam?.dmg ?? 90);
      spec.status = { ...spec.status, ...(slam?.status ?? {}) };
      this.callbacks.onEvent(`METEOR SLAM x${scale.toFixed(1)}`, 'skill');
      this.spawnShockwave(this.playerPos.x, this.playerPos.y + 0.3, this.playerPos.z, spec.radius * 0.6, 0xa855f7);
    }
    spec.cone = false;
    spec.cost = 0;
    this.castNova(spec);
    this.hitStopTimer = 0.05;
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
  }

  private castCharge(a: ActiveSpec): boolean {
    const aim = this.flatAim();
    this.dashDir.copy(aim);
    this.playerYaw = Math.atan2(aim.x, aim.z);
    this.chargeState = { spec: a, hit: new Set() };
    this.dashTimer = a.range / 32;
    this.invulnTimer = Math.max(this.invulnTimer, this.dashTimer + 0.15);
    soundEngine.playDash();
    this.spawnShockwave(this.playerPos.x, this.playerPos.y + 1, this.playerPos.z, 2.4, this.colorNum(a.color));
    return true;
  }

  // ---- self powers ----------------------------------------------------------

  private castHeal(a: ActiveSpec): boolean {
    if (this.hp >= this.maxHp && a.regen <= 0) return this.invalidCast('ALREADY FULL HP');
    const heal = Math.round(a.heal * a.potency);
    this.hp = Math.min(this.maxHp, this.hp + heal);
    if (a.regen > 0) {
      this.regenRate = a.regen * a.potency;
      this.regenTimer = a.duration;
    }
    soundEngine.playShield();
    this.spawnShockwave(this.playerPos.x, this.playerPos.y + 0.5, this.playerPos.z, 4.5, this.colorNum(a.color));
    this.pushDamageTag(this.playerPos.x, this.playerPos.y + 2.3, this.playerPos.z, `+${heal} HP`, 'heal');
    for (const civ of this.city.civilians) {
      if (civ.position.distanceTo(this.playerPos) < 14 && Math.random() < cheerChance(this.progression.trust ?? 50)) civ.cheerTimer = 2.4;
    }
    return true;
  }

  private castShield(a: ActiveSpec): boolean {
    this.shieldMax = Math.round(a.shield * a.potency);
    this.shieldHp = this.shieldMax;
    this.shieldTimer = a.duration;
    this.shieldSource = a.id;
    if (!this.shieldMesh) {
      this.shieldMesh = new THREE.Mesh(
        new THREE.SphereGeometry(1.5, 20, 14),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }),
      );
      this.scene.add(this.shieldMesh);
    }
    (this.shieldMesh.material as THREE.MeshBasicMaterial).color.set(a.color);
    this.shieldMesh.visible = true;
    soundEngine.playShield();
    this.pushDamageTag(this.playerPos.x, this.playerPos.y + 2.4, this.playerPos.z, `SHIELD ${this.shieldMax}`, 'shield');
    return true;
  }

  private castBuff(a: ActiveSpec): boolean {
    // One stance-like form at a time
    this.buff = { spec: a, t: a.duration };
    soundEngine.playUnlock();
    this.spawnShockwave(this.playerPos.x, this.playerPos.y + 0.3, this.playerPos.z, 6, this.colorNum(a.color));
    this.spawnShockwave(this.playerPos.x, this.playerPos.y + 1.2, this.playerPos.z, 3.5, 0xffffff);
    this.callbacks.onEvent(`${a.name} · ${a.duration}s`, 'skill');
    return true;
  }

  // ---- objects ---------------------------------------------------------------

  private isLiftable(prop: DestructibleProp): boolean {
    const lc = this.kit.passives.liftClass;
    if (prop.kind === 'pylon' || prop.kind === 'relay') return false;
    if (prop.kind === 'crate' || prop.kind === 'lamp' || prop.kind === 'hydrant') return lc >= 1;
    return lc >= 2; // barriers and cars
  }

  private castThrow(a: ActiveSpec): boolean {
    const candidates = this.city.props
      .filter((p) => !p.destroyed && this.isLiftable(p) && p.position.distanceTo(this.playerPos) <= a.range)
      .sort((p1, p2) => p1.position.distanceTo(this.playerPos) - p2.position.distanceTo(this.playerPos))
      .slice(0, Math.max(1, a.count));
    const throwMul = this.buff?.spec.buff?.throwMul ?? 1;
    const sources: { pos: THREE.Vector3; color: number; size: number; heavy: boolean }[] = candidates.map((p) => ({
      pos: new THREE.Vector3(p.position.x, Math.max(1.2, p.height * 0.5), p.position.z),
      color: p.debrisColor,
      size: p.kind === 'vehicle' ? 1.3 : p.kind === 'barrier' ? 1 : 0.6,
      heavy: p.kind === 'vehicle' || p.kind === 'barrier',
    }));
    // Might can always rip up a chunk of pavement; telekinesis needs a real object
    if (sources.length === 0) {
      if (a.tome !== 'might') return this.invalidCast('NO OBJECT IN REACH');
      sources.push({ pos: new THREE.Vector3(this.playerPos.x, 1.4, this.playerPos.z), color: 0x64748b, size: 0.7, heavy: false });
      this.spawnDebrisBurst(this.playerPos.x, 0.2, this.playerPos.z, 6, 0x64748b);
    }
    for (const p of candidates) {
      p.destroyed = true;
      this.city.group.remove(p.mesh);
      if (p.kind === 'crate' || p.kind === 'barrier' || p.kind === 'vehicle') this.advanceObjective(p.kind);
    }
    const targets = this.findTargets(40, sources.length);
    soundEngine.playDash();
    sources.forEach((s, i) => {
      const target = targets[i % Math.max(1, targets.length)];
      const dir = new THREE.Vector3();
      if (target) {
        dir.set(target.mesh.position.x - s.pos.x, target.mesh.position.y + 1 - s.pos.y, target.mesh.position.z - s.pos.z).normalize();
      } else {
        this.getAimDirection(dir);
      }
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(s.size, s.size * 0.8, s.size * (s.heavy ? 1.8 : 1)),
        new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.6 }),
      );
      mesh.position.copy(s.pos);
      this.scene.add(mesh);
      const bonus = s.heavy ? 1.5 : 1;
      this.projectiles.push({
        mesh,
        velocity: dir.multiplyScalar(a.speed),
        fromPlayer: true,
        damage: a.dmg * a.potency * bonus * throwMul * (sources.length === 1 && candidates.length === 0 ? 0.6 : 1),
        splashRadius: a.splash || (s.heavy ? 4 : 0),
        applyBurnDps: 0,
        life: 2.2,
        spec: a,
        homingTarget: a.homing ? target ?? null : null,
        pierceLeft: 0,
        hitIds: new Set(),
        spin: true,
      });
    });
    this.playerYaw = this.cameraYaw + Math.PI;
    this.punchAnimTimer = 0.24;
    return true;
  }

  // ---- mind / control ---------------------------------------------------------

  private castCommand(a: ActiveSpec): boolean {
    const primary = this.findTargets(a.range, 1)[0];
    if (!primary) return this.invalidCast('NO TARGET IN RANGE');
    let targets: EnemyEntity[] = [primary];
    if (a.targets > 1) {
      const extra = this.enemies
        .filter((e) => e !== primary && this.canHitEnemy(e) && e.mesh.position.distanceTo(primary.mesh.position) <= Math.max(8, a.radius))
        .sort((x, y) => x.mesh.position.distanceTo(primary.mesh.position) - y.mesh.position.distanceTo(primary.mesh.position));
      targets = targets.concat(extra.slice(0, a.targets - 1));
    }
    const color = this.colorNum(a.color);
    this.playerYaw = Math.atan2(primary.mesh.position.x - this.playerPos.x, primary.mesh.position.z - this.playerPos.z);
    soundEngine.playTeleport();
    for (const e of targets) {
      this.spawnBeam(e, color);
      this.spawnShockwave(e.mesh.position.x, e.mesh.position.y + 0.5, e.mesh.position.z, 2.4, color);
      if (a.special === 'pull' || a.special === 'rift') {
        const f = this.flatAim();
        const dest = this.safeDestination(f, 2.8);
        e.mesh.position.set(dest.x, 0, dest.z);
        e.velocity.set(0, 0, 0);
        if (a.special === 'rift') this.spawnShockwave(dest.x, 1, dest.z, 3.5, 0x818cf8);
        this.applyStatus(e, a.status);
        continue;
      }
      if (a.special === 'surrender') {
        if (!e.isBoss && e.hp / e.maxHp <= (a.hpBelow ?? 0.45)) {
          this.killEnemy(e, true);
          continue;
        }
        this.pushDamageTag(e.mesh.position.x, e.mesh.position.y + e.height + 0.4, e.mesh.position.z, e.isBoss ? 'WON\'T LISTEN' : 'NOT WEAK ENOUGH', 'shield');
        this.applyStatus(e, a.status);
        continue;
      }
      if (a.special === 'possess') {
        const max = this.kit.passives.possessionMax;
        const current = this.enemies.filter((x) => x.alive && x.st.turned > 0);
        while (current.length >= max) {
          const oldest = current.shift()!;
          oldest.st.turned = 0;
        }
        const dur = (a.status.turned ?? 12) * (max > 1 ? 25 / 12 : 1);
        e.st.turnedMul = this.kit.passives.possessedMul;
        this.applyStatus(e, { turned: dur });
        continue;
      }
      this.applyStatus(e, a.status);
    }
    return true;
  }

  private spawnBeam(e: EnemyEntity, color: number) {
    const from = new THREE.Vector3(this.playerPos.x, this.playerPos.y + 1.5, this.playerPos.z);
    const to = new THREE.Vector3(e.mesh.position.x, e.mesh.position.y + e.height * 0.6, e.mesh.position.z);
    const len = from.distanceTo(to);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, len, 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }),
    );
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, to.clone().sub(from).normalize());
    this.scene.add(mesh);
    this.rings.push({ mesh, maxScale: 1, life: 0.28, maxLife: 0.28, beam: true });
  }

  // ---- zones -----------------------------------------------------------------

  private castZone(a: ActiveSpec): boolean {
    if (!a.zone) return false;
    const aim = this.flatAim();
    let x = this.playerPos.x;
    let z = this.playerPos.z;
    if (a.zone.type === 'wall') {
      x += aim.x * a.range;
      z += aim.z * a.range;
    } else if (a.range > 0) {
      const t = this.findTargets(a.range, 1)[0];
      if (t) {
        x = t.mesh.position.x;
        z = t.mesh.position.z;
      } else {
        const dest = this.safeDestination(aim, Math.min(a.range, 10));
        x = dest.x;
        z = dest.z;
      }
    }
    const color = this.colorNum(a.color);
    const group = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 36),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: a.zone.type === 'heal' ? 0.32 : 0.22, depthWrite: false }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.06;
    group.add(disc);
    const edge = new THREE.Mesh(
      new THREE.RingGeometry(0.93, 1, 40),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }),
    );
    edge.rotation.x = -Math.PI / 2;
    edge.position.y = 0.08;
    group.add(edge);
    if (a.zone.type === 'dome' || a.zone.type === 'wall' || a.zone.type === 'prison') {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: a.zone.type === 'wall' ? 0.5 : 0.18, depthWrite: false, side: THREE.DoubleSide }),
      );
      if (a.zone.type === 'wall') dome.scale.set(1, 0.9, 0.3);
      group.add(dome);
    }
    group.scale.set(a.radius, a.radius, a.radius);
    if (a.zone.type === 'wall') group.rotation.y = Math.atan2(aim.x, aim.z);
    group.position.set(x, 0, z);
    this.scene.add(group);
    this.zones.push({ spec: a, x, z, t: a.duration, tick: 0, mesh: group, entered: false });
    soundEngine.playShield();
    this.spawnShockwave(x, 0.3, z, a.radius, color);
    return true;
  }

  private updateZones(dt: number) {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const zn = this.zones[i];
      const a = zn.spec;
      const zs = a.zone!;
      zn.t -= dt;
      if (zs.follow) {
        const t = this.enemies.filter((e) => this.canHitEnemy(e)).sort((e1, e2) => Math.hypot(e1.mesh.position.x - zn.x, e1.mesh.position.z - zn.z) - Math.hypot(e2.mesh.position.x - zn.x, e2.mesh.position.z - zn.z))[0];
        if (t) {
          const dx = t.mesh.position.x - zn.x;
          const dz = t.mesh.position.z - zn.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.5) {
            zn.x += (dx / d) * Math.min(d, 5 * dt);
            zn.z += (dz / d) * Math.min(d, 5 * dt);
          }
        }
      }
      if (zs.type === 'damage' && a.radius > 10 && a.range === 0) {
        zn.x = this.playerPos.x;
        zn.z = this.playerPos.z;
      }
      zn.mesh.position.set(zn.x, 0, zn.z);
      zn.mesh.rotation.y += zs.type === 'pull' ? dt * 3 : 0;
      const pulse = 1 + Math.sin(this.elapsedTime * 6) * 0.02;
      zn.mesh.scale.set(a.radius * pulse, a.radius, a.radius * pulse);

      const r = a.radius;
      // continuous effects
      for (const e of this.enemies) {
        if (!this.canHitEnemy(e)) continue;
        const dx = e.mesh.position.x - zn.x;
        const dz = e.mesh.position.z - zn.z;
        const d = Math.hypot(dx, dz);
        if (zs.type === 'wall' && d < r + e.radius) {
          const nx = d > 0.01 ? dx / d : 1;
          const nz = d > 0.01 ? dz / d : 0;
          e.mesh.position.x = zn.x + nx * (r + e.radius);
          e.mesh.position.z = zn.z + nz * (r + e.radius);
        }
        if (zs.type === 'prison' && d > r - 0.6 && d < r + 3 && !e.isBoss) {
          e.mesh.position.x = zn.x + (dx / d) * (r - 0.6);
          e.mesh.position.z = zn.z + (dz / d) * (r - 0.6);
        }
        if (zs.type === 'pull' && d < r && d > 0.8 && !e.isBoss) {
          const pull = (zs.status.pull ?? 6) * dt;
          e.mesh.position.x -= (dx / d) * pull;
          e.mesh.position.z -= (dz / d) * pull;
        }
      }
      zn.tick += dt;
      if (zn.tick >= 0.5) {
        zn.tick = 0;
        let triggered = false;
        for (const e of this.enemies) {
          if (!this.canHitEnemy(e)) continue;
          const d = Math.hypot(e.mesh.position.x - zn.x, e.mesh.position.z - zn.z);
          if (d > r + e.radius) continue;
          if (zs.type === 'heal' || zs.type === 'dome' || zs.type === 'wall') continue;
          const st: StatusApply = { ...zs.status };
          if (st.chill && zs.type !== 'trap') st.chill *= 0.5;
          if (zs.type === 'prison') e.st.chill = Math.max(e.st.chill, 70);
          if (zs.tickDmg > 0) {
            this.damageEnemy(e, zs.tickDmg * (zs.type === 'trap' ? 1 : 0.5) * a.potency, false, false, 0, 0, 0, {
              status: st,
              fire: a.tome === 'fire',
              noTag: zs.type !== 'trap',
            });
          } else {
            this.applyStatus(e, st);
          }
          if (zs.type === 'trap') triggered = true;
        }
        if (triggered) {
          zn.t = 0;
          soundEngine.playShatter(1.1);
          this.spawnShockwave(zn.x, 0.4, zn.z, r + 1, 0x7dd3fc);
        }
        if (zs.type === 'heal') {
          const d = Math.hypot(this.playerPos.x - zn.x, this.playerPos.z - zn.z);
          if (d <= r) {
            const heal = Math.round(zs.tickDmg * 0.5 * a.potency);
            if (this.hp < this.maxHp) {
              this.hp = Math.min(this.maxHp, this.hp + heal);
              this.pushDamageTag(this.playerPos.x, this.playerPos.y + 2.2, this.playerPos.z, `+${heal}`, 'heal');
            }
            if (zs.energyRegen) this.energy = Math.min(this.maxEnergy, this.energy + zs.energyRegen * 0.5);
            if (zs.shieldOnEnter && !zn.entered) {
              zn.entered = true;
              this.shieldMax = Math.max(this.shieldHp, zs.shieldOnEnter);
              this.shieldHp = this.shieldMax;
              this.shieldTimer = 6;
              this.shieldSource = 'pool';
              if (this.shieldMesh) this.shieldMesh.visible = true;
            }
          }
        }
      }
      if (zn.t <= 0) {
        this.scene.remove(zn.mesh);
        this.zones.splice(i, 1);
      }
    }
  }

  private playerInDome(): boolean {
    return this.zones.some((z) => z.spec.zone?.type === 'dome' && Math.hypot(this.playerPos.x - z.x, this.playerPos.z - z.z) <= z.spec.radius);
  }

  private clearEnemyShotsNear(pos: THREE.Vector3, r: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p.fromPlayer && p.mesh.position.distanceTo(pos) <= r) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private clearAllPowerEffects() {
    for (const z of this.zones) this.scene.remove(z.mesh);
    this.zones = [];
    this.buff = null;
    this.shieldHp = 0;
    this.shieldTimer = 0;
    if (this.shieldMesh) this.shieldMesh.visible = false;
    if (this.gateMesh) this.scene.remove(this.gateMesh);
    this.gateMesh = null;
    this.gateAnchor = null;
    this.diveSpec = null;
    this.pendingDive = null;
    this.chargeState = null;
    this.reactorTimer = 0;
    this.regenTimer = 0;
  }

  // ---- statuses ----------------------------------------------------------------

  private applyStatus(e: EnemyEntity, s: StatusApply) {
    if (!e.alive) return;
    const st = e.st;
    const p = this.kit.passives;
    if (s.wet) {
      if (e.burnTimer > 0) {
        e.burnTimer = 0;
        this.steamBurst(e);
      } else {
        st.wet = Math.max(st.wet, s.wet);
      }
    }
    if (s.burn) {
      if (st.wet > 0) {
        st.wet = 0;
        this.steamBurst(e);
      } else {
        if (st.frozen > 0) {
          st.frozen = 0;
          st.chill = 0;
        }
        e.burnTimer = Math.max(e.burnTimer, s.burnDur ?? 4);
        e.burnDps = Math.max(e.burnTimer > 0 ? e.burnDps : 0, s.burn);
        if (e.burnMesh) e.burnMesh.visible = true;
      }
    }
    if (s.chill) {
      const c = s.chill * (st.wet > 0 ? 1.6 : 1) * (e.isBoss ? 0.5 : 1);
      if (e.burnTimer > 0) e.burnTimer = Math.max(0, e.burnTimer - 2);
      st.chill = Math.min(100, st.chill + c);
      if (st.chill >= 100 && p.canFreeze && st.frozen <= 0) this.hardCC(e, 'freeze', 2.5);
    }
    if (s.stun) this.hardCC(e, 'stun', s.stun);
    if (s.lift) this.hardCC(e, 'lift', s.lift);
    if (s.fear) this.hardCC(e, 'fear', s.fear);
    if (s.confuse) this.hardCC(e, p.turncoat ? 'turned' : 'confuse', s.confuse);
    if (s.turned) this.hardCC(e, 'turned', s.turned);
    if (s.banish) this.hardCC(e, 'banish', s.banish);
    if (s.exposed) st.exposed = Math.max(st.exposed, s.exposed);
    if (s.weaken) st.weaken = Math.max(st.weaken, s.weaken);
    if (s.interrupt || ((s.lift || s.stun) && p.disarm)) this.interruptEnemy(e);
  }

  private interruptEnemy(e: EnemyEntity) {
    e.attackTimer = Math.max(e.attackTimer, e.attackCooldown * 0.8);
    if (e.telegraphKind) {
      e.telegraphKind = null;
      e.telegraphLabel = null;
      if (e.telegraphRingMesh) e.telegraphRingMesh.visible = false;
      if (e.laserMesh) e.laserMesh.visible = false;
      this.pushDamageTag(e.mesh.position.x, e.mesh.position.y + e.height + 0.5, e.mesh.position.z, 'INTERRUPTED', 'crit');
    }
  }

  private steamBurst(e: EnemyEntity) {
    const big = this.kit.passives.steam;
    const r = big ? 5 : 3;
    this.spawnShockwave(e.mesh.position.x, 1, e.mesh.position.z, r, 0xe2e8f0);
    this.pushDamageTag(e.mesh.position.x, e.mesh.position.y + e.height + 0.4, e.mesh.position.z, 'STEAM', 'burn');
    for (const o of this.enemies) {
      if (!this.canHitEnemy(o)) continue;
      if (Math.hypot(o.mesh.position.x - e.mesh.position.x, o.mesh.position.z - e.mesh.position.z) > r + o.radius) continue;
      o.staggerTimer = Math.max(o.staggerTimer, big ? 1.5 : 0.6);
      if (big && o !== e) this.damageEnemy(o, 50, false, false, 0, 0, 0, { noTag: false });
    }
    if (big) this.damageEnemy(e, 50, true, false, 0, 0, 0);
  }

  /** Hard control with diminishing returns. Bosses get a partial effect instead. */
  private hardCC(e: EnemyEntity, kind: 'freeze' | 'stun' | 'lift' | 'fear' | 'confuse' | 'turned' | 'banish', dur: number) {
    const st = e.st;
    if (e.isBoss) {
      e.staggerTimer = Math.max(e.staggerTimer, Math.min(0.7, dur * 0.25));
      st.exposed = Math.max(st.exposed, 2.5);
      if (kind === 'freeze') st.chill = 60;
      if (st.ccResist < 0.5) this.pushDamageTag(e.mesh.position.x, e.mesh.position.y + e.height + 0.6, e.mesh.position.z, 'STAGGERED', 'crit');
      st.ccResist = Math.min(3, st.ccResist + 0.5);
      return;
    }
    const d = Math.min(kind === 'turned' ? 30 : 6, kind === 'turned' ? dur : dur / (1 + st.ccResist));
    if (kind !== 'turned') st.ccResist = Math.min(3, st.ccResist + 0.35);
    switch (kind) {
      case 'freeze':
        st.frozen = d;
        st.chill = 100;
        soundEngine.playShield();
        break;
      case 'stun':
        e.staggerTimer = Math.max(e.staggerTimer, d);
        break;
      case 'lift':
        st.lift = Math.max(st.lift, d);
        break;
      case 'fear':
        st.fear = Math.max(st.fear, d);
        break;
      case 'confuse':
        st.confuse = Math.max(st.confuse, d);
        st.wanderAngle = Math.random() * Math.PI * 2;
        break;
      case 'turned':
        st.turned = Math.max(st.turned, d);
        if (st.turnedMul < 1.5) st.turnedMul = 1.5;
        this.callbacks.onEvent(`${e.name} is fighting for you`, 'skill');
        break;
      case 'banish':
        st.banish = d;
        e.mesh.visible = false;
        this.spawnShockwave(e.mesh.position.x, 1, e.mesh.position.z, 3, 0x818cf8);
        break;
    }
  }

  /** Runs every frame per enemy. Returns true when the enemy can't act normally. */
  private tickEnemyStatus(e: EnemyEntity, dt: number): boolean {
    const st = e.st;
    st.ccResist = Math.max(0, st.ccResist - dt * 0.15);
    st.wet = Math.max(0, st.wet - dt);
    st.exposed = Math.max(0, st.exposed - dt);
    st.weaken = Math.max(0, st.weaken - dt);
    if (st.frozen <= 0) st.chill = Math.max(0, st.chill - dt * 9);

    // status label
    const key =
      st.banish > 0 ? '' : st.frozen > 0 ? 'FROZEN' : st.turned > 0 ? 'ALLY' : st.lift > 0 ? 'LIFTED' : st.fear > 0 ? 'AFRAID' : st.confuse > 0 ? 'CONFUSED' : st.chill > 25 ? 'CHILLED' : st.wet > 0 ? 'WET' : st.exposed > 0 ? 'EXPOSED' : '';
    if (key !== st.statusKey) {
      st.statusKey = key;
      if (st.statusSprite) {
        e.mesh.remove(st.statusSprite);
        st.statusSprite = null;
      }
      if (key) {
        const col = key === 'FROZEN' || key === 'CHILLED' ? '#7dd3fc' : key === 'ALLY' ? '#4ade80' : key === 'WET' ? '#38bdf8' : key === 'EXPOSED' ? '#fbbf24' : '#f0abfc';
        st.statusSprite = makeLabelSprite(key, col);
        st.statusSprite.scale.multiplyScalar(0.8);
        st.statusSprite.position.set(0, e.height + 1.15, 0);
        e.mesh.add(st.statusSprite);
      }
    }

    if (st.banish > 0) {
      st.banish -= dt;
      if (st.banish <= 0) {
        e.mesh.visible = true;
        e.staggerTimer = Math.max(e.staggerTimer, 1.2);
        this.spawnShockwave(e.mesh.position.x, 1, e.mesh.position.z, 3, 0x818cf8);
      }
      return true;
    }

    if (st.frozen > 0) {
      st.frozen -= dt;
      if (!st.iceMesh) {
        st.iceMesh = new THREE.Mesh(
          new THREE.IcosahedronGeometry(1, 0),
          new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.55, roughness: 0.1, metalness: 0.2 }),
        );
        st.iceMesh.scale.set(e.radius + 0.5, e.height * 0.62, e.radius + 0.5);
        st.iceMesh.position.y = e.height * 0.5;
        e.mesh.add(st.iceMesh);
      }
      if (st.frozen <= 0) {
        st.chill = 40;
      }
      if (e.laserMesh) e.laserMesh.visible = false;
      return true;
    } else if (st.iceMesh) {
      e.mesh.remove(st.iceMesh);
      st.iceMesh = null;
    }

    if (st.lift > 0) {
      st.lift -= dt;
      const targetY = (e.kind === 'drone' ? 3.8 : 0) + 2.6 + Math.sin(this.elapsedTime * 3 + e.id) * 0.25;
      e.mesh.position.y += (targetY - e.mesh.position.y) * Math.min(1, dt * 5);
      e.mesh.rotation.z = Math.sin(this.elapsedTime * 2 + e.id) * 0.3;
      if (st.lift <= 0) {
        e.mesh.rotation.z = 0;
        e.velocity.y = -6;
      }
      return true;
    }

    const flee = st.fear > 0;
    if (flee) st.fear -= dt;
    const confused = st.confuse > 0;
    if (confused) st.confuse -= dt;
    const turned = st.turned > 0;
    if (turned) {
      st.turned -= dt;
      if (st.turned <= 0) {
        st.turnedMul = 1;
        this.pushDamageTag(e.mesh.position.x, e.mesh.position.y + e.height + 0.4, e.mesh.position.z, 'BACK TO NORMAL', 'shield');
      }
    }
    if (!flee && !confused && !turned) return false;

    const slow = 1 - Math.min(0.6, (st.chill / 100) * 0.6);
    if (e.kind !== 'drone' && e.kind !== 'boss_voss') {
      e.mesh.position.y = Math.max(0, e.mesh.position.y + e.velocity.y * dt);
      e.velocity.y = e.mesh.position.y > 0 ? e.velocity.y - GRAVITY * dt : 0;
    }
    if (flee) {
      const dx = e.mesh.position.x - this.playerPos.x;
      const dz = e.mesh.position.z - this.playerPos.z;
      const d = Math.hypot(dx, dz) || 1;
      e.mesh.position.x += (dx / d) * e.speed * 1.1 * slow * dt;
      e.mesh.position.z += (dz / d) * e.speed * 1.1 * slow * dt;
      e.mesh.rotation.y = Math.atan2(dx, dz);
      return true;
    }
    // Turned (or confused + Compulsion): attack the nearest other enemy
    if (turned || (confused && this.kit.passives.compulsion)) {
      const foe = this.enemies
        .filter((o) => o !== e && this.canHitEnemy(o))
        .sort((o1, o2) => o1.mesh.position.distanceTo(e.mesh.position) - o2.mesh.position.distanceTo(e.mesh.position))[0];
      if (foe && foe.mesh.position.distanceTo(e.mesh.position) < 30) {
        const dx = foe.mesh.position.x - e.mesh.position.x;
        const dz = foe.mesh.position.z - e.mesh.position.z;
        const d = Math.hypot(dx, dz) || 1;
        e.mesh.rotation.y = Math.atan2(dx, dz);
        const melee = e.kind === 'brawler' || e.kind === 'boss_sledge';
        const ideal = melee ? 2.4 : 10;
        if (d > ideal) {
          e.mesh.position.x += (dx / d) * e.speed * slow * dt;
          e.mesh.position.z += (dz / d) * e.speed * slow * dt;
        }
        e.attackTimer -= dt;
        if (e.attackTimer <= 0 && d <= Math.max(ideal + 1.5, e.attackRange)) {
          e.attackTimer = e.attackCooldown;
          const dmg = e.damage * (turned ? st.turnedMul : 1);
          if (melee) {
            if (e.weaponArm) e.weaponArm.rotation.x = -1.2;
            soundEngine.playPunch(false);
            this.damageEnemy(foe, dmg, false, false, 0, dx / d, dz / d);
          } else {
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
            const oy = e.mesh.position.y + e.height * 0.65;
            mesh.position.set(e.mesh.position.x, oy, e.mesh.position.z);
            this.scene.add(mesh);
            const v = new THREE.Vector3(dx, foe.mesh.position.y + foe.height * 0.5 - oy, dz).normalize().multiplyScalar(30);
            this.projectiles.push({ mesh, velocity: v, fromPlayer: true, damage: dmg, splashRadius: 0, applyBurnDps: 0, life: 1.6, homingTarget: foe, pierceLeft: 0, hitIds: new Set() });
          }
        }
        return true;
      }
      if (turned) {
        // No one left to fight: follow the hero
        const dx = this.playerPos.x - e.mesh.position.x;
        const dz = this.playerPos.z - e.mesh.position.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d > 4) {
          e.mesh.position.x += (dx / d) * e.speed * dt;
          e.mesh.position.z += (dz / d) * e.speed * dt;
        }
        return true;
      }
    }
    // Confused: wander
    st.wanderAngle += (Math.random() - 0.5) * dt * 4;
    e.mesh.position.x += Math.sin(st.wanderAngle) * e.speed * 0.5 * slow * dt;
    e.mesh.position.z += Math.cos(st.wanderAngle) * e.speed * 0.5 * slow * dt;
    e.mesh.rotation.y = st.wanderAngle + Math.sin(this.elapsedTime * 5) * 0.6;
    return true;
  }

  private enemyDmg(e: EnemyEntity): number {
    return e.damage * (e.st.weaken > 0 ? 0.7 : 1);
  }

  // ---- melee, dash, flight ---------------------------------------------------------

  private toggleFlight() {
    if (!this.kit.passives.canFly) {
      this.callbacks.onEvent(this.kit.passives.doubleJump ? 'Free Flight unlocks at Flight rank III' : 'You can\'t fly (yet)', 'alert');
      return;
    }
    this.isFlying = !this.isFlying;
    if (this.isFlying) {
      this.playerVel.y = Math.max(4, this.playerVel.y);
      this.isGrounded = false;
      soundEngine.playDash();
    }
  }

  private performMelee() {
    if (this.meleeCd > 0) return;
    const p = this.kit.passives;
    const bm = this.buff?.spec.buff;
    if (bm?.noMelee) return;

    this.meleeCd = 0.28;
    this.punchAnimTimer = 0.24;
    this.punchArmToggle = !this.punchArmToggle;
    this.comboCount = (this.comboCount % 3) + 1;
    this.comboResetTimer = 1.6;
    const isFinisher = this.comboCount === 3;
    const airborne = !this.isGrounded || this.isFlying;

    // Aerial Pursuit: lunge at a nearby target while airborne
    if (airborne && p.aerialPursuit) {
      const t = this.findTargets(10, 1)[0];
      if (t) {
        const dx = t.mesh.position.x - this.playerPos.x;
        const dy = t.mesh.position.y + 1 - this.playerPos.y;
        const dz = t.mesh.position.z - this.playerPos.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        this.playerVel.set((dx / d) * 26, (dy / d) * 26, (dz / d) * 26);
        this.cameraYaw = Math.atan2(dx, dz) + Math.PI;
      }
    }

    // Face camera forward
    this.playerYaw = this.cameraYaw + Math.PI;
    const fwdX = Math.sin(this.playerYaw);
    const fwdZ = Math.cos(this.playerYaw);
    this.playerVel.x += fwdX * (isFinisher ? 9.5 : 5.2);
    this.playerVel.z += fwdZ * (isFinisher ? 9.5 : 5.2);

    const baseDmg = 24 * p.meleeMul * (bm?.meleeMul ?? 1) * (airborne ? p.airMeleeMul : 1) * (isFinisher ? 1.45 : 1.0);
    const propDmg = baseDmg * 1.25 * p.propMul;
    const status: StatusApply = { ...p.meleeStatus, ...(bm?.meleeStatus ?? {}) };
    if (bm?.meleeStatus?.chill) status.chill = (p.meleeStatus.chill ?? 0) + bm.meleeStatus.chill;
    if (isFinisher) {
      for (const [k, v] of Object.entries(p.finisherStatus)) {
        (status as Record<string, number>)[k] = ((status as Record<string, number>)[k] ?? 0) + (v as number);
      }
      if (p.finisherStun > 0) status.stun = p.finisherStun;
    }
    if (p.neuralDisrupt) {
      status.interrupt = true;
      status.weaken = 4;
    }

    soundEngine.playPunch(isFinisher);
    if (isFinisher) this.physicsImpact(this.playerPos.x + fwdX * 2, this.playerPos.y, this.playerPos.z + fwdZ * 2, 2.6, 6 + p.meleeMul * 4);

    const reach = 1.9 + p.meleeRange * 0.6;
    const strikeCenterX = this.playerPos.x + fwdX * reach;
    const strikeCenterZ = this.playerPos.z + fwdZ * reach;
    const strikeRadius = (isFinisher ? 3.5 : 2.9) + p.meleeRange * 0.5;

    const playerCanReachAir = this.isFlying || this.playerPos.y >= 1.75;
    let hitSomething = false;

    for (const enemy of this.enemies) {
      if (!this.canHitEnemy(enemy)) continue;
      const dx = enemy.mesh.position.x - strikeCenterX;
      const dz = enemy.mesh.position.z - strikeCenterZ;
      const dy = Math.abs(enemy.mesh.position.y - this.playerPos.y);
      const dist = Math.hypot(dx, dz);

      if (enemy.kind === 'drone' && !playerCanReachAir && enemy.st.lift <= 0) {
        if (dist <= strikeRadius + enemy.radius + 1.2 && this.aerialWarnCooldown <= 0) {
          this.aerialWarnCooldown = 2.6;
          this.pushDamageTag(enemy.mesh.position.x, enemy.mesh.position.y + 1.2, enemy.mesh.position.z, 'TOO HIGH · USE A POWER', 'shield');
          this.callbacks.onEvent('Drones hover out of punch reach: use a ranged power or jump!', 'alert');
        }
        continue;
      }

      if (dist <= strikeRadius + enemy.radius && dy < 3.6) {
        hitSomething = true;
        // Frost Execution
        if (p.frostExecute && (enemy.st.chill > 0 || enemy.st.frozen > 0) && enemy.hp / enemy.maxHp < 0.3) {
          if (!enemy.isBoss) {
            this.pushDamageTag(enemy.mesh.position.x, enemy.mesh.position.y + enemy.height + 0.5, enemy.mesh.position.z, 'EXECUTED', 'crit');
            this.spawnDebrisBurst(enemy.mesh.position.x, 1, enemy.mesh.position.z, 12, 0xbae6fd);
            this.killEnemy(enemy, false);
            continue;
          }
        }
        const dmg = baseDmg * (p.frostExecute && enemy.isBoss && isFinisher && enemy.st.chill > 0 ? 2 : 1);
        this.damageEnemy(enemy, dmg, isFinisher, false, 0, fwdX, fwdZ, {
          heavy: isFinisher,
          melee: true,
          status,
        });
      }
    }

    for (const prop of this.city.props) {
      if (prop.destroyed) continue;
      const dist = Math.hypot(prop.position.x - strikeCenterX, prop.position.z - strikeCenterZ);
      if (dist <= strikeRadius + prop.radius) {
        hitSomething = true;
        this.damageProp(prop, propDmg);
      }
    }

    // Monumental Might: every punch shakes the ground
    if (bm?.meleeShock) {
      const r = isFinisher ? 6.5 : 4;
      this.spawnShockwave(strikeCenterX, this.playerPos.y + 0.3, strikeCenterZ, r, 0xfbbf24);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.3);
      for (const enemy of this.enemies) {
        if (!this.canHitEnemy(enemy)) continue;
        const d = Math.hypot(enemy.mesh.position.x - strikeCenterX, enemy.mesh.position.z - strikeCenterZ);
        if (d <= r + enemy.radius && d > strikeRadius) this.damageEnemy(enemy, baseDmg * 0.6, true, true, 0, 0, 0, { heavy: true });
      }
    }

    if (hitSomething) {
      this.spawnShockwave(strikeCenterX, this.playerPos.y + 1.2, strikeCenterZ, isFinisher ? 2.8 : 1.7, this.heroRig.auraColor.getHex());
      if (isFinisher) {
        this.hitStopTimer = 0.032;
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
      }
    }
  }

  private performDash() {
    if (this.dashCd > 0) return;
    const p = this.kit.passives;
    const air = !this.isGrounded || this.isFlying;
    const freeAir = air && p.airDash;
    const cost = freeAir ? 0 : 12;
    if (this.energy < cost) return;
    this.energy -= cost;
    this.dashCd = 1.4 * p.dashCdMul;
    this.dashTimer = freeAir ? 0.34 : 0.22;
    this.invulnTimer = Math.max(this.invulnTimer, 0.34);
    this.dashHits = new Set();

    const fwd = new THREE.Vector3(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
    const right = new THREE.Vector3(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));
    this.dashDir.set(0, 0, 0);
    if (this.keys.has('KeyW')) this.dashDir.add(fwd);
    if (this.keys.has('KeyS')) this.dashDir.sub(fwd);
    if (this.keys.has('KeyD')) this.dashDir.add(right);
    if (this.keys.has('KeyA')) this.dashDir.sub(right);
    if (Math.abs(this.virtualMoveY) > 0.08) this.dashDir.addScaledVector(fwd, this.virtualMoveY);
    if (Math.abs(this.virtualMoveX) > 0.08) this.dashDir.addScaledVector(right, this.virtualMoveX);
    if (this.dashDir.lengthSq() < 0.01) this.dashDir.copy(fwd);
    this.dashDir.normalize();

    soundEngine.playDash();
    this.spawnShockwave(this.playerPos.x, this.playerPos.y + 1.0, this.playerPos.z, 2.2, p.flameDash ? 0xf97316 : p.flowStep ? 0x0ea5e9 : 0x06b6d4);
    if (freeAir && p.flySpeedMul > 2) this.spawnShockwave(this.playerPos.x, this.playerPos.y + 1.0, this.playerPos.z, 5, 0xffffff);
  }

  /** Charge / Flame Dash / Flow Step contact damage while dashing. */
  private updateDashContacts() {
    if (this.dashTimer <= 0) return;
    const p = this.kit.passives;
    const cs = this.chargeState;
    if (cs) this.physicsImpact(this.playerPos.x + this.dashDir.x, this.playerPos.y, this.playerPos.z + this.dashDir.z, 2.2, 14);
    if (!cs && !p.flameDash && !p.flowStep) return;
    for (const e of this.enemies) {
      if (!this.canHitEnemy(e)) continue;
      if (Math.hypot(e.mesh.position.x - this.playerPos.x, e.mesh.position.z - this.playerPos.z) > 2.3 + e.radius) continue;
      if (cs) {
        if (cs.hit.has(e.id)) continue;
        cs.hit.add(e.id);
        this.damageEnemy(e, cs.spec.dmg * cs.spec.potency, true, true, 0, this.dashDir.x * cs.spec.knock, this.dashDir.z * cs.spec.knock, { heavy: true });
        continue;
      }
      if (this.dashHits.has(e.id)) continue;
      this.dashHits.add(e.id);
      if (p.flameDash) this.damageEnemy(e, 25, false, false, 0, 0, 0, { status: { burn: 20, burnDur: 3 }, fire: true });
      if (p.flowStep) this.damageEnemy(e, 10, false, false, 0, this.dashDir.x * 2, this.dashDir.z * 2, { status: { wet: 5 } });
    }
    if (p.flameDash && Math.random() < 0.5) this.spawnShockwave(this.playerPos.x, 0.2, this.playerPos.z, 1.2, 0xf97316);
  }

  // =========================================================================
  // DAMAGE, BOSS SHIELDS, DEBRIS & FLOATING NUMBERS
  // =========================================================================

  private pushDamageTag(
    x: number,
    y: number,
    z: number,
    text: string,
    tone: 'hit' | 'crit' | 'burn' | 'heal' | 'shield',
  ) {
    if (this.damageTags.length > 26) {
      this.damageTags.shift();
    }
    this.damageTags.push({
      id: this.nextDamageTagId++,
      worldPos: new THREE.Vector3(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.6),
      text,
      tone,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  private damageEnemy(
    enemy: EnemyEntity,
    amount: number,
    isCrit: boolean,
    breaksShield: boolean,
    burnDps: number,
    knockX: number,
    knockZ: number,
    fx: HitFx = {},
  ) {
    if (!enemy.alive || enemy.st.banish > 0) return;
    amount *= (1 + (this.progression.level - 1) * 0.05) * this.outDmgMul();
    const st = enemy.st;
    const p = this.kit.passives;
    let label = '';
    if (st.exposed > 0) amount *= 1.25;
    if (p.terrorGrip && st.fear > 0) amount *= 1.3;
    if (st.lift > 0 && fx.heavy) {
      amount *= 1.5;
      st.lift = 0;
      enemy.staggerTimer = Math.max(enemy.staggerTimer, 1);
      label = 'IMPACT ';
    }
    // Freeze + heavy impact = shatter (consumes the freeze)
    if (st.frozen > 0 && (fx.heavy || (fx.melee && p.shatterAny))) {
      let mul = p.shatterMul;
      if (p.shatterPunch && fx.melee) mul = Math.max(mul, 4);
      amount *= mul;
      st.frozen = 0;
      st.chill = 30;
      label = 'SHATTER ';
      soundEngine.playShatter(1.5);
      this.spawnDebrisBurst(enemy.mesh.position.x, 1, enemy.mesh.position.z, 14, 0xbae6fd);
      if (p.shatterPunch) {
        this.spawnShockwave(enemy.mesh.position.x, 0.6, enemy.mesh.position.z, 5, 0x7dd3fc);
        for (const o of this.enemies) {
          if (o !== enemy && this.canHitEnemy(o) && o.mesh.position.distanceTo(enemy.mesh.position) < 5 + o.radius) this.applyStatus(o, { chill: 50 });
        }
      }
    }
    const wasBurning = enemy.burnTimer > 0;

    // Boss Pylon Shield Check (Warden Krell & Director Voss)
    if (enemy.shieldActive) {
      soundEngine.playShield();
      this.pushDamageTag(
        enemy.mesh.position.x,
        enemy.mesh.position.y + enemy.height + 0.3,
        enemy.mesh.position.z,
        'SHIELDED · SMASH PYLONS',
        'shield',
      );
      return;
    }

    // Shield Enforcer frontal hard-light shield check
    if (enemy.frontalShieldHp > 0 && enemy.frontalShieldMesh?.visible) {
      if (breaksShield) {
        enemy.frontalShieldHp = 0;
        enemy.frontalShieldMesh.visible = false;
        enemy.staggerTimer = 1.4;
        soundEngine.playShieldBreak();
        this.pushDamageTag(
          enemy.mesh.position.x,
          enemy.mesh.position.y + enemy.height + 0.4,
          enemy.mesh.position.z,
          'SHIELD SHATTERED!',
          'crit',
        );
      } else {
        // Check if attack came from the front arc
        const enemyFwdX = Math.sin(enemy.mesh.rotation.y);
        const enemyFwdZ = Math.cos(enemy.mesh.rotation.y);
        const toHeroX = this.playerPos.x - enemy.mesh.position.x;
        const toHeroZ = this.playerPos.z - enemy.mesh.position.z;
        const len = Math.hypot(toHeroX, toHeroZ) || 1;
        const dot = (enemyFwdX * toHeroX + enemyFwdZ * toHeroZ) / len;
        if (dot > 0.35) {
          const absorbed = Math.round(amount * 0.7);
          enemy.frontalShieldHp -= absorbed;
          if (enemy.frontalShieldHp <= 0) {
            enemy.frontalShieldHp = 0;
            enemy.frontalShieldMesh.visible = false;
            soundEngine.playShieldBreak();
            this.pushDamageTag(
              enemy.mesh.position.x,
              enemy.mesh.position.y + enemy.height,
              enemy.mesh.position.z,
              'SHIELD BROKEN!',
              'crit',
            );
          } else {
            this.pushDamageTag(
              enemy.mesh.position.x,
              enemy.mesh.position.y + enemy.height,
              enemy.mesh.position.z,
              `BLOCKED -${absorbed}`,
              'shield',
            );
            return;
          }
        }
      }
    }

    const finalDmg = Math.max(1, Math.round(amount));
    enemy.hp -= finalDmg;
    enemy.hitFlashTimer = 0.14;
    if (enemy.model && enemy.model.oneShot <= 0 && enemy.hp > 0) playEnemyAnim(enemy, 'hit', { speed: 1.4 });
    if (!enemy.isBoss && st.frozen <= 0) {
      enemy.velocity.x += knockX * 7.5;
      enemy.velocity.z += knockZ * 7.5;
    }

    if (!fx.noTag || label) {
      this.pushDamageTag(
        enemy.mesh.position.x,
        enemy.mesh.position.y + enemy.height + 0.15,
        enemy.mesh.position.z,
        `${label}${finalDmg}${isCrit ? '!' : ''}`,
        label || isCrit ? 'crit' : fx.fire ? 'burn' : 'hit',
      );
    }

    if (fx.status && enemy.hp > 0) this.applyStatus(enemy, fx.status);
    if (fx.magic && p.capacitor) {
      this.charge = Math.min(100, this.charge + 6);
      if (p.reactor && this.charge >= 100 && this.reactorTimer <= 0) {
        this.charge = 0;
        this.reactorTimer = 6;
        soundEngine.playUnlock();
        this.callbacks.onEvent('REACTOR · free casts + 50% damage', 'skill');
      }
    }
    if (fx.fire && wasBurning && p.combustion && enemy.hp > 0) {
      this.spawnShockwave(enemy.mesh.position.x, 1, enemy.mesh.position.z, 4, 0xf97316);
      for (const o of this.enemies) {
        if (this.canHitEnemy(o) && o.mesh.position.distanceTo(enemy.mesh.position) < 4 + o.radius) {
          this.damageEnemy(o, 40, true, false, 0, 0, 0, { noTag: o !== enemy });
        }
      }
    }

    // Ignite Primal Inferno Burn DoT
    if (burnDps > 0) {
      enemy.burnTimer = 4.0;
      enemy.burnDps = Math.max(enemy.burnDps, burnDps);
      if (enemy.burnMesh) enemy.burnMesh.visible = true;
    }

    // Check Multi-Phase Boss Transitions
    if (enemy.isBoss && enemy.hp > 0) {
      this.checkBossPhaseTransition(enemy);
    }

    if (enemy.hp <= 0) this.killEnemy(enemy, false);
  }

  private killEnemy(enemy: EnemyEntity, surrendered: boolean) {
    if (!enemy.alive) return;
    enemy.alive = false;
    if (surrendered) {
      this.pushDamageTag(enemy.mesh.position.x, enemy.mesh.position.y + enemy.height + 0.4, enemy.mesh.position.z, 'SURRENDERED', 'heal');
      this.spawnShockwave(enemy.mesh.position.x, 0.4, enemy.mesh.position.z, 3, 0x4ade80);
      soundEngine.playUnlock();
      this.callbacks.onEvent(`${enemy.name} gave up`, 'skill');
    }
    {
      this.spawnDebrisBurst(
        enemy.mesh.position.x,
        enemy.mesh.position.y + enemy.height * 0.5,
        enemy.mesh.position.z,
        enemy.isBoss ? 18 : 10,
        enemy.isBoss ? 0xf59e0b : 0xef4444,
      );
      soundEngine.playShatter(enemy.isBoss ? 1.6 : 1.0);
      if (enemy.isBoss) {
        this.hitStopTimer = 0.065;
        this.shakeIntensity = 0.7;
        this.spawnShockwave(enemy.mesh.position.x, 0.4, enemy.mesh.position.z, 14, 0xf59e0b);
      }
      if (enemy.telegraphRingMesh) {
        this.scene.remove(enemy.telegraphRingMesh);
        enemy.telegraphRingMesh = null;
      }
      if (enemy.model && !surrendered) {
        playEnemyAnim(enemy, 'death', { force: true });
        for (const c of enemy.mesh.children) if (c !== enemy.model.root) c.visible = false;
        enemy.model.root.visible = true;
        this.dyingEnemies.push({ e: enemy, t: enemy.isBoss ? 2.4 : 1.6 });
      } else {
        this.scene.remove(enemy.mesh);
      }
      this.callbacks.onGainRewards(enemy.rewardMoney, enemy.rewardXp, 0, 1);
      if (enemy.crimeId !== undefined) {
        this.onCrimeEnemyDown(enemy.crimeId);
      } else {
        this.advanceObjective(enemy.kind);
      }
    }
  }

  private checkBossPhaseTransition(boss: EnemyEntity) {
    const ratio = boss.hp / boss.maxHp;
    if (boss.kind === 'boss_sledge' && boss.phase === 1 && ratio <= 0.5) {
      boss.phase = 2;
      boss.speed = 7.6;
      boss.attackCooldown = 1.45;
      soundEngine.playBossPhase();
      this.shakeIntensity = 0.55;
      this.spawnShockwave(boss.mesh.position.x, 0.3, boss.mesh.position.z, 11, 0xf97316);
      this.callbacks.onComms({
        speaker: 'Captain Sledge',
        role: 'Phase 2 · Hydraulic Overdrive',
        text: 'Enough games! Overcharging seismic pistons—clear the pier or get flattened!',
        accent: '#f97316',
      });
    } else if (boss.kind === 'boss_krell' && boss.phase === 1 && ratio <= 0.5) {
      boss.phase = 2;
      boss.attackCooldown = 1.35;
      soundEngine.playBossPhase();
      this.shakeIntensity = 0.55;
      this.spawnShockwave(boss.mesh.position.x, 0.3, boss.mesh.position.z, 13, 0x38bdf8);
      // Respawn 3 Shield Pylons around Krell!
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        const p = this.findSafeSpot(
          boss.homePos.x + Math.cos(a) * 11,
          boss.homePos.z + Math.sin(a) * 11,
        );
        this.city.spawnDestructibleProp('pylon', p.x, p.z, this.currentQuestDef?.id ?? 'boss');
      }
      this.callbacks.onComms({
        speaker: 'Warden Krell',
        role: 'Phase 2 · Aegis Reboot',
        text: 'Backup Shield Pylons deployed! Tear them down if you can survive my shockwaves!',
        accent: '#38bdf8',
      });
    } else if (boss.kind === 'boss_voss') {
      if (boss.phase === 1 && ratio <= 0.66) {
        boss.phase = 2;
        boss.speed = 8.4;
        boss.attackCooldown = 1.35;
        soundEngine.playBossPhase();
        this.shakeIntensity = 0.65;
        this.spawnShockwave(boss.mesh.position.x, 0.4, boss.mesh.position.z, 15, 0xa855f7);
        for (let i = 0; i < 2; i++) {
          const a = i * Math.PI + 0.7;
          const p = this.findSafeSpot(Math.cos(a) * 11.5, Math.sin(a) * 11.5);
          this.city.spawnDestructibleProp('pylon', p.x, p.z, this.currentQuestDef?.id ?? 'boss');
        }
        this.callbacks.onComms({
          speaker: 'Director Voss · Apex Prime',
          role: 'Phase 2 · Solar Beam Protocol',
          text: 'Impressive reflexes—now let’s test you against a focused Genesis Solar Beam!',
          accent: '#ef4444',
        });
      } else if (boss.phase === 2 && ratio <= 0.33) {
        boss.phase = 3;
        boss.speed = 9.4;
        boss.attackCooldown = 1.1;
        if (attachEnemyModel(boss, 'bosses/voss_apex', boss.keepParts ?? [])) playEnemyAnim(boss, 'roar', { force: true });
        soundEngine.playBossPhase();
        this.shakeIntensity = 0.75;
        this.spawnShockwave(boss.mesh.position.x, 0.4, boss.mesh.position.z, 17, 0xef4444);
        this.callbacks.onComms({
          speaker: 'Director Voss · Apex Prime',
          role: 'Phase 3 · Final Overdrive',
          text: 'MAXIMUM OUTPUT! New Meridian belongs to Apex Prime!',
          accent: '#ef4444',
        });
      }
    }
  }

  private damageProp(prop: DestructibleProp, amount: number) {
    if (prop.destroyed) return;
    prop.hp -= amount;
    prop.hitFlashTimer = 0.12;
    if (prop.hp <= 0) {
      prop.destroyed = true;
      this.city.group.remove(prop.mesh);
      this.spawnDebrisBurst(
        prop.position.x,
        prop.height * 0.5,
        prop.position.z,
        prop.kind === 'pylon' ? 14 : 8,
        prop.debrisColor,
      );
      soundEngine.playShatter(prop.kind === 'pylon' ? 1.35 : 0.9);
      this.callbacks.onGainRewards(prop.rewardMoney, prop.rewardXp, 1, 0);
      if (
        prop.kind === 'crate' ||
        prop.kind === 'barrier' ||
        prop.kind === 'relay' ||
        prop.kind === 'pylon' ||
        prop.kind === 'vehicle'
      ) {
        this.advanceObjective(prop.kind);
      }

      if (prop.kind === 'pylon') {
        const remainingPylons = this.countActivePylons();
        if (remainingPylons === 0) {
          soundEngine.playShieldBreak();
          this.callbacks.onEvent('ALL SHIELD PYLONS DESTROYED · BOSS VULNERABLE!', 'skill');
          for (const e of this.enemies) {
            if (e.isBoss && e.alive) {
              e.shieldActive = false;
              e.staggerTimer = 2.2;
              if (e.bossDomeMesh) e.bossDomeMesh.visible = false;
            }
          }
        } else {
          this.callbacks.onEvent(
            `Shield Pylon shattered! (${remainingPylons} remaining)`,
            'mission',
          );
        }
      }
    }
  }

  private countActivePylons(): number {
    let count = 0;
    for (const p of this.city.props) {
      if (!p.destroyed && p.kind === 'pylon') count++;
    }
    return count;
  }

  private applyDamageToPlayer(rawDamage: number, attacker?: EnemyEntity) {
    if (this.invulnTimer > 0 || this.gameOver) return;
    const p = this.kit.passives;
    const bm = this.buff?.spec.buff;
    let dmg = rawDamage * (1 - Math.min(0.6, p.dr)) * (1 - (bm?.dr ?? 0));
    if (p.evasiveFlight && (!this.isGrounded || this.isFlying)) dmg *= 0.65;
    if (this.playerInDome()) dmg *= 0.5;
    if (p.exposedWhilePossessing && this.enemies.some((e) => e.alive && e.st.turned > 0)) dmg *= 1.2;
    if (this.dashTimer > 0 && p.energyCatch && !attacker) {
      this.energy = Math.min(this.maxEnergy, this.energy + 8);
      this.pushDamageTag(this.playerPos.x, this.playerPos.y + 2.2, this.playerPos.z, '+8 ENERGY', 'shield');
      return;
    }
    if (this.shieldHp > 0) {
      const absorbed = Math.min(this.shieldHp, dmg);
      this.shieldHp -= absorbed;
      dmg -= absorbed;
      if (p.energyCatch && !attacker) this.energy = Math.min(this.maxEnergy, this.energy + 8);
      if (attacker && attacker.mesh.position.distanceTo(this.playerPos) < 4.5) {
        if (p.wetOnShieldHit && this.shieldSource === 'water_shield') this.applyStatus(attacker, { wet: 5 });
        if (p.iceArmorChill > 0 && this.shieldSource === 'ice_armor') this.applyStatus(attacker, { chill: p.iceArmorChill });
      }
      if (this.shieldHp <= 0) {
        this.shieldHp = 0;
        if (this.shieldMesh) this.shieldMesh.visible = false;
        soundEngine.playShieldBreak();
        if (p.shieldBreakNova && this.shieldSource === 'ice_armor') {
          this.spawnShockwave(this.playerPos.x, this.playerPos.y + 0.4, this.playerPos.z, 6, 0x7dd3fc);
          for (const e of this.enemies) {
            if (this.canHitEnemy(e) && e.mesh.position.distanceTo(this.playerPos) < 6 + e.radius) this.applyStatus(e, { chill: 50 });
          }
        }
      }
      if (dmg <= 0.5) {
        this.pushDamageTag(this.playerPos.x, this.playerPos.y + 2.2, this.playerPos.z, `ABSORBED ${Math.round(absorbed)}`, 'shield');
        this.invulnTimer = 0.15;
        return;
      }
    } else if (attacker && p.iceArmorChill > 0 && attacker.mesh.position.distanceTo(this.playerPos) < 4.5 && this.buff?.spec.id === 'glacial_form') {
      this.applyStatus(attacker, { chill: 20 });
    }
    const finalDmg = Math.max(2, Math.round(dmg));
    this.hp -= finalDmg;
    if (this.scriptedLoss && this.hp <= this.maxHp * 0.3) {
      // never die in a fight you're meant to lose; end it on the next frame
      // (we may be inside the enemy update loop right now)
      this.hp = Math.max(1, this.hp);
      this.lossPending = true;
      this.invulnTimer = 5;
      return;
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.24);
    this.invulnTimer = 0.22;

    if (this.hp <= 0) {
      this.hp = 0;
      this.gameOver = true;
      this.clearAllPowerEffects();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      this.emitHud();
    }
  }

  /** Physical side of a blast: pushes loose debris and flips traffic cars caught in it. */
  private physicsImpact(x: number, y: number, z: number, radius: number, strength: number) {
    const ph = this.physics;
    if (!ph) return;
    _tmpVec2.set(x, y, z);
    ph.blast(_tmpVec2, radius * 1.3, strength);
    if (strength < 9) return;
    for (const car of this.city.traffic) {
      if (car.wrecked) continue;
      const cp = car.mesh.position;
      const dx = cp.x - x;
      const dz = cp.z - z;
      const d = Math.hypot(dx, dz);
      if (d > radius + 1.5 || Math.abs(y - cp.y) > radius + 2) continue;
      car.wrecked = true;
      this.noteCollateral(cp);
      const k = strength * (1 - Math.min(1, d / (radius + 1.5))) + 4;
      const inv = d > 0.01 ? 1 / d : 0;
      _tmpVec.set(dx * inv * k, 5 + k * 0.55, dz * inv * k);
      const yaw = car.mesh.rotation.y;
      ph.addBox(car.mesh, { x: 0.93, y: 0.62, z: 1.8 }, _tmpVec, {
        life: 9,
        spin: 4,
        density: 0.6,
        offsetY: 0.8,
        ownsMesh: false,
        onExpire: () => {
          // tow truck magic: back into its lane at the far end of the street
          car.mesh.quaternion.identity();
          car.mesh.rotation.set(0, yaw, 0);
          const start = car.direction > 0 ? car.min ?? -car.limit : car.max ?? car.limit;
          if (car.axis === 'x') car.mesh.position.set(start, 0.05, car.laneCoord);
          else car.mesh.position.set(car.laneCoord, 0.05, start);
          car.wrecked = false;
        },
      });
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.35);
      soundEngine.playFx('crash');
      this.callbacks.onEvent('CAR FLIPPED', 'skill');
    }
  }

  private spawnShockwave(x: number, y: number, z: number, maxRadius: number, colorHex: number) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.95, 24),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.rings.push({ mesh, maxScale: maxRadius, life: 0.36, maxLife: 0.36 });
  }

  private spawnDebrisBurst(x: number, y: number, z: number, count: number, colorHex: number) {
    if (this.physics) {
      const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.6 });
      const n = Math.max(3, Math.round(count * 0.6));
      for (let i = 0; i < n; i++) {
        const sx = 0.07 + Math.random() * 0.14;
        const sy = 0.05 + Math.random() * 0.1;
        const sz = 0.07 + Math.random() * 0.14;
        const piece = new THREE.Mesh(new THREE.BoxGeometry(sx * 2, sy * 2, sz * 2), mat);
        piece.castShadow = false;
        piece.position.set(x + (Math.random() - 0.5) * 0.6, Math.max(y, 0.4) + Math.random() * 0.6, z + (Math.random() - 0.5) * 0.6);
        piece.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
        this.scene.add(piece);
        _tmpVec.set((Math.random() - 0.5) * 12, 4 + Math.random() * 8, (Math.random() - 0.5) * 12);
        this.physics.addBox(piece, { x: sx, y: sy, z: sz }, _tmpVec, {
          life: 3 + Math.random() * 2,
          spin: 14,
          restitution: 0.3,
          onExpire: () => piece.geometry.dispose(),
        });
      }
      return;
    }
    const geo = new THREE.BoxGeometry(0.32, 0.26, 0.32);
    const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.6 });
    for (let i = 0; i < count; i++) {
      if (this.debris.length >= MAX_DEBRIS) {
        const oldest = this.debris.shift()!;
        this.scene.remove(oldest.mesh);
      }
      const piece = new THREE.Mesh(geo, mat);
      piece.position.set(x, y + Math.random() * 0.6, z);
      this.scene.add(piece);
      this.debris.push({
        mesh: piece,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          4 + Math.random() * 9,
          (Math.random() - 0.5) * 14,
        ),
        rotSpeed: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
        life: 1.1 + Math.random() * 0.6,
      });
    }
  }

  // =========================================================================
  // PER-FRAME SIMULATION LOOP
  // =========================================================================

  // =========================================================================
  // REACH OBJECTIVES & STREET CRIMES
  // =========================================================================

  private updateReachObjectives() {
    if (!this.activeQuest || this.activeQuest.completed) return;
    const hasReach = this.activeQuest.objectives.some((o) => o.targetKind === 'reach' && o.current < o.required);
    if (!hasReach) return;
    const wp = this.activeQuest.waypoint;
    if ((placeAt(wp.x, wp.z)?.id ?? null) !== (this.inside?.def.id ?? null)) return;
    const d = Math.hypot(wp.x - this.playerPos.x, wp.z - this.playerPos.z);
    if (d < (this.inside ? 1.6 : 4.5)) this.advanceObjective('reach');
  }

  private updateCrimes(dt: number) {
    if (!this.crimesEnabled || this.inside) return;

    // Spawn new crimes around the hero (2-3 at a time)
    this.crimeSpawnTimer -= dt;
    if (this.crimeSpawnTimer <= 0) {
      this.crimeSpawnTimer = (9 + Math.random() * 8) * (1 + (this.progression.fear ?? 10) / 150);
      if (this.crimes.filter((c) => !c.tracked).length < 3) this.spawnCrime();
    }

    for (let i = this.crimes.length - 1; i >= 0; i--) {
      const c = this.crimes[i];
      c.age += dt;
      const dist = Math.hypot(c.x - this.playerPos.x, c.z - this.playerPos.z);

      // Refresh label colour when the hero levels up
      const danger = dangerFor(c.level, this.progression.level);
      const key = `${danger}`;
      if (key !== c.labelKey) {
        c.marker.remove(c.label);
        c.label = makeLabelSprite(`Lv ${c.level} · ${c.template.title}`, DANGER_COLORS[danger]);
        c.label.scale.set(9, 2.25, 1);
        c.label.position.y = 9;
        c.marker.add(c.label);
        c.labelKey = key;
      }
      c.marker.rotation.y += dt * 0.6;

      if (!c.active) {
        if (dist < 26) {
          this.activateCrime(c);
        } else if (!c.tracked && (c.age > 180 || dist > 170)) {
          this.removeCrime(i, null);
        }
        continue;
      }

      if (c.timeLeft !== null) {
        c.timeLeft -= dt;
        if (c.timeLeft <= 0) {
          this.callbacks.onEvent(`${c.template.title}: they got away`, 'alert');
          this.callbacks.onReputation({ trust: -2 }, 'crime_failed');
          this.removeCrime(i, null);
          continue;
        }
      }
      if (dist > 120) {
        this.callbacks.onEvent(`${c.template.title}: you left the scene`, 'alert');
        this.callbacks.onReputation({ trust: -2 }, 'crime_failed');
        this.removeCrime(i, null);
      }
    }
  }

  private spawnCrime() {
    for (let attempt = 0; attempt < 6; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const r = 40 + Math.random() * 50;
      const pos = this.findSafeSpot(this.playerPos.x + Math.cos(a) * r, this.playerPos.z + Math.sin(a) * r);
      const tooClose = this.crimes.some((c) => Math.hypot(c.x - pos.x, c.z - pos.z) < 25);
      const nearQuest =
        this.activeQuest && !this.activeQuest.completed
          ? Math.hypot(this.activeQuest.waypoint.x - pos.x, this.activeQuest.waypoint.z - pos.z) < 30
          : false;
      if (tooClose || nearQuest) continue;

      const district = getDistrictAt(pos.x, pos.z);
      const template = pickTemplate(district.id);
      const level = district.minLevel + Math.floor(Math.random() * (district.maxLevel - district.minLevel + 1));
      this.createCrime(pos, template, level);
      return;
    }
  }

  private createCrime(
    pos: { x: number; z: number },
    template: CrimeTemplate,
    level: number,
    opts: { tracked?: boolean; bonus?: number } = {},
  ) {
    {
      const marker = new THREE.Group();
      const color = new THREE.Color(DANGER_COLORS[dangerFor(level, this.progression.level)]);
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.8, 30, 10, 1, true),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
      );
      beam.position.y = 15;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(2.2, 2.8, 24),
        new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.7, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.1;
      marker.add(beam, ring);
      marker.position.set(pos.x, 0, pos.z);
      const label = new THREE.Sprite();
      marker.add(label);
      this.scene.add(marker);

      this.crimes.push({
        id: this.nextCrimeId++,
        template,
        level,
        x: pos.x,
        z: pos.z,
        active: false,
        timeLeft: null,
        age: 0,
        marker,
        label,
        labelKey: '',
        tracked: opts.tracked,
        bonus: opts.bonus,
      });
    }
  }

  private activateCrime(c: CrimeState) {
    c.active = true;
    c.timeLeft = c.template.timer;
    const [lo, hi] = c.template.count;
    let count = lo + Math.floor(Math.random() * (hi - lo + 1));
    // a feared hero: someone in the crew always runs before you arrive
    if ((this.progression.fear ?? 10) >= 60 && count > 2) count -= 1;
    for (let i = 0; i < count; i++) {
      const kind = c.template.pack[Math.floor(Math.random() * c.template.pack.length)];
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const r = kind === 'sniper' ? 10 + Math.random() * 5 : 3 + Math.random() * 5;
      const pos = this.findSafeSpot(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r);
      this.spawnEnemy(kind, pos.x, pos.z, c.level, { crimeId: c.id });
    }
    soundEngine.playCommsChirp();
    const danger = dangerFor(c.level, this.progression.level);
    this.callbacks.onComms({
      speaker: 'Police Scanner',
      role: `Lv ${c.level} · ${c.template.title}`,
      text: danger === 'deadly' ? `${c.template.alert} They’re way out of your league — back off!` : c.template.alert,
      accent: DANGER_COLORS[danger],
    });
  }

  private onCrimeEnemyDown(crimeId: number) {
    const idx = this.crimes.findIndex((c) => c.id === crimeId);
    if (idx < 0) return;
    const left = this.enemies.filter((e) => e.alive && e.crimeId === crimeId).length;
    if (left > 0) return;
    const c = this.crimes[idx];
    const base = crimeRewards(c.level);
    const mul = (c.bonus ?? 1) * (this.elapsedTime < this.wellFedUntil ? 1.25 : 1);
    const reward = { xp: Math.round(base.xp * mul), money: Math.round(base.money * (c.bonus ?? 1)) };
    soundEngine.playUnlock();
    this.callbacks.onCrimeStopped(c.template.title, reward.xp, reward.money);
    this.removeCrime(idx, null);
  }

  private removeCrime(idx: number, _reason: null) {
    const c = this.crimes[idx];
    this.scene.remove(c.marker);
    for (const e of this.enemies) {
      if (e.crimeId === c.id && e.alive) {
        e.alive = false;
        if (e.telegraphRingMesh) this.scene.remove(e.telegraphRingMesh);
        this.scene.remove(e.mesh);
      }
    }
    this.crimes.splice(idx, 1);
  }

  private clearAllCrimes() {
    for (let i = this.crimes.length - 1; i >= 0; i--) this.removeCrime(i, null);
    this.crimeSpawnTimer = 4;
  }

  private update(dt: number) {
    this.elapsedTime += dt;

    // Hit-stop micro freeze for weighty combat impacts
    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      return;
    }

    this.updateAmbientCity(dt);
    this.atmo.update(dt, this.camera.position, !!this.inside, this.sceneDim);
    this.assets.update(dt, this.elapsedTime);

    if (this.cine) {
      this.updateCinematic(dt);
      return;
    }

    if (this.isPaused && this.showcase) {
      // wardrobe: hero stays animated, camera shows the front
      this.heroRig.root.position.copy(this.playerPos);
      this.heroRig.root.rotation.y = this.playerYaw;
      this.heroModel?.setMotion(0);
      this.heroModel?.update(dt);
      this.updateShowcaseCamera(dt);
      return;
    }
    if (this.isPaused && this.inside) return; // an orbit would leave the room
    if (this.isPaused) {
      // Sweeping sunlit skyline camera orbit on Main Menu / Modals
      this.titleOrbitAngle += dt * 0.14;
      const cx = this.playerPos.x + Math.sin(this.titleOrbitAngle) * 14;
      const cz = this.playerPos.z + Math.cos(this.titleOrbitAngle) * 14;
      this.camera.position.set(cx, this.playerPos.y + 6.5, cz);
      this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.6, this.playerPos.z);
      return;
    }

    if (!this.gameOver) {
      this.updateCooldownsAndRegen(dt);
      this.updateLockOn(dt);
      this.updatePlayerMovement(dt);
      this.updateHeroAnimation(dt);
      this.updateEnemies(dt);
      this.updateDyingEnemies(dt);
      this.updateDashContacts();
      this.updateZones(dt);
      this.updateProjectiles(dt);
      this.updateNearbyNpcAndDistrict();
      this.updatePlacesAndDoors(dt);
      this.updateReachObjectives();
      this.updateCrimes(dt);
    }

    this.updateVfx(dt);
    this.updateCamera(dt);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updateCooldownsAndRegen(dt: number) {
    this.meleeCd = Math.max(0, this.meleeCd - dt);
    for (const id of Object.keys(this.abilityCd)) {
      if (this.abilityCd[id] <= 0) continue;
      this.abilityCd[id] -= dt;
      if (this.abilityCd[id] <= 0) {
        const a = this.kit.actives[id];
        if (a && a.charges > 1) {
          const c = (this.abilityCharges[id] ?? a.charges) + 1;
          this.abilityCharges[id] = Math.min(a.charges, c);
          if (c < a.charges) this.abilityCd[id] = a.cd;
        }
      }
    }
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.punchAnimTimer = Math.max(0, this.punchAnimTimer - dt);
    this.manualLookCooldown = Math.max(0, this.manualLookCooldown - dt);
    this.aerialWarnCooldown = Math.max(0, this.aerialWarnCooldown - dt);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.9);

    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) this.comboCount = 0;
    }

    // Hold LMB or Mobile Strike button to chain melee punches smoothly
    if ((this.isMouseDownLeft || this.virtualAttackHeld) && this.meleeCd <= 0) {
      this.performMelee();
    }

    const p = this.kit.passives;
    const airborne = !this.isGrounded || this.isFlying;
    let hpRegen = 1.2 + p.hpRegen;
    if (this.regenTimer > 0) {
      this.regenTimer -= dt;
      hpRegen += this.regenRate;
    }
    if (p.skyGuardian && airborne) hpRegen += this.maxHp * 0.03;
    this.hp = Math.min(this.maxHp, this.hp + hpRegen * dt);

    const energyRegen = (11 + this.progression.level * 0.2) * p.energyRegenMul * (p.shieldEnergyRegen && this.shieldHp > 0 ? 1.5 : 1);
    if (this.isFlying) {
      this.energy = Math.max(0, this.energy - 8.5 * p.flightDrainMul * dt);
      if (this.energy <= 0.5) this.isFlying = false;
    } else {
      this.energy = Math.min(this.maxEnergy, this.energy + energyRegen * dt);
    }

    this.hasteTimer = Math.max(0, this.hasteTimer - dt);
    this.reactorTimer = Math.max(0, this.reactorTimer - dt);
    if (this.buff) {
      this.buff.t -= dt;
      if (this.buff.t <= 0) {
        this.callbacks.onEvent(`${this.buff.spec.name} ended`, 'mission');
        this.buff = null;
      }
    }
    if (this.shieldTimer > 0) {
      this.shieldTimer -= dt;
      if (this.shieldTimer <= 0) this.shieldHp = 0;
    }
    if (this.shieldMesh) {
      this.shieldMesh.visible = this.shieldHp > 0;
      this.shieldMesh.position.set(this.playerPos.x, this.playerPos.y + 1.1, this.playerPos.z);
    }
    if (this.pendingDive) {
      this.pendingDive.t -= dt;
      if (this.pendingDive.t <= 0) {
        const spec = this.pendingDive.spec;
        this.pendingDive = null;
        this.startDive(spec);
      }
    }

    // Fire auras (passive and Living Flame)
    const bm = this.buff?.spec.buff;
    const auraDps = Math.max(p.auraDps, bm?.auraDps ?? 0);
    const auraR = Math.max(p.auraRadius, bm?.auraRadius ?? 0);
    this.auraAccum += dt;
    if (auraDps > 0 && this.auraAccum >= 0.5) {
      this.auraAccum = 0;
      for (const e of this.enemies) {
        if (this.canHitEnemy(e) && e.mesh.position.distanceTo(this.playerPos) <= auraR + e.radius) {
          this.applyStatus(e, { burn: auraDps, burnDur: 1.5 });
        }
      }
    }
    // Repulsion Field / Sovereign Force
    this.repulseTimer -= dt;
    const pushR = bm?.pushField ?? (p.repulse && this.repulseTimer <= 0 ? 3 : 0);
    if (pushR > 0) {
      if (!bm?.pushField) this.repulseTimer = 1.5;
      for (const e of this.enemies) {
        if (!this.canHitEnemy(e) || e.isBoss) continue;
        const dx = e.mesh.position.x - this.playerPos.x;
        const dz = e.mesh.position.z - this.playerPos.z;
        const d = Math.hypot(dx, dz);
        if (d < pushR && d > 0.01) {
          e.velocity.x += (dx / d) * (bm?.pushField ? 30 * dt : 14);
          e.velocity.z += (dz / d) * (bm?.pushField ? 30 * dt : 14);
        }
      }
    }
    if (bm?.projShield) this.clearEnemyShotsNear(this.playerPos, 6);
  }

  private updatePlayerMovement(dt: number) {
    const pk = this.kit.passives;
    const speedMul = (this.buff?.spec.buff?.speedMul ?? 1) * (this.hasteTimer > 0 ? 1.4 : 1);
    const moveSpeed = (this.isFlying ? 22 * pk.flySpeedMul : 11.2) * speedMul;

    const fwdX = -Math.sin(this.cameraYaw);
    const fwdZ = -Math.cos(this.cameraYaw);
    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);

    let moveX = 0;
    let moveZ = 0;
    if (this.keys.has('KeyW')) {
      moveX += fwdX;
      moveZ += fwdZ;
    }
    if (this.keys.has('KeyS')) {
      moveX -= fwdX;
      moveZ -= fwdZ;
    }
    if (this.keys.has('KeyD')) {
      moveX += rightX;
      moveZ += rightZ;
    }
    if (this.keys.has('KeyA')) {
      moveX -= rightX;
      moveZ -= rightZ;
    }
    if (Math.abs(this.virtualMoveY) > 0.06) {
      moveX += fwdX * this.virtualMoveY;
      moveZ += fwdZ * this.virtualMoveY;
    }
    if (Math.abs(this.virtualMoveX) > 0.06) {
      moveX += rightX * this.virtualMoveX;
      moveZ += rightZ * this.virtualMoveX;
    }

    if (this.autoWalk) {
      if (Math.hypot(moveX, moveZ) > 0.05) {
        this.autoWalk = null; // player took over
      } else {
        const npc = this.city.npcs.find((n) => n.def.id === this.autoWalk!.npcId);
        if (!npc) this.autoWalk = null;
        else {
          const dx = npc.def.position.x - this.playerPos.x;
          const dz = npc.def.position.z - this.playerPos.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 2.3) {
            const cb = this.autoWalk.onArrive;
            this.autoWalk = null;
            this.playerYaw = Math.atan2(dx, dz);
            cb();
          } else {
            moveX = (dx / dist) * 0.75;
            moveZ = (dz / dist) * 0.75;
          }
        }
      }
    }

    const inputLen = Math.hypot(moveX, moveZ);
    let analogMag = Math.min(1, inputLen);
    if (this.walkMode && !this.isFlying) analogMag = Math.min(analogMag, 0.38);
    const lock = this.lockTarget;
    if (lock) {
      // locked on: always face the enemy, whatever way you move
      const tx = lock.mesh.position.x - this.playerPos.x;
      const tz = lock.mesh.position.z - this.playerPos.z;
      let diff = Math.atan2(tx, tz) - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 14);
      if (inputLen > 0.01) {
        const tl = Math.hypot(tx, tz) || 1;
        const along = (moveX * tx + moveZ * tz) / (inputLen * tl);
        this.lockMoveDir = along > 0.45 ? 1 : along < -0.45 ? -1 : 0;
        // combat footwork: a little slower, backing off slower still
        analogMag *= this.lockMoveDir < 0 ? 0.62 : 0.8;
      }
    }
    if (inputLen > 0.01) {
      moveX /= inputLen;
      moveZ /= inputLen;
    }
    if (inputLen > 0.01 && !lock) {
      const desiredYaw = Math.atan2(moveX, moveZ);
      let diff = desiredYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 13);

      // Standard 3D Action RPG Behind-the-Back Follow Camera:
      // Gently swing behind the hero's back when steering forward/left/right (not when backpedaling or manually dragging)
      if (inputLen > 0.12 && this.lookTouchId === null && this.manualLookCooldown <= 0) {
        // Only ease the camera behind the hero while running mostly forward. Sideways or
        // backward input moves the hero across/toward the screen without spinning the view.
        const moveDotCamFwd = moveX * fwdX + moveZ * fwdZ;
        if (moveDotCamFwd > 0.5) {
          const targetCamYaw = Math.atan2(moveX, moveZ) + Math.PI;
          let camDiff = targetCamYaw - this.cameraYaw;
          while (camDiff > Math.PI) camDiff -= Math.PI * 2;
          while (camDiff < -Math.PI) camDiff += Math.PI * 2;
          this.cameraYaw += camDiff * Math.min(1, dt * 1.4 * (moveDotCamFwd - 0.5) * 2);
        }
      }
    }

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      const dashSpeed = this.chargeState ? 32 : this.isFlying && pk.flySpeedMul > 2 ? 48 : 30;
      if (this.dashTimer <= 0) this.chargeState = null;
      this.playerVel.x = this.dashDir.x * dashSpeed;
      this.playerVel.z = this.dashDir.z * dashSpeed;
    } else {
      const targetVx = moveX * moveSpeed * analogMag;
      const targetVz = moveZ * moveSpeed * analogMag;
      const accel = this.isGrounded || this.isFlying ? 14 : 5.5;
      this.playerVel.x += (targetVx - this.playerVel.x) * Math.min(1, dt * accel);
      this.playerVel.z += (targetVz - this.playerVel.z) * Math.min(1, dt * accel);
    }

    // Jump, Double-Jump / Hover & Free Flight
    const spaceHeld = this.keys.has('Space') || this.virtualJumpHeld;
    const spaceJustPressed = spaceHeld && !this.jumpHeldPrev;
    this.jumpHeldPrev = spaceHeld;

    if (this.isFlying) {
      let targetVy = 0;
      if (spaceHeld) targetVy = 14 * Math.sqrt(pk.flySpeedMul);
      else if (this.keys.has('ControlLeft') || this.keys.has('KeyX') || this.virtualDescendHeld) {
        targetVy = -14;
      }
      this.playerVel.y += (targetVy - this.playerVel.y) * Math.min(1, dt * 8);
    } else {
      if (spaceJustPressed) {
        if (this.isGrounded) {
          this.advanceObjective('jump');
          this.playerVel.y = 12.6 * Math.sqrt(pk.jumpMul);
          this.isGrounded = false;
          this.hasDoubleJumped = false;
        } else if (!this.hasDoubleJumped && pk.doubleJump) {
          this.playerVel.y = 13.5 * Math.sqrt(pk.jumpMul);
          this.hasDoubleJumped = true;
          soundEngine.playDash();
          this.spawnShockwave(this.playerPos.x, this.playerPos.y, this.playerPos.z, 2.2, 0x38bdf8);
        }
      }
      // Subtle hover glide at R1+ when holding Space while falling
      const hoverFall = pk.doubleJump && spaceHeld && this.playerVel.y < 0 && !this.diveSpec;
      if (pk.hover && hoverFall && this.energy > 1) {
        // Hover: hold position in the air
        this.hoverTime += dt;
        this.energy = Math.max(0, this.energy - 6 * dt);
        this.playerVel.y += (0 - this.playerVel.y) * Math.min(1, dt * 8);
      } else {
        this.playerVel.y -= (hoverFall ? GRAVITY * 0.25 : GRAVITY) * dt;
        if (hoverFall && this.playerVel.y < -3.2) this.playerVel.y = -3.2;
      }
    }

    // Integrate & resolve building collisions
    const bx = this.inside?.bounds;
    const nextX = bx
      ? Math.max(bx.minX, Math.min(bx.maxX, this.playerPos.x + this.playerVel.x * dt))
      : Math.max(-this.city.worldRadius, Math.min(this.city.worldRadius, this.playerPos.x + this.playerVel.x * dt));
    const nextZ = bx
      ? Math.max(bx.minZ, Math.min(bx.maxZ, this.playerPos.z + this.playerVel.z * dt))
      : Math.max(-this.city.worldRadius, Math.min(64, this.playerPos.z + this.playerVel.z * dt));
    let nextY = this.playerPos.y + this.playerVel.y * dt;
    if (bx && nextY > bx.h - 1.95) {
      nextY = bx.h - 1.95; // bump your head on the ceiling
      if (this.playerVel.y > 0) this.playerVel.y = 0;
    }

    let resolvedX = nextX;
    let resolvedZ = nextZ;
    let roofFloor = 0;

    for (const b of this.activeColliders) {
      const insideX = resolvedX >= b.minX - 0.55 && resolvedX <= b.maxX + 0.55;
      const insideZ = resolvedZ >= b.minZ - 0.55 && resolvedZ <= b.maxZ + 0.55;
      if (insideX && insideZ) {
        if (this.playerPos.y >= b.height - 0.45 && nextY <= b.height) {
          roofFloor = Math.max(roofFloor, b.height);
        } else if (nextY < b.height - 0.45) {
          // Push out along nearest axis
          const dl = Math.abs(resolvedX - (b.minX - 0.55));
          const dr = Math.abs(resolvedX - (b.maxX + 0.55));
          const df = Math.abs(resolvedZ - (b.minZ - 0.55));
          const db = Math.abs(resolvedZ - (b.maxZ + 0.55));
          const m = Math.min(dl, dr, df, db);
          if (m === dl) resolvedX = b.minX - 0.55;
          else if (m === dr) resolvedX = b.maxX + 0.55;
          else if (m === df) resolvedZ = b.minZ - 0.55;
          else resolvedZ = b.maxZ + 0.55;
        }
      }
    }

    if (nextY <= roofFloor) {
      const impactSpeed = -this.playerVel.y;
      nextY = roofFloor;
      this.playerVel.y = 0;
      if (!this.isGrounded && this.diveSpec) {
        this.diveImpact();
      } else if (!this.isGrounded && impactSpeed > 15) {
        if (pk.landingShock > 0) {
          this.spawnShockwave(resolvedX, nextY + 0.1, resolvedZ, 5, 0xf59e0b);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.3);
          for (const e of this.enemies) {
            if (this.canHitEnemy(e) && Math.hypot(e.mesh.position.x - resolvedX, e.mesh.position.z - resolvedZ) <= 5 + e.radius) {
              this.damageEnemy(e, pk.landingShock, true, true, 0, 0, 0, { heavy: true });
            }
          }
        }
        if (pk.controlledLanding) {
          this.invulnTimer = Math.max(this.invulnTimer, 1);
          this.dashCd = 0;
        }
        // Hero superhero landing shock & nearby civilians cheer!
        this.spawnShockwave(resolvedX, nextY + 0.08, resolvedZ, 3.0, this.heroRig.auraColor.getHex());
        for (const civ of this.city.civilians) {
          if (civ.position.distanceTo(this.playerPos) < 12 && Math.random() < cheerChance(this.progression.trust ?? 50)) {
            civ.cheerTimer = 2.6;
          }
        }
      }
      this.isGrounded = true;
      this.isFlying = false;
    } else {
      this.isGrounded = false;
    }

    this.playerPos.set(resolvedX, Math.min(62, nextY), resolvedZ);
    this.heroRig.root.position.copy(this.playerPos);
    this.heroRig.root.rotation.y = this.playerYaw;
  }

  private updateHeroAnimation(dt: number) {
    if (this.heroModel) {
      this.animateHeroModel(dt);
      return;
    }
    const speed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const rig = this.heroRig;

    // Flight lean or running stride
    if (this.isFlying) {
      rig.bodyGroup.rotation.x = 0.55;
      rig.leftLeg.rotation.x = 0.25;
      rig.rightLeg.rotation.x = 0.1;
      rig.leftArm.rotation.x = -0.35;
      rig.rightArm.rotation.x = -0.35;
    } else {
      rig.bodyGroup.rotation.x = this.diveSpec ? 0.75 : Math.min(0.22, speed * 0.012);
      if (this.isGrounded && speed > 0.6) {
        const stride = Math.sin(this.elapsedTime * 12) * Math.min(0.85, speed * 0.055);
        rig.leftLeg.rotation.x = stride;
        rig.rightLeg.rotation.x = -stride;
        if (this.punchAnimTimer <= 0) {
          rig.leftArm.rotation.x = -stride * 0.7;
          rig.rightArm.rotation.x = stride * 0.7;
        }
      } else {
        rig.leftLeg.rotation.x *= 0.85;
        rig.rightLeg.rotation.x *= 0.85;
        if (this.punchAnimTimer <= 0) {
          rig.leftArm.rotation.x *= 0.85;
          rig.rightArm.rotation.x *= 0.85;
        }
      }
    }

    // Punch animation
    if (this.punchAnimTimer > 0) {
      const p = Math.sin((this.punchAnimTimer / 0.24) * Math.PI);
      if (this.punchArmToggle) {
        rig.rightArm.rotation.x = -1.75 * p;
        rig.leftArm.rotation.x = 0.35 * p;
      } else {
        rig.leftArm.rotation.x = -1.75 * p;
        rig.rightArm.rotation.x = 0.35 * p;
      }
    }

    // Thruster flames active during flight, dash, or double-jump
    const thrustersOn = this.isFlying || this.dashTimer > 0 || !this.isGrounded;
    for (const f of rig.thrusterFlames) {
      f.visible = thrustersOn;
      if (thrustersOn) {
        f.scale.y = 0.8 + Math.sin(this.elapsedTime * 35) * 0.35;
      }
    }

    if (rig.capePivot) {
      rig.capePivot.rotation.x = 0.14 + Math.min(0.85, speed * 0.04) + Math.sin(this.elapsedTime * 7) * 0.06;
    }
    if (rig.orbsGroup) {
      rig.orbsGroup.rotation.y += dt * 2.4;
    }
    if (rig.shieldShardsGroup) {
      rig.shieldShardsGroup.rotation.y -= dt * 1.9;
    }
    if (rig.crownGroup) {
      rig.crownGroup.rotation.y += dt * 1.6;
    }
    if (rig.haloMesh) {
      rig.haloMesh.rotation.z += dt * 1.3;
    }
    if (rig.phaseBladesGroup) {
      rig.phaseBladesGroup.position.y = 1.54 + Math.sin(this.elapsedTime * 4) * 0.05;
    }
  }

  // =========================================================================
  // ENEMY & MULTI-PHASE TELEGRAPHED BOSS AI
  // =========================================================================

  private updateEnemies(dt: number) {
    const activePylons = this.countActivePylons();

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) {
        this.enemies.splice(i, 1);
        continue;
      }
      updateEnemyModel(e, dt);

      // Update world HP bar billboard
      const hpRatio = Math.max(0, e.hp / e.maxHp);
      e.hpBarFill.scale.x = Math.max(0.001, hpRatio);
      e.hpBarBg.lookAt(this.camera.position);
      e.hpBarFill.lookAt(this.camera.position);

      // Primal Inferno Burn DoT tick
      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        e.burnTickAccum += dt;
        if (e.burnMesh) {
          e.burnMesh.visible = true;
          e.burnMesh.rotation.y += dt * 8;
        }
        if (e.burnTickAccum >= 0.5) {
          e.burnTickAccum = 0;
          if (!e.shieldActive) {
            const tickDmg = Math.max(1, Math.round(e.burnDps * 0.5));
            e.hp -= tickDmg;
            soundEngine.playBurnTick();
            this.pushDamageTag(
              e.mesh.position.x,
              e.mesh.position.y + e.height + 0.25,
              e.mesh.position.z,
              `${tickDmg} BURN`,
              'burn',
            );
            if (e.isBoss && e.hp > 0) this.checkBossPhaseTransition(e);
            if (e.hp <= 0) {
              this.damageEnemy(e, 1, false, false, 0, 0, 0);
              continue;
            }
          }
        }
      } else if (e.burnMesh) {
        e.burnMesh.visible = false;
      }

      // Boss Pylon Shield state sync (Krell & Voss)
      if (e.kind === 'boss_krell' || e.kind === 'boss_voss') {
        e.shieldActive = activePylons > 0;
        if (e.bossDomeMesh) {
          e.bossDomeMesh.visible = e.shieldActive;
          if (e.shieldActive) e.bossDomeMesh.rotation.y += dt * 1.4;
        }
      }

      if (e.rotorMesh) e.rotorMesh.rotation.y += dt * 12;
      if (e.wingsMesh) e.wingsMesh.rotation.z = Math.sin(this.elapsedTime * 4) * 0.08;

      if (this.tickEnemyStatus(e, dt)) continue;

      if (e.staggerTimer > 0) {
        e.staggerTimer -= dt;
        if (e.laserMesh) e.laserMesh.visible = false;
        continue;
      }
      const slow = 1 - Math.min(0.6, (e.st.chill / 100) * 0.6);

      const dx = this.playerPos.x - e.mesh.position.x;
      const dz = this.playerPos.z - e.mesh.position.z;
      const dist = Math.hypot(dx, dz) || 0.01;
      const dirX = dx / dist;
      const dirZ = dz / dist;

      if (e.idleBeyond && dist > e.idleBeyond) {
        if (e.laserMesh) e.laserMesh.visible = false;
        continue;
      }

      // The bag thief: runs for it, slows down when you fall behind, gives up when you catch him
      if (e.fleeTo) {
        const tx = e.fleeTo.x - e.mesh.position.x;
        const tz = e.fleeTo.z - e.mesh.position.z;
        const td = Math.hypot(tx, tz);
        if (dist < 2.6) {
          this.killEnemy(e, true);
          this.callbacks.onComms({ speaker: 'Bag thief', role: 'Caught', text: 'Okay, okay! Take the stupid bag!', accent: '#f59e0b' });
          continue;
        }
        // run away from you, but along the street toward his hideout
        let mx = -dirX * 0.45 + (td > 1 ? (tx / td) * 0.55 : 0);
        let mz = -dirZ * 0.45 + (td > 1 ? (tz / td) * 0.55 : 0);
        const ml = Math.hypot(mx, mz) || 1;
        mx /= ml;
        mz /= ml;
        const pace = dist > 26 ? 0.25 : dist > 16 ? 0.7 : 1;
        const nx = e.mesh.position.x + mx * e.speed * pace * slow * dt;
        const nz = e.mesh.position.z + mz * e.speed * pace * slow * dt;
        const blocked = (x: number, z: number) =>
          this.city.colliders.some((b) => x > b.minX - 0.6 && x < b.maxX + 0.6 && z > b.minZ - 0.6 && z < b.maxZ + 0.6);
        // slide along walls instead of walking into them
        if (!blocked(nx, nz)) {
          e.mesh.position.x = nx;
          e.mesh.position.z = nz;
        } else if (!blocked(nx, e.mesh.position.z)) e.mesh.position.x = nx;
        else if (!blocked(e.mesh.position.x, nz)) e.mesh.position.z = nz;
        e.mesh.rotation.y = Math.atan2(mx, mz);
        continue;
      }

      // Face player
      e.mesh.rotation.y = Math.atan2(dirX, dirZ);

      // Apply velocity & friction
      e.mesh.position.x += e.velocity.x * dt;
      e.mesh.position.z += e.velocity.z * dt;
      e.velocity.x *= Math.pow(0.05, dt);
      e.velocity.z *= Math.pow(0.05, dt);

      if (e.kind !== 'drone' && e.kind !== 'boss_voss') {
        e.mesh.position.y += e.velocity.y * dt;
        if (e.mesh.position.y > 0) {
          e.velocity.y -= GRAVITY * dt;
        } else {
          e.mesh.position.y = 0;
          e.velocity.y = 0;
        }
      } else if (e.kind === 'drone') {
        e.mesh.position.y = 3.8 + Math.sin(this.elapsedTime * 3.5 + e.id) * 0.3;
      } else if (e.kind === 'boss_voss') {
        e.mesh.position.y = 1.6 + Math.sin(this.elapsedTime * 2.8) * 0.45;
      }

      // Boss Telegraphed Attack Execution
      if (e.isBoss && e.telegraphKind) {
        e.telegraphTimer -= dt;
        const progress = 1 - Math.max(0, e.telegraphTimer / e.telegraphMax);

        if (e.telegraphKind === 'slam' && e.telegraphRingMesh) {
          e.telegraphRingMesh.visible = true;
          e.telegraphRingMesh.position.set(e.telegraphTarget.x, 0.14, e.telegraphTarget.z);
          const sc = e.telegraphRadius * (0.35 + progress * 0.65);
          e.telegraphRingMesh.scale.set(sc, sc, 1);
        } else if (e.telegraphKind === 'beam' && e.laserMesh) {
          e.laserMesh.visible = true;
          e.laserMesh.scale.set(1 + progress * 0.8, 1 + progress * 0.8, 32);
        }

        if (e.telegraphTimer <= 0) {
          if (e.telegraphKind === 'slam') {
            if (e.telegraphRingMesh) e.telegraphRingMesh.visible = false;
            soundEngine.playShatter(1.3);
            this.shakeIntensity = Math.max(this.shakeIntensity, 0.42);
            this.spawnShockwave(e.telegraphTarget.x, 0.25, e.telegraphTarget.z, e.telegraphRadius, 0xef4444);
            const pDist = Math.hypot(
              this.playerPos.x - e.telegraphTarget.x,
              this.playerPos.z - e.telegraphTarget.z,
            );
            if (pDist <= e.telegraphRadius && this.playerPos.y < 3.6) {
              this.applyDamageToPlayer(this.enemyDmg(e) * 1.45, e);
            }
          } else if (e.telegraphKind === 'beam') {
            if (e.laserMesh) e.laserMesh.visible = false;
            soundEngine.playPlasma(true);
            // Fire a 3-bolt super solar volley along aim line
            this.fireEnemyProjectile(e, 34, this.enemyDmg(e) * 1.2, 0xf97316, -0.14);
            this.fireEnemyProjectile(e, 38, this.enemyDmg(e) * 1.35, 0xf97316, 0);
            this.fireEnemyProjectile(e, 34, this.enemyDmg(e) * 1.2, 0xf97316, 0.14);
          }
          e.telegraphKind = null;
          e.telegraphLabel = null;
          e.attackTimer = e.attackCooldown;
        }
        continue;
      }

      // Engage if player within 56m (or boss always active within 70m)
      if (dist > (e.isBoss ? 72 : 54)) continue;

      // Locomotion toward preferred combat distance
      const idealDist =
        e.kind === 'brawler' || e.kind === 'boss_sledge'
          ? 2.6
          : e.kind === 'sniper'
            ? 24
            : 13;

      if (dist > idealDist) {
        e.mesh.position.x += dirX * e.speed * slow * dt;
        e.mesh.position.z += dirZ * e.speed * slow * dt;
      } else if (e.kind === 'sniper' && dist < 14) {
        e.mesh.position.x -= dirX * e.speed * 0.75 * slow * dt;
        e.mesh.position.z -= dirZ * e.speed * 0.75 * slow * dt;
      } else if (e.kind === 'drone' || e.kind === 'boss_voss') {
        // Strafe orbit
        e.mesh.position.x += -dirZ * e.strafeSign * e.speed * 0.65 * slow * dt;
        e.mesh.position.z += dirX * e.strafeSign * e.speed * 0.65 * slow * dt;
      }

      if (e.leftLeg && e.rightLeg) {
        const w = Math.sin(this.elapsedTime * 8 + e.id) * 0.45;
        e.leftLeg.rotation.x = w;
        e.rightLeg.rotation.x = -w;
      }

      // Attack AI
      e.attackTimer -= dt * slow;

      // Holo-Sniper Red Laser Sight Telegraph (0.85s lock-on before firing)
      if (e.kind === 'sniper' && e.laserMesh) {
        if (dist <= e.attackRange && e.attackTimer <= 0.85 && e.attackTimer > 0) {
          e.laserMesh.visible = true;
          e.laserMesh.scale.set(1, 1, Math.min(38, dist));
        } else {
          e.laserMesh.visible = false;
        }
      }

      if (e.attackTimer <= 0 && dist <= e.attackRange) {
        if (e.kind === 'brawler') {
          e.attackTimer = e.attackCooldown;
          playEnemyAnim(e, Math.random() < 0.25 ? 'attack_heavy' : 'attack', { force: true });
          if (e.weaponArm) e.weaponArm.rotation.x = -1.2;
          soundEngine.playPunch(false);
          if (dist <= e.attackRange + 0.8 && this.playerPos.y < 2.6) {
            this.applyDamageToPlayer(this.enemyDmg(e), e);
          }
        } else if (e.kind === 'boss_sledge') {
          // Telegraphed Red Hydraulic Hammer Slam!
          e.telegraphKind = 'slam';
          e.telegraphMax = e.phase === 2 ? 0.9 : 1.15;
          e.telegraphTimer = e.telegraphMax;
          e.telegraphRadius = e.phase === 2 ? 8.8 : 7.0;
          e.telegraphTarget.set(this.playerPos.x, 0, this.playerPos.z);
          e.telegraphLabel = 'SEISMIC HAMMER SLAM · DODGE RED RING!';
          playEnemyAnim(e, 'slam', { force: true, speed: 1.15 / e.telegraphMax });
          soundEngine.playTelegraphWarning();
        } else if (e.kind === 'boss_krell') {
          if (Math.random() < 0.55) {
            e.telegraphKind = 'slam';
            e.telegraphMax = 1.15;
            e.telegraphTimer = e.telegraphMax;
            e.telegraphRadius = e.phase === 2 ? 10.0 : 8.0;
            e.telegraphTarget.set(this.playerPos.x, 0, this.playerPos.z);
            e.telegraphLabel = 'AEGIS SHOCKWAVE · EVADE DANGER ZONE!';
            playEnemyAnim(e, 'attack_heavy', { force: true });
            soundEngine.playTelegraphWarning();
          } else {
            e.attackTimer = e.attackCooldown;
            playEnemyAnim(e, 'chain_pull', { force: true });
            this.fireEnemyProjectile(e, 26, this.enemyDmg(e), 0x38bdf8, -0.1);
            this.fireEnemyProjectile(e, 26, this.enemyDmg(e), 0x38bdf8, 0.1);
          }
        } else if (e.kind === 'boss_voss') {
          if (e.phase >= 2 && Math.random() < 0.5) {
            e.telegraphKind = 'beam';
            e.telegraphMax = 1.05;
            e.telegraphTimer = e.telegraphMax;
            e.telegraphLabel = 'APEX SOLAR BEAM · BLINK OR DASH!';
            playEnemyAnim(e, 'cast', { force: true });
            soundEngine.playTelegraphWarning();
          } else {
            e.telegraphKind = 'slam';
            e.telegraphMax = e.phase === 3 ? 0.85 : 1.1;
            e.telegraphTimer = e.telegraphMax;
            e.telegraphRadius = e.phase === 3 ? 10.5 : 8.2;
            e.telegraphTarget.set(this.playerPos.x, 0, this.playerPos.z);
            e.telegraphLabel = 'APEX METEOR DETONATION · CLEAR ZONE!';
            playEnemyAnim(e, e.model?.actions.has('throw') ? 'throw' : 'cast', { force: true });
            soundEngine.playTelegraphWarning();
          }
        } else {
          // Drone, Sniper, Enforcer, Mech, Medic, Spark ranged attacks
          e.attackTimer = e.attackCooldown;
          if (e.kind === 'medic') {
            let patient: EnemyEntity | null = null;
            for (const o of this.enemies) {
              if (o === e || !o.alive || o.hp >= o.maxHp) continue;
              if (Math.hypot(o.mesh.position.x - e.mesh.position.x, o.mesh.position.z - e.mesh.position.z) > 10) continue;
              if (!patient || o.hp / o.maxHp < patient.hp / patient.maxHp) patient = o;
            }
            if (patient) {
              const heal = Math.round(patient.maxHp * 0.15);
              patient.hp = Math.min(patient.maxHp, patient.hp + heal);
              playEnemyAnim(e, 'heal', { force: true });
              this.spawnShockwave(patient.mesh.position.x, 0.3, patient.mesh.position.z, 2.6, 0x4ade80);
              this.pushDamageTag(patient.mesh.position.x, patient.mesh.position.y + patient.height + 0.3, patient.mesh.position.z, `+${heal}`, 'heal');
            } else {
              playEnemyAnim(e, 'attack', { force: true });
              this.fireEnemyProjectile(e, 24, this.enemyDmg(e), 0x4ade80, 0);
            }
            continue;
          }
          if (e.kind === 'spark') {
            playEnemyAnim(e, 'cast', { force: true });
            for (const off of [-0.16, 0, 0.16]) this.fireEnemyProjectile(e, 30, this.enemyDmg(e) * (off === 0 ? 1 : 0.6), 0xa855f7, off);
            continue;
          }
          playEnemyAnim(e, e.kind === 'drone' ? 'shoot' : 'attack', { force: true });
          const speed = e.kind === 'sniper' ? 46 : e.kind === 'mech' ? 28 : 25;
          const color = e.kind === 'sniper' ? 0xef4444 : e.kind === 'enforcer' ? 0x38bdf8 : 0xf97316;
          this.fireEnemyProjectile(e, speed, this.enemyDmg(e), color, 0);
          if (e.kind === 'mech') {
            this.fireEnemyProjectile(e, speed, this.enemyDmg(e) * 0.8, color, 0.12);
          }
        }
      } else if (e.weaponArm) {
        e.weaponArm.rotation.x *= 0.85;
      }
    }
  }

  private fireEnemyProjectile(
    enemy: EnemyEntity,
    speed: number,
    damage: number,
    colorHex: number,
    yawOffset: number,
  ) {
    const originY = enemy.mesh.position.y + enemy.height * 0.65;
    _tmpVec
      .set(
        this.playerPos.x - enemy.mesh.position.x,
        this.playerPos.y + 1.2 - originY,
        this.playerPos.z - enemy.mesh.position.z,
      )
      .normalize();
    if (yawOffset !== 0) {
      _tmpVec.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yawOffset);
    }

    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(enemy.isBoss ? 0.3 : 0.2, 8, 6),
      new THREE.MeshBasicMaterial({ color: colorHex }),
    );
    mesh.position.set(enemy.mesh.position.x, originY, enemy.mesh.position.z);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      velocity: _tmpVec.clone().multiplyScalar(speed),
      fromPlayer: false,
      damage,
      splashRadius: 0,
      applyBurnDps: 0,
      life: 2.6,
    });
  }

  private updateProjectiles(dt: number) {
    const p = this.kit.passives;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;

      // Homing steering
      if (pr.fromPlayer && pr.homingTarget !== undefined) {
        let t = pr.homingTarget;
        if (!t || !this.canHitEnemy(t)) {
          t = null;
          let best = 30;
          for (const e of this.enemies) {
            if (!this.canHitEnemy(e) || pr.hitIds?.has(e.id)) continue;
            const d = e.mesh.position.distanceTo(pr.mesh.position);
            if (d < best) {
              best = d;
              t = e;
            }
          }
          pr.homingTarget = t;
        }
        if (t) {
          const speed = pr.velocity.length();
          _tmpVec2.set(t.mesh.position.x - pr.mesh.position.x, t.mesh.position.y + t.height * 0.55 - pr.mesh.position.y, t.mesh.position.z - pr.mesh.position.z).normalize().multiplyScalar(speed);
          pr.velocity.lerp(_tmpVec2, Math.min(1, dt * 6)).setLength(speed);
        }
      }

      // Enemy shots: telekinetic catch, domes, walls
      if (!pr.fromPlayer) {
        const dPlayer = pr.mesh.position.distanceTo(this.playerPos);
        if (p.forceCatch && dPlayer < 3.2 && !pr.hitIds) {
          pr.hitIds = new Set();
          pr.velocity.multiplyScalar(0.3);
          if (Math.random() < 0.35) pr.life = 0;
        }
        for (const z of this.zones) {
          const zt = z.spec.zone?.type;
          if ((zt === 'dome' || zt === 'wall') && Math.hypot(pr.mesh.position.x - z.x, pr.mesh.position.z - z.z) <= z.spec.radius) pr.life = 0;
        }
      }

      pr.mesh.position.addScaledVector(pr.velocity, dt);
      if (pr.spin) {
        pr.mesh.rotation.x += dt * 8;
        pr.mesh.rotation.y += dt * 5;
        pr.velocity.y -= 4 * dt;
      }

      let hit = pr.life <= 0 || pr.mesh.position.y <= 0.1;
      const spec = pr.spec;
      const fx: HitFx = {
        heavy: spec?.heavy,
        status: spec?.status,
        magic: spec?.tome === 'energy',
        fire: spec?.tome === 'fire',
      };

      if (!hit && pr.fromPlayer) {
        for (const e of this.enemies) {
          if (!this.canHitEnemy(e) || pr.hitIds?.has(e.id)) continue;
          const dist = Math.hypot(e.mesh.position.x - pr.mesh.position.x, e.mesh.position.z - pr.mesh.position.z);
          if (
            dist <= e.radius + 0.6 &&
            pr.mesh.position.y >= e.mesh.position.y - 0.6 &&
            pr.mesh.position.y <= e.mesh.position.y + e.height + 0.8
          ) {
            const v = pr.velocity.clone().setY(0).normalize();
            const knock = spec?.knock ?? 0;
            this.damageEnemy(e, pr.damage, pr.splashRadius > 0, pr.splashRadius > 0 || !!spec?.heavy, pr.applyBurnDps, v.x * knock, v.z * knock, fx);
            pr.hitIds?.add(e.id);
            if ((pr.pierceLeft ?? 0) > 0) {
              pr.pierceLeft! -= 1;
              pr.homingTarget = pr.homingTarget === undefined ? undefined : null;
            } else {
              hit = true;
            }
            break;
          }
        }
        if (!hit) {
          for (const prop of this.city.props) {
            if (prop.destroyed) continue;
            const dist = Math.hypot(prop.position.x - pr.mesh.position.x, prop.position.z - pr.mesh.position.z);
            if (dist <= prop.radius + 0.45 && pr.mesh.position.y <= prop.height + 0.6) {
              hit = true;
              this.damageProp(prop, pr.damage * 1.2 * p.propMul);
              break;
            }
          }
        }
        if (!hit && pr.spin && this.isInsideBuilding(pr.mesh.position.x, pr.mesh.position.y, pr.mesh.position.z)) hit = true;

        if (hit && pr.splashRadius > 0) {
          const col = spec ? this.colorNum(spec.color) : 0xf97316;
          this.spawnShockwave(pr.mesh.position.x, Math.max(0.2, pr.mesh.position.y), pr.mesh.position.z, pr.splashRadius, col);
          this.physicsImpact(pr.mesh.position.x, pr.mesh.position.y, pr.mesh.position.z, pr.splashRadius, spec?.heavy ? 12 : 7);
          soundEngine.playShatter(1.1);
          if (pr.spin) this.spawnDebrisBurst(pr.mesh.position.x, pr.mesh.position.y, pr.mesh.position.z, 8, 0x94a3b8);
          for (const e of this.enemies) {
            if (!this.canHitEnemy(e) || pr.hitIds?.has(e.id)) continue;
            if (e.mesh.position.distanceTo(pr.mesh.position) <= pr.splashRadius + e.radius) {
              this.damageEnemy(e, pr.damage * 0.6, true, true, pr.applyBurnDps, 0, 0, { ...fx, noTag: false });
            }
          }
          for (const prop of this.city.props) {
            if (!prop.destroyed && prop.position.distanceTo(pr.mesh.position) <= pr.splashRadius) {
              this.damageProp(prop, pr.damage * p.propMul);
            }
          }
        }
      } else if (!hit && !pr.fromPlayer) {
        const dx = pr.mesh.position.x - this.playerPos.x;
        const dz = pr.mesh.position.z - this.playerPos.z;
        const dy = Math.abs(pr.mesh.position.y - (this.playerPos.y + 1.1));
        if (Math.hypot(dx, dz) < 0.85 && dy < 1.15) {
          hit = true;
          this.applyDamageToPlayer(pr.damage);
        }
      }

      if (hit) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  // =========================================================================
  // LIVING CITY ANIMATIONS (CLOUDS, BOATS, TRAFFIC, NPCs, 28 CIVILIANS)
  // =========================================================================

  private updateAmbientCity(dt: number) {
    // Drifting clouds
    for (const c of this.city.clouds) {
      c.position.x += dt * 1.2;
      if (c.position.x > 110) c.position.x = -110;
    }

    this.city.landmarks.update(dt, this.elapsedTime);
    if (this.scriptedLoss && !this.isPaused) {
      this.scriptedLoss.timer += dt;
      if (this.lossPending || this.scriptedLoss.timer > 75) {
        this.lossPending = false;
        this.triggerScriptedLoss();
      }
    }

    // Bobbing harbor boats
    for (const b of this.city.boats) {
      b.mesh.position.y = b.baseY + Math.sin(this.elapsedTime * 1.6 + b.phase) * 0.16;
      b.mesh.rotation.z = Math.sin(this.elapsedTime * 1.2 + b.phase) * 0.04;
    }

    // Moving traffic cars
    for (const car of this.city.traffic) {
      if (car.wrecked) continue;
      const lo = car.min ?? -car.limit;
      const hi = car.max ?? car.limit;
      const p = car.mesh.position;
      if (car.axis === 'x') {
        p.x += car.direction * car.speed * dt;
        if (p.x > hi) p.x = lo;
        if (p.x < lo) p.x = hi;
      } else {
        p.z += car.direction * car.speed * dt;
        if (p.z > hi) p.z = lo;
        if (p.z < lo) p.z = hi;
      }
    }

    // Named NPC idle animations & floating markers
    for (const npc of this.city.npcs) {
      if (npc.markerGroup.visible) {
        npc.markerDiamond.rotation.y += dt * 2.2;
        npc.markerDiamond.position.y = Math.sin(this.elapsedTime * 3.5) * 0.14;
      }
      npc.head.rotation.y = Math.sin(this.elapsedTime * 1.3 + npc.def.position.x) * 0.2;
      if (npc.model && npc.mesh.visible) {
        const near = Math.hypot(npc.def.position.x - this.playerPos.x, npc.def.position.z - this.playerPos.z) < 5;
        playPerson(npc.model, near ? 'talk' : 'idle');
        npc.model.mixer.update(dt);
        if (near) npc.mesh.rotation.y = Math.atan2(this.playerPos.x - npc.mesh.position.x, this.playerPos.z - npc.mesh.position.z);
      }
    }
    if (this.inside) for (const pm of this.decorPeople) pm.mixer.update(dt);

    // Strolling civilians (flee enemies, cheer for a trusted hero, back away from a feared one)
    const lowTrust = (this.progression.trust ?? 50) < 35;
    const cityR = this.city.worldRadius;
    for (const civ of this.city.civilians) {
      // far-away pedestrians: hide and skip (saves draw calls on phones)
      const far = Math.abs(civ.position.x - this.playerPos.x) > 90 || Math.abs(civ.position.z - this.playerPos.z) > 90;
      civ.mesh.visible = !far && !this.inside;
      if (far || this.inside) continue;
      if (civ.cheerTimer > 0) {
        civ.cheerTimer -= dt;
        civ.leftArm.rotation.x = -2.6 + Math.sin(this.elapsedTime * 14 + civ.phase) * 0.35;
        civ.rightArm.rotation.x = -2.6 - Math.sin(this.elapsedTime * 14 + civ.phase) * 0.35;
        civ.leftLeg.rotation.x = 0;
        civ.rightLeg.rotation.x = 0;
        civ.mesh.rotation.y = Math.atan2(
          this.playerPos.x - civ.position.x,
          this.playerPos.z - civ.position.z,
        );
        if (civ.model) {
          playPerson(civ.model, 'cheer');
          civ.model.mixer.update(dt);
        }
        continue;
      }

      // Check if an enemy is dangerously close (or you, if people don't trust you)
      let threatPos: THREE.Vector3 | null = null;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (e.mesh.position.distanceTo(civ.position) < 12) {
          threatPos = e.mesh.position;
          break;
        }
      }
      if (!threatPos && lowTrust && civ.position.distanceTo(this.playerPos) < 7) threatPos = this.playerPos;
      const threat = threatPos;
      // a fight a little further off: stop and film it
      let filming: THREE.Vector3 | null = null;
      if (!threat && civ.model) {
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const d = e.mesh.position.distanceTo(civ.position);
          if (d < 26 && this.playerPos.distanceTo(civ.position) < 30) {
            filming = e.mesh.position;
            break;
          }
        }
      }
      if (filming) {
        civ.mesh.rotation.y = Math.atan2(filming.x - civ.position.x, filming.z - civ.position.z);
        playPerson(civ.model!, (civ.phase * 10) % 3 < 2 ? 'phone_film' : 'idle');
        civ.model!.mixer.update(dt);
        continue;
      }

      if (threatPos) {
        _tmpVec2.subVectors(civ.position, threatPos);
        _tmpVec2.y = 0;
        if (_tmpVec2.lengthSq() > 0.01) {
          _tmpVec2.normalize();
          civ.position.addScaledVector(_tmpVec2, civ.speed * 2.2 * dt);
          civ.mesh.rotation.y = Math.atan2(_tmpVec2.x, _tmpVec2.z);
        }
      } else {
        const target = civ.goingToB ? civ.waypointB : civ.waypointA;
        _tmpVec2.subVectors(target, civ.position);
        _tmpVec2.y = 0;
        const dist = _tmpVec2.length();
        if (dist < 0.8) {
          civ.goingToB = !civ.goingToB;
        } else {
          _tmpVec2.divideScalar(dist);
          civ.position.addScaledVector(_tmpVec2, civ.speed * dt);
          civ.mesh.rotation.y = Math.atan2(_tmpVec2.x, _tmpVec2.z);
        }
      }

      civ.position.x = Math.max(-cityR, Math.min(cityR, civ.position.x));
      civ.position.z = Math.max(-cityR, Math.min(62, civ.position.z));
      civ.mesh.position.copy(civ.position);

      if (civ.model) {
        playPerson(civ.model, threat ? 'flee' : 'walk', threat ? 1 : civ.speed / 2.4);
        // freeze far-off crowds to save time on phones
        if (Math.abs(civ.position.x - this.playerPos.x) < 50 && Math.abs(civ.position.z - this.playerPos.z) < 50) civ.model.mixer.update(dt);
        continue;
      }
      const swing = Math.sin(this.elapsedTime * (threat ? 13 : 6.5) + civ.phase) * 0.55;
      civ.leftLeg.rotation.x = swing;
      civ.rightLeg.rotation.x = -swing;
      civ.leftArm.rotation.x = -swing * 0.7;
      civ.rightArm.rotation.x = swing * 0.7;
    }

    if (this.waypointMesh.visible) {
      this.waypointMesh.rotation.y += dt * 1.4;
    }
  }

  private updateNearbyNpcAndDistrict() {
    // District detection banner
    const distInfo = this.inside ? DISTRICTS[this.inside.def.district] : getDistrictAt(this.playerPos.x, this.playerPos.z);
    if (!this.inside && distInfo.id !== this.lastDistrictId) {
      this.lastDistrictId = distInfo.id;
      this.callbacks.onDistrictChange(distInfo);
    }

    // Closest interactive NPC within 5.5m
    let best: NearbyNpcPrompt | null = null;
    let bestDist = 5.5;
    const nextMain = getNextMainChapter(this.progression);

    for (const npc of this.city.npcs) {
      if (!npc.mesh.visible) continue;
      const d = Math.hypot(
        npc.def.position.x - this.playerPos.x,
        npc.def.position.z - this.playerPos.z,
      );
      if (d < bestDist) {
        bestDist = d;
        const contextual = getContextualQuestForNpc(
          npc.def.id,
          this.progression,
          this.activeQuest?.questId ?? null,
        );
        const isObjTarget =
          this.activeQuest?.objectives.some(
            (o) => o.targetKind === 'talk_npc' && o.targetNpcId === npc.def.id && o.current < o.required,
          ) ?? false;

        best = {
          npcId: npc.def.id,
          name: npc.def.name,
          role: npc.def.role,
          hasStoryBeat: Boolean(nextMain && nextMain.giverNpcId === npc.def.id && this.activeQuest?.questId !== nextMain.id),
          hasSideQuest: Boolean(contextual && contextual.category === 'secondary'),
          isObjectiveTarget: isObjTarget,
        };
      }
    }
    this.nearbyNpc = best;
  }

  private updateVfx(dt: number) {
    this.physics?.step(dt);
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      d.velocity.y -= GRAVITY * dt;
      d.mesh.position.addScaledVector(d.velocity, dt);
      if (d.mesh.position.y < 0.14) {
        d.mesh.position.y = 0.14;
        d.velocity.y *= -0.35;
        d.velocity.x *= 0.72;
        d.velocity.z *= 0.72;
      }
      d.mesh.rotation.x += d.rotSpeed.x * dt;
      d.mesh.rotation.y += d.rotSpeed.y * dt;
      if (d.life <= 0) {
        this.scene.remove(d.mesh);
        this.debris.splice(i, 1);
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const t = 1 - Math.max(0, r.life / r.maxLife);
      if (!r.beam) {
        const s = 0.5 + t * r.maxScale;
        r.mesh.scale.set(s, s, 1);
      }
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.82;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        this.rings.splice(i, 1);
      }
    }

    for (let i = this.damageTags.length - 1; i >= 0; i--) {
      const tag = this.damageTags[i];
      tag.life -= dt;
      tag.worldPos.y += dt * 1.65;
      if (tag.life <= 0) {
        this.damageTags.splice(i, 1);
      }
    }
  }

  /** Wardrobe / origin preview: swing round to show the hero from the front */
  public showcase = false;

  private updateCamera(dt: number) {
    if (this.showcase) return this.updateShowcaseCamera(dt);
    const lockT = this.lockTarget;
    if (lockT && this.lookTouchId === null) {
      // swing the camera onto the line from the enemy through you
      const want = Math.atan2(this.playerPos.x - lockT.mesh.position.x, this.playerPos.z - lockT.mesh.position.z);
      let d = want - this.cameraYaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.cameraYaw += d * Math.min(1, dt * 5);
      this.cameraPitch += (0.22 - this.cameraPitch) * Math.min(1, dt * 3);
    }
    const portraitExtra = this.isPortraitViewport ? 2.4 : 0;
    let camDist = (this.isFlying ? 9.4 : 7.4) + portraitExtra;
    if (this.inside) camDist = this.isPortraitViewport ? 5.2 : 4.4;
    const camHeight = (this.isFlying ? 2.8 : 2.3) + (this.isPortraitViewport ? 0.55 : 0);
    const offsetX = Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * camDist;
    const offsetY = Math.sin(this.cameraPitch) * camDist + camHeight;
    const offsetZ = Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * camDist;

    const shakeX = this.shakeIntensity > 0.01 ? (Math.random() - 0.5) * this.shakeIntensity : 0;
    const shakeY = this.shakeIntensity > 0.01 ? (Math.random() - 0.5) * this.shakeIntensity : 0;

    let desiredX = this.playerPos.x + offsetX + shakeX;
    let desiredY = Math.max(1.2, this.playerPos.y + offsetY + shakeY);
    let desiredZ = this.playerPos.z + offsetZ;
    if (!this.inside && !this.isFlying) {
      // pull the camera in front of walls so buildings never block the hero
      const cols = this.city.colliders;
      const px = this.playerPos.x;
      const pz = this.playerPos.z;
      const py = this.playerPos.y + 1.6;
      let k = 1;
      for (; k > 0.2; k -= 0.08) {
        const cx = px + (desiredX - px) * k;
        const cz = pz + (desiredZ - pz) * k;
        const cy = py + (desiredY - py) * k;
        let hit = false;
        for (const b of cols) {
          if (cx > b.minX - 0.3 && cx < b.maxX + 0.3 && cz > b.minZ - 0.3 && cz < b.maxZ + 0.3 && cy < b.height) {
            hit = true;
            break;
          }
        }
        if (!hit) break;
      }
      if (k < 1) {
        desiredX = px + (desiredX - px) * k;
        desiredZ = pz + (desiredZ - pz) * k;
        desiredY = py + (desiredY - py) * k;
      }
    }
    if (this.inside) {
      // keep the camera inside the room
      const b = this.inside.bounds;
      desiredX = Math.max(b.minX - 0.1, Math.min(b.maxX + 0.1, desiredX));
      desiredZ = Math.max(b.minZ - 0.1, Math.min(b.maxZ + 0.1, desiredZ));
      desiredY = Math.min(b.h - 0.25, desiredY);
    }
    const fwdX = -Math.sin(this.cameraYaw);
    const fwdZ = -Math.cos(this.cameraYaw);

    this.camera.position.lerp(_tmpVec.set(desiredX, desiredY, desiredZ), Math.min(1, dt * 14));
    if (this.sun) {
      this.sun.target.position.set(this.playerPos.x, 0, this.playerPos.z);
      this.sun.position.copy(this.sun.target.position).addScaledVector(this.atmo.sunDir, 120);
    }
    if (lockT) {
      // look at a point between you and the enemy so both stay on screen
      const k = 0.4;
      this.camera.lookAt(
        this.playerPos.x + (lockT.mesh.position.x - this.playerPos.x) * k,
        this.playerPos.y + 1.4,
        this.playerPos.z + (lockT.mesh.position.z - this.playerPos.z) * k,
      );
    } else {
      this.camera.lookAt(
        this.playerPos.x + fwdX * 1.4,
        this.playerPos.y + 1.65,
        this.playerPos.z + fwdZ * 1.4,
      );
    }
  }

  private updateShowcaseCamera(dt: number) {
    let d = this.playerYaw + 0.35 - this.cameraYaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.cameraYaw += d * Math.min(1, dt * 4);
    const portrait = this.isPortraitViewport;
    const dist = portrait ? 4.6 : 3.6;
    const want = _tmpVec.set(
      this.playerPos.x + Math.sin(this.cameraYaw) * dist,
      this.playerPos.y + 1.5,
      this.playerPos.z + Math.cos(this.cameraYaw) * dist,
    );
    if (this.inside) {
      const b = this.inside.bounds;
      want.x = Math.max(b.minX - 0.1, Math.min(b.maxX + 0.1, want.x));
      want.z = Math.max(b.minZ - 0.1, Math.min(b.maxZ + 0.1, want.z));
    }
    this.camera.position.lerp(want, Math.min(1, dt * 6));
    // keep the hero clear of the wardrobe panel: higher on phones held upright, to the right otherwise
    const rx = Math.cos(this.cameraYaw);
    const rz = -Math.sin(this.cameraYaw);
    const side = portrait ? 0 : 1.1;
    this.camera.lookAt(
      this.playerPos.x - rx * side,
      this.playerPos.y + (portrait ? 0.35 : 1.05),
      this.playerPos.z - rz * side,
    );
  }

  // =========================================================================
  // HUD SNAPSHOT PROJECTION (BOSS BAR, RADAR, FLOATING DAMAGE NUMBERS)
  // =========================================================================

  private emitHud() {
    const radarBlips: RadarBlip[] = [];
    const radarRange = 80;

    // Enemies & Bosses
    let activeBoss: BossHudState | null = null;
    const activePylons = this.countActivePylons();

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.mesh.position.x - this.playerPos.x;
      const dz = e.mesh.position.z - this.playerPos.z;
      if (Math.hypot(dx, dz) <= radarRange) {
        radarBlips.push({ dx, dz, kind: e.isBoss ? 'boss' : 'enemy' });
      }
      if (e.isBoss) {
        activeBoss = {
          name: e.name,
          title: e.bossTitle ?? 'Syndicate Boss',
          hp: Math.max(0, Math.round(e.hp)),
          maxHp: e.maxHp,
          phase: e.phase,
          maxPhases: e.maxPhases,
          shieldActive: e.shieldActive,
          activePylons,
          telegraphLabel: e.telegraphLabel,
        };
      }
    }

    // Active Quest Waypoint OR Guided Story NPC Waypoint
    if (this.activeQuest && !this.activeQuest.completed) {
      const t = this.resolveTarget(this.activeQuest.waypoint);
      radarBlips.push({ dx: t.x - this.playerPos.x, dz: t.z - this.playerPos.z, kind: 'objective' });
    } else if (this.storyGuideTarget) {
      const t = this.resolveTarget(this.storyGuideTarget);
      radarBlips.push({ dx: t.x - this.playerPos.x, dz: t.z - this.playerPos.z, kind: 'objective' });
    }

    // Street crimes
    const crimeHud: HudSnapshot['crimes'] = [];
    for (const c of this.crimes) {
      const dx = c.x - this.playerPos.x;
      const dz = c.z - this.playerPos.z;
      const danger = dangerFor(c.level, this.progression.level);
      radarBlips.push({ dx, dz, kind: 'crime', danger });
      crimeHud.push({
        id: c.id,
        title: c.template.title,
        level: c.level,
        danger,
        distance: Math.round(Math.hypot(dx, dz)),
        active: c.active,
        enemiesLeft: c.active ? this.enemies.filter((e) => e.alive && e.crimeId === c.id).length : 0,
        timeLeft: c.timeLeft !== null ? Math.ceil(c.timeLeft) : null,
      });
    }
    crimeHud.sort((a, b) => Number(b.active) - Number(a.active) || a.distance - b.distance);

    // Named NPCs with active story/side markers
    for (const npc of this.city.npcs) {
      if (npc.markerMode === 'none') continue;
      const dx = npc.def.position.x - this.playerPos.x;
      const dz = npc.def.position.z - this.playerPos.z;
      radarBlips.push({
        dx,
        dz,
        kind: npc.markerMode === 'main' || npc.markerMode === 'objective' ? 'npc_main' : 'npc_side',
      });
    }

    // Project 3D Floating Damage Numbers into Screen % Coordinates
    const projectedTags: ProjectedDamageNumber[] = [];
    for (const tag of this.damageTags) {
      _projVec.copy(tag.worldPos).project(this.camera);
      if (_projVec.z > 1) continue;
      const sx = (_projVec.x * 0.5 + 0.5) * 100;
      const sy = (-_projVec.y * 0.5 + 0.5) * 100;
      if (sx >= 2 && sx <= 98 && sy >= 2 && sy <= 95) {
        projectedTags.push({
          id: tag.id,
          x: sx,
          y: sy,
          text: tag.text,
          tone: tag.tone,
        });
      }
    }

    const slotInfo = (i: number) => {
      const id = this.progression.powers?.loadout?.[i] ?? null;
      const a = id ? this.kit.actives[id] : undefined;
      if (!a) return { readyIn: 0, maxCooldown: 1, unlocked: false, rank: 0, label: '', abilityId: null };
      return {
        readyIn: a.charges > 1 && (this.abilityCharges[a.id] ?? a.charges) > 0 ? 0 : Math.max(0, this.abilityCd[a.id] ?? 0),
        maxCooldown: a.cd,
        unlocked: true,
        rank: 1,
        label: this.gateAnchor && a.kind === 'gate' ? 'Return' : a.short,
        color: a.color,
        abilityId: a.id,
        cost: this.reactorTimer > 0 ? 0 : a.cost,
        charges: a.charges > 1 ? (this.abilityCharges[a.id] ?? a.charges) : undefined,
      };
    };

    const snapshot: HudSnapshot = {
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      energy: Math.round(this.energy),
      maxEnergy: this.maxEnergy,
      speed: Math.round(Math.hypot(this.playerVel.x, this.playerVel.z)),
      isFlying: this.isFlying,
      isAirborne: !this.isGrounded,
      comboCount: this.comboCount,
      phoenixReady: false,
      currentDistrict: this.inside
        ? { ...DISTRICTS[this.inside.def.district], name: this.inside.def.name }
        : getDistrictAt(this.playerPos.x, this.playerPos.z),
      playerPos: { x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z },
      playerYaw: this.playerYaw,
      cameraYaw: this.cameraYaw,
      activeQuest: this.activeQuest ? { ...this.activeQuest, objectives: this.activeQuest.objectives.map((o) => ({ ...o })) } : null,
      nearbyNpc: this.nearbyNpc,
      boss: activeBoss,
      radarBlips,
      damageNumbers: projectedTags,
      cooldowns: {
        melee: { readyIn: this.meleeCd, maxCooldown: 0.28, unlocked: true, rank: 0 },
        flare: slotInfo(0),
        slam: slotInfo(1),
        teleport: slotInfo(2),
        mending: slotInfo(3),
        dash: { readyIn: this.dashCd, maxCooldown: 1.4 * this.kit.passives.dashCdMul, unlocked: true, rank: 0 },
      },
      pointerLocked: this.pointerLocked,
      gameOver: this.gameOver,
      crimes: crimeHud,
      heroLevel: this.progression.level,
      shield: Math.round(this.shieldHp),
      shieldMax: this.shieldMax,
      charge: Math.round(this.charge),
      buffName: this.buff ? this.buff.spec.name : this.reactorTimer > 0 ? 'Reactor' : null,
      buffLeft: this.buff ? Math.ceil(this.buff.t) : Math.ceil(this.reactorTimer),
      canFly: this.kit.passives.canFly,
      place: this.inside ? { id: this.inside.def.id, name: this.inside.def.name } : null,
      doorPrompt: this.doorPrompt ? { label: this.doorPrompt.label, kind: this.doorPrompt.kind } : null,
      servicePrompt: this.doorPrompt ? null : this.servicePrompt,
      wellFedLeft: Math.max(0, Math.round(this.wellFedUntil - this.elapsedTime)),
      clock: this.atmo.clock(),
      walkMode: this.walkMode,
      lockEnabled: this.lockEnabled,
      lockTarget: this.lockTarget?.name ?? null,
      items: this.heldItems.map((i) => ({ ...i })),
      goalDistance: this.goalDistance(),
    };

    this.callbacks.onHudUpdate(snapshot);
  }
}
