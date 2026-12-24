import * as THREE from 'three';

/**
 * 轻量对象池动漫喜剧撞飞特效系统（CrashLaunchFX）
 * 适用于电驴 / Motocompo / 全部 6 款摩托车高速撞击弹飞反馈：
 * - triggerImpact(x, y, z, dirX, dirZ)：碰撞点爆发白金冲击环 + 8 颗漫画星芒/菱形火花（~0.45s）
 * - triggerLanding(x, y, z)：着地点弹出 6 团暖奶油色黏土卡通烟尘球（~0.55s）
 * - update(dt, { dizzyActive, headX, headY, headZ })：眩晕期间在头顶环绕 4 颗 5 角漫画金星 + 柔和星轨环
 *
 * 性能与渲染约束：
 * - 空闲时全部子组与根节点 visible = false（0 Draw Call、0 每帧 GC 分配）
 * - 所有特效 Mesh 设置 skipAnimeOutline = true、castShadow = false、receiveShadow = false、frustumCulled = false
 * - 零 document/DOM 依赖，Node ESM 与浏览器 WebGL2 均安全可用
 */

const IMPACT_DURATION = 0.45;
const LANDING_DURATION = 0.55;
const IMPACT_SPARK_COUNT = 8;
const LANDING_PUFF_COUNT = 6;
const DIZZY_STAR_COUNT = 4;

const _tmpNormal = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);

function tagFxMesh(mesh) {
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.userData.skipAnimeOutline = true;
  mesh.userData.keepWorldLayer = true;
  return mesh;
}

/**
 * 创建居中 5 角立体漫画星几何体（低面数 ~60 tris，正反两面轮廓锐利）。
 */
function createComicStarGeometry(outerR = 0.072, innerR = 0.032, depth = 0.02) {
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 创建带柔和上下光照梯度的暖奶油黏土烟尘球几何体（昼夜皆具动漫立体感）。
 */
function createClayPuffGeometry(radius = 0.17) {
  const geo = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const topCol = new THREE.Color(0xfffaf0);
  const botCol = new THREE.Color(0xdfd1bc);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ny = THREE.MathUtils.clamp((pos.getY(i) / radius) * 0.5 + 0.5, 0, 1);
    c.copy(botCol).lerp(topCol, ny);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * 创建漫画冲击火花菱形针片几何体。
 */
function createSparkChipGeometry() {
  const geo = new THREE.OctahedronGeometry(0.065, 0);
  geo.scale(0.48, 1.55, 0.38);
  return geo;
}

export function createCrashLaunchFX(scene) {
  const root = new THREE.Group();
  root.name = 'CrashLaunchFX';
  root.visible = false;
  root.userData.skipAnimeOutline = true;
  root.userData.keepWorldLayer = true;
  if (scene && typeof scene.add === 'function') {
    scene.add(root);
  }

  const ownedGeos = [];
  const ownedMats = [];
  const trackGeo = (g) => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = (m) => {
    ownedMats.push(m);
    return m;
  };

  // =========================================================================
  // 1. 碰撞漫画火花 + 冲击波环（Impact Group）
  // =========================================================================
  const impactGroup = new THREE.Group();
  impactGroup.name = 'CrashImpactFX';
  impactGroup.visible = false;
  root.add(impactGroup);

  const ringGeo = trackGeo(new THREE.RingGeometry(0.54, 0.98, 20));
  const ringMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    })
  );
  const shockRing = tagFxMesh(new THREE.Mesh(ringGeo, ringMat));
  shockRing.name = 'CrashShockRing';
  impactGroup.add(shockRing);

  const flashGeo = trackGeo(new THREE.CircleGeometry(0.46, 14));
  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })
  );
  const impactFlash = tagFxMesh(new THREE.Mesh(flashGeo, flashMat));
  impactFlash.name = 'CrashImpactFlash';
  impactGroup.add(impactFlash);

  const sparkGeo = trackGeo(createSparkChipGeometry());
  const sparkPalette = [0xffe44d, 0xfffdf0, 0xff9d2e, 0xffdf40];
  const sparkMats = sparkPalette.map((hex) =>
    trackMat(
      new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
      })
    )
  );

  const sparks = [];
  const sparkVx = new Float32Array(IMPACT_SPARK_COUNT);
  const sparkVy = new Float32Array(IMPACT_SPARK_COUNT);
  const sparkVz = new Float32Array(IMPACT_SPARK_COUNT);
  const sparkSpin = new Float32Array(IMPACT_SPARK_COUNT);
  const sparkScale = new Float32Array(IMPACT_SPARK_COUNT);
  for (let i = 0; i < IMPACT_SPARK_COUNT; i++) {
    const m = tagFxMesh(new THREE.Mesh(sparkGeo, sparkMats[i % sparkMats.length]));
    m.name = `CrashSpark_${i}`;
    impactGroup.add(m);
    sparks.push(m);
  }

  let impactActive = false;
  let impactTime = 0;

  // =========================================================================
  // 2. 着地黏土卡通烟尘团（Landing Dust Group）
  // =========================================================================
  const landingGroup = new THREE.Group();
  landingGroup.name = 'CrashLandingDustFX';
  landingGroup.visible = false;
  root.add(landingGroup);

  const puffGeo = trackGeo(createClayPuffGeometry(0.17));
  const puffMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    })
  );

  const puffs = [];
  const puffVx = new Float32Array(LANDING_PUFF_COUNT);
  const puffVy = new Float32Array(LANDING_PUFF_COUNT);
  const puffVz = new Float32Array(LANDING_PUFF_COUNT);
  const puffBaseScale = new Float32Array(LANDING_PUFF_COUNT);
  const puffSpin = new Float32Array(LANDING_PUFF_COUNT);
  for (let i = 0; i < LANDING_PUFF_COUNT; i++) {
    const m = tagFxMesh(new THREE.Mesh(puffGeo, puffMat));
    m.name = `CrashDustPuff_${i}`;
    landingGroup.add(m);
    puffs.push(m);
  }

  let landingActive = false;
  let landingTime = 0;

  // =========================================================================
  // 3. 头顶眩晕金星光环（Dizzy Stars Group）
  // =========================================================================
  const dizzyGroup = new THREE.Group();
  dizzyGroup.name = 'CrashDizzyStarsFX';
  dizzyGroup.visible = false;
  root.add(dizzyGroup);

  const dizzyOrbitPivot = new THREE.Group();
  dizzyOrbitPivot.rotation.set(0.22, 0, 0.08);
  dizzyGroup.add(dizzyOrbitPivot);

  const orbitRingGeo = trackGeo(new THREE.TorusGeometry(0.28, 0.0085, 4, 24));
  orbitRingGeo.rotateX(Math.PI / 2);
  const orbitRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffe885,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    })
  );
  const orbitRing = tagFxMesh(new THREE.Mesh(orbitRingGeo, orbitRingMat));
  orbitRing.name = 'CrashDizzyRing';
  dizzyOrbitPivot.add(orbitRing);

  const starGeo = trackGeo(createComicStarGeometry(0.074, 0.032, 0.02));
  const starGoldMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd738,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    })
  );
  const starCreamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff4a8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    })
  );

  const dizzyStars = [];
  for (let i = 0; i < DIZZY_STAR_COUNT; i++) {
    const star = tagFxMesh(new THREE.Mesh(starGeo, i % 2 === 0 ? starGoldMat : starCreamMat));
    star.name = `CrashDizzyStar_${i}`;
    dizzyOrbitPivot.add(star);
    dizzyStars.push(star);
  }

  let dizzyAlpha = 0;
  let dizzyClock = 0;
  let disposed = false;

  // =========================================================================
  // 公共触发与更新接口
  // =========================================================================
  function triggerImpact(x, y, z, dirX = 0, dirZ = 1) {
    if (disposed) return;
    const px = Number.isFinite(x) ? x : 0;
    const py = Number.isFinite(y) ? y : 0.8;
    const pz = Number.isFinite(z) ? z : 0;
    let nx = Number.isFinite(dirX) ? dirX : 0;
    let nz = Number.isFinite(dirZ) ? dirZ : 1;
    const nLen = Math.hypot(nx, nz);
    if (nLen > 1e-4) {
      nx /= nLen;
      nz /= nLen;
    } else {
      nx = 0;
      nz = 1;
    }

    impactGroup.position.set(px, py, pz);
    impactGroup.visible = true;
    root.visible = true;
    impactActive = true;
    impactTime = 0;

    // 冲击环面朝反方向 + 略微抬头，第三人称俯视视角更清晰
    _tmpNormal.set(-nx, 0.38, -nz).normalize();
    shockRing.quaternion.setFromUnitVectors(_zAxis, _tmpNormal);
    shockRing.scale.setScalar(0.26);
    impactFlash.quaternion.copy(shockRing.quaternion);
    impactFlash.scale.setScalar(0.35);
    ringMat.opacity = 0.94;
    flashMat.opacity = 0.85;

    // 切向正交基，使 8 颗漫画火花呈立体星芒炸开
    const tx = -nz;
    const tz = nx;
    for (let i = 0; i < IMPACT_SPARK_COUNT; i++) {
      const a = (i / IMPACT_SPARK_COUNT) * Math.PI * 2 + (i % 2 === 0 ? 0.14 : -0.14);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const speed = 3.2 + (i % 3) * 1.15;
      const outBias = 0.55 + (i % 2) * 0.25;
      const vx = (tx * ca - nx * outBias) * speed;
      const vy = (Math.abs(sa) * 0.82 + 0.32) * speed;
      const vz = (tz * ca - nz * outBias) * speed;

      sparkVx[i] = vx;
      sparkVy[i] = vy;
      sparkVz[i] = vz;
      sparkSpin[i] = (i % 2 === 0 ? 1 : -1) * (9.5 + i * 0.9);
      sparkScale[i] = 0.85 + (i % 3) * 0.22;

      const sp = sparks[i];
      sp.position.set(0, 0, 0);
      sp.rotation.set(a, a * 0.7, 0);
      sp.scale.setScalar(sparkScale[i]);
    }
    for (let i = 0; i < sparkMats.length; i++) sparkMats[i].opacity = 1;
  }

  function triggerLanding(x, y, z) {
    if (disposed) return;
    const px = Number.isFinite(x) ? x : 0;
    const py = Number.isFinite(y) ? y : 0;
    const pz = Number.isFinite(z) ? z : 0;

    landingGroup.position.set(px, py + 0.08, pz);
    landingGroup.visible = true;
    root.visible = true;
    landingActive = true;
    landingTime = 0;
    puffMat.opacity = 0.88;

    for (let i = 0; i < LANDING_PUFF_COUNT; i++) {
      const a = (i / LANDING_PUFF_COUNT) * Math.PI * 2 + (i % 2) * 0.24;
      const radialSpeed = 1.25 + (i % 3) * 0.38;
      puffVx[i] = Math.cos(a) * radialSpeed;
      puffVy[i] = 0.68 + (i % 2) * 0.34;
      puffVz[i] = Math.sin(a) * radialSpeed;
      puffBaseScale[i] = 0.78 + (i % 3) * 0.22;
      puffSpin[i] = (i % 2 === 0 ? 1 : -1) * (2.6 + i * 0.35);

      const pf = puffs[i];
      pf.position.set(Math.cos(a) * 0.14, 0.02, Math.sin(a) * 0.14);
      pf.rotation.set(i * 0.8, a, i * 0.5);
      pf.scale.setScalar(0.45 * puffBaseScale[i]);
    }
  }

  function update(dt, opts = {}) {
    if (disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    const dizzyActive = Boolean(opts && opts.dizzyActive);

    // 1. 更新碰撞火花与冲击环
    if (impactActive) {
      impactTime += step;
      const t = impactTime / IMPACT_DURATION;
      if (t >= 1) {
        impactActive = false;
        impactGroup.visible = false;
      } else {
        const easeOut = 1 - (1 - t) * (1 - t);
        const fade = 1 - THREE.MathUtils.smoothstep(t, 0.35, 1.0);
        shockRing.scale.setScalar(0.26 + easeOut * 1.26);
        ringMat.opacity = 0.94 * (1 - t) * (1 - t * 0.45);
        impactFlash.scale.setScalar(0.35 + easeOut * 0.9);
        flashMat.opacity = Math.max(0, 0.85 * (1 - t * 2.4));

        const drag = Math.exp(-3.4 * step);
        const popScale = t < 0.2 ? 0.55 + (t / 0.2) * 0.65 : 1.2 * (1 - (t - 0.2) / 0.8);
        for (let i = 0; i < IMPACT_SPARK_COUNT; i++) {
          sparkVx[i] *= drag;
          sparkVy[i] = sparkVy[i] * drag - 9.2 * step;
          sparkVz[i] *= drag;
          const sp = sparks[i];
          sp.position.x += sparkVx[i] * step;
          sp.position.y += sparkVy[i] * step;
          sp.position.z += sparkVz[i] * step;
          sp.rotation.x += sparkSpin[i] * step;
          sp.rotation.z += sparkSpin[i] * 0.65 * step;
          sp.scale.setScalar(Math.max(0.01, sparkScale[i] * popScale));
        }
        for (let i = 0; i < sparkMats.length; i++) {
          sparkMats[i].opacity = fade;
        }
      }
    }

    // 2. 更新着地烟尘团
    if (landingActive) {
      landingTime += step;
      const t = landingTime / LANDING_DURATION;
      if (t >= 1) {
        landingActive = false;
        landingGroup.visible = false;
      } else {
        const easeOut = 1 - Math.pow(1 - t, 3);
        const fade = 1 - THREE.MathUtils.smoothstep(t, 0.25, 1.0);
        const drag = Math.exp(-3.6 * step);
        puffMat.opacity = 0.88 * fade;

        for (let i = 0; i < LANDING_PUFF_COUNT; i++) {
          puffVx[i] *= drag;
          puffVy[i] *= Math.exp(-2.2 * step);
          puffVz[i] *= drag;
          const pf = puffs[i];
          pf.position.x += puffVx[i] * step;
          pf.position.y += puffVy[i] * step;
          pf.position.z += puffVz[i] * step;
          pf.rotation.y += puffSpin[i] * step;
          pf.rotation.x += puffSpin[i] * 0.5 * step;
          const s = (0.45 + easeOut * 1.05) * puffBaseScale[i];
          pf.scale.setScalar(s);
        }
      }
    }

    // 3. 更新眩晕漫画金星光环
    const targetDizzy = dizzyActive ? 1 : 0;
    const rate = dizzyActive ? 6.5 : 4.2;
    if (step > 0) {
      dizzyAlpha += (targetDizzy - dizzyAlpha) * Math.min(1, step * rate);
      if (Math.abs(targetDizzy - dizzyAlpha) < 0.005) dizzyAlpha = targetDizzy;
    } else if (dizzyActive && dizzyAlpha === 0) {
      dizzyAlpha = 1;
    }

    const dizzyVisible = dizzyAlpha > 0.004;
    dizzyGroup.visible = dizzyVisible;
    if (dizzyVisible) {
      const hx = Number.isFinite(opts?.headX) ? opts.headX : dizzyGroup.position.x;
      const hy = Number.isFinite(opts?.headY) ? opts.headY : dizzyGroup.position.y - 0.3;
      const hz = Number.isFinite(opts?.headZ) ? opts.headZ : dizzyGroup.position.z;
      dizzyGroup.position.set(hx, hy + 0.3, hz);

      dizzyClock += step;
      dizzyOrbitPivot.rotation.z = Math.sin(dizzyClock * 2.4) * 0.12;
      const ringRadius = 0.28 * (0.7 + 0.3 * dizzyAlpha);
      orbitRing.scale.setScalar(0.7 + 0.3 * dizzyAlpha);
      orbitRingMat.opacity = 0.48 * dizzyAlpha;
      starGoldMat.opacity = 0.96 * dizzyAlpha;
      starCreamMat.opacity = 0.96 * dizzyAlpha;

      const baseScale = 0.55 + 0.45 * dizzyAlpha;
      for (let i = 0; i < DIZZY_STAR_COUNT; i++) {
        const angle = dizzyClock * 3.8 + (i / DIZZY_STAR_COUNT) * Math.PI * 2;
        const bob = Math.sin(dizzyClock * 5.6 + i * 1.57) * 0.036;
        const pulse = baseScale * (0.9 + 0.14 * Math.sin(dizzyClock * 7.2 + i * 1.9));
        const star = dizzyStars[i];
        star.position.set(Math.cos(angle) * ringRadius, bob, Math.sin(angle) * ringRadius);
        star.rotation.set(0, -angle + dizzyClock * 2.4, Math.sin(dizzyClock * 4.0 + i) * 0.22);
        star.scale.setScalar(pulse);
      }
    }

    root.visible = impactActive || landingActive || dizzyVisible;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    impactActive = false;
    landingActive = false;
    dizzyAlpha = 0;
    root.visible = false;
    if (root.parent) root.parent.remove(root);
    for (let i = 0; i < ownedGeos.length; i++) ownedGeos[i].dispose();
    for (let i = 0; i < ownedMats.length; i++) ownedMats[i].dispose();
    ownedGeos.length = 0;
    ownedMats.length = 0;
  }

  return {
    group: root,
    triggerImpact,
    triggerLanding,
    update,
    dispose,
  };
}
