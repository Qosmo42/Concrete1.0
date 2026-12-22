import * as THREE from 'three';

export interface CityTextures {
  brickFacadeMap: THREE.CanvasTexture;
  glassTowerMap: THREE.CanvasTexture;
  harborWoodMap: THREE.CanvasTexture;
  industrialMetalMap: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  plazaTileMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

export function createCityTextures(maxAnisotropy = 4): CityTextures {
  // 1. Warm sunlit Brick Quarter brownstone facade
  const brickCanvas = document.createElement('canvas');
  brickCanvas.width = 256;
  brickCanvas.height = 256;
  const bCtx = brickCanvas.getContext('2d')!;
  bCtx.fillStyle = '#a8523b';
  bCtx.fillRect(0, 0, 256, 256);

  // Subtle horizontal brick courses
  for (let row = 0; row < 32; row++) {
    const y = row * 8;
    bCtx.fillStyle = row % 2 === 0 ? 'rgba(255,220,195,0.08)' : 'rgba(65,25,18,0.12)';
    bCtx.fillRect(0, y, 256, 6);
    bCtx.fillStyle = 'rgba(235,215,195,0.14)';
    bCtx.fillRect(0, y + 6, 256, 2);
  }
  // Stone horizontal cornice bands
  bCtx.fillStyle = '#e2d5c3';
  bCtx.fillRect(0, 0, 256, 10);
  bCtx.fillRect(0, 124, 256, 8);
  // Crisp brownstone windows with white sashes and sunlit sky reflections
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 16 + col * 60;
      const wy = 24 + row * 124;
      // Stone sill & lintel
      bCtx.fillStyle = '#efe5d8';
      bCtx.fillRect(wx - 4, wy - 6, 40, 6);
      bCtx.fillRect(wx - 4, wy + 72, 40, 7);
      // Window frame
      bCtx.fillStyle = '#2d3748';
      bCtx.fillRect(wx, wy, 32, 72);
      // Sky-tinted glass
      const grad = bCtx.createLinearGradient(wx, wy, wx, wy + 72);
      grad.addColorStop(0, '#7dd3fc');
      grad.addColorStop(0.55, '#3b82f6');
      grad.addColorStop(1, '#1e3a5f');
      bCtx.fillStyle = grad;
      bCtx.fillRect(wx + 3, wy + 3, 26, 66);
      // Warm interior glow in some windows
      if ((row + col) % 3 === 0) {
        bCtx.fillStyle = 'rgba(254,240,138,0.35)';
        bCtx.fillRect(wx + 3, wy + 38, 26, 31);
      }
      // White mullions
      bCtx.fillStyle = '#f8fafc';
      bCtx.fillRect(wx + 15, wy + 3, 2, 66);
      bCtx.fillRect(wx + 3, wy + 35, 26, 2);
    }
  }
  const brickFacadeMap = finalizeTexture(brickCanvas, maxAnisotropy, 1, 1, true);

  // 2. Sunlit Midtown Glass & Limestone Skyscraper Curtain Wall
  const glassCanvas = document.createElement('canvas');
  glassCanvas.width = 256;
  glassCanvas.height = 256;
  const gCtx = glassCanvas.getContext('2d')!;
  gCtx.fillStyle = '#cbd5e1';
  gCtx.fillRect(0, 0, 256, 256);

  for (let row = 0; row < 4; row++) {
    const wy = row * 64;
    // Limestone spandrel band
    gCtx.fillStyle = '#e2e8f0';
    gCtx.fillRect(0, wy, 256, 14);
    gCtx.fillStyle = '#94a3b8';
    gCtx.fillRect(0, wy + 13, 256, 2);

    for (let col = 0; col < 4; col++) {
      const wx = 8 + col * 64;
      const paneGrad = gCtx.createLinearGradient(wx, wy + 16, wx + 50, wy + 60);
      paneGrad.addColorStop(0, '#bae6fd');
      paneGrad.addColorStop(0.5, '#38bdf8');
      paneGrad.addColorStop(1, '#1d4ed8');
      gCtx.fillStyle = paneGrad;
      gCtx.fillRect(wx, wy + 16, 48, 44);
      // Diagonal sunlit specular glint
      gCtx.fillStyle = 'rgba(255,255,255,0.28)';
      gCtx.beginPath();
      gCtx.moveTo(wx + 4, wy + 16);
      gCtx.lineTo(wx + 24, wy + 16);
      gCtx.lineTo(wx + 8, wy + 60);
      gCtx.lineTo(wx, wy + 60);
      gCtx.closePath();
      gCtx.fill();
    }
  }
  const glassTowerMap = finalizeTexture(glassCanvas, maxAnisotropy, 1, 2, true);

  // 3. Harborfront Sun-Bleached Timber Boardwalk Planks
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wCtx = woodCanvas.getContext('2d')!;
  wCtx.fillStyle = '#b98b5b';
  wCtx.fillRect(0, 0, 256, 256);
  const plankShades = ['#c49a6c', '#b68756', '#ca9f72', '#ab7d4f', '#be9262'];
  for (let i = 0; i < 16; i++) {
    const y = i * 16;
    wCtx.fillStyle = plankShades[i % plankShades.length];
    wCtx.fillRect(0, y, 256, 14);
    // Plank seam
    wCtx.fillStyle = '#6f4e30';
    wCtx.fillRect(0, y + 14, 256, 2);
    // Cross joint + nail dots
    const joint = ((i * 73) % 200) + 28;
    wCtx.fillRect(joint, y, 2, 14);
    wCtx.fillStyle = '#4a3520';
    wCtx.fillRect(joint - 5, y + 4, 2, 2);
    wCtx.fillRect(joint - 5, y + 10, 2, 2);
    wCtx.fillRect(joint + 4, y + 4, 2, 2);
    wCtx.fillRect(joint + 4, y + 10, 2, 2);
  }
  const harborWoodMap = finalizeTexture(woodCanvas, maxAnisotropy, 38, 6, true);

  // 4. Industrial Rail Yard Corrugated Steel + Hazard Trim
  const indCanvas = document.createElement('canvas');
  indCanvas.width = 256;
  indCanvas.height = 256;
  const iCtx = indCanvas.getContext('2d')!;
  iCtx.fillStyle = '#64748b';
  iCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 12) {
    iCtx.fillStyle = 'rgba(255,255,255,0.12)';
    iCtx.fillRect(x, 0, 5, 256);
    iCtx.fillStyle = 'rgba(15,23,42,0.18)';
    iCtx.fillRect(x + 6, 0, 4, 256);
  }
  // Horizontal steel girders
  iCtx.fillStyle = '#475569';
  iCtx.fillRect(0, 118, 256, 12);
  // Yellow-black hazard stripe near base
  iCtx.fillStyle = '#f59e0b';
  iCtx.fillRect(0, 224, 256, 32);
  iCtx.fillStyle = '#1e293b';
  for (let s = -32; s < 288; s += 32) {
    iCtx.beginPath();
    iCtx.moveTo(s, 224);
    iCtx.lineTo(s + 16, 224);
    iCtx.lineTo(s, 256);
    iCtx.lineTo(s - 16, 256);
    iCtx.closePath();
    iCtx.fill();
  }
  const industrialMetalMap = finalizeTexture(indCanvas, maxAnisotropy, 1, 1, true);

  // 5. Sunlit Urban Asphalt Road with Dashed Lanes
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = 256;
  roadCanvas.height = 256;
  const rCtx = roadCanvas.getContext('2d')!;
  rCtx.fillStyle = '#3b4252';
  rCtx.fillRect(0, 0, 256, 256);
  // Subtle aggregate grain
  for (let i = 0; i < 700; i++) {
    const gx = (i * 47) % 256;
    const gy = (i * 89) % 256;
    rCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    rCtx.fillRect(gx, gy, 2, 2);
  }
  // Crisp yellow center double-dash & white outer lane lines
  rCtx.fillStyle = '#facc15';
  rCtx.fillRect(123, 18, 4, 88);
  rCtx.fillRect(129, 18, 4, 88);
  rCtx.fillRect(123, 146, 4, 88);
  rCtx.fillRect(129, 146, 4, 88);
  rCtx.fillStyle = 'rgba(248,250,252,0.75)';
  rCtx.fillRect(16, 0, 5, 256);
  rCtx.fillRect(235, 0, 5, 256);
  const asphaltMap = finalizeTexture(roadCanvas, maxAnisotropy, 1, 10, true);

  // 6. Sunlit Warm Sandstone / Plaza Paving Tiles
  const plazaCanvas = document.createElement('canvas');
  plazaCanvas.width = 256;
  plazaCanvas.height = 256;
  const pCtx = plazaCanvas.getContext('2d')!;
  pCtx.fillStyle = '#d6d3cb';
  pCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const shade = (row + col) % 2 === 0 ? '#dfdcd4' : '#d2cec4';
      pCtx.fillStyle = shade;
      pCtx.fillRect(col * 64 + 2, row * 64 + 2, 60, 60);
    }
  }
  pCtx.strokeStyle = 'rgba(100,116,139,0.22)';
  pCtx.lineWidth = 2;
  for (let k = 0; k <= 256; k += 64) {
    pCtx.beginPath();
    pCtx.moveTo(k, 0);
    pCtx.lineTo(k, 256);
    pCtx.stroke();
    pCtx.beginPath();
    pCtx.moveTo(0, k);
    pCtx.lineTo(256, k);
    pCtx.stroke();
  }
  const plazaTileMap = finalizeTexture(plazaCanvas, maxAnisotropy, 16, 16, true);

  // 7. Soft radial contact shadow decal
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sCtx = shadowCanvas.getContext('2d')!;
  const radGrad = sCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  radGrad.addColorStop(0, 'rgba(15, 23, 42, 0.52)');
  radGrad.addColorStop(0.55, 'rgba(15, 23, 42, 0.22)');
  radGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  sCtx.fillStyle = radGrad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(shadowCanvas);
  contactShadowMap.needsUpdate = true;

  return {
    brickFacadeMap,
    glassTowerMap,
    harborWoodMap,
    industrialMetalMap,
    asphaltMap,
    plazaTileMap,
    contactShadowMap,
  };
}
