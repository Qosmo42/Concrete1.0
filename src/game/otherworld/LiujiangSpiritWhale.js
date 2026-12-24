import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 百里柳江 · 星海灵体发光巨鲸（LiujiangSpiritWhale — 118m 东方奇幻 × 新海诚三渲二灵体座头鲸）
 *
 * - 纯程序化解剖学参数放样（零方块 / 零球体拼接 / 零外部资产 / 零动态光源）：
 *   * 72 环 × 28 径向分段流线座头鲸主体（微平吻冠、饱满咽喉腹褶、背脊峰鳍、纤细尾柄）
 *   * 35m 翼展双侧新月镰刀尾鳍（中央尾缺口 + 翼型截面）
 *   * 单侧 32m 翼展座头鲸长胸鳍（前缘结节波浪 + 轻盈翼型弧度）
 *   * 双侧胸鳍尖 & 尾鳍尖流光星纱缎带（与摆尾/振翅 GLSL 顶点位移严格同源，零脱节）
 * - 三层灵体视觉：
 *   1) InnerBody（NormalBlending 透明星蓝深邃内体 + 炽亮青白/薰衣草/暖金菲涅尔边缘光 + 流动星轨脉络 + 腹部发光褶纹 + 内嵌星尘 + 琥珀青金双眸）
 *   2) OuterAura + SilkVeils（AdditiveBlending 轻盈青蓝/紫荆紫气韵光晕与飘逸星纱尾带）
 *   3) Starlight Bubble Trail（1 个 InstancedMesh × 260 颗世界空间星光灵泡尾迹）
 * - 沿百里柳江深水闭合样条优雅巡航（~115s/圈），飞越风情港、1802 落地窗正前方、文惠桥双红拱上方（y=44m 零穿模）、金沙角与窑埠古镇。
 */

const BODY_SPINE_RINGS = 72;
const BODY_RADIAL_SEGS = 28;
const BODY_NOSE_Z = 56.0;
const BODY_TAIL_SPAN = 104.0; // s=0 -> +56m, s=1 -> -48m (fluke tips reach -62m => ~118m total)
const LAP_DURATION_SEC = 115.0;
const TRAIL_COUNT = 260;

// 闭合 11 航点百里柳江深水环线（以 [-100,22,625] 为起点，使弧长参数 phase=0.20 精准位于 1802 落地窗正前方驶向文惠桥！）
const WHALE_WAYPOINTS_BASE = Object.freeze([
  [-100, 22, 625],
  [-460, 24, 620],
  [-260, 18, 565], // 风情港音乐喷泉上空
  [-50, 26, 545],  // 1802 落地窗正前方江面（phase ≈ 0.20）
  [165, 44, 515],  // 优雅飞跃文惠桥双红拱上方（y=44m，零穿模）
  [380, 22, 360],
  [630, 16, 40],   // 金沙角低空滑翔，倒映百里柳江
  [755, 24, -340], // 窑埠古镇江面
  [680, 34, -560],
  [540, 30, 210],
  [260, 32, 575],
]);

function smoothstep(e0, e1, x) {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** 构造带 aSpineS / aFinSpan / aRibbonT / uv / normal 属性的解剖学座头鲸主体放样几何 */
function buildWhaleBodyGeometry() {
  const rings = BODY_SPINE_RINGS;
  const segs = BODY_RADIAL_SEGS;
  const ringStride = segs + 1;
  const vertCount = (rings + 1) * ringStride;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const spineSAttr = new Float32Array(vertCount);
  const finSpanAttr = new Float32Array(vertCount);
  const ribbonTAttr = new Float32Array(vertCount);
  const indices = [];

  for (let i = 0; i <= rings; i++) {
    const s = i / rings; // 0 = 吻端 (+56m), 1 = 尾柄末端 (-48m)
    const z = BODY_NOSE_Z - s * BODY_TAIL_SPAN;

    // 1) 水平半宽 rx(s)：饱满圆润座头鲸 U 形宽吻 -> 宽阔肩胸 -> 优雅收窄为侧扁肌肉尾柄
    let rx;
    if (s < 0.002) {
      rx = 0.04;
    } else if (s < 0.30) {
      const k = s / 0.30;
      rx = 9.8 * Math.pow(Math.sin(k * Math.PI * 0.5), 0.48);
    } else if (s < 0.88) {
      const k = (s - 0.30) / 0.58;
      rx = THREE.MathUtils.lerp(9.8, 1.55, Math.pow(k, 1.22));
    } else {
      const k = (s - 0.88) / 0.12;
      rx = THREE.MathUtils.lerp(1.55, 0.22, smoothstep(0, 1, k));
    }

    // 2) 背部高度 ryTop(s)：宽平圆吻冠 -> 饱满额隆 -> 优雅背部 -> s=0.58 背鳍峰 -> 细长尾柄
    let ryTop;
    if (s < 0.002) {
      ryTop = 0.04;
    } else if (s < 0.28) {
      const k = s / 0.28;
      ryTop = 7.4 * Math.pow(Math.sin(k * Math.PI * 0.5), 0.56);
    } else if (s < 0.88) {
      const k = (s - 0.28) / 0.60;
      ryTop = THREE.MathUtils.lerp(7.4, 2.15, Math.pow(k, 1.05));
    } else {
      const k = (s - 0.88) / 0.12;
      ryTop = THREE.MathUtils.lerp(2.15, 0.24, smoothstep(0, 1, k));
    }

    // 3) 腹部深度 ryBot(s)：厚实圆润下颌 + 座头鲸标志性饱满咽喉囊 -> 流线收腹
    let ryBot;
    if (s < 0.002) {
      ryBot = 0.04;
    } else if (s < 0.27) {
      const k = s / 0.27;
      ryBot = 9.6 * Math.pow(Math.sin(k * Math.PI * 0.5), 0.48);
    } else if (s < 0.88) {
      const k = (s - 0.27) / 0.61;
      ryBot = THREE.MathUtils.lerp(9.6, 1.85, Math.pow(k, 1.18));
    } else {
      const k = (s - 0.88) / 0.12;
      ryBot = THREE.MathUtils.lerp(1.85, 0.22, smoothstep(0, 1, k));
    }

    // 4) 优雅背脊自然弧度 yCenter(s)
    const yCenter =
      Math.sin(s * Math.PI) * -0.45 +
      (1.0 - smoothstep(0.0, 0.22, s)) * 1.15 +
      smoothstep(0.65, 0.95, s) * 0.75;

    // 5) s = 0.53..0.66 座头鲸微弯镰刀背鳍峰（平滑融入背部中线）
    const dorsalEnv = Math.exp(-Math.pow((s - 0.585) / 0.048, 2));
    const dorsalSweep = Math.exp(-Math.pow((s - 0.615) / 0.028, 2)) * 0.55;
    const dorsalHeight = (dorsalEnv * 3.1 + dorsalSweep * 1.45);

    // 6) 尾柄上下龙骨微棱（s = 0.65..0.89，增强游动体态力量感）
    const keelEnv = smoothstep(0.60, 0.74, s) * (1.0 - smoothstep(0.86, 0.96, s));

    // 7) 吻部前端微微扁平特征（座头鲸标志性宽扁吻冠）
    const rostrumFlat = (1.0 - smoothstep(0.04, 0.24, s)) * smoothstep(0.0, 0.04, s);

    // 8) 咽喉腹褶微浮雕（s = 0.06..0.44）
    const pleatEnv = smoothstep(0.04, 0.12, s) * (1.0 - smoothstep(0.36, 0.48, s));

    for (let j = 0; j <= segs; j++) {
      const vFrac = j / segs;
      const theta = vFrac * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      let x = cosT * rx;
      let y = yCenter + (sinT >= 0 ? sinT * ryTop : sinT * ryBot);

      // 吻冠略微平坦化 + 细微座头鲸结节感
      if (sinT > 0.25 && rostrumFlat > 0.01) {
        const crownMask = Math.pow(sinT, 2.0);
        y -= rostrumFlat * crownMask * 1.15;
      }

      // 下颌与咽喉柔和腹褶波纹
      if (sinT < -0.15 && pleatEnv > 0.01) {
        const bellyMask = Math.pow(-sinT, 1.4);
        const pleats = Math.cos(cosT * 14.0) * 0.22 * pleatEnv * bellyMask;
        y -= pleats;
        x *= 1.0 + 0.025 * Math.cos(cosT * 14.0) * pleatEnv * bellyMask;
      }

      // 背脊镰刀背鳍峰（集中于背部中线 sinT -> +1, |cosT| -> 0）
      if (sinT > 0.65 && dorsalHeight > 0.02) {
        const ridgeSharp = Math.pow(Math.max(0, 1.0 - Math.abs(cosT) / 0.34), 2.2) * smoothstep(0.65, 0.98, sinT);
        y += dorsalHeight * ridgeSharp;
      }

      // 尾柄上下龙骨
      if (keelEnv > 0.01 && Math.abs(sinT) > 0.72) {
        const kSharp = Math.pow(Math.max(0, 1.0 - Math.abs(cosT) / 0.42), 2.0);
        y += Math.sign(sinT) * 0.65 * keelEnv * kSharp;
      }

      const idx = i * ringStride + j;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      uvs[idx * 2] = s;
      uvs[idx * 2 + 1] = vFrac;
      spineSAttr[idx] = s;
      finSpanAttr[idx] = 0.0;
      ribbonTAttr[idx] = 0.0;
    }
  }

  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      // 外法线朝外（+Z 向前，+Y 向上；b-a 沿 -Z，d-a 在 +X 处沿 +Y，(-Z)×(+Y) = +X 朝外）
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aSpineS', new THREE.BufferAttribute(spineSAttr, 1));
  geo.setAttribute('aFinSpan', new THREE.BufferAttribute(finSpanAttr, 1));
  geo.setAttribute('aRibbonT', new THREE.BufferAttribute(ribbonTAttr, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 构造流线翼型放样的单侧胸鳍或新月尾鳍（side = -1 左 / +1 右） */
function buildAirfoilFinGeometry({
  side,
  spanSteps,
  chordSteps,
  evalStation,
}) {
  const ringStride = chordSteps + 1;
  const vertCount = (spanSteps + 1) * ringStride;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const spineSAttr = new Float32Array(vertCount);
  const finSpanAttr = new Float32Array(vertCount);
  const ribbonTAttr = new Float32Array(vertCount);
  const indices = [];

  for (let i = 0; i <= spanSteps; i++) {
    const u = i / spanSteps; // 0 = 鳍根, 1 = 鳍尖
    const st = evalStation(u, side);
    const cosBank = Math.cos(st.roll);
    const sinBank = Math.sin(st.roll);

    for (let j = 0; j <= chordSteps; j++) {
      const v = j / chordSteps;
      const phi = v * Math.PI * 2; // 0 = 前缘, PI = 后缘
      const chordFrac = 0.5 * (1.0 - Math.cos(phi)); // 0 前缘 -> 1 后缘
      const zLocal = (0.38 - chordFrac) * st.chord;

      // 流线 NACA 翼型厚度（前缘圆润，后缘锐利优雅）
      const env = Math.sin(phi);
      const foilScale = Math.pow(Math.max(0, 1.0 - chordFrac * 0.72), 0.75);
      const thickY = env * st.thickness * 0.5 * foilScale;

      // 绕 Z 轴轻柔拱起（滚转角度随翼展微调）
      const dx = -thickY * sinBank * side;
      const dy = thickY * cosBank;

      const idx = i * ringStride + j;
      positions[idx * 3] = st.x + dx;
      positions[idx * 3 + 1] = st.y + dy;
      positions[idx * 3 + 2] = st.z + zLocal;
      uvs[idx * 2] = st.spineS;
      uvs[idx * 2 + 1] = u;
      spineSAttr[idx] = st.spineS;
      finSpanAttr[idx] = st.finSpan;
      ribbonTAttr[idx] = 0.0;
    }
  }

  for (let i = 0; i < spanSteps; i++) {
    for (let j = 0; j < chordSteps; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      if (side > 0) {
        indices.push(a, b, d, b, c, d);
      } else {
        indices.push(a, d, b, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aSpineS', new THREE.BufferAttribute(spineSAttr, 1));
  geo.setAttribute('aFinSpan', new THREE.BufferAttribute(finSpanAttr, 1));
  geo.setAttribute('aRibbonT', new THREE.BufferAttribute(ribbonTAttr, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 构造 32m 展翼座头鲸长胸鳍（带标志性前缘结节波浪与飞翼上翘弧度） */
function buildPectoralFinGeometry(side) {
  return buildAirfoilFinGeometry({
    side,
    spanSteps: 26,
    chordSteps: 16,
    evalStation: (u, sgn) => {
      // 鳍根嵌入肩腹侧 (x = ±6.8, y = -2.6, z = +18.5)，外展 32m 至 x = ±38.5m
      const span = 31.8 * Math.pow(u, 0.94);
      const x = sgn * (6.8 + span);
      // 轻盈后掠 + 前缘座头鲸标志性结节波浪
      const tubercles = Math.sin(u * Math.PI * 7.0) * 0.72 * Math.sin(u * Math.PI);
      const zSweep = 18.5 - 23.5 * Math.pow(u, 1.18) + tubercles;
      // 仿生飞翼自然下展微弧（优雅张开于躯干下方与侧翼，绝不怪异竖插背部）
      const yArch = -3.2 - 3.6 * Math.sin(u * Math.PI * 0.75) + 1.1 * Math.pow(u, 2.2);
      // 弦长：根部 9.6m -> 中段 8.2m -> 翼尖收束为羽毛尖 0.35m
      const chord = Math.max(0.32, (9.6 * (1.0 - 0.55 * u) + 1.8 * Math.sin(u * Math.PI)) * Math.pow(1.0 - Math.pow(u, 2.4), 0.72));
      const thickness = Math.max(0.14, 2.15 * Math.pow(1.0 - u, 1.35));
      const roll = -0.14 + 0.20 * u;
      return {
        x,
        y: yArch,
        z: zSweep,
        chord,
        thickness,
        roll,
        spineS: THREE.MathUtils.lerp(0.34, 0.42, u),
        finSpan: u,
      };
    },
  });
}

/** 构造 35m 翼展水平新月镰刀尾鳍（中央尾缺口 + 优雅后掠尖端） */
function buildTailFlukeGeometry(side) {
  return buildAirfoilFinGeometry({
    side,
    spanSteps: 22,
    chordSteps: 16,
    evalStation: (u, sgn) => {
      // 根部紧扣尾柄末端 z = -43.5m，展向达 ±17.8m（总翼展 ~35.6m）
      const span = 17.6 * Math.pow(u, 0.92);
      const x = sgn * (0.45 + span);
      // 经典座头鲸新月后掠弧线 + 中央尾缺口
      const zCenter = -44.2 - 14.8 * Math.pow(u, 1.28);
      // 尾鳍翼尖轻柔微翘
      const yCurve = 0.72 - 0.65 * Math.sin(u * Math.PI * 0.8) + 1.45 * Math.pow(u, 2.0);
      // 弦长：根部与尾柄融合 (10.5m) -> 中部宽阔饱满 (11.2m) -> 尖端收为新月锋尖 (0.35m)
      const notchTaper = 0.78 + 0.22 * smoothstep(0.0, 0.14, u);
      const chord = Math.max(0.32, 11.4 * notchTaper * Math.pow(1.0 - Math.pow(u, 2.1), 0.78));
      const thickness = Math.max(0.14, 1.85 * Math.pow(1.0 - u, 1.4));
      const roll = 0.08 * Math.sin(u * Math.PI);
      return {
        x,
        y: yCurve,
        z: zCenter,
        chord,
        thickness,
        roll,
        spineS: THREE.MathUtils.lerp(0.88, 1.0, u),
        finSpan: 0.0, // 尾鳍由 aSpineS 驱动游动波浪，不随胸鳍拍打
      };
    },
  });
}

/** 构造从胸鳍尖 & 尾鳍尖飘逸曳出的 4 条透明星纱仙气尾带（合批为 1 个 Mesh） */
function buildSilkVeilRibbonsGeometry() {
  const specs = [
    // 左右胸鳍尖长星纱缎带（锚定在胸鳍末端 u = 0.94）
    { x0: -36.8, y0: -5.4, z0: -4.2, len: 48.0, width0: 6.4, spineS: 0.42, finSpan: 0.94, phaseSeed: 0.0, side: -1 },
    { x0: 36.8, y0: -5.4, z0: -4.2, len: 48.0, width0: 6.4, spineS: 0.42, finSpan: 0.94, phaseSeed: 1.7, side: 1 },
    // 左右尾鳍尖星河轻纱（锚定在尾鳍末端 s = 0.99）
    { x0: -16.8, y0: 1.5, z0: -58.0, len: 38.0, width0: 4.8, spineS: 0.99, finSpan: 0.0, phaseSeed: 3.1, side: -1 },
    { x0: 16.8, y0: 1.5, z0: -58.0, len: 38.0, width0: 4.8, spineS: 0.99, finSpan: 0.0, phaseSeed: 4.6, side: 1 },
  ];

  const lenSteps = 36;
  const widthSteps = 4;
  const ribbonGeos = [];

  for (const sp of specs) {
    const stride = widthSteps + 1;
    const vertCount = (lenSteps + 1) * stride;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const spineSAttr = new Float32Array(vertCount);
    const finSpanAttr = new Float32Array(vertCount);
    const ribbonTAttr = new Float32Array(vertCount);
    const indices = [];

    for (let i = 0; i <= lenSteps; i++) {
      const t = i / lenSteps; // 0 = 鳍尖锚点, 1 = 飘带尾端
      const z = sp.z0 - t * sp.len;
      const xCenter = sp.x0 + sp.side * Math.sin(t * Math.PI * 0.7) * 2.4;
      const yCenter = sp.y0 + Math.sin(t * Math.PI) * 1.4;
      // 丝带宽度先微展再优雅收尖
      const halfW = sp.width0 * 0.5 * (1.0 - 0.85 * Math.pow(t, 1.35)) * (0.45 + 0.55 * smoothstep(0.0, 0.12, t));

      for (let j = 0; j <= widthSteps; j++) {
        const wFrac = j / widthSteps; // 0..1 横向宽度
        const offset = (wFrac - 0.5) * 2.0 * halfW;
        const idx = i * stride + j;
        positions[idx * 3] = xCenter + offset * 0.42;
        positions[idx * 3 + 1] = yCenter + offset * 0.90;
        positions[idx * 3 + 2] = z;
        uvs[idx * 2] = t;
        uvs[idx * 2 + 1] = wFrac;
        spineSAttr[idx] = sp.spineS;
        finSpanAttr[idx] = sp.finSpan;
        ribbonTAttr[idx] = t + sp.phaseSeed * 0.0001; // t in [0..1]
      }
    }

    for (let i = 0; i < lenSteps; i++) {
      for (let j = 0; j < widthSteps; j++) {
        const a = i * stride + j;
        const b = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setAttribute('aSpineS', new THREE.BufferAttribute(spineSAttr, 1));
    g.setAttribute('aFinSpan', new THREE.BufferAttribute(finSpanAttr, 1));
    g.setAttribute('aRibbonT', new THREE.BufferAttribute(ribbonTAttr, 1));
    g.setIndex(indices);
    g.computeVertexNormals();
    ribbonGeos.push(g);
  }

  const merged = mergeGeometries(ribbonGeos, false);
  for (const g of ribbonGeos) g.dispose();
  return merged;
}

/** 共享 GLSL 顶点游动函数：海洋哺乳动物纵波摆尾 + 座头鲸胸鳍优雅飞翔振翅 */
const WHALE_MOTION_GLSL = /* glsl */ `
vec3 computeWhaleDisplacement(vec3 pos, float spineS, float finSpan, float uTime) {
  float sClamped = clamp(spineS, 0.0, 1.0);
  // 1. 垂直 S 形游动波浪（头部微稳，尾柄与新月尾鳍大幅优雅起伏）
  float waveAmp = pow(max(sClamped, 1e-4), 1.65) * 6.2;
  float dyTail = sin(uTime * 1.1 - sClamped * 5.0) * waveAmp;
  // 头部随游动节律轻微点头
  float dyHead = sin(uTime * 1.1 + 0.6) * (1.0 - smoothstep(0.0, 0.35, sClamped)) * 0.95;
  // 极轻的水平游弋摇摆
  float dxSway = sin(uTime * 0.55 - sClamped * 3.2) * pow(max(sClamped, 1e-4), 1.8) * 1.45;

  // 2. 座头鲸长胸鳍空中振翅律动（翼根 0 位移零撕裂，翼尖优雅滑翔上下扇动）
  float fSpan = clamp(finSpan, 0.0, 1.0);
  float wingBend = pow(max(fSpan, 1e-4), 1.38);
  float wingStroke = sin(uTime * 1.1 - 0.85 - fSpan * 0.85) * wingBend * 3.2;
  float wingSweep = cos(uTime * 1.1 - 0.85 - fSpan * 0.7) * wingBend * 1.25;

  return vec3(dxSway, dyTail + dyHead + wingStroke, wingSweep);
}
`;

// ---------- Layer 1: 大鱼海棠 × 新海诚 半透明星海灵体主躯干着色器 ----------
const INNER_BODY_VERT = /* glsl */ `
attribute float aSpineS;
attribute float aFinSpan;
attribute float aRibbonT;
uniform float uTime;
varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying float vSpineS;
varying float vFinSpan;
varying vec2 vUv;
#include <fog_pars_vertex>

${WHALE_MOTION_GLSL}

void main() {
  vSpineS = aSpineS;
  vFinSpan = aFinSpan;
  vUv = uv;
  vLocalPos = position;

  vec3 disp = computeWhaleDisplacement(position, aSpineS, aFinSpan, uTime);
  vec3 displaced = position + disp;

  // 近似法线随纵波微倾，保持菲涅尔边缘光丝滑精准
  float dWaveDs = cos(uTime * 1.1 - clamp(aSpineS, 0.0, 1.0) * 5.0) * (-5.0) * pow(max(aSpineS, 1e-4), 1.65) * 0.045;
  vec3 modNormal = normalize(normal + vec3(0.0, 0.0, dWaveDs));

  vec4 wp = modelMatrix * vec4(displaced, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * modNormal);
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const INNER_BODY_FRAG = /* glsl */ `
uniform float uTime;
uniform float uMix;
varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying float vSpineS;
varying float vFinSpan;
varying vec2 vUv;
#include <fog_pars_fragment>

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float sInv(float lo, float hi, float x) { return 1.0 - smoothstep(lo, hi, x); }

void main() {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(max(1.0 - ndv, 1e-4), 2.35);
  float sharpRim = pow(max(1.0 - ndv, 1e-4), 4.2);

  // 1. 深邃半透明星蓝灵体内体（背脊星海深蓝 #0b2258 -> 腹侧明澈青蓝 #165296）
  float bellyMask = sInv(-6.5, 2.5, vLocalPos.y);
  vec3 deepIndigo = vec3(0.018, 0.055, 0.205);
  vec3 sapphireMid = vec3(0.032, 0.175, 0.440);
  vec3 cyanAqua = vec3(0.095, 0.480, 0.720);
  vec3 baseCol = mix(deepIndigo, sapphireMid, 0.35 + 0.65 * bellyMask);
  baseCol = mix(baseCol, cyanAqua, clamp(vFinSpan * 0.75 + smoothstep(0.75, 1.0, vSpineS) * 0.55, 0.0, 1.0));

  // 2. 流动星轨能量脉络（沿吻部流向尾鳍的呼吸灵脉）
  float flowCoord = vSpineS * 14.0 - uTime * 0.72;
  float veinLat = sin(vUv.y * 6.283185 * 7.0 + sin(vSpineS * 18.0 - uTime * 0.9) * 1.4);
  float veinLine = sInv(0.0, 0.14, abs(veinLat)) * (0.45 + 0.55 * sin(flowCoord));
  float ringPulse = sInv(0.0, 0.22, abs(fract(vSpineS * 6.5 - uTime * 0.24) - 0.5));
  float veinGlow = clamp(veinLine * 0.72 + ringPulse * 0.42, 0.0, 1.0);

  // 3. 咽喉与腹部发光褶纹（座头鲸标志性腹褶）
  float throatRegion = smoothstep(0.03, 0.11, vSpineS) * (1.0 - smoothstep(0.36, 0.48, vSpineS)) * sInv(-4.5, -0.8, vLocalPos.y);
  float pleatLines = sInv(0.0, 0.24, abs(sin(vLocalPos.x * 2.15))) * throatRegion;

  // 4. 灵体内部闪烁星云星点（随视角微动）
  vec2 starGrid = vec2(vSpineS * 62.0 + vFinSpan * 18.0, vUv.y * 34.0 + uTime * 0.08);
  vec2 sgCell = floor(starGrid);
  vec2 sgFrac = fract(starGrid) - 0.5;
  float starRnd = hash21(sgCell);
  float twinkle = 0.5 + 0.5 * sin(uTime * (2.6 + starRnd * 3.8) + starRnd * 31.4);
  float starDot = step(0.86, starRnd) * sInv(0.04, 0.22, length(sgFrac)) * twinkle;

  // 5. 多色大鱼海棠菲涅尔边缘光（青白 #8cfaff -> 薰衣草紫 #c8a2ff -> 吻/翼/尾暖金 #ffe4a8）
  vec3 rimCyan = vec3(0.45, 1.08, 1.25);
  vec3 rimLavender = vec3(0.68, 0.44, 1.20);
  vec3 rimGold = vec3(1.28, 0.94, 0.48);

  float goldEdgeMask = clamp(
    (1.0 - smoothstep(0.0, 0.20, vSpineS)) * 0.85 +
    smoothstep(0.55, 1.0, vFinSpan) * 0.95 +
    smoothstep(0.84, 1.0, vSpineS) * 0.95,
    0.0, 1.0
  );
  vec3 rimCol = mix(rimCyan, rimLavender, smoothstep(0.28, 0.78, vSpineS) * (1.0 - goldEdgeMask * 0.65));
  rimCol = mix(rimCol, rimGold, goldEdgeMask * (0.45 + 0.55 * sharpRim));

  // 6. 温润灵动琥珀金青双眸（s ≈ 0.145，头部两侧微凹眼窝处）
  float eyeSide = step(3.8, abs(vLocalPos.x));
  float dEye = length(vec2((vSpineS - 0.148) * 32.0, (vLocalPos.y + 1.55) * 0.58));
  float eyeOuter = sInv(0.25, 0.72, dEye) * eyeSide;
  float eyeCore = sInv(0.05, 0.28, dEye) * eyeSide;

  // 合成最终灵体颜色（适度 HDR 让 Bloom 绽放丝绸光晕但不死白）
  vec3 col = baseCol;
  col += vec3(0.22, 0.85, 1.15) * veinGlow * 0.46;
  col += vec3(0.65, 0.96, 0.88) * pleatLines * 0.52;
  col += mix(vec3(0.85, 0.98, 1.25), vec3(1.25, 0.95, 0.55), step(0.93, starRnd)) * starDot * 1.15;
  col += rimCol * (fres * 1.12 + sharpRim * 0.65);
  col = mix(col, vec3(1.38, 1.04, 0.48), eyeOuter * 0.85);
  col += vec3(1.25, 1.45, 1.55) * eyeCore;

  // 中心半透（0.54）让柳州城市夜景与星光隐约透出，边缘厚实璀璨（0.96）
  float alpha = mix(0.54, 0.96, clamp(fres * 1.18 + veinGlow * 0.20 + eyeOuter * 0.45, 0.0, 1.0));
  alpha *= clamp(uMix, 0.0, 1.0);

  gl_FragColor = vec4(col, alpha);
  #include <fog_fragment>
}
`;

// ---------- Layer 2a: 外层星雾气韵光晕（AdditiveBlending，零动态光源） ----------
const OUTER_AURA_VERT = /* glsl */ `
attribute float aSpineS;
attribute float aFinSpan;
attribute float aRibbonT;
uniform float uTime;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vSpineS;
varying float vFinSpan;
#include <fog_pars_vertex>

${WHALE_MOTION_GLSL}

void main() {
  vSpineS = aSpineS;
  vFinSpan = aFinSpan;
  vec3 disp = computeWhaleDisplacement(position, aSpineS, aFinSpan, uTime);
  // 沿法线微膨胀 0.65m + 轻柔呼吸，营造灵体雾气轮廓
  float puff = 0.62 + 0.18 * sin(uTime * 1.8 - aSpineS * 6.0);
  vec3 displaced = position + normal * puff + disp;

  vec4 wp = modelMatrix * vec4(displaced, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const OUTER_AURA_FRAG = /* glsl */ `
uniform float uTime;
uniform float uMix;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vSpineS;
varying float vFinSpan;
#include <fog_pars_fragment>

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = abs(dot(N, V));
  float rim = pow(max(1.0 - ndv, 1e-4), 3.4);

  vec3 aqua = vec3(0.20, 0.88, 1.10);
  vec3 bauhiniaViolet = vec3(0.76, 0.40, 1.08);
  vec3 warmTip = vec3(1.15, 0.84, 0.45);
  float shimmer = 0.82 + 0.18 * sin(uTime * 2.2 - vSpineS * 9.0 + vFinSpan * 5.0);

  vec3 col = mix(aqua, bauhiniaViolet, smoothstep(0.25, 0.85, vSpineS));
  col = mix(col, warmTip, clamp(vFinSpan * 0.65 + smoothstep(0.85, 1.0, vSpineS) * 0.55, 0.0, 1.0));

  float distFade = 1.0;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      distFade = exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      distFade = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #endif

  float alpha = rim * 0.42 * shimmer * clamp(uMix, 0.0, 1.0) * distFade;
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

// ---------- Layer 2b: 胸鳍尖 & 尾鳍尖飘逸星纱仙气尾带（AdditiveBlending） ----------
const SILK_VEIL_VERT = /* glsl */ `
attribute float aSpineS;
attribute float aFinSpan;
attribute float aRibbonT;
uniform float uTime;
varying vec2 vUv;
varying float vSpineS;
varying float vRibbonT;
#include <fog_pars_vertex>

${WHALE_MOTION_GLSL}

void main() {
  vUv = uv;
  vSpineS = aSpineS;
  float t = clamp(aRibbonT, 0.0, 1.0);
  vRibbonT = t;

  // 根部（t=0）与胸鳍/尾鳍末端位移 100% 锁定，随 t 增大叠加柔和正弦星纱波浪
  vec3 anchorDisp = computeWhaleDisplacement(position, aSpineS, aFinSpan, uTime);
  float silkWaveY = sin(uTime * 2.4 - t * 7.2 + position.x * 0.08) * t * 3.8;
  float silkWaveX = cos(uTime * 1.9 - t * 5.8 + aSpineS * 4.0) * t * 2.6;
  vec3 displaced = position + anchorDisp + vec3(silkWaveX, silkWaveY, 0.0);

  vec4 wp = modelMatrix * vec4(displaced, 1.0);
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const SILK_VEIL_FRAG = /* glsl */ `
uniform float uTime;
uniform float uMix;
varying vec2 vUv;
varying float vSpineS;
varying float vRibbonT;
#include <fog_pars_fragment>

void main() {
  // 边缘柔化 + 纵向丝绸亮纹 + 尾端优雅消散
  float edgeFade = sin(vUv.y * 3.14159265);
  float headFade = smoothstep(0.0, 0.12, vRibbonT);
  float tailFade = 1.0 - smoothstep(0.45, 1.0, vRibbonT);
  float silkStreaks = 0.60 + 0.40 * sin(vUv.y * 22.0 + sin(vRibbonT * 10.0 - uTime * 2.0) * 1.5);
  float sparkle = smoothstep(0.72, 0.98, sin(vRibbonT * 38.0 - uTime * 4.5 + vUv.y * 14.0));

  vec3 cStart = vec3(0.38, 0.98, 1.18);  // 青白流光
  vec3 cMid = vec3(0.68, 0.48, 1.16);    // 薰衣草紫
  vec3 cEnd = vec3(1.06, 0.46, 0.84);    // 柳州洋紫荆霞粉
  vec3 col = vRibbonT < 0.5
    ? mix(cStart, cMid, vRibbonT * 2.0)
    : mix(cMid, cEnd, (vRibbonT - 0.5) * 2.0);
  col += vec3(1.15, 0.96, 0.68) * sparkle * 0.45;

  float distFade = 1.0;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      distFade = exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      distFade = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #endif

  float alpha = edgeFade * headFade * tailFade * silkStreaks * 0.78 * clamp(uMix, 0.0, 1.0) * distFade;
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

// ---------- Layer 3: 260 颗世界空间星光灵泡尾迹（1 InstancedMesh, AdditiveBlending） ----------
const TRAIL_MOTE_VERT = /* glsl */ `
varying vec3 vColor;
varying vec3 vLocalN;
varying vec3 vViewDir;
#include <fog_pars_vertex>

void main() {
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(0.55, 0.96, 1.0);
  #endif
  vec4 localPos = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
    vLocalN = normalize(mat3(instanceMatrix) * normal);
  #else
    vLocalN = normalize(normal);
  #endif
  vec4 wp = modelMatrix * localPos;
  vViewDir = normalize(cameraPosition - wp.xyz);
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const TRAIL_MOTE_FRAG = /* glsl */ `
uniform float uMix;
varying vec3 vColor;
varying vec3 vLocalN;
varying vec3 vViewDir;
#include <fog_pars_fragment>

void main() {
  float core = clamp(abs(dot(normalize(vLocalN), normalize(vViewDir))), 0.0, 1.0);
  float glow = pow(max(core, 1e-4), 1.45) * 0.95 + 0.25;

  float distFade = 1.0;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      distFade = exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      distFade = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #endif

  float alpha = glow * 0.85 * clamp(uMix, 0.0, 1.0) * distFade;
  gl_FragColor = vec4(vColor * glow * 1.25 * alpha, alpha);
}
`;

/**
 * 创建 118m「百里柳江 · 星海灵体发光巨鲸」
 * @param {object} [opts]
 * @param {number} [opts.waterY=-5.0]
 */
export function createLiujiangSpiritWhale({ waterY = -5.0 } = {}) {
  const yShift = (Number.isFinite(waterY) ? waterY : -5.0) - -5.0;

  // 1. 闭合百里柳江深水巡航样条（centripetal 防拐角过冲，严禁撞楼/撞文惠桥）
  const curvePoints = WHALE_WAYPOINTS_BASE.map(
    ([x, y, z]) => new THREE.Vector3(x, y + yShift, z),
  );
  const flightCurve = new THREE.CatmullRomCurve3(curvePoints, true, 'centripetal', 0.5);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'LiujiangSpiritWhale';
  rootGroup.visible = false;

  const whaleRig = new THREE.Group();
  whaleRig.name = 'LiujiangSpiritWhale_Rig';
  rootGroup.add(whaleRig);

  // 2. 合并解剖学座头鲸主体 + 双侧 32m 翼型长胸鳍 + 35m 新月双叶尾鳍（共享 1 份高精几何）
  const bodyGeo = buildWhaleBodyGeometry();
  const finLGeo = buildPectoralFinGeometry(-1);
  const finRGeo = buildPectoralFinGeometry(1);
  const flukeLGeo = buildTailFlukeGeometry(-1);
  const flukeRGeo = buildTailFlukeGeometry(1);
  const whaleMergedGeo = mergeGeometries([bodyGeo, finLGeo, finRGeo, flukeLGeo, flukeRGeo], false);
  bodyGeo.dispose();
  finLGeo.dispose();
  finRGeo.dispose();
  flukeLGeo.dispose();
  flukeRGeo.dispose();
  whaleMergedGeo.computeBoundingSphere();

  const silkVeilsGeo = buildSilkVeilRibbonsGeometry();
  silkVeilsGeo.computeBoundingSphere();

  const sharedTimeUniform = { value: 0 };
  const sharedMixUniform = { value: 0 };

  const makeUniforms = (withTime = true) => {
    const u = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
    if (withTime) u.uTime = sharedTimeUniform;
    u.uMix = sharedMixUniform;
    return u;
  };

  const innerBodyMat = new THREE.ShaderMaterial({
    uniforms: makeUniforms(true),
    vertexShader: INNER_BODY_VERT,
    fragmentShader: INNER_BODY_FRAG,
    transparent: true,
    depthWrite: true,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide,
    fog: true,
  });
  innerBodyMat.name = 'LiujiangSpiritWhale_InnerBodyMat';
  innerBodyMat.userData.isAnimeGlass = true;

  const outerAuraMat = new THREE.ShaderMaterial({
    uniforms: makeUniforms(true),
    vertexShader: OUTER_AURA_VERT,
    fragmentShader: OUTER_AURA_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: true,
  });
  outerAuraMat.name = 'LiujiangSpiritWhale_OuterAuraMat';
  outerAuraMat.userData.isAnimeGlass = true;

  const silkVeilsMat = new THREE.ShaderMaterial({
    uniforms: makeUniforms(true),
    vertexShader: SILK_VEIL_VERT,
    fragmentShader: SILK_VEIL_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: true,
  });
  silkVeilsMat.name = 'LiujiangSpiritWhale_SilkVeilsMat';
  silkVeilsMat.userData.isAnimeGlass = true;

  // Mesh 1: 灵体主躯干
  const innerBodyMesh = new THREE.Mesh(whaleMergedGeo, innerBodyMat);
  innerBodyMesh.name = 'LiujiangSpiritWhale_InnerBody';
  innerBodyMesh.renderOrder = 12;
  innerBodyMesh.castShadow = false;
  innerBodyMesh.receiveShadow = false;
  innerBodyMesh.frustumCulled = false;
  innerBodyMesh.userData.skipAnimeOutline = true;
  innerBodyMesh.userData.walkable = false;
  innerBodyMesh.userData.obstacle = false; // collision-allow-passthrough: ethereal sky spirit whale
  whaleRig.add(innerBodyMesh);

  // Mesh 2: 外层灵雾边缘光晕
  const outerAuraMesh = new THREE.Mesh(whaleMergedGeo, outerAuraMat);
  outerAuraMesh.name = 'LiujiangSpiritWhale_OuterAura';
  outerAuraMesh.renderOrder = 13;
  outerAuraMesh.castShadow = false;
  outerAuraMesh.receiveShadow = false;
  outerAuraMesh.frustumCulled = false;
  outerAuraMesh.userData.skipAnimeOutline = true;
  outerAuraMesh.userData.walkable = false;
  outerAuraMesh.userData.obstacle = false; // collision-allow-passthrough: ethereal sky spirit whale
  whaleRig.add(outerAuraMesh);

  // Mesh 3: 胸鳍尖 & 尾鳍尖流光星纱尾带
  const silkVeilsMesh = new THREE.Mesh(silkVeilsGeo, silkVeilsMat);
  silkVeilsMesh.name = 'LiujiangSpiritWhale_SilkVeils';
  silkVeilsMesh.renderOrder = 13;
  silkVeilsMesh.castShadow = false;
  silkVeilsMesh.receiveShadow = false;
  silkVeilsMesh.frustumCulled = false;
  silkVeilsMesh.userData.skipAnimeOutline = true;
  silkVeilsMesh.userData.walkable = false;
  silkVeilsMesh.userData.obstacle = false; // collision-allow-passthrough: ethereal sky spirit whale
  whaleRig.add(silkVeilsMesh);

  // Mesh 4: 260 颗世界空间星光灵泡尾迹（1 InstancedMesh）
  const trailGeo = new THREE.SphereGeometry(0.55, 8, 6);
  const trailMat = new THREE.ShaderMaterial({
    uniforms: makeUniforms(false),
    vertexShader: TRAIL_MOTE_VERT,
    fragmentShader: TRAIL_MOTE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    fog: true,
  });
  trailMat.name = 'LiujiangSpiritWhale_TrailMat';
  trailMat.userData.isAnimeGlass = true;

  const trailMesh = new THREE.InstancedMesh(trailGeo, trailMat, TRAIL_COUNT);
  trailMesh.name = 'LiujiangSpiritWhale_StarTrail';
  trailMesh.renderOrder = 14;
  trailMesh.castShadow = false;
  trailMesh.receiveShadow = false;
  trailMesh.frustumCulled = false;
  trailMesh.userData.skipAnimeOutline = true;
  trailMesh.userData.walkable = false;
  trailMesh.userData.obstacle = false; // collision-allow-passthrough: ethereal sky spirit whale
  rootGroup.add(trailMesh);

  // 星光灵泡配色池（新海诚星海青白 / 冰蓝 / 薰衣草紫 / 暖星金）
  const motePalette = [
    new THREE.Color(0x7ef8ff).convertSRGBToLinear(),
    new THREE.Color(0xc8f6ff).convertSRGBToLinear(),
    new THREE.Color(0xb69eff).convertSRGBToLinear(),
    new THREE.Color(0xffe6a8).convertSRGBToLinear(),
  ];

  const motes = [];
  for (let i = 0; i < TRAIL_COUNT; i++) {
    motes.push({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 4.5 + (i % 7) * 0.65,
      baseScale: 0.45 + ((i * 37) % 100) / 100 * 1.15,
      seed: i * 1.6180339,
    });
    trailMesh.setColorAt(i, motePalette[i % motePalette.length]);
  }
  if (trailMesh.instanceColor) trailMesh.instanceColor.needsUpdate = true;

  // 零 GC 运行时暂存对象
  const _pos = new THREE.Vector3();
  const _tan = new THREE.Vector3();
  const _tanPrev = new THREE.Vector3();
  const _tanNext = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _worldUp = new THREE.Vector3(0, 1, 0);
  const _zAxis = new THREE.Vector3(0, 0, 1);
  const _basisMat = new THREE.Matrix4();
  const _quat = new THREE.Quaternion();
  const _rollQuat = new THREE.Quaternion();
  const _emitterLocal = [
    new THREE.Vector3(-36.5, -5.2, -5.0), // 左胸鳍尖
    new THREE.Vector3(36.5, -5.2, -5.0),  // 右胸鳍尖
    new THREE.Vector3(-16.5, 1.4, -58.5), // 左尾鳍尖
    new THREE.Vector3(16.5, 1.4, -58.5),  // 右尾鳍尖
    new THREE.Vector3(0.0, 2.5, -46.0),   // 尾柄流光尾流
  ];
  const _emitWorld = new THREE.Vector3();
  const _moteDummy = new THREE.Object3D();

  let phase = 0.20; // 初始即位于 1802 落地窗正前方驶向文惠桥
  let currentMix = 0;
  let currentBank = 0;
  let spawnCursor = 0;
  let spawnAccum = 0;
  let internalElapsed = 0;

  function applyPoseAtPhase(u, dt = 0) {
    const wrapped = ((u % 1) + 1) % 1;
    flightCurve.getPointAt(wrapped, _pos);
    flightCurve.getTangentAt(wrapped, _tan).normalize();
    flightCurve.getTangentAt((wrapped + 0.988) % 1, _tanPrev).normalize();
    flightCurve.getTangentAt((wrapped + 0.012) % 1, _tanNext).normalize();

    // 右手正交基（+Z 向前沿切线，+Y 向上，+X = Y × Z）
    _right.crossVectors(_worldUp, _tan);
    if (_right.lengthSq() < 1e-5) _right.set(1, 0, 0);
    else _right.normalize();
    _up.crossVectors(_tan, _right).normalize();

    _basisMat.makeBasis(_right, _up, _tan);
    _quat.setFromRotationMatrix(_basisMat);

    // 随柳江弯道优雅侧倾（banking roll）
    const turnY = _tanPrev.z * _tanNext.x - _tanPrev.x * _tanNext.z;
    const targetBank = THREE.MathUtils.clamp(turnY * 2.1, -0.34, 0.34);
    if (dt > 0) {
      currentBank += (targetBank - currentBank) * Math.min(1, dt * 2.4);
    } else {
      currentBank = targetBank;
    }
    _rollQuat.setFromAxisAngle(_zAxis, currentBank);
    _quat.multiply(_rollQuat);

    whaleRig.position.copy(_pos);
    whaleRig.quaternion.copy(_quat);
    whaleRig.updateMatrixWorld(true);
  }

  /** 在当前 phase 后方沿样条预播撒 260 颗星光尾迹，确保切入瞬间/setPhase 后立刻呈现璀璨星河尾流 */
  function seedTrailBehindPhase(u) {
    const wrapped = ((u % 1) + 1) % 1;
    const tmpP = new THREE.Vector3();
    const tmpT = new THREE.Vector3();
    const tmpR = new THREE.Vector3();

    for (let i = 0; i < TRAIL_COUNT; i++) {
      const frac = i / TRAIL_COUNT; // 0 = 紧跟胸鳍/尾鳍后方, 1 = 尾迹远端
      const uSample = ((wrapped - 0.016 - frac * 0.068) % 1 + 1) % 1;
      flightCurve.getPointAt(uSample, tmpP);
      flightCurve.getTangentAt(uSample, tmpT).normalize();
      tmpR.crossVectors(_worldUp, tmpT);
      if (tmpR.lengthSq() < 1e-5) tmpR.set(1, 0, 0);
      else tmpR.normalize();

      const m = motes[i];
      const lateral = ((i % 5 === 0 ? -1 : i % 5 === 1 ? 1 : ((i * 17) % 21 - 10) / 10)) * (12.0 + frac * 18.0);
      const vertical = (Math.sin(m.seed * 3.7) * 4.5) + frac * 8.0;
      m.x = tmpP.x + tmpR.x * lateral;
      m.y = tmpP.y + vertical;
      m.z = tmpP.z + tmpR.z * lateral;
      m.vx = (Math.sin(m.seed * 5.1)) * 1.1;
      m.vy = 1.15 + (i % 5) * 0.28;
      m.vz = (Math.cos(m.seed * 4.3)) * 1.1;
      m.age = frac * m.life;
    }
    writeTrailMatrices();
  }

  function emitMoteFromWhale() {
    const m = motes[spawnCursor];
    spawnCursor = (spawnCursor + 1) % TRAIL_COUNT;
    const anchor = _emitterLocal[spawnCursor % _emitterLocal.length];
    _emitWorld.copy(anchor).applyMatrix4(whaleRig.matrixWorld);

    m.x = _emitWorld.x + Math.sin(m.seed + internalElapsed * 2.1) * 1.8;
    m.y = _emitWorld.y + Math.cos(m.seed * 1.7 + internalElapsed) * 1.4;
    m.z = _emitWorld.z + Math.sin(m.seed * 2.3) * 1.8;
    m.vx = Math.sin(m.seed * 5.1 + internalElapsed) * 1.25;
    m.vy = 1.25 + (spawnCursor % 5) * 0.30;
    m.vz = Math.cos(m.seed * 4.3 + internalElapsed) * 1.25;
    m.age = 0;
  }

  function writeTrailMatrices() {
    for (let i = 0; i < TRAIL_COUNT; i++) {
      const m = motes[i];
      const lifeRatio = THREE.MathUtils.clamp(m.age / m.life, 0, 1);
      const fadeIn = smoothstep(0.0, 0.12, lifeRatio);
      const fadeOut = 1.0 - smoothstep(0.45, 1.0, lifeRatio);
      const twinkle = 0.78 + 0.22 * Math.sin(internalElapsed * 3.6 + m.seed * 5.0);
      const sc = Math.max(0.0001, m.baseScale * fadeIn * fadeOut * twinkle);
      _moteDummy.position.set(m.x, m.y, m.z);
      _moteDummy.rotation.set(0, 0, 0);
      _moteDummy.scale.setScalar(sc);
      _moteDummy.updateMatrix();
      trailMesh.setMatrixAt(i, _moteDummy.matrix);
    }
    trailMesh.instanceMatrix.needsUpdate = true;
  }

  function setMix(mix) {
    currentMix = THREE.MathUtils.clamp(Number.isFinite(mix) ? mix : 0, 0, 1);
    sharedMixUniform.value = currentMix;
    rootGroup.visible = currentMix > 0.002;
    return currentMix;
  }

  function setPhase(u) {
    if (!Number.isFinite(u)) return phase;
    phase = ((u % 1) + 1) % 1;
    applyPoseAtPhase(phase, 0);
    seedTrailBehindPhase(phase);
    return phase;
  }

  function getPhase() {
    return phase;
  }

  function getWorldPosition(target = new THREE.Vector3()) {
    return target.copy(whaleRig.position);
  }

  let trailUpdateAcc = 0;

  function update(dt, elapsed) {
    const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));
    internalElapsed = Number.isFinite(elapsed) ? elapsed : internalElapsed + safeDt;
    sharedTimeUniform.value = internalElapsed;

    if (currentMix <= 0.002) return;

    phase = (phase + safeDt / LAP_DURATION_SEC) % 1;
    applyPoseAtPhase(phase, safeDt);

    // 260 颗星尘粒子降频至 30Hz 更新与上传实例矩阵，省 50% CPU 与 GPU 带宽
    trailUpdateAcc += safeDt;
    if (trailUpdateAcc >= 1 / 30) {
      const stepDt = trailUpdateAcc;
      trailUpdateAcc = 0;
      spawnAccum += stepDt * 48.0;
      const toEmit = Math.min(8, Math.floor(spawnAccum));
      spawnAccum -= toEmit;
      for (let k = 0; k < toEmit; k++) emitMoteFromWhale();

      for (let i = 0; i < TRAIL_COUNT; i++) {
        const m = motes[i];
        m.age += stepDt;
        if (m.age >= m.life) {
          m.age = m.life;
          continue;
        }
        m.x += m.vx * stepDt;
        m.y += m.vy * stepDt;
        m.z += m.vz * stepDt;
      }
      writeTrailMatrices();
    }
  }

  function getStats() {
    const bodyTris = whaleMergedGeo.index ? whaleMergedGeo.index.count / 3 : whaleMergedGeo.attributes.position.count / 3;
    const silkTris = silkVeilsGeo.index ? silkVeilsGeo.index.count / 3 : silkVeilsGeo.attributes.position.count / 3;
    const moteTris = (trailGeo.index ? trailGeo.index.count / 3 : trailGeo.attributes.position.count / 3) * TRAIL_COUNT;
    return {
      meshes: 4,
      drawCalls: 4,
      lights: 0,
      lengthMeters: 118,
      bodyTris: Math.round(bodyTris),
      silkTris: Math.round(silkTris),
      trailInstances: TRAIL_COUNT,
      totalTris: Math.round(bodyTris * 2 + silkTris + moteTris),
      phase: Number(phase.toFixed(4)),
      mix: Number(currentMix.toFixed(3)),
      worldPos: [
        Number(whaleRig.position.x.toFixed(1)),
        Number(whaleRig.position.y.toFixed(1)),
        Number(whaleRig.position.z.toFixed(1)),
      ],
    };
  }

  function dispose() {
    trailMesh.dispose();
    whaleMergedGeo.dispose();
    silkVeilsGeo.dispose();
    trailGeo.dispose();
    innerBodyMat.dispose();
    outerAuraMat.dispose();
    silkVeilsMat.dispose();
    trailMat.dispose();
    if (rootGroup.parent) rootGroup.parent.remove(rootGroup);
  }

  // 初始化位姿于 phase = 0.20（1802 落地窗正前方驶向文惠桥）并预播星光尾迹
  applyPoseAtPhase(phase, 0);
  seedTrailBehindPhase(phase);

  return {
    group: rootGroup,
    update,
    setMix,
    setPhase,
    getPhase,
    getWorldPosition,
    getStats,
    dispose,
  };
}
