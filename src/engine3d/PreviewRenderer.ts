/**
 * CircuitLoft — Lightweight Interactive 3D GLB Turntable Renderer (PreviewRenderer)
 *
 * Designed for the Proteus/PSpice Pick Devices modal's [2D Pinout | 3D Model] preview toggle:
 * - Clean mount(container) / setDevice(catalogId) / setModel(glbPath, opts) / setTheme() / dispose() API
 * - Auto-normalizes any Blender GLB (from 7 mm resistor to 313 mm RIGOL scope) cleanly into view
 * - AgXToneMapping + RoomEnvironment studio IBL + smooth auto-rotate turntable (pauses on drag)
 * - Live resistor color bands matching the highlighted catalog resistor preset!
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  getBlackBoxDefinition,
  isBlackBoxCatalogId,
  isReal3dPcbBoardBlackBox,
  type BlackBoxDefinition,
} from '../core/blackbox';
import { getCatalogDevice } from '../core/catalog';
import type { LedColorId } from '../core/contracts';
import { SCENE_OBJECT_SPECS, isSceneObjectCatalogId } from '../core/phase14Catalog';
import type { SceneObjectCatalogId, StudioTheme } from '../core/types';
import { AssetLoader, disposeObjectSubtree } from './AssetLoader';
import { createBlackBoxIcMesh } from './componentRig/blackboxMesh';
import { createRealPcbBoardMesh, disposeRealPcbBoardVisualRig, type RealPcbBoardVisualRig } from './componentRig/pcbBoardMesh';
import { applyIotPreviewScreenToObject } from './componentRig/iotModuleVisuals';
import { applyPhase14PreviewDetailsToObject } from './componentRig/phase14Visuals';
import { applyResistorColorBandsToObject } from './componentRig/resistorColorTexture';
import {
  createCandleLightRig,
  createCursorFlashlightRig,
  disposeSceneLightRig,
  type SceneLightRig,
} from './sceneLightVisuals';

const PREVIEW_LED_HEX: Record<LedColorId, number> = {
  red: 0xdc2626,
  green: 0x16a34a,
  blue: 0x2563eb,
  yellow: 0xeab308,
  white: 0xf1f5f9,
};

export interface PreviewModelOptions {
  /** Optional resistance in Ohms to paint dynamic resistor bands onto resistor_1k.glb */
  resistorOhms?: number;
  resistorBandCount?: 4 | 5;
  resistorTolerancePercent?: number;
  /** Optional 5mm LED color tint for led_5mm.glb */
  ledColor?: LedColorId;
  /** Optional catalog ID + commercial part number for IC laser-etched preview markings */
  catalogId?: string;
  partNumber?: string;
}

export class PreviewRenderer {
  private container: HTMLElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private controls: OrbitControls | null = null;
  private pmrem: THREE.PMREMGenerator | null = null;
  private envTex: THREE.Texture | null = null;

  private modelWrapper: THREE.Group | null = null;
  private currentModel: THREE.Group | null = null;
  private currentModelOwnsGeo = false;
  private currentLightRig: SceneLightRig | null = null;
  private currentPcbBoardRig: RealPcbBoardVisualRig | null = null;
  private currentPreviewTex: THREE.CanvasTexture | null = null;
  private turntableDisk: THREE.Mesh | null = null;
  private diskMat: THREE.MeshStandardMaterial | null = null;

  private resizeObserver: ResizeObserver | null = null;
  private rafId: number | null = null;
  private requestSeq = 0;
  private mounted = false;
  private theme: StudioTheme = 'dark';
  private autoRotate = true;

  /** Mount the lightweight 3D preview renderer into a DOM element */
  mount(container: HTMLElement, initialTheme: StudioTheme = 'dark'): void {
    if (this.mounted) {
      this.dispose();
    }
    this.container = container;
    this.theme = initialTheme;
    this.mounted = true;

    const width = Math.max(container.clientWidth, 120);
    const height = Math.max(container.clientHeight, 120);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = initialTheme === 'dark' ? 1.02 : 0.98;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(initialTheme === 'dark' ? 0x0a0f18 : 0xf1f5f9);
    this.scene = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envTex = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    scene.environment = envTex;
    this.pmrem = pmrem;
    this.envTex = envTex;

    const key = new THREE.DirectionalLight(0xfff8f0, 1.85);
    key.position.set(-2.0, 3.6, 2.8);
    const fill = new THREE.DirectionalLight(0xdbeafe, 0.85);
    fill.position.set(2.5, 1.8, 2.2);
    const rim = new THREE.DirectionalLight(0x93c5fd, 1.0);
    rim.position.set(1.2, 2.4, -3.2);
    scene.add(key, fill, rim);

    // Subtle circular turntable stage disc
    const diskMat = new THREE.MeshStandardMaterial({
      color: initialTheme === 'dark' ? 0x1a2436 : 0xdce5f2,
      roughness: 0.55,
      metalness: 0.14,
      transparent: true,
      opacity: 0.85,
    });
    const disk = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.24, 0.04, 48), diskMat);
    disk.position.y = -0.52;
    scene.add(disk);
    this.turntableDisk = disk;
    this.diskMat = diskMat;

    const wrapper = new THREE.Group();
    wrapper.name = 'PreviewModelWrapper';
    scene.add(wrapper);
    this.modelWrapper = wrapper;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 30);
    camera.position.set(-1.35, 1.05, 2.55);
    this.camera = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 1.1;
    controls.maxDistance = 5.5;
    controls.autoRotate = this.autoRotate;
    controls.autoRotateSpeed = 2.2;
    controls.target.set(0, 0.05, 0);
    controls.update();
    this.controls = controls;
    renderer.domElement.addEventListener('wheel', this.onWheel, { passive: false, capture: true });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.rafId = requestAnimationFrame(this.renderLoop);
  }

  /** Convenience helper: load & frame a device directly by CatalogDevice ID (including resistor color bands, 3D scene objects & procedural Black-Box DIP ICs!) */
  async setDevice(catalogId: string): Promise<void> {
    const device = getCatalogDevice(catalogId);
    if (!device) return;
    if (isSceneObjectCatalogId(catalogId)) {
      this.setProceduralSceneObject(catalogId);
      return;
    }
    if (isBlackBoxCatalogId(catalogId) || device.category === 'blackbox') {
      const def = getBlackBoxDefinition(catalogId);
      if (def) {
        if (isReal3dPcbBoardBlackBox(def)) {
          await this.setRealPcbBoardPreview(def);
          return;
        }
        this.setProceduralBlackBox(def);
        return;
      }
    }
    if (!device.glbPath) return;
    await this.setModel(device.glbPath, {
      resistorOhms: device.category === 'resistors' ? device.defaultNumericValue : undefined,
      resistorBandCount: device.defaultBandCount,
      resistorTolerancePercent: device.defaultTolerancePercent,
      ledColor: device.physicalPreviewId === 'led-5mm' ? device.defaultParams15.ledColor : undefined,
      catalogId: device.id,
      partNumber: device.partNumber,
    });
  }

  /** Render a studio-lit rotatable Real 3D PCB Board (with all real mounted GLB parts) on the preview turntable */
  private async setRealPcbBoardPreview(def: BlackBoxDefinition): Promise<void> {
    if (!this.mounted || !this.modelWrapper) return;
    const token = ++this.requestSeq;
    const maxAniso = this.renderer?.capabilities.getMaxAnisotropy() ?? 4;
    const group = await createRealPcbBoardMesh(def, {
      envIntensity: 1.08,
      maxAnisotropy: maxAniso,
      castShadow: false,
      receiveShadow: false,
      previewMode: true,
    });
    if (!this.mounted || token !== this.requestSeq || !this.modelWrapper) {
      disposeRealPcbBoardVisualRig(group.userData.pcbBoardVisualRig as RealPcbBoardVisualRig | undefined);
      disposeObjectSubtree(group);
      return;
    }

    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 1e-5);
    const scale = 1.48 / maxDim;

    group.scale.setScalar(scale);
    group.position.set(-center.x * scale, -0.48 - box.min.y * scale, -center.z * scale);

    this.clearCurrentModel();
    this.modelWrapper.add(group);
    this.currentModel = group;
    this.currentPcbBoardRig = (group.userData.pcbBoardVisualRig as RealPcbBoardVisualRig | undefined) ?? null;
    this.currentModelOwnsGeo = true;

    const normHeight = size.y * scale;
    const targetY = -0.48 + normHeight * 0.48;
    if (this.controls && this.camera) {
      this.controls.target.set(0, targetY, 0);
      this.camera.position.set(-1.42, targetY + 1.12, 2.75);
      this.controls.update();
    }
  }

  /** Render a studio-lit rotatable procedural 3D preview for any Phase 18 Black-Box DIP IC (`bbx-*`) */
  private setProceduralBlackBox(def: BlackBoxDefinition): void {
    if (!this.mounted || !this.modelWrapper) return;
    this.requestSeq++;

    const maxAniso = this.renderer?.capabilities.getMaxAnisotropy() ?? 4;
    const group = createBlackBoxIcMesh(def, {
      envIntensity: 1.08,
      maxAnisotropy: maxAniso,
      castShadow: false,
      receiveShadow: false,
      previewLedOn: true,
    });

    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 1e-5);
    const scale = 1.38 / maxDim;

    group.scale.setScalar(scale);
    group.position.set(-center.x * scale, -0.48 - box.min.y * scale, -center.z * scale);

    this.clearCurrentModel();
    this.modelWrapper.add(group);
    this.currentModel = group;
    // Shared per-package geometries & cached top-plate texture stay alive; instance materials dispose cleanly!
    this.currentModelOwnsGeo = false;

    const normHeight = size.y * scale;
    const targetY = -0.48 + normHeight * 0.48;
    if (this.controls && this.camera) {
      this.controls.target.set(0, targetY, 0);
      this.camera.position.set(-1.48, targetY + 1.06, 2.92);
      this.controls.update();
    }
  }

  /** Render a crisp procedural PBR turntable preview for Phase 14/54 Physical Scene Objects & Light Sources */
  private setProceduralSceneObject(catalogId: SceneObjectCatalogId): void {
    if (!this.mounted || !this.modelWrapper) return;
    this.requestSeq++;

    const spec = SCENE_OBJECT_SPECS[catalogId];
    const group = new THREE.Group();
    group.name = `PreviewSceneObject_${spec.shape}`;

    let ownedLightRig: SceneLightRig | null = null;
    if (spec.shape === 'light-candle') {
      ownedLightRig = createCandleLightRig({
        bodyColorHex: spec.defaultColorHex,
        lightColorHex: spec.defaultLightColorHex ?? '#ffb347',
        intensityLux: spec.defaultLightIntensityLux ?? 350,
        enabled: true,
        envIntensity: 1.08,
        includePointLight: true,
        castShadow: false,
      });
      group.add(ownedLightRig.group);
    } else if (spec.shape === 'light-cursor') {
      ownedLightRig = createCursorFlashlightRig({
        bodyColorHex: spec.defaultColorHex,
        lightColorHex: spec.defaultLightColorHex ?? '#e0f2fe',
        intensityLux: spec.defaultLightIntensityLux ?? 900,
        enabled: true,
        heightY: 0.048,
        envIntensity: 1.12,
        includePointLight: false,
        isPreview: true,
      });
      group.add(ownedLightRig.group);
    } else {
      const [w, h, d] = spec.defaultDimensionsM;
      let geo: THREE.BufferGeometry;
      if (spec.shape === 'sphere') {
        geo = new THREE.SphereGeometry(Math.max(w, h, d) * 0.5, 36, 24);
      } else if (spec.shape === 'cylinder') {
        const r = Math.max(w, d) * 0.5;
        geo = new THREE.CylinderGeometry(r, r, h, 36);
      } else {
        geo = new THREE.BoxGeometry(w, h, d);
      }

      const roughness = spec.shape === 'wall' ? 0.62 : spec.shape === 'sphere' ? 0.24 : 0.34;
      const metalness = spec.shape === 'wall' ? 0.08 : 0.14;
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(spec.defaultColorHex),
        roughness,
        metalness,
        envMapIntensity: 1.05,
      });
      const mesh = new THREE.Mesh(geo, mat);
      group.add(mesh);
    }

    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 1e-5);
    const scale = 1.30 / maxDim;

    group.scale.setScalar(scale);
    group.position.set(-center.x * scale, -0.48 - box.min.y * scale, -center.z * scale);

    this.clearCurrentModel();
    this.modelWrapper.add(group);
    this.currentModel = group;
    this.currentLightRig = ownedLightRig;
    this.currentModelOwnsGeo = ownedLightRig === null;

    const normHeight = size.y * scale;
    const targetY = -0.48 + normHeight * 0.48;
    if (this.controls && this.camera) {
      this.controls.target.set(0, targetY, 0);
      this.camera.position.set(-1.48, targetY + 1.06, 2.92);
      this.controls.update();
    }
  }

  private clearCurrentModel(): void {
    if (this.currentPreviewTex) {
      this.currentPreviewTex.dispose();
      this.currentPreviewTex = null;
    }
    if (this.currentLightRig) {
      disposeSceneLightRig(this.currentLightRig);
      this.currentLightRig = null;
    }
    if (this.currentPcbBoardRig) {
      disposeRealPcbBoardVisualRig(this.currentPcbBoardRig);
      this.currentPcbBoardRig = null;
    }
    if (this.currentModel && this.modelWrapper) {
      this.modelWrapper.remove(this.currentModel);
      if (this.currentModelOwnsGeo) {
        disposeObjectSubtree(this.currentModel, {
          disposeGeometries: true,
          disposeTextures: false,
        });
      } else {
        disposeObjectSubtree(this.currentModel, {
          disposeGeometries: false,
          disposeTextures: false,
        });
      }
      this.currentModel = null;
      this.currentModelOwnsGeo = false;
    }
  }

  /** Load any GLB by path, auto-normalize its bounding scale to fit the turntable stage */
  async setModel(glbPath: string, options: PreviewModelOptions = {}): Promise<void> {
    if (!this.mounted || !this.modelWrapper || !this.renderer) return;
    const token = ++this.requestSeq;

    try {
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      const cloned = await AssetLoader.loadSceneClone(glbPath, {
        envIntensity: 1.05,
        maxAnisotropy: maxAniso,
        cloneMaterials: true,
        castShadow: false,
        receiveShadow: false,
      });

      if (!this.mounted || token !== this.requestSeq || !this.modelWrapper) {
        disposeObjectSubtree(cloned);
        return;
      }

      const previewDev = options.catalogId ? getCatalogDevice(options.catalogId) : undefined;
      const allowColorBands = previewDev ? Boolean(previewDev.assetContract.colorBandMeshName) : true;
      if (options.resistorOhms !== undefined && allowColorBands) {
        applyResistorColorBandsToObject(
          cloned,
          options.resistorOhms,
          options.resistorBandCount ?? 4,
          options.resistorTolerancePercent,
          maxAniso,
          options.catalogId
        );
      }

      if (options.ledColor) {
        const hex = PREVIEW_LED_HEX[options.ledColor] ?? 0xdc2626;
        cloned.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.name === 'LED_Dome' && obj.material instanceof THREE.MeshStandardMaterial) {
            obj.material.color.setHex(hex);
            obj.material.emissive.setHex(hex);
            obj.material.emissiveIntensity = 0.42;
            obj.material.roughness = 0.14;
            obj.material.metalness = 0.02;
          }
        });
      }

      // Paint crisp live demo CanvasTexture onto Screen_Display & Phase 14 IC markings / 7-seg / RGB LED previews!
      const nextPreviewTex = applyIotPreviewScreenToObject(cloned, glbPath, maxAniso);
      applyPhase14PreviewDetailsToObject(cloned, options.catalogId, options.partNumber, glbPath, maxAniso);

      // Normalize bounding box cleanly with ~18% extra breathing margin so IC pins never clip borders
      cloned.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(cloned);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 1e-5);
      const scale = 1.38 / maxDim;

      cloned.scale.setScalar(scale);
      cloned.position.set(
        -center.x * scale,
        -0.48 - box.min.y * scale,
        -center.z * scale
      );

      // Swap model cleanly (disposing any prior dynamic Screen_Display CanvasTexture!)
      this.clearCurrentModel();
      this.modelWrapper.add(cloned);
      this.currentModel = cloned;
      this.currentModelOwnsGeo = false;
      this.currentPreviewTex = nextPreviewTex;

      // Re-center OrbitControls target onto visual vertical midpoint with generous framing margin
      const normHeight = size.y * scale;
      const targetY = -0.48 + normHeight * 0.48;
      if (this.controls && this.camera) {
        this.controls.target.set(0, targetY, 0);
        this.camera.position.set(-1.48, targetY + 1.06, 2.92);
        this.controls.update();
      }
    } catch (err) {
      console.error(`[PreviewRenderer] Failed to load model ${glbPath}:`, err);
    }
  }

  setTheme(theme: StudioTheme): void {
    this.theme = theme;
    if (this.scene) {
      this.scene.background = new THREE.Color(theme === 'dark' ? 0x0a0f18 : 0xf1f5f9);
    }
    if (this.renderer) {
      this.renderer.toneMappingExposure = theme === 'dark' ? 1.02 : 0.98;
    }
    if (this.diskMat) {
      this.diskMat.color.setHex(theme === 'dark' ? 0x1a2436 : 0xdce5f2);
    }
  }

  setAutoRotate(enabled: boolean): void {
    this.autoRotate = enabled;
    if (this.controls) {
      this.controls.autoRotate = enabled;
    }
  }

  private handleResize(): void {
    if (!this.container || !this.renderer || !this.camera) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private readonly renderLoop = (): void => {
    if (!this.mounted) return;
    this.rafId = requestAnimationFrame(this.renderLoop);
    this.controls?.update();
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  };

  private readonly onWheel = (e: WheelEvent): void => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    e.stopPropagation();
    if (!this.camera || !this.controls || !Number.isFinite(e.deltaY) || e.deltaY === 0) return;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const curDist = offset.length();
    if (curDist < 1e-6) return;
    const norm =
      Math.abs(e.deltaY) < 35
        ? e.deltaY * 0.0072
        : Math.sign(e.deltaY) * Math.min(0.24, Math.abs(e.deltaY) * 0.0018);
    const nextDist = THREE.MathUtils.clamp(
      curDist * Math.exp(norm),
      this.controls.minDistance,
      this.controls.maxDistance
    );
    offset.multiplyScalar(nextDist / curDist);
    this.camera.position.copy(this.controls.target).add(offset);
    this.camera.lookAt(this.controls.target);
  };

  dispose(): void {
    this.mounted = false;
    this.requestSeq++;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const wheelDom = this.renderer?.domElement;
    wheelDom?.removeEventListener('wheel', this.onWheel, { capture: true });

    this.clearCurrentModel();
    if (this.turntableDisk) {
      this.turntableDisk.geometry.dispose();
      this.diskMat?.dispose();
      this.turntableDisk = null;
      this.diskMat = null;
    }
    this.envTex?.dispose();
    this.pmrem?.dispose();
    this.controls?.dispose();

    const dom = this.renderer?.domElement;
    dom?.parentElement?.removeChild(dom);
    this.renderer?.dispose();

    this.envTex = null;
    this.pmrem = null;
    this.controls = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.modelWrapper = null;
    this.container = null;
  }
}
