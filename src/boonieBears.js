import * as THREE from 'three';

/**
 * 精致可爱盲盒风 3D 熊大、熊二、光头强雪地圣诞追逐模块：
 * - 程序化细腻绒毛质感贴图 + 格子圣诞围巾贴图 + 红白螺旋拐杖糖贴图
 * - 熊大：高大深棕熊，立体大吻部、浓眉大眼露齿笑、红白毛绒圣诞大弯帽 + 红绿格纹圣诞围巾与金铃铛
 * - 熊二：圆滚滚金棕胖熊，水汪汪大眼、粉腮红憨笑小舌头、发光红鼻头、双铃铛麋鹿角发箍 + 绒边圣诞小红披肩
 * - 光头强：标志性瓜子脸招风耳、八字小胡子惊呼表情、圣诞红白护耳雷锋帽 + 红绒马甲背带裤 + 螺旋大拐杖糖，奔跑时还会回头偷看！
 */

function createFurTexture(baseHex, streakHex) {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = streakHex;
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 240; i++) {
    const x = (i * 53) % s;
    const y = (i * 37) % s;
    ctx.globalAlpha = 0.22 + ((i % 5) * 0.06);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + ((i % 3) - 1) * 2, y + 6 + (i % 5));
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createPlaidScarfTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c81c2e';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = '#157c3a';
  ctx.fillRect(0, 20, s, 26);
  ctx.fillRect(0, 84, s, 26);
  ctx.fillStyle = 'rgba(20, 124, 58, 0.72)';
  ctx.fillRect(22, 0, 26, s);
  ctx.fillRect(84, 0, 26, s);
  ctx.fillStyle = '#ffd97a';
  ctx.fillRect(0, 32, s, 4);
  ctx.fillRect(0, 96, s, 4);
  ctx.fillRect(34, 0, 4, s);
  ctx.fillRect(96, 0, 4, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function createCandyStripeTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff9f5';
  ctx.fillRect(0, 0, 64, 128);
  ctx.fillStyle = '#e51936';
  for (let y = -64; y < 192; y += 26) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(64, y + 32);
    ctx.lineTo(64, y + 44);
    ctx.lineTo(0, y + 12);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function buildBoonieBearsChase(scene) {
  const chaseGroup = new THREE.Group();

  const briarTex = createFurTexture('#64371c', '#45220e');
  const brambleTex = createFurTexture('#c8823c', '#985c22');
  const plaidTex = createPlaidScarfTexture();
  const candyTex = createCandyStripeTexture();

  const mats = {
    santaRed: new THREE.MeshStandardMaterial({ color: 0xdc1a30, roughness: 0.44, emissive: 0x44060e, emissiveIntensity: 0.34 }),
    santaGreen: new THREE.MeshStandardMaterial({ color: 0x1aa14a, roughness: 0.48, emissive: 0x073216, emissiveIntensity: 0.28 }),
    plaidScarf: new THREE.MeshStandardMaterial({ map: plaidTex, roughness: 0.72, emissive: 0x260c0e, emissiveIntensity: 0.26 }),
    furWhite: new THREE.MeshStandardMaterial({ color: 0xfffaf4, roughness: 0.62, emissive: 0x4c443c, emissiveIntensity: 0.34 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xf7c948, roughness: 0.22, metalness: 0.88, emissive: 0x5c3c08, emissiveIntensity: 0.32 }),
    eyeBlack: new THREE.MeshStandardMaterial({ color: 0x131118, roughness: 0.08, metalness: 0.1 }),
    eyeWhite: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.16, emissive: 0x6a6a6a, emissiveIntensity: 0.28 }),
    eyeIris: new THREE.MeshStandardMaterial({ color: 0x4b2814, roughness: 0.16 }),
    mouthDark: new THREE.MeshStandardMaterial({ color: 0x56161c, roughness: 0.45 }),
    tonguePink: new THREE.MeshStandardMaterial({ color: 0xff758f, roughness: 0.4, emissive: 0x581828, emissiveIntensity: 0.32 }),
    noseDark: new THREE.MeshStandardMaterial({ color: 0x22140e, roughness: 0.20 }),
    rudolphNose: new THREE.MeshStandardMaterial({ color: 0xff2238, roughness: 0.18, emissive: 0xff1e34, emissiveIntensity: 1.25 }),
    antler: new THREE.MeshStandardMaterial({ color: 0x7a4822, roughness: 0.68, emissive: 0x261406, emissiveIntensity: 0.25 }),
    briarFur: new THREE.MeshStandardMaterial({ map: briarTex, roughness: 0.74, emissive: 0x261206, emissiveIntensity: 0.32 }),
    briarBelly: new THREE.MeshStandardMaterial({ color: 0xd09b69, roughness: 0.68, emissive: 0x3b2614, emissiveIntensity: 0.28 }),
    brambleFur: new THREE.MeshStandardMaterial({ map: brambleTex, roughness: 0.72, emissive: 0x3a200a, emissiveIntensity: 0.34 }),
    brambleBelly: new THREE.MeshStandardMaterial({ color: 0xf6d49f, roughness: 0.64, emissive: 0x4c3a22, emissiveIntensity: 0.30 }),
    cheekPink: new THREE.MeshStandardMaterial({ color: 0xff8ea4, roughness: 0.46, emissive: 0x5c2030, emissiveIntensity: 0.34 }),
    vickSkin: new THREE.MeshStandardMaterial({ color: 0xfbd0af, roughness: 0.48, emissive: 0x4d3120, emissiveIntensity: 0.30 }),
    vickBlue: new THREE.MeshStandardMaterial({ color: 0x2c63ae, roughness: 0.62, emissive: 0x0d203d, emissiveIntensity: 0.28 }),
    vickShirt: new THREE.MeshStandardMaterial({ color: 0xf5ecd8, roughness: 0.65 }),
    bootDark: new THREE.MeshStandardMaterial({ color: 0x362820, roughness: 0.60 }),
    candy: new THREE.MeshStandardMaterial({ map: candyTex, roughness: 0.30, emissive: 0x38181c, emissiveIntensity: 0.28 }),
  };

  /** 构建带精致高光萌眼的眼部组件 */
  function addCuteEyes(parent, y, z, sep, size) {
    [-1, 1].forEach((side) => {
      const scl = new THREE.Mesh(new THREE.SphereGeometry(size, 12, 10), mats.eyeWhite);
      scl.scale.set(0.95, 1.15, 0.72);
      scl.position.set(side * sep, y, z);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(size * 0.62, 10, 8), mats.eyeBlack);
      pupil.position.set(side * sep, y, z + size * 0.46);

      const glint1 = new THREE.Mesh(new THREE.SphereGeometry(size * 0.24, 8, 8), mats.eyeWhite);
      glint1.position.set(side * sep + size * 0.18, y + size * 0.22, z + size * 0.94);

      const glint2 = new THREE.Mesh(new THREE.SphereGeometry(size * 0.13, 6, 6), mats.eyeWhite);
      glint2.position.set(side * sep - size * 0.14, y - size * 0.16, z + size * 0.92);

      parent.add(scl, pupil, glint1, glint2);
    });
  }

  /** 构建高精细可爱风熊大或熊二 */
  function createBear({ isBriar }) {
    const g = new THREE.Group();
    const furMat = isBriar ? mats.briarFur : mats.brambleFur;
    const bellyMat = isBriar ? mats.briarBelly : mats.brambleBelly;

    // 1. 饱满身躯 + 浅色胸腹绒毛 + 萌系小圆尾巴
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.44, 20, 16), furMat);
    torso.scale.set(isBriar ? 0.96 : 1.12, isBriar ? 1.24 : 1.12, isBriar ? 0.92 : 1.02);
    torso.position.set(0, 0.86, 0);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 14), bellyMat);
    belly.scale.set(0.92, 1.12, 0.56);
    belly.position.set(0, 0.82, 0.26);

    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), furMat);
    tail.position.set(0, 0.54, -0.40);

    // 2. 圣诞服饰：熊大红绿格子围巾+金铃铛，熊二毛绒白边小红圣诞披肩+金蝴蝶结
    if (isBriar) {
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.082, 12, 22), mats.plaidScarf);
      scarf.rotation.x = Math.PI * 0.5;
      scarf.position.set(0, 1.26, 0.02);
      const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.36, 0.055), mats.plaidScarf);
      scarfTail.position.set(0.24, 1.08, 0.18);
      scarfTail.rotation.set(0.18, 0, -0.34);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), mats.gold);
      bell.position.set(0, 1.18, 0.34);
      g.add(scarf, scarfTail, bell);
    } else {
      const cape = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.54, 0.38, 18, 1, true), mats.santaRed);
      cape.position.set(0, 1.12, -0.02);
      const capeHem = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.055, 10, 22), mats.furWhite);
      capeHem.rotation.x = Math.PI * 0.5;
      capeHem.position.set(0, 0.94, -0.02);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.068, 10, 20), mats.furWhite);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.set(0, 1.28, 0.02);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), mats.gold);
      bell.position.set(0, 1.21, 0.33);
      g.add(cape, capeHem, collar, bell);
    }

    // 3. 精致熊头（单独做头组，奔跑时自然微摆）
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.56, 0.04);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 16), furMat);
    head.scale.set(1.06, 0.98, 1.0);
    headGroup.add(head);

    // 立体大吻部 + 亮鼻头 + 可爱露齿/吐舌微笑
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 12), bellyMat);
    muzzle.scale.set(1.16, 0.84, 0.96);
    muzzle.position.set(0, -0.08, 0.28);

    const nose = new THREE.Mesh(
      new THREE.SphereGeometry(0.062, 12, 10),
      isBriar ? mats.noseDark : mats.rudolphNose
    );
    nose.scale.set(1.15, 0.85, 0.95);
    nose.position.set(0, -0.01, 0.42);

    const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), mats.mouthDark);
    mouth.scale.set(1.25, 0.65, 0.5);
    mouth.position.set(0, -0.14, 0.36);

    const smileDetail = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 8, 8),
      isBriar ? mats.eyeWhite : mats.tonguePink
    );
    smileDetail.scale.set(isBriar ? 1.45 : 0.9, 0.52, 0.5);
    smileDetail.position.set(0, isBriar ? -0.12 : -0.17, 0.39);
    headGroup.add(muzzle, nose, mouth, smileDetail);

    // 高光大眼 + 表达性格的立体眉毛 + 腮红 + 双层圆耳
    addCuteEyes(headGroup, 0.07, 0.27, 0.115, 0.064);

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), furMat);
      ear.position.set(side * 0.26, 0.26, -0.02);
      const earIn = new THREE.Mesh(new THREE.SphereGeometry(0.060, 10, 8), bellyMat);
      earIn.position.set(side * 0.26, 0.26, 0.045);

      // 熊大英气上扬粗眉，熊二憨萌微垂八字眉
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.085, 4, 8), mats.noseDark);
      brow.rotation.z = Math.PI * 0.5 + (isBriar ? -side * 0.22 : side * 0.24);
      brow.position.set(side * 0.12, 0.16, 0.31);

      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), mats.cheekPink);
      cheek.scale.set(1.25, 0.72, 0.45);
      cheek.position.set(side * 0.22, -0.05, 0.24);

      // 脸颊两侧绒毛小簇
      const fluff = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.11, 6), furMat);
      fluff.position.set(side * 0.34, -0.05, 0.06);
      fluff.rotation.z = -side * 1.25;
      headGroup.add(ear, earIn, brow, cheek, fluff);
    });

    // 圣诞头饰
    if (isBriar) {
      const brim = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.066, 10, 20), mats.furWhite);
      brim.rotation.x = Math.PI * 0.5;
      brim.position.set(0, 0.25, 0.01);
      const hatCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.26, 0),
        new THREE.Vector3(-0.04, 0.52, -0.02),
        new THREE.Vector3(-0.20, 0.68, -0.06),
        new THREE.Vector3(-0.32, 0.58, -0.08),
      ]);
      const hatMesh = new THREE.Mesh(new THREE.TubeGeometry(hatCurve, 12, 0.15, 10, false), mats.santaRed);
      const hp = hatMesh.geometry.attributes.position;
      for (let i = 0; i < hp.count; i++) {
        const y = hp.getY(i);
        const f = THREE.MathUtils.clamp((y - 0.24) / 0.46, 0, 1);
        const s = 1.0 - f * 0.62;
        hp.setX(i, THREE.MathUtils.lerp(-0.26, hp.getX(i), s));
      }
      hatMesh.geometry.computeVertexNormals();
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), mats.furWhite);
      pom.position.set(-0.33, 0.56, -0.08);
      headGroup.add(brim, hatMesh, pom);
    } else {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.036, 10, 20, Math.PI), mats.santaRed);
      band.position.set(0, 0.06, 0.02);
      headGroup.add(band);
      [-1, 1].forEach((side) => {
        const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.040, 0.42, 8), mats.antler);
        horn.position.set(side * 0.17, 0.44, 0.02);
        horn.rotation.z = -side * 0.28;
        const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.18, 6), mats.antler);
        twig.position.set(side * 0.26, 0.52, 0.02);
        twig.rotation.z = -side * 0.85;
        const jingle = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), mats.gold);
        jingle.position.set(side * 0.22, 0.36, 0.06);
        headGroup.add(horn, twig, jingle);
      });
    }

    // 4. 粗壮萌系四肢（带肉垫脚掌）
    const makeLimb = (x, y, z, r, h, isLeg) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, h, 8, 12), furMat);
      mesh.position.y = -h * 0.55;
      pivot.add(mesh);
      if (isLeg) {
        const paw = new THREE.Mesh(new THREE.SphereGeometry(r * 1.15, 10, 8), furMat);
        paw.scale.set(1.0, 0.65, 1.35);
        paw.position.set(0, -h - 0.04, 0.06);
        pivot.add(paw);
      } else {
        const hand = new THREE.Mesh(new THREE.SphereGeometry(r * 1.05, 10, 8), furMat);
        hand.position.set(0, -h - 0.04, 0.02);
        pivot.add(hand);
      }
      return pivot;
    };

    const leftArm = makeLimb(-0.44, 1.14, 0.04, 0.11, 0.28, false);
    const rightArm = makeLimb(0.44, 1.14, 0.04, 0.11, 0.28, false);
    const leftLeg = makeLimb(-0.20, 0.44, 0, 0.125, 0.26, true);
    const rightLeg = makeLimb(0.20, 0.44, 0, 0.125, 0.26, true);

    g.add(torso, belly, tail, headGroup, leftArm, rightArm, leftLeg, rightLeg);
    g.scale.setScalar(isBriar ? 0.98 : 0.94);
    g.userData.figurineName = isBriar ? '熊大' : '熊二';
    g.userData.boonieId = isBriar ? 'xiongda' : 'xionger';
    g.userData.greeting = isBriar
      ? '🐻 熊大：光头强站住！不许动圣诞树上的礼物盒！'
      : '🐻 熊二：熊大等等俺！俺戴着鹿角也要抢圣诞苹果！';
    g.userData.limbs = { leftArm, rightArm, leftLeg, rightLeg, headGroup };
    g.userData.bounceUntil = 0;

    // 隐形宽裕点击热区，奔跑中轻轻一点即可触发专属互动对话
    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 8, 8),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hitSphere.position.y = 0.9;
    g.add(hitSphere);
    return g;
  }

  /** 构建高辨识度精细可爱风圣诞光头强（立体瓜子脸招风耳 + 浓黑翘八字胡露齿惊呼 + 羊羔绒金星雷锋护耳帽 + 红马甲牛仔背带裤 + 蝴蝶结拐杖糖） */
  function createLoggerVick() {
    const g = new THREE.Group();

    // 1. 精致多层圣诞工装穿搭（蓝工装牛仔背带裤 + 红绒滚边圣诞马甲 + 奶油白高领衫 + 红绿格纹飘逸围巾）
    const shirtTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.215, 0.56, 18), mats.vickShirt);
    shirtTorso.position.set(0, 0.80, 0);

    // 圣诞红毛绒马甲（略敞开露出背带裤前胸）
    const vestBody = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.235, 0.46, 18, 1, false, 0.45, Math.PI * 2 - 0.9), mats.santaRed);
    vestBody.position.set(0, 0.82, 0);
    const vestHem = new THREE.Mesh(new THREE.TorusGeometry(0.232, 0.046, 10, 20), mats.furWhite);
    vestHem.rotation.x = Math.PI * 0.5;
    vestHem.position.set(0, 0.58, 0);
    const vestCollar = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.044, 10, 20), mats.furWhite);
    vestCollar.rotation.x = Math.PI * 0.5;
    vestCollar.position.set(0, 1.05, 0);

    // 标志性蓝色牛仔工装背带裤（胸兜 + 双肩背带 + 闪亮金扣 + 圆润工装裤裆）
    const overallsBib = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.30, 0.06), mats.vickBlue);
    overallsBib.position.set(0, 0.78, 0.195);
    const bibPocket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.03), mats.vickBlue);
    bibPocket.position.set(0, 0.75, 0.228);
    const shorts = new THREE.Mesh(new THREE.SphereGeometry(0.245, 16, 14), mats.vickBlue);
    shorts.scale.set(1.04, 0.76, 0.96);
    shorts.position.set(0, 0.50, 0);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.238, 0.028, 8, 20), mats.bootDark);
    belt.rotation.x = Math.PI * 0.5;
    belt.position.set(0, 0.58, 0);
    const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.072, 0.036), mats.gold);
    beltBuckle.position.set(0, 0.58, 0.242);

    [-1, 1].forEach((side) => {
      // 双肩工装背带
      const strapCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.095, 0.90, 0.19),
        new THREE.Vector3(side * 0.12, 1.08, 0.08),
        new THREE.Vector3(side * 0.11, 1.06, -0.10),
        new THREE.Vector3(side * 0.095, 0.72, -0.20),
      ]);
      const strap = new THREE.Mesh(new THREE.TubeGeometry(strapCurve, 14, 0.022, 6, false), mats.vickBlue);
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.030, 10, 8), mats.gold);
      btn.position.set(side * 0.092, 0.89, 0.232);
      g.add(strap, btn);
    });

    // 红绿格纹圣诞围巾 + 飘扬双尾
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.052, 10, 20), mats.plaidScarf);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.set(0, 1.09, 0.01);
    const scarfTail1 = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.34, 0.04), mats.plaidScarf);
    scarfTail1.position.set(-0.15, 0.95, -0.18);
    scarfTail1.rotation.set(-0.55, 0.12, 0.25);
    const scarfTail2 = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.26, 0.035), mats.plaidScarf);
    scarfTail2.position.set(-0.07, 0.97, -0.20);
    scarfTail2.rotation.set(-0.42, -0.1, 0.12);

    // 2. 标志性高辨识度光头强雕塑头（瘦长瓜子脸 + 饱满鼻头 + 双层招风耳 + 浓眉大眼 + 翘八字胡 + 露齿惊呼嘴 + 羊羔绒护耳雷锋帽）
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.44, 0.03);

    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.255, 22, 18), mats.vickSkin);
    cranium.scale.set(0.90, 1.08, 0.94);
    cranium.position.set(0, 0.04, 0);
    // 标志性瘦尖下颌与圆润下巴
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 12), mats.vickSkin);
    jaw.scale.set(0.86, 1.02, 0.90);
    jaw.position.set(0, -0.14, 0.045);
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), mats.vickSkin);
    chin.scale.set(0.82, 0.85, 0.92);
    chin.position.set(0, -0.24, 0.085);

    // 光头强标志性圆润大鼻头（带鼻梁立体过渡）
    const noseBridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.06, 6, 8), mats.vickSkin);
    noseBridge.position.set(0, 0.02, 0.22);
    noseBridge.rotation.x = -0.35;
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.066, 14, 12), mats.cheekPink);
    nose.scale.set(0.94, 0.96, 1.18);
    nose.position.set(0, -0.025, 0.265);

    // 夸张生动露齿惊呼嘴（小白上牙 + 粉舌）
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), mats.mouthDark);
    mouth.scale.set(1.22, 0.92, 0.52);
    mouth.position.set(0, -0.16, 0.225);
    const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.032, 0.03), mats.eyeWhite);
    teeth.position.set(0, -0.128, 0.252);
    const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), mats.tonguePink);
    tongue.position.set(0, -0.19, 0.242);
    headGroup.add(cranium, jaw, chin, noseBridge, nose, mouth, teeth, tongue);

    // 更有神的大眼睛（微张惊呼眼）
    addCuteEyes(headGroup, 0.065, 0.205, 0.095, 0.066);

    [-1, 1].forEach((side) => {
      // 立体双层标志性大招风耳（外耳廓 + 粉润内耳窝）
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), mats.vickSkin);
      ear.scale.set(0.48, 1.12, 0.86);
      ear.position.set(side * 0.245, -0.01, -0.01);
      ear.rotation.y = side * 0.26;
      const earInner = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), mats.cheekPink);
      earInner.scale.set(0.35, 0.92, 0.70);
      earInner.position.set(side * 0.255, -0.01, 0.015);
      earInner.rotation.y = side * 0.26;

      // 浓黑夸张微挑弯眉
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.020, 0.088, 4, 8), mats.eyeBlack);
      brow.rotation.z = Math.PI * 0.5 + side * 0.30;
      brow.position.set(side * 0.098, 0.155, 0.232);

      // 经典浓黑微翘八字胡（两端微微上翘，辨识度瞬间拉满！）
      const stacheCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.015, -0.088, 0.245),
        new THREE.Vector3(side * 0.075, -0.098, 0.245),
        new THREE.Vector3(side * 0.128, -0.082, 0.222),
      ]);
      const stache = new THREE.Mesh(new THREE.TubeGeometry(stacheCurve, 10, 0.020, 8, false), mats.eyeBlack);

      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), mats.cheekPink);
      cheek.scale.set(1.25, 0.72, 0.45);
      cheek.position.set(side * 0.16, -0.055, 0.195);
      headGroup.add(ear, earInner, brow, stache, cheek);
    });

    // 灵魂装备：圣诞红白羊羔绒护耳雷锋帽（饱满绒顶 + 蓬松白绒护额 + 立体五角金星 + 双侧毛球垂绳护耳）
    const capDome = new THREE.Mesh(new THREE.SphereGeometry(0.268, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), mats.santaRed);
    capDome.position.set(0, 0.07, -0.01);
    const capRim = new THREE.Mesh(new THREE.TorusGeometry(0.248, 0.042, 10, 22), mats.furWhite);
    capRim.rotation.x = Math.PI * 0.5;
    capRim.position.set(0, 0.13, -0.01);
    // 蓬松圆角前翻羊羔绒护额
    const frontFur = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.18, 8, 12), mats.furWhite);
    frontFur.rotation.z = Math.PI * 0.5;
    frontFur.scale.set(1.0, 1.0, 0.62);
    frontFur.position.set(0, 0.205, 0.205);
    // 立体金星徽章
    const starBadge = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), mats.gold);
    starBadge.scale.set(1.0, 1.0, 0.45);
    starBadge.position.set(0, 0.205, 0.265);
    const topPom = new THREE.Mesh(new THREE.SphereGeometry(0.074, 12, 10), mats.furWhite);
    topPom.position.set(0, 0.365, -0.02);
    headGroup.add(capDome, capRim, frontFur, starBadge, topPom);

    [-1, 1].forEach((side) => {
      const flap = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.19, 8, 12), mats.santaRed);
      flap.position.set(side * 0.262, 0.01, -0.01);
      flap.rotation.z = side * 0.18;
      const flapTrim = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.16, 6, 10), mats.furWhite);
      flapTrim.position.set(side * 0.275, 0.00, 0.025);
      flapTrim.rotation.z = side * 0.18;
      const flapCord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 6), mats.santaRed);
      flapCord.position.set(side * 0.295, -0.15, 0.0);
      const flapPom = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), mats.furWhite);
      flapPom.position.set(side * 0.30, -0.23, 0.0);
      headGroup.add(flap, flapTrim, flapCord, flapPom);
    });

    // 3. 敏捷四肢（翻毛保暖雪地皮靴 + 白色连指手套）+ 带圣诞蝴蝶结的螺旋大拐杖糖
    const makeLimb = (x, y, z, r, h, mat, withBoot) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, h, 8, 12), mat);
      m.position.y = -h * 0.55;
      pivot.add(m);
      if (withBoot) {
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(r * 1.12, 0.036, 8, 16), mats.furWhite);
        cuff.rotation.x = Math.PI * 0.5;
        cuff.position.y = -h + 0.03;
        const boot = new THREE.Mesh(new THREE.SphereGeometry(r * 1.28, 12, 10), mats.bootDark);
        boot.scale.set(0.98, 0.74, 1.50);
        boot.position.set(0, -h - 0.04, 0.06);
        const sole = new THREE.Mesh(new THREE.BoxGeometry(r * 2.1, 0.032, r * 3.1), mats.gold);
        sole.position.set(0, -h - 0.105, 0.06);
        pivot.add(cuff, boot, sole);
      } else {
        const wristFur = new THREE.Mesh(new THREE.TorusGeometry(r * 1.05, 0.026, 8, 14), mats.furWhite);
        wristFur.rotation.x = Math.PI * 0.5;
        wristFur.position.y = -h + 0.01;
        const glove = new THREE.Mesh(new THREE.SphereGeometry(r * 1.22, 10, 8), mats.furWhite);
        glove.position.set(0, -h - 0.04, 0.02);
        pivot.add(wristFur, glove);
      }
      return pivot;
    };

    const leftArm = makeLimb(-0.27, 1.01, 0, 0.072, 0.27, mats.santaRed, false);
    const rightArm = makeLimb(0.27, 1.01, 0, 0.072, 0.27, mats.santaRed, false);
    const leftLeg = makeLimb(-0.115, 0.50, 0, 0.082, 0.34, mats.vickBlue, true);
    const rightLeg = makeLimb(0.115, 0.50, 0, 0.082, 0.34, mats.vickBlue, true);

    // 红白螺旋圣诞巨型拐杖糖 + 翡翠冬青蝴蝶结
    const canePts = [
      new THREE.Vector3(0, -0.36, 0.06),
      new THREE.Vector3(0, -0.01, 0.32),
      new THREE.Vector3(0, 0.18, 0.42),
      new THREE.Vector3(0, 0.20, 0.54),
      new THREE.Vector3(0, 0.07, 0.58),
    ];
    const caneMesh = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(canePts), 20, 0.036, 10, false),
      mats.candy
    );
    const caneBow = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.018, 8, 14), mats.santaGreen);
    caneBow.position.set(0, 0.05, 0.35);
    const caneBerry = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), mats.santaRed);
    caneBerry.position.set(0, 0.05, 0.38);
    rightArm.add(caneMesh, caneBow, caneBerry);

    g.add(
      shirtTorso, vestBody, vestHem, vestCollar, overallsBib, bibPocket,
      shorts, belt, beltBuckle, collar, scarfTail1, scarfTail2,
      headGroup, leftArm, rightArm, leftLeg, rightLeg
    );
    g.scale.setScalar(0.98);
    g.userData.figurineName = '光头强';
    g.userData.boonieId = 'guangtouqiang';
    g.userData.greeting = '🎅 光头强：熊大熊二别追啦！圣诞节休战一天一起吃苹果吧！';
    g.userData.limbs = { leftArm, rightArm, leftLeg, rightLeg, headGroup };
    g.userData.bounceUntil = 0;

    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.98, 8, 8),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hitSphere.position.y = 0.90;
    g.add(hitSphere);
    return g;
  }

  const vick = createLoggerVick();
  const briar = createBear({ isBriar: true });
  const bramble = createBear({ isBriar: false });
  chaseGroup.add(vick, briar, bramble);

  // 奔跑扬起的雪花小雪团尾迹
  const puffCount = 18;
  const snowPuffs = [];
  const puffGeo = new THREE.SphereGeometry(0.09, 8, 6);
  for (let i = 0; i < puffCount; i++) {
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xeef6ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const m = new THREE.Mesh(puffGeo, pMat);
    chaseGroup.add(m);
    snowPuffs.push({ mesh: m, mat: pMat, offset: i / puffCount });
  }

  scene.add(chaseGroup);

  // 全场雪地大范围自由追逐路线（穿行圣诞树前广场、左右雪人、三座童话小屋门前与树后雪岸，巧妙避开所有建筑、路灯与冰湖，绝不钻地消失！）
  const playgroundWaypoints = [
    new THREE.Vector3(-0.6, 0.08, 6.85),   // 树前正中开阔雪地（巧妙绕开左前大相框，开场即可一眼看见）
    new THREE.Vector3(5.2,  0.08, 7.55),   // 树前右侧宽阔雪场
    new THREE.Vector3(9.0,  0.08, 4.75),   // 绕过右侧路灯与迎宾雪人
    new THREE.Vector3(8.9,  0.08, 0.85),   // 右侧童话小屋前庭
    new THREE.Vector3(7.9,  0.08, -2.75),  // 右侧小屋门廊与麋鹿雪地旁
    new THREE.Vector3(7.5,  0.08, -6.35),  // 绕到右后雪岸
    new THREE.Vector3(3.4,  0.08, -7.45),  // 圣诞树右后雪坡（冰湖前沿安全雪岸）
    new THREE.Vector3(-0.2, 0.08, -6.75),  // 绕过圣诞树背后开心撒欢
    new THREE.Vector3(-4.0, 0.08, -7.45),  // 圣诞树左后雪坡
    new THREE.Vector3(-7.4, 0.08, -7.10),  // 穿行左后第三座木屋前雪原
    new THREE.Vector3(-8.0, 0.08, -2.55),  // 左侧童话小屋门前雪地
    new THREE.Vector3(-8.7, 0.08, 1.35),   // 左侧小屋与漫步麋鹿旁
    new THREE.Vector3(-8.6, 0.08, 4.85),   // 绕过左侧雪人与浪漫长椅外侧
    new THREE.Vector3(-5.1, 0.08, 7.45),   // 树前左侧宽阔雪场回环
  ];
  const chaseCurve = new THREE.CatmullRomCurve3(playgroundWaypoints, true, 'catmullrom', 0.45);
  const upAxis = new THREE.Vector3(0, 1, 0);
  const tmpPt = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();

  // 根据归一化进度 u ∈ [0, 1) 与俏皮横向蛇形偏移获取安全雪地坐标
  const getTrackPos = (u, weavePhase = 0) => {
    const wrapped = ((u % 1) + 1) % 1;
    chaseCurve.getPointAt(wrapped, tmpPt);
    chaseCurve.getTangentAt(wrapped, tmpTan);
    tmpRight.crossVectors(tmpTan, upAxis).normalize();
    const weave = Math.sin(wrapped * Math.PI * 12 + weavePhase) * 0.28;
    return new THREE.Vector3(
      tmpPt.x + tmpRight.x * weave,
      0.08,
      tmpPt.z + tmpRight.z * weave
    );
  };

  const runners = [
    { obj: vick,    lag: 0.0,    strideSpeed: 13.8, strideAmp: 0.94, bob: 0.14, lookBack: true,  weave: 0.0 },
    { obj: briar,   lag: 0.026,  strideSpeed: 10.8, strideAmp: 0.80, bob: 0.12, lookBack: false, weave: 0.7 },
    { obj: bramble, lag: 0.052,  strideSpeed: 10.0, strideAmp: 0.74, bob: 0.16, lookBack: false, weave: 1.5 },
  ];
  // 统一使用 YXZ 欧拉顺序并仅设置水平朝向角，彻底杜绝 lookAt + rotation.z 导致的 180° 倒翻钻地问题
  runners.forEach((r) => {
    r.obj.rotation.order = 'YXZ';
  });

  const update = (dt, elapsed) => {
    // 约 28 秒绕完整座圣诞村雪地一圈，并带有俏皮快慢冲刺节奏
    const leadU = 0.045 + elapsed * 0.036 + Math.sin(elapsed * 0.55) * 0.004;

    for (const r of runners) {
      const u = leadU - r.lag;
      const cur = getTrackPos(u, r.weave);
      const ahead = getTrackPos(u + 0.008, r.weave);
      const hop = Math.abs(Math.sin(elapsed * r.strideSpeed)) * r.bob;

      let clickBounce = 0;
      if (elapsed < r.obj.userData.bounceUntil) {
        const rem = r.obj.userData.bounceUntil - elapsed;
        clickBounce = Math.abs(Math.sin(rem * Math.PI * 3.5)) * 0.55;
      }

      r.obj.position.set(cur.x, cur.y + hop + clickBounce, cur.z);
      const headingYaw = Math.atan2(ahead.x - cur.x, ahead.z - cur.z);
      r.obj.rotation.set(0, headingYaw, 0);

      const s = Math.sin(elapsed * r.strideSpeed) * r.strideAmp;
      const { leftArm, rightArm, leftLeg, rightLeg, headGroup } = r.obj.userData.limbs;
      leftLeg.rotation.x = s;
      rightLeg.rotation.x = -s;
      leftArm.rotation.x = -s * 0.95;
      rightArm.rotation.x = s * 0.95;

      // 光头强奔跑时不时慌张回头偷瞄熊大熊二
      if (headGroup) {
        if (r.lookBack) {
          const glance = Math.pow(Math.max(0, Math.sin(elapsed * 0.95)), 6.0);
          headGroup.rotation.y = glance * 1.15;
          headGroup.rotation.z = Math.sin(elapsed * 6.5) * 0.06;
        } else {
          headGroup.rotation.z = Math.sin(elapsed * 5.2 + r.lag * 40) * 0.07;
        }
      }
    }

    for (let i = 0; i < snowPuffs.length; i++) {
      const sp = snowPuffs[i];
      const owner = runners[i % 3];
      const life = (elapsed * 1.45 + sp.offset * 3.0) % 1.0;
      const u = leadU - owner.lag - life * 0.010;
      const p = getTrackPos(u, owner.weave);
      sp.mesh.position.set(
        p.x + Math.sin(i * 4.1) * 0.25,
        0.14 + life * 0.62,
        p.z + Math.cos(i * 3.7) * 0.25
      );
      sp.mesh.scale.setScalar(0.55 + life * 1.15);
      sp.mat.opacity = Math.sin(life * Math.PI) * 0.45;
    }
  };

  return {
    group: chaseGroup,
    characters: [vick, briar, bramble],
    update,
  };
}
