import { POOL_HALLS } from '../../billiards/PoolPlan.js';
import { ISLAND_FRAME as frame } from './IslandFrame.js';
import { BOWL, GALLERY, JUMP, bowlHeight } from './ClubPlan.js';

// Local development only. Entry poses use the same world and collision
// providers as a ferry arrival. Nothing is stored in the player's profile.
const starts = new Map([
  ['pier', [-4, frame.ZONES.pier.deckY, 124, Math.PI]],
  ['club', [9.1, bowlHeight(Math.hypot(8.6, 3.1)), BOWL.z + 3.1, -1.73]],
  ['neon', [-9.85, GALLERY.height, -49.8, -Math.PI / 2]],
  ['west', [-20.4, 0.245 + ((GALLERY.height - 0.245) * 7.1) / 10.5, -49.9, -1.183]],
  ['quay', [-33.64, 0.26, -49.97, 0]],
  ['beacon', [-3.04, 0.264, -98.06, Math.PI - 0.329]],
  ['balloon', [-2.86, frame.ZONES.northLighthouse.deckY, -118.88, Math.PI - 0.328]],
  ['swing', [-27.94, 0.28, -90, -Math.PI / 2]],
  ['east', [16.23, 0.26, 4, Math.PI / 2]],
  ['gallery', [13.15, GALLERY.height, -36, -Math.PI / 2]],
  ['jump', [JUMP.x, GALLERY.height, 24, 0]],
  ['slide', [-9.45, GALLERY.height, 33.9, 0]],
  ['street', [0.55, 0.27, 10.5, Math.PI]],
  ['dice', [-5.45, 0.26, -11.22, Math.PI]],
  ['pool', [5.91, 0.295, -15.94, 0]],
  ['lounge', [-6.94, 0.62, 33.4, -Math.PI / 2]],
  ['sunbed', [-15.22, 0.22, 105.34, Math.PI]],
  ['villas', [32.45, 0.27, -12, Math.PI / 2]],
  ['moon', [58, -0.35, -66.5, -Math.PI + 0.615]],
  ['terrace', [72.56, 3.19, -25.18, -2.12]],
  ['cave', [-16.34, -1.15, 38.76, Math.PI]],
]);

export function islandPreviewEntry(params) {
  const key = params.get('islandStart') || 'pier';
  const [x, y, z, heading] = starts.get(key) || starts.get('pier');
  const hall = POOL_HALLS.find(h => h.id === key);
  const spawn = hall ? { ...hall.teleportPos, pitch: -.035 } : frame.localToWorld(x, y, z);
  const yaw = hall ? hall.yaw : frame.ISLAND_YAW + heading;
  const first = params.get('view') === 'first' || (params.get('view') !== 'third' && key !== 'pier');
  if (['dice', 'pool', 'lounge', 'sunbed'].includes(key)) spawn.pitch = first ? 0.535 : 0.255;
  if (key === 'beacon') spawn.pitch = first ? -0.11 : -0.204;
  if (key === 'balloon') spawn.pitch = first ? -0.228 : -0.298;
  if (first && key === 'west') spawn.pitch = 0.36;
  if (first && key === 'neon') spawn.pitch = 0.53;
  function frameCamera(engine, player) {
    const fx = Math.sin(yaw),
      fz = Math.cos(yaw),
      dist = first ? 0 : 4;
    engine.setCameraImmediate(
      [spawn.x - dist * fx, spawn.y + (first ? 1.6 : 2.7), spawn.z - dist * fz],
      [spawn.x + 7 * fx, spawn.y + 1.6 - 7 * Math.tan((spawn.pitch ?? 0.2) - 0.2), spawn.z + 7 * fz],
      { skipRender: true }
    );
    player.setView(first ? 'first' : 'third', { notify: false });
    const style = document.createElement('style');
    style.textContent = `
      body.lz-island-preview :is(#lz-day1-card,#lz-day1-ribbon,#lz-hotspot-pill,
        .lz-mp-sponsor-btn,.lz-bar-pill,#hud-keys){display:none!important}
      body.lz-island-preview:not(.lz-touch-active) :is(#lz-hud .neo-tr,.lz-mp-top){display:none!important}
    `;
    document.head.appendChild(style);
    document.body.classList.toggle('lz-island-preview', params.get('hud') !== '1');
    window.addEventListener('keydown', (e) => {
      if (
        e.code === 'Backquote' &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.target?.closest?.('input,textarea,select,[contenteditable]')
      ) {
        document.body.classList.toggle('lz-island-preview');
      }
    });
  }
  return { spawn, yaw, frameCamera };
}
