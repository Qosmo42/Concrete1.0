/**
 * CircuitLoft — Phase 54 Procedural 3D Optical Light Source Visuals
 *
 * Shared lightweight Three.js builders for:
 * 1. `obj-light-candle` — Turned brass saucer + ivory wax pillar + wick + live flickering dual-layer flame
 *    + soft additive halo + lightweight non-shadow PointLight (preserves 60 FPS on 4 GB GPUs!)
 * 2. `obj-light-cursor` — Angled anodized aluminum lab pen flashlight + machined chrome bezel + glowing LED lens
 *    + soft translucent volumetric beam cone + illuminated breadboard light pool + lightweight PointLight
 *
 * Used by BOTH `SceneObjectController` (live 3D workbench) and `PreviewRenderer` (Pick Devices 3D turntable).
 */

import * as THREE from 'three';

let sharedHaloTex: THREE.CanvasTexture | null = null;
let sharedConeAlphaTex: THREE.CanvasTexture | null = null;

/** Shared radial soft glow texture (cached once for zero per-object texture allocations) */
export function getSharedLightHaloTexture(): THREE.CanvasTexture {
  if (sharedHaloTex) return sharedHaloTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.24, 'rgba(255, 255, 255, 0.72)');
    grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.22)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  sharedHaloTex = tex;
  return tex;
}

/** Shared soft vertical fade alpha map for translucent volumetric flashlight beam cone */
export function getSharedLightConeAlphaTexture(): THREE.CanvasTexture {
  if (sharedConeAlphaTex) return sharedConeAlphaTex;
  const w = 32;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Three.js alphaMap samples the GREEN (.g) luminance channel — paint true grayscale rgb(v,v,v) over #000000!
    // ConeGeometry UV v=1 is apex (top at LED lens), v=0 is open base (bottom on breadboard); canvas y=0 -> v=1.
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, 'rgb(0, 0, 0)');
    grad.addColorStop(0.08, 'rgb(235, 235, 235)');
    grad.addColorStop(0.42, 'rgb(133, 133, 133)');
    grad.addColorStop(0.85, 'rgb(41, 41, 41)');
    grad.addColorStop(1.0, 'rgb(0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  sharedConeAlphaTex = tex;
  return tex;
}

export interface CandleLightRig {
  kind: 'light-candle';
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  waxMat: THREE.MeshStandardMaterial;
  flameGroup: THREE.Group;
  innerFlame: THREE.Mesh;
  outerFlame: THREE.Mesh;
  outerFlameMat: THREE.MeshBasicMaterial;
  haloSprite: THREE.Sprite;
  haloMat: THREE.SpriteMaterial;
  baseHaloOpacity: number;
  smokeGroup: THREE.Group;
  smokePuffs: Array<{ sprite: THREE.Sprite; mat: THREE.SpriteMaterial; seed: number }>;
  blowoutProgress: number;
  smokeAgeSec: number;
  smokeDriftX: number;
  smokeDriftZ: number;
  pointLight: THREE.PointLight | null;
  flickerPhase: number;
  baseIntensity: number;
}

export interface CursorFlashlightRig {
  kind: 'light-cursor';
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  lensMat: THREE.MeshStandardMaterial;
  coneMesh: THREE.Mesh;
  coneMat: THREE.MeshBasicMaterial;
  spotMesh: THREE.Mesh;
  spotMat: THREE.MeshBasicMaterial;
  haloSprite: THREE.Sprite;
  haloMat: THREE.SpriteMaterial;
  pointLight: THREE.PointLight | null;
}

export type SceneLightRig = CandleLightRig | CursorFlashlightRig;

function tagEntityUserData(obj: THREE.Object3D, entityId?: string): void {
  if (!entityId) return;
  obj.userData.entityKind = 'scene-object';
  obj.userData.entityId = entityId;
}

/** Build procedural 3D wax candle on a turned brass saucer base with live flickering flame & halo */
export function createCandleLightRig(opts: {
  entityId?: string;
  bodyColorHex?: string;
  lightColorHex?: string;
  intensityLux?: number;
  enabled?: boolean;
  envIntensity?: number;
  includePointLight?: boolean;
  castShadow?: boolean;
}): CandleLightRig {
  const {
    entityId,
    bodyColorHex = '#fef3c7',
    lightColorHex = '#ffb347',
    intensityLux = 350,
    enabled = true,
    envIntensity = 0.92,
    includePointLight = true,
    castShadow = true,
  } = opts;

  const group = new THREE.Group();
  group.name = 'LightCandleRig';
  tagEntityUserData(group, entityId);

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4a24c,
    roughness: 0.24,
    metalness: 0.86,
    envMapIntensity: envIntensity,
  });

  // Brass saucer base + rolled lip + small side ring handle
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0102, 0.0026, 24), brassMat);
  saucer.position.y = 0.0013;
  saucer.castShadow = castShadow;
  saucer.receiveShadow = castShadow;
  tagEntityUserData(saucer, entityId);
  group.add(saucer);

  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.0114, 0.0011, 10, 24), brassMat);
  lip.rotation.x = Math.PI * 0.5;
  lip.position.y = 0.0026;
  tagEntityUserData(lip, entityId);
  group.add(lip);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0084, 0.0088, 0.0032, 20), brassMat);
  collar.position.y = 0.004;
  tagEntityUserData(collar, entityId);
  group.add(collar);

  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.0034, 0.00075, 8, 16), brassMat);
  handle.position.set(0.0138, 0.0042, 0);
  tagEntityUserData(handle, entityId);
  group.add(handle);

  // Wax pillar with slight warm subsurface emissive glow near the flame when lit
  const waxMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(bodyColorHex),
    emissive: new THREE.Color(lightColorHex),
    emissiveIntensity: enabled ? 0.14 : 0,
    roughness: 0.58,
    metalness: 0.02,
    envMapIntensity: envIntensity * 0.7,
  });
  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.0071, 0.0075, 0.0265, 22), waxMat);
  wax.position.y = 0.005 + 0.0265 * 0.5;
  wax.castShadow = castShadow;
  wax.receiveShadow = castShadow;
  tagEntityUserData(wax, entityId);
  group.add(wax);

  // Subtle melted wax lip ring at top
  const meltRim = new THREE.Mesh(new THREE.TorusGeometry(0.0063, 0.00095, 8, 20), waxMat);
  meltRim.rotation.x = Math.PI * 0.5;
  meltRim.position.y = 0.0314;
  tagEntityUserData(meltRim, entityId);
  group.add(meltRim);

  // Dark braided cotton wick
  const wickMat = new THREE.MeshStandardMaterial({
    color: 0x1c1917,
    roughness: 0.92,
    metalness: 0.0,
  });
  const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.0005, 0.0006, 0.0045, 8), wickMat);
  wick.position.y = 0.0332;
  tagEntityUserData(wick, entityId);
  group.add(wick);

  // Dual-layer glowing teardrop flame
  const flameGroup = new THREE.Group();
  flameGroup.position.set(0, 0.0384, 0);
  flameGroup.visible = enabled;
  flameGroup.userData.skipFlirOverride = true;

  const flameGeo = new THREE.SphereGeometry(1, 14, 12);
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0xfffef2,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
  });
  innerMat.userData.skipFlirOverride = true;
  const innerFlame = new THREE.Mesh(flameGeo, innerMat);
  innerFlame.scale.set(0.0017, 0.0044, 0.0017);
  innerFlame.position.y = -0.0008;
  innerFlame.renderOrder = 19;
  innerFlame.userData.skipFlirOverride = true;

  const outerFlameMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(lightColorHex),
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  outerFlameMat.userData.skipFlirOverride = true;
  const outerFlame = new THREE.Mesh(flameGeo, outerFlameMat);
  outerFlame.scale.set(0.0033, 0.0074, 0.0033);
  outerFlame.position.y = 0.0003;
  outerFlame.renderOrder = 20;
  outerFlame.userData.skipFlirOverride = true;

  const haloMat = new THREE.SpriteMaterial({
    map: getSharedLightHaloTexture(),
    color: new THREE.Color(lightColorHex),
    transparent: true,
    opacity: 0.56,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  haloMat.userData.skipFlirOverride = true;
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.scale.set(0.036, 0.036, 1);
  haloSprite.position.y = 0.001;
  haloSprite.renderOrder = 21;
  haloSprite.userData.skipFlirOverride = true;

  flameGroup.add(innerFlame, outerFlame, haloSprite);
  group.add(flameGroup);

  // Rising wispy smoke plume shown briefly right after a cooling fan blows out the candle!
  const smokeGroup = new THREE.Group();
  smokeGroup.position.set(0, 0.0365, 0);
  smokeGroup.visible = false;
  smokeGroup.userData.skipFlirOverride = true;
  const smokePuffs: Array<{ sprite: THREE.Sprite; mat: THREE.SpriteMaterial; seed: number }> = [];
  for (let i = 0; i < 4; i++) {
    const sMat = new THREE.SpriteMaterial({
      map: getSharedLightHaloTexture(),
      color: 0xdbeafe,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    sMat.userData.skipFlirOverride = true;
    const sp = new THREE.Sprite(sMat);
    sp.scale.set(0.006, 0.006, 1);
    sp.renderOrder = 22;
    sp.userData.skipFlirOverride = true;
    smokeGroup.add(sp);
    smokePuffs.push({ sprite: sp, mat: sMat, seed: i * 1.65 });
  }
  group.add(smokeGroup);

  let pointLight: THREE.PointLight | null = null;
  const baseIntensity = (Math.max(50, Math.min(1000, intensityLux)) / 350) * 0.42;
  const baseHaloOpacity = 0.36 + (Math.max(50, Math.min(1000, intensityLux)) / 1000) * 0.34;
  if (includePointLight) {
    pointLight = new THREE.PointLight(new THREE.Color(lightColorHex), enabled ? baseIntensity : 0, 0.35, 2);
    pointLight.castShadow = false; // Zero shadow-map overhead -> keeps 60 FPS on 4 GB GPUs!
    pointLight.position.set(0, 0.04, 0);
    group.add(pointLight);
  }

  // Transparent raycast hitbox covering entire candle for easy picking & right-click
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.046, 12), hitMat);
  hitMesh.position.y = 0.023;
  tagEntityUserData(hitMesh, entityId);
  group.add(hitMesh);

  return {
    kind: 'light-candle',
    group,
    hitMesh,
    waxMat,
    flameGroup,
    innerFlame,
    outerFlame,
    outerFlameMat,
    haloSprite,
    haloMat,
    baseHaloOpacity,
    smokeGroup,
    smokePuffs,
    blowoutProgress: 0,
    smokeAgeSec: -1,
    smokeDriftX: 0,
    smokeDriftZ: 0,
    pointLight,
    flickerPhase: Math.random() * Math.PI * 2,
    baseIntensity,
  };
}

/**
 * Build procedural 3D anodized aluminum laboratory pen flashlight with LED lens,
 * soft translucent volumetric light cone, illuminated breadboard spot pool & non-shadow PointLight.
 * Local origin `(0, 0, 0)` sits precisely at the LED emitter lens tip pointing straight downward.
 */
export function createCursorFlashlightRig(opts: {
  entityId?: string;
  bodyColorHex?: string;
  lightColorHex?: string;
  intensityLux?: number;
  enabled?: boolean;
  heightY?: number;
  envIntensity?: number;
  includePointLight?: boolean;
  isPreview?: boolean;
}): CursorFlashlightRig {
  const {
    entityId,
    bodyColorHex = '#334155',
    lightColorHex = '#e0f2fe',
    intensityLux = 900,
    enabled = true,
    heightY = 0.048,
    envIntensity = 0.92,
    includePointLight = true,
    isPreview = false,
  } = opts;

  const group = new THREE.Group();
  group.name = 'LightCursorFlashlightRig';
  tagEntityUserData(group, entityId);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(bodyColorHex),
    roughness: 0.34,
    metalness: 0.72,
    envMapIntensity: envIntensity,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.2,
    metalness: 0.9,
    envMapIntensity: envIntensity * 1.15,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.55,
    metalness: 0.25,
    envMapIntensity: envIntensity,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(lightColorHex),
    emissive: new THREE.Color(lightColorHex),
    emissiveIntensity: enabled ? 2.0 : 0.08,
    roughness: 0.14,
    metalness: 0.05,
  });
  lensMat.userData.skipFlirOverride = true;

  // Ergonomically angled penlight body positioned cleanly ABOVE the LED tip at (0, 0, 0)
  const barrelPivot = new THREE.Group();
  barrelPivot.rotation.set(-0.3, 0, 0.2);
  tagEntityUserData(barrelPivot, entityId);
  group.add(barrelPivot);

  // Flared aluminum optical head bezel
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0076, 0.011, 22), chromeMat);
  head.position.y = 0.0055;
  tagEntityUserData(head, entityId);
  barrelPivot.add(head);

  // Glowing convex LED lens at nose tip
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 16, 12), lensMat);
  lens.scale.set(1, 0.45, 1);
  lens.position.y = 0.0005;
  lens.userData.skipFlirOverride = true;
  tagEntityUserData(lens, entityId);
  barrelPivot.add(lens);

  // Main anodized aluminum pen barrel
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0058, 0.0064, 0.042, 22), bodyMat);
  barrel.position.y = 0.011 + 0.021;
  tagEntityUserData(barrel, entityId);
  barrelPivot.add(barrel);

  // Machined grip accent rings
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.0062, 0.00055, 8, 22), chromeMat);
  ring1.rotation.x = Math.PI * 0.5;
  ring1.position.y = 0.024;
  barrelPivot.add(ring1);

  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.0061, 0.00055, 8, 22), chromeMat);
  ring2.rotation.x = Math.PI * 0.5;
  ring2.position.y = 0.029;
  barrelPivot.add(ring2);

  // Rear rubberized click-switch tailcap
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0058, 0.0075, 18), tailMat);
  tail.position.y = 0.056;
  tagEntityUserData(tail, entityId);
  barrelPivot.add(tail);

  // Slim metallic pocket clip
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.0014, 0.024, 0.0022), chromeMat);
  clip.position.set(0.0068, 0.041, 0);
  barrelPivot.add(clip);

  // Soft translucent volumetric beam cone pointing straight downward onto breadboard
  const beamH = isPreview ? 0.036 : Math.max(0.012, heightY - 0.0095);
  const beamR = Math.max(0.015, beamH * 0.54);
  const intensityFrac = Math.max(0.12, Math.min(1.0, intensityLux / 900));

  const coneGeo = new THREE.ConeGeometry(1, 1, 28, 1, true);
  const coneMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(lightColorHex),
    alphaMap: getSharedLightConeAlphaTexture(),
    transparent: true,
    opacity: enabled ? 0.25 * intensityFrac : 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  coneMat.userData.skipFlirOverride = true;
  const coneMesh = new THREE.Mesh(coneGeo, coneMat);
  coneMesh.scale.set(beamR, beamH, beamR);
  coneMesh.position.set(0, -beamH * 0.5, 0);
  coneMesh.visible = enabled;
  coneMesh.renderOrder = 18;
  coneMesh.userData.skipFlirOverride = true;
  group.add(coneMesh);

  // Soft illuminated spot pool on breadboard/workbench surface beneath the flashlight
  const spotGeo = new THREE.CircleGeometry(1, 28);
  spotGeo.rotateX(-Math.PI * 0.5);
  const spotMat = new THREE.MeshBasicMaterial({
    map: getSharedLightHaloTexture(),
    color: new THREE.Color(lightColorHex),
    transparent: true,
    opacity: enabled ? 0.44 * intensityFrac : 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  spotMat.userData.skipFlirOverride = true;
  const spotMesh = new THREE.Mesh(spotGeo, spotMat);
  spotMesh.scale.set(beamR * 1.25, 1, beamR * 1.25);
  spotMesh.position.set(0, -beamH + 0.0008, 0);
  spotMesh.visible = enabled && !isPreview;
  spotMesh.renderOrder = 17;
  spotMesh.userData.skipFlirOverride = true;
  group.add(spotMesh);

  // Lens bloom halo sprite
  const haloMat = new THREE.SpriteMaterial({
    map: getSharedLightHaloTexture(),
    color: new THREE.Color(lightColorHex),
    transparent: true,
    opacity: enabled ? 0.62 * intensityFrac : 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  haloMat.userData.skipFlirOverride = true;
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.scale.set(0.024, 0.024, 1);
  haloSprite.position.set(0, -0.001, 0);
  haloSprite.visible = enabled;
  haloSprite.renderOrder = 21;
  haloSprite.userData.skipFlirOverride = true;
  group.add(haloSprite);

  let pointLight: THREE.PointLight | null = null;
  if (includePointLight) {
    pointLight = new THREE.PointLight(
      new THREE.Color(lightColorHex),
      enabled ? intensityFrac * 0.68 : 0,
      0.42,
      2
    );
    pointLight.castShadow = false; // Zero shadow-map overhead!
    pointLight.position.set(0, -0.006, 0);
    group.add(pointLight);
  }

  // Raycast hitbox on angled barrel for selecting / right-clicking the flashlight
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.064, 12), hitMat);
  hitMesh.position.y = 0.03;
  tagEntityUserData(hitMesh, entityId);
  barrelPivot.add(hitMesh);

  return {
    kind: 'light-cursor',
    group,
    hitMesh,
    bodyMat,
    lensMat,
    coneMesh,
    coneMat,
    spotMesh,
    spotMat,
    haloSprite,
    haloMat,
    pointLight,
  };
}

/** Update visual parameters of an existing light rig cleanly without recreating any geometries */
export function updateSceneLightRig(
  rig: SceneLightRig,
  opts: {
    bodyColorHex: string;
    lightColorHex: string;
    intensityLux: number;
    enabled: boolean;
    heightY: number;
    envIntensity: number;
  }
): void {
  const intensityLux = Math.max(50, Math.min(1000, opts.intensityLux));
  if (rig.kind === 'light-candle') {
    rig.waxMat.color.set(opts.bodyColorHex || '#fef3c7');
    rig.waxMat.emissive.set(opts.lightColorHex || '#ffb347');
    rig.waxMat.emissiveIntensity = opts.enabled ? 0.08 + (intensityLux / 1000) * 0.2 : 0;
    rig.waxMat.envMapIntensity = opts.envIntensity * 0.7;

    rig.flameGroup.visible = opts.enabled;
    rig.outerFlameMat.color.set(opts.lightColorHex || '#ffb347');
    rig.haloMat.color.set(opts.lightColorHex || '#ffb347');
    const glowScale = 0.026 + (intensityLux / 1000) * 0.024;
    rig.haloSprite.scale.set(glowScale, glowScale, 1);
    rig.baseHaloOpacity = 0.36 + (intensityLux / 1000) * 0.34;
    rig.haloMat.opacity = opts.enabled ? rig.baseHaloOpacity : 0;
    if (opts.enabled) {
      rig.blowoutProgress = 0;
      rig.flameGroup.rotation.set(0, 0, 0);
      rig.smokeGroup.visible = false;
      rig.smokeAgeSec = -1;
    }

    rig.baseIntensity = (intensityLux / 350) * 0.42;
    if (rig.pointLight) {
      rig.pointLight.color.set(opts.lightColorHex || '#ffb347');
      rig.pointLight.intensity = opts.enabled ? rig.baseIntensity : 0;
    }
    return;
  }

  // Cursor flashlight
  const intensityFrac = Math.max(0.12, Math.min(1.0, intensityLux / 900));
  const beamH = Math.max(0.012, opts.heightY - 0.0095);
  const beamR = Math.max(0.014, beamH * 0.54);

  rig.bodyMat.color.set(opts.bodyColorHex || '#334155');
  rig.bodyMat.envMapIntensity = opts.envIntensity;

  rig.lensMat.color.set(opts.lightColorHex || '#e0f2fe');
  rig.lensMat.emissive.set(opts.lightColorHex || '#e0f2fe');
  rig.lensMat.emissiveIntensity = opts.enabled ? 1.0 + intensityFrac * 1.4 : 0.06;

  rig.coneMesh.visible = opts.enabled;
  rig.coneMesh.scale.set(beamR, beamH, beamR);
  rig.coneMesh.position.set(0, -beamH * 0.5, 0);
  rig.coneMat.color.set(opts.lightColorHex || '#e0f2fe');
  rig.coneMat.opacity = opts.enabled ? 0.14 + intensityFrac * 0.16 : 0;

  rig.spotMesh.visible = opts.enabled;
  rig.spotMesh.scale.set(beamR * 1.25, 1, beamR * 1.25);
  rig.spotMesh.position.set(0, -beamH + 0.0008, 0);
  rig.spotMat.color.set(opts.lightColorHex || '#e0f2fe');
  rig.spotMat.opacity = opts.enabled ? 0.22 + intensityFrac * 0.28 : 0;

  rig.haloSprite.visible = opts.enabled;
  rig.haloMat.color.set(opts.lightColorHex || '#e0f2fe');
  rig.haloMat.opacity = opts.enabled ? 0.35 + intensityFrac * 0.35 : 0;

  if (rig.pointLight) {
    rig.pointLight.color.set(opts.lightColorHex || '#e0f2fe');
    rig.pointLight.intensity = opts.enabled ? intensityFrac * 0.72 : 0;
  }
}

/** Dispose all instance geometries & materials owned by a SceneLightRig (keeps shared canvas textures alive!) */
export function disposeSceneLightRig(rig: SceneLightRig): void {
  const sharedTextures = new Set<THREE.Texture | null>([sharedHaloTex, sharedConeAlphaTex]);
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();

  rig.group.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Sprite) {
      if (child instanceof THREE.Mesh && child.geometry && !disposedGeos.has(child.geometry)) {
        child.geometry.dispose();
        disposedGeos.add(child.geometry);
      }
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (!m || disposedMats.has(m)) continue;
        // Never dispose the process-wide shared glow/cone textures!
        const anyMat = m as THREE.MeshBasicMaterial & { alphaMap?: THREE.Texture | null };
        if (anyMat.map && sharedTextures.has(anyMat.map)) anyMat.map = null;
        if (anyMat.alphaMap && sharedTextures.has(anyMat.alphaMap)) anyMat.alphaMap = null;
        m.dispose();
        disposedMats.add(m);
      }
    }
  });
}
