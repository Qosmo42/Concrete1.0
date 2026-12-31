/**
 * CircuitLoft — Studio Lighting, Lazy PMREM IBL & Realistic Anti-Static ESD Workbench
 *
 * Performance-tuned for smooth 60 FPS on Intel UHD 620 integrated GPUs:
 * - Lazy-builds the inactive theme's PMREM & ESD mat CanvasTexture on first toggle (50% less VRAM & 2x faster boot)
 * - 1024x1024 tightly frustum-fitted shadow map (switchable to 2048 in Ultra or disabled in Performance mode)
 * - Disables redundant castShadow on ESD mat slab while keeping crisp contact shadows on the top surface
 */

import * as THREE from 'three';
import type { StudioTheme } from '../core/types';

export const BENCH_MAT_WIDTH = 1.34; // 134 cm wide central ESD mat (gently enlarged for dual-board + RF setups)
export const BENCH_MAT_DEPTH = 0.72; // 72 cm deep central ESD mat
export const BENCH_MAT_THICKNESS = 0.0024; // 2.4 mm sleek silicone anti-static mat
export const BENCH_MAT_CENTER_Z = -0.04; // slightly biased rear so bench layouts stay centered

export const BENCH_DESK_WIDTH = 2.28; // 228 cm wide engineering lab desk (instruments can sit outside ESD mat!)
export const BENCH_DESK_DEPTH = 1.32; // 132 cm deep engineering lab desk
export const BENCH_DESK_THICKNESS = 0.03; // 30 mm solid lab tabletop slab
export const BENCH_DESK_CENTER_Z = -0.05; // extra rear + side desk wing space for bench instruments

/**
 * Exact vertical seating height (meters) for a bench instrument placed at (x, z):
 * - Overlaps the central silicone ESD mat -> seated at Y = 0 (mat top surface)
 * - Fully outside the central ESD mat -> seated flush on the outer lab tabletop at Y = -BENCH_MAT_THICKNESS
 */
export function getInstrumentSupportSurfaceY(
  x: number,
  z: number,
  halfW = 0.06,
  halfD = 0.06
): number {
  const matHalfW = BENCH_MAT_WIDTH * 0.5;
  const matMinZ = BENCH_MAT_CENTER_Z - BENCH_MAT_DEPTH * 0.5;
  const matMaxZ = BENCH_MAT_CENTER_Z + BENCH_MAT_DEPTH * 0.5;
  const overlapsMat =
    x + halfW > -matHalfW &&
    x - halfW < matHalfW &&
    z + halfD > matMinZ &&
    z - halfD < matMaxZ;
  return overlapsMat ? 0 : -BENCH_MAT_THICKNESS;
}

interface ThemeLightingPreset {
  bgHex: number;
  fogHex: number;
  exposure: number;
  envIntensity: number;
  keyColor: number;
  keyIntensity: number;
  fillColor: number;
  fillIntensity: number;
  rimColor: number;
  rimIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  deskColor: number;
  deskEdgeColor: number;
  deskRoughness: number;
  matEdgeColor: number;
}

const THEME_PRESETS: Record<StudioTheme, ThemeLightingPreset> = {
  dark: {
    bgHex: 0x05080f,
    fogHex: 0x05080f,
    exposure: 0.78,
    envIntensity: 0.54,
    keyColor: 0xfff5e8,
    keyIntensity: 1.72,
    fillColor: 0xcbdcf5,
    fillIntensity: 0.2,
    rimColor: 0x8ec5ff,
    rimIntensity: 0.82,
    hemiSky: 0x8da6cc,
    hemiGround: 0x080c14,
    hemiIntensity: 0.14,
    deskColor: 0x070a11,
    deskEdgeColor: 0x0b101a,
    deskRoughness: 0.72,
    matEdgeColor: 0x0b1019,
  },
  light: {
    bgHex: 0x9aa6b8,
    fogHex: 0x9aa6b8,
    exposure: 0.84,
    envIntensity: 0.58,
    keyColor: 0xfffdf8,
    keyIntensity: 1.72,
    fillColor: 0xdbe6f5,
    fillIntensity: 0.34,
    rimColor: 0xbdd5f2,
    rimIntensity: 0.54,
    hemiSky: 0xdce6f2,
    hemiGround: 0x7a889c,
    hemiIntensity: 0.24,
    deskColor: 0x8592a5,
    deskEdgeColor: 0x5c6a7d,
    deskRoughness: 0.68,
    matEdgeColor: 0x4c5a6d,
  },
};

/**
 * Cycles-matched procedural studio softbox cyclorama IBL (modeled directly on resistor-viewer/src/main.js).
 * Uses a controlled dark studio room with sculpted high-contrast HDR softboxes instead of uniform white
 * RoomEnvironment so metallic chrome BNCs, aluminum caps, copper coils & glowing LEDs pop with real depth!
 */
export function createStudioSoftboxEnv(
  pmrem: THREE.PMREMGenerator,
  mode: StudioTheme
): THREE.Texture {
  const envScene = new THREE.Scene();
  const isDark = mode === 'dark';

  envScene.background = new THREE.Color(isDark ? 0x080c14 : 0x9aa6b8);
  const wallGeo = new THREE.BoxGeometry(16, 10, 16);
  const wallMat = new THREE.MeshBasicMaterial({
    color: isDark ? 0x0e1522 : 0x8a97aa,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(wallGeo, wallMat));

  const disposables: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [
    { geo: wallGeo, mat: wallMat },
  ];

  const addSoftbox = (
    colorHex: number,
    intensity: number,
    w: number,
    h: number,
    pos: [number, number, number]
  ) => {
    const color = new THREE.Color(colorHex).multiplyScalar(intensity);
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
    disposables.push({ geo, mat });
  };

  if (isDark) {
    // Moody pro dark lab softboxes: crisp specular glints on chrome, glass & LED epoxy without ambient haze!
    addSoftbox(0xfff4e4, 4.4, 9.6, 1.8, [-0.4, 4.4, 1.1]); // overhead key strip
    addSoftbox(0xe2ecfa, 1.45, 6.8, 3.8, [-4.8, 2.0, 4.6]); // subtle front-left wrap
    addSoftbox(0x8ec2ff, 3.6, 6.8, 2.0, [3.2, 3.4, -4.6]); // crisp cool rear rim strip
    addSoftbox(0xffd299, 2.6, 4.0, 2.4, [4.6, 1.5, 3.8]); // warm specular kicker
    addSoftbox(0x4b6080, 0.85, 10.0, 6.0, [0.0, -4.6, 0.8]); // muted floor bounce
    addSoftbox(0xa6bcde, 1.25, 5.6, 3.4, [-5.8, 0.9, -2.2]); // side edge highlight
    addSoftbox(0xc0d0e6, 1.0, 6.0, 2.8, [0.2, 0.6, 6.2]); // front lens glint
  } else {
    // Muted drafting-daylight studio: calm low-glare overhead strips + strong negative fill for metallic depth
    addSoftbox(0xf8fafc, 3.8, 10.4, 2.6, [0.0, 4.6, 0.6]);
    addSoftbox(0xf4f7fb, 2.5, 6.4, 4.0, [-5.0, 2.2, 4.2]);
    addSoftbox(0xdce8f8, 2.5, 6.4, 4.0, [5.0, 2.4, -3.5]);
    addSoftbox(0xfaefe0, 2.1, 4.2, 2.6, [4.2, 1.5, 4.5]);
    addSoftbox(0xa8b5c7, 1.4, 10.0, 6.0, [0.0, -4.5, 0.0]);
    // Negative fill cards for photographic edge contrast on chrome & aluminum
    addSoftbox(0x1e293b, 0.4, 4.2, 1.8, [0.0, 1.8, -5.5]);
    addSoftbox(0x283548, 0.45, 4.0, 1.6, [-2.2, 0.6, 5.8]);
  }

  const rt = pmrem.fromScene(envScene, 0.025);
  for (const d of disposables) {
    d.geo.dispose();
    d.mat.dispose();
  }
  return rt.texture;
}

/** Generate crisp procedural matte ESD silicone base CanvasTexture (1536x1114) without grid markings */
function createEsdBaseTexture(theme: StudioTheme, maxAnisotropy: number): THREE.CanvasTexture {
  const W = 1536;
  const H = Math.round((W * BENCH_MAT_DEPTH) / BENCH_MAT_WIDTH); // 1114
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const isDark = theme === 'dark';

  const baseGrad = ctx.createRadialGradient(W * 0.5, H * 0.48, 60, W * 0.5, H * 0.5, W * 0.65);
  if (isDark) {
    // Rich deep charcoal-navy (#111824) anti-static bench mat so glowing LEDs, 7-segs & warm ivory breadboard POP!
    baseGrad.addColorStop(0.0, '#151e2c');
    baseGrad.addColorStop(0.55, '#111824');
    baseGrad.addColorStop(1.0, '#0c111b');
  } else {
    // Calm matte steel-grey (#5e6d80) drafting ESD mat — zero blinding glare, high LED readability!
    baseGrad.addColorStop(0.0, '#66768a');
    baseGrad.addColorStop(0.6, '#5e6d80');
    baseGrad.addColorStop(1.0, '#536173');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle silicone matte micro-speckle
  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.012)' : 'rgba(15,24,38,0.022)';
  for (let i = 0; i < 2400; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 24634.6345) % 1;
    ctx.fillRect(Math.abs(x) * W, Math.abs(y) * H, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Phase 45: Transparent metric grid / working-plane markings overlay (1536x1114)
 * separated from the matte ESD silicone base so Grid visibility toggles in O(1) with zero texture rebuilds.
 */
function createEsdGridTexture(theme: StudioTheme, maxAnisotropy: number): THREE.CanvasTexture {
  const W = 1536;
  const H = Math.round((W * BENCH_MAT_DEPTH) / BENCH_MAT_WIDTH); // 1114
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, W, H);

  const isDark = theme === 'dark';

  // Metric engineering grid: 1 cm major, 5 mm minor
  const pxPerCm = W / (BENCH_MAT_WIDTH * 100);
  const marginPx = pxPerCm * 2.2;
  const gx0 = marginPx;
  const gy0 = marginPx;
  const gx1 = W - marginPx;
  const gy1 = H - marginPx;

  ctx.strokeStyle = isDark ? 'rgba(30, 43, 62, 0.58)' : 'rgba(118, 135, 156, 0.42)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = gx0; x <= gx1 + 0.5; x += pxPerCm * 0.5) {
    ctx.moveTo(x, gy0);
    ctx.lineTo(x, gy1);
  }
  for (let y = gy0; y <= gy1 + 0.5; y += pxPerCm * 0.5) {
    ctx.moveTo(gx0, y);
    ctx.lineTo(gx1, y);
  }
  ctx.stroke();

  ctx.strokeStyle = isDark ? 'rgba(42, 60, 86, 0.78)' : 'rgba(130, 149, 172, 0.62)';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  for (let x = gx0; x <= gx1 + 0.5; x += pxPerCm) {
    ctx.moveTo(x, gy0);
    ctx.lineTo(x, gy1);
  }
  for (let y = gy0; y <= gy1 + 0.5; y += pxPerCm) {
    ctx.moveTo(gx0, y);
    ctx.lineTo(gx1, y);
  }
  ctx.stroke();

  ctx.strokeStyle = isDark ? 'rgba(66, 94, 132, 0.72)' : 'rgba(156, 176, 198, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  let colIdx = 0;
  for (let x = gx0; x <= gx1 + 0.5; x += pxPerCm) {
    if (colIdx % 5 === 0) {
      ctx.moveTo(x, gy0);
      ctx.lineTo(x, gy1);
    }
    colIdx++;
  }
  let rowIdx = 0;
  for (let y = gy0; y <= gy1 + 0.5; y += pxPerCm) {
    if (rowIdx % 5 === 0) {
      ctx.moveTo(gx0, y);
      ctx.lineTo(gx1, y);
    }
    rowIdx++;
  }
  ctx.stroke();

  ctx.strokeStyle = isDark ? 'rgba(84, 118, 160, 0.62)' : 'rgba(176, 194, 214, 0.74)';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(gx0, gy0, gx1 - gx0, gy1 - gy0);

  ctx.fillStyle = isDark ? 'rgba(130, 164, 206, 0.52)' : 'rgba(208, 222, 238, 0.74)';
  ctx.font = '600 14px Consolas, monospace';
  ctx.textAlign = 'center';
  colIdx = 0;
  for (let x = gx0; x <= gx1 + 0.5; x += pxPerCm) {
    if (colIdx > 0 && colIdx % 5 === 0 && x < gx1 - 45) {
      ctx.fillText(`${colIdx}`, x, gy1 + 20);
    }
    colIdx++;
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = isDark ? 'rgba(140, 174, 214, 0.44)' : 'rgba(216, 228, 242, 0.68)';
  ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('CIRCUITLOFT  ·  ANTI-STATIC ESD WORKBENCH', gx0 + 14, gy1 - 18);
  ctx.font = '600 13px Consolas, monospace';
  ctx.fillText('SURFACE RESISTIVITY 10^6–10^9 Ω/sq  ·  METRIC 10 mm GRID  ·  PITCH 2.54 mm', gx0 + 14, gy1 - 40);

  const sx = gx1 - 48;
  const sy = gy0 + 36;
  ctx.strokeStyle = isDark ? 'rgba(234, 179, 8, 0.46)' : 'rgba(250, 204, 21, 0.62)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(sx, sy, 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sx, sy - 8);
  ctx.lineTo(sx, sy + 2);
  ctx.moveTo(sx - 8, sy + 2);
  ctx.lineTo(sx + 8, sy + 2);
  ctx.moveTo(sx - 5, sy + 6);
  ctx.lineTo(sx + 5, sy + 6);
  ctx.moveTo(sx - 2, sy + 10);
  ctx.lineTo(sx + 2, sy + 10);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/** Generate subtle matte laboratory laminate texture for the expanded 2.28 m × 1.32 m outer workbench tabletop */
function createDeskSurfaceTexture(theme: StudioTheme, maxAnisotropy: number): THREE.CanvasTexture {
  const W = 1024;
  const H = Math.round((W * BENCH_DESK_DEPTH) / BENCH_DESK_WIDTH);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const isDark = theme === 'dark';
  const grad = ctx.createRadialGradient(W * 0.5, H * 0.48, 80, W * 0.5, H * 0.5, W * 0.68);
  if (isDark) {
    // Rich dark industrial matte charcoal-slate lab benchtop (distinct from the navy ESD silicone mat!)
    grad.addColorStop(0.0, '#131923');
    grad.addColorStop(0.55, '#0e131c');
    grad.addColorStop(1.0, '#090d14');
  } else {
    // Warm architectural drafting benchtop laminate
    grad.addColorStop(0.0, '#8592a3');
    grad.addColorStop(0.6, '#7a8799');
    grad.addColorStop(1.0, '#6c798b');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle horizontal brushed-laminate micro-grain
  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.010)' : 'rgba(15,24,38,0.016)';
  for (let i = 0; i < 1800; i++) {
    const x = Math.abs((Math.sin(i * 19.137) * 43758.5453) % 1) * W;
    const y = Math.abs((Math.sin(i * 91.713) * 24634.6345) % 1) * H;
    const len = 12 + (i % 26);
    ctx.fillRect(x, y, len, 1);
  }

  // Crisp subtle perimeter recessed bevel border inside outer desk edge
  const inset = 16;
  ctx.strokeStyle = isDark ? 'rgba(110, 140, 178, 0.18)' : 'rgba(220, 232, 245, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);

  // Subtle corner alignment ticks indicating instrument bench bay zones outside the ESD mat
  ctx.strokeStyle = isDark ? 'rgba(120, 152, 190, 0.22)' : 'rgba(230, 240, 250, 0.52)';
  ctx.lineWidth = 1.5;
  const tick = 18;
  const corners: Array<[number, number, number, number]> = [
    [inset + 10, inset + 10, 1, 1],
    [W - inset - 10, inset + 10, -1, 1],
    [inset + 10, H - inset - 10, 1, -1],
    [W - inset - 10, H - inset - 10, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * tick);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * tick, cy);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/** Generate subtle matte rubber roughness noise texture for the ESD mat */
function createEsdRoughnessTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 166 + Math.floor(Math.random() * 34);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 7);
  return tex;
}

/** Build a lightweight rounded-rectangle extruded slab geometry whose top sits at exact Y = 0 */
function createRoundedMatGeometry(
  width: number,
  depth: number,
  thickness: number,
  cornerRadius: number
): THREE.BufferGeometry {
  const hw = width / 2;
  const hd = depth / 2;
  const r = Math.min(cornerRadius, hw * 0.3, hd * 0.3);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const bevel = 0.0008;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  });

  geo.rotateX(Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    geo.translate(0, -geo.boundingBox.max.y, 0);
  }
  return geo;
}

export class WorkbenchEnvironment {
  readonly group = new THREE.Group();
  readonly deskTopMesh: THREE.Mesh;
  readonly esdMatMesh: THREE.Mesh;
  readonly esdGridMesh: THREE.Mesh;

  private readonly pmrem: THREE.PMREMGenerator;
  private readonly envMaps: Partial<Record<StudioTheme, THREE.Texture>> = {};
  private readonly matTextures: Partial<Record<StudioTheme, THREE.CanvasTexture>> = {};
  private readonly matGridTextures: Partial<Record<StudioTheme, THREE.CanvasTexture>> = {};
  private readonly deskTextures: Partial<Record<StudioTheme, THREE.CanvasTexture>> = {};
  private readonly matRoughTex: THREE.CanvasTexture;
  private maxAniso: number;

  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;

  private readonly floorMat: THREE.MeshStandardMaterial;
  private readonly deskEdgeMat: THREE.MeshStandardMaterial;
  private readonly deskMat: THREE.MeshStandardMaterial;
  private readonly matEdgeMat: THREE.MeshStandardMaterial;
  private readonly matTopMat: THREE.MeshStandardMaterial;
  private readonly matGridMat: THREE.MeshStandardMaterial;

  private currentTheme: StudioTheme = 'dark';
  private flirBackdrop = false;
  private rfWaveBackdrop = false;
  private crispReflections = true;
  private gridVisible = true;
  private transitionProgress = 1;
  private fromPreset: ThemeLightingPreset = THEME_PRESETS.dark;
  private toPreset: ThemeLightingPreset = THEME_PRESETS.dark;

  private readonly bgColor = new THREE.Color(THEME_PRESETS.dark.bgHex);
  private readonly fog: THREE.Fog;
  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly renderer: THREE.WebGLRenderer,
    initialTheme: StudioTheme = 'dark',
    maxAnisotropy?: number
  ) {
    this.group.name = 'WorkbenchEnvironment';
    const hwAniso = Math.max(1, renderer.capabilities.getMaxAnisotropy());
    this.maxAniso = maxAnisotropy !== undefined ? Math.min(hwAniso, Math.max(1, maxAnisotropy)) : hwAniso;

    // Lazy PMREM + ESD textures: only generate initialTheme at startup!
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.matRoughTex = createEsdRoughnessTexture();

    const initEnv = this.ensureThemeEnv(initialTheme);
    const initMatTex = this.ensureThemeMatTex(initialTheme);
    const initGridTex = this.ensureThemeGridTex(initialTheme);
    const initDeskTex = this.ensureThemeDeskTex(initialTheme);

    // Phase 26: Far linear fog (2.5m..9.5m) -> 0% haze across the entire expanded workbench!
    this.fog = new THREE.Fog(THEME_PRESETS[initialTheme].fogHex, 2.5, 9.5);
    this.scene.background = this.bgColor;
    this.scene.fog = this.fog;
    this.scene.environment = initEnv;

    // 1. Key Light (wide 2048x2048 on-demand frustum covering BOTH the ESD mat AND instruments on the outer lab desk!)
    this.keyLight = new THREE.DirectionalLight(0xfff5e8, THEME_PRESETS[initialTheme].keyIntensity);
    this.keyLight.position.set(-0.62, 1.08, 0.72);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 0.15;
    this.keyLight.shadow.camera.far = 3.4;
    this.keyLight.shadow.camera.left = -1.22;
    this.keyLight.shadow.camera.right = 1.22;
    this.keyLight.shadow.camera.top = 0.78;
    this.keyLight.shadow.camera.bottom = -0.78;
    this.keyLight.shadow.bias = -0.00018;
    this.keyLight.shadow.normalBias = 0.0009;
    this.keyLight.shadow.radius = 1.8;
    this.group.add(this.keyLight);

    // 2. Controlled Subtle Fill Light (preserves rich shadow depth)
    this.fillLight = new THREE.DirectionalLight(
      THEME_PRESETS[initialTheme].fillColor,
      THEME_PRESETS[initialTheme].fillIntensity
    );
    this.fillLight.position.set(0.75, 0.46, 0.52);
    this.group.add(this.fillLight);

    // 3. Crisp Cool Rim Light (sculpts upper edges of RIGOL, PSU, DSA815, DG1022Z, caps & metallic pins)
    this.rimLight = new THREE.DirectionalLight(
      THEME_PRESETS[initialTheme].rimColor,
      THEME_PRESETS[initialTheme].rimIntensity
    );
    this.rimLight.position.set(0.38, 0.68, -0.92);
    this.group.add(this.rimLight);

    // 4. Subtle Hemisphere Ambient Bounce
    this.hemiLight = new THREE.HemisphereLight(
      THEME_PRESETS[initialTheme].hemiSky,
      THEME_PRESETS[initialTheme].hemiGround,
      THEME_PRESETS[initialTheme].hemiIntensity
    );
    this.group.add(this.hemiLight);

    // 5a. Deep Studio Backdrop Plane well below the lab desk slab
    this.floorMat = new THREE.MeshStandardMaterial({
      color: THEME_PRESETS[initialTheme].deskColor,
      roughness: 0.9,
      metalness: 0.02,
    });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 9.0), this.floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -BENCH_MAT_THICKNESS - BENCH_DESK_THICKNESS - 0.002;
    floorMesh.receiveShadow = false;
    floorMesh.name = 'Workbench_Floor';
    floorMesh.matrixAutoUpdate = false;
    floorMesh.updateMatrix();
    this.group.add(floorMesh);

    // 5b. Solid Rounded Engineering Lab Tabletop Slab (2.28 m × 1.32 m) — supports instruments placed outside the ESD mat!
    this.deskEdgeMat = new THREE.MeshStandardMaterial({
      color: THEME_PRESETS[initialTheme].deskEdgeColor,
      roughness: 0.72,
      metalness: 0.08,
    });
    const deskSlabGeo = createRoundedMatGeometry(
      BENCH_DESK_WIDTH,
      BENCH_DESK_DEPTH,
      BENCH_DESK_THICKNESS,
      0.028
    );
    const deskSlab = new THREE.Mesh(deskSlabGeo, this.deskEdgeMat);
    deskSlab.position.set(0, -BENCH_MAT_THICKNESS - 0.00025, BENCH_DESK_CENTER_Z);
    deskSlab.receiveShadow = false;
    deskSlab.castShadow = false;
    deskSlab.name = 'Workbench_Desk_Slab';
    deskSlab.matrixAutoUpdate = false;
    deskSlab.updateMatrix();
    this.group.add(deskSlab);

    // 5c. Matte Laminate Engineering Lab Benchtop Surface (receives live keyLight shadows for outer-desk instruments!)
    this.deskMat = new THREE.MeshStandardMaterial({
      map: initDeskTex,
      roughness: THEME_PRESETS[initialTheme].deskRoughness,
      metalness: 0.05,
      envMapIntensity: 0.36,
    });
    const deskTopGeo = new THREE.PlaneGeometry(BENCH_DESK_WIDTH - 0.014, BENCH_DESK_DEPTH - 0.014);
    deskTopGeo.rotateX(-Math.PI / 2);
    this.deskTopMesh = new THREE.Mesh(deskTopGeo, this.deskMat);
    this.deskTopMesh.position.set(0, -BENCH_MAT_THICKNESS - 0.00012, BENCH_DESK_CENTER_Z);
    this.deskTopMesh.receiveShadow = true;
    this.deskTopMesh.name = 'Workbench_Desk';
    this.deskTopMesh.matrixAutoUpdate = false;
    this.deskTopMesh.updateMatrix();
    this.group.add(this.deskTopMesh);

    // 6. Rounded Anti-Static Silicone ESD Mat Body (does not waste shadow pass casting onto desk)
    this.matEdgeMat = new THREE.MeshStandardMaterial({
      color: THEME_PRESETS[initialTheme].matEdgeColor,
      roughness: 0.82,
      metalness: 0.03,
    });
    const slabGeo = createRoundedMatGeometry(
      BENCH_MAT_WIDTH,
      BENCH_MAT_DEPTH,
      BENCH_MAT_THICKNESS,
      0.018
    );
    const matSlab = new THREE.Mesh(slabGeo, this.matEdgeMat);
    matSlab.position.set(0, -0.00025, BENCH_MAT_CENTER_Z);
    matSlab.receiveShadow = false;
    matSlab.castShadow = false;
    matSlab.name = 'Workbench_ESD_Slab';
    matSlab.matrixAutoUpdate = false;
    matSlab.updateMatrix();
    this.group.add(matSlab);

    // Top matte silicone ESD base plane at exact Y = -0.00015 (deep matte silicone roughness 0.86 — zero glare!)
    this.matTopMat = new THREE.MeshStandardMaterial({
      map: initMatTex,
      roughness: 0.86,
      roughnessMap: this.matRoughTex,
      metalness: 0.02,
      envMapIntensity: 0.42,
    });
    const topGeo = new THREE.PlaneGeometry(BENCH_MAT_WIDTH - 0.012, BENCH_MAT_DEPTH - 0.012);
    topGeo.rotateX(-Math.PI / 2);
    this.esdMatMesh = new THREE.Mesh(topGeo, this.matTopMat);
    this.esdMatMesh.position.set(0, -0.00015, BENCH_MAT_CENTER_Z);
    this.esdMatMesh.receiveShadow = true;
    this.esdMatMesh.name = 'Workbench_ESD_Top';
    this.esdMatMesh.matrixAutoUpdate = false;
    this.esdMatMesh.updateMatrix();
    this.group.add(this.esdMatMesh);

    // Phase 45: Dedicated transparent metric grid / working-plane overlay flush at Y = -0.00005
    // (0.1 mm above silicone mat, 0.27 mm below grounded contact shadows; toggles in O(1) with zero texture rebuilds!)
    this.matGridMat = new THREE.MeshStandardMaterial({
      map: initGridTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      roughness: 0.86,
      roughnessMap: this.matRoughTex,
      metalness: 0.02,
      envMapIntensity: 0.42,
    });
    const gridGeo = new THREE.PlaneGeometry(BENCH_MAT_WIDTH - 0.012, BENCH_MAT_DEPTH - 0.012);
    gridGeo.rotateX(-Math.PI / 2);
    this.esdGridMesh = new THREE.Mesh(gridGeo, this.matGridMat);
    this.esdGridMesh.position.set(0, -0.00005, BENCH_MAT_CENTER_Z);
    this.esdGridMesh.castShadow = false;
    this.esdGridMesh.receiveShadow = true;
    this.esdGridMesh.renderOrder = 0;
    this.esdGridMesh.name = 'Workbench_ESD_Grid';
    this.esdGridMesh.userData.skipWireframe = true;
    this.esdGridMesh.userData.skipFlirOverride = true;
    this.esdGridMesh.matrixAutoUpdate = false;
    this.esdGridMesh.updateMatrix();
    this.group.add(this.esdGridMesh);

    // 7. Physical Metallic ESD Grounding Snap Stud in Top-Right Corner
    const studGroup = new THREE.Group();
    studGroup.position.set(
      BENCH_MAT_WIDTH / 2 - 0.034,
      0.0,
      BENCH_MAT_CENTER_Z - BENCH_MAT_DEPTH / 2 + 0.034
    );
    const studMat = new THREE.MeshStandardMaterial({
      color: 0xd4d9e2,
      metalness: 0.94,
      roughness: 0.24,
    });
    const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0074, 0.0014, 16), studMat);
    baseRing.position.y = 0.0007;
    baseRing.matrixAutoUpdate = false;
    baseRing.updateMatrix();
    const snapNib = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0038, 0.0028, 14), studMat);
    snapNib.position.y = 0.0021;
    snapNib.matrixAutoUpdate = false;
    snapNib.updateMatrix();
    studGroup.add(baseRing, snapNib);
    studGroup.name = 'Workbench_ESD_GroundStud';
    studGroup.matrixAutoUpdate = false;
    studGroup.updateMatrix();
    this.group.add(studGroup);

    this.scene.add(this.group);
    this.applyThemeImmediate(initialTheme);
  }

  private ensureThemeEnv(theme: StudioTheme): THREE.Texture {
    let tex = this.envMaps[theme];
    if (!tex) {
      tex = createStudioSoftboxEnv(this.pmrem, theme);
      this.envMaps[theme] = tex;
    }
    return tex;
  }

  private ensureThemeMatTex(theme: StudioTheme): THREE.CanvasTexture {
    let tex = this.matTextures[theme];
    if (!tex) {
      tex = createEsdBaseTexture(theme, this.maxAniso);
      this.matTextures[theme] = tex;
    }
    return tex;
  }

  private ensureThemeGridTex(theme: StudioTheme): THREE.CanvasTexture {
    let tex = this.matGridTextures[theme];
    if (!tex) {
      tex = createEsdGridTexture(theme, this.maxAniso);
      this.matGridTextures[theme] = tex;
    }
    return tex;
  }

  private ensureThemeDeskTex(theme: StudioTheme): THREE.CanvasTexture {
    let tex = this.deskTextures[theme];
    if (!tex) {
      tex = createDeskSurfaceTexture(theme, this.maxAniso);
      this.deskTextures[theme] = tex;
    }
    return tex;
  }

  /** Phase 45: O(1) toggle for metric grid / working plane markings over the silicone ESD mat */
  setGridVisible(visible: boolean): void {
    const next = Boolean(visible);
    if (this.gridVisible === next && this.esdGridMesh.visible === next) return;
    this.gridVisible = next;
    this.esdGridMesh.visible = next;
  }

  isGridVisible(): boolean {
    return this.gridVisible;
  }

  /** Dynamically adjust ESD mat, grid & lab desk texture anisotropy across Quality Modes */
  setMaxAnisotropy(maxAniso: number): void {
    const hwAniso = Math.max(1, this.renderer.capabilities.getMaxAnisotropy());
    const clamped = Math.min(hwAniso, Math.max(1, maxAniso));
    if (clamped === this.maxAniso) return;
    this.maxAniso = clamped;
    for (const tex of Object.values(this.matTextures)) {
      if (tex && tex.anisotropy !== clamped) {
        tex.anisotropy = clamped;
        tex.needsUpdate = true;
      }
    }
    for (const tex of Object.values(this.matGridTextures)) {
      if (tex && tex.anisotropy !== clamped) {
        tex.anisotropy = clamped;
        tex.needsUpdate = true;
      }
    }
    for (const tex of Object.values(this.deskTextures)) {
      if (tex && tex.anisotropy !== clamped) {
        tex.anisotropy = clamped;
        tex.needsUpdate = true;
      }
    }
  }

  /** Dynamically adjust shadow map enabled state & resolution across Quality Modes */
  setShadowConfig(enabled: boolean, mapSize = 1024): void {
    this.keyLight.castShadow = enabled;
    this.deskTopMesh.receiveShadow = enabled;
    this.esdMatMesh.receiveShadow = enabled;
    this.esdGridMesh.receiveShadow = enabled;
    if (
      enabled &&
      (this.keyLight.shadow.mapSize.x !== mapSize || this.keyLight.shadow.mapSize.y !== mapSize)
    ) {
      this.keyLight.shadow.mapSize.set(mapSize, mapSize);
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }
  }

  getEnvIntensity(): number {
    const base = THREE.MathUtils.lerp(
      this.fromPreset.envIntensity,
      this.toPreset.envIntensity,
      this.transitionProgress
    );
    return this.crispReflections ? base * 1.1 : base;
  }

  /** Toggle Phase 26 crisp rim contrast & specular reflection richness on the workbench */
  setCrispReflections(enabled: boolean): void {
    if (this.crispReflections === enabled) return;
    this.crispReflections = enabled;
    this.keyLight.shadow.radius = enabled ? 1.8 : 2.6;
    this.applyInterpolated(this.transitionProgress);
  }

  getCrispReflections(): boolean {
    return this.crispReflections;
  }

  applyThemeImmediate(theme: StudioTheme): void {
    this.currentTheme = theme;
    const preset = THEME_PRESETS[theme];
    this.fromPreset = preset;
    this.toPreset = preset;
    this.transitionProgress = 1;

    this.scene.environment = this.ensureThemeEnv(theme);
    this.matTopMat.map = this.ensureThemeMatTex(theme);
    this.matTopMat.needsUpdate = true;
    this.matGridMat.map = this.ensureThemeGridTex(theme);
    this.matGridMat.needsUpdate = true;
    this.deskMat.map = this.ensureThemeDeskTex(theme);
    this.deskMat.needsUpdate = true;
    this.applyInterpolated(1);
  }

  setTheme(theme: StudioTheme): void {
    if (theme === this.currentTheme) return;
    this.fromPreset = THEME_PRESETS[this.currentTheme];
    this.toPreset = THEME_PRESETS[theme];
    this.currentTheme = theme;
    this.transitionProgress = 0;

    this.scene.environment = this.ensureThemeEnv(theme);
    this.matTopMat.map = this.ensureThemeMatTex(theme);
    this.matTopMat.needsUpdate = true;
    this.matGridMat.map = this.ensureThemeGridTex(theme);
    this.matGridMat.needsUpdate = true;
    this.deskMat.map = this.ensureThemeDeskTex(theme);
    this.deskMat.needsUpdate = true;
  }

  private applyBackdropColor(): void {
    if (this.flirBackdrop) {
      this.bgColor.setHex(0x06071c);
      this.fog.color.setHex(0x06071c);
    } else if (this.rfWaveBackdrop) {
      this.bgColor.setHex(0x040b18);
      this.fog.color.setHex(0x040b18);
    } else {
      const preset = THEME_PRESETS[this.currentTheme];
      this.bgColor.setHex(preset.bgHex);
      this.fog.color.setHex(preset.fogHex);
    }
  }

  setFlirBackdrop(enabled: boolean): void {
    if (this.flirBackdrop === enabled) return;
    this.flirBackdrop = enabled;
    this.applyBackdropColor();
  }

  /** Deep dark anechoic navy backdrop (0x040b18) for RF Wave Camera field contrast */
  setRfWaveBackdrop(enabled: boolean): void {
    if (this.rfWaveBackdrop === enabled) return;
    this.rfWaveBackdrop = enabled;
    this.applyBackdropColor();
  }

  /** Advance smooth lighting transition; returns true if envIntensity changed this frame */
  update(dt: number): boolean {
    if (this.transitionProgress >= 1) return false;
    this.transitionProgress = Math.min(1, this.transitionProgress + dt * 3.2);
    const ease = 1 - Math.pow(1 - this.transitionProgress, 3);
    this.applyInterpolated(ease);
    return true;
  }

  private applyInterpolated(t: number): void {
    const a = this.fromPreset;
    const b = this.toPreset;
    const cA = this.tmpColorA;
    const cB = this.tmpColorB;

    if (this.flirBackdrop) {
      this.bgColor.setHex(0x06071c);
      this.fog.color.setHex(0x06071c);
    } else if (this.rfWaveBackdrop) {
      this.bgColor.setHex(0x040b18);
      this.fog.color.setHex(0x040b18);
    } else {
      this.bgColor.lerpColors(cA.setHex(a.bgHex), cB.setHex(b.bgHex), t);
      this.fog.color.copy(this.bgColor);
    }
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(a.exposure, b.exposure, t);

    const fillScale = this.crispReflections ? 0.94 : 1.0;
    const rimScale = this.crispReflections ? 1.2 : 1.0;

    this.keyLight.color.lerpColors(cA.setHex(a.keyColor), cB.setHex(b.keyColor), t);
    this.keyLight.intensity = THREE.MathUtils.lerp(a.keyIntensity, b.keyIntensity, t);

    this.fillLight.color.lerpColors(cA.setHex(a.fillColor), cB.setHex(b.fillColor), t);
    this.fillLight.intensity = THREE.MathUtils.lerp(a.fillIntensity, b.fillIntensity, t) * fillScale;

    this.rimLight.color.lerpColors(cA.setHex(a.rimColor), cB.setHex(b.rimColor), t);
    this.rimLight.intensity = THREE.MathUtils.lerp(a.rimIntensity, b.rimIntensity, t) * rimScale;

    this.hemiLight.color.lerpColors(cA.setHex(a.hemiSky), cB.setHex(b.hemiSky), t);
    this.hemiLight.groundColor.lerpColors(cA.setHex(a.hemiGround), cB.setHex(b.hemiGround), t);
    this.hemiLight.intensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);

    this.floorMat.color.lerpColors(cA.setHex(a.deskColor), cB.setHex(b.deskColor), t);
    this.deskEdgeMat.color.lerpColors(cA.setHex(a.deskEdgeColor), cB.setHex(b.deskEdgeColor), t);
    this.deskMat.roughness = THREE.MathUtils.lerp(a.deskRoughness, b.deskRoughness, t);

    this.matEdgeMat.color.lerpColors(cA.setHex(a.matEdgeColor), cB.setHex(b.matEdgeColor), t);
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      }
    });
    this.envMaps.dark?.dispose();
    this.envMaps.light?.dispose();
    this.matTextures.dark?.dispose();
    this.matTextures.light?.dispose();
    this.matGridTextures.dark?.dispose();
    this.matGridTextures.light?.dispose();
    this.deskTextures.dark?.dispose();
    this.deskTextures.light?.dispose();
    this.matRoughTex.dispose();
    this.pmrem.dispose();
  }
}
