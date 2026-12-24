import * as THREE from 'three';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import {
  getCocktailById,
  getShenlongPackageById,
} from './BarCocktailCatalog.js';

/**
 * 萝卜洲 · 巴厘落日俱乐部 Club 2.0 100× 精致赛璐璐 3D 建模工厂（BarGlass3DFactory.js）
 *
 * - 100% 遵循 art-style-contract.md：全部采用 MeshToonMaterial(getAnimeToonGradient('crisp3')) 与
 *   MeshBasicMaterial（火焰、荧光、冷焰火、LED 流光、上升气泡），0 MeshStandardMaterial，0 动态光源，0 系统 Emoji。
 * - 100% 遵循 collision-contract.md：全部子网格显式标记 obstacle = false 并附带 passthrough 注释。
 * - 导出：
 *   1) createCocktail3D(drinkOrSpec, opts) — 7 种杯型（含全新厚底 shot 火焰一口闷杯）+ 真实动态多层蓝/橙赛璐璐火焰 + 浮冰/气泡/装饰
 *   2) createShenlongShowcase3D(pkgId, opts) — 3 档神龙套雕塑级 3D 中心景（6瓶金皇冰盘 / 18瓶三层水晶香槟塔 / 36瓶至尊金龙LED战车）
 *   3) createDJHeadphones3D(opts) — 霓虹蒂芙尼流光 DJ 头戴监听耳机
 *   4) createShaker3D / createBartenderApron3D — 保留轻量兼容导出
 */

function tagBarPropMesh(mesh, { allowOutline = false } = {}) {
  mesh.userData.obstacle = false; // collision-allow-passthrough: bar club 3d prop
  mesh.userData.skipPlanarReflection = true;
  if (!allowOutline) {
    mesh.userData.skipAnimeOutline = true;
  }
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

function makeToonMat(color, extra = null) {
  const opts = {
    color,
    gradientMap: getAnimeToonGradient('crisp3'),
  };
  if (extra) Object.assign(opts, extra);
  return new THREE.MeshToonMaterial(opts);
}

function makeGlassMat(color = 0xe8f9ff, opacity = 0.30) {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: getAnimeToonGradient('crisp3'),
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

function makeAdditiveGlowMat(color, opacity = 0.85) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function resolveCocktailSpec(drinkOrSpec) {
  if (typeof drinkOrSpec === 'string') {
    const found = getCocktailById(drinkOrSpec);
    if (found) return found;
  }
  if (drinkOrSpec && typeof drinkOrSpec === 'object') {
    if (drinkOrSpec.id && !drinkOrSpec.layers) {
      const found = getCocktailById(drinkOrSpec.id);
      if (found) return { ...found, ...drinkOrSpec };
    }
    return {
      id: drinkOrSpec.id || 'custom_drink',
      glassType: drinkOrSpec.glassType || 'highball',
      layers: Array.isArray(drinkOrSpec.layers) && drinkOrSpec.layers.length > 0
        ? drinkOrSpec.layers
        : [{ color: '#58d48e', ratio: 1 }],
      iceType: drinkOrSpec.iceType || 'cubed',
      garnish: drinkOrSpec.garnish || 'none',
      isFlaming: Boolean(drinkOrSpec.isFlaming),
      flameColor: drinkOrSpec.flameColor || 0x38d9ff,
      isChampagne: Boolean(drinkOrSpec.isChampagne),
    };
  }
  return getCocktailById('b52_flaming_shot');
}

const GLASS_PROFILES = Object.freeze({
  shot: Object.freeze({
    height: 0.118,
    rimY: 0.116,
    rimR: 0.036,
    liqBottomY: 0.028,
    liqTopY: 0.104,
    rAt: (y) => THREE.MathUtils.lerp(0.025, 0.033, THREE.MathUtils.clamp((y - 0.028) / 0.076, 0, 1)),
    isSparklingCapable: false,
  }),
  highball: Object.freeze({
    height: 0.215,
    rimY: 0.212,
    rimR: 0.043,
    liqBottomY: 0.022,
    liqTopY: 0.194,
    rAt: (y) => THREE.MathUtils.lerp(0.032, 0.039, THREE.MathUtils.clamp((y - 0.022) / 0.172, 0, 1)),
    isSparklingCapable: true,
  }),
  martini: Object.freeze({
    height: 0.222,
    rimY: 0.219,
    rimR: 0.064,
    liqBottomY: 0.126,
    liqTopY: 0.205,
    rAt: (y) => THREE.MathUtils.lerp(0.011, 0.056, THREE.MathUtils.clamp((y - 0.126) / 0.079, 0, 1)),
    isSparklingCapable: false,
  }),
  rocks: Object.freeze({
    height: 0.136,
    rimY: 0.133,
    rimR: 0.050,
    liqBottomY: 0.026,
    liqTopY: 0.116,
    rAt: (y) => THREE.MathUtils.lerp(0.041, 0.046, THREE.MathUtils.clamp((y - 0.026) / 0.090, 0, 1)),
    isSparklingCapable: false,
  }),
  hurricane: Object.freeze({
    height: 0.244,
    rimY: 0.241,
    rimR: 0.049,
    liqBottomY: 0.058,
    liqTopY: 0.222,
    rAt: (y) => {
      const t = THREE.MathUtils.clamp((y - 0.058) / 0.164, 0, 1);
      if (t < 0.38) return THREE.MathUtils.lerp(0.028, 0.048, t / 0.38);
      if (t < 0.72) return THREE.MathUtils.lerp(0.048, 0.034, (t - 0.38) / 0.34);
      return THREE.MathUtils.lerp(0.034, 0.044, (t - 0.72) / 0.28);
    },
    isSparklingCapable: true,
  }),
  flute: Object.freeze({
    height: 0.262,
    rimY: 0.259,
    rimR: 0.035,
    liqBottomY: 0.106,
    liqTopY: 0.242,
    rAt: (y) => {
      const t = THREE.MathUtils.clamp((y - 0.106) / 0.136, 0, 1);
      if (t < 0.25) return THREE.MathUtils.lerp(0.011, 0.033, t / 0.25);
      return THREE.MathUtils.lerp(0.033, 0.030, (t - 0.25) / 0.75);
    },
    isSparklingCapable: true,
  }),
  coconut: Object.freeze({
    height: 0.172,
    rimY: 0.165,
    rimR: 0.056,
    liqBottomY: 0.046,
    liqTopY: 0.154,
    rAt: (y) => {
      const t = THREE.MathUtils.clamp((y - 0.046) / 0.108, 0, 1);
      return THREE.MathUtils.lerp(0.044, 0.050, Math.sin(t * Math.PI * 0.72));
    },
    isSparklingCapable: false,
  }),
});

function buildVesselShell(glassType, isChampagne, ownedGeos, ownedMats) {
  const shell = new THREE.Group();
  shell.name = `BarGlassShell_${glassType}`;

  const track = (geo, mat, { allowOutline = false, pos = null, rot = null } = {}) => {
    ownedGeos.push(geo);
    ownedMats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    tagBarPropMesh(m, { allowOutline });
    shell.add(m);
    return m;
  };

  if (glassType === 'coconut') {
    const outerPts = [
      new THREE.Vector2(0.001, 0.006),
      new THREE.Vector2(0.044, 0.008),
      new THREE.Vector2(0.068, 0.040),
      new THREE.Vector2(0.075, 0.092),
      new THREE.Vector2(0.069, 0.140),
      new THREE.Vector2(0.061, 0.166),
      new THREE.Vector2(0.054, 0.166),
    ];
    track(new THREE.LatheGeometry(outerPts, 20), makeToonMat(0x6e4429), { allowOutline: true });
    const meatGeo = new THREE.TorusGeometry(0.0565, 0.0055, 8, 22);
    meatGeo.rotateX(Math.PI * 0.5);
    track(meatGeo, makeToonMat(0xfaf3e3), { allowOutline: true, pos: [0, 0.164, 0] });
    track(new THREE.CylinderGeometry(0.0755, 0.0745, 0.016, 20, 1, true), makeToonMat(0xd4a96a), {
      allowOutline: true,
      pos: [0, 0.086, 0],
    });
    track(new THREE.CylinderGeometry(0.043, 0.046, 0.010, 16), makeToonMat(0x4c2d19), {
      allowOutline: true,
      pos: [0, 0.005, 0],
    });
    return shell;
  }

  const glassMat = makeGlassMat(isChampagne ? 0xfff8dc : 0xe8f9ff, 0.28);
  const thickBaseMat = makeGlassMat(isChampagne ? 0xffe9a8 : 0xd8f3fc, 0.54);
  const rimHighlightMat = new THREE.MeshBasicMaterial({
    color: isChampagne ? 0xffe788 : 0xffffff,
    transparent: true,
    opacity: 0.78,
  });
  ownedMats.push(glassMat, thickBaseMat, rimHighlightMat);

  const addMesh = (geo, mat, pos = null, rot = null) => {
    ownedGeos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    tagBarPropMesh(m, { allowOutline: false });
    shell.add(m);
    return m;
  };

  if (glassType === 'shot') {
    // 晶莹厚底棱面烈酒子弹杯（专为 B-52 / 烈焰龙舌兰一口闷雕琢！）
    addMesh(new THREE.CylinderGeometry(0.027, 0.026, 0.028, 12), thickBaseMat, [0, 0.014, 0]);
    addMesh(new THREE.CylinderGeometry(0.036, 0.027, 0.088, 16, 1, true), glassMat, [0, 0.072, 0]);
    const goldAccent = makeToonMat(0xe8c064);
    ownedMats.push(goldAccent);
    const baseBand = new THREE.TorusGeometry(0.027, 0.0018, 8, 20);
    baseBand.rotateX(Math.PI * 0.5);
    addMesh(baseBand, goldAccent, [0, 0.028, 0]);
    const rim = new THREE.TorusGeometry(0.036, 0.0020, 8, 22);
    rim.rotateX(Math.PI * 0.5);
    addMesh(rim, rimHighlightMat, [0, 0.116, 0]);
  } else if (glassType === 'highball') {
    addMesh(new THREE.CylinderGeometry(0.036, 0.035, 0.022, 18), thickBaseMat, [0, 0.011, 0]);
    addMesh(new THREE.CylinderGeometry(0.043, 0.036, 0.192, 18, 1, true), glassMat, [0, 0.118, 0]);
    const rim = new THREE.TorusGeometry(0.043, 0.0018, 8, 24);
    rim.rotateX(Math.PI * 0.5);
    addMesh(rim, rimHighlightMat, [0, 0.213, 0]);
  } else if (glassType === 'rocks') {
    addMesh(new THREE.CylinderGeometry(0.045, 0.044, 0.026, 16), thickBaseMat, [0, 0.013, 0]);
    addMesh(new THREE.CylinderGeometry(0.050, 0.045, 0.108, 16, 1, true), glassMat, [0, 0.080, 0]);
    const rim = new THREE.TorusGeometry(0.050, 0.0022, 8, 24);
    rim.rotateX(Math.PI * 0.5);
    addMesh(rim, rimHighlightMat, [0, 0.134, 0]);
  } else if (glassType === 'martini') {
    addMesh(new THREE.CylinderGeometry(0.043, 0.045, 0.007, 20), thickBaseMat, [0, 0.0035, 0]);
    addMesh(new THREE.CylinderGeometry(0.0055, 0.0068, 0.112, 12), thickBaseMat, [0, 0.062, 0]);
    addMesh(new THREE.CylinderGeometry(0.064, 0.0075, 0.104, 22, 1, true), glassMat, [0, 0.168, 0]);
    const rim = new THREE.TorusGeometry(0.064, 0.0018, 8, 26);
    rim.rotateX(Math.PI * 0.5);
    addMesh(rim, rimHighlightMat, [0, 0.220, 0]);
  } else if (glassType === 'hurricane') {
    addMesh(new THREE.CylinderGeometry(0.041, 0.044, 0.008, 20), thickBaseMat, [0, 0.004, 0]);
    addMesh(new THREE.CylinderGeometry(0.009, 0.012, 0.044, 14), thickBaseMat, [0, 0.030, 0]);
    const pts = [
      new THREE.Vector2(0.009, 0.050),
      new THREE.Vector2(0.034, 0.062),
      new THREE.Vector2(0.052, 0.106),
      new THREE.Vector2(0.049, 0.144),
      new THREE.Vector2(0.038, 0.184),
      new THREE.Vector2(0.043, 0.214),
      new THREE.Vector2(0.050, 0.242),
    ];
    addMesh(new THREE.LatheGeometry(pts, 20), glassMat);
    const rim = new THREE.TorusGeometry(0.050, 0.0018, 8, 24);
    rim.rotateX(Math.PI * 0.5);
    addMesh(rim, rimHighlightMat, [0, 0.242, 0]);
  } else {
    // flute 郁金香香槟杯（若为神龙香槟增加香槟金杯脚与金环）
    const stemMat = isChampagne ? makeToonMat(0xf0c250) : thickBaseMat;
    if (isChampagne) ownedMats.push(stemMat);
    addMesh(new THREE.CylinderGeometry(0.038, 0.040, 0.007, 20), stemMat, [0, 0.0035, 0]);
    addMesh(new THREE.CylinderGeometry(0.0048, 0.0062, 0.096, 12), stemMat, [0, 0.054, 0]);
    const pts = [
      new THREE.Vector2(0.006, 0.100),
      new THREE.Vector2(0.025, 0.116),
      new THREE.Vector2(0.038, 0.152),
      new THREE.Vector2(0.037, 0.210),
      new THREE.Vector2(0.035, 0.260),
    ];
    addMesh(new THREE.LatheGeometry(pts, 20), glassMat);
    const rim = new THREE.TorusGeometry(0.035, 0.0018, 8, 24);
    rim.rotateX(Math.PI * 0.5);
    addMesh(rim, rimHighlightMat, [0, 0.260, 0]);
  }

  return shell;
}

function buildCoaster(ownedGeos, ownedMats) {
  const coaster = new THREE.Group();
  coaster.name = 'BaliTravertineCoaster';
  const stoneGeo = new THREE.CylinderGeometry(0.068, 0.071, 0.011, 24);
  const stoneMat = makeToonMat(0xf4efe6);
  ownedGeos.push(stoneGeo);
  ownedMats.push(stoneMat);
  const stone = new THREE.Mesh(stoneGeo, stoneMat);
  stone.position.y = 0.0055;
  tagBarPropMesh(stone, { allowOutline: true });
  coaster.add(stone);

  const brassGeo = new THREE.TorusGeometry(0.064, 0.0028, 8, 28);
  brassGeo.rotateX(Math.PI * 0.5);
  const brassMat = makeToonMat(0xe2bc6a);
  ownedGeos.push(brassGeo);
  ownedMats.push(brassMat);
  const brass = new THREE.Mesh(brassGeo, brassMat);
  brass.position.y = 0.011;
  tagBarPropMesh(brass, { allowOutline: false });
  coaster.add(brass);

  return coaster;
}

function buildIceGroup(iceType, profile, ownedGeos, ownedMats) {
  const grp = new THREE.Group();
  grp.name = `BarIce_${iceType}`;
  if (iceType === 'none') return grp;

  const iceMat = makeToonMat(0xdbf6ff, {
    transparent: true,
    opacity: 0.74,
    emissive: 0x4b8ca3,
    emissiveIntensity: 0.12,
  });
  ownedMats.push(iceMat);

  if (iceType === 'sphere') {
    const r = Math.min(profile.rAt((profile.liqBottomY + profile.liqTopY) * 0.5) * 0.74, 0.029);
    const geo = new THREE.SphereGeometry(r, 14, 12);
    ownedGeos.push(geo);
    const sphere = new THREE.Mesh(geo, iceMat);
    sphere.position.set(0, -r * 0.45, 0);
    tagBarPropMesh(sphere, { allowOutline: false });
    grp.add(sphere);
  } else if (iceType === 'crushed') {
    const baseR = Math.max(0.022, profile.rAt(profile.liqTopY - 0.01) * 0.65);
    const shardGeo = new THREE.OctahedronGeometry(0.0085, 0);
    ownedGeos.push(shardGeo);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + (i % 3) * 0.35;
      const rr = baseR * (0.28 + (i % 4) * 0.19);
      const m = new THREE.Mesh(shardGeo, iceMat);
      m.position.set(Math.cos(a) * rr, -0.008 - (i % 3) * 0.009, Math.sin(a) * rr);
      m.rotation.set(i * 0.7, i * 1.1, i * 0.5);
      m.scale.set(1.0, 0.85, 1.15);
      tagBarPropMesh(m, { allowOutline: false });
      grp.add(m);
    }
  } else {
    const maxR = Math.max(0.020, profile.rAt(profile.liqTopY - 0.015) * 0.55);
    const cubeSize = Math.min(0.022, maxR * 0.86);
    const cubeGeo = new THREE.BoxGeometry(cubeSize, cubeSize, cubeSize);
    ownedGeos.push(cubeGeo);
    const offsets = [
      [-maxR * 0.36, -cubeSize * 0.42, maxR * 0.20, 0.26, 0.55, 0.18],
      [maxR * 0.34, -cubeSize * 0.55, -maxR * 0.24, -0.22, 1.15, 0.32],
      [0.0, -cubeSize * 1.25, 0.0, 0.41, 0.22, -0.28],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const [ox, oy, oz, rx, ry, rz] = offsets[i];
      const m = new THREE.Mesh(cubeGeo, iceMat);
      m.position.set(ox, oy, oz);
      m.rotation.set(rx, ry, rz);
      tagBarPropMesh(m, { allowOutline: false });
      grp.add(m);
    }
  }

  return grp;
}

/**
 * 真实跳跃赛璐璐多层火焰（专为蓝焰 B-52 & 烈焰龙舌兰一口闷打造，零动态光源！）
 */
function buildLivingFlameGroup(flameColorHex, profile, ownedGeos, ownedMats) {
  const grp = new THREE.Group();
  grp.name = 'CocktailLivingFlames';
  grp.position.y = profile.liqTopY + 0.003;

  const isBlue = flameColorHex === 0x38d9ff;
  const outerCol = new THREE.Color(flameColorHex);
  const midCol = isBlue ? new THREE.Color(0x9cf4ff) : new THREE.Color(0xffd24c);
  const coreCol = new THREE.Color(0xffffff);

  // 底部环状发光火环（紧贴酒面跳跃）
  const baseGlowGeo = new THREE.CircleGeometry(profile.rimR * 0.82, 18);
  baseGlowGeo.rotateX(-Math.PI * 0.5);
  const baseGlowMat = makeAdditiveGlowMat(outerCol, 0.65);
  ownedGeos.push(baseGlowGeo);
  ownedMats.push(baseGlowMat);
  const baseGlow = new THREE.Mesh(baseGlowGeo, baseGlowMat);
  tagBarPropMesh(baseGlow, { allowOutline: false });
  grp.add(baseGlow);

  // 三层错落火舌（外焰、中焰、炽白内芯 + 侧面舞动副火苗）
  const outerGeo = new THREE.ConeGeometry(profile.rimR * 0.72, 0.092, 10);
  outerGeo.translate(0, 0.046, 0);
  const outerMat = makeAdditiveGlowMat(outerCol, 0.82);
  ownedGeos.push(outerGeo);
  ownedMats.push(outerMat);
  const outerFlame = new THREE.Mesh(outerGeo, outerMat);
  tagBarPropMesh(outerFlame, { allowOutline: false });
  grp.add(outerFlame);

  const midGeo = new THREE.ConeGeometry(profile.rimR * 0.48, 0.068, 9);
  midGeo.translate(0, 0.034, 0);
  const midMat = makeAdditiveGlowMat(midCol, 0.88);
  ownedGeos.push(midGeo);
  ownedMats.push(midMat);
  const midFlame = new THREE.Mesh(midGeo, midMat);
  tagBarPropMesh(midFlame, { allowOutline: false });
  grp.add(midFlame);

  const coreGeo = new THREE.ConeGeometry(profile.rimR * 0.25, 0.040, 8);
  coreGeo.translate(0, 0.020, 0);
  const coreMat = makeAdditiveGlowMat(coreCol, 0.95);
  ownedGeos.push(coreGeo);
  ownedMats.push(coreMat);
  const coreFlame = new THREE.Mesh(coreGeo, coreMat);
  tagBarPropMesh(coreFlame, { allowOutline: false });
  grp.add(coreFlame);

  // 2 簇侧焰火苗（制造生动不对称火焰舞动）
  const sideFlames = [];
  const sideGeo = new THREE.ConeGeometry(profile.rimR * 0.34, 0.056, 8);
  sideGeo.translate(0, 0.028, 0);
  ownedGeos.push(sideGeo);
  for (let i = 0; i < 2; i++) {
    const sf = new THREE.Mesh(sideGeo, i === 0 ? outerMat : midMat);
    const a = i * Math.PI + 0.6;
    sf.position.set(Math.cos(a) * profile.rimR * 0.30, 0.002, Math.sin(a) * profile.rimR * 0.30);
    sf.rotation.z = i === 0 ? -0.22 : 0.24;
    tagBarPropMesh(sf, { allowOutline: false });
    grp.add(sf);
    sideFlames.push(sf);
  }

  // 6 颗上升火星微粒
  const emberGeo = new THREE.OctahedronGeometry(0.0038, 0);
  const emberMat = makeAdditiveGlowMat(midCol, 0.92);
  ownedGeos.push(emberGeo);
  ownedMats.push(emberMat);
  const embers = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(emberGeo, emberMat);
    tagBarPropMesh(m, { allowOutline: false });
    grp.add(m);
    embers.push({
      mesh: m,
      phase: i / 6,
      angle: (i / 6) * Math.PI * 2,
      rad: profile.rimR * (0.20 + (i % 3) * 0.18),
      speed: 1.05 + (i % 3) * 0.25,
    });
  }

  return {
    group: grp,
    update(t) {
      const f1 = Math.sin(t * 15.0) * 0.14 + Math.cos(t * 23.0) * 0.08;
      const f2 = Math.sin(t * 19.0 + 1.1) * 0.16;
      outerFlame.scale.set(1 + f2 * 0.35, 1 + f1, 1 - f2 * 0.35);
      outerFlame.rotation.z = Math.sin(t * 11.5) * 0.12;
      outerFlame.rotation.x = Math.cos(t * 13.0) * 0.10;

      midFlame.scale.set(1 - f1 * 0.25, 1 + f2, 1 + f1 * 0.25);
      midFlame.rotation.z = Math.cos(t * 14.0) * 0.10;
      coreFlame.scale.set(1, 0.92 + Math.sin(t * 21.0) * 0.18, 1);

      for (let i = 0; i < sideFlames.length; i++) {
        const sf = sideFlames[i];
        sf.scale.set(1, 0.85 + Math.sin(t * 17.5 + i * 2.4) * 0.28, 1);
      }
      for (let i = 0; i < embers.length; i++) {
        const e = embers[i];
        const u = (e.phase + t * e.speed) % 1;
        e.mesh.position.set(
          Math.cos(e.angle + t * 2.4) * e.rad * (1 + u * 0.45),
          0.025 + u * 0.115,
          Math.sin(e.angle + t * 2.4) * e.rad * (1 + u * 0.45)
        );
        const s = (1 - u) * 1.15;
        e.mesh.scale.setScalar(Math.max(0.05, s));
      }
    },
  };
}

function buildGarnishGroup(garnish, profile, ownedGeos, ownedMats) {
  const grp = new THREE.Group();
  grp.name = `BarGarnish_${garnish}`;
  const rimY = profile.rimY;
  const rimR = profile.rimR;

  const addPart = (geo, mat, { pos = [0, 0, 0], rot = [0, 0, 0], scale = null, allowOutline = true } = {}) => {
    ownedGeos.push(geo);
    ownedMats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]);
    tagBarPropMesh(m, { allowOutline });
    grp.add(m);
    return m;
  };

  let glowMesh = null;

  if (!garnish || garnish === 'none') {
    return { group: grp, glowMesh };
  }

  if (garnish === 'lime' || garnish === 'salt_rim') {
    if (garnish === 'salt_rim') {
      const saltGeo = new THREE.TorusGeometry(rimR + 0.0005, 0.0040, 8, 26);
      saltGeo.rotateX(Math.PI * 0.5);
      addPart(saltGeo, makeToonMat(0xf8f3e8), { pos: [0, rimY, 0], allowOutline: false });
    }
    const rindGeo = new THREE.CylinderGeometry(0.021, 0.021, 0.005, 16, 1, false, 0, Math.PI * 1.35);
    rindGeo.rotateZ(Math.PI * 0.5);
    addPart(rindGeo, makeToonMat(0x2da854), {
      pos: [rimR * 0.94, rimY + 0.004, 0],
      rot: [0.15, 0.25, -0.35],
    });
    const fleshGeo = new THREE.CylinderGeometry(0.0168, 0.0168, 0.0056, 14, 1, false, 0, Math.PI * 1.35);
    fleshGeo.rotateZ(Math.PI * 0.5);
    addPart(fleshGeo, makeToonMat(0xcdf57c), {
      pos: [rimR * 0.94, rimY + 0.004, 0],
      rot: [0.15, 0.25, -0.35],
      allowOutline: false,
    });
  } else if (garnish === 'mint') {
    const strawH = profile.height * 0.92;
    const strawGeo = new THREE.CylinderGeometry(0.0032, 0.0032, strawH, 8);
    addPart(strawGeo, makeToonMat(0xe2be6f), {
      pos: [-rimR * 0.22, profile.liqBottomY + strawH * 0.52, -rimR * 0.14],
      rot: [0.06, 0, 0.14],
    });
    const leafGeo = new THREE.SphereGeometry(0.014, 8, 6);
    const leafMat = makeToonMat(0x28b865);
    ownedGeos.push(leafGeo);
    ownedMats.push(leafMat);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const m = new THREE.Mesh(leafGeo, leafMat);
      m.position.set(rimR * 0.30 + Math.cos(a) * 0.015, rimY + 0.008 + (i % 2) * 0.009, Math.sin(a) * 0.015);
      m.scale.set(1.2, 0.28, 0.65);
      m.rotation.set(0.35, a, 0.42);
      tagBarPropMesh(m, { allowOutline: true });
      grp.add(m);
    }
  } else if (garnish === 'cherry') {
    const pickLen = rimR * 2.35;
    const pickGeo = new THREE.CylinderGeometry(0.0018, 0.0018, pickLen, 8);
    pickGeo.rotateZ(Math.PI * 0.5);
    addPart(pickGeo, makeToonMat(0xe8c468), { pos: [0.006, rimY + 0.007, 0], rot: [0, 0.3, -0.14] });
    const cherryGeo = new THREE.SphereGeometry(0.0125, 12, 10);
    addPart(cherryGeo, makeToonMat(0xc91e3a, { emissive: 0x3b050f, emissiveIntensity: 0.2 }), {
      pos: [-0.004, rimY + 0.004, 0.002],
    });
  } else if (garnish === 'umbrella') {
    const umbrellaPivot = new THREE.Group();
    umbrellaPivot.position.set(rimR * 0.34, rimY - 0.018, -rimR * 0.10);
    umbrellaPivot.rotation.set(0.18, 0.4, -0.44);
    grp.add(umbrellaPivot);

    const stickGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 0.115, 8);
    const stickMat = makeToonMat(0xe5c487);
    ownedGeos.push(stickGeo);
    ownedMats.push(stickMat);
    const stick = new THREE.Mesh(stickGeo, stickMat);
    stick.position.y = 0.048;
    tagBarPropMesh(stick, { allowOutline: true });
    umbrellaPivot.add(stick);

    const canopyGeo = new THREE.ConeGeometry(0.042, 0.022, 10);
    const canopyMat = makeToonMat(0xff785a);
    ownedGeos.push(canopyGeo);
    ownedMats.push(canopyMat);
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.y = 0.102;
    tagBarPropMesh(canopy, { allowOutline: true });
    umbrellaPivot.add(canopy);

    const capGeo = new THREE.ConeGeometry(0.014, 0.010, 10);
    const capMat = makeToonMat(0xffe16e);
    ownedGeos.push(capGeo);
    ownedMats.push(capMat);
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.y = 0.112;
    tagBarPropMesh(cap, { allowOutline: false });
    umbrellaPivot.add(cap);
  } else if (garnish === 'pineapple') {
    const wedgeGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.009, 3);
    wedgeGeo.rotateZ(Math.PI * 0.5);
    addPart(wedgeGeo, makeToonMat(0xffd245), {
      pos: [rimR * 0.88, rimY + 0.012, 0],
      rot: [0.1, 0.3, -0.35],
    });
    const strawH = profile.height * 0.96;
    const strawGeo = new THREE.CylinderGeometry(0.0036, 0.0036, strawH, 8);
    addPart(strawGeo, makeToonMat(0xdcb46c), {
      pos: [-rimR * 0.24, profile.liqBottomY + strawH * 0.52, 0],
      rot: [0.04, 0, 0.18],
    });
  } else if (garnish === 'glow_stir') {
    const rodLen = profile.height * 0.94;
    const rodGeo = new THREE.CylinderGeometry(0.0024, 0.0024, rodLen, 8);
    const rodMat = new THREE.MeshBasicMaterial({ color: 0xffe46b });
    addPart(rodGeo, rodMat, {
      pos: [rimR * 0.22, profile.liqBottomY + rodLen * 0.54, 0],
      rot: [0.05, 0, -0.19],
      allowOutline: false,
    });
    const starGeo = new THREE.OctahedronGeometry(0.012, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffd24c });
    glowMesh = addPart(starGeo, starMat, {
      pos: [rimR * 0.22 + Math.sin(0.19) * rodLen * 0.52, profile.liqBottomY + rodLen * 1.04, 0],
      rot: [0.4, 0.6, 0.2],
      allowOutline: false,
    });
  }

  return { group: grp, glowMesh };
}

/**
 * 构建完整 3D 快饮/火焰一口闷/流金香槟杯实例
 */
export function createCocktail3D(drinkOrSpec, opts = {}) {
  const spec = resolveCocktailSpec(drinkOrSpec);
  const sipsRatioInit = Number.isFinite(Number(opts.sipsRatio))
    ? THREE.MathUtils.clamp(Number(opts.sipsRatio), 0, 1)
    : 1;
  const scale = Number.isFinite(Number(opts.scale)) && Number(opts.scale) > 0 ? Number(opts.scale) : 1;
  const includeCoaster = Boolean(opts.includeCoaster);

  const root = new THREE.Group();
  root.name = `Cocktail3D_${spec.id}`;
  root.userData.obstacle = false; // collision-allow-passthrough: bar cocktail 3d prop

  const content = new THREE.Group();
  root.add(content);
  if (scale !== 1) content.scale.setScalar(scale);

  const ownedGeos = [];
  const ownedMats = [];

  let baseLiftY = 0;
  if (includeCoaster) {
    const coaster = buildCoaster(ownedGeos, ownedMats);
    content.add(coaster);
    baseLiftY = 0.011;
  }

  const glassHolder = new THREE.Group();
  glassHolder.position.y = baseLiftY;
  content.add(glassHolder);

  const profile = GLASS_PROFILES[spec.glassType] || GLASS_PROFILES.highball;

  // 1) 多层酒体几何
  const liquidGroup = new THREE.Group();
  liquidGroup.name = 'CocktailLiquidLayers';
  liquidGroup.position.y = profile.liqBottomY;
  glassHolder.add(liquidGroup);

  const rawLayers = Array.isArray(spec.layers) && spec.layers.length > 0
    ? spec.layers
    : [{ color: '#8be8b0', ratio: 1 }];
  const totalRatio = rawLayers.reduce((s, l) => s + Math.max(0.05, Number(l.ratio) || 0.5), 0);
  const fullLiqH = Math.max(0.02, profile.liqTopY - profile.liqBottomY);

  let accFrac = 0;
  for (let i = 0; i < rawLayers.length; i++) {
    const l = rawLayers[i];
    const frac = Math.max(0.05, Number(l.ratio) || 0.5) / totalRatio;
    const y0 = accFrac * fullLiqH;
    const y1 = (accFrac + frac) * fullLiqH;
    const segH = Math.max(0.004, y1 - y0);
    const rBot = Math.max(0.006, profile.rAt(profile.liqBottomY + y0) * 0.96);
    const rTop = Math.max(0.006, profile.rAt(profile.liqBottomY + y1) * 0.96);
    const geo = new THREE.CylinderGeometry(rTop, rBot, segH, 18);
    const matOpts = {};
    if (l.emissive) {
      matOpts.emissive = new THREE.Color(l.emissive);
      matOpts.emissiveIntensity = 0.62;
    }
    const mat = makeToonMat(new THREE.Color(l.color || '#8be8b0'), matOpts);
    ownedGeos.push(geo);
    ownedMats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = y0 + segH * 0.5;
    tagBarPropMesh(mesh, { allowOutline: false });
    liquidGroup.add(mesh);
    accFrac += frac;
  }

  // 顶面高光弯月面
  const topLayer = rawLayers[rawLayers.length - 1];
  const meniscusR = Math.max(0.008, profile.rAt(profile.liqTopY) * 0.94);
  const meniscusGeo = new THREE.CircleGeometry(meniscusR, 18);
  meniscusGeo.rotateX(-Math.PI * 0.5);
  const meniscusMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(topLayer.color || '#ffffff').lerp(new THREE.Color(0xffffff), 0.35),
    transparent: true,
    opacity: 0.78,
  });
  ownedGeos.push(meniscusGeo);
  ownedMats.push(meniscusMat);
  const meniscusMesh = new THREE.Mesh(meniscusGeo, meniscusMat);
  meniscusMesh.position.y = fullLiqH + 0.0008;
  tagBarPropMesh(meniscusMesh, { allowOutline: false });
  liquidGroup.add(meniscusMesh);

  // 2) 冰块层
  const iceGroup = buildIceGroup(spec.iceType, profile, ownedGeos, ownedMats);
  glassHolder.add(iceGroup);

  // 3) 动态上升气泡
  const bubbles = [];
  if (profile.isSparklingCapable) {
    const bubCount = spec.isChampagne ? 10 : 6;
    const bubGeo = new THREE.SphereGeometry(0.0023, 6, 5);
    const bubMat = new THREE.MeshBasicMaterial({
      color: spec.isChampagne ? 0xfff3b0 : 0xffffff,
      transparent: true,
      opacity: 0.80,
    });
    ownedGeos.push(bubGeo);
    ownedMats.push(bubMat);
    for (let i = 0; i < bubCount; i++) {
      const m = new THREE.Mesh(bubGeo, bubMat);
      tagBarPropMesh(m, { allowOutline: false });
      glassHolder.add(m);
      bubbles.push({
        mesh: m,
        angle: (i / bubCount) * Math.PI * 2 + 0.4,
        radFrac: 0.22 + (i % 3) * 0.22,
        phase: i / bubCount,
        speed: (spec.isChampagne ? 0.52 : 0.36) + (i % 3) * 0.12,
      });
    }
  }

  // 4) 玻璃杯外壳
  const shellGroup = buildVesselShell(spec.glassType, Boolean(spec.isChampagne), ownedGeos, ownedMats);
  glassHolder.add(shellGroup);

  // 5) 火焰酒实时跳跃火苗（蓝焰 B-52 / 烈焰龙舌兰！）
  const flameCtrl = spec.isFlaming
    ? buildLivingFlameGroup(spec.flameColor || 0x38d9ff, profile, ownedGeos, ownedMats)
    : null;
  if (flameCtrl) {
    glassHolder.add(flameCtrl.group);
  }

  // 6) 杯沿装饰
  const { group: garnishGroup, glowMesh } = buildGarnishGroup(spec.garnish, profile, ownedGeos, ownedMats);
  glassHolder.add(garnishGroup);

  let fillRatio = sipsRatioInit;
  let iceEnabled = spec.iceType !== 'none';
  let garnishEnabled = true;

  function applyFillRatio(r) {
    fillRatio = THREE.MathUtils.clamp(Number.isFinite(Number(r)) ? Number(r) : 1, 0, 1);
    const hasLiq = fillRatio > 0.015;
    liquidGroup.visible = hasLiq;
    if (hasLiq) liquidGroup.scale.set(1, fillRatio, 1);
    const surfaceY = profile.liqBottomY + fullLiqH * Math.max(0.12, fillRatio);
    iceGroup.position.y = surfaceY;
    iceGroup.visible = iceEnabled && hasLiq;
    if (flameCtrl) {
      flameCtrl.group.visible = hasLiq;
      flameCtrl.group.position.y = surfaceY + 0.003;
    }
    for (let i = 0; i < bubbles.length; i++) {
      bubbles[i].mesh.visible = hasLiq;
    }
  }

  applyFillRatio(sipsRatioInit);

  function update(dt = 0.016, t = 0) {
    const time = Number.isFinite(t) ? t : 0;
    const hasLiq = fillRatio > 0.015;
    const curLiqH = fullLiqH * fillRatio;

    if (iceGroup.visible && hasLiq) {
      const surfaceY = profile.liqBottomY + curLiqH;
      iceGroup.position.y = surfaceY + Math.sin(time * 2.4) * 0.0018;
      iceGroup.rotation.y = Math.sin(time * 0.7) * 0.12;
    }

    if (flameCtrl && flameCtrl.group.visible) {
      flameCtrl.update(time);
    }

    if (bubbles.length > 0 && hasLiq) {
      for (let i = 0; i < bubbles.length; i++) {
        const b = bubbles[i];
        const u = (b.phase + time * b.speed) % 1;
        const y = profile.liqBottomY + u * Math.max(0.01, curLiqH - 0.004);
        const rad = profile.rAt(y) * b.radFrac;
        b.mesh.position.set(
          Math.cos(b.angle + time * 0.8) * rad,
          y,
          Math.sin(b.angle + time * 0.8) * rad
        );
      }
    }

    if (glowMesh && garnishEnabled) {
      glowMesh.rotation.y = time * 1.6;
      glowMesh.scale.setScalar(1 + Math.sin(time * 4.2) * 0.12);
    }
  }

  function dispose() {
    for (let i = 0; i < ownedGeos.length; i++) ownedGeos[i]?.dispose?.();
    for (let i = 0; i < ownedMats.length; i++) ownedMats[i]?.dispose?.();
    ownedGeos.length = 0;
    ownedMats.length = 0;
  }

  return {
    group: root,
    spec,
    setFillRatio: applyFillRatio,
    setIceVisible(v) {
      iceEnabled = Boolean(v) && spec.iceType !== 'none';
      iceGroup.visible = iceEnabled && fillRatio > 0.015;
    },
    setGarnishVisible(v) {
      garnishEnabled = Boolean(v);
      garnishGroup.visible = garnishEnabled;
    },
    update,
    dispose,
  };
}

// ---------------------------------------------------------------------------
// 100× 雕塑级 3D 神龙套展示中心景（createShenlongShowcase3D）
// 同时用于：Garage LiveStudioViewport 3D 展示台 & ChampagneParade3D 全岛巡游车队！
// ---------------------------------------------------------------------------

function createAceGoldBottleGeometry() {
  // 真实黑桃 A 香槟瓶 LatheGeometry 轮廓（高 0.34m，肩线饱满优雅）
  const pts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.048, 0.012),
    new THREE.Vector2(0.048, 0.165),
    new THREE.Vector2(0.044, 0.202),
    new THREE.Vector2(0.025, 0.252),
    new THREE.Vector2(0.017, 0.295),
    new THREE.Vector2(0.017, 0.324),
    new THREE.Vector2(0.021, 0.332),
    new THREE.Vector2(0.019, 0.342),
    new THREE.Vector2(0.001, 0.342),
  ];
  return new THREE.LatheGeometry(pts, 16);
}

function buildSparklerFountain(parent, pos, rot, colorHex, ownedGeos, ownedMats, sparkTrackers) {
  const pivot = new THREE.Group();
  pivot.position.set(pos[0], pos[1], pos[2]);
  if (rot) pivot.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(pivot);

  const wandGeo = new THREE.CylinderGeometry(0.012, 0.014, 0.20, 10);
  const wandMat = makeToonMat(0xecc25c);
  ownedGeos.push(wandGeo);
  ownedMats.push(wandMat);
  const wand = new THREE.Mesh(wandGeo, wandMat);
  wand.position.y = 0.10;
  tagBarPropMesh(wand, { allowOutline: true });
  pivot.add(wand);

  const flareGeo = new THREE.ConeGeometry(0.085, 0.32, 8);
  flareGeo.translate(0, 0.16, 0);
  const flareMat = makeAdditiveGlowMat(colorHex, 0.78);
  ownedGeos.push(flareGeo);
  ownedMats.push(flareMat);
  const flare = new THREE.Mesh(flareGeo, flareMat);
  flare.position.y = 0.20;
  tagBarPropMesh(flare, { allowOutline: false });
  pivot.add(flare);

  const coreGeo = new THREE.OctahedronGeometry(0.036, 0);
  const coreMat = makeAdditiveGlowMat(0xffffff, 0.92);
  ownedGeos.push(coreGeo);
  ownedMats.push(coreMat);
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = 0.21;
  tagBarPropMesh(core, { allowOutline: false });
  pivot.add(core);

  // 10 颗向上喷涌的冷烟花金星
  const moteGeo = new THREE.OctahedronGeometry(0.015, 0);
  const moteMat = makeAdditiveGlowMat(0xffe67a, 0.90);
  ownedGeos.push(moteGeo);
  ownedMats.push(moteMat);
  const motes = [];
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(moteGeo, moteMat);
    tagBarPropMesh(m, { allowOutline: false });
    pivot.add(m);
    motes.push({
      mesh: m,
      phase: i / 10,
      angle: (i / 10) * Math.PI * 2 * 1.7,
      spread: 0.05 + (i % 4) * 0.035,
      speed: 1.2 + (i % 3) * 0.32,
    });
  }

  sparkTrackers.push({ pivot, flare, core, motes });
}

/**
 * 雕塑级赛璐璐盘龙金身（至尊神龙套 36 瓶专属压轴地标雕塑！100% TubeGeometry + MeshToonMaterial crisp3）
 */
function buildSculptedGoldenDragonCrown(parent, ownedGeos, ownedMats, animRefs) {
  const dragonGroup = new THREE.Group();
  dragonGroup.name = 'SculptedGoldenCelestialDragon';
  parent.add(dragonGroup);

  const goldMat = makeToonMat(0xf5bf38, { emissive: 0x5c3c05, emissiveIntensity: 0.35 });
  const brightGoldMat = makeToonMat(0xffe27a, { emissive: 0x7a570c, emissiveIntensity: 0.45 });
  const bellyMat = makeToonMat(0xfff4c4);
  const hornMat = makeToonMat(0xd98e1e);
  const cyanEyeMat = makeAdditiveGlowMat(0x38f2ff, 0.96);
  const pearlMat = makeAdditiveGlowMat(0x52f7ff, 0.92);
  ownedMats.push(goldMat, brightGoldMat, bellyMat, hornMat, cyanEyeMat, pearlMat);

  // 1) 盘旋腾跃的 S 形神龙主躯干曲线（从右后底座盘绕升起至王座之巅，昂首面向前方 +Z 吐珠！）
  const spinePts = [
    new THREE.Vector3(0.76, 0.24, -0.58),
    new THREE.Vector3(0.92, 0.62, -0.18),
    new THREE.Vector3(0.74, 1.08, -0.56),
    new THREE.Vector3(0.18, 1.48, -0.78),
    new THREE.Vector3(-0.46, 1.56, -0.54),
    new THREE.Vector3(-0.82, 1.14, -0.10),
    new THREE.Vector3(-0.56, 0.88, 0.38),
    new THREE.Vector3(-0.14, 1.26, 0.34),
    new THREE.Vector3(0.0, 1.54, 0.14),
  ];
  const curve = new THREE.CatmullRomCurve3(spinePts, false, 'centripetal', 0.5);
  const bodyGeo = new THREE.TubeGeometry(curve, 52, 0.088, 10, false);
  ownedGeos.push(bodyGeo);
  const bodyMesh = new THREE.Mesh(bodyGeo, goldMat);
  tagBarPropMesh(bodyMesh, { allowOutline: true });
  dragonGroup.add(bodyMesh);

  // 2) 沿龙背排列 22 枚立体鎏金背脊鳍与鳞甲腰环（赋予 100× 东方雕塑力量感！）
  const finGeo = new THREE.ConeGeometry(0.042, 0.135, 4);
  const ringGeo = new THREE.TorusGeometry(0.094, 0.014, 6, 12);
  ownedGeos.push(finGeo, ringGeo);
  const up = new THREE.Vector3(0, 1, 0);
  const tmpPt = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();

  for (let i = 2; i <= 23; i++) {
    const u = i / 25;
    curve.getPoint(u, tmpPt);
    curve.getTangent(u, tmpTan).normalize();

    const fin = new THREE.Mesh(finGeo, i % 2 === 0 ? brightGoldMat : hornMat);
    fin.position.copy(tmpPt);
    fin.position.y += 0.085;
    tmpQuat.setFromUnitVectors(up, tmpTan);
    fin.quaternion.copy(tmpQuat);
    fin.rotateX(-0.65);
    const tap = 0.72 + Math.sin(u * Math.PI) * 0.48;
    fin.scale.set(0.65 * tap, tap, 1.25 * tap);
    tagBarPropMesh(fin, { allowOutline: true });
    dragonGroup.add(fin);

    if (i % 2 === 0) {
      const collar = new THREE.Mesh(ringGeo, bellyMat);
      collar.position.copy(tmpPt);
      collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tmpTan);
      collar.scale.setScalar(0.88 + Math.sin(u * Math.PI) * 0.25);
      tagBarPropMesh(collar, { allowOutline: false });
      dragonGroup.add(collar);
    }
  }

  // 3) 龙尾绽放金羽尾鳍
  const tailPt = spinePts[0];
  const tailGeo = new THREE.ConeGeometry(0.11, 0.26, 5);
  ownedGeos.push(tailGeo);
  const tailMesh = new THREE.Mesh(tailGeo, brightGoldMat);
  tailMesh.position.set(tailPt.x - 0.05, tailPt.y - 0.04, tailPt.z - 0.06);
  tailMesh.rotation.set(0.7, 0.4, -0.6);
  tagBarPropMesh(tailMesh, { allowOutline: true });
  dragonGroup.add(tailMesh);

  // 4) 威严昂首龙头雕塑（上颚、下颚、双金角、双流光青龙目、飘逸龙须）
  const headPivot = new THREE.Group();
  headPivot.position.set(0.0, 1.56, 0.16);
  headPivot.rotation.set(0.18, 0.0, 0.0);
  dragonGroup.add(headPivot);

  const addHeadPart = (geo, mat, pos, rot = [0, 0, 0], scale = null, allowOutline = true) => {
    ownedGeos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]);
    tagBarPropMesh(m, { allowOutline });
    headPivot.add(m);
    return m;
  };

  // 颅顶 + 棱角吻部 + 威严下颚
  addHeadPart(new THREE.BoxGeometry(0.19, 0.14, 0.22), goldMat, [0, 0.02, 0.04]);
  addHeadPart(new THREE.BoxGeometry(0.14, 0.09, 0.22), brightGoldMat, [0, 0.01, 0.20], [0.06, 0, 0]);
  addHeadPart(new THREE.BoxGeometry(0.11, 0.05, 0.17), bellyMat, [0, -0.065, 0.16], [0.22, 0, 0]);
  // 眉骨与鼻冠
  addHeadPart(new THREE.BoxGeometry(0.21, 0.042, 0.09), brightGoldMat, [0, 0.095, 0.09], [-0.15, 0, 0]);
  // 发光青蓝龙目
  addHeadPart(new THREE.SphereGeometry(0.026, 8, 8), cyanEyeMat, [-0.088, 0.048, 0.11], [0, 0, 0], [0.8, 0.7, 1.3], false);
  addHeadPart(new THREE.SphereGeometry(0.026, 8, 8), cyanEyeMat, [0.088, 0.048, 0.11], [0, 0, 0], [0.8, 0.7, 1.3], false);
  // 霸气后掠双金角 + 分叉角尖
  for (const sx of [-1, 1]) {
    addHeadPart(new THREE.ConeGeometry(0.028, 0.28, 6), hornMat, [sx * 0.078, 0.18, -0.05], [-0.58, 0, -sx * 0.26]);
    addHeadPart(new THREE.ConeGeometry(0.016, 0.13, 5), brightGoldMat, [sx * 0.125, 0.22, -0.09], [-0.25, 0, -sx * 0.55]);
    // 飘逸金色龙须
    const whCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.06, -0.01, 0.25),
      new THREE.Vector3(sx * 0.18, 0.03, 0.28),
      new THREE.Vector3(sx * 0.26, -0.04, 0.18),
    ]);
    addHeadPart(new THREE.TubeGeometry(whCurve, 12, 0.0085, 6, false), brightGoldMat, [0, 0, 0], [0, 0, 0], null, false);
  }

  // 5) 龙口前方悬浮的「百里柳江霓虹龙珠」+ 双轨交错金环！
  const pearlPivot = new THREE.Group();
  pearlPivot.position.set(0, 1.46, 0.54);
  dragonGroup.add(pearlPivot);

  const pearlCoreGeo = new THREE.OctahedronGeometry(0.095, 2);
  ownedGeos.push(pearlCoreGeo);
  const pearlCore = new THREE.Mesh(pearlCoreGeo, pearlMat);
  tagBarPropMesh(pearlCore, { allowOutline: false });
  pearlPivot.add(pearlCore);

  const halo1Geo = new THREE.TorusGeometry(0.145, 0.009, 8, 28);
  const halo2Geo = new THREE.TorusGeometry(0.180, 0.006, 8, 28);
  ownedGeos.push(halo1Geo, halo2Geo);
  const halo1 = new THREE.Mesh(halo1Geo, brightGoldMat);
  halo1.rotation.x = 0.65;
  tagBarPropMesh(halo1, { allowOutline: false });
  pearlPivot.add(halo1);

  const halo2 = new THREE.Mesh(halo2Geo, cyanEyeMat);
  halo2.rotation.y = 0.8;
  halo2.rotation.x = -0.5;
  tagBarPropMesh(halo2, { allowOutline: false });
  pearlPivot.add(halo2);

  // 6) 王座后方宏伟金色光轮背环（让神龙套从 60m 外都能一眼封神！）
  const backHaloGeo = new THREE.TorusGeometry(1.12, 0.026, 8, 40, Math.PI * 1.18);
  ownedGeos.push(backHaloGeo);
  const backHalo = new THREE.Mesh(backHaloGeo, makeAdditiveGlowMat(0xffd24c, 0.85));
  backHalo.position.set(0, 0.72, -0.78);
  backHalo.rotation.z = -Math.PI * 0.09;
  tagBarPropMesh(backHalo, { allowOutline: false });
  dragonGroup.add(backHalo);

  animRefs.dragonHead = headPivot;
  animRefs.pearlPivot = pearlPivot;
  animRefs.pearlHalo1 = halo1;
  animRefs.pearlHalo2 = halo2;
}

/**
 * 构建 3 档神龙套雕塑级 3D 展示中心景
 * @param {'gold_champagne_6'|'bali_tower_18'|'liujiang_dragon_36'} pkgId
 * @param {{ scale?: number }} [opts]
 */
export function createShenlongShowcase3D(pkgId = 'liujiang_dragon_36', opts = {}) {
  const pkg = getShenlongPackageById(pkgId) || getShenlongPackageById('liujiang_dragon_36');
  const scale = Number.isFinite(Number(opts.scale)) && Number(opts.scale) > 0 ? Number(opts.scale) : 1;

  const root = new THREE.Group();
  root.name = `ShenlongShowcase3D_${pkg.id}`;
  root.userData.obstacle = false; // collision-allow-passthrough: shenlong showcase centerpiece

  const content = new THREE.Group();
  root.add(content);
  if (scale !== 1) content.scale.setScalar(scale);

  const ownedGeos = [];
  const ownedMats = [];
  const sparkTrackers = [];
  const animRefs = {
    glowRings: [],
    dragonHead: null,
    pearlPivot: null,
    pearlHalo1: null,
    pearlHalo2: null,
  };

  // 共享材质 & 黑桃金箔香槟瓶几何
  const marbleMat = makeToonMat(0xf5f1e8);
  const darkBaseMat = makeToonMat(0x181d26);
  const goldMat = makeToonMat(0xf2be3d, { emissive: 0x523706, emissiveIntensity: 0.30 });
  const bottleGoldMat = makeToonMat(0xf7cd52, { emissive: 0x634507, emissiveIntensity: 0.36 });
  const labelInkMat = makeToonMat(0x14181f);
  const iceMat = makeToonMat(0xdbf6ff, { transparent: true, opacity: 0.72, emissive: 0x3b88a6, emissiveIntensity: 0.16 });
  const fluteGlassMat = makeGlassMat(0xfff6d4, 0.36);
  const champagneMat = makeToonMat(0xffe16e, { emissive: 0x6e4e08, emissiveIntensity: 0.45 });

  ownedMats.push(marbleMat, darkBaseMat, goldMat, bottleGoldMat, labelInkMat, iceMat, fluteGlassMat, champagneMat);

  const bottleGeo = createAceGoldBottleGeometry();
  const plaqueGeo = new THREE.BoxGeometry(0.044, 0.056, 0.012);
  const iceShardGeo = new THREE.OctahedronGeometry(0.052, 0);
  const miniFluteStemGeo = new THREE.CylinderGeometry(0.005, 0.008, 0.065, 8);
  const miniFluteCupGeo = new THREE.CylinderGeometry(0.032, 0.012, 0.088, 12);
  const miniFluteLiqGeo = new THREE.CylinderGeometry(0.028, 0.011, 0.068, 12);
  ownedGeos.push(bottleGeo, plaqueGeo, iceShardGeo, miniFluteStemGeo, miniFluteCupGeo, miniFluteLiqGeo);

  const addBottle = (x, y, z, tiltX, yawY, bottleScale = 1.0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yawY;
    g.rotation.x = tiltX;
    if (bottleScale !== 1) g.scale.setScalar(bottleScale);

    const b = new THREE.Mesh(bottleGeo, bottleGoldMat);
    tagBarPropMesh(b, { allowOutline: true });
    g.add(b);

    const p = new THREE.Mesh(plaqueGeo, labelInkMat);
    p.position.set(0, 0.115, 0.045);
    tagBarPropMesh(p, { allowOutline: false });
    g.add(p);

    content.add(g);
    return g;
  };

  const addMiniCoupe = (x, y, z) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const stem = new THREE.Mesh(miniFluteStemGeo, goldMat);
    stem.position.y = 0.033;
    tagBarPropMesh(stem, { allowOutline: false });
    g.add(stem);
    const liq = new THREE.Mesh(miniFluteLiqGeo, champagneMat);
    liq.position.y = 0.105;
    tagBarPropMesh(liq, { allowOutline: false });
    g.add(liq);
    const cup = new THREE.Mesh(miniFluteCupGeo, fluteGlassMat);
    cup.position.y = 0.108;
    tagBarPropMesh(cup, { allowOutline: false });
    g.add(cup);
    content.add(g);
  };

  const addGlowRing = (radius, tube, y, colorHex) => {
    const geo = new THREE.TorusGeometry(radius, tube, 8, 36);
    geo.rotateX(Math.PI * 0.5);
    const mat = makeAdditiveGlowMat(colorHex, 0.88);
    ownedGeos.push(geo);
    ownedMats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    tagBarPropMesh(m, { allowOutline: false });
    content.add(m);
    animRefs.glowRings.push(m);
    return m;
  };

  const addSolid = (geo, mat, pos = [0, 0, 0], allowOutline = true) => {
    ownedGeos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    tagBarPropMesh(m, { allowOutline });
    content.add(m);
    return m;
  };

  if (pkg.tier === 1) {
    // Tier 1：流金香槟 6 瓶皇冠冰盘
    addSolid(new THREE.CylinderGeometry(0.56, 0.60, 0.08, 8), darkBaseMat, [0, 0.04, 0]);
    addSolid(new THREE.CylinderGeometry(0.52, 0.54, 0.045, 8), goldMat, [0, 0.102, 0]);
    addSolid(new THREE.CylinderGeometry(0.38, 0.34, 0.14, 16), marbleMat, [0, 0.18, 0]);
    addGlowRing(0.57, 0.015, 0.095, 0xffd24c);
    addGlowRing(0.39, 0.012, 0.25, 0x38f2e6);

    // 碎冰王冠床
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const rr = 0.14 + (i % 3) * 0.09;
      const shard = new THREE.Mesh(iceShardGeo, iceMat);
      shard.position.set(Math.cos(a) * rr, 0.24 + (i % 2) * 0.025, Math.sin(a) * rr);
      shard.rotation.set(i * 0.6, i * 0.9, i * 0.4);
      tagBarPropMesh(shard, { allowOutline: false });
      content.add(shard);
    }

    // 6 瓶黑桃金箔香槟呈皇冠放射
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addBottle(Math.sin(a) * 0.26, 0.22, Math.cos(a) * 0.26, 0.22, a, 1.05);
      const aFlute = a + Math.PI / 6;
      addMiniCoupe(Math.sin(aFlute) * 0.43, 0.125, Math.cos(aFlute) * 0.43);
    }

    // 3 支金色冷焰火仙女棒
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.3;
      buildSparklerFountain(content, [Math.sin(a) * 0.14, 0.26, Math.cos(a) * 0.14], [0.16 * Math.cos(a), 0, -0.16 * Math.sin(a)], 0xffcf54, ownedGeos, ownedMats, sparkTrackers);
    }
  } else if (pkg.tier === 2) {
    // Tier 2：巴厘星海香槟塔 · 18 瓶（三层水晶香槟金字塔 + 18 瓶环阵 + 双焰火柱）
    addSolid(new THREE.CylinderGeometry(0.88, 0.94, 0.10, 8), darkBaseMat, [0, 0.05, 0]);
    addSolid(new THREE.CylinderGeometry(0.84, 0.87, 0.06, 8), marbleMat, [0, 0.13, 0]);
    addSolid(new THREE.CylinderGeometry(0.46, 0.50, 0.08, 8), goldMat, [0, 0.20, 0]);
    addGlowRing(0.90, 0.018, 0.105, 0x38f2e6);
    addGlowRing(0.50, 0.016, 0.245, 0xffd24c);

    // 3 层发光水晶香槟金字塔（底层 9 杯 + 中层 5 杯 + 顶冠 1 杯 = 15 杯立体金塔）
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addMiniCoupe(Math.cos(a) * 0.22, 0.24, Math.sin(a) * 0.22);
    }
    addMiniCoupe(0, 0.24, 0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      addMiniCoupe(Math.cos(a) * 0.115, 0.39, Math.sin(a) * 0.115);
    }
    addMiniCoupe(0, 0.54, 0);

    // 18 瓶金箔黑桃香槟（外环 12 瓶 + 内环 6 瓶）
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      addBottle(Math.sin(a) * 0.69, 0.16, Math.cos(a) * 0.69, 0.16, a, 1.0);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      addBottle(Math.sin(a) * 0.42, 0.24, Math.cos(a) * 0.42, 0.10, a, 1.05);
    }

    // 左右双冷烟花柱
    buildSparklerFountain(content, [-0.56, 0.16, 0.36], [0, 0, 0.18], 0x38f2e6, ownedGeos, ownedMats, sparkTrackers);
    buildSparklerFountain(content, [0.56, 0.16, 0.36], [0, 0, -0.18], 0xffcf54, ownedGeos, ownedMats, sparkTrackers);
  } else {
    // Tier 3：百里柳江 · 至尊神龙套 · 36 瓶 + 雕塑级盘龙 LED 战车王座！
    addSolid(new THREE.CylinderGeometry(1.18, 1.26, 0.12, 8), darkBaseMat, [0, 0.06, 0]);
    addSolid(new THREE.CylinderGeometry(1.12, 1.16, 0.08, 8), marbleMat, [0, 0.16, 0]);
    addSolid(new THREE.CylinderGeometry(0.76, 0.82, 0.14, 8), darkBaseMat, [0, 0.27, 0]);
    addSolid(new THREE.CylinderGeometry(0.72, 0.74, 0.06, 8), goldMat, [0, 0.37, 0]);
    addSolid(new THREE.CylinderGeometry(0.36, 0.30, 0.24, 16), marbleMat, [0, 0.50, 0]);
    addGlowRing(1.22, 0.024, 0.125, 0xccf73a);
    addGlowRing(1.14, 0.018, 0.205, 0xffd24c);
    addGlowRing(0.78, 0.020, 0.385, 0x38f2e6);

    // 36 瓶发光黑桃金箔香槟双层皇冠阵（外圈 24 瓶 + 上层 12 瓶 = 精确 36 瓶！）
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      addBottle(Math.sin(a) * 0.96, 0.20, Math.cos(a) * 0.96, 0.18, a, 0.92);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
      addBottle(Math.sin(a) * 0.58, 0.40, Math.cos(a) * 0.58, 0.12, a, 1.0);
    }

    // 中央三层流金香槟冰盅
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addMiniCoupe(Math.cos(a) * 0.16, 0.62, Math.sin(a) * 0.16);
    }
    addMiniCoupe(0, 0.77, 0);

    // 雕塑级腾跃金龙 + 霓虹龙珠 + 金色背光轮！
    buildSculptedGoldenDragonCrown(content, ownedGeos, ownedMats, animRefs);

    // 四角 4 支冷烟花喷泉火柱
    const corners = [
      [-0.82, 0.20, 0.68, 0xffcf54],
      [0.82, 0.20, 0.68, 0xffcf54],
      [-0.82, 0.20, -0.68, 0x38f2e6],
      [0.82, 0.20, -0.68, 0x38f2e6],
    ];
    for (let i = 0; i < corners.length; i++) {
      const [cx, cy, cz, col] = corners[i];
      buildSparklerFountain(content, [cx, cy, cz], [0, 0, cx < 0 ? 0.16 : -0.16], col, ownedGeos, ownedMats, sparkTrackers);
    }
  }

  let sparklersActive = true;

  function setSparklersActive(v) {
    sparklersActive = Boolean(v);
    for (let i = 0; i < sparkTrackers.length; i++) {
      sparkTrackers[i].flare.visible = sparklersActive;
      sparkTrackers[i].core.visible = sparklersActive;
      for (let j = 0; j < sparkTrackers[i].motes.length; j++) {
        sparkTrackers[i].motes[j].mesh.visible = sparklersActive;
      }
    }
  }

  function update(dt = 0.016, t = 0) {
    const time = Number.isFinite(t) ? t : 0;

    // LED 环律动呼吸
    for (let i = 0; i < animRefs.glowRings.length; i++) {
      const r = animRefs.glowRings[i];
      const pulse = 1 + Math.sin(time * 4.5 + i * 1.4) * 0.025;
      r.scale.set(pulse, pulse, 1);
    }

    // 神龙昂首微动 + 悬浮龙珠旋转脉冲
    if (animRefs.dragonHead) {
      animRefs.dragonHead.rotation.x = 0.18 + Math.sin(time * 2.2) * 0.06;
      animRefs.dragonHead.rotation.y = Math.sin(time * 1.5) * 0.08;
    }
    if (animRefs.pearlPivot) {
      animRefs.pearlPivot.position.y = 1.46 + Math.sin(time * 3.0) * 0.045;
      animRefs.pearlHalo1.rotation.z = time * 1.8;
      animRefs.pearlHalo2.rotation.z = -time * 2.2;
    }

    // 冷烟花喷泉动态喷射
    if (sparklersActive) {
      for (let i = 0; i < sparkTrackers.length; i++) {
        const sp = sparkTrackers[i];
        const f = 0.85 + Math.sin(time * 18.0 + i * 1.9) * 0.22;
        sp.flare.scale.set(0.92 + Math.cos(time * 14 + i) * 0.12, f, 0.92 + Math.sin(time * 14 + i) * 0.12);
        sp.core.rotation.y = time * 4.0;
        for (let j = 0; j < sp.motes.length; j++) {
          const m = sp.motes[j];
          const u = (m.phase + time * m.speed) % 1;
          const arcY = 0.22 + u * 0.52 - u * u * 0.18;
          const rr = m.spread + u * 0.16;
          m.mesh.position.set(Math.cos(m.angle + time * 1.6) * rr, arcY, Math.sin(m.angle + time * 1.6) * rr);
          m.mesh.scale.setScalar(Math.max(0.08, (1 - u) * 1.2));
        }
      }
    }
  }

  function dispose() {
    for (let i = 0; i < ownedGeos.length; i++) ownedGeos[i]?.dispose?.();
    for (let i = 0; i < ownedMats.length; i++) ownedMats[i]?.dispose?.();
    ownedGeos.length = 0;
    ownedMats.length = 0;
  }

  return {
    group: root,
    package: pkg,
    setSparklersActive,
    update,
    dispose,
  };
}

/**
 * 赛璐璐流光 DJ 头戴监听耳机（挂载于 StreetAvatar 头部 head 骨骼）
 */
export function createDJHeadphones3D({ scale = 1 } = {}) {
  const group = new THREE.Group();
  group.name = 'ClubDJHeadphones3D';
  group.userData.obstacle = false; // collision-allow-passthrough: avatar dj headphones

  const holder = new THREE.Group();
  group.add(holder);
  if (scale !== 1) holder.scale.setScalar(scale);

  const ownedGeos = [];
  const ownedMats = [];

  const pearlMat = makeToonMat(0xf8f6f0);
  const cushionMat = makeToonMat(0x181d26);
  const goldMat = makeToonMat(0xf2c14e);
  const neonMat = makeAdditiveGlowMat(0x38f2e6, 0.95);
  ownedMats.push(pearlMat, cushionMat, goldMat, neonMat);

  const add = (geo, mat, { pos = [0, 0, 0], rot = [0, 0, 0], allowOutline = true } = {}) => {
    ownedGeos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    tagBarPropMesh(m, { allowOutline });
    holder.add(m);
    return m;
  };

  // 优雅贴合头顶的珍珠白头梁 + 金色装饰条
  add(new THREE.TorusGeometry(0.155, 0.015, 8, 24, Math.PI), pearlMat, { pos: [0, 0.02, 0] });
  add(new THREE.TorusGeometry(0.162, 0.006, 6, 24, Math.PI * 0.84), goldMat, {
    pos: [0, 0.02, 0],
    rot: [0, 0, Math.PI * 0.08],
    allowOutline: false,
  });

  // 左右两侧专业包耳耳罩 + 蒂芙尼青发光节奏光环
  const neonRings = [];
  for (const sx of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.056, 0.056, 0.026, 18), cushionMat, {
      pos: [sx * 0.146, 0.01, 0],
      rot: [0, 0, Math.PI * 0.5],
    });
    add(new THREE.CylinderGeometry(0.048, 0.054, 0.024, 18), pearlMat, {
      pos: [sx * 0.168, 0.01, 0],
      rot: [0, 0, Math.PI * 0.5],
    });
    add(new THREE.CylinderGeometry(0.022, 0.022, 0.010, 14), goldMat, {
      pos: [sx * 0.182, 0.01, 0],
      rot: [0, 0, Math.PI * 0.5],
      allowOutline: false,
    });
    const ring = add(new THREE.TorusGeometry(0.038, 0.0055, 8, 22), neonMat, {
      pos: [sx * 0.181, 0.01, 0],
      rot: [0, Math.PI * 0.5, 0],
      allowOutline: false,
    });
    neonRings.push(ring);
  }

  function update(dt = 0.016, t = 0) {
    const pulse = 1 + Math.sin((Number(t) || 0) * 8.0) * 0.08;
    for (let i = 0; i < neonRings.length; i++) {
      neonRings[i].scale.setScalar(pulse);
    }
  }

  function dispose() {
    for (let i = 0; i < ownedGeos.length; i++) ownedGeos[i]?.dispose?.();
    for (let i = 0; i < ownedMats.length; i++) ownedMats[i]?.dispose?.();
    ownedGeos.length = 0;
    ownedMats.length = 0;
  }

  return { group, update, dispose };
}

/**
 * 保留兼容导出：波士顿雪克壶与调酒围裙（避免历史模块引用报错）
 */
export function createShaker3D({ scale = 1 } = {}) {
  const group = new THREE.Group();
  group.name = 'BaliBostonShaker3D';
  group.userData.obstacle = false; // collision-allow-passthrough: bar shaker prop
  const holder = new THREE.Group();
  group.add(holder);
  if (scale !== 1) holder.scale.setScalar(scale);
  const ownedGeos = [];
  const ownedMats = [];
  const steelMat = makeToonMat(0xdce6ee);
  const brassMat = makeToonMat(0xe6be67);
  ownedMats.push(steelMat, brassMat);
  const g1 = new THREE.CylinderGeometry(0.044, 0.032, 0.142, 18);
  const g2 = new THREE.CylinderGeometry(0.025, 0.044, 0.076, 18);
  ownedGeos.push(g1, g2);
  const m1 = new THREE.Mesh(g1, steelMat);
  m1.position.y = 0.071;
  tagBarPropMesh(m1, { allowOutline: true });
  const m2 = new THREE.Mesh(g2, brassMat);
  m2.position.y = 0.180;
  tagBarPropMesh(m2, { allowOutline: true });
  holder.add(m1, m2);
  return {
    group,
    dispose() {
      ownedGeos.forEach((g) => g.dispose());
      ownedMats.forEach((m) => m.dispose());
    },
  };
}

export function createBartenderApron3D({ scale = 1 } = {}) {
  const group = new THREE.Group();
  group.name = 'BaliBartenderApron3D';
  group.userData.obstacle = false; // collision-allow-passthrough: avatar bartender apron
  return { group, dispose() {} };
}
