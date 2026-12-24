import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type BloomNode from 'three/addons/tsl/display/BloomNode.js';
import type { QualityPreset, RendererBackend } from '../types/game';

export interface EngineCallbacks {
  onUpdate: (dt: number, elapsed: number) => void;
  onFpsUpdate?: (fps: number) => void;
  onBackendReady?: (backend: RendererBackend) => void;
}

export class Engine {
  public readonly container: HTMLElement;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public renderer!: THREE.WebGPURenderer;

  private renderPipeline: THREE.RenderPipeline | null = null;
  private bloomNode: BloomNode | null = null;
  private bloomEnabled = true;
  private postProcessingAvailable = false;
  private qualityPreset: QualityPreset = 'high';
  private backend: RendererBackend = 'WebGL 2';

  private rafId: number | null = null;
  private running = false;
  private disposed = false;
  private lastTimeMs = 0;
  private elapsedSeconds = 0;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private callbacks: EngineCallbacks | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0a1520');

    const width = Math.max(container.clientWidth, window.innerWidth, 1);
    const height = Math.max(container.clientHeight, window.innerHeight, 1);
    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.15, 650);
    this.camera.position.set(0, 6.5, 13);
  }

  public async init(): Promise<RendererBackend> {
    this.renderer = await this.createAndInitRenderer();

    const width = Math.max(this.container.clientWidth, window.innerWidth, 1);
    const height = Math.max(this.container.clientHeight, window.innerHeight, 1);

    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = this.qualityPreset !== 'low';

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    const backendObj = this.renderer.backend as {
      isWebGPUBackend?: boolean;
      isWebGLBackend?: boolean;
    };
    this.backend = backendObj?.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';

    this.setupPostProcessing();
    window.addEventListener('resize', this.handleResize);

    return this.backend;
  }

  private async createAndInitRenderer(): Promise<THREE.WebGPURenderer> {
    const preferWebGPU = typeof navigator !== 'undefined' && 'gpu' in navigator;

    if (preferWebGPU) {
      try {
        const gpuRenderer = new THREE.WebGPURenderer({
          antialias: true,
          powerPreference: 'high-performance',
        });
        await gpuRenderer.init();
        return gpuRenderer;
      } catch (err) {
        console.warn('[Engine] WebGPU 初始化失败，自动降级为 WebGL 2:', err);
      }
    }

    const glRenderer = new THREE.WebGPURenderer({
      antialias: true,
      forceWebGL: true,
    });
    await glRenderer.init();
    return glRenderer;
  }

  private setupPostProcessing(): void {
    try {
      const pipeline = new THREE.RenderPipeline(this.renderer);
      const scenePass = pass(this.scene, this.camera);
      const scenePassColor = scenePass.getTextureNode('output');
      const bloomPass = bloom(scenePassColor, 0.34, 0.42, 0.78);
      pipeline.outputNode = scenePassColor.add(bloomPass);

      this.renderPipeline = pipeline;
      this.bloomNode = bloomPass;
      this.postProcessingAvailable = true;
    } catch (err) {
      console.warn('[Engine] TSL 后处理初始化失败，回退至直接渲染:', err);
      this.renderPipeline = null;
      this.bloomNode = null;
      this.postProcessingAvailable = false;
    }
  }

  public getBackend(): RendererBackend {
    return this.backend;
  }

  public getFps(): number {
    return this.currentFps;
  }

  public getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public isBloomEnabled(): boolean {
    return this.bloomEnabled && this.postProcessingAvailable;
  }

  public setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
    if (this.bloomNode) {
      this.bloomNode.strength.value = enabled
        ? this.qualityPreset === 'medium'
          ? 0.24
          : 0.34
        : 0;
    }
  }

  public setQualityPreset(preset: QualityPreset): void {
    this.qualityPreset = preset;
    if (!this.renderer) return;

    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.shadowMap.enabled = preset !== 'low';

    if (preset === 'low') {
      this.bloomEnabled = false;
    } else if (preset === 'high' || preset === 'medium') {
      this.bloomEnabled = true;
    }

    if (this.bloomNode) {
      this.bloomNode.strength.value =
        preset === 'low' ? 0 : preset === 'medium' ? 0.24 : 0.34;
    }
  }

  private getTargetPixelRatio(): number {
    const dpr = window.devicePixelRatio || 1;
    switch (this.qualityPreset) {
      case 'high':
        return Math.min(dpr, 2);
      case 'medium':
        return Math.min(dpr, 1.5);
      case 'low':
        return 1;
    }
  }

  public start(callbacks: EngineCallbacks): void {
    if (this.running || this.disposed) return;
    this.callbacks = callbacks;
    this.callbacks.onBackendReady?.(this.backend);
    this.running = true;
    this.lastTimeMs = performance.now();
    this.fpsTimer = 0;
    this.fpsFrames = 0;
    this.loop(this.lastTimeMs);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private loop = (nowMs: number): void => {
    if (!this.running || this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    // 钳制 deltaTime，防止切标签页回来瞬移或物理穿透
    const rawDt = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsedSeconds += dt;

    // FPS 统计（每 0.4 秒平滑刷新）
    this.fpsFrames += 1;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.4) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsTimer);
      this.fpsFrames = 0;
      this.fpsTimer = 0;
      this.callbacks?.onFpsUpdate?.(this.currentFps);
    }

    try {
      this.callbacks?.onUpdate(dt, this.elapsedSeconds);
    } catch (err) {
      console.error('[Engine] 逻辑帧更新异常:', err);
    }

    this.renderFrame();
  };

  private renderFrame(): void {
    if (this.bloomEnabled && this.postProcessingAvailable && this.renderPipeline) {
      try {
        this.renderPipeline.render();
        return;
      } catch (err) {
        console.warn('[Engine] RenderPipeline 渲染异常，自动回退直接渲染:', err);
        this.postProcessingAvailable = false;
      }
    }

    try {
      this.renderer.render(this.scene, this.camera);
    } catch (err) {
      console.error('[Engine] 直接渲染异常:', err);
    }
  }

  private handleResize = (): void => {
    if (this.disposed || !this.renderer) return;
    const width = Math.max(this.container.clientWidth, window.innerWidth, 1);
    const height = Math.max(this.container.clientHeight, window.innerHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
  };

  public dispose(): void {
    this.disposed = true;
    this.stop();
    window.removeEventListener('resize', this.handleResize);
    if (this.renderPipeline) {
      this.renderPipeline.dispose();
      this.renderPipeline = null;
    }
    this.bloomNode = null;
    if (this.renderer) {
      this.renderer.dispose();
    }
  }
}
