import { PerspectiveCamera, Vector3 } from 'three';
import { apartmentExitPose } from '../../src/game/ApartmentArrival.js';

// 用门口的实际泊位、骑行朝向和第三人称默认相机独立复核。边界点使用固定随机数，不改全局随机源。
export function sampleApartmentArrival() {
  const apt = { lobbySpawnPos: [-56, -2.2, 358.2], lobbySpawnYaw: 0 };
  const ground = { getSafeSpawnPoint: (x, z, y) => ({ x, y, z }) };
  const clear = { blockedAt: () => false };
  const cam = new PerspectiveCamera(62, 1, .1, 9000);
  const bike = new Vector3(-53.4, -2.2, 361.4);
  const heading = -Math.PI * .36;
  const head = bike.clone().add(new Vector3(1.38 * Math.cos(heading), 1.65, -1.38 * Math.sin(heading)));
  const points = [head];
  for (const end of [-1, 1]) {
    for (const h of [.1, 1.1]) points.push(bike.clone().add(new Vector3(end * Math.sin(heading), h, end * Math.cos(heading))));
  }
  const sizes = [
    [1366, 800], [1280, 720], [1440, 900], [1920, 1080], [2560, 1080], [1024, 768], [960, 600], [820, 680],
    [1024, 768, true], [844, 390, true], [667, 375, true], [568, 320, true], [390, 844, true], [320, 510, true],
  ];
  const anchors = new Set();
  let samples = 0, outside = 0, obscured = 0, merged = 0, invalid = 0;
  for (const [width, height, touch = false] of sizes) {
    for (const fov of [40, 62, 100]) {
      cam.aspect = width / height;
      cam.fov = fov;
      cam.updateProjectionMatrix();
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
        const seq = [i / 4, j / 4];
        const pose = apartmentExitPose(apt, ground, clear, { width, height, fov, touch }, () => seq.shift());
        const { spawnPos: [x, y, z], spawnYaw: yaw, spawnPitch: pitch } = pose;
        anchors.add([x, z].join(','));
        const distance = Math.hypot(x - bike.x, z - bike.z);
        if (!(distance > 3.4 && distance < 5.8 && Math.hypot(x + 56, z - 358.2) < 4)) invalid++;
        const fx = Math.sin(yaw), fz = Math.cos(yaw), sx = x - .35 * fz, sz = z + .35 * fx;
        cam.position.set(sx - 4.4 * Math.cos(pitch) * fx, y + 1.55 + 4.4 * Math.sin(pitch), sz - 4.4 * Math.cos(pitch) * fz);
        cam.lookAt(sx, y + 1.45, sz);
        cam.updateMatrixWorld(true);
        const playerX = new Vector3(x, y + 1.58, z).project(cam).x;
        for (const point of points) {
          const p = point.clone().project(cam);
          if (!(Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && Math.abs(p.z) < 1)) outside++;
          const px = (1 + p.x) * width / 2, py = (1 - p.y) * height / 2;
          if (px < (touch ? 248 : 268) && py < (touch ? 119 : 343)) obscured++;
          // 桌面回家胶囊在右边缘。给按钮、阴影和留白预留 120 像素。
          if (!touch && px > width - 120 && py >= .54 * height - 4 && py < .54 * height + 50) obscured++;
          if (point === head && Math.abs(p.x - playerX) * cam.aspect < .18) merged++;
        }
        samples++;
      }
    }
  }
  const returning = apartmentExitPose(apt, ground, clear, null, () => .25);
  let blocks = 0;
  const fallback = apartmentExitPose(apt, ground, { blockedAt: () => ++blocks > 0 }, null, () => .75);
  const standard = !('spawnPitch' in returning) && returning.spawnYaw === 0 &&
    returning.spawnPos[0] === -57.25 && returning.spawnPos[2] === 356.95;
  return {
    viewports: sizes.length, samples, anchors: anchors.size, invalid, outside, obscured, merged,
    returning: standard, fallback: blocks === 4 && fallback.spawnPos.every((v, i) => v === apt.lobbySpawnPos[i]),
  };
}

// 在真实的新号页面上读到人物模型和当前卡片，用屏幕像素检查交车取景。
export function inspectApartmentArrival() {
  const { engine: { scene, camera }, player } = window.__MAP_STUDIO__;
  const actor = scene.getObjectByName('Day1DeliveryBuddy_ALong');
  const bike = player.bikeState;
  const card = document.getElementById('lz-day1-card')?.getBoundingClientRect();
  const prompt = document.getElementById('lz-interact-prompt')?.getBoundingClientRect();
  const subtitle = document.querySelector('#lz-day1-subtitle:not([hidden]) .d1-sub-text');
  const cue = subtitle?.innerText || '';
  const extraCues = [...document.querySelectorAll('.lz-toast')].filter(
    el => el.getClientRects().length && el.textContent.includes('走近九号')
  ).length;
  if (!actor || !bike?.deployed) return { visible: false };
  const sample = point => {
    const v = point.project(camera);
    const x = (1 + v.x) * innerWidth / 2, y = (1 - v.y) * innerHeight / 2;
    const covered = [card, prompt].some(rect => rect
      && x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom);
    const inside = x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight && Math.abs(v.z) < 1;
    return { x: Math.round(x), y: Math.round(y), inside, covered };
  };
  const origin = actor.getWorldPosition(player.position.clone());
  origin.y += 1.65;
  const head = sample(origin);
  const body = player.position.clone();
  body.y += 1.55;
  const person = sample(body);
  const wheels = [-1, 1].map(sign => sample(body.clone().set(
    bike.x + sign * Math.sin(bike.heading), bike.y + .28, bike.z + sign * Math.cos(bike.heading)
  )));
  const visible = actor.parent.visible && [head, ...wheels].every(p => p.inside && !p.covered)
    && Math.abs(head.x - person.x) > .09 * innerHeight;
  return { head, person, wheels, visible, cue, extraCues, width: innerWidth, height: innerHeight, promptWidth: prompt?.width || 0 };
}
