// 只在按快门时检查相机到人和车的两条视线。使用已有近景网格，不触发同步建块。
// 风情港北侧人行道很窄，退不到路边时就顺着车身找机位。实在拍不到就等下次。
export function openingFrame(stand, yaw, person, grid) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const x = person.x - stand.x, z = person.z - stand.z;
  if (Math.hypot(x, z) > 4.5 || Math.abs(person.y - stand.y) > 1.3) return null;
  const across = x * c - z * s, ahead = x * s + z * c;
  const side = across > 0 ? 1 : -1;
  // 站在车头或车尾时必须从同一端拍。站在侧门时可以退向另一端，给人物留出空间。
  const end = Math.abs(across) < 1.2;
  const reverse = end ? ahead > 0 : ahead < -0.75;
  const options = { allowSyncFlush: false };
  function clear(from, to, height) {
    if (!grid) return true;
    const dx = to.x - from.x, dz = to.z - from.z;
    const steps = Math.ceil(Math.hypot(dx, dz) / 0.32);
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const low = from.y + (to.y + height - from.y) * t;
      const high = from.y + (to.y + 1.86 - from.y) * t;
      if (grid.blockedAt(from.x + dx * t, from.z + dz * t, 0.2, low - 0.12, high + 0.12, options)) return false;
    }
    return true;
  }
  const counter = { x: stand.x - s * 1.85, y: stand.y, z: stand.z - c * 1.85 };
  const poses = [[5.15, -3.9], [4, -4.5], [3, -4.9], [2, -5.15], [5.6, -1.5], [1.6, -5.15], [4, 4.5], [2, 5.15]];
  if (end) poses.push([-4, -4.5], [-3.6, -5.2]);
  let spare = null;
  for (const [out, offset] of poses) {
    const along = reverse ? -offset : offset;
    if (end && along * ahead < 0) continue;
    const frame = { x: stand.x + side * out * c + along * s, y: stand.y + 2.06, z: stand.z - side * out * s + along * c };
    if (Math.hypot(frame.x - person.x, frame.z - person.z) < 3.45) continue;
    if (!clear(frame, person, 1.1) || !clear(frame, stand, 1.2)) continue;
    if (clear(frame, person, 0.38) && clear(frame, counter, 0.82)) return frame;
    if (!spare) spare = frame;
  }
  return spare;
}

// 复用住房现有明信片，绝不挤掉玩家已存的八张照片。临时取景只改变相机，不移动人物。
export function openingPhoto({ engine, player, progressStore, npcSystem, obstacleGrid }) {
  const camera = engine.camera;
  const canvas = engine.renderer?.domElement;
  const stand = player.getActiveStallStatus();
  if (!stand.active || !canvas || !camera || progressStore.getSavedPhotos().length >= 8) return false;
  const parked = player.getDeployedParkedVehicles().find(p => p.id === stand.vehicleId);
  if (!parked) return false;
  const frame = openingFrame(stand, parked.yaw, player.position, obstacleGrid);
  if (!frame) return false;
  const saved = camera.clone(false);
  const model = player.avatar, yaw = model.rotation.y;
  const firstPerson = player.view === 'first' && !player.isCameraOverride;
  let dataUrl = '';
  try {
    if (firstPerson) player.setCameraOverride(true);
    camera.position.set(frame.x, frame.y, frame.z);
    model.rotation.y = Math.atan2(camera.position.x - player.position.x, camera.position.z - player.position.z);
    model.updateMatrixWorld(true);
    const aimX = stand.x + (player.position.x - stand.x) * 0.36;
    const aimZ = stand.z + (player.position.z - stand.z) * 0.36;
    camera.lookAt(aimX, stand.y + 1.03, aimZ);
    const dist = Math.hypot(frame.x - aimX, frame.z - aimZ);
    camera.updateMatrixWorld();
    // 把人物中心换到镜头坐标，按最后裁成 16:9 的实际画幅留足头、脚和肩宽。
    const p = player.position.clone();
    p.y += 0.94;
    p.applyMatrix4(camera.matrixWorldInverse);
    const person = Math.max(Math.abs(p.y) + 1, (Math.abs(p.x) + 0.4) * 9 / 16) * 1.08 / (-p.z - 0.4);
    const slope = Math.max(0.354, 2.02 / dist, person) * Math.max(1, 16 / (9 * camera.aspect));
    camera.fov = 2 * Math.atan(slope) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    // 照片从鹿子的视角拍，摄影师和交接气泡都应当在镜头后方。
    npcSystem.frameTradePhoto(() => engine.renderOnce({ forceReflection: false, forceShadow: false }));
    const photo = document.createElement('canvas');
    photo.width = 640;
    photo.height = 360;
    const ctx = photo.getContext('2d');
    const w = Math.min(canvas.width, canvas.height * 16 / 9);
    const h = w * 9 / 16;
    ctx.drawImage(canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h, 0, 0, 640, 360);
    dataUrl = photo.toDataURL('image/jpeg', 0.84);
  } catch {
    return false;
  } finally {
    model.rotation.y = yaw;
    model.updateMatrixWorld(true);
    camera.copy(saved, false);
    camera.updateMatrixWorld();
    if (firstPerson) player.setCameraOverride(false);
  }
  return progressStore.saveScenicPhoto({ id: 'trade-luzi', title: '第一张开摊照 · 鹿子摄', district: '龙城百业', dataUrl }).ok;
}
