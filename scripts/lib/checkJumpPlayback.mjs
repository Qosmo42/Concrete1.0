import assert from 'node:assert/strict';
import { createRemotePlayerManager } from '../../src/net/RemotePlayerManager.js';
import { HERMITE_DEFAULTS, evalHermiteSegment, stationaryJumpFloor } from '../../src/net/RemoteMotion.js';

// 风情港双端实测的三段时序，单位毫秒。每个消息只保留相对到达时间、服务端时差、高度和竖直速度。
// 首帧卡顿叠加久站后的第一跳，原来的插值会在起跳前下沉，并推迟落地。
const jumps = [
  {
    frames: [0, 33, 117, 133, 167, 533, 567, 667, 700, 733, 767, 800, 850, 900, 1000,
      1033, 1083, 1133, 1200, 1250, 1317, 1383, 1433, 1483, 1583, 1633, 1650, 1717, 1783, 1817, 1883],
    packets: [
      [747, 0, 8.01, 4.47], [861, 101, 8.30, 2.27], [1001, 208, 8.39, 0.44],
      [1085, 311, 8.24, -2.13], [1204, 414, 7.61, -5.43], [1388, 618, 7.60, 0],
    ],
  },
  {
    frames: [0, 33, 67, 100, 117, 167, 183, 217, 233, 267, 300, 317, 333, 367, 850, 867, 933, 967,
      1000, 1017, 1033, 1050, 1083, 1133, 1167, 1250, 1267, 1317, 1333, 1350, 1417, 1433, 1483, 1550,
      1600, 1650, 1683, 1767, 1800, 1817, 1850, 1867, 1900, 1933, 1983, 2050, 2100, 2133, 2150,
      2183, 2217, 2250, 2283, 2300, 2317, 2333, 2350, 2367, 2383, 2400, 2417, 2433, 2467, 2483, 2500, 2517, 2533, 2550],
    packets: [
      [874, 0, 7.79, 5.57], [981, 206, 8.33, 1.90], [1093, 307, 8.37, -0.30],
      [1279, 517, 8.18, -2.50], [1416, 620, 7.85, -4.33], [1490, 723, 7.60, 0],
    ],
  },
  // 发送端卡顿 917ms，两个下降包相隔近一秒。落地消息到达后保留约 500ms 播放时间。
  {
    frames: [0, 17, 33, 50, 67, 117, 133, 183, 217, 267, 283, 333, 350, 400, 417, 500, 517, 583, 600,
      650, 700, 733, 850, 883, 900, 933, 950, 967, 983, 1000, 1017, 1033, 1050, 1083, 1100, 1117, 1133,
      1150, 1167, 1183, 1200, 1217, 1250, 1267, 1283, 1300, 1317, 1333, 1350, 1367, 1383, 1400, 1417,
      1433, 1450, 1483, 1500, 1517, 1533, 1550, 1567, 1583, 1600, 1617, 1633, 1650, 1667, 1683, 1700,
      1717, 1733, 1750, 1767, 1783, 1850, 1867, 1917, 1933, 1983, 2083, 2250, 2267, 2283, 2300, 2317, 2367],
    packets: [
      [461, 0, 8.21, 3], [556, 101, 8.36, 1.17], [776, 303, 8.25, -1.77],
      [1774, 1313, 8.05, -3.24], [1865, 1415, 7.60, 0],
    ],
  },
];

const ground = { x: -460, y: 7.6, z: 451, yaw: 0, spd: 0, vy: 0, act: 'idle' };

function replay({ frames, packets }, lag, initialDelay, idle, pause) {
  const manager = createRemotePlayerManager({ scene: null });
  const t0 = 25000;
  const first = t0 + packets[0][0] - lag;
  const heights = [];
  let prev = -idle;
  const draw = (ms) => {
    manager.update(Math.min(0.05, (ms - prev) / 1000), null, null, t0 + ms);
    prev = ms;
  };
  try {
    manager.pushSnapshot('peer', { ...ground, st: t0 - idle - initialDelay }, t0 - idle);
    for (let t = -idle + 1000 / 30; t < 0; t += 1000 / 30) {
      if (t > -120 || t < -120 - pause) draw(t);
    }
    let i = 0;
    for (const ms of frames) {
      while (i < packets.length && packets[i][0] <= ms) {
        const [at, time, y, vy] = packets[i++];
        const state = { ...ground, y, vy, act: vy === 0 ? 'idle' : 'jump', st: first + time };
        manager.pushSnapshot('peer', state, t0 + at);
      }
      draw(ms);
      heights.push(manager.getPeer('peer').y);
    }
    const margin = Math.min(...heights) - ground.y;
    const details = () => JSON.stringify({ lag, initialDelay, idle, pause, margin, heights });
    assert.ok(margin >= -HERMITE_DEFAULTS.FLOOR_TOLERANCE_M - 1e-6, details());
    assert.ok(Math.max(...heights) - ground.y > 0.25, details());
    assert.ok(Math.abs(heights.at(-1) - ground.y) < 0.12, details());
  } finally {
    manager.dispose();
  }
}

export function checkJumpPlayback() {
  let cases = 0;
  for (const jump of jumps) {
    for (const lag of [0, 40, 130]) {
      for (const initialDelay of [0, 90, 150, 220, 345, 505, 802, 1000]) {
        for (const idle of [675, 885, 1317]) {
          for (const pause of [0, 120, 277, 455]) {
            replay(jump, lag, initialDelay, idle, pause);
            cases++;
          }
        }
      }
    }
  }
  return cases;
}

export function checkDrop() {
  const base = { ...ground, t: 0 };
  const launch = { ...base, t: 1950, act: 'jump', vy: 4.5, y: 8.01 };
  launch.takeoffY = stationaryJumpFloor(base, launch);
  assert.equal(launch.takeoffY, ground.y);
  const fall = { ...launch, t: 2340, vy: -4.9, y: 7.73 };
  assert.equal(stationaryJumpFloor(launch, fall), ground.y);
  for (const state of [{ x: base.x + 0.2 }, { z: base.z + 0.1 }, { veh: 'ninebot' }, { y: base.y - 1 }]) {
    assert.equal(stationaryJumpFloor(fall, { ...fall, ...state }), null);
  }
  // 从平台跨出去落在低 3 米的地面，再从原地垂直下落。不能被旧高度卡住。
  for (const dx of [0, 1.2]) {
    const manager = createRemotePlayerManager({ scene: null });
    const x = base.x + dx;
    let lowest = Infinity;
    try {
      const samples = [
        base, launch, { ...fall, x }, { ...fall, x, t: 2440, y: 7.25, vy: -6.9 },
        { ...fall, x, t: 2570, y: 6.15, vy: -9.4 }, { ...base, x, t: 2710, y: base.y - 3 },
      ];
      for (let t = 0, i = 0; t <= 3600; t += 20) {
        while (i < samples.length && t >= samples[i].t) {
          const { t: ms, takeoffY, ...state } = samples[i++];
          manager.pushSnapshot('peer', { ...state, st: 1000 + ms }, 1000 + ms);
        }
        manager.update(0.02, null, null, 1000 + t);
        lowest = Math.min(lowest, manager.getPeer('peer').y);
      }
      assert.ok(Math.abs(manager.getPeer('peer').y - (base.y - 3)) < 0.02);
      assert.ok(lowest >= base.y - 3 - 0.021);
    } finally {
      manager.dispose();
    }
  }

  // 守住两端的位置与空中速度。等待跳跃时不许下沉，落地后不再弹起。
  const end = { ...base, t: 3100 };
  for (const [a, b] of [[base, launch], [fall, end]]) {
    let last = a.y;
    for (let i = 0; i <= 100; i++) {
      const v = evalHermiteSegment(null, a, b, null, i / 100);
      assert.ok(a.y < b.y ? v.y >= last : v.y <= last);
      if (i === 0) assert.ok(Math.abs(v.vy - a.vy) < 1e-9);
      if (i === 100) assert.ok(Math.abs(v.vy - b.vy) < 1e-9);
      last = v.y;
    }
  }
  return true;
}
