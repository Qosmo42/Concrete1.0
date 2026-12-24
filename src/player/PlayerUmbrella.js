import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';

/**
 * 新海诚风格半透明晴空蓝乙烯基透明伞 + 柳州竹弯柄（MeshToonMaterial('crisp3') 伞骨/竹柄 + 透明伞面，完整同步 'clay' 白模）
 */
export function createPlayerUmbrella(materials) {
  const group = new THREE.Group();
  group.name = 'PlayerUmbrella';
  group.visible = false;
  group.userData.skipShelterProbe = true;
  group.userData.obstacle = false; // collision-allow-passthrough: player handheld umbrella

  const frameParts = [];
  const cTmp = new THREE.Color();
  const pushColored = (rawGeo, hex) => {
    const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
    rawGeo.dispose();
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    }
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    cTmp.setHex(hex);
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      cols[i * 3] = cTmp.r;
      cols[i * 3 + 1] = cTmp.g;
      cols[i * 3 + 2] = cTmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    frameParts.push(g);
  };

  // 1. 柳州温润竹制 J 形弯柄（手握段位于 y = -0.02..+0.08，底部优雅回钩）
  const jCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.08, 0),
    new THREE.Vector3(0, -0.04, 0),
    new THREE.Vector3(0, -0.105, -0.015),
    new THREE.Vector3(0, -0.132, -0.055),
    new THREE.Vector3(0, -0.112, -0.092),
    new THREE.Vector3(0, -0.078, -0.096),
  ]);
  pushColored(new THREE.TubeGeometry(jCurve, 18, 0.0135, 8, false), 0xc59656);

  // 2. 细长哑光银灰伞杆 + 顶珠 + 滑环
  const shaft = new THREE.CylinderGeometry(0.0085, 0.0095, 0.98, 8);
  shaft.translate(0, 0.565, 0);
  pushColored(shaft, 0xb6c2ce);

  const tip = new THREE.CylinderGeometry(0.0045, 0.010, 0.068, 8);
  tip.translate(0, 1.075, 0);
  pushColored(tip, 0xb8894c);

  const runner = new THREE.CylinderGeometry(0.017, 0.017, 0.034, 10);
  runner.translate(0, 0.81, 0);
  pushColored(runner, 0x3b444d);

  // 3. 8 根拱形伞骨 + 内侧撑杆 + 细珠伞尾
  const RIBS = 8;
  const canopyR = 0.57;
  const crownY = 1.045;
  const rimY = 0.815;
  for (let i = 0; i < RIBS; i++) {
    const a = (i / RIBS) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const ribCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(ca * 0.015, crownY, sa * 0.015),
      new THREE.Vector3(ca * (canopyR * 0.36), crownY - 0.032, sa * (canopyR * 0.36)),
      new THREE.Vector3(ca * (canopyR * 0.72), crownY - 0.112, sa * (canopyR * 0.72)),
      new THREE.Vector3(ca * canopyR, rimY, sa * canopyR),
    ]);
    pushColored(new THREE.TubeGeometry(ribCurve, 10, 0.0052, 5, false), 0xc4cfd9);

    const strutCurve = new THREE.LineCurve3(
      new THREE.Vector3(ca * 0.016, 0.81, sa * 0.016),
      new THREE.Vector3(ca * (canopyR * 0.44), crownY - 0.048, sa * (canopyR * 0.44))
    );
    pushColored(new THREE.TubeGeometry(strutCurve, 2, 0.004, 4, false), 0xa6b2be);

    const bead = new THREE.SphereGeometry(0.0095, 6, 5);
    bead.translate(ca * (canopyR + 0.008), rimY - 0.004, sa * (canopyR + 0.008));
    pushColored(bead, 0xe8eff5);
  }

  const frameGeo = mergeGeometries(frameParts, false);
  for (let i = 0; i < frameParts.length; i++) frameParts[i].dispose();

  const isClayInit = materials?.mode === 'clay';
  const frameMat = new THREE.MeshToonMaterial({
    color: isClayInit ? 0xded9cf : 0xffffff,
    vertexColors: !isClayInit,
    gradientMap: getAnimeToonGradient('crisp3'),
  });
  const frameMesh = new THREE.Mesh(frameGeo, frameMat);
  frameMesh.name = 'PlayerUmbrella_Frame';
  frameMesh.castShadow = false;
  frameMesh.receiveShadow = false;
  frameMesh.userData.obstacle = false; // collision-allow-passthrough: player handheld umbrella
  frameMesh.userData.skipShelterProbe = true;
  group.add(frameMesh);

  // 4. 8 瓣弧形半透明晴空蓝乙烯基伞面（opacity: 0.42, isAnimeGlass, skipAnimeOutline）
  const profile = [
    new THREE.Vector2(0.012, crownY + 0.004),
    new THREE.Vector2(canopyR * 0.24, crownY - 0.014),
    new THREE.Vector2(canopyR * 0.52, crownY - 0.058),
    new THREE.Vector2(canopyR * 0.80, crownY - 0.136),
    new THREE.Vector2(canopyR + 0.006, rimY + 0.004),
  ];
  const canopyGeo = new THREE.LatheGeometry(profile, RIBS);
  // 轻柔花瓣弧边收口，呈现经典日式透明伞廓形
  const cPos = canopyGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const px = cPos.getX(i);
    const py = cPos.getY(i);
    const pz = cPos.getZ(i);
    const r = Math.hypot(px, pz);
    if (r > canopyR * 0.88) {
      const ang = Math.atan2(pz, px);
      const ribDist = Math.abs(Math.sin(ang * RIBS * 0.5));
      cPos.setY(i, py + ribDist * 0.016);
    }
  }
  canopyGeo.computeVertexNormals();

  const canopyMat = new THREE.MeshBasicMaterial({
    color: 0xbfe6ff,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  canopyMat.userData = { isAnimeGlass: true };
  const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
  canopyMesh.name = 'PlayerUmbrella_Canopy';
  canopyMesh.castShadow = false;
  canopyMesh.receiveShadow = false;
  canopyMesh.visible = !isClayInit;
  canopyMesh.renderOrder = 3;
  canopyMesh.userData.isAnimeGlass = true;
  canopyMesh.userData.skipAnimeOutline = true;
  canopyMesh.userData.skipShelterProbe = true;
  canopyMesh.userData.obstacle = false; // collision-allow-passthrough: player handheld umbrella
  group.add(canopyMesh);

  const syncClayMode = (mode) => {
    const isClay = mode === 'clay';
    frameMat.vertexColors = !isClay;
    frameMat.color.setHex(isClay ? 0xded9cf : 0xffffff);
    frameMat.needsUpdate = true;
    canopyMesh.visible = !isClay;
  };
  const unsubMode = materials?.onModeChange?.((m) => syncClayMode(m)) || null;

  const attachToAvatar = (av) => {
    const hand = av?.userData?.rig?.armR?.hand;
    if (!hand) return false;
    if (group.parent) group.parent.remove(group);
    // 抬右前臂时手骨 +Z 指向世界 +Y，轻微后倾并向头顶中心微收，伞面稳稳笼罩头顶且绝不碰发梢
    group.position.set(0.015, -0.025, 0.02);
    group.rotation.set(Math.PI * 0.5 - 0.15, 0, -0.12);
    hand.add(group);
    return true;
  };

  return {
    group,
    frameMesh,
    canopyMesh,
    attachToAvatar,
    syncClayMode,
    dispose() {
      if (typeof unsubMode === 'function') unsubMode();
      if (group.parent) group.parent.remove(group);
      frameGeo.dispose();
      frameMat.dispose();
      canopyGeo.dispose();
      canopyMat.dispose();
    },
  };
}
