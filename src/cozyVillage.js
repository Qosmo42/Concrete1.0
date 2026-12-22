import * as THREE from 'three';

/**
 * 温馨卡通童话圣诞村氛围组件：
 * 围绕圣诞树打造暖融融的绘本风冬夜小镇——
 * 1. 3 座发光暖窗姜饼童话小屋（厚厚奶油积雪屋顶 + 温暖壁炉窗光 + 屋门圣诞花环 + 袅袅上升的卡通白烟）
 * 2. 环绕广场 4 盏维多利亚街灯之间的悬链暖黄小彩灯串（营造被灯光温柔环抱的欧洲圣诞集市感）
 * 3. 红白条纹巨型卡通拐杖糖 + 树池周边暖光童话小灯桩
 * 4. 载满礼物的迷你红色圣诞雪橇 & 红鼻子萌系卡通小驯鹿鲁道夫
 */

function createCandyCaneTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff9f4';
  ctx.fillRect(0, 0, 128, 256);

  ctx.fillStyle = '#e81c38';
  for (let y = -128; y < 384; y += 44) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + 64);
    ctx.lineTo(128, y + 86);
    ctx.lineTo(0, y + 22);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2.5);
  return tex;
}

/** 创建一座温馨可爱的童话奶油雪顶小屋（带发光暖窗、冬青门环与烟囱） */
function createCozyCottage(wallHex, roofHex, mats) {
  const house = new THREE.Group();

  const wallMat = new THREE.MeshStandardMaterial({
    color: wallHex,
    roughness: 0.72,
    metalness: 0.02,
    emissive: new THREE.Color(wallHex).multiplyScalar(0.22),
  });

  // 温暖圆润小屋主体
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.9, 2.2), wallMat);
  body.position.y = 0.95;
  house.add(body);

  // 屋檐木梁装饰
  const beam = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.14, 2.34), mats.wood);
  beam.position.y = 1.88;
  house.add(beam);

  // 尖顶人字屋顶 + 厚实可爱的白色奶油积雪盖
  const roofMat = new THREE.MeshStandardMaterial({
    color: roofHex,
    roughness: 0.65,
    emissive: new THREE.Color(roofHex).multiplyScalar(0.18),
  });
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.25, 1.55, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 2.66;
  house.add(roof);

  // 屋顶蓬松白雪
  const snowRoof = new THREE.Mesh(new THREE.ConeGeometry(2.30, 1.38, 4), mats.snowCream);
  snowRoof.rotation.y = Math.PI / 4;
  snowRoof.position.y = 2.78;
  house.add(snowRoof);

  // 屋檐边缘可爱一圈圆鼓鼓奶油雪球边
  for (let i = 0; i < 16; i++) {
    const side = Math.floor(i / 4);
    const f = ((i % 4) + 0.5) / 4 - 0.5;
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), mats.snowCream);
    puff.scale.set(1.2, 0.72, 1.0);
    if (side === 0) puff.position.set(f * 2.8, 1.96, 1.42);
    else if (side === 1) puff.position.set(f * 2.8, 1.96, -1.42);
    else if (side === 2) puff.position.set(1.42, 1.96, f * 2.6);
    else puff.position.set(-1.42, 1.96, f * 2.6);
    house.add(puff);
  }

  // 红砖烟囱（记录烟囱口坐标用于冒出卡通小暖烟）
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.15, 0.42), mats.brick);
  chimney.position.set(0.72, 2.88, -0.35);
  const chimneySnow = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.14, 0.50), mats.snowCream);
  chimneySnow.position.set(0.72, 3.48, -0.35);
  house.add(chimney, chimneySnow);

  // 正面温馨拱形木门 + 小圣诞花环
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.05, 0.12), mats.wood);
  door.position.set(0, 0.525, 1.10);
  const doorKnob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), mats.gold);
  doorKnob.position.set(0.20, 0.52, 1.18);
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.048, 8, 18), mats.holly);
  wreath.position.set(0, 0.72, 1.18);
  const wreathBow = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), mats.berryRed);
  wreathBow.position.set(0, 0.56, 1.21);
  house.add(door, doorKnob, wreath, wreathBow);

  // 透出暖融融壁炉光的蜂蜜黄窗户（正面两扇 + 侧面两扇 + 阁楼圆窗）
  const addWarmWindow = (x, y, z, rotY = 0, isRound = false) => {
    const winGroup = new THREE.Group();
    winGroup.position.set(x, y, z);
    winGroup.rotation.y = rotY;

    if (isRound) {
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.045, 8, 18), mats.wood);
      const pane = new THREE.Mesh(new THREE.CircleGeometry(0.24, 18), mats.warmWindow);
      const barH = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.035, 0.04), mats.wood);
      const barV = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.48, 0.04), mats.wood);
      winGroup.add(pane, frame, barH, barV);
    } else {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.62), mats.warmWindow);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.72, 0.06), mats.wood);
      frame.position.z = -0.035;
      const barH = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.04, 0.05), mats.wood);
      const barV = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.66, 0.05), mats.wood);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.09, 0.16), mats.snowCream);
      sill.position.set(0, -0.35, 0.04);
      winGroup.add(frame, pane, barH, barV, sill);
    }
    house.add(winGroup);
  };

  addWarmWindow(-0.78, 0.96, 1.13, 0, false);
  addWarmWindow(0.78, 0.96, 1.13, 0, false);
  addWarmWindow(0, 2.24, 0.95, 0, true);
  addWarmWindow(-1.33, 0.96, 0.0, -Math.PI / 2, false);
  addWarmWindow(1.33, 0.96, 0.0, Math.PI / 2, false);

  // 门前微暖小壁灯
  const porchGlow = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), mats.warmWindow);
  porchGlow.position.set(0, 1.24, 1.20);
  house.add(porchGlow);

  return { house, chimneyOffset: new THREE.Vector3(0.72, 3.55, -0.35) };
}

/** 创建一根萌系红白条纹巨型卡通拐杖糖 */
function createCandyCane(candyMat) {
  const pts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 1.05, 0),
    new THREE.Vector3(0.03, 1.32, 0),
    new THREE.Vector3(0.18, 1.46, 0),
    new THREE.Vector3(0.36, 1.42, 0),
    new THREE.Vector3(0.42, 1.24, 0),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 28, 0.095, 12, false);
  const cane = new THREE.Mesh(geo, candyMat);
  // 两端圆帽
  const cap1 = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), candyMat);
  cap1.position.copy(pts[pts.length - 1]);
  cane.add(cap1);
  return cane;
}

/** 创建载满礼盒的卡通圣诞雪橇 + 萌系红鼻子小驯鹿鲁道夫 */
function createSleighAndReindeer(mats) {
  const sceneGroup = new THREE.Group();

  // 1. 精致红金卡通雪橇
  const sleigh = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.48, 0.76), mats.berryRed);
  body.position.set(0, 0.44, 0);
  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.78), mats.berryRed);
  backrest.position.set(-0.52, 0.76, 0);
  backrest.rotation.z = 0.24;
  const trimTop = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.08, 0.82), mats.gold);
  trimTop.position.set(0, 0.69, 0);
  sleigh.add(body, backrest, trimTop);

  // 左右弯曲金色雪橇滑板
  [-0.36, 0.36].forEach((zOff) => {
    const runnerPts = [
      new THREE.Vector3(-0.72, 0.06, zOff),
      new THREE.Vector3(0.55, 0.06, zOff),
      new THREE.Vector3(0.82, 0.22, zOff),
      new THREE.Vector3(0.86, 0.42, zOff),
    ];
    const rGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(runnerPts), 20, 0.036, 8, false);
    const runner = new THREE.Mesh(rGeo, mats.gold);
    sleigh.add(runner);

    [-0.32, 0.32].forEach((xOff) => {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.26, 6), mats.gold);
      strut.position.set(xOff, 0.19, zOff);
      sleigh.add(strut);
    });
  });

  // 雪橇上装满可爱迷你礼盒
  const g1 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.36), mats.holly);
  g1.position.set(-0.18, 0.82, 0.08);
  g1.rotation.y = 0.25;
  const g2 = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.28, 0.30), mats.sakura);
  g2.position.set(0.22, 0.78, -0.10);
  g2.rotation.y = -0.35;
  const g3 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.26), mats.gold);
  g3.position.set(0.12, 0.98, 0.12);
  sleigh.add(g1, g2, g3);

  sceneGroup.add(sleigh);

  // 2. 萌系卡通红鼻子小驯鹿鲁道夫（在雪橇前方欢快抬头）
  const deer = new THREE.Group();
  deer.position.set(1.55, 0, 0);

  const dBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.44, 10, 14), mats.deerCaramel);
  dBody.rotation.z = Math.PI / 2;
  dBody.position.set(0, 0.46, 0);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.20, 12, 10), mats.creamFur);
  belly.scale.set(1.4, 0.8, 0.88);
  belly.position.set(0, 0.40, 0);
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), mats.creamFur);
  tail.position.set(-0.40, 0.56, 0);
  deer.add(dBody, belly, tail);

  // 四条可爱小短腿
  [[-0.20, -0.13], [-0.20, 0.13], [0.22, -0.13], [0.22, 0.13]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.36, 8), mats.deerCaramel);
    leg.position.set(lx, 0.18, lz);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.055, 0.06, 8), mats.wood);
    hoof.position.set(lx, 0.03, lz);
    deer.add(leg, hoof);
  });

  // 圆润萌鹿头 + 发光大红鼻 + 奶油鹿角 + 红色圣诞围巾
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.28, 10), mats.deerCaramel);
  neck.position.set(0.32, 0.66, 0);
  neck.rotation.z = -0.22;
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.045, 8, 18), mats.berryRed);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0.31, 0.62, 0);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), mats.deerCaramel);
  head.scale.set(1.18, 0.96, 0.95);
  head.position.set(0.42, 0.88, 0);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), mats.creamFur);
  muzzle.position.set(0.64, 0.84, 0);
  const redNose = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), mats.rudolphNose);
  redNose.position.set(0.75, 0.86, 0);

  // 豆豆眼与高光 + 腮红
  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), mats.eyeBlack);
    eye.position.set(0.56, 0.94, side * 0.14);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), mats.snowCream);
    hl.position.set(0.59, 0.96, side * 0.155);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), mats.sakura);
    cheek.position.set(0.55, 0.84, side * 0.19);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), mats.deerCaramel);
    ear.scale.set(0.6, 0.5, 1.3);
    ear.position.set(0.30, 1.02, side * 0.22);

    // 可爱分叉鹿角
    const antler = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.34, 8), mats.wood);
    antler.position.set(0.38, 1.20, side * 0.12);
    antler.rotation.x = side * 0.32;
    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.16, 6), mats.wood);
    twig.position.set(0.43, 1.24, side * 0.19);
    twig.rotation.set(side * 0.6, 0, -0.45);
    deer.add(eye, hl, cheek, ear, antler, twig);
  });

  deer.add(neck, scarf, head, muzzle, redNose);

  // 为雪橇驯鹿添加宽裕透明点击热区，支持点击摸摸互动冒爱心
  const deerHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.92, 10, 8),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false })
  );
  deerHit.position.set(0.25, 0.72, 0);
  deer.add(deerHit);
  deer.userData.isReindeer = true;
  deer.userData.reindeerName = '红鼻驯鹿·鲁道夫';
  deer.userData.petUntil = 0;
  deer.userData.petCount = 0;

  sceneGroup.add(deer);

  // 金色缰绳连接驯鹿与雪橇
  const reinPts = [
    new THREE.Vector3(0.55, 0.65, 0),
    new THREE.Vector3(1.15, 0.45, 0),
    new THREE.Vector3(1.80, 0.64, 0),
  ];
  const rein = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(reinPts), 14, 0.016, 6, false),
    mats.gold
  );
  sceneGroup.add(rein);

  return { group: sceneGroup, deer };
}

/** 创建可四腿迈步行走的可爱圣诞麋鹿（用于三座童话小屋周边雪地悠闲漫步） */
function createWalkingReindeer(mats, { scale = 1.0, scarfMat = null, redNose = true } = {}) {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';

  // 圆润焦糖身躯 + 奶油肚皮 + 翘起小尾巴（朝向 +Z 行走方向）
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.48, 10, 14), mats.deerCaramel);
  body.rotation.x = Math.PI * 0.5;
  body.position.set(0, 0.50, 0);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.20, 12, 10), mats.creamFur);
  belly.scale.set(0.88, 0.78, 1.42);
  belly.position.set(0, 0.44, 0);
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.58, -0.40);
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), mats.creamFur);
  tail.position.set(0, 0.02, -0.05);
  tailPivot.add(tail);
  g.add(body, belly, tailPivot);

  // 四条独立铰接可迈步行走的小腿（带小蹄子）
  const makeLeg = (x, z) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.40, z);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.36, 8), mats.deerCaramel);
    leg.position.y = -0.18;
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.054, 0.07, 8), mats.wood);
    hoof.position.y = -0.36;
    pivot.add(leg, hoof);
    g.add(pivot);
    return pivot;
  };
  const legFL = makeLeg(-0.13, 0.24);
  const legFR = makeLeg(0.13, 0.24);
  const legBL = makeLeg(-0.13, -0.22);
  const legBR = makeLeg(0.13, -0.22);

  // 颈部 + 喜庆围巾与小金铃铛 + 可抬头低头的萌鹿头
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.62, 0.32);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.145, 0.30, 10), mats.deerCaramel);
  neck.position.set(0, 0.12, 0.04);
  neck.rotation.x = 0.22;
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.045, 8, 18), scarfMat || mats.berryRed);
  scarf.rotation.x = Math.PI * 0.5;
  scarf.position.set(0, 0.06, 0.03);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), mats.gold);
  bell.position.set(0, 0.01, 0.18);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), mats.deerCaramel);
  head.scale.set(0.92, 0.94, 1.18);
  head.position.set(0, 0.30, 0.12);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), mats.creamFur);
  muzzle.position.set(0, 0.27, 0.34);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), redNose ? mats.rudolphNose : mats.eyeBlack);
  nose.position.set(0, 0.29, 0.44);

  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), mats.eyeBlack);
    eye.position.set(side * 0.135, 0.36, 0.25);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), mats.snowCream);
    hl.position.set(side * 0.15, 0.38, 0.275);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), mats.sakura);
    cheek.scale.set(0.75, 0.72, 1.1);
    cheek.position.set(side * 0.165, 0.28, 0.24);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), mats.deerCaramel);
    ear.scale.set(1.25, 0.5, 0.62);
    ear.position.set(side * 0.21, 0.44, 0.02);
    const antler = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.030, 0.34, 8), mats.wood);
    antler.position.set(side * 0.11, 0.62, 0.08);
    antler.rotation.z = -side * 0.30;
    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.020, 0.16, 6), mats.wood);
    twig.position.set(side * 0.18, 0.66, 0.12);
    twig.rotation.set(0.35, 0, -side * 0.65);
    headPivot.add(eye, hl, cheek, ear, antler, twig);
  });

  headPivot.add(neck, scarf, bell, head, muzzle, nose);
  g.add(headPivot);

  // 宽裕透明点击热区，漫步中轻轻一点即可摸摸互动并弹出爱心回馈
  const hitSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 10, 8),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false })
  );
  hitSphere.position.set(0, 0.66, 0.12);
  g.add(hitSphere);

  g.scale.setScalar(scale);
  g.userData.isReindeer = true;
  g.userData.petUntil = 0;
  g.userData.petCount = 0;

  return { group: g, legs: [legFL, legFR, legBL, legBR], headPivot, tailPivot };
}

/** 创建喜庆圣诞丝带礼盒（带十字缎带与顶部蝴蝶结） */
function createFestiveGiftBox(w, h, d, boxMat, ribbonMat) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxMat);
  box.position.y = h * 0.5;
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, h + 0.02, d * 0.18), ribbonMat);
  r1.position.y = h * 0.5;
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.18, h + 0.02, d + 0.02), ribbonMat);
  r2.position.y = h * 0.5;
  const bowL = new THREE.Mesh(new THREE.TorusGeometry(w * 0.16, w * 0.045, 6, 12), ribbonMat);
  bowL.position.set(-w * 0.14, h + w * 0.08, 0);
  bowL.rotation.z = 0.45;
  const bowR = new THREE.Mesh(new THREE.TorusGeometry(w * 0.16, w * 0.045, 6, 12), ribbonMat);
  bowR.position.set(w * 0.14, h + w * 0.08, 0);
  bowR.rotation.z = -0.45;
  g.add(box, r1, r2, bowL, bowR);
  return g;
}

/** 创建喜庆迎宾圣诞小雪人（红帽、绿围巾、胡萝卜鼻与手提暖光小灯笼） */
function createFestiveSnowman(mats) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 14), mats.snowCream);
  base.position.y = 0.36;
  const mid = new THREE.Mesh(new THREE.SphereGeometry(0.30, 16, 12), mats.snowCream);
  mid.position.y = 0.86;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), mats.snowCream);
  head.position.y = 1.28;

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.055, 8, 18), mats.berryRed);
  scarf.rotation.x = Math.PI * 0.5;
  scarf.position.y = 1.09;
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.04), mats.berryRed);
  scarfTail.position.set(0.18, 0.94, 0.14);
  scarfTail.rotation.z = -0.28;

  const carrot = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.20, 8), mats.gold);
  carrot.rotation.x = Math.PI * 0.5;
  carrot.position.set(0, 1.27, 0.26);

  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), mats.eyeBlack);
    eye.position.set(side * 0.075, 1.33, 0.20);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.44, 6), mats.wood);
    arm.position.set(side * 0.36, 0.92, 0.04);
    arm.rotation.z = -side * 1.05;
    g.add(eye, arm);
  });
  [0.74, 0.88, 0.99].forEach((by) => {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), mats.berryRed);
    btn.position.set(0, by, 0.29);
    g.add(btn);
  });

  // 圣诞红绒帽
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.048, 8, 18), mats.snowCream);
  brim.rotation.x = Math.PI * 0.5;
  brim.position.y = 1.44;
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.38, 12), mats.berryRed);
  hat.position.set(0.04, 1.62, -0.02);
  hat.rotation.z = -0.24;
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), mats.snowCream);
  pom.position.set(0.13, 1.79, -0.04);

  // 手提喜庆暖光小红灯笼
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.10, 10, 8), mats.warmWindow);
  lantern.position.set(0.54, 0.88, 0.12);
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.08, 8), mats.berryRed);
  lanternCap.position.set(0.54, 0.98, 0.12);

  g.add(base, mid, head, scarf, scarfTail, carrot, brim, hat, pom, lantern, lanternCap);
  return g;
}

/**
 * 构建整个温馨卡通童话圣诞村（小屋、暖烟、悬链集市彩灯、拐杖糖、雪橇驯鹿、小灯桩）
 */
export function buildCozyVillage(scene, sharedUniforms) {
  const villageGroup = new THREE.Group();

  const mats = {
    wood: new THREE.MeshStandardMaterial({ color: 0x6b3e24, roughness: 0.78, emissive: 0x1e0e04, emissiveIntensity: 0.24 }),
    brick: new THREE.MeshStandardMaterial({ color: 0x9e3a32, roughness: 0.80, emissive: 0x240a08, emissiveIntensity: 0.22 }),
    snowCream: new THREE.MeshStandardMaterial({ color: 0xfff8f0, roughness: 0.55, emissive: 0x463d38, emissiveIntensity: 0.34 }),
    warmWindow: new THREE.MeshBasicMaterial({ color: 0xffd27a }),
    gold: new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.26, metalness: 0.80, emissive: 0x523406, emissiveIntensity: 0.36 }),
    holly: new THREE.MeshStandardMaterial({ color: 0x1ea84c, roughness: 0.48, emissive: 0x083416, emissiveIntensity: 0.32 }),
    berryRed: new THREE.MeshStandardMaterial({ color: 0xe61e3c, roughness: 0.36, emissive: 0x520814, emissiveIntensity: 0.38 }),
    sakura: new THREE.MeshStandardMaterial({ color: 0xff8cb4, roughness: 0.48, emissive: 0x4e1e30, emissiveIntensity: 0.35 }),
    deerCaramel: new THREE.MeshStandardMaterial({ color: 0xc87f46, roughness: 0.65, emissive: 0x44240c, emissiveIntensity: 0.36 }),
    creamFur: new THREE.MeshStandardMaterial({ color: 0xfff0d8, roughness: 0.58, emissive: 0x483c2c, emissiveIntensity: 0.36 }),
    rudolphNose: new THREE.MeshStandardMaterial({ color: 0xff2238, roughness: 0.2, emissive: 0xff1c32, emissiveIntensity: 1.25 }),
    eyeBlack: new THREE.MeshStandardMaterial({ color: 0x161218, roughness: 0.14 }),
  };

  // 1. 3 座错落分布且全部清晰可见的温馨童话姜饼小屋（三座屋顶烟囱都将配备圣诞老人！）
  const cottageSpecs = [
    { pos: [-10.2, 0.05, -4.4], rotY: 0.68, scale: 1.12, wall: 0xf2c998, roof: 0xb82e3c },
    { pos: [10.6, 0.05, -4.6], rotY: -0.72, scale: 1.08, wall: 0xffd6dc, roof: 0x9b2d42 },
    { pos: [-7.6, 0.08, -11.6], rotY: 0.34, scale: 1.06, wall: 0xe8b57c, roof: 0x1f6246 },
  ];

  const chimneyTips = [];
  const eaveBulbMat = new THREE.MeshBasicMaterial({ color: 0xffdc85 });
  const eaveBulbGeo = new THREE.SphereGeometry(0.052, 6, 6);
  cottageSpecs.forEach((spec) => {
    const { house, chimneyOffset } = createCozyCottage(spec.wall, spec.roof, mats);
    // 给每座童话小屋前屋檐挂上暖金圣诞冰柱小灯串，增强温馨喜庆感
    for (let li = -4; li <= 4; li++) {
      const bulb = new THREE.Mesh(eaveBulbGeo, eaveBulbMat);
      bulb.position.set(li * 0.28, 1.84 - (li % 2 === 0 ? 0.06 : 0.14), 1.38);
      house.add(bulb);
    }
    house.position.set(...spec.pos);
    house.rotation.y = spec.rotY;
    house.scale.setScalar(spec.scale);
    villageGroup.add(house);

    // 换算烟囱口世界坐标
    const worldTip = chimneyOffset.clone().multiplyScalar(spec.scale).applyAxisAngle(new THREE.Vector3(0, 1, 0), spec.rotY).add(house.position);
    chimneyTips.push(worldTip);

    // 小屋门前柔和暖黄微光池（低消耗单点光）
    const hLight = new THREE.PointLight(0xffb454, 4.4, 10.5, 1.5);
    const frontOff = new THREE.Vector3(0, 1.4, 2.3).applyAxisAngle(new THREE.Vector3(0, 1, 0), spec.rotY);
    hLight.position.copy(house.position).add(frontOff);
    villageGroup.add(hLight);

    // 每座小屋门前两侧堆放喜庆红金丝带圣诞礼盒
    const porchGift1 = createFestiveGiftBox(0.46, 0.42, 0.46, mats.berryRed, mats.gold);
    const porchGift2 = createFestiveGiftBox(0.36, 0.34, 0.36, mats.holly, mats.gold);
    const gOff1 = new THREE.Vector3(-1.35, 0.02, 1.65).applyAxisAngle(new THREE.Vector3(0, 1, 0), spec.rotY);
    const gOff2 = new THREE.Vector3(1.25, 0.02, 1.72).applyAxisAngle(new THREE.Vector3(0, 1, 0), spec.rotY);
    porchGift1.position.copy(house.position).add(gOff1);
    porchGift1.rotation.y = spec.rotY + 0.3;
    porchGift2.position.copy(house.position).add(gOff2);
    porchGift2.rotation.y = spec.rotY - 0.4;
    villageGroup.add(porchGift1, porchGift2);
  });

  // 1B. 三座童话小屋周边雪地漫步的 5 只可爱圣诞麋鹿（支持点击摸摸回馈漂浮爱心 + 开心蹭蹭摇尾！）
  const walkingReindeerSpecs = [
    { name: '雪原小麋鹿·糖糖', cx: -10.0, cz: -1.4, rx: 2.3, rz: 1.5, speed: 0.36, phase: 0.2,  scale: 0.96, scarf: mats.berryRed, redNose: true },
    { name: '雪原小麋鹿·团团', cx: -12.6, cz: -5.4, rx: 1.8, rz: 2.2, speed: 0.42, phase: 2.4,  scale: 0.72, scarf: mats.holly,    redNose: false },
    { name: '雪原小麋鹿·暖暖', cx: 10.2,  cz: -1.5, rx: 2.2, rz: 1.4, speed: -0.34, phase: 1.1, scale: 0.95, scarf: mats.holly,    redNose: true },
    { name: '雪原小麋鹿·果果', cx: 12.8,  cz: -5.8, rx: 1.7, rz: 2.1, speed: -0.40, phase: 4.1, scale: 0.74, scarf: mats.gold,     redNose: false },
    { name: '雪原小麋鹿·星宝', cx: -6.4,  cz: -8.6, rx: 2.4, rz: 1.3, speed: 0.32, phase: 3.3,  scale: 0.90, scarf: mats.berryRed, redNose: true },
  ];
  const walkingReindeer = walkingReindeerSpecs.map((spec, idx) => {
    const rig = createWalkingReindeer(mats, { scale: spec.scale, scarfMat: spec.scarf, redNose: spec.redNose });
    rig.group.userData.reindeerName = spec.name;
    villageGroup.add(rig.group);
    return { ...rig, ...spec, idx, walkAngle: spec.phase, nextHeartAt: 0 };
  });

  // 1C. 点击摸摸麋鹿时的 3D 发光漂浮爱心气泡池（三种柔粉/玫红/珊瑚爱心纹理 + 轻盈摇曳飘升）
  const makeHeartTexture = (fillA, fillB, glowRgba) => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const rg = ctx.createRadialGradient(64, 66, 8, 64, 66, 58);
    rg.addColorStop(0, glowRgba);
    rg.addColorStop(1, 'rgba(255, 110, 160, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(64, 66, 58, 0, Math.PI * 2);
    ctx.fill();

    const hg = ctx.createLinearGradient(28, 28, 100, 108);
    hg.addColorStop(0, fillA);
    hg.addColorStop(1, fillB);
    ctx.fillStyle = hg;
    ctx.strokeStyle = 'rgba(255, 245, 250, 0.92)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(64, 102);
    ctx.bezierCurveTo(22, 76, 20, 38, 42, 30);
    ctx.bezierCurveTo(54, 26, 61, 35, 64, 43);
    ctx.bezierCurveTo(67, 35, 74, 26, 86, 30);
    ctx.bezierCurveTo(108, 38, 106, 76, 64, 102);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 可爱果冻高光点
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.beginPath();
    ctx.ellipse(45, 48, 8, 5, -0.45, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  const heartTextures = [
    makeHeartTexture('#ff85b3', '#ff3b77', 'rgba(255, 110, 168, 0.52)'),
    makeHeartTexture('#ff5e8e', '#e81c52', 'rgba(255, 72, 128, 0.50)'),
    makeHeartTexture('#ffb3d1', '#ff6fa0', 'rgba(255, 150, 195, 0.48)'),
  ];
  const heartPool = [];
  for (let i = 0; i < 48; i++) {
    const mat = new THREE.SpriteMaterial({
      map: heartTextures[i % heartTextures.length],
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.visible = false;
    villageGroup.add(sp);
    heartPool.push({
      sprite: sp,
      mat,
      life: 0,
      maxLife: 1.5,
      baseX: 0,
      baseZ: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      swayPhase: 0,
      swayAmp: 0.2,
      baseScale: 0.5,
    });
  }
  let heartCursor = 0;
  const tmpHeartWorld = new THREE.Vector3();

  const spawnPetHearts = (worldPos, count = 12) => {
    for (let i = 0; i < count; i++) {
      const h = heartPool[heartCursor];
      heartCursor = (heartCursor + 1) % heartPool.length;
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const spread = 0.16 + Math.random() * 0.42;
      h.baseX = worldPos.x + Math.cos(ang) * spread;
      h.baseZ = worldPos.z + Math.sin(ang) * spread;
      h.sprite.position.set(h.baseX, worldPos.y + Math.random() * 0.25, h.baseZ);
      h.vx = Math.cos(ang) * (0.28 + Math.random() * 0.45);
      h.vy = 0.95 + Math.random() * 0.85;
      h.vz = Math.sin(ang) * (0.28 + Math.random() * 0.45);
      h.maxLife = 1.25 + Math.random() * 0.75;
      h.life = h.maxLife;
      h.swayPhase = Math.random() * Math.PI * 2;
      h.swayAmp = 0.14 + Math.random() * 0.16;
      h.baseScale = 0.42 + Math.random() * 0.34;
      h.sprite.visible = true;
      h.mat.opacity = 1;
    }
  };

  let sleighNextHeartAt = 0;
  const petReindeer = (reindeerRoot, elapsed) => {
    if (!reindeerRoot) return;
    reindeerRoot.userData.petUntil = elapsed + 2.8;
    reindeerRoot.userData.petCount = (reindeerRoot.userData.petCount || 0) + 1;
    reindeerRoot.updateMatrixWorld(true);
    reindeerRoot.getWorldPosition(tmpHeartWorld);
    tmpHeartWorld.y += 1.05;
    spawnPetHearts(tmpHeartWorld, 13);
  };

  // 烟囱袅袅升起的卡通小白烟球（每根烟囱 6 朵软绵绵白烟循环飘起）
  const smokeGeo = new THREE.SphereGeometry(0.20, 10, 8);
  const smokePuffs = [];
  chimneyTips.forEach((tip, ci) => {
    for (let i = 0; i < 6; i++) {
      const smMat = new THREE.MeshBasicMaterial({
        color: 0xfff4ea,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      const puff = new THREE.Mesh(smokeGeo, smMat);
      villageGroup.add(puff);
      smokePuffs.push({
        mesh: puff,
        mat: smMat,
        origin: tip.clone(),
        phase: i / 6 + ci * 0.27,
      });
    }
  });

  // 2. 广场 4 盏维多利亚街灯之间的悬链暖黄集市彩灯串（温馨环抱广场！）
  const lampRadius = 8.9;
  const lampAngles = [0.68, 2.38, 3.88, 5.48];
  const lampTops = lampAngles.map((a) => new THREE.Vector3(Math.cos(a) * lampRadius, 4.78, Math.sin(a) * lampRadius));

  const cordMat = new THREE.MeshBasicMaterial({ color: 0x1a2234 });
  const festoonBulbGeo = new THREE.SphereGeometry(0.068, 8, 8);
  const festoonColors = [
    new THREE.Color(0xffc966),
    new THREE.Color(0xffb04a),
    new THREE.Color(0xffe09a),
    new THREE.Color(0xff5268),
    new THREE.Color(0x3ce07c),
  ];
  const festoonPositions = [];
  const festoonCols = [];

  for (let i = 0; i < lampTops.length; i++) {
    const p0 = lampTops[i];
    const p1 = lampTops[(i + 1) % lampTops.length];
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    // 向外略微拉弧避开树冠，同时优雅下垂形成圣诞集市悬链弧
    mid.normalize().multiplyScalar(lampRadius * 0.96);
    mid.y = 3.55;

    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p1);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 26, 0.012, 5, false), cordMat);
    villageGroup.add(tube);

    const bulbSteps = 16;
    for (let b = 1; b < bulbSteps; b++) {
      const pt = curve.getPoint(b / bulbSteps);
      pt.y -= 0.06;
      festoonPositions.push(pt);
      festoonCols.push(festoonColors[(i * 7 + b) % festoonColors.length]);
    }
  }

  const festoonMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const festoonMesh = new THREE.InstancedMesh(festoonBulbGeo, festoonMat, festoonPositions.length);
  const dummy = new THREE.Object3D();
  festoonPositions.forEach((pt, idx) => {
    dummy.position.copy(pt);
    dummy.scale.setScalar(1.0);
    dummy.updateMatrix();
    festoonMesh.setMatrixAt(idx, dummy.matrix);
    festoonMesh.setColorAt(idx, festoonCols[idx]);
  });
  festoonMesh.instanceMatrix.needsUpdate = true;
  festoonMesh.instanceColor.needsUpdate = true;
  villageGroup.add(festoonMesh);

  // 2B. 悬链上挂满喜庆三色圣诞三角彩旗（红 / 翡翠绿 / 鎏金）+ 4 盏维多利亚街灯柱挂冬青花环与小红灯笼！
  const flagShape = new THREE.Shape();
  flagShape.moveTo(-0.18, 0);
  flagShape.lineTo(0.18, 0);
  flagShape.lineTo(0, -0.34);
  flagShape.closePath();
  const flagGeo = new THREE.ShapeGeometry(flagShape);
  const flagMats = [
    new THREE.MeshStandardMaterial({ color: 0xe61e3c, emissive: 0x520814, emissiveIntensity: 0.42, roughness: 0.48, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x1ea84c, emissive: 0x083818, emissiveIntensity: 0.36, roughness: 0.5, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0xf6c445, emissive: 0x623e08, emissiveIntensity: 0.45, roughness: 0.32, side: THREE.DoubleSide }),
  ];
  const festiveFlags = [];
  for (let i = 0; i < lampTops.length; i++) {
    const p0 = lampTops[i];
    const p1 = lampTops[(i + 1) % lampTops.length];
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    mid.normalize().multiplyScalar(lampRadius * 0.96);
    mid.y = 3.55;
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p1);
    const flagSteps = 13;
    for (let f = 1; f < flagSteps; f++) {
      const t = f / flagSteps;
      const pt = curve.getPoint(t);
      const tang = curve.getTangent(t);
      const flag = new THREE.Mesh(flagGeo, flagMats[(i * 5 + f) % flagMats.length]);
      flag.position.copy(pt);
      flag.position.y -= 0.02;
      flag.rotation.y = Math.atan2(tang.x, tang.z) + Math.PI * 0.5;
      villageGroup.add(flag);
      festiveFlags.push({ mesh: flag, phase: i * 1.7 + f * 0.55 });
    }

    // 街灯柱上挂冬青圣诞花环 + 红色蝴蝶结 + 双侧发光小红灯笼
    const postPos = new THREE.Vector3(p0.x, 3.35, p0.z);
    const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.075, 8, 18), mats.holly);
    wreath.position.copy(postPos);
    wreath.lookAt(0, 3.35, 0);
    const bow = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), mats.berryRed);
    bow.scale.set(1.5, 0.85, 0.7);
    bow.position.copy(postPos).add(new THREE.Vector3(0, 0.28, 0));
    villageGroup.add(wreath, bow);

    const redLantern = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xff5a3c })
    );
    redLantern.scale.set(0.88, 1.18, 0.88);
    redLantern.position.set(p0.x * 0.95, 4.18, p0.z * 0.95);
    villageGroup.add(redLantern);
  }

  // 2C. 圣诞树底座四周喜庆礼盒堆 + 广场两侧红帽迎宾小雪人（节日氛围感拉满！）
  const treeGiftSpecs = [
    { pos: [-3.55, 0.02, 2.25], w: 0.62, h: 0.52, d: 0.58, bm: mats.berryRed, rm: mats.gold, ry: 0.4 },
    { pos: [-3.15, 0.02, 2.75], w: 0.44, h: 0.38, d: 0.44, bm: mats.holly,    rm: mats.gold, ry: -0.3 },
    { pos: [-3.35, 0.52, 2.40], w: 0.36, h: 0.32, d: 0.36, bm: mats.gold,     rm: mats.berryRed, ry: 0.8 },
    { pos: [3.45,  0.02, 2.45], w: 0.60, h: 0.50, d: 0.56, bm: mats.berryRed, rm: mats.gold, ry: -0.5 },
    { pos: [3.90,  0.02, 2.05], w: 0.46, h: 0.40, d: 0.46, bm: mats.sakura,   rm: mats.gold, ry: 0.6 },
    { pos: [3.62,  0.50, 2.35], w: 0.34, h: 0.30, d: 0.34, bm: mats.holly,    rm: mats.berryRed, ry: -0.2 },
    { pos: [-1.15, 0.02, 3.62], w: 0.52, h: 0.42, d: 0.50, bm: mats.gold,     rm: mats.berryRed, ry: 0.25 },
    { pos: [1.18,  0.02, 3.60], w: 0.54, h: 0.44, d: 0.52, bm: mats.berryRed, rm: mats.gold, ry: -0.35 },
    { pos: [0.0,   0.02, 3.78], w: 0.48, h: 0.38, d: 0.46, bm: mats.holly,    rm: mats.gold, ry: 0.1 },
    { pos: [-4.10, 0.02, -0.85], w: 0.58, h: 0.48, d: 0.54, bm: mats.berryRed, rm: mats.gold, ry: 0.9 },
    { pos: [4.15,  0.02, -1.05], w: 0.56, h: 0.46, d: 0.52, bm: mats.holly,    rm: mats.gold, ry: -0.8 },
  ];
  treeGiftSpecs.forEach((gs) => {
    const gift = createFestiveGiftBox(gs.w, gs.h, gs.d, gs.bm, gs.rm);
    gift.position.set(...gs.pos);
    gift.rotation.y = gs.ry;
    villageGroup.add(gift);
  });

  // 左右两侧喜庆迎宾小雪人
  const snowmanL = createFestiveSnowman(mats);
  snowmanL.position.set(-6.95, 0.02, 2.85);
  snowmanL.rotation.y = 0.72;
  snowmanL.scale.setScalar(1.02);
  const snowmanR = createFestiveSnowman(mats);
  snowmanR.position.set(7.10, 0.02, 2.65);
  snowmanR.rotation.y = -0.78;
  snowmanR.scale.setScalar(0.98);
  villageGroup.add(snowmanL, snowmanR);

  // 3. 广场树池边 12 盏暖橘色童话小灯桩（让树底雪地和凯蒂猫周围泛着温柔暖光！）
  const bollardCount = 12;
  const bollardPostGeo = new THREE.CylinderGeometry(0.045, 0.065, 0.42, 8);
  const bollardCapGeo = new THREE.ConeGeometry(0.11, 0.12, 8);
  const bollardGlassGeo = new THREE.SphereGeometry(0.082, 10, 8);
  const bollardGlowMat = new THREE.MeshBasicMaterial({ color: 0xffcf78 });

  for (let i = 0; i < bollardCount; i++) {
    const a = (i / bollardCount) * Math.PI * 2 + 0.25;
    const r = 4.65;
    const bGroup = new THREE.Group();
    bGroup.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r);
    const post = new THREE.Mesh(bollardPostGeo, mats.wood);
    post.position.y = 0.21;
    const glass = new THREE.Mesh(bollardGlassGeo, bollardGlowMat);
    glass.position.y = 0.46;
    const cap = new THREE.Mesh(bollardCapGeo, mats.berryRed);
    cap.position.y = 0.56;
    bGroup.add(post, glass, cap);
    villageGroup.add(bGroup);
  }

  // 4. 8 根红白螺旋巨型卡通拐杖糖（歪着头插在雪地广场两侧，童趣满满！）
  const candyTex = createCandyCaneTexture();
  const candyMat = new THREE.MeshStandardMaterial({
    map: candyTex,
    roughness: 0.34,
    metalness: 0.06,
    emissive: 0x36181c,
    emissiveIntensity: 0.28,
  });

  const caneSpecs = [
    { pos: [-5.3, 0, 4.4], rotY: 0.5, tilt: 0.16, s: 1.05 },
    { pos: [5.4, 0, 4.2], rotY: 2.6, tilt: -0.14, s: 1.02 },
    { pos: [-6.4, 0, -1.8], rotY: 1.1, tilt: 0.12, s: 0.96 },
    { pos: [6.5, 0, -2.0], rotY: -1.2, tilt: -0.15, s: 0.98 },
    { pos: [-4.6, 0, -6.2], rotY: 0.2, tilt: 0.14, s: 0.92 },
    { pos: [4.8, 0, -6.0], rotY: 2.9, tilt: -0.12, s: 0.94 },
  ];
  caneSpecs.forEach((c) => {
    const cane = createCandyCane(candyMat);
    cane.position.set(...c.pos);
    cane.rotation.set(0, c.rotY, c.tilt);
    cane.scale.setScalar(c.s);
    villageGroup.add(cane);
  });

  // 5. 卡通迷你圣诞雪橇 & 红鼻子萌系驯鹿鲁道夫（摆在树前右侧温暖雪地上！）
  const sleighRig = createSleighAndReindeer(mats);
  sleighRig.group.position.set(4.95, 0.05, 1.55);
  sleighRig.group.rotation.y = -2.28;
  sleighRig.group.scale.setScalar(0.88);
  villageGroup.add(sleighRig.group);

  // 5.5 雪橇旁雪地里掉落的一封浪漫火漆信封（摆在驯鹿鲁道夫右前方明亮雪地上，点击可打开阅读与自定义文字/照片/视频）
  const envGroup = new THREE.Group();
  envGroup.position.set(4.15, 0.13, 3.45);
  envGroup.rotation.set(-0.14, 0.36, 0.04);
  envGroup.scale.setScalar(1.22);

  const envCanvas = document.createElement('canvas');
  envCanvas.width = 256;
  envCanvas.height = 176;
  const ectx = envCanvas.getContext('2d');
  const eg = ectx.createLinearGradient(0, 0, 256, 176);
  eg.addColorStop(0, '#fffaf2');
  eg.addColorStop(1, '#fae3cf');
  ectx.fillStyle = eg;
  ectx.fillRect(0, 0, 256, 176);
  ectx.strokeStyle = '#d99b56';
  ectx.lineWidth = 6;
  ectx.strokeRect(8, 8, 240, 160);
  // 信封折痕三角形
  ectx.strokeStyle = 'rgba(205, 128, 92, 0.62)';
  ectx.lineWidth = 3.5;
  ectx.beginPath();
  ectx.moveTo(10, 12);
  ectx.lineTo(128, 102);
  ectx.lineTo(246, 12);
  ectx.moveTo(10, 164);
  ectx.lineTo(96, 94);
  ectx.moveTo(246, 164);
  ectx.lineTo(160, 94);
  ectx.stroke();
  // 中心浪漫红心火漆印（纯矢量绘制，跨系统一致）
  ectx.fillStyle = '#d61c36';
  ectx.beginPath();
  ectx.arc(128, 96, 24, 0, Math.PI * 2);
  ectx.fill();
  ectx.strokeStyle = '#ffccd4';
  ectx.lineWidth = 2.5;
  ectx.stroke();
  ectx.fillStyle = '#fff3f5';
  ectx.beginPath();
  ectx.moveTo(128, 108);
  ectx.bezierCurveTo(114, 98, 113, 86, 121, 84);
  ectx.bezierCurveTo(125, 83, 127, 86, 128, 89);
  ectx.bezierCurveTo(129, 86, 131, 83, 135, 84);
  ectx.bezierCurveTo(143, 86, 142, 98, 128, 108);
  ectx.fill();
  const envTex = new THREE.CanvasTexture(envCanvas);
  envTex.colorSpace = THREE.SRGBColorSpace;

  const envMat = new THREE.MeshStandardMaterial({
    map: envTex,
    roughness: 0.42,
    emissiveMap: envTex,
    emissive: new THREE.Color(0xffe6d2),
    emissiveIntensity: 0.52,
  });
  const envBody = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.46), [
    mats.snowCream, mats.snowCream, envMat, mats.snowCream, mats.snowCream, mats.snowCream,
  ]);
  const envLight = new THREE.PointLight(0xff9cb4, 1.85, 4.4, 1.5);
  envLight.position.set(0, 0.48, 0);

  // 漂浮在信封上方的柔光矢量情书徽章（避免不同系统 emoji 方框差异）
  const envSpriteCanvas = document.createElement('canvas');
  envSpriteCanvas.width = 128;
  envSpriteCanvas.height = 128;
  const esctx = envSpriteCanvas.getContext('2d');
  const esg = esctx.createRadialGradient(64, 64, 8, 64, 64, 58);
  esg.addColorStop(0, 'rgba(255, 226, 236, 0.96)');
  esg.addColorStop(0.62, 'rgba(255, 126, 166, 0.48)');
  esg.addColorStop(1, 'rgba(255, 126, 166, 0.0)');
  esctx.fillStyle = esg;
  esctx.beginPath();
  esctx.arc(64, 64, 58, 0, Math.PI * 2);
  esctx.fill();
  // 矢量信封轮廓
  esctx.fillStyle = '#fff9f2';
  esctx.strokeStyle = '#d96b86';
  esctx.lineWidth = 3.5;
  esctx.beginPath();
  esctx.roundRect(30, 42, 68, 46, 8);
  esctx.fill();
  esctx.stroke();
  esctx.beginPath();
  esctx.moveTo(32, 45);
  esctx.lineTo(64, 68);
  esctx.lineTo(96, 45);
  esctx.stroke();
  // 矢量红心火漆
  esctx.fillStyle = '#e02448';
  esctx.beginPath();
  esctx.moveTo(64, 77);
  esctx.bezierCurveTo(54, 69, 53, 60, 59, 58);
  esctx.bezierCurveTo(62, 57, 63.5, 60, 64, 62);
  esctx.bezierCurveTo(64.5, 60, 66, 57, 69, 58);
  esctx.bezierCurveTo(75, 60, 74, 69, 64, 77);
  esctx.fill();
  const envSpriteTex = new THREE.CanvasTexture(envSpriteCanvas);
  envSpriteTex.colorSpace = THREE.SRGBColorSpace;
  const envBadge = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: envSpriteTex, transparent: true, depthWrite: false })
  );
  envBadge.position.set(0, 0.72, 0);
  envBadge.scale.set(0.64, 0.64, 1);

  const envHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 10, 8),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false })
  );
  envHit.position.set(0, 0.30, 0);
  envHit.userData.isSleighEnvelope = true;
  envBadge.userData.isSleighEnvelope = true;
  envGroup.add(envBody, envLight, envBadge, envHit);
  villageGroup.add(envGroup);

  // 6. 树前左侧覆雪木长椅 + 精致浪漫手账涂鸦纪念相册（替代原热可可杯，可点击翻页、涂鸦与看照片墙）
  const bench = new THREE.Group();
  bench.position.set(-5.35, 0.04, 1.85);
  bench.rotation.y = 1.08;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.09, 0.50), mats.wood);
  seat.position.y = 0.44;
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.42, 0.08), mats.wood);
  back.position.set(0, 0.72, -0.22);
  back.rotation.x = -0.15;
  const benchSnow = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.07, 0.12), mats.snowCream);
  benchSnow.position.set(0, 0.94, -0.24);
  [-0.62, 0.62].forEach((lx) => {
    const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.44, 0.46), mats.wood);
    leg1.position.set(lx, 0.22, 0);
    bench.add(leg1);
  });

  // 长椅上的 3D 精装皮面浪漫纪念相册
  const albumGroup = new THREE.Group();
  albumGroup.position.set(0.12, 0.525, 0.02);
  albumGroup.rotation.y = -0.22;

  const albumCanvas = document.createElement('canvas');
  albumCanvas.width = 256;
  albumCanvas.height = 192;
  const actx = albumCanvas.getContext('2d');
  const ag = actx.createLinearGradient(0, 0, 256, 192);
  ag.addColorStop(0, '#a61e3e');
  ag.addColorStop(1, '#75132b');
  actx.fillStyle = ag;
  actx.fillRect(0, 0, 256, 192);
  actx.strokeStyle = '#f5cb68';
  actx.lineWidth = 6;
  actx.strokeRect(12, 12, 232, 168);
  actx.font = 'bold 26px "PingFang SC","Songti SC",serif';
  actx.fillStyle = '#ffeab8';
  actx.textAlign = 'center';
  actx.fillText('浪漫纪念册', 128, 86);
  actx.font = '32px "Apple Color Emoji","Segoe UI Emoji",sans-serif';
  actx.fillText('📖 ✨ 💖', 128, 134);
  const albumCoverTex = new THREE.CanvasTexture(albumCanvas);
  albumCoverTex.colorSpace = THREE.SRGBColorSpace;

  const albumCoverMat = new THREE.MeshStandardMaterial({
    map: albumCoverTex,
    roughness: 0.42,
    metalness: 0.15,
    emissiveMap: albumCoverTex,
    emissive: new THREE.Color(0xffd6b0),
    emissiveIntensity: 0.36,
  });
  const albumSpineMat = new THREE.MeshStandardMaterial({ color: 0x6f1126, roughness: 0.5 });
  const albumBook = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.085, 0.40), [
    mats.snowCream, albumSpineMat, albumCoverMat, albumSpineMat, mats.snowCream, mats.snowCream,
  ]);
  const bookmark = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.012, 0.16), mats.gold);
  bookmark.position.set(0.08, 0.01, 0.24);
  bookmark.rotation.y = 0.25;

  const albumLight = new THREE.PointLight(0xffcf84, 1.35, 3.6, 1.6);
  albumLight.position.set(0, 0.48, 0);

  const albumSpriteCanvas = document.createElement('canvas');
  albumSpriteCanvas.width = 128;
  albumSpriteCanvas.height = 128;
  const asctx = albumSpriteCanvas.getContext('2d');
  const asg = asctx.createRadialGradient(64, 64, 8, 64, 64, 58);
  asg.addColorStop(0, 'rgba(255, 240, 200, 0.95)');
  asg.addColorStop(0.65, 'rgba(246, 184, 92, 0.42)');
  asg.addColorStop(1, 'rgba(246, 184, 92, 0.0)');
  asctx.fillStyle = asg;
  asctx.beginPath();
  asctx.arc(64, 64, 58, 0, Math.PI * 2);
  asctx.fill();
  asctx.font = '50px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  asctx.textAlign = 'center';
  asctx.textBaseline = 'middle';
  asctx.fillText('📖', 64, 68);
  const albumSpriteTex = new THREE.CanvasTexture(albumSpriteCanvas);
  albumSpriteTex.colorSpace = THREE.SRGBColorSpace;
  const albumBadge = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: albumSpriteTex, transparent: true, depthWrite: false })
  );
  albumBadge.position.set(0, 0.62, 0);
  albumBadge.scale.set(0.56, 0.56, 1);

  const albumHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 10, 8),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false })
  );
  albumHit.position.set(0, 0.26, 0);
  albumHit.userData.isBenchAlbum = true;
  albumBadge.userData.isBenchAlbum = true;
  albumGroup.add(albumBook, bookmark, albumLight, albumBadge, albumHit);

  bench.add(seat, back, benchSnow, albumGroup);
  villageGroup.add(bench);

  // 7. 树前左侧红框雪地上的「平放掉落大号复古烫金相框」（支持点击上传照片，上传后默认直接大尺寸平铺展示在这里！）
  const groundFrameGroup = new THREE.Group();
  groundFrameGroup.position.set(-3.42, 0.11, 4.84);
  groundFrameGroup.rotation.order = 'YXZ';
  // 直接平放在雪地上（正面朝上 + 略微转向默认镜头方向），自然掉落感强且完全不遮挡后方长椅与凯蒂猫/库洛米！
  groundFrameGroup.rotation.set(-Math.PI * 0.5, 0.26, 0.0);

  const photoW = 2.46;
  const photoH = 1.74;
  const borderT = 0.15;
  const frameW = photoW + borderT * 2;
  const frameH = photoH + borderT * 2;
  const frameDepth = 0.11;
  const frameCenterY = 0;

  // 复古胡桃木外框 + 鎏金内嵌细边 + 暖白卡纸衬垫
  const frameBack = new THREE.Mesh(
    new THREE.BoxGeometry(frameW - 0.04, frameH - 0.04, 0.05),
    mats.wood
  );
  frameBack.position.set(0, frameCenterY, -0.03);

  const railTop = new THREE.Mesh(new THREE.BoxGeometry(frameW, borderT, frameDepth), mats.wood);
  railTop.position.set(0, frameCenterY + (frameH - borderT) * 0.5, 0.01);
  const railBot = new THREE.Mesh(new THREE.BoxGeometry(frameW, borderT, frameDepth), mats.wood);
  railBot.position.set(0, frameCenterY - (frameH - borderT) * 0.5, 0.01);
  const railL = new THREE.Mesh(new THREE.BoxGeometry(borderT, frameH - borderT * 2, frameDepth), mats.wood);
  railL.position.set(-(frameW - borderT) * 0.5, frameCenterY, 0.01);
  const railR = new THREE.Mesh(new THREE.BoxGeometry(borderT, frameH - borderT * 2, frameDepth), mats.wood);
  railR.position.set((frameW - borderT) * 0.5, frameCenterY, 0.01);

  // 四条鎏金装饰内嵌边框
  const gT = 0.038;
  const goldTop = new THREE.Mesh(new THREE.BoxGeometry(photoW + gT * 2, gT, 0.05), mats.gold);
  goldTop.position.set(0, frameCenterY + (photoH + gT) * 0.5, 0.058);
  const goldBot = new THREE.Mesh(new THREE.BoxGeometry(photoW + gT * 2, gT, 0.05), mats.gold);
  goldBot.position.set(0, frameCenterY - (photoH + gT) * 0.5, 0.058);
  const goldL = new THREE.Mesh(new THREE.BoxGeometry(gT, photoH + gT * 2, 0.05), mats.gold);
  goldL.position.set(-(photoW + gT) * 0.5, frameCenterY, 0.058);
  const goldR = new THREE.Mesh(new THREE.BoxGeometry(gT, photoH + gT * 2, 0.05), mats.gold);
  goldR.position.set((photoW + gT) * 0.5, frameCenterY, 0.058);

  // 左上角圣诞冬青叶与小红浆果蝴蝶结装饰
  const cornerHollyL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), mats.holly);
  cornerHollyL.scale.set(1.5, 0.72, 0.5);
  cornerHollyL.position.set(-frameW * 0.44, frameCenterY + frameH * 0.45, 0.085);
  cornerHollyL.rotation.z = 0.45;
  const cornerHollyR = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), mats.holly);
  cornerHollyR.scale.set(1.5, 0.72, 0.5);
  cornerHollyR.position.set(-frameW * 0.34, frameCenterY + frameH * 0.48, 0.085);
  cornerHollyR.rotation.z = -0.32;
  const cornerBerry = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), mats.berryRed);
  cornerBerry.position.set(-frameW * 0.39, frameCenterY + frameH * 0.46, 0.11);

  // 相框顶边一串精致暖金小彩灯，夜色中一眼就能吸引视线
  const frameBulbGeo = new THREE.SphereGeometry(0.044, 8, 8);
  const frameBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe296 });
  for (let bi = -4; bi <= 4; bi++) {
    const bulb = new THREE.Mesh(frameBulbGeo, frameBulbMat);
    bulb.position.set(bi * (frameW * 0.10), frameCenterY + frameH * 0.5 + 0.025, 0.068);
    groundFrameGroup.add(bulb);
  }

  // 高清 1024×716 实时照片画布纹理（默认展示精美提示海报，上传照片后立刻高清呈现！）
  const gfCanvas = document.createElement('canvas');
  gfCanvas.width = 1024;
  gfCanvas.height = 716;
  const gfCtx = gfCanvas.getContext('2d');
  const gfTexture = new THREE.CanvasTexture(gfCanvas);
  gfTexture.colorSpace = THREE.SRGBColorSpace;
  gfTexture.anisotropy = 4;

  const drawDefaultFrameArt = (captionText = '') => {
    const w = gfCanvas.width;
    const h = gfCanvas.height;
    // 典雅深酒红丝绒烫金卡面：在夜空辉光下对比度极高、绝不泛白过曝！
    const grad = gfCtx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#5a1628');
    grad.addColorStop(0.5, '#7c1d34');
    grad.addColorStop(1, '#3e0e1c');
    gfCtx.fillStyle = grad;
    gfCtx.fillRect(0, 0, w, h);

    // 精致双层香槟金装饰框线
    gfCtx.strokeStyle = '#f2c872';
    gfCtx.lineWidth = 8;
    gfCtx.strokeRect(30, 30, w - 60, h - 60);
    gfCtx.strokeStyle = 'rgba(242, 200, 114, 0.45)';
    gfCtx.lineWidth = 3;
    gfCtx.strokeRect(48, 48, w - 96, h - 96);

    // 中央暖金相机图标
    gfCtx.fillStyle = 'rgba(255, 224, 152, 0.14)';
    gfCtx.beginPath();
    gfCtx.arc(w / 2, h * 0.36, 86, 0, Math.PI * 2);
    gfCtx.fill();

    gfCtx.strokeStyle = '#ffe29c';
    gfCtx.lineWidth = 8;
    gfCtx.beginPath();
    gfCtx.roundRect(w / 2 - 64, h * 0.36 - 42, 128, 86, 18);
    gfCtx.stroke();
    gfCtx.beginPath();
    gfCtx.arc(w / 2, h * 0.36 + 2, 24, 0, Math.PI * 2);
    gfCtx.stroke();
    gfCtx.fillStyle = '#ffe29c';
    gfCtx.beginPath();
    gfCtx.roundRect(w / 2 - 22, h * 0.36 - 58, 44, 18, 6);
    gfCtx.fill();

    gfCtx.textAlign = 'center';
    gfCtx.fillStyle = '#fff2d0';
    gfCtx.font = 'bold 54px "PingFang SC","Songti SC",serif';
    gfCtx.fillText('✦ 点击上传圣诞照片 ✦', w / 2, h * 0.63);

    gfCtx.fillStyle = '#ffdba0';
    gfCtx.font = '32px "PingFang SC","Hiragino Sans GB",sans-serif';
    gfCtx.fillText(captionText || '上传后将直接高清展示在雪地相框里', w / 2, h * 0.74);

    gfCtx.fillStyle = 'rgba(255, 226, 168, 0.85)';
    gfCtx.font = 'italic 30px "Snell Roundhand","Georgia",serif';
    gfCtx.fillText('Merry Christmas · Cherished Moment', w / 2, h * 0.85);
    gfTexture.needsUpdate = true;
  };
  drawDefaultFrameArt();

  let frameLoadSeq = 0;
  const setGroundFramePhoto = (photoUrl, caption = '') => {
    const seq = ++frameLoadSeq;
    const cleanUrl = String(photoUrl || '').trim();
    const cleanCap = String(caption || '').trim();
    if (!cleanUrl) {
      drawDefaultFrameArt(cleanCap);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (seq !== frameLoadSeq) return;
      const w = gfCanvas.width;
      const h = gfCanvas.height;
      // 柔和奶油白底衬边 + 保持原始比例高清居中铺满（不拉伸变形！）
      gfCtx.fillStyle = '#fff9f0';
      gfCtx.fillRect(0, 0, w, h);
      const pad = 18;
      const boxW = w - pad * 2;
      const boxH = h - pad * 2;
      const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
      const boxRatio = boxW / boxH;
      let sx = 0;
      let sy = 0;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;
      if (imgRatio > boxRatio) {
        sw = img.naturalHeight * boxRatio;
        sx = (img.naturalWidth - sw) * 0.5;
      } else {
        sh = img.naturalWidth / boxRatio;
        sy = (img.naturalHeight - sh) * 0.5;
      }
      gfCtx.drawImage(img, sx, sy, sw, sh, pad, pad, boxW, boxH);

      // 若用户写了配文，在照片底部优雅叠加半透明暖金字条
      if (cleanCap) {
        const barH = 74;
        const barGrad = gfCtx.createLinearGradient(0, h - pad - barH, 0, h - pad);
        barGrad.addColorStop(0, 'rgba(18, 12, 24, 0.0)');
        barGrad.addColorStop(0.35, 'rgba(18, 12, 24, 0.58)');
        barGrad.addColorStop(1, 'rgba(18, 12, 24, 0.78)');
        gfCtx.fillStyle = barGrad;
        gfCtx.fillRect(pad, h - pad - barH, boxW, barH);
        gfCtx.fillStyle = '#fff8e8';
        gfCtx.font = 'bold 34px "PingFang SC","Songti SC",sans-serif';
        gfCtx.textAlign = 'center';
        gfCtx.fillText(cleanCap, w / 2, h - pad - 20);
      }
      gfTexture.needsUpdate = true;
    };
    img.onerror = () => {
      if (seq !== frameLoadSeq) return;
      drawDefaultFrameArt(cleanCap);
    };
    img.src = cleanUrl;
  };

  // 使用 MeshBasicMaterial + 控亮色阶（亮度控制在 Bloom 阈值 0.76 以下），彻底避免辉光泛白，让上传的每一张照片色彩真实锐利清晰可见！
  const photoPlaneMat = new THREE.MeshBasicMaterial({
    map: gfTexture,
    color: new THREE.Color(0xc8c2ba),
    toneMapped: true,
  });
  const photoPlane = new THREE.Mesh(new THREE.PlaneGeometry(photoW, photoH), photoPlaneMat);
  photoPlane.position.set(0, frameCenterY, 0.068);
  photoPlane.userData.isGroundFrame = true;

  // 轻柔暖光点缀木框边缘（低强度不冲淡照片本身色彩）
  const frameLight = new THREE.PointLight(0xffd28e, 0.55, 3.6, 1.8);
  frameLight.position.set(0, frameCenterY + 0.35, 0.95);

  const frameHitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(frameW + 0.16, frameH + 0.16, 0.42),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false })
  );
  frameHitMesh.position.set(0, frameCenterY, 0.08);
  frameHitMesh.userData.isGroundFrame = true;

  groundFrameGroup.add(
    frameBack, railTop, railBot, railL, railR,
    goldTop, goldBot, goldL, goldR,
    cornerHollyL, cornerHollyR, cornerBerry,
    photoPlane, frameLight, frameHitMesh
  );
  villageGroup.add(groundFrameGroup);

  scene.add(villageGroup);

  const reindeerGroups = [sleighRig.deer, ...walkingReindeer.map((rd) => rd.group)];

  return {
    villageGroup,
    chimneyTips,
    sleighEnvelopeMeshes: [envHit, envBadge],
    benchAlbumMeshes: [albumHit, albumBadge],
    groundFrameMeshes: [frameHitMesh, photoPlane],
    setGroundFramePhoto,
    reindeerGroups,
    petReindeer,
    smokePuffs,
    deer: sleighRig.deer,
    festoonMesh,
    update(elapsed, dt = 0.016) {
      // 卡通烟囱暖白烟袅袅升起、柔和膨胀消散
      for (const s of smokePuffs) {
        const life = (elapsed * 0.22 + s.phase) % 1.0;
        s.mesh.position.set(
          s.origin.x + Math.sin(elapsed * 1.1 + s.phase * 9.0) * 0.24 * life,
          s.origin.y + life * 2.15,
          s.origin.z + Math.cos(elapsed * 0.9 + s.phase * 7.0) * 0.18 * life
        );
        const sc = 0.45 + life * 1.45;
        s.mesh.scale.setScalar(sc);
        s.mat.opacity = Math.sin(life * Math.PI) * 0.42;
      }

      // 红鼻子小驯鹿轻快点头晃脑（被摸摸时开心蹦跳并持续冒小爱心！）
      if (sleighRig.deer) {
        const petRem = (sleighRig.deer.userData.petUntil || 0) - elapsed;
        if (petRem > 0) {
          const joy = Math.min(1, petRem / 0.6);
          sleighRig.deer.position.y = Math.abs(Math.sin(elapsed * 11.5)) * 0.18 * joy;
          sleighRig.deer.rotation.z = Math.sin(elapsed * 10.5) * 0.10 * joy;
          sleighRig.deer.rotation.y = Math.sin(elapsed * 7.2) * 0.12 * joy;
          if (elapsed > sleighNextHeartAt) {
            sleighNextHeartAt = elapsed + 0.36;
            sleighRig.deer.getWorldPosition(tmpHeartWorld);
            tmpHeartWorld.y += 1.05;
            spawnPetHearts(tmpHeartWorld, 2);
          }
        } else {
          sleighRig.deer.position.y = Math.sin(elapsed * 2.2) * 0.025;
          sleighRig.deer.rotation.z = Math.sin(elapsed * 1.6) * 0.03;
          sleighRig.deer.rotation.y = 0;
        }
      }

      // 5 只小屋周边漫步麋鹿（被摸摸时减速享受抚摸、开心点头蹭手、飞快摇尾巴并冒出漂浮爱心！）
      for (const rd of walkingReindeer) {
        const petRem = (rd.group.userData.petUntil || 0) - elapsed;
        const isPetted = petRem > 0;
        // 被摸摸时放慢步伐原地享受互动
        const speedMul = isPetted ? 0.18 : 1.0;
        rd.walkAngle += dt * rd.speed * speedMul;

        const th = rd.walkAngle;
        const thNext = th + (rd.speed >= 0 ? 0.06 : -0.06);
        const cx = rd.cx + Math.cos(th) * rd.rx;
        const cz = rd.cz + Math.sin(th) * rd.rz;
        const nx = rd.cx + Math.cos(thNext) * rd.rx;
        const nz = rd.cz + Math.sin(thNext) * rd.rz;

        const stride = Math.sin(elapsed * (isPetted ? 8.8 : 5.2) + rd.idx * 1.4);
        const petHop = isPetted ? Math.abs(Math.sin(elapsed * 11.0 + rd.idx)) * 0.15 * Math.min(1, petRem / 0.5) : 0;
        const hop = Math.abs(stride) * 0.035 + petHop;
        rd.group.position.set(cx, 0.04 + hop, cz);
        rd.group.rotation.set(0, Math.atan2(nx - cx, nz - cz), 0);

        // 四条腿对角交替迈步
        const legAmp = isPetted ? 0.22 : 0.42;
        rd.legs[0].rotation.x = stride * legAmp;
        rd.legs[3].rotation.x = stride * legAmp;
        rd.legs[1].rotation.x = -stride * legAmp;
        rd.legs[2].rotation.x = -stride * legAmp;

        if (isPetted) {
          // 开心蹭手点头 + 撒娇晃脑 + 高频摇尾
          rd.headPivot.rotation.x = 0.12 + Math.sin(elapsed * 12.0) * 0.22;
          rd.headPivot.rotation.y = Math.sin(elapsed * 6.5) * 0.28;
          rd.tailPivot.rotation.y = Math.sin(elapsed * 22.0 + rd.idx) * 0.58;
          if (elapsed > rd.nextHeartAt) {
            rd.nextHeartAt = elapsed + 0.34;
            rd.group.getWorldPosition(tmpHeartWorld);
            tmpHeartWorld.y += 1.05 * rd.scale;
            spawnPetHearts(tmpHeartWorld, 2);
          }
        } else {
          rd.headPivot.rotation.x = Math.sin(elapsed * 1.6 + rd.idx * 2.1) * 0.14;
          rd.headPivot.rotation.y = Math.sin(elapsed * 0.9 + rd.idx) * 0.16;
          rd.tailPivot.rotation.y = Math.sin(elapsed * 7.5 + rd.idx) * 0.25;
        }
      }

      // 更新摸摸麋鹿弹出的 3D 发光漂浮爱心
      for (const h of heartPool) {
        if (h.life <= 0) continue;
        h.life -= dt;
        if (h.life <= 0) {
          h.sprite.visible = false;
          h.mat.opacity = 0;
          continue;
        }
        const progress = 1.0 - h.life / h.maxLife;
        h.baseX += h.vx * dt;
        h.baseZ += h.vz * dt;
        h.vx *= 0.96;
        h.vz *= 0.96;
        const sway = Math.sin(elapsed * 5.2 + h.swayPhase) * h.swayAmp * progress;
        h.sprite.position.x = h.baseX + sway;
        h.sprite.position.y += h.vy * dt * (1.0 - progress * 0.45);
        h.sprite.position.z = h.baseZ;
        // 弹跳出现 -> 舒展飘浮 -> 轻柔消散
        const popScale = progress < 0.16
          ? THREE.MathUtils.lerp(0.2, 1.18, progress / 0.16)
          : progress < 0.32
            ? THREE.MathUtils.lerp(1.18, 1.0, (progress - 0.16) / 0.16)
            : 1.0 + (progress - 0.32) * 0.18;
        h.sprite.scale.setScalar(h.baseScale * popScale);
        h.mat.opacity = progress < 0.14
          ? progress / 0.14
          : Math.max(0, 1.0 - Math.pow((progress - 0.14) / 0.86, 1.7));
      }

      // 节庆彩旗随雪夜微风轻摆
      for (const fl of festiveFlags) {
        fl.mesh.rotation.x = Math.sin(elapsed * 2.4 + fl.phase) * 0.14;
      }

      // 迎宾小雪人轻快左右摇摆
      snowmanL.rotation.z = Math.sin(elapsed * 1.8) * 0.04;
      snowmanR.rotation.z = Math.sin(elapsed * 1.8 + 1.5) * 0.04;

      // 雪地信封与长椅相册徽章轻柔浮动发光
      envBadge.position.y = 0.68 + Math.sin(elapsed * 2.6) * 0.08;
      envLight.intensity = 1.2 + Math.sin(elapsed * 3.1) * 0.35;
      albumBadge.position.y = 0.62 + Math.sin(elapsed * 2.3 + 1.4) * 0.08;
      albumLight.intensity = 1.15 + Math.sin(elapsed * 2.8 + 1.0) * 0.30;
    },
  };
}
