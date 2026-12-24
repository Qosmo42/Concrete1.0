import * as THREE from 'three/webgpu';
import { scultaAssets } from '../assets/ScultaAssetLibrary';
import {
  abs,
  cameraPosition,
  clamp,
  color,
  cos,
  dot,
  float,
  fract,
  length,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  sub,
  time,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import type { EnemyAIState } from '../types/game';

function makeFloatUniform(v: number) {
  return uniform(v);
}

export type FloatUniform = ReturnType<typeof makeFloatUniform>;

export interface MonsterAnimParams {
  dt: number;
  elapsed: number;
  moveFactor: number;
  state: EnemyAIState;
  phase: 1 | 2;
  attackWindup: number; // >0 表示正在蓄力前摇
  attackAnimTimer: number; // >0 表示刚发动攻击/咆哮/俯冲的动作余韵
  attackSkillType: number; // BOSS: 0 毒雷咆哮, 1 俯冲撕咬, 2 狂暴震怒；傀儡: 0 近斩, 1 远程
  hitFlash: number; // 0~1 受击闪光强度
  seedOffset: number; // 每只怪物的相位偏移
  /** 玩家相对怪物自身局部坐标系的方向（用于龙头凝视追踪，可选） */
  targetLocalDir?: THREE.Vector3;
}

export interface MonsterModelRig {
  group: THREE.Group;
  updateAnimation: (params: MonsterAnimParams) => void;
  getMouthWorldPosition?: (out: THREE.Vector3) => THREE.Vector3;
}

// ============================================================================
// 一、程序化有机雕塑几何体工具（渐变管道 / 放样体 / 雕花利刃）
// ============================================================================

/**
 * 沿任意 3D 曲线生成半径渐变、支持椭圆截面并可封口的有机管道几何体。
 * 用于龙角、分叉枝桠、长龙须、弯獠牙、弧形背棘、利爪、狼尾与四肢骨骼。
 */
function createTaperedTubeGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegments: number,
  radiusFn: (t: number) => number,
  radialSegments = 8,
  scaleX = 1.0,
  scaleY = 1.0,
  capStart = true,
  capEnd = true
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  const ringStride = radialSegments + 1;

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, p);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = Math.max(0.001, radiusFn(t));

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta) * r * scaleX;
      const sinT = Math.sin(theta) * r * scaleY;

      v.copy(p).addScaledVector(N, cosT).addScaledVector(B, sinT);
      positions.push(v.x, v.y, v.z);
      uvs.push(u, t);
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      // computeFrenetFrames 满足 B = T x N，因此 (a, d, b) 与 (b, d, c) 法线朝外
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  if (capStart) {
    const startCenterIdx = positions.length / 3;
    const p0 = curve.getPointAt(0);
    positions.push(p0.x, p0.y, p0.z);
    uvs.push(0.5, 0);
    for (let j = 0; j < radialSegments; j++) {
      indices.push(startCenterIdx, j + 1, j);
    }
  }

  if (capEnd) {
    const endCenterIdx = positions.length / 3;
    const p1 = curve.getPointAt(1);
    positions.push(p1.x, p1.y, p1.z);
    uvs.push(0.5, 1);
    const lastRingStart = tubularSegments * ringStride;
    for (let j = 0; j < radialSegments; j++) {
      indices.push(endCenterIdx, lastRingStart + j, lastRingStart + j + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface LoftRing {
  z: number;
  y: number;
  rx: number;
  ryTop: number;
  ryBottom: number;
  /** 顶部脊梁尖锐度（0 圆润，>0 龙脊棱角） */
  ridge?: number;
  /** 底部扁平度（0 椭圆，>0 平坦下颚/腹面） */
  flatBottom?: number;
}

/**
 * 沿 Z 轴多截面放样生成生物头骨、吻部、拱背狼躯等有机雕塑网格。
 */
function createOrganicLoftGeometry(
  rings: LoftRing[],
  radialSegments = 14,
  capEnds = true
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringStride = radialSegments + 1;

  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i];
    const vCoord = i / Math.max(1, rings.length - 1);
    const ridge = ring.ridge ?? 0;
    const flatBottom = ring.flatBottom ?? 0;

    for (let j = 0; j <= radialSegments; j++) {
      const uCoord = j / radialSegments;
      const theta = uCoord * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      let x = cosT * ring.rx;
      let yOffset: number;
      if (sinT >= 0) {
        // 顶部脊梁轮廓
        const peak = Math.pow(sinT, 1.0 - ridge * 0.45);
        yOffset = peak * ring.ryTop;
        if (ridge > 0) {
          x *= 1.0 - ridge * 0.22 * sinT * sinT;
        }
      } else {
        // 底部腹面/颚面轮廓
        const absSin = -sinT;
        const shaped = flatBottom > 0 ? Math.pow(absSin, 1.0 - flatBottom * 0.42) : absSin;
        yOffset = -shaped * ring.ryBottom;
      }

      positions.push(x, ring.y + yOffset, ring.z);
      uvs.push(uCoord, vCoord);
    }
  }

  // 根据 Z 轴放样方向自动保证外法线绕序一致，防止背面剔除
  const zIncreasing = rings.length >= 2 ? rings[rings.length - 1].z >= rings[0].z : true;

  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      if (zIncreasing) {
        indices.push(a, d, b);
        indices.push(b, d, c);
      } else {
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }
  }

  if (capEnds && rings.length >= 2) {
    const first = rings[0];
    const startIdx = positions.length / 3;
    positions.push(0, first.y, first.z);
    uvs.push(0.5, 0);
    for (let j = 0; j < radialSegments; j++) {
      if (zIncreasing) {
        indices.push(startIdx, j + 1, j);
      } else {
        indices.push(startIdx, j, j + 1);
      }
    }

    const last = rings[rings.length - 1];
    const endIdx = positions.length / 3;
    positions.push(0, last.y, last.z);
    uvs.push(0.5, 1);
    const base = (rings.length - 1) * ringStride;
    for (let j = 0; j < radialSegments; j++) {
      if (zIncreasing) {
        indices.push(endIdx, base + j, base + j + 1);
      } else {
        indices.push(endIdx, base + j + 1, base + j);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 创建弧形刀锋背棘 / 腮鳍几何体（ExtrudeGeometry 带锋利倒角）
 */
function createCurvedFinGeometry(
  length: number,
  baseWidth: number,
  curveBack: number,
  thickness: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-baseWidth * 0.45, 0);
  shape.quadraticCurveTo(-baseWidth * 0.28 + curveBack * 0.25, length * 0.55, curveBack, length);
  shape.quadraticCurveTo(baseWidth * 0.42 + curveBack * 0.52, length * 0.48, baseWidth * 0.55, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.42,
    bevelSize: thickness * 0.38,
    bevelSegments: 1,
    curveSegments: 5,
  });
  // 将厚度居中并使刀刃沿 Z 轴纵向排列（X 为薄片厚度，Y 向上，curveBack > 0 向 +Z 龙尾方向弯曲）
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(-Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// 二、TSL 生物级节点材质（全部 three/webgpu + three/tsl，双后端零报错）
// ============================================================================

interface DragonShaderUniforms {
  rage: FloatUniform;
  hitFlash: FloatUniform;
  breathPulse: FloatUniform;
}

/**
 * 千年墨蛟王：黑曜石虹彩龙鳞 TSL 材质
 * - 程序化交错菱形鳞片网格 + 鳞缝凹凸质感
 * - 冷青 / 幽紫金属偏光与菲涅尔妖雾轮廓光
 * - 鳞缝间呼吸流动的暗紫 / 赤红煞气裂纹（二阶段狂暴大幅炽亮）
 */
function createDragonScaleMaterial(u: DragonShaderUniforms): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.26,
    metalness: 0.78,
  });

  const viewDir = normalize(sub(cameraPosition, positionWorld));
  const wNorm = normalize(normalWorld);
  const ndotv = clamp(abs(dot(wNorm, viewDir)), 0.0, 1.0);
  const fresnel = pow(sub(float(1.0), ndotv), float(2.5));

  // 程序化交错菱形/六边形龙鳞（基于局部坐标 + UV 混合避免拉伸）
  const p = positionLocal.mul(3.4);
  const scaleU = p.x.add(p.z.mul(0.85));
  const scaleV = p.y.mul(1.15).sub(p.z.mul(0.85));
  const cellA = abs(fract(scaleU).sub(0.5)).add(abs(fract(scaleV).sub(0.5)));
  const cellB = abs(fract(scaleU.add(0.5)).sub(0.5)).add(abs(fract(scaleV.add(0.5)).sub(0.5)));
  const diamond = clamp(cellA.mul(cellB).mul(2.8), 0.0, 1.0);
  // 鳞片高凸中心（1）与深凹鳞缝（0）
  const scalePlate = smoothstep(0.16, 0.58, diamond);
  const scaleSeam = float(1.0).sub(scalePlate);

  // 细节有机噪点打散规则感
  const organicNoise = mx_noise_float(positionLocal.mul(2.2));
  const veinNoise = mx_fractal_noise_float(positionLocal.mul(1.4).add(vec3(0.0, time.mul(0.25), 0.0)), 3, 2.0, 0.5);

  // 黑曜石底色 + 冷青/幽紫金属偏光
  const obsidianDark = color('#0c1018');
  const slateCyan = color('#193342');
  const royalIndigo = color('#291c42');
  const iridFactor = clamp(sin(ndotv.mul(5.2).add(organicNoise.mul(1.8))).mul(0.5).add(0.5), 0.0, 1.0);
  const iridTint = mix(slateCyan, royalIndigo, iridFactor);
  const baseCol = mix(obsidianDark, iridTint, scalePlate.mul(0.75).add(fresnel.mul(0.35)));

  // 受击泛白 + 狂暴深玄紫暗调偏移
  const rageBase = mix(baseCol, color('#20102a'), u.rage.mul(0.45));
  mat.colorNode = mix(rageBase, color('#d8f4ff'), u.hitFlash.mul(0.45));

  // 鳞面光滑黑曜石（0.18）vs 鳞缝粗糙（0.64）
  mat.roughnessNode = mix(float(0.62), float(0.18), scalePlate);
  mat.metalnessNode = mix(float(0.28), float(0.84), scalePlate);

  // 鳞缝呼吸煞气裂纹（一阶段冷青暗紫，二阶段炽亮紫红妖焰）
  const breathWave = sin(time.mul(3.2).sub(positionLocal.z.mul(1.4))).mul(0.32).add(0.68);
  const crackMask = scaleSeam.mul(smoothstep(-0.15, 0.55, veinNoise));
  const phase1CrackCol = mix(color('#1596a8'), color('#5b28a8'), iridFactor);
  const phase2CrackCol = mix(color('#c62bff'), color('#ff2855'), smoothstep(0.0, 0.8, veinNoise.add(0.35)));
  const crackCol = mix(phase1CrackCol, phase2CrackCol, u.rage);
  const crackEnergy = crackMask
    .mul(breathWave)
    .mul(float(0.55).add(u.rage.mul(1.75)).add(u.breathPulse.mul(0.85)));

  // 菲涅尔妖雾轮廓光
  const rimCol = mix(color('#22c8c8'), color('#e246ff'), u.rage);
  const rimEnergy = fresnel.mul(float(0.68).add(u.rage.mul(1.25)));

  // 受击瞬时强光
  const flashCol = color('#8cf8ff').mul(u.hitFlash.mul(2.4));

  mat.emissiveNode = crackCol.mul(crackEnergy).add(rimCol.mul(rimEnergy)).add(flashCol);
  return mat;
}

/**
 * 千年墨蛟王：鎏金横纹龙腹甲 TSL 材质
 */
function createDragonBellyMaterial(u: DragonShaderUniforms): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.34,
    metalness: 0.62,
  });

  const coord = uv();
  // 横向叠片腹甲刻痕
  const ribs = smoothstep(0.15, 0.55, abs(sin(coord.y.mul(Math.PI * 5.0))));
  const goldDark = color('#4e3b1f');
  const goldWarm = color('#b58d46');
  const bronzeJade = color('#2a4240');

  const bellyBase = mix(goldDark, mix(goldWarm, bronzeJade, float(0.28)), ribs);
  mat.colorNode = mix(bellyBase, color('#e6d6ff'), u.hitFlash.mul(0.35));
  mat.roughnessNode = mix(float(0.58), float(0.28), ribs);

  const groove = float(1.0).sub(ribs);
  const pulse = sin(time.mul(3.6)).mul(0.25).add(0.75);
  const grooveGlow = mix(color('#1d9e90'), color('#df38ff'), u.rage)
    .mul(groove)
    .mul(pulse)
    .mul(float(0.35).add(u.rage.mul(1.15)).add(u.breathPulse.mul(0.65)));

  mat.emissiveNode = grooveGlow.add(color('#ffe8a8').mul(u.hitFlash.mul(1.4)));
  return mat;
}

/**
 * 千年墨蛟王：古玉鎏金珊瑚龙角 TSL 材质（二阶段燃起紫电辉光）
 */
function createDragonHornMaterial(u: DragonShaderUniforms): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.24,
    metalness: 0.58,
  });

  const coord = uv();
  const viewDir = normalize(sub(cameraPosition, positionWorld));
  const fresnel = pow(sub(float(1.0), clamp(abs(dot(normalize(normalWorld), viewDir)), 0.0, 1.0)), float(2.2));

  // 角基深玄黑 -> 中段古玉鎏金 -> 角尖苍玉白金
  const rootCol = color('#1e222a');
  const jadeGold = color('#b89a56');
  const tipJade = color('#98e4ce');
  const baseGrad = mix(rootCol, jadeGold, smoothstep(0.05, 0.55, coord.y));
  const fullCol = mix(baseGrad, tipJade, smoothstep(0.62, 0.98, coord.y));

  mat.colorNode = mix(fullCol, color('#ffffff'), u.hitFlash.mul(0.35));

  // 沿角身奔涌的电弧流纹
  const arcWave = pow(
    sin(coord.y.mul(18.0).sub(time.mul(8.5)).add(coord.x.mul(6.28))).mul(0.5).add(0.5),
    float(5.0)
  );
  const tipGlow = smoothstep(0.45, 1.0, coord.y);
  const p1Glow = color('#3ee8c8').mul(tipGlow.mul(0.55).add(fresnel.mul(0.45)));
  const p2Glow = color('#d946ff')
    .mul(tipGlow.mul(1.3).add(arcWave.mul(2.1)).add(fresnel.mul(1.2)));

  mat.emissiveNode = mix(p1Glow, p2Glow, u.rage).add(
    color('#ff92ff').mul(u.breathPulse.mul(0.75)).add(color('#aaffff').mul(u.hitFlash.mul(1.6)))
  );
  return mat;
}

/**
 * 千年墨蛟王：背棘紫晶 / 腮鳍 / 半透明毒水尾鳍 TSL 材质
 */
function createDragonFinMaterial(
  u: DragonShaderUniforms,
  translucent = false
): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.2,
    metalness: 0.42,
    transparent: translucent,
    side: translucent ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: !translucent,
  });

  const coord = uv();
  const viewDir = normalize(sub(cameraPosition, positionWorld));
  const fresnel = pow(sub(float(1.0), clamp(abs(dot(normalize(normalWorld), viewDir)), 0.0, 1.0)), float(2.0));

  const darkCrystal = color('#161326');
  const p1Edge = color('#2ce6c2');
  const p2Edge = color('#df3cff');
  const edgeCol = mix(p1Edge, p2Edge, u.rage);

  const pulse = sin(time.mul(4.5).sub(positionLocal.y.mul(4.0))).mul(0.22).add(0.82);
  const vein = pow(sin(coord.x.mul(14.0).add(coord.y.mul(8.0))).mul(0.5).add(0.5), float(3.0));
  const tipMask = clamp(smoothstep(0.15, 0.95, coord.y).add(fresnel.mul(0.55)), 0.0, 1.0);

  mat.colorNode = mix(darkCrystal, edgeCol, tipMask.mul(0.78));
  mat.emissiveNode = edgeCol
    .mul(tipMask.mul(0.95).add(vein.mul(0.45)))
    .mul(pulse)
    .mul(float(1.15).add(u.rage.mul(1.35)).add(u.breathPulse.mul(0.85)))
    .add(color('#b8ffff').mul(u.hitFlash.mul(2.0)));

  if (translucent) {
    mat.opacityNode = clamp(float(0.48).add(tipMask.mul(0.38)), 0.35, 0.92);
  }
  return mat;
}

/**
 * 千年墨蛟王：龙瞳 / 口中妖丹核心 TSL 材质
 */
function createDragonCoreMaterial(
  u: DragonShaderUniforms,
  isEye: boolean
): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.1,
    metalness: 0.2,
  });

  const coord = uv();
  const pulse = sin(time.mul(isEye ? 5.0 : 7.5)).mul(0.24).add(0.92);

  if (isEye) {
    // 燃烧赤金龙瞳 + 中心冷酷竖瞳纹理
    const centered = coord.sub(vec2(0.5, 0.5)).mul(2.0);
    const slit = smoothstep(0.12, 0.24, abs(centered.x).mul(2.6).add(abs(centered.y).mul(0.35)));
    const irisCol = mix(color('#ff9c1a'), color('#ff1e3c'), clamp(length(centered), 0.0, 1.0));
    const rageIris = mix(irisCol, color('#ff28a8'), u.rage.mul(0.6));
    mat.colorNode = rageIris.mul(slit);
    mat.emissiveNode = rageIris
      .mul(slit)
      .mul(pulse)
      .mul(float(2.6).add(u.rage.mul(1.4)).add(u.breathPulse.mul(0.8)));
  } else {
    // 口内炙热紫红妖丹光核
    const swirl = mx_noise_float(positionLocal.mul(5.5).add(vec3(time.mul(1.8), time.mul(-1.4), 0.0)));
    const p1Core = mix(color('#24f0c0'), color('#a832ff'), clamp(swirl.mul(0.6).add(0.5), 0.0, 1.0));
    const p2Core = mix(color('#ff2e63'), color('#e246ff'), clamp(swirl.mul(0.6).add(0.5), 0.0, 1.0));
    const col = mix(p1Core, p2Core, clamp(u.rage.add(u.breathPulse.mul(0.7)), 0.0, 1.0));
    mat.colorNode = col;
    mat.emissiveNode = col
      .mul(pulse)
      .mul(float(2.2).add(u.rage.mul(1.8)).add(u.breathPulse.mul(2.2)));
  }

  return mat;
}

/**
 * 千年墨蛟王：旋转太古妖雾法阵环 / 二阶段紫黑妖气缠绕环 TSL 材质
 */
function createDragonAuraRingMaterial(
  u: DragonShaderUniforms,
  isRageOnly: boolean
): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const coord = uv();
  const wave = sin(coord.x.mul(Math.PI * 16.0).sub(time.mul(isRageOnly ? 6.5 : 3.2)))
    .mul(0.5)
    .add(0.5);
  const edgeFade = sin(coord.y.mul(Math.PI));
  const streak = pow(wave, float(2.0)).mul(0.65).add(0.35);

  const p1Col = color('#20d8b6');
  const p2Col = color('#c834ff');
  const col = mix(p1Col, p2Col, isRageOnly ? float(1.0) : u.rage);

  mat.colorNode = col.mul(streak.mul(isRageOnly ? 2.4 : 1.75));
  const baseOpacity = isRageOnly ? u.rage.mul(0.85) : float(0.48).add(u.rage.mul(0.38));
  mat.opacityNode = clamp(edgeFade.mul(streak).mul(baseOpacity), 0.0, 0.95);
  return mat;
}

/**
 * 血瞳妖狼：暗影毛皮 + 血色菲涅尔边光 TSL 材质
 */
function createWolfFurMaterial(hitFlash: FloatUniform, isMane = false): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: isMane ? 0.68 : 0.78,
    metalness: 0.14,
  });

  const viewDir = normalize(sub(cameraPosition, positionWorld));
  const fresnel = pow(sub(float(1.0), clamp(abs(dot(normalize(normalWorld), viewDir)), 0.0, 1.0)), float(2.4));

  // 拉丝毛皮程序化噪点
  const furNoise = mx_noise_float(vec3(positionLocal.x.mul(9.0), positionLocal.y.mul(5.5), positionLocal.z.mul(14.0)));
  const darkCoat = color(isMane ? '#16111c' : '#1b1f29');
  const silverTip = color(isMane ? '#3d2438' : '#353d4f');
  const baseCol = mix(darkCoat, silverTip, clamp(furNoise.mul(0.55).add(0.45), 0.0, 1.0));

  mat.colorNode = mix(baseCol, color('#ffccd5'), hitFlash.mul(0.5));
  mat.roughnessNode = mix(float(0.85), float(0.52), clamp(furNoise.mul(0.5).add(0.5), 0.0, 1.0));

  // 血色妖雾边缘轮廓光
  const bloodRim = color('#ff2848').mul(fresnel.mul(isMane ? 0.95 : 0.65));
  mat.emissiveNode = bloodRim.add(color('#ff687c').mul(hitFlash.mul(2.0)));
  return mat;
}

/**
 * 血煞傀儡：雕花玄铁古魔重甲 + 裂纹岩浆发光 TSL 材质
 */
function createPuppetArmorMaterial(
  hitFlash: FloatUniform,
  isBronze = false
): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.34,
    metalness: 0.82,
  });

  const viewDir = normalize(sub(cameraPosition, positionWorld));
  const fresnel = pow(sub(float(1.0), clamp(abs(dot(normalize(normalWorld), viewDir)), 0.0, 1.0)), float(2.3));

  const n = mx_fractal_noise_float(positionLocal.mul(3.2), 3, 2.0, 0.5);
  const ironDark = color(isBronze ? '#3c2a1c' : '#17131d');
  const ironEdge = color(isBronze ? '#8c6538' : '#382c42');
  const base = mix(ironDark, ironEdge, clamp(n.mul(0.5).add(0.5).add(fresnel.mul(0.35)), 0.0, 1.0));

  mat.colorNode = mix(base, color('#ffd4dc'), hitFlash.mul(0.45));
  mat.roughnessNode = mix(float(0.44), float(0.22), clamp(n.mul(0.5).add(0.5), 0.0, 1.0));

  // 程序化裂纹岩浆煞气缝隙
  const crackRaw = float(1.0).sub(clamp(abs(n).mul(4.8), 0.0, 1.0));
  const lavaCrack = pow(crackRaw, float(3.2));
  const lavaPulse = sin(time.mul(3.4).add(positionLocal.y.mul(3.0))).mul(0.28).add(0.76);
  const lavaCol = mix(color('#ff1c3e'), color('#ff7a24'), lavaCrack);

  mat.emissiveNode = lavaCol
    .mul(lavaCrack.mul(lavaPulse).mul(isBronze ? 1.55 : 1.15))
    .add(color('#c81c40').mul(fresnel.mul(0.48)))
    .add(color('#ff889a').mul(hitFlash.mul(2.1)));
  return mat;
}

/**
 * 血煞傀儡：血煞巨刃 & 魔核 TSL 材质
 */
function createPuppetBloodEnergyMaterial(hitFlash: FloatUniform): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.16,
    metalness: 0.45,
  });

  const coord = uv();
  const flow = sin(coord.y.mul(16.0).sub(time.mul(6.2))).mul(0.28).add(0.86);
  const edgeMask = smoothstep(0.15, 0.85, coord.x);
  const darkBlood = color('#4f0a1b');
  const hotCrimson = color('#ff224a');
  const coreCol = mix(darkBlood, hotCrimson, edgeMask);

  mat.colorNode = coreCol;
  mat.emissiveNode = mix(color('#ff183e'), color('#ff6848'), edgeMask)
    .mul(flow)
    .mul(float(2.15).add(hitFlash.mul(1.8)));
  return mat;
}

// ============================================================================
// 三、终极 BOSS：千年墨蛟王 3D 雕塑构建器（东方古蛟巨龙级重塑）
// ============================================================================

interface DragonLegRig {
  upperPivot: THREE.Group;
  lowerPivot: THREE.Group;
  side: -1 | 1;
  isFront: boolean;
}

export function buildInkFloodDragonModel(): MonsterModelRig {
  const group = new THREE.Group();
  group.name = 'InkFloodDragonBOSS';

  const u: DragonShaderUniforms = {
    rage: makeFloatUniform(0),
    hitFlash: makeFloatUniform(0),
    breathPulse: makeFloatUniform(0),
  };

  const scaleMat = createDragonScaleMaterial(u);
  const bellyMat = createDragonBellyMaterial(u);
  const hornMat = createDragonHornMaterial(u);
  const finMat = createDragonFinMaterial(u, false);
  const finTranslucentMat = createDragonFinMaterial(u, true);
  const eyeMat = createDragonCoreMaterial(u, true);
  const mouthCoreMat = createDragonCoreMaterial(u, false);
  const fangMat = new THREE.MeshStandardNodeMaterial({
    color: '#efe7d6',
    emissive: new THREE.Color('#2a4842'),
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.18,
  });

  // --------------------------------------------------------------------------
  // 1. 雕塑级东方蛟龙首（独立 headRoot，绝非单一方块！）
  // --------------------------------------------------------------------------
  const headRoot = new THREE.Group();
  headRoot.name = 'DragonHeadRoot';
  headRoot.position.set(0, 4.0, -3.2);
  group.add(headRoot);

  // 1.1 流线型棱角上颚龙颅 + 长吻（沿 -Z 向前延伸，约 2.65m）
  const skullGeo = createOrganicLoftGeometry(
    [
      { z: 0.95, y: 0.08, rx: 0.92, ryTop: 0.72, ryBottom: 0.56, ridge: 0.25 }, // 枕骨后颈接合
      { z: 0.35, y: 0.16, rx: 1.06, ryTop: 0.84, ryBottom: 0.44, ridge: 0.35 }, // 宽阔颞骨与额顶
      { z: -0.38, y: 0.12, rx: 0.96, ryTop: 0.72, ryBottom: 0.32, ridge: 0.42, flatBottom: 0.65 }, // 眉眶区
      { z: -1.12, y: 0.04, rx: 0.7, ryTop: 0.48, ryBottom: 0.22, ridge: 0.48, flatBottom: 0.75 }, // 长龙吻中段
      { z: -1.85, y: 0.06, rx: 0.58, ryTop: 0.42, ryBottom: 0.2, ridge: 0.3, flatBottom: 0.7 }, // 微翘鼻翼宽突
      { z: -2.28, y: 0.0, rx: 0.32, ryTop: 0.22, ryBottom: 0.14, ridge: 0.15, flatBottom: 0.5 }, // 吻端收尖
    ],
    14,
    true
  );
  const skullMesh = new THREE.Mesh(skullGeo, scaleMat);
  skullMesh.castShadow = true;
  headRoot.add(skullMesh);

  // 1.2 立体眉骨、鼻梁玄脊、颊甲与燃烧赤金龙瞳
  for (const side of [-1, 1] as const) {
    // 高耸弧形眉弓骨棱
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.42, 0.56, -1.05),
      new THREE.Vector3(side * 0.78, 0.68, -0.45),
      new THREE.Vector3(side * 0.94, 0.62, 0.28),
    ]);
    const browGeo = createTaperedTubeGeometry(
      browCurve,
      10,
      (t) => 0.13 + Math.sin(t * Math.PI) * 0.12,
      7,
      1.2,
      0.8
    );
    const browMesh = new THREE.Mesh(browGeo, scaleMat);
    headRoot.add(browMesh);

    // 立体颊骨护鳞棱
    const cheekCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.62, -0.05, -1.55),
      new THREE.Vector3(side * 0.96, -0.02, -0.55),
      new THREE.Vector3(side * 1.12, 0.06, 0.52),
    ]);
    const cheekGeo = createTaperedTubeGeometry(
      cheekCurve,
      8,
      (t) => 0.12 + Math.sin(t * Math.PI) * 0.1,
      6,
      1.1,
      0.75
    );
    headRoot.add(new THREE.Mesh(cheekGeo, scaleMat));

    // 深邃眼眶与燃烧赤金龙瞳
    const eyeSocket = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), scaleMat);
    eyeSocket.position.set(side * 0.74, 0.34, -0.52);
    eyeSocket.scale.set(0.75, 0.82, 1.2);
    headRoot.add(eyeSocket);

    const eyeBall = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), eyeMat);
    eyeBall.position.set(side * 0.78, 0.34, -0.56);
    eyeBall.scale.set(0.72, 0.78, 1.05);
    eyeBall.rotation.y = side * 0.38;
    headRoot.add(eyeBall);

    // 鼻翼隆起鳞突
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), scaleMat);
    nostril.position.set(side * 0.34, 0.24, -1.86);
    nostril.scale.set(1.0, 0.75, 1.45);
    headRoot.add(nostril);
  }

  // 鼻梁中央鎏金额冠骨脊 + 眉心妖煞晶核
  const foreheadCrest = new THREE.Mesh(createCurvedFinGeometry(0.62, 0.85, 0.42, 0.08), hornMat);
  foreheadCrest.position.set(0, 0.62, -0.32);
  headRoot.add(foreheadCrest);

  const browCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), finMat);
  browCrystal.scale.set(0.7, 1.35, 0.9);
  browCrystal.position.set(0, 0.66, -0.78);
  browCrystal.rotation.x = 0.45;
  headRoot.add(browCrystal);

  // 1.3 独立可张合下颚枢轴（哮天 / 施法 / 扑咬时大张血口）
  const lowerJawPivot = new THREE.Group();
  lowerJawPivot.name = 'DragonLowerJawPivot';
  lowerJawPivot.position.set(0, -0.22, 0.15);
  headRoot.add(lowerJawPivot);

  const lowerJawGeo = createOrganicLoftGeometry(
    [
      { z: 0.25, y: 0.0, rx: 0.78, ryTop: 0.18, ryBottom: 0.36, flatBottom: 0.35 },
      { z: -0.55, y: -0.05, rx: 0.66, ryTop: 0.15, ryBottom: 0.32, flatBottom: 0.45 },
      { z: -1.45, y: -0.06, rx: 0.48, ryTop: 0.12, ryBottom: 0.26, flatBottom: 0.4 },
      { z: -2.02, y: -0.02, rx: 0.24, ryTop: 0.1, ryBottom: 0.16, flatBottom: 0.25 },
    ],
    12,
    true
  );
  const lowerJawMesh = new THREE.Mesh(lowerJawGeo, scaleMat);
  lowerJawMesh.castShadow = true;
  lowerJawPivot.add(lowerJawMesh);

  // 下颌喉部鎏金腹鳞片与下巴逆鳞龙须
  const chinBeardCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.24, -1.65),
    new THREE.Vector3(0, -0.56, -1.3),
    new THREE.Vector3(0, -0.78, -0.7),
  ]);
  const chinBeard = new THREE.Mesh(
    createTaperedTubeGeometry(chinBeardCurve, 8, (t) => 0.14 * (1 - t * 0.78), 6, 1.3, 0.65),
    finMat
  );
  lowerJawPivot.add(chinBeard);

  // 1.4 锋利弯曲上下獠牙（共 16 颗，前犬牙修长外露）
  const upperFangCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.22, -0.04),
    new THREE.Vector3(0, -0.44, 0.03),
  ]);
  const upperLongFangGeo = createTaperedTubeGeometry(
    upperFangCurve,
    6,
    (t) => 0.068 * (1 - t * 0.92),
    6
  );
  const smallFangGeo = createTaperedTubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.24, 0.02),
    ]),
    4,
    (t) => 0.048 * (1 - t * 0.9),
    5
  );

  for (const side of [-1, 1] as const) {
    // 上颚前大犬牙
    const fangFront = new THREE.Mesh(upperLongFangGeo, fangMat);
    fangFront.position.set(side * 0.42, -0.08, -1.82);
    fangFront.rotation.z = side * 0.08;
    headRoot.add(fangFront);

    // 上颚侧排獠牙 3 颗
    for (let k = 0; k < 3; k++) {
      const f = new THREE.Mesh(smallFangGeo, fangMat);
      f.position.set(side * (0.48 + k * 0.07), -0.08, -1.42 + k * 0.36);
      f.scale.setScalar(1.05 - k * 0.12);
      headRoot.add(f);
    }

    // 下颚前反弯犬牙
    const lowerFront = new THREE.Mesh(upperLongFangGeo, fangMat);
    lowerFront.position.set(side * 0.32, 0.06, -1.78);
    lowerFront.rotation.x = Math.PI;
    lowerFront.rotation.z = -side * 0.12;
    lowerFront.scale.setScalar(0.86);
    lowerJawPivot.add(lowerFront);

    // 下颚侧牙 3 颗
    for (let k = 0; k < 3; k++) {
      const f = new THREE.Mesh(smallFangGeo, fangMat);
      f.position.set(side * (0.42 + k * 0.06), 0.06, -1.35 + k * 0.34);
      f.rotation.x = Math.PI;
      f.scale.setScalar(0.85 - k * 0.1);
      lowerJawPivot.add(f);
    }
  }

  // 1.5 口内炙热紫红妖丹 / 毒焰光核 + 旋转妖环
  const mouthCoreGroup = new THREE.Group();
  mouthCoreGroup.position.set(0, -0.14, -1.08);
  headRoot.add(mouthCoreGroup);

  const mouthCoreOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 2), mouthCoreMat);
  mouthCoreGroup.add(mouthCoreOrb);

  const mouthCoreHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.045, 6, 18),
    mouthCoreMat
  );
  mouthCoreGroup.add(mouthCoreHalo);

  // 1.6 头顶高耸弯曲分叉的古玉鎏金珊瑚状蛟龙双角（主干 + 双分叉枝桠）
  for (const side of [-1, 1] as const) {
    const hornGroup = new THREE.Group();
    hornGroup.position.set(side * 0.56, 0.62, 0.25);
    headRoot.add(hornGroup);

    // 角基玄鳞环座
    const hornBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.28, 8), scaleMat);
    hornBase.rotation.set(-0.55, 0, -side * 0.32);
    hornGroup.add(hornBase);

    // 优雅 S 形弯曲主干（长约 3.1m）
    const mainHornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.38, 0.72, 0.65),
      new THREE.Vector3(side * 0.82, 1.52, 1.48),
      new THREE.Vector3(side * 1.04, 2.38, 2.02),
      new THREE.Vector3(side * 0.88, 3.05, 2.32),
    ]);
    const mainHornMesh = new THREE.Mesh(
      createTaperedTubeGeometry(mainHornCurve, 16, (t) => 0.22 * Math.pow(1 - t * 0.86, 0.9), 8),
      hornMat
    );
    mainHornMesh.castShadow = true;
    hornGroup.add(mainHornMesh);

    // 前向珊瑚分叉 1
    const tine1Curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.52, 0.98, 0.92),
      new THREE.Vector3(side * 0.78, 1.58, 0.62),
      new THREE.Vector3(side * 0.92, 2.12, 0.38),
    ]);
    hornGroup.add(
      new THREE.Mesh(
        createTaperedTubeGeometry(tine1Curve, 10, (t) => 0.13 * (1 - t * 0.88), 7),
        hornMat
      )
    );

    // 外侧珊瑚分叉 2
    const tine2Curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.88, 1.82, 1.68),
      new THREE.Vector3(side * 1.42, 2.25, 1.82),
      new THREE.Vector3(side * 1.72, 2.66, 1.65),
    ]);
    hornGroup.add(
      new THREE.Mesh(
        createTaperedTubeGeometry(tine2Curve, 9, (t) => 0.11 * (1 - t * 0.88), 6),
        hornMat
      )
    );
  }

  // 1.7 鼻翼双侧长长的 S 形动态龙须（带独立枢轴飘动）
  const whiskers: Array<{ pivot: THREE.Group; side: -1 | 1 }> = [];
  for (const side of [-1, 1] as const) {
    const whiskerPivot = new THREE.Group();
    whiskerPivot.position.set(side * 0.5, 0.08, -1.85);
    headRoot.add(whiskerPivot);

    const whiskerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.72, -0.18, -0.38),
      new THREE.Vector3(side * 1.48, 0.24, 0.32),
      new THREE.Vector3(side * 2.15, -0.26, 1.38),
      new THREE.Vector3(side * 2.68, 0.15, 2.45),
    ]);
    const whiskerMesh = new THREE.Mesh(
      createTaperedTubeGeometry(whiskerCurve, 18, (t) => 0.068 * Math.pow(1 - t * 0.86, 1.15), 6),
      finMat
    );
    whiskerPivot.add(whiskerMesh);
    whiskers.push({ pivot: whiskerPivot, side });
  }

  // 1.8 颈后扇形锯齿状腮鳍 / 玄麟龙鬃（极具国漫威严轮廓）
  const gillFins: Array<{ mesh: THREE.Object3D; side: -1 | 1; baseRotY: number }> = [];
  for (const side of [-1, 1] as const) {
    for (let k = 0; k < 4; k++) {
      const finLen = 1.15 + k * 0.22;
      const finMesh = new THREE.Mesh(
        createCurvedFinGeometry(finLen, 0.36, 0.45 + k * 0.08, 0.055),
        k % 2 === 0 ? finTranslucentMat : finMat
      );
      finMesh.position.set(side * (0.95 - k * 0.06), 0.35 - k * 0.24, 0.58 + k * 0.12);
      const baseRotY = side * (0.42 + k * 0.14);
      finMesh.rotation.set(-0.35 - k * 0.12, baseRotY, -side * (1.02 + k * 0.18));
      headRoot.add(finMesh);
      gillFins.push({ mesh: finMesh, side, baseRotY });
    }
  }
  // 颈背玄麟龙鬃簇
  for (let m = 0; m < 3; m++) {
    const mane = new THREE.Mesh(
      createCurvedFinGeometry(1.05 - m * 0.12, 0.42, 0.65, 0.07),
      finMat
    );
    mane.position.set(0, 0.72 - m * 0.08, 0.55 + m * 0.34);
    mane.rotation.x = -0.22;
    headRoot.add(mane);
  }

  // --------------------------------------------------------------------------
  // 2. 26 节紧密叠瓦流线蛟龙躯干（无断节！含背甲、鎏金腹甲、侧护鳞、弧弯紫晶背棘、双片毒水尾鳍）
  // --------------------------------------------------------------------------
  const SEG_COUNT = 26;
  const segments: THREE.Group[] = [];
  const segBaseZ: number[] = [];
  const segRadii: number[] = [];

  // 共享基础躯干单元几何体（按节缩放，极大优化显存与性能）
  const segBodyGeo = new THREE.SphereGeometry(1.0, 14, 10);
  segBodyGeo.scale(1.04, 0.92, 1.42); // 沿 Z 拉长以紧密叠瓦咬合

  // rotateX(PI/2) 后原 +Z 弧面落于 -Y 正下方，精准包覆龙腹
  const segBellyGeo = new THREE.CylinderGeometry(
    0.86,
    0.88,
    1.56,
    10,
    1,
    false,
    -Math.PI * 0.44,
    Math.PI * 0.88
  );
  segBellyGeo.rotateX(Math.PI * 0.5);

  const sideScalePlateGeo = createCurvedFinGeometry(0.62, 0.48, 0.35, 0.06);
  const dorsalSpineGeo = createCurvedFinGeometry(1.25, 0.56, 0.72, 0.085);

  let zCursor = -2.28;
  for (let i = 0; i < SEG_COUNT; i++) {
    const t = i / (SEG_COUNT - 1);
    // 轮廓半径曲线：颈部 0.78 -> 胸肩饱满 1.12 -> 中段雄浑 0.96 -> 尾尖优雅收细至 0.16
    let radius: number;
    if (t < 0.16) {
      radius = THREE.MathUtils.lerp(0.76, 1.12, t / 0.16);
    } else if (t < 0.55) {
      radius = THREE.MathUtils.lerp(1.12, 0.86, (t - 0.16) / 0.39);
    } else {
      radius = THREE.MathUtils.lerp(0.86, 0.16, Math.pow((t - 0.55) / 0.45, 1.18));
    }
    segRadii.push(radius);

    // 紧密步长：约为 0.78 * radius，确保与前后节重叠 38%+ 形成丝滑叠瓦龙身
    const step = Math.max(0.32, radius * 0.76);
    if (i > 0) {
      zCursor += step;
    }
    segBaseZ.push(zCursor);

    const segGroup = new THREE.Group();
    segGroup.position.set(0, 3.6, zCursor);

    // 黑曜石光滑龙背躯干
    const bodyMesh = new THREE.Mesh(segBodyGeo, scaleMat);
    bodyMesh.scale.setScalar(radius);
    bodyMesh.castShadow = i % 2 === 0;
    segGroup.add(bodyMesh);

    // 饱满鎏金横纹龙腹甲
    const bellyMesh = new THREE.Mesh(segBellyGeo, bellyMat);
    bellyMesh.scale.set(radius * 0.98, radius * 0.94, radius * 0.96);
    bellyMesh.position.y = -radius * 0.16;
    segGroup.add(bellyMesh);

    // 左右微翘护体侧鳞甲（每两节或核心躯段装设，强化叠瓦层次）
    if (i < SEG_COUNT - 3 && i % 2 === 0) {
      for (const side of [-1, 1] as const) {
        const plate = new THREE.Mesh(sideScalePlateGeo, scaleMat);
        plate.position.set(side * radius * 0.86, radius * 0.1, 0);
        plate.rotation.set(-0.18, side * 0.28, -side * 1.25);
        plate.scale.setScalar(radius * 0.78);
        segGroup.add(plate);
      }
    }

    // 脊背刀锋弧弯玄黑紫晶背棘（从颈部渐大再向尾尖收细）
    if (i < SEG_COUNT - 1) {
      const spineScale = radius * (0.95 + Math.sin(t * Math.PI) * 0.42);
      const spine = new THREE.Mesh(dorsalSpineGeo, i % 3 === 0 ? finTranslucentMat : finMat);
      spine.position.set(0, radius * 0.72, 0.08);
      spine.scale.set(spineScale * 0.85, spineScale * 1.05, spineScale * 0.95);
      segGroup.add(spine);
    }

    // 尾端双片半透明锋利毒水尾鳍 + 尾棘
    if (i === SEG_COUNT - 1) {
      for (const side of [-1, 1] as const) {
        const tailBlade = new THREE.Mesh(
          createCurvedFinGeometry(2.45, 0.72, 0.95, 0.05),
          finTranslucentMat
        );
        tailBlade.position.set(side * 0.06, 0.0, 0.15);
        tailBlade.rotation.set(Math.PI * 0.46, side * 0.24, -side * 0.58);
        segGroup.add(tailBlade);
      }
      // 尾尖中央骨刺
      const tailSpike = new THREE.Mesh(
        createCurvedFinGeometry(1.85, 0.34, 0.2, 0.06),
        hornMat
      );
      tailSpike.rotation.x = Math.PI * 0.5;
      tailSpike.position.z = 0.22;
      segGroup.add(tailSpike);
    }

    group.add(segGroup);
    segments.push(segGroup);
  }

  // --------------------------------------------------------------------------
  // 3. 强健四肢龙爪（肩甲 + 弯曲上臂/肘刺 + 小臂 + 4 根弧弯锋利龙爪）
  // --------------------------------------------------------------------------
  const legs: DragonLegRig[] = [];

  const createDragonLeg = (
    parentSeg: THREE.Group,
    side: -1 | 1,
    isFront: boolean,
    scale: number
  ): DragonLegRig => {
    const upperPivot = new THREE.Group();
    upperPivot.position.set(side * 0.92 * scale, -0.24 * scale, 0);
    parentSeg.add(upperPivot);

    // 雕纹肩/胯重鳞甲
    const shoulderArmor = new THREE.Mesh(
      createCurvedFinGeometry(0.95 * scale, 0.72 * scale, 0.35 * scale, 0.14 * scale),
      scaleMat
    );
    shoulderArmor.rotation.set(-0.25, side * 0.35, -side * 1.15);
    upperPivot.add(shoulderArmor);

    // 强健上臂/大腿
    const upperCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.42 * scale, -0.52 * scale, 0.28 * scale),
      new THREE.Vector3(side * 0.52 * scale, -1.08 * scale, 0.48 * scale),
    ]);
    const upperLimb = new THREE.Mesh(
      createTaperedTubeGeometry(upperCurve, 8, (t) => (0.32 - t * 0.1) * scale, 7),
      scaleMat
    );
    upperLimb.castShadow = true;
    upperPivot.add(upperLimb);

    // 肘节/膝节枢轴
    const lowerPivot = new THREE.Group();
    lowerPivot.position.set(side * 0.52 * scale, -1.08 * scale, 0.48 * scale);
    upperPivot.add(lowerPivot);

    // 肘后倒刺鳍
    const elbowFin = new THREE.Mesh(
      createCurvedFinGeometry(0.68 * scale, 0.24 * scale, 0.32 * scale, 0.05 * scale),
      finMat
    );
    elbowFin.rotation.set(0.85, 0, -side * 0.25);
    lowerPivot.add(elbowFin);

    // 小臂/小腿向前下方折曲
    const lowerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.08 * scale, -0.56 * scale, -0.38 * scale),
      new THREE.Vector3(0, -1.02 * scale, -0.78 * scale),
    ]);
    const lowerLimb = new THREE.Mesh(
      createTaperedTubeGeometry(lowerCurve, 8, (t) => (0.22 - t * 0.06) * scale, 7),
      scaleMat
    );
    lowerPivot.add(lowerLimb);

    // 龙掌 + 4 根弧弯锋利古金龙爪（3 前 1 后）
    const pawGroup = new THREE.Group();
    pawGroup.position.set(0, -1.02 * scale, -0.78 * scale);
    lowerPivot.add(pawGroup);

    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.22 * scale, 8, 8), scaleMat);
    palm.scale.set(1.25, 0.72, 1.35);
    pawGroup.add(palm);

    const clawConfigs: Array<{ yaw: number; len: number; zOff: number }> = [
      { yaw: -0.42, len: 0.68, zOff: -0.18 },
      { yaw: 0.0, len: 0.82, zOff: -0.22 },
      { yaw: 0.42, len: 0.68, zOff: -0.18 },
      { yaw: Math.PI, len: 0.54, zOff: 0.16 },
    ];
    for (const cfg of clawConfigs) {
      const clawPivot = new THREE.Group();
      clawPivot.position.set(0, -0.02, cfg.zOff * scale);
      clawPivot.rotation.y = cfg.yaw;
      const clawCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -0.12 * scale, -cfg.len * 0.55 * scale),
        new THREE.Vector3(0, -0.46 * scale, -cfg.len * scale),
      ]);
      const clawMesh = new THREE.Mesh(
        createTaperedTubeGeometry(clawCurve, 7, (t) => 0.072 * scale * (1 - t * 0.9), 6),
        hornMat
      );
      clawPivot.add(clawMesh);
      pawGroup.add(clawPivot);
    }

    return { upperPivot, lowerPivot, side, isFront };
  };

  // 前肢挂在第 4 节（胸肩），后肢挂在第 14 节（腰胯）
  legs.push(createDragonLeg(segments[4], -1, true, 0.96));
  legs.push(createDragonLeg(segments[4], 1, true, 0.96));
  legs.push(createDragonLeg(segments[14], -1, false, 0.82));
  legs.push(createDragonLeg(segments[14], 1, false, 0.82));

  // --------------------------------------------------------------------------
  // 4. 周身太古妖气环 & 二阶段狂暴紫黑缠绕环
  // --------------------------------------------------------------------------
  const groundAuraMat = createDragonAuraRingMaterial(u, false);
  const groundAuraRing = new THREE.Mesh(
    new THREE.CylinderGeometry(4.6, 4.9, 0.48, 40, 1, true),
    groundAuraMat
  );
  groundAuraRing.position.y = 0.42;
  group.add(groundAuraRing);

  const rageRingMat = createDragonAuraRingMaterial(u, true);
  const rageRing1 = new THREE.Mesh(
    new THREE.CylinderGeometry(3.5, 3.5, 0.52, 32, 1, true),
    rageRingMat
  );
  rageRing1.position.set(0, 4.15, -0.5);
  rageRing1.rotation.set(0.45, 0, 0.34);
  group.add(rageRing1);

  const rageRing2 = new THREE.Mesh(
    new THREE.CylinderGeometry(3.9, 3.9, 0.44, 32, 1, true),
    rageRingMat
  );
  rageRing2.position.set(0, 4.3, 1.8);
  rageRing2.rotation.set(-0.48, 0, -0.4);
  group.add(rageRing2);

  // 预分配临时向量避免每帧 GC
  const tmpPosCurr = new THREE.Vector3();
  const tmpPosNext = new THREE.Vector3();
  const tmpTangent = new THREE.Vector3();
  let smoothedRage = 0;
  let smoothedHeadYaw = 0;
  let smoothedHeadPitch = 0;

  // --------------------------------------------------------------------------
  // 5. 三维威压腾蛇游动 + 龙头凝视 + 咆哮俯冲动画
  // --------------------------------------------------------------------------
  const updateAnimation = (params: MonsterAnimParams): void => {
    const { dt, elapsed, phase, attackAnimTimer, attackSkillType, hitFlash, targetLocalDir } = params;

    // 平滑过渡二阶段狂暴态
    const targetRage = phase === 2 ? 1.0 : 0.0;
    smoothedRage = THREE.MathUtils.lerp(smoothedRage, targetRage, Math.min(1, dt * 2.8));
    u.rage.value = smoothedRage;
    u.hitFlash.value = hitFlash;

    // 蓄力咆哮/施法脉冲（0~1）
    const roarIntensity = clamp01(attackAnimTimer * 1.15);
    u.breathPulse.value = roarIntensity;

    const waveSpeed = 2.9 + smoothedRage * 1.75;
    const isLunge = attackAnimTimer > 0 && attackSkillType === 1;
    const isRoar = attackAnimTimer > 0 && (attackSkillType === 0 || attackSkillType === 2);

    // 龙头腾跃姿态：蓄力咆哮时仰首挺胸，俯冲撕咬时低头前扑（保持龙爪与躯体凌空绝不穿地）
    const headBaseY =
      4.7 +
      Math.sin(elapsed * waveSpeed * 0.72) * 0.4 +
      (isRoar ? 0.9 * roarIntensity : 0) -
      (isLunge ? 0.72 * roarIntensity : 0);
    const headBaseX = Math.sin(elapsed * waveSpeed) * 0.62;
    const headBaseZ = -3.15 - (isLunge ? 1.15 * roarIntensity : 0);

    headRoot.position.set(headBaseX, headBaseY, headBaseZ);

    // 龙头凝视追踪玩家方向（受自然颈部角度限制）
    let desiredYaw = Math.sin(elapsed * waveSpeed) * 0.22;
    let desiredPitch = Math.cos(elapsed * waveSpeed * 0.72) * 0.1;
    if (targetLocalDir && targetLocalDir.lengthSq() > 0.001) {
      const lookYaw = THREE.MathUtils.clamp(Math.atan2(-targetLocalDir.x, -targetLocalDir.z), -0.58, 0.58);
      const lookPitch = THREE.MathUtils.clamp(targetLocalDir.y * 0.42, -0.32, 0.36);
      desiredYaw = lookYaw * 0.72 + desiredYaw * 0.28;
      desiredPitch = lookPitch * 0.65 + desiredPitch * 0.35;
    }
    if (isRoar) {
      desiredPitch += 0.42 * roarIntensity;
    } else if (isLunge) {
      desiredPitch -= 0.28 * roarIntensity;
    }
    smoothedHeadYaw = THREE.MathUtils.lerp(smoothedHeadYaw, desiredYaw, Math.min(1, dt * 6.5));
    smoothedHeadPitch = THREE.MathUtils.lerp(smoothedHeadPitch, desiredPitch, Math.min(1, dt * 6.5));
    headRoot.rotation.set(
      smoothedHeadPitch,
      smoothedHeadYaw,
      -Math.sin(elapsed * waveSpeed) * 0.14
    );

    // 独立下颚张合：平时呼吸微张，施法咆哮/俯冲撕咬时大张血盆大口！
    const idleJaw = 0.14 + Math.abs(Math.sin(elapsed * (2.6 + smoothedRage * 1.4))) * 0.18;
    const actionJaw = roarIntensity * (isRoar ? 0.68 : 0.56);
    lowerJawPivot.rotation.x = Math.min(0.84, idleJaw + actionJaw);

    // 口中妖丹剧烈脉动 + 自转
    const coreScale = 0.88 + Math.sin(elapsed * 8.0) * 0.12 + smoothedRage * 0.25 + roarIntensity * 0.62;
    mouthCoreGroup.scale.setScalar(coreScale);
    mouthCoreHalo.rotation.z = elapsed * (3.2 + smoothedRage * 4.0);
    mouthCoreHalo.rotation.x = Math.sin(elapsed * 2.4) * 0.55;

    // 龙须与腮鳍动态飘扬
    for (const w of whiskers) {
      w.pivot.rotation.y = Math.sin(elapsed * 3.8 + w.side * 0.9) * 0.26;
      w.pivot.rotation.z = Math.cos(elapsed * 3.1 + w.side) * 0.18;
    }
    for (const g of gillFins) {
      g.mesh.rotation.y = g.baseRotY + g.side * (Math.sin(elapsed * 4.5) * 0.08 + roarIntensity * 0.24);
    }

    // 26 节无缝 3D S 形空中腾蛇脊柱计算
    // 先算各节 3D 空间位置，再按相邻节切线精准对齐每节的俯仰与偏航，彻底消除断节！
    const segPositions: THREE.Vector3[] = [];
    for (let i = 0; i < SEG_COUNT; i++) {
      const t = i / (SEG_COUNT - 1);
      const phaseLag = i * 0.34;
      const swayAmp = 0.62 + Math.sin(t * Math.PI * 0.92) * 1.55 + t * 0.95;
      const liftAmp = 0.38 + Math.sin(t * Math.PI) * 0.65;

      // 经典东方神龙盘旋拱起曲线：颈部高昂 -> 胸背雄浑 -> 腰部凌空弓起 -> 尾部优雅飘扬
      const spineArchY =
        4.55 -
        t * 1.65 +
        Math.sin(t * Math.PI * 2.15 - 0.35) * 0.88 +
        (isRoar ? Math.max(0, 1 - t * 2.5) * 0.68 * roarIntensity : 0);

      const sx = Math.sin(elapsed * waveSpeed - phaseLag) * swayAmp;
      const sy = Math.max(1.85, spineArchY + Math.cos(elapsed * waveSpeed * 0.72 - phaseLag * 0.9) * liftAmp);
      const sz = segBaseZ[i] - (isLunge ? Math.max(0, 1 - t * 1.8) * 1.0 * roarIntensity : 0);

      // 让第 0 节颈根紧密衔接 headRoot 后枕
      if (i === 0) {
        segPositions.push(new THREE.Vector3(headBaseX * 0.88, headBaseY - 0.22, headBaseZ + 0.95));
      } else {
        segPositions.push(new THREE.Vector3(sx, sy, sz));
      }
    }

    for (let i = 0; i < SEG_COUNT; i++) {
      const seg = segments[i];
      tmpPosCurr.copy(segPositions[i]);
      seg.position.copy(tmpPosCurr);

      // 计算脊柱朝前切线方向（指向 -Z 为前）
      if (i === 0) {
        tmpPosNext.copy(headRoot.position);
        tmpTangent.subVectors(tmpPosNext, tmpPosCurr);
      } else {
        tmpTangent.subVectors(segPositions[i - 1], tmpPosCurr);
      }
      if (tmpTangent.lengthSq() > 0.0001) {
        tmpTangent.normalize();
        const yaw = Math.atan2(-tmpTangent.x, -tmpTangent.z);
        const pitch = Math.asin(THREE.MathUtils.clamp(tmpTangent.y, -0.85, 0.85));
        const bank = -Math.sin(elapsed * waveSpeed - i * 0.34) * 0.22;
        seg.rotation.set(pitch, yaw, bank);
      }
    }

    // 四肢龙爪动态划动与扑咬探爪
    for (const leg of legs) {
      const legPhase = leg.isFront ? 0 : Math.PI * 0.75;
      const swing = Math.sin(elapsed * waveSpeed * 0.85 + legPhase + leg.side * 0.6);
      const reach = leg.isFront && (isLunge || isRoar) ? -0.58 * roarIntensity : 0;
      leg.upperPivot.rotation.x = 0.24 + swing * 0.28 + reach;
      leg.upperPivot.rotation.z = -leg.side * (0.14 + roarIntensity * 0.22);
      leg.lowerPivot.rotation.x = -0.32 - swing * 0.22 + reach * 0.5;
    }

    // 周身妖气法阵与二阶段紫黑缠绕环旋转
    groundAuraRing.rotation.y += dt * (0.85 + smoothedRage * 1.45);
    const showRageRings = smoothedRage > 0.03;
    rageRing1.visible = showRageRings;
    rageRing2.visible = showRageRings;
    if (showRageRings) {
      rageRing1.rotation.y -= dt * 2.6;
      rageRing2.rotation.y += dt * 3.1;
      const pulseS = 1.0 + Math.sin(elapsed * 5.2) * 0.06;
      rageRing1.scale.setScalar(pulseS);
      rageRing2.scale.setScalar(1.0 + Math.cos(elapsed * 4.6) * 0.06);
    }
  };

  const getMouthWorldPosition = (out: THREE.Vector3): THREE.Vector3 => {
    mouthCoreGroup.getWorldPosition(out);
    return out;
  };

  return { group, updateAnimation, getMouthWorldPosition };
}

// ============================================================================
// 四、血瞳妖狼（demon_wolf）3D 雕塑构建器
// ============================================================================

interface WolfLegRig {
  upperPivot: THREE.Group;
  lowerPivot: THREE.Group;
  isFront: boolean;
  side: -1 | 1;
}

export function buildDemonWolfModel(): MonsterModelRig {
  const group = new THREE.Group();
  group.name = 'DemonWolfSculpt';

  const hitFlash = makeFloatUniform(0);
  const furMat = createWolfFurMaterial(hitFlash, false);
  const maneMat = createWolfFurMaterial(hitFlash, true);
  const eyeClawMat = new THREE.MeshStandardNodeMaterial({
    color: '#ff2b45',
    emissive: new THREE.Color('#ff1436'),
    emissiveIntensity: 2.8,
    roughness: 0.16,
    metalness: 0.25,
  });
  const fangMat = new THREE.MeshStandardNodeMaterial({
    color: '#f2ece1',
    roughness: 0.26,
    metalness: 0.12,
  });

  // 独立躯体根（支持奔跑高低起伏与蓄力扑击前倾，精准匹配 height:1.35 与贴地）
  const bodyRoot = new THREE.Group();
  bodyRoot.position.y = 0.78;
  bodyRoot.scale.setScalar(0.82);
  group.add(bodyRoot);

  // 1. 雕塑感拱背窄腰狼躯（饱满前胸 -> 劲瘦收腹 -> 强健后臀）
  const torsoGeo = createOrganicLoftGeometry(
    [
      { z: -0.78, y: 0.08, rx: 0.34, ryTop: 0.3, ryBottom: 0.26, ridge: 0.22 }, // 前胸肩口
      { z: -0.44, y: 0.12, rx: 0.42, ryTop: 0.36, ryBottom: 0.34, ridge: 0.28 }, // 雄壮肩胛胸腔
      { z: -0.02, y: 0.08, rx: 0.32, ryTop: 0.3, ryBottom: 0.22, ridge: 0.2 }, // 窄腰收腹
      { z: 0.38, y: 0.05, rx: 0.3, ryTop: 0.28, ryBottom: 0.18, ridge: 0.15 }, // 后腰
      { z: 0.72, y: 0.02, rx: 0.35, ryTop: 0.3, ryBottom: 0.24, ridge: 0.12 }, // 强健后臀
      { z: 0.92, y: -0.02, rx: 0.18, ryTop: 0.15, ryBottom: 0.14 }, // 尾根
    ],
    12,
    true
  );
  const torsoMesh = new THREE.Mesh(torsoGeo, furMat);
  torsoMesh.castShadow = true;
  bodyRoot.add(torsoMesh);

  // 2. 厚实颈部暗影鬃毛领簇 + 脊背 6 根后掠煞气骨棘
  const maneClusterGeo = createCurvedFinGeometry(0.42, 0.28, 0.24, 0.07);
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const tuft = new THREE.Mesh(maneClusterGeo, maneMat);
    tuft.position.set(
      Math.sin(angle) * 0.31,
      0.16 + Math.cos(angle) * 0.24,
      -0.64 + Math.abs(Math.sin(angle)) * 0.12
    );
    tuft.rotation.set(-0.28, angle * 0.45, -Math.sin(angle) * 0.95);
    tuft.scale.setScalar(0.85 + (Math.cos(angle) > 0 ? 0.25 : 0));
    bodyRoot.add(tuft);
  }

  for (let s = 0; s < 6; s++) {
    const t = s / 5;
    const spike = new THREE.Mesh(
      createCurvedFinGeometry(0.32 - t * 0.1, 0.14, 0.22, 0.045),
      s % 2 === 0 ? maneMat : eyeClawMat
    );
    spike.position.set(0, 0.38 - t * 0.12, -0.52 + s * 0.24);
    bodyRoot.add(spike);
  }

  // 3. 独立狼颈与雕塑级尖吻狼首 + 可动下颚与尖牙
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.24, -0.78);
  bodyRoot.add(headPivot);

  const wolfHeadGeo = createOrganicLoftGeometry(
    [
      { z: 0.16, y: 0.04, rx: 0.28, ryTop: 0.26, ryBottom: 0.22, ridge: 0.2 },
      { z: -0.14, y: 0.08, rx: 0.3, ryTop: 0.26, ryBottom: 0.16, ridge: 0.25, flatBottom: 0.6 },
      { z: -0.44, y: 0.03, rx: 0.18, ryTop: 0.14, ryBottom: 0.09, ridge: 0.2, flatBottom: 0.75 },
      { z: -0.68, y: 0.01, rx: 0.11, ryTop: 0.09, ryBottom: 0.06, flatBottom: 0.6 },
    ],
    10,
    true
  );
  const wolfHeadMesh = new THREE.Mesh(wolfHeadGeo, furMat);
  wolfHeadMesh.castShadow = true;
  headPivot.add(wolfHeadMesh);

  // 狼下颚枢轴 + 上下尖牙
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.06, -0.14);
  headPivot.add(jawPivot);

  const wolfJawGeo = createOrganicLoftGeometry(
    [
      { z: 0.04, y: 0.0, rx: 0.18, ryTop: 0.05, ryBottom: 0.1 },
      { z: -0.26, y: -0.02, rx: 0.13, ryTop: 0.04, ryBottom: 0.08 },
      { z: -0.48, y: -0.01, rx: 0.08, ryTop: 0.03, ryBottom: 0.05 },
    ],
    8,
    true
  );
  jawPivot.add(new THREE.Mesh(wolfJawGeo, furMat));

  const wolfFangGeo = new THREE.ConeGeometry(0.024, 0.11, 5);
  for (const side of [-1, 1] as const) {
    // 尖牙
    const uf = new THREE.Mesh(wolfFangGeo, fangMat);
    uf.position.set(side * 0.09, -0.06, -0.52);
    uf.rotation.x = Math.PI;
    headPivot.add(uf);

    const lf = new THREE.Mesh(wolfFangGeo, fangMat);
    lf.position.set(side * 0.075, 0.03, -0.36);
    jawPivot.add(lf);

    // 直立尖耳（带耳背鬃毛弧度）
    const ear = new THREE.Mesh(createCurvedFinGeometry(0.32, 0.16, -0.06, 0.04), maneMat);
    ear.position.set(side * 0.18, 0.24, -0.04);
    ear.rotation.set(-0.12, side * 0.25, -side * 0.24);
    headPivot.add(ear);

    // 燃烧血瞳（斜挑凶狠狼眼）
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), eyeClawMat);
    eye.position.set(side * 0.18, 0.12, -0.32);
    eye.scale.set(0.85, 0.65, 1.35);
    eye.rotation.y = side * 0.35;
    headPivot.add(eye);
  }

  // 4. 分节弯曲四肢（肩/肘/腕/血爪；后肢犬科反曲腿）
  const legs: WolfLegRig[] = [];
  const legSpecs: Array<{ x: number; y: number; z: number; isFront: boolean; side: -1 | 1 }> = [
    { x: -0.27, y: -0.06, z: -0.5, isFront: true, side: -1 },
    { x: 0.27, y: -0.06, z: -0.5, isFront: true, side: 1 },
    { x: -0.26, y: -0.08, z: 0.58, isFront: false, side: -1 },
    { x: 0.26, y: -0.08, z: 0.58, isFront: false, side: 1 },
  ];

  const clawConeGeo = new THREE.ConeGeometry(0.028, 0.14, 5);
  clawConeGeo.rotateX(-Math.PI * 0.45);

  for (const ls of legSpecs) {
    const upperPivot = new THREE.Group();
    upperPivot.position.set(ls.x, ls.y, ls.z);
    bodyRoot.add(upperPivot);

    const upperCurve = ls.isFront
      ? new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, -0.22, 0.06),
          new THREE.Vector3(0, -0.44, 0.1),
        ])
      : new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, -0.2, -0.06),
          new THREE.Vector3(0, -0.42, 0.14),
        ]);
    const upperMesh = new THREE.Mesh(
      createTaperedTubeGeometry(upperCurve, 6, (t) => (ls.isFront ? 0.115 : 0.135) - t * 0.04, 7),
      furMat
    );
    upperMesh.castShadow = true;
    upperPivot.add(upperMesh);

    const lowerPivot = new THREE.Group();
    lowerPivot.position.set(0, ls.isFront ? -0.44 : -0.42, ls.isFront ? 0.1 : 0.14);
    upperPivot.add(lowerPivot);

    const lowerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.22, -0.08),
      new THREE.Vector3(0, -0.42, -0.14),
    ]);
    const lowerMesh = new THREE.Mesh(
      createTaperedTubeGeometry(lowerCurve, 6, (t) => 0.075 - t * 0.015, 6),
      furMat
    );
    lowerPivot.add(lowerMesh);

    // 狼爪 + 3 根发光血爪
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.085, 7, 6), maneMat);
    paw.scale.set(1.0, 0.65, 1.35);
    paw.position.set(0, -0.42, -0.16);
    lowerPivot.add(paw);

    for (const cOff of [-0.045, 0, 0.045]) {
      const claw = new THREE.Mesh(clawConeGeo, eyeClawMat);
      claw.position.set(cOff, -0.44, -0.26);
      lowerPivot.add(claw);
    }

    legs.push({ upperPivot, lowerPivot, isFront: ls.isFront, side: ls.side });
  }

  // 5. 多节蓬松摇摆狼尾（4 节链式摇摆）
  const tailSegments: THREE.Group[] = [];
  let tailParent: THREE.Object3D = bodyRoot;
  for (let i = 0; i < 4; i++) {
    const tPivot = new THREE.Group();
    tPivot.position.set(0, i === 0 ? 0.08 : 0.02, i === 0 ? 0.88 : 0.24);
    const segCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.05, 0.28),
    ]);
    const baseR = 0.11 + (i === 1 ? 0.04 : 0) - i * 0.022;
    const segMesh = new THREE.Mesh(
      createTaperedTubeGeometry(segCurve, 5, (t) => Math.max(0.025, baseR * (1 - t * (i === 3 ? 0.8 : 0.18))), 7),
      i >= 2 ? maneMat : furMat
    );
    tPivot.add(segMesh);
    tailParent.add(tPivot);
    tailSegments.push(tPivot);
    tailParent = tPivot;
  }

  // 动画驱动
  const updateAnimation = (params: MonsterAnimParams): void => {
    const { elapsed, moveFactor, attackWindup, hitFlash: flash, seedOffset } = params;
    hitFlash.value = flash;
    eyeClawMat.emissiveIntensity = 2.6 + flash * 2.4 + (attackWindup > 0 ? 1.2 : 0);

    const t = elapsed + seedOffset;
    const runFreq = 11.5;
    const isWindup = attackWindup > 0;
    const stride = isWindup ? 0.18 : Math.max(0.06, moveFactor);

    // 奔跑时脊柱弹跳起伏；扑击蓄力时前低后高蓄势压低身躯！
    if (isWindup) {
      bodyRoot.position.y = 0.66;
      bodyRoot.rotation.x = -0.26;
      headPivot.rotation.x = 0.32;
      jawPivot.rotation.x = 0.56 + Math.sin(t * 18.0) * 0.08;
    } else {
      const bounce = Math.sin(t * runFreq) * 0.07 * stride;
      bodyRoot.position.y = 0.78 + Math.abs(bounce);
      bodyRoot.rotation.x = Math.cos(t * runFreq) * 0.11 * stride;
      headPivot.rotation.x = Math.sin(t * 2.8) * 0.06 - bodyRoot.rotation.x * 0.5;
      headPivot.rotation.y = Math.sin(t * 1.9) * 0.14;
      jawPivot.rotation.x = 0.1 + Math.abs(Math.sin(t * 3.8)) * 0.14;
    }

    // 四足真正奔跑伸缩跃动（前双腿与后双腿错相发力，关节联动折叠）
    for (const leg of legs) {
      const pairPhase = leg.isFront ? 0 : Math.PI;
      const sideOffset = leg.side < 0 ? 0 : 0.55;
      const cycle = Math.sin(t * runFreq + pairPhase + sideOffset);

      if (isWindup) {
        leg.upperPivot.rotation.x = leg.isFront ? -0.58 : 0.62;
        leg.lowerPivot.rotation.x = leg.isFront ? 0.78 : -0.72;
      } else {
        leg.upperPivot.rotation.x = cycle * 0.72 * stride;
        const bend = Math.max(0, -cycle) * 0.68 * stride;
        leg.lowerPivot.rotation.x = leg.isFront ? bend : -bend * 0.85;
      }
    }

    // 多节狼尾连贯波浪摇曳
    tailSegments.forEach((seg, idx) => {
      const wave = Math.sin(t * (4.5 + stride * 4.5) - idx * 0.7);
      seg.rotation.y = wave * (0.22 + idx * 0.08);
      seg.rotation.x = (idx === 0 ? -0.32 : 0.08) + Math.cos(t * 4.0 - idx * 0.6) * 0.1;
    });
  };

  return { group, updateAnimation };
}

// ============================================================================
// 五、血煞傀儡（blood_puppet）3D 雕塑构建器
// ============================================================================

export function buildBloodPuppetModel(): MonsterModelRig {
  const group = new THREE.Group();
  group.name = 'BloodPuppetSculpt';

  const hitFlash = makeFloatUniform(0);
  const ironMat = createPuppetArmorMaterial(hitFlash, false);
  const bronzeMat = createPuppetArmorMaterial(hitFlash, true);
  const bloodEnergyMat = createPuppetBloodEnergyMaterial(hitFlash);

  const bodyRoot = new THREE.Group();
  bodyRoot.position.y = 0.62;
  bodyRoot.scale.setScalar(0.84);
  group.add(bodyRoot);

  // 1. 雕花玄铁重甲胸膛（倒三角威严古魔轮廓 + 中央镂空血煞魔核）
  const chestLeftRight = [-1, 1] as const;
  // 宽阔上胸背甲（两侧合抱、中央留出魔核凹槽）
  const upperArmorGeo = createOrganicLoftGeometry(
    [
      { z: 0.28, y: 0.92, rx: 0.42, ryTop: 0.46, ryBottom: 0.42 },
      { z: 0.0, y: 0.96, rx: 0.56, ryTop: 0.5, ryBottom: 0.44, ridge: 0.18 },
      { z: -0.22, y: 0.94, rx: 0.44, ryTop: 0.42, ryBottom: 0.34, ridge: 0.22 },
    ],
    12,
    true
  );
  const upperArmor = new THREE.Mesh(upperArmorGeo, ironMat);
  upperArmor.castShadow = true;
  bodyRoot.add(upperArmor);

  // 胸口青铜雕花肋框（环绕悬浮血煞魔核）
  const chestFrame = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 6, 8), bronzeMat);
  chestFrame.position.set(0, 0.98, -0.26);
  chestFrame.rotation.z = Math.PI / 8;
  bodyRoot.add(chestFrame);

  // 中央悬浮脉动血煞魔核 + 逆旋光环
  const coreGroup = new THREE.Group();
  coreGroup.position.set(0, 0.98, -0.28);
  bodyRoot.add(coreGroup);

  const bloodCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 1), bloodEnergyMat);
  coreGroup.add(bloodCore);

  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.022, 6, 16), bloodEnergyMat);
  coreGroup.add(coreRing);

  // 束腰腹甲 + 青铜兽首腰带扣
  const waistArmor = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 0.38, 8), ironMat);
  waistArmor.position.y = 0.46;
  bodyRoot.add(waistArmor);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 6, 12), bronzeMat);
  belt.rotation.x = Math.PI * 0.5;
  belt.position.y = 0.42;
  bodyRoot.add(belt);

  // 2. 腰下破损飘浮黑金战裙（5 片独立带残缺锯齿的弧面甲片）
  const skirtPlates: Array<{ mesh: THREE.Object3D; angle: number }> = [];
  const skirtShape = new THREE.Shape();
  skirtShape.moveTo(-0.18, 0);
  skirtShape.lineTo(0.18, 0);
  skirtShape.lineTo(0.24, -0.58);
  skirtShape.lineTo(0.08, -0.48);
  skirtShape.lineTo(-0.02, -0.74);
  skirtShape.lineTo(-0.14, -0.54);
  skirtShape.lineTo(-0.22, -0.66);
  skirtShape.closePath();
  const skirtGeo = new THREE.ExtrudeGeometry(skirtShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 1,
  });
  skirtGeo.translate(0, 0, -0.022);

  for (let k = 0; k < 5; k++) {
    const angle = (k / 5) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(Math.sin(angle) * 0.31, 0.36, Math.cos(angle) * 0.31);
    pivot.rotation.y = angle;
    const plate = new THREE.Mesh(skirtGeo, k % 2 === 0 ? ironMat : bronzeMat);
    plate.rotation.x = -0.18;
    pivot.add(plate);
    bodyRoot.add(pivot);
    skirtPlates.push({ mesh: pivot, angle });
  }

  // 3. 锋锐多层倒刺双肩甲
  for (const side of chestLeftRight) {
    const pauldronGroup = new THREE.Group();
    pauldronGroup.position.set(side * 0.68, 1.24, 0);
    bodyRoot.add(pauldronGroup);

    // 弧形主肩甲壳
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), ironMat);
    shell.scale.set(1.15, 0.82, 1.12);
    shell.rotation.z = -side * 0.42;
    shell.castShadow = true;
    pauldronGroup.add(shell);

    // 青铜滚边与双根向上外斜倒刺
    const mainSpike = new THREE.Mesh(createCurvedFinGeometry(0.68, 0.22, -0.18, 0.07), bronzeMat);
    mainSpike.position.set(side * 0.16, 0.12, 0);
    mainSpike.rotation.set(0, side * 0.2, -side * 0.52);
    pauldronGroup.add(mainSpike);

    const subSpike = new THREE.Mesh(createCurvedFinGeometry(0.45, 0.16, -0.1, 0.05), ironMat);
    subSpike.position.set(side * 0.28, -0.02, 0.08);
    subSpike.rotation.set(0.25, side * 0.4, -side * 0.92);
    pauldronGroup.add(subSpike);
  }

  // 4. 双角青铜鬼面魔盔（双目血光 + 獠牙护颊 + 古魔双角）
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.62, -0.02);
  bodyRoot.add(headGroup);

  const helmSkull = new THREE.Mesh(
    createOrganicLoftGeometry(
      [
        { z: 0.24, y: 0.02, rx: 0.24, ryTop: 0.3, ryBottom: 0.22, ridge: 0.3 },
        { z: 0.0, y: 0.04, rx: 0.27, ryTop: 0.32, ryBottom: 0.24, ridge: 0.35 },
        { z: -0.24, y: 0.0, rx: 0.22, ryTop: 0.24, ryBottom: 0.2, ridge: 0.4 },
      ],
      10,
      true
    ),
    ironMat
  );
  helmSkull.castShadow = true;
  headGroup.add(helmSkull);

  // 青铜鬼面护额与护颊
  const maskCrest = new THREE.Mesh(createCurvedFinGeometry(0.44, 0.22, 0.16, 0.05), bronzeMat);
  maskCrest.position.set(0, 0.18, -0.06);
  headGroup.add(maskCrest);

  for (const side of chestLeftRight) {
    // 凶煞血焰双目
    const eyeSlit = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.042, 0.06), bloodEnergyMat);
    eyeSlit.position.set(side * 0.1, 0.05, -0.23);
    eyeSlit.rotation.z = side * 0.22;
    eyeSlit.rotation.y = side * 0.22;
    headGroup.add(eyeSlit);

    // 鬼面獠牙护颊
    const cheekFang = new THREE.Mesh(createCurvedFinGeometry(0.24, 0.12, 0.08, 0.04), bronzeMat);
    cheekFang.position.set(side * 0.19, -0.14, -0.14);
    cheekFang.rotation.set(0.3, side * 0.5, side * 0.35);
    headGroup.add(cheekFang);

    // 高耸内弯青铜魔角
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.16, 0.22, -0.02),
      new THREE.Vector3(side * 0.44, 0.46, -0.08),
      new THREE.Vector3(side * 0.36, 0.78, -0.16),
    ]);
    const hornMesh = new THREE.Mesh(
      createTaperedTubeGeometry(hornCurve, 10, (t) => 0.075 * (1 - t * 0.85), 7),
      bronzeMat
    );
    headGroup.add(hornMesh);
  }

  // 5. 背后缓慢旋转的破损青铜魔环（3 段残缺古铜弧 + 悬浮铭文骨片 + 血煞光环）
  const haloGroup = new THREE.Group();
  haloGroup.position.set(0, 1.14, 0.54);
  bodyRoot.add(haloGroup);

  // 3 段不对称残缺青铜环弧
  const arcConfigs: Array<{ start: number; len: number }> = [
    { start: 0.15, len: Math.PI * 0.62 },
    { start: Math.PI * 0.92, len: Math.PI * 0.48 },
    { start: Math.PI * 1.54, len: Math.PI * 0.38 },
  ];
  for (const arc of arcConfigs) {
    const segMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.96, 0.068, 7, 16, arc.len),
      bronzeMat
    );
    segMesh.rotation.z = arc.start;
    haloGroup.add(segMesh);
  }

  // 6 枚环绕破损环的铭文青铜骨片
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const runePlate = new THREE.Mesh(createCurvedFinGeometry(0.32, 0.14, 0.06, 0.04), ironMat);
    runePlate.position.set(Math.cos(ang) * 1.06, Math.sin(ang) * 1.06, 0);
    runePlate.rotation.z = ang - Math.PI * 0.5;
    haloGroup.add(runePlate);
  }

  // 内层细血煞魔纹环
  const innerBloodHalo = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.028, 6, 28), bloodEnergyMat);
  haloGroup.add(innerBloodHalo);

  // 6. 双悬浮重甲手臂 + 弧形发光血煞巨刃（Sculta 参数化模型）
  const armPivots: THREE.Group[] = [];
  for (const side of chestLeftRight) {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.72, 1.02, 0);
    bodyRoot.add(armPivot);

    // 肩关节悬浮血煞能量球（无物理粘连，极具傀儡感）
    const jointOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 1), bloodEnergyMat);
    armPivot.add(jointOrb);

    // 玄铁护臂与青铜护腕
    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.36, 7), ironMat);
    upperArm.position.set(side * 0.04, -0.26, -0.04);
    armPivot.add(upperArm);

    const gauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.38, 7), bronzeMat);
    gauntlet.position.set(side * 0.04, -0.62, -0.16);
    gauntlet.rotation.x = -0.35;
    armPivot.add(gauntlet);

    // 弧形血煞巨刃（Sculta 雕花宽弯刃 + 青铜翼护手 + 玄铁加强脊骨）
    const weaponGroup = new THREE.Group();
    weaponGroup.position.set(side * 0.04, -0.78, -0.28);
    weaponGroup.rotation.set(-Math.PI * 0.44, side * 0.12, side * 0.1);
    armPivot.add(weaponGroup);

    const bladeModel = scultaAssets.clone('item_puppet_blade', {
      castShadow: true,
      materialOverrides: {
        puppet_blade_edge: bloodEnergyMat,
        puppet_blade_iron: ironMat,
        puppet_guard_bronze: bronzeMat,
      },
    });
    if (side < 0) {
      bladeModel.rotation.y = Math.PI;
    }
    weaponGroup.add(bladeModel);

    armPivots.push(armPivot);
  }

  // 动画驱动
  const updateAnimation = (params: MonsterAnimParams): void => {
    const { dt, elapsed, moveFactor, attackAnimTimer, attackSkillType, hitFlash: flash, seedOffset } = params;
    hitFlash.value = flash;

    const t = elapsed + seedOffset;
    // 浮空沉重律动 + 追击前倾压迫感
    bodyRoot.position.y = 0.62 + Math.sin(t * 2.6) * 0.14;
    bodyRoot.rotation.x = -moveFactor * 0.16;

    // 魔核脉动自转
    const corePulse = 1.0 + Math.sin(t * 5.2) * 0.14 + (attackAnimTimer > 0 ? 0.35 : 0);
    coreGroup.scale.setScalar(corePulse);
    bloodCore.rotation.y += dt * 2.2;
    bloodCore.rotation.x += dt * 1.1;
    coreRing.rotation.z -= dt * 3.4;
    coreRing.rotation.x = Math.sin(t * 2.2) * 0.45;

    // 背后破损青铜魔环缓慢威严旋转，内血环反旋
    haloGroup.rotation.z += dt * (attackAnimTimer > 0 ? 2.4 : 0.95);
    innerBloodHalo.rotation.z -= dt * 2.8;

    // 破损战裙甲片随浮空微摆
    for (const sp of skirtPlates) {
      sp.mesh.rotation.x = Math.sin(t * 2.6 + sp.angle) * 0.12 + moveFactor * 0.15;
    }

    // 双臂血煞巨刃：常态蓄势微摆，近战劈斩大开大合，远程施法双刃汇聚
    const leftArm = armPivots[0];
    const rightArm = armPivots[1];
    if (leftArm && rightArm) {
      if (attackAnimTimer > 0) {
        const p = Math.sin(clamp01(attackAnimTimer * 1.5) * Math.PI);
        if (attackSkillType === 0) {
          // 近战双刃交错横劈
          leftArm.rotation.set(-0.95 * p - 0.25, 0.55 * p, 0.42 * p);
          rightArm.rotation.set(-0.95 * p - 0.25, -0.55 * p, -0.42 * p);
        } else {
          // 远程汇聚血煞
          leftArm.rotation.set(-0.75 * p - 0.2, -0.45 * p, -0.25 * p);
          rightArm.rotation.set(-0.75 * p - 0.2, 0.45 * p, 0.25 * p);
        }
      } else {
        const swing = Math.sin(t * 3.4) * 0.22;
        leftArm.rotation.set(-0.26 + swing, 0.12, 0.12 + Math.sin(t * 2.1) * 0.06);
        rightArm.rotation.set(-0.26 - swing, -0.12, -0.12 - Math.sin(t * 2.1) * 0.06);
      }
    }
  };

  return { group, updateAnimation };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
