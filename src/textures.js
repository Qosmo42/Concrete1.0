import * as THREE from 'three';

/**
 * 确定性伪随机数生成器，确保每次加载都呈现精心调校过的饱满北欧冷杉松枝与树皮纹理
 */
function createSeededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * 程序化生成 1024×1024 高精细北欧冷杉松枝双贴图：
 * - map：三层纵深真实针叶（底层深墨绿影针 -> 中层经典冷杉蓝绿 -> 表层带蜡质光泽的新绿针叶 + 枝梢自然团簇落霜）
 * - detailMap：R/G 通道记录针叶凹凸法线偏移，B 通道记录蜡质高光与雪霜结晶掩膜，使着色器能呈现逼真的松针微观立体感
 */
export function createPineFrondTextures() {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const detailCanvas = document.createElement('canvas');
  detailCanvas.width = size;
  detailCanvas.height = size;
  const dctx = detailCanvas.getContext('2d');
  // 默认平法线 (0.5, 0.5) + 低雪霜 (0.0)
  dctx.fillStyle = 'rgb(128, 128, 18)';
  dctx.fillRect(0, 0, size, size);

  const rand = createSeededRandom(20261220);
  const cx = size * 0.5;
  const baseY = size * 0.96;

  // 辅助绘制带木质纹理的真实冷杉枝干与密排立体针叶
  const drawShoot = (x0, y0, angle, length, width, depthFactor, isMain) => {
    const x1 = x0 + Math.cos(angle) * length;
    const y1 = y0 + Math.sin(angle) * length;
    const ctrlX = (x0 + x1) * 0.5 + Math.cos(angle + Math.PI * 0.5) * length * 0.03 * (rand() - 0.5);
    const ctrlY = (y0 + y1) * 0.5 + Math.sin(angle + Math.PI * 0.5) * length * 0.03 * (rand() - 0.5);

    const samplePoint = (t) => {
      const omt = 1 - t;
      return {
        x: omt * omt * x0 + 2 * omt * t * ctrlX + t * t * x1,
        y: omt * omt * y0 + 2 * omt * t * ctrlY + t * t * y1,
      };
    };

    // 1) 木质棕褐枝茎（深影底边 + 暖棕高光筋）
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(34, 20, 11, 0.96)';
    ctx.lineWidth = Math.max(3.2, (isMain ? 11.5 : 7.5) * depthFactor);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(ctrlX, ctrlY, x1, y1);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(72, 45, 25, 0.58)';
    ctx.lineWidth = Math.max(1.5, (isMain ? 4.2 : 2.6) * depthFactor);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(ctrlX, ctrlY, x1, y1);
    ctx.stroke();

    // 2) 分三层纵深绘制密集冷杉针叶：阴影底针(pass 0) -> 主体蓝绿冷杉(pass 1) -> 顶层蜡质翠针与薄霜(pass 2)
    const passes = [
      { density: 0.34, lenScale: 1.06, widthScale: 1.22, dark: 0.58, frostChance: 0.0, wax: 30 },
      { density: 0.44, lenScale: 0.96, widthScale: 1.0, dark: 0.88, frostChance: 0.08, wax: 75 },
      { density: 0.30, lenScale: 0.84, widthScale: 0.82, dark: 1.12, frostChance: 0.34, wax: 130 },
    ];

    for (let passIdx = 0; passIdx < passes.length; passIdx++) {
      const pass = passes[passIdx];
      const pairs = Math.floor(length * pass.density);

      for (let i = 0; i <= pairs; i++) {
        const t = i / Math.max(1, pairs);
        const pt = samplePoint(t);
        const taper = Math.sin(Math.pow(t, 0.62) * Math.PI * 0.94) * 0.86 + 0.14;
        const needleLen = width * taper * pass.lenScale * (0.82 + rand() * 0.36);

        for (let side = -1; side <= 1; side += 2) {
          // 真实冷杉针叶向枝梢前倾并微微外展
          const spread = side * (0.34 + (1 - t) * 0.48 + (rand() - 0.5) * 0.18);
          const nAng = angle + spread;
          const midBend = (rand() - 0.5) * 0.14;
          const mx = pt.x + Math.cos(nAng + midBend) * needleLen * 0.55;
          const my = pt.y + Math.sin(nAng + midBend) * needleLen * 0.55;
          const nx = pt.x + Math.cos(nAng) * needleLen;
          const ny = pt.y + Math.sin(nAng) * needleLen;

          // 经典北欧蓝杉与云杉层次绿（饱满沉稳，微带冷杉银蓝气息）
          const rBase = Math.min(255, Math.floor((8 + t * 14 + rand() * 7) * pass.dark));
          const gBase = Math.min(255, Math.floor((36 + t * 42 + depthFactor * 16 + rand() * 14) * pass.dark));
          const bBase = Math.min(255, Math.floor((22 + t * 24 + rand() * 12) * pass.dark));

          const grad = ctx.createLinearGradient(pt.x, pt.y, nx, ny);
          grad.addColorStop(0, `rgba(${Math.floor(rBase * 0.68)}, ${Math.floor(gBase * 0.72)}, ${Math.floor(bBase * 0.72)}, 0.99)`);
          grad.addColorStop(0.68, `rgba(${rBase + 10}, ${gBase + 24}, ${bBase + 14}, 0.97)`);

          const isFrosted = t > 0.54 && rand() < pass.frostChance;
          if (isFrosted) {
            grad.addColorStop(0.84, 'rgba(205, 226, 245, 0.95)');
            grad.addColorStop(1, 'rgba(238, 247, 255, 0.96)');
          } else {
            grad.addColorStop(1, `rgba(${rBase + 18}, ${gBase + 38}, ${bBase + 18}, 0.88)`);
          }

          const lw = Math.max(2.0, 4.8 * (1 - t * 0.28) * depthFactor * pass.widthScale);
          ctx.strokeStyle = grad;
          ctx.lineWidth = lw;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y);
          ctx.quadraticCurveTo(mx, my, nx, ny);
          ctx.stroke();

          // 同步写入针叶法线方向与蜡质/霜雪通道到 detailMap
          const nxEnc = Math.max(0, Math.min(255, Math.round(128 + Math.cos(nAng) * 90)));
          const nyEnc = Math.max(0, Math.min(255, Math.round(128 + Math.sin(nAng) * 90)));
          const bEnc = isFrosted ? 245 : Math.min(180, pass.wax + Math.floor(t * 45));
          dctx.strokeStyle = `rgb(${nxEnc}, ${nyEnc}, ${bEnc})`;
          dctx.lineWidth = lw * 0.92;
          dctx.beginPath();
          dctx.moveTo(pt.x, pt.y);
          dctx.quadraticCurveTo(mx, my, nx, ny);
          dctx.stroke();
        }
      }
    }
  };

  const up = -Math.PI * 0.5;
  // 底部饱满侧枝
  drawShoot(cx, baseY - 20, up - 0.68, size * 0.46, 86, 0.78, false);
  drawShoot(cx, baseY - 20, up + 0.68, size * 0.46, 86, 0.78, false);
  // 中下层展翼侧枝
  drawShoot(cx, baseY - 90, up - 0.46, size * 0.62, 98, 0.88, false);
  drawShoot(cx, baseY - 90, up + 0.46, size * 0.62, 98, 0.88, false);
  // 中上层细密分叉小枝
  drawShoot(cx, baseY - 220, up - 0.30, size * 0.52, 82, 0.92, false);
  drawShoot(cx, baseY - 220, up + 0.30, size * 0.52, 82, 0.92, false);
  // 中心主枝（最饱满挺拔）
  drawShoot(cx, baseY - 12, up, size * 0.88, 114, 1.0, true);

  // 真实自然团簇状梢头积雪（柔边细碎冰晶，绝不生硬画圆点）
  for (let i = 0; i < 48; i++) {
    const t = rand();
    const sx = cx + (rand() - 0.5) * size * (0.20 + (1 - t) * 0.40);
    const sy = size * (0.10 + t * 0.34);
    const rx = 5 + rand() * 14;
    const ry = 3 + rand() * 7;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rx);
    g.addColorStop(0, 'rgba(242, 249, 255, 0.46)');
    g.addColorStop(0.6, 'rgba(220, 238, 255, 0.22)');
    g.addColorStop(1, 'rgba(210, 232, 255, 0.0)');
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate((rand() - 0.5) * 0.8);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const dg = dctx.createRadialGradient(sx, sy, 0, sx, sy, rx);
    dg.addColorStop(0, 'rgba(136, 175, 255, 0.55)');
    dg.addColorStop(1, 'rgba(128, 128, 255, 0.0)');
    dctx.fillStyle = dg;
    dctx.beginPath();
    dctx.arc(sx, sy, rx, 0, Math.PI * 2);
    dctx.fill();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;

  const detailMap = new THREE.CanvasTexture(detailCanvas);
  detailMap.colorSpace = THREE.NoColorSpace;
  detailMap.anisotropy = 4;
  detailMap.needsUpdate = true;

  return { map, detailMap };
}

/** 兼容旧导出名 */
export function createPineFrondTexture() {
  return createPineFrondTextures().map;
}

/**
 * 程序化真实冷杉树皮贴图 + 凹凸贴图（纵向裂纹、暖棕木纹与暗影沟壑）
 */
export function createBarkTextures() {
  const w = 512;
  const h = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d');

  const rand = createSeededRandom(88421);

  ctx.fillStyle = '#331e12';
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#606060';
  bctx.fillRect(0, 0, w, h);

  // 纵向树皮鳞片与沟壑
  for (let i = 0; i < 360; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const rw = 4 + rand() * 14;
    const rh = 24 + rand() * 88;
    const bright = rand();

    const r = Math.floor(38 + bright * 46);
    const g = Math.floor(22 + bright * 28);
    const b = Math.floor(13 + bright * 16);
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.42 + rand() * 0.45})`;
    ctx.fillRect(x, y, rw, rh);

    // 深色竖直树皮裂隙
    ctx.fillStyle = 'rgba(14, 7, 4, 0.55)';
    ctx.fillRect(x - 1.5, y, 2.2, rh);

    const bv = Math.floor(75 + bright * 155);
    bctx.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.65)`;
    bctx.fillRect(x, y, rw, rh);
    bctx.fillStyle = 'rgba(18, 18, 18, 0.8)';
    bctx.fillRect(x - 1.5, y, 2.5, rh);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 4);
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 4);
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/**
 * 程序化写实白桦树皮贴图（银白纸质树皮 + 深褐横向皮孔纹 + 树根暗影苔痕），用于周边非圣诞树林木
 */
export function createBirchBarkTexture() {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rand = createSeededRandom(55129);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#dde4ec');
  grad.addColorStop(0.75, '#cad2dc');
  grad.addColorStop(1, '#58524c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 白桦特有的横向暗色皮孔与剥皮纹
  for (let i = 0; i < 160; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const lw = 14 + rand() * 52;
    const lh = 2 + rand() * 5;
    ctx.fillStyle = rand() < 0.7 ? 'rgba(42, 38, 36, 0.72)' : 'rgba(92, 76, 62, 0.55)';
    ctx.fillRect(x, y, lw, lh);
  }
  for (let i = 0; i < 36; i++) {
    const x = rand() * w;
    const y = h * (0.68 + rand() * 0.32);
    ctx.fillStyle = 'rgba(28, 24, 22, 0.65)';
    ctx.fillRect(x, y, 8 + rand() * 24, 16 + rand() * 34);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 精致纤细的树顶星冠微光星环贴图（克制精致，不喧宾夺主）
 */
export function createMagicCircleTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(255, 224, 150, 0.88)';
  ctx.shadowColor = 'rgba(255, 195, 92, 0.8)';
  ctx.shadowBlur = 8;

  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(cx, cy, 206, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(cx, cy, 188, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const inner = i % 2 === 0 ? 178 : 190;
    const outer = i % 2 === 0 ? 214 : 204;
    ctx.lineWidth = i % 2 === 0 ? 1.8 : 1.0;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
