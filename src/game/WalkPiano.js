import { LD_KEYS } from '../map/landmarks/liudong/LiudongPlan.js';

// 柳东声光广场。白键从西到东。只在脚掌落到键面时发声，柱子、灯光和镜头不影响音高。
export const KEY_COUNT = 8,
  KEY_WIDTH = 2.3,
  KEY_DEPTH = 6.8;
export function pianoKey(p) {
  if (!p || Math.abs(p.y - LD_KEYS.y) > 0.23 || Math.abs(p.z - LD_KEYS.z) > KEY_DEPTH / 2) return -1;
  const id = Math.floor((p.x - LD_KEYS.x) / KEY_WIDTH + KEY_COUNT / 2);
  return id >= 0 && id < KEY_COUNT ? id : -1;
}
export function createWalkPiano(intensities) {
  let held = 0,
    collection = 0,
    solo = -1,
    remote = 0,
    rest = 0,
    nextPeers = 0,
    awake = false,
    duet = false;
  const cooldown = new Float32Array(KEY_COUNT);
  const addPeer = (p) => {
    const index = pianoKey(p);
    if (index >= 0) remote |= 1 << index;
  };
  function clear() {
    intensities.fill(0);
    cooldown.fill(0);
    held = remote = collection = rest = nextPeers = 0;
    solo = -1;
    awake = duet = false;
  }
  function update(dt, player, peers, sound, notify) {
    const p = player.position;
    const distance = (p.x - LD_KEYS.x) ** 2 + (p.z - LD_KEYS.z) ** 2;
    if (!player.enabled || distance > 50 * 50) {
      if (awake) clear();
      return;
    }
    awake = true;
    nextPeers -= dt;
    if (nextPeers <= 0) {
      nextPeers = 0.068;
      remote = 0;
      peers?.forEachOutdoorWalker?.(addPeer);
    }
    const here = player.mode === 'foot' ? pianoKey(p) : -1;
    const now = remote | (here < 0 ? 0 : 1 << here);
    for (let i = 0; i < KEY_COUNT; i++) {
      const mask = 1 << i;
      const strike = Boolean(now & mask) && !(held & mask);
      const energy = intensities[i] * Math.exp(-dt * 3.45);
      intensities[i] = strike ? 1 : Math.max(now & mask ? 0.43 : 0, energy);
      cooldown[i] -= dt;
      if (strike && cooldown[i] <= 0) {
        sound?.playPlazaKey?.(i, i === here ? 1 : Math.max(0.08, 0.53 - Math.sqrt(distance) * 0.01));
        cooldown[i] = 0.123;
      }
    }
    if (here >= 0) {
      rest = 0;
      if (here !== solo) {
        const before = collection;
        collection |= 1 << here;
        if (before !== collection) {
          let n = 0;
          for (let bits = collection; bits; bits &= bits - 1) n++;
          if (n === 4) notify?.('keys');
          if (n === 8) notify?.('octave');
        }
      }
      if (!duet && remote & ~(1 << here)) {
        duet = true;
        notify?.('duet');
      }
    } else if ((rest += dt) > 12) {
      collection = 0;
      duet = false;
    }
    held = now;
    solo = here;
  }
  return { update, clear, read: () => ({ held, solo, remote, collection, duet }) };
}
