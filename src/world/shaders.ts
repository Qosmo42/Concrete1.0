import * as THREE from 'three/webgpu';
import {
  abs,
  add,
  atan,
  cameraPosition,
  clamp,
  color,
  cos,
  dot,
  float,
  fract,
  length,
  max,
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
  time,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';

function makeFloatUniform(v: number) {
  return uniform(v);
}

function makeVec3Uniform(v: THREE.Vector3) {
  return uniform(v);
}

export type FloatUniform = ReturnType<typeof makeFloatUniform>;
export type Vec3Uniform = ReturnType<typeof makeVec3Uniform>;

/**
 * 全局共享 TSL Uniform 句柄（由 WorldManager 实时更新以驱动天象、光照与渡劫）
 */
export interface WorldShaderUniforms {
  tribulation: FloatUniform;
  lightningFlash: FloatUniform;
  sunDirection: Vec3Uniform;
}

export function createWorldShaderUniforms(): WorldShaderUniforms {
  return {
    tribulation: makeFloatUniform(0),
    lightningFlash: makeFloatUniform(0),
    sunDirection: makeVec3Uniform(new THREE.Vector3(0.48, 0.72, 0.5).normalize()),
  };
}

/**
 * 1. 仙侠层峦山体 TSL MeshStandardNodeMaterial
 * 依据 positionWorld、normalWorld、高度与坡度融合：
 * 青苔草甸 / 青石山岩 / 水墨墨崖 / 高峰素雪 / 血色禁地玄岩 + 流动灵脉微光
 */
export function createTerrainMaterial(
  uniforms: WorldShaderUniforms
): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.86,
    metalness: 0.06,
  });

  const worldPos = positionWorld;
  const worldNorm = normalize(normalWorld);
  const h = worldPos.y;
  const slope = clamp(worldNorm.y, 0.0, 1.0);

  // 多尺度程序化噪声（使用 3D 坐标采样，兼顾陡崖与平地，永不拉伸）
  const macroNoise = mx_fractal_noise_float(worldPos.mul(0.032), 3, 2.0, 0.5);
  const detailNoise = mx_noise_float(worldPos.mul(0.14));

  // 东方水墨青绿金调配色板
  const mossDeep = color('#254c3c');
  const mossBright = color('#417558');
  const stoneQing = color('#576d6b');
  const cliffInk = color('#25313b');
  const snowPeak = color('#d7e8ec');
  const shoreSand = color('#6a7e72');
  const bloodSoil = color('#261820');
  const bloodStone = color('#3e212a');

  // 草苔底色（受噪声层次调制）
  const grassMix = clamp(macroNoise.mul(0.65).add(0.5).add(detailNoise.mul(0.18)), 0.0, 1.0);
  const mossColor = mix(mossDeep, mossBright, grassMix);

  // 低洼灵潭岸边青石泥沙
  const shoreFactor = float(1.0).sub(smoothstep(float(-0.2), float(1.35), h));
  let surface = mix(mossColor, shoreSand, shoreFactor.mul(0.65));

  // 中高海拔青石过渡
  const stoneFactor = smoothstep(float(4.5), float(14.0), h.add(macroNoise.mul(2.8)));
  surface = mix(surface, stoneQing, stoneFactor.mul(0.75));

  // 陡坡水墨墨崖（坡度越陡墨岩占比越高）
  const cliffFactor = smoothstep(float(0.84), float(0.54), slope.add(detailNoise.mul(0.06)));
  surface = mix(surface, cliffInk, cliffFactor);

  // 高峰素雪/仙岚覆顶（仅在山顶缓坡显露）
  const snowHeight = smoothstep(float(18.5), float(29.0), h.add(macroNoise.mul(3.5)));
  const snowSlope = smoothstep(float(0.58), float(0.82), slope);
  surface = mix(surface, snowPeak, snowHeight.mul(snowSlope).mul(0.88));

  // 血色禁地区域（围绕 (0, -85) 平滑融入玄黑煞石地貌）
  const distToAltar = length(worldPos.xz.sub(vec2(0.0, -85.0)));
  const bloodZoneMask = float(1.0).sub(smoothstep(float(28.0), float(52.0), distToAltar));
  const bloodBase = mix(bloodSoil, bloodStone, clamp(macroNoise.mul(0.6).add(0.5), 0.0, 1.0));
  surface = mix(surface, bloodBase, bloodZoneMask.mul(0.85));

  // 主峰汉白玉周边灵气微青润色
  const distToPeak = length(worldPos.xz);
  const peakMistMask = float(1.0).sub(smoothstep(float(18.0), float(34.0), distToPeak));
  surface = mix(surface, color('#587d72'), peakMistMask.mul(0.28));

  // 渡劫天象压暗与冷紫反光
  const tribTint = mix(surface, surface.mul(color('#6e6896')), uniforms.tribulation.mul(0.55));
  mat.colorNode = tribTint;

  // 灵脉微光（山体缝隙中流动的青碧灵气 / 血色禁地暗红煞纹）
  const veinWave = sin(worldPos.x.mul(0.11).add(worldPos.z.mul(0.09)).add(time.mul(0.75)))
    .mul(0.5)
    .add(0.5);
  const veinPattern = smoothstep(float(0.62), float(0.88), detailNoise.mul(0.5).add(0.5))
    .mul(veinWave);
  const spiritGlow = color('#3de8a5').mul(veinPattern).mul(float(0.14).mul(float(1.0).sub(bloodZoneMask)));
  const bloodGlow = color('#d92b4b')
    .mul(veinPattern)
    .mul(bloodZoneMask)
    .mul(0.32);
  const snowRim = color('#6eb8d4').mul(snowHeight).mul(0.08);

  mat.emissiveNode = spiritGlow.add(bloodGlow).add(snowRim);
  mat.roughnessNode = clamp(
    float(0.88).sub(snowHeight.mul(0.22)).sub(shoreFactor.mul(0.15)).add(detailNoise.mul(0.06)),
    0.45,
    0.96
  );

  return mat;
}

/**
 * 2. TSL 动态云海材质（支持主峰周边与低谷翻涌流动 + 渡劫紫雷涌动）
 */
export function createCloudSeaMaterial(
  uniforms: WorldShaderUniforms,
  layerOffset = 0
): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const t = time.mul(float(0.14).add(uniforms.tribulation.mul(0.18))).add(float(layerOffset * 7.3));

  // 顶点波浪缓慢起伏（在 GPU 上实时驱动云涛翻涌）
  const waveA = sin(positionLocal.x.mul(0.032).add(t.mul(1.8)));
  const waveB = cos(positionLocal.z.mul(0.029).sub(t.mul(1.4)));
  const lift = waveA.mul(waveB).mul(float(1.35).add(uniforms.tribulation.mul(1.15)));
  mat.positionNode = positionLocal.add(vec3(0.0, lift, 0.0));

  // 双层流云噪声
  const flowPos1 = vec3(
    positionWorld.x.mul(0.015).add(t.mul(0.35)),
    float(layerOffset * 2.1),
    positionWorld.z.mul(0.015).sub(t.mul(0.22))
  );
  const flowPos2 = vec3(
    positionWorld.x.mul(0.034).sub(t.mul(0.24)),
    float(layerOffset * 4.5 + 1.2),
    positionWorld.z.mul(0.034).add(t.mul(0.31))
  );
  const n1 = mx_fractal_noise_float(flowPos1, 3, 2.0, 0.5).mul(0.5).add(0.5);
  const n2 = mx_noise_float(flowPos2).mul(0.5).add(0.5);
  const cloudDensity = clamp(n1.mul(0.68).add(n2.mul(0.42)), 0.0, 1.0);

  // 晴朗仙境云海色 vs 渡劫暗紫劫云色
  const calmCloudLow = color('#8bbac9');
  const calmCloudHigh = color('#eaf6f8');
  const calmCol = mix(calmCloudLow, calmCloudHigh, smoothstep(float(0.25), float(0.82), cloudDensity));

  const stormCloudLow = color('#19112b');
  const stormCloudHigh = color('#4e3678');
  const stormCol = mix(stormCloudLow, stormCloudHigh, smoothstep(float(0.28), float(0.85), cloudDensity));

  let finalCol = mix(calmCol, stormCol, uniforms.tribulation);
  // 渡劫雷光在云海内部透射微闪
  const thunderFlashCol = color('#b9a0ff').mul(uniforms.lightningFlash).mul(cloudDensity).mul(1.15);
  finalCol = finalCol.add(thunderFlashCol);

  // 径向渐变：最外缘渐隐入雾，主峰与内盆地留出恰到好处的半透轻雾
  const radial = length(positionWorld.xz.sub(vec2(0.0, -20.0)));
  const outerFade = float(1.0).sub(smoothstep(float(155.0), float(250.0), radial));
  const innerMask = smoothstep(float(28.0), float(88.0), radial);
  const cloudAlpha = smoothstep(float(0.26), float(0.76), cloudDensity)
    .mul(outerFade)
    .mul(mix(float(0.22), float(0.72), innerMask));

  mat.colorNode = finalCol;
  mat.opacityNode = clamp(cloudAlpha, 0.0, 0.82);

  return mat;
}

/**
 * 3A. TSL 碧波灵潭水面材质（动态灵波纹、菲涅尔亮边、灵泉辉光）
 */
export function createJadeWaterMaterial(
  uniforms: WorldShaderUniforms
): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    transparent: true,
    roughness: 0.14,
    metalness: 0.12,
  });

  const t = time.mul(0.95);

  // 轻微水面灵波位移
  const ripplePos = sin(positionLocal.x.mul(0.65).add(t.mul(1.6)))
    .mul(cos(positionLocal.z.mul(0.58).sub(t.mul(1.2))))
    .mul(0.075);
  mat.positionNode = positionLocal.add(vec3(0.0, ripplePos, 0.0));

  // 程序化水波焦散纹路
  const pA = vec3(positionWorld.x.mul(0.22).add(t.mul(0.25)), float(0.0), positionWorld.z.mul(0.22).sub(t.mul(0.18)));
  const pB = vec3(positionWorld.x.mul(0.36).sub(t.mul(0.22)), float(2.1), positionWorld.z.mul(0.36).add(t.mul(0.28)));
  const wave1 = mx_noise_float(pA).mul(0.5).add(0.5);
  const wave2 = mx_noise_float(pB).mul(0.5).add(0.5);
  const caustic = smoothstep(float(0.56), float(0.88), wave1.mul(0.55).add(wave2.mul(0.55)));

  // 湖心到岸边颜色渐变
  const distCenter = length(positionWorld.xz.sub(vec2(48.0, -15.0)));
  const edgeFactor = smoothstep(float(6.0), float(19.5), distCenter);

  const deepJade = color('#0f5261');
  const shallowJade = color('#34c9b8');
  const waterBase = mix(deepJade, shallowJade, edgeFactor.mul(0.75).add(wave1.mul(0.25)));

  // 菲涅尔高光边缘
  const viewDir = normalize(cameraPosition.sub(positionWorld));
  const fresnel = pow(float(1.0).sub(clamp(dot(normalize(normalWorld), viewDir), 0.0, 1.0)), 3.0);

  const foamLine = smoothstep(float(15.2), float(19.0), distCenter)
    .mul(sin(distCenter.mul(2.4).sub(t.mul(2.2))).mul(0.5).add(0.5));

  const finalWater = mix(waterBase, color('#aefaf2'), clamp(fresnel.mul(0.72).add(foamLine.mul(0.45)), 0.0, 1.0));
  mat.colorNode = mix(finalWater, finalWater.mul(color('#6b7aa8')), uniforms.tribulation.mul(0.45));

  // 灵泉辉光（触发柔和 Bloom）
  const spiritShimmer = color('#4cf5df').mul(caustic.mul(0.45).add(fresnel.mul(0.55)));
  mat.emissiveNode = spiritShimmer;
  mat.opacityNode = clamp(float(0.82).sub(edgeFactor.mul(0.14)).add(fresnel.mul(0.15)), 0.55, 0.94);

  return mat;
}

/**
 * 3B. TSL 高山飞瀑材质（流动玉瀑、雪白水沫与灵泉泛光）
 */
export function createWaterfallMaterial(
  uniforms: WorldShaderUniforms
): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const texUv = uv();
  const scrollV = texUv.y.add(time.mul(1.35));

  const streakA = mx_noise_float(vec3(texUv.x.mul(10.0), scrollV.mul(3.5), float(0.5))).mul(0.5).add(0.5);
  const streakB = mx_noise_float(vec3(texUv.x.mul(19.0), scrollV.mul(6.8), float(2.7))).mul(0.5).add(0.5);
  const foam = smoothstep(float(0.32), float(0.86), streakA.mul(0.6).add(streakB.mul(0.5)));

  // 底部汇入灵潭处呈现雪白泡沫辉光
  const splashBottom = float(1.0).sub(smoothstep(float(0.0), float(0.24), texUv.y));
  const edgeFadeX = smoothstep(float(0.0), float(0.16), texUv.x)
    .mul(float(1.0).sub(smoothstep(float(0.84), float(1.0), texUv.x)));
  const topFadeY = float(1.0).sub(smoothstep(float(0.88), float(1.0), texUv.y));

  const jadeFlow = mix(color('#5ce6dc'), color('#e8ffff'), clamp(foam.add(splashBottom.mul(0.7)), 0.0, 1.0));
  const hdrBoost = float(1.05).add(splashBottom.mul(0.45)).add(foam.mul(0.25));
  mat.colorNode = mix(jadeFlow, jadeFlow.mul(color('#8586bd')), uniforms.tribulation.mul(0.4)).mul(hdrBoost);
  mat.opacityNode = clamp(edgeFadeX.mul(topFadeY).mul(foam.mul(0.55).add(0.38).add(splashBottom.mul(0.3))), 0.0, 0.92);

  return mat;
}

/**
 * 4A. TSL 黄枫谷八卦聚灵阵盘材质（旋转发光符文环 + 八卦刻度 + 灵力脉冲，支持 Bloom）
 */
export function createBaguaArrayMaterial(
  uniforms: WorldShaderUniforms
): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
  const r = length(p);
  const ang = atan(p.y, p.x);

  // 多重同心发光环
  const ringOuter = float(1.0).sub(smoothstep(float(0.0), float(0.028), abs(r.sub(0.92))));
  const ringMid = float(1.0).sub(smoothstep(float(0.0), float(0.022), abs(r.sub(0.68))));
  const ringInner = float(1.0).sub(smoothstep(float(0.0), float(0.020), abs(r.sub(0.38))));

  // 旋转八卦八段符文环（外圈顺转、中圈逆转）
  const baguaBand = smoothstep(float(0.70), float(0.73), r).mul(float(1.0).sub(smoothstep(float(0.87), float(0.90), r)));
  const baguaSeg = smoothstep(float(-0.15), float(0.25), cos(ang.mul(8.0).add(time.mul(0.38))));
  const baguaBars = smoothstep(float(0.25), float(0.55), sin(r.mul(95.0)));
  const baguaRunes = baguaBand.mul(baguaSeg).mul(baguaBars);

  // 中圈二十四道剑气刻度
  const tickBand = smoothstep(float(0.42), float(0.45), r).mul(float(1.0).sub(smoothstep(float(0.64), float(0.66), r)));
  const ticks = smoothstep(float(0.72), float(0.94), cos(ang.mul(24.0).sub(time.mul(0.55))));
  const innerRunes = tickBand.mul(ticks);

  // 中心灵脉脉冲扩散波
  const pulseRadius = fract(time.mul(0.26));
  const pulseRing = float(1.0)
    .sub(smoothstep(float(0.0), float(0.09), abs(r.sub(pulseRadius))))
    .mul(float(1.0).sub(pulseRadius));

  // 中心太极光晕
  const coreGlow = float(1.0).sub(smoothstep(float(0.0), float(0.36), r));
  const taijiSwirl = sin(ang.mul(2.0).add(r.mul(9.0)).sub(time.mul(1.1))).mul(0.35).add(0.65);

  const jadeCol = color('#45f5b0');
  const goldCol = color('#ffd86b');

  const energy = ringOuter
    .mul(1.15)
    .add(ringMid.mul(0.95))
    .add(ringInner.mul(1.05))
    .add(baguaRunes.mul(0.95))
    .add(innerRunes.mul(0.72))
    .add(pulseRing.mul(0.85))
    .add(coreGlow.mul(taijiSwirl).mul(0.42));

  const circleMask = float(1.0).sub(smoothstep(float(0.95), float(1.0), r));
  const pulseBreath = sin(time.mul(2.1)).mul(0.14).add(0.98);
  const colMix = mix(jadeCol, goldCol, clamp(ringOuter.add(baguaRunes.mul(0.75)).add(ringInner.mul(0.5)), 0.0, 1.0));
  const tribBoost = float(1.15).add(uniforms.tribulation.mul(0.45));

  mat.colorNode = colMix.mul(energy).mul(pulseBreath).mul(tribBoost);
  mat.opacityNode = clamp(energy.mul(circleMask).mul(0.88), 0.0, 0.96);

  return mat;
}

/**
 * 4B. TSL 血色禁地禁制法阵材质（暗红血煞符环 + 逆向阵印脉冲，支持 Bloom）
 */
export function createBloodSealMaterial(
  uniforms: WorldShaderUniforms
): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
  const r = length(p);
  const ang = atan(p.y, p.x);

  const ring1 = float(1.0).sub(smoothstep(float(0.0), float(0.03), abs(r.sub(0.92))));
  const ring2 = float(1.0).sub(smoothstep(float(0.0), float(0.025), abs(r.sub(0.64))));
  const ring3 = float(1.0).sub(smoothstep(float(0.0), float(0.022), abs(r.sub(0.32))));

  // 六煞阵纹与逆旋裂隙
  const sealBand = smoothstep(float(0.66), float(0.69), r).mul(float(1.0).sub(smoothstep(float(0.88), float(0.90), r)));
  const hexRunes = smoothstep(float(0.35), float(0.78), cos(ang.mul(6.0).sub(time.mul(0.48))))
    .mul(smoothstep(float(0.1), float(0.6), sin(ang.mul(18.0).add(time.mul(0.9)))));
  const spokes = smoothstep(float(0.92), float(0.985), abs(cos(ang.mul(3.0).add(time.mul(0.22)))))
    .mul(smoothstep(float(0.32), float(0.36), r))
    .mul(float(1.0).sub(smoothstep(float(0.90), float(0.93), r)));

  // 血煞脉动
  const bloodPulse = fract(time.mul(0.32));
  const waveRing = float(1.0)
    .sub(smoothstep(float(0.0), float(0.11), abs(r.sub(bloodPulse))))
    .mul(float(1.0).sub(bloodPulse));
  const coreHeat = float(1.0).sub(smoothstep(float(0.0), float(0.34), r));

  const energy = ring1
    .mul(1.2)
    .add(ring2.mul(1.0))
    .add(ring3.mul(1.1))
    .add(sealBand.mul(hexRunes).mul(1.15))
    .add(spokes.mul(0.85))
    .add(waveRing.mul(0.95))
    .add(coreHeat.mul(0.55));

  const circleMask = float(1.0).sub(smoothstep(float(0.95), float(1.0), r));
  const heartbeat = sin(time.mul(3.2)).mul(0.18).add(1.02);
  const crimson = color('#ff2448');
  const ember = color('#ff7c3a');
  const col = mix(crimson, ember, clamp(waveRing.add(ring3.mul(0.6)), 0.0, 1.0));

  mat.colorNode = col.mul(energy).mul(heartbeat).mul(float(1.25).add(uniforms.tribulation.mul(0.35)));
  mat.opacityNode = clamp(energy.mul(circleMask).mul(0.9), 0.0, 0.96);

  return mat;
}

/**
 * 5. TSL 仙侠天空穹顶材质（东方水墨青碧晴空 + 渡劫暗紫雷云天象 + 雷光微闪）
 */
export function createSkyDomeMaterial(
  uniforms: WorldShaderUniforms
): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const dir = normalize(positionLocal);
  const elev = clamp(dir.y, -0.2, 1.0);
  const upT = clamp(dir.y, 0.0, 1.0);

  // 晴朗仙境天空渐变（东方水墨青碧 -> 暖金地平岚）
  const calmZenith = color('#123a5c');
  const calmMid = color('#418cb0');
  const calmHorizon = color('#cbe7e0');
  const calmGround = color('#7aaab5');

  let calmSky = mix(calmHorizon, calmMid, smoothstep(float(0.0), float(0.38), upT));
  calmSky = mix(calmSky, calmZenith, smoothstep(float(0.32), float(0.92), upT));
  calmSky = mix(calmGround, calmSky, smoothstep(float(-0.14), float(0.05), elev));

  // 仙阳与金色光晕
  const sunAmt = max(dot(dir, uniforms.sunDirection), 0.0);
  const sunHalo = pow(sunAmt, 10.0).mul(0.38).add(pow(sunAmt, 96.0).mul(0.85));
  const sunDisc = smoothstep(float(0.9978), float(0.9994), sunAmt).mul(1.8);
  calmSky = calmSky.add(color('#ffe7b5').mul(sunHalo)).add(color('#fff8df').mul(sunDisc));

  // 高空轻纱仙云
  const cloudCoord = vec3(
    dir.x.mul(3.4).add(time.mul(0.018)),
    dir.y.mul(2.2),
    dir.z.mul(3.4).sub(time.mul(0.012))
  );
  const skyCloudNoise = mx_fractal_noise_float(cloudCoord, 3, 2.0, 0.5).mul(0.5).add(0.5);
  const skyCloudMask = smoothstep(float(0.46), float(0.84), skyCloudNoise)
    .mul(smoothstep(float(0.04), float(0.32), upT))
    .mul(float(1.0).sub(smoothstep(float(0.75), float(0.98), upT)));
  calmSky = mix(calmSky, color('#eef8f8'), skyCloudMask.mul(0.42));

  // 渡劫暗紫雷劫天象
  const stormZenith = color('#080414');
  const stormMid = color('#23123b');
  const stormHorizon = color('#3a1e4d');
  let stormSky = mix(stormHorizon, stormMid, smoothstep(float(0.0), float(0.45), upT));
  stormSky = mix(stormSky, stormZenith, smoothstep(float(0.42), float(0.95), upT));

  // 劫云螺旋翻涌与雷光裂纹
  const swirlAng = atan(dir.z, dir.x).add(upT.mul(2.4)).sub(time.mul(0.16));
  const stormNoiseCoord = vec3(
    cos(swirlAng).mul(2.8),
    upT.mul(3.2).sub(time.mul(0.08)),
    sin(swirlAng).mul(2.8)
  );
  const stormCloud = mx_fractal_noise_float(stormNoiseCoord, 3, 2.1, 0.5).mul(0.5).add(0.5);
  stormSky = mix(stormSky, color('#4f2e7a'), smoothstep(float(0.42), float(0.86), stormCloud).mul(0.52));

  // 渡劫雷光微闪（在高空云缝中迸现紫白电芒）
  const lightningVeins = smoothstep(float(0.62), float(0.92), stormCloud)
    .mul(smoothstep(float(0.12), float(0.55), upT))
    .mul(uniforms.lightningFlash);
  const stormLit = add(stormSky, color('#d2bdff').mul(lightningVeins).mul(1.9));

  mat.colorNode = mix(calmSky, stormLit, uniforms.tribulation);
  return mat;
}

/**
 * 6. 聚灵水晶 / 血煞魔晶 / 仙山灵石的 TSL 菲涅尔发光材质
 */
export function createSpiritCrystalMaterial(
  baseHex: string,
  emissiveHex: string,
  emissiveStrength = 1.15
): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.16,
    metalness: 0.25,
  });

  const viewDir = normalize(cameraPosition.sub(positionWorld));
  const fresnel = pow(float(1.0).sub(clamp(dot(normalize(normalWorld), viewDir), 0.0, 1.0)), 2.4);
  const pulse = sin(time.mul(2.2).add(positionWorld.x.mul(0.2)).add(positionWorld.z.mul(0.2)))
    .mul(0.2)
    .add(0.9);

  mat.colorNode = color(baseHex);
  mat.emissiveNode = color(emissiveHex)
    .mul(fresnel.mul(0.85).add(0.32))
    .mul(pulse)
    .mul(emissiveStrength);

  return mat;
}

/**
 * 7. 灵草底座光环 TSL 材质（支持催熟升级为璀璨千年灵光）
 */
export function createHerbAuraMaterial(
  baseHex: string,
  maturedUniform: FloatUniform,
  activeUniform: FloatUniform
): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
  const r = length(p);
  const ang = atan(p.y, p.x);

  const ring = float(1.0).sub(smoothstep(float(0.0), float(0.12), abs(r.sub(0.76))));
  const petals = smoothstep(float(0.15), float(0.85), cos(ang.mul(6.0).add(time.mul(1.4))))
    .mul(smoothstep(float(0.22), float(0.72), r))
    .mul(float(1.0).sub(smoothstep(float(0.76), float(0.94), r)));
  const glow = float(1.0).sub(smoothstep(float(0.0), float(0.88), r));
  const pulse = sin(time.mul(3.1)).mul(0.18).add(0.92);

  const normalCol = color(baseHex);
  const maturedCol = mix(color('#54ff9d'), color('#ffe27a'), float(0.36));
  const finalCol = mix(normalCol, maturedCol, maturedUniform);

  const energy = ring.mul(1.2).add(petals.mul(0.75)).add(glow.mul(0.45));
  const intensity = float(1.05).add(maturedUniform.mul(0.75));
  const circleFade = float(1.0).sub(smoothstep(float(0.92), float(1.0), r));

  mat.colorNode = finalCol.mul(energy).mul(pulse).mul(intensity).mul(activeUniform);
  mat.opacityNode = clamp(energy.mul(circleFade).mul(0.85).mul(activeUniform), 0.0, 0.95);

  return mat;
}

/**
 * 8. 天地灵气光尘 TSL 材质（基于 InstancedMesh，WebGPU 与 WebGL 2 均呈现清晰光晕粒子）
 */
export function createQiDustMaterial(
  uniforms: WorldShaderUniforms
): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // 每个实例基于世界坐标相位在 GPU 中做柔和飘浮与闪烁
  const phase = positionWorld.x.mul(0.19).add(positionWorld.z.mul(0.23)).add(positionWorld.y.mul(0.31));
  const floatY = sin(time.mul(0.85).add(phase)).mul(1.4);
  const swayX = cos(time.mul(0.55).add(phase.mul(1.3))).mul(0.65);
  const swayZ = sin(time.mul(0.62).sub(phase.mul(0.9))).mul(0.65);

  mat.positionNode = positionLocal.add(vec3(swayX, floatY, swayZ));

  const twinkle = sin(time.mul(2.4).add(phase.mul(2.0))).mul(0.42).add(0.62);
  const calmQi = mix(color('#62ffd0'), color('#ffe89a'), sin(phase).mul(0.5).add(0.5));
  const stormQi = color('#a882ff');
  const col = mix(calmQi, stormQi, uniforms.tribulation.mul(0.75));

  mat.colorNode = col.mul(twinkle).mul(1.35);
  mat.opacityNode = clamp(twinkle.mul(0.82), 0.15, 0.9);

  return mat;
}
