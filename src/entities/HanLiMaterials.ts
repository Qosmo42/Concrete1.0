import * as THREE from 'three/webgpu';
import {
  abs,
  cameraPosition,
  clamp,
  color,
  dot,
  float,
  mix,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  sub,
  time,
  uniform,
  uv,
} from 'three/tsl';

function createFloatUniform(initial: number) {
  return uniform(initial);
}

export type HanLiFloatUniform = ReturnType<typeof createFloatUniform>;

/**
 * 计算通用菲涅尔边光强度节点（WebGPU & WebGL 2 双后端兼容）
 */
function fresnelTerm(power: number) {
  const viewDir = normalize(sub(cameraPosition, positionWorld));
  const ndotv = clamp(abs(dot(normalize(normalWorld), viewDir)), 0.0, 1.0);
  return pow(sub(float(1.0), ndotv), float(power));
}

/**
 * 韩立道袍丝绸织锦 TSL 材质：
 * - 垂直黛青→墨碧→深玄青渐变
 * - 程序化暗云锦纹理
 * - 柔和青金色仙气主角轮廓光（Rim Light）
 */
export function createRobeSilkMaterial(options?: {
  topHex?: string;
  midHex?: string;
  bottomHex?: string;
  rimHex?: string;
  rimStrength?: number;
  roughness?: number;
  metalness?: number;
  side?: THREE.Side;
}): THREE.MeshStandardNodeMaterial {
  const topHex = options?.topHex ?? '#1d4d58';
  const midHex = options?.midHex ?? '#143844';
  const bottomHex = options?.bottomHex ?? '#0c202a';
  const rimHex = options?.rimHex ?? '#64f0cc';
  const rimStrength = options?.rimStrength ?? 0.55;

  const yNorm = clamp(positionLocal.y.mul(0.85).add(0.55), 0.0, 1.0);
  const lowerMix = mix(color(bottomHex), color(midHex), smoothstep(0.0, 0.55, yNorm));
  const baseGrad = mix(lowerMix, color(topHex), smoothstep(0.45, 1.0, yNorm));

  // 程序化织锦祥云暗花（微妙高级，不抢戏）
  const waveA = sin(positionLocal.x.mul(22.0).add(positionLocal.y.mul(16.0)));
  const waveB = sin(positionLocal.z.mul(24.0).sub(positionLocal.y.mul(18.0)));
  const brocade = clamp(waveA.mul(waveB).mul(0.5).add(0.5), 0.0, 1.0);
  const patternTint = mix(baseGrad, color('#2a6c75'), brocade.mul(0.22));

  const rim = fresnelTerm(2.7);
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: options?.roughness ?? 0.52,
    metalness: options?.metalness ?? 0.16,
    side: options?.side ?? THREE.DoubleSide,
  });
  mat.colorNode = patternTint;
  mat.emissiveNode = color(rimHex).mul(rim.mul(rimStrength)).add(color('#103838').mul(brocade.mul(0.12)));
  return mat;
}

/**
 * 素白中衣 / 交领内衫丝绸 TSL 材质
 */
export function createInnerSilkMaterial(): THREE.MeshStandardNodeMaterial {
  const yNorm = clamp(positionLocal.y.mul(0.9).add(0.5), 0.0, 1.0);
  const baseCol = mix(color('#c6dad4'), color('#edf7f4'), yNorm);
  const rim = fresnelTerm(3.0);

  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.58,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  mat.colorNode = baseCol;
  mat.emissiveNode = color('#8cf5dc').mul(rim.mul(0.28));
  return mat;
}

/**
 * 鎏金云纹饰件 TSL 材质（束腰革带扣、祥云滚边、发簪、剑格）
 */
export function createGoldBrocadeMaterial(emissiveBoost = 0.32): THREE.MeshStandardNodeMaterial {
  const sheen = sin(positionLocal.x.mul(28.0).add(positionLocal.y.mul(24.0))).mul(0.1).add(0.95);
  const rim = fresnelTerm(2.5);

  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.24,
    metalness: 0.86,
  });
  mat.colorNode = color('#e8c672').mul(sheen);
  mat.emissiveNode = color('#c48f2e').mul(float(emissiveBoost).add(rim.mul(0.42)));
  return mat;
}

/**
 * 飘逸墨发 TSL 材质（细腻发丝光泽 + 冷青月白天使环边缘高光）
 */
export function createSilkHairMaterial(): THREE.MeshStandardNodeMaterial {
  const strand = sin(positionLocal.x.mul(52.0).add(positionLocal.z.mul(48.0))).mul(0.5).add(0.5);
  const glossBand = pow(
    sin(positionLocal.y.mul(9.5).add(0.8)).mul(0.5).add(0.5),
    float(4.0)
  );
  const rim = fresnelTerm(2.9);

  const baseCol = mix(color('#0d121b'), color('#1b2638'), strand.mul(0.45).add(glossBand.mul(0.35)));
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.34,
    metalness: 0.28,
  });
  mat.colorNode = baseCol;
  mat.emissiveNode = color('#5a98b8').mul(rim.mul(0.42)).add(color('#2d4a66').mul(glossBand.mul(0.18)));
  return mat;
}

/**
 * 国漫修仙青年温润肤质 TSL 材质（柔和次表面暖光边缘）
 */
export function createSkinMaterial(): THREE.MeshStandardNodeMaterial {
  const rim = fresnelTerm(3.2);
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.54,
    metalness: 0.02,
  });
  mat.colorNode = color('#f1cdb2');
  mat.emissiveNode = color('#e89e82').mul(rim.mul(0.18));
  return mat;
}

/**
 * 青白温润玉石 TSL 材质（莲花发冠、玉佩、剑穗玉珠）
 */
export function createJadeMaterial(
  baseHex = '#daf8ee',
  glowHex = '#4ef2bc',
  glowIntensity = 0.52
): THREE.MeshStandardNodeMaterial {
  const rim = fresnelTerm(2.2);
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.18,
    metalness: 0.14,
  });
  mat.colorNode = mix(color(baseHex), color(glowHex), rim.mul(0.35));
  mat.emissiveNode = color(glowHex).mul(float(glowIntensity * 0.45).add(rim.mul(glowIntensity)));
  return mat;
}

/**
 * 掌天瓶专属翡翠灵纹 TSL 材质（带动态绿液充能脉动）
 */
export function createGreenBottleMaterial(): {
  material: THREE.MeshStandardNodeMaterial;
  chargeUniform: HanLiFloatUniform;
} {
  const chargeUniform = createFloatUniform(1.0);
  const rim = fresnelTerm(2.0);
  const runeWave = sin(
    positionLocal.y.mul(42.0).add(positionLocal.x.mul(26.0)).sub(time.mul(3.6))
  )
    .mul(0.5)
    .add(0.5);
  const pulse = sin(time.mul(3.2)).mul(0.15).add(0.9);

  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.16,
    metalness: 0.32,
  });
  mat.colorNode = mix(color('#157a4c'), color('#38f59d'), runeWave.mul(0.55).add(rim.mul(0.45)));
  mat.emissiveNode = color('#22ff8d').mul(
    chargeUniform.mul(1.45).add(0.45).mul(pulse).mul(rim.mul(0.75).add(runeWave.mul(0.45)).add(0.35))
  );

  return { material: mat, chargeUniform };
}

/**
 * 仙气飘带 / 轻纱披帛 TSL 材质（冰青渐隐轻纱 + 流动金青微光）
 */
export function createRibbonSilkMaterial(): {
  material: THREE.MeshBasicNodeMaterial;
  opacityUniform: HanLiFloatUniform;
} {
  const opacityUniform = createFloatUniform(0.74);
  const coord = uv();

  // 沿飘带长度方向流光 + 末端优雅渐隐
  const shimmer = sin(coord.x.mul(14.0).sub(time.mul(5.2))).mul(0.22).add(0.85);
  const edgeHighlight = smoothstep(0.32, 0.5, abs(coord.y.sub(0.5)));
  const endFade = smoothstep(0.0, 0.08, coord.x).mul(smoothstep(1.0, 0.72, coord.x));

  const col = mix(color('#7ff2d6'), color('#ffe499'), edgeHighlight.mul(0.75))
    .mul(shimmer.mul(1.38));

  const mat = new THREE.MeshBasicNodeMaterial();
  mat.colorNode = col;
  mat.opacityNode = endFade.mul(edgeHighlight.mul(0.35).add(0.55)).mul(opacityUniform);
  mat.transparent = true;
  mat.depthWrite = false;
  mat.side = THREE.DoubleSide;

  return { material: mat, opacityUniform };
}

/**
 * 玄色云纹革靴 / 护腕 TSL 材质
 */
export function createDarkArmorLeatherMaterial(): THREE.MeshStandardNodeMaterial {
  const rim = fresnelTerm(3.0);
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.42,
    metalness: 0.34,
  });
  mat.colorNode = color('#121a22');
  mat.emissiveNode = color('#3a7482').mul(rim.mul(0.28));
  return mat;
}
