import * as THREE from 'three';

/**
 * 纯正新海诚 / 绝区零风格 1024×1024 清透都市三渲二程序化无缝纹理集
 * - 核心 1024×1024 高清贴图（含对应 Bump 凹凸图，全整数热循环 < 75ms）：
 *   * `facade` / `facadeBump` (+ `nightWindowMask`): 洁净动漫建筑粉刷与岭南细腻条形瓷砖微格、精致板缝与极柔挑檐微影（零脏污黑渍）
 *   * `concrete` / `concreteBump`: 温润拉丝建筑饰面石材，干净微弱分格缝与细腻均匀骨料
 *   * `asphalt` / `asphaltBump`: 清爽都市动漫冷石墨沥青，细密骨料颗粒与柔和纵向车行抛光带（零油污泥点）
 *   * `granite` / `graniteBump`: 暖象牙花岗岩宽幅人行道石板（4×4），干净倒角凹槽灰缝与晶莹石材微粒
 * - 辅助 512×512 无缝贴图：`grass`、`rooftile`、`stone`
 * - Node 无头环境自动安全降级为 null 占位且 `whenTexturesReady()` 立即 resolve。
 */

const TEX_SIZE = 512;
const TEX_MASK = TEX_SIZE - 1;
const HI_TEX_SIZE = 1024;
const NOISE_GRID = 64;
const NOISE_MASK = NOISE_GRID - 1;

function createCanvasElement(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function createCanvasPair(size = TEX_SIZE, bumpSize = size) {
  const albedoCanvas = createCanvasElement(size);
  const bumpCanvas = createCanvasElement(bumpSize);
  return {
    albedoCanvas,
    bumpCanvas,
  };
}

/**
 * 将程序化灰度凹凸缓冲写入目标 bumpCanvas：
 * - 桌面端 bumpSize === srcSize 时直写无损；
 * - 移动端混合高清（漫反射 512²/768² + 凹凸 256²）时采用 2×2 或 3×3 盒滤波直写 256² Canvas，彻底避免分配高分辨率凹凸 IOSurface。
 */
function writeBumpCanvas(bumpCanvas, b32, srcSize, bumpSize) {
  bumpCanvas.width = bumpSize;
  bumpCanvas.height = bumpSize;
  const bumpCtx = bumpCanvas.getContext('2d');
  if (bumpSize === srcSize) {
    const bImg = bumpCtx.createImageData(srcSize, srcSize);
    new Uint32Array(bImg.data.buffer).set(b32);
    bumpCtx.putImageData(bImg, 0, 0);
    return bumpCtx;
  }
  const bImg = bumpCtx.createImageData(bumpSize, bumpSize);
  const dst32 = new Uint32Array(bImg.data.buffer);
  const step = Math.max(1, (srcSize / bumpSize) | 0);
  if (step === 2 && bumpSize * 2 === srcSize) {
    for (let y = 0; y < bumpSize; y++) {
      const sy0 = (y << 1) * srcSize;
      const sy1 = sy0 + srcSize;
      const dy = y * bumpSize;
      for (let x = 0; x < bumpSize; x++) {
        const sx = x << 1;
        const v =
          ((b32[sy0 + sx] & 255) +
            (b32[sy0 + sx + 1] & 255) +
            (b32[sy1 + sx] & 255) +
            (b32[sy1 + sx + 1] & 255) +
            2) >>
          2;
        dst32[dy + x] = 0xff000000 | (v << 16) | (v << 8) | v;
      }
    }
  } else if (step === 3 && bumpSize * 3 === srcSize) {
    for (let y = 0; y < bumpSize; y++) {
      const sy0 = (y * 3) * srcSize;
      const sy1 = sy0 + srcSize;
      const sy2 = sy1 + srcSize;
      const dy = y * bumpSize;
      for (let x = 0; x < bumpSize; x++) {
        const sx = x * 3;
        const sum =
          (b32[sy0 + sx] & 255) +
          (b32[sy0 + sx + 1] & 255) +
          (b32[sy0 + sx + 2] & 255) +
          (b32[sy1 + sx] & 255) +
          (b32[sy1 + sx + 1] & 255) +
          (b32[sy1 + sx + 2] & 255) +
          (b32[sy2 + sx] & 255) +
          (b32[sy2 + sx + 1] & 255) +
          (b32[sy2 + sx + 2] & 255);
        const v = ((sum + 4) / 9) | 0;
        dst32[dy + x] = 0xff000000 | (v << 16) | (v << 8) | v;
      }
    }
  } else {
    for (let y = 0; y < bumpSize; y++) {
      const sy = Math.min(srcSize - 1, Math.floor((y * srcSize) / bumpSize)) * srcSize;
      const dy = y * bumpSize;
      for (let x = 0; x < bumpSize; x++) {
        const sx = Math.min(srcSize - 1, Math.floor((x * srcSize) / bumpSize));
        dst32[dy + x] = b32[sy + sx];
      }
    }
  }
  bumpCtx.putImageData(bImg, 0, 0);
  return bumpCtx;
}

function writeMaskCanvas(maskCanvas, m32, srcSize, maskSize) {
  maskCanvas.width = maskSize;
  maskCanvas.height = maskSize;
  const maskCtx = maskCanvas.getContext('2d');
  const mImg = maskCtx.createImageData(maskSize, maskSize);
  const dst32 = new Uint32Array(mImg.data.buffer);
  if (maskSize === srcSize) {
    dst32.set(m32);
  } else {
    const xMap = new Uint16Array(maskSize);
    for (let x = 0; x < maskSize; x++) {
      xMap[x] = Math.min(srcSize - 1, ((x * srcSize) / maskSize) | 0);
    }
    for (let y = 0; y < maskSize; y++) {
      const sy = Math.min(srcSize - 1, ((y * srcSize) / maskSize) | 0) * srcSize;
      const dy = y * maskSize;
      for (let x = 0; x < maskSize; x++) {
        dst32[dy + x] = m32[sy + xMap[x]];
      }
    }
  }
  maskCtx.putImageData(mImg, 0, 0);
  return maskCtx;
}

function buildNoiseIndexMap(size) {
  const map = new Uint16Array(size);
  for (let i = 0; i < size; i++) {
    map[i] = Math.min(TEX_MASK, ((i * TEX_SIZE) / size) | 0);
  }
  return map;
}

function finalizeTexture(canvas, isSRGB, anisotropy = 8) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.max(1, Math.min(16, Number(anisotropy) || 8));
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.userData.__canvasReleased = false;
  tex.userData.__proceduralStatic = true;
  // 静态程序纹理上传 GPU 并生成 Mipmap 后释放源 Canvas backing store（释放 ~42 MB CPU 内存）；
  // 若后续发生 webglcontextrestored 或动态切各向异性，rebuild()/ensurePopulated() 可原位秒级重绘
  tex.onUpdate = () => {
    if (tex.userData.__disposed || tex.userData.__keepCanvas) return;
    if (canvas && (canvas.width > 0 || canvas.height > 0)) {
      canvas.width = 0;
      canvas.height = 0;
      tex.userData.__canvasReleased = true;
    }
  };
  tex.needsUpdate = true;
  return tex;
}

function createSeededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 低频宏观噪声（freq <= 16），同时输出 Float32Array [0..1] 与居中 Int8Array [-63..+63] 供 1024 纯整数热循环极速共享
function buildSeamlessNoiseField(seed, freq) {
  const rng = createSeededRng(seed);
  const grid = new Float32Array(NOISE_GRID * NOISE_GRID);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();

  const fOut = new Float32Array(TEX_SIZE * TEX_SIZE);
  const iOut = new Int8Array(TEX_SIZE * TEX_SIZE);
  const step = freq / TEX_SIZE;
  const x0Arr = new Uint8Array(TEX_SIZE);
  const x1Arr = new Uint8Array(TEX_SIZE);
  const sxArr = new Float32Array(TEX_SIZE);

  for (let x = 0; x < TEX_SIZE; x++) {
    const fx = x * step;
    const x0 = fx | 0;
    const tx = fx - x0;
    x0Arr[x] = x0 & NOISE_MASK;
    x1Arr[x] = (x0 + 1) & NOISE_MASK;
    sxArr[x] = tx * tx * (3 - 2 * tx);
  }

  for (let y = 0; y < TEX_SIZE; y++) {
    const fy = y * step;
    const y0 = fy | 0;
    const ty = fy - y0;
    const sy = ty * ty * (3 - 2 * ty);
    const iy0 = (y0 & NOISE_MASK) << 6;
    const iy1 = ((y0 + 1) & NOISE_MASK) << 6;
    const rowOff = y << 9;

    for (let x = 0; x < TEX_SIZE; x++) {
      const ix0 = x0Arr[x];
      const ix1 = x1Arr[x];
      const sx = sxArr[x];
      const v00 = grid[iy0 | ix0];
      const v10 = grid[iy0 | ix1];
      const v01 = grid[iy1 | ix0];
      const v11 = grid[iy1 | ix1];
      const a = v00 + (v10 - v00) * sx;
      const b = v01 + (v11 - v01) * sx;
      const val = a + (b - a) * sy;
      const idx = rowOff | x;
      fOut[idx] = val;
      iOut[idx] = ((val - 0.5) * 126) | 0;
    }
  }
  return { f: fOut, i: iOut };
}

function buildSharedNoiseFields() {
  const n4 = buildSeamlessNoiseField(101, 4);
  const n8 = buildSeamlessNoiseField(202, 8);
  const n16 = buildSeamlessNoiseField(303, 16);
  return {
    f4: n4.f,
    f8: n8.f,
    f16: n16.f,
    i4: n4.i,
    i8: n8.i,
    i16: n16.i,
  };
}

function fastCellHash(a, b, seed) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) * 2.3283064365386963e-10;
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

/**
 * 1. 1024×1024（移动端 512×512）沉稳日式动漫炭灰沥青路面（中性炭灰零泛蓝 + 双轮车辙压光带 + 细粒矿砂微晶 + 克制无缝发丝修补纹）
 */
function paintAsphaltTextures(nf, size, albedoCanvas, bumpCanvas, bumpSize = size) {
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const albedoCtx = albedoCanvas.getContext('2d');
  const aImg = albedoCtx.createImageData(size, size);
  const a32 = new Uint32Array(aImg.data.buffer);
  const b32 = new Uint32Array(size * size);
  const { i4, i8, i16 } = nf;

  const nfIdx = buildNoiseIndexMap(size);
  const scaleRatio = size / 1024;

  // 双轮车辙压光带（左右双车道 4 条柔和轮胎行驶轨迹）
  const trackShift = new Int8Array(size);
  const centers = [0.16, 0.34, 0.66, 0.84];
  for (let x = 0; x < size; x++) {
    const u = x / size;
    let p = 0;
    for (let k = 0; k < 4; k++) {
      let d = Math.abs(u - centers[k]);
      if (d > 0.5) d = 1.0 - d;
      const g = Math.exp(-(d * d) / 0.0036);
      if (g > p) p = g;
    }
    trackShift[x] = (p * 7.0) | 0;
  }

  let rng = 0x13579bdf;
  for (let y = 0; y < size; y++) {
    const rowOff = y * size;
    const nRow = nfIdx[y] << 9;
    for (let x = 0; x < size; x++) {
      const p = rowOff + x;
      const np = nRow | nfIdx[x];

      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const u1 = (rng & 31) - 16; // -16..+15
      const u2 = (rng >>> 16) & 255;

      const polish = trackShift[x];
      const v8 = i8[np];
      const v16 = i16[np];
      const sparkle = u2 > 249 ? 16 : u2 < 10 ? -9 : 0;
      // 中性炭灰基准 (91, 92, 94)，彻底消除白天泛蓝跑道感
      const lum = 91 + ((i4[np] + v8) >> 4) + ((v16 + u1 * 2) >> 3) - polish + sparkle;

      const r = lum < 0 ? 0 : lum > 255 ? 255 : lum;
      const g = lum + 1 < 0 ? 0 : lum + 1 > 255 ? 255 : lum + 1;
      const b = lum + 3 < 0 ? 0 : lum + 3 > 255 ? 255 : lum + 3;
      a32[p] = 0xff000000 | (b << 16) | (g << 8) | r;

      const bvRaw = 144 + ((v16 * 3 + v8 * 2) >> 5) + ((u1 * (5 - (polish >> 2))) >> 3) + (sparkle >> 2);
      const bv = bvRaw < 0 ? 0 : bvRaw > 255 ? 255 : bvRaw;
      b32[p] = 0xff000000 | (bv << 16) | (bv << 8) | bv;
    }
  }

  albedoCtx.putImageData(aImg, 0, 0);
  const bumpCtx = writeBumpCanvas(bumpCanvas, b32, size, bumpSize);

  // 极细克制的无缝沥青发丝修补纹（干净动漫细节，绝不发脏）
  if (typeof albedoCtx.beginPath === 'function') {
    const rand = createSeededRng(409);
    const drawWrappedHairline = (ctx, pts, style, width, targetSize = size, coordScale = 1) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          ctx.beginPath();
          for (let i = 0; i < pts.length; i++) {
            const px = pts[i][0] * coordScale + ox * targetSize;
            const py = pts[i][1] * coordScale + oy * targetSize;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
      }
    };
    const bumpScale = bumpSize / size;
    for (let c = 0; c < 3; c++) {
      let cx = rand() * size;
      let cy = rand() * size;
      let ang = rand() * Math.PI * 2;
      const pts = [[cx, cy]];
      const segs = 8 + ((rand() * 5) | 0);
      for (let s = 0; s < segs; s++) {
        ang += (rand() - 0.5) * 0.58;
        const step = (18 + rand() * 24) * scaleRatio;
        cx += Math.cos(ang) * step;
        cy += Math.sin(ang) * step;
        pts.push([cx, cy]);
      }
      drawWrappedHairline(albedoCtx, pts, 'rgba(46,48,52,0.28)', Math.max(0.85, 1.25 * scaleRatio), size, 1);
      if (typeof bumpCtx.beginPath === 'function') {
        drawWrappedHairline(
          bumpCtx,
          pts,
          'rgba(104,104,104,0.42)',
          Math.max(0.7, 1.4 * scaleRatio * bumpScale),
          bumpSize,
          bumpScale
        );
      }
    }
  }
}

function generateAsphaltTextures(nf, size = HI_TEX_SIZE, anisotropy = 8, bumpSize = size) {
  const { albedoCanvas, bumpCanvas } = createCanvasPair(size, bumpSize);
  paintAsphaltTextures(nf, size, albedoCanvas, bumpCanvas, bumpSize);
  const albedo = finalizeTexture(albedoCanvas, true, anisotropy);
  const bump = finalizeTexture(bumpCanvas, false, anisotropy);
  return {
    albedo,
    bump,
    repaint: (nextNf) => {
      paintAsphaltTextures(nextNf, size, albedoCanvas, bumpCanvas, bumpSize);
      albedo.userData.__canvasReleased = false;
      bump.userData.__canvasReleased = false;
    },
  };
}

/**
 * 2. 1024×1024（移动端 512×512）明快暖米柳州花岗岩宽幅人行道石板
 */
function paintGraniteTextures(nf, size, albedoCanvas, bumpCanvas, bumpSize = size) {
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const albedoCtx = albedoCanvas.getContext('2d');
  const aImg = albedoCtx.createImageData(size, size);
  const a32 = new Uint32Array(aImg.data.buffer);
  const b32 = new Uint32Array(size * size);
  const { i8, i16 } = nf;

  const nfIdx = buildNoiseIndexMap(size);
  const slabSize = Math.max(1, (size / 4) | 0);
  const groutW = size >= 1024 ? 4 : size >= 768 ? 3 : 2;
  const bevelW = size >= 1024 ? 3 : 2;
  const groutHi = slabSize - groutW;
  const hiEnd = groutW + bevelW;
  const loStart = groutHi - bevelW;

  const slabCoord = new Uint8Array(size);
  const slabLocal = new Uint16Array(size);
  for (let i = 0; i < size; i++) {
    const c = Math.min(3, (i / slabSize) | 0);
    slabCoord[i] = c;
    slabLocal[i] = i - c * slabSize;
  }

  const slabShade = new Int8Array(16);
  const slabWarm = new Int8Array(16);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const k = (r << 2) | c;
      slabShade[k] = ((fastCellHash(c, r, 211) - 0.5) * 14.0) | 0;
      slabWarm[k] = ((fastCellHash(c, r, 223) - 0.5) * 6.0) | 0;
    }
  }

  const GROUT_BUMP = 0xff4c4c4c;
  let rng = 0x2468ace5;
  for (let y = 0; y < size; y++) {
    const r = slabCoord[y];
    const ly = slabLocal[y];
    const rowOff = y * size;
    const nRow = nfIdx[y] << 9;
    const isGroutY = ly < groutW || ly >= groutHi;
    const isHiY = ly >= groutW && ly < hiEnd;
    const isLoY = ly >= loStart && ly < groutHi;
    const rowBase = r << 2;

    for (let x = 0; x < size; x++) {
      const p = rowOff + x;
      const lx = slabLocal[x];

      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const u1 = ((rng & 15) - 8) >> 1;
      const u2 = (rng >>> 16) & 255;

      if (isGroutY || lx < groutW || lx >= groutHi) {
        const g = 136 + u1;
        a32[p] = 0xff000000 | ((g - 10) << 16) | ((g - 2) << 8) | (g + 4);
        b32[p] = GROUT_BUMP;
      } else {
        const np = nRow | nfIdx[x];
        const k = rowBase | slabCoord[x];
        const shade = slabShade[k];
        const warm = slabWarm[k];
        const v16 = i16[np];
        const stoneWash = (i8[np] + v16) >> 4;
        const speck = u2 < 10 ? -11 : u2 > 242 ? 10 : u1;
        const isHi = isHiY || (lx >= groutW && lx < hiEnd);
        const isLo = isLoY || (lx >= loStart && lx < groutHi);
        const bevel = isHi ? 14 : isLo ? -12 : 0;

        const base = shade + stoneWash + speck + bevel;
        const rr = 222 + base + warm;
        const gg = 214 + base;
        const bb = 200 + base - warm;
        const rc = rr < 0 ? 0 : rr > 255 ? 255 : rr;
        const gc = gg < 0 ? 0 : gg > 255 ? 255 : gg;
        const bc = bb < 0 ? 0 : bb > 255 ? 255 : bb;
        a32[p] = 0xff000000 | (bc << 16) | (gc << 8) | rc;

        const bvRaw = 194 + (shade >> 1) + (v16 >> 3) + (isHi ? 18 : isLo ? -16 : 0) + (speck >> 1);
        const bv = bvRaw < 0 ? 0 : bvRaw > 255 ? 255 : bvRaw;
        b32[p] = 0xff000000 | (bv << 16) | (bv << 8) | bv;
      }
    }
  }

  albedoCtx.putImageData(aImg, 0, 0);
  writeBumpCanvas(bumpCanvas, b32, size, bumpSize);
}

function generateGraniteTextures(nf, size = HI_TEX_SIZE, anisotropy = 8, bumpSize = size) {
  const { albedoCanvas, bumpCanvas } = createCanvasPair(size, bumpSize);
  paintGraniteTextures(nf, size, albedoCanvas, bumpCanvas, bumpSize);
  const albedo = finalizeTexture(albedoCanvas, true, anisotropy);
  const bump = finalizeTexture(bumpCanvas, false, anisotropy);
  return {
    albedo,
    bump,
    repaint: (nextNf) => {
      paintGraniteTextures(nextNf, size, albedoCanvas, bumpCanvas, bumpSize);
      albedo.userData.__canvasReleased = false;
      bump.userData.__canvasReleased = false;
    },
  };
}

/**
 * 3. 512×512（移动端 256×256）吉卜力柔和橄榄春绿草地
 */
function paintGrassTextures(nf, size, albedoCanvas, bumpCanvas, bumpSize = size) {
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const albedoCtx = albedoCanvas.getContext('2d');
  const aImg = albedoCtx.createImageData(size, size);
  const a32 = new Uint32Array(aImg.data.buffer);
  const b32 = new Uint32Array(size * size);
  const { f4, f8, f16 } = nf;

  const rowShift = size === 512 ? 9 : 8;
  const nfUpShift = size === 512 ? 0 : 1;

  let rng = 0x3579bd13;
  for (let y = 0; y < size; y++) {
    const rowOff = y << rowShift;
    const ny = y << nfUpShift;
    const nRow = ny << 9;
    const nRowShift = ((ny + 211) & TEX_MASK) << 9;
    for (let x = 0; x < size; x++) {
      const p = rowOff | x;
      const nx = x << nfUpShift;
      const np = nRow | nx;
      const np2 = nRowShift | ((nx + 137) & TEX_MASK);

      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const grain = ((rng & 0xffff) * 1.5259021896696422e-5 - 0.5) * 2.6;

      const meadow = f4[np2] * 0.62 + f8[np] * 0.38;
      const tuft = f16[np2] - 0.5;
      const dm = meadow - 0.5;
      const sunLift = meadow > 0.52 ? (meadow - 0.52) * 1.55 : 0;

      const rr = clampByte(108 + dm * 30 + sunLift * 36 + tuft * 10 + grain);
      const gg = clampByte(166 + dm * 26 + sunLift * 24 + tuft * 11 + grain);
      const bb = clampByte(98 + dm * 12 - sunLift * 4 + tuft * 6 + grain * 0.6);
      a32[p] = 0xff000000 | (bb << 16) | (gg << 8) | rr;

      const bv = clampByte(138 + tuft * 20 + grain * 1.1);
      b32[p] = 0xff000000 | (bv << 16) | (bv << 8) | bv;
    }
  }

  albedoCtx.putImageData(aImg, 0, 0);
  writeBumpCanvas(bumpCanvas, b32, size, bumpSize);
}

function generateGrassTextures(nf, size = TEX_SIZE, anisotropy = 8, bumpSize = size) {
  const { albedoCanvas, bumpCanvas } = createCanvasPair(size, bumpSize);
  paintGrassTextures(nf, size, albedoCanvas, bumpCanvas, bumpSize);
  const albedo = finalizeTexture(albedoCanvas, true, anisotropy);
  const bump = finalizeTexture(bumpCanvas, false, anisotropy);
  return {
    albedo,
    bump,
    repaint: (nextNf) => {
      paintGrassTextures(nextNf, size, albedoCanvas, bumpCanvas, bumpSize);
      albedo.userData.__canvasReleased = false;
      bump.userData.__canvasReleased = false;
    },
  };
}

/**
 * 4. 1024×1024（移动端 512×512）洁净温润拉丝建筑石材 / 动漫粉刷饰面
 */
function paintConcreteTextures(nf, size, albedoCanvas, bumpCanvas, bumpSize = size) {
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const albedoCtx = albedoCanvas.getContext('2d');
  const aImg = albedoCtx.createImageData(size, size);
  const a32 = new Uint32Array(aImg.data.buffer);
  const b32 = new Uint32Array(size * size);
  const { i4, i8, i16 } = nf;

  const rowShift = size === 1024 ? 10 : 9;
  const nfDownShift = size === 1024 ? 1 : 0;
  const panelShift = size === 1024 ? 8 : 7;
  const panelMask = (1 << panelShift) - 1;
  const jointW = size === 1024 ? 2 : 1;
  const edgeEnd = size === 1024 ? 10 : 5;

  const panelVar = new Int8Array(16);
  const panelWarm = new Int8Array(16);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const k = (r << 2) | c;
      panelVar[k] = ((fastCellHash(c, r, 311) - 0.5) * 5.5) | 0;
      panelWarm[k] = ((fastCellHash(c, r, 331) - 0.5) * 2.5) | 0;
    }
  }

  const JOINT_BUMP = 0xff747474;
  let rng = 0x2468ace1;
  for (let y = 0; y < size; y++) {
    const rowOff = y << rowShift;
    const nRow = (y >> nfDownShift) << 9;
    const pr = (y >> panelShift) << 2;
    const ly = y & panelMask;
    const isJointY = ly < jointW;
    const isHighlightY = ly === jointW;
    const softEdgeShadow = ly >= jointW && ly < edgeEnd ? -((edgeEnd - ly) >> (size === 1024 ? 2 : 1)) : 0;
    const brushY = (y & 3) === 0 ? -1 : 0;

    for (let x = 0; x < size; x++) {
      const p = rowOff | x;
      const np = nRow | (x >> nfDownShift);
      const lx = x & panelMask;

      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const u1 = ((rng & 15) - 8) >> 2;
      const u2 = (rng >>> 16) & 255;

      const v8 = i8[np];
      const v16 = i16[np];
      const wash = (i4[np] * 2 + v8 + (v16 >> 1)) >> 5;
      const fine = u1 + (u2 < 8 ? -4 : u2 > 246 ? 4 : 0);

      if (isJointY || lx < jointW) {
        const jl = 204 + (wash >> 1) + (fine >> 1);
        const rr = jl + 4 > 255 ? 255 : jl + 4;
        const gg = jl - 1 < 0 ? 0 : jl - 1;
        const bb = jl - 7 < 0 ? 0 : jl - 7;
        a32[p] = 0xff000000 | (bb << 16) | (gg << 8) | rr;
        b32[p] = JOINT_BUMP;
      } else {
        const k = pr | (x >> panelShift);
        const pv = panelVar[k];
        const pw = panelWarm[k];
        const hi = isHighlightY || lx === jointW ? 4 : 0;
        const common = pv + wash + fine + brushY + softEdgeShadow + hi;

        const rr = 232 + common + pw;
        const gg = 225 + common;
        const bb = 214 + common - pw;
        const rc = rr < 0 ? 0 : rr > 255 ? 255 : rr;
        const gc = gg < 0 ? 0 : gg > 255 ? 255 : gg;
        const bc = bb < 0 ? 0 : bb > 255 ? 255 : bb;
        a32[p] = 0xff000000 | (bc << 16) | (gc << 8) | rc;

        const bvRaw = 174 + ((v8 + v16) >> 4) + u1 + (hi > 0 ? 10 : 0);
        const bv = bvRaw < 0 ? 0 : bvRaw > 255 ? 255 : bvRaw;
        b32[p] = 0xff000000 | (bv << 16) | (bv << 8) | bv;
      }
    }
  }

  albedoCtx.putImageData(aImg, 0, 0);
  writeBumpCanvas(bumpCanvas, b32, size, bumpSize);
}

function generateConcreteTextures(nf, size = HI_TEX_SIZE, anisotropy = 8, bumpSize = size) {
  const { albedoCanvas, bumpCanvas } = createCanvasPair(size, bumpSize);
  paintConcreteTextures(nf, size, albedoCanvas, bumpCanvas, bumpSize);
  const albedo = finalizeTexture(albedoCanvas, true, anisotropy);
  const bump = finalizeTexture(bumpCanvas, false, anisotropy);
  return {
    albedo,
    bump,
    repaint: (nextNf) => {
      paintConcreteTextures(nextNf, size, albedoCanvas, bumpCanvas, bumpSize);
      albedo.userData.__canvasReleased = false;
      bump.userData.__canvasReleased = false;
    },
  };
}

/**
 * 5. 1024×1024（移动端 768×768 英雄漫反射 + 512×512 夜窗遮罩 + 256×256 凹凸）清透新海诚风岭南建筑立面（+ 4层×8开间灯火遮罩）
 */
function paintFacadeTextures(nf, size, albedoCanvas, bumpCanvas, maskCanvas, bumpSize = size, maskSize = size) {
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const albedoCtx = albedoCanvas.getContext('2d');

  const aImg = albedoCtx.createImageData(size, size);
  const a32 = new Uint32Array(aImg.data.buffer);
  const b32 = new Uint32Array(size * size);
  const m32 = new Uint32Array(size * size);
  const { i4, i8, i16 } = nf;

  const nfIdx = buildNoiseIndexMap(size);
  const floorH = Math.max(1, (size / 4) | 0);
  const bayW = Math.max(1, (size / 8) | 0);
  const s = size / 1024;
  const winLeft = (16 * s) | 0;
  const winRight = (112 * s) | 0;
  const winTop = (48 * s) | 0;
  const winBottom = (184 * s) | 0;
  const winW = winRight - winLeft;
  const winH = winBottom - winTop;
  const frameW = Math.max(2, (4 * s) | 0);
  const ledgeW = Math.max(2, (4 * s) | 0);
  const ledgeHiW = Math.max(1, (2 * s) | 0);
  const mullionLo = (62 * s) | 0;
  const mullionHi = size >= 1024 ? 65 : size >= 768 ? 49 : 32;
  const tileH = Math.max(8, (16 * s) | 0);
  const tileW = Math.max(16, (32 * s) | 0);
  const diagHalf = size >= 1024 ? 9 : size >= 768 ? 7 : 4;
  const whisperA0 = (6 * s) | 0;
  const whisperA1 = (18 * s) | 0;
  const whisperB0 = winBottom + whisperA0;
  const whisperB1 = winBottom + ((20 * s) | 0);
  const whisperShift = size >= 1024 ? 2 : 1;

  const floorIdxArr = new Uint8Array(size);
  const lyArr = new Uint16Array(size);
  const bayIdxArr = new Uint8Array(size);
  const lxArr = new Uint16Array(size);
  const tileRowOffArr = new Uint16Array(size);
  const tileColArr = new Uint8Array(size);
  const isTileMortarYArr = new Uint8Array(size);
  const isTileMortarXArr = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    const fl = Math.min(3, (i / floorH) | 0);
    floorIdxArr[i] = fl;
    lyArr[i] = i - fl * floorH;
    const by = Math.min(7, (i / bayW) | 0);
    bayIdxArr[i] = by;
    lxArr[i] = i - by * bayW;
    const tr = Math.min(63, (i / tileH) | 0);
    tileRowOffArr[i] = tr << 5;
    isTileMortarYArr[i] = (i - tr * tileH) === 0 ? 1 : 0;
    const tc = Math.min(31, (i / tileW) | 0);
    tileColArr[i] = tc;
    isTileMortarXArr[i] = (i - tc * tileW) === 0 ? 1 : 0;
  }

  const paneOcc = new Uint8Array(32);
  const paneTemp = new Uint8Array(32);
  const paneTint = new Int8Array(32);
  for (let f = 0; f < 4; f++) {
    for (let b = 0; b < 8; b++) {
      const k = (f << 3) | b;
      const pair = fastCellHash(b >> 1, f, 571);
      const single = fastCellHash(b, f, 577);
      paneOcc[k] = clampByte((pair * 0.50 + single * 0.50) * 255);
      paneTemp[k] = clampByte(fastCellHash(b, f, 593) * 255);
      paneTint[k] = ((fastCellHash(b, f, 547) - 0.5) * 12) | 0;
    }
  }

  // 细腻岭南条形瓷砖微格色差 LUT（柔和克制，清透如动画背景画）
  const tileToneLUT = new Int8Array(64 * 32);
  for (let tr = 0; tr < 64; tr++) {
    const trOff = tr << 5;
    for (let tc = 0; tc < 32; tc++) {
      tileToneLUT[trOff | tc] = ((fastCellHash(tc, tr, 641) - 0.5) * 5.0) | 0;
    }
  }

  const GLASS_BUMP = 0xff161616;
  const FRAME_BUMP = 0xff888888;
  const ZERO_MASK = 0xff000000;
  let rng = 0x579bdf24;

  for (let y = 0; y < size; y++) {
    const floorIdx = floorIdxArr[y];
    const ly = lyArr[y];
    const rowOff = y * size;
    const nRow = nfIdx[y] << 9;
    const floorBase = floorIdx << 3;

    const inWinY = ly >= winTop && ly < winBottom;
    const isLedgeLine = ly < ledgeW || (ly >= winBottom && ly < winBottom + ledgeW);
    const isLedgeHi =
      (ly >= ledgeW && ly < ledgeW + ledgeHiW) ||
      (ly >= winBottom + ledgeW && ly < winBottom + ledgeW + ledgeHiW);
    const isFrameY = inWinY && (ly < winTop + frameW || ly >= winBottom - frameW);

    const ny = inWinY ? (ly - winTop) / winH : 0;
    const soffitAO = ny < 0.14 ? 0.78 + (ny / 0.14) * 0.22 : 1.0;
    const skyR = ((92 + (1.0 - ny) * 44) * soffitAO) | 0;
    const skyG = ((134 + (1.0 - ny) * 48) * soffitAO) | 0;
    const skyB = ((178 + (1.0 - ny) * 50) * soffitAO) | 0;
    const diagCenterX = winLeft + (((ny * 0.7 + 0.14) * winW) | 0);
    const paneAlpha = ny < 0.05 ? 195 : ny > 0.95 ? 200 : 255;

    const tileRowOff = tileRowOffArr[y];
    const isTileMortarY = isTileMortarYArr[y] === 1;
    const whisperLedge = ly >= whisperA0 && ly < whisperA1 ? -((whisperA1 - ly) >> whisperShift) : 0;
    const whisperSill = ly >= whisperB0 && ly < whisperB1 ? -((whisperB1 - ly) >> whisperShift) : 0;
    const ledgeShade = whisperLedge < whisperSill ? whisperLedge : whisperSill;

    const bandShift = inWinY ? -2 : 4;
    const lineMod = isLedgeLine ? -15 : isLedgeHi ? 8 : 0;
    const lineBump = (isLedgeHi ? 16 : 0) + (isLedgeLine ? -30 : 0);

    for (let x = 0; x < size; x++) {
      const p = rowOff + x;
      const lx = lxArr[x];

      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const grain = ((rng & 7) - 4) >> 1;

      if (inWinY && lx >= winLeft && lx < winRight) {
        if (isFrameY || lx < winLeft + frameW || lx >= winRight - frameW || (lx >= mullionLo && lx <= mullionHi)) {
          const r = 116 + grain;
          const g = 126 + grain;
          const b = 142 + grain;
          a32[p] = 0xff000000 | (b << 16) | (g << 8) | r;
          b32[p] = FRAME_BUMP;
          m32[p] = ZERO_MASK;
        } else {
          const k = floorBase | bayIdxArr[x];
          const tv = paneTint[k];
          const diag = lx > diagCenterX - diagHalf && lx < diagCenterX + diagHalf ? 20 : 0;
          const r = skyR + tv + diag;
          const g = skyG + tv + diag;
          const b = skyB + tv + diag;
          const rc = r < 0 ? 0 : r > 255 ? 255 : r;
          const gc = g < 0 ? 0 : g > 255 ? 255 : g;
          const bc = b < 0 ? 0 : b > 255 ? 255 : b;
          a32[p] = 0xff000000 | (bc << 16) | (gc << 8) | rc;
          b32[p] = GLASS_BUMP;
          m32[p] = 0xff000000 | (paneTemp[k] << 16) | (paneOcc[k] << 8) | paneAlpha;
        }
      } else {
        const np = nRow | nfIdx[x];
        const isTileMortar = isTileMortarY || isTileMortarXArr[x] === 1;
        const mortarMod = isTileMortar && !isLedgeLine ? -8 : tileToneLUT[tileRowOff | tileColArr[x]];
        const wash = ((i4[np] * 2 + i8[np] + (i16[np] >> 1)) >> 5) + grain;

        const lum = 229 + wash + bandShift + lineMod + mortarMod + ledgeShade;
        const rr = lum + 9 < 0 ? 0 : lum + 9 > 255 ? 255 : lum + 9;
        const gg = lum - 4 < 0 ? 0 : lum - 4 > 255 ? 255 : lum - 4;
        const bb = lum - 21 < 0 ? 0 : lum - 21 > 255 ? 255 : lum - 21;
        a32[p] = 0xff000000 | (bb << 16) | (gg << 8) | rr;

        const wbRaw = 208 + lineBump + (isTileMortar ? -20 : 0) + grain;
        const wb = wbRaw < 0 ? 0 : wbRaw > 255 ? 255 : wbRaw;
        b32[p] = 0xff000000 | (wb << 16) | (wb << 8) | wb;
        m32[p] = ZERO_MASK;
      }
    }
  }

  albedoCtx.putImageData(aImg, 0, 0);
  writeBumpCanvas(bumpCanvas, b32, size, bumpSize);
  writeMaskCanvas(maskCanvas, m32, size, maskSize);
}

function generateFacadeTextures(nf, size = HI_TEX_SIZE, anisotropy = 8, bumpSize = size, maskSize = size) {
  const { albedoCanvas, bumpCanvas } = createCanvasPair(size, bumpSize);
  const maskCanvas = createCanvasElement(maskSize);
  paintFacadeTextures(nf, size, albedoCanvas, bumpCanvas, maskCanvas, bumpSize, maskSize);
  const albedo = finalizeTexture(albedoCanvas, true, anisotropy);
  const bump = finalizeTexture(bumpCanvas, false, anisotropy);
  const nightWindowMask = finalizeTexture(maskCanvas, false, anisotropy);
  return {
    albedo,
    bump,
    nightWindowMask,
    repaint: (nextNf) => {
      paintFacadeTextures(nextNf, size, albedoCanvas, bumpCanvas, maskCanvas, bumpSize, maskSize);
      albedo.userData.__canvasReleased = false;
      bump.userData.__canvasReleased = false;
      nightWindowMask.userData.__canvasReleased = false;
    },
  };
}

/**
 * 6. 512×512（移动端 256×256）三渲二屋瓦微肌理
 */
function paintRooftileTextures(nf, size, albedoCanvas, bumpCanvas, bumpSize = size) {
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const albedoCtx = albedoCanvas.getContext('2d');
  const aImg = albedoCtx.createImageData(size, size);
  const a32 = new Uint32Array(aImg.data.buffer);
  const b32 = new Uint32Array(size * size);
  const { f8 } = nf;

  const isStd = size === 512;
  const rowShift = isStd ? 9 : 8;
  const nfUpShift = isStd ? 0 : 1;
  const courseShift = isStd ? 6 : 5;
  const courseSize = 1 << courseShift;
  const courseMask = courseSize - 1;
  const tileShift = isStd ? 5 : 4;
  const tileSize = 1 << tileShift;
  const tileMask = tileSize - 1;

  const archLUT = new Float32Array(tileSize);
  for (let i = 0; i < tileSize; i++) archLUT[i] = Math.sin((i / tileSize) * Math.PI);

  const tileVarTable = new Float32Array(128);
  for (let c = 0; c < 8; c++) {
    for (let r = 0; r < 16; r++) {
      tileVarTable[(c << 4) | r] = (fastCellHash(r, c, 617) - 0.5) * 11.0;
    }
  }

  for (let y = 0; y < size; y++) {
    const course = y >> courseShift;
    const ny = (y & courseMask) / courseSize;
    const overlapShadow = ny < 0.14 ? 0.72 + (ny / 0.14) * 0.28 : 1.0;
    const rowOff = y << rowShift;
    const nRowShift = (((y << nfUpShift) + 53) & TEX_MASK) << 9;
    const courseBase = course << 4;

    for (let x = 0; x < size; x++) {
      const p = rowOff | x;
      const np2 = nRowShift | (((x << nfUpShift) + 191) & TEX_MASK);
      const arch = archLUT[x & tileMask];
      const tv = tileVarTable[courseBase | (x >> tileShift)];
      const wash = (f8[np2] - 0.5) * 9.0;

      const lum = (176 + arch * 30 + tv + wash) * overlapShadow;
      const rr = clampByte(lum + 5);
      const gg = clampByte(lum);
      const bb = clampByte(lum - 4);
      a32[p] = 0xff000000 | (bb << 16) | (gg << 8) | rr;

      const bv = clampByte((80 + arch * 140) * overlapShadow);
      b32[p] = 0xff000000 | (bv << 16) | (bv << 8) | bv;
    }
  }

  albedoCtx.putImageData(aImg, 0, 0);
  writeBumpCanvas(bumpCanvas, b32, size, bumpSize);
}

function generateRooftileTextures(nf, size = TEX_SIZE, anisotropy = 8, bumpSize = size) {
  const { albedoCanvas, bumpCanvas } = createCanvasPair(size, bumpSize);
  paintRooftileTextures(nf, size, albedoCanvas, bumpCanvas, bumpSize);
  const albedo = finalizeTexture(albedoCanvas, true, anisotropy);
  const bump = finalizeTexture(bumpCanvas, false, anisotropy);
  return {
    albedo,
    bump,
    repaint: (nextNf) => {
      paintRooftileTextures(nextNf, size, albedoCanvas, bumpCanvas, bumpSize);
      albedo.userData.__canvasReleased = false;
      bump.userData.__canvasReleased = false;
    },
  };
}

/**
 * 7. 512×512（移动端 256×256）三渲二暖砂岩条石砌筑
 */
function paintStoneTextures(nf, size, albedoCanvas, bumpCanvas, bumpSize = size) {
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const albedoCtx = albedoCanvas.getContext('2d');
  const aImg = albedoCtx.createImageData(size, size);
  const a32 = new Uint32Array(aImg.data.buffer);
  const b32 = new Uint32Array(size * size);
  const { f4, f8 } = nf;

  const isStd = size === 512;
  const rowShift = isStd ? 9 : 8;
  const sizeMask = size - 1;
  const nfUpShift = isStd ? 0 : 1;
  const courseShift = isStd ? 6 : 5;
  const courseMask = (1 << courseShift) - 1;
  const blockShift = isStd ? 7 : 6;
  const blockMask = (1 << blockShift) - 1;
  const seamW = isStd ? 2 : 1;
  const staggerStep = isStd ? 48 : 24;

  const blockTone = new Float32Array(32);
  for (let c = 0; c < 8; c++) {
    for (let b = 0; b < 4; b++) {
      blockTone[(c << 2) | b] = (fastCellHash(b, c, 719) - 0.5) * 14.0;
    }
  }

  const SEAM_BUMP = 0xff686868;
  let rng = 0x79bdf135;
  for (let y = 0; y < size; y++) {
    const course = y >> courseShift;
    const ly = y & courseMask;
    const stagger = (course * staggerStep) & sizeMask;
    const rowOff = y << rowShift;
    const ny = y << nfUpShift;
    const nRow = ny << 9;
    const nRowShift = ((ny + 389) & TEX_MASK) << 9;
    const seamY = ly < seamW;
    const courseBase = course << 2;

    for (let x = 0; x < size; x++) {
      const p = rowOff | x;
      const nx = x << nfUpShift;
      const np = nRow | nx;
      const np2 = nRowShift | ((nx + 271) & TEX_MASK);

      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const grain = ((rng & 0xffff) * 1.5259021896696422e-5 - 0.5) * 5.0;

      const sx = (x + stagger) & sizeMask;
      const lx = sx & blockMask;
      const wash = (f4[np2] * 0.6 + f8[np] * 0.4 - 0.5) * 10.0;

      if (seamY || lx < seamW) {
        const m = 166 + wash * 0.5 + grain;
        const rr = clampByte(m + 4);
        const gg = clampByte(m - 2);
        const bb = clampByte(m - 10);
        a32[p] = 0xff000000 | (bb << 16) | (gg << 8) | rr;
        b32[p] = SEAM_BUMP;
      } else {
        const k = courseBase | (sx >> blockShift);
        const lum = 212 + blockTone[k] + wash + grain;
        const rr = clampByte(lum + 10);
        const gg = clampByte(lum - 4);
        const bb = clampByte(lum - 24);
        a32[p] = 0xff000000 | (bb << 16) | (gg << 8) | rr;

        const sb = clampByte(184 + wash * 1.2 + grain * 1.4);
        b32[p] = 0xff000000 | (sb << 16) | (sb << 8) | sb;
      }
    }
  }

  albedoCtx.putImageData(aImg, 0, 0);
  writeBumpCanvas(bumpCanvas, b32, size, bumpSize);
}

function generateStoneTextures(nf, size = TEX_SIZE, anisotropy = 8, bumpSize = size) {
  const { albedoCanvas, bumpCanvas } = createCanvasPair(size, bumpSize);
  paintStoneTextures(nf, size, albedoCanvas, bumpCanvas, bumpSize);
  const albedo = finalizeTexture(albedoCanvas, true, anisotropy);
  const bump = finalizeTexture(bumpCanvas, false, anisotropy);
  return {
    albedo,
    bump,
    repaint: (nextNf) => {
      paintStoneTextures(nextNf, size, albedoCanvas, bumpCanvas, bumpSize);
      albedo.userData.__canvasReleased = false;
      bump.userData.__canvasReleased = false;
    },
  };
}

let _activeReadyPromise = Promise.resolve({ loaded: 0, failed: 0, total: 0 });
let _mobileHybridOverride = false;

export function setUrbanPBRMobileHybrid(enabled) {
  _mobileHybridOverride = Boolean(enabled);
  return _mobileHybridOverride;
}

/**
 * 模块级便捷导出：确认三渲二纹理集已秒级就绪（本地同步生成，零网络等待）。
 */
export function whenTexturesReady() {
  return _activeReadyPromise;
}

/**
 * 创建整套清透新海诚风都市三渲二纹理集：
 * - PC high/balanced：主漫反射+凹凸 1024²，辅助 512²（100% 比特无损）；
 * - 移动端混合高清（isMobileTex）：三大主角可见漫反射（asphalt/granite/facade）升级 768² + 其余漫反射/夜窗遮罩 512² + 全部 *Bump 256² + 8× 各向异性；
 * - 静态程序纹理上传 GPU 后自动通过 onUpdate 置 canvas.width=0/height=0 释放源 IOSurface，CPU 常驻成本为 0。
 */
export function createUrbanPBRTextureSet(options = {}) {
  const qualityTier =
    typeof options?.qualityTier === 'string' ? options.qualityTier.trim().toLowerCase() : 'high';
  const isMobileTex =
    qualityTier === 'mobile' || options?.mobileHybrid === true || _mobileHybridOverride === true;
  const heroDiffuseSize = isMobileTex ? 768 : HI_TEX_SIZE;
  const hiSize = isMobileTex ? 512 : HI_TEX_SIZE;
  const loSize = isMobileTex ? 512 : TEX_SIZE;
  const hiBumpSize = isMobileTex ? 256 : hiSize;
  const loBumpSize = isMobileTex ? 256 : loSize;
  const facadeMaskSize = isMobileTex ? 512 : HI_TEX_SIZE;
  const initialAnisotropy = Number.isFinite(options?.anisotropy)
    ? options.anisotropy
    : isMobileTex
      ? 8
      : qualityTier === 'balanced'
        ? 4
        : 8;

  if (typeof document === 'undefined') {
    const textures = {
      asphalt: null,
      asphaltBump: null,
      granite: null,
      graniteBump: null,
      grass: null,
      grassBump: null,
      concrete: null,
      concreteBump: null,
      facade: null,
      facadeBump: null,
      nightWindowMask: null,
      rooftile: null,
      rooftileBump: null,
      stone: null,
      stoneBump: null,
    };
    const ready = Promise.resolve({ loaded: 0, failed: 0, total: 0 });
    _activeReadyPromise = ready;
    return {
      textures,
      ready,
      whenTexturesReady: () => ready,
      ensurePopulated() {},
      rebuild() {},
      dispose() {},
    };
  }

  const nf = buildSharedNoiseFields();
  const asphalt = generateAsphaltTextures(nf, heroDiffuseSize, initialAnisotropy, hiBumpSize);
  const granite = generateGraniteTextures(nf, heroDiffuseSize, initialAnisotropy, hiBumpSize);
  const grass = generateGrassTextures(nf, loSize, initialAnisotropy, loBumpSize);
  const concrete = generateConcreteTextures(nf, hiSize, initialAnisotropy, hiBumpSize);
  const facade = generateFacadeTextures(nf, heroDiffuseSize, initialAnisotropy, hiBumpSize, facadeMaskSize);
  const rooftile = generateRooftileTextures(nf, loSize, initialAnisotropy, loBumpSize);
  const stone = generateStoneTextures(nf, loSize, initialAnisotropy, loBumpSize);
  const packs = [asphalt, granite, grass, concrete, facade, rooftile, stone];

  const textures = {
    asphalt: asphalt.albedo,
    asphaltBump: asphalt.bump,
    granite: granite.albedo,
    graniteBump: granite.bump,
    grass: grass.albedo,
    grassBump: grass.bump,
    concrete: concrete.albedo,
    concreteBump: concrete.bump,
    facade: facade.albedo,
    facadeBump: facade.bump,
    nightWindowMask: facade.nightWindowMask,
    rooftile: rooftile.albedo,
    rooftileBump: rooftile.bump,
    stone: stone.albedo,
    stoneBump: stone.bump,
  };
  const texList = Object.values(textures);

  const total = texList.length;
  const ready = Promise.resolve({ loaded: total, failed: 0, total });
  _activeReadyPromise = ready;

  let disposed = false;

  const hasReleasedCanvases = () => {
    for (let i = 0; i < texList.length; i++) {
      const t = texList[i];
      if (t && (t.userData?.__canvasReleased || (t.image && (t.image.width === 0 || t.image.height === 0)))) {
        return true;
      }
    }
    return false;
  };

  const ensurePopulated = (markNeedsUpdate = false, opts = {}) => {
    if (disposed) return;
    const anyReleased = hasReleasedCanvases();
    if (!anyReleased && !markNeedsUpdate) return;
    // 运行期自动降级/各向异性调整若遇到已释放源 Canvas，直接跳过同步 9.7M 像素重绘，避免主线程秒级卡死（仅 context-restore 的 rebuild 才强行重绘）
    if (anyReleased && !markNeedsUpdate && opts?.skipIfReleased !== false) {
      return;
    }
    const nextNf = buildSharedNoiseFields();
    for (let i = 0; i < packs.length; i++) {
      packs[i].repaint(nextNf);
    }
    if (markNeedsUpdate) {
      for (let i = 0; i < texList.length; i++) {
        if (texList[i]) texList[i].needsUpdate = true;
      }
    }
  };

  const rebuild = () => {
    ensurePopulated(true);
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (let i = 0; i < texList.length; i++) {
      const tex = texList[i];
      if (!tex) continue;
      tex.userData.__disposed = true;
      if (tex.image && typeof tex.image === 'object' && 'width' in tex.image) {
        tex.image.width = 0;
        tex.image.height = 0;
      }
      if (typeof tex.dispose === 'function') {
        tex.dispose();
      }
    }
  };

  return {
    textures,
    ready,
    whenTexturesReady: () => ready,
    hasReleasedCanvases,
    ensurePopulated,
    rebuild,
    dispose,
  };
}
