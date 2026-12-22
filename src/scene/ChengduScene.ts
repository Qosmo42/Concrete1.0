import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import * as SunCalc from "suncalc";
import { ORIGIN_LAT, ORIGIN_LON } from "../config/landmarks";
import {
  createLandmarkMaterials,
  buildAllLandmarks,
  type LandmarkMaterialBank,
  type LandmarkSceneEntry
} from "../landmarks";
import type {
  CityManifest,
  DistrictSummary,
  LandmarkManifest,
  MetroPayload,
  ObservationLens,
  PickedBuilding,
  SeismicEvent
} from "../types";
import {
  loadBuildingChunk,
  loadCoreGeometries,
  type LoadedBuildingChunk
} from "./dataLoader";
import { buildRegionPresets, createGeoTransform, type GeoTransform } from "./geo";
import { AxisLayer } from "./axisLayer";
import { GeomorphLayer } from "./geomorphLayer";
import { SceneLabelManager } from "./labels";
import {
  createCoreMaterialSet,
  createSceneUniforms,
  type CoreMaterialSet,
  type SceneShaderUniforms
} from "./materials";
import { MetroLayer } from "./metroLayer";
import { pickBuildingInChunks } from "./picking";

export interface LayerVisibility {
  buildings: boolean;
  roads: boolean;
  waterPark: boolean;
  borders: boolean;
  showEstimated: boolean;
  mountains: boolean;
}

export type DragMode = "pan" | "rotate";

export interface BootProgressInfo {
  percent: number;
  stage: string;
}

export interface SceneCallbacks {
  onSelectLandmark?: (lm: LandmarkManifest | null) => void;
  onSelectBuilding?: (b: PickedBuilding | null) => void;
  onChunkProgress?: (loaded: number, totalAvailable: number, activeInMemory: number, isIdle: boolean) => void;
  onAxisCruiseStateChange?: (running: boolean) => void;
  onCameraMove?: (state: {
    tx: number;
    ty: number;
    tz: number;
    ox: number;
    oy: number;
    oz: number;
    azimuthRad: number;
    polarRad: number;
  }) => void;
}

interface FlyAnimation {
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startMs: number;
  durationMs: number;
}

interface AxisCruiseState {
  startMs: number;
  durationMs: number;
  startKm: number;
  endKm: number;
  entryPos: THREE.Vector3;
  entryTarget: THREE.Vector3;
  onProgress?: (info: { km: number; label: string; progress01: number }) => void;
  lastStreamMs: number;
}

function trapezoidEase(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  const ramp = 0.08;
  const norm = 1 / (1 - ramp);
  if (x < ramp) {
    return 0.5 * norm * (x * x) / ramp;
  }
  if (x > 1 - ramp) {
    const u = 1 - x;
    return 1 - 0.5 * norm * (u * u) / ramp;
  }
  return norm * (x - 0.5 * ramp);
}

interface LoadedChunkRecord {
  chunk: LoadedBuildingChunk;
  mesh: THREE.Mesh;
  lastUsedAt: number;
}

export class ChengduScene {
  public readonly manifest: CityManifest;
  public readonly geo: GeoTransform;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;

  private uniforms: SceneShaderUniforms;
  private materials: CoreMaterialSet;
  private landmarkMaterials: LandmarkMaterialBank;
  private landmarksBundle: ReturnType<typeof buildAllLandmarks>;

  private buildingsGroup = new THREE.Group();
  private roadsGroup = new THREE.Group();
  private waterParkGroup = new THREE.Group();
  private terrainMesh: THREE.Mesh | null = null;
  private greenwayMesh: THREE.Mesh | null = null;
  private bordersMesh: THREE.Mesh | null = null;
  private horizonMesh: THREE.Mesh | null = null;
  private skyDome: THREE.Mesh;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;

  private loadedChunkMap = new Map<string, LoadedChunkRecord>();
  private pendingChunkQueue: CityManifest["chunks"] = [];
  private loadingChunkIds = new Set<string>();
  private failedChunkIds = new Set<string>();
  private maxActiveChunks: number;
  private pinnedChunkIds = new Set<string>();
  private lastStreamCheckMs = 0;
  private coreGeometries: THREE.BufferGeometry[] = [];

  private highlightMesh: THREE.Mesh | null = null;
  private highlightGeom: THREE.BufferGeometry | null = null;
  private pickedBuilding: PickedBuilding | null = null;
  private selectedLandmarkId: string | null = null;

  private metroLayer: MetroLayer | null = null;
  private axisLayer: AxisLayer;
  private geomorphLayer: GeomorphLayer;
  private labelManager: SceneLabelManager;

  private currentLens: ObservationLens = "sandtable";
  private heightScale: 1 | 2 | 4 = 1;
  private mountainsEnabled = true;
  private solarHour = 8.75;
  private clarity = 0.80;
  private nightFactor = 0;

  private lastShadowSunDir = new THREE.Vector3();
  private lastShadowTarget = new THREE.Vector3(1e6, 0, 1e6);
  private lastShadowExtent = 0;
  private shadowDirty = true;
  private lastReportedCam = "";

  private flyAnim: FlyAnimation | null = null;
  private axisCruise: AxisCruiseState | null = null;
  private tourTimer: number | null = null;
  private tourIndex = 0;

  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };
  private rafId = 0;
  private clock = new THREE.Clock();
  private disposed = false;

  private dragMode: DragMode = "pan";
  private wheelGestureKind: "trackpad" | "mouse" = "mouse";
  private lastWheelMs = 0;
  private lastGestureScale = 1;
  private panTmpOffset = new THREE.Vector3();
  private panTmpRight = new THREE.Vector3();
  private panTmpForward = new THREE.Vector3();
  private panTmpMove = new THREE.Vector3();
  private panSpherical = new THREE.Spherical();

  private callbacks: SceneCallbacks;
  private tempVec = new THREE.Vector3();
  private lightRight = new THREE.Vector3();
  private lightUp = new THREE.Vector3();
  private worldUp = new THREE.Vector3(0, 1, 0);

  private constructor(
    canvas: HTMLCanvasElement,
    labelsContainer: HTMLElement,
    manifest: CityManifest,
    callbacks: SceneCallbacks
  ) {
    this.manifest = manifest;
    this.callbacks = callbacks;
    this.geo = createGeoTransform(manifest);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance"
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2("#e8dfd1", 0.0014);
    this.scene.fog = this.fog;

    const aspect = (canvas.clientWidth || window.innerWidth) / Math.max(1, canvas.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(44, aspect, 0.25, 6500);

    const allPreset = buildRegionPresets(manifest.landmarks, manifest).find((p) => p.id === "all");
    const initTarget = allPreset?.target ?? [-45, 3, -45];
    const initOffset = allPreset?.cameraOffset ?? [260, 1080, 1260];

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(initTarget[0], initTarget[1], initTarget[2]);
    this.camera.position.set(
      initTarget[0] + initOffset[0],
      initTarget[1] + initOffset[1],
      initTarget[2] + initOffset[2]
    );
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.screenSpacePanning = false;
    this.controls.panSpeed = 1.15;
    this.controls.rotateSpeed = 0.85;
    this.controls.maxPolarAngle = Math.PI * 0.492;
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 3200;
    this.applyDragMode();
    this.controls.update();

    const isMobile = window.innerWidth < 900 || /Mobi|Android/i.test(navigator.userAgent);
    this.maxActiveChunks = isMobile ? 14 : 26;
    const maxPinnedAllowed = Math.max(0, this.maxActiveChunks - 4);
    const pinnedEntries = manifest.chunks
      .filter((c) => c.pinned)
      .sort((a, b) => this.chunkDistToPoint(a, 0, 0) - this.chunkDistToPoint(b, 0, 0));
    for (const entry of pinnedEntries.slice(0, maxPinnedAllowed)) {
      this.pinnedChunkIds.add(entry.id);
    }

    this.controls.addEventListener("start", () => {
      this.flyAnim = null;
      this.stopTour();
      this.stopAxisCruise();
    });

    this.uniforms = createSceneUniforms(manifest.plainDatumMeters || 490);
    this.materials = createCoreMaterialSet(this.uniforms);

    // Sky dome
    const skyGeo = new THREE.SphereGeometry(1200, 32, 20);
    this.skyDome = new THREE.Mesh(skyGeo, this.materials.sky);
    this.skyDome.position.copy(this.camera.position);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -1;
    this.scene.add(this.skyDome);

    // Lights
    this.hemiLight = new THREE.HemisphereLight("#d8e6f0", "#c9beaa", 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight("#fff1d6", 2.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Layer groups
    this.buildingsGroup.name = "buildings-group";
    this.roadsGroup.name = "roads-group";
    this.waterParkGroup.name = "water-park-group";
    this.scene.add(this.waterParkGroup, this.roadsGroup, this.buildingsGroup);

    // Landmarks
    this.landmarkMaterials = createLandmarkMaterials();
    this.landmarksBundle = buildAllLandmarks(manifest.landmarks, this.landmarkMaterials);
    this.landmarksBundle.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    this.scene.add(this.landmarksBundle.root);
    this.scene.add(this.landmarksBundle.hitGroup);

    // Geomorphology & Faults
    this.geomorphLayer = new GeomorphLayer(manifest.seismicFaults || []);
    this.scene.add(this.geomorphLayer.group);

    // Central Axis
    this.axisLayer = new AxisLayer(manifest);
    this.scene.add(this.axisLayer.group);

    // Labels
    this.labelManager = new SceneLabelManager(
      labelsContainer,
      manifest.landmarks,
      manifest.peaks || [],
      (id) => this.selectLandmarkById(id, true)
    );

    // Pointer picking
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("wheel", this.onCanvasWheel, { passive: false, capture: true });
    canvas.addEventListener("gesturestart", this.onGestureStart as EventListener, { passive: false });
    canvas.addEventListener("gesturechange", this.onGestureChange as EventListener, { passive: false });
    window.addEventListener("resize", this.onResize);

    // Initial solar state (08:15 晨曦)
    this.setSolarHour(this.solarHour);
    this.setClarity(this.clarity);
  }

  public static async create(
    canvas: HTMLCanvasElement,
    labelsContainer: HTMLElement,
    manifest: CityManifest,
    callbacks: SceneCallbacks,
    onBootProgress?: (info: BootProgressInfo) => void
  ): Promise<ChengduScene> {
    const instance = new ChengduScene(canvas, labelsContainer, manifest, callbacks);
    await instance.initCoreGeometry(onBootProgress);
    onBootProgress?.({ percent: 96, stage: "正在装配 72 处精雕地标与百里中轴…" });
    instance.startLoop();
    instance.updateChunkStreaming();
    return instance;
  }

  public setDragMode(mode: DragMode): void {
    this.dragMode = mode;
    this.applyDragMode();
  }

  public getDragMode(): DragMode {
    return this.dragMode;
  }

  private applyDragMode(): void {
    if (this.dragMode === "pan") {
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE
      };
      this.controls.touches = {
        ONE: THREE.TOUCH.PAN,
        TWO: THREE.TOUCH.DOLLY_ROTATE
      };
    } else {
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN
      };
      this.controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN
      };
    }
    this.renderer.domElement.dataset.dragMode = this.dragMode;
  }

  private clampCameraTarget(): void {
    const b = this.manifest.bounds;
    const pad = 260;
    const minX = (b?.[0] ?? -1040) - pad;
    const minZ = (b?.[1] ?? -870) - pad;
    const maxX = (b?.[2] ?? 800) + pad;
    const maxZ = (b?.[3] ?? 630) + pad;
    const cx = THREE.MathUtils.clamp(this.controls.target.x, minX, maxX);
    const cy = THREE.MathUtils.clamp(this.controls.target.y, -4, 72);
    const cz = THREE.MathUtils.clamp(this.controls.target.z, minZ, maxZ);
    const dx = cx - this.controls.target.x;
    const dy = cy - this.controls.target.y;
    const dz = cz - this.controls.target.z;
    if (dx !== 0 || dy !== 0 || dz !== 0) {
      this.controls.target.set(cx, cy, cz);
      this.camera.position.x += dx;
      this.camera.position.y += dy;
      this.camera.position.z += dz;
    }
  }

  private panByScreenPixels(deltaX: number, deltaY: number): void {
    const el = this.renderer.domElement;
    const h = Math.max(1, el.clientHeight);
    const offset = this.panTmpOffset.copy(this.camera.position).sub(this.controls.target);
    const targetDist = offset.length() * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const scale = (2 * targetDist * this.controls.panSpeed) / h;

    this.camera.updateMatrixWorld();
    this.panTmpRight.setFromMatrixColumn(this.camera.matrixWorld, 0);
    this.panTmpRight.y = 0;
    if (this.panTmpRight.lengthSq() > 1e-6) {
      this.panTmpRight.normalize();
    } else {
      this.panTmpRight.set(1, 0, 0);
    }
    this.panTmpForward.crossVectors(this.camera.up, this.panTmpRight).normalize();

    this.panTmpMove
      .copy(this.panTmpRight)
      .multiplyScalar(-deltaX * scale)
      .addScaledVector(this.panTmpForward, deltaY * scale);

    this.controls.target.add(this.panTmpMove);
    this.camera.position.add(this.panTmpMove);
    this.clampCameraTarget();
    this.shadowDirty = true;
  }

  private rotateByDelta(deltaX: number, deltaY: number): void {
    const offset = this.panTmpOffset.copy(this.camera.position).sub(this.controls.target);
    this.panSpherical.setFromVector3(offset);
    this.panSpherical.theta -= deltaX * 0.0042;
    this.panSpherical.phi = THREE.MathUtils.clamp(
      this.panSpherical.phi - deltaY * 0.0034,
      0.06,
      this.controls.maxPolarAngle
    );
    offset.setFromSpherical(this.panSpherical);
    this.camera.position.copy(this.controls.target).add(offset);
    this.shadowDirty = true;
  }

  private dollyByFactor(factor: number): void {
    const offset = this.panTmpOffset.copy(this.camera.position).sub(this.controls.target);
    const nextLen = THREE.MathUtils.clamp(
      offset.length() * factor,
      this.controls.minDistance,
      this.controls.maxDistance
    );
    offset.setLength(nextLen);
    this.camera.position.copy(this.controls.target).add(offset);
    this.shadowDirty = true;
  }

  private cancelAutomatedCamera(): void {
    this.flyAnim = null;
    this.stopTour();
    this.stopAxisCruise();
  }

  private onCanvasWheel = (e: WheelEvent): void => {
    // 1. Trackpad pinch-to-zoom (ctrlKey === true on macOS/Windows browsers)
    if (e.ctrlKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.cancelAutomatedCamera();
      const factor = Math.exp(THREE.MathUtils.clamp(e.deltaY, -80, 80) * 0.0085);
      this.dollyByFactor(factor);
      return;
    }

    // 2. Option/Alt or Shift + two-finger drag -> smooth orbit & tilt
    if (e.altKey || e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.cancelAutomatedCamera();
      this.rotateByDelta(e.deltaX, e.deltaY);
      return;
    }

    // 3. Classify laptop trackpad two-finger drag vs external notched mouse wheel
    const now = performance.now();
    const wheelDeltaY = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
    const hasHorizontal = Math.abs(e.deltaX) > 0.01;
    const isFinePixelDelta =
      e.deltaMode === 0 &&
      (hasHorizontal ||
        !Number.isInteger(e.deltaY) ||
        (Math.abs(e.deltaY) > 0 && Math.abs(e.deltaY) < 48) ||
        (typeof wheelDeltaY === "number" && wheelDeltaY !== 0 && Math.abs(wheelDeltaY) % 120 !== 0));

    if (now - this.lastWheelMs > 180) {
      this.wheelGestureKind = isFinePixelDelta ? "trackpad" : "mouse";
    } else if (hasHorizontal) {
      this.wheelGestureKind = "trackpad";
    }
    this.lastWheelMs = now;

    if (this.wheelGestureKind === "trackpad") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.cancelAutomatedCamera();
      this.panByScreenPixels(-e.deltaX, -e.deltaY);
    }
  };

  private onGestureStart = (e: Event & { scale?: number }): void => {
    e.preventDefault();
    this.lastGestureScale = typeof e.scale === "number" && e.scale > 0 ? e.scale : 1;
  };

  private onGestureChange = (e: Event & { scale?: number }): void => {
    e.preventDefault();
    if (typeof e.scale !== "number" || e.scale <= 0) return;
    this.cancelAutomatedCamera();
    const ratio = this.lastGestureScale / e.scale;
    this.lastGestureScale = e.scale;
    if (Number.isFinite(ratio) && ratio > 0.2 && ratio < 5) {
      this.dollyByFactor(ratio);
    }
  };

  private async initCoreGeometry(onBootProgress?: (info: BootProgressInfo) => void): Promise<void> {
    const core = await loadCoreGeometries(this.manifest, {
      onDownloadProgress: (loaded, total) => {
        const ratio = total > 0 ? Math.min(1, loaded / total) : 0;
        const pct = Math.round(18 + ratio * 64);
        const loadedMb = (loaded / 1048576).toFixed(1);
        const totalMb = (Math.max(total, loaded) / 1048576).toFixed(1);
        onBootProgress?.({
          percent: pct,
          stage: `下载全市域地形与路网 · ${loadedMb} / ${totalMb} MB`
        });
      },
      onDecompressStart: () => {
        onBootProgress?.({ percent: 84, stage: "解压 14,334 km² 高程与 20 区县路网…" });
      }
    });
    for (const geom of Object.values(core)) {
      if (geom) this.coreGeometries.push(geom);
    }

    if (core.terrain) {
      this.terrainMesh = new THREE.Mesh(core.terrain, this.materials.terrain);
      this.terrainMesh.receiveShadow = true;
      this.scene.add(this.terrainMesh);
    }

    if (core.water) {
      const m = new THREE.Mesh(core.water, this.materials.water);
      m.receiveShadow = true;
      this.waterParkGroup.add(m);
    }

    if (core.park) {
      const m = new THREE.Mesh(core.park, this.materials.park);
      m.receiveShadow = true;
      this.waterParkGroup.add(m);
    }

    if (core.greenway) {
      this.greenwayMesh = new THREE.Mesh(core.greenway, this.materials.greenway);
      this.greenwayMesh.receiveShadow = true;
      this.greenwayMesh.renderOrder = 2;
      this.waterParkGroup.add(this.greenwayMesh);
    }

    if (core.roads_street) {
      const m = new THREE.Mesh(core.roads_street, this.materials.roadsStreet);
      m.receiveShadow = true;
      this.roadsGroup.add(m);
    }

    if (core.roads_arterial) {
      const m = new THREE.Mesh(core.roads_arterial, this.materials.roadsArterial);
      m.receiveShadow = true;
      this.roadsGroup.add(m);
    }

    if (core.roads_ring) {
      const m = new THREE.Mesh(core.roads_ring, this.materials.roadsRing);
      m.receiveShadow = true;
      this.roadsGroup.add(m);
    }

    if (core.district_borders) {
      this.bordersMesh = new THREE.Mesh(core.district_borders, this.materials.districtBorders);
      this.bordersMesh.name = "district-borders";
      this.bordersMesh.receiveShadow = true;
      this.bordersMesh.renderOrder = 3;
      this.scene.add(this.bordersMesh);
      this.updateBordersAppearance();
    }

    if (core.horizon) {
      this.horizonMesh = new THREE.Mesh(core.horizon, this.materials.horizon);
      this.horizonMesh.frustumCulled = false;
      this.scene.add(this.horizonMesh);
    }

    this.shadowDirty = true;
  }

  private chunkDistToPoint(entry: CityManifest["chunks"][number], fx: number, fz: number): number {
    const cx = (entry.bounds[0] + entry.bounds[2]) * 0.5;
    const cz = (entry.bounds[1] + entry.bounds[3]) * 0.5;
    return Math.hypot(cx - fx, cz - fz);
  }

  private updateChunkStreaming(overrideTarget?: THREE.Vector3): void {
    if (this.disposed || this.manifest.chunks.length === 0) return;

    const now = performance.now();
    const focus = overrideTarget ?? this.flyAnim?.endTarget ?? this.controls.target;
    const fx = focus.x;
    const fz = focus.z;
    const camDist = this.camera.position.distanceTo(this.controls.target);
    const focusRadius = Math.max(260, camDist * 1.15);

    let loadedNonPinnedCount = 0;
    let maxLoadedNonPinnedDist = 0;
    for (const rec of this.loadedChunkMap.values()) {
      const dist = this.chunkDistToPoint(rec.chunk.entry, fx, fz);
      const isPinned = this.pinnedChunkIds.has(rec.chunk.entry.id);
      if (isPinned || dist <= focusRadius) {
        rec.lastUsedAt = now;
      }
      if (!isPinned) {
        loadedNonPinnedCount++;
        if (dist > maxLoadedNonPinnedDist) maxLoadedNonPinnedDist = dist;
      }
    }

    const nonPinnedCap = Math.max(1, this.maxActiveChunks - this.pinnedChunkIds.size);

    const pinnedCandidates: Array<{ entry: CityManifest["chunks"][number]; dist: number }> = [];
    const dynamicCandidates: Array<{ entry: CityManifest["chunks"][number]; dist: number }> = [];

    for (const entry of this.manifest.chunks) {
      if (this.loadedChunkMap.has(entry.id) || this.loadingChunkIds.has(entry.id) || this.failedChunkIds.has(entry.id)) {
        continue;
      }
      const dist = this.chunkDistToPoint(entry, fx, fz);
      if (this.pinnedChunkIds.has(entry.id)) {
        pinnedCandidates.push({ entry, dist });
      } else if (dist <= focusRadius) {
        dynamicCandidates.push({ entry, dist });
      }
    }

    pinnedCandidates.sort((a, b) => a.dist - b.dist);
    dynamicCandidates.sort((a, b) => a.dist - b.dist);

    const desiredQueue: CityManifest["chunks"] = [];
    for (const p of pinnedCandidates) {
      desiredQueue.push(p.entry);
    }

    const dynamicSlice = dynamicCandidates.slice(0, nonPinnedCap);
    for (const d of dynamicSlice) {
      if (loadedNonPinnedCount >= nonPinnedCap && d.dist + 25 >= maxLoadedNonPinnedDist) {
        continue;
      }
      desiredQueue.push(d.entry);
    }

    this.pendingChunkQueue = desiredQueue;
    if (this.pendingChunkQueue.length > 0 || this.loadingChunkIds.size > 0) {
      this.pumpChunkWorkers();
    }
  }

  private evictExcessChunks(): void {
    if (this.loadedChunkMap.size <= this.maxActiveChunks) return;
    const now = performance.now();
    const focus = this.flyAnim?.endTarget ?? this.controls.target;
    const fx = focus.x;
    const fz = focus.z;

    while (this.loadedChunkMap.size > this.maxActiveChunks) {
      let evictId: string | null = null;
      let worstScore = -Infinity;

      for (const [id, rec] of this.loadedChunkMap.entries()) {
        if (this.pinnedChunkIds.has(id)) continue;
        const dist = this.chunkDistToPoint(rec.chunk.entry, fx, fz);
        const ageMs = Math.max(0, now - rec.lastUsedAt);
        const score = dist * 1000 + ageMs * 0.02;
        if (score > worstScore) {
          worstScore = score;
          evictId = id;
        }
      }

      if (!evictId) break;
      const rec = this.loadedChunkMap.get(evictId);
      if (!rec) break;

      if (this.pickedBuilding?.chunkId === evictId) {
        this.clearBuildingHighlight();
        this.callbacks.onSelectBuilding?.(null);
      }
      this.buildingsGroup.remove(rec.mesh);
      rec.chunk.geometry.dispose();
      this.loadedChunkMap.delete(evictId);
      this.shadowDirty = true;
    }
  }

  private pumpChunkWorkers(): void {
    const concurrency = 3;
    while (this.loadingChunkIds.size < concurrency && this.pendingChunkQueue.length > 0 && !this.disposed) {
      const chunkEntry = this.pendingChunkQueue.shift()!;
      if (this.loadedChunkMap.has(chunkEntry.id) || this.loadingChunkIds.has(chunkEntry.id)) {
        continue;
      }

      this.loadingChunkIds.add(chunkEntry.id);
      this.callbacks.onChunkProgress?.(
        this.loadedChunkMap.size,
        this.manifest.chunks.length,
        this.loadedChunkMap.size,
        false
      );

      void loadBuildingChunk(chunkEntry)
        .then((loaded) => {
          if (this.disposed) {
            loaded.geometry.dispose();
            return;
          }
          const mesh = new THREE.Mesh(loaded.geometry, this.materials.buildings);
          mesh.name = `chunk-${chunkEntry.id}`;
          mesh.customDepthMaterial = this.materials.buildingDepth;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          this.buildingsGroup.add(mesh);
          this.loadedChunkMap.set(chunkEntry.id, {
            chunk: loaded,
            mesh,
            lastUsedAt: performance.now()
          });
          this.evictExcessChunks();
          this.shadowDirty = true;
        })
        .catch((err) => {
          console.warn(`分块载入失败 ${chunkEntry.id}:`, err);
          this.failedChunkIds.add(chunkEntry.id);
        })
        .finally(() => {
          this.loadingChunkIds.delete(chunkEntry.id);
          if (this.disposed) return;
          const isIdle = this.loadingChunkIds.size === 0 && this.pendingChunkQueue.length === 0;
          this.callbacks.onChunkProgress?.(
            this.loadedChunkMap.size,
            this.manifest.chunks.length,
            this.loadedChunkMap.size,
            isIdle
          );
          if (this.pendingChunkQueue.length > 0) {
            this.pumpChunkWorkers();
          }
        });
    }
  }

  private updateBordersAppearance(): void {
    const mat = this.materials.districtBorders;
    if (this.currentLens === "geomorph") {
      mat.color.set("#c8a55d");
      mat.emissive.set("#8f7234");
      mat.emissiveIntensity = 0.28 + this.nightFactor * 0.22;
    } else {
      mat.color.set("#7c7058").lerp(new THREE.Color("#8c7d5e"), this.nightFactor);
      mat.emissive.set("#5c503a");
      mat.emissiveIntensity = this.nightFactor * 0.35;
    }
  }

  private updateAdaptiveFog(camDist: number): void {
    const baseDensity = THREE.MathUtils.lerp(0.0022, 0.00028, this.clarity);
    const distFactor = camDist > 220 ? Math.max(0.055, 220 / camDist) : 1.0;
    this.fog.density = baseDensity * distFactor;
  }

  public setSolarHour(hour: number): { sunAltDeg: number } {
    this.solarHour = ((hour % 24) + 24) % 24;

    // Construct Asia/Shanghai (UTC+8) date independently of client timezone
    const now = new Date();
    const shanghaiMidnightUtc =
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0) - 8 * 3600000;
    const targetDate = new Date(shanghaiMidnightUtc + this.solarHour * 3600000);

    const sunPos = SunCalc.getPosition(targetDate, ORIGIN_LAT, ORIGIN_LON);
    const alt = sunPos.altitude;
    const az = sunPos.azimuth;
    const cosAlt = Math.cos(alt);

    const sx = -Math.sin(az) * cosAlt;
    const sy = Math.sin(alt);
    const sz = Math.cos(az) * cosAlt;
    this.uniforms.uSunDir.value.set(sx, sy, sz).normalize();

    const altDeg = (alt * 180) / Math.PI;
    this.uniforms.uSunAlt.value = altDeg;

    const night = THREE.MathUtils.clamp((-altDeg + 2.0) / 10.0, 0, 1);
    this.nightFactor = night;
    this.uniforms.uNight.value = night;

    const dawn =
      (sx > 0.12 ? 1 : 0) *
      THREE.MathUtils.clamp(1 - Math.abs(altDeg - 13) / 20, 0, 1) *
      (1 - night);
    const sunset =
      (sx < -0.12 ? 1 : 0) *
      THREE.MathUtils.clamp(1 - Math.abs(altDeg - 6) / 15, 0, 1) *
      (1 - night);

    this.uniforms.uDawnFactor.value = dawn;
    this.uniforms.uSunsetFactor.value = sunset;
    document.body.dataset.theme = night > 0.5 ? "night" : "day";

    // Palette interpolation for Sky, Fog, Sun & Hemisphere lights
    const dayHorizon = new THREE.Color("#e8e2d6");
    const dayZenith = new THREE.Color("#8fb2cc");
    const goldenHorizon = new THREE.Color("#efe0c9");
    const goldenZenith = new THREE.Color("#8ca9c4");
    const nightHorizon = new THREE.Color("#1d2b33");
    const nightZenith = new THREE.Color("#101920");

    const goldenMix = Math.max(dawn, sunset);
    const horizon = dayHorizon.clone().lerp(goldenHorizon, goldenMix).lerp(nightHorizon, night);
    const zenith = dayZenith.clone().lerp(goldenZenith, goldenMix).lerp(nightZenith, night);

    this.uniforms.uHorizonColor.value.copy(horizon);
    this.uniforms.uZenithColor.value.copy(zenith);
    this.fog.color.copy(horizon);
    if (!(this.scene.background instanceof THREE.Color)) {
      this.scene.background = horizon.clone();
    } else {
      this.scene.background.copy(horizon);
    }

    const sunDayCol = new THREE.Color("#fffaf0");
    const sunGoldenCol = new THREE.Color("#ffcf91");
    const moonCol = new THREE.Color("#8fb0c7");
    this.sunLight.color.copy(sunDayCol).lerp(sunGoldenCol, goldenMix).lerp(moonCol, night);

    const dayIntensity = THREE.MathUtils.clamp(1.48 + (altDeg / 42) * 1.0, 1.48, 2.45);
    this.sunLight.intensity = THREE.MathUtils.lerp(dayIntensity, 0.62, night);

    this.hemiLight.color
      .copy(zenith)
      .lerp(new THREE.Color("#f3f4f0"), 0.52 * (1 - night))
      .lerp(new THREE.Color("#49687a"), night * 0.65);
    this.hemiLight.groundColor
      .copy(new THREE.Color("#dad1c0"))
      .lerp(new THREE.Color("#1e2e36"), night);
    this.hemiLight.intensity = THREE.MathUtils.lerp(1.18, 0.86, night);

    // Synchronize road, water, and park materials so Night Mode retains museum-grade illuminated street clarity
    this.materials.roadsRing.color
      .set("#c46c4c")
      .lerp(new THREE.Color("#d0a960"), night);
    this.materials.roadsRing.emissive.set("#997437");
    this.materials.roadsRing.emissiveIntensity = night * 0.55;

    this.materials.roadsArterial.color
      .set("#d9d3c5")
      .lerp(new THREE.Color("#8f7848"), night);
    this.materials.roadsArterial.emissive.set("#6e562a");
    this.materials.roadsArterial.emissiveIntensity = night * 0.35;

    this.materials.roadsStreet.color
      .set("#e2ddd0")
      .lerp(new THREE.Color("#33474f"), night);

    this.materials.water.color
      .set("#7fb3b4")
      .lerp(new THREE.Color("#213f4a"), night);

    this.updateGreenwayAndParkAppearance();
    this.updateBordersAppearance();
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.08, 1.04, night);
    this.shadowDirty = true;

    return { sunAltDeg: altDeg };
  }

  public setClarity(clarity01: number): void {
    this.clarity = THREE.MathUtils.clamp(clarity01, 0, 1);
    this.uniforms.uClarity.value = this.clarity;
    const camDist = this.camera.position.distanceTo(this.controls.target);
    this.updateAdaptiveFog(camDist);
  }

  public setLens(lens: ObservationLens): void {
    this.currentLens = lens;
    const modeMap: Record<ObservationLens, number> = {
      sandtable: 0,
      provenance: 1,
      metro: 2,
      greenway: 3,
      geomorph: 4,
      axis: 5
    };
    this.uniforms.uLensMode.value = modeMap[lens];

    if (this.metroLayer) {
      this.metroLayer.group.visible = lens === "metro";
    }
    this.geomorphLayer.group.visible = lens === "geomorph";
    this.axisLayer.group.visible = lens === "axis";
    if (lens !== "axis") {
      this.stopAxisCruise();
    }
    this.labelManager.syncSeismicMarkers(this.geomorphLayer.markers, lens === "geomorph");
    this.labelManager.syncAxisMilestones(this.axisLayer.getMilestoneMarkers(), lens === "axis");

    this.updateGreenwayAndParkAppearance();
    this.updateBordersAppearance();
  }

  private updateGreenwayAndParkAppearance(): void {
    if (this.currentLens === "greenway") {
      this.materials.greenway.color.set("#2f8e6f").lerp(new THREE.Color("#3ea882"), this.nightFactor);
      this.materials.park.color.set("#a2c69e").lerp(new THREE.Color("#1b3830"), this.nightFactor);
      if (this.greenwayMesh) this.greenwayMesh.position.y = 0.05;
    } else {
      this.materials.greenway.color.set("#9fb89b").lerp(new THREE.Color("#223832"), this.nightFactor);
      this.materials.park.color.set("#c2d2b5").lerp(new THREE.Color("#1d322e"), this.nightFactor);
      if (this.greenwayMesh) this.greenwayMesh.position.y = 0;
    }
  }

  public attachMetroData(payload: MetroPayload): void {
    if (this.metroLayer) return;
    this.metroLayer = new MetroLayer(payload);
    this.metroLayer.group.visible = this.currentLens === "metro";
    this.scene.add(this.metroLayer.group);
  }

  public setSeismicEvents(events: SeismicEvent[]): void {
    const [minX, minZ, maxX, maxZ] = this.manifest.bounds;
    const halfSpan = Math.min(Math.abs(minX), Math.abs(maxX), Math.abs(minZ), Math.abs(maxZ));
    const maxRadius = Math.max(210, halfSpan * 0.92);
    this.geomorphLayer.setSeismicEvents(events, this.geo, maxRadius);
    this.labelManager.syncSeismicMarkers(this.geomorphLayer.markers, this.currentLens === "geomorph");
  }

  public setLayerVisibility(vis: LayerVisibility): void {
    this.buildingsGroup.visible = vis.buildings;
    this.roadsGroup.visible = vis.roads;
    this.waterParkGroup.visible = vis.waterPark;
    if (this.bordersMesh) {
      this.bordersMesh.visible = vis.borders;
    }
    this.uniforms.uHideEstimated.value = vis.showEstimated ? 0.0 : 1.0;
    this.shadowDirty = true;
    this.mountainsEnabled = vis.mountains;
    if (this.horizonMesh) {
      const camDist = this.camera.position.distanceTo(this.controls.target);
      this.horizonMesh.visible = this.mountainsEnabled && camDist < 880;
    }
    if (!vis.showEstimated && this.pickedBuilding?.tier === 3) {
      this.clearBuildingHighlight();
      this.callbacks.onSelectBuilding?.(null);
    }
    this.shadowDirty = true;
  }

  public setHeightScale(scale: 1 | 2 | 4): void {
    this.heightScale = scale;
    this.uniforms.uHeightScale.value = scale;
    for (const entry of this.landmarksBundle.entries.values()) {
      entry.group.scale.y = scale;
      entry.hitMesh.scale.y = scale;
    }
    this.shadowDirty = true;
  }

  public getCameraState(): {
    tx: number;
    ty: number;
    tz: number;
    ox: number;
    oy: number;
    oz: number;
  } {
    const t = this.controls.target;
    const p = this.camera.position;
    return {
      tx: t.x,
      ty: t.y,
      tz: t.z,
      ox: p.x - t.x,
      oy: p.y - t.y,
      oz: p.z - t.z
    };
  }

  public setCameraImmediate(target: [number, number, number], offset: [number, number, number]): void {
    this.flyAnim = null;
    this.stopAxisCruise();
    this.controls.target.set(target[0], target[1], target[2]);
    this.camera.position.set(target[0] + offset[0], target[1] + offset[1], target[2] + offset[2]);
    this.controls.update();
    this.skyDome.position.copy(this.camera.position);
    this.shadowDirty = true;
    this.updateChunkStreaming();
  }

  public flyTo(target: [number, number, number], offset: [number, number, number], durationMs = 1150): void {
    this.stopAxisCruise();
    this.flyAnim = {
      startTarget: this.controls.target.clone(),
      endTarget: new THREE.Vector3(target[0], target[1], target[2]),
      startPos: this.camera.position.clone(),
      endPos: new THREE.Vector3(target[0] + offset[0], target[1] + offset[1], target[2] + offset[2]),
      startMs: performance.now(),
      durationMs
    };
    this.updateChunkStreaming(this.flyAnim.endTarget);
  }

  public flyToDistrict(district: DistrictSummary): void {
    const [minX, minZ, maxX, maxZ] = district.bounds;
    const span = Math.max(20, maxX - minX, maxZ - minZ);
    const dist = THREE.MathUtils.clamp(span * 1.15, 38, 680);
    const target: [number, number, number] = [district.center[0], district.groundY + 0.5, district.center[1]];
    const offset: [number, number, number] = [dist * 0.36, dist * 0.68, dist * 0.88];
    this.flyTo(target, offset, 1200);
  }

  public selectLandmarkById(id: string | null, fly = true, closeup = false): LandmarkManifest | null {
    this.clearBuildingHighlight();
    this.selectedLandmarkId = id;
    if (!id) {
      this.callbacks.onSelectLandmark?.(null);
      return null;
    }

    const entry: LandmarkSceneEntry | undefined = this.landmarksBundle.entries.get(id);
    if (!entry) return null;
    const lm = entry.landmark;

    if (fly) {
      const dist = closeup ? Math.max(2.6, lm.distance * 0.42) : lm.distance;
      const targetY = lm.groundY + (lm.height / 100) * this.heightScale * (closeup ? 0.42 : 0.25);
      const isMountain =
        lm.region === "westmount" || lm.id === "danjing-terrace" || lm.id === "longquan-ridge";
      const offset: [number, number, number] = isMountain
        ? closeup
          ? [dist * 0.56, dist * 0.64, dist * 0.58]
          : [dist * 0.52, dist * 0.88, dist * 0.62]
        : closeup
          ? [dist * 0.62, dist * 0.46, dist * 0.72]
          : [dist * 0.56, dist * 0.58, dist * 0.85];
      this.flyTo([lm.position[0], targetY, lm.position[1]], offset, closeup ? 950 : 1200);
    }

    this.callbacks.onSelectLandmark?.(lm);
    return lm;
  }

  public zoomBy(factor: number): void {
    this.flyAnim = null;
    this.stopAxisCruise();
    const offset = this.camera.position.clone().sub(this.controls.target);
    const len = offset.length();
    const nextLen = THREE.MathUtils.clamp(len * factor, this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(nextLen);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  public resetNorthUp(): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const horiz = Math.hypot(offset.x, offset.z);
    const nextOffset: [number, number, number] = [0, offset.y, Math.max(horiz, 0.5)];
    this.flyTo([this.controls.target.x, this.controls.target.y, this.controls.target.z], nextOffset, 680);
  }

  public startTour(onStep?: (lm: LandmarkManifest) => void): void {
    this.stopTour();
    this.stopAxisCruise();
    const list = this.manifest.landmarks;
    if (list.length === 0) return;

    const advance = (): void => {
      const lm = list[this.tourIndex % list.length];
      this.tourIndex = (this.tourIndex + 1) % list.length;
      this.selectLandmarkById(lm.id, true, false);
      onStep?.(lm);
    };

    advance();
    this.tourTimer = window.setInterval(advance, 10000);
  }

  public stopTour(): void {
    if (this.tourTimer !== null) {
      clearInterval(this.tourTimer);
      this.tourTimer = null;
    }
  }

  public isTourRunning(): boolean {
    return this.tourTimer !== null;
  }

  public startAxisCruise(
    onProgress?: (info: { km: number; label: string; progress01: number }) => void
  ): void {
    this.flyAnim = null;
    this.stopTour();
    const startKm = 31;
    const endKm = -14;
    this.axisCruise = {
      startMs: performance.now(),
      durationMs: 36000,
      startKm,
      endKm,
      entryPos: this.camera.position.clone(),
      entryTarget: this.controls.target.clone(),
      onProgress,
      lastStreamMs: 0
    };
    this.callbacks.onAxisCruiseStateChange?.(true);
    const warmSample = this.axisLayer.sampleAtKm(startKm - 5);
    this.updateChunkStreaming(warmSample.pos);
  }

  public stopAxisCruise(): void {
    if (!this.axisCruise) return;
    this.axisCruise = null;
    this.callbacks.onAxisCruiseStateChange?.(false);
  }

  public isAxisCruising(): boolean {
    return this.axisCruise !== null;
  }

  private clearBuildingHighlight(): void {
    this.pickedBuilding = null;
    if (this.highlightMesh) {
      this.highlightMesh.visible = false;
    }
    if (this.highlightGeom) {
      this.highlightGeom.deleteAttribute("position");
      this.highlightGeom.deleteAttribute("aBaseY");
      this.highlightGeom.setIndex(null);
    }
  }

  private showBuildingHighlight(chunk: LoadedBuildingChunk, b: PickedBuilding): void {
    this.pickedBuilding = b;
    this.selectedLandmarkId = null;

    if (!this.highlightMesh) {
      this.highlightGeom = new THREE.BufferGeometry();
      this.highlightMesh = new THREE.Mesh(this.highlightGeom, this.materials.buildingHighlight);
      this.highlightMesh.frustumCulled = false;
      this.highlightMesh.renderOrder = 3;
      this.scene.add(this.highlightMesh);
    }

    // Zero-copy shared VBO attributes & IBO with isolated drawRange
    const srcGeom = chunk.geometry;
    const dstGeom = this.highlightGeom!;
    dstGeom.setAttribute("position", srcGeom.getAttribute("position"));
    dstGeom.setAttribute("aBaseY", srcGeom.getAttribute("aBaseY"));
    dstGeom.setIndex(srcGeom.getIndex());
    dstGeom.setDrawRange(b.triStart * 3, b.triCount * 3);
    this.highlightMesh.visible = true;
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const distPx = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (distPx >= 5) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

    const landmarkHits = this.raycaster.intersectObjects(this.landmarksBundle.hitGroup.children, true);
    const firstLandmarkHit = landmarkHits[0] ?? null;

    const loadedChunks = Array.from(this.loadedChunkMap.values(), (r) => r.chunk);
    const buildingHit = this.buildingsGroup.visible
      ? pickBuildingInChunks(
          this.raycaster.ray,
          loadedChunks,
          this.manifest.districts,
          this.geo,
          this.heightScale,
          this.uniforms.uHideEstimated.value > 0.5
        )
      : null;

    if (
      firstLandmarkHit &&
      (!buildingHit || firstLandmarkHit.distance <= buildingHit.distance + 0.15)
    ) {
      const lmId = (firstLandmarkHit.object.userData?.landmarkId as string | undefined) ?? null;
      if (lmId) {
        this.selectLandmarkById(lmId, false);
        return;
      }
    }

    if (buildingHit) {
      this.showBuildingHighlight(buildingHit.chunk, buildingHit.building);
      this.callbacks.onSelectBuilding?.(buildingHit.building);
      return;
    }

    this.clearBuildingHighlight();
    this.selectedLandmarkId = null;
    this.callbacks.onSelectLandmark?.(null);
    this.callbacks.onSelectBuilding?.(null);
  };

  private updateDynamicShadowFrustum(camDist: number): void {
    const shouldCastShadow = camDist <= 440;
    if (this.sunLight.castShadow !== shouldCastShadow) {
      this.sunLight.castShadow = shouldCastShadow;
      if (shouldCastShadow) {
        this.shadowDirty = true;
      }
    }
    if (!shouldCastShadow) return;

    const sunDir = this.tempVec.copy(this.uniforms.uSunDir.value);
    if (sunDir.y < 0.09) {
      sunDir.y = 0.25;
      sunDir.normalize();
    }

    const halfExtent = THREE.MathUtils.clamp(camDist * 0.45, 6, 110);
    const target = this.controls.target;

    const sunChanged = this.lastShadowSunDir.distanceTo(sunDir) > 0.004;
    const extentDrifted =
      this.lastShadowExtent === 0 ||
      Math.abs(halfExtent - this.lastShadowExtent) / this.lastShadowExtent > 0.08;
    const targetDrifted = this.lastShadowTarget.distanceTo(target) > halfExtent * 0.08;

    if (!this.shadowDirty && !sunChanged && !extentDrifted && !targetDrifted) {
      return;
    }

    // Build texel-snapped light-space center to eliminate shadow swimming
    this.lightRight.crossVectors(this.worldUp, sunDir);
    if (this.lightRight.lengthSq() < 1e-5) {
      this.lightRight.set(1, 0, 0);
    } else {
      this.lightRight.normalize();
    }
    this.lightUp.crossVectors(sunDir, this.lightRight).normalize();

    const texelWorld = (2 * halfExtent) / 2048;
    const projX = Math.round(target.dot(this.lightRight) / texelWorld) * texelWorld;
    const projY = Math.round(target.dot(this.lightUp) / texelWorld) * texelWorld;
    const projZ = target.dot(sunDir);

    const snappedTarget = new THREE.Vector3()
      .addScaledVector(this.lightRight, projX)
      .addScaledVector(this.lightUp, projY)
      .addScaledVector(sunDir, projZ);

    this.sunLight.target.position.copy(snappedTarget);
    this.sunLight.position.copy(snappedTarget).addScaledVector(sunDir, 280);
    this.sunLight.target.updateMatrixWorld();

    const sc = this.sunLight.shadow.camera;
    sc.left = -halfExtent;
    sc.right = halfExtent;
    sc.top = halfExtent;
    sc.bottom = -halfExtent;
    sc.near = 10;
    sc.far = 650;
    sc.updateProjectionMatrix();

    this.renderer.shadowMap.needsUpdate = true;
    this.lastShadowSunDir.copy(sunDir);
    this.lastShadowTarget.copy(target);
    this.lastShadowExtent = halfExtent;
    this.shadowDirty = false;
  }

  private onResize = (): void => {
    const parent = this.renderer.domElement.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  private startLoop(): void {
    const tick = (): void => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);

      const elapsed = this.clock.getElapsedTime();
      this.uniforms.uTime.value = elapsed;

      if (this.axisCruise) {
        const nowCruise = performance.now();
        const elapsedCruise = nowCruise - this.axisCruise.startMs;
        const rawP = Math.min(1, elapsedCruise / this.axisCruise.durationMs);
        const ease = trapezoidEase(rawP);
        const currentKm = THREE.MathUtils.lerp(this.axisCruise.startKm, this.axisCruise.endKm, ease);
        const curr = this.axisLayer.sampleAtKm(currentKm);
        const ahead = this.axisLayer.sampleAtKm(currentKm - 4.5);
        const height = 15.5 + 8.5 * Math.sin(ease * Math.PI);
        const lateral = 13.5;

        const desiredPos = new THREE.Vector3(curr.pos.x + lateral, curr.pos.y + height, curr.pos.z + 7.5);
        const desiredTarget = new THREE.Vector3(ahead.pos.x, ahead.pos.y + 1.6, ahead.pos.z);
        const entryBlend = Math.min(1, elapsedCruise / 1500);
        const entryEase = 1 - Math.pow(1 - entryBlend, 3);

        this.camera.position.lerpVectors(this.axisCruise.entryPos, desiredPos, entryEase);
        this.controls.target.lerpVectors(this.axisCruise.entryTarget, desiredTarget, entryEase);

        if (nowCruise - this.axisCruise.lastStreamMs >= 350) {
          this.axisCruise.lastStreamMs = nowCruise;
          const streamSample = this.axisLayer.sampleAtKm(currentKm - 9.0);
          this.updateChunkStreaming(streamSample.pos);
        }

        this.axisCruise.onProgress?.({
          km: currentKm,
          label: curr.label,
          progress01: rawP
        });

        if (rawP >= 1) {
          this.stopAxisCruise();
        }
      } else if (this.flyAnim) {
        const p = Math.min(1, (performance.now() - this.flyAnim.startMs) / this.flyAnim.durationMs);
        const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        this.controls.target.lerpVectors(this.flyAnim.startTarget, this.flyAnim.endTarget, ease);
        this.camera.position.lerpVectors(this.flyAnim.startPos, this.flyAnim.endPos, ease);
        if (p >= 1) {
          this.flyAnim = null;
        }
      }

      this.controls.update();
      if (!this.flyAnim && !this.axisCruise) {
        this.clampCameraTarget();
      }

      const camDist = this.camera.position.distanceTo(this.controls.target);
      const nextNear = Math.max(0.03, camDist * 0.02);
      const nextFar = Math.max(4800, camDist + 3800);
      if (Math.abs(this.camera.near - nextNear) > 0.01 || Math.abs(this.camera.far - nextFar) > 10) {
        this.camera.near = nextNear;
        this.camera.far = nextFar;
        this.camera.updateProjectionMatrix();
      }

      this.updateAdaptiveFog(camDist);
      this.skyDome.position.copy(this.camera.position);
      if (this.horizonMesh) {
        this.horizonMesh.visible = this.mountainsEnabled && camDist < 880;
      }

      const nowMs = performance.now();
      if (!this.axisCruise && nowMs - this.lastStreamCheckMs >= 300) {
        this.lastStreamCheckMs = nowMs;
        this.updateChunkStreaming();
      }

      this.landmarksBundle.updateAppearance(this.nightFactor, elapsed, this.currentLens);
      this.metroLayer?.update(elapsed);
      this.axisLayer.update(elapsed, this.nightFactor);
      this.updateDynamicShadowFrustum(camDist);

      this.renderer.render(this.scene, this.camera);

      const canvas = this.renderer.domElement;
      const polarRad = this.controls.getPolarAngle();
      const azimuthRad = this.controls.getAzimuthalAngle();
      const camSig = `${this.controls.target.x.toFixed(2)},${this.controls.target.y.toFixed(2)},${this.controls.target.z.toFixed(2)},${this.camera.position.x.toFixed(2)},${this.camera.position.y.toFixed(2)},${this.camera.position.z.toFixed(2)}`;

      this.labelManager.update({
        camera: this.camera,
        camDist,
        polarAngleRad: polarRad,
        width: canvas.clientWidth,
        height: canvas.clientHeight,
        landmarks: this.manifest.landmarks,
        peaks: this.manifest.peaks || [],
        seismicMarkers: this.geomorphLayer.markers,
        showGeomorph: this.currentLens === "geomorph",
        axisMilestones: this.axisLayer.getMilestoneMarkers(),
        showAxis: this.currentLens === "axis",
        selectedLandmarkId: this.selectedLandmarkId,
        heightScale: this.heightScale,
        clarity: this.clarity,
        showHorizon: Boolean(this.horizonMesh?.visible)
      });

      if (camSig !== this.lastReportedCam) {
        this.lastReportedCam = camSig;
        this.callbacks.onCameraMove?.({
          tx: this.controls.target.x,
          ty: this.controls.target.y,
          tz: this.controls.target.z,
          ox: this.camera.position.x - this.controls.target.x,
          oy: this.camera.position.y - this.controls.target.y,
          oz: this.camera.position.z - this.controls.target.z,
          azimuthRad,
          polarRad
        });
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.stopTour();
    this.stopAxisCruise();
    window.removeEventListener("resize", this.onResize);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    this.renderer.domElement.removeEventListener("wheel", this.onCanvasWheel, { capture: true });
    this.renderer.domElement.removeEventListener("gesturestart", this.onGestureStart as EventListener);
    this.renderer.domElement.removeEventListener("gesturechange", this.onGestureChange as EventListener);
    for (const rec of this.loadedChunkMap.values()) {
      rec.chunk.geometry.dispose();
    }
    this.loadedChunkMap.clear();
    for (const g of this.coreGeometries) {
      g.dispose();
    }
    this.highlightGeom?.dispose();
    this.controls.dispose();
    this.metroLayer?.dispose();
    this.axisLayer.dispose();
    this.landmarkMaterials.dispose();
    this.renderer.dispose();
  }
}

