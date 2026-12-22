import * as THREE from 'three';

/**
 * 屋顶烟囱圣诞老人模块（支持三座童话小屋的烟囱同时配置圣诞老人）：
 * - 每座屋顶红砖烟囱上都有 3D 立体圣诞老人背着礼物袋错峰爬烟囱送礼物、爬出欢快挥手
 * - 烟囱口带有暖金魔法微光与飘浮小礼物星光，点击任意一位圣诞老人都可弹出圣诞来信菜单
 */
function createSingleChimneySanta(scene, chimneyTip, options = {}) {
  const { phaseOffset = 0, facingYaw = 0.58, showBadge = true } = options;
  const root = new THREE.Group();
  root.position.copy(chimneyTip);

  const mats = {
    redCoat: new THREE.MeshStandardMaterial({
      color: 0xd9182e,
      roughness: 0.48,
      metalness: 0.05,
      emissive: 0x42060d,
      emissiveIntensity: 0.34,
    }),
    furWhite: new THREE.MeshStandardMaterial({
      color: 0xfffaf4,
      roughness: 0.62,
      emissive: 0x4a423a,
      emissiveIntensity: 0.32,
    }),
    skin: new THREE.MeshStandardMaterial({
      color: 0xffd7bc,
      roughness: 0.52,
      emissive: 0x4c3020,
      emissiveIntensity: 0.28,
    }),
    cheek: new THREE.MeshStandardMaterial({
      color: 0xff8598,
      roughness: 0.45,
      emissive: 0x621c2c,
      emissiveIntensity: 0.35,
    }),
    beltBlack: new THREE.MeshStandardMaterial({ color: 0x1b1a20, roughness: 0.32, metalness: 0.25 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xf6c445, roughness: 0.22, metalness: 0.88, emissive: 0x5c3c08, emissiveIntensity: 0.36 }),
    sack: new THREE.MeshStandardMaterial({ color: 0xa4622e, roughness: 0.82, emissive: 0x2b1508, emissiveIntensity: 0.25 }),
    giftGreen: new THREE.MeshStandardMaterial({ color: 0x1ea652, roughness: 0.4, emissive: 0x093418, emissiveIntensity: 0.3 }),
    giftBlue: new THREE.MeshStandardMaterial({ color: 0x2d74d6, roughness: 0.4, emissive: 0x0b2248, emissiveIntensity: 0.3 }),
  };

  // 圣诞老人本体组（随爬烟囱周期上下平滑移动）
  const santa = new THREE.Group();
  santa.userData.isSanta = true;
  santa.userData.figurineName = '圣诞老人';

  // 靴子与双腿
  const leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.20, 6, 10), mats.redCoat);
  leftLeg.position.set(-0.13, 0.22, 0);
  const rightLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.20, 6, 10), mats.redCoat);
  rightLeg.position.set(0.13, 0.22, 0);
  const leftBoot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mats.beltBlack);
  leftBoot.scale.set(0.95, 0.72, 1.35);
  leftBoot.position.set(-0.13, 0.08, 0.04);
  const rightBoot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mats.beltBlack);
  rightBoot.scale.set(0.95, 0.72, 1.35);
  rightBoot.position.set(0.13, 0.08, 0.04);

  // 圆滚滚红大衣躯干 + 白色绒毛滚边 + 黑皮带金扣
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 14), mats.redCoat);
  torso.scale.set(1.06, 1.12, 0.98);
  torso.position.set(0, 0.62, 0);

  const coatHem = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.068, 10, 20), mats.furWhite);
  coatHem.rotation.x = Math.PI * 0.5;
  coatHem.position.set(0, 0.34, 0);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.042, 8, 22), mats.beltBlack);
  belt.rotation.x = Math.PI * 0.5;
  belt.position.set(0, 0.56, 0);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.05), mats.gold);
  buckle.position.set(0, 0.56, 0.34);

  // 可爱红脸蛋头部 + 大白胡子 + 圣诞红帽
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), mats.skin);
  head.position.set(0, 1.08, 0.02);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), mats.cheek);
  nose.position.set(0, 1.07, 0.25);

  const beard = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), mats.furWhite);
  beard.scale.set(1.05, 1.08, 0.82);
  beard.position.set(0, 0.94, 0.14);

  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), mats.beltBlack);
    eye.position.set(side * 0.085, 1.13, 0.22);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), mats.cheek);
    cheek.scale.set(1.15, 0.75, 0.5);
    cheek.position.set(side * 0.14, 1.04, 0.20);
    const mustache = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), mats.furWhite);
    mustache.scale.set(1.35, 0.65, 0.72);
    mustache.position.set(side * 0.075, 1.01, 0.235);
    mustache.rotation.z = -side * 0.25;
    santa.add(eye, cheek, mustache);
  });

  // 圣诞帽（白绒帽檐 + 微垂尖红帽 + 顶毛球）
  const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 10, 20), mats.furWhite);
  hatBrim.rotation.x = Math.PI * 0.5;
  hatBrim.position.set(0, 1.24, 0.02);
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.44, 14), mats.redCoat);
  hatCone.position.set(0.05, 1.46, -0.02);
  hatCone.rotation.z = -0.26;
  const hatPom = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), mats.furWhite);
  hatPom.position.set(0.16, 1.66, -0.05);

  // 左右手臂（可挥手互动）
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.32, 0.80, 0.02);
  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.22, 6, 10), mats.redCoat);
  leftArm.position.set(-0.08, -0.10, 0.04);
  leftArm.rotation.z = 0.5;
  const leftMitten = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mats.furWhite);
  leftMitten.position.set(-0.18, -0.22, 0.08);
  leftArmPivot.add(leftArm, leftMitten);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.32, 0.80, 0.02);
  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.22, 6, 10), mats.redCoat);
  rightArm.position.set(0.08, -0.06, 0.06);
  rightArm.rotation.z = -0.65;
  const rightMitten = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mats.furWhite);
  rightMitten.position.set(0.18, -0.14, 0.10);
  rightArmPivot.add(rightArm, rightMitten);

  // 背在背后的鼓囊囊礼物大袋子 + 露出来的礼盒角
  const sackGroup = new THREE.Group();
  sackGroup.position.set(-0.18, 0.72, -0.32);
  const sackBody = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), mats.sack);
  sackBody.scale.set(0.95, 1.18, 0.92);
  const sackTie = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.03, 8, 14), mats.gold);
  sackTie.rotation.x = Math.PI * 0.5;
  sackTie.position.y = 0.28;
  const miniGift1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.14), mats.giftGreen);
  miniGift1.position.set(0.06, 0.34, 0.02);
  miniGift1.rotation.z = 0.25;
  const miniGift2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.14), mats.giftBlue);
  miniGift2.position.set(-0.07, 0.33, -0.02);
  miniGift2.rotation.z = -0.3;
  sackGroup.add(sackBody, sackTie, miniGift1, miniGift2);

  santa.add(
    leftLeg, rightLeg, leftBoot, rightBoot,
    torso, coatHem, belt, buckle,
    head, nose, beard, hatBrim, hatCone, hatPom,
    leftArmPivot, rightArmPivot, sackGroup
  );
  // 面向圣诞树与观众方向
  santa.rotation.y = facingYaw;
  santa.scale.setScalar(1.38);
  root.add(santa);

  // 悬浮在圣诞老人头顶上方的可爱金色信封徽章（提示可以点击圣诞老人看信！）
  const badgeCanvas = document.createElement('canvas');
  badgeCanvas.width = 128;
  badgeCanvas.height = 128;
  const bctx = badgeCanvas.getContext('2d');
  const bg = bctx.createRadialGradient(64, 64, 8, 64, 64, 58);
  bg.addColorStop(0, 'rgba(255, 240, 195, 0.96)');
  bg.addColorStop(0.65, 'rgba(255, 198, 112, 0.52)');
  bg.addColorStop(1, 'rgba(255, 198, 112, 0.0)');
  bctx.fillStyle = bg;
  bctx.beginPath();
  bctx.arc(64, 64, 58, 0, Math.PI * 2);
  bctx.fill();
  bctx.font = '56px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  bctx.textAlign = 'center';
  bctx.textBaseline = 'middle';
  bctx.fillText('💌', 64, 68);
  const badgeTex = new THREE.CanvasTexture(badgeCanvas);
  badgeTex.colorSpace = THREE.SRGBColorSpace;
  const letterBadge = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthWrite: false })
  );
  letterBadge.position.set(0, 2.72, 0);
  letterBadge.scale.set(0.82, 0.82, 1);
  letterBadge.userData.isSanta = true;
  letterBadge.visible = showBadge;
  root.add(letterBadge);

  // 烟囱口送礼暖金魔法光点（爬下去送礼物时闪烁升起）
  const chimneyLight = new THREE.PointLight(0xffcb6b, 1.8, 7.5, 1.5);
  chimneyLight.position.set(0, 0.6, 0);
  root.add(chimneyLight);

  // 稍微大一点的透明点击热区（确保圣诞老人爬进烟囱一半时依然轻松好点）
  const hitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(1.35, 10, 8),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false })
  );
  hitProxy.position.set(0, 1.15, 0);
  hitProxy.userData.isSanta = true;
  root.add(hitProxy);

  // 烟囱魔法礼物星尘（爬入送礼时向上飘散）
  const sparkCount = 14;
  const sparks = [];
  const sparkGeo = new THREE.OctahedronGeometry(0.065, 0);
  for (let i = 0; i < sparkCount; i++) {
    const spMat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xffe28a : 0xff9ec4,
      transparent: true,
      opacity: 0.0,
    });
    const m = new THREE.Mesh(sparkGeo, spMat);
    root.add(m);
    sparks.push({ mesh: m, mat: spMat, phase: i / sparkCount, ang: i * 1.9 });
  }

  scene.add(root);

  const update = (dt, elapsed) => {
    // 11 秒循环（多座烟囱通过 phaseOffset 错峰爬进爬出，避免机械同步）
    const tLocal = elapsed + phaseOffset;
    const cycle = tLocal % 11.0;
    let climbY = 0.0;
    let delivering = 0.0;
    let waveAmt = 0.0;

    if (cycle < 3.2) {
      // 在烟囱顶欢快挥手致意
      climbY = 0.08 + Math.sin(cycle * 4.0) * 0.05;
      waveAmt = 1.0;
    } else if (cycle < 5.6) {
      // 顺着烟囱往下爬（双脚轻轻蹬动）
      const p = (cycle - 3.2) / 2.4;
      const ease = p * p * (3 - 2 * p);
      climbY = THREE.MathUtils.lerp(0.08, -1.65, ease);
      delivering = THREE.MathUtils.smoothstep(p, 0.35, 1.0);
    } else if (cycle < 7.6) {
      // 钻进屋里放礼物的神奇时刻（只露出一点帽尖毛球 + 烟囱冒金色礼物星光）
      climbY = -1.65 + Math.sin((cycle - 5.6) * 6.0) * 0.06;
      delivering = 1.0;
    } else if (cycle < 9.8) {
      // 送完礼物爬出烟囱
      const p = (cycle - 7.6) / 2.2;
      const ease = p * p * (3 - 2 * p);
      climbY = THREE.MathUtils.lerp(-1.65, 0.08, ease);
      delivering = 1.0 - ease;
    } else {
      // 拍拍雪花再次挥手
      climbY = 0.08 + Math.sin(cycle * 4.5) * 0.05;
      waveAmt = 1.0;
    }

    santa.position.y = climbY;
    // 爬烟囱时双腿与身体有节奏地扭动
    const isClimbing = (cycle >= 3.2 && cycle < 5.6) || (cycle >= 7.6 && cycle < 9.8);
    if (isClimbing) {
      leftLeg.rotation.x = Math.sin(elapsed * 12.0) * 0.55;
      rightLeg.rotation.x = -Math.sin(elapsed * 12.0) * 0.55;
      santa.rotation.z = Math.sin(elapsed * 10.0) * 0.08;
    } else {
      leftLeg.rotation.x = 0;
      rightLeg.rotation.x = 0;
      santa.rotation.z = Math.sin(elapsed * 2.2) * 0.04;
    }

    rightArmPivot.rotation.z = waveAmt > 0.1
      ? 0.95 + Math.sin(elapsed * 8.5) * 0.42
      : 0.25 + Math.sin(elapsed * 10.0) * 0.25;
    leftArmPivot.rotation.z = -0.25 - Math.sin(elapsed * 6.0) * 0.18;

    // 顶部信封徽章柔和浮动
    letterBadge.position.y = Math.max(0.85, climbY + 2.48) + Math.sin(elapsed * 2.8) * 0.12;
    const badgeScale = 0.84 + Math.sin(elapsed * 3.4) * 0.07;
    letterBadge.scale.set(badgeScale, badgeScale, 1);

    // 烟囱送礼魔法星光
    chimneyLight.intensity = 1.6 + delivering * 3.2 + Math.sin(elapsed * 5.0) * 0.35;
    for (const sp of sparks) {
      const t = (elapsed * 0.55 + sp.phase) % 1.0;
      const r = 0.18 + t * 0.72;
      sp.mesh.position.set(Math.cos(sp.ang + elapsed) * r, 0.25 + t * 1.9, Math.sin(sp.ang + elapsed) * r);
      sp.mesh.rotation.set(elapsed * 2.5, elapsed * 3.1, 0);
      sp.mat.opacity = delivering * Math.sin(t * Math.PI) * 0.92;
    }
  };

  return {
    root,
    interactiveMeshes: showBadge ? [hitProxy, letterBadge] : [hitProxy],
    update,
  };
}

/** 批量在所有童话小屋的烟囱上部署圣诞老人（兼容单个 Vector3 或 Vector3 数组） */
export function buildChimneySanta(scene, chimneyTipsInput) {
  const tips = Array.isArray(chimneyTipsInput) ? chimneyTipsInput : [chimneyTipsInput];
  const facingByIdx = [0.58, -0.62, 0.18];
  const phaseByIdx = [0.0, 3.8, 7.4];
  const instances = tips.map((tip, idx) =>
    createSingleChimneySanta(scene, tip, {
      phaseOffset: phaseByIdx[idx % phaseByIdx.length],
      facingYaw: facingByIdx[idx % facingByIdx.length],
      showBadge: idx === 0,
    })
  );

  return {
    root: instances[0]?.root || new THREE.Group(),
    instances,
    interactiveMeshes: instances.flatMap((inst) => inst.interactiveMeshes),
    update: (dt, elapsed) => {
      for (const inst of instances) inst.update(dt, elapsed);
    },
  };
}
