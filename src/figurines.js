import * as THREE from 'three';
import { getTreeRadiusAtHeight } from './sceneElements.js';

/**
 * 高还原三丽鸥盲盒 Q 版圣诞玩偶工厂：
 * - 严格按三丽鸥官方比例与五官特征建模，并使用精确椭球面公式 surfaceZ 确保五官、腮红、胡须与徽章严丝合缝贴合脸部，绝不陷入或悬空！
 * - 凯蒂猫（经典红裙 / 樱花粉裙）：标志性宽圆纯白猫脸、纯白圆润猫耳、右耳经典五瓣蝴蝶结、低位黑豆眼、鹅黄椭圆鼻、无嘴、六根黑胡须
 * - 库洛米（圣诞酷洛米）：饱满亮白小脸完整露出黑色小丑兜帽、V 形帽沿、额心经典粉红小骷髅徽章、外弯双尖帽耳配粉球、上挑甜酷睫毛与俏皮笑嘴、小丑荷叶领与箭尾
 * - 大耳狗/玉桂狗（雪夜大耳狗）：云朵般宽圆纯白棉花糖头、标志性垂落两侧并微微外展的长胖软垂耳、天蓝亮釉大眼、粉嫩椭圆腮红、软萌 w 小嘴、肉桂卷尾巴与迷你圣诞帽
 * - 美乐蒂、布丁狗、泰迪熊、微笑小雪人、姜饼小人同步精修植绒盲盒质感！
 */

/** 精确计算椭球 (rx, ry, rz) 正面在 (x, dy) 处的表面 Z 坐标，彻底杜绝五官穿模或沉陷 */
function surfaceZ(rx, ry, rz, x, dy) {
  const inside = 1.0 - (x * x) / (rx * rx) - (dy * dy) / (ry * ry);
  return rz * Math.sqrt(Math.max(0.02, inside));
}

/** 生成柔和喷绘渐变粉腮红透明贴图 */
function createAirbrushBlushTexture(hex = '#ff72a4') {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 30);
  g.addColorStop(0, hex);
  g.addColorStop(0.55, `${hex}a8`);
  g.addColorStop(1, `${hex}00`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 生成高清晰库洛米额头经典粉色俏皮小骷髅徽章贴图 */
function createKuromiSkullTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  // 粉色圆润小骷髅轮廓
  ctx.fillStyle = '#ff68aa';
  ctx.strokeStyle = '#ffe0ee';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(64, 54, 42, 32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 三瓣可爱小下颌
  ctx.fillStyle = '#ff68aa';
  ctx.beginPath();
  ctx.roundRect(42, 74, 44, 24, 10);
  ctx.fill();
  // 骷髅眼窝（带一点俏皮坏笑感）
  ctx.fillStyle = '#1e1628';
  ctx.beginPath();
  ctx.ellipse(46, 54, 8, 10, 0.12, 0, Math.PI * 2);
  ctx.ellipse(82, 54, 8, 10, -0.12, 0, Math.PI * 2);
  ctx.fill();
  // 小三角鼻与三颗牙齿缝
  ctx.beginPath();
  ctx.arc(64, 68, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e1628';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(56, 84);
  ctx.lineTo(56, 96);
  ctx.moveTo(72, 84);
  ctx.lineTo(72, 96);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 创建软糯植绒盲盒材质 */
function makePlushMat(colorHex, emissiveHex, emissiveIntensity = 0.44, sheenHex = 0xfff8f5) {
  return new THREE.MeshPhysicalMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity,
    roughness: 0.70,
    metalness: 0.02,
    sheen: 0.90,
    sheenRoughness: 0.54,
    sheenColor: new THREE.Color(sheenHex),
  });
}

/** 创建亮釉眼眸/蝴蝶结/糖果材质 */
function makeGlossyMat(colorHex, emissiveHex = 0x000000, emissiveIntensity = 0.35) {
  return new THREE.MeshPhysicalMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity,
    roughness: 0.12,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
}

function createSharedMaterials() {
  const blushTex = createAirbrushBlushTexture('#ff78a8');
  const skullTex = createKuromiSkullTexture();
  const earPts = [
    new THREE.Vector2(0.001, 0.25),
    new THREE.Vector2(0.055, 0.23),
    new THREE.Vector2(0.115, 0.14),
    new THREE.Vector2(0.165, 0.02),
    new THREE.Vector2(0.175, -0.05),
  ];
  const kittyEarGeo = new THREE.LatheGeometry(earPts, 20);
  kittyEarGeo.scale(1.0, 1.0, 0.72);
  const whiskerGeo = new THREE.CylinderGeometry(0.010, 0.0085, 0.155, 6);
  whiskerGeo.rotateZ(Math.PI / 2);

  return {
    // 共享复用几何体，大幅减少 40 个玩偶的 GPU 缓冲创建与初始化耗时
    unitSphere: new THREE.SphereGeometry(1, 24, 18),
    smallSphere: new THREE.SphereGeometry(1, 12, 10),
    tinySphere: new THREE.SphereGeometry(1, 8, 8),
    kittyEarGeo,
    whiskerGeo,
    hookTorus: new THREE.TorusGeometry(0.062, 0.015, 8, 16),
    whitePlush: makePlushMat(0xfffcfa, 0x665e58, 0.48, 0xffffff),
    creamPlush: makePlushMat(0xffeed8, 0x564634, 0.42, 0xfff9ee),
    kittyRed: makeGlossyMat(0xf41c3c, 0x6a0a1a, 0.46),
    kittyRedPlush: makePlushMat(0xec2040, 0x620c1c, 0.44, 0xffc8d2),
    sakuraPink: makePlushMat(0xffa4cc, 0x662a46, 0.46, 0xffeef6),
    hotPink: makeGlossyMat(0xff4c92, 0x6e1638, 0.48),
    skyBlue: makeGlossyMat(0x28a4ff, 0x145288, 0.52),
    cloudIce: new THREE.MeshPhysicalMaterial({
      color: 0xeef8ff,
      emissive: 0x70c6ff,
      emissiveIntensity: 0.36,
      roughness: 0.25,
      transparent: true,
      opacity: 0.86,
      sheen: 0.8,
      sheenColor: new THREE.Color(0xffffff),
    }),
    noseYellow: makeGlossyMat(0xffcf2e, 0x725004, 0.48),
    butterYellow: makePlushMat(0xffe47e, 0x665218, 0.46, 0xfff8d8),
    chocoBrown: makePlushMat(0x6e3c22, 0x2a1408, 0.36, 0xb88668),
    kuromiBlack: makePlushMat(0x20192b, 0x160f24, 0.34, 0x7a62a8),
    kuromiLavender: makePlushMat(0xc89aff, 0x4c2880, 0.44, 0xf2e4ff),
    eyeBlack: makeGlossyMat(0x110d16, 0x06040a, 0.10),
    eyeHighlight: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    goldTrim: new THREE.MeshStandardMaterial({ color: 0xf9ce58, roughness: 0.20, metalness: 0.88, emissive: 0x5c3c08, emissiveIntensity: 0.40 }),
    gingerBread: makePlushMat(0xd48042, 0x52280c, 0.40, 0xffd2a8),
    caramelBear: makePlushMat(0xce8850, 0x4c2a12, 0.38, 0xffdec2),
    carrotOrange: makeGlossyMat(0xff7a22, 0x662600, 0.46),
    hollyGreen: makePlushMat(0x22c258, 0x0c4a20, 0.40, 0xb8ffd0),
    hatDark: makePlushMat(0x262c44, 0x14182a, 0.30, 0x7080a8),
    whiskerDark: new THREE.MeshBasicMaterial({ color: 0x1a141c }),
    blushDecal: new THREE.MeshBasicMaterial({ map: blushTex, transparent: true, opacity: 0.78, depthWrite: false }),
    kuromiSkull: new THREE.MeshBasicMaterial({ map: skullTex, transparent: true, depthWrite: false }),
  };
}

/** 贴合椭球脸部表面的经典三丽鸥竖椭圆亮釉萌眼 */
function addSurfaceEyes(parent, mats, faceCenter, radii, xDist, dy, eyeRadius, eyeMat = mats.eyeBlack, opts = {}) {
  const { lash = false, subtleHighlight = false, scaleX = 0.82, scaleY = 1.24 } = opts;
  const [cx, cy, cz] = faceCenter;
  const [rx, ry, rz] = radii;
  const zSurf = cz + surfaceZ(rx, ry, rz, xDist, dy);

  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(mats.smallSphere, eyeMat);
    eye.scale.set(eyeRadius * scaleX, eyeRadius * scaleY, eyeRadius * 0.50);
    eye.position.set(cx + side * xDist, cy + dy, zSurf + 0.006);
    eye.rotation.y = side * 0.28;
    parent.add(eye);

    const hlScale = subtleHighlight ? 0.26 : 0.34;
    const sp1 = new THREE.Mesh(mats.tinySphere, mats.eyeHighlight);
    sp1.scale.setScalar(eyeRadius * hlScale);
    sp1.position.set(cx + side * xDist + eyeRadius * 0.22, cy + dy + eyeRadius * 0.34, zSurf + eyeRadius * 0.48);
    parent.add(sp1);

    if (!subtleHighlight) {
      const sp2 = new THREE.Mesh(mats.tinySphere, mats.eyeHighlight);
      sp2.scale.setScalar(eyeRadius * 0.16);
      sp2.position.set(cx + side * xDist - eyeRadius * 0.20, cy + dy - eyeRadius * 0.28, zSurf + eyeRadius * 0.48);
      parent.add(sp2);
    }

    if (lash) {
      // 库洛米/美乐蒂标志性外眼角微翘小睫毛
      const lash1 = new THREE.Mesh(new THREE.CapsuleGeometry(eyeRadius * 0.14, eyeRadius * 0.56, 4, 6), mats.eyeBlack);
      lash1.position.set(cx + side * (xDist + eyeRadius * 0.80), cy + dy + eyeRadius * 0.60, zSurf + 0.010);
      lash1.rotation.z = -side * 0.82;
      lash1.rotation.y = side * 0.28;
      parent.add(lash1);
    }
  });
}

/** 贴合椭球脸颊表面的柔雾粉腮红 */
function addSurfaceBlush(parent, mats, faceCenter, radii, xDist, dy, size = 0.13) {
  const [cx, cy, cz] = faceCenter;
  const [rx, ry, rz] = radii;
  const zSurf = cz + surfaceZ(rx, ry, rz, xDist, dy);
  [-1, 1].forEach((side) => {
    const cheek = new THREE.Mesh(new THREE.PlaneGeometry(size * 1.32, size * 0.82), mats.blushDecal);
    cheek.position.set(cx + side * xDist, cy + dy, zSurf + 0.008);
    cheek.rotation.y = side * Math.asin(THREE.MathUtils.clamp(xDist / rx, -0.85, 0.85)) * 0.82;
    parent.add(cheek);
  });
}

/** 贴合表面的精致 w 软萌甜笑嘴 */
function addCuteSmile(parent, mat, x, y, z, scale = 1.0) {
  [-1, 1].forEach((side) => {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.028 * scale, 0.008 * scale, 6, 12, Math.PI), mat);
    arc.rotation.z = Math.PI;
    arc.position.set(x + side * 0.024 * scale, y, z);
    parent.add(arc);
  });
}

/** 经典三丽鸥 Hello Kitty 五瓣结构立体蝴蝶结（两外环 + 两内褶 + 中心圆结，还原度拉满！） */
function createKittyBow(bowMat) {
  const bowGroup = new THREE.Group();
  const outerGeo = new THREE.SphereGeometry(0.108, 16, 12);
  const innerGeo = new THREE.SphereGeometry(0.056, 12, 10);
  [-1, 1].forEach((side) => {
    const outer = new THREE.Mesh(outerGeo, bowMat);
    outer.scale.set(1.16, 0.96, 0.62);
    outer.position.set(side * 0.105, 0, 0);
    outer.rotation.z = -side * 0.08;
    const inner = new THREE.Mesh(innerGeo, bowMat);
    inner.scale.set(1.05, 0.82, 0.68);
    inner.position.set(side * 0.062, 0, 0.036);
    bowGroup.add(outer, inner);
  });
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 12), bowMat);
  knot.scale.set(1.0, 0.96, 0.82);
  knot.position.set(0, 0, 0.042);
  bowGroup.add(knot);
  return bowGroup;
}

/** 通用软萌小蝴蝶结 */
function createPlushBow(bowMat, centerMat) {
  const bowGroup = new THREE.Group();
  const loopGeo = new THREE.SphereGeometry(0.095, 14, 12);
  const bowL = new THREE.Mesh(loopGeo, bowMat);
  bowL.scale.set(1.22, 0.92, 0.68);
  bowL.position.set(-0.092, 0, 0);
  const bowR = new THREE.Mesh(loopGeo, bowMat);
  bowR.scale.set(1.22, 0.92, 0.68);
  bowR.position.set(0.092, 0, 0);
  const bowMid = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), centerMat || bowMat);
  bowMid.position.set(0, 0, 0.030);
  bowGroup.add(bowL, bowR, bowMid);
  return bowGroup;
}

/** 1. 高还原经典凯蒂猫 Hello Kitty（宽椭圆纯白猫脸 + 纯白圆润猫耳 + 五瓣立体大蝴蝶结 + 黑豆眼 + 鹅黄椭圆鼻 + 无嘴 + 贴脸六根黑胡须） */
function createKittyFigurine(mats, withHook = true, variant = 'red') {
  const isPink = variant === 'pink';
  const bowMat = isPink ? mats.hotPink : mats.kittyRed;
  const dressMat = isPink ? mats.sakuraPink : mats.kittyRedPlush;
  const g = new THREE.Group();
  g.userData.figurineName = isPink ? '樱花粉凯蒂猫' : '圣诞凯蒂猫';

  // 经典纯白宽横向圆润椭圆猫头（无多余下坠，完全还原官方轮廓！）
  const rx = 0.455;
  const ry = 0.345;
  const rz = 0.355;
  const headCenter = [0, 0.49, 0];
  const head = new THREE.Mesh(mats.unitSphere, mats.whitePlush);
  head.scale.set(rx, ry, rz);
  head.position.set(...headCenter);
  g.add(head);

  // 官方纯白宽底圆润三角形猫耳（复用共享几何体）
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(mats.kittyEarGeo, mats.whitePlush);
    ear.position.set(side * 0.295, 0.67, -0.01);
    ear.rotation.z = -side * 0.42;
    g.add(ear);
  });

  // 标志性五瓣结构经典蝴蝶结（稳稳贴在右耳根部前方，画面右侧！）
  const bowGroup = createKittyBow(bowMat);
  bowGroup.position.set(0.245, 0.735, 0.165);
  bowGroup.rotation.set(0.16, -0.26, -0.36);
  g.add(bowGroup);

  // 经典低位宽距纯黑竖椭圆豆豆眼（轻微高光，无睫毛）+ 居中鹅黄横椭圆鼻 + 淡淡柔雾腮红 + 无嘴
  addSurfaceEyes(g, mats, headCenter, [rx, ry, rz], 0.195, -0.032, 0.044, mats.eyeBlack, {
    lash: false,
    subtleHighlight: true,
    scaleX: 0.78,
    scaleY: 1.28,
  });

  const noseY = -0.088;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12), mats.noseYellow);
  nose.scale.set(1.48, 0.90, 0.56);
  nose.position.set(0, headCenter[1] + noseY, surfaceZ(rx, ry, rz, 0, noseY) + 0.008);
  g.add(nose);

  addSurfaceBlush(g, mats, headCenter, [rx, ry, rz], 0.275, -0.105, 0.125);

  // 两侧各三根贴合脸颊弧线自然伸出的经典黑胡须（复用共享几何体，绝不浮空！）
  [-1, 1].forEach((side) => {
    [
      { dy: 0.005, tilt: 0.18 },
      { dy: -0.048, tilt: 0.0 },
      { dy: -0.100, tilt: -0.18 },
    ].forEach(({ dy, tilt }) => {
      const wx = side * 0.425;
      const wz = surfaceZ(rx, ry, rz, 0.39, dy) * 0.78;
      const w = new THREE.Mesh(mats.whiskerGeo, mats.whiskerDark);
      w.position.set(wx, headCenter[1] + dy, wz);
      w.rotation.z = side * tilt;
      w.rotation.y = -side * 0.28;
      g.add(w);
    });
  });

  // 简洁精致圣诞白绒边斗篷裙（还原“三个苹果高”软萌三头身比例，胸前仅配精致小金铃铛）
  const dress = new THREE.Mesh(new THREE.ConeGeometry(0.285, 0.38, 22), dressMat);
  dress.position.set(0, 0.04, 0);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.044, 10, 22), mats.whitePlush);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.19, 0);
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.044, 10, 24), mats.whitePlush);
  hem.rotation.x = Math.PI / 2;
  hem.position.set(0, -0.14, 0);
  const chestBell = new THREE.Mesh(new THREE.SphereGeometry(0.040, 10, 8), mats.goldTrim);
  chestBell.position.set(0, 0.135, 0.185);
  g.add(dress, collar, hem, chestBell);

  // 圆嘟嘟经典小白手与小圆脚
  [-1, 1].forEach((side) => {
    const arm = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), mats.whitePlush);
    arm.scale.set(1.22, 0.86, 0.88);
    arm.position.set(side * 0.255, 0.075, 0.08);
    arm.rotation.z = -side * 0.36;
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), mats.whitePlush);
    foot.scale.set(0.95, 0.72, 1.22);
    foot.position.set(side * 0.12, -0.195, 0.07);
    g.add(arm, foot);
  });

  if (withHook) addGoldenHook(g, mats, 0.90);
  return g;
}

/** 2. 高还原大耳狗/玉桂狗 Cinnamoroll（纯白宽棉花糖圆脸 + 标志性垂落两侧长胖大垂耳 + 天蓝亮釉大眼 + 无鼻 + w 小嘴 + 肉桂卷尾巴） */
function createCinnamonPuppyFigurine(mats, withHook = true) {
  const g = new THREE.Group();
  g.userData.figurineName = '雪夜玉桂狗';

  // 标志性软乎乎纯白宽棉花糖椭圆头
  const rx = 0.44;
  const ry = 0.325;
  const rz = 0.345;
  const headCenter = [0, 0.48, 0];
  const head = new THREE.Mesh(mats.unitSphere, mats.whitePlush);
  head.scale.set(rx, ry, rz);
  head.position.set(...headCenter);
  g.add(head);

  // 大耳狗灵魂特征：从头顶两侧自然向下垂落并柔和外展的长胖软垂耳（不再像飞机翅膀平伸！）
  [-1, 1].forEach((side) => {
    const earCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.35, 0.51, -0.02),
      new THREE.Vector3(side * 0.52, 0.34, 0.01),
      new THREE.Vector3(side * 0.62, 0.13, 0.04),
      new THREE.Vector3(side * 0.70, -0.01, 0.06),
    ]);
    const earGeo = new THREE.TubeGeometry(earCurve, 20, 0.145, 14, false);
    const ep = earGeo.attributes.position;
    for (let i = 0; i < ep.count; i++) {
      const y = ep.getY(i);
      // 耳根略收窄、下段圆润蓬松扁软，完美复刻大耳狗长垂耳曲线
      const t = THREE.MathUtils.clamp((0.51 - y) / 0.54, 0, 1);
      const bulge = 0.78 + Math.sin(t * Math.PI * 0.85) * 0.36;
      const cx = THREE.MathUtils.lerp(side * 0.35, side * 0.70, t);
      ep.setX(i, cx + (ep.getX(i) - cx) * bulge);
      ep.setZ(i, ep.getZ(i) * 0.56);
    }
    earGeo.computeVertexNormals();
    const ear = new THREE.Mesh(earGeo, mats.whitePlush);
    const earTip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), mats.whitePlush);
    earTip.scale.set(1.06, 0.94, 0.56);
    earTip.position.set(side * 0.70, -0.01, 0.06);
    g.add(ear, earTip);
  });

  // 官方天蓝色亮釉竖椭圆大眼（宽间距贴合脸面）+ 粉嫩椭圆腮红 + 居中甜萌 w 笑嘴（官方无鼻子！）
  addSurfaceEyes(g, mats, headCenter, [rx, ry, rz], 0.18, -0.025, 0.050, mats.skyBlue, {
    lash: false,
    subtleHighlight: false,
    scaleX: 0.84,
    scaleY: 1.24,
  });
  addSurfaceBlush(g, mats, headCenter, [rx, ry, rz], 0.26, -0.095, 0.15);
  const mouthZ = surfaceZ(rx, ry, rz, 0, -0.065) + 0.008;
  addCuteSmile(g, mats.skyBlue, 0, headCenter[1] - 0.068, mouthZ, 1.02);

  // 小巧精致歪戴红圣诞帽（点缀节日感且不喧宾夺主）
  const hat = new THREE.Group();
  hat.position.set(-0.11, 0.77, 0.01);
  hat.rotation.z = 0.28;
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.155, 0.26, 16), mats.kittyRedPlush);
  hatCone.position.y = 0.11;
  const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.042, 10, 20), mats.whitePlush);
  hatBrim.rotation.x = Math.PI / 2;
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), mats.whitePlush);
  pom.position.set(0.03, 0.25, 0);
  hat.add(hatCone, hatBrim, pom);
  g.add(hat);

  // 圆糯娇小纯白小狗身体 + 圣诞红蝴蝶结围巾 + 标志性螺旋肉桂卷尾巴
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.235, 18, 14), mats.whitePlush);
  body.scale.set(1.06, 1.04, 0.94);
  body.position.set(0, 0.04, 0);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.046, 10, 20), mats.kittyRedPlush);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0, 0.175, 0);
  const neckBow = createPlushBow(mats.kittyRed, mats.goldTrim);
  neckBow.scale.setScalar(0.60);
  neckBow.position.set(0, 0.15, 0.21);

  // 立体肉桂卷螺旋尾巴
  const tailPts = [];
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * Math.PI * 2.4;
    const tr = 0.02 + (i / 18) * 0.085;
    tailPts.push(new THREE.Vector3(Math.cos(a) * tr, 0.01 + Math.sin(a) * tr, -0.255 - (i / 18) * 0.03));
  }
  const curlyTail = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tailPts), 20, 0.036, 8, false),
    mats.whitePlush
  );
  g.add(body, scarf, neckBow, curlyTail);

  [-1, 1].forEach((side) => {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), mats.whitePlush);
    paw.scale.set(1.15, 0.85, 0.92);
    paw.position.set(side * 0.225, 0.065, 0.11);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), mats.whitePlush);
    foot.scale.set(0.95, 0.75, 1.18);
    foot.position.set(side * 0.115, -0.19, 0.09);
    g.add(paw, foot);
  });

  if (!withHook) {
    // 地面大耳狗脚下梦幻软云朵底座
    [-0.18, 0, 0.18].forEach((cx, ci) => {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(ci === 1 ? 0.20 : 0.145, 12, 10), mats.cloudIce);
      puff.scale.set(1.25, 0.48, 1.15);
      puff.position.set(cx, -0.22, 0.02);
      g.add(puff);
    });
  }

  if (withHook) addGoldenHook(g, mats, 0.96);
  return g;
}

/** 3. 高还原俏皮酷洛米 Kuromi（完整清晰纯白圆脸露出黑色小丑兜帽 + V 形帽沿 + 清晰粉色骷髅徽章 + 双尖粉球帽耳 + 甜酷上挑睫毛与坏笑嘴 + 小丑荷叶领箭尾） */
function createKuromiFigurine(mats, withHook = true) {
  const g = new THREE.Group();
  g.userData.figurineName = '圣诞酷洛米';

  // 外层黑色小丑兜帽（居中偏后 z=-0.04，确保绝不吞没纯白正脸！）
  const hoodRx = 0.445;
  const hoodRy = 0.395;
  const hoodRz = 0.375;
  const hoodCenter = [0, 0.50, -0.04];
  const hood = new THREE.Mesh(mats.unitSphere, mats.kuromiBlack);
  hood.scale.set(hoodRx, hoodRy, hoodRz);
  hood.position.set(...hoodCenter);
  g.add(hood);

  // 饱满明亮的纯白小脸（前置 z=+0.155，前端比黑帽凸出 +0.08，脸型与五官 100% 清晰无遮挡！）
  const faceRx = 0.345;
  const faceRy = 0.275;
  const faceRz = 0.260;
  const faceCenter = [0, 0.43, 0.155];
  const face = new THREE.Mesh(mats.unitSphere, mats.whitePlush);
  face.scale.set(faceRx, faceRy, faceRz);
  face.position.set(...faceCenter);
  g.add(face);

  // 酷洛米标志性额头黑色小尖角帽沿（Widow's Peak），精致勾勒白脸上沿
  const peak = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.13, 12), mats.kuromiBlack);
  peak.rotation.x = Math.PI + 0.32;
  peak.scale.set(1.25, 1.0, 0.45);
  peak.position.set(0, 0.625, 0.355);
  g.add(peak);

  // 标志性外弯渐细双小丑尖耳 + 饱满粉红小毛球
  [-1, 1].forEach((side) => {
    const earCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.18, 0.78, -0.03),
      new THREE.Vector3(side * 0.34, 0.98, 0.00),
      new THREE.Vector3(side * 0.48, 1.07, 0.04),
    ]);
    const earGeo = new THREE.TubeGeometry(earCurve, 16, 0.125, 12, false);
    const ep = earGeo.attributes.position;
    for (let i = 0; i < ep.count; i++) {
      const y = ep.getY(i);
      const t = THREE.MathUtils.clamp((y - 0.78) / 0.31, 0, 1);
      const taper = 1.0 - t * 0.62;
      const cx = THREE.MathUtils.lerp(side * 0.18, side * 0.48, t);
      ep.setX(i, cx + (ep.getX(i) - cx) * taper);
      ep.setZ(i, ep.getZ(i) * taper);
    }
    earGeo.computeVertexNormals();
    const jesterEar = new THREE.Mesh(earGeo, mats.kuromiBlack);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.076, 14, 12), mats.hotPink);
    pom.position.set(side * 0.50, 1.09, 0.05);
    g.add(jesterEar, pom);
  });

  // 额头正中清晰粉色小骷髅徽章（精确贴在黑色额头外表面，绝不被遮挡！）
  const skullDy = 0.715 - hoodCenter[1];
  const skullZ = hoodCenter[2] + surfaceZ(hoodRx, hoodRy, hoodRz, 0, skullDy) + 0.022;
  const skullBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.21), mats.kuromiSkull);
  skullBadge.position.set(0, 0.715, skullZ);
  skullBadge.rotation.x = -0.52;
  g.add(skullBadge);

  // 甜酷上挑睫毛黑亮大眼 + 粉嫩小椭圆鼻 + 俏皮坏笑弯嘴 + 淡粉柔雾腮红
  addSurfaceEyes(g, mats, faceCenter, [faceRx, faceRy, faceRz], 0.145, 0.005, 0.046, mats.eyeBlack, {
    lash: true,
    subtleHighlight: false,
    scaleX: 0.86,
    scaleY: 1.20,
  });

  const noseDy = -0.045;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.030, 12, 10), mats.hotPink);
  nose.scale.set(1.30, 0.85, 0.58);
  nose.position.set(0, faceCenter[1] + noseDy, faceCenter[2] + surfaceZ(faceRx, faceRy, faceRz, 0, noseDy) + 0.008);
  g.add(nose);

  // 俏皮坏笑小弧嘴
  const smileDy = -0.095;
  const smileZ = faceCenter[2] + surfaceZ(faceRx, faceRy, faceRz, 0, smileDy) + 0.008;
  const smirk = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.0095, 6, 14, Math.PI * 0.82), mats.kuromiBlack);
  smirk.rotation.z = Math.PI * 1.12;
  smirk.position.set(0, faceCenter[1] + smileDy + 0.024, smileZ);
  g.add(smirk);

  addSurfaceBlush(g, mats, faceCenter, [faceRx, faceRy, faceRz], 0.22, -0.055, 0.125);

  // 薰衣草紫圣诞裙 + 经典多瓣白色小丑荷叶领（每个领尖配一颗粉红小球！）+ 黑色小恶魔箭尾
  const dress = new THREE.Mesh(new THREE.ConeGeometry(0.285, 0.37, 20), mats.kuromiLavender);
  dress.position.set(0, 0.04, 0);
  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.042, 10, 20), mats.whitePlush);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.set(0, 0.185, 0);
  // 一圈 6 个小丑锯齿领瓣与粉红圆球
  for (let ci = 0; ci < 6; ci++) {
    const a = (ci / 6) * Math.PI * 2 + Math.PI / 6;
    const petal = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.13, 8), mats.whitePlush);
    petal.position.set(Math.sin(a) * 0.18, 0.155, Math.cos(a) * 0.18);
    petal.rotation.x = Math.PI - Math.cos(a) * 0.55;
    petal.rotation.z = Math.sin(a) * 0.55;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), mats.hotPink);
    ball.position.set(Math.sin(a) * 0.23, 0.105, Math.cos(a) * 0.23);
    g.add(petal, ball);
  }
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.042, 10, 22), mats.kuromiBlack);
  hem.rotation.x = Math.PI / 2;
  hem.position.set(0, -0.14, 0);

  // 黑色弯尾 + 粉色小恶魔箭头尖
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.04, -0.22),
    new THREE.Vector3(0.06, -0.02, -0.34),
    new THREE.Vector3(0.14, 0.08, -0.38),
  ]);
  const tailStem = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 10, 0.022, 8, false), mats.kuromiBlack);
  const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.12, 6), mats.hotPink);
  tailTip.position.set(0.16, 0.11, -0.39);
  tailTip.rotation.set(-0.4, 0, -0.4);
  g.add(dress, collarRing, hem, tailStem, tailTip);

  [-1, 1].forEach((side) => {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.080, 10, 8), mats.whitePlush);
    paw.position.set(side * 0.225, 0.06, 0.12);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8), mats.whitePlush);
    foot.position.set(side * 0.115, -0.195, 0.08);
    g.add(paw, foot);
  });

  if (withHook) addGoldenHook(g, mats, 1.08);
  return g;
}

/** 4. 草莓美乐蒂 My Melody（粉绒圆兜帽 + 完整露出奶白小脸 + 左直右折柔和弯兔耳 + 五瓣小白花 + 怀抱红桃心） */
function createPinkBunnyFigurine(mats, withHook = true) {
  const g = new THREE.Group();
  g.userData.figurineName = '草莓美乐蒂';

  const hood = new THREE.Mesh(mats.unitSphere, mats.sakuraPink);
  hood.scale.set(0.435, 0.39, 0.37);
  hood.position.set(0, 0.49, -0.04);
  g.add(hood);

  // 清晰凸出露出粉兜帽的纯白圆润小脸
  const faceRx = 0.335;
  const faceRy = 0.275;
  const faceRz = 0.260;
  const faceCenter = [0, 0.435, 0.15];
  const face = new THREE.Mesh(mats.unitSphere, mats.whitePlush);
  face.scale.set(faceRx, faceRy, faceRz);
  face.position.set(...faceCenter);
  g.add(face);

  // 左直右折柔和弯曲软兔耳
  const leftEarCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.15, 0.78, -0.02),
    new THREE.Vector3(-0.19, 0.98, -0.01),
    new THREE.Vector3(-0.17, 1.14, 0.02),
  ]);
  const leftEar = new THREE.Mesh(new THREE.TubeGeometry(leftEarCurve, 12, 0.092, 10, false), mats.sakuraPink);
  const leftTip = new THREE.Mesh(new THREE.SphereGeometry(0.092, 10, 8), mats.sakuraPink);
  leftTip.position.set(-0.17, 1.14, 0.02);

  const rightEarCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.16, 0.78, -0.02),
    new THREE.Vector3(0.25, 0.94, 0.03),
    new THREE.Vector3(0.36, 0.81, 0.10),
  ]);
  const rightEar = new THREE.Mesh(new THREE.TubeGeometry(rightEarCurve, 12, 0.090, 10, false), mats.sakuraPink);
  const rightTip = new THREE.Mesh(new THREE.SphereGeometry(0.090, 10, 8), mats.sakuraPink);
  rightTip.position.set(0.36, 0.81, 0.10);
  g.add(leftEar, leftTip, rightEar, rightTip);

  // 兜帽旁可爱五瓣立体小白花 + 亮黄花蕊
  const flowerGroup = new THREE.Group();
  flowerGroup.position.set(-0.28, 0.69, 0.22);
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), mats.whitePlush);
    petal.position.set(Math.cos(a) * 0.052, Math.sin(a) * 0.052, 0);
    flowerGroup.add(petal);
  }
  const flowerCore = new THREE.Mesh(new THREE.SphereGeometry(0.040, 8, 8), mats.noseYellow);
  flowerCore.position.z = 0.028;
  flowerGroup.add(flowerCore);
  g.add(flowerGroup);

  addSurfaceEyes(g, mats, faceCenter, [faceRx, faceRy, faceRz], 0.135, 0.015, 0.044, mats.eyeBlack, {
    lash: false,
    subtleHighlight: false,
    scaleX: 0.82,
    scaleY: 1.24,
  });
  const noseDy = -0.038;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.030, 10, 8), mats.noseYellow);
  nose.scale.set(1.25, 0.82, 0.60);
  nose.position.set(0, faceCenter[1] + noseDy, faceCenter[2] + surfaceZ(faceRx, faceRy, faceRz, 0, noseDy) + 0.008);
  g.add(nose);
  addSurfaceBlush(g, mats, faceCenter, [faceRx, faceRy, faceRz], 0.21, -0.045, 0.135);

  const dress = new THREE.Mesh(new THREE.ConeGeometry(0.285, 0.38, 20), mats.sakuraPink);
  dress.position.set(0, 0.04, 0);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.045, 10, 20), mats.whitePlush);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.19, 0);
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.275, 0.045, 10, 22), mats.whitePlush);
  hem.rotation.x = Math.PI / 2;
  hem.position.set(0, -0.14, 0);

  const heartL = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), mats.hotPink);
  heartL.position.set(-0.032, 0.06, 0.235);
  const heartR = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), mats.hotPink);
  heartR.position.set(0.032, 0.06, 0.235);
  const heartB = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.095, 10), mats.hotPink);
  heartB.rotation.x = Math.PI;
  heartB.position.set(0, 0.005, 0.235);
  g.add(dress, collar, hem, heartL, heartR, heartB);

  [-1, 1].forEach((side) => {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.080, 10, 8), mats.whitePlush);
    paw.position.set(side * 0.17, 0.06, 0.20);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8), mats.whitePlush);
    foot.position.set(side * 0.115, -0.195, 0.09);
    g.add(paw, foot);
  });

  if (withHook) addGoldenHook(g, mats, 1.14);
  return g;
}

/** 5. 软糯布丁狗 Pompompurin（奶油布丁圆脸 + 巧克力贝雷帽冬青果 + 软垂耳 + 精准贴面豆豆眼与 w 甜笑） */
function createPompomFigurine(mats, withHook = true) {
  const g = new THREE.Group();
  g.userData.figurineName = '圣诞布丁狗';

  const rx = 0.43;
  const ry = 0.35;
  const rz = 0.36;
  const headCenter = [0, 0.47, 0];
  const head = new THREE.Mesh(mats.unitSphere, mats.butterYellow);
  head.scale.set(rx, ry, rz);
  head.position.set(...headCenter);
  g.add(head);

  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.148, 14, 12), mats.butterYellow);
    ear.scale.set(0.76, 1.58, 0.65);
    ear.position.set(side * 0.41, 0.39, 0.0);
    ear.rotation.z = side * 0.32;
    g.add(ear);
  });

  const beretGroup = new THREE.Group();
  beretGroup.position.set(0.02, 0.81, 0);
  beretGroup.rotation.z = -0.08;
  const beret = new THREE.Mesh(new THREE.SphereGeometry(0.23, 18, 12), mats.chocoBrown);
  beret.scale.set(1.18, 0.42, 1.12);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.11, 8), mats.chocoBrown);
  stem.position.set(0, 0.10, 0);
  const hollyLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), mats.hollyGreen);
  hollyLeaf.scale.set(1.3, 0.55, 0.8);
  hollyLeaf.position.set(0.13, 0.05, 0.12);
  const hollyBerry = new THREE.Mesh(new THREE.SphereGeometry(0.040, 8, 8), mats.kittyRed);
  hollyBerry.position.set(0.17, 0.06, 0.15);
  beretGroup.add(beret, stem, hollyLeaf, hollyBerry);
  g.add(beretGroup);

  addSurfaceEyes(g, mats, headCenter, [rx, ry, rz], 0.155, -0.01, 0.042, mats.chocoBrown, {
    lash: false,
    subtleHighlight: true,
    scaleX: 0.90,
    scaleY: 1.15,
  });
  const noseDy = -0.055;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), mats.chocoBrown);
  nose.scale.set(1.24, 0.84, 0.62);
  nose.position.set(0, headCenter[1] + noseDy, surfaceZ(rx, ry, rz, 0, noseDy) + 0.008);
  g.add(nose);
  addCuteSmile(g, mats.chocoBrown, 0, headCenter[1] - 0.102, surfaceZ(rx, ry, rz, 0, -0.102) + 0.008, 1.08);
  addSurfaceBlush(g, mats, headCenter, [rx, ry, rz], 0.245, -0.085, 0.145);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.275, 18, 14), mats.butterYellow);
  body.scale.set(1.08, 1.02, 0.98);
  body.position.set(0, 0.03, 0);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.054, 10, 20), mats.kittyRedPlush);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0, 0.19, 0);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), mats.goldTrim);
  bell.position.set(0, 0.145, 0.24);
  g.add(body, scarf, bell);

  [-1, 1].forEach((side) => {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.086, 10, 8), mats.butterYellow);
    paw.position.set(side * 0.23, 0.06, 0.14);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.090, 10, 8), mats.butterYellow);
    foot.position.set(side * 0.13, -0.20, 0.09);
    g.add(paw, foot);
  });

  if (withHook) addGoldenHook(g, mats, 0.98);
  return g;
}

/** 6. 萌系糖霜姜饼小人 */
function createGingerbreadFigurine(mats, withHook = true) {
  const g = new THREE.Group();
  g.userData.figurineName = '萌系姜饼小人';

  const rx = 0.355;
  const ry = 0.315;
  const rz = 0.245;
  const headCenter = [0, 0.46, 0];
  const head = new THREE.Mesh(mats.unitSphere, mats.gingerBread);
  head.scale.set(rx, ry, rz);
  head.position.set(...headCenter);
  g.add(head);

  for (let i = -2; i <= 2; i++) {
    const icing = new THREE.Mesh(new THREE.SphereGeometry(0.050, 10, 8), mats.whitePlush);
    icing.position.set(i * 0.085, 0.72 - Math.abs(i) * 0.026, 0.11);
    g.add(icing);
  }

  addSurfaceEyes(g, mats, headCenter, [rx, ry, rz], 0.125, 0.015, 0.042, mats.eyeBlack);
  addSurfaceBlush(g, mats, headCenter, [rx, ry, rz], 0.20, -0.065, 0.13);

  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.070, 0.016, 8, 16, Math.PI), mats.whitePlush);
  smile.rotation.z = Math.PI;
  smile.position.set(0, headCenter[1] - 0.055, surfaceZ(rx, ry, rz, 0, -0.055) + 0.008);
  g.add(smile);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.22, 10, 14), mats.gingerBread);
  body.scale.set(1.06, 1.0, 0.68);
  body.position.set(0, 0.04, 0);
  g.add(body);

  [-1, 1].forEach((side) => {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.14, 8, 10), mats.gingerBread);
    arm.position.set(side * 0.27, 0.11, 0);
    arm.rotation.z = side * 1.15;
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.084, 0.12, 8, 10), mats.gingerBread);
    leg.position.set(side * 0.115, -0.20, 0);
    g.add(arm, leg);
  });

  const bowTie = createPlushBow(mats.kittyRed, mats.goldTrim);
  bowTie.scale.setScalar(0.68);
  bowTie.position.set(0, 0.22, 0.16);
  const btn1 = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), mats.kittyRed);
  btn1.position.set(0, 0.08, 0.16);
  const btn2 = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), mats.hollyGreen);
  btn2.position.set(0, -0.04, 0.16);
  g.add(bowTie, btn1, btn2);

  if (withHook) addGoldenHook(g, mats, 0.84);
  return g;
}

/** 7. 盲盒微笑小雪人 */
function createSnowmanFigurine(mats, withHook = true) {
  const g = new THREE.Group();
  g.userData.figurineName = '微笑小雪人';

  const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.30, 18, 16), mats.whitePlush);
  bottom.position.set(0, 0.01, 0);
  const rx = 0.27;
  const ry = 0.255;
  const rz = 0.265;
  const headCenter = [0, 0.45, 0];
  const head = new THREE.Mesh(mats.unitSphere, mats.whitePlush);
  head.scale.set(rx, ry, rz);
  head.position.set(...headCenter);
  g.add(bottom, head);

  addSurfaceEyes(g, mats, headCenter, [rx, ry, rz], 0.10, 0.025, 0.036, mats.eyeBlack);
  addSurfaceBlush(g, mats, headCenter, [rx, ry, rz], 0.165, -0.035, 0.115);

  const carrot = new THREE.Mesh(new THREE.ConeGeometry(0.040, 0.165, 10), mats.carrotOrange);
  carrot.rotation.x = Math.PI / 2;
  carrot.position.set(0, 0.425, 0.32);
  g.add(carrot);

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.054, 10, 20), mats.kittyRedPlush);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0, 0.225, 0);
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.23, 0.044), mats.kittyRedPlush);
  scarfTail.position.set(0.15, 0.10, 0.19);
  scarfTail.rotation.z = 0.22;
  g.add(scarf, scarfTail);

  [-1, 1].forEach((side) => {
    const mitten = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 8), mats.kittyRedPlush);
    mitten.position.set(side * 0.29, 0.08, 0.10);
    g.add(mitten);
  });

  const hatGroup = new THREE.Group();
  hatGroup.position.set(0, 0.69, 0);
  hatGroup.rotation.z = -0.14;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.040, 16), mats.hatDark);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.155, 0.23, 16), mats.hatDark);
  crown.position.y = 0.125;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.158, 0.160, 0.058, 16), mats.kittyRed);
  band.position.y = 0.055;
  const berry = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), mats.kittyRed);
  berry.position.set(0.135, 0.065, 0.095);
  hatGroup.add(brim, crown, band, berry);
  g.add(hatGroup);

  if (withHook) addGoldenHook(g, mats, 0.96);
  return g;
}

/** 8. 植绒圣诞帽泰迪小熊 */
function createSantaBearFigurine(mats, withHook = true) {
  const g = new THREE.Group();
  g.userData.figurineName = '圣诞帽小熊';

  const rx = 0.375;
  const ry = 0.34;
  const rz = 0.345;
  const headCenter = [0, 0.46, 0];
  const head = new THREE.Mesh(mats.unitSphere, mats.caramelBear);
  head.scale.set(rx, ry, rz);
  head.position.set(...headCenter);
  g.add(head);

  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 10), mats.caramelBear);
    ear.position.set(side * 0.28, 0.72, -0.02);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), mats.creamPlush);
    inner.position.set(side * 0.28, 0.72, 0.060);
    g.add(ear, inner);
  });

  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), mats.creamPlush);
  muzzle.scale.set(1.24, 0.90, 0.80);
  muzzle.position.set(0, 0.39, 0.295);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), mats.eyeBlack);
  nose.scale.set(1.24, 0.84, 0.72);
  nose.position.set(0, 0.43, 0.39);
  g.add(muzzle, nose);
  addCuteSmile(g, mats.chocoBrown, 0, 0.365, 0.392, 0.96);

  addSurfaceEyes(g, mats, headCenter, [rx, ry, rz], 0.142, 0.032, 0.044, mats.eyeBlack);
  addSurfaceBlush(g, mats, headCenter, [rx, ry, rz], 0.23, -0.055, 0.135);

  const hat = new THREE.Group();
  hat.position.set(0.06, 0.76, 0);
  hat.rotation.z = -0.22;
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.175, 0.29, 14), mats.kittyRedPlush);
  cone.position.y = 0.12;
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.044, 10, 18), mats.whitePlush);
  brim.rotation.x = Math.PI / 2;
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), mats.whitePlush);
  pom.position.set(0, 0.275, 0);
  hat.add(cone, brim, pom);
  g.add(hat);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.255, 16, 14), mats.caramelBear);
  body.scale.set(1.04, 1.06, 0.94);
  body.position.set(0, 0.03, 0);
  const bellyPatch = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), mats.creamPlush);
  bellyPatch.scale.set(0.95, 1.05, 0.55);
  bellyPatch.position.set(0, 0.01, 0.19);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.052, 10, 20), mats.hollyGreen);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0, 0.19, 0);
  g.add(body, bellyPatch, scarf);

  [-1, 1].forEach((side) => {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.086, 10, 8), mats.caramelBear);
    paw.position.set(side * 0.23, 0.06, 0.13);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), mats.caramelBear);
    foot.position.set(side * 0.12, -0.20, 0.08);
    g.add(paw, foot);
  });

  if (withHook) addGoldenHook(g, mats, 1.00);
  return g;
}

/** 摆件顶部金色挂环（复用共享几何体） */
function addGoldenHook(group, mats, yTop) {
  const ring = new THREE.Mesh(mats.hookTorus, mats.goldTrim);
  ring.position.set(0, yTop, 0);
  group.add(ring);
}

/**
 * 将高还原三丽鸥盲盒风圣诞玩偶挂载到圣诞树枝与树底前排雪地上
 */
export function buildCuteFigurines(scene, treeGroup) {
  const mats = createSharedMaterials();
  const figurinesGroup = new THREE.Group();
  const animatedFigurines = [];

  const builders = [
    (m, h) => createKittyFigurine(m, h, 'red'),
    createCinnamonPuppyFigurine,
    createKuromiFigurine,
    (m, h) => createKittyFigurine(m, h, 'pink'),
    createPinkBunnyFigurine,
    createPompomFigurine,
    (m, h) => createKittyFigurine(m, h, 'red'),
    createSantaBearFigurine,
    createSnowmanFigurine,
    createGingerbreadFigurine,
  ];

  // 1. 挂在圣诞树外层枝头上的 32 个软萌盲盒立体玩偶
  const hangCount = 32;
  const goldenAngle = 2.3999632;
  for (let i = 0; i < hangCount; i++) {
    const t = (i + 0.35) / hangCount;
    const y = THREE.MathUtils.lerp(1.48, 7.72, t);
    const ang = i * goldenAngle + 0.28;
    const r = getTreeRadiusAtHeight(y) * 1.09;

    const fig = builders[i % builders.length](mats, true);
    const scale = THREE.MathUtils.lerp(0.55, 0.36, t);
    fig.position.set(Math.sin(ang) * r, y, Math.cos(ang) * r);
    fig.lookAt(Math.sin(ang) * (r + 5), y, Math.cos(ang) * (r + 5));
    fig.scale.setScalar(scale);
    fig.userData.isFigurine = true;

    figurinesGroup.add(fig);
    animatedFigurines.push({
      obj: fig,
      baseY: y,
      baseRotZ: fig.rotation.z,
      phase: i * 1.13,
      isGround: false,
    });
  }

  treeGroup.add(figurinesGroup);

  // 2. 树底 360° 四周雪地上迎接大家的 8 个大号盲盒主角玩偶
  const heroSpecs = [
    { builder: (m, h) => createKittyFigurine(m, h, 'red'),  pos: [-2.35, 0.26, 3.25],  look: [-4.5, 0.35, 7.5],   scale: 0.86 },
    { builder: createCinnamonPuppyFigurine,                 pos: [2.35,  0.26, 3.20],  look: [4.5,  0.35, 7.5],   scale: 0.84 },
    { builder: createKuromiFigurine,                        pos: [-1.52, 0.26, 4.16],  look: [-2.8, 0.35, 8.6],   scale: 0.80 },
    { builder: createPompomFigurine,                        pos: [1.52,  0.26, 4.16],  look: [2.8,  0.35, 8.6],   scale: 0.80 },
    { builder: createPinkBunnyFigurine,                     pos: [3.65,  0.26, -0.35], look: [8.0,  0.35, -0.8],  scale: 0.82 },
    { builder: (m, h) => createKittyFigurine(m, h, 'pink'), pos: [1.65,  0.26, -3.55], look: [3.5,  0.35, -8.5],  scale: 0.84 },
    { builder: createSnowmanFigurine,                       pos: [-2.10, 0.25, -3.25], look: [-4.8, 0.35, -7.8],  scale: 0.80 },
    { builder: createSantaBearFigurine,                     pos: [-3.65, 0.25, 0.45],  look: [-8.0, 0.35, 1.2],   scale: 0.82 },
  ];

  const heroGroup = new THREE.Group();
  heroSpecs.forEach((spec, idx) => {
    const hero = spec.builder(mats, false);
    hero.position.set(...spec.pos);
    hero.lookAt(...spec.look);
    hero.scale.setScalar(spec.scale);
    hero.userData.isFigurine = true;
    heroGroup.add(hero);
    animatedFigurines.push({
      obj: hero,
      baseY: spec.pos[1],
      baseRotZ: hero.rotation.z,
      phase: idx * 1.45,
      isGround: true,
    });
  });
  scene.add(heroGroup);

  return { figurinesGroup, heroGroup, animatedFigurines };
}
