import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * 圣诞树与雪山之间的「冰面非遗打铁花 + 精细大人/小孩儿观众 + 景区特色火凤凰伴飞」全景模块：
 * - 宽阔晶莹的冬夜冰湖（冰裂纹理、雪岸过渡与实时铁花/凤凰暖金倒影）
 * - 精细冬日观众群：大人（羽绒服绗缝、毛领、围巾、毛线帽/耳罩、手套、手机拍摄/手持花灯）
 *   与小孩儿（熊耳/兔耳连帽棉服、冰糖葫芦/仙女棒/小红灯笼，亲子成双站立欢呼）
 * - 精细非遗打铁花艺人（中式盘扣工装、红腰带、编织竹笠、双手铁水勺+打花木棒）
 * - 电影级 4K 打铁花粒子系统：4800 粒子 + 实时速度拉丝流光尾迹（LineSegments）+ 落冰弹跳裂变火星
 * - 中国景区特色「火凤凰伴飞」：展翅扇动、长尾羽飘舞、拖曳璀璨金红流光羽迹
 */

export const IRON_FLOWER_FREQUENCIES = [
  { id: 'off',      label: '关闭',     min: 999999, max: 999999 },
  { id: 'slow',     label: '悠闲',     min: 6.5,    max: 8.8 },
  { id: 'medium',   label: '经典',     min: 3.2,    max: 4.6 },
  { id: 'fast',     label: '热烈',     min: 1.75,   max: 2.6 },
  { id: 'festival', label: '非遗盛典', min: 0.95,   max: 1.45 },
];

/** 程序化精致面部五官贴图（明亮大眼、红晕脸颊、弯弯笑眼/笑嘴） */
function createCuteFaceTexture(isChild = false) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = isChild ? '#ffddc6' : '#f8d2b6';
  ctx.fillRect(0, 0, 128, 128);

  // 粉嫩腮红
  ctx.fillStyle = isChild ? 'rgba(255, 118, 146, 0.55)' : 'rgba(244, 134, 144, 0.36)';
  ctx.beginPath();
  ctx.ellipse(38, 76, 12, 7.5, 0, 0, Math.PI * 2);
  ctx.ellipse(90, 76, 12, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // 灵动黑眸 + 白色高光点
  const eyeR = isChild ? 7.2 : 5.6;
  [44, 84].forEach((ex) => {
    ctx.fillStyle = '#231c24';
    ctx.beginPath();
    ctx.ellipse(ex, 62, eyeR * 0.9, eyeR * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 2.2, 58.5, eyeR * 0.34, 0, Math.PI * 2);
    ctx.fill();
  });

  // 细弯眉毛
  ctx.strokeStyle = '#3c2a24';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(44, 52, 8, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(84, 52, 8, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();

  // 温暖微笑嘴角
  ctx.strokeStyle = '#c85a62';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(64, isChild ? 81 : 83, isChild ? 9 : 7.5, Math.PI * 0.14, Math.PI * 0.86);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 编织竹笠纹理（给打铁花艺人戴的传统防烫斗笠） */
function createStrawHatTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#cfa256';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? 'rgba(130, 86, 30, 0.28)' : 'rgba(255, 232, 170, 0.22)';
    ctx.fillRect(0, y, 128, 3);
  }
  for (let x = 0; x < 128; x += 8) {
    ctx.fillStyle = 'rgba(110, 72, 24, 0.16)';
    ctx.fillRect(x, 0, 2, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 构建流线型弯曲 3D 羽毛叶片几何体（真实羽片弧度、前宽后尖与自然向后掠角，彻底告别圆锥/方块感） */
function createCurvedFeatherGeo(length, width, arch = 0.14, sweep = 0.22) {
  const segL = 10;
  const segW = 2;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segL; i++) {
    const t = i / segL;
    // 羽片轮廓：根部收窄 -> 前中段饱满 -> 末梢尖细飘逸
    const halfW = width * 0.5 * Math.pow(Math.sin(Math.min(1, t * 0.92 + 0.08) * Math.PI), 0.72) * (1.0 - t * 0.28);
    const z = -t * length;
    const yArch = Math.sin(t * Math.PI) * arch - t * t * arch * 0.35;
    const xSweep = t * t * sweep;
    for (let j = 0; j <= segW; j++) {
      const s = (j / segW) * 2 - 1; // -1, 0, +1
      const camber = (1 - s * s) * width * 0.10; // 中央羽杆微隆起立体感
      positions.push(xSweep + s * halfW, yArch + camber, z);
      uvs.push(j / segW, t);
    }
  }
  const stride = segW + 1;
  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segW; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 程序化梦幻柔光凤羽贴图（细腻渐变羽丝 + 温柔闪光羽缘，告别单调纯色片感） */
function createPhoenixFeatherTexture(isFire) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  if (isFire) {
    g.addColorStop(0.0, '#ff4d4f');
    g.addColorStop(0.32, '#ff8e3c');
    g.addColorStop(0.68, '#ffd460');
    g.addColorStop(0.92, '#fff5cc');
    g.addColorStop(1.0, '#ffffff');
  } else {
    g.addColorStop(0.0, '#3674ff');
    g.addColorStop(0.34, '#4ad8ff');
    g.addColorStop(0.70, '#96ffee');
    g.addColorStop(0.92, '#f0ecff');
    g.addColorStop(1.0, '#ffffff');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);

  // 柔和羽毛纤维光泽与中央亮金羽轴
  ctx.strokeStyle = isFire ? 'rgba(255, 248, 210, 0.34)' : 'rgba(240, 252, 255, 0.38)';
  ctx.lineWidth = 2;
  for (let y = 12; y < 250; y += 12) {
    ctx.beginPath();
    ctx.moveTo(64, y);
    ctx.quadraticCurveTo(32, y + 10, 6, y + 24);
    ctx.moveTo(64, y);
    ctx.quadraticCurveTo(96, y + 10, 122, y + 24);
    ctx.stroke();
  }
  ctx.strokeStyle = isFire ? 'rgba(255, 250, 224, 0.72)' : 'rgba(255, 255, 255, 0.78)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 0);
  ctx.lineTo(64, 246);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 梦幻精美微萌童话风 3D 雕塑凤凰（支持 'fire' 暖金珊瑚火凤 / 'celestial' 冰蓝星月仙凤双款配色） */
function createFirePhoenix(variant = 'fire') {
  const phoenix = new THREE.Group();
  const isFire = variant === 'fire';
  const featherTex = createPhoenixFeatherTexture(isFire);

  const primaryMat = new THREE.MeshStandardMaterial({
    color: isFire ? 0xffbf52 : 0x56d8ff,
    emissive: isFire ? 0xff7828 : 0x1e88e8,
    emissiveIntensity: 1.15,
    roughness: 0.24,
    metalness: 0.28,
    side: THREE.DoubleSide,
  });
  const featherGradMat = new THREE.MeshStandardMaterial({
    map: featherTex,
    emissiveMap: featherTex,
    emissive: isFire ? 0xffa042 : 0x5cd8ff,
    emissiveIntensity: 1.05,
    roughness: 0.24,
    metalness: 0.22,
    side: THREE.DoubleSide,
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    color: isFire ? 0xff5a6e : 0x7efce8,
    emissive: isFire ? 0xe83254 : 0x26c8b8,
    emissiveIntensity: 1.08,
    roughness: 0.28,
    metalness: 0.22,
    side: THREE.DoubleSide,
  });
  const goldAccentMat = new THREE.MeshStandardMaterial({
    color: isFire ? 0xffe07d : 0xd9c2ff,
    emissive: isFire ? 0xffaa38 : 0x8d6bff,
    emissiveIntensity: 1.08,
    roughness: 0.20,
    metalness: 0.50,
    side: THREE.DoubleSide,
  });
  const luminousTipMat = new THREE.MeshStandardMaterial({
    color: isFire ? 0xfff8dc : 0xf2fdff,
    emissive: isFire ? 0xffe084 : 0x9ef4ff,
    emissiveIntensity: 1.55,
    roughness: 0.16,
    metalness: 0.20,
    side: THREE.DoubleSide,
  });
  const breastCreamMat = new THREE.MeshStandardMaterial({
    color: isFire ? 0xfff1d6 : 0xebfbff,
    emissive: isFire ? 0xffc878 : 0x86dfff,
    emissiveIntensity: 0.92,
    roughness: 0.32,
    metalness: 0.12,
  });
  const blushMat = new THREE.MeshBasicMaterial({ color: isFire ? 0xff7da0 : 0xff9ec8 });
  const eyeDarkMat = new THREE.MeshBasicMaterial({ color: 0x160e1c });
  const eyeHighlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const beakMat = new THREE.MeshStandardMaterial({
    color: 0xffd258,
    emissive: 0xff9c24,
    emissiveIntensity: 0.95,
    roughness: 0.22,
    metalness: 0.35,
  });

  // 1. 饱满圆润流线型萌系仙鸟身躯（柔和梨形轮廓 + 蓬松奶油金胸绒 + 胸前星芒宝石）
  const bodyPts = [
    new THREE.Vector2(0.01, -1.06),
    new THREE.Vector2(0.16, -0.82),
    new THREE.Vector2(0.32, -0.40),
    new THREE.Vector2(0.45, 0.08),
    new THREE.Vector2(0.47, 0.44),
    new THREE.Vector2(0.36, 0.78),
    new THREE.Vector2(0.19, 0.98),
    new THREE.Vector2(0.01, 1.06),
  ];
  const bodyGeo = new THREE.LatheGeometry(bodyPts, 24);
  bodyGeo.rotateX(Math.PI * 0.5);
  bodyGeo.scale(0.92, 0.88, 1.0);
  const body = new THREE.Mesh(bodyGeo, primaryMat);
  phoenix.add(body);

  // 软萌浅金/冰白蓬松胸腹绒毛 + 胸前璀璨灵珠
  const chestPlush = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14), breastCreamMat);
  chestPlush.scale.set(0.92, 0.78, 1.18);
  chestPlush.position.set(0, -0.14, 0.44);
  const chestGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), luminousTipMat);
  chestGem.scale.set(0.85, 1.15, 0.65);
  chestGem.position.set(0, -0.16, 0.86);
  phoenix.add(chestPlush, chestGem);

  // 背部层叠流光羽背甲
  for (let i = 0; i < 3; i++) {
    const mantle = new THREE.Mesh(
      createCurvedFeatherGeo(0.76 - i * 0.14, 0.44 - i * 0.06, 0.12, 0),
      i === 1 ? secondaryMat : featherGradMat
    );
    mantle.position.set(0, 0.34 - i * 0.04, 0.46 - i * 0.24);
    phoenix.add(mantle);
  }

  // 2. 柔美微弧小凤颈 + 蓬松花瓣领羽（比例更精致可爱，不再细长僵硬！）
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.10, 0.68),
    new THREE.Vector3(0, 0.34, 0.94),
    new THREE.Vector3(0, 0.60, 1.04),
    new THREE.Vector3(0, 0.76, 1.16),
  ]);
  const neckGeo = new THREE.TubeGeometry(neckCurve, 16, 0.175, 14, false);
  const np = neckGeo.attributes.position;
  for (let i = 0; i < np.count; i++) {
    const z = np.getZ(i);
    const f = THREE.MathUtils.clamp((z - 0.68) / 0.50, 0, 1);
    const taper = 1.06 - f * 0.22;
    np.setX(i, np.getX(i) * taper);
  }
  neckGeo.computeVertexNormals();
  const neck = new THREE.Mesh(neckGeo, primaryMat);
  phoenix.add(neck);

  // 颈周一圈蓬松可爱的流光花瓣绒领
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const ruff = new THREE.Mesh(
      createCurvedFeatherGeo(0.42, 0.18, 0.08, 0),
      i % 2 === 0 ? breastCreamMat : secondaryMat
    );
    ruff.position.set(Math.sin(ang) * 0.21, 0.22 + Math.cos(ang) * 0.16, 0.88);
    ruff.rotation.y = ang * 0.32;
    ruff.rotation.x = -0.30;
    phoenix.add(ruff);
  }

  // 3. 萌系精致仙凤首（圆润萌脸 + 星星高光水灵大眼 + 粉嫩小腮红 + 小巧微笑金喙 + 华美五翎珍珠冠）
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.80, 1.22);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.275, 22, 18), primaryMat);
  skull.scale.set(0.98, 0.94, 1.08);
  headGroup.add(skull);

  // 柔白/浅金可爱小脸颊底绒
  const faceGlow = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 12), breastCreamMat);
  faceGlow.scale.set(1.04, 0.78, 0.82);
  faceGlow.position.set(0, -0.04, 0.12);
  headGroup.add(faceGlow);

  // 小巧可爱的微笑鎏金短喙（柔和圆润，亲和萌感满满）
  const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.24, 12), beakMat);
  upperBeak.rotation.x = Math.PI * 0.54;
  upperBeak.scale.set(1.0, 1.0, 0.82);
  upperBeak.position.set(0, -0.015, 0.31);
  const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.15, 10), beakMat);
  lowerBeak.rotation.x = Math.PI * 0.62;
  lowerBeak.position.set(0, -0.06, 0.27);
  headGroup.add(upperBeak, lowerBeak);

  // 灵动大眼（黑亮大眸 + 双星高光点 + 粉嫩小腮红 + 颊侧飘逸仙羽）
  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.064, 14, 12), eyeDarkMat);
    eye.scale.set(0.75, 1.12, 1.0);
    eye.position.set(side * 0.215, 0.045, 0.115);

    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), eyeHighlightMat);
    hl1.position.set(side * 0.252, 0.075, 0.145);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), eyeHighlightMat);
    hl2.position.set(side * 0.252, 0.022, 0.100);

    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), blushMat);
    cheek.scale.set(0.55, 0.72, 1.15);
    cheek.position.set(side * 0.228, -0.045, 0.125);

    const cheekPlume = new THREE.Mesh(
      createCurvedFeatherGeo(0.56, 0.16, 0.08, side * 0.16),
      secondaryMat
    );
    cheekPlume.position.set(side * 0.20, -0.02, 0.04);
    cheekPlume.rotation.y = side * 0.36;
    headGroup.add(eye, hl1, hl2, cheek, cheekPlume);
  });

  // 华美俏皮五翎凤冠（蓬松流光冠羽 + 尾端发光小星珠）+ 额心璀璨星钻
  const foreheadGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), luminousTipMat);
  foreheadGem.position.set(0, 0.14, 0.255);
  headGroup.add(foreheadGem);

  const crestConfigs = [
    { x: 0,     len: 0.92, w: 0.15, tiltX: 0.42, tiltY: 0,     mat: luminousTipMat },
    { x: -0.07, len: 0.78, w: 0.14, tiltX: 0.34, tiltY: -0.24, mat: secondaryMat },
    { x: 0.07,  len: 0.78, w: 0.14, tiltX: 0.34, tiltY: 0.24,  mat: secondaryMat },
    { x: -0.14, len: 0.60, w: 0.12, tiltX: 0.22, tiltY: -0.44, mat: goldAccentMat },
    { x: 0.14,  len: 0.60, w: 0.12, tiltX: 0.22, tiltY: 0.44,  mat: goldAccentMat },
  ];
  crestConfigs.forEach((cc) => {
    const cf = new THREE.Mesh(createCurvedFeatherGeo(cc.len, cc.w, 0.20, cc.x * 1.4), cc.mat);
    cf.position.set(cc.x, 0.20, -0.02);
    cf.rotation.x = cc.tiltX;
    cf.rotation.y = cc.tiltY;
    const tipPearl = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), luminousTipMat);
    tipPearl.position.set(cc.x * 2.1, 0.22 + Math.sin(cc.tiltX) * cc.len * 0.80, -cc.len * 0.84);
    headGroup.add(cf, tipPearl);
  });

  // 头顶一圈轻盈梦幻的微型星光光环
  const tinyHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.22, 0.018, 8, 24),
    luminousTipMat
  );
  tinyHalo.rotation.x = Math.PI * 0.5 - 0.18;
  tinyHalo.position.set(0, 0.44, -0.04);
  headGroup.add(tinyHalo);
  phoenix.add(headGroup);

  // 4. 丰满绚丽双段铰接仙凤翼（宽叠瓦柔光渐变羽片，无散碎缝隙，振翅时如彩霞舒展！）
  const buildArticulatedWing = (side) => {
    const innerWing = new THREE.Group();
    innerWing.position.set(side * 0.30, 0.18, 0.24);

    // 柔美弧形鎏金前缘翼肩
    const sparCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0.12),
      new THREE.Vector3(side * 0.72, 0.14, 0.24),
      new THREE.Vector3(side * 1.46, 0.10, 0.10),
    ]);
    const spar = new THREE.Mesh(new THREE.TubeGeometry(sparCurve, 14, 0.075, 10, false), goldAccentMat);
    innerWing.add(spar);

    // 11 根宽幅丰满叠瓦渐变内翼飞羽 + 上层软绒覆羽
    for (let i = 0; i < 11; i++) {
      const f = i / 10;
      const len = 1.44 + Math.sin(f * Math.PI * 0.88) * 0.62;
      const feather = new THREE.Mesh(
        createCurvedFeatherGeo(len, 0.44, 0.15, side * 0.18),
        i % 4 === 0 ? secondaryMat : featherGradMat
      );
      feather.position.set(side * (0.10 + f * 1.34), 0.06 + Math.sin(f * Math.PI) * 0.08, 0.20 - f * 0.10);
      feather.rotation.y = -side * (0.05 + f * 0.22);
      feather.rotation.x = -0.04;
      innerWing.add(feather);

      if (i % 2 === 0) {
        const cov = new THREE.Mesh(
          createCurvedFeatherGeo(len * 0.58, 0.38, 0.12, side * 0.10),
          i % 4 === 0 ? goldAccentMat : secondaryMat
        );
        cov.position.set(side * (0.14 + f * 1.24), 0.14 + Math.sin(f * Math.PI) * 0.06, 0.22 - f * 0.08);
        cov.rotation.y = -side * (0.03 + f * 0.18);
        innerWing.add(cov);
      }
    }

    // 外翼独立关节（11 根丰满修长渐亮初级飞羽，形成饱满优美的童话仙翼剪影）
    const outerWing = new THREE.Group();
    outerWing.position.set(side * 1.44, 0.10, 0.10);

    const outerSparCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.74, 0.02, -0.18),
      new THREE.Vector3(side * 1.38, 0.08, -0.52),
    ]);
    const outerSpar = new THREE.Mesh(new THREE.TubeGeometry(outerSparCurve, 12, 0.052, 8, false), luminousTipMat);
    outerWing.add(outerSpar);

    for (let i = 0; i < 11; i++) {
      const f = i / 10;
      const len = 1.68 + (1 - Math.abs(f - 0.48) * 1.05) * 0.82;
      const mat = i >= 8 ? luminousTipMat : i % 3 === 0 ? goldAccentMat : featherGradMat;
      const primaryF = new THREE.Mesh(
        createCurvedFeatherGeo(len, 0.34 - f * 0.08, 0.16, side * (0.26 + f * 0.20)),
        mat
      );
      primaryF.position.set(side * (f * 1.32), f * 0.02, -f * 0.48);
      primaryF.rotation.y = -side * (0.24 + f * 0.58);
      primaryF.rotation.z = side * (0.04 + f * 0.14);
      outerWing.add(primaryF);
    }

    innerWing.add(outerWing);
    return { inner: innerWing, outer: outerWing };
  };

  const leftWingRig = buildArticulatedWing(-1);
  const rightWingRig = buildArticulatedWing(1);
  phoenix.add(leftWingRig.inner, rightWingRig.inner);

  // 5. 7 条丝带般飘逸的三段铰接长凤尾 + 尾端发光爱心/星钻凤眼斑
  const heartEyeShape = new THREE.Shape();
  heartEyeShape.moveTo(0, -0.16);
  heartEyeShape.bezierCurveTo(-0.20, -0.02, -0.22, 0.18, -0.09, 0.22);
  heartEyeShape.bezierCurveTo(-0.02, 0.24, 0, 0.16, 0, 0.13);
  heartEyeShape.bezierCurveTo(0, 0.16, 0.02, 0.24, 0.09, 0.22);
  heartEyeShape.bezierCurveTo(0.22, 0.18, 0.20, -0.02, 0, -0.16);
  const heartEyeGeo = new THREE.ShapeGeometry(heartEyeShape, 12);

  const tailPlumes = [];
  const tailSpecs = [
    { x: 0,     y: 0.07, segLen: 1.56, w: 0.28, mat: featherGradMat, eyeHex: isFire ? 0xffe878 : 0xffa6e8 },
    { x: -0.24, y: 0.04, segLen: 1.38, w: 0.25, mat: secondaryMat,   eyeHex: isFire ? 0xff9ec4 : 0x86f8ff },
    { x: 0.24,  y: 0.04, segLen: 1.38, w: 0.25, mat: secondaryMat,   eyeHex: isFire ? 0xff9ec4 : 0x86f8ff },
    { x: -0.46, y: 0.00, segLen: 1.16, w: 0.22, mat: goldAccentMat,  eyeHex: isFire ? 0xfff3c0 : 0xffffff },
    { x: 0.46,  y: 0.00, segLen: 1.16, w: 0.22, mat: goldAccentMat,  eyeHex: isFire ? 0xfff3c0 : 0xffffff },
    { x: -0.66, y: -0.04, segLen: 0.94, w: 0.19, mat: luminousTipMat, eyeHex: isFire ? 0xff6e78 : 0x70ecff },
    { x: 0.66,  y: -0.04, segLen: 0.94, w: 0.19, mat: luminousTipMat, eyeHex: isFire ? 0xff6e78 : 0x70ecff },
  ];

  tailSpecs.forEach((ts, idx) => {
    const segs = [];
    let parentObj = phoenix;
    for (let s = 0; s < 3; s++) {
      const pivot = new THREE.Group();
      if (s === 0) {
        pivot.position.set(ts.x * 0.36, ts.y, -0.94);
        pivot.rotation.y = -ts.x * 0.42;
      } else {
        pivot.position.set(0, 0, -ts.segLen * 0.92);
      }
      const wScale = 1.0 - s * 0.16;
      const blade = new THREE.Mesh(
        createCurvedFeatherGeo(ts.segLen, ts.w * wScale, 0.09 * (1 - s * 0.2), ts.x * 0.08),
        s === 2 ? luminousTipMat : ts.mat
      );
      pivot.add(blade);

      // 尾端镶嵌柔和发光双层星心凤眼装饰
      if (s === 2) {
        const eyeOuter = new THREE.Mesh(
          heartEyeGeo,
          new THREE.MeshBasicMaterial({ color: ts.eyeHex, side: THREE.DoubleSide })
        );
        eyeOuter.rotation.x = -Math.PI * 0.5;
        eyeOuter.scale.setScalar(ts.w * 4.4);
        eyeOuter.position.set(0, 0.035, -ts.segLen * 0.88);

        const eyeInner = new THREE.Mesh(
          heartEyeGeo,
          new THREE.MeshBasicMaterial({ color: isFire ? 0xff4c78 : 0x4a8eff, side: THREE.DoubleSide })
        );
        eyeInner.rotation.x = -Math.PI * 0.5;
        eyeInner.scale.setScalar(ts.w * 2.3);
        eyeInner.position.set(0, 0.045, -ts.segLen * 0.88);
        pivot.add(eyeOuter, eyeInner);
      }

      parentObj.add(pivot);
      segs.push(pivot);
      parentObj = pivot;
    }
    tailPlumes.push({ segs, phase: idx * 0.72, baseYaw: -ts.x * 0.42 });
  });

  const auraLight = new THREE.PointLight(isFire ? 0xff9a3c : 0x5ae0ff, 3.8, 24, 1.5);
  phoenix.add(auraLight);

  phoenix.scale.setScalar(isFire ? 0.86 : 0.80);
  return {
    group: phoenix,
    leftWing: leftWingRig.inner,
    leftOuterWing: leftWingRig.outer,
    rightWing: rightWingRig.inner,
    rightOuterWing: rightWingRig.outer,
    headGroup,
    tailPlumes,
    auraLight,
    variant,
  };
}

/** 精细大人冬日观众模型（羽绒服分层绗缝 + 毛领/衣摆 + 针织围巾垂尾 + 表情脸 + 发型/耳罩/毛线帽 + 手套 + 手机/小红灯笼） */
function createDetailedAdult(seed, coatColor, hatColor, scarfColor, sharedAssets) {
  const g = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.65 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: seed % 2 === 0 ? 0x20293d : 0x362d2a, roughness: 0.85 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x2a1d17, roughness: 0.78 });
  const furMat = new THREE.MeshStandardMaterial({ color: 0xf4eee6, roughness: 0.9 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: scarfColor, roughness: 0.75 });
  const hatMat = new THREE.MeshStandardMaterial({ color: hatColor, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: seed % 3 === 0 ? 0x3b261c : 0x1e1818, roughness: 0.82 });
  const mittenMat = new THREE.MeshStandardMaterial({ color: hatColor, roughness: 0.78 });

  // 1. 雪地靴 + 绒毛靴口 + 双腿
  [-0.115, 0.115].forEach((lx) => {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.14, 0.22), bootMat);
    boot.position.set(lx, 0.07, 0.03);
    const bootFur = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.06, 8), furMat);
    bootFur.position.set(lx, 0.15, 0);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.066, 0.56, 8), pantsMat);
    leg.position.set(lx, 0.44, 0);
    g.add(boot, bootFur, leg);
  });

  // 2. 分层绗缝蓬松羽绒服（三层羽绒格纹 + 绒毛下摆 + 门襟拉链条）
  const hemFur = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.045, 7, 16), furMat);
  hemFur.rotation.x = Math.PI * 0.5;
  hemFur.position.y = 0.66;
  g.add(hemFur);

  [
    { y: 0.76, rT: 0.25, rB: 0.27, h: 0.22 },
    { y: 0.96, rT: 0.23, rB: 0.25, h: 0.21 },
    { y: 1.15, rT: 0.19, rB: 0.23, h: 0.20 },
  ].forEach((tier) => {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(tier.rT, tier.rB, tier.h, 14), coatMat);
    seg.position.y = tier.y;
    g.add(seg);
  });

  // 中央门襟与亮扣
  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.58, 0.04), furMat);
  placket.position.set(0, 0.96, 0.225);
  g.add(placket);

  // 3. 温暖针织围巾 + 胸前垂带
  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.058, 8, 16), scarfMat);
  scarfRing.rotation.x = Math.PI * 0.5;
  scarfRing.position.y = 1.28;
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.34, 0.04), scarfMat);
  scarfTail.position.set(0.09, 1.10, 0.23);
  scarfTail.rotation.z = -0.14;
  g.add(scarfRing, scarfTail);

  // 4. 精细头部（表情五官贴图 + 发型 + 毛线帽/耳罩）
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.49;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 14), sharedAssets.adultFaceMat);
  head.rotation.y = -Math.PI * 0.5; // 让 Canvas 正面五官朝向 +Z
  headGroup.add(head);

  // 后脑与刘海头发
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.65), hairMat);
  hairBack.rotation.x = -0.28;
  hairBack.position.set(0, 0.02, -0.02);
  headGroup.add(hairBack);

  const isFemale = seed % 2 === 1;
  if (isFemale) {
    // 女生长发马尾/披发 + 毛绒耳罩
    const ponytail = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), hairMat);
    ponytail.scale.set(0.85, 1.45, 0.85);
    ponytail.position.set(0, -0.04, -0.22);
    headGroup.add(ponytail);

    if (seed % 4 === 1) {
      // 可爱毛绒冬日耳罩
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.022, 6, 16, Math.PI), hatMat);
      band.position.y = 0.02;
      headGroup.add(band);
      [-0.20, 0.20].forEach((ex) => {
        const muff = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 10), furMat);
        muff.position.set(ex, 0.0, 0.0);
        headGroup.add(muff);
      });
    } else {
      // 贝雷帽 / 毛球针织帽
      const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.198, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), hatMat);
      beanie.position.y = 0.05;
      const brim = new THREE.Mesh(new THREE.TorusGeometry(0.188, 0.036, 7, 16), furMat);
      brim.rotation.x = Math.PI * 0.5;
      brim.position.y = 0.06;
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), furMat);
      pom.position.y = 0.26;
      headGroup.add(beanie, brim, pom);
    }
  } else {
    // 男生针织翻边帽或雷锋护耳帽
    const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.20, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54), hatMat);
    beanie.position.y = 0.04;
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.038, 7, 16), hatMat);
    cuff.rotation.x = Math.PI * 0.5;
    cuff.position.y = 0.06;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), furMat);
    pom.position.y = 0.25;
    headGroup.add(beanie, cuff, pom);
  }
  g.add(headGroup);

  // 5. 关节手臂 + 毛绒手套 + 多样观演道具（拍视频手机 / 中式小红灯笼 / 欢呼挥手）
  const propType = seed % 3; // 0=举手机拍摄 1=提中式小红灯笼 2=举手欢呼
  const rightArm = new THREE.Group();
  rightArm.position.set(0.26, 1.18, 0.04);
  const rUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.056, 0.44, 8), coatMat);
  rUpper.position.y = -0.20;
  const rMitten = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 8), mittenMat);
  rMitten.position.y = -0.44;
  rightArm.add(rUpper, rMitten);

  if (propType === 0) {
    rightArm.rotation.x = -2.15;
    rightArm.rotation.z = -0.15;
    const phoneBody = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.20, 0.025), new THREE.MeshStandardMaterial({ color: 0x1a1e28, roughness: 0.4 }));
    phoneBody.position.set(0, -0.49, 0.05);
    const phoneScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.10, 0.17), new THREE.MeshBasicMaterial({ color: 0xffe4a8 }));
    phoneScreen.position.set(0, -0.49, 0.065);
    rightArm.add(phoneBody, phoneScreen);
  } else if (propType === 1) {
    rightArm.rotation.x = -1.15;
    rightArm.rotation.z = -0.18;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 6), bootMat);
    stick.position.set(0, -0.46, 0.12);
    stick.rotation.x = Math.PI * 0.45;
    const miniLantern = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xff4028 })
    );
    miniLantern.scale.set(0.95, 1.15, 0.95);
    miniLantern.position.set(0, -0.58, 0.26);
    rightArm.add(stick, miniLantern);
  } else {
    rightArm.rotation.x = -0.35;
    rightArm.rotation.z = -0.42;
  }
  g.add(rightArm);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.26, 1.18, 0.04);
  const lUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.056, 0.44, 8), coatMat);
  lUpper.position.y = -0.20;
  const lMitten = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 8), mittenMat);
  lMitten.position.y = -0.44;
  leftArm.add(lUpper, lMitten);
  leftArm.rotation.z = 0.24;
  g.add(leftArm);

  return { group: g, rightArm, leftArm, propType, isChild: false, sparklerTip: null };
}

/** 精细可爱小孩儿观众模型（圆润萌比例 + 熊耳/兔耳绒毛连帽棉服 + 手持仙女棒/冰糖葫芦/红灯笼） */
function createDetailedChild(seed, suitColor, accentColor, sharedAssets) {
  const g = new THREE.Group();
  const suitMat = new THREE.MeshStandardMaterial({ color: suitColor, roughness: 0.68 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.72 });
  const furMat = new THREE.MeshStandardMaterial({ color: 0xfff7f0, roughness: 0.88 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x5c3628, roughness: 0.76 });

  // 1. 肉嘟嘟短腿与小雪地靴
  [-0.088, 0.088].forEach((lx) => {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.17), bootMat);
    boot.position.set(lx, 0.055, 0.02);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.30, 8), suitMat);
    leg.position.set(lx, 0.24, 0);
    g.add(boot, leg);
  });

  // 2. 圆滚滚冬日宝宝羽绒连体棉服 + 胸前小绒球
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), suitMat);
  belly.scale.set(1.0, 1.18, 0.92);
  belly.position.y = 0.56;
  g.add(belly);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.052, 8, 14), accentMat);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.y = 0.78;
  g.add(collar);

  // 3. 萌系圆圆宝宝大头 + 熊耳或兔耳连帽
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.99;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.195, 16, 14), sharedAssets.childFaceMat);
  head.rotation.y = -Math.PI * 0.5;
  headGroup.add(head);

  // 毛绒连帽圈边
  const hoodRim = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.042, 8, 16), furMat);
  hoodRim.position.set(0, 0.01, 0.02);
  headGroup.add(hoodRim);

  const hoodBack = new THREE.Mesh(new THREE.SphereGeometry(0.212, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.75), suitMat);
  hoodBack.rotation.x = -Math.PI * 0.42;
  hoodBack.position.set(0, 0.02, -0.02);
  headGroup.add(hoodBack);

  const isBunny = seed % 2 === 0;
  if (isBunny) {
    // 可爱长兔耳连帽
    [-0.10, 0.10].forEach((ex, ei) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), suitMat);
      ear.scale.set(0.82, 2.25, 0.58);
      ear.position.set(ex, 0.28, -0.02);
      ear.rotation.z = ei === 0 ? 0.22 : -0.35;
      headGroup.add(ear);
    });
  } else {
    // 可爱小熊圆耳朵连帽
    [-0.14, 0.14].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 10), suitMat);
      ear.position.set(ex, 0.19, -0.02);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), furMat);
      inner.position.set(ex, 0.19, 0.025);
      headGroup.add(ear, inner);
    });
  }
  g.add(headGroup);

  // 4. 小手臂 + 特色道具（发光仙女棒 / 冰糖葫芦 / 小红灯笼）
  const propType = seed % 3; // 0=仙女棒 1=冰糖葫芦 2=小红灯笼
  const rightArm = new THREE.Group();
  rightArm.position.set(0.21, 0.69, 0.05);
  const rArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.28, 8), suitMat);
  rArm.position.y = -0.12;
  const rGlove = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), furMat);
  rGlove.position.y = -0.27;
  rightArm.add(rArm, rGlove);
  rightArm.rotation.x = -1.75;
  rightArm.rotation.z = -0.22;

  let sparklerTip = null;
  if (propType === 0) {
    // 挥舞发光仙女棒（会实时喷出小星花！）
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.34, 6), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
    wire.position.set(0, -0.44, 0.04);
    sparklerTip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfff2a8 }));
    sparklerTip.position.set(0, -0.60, 0.06);
    rightArm.add(wire, sparklerTip);
  } else if (propType === 1) {
    // 传统冬日红色糖葫芦串！
    const bamboo = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.42, 6), new THREE.MeshStandardMaterial({ color: 0xdcb46c }));
    bamboo.position.set(0, -0.46, 0.03);
    rightArm.add(bamboo);
    const hawMat = new THREE.MeshStandardMaterial({ color: 0xdc1e2e, roughness: 0.16, metalness: 0.08 });
    for (let h = 0; h < 4; h++) {
      const berry = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), hawMat);
      berry.position.set(0, -0.38 - h * 0.082, 0.03);
      rightArm.add(berry);
    }
  } else {
    // 宝宝提的小红宫灯
    const miniLantern = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xff4a28 })
    );
    miniLantern.scale.set(0.95, 1.15, 0.95);
    miniLantern.position.set(0, -0.44, 0.12);
    rightArm.add(miniLantern);
  }
  g.add(rightArm);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.21, 0.69, 0.05);
  const lArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.28, 8), suitMat);
  lArm.position.y = -0.12;
  const lGlove = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), furMat);
  lGlove.position.y = -0.27;
  leftArm.add(lArm, lGlove);
  leftArm.rotation.z = 0.35;
  g.add(leftArm);

  return { group: g, rightArm, leftArm, propType, isChild: true, sparklerTip };
}

/** 精细非遗打铁花艺人（中式盘扣工服 + 红绸腰带 + 编织竹笠 + 双手铁水勺/花棒） */
function createDetailedArtisan(sharedAssets) {
  const g = new THREE.Group();
  const outfitMat = new THREE.MeshStandardMaterial({ color: 0x1a2236, roughness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x8f1d24, roughness: 0.68 });
  const sashMat = new THREE.MeshStandardMaterial({ color: 0xdc262e, roughness: 0.6 });
  const goldBtnMat = new THREE.MeshStandardMaterial({ color: 0xffcf54, roughness: 0.3, metalness: 0.7 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x221b18, roughness: 0.85 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4824, roughness: 0.78 });

  // 双腿与布靴
  [-0.14, 0.14].forEach((lx) => {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.15, 0.23), bootMat);
    boot.position.set(lx, 0.075, 0.03);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.076, 0.66, 9), outfitMat);
    leg.position.set(lx, 0.44, 0);
    g.add(boot, leg);
  });

  // 中式对襟工装 + 红边立领 + 盘扣
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.80, 14), outfitMat);
  torso.position.y = 1.10;
  g.add(torso);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.10, 12), trimMat);
  collar.position.y = 1.50;
  g.add(collar);

  for (let b = 0; b < 4; b++) {
    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.024, 0.03), goldBtnMat);
    knot.position.set(0, 1.38 - b * 0.11, 0.235);
    g.add(knot);
  }

  // 红绸束腰带 + 飘带
  const sash = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.052, 8, 16), sashMat);
  sash.rotation.x = Math.PI * 0.5;
  sash.position.y = 0.85;
  const sashEnd = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.03), sashMat);
  sashEnd.position.set(-0.16, 0.68, 0.22);
  sashEnd.rotation.z = 0.18;
  g.add(sash, sashEnd);

  // 面部与编织防烫竹笠
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 14, 12), sharedAssets.adultFaceMat);
  head.rotation.y = -Math.PI * 0.5;
  head.position.y = 1.66;
  g.add(head);

  const strawHat = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.21, 20), sharedAssets.strawHatMat);
  strawHat.position.y = 1.82;
  const hatTop = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), sashMat);
  hatTop.position.y = 1.93;
  g.add(strawHat, hatTop);

  // 挥动击打花棒 + 炽红铁水勺组
  const swingArms = new THREE.Group();
  swingArms.position.set(0, 1.38, 0.14);

  [-0.27, 0.27].forEach((ax) => {
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.56, 8), outfitMat);
    sleeve.position.set(ax, -0.08, 0.22);
    sleeve.rotation.x = Math.PI * 0.42;
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.07, 8), trimMat);
    cuff.position.set(ax, -0.15, 0.48);
    cuff.rotation.x = Math.PI * 0.42;
    swingArms.add(sleeve, cuff);
  });

  // 左手持铁水勺 + 右手持柳木花棒
  const ladleStick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 1.48, 8), woodMat);
  ladleStick.rotation.x = Math.PI * 0.44;
  ladleStick.position.set(-0.14, -0.02, 0.70);
  const strikerPaddle = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.045, 1.15), woodMat);
  strikerPaddle.position.set(0.22, -0.04, 0.62);
  strikerPaddle.rotation.y = -0.18;

  const moltenTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.115, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xffdf78 })
  );
  moltenTip.position.set(-0.14, 0.12, 1.38);
  swingArms.add(ladleStick, strikerPaddle, moltenTip);

  g.add(swingArms);
  return { group: g, swingArms, moltenTip };
}

export function buildIceIronFlowerShow(scene, sharedUniforms) {
  const root = new THREE.Group();
  const blenderLoader = new GLTFLoader();

  const stageCenter = new THREE.Vector3(9.6, 0.11, -15.8);
  const lakeCenter = new THREE.Vector3(0.0, 0.08, -19.5);

  const sharedAssets = {
    adultFaceMat: new THREE.MeshStandardMaterial({ map: createCuteFaceTexture(false), roughness: 0.6 }),
    childFaceMat: new THREE.MeshStandardMaterial({ map: createCuteFaceTexture(true), roughness: 0.58 }),
    strawHatMat: new THREE.MeshStandardMaterial({ map: createStrawHatTexture(), roughness: 0.8 }),
  };

  // 1. 圣诞树与雪山之间的晶莹冰湖（Reflective Glacial Ice + 实时铁花/双凤倒影）
  const iceUniforms = {
    uTime: sharedUniforms.uTime,
    uIronGlow: { value: 0.35 },
    uStagePos: { value: stageCenter.clone() },
    uPhoenixPos: { value: new THREE.Vector3(9.6, 8.0, -15.8) },
    uPhoenix2Pos: { value: new THREE.Vector3(-8.0, 9.6, -18.5) },
  };

  const iceGeo = new THREE.CircleGeometry(1.0, 72);
  iceGeo.rotateX(-Math.PI / 2);
  const iceMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: iceUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIronGlow;
      uniform vec3 uStagePos;
      uniform vec3 uPhoenixPos;
      uniform vec3 uPhoenix2Pos;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vec2 centered = (vUv - 0.5) * 2.0;
        float r = length(centered);
        if (r > 1.0) discard;

        float frostWave = sin(vWorldPos.x * 0.42 + vWorldPos.z * 0.31) * 0.5 + 0.5;
        vec3 deepIce = vec3(0.08, 0.19, 0.34);
        vec3 paleIce = vec3(0.24, 0.44, 0.64);
        vec3 col = mix(deepIce, paleIce, frostWave * 0.55 + (1.0 - r) * 0.25);

        float crackA = abs(sin(vWorldPos.x * 1.4 + sin(vWorldPos.z * 0.9) * 1.8));
        float crackB = abs(cos(vWorldPos.z * 1.25 - cos(vWorldPos.x * 0.85) * 1.5));
        float cracks = smoothstep(0.06, 0.0, min(crackA, crackB)) * 0.26;
        col += vec3(0.55, 0.82, 1.0) * cracks;

        float moonSpec = exp(-pow((vWorldPos.x - 4.0) * 0.08, 2.0) - pow((vWorldPos.z + 20.0) * 0.14, 2.0)) * 0.32;
        col += vec3(0.62, 0.82, 1.0) * moonSpec;

        float dStage = length(vWorldPos.xz - uStagePos.xz);
        float ripple = 0.82 + 0.18 * sin(dStage * 2.2 - uTime * 5.0);
        float ironRefl = exp(-dStage * dStage * 0.028) * uIronGlow * ripple;
        col += vec3(1.0, 0.56, 0.14) * ironRefl * 1.4;
        col += vec3(1.0, 0.90, 0.52) * exp(-dStage * dStage * 0.14) * uIronGlow;

        float dPhx = length(vWorldPos.xz - uPhoenixPos.xz);
        float phxRefl = exp(-dPhx * dPhx * 0.065) * 0.72;
        col += vec3(1.0, 0.48, 0.16) * phxRefl;

        float dPhx2 = length(vWorldPos.xz - uPhoenix2Pos.xz);
        float phx2Refl = exp(-dPhx2 * dPhx2 * 0.065) * 0.68;
        col += vec3(0.24, 0.82, 1.0) * phx2Refl;

        float snowRim = smoothstep(0.76, 0.98, r);
        col = mix(col, vec3(0.46, 0.58, 0.76), snowRim * 0.65);
        float alpha = 1.0 - smoothstep(0.84, 1.0, r);
        gl_FragColor = vec4(col, alpha * 0.94);
      }
    `,
  });
  const iceMesh = new THREE.Mesh(iceGeo, iceMat);
  iceMesh.position.copy(lakeCenter);
  iceMesh.scale.set(27.0, 1.0, 11.4);
  root.add(iceMesh);

  // 2. 冰面中心非遗打铁花圆台 + 炽热熔铁炉 + 两位精细艺人
  const stageGroup = new THREE.Group();
  stageGroup.position.copy(stageCenter);

  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(1.82, 2.12, 0.22, 28),
    new THREE.MeshStandardMaterial({ color: 0x262c3a, roughness: 0.85, metalness: 0.15 })
  );
  platform.position.y = 0.11;
  stageGroup.add(platform);

  const furnaceBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.64, 0.94, 16),
    new THREE.MeshStandardMaterial({ color: 0x4b2a22, roughness: 0.9 })
  );
  furnaceBody.position.set(0, 0.65, 0);
  stageGroup.add(furnaceBody);

  const moltenPot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.39, 0.37, 0.13, 16),
    new THREE.MeshBasicMaterial({ color: 0xffc648 })
  );
  moltenPot.position.set(0, 1.12, 0);
  stageGroup.add(moltenPot);

  const furnaceLight = new THREE.PointLight(0xff6b1c, 3.4, 19, 1.5);
  furnaceLight.position.set(0, 1.85, 0);
  stageGroup.add(furnaceLight);

  const ironBurstLight = new THREE.PointLight(0xffb43c, 0.0, 44, 1.3);
  ironBurstLight.position.set(0, 6.2, 0);
  stageGroup.add(ironBurstLight);

  const artisanA = createDetailedArtisan(sharedAssets);
  artisanA.group.position.set(-0.92, 0.22, 0.35);
  artisanA.group.rotation.y = 0.45;
  stageGroup.add(artisanA.group);

  const artisanB = createDetailedArtisan(sharedAssets);
  artisanB.group.position.set(0.92, 0.22, 0.28);
  artisanB.group.rotation.y = -0.52;
  stageGroup.add(artisanB.group);

  // 8 盏中式红宫灯围栏
  const lanternPostMat = new THREE.MeshStandardMaterial({ color: 0x2b1d1a, roughness: 0.75 });
  const redLanternMat = new THREE.MeshStandardMaterial({
    color: 0xe62028,
    emissive: 0xff3b18,
    emissiveIntensity: 1.2,
    roughness: 0.4,
  });
  const goldCapMat = new THREE.MeshStandardMaterial({ color: 0xffcf54, roughness: 0.35, metalness: 0.65 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.35;
    const lr = 4.35;
    const post = new THREE.Group();
    post.position.set(Math.cos(a) * lr, 0, Math.sin(a) * lr * 0.84);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.08, 6), lanternPostMat);
    pole.position.y = 1.04;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.05), lanternPostMat);
    arm.position.set(0.18, 2.02, 0);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), redLanternMat);
    lantern.scale.set(0.95, 1.18, 0.95);
    lantern.position.set(0.36, 1.78, 0);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.06, 8), goldCapMat);
    cap.position.set(0.36, 2.03, 0);
    post.add(pole, arm, lantern, cap);
    post.lookAt(stageCenter.x, 0, stageCenter.z);
    stageGroup.add(post);
  }

  root.add(stageGroup);

  // 3. 围绕打铁花圆场的 6 位静态精细冬日观众（4 位大人 + 2 位可爱小孩儿，左侧冰面留空不站人，距离宽敞不跳动！）
  const adultCoats = [0xc82d42, 0x264c82, 0xdf9230, 0x6f3e8c];
  const childSuits = [0xff72a4, 0x58c4ff];
  const hats = [0xff4b68, 0xffe28a, 0x62b4ff, 0xf8f4ee];
  const scarves = [0xffe094, 0xff4c6a, 0x70d2ff, 0xf6f0e6];
  const spectators = [];

  // 围绕打铁花中心呈宽敞半环站立（半径 7.0~7.8，错落分布、静态安稳观赏）
  const viewerLayout = [
    { ang: -0.35, rad: 7.3, isChild: false, seed: 0 },
    { ang: -0.18, rad: 6.7, isChild: true,  seed: 0 },
    { ang:  0.48, rad: 7.5, isChild: false, seed: 1 },
    { ang:  1.18, rad: 7.4, isChild: false, seed: 2 },
    { ang:  1.34, rad: 6.8, isChild: true,  seed: 1 },
    { ang:  2.25, rad: 7.4, isChild: false, seed: 3 },
  ];
  viewerLayout.forEach((v, idx) => {
    const sx = stageCenter.x + Math.cos(v.ang) * v.rad;
    const sz = stageCenter.z + Math.sin(v.ang) * v.rad * 0.82;
    const fig = v.isChild
      ? createDetailedChild(v.seed, childSuits[v.seed % childSuits.length], scarves[(idx + 1) % scarves.length], sharedAssets)
      : createDetailedAdult(v.seed, adultCoats[v.seed % adultCoats.length], hats[v.seed % hats.length], scarves[v.seed % scarves.length], sharedAssets);
    fig.group.position.set(sx, 0.10, sz);
    fig.group.scale.setScalar(v.isChild ? 1.02 : 1.0);
    fig.group.lookAt(stageCenter.x, 0.10, stageCenter.z);
    root.add(fig.group);
    spectators.push({ ...fig, baseY: 0.10, phase: idx * 0.9, modelKind: v.isChild ? 'child' : 'adult' });
  });

  // Blender 导出的冬日人物作为高细节替换层。程序化人物先立即显示，GLB 到达后无缝替换，
  // 网络或静态托管异常时继续使用原有程序化模型。
  // Blender 文件使用 Z-up，而导出脚本中的人物几何是按 Blender 的 Y 轴搭建的。
  // glTF 加载后这会让人物沿深度方向躺倒。统一旋转到 Three.js 的 Y-up，
  // 再按包围盒把脚底归零，保证站立模型与冰面贴合。
  const normalizeBlenderModel = (model, kind) => {
    if (kind !== 'winter' && kind !== 'phoenix') return;
    model.rotation.x = Math.PI * 0.5;
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    if (!bounds.isEmpty()) {
      model.position.y -= bounds.min.y;
      model.position.x -= (bounds.min.x + bounds.max.x) * 0.5;
    }
  };

  const replaceWithBlenderModel = (target, sourceScene, scale = 1, kind = 'winter') => {
    if (!target || !sourceScene) return null;
    const replacement = sourceScene.clone(true);
    replacement.scale.setScalar(scale);
    normalizeBlenderModel(replacement, kind);
    replacement.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = false;
        obj.receiveShadow = true;
        if (obj.material) obj.material.needsUpdate = true;
      }
    });
    target.clear();
    target.add(replacement);
    return replacement;
  };

  const loadBlenderAsset = (url, onReady) => {
    blenderLoader.load(
      url,
      (gltf) => onReady(gltf.scene),
      undefined,
      (error) => console.warn(`[blender-assets] fallback to procedural model for ${url}`, error)
    );
  };

  loadBlenderAsset('./models/winter-adult.glb', (adultModel) => {
    spectators.filter((sp) => sp.modelKind === 'adult').forEach((sp) => {
      sp.blenderModel = replaceWithBlenderModel(sp.group, adultModel, 1.0, 'winter');
      sp.rightArm = null;
      sp.sparklerTip = null;
    });
  });
  loadBlenderAsset('./models/winter-child.glb', (childModel) => {
    spectators.filter((sp) => sp.modelKind === 'child').forEach((sp) => {
      sp.blenderModel = replaceWithBlenderModel(sp.group, childModel, 1.02, 'winter');
      sp.rightArm = null;
      sp.sparklerTip = null;
    });
  });

  // 4. 中国景区特色「双凤齐飞」（精致雕塑火凤凰 + 冰穹金青仙凤凰双轨盘旋伴飞，不再被粗糙低模覆盖）
  const phoenixRig = createFirePhoenix('fire');
  phoenixRig.group.position.set(stageCenter.x, 8.2, stageCenter.z);
  root.add(phoenixRig.group);

  const phoenixRig2 = createFirePhoenix('celestial');
  phoenixRig2.group.position.set(-7.5, 10.2, -18.2);
  root.add(phoenixRig2.group);

  // 5. 写实 4K 炽金打铁花 + 3段弯曲抛物线铁水流光弧（4800 粒子 + 14400 弯曲流光金丝）
  const MAX_IRON = 4800;
  const IRON_SEGS = 3;
  const iPos = new Float32Array(MAX_IRON * 3);
  const iVel = new Float32Array(MAX_IRON * 3);
  const iCol = new Float32Array(MAX_IRON * 3);
  const iLife = new Float32Array(MAX_IRON);
  const iMaxLife = new Float32Array(MAX_IRON);
  const iSize = new Float32Array(MAX_IRON);
  const iBounce = new Float32Array(MAX_IRON);
  let iCursor = 0;

  // 5A. 高光星芒粒子头
  const ironGeo = new THREE.BufferGeometry();
  ironGeo.setAttribute('position', new THREE.BufferAttribute(iPos, 3));
  ironGeo.setAttribute('aColor', new THREE.BufferAttribute(iCol, 3));
  ironGeo.setAttribute('aLife', new THREE.BufferAttribute(iLife, 1));
  ironGeo.setAttribute('aSize', new THREE.BufferAttribute(iSize, 1));

  const ironMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 3) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aLife;
      attribute float aSize;
      uniform float uTime;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vLife;
      void main() {
        vColor = aColor;
        vLife = aLife;
        float crackle = 0.72 + 0.28 * sin(uTime * 38.0 + position.x * 7.5 + position.y * 5.2);
        vAlpha = smoothstep(0.0, 0.22, aLife) * crackle;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aLife > 0.001
          ? clamp(aSize * (0.42 + 0.68 * aLife) * uPixelRatio * (46.0 / max(8.0, -mvPos.z)), 1.5, 32.0)
          : 0.0;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vLife;
      void main() {
        if (vAlpha <= 0.01) discard;
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float core = exp(-d * d * 125.0);
        float halo = exp(-d * d * 24.0) * 0.54;
        float spark = (exp(-abs(uv.x) * 42.0) * exp(-abs(uv.y) * 9.0)
                     + exp(-abs(uv.y) * 42.0) * exp(-abs(uv.x) * 9.0)) * 0.44;
        vec3 hotCol = mix(vec3(1.0, 0.32, 0.04), vColor, smoothstep(0.0, 0.52, vLife));
        vec3 col = mix(hotCol, vec3(1.0, 0.99, 0.95), core * 0.86);
        gl_FragColor = vec4(col * (1.32 + core * 1.5), clamp((core + halo + spark * vLife) * vAlpha, 0.0, 1.0));
      }
    `,
  });
  const ironPoints = new THREE.Points(ironGeo, ironMat);
  ironPoints.frustumCulled = false;
  root.add(ironPoints);

  // 5B. 写实 3 段弯曲抛物线铁水流光丝（LineSegments：呈现真实长曝光液态熔金瀑布弧线！）
  const sPos = new Float32Array(MAX_IRON * IRON_SEGS * 2 * 3);
  const sCol = new Float32Array(MAX_IRON * IRON_SEGS * 2 * 3);
  const sAlpha = new Float32Array(MAX_IRON * IRON_SEGS * 2);
  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  streakGeo.setAttribute('aColor', new THREE.BufferAttribute(sCol, 3));
  streakGeo.setAttribute('aAlpha', new THREE.BufferAttribute(sAlpha, 1));

  const streakMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.008) discard;
        gl_FragColor = vec4(vColor * 1.48, clamp(vAlpha, 0.0, 1.0));
      }
    `,
  });
  const streakLines = new THREE.LineSegments(streakGeo, streakMat);
  streakLines.frustumCulled = false;
  root.add(streakLines);

  const spawnIronSpark = (pos, vel, color, life, size, bounce = 1) => {
    const idx = iCursor;
    iCursor = (iCursor + 1) % MAX_IRON;
    iPos[idx * 3] = pos.x;
    iPos[idx * 3 + 1] = pos.y;
    iPos[idx * 3 + 2] = pos.z;
    iVel[idx * 3] = vel.x;
    iVel[idx * 3 + 1] = vel.y;
    iVel[idx * 3 + 2] = vel.z;
    iCol[idx * 3] = color.r;
    iCol[idx * 3 + 1] = color.g;
    iCol[idx * 3 + 2] = color.b;
    iLife[idx] = 1.0;
    iMaxLife[idx] = life;
    iSize[idx] = size;
    iBounce[idx] = bounce;
  };

  // 6. 打铁花频率调度与演出动画
  const config = { frequency: 'medium', onStrike: null };
  const getFreqSpec = () =>
    IRON_FLOWER_FREQUENCIES.find((f) => f.id === config.frequency) || IRON_FLOWER_FREQUENCIES[2];

  let strikeCooldown = 1.5;
  let activeArtisan = 0;
  let swingAnim = 0;
  let cheerBoost = 0;
  let ironGlowEnergy = 0.35;

  const tmpPos = new THREE.Vector3();
  const tmpVel = new THREE.Vector3();
  const tmpWorld = new THREE.Vector3();
  const cWhiteGold = new THREE.Color(0xfff5cc);
  const cMoltenGold = new THREE.Color(0xffc038);
  const cFieryAmber = new THREE.Color(0xff6c14);
  const cPhoenixRed = new THREE.Color(0xff3e18);
  const cPhoenixPink = new THREE.Color(0xff5ea8);
  const cCelestialCyan = new THREE.Color(0x3ad8ff);
  const cCelestialMint = new THREE.Color(0x62ffd8);
  const cCelestialViolet = new THREE.Color(0xc28cff);

  /** 艺人双棒击打铁水，甩出 4K 高密拉丝万朵金花瀑布！ */
  const triggerStrike = () => {
    activeArtisan = 1 - activeArtisan;
    swingAnim = 1.0;
    cheerBoost = 1.0;
    ironGlowEnergy = 1.65;

    const origin = stageCenter.clone().add(new THREE.Vector3(activeArtisan === 0 ? -0.55 : 0.55, 1.68, 0.25));

    const totalSparks = 420;
    for (let i = 0; i < totalSparks; i++) {
      const az = Math.random() * Math.PI * 2;
      const elev = 0.52 + Math.random() * 0.94;
      const sp = 8.0 + Math.random() * 9.2;
      const horiz = Math.cos(elev) * sp * (0.85 + Math.random() * 0.55);
      const vy = Math.sin(elev) * sp * 1.18 + 2.3;
      tmpVel.set(Math.cos(az) * horiz, vy, Math.sin(az) * horiz * 0.86);

      const col = i % 5 === 0 ? cWhiteGold : i % 2 === 0 ? cMoltenGold : cFieryAmber;
      spawnIronSpark(origin, tmpVel, col, 2.2 + Math.random() * 1.45, i % 4 === 0 ? 11.5 : 8.2, 1);
    }

    for (let i = 0; i < 85; i++) {
      const az = Math.random() * Math.PI * 2;
      const sp = 3.2 + Math.random() * 6.8;
      tmpVel.set(Math.cos(az) * sp, 4.8 + Math.random() * 7.2, Math.sin(az) * sp);
      spawnIronSpark(origin, tmpVel, cWhiteGold, 0.85 + Math.random() * 0.5, 12.5, 0);
    }

    if (typeof config.onStrike === 'function') config.onStrike();
  };

  const setConfig = ({ frequency, onStrike } = {}) => {
    if (typeof frequency === 'string') {
      config.frequency = frequency;
      const spec = getFreqSpec();
      strikeCooldown = frequency === 'off' ? 999999 : Math.min(strikeCooldown, spec.min * 0.55);
    }
    if (typeof onStrike === 'function') config.onStrike = onStrike;
  };

  const getConfig = () => ({ frequency: config.frequency });

  const prevPhoenixPos = new THREE.Vector3();
  const nextPhoenixPos = new THREE.Vector3();
  const prevPhoenix2Pos = new THREE.Vector3();
  const nextPhoenix2Pos = new THREE.Vector3();
  const tmpTailWorld = new THREE.Vector3();
  const bankAxisZ = new THREE.Vector3(0, 0, 1);
  const bankQuat = new THREE.Quaternion();
  let phoenixEmitAcc = 0;
  let phoenix2EmitAcc = 0;
  let phoenixBurstTimer = 0.25;
  let phoenix2BurstTimer = 0.55;

  const update = (dt, elapsed) => {
    if (config.frequency !== 'off') {
      strikeCooldown -= dt;
      if (strikeCooldown <= 0) {
        triggerStrike();
        const spec = getFreqSpec();
        strikeCooldown = spec.min + Math.random() * (spec.max - spec.min);
      }
    }

    if (swingAnim > 0) swingAnim = Math.max(0, swingAnim - dt * 1.75);
    const strikeCurve = Math.sin(swingAnim * Math.PI);
    artisanA.swingArms.rotation.x = activeArtisan === 0 ? -strikeCurve * 1.38 : -0.15 + Math.sin(elapsed * 2.1) * 0.12;
    artisanB.swingArms.rotation.x = activeArtisan === 1 ? -strikeCurve * 1.38 : -0.15 + Math.cos(elapsed * 2.1) * 0.12;

    furnaceLight.intensity = 3.0 + Math.sin(elapsed * 9.5) * 0.65 + ironGlowEnergy * 1.25;
    ironGlowEnergy = Math.max(0.32, ironGlowEnergy - dt * 0.7);
    ironBurstLight.intensity = Math.max(0, (ironGlowEnergy - 0.35) * 10.0);
    iceUniforms.uIronGlow.value = ironGlowEnergy;

    if (Math.random() < dt * 32) {
      tmpPos.set(stageCenter.x + (Math.random() - 0.5) * 0.45, 1.30, stageCenter.z + (Math.random() - 0.5) * 0.45);
      tmpVel.set((Math.random() - 0.5) * 0.85, 2.0 + Math.random() * 1.8, (Math.random() - 0.5) * 0.85);
      spawnIronSpark(tmpPos, tmpVel, cFieryAmber, 0.9, 6.2, 0);
    }

    // 冰面观众保持静态稳立观演（不跳动），仅保留小孩儿手中仙女棒的细腻火花
    cheerBoost = Math.max(0, cheerBoost - dt * 0.52);
    for (let i = 0; i < spectators.length; i++) {
      const sp = spectators[i];
      sp.group.position.y = sp.baseY;
      if (sp.isChild && sp.propType === 0 && sp.sparklerTip && Math.random() < dt * 16) {
        sp.sparklerTip.getWorldPosition(tmpWorld);
        tmpVel.set((Math.random() - 0.5) * 1.4, 0.7 + Math.random() * 1.0, (Math.random() - 0.5) * 1.4);
        spawnIronSpark(tmpWorld, tmpVel, cWhiteGold, 0.35 + Math.random() * 0.25, 5.2, 0);
      }
    }

    // 双凤空中常驻盘旋 + 凤尾持续撒出璀璨烟花星雨与尾迹迷你礼花（不受打铁花频率开关隐藏，永远在开阔夜空可见！）
    phoenixRig.group.visible = true;
    phoenixRig2.group.visible = true;
    {
      const animatePhoenix = (rig, posNow, posNext, ang, flapSpeed, bankAmp, timeOffset) => {
        rig.group.position.copy(posNow);
        rig.group.lookAt(posNext);
        // 用局部四元数做平滑压坡侧倾，彻底避免欧拉角翻转
        bankQuat.setFromAxisAngle(bankAxisZ, Math.cos(ang) * bankAmp);
        rig.group.quaternion.multiply(bankQuat);

        const tWing = elapsed * flapSpeed + timeOffset;
        const innerFlap = Math.sin(tWing) * 0.44 + 0.06;
        const outerFlap = Math.sin(tWing - 0.72) * 0.46; // 外翼真实鸟类空气延迟拍打
        rig.leftWing.rotation.z = innerFlap;
        rig.rightWing.rotation.z = -innerFlap;
        if (rig.leftOuterWing && rig.rightOuterWing) {
          rig.leftOuterWing.rotation.z = outerFlap;
          rig.rightOuterWing.rotation.z = -outerFlap;
        }
        if (rig.headGroup) {
          rig.headGroup.rotation.x = Math.sin(tWing * 0.5) * 0.06;
        }
        // 三段式凤尾长翎水波传导摆动
        for (const tp of rig.tailPlumes) {
          if (tp.segs) {
            tp.segs.forEach((seg, si) => {
              seg.rotation.x = Math.sin(elapsed * 4.8 - tp.phase - si * 0.68) * (0.14 + si * 0.08);
              seg.rotation.y = (si === 0 ? tp.baseYaw : 0) + Math.cos(elapsed * 3.4 + tp.phase - si * 0.55) * (0.08 + si * 0.05);
            });
          } else if (tp.pivot) {
            tp.pivot.rotation.x = Math.sin(elapsed * 5.2 - tp.phase) * 0.22;
            tp.pivot.rotation.y = Math.cos(elapsed * 3.8 + tp.phase) * 0.14;
          }
        }
        rig.group.updateMatrixWorld(true);
      };

      const spawnTailMiniFirework = (origin, palette) => {
        const count = 26;
        for (let k = 0; k < count; k++) {
          const az = Math.random() * Math.PI * 2;
          const elev = (Math.random() - 0.35) * Math.PI;
          const sp = 2.4 + Math.random() * 3.2;
          tmpVel.set(
            Math.cos(az) * Math.cos(elev) * sp,
            Math.sin(elev) * sp + 0.6,
            Math.sin(az) * Math.cos(elev) * sp * 0.6
          );
          const col = palette[k % palette.length];
          spawnIronSpark(origin, tmpVel, col, 0.85 + Math.random() * 0.55, 8.6, 0);
        }
      };

      // 凤一：炽焰金红火凤凰（高空开阔雪山与树冠上方优雅大 8 字盘旋，绝不被树身遮挡！）
      const ang1 = elapsed * 0.48;
      const calcPos1 = (t, out) => {
        const px = 0.8 + Math.cos(t) * 13.0 + Math.sin(t * 2.0) * 1.8;
        const pz = -13.5 + Math.sin(t) * 4.8;
        const py = 10.0 + Math.sin(t * 2.0) * 1.5 + Math.cos(t) * 0.6;
        return out.set(px, py, pz);
      };
      calcPos1(ang1, prevPhoenixPos);
      calcPos1(ang1 + 0.05, nextPhoenixPos);
      animatePhoenix(phoenixRig, prevPhoenixPos, nextPhoenixPos, ang1, 5.8, 0.28, 0);
      iceUniforms.uPhoenixPos.value.copy(prevPhoenixPos);

      // 从凤一尾羽末端实时撒出璀璨赤金/绯红烟花流光 + 每 0.48 秒尾端绽放迷你烟花星簇！
      const tailSeg1 = phoenixRig.tailPlumes[0]?.segs?.[2];
      if (tailSeg1) {
        tailSeg1.getWorldPosition(tmpTailWorld);
      } else {
        tmpTailWorld.copy(prevPhoenixPos);
      }
      phoenixEmitAcc += dt * 115;
      while (phoenixEmitAcc >= 1) {
        phoenixEmitAcc -= 1;
        tmpPos.copy(tmpTailWorld).add(
          new THREE.Vector3((Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 0.45, (Math.random() - 0.5) * 1.1)
        );
        tmpVel.set((Math.random() - 0.5) * 2.4, -0.55 - Math.random() * 1.65, (Math.random() - 0.5) * 2.0);
        const rCol = Math.random();
        const col = rCol < 0.28 ? cPhoenixRed : rCol < 0.58 ? cMoltenGold : rCol < 0.78 ? cWhiteGold : cPhoenixPink;
        spawnIronSpark(tmpPos, tmpVel, col, 1.35 + Math.random() * 0.75, 8.8, 0);
      }
      phoenixBurstTimer -= dt;
      if (phoenixBurstTimer <= 0) {
        phoenixBurstTimer = 0.46 + Math.random() * 0.24;
        spawnTailMiniFirework(tmpTailWorld, [cWhiteGold, cMoltenGold, cPhoenixRed, cPhoenixPink]);
      }

      // 凤二：冰穹金青仙凤凰（反相位高空优雅交错盘旋，双凤在夜空中成对共舞！）
      const ang2 = elapsed * 0.45 + Math.PI * 0.94;
      const calcPos2 = (t, out) => {
        const px = -1.2 + Math.cos(t) * 14.2 - Math.sin(t * 2.0) * 1.8;
        const pz = -15.8 + Math.sin(t) * 5.2;
        const py = 11.1 + Math.cos(t * 2.0) * 1.4 + Math.sin(t) * 0.6;
        return out.set(px, py, pz);
      };
      calcPos2(ang2, prevPhoenix2Pos);
      calcPos2(ang2 + 0.05, nextPhoenix2Pos);
      animatePhoenix(phoenixRig2, prevPhoenix2Pos, nextPhoenix2Pos, ang2, 5.4, 0.26, 2.2);
      iceUniforms.uPhoenix2Pos.value.copy(prevPhoenix2Pos);

      // 从凤二尾羽末端实时撒出冰青/翡翠/紫金烟花星雨 + 每 0.52 秒尾端绽放冰蓝紫金迷你烟花！
      const tailSeg2 = phoenixRig2.tailPlumes[0]?.segs?.[2];
      if (tailSeg2) {
        tailSeg2.getWorldPosition(tmpTailWorld);
      } else {
        tmpTailWorld.copy(prevPhoenix2Pos);
      }
      phoenix2EmitAcc += dt * 110;
      while (phoenix2EmitAcc >= 1) {
        phoenix2EmitAcc -= 1;
        tmpPos.copy(tmpTailWorld).add(
          new THREE.Vector3((Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 0.45, (Math.random() - 0.5) * 1.1)
        );
        tmpVel.set((Math.random() - 0.5) * 2.3, -0.50 - Math.random() * 1.60, (Math.random() - 0.5) * 1.9);
        const rCol = Math.random();
        const col = rCol < 0.34 ? cCelestialCyan : rCol < 0.62 ? cCelestialMint : rCol < 0.82 ? cWhiteGold : cCelestialViolet;
        spawnIronSpark(tmpPos, tmpVel, col, 1.35 + Math.random() * 0.75, 8.6, 0);
      }
      phoenix2BurstTimer -= dt;
      if (phoenix2BurstTimer <= 0) {
        phoenix2BurstTimer = 0.50 + Math.random() * 0.26;
        spawnTailMiniFirework(tmpTailWorld, [cWhiteGold, cCelestialCyan, cCelestialMint, cCelestialViolet]);
      }
    }

    // 同步更新粒子头 + 3段真实重力弯曲抛物线铁水流光弧（含落冰弹跳裂变火星！）
    let dirty = false;
    for (let i = 0; i < MAX_IRON; i++) {
      const baseV = i * IRON_SEGS * 2;
      if (iLife[i] > 0) {
        dirty = true;
        iLife[i] = Math.max(0, iLife[i] - dt / iMaxLife[i]);
        const i3 = i * 3;
        const px = (iPos[i3] += iVel[i3] * dt);
        const py = (iPos[i3 + 1] += iVel[i3 + 1] * dt);
        const pz = (iPos[i3 + 2] += iVel[i3 + 2] * dt);

        const d = Math.pow(0.978, dt * 60);
        const vx = (iVel[i3] *= d);
        const vy = (iVel[i3 + 1] = iVel[i3 + 1] * d - 6.8 * dt);
        const vz = (iVel[i3 + 2] *= d);

        if (iBounce[i] > 0.5 && py <= 0.14 && vy < 0) {
          iPos[i3 + 1] = 0.14;
          iVel[i3 + 1] = -vy * (0.30 + Math.random() * 0.22);
          iVel[i3] *= 0.72;
          iVel[i3 + 2] *= 0.72;
          iBounce[i] = 0;

          if (Math.random() < 0.38) {
            tmpPos.set(px, 0.16, pz);
            tmpVel.set((Math.random() - 0.5) * 3.8, 1.4 + Math.random() * 2.2, (Math.random() - 0.5) * 3.8);
            spawnIronSpark(tmpPos, tmpVel, cWhiteGold, 0.45 + Math.random() * 0.3, 6.2, 0);
          }
        }

        // 写入 3 段真实重力弯曲抛物线铁水流光丝
        const totalT = 0.175;
        const life = iLife[i];
        const baseA = Math.min(1.0, life * 1.38);
        const curX = iPos[i3];
        const curY = iPos[i3 + 1];
        const curZ = iPos[i3 + 2];
        const curVx = iVel[i3];
        const curVy = iVel[i3 + 1];
        const curVz = iVel[i3 + 2];

        for (let seg = 0; seg < IRON_SEGS; seg++) {
          const t0 = (seg / IRON_SEGS) * totalT;
          const t1 = ((seg + 1) / IRON_SEGS) * totalT;
          const vIdx = baseV + seg * 2;
          const pIdx = vIdx * 3;
          sPos[pIdx] = curX - curVx * t0;
          sPos[pIdx + 1] = Math.max(0.11, curY - curVy * t0 - 0.5 * 6.8 * t0 * t0);
          sPos[pIdx + 2] = curZ - curVz * t0;
          sPos[pIdx + 3] = curX - curVx * t1;
          sPos[pIdx + 4] = Math.max(0.11, curY - curVy * t1 - 0.5 * 6.8 * t1 * t1);
          sPos[pIdx + 5] = curZ - curVz * t1;

          const w0 = seg === 0 ? 0.28 : 0.0;
          const cool = seg === IRON_SEGS - 1 ? 0.45 : 0.78;
          sCol[pIdx] = Math.min(1, iCol[i3] + w0);
          sCol[pIdx + 1] = Math.min(1, iCol[i3 + 1] + w0 * 0.8);
          sCol[pIdx + 2] = Math.min(1, iCol[i3 + 2] + w0 * 0.5);
          sCol[pIdx + 3] = iCol[i3];
          sCol[pIdx + 4] = iCol[i3 + 1] * cool;
          sCol[pIdx + 5] = iCol[i3 + 2] * cool * 0.4;

          sAlpha[vIdx] = baseA * (1.0 - seg / IRON_SEGS);
          sAlpha[vIdx + 1] = baseA * (1.0 - (seg + 1) / IRON_SEGS);
        }
      } else if (sAlpha[baseV] > 0) {
        dirty = true;
        for (let k = 0; k < IRON_SEGS * 2; k++) {
          sAlpha[baseV + k] = 0;
        }
      }
    }

    if (dirty) {
      ironGeo.attributes.position.needsUpdate = true;
      ironGeo.attributes.aColor.needsUpdate = true;
      ironGeo.attributes.aLife.needsUpdate = true;
      ironGeo.attributes.aSize.needsUpdate = true;
      streakGeo.attributes.position.needsUpdate = true;
      streakGeo.attributes.aColor.needsUpdate = true;
      streakGeo.attributes.aAlpha.needsUpdate = true;
    }
  };

  scene.add(root);

  return {
    root,
    stageCenter,
    triggerStrike,
    setConfig,
    getConfig,
    update,
  };
}
