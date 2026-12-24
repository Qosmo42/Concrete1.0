import * as THREE from 'three';
import { createStreetAvatar } from '../player/StreetAvatar.js';
import { mergeWithVertexColors, safeDisposeInstance } from '../player/ProceduralAssetUtils.js';

const PHOTO_W = 320;
const PHOTO_H = 400;

export const PHOTO_BACKDROP_PRESETS = Object.freeze({
  blue: Object.freeze({ id: 'blue', label: '柳江蓝', hex: '#5aa8e6', num: 0x5aa8e6 }),
  pink: Object.freeze({ id: 'pink', label: '洋紫荆粉', hex: '#f3a6c8', num: 0xf3a6c8 }),
  white: Object.freeze({ id: 'white', label: '潮玩白', hex: '#eef6e2', num: 0xeef6e2 }),
});

export const PHOTO_POSE_PRESETS = Object.freeze({
  smile: Object.freeze({ id: 'smile', label: '元气微笑' }),
  cool: Object.freeze({ id: 'cool', label: '酷盖点头' }),
});

function resolveBackdropColor(input) {
  if (typeof input === 'string') {
    const key = input.trim().toLowerCase();
    if (PHOTO_BACKDROP_PRESETS[key]) return PHOTO_BACKDROP_PRESETS[key].hex;
    if (/^#[0-9a-f]{6}$/i.test(key)) return key;
  }
  if (typeof input === 'number' && Number.isFinite(input)) {
    return `#${(input >>> 0).toString(16).padStart(6, '0')}`;
  }
  return PHOTO_BACKDROP_PRESETS.blue.hex;
}

function makeSign(text, sub, bg, ink, width, height, accent = '#ccf73a') {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round((canvas.width * height) / width);
  const ctx = canvas.getContext('2d');
  const h = canvas.height;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, h);
  if (accent) {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 1024, Math.max(8, Math.round(h * 0.09)));
  }
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 ' + Math.round(h * 0.42) + 'px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(text, 512, h * 0.46, 940);
  ctx.fillStyle = accent || ink;
  ctx.font = '700 ' + Math.round(h * 0.165) + 'px "Barlow Condensed",system-ui,sans-serif';
  ctx.fillText(sub, 512, h * 0.81, 940);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Two cameras share the game's WebGL context. The physical monitor samples the portrait target directly. */
export function createIdPhotoBooth(engine, look, { registration = false } = {}) {
  const renderer = engine.renderer;
  const room = new THREE.Scene();
  const portrait = new THREE.Scene();
  let backdropHex = PHOTO_BACKDROP_PRESETS.blue.hex;
  let currentPose = 'smile';
  let poseBlend = 0; // 0 = smile, 1 = cool

  room.background = new THREE.Color(0xf4f6f9);
  portrait.background = new THREE.Color(backdropHex);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.025, 26);
  const photoCamera = new THREE.PerspectiveCamera(24, PHOTO_W / PHOTO_H, 0.05, 10);
  photoCamera.position.set(0, 1.52, 1.54);
  photoCamera.lookAt(0, 1.46, 0);

  // 明亮轻潮棚拍三点柔光（云白晴空感，彻底告别早期暗绿灰）
  for (const scene of [room, portrait]) {
    scene.add(new THREE.HemisphereLight(0xffffff, 0xcbe3de, 1.85));
    const key = new THREE.DirectionalLight(0xfffaf0, 1.95);
    key.position.set(-2.8, 5.2, 3.4);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xdff0f8, 0.55);
    fill.position.set(3.4, 3.0, 2.2);
    scene.add(fill);
  }

  const resident = registration ? null : createStreetAvatar(engine.materials, look);
  const clerk = createStreetAvatar(engine.materials, {
    gender: 'female',
    hairStyle: 'ponytail',
    hoodie: 0xf4f6f9,
    hoodieTrim: 0xd7f4ec,
    vest: 0x1e293b,
    vestTrim: 0x00b894,
    pants: 0x2a3648,
    bag: 0x1e293b,
    bagStrap: 0x334155,
    chain: 0xccf73a,
  });
  if (resident) portrait.add(resident);
  clerk.position.set(-0.66, -0.07, -0.5);
  clerk.rotation.y = 0.14;
  room.add(clerk);

  const parts = [];
  const box = (x, y, z, w, h, d, color, rot) =>
    parts.push({ geo: new THREE.BoxGeometry(w, h, d), pos: [x, y, z], rot, color, disposeSource: true });
  const cyl = (x, y, z, top, bottom, h, color, sides = 16, rot) =>
    parts.push({
      geo: new THREE.CylinderGeometry(top, bottom, h, sides),
      pos: [x, y, z],
      rot,
      color,
      disposeSource: true,
    });

  // Anime Neo-Pop 明快色板：云白墙 + 柳江薄荷翠护墙 + 暖浅橡木台面 + 炭黑边框 + 青柠点缀
  const oak = 0xd6ad7e;
  const oakTop = 0xecd2b0;
  const ink = 0x1a202c;
  const mintPanel = 0xd7f4ec;
  const mintRib = 0xb5e6d8;
  const jade = 0x00b894;
  const lime = 0xccf73a;
  const cloud = 0xf4f6f9;
  const pureWhite = 0xffffff;
  const softFloor = 0xe8edf3;

  const textures = [];
  function plane(w, h, map, x, y, z, rotateX = 0) {
    const material = new THREE.MeshBasicMaterial({ map, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rotateX;
    room.add(mesh);
    return mesh;
  }
  function sign(text, sub, bg, inkColor, w, h, x, y, z, accent = '#ccf73a') {
    const map = makeSign(text, sub, bg, inkColor, w, h, accent);
    textures.push(map);
    return plane(w, h, map, x, y, z);
  }

  // 明亮云白主墙、柳江薄荷翠护墙板与暖浅橡木腰线
  box(0, 1.65, -1.78, 8.6, 3.3, 0.14, cloud);
  box(0, 0.59, -1.68, 8.6, 1.18, 0.12, mintPanel);
  box(0, 1.2, -1.58, 8.6, 0.055, 0.12, oak);
  box(0, 1.24, -1.56, 8.6, 0.018, 0.04, jade);
  box(0, -0.06, 0, 8.6, 0.12, 7, softFloor);
  box(-3.65, 1.65, 0, 0.15, 3.3, 6, cloud);
  for (let x = -3.9; x < 4; x += 0.32) box(x, 0.57, -1.605, 0.018, 1.13, 0.02, mintRib);

  // 顶部主招牌：网上柳州 · 新市民服务中心
  box(-0.5, 2.30, -1.57, 2.48, 0.52, 0.09, ink);
  sign('网上柳州 · 新市民服务中心', 'LIUZHOU ONLINE · NEW CITIZEN STUDIO', '#14181f', '#ffffff', 2.42, 0.46, -0.5, 2.30, -1.518, '#ccf73a');

  // 墙面清新展示海报（白卡炭黑框 + 青柠/柳江翠顶条）
  for (const [idx, x] of [1.02, 1.57].entries()) {
    box(x, 1.94, -1.55, 0.48, 0.78, 0.055, ink);
    box(x, 1.94, -1.51, 0.42, 0.72, 0.025, pureWhite);
    box(x, 2.15, -1.49, 0.34, 0.09, 0.015, idx === 0 ? jade : lime);
    for (let row = 0; row < 5; row++) {
      box(x - 0.026, 2.005 - row * 0.07, -1.49, 0.26 - (row % 2) * 0.055, 0.018, 0.014, 0xcbd5e1);
    }
  }

  // 右侧实时可换色棚拍背景幕布（独立 Mesh 支持 setBackdropColor 动态变色）
  const backdropMat = new THREE.MeshStandardMaterial({ color: backdropHex, roughness: 0.72 });
  const backdropMesh = new THREE.Mesh(new THREE.BoxGeometry(1.42, 2.34, 0.07), backdropMat);
  backdropMesh.position.set(2.54, 1.42, -1.3);
  room.add(backdropMesh);

  cyl(2.54, 2.63, -1.28, 0.048, 0.048, 1.57, ink, 16, [0, 0, Math.PI / 2]);
  for (const x of [1.72, 3.36]) {
    cyl(x, 1.29, -1.29, 0.018, 0.025, 2.55, 0x94a3b8);
    cyl(x, 0.045, -1.29, 0.17, 0.22, 0.07, ink);
  }

  // 左侧晴空百叶窗（高明度晴天光感）
  box(-2.13, 1.99, -1.59, 1.14, 1.26, 0.09, oak);
  box(-2.13, 1.99, -1.533, 1.06, 1.17, 0.027, 0xdff0f8);
  for (let i = 0; i < 6; i++) {
    box(-2.13, 1.53 + i * 0.174, -1.475, 1.04, 0.052, 0.095, pureWhite, [-0.23, 0, 0]);
  }
  box(-2.13, 1.33, -1.52, 1.26, 0.07, 0.26, oakTop);
  box(0, 3.08, -1.05, 8.3, 0.13, 1.65, pureWhite);

  // 暖浅橡木接待台 + 柳江薄荷翠竖格栅立面 + 青柠装饰边
  box(0, 0.46, 0.19, 5.7, 0.83, 0.97, mintPanel);
  for (let x = -2.76; x < 2.8; x += 0.115) box(x, 0.46, 0.685, 0.042, 0.78, 0.036, jade);
  box(0, 0.9, 0.18, 5.86, 0.095, 1.56, oak);
  box(0, 0.958, 0.18, 5.88, 0.035, 1.58, oakTop);
  box(0.03, 0.981, 0.56, 1.07, 0.012, 0.73, ink);
  box(0.03, 0.989, 0.56, 1.015, 0.008, 0.674, pureWhite);

  cyl(-0.027, 0.98, -0.02, 0.195, 0.195, 0.005, 0xe2e8f0, 24);
  box(0.66, 0.979, -0.055, 0.49, 0.005, 0.375, 0xe2e8f0);

  // 台面清爽登记夹板与签字笔
  box(-1.06, 0.985, 0.54, 0.36, 0.013, 0.25, ink);
  box(-1.06, 0.996, 0.54, 0.33, 0.008, 0.223, pureWhite);
  box(-1.06, 1.005, 0.44, 0.105, 0.013, 0.025, jade);
  for (let i = 0; i < 4; i++) box(-1.09, 1.001, 0.492 + i * 0.034, 0.21, 0.003, 0.003, 0x94a3b8);
  box(-0.84, 0.986, 0.53, 0.014, 0.014, 0.19, ink, [0, -0.17, 0]);

  // 桌面潮玩单反相机 + 青柠环灯指示灯
  cyl(-0.01, 1.002, -0.04, 0.15, 0.17, 0.05, ink);
  cyl(-0.01, 1.2, -0.04, 0.025, 0.033, 0.37, 0x64748b);
  box(-0.01, 1.48, -0.04, 0.31, 0.205, 0.18, ink);
  box(-0.08, 1.602, -0.05, 0.12, 0.06, 0.12, ink);
  for (const [z, r, h, color] of [
    [0.082, 0.086, 0.105, 0x334155],
    [0.15, 0.08, 0.049, 0x14181f],
    [0.179, 0.062, 0.012, 0x38bdf8],
    [0.187, 0.038, 0.008, 0x1e293b],
  ]) {
    cyl(-0.01, 1.48, z, r, r, h, color, 24, [Math.PI / 2, 0, 0]);
  }
  box(0.11, 1.54, 0.056, 0.030, 0.019, 0.012, lime);

  // 左侧白底圆角制卡打印机 + 炭黑青柠台牌
  box(-1.27, 1.105, -0.08, 0.5, 0.24, 0.43, pureWhite);
  box(-1.27, 1.238, -0.08, 0.47, 0.033, 0.39, mintPanel);
  box(-1.27, 1.078, 0.141, 0.37, 0.047, 0.018, ink);
  box(-1.27, 1.052, 0.19, 0.32, 0.012, 0.13, cloud);
  box(-0.75, 1.075, 0.19, 0.38, 0.18, 0.045, ink);
  sign('新市民受理', 'LIUZHOU STUDIO', '#14181f', '#ffffff', 0.35, 0.154, -0.75, 1.075, 0.216, '#ccf73a');

  for (let i = 0; i < 3; i++) {
    box(1.62 + i * 0.13, 1.16, -0.22, 0.105, 0.37 - i * 0.017, 0.3, [jade, oakTop, pureWhite][i]);
  }

  // 窗边陶瓷绿植盆栽
  cyl(-1.91, 1.105, -0.29, 0.127, 0.09, 0.26, pureWhite);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    parts.push({
      geo: new THREE.OctahedronGeometry(0.15),
      pos: [-1.91 + 0.115 * Math.cos(a), 1.36 + 0.035 * (i % 3), -0.29 + 0.095 * Math.sin(a)],
      scale: [1, 0.35, 0.52],
      rot: [0.35, -a, 0.45],
      color: i % 2 ? jade : 0x52c79a,
      disposeSource: true,
    });
  }

  // 桌面实时取景预览屏（炭黑外壳 + 青柠状态指示灯）
  const screenX = 0.65;
  const screenY = 1.56;
  const screenZ = 0.02;
  box(screenX, 1.002, -0.09, 0.42, 0.04, 0.32, ink);
  box(screenX, 1.17, -0.08, 0.082, 0.31, 0.075, ink);
  box(screenX, screenY, screenZ - 0.035, 0.565, 0.698, 0.075, ink);
  box(screenX, 1.245, screenZ + 0.01, 0.028, 0.010, 0.009, lime);

  const rt = registration ? null : new THREE.WebGLRenderTarget(PHOTO_W, PHOTO_H, { type: THREE.UnsignedByteType });
  if (rt) rt.texture.colorSpace = THREE.SRGBColorSpace;
  const monitor = plane(0.5, 0.625, rt?.texture || null, screenX, screenY + 0.006, screenZ + 0.005);
  if (registration) monitor.material.color.setHex(0xd7f4ec);

  const card = plane(0.096, 0.06, null, -0.26, 0.995, -0.01, -Math.PI / 2);
  card.material.transparent = true;
  card.visible = false;

  const geometry = mergeWithVertexColors(parts);
  room.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 })));

  const target = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const reviewEye = new THREE.Vector3();
  const monitorTarget = new THREE.Vector3();
  const hand = new THREE.Vector3();
  const reviewTarget = new THREE.Vector3(-0.26, 0.995, 0.46);
  const clearColor = renderer.getClearColor(new THREE.Color());
  const original = {
    target: renderer.getRenderTarget(),
    auto: renderer.autoClear,
    alpha: renderer.getClearAlpha(),
    xr: renderer.xr.enabled,
  };
  renderer.xr.enabled = false;
  renderer.autoClear = true;

  function setBackdropColor(hexOrPreset) {
    backdropHex = resolveBackdropColor(hexOrPreset);
    portrait.background.set(backdropHex);
    backdropMat.color.set(backdropHex);
    return backdropHex;
  }

  function getBackdropColor() {
    return backdropHex;
  }

  function setPose(poseId) {
    currentPose = poseId === 'cool' ? 'cool' : 'smile';
    return currentPose;
  }

  function getPose() {
    return currentPose;
  }

  function updateResident(dt, ready) {
    if (!resident || !rt) return;
    const goalBlend = currentPose === 'cool' ? 1 : 0;
    poseBlend += (goalBlend - poseBlend) * (dt > 0 ? Math.min(1, dt * 10) : 1);

    resident.userData.animate(dt, {
      grounded: true,
      speed: 0,
      face: currentPose === 'cool' ? 'neutral' : 'happy',
    });

    const rig = resident.userData.rig;
    const neck = rig?.neck;
    const t = performance.now() * 0.001;
    if (neck) {
      const smileX = THREE.MathUtils.lerp(0.08 + Math.sin(t * 1.4) * 0.025, -0.03, ready);
      const smileY = Math.sin(t * 0.9) * 0.04 * (1 - ready);
      const smileZ = THREE.MathUtils.lerp(0.06, 0.09, ready);

      const coolX = THREE.MathUtils.lerp(0.11 + Math.sin(t * 1.1) * 0.02, 0.10, ready);
      const coolY = THREE.MathUtils.lerp(-0.18, -0.15, ready);
      const coolZ = THREE.MathUtils.lerp(-0.04, -0.03, ready);

      neck.rotation.x = THREE.MathUtils.lerp(smileX, coolX, poseBlend);
      neck.rotation.y = THREE.MathUtils.lerp(smileY, coolY, poseBlend);
      neck.rotation.z = THREE.MathUtils.lerp(smileZ, coolZ, poseBlend);
    }
    resident.rotation.y = THREE.MathUtils.lerp(0, 0.14, poseBlend);
    if (ready > 0.99) {
      resident.userData.setExpression(currentPose === 'cool' ? 'neutral' : 'happy');
    }
    renderer.setRenderTarget(rt);
    renderer.render(portrait, photoCamera);
  }

  function takePhoto() {
    if (!rt) return null;
    const pixels = new Uint8Array(PHOTO_W * PHOTO_H * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, PHOTO_W, PHOTO_H, pixels);
    const canvas = document.createElement('canvas');
    canvas.width = PHOTO_W;
    canvas.height = PHOTO_H;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(PHOTO_W, PHOTO_H);
    const stride = PHOTO_W * 4;
    for (let y = 0; y < PHOTO_H; y++) {
      image.data.set(pixels.subarray((PHOTO_H - 1 - y) * stride, (PHOTO_H - y) * stride), y * stride);
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }

  function setCard(canvas) {
    card.material.map?.dispose();
    card.material.map = canvas ? new THREE.CanvasTexture(canvas) : null;
    if (card.material.map) card.material.map.colorSpace = THREE.SRGBColorSpace;
    card.material.needsUpdate = true;
    card.visible = Boolean(canvas);
  }

  function draw({ dt, elapsed, reveal, ready, live, talking }) {
    if (live) updateResident(dt, ready);
    clerk.userData.animate(dt, { grounded: true, speed: 0, face: talking ? 'talk' : 'happy' });
    const rig = clerk.userData.rig;
    rig.neck.rotation.x = 0.15 * (1 - Math.min(elapsed, 1)) + reveal * 0.14;
    const reach = Math.sin(Math.min(reveal / 0.82, 1) * Math.PI);
    clerk.position.z = -0.47 + 0.25 * reach;
    rig.spine.rotation.x += 0.28 * reach;
    rig.armL.shoulder.rotation.x = -0.22 - 0.70 * reach;
    rig.armL.shoulder.rotation.z = 0.19 + 0.40 * reach;
    rig.armL.elbow.rotation.x = -0.25 - 0.13 * reach;
    rig.armL.hand.getWorldPosition(hand);
    const release = THREE.MathUtils.smoothstep(reveal, 0.48, 0.97);
    card.position.x = THREE.MathUtils.lerp(hand.x + 0.032, reviewTarget.x, release);
    card.position.z = THREE.MathUtils.lerp(hand.z + 0.027, reviewTarget.z, release);

    const aspect = renderer.domElement.clientWidth / Math.max(1, renderer.domElement.clientHeight);
    camera.aspect = aspect;
    const narrow = Math.max(1, 1.25 / aspect);
    const arrive = THREE.MathUtils.smoothstep(elapsed, 0, 1.6);
    eye.set(-0.62 + arrive * 0.34, 1.55 - arrive * 0.03, 2.75 * narrow - arrive * 0.46);
    target.set(0.04, 1.50, -0.08);
    eye.lerp(reviewEye.set(0.10, 1.62, 1.48 * narrow), reveal);
    target.lerp(monitorTarget.set(aspect < 1 ? 0.56 : 0.36, aspect < 1 ? 1.12 : 1.44, 0), reveal);
    camera.fov = 39 + (1 - arrive) * 3 + reveal * 5;
    if (registration) {
      const distance = Math.max(1, 0.65 / aspect);
      eye.set(-1.08, 1.59, 1.68 * distance);
      target.set(-0.77, 1.51, -0.48);
      camera.fov = 42;
    }
    camera.position.copy(eye);
    camera.lookAt(target);
    camera.updateProjectionMatrix();

    renderer.setRenderTarget(null);
    renderer.render(room, camera);
  }

  function dispose() {
    renderer.setRenderTarget(original.target);
    renderer.setClearColor(clearColor, original.alpha);
    renderer.autoClear = original.auto;
    renderer.xr.enabled = original.xr;
    if (resident && resident.parent) resident.parent.remove(resident);
    if (clerk && clerk.parent) clerk.parent.remove(clerk);
    resident?.dispose?.();
    clerk?.dispose?.();
    // 使用 safeDisposeInstance 跳过 isShared 共享资源，绝不误销毁全城 StreetAvatar 材质/几何体
    safeDisposeInstance(room, { removeFromParent: false });
    for (const texture of textures) texture?.dispose?.();
    textures.length = 0;
    rt?.dispose?.();
  }

  return {
    draw,
    updateResident,
    takePhoto,
    setCard,
    setBackdropColor,
    getBackdropColor,
    setPose,
    getPose,
    dispose,
  };
}
