// Renderer + post-processing chain with quality tiers.
// RenderPass → GTAO (ambient occlusion) → Bloom → SMAA → Output (tone map + sRGB).

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TIERS } from '../../src/quality.js';

export class Pipeline {
  constructor(canvas, tierName = 'high', { preserveDrawingBuffer = false } = {}) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.AgXToneMapping;
    r.toneMappingExposure = 1;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.tierName = tierName;
    this.tier = TIERS[tierName];
    this.size = { w: 1, h: 1 };
  }

  /** Build the post chain for a scene and camera. */
  attach(scene, camera) {
    this.scene = scene; this.camera = camera;
    const r = this.renderer;
    this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 0 }));
    this.renderPass = new RenderPass(scene, camera);
    this.gtao = new GTAOPass(scene, camera, 1, 1);
    this.gtao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 16, distanceFallOff: 1 });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
    this.gtao.blendIntensity = 0.9;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.2, 0.55, 0.92);
    this.smaa = new SMAAPass();
    this.output = new OutputPass();
    for (const p of [this.renderPass, this.gtao, this.bloom, this.smaa, this.output]) this.composer.addPass(p);
    this.setTier(this.tierName);
  }

  setTier(name) {
    this.tierName = TIERS[name] ? name : 'medium';
    this.tier = TIERS[this.tierName];
    const t = this.tier;
    this.renderer.setPixelRatio(Math.min(t.pixelRatio, window.devicePixelRatio || 1));
    // MSAA on the scene target when SMAA is off keeps edges acceptable on Low.
    if (this.gtao) {
      this.gtao.enabled = t.ao;
      this.bloom.enabled = t.bloom;
      this.smaa.enabled = t.smaa;
    }
    this.setSize(this.size.w, this.size.h);
    return this.tier;
  }

  setSize(w, h) {
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  /** Night factor 0..1 tunes bloom: subtle highlights by day, glowing lights at night. */
  setNight(k) {
    if (!this.bloom) return;
    // By day the physical sky is very bright in linear HDR, so only sun glints bloom.
    this.bloom.strength = 0.06 + 0.8 * k;
    this.bloom.threshold = 6 - 5.2 * k;
    this.bloom.radius = 0.35 + 0.3 * k;
  }

  render() {
    this.composer.render();
  }
}
