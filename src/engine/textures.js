import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function valueNoise2D(x, y, perm) {
  const xi = Math.floor(x) & 255;
  const yi = Math.floor(y) & 255;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const aa = perm[(perm[xi] + yi) & 255] / 255;
  const ab = perm[(perm[xi] + ((yi + 1) & 255)) & 255] / 255;
  const ba = perm[(perm[(xi + 1) & 255] + yi) & 255] / 255;
  const bb = perm[(perm[(xi + 1) & 255] + ((yi + 1) & 255)) & 255] / 255;
  const x1 = aa + u * (ba - aa);
  const x2 = ab + u * (bb - ab);
  return x1 + v * (x2 - x1);
}

function makePerm(seed) {
  const rand = mulberry32(seed);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  return p;
}

function fbmTile(u, v, freq, octaves, perm) {
  let sum = 0;
  let amp = 0.5;
  let f = freq;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    // Periodic wrap approximation on tile
    const x = u * f;
    const y = v * f;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const wx = xf * xf * (3 - 2 * xf);
    const wy = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % f) + f) % f;
    const x1 = (x0 + 1) % f;
    const y0 = ((yi % f) + f) % f;
    const y1 = (y0 + 1) % f;
    const h = (ix, iy) => perm[(perm[ix & 255] + (iy & 255)) & 255] / 255;
    const a = h(x0, y0) * (1 - wx) + h(x1, y0) * wx;
    const b = h(x0, y1) * (1 - wx) + h(x1, y1) * wx;
    sum += (a * (1 - wy) + b * wy) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

function configureTexture(canvas, { repeatX = 1, repeatY = 1, isColor = true, aniso = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = aniso;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createRoadTextures() {
  const w = 1024;
  const h = 1024;
  const rand = mulberry32(4201);
  const perm = makePerm(88);
  const perm2 = makePerm(317);

  const albedoC = document.createElement('canvas');
  albedoC.width = w;
  albedoC.height = h;
  const aCtx = albedoC.getContext('2d');

  const roughC = document.createElement('canvas');
  roughC.width = w;
  roughC.height = h;
  const rCtx = roughC.getContext('2d');

  const puddleC = document.createElement('canvas');
  puddleC.width = w;
  puddleC.height = h;
  const pCtx = puddleC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = w;
  bumpC.height = h;
  const bCtx = bumpC.getContext('2d');

  const aImg = aCtx.createImageData(w, h);
  const rImg = rCtx.createImageData(w, h);
  const pImg = pCtx.createImageData(w, h);
  const bImg = bCtx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;

      const grain = fbmTile(u, v, 32, 3, perm);
      const patch = fbmTile(u, v, 8, 4, perm2);
      const micro = rand();

      // Tire wear tracks around u=0.23,0.38 and 0.62,0.77
      const tracks =
        Math.exp(-Math.pow((u - 0.24) / 0.08, 2)) +
        Math.exp(-Math.pow((u - 0.40) / 0.08, 2)) +
        Math.exp(-Math.pow((u - 0.60) / 0.08, 2)) +
        Math.exp(-Math.pow((u - 0.76) / 0.08, 2));

      // Edge dirt/mossy grime near u=0 and u=1
      const edgeDist = Math.min(u, 1 - u);
      const edgeDirt = Math.max(0, 1 - edgeDist / 0.08);

      // Puddles favor wheel ruts and low patches near edges & lanes
      const rawPuddle = fbmTile(u, v, 4, 4, perm2) * 0.65 + fbmTile(u, v, 8, 3, perm) * 0.35;
      const puddleBias = rawPuddle + tracks * 0.14 + edgeDirt * 0.08;
      const puddleMask = THREE.MathUtils.smoothstep(puddleBias, 0.50, 0.67);

      // Base wet asphalt RGB (deep slate-grey, darker where puddles pool)
      let base = 52 + grain * 26 + patch * 16 + (micro - 0.5) * 14;
      base *= 1 - tracks * 0.17;
      base *= 1 - puddleMask * 0.34;

      let r = base + 1;
      let g = base + 3;
      let b = base + 6;

      // Slight mossy olive-brown tint at road shoulders
      if (edgeDirt > 0) {
        r = THREE.MathUtils.lerp(r, 42 + grain * 18, edgeDirt * 0.65);
        g = THREE.MathUtils.lerp(g, 46 + grain * 20, edgeDirt * 0.65);
        b = THREE.MathUtils.lerp(b, 33 + grain * 12, edgeDirt * 0.65);
      }

      aImg.data[idx] = Math.min(255, Math.max(0, r));
      aImg.data[idx + 1] = Math.min(255, Math.max(0, g));
      aImg.data[idx + 2] = Math.min(255, Math.max(0, b));
      aImg.data[idx + 3] = 255;

      // Roughness: wet asphalt ~0.35-0.55, puddles nearly 0.03
      const rough = THREE.MathUtils.lerp(0.28 + grain * 0.24 - tracks * 0.08, 0.03, puddleMask) * 255;
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(6, Math.min(220, rough));
      rImg.data[idx + 3] = 255;

      // Puddle mask stored cleanly
      const pm = Math.floor(puddleMask * 255);
      pImg.data[idx] = pImg.data[idx + 1] = pImg.data[idx + 2] = pm;
      pImg.data[idx + 3] = 255;

      // Bump: flat inside puddles, gritty aggregate outside
      const bump = THREE.MathUtils.lerp(90 + grain * 110 + (micro - 0.5) * 45, 128, puddleMask * 0.92);
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = Math.max(0, Math.min(255, bump));
      bImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  pCtx.putImageData(pImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Subtle asphalt cracks
  aCtx.strokeStyle = 'rgba(20, 22, 24, 0.48)';
  aCtx.lineWidth = 1.6;
  for (let i = 0; i < 8; i++) {
    let cx = rand() * w;
    let cy = rand() * h;
    aCtx.beginPath();
    aCtx.moveTo(cx, cy);
    for (let s = 0; s < 14; s++) {
      cx += (rand() - 0.5) * 34;
      cy += rand() * 38;
      aCtx.lineTo(cx, cy);
    }
    aCtx.stroke();
  }

  // Painted solid edge lines (slightly weathered like screenshot)
  const drawEdgeLine = (px) => {
    aCtx.fillStyle = 'rgba(220, 222, 214, 0.78)';
    aCtx.fillRect(px - 7, 0, 14, h);
    // Scuff breaks
    for (let i = 0; i < 65; i++) {
      aCtx.fillStyle = `rgba(55, 58, 60, ${0.15 + rand() * 0.4})`;
      aCtx.fillRect(px - 8 + rand() * 16, rand() * h, 4 + rand() * 8, 8 + rand() * 24);
    }
  };
  drawEdgeLine(w * 0.068);
  drawEdgeLine(w * 0.932);

  // Dashed center line
  const dashCount = 4;
  const dashStep = h / dashCount;
  for (let i = 0; i < dashCount; i++) {
    aCtx.fillStyle = 'rgba(228, 228, 218, 0.80)';
    aCtx.fillRect(w * 0.5 - 7, i * dashStep + 26, 14, dashStep * 0.45);
    // Weathering speckles on dashes
    for (let j = 0; j < 20; j++) {
      aCtx.fillStyle = `rgba(58, 60, 62, ${0.18 + rand() * 0.35})`;
      aCtx.fillRect(w * 0.5 - 8 + rand() * 16, i * dashStep + 26 + rand() * dashStep * 0.45, 5, 6 + rand() * 12);
    }
  }

  // Scattered fallen autumn leaves on shoulders (matching screenshot 1!)
  for (let i = 0; i < 95; i++) {
    const side = rand() < 0.5 ? rand() * 0.19 : 0.81 + rand() * 0.19;
    const lx = side * w;
    const ly = rand() * h;
    const colors = ['#9a6a2a', '#b57b28', '#7d5222', '#c88d32', '#644820'];
    aCtx.save();
    aCtx.translate(lx, ly);
    aCtx.rotate(rand() * Math.PI * 2);
    aCtx.fillStyle = colors[Math.floor(rand() * colors.length)];
    aCtx.beginPath();
    aCtx.ellipse(0, 0, 3.5 + rand() * 4.5, 1.8 + rand() * 2.5, 0, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.restore();
  }

  return {
    map: configureTexture(albedoC, { isColor: true, aniso: 16 }),
    roughnessMap: configureTexture(roughC, { isColor: false, aniso: 16 }),
    puddleMap: configureTexture(puddleC, { isColor: false, aniso: 16 }),
    bumpMap: configureTexture(bumpC, { isColor: false, aniso: 16 })
  };
}

export function createCliffTextures() {
  const s = 512;
  const perm = makePerm(512);
  const permM = makePerm(911);
  const rand = mulberry32(7731);

  const albedoC = document.createElement('canvas');
  albedoC.width = albedoC.height = s;
  const aCtx = albedoC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = bumpC.height = s;
  const bCtx = bumpC.getContext('2d');

  const aImg = aCtx.createImageData(s, s);
  const bImg = bCtx.createImageData(s, s);

  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const idx = (y * s + x) * 4;
      const rock = fbmTile(u, v, 8, 5, perm);
      const strata = Math.sin(v * Math.PI * 14 + rock * 4.5) * 0.5 + 0.5;
      const crack = fbmTile(u, v, 16, 3, permM);
      const moss = THREE.MathUtils.smoothstep(fbmTile(u, v, 6, 4, permM) - strata * 0.16, 0.38, 0.62);

      const darkCrevice = crack < 0.30 ? 0.55 : 1.0;
      let r = (74 + rock * 56 + strata * 22 + (rand() - 0.5) * 10) * darkCrevice;
      let g = (70 + rock * 50 + strata * 18 + (rand() - 0.5) * 10) * darkCrevice;
      let b = (62 + rock * 42 + strata * 14 + (rand() - 0.5) * 8) * darkCrevice;

      // Rich alpine olive-emerald moss
      r = THREE.MathUtils.lerp(r, 44 + rock * 32, moss * 0.78);
      g = THREE.MathUtils.lerp(g, 66 + rock * 44, moss * 0.78);
      b = THREE.MathUtils.lerp(b, 32 + rock * 20, moss * 0.78);

      aImg.data[idx] = Math.max(0, Math.min(255, r));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, g));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, b));
      aImg.data[idx + 3] = 255;

      const bh = (rock * 0.55 + strata * 0.25 + crack * 0.20) * 255;
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bh;
      bImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  return {
    map: configureTexture(albedoC, { isColor: true, repeatX: 1, repeatY: 1 }),
    bumpMap: configureTexture(bumpC, { isColor: false, repeatX: 1, repeatY: 1 })
  };
}

export function createGroundForestTexture() {
  const s = 512;
  const perm = makePerm(204);
  const rand = mulberry32(9901);
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(s, s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const n = fbmTile(x / s, y / s, 10, 4, perm);
      const r = 34 + n * 34 + (rand() - 0.5) * 10;
      const g = 48 + n * 42 + (rand() - 0.5) * 10;
      const b = 24 + n * 18 + (rand() - 0.5) * 8;
      img.data[idx] = Math.max(0, Math.min(255, r));
      img.data[idx + 1] = Math.max(0, Math.min(255, g));
      img.data[idx + 2] = Math.max(0, Math.min(255, b));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(c, { isColor: true, repeatX: 16, repeatY: 16 });
}

export function createRiverBedTexture() {
  const s = 256;
  const rand = mulberry32(5512);
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1e3538';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 360; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const rx = 4 + rand() * 14;
    const ry = 3 + rand() * 10;
    const shade = 38 + Math.floor(rand() * 58);
    ctx.fillStyle = `rgb(${shade}, ${shade + 14}, ${shade + 12})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  return configureTexture(c, { isColor: true, repeatX: 3, repeatY: 60 });
}

export function createWaterNormalTexture() {
  const s = 256;
  const perm = makePerm(731);
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(s, s);
  const hMap = new Float32Array(s * s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      hMap[y * s + x] =
        fbmTile(x / s, y / s, 6, 4, perm) * 0.7 +
        fbmTile(x / s, y / s, 16, 2, perm) * 0.3;
    }
  }
  const strength = 4.2;
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const l = hMap[y * s + ((x - 1 + s) % s)];
      const r = hMap[y * s + ((x + 1) % s)];
      const u = hMap[((y - 1 + s) % s) * s + x];
      const d = hMap[((y + 1) % s) * s + x];
      const nx = (l - r) * strength;
      const ny = (u - d) * strength;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      img.data[idx] = Math.floor((nx * inv * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.floor((ny * inv * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.floor((nz * inv * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(c, { isColor: false, repeatX: 1, repeatY: 1 });
}

export function createBarkTexture() {
  const s = 256;
  const rand = mulberry32(319);
  const perm = makePerm(606);
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(s, s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const n = fbmTile(x / s, y / s, 8, 4, perm);
      const streak = fbmTile((x * 3) / s, y / s, 4, 3, perm);
      const moss = THREE.MathUtils.smoothstep(fbmTile(x / s, y / s, 6, 3, perm), 0.62, 0.78);
      let r = 46 + streak * 32 + n * 16 + (rand() - 0.5) * 8;
      let g = 40 + streak * 26 + n * 14 + (rand() - 0.5) * 8;
      let b = 33 + streak * 20 + n * 12 + (rand() - 0.5) * 6;
      r = THREE.MathUtils.lerp(r, 42, moss * 0.65);
      g = THREE.MathUtils.lerp(g, 62, moss * 0.65);
      b = THREE.MathUtils.lerp(b, 34, moss * 0.65);
      img.data[idx] = Math.max(0, Math.min(255, r));
      img.data[idx + 1] = Math.max(0, Math.min(255, g));
      img.data[idx + 2] = Math.max(0, Math.min(255, b));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(c, { isColor: true, repeatX: 1, repeatY: 3 });
}

export function createLeafClusterTexture(isConifer = false) {
  const s = 512;
  const rand = mulberry32(isConifer ? 812 : 445);
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);

  // Subtle dark woody twigs radiating from center so canopy boughs feel real!
  ctx.strokeStyle = 'rgba(38, 32, 24, 0.85)';
  for (let b = 0; b < 7; b++) {
    const a = (b / 7) * Math.PI * 2 + (rand() - 0.5) * 0.4;
    const len = s * (0.28 + rand() * 0.14);
    ctx.lineWidth = isConifer ? 4 : 6;
    ctx.beginPath();
    ctx.moveTo(s * 0.5, s * 0.5);
    ctx.quadraticCurveTo(
      s * 0.5 + Math.cos(a + 0.25) * len * 0.55,
      s * 0.5 + Math.sin(a + 0.25) * len * 0.55,
      s * 0.5 + Math.cos(a) * len,
      s * 0.5 + Math.sin(a) * len
    );
    ctx.stroke();
  }

  // Two passes: deep interior shadow foliage FIRST, sunlit olive outer tips SECOND (massive depth realism!)
  const count = isConifer ? 480 : 340;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const rad = Math.pow(rand(), pass === 0 ? 0.65 : 0.85) * (s * (pass === 0 ? 0.36 : 0.45));
      const x = s * 0.5 + Math.cos(a) * rad;
      const y = s * 0.5 + Math.sin(a) * rad;
      const light = pass === 0 ? (0.42 + rand() * 0.25) : (0.78 + rand() * 0.38);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rand() * Math.PI * 2);
      if (isConifer) {
        const r = Math.min(255, Math.floor(32 * light));
        const g = Math.min(255, Math.floor(54 * light));
        const b = Math.min(255, Math.floor(34 * light));
        ctx.fillStyle = `rgba(${r},${g},${b},0.94)`;
        ctx.fillRect(-19, -2.8, 38, 5.6);
      } else {
        const warm = rand() < 0.16;
        const r = Math.min(255, Math.floor((warm ? 92 : 52) * light));
        const g = Math.min(255, Math.floor((warm ? 98 : 76) * light));
        const b = Math.min(255, Math.floor((warm ? 40 : 40) * light));
        ctx.fillStyle = `rgba(${r},${g},${b},0.95)`;
        // Pointed serrated leaf silhouette
        const lw = 18 + rand() * 16;
        const lh = 9 + rand() * 8;
        ctx.beginPath();
        ctx.moveTo(-lw, 0);
        ctx.quadraticCurveTo(0, -lh * 1.4, lw, 0);
        ctx.quadraticCurveTo(0, lh * 1.4, -lw, 0);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createFernTexture() {
  const s = 256;
  const rand = mulberry32(1412);
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);
  const fronds = 9;
  for (let f = 0; f < fronds; f++) {
    const baseAngle = -Math.PI * 0.5 + (f - (fronds - 1) / 2) * 0.28 + (rand() - 0.5) * 0.08;
    const len = 135 + rand() * 95;
    ctx.save();
    ctx.translate(s * 0.5, s * 0.96);
    ctx.rotate(baseAngle + Math.PI * 0.5);
    // Stem
    ctx.strokeStyle = 'rgba(42, 62, 28, 0.92)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -len);
    ctx.stroke();
    // Leaflets along stem
    for (let y = 18; y < len; y += 12) {
      const w = Math.sin((y / len) * Math.PI) * 26 + 5;
      const g = Math.floor(68 + (y / len) * 34 + rand() * 14);
      const r = Math.floor(42 + (y / len) * 22);
      ctx.fillStyle = `rgba(${r},${g},28,0.96)`;
      ctx.beginPath();
      ctx.ellipse(-w * 0.55, -y, w * 0.65, 4.5, -0.35, 0, Math.PI * 2);
      ctx.ellipse(w * 0.55, -y, w * 0.65, 4.5, 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTaillightLensTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#120606';
  ctx.fillRect(0, 0, s, s);
  const cx = s / 2;
  // Deep glowing crimson halo outer ring
  const gOuter = ctx.createRadialGradient(cx, cx, 58, cx, cx, 120);
  gOuter.addColorStop(0, '#ff2a12');
  gOuter.addColorStop(0.55, '#ff1c08');
  gOuter.addColorStop(0.82, '#990b04');
  gOuter.addColorStop(1, '#1a0404');
  ctx.fillStyle = gOuter;
  ctx.beginPath();
  ctx.arc(cx, cx, 122, 0, Math.PI * 2);
  ctx.fill();
  // Dark ribbed separator ring
  ctx.strokeStyle = '#1f0806';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cx, 66, 0, Math.PI * 2);
  ctx.stroke();
  // Inner warm amber-orange brake/turn lens!
  const gInner = ctx.createRadialGradient(cx, cx, 8, cx, cx, 58);
  gInner.addColorStop(0, '#ffd44a');
  gInner.addColorStop(0.55, '#e86814');
  gInner.addColorStop(1, '#781d06');
  ctx.fillStyle = gInner;
  ctx.beginPath();
  ctx.arc(cx, cx, 60, 0, Math.PI * 2);
  ctx.fill();
  // Subtle concentric glass ribs
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  for (let r = 24; r < 112; r += 12) {
    ctx.beginPath();
    ctx.arc(cx, cx, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWoodRailTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  const rand = mulberry32(333);
  ctx.fillStyle = '#5c4129';
  ctx.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 160; i++) {
    const y = rand() * 128;
    const h = 1 + rand() * 4;
    const d = Math.floor(rand() * 34 - 17);
    ctx.fillStyle = `rgb(${92 + d}, ${65 + d}, ${41 + d})`;
    ctx.fillRect(0, y, 512, h);
  }
  return configureTexture(c, { isColor: true, repeatX: 6, repeatY: 1 });
}

export function createChevronTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#181a1c';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#f2bf26';
  ctx.lineWidth = 22;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(42, 18);
  ctx.lineTo(86, 64);
  ctx.lineTo(42, 110);
  ctx.stroke();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 124, 124);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlateTexture(text = 'VR 362 ST') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e5e8ec';
  ctx.fillRect(0, 0, 256, 64);
  // Blue EU bands (authentic Italian plate!)
  ctx.fillStyle = '#0c4397';
  ctx.fillRect(0, 0, 28, 64);
  ctx.fillRect(228, 0, 28, 64);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('I', 14, 52);
  ctx.fillStyle = '#ffd100';
  ctx.beginPath();
  ctx.arc(14, 20, 7, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffd100';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([2, 2.5]);
  ctx.stroke();
  ctx.setLineDash([]);
  // Registration text
  ctx.fillStyle = '#15181c';
  ctx.font = 'bold 34px "Barlow Condensed", "Rajdhani", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 35);
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, 253, 61);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftParticleTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(220,232,240,0.92)');
  g.addColorStop(0.35, 'rgba(195,212,225,0.45)');
  g.addColorStop(1, 'rgba(180,200,215,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

export function createCarbonTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#16181c';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const parity = ((x + y) / 8) % 2 === 0;
      ctx.fillStyle = parity ? '#22262d' : '#111317';
      ctx.fillRect(x, y, 7, 7);
    }
  }
  return configureTexture(c, { isColor: true, repeatX: 6, repeatY: 6 });
}

export function createSakuraClusterTexture() {
  const s = 256;
  const rand = mulberry32(9021);
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);
  for (let i = 0; i < 155; i++) {
    const a = rand() * Math.PI * 2;
    const rad = Math.pow(rand(), 0.7) * (s * 0.43);
    const x = s * 0.5 + Math.cos(a) * rad;
    const y = s * 0.5 + Math.sin(a) * rad;
    const light = 0.78 + rand() * 0.25;
    const r = Math.min(255, Math.floor(248 * light));
    const g = Math.min(255, Math.floor((156 + rand() * 52) * light));
    const b = Math.min(255, Math.floor((188 + rand() * 44) * light));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * Math.PI * 2);
    ctx.fillStyle = `rgba(${r},${g},${b},0.94)`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11 + rand() * 9, 7 + rand() * 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createNeonSignTexture(title, sub, accent = '#00e5ff', bg = '#0a0f18') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);
  // Crisp neon border
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 18;
  ctx.strokeRect(10, 10, 492, 172);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 68px "Barlow Condensed", "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 78);

  ctx.shadowBlur = 12;
  ctx.fillStyle = accent;
  ctx.font = 'bold 28px "Rajdhani", "Inter", sans-serif';
  ctx.fillText(sub, 256, 140);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBuildingFacadeTexture(seed = 1) {
  const rand = mulberry32(3000 + seed * 97);
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0e131b';
  ctx.fillRect(0, 0, 256, 512);
  const cols = 8;
  const rows = 24;
  const cw = 256 / cols;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const lit = rand();
      if (lit < 0.42) {
        const pal = lit < 0.14 ? '#ffe2a6' : lit < 0.28 ? '#b6e6ff' : '#ff9ecd';
        ctx.fillStyle = pal;
        ctx.globalAlpha = 0.45 + rand() * 0.55;
        ctx.fillRect(col * cw + 5, r * rh + 4, cw - 10, rh - 8);
      } else {
        ctx.fillStyle = '#18202c';
        ctx.globalAlpha = 1;
        ctx.fillRect(col * cw + 5, r * rh + 4, cw - 10, rh - 8);
      }
    }
  }
  ctx.globalAlpha = 1;
  return configureTexture(c, { isColor: true, repeatX: 1, repeatY: 1 });
}

export function createTeaCafeSignTexture(isTokyo = false) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (isTokyo) {
    ctx.fillStyle = '#201012';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#ff6b4a';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = '#fff5e6';
    ctx.font = 'bold 52px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('茶屋 · MATCHA CAFÉ', 256, 66);
    ctx.fillStyle = '#ffb36b';
    ctx.font = '600 22px Inter, sans-serif';
    ctx.fillText('OPEN · FRESH HOT TEA & RAMEN', 256, 102);
  } else {
    ctx.fillStyle = '#2a1f16';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#f4b631';
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = '#fff8ea';
    ctx.font = 'bold 52px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CAFFÈ & TEA BAR', 256, 66);
    ctx.fillStyle = '#f4b631';
    ctx.font = '600 22px Inter, sans-serif';
    ctx.fillText('ALPINE PASS · ESPRESSO & TÈ', 256, 102);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createVendingMachineTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e6eef5';
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = '#d9382e';
  ctx.fillRect(0, 0, 128, 42);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 18px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DRINKS 茶', 64, 27);
  // Rows of glowing cans
  const colors = ['#28a745', '#ff9800', '#2196f3', '#e91e63', '#ffd600', '#795548'];
  for (let row = 0; row < 3; row++) {
    ctx.fillStyle = '#1b222a';
    ctx.fillRect(10, 56 + row * 48, 108, 38);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = colors[(row * 2 + i) % colors.length];
      ctx.fillRect(15 + i * 17, 62 + row * 48, 12, 24);
    }
  }
  ctx.fillStyle = '#222830';
  ctx.fillRect(18, 206, 92, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAwningTexture(stripeA = '#a92c24', stripeB = '#f2e8d8') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB;
    ctx.fillRect(i * 32, 0, 32, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
