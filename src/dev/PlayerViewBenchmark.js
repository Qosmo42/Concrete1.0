import * as THREE from 'three';

/**
 * 玩家视角性能测试（PlayerViewBenchmark）
 *
 * 镜头以第三人称（人眼 / 车顶）高度沿真实道路移动，记录每帧耗时：
 * 平均帧率、1% 最低帧、超过 40ms / 70ms 的卡顿次数与位置（流式加载卡顿主要看这个）。
 *
 * 路线由路网数据做路径搜索生成（见 STEPS 记录）：
 * - drive：4.7km 城中半岛驾车环线（柳江路 → 曙光东路 → 罗池路 → 中山东路 → 公园路 → 文惠路 →
 *          解放北路 → 广场路 → 五一路 → 龙城路 → 滨江西路 → 回到风情港）
 * - walk：滨江东路精雕街角 → 风情港广场（290m）
 *
 * 用法（控制台）：await __MAP_STUDIO__.bench.run('drive') ；进度 __MAP_STUDIO__.bench.state
 */

export const BENCH_ROUTES = {
  drive: { speed: 18, back: 7.5, up: 3.2, lookAhead: 12, lookUp: 1.4, points: [[-430.3, 452.5], [-350.1, 443.3], [-303.2, 436.4], [-284.3, 433.3], [-284.5, 356.6], [-207.4, 349.7], [-186.4, 345.1], [-107.4, 316.8], [-48.2, 292.3], [-107.4, 316.8], [-116.8, 288.2], [-145.9, 138.8], [-153.9, 90], [-165.4, -25.6], [-167.1, -74.7], [-273.8, -77.9], [-276.4, -77.5], [-274.7, -165.2], [-265.6, -196.7], [-354.0, -232.3], [-374.3, -255.2], [-354.0, -232.3], [-265.6, -196.7], [-274.7, -165.2], [-276.4, -77.5], [-273.8, -77.9], [-167.1, -74.7], [-84.4, -173.5], [-79.7, -177.1], [-125.4, -217.6], [-165.9, -246.6], [-204.2, -270.2], [-293.3, -319.4], [-303.5, -327.1], [-312, -337.7], [-321, -371.8], [-320.5, -399.9], [-324.6, -433.3], [-330.1, -462.6], [-344.7, -526.4], [-347.3, -555.3], [-346.6, -583.1], [-341.4, -626.7], [-321.2, -695.7], [-304.3, -732.6], [-299.9, -745.6], [-311.7, -741.1], [-329.3, -740.5], [-368, -741.7], [-414.7, -746.1], [-368.0, -741.7], [-329.3, -740.5], [-311.7, -741.1], [-299.9, -745.6], [-304.3, -732.6], [-321.2, -695.7], [-341.4, -626.7], [-346.6, -583.1], [-347.3, -555.3], [-344.7, -526.4], [-330.1, -462.6], [-324.6, -433.3], [-320.5, -399.9], [-321.0, -371.8], [-333.0, -347.3], [-341.3, -336.7], [-353.1, -329.3], [-364.2, -325.8], [-382.9, -324.4], [-557.2, -324.3], [-556.8, -295.7], [-567.3, -71.1], [-567.7, -71.3], [-567.3, -71.1], [-591.8, 463.8], [-592.4, 464.2], [-535.4, 466.1], [-430.3, 452.5]] },
  walk: { speed: 2.8, back: 4.2, up: 2.1, lookAhead: 7, lookUp: 1.5, points: [[-191.8, 444.6], [-201.1, 444.1], [-252.8, 435.6], [-284.3, 433.3], [-312.7, 437.9], [-350.1, 443.3], [-479.1, 458.8]] },
};

function buildPolyline(points) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return { points, cum, length: cum[cum.length - 1] };
}

function sampleAt(poly, s, out) {
  const { points, cum, length } = poly;
  const t = Math.max(0, Math.min(length, s));
  let i = 1;
  while (i < cum.length - 1 && cum[i] < t) i++;
  const a = points[i - 1];
  const b = points[i];
  const seg = cum[i] - cum[i - 1] || 1;
  const k = (t - cum[i - 1]) / seg;
  out.x = a[0] + (b[0] - a[0]) * k;
  out.z = a[1] + (b[1] - a[1]) * k;
  return out;
}

export function createPlayerViewBenchmark({ engine, mapCtx, onFrame }) {
  const state = { running: false, route: null, progress: 0, result: null };
  const groundY = (x, z) => {
    const h = mapCtx && typeof mapCtx.sampleHeight === 'function' ? mapCtx.sampleHeight(x, z) : 0;
    return Number.isFinite(h) ? h : 0;
  };

  function run(routeId = 'drive', opts = {}) {
    if (state.running) return Promise.reject(new Error('benchmark already running'));
    const cfg = { ...BENCH_ROUTES[routeId], ...opts };
    const poly = buildPolyline(cfg.points);
    const p = { x: 0, z: 0 };
    const q = { x: 0, z: 0 };
    const dir = new THREE.Vector3();
    const camPos = new THREE.Vector3();
    const target = new THREE.Vector3();
    let s = 0;
    let smoothY = null;
    let warm = 1.0; // 前 1 秒热身不计入统计
    const frames = [];
    let last = performance.now();
    const prevControls = engine.controls.enabled;
    engine.controls.enabled = false;

    state.running = true;
    state.route = routeId;
    state.progress = 0;
    state.result = null;

    return new Promise((resolve) => {
      const tick = (dt) => {
        const now = performance.now();
        const frameMs = now - last;
        last = now;

        s += cfg.speed * Math.min(dt, 0.1);
        sampleAt(poly, s, p);
        sampleAt(poly, s + cfg.lookAhead, q);
        dir.set(q.x - p.x, 0, q.z - p.z);
        if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
        dir.normalize();
        const gy = groundY(p.x, p.z);
        smoothY = smoothY === null ? gy : smoothY + (gy - smoothY) * Math.min(1, dt * 4);
        camPos.set(p.x - dir.x * cfg.back, smoothY + cfg.up, p.z - dir.z * cfg.back);
        target.set(q.x, smoothY + cfg.lookUp, q.z);
        engine.controls.target.copy(target);
        engine.camera.position.copy(camPos);
        engine.camera.lookAt(target);
        engine.camera.updateMatrixWorld();
        if (onFrame) onFrame(dt);

        if (warm > 0) {
          warm -= dt;
        } else {
          frames.push({ ms: frameMs, x: Math.round(p.x), z: Math.round(p.z) });
        }
        state.progress = s / poly.length;

        if (s >= poly.length) {
          engine.offTick(tick);
          engine.controls.enabled = prevControls;
          state.running = false;
          state.result = summarize(frames, routeId, poly.length);
          resolve(state.result);
        }
      };
      engine.onTick(tick);
    });
  }

  function summarize(frames, routeId, length) {
    const ms = frames.map((f) => f.ms).sort((a, b) => a - b);
    const n = ms.length || 1;
    const total = ms.reduce((a, b) => a + b, 0);
    const pct = (p) => ms[Math.min(n - 1, Math.floor(n * p))];
    const worst = [...frames].sort((a, b) => b.ms - a.ms).slice(0, 8).map((f) => ({ ms: Math.round(f.ms), x: f.x, z: f.z }));
    return {
      route: routeId,
      meters: Math.round(length),
      seconds: +(total / 1000).toFixed(1),
      frames: frames.length,
      avgFps: +((1000 * n) / total).toFixed(1),
      p50ms: +pct(0.5).toFixed(1),
      p95ms: +pct(0.95).toFixed(1),
      p99ms: +pct(0.99).toFixed(1),
      low1Fps: +(1000 / pct(0.99)).toFixed(1),
      hitches40: frames.filter((f) => f.ms > 40).length,
      hitches70: frames.filter((f) => f.ms > 70).length,
      worst,
    };
  }

  return { run, state, routes: BENCH_ROUTES };
}
